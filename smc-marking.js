"use strict";

const StructureMarking = (() => {
    function matchSameType(guesses, expected) {
        const a=[...guesses].sort((x,y)=>x.at-y.at);
        const b=[...expected].sort((x,y)=>x.at-y.at);
        const empty={count:0,cost:0,pairs:[]};
        const matrix=Array.from({length:a.length+1},()=>Array(b.length+1).fill(empty));
        function better(left,right) {
            return left.count>right.count || (left.count===right.count && left.cost<=right.cost)?left:right;
        }
        for(let i=1;i<=a.length;i++) for(let j=1;j<=b.length;j++) {
            let best=better(matrix[i-1][j],matrix[i][j-1]);
            const distance=Math.abs(a[i-1].at-b[j-1].at);
            if(distance<=2) {
                const previous=matrix[i-1][j-1];
                best=better(best,{count:previous.count+1,cost:previous.cost+distance,
                    pairs:[...previous.pairs,{guess:a[i-1],actual:b[j-1]}]});
            }
            matrix[i][j]=best;
        }
        return matrix.at(-1).at(-1).pairs;
    }

    function grade(guesses, expected) {
        const correct=["high","low","BOS","CHoCH"].flatMap(type=>matchSameType(
            guesses.filter(x=>x.type===type),expected.filter(x=>x.type===type)));
        const usedGuesses=new Set(correct.map(x=>x.guess));
        const usedExpected=new Set(correct.map(x=>x.actual));
        const wrongType=[];
        const possible=[];
        for (const guess of guesses) for (const actual of expected) {
            const distance=Math.abs(guess.at-actual.at);
            if(guess.type!==actual.type && distance<=2) possible.push({guess,actual,distance});
        }
        possible.sort((a,b)=>a.distance-b.distance || a.guess.at-b.guess.at || a.actual.at-b.actual.at);
        for (const pair of possible) {
            if(usedGuesses.has(pair.guess) || usedExpected.has(pair.actual)) continue;
            usedGuesses.add(pair.guess);
            usedExpected.add(pair.actual);
            wrongType.push(pair);
        }
        return {correct,wrongType,extra:guesses.filter(x=>!usedGuesses.has(x)),
            missed:expected.filter(x=>!usedExpected.has(x))};
    }
    return {grade};
})();
if (typeof module==="object" && module.exports) module.exports=StructureMarking;
else globalThis.StructureMarking=StructureMarking;
