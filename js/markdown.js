/**
 * Safe HTML sanitization, lightweight Markdown-to-DOM rendering, and line Diff.
 */
const ALLOWED_TAGS = new Set([
    "P", "BR", "B", "STRONG", "I", "EM", "U", "S", "STRIKE",
    "H1", "H2", "H3", "BLOCKQUOTE", "UL", "OL", "LI", "DIV", "SPAN", "FONT", "HR", "CODE"
]);
const ALLOWED_ATTRS = new Set(["style", "color", "face", "size", "dir"]);

export function sanitizeInto(targetEl, rawHtml) {
    if ("setHTML" in Element.prototype) {
        try {
            targetEl.setHTML(rawHtml, {
                sanitizer: {
                    elements: ["p", "br", "b", "strong", "i", "em", "u", "s", "h1", "h2", "h3", "blockquote", "ul", "ol", "li", "div", "span", "font", "hr", "code"],
                    attributes: ["style", "color", "size", "dir"]
                }
            });
            return;
        } catch {
            // Fall through to DOMParser sanitizer if custom options rejected
        }
    }
    const doc = new DOMParser().parseFromString(rawHtml, "text/html");
    const cleanNode = (node) => {
        for (const child of [...node.childNodes]) {
            if (child.nodeType === Node.ELEMENT_NODE) {
                if (!ALLOWED_TAGS.has(child.tagName)) {
                    child.remove();
                    continue;
                }
                for (const attr of [...child.attributes]) {
                    if (!ALLOWED_ATTRS.has(attr.name.toLowerCase())) {
                        child.removeAttribute(attr.name);
                    }
                }
                cleanNode(child);
            }
        }
    };
    cleanNode(doc.body);
    targetEl.replaceChildren(...doc.body.childNodes);
}

export function renderMarkdownToDom(container, text) {
    container.replaceChildren();
    const lines = (text || "").split(/\r?\n/);
    let listEl = null;

    const flushList = () => {
        if (listEl) {
            container.appendChild(listEl);
            listEl = null;
        }
    };

    const appendInline = (parent, line) => {
        const parts = line.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
        for (const part of parts) {
            if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
                const code = document.createElement("code");
                code.textContent = part.slice(1, -1);
                parent.appendChild(code);
            } else if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
                const strong = document.createElement("strong");
                strong.textContent = part.slice(2, -2);
                parent.appendChild(strong);
            } else if (part) {
                parent.appendChild(document.createTextNode(part));
            }
        }
    };

    for (const line of lines) {
        if (line.trim() === "---") {
            flushList();
            container.appendChild(document.createElement("hr"));
        } else if (line.startsWith("### ")) {
            flushList();
            const h = document.createElement("h3");
            appendInline(h, line.slice(4));
            container.appendChild(h);
        } else if (line.startsWith("## ")) {
            flushList();
            const h = document.createElement("h2");
            appendInline(h, line.slice(3));
            container.appendChild(h);
        } else if (line.startsWith("# ")) {
            flushList();
            const h = document.createElement("h1");
            appendInline(h, line.slice(2));
            container.appendChild(h);
        } else if (line.startsWith("> ")) {
            flushList();
            const bq = document.createElement("blockquote");
            appendInline(bq, line.slice(2));
            container.appendChild(bq);
        } else if (/^[-*] /.test(line)) {
            if (!listEl) listEl = document.createElement("ul");
            const li = document.createElement("li");
            appendInline(li, line.slice(2));
            listEl.appendChild(li);
        } else if (line.trim() === "") {
            flushList();
        } else {
            flushList();
            const p = document.createElement("p");
            appendInline(p, line);
            container.appendChild(p);
        }
    }
    flushList();
}

export function buildLineDiffNodes(oldText, newText) {
    const oldLines = (oldText || "").split(/\r?\n/);
    const newLines = (newText || "").split(/\r?\n/);
    const oldSet = new Set(oldLines);
    const newSet = new Set(newLines);
    const frag = document.createDocumentFragment();

    for (const line of oldLines) {
        if (line && !newSet.has(line)) {
            const div = document.createElement("div");
            div.className = "diff-line-del";
            div.textContent = `- ${line}`;
            frag.appendChild(div);
        }
    }
    for (const line of newLines) {
        if (!line) continue;
        const div = document.createElement("div");
        if (!oldSet.has(line)) {
            div.className = "diff-line-add";
            div.textContent = `+ ${line}`;
        } else {
            div.className = "diff-line-ctx";
            div.textContent = `  ${line}`;
        }
        frag.appendChild(div);
    }
    return frag;
}


