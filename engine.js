// 數獨引擎：解題、候選數計算、下一步邏輯提示。
// 格子以 0-80 編號，候選數以 9 位元遮罩表示（位元 0 = 數字 1）。
const Sudoku = (() => {
  const ALL = 511;
  const bit = d => 1 << (d - 1);
  const count = m => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
  const digits = m => { const r = []; for (let d = 1; d <= 9; d++) if (m & bit(d)) r.push(d); return r; };
  const rowOf = c => Math.floor(c / 9), colOf = c => c % 9;
  const boxOf = c => Math.floor(rowOf(c) / 3) * 3 + Math.floor(colOf(c) / 3);

  // 單位 0-8 = 橫列 A-I，9-17 = 直行 1-9，18-26 = 九宮格 1-9
  const UNITS = Array.from({ length: 27 }, () => []);
  for (let c = 0; c < 81; c++) { UNITS[rowOf(c)].push(c); UNITS[9 + colOf(c)].push(c); UNITS[18 + boxOf(c)].push(c); }
  const unitsOf = c => [rowOf(c), 9 + colOf(c), 18 + boxOf(c)];
  const PEERS = Array.from({ length: 81 }, (_, c) => [...new Set(unitsOf(c).flatMap(u => UNITS[u]))].filter(x => x !== c));
  const SEES = PEERS.map(p => { const s = new Uint8Array(81); p.forEach(x => (s[x] = 1)); return s; });

  const cellName = c => 'ABCDEFGHI'[rowOf(c)] + (colOf(c) + 1);
  const unitName = u => u < 9 ? `${'ABCDEFGHI'[u]} 列` : u < 18 ? `第 ${u - 8} 行` : `第 ${u - 17} 宮`;
  const names = cs => cs.map(cellName).join('、');
  const list = ds => ds.join('、');

  function combos(arr, n, start = 0, cur = [], out = []) {
    if (cur.length === n) { out.push(cur.slice()); return out; }
    for (let i = start; i < arr.length; i++) { cur.push(arr[i]); combos(arr, n, i + 1, cur, out); cur.pop(); }
    return out;
  }

  // 只扣掉同列、同行、同宮已出現的數字
  function candidates(v) {
    return v.map((x, c) => x ? 0 : PEERS[c].reduce((m, p) => v[p] ? m & ~bit(v[p]) : m, ALL));
  }

  function solve(v) {
    v = v.slice();
    const go = () => {
      const cand = candidates(v);
      let best = -1, n = 10;
      for (let c = 0; c < 81; c++) if (!v[c] && count(cand[c]) < n) { best = c; n = count(cand[c]); }
      if (best < 0) return true;
      for (const d of digits(cand[best])) { v[best] = d; if (go()) return true; }
      v[best] = 0;
      return false;
    };
    return go() ? v : null;
  }

  // ── 技巧 ─────────────────────────────────────────────
  // 每個產生器吃 (v, k)：盤面與目前候選數，逐一產出找到的步驟。
  // 步驟：name 技巧名、where 去哪裡找、text 完整推理、cells/units 要標示的格與單位、
  //       on 關鍵候選、off 要刪的候選、set 要填的 [格, 數字]、chain 鏈的節點
  const places = (k, u, d) => UNITS[u].filter(c => k[c] & bit(d));
  const unitText = us => us.map(unitName).join('、');

  function placed(name, c, d, text, units, where, cells = []) {
    return { name, set: [c, d], text, units, where, cells: [c, ...cells], on: [[c, d]], off: [] };
  }

  function* fullHouse(v, k) {
    for (let u = 0; u < 27; u++) {
      const e = UNITS[u].filter(c => !v[c]);
      if (e.length !== 1 || !k[e[0]]) continue;
      const d = digits(k[e[0]])[0];
      yield placed('最後一格', e[0], d, `${unitName(u)}只剩 ${cellName(e[0])} 一格是空的，缺的數字是 ${d}。`, [u], `看看${unitName(u)}。`);
    }
  }

  function hiddenSingle(unitIds) {
    return function* (v, k) {
      for (let d = 1; d <= 9; d++) for (const u of unitIds) {
        if (UNITS[u].some(c => v[c] === d)) continue;
        const p = places(k, u, d);
        if (p.length !== 1) continue;
        // 找出最少的「擋住其他空格」的數字
        let open = UNITS[u].filter(c => !v[c] && c !== p[0]);
        const blockers = [];
        const sources = [...Array(81).keys()].filter(c => v[c] === d);
        while (open.length) {
          const best = sources.map(s => [s, open.filter(c => SEES[s][c]).length]).sort((a, b) => b[1] - a[1])[0];
          if (!best || !best[1]) break;
          blockers.push(best[0]);
          open = open.filter(c => !SEES[best[0]][c]);
        }
        const why = [];
        if (blockers.length) why.push(`${names(blockers)} 已經有 ${d}，擋住了同列、同行或同宮的空格`);
        if (open.length) why.push(`${names(open)} 的 ${d} 在前面的推理已經排除`);
        const kind = u < 9 ? '列' : u < 18 ? '行' : '宮';
        yield placed(`${kind}摒除（隱性唯一）`, p[0], d,
          `${unitName(u)}還缺 ${d}。${why.join('；')}，所以 ${d} 只能放在 ${cellName(p[0])}。`,
          [u], `在${unitName(u)}找找 ${d} 的位置。`, blockers);
      }
    };
  }

  function* nakedSingle(v, k) {
    for (let c = 0; c < 81; c++) {
      if (v[c] || count(k[c]) !== 1) continue;
      const d = digits(k[c])[0];
      const seen = new Set(PEERS[c].map(p => v[p]).filter(Boolean));
      const extra = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(x => x !== d && !seen.has(x));
      yield placed('唯一餘數', c, d,
        `${cellName(c)} 的同列、同行、同宮已經出現 ${list([...seen].sort())}` +
        (extra.length ? `，而 ${list(extra)} 在前面的推理已經排除` : '') + `，只剩 ${d} 可以填。`,
        unitsOf(c), `${cellName(c)} 還能填哪些數字？`);
    }
  }

  function* locked(v, k) {
    for (let u = 18; u < 27; u++) for (let d = 1; d <= 9; d++) {
      const p = places(k, u, d);
      if (p.length < 2) continue;
      for (const w of [rowOf(p[0]), 9 + colOf(p[0])]) {
        if (!p.every(c => UNITS[w].includes(c))) continue;
        const off = places(k, w, d).filter(c => !p.includes(c));
        if (off.length) yield lockedStep(u, w, d, p, off, '區塊摒除（宮對行列）');
      }
    }
    for (let w = 0; w < 18; w++) for (let d = 1; d <= 9; d++) {
      const p = places(k, w, d);
      if (p.length < 2 || !p.every(c => boxOf(c) === boxOf(p[0]))) continue;
      const u = 18 + boxOf(p[0]);
      const off = places(k, u, d).filter(c => !p.includes(c));
      if (off.length) yield lockedStep(w, u, d, p, off, '區塊摒除（行列對宮）');
    }
  }
  const lockedStep = (from, to, d, p, off, name) => ({
    name, cells: p, units: [from, to], on: p.map(c => [c, d]), off: off.map(c => [c, d]),
    where: `看${unitName(from)}的 ${d} 可以放在哪裡。`,
    text: `${unitName(from)}的 ${d} 只能放在 ${names(p)}，這幾格都在${unitName(to)}裡。不管最後是哪一格，${unitName(to)}的 ${d} 都被它用掉了，那裡的其他格不能再放 ${d}。`,
  });

  const SIZE = { 2: '數對', 3: '三數組', 4: '四數組' };
  function nakedSet(n) {
    return function* (v, k) {
      for (let u = 0; u < 27; u++) {
        const pool = UNITS[u].filter(c => k[c] && count(k[c]) <= n);
        for (const cs of combos(pool, n)) {
          const m = cs.reduce((a, c) => a | k[c], 0);
          if (count(m) !== n) continue;
          const common = [...Array(81).keys()].filter(c => k[c] & m && !cs.includes(c) && cs.every(x => SEES[x][c]));
          const off = common.flatMap(c => digits(k[c] & m).map(d => [c, d]));
          if (!off.length) continue;
          const units = [...Array(27).keys()].filter(w => cs.every(c => UNITS[w].includes(c)));
          yield {
            name: `顯性${SIZE[n]}`, cells: cs, units, on: cs.flatMap(c => digits(k[c]).map(d => [c, d])), off,
            where: `${unitName(u)}有 ${n} 格的候選數很集中。`,
            text: `${names(cs)} 這 ${n} 格加起來只有 ${list(digits(m))} 這 ${n} 個候選數，所以這 ${n} 個數字一定全落在這 ${n} 格。${unitText(units)}的其他格不能再用它們。`,
          };
        }
      }
    };
  }
  function hiddenSet(n) {
    return function* (v, k) {
      for (let u = 0; u < 27; u++) {
        const ds = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(d => { const l = places(k, u, d).length; return l && l <= n; });
        for (const pick of combos(ds, n)) {
          const cs = [...new Set(pick.flatMap(d => places(k, u, d)))];
          if (cs.length !== n) continue;
          const m = pick.reduce((a, d) => a | bit(d), 0);
          const off = cs.flatMap(c => digits(k[c] & ~m).map(d => [c, d]));
          if (!off.length) continue;
          yield {
            name: `隱性${SIZE[n]}`, cells: cs, units: [u], on: cs.flatMap(c => digits(k[c] & m).map(d => [c, d])), off,
            where: `在${unitName(u)}，留意 ${list(pick)} 能放的位置。`,
            text: `在${unitName(u)}，${list(pick)} 只能放在 ${names(cs)} 這 ${n} 格。${n} 個數字剛好占滿 ${n} 格，所以這些格子放不下別的數字。`,
          };
        }
      }
    };
  }

  const FISH = { 2: 'X-Wing（矩形摒除）', 3: '劍魚（Swordfish）', 4: '水母（Jellyfish）' };
  function fish(n) {
    return function* (v, k) {
      for (let d = 1; d <= 9; d++) for (const [base, cover, idx] of [[0, 9, colOf], [9, 0, rowOf]]) {
        const us = [...Array(9).keys()].map(i => base + i).filter(u => { const l = places(k, u, d).length; return l >= 2 && l <= n; });
        for (const pick of combos(us, n)) {
          const p = pick.flatMap(u => places(k, u, d));
          const lines = [...new Set(p.map(idx))].map(i => cover + i);
          if (lines.length !== n) continue;
          const off = lines.flatMap(w => places(k, w, d)).filter(c => !p.includes(c));
          if (!off.length) continue;
          yield {
            name: FISH[n], cells: p, units: [...pick, ...lines], on: p.map(c => [c, d]), off: off.map(c => [c, d]),
            where: `只看數字 ${d}，比較${unitText(pick)}。`,
            text: `在${unitText(pick)}，${d} 只能放在${unitText(lines)}的交叉位置。這 ${n} 條線各要一個 ${d}，會剛好占滿${unitText(lines)}，那裡的其他格不能再放 ${d}。`,
          };
        }
      }
    };
  }

  // 帶鰭的魚：幾條線上的位置幾乎對齊，只多出同一宮裡的一、兩格（鰭）
  function finned(n) {
    return function* (v, k) {
      for (let d = 1; d <= 9; d++) for (const [base, cover, idx] of [[0, 9, colOf], [9, 0, rowOf]]) {
        const us = [...Array(9).keys()].map(i => base + i).filter(u => places(k, u, d).length >= 2);
        for (const pick of combos(us, n)) {
          const rows = pick.map(u => places(k, u, d)), p = rows.flat();
          for (const at of combos([...new Set(p.map(idx))], n)) {
            const fin = p.filter(c => !at.includes(idx(c)));
            if (!fin.length || fin.some(c => boxOf(c) !== boxOf(fin[0])) || rows.some(l => l.every(c => fin.includes(c)))) continue;
            const lines = at.map(i => cover + i);
            const off = lines.flatMap(w => places(k, w, d)).filter(c => !p.includes(c) && boxOf(c) === boxOf(fin[0]));
            if (!off.length) continue;
            yield {
              name: n === 2 ? '帶鰭 X-Wing' : '帶鰭劍魚（Finned Swordfish）', cells: p, units: [...pick, ...lines], fin: fin.map(c => [c, d]),
              on: p.map(c => [c, d]), off: off.map(c => [c, d]),
              where: `只看數字 ${d}，比較${unitText(pick)}。位置差一點就對齊了，多出來的是哪一格？`,
              text: `在${unitText(pick)}，${d} 除了 ${names(fin)}（鰭，藍色），都落在 ${unitText(lines)}上。分兩種情況：\n` +
                `① ${d} 在鰭上，${unitName(18 + boxOf(fin[0]))}的其他格就不能是 ${d}。\n` +
                `② ${d} 不在鰭上，這 ${n} 條線的 ${d} 會剛好占滿 ${unitText(lines)}，那裡的其他格也不能是 ${d}。\n兩種情況都排除的格子就能刪。`,
            };
          }
        }
      }
    };
  }

  function wing(xyz) {
    return function* (v, k) {
      const two = [...Array(81).keys()].filter(c => count(k[c]) === 2);
      for (let c = 0; c < 81; c++) {
        if (count(k[c]) !== (xyz ? 3 : 2)) continue;
        for (const [a, b] of combos(two.filter(x => SEES[c][x]), 2)) {
          const z = k[a] & k[b];
          if (count(z) !== 1 || count(k[a] | k[b]) !== 3) continue;
          if (xyz ? (k[a] | k[b]) !== k[c] : k[c] !== ((k[a] | k[b]) & ~z)) continue;
          const d = digits(z)[0];
          const off = [...Array(81).keys()].filter(x => k[x] & z && x !== a && x !== b && x !== c && SEES[a][x] && SEES[b][x] && (!xyz || SEES[c][x]));
          if (!off.length) continue;
          const [x, y] = [digits(k[a] & ~z)[0], digits(k[b] & ~z)[0]];
          yield {
            name: xyz ? 'XYZ-Wing' : 'XY-Wing', cells: [c, a, b], units: [],
            on: [c, a, b].flatMap(q => digits(k[q]).map(e => [q, e])), off: off.map(q => [q, d]),
            where: `以 ${cellName(c)} 為中心，找兩個只有兩個候選數的格子。`,
            text: `中心 ${cellName(c)}：填 ${x} 的話，${cellName(a)} 就是 ${d}；填 ${y} 的話，${cellName(b)} 就是 ${d}` +
              (xyz ? `；不然它自己就是 ${d}` : '') + `。三格之中一定有一格是 ${d}，所以同時看得到${xyz ? '這三格' : '兩翼'}的格子都不能是 ${d}。`,
          };
        }
      }
    };
  }

  function* uniqueRect(v, k) {
    for (let r1 = 0; r1 < 9; r1++) for (let r2 = r1 + 1; r2 < 9; r2++) for (let c1 = 0; c1 < 9; c1++) for (let c2 = c1 + 1; c2 < 9; c2++) {
      const q = [r1 * 9 + c1, r1 * 9 + c2, r2 * 9 + c1, r2 * 9 + c2];
      if (new Set(q.map(boxOf)).size !== 2) continue;
      for (const t of q) {
        const rest = q.filter(c => c !== t), m = k[rest[0]];
        if (count(m) !== 2 || !rest.every(c => k[c] === m) || (k[t] & m) !== m || k[t] === m) continue;
        const ds = digits(m);
        yield {
          name: '唯一矩形', cells: q, units: [], on: rest.flatMap(c => ds.map(d => [c, d])), off: ds.map(d => [t, d]),
          where: `${names(q)} 圍成一個矩形，留意候選數。`,
          text: `${names(rest)} 都只剩 ${list(ds)}。如果 ${cellName(t)} 也是 ${ds[0]} 或 ${ds[1]}，這四格的兩個數字可以互換，題目就會有兩個答案。正規數獨只有一個答案，所以 ${cellName(t)} 不能是這兩個數字。`,
        };
      }
    }
  }

  // 交替推理鏈：從「A 不成立」出發，強鏈與弱鏈交替，走到「B 成立」，得到 A、B 至少一個成立
  function chain(sameDigit, maxNodes) {
    return function* (v, k) {
      const id = (c, d) => c * 9 + d - 1, cOf = n => Math.floor(n / 9), dOf = n => n % 9 + 1;
      const nodes = [], strong = [], weak = [];
      for (let c = 0; c < 81; c++) for (const d of digits(k[c])) nodes.push(id(c, d));
      for (const n of nodes) {
        const c = cOf(n), d = dOf(n);
        const w = PEERS[c].filter(p => k[p] & bit(d)).map(p => id(p, d));
        const s = new Set();
        for (const u of unitsOf(c)) { const p = places(k, u, d); if (p.length === 2) s.add(id(p[0] === c ? p[1] : p[0], d)); }
        if (!sameDigit) {
          const others = digits(k[c]).filter(e => e !== d).map(e => id(c, e));
          w.push(...others);
          if (others.length === 1) s.add(others[0]);
        }
        weak[n] = w; strong[n] = [...s];
      }
      const linked = (a, b) => a !== b && (cOf(a) === cOf(b) || (dOf(a) === dOf(b) && SEES[cOf(a)][cOf(b)]));
      // 從 a 出發找比 best 更短的鏈，找不到就回傳原本的 best
      const search = (a, best) => {
        // 狀態 = 節點*2 + (成立?1:0)
        const from = new Map([[a * 2, -1]]);
        let layer = [a * 2], len = 1;
        while (layer.length && len < (best ? best.path.length : maxNodes + 1)) {
          len++;
          const next = [];
          for (const st of layer) {
            const n = st >> 1, isOn = st & 1;
            for (const m of (isOn ? weak : strong)[n]) {
              const t = m * 2 + (isOn ? 0 : 1);
              if (from.has(t)) continue;
              from.set(t, st); next.push(t);
              if (isOn || (best && len >= best.path.length) || len > maxNodes) continue;
              const off = m === a ? [] : nodes.filter(x => x !== a && x !== m && linked(x, a) && linked(x, m));
              if (m !== a && !off.length) continue;
              const path = [];
              for (let q = t; q !== -1; q = from.get(q)) path.unshift(q >> 1);
              best = { path, off, a, b: m };
            }
          }
          layer = next;
        }
        return best;
      };
      // 先給全盤最短的一條；還要更多時，再列出各起點自己最短的鏈
      const best = nodes.reduce((found, a) => search(a, found), null);
      if (!best) return;
      yield describe(best);
      yield* nodes.map(a => search(a, null)).filter(Boolean).sort((x, y) => x.path.length - y.path.length).map(describe);

      function describe({ path, off, a, b }) {
      const label = n => `${cellName(cOf(n))}=${dOf(n)}`;
      const one = path.every(n => dOf(n) === dOf(path[0]));
      const xy = !one && path.every(n => count(k[cOf(n)]) === 2);
      const inLine = (x, y) => rowOf(cOf(x)) === rowOf(cOf(y)) ? 'r' : colOf(cOf(x)) === colOf(cOf(y)) ? 'c' : 'b';
      let name = one ? 'X 鏈（X-Chain）' : xy ? 'XY 鏈（XY-Chain）' : '交替推理鏈（AIC）';
      if (one && path.length === 4) {
        const e = inLine(path[0], path[1]) + inLine(path[2], path[3]);
        name = e === 'rr' || e === 'cc' ? '摩天樓（Skyscraper）' : e === 'rc' || e === 'cr' ? '雙線風箏（2-String Kite）' : '多寶魚（Turbot Fish）';
      }
      const story = path.map((n, i) => i % 2 ? `${label(n)}` : `${cellName(cOf(n))}≠${dOf(n)}`).join(' → ');
      const base = {
        name, units: [], cells: [...new Set(path.map(cOf))], on: path.map(n => [cOf(n), dOf(n)]), off: off.map(n => [cOf(n), dOf(n)]),
        chain: path.map(n => [cOf(n), dOf(n)]),
        where: one ? `只看數字 ${dOf(a)}，從 ${cellName(cOf(a))} 開始推。` : `從 ${cellName(cOf(a))} 的 ${dOf(a)} 開始推一條鏈。`,
      };
      if (a === b) return { ...base, set: [cOf(a), dOf(a)], off: [], text: `假設 ${cellName(cOf(a))} 不是 ${dOf(a)}：${story}。繞一圈反而推出它就是 ${dOf(a)}，所以 ${cellName(cOf(a))} 一定是 ${dOf(a)}。` };
      return { ...base, text: `假設 ${cellName(cOf(a))} 不是 ${dOf(a)}：${story}。所以「${label(a)}」和「${label(b)}」至少有一個成立，兩邊都會影響到的候選數就不可能成立。` };
      }
    };
  }

  // 反證：假設某候選數成立，只用唯一餘數與摒除往下推，推到矛盾就刪掉它
  function* contradiction(v, k) {
    const found = [];
    for (let c = 0; c < 81; c++) for (const d of digits(k[c])) {
      const r = refute(k, c, d);
      if (r) found.push({ ...r, c, d });
    }
    found.sort((a, b) => a.steps.length - b.steps.length);
    for (const { c, d, steps, end } of found) yield {
      name: '反證法（假設推到矛盾）', cells: [...new Set([c, ...steps.map(s => s[0])])], units: end.unit === undefined ? [] : [end.unit],
      on: steps.map(s => [s[0], s[1]]), off: [[c, d]],
      where: `試著假設 ${cellName(c)} 是 ${d}，看會發生什麼事。`,
      text: `假設 ${cellName(c)} 是 ${d}，會依序推出 ${steps.map(s => `${cellName(s[0])}=${s[1]}`).join(' → ')}，接著${end.text}，產生矛盾。`,
    };
  }
  function refute(k0, c0, d0) {
    const k = k0.slice(), done = new Map(), cause = new Map(), steps = [];
    const key = (c, d) => c * 9 + d - 1;
    const queue = [[c0, d0, []]];
    const depsCell = (c, keep) => digits(k0[c]).filter(d => d !== keep).map(d => cause.get(key(c, d)));
    const depsUnit = (u, d, keep) => UNITS[u].filter(c => c !== keep && k0[c] & bit(d)).map(c => cause.get(key(c, d)));
    const finish = (deps, end) => {
      const need = new Set(), walk = i => { if (i === undefined || need.has(i)) return; need.add(i); steps[i][2].forEach(walk); };
      deps.forEach(walk); need.add(0);
      return { steps: [...need].sort((a, b) => a - b).map(i => steps[i]), end };
    };
    while (queue.length) {
      const [c, d, deps] = queue.shift();
      if (done.has(c)) continue;
      const i = steps.length;
      steps.push([c, d, deps]); done.set(c, d);
      const touched = [];
      const kill = (x, e) => { if (k[x] & bit(e)) { k[x] &= ~bit(e); cause.set(key(x, e), i); touched.push([x, e]); } };
      digits(k[c]).forEach(e => e !== d && kill(c, e));
      PEERS[c].forEach(p => kill(p, d));
      for (const [x, e] of touched) {
        if (!k[x]) return finish(depsCell(x), { text: `${cellName(x)} 沒有數字可以填` });
        for (const u of unitsOf(x)) {
          const p = places(k, u, e);
          if (!p.length) return finish(depsUnit(u, e), { unit: u, text: `${unitName(u)}沒有位置放 ${e}` });
          if (p.length === 1 && !done.has(p[0])) queue.push([p[0], e, depsUnit(u, e, p[0])]);
        }
        if (count(k[x]) === 1 && !done.has(x)) { const e2 = digits(k[x])[0]; queue.push([x, e2, depsCell(x, e2)]); }
      }
    }
    return null;
  }

  const BOXES = [...Array(9).keys()].map(i => 18 + i), LINES = [...Array(18).keys()];
  // 由易到難；提示永遠給目前盤面上最簡單的那一步
  const TECHNIQUES = [
    ['基礎', fullHouse], ['基礎', hiddenSingle(BOXES)], ['基礎', hiddenSingle(LINES)], ['基礎', nakedSingle],
    ['中階', locked], ['中階', nakedSet(2)], ['中階', hiddenSet(2)], ['中階', nakedSet(3)], ['中階', hiddenSet(3)],
    ['進階', fish(2)], ['進階', chain(true, 4)], ['進階', wing(false)], ['進階', wing(true)], ['進階', uniqueRect],
    ['進階', finned(2)], ['進階', fish(3)], ['進階', finned(3)], ['進階', nakedSet(4)], ['進階', hiddenSet(4)], ['進階', fish(4)],
    ['高階', chain(true, 12)], ['高階', chain(false, 16)], ['高階', contradiction],
  ];

  function findStep(v, k) {
    for (const [i, [level, find]] of TECHNIQUES.entries()) for (const s of find(v, k)) return { ...s, level, rank: i };
    return null;
  }

  // 兩步互不相干：用到的空格不重疊，而且做了其中一步不會動到另一步依據的候選數
  const cellsOf = (v, s) => [...s.cells.filter(c => !v[c]), ...s.off.map(x => x[0])];
  const usesOf = s => [...s.on, ...s.off];
  const removes = (s, [c, d]) => s.set
    ? (c === s.set[0] ? d !== s.set[1] : d === s.set[1] && SEES[c][s.set[0]])
    : s.off.some(x => x[0] === c && x[1] === d);
  const unrelated = (v, a, b) => {
    const mine = cellsOf(v, a);
    return !cellsOf(v, b).some(c => mine.includes(c)) && !usesOf(b).some(x => removes(a, x)) && !usesOf(a).some(x => removes(b, x));
  };

  // v 盤面、sol 答案、elim 已證明可刪的候選數、notes 玩家筆記、max 最多幾個提示。
  // steps 由易到難：第一個是最簡單的下一步，其餘是和前面都不相干、可以同時進行的推理。
  // 玩家筆記裡早就刪掉的東西不重複提示，直接當作已完成再往下找。
  function hints(v, sol, elim, notes, max = 6) {
    const wrong = v.flatMap((x, c) => x && x !== sol[c] ? [c] : []);
    if (wrong.length) return { wrong, elim, steps: [] };
    elim = elim.slice();
    const base = candidates(v);
    search: for (;;) {
      const k = base.map((m, c) => m & ~elim[c]), steps = [];
      for (const [rank, [level, find]] of TECHNIQUES.entries()) {
        if (find === contradiction && steps.length) break; // 反證法是最後手段，有別的路就不給
        for (const s of find(v, k)) {
          const step = { ...s, level, rank };
          if (!s.set) {
            const news = s.off.filter(([c, d]) => !notes[c] || notes[c] & bit(d));
            if (!news.length) {
              if (steps.length) continue;
              s.off.forEach(([c, d]) => (elim[c] |= bit(d)));
              continue search;
            }
            // 一次只走一小步：只刪一個候選數，其餘留給下一次提示
            const [c, d] = news[0];
            step.off = [news[0]];
            step.text += `因此 ${cellName(c)} 不能是 ${d}，刪掉這個可能。`;
          }
          if (steps.every(x => unrelated(v, x, step))) steps.push(step);
          if (steps.length === max) return { steps, elim, k };
        }
      }
      return { steps, elim, k };
    }
  }

  return { bit, count, digits, candidates, solve, findStep, hints, PEERS, UNITS, unitsOf, rowOf, colOf, boxOf, cellName };
})();
if (typeof module !== 'undefined') module.exports = Sudoku;
