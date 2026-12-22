"use strict";

const questions = window.QUESTIONS;
const get = id => document.getElementById(id);
const form = get("answer");
const scoreKey = "chart-practice-v1";
const labels = {ENTER: "進場", HOLD: "觀望／續抱", EXIT: "出場"};
const number = value => value.toLocaleString("en-US", {maximumFractionDigits: 2});
let answers = {};
try {
    answers = JSON.parse(localStorage.getItem(scoreKey) || "{}") || {};
} catch (_) {
    // Answers remain available for this session when storage is disabled.
}
let current = 0;
let retrying = false;

function isWrong(question, answer) {
    if (!answer) return false;
    if (answer.decision !== question.decision) return true;
    return question.decision === "ENTER" && answer.stop !== "" &&
        Math.abs(Number(answer.stop) - Number(question.stop.toFixed(2))) >= .011;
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
    const showAtr = selected.has("atr");
    const left = 12, right = width - 58, top = 16, bottom = height - (showAtr ? 109 : 30);
    const step = (right - left) / rows.length;
    const lineColors = {ceiling: "#f2d284", floor: "#f3a6e2", sma: "#80c9fa", atr: "#b7a3ff"};
    const overlays = ["ceiling", "floor", "sma"].filter(key => selected.has(key));
    const levels = overlays.flatMap(key => question.indicators[key].slice(0, rows.length));
    let low = Math.min(...levels, ...rows.map(row => row[3]));
    let high = Math.max(...levels, ...rows.map(row => row[2]));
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
    for (let tick = 0; tick <= 4; tick++) {
        const value = low + tick * (high - low) / 4;
        ctx.strokeStyle = "#273844";
        ctx.beginPath();
        ctx.moveTo(left, y(value)); ctx.lineTo(right, y(value)); ctx.stroke();
        ctx.fillStyle = "#afc2cb";
        ctx.fillText(number(value), right + 6, y(value) + 4);
    }
    overlays.forEach(key => line(question.indicators[key], y, lineColors[key]));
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
        ctx.fillText(number(values.at(-1)), right + 3, bottom + 44);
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
    chart.setAttribute("aria-label", question.symbol + (revealed ? (" 日線，含交卷後 " + question.future.length + " 根") : " 日線，只到決策日"));
}

function explain(question, answer) {
    if (question.decision === "ENTER") {
        const stop = Number((question.stop).toFixed(2));
        const submitted = answer.stop === "" ? "" :
            (Math.abs(Number(answer.stop) - stop) < .011 ? "你的停損計算正確。" : "你的停損是 " + number(Number(answer.stop)) + "。");
        return "收盤首次突破前 20 日高點。初始停損為收盤減 2 × ATR14，得到 " + number(stop) + " USDT。" + submitted;
    }
    if (question.decision === "EXIT") return "題目已有持倉。收盤低於前 10 日最低點，符合出場條件。";
    if (question.intraday) return "盤中超過前 20 日高點，但收盤跌回門檻，原版 B 繼續觀望。";
    return "收盤未滿足原版 B 的進場條件，維持空倉。";
}

function render(index, retry = false) {
    current = index;
    retrying = retry;
    const question = questions[index];
    const answer = retry ? null : answers[index];
    const wrongCount = questions.filter((q, i) => isWrong(q, answers[i])).length;
    const review = get("review");
    review.hidden = wrongCount === 0 && !retry;
    review.textContent = retry ? "返回原作答" : "錯題重練（" + wrongCount + "）";
    get("review-note").hidden = !retry;
    const reveal = get("reveal-note");
    reveal.hidden = !answer;
    reveal.textContent = answer ? "已揭曉後續 " + question.future.length + " 根日 K" : "";
    get("asset").textContent = question.symbol;
    get("date").textContent = question.lookback.at(-1)[0] + " UTC 日線";
    get("position").textContent = question.position ? "已有持倉" : "目前空倉";
    get("close").textContent = number(question.lookback.at(-1)[4]);
    get("threshold").textContent = number(question.position ? question.floor : question.ceiling);
    get("atr").textContent = number(question.atr);
    get("questions").replaceChildren(...questions.map((_, i) => {
        const button = document.createElement("button");
        const wrong = isWrong(questions[i], answers[i]);
        button.className = "tab" + (answers[i] && !wrong ? " done" : "");
        button.textContent = String(i + 1).padStart(2, "0");
        button.setAttribute("aria-label", "第 " + (i + 1) + " 題" + (wrong ? "，待重練" : answers[i] ? "，已完成" : ""));
        button.setAttribute("aria-current", String(i === index));
        button.addEventListener("click", () => render(i));
        return button;
    }));
    form.reset();
    if (answer) {
        form.elements.decision.value = answer.decision;
        get("reason").value = answer.reason;
        get("stop").value = answer.stop;
        get("verdict").className = isWrong(question, answer) ? "wrong" : "";
        get("verdict").textContent = "正確訊號 · " + labels[question.decision];
        get("explainer").textContent = explain(question, answer);
    }
    get("stop-field").hidden = form.elements.decision.value !== "ENTER";
    get("choices").disabled = !!answer;
    get("reason").readOnly = get("stop").readOnly = !!answer;
    get("submit").hidden = !!answer;
    get("feedback").hidden = !answer;
    get("next").hidden = !answer || index === questions.length - 1;
    drawChart(question, !!answer);
}

form.addEventListener("change", () => {
    get("stop-field").hidden = form.elements.decision.value !== "ENTER";
});
form.addEventListener("submit", event => {
    event.preventDefault();
    if ((!retrying && answers[current]) || !form.elements.decision.value) return;
    const decision = form.elements.decision.value;
    answers[current] = {
        decision,
        reason: get("reason").value.trim(),
        stop: decision === "ENTER" ? get("stop").value : ""
    };
    try { localStorage.setItem(scoreKey, JSON.stringify(answers)); } catch (_) {}
    render(current);
});
get("review").addEventListener("click", () => {
    if (retrying) {
        render(current);
        return;
    }
    const firstWrong = questions.findIndex((question, i) => isWrong(question, answers[i]));
    if (firstWrong !== -1) render(firstWrong, true);
});
get("next").addEventListener("click", () => render(current + 1));
get("overlays").addEventListener("change", () => drawChart(questions[current], !retrying && !!answers[current]));
new ResizeObserver(() => drawChart(questions[current], !retrying && !!answers[current])).observe(get("chart"));
render(0);

