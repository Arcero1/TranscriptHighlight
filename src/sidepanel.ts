interface TranscriptSegment {
    timestamp: string;
    text: string;
    url: string;
    seconds: number;
}

let currentTranscriptData: TranscriptSegment[] = [];

const urlParams = new URLSearchParams(window.location.search);
const targetTabId = parseInt(urlParams.get('tabId') || '0');

if (targetTabId) {
    chrome.tabs.sendMessage(targetTabId, { type: "GET_TRANSCRIPT" }).catch(err => {
        console.log("Could not send GET_TRANSCRIPT to tab:", targetTabId, err);
    });
}

chrome.runtime.onMessage.addListener((message, sender) => {
    if (targetTabId && sender.tab?.id !== targetTabId) return;

    const container = document.getElementById("transcript-container");
    const copyButton = document.getElementById("copy-button") as HTMLButtonElement;

    if (message.type === "TRANSCRIPT_ERROR") {
        if (container) {
            container.innerHTML = `<div class="error-tooltip">${message.message}</div>`;
            currentTranscriptData = [];
            if (copyButton) copyButton.disabled = true;
        }
        return;
    }

    if (message.type === "TRANSCRIPT_DATA") {
        if (!container) return;

        if (message.data.length === 0) {
            container.innerHTML = `<div class="error-tooltip">Open transcript to start. Please open the transcript on YouTube first.</div>`;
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

            const timeBtn = document.createElement("button");
            timeBtn.className = "timestamp";
            timeBtn.textContent = `[${segment.timestamp}]`;
            timeBtn.title = "Click to seek video";
            timeBtn.addEventListener("click", () => {
                if (targetTabId) {
                    chrome.tabs.sendMessage(targetTabId, { type: "SEEK_VIDEO", seconds: segment.seconds });
                }
            });

            const textSpan = document.createElement("span");
            textSpan.textContent = segment.text;

            div.appendChild(timeBtn);
            div.appendChild(textSpan);
            container.appendChild(div);
        });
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
