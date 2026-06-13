interface TranscriptSegment {
    timestamp: string;
    text: string;
    url: string;
    seconds: number;
}

let currentTranscriptData: TranscriptSegment[] = [];
let currentNotes: Record<string, string> = {};
let currentHighlights: Record<string, string> = {};
let currentVideoId = "";
let copyMode: 'all' | 'commented' = 'all';

const urlParams = new URLSearchParams(window.location.search);
const targetTabId = parseInt(urlParams.get('tabId') || '0');

function extractVideoId(segments: TranscriptSegment[]): string {
    try {
        return new URL(segments[0]?.url || "").searchParams.get('v') || "";
    } catch {
        return "";
    }
}

function escapeHtml(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function loadNotes(videoId: string): Promise<void> {
    if (!videoId) { currentNotes = {}; return; }
    const result = await chrome.storage.session.get("tn_" + videoId);
    currentNotes = (result["tn_" + videoId] as Record<string, string>) || {};
}

async function loadHighlights(videoId: string): Promise<void> {
    if (!videoId) { currentHighlights = {}; return; }
    const result = await chrome.storage.session.get("th_" + videoId);
    currentHighlights = (result["th_" + videoId] as Record<string, string>) || {};
}

async function saveNote(seconds: number, text: string): Promise<void> {
    if (!currentVideoId) return;
    const key = String(seconds);
    if (text) { currentNotes[key] = text; } else { delete currentNotes[key]; }
    await chrome.storage.session.set({ ["tn_" + currentVideoId]: currentNotes });
}

async function saveHighlight(seconds: number, text: string): Promise<void> {
    if (!currentVideoId) return;
    const key = String(seconds);
    if (text) { currentHighlights[key] = text; } else { delete currentHighlights[key]; }
    await chrome.storage.session.set({ ["th_" + currentVideoId]: currentHighlights });
}

async function clearAll(): Promise<void> {
    currentNotes = {};
    currentHighlights = {};
    if (currentVideoId) {
        await chrome.storage.session.remove(["tn_" + currentVideoId, "th_" + currentVideoId]);
    }
}

function renderTextSpan(span: HTMLElement, fullText: string, highlight: string, seconds: number): void {
    if (!highlight) {
        span.textContent = fullText;
        return;
    }
    const idx = fullText.indexOf(highlight);
    if (idx === -1) { span.textContent = fullText; return; }
    span.innerHTML =
        escapeHtml(fullText.slice(0, idx)) +
        `<mark class="inline-highlight" title="Click to remove highlight">${escapeHtml(highlight)}</mark>` +
        escapeHtml(fullText.slice(idx + highlight.length));
    span.querySelector('.inline-highlight')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        await saveHighlight(seconds, '');
        span.textContent = fullText;
    });
}

function attachNoteDisplay(wrapper: HTMLElement, text: string): void {
    const d = document.createElement("div");
    d.className = "note-display";
    d.textContent = text;
    wrapper.appendChild(d);
}

function renderSegments(container: HTMLElement): void {
    container.innerHTML = "";
    currentTranscriptData.forEach((segment) => {
        const div = document.createElement("div");
        div.className = "segment";

        const timeBtn = document.createElement("button");
        timeBtn.className = "timestamp";
        timeBtn.textContent = `[${segment.timestamp}]`;
        timeBtn.title = "Seek to this point in the video";
        timeBtn.addEventListener("click", () => {
            if (targetTabId) {
                chrome.tabs.sendMessage(targetTabId, { type: "SEEK_VIDEO", seconds: segment.seconds });
            }
        });

        const textSpan = document.createElement("span");
        textSpan.className = "segment-text";
        textSpan.title = "Select text to highlight · Hover to add a note";

        const noteWrapper = document.createElement("div");
        noteWrapper.className = "note-wrapper";

        const noteKey = String(segment.seconds);
        renderTextSpan(textSpan, segment.text, currentHighlights[noteKey] || "", segment.seconds);
        if (currentNotes[noteKey]) {
            attachNoteDisplay(noteWrapper, currentNotes[noteKey]);
        }

        // Highlight via text selection
        textSpan.addEventListener("mouseup", () => {
            const sel = window.getSelection();
            if (!sel || sel.isCollapsed) return;
            const selectedText = sel.toString().trim();
            if (!selectedText) return;
            const range = sel.getRangeAt(0);
            if (!textSpan.contains(range.commonAncestorContainer)) return;
            sel.removeAllRanges();
            saveHighlight(segment.seconds, selectedText).then(() => {
                renderTextSpan(textSpan, segment.text, selectedText, segment.seconds);
            });
        });

        // Note input appears on hover
        div.addEventListener("mouseenter", () => {
            if (noteWrapper.querySelector("textarea")) return;
            noteWrapper.querySelector(".note-display")?.remove();

            const textarea = document.createElement("textarea");
            textarea.className = "note-input";
            textarea.placeholder = "Add a note… (Enter to save, Shift+Enter for newline)";
            textarea.value = currentNotes[noteKey] || "";
            noteWrapper.appendChild(textarea);

            let saved = false;
            const save = async () => {
                if (saved) return;
                saved = true;
                const text = textarea.value.trim();
                await saveNote(segment.seconds, text);
                textarea.remove();
                if (text) attachNoteDisplay(noteWrapper, text);
            };

            textarea.addEventListener("blur", save);
            textarea.addEventListener("keydown", (e) => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); save(); }
                if (e.key === "Escape") { textarea.value = currentNotes[noteKey] || ""; save(); }
            });
        });

        div.addEventListener("mouseleave", () => {
            const ta = noteWrapper.querySelector<HTMLTextAreaElement>("textarea");
            if (ta && document.activeElement !== ta) {
                ta.remove();
                if (currentNotes[noteKey]) attachNoteDisplay(noteWrapper, currentNotes[noteKey]);
            }
        });

        div.appendChild(timeBtn);
        div.appendChild(textSpan);
        div.appendChild(noteWrapper);
        container.appendChild(div);
    });
}

