"use strict";

const questions = window.QUESTIONS;
const get = id => document.getElementById(id);
const form = get("answer");
const scoreKey = "chart-practice-v2";
const legacyScoreKey = "chart-practice-v1";
// Keep the original published order independent of any future reordering or replacements.
const legacyIds = ["original:BTC-USDT:2026-09-21", "original:BTC-USDT:2026-09-03", "original:BTC-USDT:2026-12-04", "original:BTC-USDT:2026-12-15", "original:ETH-USDT:2026-09-21", "b-intro:BTC-USDT:2026-09-19", "b-intro:BTC-USDT:2026-08-28", "b-intro:BTC-USDT:2026-12-03", "b-intro:BTC-USDT:2026-08-21", "b-intro:BTC-USDT:2026-12-05", "b-intro:ETH-USDT:2026-08-19", "sweep:BTC-USDT:2026-08-25", "sweep:ETH-USDT:2026-08-21", "sweep:SOL-USDT:2026-12-10", "sweep:SOL-USDT:2026-09-27", "sweep:BTC-USDT:2026-08-20", "sweep:ETH-USDT:2026-12-10", "mixed:BTC-USDT:2026-08-24", "mixed:BTC-USDT:2026-11-21", "mixed:BTC-USDT:2026-08-19", "mixed:BTC-USDT:2026-11-20", "mixed:BTC-USDT:2026-11-19", "mixed:BTC-USDT:2026-11-14", "mixed:BTC-USDT:2026-07-20", "mixed:BTC-USDT:2026-07-21"];
const labels = {ENTER: "進場", HOLD: "觀望／續抱", EXIT: "出場",
    BREAKOUT: "收盤突破", SWEEP: "盤中突破後跌回", NEITHER: "兩者皆非", LOW_SWEEP: "掃前低", BREAKDOWN: "收盤跌破",
    PREMIUM: "溢價區（中點以上）", DISCOUNT: "折價區（中點以下）", MID: "中點附近（±0.1 ATR 內）",
    BUY_SIDE: "買方流動性（上方前高外側）", SELL_SIDE: "賣方流動性（下方前低外側）",
    NO_TARGET: "36 根內沒有合格目標", WRONG_ZONE: "方向對，但目前在錯的區",
    ENTER_LONG: "做多（折價區＋上方目標）", ENTER_SHORT: "做空（溢價區＋下方目標）",
    NO_ENTRY: "不進場（中點／方向中性）"};
const number = value => value.toLocaleString("en-US", {maximumFractionDigits: 2});
function loadAnswers() {
    try {
        const saved = localStorage.getItem(scoreKey);
        if (saved !== null) return JSON.parse(saved) || {};
        const old = JSON.parse(localStorage.getItem(legacyScoreKey) || "{}") || {};
        const migrated = {};
        legacyIds.forEach((id, i) => {
            if (Object.hasOwn(old, i) && old[i] && typeof old[i] === "object") migrated[id] = old[i];
        });
        try { localStorage.setItem(scoreKey, JSON.stringify(migrated)); } catch (_) {}
        return migrated;
    } catch (_) {
        return {};
    }
}
const answers = loadAnswers();
const answerFor = i => answers[questions[i].id];
let current = 0;
let retrying = false;
let selectedCandle = null;
let chartGeometry = null;
let reviewQueue = [];
let reviewTimer = null;
const REVIEW_DELAY_MS = 8000;
const atrText = value => price(value,2);
const topicOf = question => question.group || "original";
const indexByGroup = topic => questions.flatMap((question, i) => topicOf(question) === topic ? [i] : []);
const price = (value, precision = 2) => value.toLocaleString("en-US", {maximumFractionDigits: precision});

function updateStopInput() {
    const selected = form.elements.decision.value === "ENTER";
    const mandatory = questions[current].group === "b-intro";
    get("stop-field").hidden = !selected;
    get("stop").required = selected && mandatory;
    get("stop-label").textContent = mandatory ? "初始停損（USDT，四捨五入至小數兩位）" :
        "初始停損（填至小數兩位，可留空）";
}

