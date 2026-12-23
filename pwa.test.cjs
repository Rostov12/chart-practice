"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const {spawn} = require("node:child_process");
const {test} = require("node:test");

const chrome = process.env.CHROME_PATH ||
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const mount = "/chart-practice/";
const mime = {".html":"text/html", ".js":"text/javascript", ".webmanifest":"application/manifest+json",
    ".png":"image/png", ".svg":"image/svg+xml", ".md":"text/plain"};
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));

async function eventually(check) {
    for (let attempt=0; attempt<60; attempt++) {
        try { const value=await check(); if(value) return value; } catch (_) {}
        await wait(100);
    }
    throw new Error("Timed out waiting for the expected page state");
}

function localServer() {
    return http.createServer(async (request,response) => {
        const url = new URL(request.url,"http://localhost");
        if (!url.pathname.startsWith(mount)) { response.writeHead(404).end(); return; }
        const name = url.pathname.slice(mount.length) || "index.html";
        const absolute = path.resolve(__dirname,name);
        if (!absolute.startsWith(__dirname+path.sep)) { response.writeHead(403).end(); return; }
        try {
            const bytes = await fs.readFile(absolute);
            response.setHeader("Content-Type",(mime[path.extname(name)] || "application/octet-stream"));
            response.end(bytes);
        } catch (_) { response.writeHead(404).end(); }
    });
}

