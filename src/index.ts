
let transcriptHTML = document.querySelector("#segments-container > ytd-transcript-segment-renderer")?.children as HTMLCollection;

for (let segment of transcriptHTML) {
    let timestamp = segment.querySelector(".segment-timestamp")?.textContent;
    let text = segment.querySelector(".segment-text")?.textContent;

    console.log(timestamp, text);
}
