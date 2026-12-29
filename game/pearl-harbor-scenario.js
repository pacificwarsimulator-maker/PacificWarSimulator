(function (global) {
  'use strict';
  // 真珠湾攻撃ショートシナリオの戦闘エンジン（2026-12-30 次段階→遊べる状態）。
  // 既存の戦略（3日）／ソロモン戦術（1時間）ターン処理とは時間刻みが違うため、
  // 5分ターン専用の状態遷移として独立させる。甲標的の湾内侵入フェーズ（前段）と
  // 勝敗判定も本モジュールが持ち、操作画面は ui/pearl-harbor-ui.js が担う。
  // 地理データの正本は map/pearl-harbor-map.js（SolomonPearlHarborMap）。
  const TURN_MINUTES = 5;
  const START_MINUTE = 7 * 60 + 45; // 07:45 接近開始
  const FULL_TURNS = 27; // 07:45〜10:00
  const ATTACK_START_TURN = 2; // 07:50〜07:55（第1波攻撃開始）
  const WAVE2_ENTRY_TURN = 14; // 08:50〜08:55（第2波到達）
  const OPERATE_AIRCRAFT = 9;
  const DISPLAY_AIRCRAFT = 3;

  // 甲標的序盤フェーズ。史実の5隻は夜間に母潜から発進し、明け方に湾口へ
  // 接近した（ウォード号の発見06:37・撃沈06:45、報告は確認待ちで一般警報に
  // ならなかった）。ゲーム開始は湾口接近中の06:00とし、07:45の航空フェーズ
  // 開始まで5分×21ターンを侵入に充てる。航空側のターン番号（07:45=第1ターン）
  // は変えず、序盤は phase/prologueTurn で分けて数える。
  const MIDGET_START_MINUTE = 6 * 60; // 06:00
  const MIDGET_TURNS = 21; // 06:00〜07:45
  const MIDGET_STANCES = Object.freeze({
    cautious: Object.freeze({ name: '慎重航行', speedKt: 4, detectFactor: 0.55, batteryPerTurn: 2.2 }),
    normal: Object.freeze({ name: '通常航行', speedKt: 6, detectFactor: 1, batteryPerTurn: 3.5 }),
    dash: Object.freeze({ name: '強行航行', speedKt: 10, detectFactor: 1.9, batteryPerTurn: 7 }),
    hold: Object.freeze({ name: '待機・潜航停止', speedKt: 0, detectFactor: 0.4, batteryPerTurn: 0.8 })
  });
  // 母潜5隻（伊16・伊18・伊20・伊22・伊24）から発進した甲標的5隻。
  // 開始位置は湾口南方の接近中として分散させる（ゲーム用概略値）。
  const MIDGET_ORDER = Object.freeze([
    { mother: '伊16', lat: 21.228, lon: -157.988, battery: 96, targetId: 'west_virginia' },
    { mother: '伊18', lat: 21.242, lon: -157.972, battery: 92, targetId: 'oklahoma' },
    { mother: '伊20', lat: 21.218, lon: -157.962, battery: 98, targetId: 'california' },
    { mother: '伊22', lat: 21.252, lon: -157.982, battery: 90, targetId: 'nevada' },
    { mother: '伊24', lat: 21.235, lon: -157.955, battery: 94, targetId: 'west_virginia' }
  ].map((x) => Object.freeze(x)));

  // 5分ターン換算の正本。修理・兵装転換は「5分で直る」ことがないよう、
  // 実時間（分）からターン数を導く。シナリオ内（135分）で完了しないものは
  // そのまま完了しない（応急処置だけが効く）。
  const TIME_RULES = Object.freeze({
    turnMinutes: TURN_MINUTES,
    // 警報到達からの米軍即応度。史実は艦艇対空が2〜5分で一部開始、
    // 10〜20分で密度上昇、第2波までにほぼ戦闘配置完了。
    readinessStages: Object.freeze([
      Object.freeze({ id: 'surprise', name: '奇襲直後', maxMinutes: 5, aaFactor: 0.15 }),
      Object.freeze({ id: 'manning', name: '砲員配置中', maxMinutes: 20, aaFactor: 0.45 }),
      Object.freeze({ id: 'partial', name: '部分戦闘配置', maxMinutes: 55, aaFactor: 0.75 }),
      Object.freeze({ id: 'full', name: '戦闘配置完了', maxMinutes: Infinity, aaFactor: 1 })
    ]),
    fighterScrambleMinutes: 30, // 米戦闘機が少数介入し始める目安
    dispersalMinutes: 20, // 密集駐機が解け始める目安
    // 兵装転換（分）。母艦甲板上での換装を想定し、進入後は変更不可。
    loadoutChangeMinutes: Object.freeze({ torpedo: 45, level_ap: 45, level_bomb: 30, dive_bomb: 30, strafe: 0 }),
    // 修理（分）。小破でもシナリオ内には戻らない。滑走路の応急復旧だけ部分的に効く。
    repairMinutes: Object.freeze({ aircraftLight: 180, aircraftHeavy: 720, runwayEmergency: 60, shipDamageControl: 30 })
  });

  const clamp = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo);
  const clockForTurn = (turn) => {
    const t = clamp(Math.floor(turn) || 1, 1, FULL_TURNS + 1);
    const minute = START_MINUTE + (t - 1) * TURN_MINUTES;
    return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  };
  const clockForMinute = (minute) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  const clockForPrologueTurn = (turn) => clockForMinute(
    MIDGET_START_MINUTE + (clamp(Math.floor(turn) || 1, 1, MIDGET_TURNS + 1) - 1) * TURN_MINUTES);
  const minutesToTurns = (minutes) => Math.max(0, Math.ceil((Number(minutes) || 0) / TURN_MINUTES));
  const movementNm = (speedKt, minutes) => Math.max(0, (Number(speedKt) || 0) * (Number(minutes) || 0) / 60);
  const travelTurns = (distanceNm, speedKt) => (speedKt > 0
    ? Math.max(1, Math.ceil(distanceNm / movementNm(speedKt, TURN_MINUTES))) : Infinity);

  function readinessForMinutes(minutesSinceAlert) {
    if (!Number.isFinite(minutesSinceAlert) || minutesSinceAlert < 0) {
      return { id: 'peacetime', name: '平時配置', aaFactor: 0.05, minutesSinceAlert: null };
    }
    const stage = TIME_RULES.readinessStages.find((s) => minutesSinceAlert < s.maxMinutes)
      || TIME_RULES.readinessStages[TIME_RULES.readinessStages.length - 1];
    return { id: stage.id, name: stage.name, aaFactor: stage.aaFactor, minutesSinceAlert };
  }

  // 日本軍編成（戦力検証記録が正本）。空母別・波別・役割別の実数。
  // role: fighter / dive / torpedo / level。loadout は役割から決まる初期兵装。
  const JAPANESE_ORDER = Object.freeze([
    // 第1波183機
    { wave: 1, carrier: '赤城', role: 'level', aircraftKey: 'kate_12', aircraft: 15 },
    { wave: 1, carrier: '赤城', role: 'torpedo', aircraftKey: 'kate_12', aircraft: 12 },
    { wave: 1, carrier: '赤城', role: 'fighter', aircraftKey: 'zero_21', aircraft: 9 },
    { wave: 1, carrier: '加賀', role: 'level', aircraftKey: 'kate_12', aircraft: 14 },
    { wave: 1, carrier: '加賀', role: 'torpedo', aircraftKey: 'kate_12', aircraft: 12 },
    { wave: 1, carrier: '加賀', role: 'fighter', aircraftKey: 'zero_21', aircraft: 9 },
    { wave: 1, carrier: '蒼龍', role: 'level', aircraftKey: 'kate_12', aircraft: 10 },
    { wave: 1, carrier: '蒼龍', role: 'torpedo', aircraftKey: 'kate_12', aircraft: 8 },
    { wave: 1, carrier: '蒼龍', role: 'fighter', aircraftKey: 'zero_21', aircraft: 8 },
    { wave: 1, carrier: '飛龍', role: 'level', aircraftKey: 'kate_12', aircraft: 10 },
    { wave: 1, carrier: '飛龍', role: 'torpedo', aircraftKey: 'kate_12', aircraft: 8 },
    { wave: 1, carrier: '飛龍', role: 'fighter', aircraftKey: 'zero_21', aircraft: 6 },
    { wave: 1, carrier: '翔鶴', role: 'dive', aircraftKey: 'val_11', aircraft: 26 },
    { wave: 1, carrier: '翔鶴', role: 'fighter', aircraftKey: 'zero_21', aircraft: 5 },
    { wave: 1, carrier: '瑞鶴', role: 'dive', aircraftKey: 'val_11', aircraft: 25 },
    { wave: 1, carrier: '瑞鶴', role: 'fighter', aircraftKey: 'zero_21', aircraft: 6 },
    // 第2波167機（雷撃機なし）
    { wave: 2, carrier: '赤城', role: 'dive', aircraftKey: 'val_11', aircraft: 18 },
    { wave: 2, carrier: '赤城', role: 'fighter', aircraftKey: 'zero_21', aircraft: 9 },
    { wave: 2, carrier: '加賀', role: 'dive', aircraftKey: 'val_11', aircraft: 26 },
    { wave: 2, carrier: '加賀', role: 'fighter', aircraftKey: 'zero_21', aircraft: 9 },
    { wave: 2, carrier: '蒼龍', role: 'dive', aircraftKey: 'val_11', aircraft: 17 },
    { wave: 2, carrier: '蒼龍', role: 'fighter', aircraftKey: 'zero_21', aircraft: 9 },
    { wave: 2, carrier: '飛龍', role: 'dive', aircraftKey: 'val_11', aircraft: 17 },
    { wave: 2, carrier: '飛龍', role: 'fighter', aircraftKey: 'zero_21', aircraft: 8 },
    { wave: 2, carrier: '翔鶴', role: 'level', aircraftKey: 'kate_12', aircraft: 27 },
    { wave: 2, carrier: '瑞鶴', role: 'level', aircraftKey: 'kate_12', aircraft: 27 }
  ].map((x) => Object.freeze(x)));

  const ROLE_INFO = Object.freeze({
    fighter: Object.freeze({ name: '制空隊', loadout: 'strafe', speedKt: 180 }),
    dive: Object.freeze({ name: '急降下爆撃隊', loadout: 'dive_bomb', speedKt: 160 }),
    torpedo: Object.freeze({ name: '雷撃隊', loadout: 'torpedo', speedKt: 150 }),
    level: Object.freeze({ name: '水平爆撃隊', loadout: 'level_ap', speedKt: 150 })
  });
  const LOADOUTS = Object.freeze({
    torpedo: Object.freeze({ name: '九一式魚雷（浅海面改修）', targetKinds: Object.freeze(['mooring']) }),
    level_ap: Object.freeze({ name: '800kg徹甲爆弾', targetKinds: Object.freeze(['mooring']) }),
    level_bomb: Object.freeze({ name: '250kg爆弾（水平爆撃）', targetKinds: Object.freeze(['mooring', 'airfield']) }),
    dive_bomb: Object.freeze({ name: '250kg爆弾（急降下）', targetKinds: Object.freeze(['mooring', 'airfield']) }),
    strafe: Object.freeze({ name: '機銃掃射', targetKinds: Object.freeze(['mooring', 'airfield']) })
  });

  // 米基地航空隊（マップ内4飛行場のみ。カネオヘ／ベローズはマップ外）。
  // 機数は戦力検証記録の名目値。密集駐機・弾薬集中保管で即応は一部のみ。
  const US_AIRFIELD_FORCES = Object.freeze({
    wheeler: Object.freeze({ parked: 161, fighters: 138, note: 'P-40B/C・P-36A中心。密集駐機' }),
    hickam: Object.freeze({ parked: 63, fighters: 0, note: 'B-17D・B-18・A-20A。密集駐機' }),
    ford_island_nas: Object.freeze({ parked: 70, fighters: 0, note: 'PBY中心の海軍航空隊' }),
    ewa: Object.freeze({ parked: 49, fighters: 11, note: 'F4F-3・SBD・SB2U。海兵隊' })
  });

  const SHIP_PROFILE = Object.freeze({
    battleship: Object.freeze({ hp: 100, armor: 1, aa: 1, sinkThreshold: 100 }),
    repair_ship: Object.freeze({ hp: 45, armor: 0.45, aa: 0.35, sinkThreshold: 60 }),
    target_ship: Object.freeze({ hp: 70, armor: 0.7, aa: 0.02, sinkThreshold: 65 })
  });

  function splitSquadrons(aircraft) {
    // 中隊9機を操作単位とし、端数で1機中隊を作らないよう均等に分ける
    // （例: 12機→6+6、26機→9+9+8）。小隊3機は表示・損害配分単位。
    const total = Math.max(0, Math.floor(aircraft) || 0);
    if (total === 0) return [];
    const count = Math.ceil(total / OPERATE_AIRCRAFT);
    const base = Math.floor(total / count);
    const extra = total - base * count;
    return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
  }
  const flightsOf = (aircraft) => {
    const flights = [];
    let rest = aircraft;
    while (rest > DISPLAY_AIRCRAFT) { flights.push(DISPLAY_AIRCRAFT); rest -= DISPLAY_AIRCRAFT; }
    if (rest > 0) flights.push(rest);
    return flights;
  };

  function mapData() {
    const map = global.SolomonPearlHarborMap;
    if (!map) throw new Error('真珠湾マップ（SolomonPearlHarborMap）が読み込まれていません');
    return map;
  }

  // 既定目標（史実の目標割り振り）。中隊数ではなく機数の重みで配分し、
  // 端数中隊の偏りで史実と逆の艦が沈むことを避ける。プレイヤーは進入前に変更できる。
  function defaultTargetWeights(unit) {
    if (unit.role === 'torpedo') {
      return [['west_virginia', 14], ['oklahoma', 12], ['california', 8], ['nevada', 4], ['utah', 4], ['vestal', 2]];
    }
    if (unit.role === 'level') {
      return unit.wave === 1
        ? [['arizona', 14], ['maryland', 8], ['tennessee', 8], ['pennsylvania', 6], ['california', 5], ['nevada', 4], ['oklahoma', 2], ['west_virginia', 2]]
        : [['ford_island_nas', 27], ['hickam', 27]]; // カネオヘ・バーバーズポイントはマップ外
    }
    if (unit.role === 'dive') {
      if (unit.wave === 1) {
        return unit.carrier === '翔鶴' ? [['ford_island_nas', 14], ['hickam', 12]]
          : [['wheeler', 13], ['ewa', 12]];
      }
      return [['nevada', 14], ['california', 12], ['maryland', 10], ['tennessee', 10],
        ['pennsylvania', 10], ['arizona', 8], ['oklahoma', 7], ['west_virginia', 7]];
    }
    // 制空隊: 赤城・加賀はフォード島/ヒッカム、蒼龍・飛龍はホイーラー/エワ。
    // 翔鶴・瑞鶴は史実カネオヘ（マップ外）のためフォード島/ヒッカムへ寄せる。
    if (unit.wave === 1 && (unit.carrier === '蒼龍' || unit.carrier === '飛龍')) {
      return [['wheeler', 9], ['ewa', 5]];
    }
    return unit.wave === 1 ? [['ford_island_nas', 12], ['hickam', 10], ['wheeler', 6]]
      : [['ford_island_nas', 14], ['hickam', 12], ['wheeler', 9]];
  }
  // 艦艇目標は中隊単位の粒度では重み配分が粗くなるため、史実の命中分布に
  // 近い既定配分を中隊順序で固定する（プレイヤーは進入前に変更できる）。
  const DEFAULT_TARGET_SEQUENCE = Object.freeze({
    '1:torpedo': Object.freeze(['west_virginia', 'oklahoma', 'california', 'west_virginia', 'oklahoma', 'utah']),
    '1:level': Object.freeze(['arizona', 'maryland', 'tennessee', 'arizona', 'pennsylvania', 'california', 'nevada', 'arizona']),
    '2:dive': Object.freeze(['nevada', 'california', 'maryland', 'tennessee', 'pennsylvania', 'arizona', 'oklahoma', 'west_virginia', 'california'])
  });
  function assignDefaultTargets(units) {
    const assigned = {};
    const sequenceCount = {};
    for (const unit of units) {
      const sequence = DEFAULT_TARGET_SEQUENCE[`${unit.wave}:${unit.role}`];
      if (sequence) {
        const idx = sequenceCount[`${unit.wave}:${unit.role}`] || 0;
        sequenceCount[`${unit.wave}:${unit.role}`] = idx + 1;
        unit.targetId = sequence[idx % sequence.length];
        continue;
      }
      const weights = defaultTargetWeights(unit);
      let best = weights[0][0]; let bestRatio = Infinity;
      for (const [targetId, weight] of weights) {
        const key = `${unit.wave}:${unit.role}:${targetId}`;
        const ratio = ((assigned[key] || 0) + unit.initialAircraft) / weight;
        if (ratio < bestRatio) { bestRatio = ratio; best = targetId; }
      }
      unit.targetId = best;
      const key = `${unit.wave}:${unit.role}:${best}`;
      assigned[key] = (assigned[key] || 0) + unit.initialAircraft;
    }
  }

  function createState(options) {
    const opts = options || {};
    const map = mapData();
    const units = [];
    const roleCount = {};
    for (const group of JAPANESE_ORDER) {
      for (const size of splitSquadrons(group.aircraft)) {
        const roleKey = `${group.wave}:${group.role}`;
        const indexInRole = roleCount[roleKey] || 0;
        roleCount[roleKey] = indexInRole + 1;
        const entryId = group.wave === 1
          ? (group.role === 'torpedo' || group.role === 'level' ? 'jp_north_approach' : 'jp_west_approach')
          : 'jp_northeast_approach';
        const entry = map.ENTRY_POINTS.find((e) => e.id === entryId);
        const unit = {
          id: `jp_w${group.wave}_${units.length + 1}`,
          side: 'JP', wave: group.wave, carrier: group.carrier, role: group.role,
          roleName: ROLE_INFO[group.role].name, aircraftKey: group.aircraftKey,
          aircraft: size, initialAircraft: size, flights: flightsOf(size),
          damaged: 0, lost: 0, loadout: group.wave === 2 && group.role === 'level'
            ? 'level_bomb' : ROLE_INFO[group.role].loadout,
          status: 'reserve', // reserve→approaching→attacking→returning→returned
          entryTurn: group.wave === 1 ? 1 : WAVE2_ENTRY_TURN,
          entryId, lat: entry.lat, lon: entry.lon,
          targetId: null, attackTurn: null, ordnanceUsed: false, loiterTurns: 0
        };
        // 攻撃順序を分散させる（全中隊が同ターンに一斉解決しない）。
        // 第1波は07:50〜08:20頃、第2波は08:50〜09:35頃に攻撃が集中する。
        const windowStart = group.wave === 1 ? ATTACK_START_TURN : WAVE2_ENTRY_TURN;
        const spread = group.wave === 1 ? 6 : 9;
        unit.attackTurn = windowStart + (indexInRole % spread);
        units.push(unit);
      }
    }
    assignDefaultTargets(units);
    const ships = map.MOORINGS.map((m) => {
      const profile = SHIP_PROFILE[m.kind] || SHIP_PROFILE.battleship;
      return {
        id: m.id, name: m.name, kind: m.kind, berth: m.berth, pairId: m.pairId || null,
        lat: m.lat, lon: m.lon, headingDeg: m.headingDeg,
        torpedoReachable: m.torpedoReachable === true,
        nearlyDefenseless: m.nearlyDefenseless === true,
        canAttemptSortie: m.canAttemptSortie === true,
        hp: profile.hp, maxHp: profile.hp, armor: profile.armor, aa: profile.aa,
        sinkThreshold: profile.sinkThreshold,
        damage: 0, fire: 0, flooding: 0, torpedoHits: 0, bombHits: 0,
        status: m.berth === 'drydock' ? 'drydock' : 'moored', // moored/drydock/sortieing/sunk/capsized/grounded
        sortieOrdered: false, speedKt: 0
      };
    });
    const airfields = map.AIRFIELDS.map((a) => {
      const force = US_AIRFIELD_FORCES[a.id] || { parked: 0, fighters: 0, note: '' };
      return {
        id: a.id, name: a.name, service: a.service, lat: a.lat, lon: a.lon,
        parked: force.parked, initialParked: force.parked, fighters: force.fighters,
        destroyed: 0, damagedAircraft: 0, runwayDamage: 0, denseParking: true,
        scrambled: 0, note: force.note
      };
    });
    const skipMidget = opts.skipMidget === true || opts.startPhase === 'air';
    const midgets = MIDGET_ORDER.map((m, i) => ({
      id: `jp_midget_${i + 1}`, side: 'JP', name: `甲標的${i + 1}号艇`,
      mother: m.mother, aircraftKey: 'kohyoteki_ss',
      lat: m.lat, lon: m.lon, battery: m.battery, torpedoes: 2,
      stance: 'normal', targetId: m.targetId,
      status: 'infiltrating', // infiltrating/inside/escaping/escaped/sunk/stranded
      detectedCount: 0, enteredHarbor: false, firedTurn: null
    }));
    return {
      scenarioId: map.SCENARIO.id, turn: 1,
      phase: skipMidget ? 'air' : 'midget', // midget（甲標的侵入）→air（航空攻撃）
      prologueTurn: skipMidget ? MIDGET_TURNS + 1 : 1,
      clock: skipMidget ? clockForTurn(1) : clockForPrologueTurn(1),
      alertTurn: null, // 警報到達ターン（最初の攻撃で成立）
      // 甲標的発覚報告の蓄積。史実は報告が確認待ちで一般警報にならなかったため、
      // 単発の発覚では警報は成立せず、蓄積か湾内雷撃命中で初めて波及する。
      reportScore: 0, preAlertMinute: null,
      units, ships, airfields, midgets, log: [],
      stats: { torpedoLaunched: 0, torpedoHits: 0, bombHits: 0, japaneseLost: 0, japaneseDamaged: 0,
        midgetDetected: 0, midgetSunk: 0, midgetEntered: 0,
        midgetTorpedoLaunched: 0, midgetTorpedoHits: 0 },
      seed: Number.isFinite(opts.seed) ? opts.seed : 19411207,
      rngState: (Number.isFinite(opts.seed) ? opts.seed : 19411207) >>> 0,
      finished: false
    };
  }

  const findUnit = (state, unitId) => state.units.find((u) => u.id === unitId) || null;
  const findShip = (state, shipId) => state.ships.find((s) => s.id === shipId) || null;
  const findAirfield = (state, id) => state.airfields.find((a) => a.id === id) || null;
  function targetOf(state, targetId) {
    const ship = findShip(state, targetId);
    if (ship) return { kind: 'mooring', target: ship };
    const airfield = findAirfield(state, targetId);
    if (airfield) return { kind: 'airfield', target: airfield };
    return null;
  }
  const minutesSinceAlert = (state) => (state.alertTurn == null || state.turn < state.alertTurn
    ? null : (state.turn - state.alertTurn) * TURN_MINUTES);
  const readiness = (state) => readinessForMinutes(minutesSinceAlert(state));

  // 目標・兵装指定。進入前（reserve）だけ変更でき、兵装転換は所要ターンを
  // 攻撃時刻へ上乗せする。第2波への雷撃兵装は史実どおり不可。
  function issueOrder(state, unitId, order) {
    if (!state || state.finished) return { ok: false, reason: '作戦は終了しています' };
    const unit = findUnit(state, unitId);
    if (!unit) return { ok: false, reason: '部隊が見つかりません' };
    if (unit.status !== 'reserve') return { ok: false, reason: '進入後は目標・兵装を変更できません' };
    const orderDeadline = unit.wave === 1 ? 1 : 11;
    if (state.turn > orderDeadline) {
      return { ok: false, reason: '攻撃計画の変更期限を過ぎています' };
    }
    const o = order || {};
    const loadout = o.loadout || unit.loadout;
    if (!LOADOUTS[loadout]) return { ok: false, reason: '不明な兵装です' };
    if (unit.wave === 2 && loadout === 'torpedo') {
      return { ok: false, reason: '第2波に雷撃機はいません' };
    }
    if (unit.role === 'fighter' && loadout !== 'strafe') {
      return { ok: false, reason: '制空隊の兵装は機銃のみです' };
    }
    if (unit.role === 'dive' && loadout !== 'dive_bomb') {
      return { ok: false, reason: '急降下爆撃隊の兵装は250kg爆弾です' };
    }
    if (unit.role === 'torpedo' && loadout !== 'torpedo' && loadout !== 'level_bomb') {
      return { ok: false, reason: '雷撃隊は魚雷か水平爆撃へ転換できます' };
    }
    if (unit.wave === 2 && loadout === 'level_ap') {
      return { ok: false, reason: '第2波水平爆撃隊の兵装は250kg爆弾です' };
    }
    if (unit.role === 'level' && !['level_ap', 'level_bomb'].includes(loadout)) {
      return { ok: false, reason: '水平爆撃隊は徹甲爆弾か250kg爆弾です' };
    }
    const targetId = o.targetId || unit.targetId;
    const found = targetOf(state, targetId);
    if (!found) return { ok: false, reason: '目標が見つかりません' };
    if (found.kind === 'mooring' && ['sunk', 'capsized', 'disabled', 'escaped'].includes(found.target.status)) {
      return { ok: false, reason: 'その艦艇は既に戦闘不能・離脱済みです' };
    }
    if (!LOADOUTS[loadout].targetKinds.includes(found.kind)) {
      return { ok: false, reason: `${LOADOUTS[loadout].name}ではその目標を攻撃できません` };
    }
    if (loadout === 'torpedo' && !found.target.torpedoReachable) {
      return { ok: false, reason: '二重係留の内側艦・乾ドック艦へ魚雷は届きません' };
    }
    const changed = loadout !== unit.loadout;
    const windowStart = unit.wave === 1 ? ATTACK_START_TURN : WAVE2_ENTRY_TURN;
    const windowEnd = unit.wave === 1 ? 11 : 24;
    unit.loadout = loadout;
    unit.targetId = targetId;
    if (Number.isFinite(o.attackTurn)) {
      unit.attackTurn = clamp(Math.floor(o.attackTurn), windowStart, windowEnd);
    }
    if (changed) {
      // 転換所要時間は発令時刻（甲標的序盤を含む絶対分）から数える。
      // 06:00発令の30分転換は航空開始前に終わり、07:45発令では攻撃が遅れる。
      // 兵装を戻す再命令でも既存の準備完了時刻より前倒しできない。
      const nowMinute = state.phase === 'midget'
        ? MIDGET_START_MINUTE + (state.prologueTurn - 1) * TURN_MINUTES
        : START_MINUTE + (state.turn - 1) * TURN_MINUTES;
      const readyMinute = nowMinute + (TIME_RULES.loadoutChangeMinutes[loadout] || 0);
      const readyTurn = 1 + Math.ceil((readyMinute - START_MINUTE) / TURN_MINUTES);
      unit.loadoutReadyTurn = Math.max(unit.loadoutReadyTurn || windowStart, readyTurn);
    }
    if (unit.loadoutReadyTurn) {
      unit.attackTurn = clamp(Math.max(unit.attackTurn, unit.loadoutReadyTurn), windowStart, windowEnd);
    }
    return { ok: true, unitId: unit.id, targetId: unit.targetId, loadout: unit.loadout, attackTurn: unit.attackTurn };
  }

  // ネバダ型の出港試行。即応度が部分戦闘配置以上で、損傷が軽い場合だけ可能。
  function orderSortie(state, shipId) {
    if (!state || state.finished) return { ok: false, reason: '作戦は終了しています' };
    const ship = findShip(state, shipId);
    if (!ship) return { ok: false, reason: '艦艇が見つかりません' };
    if (!ship.canAttemptSortie) return { ok: false, reason: '二重係留・乾ドック艦は単独出港できません' };
    if (ship.status !== 'moored') return { ok: false, reason: '出港できる状態ではありません' };
    if (readiness(state).aaFactor < 0.75) return { ok: false, reason: '機関始動・出港準備が整っていません' };
    if (ship.damage >= 45) return { ok: false, reason: '損傷が大きく出港できません' };
    ship.sortieOrdered = true;
    ship.status = 'sortieing';
    return { ok: true, shipId: ship.id };
  }

  const findMidget = (state, midgetId) => (state.midgets || []).find((m) => m.id === midgetId) || null;

  // 甲標的への命令。目標は魚雷到達可能な係留艦だけ、姿勢は速度・探知・電池の
  // トレードオフ。発射は射点到達時に自動で行う（2本一斉）。
  function issueMidgetOrder(state, midgetId, order) {
    if (!state || state.finished) return { ok: false, reason: '作戦は終了しています' };
    const midget = findMidget(state, midgetId);
    if (!midget) return { ok: false, reason: '甲標的が見つかりません' };
    if (['sunk', 'stranded', 'escaped'].includes(midget.status)) {
      return { ok: false, reason: '行動不能・離脱済みの甲標的です' };
    }
    const o = order || {};
    const stance = o.stance || midget.stance;
    if (!MIDGET_STANCES[stance]) return { ok: false, reason: '不明な航行姿勢です' };
    const targetId = o.targetId || midget.targetId;
    const ship = findShip(state, targetId);
    if (!ship) return { ok: false, reason: '目標艦が見つかりません' };
    if (!ship.torpedoReachable) {
      return { ok: false, reason: '二重係留の内側艦・乾ドック艦へ魚雷は届きません' };
    }
    if (o.targetId && ['sunk', 'capsized', 'disabled', 'escaped'].includes(ship.status)) {
      return { ok: false, reason: 'その艦艇は既に戦闘不能・離脱済みです' };
    }
    if (midget.torpedoes <= 0 && o.targetId) {
      return { ok: false, reason: '魚雷を使い切っています' };
    }
    midget.stance = stance;
    midget.targetId = targetId;
    return { ok: true, midgetId: midget.id, targetId, stance };
  }

  function applyShipDamage(ship, amount, kind) {
    if (['sunk', 'capsized', 'disabled', 'escaped'].includes(ship.status)) return;
    // 乾ドック艦は同ドックの駆逐艦等へ被害が分散し、爆撃効果が薄まる
    const effective = ship.berth === 'drydock' && kind === 'bomb' ? amount * 0.55 : amount;
    ship.damage = clamp(ship.damage + effective, 0, 140);
    ship.hp = Math.max(0, ship.maxHp - ship.damage);
    if (kind === 'torpedo') { ship.torpedoHits++; ship.flooding = clamp(ship.flooding + 22, 0, 100); }
    if (kind === 'bomb') { ship.bombHits++; ship.fire = clamp(ship.fire + 14, 0, 100); }
    if (ship.damage >= (ship.sinkThreshold || 100)) {
      ship.status = ship.berth === 'drydock' ? 'disabled'
        : ship.flooding >= 55 ? 'capsized' : 'sunk';
    }
    else if (ship.status === 'sortieing' && ship.damage >= 38) ship.status = 'grounded';
  }

  // 1中隊の攻撃解決。rng は [0,1) を返す関数（テストでは決定的に差し替える）。
  function resolveAttack(state, unit, rng) {
    if (!state || state.finished || state.phase !== 'air' || !unit
      || state.turn < unit.attackTurn) return null;
    const found = targetOf(state, unit.targetId);
    if (!found || unit.ordnanceUsed || unit.aircraft <= 0) return null;
    if (unit.status !== 'approaching') return null;
    if (found.kind === 'mooring' && ['sunk', 'capsized', 'disabled', 'escaped'].includes(found.target.status)) {
      unit.ordnanceUsed = true;
      return null;
    }
    const ready = readiness(state);
    const result = {
      turn: state.turn, clock: state.clock, unitId: unit.id, targetId: unit.targetId,
      loadout: unit.loadout, aircraft: unit.aircraft, hits: 0, destroyed: 0,
      japaneseLost: 0, japaneseDamaged: 0
    };
    if (state.alertTurn == null || state.alertTurn > state.turn) state.alertTurn = state.turn;
    const shipAaFactor = found.kind === 'mooring'
      ? (found.target.status === 'grounded' ? 0.5 : found.target.status === 'disabled' ? 0.4 : 1) : 1;
    // 湾全体の対空砲火の下限を持ち、ユタ単独攻撃でも無傷にはならない。
    // 損傷艦の対空も低下する。
    const targetAa = Math.max(0.25, found.kind === 'mooring'
      ? found.target.aa * shipAaFactor * (1 - Math.min(60, found.target.damage) / 200)
      : (found.target.id === 'ford_island_nas' || found.target.id === 'ewa' ? 0.6 : 0.45));
    // 対空損失: 即応度と目標対空で決まる。第2波で損失が増える史実の骨格。
    const roleExposure = unit.role === 'dive' ? 1.45 : unit.role === 'torpedo' ? 1.25
      : unit.role === 'fighter' ? 1.1 : 0.9;
    const scrambled = state.airfields.reduce((sum, a) => sum + a.scrambled, 0);
    const interceptorFactor = 1 + Math.min(0.18, scrambled * 0.01);
    const lossP = clamp((0.018 + ready.aaFactor * 0.12) * targetAa * roleExposure
      * interceptorFactor, 0, 0.35);
    const damageP = clamp(lossP * 2.4, 0, 0.45);
    for (let i = 0; i < unit.aircraft; i++) {
      const roll = rng();
      if (roll < lossP) result.japaneseLost++;
      else if (roll < lossP + damageP) result.japaneseDamaged++;
    }
    const attackers = Math.max(0, unit.aircraft - result.japaneseLost);
    if (found.kind === 'mooring') {
      const ship = found.target;
      for (let i = 0; i < attackers; i++) {
        const roll = rng();
        if (unit.loadout === 'torpedo') {
          state.stats.torpedoLaunched++;
          // 停泊目標への奇襲雷撃は約50%命中（史実40本中約19本）。
          if (ship.torpedoReachable && roll < 0.48) {
            result.hits++; state.stats.torpedoHits++;
            applyShipDamage(ship, 24 / ship.armor, 'torpedo');
          }
        } else if (unit.loadout === 'level_ap') {
          // 800kg徹甲弾は低命中・命中時特大（アリゾナ誘爆型の非対称性）。
          if (roll < 0.08) {
            result.hits++; state.stats.bombHits++;
            applyShipDamage(ship, (roll < 0.012 ? 85 : 34) / ship.armor, 'bomb');
          }
        } else if (unit.loadout === 'dive_bomb') {
          if (roll < 0.24) {
            result.hits++; state.stats.bombHits++;
            applyShipDamage(ship, 7 / ship.armor, 'bomb');
          }
        } else if (unit.loadout === 'level_bomb') {
          if (roll < 0.14) {
            result.hits++; state.stats.bombHits++;
            applyShipDamage(ship, 6 / ship.armor, 'bomb');
          }
        } else if (unit.loadout === 'strafe') {
          if (roll < 0.3) { result.hits++; applyShipDamage(ship, 0.1 / ship.armor, 'strafe'); }
        }
      }
    } else {
      const field = found.target;
      const dense = field.denseParking ? 1.7 : 1;
      const perAircraft = unit.loadout === 'strafe' ? 0.62
        : unit.loadout === 'dive_bomb' ? 0.85 : 0.75;
      for (let i = 0; i < attackers; i++) {
        // 駐機が減るほど1機あたりの戦果は逓減する（飽和攻撃の空費）
        const saturation = field.initialParked > 0
          ? 0.35 + 0.65 * (field.parked / field.initialParked) : 0.35;
        const expected = perAircraft * dense * saturation * (0.55 + rng() * 0.9);
        const destroyed = Math.min(field.parked, Math.round(expected));
        field.parked -= destroyed;
        field.destroyed += destroyed;
        result.destroyed += destroyed;
        const damaged = Math.min(field.parked, Math.round(expected * 1.1 * rng()));
        field.parked -= damaged;
        field.damagedAircraft += damaged;
      }
      if (unit.loadout !== 'strafe') {
        field.runwayDamage = clamp(field.runwayDamage + attackers * 1.6, 0, 100);
      }
    }
    unit.aircraft -= result.japaneseLost;
    unit.lost += result.japaneseLost;
    unit.damaged += result.japaneseDamaged;
    // 小隊表示へ損害を配分する（先頭小隊から減らす決定的配分）。
    let rest = unit.aircraft;
    unit.flights = unit.flights.map((f) => { const v = Math.min(f, rest); rest -= v; return v; });
    unit.ordnanceUsed = true;
    state.stats.japaneseLost += result.japaneseLost;
    state.stats.japaneseDamaged += result.japaneseDamaged;
    state.log.push(result);
    return result;
  }

  function moveToward(unit, lat, lon, speedKt) {
    const map = mapData();
    const dist = map.distanceNm(unit.lat, unit.lon, lat, lon);
    const step = movementNm(speedKt, TURN_MINUTES);
    if (dist <= step || dist === 0) { unit.lat = lat; unit.lon = lon; return true; }
    const r = step / dist;
    unit.lat += (lat - unit.lat) * r;
    unit.lon += (lon - unit.lon) * r;
    return false;
  }

  // 甲標的の航路。湾口→主水道→フォード島南水路→目標艦の射点。
  // ユタ（フォード島北西岸）だけ西側水路を回る。
  function midgetWaypoint(state, midget) {
    const ship = findShip(state, midget.targetId);
    if (midget.status === 'escaping') {
      if (midget.lat > 21.322) return { lat: 21.322, lon: -157.976 };
      return { lat: 21.270, lon: -157.980 };
    }
    if (midget.lat < 21.322) return { lat: 21.322, lon: -157.976 }; // 真珠湾口（防潜網）
    if (midget.lat < 21.345) return { lat: 21.345, lon: -157.963 }; // 主水道
    if (ship && ship.id === 'utah' && midget.lat < 21.360) return { lat: 21.362, lon: -157.968 };
    if (midget.lat < 21.353 && (!ship || ship.id !== 'utah')) return { lat: 21.353, lon: -157.955 };
    // 射点は目標艦の南方約0.35海里
    return ship ? { lat: ship.lat - 0.006, lon: ship.lon + 0.002 } : { lat: 21.353, lon: -157.955 };
  }

  function midgetZone(midget) {
    if (midget.lat < 21.315) return 'offshore'; // 港外哨戒（ウォード号）
    if (midget.lat < 21.345) return 'entrance'; // 湾口・防潜網・主水道
    return 'inside'; // 湾内
  }

  // 発覚報告の蓄積。一般警報への波及は蓄積13以上か、報告蓄積を伴う湾内雷撃命中で、報告遅延
  // 15分を置いて成立する（単発報告は史実どおり確認待ちで終わる）。
  function addMidgetReport(state, score, forceAlert) {
    state.reportScore += score;
    if (state.preAlertMinute != null || state.alertTurn != null) return;
    if ((forceAlert && state.reportScore >= 10) || state.reportScore >= 13) {
      const nowMinute = state.phase === 'midget'
        ? MIDGET_START_MINUTE + (state.prologueTurn - 1) * TURN_MINUTES
        : START_MINUTE + (state.turn - 1) * TURN_MINUTES;
      state.preAlertMinute = nowMinute + 15;
      if (state.phase === 'air') {
        state.alertTurn = 1 + Math.ceil((state.preAlertMinute - START_MINUTE) / TURN_MINUTES);
      }
      state.log.push({ type: 'midget_alert', clock: state.clock,
        message: '甲標的の発覚報告が蓄積し、米軍に一般警報が伝わり始めた' });
    }
  }

  function resolveMidgets(state, random) {
    const map = mapData();
    for (const midget of state.midgets || []) {
      if (['sunk', 'stranded', 'escaped'].includes(midget.status)) continue;
      const stance = MIDGET_STANCES[midget.stance] || MIDGET_STANCES.normal;
      // 移動（航路ウェイポイント経由）。電池切れは浮上・座礁として行動不能。
      midget.battery = Math.max(0, midget.battery - stance.batteryPerTurn);
      if (midget.battery <= 0) {
        midget.status = 'stranded';
        state.log.push({ type: 'midget_stranded', clock: state.clock, midgetId: midget.id,
          message: `${midget.name}は電池切れで行動不能になった` });
        continue;
      }
      if (stance.speedKt > 0) {
        const wp = midgetWaypoint(state, midget);
        moveToward(midget, wp.lat, wp.lon, stance.speedKt);
      }
      const zone = midgetZone(midget);
      // 防潜網と浅瀬の航行障害。史実でも座礁・行方不明が相次いだ。
      if (zone === 'entrance' && midget.status !== 'escaping') {
        const hazardP = midget.stance === 'cautious' ? 0.04
          : midget.stance === 'dash' ? 0.12 : midget.stance === 'hold' ? 0 : 0.08;
        if (random() < hazardP) {
          midget.status = 'stranded';
          state.log.push({ type: 'midget_stranded', clock: state.clock, midgetId: midget.id,
            message: `${midget.name}が防潜網・浅瀬で航行不能になった` });
          continue;
        }
      }
      if (zone === 'inside' && !midget.enteredHarbor) {
        midget.enteredHarbor = true;
        midget.status = midget.status === 'escaping' ? 'escaping' : 'inside';
        state.stats.midgetEntered++;
        state.log.push({ type: 'midget_entered', clock: state.clock, midgetId: midget.id,
          message: `${midget.name}が真珠湾内へ侵入した` });
      }
      if (midget.status === 'escaping' && midget.lat <= 21.275) {
        midget.status = 'escaped';
        continue;
      }
      // 探知判定。明るくなる06:45以降と、空襲警報後は探知されやすい。
      const clockMinute = state.phase === 'midget'
        ? MIDGET_START_MINUTE + (state.prologueTurn - 1) * TURN_MINUTES
        : START_MINUTE + (state.turn - 1) * TURN_MINUTES;
      const base = zone === 'offshore' ? 0.07 : zone === 'entrance' ? 0.14 : 0.09;
      const daylight = clockMinute >= 6 * 60 + 45 ? 1.5 : 1;
      const alertFactor = state.alertTurn != null || state.phase === 'air' ? 2.2 : 1;
      const detectP = clamp(base * stance.detectFactor * daylight * alertFactor, 0, 0.6);
      if (random() < detectP) {
        midget.detectedCount++;
        state.stats.midgetDetected++;
        const sunkP = zone === 'inside' ? 0.45 : 0.55;
        if (random() < sunkP) {
          midget.status = 'sunk';
          state.stats.midgetSunk++;
          state.log.push({ type: 'midget_sunk', clock: state.clock, midgetId: midget.id,
            message: `${midget.name}が米哨戒艦艇に発見され撃沈された` });
          addMidgetReport(state, 1, false);
          continue;
        }
        state.log.push({ type: 'midget_detected', clock: state.clock, midgetId: midget.id,
          message: `${midget.name}が発見されたが潜航回避した（報告は確認待ち）` });
        addMidgetReport(state, 1, false);
      }
      // 湾内雷撃。射点（目標南方約0.7海里以内）で魚雷2本を一斉発射する。
      const ship = findShip(state, midget.targetId);
      if (midget.torpedoes > 0 && zone === 'inside' && ship
        && !['sunk', 'capsized', 'disabled', 'escaped'].includes(ship.status)
        && map.distanceNm(midget.lat, midget.lon, ship.lat, ship.lon) <= 0.7) {
        let hits = 0;
        while (midget.torpedoes > 0) {
          midget.torpedoes--;
          state.stats.midgetTorpedoLaunched++;
          state.stats.torpedoLaunched++;
          // 45cm魚雷・停泊目標でも射点の制約と照準の難しさで命中は低め。
          // 史実は湾内発射の確認戦果なし。
          if (random() < 0.10) {
            hits++;
            state.stats.midgetTorpedoHits++;
            state.stats.torpedoHits++;
            applyShipDamage(ship, 20 / ship.armor, 'torpedo');
          }
        }
        midget.firedTurn = state.phase === 'midget' ? state.prologueTurn : state.turn;
        midget.status = 'escaping';
        state.log.push({ type: 'midget_torpedo', clock: state.clock, midgetId: midget.id,
          targetId: ship.id, hits,
          message: `${midget.name}が${ship.name}へ魚雷2本を発射し、命中${hits}本` });
        if (hits > 0) addMidgetReport(state, 2, true);
        else addMidgetReport(state, 1, false);
      }
    }
  }

  // 1ターン（5分）進行。甲標的序盤→航空攻撃の順に解決する。
  function advanceTurn(state, rng) {
    if (!state || state.finished) return state;
    const nextRandom = () => {
      state.rngState = ((state.rngState >>> 0) * 1664525 + 1013904223) >>> 0;
      return state.rngState / 4294967296;
    };
    const rawRandom = typeof rng === 'function' ? rng : nextRandom;
    const random = () => { const v = rawRandom(); return Number.isFinite(v) ? clamp(v, 0, 0.999999) : 0.5; };
    const map = mapData();
    if (state.phase === 'midget') {
      state.clock = clockForPrologueTurn(state.prologueTurn);
      resolveMidgets(state, random);
      state.prologueTurn++;
      if (state.prologueTurn > MIDGET_TURNS) {
        // 07:45 航空フェーズへ接続。甲標的の発覚が一般警報まで波及していれば
        // 警報成立時刻を航空ターンへ換算する（負値＝07:45より前）。
        state.phase = 'air';
        state.clock = clockForTurn(1);
        if (state.preAlertMinute != null && state.alertTurn == null) {
          state.alertTurn = Math.max(-2, 1 + Math.ceil((state.preAlertMinute - START_MINUTE) / TURN_MINUTES));
        }
        state.log.push({ type: 'air_phase', clock: state.clock,
          message: '第1波がオアフ島へ接近。航空攻撃フェーズ開始' });
      } else {
        state.clock = clockForPrologueTurn(state.prologueTurn);
      }
      return state;
    }
    state.clock = clockForTurn(state.turn);
    // 湾内に残る甲標的は航空攻撃中も行動を続ける（探知は警報で強まる）。
    resolveMidgets(state, random);
    // 進入と攻撃
    for (const unit of state.units) {
      if (unit.status === 'reserve' && state.turn >= unit.entryTurn) unit.status = 'approaching';
      if (unit.status === 'approaching') {
        const found = targetOf(state, unit.targetId);
        // 攻撃ターンの直前まで進入アンカー付近で保持し、目標上空で無防備に滞空しない。
        if (found && state.turn >= unit.attackTurn - 1) {
          moveToward(unit, found.target.lat, found.target.lon, ROLE_INFO[unit.role].speedKt);
        }
        // 第1波がオアフ上空へ入れば、攻撃を遅らせても警報は成立する。
        if (unit.wave === 1 && state.turn >= ATTACK_START_TURN
          && (state.alertTurn == null || state.alertTurn > state.turn)) {
          state.alertTurn = state.turn;
        }
        if (state.turn >= unit.attackTurn) {
          resolveAttack(state, unit, random);
          unit.status = unit.aircraft > 0 ? 'returning' : 'lost';
        }
      } else if (unit.status === 'returning') {
        const exit = map.ENTRY_POINTS.find((e) => e.id === 'jp_north_exit');
        // 母艦はマップ外。離脱アンカー到達で帰還完了とする。
        if (moveToward(unit, exit.lat, exit.lon, ROLE_INFO[unit.role].speedKt * 1.15)
          || state.turn >= FULL_TURNS) {
          unit.status = 'returned';
        }
      }
    }
    // 密集駐機の解消と戦闘機発進準備（警報からの経過時間で決まる）
    const since = minutesSinceAlert(state);
    if (since != null && since >= TIME_RULES.dispersalMinutes) {
      state.airfields.forEach((a) => { a.denseParking = false; });
    }
    if (since != null && since >= TIME_RULES.fighterScrambleMinutes) {
      for (const field of state.airfields) {
        if (field.fighters > 0 && field.scrambled === 0 && field.runwayDamage < 70) {
          // 史実は少数（8〜14名級）だけが介入できた。飛行場ごとに上限を置く。
          field.scrambled = Math.min(field.fighters, field.parked, field.id === 'wheeler' ? 8 : 4);
          field.parked = Math.max(0, field.parked - field.scrambled);
        }
      }
    }
    // 在泊艦の応急処置と出港移動。修理はシナリオ内では完了せず、
    // 火災・浸水の進行を抑えるだけ（5分ターン換算の帰結）。
    for (const ship of state.ships) {
      if (['sunk', 'capsized', 'disabled', 'escaped'].includes(ship.status)) continue;
      const control = readiness(state).aaFactor;
      ship.fire = clamp(ship.fire - control * 4, 0, 100);
      ship.flooding = clamp(ship.flooding - control * 1.5, 0, 100);
      if (ship.fire >= 70) applyShipDamage(ship, 2, 'fire');
      // ネバダの出港試行は米軍側の自動行動（史実08:40頃）。損傷が軽く
      // 即応度が整えば第12ターン以降に航路へ出る。途中で大破すれば座礁する。
      if (ship.canAttemptSortie && ship.status === 'moored' && state.turn >= 12
        && readiness(state).aaFactor >= 0.75 && ship.damage < 45) {
        ship.sortieOrdered = true;
        ship.status = 'sortieing';
        state.log.push({ type: 'nevada_sortie', clock: state.clock, shipId: ship.id,
          message: `${ship.name}が機関を始動し、真珠湾口へ向けて出港を試みている` });
      }
      if (ship.status === 'sortieing') {
        ship.speedKt = Math.min(6, ship.speedKt + 2); // 水道内は低速（史実の座礁位置・時刻に寄せる）
        const exit = map.ENTRY_POINTS.find((e) => e.id === 'us_harbor_sortie');
        const holder = { lat: ship.lat, lon: ship.lon };
        const arrived = moveToward(holder, exit.lat, exit.lon, ship.speedKt);
        ship.lat = holder.lat; ship.lon = holder.lon;
        if (arrived) ship.status = 'escaped';
      }
    }
    // 滑走路応急復旧は60分級のため、シナリオ後半にわずかだけ効く。
    if (since != null && since >= TIME_RULES.repairMinutes.runwayEmergency) {
      state.airfields.forEach((a) => { a.runwayDamage = clamp(a.runwayDamage - 1.5, 0, 100); });
    }
    if (state.turn >= FULL_TURNS) {
      state.finished = true;
      state.clock = clockForTurn(FULL_TURNS + 1); // 27ターン終了時刻10:00
      state.units.forEach((u) => {
        if (u.status === 'returning' || u.status === 'approaching') u.status = 'returned';
      });
    } else {
      state.turn++;
      state.clock = clockForTurn(state.turn);
    }
    return state;
  }

  // 勝敗判定。監査較正後の既定目標・既定攻撃順序300ラン
  // （中央値約366点・90パーセンタイル約470点）に合わせて閾値を置く。
  // マップ外目標（カネオヘ等）の戦果は含まれないため、史実総戦果の換算値とは一致しない。
  // 途中でも「現在の戦果見込み」として同じ式で評価できる。
  const JUDGE_THRESHOLDS = Object.freeze({ great: 450, victory: 400, draw: 330 });
  function judge(state) {
    let shipScore = 0;
    const sunkShips = [];
    for (const ship of state.ships) {
      const dead = ['sunk', 'capsized', 'disabled'].includes(ship.status);
      if (dead) sunkShips.push(ship.name);
      if (ship.kind === 'battleship') {
        shipScore += dead ? 100 : Math.min(55, ship.damage * 0.55);
      } else if (ship.kind === 'target_ship') {
        shipScore += dead ? 30 : Math.min(20, ship.damage * 0.25);
      } else {
        shipScore += dead ? 25 : Math.min(15, ship.damage * 0.3);
      }
    }
    const nevada = findShip(state, 'nevada');
    // ネバダが航路上で座礁すれば湾口閉塞に近い効果として加点する
    const channelScore = nevada && nevada.status === 'grounded' && nevada.lat <= 21.355 ? 25 : 0;
    const destroyedAircraft = state.airfields.reduce((s, a) => s + a.destroyed, 0);
    const damagedAircraft = state.airfields.reduce((s, a) => s + a.damagedAircraft, 0);
    const airScore = destroyedAircraft * 0.45 + damagedAircraft * 0.15;
    const midgetScore = (state.stats.midgetTorpedoHits || 0) * 10
      + (state.stats.midgetEntered || 0) * 5;
    const lossPenalty = -(state.stats.japaneseLost * 2.2 + state.stats.japaneseDamaged * 0.5);
    const score = Math.round(shipScore + airScore + channelScore + midgetScore + lossPenalty);
    const rank = score >= JUDGE_THRESHOLDS.great ? '大勝利'
      : score >= JUDGE_THRESHOLDS.victory ? '勝利'
        : score >= JUDGE_THRESHOLDS.draw ? '引き分け' : '敗北';
    return {
      score, rank, finished: state.finished, thresholds: JUDGE_THRESHOLDS,
      breakdown: {
        shipScore: Math.round(shipScore), airScore: Math.round(airScore),
        channelScore, midgetScore, lossPenalty: Math.round(lossPenalty),
        sunkShips, destroyedAircraft, damagedAircraft,
        japaneseLost: state.stats.japaneseLost,
        japaneseDamaged: state.stats.japaneseDamaged
      }
    };
  }


  // 保存状態の検証・正規化。破損・版違いセーブで例外・進行不能にならないよう、
  // 構造が正本と合わないものは false を返し、数値は有限化・範囲内へ寄せる。
  function validateState(state) {
    try {
      if (!state || typeof state !== 'object') return false;
      const template = createState({ skipMidget: true });
      if (state.scenarioId !== template.scenarioId) return false;
      if (!['midget', 'air'].includes(state.phase)) return false;
      const idSet = (arr) => arr.map((x) => x && x.id).sort().join(',');
      for (const key of ['units', 'ships', 'airfields', 'midgets']) {
        if (!Array.isArray(state[key]) || state[key].length !== template[key].length) return false;
        if (idSet(state[key]) !== idSet(template[key])) return false;
      }
      state.turn = clamp(Math.floor(state.turn) || 1, 1, FULL_TURNS);
      state.prologueTurn = clamp(Math.floor(state.prologueTurn) || 1, 1, MIDGET_TURNS + 1);
      state.reportScore = clamp(state.reportScore, 0, 999);
      state.rngState = (Number.isFinite(state.rngState) ? state.rngState : state.seed) >>> 0;
      state.alertTurn = state.alertTurn == null ? null
        : clamp(Math.floor(state.alertTurn), -2, FULL_TURNS);
      state.preAlertMinute = Number.isFinite(state.preAlertMinute) ? state.preAlertMinute : null;
      state.finished = state.finished === true;
      if (!state.stats || typeof state.stats !== 'object') state.stats = {};
      for (const key of Object.keys(template.stats)) {
        state.stats[key] = clamp(state.stats[key], 0, 100000);
      }
      if (!Array.isArray(state.log)) state.log = [];
      state.log = state.log.filter((e) => e && typeof e === 'object').slice(-300);
      const unitStatus = ['reserve', 'approaching', 'attacking', 'returning', 'returned', 'lost'];
      for (const unit of state.units) {
        if (!LOADOUTS[unit.loadout] || !unitStatus.includes(unit.status)) return false;
        if (!targetOf(state, unit.targetId)) return false;
        unit.aircraft = clamp(Math.floor(unit.aircraft), 0, unit.initialAircraft || 9);
        unit.damaged = clamp(Math.floor(unit.damaged), 0, 99);
        unit.lost = clamp(Math.floor(unit.lost), 0, 99);
        unit.attackTurn = clamp(Math.floor(unit.attackTurn) || 2, 1, FULL_TURNS);
        unit.lat = clamp(unit.lat, 20, 23); unit.lon = clamp(unit.lon, -160, -156);
        if (!Array.isArray(unit.flights)) unit.flights = flightsOf(unit.aircraft);
      }
      const shipStatus = ['moored', 'drydock', 'sortieing', 'sunk', 'capsized', 'disabled', 'grounded', 'escaped'];
      for (const ship of state.ships) {
        if (!shipStatus.includes(ship.status)) return false;
        ship.damage = clamp(ship.damage, 0, 140);
        ship.fire = clamp(ship.fire, 0, 100);
        ship.flooding = clamp(ship.flooding, 0, 100);
        ship.torpedoHits = clamp(Math.floor(ship.torpedoHits), 0, 99);
        ship.bombHits = clamp(Math.floor(ship.bombHits), 0, 99);
        ship.lat = clamp(ship.lat, 20, 23); ship.lon = clamp(ship.lon, -160, -156);
        ship.speedKt = clamp(ship.speedKt, 0, 20);
        if (!Number.isFinite(ship.sinkThreshold)) {
          ship.sinkThreshold = (SHIP_PROFILE[ship.kind] || SHIP_PROFILE.battleship).sinkThreshold;
        }
      }
      for (const field of state.airfields) {
        field.parked = clamp(Math.floor(field.parked), 0, 999);
        field.destroyed = clamp(Math.floor(field.destroyed), 0, 999);
        field.damagedAircraft = clamp(Math.floor(field.damagedAircraft), 0, 999);
        field.runwayDamage = clamp(field.runwayDamage, 0, 100);
        field.scrambled = clamp(Math.floor(field.scrambled), 0, 99);
        field.denseParking = field.denseParking === true;
      }
      const midgetStatus = ['infiltrating', 'inside', 'escaping', 'escaped', 'sunk', 'stranded'];
      for (const midget of state.midgets) {
        if (!MIDGET_STANCES[midget.stance] || !midgetStatus.includes(midget.status)) return false;
        if (!findShip(state, midget.targetId)) return false;
        midget.lat = clamp(midget.lat, 20, 23); midget.lon = clamp(midget.lon, -160, -156);
        midget.battery = clamp(midget.battery, 0, 100);
        midget.torpedoes = clamp(Math.floor(midget.torpedoes), 0, 2);
        midget.detectedCount = clamp(Math.floor(midget.detectedCount), 0, 99);
      }
      state.clock = state.phase === 'midget'
        ? clockForPrologueTurn(state.prologueTurn) : clockForTurn(state.turn);
      return true;
    } catch (e) { return false; }
  }

  function summary(state) {
    const ships = state.ships;
    return {
      turn: state.turn, clock: state.clock, finished: state.finished,
      judgment: judge(state),
      phase: state.phase, prologueTurn: state.prologueTurn,
      reportScore: state.reportScore, preAlertMinute: state.preAlertMinute,
      readiness: readiness(state),
      midgets: (state.midgets || []).map((m) => ({
        id: m.id, name: m.name, mother: m.mother, status: m.status,
        targetId: m.targetId, stance: m.stance, battery: Math.round(m.battery),
        torpedoes: m.torpedoes, detectedCount: m.detectedCount,
        enteredHarbor: m.enteredHarbor
      })),
      midgetStats: {
        detected: state.stats.midgetDetected, sunk: state.stats.midgetSunk,
        entered: state.stats.midgetEntered,
        torpedoLaunched: state.stats.midgetTorpedoLaunched,
        torpedoHits: state.stats.midgetTorpedoHits
      },
      japanese: {
        units: state.units.length,
        aircraft: state.units.reduce((s, u) => s + u.initialAircraft, 0),
        lost: state.stats.japaneseLost, damaged: state.stats.japaneseDamaged,
        returned: state.units.filter((u) => u.status === 'returned')
          .reduce((s, u) => s + u.aircraft, 0)
      },
      torpedo: { launched: state.stats.torpedoLaunched, hits: state.stats.torpedoHits },
      ships: {
        sunkOrCapsized: ships.filter((s) => s.status === 'sunk' || s.status === 'capsized').map((s) => s.id),
        damaged: ships.filter((s) => s.damage > 0).map((s) => s.id),
        escaped: ships.filter((s) => s.status === 'escaped').map((s) => s.id)
      },
      airfields: state.airfields.map((a) => ({
        id: a.id, destroyed: a.destroyed, damaged: a.damagedAircraft,
        parked: a.parked, scrambled: a.scrambled, runwayDamage: Math.round(a.runwayDamage)
      }))
    };
  }

  global.SolomonPearlHarborScenario = Object.freeze({
    TURN_MINUTES, FULL_TURNS, ATTACK_START_TURN, WAVE2_ENTRY_TURN,
    MIDGET_TURNS, MIDGET_START_MINUTE, MIDGET_STANCES, MIDGET_ORDER,
    TIME_RULES, JAPANESE_ORDER, ROLE_INFO, LOADOUTS, US_AIRFIELD_FORCES,
    clockForTurn, clockForPrologueTurn, minutesToTurns, movementNm, travelTurns, readinessForMinutes,
    splitSquadrons, createState, issueOrder, issueMidgetOrder, orderSortie, resolveAttack,
    advanceTurn, readiness, minutesSinceAlert, summary, judge, JUDGE_THRESHOLDS, validateState
  });
})(typeof window !== 'undefined' ? window : globalThis);
