import { addSnapshot, getSnapshots, clearSnapshots } from "./storage.js";
import { buildLineDiffNodes } from "./markdown.js";

export async function initPanels({
    stashDrawer,
    stashCount,
    stashQuickInput,
    stashList,
    sprintModal,
    statusSprintTimer,
    btnOpenSprint,
    historyModal,
    historySearch,
    historyList,
    commandPaletteModal,
    paletteSearch,
    paletteList,
    getPaneElements,
    getPaneText,
    getActivePane,
    isWordMode,
    persistPane,
    updateGlobalStats,
    showToast,
    askConfirm,
    sound,
    getWordGoal,
    setWordGoal,
    getState,
    setState
}) {
    // Scratchpad / Spare Parts Drawer
    let stashItems = await getState("stash_items", []);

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
                const activePane = getActivePane();
                const { box, rich } = getPaneElements(activePane);
                if (isWordMode()) {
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
        if (isWordMode()) {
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
        const val = stashQuickInput.value.trim() || getSelectedTextInPane(getActivePane());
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
        const wg = getWordGoal();
        inputWordGoal.value = wg > 0 ? wg : "";
        sprintModal.showModal();
    });
    document.getElementById("btnSaveWordGoal").addEventListener("click", () => {
        const val = parseInt(inputWordGoal.value, 10);
        const nextGoal = isNaN(val) || val <= 0 ? 0 : val;
        setWordGoal(nextGoal);
        setState("word_goal", nextGoal);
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
                    const p1 = getPaneElements(1);
                    const p2 = getPaneElements(2);
                    p1.box.value = item.b1 || "";
                    p2.box.value = item.b2 || "";
                    p1.rich.textContent = item.b1 || "";
                    p2.rich.textContent = item.b2 || "";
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
    let commands = [];
    let filteredCmds = [];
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

    function initPalette(cmdList) {
        commands = cmdList;
        filteredCmds = [...commands];
        document.getElementById("btnCommandPaletteTrigger").addEventListener("click", openPalette);
        paletteSearch.addEventListener("input", () => {
            const q = paletteSearch.value.trim().toLowerCase();
            filteredCmds = commands.filter((c) => c.title.toLowerCase().includes(q));
            paletteIdx = 0;
            renderPalette();
        });
        paletteSearch.addEventListener("keydown", (e) => {
            if (e.key === "ArrowDown") {
                e.preventDefault();
                paletteIdx = (paletteIdx + 1) % Math.max(1, filteredCmds.length);
                renderPalette();
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                paletteIdx = (paletteIdx - 1 + Math.max(1, filteredCmds.length)) % Math.max(1, filteredCmds.length);
                renderPalette();
            } else if (e.key === "Enter" && filteredCmds[paletteIdx]) {
                e.preventDefault();
                commandPaletteModal.close();
                filteredCmds[paletteIdx].action();
            }
        });
    }

    return {
        addStashItem,
        toggleStashDrawer: () => { stashDrawer.hidden = !stashDrawer.hidden; },
        saveSnapshot,
        initPalette,
        openPalette
    };
}
