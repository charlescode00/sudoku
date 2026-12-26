{
const $ = id => document.getElementById(id), S = Sudoku, bit = S.bit;
const LEVELS = { easy: ['簡單', '排除法就能完成'], medium: ['中等', '排除較難找，偶爾要寫筆記'], hard: ['困難', '要用筆記排除'], expert: ['專家', '進階推理鏈'] };
const KEY = 'sudoku-v1';
const opt = { dark: true, alarm: true, sound: true, clean: false, same: true };

// 遊戲狀態（純 JSON，方便存檔）：p 題目、sol 答案、v 盤面、n 筆記遮罩、e 提示已證明排除的候選數
// sel 選取的格（-1 為未選）、lit 高亮的數字（0 為無）
let G = null, sel = -1, lit = 0, noting = false, checking = false, paused = false, H = null, tone;
let run = null, fresh = new Set(), autoText = '', deck = []; // deck 目前可翻頁的提示，H 是正在看的那一頁

// ── 存檔 ──
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const state = () => ({ G, opt, sel, noting });
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state())); } catch {} };

// ── 技巧練習 ──
// 練習盤面從「正要用到這個技巧」的那一刻開始，筆記已寫好。用題目本身認出是哪一題，所以存檔代碼不必改格式
const drillOf = p => { for (const key in PRACTICE) { const i = PRACTICE[key].findIndex(x => x.p === p); if (i >= 0) return { key, i, ...PRACTICE[key][i], ...S.DRILLS[key] }; } return null; };
let drill = null; // 正在練的技巧，一般題目是 null
function startDrill(key, i) {
  load('expert', PRACTICE[key][i].p);
}
let spotted = ['', 0];
function spots() { // 現在盤面上看得到幾處，盤面沒變就不重算
  const k = S.view(G.v, G.sol, G.e, G.n), id = drill.key + k;
  if (spotted[0] !== id) spotted = [id, S.drillSpots(drill.key, G.v, k)];
  return spotted[1];
}
const cleared = () => { try { return JSON.parse(localStorage.getItem('sudoku-practice')) || []; } catch { return []; } };
function markCleared() { try { localStorage.setItem('sudoku-practice', JSON.stringify([...new Set([...cleared(), G.p])])); } catch {} }

function newGame(lv) {
  const all = PUZZLES[lv], pool = all.filter(p => p !== G?.p);
  load(lv, pool[Math.floor(Math.random() * pool.length)]);
}
function load(lv, p) {
  if (run) clearTimeout(run.timer);
  run = null; fresh.clear();
  const v = [...p].map(Number);
  G = { lv, p, sol: S.solve(v), v, n: Array(81).fill(0), e: Array(81).fill(0), t: 0, miss: 0, done: false, undo: [], redo: [] };
  drill = drillOf(p);
  if (drill) {
    for (const x of drill.e.match(/.../g) || []) G.e[+x.slice(0, 2)] |= bit(+x[2]); // 每三個字：格子兩位、數字一位
    G.n = S.candidates(v).map((m, c) => m & ~G.e[c]);
  }
  sel = -1; lit = 0; noting = false; paused = false; H = null;
  draw(); save();
}

// ── 操作 ──
const snap = () => ({ v: G.v.slice(), n: G.n.slice(), e: G.e.slice() });
const same = (a, b) => ['v', 'n', 'e'].every(k => a[k].every((x, i) => x === b[k][i]));
function change(fn, force) {
  if (G.done || (paused && !force)) return;
  stopFill(); fresh.clear();
  const before = snap();
  fn();
  if (!same(before, G)) {
    G.undo.push(before); if (G.undo.length > 150) G.undo.shift();
    G.redo = []; H = null;
  }
  draw(); save();
}
function travel(from, to) {
  stopFill();
  if (!G[from].length || G.done || paused) return;
  fresh.clear();
  G[to].push(snap()); Object.assign(G, G[from].pop()); H = null; draw(); save();
}
const given = c => G.p[c] !== '0';

function place(c, d) {
  G.v[c] = d; G.n[c] = 0;
  if (opt.clean) S.PEERS[c].forEach(p => (G.n[p] &= ~bit(d)));
}
// 刪掉同列、同行、同宮已出現的筆記；打開「自動清理筆記」時先整理一次現有筆記
function cleanNotes() { change(() => { const k = S.candidates(G.v); G.n = G.n.map((m, c) => m & k[c]); }, true); }
function enter(d, asNote = noting) {
  if (given(sel) || G.done || paused) return;
  if (asNote) {
    if (G.v[sel]) return;
    // 同列、同行、同宮已有的數字不會寫進筆記（多半只是想點數字看高亮）；已經在筆記裡的仍可刪掉
    const allowed = (G.n[sel] | S.candidates(G.v)[sel]) & bit(d);
    if (allowed) change(() => (G.n[sel] ^= bit(d))); else { lit = d; draw(); }
    return;
  }
  if (G.v[sel] === d) { lit = 0; change(() => (G.v[sel] = 0)); return; }
  lit = d;
  const wrong = d !== G.sol[sel];
  if (wrong && opt.alarm) G.miss++;
  change(() => place(sel, d));
  if (wrong && opt.alarm) alarm(sel);
  finish();
}
function erase() { if (!given(sel)) { lit = 0; change(() => { G.v[sel] = 0; G.n[sel] = 0; }); } }

