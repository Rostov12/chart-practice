"use strict";

const explanations = {
    atr_tr: { answer: 11, text: "三個差距為 5、11、6；最大值 11 就是 TR。" },
    atr_stop: { answer: 224, text: "原版 B 用收盤價減兩倍 ATR，所以 240 − 2 × 8 ＝ 224。" },
    sma: { answer: "above", text: "SMA20 是 20 根收盤價的算術平均。原版 B 的突破門檻要看前 20 日最高價。" },
    range: { answer: "hold", text: "97 高於前 10 日最低 96，收盤出場條件尚未成立。" }
};

document.querySelectorAll("form[data-key]").forEach(form => {
    form.addEventListener("submit", event => {
        event.preventDefault();
        const {answer, text} = explanations[form.dataset.key];
        const submitted = new FormData(form).get("answer");
        const correct = typeof answer === "number" ? Number(submitted) === answer : submitted === answer;
        form.querySelector("output").textContent = (correct ? "答對了。 " : "再看一次。 ") + text;
    });
});

