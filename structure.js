"use strict";

const find=id=>document.getElementById(id);
const drills=window.STRUCTURE_DRILLS;
const keys=["high","low","BOS","CHoCH"];
const labels={high:"擺動高",low:"擺動低",BOS:"BOS",CHoCH:"CHoCH"};
const glyphs={high:"H",low:"L",BOS:"B",CHoCH:"C"};
const chart=find("structure-chart");
let problem=drills[0], active="high", marks=[], official=[], result=null, chosenBar=null, geometry=null;
const format=value=>value.toLocaleString("en-US",{maximumFractionDigits:2});
const n=()=>Number(find("pivot-size").value);
const mode=()=>find("mode").value;

function buttons() {
    find("drills").replaceChildren(...drills.map((drill,i)=>{
        const button=document.createElement("button");
        button.textContent="第 "+(i+1)+" 題";
        button.setAttribute("aria-current", String(drill===problem));
        button.addEventListener("click",()=>openDrill(drill));
        return button;
    }));
    find("markers").replaceChildren(...keys.map(key=>{
        const button=document.createElement("button");
        button.textContent=labels[key];
        button.dataset.type=key;
        button.setAttribute("aria-pressed",String(key===active));
        button.addEventListener("click",()=>{
            active=key;
            for (const option of find("markers").querySelectorAll("button")) {
                option.setAttribute("aria-pressed",String(option.dataset.type===active));
            }
        });
        return button;
    }));
}

function openDrill(drill) {
    problem=drill;
    chosenBar=null;
    marks=[];
    clearResult();
    find("scroller").scrollLeft=0;
    find("period").textContent=drill.rows[drill.visibleFrom][0]+" 至 "+drill.rows.at(-1)[0]+" UTC";
    updateBar();
    buttons();
    draw();
}

function clearResult() {
    official=[];
    result=null;
    find("results").hidden=true;
    find("submit").disabled=false;
}

function annotationY(type, row, y) {
    return type==="high" || type==="BOS" ? y(row[2])-9 : y(row[3])+12;
}

function draw() {
    const rect=chart.getBoundingClientRect();
    const ratio=window.devicePixelRatio||1;
    const width=rect.width, height=rect.height;
    if (!width || !height) return;
    chart.width=Math.round(width*ratio);
    chart.height=Math.round(height*ratio);
    const ctx=chart.getContext("2d");
    ctx.scale(ratio,ratio);
    const rows=problem.rows.slice(problem.visibleFrom);
    const left=14,right=width-63,top=36,bottom=height-27;
    const step=(right-left)/rows.length;
    const x=i=>left+(i-problem.visibleFrom+.5)*step;
    const low=Math.min(...rows.map(r=>r[3])), high=Math.max(...rows.map(r=>r[2]));
    const y=value=>bottom-(value-low)*(bottom-top)/Math.max(1,high-low);
    geometry={left,right,top,bottom,step};
    ctx.fillStyle="#22303b";
    ctx.fillRect(left,top-15,(problem.gradedFrom-problem.visibleFrom)*step,bottom-top+15);
    ctx.font="11px system-ui";
    ctx.fillStyle="#bdcbd2";
    ctx.fillText("參考區",left+7,top-22);
    for(let tick=0;tick<=4;tick++) {
        const value=low+(high-low)*tick/4;
        ctx.strokeStyle="#2a3b48";
        ctx.beginPath();ctx.moveTo(left,y(value));ctx.lineTo(right,y(value));ctx.stroke();
        ctx.fillStyle="#a8bac5";ctx.fillText(format(Math.round(value)),right+5,y(value)+3);
    }
    rows.forEach(([day,open,high,low,close],i)=>{
        const absolute=i+problem.visibleFrom;
        const center=x(absolute);
        ctx.fillStyle=ctx.strokeStyle=close>=open?"#83e4c7":"#ff9e9e";
        ctx.beginPath();ctx.moveTo(center,y(high));ctx.lineTo(center,y(low));ctx.stroke();
        ctx.fillRect(center-step*.29,Math.min(y(open),y(close)),step*.58,Math.max(1,Math.abs(y(open)-y(close))));
        if(i%12===0 || i===rows.length-1) {
            ctx.fillStyle="#a8bac5";
            ctx.fillText(day.slice(5),center-12,height-8);
        }
    });
    if(chosenBar!==null) {
        ctx.strokeStyle="#f1f6f8";ctx.setLineDash([3,3]);
        ctx.beginPath();ctx.moveTo(x(chosenBar),top);ctx.lineTo(x(chosenBar),bottom);ctx.stroke();
        ctx.setLineDash([]);
    }
    for(const [list,color] of [[marks,"#8bd3ff"],[official,"#f5b877"]]) for(const marker of list) {
        const px=x(marker.at)+(list===official?3:-3);
        const py=annotationY(marker.type,problem.rows[marker.at],y)+(list===official?-7:4);
        ctx.fillStyle=color;
        ctx.strokeStyle=color;
        ctx.beginPath();ctx.arc(px,py,5,0,2*Math.PI);
        if(list===official)ctx.fill();else ctx.stroke();
        ctx.fillStyle=list===official?"#18212b":color;
        ctx.font="bold 8px system-ui";
        ctx.fillText(glyphs[marker.type],px-2.8,py+3);
    }
}