function alarm(c) {
  const el = $('cells').children[c];
  el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  if (!opt.sound) return;
  try {
    tone = tone || new AudioContext(); tone.resume();
    [0, .16].forEach(at => {
      const o = tone.createOscillator(), g = tone.createGain(), t = tone.currentTime + at;
      o.type = 'square'; o.frequency.value = 220; g.gain.setValueAtTime(.08, t); g.gain.exponentialRampToValueAtTime(.001, t + .13);
      o.connect(g).connect(tone.destination); o.start(t); o.stop(t + .14);
    });
  } catch {}
}
function finish() {
  if (G.done || G.v.includes(0)) return;
  if (G.v.every((d, c) => d === G.sol[c])) {
    G.done = true; if (drill) markCleared(); draw(); save();
    if (drill) {
      const next = drill.i + 1 < PRACTICE[drill.key].length, { key, i } = drill;
      say('練習完成！', `${drill.name}，第 ${i + 1} 題，用時 ${clock()}` + (G.miss ? `，填錯 ${G.miss} 次。` : '。'), next ? '下一題' : '選其他技巧', () => next ? startDrill(key, i + 1) : openPractice(key));
      return;
    }
    say('完成了！', `${LEVELS[G.lv][0]}題，用時 ${clock()}` + (G.miss ? `，填錯 ${G.miss} 次。` : '。'), '再玩一題', () => $('dnew').showModal());
  } else say('還有地方不對', '格子都填滿了，但有數字填錯。按「提示」可以找出是哪幾格。', '繼續');
}
let after = null;
function say(title, text, btn, then) { $('mt').textContent = title; $('mx').textContent = text; $('mb').textContent = btn; after = then; $('dmsg').showModal(); }
$('mb').addEventListener('click', () => { const f = after; after = null; if (f) setTimeout(f); });

// 智慧筆記：同列、同行、同宮沒出現過的數字；已經由提示證明排除的不會再加回來
function smart(cells) {
  change(() => { const k = S.candidates(G.v); cells.forEach(c => { if (!G.v[c]) G.n[c] = k[c] & ~G.e[c]; }); });
}

// 自動填唯一：反覆填入只剩一個可能的格子，直到找不到為止。
// 一格一格填，過程中標綠色，填完就恢復；再按一次或做別的操作就停下，整批算一次復原。
const FILL_GAP = 600;
function nextSingle() {
  const k = S.candidates(G.v);
  let blocked = false;
  for (let c = 0; c < 81; c++) {
    if (G.v[c]) continue;
    let m = k[c] & ~G.e[c];
    if (G.n[c]) m &= G.n[c]; // 玩家自己刪掉的筆記也算排除
    if (S.count(m) > 1) continue;
    // 前面有數字或筆記出錯時不跟著填錯，留給玩家處理
    if (m === bit(G.sol[c])) return { c };
    blocked = true;
  }
  return { blocked };
}
function autoFill() {
  if (run) { stopFill(); return; }
  if (G.done || paused) return;
  H = null; sel = -1; lit = 0; fresh = new Set();
  run = { before: snap() };
  fillStep();
}
function fillStep() {
  const { c, blocked } = nextSingle();
  if (c === undefined) { stopFill(blocked ? '有數字或筆記填錯' : ''); return; }
  if (!fresh.size) { G.undo.push(run.before); if (G.undo.length > 150) G.undo.shift(); G.redo = []; }
  place(c, G.sol[c]); fresh.add(c);
  draw(); save();
  cellEls[c].classList.add('pop');
  run.timer = setTimeout(fillStep, FILL_GAP);
}
function stopFill(message) {
  if (!run) return;
  clearTimeout(run.timer); run = null;
  flash(message || (fresh.size ? `填好 ${fresh.size} 格` : '沒有唯一的格子'));
  fresh.clear();
  draw(); finish();
}
function flash(text) { autoText = text; clearTimeout(flash.t); flash.t = setTimeout(() => { autoText = ''; draw(); }, 3000); }

