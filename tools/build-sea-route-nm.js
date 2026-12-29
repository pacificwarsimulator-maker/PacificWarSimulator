// 海路辺の保存nm（実経路長）焼き込み表 data/sea-route-nm.js と、
// sea/ferry辺のウェイポイント焼き込み表 data/sea-route-waypoints.js の生成ツール。
// ウェイポイント表は冷間生成（456辺で約1.6秒）の回避用で、値は生成時点の
// buildSeaWaypoints 出力そのもの（描画・航行とも結果不変）。逆方向が
// 順方向の反転と一致しない辺だけ逆方向エントリ（'b|a'）も持つ。
// 本ツールは焼き込み表を読み込まないため、--check は常に再計算との照合になる。
// 実行: node tools/build-sea-route-nm.js（--check で書き込まず照合のみ）
// ゲート・アプローチ・コリドー（map/sea-route.js）、海岸線（map/coastline-data.js）や辺定義（data/strategic-world.js の
// routes / RIVER_ROUTE_EDGES / SEA_ROUTE_FERRY / SEA_ROUTE_DELETED）を変えたら再生成すること。
// sea/ferry: buildSeaWaypoints の経路長（描画・艦隊移動と同じ形）/ river: 河川ポリライン長。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = globalThis;
const root = path.join(__dirname, '..');
const loadOrder = [
  'game/weather.js', 'game/rng.js', 'game/constants.js', 'data/ships.js', 'data/ships-jp.js', 'data/ships-allies.js',
  'data/aircraft.js', 'data/ground.js', 'data/tech-tree.js', 'game/ally-requests.js', 'game/historical-systems.js',
  'game/air-damage-repair.js', 'game/logistics.js', 'data/strategic-world.js', 'map/coastline-data.js', 'map/sea-route.js'
];
for (const f of loadOrder) vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });

const world = globalThis.SolomonStrategicWorld;
const logi = globalThis.SolomonLogistics;
const seaRoute = globalThis.SolomonSeaRoute;
const bases = world.createStrategicBases('long_1935_01_01');
const byId = new Map(bases.map((b) => [b.id, b]));
// 拠点IDは生成物のキーへそのまま埋め込むため文字種を固定する（監査2026-12-29）
for (const b of bases) {
  if (!/^[a-z0-9_]+$/.test(b.id)) throw new Error(`拠点IDの文字種が不正: ${b.id}`);
}
// 生成は1935年シナリオ基準のため、他シナリオで拠点・座標・辺集合が変わったら
// 気づけるよう一致を検証する（変わる場合は表の持ち方自体を見直す。監査2026-12-29）
const edgeSetOf = (list) => list.map((b) => `${b.id}@${b.lat},${b.lon}:${
  (b.routes || []).map((r) => `${r.to}:${r.kind || 'sea'}`).sort().join(',')}`).sort().join('\n');
for (const scenarioId of ['long_1941_12_07', 'short_1942_08_24']) {
  if (edgeSetOf(world.createStrategicBases(scenarioId)) !== edgeSetOf(bases)) {
    throw new Error(`シナリオ ${scenarioId} の拠点・座標・辺集合が1935年と一致しません`);
  }
}

const table = {};
const waypointTable = {};
const seenKind = {};
const seenDirected = new Set();
const kinds = { sea: 0, river: 0, ferry: 0 };
for (const b of bases) {
  for (const r of b.routes || []) {
    // 同方向の重複辺は素通りさせず検出する（監査2026-12-29）
    const directedKey = `${b.id}|${r.to}`;
    if (seenDirected.has(directedKey)) throw new Error(`重複した方向付き辺: ${directedKey}`);
    seenDirected.add(directedKey);
    const key = [b.id, r.to].sort().join('|');
    const dst = byId.get(r.to);
    if (!dst) throw new Error(`宛先拠点なし: ${key}`);
    const kind = r.kind || 'sea';
    if (!['sea', 'river', 'ferry'].includes(kind)) throw new Error(`未知の辺種別: ${key}=${kind}`);
    if (key in table) {
      if (seenKind[key] !== kind) throw new Error(`辺種別不一致: ${key}`);
      continue;
    }
    seenKind[key] = kind;
    kinds[kind] = (kinds[kind] || 0) + 1;
    const polylineNm = (pts) => Math.round(pts.reduce((acc, p, i) =>
      (i ? acc + logi.calcNauticalMiles(pts[i - 1][0], pts[i - 1][1], p[0], p[1]) : acc), 0));
    let nm;
    if (kind === 'river') {
      nm = polylineNm([[b.lat, b.lon], ...(r.waypoints || []), [dst.lat, dst.lon]]);
    } else {
      // 方向依存を避けるため辞書順の端点から計算する（拠点行の並び替えで値が変わらない）
      const [p, q] = b.id < dst.id ? [b, dst] : [dst, b];
      const wp = seaRoute.buildSeaWaypoints([p.lat, p.lon], [q.lat, q.lon]);
      nm = polylineNm([[p.lat, p.lon], ...wp]);
      // ウェイポイント焼き込み: 先頭に始点座標を置き、以降は buildSeaWaypoints
      // の返り値（終点含む）をそのまま持つ。逆方向が反転と一致しない辺は
      // 逆方向エントリも持たせ、航行・描画の結果を方向ごとに完全一致させる。
      waypointTable[key] = [[p.lat, p.lon], ...wp];
      const rev = seaRoute.buildSeaWaypoints([q.lat, q.lon], [p.lat, p.lon]);
      const revExpected = [...wp.slice(0, -1)].reverse().concat([[p.lat, p.lon]]);
      if (JSON.stringify(rev) !== JSON.stringify(revExpected)) {
        waypointTable[`${q.id}|${p.id}`] = [[q.lat, q.lon], ...rev];
      }
    }
    if (!(nm > 0)) throw new Error(`nm不正: ${key}=${nm}`);
    table[key] = nm;
  }
}

