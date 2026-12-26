// 從題庫挑出技巧練習的盤面，不是網站執行時需要的檔案。
// 用法：node tools/find-practice.js 題庫.txt 秒數 第幾份 總份數 > 結果.json
// 條件：只用「比它簡單的技巧＋這個技巧」就能解完整題，而且要用到它好幾次。
// 盤面從第一次輪到它的那一刻開始，所以一打開就找得到。
const fs = require('fs'), S = require('../engine.js');
const [file, secs, part, parts] = process.argv.slice(2), KEEP = 60;
const lines = fs.readFileSync(file, 'utf8').split('\n').filter((l, i) => l && i % parts === +part);
const { bit, PEERS, UNITS } = S, one = m => !(m & (m - 1)), digit = m => Math.log2(m) + 1;

// 反覆填入唯一餘數與摒除，直到沒有
function singles(b) {
  const put = (c, d) => { b.v[c] = d; b.k[c] = 0; b.left--; for (const p of PEERS[c]) b.k[p] &= ~bit(d); };
  for (let moved = true; moved;) {
    moved = false;
    for (let c = 0; c < 81; c++) if (b.k[c] && one(b.k[c])) { put(c, digit(b.k[c])); moved = true; }
    for (const u of UNITS) {
      let once = 0, twice = 0;
      for (const c of u) { twice |= once & b.k[c]; once |= b.k[c]; }
      once &= ~twice;
      if (once) for (const c of u) if (b.k[c] & once) { put(c, digit(b.k[c] & once & -(b.k[c] & once))); moved = true; break; }
    }
  }
}
function strike(b, finds) {
  for (const f of finds) for (const s of f(b.v, b.k)) { s.off.forEach(([c, d]) => (b.k[c] &= ~bit(d))); return true; }
  return false;
}
const reduce = (b, finds) => { do singles(b); while (b.left && strike(b, finds)); };
const copy = b => ({ v: b.v.slice(), k: b.k.slice(), left: b.left });

const best = Object.fromEntries(Object.keys(S.DRILLS).map(k => [k, []]));
const end = Date.now() + secs * 1000;
let tried = 0;
for (const line of lines) {
  if (Date.now() > end) break;
  tried++;
  const v = [...line.split(/\s+/)[1]].map(Number), b = { v, k: S.candidates(v), left: v.filter(x => !x).length };
  let done = -1;
  for (const [key, { easier, find }] of Object.entries(S.DRILLS)) {
    if (easier.length !== done) { reduce(b, easier); done = easier.length; }
    if (!b.left) break;
    const w = copy(b);
    let uses = 0;
    while (w.left && strike(w, [find])) { uses++; reduce(w, easier); }
    if (w.left || uses < (key === 'htriple' ? 1 : 2)) continue; // 隱性三數組很少見，一次也收
    if (w.v.some((d, c) => PEERS[c].some(p => w.v[p] === d))) throw new Error('錯誤的推理 ' + key + line);
    const cand = S.candidates(b.v), l = best[key];
    l.push({ p: b.v.join(''), e: b.k.map((m, c) => cand[c] & ~m), uses, start: S.drillSpots(key, b.v, b.k) });
    if (l.length > KEEP * 2) { l.sort((x, y) => y.uses - x.uses); l.length = KEEP; }
  }
}
console.error(tried, Object.entries(best).map(([k, l]) => k + ':' + l.sort((x, y) => y.uses - x.uses).slice(0, 8).map(x => x.uses)).join(' | '));
console.log(JSON.stringify(best));