// ── 提示：方向 → 推理 → 套用 ──
const IDEAS = [
  [/最後一格/, '一列、一行或一宮只差一格時，直接補上缺的數字。'],
  [/摒除（隱性/, '挑一個數字，用盤面上已有的它去劃掉同列、同行、同宮的空格。只剩一格能放時，就是答案。'],
  [/唯一餘數/, '盯著一格，把同列、同行、同宮出現過的數字全部劃掉。只剩一個時，就是答案。'],
  [/區塊摒除/, '一個數字在某個區域裡的位置如果全擠在同一條線或同一宮，就能排除那條線或那一宮的其他格。'],
  [/顯性/, '幾格剛好共用同樣幾個候選數時，這些數字就被它們包下了，旁邊的格子不能再用。'],
  [/隱性/, '幾個數字在某個區域裡只能放進同樣幾格時，那幾格就容不下別的數字。'],
  [/帶鰭/, '只看一個數字：幾條線的位置幾乎對齊，只多出一小塊「鰭」。分成「在鰭上」和「不在鰭上」兩種情況想，兩邊都排除的格子就能刪。'],
  [/X-Wing|Swordfish|Jellyfish/, '只看一個數字：幾條線上的位置剛好對齊時，交叉方向的其他格都可以排除。'],
  [/W-Wing/, '找兩格剩下一模一樣的兩個數字，再找一條線把其中一個數字連起來。'],
  [/Wing/, '從中心格的每種可能出發，如果每條路都通往同一個數字，看得到所有終點的格子就不能是它。'],
  [/BUG/, '空格幾乎都只剩兩個候選數時，找唯一剩三個的那格：在它的列、行、宮都出現三次的數字就是答案。'],
  [/空矩形/, '只看一個數字：某一宮的位置排成十字時，宮外的一條線把其中一臂擋住，它就只能在另一臂。'],
  [/唯一矩形/, '正規題目只有一個答案，所以四個角不能形成可以互換的兩個數字。'],
  [/Skyscraper|Kite|Turbot|鏈/, '從「如果這格不是它」開始一路推下去，頭尾兩端至少有一個成立，就能排除兩端都影響到的候選數。'],
  [/染色/, '兩種顏色一定一真一假。看得到兩種顏色的格子可以刪；同色的兩格互相看得到，那種顏色就全錯。'],
  [/反證/, '簡單的方法都用完時，假設一個候選數成立並往下推，推到矛盾就能刪掉它。'],
];
const idea = name => IDEAS.find(([r]) => r.test(name))?.[1] || '';

