// Verification for main.ts: runs it as a program (MAKEFUN_INPUT_DIR /
// MAKEFUN_OUTPUT_DIR) on edge cases, fuzzed inputs and a large synthetic
// log, comparing output bytes against the brief's three replace calls.
// Not part of the entry; main.ts never imports this file.
//
//   node verify.mjs

import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

// The brief's reference behaviour, on latin1 text (one char per byte).
function reference(s) {
  return s
    .replace(/(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g, '[KEY]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]')
    .replace(/\b(?:\d{4}[- ]?){3}\d{4}\b/g, '[CARD]');
}

let failures = 0;
function check(label, inputLatin1) {
  const dir = mkdtempSync(join(tmpdir(), 'redactor-'));
  const inDir = join(dir, 'in'), outDir = join(dir, 'out');
  mkdirSync(inDir); mkdirSync(outDir);
  writeFileSync(join(inDir, 'case.in'), inputLatin1, 'latin1');
  const t0 = performance.now();
  execFileSync(process.execPath, [join(here, 'main.ts')], {
    env: { ...process.env, MAKEFUN_INPUT_DIR: inDir, MAKEFUN_OUTPUT_DIR: outDir },
  });
  const ms = performance.now() - t0;
  const got = readFileSync(join(outDir, 'case.out'));
  const want = Buffer.from(reference(inputLatin1), 'latin1');
  const ok = got.equals(want);
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label} (${inputLatin1.length} B, ${ms.toFixed(0)} ms wall incl. Node start)`);
  if (!ok) {
    console.log('  in  ', JSON.stringify(inputLatin1.slice(0, 200)));
    console.log('  got ', JSON.stringify(got.toString('latin1').slice(0, 200)));
    console.log('  want', JSON.stringify(want.toString('latin1').slice(0, 200)));
  }
}

// Edge cases named in the brief's readings.
const edges = [
  'user=alice@example.com token=sk_live_abcdefghijkl card=4532-1111-2222-3333 ok=200',
  'disk_usage_bytes_total=91 task_queue_depth_max=3 ask_timeout=5',
  'sk_abc pk_12345678901 mfk_short SK_UPPERCASE_IS_NOT_A_KEY pk-dash-123456789012',
  'sk_abcdefghijkl.bob@example.com john.sk_abcdefghijklmnop@corp.com',
  'alice@example.com4532111122223333 bob@mail.example.co.uk',
  'a@b.co1 x@y.com. two@@mail.com a@b@c.io first.last+tag%x@sub-1.example.museum',
  '@alice bob@localhost carol@10.0.0.1 dave%40example.com eve@host a@b.c',
  '4532111122223333 4532-1111-2222-3333 4532 1111 2222 3333 4532-1111 2222 3333',
  '1234 5678 9012 3456 7890 4532-1111-2222-3333-4444 1234 5678 9012 34567890',
  'x4532111122223333 4532111122223333ms _4532111122223333 453211112222333 45321111222233334',
  '4532.1111.2222.3333 4532--1111-2222-3333 4532  1111 2222 3333',
  'a@..com a@.com a@b-.com a@-b.com a@b..com a@b.com. a@b.couk2 a@b.co1x@y.org',
  'a@b.com.x@y.org ..@.. @. q@w.er_ty u@v.wx\xe9y',
  'j\xc3\xbcrgen@example.de \xc3\xa94532111122223333\xc3\xa9 sk_live_\xe6\x97\xa5\xe6\x9c\xac',
  'crlf token=mfk_0123456789ab\r\n\r\nlast line no end pk_0123456789ab',
  '\n\r\n\n',
  '',
  'sk_' + 'A'.repeat(200) + ' end',
  'a'.repeat(500) + '@' + 'b'.repeat(200) + '.museum ' + 'c'.repeat(500),
];
edges.forEach((s, i) => check('edge ' + i, s));

// Fuzz: token soup and character soup, batched into a few files.
let seed = 987654321;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const tokens = [
  'alice@example.com', 'sk_abcdefghijkl', 'pk_12345678901', 'mfk_0123456789ab',
  'disk_usage_bytes_total', 'a@b.co1', 'a@b.com.x@y.org', 'two@@mail.com',
  'a@b@c.io', 'bob@localhost', 'a@b.c', '@handles', 'bob@[10.0.0.1]',
  '4532-1111-2222-3333', '4532 1111 2222 3333', '4532111122223333',
  '1234 5678 9012 34567890', '4532-1111-2222-3333-4444', 'x4532111122223333',
  '_4532111122223333', '\xe94532111122223333', 'john.sk_abcdefghijklmnop@corp.com',
  'alice@example.com4532111122223333', '[KEY]', '[EMAIL]', '[CARD]',
  '\xc3\xa9', '\xf0\x9f\x98\x80', '12345678901234567', 'SK_ABCDEFGHIJKL', '%40',
];
const seps = [' ', '=', '\n', '"', ',', ';', '', '\r\n', '(', ')', '/', '?', '&'];
for (let batch = 0; batch < 6; batch++) {
  let s = '';
  for (let i = 0; i < 4000; i++) s += pick(tokens) + pick(seps);
  check('fuzz tokens ' + batch, s);
}
const soup = 'abABzZ019@.-_%+[]() =/\n\r\t\xe9\xc3\xa9\x80\xffskpmfk_';
for (let batch = 0; batch < 4; batch++) {
  let s = '';
  for (let i = 0; i < 60000; i++) s += soup[Math.floor(rnd() * soup.length)];
  check('fuzz soup ' + batch, s);
}

// Large synthetic log, ~4 MiB (the input cap), dense with values.
const line = '2026-12-20T00:00:00Z level=info user=alice@example.com token=sk_live_Ab9_-xYz0123456789 ' +
  'card=4532-1111-2222-3333 id=1234567890123456 path=/api/v1/users/98765 status=200 ms=12 ' +
  'note="disk_usage_bytes_total bob@localhost 4532.1111.2222.3333"\n';
let big = '';
while (big.length < 4 * 1024 * 1024) big += line;
check('synthetic 4 MiB dense log', big);

console.log(failures === 0 ? 'ALL OK' : failures + ' FAILURES');
process.exit(failures === 0 ? 0 : 1);
