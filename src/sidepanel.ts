chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === "TRANSCRIPT_DATA") {
        const container = document.getElementById("transcript-container");
        if (container) {
            if (message.data.length === 0) {
                container.textContent = "No transcript found. Please open the transcript on YouTube.";
                return;
            }
            container.innerHTML = "";
            message.data.forEach((segment: { timestamp: string, text: string, url: string }) => {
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
