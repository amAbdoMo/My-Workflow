export const noteMarker = /^(#{1,3} |[-*] \[[ xX]\] |[-*] |\d+\. )/;

// Keep search results, accessible labels and reminder messages free of editor markup.
export function notePlainText(text: string) {
  return text.split(/\r?\n/).map(line => {
    const parts = line.replace(noteMarker, "").split("**");
    if (parts.length % 2 === 0) parts[parts.length - 1] = "**" + parts[parts.length - 1];
    return parts.join("");
  }).join(" ").trim();
}
