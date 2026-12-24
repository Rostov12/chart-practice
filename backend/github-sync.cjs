"use strict";

const {createHmac, createPrivateKey, sign, timingSafeEqual}=require("node:crypto");
const http=require("node:http");
const MAX=850000;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const b64=value=>Buffer.from(value).toString("base64url");

function setup(env) {
    const {SYNC_SITE, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY,
        GITHUB_INSTALLATION_ID, GITHUB_LOGIN_USER_ID, GITHUB_DATA_REPO, SYNC_SESSION_SECRET}=env;
    if(!/^https:\/\/[a-z0-9.-]+\/[a-z0-9/-]+\/sync\.html$/i.test(SYNC_SITE||"") ||
       !GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET || !GITHUB_APP_PRIVATE_KEY ||
       !/^\d+$/.test(GITHUB_LOGIN_USER_ID||"") || !/^\d+$/.test(GITHUB_APP_ID||"") ||
       !/^\d+$/.test(GITHUB_INSTALLATION_ID||"") ||
       !/^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/.test(GITHUB_DATA_REPO||"") ||
       Buffer.from(SYNC_SESSION_SECRET||"","base64").length<32) {
        throw Error("GitHub sync environment is incomplete");
    }
    return {redirect:SYNC_SITE,origin:new URL(SYNC_SITE).origin,clientId:GITHUB_CLIENT_ID,
        clientSecret:GITHUB_CLIENT_SECRET,appId:GITHUB_APP_ID,installId:GITHUB_INSTALLATION_ID,
        repo:GITHUB_DATA_REPO,account:"github-"+GITHUB_LOGIN_USER_ID,
        key:createPrivateKey(GITHUB_APP_PRIVATE_KEY.replace(/\\n/g,"\n")),
        secret:Buffer.from(SYNC_SESSION_SECRET,"base64")};
}

function authToken(config,account,clock=Date.now) {
    const payload=b64(JSON.stringify({account,expiry:clock()+7*24*3600*1000}));
    const digest=createHmac("sha256",config.secret).update(payload).digest("base64url");
    return payload+"."+digest;
}
function authorized(config,token,clock=Date.now) {
    try {
        const [payload,seen,...tail]=token.split(".");
        if(tail.length||!payload||!seen)return false;
        const expected=createHmac("sha256",config.secret).update(payload).digest();
        const actual=Buffer.from(seen,"base64url");
        if(actual.length!==expected.length || !timingSafeEqual(actual,expected))return false;
        const item=JSON.parse(Buffer.from(payload,"base64url"));
        return item.account===config.account && Number.isFinite(item.expiry) && item.expiry>clock();
    } catch (_) {return false;}
}

function github(config,fetcher=fetch){
    let installation=null;
    async function request(route,token,extra={}) {
        return fetcher("https://api.github.com"+route,{
            ...extra,headers:{Accept:"application/vnd.github+json","User-Agent":"chart-practice-sync",
                "X-GitHub-Api-Version":"2022-11-28",Authorization:"Bearer "+token,
                ...(extra.body?{"Content-Type":"application/json"}:{})},signal:AbortSignal.timeout(13000)
        });
    }
    async function install(){
        if(installation && Date.parse(installation.expires_at)>Date.now()+60000)return installation.token;
        const now=Math.floor(Date.now()/1000);
        const payload=b64(JSON.stringify({alg:"RS256",typ:"JWT"}))+"."+
            b64(JSON.stringify({iat:now-60,exp:now+480,iss:config.appId}));
        const jwt=payload+"."+sign("RSA-SHA256",Buffer.from(payload),config.key).toString("base64url");
        const result=await request("/app/installations/"+config.installId+"/access_tokens",jwt,{
            method:"POST",body:JSON.stringify({repositories:[config.repo.split("/")[1]],
                permissions:{contents:"write"}})});
        if(!result.ok)throw Error("installation");
        const candidate=await result.json();
        const repo=await request("/repos/"+config.repo,candidate.token);
        if(!repo.ok || (await repo.json()).private!==true)throw Error("private repository required");
        installation=candidate;
        return candidate.token;
    }
    const file="/repos/"+config.repo+"/contents/progress.json";
    return {
        async identity(code,verifier) {
            const auth=await fetcher("https://github.com/login/oauth/access_token",{
                method:"POST",headers:{Accept:"application/json","Content-Type":"application/x-www-form-urlencoded"},
                body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,
                    code,code_verifier:verifier,redirect_uri:config.redirect}),signal:AbortSignal.timeout(13000)
            });
            const token=await auth.json();
            if(!auth.ok||!token.access_token)return null;
            const user=await request("/user",token.access_token);
            if(!user.ok)return null;
            const item=await user.json();
            return {account:"github-"+item.id,login:item.login};
        },
        async load() {
            const res=await request(file,await install());
            if(res.status===404)return {events:[],sha:null};
            if(!res.ok)throw Error("repo fetch");
            const data=await res.json();
            const raw=Buffer.from(data.content,"base64");
            if(raw.length>MAX)throw Error("store limit");
            const records=JSON.parse(raw);
            if(!Array.isArray(records))throw Error("invalid store");
            return {events:records,sha:data.sha};
        },
        async save(events,sha) {
            const raw=Buffer.from(JSON.stringify(events));
            if(raw.length>MAX)return "full";
            const payload={message:"Sync chart practice progress",content:raw.toString("base64")};
            if(sha)payload.sha=sha;
            const res=await request(file,await install(),{method:"PUT",body:JSON.stringify(payload)});
            if(res.status===409||res.status===422)return "retry";
            if(!res.ok)throw Error("repo write");
            return "saved";
        }
    };
}

