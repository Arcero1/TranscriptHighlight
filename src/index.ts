
function timestampToSeconds(timestamp: string): number {
    const parts = timestamp.split(':').reverse().map(Number);
    let seconds = 0;
    if (parts[0]) seconds += parts[0];
    if (parts[1]) seconds += parts[1] * 60;
    if (parts[2]) seconds += parts[2] * 3600;
    return seconds;
}

function isTimeFormatted(str: string): boolean {
    return /^(\d{1,2}:)?\d{1,2}:\d{2}$/.test(str);
}

function isWordedTimestamp(str: string): boolean {
    return /^(\d+\s+(hour|minute|second)s?)(,\s*\d+\s+(hour|minute|second)s?)*$/.test(str.trim());
}

function isContextValid() {
    return !!chrome.runtime && !!chrome.runtime.id;
}

const LOG = (msg: string) => console.log(`[TranscriptHL] ${msg}`);

let lastDataJson = "";
let lastStatus = "";
let sidePanelActive = false;
let autoOpenAttempted = false;
let autoOpenTimer: number | null = null;
let lastVideoId = "";

function resetForNewVideo() {
    const vid = new URLSearchParams(window.location.search).get('v') || "";
    if (vid !== lastVideoId) {
        lastVideoId = vid;
        autoOpenAttempted = false;
        lastDataJson = "";
        lastStatus = "";
        if (autoOpenTimer !== null) { clearTimeout(autoOpenTimer); autoOpenTimer = null; }
        LOG(`New video detected: ${vid}`);
    }
}

// Try to click "Show transcript" button, retrying up to maxRetries times
function scheduleAutoOpen(retries: number = 0): void {
    if (autoOpenAttempted || !isContextValid()) return;

    const btn =
        document.querySelector<HTMLButtonElement>('button[aria-label="Show transcript"]') ||
        document.querySelector<HTMLButtonElement>('ytd-video-description-transcript-section-renderer button');

    if (btn) {
        LOG(`Auto-clicking transcript button (attempt ${retries + 1})`);
        autoOpenAttempted = true;
        btn.click();
        return;
    }

    if (retries < 10) {
        LOG(`Transcript button not found, retrying (${retries + 1}/10)…`);
        autoOpenTimer = window.setTimeout(() => scheduleAutoOpen(retries + 1), 400);
    } else {
        LOG("Transcript button never found — sending error");
        try {
            chrome.runtime.sendMessage({
                type: "TRANSCRIPT_ERROR",
                message: "No transcript found. Try opening the transcript manually on YouTube."
            });
            lastStatus = "ERROR";
        } catch (e) { /* context invalidated */ }
    }
}

function extractTranscript() {
    if (!isContextValid()) return;

    resetForNewVideo();

    const urlParams = new URLSearchParams(window.location.search);
    const videoId = urlParams.get('v');

    let data: { timestamp: string, text: string, url: string, seconds: number }[] = [];

    // Old YouTube UI
    for (const el of Array.from(document.querySelectorAll('ytd-transcript-segment-renderer'))) {
        const timestampEl = el.querySelector('.segment-timestamp');
        const textEl = el.querySelector('.segment-text');
        if (!timestampEl || !textEl) continue;
        const timestamp = timestampEl.textContent?.trim() || "";
        const text = textEl.textContent?.trim() || "";
        if (!isTimeFormatted(timestamp) || !text) continue;
        const seconds = timestampToSeconds(timestamp);
        const url = videoId ? `https://youtube.com/watch?v=${videoId}&t=${seconds}s` : "#";
        data.push({ timestamp, text, url, seconds });
    }

    // New YouTube UI (transcript-segment-view-model)
    for (const el of Array.from(document.querySelectorAll('transcript-segment-view-model'))) {
        const timestampEl = el.querySelector('.ytwTranscriptSegmentViewModelTimestamp');
        const textEl = el.querySelector('.ytAttributedStringHost');
        if (!timestampEl || !textEl) continue;
        const timestamp = timestampEl.textContent?.trim() || "";
        const text = textEl.textContent?.trim() || "";
        if (!isTimeFormatted(timestamp) || !text) continue;
        const seconds = timestampToSeconds(timestamp);
        const url = videoId ? `https://youtube.com/watch?v=${videoId}&t=${seconds}s` : "#";
        data.push({ timestamp, text, url, seconds });
    }

    LOG(`extractTranscript: ${data.length} segments found`);

    if (data.length === 0) {
        if (sidePanelActive && !autoOpenAttempted) {
            scheduleAutoOpen();
            return; // suppress error while the retry loop runs
        }
        if (lastStatus !== "ERROR") {
            try {
                chrome.runtime.sendMessage({
                    type: "TRANSCRIPT_ERROR",
                    message: "No transcript found. Try opening the transcript manually on YouTube."
                });
                lastStatus = "ERROR";
                lastDataJson = "";
            } catch (e) {
                if (e instanceof Error && e.message.includes("Extension context invalidated")) {
                    observer.disconnect();
                }
            }
        }
        return;
    }

    const currentDataJson = JSON.stringify(data);
    if (currentDataJson === lastDataJson && lastStatus === "SUCCESS") return;

    lastDataJson = currentDataJson;
    lastStatus = "SUCCESS";

    try {
        chrome.runtime.sendMessage({ type: "TRANSCRIPT_DATA", data });
        LOG("Sent TRANSCRIPT_DATA");
    } catch (e) {
        if (e instanceof Error && e.message.includes("Extension context invalidated")) {
            LOG("Context invalidated — stopping observer");
            observer.disconnect();
        }
    }
}

chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "GET_TRANSCRIPT") {
        LOG("Received GET_TRANSCRIPT");
        sidePanelActive = true;
        lastDataJson = "";
        lastStatus = "";
        extractTranscript();
    }
    if (message.type === "SEEK_VIDEO") {
        const video = document.querySelector('video');
        if (video) {
            video.currentTime = message.seconds;
            LOG(`Seeked to ${message.seconds}s`);
        }
    }
});

extractTranscript();

let debounceTimeout: number | null = null;
const observer = new MutationObserver(() => {
    if (isContextValid()) {
        if (debounceTimeout) clearTimeout(debounceTimeout);
        debounceTimeout = window.setTimeout(() => {
            extractTranscript();
        }, 300);
    } else {
        observer.disconnect();
    }
});

observer.observe(document.body, { childList: true, subtree: true });