function explainIntro(question, answer) {
    const today = question.lookback.at(-1);
    const close = today[4];
    if (question.position) {
        const operator = close < question.floor ? "＜" : "≥";
        return "① 題目已有持倉，核對前 10 日低點。\n② 收盤 " + price(close) + " " + operator +
            " 前 10 日低點 " + price(question.floor) + "。\n③ " +
            (operator === "＜" ? "收盤跌破，觸發出場訊號。" :
                "盤中最低為 " + price(today[3]) + "，但收盤未跌破，收盤訊號為續抱。");
    }
    const cross = close > question.ceiling;
    const first = question.yesterday_close <= question.yesterday_ceiling;
    const steps = [
        "① 題目目前空倉。今日收盤 " + price(close) + (cross ? " ＞ " : " ≤ ") +
            "前 20 日高點 " + price(question.ceiling) + "。",
        "② 昨日收盤 " + price(question.yesterday_close) + (first ? " ≤ " : " ＞ ") +
            "昨日的前 20 日高點 " + price(question.yesterday_ceiling) + "。"
    ];
    if (!cross) {
        steps.push("③ 盤中最高 " + price(today[2]) + "，但收盤沒有站上門檻，判定觀望。");
    } else if (!first) {
        steps.push("③ 昨日已突破，因此今日不屬於首次收盤突破，判定觀望。");
    } else {
        steps.push("③ 符合首次收盤突破，判定進場。");
        steps.push("④ 初始停損＝收盤 − 2 × ATR14＝" + price(close) + " − 2 × " +
            price(question.atr, 6) + " ≈ " + question.stop.toFixed(2) + " USDT。");
        if (answer.stop !== "") {
            steps.push("你填的初始停損為 " + price(Number(answer.stop)) + " USDT。");
        }
    }
    return steps.join("\n");
}

function isWrong(question, answer) {
    if (!answer) return false;
    if (answer.decision !== question.decision) return true;
    return stopOutsideTolerance(question, answer);
}

function stopDifference(question, answer) {
    return Number(answer.stop) - Number(question.stop.toFixed(2));
}

function stopOutsideTolerance(question, answer) {
    if (question.decision !== "ENTER" || answer.stop === "" || answer.stop == null) return false;
    const standard = Number(question.stop.toFixed(2));
    const difference = stopDifference(question, answer);
    return !Number.isFinite(difference) || Math.abs(difference) > standard * .0001 + 1e-9;
}

function stopFeedback(question, answer) {
    const difference = stopDifference(question, answer);
    if (!Number.isFinite(difference)) return "訊號正確，停損金額無法判讀";
    return "訊號正確，停損差 " + price(Math.abs(difference)) + " USDT（" +
        (difference > 0 ? "填高" : "填低") + "）";
}

