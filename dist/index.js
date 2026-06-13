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
function isContextValid() {
    return !!chrome.runtime && !!chrome.runtime.id;
}
let lastDataJson = "";
function extractTranscript() {
    if (!isContextValid())
        return;
    const urlParams = new URLSearchParams(window.location.search);
    const videoId = urlParams.get('v');
    let data = [];
    if (videoId) {
        // Broadened selector to be more resilient
        let segmentsContainer = document.querySelectorAll("ytd-transcript-segment-renderer");
        for (let segment of segmentsContainer) {
            let timestamp = segment.querySelector(".segment-timestamp")?.textContent?.trim();
            let text = segment.querySelector(".segment-text")?.textContent?.trim();
            if (timestamp && text) {
                const seconds = timestampToSeconds(timestamp);
                const url = `https://youtube.com/watch?v=${videoId}&t=${seconds}s`;
                data.push({ timestamp, text, url });
            }
        }
    }
    // Only send if data has actually changed
    const currentDataJson = JSON.stringify(data);
    if (currentDataJson === lastDataJson)
        return;
    lastDataJson = currentDataJson;
    try {
        chrome.runtime.sendMessage({ type: "TRANSCRIPT_DATA", data });
    }
    catch (e) {
        if (e instanceof Error && e.message.includes("Extension context invalidated")) {
            console.log("Extension context invalidated, stopping observer.");
            observer.disconnect();
        }
    }
}
// Listen for requests from the side panel
chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "GET_TRANSCRIPT") {
        extractTranscript();
    }
});
// Run initially and then observe for changes or wait for transcript to load
extractTranscript();
// Simple observer with debounce to detect when transcript might have loaded or changed
let debounceTimeout = null;
const observer = new MutationObserver(() => {
    if (isContextValid()) {
        if (debounceTimeout)
            clearTimeout(debounceTimeout);
        debounceTimeout = window.setTimeout(() => {
            extractTranscript();
        }, 300);
    }
    else {
        observer.disconnect();
    }
});
observer.observe(document.body, { childList: true, subtree: true });
