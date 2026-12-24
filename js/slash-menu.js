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

    let slashActive = false;
    let slashTriggerPos = -1;
    let slashSelectedIdx = 0;

    function getAllItems() {
        return [...slashMenuList.querySelectorAll(".slash-item")];
    }

    function getVisibleItems() {
        return getAllItems().filter((el) => !el.hidden);
    }

    function applyFilter(rawQuery) {
        const q = (rawQuery || "").trim().toLowerCase();
        const all = getAllItems();
        let visibleCount = 0;
        for (const el of all) {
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

    function openSlashMenu(textarea, triggerPos) {
        slashActive = true;
        slashTriggerPos = triggerPos;
        slashSelectedIdx = 0;
        applyFilter("");
        const coords = getCaretCoords(textarea);
        slashMenu.style.top = `${coords.top}px`;
        slashMenu.style.left = `${coords.left}px`;
        slashMenu.hidden = false;
        renderSlashSelection();
    }

    function closeSlashMenu() {
        slashActive = false;
        slashTriggerPos = -1;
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

    function applySlashAction(action) {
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
        if (!slashActive) return;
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
        const visibleCount = applyFilter(q);
        if (visibleCount === 0) closeSlashMenu();
    }

    return {
        isSlashActive: () => slashActive,
        closeSlashMenu,
        handleBoxKeydown,
        handleBoxInput
    };
}
