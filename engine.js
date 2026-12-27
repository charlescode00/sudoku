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
  const pairsOf = (k, d) => UNITS.flatMap((_, u) => { const p = places(k, u, d); return p.length === 2 ? [[p[0], p[1], u]] : []; }); // 剛好剩 2 格的地方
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
        if (count(m) !== 2 || !rest.every(c => k[c] === m) || !(k[t] & m) || !(k[t] & ~m)) continue; // 先刪掉其中一個數字後，另一個仍然成立
        const ds = digits(m);
        yield {
          name: '唯一矩形', cells: q, units: [], on: rest.flatMap(c => ds.map(d => [c, d])), off: digits(k[t] & m).map(d => [t, d]),
          where: `${names(q)} 圍成一個矩形，留意候選數。`,
          text: `${names(rest)} 都只剩 ${list(ds)}。如果 ${cellName(t)} 也是 ${ds[0]} 或 ${ds[1]}，這四格的兩個數字可以互換，題目就會有兩個答案。正規數獨只有一個答案，所以 ${cellName(t)} 不能是這兩個數字。`,
        };
      }
    }
  }

  // 唯一矩形的另外兩型：兩格只剩 a、b，另外兩格多了別的數字
  function* uniqueRectRoof(v, k) {
    for (let r1 = 0; r1 < 9; r1++) for (let r2 = 0; r2 < 9; r2++) for (let c1 = 0; c1 < 9; c1++) for (let c2 = 0; c2 < 9; c2++) {
      if (r1 === r2 || c1 === c2) continue;
      // 底 (f1,f2) 和頂 (t1,t2) 各在一條線上：r1 < r2 或 c1 < c2 決定方向，避免重複
      for (const [f1, f2, t1, t2] of [...(c1 < c2 ? [[r1 * 9 + c1, r1 * 9 + c2, r2 * 9 + c1, r2 * 9 + c2]] : []), ...(r1 < r2 ? [[r1 * 9 + c1, r2 * 9 + c1, r1 * 9 + c2, r2 * 9 + c2]] : [])]) {
        const m = k[f1], q = [f1, f2, t1, t2];
        if (count(m) !== 2 || k[f2] !== m || [t1, t2].some(c => !(k[c] & m) || !(k[c] & ~m)) || new Set(q.map(boxOf)).size !== 2) continue;
        const ds = digits(m), extra = (k[t1] | k[t2]) & ~m;
        const base = { name: '唯一矩形', cells: q, units: [], where: `${names(q)} 圍成一個矩形，留意候選數。` };
        const rule = `${names(q)} 圍成矩形，如果四格都只剩 ${list(ds)}，兩個數字可以互換，題目就會有兩個答案。`;
        if (count(extra) === 1 && k[t1] === k[t2] && (k[t1] & m) === m) {
          const x = digits(extra)[0], off = PEERS[t1].filter(c => SEES[t2][c] && k[c] & extra);
          if (off.length) yield { ...base, on: [[t1, x], [t2, x]], off: off.map(c => [c, x]), text: `${rule}所以 ${names([t1, t2])} 至少有一格是多出來的 ${x}，同時看得到這兩格的格子都不能是 ${x}。` };
        }
        for (const u of unitsOf(t1).filter(u => unitsOf(t2).includes(u))) for (const [a, b] of [ds, [ds[1], ds[0]]]) {
          const off = [t1, t2].filter(c => k[c] & bit(b)); // 其中一格先刪掉 b 之後，另一格仍然成立
          if (!off.length || ![t1, t2].every(c => k[c] & bit(a)) || places(k, u, a).length !== 2) continue;
          yield {
            ...base, units: [u], on: [[t1, a], [t2, a]], off: off.map(c => [c, b]),
            text: `${rule}${unitName(u)}的 ${a} 只能放在 ${names([t1, t2])}，其中一格一定是 ${a}。如果另一格是 ${b}，就會變成可以互換的局面，所以這兩格都不能是 ${b}。`,
          };
        }
      }
    }
  }

  // BUG+1：全盤只有一格剩 3 個候選數，其他空格都剩 2 個
  function* bugPlusOne(v, k) {
    const open = [...Array(81).keys()].filter(c => !v[c]), three = open.filter(c => count(k[c]) !== 2);
    if (three.length !== 1 || count(k[three[0]]) !== 3) return;
    const c = three[0], d = digits(k[c]).find(x => unitsOf(c).every(u => places(k, u, x).length === 3));
    if (!d) return;
    // 拿掉這個數字後，每個數字在每個單位都剛好剩 2 格，才是會有兩個答案的局面
    for (let u = 0; u < 27; u++) for (let x = 1; x <= 9; x++) {
      const n = places(k, u, x).length - (x === d && unitsOf(c).includes(u) ? 1 : 0);
      if (n && n !== 2) return;
    }
    yield { ...placed('BUG+1（全雙值）', c, d, `除了 ${cellName(c)}，每個空格都剛好剩 2 個候選數。${cellName(c)} 如果不是 ${d}，全盤就會變成每個數字都成對、可以整批互換的局面，題目不會只有一個答案。所以 ${cellName(c)} 是 ${d}。`, [], '數一數每個空格剩幾個候選數，只有一格和別人不一樣。') };
  }

  // W-Wing：兩格剩同樣的 x、y，中間有一條線的 x 剛好剩 2 格，各被其中一格看到
  function* wWing(v, k) {
    const two = [...Array(81).keys()].filter(c => count(k[c]) === 2);
    for (const [a, b] of combos(two, 2)) {
      if (k[a] !== k[b] || SEES[a][b]) continue;
      const ds = digits(k[a]);
      for (const [x, y] of [ds, [ds[1], ds[0]]]) {
        const off = PEERS[a].filter(c => SEES[b][c] && k[c] & bit(y));
        if (!off.length) continue;
        for (const [p, q, u] of pairsOf(k, x)) for (const [s, t] of [[p, q], [q, p]]) {
          if ([s, t].some(c => c === a || c === b) || !SEES[a][s] || !SEES[b][t]) continue;
          yield {
            name: 'W-Wing', cells: [a, s, t, b], units: [u], on: [[a, x], [a, y], [s, x], [t, x], [b, x], [b, y]], off: off.map(c => [c, y]),
            where: `${names([a, b])} 都只剩 ${list(ds)}，看看有沒有一條線把它們連起來。`,
            text: `${names([a, b])} 都只剩 ${list(ds)}。${unitName(u)}的 ${x} 只能放在 ${names([s, t])}：在 ${cellName(s)} 的話，${cellName(a)} 就是 ${y}；在 ${cellName(t)} 的話，${cellName(b)} 就是 ${y}。所以 ${names([a, b])} 至少有一格是 ${y}，同時看得到這兩格的格子都不能是 ${y}。`,
          };
        }
      }
    }
  }

  // 空矩形：一宮裡某數字排成十字（一列加一行），配上宮外剛好剩 2 格的一條線
  function* emptyRect(v, k) {
    for (let d = 1; d <= 9; d++) for (let box = 18; box < 27; box++) {
      const p = places(k, box, d);
      if (p.length < 3) continue;
      for (const r of new Set(p.map(rowOf))) for (const l of new Set(p.map(colOf))) {
        if (!p.every(c => rowOf(c) === r || colOf(c) === l) || p.every(c => rowOf(c) === r) || p.every(c => colOf(c) === l)) continue;
        for (const [arm, stem] of [[r, 9 + l], [9 + l, r]]) for (const [x, y, u] of pairsOf(k, d)) for (const [s, t] of [[x, y], [y, x]]) {
          // s 在十字的一臂上，t 和要刪的格子在另一條平行線上，要刪的格子又在另一臂上
          if (u >= 18 || boxOf(s) === box - 18 || boxOf(t) === box - 18 || !UNITS[arm].includes(s) || UNITS[arm].includes(t) || UNITS[stem].includes(t)) continue;
          const c = UNITS[stem].find(c => arm < 9 ? rowOf(c) === rowOf(t) : colOf(c) === colOf(t));
          if (boxOf(c) === box - 18 || c === t || !(k[c] & bit(d))) continue;
          yield {
            name: '空矩形（Empty Rectangle）', cells: [...p, s, t], units: [box, u], on: [...p, s, t].map(c => [c, d]), off: [[c, d]],
            where: `只看數字 ${d}，注意${unitName(box)}：它的位置排成十字。`,
            text: `${unitName(u)}的 ${d} 只能放在 ${names([s, t])}。\n① 在 ${cellName(t)}：${cellName(c)} 看得到它，不能是 ${d}。\n② 在 ${cellName(s)}：${unitName(box)}的 ${d} 不能再放${unitName(arm)}，只能放${unitName(stem)}，${cellName(c)} 也就不能是 ${d}。`,
          };
        }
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
      const inLine = (x, y) => rowOf(cOf(x)) === rowOf(cOf(y)) ? 'r' : colOf(cOf(x)) === colOf(cOf(y)) ? 'c' : 'b';
      const shapeOf = path => { const a = inLine(path[0], path[1]), b = inLine(path[2], path[3]); return a === 'b' || b === 'b' ? 2 : a === b ? 0 : 1; };
      const linked = (a, b) => a !== b && (cOf(a) === cOf(b) || (dOf(a) === dOf(b) && SEES[cOf(a)][cOf(b)]));
      // 從每個起點走遍所有鏈，短的優先；結論已經被更短的鏈講過的就不再列
      const found = [];
      for (const a of nodes) {
        const from = new Map([[a * 2, -1]]); // 狀態 = 節點*2 + (成立?1:0)
        let layer = [a * 2];
        for (let len = 2; layer.length && len <= maxNodes; len++) {
          const next = [];
          for (const st of layer) {
            const isOn = st & 1;
            for (const m of (isOn ? weak : strong)[st >> 1]) {
              const t = m * 2 + (isOn ? 0 : 1);
              if (from.has(t)) continue;
              from.set(t, st); next.push(t);
              if (isOn) continue;
              const off = m === a ? [] : nodes.filter(x => x !== a && x !== m && linked(x, a) && linked(x, m));
              if (m === a || off.length) found.push({ a, b: m, off, len, t, from });
            }
          }
          layer = next;
        }
      }
      const told = new Set();
      for (const x of found) {
        x.path = [];
        for (let q = x.t; q !== -1; q = x.from.get(q)) x.path.unshift(q >> 1);
        x.ease = sameDigit ? (x.len === 4 ? shapeOf(x.path) : 0) : x.path.every(n => count(k[cOf(n)]) === 2) ? 0 : 1;
      }
      // 一樣長時，好認的形狀優先：摩天樓、雙線風箏、多寶魚；XY 鏈先於一般的鏈
      for (const x of found.sort((p, q) => p.len - q.len || p.ease - q.ease)) {
        const ends = x.a === x.b ? [-1 - x.a] : x.off;
        if (maxNodes > 4 && ends.every(n => told.has(n))) continue; // 四格的形狀好認，全部列出，由 hints 判斷要不要省略
        ends.forEach(n => told.add(n));
        yield describe(x);
      }

      function describe({ path, off, a, b }) {
      const label = n => `${cellName(cOf(n))}=${dOf(n)}`;
      const one = path.every(n => dOf(n) === dOf(path[0]));
      const xy = !one && path.every(n => count(k[cOf(n)]) === 2);
      let name = one ? 'X 鏈（X-Chain）' : xy ? 'XY 鏈（XY-Chain）' : '交替推理鏈（AIC）';
      if (one && path.length === 4) name = ['摩天樓（Skyscraper）', '雙線風箏（2-String Kite）', '多寶魚（Turbot Fish）'][shapeOf(path)];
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

  // 染色法：沿著「剛好剩 2 格」的地方連線，相鄰兩格塗不同色。每個提示只畫出用得到的那一段，短的優先
  function coloring(maxNodes) {
    return function* (v, k) {
      const found = [];
      for (let d = 1; d <= 9; d++) {
        const ties = pairsOf(k, d);
        for (const start of new Set(ties.flatMap(t => [t[0], t[1]]))) {
          const from = new Map([[start, null]]), queue = [start];
          for (const a of queue) for (const [x, y, u] of ties) {
            const b = x === a ? y : y === a ? x : -1;
            if (b >= 0 && !from.has(b)) { from.set(b, [a, u]); queue.push(b); }
          }
          for (const b of queue) {
            if (b <= start) continue;
            const path = [b], links = [];
            for (let p = from.get(b); p; p = from.get(p[0])) { links.unshift([p[0], path[0], p[1]]); path.unshift(p[0]); }
            if (path.length < 3 || path.length > maxNodes) continue;
            const clash = path.length % 2 === 1, evens = path.filter((_, i) => i % 2 === 0);
            const off = clash ? (SEES[start][b] ? evens : []) : PEERS[start].filter(c => SEES[b][c] && k[c] & bit(d)); // 路上的格子同時看得到兩端時也能刪
            if (off.length) found.push({ d, path, links, off, clash });
          }
        }
      }
      found.sort((a, b) => a.path.length - b.path.length);
      for (const { d, path, links, off, clash } of found) {
        const [a, b] = [path[0], path[path.length - 1]], color = new Map(path.map((c, i) => [c, i % 2]));
        yield {
          name: '染色法', d, color, links, cells: path, units: [], on: path.map(c => [c, d]), off: off.map(c => [c, d]),
          where: `只看數字 ${d}。找出剛好剩 2 格的列、行、宮，這兩格必定一個是 ${d}、一個不是，把它們塗成不同色，再一路連下去。`,
          text: `從 ${cellName(a)} 塗藍開始：\n${links.map(([, q, u], i) => `${unitName(u)}只剩 ${names(links[i].slice(0, 2))}，${cellName(q)} 塗${i % 2 ? '藍' : '橘'}`).join('\n')}\n`
            + (clash ? `${names([a, b])} 都是藍色，卻互相看得到，不可能都是 ${d}，所以藍色全都不是 ${d}。`
              : `一定有一種顏色全是 ${d}，所以 ${cellName(a)}（藍）和 ${cellName(b)}（橘）必有一個是 ${d}，同時看得到這兩格的格子都不能是 ${d}。`) + shape(path, links),
        };
      }
    };
  }
  // 四格的染色就是這些有名字的形狀
  const shape = (path, links) => {
    if (path.length !== 4) return '';
    const [a, b] = [links[0][2], links[2][2]].map(u => Math.floor(u / 9));
    return a === 2 || b === 2 ? '' : `（這個形狀也叫${a === b ? '摩天樓' : '雙線風箏'}。）`;
  };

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
  // 照人眼好不好觀察排：先看單一格子和一條線，再看只盯一個數字的形狀，再看只剩兩個候選數的格子，最後才是長鏈。
  // 顯性組一眼看得到，所以排在同大小的隱性組和更大的組前面；提示照這個順序列出
  const TECHNIQUES = [
    ['基礎', fullHouse], ['基礎', hiddenSingle(BOXES)], ['基礎', hiddenSingle(LINES)], ['基礎', nakedSingle],
    ['中階', locked], ['中階', nakedSet(2)], ['中階', hiddenSet(2)], ['中階', nakedSet(3)],
    ['進階', bugPlusOne], ['進階', fish(2)], ['進階', coloring(6)], ['進階', chain(true, 4)], ['進階', uniqueRect], ['進階', uniqueRectRoof],
    ['進階', wing(false)], ['進階', hiddenSet(3)], ['進階', wing(true)], ['進階', wWing], ['進階', emptyRect], ['進階', nakedSet(4)],
    ['進階', finned(2)], ['進階', fish(3)], ['進階', coloring(81)], ['進階', finned(3)], ['進階', hiddenSet(4)], ['進階', fish(4)],
    ['高階', chain(true, 12)], ['高階', chain(false, 16)], ['高階', contradiction],
  ];

  // ── 技巧練習 ─────────────────────────────────────────────
  // XY 鏈：一路走只剩兩個候選數的格子，頭尾是同一個數字。三格的就是 XY-Wing，這裡只找四格以上
  function* xyChain(v, k) {
    const two = [...Array(81).keys()].filter(c => count(k[c]) === 2), found = [];
    for (const a of two) for (const z of digits(k[a])) {
      const first = [a, digits(k[a] & ~bit(z))[0]], from = new Map([[first.join(), null]]), queue = [[...first, 1]];
      for (const [c, x, len] of queue) for (const b of two) {
        if (!SEES[c][b] || !(k[b] & bit(x)) || b === a) continue;
        const y = digits(k[b] & ~bit(x))[0], id = [b, y].join();
        if (from.has(id)) continue;
        from.set(id, [c, x].join()); queue.push([b, y, len + 1]);
        if (y !== z || len < 3 || b < a) continue;
        const off = PEERS[a].filter(q => SEES[b][q] && k[q] & bit(z));
        if (!off.length) continue;
        const path = [];
        for (let q = id; q; q = from.get(q)) path.unshift(+q.split(',')[0]);
        if (new Set(path).size === path.length) found.push({ path, z, off });
      }
    }
    found.sort((p, q) => p.path.length - q.path.length);
    for (const { path, z, off } of found) {
      let d = z;
      const nodes = path.flatMap(c => { const other = digits(k[c] & ~bit(d))[0], pair = [[c, d], [c, other]]; d = other; return pair; });
      const [a, b] = [path[0], path[path.length - 1]];
      yield {
        name: 'XY 鏈（XY-Chain）', units: [], cells: path, on: nodes, off: off.map(c => [c, z]), chain: nodes,
        where: `從 ${cellName(a)} 的 ${z} 開始，只走剩兩個候選數的格子。`,
        text: `假設 ${cellName(a)} 不是 ${z}：${path.map((c, i) => `${cellName(c)}=${nodes[i * 2 + 1][1]}`).join(' → ')}。所以 ${cellName(a)} 和 ${cellName(b)} 至少有一格是 ${z}，同時看得到這兩格的格子都不能是 ${z}。`,
      };
    }
  }

  // 只留下符合條件的步驟；beyond 再扣掉更簡單的形狀就能刪的候選數，避免練到別的技巧
  const only = (find, ok) => function* (v, k) { for (const s of find(v, k)) if (ok(s)) yield s; };
  const beyond = (find, ...simpler) => function* (v, k) {
    const told = new Set(simpler.flatMap(f => [...f(v, k)].flatMap(s => s.off.map(String))));
    for (const s of find(v, k)) { const off = s.off.filter(x => !told.has(String(x))); if (off.length) yield { ...s, off }; }
  };
  const BASIC = [locked, nakedSet(2), hiddenSet(2), nakedSet(3)];
  // 每項：name 名稱、level 難度、easier 輪到它之前先用完的技巧、find 找出盤面上的這個技巧
  const DRILLS = {
    locked: { name: '區塊摒除', level: '中階', easier: [], find: locked },
    pair: { name: '顯性數對', level: '中階', easier: BASIC.slice(0, 1), find: nakedSet(2) },
    hpair: { name: '隱性數對', level: '中階', easier: BASIC.slice(0, 2), find: hiddenSet(2) },
    triple: { name: '顯性三數組', level: '中階', easier: BASIC.slice(0, 3), find: nakedSet(3) },
    htriple: { name: '隱性三數組', level: '進階', easier: BASIC, find: hiddenSet(3) },
    xwing: { name: 'X-Wing', level: '進階', easier: BASIC, find: fish(2) },
    finx: { name: '帶鰭 X-Wing', level: '進階', easier: BASIC, find: beyond(finned(2), fish(2)) },
    sword: { name: '劍魚', level: '進階', easier: BASIC, find: beyond(fish(3), fish(2)) },
    finsword: { name: '帶鰭劍魚', level: '進階', easier: BASIC, find: beyond(finned(3), fish(2), finned(2), fish(3)) },
    sky: { name: '摩天樓', level: '進階', easier: BASIC, find: only(chain(true, 4), s => s.name.startsWith('摩天樓')) },
    kite: { name: '雙線風箏', level: '進階', easier: BASIC, find: only(chain(true, 4), s => s.name.startsWith('雙線風箏')) },
    empty: { name: '空矩形', level: '進階', easier: BASIC, find: emptyRect },
    color: { name: '染色法', level: '進階', easier: BASIC, find: beyond(only(coloring(81), s => s.cells.length > 4), coloring(4)) },
    rect: { name: '唯一矩形', level: '進階', easier: BASIC, find: function* (v, k) { yield* uniqueRect(v, k); yield* uniqueRectRoof(v, k); } },
    xy: { name: 'XY-Wing', level: '進階', easier: BASIC, find: wing(false) },
    xyz: { name: 'XYZ-Wing', level: '進階', easier: BASIC, find: wing(true) },
    w: { name: 'W-Wing', level: '進階', easier: BASIC, find: wWing },
    xychain: { name: 'XY 鏈', level: '高階', easier: BASIC, find: beyond(xyChain, wing(false)) },
  };
  // 目前盤面上有幾處這個技巧，算法和 hints 省略重複的規則一致，所以數字會等於提示列出的頁數
  function drillSpots(drill, v, k) {
    const { level, find } = DRILLS[drill], told = new Set(), covers = [];
    let n = 0;
    for (const s of [...find(v, k)].sort((a, b) => level === '進階' ? b.off.length - a.off.length : 0)) {
      const off = s.set ? ['填 ' + s.set] : s.off.map(String); // 有些形狀繞一圈就能直接填
      if (level === '高階' ? off.every(x => told.has(x)) : covers.some(m => off.every(x => m.has(x)))) continue;
      n++; covers.push(new Set(off)); off.forEach(x => told.add(x));
    }
    return n;
  }
  // 玩家眼中的候選數：扣掉提示已排除的和玩家刪掉的；漏掉答案的那格不採信筆記
  const view = (v, sol, elim, notes) => candidates(v).map((m, c) => m & ~elim[c] & (notes[c] & bit(sol[c]) ? notes[c] : ALL));

  function findStep(v, k) {
    for (const [i, [level, find]] of TECHNIQUES.entries()) for (const s of find(v, k)) return { ...s, level, rank: i };
    return null;
  }

  // v 盤面、sol 答案、elim 已證明可刪的候選數、notes 玩家筆記。
  // steps 列出目前盤面上所有能走的下一步，由好觀察到難觀察。
  // 候選數以玩家筆記為準（漏掉答案的那格除外），所以提示和畫面一致，玩家刪掉的也不會重複提示。
  // drill：練習中的技巧，排在最前面
  function hints(v, sol, elim, notes, drill) {
    const wrong = v.flatMap((x, c) => x && x !== sol[c] ? [c] : []);
    if (wrong.length) return { wrong, elim, steps: [] };
    const base = candidates(v);
    const k = view(v, sol, elim, notes);
    const order = [...TECHNIQUES.entries()];
    if (DRILLS[drill]) order.unshift([-1, [DRILLS[drill].level, DRILLS[drill].find]]);
    const steps = [], covers = [], told = new Set(), key = ([c, d]) => c * 10 + d;
    for (const [rank, [level, find]] of order) {
      if (find === contradiction && steps.length) break; // 反證法是最後手段，有別的路就不給
      // 同一招裡刪得多的先列
      for (const s of [...find(v, k)].sort((a, b) => level === '進階' ? b.off.length - a.off.length : 0)) {
        const useful = s.off.filter(x => !told.has(-key([x[0], sol[x[0]]]))), fresh = useful.filter(x => !told.has(key(x)));
        // 看得出形狀的技巧：只有前面某一個推理已經涵蓋它全部的結論時才省略；長鏈則是結論都講過就省略，免得洗版
        const cover = useful.map(key);
        if (!s.set && (level === '高階' ? !fresh.length : !cover.length || covers.some(m => cover.every(x => m.has(x))))) continue;
        const ends = s.set ? [-key(s.set)] : fresh.length ? fresh : useful;
        if (s.set && told.has(ends[0])) continue;
        if (!s.set) covers.push(new Set(s.off.map(key)));
        const step = { ...s, level, rank };
        if (s.set) told.add(ends[0]);
        else {
          // 一次只走一小步：只刪一個候選數，其餘留給下一次提示
          s.off.forEach(x => told.add(key(x)));
          const [c, d] = ends[0];
          step.off = [ends[0]];
          step.text += `因此 ${cellName(c)} 不能是 ${d}，刪掉這個可能。`;
        }
        steps.push(step);
      }
    }
    return { steps, elim: base.map((m, c) => m & ~k[c]), k };
  }

  // ── 一鍵染色 ─────────────────────────────────────────────
  // 只看一個數字：某列、某行或某宮剛好剩 2 格時，兩格必定一真一假，塗成不同色並一路連下去。
  // 回傳每一組：d 數字、color 格→0/1、links 連線 [從, 到, 單位]、off 可刪的格、clash 同色卻互相看得到的兩格
  function colorings(k) {
    const out = [];
    for (let d = 1; d <= 9; d++) {
      const ties = pairsOf(k, d);
      const seen = new Set();
      for (const [start] of ties) {
        if (seen.has(start)) continue;
        const color = new Map([[start, 0]]), links = [], queue = [start];
        for (const a of queue) for (const [x, y, u] of ties) {
          const b = x === a ? y : y === a ? x : -1;
          if (b < 0 || color.has(b)) continue;
          color.set(b, 1 - color.get(a)); links.push([a, b, u]); queue.push(b);
        }
        queue.forEach(c => seen.add(c));
        if (queue.length < 3) continue; // 只有一對，連不起來
        const clash = combos(queue, 2).find(([a, b]) => color.get(a) === color.get(b) && SEES[a][b]);
        const off = clash ? queue.filter(c => color.get(c) === color.get(clash[0]))
          : k.flatMap((m, c) => m & bit(d) && !color.has(c) && [0, 1].every(x => queue.some(q => color.get(q) === x && SEES[c][q])) ? [c] : []);
        out.push({ d, color, links, off, clash });
      }
    }
    return out;
  }

  return { bit, count, digits, candidates, solve, findStep, hints, view, DRILLS, drillSpots, colorings, unitName, PEERS, UNITS, unitsOf, rowOf, colOf, boxOf, cellName };
})();
if (typeof module !== 'undefined') module.exports = Sudoku;
