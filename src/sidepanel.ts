interface TranscriptSegment {
    timestamp: string;
    text: string;
    url: string;
}

let currentTranscriptData: TranscriptSegment[] = [];

// Get tabId from URL
const urlParams = new URLSearchParams(window.location.search);
const targetTabId = parseInt(urlParams.get('tabId') || '0');

// Request initial data from the content script in the specific tab
if (targetTabId) {
    chrome.tabs.sendMessage(targetTabId, { type: "GET_TRANSCRIPT" }).catch(err => {
        // Content script might not be ready yet, that's okay, 
        // it will also send data when it loads and detects mutations
        console.log("Could not send GET_TRANSCRIPT to tab:", targetTabId, err);
    });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // Only process messages from our own tab
    if (targetTabId && sender.tab?.id !== targetTabId) {
        return;
    }

    if (message.type === "TRANSCRIPT_DATA") {
        const container = document.getElementById("transcript-container");
        const copyButton = document.getElementById("copy-button") as HTMLButtonElement;
        
        if (container) {
            if (message.data.length === 0) {
                container.textContent = "Open transcript to start";
                currentTranscriptData = [];
                if (copyButton) copyButton.disabled = true;
                return;
            }
            
            currentTranscriptData = message.data;
            if (copyButton) copyButton.disabled = false;

            container.innerHTML = "";
            message.data.forEach((segment: TranscriptSegment) => {
                const div = document.createElement("div");
                div.className = "segment";
                
                const timeLink = document.createElement("a");
                timeLink.className = "timestamp";
                timeLink.href = segment.url;
                timeLink.target = "_blank";
                timeLink.textContent = `[${segment.timestamp}]`;
                
                const textSpan = document.createElement("span");
                textSpan.textContent = segment.text;
                
                div.appendChild(timeLink);
                div.appendChild(textSpan);
                container.appendChild(div);
            });
        }
    }
});

document.getElementById("copy-button")?.addEventListener("click", () => {
    if (currentTranscriptData.length === 0) return;

    const markdown = currentTranscriptData
        .map(segment => `[${segment.timestamp}](${segment.url}) ${segment.text}`)
        .join("\n");

    navigator.clipboard.writeText(markdown).then(() => {
        const copyButton = document.getElementById("copy-button") as HTMLButtonElement;
        if (copyButton) {
            const originalText = copyButton.textContent;
            copyButton.textContent = "Copied!";
            copyButton.disabled = true;
            setTimeout(() => {
                copyButton.textContent = originalText;
                copyButton.disabled = false;
            }, 2000);
        }
    }).catch(err => {
        console.error("Failed to copy transcript: ", err);
    });
});
