export function initQuickSwitcher({
    getCachedTrees,
    getHiddenPaths,
    getActivePane,
    loadFileIntoPane,
    onFileSelected
}) {
    const quickFileModal = document.getElementById("quickFileModal");
    const quickFileSearch = document.getElementById("quickFileSearch");
    const quickFileList = document.getElementById("quickFileList");

    function flattenFiles(node, out = []) {
        const hiddenPaths = getHiddenPaths();
        for (const f of node.files) {
            if (!hiddenPaths.has(f.path)) out.push(f);
        }
        for (const d of node.dirs) {
            if (!hiddenPaths.has(d.path)) flattenFiles(d, out);
        }
        return out;
    }

    let quickMatches = [];
    let quickIdx = 0;

    function renderQuickFiles() {
        const q = quickFileSearch.value.trim().toLowerCase();
        const all = getCachedTrees().flatMap((t) => flattenFiles(t));
        quickMatches = q ? all.filter((f) => f.path.toLowerCase().includes(q)) : all.slice(0, 30);
        quickListRender();
    }

    function quickListRender() {
        const cachedTrees = getCachedTrees();
        quickFileList.replaceChildren();
        if (!quickMatches.length) {
            const empty = document.createElement("div");
            empty.className = "folder-empty";
            empty.textContent = cachedTrees.length ? "לא נמצאו קבצים תואמים" : "חבר תיקייה קודם כדי להשתמש ב-Ctrl+P";
            quickFileList.appendChild(empty);
            return;
        }
        quickMatches.slice(0, 40).forEach((entry, i) => {
            const row = document.createElement("div");
            row.className = `palette-item ${i === quickIdx ? "active" : ""}`;
            const titleSpan = document.createElement("span");
            titleSpan.textContent = entry.name;
            const pathSpan = document.createElement("kbd");
            pathSpan.textContent = entry.path;
            row.append(titleSpan, pathSpan);
            row.addEventListener("click", async () => {
                quickFileModal.close();
                const f = await entry.handle.getFile();
                onFileSelected(entry.path);
                await loadFileIntoPane(getActivePane(), { handle: entry.handle, name: entry.name, content: await f.text() });
                onFileSelected(entry.path);
            });
            quickFileList.appendChild(row);
        });
    }

    function openQuickSwitcher() {
        quickFileSearch.value = "";
        quickIdx = 0;
        renderQuickFiles();
        quickFileModal.showModal();
    }

    quickFileSearch.addEventListener("input", () => {
        quickIdx = 0;
        renderQuickFiles();
    });
    quickFileSearch.addEventListener("keydown", async (e) => {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            quickIdx = (quickIdx + 1) % Math.max(1, quickMatches.length);
            quickListRender();
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            quickIdx = (quickIdx - 1 + Math.max(1, quickMatches.length)) % Math.max(1, quickMatches.length);
            quickListRender();
        } else if (e.key === "Enter" && quickMatches[quickIdx]) {
            e.preventDefault();
            const entry = quickMatches[quickIdx];
            quickFileModal.close();
            const f = await entry.handle.getFile();
            onFileSelected(entry.path);
            await loadFileIntoPane(getActivePane(), { handle: entry.handle, name: entry.name, content: await f.text() });
            onFileSelected(entry.path);
        }
    });

    return { openQuickSwitcher };
}

