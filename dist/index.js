"use strict";
function timestampToSeconds(timestamp) {
    const parts = timestamp.split(':').reverse().map(Number);
    let seconds = 0;
    if (parts[0])
        seconds += parts[0];
    if (parts[1])
        seconds += parts[1] * 60;
    if (parts[2])
        seconds += parts[2] * 3600;
    return seconds;
}
function extractTranscript() {
    const urlParams = new URLSearchParams(window.location.search);
    const videoId = urlParams.get('v');
    if (!videoId)
        return;
    let segmentsContainer = document.querySelectorAll("#segments-container > ytd-transcript-segment-renderer");
    if (segmentsContainer.length === 0) {
        return;
    }
    let data = [];
    for (let segment of segmentsContainer) {
        let timestamp = segment.querySelector(".segment-timestamp")?.textContent?.trim();
        let text = segment.querySelector(".segment-text")?.textContent?.trim();
        if (timestamp && text) {
            const seconds = timestampToSeconds(timestamp);
            const url = `https://youtube.com/watch?v=${videoId}&t=${seconds}s`;
            data.push({ timestamp, text, url });
        }
    }
    chrome.runtime.sendMessage({ type: "TRANSCRIPT_DATA", data });
}
// Run initially and then observe for changes or wait for transcript to load
extractTranscript();
// Simple observer to detect when transcript might have loaded or changed
const observer = new MutationObserver(() => {
    extractTranscript();
});
observer.observe(document.body, { childList: true, subtree: true });
