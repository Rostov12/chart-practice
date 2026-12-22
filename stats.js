"use strict";
const source=window.SMC_STATS;
const coverage=document.getElementById("coverage");
const body=document.getElementById("observations");
const sample=document.getElementById("sample");
const eventFilter=document.getElementById("event");
const conclusion=document.getElementById("conclusion");
const caution=document.getElementById("caution");
const fmt=value=>value==null?"—":value.toFixed(2)+"%";
coverage.textContent="BTC-USDT 模擬盤日線｜"+source.first+" 至 "+source.end+" UTC｜"+source.days.toLocaleString()+" 根";
document.getElementById("anomalies").textContent="標記 "+source.flagged.length+" 日："+source.flagged.join("、")+"。";

function renderStats() {
    const rows=source[sample.value].filter(row=>eventFilter.value==="all"||row.type===eventFilter.value);
    const insufficient=rows.filter(row=>row.conclusion==="樣本不足").length;
    const distinct=rows.filter(row=>row.conclusion==="高於隨機基準"||row.conclusion==="低於隨機基準").length;
    conclusion.textContent=insufficient===rows.length
        ? "這 "+rows.length+" 組全部樣本不足，無法判斷是否比隨機日期有明顯差別。"
        : distinct+" 組和隨機基準有明顯差別，"+insufficient+" 組樣本不足；其餘未見明顯差別。";
    caution.textContent=sample.value==="raw"
        ? "原始日線保留異常波動。若平均與中位數差很大，請切換排除異常日的結果比較。"
        : "已排除 "+source.flagged.length+" 個被標記的交易日，並在各連續區段重新計算。";
    body.replaceChildren(...rows.map(row=>{
        const tr=document.createElement("tr");
        const display=[
            row.type+(row.side==="up"?" 向上":" 向下"),row.horizon,row.n,
            fmt(row.p10)+" ～ "+fmt(row.p90),fmt(row.median),fmt(row.mean),fmt(row.win),
            fmt(row.baseline),fmt(row.baselineWin),row.diff===null?"—":row.diff.toFixed(2)+" pp",row.conclusion
        ];
        for(const [i,value] of display.entries()) {
            const cell=document.createElement(i===0?"th":"td");
            if(i===0)cell.scope="row";
            cell.textContent=value;
            tr.append(cell);
        }
        tr.title="30 日區段　"+row.blocks+"；原始平均漲跌　"+fmt(row.rawMean)+
            "；持平　"+row.flat+" 次；校正後收益差區間　"+row.ci.map(fmt).join(" ～ ");
        return tr;
    }));
}
sample.addEventListener("change",renderStats);
eventFilter.addEventListener("change",renderStats);
renderStats();
