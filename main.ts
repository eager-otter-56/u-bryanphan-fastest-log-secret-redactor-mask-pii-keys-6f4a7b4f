// Fastest Log Secret Redactor: mask API keys, emails, then card numbers.
//
// The three patterns run in the brief's order, each on the text the
// previous pass wrote: keys first, then emails, then cards.
//
// Keys and cards use the brief's regular expressions unchanged. The email
// pass is a hand-written scanner anchored on '@', because the email
// pattern is the expensive one as a regex: at every position in a long
// run of local-part characters the engine rescans the run looking for an
// '@' that usually is not there. Anchoring on '@' with indexOf (a native
// scan) and only then looking at the characters around each '@' gives
// exactly the regex's matches:
//
//   /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g  ->  [EMAIL]
//
// Why it is the same set of matches, left to right, non-overlapping:
// - A match's local part is the maximal run of local characters ending
//   at its '@', cut short only by where the previous match ended (the
//   search resumes there). Any shorter local part would use the same
//   '@' and the same domain, so the leftmost match the regex finds for
//   a given '@' starts at that run's start; and a run not followed by
//   '@' can start no match at all. So trying each '@' in order, with
//   the local run clamped at the resume point, finds the same first
//   match, and resuming after it repeats the argument.
// - For a fixed '@', the domain part [A-Za-z0-9.-]+ is greedy and gives
//   characters back until a dot and two letters can end the match, so
//   it ends at the last dot in the domain run that has at least one
//   domain character before it and two letters after it, with the
//   final part extending over the whole letter run after that dot.
//   That is what the scanner computes directly.
// - If an '@' yields no match (empty local part, or no such dot), the
//   regex's next match must use a later '@', so the scanner moves on
//   to the next '@' too. Its local run cannot reach back across the
//   failed '@', which is not a local character.
//
// The file is read and written as latin1, so every input byte becomes
// one character and comes back as the same byte. That is safe because
// every character the patterns name is ASCII: bytes of a multi-byte
// UTF-8 character are all >= 0x80, none is a word character for \b,
// and none can take part in a match, so non-ASCII text, CR LF line
// ends and a missing final line end pass through byte for byte. It
// also keeps the string one-byte in V8 (a UTF-8 decode of a log
// holding emoji or CJK becomes a two-byte string, which the regex
// engine scans more slowly) and skips UTF-8 decode/encode entirely.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

// Character classes for the email scanner, ASCII only.
const LOCAL = new Uint8Array(128); // [A-Za-z0-9._%+-]
const DOMAIN = new Uint8Array(128); // [A-Za-z0-9.-]
const LETTER = new Uint8Array(128); // [A-Za-z]
for (let c = 0; c < 128; c++) {
  const letter = (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
  const digit = c >= 48 && c <= 57;
  if (letter) LETTER[c] = 1;
  if (letter || digit || c === 46 || c === 95 || c === 37 || c === 43 || c === 45) LOCAL[c] = 1;
  if (letter || digit || c === 46 || c === 45) DOMAIN[c] = 1;
}

function maskEmails(s) {
  const n = s.length;
  let pos = 0; // search resumes here (end of the last match)
  let pieces = null; // output pieces, built only if a match is found
  let copied = 0; // s[0..copied] is already in pieces
  for (;;) {
    const at = s.indexOf('@', pos);
    if (at < 0) break;
    // Local part: maximal run of local characters ending at '@',
    // clamped at the resume point.
    let start = at;
    while (start > pos) {
      const c = s.charCodeAt(start - 1);
      if (c >= 128 || !LOCAL[c]) break;
      start--;
    }
    if (start === at) { pos = at + 1; continue; }
    // Domain run after '@'.
    let runEnd = at + 1;
    while (runEnd < n) {
      const c = s.charCodeAt(runEnd);
      if (c >= 128 || !DOMAIN[c]) break;
      runEnd++;
    }
    // Last dot with a domain character before it and two letters
    // after it; the match then extends over the letter run.
    let end = -1;
    for (let p = runEnd - 1; p >= at + 2; p--) {
      if (s.charCodeAt(p) === 46) { // '.'
        const c1 = s.charCodeAt(p + 1);
        const c2 = s.charCodeAt(p + 2);
        if (c1 < 128 && LETTER[c1] && c2 < 128 && LETTER[c2]) {
          end = p + 3;
          while (end < n) {
            const c = s.charCodeAt(end);
            if (c >= 128 || !LETTER[c]) break;
            end++;
          }
          break;
        }
      }
    }
    if (end < 0) { pos = at + 1; continue; }
    if (!pieces) pieces = [];
    pieces.push(s.slice(copied, start), '[EMAIL]');
    copied = end;
    pos = end;
  }
  if (!pieces) return s;
  pieces.push(s.slice(copied));
  return pieces.join('');
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// /input holds exactly one file, <id>.in; the answer is /output/<id>.out.
let name = '';
for (const entry of readdirSync(inDir)) {
  if (entry.endsWith('.in')) { name = entry; break; }
}

const text = readFileSync(inDir + '/' + name, 'latin1');

const out = maskEmails(text.replace(/(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g, '[KEY]'))
  .replace(/\b(?:\d{4}[- ]?){3}\d{4}\b/g, '[CARD]');

const outPath = outDir + '/' + name.slice(0, -3) + '.out';
try {
  writeFileSync(outPath, out, 'latin1');
} catch (err) {
  if (err && err.code === 'ENOENT') {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(outPath, out, 'latin1');
  } else {
    throw err;
  }
}
