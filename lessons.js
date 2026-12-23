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
    volume_side: { answer: "active", text: "量能支持成交較活躍這個判斷。價格收在前低之下，方向仍看價格本身。" },
    ict_zone_mid: { answer: "100", text: "（120＋80）÷2＝100；先取 36 根的高低點。" },
    ict_zone_band: { answer: "MID", text: "收盤等於中點，位於 ±0.1 ATR 容許帶內。" },
    ict_liq_high: { answer: "BUY_SIDE", text: "偏多找上方已確認前高外側。" },
    ict_liq_none: { answer: "NO_TARGET", text: "36 根內無距離合格的下方前低。" },
    ict_enter_short: { answer: "ENTER_SHORT", text: "偏空、溢價區、下方前低目標三項齊備。" },
    ict_enter_wrong: { answer: "WRONG_ZONE", text: "偏多卻位於溢價區；區域判定優先於目標。" },
    ict_enter_none: { answer: "NO_TARGET", text: "方向與折價區吻合，但沒有合格上方前高。" }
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

// Teaching examples use deliberately small, synthetic price sequences.
const chartExamples = {
    atr_tr: {
        closes: [101, 98, 102, 99, 100, 109], last: [107, 111, 106, 109],
        levels: [[100, "昨收 100", "#f2d284"]], caption: "昨收 100。最後一根今高 111、今低 106。"
    },
    atr_stop: {
        closes: [210, 213, 211, 217, 224, 231, 240],
        levels: [[240, "收盤 240", "#f2d284"]], caption: "決策日收盤 240，ATR14 為 8。"
    },
    sma: {
        closes: [95, 97, 96, 99, 98, 101, 106, 108],
        series: [96, 96.4, 96.5, 96.9, 97.1, 97.7, 98.6, 99.5],
        seriesName: "SMA20", caption: "藍線為 SMA20，圖中只截取完整序列的最後八根。"
    },
    range: {
        closes: [105, 103, 104, 100, 98, 101, 97], last: [101, 102, 93, 97],
        levels: [[96, "前 10 日低 96", "#f3a6e2"]], caption: "已有持倉。最後一根盤中最低 93，收在 97。"
    },
    rsi_zone: {
        closes: [95, 97, 96, 99, 103, 107, 109], panel: [48, 51, 48, 56, 64, 72, 76],
        panelName: "RSI14", bands: [30, 70], domain: [0, 100], caption: "下方為 RSI 示意，最後讀值為 76。"
    },
    rsi_calc: {
        closes: [90, 93, 92, 95, 94, 97, 100],
        caption: "上方為漲跌交錯的示意圖。本題直接使用題目給定的平均漲幅 3 與平均跌幅 1。"
    },
    macd_hist: {
        closes: [99, 100, 99, 101, 103, 104, 108], panel: [-.5, -.3, -.4, 0, .5, 1, 1.6],
        signal: [-.3, -.3, -.3, -.15, .1, .5, .9], panelName: "MACD／訊號線", bands: [0],
        caption: "藍線為 MACD 線，粉線為訊號線。最後讀值分別為 1.6 與 0.9。"
    },
    macd_zero: {
        closes: [109, 107, 103, 100, 99, 100, 102], panel: [.1, -.1, -.65, -1.1, -1.2, -.9, -.4],
        signal: [.2, .1, -.2, -.5, -.75, -.8, -.7], panelName: "MACD／訊號線", bands: [0],
        caption: "藍線為 MACD 線，粉線為訊號線；下方也標出零軸。最後讀值為 −0.4 與 −0.7。"
    },
    volume_ratio: {
        closes: [98, 97, 96, 97, 99, 101, 104], panel: [410, 410, 490, 500, 480, 610, 850],
        panelName: "成交量", bars: true, bands: [500],
        caption: "最後一根成交量 850；前 20 根已收盤均量 500，由下方水平線標示。"
    },
    ict_zone_mid: { closes: [90, 94, 97, 103, 99, 108, 110, 105], levels: [[120, "高 120", "#f2d284"], [80, "低 80", "#f3a6e2"], [100, "中點 100", "#80c9fa"]], caption: "ict_zone_mid：示意 K 線及水平參考線。" },
    ict_zone_band: { closes: [95, 97, 99, 102, 98, 101, 99, 100], levels: [[100, "中點", "#80c9fa"], [101, "上界", "#f2d284"], [99, "下界", "#f3a6e2"]], caption: "ict_zone_band：示意 K 線及水平參考線。" },
    ict_liq_high: { closes: [91, 94, 100, 96, 98, 95, 97, 96], levels: [[100, "前高", "#f2d284"], [101, "外側", "#ffa56b"]], caption: "ict_liq_high：示意 K 線及水平參考線。" },
    ict_liq_none: { closes: [110, 105, 108, 104, 107, 103, 106, 105], levels: [[90, "距離外前低", "#f3a6e2"]], caption: "ict_liq_none：示意 K 線及水平參考線。" },
    ict_enter_short: { closes: [90, 93, 96, 101, 99, 102, 100, 101], levels: [[95, "中點", "#80c9fa"], [88, "下方目標", "#f3a6e2"]], caption: "ict_enter_short：示意 K 線及水平參考線。" },
    ict_enter_wrong: { closes: [90, 95, 99, 102, 100, 104, 101, 103], levels: [[97, "中點", "#80c9fa"]], caption: "ict_enter_wrong：示意 K 線及水平參考線。" },
    ict_enter_none: { closes: [110, 108, 105, 101, 103, 99, 102, 100], levels: [[105, "中點", "#80c9fa"]], caption: "ict_enter_none：示意 K 線及水平參考線。" },
    ict_zone_newlow: { closes: [108, 106, 103, 100, 98, 94, 96, 92], levels: [[100, "舊中點", "#f2d284"], [96, "新中點", "#80c9fa"]], caption: "新低形成後，用新低重新計算 36 根中點。" },
    ict_liq_nearest: { closes: [90, 96, 103, 98, 100, 106, 101, 99], levels: [[103, "較近前高", "#f2d284"], [106, "較遠前高", "#ffa56b"]], caption: "兩個合格前高，按價差選較近者。" },
    volume_side: {
        closes: [108, 105, 105, 101, 102, 100, 95], panel: [420, 510, 440, 510, 530, 460, 1150],
        panelName: "成交量", bars: true, levels: [[98, "前低 98", "#f3a6e2"]],
        caption: "最後一根下跌 K 線收在前低之下，成交量明顯高於前幾根。"
    }
};