function updateBar(message="") {
    const row=problem.rows[chosenBar];
    find("bar").textContent=row?row[0]+" UTC｜開 "+format(row[1])+" 高 "+format(row[2])+
        " 低 "+format(row[3])+" 收 "+format(row[4])+"。"+message:
        "點選評分區的 K 棒。已放置 "+marks.length+" 個標記。";
}

function mark(index) {
    if(index<problem.visibleFrom || index>=problem.rows.length)return;
    chosenBar=index;
    if(result) {
        updateBar("已交卷；可清除本題後重練。");
    } else if(index<problem.gradedFrom) {
        updateBar("這根屬於參考區。");
    } else if((active==="high" || active==="low") && index+n()>=problem.rows.length) {
        updateBar("右邊不足 N 根，不能確認擺動點。");
    } else {
        const existing=marks.findIndex(item=>item.type===active && item.at===index);
        if(existing===-1) marks.push({type:active,at:index});else marks.splice(existing,1);
        updateBar((existing===-1?"已標記":"已取消")+labels[active]+"。");
    }
    draw();
}

function sentence(marker) {
    if(marker.type==="high" || marker.type==="low") {
        return marker.day+" 的"+labels[marker.type]+" "+format(marker.price)+
            " 嚴格"+(marker.type==="high"?"高":"低")+"於左右各 "+n()+" 根，於 "+marker.confirmedDay+" 收盤確認。";
    }
    const orientation=marker.direction==="up"?"上":"下";
    return marker.day+" 的"+(mode()==="close"?"收盤":"影線")+" "+format(marker.actual)+" 向"+orientation+
        "越過 "+problem.rows[marker.pivotAt][0]+" 的已確認門檻 "+format(marker.price)+"，"+
        (marker.type==="BOS"?"方向與原趨勢相同。":"首次和原趨勢相反。");
}

function submit() {
    if(!find("pivot-size").reportValidity())return;
    const data=SMC.detectStructure(problem.rows,{n:n(),mode:mode()});
    const pivots=data.pivots.filter(p=>p.at>=problem.gradedFrom).map(p=>({...p,type:p.kind}));
    official=[...pivots,...data.events.filter(e=>e.at>=problem.gradedFrom)].sort((a,b)=>a.at-b.at);
    result=StructureMarking.grade(marks,official);
    const {correct,wrongType,extra,missed}=result;
    find("grade-summary").textContent="正確 "+correct.length+"｜錯類 "+wrongType.length+
        "｜多標 "+extra.length+"｜漏標 "+missed.length+
        (data.ambiguous.some(e=>e.at>=problem.gradedFrom)?"。雙側影線同根越線的日期不列事件。":"。");
    const details=[
        ...correct.map(({guess,actual})=>"答對 "+labels[actual.type]+"："+sentence(actual)),
        ...wrongType.map(({guess,actual})=>"錯類 "+problem.rows[guess.at][0]+"：你標了 "+labels[guess.type]+"。"+sentence(actual)),
        ...missed.map(actual=>"漏標 "+labels[actual.type]+"："+sentence(actual)),
        ...extra.map(guess=>"多標 "+problem.rows[guess.at][0]+" "+labels[guess.type]+"：附近 ±2 根沒有可配對的標準標記。")
    ];
    find("grade-details").replaceChildren(...details.map(text=>{
        const item=document.createElement("li");
        item.textContent=text;
        return item;
    }));
    find("results").hidden=false;
    find("submit").disabled=true;
    draw();
}

chart.addEventListener("click",event=>{
    if(!geometry)return;
    const rect=chart.getBoundingClientRect();
    const x=event.clientX-rect.left;
    if(x>=geometry.left && x<geometry.right)mark(problem.visibleFrom+Math.floor((x-geometry.left)/geometry.step));
});
chart.addEventListener("keydown",event=>{
    if(event.key==="Enter" && chosenBar!==null) mark(chosenBar);
    else if(["ArrowLeft","ArrowRight"].includes(event.key)) {
        event.preventDefault();
        const delta=event.key==="ArrowLeft"?-1:1;
        chosenBar=Math.max(problem.visibleFrom,Math.min(problem.rows.length-1,(chosenBar??problem.gradedFrom)+delta));
        find("scroller").scrollLeft=Math.max(0,(chosenBar-problem.visibleFrom)*geometry.step-120);
        updateBar();draw();
    }
});
find("submit").addEventListener("click",submit);
find("reset").addEventListener("click",()=>openDrill(problem));
for(const id of ["pivot-size","mode"]) find(id).addEventListener("change",()=>{
    marks=[];clearResult();updateBar("參數已變更，已清除本題標記。");draw();
});
new ResizeObserver(draw).observe(find("scroller"));
openDrill(problem);