function buildCopyText(mode: 'all' | 'commented'): string {
    const lines: string[] = [];
    for (const seg of currentTranscriptData) {
        const key = String(seg.seconds);
        const note = currentNotes[key];
        const highlight = currentHighlights[key];
        if (mode === 'commented' && !note && !highlight) continue;
        lines.push(`[${seg.timestamp}](${seg.url}) ${seg.text}`);
        if (highlight) lines.push(`> ${highlight}`);
        if (note) {
            lines.push('');
            lines.push(`    ${note}`);
            lines.push('');
        }
    }
    return lines.join("\n");
}

if (targetTabId) {
    chrome.tabs.sendMessage(targetTabId, { type: "GET_TRANSCRIPT" }).catch(() => {});
}

const copyBtn = document.getElementById("copy-button") as HTMLButtonElement;
const copyToggle = document.getElementById("copy-toggle") as HTMLButtonElement;
const copyMenu = document.getElementById("copy-menu") as HTMLElement;

function setCopyEnabled(enabled: boolean): void {
    copyBtn.disabled = !enabled;
    copyToggle.disabled = !enabled;
}

function updateCopyButtonLabel(): void {
    copyBtn.textContent = copyMode === 'all' ? 'Copy All' : 'Commented Only';
}

function executeCopy(): void {
    if (!currentTranscriptData.length) return;
    const text = buildCopyText(copyMode);
    navigator.clipboard.writeText(text).then(() => {
        const orig = copyBtn.textContent!;
        copyBtn.textContent = "Copied!";
        setCopyEnabled(false);
        setTimeout(() => { copyBtn.textContent = orig; setCopyEnabled(true); }, 2000);
    }).catch(err => console.error("Copy failed:", err));
}

copyBtn?.addEventListener("click", () => { copyMenu.hidden = true; executeCopy(); });

copyToggle?.addEventListener("click", (e) => {
    e.stopPropagation();
    copyMenu.hidden = !copyMenu.hidden;
});

document.addEventListener("click", () => { if (copyMenu) copyMenu.hidden = true; });

copyMenu?.querySelectorAll(".copy-option").forEach((btn) => {
    btn.addEventListener("click", (e) => {
        e.stopPropagation();
        copyMode = (btn as HTMLButtonElement).dataset.mode as 'all' | 'commented';
        updateCopyButtonLabel();
        copyMenu.hidden = true;
        executeCopy();
    });
});

chrome.runtime.onMessage.addListener((message, sender) => {
    if (targetTabId && sender.tab?.id !== targetTabId) return;

    const container = document.getElementById("transcript-container")!;

    if (message.type === "TRANSCRIPT_ERROR") {
        container.innerHTML = `<div class="error-tooltip">${message.message}</div>`;
        currentTranscriptData = [];
        setCopyEnabled(false);
        return;
    }

    if (message.type === "TRANSCRIPT_DATA") {
        if (!message.data.length) {
            container.innerHTML = `<div class="error-tooltip">No transcript found.</div>`;
            currentTranscriptData = [];
            setCopyEnabled(false);
            return;
        }
        currentTranscriptData = message.data;
        currentVideoId = extractVideoId(currentTranscriptData);
        setCopyEnabled(true);
        Promise.all([loadNotes(currentVideoId), loadHighlights(currentVideoId)])
            .then(() => renderSegments(container));
    }
});

document.getElementById("clear-notes-button")?.addEventListener("click", async () => {
    await clearAll();
    const container = document.getElementById("transcript-container")!;
    if (currentTranscriptData.length) renderSegments(container);
});