function paintExample(canvas, example) {
    const width = canvas.getBoundingClientRect().width;
    if (width < 100) return;
    const height = example.panel ? 205 : 145;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = height * dpr;
    canvas.style.height = height + "px";
    const context = canvas.getContext("2d");
    context.scale(dpr, dpr);
    const colors = {up:"#83e4c7", down:"#ff9e9e", axis:"#a2b5bf", grid:"#31404c", blue:"#80c9fa", pink:"#f3a6e2"};
    const candles = example.closes.map((close, i) => {
        if (example.last && i === example.closes.length - 1) return example.last;
        const open = i ? example.closes[i-1] : close - 1;
        const upper = Math.max(open, close) + 1;
        const lower = Math.min(open, close) - 1;
        return [open, upper, lower, close];
    });
    const left = 12, right = width - 12, top = 12, bottom = example.panel ? 115 : 120;
    const step = (right - left) / candles.length;
    const x = i => left + (i + .5) * step;
    const span = [...candles.flat(), ...(example.levels || []).map(level => level[0]), ...(example.series || [])];
    const low = Math.min(...span) - 2, high = Math.max(...span) + 2;
    const y = value => bottom - (value - low) * (bottom - top) / (high - low);

    function segment(x1, y1, x2, y2, color) {
        context.strokeStyle = color;
        context.beginPath(); context.moveTo(x1, y1); context.lineTo(x2, y2); context.stroke();
    }
    function curve(values, project, color) {
        values.slice(1).forEach((value, i) => segment(x(i), project(values[i]), x(i+1), project(value), color));
    }

    context.font = "11px system-ui";
    segment(left, bottom, right, bottom, colors.grid);
    for (const [value, label, color] of example.levels || []) {
        context.setLineDash([4,4]);
        segment(left,y(value),right,y(value),color);
        context.setLineDash([]);
        context.fillStyle = color;
        context.fillText(label, left + 3, y(value) - 4);
    }
    candles.forEach(([open, high, low, close], i) => {
        const color = close >= open ? colors.up : colors.down;
        segment(x(i),y(high),x(i),y(low),color);
        context.fillStyle = color;
        context.fillRect(x(i) - step * .2, Math.min(y(open),y(close)), step * .4, Math.max(1, Math.abs(y(open)-y(close))));
    });
    if (example.series) curve(example.series,y,colors.blue);

    if (example.panel) {
        const values = [...example.panel,...(example.signal || []),...(example.bands || [])];
        const [min,max] = example.domain || [example.bars ? 0 : Math.min(...values), Math.max(...values)];
        const project = value => height - 14 - (value-min) / (max-min) * 51;
        context.fillStyle = colors.axis;
        context.fillText(example.panelName,left,bottom+15);
        for (const band of example.bands || []) {
            segment(left,project(band),right,project(band),colors.grid);
        }
        if (example.bars) {
            example.panel.forEach((value,i) => {
                context.fillStyle = candles[i][3] >= candles[i][0] ? colors.up : colors.down;
                context.fillRect(x(i)-step*.2,project(value),step*.4,height-14-project(value));
            });
        } else {
            curve(example.panel,project,colors.blue);
            if (example.signal) curve(example.signal,project,colors.pink);
        }
    } else {
        context.fillStyle = colors.axis;
        context.fillText(example.seriesName || "最後一根為決策日", left, height - 5);
    }
}

for (const form of forms) {
    const example = chartExamples[form.dataset.key];
    if (!example) continue;
    const figure = document.createElement("figure");
    figure.className = "lesson-chart";
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role","img");
    canvas.setAttribute("aria-label",example.caption);
    const caption = document.createElement("figcaption");
    caption.textContent = "示意 K 線 · " + example.caption;
    figure.append(canvas,caption);
    form.prepend(figure);
    new ResizeObserver(() => paintExample(canvas,example)).observe(figure);
    paintExample(canvas,example);
}
for (const [sectionId,key] of [["ict-zone","ict_zone_newlow"],["ict-liquidity","ict_liq_nearest"]]) {
    const section = document.getElementById(sectionId), example = chartExamples[key];
    const figure = document.createElement("figure"), canvas = document.createElement("canvas"), caption = document.createElement("figcaption");
    figure.className = "lesson-chart";
    canvas.setAttribute("role","img"); canvas.setAttribute("aria-label",example.caption);
    caption.textContent = "示意 K 線 · " + example.caption;
    figure.append(canvas,caption); section.insertBefore(figure,section.querySelector("form"));
    new ResizeObserver(() => paintExample(canvas,example)).observe(figure);
    paintExample(canvas,example);
}
