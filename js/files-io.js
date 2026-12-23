import { openLocalFile, saveLocalFile } from "./storage.js";
import {
    sanitizeInto,
    renderMarkdownToDom,
    buildPortableFragment,
    buildPortableDocument,
    richToMarkdown
} from "./markdown.js";

export function initFilesIO({
    activeFileName,
    getPaneElements,
    getPaneText,
    getActivePane,
    setActivePane,
    getPaneBiDi,
    isWordMode,
    toggleWordMode,
    mdDirty,
    wordDirty,
    fileHandles,
    fileNames,
    ensureBlockLines,
    updatePaneStats,
    updateGlobalStats,
    flashSaveLed,
    showToast,
    setState
}) {
    async function copyActivePaneToClipboard() {
        const activePane = getActivePane();
        const { box, rich } = getPaneElements(activePane);
        if (isWordMode()) {
            const html = buildPortableFragment(rich);
            const plain = rich.innerText;
            if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
                try {
                    await navigator.clipboard.write([
                        new ClipboardItem({
                            "text/html": new Blob([html], { type: "text/html" }),
                            "text/plain": new Blob([plain], { type: "text/plain" })
                        })
                    ]);
                    showToast("הטקסט המעוצב הועתק ללוח (מתאים ל-Word ו-Gmail)");
                    return;
                } catch {
                    // Fall through to plain text clipboard
                }
            }
            await navigator.clipboard.writeText(plain);
            showToast("הועתק ללוח");
            return;
        }
        await navigator.clipboard.writeText(box.value);
        showToast("הועתק ללוח");
    }

    async function exportWordDocument(ext = "doc", linkToPane = false) {
        try {
            const activePane = getActivePane();
            const paneBiDi = getPaneBiDi();
            const { box, rich } = getPaneElements(activePane);
            if (!isWordMode() && box.value.trim() && (mdDirty[activePane] || !rich.innerHTML.trim())) {
                renderMarkdownToDom(rich, box.value);
                ensureBlockLines(rich, paneBiDi[activePane]);
            }
            const base = (fileNames[activePane] || `writing-${new Date().toISOString().slice(0, 10)}`).replace(/\.[^.]+$/, "");
            const docHtml = buildPortableDocument(base, rich, paneBiDi[activePane]);
            const mime = ext === "doc" ? "application/msword;charset=utf-8" : "text/html;charset=utf-8";
            const res = await saveLocalFile(null, docHtml, `${base}.${ext}`, mime);
            if (linkToPane) {
                fileHandles[activePane] = res.handle;
                fileNames[activePane] = res.name;
                activeFileName.textContent = res.name;
            }
            flashSaveLed();
            showToast(`יוצא בהצלחה: ${res.name}`);
        } catch {
            // User cancelled export picker
        }
    }

    async function loadFileIntoPane(pane, res) {
        if (!res) return;
        const paneBiDi = getPaneBiDi();
        fileHandles[pane] = res.handle;
        fileNames[pane] = res.name;
        setActivePane(pane);
        const { box, rich } = getPaneElements(pane);
        if (/\.html?$/i.test(res.name)) {
            sanitizeInto(rich, res.content);
            ensureBlockLines(rich, paneBiDi[pane]);
            box.value = richToMarkdown(rich);
            mdDirty[pane] = false;
            wordDirty[pane] = false;
            await setState(`pane${pane}_html`, rich.innerHTML);
            await setState(`pane${pane}_text`, box.value);
            if (!isWordMode()) toggleWordMode();
        } else {
            box.value = res.content;
            mdDirty[pane] = true;
            wordDirty[pane] = false;
            await setState(`pane${pane}_text`, box.value);
            if (isWordMode()) {
                renderMarkdownToDom(rich, box.value);
                ensureBlockLines(rich, paneBiDi[pane]);
                mdDirty[pane] = false;
                await setState(`pane${pane}_html`, rich.innerHTML);
            }
        }
        updatePaneStats(pane);
        updateGlobalStats();
        showToast(`נפתח: ${res.name}`);
    }

    async function handleOpenFile() {
        try {
            const res = await openLocalFile();
            await loadFileIntoPane(getActivePane(), res);
        } catch {
            // User cancelled file picker
        }
    }

    async function handleSaveToDisk() {
        try {
            const activePane = getActivePane();
            const paneBiDi = getPaneBiDi();
            const { rich } = getPaneElements(activePane);
            const currentName = fileNames[activePane] || "";
            if (isWordMode() && (!currentName || /\.(doc|html?)$/i.test(currentName))) {
                const ext = /\.html?$/i.test(currentName) ? "html" : "doc";
                if (fileHandles[activePane] && /\.(doc|html?)$/i.test(currentName)) {
                    const docHtml = buildPortableDocument(currentName, rich, paneBiDi[activePane]);
                    const mime = ext === "doc" ? "application/msword;charset=utf-8" : "text/html;charset=utf-8";
                    const res = await saveLocalFile(fileHandles[activePane], docHtml, currentName, mime);
                    flashSaveLed();
                    showToast(`נשמר: ${res.name}`);
                    return;
                }
                await exportWordDocument(ext, true);
                return;
            }
            const content = getPaneText(activePane);
            const suggested = currentName || `writing-${new Date().toISOString().slice(0, 10)}.md`;
            const res = await saveLocalFile(fileHandles[activePane], content, suggested);
            fileHandles[activePane] = res.handle;
            fileNames[activePane] = res.name;
            activeFileName.textContent = res.name;
            flashSaveLed();
            showToast(`נשמר: ${res.name}`);
        } catch {
            // User cancelled save picker
        }
    }

    document.getElementById("btnOpenFile").addEventListener("click", handleOpenFile);
    document.getElementById("btnSaveDisk").addEventListener("click", handleSaveToDisk);
    document.getElementById("ribCopyRich").addEventListener("click", copyActivePaneToClipboard);
    document.getElementById("ribExportDoc").addEventListener("click", () => exportWordDocument("doc"));
    document.getElementById("ribExportHtml").addEventListener("click", () => exportWordDocument("html"));
    document.getElementById("ribPrint").addEventListener("click", () => window.print());

    return {
        copyActivePaneToClipboard,
        exportWordDocument,
        loadFileIntoPane,
        handleOpenFile,
        handleSaveToDisk
    };
}