function drawChart(question, revealed) {
    const chart = get("chart");
    const {width, height} = chart.getBoundingClientRect();
    if (width < 80 || height < 80) return;
    const dpr = window.devicePixelRatio || 1;
    chart.width = Math.round(width * dpr);
    chart.height = Math.round(height * dpr);
    const ctx = chart.getContext("2d");
    ctx.scale(dpr, dpr);
    const rows = revealed ? question.lookback.concat(question.future) : question.lookback;
    const cutoff = question.lookback.length;
    const selected = new Set(Array.from(get("overlays").querySelectorAll(":checked"), box => box.value));
    const ict = !!question.ict;
    const showAtr = !ict && selected.has("atr");
    const left = 12, right = width - 58, top = 16, bottom = height - (showAtr ? 109 : 30);
    const stop = revealed && question.decision === "ENTER" ? question.stop : null;
    const step = (right - left) / rows.length;
    chartGeometry = {left, right, top, bottom, step, rows};
    const lineColors = {ceiling: "#f2d284", floor: "#f3a6e2", sma: "#80c9fa", atr: "#b7a3ff"};
    const overlays = ict ? [] : ["ceiling", "floor", "sma"].filter(key => selected.has(key));
    const levels = ict ? [question.ict.H, question.ict.L, question.ict.M] : overlays.flatMap(key => question.indicators[key].slice(0, rows.length));
    let low = Math.min(...levels, ...rows.map(row => row[3]), stop ?? Infinity);
    let high = Math.max(...levels, ...rows.map(row => row[2]), stop ?? -Infinity);
    function line(values, projectY, color) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        for (let i = 0; i < rows.length; i++) {
            const x = left + (i + .5) * step;
            if (i === 0) ctx.moveTo(x, projectY(values[i]));
            else ctx.lineTo(x, projectY(values[i]));
        }
        ctx.stroke();
        ctx.lineWidth = 1;
    }
    const pad = Math.max((high - low) * .08, .01);
    low -= pad;
    high += pad;
    const y = value => bottom - (value - low) * (bottom - top) / (high - low);
    if (revealed) {
        ctx.fillStyle = "#203431";
        ctx.fillRect(left + cutoff * step, top, right - left - cutoff * step, bottom - top);
    }
    ctx.font = "11px system-ui";
    const roughTick = Math.max(1,(high-low)/4);
    const magnitude = Math.max(1,10 ** Math.floor(Math.log10(roughTick)));
    const tickSize = Math.ceil(roughTick/magnitude) * magnitude;
    for (let value = Math.ceil(low/tickSize)*tickSize; value <= high; value += tickSize) {
        ctx.strokeStyle = "#273844";
        ctx.beginPath();
        ctx.moveTo(left, y(value)); ctx.lineTo(right, y(value)); ctx.stroke();
        ctx.fillStyle = "#afc2cb";
        ctx.fillText(number(value), right + 6, y(value) + 4);
    }
    overlays.forEach(key => line(question.indicators[key], y, lineColors[key]));
    if (ict) {
        for (const [value,label,color] of [[question.ict.H,"36 根高","#f2d284"],[question.ict.L,"36 根低","#f3a6e2"],[question.ict.M,"中點","#80c9fa"]]) {
            ctx.strokeStyle=color; ctx.setLineDash([4,4]); ctx.beginPath(); ctx.moveTo(left,y(value)); ctx.lineTo(right,y(value)); ctx.stroke(); ctx.setLineDash([]);
            ctx.fillStyle=color; ctx.fillText(label,right-62,y(value)-4);
        }
        if (revealed && question.ict.pivot_target) {
            const target=question.ict.pivot_target, outside=target.price+(target.type==="high"?1:-1)*.1*question.ict.atr;
            ctx.strokeStyle="#ffa56b"; ctx.setLineDash([3,3]); ctx.beginPath();ctx.moveTo(left,y(outside));ctx.lineTo(right,y(outside));ctx.stroke();ctx.setLineDash([]);
        }
    }
    if (showAtr) {
        const values = question.indicators.atr.slice(0, rows.length);
        const min = Math.min(...values), max = Math.max(...values);
        const atrY = value => height - 29 - 47 * ((value - min) / Math.max(max - min, .01));
        if (revealed) {
            ctx.fillStyle = "#203431";
            ctx.fillRect(left + cutoff * step, bottom + 14, right - left - cutoff * step, 67);
        }
        line(values, atrY, lineColors.atr);
        ctx.fillStyle = lineColors.atr;
        ctx.fillText("ATR14", right + 3, bottom + 27);
        ctx.fillText(atrText(question.atr), right + 3, bottom + 44);
    }
    rows.forEach(([date, open, highPrice, lowPrice, close], index) => {
        const center = left + (index + .5) * step;
        ctx.fillStyle = ctx.strokeStyle = open <= close ? "#83e4c7" : "#ff9e9e";
        ctx.beginPath();
        ctx.moveTo(center, y(highPrice)); ctx.lineTo(center, y(lowPrice)); ctx.stroke();
        ctx.fillRect(center - step * .28, Math.min(y(open), y(close)), step * .56,
            Math.max(1, Math.abs(y(open) - y(close))));
        if ([0, Math.floor(cutoff / 2), rows.length - 1].includes(index)) {
            ctx.fillStyle = "#afc2cb";
            ctx.fillText(date.slice(5), Math.min(center, right - 27), height - 10);
        }
    });
    if (stop !== null) {
        ctx.strokeStyle = "#ffa56b";
        ctx.setLineDash([5,4]);
        ctx.beginPath(); ctx.moveTo(left + cutoff*step,y(stop)); ctx.lineTo(right,y(stop)); ctx.stroke();
        ctx.setLineDash([]);
        const hit = question.future.findIndex(row => row[3] <= stop);
        if (hit !== -1) {
            ctx.fillStyle = "#ffa56b";
            ctx.beginPath();
            ctx.arc(left+(cutoff+hit+.5)*step,y(stop),4,0,2*Math.PI);
            ctx.fill();
        }
    }
    if (selectedCandle !== null && selectedCandle < rows.length) {
        const x = left + (selectedCandle + .5) * step;
        ctx.strokeStyle = "#ebf2f5";
        ctx.setLineDash([3,3]);
        ctx.beginPath(); ctx.moveTo(x,top); ctx.lineTo(x,bottom); ctx.stroke();
        ctx.setLineDash([]);
    }
    chart.setAttribute("aria-label", question.symbol + (revealed ? (" 日線，含交卷後 " + question.future.length + " 根") : " 日線，只到決策日"));
}