export async function initPaneDropAndTitles({ loadFileIntoPane, getState, setState }) {
    for (const pane of [1, 2]) {
        const wrapper = document.getElementById(`wrapper${pane}`);
        wrapper.addEventListener("dragover", (e) => {
            if (e.dataTransfer?.types?.includes("Files")) {
                e.preventDefault();
                wrapper.classList.add("drag-over");
            }
        });
        wrapper.addEventListener("dragleave", () => wrapper.classList.remove("drag-over"));
        wrapper.addEventListener("drop", async (e) => {
            wrapper.classList.remove("drag-over");
            const file = e.dataTransfer?.files?.[0];
            if (!file) return;
            e.preventDefault();
            await loadFileIntoPane(pane, { handle: null, name: file.name, content: await file.text() });
        });

        const titleEl = document.getElementById(`title${pane}`);
        const savedTitle = await getState(`pane${pane}_title`, "");
        if (savedTitle) titleEl.textContent = savedTitle;
        titleEl.title = "לחיצה כפולה לשינוי שם הפאנל";
        titleEl.addEventListener("dblclick", () => {
            const input = document.createElement("input");
            input.type = "text";
            input.value = titleEl.textContent;
            input.className = "pane-title-input";
            const commit = () => {
                const next = input.value.trim() || `עורך ${pane}`;
                titleEl.textContent = next;
                setState(`pane${pane}_title`, next);
                input.replaceWith(titleEl);
            };
            input.addEventListener("blur", commit);
            input.addEventListener("keydown", (ev) => {
                if (ev.key === "Enter") commit();
                if (ev.key === "Escape") input.replaceWith(titleEl);
            });
            titleEl.replaceWith(input);
            input.focus();
            input.select();
        });
    }
}

export function attachLongPressReorder({
    row,
    container,
    parentKey,
    itemName,
    getCustomOrder,
    setState,
    onReorder
}) {
    let holdTimer = null;
    let dragging = false;
    let startY = 0;

    const clearMarkers = () => {
        container.querySelectorAll(":scope > .tree-row, :scope > .tree-node > .tree-row").forEach((el) => {
            el.classList.remove("drag-over-top", "drag-over-bottom", "dragging");
        });
    };

    row.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || e.target.closest("button")) return;
        startY = e.clientY;
        holdTimer = setTimeout(() => {
            dragging = true;
            row.classList.add("dragging");
            try { row.setPointerCapture(e.pointerId); } catch {}
        }, 190);
    });

    row.addEventListener("pointermove", (e) => {
        if (!dragging) {
            if (holdTimer && Math.abs(e.clientY - startY) > 10) {
                clearTimeout(holdTimer);
                holdTimer = null;
            }
            return;
        }
        const siblings = [...container.children].filter((el) => el.dataset.orderName);
        clearMarkers();
        row.classList.add("dragging");
        for (const sib of siblings) {
            const r = sib.getBoundingClientRect();
            if (e.clientY >= r.top && e.clientY <= r.bottom && sib.dataset.orderName !== itemName) {
                const targetRow = sib.classList.contains("tree-row") ? sib : sib.querySelector(":scope > .tree-row");
                targetRow?.classList.add(e.clientY < r.top + r.height / 2 ? "drag-over-top" : "drag-over-bottom");
                break;
            }
        }
    });

    const finishDrag = (e) => {
        if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
        if (!dragging) return;
        dragging = false;
        const siblings = [...container.children].filter((el) => el.dataset.orderName);
        const names = siblings.map((el) => el.dataset.orderName);
        const fromIdx = names.indexOf(itemName);
        let toIdx = fromIdx;
        for (let i = 0; i < siblings.length; i++) {
            const r = siblings[i].getBoundingClientRect();
            if (e.clientY >= r.top && e.clientY <= r.bottom) {
                toIdx = e.clientY < r.top + r.height / 2 ? i : i + 1;
                break;
            }
        }
        clearMarkers();
        if (fromIdx !== -1 && toIdx !== fromIdx && toIdx !== fromIdx + 1) {
            names.splice(fromIdx, 1);
            names.splice(toIdx > fromIdx ? toIdx - 1 : toIdx, 0, itemName);
            const customOrder = getCustomOrder();
            customOrder[parentKey] = names;
            setState("folder_custom_order", customOrder);
            onReorder();
        }
    };
    row.addEventListener("pointerup", finishDrag);
    row.addEventListener("pointercancel", finishDrag);
}
