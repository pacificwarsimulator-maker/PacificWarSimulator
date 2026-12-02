(function(global) {
  function calcNauticalMiles(lat1, lon1, lat2, lon2) {
    const r = Math.PI / 180;
    const dLat = (lat2 - lat1) * r;
    const dLon = (lon2 - lon1) * r;
    const h = Math.sin(dLat * 0.5) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon * 0.5) ** 2;
    const c = Math.min(1, Math.max(0, h));
    return 3440.065 * 2 * Math.atan2(Math.sqrt(c), Math.sqrt(1 - c));
  }

  function calcSeaRouteNm(startLat, startLon, waypoints, endLat, endLon) {
    const pts = [[startLat, startLon], ...(waypoints || [])];
    if (typeof endLat === 'number' && typeof endLon === 'number') pts.push([endLat, endLon]);
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      total += calcNauticalMiles(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    }
    return Math.round(total);
  }

  // [id, name, short, owner, lat, lon, labelSide, fuel, supply, airbaseLv, portLv, note, routeTargets]
  const BASE_ROWS = [
    ['rabaul', 'ラバウル', 'ラバウル', 'JP', -4.20, 152.17, 'right', 5000, 5000, 5, 5,
      'ニューブリテン島北東端・シンプソン湾の主要航空・補給拠点',
      [['buin_shortland', [[-4.28, 152.26], [-4.42, 152.48], [-5.05, 153.05], [-5.82, 154.08], [-6.55, 154.95]]]]],
    ['buin_shortland', 'ブイン／ショートランド', 'ブイン/ショートランド', 'JP', -6.85, 155.78, 'right', 2400, 2200, 0, 4,
      'ブーゲンビル南端〜ショートランド諸島の前進泊地（飛行場は未完成）',
      [['rabaul', [[-6.55, 154.95], [-5.82, 154.08], [-5.05, 153.05], [-4.42, 152.48], [-4.28, 152.26]]],
       ['new_georgia', [[-7.28, 156.20], [-7.82, 156.68], [-8.38, 157.05]]],
       ['santa_isabel', [[-7.12, 156.78], [-7.35, 157.88], [-7.75, 158.65]]]]],
    ['santa_isabel', 'サンタイサベル（レカタ湾）', 'サンタイサベル', 'JP', -7.95, 158.92, 'right', 400, 400, 1, 1,
      'サンタイサベル島北東岸レカタ湾・水上機前進基地',
      [['buin_shortland', [[-7.75, 158.65], [-7.35, 157.88], [-7.12, 156.78]]],
       ['new_georgia', [[-7.42, 158.35], [-7.28, 157.92], [-7.82, 157.48], [-8.36, 157.08]]],
       ['tulagi', [[-8.38, 159.52], [-8.86, 159.88], [-9.08, 159.92]]]]],
    ['new_georgia', 'ニュージョージア（ムンダ）', 'ニュージョージア', 'NEUTRAL', -8.33, 157.26, 'left', 0, 0, 0, 1,
      'ニュージョージア島南西端ムンダ（1942年8月時点は飛行場未建設）',
      [['buin_shortland', [[-8.38, 157.05], [-7.82, 156.68], [-7.28, 156.20]]],
       ['santa_isabel', [[-8.36, 157.08], [-7.82, 157.48], [-7.28, 157.92], [-7.42, 158.35]]],
       ['guadalcanal', [[-8.92, 158.25], [-9.20, 159.18]]]]],
    ['tulagi', 'ツラギ（ガブツ）', 'ツラギ', 'US', -9.10, 160.15, 'right', 900, 1000, 1, 3,
      'フロリダ諸島南岸・鉄底海峡北側の泊地・水上機基地',
      [['santa_isabel', [[-9.08, 159.92], [-8.86, 159.88], [-8.38, 159.52]]],
       ['guadalcanal', [[-9.26, 160.06]]]]],
    ['guadalcanal', 'ガダルカナル（ルンガ／ヘンダーソン）', 'ガダルカナル', 'US', -9.43, 160.05, 'left', 1500, 1600, 3, 2,
      'ルンガ岬周辺のヘンダーソン飛行場をめぐる主戦場',
      [['new_georgia', [[-9.20, 159.18], [-8.92, 158.25]]],
       ['tulagi', [[-9.26, 160.06]]],
       ['san_cristobal', [[-9.36, 160.42], [-9.65, 161.08]]],
       ['espiritu_santo', [[-11.35, 162.85], [-13.45, 164.95]]]]],
    ['san_cristobal', 'サンクリストバル', 'サンクリストバル', 'NEUTRAL', -10.45, 161.92, 'right', 0, 0, 0, 1,
      'ソロモン諸島南東端・サンクリストバル島',
      [['guadalcanal', [[-9.65, 161.08], [-9.36, 160.42]]],
       ['espiritu_santo', [[-12.15, 163.65], [-13.85, 165.35]]]]],
    ['espiritu_santo', 'エスピリトゥサント（ルガンビル）', 'エスピリトゥサント', 'US', -15.52, 167.18, 'left', 4800, 4800, 4, 4,
      'ニューヘブリディーズ諸島・連合軍の南方後方補給拠点',
      [['guadalcanal', [[-13.45, 164.95], [-11.35, 162.85]]],
       ['san_cristobal', [[-13.85, 165.35], [-12.15, 163.65]]]]]
  ];

  const baseCoordMap = new Map(BASE_ROWS.map((r) => [r[0], [r[4], r[5]]]));

  const bases = BASE_ROWS.map(([id, name, short, owner, lat, lon, labelSide, fuel, supply, airbaseLv, portLv, note, routeTargets]) => ({
    id, name, short, owner, lat, lon, labelSide, fuel, supply, airbaseLv, portLv, note,
    routes: routeTargets.map(([to, waypoints]) => {
      const dst = baseCoordMap.get(to);
      return { to, waypoints, nm: dst ? calcSeaRouteNm(lat, lon, waypoints, dst[0], dst[1]) : 0 };
    })
  }));

  const INITIAL_FLEETS = [
    {
      id: 'jp_3rd_fleet',
      name: '第三艦隊主隊（南雲機動部隊）',
      short: '第三艦隊主隊',
      owner: 'JP',
      type: 'CV',
      lat: -4.85,
      lon: 158.60,
      cruiseKt: 20,
      flankKt: 26,
      speedMode: 'cruise',
      fuel: 2400,
      maxFuel: 2800,
      baseFuelPerHour: 18,
      flankFuelMultiplier: 1.8,
      composition: '空母3（翔鶴・瑞鶴・龍驤）・重巡2・軽巡1・駆逐8'
    }
  ];

  function getFleetMovementSpec(fleet) {
    const isFlank = fleet?.speedMode === 'flank';
    const speedKt = isFlank ? (fleet.flankKt || 26) : (fleet?.cruiseKt || 20);
    const fuelPerHour = (fleet?.baseFuelPerHour || 18) * (isFlank ? (fleet.flankFuelMultiplier || 1.8) : 1);
    return { speedKt, fuelPerHour, modeLabel: isFlank ? '強行軍' : '通常航行' };
  }

  function createInitialFleets() {
    return INITIAL_FLEETS.map((f) => ({ ...f, waypoints: [], collisionIsland: null }));
  }

  function getTurnInfo(turn) {
    const safeTurn = Math.max(1, Math.min(72, Math.floor(turn || 1)));
    const totalHours = 6 + (safeTurn - 1);
    const dayNum = 24 + Math.floor(totalHours / 24);
    const hour = totalHours % 24;
    const dateText = `8/${dayNum} ${String(hour).padStart(2, '0')}:00`;

    if (hour === 5 || hour === 18) {
      return { turn: safeTurn, maxTurn: 72, dateText, hour, phase: 'twilight', phaseLabel: hour === 5 ? '黎明' : '薄暮', phaseIcon: '🌅' };
    }
    if (hour >= 19 || hour <= 4) {
      return { turn: safeTurn, maxTurn: 72, dateText, hour, phase: 'night', phaseLabel: '夜間', phaseIcon: '🌙' };
    }
    return { turn: safeTurn, maxTurn: 72, dateText, hour, phase: 'day', phaseLabel: '昼間', phaseIcon: '☀' };
  }

  function calcFleetRouteStats(fleet, waypointsOverride) {
    const wps = waypointsOverride !== undefined ? waypointsOverride : (fleet?.waypoints || []);
    if (!fleet || wps.length === 0) return { nm: 0, hours: 0, fuelCost: 0, outOfFuel: false };
    const { speedKt, fuelPerHour } = getFleetMovementSpec(fleet);
    const nm = calcSeaRouteNm(fleet.lat, fleet.lon, wps);
    const rawHours = nm / Math.max(1, speedKt);
    const hours = nm > 0 ? Math.max(0.1, Number(rawHours.toFixed(1))) : 0;
    const fuelCost = Math.round(rawHours * fuelPerHour);
    return { nm, hours, fuelCost, outOfFuel: fuelCost > fleet.fuel };
  }

  global.SolomonLogistics = {
    bases,
    getBaseById: (id) => bases.find((b) => b.id === id),
    createInitialFleets,
    getFleetMovementSpec,
    getTurnInfo,
    calcFleetRouteStats,
    ownerLabel: (o) => o === 'JP' ? '日本軍' : o === 'US' ? '米軍' : '未占領／中立',
    ownerColor: (o) => o === 'JP' ? '#ff6b6b' : o === 'US' ? '#5ca8ff' : '#93a8bd',
    calcNauticalMiles,
    calcSeaRouteNm
  };
})(window);