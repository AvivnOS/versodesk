import { TypewriterAudio } from "./audio.js";
import { initWorkspace } from "./workspace.js";
import { initEditorTools } from "./tools.js";
import { initOfficePrefs } from "./office-prefs.js";
import { initLayoutAndMobile } from "./layout-mobile.js";
import { initWordMode } from "./word-mode.js";
import { initSlashMenu } from "./slash-menu.js";
import { initFilesIO } from "./files-io.js";
import { initPanels } from "./panels.js";
import { getState, setState, migrateLegacyLocalStorage } from "./storage.js";
import { sanitizeInto } from "./markdown.js";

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

    // Core DOM References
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
    const activeFileName = document.getElementById("activeFileName");
    const wordRibbon = document.getElementById("wordRibbon");
    const btnToggleWordMode = document.getElementById("btnToggleWordMode");
    const btnTogglePreview = document.getElementById("btnTogglePreview");
    const btnSwapPanes = document.getElementById("btnSwapPanes");
    const btnToggleSingle = document.getElementById("btnToggleSingle");
    const btnLock1 = document.getElementById("btnLock1");
    const btnLock2 = document.getElementById("btnLock2");

    // Audio Popover & Status Bar
    const btnAudioMenu = document.getElementById("btnAudioMenu");
    const audioMenuLabel = document.getElementById("audioMenuLabel");
    const audioPopover = document.getElementById("audioPopover");
    const ambientVolumeInput = document.getElementById("ambientVolume");
    const typingVolumeInput = document.getElementById("typingVolume");
    const statusReadingTime = document.getElementById("statusReadingTime");
    const statusSessionGain = document.getElementById("statusSessionGain");
    const statusGoalPercent = document.getElementById("statusGoalPercent");
    const officeModal = document.getElementById("officeModal");
    const confirmModal = document.getElementById("confirmModal");
    const confirmMessage = document.getElementById("confirmMessage");

    // Single Source-of-Truth Core State
    let activePane = 1;
    let wordMode = false;
    let previewMode = false;
    const mdDirty = { 1: false, 2: false };
    const wordDirty = { 1: false, 2: false };
    const fileHandles = { 1: null, 2: null };
    const fileNames = { 1: "", 2: "" };
    const paneBiDi = { 1: "auto", 2: "auto" };
    let initialWordCount = 0;
    let wordGoal = await getState("word_goal", 0);
    wrapper1.classList.add("active-pane");

    // Audio Engine
    const audioProfile = await getState("audio_profile", "mechanical");
    const ambientVolume = await getState("ambient_volume", 0.55);
    const typingVolume = await getState("typing_volume", 0.7);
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

    // Core Helpers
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

    function setActivePane(pane) {
        activePane = pane;
        wrapper1.classList.toggle("active-pane", pane === 1);
        wrapper2.classList.toggle("active-pane", pane === 2);
        activeFileName.textContent = fileNames[pane] || `עורך ${pane} (ללא קובץ)`;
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

    async function setPaneBiDi(pane, dir) {
        paneBiDi[pane] = dir;
        const { box, rich, preview } = getPaneElements(pane);
        box.setAttribute("dir", dir);
        rich.setAttribute("dir", dir);
        for (const child of rich.children) child.setAttribute("dir", dir);
        preview.setAttribute("dir", dir);
        document.querySelectorAll(`.bidi-btn[data-pane="${pane}"]`).forEach((btn) => {
            btn.classList.toggle("active", btn.dataset.bidi === dir);
        });
        await setState(`pane${pane}_bidi`, dir);
    }

    // Load Initial Content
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

    // Initialize Feature Modules
    const officePrefsApi = await initOfficePrefs({ box1, box2, rich1, rich2, officeModal, getState, setState });

    await setPaneBiDi(1, await getState("pane1_bidi", "auto"));
    await setPaneBiDi(2, await getState("pane2_bidi", "auto"));
    document.querySelectorAll(".bidi-btn").forEach((btn) => {
        btn.addEventListener("click", () => setPaneBiDi(Number(btn.dataset.pane), btn.dataset.bidi));
    });

    const layoutApi = await initLayoutAndMobile({
        appLayout, wrapper1, wrapper2, splitter,
        btnSwapPanes, btnToggleSingle, btnLock1, btnLock2, hud1, hud2, officeModal,
        getPaneElements,
        getActivePane: () => activePane,
        setActivePane,
        getPaneBiDi: () => paneBiDi,
        setPaneBiDi,
        getState,
        setState
    });

    const wordModeApi = initWordMode({
        wordRibbon, btnToggleWordMode, btnTogglePreview, getPaneElements,
        getActivePane: () => activePane,
        getPaneBiDi: () => paneBiDi,
        isWordMode: () => wordMode,
        setWordMode: (v) => { wordMode = v; },
        isPreviewMode: () => previewMode,
        setPreviewMode: (v) => { previewMode = v; },
        mdDirty, wordDirty, persistPane, updatePaneStats, updateGlobalStats, showToast, setState
    });

    const slashMenuApi = initSlashMenu({
        slashMenu: document.getElementById("slashMenu"),
        slashMenuList: document.getElementById("slashMenuList"),
        getActivePane: () => activePane,
        getPaneElements,
        persistPane
    });

    const filesIoApi = initFilesIO({
        activeFileName, getPaneElements, getPaneText,
        getActivePane: () => activePane,
        setActivePane,
        getPaneBiDi: () => paneBiDi,
        isWordMode: () => wordMode,
        toggleWordMode: wordModeApi.toggleWordMode,
        mdDirty, wordDirty, fileHandles, fileNames,
        ensureBlockLines: wordModeApi.ensureBlockLines,
        updatePaneStats, updateGlobalStats, flashSaveLed, showToast, setState
    });

    function updateActiveBlockHighlight(richEl) {
        if (!officePrefsApi.isFocusDim()) return;
        for (const child of richEl.children) child.classList.remove("active-block");
        const sel = window.getSelection();
        const block = sel?.anchorNode?.nodeType === 1
            ? sel.anchorNode.closest(".rich-editor > *")
            : sel?.anchorNode?.parentElement?.closest(".rich-editor > *");
        if (block) block.classList.add("active-block");
    }

    // Pane Editing Events
    for (const pane of [1, 2]) {
        const { box, rich } = getPaneElements(pane);
        const onFocus = () => setActivePane(pane);
        box.addEventListener("focus", onFocus);
        rich.addEventListener("focus", onFocus);

        box.addEventListener("keydown", (e) => {
            if (slashMenuApi.handleBoxKeydown(e)) return;
            if (!e.ctrlKey && !e.metaKey && !e.altKey) sound.playKey(e.key);
        });
        box.addEventListener("input", (e) => {
            persistPane(pane);
            slashMenuApi.handleBoxInput(box, e);
        });
        box.addEventListener("click", () => { if (slashMenuApi.isSlashActive()) slashMenuApi.closeSlashMenu(); });

        rich.addEventListener("keydown", (e) => {
            if (slashMenuApi.handleBoxKeydown(e)) return;
            if (!e.ctrlKey && !e.metaKey && !e.altKey) sound.playKey(e.key);
        });
        rich.addEventListener("paste", (e) => wordModeApi.handleRichPaste(pane, e));
        rich.addEventListener("input", (e) => { persistPane(pane); slashMenuApi.handleRichInput(rich, e); updateActiveBlockHighlight(rich); });
        rich.addEventListener("keyup", () => updateActiveBlockHighlight(rich));
        rich.addEventListener("click", () => { if (slashMenuApi.isSlashActive()) slashMenuApi.closeSlashMenu(); updateActiveBlockHighlight(rich); });
    }

    // Audio & Ambient Popover Menu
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
        if (profBtn) { setState("audio_profile", sound.setProfile(profBtn.dataset.audioProfile)); syncAudioMenuUI(); return; }
        const ambBtn = e.target.closest("[data-ambient]");
        if (ambBtn) { sound.setAmbient(ambBtn.dataset.ambient); setState("ambient_profile", sound.ambient); syncAudioMenuUI(); }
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

    const panelsApi = await initPanels({
        stashDrawer: document.getElementById("stashDrawer"),
        stashCount: document.getElementById("stashCount"),
        stashQuickInput: document.getElementById("stashQuickInput"),
        stashList: document.getElementById("stashList"),
        sprintModal: document.getElementById("sprintModal"),
        statusSprintTimer: document.getElementById("statusSprintTimer"),
        btnOpenSprint: document.getElementById("btnOpenSprint"),
        historyModal: document.getElementById("historyModal"),
        historySearch: document.getElementById("historySearch"),
        historyList: document.getElementById("historyList"),
        commandPaletteModal: document.getElementById("commandPaletteModal"),
        paletteSearch: document.getElementById("paletteSearch"),
        paletteList: document.getElementById("paletteList"),
        getPaneElements, getPaneText,
        getActivePane: () => activePane,
        isWordMode: () => wordMode,
        persistPane, updateGlobalStats, showToast, askConfirm, sound,
        getWordGoal: () => wordGoal,
        setWordGoal: (v) => { wordGoal = v; },
        getState, setState
    });

    const workspaceApi = await initWorkspace({
        getActivePane: () => activePane,
        loadFileIntoPane: filesIoApi.loadFileIntoPane,
        setState, getState, showToast
    });

    const toolsApi = await initEditorTools({
        getActivePane: () => activePane,
        getPaneElements,
        isWordMode: () => wordMode,
        persistPane, showToast, setState, getState
    });

    // Command Palette (Ctrl+K)
    panelsApi.initPalette([
        { title: "פתיחת קובץ מהדיסק", kbd: "Ctrl+O", action: filesIoApi.handleOpenFile },
        { title: "שמירה לקובץ בדיסק", kbd: "Ctrl+Shift+S", action: filesIoApi.handleSaveToDisk },
        { title: "החלפת צדדים (ימין / שמאל)", action: () => btnSwapPanes.click() },
        { title: "הפעלה / כיבוי של מצב Word", action: wordModeApi.toggleWordMode },
        { title: "תצוגת קריאה (Markdown Preview)", kbd: "Ctrl+E", action: wordModeApi.togglePreviewMode },
        { title: "התאמת משרד הכתיבה (צבעים ופונטים)", action: officePrefsApi.openOfficeModal },
        { title: "פאנל בודד / זוגי", kbd: "Ctrl+M", action: layoutApi.toggleSinglePane },
        { title: "מיקוד ועמעום פסקאות", kbd: "Ctrl+J", action: () => officePrefsApi.applyFocusDim(!officePrefsApi.isFocusDim()) },
        { title: "החלפת פרופיל סאונד", kbd: "Ctrl+Shift+U", action: cycleAudio },
        { title: "פתיחת / סגירת המגירה", kbd: "Alt+S", action: panelsApi.toggleStashDrawer },
        { title: "שמירת Snapshot להיסטוריה", kbd: "Ctrl+S", action: async () => { await panelsApi.saveSnapshot("שמירה ידנית"); flashSaveLed(); showToast("נשמרה נקודת שחזור"); } },
        { title: "היסטוריית גרסאות ו-Diff", kbd: "Ctrl+H", action: () => document.getElementById("btnHistoryTrigger").click() },
        { title: "העתקת העורך הפעיל ללוח (כולל עיצוב במצב Word)", action: filesIoApi.copyActivePaneToClipboard },
        { title: "ייצוא למסמך Word (.doc)", action: () => filesIoApi.exportWordDocument("doc") },
        { title: "ייצוא לדף HTML מעוצב", action: () => filesIoApi.exportWordDocument("html") },
        { title: "הדפסה / שמירה כ-PDF", action: () => window.print() },
        { title: "חיפוש והחלפה בפאנל הפעיל", kbd: "Ctrl+F", action: () => toolsApi.openFindBar() },
        { title: "תוכן עניינים מהיר (Outline)", kbd: "Ctrl+G", action: () => toolsApi.toggleOutline() },
        { title: "חיבור / פתיחת תיקיית עבודה", kbd: "Alt+F", action: () => workspaceApi.toggleFolderDrawer() },
        { title: "מעבר מהיר לקובץ בתיקייה", kbd: "Ctrl+P", action: () => workspaceApi.openQuickSwitcher() },
        { title: "תפריט סאונד ואווירת רקע", action: () => btnAudioMenu.click() }
    ]);

    // Global Keyboard Shortcuts (supports both English & Hebrew layouts via e.code)
    window.addEventListener("keydown", async (e) => {
        const key = e.key.toLowerCase();
        if (e.key === "Escape" && !slashMenuApi.isSlashActive()) {
            toolsApi.closeFindBar();
            toolsApi.closeOutline();
            workspaceApi.closeFolderDrawer();
            return;
        }
        if (e.ctrlKey && !e.shiftKey && (key === "k" || e.code === "KeyK")) { e.preventDefault(); panelsApi.openPalette(); }
        else if (e.ctrlKey && !e.shiftKey && (key === "p" || e.code === "KeyP")) { e.preventDefault(); workspaceApi.openQuickSwitcher(); }
        else if (e.ctrlKey && !e.shiftKey && (key === "f" || e.code === "KeyF")) { e.preventDefault(); toolsApi.openFindBar(); }
        else if (e.ctrlKey && !e.shiftKey && (key === "g" || e.code === "KeyG")) { e.preventDefault(); toolsApi.toggleOutline(); }
        else if (e.ctrlKey && e.shiftKey && (key === "u" || e.code === "KeyU")) { e.preventDefault(); cycleAudio(); }
        else if (e.ctrlKey && !e.shiftKey && (key === "m" || e.code === "KeyM")) { e.preventDefault(); layoutApi.toggleSinglePane(); }
        else if (e.ctrlKey && !e.shiftKey && (key === "e" || e.code === "KeyE")) { e.preventDefault(); wordModeApi.togglePreviewMode(); }
        else if (e.ctrlKey && !e.shiftKey && (key === "j" || e.code === "KeyJ")) { e.preventDefault(); officePrefsApi.applyFocusDim(!officePrefsApi.isFocusDim()); }
        else if (e.ctrlKey && !e.shiftKey && (key === "o" || e.code === "KeyO")) { e.preventDefault(); filesIoApi.handleOpenFile(); }
        else if (e.ctrlKey && e.shiftKey && (key === "s" || e.code === "KeyS")) { e.preventDefault(); filesIoApi.handleSaveToDisk(); }
        else if (e.ctrlKey && !e.shiftKey && (key === "s" || e.code === "KeyS")) { e.preventDefault(); await panelsApi.saveSnapshot("שמירה ידנית"); flashSaveLed(); showToast("נשמרה נקודת שחזור"); }
        else if (e.ctrlKey && !e.shiftKey && (key === "h" || e.code === "KeyH")) { e.preventDefault(); document.getElementById("btnHistoryTrigger").click(); }
        else if (e.altKey && (key === "f" || e.code === "KeyF")) { e.preventDefault(); workspaceApi.toggleFolderDrawer(); }
        else if (e.altKey && (key === "s" || e.code === "KeyS")) { e.preventDefault(); panelsApi.toggleStashDrawer(); }
        else if (e.altKey && (key === "x" || e.code === "KeyX")) {
            const sel = wordMode
                ? window.getSelection()?.toString()
                : getPaneElements(activePane).box.value.slice(getPaneElements(activePane).box.selectionStart, getPaneElements(activePane).box.selectionEnd);
            if (sel && sel.trim()) {
                e.preventDefault();
                panelsApi.addStashItem(sel);
            }
        }
    });
});
