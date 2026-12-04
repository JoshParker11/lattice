// Telugu text tools shared by the ingest pipeline (tools/ingest) and the game, so that a word is
// matched the same way in both: normalize -> tokenize -> romanize (tutor style) -> stem.
//
// Tutor style: long vowels doubled (aa, ee, oo), e/o not marked for length, no diacritics,
// retroflex and dental consonants written alike (t, d, n, l), sh for both sibilants.

const BASE = 0x0c00;
// Stray letters from other Indic scripts (common in auto-captions) map onto Telugu by offset.
const FOREIGN = [0x0900, 0x0980, 0x0a00, 0x0a80, 0x0b00, 0x0b80, 0x0c80, 0x0d00];

export function normalize(text) {
  let out = '';
  for (const ch of text.normalize('NFC')) {
    const c = ch.codePointAt(0);
    const blk = FOREIGN.find((b) => c >= b && c < b + 0x80);
    if (blk != null) {
      const off = c - blk;
      // Keep only offsets that exist in Telugu: signs, vowels, consonants and digits.
      out += off >= 0x01 && off <= 0x6f && off !== 0x64 && off !== 0x65 ? String.fromCodePoint(BASE + off) : ' ';
    } else if (c === 0x200b || c === 0x200c || c === 0x200d || c === 0xfeff) continue;
    else out += ch;
  }
  return out;
}

const isTe = (c) => c >= 0x0c00 && c <= 0x0c7f;
const isSign = (c) => (c >= 0x0c3e && c <= 0x0c4d) || (c >= 0x0c01 && c <= 0x0c03) || c === 0x0c55 || c === 0x0c56 || c === 0x0c62 || c === 0x0c63;
export const isTeluguWord = (w) => [...w].some((ch) => isTe(ch.codePointAt(0)) && !(ch.codePointAt(0) >= 0x0c66 && ch.codePointAt(0) <= 0x0c6f));

// Aksharas (orthographic syllables): split points used when un-gluing caption joins.
export function aksharas(w) {
  const out = [];
  let cur = '';
  const cps = [...w];
  for (let i = 0; i < cps.length; i++) {
    const c = cps[i].codePointAt(0);
    const prevVirama = cur && cur.codePointAt(cur.length - 1) === 0x0c4d;
    if (cur && !isSign(c) && !prevVirama) { out.push(cur); cur = ''; }
    cur += cps[i];
  }
  if (cur) out.push(cur);
  return out;
}

// Tokens: Telugu words and numbers. Punctuation is dropped; numbers keep commas.
export function tokenize(text) {
  const out = [];
  const re = /[\u0c00-\u0c7f]+|\d[\d,]*(?:\.\d+)?|[A-Za-z][A-Za-z'’]*/g;
  let m;
  while ((m = re.exec(text))) {
    const t = m[0].replace(/,$/, '');
    out.push({ t, num: /^\d/.test(t), latin: /^[A-Za-z]/.test(t) });
  }
  return out;
}

const V = { 0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ee', 0x09: 'u', 0x0a: 'oo', 0x0b: 'ru', 0x0c: 'lu', 0x60: 'roo', 0x0e: 'e', 0x0f: 'e', 0x10: 'ai', 0x12: 'o', 0x13: 'o', 0x14: 'au' };
const M = { 0x3e: 'aa', 0x3f: 'i', 0x40: 'ee', 0x41: 'u', 0x42: 'oo', 0x43: 'ru', 0x44: 'roo', 0x46: 'e', 0x47: 'e', 0x48: 'ai', 0x4a: 'o', 0x4b: 'o', 0x4c: 'au' };
const C = {
  0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'n', 0x1a: 'ch', 0x1b: 'chh', 0x1c: 'j', 0x1d: 'jh', 0x1e: 'n',
  0x1f: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n', 0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh', 0x28: 'n',
  0x2a: 'p', 0x2b: 'ph', 0x2c: 'b', 0x2d: 'bh', 0x2e: 'm', 0x2f: 'y', 0x30: 'r', 0x31: 'r', 0x32: 'l', 0x33: 'l', 0x34: 'l',
  0x35: 'v', 0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h',
};
const LABIAL = new Set([0x2a, 0x2b, 0x2c, 0x2d, 0x2e]);
const M_BEFORE = new Set([0x2f, 0x30, 0x32, 0x33, 0x35, 0x36, 0x37, 0x38, 0x39]);

// Romanize one word (or a whole line) in the tutor's spelling.
export function romanize(text) {
  let out = '';
  const cps = [...text].map((ch) => ch.codePointAt(0));
  for (let i = 0; i < cps.length; i++) {
    const c = cps[i];
    if (!isTe(c)) { out += String.fromCodePoint(c); continue; }
    const o = c - BASE, next = cps[i + 1], no = next != null && isTe(next) ? next - BASE : null;
    if (V[o]) out += V[o];
    else if (C[o]) {
      out += C[o];
      if (no === 0x4d) i++;              // virama: no inherent vowel
      else if (no != null && M[no]) { out += M[no]; i++; }
      else if (no === 0x55 || no === 0x56) { out += 'a'; i++; }
      else out += 'a';
    } else if (o === 0x02) {             // anusvara
      out += no == null || !C[no] ? 'm' : LABIAL.has(no) || M_BEFORE.has(no) ? 'm' : 'n';
    } else if (o === 0x01) out += 'n';
    else if (o === 0x03) out += 'h';
    else if (o >= 0x66 && o <= 0x6f) out += String(o - 0x66);
  }
  return out;
}

// A light stemmer over romanized words: strips one case/postposition ending and repairs the
// common oblique stems (deshaaniki -> desham, raajula -> raajulu). Not a lemmatizer: it only has
// to map inflected forms of a word onto the same key, in the game and in the pipeline alike.
const SUFFIXES = ['lalonundi', 'lonundi', 'nundi', 'varaku', 'daakaa', 'meeda', 'tonu', 'loki', 'loni', 'lone', 'lonu', 'lalo', 'laku', 'lanu', 'lani', 'lato', 'kante', 'kosam', 'pai', 'lo', 'ki', 'ku', 'ni', 'nu', 'to', 'gaa', 'laa', 'ne'];
export function stem(ro) {
  let w = ro.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length < 5) return w;
  let cut = '';
  for (const s of SUFFIXES) {
    if (!w.endsWith(s) || w.length - s.length < 4) continue;
    if (s === 'gaa' && w.endsWith('ggaa')) continue;   // sariggaa, not sarig + gaa
    w = w.slice(0, -s.length); cut = s; break;
  }
  // An anusvara before the ending was written n: balaheenangaa -> balaheenam.
  if (cut && /^(g|t|k|ch|d)/.test(cut)) w = w.replace(/([aeiou])n$/, '$1m');
  if (/^la(lo|ku|nu|ni|to|lonundi)$/.test(cut)) w += 'lu';   // plural obliques: kavulanu -> kavulu
  if (w.length >= 7) w = w.replace(/aann?i$/, 'am');
  w = w.replace(/aan$/, 'am').replace(/aaniki$/, 'am').replace(/apu$/, 'am').replace(/ula$/, 'ulu').replace(/ul$/, 'ulu').replace(/aala$/, 'aalu');
  if (/inn?$/.test(w) && w.length > 4) w = w.replace(/inn?$/, 'i');
  return w;
}

// The key a known word in the game is matched under (its romanized form, stemmed).
export const wordKey = (ro) => stem(String(ro).split(/[\s/]/)[0]);

export function capitalize(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
