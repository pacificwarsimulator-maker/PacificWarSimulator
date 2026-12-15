(function (global) {
  // 季節天候（モンスーン・台風シーズン等）。月と位置だけで決まる決定論的モデルで、
  // セーブには何も保存しない（旧セーブ互換のため）。影響は保守的に小さく接続する:
  // 索敵発見率・航空索敵幅・上陸受入能力への軽い低下のみ。
  let currentMonth = 8; // 戦略画面・ターン処理が setMonth で更新する。単体戦術（ソロモン8月）の既定値

  const normalizeLon = (lon) => (lon < -30 ? lon + 360 : lon);
  // [id, label, kind, centerLat, centerLon, radiusLat, radiusLon, peakMonths, shoulderMonths, maxIntensity]
  const WEATHER_ZONES = [
    ['typhoon_nw_pacific', '台風シーズン（北西太平洋）', 'typhoon', 19, 137, 13, 24, [7, 8, 9, 10], [6, 11], 1.0],
    ['typhoon_south_china', '台風シーズン（南シナ海）', 'typhoon', 15, 114, 8, 9, [7, 8, 9], [6, 10], 0.85],
    ['monsoon_sw_indian', '南西モンスーン（インド洋・ベンガル湾）', 'monsoon', 13, 86, 11, 17, [6, 7, 8, 9], [5, 10], 0.8],
    ['monsoon_sw_sea', '南西モンスーン（南シナ海・タイ湾）', 'monsoon', 11, 108, 8, 10, [6, 7, 8], [5, 9], 0.65],
    ['monsoon_ne_sea', '北東モンスーン（南シナ海）', 'monsoon', 13, 112, 9, 9, [11, 12, 1], [10, 2], 0.7],
    ['cyclone_coral', 'サイクロンシーズン（珊瑚海）', 'typhoon', -16, 155, 8, 13, [1, 2, 3], [12, 4], 0.8],
    ['cyclone_south_pacific', 'サイクロンシーズン（南太平洋）', 'typhoon', -17, 178, 8, 14, [1, 2, 3], [12, 4], 0.8],
    ['cyclone_indian', 'サイクロンシーズン（インド洋南部）', 'typhoon', -16, 88, 9, 14, [1, 2], [12, 3], 0.65],
    ['aleutian_storm', '冬季荒天（アリューシャン・北太平洋）', 'storm', 52, 178, 7, 26, [12, 1, 2], [11, 3], 0.75],
    ['winter_monsoon_home', '冬季季節風（日本海・本土近海）', 'storm', 37, 136, 7, 11, [12, 1, 2], [11, 3], 0.55],
    ['mei_yu', '梅雨前線（華中・東シナ海）', 'rain', 30, 120, 6, 10, [6, 7], [5, 8], 0.5]
  ].map(([id, label, kind, lat, lon, rLat, rLon, peak, shoulder, maxI]) =>
    ({ id, label, kind, lat, lon, rLat, rLon, peak, shoulder, maxIntensity: maxI }));

  function seasonalFactor(zone, month) {
    const m = ((Math.floor(month == null ? currentMonth : month) - 1) % 12 + 12) % 12 + 1;
    if (zone.peak.includes(m)) return 1;
    if (zone.shoulder.includes(m)) return 0.45;
    return 0;
  }

  // 位置・月の天候。intensity 0..1 と、システム影響の倍率を返す。
  function getWeatherAt(lat, lon, month) {
    const nLon = normalizeLon(Number(lon) || 0), la = Number(lat) || 0;
    let best = null;
    WEATHER_ZONES.forEach((z) => {
      const sf = seasonalFactor(z, month);
      if (!sf) return;
      const dLon = Math.abs(((nLon - z.lon + 540) % 360) - 180);
      const q = Math.hypot((la - z.lat) / z.rLat, dLon / z.rLon);
      if (q >= 1) return;
      const intensity = z.maxIntensity * sf * (1 - q * q);
      if (!best || intensity > best.intensity) best = { zone: z, intensity };
    });
    if (!best || best.intensity < 0.08) {
      return { kind: 'fair', label: '好天', intensity: 0, reconMul: 1, airMul: 1, landingMul: 1, zoneId: null };
    }
    const i = Math.min(1, best.intensity), kind = best.zone.kind;
    const reconDrop = kind === 'typhoon' ? 0.22 : kind === 'monsoon' ? 0.12 : kind === 'storm' ? 0.15 : 0.10;
    const landingDrop = kind === 'typhoon' ? 0.25 : kind === 'monsoon' ? 0.15 : kind === 'storm' ? 0.16 : 0.08;
    return {
      kind, label: best.zone.label, intensity: Number(i.toFixed(3)), zoneId: best.zone.id,
      reconMul: Number((1 - reconDrop * i).toFixed(3)),
      airMul: Number((1 - reconDrop * i).toFixed(3)),
      landingMul: Number((1 - landingDrop * i).toFixed(3))
    };
  }

  // その月に表示すべき天候海域（強度つき）
  function getSeasonalZones(month) {
    return WEATHER_ZONES.map((z) => ({ ...z, intensity: z.maxIntensity * seasonalFactor(z, month) }))
      .filter((z) => z.intensity >= 0.2); // 肩月の梅雨・冬季季節風も影響があるため表示する
  }

  function setMonth(month) {
    const m = Math.floor(Number(month));
    if (m >= 1 && m <= 12) currentMonth = m;
    return currentMonth;
  }
  const getMonth = () => currentMonth;

  global.SolomonWeather = { WEATHER_ZONES, getWeatherAt, getSeasonalZones, setMonth, getMonth };
})(window);