function explainSweep(question) {
    const last = question.lookback.at(-1);
    const level = question.ceiling;
    const high = last[2], close = last[4];
    const atEnd = question.future.at(-1)[4];
    const move = 100 * (atEnd / close - 1);
    const verdict = {
        BREAKOUT: "收盤站在前高上方，分類為收盤突破。",
        SWEEP: "盤中越過前高，但收盤落到前高下方，分類為掃前高。",
        NEITHER: "這根 K 線沒有同時符合任何一種突破定義。碰到或收在門檻上也不算嚴格突破。"
    };
    const comparison = (value, threshold) => value > threshold ? "＞" : value < threshold ? "＜" : "＝";
    return [
        "① 前 20 根完整日 K 的最高價是 " + price(level, 8) + "，不含今天。",
        "② 今日最高 " + price(high, 8) + " " + comparison(high,level) + " 前高；收盤 " +
            price(close, 8) + " " + comparison(close,level) + " 前高。",
        "③ " + verdict[question.decision],
        "後續 " + question.future.length + " 根日 K 的最後收盤為 " + number(atEnd) +
            "，相對決策日收盤變動 " + (move > 0 ? "+" : "") + move.toFixed(2) + "%。"
    ].join("\n");
}

function explainMixed(question) {
    const [, , high, low, close] = question.lookback.at(-1);
    const {ceiling, floor} = question;
    const crossesHigh = question.decision === "SWEEP" || question.decision === "BREAKOUT";
    const comparison = (a,b) => a > b ? "＞" : a < b ? "＜" : "＝";
    const reason = {
        SWEEP: "最高價越過前高，收盤回到前高下方，判定掃前高。",
        LOW_SWEEP: "最低價越過前低，收盤回到前低上方，判定掃前低。",
        BREAKOUT: "收盤仍在前高上方，判定收盤突破。",
        BREAKDOWN: "收盤仍在前低下方，判定收盤跌破。"
    };
    const level = crossesHigh ? ceiling : floor;
    const threshold = crossesHigh ? "前高" : "前低";
    const extreme = crossesHigh ? high : low;
    const lastClose = question.future.at(-1)[4];
    const change = ((lastClose / close - 1) * 100).toFixed(2);
    const detail = question.decision === "NEITHER"
        ? "② 今日最高 " + price(high,8) + " " + comparison(high,ceiling) +
            " 前高，最低 " + price(low,8) + " " + comparison(low,floor) +
            " 前低，收盤 " + price(close,8) + " 位於區間內。"
        : "② 今日" + (crossesHigh ? "最高 " : "最低 ") + price(extreme,8) + " " +
            comparison(extreme,level) + " " + threshold + "；收盤 " + price(close,8) +
            " " + comparison(close,level) + " " + threshold + "。";
    return [
        "① 前 20 根日 K 的高點是 " + price(ceiling,8) + "、低點是 " + price(floor,8) + "，都不含今天。",
        detail,
        "③ " + (question.decision === "NEITHER" ? "未越過前高或前低，判定兩者皆非。" : reason[question.decision]),
        "後續 " + question.future.length + " 根日 K 最後收盤 " + number(lastClose) +
            "，相對決策日收盤變動 " + (Number(change) > 0 ? "+" : "") + change + "%。"
    ].join("\n");
}

function renderChoices(topic) {
    const pattern = topic === "sweep" || topic === "mixed";
    const fieldset = get("choices");
    const legend = document.createElement("legend");
    legend.textContent = pattern ? "選擇 K 線型態" : "選擇訊號";
    const options = topic === "ict-zone" ? ["PREMIUM","DISCOUNT","MID"] :
        topic === "ict-liquidity" ? ["BUY_SIDE","SELL_SIDE","NO_TARGET"] :
        topic === "ict-enter" ? ["ENTER_LONG","ENTER_SHORT","WRONG_ZONE","NO_TARGET","NO_ENTRY"] :
        topic === "mixed" ? ["SWEEP","LOW_SWEEP","BREAKOUT","BREAKDOWN","NEITHER"] :
        pattern ? ["BREAKOUT","SWEEP","NEITHER"] : ["ENTER","HOLD","EXIT"];
    fieldset.replaceChildren(legend, ...options.map(value => {
        const label = document.createElement("label");
        label.className = "choice";
        const input = document.createElement("input");
        input.name = "decision";
        input.type = "radio";
        input.value = value;
        input.required = true;
        label.append(input, document.createTextNode(topic === "mixed" && value === "SWEEP" ? "掃前高" : labels[value]));
        return label;
    }));
}