function askHint() {
  stopFill(); fresh.clear();
  if (G.done || paused) return;
  const r = S.hints(G.v, G.sol, G.e, G.n, G.v.some((x, c) => !x && !G.n[c]) ? null : drill?.key);
  deck = [];
  if (r.wrong) H = { kind: 'wrong', cells: r.wrong, title: '先修正填錯的格子', where: `盤面上有 ${r.wrong.length} 格填錯了，繼續推下去會越走越偏。`, text: `填錯的是 ${r.wrong.map(S.cellName).join('、')}。清掉後再重新推一次。`, stage: 1, lane: 0, apply: '清除錯誤' };
  else if (!r.steps.length) H = { kind: 'none', title: '這一步超出提示範圍', where: '目前的技巧找不到下一步。', stage: 2, lane: 3 };
  else {
    const s = r.steps[0], blank = G.v.flatMap((x, c) => !x && !G.n[c] ? [c] : []);
    // 要靠候選數才看得出來的技巧，先引導玩家把筆記寫好
    const first = blank.slice().sort((a, b) => S.count(r.k[a]) - S.count(r.k[b]))[0];
    const seen = first === undefined ? [] : [...new Set(S.PEERS[first].map(p => G.v[p]).filter(Boolean))].sort();
    if (s.level !== '基礎' && blank.length) H = {
      kind: 'notes', cells: [first], blank, stage: 1, lane: 1, title: '該寫筆記了', apply: '寫這一格',
      where: `只靠列、行、宮的排除，已經找不到能直接填的數字。下一步是把每格的可能寫下來。先從 ${S.cellName(first)} 開始，它還能放哪些數字？`,
      text: `${S.cellName(first)} 的同列、同行、同宮已經出現 ${seen.join('、')}，剩下的可能是 ${S.digits(r.k[first]).join('、')}，把它們寫成筆記。其他還有 ${blank.length - 1} 格沒寫，全部寫好才看得出筆記之間的線索。`,
    };
    else {
      // 筆記還沒寫齊時，只列出不靠筆記就看得出來的提示
      deck = r.steps.filter(s => s.level === '基礎' || !blank.length).map(s => ({
        kind: 'step', ...s, k: r.k, e: r.elim, title: s.name, stage: 1, lane: s.level === '基礎' ? 0 : s.level === '中階' ? 2 : 3,
        apply: s.set ? `填入 ${s.set[1]}` : `刪掉 ${S.cellName(s.off[0][0])} 的 ${s.off[0][1]}`,
      }));
      H = deck[0];
    }
  }
  if (!deck.length) deck = [H];
  draw();
}
// 一鍵染色：先看目前高亮的數字，再來是有東西可刪的，最後是連得最長的。先只塗色，再按一次才指出能刪哪裡
const HUES = ['藍', '橘'];
function paint() {
  stopFill(); fresh.clear();
  if (G.done || paused) return;
  if (G.v.some((x, c) => x && x !== G.sol[c])) { askHint(); return; }
  const lost = G.n.flatMap((m, c) => m && !G.v[c] && !(m & bit(G.sol[c])) ? [c] : []);
  const k = S.candidates(G.v).map((m, c) => m & ~G.e[c] & (G.n[c] || 511));
  const names = cs => cs.map(S.cellName).join('、');
  const sets = lost.length ? [] : S.colorings(k).sort((a, b) => (b.d === lit) - (a.d === lit) || !!b.off.length - !!a.off.length || b.color.size - a.color.size);
  deck = sets.map(({ d, color, links, off, clash }) => {
    const group = x => [...color.keys()].filter(c => color.get(c) === x), hue = c => HUES[color.get(c)];
    const why = clash
      ? `${names(clash)} 都是${hue(clash[0])}色，卻互相看得到，不可能都是 ${d}。所以整個${hue(clash[0])}色都不是 ${d}，全部可以刪；${HUES[1 - color.get(clash[0])]}色就全都是 ${d}。`
      : off.map(c => {
        const [a, b] = [0, 1].map(x => group(x).find(q => S.PEERS[c].includes(q)));
        return `${S.cellName(c)} 同時看得到 ${S.cellName(a)}（藍）和 ${S.cellName(b)}（橘）。這兩格必有一個是 ${d}，所以 ${S.cellName(c)} 不能是 ${d}。`;
      }).join('\n');
    return {
      kind: 'color', d, k, color, links, off: off.map(c => [c, d]), cells: off.filter(c => !color.has(c)), units: [], stage: 1, title: `染色：數字 ${d}`,
      where: `藍：${names(group(0))}\n橘：${names(group(1))}\n其中一種顏色全是 ${d}，另一種全都不是。\n\n連法：從 ${S.cellName(links[0][0])} 塗藍開始\n`
        + links.map(([a, b, u]) => `${S.unitName(u)}只剩 ${names([a, b])}，${S.cellName(b)} 塗${hue(b)}`).join('\n'),
      text: why || `沒有格子同時看得到藍和橘，同色的格子也沒有互相看到。這組刪不了東西，換下一組看看。`,
      apply: off.length ? `刪掉 ${names(off)} 的 ${d}` : '看下一組',
    };
  });
  if (!deck.length) deck = [{ kind: 'none', stage: 2, title: lost.length ? '先修正筆記' : '目前沒有能染色的數字',
    where: lost.length ? `有 ${lost.length} 格筆記漏了正確答案，染出來的顏色會不準。按住「筆記」鈕，紅色格子就是有誤的地方。` : '每個數字剛好剩 2 格的地方都連不起來。先填數字或整理筆記，再試一次。' }];
  H = deck[0]; if (H.d) lit = H.d;
  draw();
}
function turn(by) { const to = deck[deck.indexOf(H) + by]; if (H && to) { H = to; if (H.d) lit = H.d; draw(); } }
function nextHint() {
  if (!H) return;
  if (H.stage === 1) { H.stage = 2; draw(); return; }
  const h = H;
  if (h.kind === 'color' && !h.off.length) { turn(1); return; }
  if (h.kind === 'color') change(() => h.off.forEach(([c, d]) => { G.e[c] |= bit(d); G.n[c] &= ~bit(d); }));
  if (h.kind === 'wrong') change(() => h.cells.forEach(c => (G.v[c] = 0)));
  if (h.kind === 'notes') smart(h.cells);
  if (h.kind === 'step') change(() => {
    G.e = h.e.slice();
    if (h.set) { sel = h.set[0]; lit = h.set[1]; place(...h.set); }
    else h.off.forEach(([c, d]) => { G.e[c] |= bit(d); G.n[c] &= ~bit(d); });
  });
  H = null; draw(); finish();
}

// ── 畫面 ──
$('cols').innerHTML = [...'123456789'].map(x => `<span>${x}</span>`).join('');
$('rows').innerHTML = [...'ABCDEFGHI'].map(x => `<span>${x}</span>`).join('');
$('cells').innerHTML = Array.from({ length: 81 }, (_, c) => `<div class="c${c % 9 === 2 || c % 9 === 5 ? ' br' : ''}${S.rowOf(c) === 2 || S.rowOf(c) === 5 ? ' bb' : ''}" role="gridcell"></div>`).join('');
$('nums').innerHTML = [...'123456789'].map(d => `<button id="num${d}" data-d="${d}">${d}<small></small></button>`).join('');
$('levels').innerHTML = Object.entries(LEVELS).map(([k, [a, b]]) => `<button data-lv="${k}"><b>${a}</b><small>${b}</small></button>`).join('');
const cellEls = [...$('cells').children];
cellEls.forEach(el => el.addEventListener('animationend', e => { if (e.animationName === 'pop') el.classList.remove('pop'); }));
const clock = () => { const t = G.t, p = x => String(x).padStart(2, '0'); return (t >= 3600 ? Math.floor(t / 3600) + ':' : '') + p(Math.floor(t / 60) % 60) + ':' + p(t % 60); };

