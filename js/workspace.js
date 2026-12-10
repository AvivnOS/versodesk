import { openLocalFolder, listFolderTree, createFolderFile, createSubfolder } from "./storage.js";

export async function initWorkspace({
    getActivePane,
    loadFileIntoPane,
    setState,
    getState,
    showToast
}) {
    const folderDrawer = document.getElementById("folderDrawer");
    const folderTitle = document.getElementById("folderTitle");
    const folderFileList = document.getElementById("folderFileList");
    const folderFilterRow = document.getElementById("folderFilterRow");
    const folderFilterInput = document.getElementById("folderFilterInput");
    const btnToggleHidden = document.getElementById("btnToggleHidden");
    const folderCreateRow = document.getElementById("folderCreateRow");
    const newFolderFileInput = document.getElementById("newFolderFileInput");
    const btnPickFolder = document.getElementById("btnPickFolder");
    const btnRefreshFolder = document.getElementById("btnRefreshFolder");
    const btnClearFolders = document.getElementById("btnClearFolders");
    const folderResizeHandle = document.getElementById("folderResizeHandle");

    const quickFileModal = document.getElementById("quickFileModal");
    const quickFileSearch = document.getElementById("quickFileSearch");
    const quickFileList = document.getElementById("quickFileList");

    let rootHandles = await getState("folder_roots", []);
    if (!rootHandles.length) {
        const legacy = await getState("last_folder_handle", null);
        if (legacy) rootHandles = [legacy];
    }
    let hiddenPaths = new Set(await getState("folder_hidden_paths", []));
    let customOrder = await getState("folder_custom_order", {});
    let showHidden = false;
    let expandedDirs = new Set();
    let activeFilePath = "";
    let cachedTrees = [];
    let pendingHandles = [];

    const savedWidth = await getState("folder_drawer_width", 360);
    if (savedWidth) folderDrawer.style.width = `${savedWidth}px`;

    // Resizable drawer edge
    let resizing = false;
    folderResizeHandle.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        resizing = true;
        folderResizeHandle.setPointerCapture(e.pointerId);
    });
    folderResizeHandle.addEventListener("pointermove", (e) => {
        if (!resizing) return;
        const w = Math.max(280, Math.min(620, e.clientX - 16));
        folderDrawer.style.width = `${w}px`;
    });
    folderResizeHandle.addEventListener("pointerup", () => {
        if (!resizing) return;
        resizing = false;
        setState("folder_drawer_width", parseInt(folderDrawer.style.width, 10) || 360);
    });

    function sortWithCustomOrder(items, parentKey, keyProp = "name") {
        const order = customOrder[parentKey];
        if (!Array.isArray(order) || !order.length) return items;
        const idxMap = new Map(order.map((name, i) => [name, i]));
        return [...items].sort((a, b) => {
            const ia = idxMap.has(a[keyProp]) ? idxMap.get(a[keyProp]) : 99999;
            const ib = idxMap.has(b[keyProp]) ? idxMap.get(b[keyProp]) : 99999;
            return ia !== ib ? ia - ib : a[keyProp].localeCompare(b[keyProp], "he");
        });
    }

    function attachLongPressReorder(row, container, parentKey, itemName) {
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
                customOrder[parentKey] = names;
                setState("folder_custom_order", customOrder);
                renderTrees();
            }
        };
        row.addEventListener("pointerup", finishDrag);
        row.addEventListener("pointercancel", finishDrag);
    }

    function countVisibleFiles(node, query) {
        let count = 0;
        for (const f of node.files) {
            if (!showHidden && hiddenPaths.has(f.path)) continue;
            if (!query || f.path.toLowerCase().includes(query)) count++;
        }
        for (const d of node.dirs) {
            if (!showHidden && hiddenPaths.has(d.path)) continue;
            count += countVisibleFiles(d, query);
        }
        return count;
    }

    function renderNodeChildren(node, container, parentKey, query) {
        const dirs = sortWithCustomOrder(node.dirs, parentKey);
        const files = sortWithCustomOrder(node.files, parentKey);

        for (const dir of dirs) {
            const isHidden = hiddenPaths.has(dir.path);
            if (isHidden && !showHidden) continue;
            const matchCount = countVisibleFiles(dir, query);
            if (query && matchCount === 0 && !dir.name.toLowerCase().includes(query)) continue;

            const wrap = document.createElement("div");
            wrap.className = "tree-node";
            wrap.dataset.orderName = dir.name;

            const row = document.createElement("div");
            row.className = "tree-row";
            const isOpen = Boolean(query) || expandedDirs.has(dir.path);

            const main = document.createElement("div");
            main.className = "tree-row-main";
            const chev = document.createElement("span");
            chev.className = "tree-chevron";
            chev.textContent = isOpen ? "▾" : "▸";
            const nameSpan = document.createElement("span");
            nameSpan.className = "tree-name";
            nameSpan.textContent = dir.name;
            const countSpan = document.createElement("span");
            countSpan.className = "tree-count";
            countSpan.textContent = String(matchCount);
            main.append(chev, nameSpan, countSpan);

            const actions = document.createElement("div");
            actions.className = "tree-row-actions";
            const hideBtn = document.createElement("button");
            hideBtn.type = "button";
            hideBtn.className = "tree-mini-btn";
            hideBtn.textContent = isHidden ? "הצג" : "הסתר";
            hideBtn.addEventListener("click", (e) => {
                e.stopPropagation();
                if (isHidden) hiddenPaths.delete(dir.path);
                else hiddenPaths.add(dir.path);
                setState("folder_hidden_paths", [...hiddenPaths]);
                renderTrees();
            });
            actions.appendChild(hideBtn);

            row.append(main, actions);
            row.addEventListener("click", () => {
                if (expandedDirs.has(dir.path)) expandedDirs.delete(dir.path);
                else expandedDirs.add(dir.path);
                renderTrees();
            });
            attachLongPressReorder(row, container, parentKey, dir.name);
            wrap.appendChild(row);

            if (isOpen) {
                const childrenBox = document.createElement("div");
                childrenBox.className = "tree-children";
                renderNodeChildren(dir, childrenBox, dir.path, query);
                wrap.appendChild(childrenBox);
            }
            container.appendChild(wrap);
        }

        for (const fileEntry of files) {
            const isHidden = hiddenPaths.has(fileEntry.path);
            if (isHidden && !showHidden) continue;
            if (query && !fileEntry.path.toLowerCase().includes(query)) continue;

            const row = document.createElement("div");
            row.className = `tree-row ${fileEntry.path === activeFilePath ? "active" : ""}`;
            row.dataset.orderName = fileEntry.name;

            const main = document.createElement("div");
            main.className = "tree-row-main";
            const nameSpan = document.createElement("span");
            nameSpan.className = "tree-name";
            nameSpan.textContent = fileEntry.name;
            nameSpan.title = fileEntry.path;
            main.appendChild(nameSpan);

            const actions = document.createElement("div");
            actions.className = "tree-row-actions";
            const openOther = document.createElement("button");
            openOther.type = "button";
            openOther.className = "tree-mini-btn";
            openOther.textContent = "נגדי";
            openOther.title = "פתח בפאנל הנגדי";
            openOther.addEventListener("click", async (e) => {
                e.stopPropagation();
                const other = getActivePane() === 1 ? 2 : 1;
                const f = await fileEntry.handle.getFile();
                activeFilePath = fileEntry.path;
                await loadFileIntoPane(other, { handle: fileEntry.handle, name: fileEntry.name, content: await f.text() });
                renderTrees();
            });

            const hideBtn = document.createElement("button");
            hideBtn.type = "button";
            hideBtn.className = "tree-mini-btn";
            hideBtn.textContent = isHidden ? "הצג" : "✕";
            hideBtn.title = isHidden ? "החזר לתצוגה" : "הסתר מהתצוגה";
            hideBtn.addEventListener("click", (e) => {
                e.stopPropagation();
                if (isHidden) hiddenPaths.delete(fileEntry.path);
                else hiddenPaths.add(fileEntry.path);
                setState("folder_hidden_paths", [...hiddenPaths]);
                renderTrees();
            });
            actions.append(openOther, hideBtn);

            row.append(main, actions);
            row.addEventListener("click", async () => {
                const f = await fileEntry.handle.getFile();
                activeFilePath = fileEntry.path;
                await loadFileIntoPane(getActivePane(), { handle: fileEntry.handle, name: fileEntry.name, content: await f.text() });
                renderTrees();
            });
            attachLongPressReorder(row, container, parentKey, fileEntry.name);
            container.appendChild(row);
        }
    }

    function renderTrees() {
        const hasRoots = cachedTrees.length > 0;
        btnRefreshFolder.hidden = !hasRoots;
        btnClearFolders.hidden = !hasRoots && !pendingHandles.length;
        folderFilterRow.hidden = !hasRoots;
        folderCreateRow.hidden = !hasRoots;
        btnToggleHidden.hidden = hiddenPaths.size === 0;
        btnToggleHidden.textContent = showHidden ? "הסתר מוסתרים" : `מוסתרים (${hiddenPaths.size})`;
        folderTitle.textContent = cachedTrees.length === 1 ? `תיקייה: ${cachedTrees[0].name}` : `סביבת קבצים (${cachedTrees.length})`;

        folderFileList.replaceChildren();
        for (const pHandle of pendingHandles) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "btn-control";
            btn.textContent = `התחבר מחדש ל-${pHandle.name}`;
            btn.addEventListener("click", () => connectExistingHandle(pHandle));
            folderFileList.appendChild(btn);
        }

        if (!hasRoots && !pendingHandles.length) {
            const empty = document.createElement("div");
            empty.className = "folder-empty";
            empty.textContent = 'לחץ על "+ תיקייה" כדי לחבר תיקיות טקסט מהמחשב.';
            folderFileList.appendChild(empty);
            return;
        }

        const query = folderFilterInput.value.trim().toLowerCase();
        const orderedRoots = sortWithCustomOrder(cachedTrees, "__roots__");
        for (const root of orderedRoots) {
            const wrap = document.createElement("div");
            wrap.className = "tree-node";
            wrap.dataset.orderName = root.name;

            const row = document.createElement("div");
            row.className = "tree-row";
            const isOpen = Boolean(query) || expandedDirs.has(root.path);

            const main = document.createElement("div");
            main.className = "tree-row-main";
            const chev = document.createElement("span");
            chev.className = "tree-chevron";
            chev.textContent = isOpen ? "▾" : "▸";
            const nameSpan = document.createElement("span");
            nameSpan.className = "tree-name";
            nameSpan.textContent = root.name;
            const countSpan = document.createElement("span");
            countSpan.className = "tree-count";
            countSpan.textContent = String(countVisibleFiles(root, query));
            main.append(chev, nameSpan, countSpan);

            const actions = document.createElement("div");
            actions.className = "tree-row-actions";
            const removeBtn = document.createElement("button");
            removeBtn.type = "button";
            removeBtn.className = "tree-mini-btn";
            removeBtn.textContent = "הסר";
            removeBtn.title = "הסר תיקייה מהסביבה";
            removeBtn.addEventListener("click", (e) => {
                e.stopPropagation();
                rootHandles = rootHandles.filter((h) => h.name !== root.name);
                setState("folder_roots", rootHandles);
                refreshAllTrees();
            });
            actions.appendChild(removeBtn);

            row.append(main, actions);
            row.addEventListener("click", () => {
                if (expandedDirs.has(root.path)) expandedDirs.delete(root.path);
                else expandedDirs.add(root.path);
                renderTrees();
            });
            attachLongPressReorder(row, folderFileList, "__roots__", root.name);
            wrap.appendChild(row);

            if (isOpen) {
                const childrenBox = document.createElement("div");
                childrenBox.className = "tree-children";
                renderNodeChildren(root, childrenBox, root.path, query);
                wrap.appendChild(childrenBox);
            }
            folderFileList.appendChild(wrap);
        }
    }

    async function refreshAllTrees() {
        cachedTrees = [];
        pendingHandles = [];
        for (const handle of rootHandles) {
            try {
                const perm = await handle.queryPermission({ mode: "readwrite" });
                if (perm === "granted") {
                    const tree = await listFolderTree(handle, `${handle.name}/`);
                    expandedDirs.add(tree.path);
                    cachedTrees.push(tree);
                } else {
                    pendingHandles.push(handle);
                }
            } catch {
                // Skip invalid handle
            }
        }
        renderTrees();
    }

    async function connectExistingHandle(handle) {
        const perm = await handle.requestPermission({ mode: "readwrite" });
        if (perm === "granted") await refreshAllTrees();
    }

    async function addNewFolder() {
        try {
            const dirHandle = await openLocalFolder();
            const exists = rootHandles.some((h) => h.name === dirHandle.name);
            if (!exists) {
                rootHandles.push(dirHandle);
                await setState("folder_roots", rootHandles);
            }
            await refreshAllTrees();
            showToast(`נוספה תיקייה: ${dirHandle.name}`);
        } catch (err) {
            if (err?.message === "UNSUPPORTED_DIR_PICKER") {
                showToast("חיבור תיקייה זמין בדסקטופ; בנייד השתמש בכפתור 'פתיחה' לטעינת קבצים");
            }
        }
    }

    await refreshAllTrees();

    document.getElementById("btnFolderDrawer").addEventListener("click", () => {
        folderDrawer.hidden = !folderDrawer.hidden;
    });
    document.getElementById("btnCloseFolder").addEventListener("click", () => {
        folderDrawer.hidden = true;
    });
    btnPickFolder.addEventListener("click", addNewFolder);
    btnRefreshFolder.addEventListener("click", refreshAllTrees);
    btnClearFolders.addEventListener("click", async () => {
        rootHandles = [];
        cachedTrees = [];
        pendingHandles = [];
        await setState("folder_roots", []);
        await setState("last_folder_handle", null);
        renderTrees();
        showToast("תצוגת התיקיות נוקתה");
    });
    folderFilterInput.addEventListener("input", renderTrees);
    btnToggleHidden.addEventListener("click", () => {
        showHidden = !showHidden;
        renderTrees();
    });

    document.getElementById("btnCreateFolderFile").addEventListener("click", async () => {
        if (!cachedTrees.length || !newFolderFileInput.value.trim()) return;
        const created = await createFolderFile(cachedTrees[0].handle, newFolderFileInput.value, "");
        newFolderFileInput.value = "";
        activeFilePath = `${cachedTrees[0].name}/${created.name}`;
        await loadFileIntoPane(getActivePane(), { handle: created.handle, name: created.name, content: "" });
        await refreshAllTrees();
    });
    document.getElementById("btnCreateSubfolder").addEventListener("click", async () => {
        if (!cachedTrees.length || !newFolderFileInput.value.trim()) return;
        await createSubfolder(cachedTrees[0].handle, newFolderFileInput.value);
        newFolderFileInput.value = "";
        await refreshAllTrees();
    });

    // Quick File Switcher (Ctrl+P)
    function flattenFiles(node, out = []) {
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
        const all = cachedTrees.flatMap((t) => flattenFiles(t));
        quickMatches = q ? all.filter((f) => f.path.toLowerCase().includes(q)) : all.slice(0, 30);
        quickListRender();
    }

    function quickListRender() {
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
                activeFilePath = entry.path;
                await loadFileIntoPane(getActivePane(), { handle: entry.handle, name: entry.name, content: await f.text() });
                renderTrees();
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

    quickFileSearch.addEventListener("input", () => { quickIdx = 0; renderQuickFiles(); });
    quickFileSearch.addEventListener("keydown", async (e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); quickIdx = (quickIdx + 1) % Math.max(1, quickMatches.length); quickListRender(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); quickIdx = (quickIdx - 1 + Math.max(1, quickMatches.length)) % Math.max(1, quickMatches.length); quickListRender(); }
        else if (e.key === "Enter" && quickMatches[quickIdx]) {
            e.preventDefault();
            const entry = quickMatches[quickIdx];
            quickFileModal.close();
            const f = await entry.handle.getFile();
            activeFilePath = entry.path;
            await loadFileIntoPane(getActivePane(), { handle: entry.handle, name: entry.name, content: await f.text() });
            renderTrees();
        }
    });

    // Drag & Drop directly into either pane + Double-click pane title rename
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

    return {
        toggleFolderDrawer: () => { folderDrawer.hidden = !folderDrawer.hidden; },
        closeFolderDrawer: () => { folderDrawer.hidden = true; },
        openQuickSwitcher
    };
}
