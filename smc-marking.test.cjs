"use strict";
const assert=require("node:assert/strict");
const {test}=require("node:test");
const {grade}=require("./smc-marking.js");
const mark=(at,type)=>({at,type});

test("matches the maximum number within two candles, each reference only once",()=>{
    const result=grade([mark(12,"high"),mark(14,"high")],[mark(10,"high"),mark(12,"high")]);
    assert.deepEqual(result.correct.map(p=>[p.guess.at,p.actual.at]),[[12,10],[14,12]]);
});
test("distinguishes wrong type, extras, missed and the excluded third candle",()=>{
    const result=grade([mark(10,"low"),mark(30,"BOS"),mark(43,"CHoCH")],
        [mark(10,"high"),mark(40,"CHoCH")]);
    assert.deepEqual(result.wrongType.map(p=>[p.guess.type,p.actual.type]),[["low","high"]]);
    assert.deepEqual(result.extra.map(m=>m.at),[30,43]);
    assert.deepEqual(result.missed.map(m=>m.at),[40]);
});