let shownHint = null, shownStage = 0, listed = null; // 換頁或進下一段時，提示卡捲回最上面
function draw() {
  document.documentElement.dataset.look = opt.dark ? 'dark' : 'light';
  const cand = S.candidates(G.v), pick = lit, full = H && H.stage === 2, step = full && H.kind === 'step';
  const has = (l, c, d) => l && l.some(x => x[0] === c && x[1] === d);
  const units = new Set(H?.kind === 'step' ? H.units.flatMap(u => S.UNITS[u]) : []);
  // 第一段只標範圍，第二段才標出關鍵格
  const focus = new Set(!H || paused ? [] : H.stage === 1 ? (H.kind === 'step' && !H.units.length ? H.cells : []) : H.cells);
  const dye = !paused && (H?.kind === 'color' || (step && H.color)) ? H : null;
  cellEls.forEach((el, c) => {
    const v = paused ? 0 : G.v[c], cl = el.classList, t = (k, on) => cl.toggle(k, !!on);
    const conflict = checking && G.n[c] && !v;
    t('given', given(c));
    t('peer', !H && !paused && sel >= 0 && S.PEERS[c].includes(sel));
    t('same', !H && pick && v === pick && c !== sel);
    t('sel', !H && c === sel); t('fresh', !H && !paused && fresh.has(c));
    t('bad', v && !given(c) && v !== G.sol[c] && (opt.alarm || (full && H.kind === 'wrong')));
    t('lost', conflict && !(G.n[c] & bit(G.sol[c])));
    t('blue', dye && dye.color.get(c) === 0); t('orange', dye && dye.color.get(c) === 1);
    t('unit', !paused && units.has(c)); t('focus', focus.has(c) && !dye?.color.has(c));
    let notes = v || paused ? 0 : G.n[c];
    const shown = step && !v && H.cells.concat(H.off.map(x => x[0])).includes(c) && !H.set;
    if (shown) notes = H.k[c];
    if (dye?.kind === 'color' && !v) notes |= dye.k[c] & bit(dye.d); // 還沒寫筆記的格子也看得到這個數字
    let html = '';
    if (step && H.set && H.set[0] === c) html = `<span class="want">${H.set[1]}</span>`;
    else if (v) html = v;
    else if (notes) html = '<div class="n">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => {
      if (!(notes & bit(d))) return '<i></i>';
      const k = dye && d === dye.d && !v ? (full && has(dye.off, c, d) ? 'off' : dye.color.has(c) ? 'dyed' : 'plain') : shown && has(H.off, c, d) ? 'off' : shown && has(H.fin, c, d) ? 'fin' : shown && has(H.on, c, d) ? 'on' : conflict && !(cand[c] & bit(d)) ? 'wrong' : !H && d === pick ? 'hit' : '';
      return `<i class="${k}">${d}</i>`;
    }).join('') + '</div>';
    if (el.innerHTML !== String(html)) el.innerHTML = html;
    el.tabIndex = c === Math.max(sel, 0) ? 0 : -1;
    el.setAttribute('aria-label', `${S.cellName(c)}，${v || (notes ? '筆記 ' + S.digits(notes).join(' ') : '空格')}`);
    el.setAttribute('aria-selected', c === sel);
  });
  // 推理鏈連線：實線＝必有一個成立，虛線＝不能同時成立
  const at = ([c, d]) => [S.colOf(c) * 10 + 2 + (d - 1) % 3 * 3, S.rowOf(c) * 10 + 2 + Math.floor((d - 1) / 3) * 3];
  const line = (a, b, name) => { const [x1, y1] = at(a), [x2, y2] = at(b); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${name}"/>`; };
  // 染色的連線兩端留空，不蓋住數字
  const tie = (a, b, d) => {
    const [x1, y1] = at([a, d]), [x2, y2] = at([b, d]), r = 1.9 / Math.hypot(x2 - x1, y2 - y1), x = (x2 - x1) * r, y = (y2 - y1) * r;
    return `<line x1="${x1 + x}" y1="${y1 + y}" x2="${x2 - x}" y2="${y2 - y}" class="tie"/>`;
  };
  $('links').innerHTML = dye ? dye.links.map(([a, b]) => tie(a, b, dye.d)).join('') : step && H.chain && !paused ? H.chain.slice(1).map((n, i) => line(H.chain[i], n, i % 2 ? 'weak' : '')).join('') : '';

  // 數字列：放滿九個且彼此不衝突就打勾
  for (let d = 1; d <= 9; d++) {
    const at = G.v.flatMap((x, c) => x === d ? [c] : []), b = $('num' + d);
    const done = at.length === 9 && at.every(c => !S.PEERS[c].some(p => G.v[p] === d));
    b.classList.toggle('done', done); b.classList.toggle('lit', d === lit); b.setAttribute('aria-pressed', d === lit);
    b.lastChild.innerHTML = done ? '<svg viewBox="0 0 20 18"><path d="M3 9l5 6L17 3"/></svg>' : at.length < 9 ? `剩 ${9 - at.length}` : '重複';
    b.setAttribute('aria-label', done ? `${d}，已完成` : `${d}，剩 ${Math.max(0, 9 - at.length)} 個`);
  }
  const off = G.done || paused;
  $('info').classList.toggle('drill', !!drill);
  $('lv').innerHTML = drill ? `<span>練習：</span>${drill.name} ${drill.i + 1}/${PRACTICE[drill.key].length}` : LEVELS[G.lv][0];
  const n = drill && !off ? spots() : 0;
  $('spots').hidden = !drill || off; $('spots').classList.toggle('some', n > 0);
  $('spots').textContent = n ? `現在有 ${n} 處` : '先用基本方法推進'; $('time').textContent = clock();
  $('miss').textContent = opt.alarm ? `錯誤 ${G.miss}` : '';
  $('pause').textContent = paused ? '繼續' : '暫停'; $('pause').disabled = G.done;
  $('undo').disabled = off || !G.undo.length; $('redo').disabled = off || !G.redo.length;
  $('erase').disabled = off || given(sel) || !(G.v[sel] || G.n[sel]);
  $('smart').disabled = off || sel < 0 || !!G.v[sel]; $('smartall').disabled = $('hint').disabled = $('auto').disabled = $('paint').disabled = off;
  $('auto').textContent = run ? `停止（已填 ${fresh.size} 格）` : autoText || '自動填唯一';
  $('note').setAttribute('aria-pressed', noting); $('play').classList.toggle('noting', noting); $('note').classList.toggle('checking', checking);
  $('notelabel').textContent = checking ? '檢查中' : noting ? '筆記：開' : '筆記：關';
  $('notetip').textContent = checking ? '紅色有誤' : '長按檢查';

  const show = !!H && !paused;
  $('app').classList.toggle('hinting', show); // 手機版面靠它把數字鍵的位置讓給提示卡
  $('card').hidden = !show; $('tools').hidden = $('tip').hidden = $('corner').hidden = show;
  if (show) {
    $('path').hidden = H.lane === undefined;
    [...$('path').children].forEach((li, i) => { li.className = i < H.lane ? 'past' : i === H.lane ? 'now' : ''; });
    const page = deck.indexOf(H);
    $('pager').hidden = deck.length < 2;
    if (listed !== deck) { listed = deck; $('pageno').innerHTML = deck.map((x, i) => `<option value="${i}">${i + 1} / ${deck.length}　${x.title}</option>`).join(''); }
    $('pageno').value = page;
    $('hprev').disabled = page <= 0; $('hmore').disabled = page === deck.length - 1;
    if (shownHint !== H || shownStage !== H.stage) { $('card').scrollTop = 0; shownHint = H; shownStage = H.stage; }
    $('ht').textContent = H.title;
    $('hx').textContent = H.stage === 1 ? H.where : H.text || H.where;
    $('idea').textContent = H.kind === 'step' && H.stage === 1 ? idea(H.name) : '';
    $('hnext').hidden = H.kind === 'none' || (H.kind === 'color' && H.stage === 2 && !H.off.length && page === deck.length - 1);
    $('hall').hidden = H.kind !== 'notes' || H.stage === 1;
    $('hnext').textContent = H.stage === 2 ? H.apply : H.kind === 'color' ? '看能刪哪裡' : '看完整推理';
  }
}

