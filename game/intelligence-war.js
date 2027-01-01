// 諜報戦システム第1段階「暗号解読の相手別化」（2026-12-28）
// 設計: docs/intelligence-war-design-2026-12-28.md ほか考証3文書。
// 核: 真値を買う仕組みにしない。成果は既存intel帯への誤差縮小・鮮度更新・
// 方面帯の作戦予告に限定し、敵の真の目標・編成・在庫は記録・表示しない。
// 解読状態は観測者×相手×系統（作戦/補助・商船/外交）の2値で持つ。
// コードブック方式は「コードブック復元度×乱数表剥離度」、機械暗号は
// 「方式解析度／日鍵攻略度」に読み替える。実効解読度=2値の積/100。
(function (global) {
  const ALL = () => global.SolomonConstants?.ALL_FACTIONS
    || ['JP', 'US', 'UK', 'NL', 'AU', 'IT', 'DE', 'CN', 'CCP', 'MAN', 'TH', 'FR', 'SU'];
  const STREAMS = ['ops', 'aux', 'dip'];
  const STREAM_LABELS = { ops: '作戦', aux: '補助・商船', dip: '外交' };
  // 暗号方式: 日本軍系はコードブック＋乱数表、米英独伊等は機械暗号中心。
  const CIPHER_SYSTEM = {
    JP: 'codebook', MAN: 'codebook', TH: 'codebook', CN: 'codebook', CCP: 'codebook',
    US: 'machine', UK: 'machine', DE: 'machine', IT: 'machine', FR: 'machine',
    SU: 'machine', AU: 'machine', NL: 'machine'
  };
  // 方式は系統で異なる: 日本外交は機械式（Purple）、英米補助はコードブック系。
  function cipherSystemOf(target, stream) {
    if (target === 'JP' && stream === 'dip') return 'machine';
    if (['US', 'UK'].includes(target) && stream === 'aux') return 'codebook';
    if (target === 'SU') return 'machine'; // ワンタイムパッドを機械側の低上限で抽象化
    return CIPHER_SYSTEM[target] || 'codebook';
  }
  const AGENCY_COST = [0, 200, 450, 800, 1350, 2000]; // 配属熟練工（新通貨なし）
  const AGENCY_SLOTS = [0, 1, 1, 2, 3, 4]; // 任務枠（諜報任務の同時実行上限）
  const AGENCY_MAX = { JP: 5, US: 5, UK: 5, NL: 3, AU: 4, IT: 4, DE: 5, CN: 4, CCP: 3, MAN: 2, TH: 2, FR: 4, SU: 5 };
  const FACTION_LABELS = { JP: '日本', US: '米国', UK: '英国', NL: '蘭印', AU: '豪州', IT: 'イタリア', DE: 'ドイツ', CN: '中国', CCP: '中国共産党軍', MAN: '満州国軍', TH: 'タイ', FR: 'フランス', SU: 'ソ連' };
  const INITIAL_AGENCY = { JP: 2, US: 2, UK: 3, NL: 1, AU: 1, IT: 2, DE: 3, CN: 1, CCP: 1, MAN: 0, TH: 0, FR: 2, SU: 2 };
  const DEFAULT_PRIORITY = { JP: ['US'], US: ['JP'], UK: ['DE'], DE: ['UK'], IT: ['UK'], CN: ['JP'], CCP: ['JP'], SU: ['DE'], AU: ['JP'], NL: ['JP'], FR: ['DE'], TH: ['UK'], MAN: ['SU'] };
  const OBSERVER_STRENGTH = { US: 0.95, UK: 0.95, DE: 0.78, JP: 0.55, SU: 0.6, CN: 0.5, IT: 0.58, FR: 0.62, AU: 0.68, NL: 0.42, TH: 0.3, MAN: 0.25, CCP: 0.35 };
  // 上限カーブ（歴史考証の推奨値）。アンカー間は線形補間。
  // 米→日作戦は1942年45（ミッドウェーは好条件の例外で平均ではない）、
  // 日→米作戦は1942年SIGABA配備で上限自体が下がる、英→独はShark盲目期、
  // 独→英米船団はNaval Cypher No.5導入で急落する非単調カーブ。
  const CAP_OVERRIDES = {
    // アンカー年は小数で月を表す（1942.45=1942年6月頃）。方式交代は段差。
    'US>JP': { ops: [[1935, 5], [1940.7, 10], [1941.95, 15], [1942.45, 40], [1942.95, 52], [1943.5, 75], [1944.5, 88], [1948, 90]],
      aux: [[1935, 10], [1941.95, 35], [1942.7, 55], [1943.5, 80], [1944.5, 90], [1948, 92]],
      dip: [[1935, 15], [1940.7, 55], [1941.5, 70], [1943.5, 80], [1944.5, 85], [1948, 85]] },
    'JP>US': { ops: [[1935, 10], [1940.5, 14], [1941.95, 16], [1942.3, 12], [1948, 12]],
      aux: [[1935, 15], [1940.5, 25], [1941.95, 35], [1942.5, 40], [1943.5, 45], [1948, 45]],
      dip: [[1935, 8], [1941.95, 12], [1944.5, 15], [1948, 15]] },
    'UK>DE': { ops: [[1935, 5], [1940.5, 25], [1941.5, 70], [1942.08, 70], [1942.2, 35], [1942.95, 35], [1943.3, 80], [1944.5, 92], [1948, 92]],
      aux: [[1935, 10], [1940.5, 40], [1941.5, 70], [1942.2, 55], [1942.95, 55], [1943.3, 85], [1944.5, 92], [1948, 92]],
      dip: [[1935, 15], [1940.5, 45], [1942.5, 60], [1944.5, 80], [1948, 80]] },
    'UK>IT': { ops: [[1935, 8], [1940.5, 35], [1941.25, 70], [1942.5, 75], [1943.5, 60], [1948, 55]],
      aux: [[1935, 10], [1940.5, 40], [1941.25, 70], [1942.5, 75], [1943.5, 65], [1948, 60]],
      dip: [[1935, 12], [1941.5, 45], [1944.5, 60], [1948, 60]] },
    'DE>UK': { ops: [[1935, 8], [1940.5, 20], [1941.5, 25], [1942.5, 30], [1943.45, 30], [1943.6, 20], [1944.5, 18], [1948, 18]],
      aux: [[1935, 15], [1940.5, 45], [1941.9, 65], [1942.5, 75], [1943.45, 75], [1943.6, 30], [1944.5, 15], [1948, 15]],
      dip: [[1935, 10], [1941.5, 25], [1944.5, 30], [1948, 30]] },
    'DE>US': { ops: [[1935, 5], [1941.95, 12], [1942.5, 15], [1944.5, 12], [1948, 12]],
      aux: [[1935, 15], [1941.9, 50], [1942.5, 70], [1943.45, 70], [1943.6, 30], [1944.5, 20], [1948, 20]],
      dip: [[1935, 10], [1941.5, 20], [1944.5, 25], [1948, 25]] },
    'IT>UK': { ops: [[1935, 8], [1940.5, 25], [1941.5, 30], [1942.5, 32], [1943.5, 22], [1948, 20]],
      aux: [[1935, 15], [1940.5, 45], [1941.5, 65], [1942.5, 60], [1943.5, 35], [1948, 30]],
      dip: [[1935, 10], [1941.5, 25], [1944.5, 30], [1948, 30]] },
    'CN>JP': { ops: [[1935, 8], [1937.5, 15], [1941.95, 20], [1944.5, 25], [1948, 25]],
      aux: [[1935, 10], [1941.95, 28], [1944.5, 35], [1948, 35]],
      dip: [[1935, 15], [1941.95, 35], [1944.5, 45], [1948, 45]] },
    'JP>CN': { ops: [[1935, 20], [1937.5, 35], [1941.95, 45], [1944.5, 50], [1948, 50]],
      aux: [[1935, 20], [1941.95, 45], [1944.5, 55], [1948, 55]],
      dip: [[1935, 25], [1941.95, 50], [1944.5, 60], [1948, 60]] },
    'AU>JP': { ops: [[1935, 5], [1941.95, 12], [1942.5, 25], [1943.5, 40], [1944.5, 45], [1948, 48]],
      aux: [[1935, 8], [1941.95, 25], [1942.5, 40], [1944.5, 55], [1948, 58]],
      dip: [[1935, 8], [1941.95, 25], [1944.5, 40], [1948, 40]] },
    'UK>JP': { ops: [[1935, 8], [1941.95, 18], [1942.5, 32], [1943.5, 52], [1944.5, 60], [1948, 62]],
      aux: [[1935, 12], [1941.95, 32], [1942.5, 48], [1944.5, 70], [1948, 72]],
      dip: [[1935, 20], [1941.95, 45], [1944.5, 60], [1948, 60]] },
    'JP>UK': { ops: [[1935, 8], [1941.95, 15], [1942.5, 18], [1944.5, 20], [1948, 20]],
      aux: [[1935, 15], [1941.95, 32], [1942.5, 42], [1944.5, 45], [1948, 45]],
      dip: [[1935, 10], [1941.95, 20], [1944.5, 25], [1948, 25]] },
    'SU>DE': { ops: [[1935, 8], [1941.5, 20], [1942.5, 28], [1944.5, 40], [1948, 42]],
      aux: [[1935, 10], [1941.5, 25], [1944.5, 40], [1948, 42]],
      dip: [[1935, 12], [1941.5, 28], [1944.5, 40], [1948, 40]] }
  };  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
  const anchorAt = (anchors, year) => {
    const y = Number.isFinite(year) ? year : 1935;
    if (y <= anchors[0][0]) return anchors[0][1];
    for (let i = 1; i < anchors.length; i++) {
      if (y <= anchors[i][0]) {
        const [y0, v0] = anchors[i - 1], [y1, v1] = anchors[i];
        return v0 + (v1 - v0) * (y - y0) / Math.max(0.01, y1 - y0);
      }
    }
    return anchors[anchors.length - 1][1];
  };
  function cryptoCap(observer, target, stream, year) {
    const ov = CAP_OVERRIDES[`${observer}>${target}`]?.[stream];
    if (ov) return anchorAt(ov, year);
    const strength = OBSERVER_STRENGTH[observer] ?? 0.4;
    const streamMax = { ops: 68, aux: 74, dip: 62 }[stream] || 60;
    // 汎用カーブ: 年代で緩やかに開く。機械暗号相手の作戦系統は頭打ちが低い。
    const era = anchorAt([[1935, 0.22], [1939, 0.38], [1941, 0.52], [1942, 0.66], [1943, 0.82], [1944, 0.95], [1948, 1]], year);
    let cap = streamMax * strength * era;
    if (stream === 'ops' && CIPHER_SYSTEM[target] === 'machine') cap = Math.min(cap, 18);
    if (target === 'SU') cap = Math.min(cap, stream === 'ops' ? 12 : 25);
    if (observer === 'SU') cap = Math.min(cap, 42);
    if (['TH', 'NL', 'MAN'].includes(observer)) cap = Math.min(cap, 20);
    return cap;
  }
  const effOf = (e) => clamp((e?.a || 0) * (e?.b || 0) / 100, 0, 100);
  function stageOf(level) {
    return level >= 80 ? 4 : level >= 60 ? 3 : level >= 40 ? 2 : level >= 20 ? 1 : 0;
  }
  const STAGE_LABELS = ['未解読', '通信量解析', '部分解読', '作戦解読', '詳細解読'];
  function defaultEntry(observer, target, stream, year) {
    // 初期値は上限の約55%（1935年開始では低く、1941年開始では相応に開いている）。
    const eff = cryptoCap(observer, target, stream, year) * 0.45;
    const v = Math.sqrt(Math.max(0, eff) * 100);
    return { a: Math.round(v * 10) / 10, b: Math.round(v * 10) / 10 };
  }
  function normalizeEntry(raw, observer, target, stream, year) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultEntry(observer, target, stream, year);
    const e = { a: clamp(Number(raw.a), 0, 100), b: clamp(Number(raw.b), 0, 100) };
    const cap = cryptoCap(observer, target, stream, year);
    if (effOf(e) > cap && e.a > 0) e.b = Math.min(e.b, cap * 100 / e.a);
    return e;
  }
  function ensureIntelligence(state) {
    if (!state || typeof state !== 'object') return null;
    const year = Number.isFinite(state.eraYear) ? state.eraYear : 1935;
    if (!state.intelligence || typeof state.intelligence !== 'object' || Array.isArray(state.intelligence)) {
      state.intelligence = {};
    }
    const intel = state.intelligence;
    if (!intel.agencies || typeof intel.agencies !== 'object') intel.agencies = {};
    if (!intel.crypto || typeof intel.crypto !== 'object') intel.crypto = {};
    if (!intel.defense || typeof intel.defense !== 'object') intel.defense = {};
    if (!intel.warnedTurn || typeof intel.warnedTurn !== 'object') intel.warnedTurn = {};
    ALL().forEach((side) => {
      const ag = intel.agencies[side];
      if (!ag || typeof ag !== 'object' || Array.isArray(ag)) {
        const lv = Math.min(INITIAL_AGENCY[side] ?? 1, AGENCY_MAX[side] ?? 5);
        const pool0 = state.historical?.mobilization?.[side];
        const paid0 = pool0 ? Math.min(AGENCY_COST[lv], Math.max(0, pool0.skilled || 0)) : 0;
        if (pool0) pool0.skilled = Math.max(0, (pool0.skilled || 0) - paid0);
        intel.agencies[side] = { level: lv, assigned: AGENCY_COST[lv], paid: paid0,
          lastChangeTurn: -999, priority: [...(DEFAULT_PRIORITY[side] || [])] };
      } else {
        ag.level = Math.max(0, Math.min(AGENCY_MAX[side] ?? 5, Math.floor(Number(ag.level)) || 0));
        ag.assigned = AGENCY_COST[ag.level];
        // 旧形式（paidなし）は初期配属分を未払いとみなし、払い戻しで湧かないようにする
        const initCost = AGENCY_COST[Math.min(INITIAL_AGENCY[side] ?? 1, AGENCY_MAX[side] ?? 5)];
        ag.paid = Number.isFinite(ag.paid) ? clamp(Number(ag.paid), 0, ag.assigned)
          : Math.max(0, ag.assigned - initCost);
        ag.lastChangeTurn = Number.isFinite(ag.lastChangeTurn)
          ? Math.min(Math.floor(ag.lastChangeTurn), state.currentTurn || 1) : -999;
        ag.priority = Array.isArray(ag.priority)
          ? [...new Set(ag.priority.filter((x) => ALL().includes(x) && x !== side))].slice(0, 2)
          : [...(DEFAULT_PRIORITY[side] || [])];
      }
      const defRaw = intel.defense[side];
      const curTurn = state.currentTurn || 1;
      const defDef = {
        additiveFreq: side === 'JP' ? 30 : 22, lastAdditiveTurn: -999,
        lastCodebookTurn: -999, lastDefenseTurn: -999,
        machineCoverage: year >= 1942 ? (side === 'UK' || side === 'DE' ? 0.7 : side === 'US' ? 0.6 : 0.5)
          : year >= 1939 ? 0.35 : 0.2,
        keyStrict: 1, auxFreq: 30, lastAuxTurn: -999, alert: 0, coordPenaltyUntil: 0
      };
      if (!defRaw || typeof defRaw !== 'object' || Array.isArray(defRaw)) {
        intel.defense[side] = { ...defDef };
      } else {
        const def = defRaw;
        const turnOf = (v) => Number.isFinite(v) ? Math.min(Math.floor(v), curTurn) : -999;
        def.additiveFreq = clamp(Number(def.additiveFreq) || defDef.additiveFreq, 8, 60);
        def.lastAdditiveTurn = turnOf(def.lastAdditiveTurn);
        def.lastCodebookTurn = turnOf(def.lastCodebookTurn);
        def.lastDefenseTurn = turnOf(def.lastDefenseTurn);
        def.machineCoverage = Number.isFinite(def.machineCoverage)
          ? clamp(Number(def.machineCoverage), 0, 1) : defDef.machineCoverage;
        def.keyStrict = Number.isFinite(def.keyStrict)
          ? Math.max(0, Math.min(2, Math.floor(Number(def.keyStrict)))) : 1;
        def.auxFreq = clamp(Number(def.auxFreq) || 30, 8, 60);
        def.lastAuxTurn = turnOf(def.lastAuxTurn);
        def.alert = clamp(Number(def.alert), 0, 100);
        def.coordPenaltyUntil = Math.max(0, Math.min(curTurn + 10, Math.floor(Number(def.coordPenaltyUntil)) || 0));
      }
      if (!intel.crypto[side] || typeof intel.crypto[side] !== 'object') intel.crypto[side] = {};
      ALL().forEach((target) => {
        if (target === side) { delete intel.crypto[side][target]; return; }
        if (!intel.crypto[side][target] || typeof intel.crypto[side][target] !== 'object') intel.crypto[side][target] = {};
        STREAMS.forEach((stream) => {
          intel.crypto[side][target][stream] = normalizeEntry(
            intel.crypto[side][target][stream], side, target, stream, year);
        });
      });
    });
    ALL().forEach((side) => {
      Object.keys(intel.crypto[side] || {}).forEach((t) => {
        if (!ALL().includes(t) || t === side) delete intel.crypto[side][t];
        else Object.keys(intel.crypto[side][t] || {}).forEach((st) => {
          if (!STREAMS.includes(st)) delete intel.crypto[side][t][st];
        });
      });
    });
    normalizeMissions(intel, state);
    normalizeStage3(intel, state);
    normalizeStage4(intel, state);
    normalizeWatchAssets(intel, state);
    Object.keys(intel.warnedTurn).forEach((k) => {
      if (!ALL().includes(k) || !Number.isFinite(intel.warnedTurn[k])) delete intel.warnedTurn[k];
      else intel.warnedTurn[k] = Math.min(Math.floor(intel.warnedTurn[k]), state.currentTurn || 1);
    });
    intel.lastProcessedTurn = Number.isFinite(intel.lastProcessedTurn)
      ? Math.min(Math.floor(intel.lastProcessedTurn), state.currentTurn || 1) : 0;
    // 未知陣営の残骸を残さない（旧セーブ・改竄対策）
    [intel.agencies, intel.crypto, intel.defense].forEach((obj) => {
      Object.keys(obj).forEach((k) => { if (!ALL().includes(k)) delete obj[k]; });
    });
    return intel;
  }
  function cryptoEntry(state, observer, target, stream = 'ops') {
    const intel = ensureIntelligence(state);
    return intel?.crypto?.[observer]?.[target]?.[stream] || { a: 0, b: 0 };
  }
  function cryptoLevel(state, observer, target, stream = 'ops') {
    if (!state || !observer || !target || observer === target) return 0;
    const e = state.intelligence?.crypto?.[observer]?.[target]?.[stream]
      || cryptoEntry(state, observer, target, stream);
    const year = (state.eraYear || 1935) + ((state.eraMonth || 1) - 1) / 12;
    return Math.min(effOf(e), cryptoCap(observer, target, stream, year));
  }
  // 推定誤差へ効く総合解読度。作戦系統を主とし、補助・外交は割引して効く。
  function estimateCryptoLevel(state, observer, target) {
    if (!state || !observer || !target || observer === target) return null;
    if (!state.intelligence) ensureIntelligence(state);
    return Math.max(
      sharedCryptoLevel(state, observer, target, 'ops'),
      sharedCryptoLevel(state, observer, target, 'aux') * 0.5,
      sharedCryptoLevel(state, observer, target, 'dip') * 0.25);
  }
  // ===== 諜報戦第3段階「欺瞞と防諜」（2026-12-28） =====
  // 同盟共有・カバー行動・捕獲／クリブ・使いすぎ検知・戦略級欺瞞。
  // 真値は書き換えない。共有と欺瞞が効くのは推定帯と判断入力だけ。
  function normalizeStage3(intel, state) {
    const turn = state.currentTurn || 1;
    if (!intel.cover || typeof intel.cover !== 'object' || Array.isArray(intel.cover)) intel.cover = {};
    ALL().forEach((side) => { intel.cover[side] = intel.cover[side] === true; });
    Object.keys(intel.cover).forEach((k) => { if (!ALL().includes(k)) delete intel.cover[k]; });
    if (!Array.isArray(intel.deceptions)) intel.deceptions = [];
    const KNOWN_ZONES = new Set((global.SolomonStrategicWorld?.STRATEGIC_SEA_ZONES || []).map((z) => z.id));
    const seenDec = new Set();
    intel.deceptions = intel.deceptions.filter((d) => d && typeof d === 'object'
      && ALL().includes(d.side) && ALL().includes(d.target) && d.side !== d.target
      && typeof d.zoneId === 'string' && (!KNOWN_ZONES.size || KNOWN_ZONES.has(d.zoneId))
      && Number.isFinite(d.untilTurn)).map((d) => ({
      side: d.side, target: d.target, zoneId: d.zoneId,
      untilTurn: Math.max(0, Math.min(Math.floor(d.untilTurn), turn + 36)),
      level: Math.max(1, Math.min(2, Math.floor(Number(d.level)) || 1)),
      baseIds: Array.isArray(d.baseIds)
        ? d.baseIds.filter((id) => typeof id === 'string').slice(0, 6) : [],
      priors: (d.priors && typeof d.priors === 'object' && !Array.isArray(d.priors))
        ? Object.fromEntries(Object.entries(d.priors).slice(0, 6)
          .filter(([id, v]) => typeof id === 'string' && v && typeof v === 'object')
          .map(([id, v]) => [id, {
            men: Number.isFinite(v.men) ? Math.max(0, Math.min(40000, v.men)) : null,
            air: Number.isFinite(v.air) ? Math.max(0, Math.min(120, v.air)) : null }])) : {}
    })).filter((d) => {
      const k = `${d.side}>${d.target}|${d.zoneId}`;
      if (d.untilTurn < turn || seenDec.has(k)) return false;
      seenDec.add(k); return true;
    }).slice(0, 32);
    if (!intel.captureCooldown || typeof intel.captureCooldown !== 'object'
      || Array.isArray(intel.captureCooldown)) intel.captureCooldown = {};
    Object.entries(intel.captureCooldown).forEach(([k, v]) => {
      const [o, t] = k.split('>');
      if (!ALL().includes(o) || !ALL().includes(t) || o === t || !Number.isFinite(v)) delete intel.captureCooldown[k];
      else intel.captureCooldown[k] = Math.max(0, Math.min(Math.floor(v), turn + 120));
    });
    if (Object.keys(intel.captureCooldown).length > 200) {
      intel.captureCooldown = Object.fromEntries(Object.entries(intel.captureCooldown).slice(0, 200));
    }
    if (!intel.capturedUntil || typeof intel.capturedUntil !== 'object'
      || Array.isArray(intel.capturedUntil)) intel.capturedUntil = {};
    Object.entries(intel.capturedUntil).forEach(([k, v]) => {
      const m = k.match(/^([A-Z]+)>([A-Z]+)\|(ops|aux|dip)$/);
      if (!m || !ALL().includes(m[1]) || !ALL().includes(m[2]) || m[1] === m[2]
        || !Number.isFinite(v)) delete intel.capturedUntil[k];
      else intel.capturedUntil[k] = Math.max(0, Math.min(Math.floor(v), turn + 16));
    });
    if (Object.keys(intel.capturedUntil).length > 200) {
      intel.capturedUntil = Object.fromEntries(Object.entries(intel.capturedUntil).slice(0, 200));
    }
    // 同盟国圏での発覚摩擦: 共有率の一時低下（ペア単位・期限付き）
    if (!intel.shareFriction || typeof intel.shareFriction !== 'object'
      || Array.isArray(intel.shareFriction)) intel.shareFriction = {};
    Object.entries(intel.shareFriction).forEach(([k, v]) => {
      const [a, b] = k.split('-');
      if (!ALL().includes(a) || !ALL().includes(b) || a === b || !Number.isFinite(v)
        || k !== [a, b].sort().join('-')) delete intel.shareFriction[k];
      else intel.shareFriction[k] = Math.max(0, Math.min(Math.floor(v), turn + 60));
    });
    if (Object.keys(intel.shareFriction).length > 100) {
      intel.shareFriction = Object.fromEntries(Object.entries(intel.shareFriction).slice(0, 100));
    }
  }

  // ===== 諜報戦第4段階「細部」（2026-12-28） =====
  // 捕虜尋問・監視網整備・方位測定局・破壊工作の投入手段。
  // 監視網は最初から完成していたのではなく開戦前後に整備された:
  // 豪州コーストウォッチャーは戦前の骨格（1939年組織化）から1942年に
  // Ferdinandとして本格化し、日本の特設監視艇は1941年の徴用・編成で
  // 哨戒線が張られた。初期水準は年代で分け、整備は投資と期間を要する。
  const WATCH_NET_MAX = { JP: 2, US: 2, UK: 2, AU: 3, NL: 2, FR: 2, CN: 2, CCP: 1, SU: 2, DE: 2, IT: 2, TH: 1, MAN: 1 };
  function defaultWatchNetLevel(side, year) {
    // 史実: 豪コーストウォッチャーは戦前の骨格（1939年組織化）、英NZ網は
    // 1939年拡大・1941年末太平洋58局、米は豪NZ網の受益者で自前網は1943年以降、
    // 日本の哨戒線は1941年12月徴用〜1942年2月編成。AU以外を戦前に置かない。
    if (side === 'AU') return year >= 1943.5 ? 2 : 1;
    if (side === 'UK') return year >= 1943.5 ? 2 : year >= 1939 ? 1 : 0;
    if (side === 'JP') return year >= 1942 ? 1 : 0;
    if (side === 'US') return year >= 1943 ? 1 : 0;
    return year >= 1943.5 ? 1 : 0;
  }
  const watchNetRegistry = {};
  function watchNetworkLevelOf(side, eraYear, state = null) {
    const w = state?.intelligence?.watchNet?.[side];
    if (w && Number.isFinite(w.level)) {
      return Math.max(0, Math.min(WATCH_NET_MAX[side] ?? 2, Math.floor(w.level)));
    }
    if (state) return defaultWatchNetLevel(side, Number.isFinite(eraYear) ? eraYear : 1935);
    const v = watchNetRegistry[side];
    if (Number.isFinite(v)) return Math.max(0, Math.min(WATCH_NET_MAX[side] ?? 2, v));
    return defaultWatchNetLevel(side, Number.isFinite(eraYear) ? eraYear : 1935);
  }
  // 監視哨通報遅延（時間）。無線連絡網が整うほど速く、孤立哨・戦前は遅い。
  function watchReportDelayHours(owner, eraYear, watchLv, relayNm, state = null) {
    const net = watchNetworkLevelOf(owner, eraYear, state);
    // 機能したコーストウォッチャーの通報は分単位（1942年8月メイソン通報は
    // 中継を重ねて約20〜25分）。遅延の本体は通信でなく幾何学。逆に無線の
    // ない孤立哨は伝令で数日遅れるため、Lv0と中継なしを最遅にする。
    // 幾何学化（2026-12-28）で機能した網の遅延を実例へ寄せた
    // （旧Lv1:1.5時間は2時間絶対閾値時代の較正で、到着1時間級の
    // 島嶼間空襲では構造的に警報が成立しなかった）。
    let h = [12, 0.75, 0.5, 0.25][net] ?? 0.75;
    if ((watchLv || 1) >= 2) h *= 0.7;
    if (Number.isFinite(relayNm)) h += relayNm > 600 ? 0.5 : relayNm > 300 ? 0.25 : 0;
    else h += 12; // 中継先なし＝孤立哨。最速にしない
    // 1939年以前は無線配備・組織化前で伝令中心（数時間〜半日。監査2026-12-29）
    if ((eraYear || 1935) < 1939) h *= 4;
    else if ((eraYear || 1935) < 1940) h *= 1.5;
    return Math.round(h * 4) / 4;
  }
  // 監視哨通報の幾何学化（2026-12-28）: 警報余裕 = 敵到着までの推定
  // 飛行時間 − 通報遅延 − 司令部処理 − 発進・上昇。旧「遅延2時間超は
  // 不成立」の絶対閾値を置き換える。入力はすべて推定値（到着推定は
  // 推定進路と速力帯から、真の目標・真の速力は読まない）。
  // 処理時間はドーリットル型の「発見したが受け止めが追いつかない」
  // 失敗の表現で、監視網が未整備なほど長く、夜間はさらに伸びる。
  const WATCH_ALERT_QUALITY = {
    ample: { label: '余裕十分', level: 3 },
    intercept: { label: '迎撃可能', level: 3 },
    capOnly: { label: '直掩のみ', level: 2 },
    none: { label: '警報不成立', level: 1 }
  };
  function watchAlertGeometry(opts = {}) {
    const eta = Number.isFinite(opts.etaHours) ? Math.max(0, opts.etaHours) : null;
    // 遅延不明は最速にしない（fail-open防止。監査2026-12-28）
    const delay = Number.isFinite(Number(opts.delayHours)) && opts.delayHours != null
      ? Math.max(0, Number(opts.delayHours)) : 24;
    const net = Math.max(0, Math.min(3, Math.floor(Number(opts.watchNetLevel)) || 0));
    const phase = opts.phase || 'day';
    const processing = ([0.75, 0.25, 1 / 6, 1 / 6][net] ?? 0.25)
      + (phase === 'night' ? 0.25 : phase === 'twilight' ? 0.1 : 0);
    const scramble = phase === 'night' ? 0.5 : phase === 'twilight' ? 0.35 : 0.25;
    if (eta == null) {
      return { quality: 'none', label: WATCH_ALERT_QUALITY.none.label, level: 1,
        marginHours: null, etaHours: null, delayHours: delay,
        processingHours: processing, scrambleHours: scramble,
        reason: '敵編隊の進路が警報先へ向かわず、到着を推定できない' };
    }
    const margin = eta - delay - processing - scramble;
    // 余裕十分の境界は0.5時間（ブイン→ヘンダーソン約306nmの史実警報が
    // 余裕十分になる較正。監査2026-12-28）。直掩のみは処理完了が到着前
    const quality = margin >= 0.5 ? 'ample'
      : margin >= 0 ? 'intercept'
        : eta - delay - processing >= 0 ? 'capOnly' : 'none';
    const reason = quality === 'ample'
      ? '遠方で探知でき、迎撃隊が高度・位置を取れる余裕がある'
      : delay >= 2 ? '中継・連絡網のため通報が遅れた'
        : eta < 0.75 ? '探知地点が警報先に近く、余裕が少ない'
          : processing >= 0.5 ? '司令部の処理・受け止めに時間を要した'
            : quality === 'intercept' ? '距離と通報速度が拮抗し、発進は辛うじて間に合う'
              : quality === 'capOnly' ? '通報は届いたが、発進・上昇が到着に間に合わない'
                : '通報自体が敵の到着に間に合わない';
    return { quality, label: WATCH_ALERT_QUALITY[quality].label,
      level: WATCH_ALERT_QUALITY[quality].level,
      marginHours: Math.round(margin * 4) / 4,
      etaHours: Math.round(eta * 4) / 4, delayHours: delay,
      processingHours: Math.round(processing * 100) / 100,
      scrambleHours: scramble, reason };
  }
  function normalizeStage4(intel, state) {
    const turn = state.currentTurn || 1;
    const year = (state.eraYear || 1935) + ((state.eraMonth || 1) - 1) / 12;
    if (!intel.watchNet || typeof intel.watchNet !== 'object' || Array.isArray(intel.watchNet)) intel.watchNet = {};
    ALL().forEach((side) => {
      const w = intel.watchNet[side];
      if (!w || typeof w !== 'object' || Array.isArray(w)) {
        intel.watchNet[side] = { level: defaultWatchNetLevel(side, year), buildingUntilTurn: 0 };
      } else {
        w.level = Math.max(0, Math.min(WATCH_NET_MAX[side] ?? 2, Math.floor(Number(w.level)) || 0));
        w.buildingUntilTurn = Math.max(0, Math.min(Math.floor(Number(w.buildingUntilTurn)) || 0, turn + 30));
      }
      watchNetRegistry[side] = intel.watchNet[side].level;
    });
    Object.keys(intel.watchNet).forEach((k) => { if (!ALL().includes(k)) delete intel.watchNet[k]; });
    if (!intel.powLastTurn || typeof intel.powLastTurn !== 'object' || Array.isArray(intel.powLastTurn)) intel.powLastTurn = {};
    ALL().forEach((side) => {
      intel.powLastTurn[side] = Number.isFinite(intel.powLastTurn[side])
        ? Math.min(Math.floor(intel.powLastTurn[side]), turn) : -999;
    });
    Object.keys(intel.powLastTurn).forEach((k) => { if (!ALL().includes(k)) delete intel.powLastTurn[k]; });
    // 方位測定局は戦前からある施設。主要拠点へ一度だけ初期配置する
    // （日本1934年追跡・大和田1936年、米HF/DF 1937-38年、英独も戦前整備）
    // 施設Lvの改竄クランプ（df.lv=99で探知範囲が際限なく伸びないように）
    (state.bases || []).forEach((b) => {
      if (b.facilities?.df) {
        b.facilities.df.lv = Math.max(0, Math.min(3, Math.floor(Number(b.facilities.df.lv)) || 0));
        b.facilities.df.maxLv = 3;
      }
    });
    if (intel.dfSeeded !== true && (state.bases || []).length) {
      intel.dfSeeded = true;
      // 年代×所有者条件: 英FECBは1935年香港→1939年シンガポール→1942年コロンボで
      // 同時保有はほぼ無い。米HF/DFは1937〜38年実用化。占領済み拠点へは湧かせない。
      const DF_SEED = { tokyo: ['JP', 1935], yokosuka: ['JP', 1935], kure: ['JP', 1935],
        sasebo: ['JP', 1935], hong_kong: ['UK', 1935], singapore: ['UK', 1939],
        colombo: ['UK', 1942], pearl_harbor: ['US', 1938], manila: ['US', 1938],
        san_francisco: ['US', 1938], seattle: ['US', 1938] };
      (state.bases || []).forEach((b) => {
        const seed = DF_SEED[b.id];
        if (!seed || b.owner !== seed[0] || year < seed[1]) return;
        // 香港は1939年にFECBがシンガポールへ移転。以後の開始では置かない
        if (b.id === 'hong_kong' && year >= 1939.7) return;
        b.facilities = b.facilities || {};
        if (!b.facilities.df) b.facilities.df = { lv: 1, maxLv: 3, progress: 0 };
      });
    }
    if (!intel.powReports || typeof intel.powReports !== 'object' || Array.isArray(intel.powReports)) intel.powReports = {};
    ALL().forEach((side) => {
      intel.powReports[side] = (Array.isArray(intel.powReports[side]) ? intel.powReports[side] : [])
        .filter((r) => r && typeof r === 'object' && ALL().includes(r.target)
          && typeof r.text === 'string' && !/[<>]/.test(r.text))
        .map((r) => ({ target: r.target, text: r.text.slice(0, 160),
          turn: Math.max(1, Math.min(Math.floor(Number(r.turn)) || 1, turn)),
          confidence: Math.max(1, Math.min(2, Math.floor(Number(r.confidence)) || 1)) }))
        .slice(-6);
    });
    Object.keys(intel.powReports).forEach((k) => { if (!ALL().includes(k)) delete intel.powReports[k]; });
  }
  // ===== 特設監視艇の哨戒線と戦略マップ監視哨（2026-12-29） =====
  // 哨・区画は拠点ではない（392拠点・占領・所有の対象にしない）。
  // 定義（座標・年代条件）と状態（充足・穴・保留通報）を分け、状態だけを
  // セーブへ持つ。表示・要約は自軍・同盟分だけを返し、敵の哨と穴位置は出さない。
  const WATCH_POST_DEFS = [
    // 豪コーストウォッチャー: 戦前の骨格（1935年から一部、1940年に組織化）
    { id: 'cw_bougainville', owner: 'AU', kind: 'coastwatcher', name: 'ブーゲンビル哨', anchorBaseId: 'bougainville', lat: -6.35, lon: 155.45, since: 1935 },
    { id: 'cw_kavieng', owner: 'AU', kind: 'coastwatcher', name: 'ニューアイルランド哨', anchorBaseId: 'kavieng', lat: -2.75, lon: 150.65, since: 1935 },
    { id: 'cw_lae', owner: 'AU', kind: 'coastwatcher', name: 'ラエ方面哨', anchorBaseId: 'lae', lat: -6.85, lon: 147.15, since: 1935 },
    { id: 'cw_admiralty', owner: 'AU', kind: 'coastwatcher', name: 'アドミラルティ哨', anchorBaseId: 'admiralty', lat: -2.15, lon: 147.45, since: 1940 },
    { id: 'cw_madang', owner: 'AU', kind: 'coastwatcher', name: 'マダン哨', anchorBaseId: 'madang', lat: -5.35, lon: 145.65, since: 1940 },
    { id: 'cw_wewak', owner: 'AU', kind: 'coastwatcher', name: 'ウェワク哨', anchorBaseId: 'wewak', lat: -3.68, lon: 143.48, since: 1940 },
    { id: 'cw_green', owner: 'AU', kind: 'coastwatcher', name: 'グリーン島哨', anchorBaseId: 'green_island', lat: -4.58, lon: 154.05, since: 1940, residualCapable: false },
    { id: 'cw_cape_gloucester', owner: 'AU', kind: 'coastwatcher', name: 'ケープグロスター哨', anchorBaseId: 'cape_gloucester', lat: -5.58, lon: 148.28, since: 1940 },
    // ソロモン諸島哨は豪Ferdinand管轄（NZ網はフィジー以東・1941年成立。監査2026-12-29）
    { id: 'cw_santa_isabel', owner: 'AU', kind: 'coastwatcher', name: 'サンタイサベル哨', anchorBaseId: 'santa_isabel', lat: -7.72, lon: 158.52, since: 1940 },
    { id: 'cw_new_georgia', owner: 'AU', kind: 'coastwatcher', name: 'ニュージョージア哨', anchorBaseId: 'new_georgia', lat: -8.45, lon: 157.12, since: 1940 },
    { id: 'cw_kolombangara', owner: 'AU', kind: 'coastwatcher', name: 'コロンバンガラ哨', anchorBaseId: 'kolombangara', lat: -8.25, lon: 157.0, since: 1940 },
    { id: 'cw_vella', owner: 'AU', kind: 'coastwatcher', name: 'ベララベラ哨', anchorBaseId: 'vella_lavella', lat: -7.85, lon: 156.48, since: 1940 },
    { id: 'cw_tulagi', owner: 'AU', kind: 'coastwatcher', name: 'ツラギ哨', anchorBaseId: 'tulagi', lat: -9.22, lon: 160.0, since: 1940, residualCapable: false },
    { id: 'cw_guadalcanal', owner: 'AU', kind: 'coastwatcher', name: 'ガ島内陸哨', anchorBaseId: 'guadalcanal', lat: -9.57, lon: 160.2, since: 1940 },
    { id: 'cw_santa_cruz', owner: 'AU', kind: 'coastwatcher', name: 'サンタクルーズ哨', anchorBaseId: 'santa_cruz', lat: -10.85, lon: 165.65, since: 1940 },
        // 英NZ網: 1939年計画・1941年太平洋網成立。港湾都市・小環礁は残留不能
    { id: 'cw_suva', owner: 'UK', kind: 'coastwatcher', name: 'フィジー哨', anchorBaseId: 'suva', lat: -18.28, lon: 178.28, since: 1941, residualCapable: false },
    { id: 'cw_funafuti', owner: 'UK', kind: 'coastwatcher', name: 'フナフティ哨', anchorBaseId: 'funafuti', lat: -8.65, lon: 179.05, since: 1941, residualCapable: false },
    // 日本の島嶼見張組織: 特設見張所は1937年頃から（本土・委任統治領）。
    // 根拠地に付随し、拠点陥落で消える（残留しない）。前進拠点は占領後
    { id: 'jp_chichijima', owner: 'JP', kind: 'island', name: '父島見張所', anchorBaseId: 'chichijima', lat: 27.22, lon: 142.32, since: 1937 },
    { id: 'jp_iwo', owner: 'JP', kind: 'island', name: '硫黄島見張所', anchorBaseId: 'iwo_jima', lat: 24.9, lon: 141.45, since: 1937 },
    { id: 'jp_saipan', owner: 'JP', kind: 'island', name: 'サイパン見張所', anchorBaseId: 'saipan', lat: 15.3, lon: 145.9, since: 1937 },
    { id: 'jp_truk', owner: 'JP', kind: 'island', name: 'トラック見張所', anchorBaseId: 'truk', lat: 7.55, lon: 152.0, since: 1937 },
    { id: 'jp_kwajalein', owner: 'JP', kind: 'island', name: 'クェゼリン見張所', anchorBaseId: 'kwajalein', lat: 8.85, lon: 167.88, since: 1937 },
    { id: 'jp_ponape', owner: 'JP', kind: 'island', name: 'ポナペ見張所', anchorBaseId: 'ponape', lat: 7.08, lon: 158.36, since: 1937 },
    { id: 'jp_palau', owner: 'JP', kind: 'island', name: 'パラオ見張所', anchorBaseId: 'palau', lat: 7.46, lon: 134.63, since: 1937 },
    { id: 'jp_rabaul', owner: 'JP', kind: 'island', name: 'ラバウル見張所', anchorBaseId: 'rabaul', lat: -4.08, lon: 152.32, since: 1942 },
    { id: 'jp_etorofu', owner: 'JP', kind: 'island', name: '択捉見張所', anchorBaseId: 'etorofu', lat: 45.05, lon: 147.92, since: 1937 },
    // 米沿岸監視・島嶼哨: 本土・領地の見張は戦前から、前進拠点は1942年以降
    { id: 'us_pearl', owner: 'US', kind: 'island', name: 'オアフ沿岸監視哨', anchorBaseId: 'pearl_harbor', lat: 21.48, lon: -157.8, since: 1939 },
    { id: 'us_midway', owner: 'US', kind: 'island', name: 'ミッドウェー哨', anchorBaseId: 'midway', lat: 28.34, lon: -177.22, since: 1939 },
    { id: 'us_wake', owner: 'US', kind: 'island', name: 'ウェーク哨', anchorBaseId: 'wake', lat: 19.42, lon: 166.8, since: 1941 },
    { id: 'us_guam', owner: 'US', kind: 'island', name: 'グアム哨', anchorBaseId: 'guam', lat: 13.57, lon: 144.94, since: 1941 },
    { id: 'us_espiritu', owner: 'US', kind: 'island', name: 'エスピリトゥサント哨', anchorBaseId: 'espiritu_santo', lat: -15.65, lon: 167.33, since: 1942 },
    { id: 'us_pago', owner: 'US', kind: 'island', name: 'パゴパゴ哨', anchorBaseId: 'pago_pago', lat: -14.41, lon: -170.55, since: 1939 },
    { id: 'us_johnston', owner: 'US', kind: 'island', name: 'ジョンストン哨', anchorBaseId: 'johnston', lat: 16.86, lon: -169.38, since: 1939 }
  ];
  // 主線は東経147〜153度（試作確定）。副線は監視網Lv2で南方・北東方面へ。
  const PICKET_SECTOR_DEFS = [
    { id: 'jp_picket_main_1', owner: 'JP', line: 'main', name: '東方哨戒線・第1区画', latMin: 40, latMax: 44, lonMin: 147, lonMax: 153 },
    { id: 'jp_picket_main_2', owner: 'JP', line: 'main', name: '東方哨戒線・第2区画', latMin: 36, latMax: 40, lonMin: 147, lonMax: 153 },
    { id: 'jp_picket_main_3', owner: 'JP', line: 'main', name: '東方哨戒線・第3区画', latMin: 32, latMax: 36, lonMin: 147, lonMax: 153 },
    { id: 'jp_picket_main_4', owner: 'JP', line: 'main', name: '東方哨戒線・第4区画', latMin: 28, latMax: 32, lonMin: 147, lonMax: 153 },
    { id: 'jp_picket_main_5', owner: 'JP', line: 'main', name: '東方哨戒線・第5区画', latMin: 24, latMax: 28, lonMin: 147, lonMax: 153 },
    { id: 'jp_picket_south', owner: 'JP', line: 'sub', name: '南方哨戒線・小笠原南区画', latMin: 20, latMax: 24, lonMin: 141, lonMax: 147 },
    { id: 'jp_picket_northeast', owner: 'JP', line: 'sub', name: '北東哨戒線・千島東区画', latMin: 44, latMax: 48, lonMin: 153, lonMax: 159 }
  ];
  const PICKET_BOAT_TONNAGE = 110; // 徴用漁船1隻あたりの船腹換算（トン。艇は32〜269総トン・多くは100トン前後）
  const PICKET_TOTAL_REQUISITION_CAP = 400; // 累計徴用の上限（史実の全戦域徴用404隻規模）
  // 維持費（区画ごと・1ターン=3日。最終較正2027-01-01）: 線上・帰投・
  // 休養修理の交代運用を含む。軽油は横須賀製油所Lv1生産22/ターンの約45%を
  // Lv1維持だけで食っていたため半減し、糧食も漁業の代償込みで軽く、
  // 代わりに無線・整備・交代要員の熟練工を厚くした（乗員14〜20名・
  // 軍人と軍属半々が骨格）。Lv1充足40隻で軽油5・糧食5・熟練工10/ターン、
  // Lv2充足72隻で各12/ターン。
  function picketUpkeep(boats) {
    const n = Math.max(0, Math.floor(Number(boats)) || 0);
    if (n <= 0) return { diesel: 0, food: 0, skilled: 0 };
    return { diesel: Math.ceil(n / 8), food: Math.ceil(n / 8),
      skilled: Math.ceil(n / 6) };
  }
  // 損耗は艇単位の確率（最終較正2027-01-01）。区画単位の抽選では
  // 残り1隻の区画も12隻の区画も同じ確率で1隻失い、穴あきが加速していた。
  // 日常損耗は荒天・故障・哨戒機/潜水艦との遭遇で、1944年以降に増える
  // （史実の喪失は少なくとも179隻＋非戦闘約21隻で、後半に集中する）。
  // 敵艦隊通過・近傍の敵航空基地は艇単位の上乗せとして加える。
  function picketPerBoatLossChance(year, threat = {}) {
    const y = Number(year) || 1942;
    let q = y >= 1945 ? 0.0032 : y >= 1944 ? 0.0019 : y >= 1943 ? 0.0009
      : y >= 1942 ? 0.0004 : 0.0002;
    const subs = Math.max(0, Math.floor(Number(threat.submarines)) || 0);
    const surface = Math.max(0, Math.floor(Number(threat.surfaceFleets)) || 0);
    const maxShips = Math.max(0, Math.floor(Number(threat.maxSurfaceShips)) || 0);
    if (subs > 0) q += 0.012 + Math.min(0.012, (subs - 1) * 0.004);
    if (surface > 0) {
      q += (maxShips >= 8 ? 0.028 : maxShips >= 3 ? 0.018 : 0.010)
        + Math.min(0.012, (surface - 1) * 0.004);
    }
    if (threat.airThreat) q += y >= 1944 ? 0.0032 : 0.0016;
    return Math.min(0.06, q);
  }
  function picketMaxBoats(def, netLevel) {
    if (def.line === 'main') return netLevel >= 2 ? 12 : netLevel >= 1 ? 8 : 0;
    return netLevel >= 2 ? 6 : 0;
  }
  // 区画の航空探知率（充足100%・大編隊基準の実効値）。艇間隔は常時線上で
  // 数十nm、視認半径は十数nmで線は粗いため、昼62%・薄明32%・夜11%を
  // 基礎に充足率と天候で割り引く。穴（充足0）は0（監査2026-12-29で
  // 二重判定を一本化し実効値へ寄せた）。
  function picketDetectionChance(fillRate, phase, weatherMul = 1) {
    const fill = clamp(Number(fillRate) || 0, 0, 1);
    if (fill <= 0) return 0;
    const base = phase === 'night' ? 0.11 : phase === 'twilight' ? 0.32 : 0.62;
    // 充足率の効きは線形に近く（艇間隔が広がるほど視認の隙がそのまま増える。
    // 最終較正2027-01-01で指数0.7→0.8。充足50%の昼は約36%）
    return clamp(base * Math.pow(fill, 0.8) * clamp(Number(weatherMul) || 1, 0.2, 1), 0, 0.95);
  }
  // 艦隊探知は煙視認で航空より昼に強いが、85%級ではない（昼60%・薄明35%・夜15%）
  function picketFleetDetectionChance(fillRate, phase, weatherMul = 1) {
    const fill = clamp(Number(fillRate) || 0, 0, 1);
    if (fill <= 0) return 0;
    const base = phase === 'night' ? 0.15 : phase === 'twilight' ? 0.35 : 0.60;
    return clamp(base * Math.pow(fill, 0.8) * clamp(Number(weatherMul) || 1, 0.2, 1), 0, 0.95);
  }
  // 哨戒線の年代ゲート: 東方哨戒線の本格編成は1941年12月徴用〜1942年2月。
  // 対米英開戦が早まればその時点で徴用が始まる。
  function picketEraOk(state) {
    return watchYearOf(state) >= 1941.92
      || atWar(state, 'JP', 'US') || atWar(state, 'JP', 'UK');
  }
  function watchYearOf(state) {
    return (state?.eraYear || 1935) + ((state?.eraMonth || 1) - 1) / 12;
  }
  function normalizeWatchAssets(intel, state) {
    const year = watchYearOf(state);
    if (!intel.watchPostState || typeof intel.watchPostState !== 'object'
      || Array.isArray(intel.watchPostState)) intel.watchPostState = {};
    const postIds = new Set(WATCH_POST_DEFS.map((d) => d.id));
    Object.keys(intel.watchPostState).forEach((k) => {
      if (!postIds.has(k)) delete intel.watchPostState[k];
    });
    WATCH_POST_DEFS.forEach((def) => {
      const raw = intel.watchPostState[def.id];
      const st = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
      // 保留通報の配列は参照を保つ（センサー実体が同じ配列へ積むため）
      const pendW = Array.isArray(st.pendingWatchReports) ? st.pendingWatchReports : [];
      const pendF = Array.isArray(st.pendingFleetReports) ? st.pendingFleetReports : [];
      if (pendW.length > 24) pendW.splice(0, pendW.length - 24);
      if (pendF.length > 24) pendF.splice(0, pendF.length - 24);
      intel.watchPostState[def.id] = {
        discovered: st.discovered === true,
        pendingWatchReports: pendW, pendingFleetReports: pendF
      };
    });
    const hadPicketState = intel.picketState && typeof intel.picketState === 'object'
      && !Array.isArray(intel.picketState);
    if (!hadPicketState) intel.picketState = {};
    const sectorIds = new Set(PICKET_SECTOR_DEFS.map((d) => d.id));
    Object.keys(intel.picketState).forEach((k) => {
      if (!sectorIds.has(k) && !['enabled', 'seeded', 'totalRequisitioned'].includes(k)) {
        delete intel.picketState[k];
      }
    });
    // 既存セーブで enabled が真偽値でないものは解散中として扱う
    // （文字列 "false" 等の改竄で運用中へ戻さない。監査2026-12-29）
    intel.picketState.enabled = hadPicketState
      ? intel.picketState.enabled === true : true;
    intel.picketState.totalRequisitioned = Math.max(0,
      Math.min(PICKET_TOTAL_REQUISITION_CAP,
        Math.floor(Number(intel.picketState.totalRequisitioned)) || 0));
    const netLv = intel.watchNet?.JP?.level || 0;
    PICKET_SECTOR_DEFS.forEach((def) => {
      const raw = intel.picketState[def.id];
      const isNew = !raw || typeof raw !== 'object' || Array.isArray(raw);
      const st = isNew ? {} : raw;
      const maxBoats = picketMaxBoats(def, netLv);
      // 1942年以降開始は線が形成途上（充足約7割）から始める。
      // 1935年開始は0隻で、整備と徴用で育つ。
      // シードは初回だけ（区画キーを消した改竄セーブで7割が復活し
      // 解散返還を繰り返せないように seeded フラグで固定する）
      const seeded = isNew && intel.picketState.seeded !== true
        && year >= 1942 && maxBoats > 0 ? Math.round(maxBoats * 0.7) : 0;
      const pendW = Array.isArray(st.pendingWatchReports) ? st.pendingWatchReports : [];
      const pendF = Array.isArray(st.pendingFleetReports) ? st.pendingFleetReports : [];
      if (pendW.length > 24) pendW.splice(0, pendW.length - 24);
      if (pendF.length > 24) pendF.splice(0, pendF.length - 24);
      // 艇数は現在の定数以下へ丸める（定数超過分を解散で船腹化できない。
      // シード分は徴用済み勘定に入れない＝未払いの船腹を返還しない）
      const boatsNorm = intel.picketState.enabled === false ? 0
        : Math.max(0, Math.min(maxBoats, Math.floor(Number(st.boats)) || seeded));
      intel.picketState[def.id] = {
        boats: boatsNorm,
        accountedBoats: Math.min(boatsNorm, Math.max(0,
          Math.floor(Number(st.accountedBoats)) || 0)),
        losses: Math.max(0, Math.min(999, Math.floor(Number(st.losses)) || 0)),
        starved: st.starved === true,
        pendingWatchReports: pendW, pendingFleetReports: pendF
      };
    });
    intel.picketState.seeded = true;
  }
  // 現在有効なセンサー（戦略哨＋哨戒区画）を実体として返す。
  // 保留通報は状態オブジェクト側に保持されるため、同じ参照を渡し続ける。
  function watchSensorsFor(state, phase = 'day') {
    if (!state) return [];
    const intel = ensureIntelligence(state);
    if (!intel) return [];
    const year = watchYearOf(state);
    const baseById = new Map((state.bases || []).map((b) => [b.id, b]));
    const sensors = [];
    WATCH_POST_DEFS.forEach((def) => {
      const st = intel.watchPostState[def.id];
      const anchor = baseById.get(def.anchorBaseId);
      const netLv = intel.watchNet?.[def.owner]?.level || 0;
      let active = false, residual = false;
      if (year >= def.since && netLv >= 1 && anchor) {
        const anchorFriendly = anchor.owner === def.owner || allied(anchor.owner, def.owner);
        if (def.kind === 'coastwatcher') {
          // 占領後も残留網は残る（発見されるまで）。ただし後背地のない
          // 小環礁・港湾都市の哨は残留できず、中立所有でも稼働しない。
          residual = !anchorFriendly && anchor.owner !== 'NEUTRAL'
            && def.residualCapable !== false;
          active = !st.discovered && (anchorFriendly || residual);
          if (!active) residual = false;
        } else {
          active = anchorFriendly;
          if (active && st.discovered) st.discovered = false;
        }
      }
      sensors.push({ ...def, airType: 'watchtower', airbaseLv: residual ? 1 : 2,
        active, residual, sensorNmOverride: residual ? 36 : 50,
        // 残留網の航空探知も昼夜で割り引く（夜間に無傷の哨より強くしない。
        // 最終較正2027-01-01。従来は昼夜とも75%固定だった）
        detectionChance: residual
          ? (phase === 'night' ? 0.22 : phase === 'twilight' ? 0.48 : 0.75) : null,
        // 残留網の艦隊探知も昼夜で割り引く（夜間に無傷の哨より強くしない）
        fleetDetectionChance: null, fleetChanceMul: residual ? 0.65 : 1,
        // 残留の不利は探知・補給・発見リスクに置く。通報自体は平文＋中継で
        // 分単位〜数十分だったため遅延上乗せは小さく（ブーゲンビル→
        // ガダルカナルの史実警報を構造的に不成立にしない。監査2026-12-29）
        delayExtraHours: residual ? 0.4 : 0,
        pendingWatchReports: st.pendingWatchReports,
        pendingFleetReports: st.pendingFleetReports, _stateRef: st });
    });
    const netLvJp = intel.watchNet?.JP?.level || 0;
    PICKET_SECTOR_DEFS.forEach((def) => {
      const st = intel.picketState[def.id];
      const maxBoats = picketMaxBoats(def, netLvJp);
      const fillRate = maxBoats > 0 ? clamp(st.boats / maxBoats, 0, 1) : 0;
      const lat = (def.latMin + def.latMax) / 2;
      const lon = (def.lonMin + def.lonMax) / 2;
      const wxMul = global.SolomonWeather?.getWeatherAt?.(lat, lon)?.reconMul ?? 1;
      sensors.push({ ...def, lat, lon, airType: 'watchtower', airbaseLv: 1,
        box: { latMin: def.latMin, latMax: def.latMax, lonMin: def.lonMin, lonMax: def.lonMax },
        active: intel.picketState.enabled !== false && maxBoats > 0 && st.boats > 0 && !st.starved && picketEraOk(state),
        boats: st.boats, maxBoats, fillRate, starved: Boolean(st.starved),
        detectionChance: picketDetectionChance(fillRate, phase, wxMul),
        fleetDetectionChance: picketFleetDetectionChance(fillRate, phase, wxMul),
        pendingWatchReports: st.pendingWatchReports,
        pendingFleetReports: st.pendingFleetReports, _stateRef: st });
    });
    return sensors;
  }
  // 観測者向け表示ビュー（自軍・同盟のみ。敵の哨・穴は含めない）
  function watchMapViewFor(state, observer) {
    if (!state || !ALL().includes(observer)) return { posts: [], sectors: [] };
    const sensors = watchSensorsFor(state);
    const friendly = (owner) => owner === observer || allied(owner, observer);
    return {
      posts: sensors.filter((s) => !s.box && friendly(s.owner)).map((s) => ({
        id: s.id, owner: s.owner, kind: s.kind, name: s.name, lat: s.lat, lon: s.lon,
        active: s.active, residual: Boolean(s.residual) })),
      sectors: sensors.filter((s) => s.box && friendly(s.owner)).map((s) => ({
        id: s.id, owner: s.owner, line: s.line, name: s.name,
        latMin: s.latMin, latMax: s.latMax, lonMin: s.lonMin, lonMax: s.lonMax,
        lat: s.lat, lon: s.lon, boats: s.boats, maxBoats: s.maxBoats,
        fillRate: s.fillRate, active: s.active, starved: Boolean(s.starved),
        enabled: state.intelligence?.picketState?.enabled !== false }))
    };
  }
  function setPicketEnabled(state, side, enabled) {
    const intel = ensureIntelligence(state);
    if (!intel || side !== 'JP') {
      return { ok: false, reason: '特設監視艇の哨戒線は日本のみが運用します。' };
    }
    const next = enabled === true;
    if (intel.picketState.enabled === next) {
      return { ok: false, reason: next ? '哨戒線は既に運用中です。' : '哨戒線は既に解散しています。' };
    }
    intel.picketState.enabled = next;
    if (!next) {
      // 解散・徴用解除: 徴用中の船腹を戻す（喪失分は戻らない）
      let returned = 0;
      PICKET_SECTOR_DEFS.forEach((def) => {
        const st = intel.picketState[def.id];
        returned += Math.min(st.boats, st.accountedBoats) * PICKET_BOAT_TONNAGE;
        st.boats = 0; st.accountedBoats = 0;
        st.pendingWatchReports = []; st.pendingFleetReports = [];
      });
      const ship = state.historical?.shipping?.JP;
      if (ship && returned > 0) ship.cargo = (ship.cargo || 0) + returned;
      return { ok: true, enabled: false,
        message: `特設監視艇の哨戒線を解散し、徴用漁船を船腹へ戻しました（約${Math.round(returned / 1000)}千トン）。本土東方の早期警戒は細ります。` };
    }
    return { ok: true, enabled: true,
      message: '特設監視艇の哨戒線の運用を再開しました。徴用と配備は段階的に進みます。' };
  }
  // 維持・補充・損耗・残留網の発見（戦略ターン単位）。
  // コストは軽油・糧食（漁業の代償込み）・熟練工・船腹（徴用）で払う。
  function processWatchAssetsTurn(state, out, playerSide) {
    const intel = state.intelligence;
    if (!intel?.watchPostState || !intel?.picketState) return;
    const year = watchYearOf(state);
    const turn = state.currentTurn || 1;
    const baseById = new Map((state.bases || []).map((b) => [b.id, b]));
    // 残留網の発見: 占領側の警備・電波探知で少しずつ潰される
    WATCH_POST_DEFS.filter((d) => d.kind === 'coastwatcher'
      && d.residualCapable !== false).forEach((def) => {
      const st = intel.watchPostState[def.id];
      const anchor = baseById.get(def.anchorBaseId);
      if (!anchor || st.discovered || year < def.since) return;
      const anchorFriendly = anchor.owner === def.owner || allied(anchor.owner, def.owner);
      if (anchorFriendly) { st.discovered = false; return; }
      if (anchor.owner === 'NEUTRAL') return;
      const garrison = (anchor.groundUnits || [])
        .reduce((a, u) => a + Math.max(0, u.manpower || 0), 0);
      // 数年生き延びた哨もあるため発見は緩やかに（基礎0.3%/ターン＋警備規模）
      const p = 0.003 + Math.min(0.012, garrison / 1000000);
      if (rng() < p) {
        st.discovered = true;
        st.pendingWatchReports = []; st.pendingFleetReports = [];
        if (def.owner === playerSide || allied(def.owner, playerSide)) {
          out.push(`【監視網】${def.name}との連絡が途絶えました。占領側の捜索で網が潰された模様です。`);
        }
      }
    });
    // 哨戒線: 徴用・補充・維持・損耗。年代ゲート前（1941年12月・対米英
    // 開戦前）は徴用も維持もしない。整備中の先行徴用はしない（表示定数と
    // 食い違う「8/0隻」を作らない。監査2026-12-29）。
    const netLv = intel.watchNet?.JP?.level || 0;
    const enabled = intel.picketState.enabled !== false && picketEraOk(state);
    // 維持費の支払い元は自軍・同盟の横須賀→東京（占領側の在庫を引かない）
    const homeCandidates = ['yokosuka', 'tokyo'].map((id) => baseById.get(id))
      .filter((b) => b && (b.owner === 'JP' || allied(b.owner, 'JP')));
    const pool = skilledPool(state, 'JP');
    const ship = state.historical?.shipping?.JP;
    let totalBoats = 0, maintained = true;
    // 維持不足時に常に南の区画から休止しないよう支払い順をターンで回す
    const sectorOrder = PICKET_SECTOR_DEFS.map((def, i) =>
      PICKET_SECTOR_DEFS[(i + turn) % PICKET_SECTOR_DEFS.length]);
    sectorOrder.forEach((def) => {
      const st = intel.picketState[def.id];
      const maxBoats = picketMaxBoats(def, netLv);
      if (!enabled || maxBoats <= 0) { totalBoats += st.boats; return; }
      // 補充は徴用キューで自動（1区画1ターン1隻まで）。船腹と熟練工
      // （艇長・無線員等の海軍派遣分）を払う。累計徴用には上限がある。
      if (st.boats < maxBoats && ship && (ship.cargo || 0) > PICKET_BOAT_TONNAGE * 4
        && pool && (pool.skilled || 0) >= 6
        && (intel.picketState.totalRequisitioned || 0) < PICKET_TOTAL_REQUISITION_CAP) {
        ship.cargo -= PICKET_BOAT_TONNAGE;
        pool.skilled -= 6;
        st.boats += 1;
        intel.picketState.totalRequisitioned =
          (intel.picketState.totalRequisitioned || 0) + 1;
        st.accountedBoats = Math.min(st.boats, st.accountedBoats + 1);
      }
      if (st.boats > maxBoats) {
        // 整備水準が下がった等で定数超過した分は徴用解除して戻す
        const excess = st.boats - maxBoats;
        const returned = Math.min(excess, st.accountedBoats) * PICKET_BOAT_TONNAGE;
        if (ship && returned > 0) ship.cargo = (ship.cargo || 0) + returned;
        st.accountedBoats = Math.max(0, st.accountedBoats - excess);
        st.boats = maxBoats;
      }
      totalBoats += st.boats;
      if (st.boats <= 0) return;
      // 維持: 軽油・糧食は横須賀（無ければ東京）の在庫から、熟練工はプールから。
      // 糧食には徴用漁船の漁業の代償を含む。払えない区画はそのターン休止扱い。
      const upkeep = picketUpkeep(st.boats);
      const dieselNeed = upkeep.diesel;
      const foodNeed = upkeep.food;
      // 維持の熟練工は無線・整備・交代要員分（乗員が毎ターン消えない）
      const skilledNeed = upkeep.skilled;
      const home = homeCandidates.find((b) => (b.diesel || 0) >= dieselNeed
        && (b.food || 0) >= foodNeed);
      if (home && pool && (pool.skilled || 0) >= skilledNeed) {
        home.diesel -= dieselNeed;
        home.food -= foodNeed;
        pool.skilled -= skilledNeed;
        st.starved = false;
      } else {
        st.starved = true;
        maintained = false;
      }
      // 損耗: 敵艦隊（潜水艦・水上艦艇）が区画を通ると艇が狙われる。
      // 真の穴位置は敵へ見せず、敵AIも穴を学習しない。
      // 艦隊移動はターン単位のため、前位置→現位置の線分が区画近傍を
      // 通ったかで見る（通過して外へ出た艦隊も損耗判定を受ける）
      const segNear = (f) => {
        const prevLat = Number.isFinite(f.prevLat) ? f.prevLat : f.lat;
        const prevLon = Number.isFinite(f.prevLon) ? f.prevLon : f.lon;
        // 線分×区画の交差で見る（端点・中点だけでは区画の角をかすめる
        // 通過を取りこぼす。探知側 segmentCrossesBox と同種の是正）
        const crosses = global.SolomonLogistics?.segmentCrossesBox;
        if (crosses) return crosses(def, prevLat, prevLon, f.lat, f.lon, 1);
        const inBox = (la, lo) => la >= def.latMin - 1 && la <= def.latMax + 1
          && lo >= def.lonMin - 1 && lo <= def.lonMax + 1;
        return inBox(f.lat, f.lon) || inBox(prevLat, prevLon);
      };
      const threats = (state.fleets || []).filter((f) => f.owner !== 'JP'
        && !allied(f.owner, 'JP') && atWar(state, 'JP', f.owner)
        && !f.dockedBaseId && (f.ships || []).some((sh) => !sh.sunk)
        && !(f.type === 'SS' && f.subDepth !== 'surface') && segNear(f));
      // 前線航空基地（航空機がいる場合）が哨戒機の届く距離（区画中心から
      // 約700海里）にあれば空からの損耗が増える。緯度経度の箱判定では
      // 高緯度で距離が歪むため海里換算で見る
      const cLat = (def.latMin + def.latMax) / 2;
      const cLon = (def.lonMin + def.lonMax) / 2;
      const airThreat = (state.bases || []).some((b) => {
        if (b.owner === 'JP' || allied(b.owner, 'JP')
          || !atWar(state, 'JP', b.owner)
          || !['airfield', 'seaplane'].includes(b.airType)
          || (b.airbaseLv || 0) < 2
          || !Object.values(b.airUnits || {}).some((c) => (Number(c) || 0) > 0)) {
          return false;
        }
        const dLatNm = (b.lat - cLat) * 60;
        const dLonNm = (b.lon - cLon) * 60
          * Math.max(0.2, Math.cos(cLat * Math.PI / 180));
        return Math.hypot(dLatNm, dLonNm) <= 700;
      });
      const surfaceFleets = threats.filter((f) => f.type !== 'SS');
      const perBoatQ = picketPerBoatLossChance(year, {
        submarines: threats.length - surfaceFleets.length,
        surfaceFleets: surfaceFleets.length,
        maxSurfaceShips: surfaceFleets.reduce((a, f) => Math.max(a,
          (f.ships || []).filter((sh) => !sh.sunk).length), 0),
        airThreat });
      // 艇ごとに抽選し、1区画1ターンの喪失は2隻まで（掃討でも全滅しない）
      let lostNow = 0;
      for (let i = 0; i < st.boats && lostNow < 2; i++) {
        if (rng() < perBoatQ) lostNow += 1;
      }
      if (lostNow > 0) {
        st.boats = Math.max(0, st.boats - lostNow);
        st.accountedBoats = Math.max(0, Math.min(st.accountedBoats, st.boats));
        st.losses += lostNow;
        totalBoats -= lostNow;
        if (playerSide === 'JP' || allied('JP', playerSide)) {
          // 日常損耗まで「敵の攻撃」と断定しない（原因不明の行方不明として出す）
          const cause = threats.length || airThreat
            ? '敵の攻撃を受けて失われました' : '行方不明になりました（荒天・故障・敵哨戒機の可能性があります）';
          out.push(`【監視艇】${def.name}で特設監視艇${lostNow}隻が${cause}（残り${st.boats}隻）。区画の探知に穴があきます。`);
        }
      }
    });
    if (!maintained && enabled && totalBoats > 0
      && (playerSide === 'JP' || allied('JP', playerSide))) {
      out.push('【監視艇】軽油・糧食・熟練工の不足で、一部の哨戒区画を維持できていません。');
    }
  }
  function buildWatchNetwork(state, side) {
    const intel = ensureIntelligence(state);
    if (!intel || !ALL().includes(side)) return { ok: false, reason: '対象陣営が不正です。' };
    const turn = state.currentTurn || 1;
    const year = (state.eraYear || 1935) + ((state.eraMonth || 1) - 1) / 12;
    const w = intel.watchNet[side];
    if (w.buildingUntilTurn && w.buildingUntilTurn <= turn) {
      // 期限到来分を先に完了させる（再開始で支払い済み整備が消えないように）
      w.buildingUntilTurn = 0;
      w.level = Math.min(WATCH_NET_MAX[side] ?? 2, w.level + 1);
      watchNetRegistry[side] = w.level;
    }
    if (w.buildingUntilTurn > turn) return { ok: false, reason: '監視網の整備が進行中です。' };
    if (w.level >= (WATCH_NET_MAX[side] ?? 2)) return { ok: false, reason: '監視網はこれ以上整備できません。' };
    // 年代前提は交戦中でも絶対条件。制約は戦争の有無でなく動員体制・無線機
    // 生産・協力基盤の蓄積であり、1930年代の局地戦でLv3網は作れない。
    // 陣営別年代ゲート（監査2026-12-29）: 日本の哨戒線は1941年9月の
    // 徴用準備以降（完成は1941年12月〜1942年2月）、米は1942年以降、
    // 英NZ網は1939年以降、豪は戦前骨格から整備できる。
    if (w.level === 0) {
      const gate = side === 'JP' ? 1941.67 : side === 'US' ? 1942
        : side === 'UK' ? 1939 : side === 'AU' ? 1935 : 1940;
      if (year < gate) {
        return { ok: false, reason: side === 'JP'
          ? '特設監視艇の徴用・哨戒線整備は開戦直前（1941年秋以降）の動員が前提です。'
          : '監視網の本格整備は開戦前後の動員が前提です。豪州・NZのコーストウォッチャー骨格が戦前〜開戦直後にありました。' };
      }
    }
    if (w.level === 1 && side === 'JP' && year < 1942.5) {
      return { ok: false, reason: '哨戒線の副線整備（Lv2）は1942年央以降の戦時体制が前提です。' };
    }
    if (w.level >= 1 && side !== 'AU' && year < 1941) {
      return { ok: false, reason: '本格的な監視網の整備は開戦前後の動員（1941年以降）が前提です。' };
    }
    if (w.level >= 2 && year < 1942.5) {
      return { ok: false, reason: '監視網の完成（Lv3）は1942年央以降の戦時体制の整備が前提です。' };
    }
    if ((intel.agencies[side]?.level || 0) < 1) return { ok: false, reason: '諜報機関が未編成です（機関Lv1以上が必要）。' };
    const cost = 120 * (w.level + 1);
    const pool = skilledPool(state, side);
    if (!pool || (pool.skilled || 0) < cost) return { ok: false, reason: `監視網の整備に熟練工${cost}名が必要です。` };
    pool.skilled -= cost;
    // 1941年12月徴用→1942年2月編成→4月に線として機能。Lv0→1は約2か月、
    // 上位Lvは約2か月半（1ターン=3日）
    w.buildingUntilTurn = turn + (w.level === 0 ? 18 : 24);
    const label = side === 'JP' ? '特設監視艇の徴用・哨戒線の整備'
      : ['AU', 'UK'].includes(side) ? 'コーストウォッチャー連絡網の整備' : side === 'US' ? '沿岸監視・警報連絡網の整備' : '沿岸監視網の整備';
    return { ok: true, message: `${label}を始めました（約${w.level === 0 ? 54 : 72}日でLv${w.level + 1}）。` };
  }
  function startDfStation(state, side, baseId) {
    const intel = ensureIntelligence(state);
    if (!intel || !ALL().includes(side)) return { ok: false, reason: '対象陣営が不正です。' };
    const base = (state.bases || []).find((b) => b.id === baseId);
    if (!base || base.owner !== side) return { ok: false, reason: '自軍拠点を選んでください。' };
    if ((base.portLv || 0) < 1 && (base.airbaseLv || 0) < 1) {
      return { ok: false, reason: '方位測定局には港湾か飛行場のある拠点が必要です（電源・通信・補給）。' };
    }
    base.facilities = base.facilities || {};
    const cur = Math.max(0, Math.min(3, base.facilities.df?.lv || 0));
    if (cur >= 3) return { ok: false, reason: '方位測定局は最大Lv3です。' };
    if (!Array.isArray(state.facilityQueue)) state.facilityQueue = [];
    if (state.facilityQueue.some((q) => q.kind === 'dfStation' && q.baseId === baseId)) {
      return { ok: false, reason: 'この拠点で方位測定局の工事が進行中です。' };
    }
    const maxSlots = global.SolomonStrategicEconomy?.getFacilityConstructionSlots?.(base) ?? 3;
    if (state.facilityQueue.filter((q) => q.baseId === baseId).length >= maxSlots) {
      return { ok: false, reason: `この拠点の施工枠（最大${maxSlots}件同時）が満杯です。` };
    }
    const cement = 60 + cur * 40, iron = 40 + cur * 30, skilled = 60 + cur * 40;
    if ((base.cement || 0) < cement || (base.iron || 0) < iron) {
      return { ok: false, reason: `建設資材が不足しています（セメント${cement}・鉄鋼${iron}）。` };
    }
    const pool = skilledPool(state, side);
    if (!pool || (pool.skilled || 0) < skilled) return { ok: false, reason: `方位測定局の建設に熟練工${skilled}名が必要です。` };
    base.cement -= cement; base.iron -= iron; pool.skilled -= skilled;
    const days = 60 + cur * 30;
    state.facilityQueue.push({ id: `df_${baseId}_${state.currentTurn || 1}`, kind: 'dfStation',
      baseId, baseShort: base.short, owner: side, label: `方位測定局 Lv.${cur + 1}`,
      targetLv: cur + 1, daysLeft: days, totalDays: days,
      cost: { cement, iron, skilled } });
    return { ok: true, message: `${base.short}で方位測定局Lv${cur + 1}の建設を始めました（約${days}日）。` };
  }
  // 同盟共有率。米英は1943年5月BRUSA以降に本格化し、独伊・日独は薄い。
  // 完全共有にはしない（ウルトラの秘匿管理）。
  function shareRate(a, b, year) {
    const pair = [a, b].sort().join('-');
    // 米英: 1941年限定→1942年10月ホルデン協定（海軍）→1943年5月BRUSA→1944年深化
    if (pair === 'UK-US') return year >= 1944 ? 0.75 : year >= 1943 + 4 / 12 ? 0.7
      : year >= 1942 + 9 / 12 ? 0.45 : year >= 1941 ? 0.25 : 0.15;
    if (pair === 'AU-US') return year >= 1943 ? 0.6 : year >= 1942 ? 0.45 : 0.35;
    if (pair === 'AU-UK') return year >= 1943 ? 0.5 : year >= 1942 ? 0.45 : 0.35;
    if (pair === 'DE-IT') return 0.15;
    if (pair === 'DE-JP' || pair === 'IT-JP') return 0.05;
    if (pair === 'JP-MAN') return 0.3;
    if (pair === 'CCP-CN') return 0.05;
    // ウルトラはソ連へ渡していない。国共間も薄い
    if (a === 'SU' || b === 'SU') return 0.05;
    return 0.1;
  }
  // 実効解読度（自力＋同盟共有）。共有分は自力上限+20まで。
  function sharedCryptoLevel(state, observer, target, stream = 'ops') {
    if (!state || !observer || !target || observer === target) return 0;
    if (!state.intelligence) ensureIntelligence(state);
    const own = cryptoLevel(state, observer, target, stream);
    const year = (state.eraYear || 1935) + ((state.eraMonth || 1) - 1) / 12;
    let best = own;
    ALL().forEach((ally) => {
      const isAlly = global.SolomonHistorical?.isAlliedPair
        ? global.SolomonHistorical.isAlliedPair(observer, ally, state)
        : allied(observer, ally);
      if (ally === observer || ally === target || !isAlly) return;
      const rate = effectiveShareRate(state, observer, ally, year);
      const shared = cryptoLevel(state, ally, target, stream) * rate;
      // 分担体制では相手の成果に乗るのが本質。自力上限+20と
      // 同盟国上限×共有率の大きい方まで受け取れる（完全共有にはしない）
      const cap = Math.max(cryptoCap(observer, target, stream, year) + 20,
        cryptoCap(ally, target, stream, year) * rate);
      if (Math.min(shared, cap) > best) best = Math.min(shared, cap);
    });
    return Math.min(best, 95);
  }
  // 発覚摩擦中は共有率が鈍る（SACO型の同盟内競合。期限付き）。
  // 史実の摩擦は許可喪失・統制・情報の濾過が本体で、暗号共有の全面半減では
  // ないため×0.7に留める（監査2026-12-29）。
  function effectiveShareRate(state, a, b, year) {
    const base = shareRate(a, b, year);
    const until = state?.intelligence?.shareFriction?.[[a, b].sort().join('-')] || 0;
    return until >= (state?.currentTurn || 1) ? base * 0.7 : base;
  }
  // AI作戦予告入力: 解読度（共有込み）だけから決定的に導く脅威推定の上乗せ。
  // 敵の真の目標・編成・艦隊位置は読まない。発見済み接触への上乗せと
  // 迎撃確率への加算にだけ使う（未発見艦隊へは反応しない）。
  function operationWarningFor(state, observer, target) {
    const neutral = { stage: 0, threatMul: 1, interceptBonus: 0 };
    if (!state || !observer || !target || observer === target
      || !ALL().includes(observer) || !ALL().includes(target)) return neutral;
    // 未初期化状態では初期化の副作用（熟練工配属）を起こさず中立値を返す
    if (!state.intelligence) return neutral;
    const isAlly = global.SolomonHistorical?.isAlliedPair
      ? global.SolomonHistorical.isAlliedPair(observer, target, state)
      : allied(observer, target);
    if (isAlly || !atWar(state, observer, target)) return neutral;
    const ops = sharedCryptoLevel(state, observer, target, 'ops');
    const stage = stageOf(ops);
    if (stage === 0) {
      // 補助・商船系統だけ読めている場合の弱い兆候（プレイヤー予告と対称）
      return sharedCryptoLevel(state, observer, target, 'aux') >= 40
        ? { stage: 0, threatMul: 1.05, interceptBonus: 0.03 } : neutral;
    }
    return { stage,
      threatMul: [1, 1.06, 1.12, 1.20, 1.28][stage],
      // 迎撃上乗せは絶対値のため脅威倍率と釣り合う幅へ圧縮（監査2026-12-29）
      interceptBonus: [0, 0.03, 0.06, 0.09, 0.12][stage] };
  }
  // 漏洩を信じない陣営個性（警戒の積み上がりにくさ）。日本は史実で顕著。
  const LEAK_SKEPTICISM = { JP: 0.45, SU: 0.6, DE: 0.8, IT: 0.85 };
  const alertBandOf = (alert) => alert >= 60 ? '強い疑念' : alert >= 30 ? '疑念' : '平常';
  function coverAction(state, side) {
    const intel = ensureIntelligence(state);
    if (!intel || !ALL().includes(side)) return { ok: false, reason: '対象陣営が不正です。' };
    if (!intel.cover[side] && (intel.agencies[side]?.level || 0) < 1) {
      return { ok: false, reason: '諜報機関が未編成です（機関Lv1以上が必要）。' };
    }
    intel.cover[side] = !intel.cover[side];
    return { ok: true, cover: intel.cover[side],
      message: intel.cover[side]
        ? 'カバー行動を始めました。偵察機に「発見」させる等の情報源秘匿で敵警戒の積み上がりが鈍ります（解読の進みは少し鈍り、維持に熟練工を使います）。'
        : 'カバー行動を止めました。解読は速く進みますが、使いすぎると敵に漏洩を疑われやすくなります。' };
  }
  const skilledPool = (state, side) => state?.historical?.mobilization?.[side] || null;
  function setAgencyLevel(state, side, level) {
    const intel = ensureIntelligence(state);
    if (!intel || !ALL().includes(side)) return { ok: false, reason: '対象陣営が不正です。' };
    const ag = intel.agencies[side];
    const lv = Math.max(0, Math.min(AGENCY_MAX[side] ?? 5, Math.floor(Number(level)) || 0));
    if (lv === ag.level) return { ok: false, reason: lv >= (AGENCY_MAX[side] ?? 5)
      ? 'この陣営の機関はこれ以上拡大できません。' : '現在の機関レベルと同じです。' };
    const turn = state.currentTurn || 1;
    if (lv > ag.level && turn - (ag.lastChangeTurn ?? -999) < 10) {
      return { ok: false, reason: '機関の拡充には編成期間が必要です（前回の変更から10ターン）。' };
    }
    const need = AGENCY_COST[lv] - ag.assigned;
    const pool = skilledPool(state, side);
    if (need > 0 && !pool) return { ok: false, reason: '熟練工プールが確認できないため配属できません。' };
    if (need > 0 && (pool.skilled || 0) < need) {
      return { ok: false, reason: `熟練工が不足しています（追加配属に${need}名必要、未配属${Math.round(pool.skilled || 0)}名）。` };
    }
    if (pool && need > 0) { pool.skilled -= need; ag.paid = (ag.paid || 0) + need; }
    if (pool && need < 0) {
      const refund = Math.min(-need, ag.paid || 0);
      pool.skilled = (pool.skilled || 0) + refund; ag.paid = (ag.paid || 0) - refund;
    }
    ag.level = lv; ag.assigned = AGENCY_COST[lv]; ag.lastChangeTurn = turn;
    return { ok: true, level: lv, assigned: ag.assigned };
  }
  function setPriority(state, side, target) {
    const intel = ensureIntelligence(state);
    if (!intel || !ALL().includes(side) || !ALL().includes(target) || side === target) {
      return { ok: false, reason: '優先対象が不正です。' };
    }
    if (allied(side, target)) return { ok: false, reason: '同盟相手は優先指定できません。' };
    const ag = intel.agencies[side];
    let removed = null;
    if (ag.priority.includes(target)) ag.priority = ag.priority.filter((x) => x !== target);
    else {
      if (ag.priority.length >= 2) removed = ag.priority[0];
      ag.priority = [...ag.priority, target].slice(-2);
    }
    return { ok: true, priority: [...ag.priority], removed };
  }
  // 守り側操作。方式で操作が変わる（冊子の物理管理か、日鍵運用と方式秘匿か）。
  function defenseAction(state, side, action) {
    const intel = ensureIntelligence(state);
    if (!intel || !ALL().includes(side)) return { ok: false, reason: '対象陣営が不正です。' };
    const turn = state.currentTurn || 1;
    const def = intel.defense[side];
    const system = CIPHER_SYSTEM[side];
    const cut = (streams, aMul, bMul, onlySystem = null) => {
      ALL().forEach((obs) => {
        if (obs === side) return;
        streams.forEach((stream) => {
          if (onlySystem && cipherSystemOf(side, stream) !== onlySystem) return;
          const e = intel.crypto[obs]?.[side]?.[stream];
          if (e) { e.a *= aMul; e.b *= bMul; }
        });
      });
    };
    const clearCaptured = (streams, onlySystem = null) => {
      Object.keys(intel.capturedUntil || {}).forEach((k) => {
        const m = k.match(/^([A-Z]+)>([A-Z]+)\|(ops|aux|dip)$/);
        if (!m || m[2] !== side || !streams.includes(m[3])) return;
        if (onlySystem && cipherSystemOf(side, m[3]) !== onlySystem) return;
        delete intel.capturedUntil[k]; // 交換で落ちた分を失効で二重に落とさない
      });
    };
    const paySkilled = (cost, label) => {
      const pool = skilledPool(state, side);
      if (!pool) return `${label}に熟練工${cost}名が必要です（プール未確認）。`;
      if ((pool.skilled || 0) < cost) return `${label}に熟練工${cost}名が必要です。`;
      pool.skilled -= cost; return null;
    };
    const commonCd = () => turn - (def.lastDefenseTurn ?? -999) < 6
      ? '通信保安の変更は配布・周知に時間がかかります（前回から6ターン）。' : null;
    if (action === 'additive') {
      if (system !== 'codebook') return { ok: false, reason: 'この陣営は機械暗号中心のため乱数表交換はありません。' };
      if (turn - def.lastAdditiveTurn < 6) return { ok: false, reason: '乱数表は最近交換したばかりです（配布が追いつきません）。' };
      const cdErr = commonCd(); if (cdErr) return { ok: false, reason: cdErr };
      const payErr = paySkilled(40, '乱数表の印刷・配布'); if (payErr) return { ok: false, reason: payErr };
      cut(STREAMS, 1, 0.55, 'codebook'); clearCaptured(STREAMS, 'codebook'); // 復元度は残るため回復は速い（JN-25dの形）
      def.lastAdditiveTurn = turn; def.lastDefenseTurn = turn; def.coordPenaltyUntil = turn + 2;
      return { ok: true, message: '乱数表を交換しました。敵の剥離は進み直しになりますが、コードブック知識までは消えません。' };
    }
    if (action === 'codebook') {
      if (system !== 'codebook') return { ok: false, reason: 'この陣営は機械暗号中心のためコードブック改訂はありません。' };
      if (turn - def.lastCodebookTurn < 40) return { ok: false, reason: 'コードブック改訂は印刷・配布に時間がかかります（前回から間隔が必要です）。' };
      const cdErr = commonCd(); if (cdErr) return { ok: false, reason: cdErr };
      const payErr = paySkilled(300, 'コードブック改訂・配布'); if (payErr) return { ok: false, reason: payErr };
      cut(STREAMS, 0.4, 0.6, 'codebook'); clearCaptured(STREAMS, 'codebook'); // 配布完了まで旧版併用のため下がりきらない
      def.lastCodebookTurn = turn; def.lastDefenseTurn = turn; def.coordPenaltyUntil = turn + 4;
      return { ok: true, message: 'コードブックを改訂しました。配布完了まで旧版併用のため、効果は段階的に出ます。' };
    }
    if (action === 'machine') {
      if (system !== 'machine') return { ok: false, reason: 'この陣営はコードブック方式のため暗号機配備はありません。' };
      if (def.machineCoverage >= 0.95) return { ok: false, reason: '暗号機はほぼ全軍へ配備済みです。' };
      if (turn - (def.lastDefenseTurn ?? -999) < 20) return { ok: false, reason: '暗号機の増産・配備には期間が必要です（前回から20ターン）。' };
      const payErr = paySkilled(250, '暗号機の増産・配備'); if (payErr) return { ok: false, reason: payErr };
      def.machineCoverage = Math.min(0.95, def.machineCoverage + 0.15);
      def.lastDefenseTurn = turn;
      return { ok: true, message: `暗号機の配備範囲を広げました（配備率${Math.round(def.machineCoverage * 100)}%）。` };
    }
    if (action === 'keyStrict') {
      if (system !== 'machine') return { ok: false, reason: '日鍵管理は機械暗号の操作です。' };
      def.keyStrict = (def.keyStrict + 1) % 3;
      return { ok: true, message: `日鍵管理を「${['緩い', '標準', '厳格'][def.keyStrict]}」にしました。厳格なほど解読されにくく、連携の手間は増えます。` };
    }
    if (action === 'auxUpdate') {
      if (turn - def.lastAuxTurn < 8) return { ok: false, reason: '補助系統は最近更新したばかりです。' };
      const cdErr = commonCd(); if (cdErr) return { ok: false, reason: cdErr };
      const payErr = paySkilled(30, '補助暗号の更新・配布'); if (payErr) return { ok: false, reason: payErr };
      cut(['aux'], 1, 0.55); clearCaptured(['aux']);
      def.lastAuxTurn = turn; def.lastDefenseTurn = turn; def.coordPenaltyUntil = turn + 1;
      return { ok: true, message: '商船・気象などの補助暗号を更新しました。輸送航路や航空活動が読まれにくくなります。' };
    }
    if (action === 'freq') {
      if (system !== 'codebook') return { ok: false, reason: '交換間隔はコードブック方式の方針です。' };
      // 交換頻度の方針（コードブック方式）。頻繁な交換は配布不足から再使用を招く。
      def.additiveFreq = def.additiveFreq <= 14 ? 30 : def.additiveFreq <= 22 ? 12 : 20;
      return { ok: true, message: `乱数表の交換間隔を約${def.additiveFreq * 3}日ごとにしました。` };
    }
    return { ok: false, reason: '不明な操作です。' };
  }
  const atWar = (state, a, b) => {
    const logi = global.SolomonLogistics;
    if (logi?.areFactionsAtWar) return logi.areFactionsAtWar(a, b, state.eraYear || 1935, state.eraMonth || 1);
    return false;
  };
  const allied = (a, b) => Boolean(global.SolomonLogistics?.isAlliedFaction?.(a, b));
  const aliveFleet = (f) => (f.ships || []).some((sh) => !sh.sunk);
  const atSeaFleet = (f) => !f.dockedBaseId && aliveFleet(f);
  function trafficFactor(state, target) {
    const fleets = (state.fleets || []).filter((f) => f.owner === target && aliveFleet(f));
    const emitting = fleets.filter((f) => atSeaFleet(f) && f.radioSilence === false).length;
    const silent = fleets.filter((f) => atSeaFleet(f) && f.radioSilence !== false).length;
    // 無線封止は傍受材料を大きく減らす（既得の予告は消えない）
    return clamp(0.5 + emitting / 14 + silent / 60 + fleets.length / 120, 0.5, 1.45);
  }
  function processIntelligenceTurn(state, logs, playerSide) {
    const intel = ensureIntelligence(state);
    if (!intel) return [];
    const out = Array.isArray(logs) ? logs : [];
    const turn = state.currentTurn || 1;
    if (intel.lastProcessedTurn === turn) return out;
    intel.lastProcessedTurn = turn;
    const year = (state.eraYear || 1935) + ((state.eraMonth || 1) - 1) / 12;
    // AI機関の成長（プレイヤーは手動）。熟練工プールを枯らさない範囲で上げる。
    ALL().forEach((side) => {
      if (side === playerSide) return;
      const targetLv = Math.min(AGENCY_MAX[side] ?? 5, (INITIAL_AGENCY[side] ?? 1)
        + (year >= 1942 ? 2 : year >= 1939 ? 1 : 0));
      const ag = intel.agencies[side];
      const hasBase = (state.bases || []).some((b) => b.owner === side);
      const warTargets = ALL().filter((t) => t !== side && !allied(side, t) && atWar(state, side, t));
      // AI優先は交戦相手へ寄せる
      if (warTargets.length && !ag.priority.some((t) => warTargets.includes(t))) {
        ag.priority = [warTargets[0], ...ag.priority.filter((t) => !allied(side, t))].slice(0, 2);
      }
      if (hasBase && ag.level < targetLv) {
        const pool = skilledPool(state, side);
        const need = AGENCY_COST[ag.level + 1] - ag.assigned;
        if (pool && (pool.skilled || 0) > need * 4) setAgencyLevel(state, side, ag.level + 1);
      }
    });
    // 守り側の自動運用（AI・プレイヤー共通の定期交換。プレイヤーの手動操作は別枠）
    ALL().forEach((side) => {
      const def = intel.defense[side];
      const system = CIPHER_SYSTEM[side];
      if (def.lastAdditiveTurn < 0) def.lastAdditiveTurn = turn;
      if (def.lastAuxTurn < 0) def.lastAuxTurn = turn;
      if (system === 'codebook' && turn - def.lastAdditiveTurn >= def.additiveFreq) {
        const before = playerSide && playerSide !== side
          ? cryptoLevel(state, playerSide, side, 'ops') : 0;
        defenseAction(state, side, 'additive');
        if (before >= 40) out.push(`【暗号】${FACTION_LABELS[side] || side}の通信様式が変わった兆候があります。解読の進みが鈍る見込みです。`);
      }
      if (turn - def.lastAuxTurn >= def.auxFreq) defenseAction(state, side, 'auxUpdate');
      // AIもカバー行動を使う（解読が進んだ陣営は情報源秘匿に回る）
      if (side !== playerSide && !intel.cover[side]
        && (intel.agencies[side]?.level || 0) >= 2
        && ALL().some((t) => t !== side && !allied(side, t) && atWar(state, side, t)
          && cryptoLevel(state, side, t, 'ops') >= 60)) {
        intel.cover[side] = true;
      }
      // 警戒が高い側は変更を前倒しする（使いすぎるとバレる）。
      // コードブック方式は改訂、機械暗号は日鍵厳格化＋補助更新で対応する。
      // プレイヤー側コードブックは自動改訂せず警告に留め、判断を残す。
      if (def.alert >= 60 && side !== playerSide) {
        if (system === 'codebook' && turn - def.lastCodebookTurn >= 40) {
          if (defenseAction(state, side, 'codebook').ok) def.alert = 25;
        } else if (system === 'machine' && def.keyStrict < 2) {
          def.keyStrict = 2; def.alert = 40;
          if (turn - def.lastAuxTurn >= 8) defenseAction(state, side, 'auxUpdate');
        }
      } else if (def.alert >= 60 && side === playerSide && system === 'codebook'
        && !def.alertWarned) {
        def.alertWarned = true;
        out.push('【通信保安】漏洩の疑いが強まっています。コードブック改訂やカバー行動の検討が必要です。');
      }
      if (def.alert < 30) def.alertWarned = false;
      // 強い疑念では緊急変更（作戦・補助系統のみ。外交系統は別方式で巻き込まない。
      // 剥離・日鍵が落ち、復元知識は残る。ドイツ・日本は疑念でも方式を放棄しにくい）
      const emergencyAt = side === 'JP' ? 95 : side === 'DE' ? 90 : 85;
      if (def.alert >= emergencyAt) {
        ALL().forEach((obs) => {
          if (obs === side) return;
          ['ops', 'aux'].forEach((stream) => {
            const e = intel.crypto[obs]?.[side]?.[stream];
            if (e) e.b *= 0.55;
          });
        });
        Object.keys(intel.capturedUntil || {}).forEach((k) => {
          if (k.split('|')[0]?.split('>')[1] === side) delete intel.capturedUntil[k];
        });
        def.alert = 35;
        if (playerSide && playerSide !== side
          && sharedCryptoLevel(state, playerSide, side, 'ops') >= 40) {
          out.push(`【暗号】${FACTION_LABELS[side] || side}が通信保安を緊急に改めた兆候があります。解読の進みが大きく鈍る見込みです。`);
        } else if (side === playerSide) {
          out.push('【通信保安】漏洩の疑いが強まり、通信保安の緊急変更を余儀なくされました。');
        }
      }
      def.alert = Math.max(0, def.alert - 0.35);
      // カバー行動の維持費（熟練工）。不足すれば自動で切れる
      if (intel.cover[side]) {
        const pool = skilledPool(state, side);
        if (!pool || !Number.isFinite(pool.skilled) || pool.skilled < 2) {
          intel.cover[side] = false;
          if (side === playerSide) out.push('【諜報】熟練工不足のためカバー行動を維持できなくなりました。');
        } else pool.skilled -= 2;
      }
    });
    // 解読成長。乱数は消費しない（決定的）。
    ALL().forEach((observer) => {
      const ag = intel.agencies[observer];
      let agencyMul = [0.25, 0.55, 0.8, 1, 1.25, 1.5][ag.level] || 0.25;
      // 通信保安変更の連携不利と日鍵厳格さの手間は自軍の情報処理へ跳ね返る
      if ((intel.defense[observer].coordPenaltyUntil || 0) >= turn) agencyMul *= 0.75;
      if (CIPHER_SYSTEM[observer] === 'machine') agencyMul *= [1.05, 1, 0.9][intel.defense[observer].keyStrict];
      if (intel.cover[observer]) agencyMul *= 0.92; // カバー行動の手間
      const techMul = 1 + clamp(state.factions?.[observer]?.techBonuses?.sigintBonus || 0, 0, 0.3) * 2;
      ALL().forEach((target) => {
        if (target === observer || allied(observer, target)) return;
        const war = atWar(state, observer, target);
        const warMul = war ? 1 : 0.3;
        const priorityMul = ag.priority.includes(target) ? 1.6 : 0.65;
        const traffic = trafficFactor(state, target);
        const def = intel.defense[target];
        const antiMul = 1 - clamp(state.factions?.[target]?.techBonuses?.antiSigintBonus || 0, 0, 0.4) * 0.8;
        STREAMS.forEach((stream) => {
          const e = intel.crypto[observer][target][stream];
          const cap = cryptoCap(observer, target, stream, year);
          // 守りの効き: 機械配備・日鍵厳格さは日鍵攻略（b）を、交換間隔の長さは
          // 深度（乱数表再使用）として剥離（b）を速める。
          let guardMul = antiMul;
          if (cipherSystemOf(target, stream) === 'machine') {
            guardMul *= (1 - def.machineCoverage * 0.45) * [1.15, 1, 0.72][def.keyStrict];
          } else {
            // 交換間隔が長いほど深度が溜まり剥離が速い。短い間隔は配布費用で払う
            guardMul *= clamp(Math.max(10, def.additiveFreq) / 30, 0.65, 1.35);
          }
          const base = agencyMul * techMul * warMul * priorityMul * traffic * guardMul;
          const streamMul = stream === 'dip' ? 0.8 : stream === 'aux' ? 1.35 : 1;
          const capDamp = clamp(1 - effOf(e) / (cap * 1.25 + 12), 0.12, 1);
          e.a = clamp(e.a + 0.30 * base * streamMul * capDamp * (1 - e.a / 130), 0, 100);
          e.b = clamp(e.b + 2.0 * base * streamMul * capDamp * (0.45 + e.a / 70) * (1 - e.b / 130), 0, 100);
          // 上限超過（方式交代で上限が下がった場合）は日鍵・剥離側から落とす。
          // 復元知識（a）は残るため、上限が戻れば回復は速い。
          if (effOf(e) > cap && e.a > 0) e.b = Math.min(e.b, cap * 100 / e.a);
        });
        // 警戒: 高解読度で交戦中だと漏洩の疑いが少しずつ積む（使いすぎ検知）。
        // カバー行動で半分、漏洩を信じない陣営ではさらに鈍る
        const ops = cryptoLevel(state, observer, target, 'ops');
        if (war && ops >= 40) {
          const gain = (ops - 35) / 50 * (intel.cover[observer] ? 0.35 : 1)
            * (LEAK_SKEPTICISM[target] ?? 1);
          intel.defense[target].alert = clamp(intel.defense[target].alert + gain, 0, 100);
        }
      });
    });
    // 段階効果: 作戦予告（帯のみ）と既存intel鮮度更新。真値は出さない。
    // 鮮度更新はAI・プレイヤー共通（判断入力の非対称を作らない）。
    ALL().forEach((observer) => {
      ALL().forEach((target) => {
        if (target === observer || allied(observer, target)) return;
        if (sharedCryptoLevel(state, observer, target, 'ops') < 60) return;
        (state.bases || []).forEach((b) => {
          if (b.owner !== target) return;
          const snap = b.intel?.[observer];
          if (!snap?.everInspected) return;
          // 既に観測済みの項目だけ鮮度を保つ。未観測項目を「無い」と確定させない
          ['lastTurn', 'estSupplyTurn', 'estAirTurn', 'estBerthedTurn', 'observedTurn',
            'estDefenderTurn', 'estIndustryTurn', 'dockyardActivityTurn'].forEach((k) => {
            if ((snap[k] || 0) > 0 && snap[k] < turn - 1) snap[k] = turn - 1;
          });
        });
      });
    });
    if (playerSide) {
      ALL().forEach((target) => {
        if (target === playerSide || allied(playerSide, target) || !atWar(state, playerSide, target)) return;
        const ops = sharedCryptoLevel(state, playerSide, target, 'ops');
        const aux = sharedCryptoLevel(state, playerSide, target, 'aux');
        const stage = stageOf(ops);
        const last = intel.warnedTurn[target] || 0;
        const moving = (state.fleets || []).filter((f) => f.owner === target && atSeaFleet(f));
        if (!moving.length || turn - last < 8) return;
        const name = FACTION_LABELS[target] || target;
        if (stage >= 1) {
          intel.warnedTurn[target] = turn;
          const scale = moving.length >= 6 ? '複数の艦隊' : moving.length >= 3 ? '艦隊群' : '艦隊';
          const detail = stage >= 3
            ? `${scale}の作戦活動の兆候を捉えました（目標は候補の幅があり、時期は数ターン以内の見込みです）。`
            : stage >= 2 ? `${scale}の集結・出撃の兆候があります（方面は絞り切れていません）。`
              : '通信量の増加から、艦隊活動の活発化が推定されます。';
          out.push(`【暗号解読・${STAGE_LABELS[stage]}】${name}の${detail}`);
          // 解読情報への反応は漏洩の疑いを招く（カバー行動で鈍る）
          if (stage >= 2) {
            intel.defense[target].alert = clamp(intel.defense[target].alert
              + 2.5 * (intel.cover[playerSide] ? 0.5 : 1) * (LEAK_SKEPTICISM[target] ?? 1), 0, 100);
          }
        } else if (aux >= 40) {
          // 補助・商船系統の実益（日本担当の対米でも到達可能）
          intel.warnedTurn[target] = turn;
          out.push(`【暗号解読・補助系統】${name}の輸送船団・航空活動の兆候を捉えました（航路と時刻は帯の推定です）。`);
        }
      });
    }

    // 監視網整備の完了とAI整備（開戦後に整備された資産。1935年初期配置ではない）
    ALL().forEach((side) => {
      const w = intel.watchNet[side];
      if (w.buildingUntilTurn && w.buildingUntilTurn <= turn) {
        w.buildingUntilTurn = 0;
        w.level = Math.min(WATCH_NET_MAX[side] ?? 2, w.level + 1);
        watchNetRegistry[side] = w.level;
        if (side === playerSide) out.push(`【監視網】${side === 'JP' ? '特設監視艇の哨戒線' : ['AU', 'UK'].includes(side) ? 'コーストウォッチャー連絡網' : side === 'US' ? '沿岸監視・警報連絡網（豪NZ網の受益）' : '沿岸監視網'}がLv${w.level}になりました。監視哨の通報が速くなります。`);
      }
      if (side !== playerSide && !w.buildingUntilTurn
        && (intel.agencies[side]?.level || 0) >= 1
        && (state.bases || []).some((b) => b.owner === side)) {
        const warNow = ALL().some((t) => t !== side && !allied(side, t) && atWar(state, side, t));
        const target = warNow && year >= 1943.5 ? 3 : warNow && year >= 1942 ? 2 : warNow ? 1 : w.level;
        const pool = skilledPool(state, side);
        if (w.level < Math.min(target, WATCH_NET_MAX[side] ?? 2)
          && pool && (pool.skilled || 0) > 120 * (w.level + 1) * 4) buildWatchNetwork(state, side);
      }
    });
    processWatchAssetsTurn(state, out, playerSide);
    processPowInterrogation(state, out, playerSide);
    processCaptureCrib(state, out, playerSide);
    processDeceptions(state, out, playerSide);
    processMissions(state, out, playerSide);
    return out;
  }
  // ===== 諜報戦第2段階「諜報任務」（2026-12-28） =====
  // 構築と運用の二段化: 地域（相手×海域）に継続資産（網）が無いと、まず
  // 長い構築フェーズを占有し、成功すると資産として残る。資産がある地域では
  // 短い照会・運用で回す。成果は既存intel帯への範囲限定記録・分野ヒント・
  // 局地効果に限定し、真値は記録・表示しない。成功見込みは定性帯だけ出す
  // （正確な確率は敵防諜・守備の隠れた値を漏らすため）。
  const MISSION_TYPES = {
    dockyard: { label: '工廠偵察', build: [40, 76], run: [6, 10], difficulty: 0.65, detect: 0.5,
      note: '写真偵察・鹵獲文書・分析寄せ。本土では所在と規模の推定上限まで' },
    garrison: { label: '守備・在泊偵察', build: [32, 64], run: [4, 8], difficulty: 0.9, detect: 0.45,
      note: '現地網からの継続報告。守備・在泊・駐機の推定帯を更新' },
    tech: { label: '技術偵察', build: [30, 50], run: [8, 14], difficulty: 0.6, detect: 0.55,
      note: '鹵獲兵器・捕虜・文書の分析（後方実施・網構築不要）。研究分野のヒントと自軍研究への参考' },
    supply: { label: '輸送路偵察', build: [28, 52], run: [4, 7], difficulty: 0.85, detect: 0.4,
      note: '船団・港湾の観測。補給帯と在泊の推定を更新' },
    sabotage: { label: '破壊工作', build: [36, 68], run: [5, 9], difficulty: 0.5, detect: 1.0,
      note: '局地・一時的な妨害。発覚率が最も高く、報復と防諜強化を招く（交戦中のみ）' },
    deception: { label: '欺瞞（戦術級）', build: [16, 28], run: [5, 9], difficulty: 0.75, detect: 0.6,
      note: '偽の集結・無線で敵の守備推定を一時的に膨らませる（後方実施・網構築不要、交戦中のみ）' },
    deceptionStrategic: { label: '欺瞞（戦略級）', build: [40, 70], run: [18, 30], difficulty: 0.55, detect: 0.85,
      note: '二重スパイ育成と架空編制で敵の脅威推定を方面ごと動かす（機関Lv3以上・交戦中・陽動部隊必須。発覚時は逆効果）' }
  };
  const MISSION_KEYS = Object.keys(MISSION_TYPES);
  // 構築免除: 技術偵察（鹵獲・文書・捕虜の分析）と戦術級欺瞞（無線欺瞞）は
  // 後方実施のため、現地網が無くても構築フェーズを飛ばす。
  // 戦略級欺瞞は二重スパイ育成が本質のため免除しない。
  const BUILD_EXEMPT = new Set(['tech', 'deception']);
  // 現地協力者基盤（陣営×海域）。史実の骨格: 日本は大陸・南方で厚く米本土・
  // 豪州でほぼ不成立、連合国は日本本土でほぼ不成立、豪州はソロモン・珊瑚海で厚い。
  const COOP_TABLE = {
    JP: { zone_china_inland: 0.65, zone_manchuria: 0.9, zone_yellow_sea: 0.8, zone_east_china_sea: 0.7,
      zone_south_china_sea: 0.75, zone_gulf_of_thailand: 0.8, zone_malacca: 0.65, zone_java_sea: 0.6,
      zone_philippines: 0.28, zone_indian_ocean: 0.45, zone_solomons: 0.35, zone_coral_sea: 0.3,
      zone_tasman: 0.08, zone_us_west_coast: 0.05, zone_central_pacific: 0.3, zone_marianas: 0.3,
      zone_carolines: 0.35, zone_marshalls: 0.35, zone_aleutians: 0.1, zone_kurils: 0.4,
      zone_sea_of_japan: 0.18, zone_timor_sea: 0.4, zone_south_pacific: 0.2, zone_home_islands: 0.9 },
    US: { zone_philippines: 0.8, zone_china_inland: 0.55, zone_south_china_sea: 0.5, zone_home_islands: 0.05,
      zone_solomons: 0.55, zone_coral_sea: 0.6, zone_tasman: 0.7, zone_malacca: 0.45, zone_java_sea: 0.4,
      zone_indian_ocean: 0.45, zone_marianas: 0.3, zone_carolines: 0.3, zone_marshalls: 0.3,
      zone_central_pacific: 0.4, zone_aleutians: 0.35, zone_east_china_sea: 0.45, zone_yellow_sea: 0.3,
      zone_manchuria: 0.2, zone_gulf_of_thailand: 0.4, zone_timor_sea: 0.45, zone_south_pacific: 0.6,
      zone_kurils: 0.1, zone_sea_of_japan: 0.08 },
    UK: { zone_malacca: 0.6, zone_indian_ocean: 0.85, zone_gulf_of_thailand: 0.6, zone_south_china_sea: 0.55,
      zone_java_sea: 0.5, zone_china_inland: 0.5, zone_home_islands: 0.05, zone_tasman: 0.7,
      zone_coral_sea: 0.55, zone_solomons: 0.5, zone_philippines: 0.45, zone_timor_sea: 0.5,
      zone_south_pacific: 0.6, zone_us_west_coast: 0.3 },
    AU: { zone_solomons: 0.85, zone_coral_sea: 0.85, zone_tasman: 0.8, zone_timor_sea: 0.6,
      zone_java_sea: 0.45, zone_south_pacific: 0.7, zone_philippines: 0.35, zone_home_islands: 0.04,
      zone_malacca: 0.4, zone_indian_ocean: 0.35 },
    CN: { zone_china_inland: 0.9, zone_manchuria: 0.55, zone_yellow_sea: 0.7, zone_east_china_sea: 0.7,
      zone_south_china_sea: 0.6, zone_home_islands: 0.04, zone_gulf_of_thailand: 0.45 },
    CCP: { zone_china_inland: 0.95, zone_manchuria: 0.5, zone_yellow_sea: 0.65, zone_east_china_sea: 0.6,
      zone_home_islands: 0.04 },
    SU: { zone_manchuria: 0.6, zone_china_inland: 0.55, zone_kurils: 0.3, zone_home_islands: 0.04,
      zone_sea_of_japan: 0.15, zone_yellow_sea: 0.35 },
    NL: { zone_java_sea: 0.55, zone_timor_sea: 0.6, zone_malacca: 0.55, zone_south_china_sea: 0.4,
      zone_home_islands: 0.04, zone_coral_sea: 0.35 },
    FR: { zone_gulf_of_thailand: 0.8, zone_south_china_sea: 0.55, zone_indian_ocean: 0.35,
      zone_home_islands: 0.04 },
    TH: { zone_gulf_of_thailand: 0.85, zone_malacca: 0.6, zone_south_china_sea: 0.5, zone_indian_ocean: 0.45 },
    MAN: { zone_manchuria: 0.85, zone_china_inland: 0.5, zone_yellow_sea: 0.5, zone_home_islands: 0.1 },
    DE: { zone_indian_ocean: 0.3, zone_malacca: 0.25, zone_home_islands: 0.05, zone_us_west_coast: 0.1,
      zone_south_pacific: 0.15 },
    IT: { zone_indian_ocean: 0.3, zone_malacca: 0.2, zone_home_islands: 0.05, zone_us_west_coast: 0.08 }
  };
  // 協力基盤の相手別上書き（陣営×相手×海域）。未定義は COOP_TABLE の
  // 陣営×海域値のまま（バランス不変）。史実で差が大きい組み合わせだけ疎に置く:
  // 国共間の相互不信、共産党根拠地への日本・米国の届きにくさ、ソ連の対中/対共差。
  const COOP_TARGET_OVERRIDES = {
    'JP>CCP': { zone_china_inland: 0.45, zone_yellow_sea: 0.5, zone_east_china_sea: 0.5, zone_manchuria: 0.6 },
    'CN>CCP': { zone_china_inland: 0.3, zone_yellow_sea: 0.35, zone_east_china_sea: 0.35, zone_manchuria: 0.25 },
    'CCP>CN': { zone_china_inland: 0.5, zone_yellow_sea: 0.5, zone_east_china_sea: 0.5, zone_manchuria: 0.35 },
    'US>CCP': { zone_china_inland: 0.35, zone_yellow_sea: 0.2, zone_east_china_sea: 0.3 },
    'SU>CN': { zone_manchuria: 0.4, zone_china_inland: 0.4, zone_yellow_sea: 0.25 },
    'SU>CCP': { zone_manchuria: 0.5, zone_china_inland: 0.5, zone_yellow_sea: 0.35 },
    'UK>CCP': { zone_china_inland: 0.3 },
    'JP>CN': { zone_manchuria: 0.85 }
  };
  const coopBaseOf = (side, target, zoneId) =>
    COOP_TARGET_OVERRIDES[`${side}>${target}`]?.[zoneId] ?? COOP_TABLE[side]?.[zoneId] ?? 0.3;
  // 報復による協力低下は陣営×相手×海域で持つ（同海域でも相手が違えば効かない）
  function addCoopPenalty(intel, side, target, zoneId, amount) {
    if (!intel.cooperation[side]) intel.cooperation[side] = {};
    const k = networkKey(target, zoneId);
    intel.cooperation[side][k] = clamp((intel.cooperation[side][k] || 0) + amount, 0, 60);
  }
  // 初期継続資産（史実の骨格網）。強度0〜100、20以上で運用フェーズへ入れる。
  const INITIAL_NETWORKS = {
    JP: [['CN', 'zone_china_inland', 55], ['CN', 'zone_yellow_sea', 45], ['CN', 'zone_east_china_sea', 40],
      ['UK', 'zone_malacca', 20], ['UK', 'zone_indian_ocean', 15], ['NL', 'zone_java_sea', 15],
      ['US', 'zone_philippines', 15], ['US', 'zone_central_pacific', 20],
      ['SU', 'zone_manchuria', 20], ['SU', 'zone_kurils', 15]],
    US: [['JP', 'zone_philippines', 35], ['JP', 'zone_home_islands', 5], ['JP', 'zone_solomons', 30],
      ['CN', 'zone_china_inland', 30]],
    UK: [['JP', 'zone_malacca', 20], ['JP', 'zone_indian_ocean', 35], ['JP', 'zone_home_islands', 5],
      ['DE', 'zone_indian_ocean', 25]],
    AU: [['JP', 'zone_solomons', 35], ['JP', 'zone_coral_sea', 30], ['JP', 'zone_timor_sea', 30]],
    CN: [['JP', 'zone_china_inland', 50], ['JP', 'zone_yellow_sea', 35]],
    CCP: [['JP', 'zone_china_inland', 35]],
    NL: [['JP', 'zone_java_sea', 35]],
    SU: [['JP', 'zone_manchuria', 30]],
    FR: [['JP', 'zone_gulf_of_thailand', 25]],
    TH: [['UK', 'zone_malacca', 25]],
    MAN: [['SU', 'zone_manchuria', 15]],
    DE: [['UK', 'zone_indian_ocean', 25], ['US', 'zone_us_west_coast', 8]],
    IT: [['UK', 'zone_indian_ocean', 20]]
  };
  const LANG_WALL = {
    'JP>US': 0.15, 'JP>AU': 0.2, 'JP>UK': 0.25, 'JP>SU': 0.3, 'JP>NL': 0.35, 'JP>CN': 0.55,
    'JP>CCP': 0.5, 'JP>TH': 0.5, 'JP>FR': 0.35, 'US>JP': 0.2, 'UK>JP': 0.2, 'AU>JP': 0.2,
    'CN>JP': 0.5, 'CCP>JP': 0.45, 'SU>JP': 0.3, 'NL>JP': 0.3, 'US>CN': 0.55, 'UK>CN': 0.55,
    'DE>UK': 0.5, 'DE>US': 0.45, 'IT>UK': 0.45
  };
  const ASIA_SIDES = ['JP', 'CN', 'CCP', 'MAN', 'TH'];
  const networkKey = (target, zoneId) => `${target}|${zoneId}`;
  const zoneLabelOf = (zoneId) => (global.SolomonStrategicWorld?.STRATEGIC_SEA_ZONES || [])
    .find((z) => z.id === zoneId)?.name || zoneId;
  const rng = () => (global.SolomonRng?.randomOrFallback ? global.SolomonRng.randomOrFallback() : 0.5);
  function normalizeMissions(intel, state) {
    const turn = state.currentTurn || 1;
    if (!intel.networks || typeof intel.networks !== 'object' || Array.isArray(intel.networks)) {
      intel.networks = {};
      ALL().forEach((side) => {
        intel.networks[side] = {};
        (INITIAL_NETWORKS[side] || []).forEach(([target, zoneId, strength]) => {
          intel.networks[side][networkKey(target, zoneId)] = { target, zoneId, strength, lastUsedTurn: turn };
        });
      });
    }
    const KNOWN_ZONES = new Set((global.SolomonStrategicWorld?.STRATEGIC_SEA_ZONES || []).map((z) => z.id));
    ALL().forEach((side) => {
      if (!intel.networks[side] || typeof intel.networks[side] !== 'object') intel.networks[side] = {};
      Object.entries(intel.networks[side]).forEach(([k, n]) => {
        if (!n || typeof n !== 'object' || !ALL().includes(n.target) || n.target === side
          || typeof n.zoneId !== 'string' || (KNOWN_ZONES.size && !KNOWN_ZONES.has(n.zoneId))
          || k !== networkKey(n.target, n.zoneId)) {
          delete intel.networks[side][k]; return;
        }
        n.strength = clamp(Number(n.strength), 0, 100);
        n.lastShockTurn = Number.isFinite(n.lastShockTurn)
          ? Math.max(-999, Math.min(Math.floor(n.lastShockTurn), turn)) : -999;
        n.lastUsedTurn = Number.isFinite(n.lastUsedTurn)
          ? Math.min(Math.floor(n.lastUsedTurn), turn) : 0;
        if (n.strength <= 0) delete intel.networks[side][k];
      });
    });
    Object.keys(intel.networks).forEach((k) => { if (!ALL().includes(k)) delete intel.networks[k]; });
    intel.missionSeq = Number.isFinite(intel.missionSeq) ? Math.max(0, Math.floor(intel.missionSeq)) : 0;
    if (!Array.isArray(intel.missions)) intel.missions = [];
    const baseIds = new Set((state.bases || []).map((b) => b.id));
    intel.missions = intel.missions.filter((m) => m && typeof m === 'object'
      && ALL().includes(m.side) && MISSION_KEYS.includes(m.type)
      && ALL().includes(m.target) && m.target !== m.side
      && typeof m.baseId === 'string' && (!baseIds.size || baseIds.has(m.baseId))
      && typeof m.zoneId === 'string' && (!KNOWN_ZONES.size || KNOWN_ZONES.has(m.zoneId))
      && ['build', 'run', 'cooldown'].includes(m.phase));
    // 重複（同一陣営×種別×拠点）を落とす。陣営別上限は改竄対策の絶対上限
    // のみにし、機関Lv低下で枠を超過した進行中任務は完了まで残す
    // （wikiの明記と一致させる。監査2026-12-29）
    {
      const seenMission = new Set(); const perSide = {};
      intel.missions = intel.missions.filter((m) => {
        const key = `${m.side}|${m.type}|${m.baseId}`;
        if (m.phase !== 'cooldown' && seenMission.has(key)) return false;
        seenMission.add(key);
        perSide[m.side] = (perSide[m.side] || 0) + 1;
        return perSide[m.side] <= 8;
      }).slice(0, 64);
    }
    const seenIds = new Set();
    intel.missions.forEach((m) => {
      m.id = Number.isFinite(m.id) ? Math.floor(m.id) : 0;
      if (m.id <= 0 || seenIds.has(m.id)) m.id = ++intel.missionSeq;
      seenIds.add(m.id);
      if (m.id > intel.missionSeq) intel.missionSeq = m.id;
      m.insertion = ['現地網経由', '潜水艦上陸', '偽装小舟＋カヤック', '落下傘投入', '飛行艇投入'].includes(m.insertion) ? m.insertion : null;
      m.alliedSphere = Array.isArray(m.alliedSphere)
        ? [...new Set(m.alliedSphere.filter((x) => ALL().includes(x) && x !== m.side && x !== m.target))].slice(0, 6)
        : [];
      delete m.sabotageGreat;
      m.startedTurn = Number.isFinite(m.startedTurn) ? Math.max(1, Math.min(Math.floor(m.startedTurn), turn)) : turn;
      m.resolveTurn = Number.isFinite(m.resolveTurn)
        ? Math.max(m.startedTurn, Math.min(Math.floor(m.resolveTurn), turn + 200)) : turn + 10;
    });
    if (!intel.counter || typeof intel.counter !== 'object' || Array.isArray(intel.counter)) intel.counter = {};
    ALL().forEach((side) => {
      if (!intel.counter[side] || typeof intel.counter[side] !== 'object') intel.counter[side] = {};
      Object.entries(intel.counter[side]).forEach(([zoneId, c]) => {
        if (!c || typeof c !== 'object') { delete intel.counter[side][zoneId]; return; }
        c.level = clamp(Number(c.level), 0, 100);
        c.untilTurn = Number.isFinite(c.untilTurn)
          ? Math.max(0, Math.min(Math.floor(c.untilTurn), turn + 120)) : 0;
        if (c.level <= 0 || (KNOWN_ZONES.size && !KNOWN_ZONES.has(zoneId))) delete intel.counter[side][zoneId];
      });
    });
    Object.keys(intel.counter).forEach((k) => { if (!ALL().includes(k)) delete intel.counter[k]; });
    if (!intel.cooperation || typeof intel.cooperation !== 'object' || Array.isArray(intel.cooperation)) {
      intel.cooperation = {};
    }
    // 旧形式移行で使う拠点→海域の対応。セーブ読込直後は静的キー zoneId が
    // まだ復元されていないため、欠けていれば静的拠点表から引く
    // （監査2026-12-29: 実読込経路で旧形式の低下が全て消えていた）。
    let staticZoneByBaseId = null;
    const zoneOfBase = (b) => {
      if (b.zoneId) return b.zoneId;
      if (!staticZoneByBaseId) {
        staticZoneByBaseId = new Map((global.SolomonStrategicWorld?.createStrategicBases?.() || [])
          .map((x) => [x.id, x.zoneId]));
      }
      return staticZoneByBaseId.get(b.id);
    };
    ALL().forEach((side) => {
      if (!intel.cooperation[side] || typeof intel.cooperation[side] !== 'object'
        || Array.isArray(intel.cooperation[side])) intel.cooperation[side] = {};
      // 旧形式（海域だけのキー）は、その海域に現在拠点を持つ所有者
      // （自軍除く）全員へ同値を展開して移行する（現在の成功見込みを保ち、
      // 将来の所有者交代先へは引き継がない）。冪等で、既存の相手別キーとは
      // キー順序によらず最大値を取る（二段処理）。
      const entries = Object.entries({ ...intel.cooperation[side] });
      intel.cooperation[side] = {};
      entries.forEach(([key, v]) => {
        if (!key.includes('|')) return;
        const parts = key.split('|');
        const pen = clamp(Number(v), 0, 60);
        if (parts.length !== 2 || !ALL().includes(parts[0]) || parts[0] === side
          || (KNOWN_ZONES.size && !KNOWN_ZONES.has(parts[1])) || pen <= 0) return;
        intel.cooperation[side][key] = Math.max(intel.cooperation[side][key] || 0, pen);
      });
      entries.forEach(([key, v]) => {
        if (key.includes('|')) return;
        const pen = clamp(Number(v), 0, 60);
        if (pen <= 0 || (KNOWN_ZONES.size && !KNOWN_ZONES.has(key))) return;
        const owners = [...new Set((state.bases || [])
          .filter((b) => zoneOfBase(b) === key && ALL().includes(b.owner) && b.owner !== side)
          .map((b) => b.owner))];
        owners.forEach((target) => {
          const k = networkKey(target, key);
          intel.cooperation[side][k] = Math.max(intel.cooperation[side][k] || 0, pen);
        });
      });
      if (Object.keys(intel.cooperation[side]).length > 200) {
        intel.cooperation[side] = Object.fromEntries(
          Object.entries(intel.cooperation[side]).sort((a, b) => b[1] - a[1]).slice(0, 200));
      }
    });
    Object.keys(intel.cooperation).forEach((k) => { if (!ALL().includes(k)) delete intel.cooperation[k]; });
    if (!intel.techReports || typeof intel.techReports !== 'object' || Array.isArray(intel.techReports)) {
      intel.techReports = {};
    }
    ALL().forEach((side) => {
      const list = Array.isArray(intel.techReports[side]) ? intel.techReports[side] : [];
      intel.techReports[side] = list.filter((r) => r && typeof r === 'object'
        && ALL().includes(r.target) && typeof r.text === 'string').slice(-6).map((r) => ({
        target: r.target, text: r.text.replace(/[<>&"']/g, '').slice(0, 120),
        turn: Number.isFinite(r.turn) ? Math.min(Math.floor(r.turn), turn) : turn,
        confidence: Math.max(1, Math.min(3, Math.floor(Number(r.confidence)) || 1))
      }));
    });
    Object.keys(intel.techReports).forEach((k) => { if (!ALL().includes(k)) delete intel.techReports[k]; });
    // 技術偵察による研究加速の上限管理（分野クールダウンとノード累計）
    if (!intel.techBoost || typeof intel.techBoost !== 'object' || Array.isArray(intel.techBoost)) intel.techBoost = {};
    ALL().forEach((side) => {
      const tb = intel.techBoost[side];
      if (!tb || typeof tb !== 'object' || Array.isArray(tb)) {
        intel.techBoost[side] = { lastTurnByBranch: {}, byNode: {} }; return;
      }
      if (!tb.lastTurnByBranch || typeof tb.lastTurnByBranch !== 'object'
        || Array.isArray(tb.lastTurnByBranch)) tb.lastTurnByBranch = {};
      Object.entries(tb.lastTurnByBranch).forEach(([branch, v]) => {
        if (!['海軍兵器', '陸軍兵器', '航空兵器', '科学・工業'].includes(branch) || !Number.isFinite(v)) {
          delete tb.lastTurnByBranch[branch];
        } else tb.lastTurnByBranch[branch] = Math.max(0, Math.min(Math.floor(v), turn));
      });
      if (!tb.byNode || typeof tb.byNode !== 'object' || Array.isArray(tb.byNode)) tb.byNode = {};
      // 実在ノードだけ残す（偽キーで上限200件を埋めて実ノードの累計を
      // 落とす改竄を防ぐ）
      const knownNodes = new Set(Object.values(global.SolomonTechTree?.TECH_TREE_DEFS || {})
        .flatMap((list) => (list || []).map((n) => n.key)));
      Object.entries(tb.byNode).forEach(([nodeKey, v]) => {
        const days = clamp(Number(v), 0, 30);
        if ((knownNodes.size && !knownNodes.has(nodeKey)) || days <= 0) delete tb.byNode[nodeKey];
        else tb.byNode[nodeKey] = days;
      });
      if (Object.keys(tb.byNode).length > 200) {
        tb.byNode = Object.fromEntries(Object.entries(tb.byNode).slice(0, 200));
      }
    });
    Object.keys(intel.techBoost).forEach((k) => { if (!ALL().includes(k)) delete intel.techBoost[k]; });
    // 占領ショック用の所有者スナップショット。初期化は「無ければ現在所有者で
    // 作成」のみで、既存値の更新は差分検知時だけ（ここで更新すると差分が消える）。
    if (!intel.baseOwners || typeof intel.baseOwners !== 'object' || Array.isArray(intel.baseOwners)) {
      intel.baseOwners = {};
    }
    (state.bases || []).forEach((b) => {
      if (!(b.id in intel.baseOwners)) intel.baseOwners[b.id] = b.owner;
    });
    Object.entries(intel.baseOwners).forEach(([id, owner]) => {
      if (baseIds.size && !baseIds.has(id)) delete intel.baseOwners[id];
      else if (!ALL().includes(owner) && owner !== 'NEUTRAL') {
        const b = (state.bases || []).find((x) => x.id === id);
        if (b) intel.baseOwners[id] = b.owner; else delete intel.baseOwners[id];
      }
    });
    if (!intel.coverLost || typeof intel.coverLost !== 'object' || Array.isArray(intel.coverLost)) intel.coverLost = {};
    Object.keys(intel.coverLost).forEach((k) => { if (!/^[A-Z]+>[A-Z]+\|zone_[a-z_]+$/.test(k)) delete intel.coverLost[k]; });
  }
  const networkOf = (intel, side, target, zoneId) =>
    intel.networks?.[side]?.[networkKey(target, zoneId)] || null;
  const SU_HOMELAND_IDS = new Set(['vladivostok', 'khabarovsk', 'chita', 'petropavlovsk',
    'ussuriysk', 'blagoveshchensk', 'svobodny', 'ulan_ude', 'irkutsk', 'komsomolsk',
    'nikolaevsk', 'sovetskaya_gavan', 'posyet', 'iman', 'borzya', 'birobidzhan', 'krasnoyarsk',
    'novosibirsk', 'omsk', 'kemerovo', 'magadan', 'yakutsk', 'anadyr',
    'barnaul', 'karaganda', 'alma_ata', 'tashkent']);
  function isHardHomeland(base) {
    if (!base || !['JP', 'US', 'AU', 'SU'].includes(base.owner)) return false;
    if (base.owner === 'SU') return SU_HOMELAND_IDS.has(base.id);
    return Boolean(global.SolomonStrategicWorld?.isHomelandBase?.(base, base.owner));
  }
  // 真珠湾は領事カバーの平時例外（吉川猛夫型）。開戦で網は消滅する
  const isPearlCover = (state, side, base) => side === 'JP' && base
    && (base.id === 'pearl_harbor' || base.id === 'hilo') && !atWar(state, 'JP', 'US');
  function cooperationOf(intel, side, base, target = base?.owner) {
    let coop = coopBaseOf(side, target, base.zoneId);
    if (isHardHomeland(base)) coop = Math.min(coop, 0.12);
    coop -= (intel.cooperation?.[side]?.[networkKey(target, base.zoneId)] || 0) / 200;
    return clamp(coop, 0.02, 0.95);
  }
  function reachFactor(state, side, base) {
    const logi = global.SolomonLogistics;
    const friendlyOwners = new Set(ALL().filter((o) => o === side || allied(o, side)));
    let best = Infinity;
    (state.bases || []).forEach((b) => {
      if (!friendlyOwners.has(b.owner)) return;
      const d = logi?.calcNauticalMiles
        ? logi.calcNauticalMiles(b.lat, b.lon, base.lat, base.lon) : 9999;
      if (d < best) best = d;
    });
    // 投入・補給到達圏は閾値的に効く（距離の線形減衰にしない）
    return best <= 700 ? 1 : best <= 1200 ? 0.9 : best <= 2000 ? 0.72 : best <= 3200 ? 0.5 : 0.28;
  }
  function missionOdds(state, side, type, base, intelArg) {
    const intel = intelArg || ensureIntelligence(state);
    const def = MISSION_TYPES[type];
    if (!intel || !def || !base) return null;
    const target = base.owner;
    const ag = intel.agencies[side];
    const net = networkOf(intel, side, target, base.zoneId);
    const strength = net?.strength || 0;
    const coop = isPearlCover(state, side, base) ? 0.3 : cooperationOf(intel, side, base);
    const lang = LANG_WALL[`${side}>${target}`]
      ?? (ASIA_SIDES.includes(side) === ASIA_SIDES.includes(target) ? 0.55 : 0.3);
    const reach = reachFactor(state, side, base);
    const war = atWar(state, side, target);
    // 開戦で領事・商社カバーが消える。占領地周縁は協力基盤で補う
    // 欺瞞（無線・偽集結）は開戦後が本番で、協力基盤への依存も小さい
    const cover = type.startsWith('deception') ? (war ? 1 : 0.6)
      : war ? (coop >= 0.5 || strength >= 55 ? 0.85 : 0.55) : 1;
    const coopFactor = type.startsWith('deception') ? 0.7 + coop * 0.4 : 0.45 + coop * 0.75;
    // 工廠・技術は写真・鹵獲物の分析が主で、到達圏の効きは緩い
    const reachEff = (type === 'dockyard' || type === 'tech') ? Math.sqrt(reach) : reach;
    const radio = strength >= 40 || ag.level >= 3 ? 1 : 0.82;
    // 同盟国圏: 対象は敵拠点だが同海域に同盟国の拠点がある形（SACO型）。
    // 許可ボーナスと発覚摩擦の両方に使う。判定は所有者ベースで揃える。
    const alliedSphere = [...new Set((state.bases || [])
      .filter((b) => b.zoneId === base.zoneId && b.owner !== side && b.owner !== target
        && ALL().includes(b.owner) && allied(b.owner, side))
      .map((b) => b.owner))];
    const permission = alliedSphere.length ? 1.1 : 1;
    const localCounter = intel.counter?.[target]?.[base.zoneId]?.level || 0;
    const alert = intel.defense[target]?.alert || 0;
    // 守備規模は真の施設Lvでなく推定ビューの規模帯から読む（真値漏れ防止）
    const estView = global.SolomonLogistics?.estimateBaseForObserver?.(base, side, state.currentTurn || 1);
    const guardScale = Math.min(5, (estView?.portLv || 0) + (estView?.airbaseLv || 0)) / 5;
    const counterMul = 1 + alert / 250 + localCounter / 120
      + (intel.agencies[target]?.level || 0) * 0.04 + guardScale * 0.05;
    const deceptionMul = type.startsWith('deception')
      ? (side === 'UK' ? ((state.eraYear || 1935) >= 1942 ? 1.2 : 1)
        : side === 'SU' ? 1.15 : side === 'JP' ? 0.7 : 1) : 1;
    let p = 0.8 * def.difficulty * coopFactor * (0.65 + lang * 0.7) * reachEff * cover * radio
      * permission * deceptionMul * [0.3, 0.75, 0.9, 1, 1.12, 1.25][ag.level]
      * (strength >= 20 ? 0.8 + strength / 200 : 0.7) / counterMul;
    // 技術偵察の後方分析は鹵獲物・捕虜・文書が前提。平時・非交戦で
    // 分析組織（ATIS/TAIU型、1942年以降本格化）も無い時期は材料が乏しい
    if (type === 'tech' && !war && (state.eraYear || 1935) < 1942) p *= 0.5;
    // 本土はほぼ不可能枠。繰り返し試行でも継続網が成立しない水準に抑える。
    // 工廠・技術は写真・鹵獲分析として推定上限まで（1943年以前は到達手段が乏しい）
    if (isPearlCover(state, side, base)) {
      p = Math.min(p, type === 'garrison' || type === 'supply' ? 0.32 : 0.1);
    } else if (isHardHomeland(base)) {
      const era = state.eraYear || 1935;
      // 戦略級欺瞞は本土へ潜入するのではなく敵司令部の判断を歪めるため上限は別枠
      p = Math.min(p, type === 'deceptionStrategic' ? 0.4
        : type === 'dockyard' || type === 'tech' ? (era >= 1943 ? 0.18 : 0.05)
        : type === 'supply' ? 0.04 : type === 'sabotage' ? 0.02 : 0.03);
    }
    p = clamp(p, 0.02, 0.92);
    let detectP = clamp(0.03 + def.detect * 0.06 + (1 - coop) * 0.05
      + localCounter / 400 + alert / 500 - ag.level * 0.006, 0.015, 0.35);
    // 投入手段は1か所で決める。港湾有無は真値でなく推定帯で判定し、
    // 未偵察拠点の手段名から港湾の有無が確定しないようにする。
    let insertionKey = null;
    if (type === 'sabotage') {
      const est = global.SolomonLogistics?.estimateBaseForObserver?.(base, side, state.currentTurn || 1);
      const knownPort = est && est.detailLevel >= 1 ? (est.portLv || 0) > 0 : null;
      const eraF = (state.eraYear || 1935) + ((state.eraMonth || 1) - 1) / 12;
      insertionKey = strength >= 30 || coop >= 0.55 ? 'local'
        : eraF >= 1944.9 && ag.level >= 3 && reach >= 0.55 ? 'para'
        : knownPort === false ? (reach >= 0.55 ? 'flyingboat' : 'local')
        : reach >= 0.55 ? 'sub' : 'boat';
      // 偽装小舟は長距離航行が実態（ジェイウィック）。到達圏が悪いほど
      // 小舟になる逆転は避け、潜水艦が割けるか（到達圏）で分ける。
      const insMul = { local: 1.05, sub: 0.9, boat: 0.85, para: 0.8, flyingboat: 0.85 };
      const insDetect = { local: 0.9, sub: 1.0, boat: 1.1, para: 1.15, flyingboat: 1.2 };
      p = clamp(p * insMul[insertionKey], 0.02, 0.92);
      detectP = clamp(detectP * insDetect[insertionKey], 0.015, 0.4);
    }
    const band = p >= 0.6 ? '高' : p >= 0.4 ? '中' : p >= 0.18 ? '低' : '極低';
    const notes = [];
    const buildExempt = BUILD_EXEMPT.has(type);
    notes.push(buildExempt ? '後方実施のため網構築不要（分析・無線欺瞞）'
      : type === 'deceptionStrategic' && strength < 55
        ? '二重スパイ網の増強から（戦略級は厚い網が前提）'
        : strength >= 20 ? `継続資産あり（${zoneLabelOf(base.zoneId)}）` : strength > 0 ? '骨格資産のみ（まず網の再建）' : '継続資産なし（まず網構築）');
    if (type === 'tech' && !war && (state.eraYear || 1935) < 1942) {
      notes.push('平時は鹵獲物・捕虜の分析材料が乏しい');
    }
    if (alliedSphere.length) notes.push('同盟国圏で実施（発覚時は同盟摩擦）');
    notes.push(coop >= 0.6 ? '現地協力基盤は厚い' : coop >= 0.35 ? '現地協力基盤は中程度' : '現地協力基盤は薄い');
    if (isHardHomeland(base)) notes.push('相手本土のためほぼ不成立枠');
    if (reach <= 0.38) notes.push('投入・補給到達圏の外側');
    if (localCounter >= 25) notes.push('相手の警戒が強い様子');
    if (!war) notes.push('平時（領事・商社カバーあり、発覚時は外交問題）');
    // 破壊工作の投入手段は距離・協力基盤・年代から自動決定する
    // （手段が射程・発覚率・期間を決める。操作は増やさない）
    const insertion = insertionKey
      ? { local: '現地網経由', sub: '潜水艦上陸', boat: '偽装小舟＋カヤック',
        para: '落下傘投入', flyingboat: '飛行艇投入' }[insertionKey] : null;
    if (insertion) notes.push(`投入手段: ${insertion}`);
    return { p, detectP, band, notes, strength, coop, war, homeland: isHardHomeland(base), insertion, insertionKey, alliedSphere, buildExempt };
  }
  const missionSlotsUsed = (intel, side) =>
    intel.missions.filter((m) => m.side === side).length;
  // 陽動部隊: 対象近傍の自軍・同盟の洋上艦隊（架空編制だけでは信じてもらえない）
  function feintFleetNear(state, side, base) {
    const dist = global.SolomonLogistics?.calcNauticalMiles;
    if (!dist) return false;
    return (state.fleets || []).some((f) => (f.owner === side || allied(f.owner, side))
      && atSeaFleet(f)
      && (f.ships || []).filter((sh) => !sh.sunk).length >= 2
      && Number.isFinite(f.lat) && Number.isFinite(base.lat)
      && dist(f.lat, f.lon, base.lat, base.lon) <= 1200);
  }
  function startMission(state, side, type, baseId) {
    const intel = ensureIntelligence(state);
    if (!intel || !ALL().includes(side) || !MISSION_TYPES[type]) {
      return { ok: false, reason: '任務の指定が不正です。' };
    }
    const base = (state.bases || []).find((b) => b.id === baseId);
    if (!base) return { ok: false, reason: '対象拠点が確認できません。' };
    if (base.owner === side || allied(base.owner, side)
      || base.accessOwner === side || allied(base.accessOwner, side)) {
      return { ok: false, reason: '自軍・同盟の拠点は諜報任務の対象にできません。' };
    }
    if (!ALL().includes(base.owner)) {
      return { ok: false, reason: '中立の小拠点は諜報任務の対象外です。' };
    }
    const ag = intel.agencies[side];
    if (ag.level < 1) return { ok: false, reason: '諜報機関が未編成です（機関Lv1以上が必要）。' };
    if (missionSlotsUsed(intel, side) >= AGENCY_SLOTS[ag.level]) {
      return { ok: false, reason: `任務枠が埋まっています（${AGENCY_SLOTS[ag.level]}枠）。機関を拡大するか完了を待ってください。` };
    }
    if (intel.missions.some((m) => m.side === side && m.type === type && m.baseId === baseId
      && m.phase !== 'cooldown')) {
      return { ok: false, reason: '同じ任務が同じ拠点で既に進行中です。' };
    }
    const odds = missionOdds(state, side, type, base, intel);
    if ((type === 'sabotage' || type.startsWith('deception')) && !odds.war) {
      return { ok: false, reason: `${MISSION_TYPES[type].label}は交戦中の相手にだけ実行できます。` };
    }
    if (type.startsWith('deception') && !deceptionTargets(state, side, base).length) {
      return { ok: false, reason: '欺瞞の効果先（同海域・900nm内の自軍拠点）がありません。' };
    }
    if (type === 'deceptionStrategic') {
      if (ag.level < 3) return { ok: false, reason: '戦略級欺瞞には機関Lv3以上が必要です（二重スパイ育成と架空編制の維持）。' };
      if (!feintFleetNear(state, side, base)) {
        return { ok: false, reason: '戦略級欺瞞には陽動部隊が必要です（対象から1200nm以内の自軍・同盟の洋上艦隊）。' };
      }
      if (intel.deceptions.some((d) => d.side === side && d.target === base.owner
        && d.zoneId === base.zoneId && d.untilTurn >= (state.currentTurn || 1))) {
        return { ok: false, reason: '同じ方面で戦略級欺瞞が既に効いています。' };
      }
    }
    if (!BUILD_EXEMPT.has(type)
      && (type === 'deceptionStrategic' ? odds.strength < 55 : odds.strength < 20)
      && intel.missions.some((m) => m.side === side
        && m.target === base.owner && m.zoneId === base.zoneId && m.phase === 'build')) {
      return { ok: false, reason: '同じ地域で網構築が既に進行中です。' };
    }
    const building = !BUILD_EXEMPT.has(type)
      && (type === 'deceptionStrategic' ? odds.strength < 55 : odds.strength < 20);
    const cost = building ? 15 : 5;
    const pool = skilledPool(state, side);
    if (!pool || (pool.skilled || 0) < cost) {
      return { ok: false, reason: `工作員の編成に熟練工${cost}名が必要です。` };
    }
    pool.skilled -= cost;
    const def = MISSION_TYPES[type];
    const span = building ? def.build : def.run;
    let dur = Math.round(span[0] + rng() * (span[1] - span[0]));
    if (building && type !== 'deceptionStrategic' && odds.strength > 0 && !odds.homeland) dur = Math.max(6, Math.round(dur / 2)); // 弱い資産の再建は速い（本土・戦略級では適用しない）
    dur = Math.round(dur * (1.25 - odds.coop * 0.5));
    const turn = state.currentTurn || 1;
    const mission = { id: ++intel.missionSeq, side, type, target: base.owner, baseId,
      zoneId: base.zoneId, phase: building ? 'build' : 'run',
      startedTurn: turn, resolveTurn: turn + Math.max(2, dur),
      insertion: odds.insertion || null, alliedSphere: odds.alliedSphere || [] };
    intel.missions.push(mission);
    return { ok: true, mission, building, buildExempt: BUILD_EXEMPT.has(type), band: odds.band, notes: odds.notes };
  }
  function cancelMission(state, side, missionId) {
    const intel = ensureIntelligence(state);
    if (!intel) return { ok: false, reason: '任務が確認できません。' };
    const idx = intel.missions.findIndex((m) => m.side === side && m.id === missionId
      && m.phase !== 'cooldown');
    if (idx < 0) return { ok: false, reason: '中止できる任務がありません。' };
    intel.missions.splice(idx, 1);
    return { ok: true };
  }
  const DEFENDER_BAND_MIDS = [0, 150, 550, 1200, 2400, 4800, 9200, 16000, 26000, 40000];
  function shiftBandUp(mid) {
    const idx = DEFENDER_BAND_MIDS.findIndex((v) => v >= (mid || 0));
    return DEFENDER_BAND_MIDS[Math.min(DEFENDER_BAND_MIDS.length - 1, (idx < 0 ? 0 : idx) + 1)];
  }
  // 成果を既存intel帯へ範囲限定で記録する。任務種別外の項目は前回値を保持し、
  // 鮮度も項目別ターンでだけ進める（水増し防止）。
  function recordMissionIntel(state, mission, base, confidence, falseReport) {
    const logi = global.SolomonLogistics;
    if (!logi?.recordBaseIntelSnapshot) return;
    const side = mission.side, turn = state.currentTurn || 1;
    logi.ensureBaseIntel?.(base);
    const prev = { ...(base.intel?.[side] || {}) };
    const detail = confidence >= 2 ? 2 : 1;
    const source = { dockyard: '諜報（写真・鹵獲分析）', garrison: '諜報網の継続報告',
      supply: '諜報網の港湾観測' }[mission.type] || '諜報網の報告';
    const enemySide = (o) => o === base.owner || allied(o, base.owner)
      || (base.accessOwner && (o === base.accessOwner || allied(o, base.accessOwner)));
    const berthed = (state.fleets || []).filter((f) => f.dockedBaseId === base.id && enemySide(f.owner))
      .reduce((a, f) => a + (f.ships || []).filter((sh) => !sh.sunk).length, 0);
    const jobs = (state.buildQueue || []).filter((q) => q?.baseId === base.id && enemySide(q.owner)
      && !['requisition', 'facility', 'survey', 'baseExpansion'].includes(q.kind)).length;
    let supplyRate;
    if (mission.type === 'supply' && atWar(state, side, base.owner)) {
      const rate = global.SolomonHistorical?.seaSupplyArrival?.(state, base.owner)?.byBase?.[base.id]?.rate;
      if (Number.isFinite(rate)) supplyRate = rate;
    }
    logi.recordBaseIntelSnapshot(base, side, {
      turn, detailLevel: detail, eraYear: state.eraYear || 1935, spotterName: source,
      reconDoctrine: state.factions?.[side]?.reconDoctrine || null,
      cryptoLevel: estimateCryptoLevel(state, side, base.owner) ?? undefined,
      berthedShipCount: berthed, dockyardJobCount: jobs, supplyRate
    });
    const snap = base.intel[side];
    const keep = {
      dockyard: ['dockyardKnown', 'dockyardCheckedTurn', 'dockyardSource',
        'dockyardActivityLv', 'dockyardActivityTurn', 'estIndustryLv', 'estIndustryTurn'],
      garrison: ['estDefenderMen', 'estCoastalDefense', 'estDefenderTurn',
        'estBerthedShips', 'estBerthedTurn', 'estAirCount', 'estAirTurn'],
      supply: ['estSupplyBand', 'estSupplyTurn', 'estBerthedShips', 'estBerthedTurn']
    }[mission.type] || [];
    // 範囲外項目は前回値へ戻す。前回記録が無い項目も新規記録を残さない
    const emptySnap = { estPortLv: null, estAirbaseLv: null, estDefenderMen: null,
      estCoastalDefense: null, estIndustryLv: null, estBerthedShips: null,
      estSupplyBand: null, estAirCount: null, dockyardKnown: null,
      dockyardActivityLv: null, runwayDamageKnown: null, estGroundBattle: null };
    Object.keys(snap).forEach((k) => {
      if (!keep.includes(k)) snap[k] = k in prev ? prev[k] : (k in emptySnap ? emptySnap[k] : snap[k]);
    });
    snap.everInspected = true;
    snap.lastTurn = turn; // 項目別鮮度で水増しを防ぐため全体の確認ターンは進める
    snap.spotterName = source;
    snap.detailLevel = Math.max(prev.detailLevel || 0, detail);
    snap.lastDetailLevel = detail;
    snap.estSource = source;
    snap.estConfidence = falseReport ? 1 : confidence;
    snap.estSourceTurn = turn;
    if (mission.type === 'dockyard') {
      // 工廠所在は任務の主目的。ただし非公知の有無には誤認が乗る
      const pub = global.SolomonLogistics?.PUBLIC_DOCKYARD_IDS?.has?.(base.id);
      snap.dockyardKnown = pub ? Boolean(base.isDockyard)
        : (rng() < (confidence >= 3 ? 0.05 : confidence >= 2 ? 0.12 : 0.22)
          ? !base.isDockyard : Boolean(base.isDockyard));
      snap.dockyardCheckedTurn = turn;
      snap.dockyardSource = source;
      if (isHardHomeland(base)) {
        // 本土は推定上限: 稼働区分までは開かない
        snap.dockyardActivityLv = prev.dockyardActivityLv ?? null;
        snap.dockyardActivityTurn = prev.dockyardActivityTurn || 0;
      }
    }
    if (falseReport) {
      // 逆用: 信頼度の低い偽帯が混入する（偵察で裏を取れば上書きされる）。
      // 偽帯は任務の範囲内項目だけに適用する
      if (keep.includes('estDefenderMen') && Number.isFinite(snap.estDefenderMen)) {
        snap.estDefenderMen = shiftBandUp(snap.estDefenderMen);
      }
      if (keep.includes('estIndustryLv') && Number.isFinite(snap.estIndustryLv)) {
        snap.estIndustryLv = Math.min(20, snap.estIndustryLv + 4.5);
      }
      if (keep.includes('dockyardActivityLv') && Number.isInteger(snap.dockyardActivityLv)) {
        snap.dockyardActivityLv = Math.min(3, snap.dockyardActivityLv + 1);
      }
      snap.detailLevel = Math.min(snap.detailLevel || 1, 1);
      snap.lastDetailLevel = 1;
    }
  }
  const TECH_BRANCH_LABELS = { naval: '海軍兵器', army: '陸軍兵器', air: '航空兵器',
    science: '科学・工業', weapon_naval: '海軍兵器', weapon_army: '陸軍兵器', weapon_air: '航空兵器' };
  function techReportFor(state, mission, confidence) {
    const target = mission.target;
    const fs = state.factions?.[target];
    const defs = global.SolomonTechTree?.TECH_TREE_DEFS || {};
    const baseSide = defs[target] ? target
      : (global.SolomonConstants?.SPEC_AXIS_FACTIONS?.includes(target) ? 'JP' : 'US');
    const byKey = new Map((defs[baseSide] || []).map((n) => [n.key, n]));
    const active = (fs?.activeResearchKeys || []).map((k) => byKey.get(k)).filter(Boolean);
    let text;
    let misidentified = false;
    if (!active.length) {
      text = `${FACTION_LABELS[target] || target}に目立った新兵器開発の兆候は捉えられませんでした。`;
    } else {
      let branch = TECH_BRANCH_LABELS[active[Math.floor(rng() * active.length)].tab] || '兵器';
      // 信頼度が低いと分野を取り違えることがある（名称は出さない）
      if (rng() < (confidence <= 1 ? 0.35 : confidence === 2 ? 0.12 : 0.04)) {
        const others = ['海軍兵器', '陸軍兵器', '航空兵器', '科学・工業'].filter((x) => x !== branch);
        branch = others[Math.floor(rng() * others.length)];
        misidentified = true;
      }
      text = `${FACTION_LABELS[target] || target}は${branch}分野の開発に力を入れている兆候があります（具体的な兵器名は不明）。`;
    }
    const intel = state.intelligence;
    // 研究加速: 鹵獲・文書・捕虜の分析が自軍の同分野研究の参考になる。
    // 報告分野（取り違え後）基準で加算し、進捗の跳ね方から真の分野を漏らさない。
    // 上限は1回分（信頼度別・必要日数の10%）／同一ノード累計（15%・30日）／
    // 進捗90%まで／同一陣営×分野30ターンに1回。原爆ノードは封印方針で対象外。
    if (active.length) {
      const branchLabel = text.match(/は(.+?)分野の開発/)?.[1];
      const tabKeys = { '海軍兵器': ['naval', 'weapon_naval'], '陸軍兵器': ['army', 'weapon_army'],
        '航空兵器': ['air', 'weapon_air'], '科学・工業': ['science'] }[branchLabel];
      const own = state.factions?.[mission.side];
      const ownBaseSide = defs[mission.side] ? mission.side
        : (global.SolomonConstants?.SPEC_AXIS_FACTIONS?.includes(mission.side) ? 'JP' : 'US');
      const ownByKey = new Map((defs[ownBaseSide] || []).map((n) => [n.key, n]));
      const tb = intel.techBoost?.[mission.side];
      const turn = state.currentTurn || 1;
      if (tabKeys && own && tb && turn - (tb.lastTurnByBranch[branchLabel] || -999) >= 30) {
        // 分野を取り違えた報告の解析価値は内部で半減する（報告文は汎用の
        // ままで真の分野は漏らさない）。候補は年代・前提・排他を通常研究と
        // 同じ条件で確認し、加算可能な候補の中から残日数最大を選ぶ
        // （先頭が上限到達でも次候補へ回る。監査2026-12-29）。
        const eraYear = state.eraYear || 1935;
        const gainOf = (node) => Math.min(([0, 6, 10, 15][confidence] || 6)
          * (misidentified ? 0.5 : 1),
          node.requiredDays * 0.10,
          Math.max(0, Math.min(node.requiredDays * 0.15, 30) - (tb.byNode[node.key] || 0)),
          Math.max(0, node.requiredDays * 0.9 - (own.techProgress?.[node.key] || 0)));
        const candidates = (own.activeResearchKeys || []).map((k) => ownByKey.get(k))
          .filter((n) => n && tabKeys.includes(n.tab) && !n.effect?.nukeUnlocked
            && !(own.unlockedTechs || []).includes(n.key)
            && eraYear >= (n.minYear || 0)
            && (n.prereq || []).every((pk) => (own.unlockedTechs || []).includes(pk))
            && !(n.mutuallyExclusive || []).some((xk) => (own.unlockedTechs || []).includes(xk))
            && gainOf(n) >= 1)
          .sort((a, b) => ((b.requiredDays - (own.techProgress?.[b.key] || 0))
            - (a.requiredDays - (own.techProgress?.[a.key] || 0))));
        const node = candidates[0];
        if (node) {
          const cur = own.techProgress?.[node.key] || 0;
          const gain = gainOf(node);
          if (gain >= 1) {
            const rounded = Math.round(gain * 10) / 10;
            own.techProgress = own.techProgress || {};
            own.techProgress[node.key] = Math.round((cur + rounded) * 10) / 10;
            tb.byNode[node.key] = Math.round(((tb.byNode[node.key] || 0) + rounded) * 10) / 10;
            tb.lastTurnByBranch[branchLabel] = turn;
            text += `解析は自軍の${branchLabel}研究の参考になりました（約${Math.round(rounded)}日分）。`;
          }
        }
      }
    }
    intel.techReports[mission.side] = [...(intel.techReports[mission.side] || []),
      { target, text, turn: state.currentTurn || 1, confidence }].slice(-6);
    return text;
  }
  function applySabotage(state, base, mission) {
    const ind = base.industry || {};
    base.industryDamage = base.industryDamage || {};
    const net = networkOf(state.intelligence, mission.side, mission.target, mission.zoneId);
    const coop = cooperationOf(state.intelligence, mission.side, base, mission.target);
    // 産業施設の停止は厚い網と協力基盤がある場合のみ。それ以外は港湾・補給妨害
    const keys = (net?.strength >= 55 && coop >= 0.5)
      ? Object.keys(ind).filter((k) => (ind[k] || 0) > (base.industryDamage[k] || 0))
        .sort((a, b) => (ind[b] || 0) - (ind[a] || 0)) : [];
    if (keys.length) {
      const k = keys[0];
      base.industryDamage[k] = Math.min(ind[k], (base.industryDamage[k] || 0) + 1);
      return '産業施設の一部が妨害で止まった模様です（局地・一時的）。';
    }
    if (base.airType === 'airfield' && (base.airbaseLv || 0) > 0 && (base.runwayDamage || 0) < 80) {
      base.runwayDamage = Math.min(80, (base.runwayDamage || 0) + 15);
      return '飛行場施設への妨害が報告されました（局地・一時的）。';
    }
    let hit = false;
    ['ammo', 'heavyOil', 'diesel'].forEach((k) => {
      if (Number.isFinite(base[k]) && base[k] > 0) {
        base[k] = Math.max(0, base[k] - Math.min(base[k] * 0.1, 400)); hit = true;
      }
    });
    return hit ? '補給物資への妨害が報告されました（局地・一時的）。'
      : '妨害の対象が乏しく、目立った効果はなかった模様です。';
  }
  function deceptionTargets(state, side, base) {
    const logiDist = global.SolomonLogistics?.calcNauticalMiles;
    return (state.bases || []).filter((b) => b.owner === side
      && (b.zoneId === base.zoneId
        || (logiDist && logiDist(b.lat, b.lon, base.lat, base.lon) <= 900)))
      .sort((a, b) => ((b.portLv || 0) + (b.airbaseLv || 0)) - ((a.portLv || 0) + (a.airbaseLv || 0)))
      .slice(0, 6);
  }
  const deceptionPrior = (b) => {
    const scaleMidD = (lv) => (lv || 0) <= 0 ? 0 : lv <= 2 ? 1.5 : lv <= 4 ? 3.5 : 5;
    return 250 + scaleMidD(b.portLv) * 450 + scaleMidD(b.airbaseLv) * 350;
  };
  function applyDeception(state, mission, base, level = 1) {
    const logi = global.SolomonLogistics;
    const turn = state.currentTurn || 1;
    const targets = deceptionTargets(state, mission.side, base);
    const priors = {};
    targets.forEach((b) => {
      const snap0 = b.intel?.[mission.target];
      priors[b.id] = { men: Number.isFinite(snap0?.estDefenderMen) ? snap0.estDefenderMen : null,
        air: Number.isFinite(snap0?.estAirCount) ? snap0.estAirCount : null };
      logi?.ensureBaseIntel?.(b);
      const snap = b.intel?.[mission.target];
      if (!snap) return;
      // 新鮮な詳細偵察記録は上書きしない。繰り返しでも事前推定+level帯が上限
      if ((snap.lastDetailLevel || 0) >= 2 && turn - (snap.estDefenderTurn || 0) <= 5
        && snap.estSource !== '各地からの報告') return;
      const prior = deceptionPrior(b);
      let capBand = prior;
      for (let i = 0; i < level; i++) capBand = shiftBandUp(capBand);
      const current = Number.isFinite(snap.estDefenderMen) ? snap.estDefenderMen : prior;
      let raised = current;
      for (let i = 0; i < level; i++) raised = shiftBandUp(raised);
      snap.estDefenderMen = Math.min(raised, Math.max(capBand, current));
      if (level >= 2 && Number.isFinite(snap.estAirCount)) {
        // 駐機膨張も事前推定比で上限を付け、再適用で積み上がらせない
        const airPrior = priors[b.id]?.air ?? snap.estAirCount;
        snap.estAirCount = Math.min(120, Math.round(airPrior * 1.5) + 6,
          Math.max(snap.estAirCount, Math.round(airPrior * 1.5) + 6));
        snap.estAirTurn = turn;
      }
      snap.estDefenderTurn = turn;
      snap.everInspected = true;
      snap.spotterName = '各地からの報告';
      snap.estSource = '各地からの報告';
      snap.estConfidence = 1;
      snap.estSourceTurn = turn;
      snap.lastTurn = turn;
    });
    return { baseIds: targets.map((b) => b.id), priors };
  }
  function restoreDeception(state, d) {
    (d.baseIds || []).forEach((id) => {
      const b = (state.bases || []).find((x) => x.id === id);
      const snap = b?.intel?.[d.target];
      if (!snap || snap.estSource !== '各地からの報告') return;
      const prior = d.priors?.[id];
      snap.estDefenderMen = prior && Number.isFinite(prior.men) ? prior.men : deceptionPrior(b);
      if (prior && Number.isFinite(prior.air)) snap.estAirCount = prior.air;
      snap.estConfidence = Math.min(snap.estConfidence || 1, 1);
    });
  }
  // 戦略級欺瞞の維持: 効果期間は鮮度を保って敵に信じ続けさせる。
  // 敵が詳細偵察で裏を取れば破れる（真値は書き換えない）。
  function processDeceptions(state, logs, playerSide) {
    const intel = state.intelligence;
    const turn = state.currentTurn || 1;
    intel.deceptions = intel.deceptions.filter((d) => {
      // 講和・同盟化・効果先喪失では期限を待たず畳み、膨張分を戻す
      const targets = (d.baseIds?.length
        ? d.baseIds.map((id) => (state.bases || []).find((b) => b.id === id)).filter(Boolean)
        : (state.bases || []).filter((b) => b.owner === d.side && b.zoneId === d.zoneId));
      const ownTargets = targets.filter((b) => b.owner === d.side);
      if (turn > d.untilTurn || !ownTargets.length
        || allied(d.side, d.target) || !atWar(state, d.side, d.target)) {
        restoreDeception(state, d);
        return false;
      }
      let broken = false;
      ownTargets.forEach((b) => {
        const snap = b.intel?.[d.target];
        if (!snap) return;
        // 詳細偵察の新しさは鮮度維持で上書きされない記録で判定する
        const detailTurn = snap.detailReconTurn || 0;
        if ((snap.lastDetailLevel || 0) >= 2 && detailTurn > 0
          && turn - detailTurn <= 3 && snap.estSource !== '各地からの報告') {
          broken = true; return;
        }
        if (snap.estSource === '各地からの報告') {
          snap.estDefenderTurn = turn;
          snap.estAirTurn = turn;
          snap.estSourceTurn = turn;
          snap.lastTurn = turn;
        }
      });
      if (broken) {
        restoreDeception(state, d);
        const cur = intel.counter[d.target][d.zoneId] || { level: 0, untilTurn: 0 };
        intel.counter[d.target][d.zoneId] = {
          level: clamp(cur.level + 20, 0, 100), untilTurn: turn + 60 };
        if (d.side === playerSide) {
          logs.push(`【欺瞞】${zoneLabelOf(d.zoneId)}方面の架空編制は敵の偵察で見破られた模様です。`);
        } else if (d.target === playerSide) {
          logs.push(`【防諜】${zoneLabelOf(d.zoneId)}方面の敵の架空編制を見破りました。`);
        }
        return false;
      }
      return true;
    });
  }
  // 捕獲／クリブ。交戦中のみ低頻度。通知は解読した側だけ。

  // 捕虜尋問（自動要素）。組織化は1942年後半〜1943年（ATIS 1942年9月発足、
  // JICPOA 1943年9月）。それ以前は捕まえても読める人が乏しい。
  // 日本側は少数精鋭型で中位止まり。成果は推定帯の断片のみ。
  function powOrgFactor(side, year) {
    // ATIS 1942年9月発足（当初26名）→JICPOA 1943年9月改編。段差は緩やかに。
    // 英SEATICは1944年。日本は戦術尋問は徹底していたが文書の体系処理で伸びず、
    // 捕虜源の枯れる後期に緩やかに下がる。
    if (side === 'US' || side === 'AU') return year >= 1945 ? 1.6 : year >= 1944 ? 1.2 : year >= 1943.4 ? 0.8 : year >= 1942.7 ? 0.5 : 0.3;
    if (side === 'UK') return year >= 1944 ? 1.1 : year >= 1943 ? 0.8 : year >= 1942 ? 0.6 : 0.4;
    if (side === 'JP') return year >= 1944 ? 0.45 : year >= 1942 ? 0.65 : year >= 1941.9 ? 0.5 : 0.3;
    if (side === 'SU') return year >= 1943 ? 0.8 : year >= 1941.5 ? 0.55 : 0.3;
    if (side === 'CN' || side === 'CCP') return year >= 1942 ? 0.7 : 0.45;
    return year >= 1942 ? 0.5 : 0.35;
  }
  function processPowInterrogation(state, logs, playerSide) {
    const intel = state.intelligence;
    const turn = state.currentTurn || 1;
    const year = (state.eraYear || 1935) + ((state.eraMonth || 1) - 1) / 12;
    ALL().forEach((side) => {
      const ag = intel.agencies[side];
      if (!ag || ag.level < 1) return;
      if (turn - (intel.powLastTurn[side] ?? -999) < 5) return;
      const enemies = ALL().filter((t) => t !== side && !allied(side, t) && atWar(state, side, t));
      if (!enemies.length) return;
      // 試行した時点で間隔を進める（成功するまで毎ターン引き直さない）
      intel.powLastTurn[side] = turn;
      const org = powOrgFactor(side, year);
      const intensity = Math.max(...enemies.map((t) => trafficFactor(state, t)));
      const chance = Math.min(0.35, ag.level * 0.035 * org * intensity);
      if (rng() >= chance) return;
      // 対象は自軍・同盟が関与する地上戦の拠点か、既に偵察記録のある敵拠点
      // （第三者同士の戦闘から捕虜は得られない。真の守備では選ばない）
      const involved = (b) => {
        const gb = b.groundBattle;
        if (!gb?.active) return false;
        const parts = [gb.attacker, gb.defender, ...(gb.participants || [])].filter(Boolean);
        return parts.some((p) => p === side || allied(p, side));
      };
      const cands = (state.bases || []).filter((b) => enemies.includes(b.owner)
        && (involved(b) || b.intel?.[side]?.everInspected));
      if (!cands.length) return;
      const base = cands[Math.floor(rng() * cands.length)];
      const confidence = ag.level >= 4 && org >= 1 ? 2 : 1;
      recordMissionIntel(state, { side, type: 'garrison', target: base.owner, zoneId: base.zoneId },
        base, confidence, false);
      const snap = base.intel?.[side];
      if (snap) { snap.estSource = '捕虜尋問の断片'; snap.estConfidence = confidence; }
      const text = `${base.name}方面の捕虜・鹵獲文書から、守備と在泊の推定帯を更新しました（断片情報のため信頼度は${confidence >= 2 ? '中' : '低'}）。`;
      intel.powReports[side] = [...(intel.powReports[side] || []),
        { target: base.owner, text, turn, confidence }].slice(-6);
      if (side === playerSide) logs.push(`【捕虜尋問】${text}`);
    });
  }
  function processCaptureCrib(state, logs, playerSide) {
    const intel = state.intelligence;
    const turn = state.currentTurn || 1;
    const year = (state.eraYear || 1935) + ((state.eraMonth || 1) - 1) / 12;
    // 期限付き捕獲の失効（鍵表・乱数表は期限を過ぎれば半減）
    Object.entries(intel.capturedUntil).forEach(([k, until]) => {
      if (turn <= until) return;
      const [pair, stream] = k.split('|');
      const [observer, target] = pair.split('>');
      const e = intel.crypto[observer]?.[target]?.[stream];
      // 期限切れは跳躍分を差し引いて捕獲前水準へ戻す（恒久底上げにしない）
      if (e) e.b = Math.max(0, e.b - 40);
      delete intel.capturedUntil[k];
    });
    ALL().forEach((observer) => {
      if ((intel.agencies[observer]?.level || 0) < 2) return;
      ALL().forEach((target) => {
        if (target === observer || allied(observer, target)
          || !atWar(state, observer, target)) return;
        const pairKey = `${observer}>${target}`;
        // 鹵獲は対象陣営単位で稀少に（同盟各国が別々に鹵獲しない）
        if (Object.entries(intel.captureCooldown).some(([k, v]) =>
          k.split('>')[1] === target && v > turn)) return;
        const emitting = (state.fleets || []).filter((f) => f.owner === target
          && atSeaFleet(f) && f.radioSilence === false).length;
        if (emitting < 2) return;
        const opsLevel = cryptoLevel(state, observer, target, 'ops');
        // クリブは解読が中途で通信量が多いときに起きやすい（淡水電報型の山場）。
        // 米→日は1942年3〜6月・解読度20〜50の窓だけ好条件（淡水電報の一点）
        let p = 0.0004 + emitting * 0.00008;
        if (opsLevel >= 15 && opsLevel <= 65) p += 0.0004;
        if (observer === 'US' && target === 'JP' && year >= 1942 + 2 / 12
          && year < 1942 + 6 / 12 && opsLevel >= 20 && opsLevel <= 50) p += 0.0015;
        if (rng() >= p) return;
        intel.captureCooldown[pairKey] = turn + 120;
        const stream = rng() < 0.7 ? 'ops' : 'aux';
        const e = intel.crypto[observer][target][stream];
        const system = cipherSystemOf(target, stream);
        const name = FACTION_LABELS[target] || target;
        const roll = rng();
        let msg = null;
        if (system === 'codebook') {
          if (roll < 0.15) {
            e.a = clamp(e.a + 18, 0, 100);
            msg = `${name}のコードブックの一部を鹵獲しました。語彙の復元が大きく進みます（乱数表までは手に入っていません）。`;
          } else if (roll < 0.5) {
            e.b = clamp(e.b + 40, 0, 100);
            intel.capturedUntil[`${pairKey}|${stream}`] = turn + 16;
            msg = `${name}の乱数表を鹵獲しました。次の交換までは読みやすくなります。`;
          } else {
            e.a = clamp(e.a + 3, 0, 100); e.b = clamp(e.b + 6, 0, 100);
            msg = `${name}の定型文（クリブ）から解読の糸口を掴みました。`;
          }
        } else if (roll < 0.35) {
          e.b = clamp(e.b + 38, 0, 100);
          intel.capturedUntil[`${pairKey}|${stream}`] = turn + 12;
          msg = `${name}の鍵表・設定資料の一部を鹵獲しました。期限付きで日鍵攻略が進みます。`;
        } else if (roll < 0.5) {
          e.a = clamp(e.a + 3, 0, 100);
          msg = `${name}の暗号機を鹵獲しましたが、鍵表が無ければ直ちには読めません。方式の理解だけが進みます。`;
        } else {
          e.a = clamp(e.a + 3, 0, 100); e.b = clamp(e.b + 6, 0, 100);
          msg = `${name}の定型文（クリブ）から解読の糸口を掴みました。`;
        }
        // 上限超過は剥離・日鍵側から落とす（復元知識は残る）
        const cap = cryptoCap(observer, target, stream, year);
        if (effOf(e) > cap && e.a > 0) e.b = Math.min(e.b, cap * 100 / e.a);
        if (observer === playerSide && msg) logs.push(`【暗号解読・鹵獲】${msg}`);
      });
    });
  }
  function punishMission(state, mission, base, detected, logs, playerSide) {
    const intel = state.intelligence;
    const side = mission.side, target = mission.target, turn = state.currentTurn || 1;
    const pool = skilledPool(state, side);
    const net = networkOf(intel, side, target, mission.zoneId);
    const baseName = base?.name || mission.baseId;
    const label = MISSION_TYPES[mission.type].label;
    if (detected) {
      // 厚い網は中枢を失っても骨格が残る場合がある（壊滅は薄い網で起きやすい）
      if (net && net.strength >= 55) net.strength -= 45;
      else if (net) delete intel.networks[side][networkKey(target, mission.zoneId)];
      addCoopPenalty(intel, side, target, mission.zoneId, 25);
      // 同盟国圏での摘発は同盟摩擦を招く（SACO型）: 協力の追加低下、
      // 同盟国との関係悪化、共有率の一時低下、枠再編の長期化。
      // 開始後に同盟でなくなった相手には適用しない（監査2026-12-29）。
      const frictionAllies = (mission.alliedSphere || [])
        .filter((a) => a !== side && a !== target && ALL().includes(a) && allied(a, side));
      if (frictionAllies.length) {
        addCoopPenalty(intel, side, target, mission.zoneId, 15);
        frictionAllies.forEach((ally) => {
          const pairObj = global.SolomonHistorical?.pair?.(state, side, ally);
          if (pairObj && Number.isFinite(pairObj.relation)) {
            pairObj.relation = clamp(pairObj.relation - 8, -100, 100);
          }
          intel.shareFriction[[side, ally].sort().join('-')] = turn + 20;
        });
      }
      const cur = intel.counter[target][mission.zoneId] || { level: 0, untilTurn: 0 };
      intel.counter[target][mission.zoneId] = {
        level: clamp(cur.level + 35, 0, 100), untilTurn: turn + 90 };
      intel.defense[target].alert = clamp((intel.defense[target].alert || 0) + 12, 0, 100);
      if (pool) pool.skilled = Math.max(0, (pool.skilled || 0) - (atWar(state, side, target) ? 30 : 5));
      // 外交緊張は開戦前・中立相手のときだけ（戦時・占領地では主罰にならない）
      let dipNote = '';
      if (!atWar(state, side, target)) {
        const pairObj = global.SolomonHistorical?.pair?.(state, side, target);
        if (pairObj && Number.isFinite(pairObj.relation)) {
          pairObj.relation = clamp(pairObj.relation - 12, -100, 100);
          dipNote = '外交関係が悪化しました。';
        }
      }
      mission.phase = 'cooldown'; mission.resolveTurn = turn + (frictionAllies.length ? 24 : 12);
      if (mission.type === 'deceptionStrategic') {
        // 逆効果: 膨らませた推定は戻り、敵が自軍拠点の守備推定帯を得る
        intel.deceptions.filter((d) => d.side === side
          && d.target === target && d.zoneId === mission.zoneId)
          .forEach((d) => restoreDeception(state, d));
        intel.deceptions = intel.deceptions.filter((d) => !(d.side === side
          && d.target === target && d.zoneId === mission.zoneId));
        // 露見するのは欺瞞の存在と真の編制の一部まで（最大3拠点・信頼度1）
        deceptionTargets(state, side, base).slice(0, 3).forEach((b) => {
          recordMissionIntel(state, { side: target, type: 'garrison' }, b, 1, false);
        });
      }
      if (side === playerSide) {
        logs.push(`【諜報任務・発覚】${baseName}方面の${label}が発覚し、網は${net && net.strength > 0 ? '大きな打撃を受けました' : '壊滅しました'}。現地の協力は冷え込み、相手の防諜が強化されています。${mission.type === 'deceptionStrategic' ? '架空編制は逆用され、自軍の守備推定を敵に与えました。' : ''}${frictionAllies.length ? '同盟国圏での摘発のため、同盟内の摩擦と情報共有の鈍りが生じています。' : ''}${dipNote}`);
      } else if (target === playerSide) {
        logs.push(`【防諜】${FACTION_LABELS[side] || side}の工作網を${baseName}方面で摘発しました。局地の警戒を強めています。`);
      } else if (frictionAllies.includes(playerSide)) {
        logs.push(`【同盟摩擦】同盟国の${FACTION_LABELS[side] || side}の工作が${baseName}方面で摘発され、同盟内の摩擦と情報共有の鈍りが生じています。`);
      }
      return 'detected';
    }
    if (rng() < 0.25) {
      if (net) {
        net.strength = Math.max(0, net.strength - 18);
        if (net.strength <= 0) delete intel.networks[side][networkKey(target, mission.zoneId)];
      }
      if (pool) pool.skilled = Math.max(0, (pool.skilled || 0) - 15);
      mission.phase = 'cooldown'; mission.resolveTurn = turn + 6;
      if (side === playerSide) {
        logs.push(`【諜報任務】${baseName}方面の${label}は成果なく、工作員の一部を失いました（枠は再編中）。`);
      }
      return 'assetLoss';
    }
    if (side === playerSide) {
      logs.push(`【諜報任務】${baseName}方面の${label}は目立った成果なく終わりました。`);
    }
    return 'noResult';
  }
  function resolveMission(state, mission, logs, playerSide) {
    const intel = state.intelligence;
    const turn = state.currentTurn || 1;
    const base = (state.bases || []).find((b) => b.id === mission.baseId);
    const remove = () => {
      const idx = intel.missions.indexOf(mission);
      if (idx >= 0) intel.missions.splice(idx, 1);
    };
    if (!base || base.owner !== mission.target || base.owner === mission.side
      || allied(base.owner, mission.side) || !ALL().includes(base.owner)
      || base.accessOwner === mission.side || allied(base.accessOwner, mission.side)) {
      // 占領・同盟化・使用権化で対象が変わったら静かに畳む（網は弱まる）
      const net = networkOf(intel, mission.side, mission.target, mission.zoneId);
      if (net) net.strength = Math.max(0, net.strength - 15);
      remove();
      return;
    }
    if ((mission.type === 'sabotage' || mission.type.startsWith('deception'))
      && !atWar(state, mission.side, base.owner)) {
      remove(); // 講和・停戦で工作は構築中でも畳む
      return;
    }
    const odds = missionOdds(state, mission.side, mission.type, base, intel);
    const label = MISSION_TYPES[mission.type].label;
    if (mission.phase === 'build') {
      if (rng() < odds.p) {
        let strength = Math.round(28 + odds.coop * 20);
        if (isPearlCover(state, mission.side, base)) strength = Math.min(strength, 25);
        else if (isHardHomeland(base)) strength = Math.min(strength, 12); // 本土は骨格止まり
        const existing = networkOf(intel, mission.side, mission.target, mission.zoneId);
        strength = Math.max(existing?.strength || 0, strength); // 並行構築で格下げしない
        intel.networks[mission.side][networkKey(mission.target, mission.zoneId)] = {
          target: mission.target, zoneId: mission.zoneId, strength, lastUsedTurn: turn,
          // 再建で占領ショックの再適用間隔をリセットしない
          lastShockTurn: existing?.lastShockTurn ?? -999 };
        const def = MISSION_TYPES[mission.type];
        mission.phase = 'run';
        mission.resolveTurn = turn + Math.max(2,
          Math.round(def.run[0] + rng() * (def.run[1] - def.run[0])));
        if (mission.side === playerSide) {
          logs.push(`【諜報任務】${zoneLabelOf(mission.zoneId)}に継続資産（網）を築きました。${label}の運用に入ります。`);
        }
      } else if (punishMission(state, mission, base, rng() < odds.detectP, logs, playerSide) === 'noResult') {
        remove();
      }
      return;
    }
    // 運用フェーズ
    const net = networkOf(intel, mission.side, mission.target, mission.zoneId);
    if (net) net.lastUsedTurn = turn;
    if (rng() >= odds.p) {
      if (punishMission(state, mission, base, rng() < odds.detectP, logs, playerSide) === 'noResult') {
        remove();
      }
      return;
    }
    const confidence = odds.strength >= 55 && odds.coop >= 0.5 ? 3
      : odds.strength >= 30 || odds.coop >= 0.5 ? 2 : 1;
    // 逆用は低頻度。防諜が厚いほど混入しやすい
    const localCounter = intel.counter?.[mission.target]?.[mission.zoneId]?.level || 0;
    const falseReport = ['dockyard', 'garrison', 'supply'].includes(mission.type)
      && rng() < 0.02 + localCounter / 1000;
    let detail = '';
    if (mission.type === 'tech') detail = techReportFor(state, mission, confidence);
    else if (mission.type === 'sabotage') {
      // 手段は解決時に再判定し、確率・発覚率・文面を一致させる
      mission.insertion = odds.insertion || mission.insertion;
      // 二極化（ジェイウィック／リマウ）は深部強襲の性格。現地網経由は控えめに
      const deepRaid = ['sub', 'boat'].includes(odds.insertionKey);
      const great = rng() < (deepRaid ? 0.18 : 0.06);
      const first = applySabotage(state, base, mission);
      detail = great ? `大成功。${first} ${applySabotage(state, base, mission)}` : first;
      if (mission.insertion) detail = `${mission.insertion}による工作。${detail}`;
      mission.sabotageGreat = great;
    }
    else if (mission.type === 'deception' || mission.type === 'deceptionStrategic') {
      const strategic = mission.type === 'deceptionStrategic';
      // 解決時に前提を再検証する（陽動部隊・機関Lv・効果先）
      if (strategic && ((intel.agencies[mission.side]?.level || 0) < 3
        || !feintFleetNear(state, mission.side, base))) {
        remove();
        if (mission.side === playerSide) logs.push(`【諜報任務】${base.name}方面の${label}は陽動部隊・機関体制が保てず、効果なく畳みました。`);
        return;
      }
      if (!deceptionTargets(state, mission.side, base).length) {
        remove();
        if (mission.side === playerSide) logs.push(`【諜報任務】${base.name}方面の${label}は効果先が無く、無成果に終わりました。`);
        return;
      }
      if (strategic) {
        // +2帯は厚い網がある場合のみ。通常は+1帯（兵力誇張の上限）
        const level = odds.strength >= 55 ? 2 : 1;
        const applied = applyDeception(state, mission, base, level);
        intel.deceptions = intel.deceptions.filter((d) => !(d.side === mission.side
          && d.target === mission.target && d.zoneId === mission.zoneId));
        intel.deceptions.push({ side: mission.side, target: mission.target,
          zoneId: mission.zoneId, untilTurn: turn + 30, level,
          baseIds: applied.baseIds, priors: applied.priors });
        detail = '二重スパイと架空編制により、敵の脅威推定を方面ごと動かした見込みです（詳細偵察で裏を取られれば破れます）。';
      } else {
        applyDeception(state, mission, base);
        detail = '偽の集結・無線工作により、敵の守備推定を一時的に膨らませた見込みです。';
      }
    } else recordMissionIntel(state, mission, base, confidence, falseReport);
    if (net) net.strength = clamp(net.strength + 4, 0,
      isHardHomeland(base) && !isPearlCover(state, mission.side, base) ? 12 : 100); // 使うほど育つ（本土は骨格上限）
    if (mission.type === 'sabotage') {
      // 成功しても報復・防諜強化が付き、発覚の危険が残る
      const cur = intel.counter[mission.target][mission.zoneId] || { level: 0, untilTurn: 0 };
      intel.counter[mission.target][mission.zoneId] = {
        level: clamp(cur.level + 15, 0, 100), untilTurn: turn + 30 };
      addCoopPenalty(intel, mission.side, mission.target, mission.zoneId,
        mission.sabotageGreat ? 25 : 15);
      // 成功後の報復は現地協力への打撃が中心で、網そのものは壊滅しない
      // （ジェイウィック型。壊滅は失敗・発覚時）
    }
    remove();
    if (mission.side === playerSide) {
      logs.push(`【諜報任務・${label}】${base.name}方面: ${detail || '推定帯を更新しました（出所・信頼度付き）。'}`);
    } else if (mission.type === 'sabotage' && base.owner === playerSide) {
      logs.push(`【妨害】${base.name}で原因不明の施設停止・物資損失が発生しました（妨害工作の疑い）。`);
    }
  }
  // 占領ショック: 拠点の所有者交代で、その海域の諜報網が打撃を受ける。
  // 対象は (a) 旧所有者を対象とする第三者の網（新所有者とその同盟者を除く）と
  // (b) 旧所有者が新所有者を対象とする網（抵抗網）。新所有者自身の網と
  // 新所有者を対象とする第三者の網は打撃を受けない。同盟内の移転では起きない。
  // 打撃は協力基盤で段階化する（監査2026-12-29）: 0.8以上は種子が残るが
  // 報告は途絶するため×0.75、0.4〜0.79は×0.5、0.4未満は公式網壊滅型で×0.25。
  // 網は海域単位のため、同一網への再適用は30ターン空ける。
  function applyOccupationShock(state, base, prevOwner, nextOwner, logs, playerSide) {
    const intel = state.intelligence;
    if (!intel || !base || !prevOwner || !nextOwner || prevOwner === nextOwner) return [];
    const prevNextAllied = global.SolomonHistorical?.isAlliedPair
      ? global.SolomonHistorical.isAlliedPair(prevOwner, nextOwner, state)
      : allied(prevOwner, nextOwner);
    if (prevNextAllied) return [];
    const turn = state.currentTurn || 1;
    const isAllyOfNext = (side) => side === nextOwner
      || (global.SolomonHistorical?.isAlliedPair
        ? global.SolomonHistorical.isAlliedPair(side, nextOwner, state)
        : allied(side, nextOwner));
    const affected = [];
    ALL().forEach((side) => {
      Object.values(intel.networks[side] || {}).forEach((net) => {
        if (net.zoneId !== base.zoneId) return;
        const hit = (net.target === prevOwner && !isAllyOfNext(side))
          || (side === prevOwner && net.target === nextOwner);
        if (!hit) return;
        if (turn - (net.lastShockTurn ?? -999) < 30) return;
        const coopEff = coopBaseOf(side, net.target, net.zoneId)
          - (intel.cooperation?.[side]?.[networkKey(net.target, net.zoneId)] || 0) / 200;
        const factor = coopEff >= 0.8 ? 0.75 : coopEff >= 0.4 ? 0.5 : 0.25;
        net.strength = Math.floor(net.strength * factor * 10) / 10;
        net.lastShockTurn = turn;
        affected.push({ side, target: net.target, zoneId: net.zoneId, strength: net.strength });
        if (net.strength <= 0) delete intel.networks[side][networkKey(net.target, net.zoneId)];
        if (side === playerSide && logs) {
          logs.push(factor >= 0.75
            ? `【諜報任務】${zoneLabelOf(net.zoneId)}の情報網は現地協力に支えられ骨格は残りましたが、報告は一時途絶えています。`
            : `【諜報任務】${base.name}の所有者交代で、${zoneLabelOf(net.zoneId)}の情報網が大きな打撃を受けました。`);
        }
      });
    });
    return affected;
  }
  function processMissions(state, logs, playerSide) {
    const intel = state.intelligence;
    const turn = state.currentTurn || 1;
    // 所有者交代の差分検知（占領・イベント・戦術書戻し・将来の割譲を一括で拾う）。
    // スナップショット更新はここだけ。初期化は正規化側で「無ければ作成」のみ。
    (state.bases || []).forEach((b) => {
      const prev = intel.baseOwners[b.id];
      if (prev && prev !== b.owner) applyOccupationShock(state, b, prev, b.owner, logs, playerSide);
      intel.baseOwners[b.id] = b.owner;
    });
    // 領事カバー型資産は開戦で消滅する（吉川猛夫の抑留、米英の東京骨格）
    [['JP', 'US', 'zone_central_pacific'], ['US', 'JP', 'zone_home_islands'],
      ['UK', 'JP', 'zone_home_islands']].forEach(([side, target, zoneId]) => {
      const key = `${side}>${target}|${zoneId}`;
      if (!intel.coverLost[key] && atWar(state, side, target)) {
        intel.coverLost[key] = true;
        delete intel.networks[side]?.[networkKey(target, zoneId)];
        if (side === playerSide) logs.push('【諜報任務】開戦により領事・商社カバーの情報網は消滅しました。');
      }
    });
    // 対象の所有者・使用権が変わった任務は解決を待たず畳む
    [...intel.missions].forEach((mission) => {
      if (mission.phase === 'cooldown') return;
      const base = (state.bases || []).find((b) => b.id === mission.baseId);
      if (!base || base.owner !== mission.target || allied(base.owner, mission.side)
        || base.accessOwner === mission.side || allied(base.accessOwner, mission.side)) {
        intel.missions.splice(intel.missions.indexOf(mission), 1);
      }
    });
    // 資産の自然減衰（放置で痩せる）と防諜・協力低下の回復
    ALL().forEach((side) => {
      Object.entries(intel.networks[side] || {}).forEach(([k, n]) => {
        // 放置で痩せるが骨格（15）は機関が維持する。全滅は発覚・報復で起きる
        const floor = coopBaseOf(side, n.target, n.zoneId) >= 0.6 ? 15 : 0;
        if (turn - (n.lastUsedTurn || 0) > 90 && n.strength > floor) {
          n.strength = Math.max(floor, n.strength - 0.15);
        }
        if (n.strength <= 0) delete intel.networks[side][k];
      });
      Object.entries(intel.counter[side] || {}).forEach(([zoneId, c]) => {
        if (turn > c.untilTurn) c.level = Math.max(0, c.level - 1);
        if (c.level <= 0) delete intel.counter[side][zoneId];
      });
      Object.keys(intel.cooperation[side] || {}).forEach((zoneId) => {
        intel.cooperation[side][zoneId] = Math.max(0, intel.cooperation[side][zoneId] - 0.08);
        if (intel.cooperation[side][zoneId] <= 0) delete intel.cooperation[side][zoneId];
      });
    });
    [...intel.missions].forEach((mission) => {
      if (mission.phase === 'cooldown') {
        if (turn >= mission.resolveTurn) {
          const idx = intel.missions.indexOf(mission);
          if (idx >= 0) intel.missions.splice(idx, 1);
        }
        return;
      }
      if (turn >= mission.resolveTurn) resolveMission(state, mission, logs, playerSide);
    });
    // AIも同じ枠・資産・罰で任務を回す。対象選択は公知規模と自軍の記録の
    // 鮮度だけを使い、敵の真値は読まない。
    ALL().forEach((side) => {
      if (side === playerSide) return;
      const ag = intel.agencies[side];
      if (ag.level < 1 || missionSlotsUsed(intel, side) >= AGENCY_SLOTS[ag.level]) return;
      if (rng() >= 0.18) return;
      const targets = ag.priority.filter((t) => ALL().includes(t) && !allied(side, t));
      const warTargets = ALL().filter((t) => t !== side && !allied(side, t) && atWar(state, side, t));
      const poolTargets = [...new Set([...warTargets, ...targets])];
      if (!poolTargets.length) return;
      const candidates = (state.bases || []).filter((b) => poolTargets.includes(b.owner))
        .map((b) => {
          const odds = missionOdds(state, side, 'garrison', b, intel);
          const age = b.intel?.[side]?.lastTurn
            ? turn - b.intel[side].lastTurn : 99;
          const estAi = global.SolomonLogistics?.estimateBaseForObserver?.(b, side, turn);
          const scale = (estAi?.portLv || 0) + (estAi?.airbaseLv || 0)
            + (global.SolomonLogistics?.dockyardIntelStatus?.(b, side)?.known ? 3 : 0);
          return { b, odds, score: scale + Math.min(10, age) * 0.4 + odds.coop * 6
            + (odds.strength >= 20 ? 4 : 0) - (odds.homeland ? 8 : 0) };
        })
        // 構築免除の技術偵察・戦術級欺瞞は薄い地域でも後方実施できるため、
        // 候補条件はプレイヤーと揃えて緩める
        .filter((c) => c.odds.strength >= 20 || c.odds.coop >= 0.25)
        .sort((a, b2) => b2.score - a.score);
      if (!candidates.length) return;
      const pick = candidates[Math.floor(rng() * Math.min(5, candidates.length))];
      const war = atWar(state, side, pick.b.owner);
      const cycle = war
        ? ['garrison', 'supply', 'dockyard', 'garrison', 'tech', 'deception', 'supply']
        : ['garrison', 'dockyard', 'tech', 'supply'];
      let type = cycle[(turn + side.charCodeAt(0)) % cycle.length];
      if (war && pick.odds.strength >= 40 && pick.odds.coop >= 0.5 && rng() < 0.08) type = 'sabotage';
      if (war && ag.level >= 3 && pick.odds.strength >= 40 && rng() < 0.05
        && feintFleetNear(state, side, pick.b)) type = 'deceptionStrategic';
      // 効果先の無い欺瞞・研究加速クールダウン中の技術偵察は無駄打ちに
      // なるため守備偵察へ回す（自軍状態だけを見る）
      if (type === 'deception' && !deceptionTargets(state, side, pick.b).length) type = 'garrison';
      if (type === 'tech') {
        const tb = intel.techBoost?.[side];
        const cooling = tb && Object.values(tb.lastTurnByBranch || {})
          .some((t) => turn - t < 30);
        if (cooling) type = 'garrison';
      }
      startMission(state, side, type, pick.b.id);
    });
  }
  function missionSummaryFor(state, side) {
    const intel = ensureIntelligence(state);
    if (!intel || !ALL().includes(side)) return null;
    const turn = state.currentTurn || 1;
    const baseName = (id) => (state.bases || []).find((b) => b.id === id)?.name || id;
    return {
      slots: AGENCY_SLOTS[intel.agencies[side].level],
      used: missionSlotsUsed(intel, side),
      missions: intel.missions.filter((m) => m.side === side).map((m) => ({
        id: m.id, type: m.type, label: MISSION_TYPES[m.type].label, target: m.target,
        baseId: m.baseId, baseName: baseName(m.baseId), zoneLabel: zoneLabelOf(m.zoneId),
        phase: m.phase, phaseLabel: m.phase === 'build' ? '網構築中'
          : m.phase === 'run' ? '運用中' : '再編中',
        remainTurns: Math.max(0, m.resolveTurn - turn)
      })),
      networks: Object.values(intel.networks[side] || {})
        .sort((a, b) => b.strength - a.strength).map((n) => ({
          target: n.target, zoneId: n.zoneId, zoneLabel: zoneLabelOf(n.zoneId),
          strengthBand: n.strength >= 55 ? '厚い' : n.strength >= 30 ? '継続' : '骨格'
        })),
      techReports: [...(intel.techReports[side] || [])].reverse()
    };
  }
  function summaryFor(state, side) {
    if (!ALL().includes(side)) return null;
    const intel = ensureIntelligence(state);
    if (!intel) return null;
    const ag = intel.agencies[side];
    const year = (state.eraYear || 1935) + ((state.eraMonth || 1) - 1) / 12;
    const rows = ALL().filter((t) => t !== side && !allied(side, t)).map((target) => ({
      target,
      system: CIPHER_SYSTEM[target],
      priority: ag.priority.includes(target),
      alertRisk: alertBandOf(intel.defense[target]?.alert || 0),
      streams: STREAMS.map((stream) => {
        const e = intel.crypto[side][target][stream];
        const level = effOf(e);
        const shared = sharedCryptoLevel(state, side, target, stream);
        return { stream, label: STREAM_LABELS[stream], a: e.a, b: e.b, level, shared,
          cap: cryptoCap(side, target, stream, year), stage: STAGE_LABELS[stageOf(shared)] };
      })
    })).sort((x, y) => Math.max(...y.streams.map((s) => s.level)) - Math.max(...x.streams.map((s) => s.level)));
    return { level: ag.level, maxLevel: AGENCY_MAX[side] ?? 5, assigned: ag.assigned, slots: AGENCY_SLOTS[ag.level],
      priority: [...ag.priority],
      defense: { ...intel.defense[side], alert: undefined,
        alertBand: alertBandOf(intel.defense[side]?.alert || 0) },
      cover: intel.cover[side] === true,
      watchNet: { level: intel.watchNet[side]?.level || 0,
        maxLevel: WATCH_NET_MAX[side] ?? 2,
        building: (intel.watchNet[side]?.buildingUntilTurn || 0) > (state.currentTurn || 1) },
      watchView: watchMapViewFor(state, side),
      picket: (side === 'JP' || allied('JP', side)) ? (() => {
        const view = watchMapViewFor(state, side);
        const sectors = view.sectors;
        const upkeep = sectors.reduce((a, x) => {
          const u = picketUpkeep(x.boats);
          return { diesel: a.diesel + u.diesel, food: a.food + u.food,
            skilled: a.skilled + u.skilled };
        }, { diesel: 0, food: 0, skilled: 0 });
        return { enabled: intel.picketState.enabled !== false,
          totalBoats: sectors.reduce((a, x) => a + x.boats, 0),
          totalMax: sectors.reduce((a, x) => a + x.maxBoats, 0),
          upkeep, sectors };
      })() : null,
      powReports: [...(intel.powReports[side] || [])].reverse(),
      dfStations: (state.bases || []).filter((b) => b.owner === side && (b.facilities?.df?.lv || 0) > 0)
        .map((b) => ({ baseId: b.id, name: b.name, lv: b.facilities.df.lv })),
      dfCandidates: (state.bases || []).filter((b) => b.owner === side
        && ((b.portLv || 0) >= 1 || (b.airbaseLv || 0) >= 1) && (b.facilities?.df?.lv || 0) < 3)
        .sort((a, b) => ((b.portLv || 0) + (b.airbaseLv || 0)) - ((a.portLv || 0) + (a.airbaseLv || 0)))
        .map((b) => { const lv = b.facilities?.df?.lv || 0;
          return { baseId: b.id, name: b.name, lv,
            cement: 60 + lv * 40, iron: 40 + lv * 30, skilled: 60 + lv * 40,
            days: 60 + lv * 30,
            building: (state.facilityQueue || []).some((q) => q.kind === 'dfStation' && q.baseId === b.id) }; }),
      deceptions: intel.deceptions.filter((d) => d.side === side).map((d) => ({
        target: d.target, zoneLabel: zoneLabelOf(d.zoneId),
        remainTurns: Math.max(0, d.untilTurn - (state.currentTurn || 1)) })),
      shareFrictions: Object.entries(intel.shareFriction || {})
        .filter(([k, until]) => k.split('-').includes(side) && until >= (state.currentTurn || 1))
        .map(([k, until]) => ({ ally: k.split('-').find((x) => x !== side),
          remainTurns: Math.max(0, until - (state.currentTurn || 1)) })),
      system: CIPHER_SYSTEM[side], rows };
  }
  global.SolomonIntelligence = {
    STREAMS, STREAM_LABELS, CIPHER_SYSTEM, AGENCY_COST, AGENCY_SLOTS, AGENCY_MAX, STAGE_LABELS, cipherSystemOf,
    cryptoCap, ensureIntelligence, cryptoLevel, sharedCryptoLevel, shareRate, effectiveShareRate,
    operationWarningFor, coopBaseOf, cooperationOf, applyOccupationShock,
    estimateCryptoLevel, stageOf, alertBandOf, coverAction, feintFleetNear,
    setAgencyLevel, setPriority, defenseAction, processIntelligenceTurn, summaryFor,
    MISSION_TYPES, MISSION_KEYS, missionOdds, startMission, cancelMission, missionSummaryFor,
    buildWatchNetwork, startDfStation, watchNetworkLevelOf, watchReportDelayHours, watchAlertGeometry, powOrgFactor,
    WATCH_POST_DEFS, PICKET_SECTOR_DEFS, picketMaxBoats, picketDetectionChance, picketFleetDetectionChance,
    picketUpkeep, picketPerBoatLossChance,
    watchSensorsFor, watchMapViewFor, setPicketEnabled, processWatchAssetsTurn
  };
})(window);