const EXPORT_HIGHLIGHT_MAP = new Map([
    ["rgba(245, 158, 11, 0.38)", "#fef08a"],
    ["rgba(34, 197, 94, 0.32)", "#bbf7d0"],
    ["rgba(56, 189, 248, 0.32)", "#bae6fd"],
    ["rgba(244, 114, 182, 0.35)", "#fbcfe8"]
]);

const DARK_DEFAULT_TEXT_COLORS = new Set([
    "#e2e8f0", "rgb(226, 232, 240)",
    "#f8fafc", "rgb(248, 250, 252)",
    "#cbd5e1", "rgb(203, 213, 225)"
]);

export function buildPortableFragment(richEl) {
    const clone = richEl.cloneNode(true);
    clone.removeAttribute("contenteditable");
    clone.querySelectorAll(".active-block").forEach((el) => el.classList.remove("active-block"));
    clone.querySelectorAll("[style]").forEach((el) => {
        const bg = el.style.backgroundColor;
        if (bg && EXPORT_HIGHLIGHT_MAP.has(bg)) {
            el.style.backgroundColor = EXPORT_HIGHLIGHT_MAP.get(bg);
            if (!el.style.color) el.style.color = "#111827";
        }
        const fg = el.style.color?.toLowerCase();
        if (fg && DARK_DEFAULT_TEXT_COLORS.has(fg)) {
            el.style.color = "#111827";
        }
    });
    return clone.innerHTML;
}

export function buildPortableDocument(title, richEl, defaultDir = "rtl") {
    const safeTitle = String(title || "Document").replace(/[<>&"]/g, "");
    const dirAttr = defaultDir === "ltr" ? "ltr" : "rtl";
    const bodyHtml = buildPortableFragment(richEl);
    return `\ufeff<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="he" dir="${dirAttr}">
<head>
<meta charset="UTF-8">
<title>${safeTitle}</title>
<style>
  body { font-family: "Assistant", "Arial", sans-serif; color: #111827; background: #ffffff; max-width: 780px; margin: 32px auto; line-height: 1.7; font-size: 16px; }
  h1, h2, h3 { color: #0f172a; font-weight: 700; margin: 0.8em 0 0.35em; }
  h1 { font-size: 1.8em; }
  h2 { font-size: 1.45em; }
  h3 { font-size: 1.2em; }
  blockquote { border-inline-start: 3px solid #0284c7; padding-inline-start: 12px; color: #334155; margin: 0.6em 0; }
  ul, ol { padding-inline-start: 24px; margin: 0.5em 0; }
  [dir="rtl"] { direction: rtl; text-align: right; }
  [dir="ltr"] { direction: ltr; text-align: left; }
</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

function serializeInlineMarkdown(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent || "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    if (node.tagName === "BR") {
        const onlyChildInBlock = node.parentElement && node.parentElement.childNodes.length === 1;
        return onlyChildInBlock ? "" : "\n";
    }
    const inner = [...node.childNodes].map(serializeInlineMarkdown).join("");
    switch (node.tagName) {
        case "B":
        case "STRONG":
            return inner ? `**${inner}**` : "";
        case "I":
        case "EM":
            return inner ? `*${inner}*` : "";
        case "S":
        case "STRIKE":
            return inner ? `~~${inner}~~` : "";
        case "CODE":
            return inner ? `\`${inner}\`` : "";
        default:
            return inner;
    }
}

export function richToMarkdown(richEl) {
    const lines = [];
    for (const node of richEl.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) {
            if (node.textContent) lines.push(node.textContent);
            continue;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        const tag = node.tagName;
        if (tag === "HR") {
            lines.push("---");
        } else if (tag === "H1") {
            lines.push(`# ${serializeInlineMarkdown(node)}`);
        } else if (tag === "H2") {
            lines.push(`## ${serializeInlineMarkdown(node)}`);
        } else if (tag === "H3") {
            lines.push(`### ${serializeInlineMarkdown(node)}`);
        } else if (tag === "BLOCKQUOTE") {
            lines.push(`> ${serializeInlineMarkdown(node)}`);
        } else if (tag === "UL") {
            for (const li of node.querySelectorAll(":scope > li")) {
                lines.push(`- ${serializeInlineMarkdown(li)}`);
            }
        } else if (tag === "OL") {
            let idx = 1;
            for (const li of node.querySelectorAll(":scope > li")) {
                lines.push(`${idx++}. ${serializeInlineMarkdown(li)}`);
            }
        } else {
            lines.push(serializeInlineMarkdown(node));
        }
    }
    return lines.join("\n");
}
