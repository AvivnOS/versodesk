# VersoDesk — Dual-Pane Writing Studio & Personal Virtual Office

> Canonical product specification, chronological history, and open roadmap for `E:\Project\versodesk\`. Keep this file grounded and current across all sessions.

## 1. Platform & Stack Lock
- **Web / Local-first / Offline PWA** — zero-dependency vanilla ES Modules + CSS served locally via Python stdlib (`127.0.0.1:3847`, `server.py --app`) or static GitHub Pages (`https://avivnos.github.io/versodesk/`).
- **Persistence & Files:** `IndexedDB` offline-first state + `File System Access API` multi-root local folders + quiet `Service Worker` auto-update (`updateViaCache: "none"`, reload when idle).
- **Cross-Platform Launchers:** Windows (`run.bat` / `run.ps1`), macOS (`run.command`), Linux (`run.sh`).

## 2. Core Thesis & Product Philosophy
- **Personal Virtual Office (Multi-Taste by Design):** `VersoDesk` is **not** meant to impose a single hardcoded aesthetic or color palette. Its entire purpose is one solid, calm structural chassis that every user can customize into *their* private writing desk (warm sanctuary, dark terminal, ivory book, minimalist slate, etc.).
- **Dual-Pane Freedom Without Limits:** Born from frustration with dedicated writing apps and the 5,000-character limit of using Google Translate as a side-by-side scratchpad (source/reference on one side, live writing on the other).
- **BiDi Immunity:** Zero unwanted `RTL`/`LTR` flipping when mixing Hebrew and English — per-pane and per-paragraph direction control.
- **Word Mode as a Portable Bonus (Not the Center):** Word formatting (`H1–H3`, quote, bold/italic/underline, highlights, colors) must stay secondary to clean writing, **yet reliable and truly portable** so formatted files can come in, be edited without basic bugs, and leave cleanly (helping students avoid paid office suites and keeping open-source utility high).
- **First-Try Clarity for Non-Technical Users:** Must work smoothly on the very first try even for non-technical, mobile-first writers (e.g., creative fiction writers who don't use PCs or know Markdown/shortcuts).
- **ADHD-Friendly Ergonomics (Opt-In Only):** Procedural Web Audio keystroke & `Backspace` feedback + ambient focus soundscapes with **separate** typing/ambient volume sliders; paragraph focus dimming (`Ctrl+J`), typewriter scroll, sprint goals, and **המגירה** (a physical-desk-drawer metaphor for clipped snippets). Focus modes must **never** activate automatically or leak across views.

## 3. Target Users & Jobs
- **Bilingual writers, translators, and researchers** working side-by-side with source material in Hebrew (`RTL`) and English (`LTR`).
- **Creative / long-form authors** drafting stories, chapters, notes, and keeping fragments in **המגירה**.
- **Students & open-source users** wanting a free, local-first writing studio with portable rich-text export.
- **Non-technical mobile/tablet/foldable writers** who need an uncluttered, intuitive writing corner without code jargon.

## 4. Chronological History
1. **Legacy Origin (`write patform`):** Found in `E:\STORAGE\Legacy_Projects\write patform` — proved the joy of dual-pane source-next-to-draft writing.
2. **Revamp & Feature Buildout (`5eb0d086` -> `5afcf0d`):**
   - Added per-pane BiDi controls, themes/fonts/layouts, multi-root local folder tree (hide/show, filter, long-press drag reorder), **המגירה** (`Alt+X` / `Alt+S`), procedural Web Audio with dual volume sliders, and **Winter Sanctuary** intimate desk mode.
   - Fought and fixed early Word Mode bugs (quote toggle, size delay, highlight clear, RTL flipping on color).
   - Attempted first anti-AI-slop design pass (`/impeccable`) — improved from baseline, still short of the desired bar.
   - Packaged as cross-platform open-source repo under the name **VersoDesk** with `README.md`, screenshots, `LICENSE`, `run.command` (macOS), and GitHub Pages zero-download hosting.
3. **Mobile, iOS, Tablet & Foldable Expansion (`e55cd771` -> `63f3b23`):**
   - Triggered by demoing VersoDesk on a phone to Aviv's sister (fiction writer, mobile-only, somewhat technophobic).
   - Added mobile vertical split, iOS Safari `visualViewport` keyboard resize, tablet/foldable ergonomics (identified foldables as arguably the best form factor for dual-pane).
   - Fixed "stuck buttons" regression (`setActivePane ReferenceError`, `a8121dc`).
   - Simplified mobile UX to pill UI, horizontal swipe between Document and Sources, and 5-item slide-up tools sheet (`v7`–`v8`).
   - Added silent real-time SW auto-update check (`v9`).
4. **Modular Refactor & Mechanical Gate (`832e439`, `v10`):**
   - Split monoliths `js/main.js` (`1,651` -> `437` lines) and `js/workspace.js` (`566` -> `399` lines) into focused ES modules (`word-mode.js`, `panels.js`, `layout-mobile.js`, `quick-switcher.js`, `files-io.js`, `slash-menu.js`, `office-prefs.js`).
   - Fixed duplicate `</script></script>` tag in `index.html`, renamed legacy SW cache `writing-terminal-v9` -> `versodesk-v10`, added all modules to `sw.js` `ASSETS`.
   - Installed local mechanical pre-commit gate (`check_gate.py` -> `app_preflight.py`, 450-line cap, SW parity, `node --check`). Verified live in headless Chrome (`7/7` checks, `0` console errors).

## 5. Open Strategic Pillars & Caveats (`[?]`)
- **Structural Anti-AI-Slop Chassis (High Priority):** All 7 themes currently share the same flat wireframe skeleton (4 stacked chrome bars, `1px` crisp borders everywhere, `Assistant` font on both chrome and manuscript, `31x !important` patches in `style.css`). Upgrading the shared chassis (elevation, tactile spacing, chrome restraint during typing, distinct UI vs manuscript typography) will elevate *every* user-chosen theme without imposing a single taste.
- **Creative Writing & Non-Technical Onboarding:** `[?]` Needs concrete design for fiction/story writing and first-run clarity on phones (hiding Markdown/shortcut jargon from users who just want to write; ensuring split stays effortless on foldables and simple on single-screen phones).
- **True Portable Word Mode:** Currently `.doc` export is HTML wrapped with a `.doc` extension and editing relies on `document.execCommand`. `[?]` Real round-trip `.docx` import/export (or a cleaner rich-text core) is needed so formatted documents survive outside VersoDesk reliably.
- **Keyboard Shortcuts (Low Priority / Keep Silently):** Shortcuts (`Ctrl+K`, `Ctrl+P`, `Ctrl+F`, `Ctrl+G`, `Alt+S`, `Alt+X`, `Alt+F`, etc.) exist and do no harm, **but even the creator rarely used them more than once** — avoid promoting or spending effort on them in UI/onboarding.
  - `[?]` Future slash-command idea: instead of typing `/` and picking from a popup list, allow typing the exact command inline (e.g., `/h1`) to autocomplete directly.
- **Zero-Vacuum Documentation Rule:** All meaningful product decisions must be recorded in this file instead of living only in chat transcripts.

## 6. Preserved Technical Contracts
- Zero `npm`/bundler/framework build step; runs directly via static files or `server.py`.
- All **7 theme hooks** (`cyber`/default, `tokyo`, `warm`, `oled`, `ivory`, `nordic`, `sanctuary`), **4 layouts** (`centre-rail`, `desk-sheets`, `book-codex`, `classic`), `IndexedDB` state keys, `File System Access API` handlers, and existing DOM IDs/shortcuts must remain functional.
- All user-facing UI text in natural Hebrew (`dir="rtl"` with per-pane BiDi controls); code, comments, identifiers, and commits in English.
