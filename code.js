// 存檔代碼：把一局壓成一串文字，例如 SD1.xxxx。貼回來就能還原題目、已填數字、筆記、用時和錯誤次數。
// 內容逐位元寫入再轉成 base64url，最前面 16 位元是檢查碼，少貼或貼錯會被擋下。
const SaveCode = (() => {
  const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', LEVELS = ['easy', 'medium', 'hard', 'expert'];
  const check = s => { let h = 0x1d0f; for (const c of s) h = (Math.imul(h, 33) ^ c.charCodeAt(0)) & 0xffff; return h; };

  function encode(g) {
    let bits = '';
    const put = (x, n) => { bits += Math.max(0, Math.min(x, 2 ** n - 1)).toString(2).padStart(n, '0'); };
    const cand = Sudoku.candidates(g.v);
    put(Math.max(0, LEVELS.indexOf(g.lv)), 2); put(g.t, 20); put(g.miss, 10);
    for (let c = 0; c < 81; c++) {
      put(g.p[c] === '0' ? 0 : 1, 1); put(g.v[c], 4);
      if (g.v[c]) continue;
      const gone = g.e[c] & cand[c]; // 由提示排除、但同列行宮看不出來的候選數
      put(gone ? 1 : 0, 1); if (gone) put(gone, 9);
      // 筆記：0 沒寫、10 跟智慧筆記一樣、11 自己寫的
      if (!g.n[c]) put(0, 1); else if (g.n[c] === (cand[c] & ~gone)) put(2, 2); else { put(3, 2); put(g.n[c], 9); }
    }
    bits = check(bits).toString(2).padStart(16, '0') + bits;
    return 'SD1.' + bits.match(/.{1,6}/g).map(b => ABC[parseInt(b.padEnd(6, '0'), 2)]).join('');
  }

  function parse(code) {
    const all = [...code].map(c => ABC.indexOf(c).toString(2).padStart(6, '0')).join('');
    let at = 16;
    const get = n => { if (at + n > all.length) throw new Error('short'); const x = parseInt(all.slice(at, at + n), 2); at += n; return x; };
    const g = { lv: LEVELS[get(2)], t: get(20), miss: get(10), p: '', v: [], n: [], e: [] }, auto = [];
    for (let c = 0; c < 81; c++) {
      const given = get(1), d = get(4);
      if (d > 9 || (given && !d)) throw new Error('digit');
      g.p += given ? d : '0'; g.v.push(d); g.e.push(0); g.n.push(0);
      if (d) continue;
      if (get(1)) g.e[c] = get(9);
      if (get(1)) { if (get(1)) g.n[c] = get(9); else auto.push(c); }
    }
    if (check(all.slice(16, at)) !== parseInt(all.slice(0, 16), 2) || all.length - at >= 6) throw new Error('check');
    const cand = Sudoku.candidates(g.v);
    auto.forEach(c => { g.n[c] = cand[c] & ~g.e[c]; });
    return g;
  }

  // 容許前後夾帶文字，或被聊天軟體斷行；讀不出來回傳 null
  function decode(text) {
    for (const s of [text, text.replace(/\s+/g, '')]) {
      const m = /SD1\.([\w-]+)/.exec(s);
      if (m) try { return parse(m[1]); } catch {}
    }
    return null;
  }
  return { encode, decode };
})();
if (typeof module !== 'undefined') module.exports = SaveCode;
