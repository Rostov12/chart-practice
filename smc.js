"use strict";

const SMC = (() => {
    const DAY_MS = 86400000;

    function validate(candles) {
        if (!Array.isArray(candles)) throw new TypeError("Expected an array of UTC candles");
        let previous = null;
        for (const row of candles) {
            if (!Array.isArray(row) || row.length < 5) throw new TypeError("Missing OHLC row");
            const [day,open,high,low,close] = row;
            const stamp = Date.parse(day + "T00:00:00Z");
            if (typeof day !== "string" || !Number.isFinite(stamp) ||
                new Date(stamp).toISOString().slice(0,10) !== day ||
                (previous !== null && stamp-previous !== DAY_MS)) {
                throw new RangeError("Expected consecutive UTC dates");
            }
            if (![open,high,low,close].every(Number.isFinite) ||
                low <= 0 || low > Math.min(open,close) || high < Math.max(open,close)) {
                throw new RangeError("Invalid OHLC price");
            }
            previous = stamp;
        }
    }

    function trendOf(points) {
        const [oldHigh, high] = points.high.slice(-2);
        const [oldLow, low] = points.low.slice(-2);
        if (!oldHigh || !high || !oldLow || !low) return "neutral";
        if (high.price > oldHigh.price && low.price > oldLow.price) return "bull";
        if (high.price < oldHigh.price && low.price < oldLow.price) return "bear";
        return "neutral";
    }

    function detectStructure(candles, {n=3,mode="close"}={}) {
        if (!Number.isSafeInteger(n) || n<1 || !["close","wick"].includes(mode)) {
            throw new RangeError("Invalid pivot size or breakthrough mode");
        }
        validate(candles);
        const points={high:[],low:[]};
        const pivots=[],trends=[],events=[],ambiguous=[];
        const used=new Set();
        let direction="neutral";
        let reversedAt=null;

        for (let at=0;at<candles.length;at++) {
            const [day,,high,low,close]=candles[at];
            const top=points.high.at(-1), bottom=points.low.at(-1);
            const up=(mode==="wick"?high:close);
            const down=(mode==="wick"?low:close);
            const above=top && up>top.price;
            const below=bottom && down<bottom.price;
            if (above && below) {
                ambiguous.push({at,day,high:top.price,low:bottom.price});
            } else if (direction!=="neutral" && (above || below)) {
                const point=above?top:bottom;
                const key=point.kind+":"+point.at;
                if (!used.has(key)) {
                    const side=above?"up":"down";
                    const type=(side==="up")===(direction==="bull")?"BOS":"CHoCH";
                    used.add(key);
                    events.push({type,at,day,direction:side,priorTrend:direction,price:point.price,
                        actual:above?up:down,pivotAt:point.at,pivotConfirmedAt:point.confirmedAt});
                    if (type==="CHoCH") {
                        reversedAt=at;
                        direction="neutral";
                    }
                }
            }

            // Only confirm the candidate whose entire right flank has now closed.
            const center=at-n;
            if (center>=n) {
                const neighbors=candles.slice(center-n,center).concat(candles.slice(center+1,at+1));
                const row=candles[center];
                const criteria=[
                    ["high",2,neighbors.every(bar=>bar[2]<row[2])],
                    ["low",3,neighbors.every(bar=>bar[3]>row[3])]
                ];
                let changed=false;
                for (const [kind,column,qualifies] of criteria) {
                    if (!qualifies) continue;
                    const pivot={kind,at:center,day:row[0],confirmedAt:at,confirmedDay:day,price:row[column]};
                    pivots.push(pivot);
                    points[kind].push(pivot);
                    changed=true;
                }
                if (changed && (reversedAt===null ||
                    (points.high.at(-1)?.at>reversedAt && points.low.at(-1)?.at>reversedAt))) {
                    const candidate=trendOf(points);
                    if (candidate!=="neutral" || reversedAt===null) {
                        direction=candidate;
                        if (candidate!=="neutral") reversedAt=null;
                    }
                }
            }
            const last=trends.at(-1);
            if (last?.direction===direction) last.to=at;
            else trends.push({direction,from:at,to:at});
        }
        return {pivots,trends,events,ambiguous};
    }

    return {detectStructure};
})();

if (typeof module==="object" && module.exports) module.exports=SMC;
else globalThis.SMC=SMC;