function explain(question, answer) {
    if (question.ict) {
        const {H,L,M,atr,direction,pivot_target,reason}=question.ict;
        const target=pivot_target ? `已確認${pivot_target.type==="high"?"前高":"前低"} ${pivot_target.date} @ ${price(pivot_target.price)}；外側示意 ${price(pivot_target.price+(pivot_target.type==="high"?1:-1)*.1*atr)}。` : "36 根內沒有合格目標。";
        return `36 根高／低 ${price(H)}／${price(L)}，中點 ${price(M)}，ATR14 ${price(atr)}。\n方向：${{long:"偏多",short:"偏空",neutral:"中性"}[direction]}。${reason}\n${target}`;
    }
    if (question.group === "mixed") return explainMixed(question);
    if (question.group === "sweep") return explainSweep(question);
    if (question.group === "b-intro") return explainIntro(question, answer);
    if (question.decision === "ENTER") {
        const stop = Number((question.stop).toFixed(2));
        const submitted = answer.stop === "" ? "" :
            (!stopOutsideTolerance(question, answer) ? "你的停損計算正確。" : "你的停損是 " + number(Number(answer.stop)) + "。");
        return "收盤首次突破前 20 日高點。初始停損為收盤減 2 × ATR14，得到 " + number(stop) + " USDT。" + submitted;
    }
    if (question.decision === "EXIT") return "題目已有持倉。收盤低於前 10 日最低點，符合出場條件。";
    if (question.intraday) return "盤中超過前 20 日高點，但收盤跌回門檻，原版 B 繼續觀望。";
    return "收盤未滿足原版 B 的進場條件，維持空倉。";
}

function choiceLabel(topic, value) {
    return topic === "mixed" && value === "SWEEP" ? "掃前高" : labels[value];
}

function stopOutcome(question, revealed) {
    const output = get("stop-outcome");
    output.hidden = !revealed || question.decision !== "ENTER";
    output.textContent = "";
    if (output.hidden) return;
    const hit = question.future.find(row=>row[3] <= question.stop);
    const count = question.future.length;
    output.textContent = "橘色虛線為初始停損 " + price(question.stop) + " USDT。後續 " + count +
        " 根日 K" + (hit ? "於 " + hit[0] + " UTC 首次觸及（當日最低 " + price(hit[3],8) + "）。" :
            "均未觸及。") + (count < 10 ? "這題只有 " + count + " 根後續 K 線。" : "") +
        "以日線最低價判讀觸及，實際委託成交另看成交資料。";
}

function clearReviewTimer() {
    clearTimeout(reviewTimer);
    reviewTimer = null;
}
function hideReviewControls() {
    clearReviewTimer();
    get("review-controls").hidden = true;
}
function leaveReview() {
    hideReviewControls();
    reviewQueue = [];
}
function scrollToChart() {
    if (window.matchMedia("(max-width: 800px)").matches) {
        get("chart").scrollIntoView({block:"start",behavior:"instant"});
    }
}
function nextReviewQuestion() {
    hideReviewControls();
    const next = reviewQueue.shift();
    if (next === undefined) return;
    render(next,true);
    scrollToChart();
}
function prepareReviewAdvance() {
    if (!reviewQueue.length) return;
    get("next").hidden = true;
    get("review-controls").hidden = false;
    get("pause-review").hidden = false;
    get("review-countdown").textContent = "8 秒後跳到下一個錯題，可暫停閱讀。";
    reviewTimer = setTimeout(nextReviewQuestion,REVIEW_DELAY_MS);
}

