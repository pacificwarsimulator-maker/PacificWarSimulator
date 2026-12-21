(function (global) {
  // 季節天候（モンスーン・台風シーズン等）。日付（月日）と位置だけで決まる決定論的モデルで、
  // セーブには何も保存しない（旧セーブ互換のため）。影響は保守的に小さく接続する:
  // 索敵発見率・航空索敵幅・上陸受入能力への軽い低下のみ。
  // 再監査2026-12-21: 従来は中心固定・月境界で強度が段差になっていたため、
  // 月別重みを日単位で連続補間し、ゾーン中心も季節の進行で移動させる
  // （台風の発生域は季節後半に北西へ、梅雨前線は北上、モンスーンは内陸へ進む）。
  let currentMonth = 8, currentDay = 15; // 戦略画面・ターン処理が setDate で更新する
  const normalizeLon = (lon) => (lon < -30 ? lon + 360 : lon);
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
    ['monsoon_sw_sea', '南西モンスーン（南シナ海・タイ湾）', 'monsoon', 11, 109, 8, 13,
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
      [1, 0.95, 0.6, 0.3, 0.1, 0, 0, 0, 0.1, 0.4, 0.7, 0.95], 0.75, [0, 6]],
    ['winter_monsoon_home', '冬季季節風（日本海・本土近海）', 'storm', 38, 134, 6.5, 9,
      [1, 0.95, 0.55, 0.2, 0, 0, 0, 0, 0, 0.15, 0.5, 0.9], 0.55, [-1, 2]],
    ['mei_yu_south', '梅雨前線（華南・台湾・沖縄）', 'rain', 26, 121, 4.5, 7,
      [0, 0, 0.1, 0.45, 0.9, 1, 0.55, 0.1, 0, 0, 0, 0], 0.5, [3, 1]],
    ['mei_yu', '梅雨前線（長江・朝鮮・日本）', 'rain', 31, 126, 6, 15,
      [0, 0, 0, 0, 0.25, 0.9, 1, 0.25, 0, 0, 0, 0], 0.5, [3, 2]]
  ].map(([id, label, kind, lat, lon, rLat, rLon, weights, maxI, drift]) =>
    ({ id, label, kind, lat, lon, rLat, rLon, weights, maxIntensity: maxI, drift }));

  // 月別重みを「各月15日」の値として日単位で滑らかに補間する（月境界の段差をなくす）
  function seasonalFactor(zone, month, day) {
    const m = ((Math.floor(month == null ? currentMonth : month) - 1) % 12 + 12) % 12 + 1;
    const d = Math.min(31, Math.max(1, Math.floor(day == null ? currentDay : day) || 15));
    // 15日を中心に前後月の重みへ寄せる。15日ちょうどで当月の重みになる
    const t = (d - 15) / 30; // -0.47..0.53
    const cur = zone.weights[m - 1];
    const other = t >= 0 ? zone.weights[m % 12] : zone.weights[(m + 10) % 12];
    const k = Math.abs(t);
    const smooth = k * k * (3 - 2 * k);
    return cur + (other - cur) * smooth;
  }

  // 季節の進行度（重みが立ち上がってから下がるまでの位置 0..1）で中心を移動させる。
  // 年内通日を重み曲線の重心前後で正規化する近似: 重みの累積分布の分位点を使う。
  function seasonProgress(zone, month, day) {
    const m = ((Math.floor(month == null ? currentMonth : month) - 1) % 12 + 12) % 12 + 1;
    const d = Math.min(31, Math.max(1, Math.floor(day == null ? currentDay : day) || 15));
    // 活動期（重み>0.05）の開始月から測った経過月数（年跨ぎ対応）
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

  function getWeatherAt(lat, lon, month, day) {
    const nLon = normalizeLon(Number(lon) || 0), la = Number(lat) || 0;
    let best = null;
    WEATHER_ZONES.forEach((z) => {
      const sf = seasonalFactor(z, month, day);
      if (sf <= 0.01) return;
      const c = zoneCenterAt(z, month, day);
      const dLon = Math.abs(((nLon - c.lon + 540) % 360) - 180);
      const q = Math.hypot((la - c.lat) / z.rLat, dLon / z.rLon);
      if (q >= 1) return;
      const intensity = z.maxIntensity * sf * (1 - q * q);
      if (!best || intensity > best.intensity) best = { zone: z, intensity };
    });
    if (!best || best.intensity < 0.08) {
      return { kind: 'fair', label: '好天', intensity: 0, reconMul: 1, airMul: 1, landingMul: 1, zoneId: null };
    }
    // 閾値0.08で倍率が1.0へ連続接続するよう実効強度を再スケールする（段差防止）
    const i = Math.min(1, (best.intensity - 0.08) / 0.92), kind = best.zone.kind;
    const reconDrop = kind === 'typhoon' ? 0.22 : kind === 'monsoon' ? 0.12 : kind === 'storm' ? 0.15 : 0.10;
    const landingDrop = kind === 'typhoon' ? 0.25 : kind === 'monsoon' ? 0.15 : kind === 'storm' ? 0.16 : 0.08;
    return {
      kind, label: best.zone.label, intensity: Number(best.intensity.toFixed(3)), zoneId: best.zone.id,
      reconMul: Number((1 - reconDrop * i).toFixed(3)),
      airMul: Number((1 - reconDrop * i).toFixed(3)),
      landingMul: Number((1 - landingDrop * i).toFixed(3))
    };
  }

  // その日付に表示すべき天候海域（移動後の中心・強度つき）
  function getSeasonalZones(month, day) {
    return WEATHER_ZONES.map((z) => {
      const c = zoneCenterAt(z, month, day);
      return { ...z, lat: c.lat, lon: c.lon, intensity: z.maxIntensity * seasonalFactor(z, month, day) };
    }).filter((z) => z.intensity >= 0.12);
  }

  function setDate(month, day) {
    const m = Math.floor(Number(month));
    if (m >= 1 && m <= 12) currentMonth = m;
    const d = Math.floor(Number(day));
    if (d >= 1 && d <= 31) currentDay = d;
    return { month: currentMonth, day: currentDay };
  }
  function setMonth(month, day) { return setDate(month, day).month; }

  global.SolomonWeather = { getWeatherAt, getSeasonalZones, setMonth, setDate, zoneCenterAt, seasonalFactor };
})(window);
