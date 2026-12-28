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
  // 諸元二分（陣営色）リスト（2026-12-28 保守性: 直書きの単一化）。
  // 技術ツリー基礎・魚雷/爆弾プロファイル・CAP配分初期値など「どちらの
  // 諸元体系か」だけを見る用途専用。動的外交（diplomacyPairs正本、
  // getAllianceKey/isAlliedFaction）とは意味が違うため敵味方判定には使わない。
  // ALLIED側にFR・SUを含めないのは従来の直書きどおり（該当陣営は
  // includes判定の反対側＝米系プロファイルへ寄る）。順序も従来どおり。
  const SPEC_AXIS_FACTIONS = Object.freeze(['JP', 'IT', 'DE', 'MAN', 'TH']);
  const SPEC_ALLIED_FACTIONS = Object.freeze(['US', 'UK', 'NL', 'AU', 'CN', 'CCP']);
  // 値は諸元二分と同一でも意味が違うため分ける（将来の片方変更が波及しない）。
  // 原爆の「同盟で1回だけ」消費グループ（現在封印中。FR・SU除外は従来どおり）。
  const ATOMIC_USE_GROUP_AXIS = Object.freeze(['JP', 'IT', 'DE', 'MAN', 'TH']);
  const ATOMIC_USE_GROUP_ALLIED = Object.freeze(['US', 'UK', 'NL', 'AU', 'CN', 'CCP']);
  // 外交正本（historical-systems/logistics）が不在のときだけ使う静的フォールバック。
  // ALLIED側へFRを足すかどうかは利用側の従来挙動どおり（logisticsは足す、groundは足さない）。
  // なお ground の二分式と原爆グループ選択は else 側でFR・SU・未知値も連合側へ
  // 入る従来挙動のため、「FR・SU除外」はリスト自体の集合の話である。
  const FALLBACK_ALLIANCE_AXIS = Object.freeze(['JP', 'IT', 'DE', 'MAN', 'TH']);
  const FALLBACK_ALLIANCE_ALLIED = Object.freeze(['US', 'UK', 'NL', 'AU', 'CN', 'CCP']);
  // 戦略1ターン=72時間、戦術は1時間刻み72ターンで戦略1ターン分。
  // 同値だが別概念のため名前を分け、戦術最大ターンは戦略時間から導く。
  const STRATEGIC_TURN_HOURS = 72;
  const TACTICAL_MAX_TURN = STRATEGIC_TURN_HOURS;
  // hourTurn換算群（2026-12-28 保守性: 直書き約20箇所の分類・集約）。
  // 丸め方向は用途ごとに違うため、従来式をそのまま写したヘルパーを分ける。
  // 戦略ターン→絶対時刻（hourTurn = ターン×72 + 時）。
  const strategicHourTurn = (turn, hourOffset = 0) => turn * STRATEGIC_TURN_HOURS + hourOffset;
  // 戦術抽出時の基準時刻（timeBaseHour = 戦略ターン×72）→戦略ターン。
  // 基準が無い（0・null等）場合は呼び出し側のフォールバックをそのまま返す。
  const strategicTurnFromHourBase = (timeBaseHour, fallback) => (timeBaseHour
    ? Math.max(1, Math.round(timeBaseHour / STRATEGIC_TURN_HOURS)) : fallback);
  // 時間刻みturn（hourTurn）と戦略ターンが混在する記録の正規化。
  // 72以下は戦略ターンそのものとして扱う従来判定を維持する。
  const strategicTurnFromHourTurn = (turn) => (turn > STRATEGIC_TURN_HOURS
    ? Math.floor(turn / STRATEGIC_TURN_HOURS) : turn);
  // 経過時間（時間）→戦略ターン数（切り上げ）。時間0以下は fallback。
  const hoursToStrategicTurnsCeil = (hours, fallback = 1) => (hours > 0
    ? Math.max(1, Math.ceil(hours / STRATEGIC_TURN_HOURS)) : fallback);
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
  // 経度演算の正本（2026-12-29 全体点検: 日付変更線跨ぎの補間・平均）。
  // 経度は[-180,180)へ丸め、差分は短い側（±180以内）で取る。素朴な線形補間・
  // 単純平均は変更線両側で地球の反対側へ飛ぶため、移動・中心点はここを通す。
  // 戦略地図の表示用正規化（lon<-30で+360、map/strategic-map.js）とは別概念。
  const normalizeLon180 = (lon) => ((lon + 540) % 360) - 180;
  const lonDelta = (fromLon, toLon) => normalizeLon180(toLon - fromLon);
  const interpLon = (fromLon, toLon, r) => normalizeLon180(fromLon + lonDelta(fromLon, toLon) * r);
  // 円平均。空・非有限のみは0、対向して相殺した場合は先頭値を返す。
  const meanLon = (lons) => {
    const vals = (lons || []).filter((v) => Number.isFinite(v));
    if (!vals.length) return 0;
    let sin = 0, cos = 0;
    vals.forEach((v) => { const rad = v * Math.PI / 180; sin += Math.sin(rad); cos += Math.cos(rad); });
    if (Math.abs(sin) < 1e-12 && Math.abs(cos) < 1e-12) return normalizeLon180(vals[0]);
    return normalizeLon180(Math.atan2(sin, cos) * 180 / Math.PI);
  };
  global.SolomonConstants = { ALL_FACTIONS, STOCK_CAP_FALLBACK, RESOURCE_KEYS, FUEL_KEYS,
    CARRIER_ROLES, SHIP_MOD_KEYS, DAMAGE_CATEGORIES, TRANSPORT_SHIP_ROLES,
    SPEC_AXIS_FACTIONS, SPEC_ALLIED_FACTIONS, ATOMIC_USE_GROUP_AXIS, ATOMIC_USE_GROUP_ALLIED,
    FALLBACK_ALLIANCE_AXIS, FALLBACK_ALLIANCE_ALLIED,
    STRATEGIC_TURN_HOURS, TACTICAL_MAX_TURN,
    strategicHourTurn, strategicTurnFromHourBase, strategicTurnFromHourTurn,
    hoursToStrategicTurnsCeil, trimCache, normalizeLon180, lonDelta, interpLon, meanLon };
})(window);