async function connect(profile) {
    const port = await eventually(async () => (await fs.readFile(path.join(profile,"DevToolsActivePort"),"utf8")).split(/\r?\n/)[0]);
    const tabs = await (await fetch("http://127.0.0.1:"+port+"/json/list")).json();
    const socket = new WebSocket(tabs.find(item => item.type === "page").webSocketDebuggerUrl);
    await new Promise((resolve,reject) => {
        socket.addEventListener("open",resolve,{once:true});
        socket.addEventListener("error",reject,{once:true});
    });
    let sequence = 0;
    const waiting = new Map();
    socket.addEventListener("message", event => {
        const reply = JSON.parse(event.data);
        const entry = waiting.get(reply.id);
        if (!entry) return;
        waiting.delete(reply.id);
        if (reply.error) entry.reject(new Error(reply.error.message));
        else entry.resolve(reply.result);
    });
    const command = (method, params={}) => new Promise((resolve,reject)=>{
        const id=++sequence;
        waiting.set(id,{resolve,reject});
        socket.send(JSON.stringify({id,method,params}));
    });
    async function evaluate(expression) {
        const result=await command("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});
        if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
        return result.result.value;
    }
    return {command,evaluate,socket};
}

for (const width of [375,500]) test("PWA at "+width+"px preserves answers and runs offline", {timeout:35000},async () => {
    const server=localServer();
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const home="http://127.0.0.1:"+server.address().port+mount;
    const tempRoot=await fs.realpath(os.tmpdir());
    const profile=await fs.mkdtemp(path.join(tempRoot,"chart-practice-pwa-"));
    const process=spawn(chrome,["--headless","--disable-background-networking","--no-first-run",
        "--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{windowsHide:true,stdio:"ignore"});
    const ended=new Promise(resolve=>process.once("exit",resolve));
    let c;
    try {
        c=await connect(profile);
        const {command,evaluate}=c;
        await command("Emulation.setDeviceMetricsOverride",{width,height:850,deviceScaleFactor:2,mobile:true});
        await command("Emulation.setTouchEmulationEnabled",{enabled:true});
        async function open(url, marker) {
            await command("Page.navigate",{url});
            await eventually(()=>evaluate(`location.href===${JSON.stringify(url)} && document.readyState==="complete" && (${marker})`));
        }
        await open(home+"?seed=legacy","window.QUESTIONS?.length===26");
        await evaluate(`localStorage.setItem("chart-practice-v2",JSON.stringify({"original:BTC-USDT:2026-09-21":{decision:"ENTER",reason:"已保存的舊作答",stop:""}}));
            localStorage.setItem("chart-practice-lessons-v2",JSON.stringify({atr_tr:{submitted:"11",correct:true}}));`);
        await open(home,"window.QUESTIONS?.length===26");
        await eventually(()=>evaluate("!!navigator.serviceWorker.controller"));
        assert.equal(await evaluate("innerWidth"),width);
        await evaluate('document.getElementById("mobile-app").open=true');
        assert.equal(await evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
        assert.equal(await evaluate('document.getElementById("reason").value'),"已保存的舊作答");
        const app=JSON.parse((await command("Page.getAppManifest")).data);
        assert.equal(app.display,"standalone");
        assert.equal(new URL(app.start_url,home).href,home);
        assert.equal(new URL(app.scope,home).href,home);
        assert.deepEqual((await command("Page.getInstallabilityErrors")).installabilityErrors,[]);
        for (const icon of app.icons) {
            assert.equal((await fetch(home+icon.src)).status,200);
        }
        await command("Network.enable");
        await command("Network.emulateNetworkConditions",{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
        assert.equal(await evaluate("navigator.onLine"),false);
        await open(home+"?group=mixed","window.QUESTIONS?.length===26");
        assert.equal(await evaluate(`(() => {
            document.querySelector("#questions").children[8].click();
            const form=document.getElementById("answer");
            form.elements.decision.value="NEITHER";
            form.requestSubmit();
            return document.getElementById("verdict").textContent;
        })()`),"答對：兩者皆非");
        await open(home+"learn.html",'!!document.querySelector(".lesson-chart canvas")');
        assert.match(await evaluate('document.querySelector("form[data-key=atr_tr] output").textContent'),/答對/);
        await open(home+"structure.html",'document.querySelector("#drills").children.length===8');
        assert.equal(await evaluate(`document.getElementById("submit").click(); !document.getElementById("results").hidden`),true);
        await open(home+"stats.html",'document.querySelector("#observations").children.length===12');
        await open(home,"window.QUESTIONS?.length===26");
        assert.equal(await evaluate('document.getElementById("reason").value'),"已保存的舊作答");
        await evaluate(`(() => {
            const backup={format:"chart-practice-progress-v1",records:{
                "chart-practice-v2":{"original:BTC-USDT:2026-09-21":{decision:"EXIT",reason:"不要覆蓋",stop:""}},
                "chart-practice-lessons-v2":{sma:{submitted:"above",correct:true}}}};
            const input=document.getElementById("import-practice");
            const files=new DataTransfer();
            files.items.add(new File([JSON.stringify(backup)],"answers.json",{type:"application/json"}));
            input.files=files.files;
            input.dispatchEvent(new Event("change"));
        })()`);
        await eventually(()=>evaluate('document.getElementById("backup-status").textContent.includes("1 筆")'));
        assert.equal(await evaluate('JSON.parse(localStorage.getItem("chart-practice-v2"))["original:BTC-USDT:2026-09-21"].reason'),"已保存的舊作答");
        assert.equal(await evaluate('JSON.parse(localStorage.getItem("chart-practice-lessons-v2")).sma.correct'),true);
        const exported=await evaluate(`(() => {
            const create=URL.createObjectURL, click=HTMLAnchorElement.prototype.click;
            let backup;
            URL.createObjectURL=blob=>{backup=blob;return "blob:test";};
            HTMLAnchorElement.prototype.click=()=>{};
            document.getElementById("export-practice").click();
            URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;
            return backup.text().then(JSON.parse);
        })()`);
        assert.equal(exported.records["chart-practice-lessons-v2"].sma.correct,true);
    } finally {
        if (c) {
            if (c.socket.readyState===WebSocket.OPEN) void c.command("Browser.close");
            c.socket.close();
        }
        await Promise.race([ended,wait(1500)]);
        if (process.exitCode === null) process.kill();
        server.closeAllConnections();
        await new Promise(resolve=>server.close(resolve));
        assert.equal(path.dirname(profile),tempRoot);
        assert.match(path.basename(profile),/^chart-practice-pwa-/);
        await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});
    }
});
