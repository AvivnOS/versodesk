export function initSlashMenu({ slashMenu, slashMenuList, getActivePane, getPaneElements, persistPane }) {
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

    function openSlashMenu(textarea, triggerPos) {
        slashActive = true;
        slashTriggerPos = triggerPos;
        slashSelectedIdx = 0;
        const coords = getCaretCoords(textarea);
        slashMenu.style.top = `${coords.top}px`;
        slashMenu.style.left = `${coords.left}px`;
        slashMenu.hidden = false;
        renderSlashSelection();
    }

    function closeSlashMenu() {
        slashActive = false;
        slashMenu.hidden = true;
    }

    function renderSlashSelection() {
        const items = slashMenuList.querySelectorAll(".slash-item");
        items.forEach((el, i) => {
            el.classList.toggle("active", i === slashSelectedIdx);
            if (i === slashSelectedIdx) el.scrollIntoView({ block: "nearest" });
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
        const items = slashMenuList.querySelectorAll(".slash-item");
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
        } else if (slashActive && (pos <= slashTriggerPos || box.value[slashTriggerPos] !== "/")) {
            closeSlashMenu();
        }
    }

    return {
        isSlashActive: () => slashActive,
        closeSlashMenu,
        handleBoxKeydown,
        handleBoxInput
    };
}
