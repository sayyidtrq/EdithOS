// Chat titles: the AI sums up the first prompt, like Claude does. server.js asks; this is the text around it.
"use strict";

const TITLE_ASK = "Write a title of 3 to 6 words for a chat that starts with the message below. Same language as the message. Reply with the title only: no quotes, no period. Do not answer the message.\n\nMessage:\n";

// The first real line of what the AI said, without quotes, Markdown marks or a closing period.
function cleanTitle(text) {
  const line = String(text || "").split("\n").map((l) => l.trim()).find(Boolean) || "";
  return line.replace(/^(#+\s*|title\s*:\s*|judul\s*:\s*)/i, "").replace(/^["'*_“‘`]+|["'*_”’`.]+$/g, "").trim().slice(0, 60);
}

module.exports = { TITLE_ASK, cleanTitle };
