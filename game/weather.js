(function (global) {
  // 天候二層モデル（2026-12-23 第1段階）:
  //  1) 季節気候ゾーン（モンスーン・梅雨・冬季荒天は現行維持、台風系は
  //     発生域の淡い下地として効果を弱める）
  //  2) 個別ストーム（台風・サイクロン）。weatherSeed＋年＋海域＋番号の
  //     ハッシュから決定的に生成し、個体自体は保存しない。本体乱数は
  //     消費しないため乱数列・リプレイに影響せず、セーブ＆ロードで
  //     引き直せない。効果は気候と個体の最大値を取り二重計上を避ける。
  // 影響は第1段階の3効果（目視索敵発見率・航空索敵幅・上陸受入能力）に
  // 加え、第2段階で航行速度（navMul）・燃料消費（fuelMul）・航空出撃効率
  // （sortieMul）・補給辺通過率（supplyMul）へ接続する。
  // 第3段階で危険度（hazard: 暴風域中心付近の損傷・事故の入口）と
  // 港湾機能（portMul）・飛行場機能（airfieldMul）・洋上給油／積載効率
  // （transferMul）へ接続する。沈没級の結果は入れない。
  // 中心付近（暴風域内）は上陸を中心に各倍率へ追加で効かせる。
  const DEFAULT_SEED = 20261223;
  let currentYear = 1935, currentMonth = 8, currentDay = 15;
  let currentSeed = DEFAULT_SEED;

  // 数値または数値文字列だけをseedとして受け付ける。null・空文字・真偽値・
  // 配列などの欠落相当値は既定seedへ寄せ、前ゲームのseedを引き継がない。
  function normalizeSeed(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return Math.floor(value) >>> 0;
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
      return Math.floor(Number(value)) >>> 0;
    }
    return DEFAULT_SEED;
  }
  const normalizeLon = (lon) => {
    const n = Number(lon);
    if (!Number.isFinite(n)) return 0;
    return ((n + 30) % 360 + 360) % 360 - 30;
  };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  // [id,label,kind,lat,lon,rLat,rLon,月別重み(1-12),maxIntensity,季節移動[dLat,dLon](開始→終了)]
  const WEATHER_ZONES = [
    ['typhoon_nw_pacific', '台風シーズン（北西太平洋）', 'typhoon', 18, 137, 11, 24,
      [0.05, 0, 0, 0, 0.1, 0.45, 0.8, 1, 1, 0.8, 0.45, 0.25], 1.0, [5, -7]],
    ['typhoon_japan', '台風シーズン（日本接近）', 'typhoon', 29, 137, 8, 12,
      [0, 0, 0, 0, 0, 0.15, 0.45, 1, 1, 0.5, 0.1, 0], 0.8, [3, 3]],
    ['typhoon_south_china', '台風シーズン（南シナ海）', 'typhoon', 15, 114, 8, 9,
      [0, 0, 0, 0, 0.1, 0.45, 0.85, 0.9, 1, 1, 0.6, 0.25], 0.85, [1, -3]],
    ['monsoon_sw_indian', '南西モンスーン（インド洋・ベンガル湾）', 'monsoon', 15, 85, 12, 18,
      [0, 0, 0, 0.1, 0.45, 0.9, 1, 1, 0.85, 0.45, 0.1, 0], 0.8, [4, 0]],
    ['cyclone_bay_bengal', 'サイクロンシーズン（ベンガル湾）', 'typhoon', 15, 89, 7, 8,
      [0, 0, 0.15, 0.6, 1, 0.3, 0.1, 0.1, 0.2, 0.7, 1, 0.4], 0.75, [3, 0]],
    ['cyclone_arabian', 'サイクロンシーズン（アラビア海）', 'typhoon', 15, 65, 7, 9,
      [0, 0, 0, 0.2, 0.7, 1, 0.2, 0.1, 0.2, 0.8, 1, 0.3], 0.7, [3, -2]],
    ['monsoon_sw_sea', '南西モンスーン（南シナ海・シャム湾）', 'monsoon', 11, 109, 8, 13,
      [0, 0, 0, 0.1, 0.45, 0.85, 1, 1, 0.9, 0.5, 0.15, 0], 0.65, [3, 1]],
    ['monsoon_ne_sea', '北東モンスーン（南シナ海）', 'monsoon', 13, 114, 9, 10,
      [1, 0.9, 0.55, 0.2, 0, 0, 0, 0, 0.1, 0.5, 0.9, 1], 0.7, [-2, -2]],
    ['monsoon_north_australia', '北西モンスーン（北オーストラリア）', 'monsoon', -13, 134, 6, 12,
      [1, 1, 0.85, 0.45, 0.1, 0, 0, 0, 0, 0.1, 0.45, 0.85], 0.65, [-2, 2]],
    ['cyclone_coral', 'サイクロンシーズン（珊瑚海）', 'typhoon', -15, 156, 8, 13,
      [0.9, 1, 1, 0.55, 0.1, 0, 0, 0, 0, 0.05, 0.3, 0.65], 0.8, [-3, 2]],
    ['cyclone_south_pacific', 'サイクロンシーズン（南太平洋）', 'typhoon', -16, 179, 8, 14,
      [0.9, 1, 1, 0.55, 0.1, 0, 0, 0, 0, 0.05, 0.3, 0.65], 0.8, [-3, 2]],
    ['cyclone_indian', 'サイクロンシーズン（インド洋南部）', 'typhoon', -16, 97, 9, 16,
      [0.9, 1, 0.8, 0.5, 0.1, 0, 0, 0, 0, 0.05, 0.35, 0.7], 0.65, [-2, -4]],
    ['aleutian_storm', '冬季荒天（アリューシャン・北太平洋）', 'storm', 52, 183, 7, 28,
      [1, 0.95, 0.6, 0.3, 0.1, 0, 0, 0, 0, 0.1, 0.4, 0.7], 0.75, [0, 6]],
    ['winter_monsoon_home', '冬季季節風（日本海・本土近海）', 'storm', 38, 134, 6.5, 9,
      [1, 0.95, 0.55, 0.2, 0, 0, 0, 0, 0, 0.15, 0.5, 0.9], 0.55, [-1, 2]],
    ['mei_yu_south', '梅雨前線（華南・台湾・沖縄）', 'rain', 26, 121, 4.5, 7,
      [0, 0, 0.1, 0.45, 0.9, 1, 0.55, 0.1, 0, 0, 0, 0], 0.5, [3, 1]],
    ['mei_yu', '梅雨前線（長江・朝鮮・日本）', 'rain', 31, 126, 6, 15,
      [0, 0, 0, 0, 0.25, 0.9, 1, 0.25, 0, 0, 0, 0], 0.5, [3, 2]]
  ].map(([id, label, kind, lat, lon, rLat, rLon, weights, maxI, drift]) =>
    ({ id, label, kind, lat, lon, rLat, rLon, weights, maxIntensity: maxI, drift }));
  const ZONE_BY_ID = Object.fromEntries(WEATHER_ZONES.map((z) => [z.id, z]));
  // 台風系気候ゾーンの効果係数（個別ストームが主役になるため下地は弱める）
  const TYPHOON_CLIMATE_EFFECT = 0.35;
  const TYPHOON_CLIMATE_DISPLAY = 0.45;

  // 月別重みを「各月15日」の値として日単位で滑らかに補間する（月境界の段差をなくす）
  function seasonalFactor(zone, month, day) {
    const m = ((Math.floor(month == null ? currentMonth : month) - 1) % 12 + 12) % 12 + 1;
    const d = Math.min(31, Math.max(1, Math.floor(day == null ? currentDay : day) || 15));
    const t = (d - 15) / 30; // -0.47..0.53
    const cur = zone.weights[m - 1];
    const other = t >= 0 ? zone.weights[m % 12] : zone.weights[(m + 10) % 12];
    const k = Math.abs(t);
    const smooth = k * k * (3 - 2 * k);
    return cur + (other - cur) * smooth;
  }

  function seasonProgress(zone, month, day) {
    const m = ((Math.floor(month == null ? currentMonth : month) - 1) % 12 + 12) % 12 + 1;
    const d = Math.min(31, Math.max(1, Math.floor(day == null ? currentDay : day) || 15));
    let start = null;
    for (let i = 0; i < 12; i++) {
      const idx = (m - 1 - i + 12) % 12;
      if (zone.weights[idx] <= 0.05) { start = (idx + 1) % 12; break; }
    }
    if (start == null) return 0.5;
    let span = 0;
    for (let i = 0; i < 12; i++) { if (zone.weights[(start + i) % 12] > 0.05) span++; else break; }
    if (!span) return 0.5;
    const elapsed = ((m - 1 - start + 12) % 12) + (d - 1) / 30;
    return Math.min(1, Math.max(0, elapsed / span));
  }

  function zoneCenterAt(zone, month, day) {
    const p = seasonProgress(zone, month, day) - 0.5; // -0.5..0.5
    return { lat: zone.lat + zone.drift[0] * p, lon: zone.lon + zone.drift[1] * p };
  }

  // ---- 個別ストーム生成 -------------------------------------------------
  // 海域は現行ゾーンを流用する。日本接近は独立海域にせず、北西太平洋
  // 個体の進路タイプ（西進／北西進／北上・転向）で表す。
  const STORM_BASINS = [
    { zoneId: 'typhoon_nw_pacific', annual: 20, name: '台風', short: '北西太平洋', genesis: [9, 22, 128, 160] },
    { zoneId: 'typhoon_south_china', annual: 7, name: '台風', short: '南シナ海', genesis: [11, 18, 112, 120] },
    { zoneId: 'cyclone_bay_bengal', annual: 4, name: 'サイクロン', short: 'ベンガル湾', genesis: [10, 16, 85, 93] },
    { zoneId: 'cyclone_arabian', annual: 3, name: 'サイクロン', short: 'アラビア海', genesis: [10, 17, 58, 71] },
    { zoneId: 'cyclone_coral', annual: 5, name: 'サイクロン', short: '珊瑚海', genesis: [-19, -11, 150, 172] },
    { zoneId: 'cyclone_south_pacific', annual: 6, name: 'サイクロン', short: '南太平洋', genesis: [-20, -11, 168, 196] },
    { zoneId: 'cyclone_indian', annual: 5, name: 'サイクロン', short: 'インド洋南部', genesis: [-20, -11, 58, 104] }
  ];
  const MAX_ACTIVE_STORMS = 6;
  const stormYearCache = new Map();

  // 文字列キーから決定的な疑似乱数列を作る（本体乱数は消費しない）
  function hashRng(key) {
    let h = 2166136261 >>> 0;
    const s = String(key);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    let state = h >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // 日付→通日（1970-01-01=0）。Date.UTC と同値の算術換算で、頻繁な
  // getWeatherAt 呼び出しで Date を割り当てない（1899〜2101年で照合済み）。
  const ordinalOf = (year, month, day) => {
    const y = month <= 2 ? year - 1 : year;
    const era = Math.floor(y / 400);
    const yoe = y - era * 400;
    const mp = (month + 9) % 12;
    const doy = Math.floor((153 * mp + 2) / 5) + day - 1;
    const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
    return era * 146097 + doe - 719468;
  };
  const dateOfOrdinal = (ord) => {
    const d = new Date(ord * 86400000);
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
  };
  const distNm = (lat1, lon1, lat2, lon2) => {
    const dLon = ((normalizeLon(lon2) - normalizeLon(lon1) + 540) % 360) - 180;
    return Math.hypot((lat2 - lat1) * 60, dLon * 60 * Math.cos((lat1 + lat2) / 2 * Math.PI / 180));
  };
  const isLandAt = (lat, lon) => {
    try { return typeof global.SolomonSeaRoute?.isLand === 'function' && global.SolomonSeaRoute.isLand(lat, lon); }
    catch (e) { return false; }
  };
  const classOf = (intensity, basinName) => {
    const base = basinName || '台風';
    if (intensity < 0.35) return '熱帯低気圧';
    if (intensity < 0.6) return base;
    if (intensity < 0.8) return `強い${base}`;
    return `猛烈な${base}`;
  };

  // 発生日は海域の季節曲線（月別重みの日単位補間）で重み付けして選ぶ
  function genesisOrdinal(basin, year, rand) {
    const zone = ZONE_BY_ID[basin.zoneId];
    const start = ordinalOf(year, 1, 1);
    const days = ordinalOf(year + 1, 1, 1) - start;
    let total = 0;
    const weights = [];
    for (let i = 0; i < days; i++) {
      const d = dateOfOrdinal(start + i);
      const w = Math.pow(Math.max(0, seasonalFactor(zone, d.month, d.day)), 1.5);
      weights.push(w); total += w;
    }
    let pick = rand() * total;
    for (let i = 0; i < days; i++) { pick -= weights[i]; if (pick <= 0) return start + i; }
    return start + days - 1;
  }

  function buildStormCandidate(basin, year, index, seed) {
    const rand = hashRng(`${seed}|${year}|${basin.zoneId}|${index}`);
    const startOrd = genesisOrdinal(basin, year, rand);
    const lifeDays = 5 + Math.floor(rand() * 11); // 5〜15日
    const [lat0, lat1, lon0, lon1] = basin.genesis;
    let lat = lat0 + rand() * (lat1 - lat0);
    let lon = lon0 + rand() * (lon1 - lon0);
    // 発生位置が陸上なら海側へ寄せる（決定的な再試行）
    for (let k = 0; k < 8 && isLandAt(lat, lon); k++) {
      lat = lat0 + rand() * (lat1 - lat0);
      lon = lon0 + rand() * (lon1 - lon0);
    }
    const south = lat < 0;
    const typeRoll = rand();
    const trackType = basin.zoneId === 'typhoon_nw_pacific'
      ? (typeRoll < 0.45 ? 'west' : typeRoll < 0.75 ? 'northwest' : 'recurve')
      : (typeRoll < 0.7 ? 'west' : 'recurve');
    const peak = 0.32 + Math.pow(rand(), 1.7) * 0.66; // 弱い個体も含め、猛烈な個体は少数
    const radiusNm = Math.round(170 + peak * 260 + rand() * 60);
    let vLat = (south ? -1 : 1) * (0.35 + rand() * 0.65);
    let vLon = -(1.3 + rand() * 1.1);
    if (basin.zoneId === 'cyclone_bay_bengal') { vLat = 0.8 + rand() * 0.6; vLon = -(0.2 + rand() * 0.6); }
    if (basin.zoneId === 'cyclone_arabian') { vLat = 0.7 + rand() * 0.6; vLon = -0.55 + rand() * 0.7; }
    if (basin.zoneId === 'typhoon_south_china') { vLat = 0.45 + rand() * 0.55; vLon = -(0.7 + rand() * 0.7); }
    // 北西太平洋の北西進型は日本・朝鮮方面へ届く緯度まで進める
    if (basin.zoneId === 'typhoon_nw_pacific' && trackType === 'northwest') vLat += 0.35;
    const daily = [];
    let decay = 1;
    for (let age = 0; age <= lifeDays; age++) {
      const t = lifeDays ? age / lifeDays : 1;
      // 勢力包絡: 発達→最盛→衰弱
      const envelope = t < 0.25 ? 0.45 + 0.55 * (t / 0.25)
        : t > 0.75 ? 1 - 0.75 * ((t - 0.75) / 0.25) : 1;
      daily.push({
        ord: startOrd + age, lat, lon,
        intensity: clamp(peak * envelope * decay, 0, 1),
        onLand: isLandAt(lat, lon)
      });
      // 次の日の位置へ進める。転向型は後半に進路を曲げる
      const turn = trackType === 'recurve' ? clamp((t - 0.45) / 0.4, 0, 1) : 0;
      const stepLat = vLat + (south ? -1 : 1) * turn * 1.6; // 転向後は偏西風帯へ速く進む
      const stepLon = vLon + turn * 2.0;
      lat = clamp(lat + stepLat, -52, 56);
      lon = normalizeLon(lon + stepLon);
      // 上陸・高緯度入りで急衰弱する
      if (isLandAt(lat, lon)) decay *= 0.55;
      if (Math.abs(lat) > 38) decay *= 0.72;
      if (Math.abs(lat) > 46) decay *= 0.6;
    }
    return {
      id: `${basin.zoneId}-${year}-${index}`, basinId: basin.zoneId, basinName: basin.name, basinShort: basin.short,
      year, index, startOrd, endOrd: startOrd + lifeDays, lifeDays, peak, radiusNm,
      trackType, daily, priority: rand()
    };
  }

  // 年単位で全海域の候補を生成し、同時活動が最大6個になるよう決定的に間引く
  function stormsOfYear(year, seed) {
    const landReady = typeof global.SolomonSeaRoute?.isLand === 'function' && Array.isArray(global.SolomonCoastline);
    const key = `${seed}|${year}`;
    if (landReady && stormYearCache.has(key)) return stormYearCache.get(key);
    const candidates = [];
    STORM_BASINS.forEach((basin) => {
      for (let i = 0; i < basin.annual; i++) candidates.push(buildStormCandidate(basin, year, i, seed));
    });
    // 年ごとの活発さ（海域ごとに決定的に0.65〜1.35倍）で採用数を振らせる
    const varied = candidates.filter((c) => {
      const yearRand = hashRng(`${seed}|${year}|${c.basinId}|annual`)();
      const factor = 0.65 + yearRand * 0.7;
      return hashRng(`${seed}|${year}|${c.id}|annual-pick`)() < factor;
    });
    varied.sort((a, b) => (a.startOrd - b.startOrd) || (a.priority - b.priority));
    const accepted = [];
    const activeOn = (ord) => accepted.filter((s) => ord >= s.startOrd && ord <= s.endOrd).length;
    varied.forEach((c) => {
      let ok = true;
      for (let ord = c.startOrd; ord <= c.endOrd; ord++) {
        if (activeOn(ord) >= MAX_ACTIVE_STORMS) { ok = false; break; }
      }
      if (ok) accepted.push(c);
    });
    // 海域ごとに発生順で番号を振る（台風7号など）
    STORM_BASINS.forEach((basin) => {
      accepted.filter((s) => s.basinId === basin.zoneId)
        .sort((a, b) => a.startOrd - b.startOrd)
        .forEach((s, i) => { s.number = i + 1; s.label = `${basin.short}・${basin.name}${i + 1}号`; });
    });
    // 陸地判定の読み込み前に生成した個体は正本としてキャッシュしない。
    // 読み込み後は同じseed・年で常に同じ個体へ収束させる。
    if (landReady) {
      if (stormYearCache.size > 24) stormYearCache.clear();
      stormYearCache.set(key, accepted);
    }
    return accepted;
  }

  function stormStateAt(storm, ord) {
    if (ord < storm.startOrd || ord > storm.endOrd) return null;
    const d = storm.daily[ord - storm.startOrd];
    if (!d) return null;
    return { lat: d.lat, lon: d.lon, intensity: d.intensity, onLand: d.onLand };
  }

  // 情報公開: 観測点（自軍・同盟の拠点／艦隊）からの距離で中心をぼかす。
  // 猛烈な個体は遠方でも概略位置が見える。ぼかし方向は個体ごとに固定し、
  // 日ごとに跳ばない。
  function discloseStorm(storm, state, ord, observerPoints) {
    const pts = Array.isArray(observerPoints) ? observerPoints : null;
    let precision = 1, offsetLat = 0, offsetLon = 0, uncertaintyNm = 0;
    if (pts) {
      const nearestNm = pts.length
        ? Math.min(...pts.map((p) => distNm(state.lat, state.lon, p.lat, p.lon)))
        : Infinity;
      const severe = state.intensity >= 0.8;
      if (nearestNm <= 600) precision = 1;
      else if (nearestNm <= 1500) precision = 0.65;
      else precision = severe ? 0.5 : 0.3;
      const blurDeg = precision >= 1 ? 0 : (severe ? 1.1 : 2.6) * (1 - precision + 0.35);
      uncertaintyNm = Math.round(blurDeg * 60);
      if (blurDeg > 0) {
        const rand = hashRng(`blur|${storm.id}`);
        const ang = rand() * Math.PI * 2;
        offsetLat = Math.sin(ang) * blurDeg;
        offsetLon = Math.cos(ang) * blurDeg / Math.max(0.35, Math.cos(state.lat * Math.PI / 180));
      }
    }
    // 表示用には真値を残さない。勢力・半径は階級帯へ丸め、予報位置の
    // ぼかしは日数ごとに変えて移動ベクトルの正確な読み取りを防ぐ。
    const displayIntensity = precision >= 1 ? state.intensity
      : state.intensity >= 0.8 ? 0.85 : state.intensity >= 0.55 ? 0.65
        : state.intensity >= 0.35 ? 0.45 : 0.25;
    const displayRadiusNm = precision >= 1 ? storm.radiusNm
      : Math.round(storm.radiusNm / 100) * 100;
    const forecast = [3, 6].map((days) => {
      const fs = stormStateAt(storm, ord + days);
      if (!fs || fs.intensity < 0.12) return null;
      let fLat = fs.lat + offsetLat, fLon = fs.lon + offsetLon;
      if (precision < 1) {
        const rand = hashRng(`blur-fc|${storm.id}|${days}`);
        const ang = rand() * Math.PI * 2;
        const extra = (1 - precision) * 1.4;
        fLat += Math.sin(ang) * extra;
        fLon += Math.cos(ang) * extra / Math.max(0.35, Math.cos(fs.lat * Math.PI / 180));
      }
      return {
        days, lat: fLat, lon: normalizeLon(fLon),
        intensity: precision >= 1 ? fs.intensity
          : fs.intensity >= 0.8 ? 0.85 : fs.intensity >= 0.55 ? 0.65
            : fs.intensity >= 0.35 ? 0.45 : 0.25,
        uncertaintyNm: Math.round(90 + days * 55 + (1 - precision) * 260)
      };
    }).filter(Boolean);
    const farClass = state.intensity >= 0.8 ? `猛烈な${storm.basinName}（推定）`
      : state.intensity >= 0.55 ? `強い${storm.basinName}（推定）`
        : state.intensity >= 0.35 ? `${storm.basinName}（推定）`
          : `熱帯低気圧相当（推定）`;
    return {
      id: storm.id, basinId: storm.basinId, label: storm.label, number: storm.number,
      lat: state.lat + offsetLat, lon: normalizeLon(state.lon + offsetLon),
      intensity: displayIntensity, radiusNm: displayRadiusNm,
      classLabel: precision >= 0.65 ? classOf(state.intensity, storm.basinName) : farClass,
      precision, uncertaintyNm,
      onLand: state.onLand, forecast
    };
  }

  const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  function resolveDate(year, month, day) {
    const y = typeof year === 'number' && Number.isFinite(year) ? Math.floor(year) : currentYear;
    const m = typeof month === 'number' && Number.isFinite(month) ? Math.floor(month) : currentMonth;
    const d = typeof day === 'number' && Number.isFinite(day) ? Math.floor(day) : currentDay;
    const clampedYear = clamp(y, 1900, 2100);
    const clampedMonth = clamp(m, 1, 12);
    const leap = clampedMonth === 2
      && (clampedYear % 4 === 0 && (clampedYear % 100 !== 0 || clampedYear % 400 === 0)) ? 1 : 0;
    return { year: clampedYear, month: clampedMonth, day: clamp(d, 1, DAYS_IN_MONTH[clampedMonth - 1] + leap) };
  }

  // 日付単位キャッシュ（2026-12-24軽量化）: 同じ評価日で地点だけが違う
  // 呼び出し（補給辺の標本・全艦隊・全拠点）が大半のため、日付だけで決まる
  // 気候係数・ゾーン中心と、seed＋日付で決まる活動中ストーム一覧を保持する。
  // 値は従来計算と同一で、キャッシュは結果を変えない。
  const climateDayCache = new Map(); // month*32+day -> [{zone, sf, lat, lon}]（sf>0.01のみ、ゾーン順）
  function climateZonesAt(month, day) {
    const key = month * 32 + day;
    let entries = climateDayCache.get(key);
    if (!entries) {
      entries = [];
      for (const z of WEATHER_ZONES) {
        const sf = seasonalFactor(z, month, day);
        if (sf <= 0.01) continue;
        const c = zoneCenterAt(z, month, day);
        entries.push({ zone: z, sf, lat: c.lat, lon: c.lon });
      }
      if (climateDayCache.size > 400) climateDayCache.clear();
      climateDayCache.set(key, entries);
    }
    return entries;
  }
  const isLandReady = () => typeof global.SolomonSeaRoute?.isLand === 'function' && Array.isArray(global.SolomonCoastline);
  const activeStormCache = new Map(); // seed|ord -> [{storm, state, nLon}]（勢力0.12以上）
  function activeStormsAt(year, ord, seed) {
    // 陸地判定の読み込み前に生成した個体は正本として保持しない
    // （stormsOfYear の方針と同じ。読み込み後は同じ個体へ収束させる）。
    const cacheable = isLandReady();
    const key = seed + '|' + ord;
    if (cacheable) {
      const hit = activeStormCache.get(key);
      if (hit) return hit;
    }
    const out = [];
    for (const y of [year - 1, year]) {
      for (const storm of stormsOfYear(y, seed)) {
        const state = stormStateAt(storm, ord);
        if (state && state.intensity >= 0.12) out.push({ storm, state, nLon: normalizeLon(state.lon) });
      }
    }
    if (cacheable) {
      if (activeStormCache.size > 64) activeStormCache.clear();
      activeStormCache.set(key, out);
    }
    return out;
  }

  // その日に活動中の個別ストーム。opts: {seed, observerPoints}
  // observerPoints を渡すと情報公開用のぼかしが入る。渡さなければ正確値。
  function getStormsAt(year, month, day, opts = {}) {
    if (!opts || typeof opts !== 'object') opts = {};
    const d = resolveDate(year, month, day);
    const seed = opts.seed == null ? currentSeed : normalizeSeed(opts.seed);
    const ord = ordinalOf(d.year, d.month, d.day);
    const out = activeStormsAt(d.year, ord, seed)
      .map(({ storm, state }) => discloseStorm(storm, state, ord, opts.observerPoints));
    return out.sort((a, b) => b.intensity - a.intensity);
  }

  // 拠点／艦隊詳細用: 接近中（現在または3日後予報で近い）個体を1件返す
  function getApproachingStorm(lat, lon, year, month, day, opts = {}) {
    if (!opts || typeof opts !== 'object') opts = {};
    const d = resolveDate(year, month, day);
    const byId = new Map();
    // 現在だけでなく次ターンまでの3日間を日単位で見て、途中で暴風域へ
    // 入って離れる個体や、明日発生する個体も拾う。
    for (let add = 0; add <= 3; add++) {
      const dt = new Date(Date.UTC(d.year, d.month - 1, d.day + add));
      getStormsAt(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate(), opts)
        .forEach((s) => {
          const dist = distNm(lat, lon, s.lat, s.lon);
          const cur = byId.get(s.id) || { storm: s, days: [] };
          cur.days[add] = { dist, storm: s };
          byId.set(s.id, cur);
        });
    }
    let best = null;
    byId.forEach(({ storm, days }) => {
      const nowNm = days[0] ? days[0].dist : Infinity;
      const future = days.slice(1).filter(Boolean);
      const minFutureNm = future.length ? Math.min(...future.map((x) => x.dist)) : Infinity;
      const in3Nm = days[3] ? days[3].dist : Infinity;
      const score = Math.min(nowNm, minFutureNm);
      if (score > 1000 + (storm.uncertaintyNm || 0)) return;
      const unc = storm.uncertaintyNm || 0;
      const candidate = {
        ...storm, score,
        distanceNm: Number.isFinite(nowNm) ? Math.round(nowNm) : null,
        in3DaysNm: Number.isFinite(in3Nm) ? Math.round(in3Nm) : null,
        // ぼかしがある場合は断定せず、可能性として分ける
        inStormRadius: Number.isFinite(nowNm) && nowNm + unc <= storm.radiusNm,
        possibleStormRadius: Number.isFinite(nowNm) && nowNm - unc <= storm.radiusNm,
        nextTurnStormRadius: Number.isFinite(minFutureNm) && minFutureNm + unc <= storm.radiusNm,
        nextTurnPossibleStormRadius: Number.isFinite(minFutureNm) && minFutureNm - unc <= storm.radiusNm
      };
      if (!best || score < best.score) best = candidate;
    });
    return best;
  }

  function climateAt(la, nLon, month, day) {
    let best = null;
    for (const e of climateZonesAt(month, day)) {
      const z = e.zone;
      const dLon = Math.abs(((nLon - e.lon + 540) % 360) - 180);
      const q = Math.hypot((la - e.lat) / z.rLat, dLon / z.rLon);
      if (q >= 1) continue;
      const raw = z.maxIntensity * e.sf * (1 - q * q);
      const effect = z.kind === 'typhoon' ? raw * TYPHOON_CLIMATE_EFFECT : raw;
      if (!best || effect > best.effect) best = { zone: z, raw, effect };
    }
    return best;
  }

  // 種別ごとの低下係数（効果量0.08〜1を0〜1へ写して掛ける）。
  // 第2段階: 航行・燃料・出撃・補給。避ける・待つ判断が生まれる程度に
  // し、中心付近の追加分と合わせても下限で止める（過度な罰にしない）。
  // 第3段階: 港湾・飛行場・移送。荷役と給油ホースは波浪に弱く、
  // 飛行場は滑走路冠水・横風で受入が細る（出撃機数はsortieMul側）。
  const DROP_BY_KIND = {
    typhoon: { recon: 0.22, landing: 0.25, nav: 0.35, fuel: 0.45, sortie: 0.45, supply: 0.30, port: 0.55, airfield: 0.50, transfer: 0.65 },
    monsoon: { recon: 0.12, landing: 0.15, nav: 0.12, fuel: 0.15, sortie: 0.18, supply: 0.10, port: 0.20, airfield: 0.18, transfer: 0.28 },
    storm: { recon: 0.15, landing: 0.16, nav: 0.18, fuel: 0.22, sortie: 0.22, supply: 0.14, port: 0.25, airfield: 0.22, transfer: 0.35 },
    rain: { recon: 0.10, landing: 0.08, nav: 0.04, fuel: 0.05, sortie: 0.12, supply: 0.04, port: 0.08, airfield: 0.12, transfer: 0.08 }
  };
  const ZERO_DROP = { recon: 0, landing: 0, nav: 0, fuel: 0, sortie: 0, supply: 0, port: 0, airfield: 0, transfer: 0 };

  function getWeatherAt(lat, lon, month, day, year, opts = {}) {
    if (!opts || typeof opts !== 'object') opts = {};
    const d = resolveDate(year, month, day);
    const la = Number(lat) || 0, nLon = normalizeLon(Number(lon) || 0);
    const climate = climateAt(la, nLon, d.month, d.day);
    // 個別ストームの局地効果（正確値で評価する。表示のぼかしは別経路）
    let stormHit = null, centerFactor = 1, hazardBest = 0, hazardStorm = null;
    const seed = opts.seed == null ? currentSeed : normalizeSeed(opts.seed);
    const ord = ordinalOf(d.year, d.month, d.day);
    for (const { storm, state, nLon: stormNLon } of activeStormsAt(d.year, ord, seed)) {
      // distNm と同式（経度正規化は地点・個体とも事前に済ませる）
      const dLonDeg = ((stormNLon - nLon + 540) % 360) - 180;
      const dist = Math.hypot((state.lat - la) * 60,
        dLonDeg * 60 * Math.cos((la + state.lat) / 2 * Math.PI / 180));
      const q = dist / Math.max(1, storm.radiusNm * 1.8);
      if (q >= 1) continue;
      const local = state.intensity * (1 - q * q);
      if (!stormHit || local > stormHit.local) {
        stormHit = {
          storm: { ...storm, intensity: state.intensity, classLabel: classOf(state.intensity, storm.basinName) },
          local, distNm: dist, radiusRatio: dist / Math.max(1, storm.radiusNm)
        };
      }
      // 中心上陸の追加抑制は全個体で判定し、半径比・勢力で滑らかに効かせる
      const ratio = dist / Math.max(1, storm.radiusNm);
      const ratioK = clamp((0.7 - ratio) / 0.4, 0, 1);
      const intensityK = clamp((state.intensity - 0.45) / 0.2, 0, 1);
      centerFactor = Math.min(centerFactor, 1 - 0.45 * ratioK * intensityK);
      // 危険度は個体ごとに計算する（別個体の中心近さ×別個体の勢力を混ぜない）
      const hz = ratioK * intensityK * clamp((state.intensity - 0.45) / 0.35, 0, 1);
      if (hz > hazardBest) { hazardBest = hz; hazardStorm = storm; }
    }
    const climateEffect = climate && climate.raw >= 0.08 ? climate.effect : 0;
    const stormEffect = stormHit && stormHit.local >= 0.08 ? stormHit.local : 0;
    if (climateEffect <= 0 && stormEffect <= 0) {
      return { kind: 'fair', label: '好天', intensity: 0, reconMul: 1, airMul: 1, landingMul: 1,
        navMul: 1, fuelMul: 1, sortieMul: 1, supplyMul: 1,
        hazard: 0, portMul: 1, airfieldMul: 1, transferMul: 1, zoneId: null, stormId: null, hazardStormId: null, hazardStormLabel: null };
    }
    // 気候と個別ストームの低下は大きい方だけを効かせる（二重計上回避）。
    // オブジェクトを作らず係数表×効果量のスカラーで最大値を取る。
    const cI = climateEffect > 0 ? clamp((climateEffect - 0.08) / 0.92, 0, 1) : 0;
    const sI = stormEffect > 0 ? clamp((stormEffect - 0.08) / 0.92, 0, 1) : 0;
    const cDrop = climateEffect > 0 ? (DROP_BY_KIND[climate.zone.kind] || DROP_BY_KIND.rain) : ZERO_DROP;
    const sDrop = stormEffect > 0 ? DROP_BY_KIND.typhoon : ZERO_DROP;
    const reconDrop = Math.max(cDrop.recon * cI, sDrop.recon * sI);
    let landingMul = 1 - Math.max(cDrop.landing * cI, sDrop.landing * sI);
    // 中心付近（暴風域内）の上陸は追加で強く抑える
    const centerLanding = centerFactor < 0.8;
    landingMul *= centerFactor;
    // 中心付近の追加分は上陸より緩やかに効かせる（centerFactor 0.55〜1）
    const navMul = clamp((1 - Math.max(cDrop.nav * cI, sDrop.nav * sI)) * (0.75 + 0.25 * centerFactor), 0.55, 1);
    // fuelMulは時間当たり消費。航程当たり（fuelMul/navMul）が最大約1.6倍に
    // 収まるよう、減速分を差し引く（荒天で減速すれば時間当たり消費は増えない）。
    const fuelMul = clamp(navMul * (1 + Math.max(cDrop.fuel * cI, sDrop.fuel * sI)) * (1.15 - 0.15 * centerFactor), 0.5, 1.6);
    const sortieMul = clamp((1 - Math.max(cDrop.sortie * cI, sDrop.sortie * sI)) * (0.6 + 0.4 * centerFactor), 0.45, 1);
    const supplyMul = clamp((1 - Math.max(cDrop.supply * cI, sDrop.supply * sI)) * (0.85 + 0.15 * centerFactor), 0.65, 1);
    const portMul = clamp((1 - Math.max(cDrop.port * cI, sDrop.port * sI)) * (0.7 + 0.3 * centerFactor), 0.35, 1);
    const airfieldMul = clamp((1 - Math.max(cDrop.airfield * cI, sDrop.airfield * sI)) * (0.72 + 0.28 * centerFactor), 0.4, 1);
    const transferMul = clamp((1 - Math.max(cDrop.transfer * cI, sDrop.transfer * sI)) * (0.55 + 0.45 * centerFactor), 0.25, 1);
    // 危険度は個別ストーム中心付近だけが主。気候（モンスーン・冬季荒天）は
    // 季節平均の荒れとして小さく上限を置き、損傷判定の閾値には届かせない。
    const hazard = clamp(Math.max(
      hazardBest,
      climateEffect > 0 && climate.zone.kind !== 'typhoon' ? Math.min(0.18, climateEffect * 0.25) : 0
    ), 0, 1);
    const stormDominant = stormEffect >= climateEffect && stormEffect > 0;
    const intensity = Math.max(climateEffect, stormEffect);
    return {
      kind: stormDominant ? 'typhoon' : climate.zone.kind,
      label: stormDominant
        ? `${stormHit.storm.label}（${stormHit.storm.classLabel}${centerLanding ? '・暴風域内' : ''}）`
        : climate.zone.label,
      intensity: Number(intensity.toFixed(3)),
      climateIntensity: Number(climateEffect.toFixed(3)),
      stormIntensity: Number(stormEffect.toFixed(3)),
      zoneId: stormDominant ? stormHit.storm.basinId : climate.zone.id,
      stormId: stormHit && stormEffect > 0 ? stormHit.storm.id : null,
      stormLabel: stormHit && stormEffect > 0 ? stormHit.storm.label : null,
      hazardStormId: hazardStorm && hazardBest > 0 ? hazardStorm.id : null,
      hazardStormLabel: hazardStorm && hazardBest > 0 ? hazardStorm.label : null,
      stormDistanceNm: stormHit && stormEffect > 0 ? Math.round(stormHit.distNm) : null,
      inStormRadius: Boolean(stormHit && stormEffect > 0 && stormHit.radiusRatio <= 1),
      centerLandingPenalty: centerLanding,
      reconMul: Number((1 - reconDrop).toFixed(3)),
      airMul: Number((1 - reconDrop).toFixed(3)),
      landingMul: Number(landingMul.toFixed(3)),
      navMul: Number(navMul.toFixed(3)),
      fuelMul: Number(fuelMul.toFixed(3)),
      sortieMul: Number(sortieMul.toFixed(3)),
      supplyMul: Number(supplyMul.toFixed(3)),
      hazard: Number(hazard.toFixed(3)),
      portMul: Number(portMul.toFixed(3)),
      airfieldMul: Number(airfieldMul.toFixed(3)),
      transferMul: Number(transferMul.toFixed(3))
    };
  }

  // その日付に表示すべき気候海域（移動後の中心・強度つき）。
  // 台風系は発生域の淡い下地として表示強度を落とす。
  function getSeasonalZones(month, day) {
    return WEATHER_ZONES.map((z) => {
      const c = zoneCenterAt(z, month, day);
      const seasonFactor = seasonalFactor(z, month, day);
      const raw = z.maxIntensity * seasonFactor;
      // seasonFactorは表示専用（季節の盛り判定）。発生確率・効果には使わない
      return { ...z, lat: c.lat, lon: c.lon, rawIntensity: raw, seasonFactor, climate: true,
        intensity: z.kind === 'typhoon' ? raw * TYPHOON_CLIMATE_DISPLAY : raw };
    }).filter((z) => z.rawIntensity >= 0.12);
  }

  function setSeed(seed) {
    currentSeed = normalizeSeed(seed);
    return currentSeed;
  }
  function setDatePlusDays(year, month, day, addDays, seed) {
    const dt = new Date(Date.UTC(year, month - 1, day + (Number(addDays) || 0)));
    return setDate(dt.getUTCMonth() + 1, dt.getUTCDate(), dt.getUTCFullYear(), seed);
  }
  function setDate(month, day, year, seed) {
    const m = Math.floor(Number(month));
    if (m >= 1 && m <= 12) currentMonth = m;
    const d = Math.floor(Number(day));
    if (d >= 1 && d <= 31) currentDay = d;
    const y = Math.floor(Number(year));
    if (Number.isFinite(y) && y >= 1900 && y <= 2100) currentYear = y;
    if (seed != null) setSeed(seed);
    return { year: currentYear, month: currentMonth, day: currentDay, seed: currentSeed };
  }

  global.SolomonWeather = {
    getWeatherAt, getSeasonalZones, getStormsAt, getApproachingStorm,
    setDate, setDatePlusDays, setSeed, normalizeSeed,
    getCurrentDate: () => ({ year: currentYear, month: currentMonth, day: currentDay, seed: currentSeed }), DEFAULT_SEED, MAX_ACTIVE_STORMS,
    zoneCenterAt, seasonalFactor
  };
})(window);
