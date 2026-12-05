<p align="center">
  <img src="assets/banner.svg" alt="VersoDesk — Dual-Pane Writing Studio" width="100%">
</p>

<p align="center">
  <strong>Local-first, zero-dependency dual-pane writing studio for drafting, translating, and synthesizing alongside source material.</strong><br>
  Runs on <b>Windows, Linux, and macOS</b> with Python's standard library alone — or install it directly as an offline <b>PWA</b>.
</p>

---

## Why VersoDesk?

Most writing tools force a bad trade-off:
- **Heavy office suites** cost money, lock you into bloated menus, and make side-by-side source work clunky.
- **Browser split tricks** (like using Google Translate as a scratchpad) cap you at 5,000 characters and lose your drafts.
- **Generic Markdown editors** strip out highlights, colors, and Word-compatible exports when you actually need to hand in a paper or paste formatted text into Gmail/Word.

**VersoDesk** gives you a fast, distraction-free facing-pages desk: source material on one side, live writing on the other, clean Markdown by default, and a lightweight **Word Mode** whenever you need highlights, headings, and portable `.doc`/`.html`/PDF output.

---

## Screenshots

### Centre-Rail Reference Layout (Default)
![Centre-Rail Reference Layout](assets/screenshots/01-centre-rail.png)

### Winter Sanctuary + Desk Sheets + Audio & Focus Menu
![Winter Sanctuary and Audio Popover](assets/screenshots/02-winter-sanctuary-desk.png)

### Portable Word Mode + Warm Ivory Paper (Book Codex)
![Word Mode on Warm Ivory Paper](assets/screenshots/03-word-mode-ivory.png)

---

## Key Features & How to Use

### 1. Dual-Pane Workspace & 4 Customizable Layouts
- **Independent BiDi (`Auto` / `RTL` / `LTR`)** per pane and per paragraph — ideal for Hebrew/Arabic alongside English sources.
- **Resizable, Swappable & Lockable Panes:** Drag the center divider (double-click to reset 50/50), lock a source pane to read-only, or swap sides in one click.
- **4 Switchable Layouts** inside **Design & Studio (`עיצוב וסביבה`)**:
  - **Centre-Rail (`centre-rail`):** Two columns flanking a crisp central key-rail.
  - **Desk Sheets (`desk-sheets`):** Floating paper sheets over a quiet desk surface.
  - **Book Codex (`book-codex`):** Facing literary pages separated by a 1px spine rule.
  - **Classic (`classic`):** Traditional horizontal toolbar.
- **7 Color Themes + Sanctuary Mode:** Includes **Winter Sanctuary** (cool slate outer shell with warm desk-lamp paper inside) and optional **Sanctuary Auto-Fade** that dims UI chrome while you type.

### 2. Clean Markdown + Portable Word Mode
- Write plain Markdown (`#`, `##`, `###`, `>`, `-`, `**bold**`, `/slash` commands) or switch to **Word** via the top mode toggle.
- Highlights, text colors, headings, blockquotes, and lists stay preserved when toggling back and forth, and export cleanly:
  - **Rich Clipboard (`העתק מעוצב`):** Copies `text/html` + `text/plain` ready to paste into Word, Google Docs, or Gmail (automatically remapping dark-mode colors for white paper).
  - **`.doc` / `.html` / Print PDF:** One-click export with UTF-8 BOM for Hebrew Word compatibility and clean light-paper `@media print` rules.

### 3. Multi-Root Local Folder Tree (`Alt+F` & `Ctrl+P`)
- Connect one or multiple local folders via the File System Access API (`Chrome` / `Edge`).
- Expand/collapse nested folders, filter live, hide files or folders from view without deleting from disk, reorder items with long-press drag, open files directly into the opposite pane, or jump anywhere with **`Ctrl+P`**.

### 4. ADHD-Built-In Focus & Procedural Web Audio
- **Zero-asset Web Audio Engine:** 7 keystroke sound profiles (`Mechanical`, `Thock`, `Cream`, `Wood`, `Bubble`, `Typewriter`, `Muted`) with distinct `Backspace`/`Delete` feedback.
- **Ambient Focus Soundscapes:** Procedural `Pink Noise`, `Brown Noise`, `Soft Rain`, `Warm Hum`, `Vinyl`, and `10Hz Alpha` with **independent Typing Volume and Ambient Volume sliders**.
- **Focus Tools:** Opt-in Paragraph Focus Dimming (`Ctrl+J`), Typewriter Scroll centering, Sprint Word Goals, and **המגירה** (`Alt+X` to clip selected text, `Alt+S` to open).

---

## Quick Start

Requires **Python 3.8+** (for the local static server — no external packages needed).

### Windows
Double-click `run.bat` (or `run.ps1`), or run:
```powershell
python server.py --app
```

### Live Web App (Zero Download)
Open **[https://avivnos.github.io/versodesk/](https://avivnos.github.io/versodesk/)** directly in any browser, or click **Install** in Chrome/Edge to use it offline as a standalone desktop app.

### macOS (1-Click)
Double-click `run.command` in Finder (if macOS blocks an unsigned script the first time: right-click -> **Open**).

### Linux / macOS (Terminal)
```sh
./run.sh        # opens in default browser
./run.sh --app  # opens as a frameless desktop app window (Chrome/Chromium/Edge/Brave)
```

### Install as an Offline Desktop App (PWA)
Open `http://127.0.0.1:3847/` in Chrome or Edge and click the **Install** icon in the address bar to pin **VersoDesk** as a standalone offline app.

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+K` | Command Palette |
| `Ctrl+P` | Quick File Switcher (connected folders) |
| `Ctrl+F` | Local Find & Replace (active pane) |
| `Ctrl+G` | Document Outline (headings) |
| `Ctrl+E` | Toggle Reading Preview |
| `Ctrl+H` | Version History & Line Diff |
| `Ctrl+J` | Toggle Paragraph Focus Dimming |
| `Ctrl+M` | Toggle Single / Dual Pane |
| `Ctrl+O` / `Ctrl+Shift+S` | Open / Save file to disk |
| `Ctrl+S` | Save manual snapshot to History |
| `Alt+F` | Toggle Local Folder Workspace |
| `Alt+S` / `Alt+X` | Toggle Drawer (`המגירה`) / Save selection to Drawer |
| `Ctrl+Shift+U` | Cycle Keystroke Sound Profile |

---

## Project Structure

```text
versodesk/
├── index.html            # Semantic layout & native <dialog> modals
├── style.css             # 4 workspace layouts, 7 themes, @media print
├── server.py             # Python stdlib static server (--app mode + dotfile guard)
├── manifest.webmanifest  # PWA manifest
├── sw.js                 # Offline-first service worker
├── run.bat / run.ps1     # Windows 1-click launchers
├── run.sh                # Linux / macOS launcher
├── run.command           # macOS Finder 1-click launcher
├── assets/
│   ├── icon.svg          # Vector app icon & favicon
│   ├── banner.svg        # Repository header banner
│   └── screenshots/      # Live UI captures
└── js/
    ├── main.js           # Core app orchestration & Word Mode
    ├── workspace.js      # Multi-root folder tree, drag-reorder & Ctrl+P
    ├── tools.js          # Sync scroll, outline, find/replace & selection stats
    ├── markdown.js       # HTML sanitization, MD render/export & line Diff
    ├── storage.js        # IndexedDB & File System Access API helpers
    └── audio.js          # Procedural Web Audio keystroke & ambient engine
```

---

## License

[MIT](LICENSE)
