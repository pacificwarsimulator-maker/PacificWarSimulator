// シード付き乱数（mulberry32）。同じシードからは同じ乱数列が得られ、バグ再現・リプレイ検証に使える。
// 内部状態は getState/setState でセーブへ保存・復元できる（ターン途中の操作結果を
// セーブ＆ロードで引き直せないようにするため。2026-12-20）。
(function(global) {
  let state = (Date.now() ^ 0x9e3779b9) >>> 0;
  function setSeed(seed) { state = (Number(seed) || 0) >>> 0; if (!state) state = 0x9e3779b9; }
  function getState() { return state >>> 0; }
  // 保存済み内部状態の復元。0 も正規の状態としてそのまま受ける
  // （setSeed の 0→定数置換とは別物）。数値でない値は受け付けない。
  function setState(saved) {
    const n = typeof saved === 'string' && saved.trim() !== '' ? Number(saved) : saved;
    if (!Number.isFinite(n)) return false;
    state = Math.floor(n) >>> 0;
    return true;
  }
  function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  // 各モジュールの rngRandom はこれを参照する（同一定義の再実装禁止）。
  // rng.js は両ページとも必須読込のため Math.random フォールバックは置かない。
  const randomOrFallback = random;
  global.SolomonRng = { setSeed, random, randomOrFallback, getState, setState };
})(window);
