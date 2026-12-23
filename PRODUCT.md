# VersoDesk — Dual-Pane Writing Studio

## Platform
web (zero-dependency vanilla ES Modules + CSS served locally via Python stdlib on `127.0.0.1:3847` or any static server; File System Access API + IndexedDB offline-first persistence)

## Users & Job
- **Students** summarizing lectures/articles without paying for commercial office suites.
- **Bilingual writers, translators, and researchers** working side-by-side with source material in one pane and live writing in the other (Hebrew RTL + English LTR).
- **Creative & long-form authors** organizing multi-chapter folders, drafting, and keeping clipped fragments in a personal drawer (`המגירה`).
- **Open-source users** wanting a fast, local-first, single-click dual-pane text studio.

## Core Mechanism
A side-by-side dual-pane workspace (Reference/Source alongside Live Writing) inspired by split translation ergonomics without character limits. Supports clean Markdown by default, an optional lightweight Word-formatting mode whose edits sync back to Markdown and export portably (`.doc`, `.html`, PDF print, rich HTML clipboard), and a multi-root local folder tree.

## Operating Context & Screen Priority
- **Operate** surface: maximum clean writing canvas during flow; only core actions visible at top, secondary tools tucked into a slim icon rail or keyboard shortcuts (`Ctrl+K`, `Ctrl+P`, `Ctrl+F`, `Ctrl+G`, `Alt+S`, `Alt+X`, `Alt+F`).
- **Hebrew-first RTL** interface (`dir="rtl"`) with per-pane BiDi controls (`Auto` / `RTL` / `LTR`).
- **ADHD-friendly ergonomics:** opt-in paragraph focus dimming (`Ctrl+J`), typewriter scroll centering, procedural Web Audio keystroke profiles (with separate typing/ambient volume controls and pink/brown/rain/alpha focus soundscapes), and sprint word goals.

## Constraints & Preserved Truth
- Zero npm/bundler/framework build step; must run directly from static files via `run.bat` / `run.ps1` / `server.py`.
- All 7 theme hooks (`cyber`/default, `tokyo`, `warm`, `oled`, `ivory`, `nordic`, `sanctuary`), IndexedDB state keys, File System Access API handlers, and existing keyboard shortcuts/DOM IDs must remain functional.
- All user-facing UI text in clean natural Hebrew; code/comments/identifiers in English.
