"use strict";
const assert=require("node:assert/strict");
const {test}=require("node:test");
const {opportunities,matchedRandom,randomGenerator,splitSensitivity}=require("./build-smc-stats.cjs");

function source(count) {
    return Array.from({length:count},(_,i)=>[new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),
        100+i,101+i,99+i,100+i]);
}
test("return horizon, direction, warmup and end cutoff are fixed independently",()=>{
    const data=source(41);
    const up=opportunities([{rows:data}],5,1).segments[0];
    const down=opportunities([{rows:data}],5,-1).segments[0];
    assert.equal(up.filter(x=>x!==null).length,6);
    assert.equal(up[29],null);
    assert.equal(up[36],null);
    assert.equal(up[30],100*(135/130-1));
    assert.equal(down[30],-up[30]);
});
test("year-matched random sample is seeded, same size and without replacement",()=>{
    const dates=new Map([["2025",[1,2]],["2026",[-1,-2]]]);
    const counts=new Map([["2025",2],["2026",1]]);
    const first=matchedRandom(dates,counts,randomGenerator(749),10);
    assert.deepEqual(first,matchedRandom(dates,counts,randomGenerator(749),10));
    assert.ok(first.means.every(x=>x===1/3||x===2/3));
    assert.ok(first.wins.every(x=>x===200/3));
});
test("anomaly sensitivity removes flagged dates and never splices across gaps",()=>{
    const rows=source(160);
    rows[72][2]=rows[72][3]*3;
    const result=splitSensitivity(rows);
    assert.deepEqual(result.flagged,[rows[72][0]]);
    assert.equal(result.segments[0].length,72);
    assert.equal(result.segments[1][0][0],rows[73][0]);
    const attempts=opportunities(result.segments.map(rows=>({rows})),20,1).segments;
    assert.equal(attempts[0][52],null);
    assert.equal(attempts[1][29],null);
});
