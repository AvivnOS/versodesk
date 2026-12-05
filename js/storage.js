/**
 * IndexedDB persistence + File System Access API + legacy localStorage migration.
 */
const DB_NAME = "autarky_text_terminal_v2";
const DB_VERSION = 1;

let dbPromise = null;

function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains("state")) db.createObjectStore("state");
            if (!db.objectStoreNames.contains("history")) {
                db.createObjectStore("history", { keyPath: "id" });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
            dbPromise = null;
            reject(req.error);
        };
    });
    return dbPromise;
}

export async function getState(key, fallback = null) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction("state", "readonly");
        const req = tx.objectStore("state").get(key);
        req.onsuccess = () => resolve(req.result !== undefined ? req.result : fallback);
        req.onerror = () => reject(req.error);
    });
}

export async function setState(key, value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction("state", "readwrite");
        tx.objectStore("state").put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

export async function addSnapshot(snapshot) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction("history", "readwrite");
        tx.objectStore("history").put(snapshot);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

export async function getSnapshots(limit = 200) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction("history", "readonly");
        const req = tx.objectStore("history").getAll();
        req.onsuccess = () => {
            const list = (req.result || []).sort((a, b) => b.id - a.id).slice(0, limit);
            resolve(list);
        };
        req.onerror = () => reject(req.error);
    });
}

export async function clearSnapshots() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction("history", "readwrite");
        tx.objectStore("history").clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

export async function migrateLegacyLocalStorage() {
    const migrated = await getState("legacy_migrated", false);
    if (migrated) return;

    const oldB1 = localStorage.getItem("pro_notepad_box1");
    const oldB2 = localStorage.getItem("pro_notepad_box2");
    if (oldB1 || oldB2) {
        await setState("pane1_text", oldB1 || "");
        await setState("pane2_text", oldB2 || "");
    }
    const oldHistoryRaw = localStorage.getItem("pro_notepad_history");
    if (oldHistoryRaw) {
        try {
            const parsed = JSON.parse(oldHistoryRaw);
            if (Array.isArray(parsed)) {
                for (const item of parsed.slice(0, 50)) {
                    await addSnapshot({
                        id: item.id || Date.now(),
                        date: item.date || "",
                        time: item.time || "",
                        type: item.type || "מיגרציה",
                        b1: item.b1 || "",
                        b2: item.b2 || ""
                    });
                }
            }
        } catch {
            // Ignore malformed legacy history
        }
    }
    await setState("legacy_migrated", true);
}

export async function openLocalFile() {
    if ("showOpenFilePicker" in window) {
        const [handle] = await window.showOpenFilePicker({
            types: [{ description: "Documents", accept: { "text/*": [".md", ".txt", ".markdown", ".html", ".htm"] } }]
        });
        const file = await handle.getFile();
        return { handle, name: file.name, content: await file.text() };
    }
    return new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".md,.txt,.markdown,.html,.htm";
        input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return resolve(null);
            resolve({ handle: null, name: file.name, content: await file.text() });
        };
        input.click();
    });
}

export async function saveLocalFile(handle, content, suggestedName = "document.md", mimeType = "text/markdown;charset=utf-8") {
    if (handle && "createWritable" in handle) {
        const writable = await handle.createWritable();
        await writable.write(content);
        await writable.close();
        return { handle, name: handle.name };
    }
    if ("showSaveFilePicker" in window) {
        const ext = suggestedName.endsWith(".doc") ? ".doc" : suggestedName.endsWith(".html") ? ".html" : ".md";
        const desc = ext === ".doc" ? "Word Document" : ext === ".html" ? "HTML Document" : "Markdown";
        const mime = ext === ".doc" ? "application/msword" : ext === ".html" ? "text/html" : "text/markdown";
        const newHandle = await window.showSaveFilePicker({
            suggestedName,
            types: [{ description: desc, accept: { [mime]: [ext] } }]
        });
        const writable = await newHandle.createWritable();
        await writable.write(content);
        await writable.close();
        return { handle: newHandle, name: newHandle.name };
    }
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = suggestedName;
    a.click();
    URL.revokeObjectURL(url);
    return { handle: null, name: suggestedName };
}


const TEXT_FILE_RE = /\.(md|txt|markdown|html|htm)$/i;
const SKIP_DIRS = new Set([".git", "node_modules", "__pycache__", ".obsidian"]);

export async function openLocalFolder() {
    if (!("showDirectoryPicker" in window)) {
        throw new Error("UNSUPPORTED_DIR_PICKER");
    }
    const dirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
    await setState("last_folder_handle", dirHandle);
    return dirHandle;
}

export async function listFolderTree(dirHandle, prefix = "", depth = 0) {
    if (!dirHandle || depth > 6) return { name: dirHandle?.name || "", path: prefix, kind: "directory", handle: dirHandle, dirs: [], files: [] };
    const dirs = [];
    const files = [];
    for await (const [name, handle] of dirHandle.entries()) {
        const entryPath = `${prefix}${name}`;
        if (handle.kind === "directory") {
            if (!SKIP_DIRS.has(name)) {
                dirs.push(await listFolderTree(handle, `${entryPath}/`, depth + 1));
            }
        } else if (handle.kind === "file" && TEXT_FILE_RE.test(name)) {
            files.push({ name, path: entryPath, kind: "file", handle });
        }
    }
    dirs.sort((a, b) => a.name.localeCompare(b.name, "he"));
    files.sort((a, b) => a.name.localeCompare(b.name, "he"));
    return { name: dirHandle.name, path: prefix, kind: "directory", handle: dirHandle, dirs, files };
}

export async function createSubfolder(dirHandle, folderName) {
    const cleanName = folderName.trim().replace(/[\\/:*?"<>|]/g, "");
    if (!cleanName) throw new Error("INVALID_FOLDERNAME");
    return dirHandle.getDirectoryHandle(cleanName, { create: true });
}

export async function createFolderFile(dirHandle, fileName, initialContent = "") {
    const cleanName = fileName.trim().replace(/[\\/:*?"<>|]/g, "");
    if (!cleanName) throw new Error("INVALID_FILENAME");
    const finalName = TEXT_FILE_RE.test(cleanName) ? cleanName : `${cleanName}.md`;
    const fileHandle = await dirHandle.getFileHandle(finalName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(initialContent);
    await writable.close();
    return { name: finalName, path: finalName, handle: fileHandle };
}