// ── 存讀檔（代碼） ──
const BEFORE = 'sudoku-before-load'; // 讀檔前那一局的代碼，讀錯了可以退回
const started = () => G.v.some((x, c) => x !== +G.p[c]) || (!drill && G.n.some(Boolean)) || G.undo.length > 0;
const before = () => { try { return localStorage.getItem(BEFORE) || ''; } catch { return ''; } };
const tell = text => { $('savemsg').textContent = text; };
function openCodes() {
  stopFill();
  if ($('dmsg').open) return;
  $('codeout').value = SaveCode.encode(G); $('codein').value = '';
  $('codeback').hidden = !SaveCode.decode(before());
  tell(''); $('dsave').showModal();
}
function loadCode(text) {
  if (!text.trim()) { tell('請先貼上代碼。'); return; }
  const g = SaveCode.decode(text), sol = g && S.solve([...g.p].map(Number));
  if (!sol) { tell('代碼不完整或有錯，請重新複製整串再貼上。'); return; }
  if (started() && !G.done) try { localStorage.setItem(BEFORE, SaveCode.encode(G)); } catch {}
  G = { ...g, sol, done: g.v.every((d, c) => d === sol[c]), undo: [], redo: [] };
  drill = drillOf(G.p);
  sel = -1; lit = 0; paused = false; H = null; fresh.clear();
  $('dsave').close(); draw(); save();
}
async function copyCode() {
  const box = $('codeout');
  box.focus(); box.select();
  let good = false;
  try { await navigator.clipboard.writeText(box.value); good = true; } catch { try { good = document.execCommand('copy'); } catch {} }
  tell(good ? '已複製代碼。' : matchMedia('(pointer:coarse)').matches ? '代碼已選取，請長按它再選「複製」。' : '代碼已選取，請按 Ctrl＋C 複製。');
}

