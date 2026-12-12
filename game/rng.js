// シード付き乱数（mulberry32）。同じシードからは同じ乱数列が得られ、バグ再現・リプレイ検証に使える。
(function(global) {
  let state = (Date.now() ^ 0x9e3779b9) >>> 0;
  function setSeed(seed) { state = (Number(seed) || 0) >>> 0; if (!state) state = 0x9e3779b9; }
  function getSeed() { return state; }
  function random() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  global.SolomonRng = { setSeed, getSeed, random };
})(window);