function render(index, retry = false) {
    hideReviewControls();
    current = index;
    retrying = retry;
    const question = questions[index];
    const answer = retry ? null : answerFor(index);
    selectedCandle = null;
    get("candle-info").textContent = "點按 K 棒查看 OHLC，也可用左右方向鍵。";
    const topic = topicOf(question);
    const ict = !!question.ict;
    const mixed = topic === "mixed";
    const pattern = topic === "sweep" || mixed;
    renderChoices(topic);
    get("question-title").textContent = topic === "ict-zone" ? "收盤在區間中點哪一側？" : topic === "ict-liquidity" ? "下一個合格流動性目標在哪邊？" : topic === "ict-enter" ? "方向、區域和目標合看，可否進場？" : pattern ? "這根 K 線是哪一種？" : "這天收盤，你會怎麼判斷？";
    get("question-instructions").textContent = ict ? "只用決策日及以前 36 根日 K 判斷；交卷後顯示目標與後續 10 根。" : mixed
        ? "以前 20 根完整日 K 的高低點為門檻：盤中越線後收回，還是收盤仍在門檻外？"
        : pattern ? "以決策日前 20 根日 K 的最高價為基準。交卷後揭曉後續 10 根日 K。"
        : "依原版 B 作答。交卷後依題目資料揭曉接下來 5～10 根日 K。";
    get("floor-overlay").textContent = mixed ? "前 20 日低" : "前 10 日低";
    get("threshold-caption").textContent = mixed ? "前 20 日高點" : "適用門檻";
    get("lower-card").hidden = !mixed;
    get("lower-threshold").textContent = ict ? "" : price(question.floor,8);
    get("lower-card").parentElement.classList.toggle("two-thresholds",mixed);
    const indexes = indexByGroup(topic);
    const wrongCount = indexes.filter(i => isWrong(questions[i], answerFor(i))).length;
    for (const button of get("groups").querySelectorAll("button")) {
        button.setAttribute("aria-current", String(button.dataset.group === topic));
    }
    const review = get("review");
    review.hidden = wrongCount === 0 && !retry;
    review.textContent = retry ? "返回原作答" : "錯題重練（" + wrongCount + "）";
    get("review-note").hidden = !retry;
    const reveal = get("reveal-note");
    reveal.hidden = !answer;
    reveal.textContent = answer ? "已揭曉後續 " + question.future.length + " 根日 K" : "";
    get("asset").textContent = question.symbol;
    get("date").textContent = question.lookback.at(-1)[0] + " UTC 日線";
    get("position").textContent = ict ? (topic === "ict-zone" ? "區域判斷" : {long:"偏多",short:"偏空",neutral:"方向中性"}[question.ict.direction]) : pattern ? "型態辨識" : question.position ? "已有持倉" : "目前空倉";
    const last = question.lookback.at(-1);
    const previous = question.lookback.at(-2);
    get("close").textContent = price(last[4],8);
    get("day-range").textContent = price(last[2],8) + " ／ " + price(last[3],8);
    get("yesterday-card").hidden = get("prior-high-card").hidden = pattern || ict;
    get("yesterday-close").textContent = price(previous[4],8);
    get("yesterday-high").textContent = price(Math.max(...question.lookback.slice(-22,-2).map(row=>row[2])),8);
    get("threshold-caption").textContent = ict ? "36 根高／低／中點" : mixed ? "前 20 日高點" : "適用門檻";
    get("threshold").textContent = ict ? [question.ict.H,question.ict.L,question.ict.M].map(x=>price(x)).join(" ／ ") : mixed ? price(question.ceiling,8) : number(question.position ? question.floor : question.ceiling);
    get("atr").textContent = atrText(ict ? question.ict.atr : question.atr);
    get("overlays").hidden = ict;
    get("questions").replaceChildren(...indexes.map((i, position) => {
        const button = document.createElement("button");
        const wrong = isWrong(questions[i], answerFor(i));
        button.className = "tab" + (answerFor(i) && !wrong ? " done" : "");
        button.textContent = String(position + 1).padStart(2, "0");
        button.setAttribute("aria-label", "第 " + (position + 1) + " 題" + (wrong ? "，待重練" : answerFor(i) ? "，已完成" : ""));
        button.setAttribute("aria-current", String(i === index));
        button.addEventListener("click", () => { leaveReview(); render(i); });
        return button;
    }));
    form.reset();
    if (answer) {
        form.elements.decision.value = answer.decision;
        get("reason").value = answer.reason;
        get("stop").value = answer.stop;
        get("verdict").className = isWrong(question, answer) ? "wrong" : "";
        const correct = choiceLabel(topic,question.decision);
        if (answer.decision !== question.decision) {
            get("verdict").textContent = "答錯：你選 " + (choiceLabel(topic,answer.decision) || "未辨識") + "，正確是 " + correct;
        } else if (stopOutsideTolerance(question,answer)) {
            get("verdict").textContent = stopFeedback(question,answer);
        } else {
            get("verdict").textContent = "答對：" + correct;
        }
        get("explainer").textContent = explain(question, answer);
    }
    updateStopInput();
    get("choices").disabled = !!answer;
    get("reason").readOnly = get("stop").readOnly = !!answer;
    get("submit").hidden = !!answer;
    get("feedback").hidden = !answer;
    get("next").hidden = !answer || index === indexes.at(-1);
    const score = get("group-score");
    score.hidden = retry || !indexes.every(i=>answerFor(i));
    score.textContent = score.hidden ? "" : "本題組總分 " + indexes.filter(i=>!isWrong(questions[i],answerFor(i))).length +
        "／" + indexes.length + "。總分依每題最近一次作答計算。";
    stopOutcome(question, !!answer);
    drawChart(question, !!answer);
}

