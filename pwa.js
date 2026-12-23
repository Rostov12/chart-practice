"use strict";

(() => {
    const button = document.getElementById("install-app");
    const status = document.getElementById("pwa-status");
    let deferredInstall = null;
    if (button) {
        window.addEventListener("beforeinstallprompt", event => {
            event.preventDefault();
            deferredInstall = event;
            button.hidden = false;
        });
        window.addEventListener("appinstalled", () => {
            deferredInstall = null;
            button.hidden = true;
        });
        button.addEventListener("click", async () => {
            const prompt = deferredInstall;
            if (!prompt) return;
            button.hidden = true;
            deferredInstall = null;
            try { await prompt.prompt(); } catch (_) {}
        });
    }

    if (location.protocol !== "file:" && "serviceWorker" in navigator) {
        const showReady = () => {
            if (navigator.serviceWorker.controller && status) {
                status.textContent = "已備妥離線練習。";
            }
        };
        navigator.serviceWorker.addEventListener("controllerchange", showReady);
        navigator.serviceWorker.register("./sw.js").then(registration => {
            showReady();
            function updateNotice() {
                if (status && registration.waiting && navigator.serviceWorker.controller) {
                    status.textContent = "有新版本。關閉所有練習室分頁後再開即可更新。";
                }
            }
            updateNotice();
            registration.addEventListener("updatefound", () => {
                registration.installing?.addEventListener("statechange", updateNotice);
            });
        }).catch(() => {
            if (status) status.textContent = "離線資料尚未準備好，可稍後連線重開。";
        });
    }

    const download = document.getElementById("export-practice");
    const upload = document.getElementById("import-practice");
    const feedback = document.getElementById("backup-status");
    if (!download || !upload || !feedback) return;

    const keys = ["chart-practice-v2", "chart-practice-lessons-v2"];
    const read = key => JSON.parse(localStorage.getItem(key) || "{}");
    const object = value => !!value && typeof value === "object" && !Array.isArray(value);
    const isQuiz = (id, entry) => /^[a-z-]+:[A-Z0-9-]+:\d{4}-\d{2}-\d{2}$/.test(id) &&
        object(entry) && ["ENTER","EXIT","HOLD","NEITHER","SWEEP","LOW_SWEEP","BREAKOUT","BREAKDOWN"].includes(entry.decision) &&
        typeof entry.reason === "string" && entry.reason.length <= 300 &&
        typeof entry.stop === "string" && (entry.stop === "" || Number.isFinite(Number(entry.stop)));
    const isLesson = (id, entry) => /^[a-z0-9_]+$/.test(id) && object(entry) &&
        typeof entry.submitted === "string" && typeof entry.correct === "boolean";

    download.addEventListener("click", () => {
        try {
            const records = Object.fromEntries(keys.map(key => [key, read(key)]));
            const file = new Blob([JSON.stringify({format:"chart-practice-progress-v1", records}, null, 2)],
                {type:"application/json"});
            const url = URL.createObjectURL(file);
            const link = document.createElement("a");
            link.href = url;
            link.download = "chart-practice-progress.json";
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
            feedback.textContent = "已建立作答備份。";
        } catch (_) { feedback.textContent = "無法讀取本機作答。"; }
    });

    upload.addEventListener("change", async () => {
        const file = upload.files[0];
        if (!file) return;
        try {
            if (file.size > 1000000) throw new Error("size");
            const payload = JSON.parse(await file.text());
            if (payload.format !== "chart-practice-progress-v1" || !object(payload.records)) throw new Error("format");
            const prepared = keys.map((key, i) => {
                const incoming = payload.records[key] ?? {};
                if (!object(incoming) || !Object.entries(incoming).every(([id, entry]) =>
                    (i===0 ? isQuiz : isLesson)(id, entry))) throw new Error("record");
                const current = read(key);
                const additions = Object.entries(incoming).filter(([id]) => !Object.hasOwn(current, id));
                return {key, merged:{...current, ...Object.fromEntries(additions)}, count:additions.length};
            });
            for (const item of prepared) localStorage.setItem(item.key, JSON.stringify(item.merged));
            const count = prepared.reduce((a,b) => a+b.count,0);
            feedback.textContent = count ? "已匯入 " + count + " 筆。重新載入後可查看。"
                : "沒有新紀錄。目前裝置的作答已保留。";
        } catch (_) {
            feedback.textContent = "無法匯入這份作答備份，請確認檔案格式與本機儲存空間。";
        } finally { upload.value = ""; }
    });
})();
