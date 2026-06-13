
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

let lastDataJson = "";
let lastStatus = "";
let sidePanelActive = false;
let autoOpenAttempted = false;
let lastVideoId = "";

function resetForNewVideo() {
    const vid = new URLSearchParams(window.location.search).get('v') || "";
    if (vid !== lastVideoId) {
        lastVideoId = vid;
        autoOpenAttempted = false;
        lastDataJson = "";
        lastStatus = "";
    }
}

function tryAutoOpenTranscript(): boolean {
    if (autoOpenAttempted) return false;
    const btn = document.querySelector<HTMLButtonElement>('button[aria-label="Show transcript"]');
    if (btn) {
        autoOpenAttempted = true;
        btn.click();
        return true;
    }
    return false;
}

function extractTranscript() {
    if (!isContextValid()) return;

    resetForNewVideo();

    const urlParams = new URLSearchParams(window.location.search);
    const videoId = urlParams.get('v');

    let data: { timestamp: string, text: string, url: string, seconds: number }[] = [];

    for (const el of Array.from(document.querySelectorAll('*'))) {
        if (el.tagName.toLowerCase().includes('transcript')) {
            const children = Array.from(el.children).filter(c => c.textContent?.trim());
            if (children.length >= 2) {
                const timeChild = children.find(c => isTimeFormatted(c.textContent?.trim() || ""));
                if (timeChild) {
                    const timestamp = timeChild.textContent!.trim();
                    const textChild = children.find(c =>
                        c !== timeChild &&
                        c.textContent?.trim() &&
                        !isWordedTimestamp(c.textContent?.trim() || "")
                    );
                    if (textChild) {
                        const text = textChild.textContent!.trim();
                        const seconds = timestampToSeconds(timestamp);
                        const url = videoId ? `https://youtube.com/watch?v=${videoId}&t=${seconds}s` : "#";
                        data.push({ timestamp, text, url, seconds });
                    }
                }
            }
        }
    }

    if (data.length === 0) {
        // If the side panel is active and we haven't tried yet, auto-click "Show transcript"
        if (sidePanelActive && tryAutoOpenTranscript()) {
            // Clicked — wait for MutationObserver to fire when transcript loads
            return;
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
    } catch (e) {
        if (e instanceof Error && e.message.includes("Extension context invalidated")) {
            console.log("Extension context invalidated, stopping observer.");
            observer.disconnect();
        }
    }
}

chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "GET_TRANSCRIPT") {
        sidePanelActive = true;
        // Reset dedup so the side panel always gets a fresh send on explicit request
        lastDataJson = "";
        lastStatus = "";
        extractTranscript();
    }
    if (message.type === "SEEK_VIDEO") {
        const video = document.querySelector('video');
        if (video) video.currentTime = message.seconds;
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
