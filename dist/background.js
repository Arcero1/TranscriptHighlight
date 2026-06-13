"use strict";
chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) => console.error(error));
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
    if (!tab.url)
        return;
    const url = new URL(tab.url);
    // Enables the side panel on youtube.com
    if (url.origin.includes("youtube.com")) {
        await chrome.sidePanel.setOptions({
            tabId,
            path: `src/sidepanel.html?tabId=${tabId}`,
            enabled: true
        });
    }
    else {
        // Disables the side panel on all other sites
        await chrome.sidePanel.setOptions({
            tabId,
            enabled: false
        });
    }
});
//# sourceMappingURL=background.js.map