function validEvent(e,account) {
    const knownKinds=["quiz","lesson"];
    return e && e.user_id===account && uuid.test(e.event_id) &&
        knownKinds.includes(e.kind) && typeof e.item_id==="string" && /^[a-zA-Z0-9:_-]{1,120}$/.test(e.item_id) &&
        typeof e.at==="string" && e.at.length<=30 && Number.isFinite(Date.parse(e.at)) &&
        e.answer && typeof e.answer==="object" && !Array.isArray(e.answer) &&
        Buffer.byteLength(JSON.stringify(e.answer))<=2200;
}

function handler(config,repo=github(config),clock=Date.now) {
    return async request=>{
        const url=new URL(request.url);
        const headers={"Access-Control-Allow-Origin":config.origin,"Vary":"Origin",
            "Access-Control-Allow-Headers":"content-type, authorization",
            "Access-Control-Allow-Methods":"GET, POST, OPTIONS","Cache-Control":"no-store"};
        const json=(status,value)=>Response.json(value,{status,headers});
        if(url.pathname==="/health" && request.method==="GET")return json(200,{ready:true});
        if(request.headers.get("origin")!==config.origin)return json(403,{error:"來源不符"});
        if(request.method==="OPTIONS")return new Response(null,{status:204,headers});
        try {
            if(url.pathname==="/login" && request.method==="POST") {
                const {code,verifier}=await request.json();
                if(!/^[\w-]{5,256}$/.test(code||"") || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier||"")) {
                    return json(400,{error:"登入資料無效"});
                }
                const user=await repo.identity(code,verifier);
                if(!user||user.account!==config.account)return json(403,{error:"這個帳號無權同步"});
                return json(200,{token:authToken(config,user.account,clock),user});
            }
            if(!authorized(config,(request.headers.get("authorization")||"").replace(/^Bearer /,""),clock)) {
                return json(401,{error:"請重新登入"});
            }
            if(url.pathname!=="/attempts")return json(404,{error:"找不到資源"});
            if(request.method==="GET") {
                const cursor=url.searchParams.get("after")||"";
                if(cursor&&!uuid.test(cursor))return json(400,{error:"無效游標"});
                const data=await repo.load();
                return json(200,data.events.filter(e=>e.user_id===config.account && e.event_id>cursor)
                    .sort((a,b)=>a.event_id<b.event_id?-1:a.event_id>b.event_id?1:0).slice(0,200));
            }
            if(request.method==="POST") {
                const incoming=await request.json();
                if(!Array.isArray(incoming)||incoming.length>100||!incoming.every(e=>validEvent(e,config.account))) {
                    return json(400,{error:"作答格式無效"});
                }
                for(let i=0;i<4;i++){
                    const existing=await repo.load();
                    const events=new Map(existing.events.map(e=>[e.event_id,e]));
                    for(const e of incoming)if(!events.has(e.event_id))events.set(e.event_id,e);
                    if(events.size===existing.events.length)return json(200,{saved:true});
                    const outcome=await repo.save([...events.values()],existing.sha);
                    if(outcome==="saved")return json(200,{saved:true});
                    if(outcome==="full")return json(507,{error:"同步儲存空間已滿"});
                }
                return json(409,{error:"資料剛被其他裝置更新，稍後重試"});
            }
            return json(405,{error:"不支援的方式"});
        } catch (_) {
            return json(503,{error:"同步服務暫時無法使用"});
        }
    };
}

if(require.main===module){
    const handle=handler(setup(process.env));
    http.createServer(async (req,res)=>{
        try {
            const chunks=[];
            let bytes=0;
            for await(const data of req){
                bytes+=data.length;
                if(bytes>350000){res.writeHead(413).end();return;}
                chunks.push(data);
            }
            const body=chunks.length?Buffer.concat(chunks):undefined;
            const result=await handle(new Request("http://localhost"+req.url,
                {method:req.method,headers:req.headers,body}));
            res.writeHead(result.status,Object.fromEntries(result.headers));
            res.end(Buffer.from(await result.arrayBuffer()));
        } catch (_) {res.writeHead(500).end();}
    }).listen(Number(process.env.PORT)||8080,"0.0.0.0");
}
module.exports={handler,github,authToken,authorized,setup};