const keys = Object.keys(table).sort();
const lines = [];
for (let i = 0; i < keys.length; i += 4) {
  lines.push('    ' + keys.slice(i, i + 4).map((k) => `'${k}': ${table[k]}`).join(', '));
}
const out = `// 海路辺の保存nm（実経路長）焼き込み表。tools/build-sea-route-nm.js で生成する。
// 手で編集しない。ゲート・アプローチ・コリドー・海岸線・辺定義を変えたら再生成すること。
// sea/ferry=ウェイポイント経路長 / river=河川ポリライン長。
// キーは拠点IDを辞書順に並べた 'a|b'。全${keys.length}辺（sea ${kinds.sea}・river ${kinds.river}・ferry ${kinds.ferry}）。
(function (global) {
  global.SolomonSeaRouteNm = {
${lines.join(',\n')}
  };
})(typeof window !== 'undefined' ? window : globalThis);
`;
const wpKeys = Object.keys(waypointTable).sort();
const revCount = wpKeys.filter((k) => { const [x, y] = k.split('|'); return x > y; }).length;
const wpLines = wpKeys.map((k) => `    '${k}': ${JSON.stringify(waypointTable[k])}`);
const wpOut = `// sea/ferry辺のウェイポイント焼き込み表。tools/build-sea-route-nm.js で生成する。
// 手で編集しない。ゲート・アプローチ・コリドー・海岸線・辺定義・拠点座標を変えたら再生成すること。
// キーは '始点拠点ID|終点拠点ID'、値は [始点座標, ...buildSeaWaypointsの返り値（終点含む）]。
// 辞書順方向の全${kinds.sea + kinds.ferry}辺（sea ${kinds.sea}・ferry ${kinds.ferry}）に加え、
// 逆方向が順方向の反転と一致しない${revCount}辺は逆方向エントリも持つ（全${wpKeys.length}件）。
(function (global) {
  global.SolomonSeaRouteWaypoints = {
${wpLines.join(',\n')}
  };
})(typeof window !== 'undefined' ? window : globalThis);
`;
if (process.argv.includes('--check')) {
  const cur = fs.readFileSync(path.join(root, 'data/sea-route-nm.js'), 'utf8');
  if (cur !== out) { console.error('data/sea-route-nm.js が再計算結果と一致しません。再生成してください。'); process.exit(1); }
  const curWp = fs.readFileSync(path.join(root, 'data/sea-route-waypoints.js'), 'utf8');
  if (curWp !== wpOut) { console.error('data/sea-route-waypoints.js が再計算結果と一致しません。再生成してください。'); process.exit(1); }
  console.log(`data/sea-route-nm.js 照合OK: 全${keys.length}辺 (sea ${kinds.sea} / river ${kinds.river} / ferry ${kinds.ferry})`);
  console.log(`data/sea-route-waypoints.js 照合OK: 全${wpKeys.length}件 (順方向${kinds.sea + kinds.ferry}辺・逆方向${revCount}件)`);
} else {
  fs.writeFileSync(path.join(root, 'data/sea-route-nm.js'), out);
  fs.writeFileSync(path.join(root, 'data/sea-route-waypoints.js'), wpOut);
  console.log(`data/sea-route-nm.js を生成: 全${keys.length}辺 (sea ${kinds.sea} / river ${kinds.river} / ferry ${kinds.ferry})`);
  console.log(`data/sea-route-waypoints.js を生成: 全${wpKeys.length}件 (順方向${kinds.sea + kinds.ferry}辺・逆方向${revCount}件)`);
}
