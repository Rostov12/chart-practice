"use strict";

const explanations = {
    atr_tr: { answer: 11, text: "三個差距為 5、11、6；最大值 11 就是 TR。" },
    atr_stop: { answer: 224, text: "原版 B 用收盤價減兩倍 ATR，所以 240 − 2 × 8 ＝ 224。" },
    sma: { answer: "above", text: "SMA20 是 20 根收盤價的算術平均。原版 B 的突破門檻要看前 20 日最高價。" },
    range: { answer: "hold", text: "97 高於前 10 日最低 96，收盤出場條件尚未成立。" },
    rsi_zone: { answer: "momentum", text: "76 位於常用的超買區，強勢趨勢中 RSI 可能維持高檔。" },
    rsi_calc: { answer: 75, text: "把 RS＝3 代入 100 − 100 ÷ 4，得到 75。" },
    macd_hist: { answer: .7, text: "柱狀值是 MACD 線減訊號線，所以 1.6 − 0.9 ＝ 0.7。" },
    macd_zero: { answer: "weak", text: "−0.4 大於 −0.7，柱狀值為正；MACD 線低於零，短 EMA 仍低於長 EMA。" },
    volume_ratio: { answer: 1.7, text: "850 ÷ 500 ＝ 1.7 倍，表示這根成交量比前 20 根平均多 70%。" },
    volume_side: { answer: "active", text: "量能支持成交較活躍這個判斷。價格收在前低之下，方向仍看價格本身。" }
};

const forms = [...document.querySelectorAll("form[data-key]")];
const reviewButton = document.getElementById("lesson-review");
const status = document.getElementById("lesson-status");
const storageKey = "chart-practice-lessons-v2";
let attempts = {};
let reviewing = false;

try {
    attempts = JSON.parse(localStorage.getItem(storageKey) || "{}") || {};
} catch (_) {
    // Progress remains available for this session.
}

function showResult(form) {
    const record = attempts[form.dataset.key];
    const output = form.querySelector("output");
    form.reset();
    if (record) {
        form.elements.answer.value = record.submitted;
        output.textContent = (record.correct ? "答對了。 " : "再看一次。 ") +
            explanations[form.dataset.key].text;
    } else {
        output.textContent = "";
    }
}

function showCount() {
    const count = forms.filter(form => attempts[form.dataset.key]?.correct === false).length;
    status.textContent = count ? "還有 " + count + " 題待重練" : "目前沒有錯題";
    reviewButton.textContent = reviewing ? "返回全部教學" : "錯題重練";
    reviewButton.setAttribute("aria-pressed", String(reviewing));
    reviewButton.disabled = count === 0 && !reviewing;
}

reviewButton.addEventListener("click", () => {
    reviewing = !reviewing;
    for (const form of forms) {
        form.hidden = reviewing && attempts[form.dataset.key]?.correct !== false;
        if (reviewing) {
            form.reset();
            form.querySelector("output").textContent = "";
        } else {
            showResult(form);
        }
    }
    for (const section of document.querySelectorAll("section")) {
        section.hidden = reviewing && !section.querySelector("form:not([hidden])");
    }
    showCount();
});

for (const form of forms) {
    showResult(form);
    form.addEventListener("submit", event => {
        event.preventDefault();
        const key = form.dataset.key;
        const {answer, text} = explanations[key];
        const submitted = new FormData(form).get("answer");
        const correct = typeof answer === "number"
            ? submitted !== null && submitted !== "" && Math.abs(Number(submitted) - answer) < 1e-8
            : submitted === answer;
        attempts[key] = {submitted, correct};
        try { localStorage.setItem(storageKey, JSON.stringify(attempts)); } catch (_) {}
        form.querySelector("output").textContent = (correct ? "答對了。 " : "再看一次。 ") + text;
        showCount();
    });
}
showCount();
