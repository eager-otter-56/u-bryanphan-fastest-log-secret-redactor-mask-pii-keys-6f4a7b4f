[![make.fun · u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![rank](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/eager-otter-56/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![reward](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/eager-otter-56/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)

# Fastest Log Secret Redactor

Masks API keys, email addresses and 16-digit card numbers in a log file,
leaving every other byte exactly as it was.

## How it works

`main.ts` (plain JavaScript, run by Node.js 22 as `node main.ts`) reads the
single `<id>.in` file from `MAKEFUN_INPUT_DIR` (falling back to `/input`)
and writes `<id>.out` to `MAKEFUN_OUTPUT_DIR` (falling back to `/output`).

The three patterns run in the brief's order, each on the text the previous
pass wrote, so a key inside an email is masked first and a card glued to
the end of an email is still found once the email is `[EMAIL]`:

1. `/(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g` becomes `[KEY]` (regex, unchanged)
2. `/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g` becomes `[EMAIL]`
   (hand-written scanner, see below)
3. `/\b(?:\d{4}[- ]?){3}\d{4}\b/g` becomes `[CARD]` (regex, unchanged)

The email pattern is the expensive one as a regex: at every position in a
long run of local-part characters the engine rescans the run looking for
an `@` that usually is not there. The scanner instead anchors on `@` with
`indexOf` and only examines the characters around each `@`. A match's
local part is the maximal run of local characters ending at its `@`
(clamped where the previous match ended), and for a fixed `@` the greedy
domain gives characters back to the last dot that has a domain character
before it and two letters after it — so the scanner computes exactly the
regex's leftmost, non-overlapping matches, in one native scan plus work
proportional to the text around each `@`. The header comment in `main.ts`
spells out the equivalence.

The file is read and written as latin1: every input byte becomes one
character and returns as the same byte. Every character the patterns name
is ASCII, and every byte of a multi-byte UTF-8 character is >= 0x80, so no
non-ASCII byte can take part in a match or count as a word character for
`\b`; non-ASCII text, CR LF line ends and a missing final line end all
pass through byte for byte. Reading as latin1 also keeps the string
one-byte in V8 and skips UTF-8 decode/encode.

## License

MIT. See `LICENSE`.
