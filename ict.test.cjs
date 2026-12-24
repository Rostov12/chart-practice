const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
let assertions = 0;
function check(value, message) { assertions++; assert.ok(value, message); }
function equal(a,b,message) { assertions++; assert.equal(a,b,message); }
const sandbox = {window:{}};
vm.runInNewContext(fs.readFileSync('questions.js','utf8'),sandbox);
const questions = sandbox.window.QUESTIONS.filter(q=>q.group?.startsWith('ict-'));
const source='/mnt/c/Users/Admin/Desktop/薇拉成品/autotrading/research_arena/data/2026-12-20/multi/BTC-USDT.csv';
const csv=fs.readFileSync(source,'utf8').trim().split(/\r?\n/).slice(1).map(x=>x.split(',')).filter(x=>x[6]==='1').map(x=>[x[0].slice(0,10),...x.slice(1,5).map(Number)]);
const byDate = new Map(csv.map((row,i)=>[row[0],i]));
function ema(period) {const a=Array(csv.length).fill(null);a[period-1]=csv.slice(0,period).reduce((s,r)=>s+r[4],0)/period;for(let i=period;i<csv.length;i++)a[i]=a[i-1]+2/(period+1)*(csv[i][4]-a[i-1]);return a;}
const e125=ema(125);
const tr=csv.map((r,i)=>i?Math.max(r[2]-r[3],Math.abs(r[2]-csv[i-1][4]),Math.abs(r[3]-csv[i-1][4])):r[2]-r[3]);
const atr=Array(csv.length).fill(null);atr[13]=tr.slice(0,14).reduce((a,b)=>a+b,0)/14;for(let i=14;i<csv.length;i++)atr[i]=(13*atr[i-1]+tr[i])/14;
const close=(a,b)=>Math.abs(a-b)<1e-4;
function candidates(i, direction) {if(direction==='neutral')return [];const high=direction==='long',field=high?2:3,out=[];for(let j=i-35;j<=i-2;j++) {if(j<2)continue;const price=csv[j][field];const near=[-2,-1,1,2];if(!near.every(d=>high?price>csv[j+d][field]:price<csv[j+d][field]))continue;const opposite=high?Math.min(...near.map(d=>csv[j+d][3])):Math.max(...near.map(d=>csv[j+d][2]));if((high?price-opposite:opposite-price)<.5*atr[i])continue;const distance=(high?price-csv[i][4]:csv[i][4]-price)/atr[i];if(distance>=.75&&distance<=3)out.push({date:csv[j][0],price,type:high?'high':'low',distance,index:j});}return out.sort((a,b)=>a.distance-b.distance||b.index-a.index);}
const expected={
'ict-zone':[['2024-07-15','PREMIUM'],['2024-12-19','MID'],['2025-09-23','DISCOUNT'],['2026-04-29','PREMIUM'],['2026-07-13','MID']],
'ict-liquidity':[['2024-06-18','BUY_SIDE'],['2024-09-13','SELL_SIDE'],['2025-04-06','NO_TARGET'],['2025-08-01','BUY_SIDE'],['2026-01-02','SELL_SIDE'],['2026-10-17','BUY_SIDE']],
'ict-enter':[['2024-05-23','WRONG_ZONE'],['2024-08-08','ENTER_SHORT'],['2025-02-05','ENTER_LONG'],['2025-06-05','ENTER_LONG'],['2025-10-27','NO_TARGET'],['2026-03-11','ENTER_SHORT']]};
equal(questions.length,17,'共 17 題');
const ids=new Set(), dates=new Set();
for(const [group,entries] of Object.entries(expected)) {
 const found=questions.filter(q=>q.group===group).sort((a,b)=>a.id.localeCompare(b.id));
 equal(found.length,entries.length,group+' 題數');
 for(let n=0;n<entries.length;n++) {const q=found[n], [date,decision]=entries[n];equal(q.id,`${group}:BTC-USDT:${date}`,'指定 ID');equal(q.decision,decision,'指定正解');if(n)check((Date.parse(date)-Date.parse(entries[n-1][0]))/86400000>=46,'組內至少 46 天');
 check(!ids.has(q.id),'ID 唯一');ids.add(q.id);check(!dates.has(date),'跨組日期不重疊');dates.add(date);
 equal(q.symbol,'BTC-USDT','symbol');equal(q.position,false,'position placeholder');equal(q.lookback.length,36,'36 lookback');equal(q.future.length,10,'10 future');equal(q.lookback.at(-1)[0],date,'決策日');
 const i=byDate.get(date);check(i>=250,'至少 250 根暖機');check(i+10<csv.length,'完整 future');
 for(let k=0;k<46;k++){assertions++;assert.deepEqual(Array.from(k<36?q.lookback[k]:q.future[k-36]),csv[i-35+k],`${date} 第 ${k} 根 OHLC`);}
 const data=q.ict,window=csv.slice(i-35,i+1),H=Math.max(...window.map(r=>r[2])),L=Math.min(...window.map(r=>r[3])),M=(H+L)/2;
 for(const [name,value] of Object.entries({H,L,M,atr:atr[i],ema125:e125[i],ema125_prev5:e125[i-5]}))check(close(data[name],value),`${date} ${name} 因果一致`);
 const C=csv[i][4], direction=C>e125[i]&&e125[i]>e125[i-5]?'long':C<e125[i]&&e125[i]<e125[i-5]?'short':'neutral';equal(data.direction,direction,'方向');
 const zone=C>M+.1*atr[i]?'PREMIUM':C<M-.1*atr[i]?'DISCOUNT':'MID';
 const possible=candidates(i,direction),best=possible[0]||null;
 if(best){check(best.index+2<=i,'擺動點確認時點');check(best.index>=i-35,'擺動點在 36 根內');check(best.distance>=.75&&best.distance<=3,'目標距離');check(close(best.price+(best.type==='high'?1:-1)*.1*atr[i],best.price+(best.type==='high'?1:-1)*.1*data.atr),'外側示意');}
 equal(data.pivot_target?.date||null,best?.date||null,'最近合格目標日期');if(best){check(close(data.pivot_target.price,best.price),'最近目標價格');equal(data.pivot_target.type,best.type,'目標類型');}
 const result=group==='ict-zone'?zone:group==='ict-liquidity'?best?(direction==='long'?'BUY_SIDE':'SELL_SIDE'):'NO_TARGET':direction==='neutral'||zone==='MID'?'NO_ENTRY':direction==='long'&&zone==='PREMIUM'||direction==='short'&&zone==='DISCOUNT'?'WRONG_ZONE':best?(direction==='long'?'ENTER_LONG':'ENTER_SHORT'):'NO_TARGET';
 equal(q.decision,result,'優先序判定');if(q.decision==='NO_TARGET')equal(best,null,'無合格目標');if(q.decision==='WRONG_ZONE')check(best!==null&&((direction==='long'&&zone==='PREMIUM')||(direction==='short'&&zone==='DISCOUNT')),'錯區反例');
 check(typeof data.reason==='string'&&data.reason.length>0,'中文理由');
 }
}
console.log(`ict.test.cjs PASS：17 題，${assertions} assertions；OHLC、EMA、ATR、擺動點、目標與優先序`);