form.addEventListener("change", updateStopInput);
form.addEventListener("submit", event => {
    event.preventDefault();
    if ((!retrying && answerFor(current)) || !form.elements.decision.value) return;
    const wasRetry = retrying;
    const decision = form.elements.decision.value;
    answers[questions[current].id] = {
        decision,
        reason: get("reason").value.trim(),
        stop: decision === "ENTER" ? get("stop").value : ""
    };
    try { localStorage.setItem(scoreKey, JSON.stringify(answers)); } catch (_) {}
    render(current);
    if (wasRetry) prepareReviewAdvance();
});
get("pause-review").addEventListener("click",()=>{
    clearReviewTimer();
    get("pause-review").hidden = true;
    get("review-countdown").textContent = "已暫停。";
});
get("next-review").addEventListener("click",nextReviewQuestion);
get("review").addEventListener("click", () => {
    if (retrying) {
        leaveReview();
        render(current);
        return;
    }
    reviewQueue = indexByGroup(topicOf(questions[current])).filter(i => isWrong(questions[i], answerFor(i)));
    nextReviewQuestion();
});
get("next").addEventListener("click", () => {
    const indexes = indexByGroup(topicOf(questions[current]));
    const next = indexes[indexes.indexOf(current) + 1];
    if (next !== undefined) { leaveReview(); render(next); scrollToChart(); }
});
for (const button of get("groups").querySelectorAll("button")) {
    button.addEventListener("click", () => {
        const group = button.dataset.group, first = indexByGroup(group)[0];
        if (first === undefined || (questions.some(q=>q.ict) && !group.startsWith("ict-"))) {
            location.href = "?group=" + encodeURIComponent(group); return;
        }
        history.pushState(null, "", "?group=" + encodeURIComponent(group));
        leaveReview(); render(first);
    });
}
get("overlays").addEventListener("change", () => drawChart(questions[current], !retrying && !!answerFor(current)));
new ResizeObserver(() => drawChart(questions[current], !retrying && !!answerFor(current))).observe(get("chart"));
function showCandle(index) {
    const row = chartGeometry?.rows[index];
    if (!row) return;
    selectedCandle = index;
    const [date,open,high,low,close] = row;
    get("candle-info").textContent = date + " UTC｜開 " + price(open,8) + "｜高 " + price(high,8) +
        "｜低 " + price(low,8) + "｜收 " + price(close,8);
    drawChart(questions[current], !retrying && !!answerFor(current));
}
get("chart").addEventListener("click", event => {
    if (!chartGeometry) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    const {left,right,top,bottom,step} = chartGeometry;
    if (x >= left && x < right && y >= top && y <= bottom) showCandle(Math.floor((x-left)/step));
});
get("chart").addEventListener("keydown", event => {
    if (!chartGeometry || !["ArrowLeft","ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const last = chartGeometry.rows.length - 1;
    const index = selectedCandle === null ? last : selectedCandle + (event.key === "ArrowLeft" ? -1 : 1);
    showCandle(Math.max(0,Math.min(last,index)));
});
const initialGroup = new URLSearchParams(location.search).get("group");
render(indexByGroup(initialGroup)[0] ?? 0);

