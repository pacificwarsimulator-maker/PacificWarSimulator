// 共通定数の正本（2026-12-24 保守性: 定数の単一化）
// 陣営リストと備蓄上限フォールバックはここだけに置き、各モジュールは
// SolomonConstants を参照する（直書きの再実装を禁止する）。
// 読み込み順: rng.js の直後、全データ・ゲームモジュールより前。
(function(global) {
  // 13陣営（ソ連SU含む）。順序は表示・ペアキー生成に影響するため変えない。
  const ALL_FACTIONS = ['JP', 'US', 'UK', 'NL', 'AU', 'IT', 'DE', 'CN', 'CCP', 'MAN', 'TH', 'FR', 'SU'];
  // 備蓄上限が欠落・非有限のときの「無制限」相当値（capOf の正本値）。
  // 鉄道容量の無制限（別概念）とは混同しない。
  const STOCK_CAP_FALLBACK = 99999;
  global.SolomonConstants = { ALL_FACTIONS, STOCK_CAP_FALLBACK };
})(window);
