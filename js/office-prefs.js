export async function initOfficePrefs({ box1, box2, rich1, rich2, officeModal, getState, setState }) {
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

    let focusDim = false;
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

    return {
        applyFocusDim,
        isFocusDim: () => focusDim,
        openOfficeModal: () => officeModal.showModal()
    };
}
