export async function initEditorTools({
    getActivePane,
    getPaneElements,
    isWordMode,
    persistPane,
    showToast,
    setState,
    getState
}) {
    const btnSyncScroll = document.getElementById("btnSyncScroll");
    const btnTypewriterScroll = document.getElementById("btnTypewriterScroll");
    const btnOutline = document.getElementById("btnOutline");
    const outlineDrawer = document.getElementById("outlineDrawer");
    const outlineList = document.getElementById("outlineList");
    const statusSelectionStats = document.getElementById("statusSelectionStats");

    const findBar = document.getElementById("findReplaceBar");
    const findInput = document.getElementById("findInput");
    const replaceInput = document.getElementById("replaceInput");
    const findMatchCount = document.getElementById("findMatchCount");

    let syncScroll = await getState("sync_scroll", false);
    let typewriterScroll = await getState("typewriter_scroll", false);
    let isSyncing = false;
    let findIdx = 0;

    function updateToggleButtons() {
        btnSyncScroll.setAttribute("aria-pressed", String(syncScroll));
        btnTypewriterScroll.setAttribute("aria-pressed", String(typewriterScroll));
        btnOutline.setAttribute("aria-pressed", String(!outlineDrawer.hidden));
    }
    updateToggleButtons();

    btnSyncScroll.addEventListener("click", () => {
        syncScroll = !syncScroll;
        setState("sync_scroll", syncScroll);
        updateToggleButtons();
        showToast(syncScroll ? "סנכרון גלילה הופעל" : "סנכרון גלילה כובה");
    });

    btnTypewriterScroll.addEventListener("click", () => {
        typewriterScroll = !typewriterScroll;
        setState("typewriter_scroll", typewriterScroll);
        updateToggleButtons();
        showToast(typewriterScroll ? "מרכוז שורה פעילה הופעל" : "מרכוז שורה כובה");
    });

    function syncScrollFrom(sourcePane, ratio) {
        if (!syncScroll || isSyncing) return;
        isSyncing = true;
        const other = sourcePane === 1 ? 2 : 1;
        const { box } = getPaneElements(other);
        const scrollArea = document.getElementById(`scrollArea${other}`);
        const target = (!isWordMode() && box.scrollHeight > box.clientHeight) ? box : scrollArea;
        const max = target.scrollHeight - target.clientHeight;
        if (max > 0) target.scrollTop = ratio * max;
        requestAnimationFrame(() => { isSyncing = false; });
    }

    for (const pane of [1, 2]) {
        const { box, rich } = getPaneElements(pane);
        const scrollArea = document.getElementById(`scrollArea${pane}`);
        const onScroll = (el) => () => {
            const max = el.scrollHeight - el.clientHeight;
            if (max > 0) syncScrollFrom(pane, el.scrollTop / max);
        };
        box.addEventListener("scroll", onScroll(box));
        scrollArea.addEventListener("scroll", onScroll(scrollArea));

        const centerCaret = () => {
            if (!typewriterScroll) return;
            if (isWordMode()) {
                const sel = window.getSelection();
                if (!sel?.rangeCount || !rich.contains(sel.anchorNode)) return;
                const rect = sel.getRangeAt(0).getBoundingClientRect();
                const areaRect = scrollArea.getBoundingClientRect();
                if (rect.height > 0) {
                    scrollArea.scrollTop += (rect.top - areaRect.top) - areaRect.height * 0.45;
                }
            } else {
                const before = box.value.slice(0, box.selectionStart);
                const lineCount = before.split("\n").length;
                const totalLines = Math.max(1, box.value.split("\n").length);
                const estY = (lineCount / totalLines) * box.scrollHeight;
                box.scrollTop = Math.max(0, estY - box.clientHeight * 0.45);
            }
        };
        box.addEventListener("keyup", centerCaret);
        rich.addEventListener("keyup", centerCaret);
    }

    function renderOutline() {
        outlineList.replaceChildren();
        const pane = getActivePane();
        const { box, rich } = getPaneElements(pane);
        const items = [];

        if (isWordMode()) {
            rich.querySelectorAll("h1, h2, h3").forEach((el) => {
                const text = el.textContent.trim();
                if (text) items.push({ level: Number(el.tagName[1]), text, jump: () => el.scrollIntoView({ behavior: "smooth", block: "center" }) });
            });
        } else {
            const lines = box.value.split("\n");
            let offset = 0;
            for (const line of lines) {
                const m = line.match(/^(#{1,3})\s+(.+)/);
                if (m) {
                    const pos = offset;
                    const len = line.length;
                    items.push({
                        level: m[1].length,
                        text: m[2].trim(),
                        jump: () => {
                            box.focus();
                            box.setSelectionRange(pos, pos + len);
                            const ratio = pos / Math.max(1, box.value.length);
                            box.scrollTop = Math.max(0, ratio * box.scrollHeight - 80);
                        }
                    });
                }
                offset += line.length + 1;
            }
        }

        if (items.length === 0) {
            const empty = document.createElement("div");
            empty.className = "folder-empty";
            empty.textContent = "לא נמצאו כותרות (# או H1-H3) בפאנל הפעיל.";
            outlineList.appendChild(empty);
            return;
        }
        for (const item of items) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `outline-item level-${item.level}`;
            btn.textContent = item.text;
            btn.addEventListener("click", item.jump);
            outlineList.appendChild(btn);
        }
    }

    function toggleOutline() {
        outlineDrawer.hidden = !outlineDrawer.hidden;
        updateToggleButtons();
        if (!outlineDrawer.hidden) renderOutline();
    }
    btnOutline.addEventListener("click", toggleOutline);
    document.getElementById("btnCloseOutline").addEventListener("click", toggleOutline);

    function updateSelectionStats() {
        const { box, rich } = getPaneElements(getActivePane());
        let selected = "";
        if (isWordMode()) {
            const sel = window.getSelection();
            if (sel && rich.contains(sel.anchorNode)) selected = sel.toString();
        } else if (document.activeElement === box) {
            selected = box.value.slice(box.selectionStart, box.selectionEnd);
        }
        const trimmed = selected.trim();
        if (!trimmed) {
            statusSelectionStats.hidden = true;
            return;
        }
        const words = trimmed.split(/\s+/).filter(Boolean).length;
        statusSelectionStats.textContent = `נבחרו: ${words} מילים · ${selected.length} תווים`;
        statusSelectionStats.hidden = false;
    }
    document.addEventListener("selectionchange", updateSelectionStats);

    function getMarkdownMatches(text, query) {
        if (!query) return [];
        const q = query.toLowerCase();
        const lower = text.toLowerCase();
        const matches = [];
        let pos = 0;
        while ((pos = lower.indexOf(q, pos)) !== -1) {
            matches.push(pos);
            pos += Math.max(1, q.length);
        }
        return matches;
    }

    function jumpFind(delta = 0) {
        const query = findInput.value;
        const pane = getActivePane();
        const { box, rich } = getPaneElements(pane);
        if (!query) {
            findMatchCount.textContent = "0/0";
            return;
        }
        if (isWordMode()) {
            const walker = document.createTreeWalker(rich, NodeFilter.SHOW_TEXT);
            const hits = [];
            let node;
            const q = query.toLowerCase();
            while ((node = walker.nextNode())) {
                let idx = 0;
                const txt = node.textContent.toLowerCase();
                while ((idx = txt.indexOf(q, idx)) !== -1) {
                    hits.push({ node, idx });
                    idx += Math.max(1, q.length);
                }
            }
            if (!hits.length) { findMatchCount.textContent = "0/0"; return; }
            findIdx = (findIdx + delta + hits.length) % hits.length;
            findMatchCount.textContent = `${findIdx + 1}/${hits.length}`;
            const hit = hits[findIdx];
            const range = document.createRange();
            range.setStart(hit.node, hit.idx);
            range.setEnd(hit.node, hit.idx + query.length);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            hit.node.parentElement?.scrollIntoView({ block: "center" });
            return;
        }
        const matches = getMarkdownMatches(box.value, query);
        if (!matches.length) { findMatchCount.textContent = "0/0"; return; }
        findIdx = (findIdx + delta + matches.length) % matches.length;
        findMatchCount.textContent = `${findIdx + 1}/${matches.length}`;
        const start = matches[findIdx];
        box.focus();
        box.setSelectionRange(start, start + query.length);
        const ratio = start / Math.max(1, box.value.length);
        box.scrollTop = Math.max(0, ratio * box.scrollHeight - box.clientHeight * 0.4);
    }

    function openFindBar() {
        findBar.hidden = false;
        const { box } = getPaneElements(getActivePane());
        if (!isWordMode() && box.selectionEnd > box.selectionStart && box.selectionEnd - box.selectionStart < 60) {
            findInput.value = box.value.slice(box.selectionStart, box.selectionEnd);
        }
        findInput.focus();
        findInput.select();
        jumpFind(0);
    }

    findInput.addEventListener("input", () => { findIdx = 0; jumpFind(0); });
    findInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); jumpFind(e.shiftKey ? -1 : 1); }
        if (e.key === "Escape") findBar.hidden = true;
    });
    document.getElementById("btnFindNext").addEventListener("click", () => jumpFind(1));
    document.getElementById("btnFindPrev").addEventListener("click", () => jumpFind(-1));
    document.getElementById("btnCloseFind").addEventListener("click", () => { findBar.hidden = true; });

    document.getElementById("btnReplaceOne").addEventListener("click", () => {
        const query = findInput.value;
        if (!query) return;
        const pane = getActivePane();
        const { box } = getPaneElements(pane);
        if (isWordMode()) {
            const sel = window.getSelection();
            if (sel?.toString().toLowerCase() === query.toLowerCase()) {
                document.execCommand("insertText", false, replaceInput.value);
                persistPane(pane);
                jumpFind(0);
            }
            return;
        }
        const selected = box.value.slice(box.selectionStart, box.selectionEnd);
        if (selected.toLowerCase() === query.toLowerCase()) {
            box.setRangeText(replaceInput.value, box.selectionStart, box.selectionEnd, "end");
            persistPane(pane);
        }
        jumpFind(0);
    });

    document.getElementById("btnReplaceAll").addEventListener("click", () => {
        const query = findInput.value;
        if (!query) return;
        const pane = getActivePane();
        const { box, rich } = getPaneElements(pane);
        const re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
        if (isWordMode()) {
            const walker = document.createTreeWalker(rich, NodeFilter.SHOW_TEXT);
            let node;
            while ((node = walker.nextNode())) {
                node.textContent = node.textContent.replace(re, replaceInput.value);
            }
            persistPane(pane);
            jumpFind(0);
            return;
        }
        box.value = box.value.replace(re, replaceInput.value);
        persistPane(pane);
        jumpFind(0);
    });

    return {
        openFindBar,
        closeFindBar: () => { findBar.hidden = true; },
        toggleOutline,
        closeOutline: () => { outlineDrawer.hidden = true; updateToggleButtons(); },
        refreshOutline: () => { if (!outlineDrawer.hidden) renderOutline(); }
    };
}
