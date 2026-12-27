// 共通定数の正本（2026-12-24 保守性: 定数の単一化）
// 陣営リストと備蓄上限フォールバックはここだけに置き、各モジュールは
// SolomonConstants を参照する（直書きの再実装を禁止する）。
// 読み込み順: rng.js の直後、全データ・ゲームモジュールより前。
(function(global) {
  // 13陣営（ソ連SU含む）。順序は表示・ペアキー生成に影響するため変えない。
  const ALL_FACTIONS = Object.freeze(['JP', 'US', 'UK', 'NL', 'AU', 'IT', 'DE', 'CN', 'CCP', 'MAN', 'TH', 'FR', 'SU']);
  // 備蓄上限が欠落・非有限のときの「無制限」相当値（capOf の正本値）。
  // 鉄道容量の無制限（別概念）とは混同しない。
  const STOCK_CAP_FALLBACK = 99999;
  // 15物資キー（2026-12-25 保守性: 直書きリストの単一化）。
  // 順序は data/strategic-world.js の RESOURCE_TYPES と同一（表示・集計順の正本）。
  // ラベル・分類は RESOURCE_TYPES 側が正本で、ここはキー列だけを持つ。
  // 順序が意図的に違う表示用リスト（地図の不足表示等）は対象外として残す。
  const RESOURCE_KEYS = Object.freeze(['crudeOil', 'heavyOil', 'diesel', 'avgas', 'ironOre', 'scrapIron',
    'iron', 'bauxite', 'aluminum', 'cement', 'coal', 'machineTools', 'ammo', 'food', 'water']);
  const FUEL_KEYS = Object.freeze(RESOURCE_KEYS.slice(0, 4)); // 原油・重油・軽油・航燃
  // 空母ロール（2026-12-27 保守性: 直書き15箇所の単一化）。
  // 意味が違う上位集合（+BB等）や優先順リストは対象外として残す。
  const CARRIER_ROLES = Object.freeze(['CV', 'CVL', 'CVE']);
  // 艦艇の改装コンテナキー（順序は改装適用順に効くため変えない）。
  const SHIP_MOD_KEYS = Object.freeze(['mods', 'refits', 'fieldMods']);
  // 被弾内訳カテゴリ（順序は作戦報告の表示順）。
  const DAMAGE_CATEGORIES = Object.freeze(['gun', 'torp', 'bomb', 'strafe', 'depth', 'mine', 'fire', 'flood', 'explosion', 'other']);
  // 輸送・特務艦ロール（港待機・定期輸送配備の対象）。
  const TRANSPORT_SHIP_ROLES = Object.freeze(['TP', 'AO', 'LSV', 'APD', 'AF']);
  // 戦略1ターン=72時間、戦術は1時間刻み72ターンで戦略1ターン分。
  // 同値だが別概念のため名前を分け、戦術最大ターンは戦略時間から導く。
  const STRATEGIC_TURN_HOURS = 72;
  const TACTICAL_MAX_TURN = STRATEGIC_TURN_HOURS;
  // キャッシュ上限超過時の間引き（2026-12-25 軽量化）。
  // 従来は上限で全消去しており、直後の再計算が集中していた（海路経路など
  // 1件の再計算が重いキャッシュで顕著）。古い順（Mapの挿入順）に上限の
  // 1/4だけ落とし、残りは再利用する。値の正しさには影響しない。
  function trimCache(cache, limit) {
    if (!cache || typeof cache.delete !== 'function' || typeof cache.keys !== 'function'
      || !Number.isFinite(limit) || limit < 0 || cache.size <= limit) return;
    // 通常は上限の1/4だけ落とす。sizeが上限を大きく超えている場合は
    // 上限以下まで落とし、再利用側が上限超過のまま残らないようにする。
    const drop = Math.min(cache.size,
      Math.max(1, Math.ceil(limit / 4), cache.size - Math.floor(limit)));
    let n = 0;
    for (const key of cache.keys()) {
      cache.delete(key);
      if (++n >= drop) break;
    }
  }
  global.SolomonConstants = { ALL_FACTIONS, STOCK_CAP_FALLBACK, RESOURCE_KEYS, FUEL_KEYS,
    CARRIER_ROLES, SHIP_MOD_KEYS, DAMAGE_CATEGORIES, TRANSPORT_SHIP_ROLES,
    STRATEGIC_TURN_HOURS, TACTICAL_MAX_TURN, trimCache };
})(window);
