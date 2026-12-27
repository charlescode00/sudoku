// 把 find-practice.js 的結果合併成 practice.js：每種技巧挑用得最多次的 8 題，並重新驗證一遍。
// 用法：node tools/build-practice.js 結果1.json 結果2.json ... > practice.js
const fs = require('fs'), S = require('../engine.js');
const PICK = 8, MAX = 10; // 超過 10 次的太長，不收
const files = process.argv.slice(2).map(f => JSON.parse(fs.readFileSync(f, 'utf8'))), out = {}, used = new Set();
function solutions(v, most = 2) {
  const k = S.candidates(v); let c = -1, n = 10;
  for (let i = 0; i < 81; i++) if (!v[i] && S.count(k[i]) < n) { c = i; n = S.count(k[i]); }
  if (c < 0) return 1;
  let sum = 0;
  for (const d of S.digits(k[c])) { v[c] = d; sum += solutions(v, most - sum); v[c] = 0; if (sum >= most) break; }
  return sum;
}
for (const key in S.DRILLS) {
  const all = files.flatMap(f => f[key] || []).filter(x => x.uses <= MAX).sort((a, b) => b.uses - a.uses || b.start - a.start);
  out[key] = [];
  for (const x of all) {
    if (used.has(x.p) || out[key].length === PICK) continue;
    const v = [...x.p].map(Number), sol = S.solve(v);
    if (solutions(v.slice()) !== 1) throw new Error('不是唯一解 ' + x.p);
    if (x.e.some((m, c) => m & S.bit(sol[c]))) throw new Error('刪到答案 ' + x.p);
    if (!S.drillSpots(key, v, S.candidates(v).map((m, c) => m & ~x.e[c]))) throw new Error('開頭找不到技巧 ' + x.p);
    used.add(x.p);
    out[key].push({ p: x.p, e: x.e.flatMap((m, c) => S.digits(m).map(d => String(c).padStart(2, '0') + d)).join(''), uses: x.uses, start: x.start });
  }
  out[key].sort((a, b) => b.start - a.start || b.uses - a.uses); // 一開始就看得到最多處的排前面，比較好入手
  console.error(key, S.DRILLS[key].name, out[key].map(x => `${x.uses}(${x.start})`).join(' '));
}
console.log('// 技巧練習的盤面，由 tools/ 產生，取自 Sudoku Exchange Puzzle Bank（公眾領域）。\n// p 起始盤面，e 起始時已排除的候選數（格子兩位＋數字一位），uses 解完大約用到幾次\nconst PRACTICE = {\n'
  + Object.entries(out).map(([k, l]) => ` ${k}: [\n${l.map(({ p, e, uses }) => `  { p: '${p}', uses: ${uses}, e: '${e}' },`).join('\n')}\n ],`).join('\n') + '\n};');