// ── 技巧練習選單：先選技巧，再選題 ──
const DRILL_IDEAS = {
  locked: '一個數字在某宮的位置全擠在同一條線，或在某條線的位置全擠在同一宮，另一邊的其他格就能刪掉它。',
  pair: '同一列、行或宮裡，兩格剩下一模一樣的兩個數字，其他格就不能再用這兩個數字。',
  hpair: '同一列、行或宮裡，有兩個數字只剩同樣的兩格能放，這兩格的其他筆記都能刪。',
  triple: '三格加起來只有三個數字。每格不必三個都有，例如 12、23、13 也算。',
  htriple: '三個數字只剩同樣的三格能放，這三格的其他筆記都能刪。這招少見，一題多半只用到一次。',
  xwing: '某個數字在兩列都只剩兩格，而且上下對齊，那兩行的其他格就能刪。行和列對調也成立。',
  finx: '差一點就是 X-Wing，只在某一宮多出一、兩格（鰭）。只能刪和鰭同宮、又在對齊線上的格子。',
  sword: '把 X-Wing 擴成三條線：某個數字在三列裡只落在同樣三行，那三行的其他格就能刪。',
  finsword: '差一點就是劍魚，只在某一宮多出一、兩格（鰭）。只能刪和鰭同宮、又在對齊線上的格子。',
  sky: '某個數字在兩條平行線上都只剩兩格，一端對齊、另一端沒對齊。同時看得到沒對齊那兩格的格子能刪。',
  kite: '某個數字在一列和一行都只剩兩格，而且各有一格在同一宮。同時看得到另外兩端的格子能刪。',
  empty: '某個數字在一宮裡排成十字，再配上宮外剛好剩兩格的一條線，就能刪掉十字另一臂上的格子。',
  color: '把某個數字剛好剩兩格的地方連起來，輪流塗兩種顏色。這裡的題目要連到五格以上才看得出來。',
  rect: '四格圍成矩形、跨兩個宮，三格或兩格只剩同樣兩個數字。題目只有一個答案，所以四格不能都只剩這兩個數字。',
  xy: '三格各剩兩個數字：中心 XY，兩翼 XZ 和 YZ。同時看得到兩翼的格子不能是 Z。',
  xyz: '和 XY-Wing 很像，但中心剩 XYZ 三個數字。要同時看得到三格的格子才能刪 Z。',
  w: '兩格剩下一模一樣的兩個數字，中間有一條線把其中一個數字連起來，就能用另一個數字去刪。',
  xychain: '只走剩兩個數字的格子，一格推一格。頭尾是同一個數字時，同時看得到頭尾的格子不能是它。',
};
const GROUPS = [['基礎筆記', ['locked', 'pair', 'hpair', 'triple', 'htriple']], ['只看一個數字', ['xwing', 'finx', 'sword', 'finsword', 'sky', 'kite', 'empty', 'color']], ['看剩兩個候選數的格子', ['rect', 'xy', 'xyz', 'w', 'xychain']]];
$('pkey').innerHTML = GROUPS.map(([g, keys]) => `<optgroup label="${g}">${keys.map(k => `<option value="${k}">${S.DRILLS[k].name}</option>`).join('')}</optgroup>`).join('');
function openPractice(key) {
  if (key) $('pkey').value = key;
  listPractice();
  $('dprac').showModal();
}
function listPractice() {
  const key = $('pkey').value, done = cleared();
  $('pidea').textContent = DRILL_IDEAS[key];
  $('plist').innerHTML = PRACTICE[key].map((x, i) => `<button data-i="${i}"${x.p === G.p ? ' aria-current="true"' : ''}><b>第 ${i + 1} 題${done.includes(x.p) ? ' ✓' : ''}</b><small>約用到 ${x.uses} 次</small></button>`).join('');
}
$('pkey').addEventListener('change', listPractice);
$('plist').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { $('dprac').close(); startDrill($('pkey').value, +b.dataset.i); } });

