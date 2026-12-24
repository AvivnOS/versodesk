export function initSlashMenu({ slashMenu, slashMenuList, getActivePane, getPaneElements, persistPane }) {
    const EXACT_COMMANDS = new Set(["h1", "h2", "h3", "quote", "bullet", "todo", "divider", "timestamp"]);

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

    function getRichCaretCoords(richEl) {
        const sel = window.getSelection();
        const fallback = richEl.getBoundingClientRect();
        if (!sel || sel.rangeCount === 0) {
            return { top: Math.min(fallback.top + 32, window.innerHeight - 260), left: Math.max(16, fallback.left + 16) };
        }
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        const baseTop = rect.height ? rect.bottom : fallback.top + 28;
        const baseLeft = rect.width || rect.left ? rect.left : fallback.left + 16;
        return {
            top: Math.min(baseTop + 6, window.innerHeight - 260),
            left: Math.min(Math.max(baseLeft, 16), Math.max(16, window.innerWidth - 270))
        };
    }

    let slashActive = false;
    let slashTarget = "textarea"; // "textarea" | "rich"
    let slashTriggerPos = -1;
    let slashRichNode = null;
    let slashRichOffset = -1;
    let slashSelectedIdx = 0;

    const getAllItems = () => [...slashMenuList.querySelectorAll(".slash-item")];
    const getVisibleItems = () => getAllItems().filter((el) => !el.hidden);

    function applyFilter(rawQuery) {
        const q = (rawQuery || "").trim().toLowerCase();
        let visibleCount = 0;
        for (const el of getAllItems()) {
            const action = (el.dataset.action || "").toLowerCase();
            const title = (el.querySelector(".slash-title")?.textContent || "").toLowerCase();
            const match = !q || action.includes(q) || title.includes(q);
            el.hidden = !match;
            if (match) visibleCount++;
        }
        slashSelectedIdx = 0;
        renderSlashSelection();
        return visibleCount;
    }

    function positionAndShow(coords) {
        slashActive = true;
        slashSelectedIdx = 0;
        applyFilter("");
        slashMenu.style.top = `${coords.top}px`;
        slashMenu.style.left = `${coords.left}px`;
        slashMenu.hidden = false;
        renderSlashSelection();
    }

    function openSlashMenu(textarea, triggerPos) {
        slashTarget = "textarea";
        slashTriggerPos = triggerPos;
        slashRichNode = null;
        slashRichOffset = -1;
        positionAndShow(getCaretCoords(textarea));
    }

    function openRichSlashMenu(richEl, textNode, offset) {
        slashTarget = "rich";
        slashRichNode = textNode;
        slashRichOffset = offset;
        slashTriggerPos = -1;
        positionAndShow(getRichCaretCoords(richEl));
    }

    function closeSlashMenu() {
        slashActive = false;
        slashTriggerPos = -1;
        slashRichNode = null;
        slashRichOffset = -1;
        slashMenu.hidden = true;
        for (const el of getAllItems()) el.hidden = false;
    }

    function renderSlashSelection() {
        const items = getVisibleItems();
        if (slashSelectedIdx >= items.length) slashSelectedIdx = 0;
        for (const el of getAllItems()) el.classList.remove("active");
        items.forEach((el, i) => {
            const active = i === slashSelectedIdx;
            el.classList.toggle("active", active);
            if (active) el.scrollIntoView({ block: "nearest" });
        });
    }

    function timestampText() {
        return `[${new Date().toLocaleDateString("he-IL")} ${new Date().toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" })}] `;
    }

    function applyRichSlashAction(action) {
        const activePane = getActivePane();
        const { rich } = getPaneElements(activePane);
        const sel = window.getSelection();
        rich.focus();

        // Remove the typed /query from the tracked text node
        if (slashRichNode && rich.contains(slashRichNode)) {
            const curOffset = (sel && sel.anchorNode === slashRichNode)
                ? sel.anchorOffset
                : slashRichNode.textContent.length;
            const end = Math.max(slashRichOffset, curOffset);
            const r = document.createRange();
            r.setStart(slashRichNode, Math.max(0, slashRichOffset));
            r.setEnd(slashRichNode, Math.min(end, slashRichNode.textContent.length));
            r.deleteContents();
            sel.removeAllRanges();
            sel.addRange(r);
        }

        const blockTags = { h1: "h1", h2: "h2", h3: "h3", quote: "blockquote" };
        if (blockTags[action]) {
            const tag = blockTags[action];
            const node = sel?.anchorNode;
            const el = node?.nodeType === 1 ? node : node?.parentElement;
            const curBlock = el?.closest(".rich-editor > *");
            if (curBlock && curBlock !== rich) {
                const next = document.createElement(tag);
                next.setAttribute("dir", curBlock.getAttribute("dir") || rich.getAttribute("dir") || "auto");
                while (curBlock.firstChild) next.appendChild(curBlock.firstChild);
                if (!next.firstChild) next.appendChild(document.createElement("br"));
                curBlock.replaceWith(next);
                const r = document.createRange();
                r.selectNodeContents(next);
                r.collapse(true);
                sel.removeAllRanges();
                sel.addRange(r);
            } else {
                const next = document.createElement(tag);
                next.setAttribute("dir", rich.getAttribute("dir") || "auto");
                next.appendChild(document.createElement("br"));
                rich.appendChild(next);
                const r = document.createRange();
                r.setStart(next, 0);
                r.collapse(true);
                sel.removeAllRanges();
                sel.addRange(r);
            }
        } else if (action === "bullet") {
            document.execCommand("insertUnorderedList", false, null);
        } else if (action === "todo") {
            document.execCommand("insertText", false, "☐ ");
        } else if (action === "divider") {
            document.execCommand("insertHorizontalRule", false, null);
        } else if (action === "timestamp") {
            document.execCommand("insertText", false, timestampText());
        }
        persistPane(activePane);
        closeSlashMenu();
    }

    function applySlashAction(action) {
        if (slashTarget === "rich") {
            applyRichSlashAction(action);
            return;
        }
        const activePane = getActivePane();
        const { box } = getPaneElements(activePane);
        const snippets = {
            h1: "# ",
            h2: "## ",
            h3: "### ",
            quote: "> ",
            bullet: "- ",
            todo: "- [ ] ",
            divider: "\n---\n\n",
            timestamp: timestampText()
        };
        box.focus();
        box.setRangeText(snippets[action] || "", slashTriggerPos, box.selectionStart, "end");
        persistPane(activePane);
        closeSlashMenu();
    }

    slashMenuList.addEventListener("mousedown", (e) => {
        if (e.target.closest(".slash-item")) e.preventDefault();
    });
    slashMenuList.addEventListener("click", (e) => {
        const item = e.target.closest(".slash-item");
        if (item) applySlashAction(item.dataset.action);
    });

    function handleBoxKeydown(e) {
        if (!slashActive) return false;
        const items = getVisibleItems();
        if (items.length === 0) return false;
        if (e.key === "ArrowDown") {
            e.preventDefault();
            slashSelectedIdx = (slashSelectedIdx + 1) % items.length;
            renderSlashSelection();
            return true;
        }
        if (e.key === "ArrowUp") {
            e.preventDefault();
            slashSelectedIdx = (slashSelectedIdx - 1 + items.length) % items.length;
            renderSlashSelection();
            return true;
        }
        if (e.key === "Enter" || e.key === "Tab") {
            e.preventDefault();
            applySlashAction(items[slashSelectedIdx].dataset.action);
            return true;
        }
        if (e.key === "Escape") {
            closeSlashMenu();
            return true;
        }
        return false;
    }

    function handleBoxInput(box, e) {
        const pos = box.selectionStart;
        if (e.data === "/" && (pos === 1 || box.value[pos - 2] === "\n")) {
            openSlashMenu(box, pos - 1);
            return;
        }
        if (!slashActive || slashTarget !== "textarea") return;
        if (pos <= slashTriggerPos || box.value[slashTriggerPos] !== "/") {
            closeSlashMenu();
            return;
        }
        const query = box.value.slice(slashTriggerPos + 1, pos);
        if (/\s/.test(query)) {
            closeSlashMenu();
            return;
        }
        const q = query.toLowerCase();
        if (EXACT_COMMANDS.has(q)) {
            applySlashAction(q);
            return;
        }
        if (applyFilter(q) === 0) closeSlashMenu();
    }

    function handleRichInput(richEl, e) {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || !richEl.contains(sel.anchorNode)) return;
        const node = sel.anchorNode;
        const offset = sel.anchorOffset;
        if (node.nodeType !== 3) {
            if (slashActive && slashTarget === "rich") closeSlashMenu();
            return;
        }
        if (e.data === "/" && offset === 1 && (!node.previousSibling || node.previousSibling.tagName === "BR")) {
            openRichSlashMenu(richEl, node, 0);
            return;
        }
        if (!slashActive || slashTarget !== "rich") return;
        if (node !== slashRichNode || offset <= slashRichOffset || node.textContent[slashRichOffset] !== "/") {
            closeSlashMenu();
            return;
        }
        const query = node.textContent.slice(slashRichOffset + 1, offset);
        if (/\s/.test(query)) {
            closeSlashMenu();
            return;
        }
        const q = query.toLowerCase();
        if (EXACT_COMMANDS.has(q)) {
            applyRichSlashAction(q);
            return;
        }
        if (applyFilter(q) === 0) closeSlashMenu();
    }

    return {
        isSlashActive: () => slashActive,
        closeSlashMenu,
        handleBoxKeydown,
        handleBoxInput,
        handleRichInput
    };
}
