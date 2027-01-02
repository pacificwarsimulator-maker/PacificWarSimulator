// 歴史イベント体系＋月次会議（2027-01-02試作）
// 拠点の個性・既存の判断事項（仏印進駐・三国同盟など二択）・年代
// タイムライン（自動発火の史実）・条件連動・諜報戦とは別体系。
// ここでは「国家の意思決定で歴史が分岐する節目」だけを扱い、
// 選択は分岐フラグとして残って後続イベントの発火と効果を変える。
// 敏感な史実は効果化せず、原爆には一切触れない（封印のまま）。
// 効果は関係値・游撃圧・会議の重点など小さなものに留める。
(function (global) {
  const clamp = (v, min, max) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));
  const rngRandom = () => (global.SolomonRng?.randomOrFallback ? global.SolomonRng.randomOrFallback() : Math.random());

  // 月次会議の重点（その月だけ効く小さな効果）
  const COUNCIL_FOCUSES = {
    armament: { label: '軍備', desc: '生産と整備に力を入れます。本土の備蓄へ弾薬30を回します。' },
    operations: { label: '作戦', desc: '前線と補給に力を入れます。本土の備蓄へ糧食30を回します。' },
    diplomacy: { label: '外交', desc: '関係の改善に力を入れます。交戦していない主要国との関係が少し良くなります。' },
    economy: { label: '経済', desc: '備蓄と貿易に力を入れます。本土の備蓄へ鉄鋼20を回します。' }
  };
  const COUNCIL_FOCUS_KEYS = Object.keys(COUNCIL_FOCUSES);

  // 代表イベント（試作）。choices の stance は AI選択の重みに使う
  // （aggressive=強硬・拡大、balanced=中間、cautious=慎重・限定）。
  // effects: relation は日本と相手国の関係値の増減、guerrilla は
  // 中国占領地の游撃圧の増減。flag は分岐の記録。
  const EVENTS = [
    {
      id: 'north_china_policy_1935', year: 1935, month: 6, windowMonths: 12,
      title: '華北工作の方針',
      body: '満州事変の後、華北の扱いをめぐって現地と東京の思惑が交錯しています。華北分離工作を強く進めるか、緩やかに進めるか、それとも現状維持に留めるか。今月の会議の重点も、この判断の材料になります。',
      choices: [
        { id: 'push', label: '華北分離工作を強く進める', stance: 'aggressive', flag: 'northChinaPush',
          text: '華北分離工作を強く進める方針を決めました。中国との関係は悪化し、占領地の治安負担も増えます。',
          effects: { relation: { CN: -8, US: -3, UK: -3 }, guerrilla: 3, stock: { food: 30 } } },
        { id: 'gradual', label: '緩やかに進める', stance: 'balanced', flag: 'northChinaGradual',
          text: '華北への働きかけは緩やかに進める方針を決めました。摩擦は残りますが、列国との関係悪化は抑えられます。',
          effects: { relation: { CN: -3 }, guerrilla: 1 } },
        { id: 'hold', label: '現状維持に留める', stance: 'cautious', flag: 'northChinaHold',
          text: '華北では現状維持に留める方針を決めました。中国・列国との関係は落ち着きますが、現地の不満は残ります。',
          effects: { relation: { CN: 4, US: 2, UK: 2 }, guerrilla: -2 } }
      ]
    },
    {
      id: 'national_policy_1936', year: 1936, month: 3, windowMonths: 12,
      title: '事件後の政局と軍備方針',
      body: '二月末の事件を経て、国策の重点をどこに置くかが問われています。陸軍の統制と軍備を優先するか、海軍・経済との均衡を図るか、財政規律を重んじるか。',
      choices: [
        { id: 'army_first', label: '陸軍の統制と軍備を優先する', stance: 'aggressive', flag: 'policyArmyFirst',
          text: '陸軍の統制と軍備を優先する国策を決めました。軍備の会議重点が効きやすくなりますが、財政と外交への目配りは薄くなります。',
          effects: { relation: { US: -2, UK: -2 }, councilBias: 'armament' } },
        { id: 'balanced', label: '海軍・経済との均衡を図る', stance: 'balanced', flag: 'policyBalanced',
          text: '海軍・経済との均衡を図る国策を決めました。突出した効果はありませんが、どの重点も選びやすくなります。',
          effects: { relation: { US: 1, UK: 1 } } },
        { id: 'fiscal', label: '財政規律を重んじる', stance: 'cautious', flag: 'policyFiscal',
          text: '財政規律を重んじる国策を決めました。経済の会議重点が効きやすくなり、列国との関係も落ち着きます。',
          effects: { relation: { US: 3, UK: 3 }, councilBias: 'economy' } }
      ]
    },
    {
      id: 'china_war_scope_1937', year: 1937, month: 8, windowMonths: 12,
      condition: (state) => !global.SolomonHistorical?.isWarPair || global.SolomonHistorical.isWarPair('JP', 'CN', state),
      title: '日中戦争の範囲',
      body: '盧溝橋事件を機に日中の戦火が広がっています。戦線をどこまで広げるか。拡大して決着を急ぐか、華北に限定するか、早期収拾の道を探るか。この選択は、後の援蒋ルートへの圧力のかけ方にも響きます。',
      choices: [
        { id: 'expand', label: '戦線を拡大して決着を急ぐ', stance: 'aggressive', flag: 'chinaWarExpand',
          text: '戦線を拡大して決着を急ぐ方針を決めました。占領地の治安負担は増え、米英との関係も悪化します。',
          effects: { relation: { US: -6, UK: -6 }, guerrilla: 6, councilBias: 'operations' } },
        { id: 'limited', label: '華北に限定する', stance: 'balanced', flag: 'chinaWarLimited',
          text: '戦線は華北に限定する方針を決めました。負担は抑えられますが、決着は遠のきます。',
          effects: { relation: { US: -2, UK: -2 }, guerrilla: 2 } },
        { id: 'settle', label: '早期収拾の道を探る', stance: 'cautious', flag: 'chinaWarSettle',
          text: '早期収拾の道を探る方針を決めました。米英との関係は落ち着きますが、現地軍の不満は残ります。',
          effects: { relation: { US: 4, UK: 4 }, guerrilla: -3 } }
      ]
    },
    {
      id: 'aid_route_pressure_1938', year: 1938, month: 10, windowMonths: 14,
      title: '援蒋ルートへの圧力',
      body: '広州を押さえたことで、香港・仏印経由の援蒋ルートへ圧力をかける余地が生まれました。外交圧力に留めるか、軍事的な遮断の準備を進めるか、静観するか。',
      // 条件型: 広州の所有が前提（史実の広州占領は1938年10月）
      condition: (state) => (state.bases || []).some((b) => b.id === 'guangzhou' && b.owner === 'JP')
        && state.historical?.decisionsDone?.northern_indochina !== 'accepted',
      conditionNote: '広州を押さえていることが前提です。',
      choices: [
        { id: 'diplomatic', label: '外交圧力に留める', stance: 'balanced', flag: 'aidRouteDiplomatic',
          text: '援蒋ルートへは外交圧力に留める方針を決めました。列国との摩擦は小さいままです。',
          effects: { relation: { UK: -3, FR: -3 }, guerrilla: -1 } },
        { id: 'military', label: '軍事的な遮断の準備を進める', stance: 'aggressive', flag: 'aidRouteMilitary',
          text: '援蒋ルートの軍事的な遮断の準備を進める方針を決めました。中国側への補給は細り治安負担は減りますが、英仏との関係は悪化します。',
          effects: { relation: { UK: -7, FR: -7, US: -4 }, guerrilla: -3, stock: { ammo: 30 } } },
        { id: 'watch', label: '静観する', stance: 'cautious', flag: 'aidRouteWatch',
          text: '援蒋ルートについては静観する方針を決めました。列国との関係は落ち着きますが、中国への補給は続きます。',
          effects: { relation: { UK: 2, FR: 2 }, guerrilla: 2 } }
      ]
    },
    {
      id: 'soviet_policy_1939', year: 1939, month: 6, windowMonths: 12,
      condition: (state) => !global.SolomonHistorical?.isWarPair?.('JP', 'SU', state),
      title: '対ソ方針',
      body: '満蒙国境で日ソ両軍の衝突が続いています。北方への備えを厚くするか、南方への備えに回すか、静観するか。この選択は、後の南方進出の範囲にも響きます。',
      choices: [
        { id: 'north', label: '北方への備えを厚くする', stance: 'aggressive', flag: 'sovietNorth',
          text: '北方への備えを厚くする方針を決めました。ソ連との関係は悪化します。',
          effects: { relation: { SU: -8 }, stock: { ammo: 30 } } },
        { id: 'south', label: '南方への備えに回す', stance: 'balanced', flag: 'sovietSouth',
          text: '備えは南方へ回す方針を決めました。ソ連との摩擦は抑えられますが、米英は警戒します。',
          effects: { relation: { SU: 2, US: -3, UK: -3 } } },
        { id: 'watch', label: '静観する', stance: 'cautious', flag: 'sovietWatch',
          text: '対ソ方針は静観と決めました。関係は落ち着きます。',
          effects: { relation: { SU: 4 } } }
      ]
    },
    {
      id: 'southern_scope_1940', year: 1940, month: 7, windowMonths: 12,
      condition: (state) => !['US', 'UK', 'NL'].some((x) => global.SolomonHistorical?.isWarPair?.('JP', x, state)),
      title: '南方進出の範囲',
      body: 'フランスとオランダの本国が陥落し、欧州の情勢が大きく動く中、南方へどこまで踏み込むかが問われています。仏印・タイ方面に限定するか、蘭印・マレーまで視野に入れるか、見送るか。進駐や同盟そのものの判断は、従来どおり個別の判断事項で決めます。',
      choices: [
        { id: 'limited', label: '仏印・タイ方面に限定する', stance: 'balanced', flag: 'southernLimited',
          text: '南方進出は仏印・タイ方面に限定する方針を決めました。',
          effects: { relation: { US: -3, UK: -3, NL: -2 } } },
        { id: 'wide', label: '蘭印・マレーまで視野に入れる', stance: 'aggressive', flag: 'southernWide',
          text: '蘭印・マレーまで視野に入れる方針を決めました。米英蘭は強く警戒します。',
          effects: { relation: { US: -7, UK: -7, NL: -7 }, stock: { iron: 20 } } },
        { id: 'defer', label: '南方進出を見送る', stance: 'cautious', flag: 'southernDefer',
          text: '南方進出を見送る方針を決めました。米英との関係は落ち着きます。',
          effects: { relation: { US: 4, UK: 4, NL: 3 } } }
      ]
    },
    {
      id: 'us_negotiation_1941', year: 1941, month: 4, windowMonths: 12,
      condition: (state) => !global.SolomonHistorical?.isWarPair?.('JP', 'US', state),
      title: '対米交渉の姿勢',
      body: '米国との交渉が始まっています。三国同盟、中国からの撤兵、仏印進出、通商と石油が争点です。妥協の道を探るか、強硬な姿勢を維持するか、時間稼ぎに徹するか。開戦そのものはここでは決めません。',
      choices: [
        { id: 'compromise', label: '妥協の道を探る', stance: 'cautious', flag: 'usCompromise',
          text: '米国との妥協の道を探る姿勢を決めました。関係は少し落ち着きます。',
          effects: { relation: { US: 6, UK: 2 } } },
        { id: 'firm', label: '強硬な姿勢を維持する', stance: 'aggressive', flag: 'usFirm',
          text: '米国に対して強硬な姿勢を維持すると決めました。関係は悪化します。',
          effects: { relation: { US: -8, UK: -3 }, councilBias: 'armament' } },
        { id: 'stall', label: '時間稼ぎに徹する', stance: 'balanced', flag: 'usStall',
          text: '対米交渉は時間稼ぎに徹すると決めました。関係は大きく動きません。',
          effects: { relation: { US: -2 } } }
      ]
    }
  ];
  const EVENT_BY_ID = Object.create(null);
  EVENTS.forEach((e) => { EVENT_BY_ID[e.id] = e; });
  const RECORD_CAP = 120;

  function monthKey(year, month) { return `${year}-${month}`; }
  function monthsBetween(y1, m1, y2, m2) { return (y2 - y1) * 12 + (m2 - m1); }

  // 状態の補完と改竄耐性。未知のイベント・選択肢・重点は落とす。
  // 正規化済みオブジェクトは同一参照を返す（呼び出し側が保持した参照と
  // state 側がずれて記録が消える事故を防ぐ。2027-01-02実測で検出）。
  const normalizedStates = new WeakSet();
  function ensureHistoryEvents(state) {
    if (!state || typeof state !== 'object') return null;
    if (state.historyEvents && normalizedStates.has(state.historyEvents)) return state.historyEvents;
    const raw = (state.historyEvents && typeof state.historyEvents === 'object'
      && !Array.isArray(state.historyEvents)) ? state.historyEvents : {};
    const he = {
      pending: [], pendingSince: {}, done: {}, flags: {}, record: [],
      council: { lastMonth: null, focus: null, history: [] },
      councilPending: null, aiFocus: {}, councilBias: null,
      migrated: raw.migrated === true
    };
    const validMonthKey = (v) => {
      const m = typeof v === 'string' && v.match(/^(\d{4})-(\d{1,2})$/);
      return Boolean(m) && Number(m[1]) >= 1935 && Number(m[1]) <= 1960
        && Number(m[2]) >= 1 && Number(m[2]) <= 12;
    };
    const seen = new Set();
    (Array.isArray(raw.pending) ? raw.pending : []).forEach((id) => {
      if (EVENT_BY_ID[id] && !seen.has(id)) { seen.add(id); he.pending.push(id); }
    });
    he.pending.forEach((id) => {
      const t = Math.floor(Number(raw.pendingSince?.[id]));
      const now = state.currentTurn || 1;
      he.pendingSince[id] = Number.isFinite(t) && t > 0 && t <= now ? t : now;
    });
    if (raw.done && typeof raw.done === 'object') {
      Object.entries(raw.done).forEach(([id, choiceId]) => {
        const def = EVENT_BY_ID[id];
        if (def && (choiceId === 'expired' || def.choices.some((c) => c.id === choiceId))) he.done[id] = choiceId;
      });
    }
    he.pending = he.pending.filter((id) => !he.done[id]);
    if (raw.flags && typeof raw.flags === 'object') {
      const known = new Set(EVENTS.flatMap((e) => e.choices.map((c) => c.flag)));
      Object.entries(raw.flags).forEach(([k, v]) => { if (known.has(k) && v === true) he.flags[k] = true; });
    }
    if (Array.isArray(raw.record)) {
      he.record = raw.record.filter((r) => r && typeof r === 'object'
        && typeof r.title === 'string' && typeof r.text === 'string')
        .slice(-RECORD_CAP)
        .map((r) => ({
          year: clamp(Math.floor(Number(r.year)) || 1935, 1935, 1960),
          month: clamp(Math.floor(Number(r.month)) || 1, 1, 12),
          title: r.title.replace(/[<>]/g, '').slice(0, 80), text: r.text.replace(/[<>]/g, '').slice(0, 300)
        }));
    }
    const rc = (raw.council && typeof raw.council === 'object') ? raw.council : {};
    he.council.lastMonth = validMonthKey(rc.lastMonth) ? rc.lastMonth : null;
    he.council.focus = COUNCIL_FOCUS_KEYS.includes(rc.focus) ? rc.focus : null;
    he.council.history = (Array.isArray(rc.history) ? rc.history : [])
      .filter((r) => r && validMonthKey(r.month) && COUNCIL_FOCUS_KEYS.includes(r.focus))
      .slice(-RECORD_CAP)
      .map((r) => ({ month: r.month, focus: r.focus }));
    he.councilPending = validMonthKey(raw.councilPending) ? raw.councilPending : null;
    he.councilBias = COUNCIL_FOCUS_KEYS.includes(raw.councilBias) ? raw.councilBias : null;
    if (raw.aiFocus && typeof raw.aiFocus === 'object') {
      Object.entries(raw.aiFocus).forEach(([side, focus]) => {
        const factions = global.SolomonConstants?.ALL_FACTIONS;
        if ((!factions || factions.includes(side)) && COUNCIL_FOCUS_KEYS.includes(focus)) he.aiFocus[side] = focus;
      });
    }
    state.historyEvents = he;
    normalizedStates.add(he);
    return he;
  }

  function relationDelta(state, partner, delta) {
    const hist = global.SolomonHistorical;
    if (!hist?.pair || !delta) return;
    const p = hist.pair(state, 'JP', partner);
    if (p && typeof p === 'object') p.relation = clamp((Number.isFinite(p.relation) ? p.relation : 0) + delta, -100, 100);
  }

  function applyChoiceEffects(state, def, choice) {
    const he = ensureHistoryEvents(state);
    const eff = choice.effects || {};
    Object.entries(eff.relation || {}).forEach(([partner, delta]) => relationDelta(state, partner, delta));
    if (eff.guerrilla && state.historical?.china) {
      state.historical.china.guerrillaPressure = clamp(
        (state.historical.china.guerrillaPressure || 0) + eff.guerrilla, 5, 90);
    }
    if (choice.flag) he.flags[choice.flag] = true;
    if (eff.councilBias && COUNCIL_FOCUS_KEYS.includes(eff.councilBias)) he.councilBias = eff.councilBias;
    if (eff.stock) {
      const own = (state.bases || []).filter((b) => b.owner === 'JP');
      const home = own.reduce((a, b) => ((b.population || 0) > (a?.population || 0) ? b : a), null);
      if (home) Object.entries(eff.stock).forEach(([k, v]) => {
        home[k] = (Number.isFinite(home[k]) ? home[k] : 0) + v;
      });
    }
    // 分岐の連動: 対ソ方針が南方進出の警戒度を変える
    if (def.id === 'southern_scope_1940' && choice.id === 'wide' && he.flags.sovietSouth) {
      relationDelta(state, 'US', 2); relationDelta(state, 'UK', 2);
    }
    if (def.id === 'southern_scope_1940' && choice.id === 'defer' && he.flags.sovietNorth) {
      relationDelta(state, 'SU', -2);
    }
    // 分岐の連動: 南方広範囲の後に強硬姿勢を取ると警戒が強まる
    if (def.id === 'us_negotiation_1941' && choice.id === 'firm' && he.flags.southernWide) {
      relationDelta(state, 'US', -2);
    }
    // 分岐の連動: 援蒋ルート圧力は、日中戦争の範囲の選択で効きが変わる
    if (def.id === 'aid_route_pressure_1938' && choice.id === 'military'
      && he.flags.chinaWarExpand && state.historical?.china) {
      state.historical.china.guerrillaPressure = clamp(
        state.historical.china.guerrillaPressure - 2, 5, 90);
    }
  }

  // AIの選択: 国家個性（攻勢意欲・慎重さ）と今月の会議重点で重み付けする。
  // 敵の選択の正確な理由・数値はプレイヤーへ出さない。
  function aiChoose(state, def) {
    const pers = global.SolomonStrategicAI?.aiPersonality?.(state, 'JP') || {};
    const aggression = Number.isFinite(pers.aggression) ? pers.aggression : 0.2;
    const caution = Number.isFinite(pers.caution) ? pers.caution : 0.2;
    const focus = ensureHistoryEvents(state).aiFocus.JP
      || ((state.playerSide || 'JP') === 'JP' ? ensureHistoryEvents(state).council.focus : null);
    const weights = def.choices.map((c) => {
      let w = 1;
      if (c.stance === 'aggressive') w += Math.max(0, aggression) * 1.6;
      if (c.stance === 'cautious') w += Math.max(0, caution) * 1.6;
      if (focus === 'diplomacy' && c.stance === 'cautious') w += 0.5;
      if (focus === 'armament' && c.stance === 'aggressive') w += 0.5;
      return Math.max(0.05, w);
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let r = rngRandom() * total;
    for (let i = 0; i < def.choices.length; i++) { r -= weights[i]; if (r <= 0) return def.choices[i]; }
    return def.choices[def.choices.length - 1];
  }

  function resolveEvent(state, id, choiceId, logs, byAi) {
    const he = ensureHistoryEvents(state);
    const def = EVENT_BY_ID[id];
    if (!def || he.done[id]) return { ok: false, reason: 'この判断はすでに終わっています。' };
    const choice = def.choices.find((c) => c.id === choiceId);
    if (!choice) return { ok: false, reason: 'その選択肢はありません。' };
    if (!byAi && !he.pending.includes(id)) return { ok: false, reason: 'この判断はまだ提示されていません。' };
    he.pending = he.pending.filter((x) => x !== id);
    delete he.pendingSince[id];
    he.done[id] = choice.id;
    applyChoiceEffects(state, def, choice);
    const year = state.eraYear || def.year, month = state.eraMonth || def.month;
    const overviewOnly = (state.playerSide || 'JP') !== 'JP';
    he.record.push({ year, month, title: def.title,
      text: overviewOnly ? '日本がこの節目の方針を固めた模様です（概況のみ）。' : choice.text });
    if (he.record.length > RECORD_CAP) he.record = he.record.slice(-RECORD_CAP);
    // 公知の方向だけを出す（正確な効果量は出さない）。非日本プレイヤーへは概況のみ。
    logs?.push(overviewOnly
      ? `【歴史の分岐】「${def.title}」について日本が方針を固めた模様です。`
      : `【歴史の分岐】${def.title}: ${choice.label}。`);
    return { ok: true, choice, byAi: Boolean(byAi) };
  }

  function chooseEvent(state, id, choiceId, logs = []) {
    return resolveEvent(state, id, choiceId, logs, false);
  }

  // 会議の重点の小さな効果。本土（自国所有で最大の拠点）の備蓄へ少し回す。
  function applyCouncilFocus(state, side, focus) {
    if (!COUNCIL_FOCUS_KEYS.includes(focus)) return;
    if (focus === 'diplomacy') {
      const partners = side === 'JP' ? ['US', 'UK'] : ['JP', 'US', 'UK'].filter((x) => x !== side);
      partners.forEach((partner) => {
        if (!global.SolomonHistorical?.isWarPair?.(side, partner, state)) {
          const hist = global.SolomonHistorical;
          const pr = hist?.pair?.(state, side, partner);
          if (pr && typeof pr === 'object') pr.relation = clamp((Number.isFinite(pr.relation) ? pr.relation : 0) + 1, -100, 100);
        }
      });
      return;
    }
    const own = (state.bases || []).filter((b) => b.owner === side);
    if (!own.length) return;
    const home = own.reduce((a, b) => ((b.population || 0) > (a.population || 0) ? b : a), own[0]);
    const key = focus === 'armament' ? 'ammo' : focus === 'operations' ? 'food' : 'iron';
    const bias = side === 'JP' && ensureHistoryEvents(state).councilBias === focus ? 1.5 : 1;
    const amount = Math.round((focus === 'economy' ? 20 : 30) * bias);
    const cap = global.SolomonConstants?.STOCK_CAP_FALLBACK;
    const next = (Number.isFinite(home[key]) ? home[key] : 0) + amount;
    home[key] = Number.isFinite(cap) ? Math.min(next, Math.max(home[key] || 0, cap)) : next;
  }

  function chooseCouncilFocus(state, focus, logs = []) {
    const he = ensureHistoryEvents(state);
    if (!he.councilPending) return { ok: false, reason: '今月の会議はすでに終わっています。' };
    if (!COUNCIL_FOCUS_KEYS.includes(focus)) return { ok: false, reason: 'その重点はありません。' };
    const side = state.playerSide || 'JP';
    const month = he.councilPending;
    he.councilPending = null;
    he.council.lastMonth = month;
    he.council.focus = focus;
    he.council.history.push({ month, focus });
    if (he.council.history.length > RECORD_CAP) he.council.history = he.council.history.slice(-RECORD_CAP);
    applyCouncilFocus(state, side, focus);
    logs.push(`【月次会議】今月の重点は「${COUNCIL_FOCUSES[focus].label}」に決まりました。`);
    return { ok: true, focus };
  }

  // 次に迫っている歴史イベントの予告（会議との連動表示用）
  function upcomingEvent(state) {
    const he = ensureHistoryEvents(state);
    const y = state.eraYear || 1935, m = state.eraMonth || 1;
    return EVENTS.find((e) => !he.done[e.id] && !he.pending.includes(e.id)
      && monthsBetween(y, m, e.year, e.month) >= 0
      && monthsBetween(y, m, e.year, e.month) <= 2
      && (!e.condition || e.condition(state))) || null;
  }

  function councilBriefing(state) {
    const he = ensureHistoryEvents(state);
    const next = upcomingEvent(state);
    const lines = [];
    if (next) {
      const diff = monthsBetween(state.eraYear || 1935, state.eraMonth || 1, next.year, next.month);
      const when = diff <= 0 ? '今月' : diff === 1 ? '来月' : '再来月';
      lines.push(`${when}ごろ、「${next.title}」の判断が迫っています。今月の重点の選び方が、その判断の材料になります。`);
    }
    const pending = he.pending.map((id) => EVENT_BY_ID[id]).filter(Boolean);
    if (pending.length) lines.push(`判断待ちの歴史イベントが${pending.length}件あります（${pending.map((e) => e.title).join('・')}）。`);
    if (!lines.length) lines.push('今月は大きな歴史の節目は迫っていません。国の土台を整える月にできます。');
    return lines;
  }

  // ターン処理から呼ぶ。月が替われば会議を開き、条件を満たした
  // 歴史イベントを発火する。プレイヤーが日本でない場合、日本の
  // 選択はAIが行う。判断待ちが長く残った場合はAIが決める
  // （モーダルを閉じ忘れても歴史が止まらないため）。
  function processHistoryEvents(state, date, logs = []) {
    if (!state || !date) return null;
    const he = ensureHistoryEvents(state);
    const year = date.year || state.eraYear || 1935;
    const month = date.month || state.eraMonth || 1;
    const key = monthKey(year, month);
    const playerSide = state.playerSide || 'JP';

    // 月次会議: 月が替わった最初のターンに1回だけ
    if (he.council.lastMonth !== key && he.councilPending !== key) {
      // 前月の会議が未決のまま月が替わったら、前回の重点（無ければ経済）で確定する
      if (he.councilPending) {
        const carry = he.council.focus || 'economy';
        const pendingMonth = he.councilPending;
        he.councilPending = null;
        he.council.lastMonth = pendingMonth;
        he.council.focus = carry;
        he.council.history.push({ month: pendingMonth, focus: carry });
        if (he.council.history.length > RECORD_CAP) he.council.history = he.council.history.slice(-RECORD_CAP);
        applyCouncilFocus(state, playerSide, carry);
        logs.push(`【月次会議】先月の会議は結論を持ち越し、重点は「${COUNCIL_FOCUSES[carry].label}」で確定しました。`);
      }
      he.councilPending = key;
      // AI陣営も今月の重点を定める（中身はプレイヤーへ出さない）
      const factions = global.SolomonConstants?.ALL_FACTIONS || ['JP', 'US', 'UK', 'CN', 'SU'];
      factions.forEach((side) => {
        if (side === playerSide) return;
        const pers = global.SolomonStrategicAI?.aiPersonality?.(state, side) || {};
        const atWar = factions.some((other) => other !== side
          && global.SolomonHistorical?.isWarPair?.(side, other, state));
        let focus = 'economy';
        if (atWar) focus = (pers.logisticsCare || 0) > 0.3 ? 'operations' : 'armament';
        else if ((pers.caution || 0) > 0.35) focus = 'diplomacy';
        else if ((pers.aggression || 0) > 0.3) focus = 'armament';
        he.aiFocus[side] = focus;
        applyCouncilFocus(state, side, focus);
      });
      logs.push('【月次会議】月が替わりました。今月、何に取り組むかを決めてください。各国も今月の重点を定めた模様です。');
    }

    // 歴史イベントの発火
    EVENTS.forEach((def) => {
      if (he.done[def.id] || he.pending.includes(def.id)) return;
      const since = monthsBetween(def.year, def.month, year, month);
      if (since < 0) return;
      if (since > (def.windowMonths || 12)) {
        he.done[def.id] = 'expired';
        // 旧セーブ移行時（本体系が無かった状態）は失効記録を積まない
        if (he.migrated) {
          he.record.push({ year, month, title: def.title, text: '判断の時機を逸し、この節目は過ぎ去りました。' });
        }
        return;
      }
      if (!he.migrated && since > 2) { he.done[def.id] = 'expired'; return; }
      if (def.condition && !def.condition(state)) return;
      if (playerSide === 'JP') {
        he.pending.push(def.id);
        he.pendingSince[def.id] = state.currentTurn || 1;
        logs.push(`【歴史の分岐】「${def.title}」について判断が必要です。`);
      } else {
        const choice = aiChoose(state, def);
        resolveEvent(state, def.id, choice.id, logs, true);
      }
    });

    // 判断待ちが約6か月残ったらAIが決める（歴史を止めない）
    [...he.pending].forEach((id) => {
      const sinceTurn = he.pendingSince[id] || state.currentTurn || 1;
      if ((state.currentTurn || 1) - sinceTurn >= 60) {
        const def = EVENT_BY_ID[id];
        const choice = aiChoose(state, def);
        logs.push(`【歴史の分岐】「${def.title}」は判断が長引いたため、関係者の合意で決まりました。`);
        resolveEvent(state, id, choice.id, logs, true);
      }
    });
    he.migrated = true;
    return he;
  }

  function pendingEvents(state) {
    const he = ensureHistoryEvents(state);
    return he.pending.map((id) => EVENT_BY_ID[id]).filter(Boolean);
  }

  function historyRecord(state) {
    return ensureHistoryEvents(state).record.slice();
  }

  function councilStatus(state) {
    const he = ensureHistoryEvents(state);
    return {
      pendingMonth: he.councilPending,
      focus: he.council.focus, focusMonth: he.council.lastMonth,
      focusLabel: he.council.focus ? COUNCIL_FOCUSES[he.council.focus].label : null,
      history: he.council.history.slice(),
      briefing: councilBriefing(state)
    };
  }

  global.SolomonHistoryEvents = {
    EVENTS, EVENT_BY_ID, COUNCIL_FOCUSES, COUNCIL_FOCUS_KEYS,
    ensureHistoryEvents, processHistoryEvents, chooseEvent, chooseCouncilFocus,
    pendingEvents, historyRecord, councilStatus, councilBriefing, upcomingEvent
  };
})(window);
