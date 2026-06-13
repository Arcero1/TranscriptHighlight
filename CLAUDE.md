# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run build   # tsc — compiles src/ → dist/
```

There are no tests or lint scripts. To load/reload the extension after building, go to `chrome://extensions`, enable Developer mode, and use "Load unpacked" pointing at the project root (or click the refresh icon on the already-loaded extension).

## Architecture

This is a **Chrome Extension (Manifest V3)** that extracts YouTube video transcripts into a Side Panel with copyable markdown links.

Three compiled scripts, all TypeScript → `dist/`:

| Source | Role |
|---|---|
| `src/background.ts` | Service worker. Enables the side panel only on `youtube.com` tabs; passes `tabId` as a URL query param to the panel path so the panel knows which tab to listen to. |
| `src/index.ts` | Content script injected into every YouTube page. Walks the DOM looking for custom elements whose tag names contain `"transcript"`, extracts `[timestamp, text]` pairs, and forwards them to the side panel via `chrome.runtime.sendMessage`. Uses a `MutationObserver` (300 ms debounce) to catch lazy-loaded transcripts. Deduplicates sends by comparing serialised JSON. |
| `src/sidepanel.ts` | Loaded by `src/sidepanel.html`. Reads `tabId` from its own URL params and filters incoming messages to only that tab. Renders segments, enables the "Copy Markdown" button, and on click copies `[timestamp](url) text\n…` to the clipboard. |

`src/sidepanel.html` is **not** compiled — it is served directly from `src/` (see `manifest.json` `side_panel.default_path`) and references the compiled `dist/sidepanel.js`.

### Message protocol

- Content script → extension: `{ type: "TRANSCRIPT_DATA", data: TranscriptSegment[] }` or `{ type: "TRANSCRIPT_ERROR", message: string }`
- Side panel → content script: `{ type: "GET_TRANSCRIPT" }` (chrome.tabs.sendMessage on load)

### Key constraints

- The extension has no bundler — each `src/*.ts` file is compiled independently to a flat `dist/*.js` file. Do not use `import`/`export` between source files; all shared types must be inlined or duplicated.
- Content script checks `chrome.runtime.id` before each API call; if the extension is reloaded mid-session, it disconnects the observer to avoid "Extension context invalidated" crashes.
