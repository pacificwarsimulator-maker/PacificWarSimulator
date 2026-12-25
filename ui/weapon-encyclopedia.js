// 兵器図鑑（ゲーム外の読み物）。識別図譜の年代ゲートとは別に、全兵器を閲覧できる。
// 解説はカタログの note / traitLabel とゲーム内性能から生成し、
// 主要兵器には ui/weapon-episodes.js の史実エピソードを添える。
(function() {
  const OWNER_LABELS = {
    JP: '日本', US: '米国', UK: '英国', NL: '蘭印（オランダ）', FR: '仏印（フランス）',
    AU: '豪州', TH: 'タイ', CN: '中華民国', CCP: '中国共産党軍', SU: 'ソ連',
    DE: 'ドイツ', IT: 'イタリア', MAN: '満州国', BOTH: '各国共通'
  };
  const AIR_CATEGORIES = {
    fighter: '戦闘機', diveBomber: '急降下爆撃機', torpedoBomber: '雷撃機・攻撃機',
    levelBomber: '爆撃機', recon: '偵察機'
  };
  const GROUND_CATEGORIES = {
    infantryWeapon: '歩兵火器', artillery: '砲兵', coastalArtillery: '沿岸砲',
    armor: '機甲（戦車・装甲車）', antiAir: '対空火器', logistics: '輜重・輸送',
    heavyMachinery: '重機・工兵器材', landingCraft: '上陸用舟艇'
  };
  const KINDS = [['all', 'すべて'], ['ship', '艦艇'], ['air', '航空機'], ['ground', '陸上装備']];
  // 種別ドロップダウンの並び（2026-12-21）。五十音順に混ぜず、大分類の
  // 見出し＋役割順にする。ここに無い新しい種別は末尾の「その他」へ
  // 五十音順で自動追加され、一覧から消えない。
  const CATEGORY_ORDER = {
    ship: ['CV', 'CVL', 'CVE', 'BB', 'CA', 'CL', 'DD', 'DE', 'SS', 'PB',
      'CS', 'AV', 'AS', 'AR', 'AO', 'AF', 'AMC', 'APD', 'LSV', 'TP'],
    air: ['fighter', 'diveBomber', 'torpedoBomber', 'levelBomber', 'recon'],
    ground: ['armor', 'artillery', 'coastalArtillery', 'antiAir', 'infantryWeapon',
      'landingCraft', 'heavyMachinery', 'logistics']
  };
  // 大分類チップで絞ったときの小見出し（航空機は5種別だけなので見出しなし）。
  const CATEGORY_SUBGROUPS = {
    ship: [
      ['主力艦', ['CV', 'CVL', 'CVE', 'BB', 'CA', 'CL']],
      ['駆逐・護衛・潜水', ['DD', 'DE', 'SS', 'PB']],
      ['補助・輸送', ['CS', 'AV', 'AS', 'AR', 'AO', 'AF', 'AMC', 'APD', 'LSV', 'TP']]
    ],
    ground: [
      ['戦闘装備', ['armor', 'artillery', 'coastalArtillery', 'antiAir', 'infantryWeapon']],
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
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const ownerLabel = (o) => OWNER_LABELS[o] || o || '不明';
  const ownersOf = (spec) => (spec.owners && spec.owners.length ? spec.owners : [spec.owner || 'BOTH']);
  const yearOf = (spec) => spec.catalogYear || (spec.build && (spec.build.catalogYear || spec.build.minYear)) || null;

  function shipCommentary(spec, roleName) {
    const bits = [];
    if (spec.maxKt >= 33) bits.push(`最高速力${spec.maxKt}ktは艦隊随伴でも置いていかれない俊足です`);
    else if (spec.maxKt >= 28) bits.push(`最高速力${spec.maxKt}ktで、機動部隊や巡洋艦戦隊の速力に追随できます`);
    else if (spec.maxKt && spec.maxKt <= 18) bits.push(`速力は${spec.maxKt}ktと控えめで、護衛や後方任務が主戦場になります`);
    if (spec.airCap >= 60) bits.push(`搭載機${spec.airCap}機級の航空戦力がこの艦の本当の主砲です`);
    else if (spec.airCap >= 20) bits.push(`航空機を${spec.airCap}機まで運用できます`);
    else if (spec.airCap > 0 && spec.role === 'LSV') bits.push(`搭載機${spec.airCap}機級の航空運用と上陸用舟艇の発進を両立させる陸軍特殊船です`);
    else if (spec.airCap > 0) bits.push(`水上偵察機などを${spec.airCap}機まで搭載し、索敵に使えます`);
    if (spec.gunPower >= 60) bits.push('砲撃力は艦隊決戦の切り札級で、敵主力艦と正面から撃ち合えます');
    else if (spec.gunPower >= 25) bits.push('砲撃力は巡洋艦戦で頼りになる水準です');
    if (spec.torpPower >= 30) bits.push('魚雷攻撃の威力が高く、夜戦で一発逆転を狙えます');
    if (spec.aa >= 20) bits.push('対空火力も厚く、艦隊の防空の要になります');
    if (spec.asw >= 8) bits.push('対潜能力が高く、船団護衛で真価を発揮します');
    if (spec.cargo >= 10) bits.push(`輸送能力${spec.cargo}を持ち、補給と上陸作戦を支えます`);
    if (!bits.length) bits.push(`${roleName}として艦隊の脇を固める存在です`);
    return bits.join('。') + '。';
  }
  function airCommentary(spec) {
    const bits = [];
    if (spec.speedKt >= 300) bits.push(spec.category==='fighter'?`ゲーム内速度${spec.speedKt}kt級は同時代の戦闘機と渡り合える高速です`:`ゲーム内速度${spec.speedKt}kt級の高速を活かす機体です`);
    else if (spec.speedKt >= 220) bits.push(`ゲーム内速度${spec.speedKt}ktは時代相応で、運用と数で勝負します`);
    else if (spec.speedKt) bits.push(`ゲーム内速度${spec.speedKt}kt級と低速で、敵戦闘機のいない空域での運用が前提です`);
    if (spec.rangeNm >= 900) bits.push(`行動半径${spec.rangeNm}nmの長距離性能が最大の武器です`);
    else if (spec.rangeNm >= 500) bits.push(`行動半径${spec.rangeNm}nmで、基地・空母から広い海域へ届きます`);
    if (spec.airCombat >= 35) bits.push('空戦能力は第一線級で、制空権争いの主役になれます');
    if (spec.canTorpedo) bits.push('魚雷を抱えて敵艦へ肉薄する雷撃が可能です');
    if (spec.bombPower >= 25) bits.push('爆弾の威力が大きく、艦艇にも基地にも痛打を与えます');
    if (spec.canRecon && spec.reconPower >= 8) bits.push('索敵能力が高く、敵艦隊を先に見つける目になります');
    if (spec.isSeaplane) bits.push('水上機なので、飛行場のない泊地や艦上からでも運用できます');
    if (!bits.length) bits.push('地味でも航空戦を下支えする機体です');
    return bits.join('。') + '。';
  }
  function groundCommentary(spec) {
    const catBits={artillery:'砲撃で敵陣地と部隊を削る火力支援の要です',armor:'装甲と機動力を活かして突破口を広げる役割を担います',antiAir:'味方部隊と拠点を空襲から守る対空火器です',landingCraft:'兵員や物資を浜辺へ運ぶ上陸作戦の足です',infantryWeapon:'歩兵部隊の基本火力を担います',logistics:'部隊の移動と補給を支えます',coastalArtillery:'沿岸から接近する敵艦隊を迎え撃ちます',heavyMachinery:'陣地や飛行場の設営を支えます'};
    const bits = [];
    // 沿岸砲の対装甲値は艦艇への打撃を表すため、対戦車・攻勢支援の定型文は出さない
    if (spec.category !== 'coastalArtillery') {
      if (spec.hardAttack >= 18) bits.push('対戦車・対装甲の打撃力が大きく、機甲部隊の天敵です');
      else if (spec.hardAttack >= 8) bits.push('装甲目標にもある程度通用します');
      if (spec.softAttack >= 12) bits.push('歩兵・陣地への制圧力が強く、攻勢の火力支援を担います');
    }
    if (spec.airAttack >= 8) bits.push('対空射撃で味方部隊と拠点を空襲から守ります');
    if (spec.coastalAttack >= 10) bits.push('沿岸砲として、接近する敵艦隊へ重い一撃を与えます');
    if (spec.armor >= 8) bits.push('装甲が厚く、敵火器の多くをはね返しながら前進できます');
    if (spec.buildPower >= 12) bits.push('設営・工事能力が高く、飛行場や陣地を短期間で作り上げます');
    if (spec.towCap > 0) bits.push('砲の牽引や物資輸送で部隊の足回りを支えます');
    if (spec.needsEmplacement) bits.push('展開に時間がかかるため、防御陣地で待ち構える使い方が向いています');
    if (!bits.length) bits.push(catBits[spec.category]||'部隊の日常と戦闘を支える基本装備です');
    return bits.join('。') + '。';
  }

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
        year: yearOf(spec), desc: spec.note || '', commentary: shipCommentary(spec, roleName),
        episode: episodes[key] || '', spec
      });
    }
    const aircraft = window.SolomonAircraft?.AIRCRAFT_TYPES || {};
    for (const [key, spec] of Object.entries(aircraft)) {
      entries.push({
        kind: 'air', key, name: spec.name || key, short: spec.short || spec.name || key,
        owners: ownersOf(spec), category: spec.category || '',
        categoryLabel: AIR_CATEGORIES[spec.category] || spec.category || '航空機',
        year: yearOf(spec), desc: spec.traitLabel || '', commentary: airCommentary(spec),
        episode: episodes[key] || '', spec
      });
    }
    const ground = window.SolomonGround?.GROUND_WEAPON_TYPES || {};
    for (const [key, spec] of Object.entries(ground)) {
      entries.push({
        kind: 'ground', key, name: spec.name || key, short: spec.name || key,
        owners: ownersOf(spec), category: spec.category || '',
        categoryLabel: GROUND_CATEGORIES[spec.category] || spec.category || '陸上装備',
        year: yearOf(spec), desc: spec.note || '', commentary: groundCommentary(spec),
        episode: episodes[key] || '', spec
      });
    }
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
    const norm=(x)=>String(x||'').replace(/[Ａ-Ｚａ-ｚ０-９]/g,(c)=>String.fromCharCode(c.charCodeAt(0)-0xfee0)).toLowerCase();
    const terms = norm(st.query).split(/[\s\u3000]+/).filter(Boolean).map((t)=>ALIAS[t]||t);
    const list = collectEntries().filter((e) =>
      (!st.kind || st.kind === 'all' || e.kind === st.kind)
      && (!st.owner || st.owner === 'all' || e.owners.includes(st.owner))
      && (!st.category || st.category === 'all' || e.category === st.category)
      && inYearBand(e.year, st.yearBand)
      && terms.every((t) => `${e.name} ${e.short} ${e.categoryLabel} ${e.owners.map(ownerLabel).join(' ')} ${e.desc} ${e.commentary} ${e.episode} ${e.year||''}`.toLowerCase().includes(t)));
    const byName = (a, b) => a.name.localeCompare(b.name, 'ja', {numeric:true});
    if (terms.length) { const score=(e)=>terms.reduce((n,t)=>n+(e.name.toLowerCase().includes(t)?10:e.short.toLowerCase().includes(t)?6:e.desc.toLowerCase().includes(t)?2:0),0); list.sort((a,b)=>score(b)-score(a)||byName(a,b)); }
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
    if (e.kind === 'ship') {
      add('艦種', e.categoryLabel);
      add('最高速力', s.maxKt ? `${s.maxKt}kt` : '');
      add('巡航速力', s.cruiseKt ? `${s.cruiseKt}kt` : '');
      add('搭載機', s.airCap ? `${s.airCap}機` : '');
      if (s.armament) {
        add('主兵装', s.armament.main !== 'なし' ? s.armament.main : '');
        add('対空兵装', s.armament.aaGun !== 'なし' ? s.armament.aaGun : '');
        add('機銃', s.armament.mg && s.armament.mg !== 'なし' ? s.armament.mg : '');
        add('魚雷', s.armament.torp !== 'なし' ? s.armament.torp : '');
      }
      const aaRefitDelta = (s.refitOptions || [])
        .filter((rk) => ['aa_1943', 'aa_1944', 'asw_upgrade', 'aa_defense', 'apd_transport'].includes(rk))
        .reduce((sum, rk) => sum + (window.SolomonShips?.getRefitAaDelta?.(rk, s) || 0), 0);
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
        : '';
      // 砲撃力0（砲撤去艦）も明示する（監査2026-12-23）
      add('砲撃力（ゲーム内）', s.gunPower != null ? String(s.gunPower) : '');
      add('魚雷威力（ゲーム内）', s.torpPower||''); add('対空（ゲーム内）', aaText); add('対潜（ゲーム内）', aswText); add('輸送能力', s.cargo || '');
      // 電探は艦影・性能と同じ正本（ships.js radarFromYear）の有効年で示す。
      // 対潜・電探強化改装で前倒し／新規装備になる艦級はその旨も併記する
      // （対空・対潜行の「汎用改装後」併記と対称。監査2026-12-24）。
      const radarFrom = window.SolomonShips?.radarFromYear?.(e.key, []);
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
      add('上陸用舟艇搭載', s.landingCraftCap || '');
      if (s.riverine) {
        const deployLabels = { kit: '分解輸送・現地組立（建造時に配備先を選択）',
          coastal: '沿岸自力回航（回航配備も選択可）',
          local: '初期配備専用（新規建造不可）',
          rail: '鉄道輸送（建造時に配備先を選択）' };
        add('河川艦艇の配備方式', s.deployLabel ? `${s.deployLabel}（建造時に配備先を選択）` : (deployLabels[s.riverDeploy] || '分解輸送・現地組立'));
        add('沿岸航行の上限（ゲーム内）', `海路1区間${s.coastalMaxNm || 300}海里まで（河川・渡船は別）`);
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
        add('徴用条件', '港湾Lv2以上の自軍港（同一港で同時2隻まで）。艤装取消で船腹は全額返還、除籍でも船腹へ戻る（屑鉄は戻らない）');
      }
    } else if (e.kind === 'air') {
      add('機種区分', e.categoryLabel + (s.isSeaplane ? '（水上機）' : ''));
      add('速度（ゲーム内）', s.speedKt ? `${s.speedKt}kt` : '');
      add('行動半径（ゲーム内）', s.rangeNm ? `${s.rangeNm}nm` : '');
      add('空戦能力', s.airCombat || '');
      add('防御', s.defense || '');
      add('爆撃威力', s.bombPower || '');
      add('索敵能力', s.reconPower || ''); add('雷撃', s.canTorpedo?'可能':'');
    } else {
      add('区分', e.categoryLabel);
      add('対歩兵・陣地攻撃', s.softAttack || '');
      add('対装甲攻撃', s.hardAttack || '');
      add('対空攻撃', s.airAttack || '');
      add('対艦（沿岸）攻撃', s.coastalAttack || '');
      add('装甲', s.armor || '');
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
      if (cap) add(cap.mode === 'holding' ? '同時保有上限' : '生涯上限', `${cap.total}隻`);
    }
    // 新規建造不可の固有艦（noNewBuild）は建造期間・解禁年を出さない（監査2026-12-23）。
    const noNewBuildAll = Boolean(s.build) && (e.owners || []).length > 0 && (e.owners || []).every((owner) =>
      window.SolomonStrategicWorld?.getProductionWindow?.(e.kind === 'ship' ? 'ship' : e.kind === 'air' ? 'aircraft' : 'ground', e.key, owner)?.noNewBuild);
    // 建造定義のない変換先艦級（長門③・金剛③・鳳翔延長後等）も改装専用と明記する（監査2026-12-24）
    const refitOnlyNoBuild = e.kind === 'ship' && !s.build && Object.values(window.SolomonShips?.REFIT_PRESETS || {})
      .some((p) => p.convertMap && Object.values(p.convertMap).includes(e.key));
    if (!s.build && refitOnlyNoBuild) add('新規建造', 'できません（改装でのみ到達）');
    else if (!s.build) add('入手方法', '新規建造・生産はできません（既存の艦・装備、改装、イベント等でのみ登場）');
    add(s.build && !noNewBuildAll ? '建造・生産解禁年（ゲーム内）' : '登場・掲載年（ゲーム内）', e.year ? (e.year<=1935?'1935年以前':`${e.year}年`) : '初期配備・既存装備'); if(!noNewBuildAll && (s.build?.dev||s.build?.reqTech)) add('開発前提','要開発（技術・戦訓画面で開発が必要）'); // 改装専用艦級は改装に開発前提なし（2026-12-23改装第1段階）
    // 生産・建造終了年と後継（2026-12-21）。既存装備の使用・修理・改装は終了後も可能。
    {
      const kindKey = e.kind === 'ship' ? 'ship' : e.kind === 'air' ? 'aircraft' : 'ground';
      // 複数陣営で期間が違う型（ホークIIIの中華民国組立とタイ等）は陣営別に出す。
      const entries = (e.owners || []).map((owner) => ({ owner,
        entry: window.SolomonStrategicWorld?.getProductionWindow?.(kindKey, e.key, owner) }))
        .filter((x) => x.entry);
      if (!entries.length) {
        const entry = window.SolomonStrategicWorld?.getProductionWindow?.(kindKey, e.key, null);
        if (entry) entries.push({ owner: null, entry });
      }
      const windowLabel = (entry) => {
        const successorName = entry.successorKey
          ? (e.kind === 'ship' ? window.SolomonShips?.SHIP_CLASSES?.[entry.successorKey]?.name
            : e.kind === 'air' ? window.SolomonAircraft?.AIRCRAFT_TYPES?.[entry.successorKey]?.name
            : window.SolomonGround?.GROUND_WEAPON_TYPES?.[entry.successorKey]?.name) : null;
        return entry.maxYear < 1949 ? `${entry.minYear}〜${entry.maxYear}年${successorName ? `／後継：${successorName}` : ''}`
          : `${entry.minYear}年〜（終了予定なし）${successorName ? `／後継：${successorName}` : ''}`;
      };
      const distinct = [...new Map(entries.map((x) => [
        `${x.entry.minYear}-${x.entry.maxYear}-${x.entry.successorKey || ''}-${x.entry.noNewBuild ? 1 : 0}`, x])).values()];
      if (entries.length && entries.every((x) => x.entry.noNewBuild)) {
        // 改装専用艦級（2026-12-23 改装経路第1段階）は固有艦と区別する
        add('新規建造', entries.every((x) => x.entry.refitOnly)
          ? 'できません（改装でのみ到達）'
          : 'できません（既存の固有艦・戦域到着艦）');
      } else if (distinct.length === 1 && Number.isFinite(distinct[0].entry.maxYear)) {
        add(e.kind === 'ship' ? '建造可能年（ゲーム内）' : '生産可能年（ゲーム内）', windowLabel(distinct[0].entry));
      } else if (distinct.length > 1) {
        add(e.kind === 'ship' ? '建造可能年（ゲーム内）' : '生産可能年（ゲーム内）',
          entries.filter((x) => Number.isFinite(x.entry.maxYear))
            .map((x) => `${x.owner ? `${ownerLabel(x.owner)}：` : ''}${x.entry.refitOnly ? '改装でのみ到達' : x.entry.noNewBuild ? '新規建造不可' : windowLabel(x.entry)}`).join('／'));
      }
    }
    if (s.build?.buildDays && !noNewBuildAll) {
      // 艦艇は艦種係数を掛けた実工期をカタログから引く（名目値のままだと実工期と大きくずれる）。
      const catalogDays = e.kind === 'ship'
        ? window.SolomonStrategicWorld?.SHIP_BUILD_CATALOG?.find((c) => c.classKey === e.key)?.buildDays : null;
      add('生産・建造期間（ゲーム内）', `${catalogDays || s.build.buildDays}日${s.build.lotSize ? `／${s.build.lotSize}単位ロット` : ''}${['uk_empire_tp','uk_glen_lsi','uk_dale_tanker','uk_lst2','uk_lci_l'].includes(e.key) ? '＋東洋への回航' : ''}`);
    }
    return rows;
  }

  function detailHtml(e) {
    if (!e) return '<div class="wiki-empty">兵器を選んでください。</div>';
    let art = '';
    // 登録済みイラストがあれば通常絵を表示する（図鑑は通常絵のみ）。
    // 読み込みに失敗したら現行表示（艦艇SVG／絵なし）へ戻すため、
    // 艦艇はSVGを隠して併記しておく。
    const artManifest = window.SolomonWeaponArtManifest;
    const artPath = artManifest?.path?.(e.kind, e.key, false) || null;
    if (artPath) {
      // イラストの注意書きは各詳細に繰り返さず、wiki「識別図譜」項目に置く。
      // 寸法を属性で渡し、画像本来の縦横比で枠を予約する
      // （固定枠との比率違いで上下帯が出たり、読み込みでずれたりしない）。
      const artSize = artManifest?.size?.(e.kind, e.key, false);
      const sizeAttrs = artSize ? ` width="${artSize[0]}" height="${artSize[1]}"` : '';
      art = `<div class="enc-art enc-art-${e.kind}"><img src="${artPath}" alt="${esc(e.name)}のイラスト" loading="lazy" decoding="async"${sizeAttrs}`
        + ` onerror="var p=this.parentNode;p.style.display='none';var n=p.nextElementSibling;if(n&&n.classList.contains('enc-art-fallback'))n.style.display='block';"`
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
          + `<div class="enc-art-caption">艦影は${artYearLabel}の姿です。電探などの装備は年代によって変わります（識別図譜では表示年代の姿になります）。</div></div>`;
      } catch (err) { if (!artPath) art = ''; }
    }
    const rows = specRows(e).map(([k, v]) => `<div class="enc-spec-row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
    const episode = e.episode
      ? `<h4>史実エピソード</h4><p>${esc(e.episode)}</p>`
      : '';
    return `<article class="wiki-entry enc-detail">
      <h3>${esc(e.name)}<span class="wiki-entry-cat">${esc(e.owners.map(ownerLabel).join('・'))}／${esc(e.categoryLabel)}${e.year ? `／${e.year<=1935?'1935年以前':e.year+'年'}` : '／初期配備'}</span></h3>
      ${art}
      ${e.desc ? `<p class="enc-lead">${esc(e.desc)}</p>` : ''}
      <h4>ゲームでの働き</h4><p>${esc(e.commentary)}</p>
      ${episode}
      <h4>性能（ゲーム内）</h4><div class="enc-specs">${rows}</div>
    </article>`;
  }

  const LIST_LIMIT = 400;
  function listHtml(list, selectedKey, limit) { const lim=limit||LIST_LIMIT;
    if (!list.length) return '<div class="wiki-empty">該当する兵器がありません。条件を変えてください。</div>';
    const shown = list.slice(0, lim);
    const more = list.length > lim
      ? `<button type="button" class="wiki-toc-item" id="enc-more">さらに表示（${lim}／全${list.length}件）</button>` : '';
    return shown.map((e) =>
      `<button type="button" class="wiki-toc-item enc-item ${`${e.kind}:${e.key}` === selectedKey ? 'active' : ''}" data-enc-key="${esc(e.kind)}:${esc(e.key)}">${esc(e.name)}<span class="enc-item-meta">${esc(e.owners.map(ownerLabel).join('・'))}／${esc(e.categoryLabel)}${e.year ? `／${e.year}` : ''}</span></button>`).join('') + more;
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
      + `<div class="wiki-body" id="enc-detail">${detailHtml(selected)}</div></div>`;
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
    if (detail) detail.innerHTML = detailHtml(selected);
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
  function openEncyclopedia(kind) {
    encState = { query: '', kind: kind || 'all', owner: 'all', category: 'all', yearBand: 'all', sort: 'year', selected: '', listLimit: 400 };
    paint();
    const modal = document.getElementById('encyclopedia-modal');
    if (modal) modal.classList.add('open');
  }
  window.SolomonWeaponEncyclopedia = { collectEntries, filterEntries, categoryGroups, renderHtml, detailHtml, openEncyclopedia };
})();
