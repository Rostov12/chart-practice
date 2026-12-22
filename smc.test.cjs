"use strict";

const assert = require("node:assert/strict");
const {test} = require("node:test");
const {detectStructure} = require("./smc.js");

const up = [100,110,104,114,107,116,111,119,115,123,117,126];
const down = up.map(value => 230-value);
const reversal = up.concat([110,109,111,108,110,106,109]);
const sideways = [100,105,99,105,99,105,99,105,99,105,99,103];

function candles(values) {
    return values.map((value, i) => [
        new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),
        value,value+.4,value-.4,value
    ]);
}

function states(result) {
    return result.trends.flatMap(segment =>
        Array(segment.to-segment.from+1).fill(segment.direction));
}

test("uptrend uses confirmed higher highs and higher lows, then an upward BOS", () => {
    const out = detectStructure(candles(up),{n:1});
    assert.equal(states(out)[4],"neutral");
    assert.equal(states(out)[5],"bull");
    const bos = out.events.find(event => event.type==="BOS");
    assert.deepEqual([bos.at,bos.direction,bos.price,bos.pivotAt],[7,"up",116.4,5]);
    assert.ok(out.events.every(event=>event.at>event.pivotConfirmedAt));
});
test("downtrend produces downward BOS", () => {
    const out=detectStructure(candles(down),{n:1});
    assert.equal(states(out)[5],"bear");
    const bos=out.events.find(event=>event.type==="BOS");
    assert.deepEqual([bos.at,bos.direction,bos.pivotAt],[7,"down",5]);
});
test("first opposite close is one CHoCH, then neutral pending new structure", () => {
    const out=detectStructure(candles(reversal),{n:1});
    const first=out.events.find(event=>event.type==="CHoCH");
    assert.deepEqual([first.at,first.direction,first.pivotAt],[12,"down",10]);
    assert.equal(states(out)[12],"neutral");
    assert.equal(out.events.filter(event=>event.type==="CHoCH").length,1);
    assert.ok(!out.events.some(event=>event.at>12 && states(out)[event.at-1]==="neutral"));
});
test("equal successive highs/lows in a range leave trend neutral", () => {
    const out=detectStructure(candles(sideways),{n:1});
    assert.ok(states(out).every(value=>value==="neutral"));
    assert.equal(out.events.length,0);
});
test("default N=3, right-hand window is compulsory and equal high is rejected", () => {
    const fixture=candles([2,3,4,8,5,4,3,2,2]);
    const full=detectStructure(fixture);
    assert.ok(full.pivots.some(p=>p.kind==="high" && p.at===3 && p.confirmedAt===6));
    assert.ok(!detectStructure(fixture.slice(0,6)).pivots.some(p=>p.at===3));
    fixture[5][2]=fixture[3][2];
    assert.ok(!detectStructure(fixture).pivots.some(p=>p.kind==="high" && p.at===3));
});
test("wick-only and dual-wick events are handled separately", () => {
    const fixture=candles(up);
    fixture[7]=[fixture[7][0],112,120,110,115];
    assert.ok(!detectStructure(fixture,{n:1}).events.some(e=>e.at===7));
    assert.ok(detectStructure(fixture,{n:1,mode:"wick"}).events.some(e=>e.at===7 && e.type==="BOS"));
    fixture[7][3]=104;
    const result=detectStructure(fixture,{n:1,mode:"wick"});
    assert.ok(!result.events.some(e=>e.at===7));
    assert.ok(result.ambiguous.some(e=>e.at===7));
});
test("all prefixes match outputs knowable at the cutoff", () => {
    for (const values of [up,down,reversal,sideways]) {
        const fixture=candles(values);
        for(const n of [1,3]) for(const mode of ["close","wick"]) {
            const full=detectStructure(fixture,{n,mode});
            for(let end=0;end<=fixture.length;end++) {
                const part=detectStructure(fixture.slice(0,end),{n,mode});
                assert.deepEqual(part.pivots,full.pivots.filter(p=>p.confirmedAt<end));
                assert.deepEqual(part.events,full.events.filter(e=>e.at<end));
                assert.deepEqual(part.ambiguous,full.ambiguous.filter(e=>e.at<end));
                assert.deepEqual(states(part),states(full).slice(0,end));
            }
        }
    }
});
test("rejects malformed OHLC, date gaps, and invalid options", () => {
    assert.throws(()=>detectStructure(candles(up),{n:0}));
    assert.throws(()=>detectStructure(candles(up),{mode:"future"}));
    const bad=candles(up);
    bad[1][3]=bad[1][2]+1;
    assert.throws(()=>detectStructure(bad));
    assert.throws(()=>detectStructure(candles(up).filter((_,i)=>i!==1)));
});
