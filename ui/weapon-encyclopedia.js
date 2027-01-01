// 兵器図鑑（ゲーム外の読み物）。識別図譜の年代ゲートとは別に、全兵器を閲覧できる。
// 解説はカタログの note / traitLabel と ui/weapon-episodes.js の
// 史実エピソードで構成する（諸元表の言い換え定型文は置かない）。
(function() {
  const OWNER_LABELS = {
    JP: '日本', US: '米国', UK: '英国', NL: '蘭印（オランダ）', FR: '仏印（フランス）',
    AU: '豪州', TH: 'タイ', CN: '中華民国', CCP: '中国共産党軍', SU: 'ソ連',
    DE: 'ドイツ', IT: 'イタリア', MAN: '満州国', BOTH: '各国共通'
  };
  const AIR_CATEGORIES = {
    fighter: '戦闘機', diveBomber: '急降下爆撃機', torpedoBomber: '雷撃機・攻撃機',
    levelBomber: '爆撃機', recon: '偵察機', transport: '輸送・支援'
  };
  // 輸送機・練習機・グライダーは爆撃機区分のままでは実態と合わないため、
  // 図鑑表示だけ輸送・支援へ寄せる（ゲーム内区分は変えない）。
  const TRANSPORT_AIR_KEYS = new Set(['l2d','ki56','c47','ki57','ki54','c46','c54','ki34','ki59','h8k2l','cg4_glider','r4_heli','potez_29']);
  const GROUND_CATEGORIES = {
    infantryWeapon: '歩兵火器', artillery: '砲兵', coastalArtillery: '沿岸砲',
    armor: '機甲（戦車・装甲車）', antiAir: '対空火器', logistics: '輜重・輸送',
    heavyMachinery: '重機・工兵器材', landingCraft: '上陸用舟艇', specialWeapon: '特殊兵器'
  };
  const KINDS = [['all', 'すべて'], ['ship', '艦艇'], ['air', '航空機'], ['ground', '陸上装備']];
  // 種別ドロップダウンの並び（2026-12-21）。五十音順に混ぜず、大分類の
  // 見出し＋役割順にする。ここに無い新しい種別は末尾の「その他」へ
  // 五十音順で自動追加され、一覧から消えない。
  const CATEGORY_ORDER = {
    ship: ['CV', 'CVL', 'CVE', 'BB', 'CA', 'CL', 'DD', 'DE', 'SS', 'PB',
      'CS', 'AV', 'AS', 'AR', 'AO', 'AF', 'AMC', 'APD', 'LSV', 'TP'],
    air: ['fighter', 'diveBomber', 'torpedoBomber', 'levelBomber', 'recon', 'transport'],
    ground: ['armor', 'artillery', 'coastalArtillery', 'antiAir', 'infantryWeapon',
      'specialWeapon', 'landingCraft', 'heavyMachinery', 'logistics']
  };
  // 大分類チップで絞ったときの小見出し（航空機は5種別だけなので見出しなし）。
  const CATEGORY_SUBGROUPS = {
    ship: [
      ['主力艦', ['CV', 'CVL', 'CVE', 'BB', 'CA', 'CL']],
      ['駆逐・護衛・潜水', ['DD', 'DE', 'SS', 'PB']],
      ['補助・輸送', ['CS', 'AV', 'AS', 'AR', 'AO', 'AF', 'AMC', 'APD', 'LSV', 'TP']]
    ],
    ground: [
      ['戦闘装備', ['armor', 'artillery', 'coastalArtillery', 'antiAir', 'infantryWeapon', 'specialWeapon']],
      ['上陸・支援', ['landingCraft', 'heavyMachinery', 'logistics']]
    ]
  };
  // ドロップダウンでの表示名だけの上書き。LSVは日本の陸軍特殊船と
  // 英国の揚陸艦が同じ種別に入るため、両方を名乗る（詳細画面の艦種表示は
  // 艦ごとに「陸軍特殊船」「揚陸艦」のまま）。
  const CATEGORY_LABEL_OVERRIDES = { LSV: '陸軍特殊船・揚陸艦' };
  const YEAR_BANDS = [
    ['all', '年代：すべて'], ['1935', '1935年まで'], ['1939', '1936〜39年'],
    ['1941', '1940〜41年'], ['1943', '1942〜43年'], ['1944', '1944年以降']
  ];
  // 型式コードは名称へ併記しない（2026-12-25）ため、図鑑検索でだけ
  // 引けるよう表示しない検索用エイリアスとして内部に残す。
  const MODEL_CODE_ALIASES = {
    seiran_m6a: 'M6A1', f1m2_pete: 'F1M2', a7m_reppu: 'A7M2', b7a_ryusei: 'B7A2',
    c6n_saiun: 'C6N1', p1y_ginga: 'P1Y1', d3a_96: 'D1A2', d4y_1: 'D4Y1',
    b6n_2: 'B6N2', d4y2_saiun2: 'D4Y1-C', n1k1_kyofu: 'N1K1', n1k2_shiden: 'N1K1-J',
    n1k2_shidenkai: 'N1K2-J', j2m_raiden: 'J2M3', ki102: 'Ki-102b', ki51: 'Ki-51',
    l2d: 'L2D', ki56: 'Ki-56', d4y_2: 'D4Y2', d4y_3: 'D4Y3', d4y_4: 'D4Y4',
    b6n_1: 'B6N1', h6k5: 'H6K5', h8k2_12: 'H8K2', f1m1: 'F1M1',
    n1k3_j: 'N1K3-J', j2m2_11: 'J2M2', j2m5_33: 'J2M5', ki36: 'Ki-36',
    ki30: 'Ki-30', ki32: 'Ki-32', ki15: 'Ki-15', ki57: 'Ki-57', ki54: 'Ki-54',
    e15k: 'E15K1', c6n2: 'C6N1-S', b7a1: 'B7A1', p1y2: 'P1Y2',
    ki102_b: 'Ki-102a', a7m1: 'A7M1', g5n: 'G5N'
  };
  const esc = window.SolomonCommonUI.escapeHtml; // 正本: ui/common.js
  const ownerLabel = (o) => OWNER_LABELS[o] || o || '不明';
  const ownersLabel = (owners) => (owners || []).length > 5 ? '各国共通' : (owners || []).map(ownerLabel).join('・');
  const ownersOf = (spec) => (spec.owners && spec.owners.length ? spec.owners : [spec.owner || 'BOTH']);
  const yearOf = (spec) => spec.catalogYear || (spec.build && (spec.build.catalogYear || spec.build.minYear)) || null;

  let cache = null;
  function collectEntries() {
    if (cache) return cache;
    const episodes = window.SolomonWeaponEpisodes || {};
    const entries = [];
    const ships = window.SolomonShips?.SHIP_CLASSES || {};
    const roleDefs = window.SolomonShips?.SHIP_ROLE_DEFS || {};
    for (const [key, spec] of Object.entries(ships)) {
      // LSVは日本の陸軍特殊船と英米の揚陸艦で意味が違うため、英国艦は揚陸艦と表示する。
      const roleName = spec.role === 'LSV' && spec.owner !== 'JP' ? '揚陸艦' : (roleDefs[spec.role]?.name || spec.role || '艦艇');
      entries.push({
        kind: 'ship', key, name: spec.name || key, short: spec.name || key,
        owners: ownersOf(spec), category: spec.role || '', categoryLabel: roleName,
        year: yearOf(spec), desc: spec.note || '',
        episode: episodes[key] || '', spec
      });
    }
    const aircraft = window.SolomonAircraft?.AIRCRAFT_TYPES || {};
    for (const [key, spec] of Object.entries(aircraft)) {
      entries.push({
        kind: 'air', key, name: spec.name || key, short: spec.short || spec.name || key,
        owners: ownersOf(spec), category: TRANSPORT_AIR_KEYS.has(key) ? 'transport' : (spec.category || ''),
        categoryLabel: TRANSPORT_AIR_KEYS.has(key) ? AIR_CATEGORIES.transport : (AIR_CATEGORIES[spec.category] || spec.category || '航空機'),
        year: yearOf(spec), desc: spec.traitLabel || '',
        episode: episodes[key] || '', spec, searchAlias: MODEL_CODE_ALIASES[key] || ''
      });
    }
    const ground = window.SolomonGround?.GROUND_WEAPON_TYPES || {};
    for (const [key, spec] of Object.entries(ground)) {
      entries.push({
        kind: 'ground', key, name: spec.name || key, short: spec.name || key,
        owners: ownersOf(spec), category: spec.category || '',
        categoryLabel: GROUND_CATEGORIES[spec.category] || spec.category || '陸上装備',
        year: yearOf(spec), desc: spec.note || '',
        episode: episodes[key] || '', spec
      });
    }
    const nameCounts = {};
    entries.forEach((e) => { nameCounts[e.name] = (nameCounts[e.name] || 0) + 1; });
    entries.forEach((e) => { if (nameCounts[e.name] > 1) e.name = `${e.name}（${ownersLabel(e.owners)}）`; });
    cache = entries;
    return entries;
  }

  function inYearBand(year, band) {
    if (!band || band === 'all') return true;
    if (year == null) return band === '1935';
    if (band === '1935') return year <= 1935;
    if (band === '1939') return year >= 1936 && year <= 1939;
    if (band === '1941') return year >= 1940 && year <= 1941;
    if (band === '1943') return year >= 1942 && year <= 1943;
    if (band === '1944') return year >= 1944;
    return true;
  }
  function filterEntries(state) {
    const st = state || {};
    const ALIAS={'アメリカ':'米国','イギリス':'英国','オーストラリア':'豪州','オランダ':'蘭印','フランス':'仏印','ゼロ戦':'零戦'};
    const norm=(x)=>String(x||'').replace(/[Ａ-Ｚａ-ｚ０-９]/g,(c)=>String.fromCharCode(c.charCodeAt(0)-0xfee0)).toLowerCase().replace(/[-\s\u3000・]/g,'');
    const terms = String(st.query||'').split(/[\s\u3000]+/).filter(Boolean).map((t)=>norm(ALIAS[t]||t)).filter(Boolean);
    const validCategory = !st.category || st.category === 'all'
      || collectEntries().some((e) => (!st.kind || st.kind === 'all' || e.kind === st.kind) && e.category === st.category);
    const list = collectEntries().filter((e) =>
      (!st.kind || st.kind === 'all' || e.kind === st.kind)
      && (!st.owner || st.owner === 'all' || e.owners.includes(st.owner))
      && (!validCategory || !st.category || st.category === 'all' || e.category === st.category)
      && inYearBand(e.year, st.yearBand)
      && terms.every((t) => norm(`${e.name} ${e.short} ${e.searchAlias || ''} ${e.categoryLabel} ${e.owners.map(ownerLabel).join(' ')} ${e.desc} ${e.episode} ${e.year||''}`).includes(t)));
    const byName = (a, b) => a.name.localeCompare(b.name, 'ja', {numeric:true});
    if (terms.length) { const score=(e)=>terms.reduce((n,t)=>n+(norm(e.name).includes(t)||norm(e.searchAlias||'')===t?10:norm(e.short).includes(t)?6:norm(e.desc).includes(t)?2:0),0); list.sort((a,b)=>score(b)-score(a)||byName(a,b)); }
    else if (st.sort === 'name') list.sort(byName);
    else list.sort((a, b) => ((a.year || 1934) - (b.year || 1934)) || byName(a, b));
    return list;
  }
  // 種別ドロップダウンの中身を、見出し（optgroup）ごとの配列で返す。
  // 返り値: [{ label: 見出し or null, options: [[値, 表示名], ...] }, ...]
  // label が null のグループは見出しなしで並ぶ（航空機のみのとき）。
  // 「すべて」では大分類の見出しに総件数を出し、種別ごとの件数は付けない
  // （閉じたドロップダウンで文字が切れやすくなるため）。
  function categoryGroups(kind, entries) {
    const all = entries || collectEntries();
    const kinds = (!kind || kind === 'all') ? ['ship', 'air', 'ground'] : [kind];
    // 大分類ごとに、実在する種別（値→表示名）と件数を集める。
    const present = {};
    const counts = {};
    for (const e of all) {
      counts[e.kind] = (counts[e.kind] || 0) + 1;
      if (!present[e.kind]) present[e.kind] = new Map();
      if (e.category && !present[e.kind].has(e.category)) {
        present[e.kind].set(e.category, CATEGORY_LABEL_OVERRIDES[e.category] || e.categoryLabel);
      }
    }
    const known = new Set();
    const optionOf = (kindId, cat) => [cat, present[kindId].get(cat)];
    const orderedOptions = (kindId, cats) => cats
      .filter((cat) => present[kindId] && present[kindId].has(cat))
      .map((cat) => { known.add(`${kindId}:${cat}`); return optionOf(kindId, cat); });
    const groups = [];
    if (kinds.length > 1) {
      const kindLabels = { ship: '艦艇', air: '航空機', ground: '陸上装備' };
      for (const kindId of kinds) {
        const options = orderedOptions(kindId, CATEGORY_ORDER[kindId] || []);
        if (options.length) groups.push({ label: `${kindLabels[kindId]}（${counts[kindId] || 0}件）`, options });
      }
    } else {
      const kindId = kinds[0];
      const subgroups = CATEGORY_SUBGROUPS[kindId];
      if (subgroups) {
        for (const [label, cats] of subgroups) {
          const options = orderedOptions(kindId, cats);
          if (options.length) groups.push({ label, options });
        }
      } else {
        const options = orderedOptions(kindId, CATEGORY_ORDER[kindId] || []);
        if (options.length) groups.push({ label: null, options });
      }
    }
    // 並び順表に無い新しい種別は、末尾の「その他」へ五十音順で足す。
    const rest = [];
    for (const kindId of kinds) {
      if (!present[kindId]) continue;
      for (const cat of present[kindId].keys()) {
        if (!known.has(`${kindId}:${cat}`)) rest.push(optionOf(kindId, cat));
      }
    }
    if (rest.length) {
      rest.sort((a, b) => a[1].localeCompare(b[1], 'ja'));
      groups.push({ label: 'その他', options: rest });
    }
    return groups;
  }
  function ownerOptions() {
    const seen = new Set();
    for (const e of collectEntries()) e.owners.forEach((o) => seen.add(o));
    const order = ['JP', 'US', 'UK', 'AU', 'NL', 'FR', 'TH', 'CN', 'CCP', 'SU', 'DE', 'IT', 'MAN', 'BOTH'];
    return order.filter((o) => seen.has(o)).concat([...seen].filter((o) => !order.includes(o)));
  }

  function specRows(e) {
    const s = e.spec;
    const rows = [];
    const add = (label, value) => { if (value !== undefined && value !== null && value !== '' && value !== 0) rows.push([label, value]); };
    if (Number.isInteger(s.artEraSwitchYear) && s.artEraSwitchYear >= 1936 && s.artEraSwitchYear <= 1949) {
      add('イラスト', `${s.artEraSwitchYear - 1}年までは当時の塗装、${s.artEraSwitchYear}年以降は後の塗装で表示します`);
    }
    if (e.kind === 'ship') {
      add('艦種', e.categoryLabel);
      add('最高速力', s.maxKt ? `${s.maxKt}kt` : '');
      add('巡航速力', s.cruiseKt ? `${s.cruiseKt}kt` : '');
      // 搭載機数は設計・格納庫最大ではなく甲板駐機込み実運用数（2026-12-25 判断7）
      add('搭載機（実運用数）', s.airCap != null ? `${s.airCap}機` : '');
      if (s.armament) {
        add('主兵装', s.armament.main == null ? 'なし（未装備）' : s.armament.main !== 'なし' ? s.armament.main : '');
        add('対空兵装', s.armament.aaGun == null ? 'なし（未装備）' : s.armament.aaGun !== 'なし' ? s.armament.aaGun : '');
        add('機銃', s.armament.mg && s.armament.mg !== 'なし' ? s.armament.mg : '');
        add('魚雷', s.armament.torp == null ? 'なし（未装備）' : s.armament.torp !== 'なし' ? s.armament.torp : '');
        add('爆雷', s.armament.depthCharge && s.armament.depthCharge !== 'なし' ? s.armament.depthCharge : '');
        // 門数・挺数が書かれていない兵装は、艦や時期で増減して固定できないもの
        // （戦時増備の機銃・ポンポン砲等）。数があるものと読み違えないよう明記する
        // （2027-01-01 兵装文面監査。354要素・241艦級が該当）。
        const armAmbiguous = ['main', 'aaGun', 'mg', 'torp', 'depthCharge'].some((f) => {
          const v = s.armament[f];
          if (!v || v.startsWith('なし') || v.startsWith('主砲兼')) return false;
          return v.replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '').split(/[・／、]/)
            .some((seg) => /(砲|機銃|機関砲|魚雷|ポンポン|爆雷|機雷)/.test(seg)
              && !/(門|基|挺|×|個|級|多数|程度|混在|のみ|条)/.test(seg));
        });
        if (armAmbiguous) add('兵装の読み方', '門数・挺数が書かれていない兵装は、艦や時期によって増減します');
      }
      // 1942年中間増備は後段へ吸収されるため、到達値は吸収込みの
      // 合計ヘルパーで出す（2026-12-25 判断1）。
      const aaRefitDelta = window.SolomonShips?.getAaRefitDeltaTotal?.(s, s.refitOptions || []) || 0;
      const aaText = s.aa ? (aaRefitDelta ? `${s.aa}（汎用改装後${s.aa + aaRefitDelta}）` : s.aa) : '0（自衛機銃なし）';
      const aswRefitDelta = (s.refitOptions || []).includes('asw_upgrade')
        ? (window.SolomonShips?.getRefitAswDelta?.('asw_upgrade', s) || 0) : 0;
      // 対潜基礎値は1944年水準の到達値で、実効値は年代で段階化される
      // （2026-12-25 対潜値の年代粒度。正本は ships.js aswValueInYear）。
      // 解禁前の年代値は実在しない性能になるため、解禁年以降の年だけ併記する
      // （監査2026-12-25。キャノン級1942年解禁に1935年値を出さない）。
      const aswUnlockYear = s.catalogYear || s.build?.minYear || 0;
      const aswEraParts = [1935, 1941]
        .filter((y) => y >= aswUnlockYear)
        .map((y) => [y, window.SolomonShips?.aswValueInYear?.(e.key, y, [])])
        .filter(([, v]) => v != null && v !== s.asw)
        .map(([y, v]) => `${y}年${v}`);
      const aswEraNote = (s.asw && aswEraParts.length)
        ? `（${aswEraParts.join('・')}→到達値）` : '';
      const aswRefit1942 = aswRefitDelta
        ? window.SolomonShips?.aswValueInYear?.(e.key, 1942, ['asw_upgrade']) : null;
      const aswText = s.asw
        ? `${s.asw}${aswEraNote}${aswRefitDelta ? `（対潜改装後${s.asw + aswRefitDelta}${aswRefit1942 != null && aswRefit1942 !== s.asw + aswRefitDelta ? `・1942年時点${aswRefit1942}` : ''}）` : ''}`
        : '0';
      // 砲撃力0（砲撤去艦）も明示する（監査2026-12-23）
      add('砲撃力（ゲーム内）', s.gunPower != null ? String(s.gunPower) : '');
      add('魚雷威力（ゲーム内）', s.torpPower != null ? String(s.torpPower) : ''); add('対空（ゲーム内）', aaText); add('対潜（ゲーム内）', aswText); add('輸送能力', s.cargo || '');
      // 電探は艦影・性能と同じ正本（ships.js radarFromYear）の有効年で示す。
      // 対潜・電探強化改装で前倒し／新規装備になる艦級はその旨も併記する
      // （対空・対潜行の「汎用改装後」併記と対称。監査2026-12-24）。
      const radarFromRaw = window.SolomonShips?.radarFromYear?.(e.key, []);
      const radarFrom = radarFromRaw == null ? null : Math.max(radarFromRaw, e.year || radarFromRaw);
      const radarRefitFrom = (s.refitOptions || []).includes('asw_upgrade')
        ? window.SolomonShips?.radarFromYear?.(e.key, ['asw_upgrade']) : null;
      const radarRefitNote = radarRefitFrom != null && radarRefitFrom !== radarFrom
        ? `（対潜・電探強化改装後は${radarRefitFrom}年以降）` : '';
      const radarText = radarFrom == null
        ? (radarRefitNote ? `改装で装備${radarRefitNote}` : 'なし')
        : (s.surfaceRadarNm || s.airRadarNm)
          ? `${s.surfaceRadarNm ? `水上${s.surfaceRadarNm}nm` : ''}${s.surfaceRadarNm && s.airRadarNm ? '・' : ''}${s.airRadarNm ? `対空${s.airRadarNm}nm` : ''}（${radarFrom}年以降有効）${radarRefitNote}`
          : s.role === 'SS'
            ? `${radarFrom}年以降に装備（艦影表示のみ。潜水艦の索敵距離は増えません）${radarRefitNote}`
            : `${radarFrom}年以降に装備（索敵距離は技術・艦隊編成で決まります）${radarRefitNote}`;
      add('電探（ゲーム内）', radarText);
      // 変換型の専用改装は汎用改装後表示に乗らないため別行で出す
      // （香取型の対潜14が図鑑で見えなかった。監査2026-12-23）。
      const convertRefits = (s.refitOptions || [])
        .map((rk) => window.SolomonShips?.REFIT_PRESETS?.[rk])
        .filter((pr) => pr?.convertMap?.[e.key])
        .map((pr) => `${pr.label}（${pr.minYear}年以降→${window.SolomonShips?.SHIP_CLASSES?.[pr.convertMap[e.key]]?.name || pr.convertMap[e.key]}）`);
      if (convertRefits.length) add('専用改装', convertRefits.join('／'));
      // 変換型でない艦級専用改装（レキシントン級1942年改装）も別行で出す
      const dedicatedRefits = (s.refitOptions || [])
        .filter((rk) => rk === 'lexington_aa_refit_1942')
        .map((rk) => {
          const pr = window.SolomonShips?.REFIT_PRESETS?.[rk];
          return pr ? `${pr.label}（${pr.minYear}年以降・工期${pr.days}日・対空16→20、1943年・1944年対空増備の前提）` : rk;
        });
      if (dedicatedRefits.length) add('専用改装', dedicatedRefits.join('／'));
      add('上陸用舟艇搭載', s.landingCraftCap || '');
      if (s.riverine) {
        const deployLabels = { kit: '分解輸送・現地組立（建造時に配備先を選択）',
          coastal: '沿岸自力回航（回航配備も選択可）',
          local: '初期配備専用（新規建造不可）',
          rail: '鉄道輸送（建造時に配備先を選択）' };
        add('河川艦艇の配備方式', s.deployLabel ? `${s.deployLabel}（建造時に配備先を選択）` : (deployLabels[s.riverDeploy] || '分解輸送・現地組立'));
        add('沿岸航行の上限（ゲーム内）', `海路1区間${window.SolomonLogistics.shipCoastalMaxNm(s)}海里まで（河川・渡船は別）`);
      }
      if (s.requisition) {
        add('入手方法', '商船船腹から徴用（新造不可）');
        add('船腹から引き出す量', `${s.requisition.tonnage.toLocaleString()}トン`);
        add('艤装期間（ゲーム内）', `${s.requisition.days}日`);
        add('乗員', s.crewNeed ? `${s.crewNeed}名` : '');
        add('燃料消費の傾向', s.fuelUseMul <= 0.95 ? '少なめ' : s.fuelUseMul >= 1.1 ? '多め' : '標準的');
        if (s.requisition.minYear) add('徴用できる時期', `${s.requisition.minYear}年以降`);
        if (s.requisition.lifetimeCap) add('生涯上限', `${s.requisition.lifetimeCap}隻`);
        if (s.requisition.namePool?.length) add('史実艦名', s.requisition.namePool.join('、'));
        add('艤装費用', `鉄鋼${s.requisition.cost.iron}・セメント${s.requisition.cost.cement}・弾薬${s.requisition.cost.ammo}・熟練工${s.requisition.skilled}`);
        add('徴用条件', `${s.requisition.allowedBaseIds?.length ? 'インド・セイロン・シンガポール方面の指定港（ボンベイ・カラチ・カルカッタ・マドラス・チッタゴン・コロンボ・トリンコマリー・ペナン・シンガポール）の港湾Lv2以上' : '港湾Lv2以上の自軍港'}（同一港で同時2隻まで）。徴用で初期船腹の25%を下回ることはできません。艤装取消で船腹は全額返還、就役後は徴用解除（商船へ返還）で船腹へ戻ります（損傷したままでは返還量が損傷度で割り引かれ、修理後なら満額。屑鉄は戻らず、艦名台帳・生涯枠も回復しません）`);
      }
    } else if (e.kind === 'air') {
      add('機種区分', e.categoryLabel + (s.isSeaplane ? '（水上機）' : ''));
      add('速度（ゲーム内）', s.speedKt ? `${s.speedKt}kt` : '');
      add('行動半径（ゲーム内）', s.rangeNm ? `${s.rangeNm}nm` : '');
      add('空戦能力', s.airCombat || '');
      add('防御', s.defense || '');
      add('爆撃威力', s.bombPower != null ? String(s.bombPower) : '');
      add('索敵能力', s.reconPower || ''); add('雷撃', s.canTorpedo?'可能':'');
    } else {
      add('区分', e.categoryLabel);
      add('対歩兵・陣地攻撃', s.softAttack || '');
      add('対装甲攻撃', s.hardAttack || '');
      add('対空攻撃', s.airAttack != null ? String(s.airAttack) : '');
      add('対艦（沿岸）攻撃', s.coastalAttack || '');
      add('装甲', s.armor != null ? String(s.armor) : '');
      add('防御', s.defense || '');
      add('設営能力', s.buildPower || ''); add('牽引能力', s.towCap||''); add('積載', s.cargo||s.transportCap||'');
      if (s.towWeight != null) add('牽引負担（ゲーム内）', String(s.towWeight));
      if (s.speedMul != null) add('移動倍率（ゲーム内）', String(s.speedMul));
    }
    if (e.kind === 'ship' && s.build) {
      const ukOffmap = {
        uk_empire_tp: '英国本土で新造し東洋へ回航（現地建造不可・船腹からは引き出さない）',
        uk_glen_lsi: '英国本土で改装し東洋へ回航（現地建造不可）',
        uk_dale_tanker: '英国本土枠から東洋へ回航（現地建造不可）',
        uk_lst2: '米国で建造され英国へ供与（本土枠で回航・現地建造不可）',
        uk_lci_l: '米国で建造され英国へ供与（本土枠で回航・現地建造不可）'
      }[e.key];
      if (ukOffmap) add('入手方法', ukOffmap);
    }
    if (e.kind === 'ship') {
      // 建造定義のない変換型艦級（鳳翔延長後・香取型対潜掃討艦等）でも上限は表示する
      const cap = window.SolomonStrategicWorld?.limitedCapOf?.('ship', e.key);
      if (cap && !s.requisition?.lifetimeCap) add(cap.mode === 'holding' ? '同時保有上限' : '生涯上限', `${cap.total}隻`);
    }
    // 入手経路（監査2026-12-31）: 生産窓がある陣営だけ国内生産として出し、
    // 輸入・供与・鹵獲・初期配備のみの陣営は調達方法を明示する。
    // catalogYear（掲載年）と建造解禁年（生産窓・build.minYear）は分ける。
    const kindKey = e.kind === 'ship' ? 'ship' : e.kind === 'air' ? 'aircraft' : 'ground';
    const windowOf = (owner) => window.SolomonStrategicWorld?.getProductionWindow?.(kindKey, e.key, owner) || null;
    const ownerWindows = (e.owners || []).map((owner) => ({ owner, entry: windowOf(owner) }));
    const producible = ownerWindows.filter((x) => x.entry && !x.entry.noNewBuild);
    const noNewBuildAll = Boolean(s.build) && ownerWindows.length > 0
      && ownerWindows.every((x) => x.entry?.noNewBuild);
    const refitOnlyNoBuild = e.kind === 'ship' && !s.build && Object.values(window.SolomonShips?.REFIT_PRESETS || {})
      .some((pr) => pr.convertMap && Object.values(pr.convertMap).includes(e.key));
    const catalogYear = s.catalogYear || s.build?.catalogYear || null;
    const buildYear = producible.length ? Math.min(...producible.map((x) => x.entry.minYear))
      : (s.build?.minYear || null);
    if (!s.build && refitOnlyNoBuild) add('新規建造', 'できません（改装でのみ到達）');
    else if (!s.build && !s.requisition) add('入手方法', '新規建造・生産はできません（既存の艦・装備、改装、イベント等でのみ登場）');
    if (catalogYear && buildYear && catalogYear !== buildYear) {
      add('登場・掲載年（ゲーム内）', catalogYear <= 1935 ? '1935年以前' : `${catalogYear}年`);
    }
    if (producible.length) {
      add('建造・生産解禁年（ゲーム内）', buildYear <= 1935 ? '1935年以前' : `${buildYear}年`);
      if (s.build?.dev || s.build?.reqTech) add('開発前提', '要開発（技術・戦訓画面で開発が必要）');
    } else if (!s.build || noNewBuildAll) {
      add('登場・掲載年（ゲーム内）', e.year ? (e.year <= 1935 ? '1935年以前' : `${e.year}年`) : '初期配備・既存装備');
    }
    // 生産窓のない陣営（輸入・供与・鹵獲・初期配備のみ）の入手方法
    const proc = s.procurement || null;
    const procModeLabel = { domestic: '国内生産・組立', import: '輸入購入', aid: '外国供与', capture: '鹵獲' };
    const fmtYM = (ym) => Array.isArray(ym) ? `${ym[0]}年${ym[1] ? `${ym[1]}月` : ''}` : '';
    const supplyOwners = ownerWindows.filter((x) => !x.entry || x.entry.noNewBuild);
    if (s.build && supplyOwners.length && producible.length && !noNewBuildAll) {
      const parts = supplyOwners.map(({ owner }) => {
        const pr = proc && (!proc.owner || proc.owner === owner) ? proc : null;
        if (pr && pr.mode !== 'domestic') {
          const period = pr.from ? `（${fmtYM(pr.from)}${pr.until ? `〜${fmtYM(pr.until)}` : '以降'}）` : '';
          const capText = pr.totalCap ? `・総数上限${pr.totalCap}` : '';
          return `${ownerLabel(owner)}：${procModeLabel[pr.mode] || pr.mode}${pr.supplier ? `（${pr.supplier}）` : ''}${period}${capText}・国内生産不可`;
        }
        if ((s.supplyOnlyOwners || []).includes(owner)) {
          return `${ownerLabel(owner)}：新規生産はできません（初期配備・供与のみ）`;
        }
        return `${ownerLabel(owner)}：国内生産不可`;
      });
      add('入手方法', parts.join('／'));
    } else if (s.build && !producible.length && !noNewBuildAll) {
      // 全陣営とも生産窓なし（th_hawk_2・輸入品等）
      const pr = proc;
      if (pr && pr.mode !== 'domestic') {
        const period = pr.from ? `（${fmtYM(pr.from)}${pr.until ? `〜${fmtYM(pr.until)}` : '以降'}）` : '';
        add('入手方法', `${procModeLabel[pr.mode] || pr.mode}${pr.supplier ? `（${pr.supplier}）` : ''}${period}${pr.totalCap ? `・総数上限${pr.totalCap}` : ''}・国内生産不可`);
      } else if ((s.supplyOnlyOwners || []).length) {
        add('入手方法', '新規生産はできません（初期配備・供与のみ）');
      }
      if (s.build.maxYear || s.build.successorKey) {
        const succName = s.build.successorKey
          ? (e.kind === 'ship' ? window.SolomonShips?.SHIP_CLASSES?.[s.build.successorKey]?.name
            : e.kind === 'air' ? window.SolomonAircraft?.AIRCRAFT_TYPES?.[s.build.successorKey]?.name
            : window.SolomonGround?.GROUND_WEAPON_TYPES?.[s.build.successorKey]?.name) : null;
        add('調達・配備の区切り', `${s.build.maxYear ? (s.build.maxYear < 1949 ? `${s.build.maxYear}年まで` : '終了予定なし') : ''}${succName ? `${s.build.maxYear ? '／' : ''}次期型（開発系譜）：${succName}` : ''}`);
      }
    }
    // 生産・建造終了年と次期型。既存装備の使用・修理・改装は終了後も可能。
    {
      const entries = ownerWindows.filter((x) => x.entry);
      if (!entries.length) {
        const entry = windowOf(null);
        if (entry) entries.push({ owner: null, entry });
      }
      const windowLabel = (entry) => {
        const successorName = entry.successorKey
          ? (e.kind === 'ship' ? window.SolomonShips?.SHIP_CLASSES?.[entry.successorKey]?.name
            : e.kind === 'air' ? window.SolomonAircraft?.AIRCRAFT_TYPES?.[entry.successorKey]?.name
            : window.SolomonGround?.GROUND_WEAPON_TYPES?.[entry.successorKey]?.name) : null;
        return entry.maxYear < 1949 ? `${entry.minYear}〜${entry.maxYear}年${successorName ? `／次期型（開発系譜）：${successorName}` : ''}`
          : `${entry.minYear}年〜（終了予定なし）${successorName ? `／次期型（開発系譜）：${successorName}` : ''}`;
      };
      const distinct = [...new Map(entries.map((x) => [
        `${x.entry.minYear}-${x.entry.maxYear}-${x.entry.successorKey || ''}-${x.entry.noNewBuild ? 1 : 0}`, x])).values()];
      const mixedSupply = supplyOwners.length > 0 && producible.length > 0;
      if (entries.length && entries.every((x) => x.entry.noNewBuild)) {
        add('新規建造', entries.every((x) => x.entry.refitOnly)
          ? 'できません（改装でのみ到達）'
          : 'できません（既存の固有艦・戦域到着艦）');
      } else if (distinct.length === 1 && !mixedSupply && Number.isFinite(distinct[0].entry.maxYear)) {
        add(e.kind === 'ship' ? '建造可能年（ゲーム内）' : '生産可能年（ゲーム内）', windowLabel(distinct[0].entry));
      } else if (entries.length) {
        add(e.kind === 'ship' ? '建造可能年（ゲーム内）' : '生産可能年（ゲーム内）',
          entries.filter((x) => Number.isFinite(x.entry.maxYear))
            .map((x) => `${x.owner ? `${ownerLabel(x.owner)}：` : ''}${x.entry.refitOnly ? '改装でのみ到達' : x.entry.noNewBuild ? '新規建造不可' : windowLabel(x.entry)}`).join('／'));
      }
    }
    if (s.build?.buildDays && producible.length) {
      const catalogDays = e.kind === 'ship'
        ? window.SolomonStrategicWorld?.SHIP_BUILD_CATALOG?.find((c) => c.classKey === e.key)?.buildDays : null;
      add('生産・建造期間（ゲーム内）', `${catalogDays || s.build.buildDays}日${s.build.lotSize ? `／${s.build.lotSize}単位ロット` : ''}${['uk_empire_tp','uk_glen_lsi','uk_dale_tanker','uk_lst2','uk_lci_l'].includes(e.key) ? '＋東洋への回航' : ''}`);
    }
    return rows;
  }

  function detailHtml(e, opts = {}) {
    if (!e) return '<div class="wiki-empty">兵器を選んでください。</div>';
    let art = '';
    // 登録済みイラストがあれば通常絵を表示する（図鑑は通常絵のみ）。
    // 読み込みに失敗したら現行表示（艦艇SVG／絵なし）へ戻すため、
    // 艦艇はSVGを隠して併記しておく。
    const artManifest = window.SolomonWeaponArtManifest;
    // 年代絵がある兵器は現在のゲーム年で切り替える
    // （年が未指定・異常値なら通常絵）。
    const artVariant = artManifest?.normalVariantForYear?.(
      e.kind, e.key, opts.year, e.spec?.artEraSwitchYear) || 'normal';
    const artPath = artManifest?.path?.(e.kind, e.key, artVariant) || null;
    if (artPath) {
      // イラストの注意書きは各詳細に繰り返さず、wiki「識別図譜」項目に置く。
      // 寸法を属性で渡し、画像本来の縦横比で枠を予約する
      // （固定枠との比率違いで上下帯が出たり、読み込みでずれたりしない）。
      const artSize = artManifest?.size?.(e.kind, e.key, artVariant);
      const sizeAttrs = artSize ? ` width="${artSize[0]}" height="${artSize[1]}"` : '';
      // 年代絵の読み込みに失敗したら通常絵へ落とし、それも失敗したら
      // 現行表示（艦艇SVG／絵なし）へ戻す。
      const normalPath = artVariant === 'era'
        ? artManifest?.path?.(e.kind, e.key, 'normal') : null;
      const eraFallback = normalPath
        ? `if(!this.dataset.artFallback){this.dataset.artFallback='1';this.alt='${esc(e.name)}のイラスト';this.src='${normalPath}';}else{`
        : '';
      const eraFallbackEnd = normalPath ? '}' : '';
      art = `<div class="enc-art enc-art-${e.kind}"><img src="${artPath}" alt="${esc(e.name)}のイラスト${artVariant === 'era' ? '（当時の姿）' : ''}" loading="lazy" decoding="async"${sizeAttrs}`
        + ` onerror="${eraFallback}var p=this.parentNode;p.style.display='none';var n=p.nextElementSibling;if(n&&n.classList.contains('enc-art-fallback'))n.style.display='block';${eraFallbackEnd}"`
        + ` onload="if(!this.naturalWidth)this.onerror();"></div>`;
    }
    if (e.kind === 'ship') {
      try {
        // 兵器図鑑は単艦表示なので詳細モード。識別図譜と同じ共通入口
        // （layout変換＋profile）を通し、姿を食い違わせない。
        // 電探は掲載年で切り替え、掲載年の姿であることを明示する。
        const artYear = e.year || 1935;
        const artYearLabel = !e.year ? '初期配備（1935年）'
          : e.year <= 1935 ? '1935年以前（掲載年）' : `${e.year}年（掲載年）`;
        const ui = window.SolomonTacticalUI;
        const svg = ui?.buildShipArt
          ? ui.buildShipArt(e.spec.layout || 'dd', e.key, { year: artYear, detail: 'full', className: e.name })
          : window.SolomonShipParametricArt?.renderSvg(e.spec.layout || 'dd', e.key, { spec: e.spec, year: artYear, detail: 'full' });
        if (svg) art += `<div class="enc-art${artPath ? ' enc-art-fallback" style="display:none' : ''}">${svg}`
          + `<div class="enc-art-caption">艦影は${artYearLabel}の姿です。電探などの装備は年代によって変わります（識別図譜では登録イラスト通常絵、未登録・敵Lv1・Lv2では表示年代の艦影になります）。</div></div>`;
      } catch (err) { if (!artPath) art = ''; }
    }
    const rows = specRows(e).map(([k, v]) => `<div class="enc-spec-row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
    const episode = e.episode
      ? `<h4>史実エピソード</h4><p>${esc(e.episode)}</p>`
      : '';
    return `<article class="wiki-entry enc-detail">
      <h3>${esc(e.name)}<span class="wiki-entry-cat">${esc(ownersLabel(e.owners))}／${esc(e.categoryLabel)}${e.year ? `／${e.year<=1935?'1935年以前':e.year+'年'}` : '／初期配備'}</span></h3>
      ${art}
      ${e.desc ? `<p class="enc-lead">${esc(e.desc)}</p>` : ''}
      ${episode}
      <h4>性能（ゲーム内）</h4><div class="enc-specs">${rows}</div>
    </article>`;
  }

  const LIST_LIMIT = 400;
  function listHtml(list, selectedKey, limit) { const lim=limit||LIST_LIMIT;
    if (!list.length) return '<div class="wiki-empty">該当する兵器がありません。条件を変えてください。</div>';
    let shown = list.slice(0, lim);
    const selIdx = list.findIndex((e) => `${e.kind}:${e.key}` === selectedKey);
    if (selIdx >= lim) shown = shown.concat(list[selIdx]);
    const more = list.length > lim
      ? `<button type="button" class="wiki-toc-item" id="enc-more">さらに表示（${lim}／全${list.length}件）</button>` : '';
    return shown.map((e) =>
      `<button type="button" class="wiki-toc-item enc-item ${`${e.kind}:${e.key}` === selectedKey ? 'active' : ''}" data-enc-key="${esc(e.kind)}:${esc(e.key)}">${esc(e.name)}<span class="enc-item-meta">${esc(ownersLabel(e.owners))}／${esc(e.categoryLabel)}${e.year ? `／${e.year <= 1935 ? '1935年以前' : e.year + '年'}` : ''}</span></button>`).join('') + more;
  }
  function chipsHtml(st) {
    return KINDS.map(([id, label]) =>
      `<button type="button" class="wiki-chip ${(!st.kind || st.kind === 'all' ? id === 'all' : st.kind === id) ? 'active' : ''}" data-enc-kind="${esc(id)}">${esc(label)}</button>`).join('');
  }
  function selectHtml(id, label, options, value) {
    // options の要素は [値, 表示名] か、見出し付きの
    // { label, options: [[値, 表示名], ...] }（label が null なら見出しなし）。
    const optionHtml = ([v, l]) =>
      `<option value="${esc(v)}" ${String(value || 'all') === String(v) ? 'selected' : ''}>${esc(l)}</option>`;
    return `<select id="${id}" class="enc-select" aria-label="${esc(label)}">${options.map((item) =>
      Array.isArray(item) ? optionHtml(item)
        : item.label
          ? `<optgroup label="${esc(item.label)}">${item.options.map(optionHtml).join('')}</optgroup>`
          : item.options.map(optionHtml).join('')).join('')}</select>`;
  }
  function filtersHtml(st) {
    const owners = [['all', '陣営：すべて']].concat(ownerOptions().map((o) => [o, ownerLabel(o)]));
    const cats = [['all', '種別：すべて']].concat(categoryGroups(st.kind));
    return selectHtml('enc-owner', '陣営で絞り込む', owners, st.owner)
      + selectHtml('enc-category', '種別で絞り込む', cats, st.category)
      + selectHtml('enc-year', '年代で絞り込む', YEAR_BANDS, st.yearBand)
      + selectHtml('enc-sort', '並び順', [['year', '年代順'], ['name', '名前順']], st.sort || 'year');
  }
  function renderHtml(state) {
    const st = state || {};
    const list = filterEntries(st);
    const selected = list.find((e) => `${e.kind}:${e.key}` === st.selected) || list[0] || null;
    return `<div class="wiki-tools"><input type="search" id="enc-search" placeholder="兵器名・特徴で検索（例：零戦 空母 戦車）" value="${esc(st.query || '')}" aria-label="兵器図鑑検索"><div class="wiki-count" id="enc-count">${list.length}件</div></div>`
      + `<div class="wiki-chips" id="enc-chips">${chipsHtml(st)}</div>`
      + `<div class="enc-filters" id="enc-filters">${filtersHtml(st)}</div>`
      + `<div class="wiki-layout"><nav class="wiki-toc" id="enc-list" aria-label="兵器一覧">${listHtml(list, selected ? `${selected.kind}:${selected.key}` : '', st.listLimit)}</nav>`
      + `<div class="wiki-body" id="enc-detail">${detailHtml(selected, { year: st.year })}</div></div>`;
  }

  let encState = { query: '', kind: 'all', owner: 'all', category: 'all', yearBand: 'all', sort: 'year', selected: '' };
  function updateResults() {
    const list = filterEntries(encState);
    const selected = list.find((e) => `${e.kind}:${e.key}` === encState.selected) || list[0] || null;
    if (selected) encState.selected = `${selected.kind}:${selected.key}`;
    const count = document.getElementById('enc-count');
    if (count) count.textContent = `${list.length}件`;
    const chips = document.getElementById('enc-chips');
    if (chips) {
      chips.innerHTML = chipsHtml(encState);
      chips.querySelectorAll('[data-enc-kind]').forEach((el) => el.addEventListener('click', () => {
        encState.kind = el.dataset.encKind; encState.category = 'all'; encState.selected = ''; encState.listLimit = 400; updateResults();
      }));
    }
    const filters = document.getElementById('enc-filters');
    if (filters) {
      filters.innerHTML = filtersHtml(encState);
      const bind = (id, prop) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', () => { encState[prop] = el.value; encState.selected = ''; encState.listLimit = 400; updateResults(); });
      };
      bind('enc-owner', 'owner'); bind('enc-category', 'category');
      bind('enc-year', 'yearBand'); bind('enc-sort', 'sort');
    }
    const listEl = document.getElementById('enc-list');
    if (listEl) {
      listEl.innerHTML = listHtml(list, selected ? `${selected.kind}:${selected.key}` : '', encState.listLimit);
      const moreBtn=document.getElementById('enc-more'); if(moreBtn) moreBtn.addEventListener('click',()=>{encState.listLimit=(encState.listLimit||400)+400;updateResults();});
      listEl.querySelectorAll('[data-enc-key]').forEach((el) => el.addEventListener('click', () => {
        encState.selected = el.dataset.encKey; updateResults();
        const detail = document.getElementById('enc-detail');
        if (detail) detail.scrollTop = 0;
      }));
    }
    const detail = document.getElementById('enc-detail');
    if (detail) detail.innerHTML = detailHtml(selected, { year: encState.year });
  }
  function paint() {
    const body = document.getElementById('encyclopedia-modal-body');
    if (!body) return;
    let search = document.getElementById('enc-search');
    if (!search || !body.contains(search)) {
      body.innerHTML = renderHtml(encState);
      search = document.getElementById('enc-search');
      if (search) search.addEventListener('input', () => { encState.query = search.value; encState.selected = ''; encState.listLimit = 400; updateResults(); });
    } else if (search.value !== encState.query) {
      search.value = encState.query;
    }
    updateResults();
  }
  function openEncyclopedia(kind, selected, year) {
    encState = { query: '', kind: kind || 'all', owner: 'all', category: 'all', yearBand: 'all', sort: 'year', selected: selected || '', listLimit: 400, year };
    paint();
    const modal = document.getElementById('encyclopedia-modal');
    if (modal) modal.classList.add('open');
  }
  window.SolomonWeaponEncyclopedia = { collectEntries, filterEntries, categoryGroups, renderHtml, detailHtml, openEncyclopedia };
})();
