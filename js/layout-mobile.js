export async function initLayoutAndMobile({
    appLayout,
    wrapper1,
    wrapper2,
    splitter,
    btnSwapPanes,
    btnToggleSingle,
    btnLock1,
    btnLock2,
    hud1,
    hud2,
    officeModal,
    getPaneElements,
    getActivePane,
    setActivePane,
    getPaneBiDi,
    setPaneBiDi,
    getState,
    setState
}) {
    const toolRail = document.getElementById("toolRail");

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
            setActivePane(Number(v));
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
        const activePane = getActivePane();
        const paneBiDi = getPaneBiDi();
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
                const activePane = getActivePane();
                const paneBiDi = getPaneBiDi();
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

    return { toggleSinglePane, applyMobileView };
}
