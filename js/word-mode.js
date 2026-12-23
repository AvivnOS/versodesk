import { sanitizeInto, renderMarkdownToDom, richToMarkdown } from "./markdown.js";

export function initWordMode({
    wordRibbon,
    btnToggleWordMode,
    btnTogglePreview,
    getPaneElements,
    getActivePane,
    getPaneBiDi,
    isWordMode,
    setWordMode,
    isPreviewMode,
    setPreviewMode,
    mdDirty,
    wordDirty,
    persistPane,
    updatePaneStats,
    updateGlobalStats,
    showToast,
    setState
}) {
    const btnWritingMode = document.getElementById("btnWritingMode");

    function syncVisibility() {
        const wordMode = isWordMode();
        const previewMode = isPreviewMode();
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

    function ensureBlockLines(richEl, defaultDir = "auto") {
        const sel = window.getSelection();
        const savedAnchor = sel?.rangeCount ? { node: sel.anchorNode, offset: sel.anchorOffset } : null;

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

        let targetBlockAfterSplit = null;
        for (const block of [...richEl.children]) {
            if (!block.querySelector("br") || block.childNodes.length <= 1) continue;
            const groups = [[]];
            for (const node of [...block.childNodes]) {
                if (node.nodeType === 1 && node.tagName === "BR") groups.push([]);
                else groups[groups.length - 1].push(node);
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

    function toggleWordMode() {
        const paneBiDi = getPaneBiDi();
        let wordMode = isWordMode();
        if (!wordMode && isPreviewMode()) {
            setPreviewMode(false);
            btnTogglePreview.setAttribute("aria-pressed", "false");
        }
        wordMode = !wordMode;
        setWordMode(wordMode);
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
        if (!isPreviewMode() && isWordMode()) toggleWordMode();
        const next = !isPreviewMode();
        setPreviewMode(next);
        btnTogglePreview.setAttribute("aria-pressed", String(next));
        syncVisibility();
    }
    btnTogglePreview.addEventListener("click", togglePreviewMode);
    btnWritingMode?.addEventListener("click", () => {
        if (isWordMode()) toggleWordMode();
        if (isPreviewMode()) togglePreviewMode();
    });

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
        if (!isWordMode()) return;
        saveSelectionForPane(1);
        saveSelectionForPane(2);
    });

    function getSelectedBlocks(richEl) {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return [];
        const range = sel.getRangeAt(0);
        const matched = [];
        for (const child of richEl.children) {
            if (range.intersectsNode(child)) matched.push(child);
        }
        if (matched.length === 0) {
            const node = sel.anchorNode;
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
        const activePane = getActivePane();
        const dir = getPaneBiDi()[activePane] || "auto";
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
            span.appendChild(range.extractContents());
            range.insertNode(span);
        }
        const newRange = document.createRange();
        newRange.selectNodeContents(span);
        sel.removeAllRanges();
        sel.addRange(newRange);
        saveSelectionForPane(getActivePane());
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
                if (sp.style.backgroundColor && range.intersectsNode(sp)) sp.style.backgroundColor = "";
            }
            saveSelectionForPane(getActivePane());
            return;
        }
        const span = document.createElement("span");
        span.style[styleProp] = value;
        try {
            range.surroundContents(span);
            const newRange = document.createRange();
            newRange.selectNodeContents(span);
            sel.removeAllRanges();
            sel.addRange(newRange);
        } catch {
            for (const blk of getSelectedBlocks(richEl)) {
                const r = document.createRange();
                r.selectNodeContents(blk);
                const sp = document.createElement("span");
                sp.style[styleProp] = value;
                try { r.surroundContents(sp); } catch {}
            }
        }
        saveSelectionForPane(getActivePane());
    }

    wordRibbon.addEventListener("mousedown", (e) => {
        if (e.target.closest(".rib-btn")) e.preventDefault();
    });

    wordRibbon.addEventListener("click", (e) => {
        const btn = e.target.closest(".rib-btn");
        if (!btn) return;
        const activePane = getActivePane();
        const { rich } = getPaneElements(activePane);
        restoreSelection(activePane);

        if (btn.dataset.block) applyBlockFormat(rich, btn.dataset.block);
        else if (btn.id === "ribSizeUp") applyInlineFontSize(rich, 2);
        else if (btn.id === "ribSizeDown") applyInlineFontSize(rich, -2);
        else if (btn.dataset.hl) applyInlineStyle(rich, "backgroundColor", btn.dataset.hl);
        else if (btn.dataset.cmd) document.execCommand(btn.dataset.cmd, false, null);
        else if (btn.dataset.dir) {
            ensureBlockLines(rich, getPaneBiDi()[activePane] || "auto");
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
        const activePane = getActivePane();
        const { rich } = getPaneElements(activePane);
        restoreSelection(activePane);
        applyInlineStyle(rich, "color", e.target.value);
        persistPane(activePane);
    });

    function handleRichPaste(pane, e) {
        const text = e.clipboardData?.getData("text/plain");
        if (!text || !text.includes("\n")) return;
        e.preventDefault();
        const { rich } = getPaneElements(pane);
        const dir = getPaneBiDi()[pane] || "auto";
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
    }

    return { toggleWordMode, togglePreviewMode, syncVisibility, ensureBlockLines, handleRichPaste };
}
