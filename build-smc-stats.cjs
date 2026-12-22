"use strict";

const fs=require("node:fs");
const path=require("node:path");
const {detectStructure}=require("./smc.js");
const HORIZONS=[5,10,20];
const RUNS=5000;
const BLOCK=30;
const MIN_N=30;
const MIN_BLOCKS=8;
const WARMUP=30;
const ALPHA=.05/12;
const OPTIONS={n:3,mode:"close"};

function mean(values) {
    return values.length?values.reduce((total,v)=>total+v,0)/values.length:null;
}
function quantile(values,q) {
    if(!values.length) return null;
    const sorted=[...values].sort((a,b)=>a-b);
    const i=(sorted.length-1)*q, left=Math.floor(i), right=Math.ceil(i);
    return sorted[left]+(i-left)*(sorted[right]-sorted[left]);
}
function randomGenerator(seed) {
    return () => {
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        return seed/4294967296;
    };
}

function sourceRows(root) {
    function read(filename) {
        const lines=fs.readFileSync(filename,"utf8").trim().split(/\r?\n/);
        if(lines.shift()!=="date,open,high,low,close,volume,confirm")throw Error("Unexpected BTC data columns");
        return lines.map(line=>{
            const [day,o,h,l,c,,confirmed]=line.split(",");
            if(confirmed!=="1")throw Error("Unconfirmed candle");
            return [day.slice(0,10),+o,+h,+l,+c];
        });
    }
    return ["five","multi"].flatMap(part=>read(path.join(root,part,"BTC-USDT.csv")));
}

function splitSensitivity(data) {
    const segments=[], flagged=[];
    let pending=[];
    data.forEach((row,i)=>{
        if(row[2]/row[3]>2 || (i>0 && Math.abs(row[4]/data[i-1][4]-1)>.30)) {
            if(pending.length)segments.push(pending);
            pending=[];
            flagged.push(row[0]);
        } else pending.push(row);
    });
    if(pending.length)segments.push(pending);
    return {segments,flagged};
}

function opportunities(series,horizon,direction) {
    const byYear=new Map();
    const segments=series.map(({rows})=>{
        const ret=Array(rows.length).fill(null);
        for(let i=WARMUP;i<rows.length-horizon;i++) {
            const value=100*direction*(rows[i+horizon][4]/rows[i][4]-1);
            ret[i]=value;
            const year=rows[i][0].slice(0,4);
            if(!byYear.has(year))byYear.set(year,[]);
            byYear.get(year).push(value);
        }
        return ret;
    });
    return {segments,byYear};
}

function matchedRandom(strata, counts, rng, trials=RUNS) {
    const means=[], wins=[];
    for(let i=0;i<trials;i++) {
        let total=0, positive=0, n=0;
        for(const [year,count] of counts) {
            const pool=[...strata.get(year)];
            if(count>pool.length)throw Error("Not enough dates for matched sample");
            for(let j=0;j<count;j++) {
                const j2=j+Math.floor(rng()*(pool.length-j));
                [pool[j],pool[j2]]=[pool[j2],pool[j]];
                total+=pool[j];
                positive+=pool[j]>0?1:0;
                n++;
            }
        }
        if(n){means.push(total/n);wins.push(100*positive/n);}
    }
    return {means,wins};
}

function bootstrapDelta(daySeries,rng) {
    const series=daySeries.filter(days=>days.length>=BLOCK).map(days=>{
        const blocks=[];
        let count=0,total=0;
        for(let i=0;i<days.length;i++) {
            if(days[i]!==null){count++;total+=days[i];}
            if(i>=BLOCK && days[i-BLOCK]!==null){count--;total-=days[i-BLOCK];}
            if(i>=BLOCK-1)blocks.push({count,total});
        }
        return {blocks, draws:Math.ceil(days.length/BLOCK)};
    });
    const values=[];
    for(let run=0;run<RUNS;run++) {
        let total=0,n=0;
        for(const {blocks,draws} of series) for(let draw=0;draw<draws;draw++) {
            const block=blocks[Math.floor(rng()*blocks.length)];
            total+=block.total;
            n+=block.count;
        }
        if(n)values.push(total/n);
    }
    return [quantile(values,ALPHA/2),quantile(values,1-ALPHA/2)];
}

function evaluate(segments,seed) {
    const evaluated=segments.map(rows=>({rows,events:detectStructure(rows,OPTIONS).events}));
    const report=[];
    for(const type of ["BOS","CHoCH"]) for(const side of ["up","down"]) for(const horizon of HORIZONS) {
        const rng=randomGenerator(seed++);
        const sign=side==="up"?1:-1;
        const {segments:returns,byYear}=opportunities(evaluated,horizon,sign);
        const counts=new Map(), observed=[], independence=new Set();
        const conditional=returns.map(row=>row.map(()=>null));
        for(const [k,data] of evaluated.entries()) for(const event of data.events) {
            if(event.type!==type || event.direction!==side || returns[k][event.at]===null)continue;
            const year=event.day.slice(0,4);
            const value=returns[k][event.at];
            observed.push(value);
            independence.add(k+":"+Math.floor(event.at/BLOCK));
            counts.set(year,(counts.get(year)||0)+1);
            conditional[k][event.at]=value-mean(byYear.get(year));
        }
        const n=observed.length, blocks=independence.size;
        const average=mean(observed);
        const random=matchedRandom(byYear,counts,rng);
        const baseline=mean(random.means);
        const randomBand=[quantile(random.means,ALPHA/2),quantile(random.means,1-ALPHA/2)];
        let conclusion="樣本不足";
        let ci=[null,null];
        if(n>=MIN_N && blocks>=MIN_BLOCKS) {
            ci=bootstrapDelta(conditional,rng);
            conclusion=ci[0]>0 && average>randomBand[1]?"高於隨機基準":
                ci[1]<0 && average<randomBand[0]?"低於隨機基準":"未見明顯差別";
        }
        report.push({type,side,horizon,n,blocks,mean:average,rawMean:n?average*sign:null,
            median:quantile(observed,.5),p10:quantile(observed,.1),p90:quantile(observed,.9),
            win:n?100*observed.filter(v=>v>0).length/n:null,flat:observed.filter(v=>v===0).length,
            baseline,baselineWin:mean(random.wins),randomBand,
            diff:n?average-baseline:null,ci,conclusion});
    }
    return report;
}

function build(data) {
    detectStructure(data,OPTIONS); // Fail before publishing if combined source has gaps.
    const sensitivity=splitSensitivity(data);
    return {first:data[0][0],end:data.at(-1)[0],days:data.length,flagged:sensitivity.flagged,
        options:OPTIONS,runs:RUNS,block:BLOCK,minN:MIN_N,minBlocks:MIN_BLOCKS,alpha:ALPHA,warmup:WARMUP,
        raw:evaluate([data],87281),sensitivity:evaluate(sensitivity.segments,99503)};
}

if(require.main===module) {
    const root=path.join(__dirname,"..","autotrading","research_arena","data","2026-12-20");
    const data=build(sourceRows(root));
    fs.writeFileSync(path.join(__dirname,"stats-data.js"),"window.SMC_STATS = "+JSON.stringify(data,null,2)+";\n");
    console.table(data.raw.map(({type,side,horizon,n,blocks,mean,baseline,conclusion})=>
        ({type,side,horizon,n,blocks,mean,baseline,conclusion})));
    console.log(data.days+" days, "+data.flagged.length+" anomaly dates");
}
module.exports={splitSensitivity,opportunities,matchedRandom,randomGenerator,build};
