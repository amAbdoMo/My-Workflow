"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.noteMarker = void 0;
exports.notePlainText = notePlainText;
exports.noteMarker = /^(#{1,3} |[-*] \[[ xX]\] |[-*] |\d+\. )/;
// Keep search results, accessible labels and reminder messages free of editor markup.
function notePlainText(text) {
    return text.split(/\r?\n/).map(line => {
        const parts = line.replace(exports.noteMarker, "").split("**");
        if (parts.length % 2 === 0)
            parts[parts.length - 1] = "**" + parts[parts.length - 1];
        return parts.join("");
    }).join(" ").trim();
}
