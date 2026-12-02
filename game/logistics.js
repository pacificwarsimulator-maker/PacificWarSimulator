(function(global) {
  function calcNauticalMiles(lat1, lon1, lat2, lon2) {
    const r = Math.PI / 180;
    const dLat = (lat2 - lat1) * r;
    const dLon = (lon2 - lon1) * r;
    const h = Math.sin(dLat * 0.5) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon * 0.5) ** 2;
    const clampedH = Math.min(1, Math.max(0, h));
    return 3440.065 * 2 * Math.atan2(Math.sqrt(clampedH), Math.sqrt(1 - clampedH));
  }

  function calcSeaRouteNm(startLat, startLon, waypoints, endLat, endLon) {
    const pts = [[startLat, startLon], ...(waypoints || [])];
    if (typeof endLat === 'number' && typeof endLon === 'number') {
      pts.push([endLat, endLon]);
    }
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      total += calcNauticalMiles(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    }
    return Math.round(total);
  }

  const rawBases = [
    {
      id: 'rabaul', name: 'ラバウル', short: 'ラバウル', owner: 'JP', lat: -4.20, lon: 152.17,
      labelSide: 'right', fuel: 5000, supply: 5000, airbaseLv: 5, portLv: 5,
      note: 'ニューブリテン島北東端・シンプソン湾の主要航空・補給拠点',
      routeTargets: [
        {
          to: 'buin_shortland',
          waypoints: [[-4.28, 152.26], [-4.42, 152.48], [-5.05, 153.05], [-5.82, 154.08], [-6.55, 154.95]],
          labelOffset: { dx: -44, dy: 4 }
        }
      ]
    },
    {
      id: 'buin_shortland', name: 'ブイン／ショートランド', short: 'ブイン/ショートランド', owner: 'JP', lat: -6.85, lon: 155.78,
      labelSide: 'right', fuel: 2400, supply: 2200, airbaseLv: 2, portLv: 4,
      note: 'ブーゲンビル南端〜ショートランド諸島の前進泊地',
      routeTargets: [
        { to: 'rabaul', waypoints: [[-6.55, 154.95], [-5.82, 154.08], [-5.05, 153.05], [-4.42, 152.48], [-4.28, 152.26]] },
        { to: 'new_georgia', waypoints: [[-7.28, 156.20], [-7.82, 156.68], [-8.38, 157.05]], labelOffset: { dx: -44, dy: 8 } },
        { to: 'santa_isabel', waypoints: [[-7.12, 156.78], [-7.35, 157.88], [-7.75, 158.65]], labelOffset: { dx: 6, dy: -10 } }
      ]
    },
    {
      id: 'santa_isabel', name: 'サンタイサベル（レカタ湾）', short: 'サンタイサベル', owner: 'NEUTRAL', lat: -7.95, lon: 158.92,
      labelSide: 'right', fuel: 0, supply: 0, airbaseLv: 0, portLv: 1,
      note: 'サンタイサベル島北東岸レカタ湾周辺',
      routeTargets: [
        { to: 'buin_shortland', waypoints: [[-7.75, 158.65], [-7.35, 157.88], [-7.12, 156.78]] },
        { to: 'new_georgia', waypoints: [[-7.42, 158.35], [-7.28, 157.92], [-7.82, 157.48], [-8.36, 157.08]], labelOffset: { dx: -16, dy: -10 } },
        { to: 'tulagi', waypoints: [[-8.38, 159.52], [-8.86, 159.88], [-9.08, 159.92]], labelOffset: { dx: 10, dy: -4 } }
      ]
    },
    {
      id: 'new_georgia', name: 'ニュージョージア（ムンダ）', short: 'ニュージョージア', owner: 'NEUTRAL', lat: -8.33, lon: 157.26,
      labelSide: 'left', fuel: 0, supply: 0, airbaseLv: 0, portLv: 1,
      note: 'ニュージョージア島南西端ムンダ（1942年8月時点は飛行場未建設）',
      routeTargets: [
        { to: 'buin_shortland', waypoints: [[-8.38, 157.05], [-7.82, 156.68], [-7.28, 156.20]] },
        { to: 'santa_isabel', waypoints: [[-8.36, 157.08], [-7.82, 157.48], [-7.28, 157.92], [-7.42, 158.35]] },
        { to: 'guadalcanal', waypoints: [[-8.92, 158.25], [-9.20, 159.18]], labelOffset: { dx: -46, dy: 8 } }
      ]
    },
    {
      id: 'tulagi', name: 'ツラギ（ガブツ）', short: 'ツラギ', owner: 'US', lat: -9.10, lon: 160.15,
      labelSide: 'right', fuel: 900, supply: 1000, airbaseLv: 1, portLv: 3,
      note: 'フロリダ諸島南岸・鉄底海峡北側の泊地・水上機基地',
      routeTargets: [
        { to: 'santa_isabel', waypoints: [[-9.08, 159.92], [-8.86, 159.88], [-8.38, 159.52]] },
        { to: 'guadalcanal', waypoints: [[-9.26, 160.06]], labelOffset: { dx: 14, dy: -4 } }
      ]
    },
    {
      id: 'guadalcanal', name: 'ガダルカナル（ルンガ／ヘンダーソン）', short: 'ガダルカナル', owner: 'US', lat: -9.43, lon: 160.05,
      labelSide: 'left', fuel: 1500, supply: 1600, airbaseLv: 3, portLv: 2,
      note: 'ルンガ岬周辺のヘンダーソン飛行場をめぐる主戦場',
      routeTargets: [
        { to: 'new_georgia', waypoints: [[-9.20, 159.18], [-8.92, 158.25]] },
        { to: 'tulagi', waypoints: [[-9.26, 160.06]] },
        { to: 'san_cristobal', waypoints: [[-9.36, 160.42], [-9.65, 161.08]], labelOffset: { dx: 10, dy: -4 } },
        { to: 'espiritu_santo', waypoints: [[-11.35, 162.85], [-13.45, 164.95]], labelOffset: { dx: -44, dy: 8 } }
      ]
    },
    {
      id: 'san_cristobal', name: 'サンクリストバル（キラキラ）', short: 'サンクリストバル', owner: 'NEUTRAL', lat: -10.45, lon: 161.92,
      labelSide: 'right', fuel: 0, supply: 0, airbaseLv: 0, portLv: 1,
      note: 'ソロモン諸島南東端・サンクリストバル島',
      routeTargets: [
        { to: 'guadalcanal', waypoints: [[-9.65, 161.08], [-9.36, 160.42]] },
        { to: 'espiritu_santo', waypoints: [[-12.15, 163.65], [-13.85, 165.35]], labelOffset: { dx: 10, dy: 0 } }
      ]
    },
    {
      id: 'espiritu_santo', name: 'エスピリトゥサント（ルガンビル）', short: 'エスピリトゥサント', owner: 'US', lat: -15.52, lon: 167.18,
      labelSide: 'left', fuel: 4800, supply: 4800, airbaseLv: 4, portLv: 4,
      note: 'ニューヘブリディーズ諸島・連合軍の南方後方補給拠点',
      routeTargets: [
        { to: 'guadalcanal', waypoints: [[-13.45, 164.95], [-11.35, 162.85]] },
        { to: 'san_cristobal', waypoints: [[-13.85, 165.35], [-12.15, 163.65]] }
      ]
    }
  ];

  const bases = rawBases.map((b) => {
    const { routeTargets, ...rest } = b;
    return {
      ...rest,
      routes: routeTargets.map((rt) => {
        const target = rawBases.find((x) => x.id === rt.to);
        const wps = rt.waypoints || [];
        return {
          to: rt.to,
          waypoints: wps,
          nm: target ? calcSeaRouteNm(b.lat, b.lon, wps, target.lat, target.lon) : 0,
          labelOffset: rt.labelOffset
        };
      })
    };
  });

  const initialFleets = [
    {
      id: 'jp_kidobutai',
      name: '第一航空艦隊（機動部隊）',
      short: '一航艦(翔鶴･瑞鶴)',
      owner: 'JP',
      type: 'CV',
      lat: -6.10,
      lon: 157.85,
      speedKt: 26,
      fuel: 2400,
      maxFuel: 2800,
      fuelPerHour: 24,
      composition: '空母2（翔鶴・瑞鶴）・重巡2・駆逐6',
      waypoints: [],
      collisionIsland: null
    },
    {
      id: 'jp_vanguard',
      name: '前衛部隊（第八艦隊支援）',
      short: '前衛部隊(比叡･霧島)',
      owner: 'JP',
      type: 'BB',
      lat: -7.15,
      lon: 156.35,
      speedKt: 24,
      fuel: 1900,
      maxFuel: 2200,
      fuelPerHour: 22,
      composition: '戦艦2（比叡・霧島）・重巡3・軽巡1・駆逐4',
      waypoints: [],
      collisionIsland: null
    },
    {
      id: 'jp_transport',
      name: 'ガ島増援輸送船団',
      short: '増援船団(二水戦)',
      owner: 'JP',
      type: 'TP',
      lat: -7.10,
      lon: 155.82,
      speedKt: 14,
      fuel: 1350,
      maxFuel: 1500,
      fuelPerHour: 11,
      composition: '軽巡1（神通）・駆逐8・輸送船4',
      waypoints: [],
      collisionIsland: null
    },
    {
      id: 'us_tf61',
      name: '第61任務部隊（空母機動部隊）',
      short: 'TF61(サラトガ･エンプラ)',
      owner: 'US',
      type: 'CV',
      lat: -10.35,
      lon: 160.85,
      speedKt: 25,
      fuel: 2500,
      maxFuel: 2800,
      fuelPerHour: 24,
      composition: '空母2（サラトガ・エンタープライズ）・戦艦1・巡洋艦4・駆逐10',
      waypoints: [],
      collisionIsland: null
    },
    {
      id: 'us_tf62',
      name: 'ルンガ哨戒・支援艦隊',
      short: 'ルンガ哨戒隊',
      owner: 'US',
      type: 'CA',
      lat: -9.26,
      lon: 160.05,
      speedKt: 22,
      fuel: 1400,
      maxFuel: 1700,
      fuelPerHour: 16,
      composition: '重巡3・軽巡1・駆逐6',
      waypoints: [],
      collisionIsland: null
    }
  ];

  function createInitialFleets() {
    return initialFleets.map((f) => ({
      ...f,
      waypoints: (f.waypoints || []).map((wp) => [...wp]),
      collisionIsland: null
    }));
  }

  function getTurnInfo(turn) {
    const safeTurn = Math.max(1, Math.min(72, Math.floor(turn || 1)));
    const elapsedHours = safeTurn - 1;
    const totalHoursFromMidnight = 6 + elapsedHours;
    const dayOffset = Math.floor(totalHoursFromMidnight / 24);
    const hour = totalHoursFromMidnight % 24;
    const dayNum = 24 + dayOffset;
    const hourStr = String(hour).padStart(2, '0') + ':00';

    let phase = 'day';
    let phaseLabel = '昼間';
    let phaseIcon = '☀';
    if (hour === 5 || hour === 18) {
      phase = 'twilight';
      phaseLabel = hour === 5 ? '黎明' : '薄暮';
      phaseIcon = '🌅';
    } else if (hour >= 19 || hour <= 4) {
      phase = 'night';
      phaseLabel = '夜間';
      phaseIcon = '🌙';
    }

    return {
      turn: safeTurn,
      maxTurn: 72,
      dateText: `8/${dayNum} ${hourStr}`,
      hour,
      phase,
      phaseLabel,
      phaseIcon
    };
  }

  function calcFleetRouteStats(fleet, waypointsOverride) {
    if (!fleet) return { nm: 0, hours: 0, fuelCost: 0, outOfFuel: false };
    const wps = waypointsOverride !== undefined ? waypointsOverride : (fleet.waypoints || []);
    if (!wps || wps.length === 0) {
      return { nm: 0, hours: 0, fuelCost: 0, outOfFuel: false };
    }
    const nm = calcSeaRouteNm(fleet.lat, fleet.lon, wps);
    const hours = nm / Math.max(1, fleet.speedKt);
    const fuelCost = Math.round(hours * (fleet.fuelPerHour || 15));
    return {
      nm,
      hours: Number(hours.toFixed(1)),
      fuelCost,
      outOfFuel: fuelCost > fleet.fuel
    };
  }

  const getBaseById = (id) => bases.find((b) => b.id === id);
  const ownerLabel = (owner) => owner === 'JP' ? '日本軍' : owner === 'US' ? '米軍' : '未占領／中立';
  const ownerColor = (owner) => owner === 'JP' ? '#ff6b6b' : owner === 'US' ? '#5ca8ff' : '#93a8bd';

  global.SolomonLogistics = {
    bases,
    getBaseById,
    createInitialFleets,
    getTurnInfo,
    calcFleetRouteStats,
    ownerLabel,
    ownerColor,
    calcNauticalMiles,
    calcSeaRouteNm
  };
})(window);