// ── 事件 ──
// 點格子：選取；再點一次取消。選到有數字的格子時，一併高亮相同數字
const select = (c, toggle) => {
  sel = toggle && c === sel && !H ? -1 : c;
  if (!run) fresh.clear();
  if (sel < 0) lit = 0; else if (G.v[c]) lit = opt.same ? G.v[c] : 0;
  H = null; draw();
};
// 點下方數字：高亮盤面上所有該數字。有選取空格時同時填入（或寫筆記）
function tapDigit(d) {
  if (paused) return;
  H = null;
  if (sel >= 0 && !G.v[sel] && !G.done) { lit = d; enter(d); return; }
  lit = lit === d ? 0 : d; sel = -1; draw();
}
$('cells').addEventListener('click', e => { const el = e.target.closest('.c'); if (el && !paused) select(cellEls.indexOf(el), true); });
$('nums').addEventListener('click', e => { const b = e.target.closest('button'); if (b) tapDigit(+b.dataset.d); });
const togglePause = on => { stopFill(); if (G.done) return; paused = on; H = null; draw(); };
const on = (id, f) => $(id).addEventListener('click', f);
on('undo', () => travel('undo', 'redo')); on('redo', () => travel('redo', 'undo')); on('erase', erase);
on('smart', () => smart([sel])); on('smartall', () => smart([...Array(81).keys()]));
on('auto', autoFill); on('paint', paint); on('hint', askHint); on('hnext', nextHint); on('hprev', () => turn(-1)); on('hmore', () => turn(1)); $('pageno').addEventListener('change', e => turn(e.target.value - deck.indexOf(H))); on('hall', () => smart(H.blank)); on('hclose', () => { H = null; draw(); });
on('pause', () => togglePause(!paused));
on('new', () => $('dnew').showModal());
on('practice', () => { $('dnew').close(); openPractice(drill?.key); }); on('pback', () => { $('dprac').close(); $('dnew').showModal(); }); on('set', () => $('dset').showModal());
on('save', openCodes); on('codecopy', copyCode); on('codeload', () => loadCode($('codein').value)); on('codeback', () => loadCode(before()));
on('restart', () => { $('dnew').close(); load(G.lv, G.p); });
$('levels').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { $('dnew').close(); newGame(b.dataset.lv); } });
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
for (const k in opt) $('o-' + k).addEventListener('change', e => { opt[k] = e.target.checked; if (k === 'clean' && opt.clean) cleanNotes(); draw(); save(); });

// 筆記鈕：短按切換，按住 0.35 秒進入檢查，放開恢復
let timer = 0;
function hold() { if (timer || checking) return; timer = setTimeout(() => { timer = 0; checking = true; H = null; draw(); }, 350); }
function release(tap = true) {
  if (timer) { clearTimeout(timer); timer = 0; if (tap) { noting = !noting; draw(); save(); } }
  else if (checking) { checking = false; draw(); }
}
$('note').addEventListener('pointerdown', e => { if (e.button) return; $('note').setPointerCapture(e.pointerId); hold(); });
$('note').addEventListener('pointerup', () => release());
$('note').addEventListener('pointercancel', () => release(false));
$('note').addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => release(false));

const isHoldKey = e => e.code === 'KeyN' || (document.activeElement === $('note') && (e.key === ' ' || e.key === 'Enter'));
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;
  const mod = e.ctrlKey || e.metaKey, d = /^(Digit|Numpad)([1-9])$/.exec(e.code);
  if (mod && e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? travel('redo', 'undo') : travel('undo', 'redo'); return; }
  if (mod && e.code === 'KeyY') { e.preventDefault(); travel('redo', 'undo'); return; }
  if (mod || e.altKey) return;
  if (isHoldKey(e)) { e.preventDefault(); if (!e.repeat) hold(); return; }
  if (paused) return;
  const move = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (move) {
    e.preventDefault();
    if (sel < 0) { select(40); cellEls[40].focus(); return; }
    const r = S.rowOf(sel), c = S.colOf(sel);
    select(Math.abs(move) === 9 ? (r + move / 9 + 9) % 9 * 9 + c : r * 9 + (c + move + 9) % 9);
    cellEls[sel].focus();
  } else if (d) { e.preventDefault(); H = null; enter(+d[2], noting || e.shiftKey); draw(); }
  else if (['Backspace', 'Delete', '0'].includes(e.key)) { e.preventDefault(); H = null; erase(); draw(); }
  else if (e.code === 'KeyH' && !e.repeat) H ? nextHint() : askHint();
  else if (H && (e.key === 'PageDown' || e.key === 'PageUp')) { e.preventDefault(); turn(e.key === 'PageDown' ? 1 : -1); }
  else if (e.code === 'KeyC' && !e.repeat) paint();
  else if (e.code === 'KeyA' && !e.repeat) autoFill();
  else if (e.key === 'Escape') { if (!H) sel = -1, lit = 0; H = null; draw(); }
});
addEventListener('keyup', e => { if (isHoldKey(e)) { e.preventDefault(); release(); } });

setInterval(() => {
  if (!G || G.done || paused || document.hidden || document.querySelector('dialog[open]')) return;
  G.t++; $('time').textContent = clock(); if (G.t % 5 === 0) save();
}, 1000);
addEventListener('pagehide', save);

// ── 啟動：接續上次的進度 ──
function start(data) {
  const d = data?.G ? data : read();
  for (const k in opt) { if (typeof d.opt?.[k] === 'boolean') opt[k] = d.opt[k]; $('o-' + k).checked = opt[k]; }
  if (d.G?.v?.length === 81) { G = d.G; drill = drillOf(G.p); sel = d.sel ?? -1; noting = !!d.noting; draw(); }
  else newGame('easy');
}
const hot = window.claude?.hot;
hot?.snapshot?.(state);
if (hot?.ready) hot.ready(start); else start(hot?.data);
}
