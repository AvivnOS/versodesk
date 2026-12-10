import { TypewriterAudio } from "./audio.js";

import { initWorkspace } from "./workspace.js";

import { initEditorTools } from "./tools.js";
import {
    getState,
    setState,
    addSnapshot,
    getSnapshots,
    clearSnapshots,
    migrateLegacyLocalStorage,
    openLocalFile,
    saveLocalFile
} from "./storage.js";
import {
    sanitizeInto,
    renderMarkdownToDom,
    buildLineDiffNodes,
    buildPortableFragment,
    buildPortableDocument,
    richToMarkdown
} from "./markdown.js";

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!hadController || refreshing) return;
        const active = document.activeElement;
        const typing = active?.matches?.("textarea, [contenteditable='true']");
        const doReload = () => { if (!refreshing) { refreshing = true; location.reload(); } };
        if (!typing) doReload();
        else active.addEventListener("blur", doReload, { once: true });
    });
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then((reg) => {
        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") reg.update().catch(() => {});
        });
        setInterval(() => reg.update().catch(() => {}), 60000);
    }).catch(() => {});
}

document.addEventListener("DOMContentLoaded", async () => {
    await migrateLegacyLocalStorage();

    // DOM References
    const appLayout = document.getElementById("appLayout");
    const wrapper1 = document.getElementById("wrapper1");
    const wrapper2 = document.getElementById("wrapper2");
    const splitter = document.getElementById("paneSplitter");
    const box1 = document.getElementById("box1");
    const box2 = document.getElementById("box2");
    const rich1 = document.getElementById("rich1");
    const rich2 = document.getElementById("rich2");
    const preview1 = document.getElementById("preview1");
    const preview2 = document.getElementById("preview2");
    const hud1 = document.getElementById("hud1");
    const hud2 = document.getElementById("hud2");
    const saveLed = document.getElementById("saveLed");
    const toastContainer = document.getElementById("toastContainer");

    // Top bar & Ribbon
    const activeFileName = document.getElementById("activeFileName");
    const wordRibbon = document.getElementById("wordRibbon");
    const btnToggleWordMode = document.getElementById("btnToggleWordMode");
    const btnTogglePreview = document.getElementById("btnTogglePreview");
    const btnSwapPanes = document.getElementById("btnSwapPanes");
    const btnToggleSingle = document.getElementById("btnToggleSingle");
    const btnLock1 = document.getElementById("btnLock1");
    const btnLock2 = document.getElementById("btnLock2");

    // Stash Drawer
    const stashDrawer = document.getElementById("stashDrawer");
    const stashCount = document.getElementById("stashCount");
    const stashQuickInput = document.getElementById("stashQuickInput");
    const stashList = document.getElementById("stashList");

    // Status Bar
    const btnAudioMenu = document.getElementById("btnAudioMenu");
    const audioMenuLabel = document.getElementById("audioMenuLabel");
    const audioPopover = document.getElementById("audioPopover");
    const ambientVolumeInput = document.getElementById("ambientVolume");
    const typingVolumeInput = document.getElementById("typingVolume");


    const statusReadingTime = document.getElementById("statusReadingTime");
    const statusSessionGain = document.getElementById("statusSessionGain");
    const statusGoalPercent = document.getElementById("statusGoalPercent");
    const statusSprintTimer = document.getElementById("statusSprintTimer");
    const btnOpenSprint = document.getElementById("btnOpenSprint");

    // Dialogs
    const commandPaletteModal = document.getElementById("commandPaletteModal");
    const paletteSearch = document.getElementById("paletteSearch");
    const paletteList = document.getElementById("paletteList");
    const officeModal = document.getElementById("officeModal");
    const sprintModal = document.getElementById("sprintModal");
    const historyModal = document.getElementById("historyModal");
    const historySearch = document.getElementById("historySearch");
    const historyList = document.getElementById("historyList");
    const confirmModal = document.getElementById("confirmModal");
    const confirmMessage = document.getElementById("confirmMessage");

    // Slash Menu
    const slashMenu = document.getElementById("slashMenu");
    const slashMenuList = document.getElementById("slashMenuList");

    // App State
    let activePane = 1;
    let wordMode = false;
    let previewMode = false;
    const mdDirty = { 1: false, 2: false };
    const wordDirty = { 1: false, 2: false };
    wrapper1.classList.add("active-pane");
    let fileHandles = { 1: null, 2: null };
    let fileNames = { 1: "", 2: "" };
    let initialWordCount = 0;
    let wordGoal = await getState("word_goal", 0);
    let stashItems = await getState("stash_items", []);
    let focusDim = false;
    let audioProfile = await getState("audio_profile", "mechanical");
    let ambientVolume = await getState("ambient_volume", 0.55);
    let typingVolume = await getState("typing_volume", 0.7);

    const sound = new TypewriterAudio(audioProfile, "off", ambientVolume, typingVolume);
    typingVolumeInput.value = String(Math.round(typingVolume * 100));
    ambientVolumeInput.value = String(Math.round(ambientVolume * 100));

    function syncAudioMenuUI() {
        const ambShort = sound.ambient === "off" ? "" : ` · ${sound.getAmbientLabel().replace("רקע: ", "")}`;
        audioMenuLabel.textContent = `${sound.getLabel()}${ambShort}`;
        audioPopover.querySelectorAll("[data-audio-profile]").forEach((b) => {
            b.classList.toggle("active", b.dataset.audioProfile === sound.profile);
        });
        audioPopover.querySelectorAll("[data-ambient]").forEach((b) => {
            b.classList.toggle("active", b.dataset.ambient === sound.ambient);
        });
    }
    syncAudioMenuUI();

    // Light-dismiss fallback for browsers without <dialog closedby="any">
    if (!("closedBy" in HTMLDialogElement.prototype)) {
        for (const dlg of document.querySelectorAll('dialog[closedby="any"]')) {
            let pressedOutside = false;
            const outside = (e) => {
                const r = dlg.getBoundingClientRect();
                return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
            };
            dlg.addEventListener("pointerdown", (e) => { pressedOutside = outside(e); });
            dlg.addEventListener("pointerup", (e) => { if (pressedOutside && outside(e)) dlg.close(); });
        }
    }

    // Utilities
    let ledTimer;
    function flashSaveLed() {
        saveLed.classList.add("saving");
        clearTimeout(ledTimer);
        ledTimer = setTimeout(() => saveLed.classList.remove("saving"), 400);
    }

    function showToast(msg) {
        const el = document.createElement("div");
        el.className = "toast";
        el.textContent = msg;
        toastContainer.appendChild(el);
        setTimeout(() => el.remove(), 2600);
    }

    function askConfirm(message) {
        return new Promise((resolve) => {
            confirmMessage.textContent = message;
            confirmModal.returnValue = "";
            confirmModal.showModal();
            const onClose = () => {
                const ok = confirmModal.returnValue === "confirm";
                confirmModal.returnValue = "";
                confirmModal.removeEventListener("close", onClose);
                resolve(ok);
            };
            confirmModal.addEventListener("close", onClose);
        });
    }

    function getWords(text) {
        const trimmed = (text || "").trim();
        return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
    }

    function getPaneElements(pane) {
        return pane === 1
            ? { box: box1, rich: rich1, preview: preview1, hud: hud1, wrapper: wrapper1 }
            : { box: box2, rich: rich2, preview: preview2, hud: hud2, wrapper: wrapper2 };
    }

    function getPaneText(pane) {
        const { box, rich } = getPaneElements(pane);
        return wordMode ? rich.innerText : box.value;
    }

    function updatePaneStats(pane) {
        const { hud } = getPaneElements(pane);
        const text = getPaneText(pane);
        hud.textContent = `${getWords(text)} מילים | ${text.length} תווים`;
    }

    function updateGlobalStats() {
        const total = getWords(getPaneText(1)) + getWords(getPaneText(2));
        const mins = total > 0 ? Math.max(1, Math.ceil(total / 200)) : 0;
        statusReadingTime.textContent = `${mins} דק' קריאה`;
        const gained = total - initialWordCount;
        statusSessionGain.textContent = `${gained >= 0 ? "+" : ""}${gained} מילים בסשן`;
        if (wordGoal > 0) {
            const pct = Math.min(100, Math.round((total / wordGoal) * 100));
            statusGoalPercent.textContent = `${pct}% (${total}/${wordGoal})`;
        } else {
            statusGoalPercent.textContent = "ללא";
        }
    }

    // Load Initial Content & Office Preferences
    box1.value = await getState("pane1_text", "");
    box2.value = await getState("pane2_text", "");
    const savedRich1 = await getState("pane1_html", "");
    const savedRich2 = await getState("pane2_html", "");
    if (savedRich1) sanitizeInto(rich1, savedRich1);
    if (savedRich2) sanitizeInto(rich2, savedRich2);

    initialWordCount = getWords(box1.value) + getWords(box2.value);
    updatePaneStats(1);
    updatePaneStats(2);
    updateGlobalStats();

    // Office Customization State
    const officePrefs = await getState("office_prefs", {
        theme: "cyber",
        layout: "centre-rail",
        font: "'Assistant', sans-serif",
        size: 18,
        lh: 1.75,
        width: 760
    });

    function applyOfficePrefs(prefs) {
        document.body.classList.remove("theme-cyber", "theme-tokyo", "theme-warm", "theme-oled", "theme-ivory", "theme-nordic", "theme-sanctuary");
        document.body.classList.add(`theme-${prefs.theme}`);
        document.body.dataset.layout = prefs.layout || "centre-rail";
        document.documentElement.style.setProperty("--editor-font", prefs.font);
        document.documentElement.style.setProperty("--editor-size", `${prefs.size}px`);
        document.documentElement.style.setProperty("--editor-lh", String(prefs.lh));
        document.documentElement.style.setProperty("--editor-width", `${prefs.width}px`);

        document.querySelectorAll("#themeGrid .theme-chip").forEach((c) => {
            c.classList.toggle("active", c.dataset.theme === prefs.theme);
        });
        document.querySelectorAll("#layoutGrid .theme-chip").forEach((c) => {
            c.classList.toggle("active", c.dataset.layout === (prefs.layout || "centre-rail"));
        });
        document.getElementById("selectFontFamily").value = prefs.font;
        document.getElementById("rangeFontSize").value = prefs.size;
        document.getElementById("valFontSize").textContent = `${prefs.size}px`;
        document.getElementById("rangeLineHeight").value = prefs.lh;
        document.getElementById("valLineHeight").textContent = prefs.lh;
        document.getElementById("rangeMaxWidth").value = prefs.width;
        document.getElementById("valMaxWidth").textContent = `${prefs.width}px`;
        setState("office_prefs", prefs);
    }
    applyOfficePrefs(officePrefs);

    // Focus Dimming
    const chkFocusDim = document.getElementById("chkFocusDim");
    function applyFocusDim(enabled) {
        focusDim = enabled;
        chkFocusDim.checked = enabled;
        document.body.classList.toggle("focus-dim-active", enabled);
        setState("focus_dim", enabled);
    }
    applyFocusDim(focusDim);
    chkFocusDim.addEventListener("change", () => applyFocusDim(chkFocusDim.checked));

    // Sanctuary Chrome Fade While Typing
    const chkSanctuaryFade = document.getElementById("chkSanctuaryFade");
    let sanctuaryFade = await getState("sanctuary_fade", false);
    let sanctuaryIdleTimer = null;
    if (chkSanctuaryFade) {
        chkSanctuaryFade.checked = sanctuaryFade;
        chkSanctuaryFade.addEventListener("change", () => {
            sanctuaryFade = chkSanctuaryFade.checked;
            setState("sanctuary_fade", sanctuaryFade);
            if (!sanctuaryFade) document.body.classList.remove("sanctuary-typing");
        });
    }
    const wakeChrome = () => {
        clearTimeout(sanctuaryIdleTimer);
        document.body.classList.remove("sanctuary-typing");
    };
    window.addEventListener("pointermove", wakeChrome, { passive: true });
    [box1, box2, rich1, rich2].forEach((el) => {
        el.addEventListener("keydown", (e) => {
            if (!sanctuaryFade || e.ctrlKey || e.metaKey || e.altKey) return;
            document.body.classList.add("sanctuary-typing");
            clearTimeout(sanctuaryIdleTimer);
            sanctuaryIdleTimer = setTimeout(wakeChrome, 4000);
        });
    });

    // Office Dialog Controls
    document.getElementById("btnOfficeModal").addEventListener("click", () => officeModal.showModal());
    document.getElementById("layoutGrid").addEventListener("click", (e) => {
        const chip = e.target.closest(".theme-chip");
        if (!chip) return;
        officePrefs.layout = chip.dataset.layout;
        applyOfficePrefs(officePrefs);
    });
    document.getElementById("themeGrid").addEventListener("click", (e) => {
        const chip = e.target.closest(".theme-chip");
        if (!chip) return;
        officePrefs.theme = chip.dataset.theme;
        applyOfficePrefs(officePrefs);
    });
    document.getElementById("selectFontFamily").addEventListener("change", (e) => {
        officePrefs.font = e.target.value;
        applyOfficePrefs(officePrefs);
    });
    document.getElementById("rangeFontSize").addEventListener("input", (e) => {
        officePrefs.size = Number(e.target.value);
        applyOfficePrefs(officePrefs);
    });
    document.getElementById("rangeLineHeight").addEventListener("input", (e) => {
        officePrefs.lh = Number(e.target.value);
        applyOfficePrefs(officePrefs);
    });
    document.getElementById("rangeMaxWidth").addEventListener("input", (e) => {
        officePrefs.width = Number(e.target.value);
        applyOfficePrefs(officePrefs);
    });

    // BiDi Control per Pane
    const paneBiDi = { 1: "auto", 2: "auto" };

    async function setPaneBiDi(pane, dir) {
        paneBiDi[pane] = dir;
        const { box, rich, preview } = getPaneElements(pane);
        box.setAttribute("dir", dir);
        rich.setAttribute("dir", dir);
        for (const child of rich.children) {
            child.setAttribute("dir", dir);
        }
        preview.setAttribute("dir", dir);
        document.querySelectorAll(`.bidi-btn[data-pane="${pane}"]`).forEach((btn) => {
            btn.classList.toggle("active", btn.dataset.bidi === dir);
        });
        await setState(`pane${pane}_bidi`, dir);
    }
    setPaneBiDi(1, await getState("pane1_bidi", "auto"));
    setPaneBiDi(2, await getState("pane2_bidi", "auto"));

    document.querySelectorAll(".bidi-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            setPaneBiDi(Number(btn.dataset.pane), btn.dataset.bidi);
        });
    });

    // Layout: Swap, Single Pane, Splitter, Lock
    let swapped = await getState("swapped_panes", false);
    if (swapped) appLayout.classList.add("swapped");
    btnSwapPanes.addEventListener("click", () => {
        swapped = appLayout.classList.toggle("swapped");
        setState("swapped_panes", swapped);
    });

    let singlePane = await getState("single_pane", false);
    if (singlePane) appLayout.classList.add("single-pane");
    function toggleSinglePane() {
        singlePane = appLayout.classList.toggle("single-pane");
        setState("single_pane", singlePane);
    }
    btnToggleSingle.addEventListener("click", toggleSinglePane);

    // iOS Safari visualViewport height sync (handles virtual keyboard resize)
    if (window.visualViewport) {
        const syncViewportHeight = () => {
            if (window.innerWidth <= 768 || window.matchMedia("(pointer: coarse)").matches) {
                document.documentElement.style.setProperty("--app-height", window.visualViewport.height + "px");
            } else {
                document.documentElement.style.removeProperty("--app-height");
            }
        };
        syncViewportHeight();
        window.visualViewport.addEventListener("resize", syncViewportHeight);
    }

    // Mobile Pane Switcher (1 / 2 / vertical split) + Thumb Tools Sheet
    const mobilePaneBtns = document.querySelectorAll(".mobile-pane-btn[data-mobile-view]");
    function applyMobileView(view) {
        const v = (view === "2" || view === "split") ? view : "1";
        appLayout.dataset.mobileView = v;
        mobilePaneBtns.forEach((btn) => {
            btn.setAttribute("aria-pressed", String(btn.dataset.mobileView === v));
        });
        if (v === "1" || v === "2") {
            const pane = Number(v);
            activePane = pane;
            wrapper1.classList.toggle("active-pane", pane === 1);
            wrapper2.classList.toggle("active-pane", pane === 2);
            activeFileName.textContent = fileNames[pane] || `עורך ${pane} (ללא קובץ)`;
        }
    }
    applyMobileView(await getState("mobile_view", "1"));
    mobilePaneBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
            const v = btn.dataset.mobileView;
            applyMobileView(v);
            setState("mobile_view", v);
        });
    });

    const mobileToolsSheet = document.getElementById("mobileToolsSheet");
    const mobileSheetStats = document.getElementById("mobileSheetStats");
    const mobileStashCount = document.getElementById("mobileStashCount");
    const mobileAudioLabel = document.getElementById("mobileAudioLabel");
    const btnSheetBidiCycle = document.getElementById("btnSheetBidiCycle");

    function syncMobileSheetState() {
        const hudEl = activePane === 1 ? hud1 : hud2;
        if (mobileSheetStats && hudEl) {
            const words = hudEl.textContent.split("|")[0]?.trim() || "0 מילים";
            mobileSheetStats.textContent = `${words} · שמירה אוטומטית פעילה`;
        }
        const stashNum = document.getElementById("stashCount")?.textContent || "0";
        if (mobileStashCount) mobileStashCount.textContent = `${stashNum} קטעים`;
        const audioTxt = document.getElementById("audioMenuLabel")?.textContent?.replace("סאונד:", "").trim() || "מכני";
        if (mobileAudioLabel) mobileAudioLabel.textContent = audioTxt;
        if (btnSheetBidiCycle) btnSheetBidiCycle.textContent = `כיוון: ${(paneBiDi[activePane] || "auto").toUpperCase()}`;
    }

    document.getElementById("btnMobileMore")?.addEventListener("click", () => {
        syncMobileSheetState();
        mobileToolsSheet?.showModal();
    });
    mobileToolsSheet?.addEventListener("click", (e) => {
        if (e.target === mobileToolsSheet) mobileToolsSheet.close();
    });

    document.querySelectorAll("[data-sheet-action]").forEach((btn) => {
        btn.addEventListener("click", () => {
            const act = btn.dataset.sheetAction;
            if (act === "bidi") {
                const order = ["auto", "rtl", "ltr"];
                const next = order[(order.indexOf(paneBiDi[activePane] || "auto") + 1) % order.length];
                setPaneBiDi(activePane, next);
                syncMobileSheetState();
                return;
            }
            mobileToolsSheet?.close();
            if (act === "open") document.getElementById("btnOpenFile")?.click();
            else if (act === "save") document.getElementById("btnSaveDisk")?.click();
            else if (act === "stash") document.getElementById("btnStashDrawer")?.click();
            else if (act === "office") officeModal.showModal();
            else if (act === "audio") document.getElementById("btnAudioMenu")?.click();
            else if (act === "find") {
                const bar = document.getElementById("findReplaceBar");
                if (bar) { bar.hidden = false; document.getElementById("findInput")?.focus(); }
            } else if (act === "sprint") document.getElementById("btnOpenSprint")?.click();
            else if (act === "history") document.getElementById("btnHistoryTrigger")?.click();
        });
    });

    // Horizontal swipe between Document (1) and Sources (2) on mobile
    let swipeStartX = 0;
    let swipeStartY = 0;
    appLayout.addEventListener("touchstart", (e) => {
        if (window.innerWidth > 768 || appLayout.dataset.mobileView === "split" || e.touches.length !== 1) return;
        swipeStartX = e.touches[0].clientX;
        swipeStartY = e.touches[0].clientY;
    }, { passive: true });
    appLayout.addEventListener("touchend", (e) => {
        if (window.innerWidth > 768 || appLayout.dataset.mobileView === "split" || !swipeStartX) return;
        const dx = e.changedTouches[0].clientX - swipeStartX;
        const dy = e.changedTouches[0].clientY - swipeStartY;
        swipeStartX = 0;
        if (Math.abs(dx) > 75 && Math.abs(dy) < 45 && !window.getSelection()?.toString()) {
            const next = dx < 0 ? "1" : "2";
            if (appLayout.dataset.mobileView !== next) {
                applyMobileView(next);
                setState("mobile_view", next);
            }
        }
    }, { passive: true });

    // Swipe down to dismiss Mobile Tools Sheet
    const sheetHandle = document.getElementById("mobileSheetHandle");
    let sheetDragStartY = null;
    sheetHandle?.addEventListener("pointerdown", (e) => {
        sheetDragStartY = e.clientY;
        mobileToolsSheet.style.transition = "none";
        sheetHandle.setPointerCapture(e.pointerId);
    });
    sheetHandle?.addEventListener("pointermove", (e) => {
        if (sheetDragStartY === null) return;
        const dy = Math.max(0, e.clientY - sheetDragStartY);
        mobileToolsSheet.style.transform = `translateY(${dy}px)`;
    });
    sheetHandle?.addEventListener("pointerup", (e) => {
        if (sheetDragStartY === null) return;
        const dy = e.clientY - sheetDragStartY;
        sheetDragStartY = null;
        mobileToolsSheet.style.transition = "";
        mobileToolsSheet.style.transform = "";
        if (dy > 60) mobileToolsSheet.close();
    });

    const savedSplit = await getState("pane_split_pct", 50);
    wrapper1.style.flex = `${savedSplit} 1 0%`;
    wrapper2.style.flex = `${100 - savedSplit} 1 0%`;

    let draggingSplit = false;
    splitter.addEventListener("pointerdown", (e) => {
        draggingSplit = true;
        splitter.classList.add("dragging");
        splitter.setPointerCapture(e.pointerId);
    });
    splitter.addEventListener("pointermove", (e) => {
        if (!draggingSplit) return;
        const rect = appLayout.getBoundingClientRect();
        let pct;
        if (window.innerWidth <= 768) {
            const railH = toolRail?.offsetHeight || 0;
            const availH = Math.max(1, rect.height - railH);
            pct = ((e.clientY - (rect.top + railH)) / availH) * 100;
        } else {
            pct = ((e.clientX - rect.left) / rect.width) * 100;
            // In RTL, wrapper1 is on the right unless swapped
            const isRtl = getComputedStyle(appLayout).direction === "rtl";
            const effectiveRtl = swapped ? !isRtl : isRtl;
            if (effectiveRtl) pct = 100 - pct;
        }
        pct = Math.max(22, Math.min(78, pct));
        wrapper1.style.flex = `${pct} 1 0%`;
        wrapper2.style.flex = `${100 - pct} 1 0%`;
        setState("pane_split_pct", Math.round(pct));
    });
    splitter.addEventListener("pointerup", () => {
        draggingSplit = false;
        splitter.classList.remove("dragging");
    });
    splitter.addEventListener("dblclick", () => {
        wrapper1.style.flex = "50 1 0%";
        wrapper2.style.flex = "50 1 0%";
        setState("pane_split_pct", 50);
    });

    function togglePaneLock(pane) {
        const { box, rich, wrapper } = getPaneElements(pane);
        const btn = pane === 1 ? btnLock1 : btnLock2;
        const locked = btn.getAttribute("aria-pressed") !== "true";
        btn.setAttribute("aria-pressed", String(locked));
        btn.textContent = locked ? "נעול" : "נעילה";
        box.readOnly = locked;
        rich.contentEditable = locked ? "false" : "true";
        wrapper.classList.toggle("locked", locked);
    }
    btnLock1.addEventListener("click", () => togglePaneLock(1));
    btnLock2.addEventListener("click", () => togglePaneLock(2));

    // Word Mode (Rich Text Toggle) & Preview Mode
    const btnWritingMode = document.getElementById("btnWritingMode");
    function syncVisibility() {
        btnWritingMode?.setAttribute("aria-pressed", String(!wordMode && !previewMode));
        for (const pane of [1, 2]) {
            const { box, rich, preview } = getPaneElements(pane);
            box.hidden = wordMode || previewMode;
            rich.hidden = !wordMode || previewMode;
            preview.hidden = !previewMode;
            if (previewMode) {
                if (wordMode) {
                    sanitizeInto(preview, rich.innerHTML);
                } else {
                    renderMarkdownToDom(preview, box.value);
                }
            }
        }
    }

    function setRichFromPlainText(richEl, text, dir = "auto") {
        richEl.replaceChildren();
        const lines = (text || "").split(/\r?\n/);
        for (const line of lines) {
            const div = document.createElement("div");
            div.setAttribute("dir", dir);
            if (line) div.textContent = line;
            else div.appendChild(document.createElement("br"));
            richEl.appendChild(div);
        }
    }

    function toggleWordMode() {
        if (!wordMode && previewMode) {
            previewMode = false;
            btnTogglePreview.setAttribute("aria-pressed", "false");
        }
        wordMode = !wordMode;
        btnToggleWordMode.setAttribute("aria-pressed", String(wordMode));
        wordRibbon.hidden = !wordMode;
        for (const p of [1, 2]) {
            const { box, rich } = getPaneElements(p);
            if (wordMode) {
                if (mdDirty[p] || (!rich.innerHTML.trim() && box.value.trim())) {
                    if (box.value.trim()) {
                        renderMarkdownToDom(rich, box.value);
                        ensureBlockLines(rich, paneBiDi[p]);
                    } else {
                        rich.replaceChildren();
                    }
                    mdDirty[p] = false;
                    wordDirty[p] = false;
                    setState(`pane${p}_html`, rich.innerHTML);
                }
            } else if (wordDirty[p]) {
                box.value = richToMarkdown(rich);
                wordDirty[p] = false;
                setState(`pane${p}_text`, box.value);
            }
        }
        syncVisibility();
        updatePaneStats(1);
        updatePaneStats(2);
        updateGlobalStats();
        showToast(wordMode ? "מצב Word פעיל" : "חזרה למצב Markdown נקי");
    }
    btnToggleWordMode.addEventListener("click", toggleWordMode);

    function togglePreviewMode() {
        if (!previewMode && wordMode) {
            toggleWordMode();
        }
        previewMode = !previewMode;
        btnTogglePreview.setAttribute("aria-pressed", String(previewMode));
        syncVisibility();
    }
    btnTogglePreview.addEventListener("click", togglePreviewMode);
    btnWritingMode?.addEventListener("click", () => {
        if (wordMode) toggleWordMode();
        if (previewMode) togglePreviewMode();
    });

    // Selection preservation & Word Ribbon Actions
    const savedRanges = { 1: null, 2: null };

    function saveSelectionForPane(pane) {
        const { rich } = getPaneElements(pane);
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && rich.contains(sel.anchorNode)) {
            savedRanges[pane] = sel.getRangeAt(0).cloneRange();
        }
    }

    function restoreSelection(pane) {
        const { rich } = getPaneElements(pane);
        rich.focus();
        const range = savedRanges[pane];
        if (range) {
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
        }
    }

    document.addEventListener("selectionchange", () => {
        if (!wordMode) return;
        saveSelectionForPane(1);
        saveSelectionForPane(2);
    });

    function ensureBlockLines(richEl, defaultDir = "auto") {
        const sel = window.getSelection();
        const savedAnchor = sel?.rangeCount ? { node: sel.anchorNode, offset: sel.anchorOffset } : null;

        // 1. Wrap any bare top-level #text nodes (e.g. first typed line) in <div> in-place
        for (const child of [...richEl.childNodes]) {
            if (child.nodeType === 3) {
                if (!child.textContent) { child.remove(); continue; }
                const div = document.createElement("div");
                div.setAttribute("dir", defaultDir);
                child.parentNode.insertBefore(div, child);
                div.appendChild(child);
            } else if (child.nodeType === 1 && child.tagName === "BR") {
                const div = document.createElement("div");
                div.setAttribute("dir", defaultDir);
                child.replaceWith(div);
                div.appendChild(child);
            }
        }

        // 2. Split any top-level block containing <br> + multiple lines into sibling <div>s without losing inline spans
        let targetBlockAfterSplit = null;
        for (const block of [...richEl.children]) {
            if (!block.querySelector("br") || block.childNodes.length <= 1) continue;
            const groups = [[]];
            for (const node of [...block.childNodes]) {
                if (node.nodeType === 1 && node.tagName === "BR") {
                    groups.push([]);
                } else {
                    groups[groups.length - 1].push(node);
                }
            }
            if (groups.length <= 1) continue;
            const frag = document.createDocumentFragment();
            for (const grp of groups) {
                const div = document.createElement("div");
                div.setAttribute("dir", block.getAttribute("dir") || defaultDir);
                if (grp.length === 0) {
                    div.appendChild(document.createElement("br"));
                } else {
                    for (const n of grp) {
                        if (savedAnchor && (n === savedAnchor.node || n.contains?.(savedAnchor.node))) {
                            targetBlockAfterSplit = div;
                        }
                        div.appendChild(n);
                    }
                }
                frag.appendChild(div);
            }
            block.replaceWith(frag);
        }

        if (sel && savedAnchor) {
            try {
                if (targetBlockAfterSplit) {
                    const r = document.createRange();
                    r.selectNodeContents(targetBlockAfterSplit);
                    sel.removeAllRanges();
                    sel.addRange(r);
                } else if (richEl.contains(savedAnchor.node)) {
                    const r = document.createRange();
                    r.setStart(savedAnchor.node, savedAnchor.offset);
                    r.collapse(true);
                    sel.removeAllRanges();
                    sel.addRange(r);
                }
            } catch {
                // Keep existing selection if offset changed
            }
        }
    }

    function getSelectedBlocks(richEl) {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return [];
        const range = sel.getRangeAt(0);
        const matched = [];
        for (const child of richEl.children) {
            if (range.intersectsNode(child)) matched.push(child);
        }
        if (matched.length === 0) {
            let node = sel.anchorNode;
            if (node === richEl) {
                const idx = Math.max(0, Math.min(sel.anchorOffset, richEl.childNodes.length - 1));
                if (richEl.children[idx]) matched.push(richEl.children[idx]);
            } else {
                const el = node?.nodeType === 1 ? node : node?.parentElement;
                const blk = el?.closest(".rich-editor > *");
                if (blk) matched.push(blk);
            }
        }
        return matched;
    }

    function applyBlockFormat(richEl, tagName) {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const dir = paneBiDi[activePane] || "auto";
        ensureBlockLines(richEl, dir);

        const blocks = getSelectedBlocks(richEl);
        if (blocks.length === 0) {
            const block = document.createElement(tagName === "P" ? "div" : tagName.toLowerCase());
            block.setAttribute("dir", dir);
            block.appendChild(document.createElement("br"));
            richEl.appendChild(block);
            return;
        }

        const requestedTag = tagName === "P" ? "div" : tagName.toLowerCase();
        const converted = [];
        for (const block of blocks) {
            const targetTag = block.tagName.toLowerCase() === requestedTag && requestedTag !== "div" ? "div" : requestedTag;
            if (block.tagName.toLowerCase() !== targetTag) {
                const replacement = document.createElement(targetTag);
                while (block.firstChild) replacement.appendChild(block.firstChild);
                for (const attr of block.attributes) replacement.setAttribute(attr.name, attr.value);
                if (!replacement.getAttribute("dir")) replacement.setAttribute("dir", dir);
                block.replaceWith(replacement);
                converted.push(replacement);
            } else {
                converted.push(block);
            }
        }
        const last = converted[converted.length - 1];
        const range = document.createRange();
        range.selectNodeContents(last);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
        saveSelectionForPane(activePane);
    }

    function applyInlineFontSize(richEl, deltaPx) {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
        const range = sel.getRangeAt(0);
        const parentEl = range.commonAncestorContainer.nodeType === 1
            ? range.commonAncestorContainer
            : range.commonAncestorContainer.parentElement;
        const currentPx = parseFloat(getComputedStyle(parentEl || richEl).fontSize) || 18;
        const nextPx = Math.max(12, Math.min(48, Math.round(currentPx + deltaPx)));
        const span = document.createElement("span");
        span.style.fontSize = `${nextPx}px`;
        try {
            range.surroundContents(span);
        } catch {
            const frag = range.extractContents();
            span.appendChild(frag);
            range.insertNode(span);
        }
        const newRange = document.createRange();
        newRange.selectNodeContents(span);
        sel.removeAllRanges();
        sel.addRange(newRange);
        saveSelectionForPane(activePane);
    }

    function applyInlineStyle(richEl, styleProp, value) {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        if (sel.isCollapsed) {
            if (styleProp === "backgroundColor" && value === "transparent") {
                let el = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
                while (el && el !== richEl) {
                    if (el.tagName === "SPAN" && el.style.backgroundColor) el.style.backgroundColor = "";
                    el = el.parentElement;
                }
                return;
            }
            showToast("סמן טקסט כדי להחיל צבע או מרקר");
            return;
        }
        if (styleProp === "backgroundColor" && value === "transparent") {
            let el = range.commonAncestorContainer.nodeType === 1
                ? range.commonAncestorContainer
                : range.commonAncestorContainer.parentElement;
            while (el && el !== richEl) {
                if (el.tagName === "SPAN" && el.style.backgroundColor) el.style.backgroundColor = "";
                el = el.parentElement;
            }
            for (const sp of richEl.querySelectorAll("span")) {
                if (sp.style.backgroundColor && range.intersectsNode(sp)) {
                    sp.style.backgroundColor = "";
                }
            }
            saveSelectionForPane(activePane);
            return;
        }
        // Apply per text-node if selection crosses block boundaries (e.g. triple-click)
        const span = document.createElement("span");
        span.style[styleProp] = value;
        try {
            range.surroundContents(span);
            const newRange = document.createRange();
            newRange.selectNodeContents(span);
            sel.removeAllRanges();
            sel.addRange(newRange);
        } catch {
            const blocks = getSelectedBlocks(richEl);
            for (const blk of blocks) {
                const r = document.createRange();
                r.selectNodeContents(blk);
                const sp = document.createElement("span");
                sp.style[styleProp] = value;
                try { r.surroundContents(sp); } catch {}
            }
        }
        saveSelectionForPane(activePane);
    }

    // Prevent buttons from stealing focus & collapsing selection
    wordRibbon.addEventListener("mousedown", (e) => {
        if (e.target.closest(".rib-btn")) {
            e.preventDefault();
        }
    });

    wordRibbon.addEventListener("click", (e) => {
        const btn = e.target.closest(".rib-btn");
        if (!btn) return;
        const { rich } = getPaneElements(activePane);
        restoreSelection(activePane);

        if (btn.dataset.block) {
            applyBlockFormat(rich, btn.dataset.block);
        } else if (btn.id === "ribSizeUp") {
            applyInlineFontSize(rich, 2);
        } else if (btn.id === "ribSizeDown") {
            applyInlineFontSize(rich, -2);
        } else if (btn.dataset.hl) {
            applyInlineStyle(rich, "backgroundColor", btn.dataset.hl);
        } else if (btn.dataset.cmd) {
            document.execCommand(btn.dataset.cmd, false, null);
        } else if (btn.dataset.dir) {
            ensureBlockLines(rich, paneBiDi[activePane] || "auto");
            const blocks = getSelectedBlocks(rich);
            const targetBlocks = blocks.length > 0 ? blocks : [rich];
            const align = btn.dataset.dir === "rtl" ? "right" : btn.dataset.dir === "ltr" ? "left" : "start";
            for (const blk of targetBlocks) {
                blk.setAttribute("dir", btn.dataset.dir);
                blk.style.textAlign = align;
            }
        }
        saveSelectionForPane(activePane);
        persistPane(activePane);
    });

    document.getElementById("ribForeColor").addEventListener("input", (e) => {
        const { rich } = getPaneElements(activePane);
        restoreSelection(activePane);
        applyInlineStyle(rich, "color", e.target.value);
        persistPane(activePane);
    });

    // Persistence & Editor Events
    async function persistPane(pane) {
        const { box, rich } = getPaneElements(pane);
        if (wordMode) {
            wordDirty[pane] = true;
            await setState(`pane${pane}_html`, rich.innerHTML);
        } else {
            mdDirty[pane] = true;
            await setState(`pane${pane}_text`, box.value);
        }
        updatePaneStats(pane);
        updateGlobalStats();
        flashSaveLed();
    }

    function updateActiveBlockHighlight(richEl) {
        if (!focusDim) return;
        for (const child of richEl.children) child.classList.remove("active-block");
        const sel = window.getSelection();
        const block = sel?.anchorNode?.nodeType === 1
            ? sel.anchorNode.closest(".rich-editor > *")
            : sel?.anchorNode?.parentElement?.closest(".rich-editor > *");
        if (block) block.classList.add("active-block");
    }

    // Caret coordinates for Slash menu
    function getCaretCoords(textarea) {
        const rect = textarea.getBoundingClientRect();
        const mirror = document.createElement("div");
        const style = getComputedStyle(textarea);
        mirror.style.cssText = `position:absolute;visibility:hidden;white-space:pre-wrap;word-break:break-word;width:${textarea.clientWidth}px;font:${style.font};padding:${style.padding};direction:${style.direction};`;
        mirror.textContent = textarea.value.slice(0, textarea.selectionStart);
        const span = document.createElement("span");
        span.textContent = "|";
        mirror.appendChild(span);
        document.body.appendChild(mirror);
        const top = rect.top + span.offsetTop - textarea.scrollTop + 28;
        const left = rect.left + Math.min(Math.max(span.offsetLeft, 16), Math.max(16, rect.width - 270));
        mirror.remove();
        return { top: Math.min(top, window.innerHeight - 260), left };
    }

    let slashActive = false;
    let slashTriggerPos = -1;
    let slashSelectedIdx = 0;

    function openSlashMenu(textarea, triggerPos) {
        slashActive = true;
        slashTriggerPos = triggerPos;
        slashSelectedIdx = 0;
        const coords = getCaretCoords(textarea);
        slashMenu.style.top = `${coords.top}px`;
        slashMenu.style.left = `${coords.left}px`;
        slashMenu.hidden = false;
        renderSlashSelection();
    }

    function closeSlashMenu() {
        slashActive = false;
        slashMenu.hidden = true;
    }

    function renderSlashSelection() {
        const items = slashMenuList.querySelectorAll(".slash-item");
        items.forEach((el, i) => {
            el.classList.toggle("active", i === slashSelectedIdx);
            if (i === slashSelectedIdx) el.scrollIntoView({ block: "nearest" });
        });
    }

    function applySlashAction(action) {
        const { box } = getPaneElements(activePane);
        const snippets = {
            h1: "# ",
            h2: "## ",
            h3: "### ",
            quote: "> ",
            bullet: "- ",
            todo: "- [ ] ",
            divider: "\n---\n\n",
            timestamp: `[${new Date().toLocaleDateString("he-IL")} ${new Date().toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" })}] `
        };
        const snippet = snippets[action] || "";
        box.focus();
        box.setRangeText(snippet, slashTriggerPos, box.selectionStart, "end");
        persistPane(activePane);
        closeSlashMenu();
    }

    slashMenuList.addEventListener("click", (e) => {
        const item = e.target.closest(".slash-item");
        if (item) applySlashAction(item.dataset.action);
    });

    for (const pane of [1, 2]) {
        const { box, rich } = getPaneElements(pane);
        const onFocus = () => {
            activePane = pane;
            wrapper1.classList.toggle("active-pane", pane === 1);
            wrapper2.classList.toggle("active-pane", pane === 2);
            activeFileName.textContent = fileNames[pane] || `עורך ${pane} (ללא קובץ)`;
        };
        box.addEventListener("focus", onFocus);
        rich.addEventListener("focus", onFocus);

        box.addEventListener("keydown", (e) => {
            if (slashActive) {
                const items = slashMenuList.querySelectorAll(".slash-item");
                if (e.key === "ArrowDown") { e.preventDefault(); slashSelectedIdx = (slashSelectedIdx + 1) % items.length; renderSlashSelection(); return; }
                if (e.key === "ArrowUp") { e.preventDefault(); slashSelectedIdx = (slashSelectedIdx - 1 + items.length) % items.length; renderSlashSelection(); return; }
                if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); applySlashAction(items[slashSelectedIdx].dataset.action); return; }
                if (e.key === "Escape") { closeSlashMenu(); return; }
            }
            if (!e.ctrlKey && !e.metaKey && !e.altKey) sound.playKey(e.key);
        });

        box.addEventListener("input", (e) => {
            persistPane(pane);
            const pos = box.selectionStart;
            if (e.data === "/" && (pos === 1 || box.value[pos - 2] === "\n")) {
                openSlashMenu(box, pos - 1);
            } else if (slashActive && (pos <= slashTriggerPos || box.value[slashTriggerPos] !== "/")) {
                closeSlashMenu();
            }
        });

        box.addEventListener("click", () => { if (slashActive) closeSlashMenu(); });

        rich.addEventListener("keydown", (e) => {
            if (!e.ctrlKey && !e.metaKey && !e.altKey) sound.playKey(e.key);
        });
        rich.addEventListener("paste", (e) => {
            const text = e.clipboardData?.getData("text/plain");
            if (!text || !text.includes("\n")) return;
            e.preventDefault();
            const dir = paneBiDi[pane] || "auto";
            const frag = document.createDocumentFragment();
            for (const line of text.split(/\r?\n/)) {
                const div = document.createElement("div");
                div.setAttribute("dir", dir);
                if (line) div.textContent = line;
                else div.appendChild(document.createElement("br"));
                frag.appendChild(div);
            }
            const sel = window.getSelection();
            if (sel && sel.rangeCount > 0) {
                const range = sel.getRangeAt(0);
                range.deleteContents();
                const anchorEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
                const currentBlock = anchorEl?.closest(".rich-editor > *");
                if (currentBlock) {
                    const lastInserted = frag.lastChild;
                    currentBlock.after(frag);
                    if (!currentBlock.textContent.trim()) currentBlock.remove();
                    if (lastInserted) {
                        const r = document.createRange();
                        r.selectNodeContents(lastInserted);
                        r.collapse(false);
                        sel.removeAllRanges();
                        sel.addRange(r);
                    }
                } else {
                    range.insertNode(frag);
                }
            } else {
                rich.appendChild(frag);
            }
            persistPane(pane);
        });
        rich.addEventListener("input", () => {
            persistPane(pane);
            updateActiveBlockHighlight(rich);
        });
        rich.addEventListener("keyup", () => updateActiveBlockHighlight(rich));
        rich.addEventListener("click", () => updateActiveBlockHighlight(rich));
    }

    // Unified Audio & Ambient Popover Menu
    function cycleAudio() {
        const profile = sound.cycleProfile();
        syncAudioMenuUI();
        setState("audio_profile", profile);
        showToast(sound.getLabel());
    }
    btnAudioMenu.addEventListener("click", (e) => {
        e.stopPropagation();
        const open = audioPopover.hidden;
        audioPopover.hidden = !open;
        btnAudioMenu.setAttribute("aria-expanded", String(open));
    });
    audioPopover.addEventListener("click", (e) => {
        const profBtn = e.target.closest("[data-audio-profile]");
        if (profBtn) {
            const pName = sound.setProfile(profBtn.dataset.audioProfile);
            setState("audio_profile", pName);
            syncAudioMenuUI();
            return;
        }
        const ambBtn = e.target.closest("[data-ambient]");
        if (ambBtn) {
            sound.setAmbient(ambBtn.dataset.ambient);
            setState("ambient_profile", sound.ambient);
            syncAudioMenuUI();
        }
    });
    typingVolumeInput.addEventListener("input", () => {
        const vol = Number(typingVolumeInput.value) / 100;
        sound.setTypingVolume(vol);
        setState("typing_volume", vol);
    });
    ambientVolumeInput.addEventListener("input", () => {
        const vol = Number(ambientVolumeInput.value) / 100;
        sound.setAmbientVolume(vol);
        setState("ambient_volume", vol);
    });
    document.addEventListener("click", (e) => {
        if (!audioPopover.hidden && !audioPopover.contains(e.target) && e.target !== btnAudioMenu) {
            audioPopover.hidden = true;
            btnAudioMenu.setAttribute("aria-expanded", "false");
        }
    });


    // File Open / Save / Rich Export
    async function copyActivePaneToClipboard() {
        const { box, rich } = getPaneElements(activePane);
        if (wordMode) {
            const html = buildPortableFragment(rich);
            const plain = rich.innerText;
            if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
                try {
                    await navigator.clipboard.write([
                        new ClipboardItem({
                            "text/html": new Blob([html], { type: "text/html" }),
                            "text/plain": new Blob([plain], { type: "text/plain" })
                        })
                    ]);
                    showToast("הטקסט המעוצב הועתק ללוח (מתאים ל-Word ו-Gmail)");
                    return;
                } catch {
                    // Fall through to plain text clipboard
                }
            }
            await navigator.clipboard.writeText(plain);
            showToast("הועתק ללוח");
            return;
        }
        await navigator.clipboard.writeText(box.value);
        showToast("הועתק ללוח");
    }

    async function exportWordDocument(ext = "doc", linkToPane = false) {
        try {
            const { box, rich } = getPaneElements(activePane);
            if (!wordMode && box.value.trim() && (mdDirty[activePane] || !rich.innerHTML.trim())) {
                renderMarkdownToDom(rich, box.value);
                ensureBlockLines(rich, paneBiDi[activePane]);
            }
            const base = (fileNames[activePane] || `writing-${new Date().toISOString().slice(0, 10)}`).replace(/\.[^.]+$/, "");
            const docHtml = buildPortableDocument(base, rich, paneBiDi[activePane]);
            const mime = ext === "doc" ? "application/msword;charset=utf-8" : "text/html;charset=utf-8";
            const res = await saveLocalFile(null, docHtml, `${base}.${ext}`, mime);
            if (linkToPane) {
                fileHandles[activePane] = res.handle;
                fileNames[activePane] = res.name;
                activeFileName.textContent = res.name;
            }
            flashSaveLed();
            showToast(`יוצא בהצלחה: ${res.name}`);
        } catch {
            // User cancelled export picker
        }
    }

    async function loadFileIntoPane(pane, res) {
        if (!res) return;
        activePane = pane;
        wrapper1.classList.toggle("active-pane", pane === 1);
        wrapper2.classList.toggle("active-pane", pane === 2);
        fileHandles[pane] = res.handle;
        fileNames[pane] = res.name;
        activeFileName.textContent = res.name;
        const { box, rich } = getPaneElements(pane);
        if (/\.html?$/i.test(res.name)) {
            sanitizeInto(rich, res.content);
            ensureBlockLines(rich, paneBiDi[pane]);
            box.value = richToMarkdown(rich);
            mdDirty[pane] = false;
            wordDirty[pane] = false;
            await setState(`pane${pane}_html`, rich.innerHTML);
            await setState(`pane${pane}_text`, box.value);
            if (!wordMode) toggleWordMode();
        } else {
            box.value = res.content;
            mdDirty[pane] = true;
            wordDirty[pane] = false;
            await setState(`pane${pane}_text`, box.value);
            if (wordMode) {
                renderMarkdownToDom(rich, box.value);
                ensureBlockLines(rich, paneBiDi[pane]);
                mdDirty[pane] = false;
                await setState(`pane${pane}_html`, rich.innerHTML);
            }
        }
        updatePaneStats(pane);
        updateGlobalStats();
        showToast(`נפתח: ${res.name}`);
    }

    async function handleOpenFile() {
        try {
            const res = await openLocalFile();
            await loadFileIntoPane(activePane, res);
        } catch {
            // User cancelled file picker
        }
    }

    async function handleSaveToDisk() {
        try {
            const { rich } = getPaneElements(activePane);
            const currentName = fileNames[activePane] || "";
            if (wordMode && (!currentName || /\.(doc|html?)$/i.test(currentName))) {
                const ext = /\.html?$/i.test(currentName) ? "html" : "doc";
                if (fileHandles[activePane] && /\.(doc|html?)$/i.test(currentName)) {
                    const docHtml = buildPortableDocument(currentName, rich, paneBiDi[activePane]);
                    const mime = ext === "doc" ? "application/msword;charset=utf-8" : "text/html;charset=utf-8";
                    const res = await saveLocalFile(fileHandles[activePane], docHtml, currentName, mime);
                    flashSaveLed();
                    showToast(`נשמר: ${res.name}`);
                    return;
                }
                await exportWordDocument(ext, true);
                return;
            }
            const content = getPaneText(activePane);
            const suggested = currentName || `writing-${new Date().toISOString().slice(0, 10)}.md`;
            const res = await saveLocalFile(fileHandles[activePane], content, suggested);
            fileHandles[activePane] = res.handle;
            fileNames[activePane] = res.name;
            activeFileName.textContent = res.name;
            flashSaveLed();
            showToast(`נשמר: ${res.name}`);
        } catch {
            // User cancelled save picker
        }
    }

    document.getElementById("btnOpenFile").addEventListener("click", handleOpenFile);
    document.getElementById("btnSaveDisk").addEventListener("click", handleSaveToDisk);
    document.getElementById("ribCopyRich").addEventListener("click", copyActivePaneToClipboard);
    document.getElementById("ribExportDoc").addEventListener("click", () => exportWordDocument("doc"));
    document.getElementById("ribExportHtml").addEventListener("click", () => exportWordDocument("html"));
    document.getElementById("ribPrint").addEventListener("click", () => window.print());

    // Scratchpad / Spare Parts Drawer
    function renderStash() {
        stashCount.textContent = String(stashItems.length);
        stashList.replaceChildren();
        for (const item of stashItems) {
            const card = document.createElement("div");
            card.className = "stash-card";
            const textEl = document.createElement("div");
            textEl.className = "stash-card-text";
            textEl.textContent = item.text;
            const actions = document.createElement("div");
            actions.className = "stash-card-actions";

            const btnInsert = document.createElement("button");
            btnInsert.type = "button";
            btnInsert.className = "btn-control";
            btnInsert.textContent = "הדבק לעורך";
            btnInsert.onclick = () => {
                const { box, rich } = getPaneElements(activePane);
                if (wordMode) {
                    rich.focus();
                    document.execCommand("insertText", false, item.text);
                } else {
                    box.focus();
                    box.setRangeText(item.text, box.selectionStart, box.selectionEnd, "end");
                }
                persistPane(activePane);
            };

            const btnDel = document.createElement("button");
            btnDel.type = "button";
            btnDel.className = "btn-control btn-danger";
            btnDel.textContent = "מחק";
            btnDel.onclick = () => {
                stashItems = stashItems.filter((s) => s.id !== item.id);
                setState("stash_items", stashItems);
                renderStash();
            };

            actions.append(btnInsert, btnDel);
            card.append(textEl, actions);
            stashList.appendChild(card);
        }
    }
    renderStash();

    function getSelectedTextInPane(pane) {
        const { box, rich } = getPaneElements(pane);
        if (wordMode) {
            const sel = window.getSelection();
            return (sel && rich.contains(sel.anchorNode)) ? sel.toString() : "";
        }
        return box.value.slice(box.selectionStart, box.selectionEnd);
    }

    function addStashItem(text) {
        const clean = (text || "").trim();
        if (!clean) return;
        stashItems.unshift({ id: Date.now(), text: clean });
        setState("stash_items", stashItems);
        renderStash();
        showToast("נשמר במגירה");
    }


    document.getElementById("btnStashDrawer").addEventListener("click", () => {
        stashDrawer.hidden = !stashDrawer.hidden;
    });
    document.getElementById("btnCloseStash").addEventListener("click", () => {
        stashDrawer.hidden = true;
    });
    document.getElementById("btnAddStash").addEventListener("click", () => {
        const val = stashQuickInput.value.trim() || getSelectedTextInPane(activePane);
        addStashItem(val);
        stashQuickInput.value = "";
    });

    // Sprint & Goal Engine
    let sprintInterval = null;
    let sprintRemaining = 0;
    let sprintPaused = false;
    const inputWordGoal = document.getElementById("inputWordGoal");
    const sprintActiveBox = document.getElementById("sprintActiveBox");
    const sprintTimeRemaining = document.getElementById("sprintTimeRemaining");
    const btnSprintPause = document.getElementById("btnSprintPause");

    btnOpenSprint.addEventListener("click", () => {
        inputWordGoal.value = wordGoal > 0 ? wordGoal : "";
        sprintModal.showModal();
    });
    document.getElementById("btnSaveWordGoal").addEventListener("click", () => {
        const val = parseInt(inputWordGoal.value, 10);
        wordGoal = isNaN(val) || val <= 0 ? 0 : val;
        setState("word_goal", wordGoal);
        updateGlobalStats();
        sprintModal.close();
    });

    function updateSprintDisplay() {
        const m = String(Math.floor(sprintRemaining / 60)).padStart(2, "0");
        const s = String(sprintRemaining % 60).padStart(2, "0");
        sprintTimeRemaining.textContent = `${m}:${s}`;
        statusSprintTimer.textContent = `ספרינט: ${m}:${s}`;
    }

    sprintModal.querySelectorAll(".btn-preset").forEach((btn) => {
        btn.addEventListener("click", () => {
            clearInterval(sprintInterval);
            sprintRemaining = Number(btn.dataset.minutes) * 60;
            sprintPaused = false;
            btnSprintPause.textContent = "השהה";
            sprintActiveBox.hidden = false;
            updateSprintDisplay();
            sprintInterval = setInterval(() => {
                if (sprintPaused) return;
                sprintRemaining--;
                updateSprintDisplay();
                if (sprintRemaining <= 0) {
                    clearInterval(sprintInterval);
                    sprintActiveBox.hidden = true;
                    statusSprintTimer.textContent = "ספרינט כתיבה";
                    btnOpenSprint.classList.add("sprint-done");
                    setTimeout(() => btnOpenSprint.classList.remove("sprint-done"), 4000);
                    sound.playChime();
                    showToast("ספרינט הכתיבה הושלם");
                }
            }, 1000);
        });
    });

    btnSprintPause.addEventListener("click", () => {
        sprintPaused = !sprintPaused;
        btnSprintPause.textContent = sprintPaused ? "המשך" : "השהה";
    });
    document.getElementById("btnSprintCancel").addEventListener("click", () => {
        clearInterval(sprintInterval);
        sprintActiveBox.hidden = true;
        statusSprintTimer.textContent = "ספרינט כתיבה";
    });

    // Snapshots & Visual Diff History
    async function saveSnapshot(type = "אוטומטי") {
        const b1 = getPaneText(1);
        const b2 = getPaneText(2);
        if (!b1.trim() && !b2.trim()) return;
        const now = new Date();
        await addSnapshot({
            id: Date.now(),
            date: now.toLocaleDateString("he-IL"),
            time: now.toLocaleTimeString("he-IL"),
            type,
            b1,
            b2
        });
    }
    setInterval(() => saveSnapshot("גיבוי אוטומטי"), 600000);

    async function renderHistory() {
        const query = historySearch.value.trim().toLowerCase();
        const items = await getSnapshots(150);
        const filtered = items.filter((item) => {
            if (!query) return true;
            return (item.date + item.time + item.type + item.b1 + item.b2).toLowerCase().includes(query);
        });

        historyList.replaceChildren();
        if (filtered.length === 0) {
            const empty = document.createElement("div");
            empty.style.cssText = "padding:16px;color:var(--text-muted);text-align:center;";
            empty.textContent = query ? "לא נמצאו גרסאות תואמות" : "אין עדיין גרסאות שמורות (Ctrl+S)";
            historyList.appendChild(empty);
            return;
        }

        const cur1 = getPaneText(1);
        for (const item of filtered) {
            const card = document.createElement("div");
            card.className = "history-item";

            const top = document.createElement("div");
            top.className = "history-item-top";

            const meta = document.createElement("div");
            meta.className = "history-item-meta";
            const timeEl = document.createElement("span");
            timeEl.className = "history-item-time";
            timeEl.textContent = `${item.date} בשעה ${item.time}`;
            const typeEl = document.createElement("span");
            typeEl.className = "history-item-type";
            typeEl.textContent = `${item.type} — לחץ להשוואת שינויים (Diff)`;
            meta.append(timeEl, typeEl);

            const restoreBtn = document.createElement("button");
            restoreBtn.type = "button";
            restoreBtn.className = "btn-control";
            restoreBtn.textContent = "שחזר";
            restoreBtn.addEventListener("click", async (e) => {
                e.stopPropagation();
                if (await askConfirm("לשחזר גרסה זו? הטקסט הנוכחי בשני הפאנלים יוחלף.")) {
                    box1.value = item.b1 || "";
                    box2.value = item.b2 || "";
                    rich1.textContent = item.b1 || "";
                    rich2.textContent = item.b2 || "";
                    await persistPane(1);
                    await persistPane(2);
                    historyModal.close();
                    showToast("הגרסה שוחזרה");
                }
            });

            top.append(meta, restoreBtn);
            const diffBox = document.createElement("div");
            diffBox.className = "history-item-diff";
            diffBox.appendChild(buildLineDiffNodes(item.b1, cur1));

            card.append(top, diffBox);
            card.addEventListener("click", () => card.classList.toggle("expanded"));
            historyList.appendChild(card);
        }
    }

    document.getElementById("btnHistoryTrigger").addEventListener("click", async () => {
        historySearch.value = "";
        await renderHistory();
        historyModal.showModal();
    });
    historySearch.addEventListener("input", renderHistory);
    document.getElementById("btnClearAllHistory").addEventListener("click", async () => {
        if (await askConfirm("למחוק את כל היסטוריית הגרסאות?")) {
            await clearSnapshots();
            await renderHistory();
        }
    });

    // Command Palette (Ctrl+K)
    const commands = [
        { title: "פתיחת קובץ מהדיסק", kbd: "Ctrl+O", action: handleOpenFile },
        { title: "שמירה לקובץ בדיסק", kbd: "Ctrl+Shift+S", action: handleSaveToDisk },
        { title: "החלפת צדדים (ימין / שמאל)", action: () => btnSwapPanes.click() },
        { title: "הפעלה / כיבוי של מצב Word", action: toggleWordMode },
        { title: "תצוגת קריאה (Markdown Preview)", kbd: "Ctrl+E", action: togglePreviewMode },
        { title: "התאמת משרד הכתיבה (צבעים ופונטים)", action: () => officeModal.showModal() },
        { title: "פאנל בודד / זוגי", kbd: "Ctrl+M", action: toggleSinglePane },
        { title: "מיקוד ועמעום פסקאות", kbd: "Ctrl+J", action: () => applyFocusDim(!focusDim) },
        { title: "החלפת פרופיל סאונד", kbd: "Ctrl+Shift+U", action: cycleAudio },
        { title: "פתיחת / סגירת המגירה", kbd: "Alt+S", action: () => { stashDrawer.hidden = !stashDrawer.hidden; } },
        { title: "שמירת Snapshot להיסטוריה", kbd: "Ctrl+S", action: async () => { await saveSnapshot("שמירה ידנית"); flashSaveLed(); showToast("נשמרה נקודת שחזור"); } },
        { title: "היסטוריית גרסאות ו-Diff", kbd: "Ctrl+H", action: () => document.getElementById("btnHistoryTrigger").click() },
        { title: "העתקת העורך הפעיל ללוח (כולל עיצוב במצב Word)", action: copyActivePaneToClipboard },
        { title: "ייצוא למסמך Word (.doc)", action: () => exportWordDocument("doc") },
        { title: "ייצוא לדף HTML מעוצב", action: () => exportWordDocument("html") },
        { title: "הדפסה / שמירה כ-PDF", action: () => window.print() },
        { title: "חיפוש והחלפה בפאנל הפעיל", kbd: "Ctrl+F", action: () => toolsApi.openFindBar() },
        { title: "תוכן עניינים מהיר (Outline)", kbd: "Ctrl+G", action: () => toolsApi.toggleOutline() },
        { title: "חיבור / פתיחת תיקיית עבודה", kbd: "Alt+F", action: () => workspaceApi.toggleFolderDrawer() },
        { title: "מעבר מהיר לקובץ בתיקייה", kbd: "Ctrl+P", action: () => workspaceApi.openQuickSwitcher() },
        { title: "תפריט סאונד ואווירת רקע", action: () => btnAudioMenu.click() }
    ];

    let filteredCmds = [...commands];
    let paletteIdx = 0;

    function renderPalette() {
        paletteList.replaceChildren();
        if (filteredCmds.length === 0) {
            const empty = document.createElement("div");
            empty.style.cssText = "padding:14px;color:var(--text-muted);text-align:center;";
            empty.textContent = "לא נמצאו פקודות תואמות";
            paletteList.appendChild(empty);
            return;
        }
        filteredCmds.forEach((cmd, i) => {
            const row = document.createElement("div");
            row.className = `palette-item ${i === paletteIdx ? "active" : ""}`;
            const titleSpan = document.createElement("span");
            titleSpan.textContent = cmd.title;
            row.appendChild(titleSpan);
            if (cmd.kbd) {
                const kbd = document.createElement("kbd");
                kbd.textContent = cmd.kbd;
                row.appendChild(kbd);
            }
            row.addEventListener("click", () => {
                commandPaletteModal.close();
                cmd.action();
            });
            paletteList.appendChild(row);
        });
    }

    function openPalette() {
        paletteSearch.value = "";
        filteredCmds = [...commands];
        paletteIdx = 0;
        renderPalette();
        commandPaletteModal.showModal();
    }

    document.getElementById("btnCommandPaletteTrigger").addEventListener("click", openPalette);
    paletteSearch.addEventListener("input", () => {
        const q = paletteSearch.value.trim().toLowerCase();
        filteredCmds = commands.filter((c) => c.title.toLowerCase().includes(q));
        paletteIdx = 0;
        renderPalette();
    });
    paletteSearch.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); paletteIdx = (paletteIdx + 1) % Math.max(1, filteredCmds.length); renderPalette(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); paletteIdx = (paletteIdx - 1 + Math.max(1, filteredCmds.length)) % Math.max(1, filteredCmds.length); renderPalette(); }
        else if (e.key === "Enter" && filteredCmds[paletteIdx]) {
            e.preventDefault();
            commandPaletteModal.close();
            filteredCmds[paletteIdx].action();
        }
    });

    const workspaceApi = await initWorkspace({
        getActivePane: () => activePane,
        loadFileIntoPane,
        setState,
        getState,
        showToast
    });

    const toolsApi = await initEditorTools({
        getActivePane: () => activePane,
        getPaneElements,
        isWordMode: () => wordMode,
        persistPane,
        showToast,
        setState,
        getState
    });

    // Global Keyboard Shortcuts (supports both English & Hebrew layouts via e.code)
    window.addEventListener("keydown", async (e) => {
        const key = e.key.toLowerCase();
        if (e.key === "Escape" && !slashActive) {
            toolsApi.closeFindBar();
            toolsApi.closeOutline();
            workspaceApi.closeFolderDrawer();
            return;
        }
        if (e.ctrlKey && !e.shiftKey && (key === "k" || e.code === "KeyK")) { e.preventDefault(); openPalette(); }
        else if (e.ctrlKey && !e.shiftKey && (key === "p" || e.code === "KeyP")) { e.preventDefault(); workspaceApi.openQuickSwitcher(); }
        else if (e.ctrlKey && !e.shiftKey && (key === "f" || e.code === "KeyF")) { e.preventDefault(); toolsApi.openFindBar(); }
        else if (e.ctrlKey && !e.shiftKey && (key === "g" || e.code === "KeyG")) { e.preventDefault(); toolsApi.toggleOutline(); }
        else if (e.ctrlKey && e.shiftKey && (key === "u" || e.code === "KeyU")) { e.preventDefault(); cycleAudio(); }
        else if (e.ctrlKey && !e.shiftKey && (key === "m" || e.code === "KeyM")) { e.preventDefault(); toggleSinglePane(); }
        else if (e.ctrlKey && !e.shiftKey && (key === "e" || e.code === "KeyE")) { e.preventDefault(); togglePreviewMode(); }
        else if (e.ctrlKey && !e.shiftKey && (key === "j" || e.code === "KeyJ")) { e.preventDefault(); applyFocusDim(!focusDim); }
        else if (e.ctrlKey && !e.shiftKey && (key === "o" || e.code === "KeyO")) { e.preventDefault(); handleOpenFile(); }
        else if (e.ctrlKey && e.shiftKey && (key === "s" || e.code === "KeyS")) { e.preventDefault(); handleSaveToDisk(); }
        else if (e.ctrlKey && !e.shiftKey && (key === "s" || e.code === "KeyS")) { e.preventDefault(); await saveSnapshot("שמירה ידנית"); flashSaveLed(); showToast("נשמרה נקודת שחזור"); }
        else if (e.ctrlKey && !e.shiftKey && (key === "h" || e.code === "KeyH")) { e.preventDefault(); document.getElementById("btnHistoryTrigger").click(); }
        else if (e.altKey && (key === "f" || e.code === "KeyF")) { e.preventDefault(); workspaceApi.toggleFolderDrawer(); }
        else if (e.altKey && (key === "s" || e.code === "KeyS")) { e.preventDefault(); stashDrawer.hidden = !stashDrawer.hidden; }
        else if (e.altKey && (key === "x" || e.code === "KeyX")) {
            const sel = wordMode ? window.getSelection()?.toString() : getPaneElements(activePane).box.value.slice(getPaneElements(activePane).box.selectionStart, getPaneElements(activePane).box.selectionEnd);
            if (sel && sel.trim()) {
                e.preventDefault();
                addStashItem(sel);
            }
        }
    });
});
