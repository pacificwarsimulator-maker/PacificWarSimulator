'use strict';
// スモークテスト分割: extra: 情報公開・セーブ・基本操作・同盟国要請（tools/smoke/extra.js から切り出し、
// 集約ファイルが従来の順序どおり逐次実行する。単体セクションではない）
module.exports = async function run(ctx) {
  const { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites, EXPECTED_BASE_COUNT } = ctx;
console.log('[少数上限・インド幹線・船腹] 回帰');
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const hist = globalThis.SolomonHistorical;
  check('少数上限: 仏印少数機と唯一艦に上限表がある',
    world.LIMITED_UNIT_CAPS.aircraft.ms406.total === 19
    && world.LIMITED_UNIT_CAPS.aircraft.potez_631c.total === 3
    && world.LIMITED_UNIT_CAPS.aircraft.farman_221.total === 4
    && world.LIMITED_UNIT_CAPS.aircraft.potez_542.total === 6
    && world.LIMITED_UNIT_CAPS.aircraft.ohka.mode === 'holding'
    && world.LIMITED_UNIT_CAPS.aircraft.ki44_3.total === 12
    && world.LIMITED_UNIT_CAPS.ship.uk_hermes_cv.total === 1
    && world.LIMITED_UNIT_CAPS.ship.de_ruyter.total === 1);
  check('少数上限: 初期配備・初期キューが原資に数えられ2隻目が起工できない',
    world.limitedCapRoom(st, 'UK', 'ship', 'uk_hermes_cv') === 0
    && world.limitedCapRoom(st, 'NL', 'ship', 'de_ruyter') === 0,
    JSON.stringify({ hermes: world.countLimitedHoldings(st, 'UK', 'ship', 'uk_hermes_cv'),
      deruyter: world.countLimitedHoldings(st, 'NL', 'ship', 'de_ruyter') }));
  const stCap = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const frBase = stCap.bases.find((b) => b.owner === 'FR' && (b.airbaseLv || 0) > 0);
  frBase.airUnits = { ...(frBase.airUnits || {}), potez_631c: 3 };
  check('少数上限: 上限到達で残枠0（輸入・工場・供与の共通判定）',
    world.limitedCapRoom(stCap, 'FR', 'aircraft', 'potez_631c') === 0
    && !world.getAvailableAircraftCatalog(stCap, 'FR').some((c) => c.airKey === 'potez_631c'));
  const east = world.STRATEGIC_RAILWAYS.find((r) => r.id === 'calcutta|visakhapatnam'); // 第1候補群でヴィザガパタム分割
  const bombayMadras = world.STRATEGIC_RAILWAYS.find((r) => r.id === 'bombay|madras');
  const madras = st.bases.find((b) => b.id === 'madras');
  check('インド幹線: 東海岸線・ボンベイ—マドラス線が広軌で接続（要衝で容量逓減）',
    east?.gauge === 'broad' && east?.capacity === 330 && east.chokepoint === 'bridge' && east.via.length >= 5
    && bombayMadras?.gauge === 'broad' && bombayMadras?.capacity === 330 && bombayMadras.chokepoint === 'pass'
    && madras.landRoutes.length >= 5 && world.STRATEGIC_RAILWAYS.some((r) => r.id === 'visakhapatnam|madras' && r.gauge === 'broad' && r.capacity === 550),
    JSON.stringify({ east, bombayMadras, routes: madras.landRoutes.map((r) => r.to) }));
  check('船腹: 損失率後ろ倒し・護衛分母・標準船工期・米ロット',
    hist.SHIPPING_LOSS_BALANCE.jpThreatByYear[0][1] === 0.0068
    && hist.SHIPPING_LOSS_BALANCE.escortDenominator === 90
    && hist.abstractProductionSpec({ ...st, eraYear: 1943 }, 'JP', 'merchantCargo').days === 120
    && hist.abstractProductionSpec({ ...st, eraYear: 1942 }, 'JP', 'merchantTanker').days === 135);
  // 連合国通商破壊損失率の史実寄せ（2026-12-17）: 米英で表を分け、
  // 1942年ドラムビート→1943年央転換→1944〜45年急落→独降伏後残存の段差と、
  // 独伊非交戦時の上限・1945年6月以降も独伊交戦が続く場合の下限を固定する。
  check('船腹: 連合国脅威率の年代段差（米英別・1943年央転換）',
    hist.shippingThreatRate('US', 1942, 3, ['DE', 'JP']) === 0.0019
    && hist.shippingThreatRate('US', 1942, 9, ['DE', 'JP']) === 0.00095
    && hist.shippingThreatRate('US', 1943, 3, ['DE', 'JP']) === 0.00085
    && hist.shippingThreatRate('US', 1943, 9, ['DE', 'JP']) === 0.00022
    && hist.shippingThreatRate('US', 1944, 6, ['DE', 'JP']) === 0.00017
    && hist.shippingThreatRate('UK', 1941, 6, ['DE']) === 0.0018
    && hist.shippingThreatRate('UK', 1943, 3, ['DE']) === 0.0017
    && hist.shippingThreatRate('UK', 1943, 9, ['DE']) === 0.00055
    && hist.shippingThreatRate('UK', 1945, 3, ['DE']) === 0.00045);
  check('船腹: 独伊非交戦時は残存上限、独伊交戦継続時は継続下限',
    hist.shippingThreatRate('US', 1942, 3, ['JP']) === 0.00005
    && hist.shippingThreatRate('UK', 1942, 3, ['JP']) === 0.00015
    && hist.shippingThreatRate('US', 1945, 8, ['JP']) === 0.00004
    && hist.shippingThreatRate('UK', 1945, 8, ['JP']) === 0.00006
    && hist.shippingThreatRate('US', 1946, 1, ['DE', 'JP']) === 0.00010
    && hist.shippingThreatRate('UK', 1946, 1, ['DE', 'JP']) === 0.00020
    && hist.shippingThreatRate('JP', 1944, 6, ['US']) === 0.0055);
  // --- 監査回帰（2026-12-16） ---
  const stSink = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stSink.fleets.forEach((f) => (f.ships || []).forEach((sh) => { if (sh.classKey === 'uk_hermes_cv') sh.sunk = true; }));
  check('監査: 初期唯一艦が沈んでも再建造枠は復活しない',
    world.limitedCapRoom(stSink, 'UK', 'ship', 'uk_hermes_cv') === 0
    && world.limitedCapRoom(stSink, 'MAN', 'ship', 'hosho_cv') === 0
    && world.limitedCapRoom(stSink, 'JP', 'ship', 'ryujo_cv') === 0);
  const stCargo = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stCargo.stockpile.aircraft.ohka = 120;
  const roomBeforeCargo = world.limitedCapRoom(stCargo, 'JP', 'aircraft', 'ohka');
  stCargo.fleets[0].equipmentCargo = { aircraft: { ohka: 120 }, weapons: {} };
  delete stCargo.stockpile.aircraft.ohka;
  stCargo.airFlights = [{ owner: 'JP', squadrons: { ohka: 0 } }];
  check('監査: 艦隊貨物積載でも保有枠は空かず、飛行隊存在下でも例外なし',
    roomBeforeCargo === 0 && world.limitedCapRoom(stCargo, 'JP', 'aircraft', 'ohka') === 0);
  const stHold = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stHold.stockpileBySide = stHold.stockpileBySide || {};
  stHold.stockpileBySide.MAN = { aircraft: { ki44_3: 12 }, weapons: {} };
  check('監査: holding上限は全陣営合計（供与で枠が空かない）',
    world.limitedCapRoom(stHold, 'JP', 'aircraft', 'ki44_3') === 0);
  const stLedger = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  check('監査: 初期キュー竣工前の台帳は二重計上しない（神州丸）',
    (stLedger.limitedUnitLedger?.JP?.['ship:lsv_shinshumaru'] ?? -1) === 0
    && world.limitedCapRoom(stLedger, 'JP', 'ship', 'lsv_shinshumaru') === 0);
  const ahmedKarachi = st.bases.find((b) => b.id === 'ahmedabad')?.landRoutes.find((lr) => lr.to === 'karachi');
  check('監査: 鉄路nmはvia実経路長（アーメダバード—カラチ直線より長い）',
    (ahmedKarachi?.nm || 0) > 450, JSON.stringify(ahmedKarachi));
  check('監査: 商船工作機械費用0・鉄鋼単価引下げ・米実効ロット9万t',
    hist.ABSTRACT_PRODUCTION.merchantCargo.machineTools === 0
    && hist.abstractProductionSpec(st, 'JP', 'merchantCargo').cost.iron <= 70);
} catch (e) { check('少数上限・インド幹線・船腹回帰', false, e.stack); }

try {
  const readUi = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  const appSrc = readUi('ui/strategic-app.js'), modSrc = readUi('ui/strategic-modals.js'), wikiSrc2 = readUi('ui/wiki.js');
  check('UI文面・霧: 敵艦隊詳細は索敵精度連動で燃料等を表示しない',
    appSrc.includes('戦場の霧: 非友好艦隊は索敵精度の範囲だけ表示')
    && appSrc.includes('燃料・弾薬・積載部隊・貨物・航路予定は不明'));
  check('UI文面・霧: 外交画面の他国情報は推定表示（生産キュー・累計・関係値整数なし）',
    modSrc.includes('中国軍の兵器調達（推定）') && modSrc.includes('英国の東洋補充（推定）')
    && !modSrc.includes('累計到着: 艦艇') && !modSrc.includes('関係値: <b>'));
  check('UI文面: 開発者用語が表示文面に残っていない',
    !wikiSrc2.includes('サンドボックス') && !wikiSrc2.includes('オフマップ生産')
    && !modSrc.includes('本土オフマップ生産') && !appSrc.includes('戦術指揮フラグ'));
  check('UI文面: 用語集に単位と戦場の霧の説明がある',
    wikiSrc2.includes('nm＝海里') && wikiSrc2.includes('戦場の霧'));
} catch (e) { check('UI文面・情報公開回帰', false, e.stack); }

try {
  const histI = globalThis.SolomonHistorical;
  const stI = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histI.ensureHistoricalSystems(stI); histI.ensureRailways(stI);
  const sing = stI.bases.find((b) => b.id === 'singapore');
  const bris = stI.bases.find((b) => b.id === 'brisbane');
  check('情報公開: セレター等公知軍港は初期判明・小規模敵工廠は未判明',
    api.isDockyardKnownTo(sing, 'JP') && !api.isDockyardKnownTo(bris, 'JP'));
  api.recordBaseIntelSnapshot(bris, 'JP', { turn: stI.currentTurn || 1, detailLevel: 2, spotterName: '拠点偵察', noRandomEstimate: true });
  check('情報公開: 拠点偵察Lv2で敵造船工廠が判明し飛行場概算も記録',
    api.isDockyardKnownTo(bris, 'JP') && bris.intel.JP.estAirbaseLv != null);
  check('情報公開: 鮮度は半減期2ターン・5ターン超で期限切れ',
    Math.abs(api.intelFreshnessWeight(0) - 1) < 1e-9
    && Math.abs(api.intelFreshnessWeight(2) - 0.5) < 1e-9
    && api.intelFreshnessWeight(6) === 0
    && api.intelAgeTurns(72 * 10 + 3, 12) === 2);
  const railDef = histI.allRailwayDefs(stI).find((rw) => {
    const a = stI.bases.find((b) => b.id === rw.from), b = stI.bases.find((x) => x.id === rw.to);
    return a && b && a.owner !== 'JP' && b.owner !== 'JP';
  });
  histI.ensureRailways(stI)[railDef.id].condition = 20;
  check('情報公開: 未確認の敵鉄道は状態が漏れない',
    histI.railIntelFor(stI, 'JP', railDef.id) === null);
  histI.recordRailIntel(stI, 'JP', railDef.id, '索敵・偵察');
  const railSnap = histI.railIntelFor(stI, 'JP', railDef.id);
  check('情報公開: 確認済み敵鉄道は区分表示で鮮度付き',
    ['不通','大破','一部損傷'].includes(railSnap?.conditionBand) && railSnap.age === 0 && railSnap.weight === 1);
  stI.currentTurn = (stI.currentTurn || 1) + 6;
  check('情報公開: 鉄道情報は期限切れで不明に戻る',
    histI.railIntelFor(stI, 'JP', railDef.id) === null);
  const mapSrc = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
  check('情報公開: 制海・鉄道・マーカーがintel経由（未索敵の正確値を集計しない）',
    mapSrc.includes('情報不足') && mapSrc.includes('railIntelFor')
    && mapSrc.includes('isDockyardKnownTo')
    && !mapSrc.includes('else if (logi?.areFactionsAtWar?.(b.owner, playerSide, eraYear, eraMonth)) enemy += (b.airbaseLv || 0) * 1.5'));
} catch (e) { check('情報公開範囲回帰', false, e.stack); }

try {
  // 情報公開範囲第3段階: AI推定ビュー・工廠稼働・発見済み接触のみ
  // 後続テストの乱数列を乱さないよう状態を保存・復元する
  const rngState3 = globalThis.SolomonRng.getState();
  const ai3 = globalThis.SolomonStrategicAI;
  const st3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const sing3 = st3.bases.find((b) => b.id === 'singapore');
  const exactMen3 = (sing3.groundUnits || []).filter((u) => !u.marching && u.owner === sing3.owner)
    .reduce((a, u) => a + (u.manpower || 0), 0);
  const estUnseen = api.estimateBaseForObserver(sing3, 'JP', st3.currentTurn || 1);
  check('情報公開第3段階: 未偵察の敵拠点は事前推定で正確値と一致しない',
    !estUnseen.inspected && estUnseen.uncertainty === 1 && estUnseen.defMen !== exactMen3
    && estUnseen.dockyardKnown === true && estUnseen.dockyardActivityLv === null,
    JSON.stringify({ exactMen3, estUnseen }));
  st3.buildQueue = Array.from({ length: 7 }, (_, i) => ({ id: `q${i}`, baseId: 'singapore', owner: 'UK' }));
  const jpFleet3 = st3.fleets.find((f) => f.owner === 'JP');
  jpFleet3.dockedBaseId = null; jpFleet3.lat = sing3.lat; jpFleet3.lon = sing3.lon;
  api.updateStrategicBaseIntel(st3, 'JP', st3.currentTurn || 1, 1935, 1);
  const snap3 = sing3.intel.JP;
  check('情報公開第3段階: 索敵圏内では推定帯と工廠稼働区分を記録（正確値は残さない）',
    snap3.everInspected && [0, 150, 550, 1200, 2400, 4800, 9200, 16000, 26000, 40000].includes(snap3.estDefenderMen)
    && snap3.estDefenderMen !== exactMen3 && snap3.dockyardActivityLv >= 2
    && api.dockyardActivityLabel(3) === '活発と推定',
    JSON.stringify({ exactMen3, snap3 }));
  check('情報レイヤー第3段階: 敵補給帯は到達率の帯だけ記録し失効で不明に戻る',
    // 2026-12-26 監査: 平時（1935年JP-UK非交戦）は補給推定を記録しない。
    // 交戦時の記録は下の監査回帰で確認する
    snap3.estSupplyBand === null && api.supplyBandOfRate(0.85) === 0
    && api.supplyBandOfRate(0.5) === 2 && api.supplyBandOfRate(0.2) === 3
    && api.supplyBandOfRate(undefined) === null
    && api.estimateBaseForObserver(sing3, 'JP', st3.currentTurn || 1).supplyBand === null,
    JSON.stringify({ snap3 }));
  // 推定誤差（2026-12-26）: 決定的（同条件で同じ引き）・年代とドクトリン段階と
  // 詳細度で振幅が縮む・帯ずれが実際に起こる・駐機0は誤差対象外・
  // 旧セーブの誤差なしスナップショットはそのまま読める
  const err1935 = api.estimateErrorModel({ eraYear: 1935, detailLevel: 1, observer: 'JP', reconDoctrine: { stage: 1 } });
  const err1944 = api.estimateErrorModel({ eraYear: 1944, detailLevel: 1, observer: 'JP', reconDoctrine: { stage: 1 } });
  const errStage4 = api.estimateErrorModel({ eraYear: 1935, detailLevel: 1, observer: 'JP', reconDoctrine: { stage: 4 } });
  const errDetail2 = api.estimateErrorModel({ eraYear: 1935, detailLevel: 2, observer: 'JP', reconDoctrine: { stage: 1 } });
  let errShifted = 0, errMatched = 0;
  for (let i = 0; i < 2000; i++) {
    const rate = ((i * 7919) % 1000) / 1000;
    const est = api.supplyBandWithError(rate, err1935.supplyAmp,
      api.intelEstimateNoise(`base${i}`, 'JP', 100 + (i % 50), 'supply'));
    if (est === api.supplyBandOfRate(rate)) errMatched++; else errShifted++;
  }
  const oldSnapBase = { ...sing3, intel: { JP: { everInspected: true, lastTurn: st3.currentTurn || 1, estSupplyBand: 2, estAirCount: 45 } } };
  api.ensureBaseIntel(oldSnapBase);
  check('推定誤差: 決定的で年代・段階・詳細度で縮み、帯ずれが起こり旧記録も読める',
    (() => { const n10 = api.intelEstimateNoise('singapore', 'JP', 10, 'supply');
      return n10 === api.intelEstimateNoise('singapore', 'JP', 10, 'supply')
        && n10 !== api.intelEstimateNoise('singapore', 'JP', 11, 'supply'); })()
    && err1935.supplyAmp > err1944.supplyAmp && err1935.supplyAmp > errStage4.supplyAmp
    && err1935.supplyAmp > errDetail2.supplyAmp && err1935.airRate > err1944.airRate
    && errShifted > 100 && errMatched > errShifted
    && api.airCountWithError(0, err1935.airRate, -1) === 0
    && api.supplyBandWithError(undefined, err1935.supplyAmp, 0.5) === null
    && oldSnapBase.intel.JP.estSupplyBand === 2 && oldSnapBase.intel.JP.estAirCount === 45,
    JSON.stringify({ err1935, err1944, errShifted, errMatched }));
  // 監査2026-12-26: 戦果報告・航空偵察（supplyRate未指定）が既存補給帯を
  // 消さず鮮度も水増ししない／米CIC専用係数は三重取りのため削除（2026-12-28）／日本水偵優位は1942年逓減／
  // 駐機0は小確率で1〜5機帯へ誤認し脅威区分は上げない
  const auditBase3 = { ...sing3, intel: {} };
  api.recordBaseIntelSnapshot(auditBase3, 'JP', { turn: 10, detailLevel: 1,
    eraYear: 1935, reconDoctrine: { stage: 1 }, supplyRate: 0.5 });
  const auditBand3 = auditBase3.intel.JP.estSupplyBand;
  api.recordBaseIntelSnapshot(auditBase3, 'JP', { turn: 14, detailLevel: 2,
    isCombatReport: true, combatReportText: '砲撃実施' });
  const auditAfterCombat3 = { ...auditBase3.intel.JP };
  api.recordBaseIntelSnapshot(auditBase3, 'JP', { turn: 15, detailLevel: 1,
    eraYear: 1935, reconDoctrine: { stage: 1 } });
  const usNoCic3 = api.estimateErrorModel({ eraYear: 1943, detailLevel: 1, observer: 'US',
    reconDoctrine: { stage: 3, contactDetailBonus: 0 } });
  const usCic3 = api.estimateErrorModel({ eraYear: 1943, detailLevel: 1, observer: 'US',
    reconDoctrine: { stage: 3, contactDetailBonus: 1 } });
  const jp1941d2 = api.estimateErrorModel({ eraYear: 1941, detailLevel: 2, observer: 'JP', reconDoctrine: { stage: 1 } });
  const jp1942d2 = api.estimateErrorModel({ eraYear: 1942, detailLevel: 2, observer: 'JP', reconDoctrine: { stage: 1 } });
  const jp1943d2 = api.estimateErrorModel({ eraYear: 1943, detailLevel: 2, observer: 'JP', reconDoctrine: { stage: 1 } });
  let falseAir3 = 0;
  for (let i = 0; i < 2000; i++) {
    if (api.airCountWithError(0, err1935.airRate, 0,
      api.intelEstimateDraw(`base${i}`, 'JP', 100 + (i % 50), 'airFalse')) === 3) falseAir3++;
  }
  check('推定誤差監査: 戦果報告で補給帯を消さず鮮度水増しなし・CIC係数削除・水偵逓減・駐機0誤認',
    Number.isInteger(auditBand3) && auditAfterCombat3.estSupplyBand === auditBand3
    && auditAfterCombat3.estSupplyTurn === 10
    && auditBase3.intel.JP.estSupplyBand === auditBand3
    && auditBase3.intel.JP.estSupplyTurn === 10 && auditBase3.intel.JP.estAirTurn === 15
    && api.estimateBaseForObserver(auditBase3, 'JP', 15).supplyBand === auditBand3
    && api.estimateBaseForObserver(auditBase3, 'JP', 16).supplyBand === null
    && usCic3.mul === usNoCic3.mul
    && Math.abs(jp1941d2.mul / 0.72 - 0.9) < 1e-9 && Math.abs(jp1942d2.mul / 0.64 - 0.95) < 1e-9
    && Math.abs(jp1943d2.mul - 0.57) < 1e-9
    && falseAir3 > 50 && falseAir3 < 400
    && api.airCountWithError(0, err1935.airRate, 0, 0.99) === 0,
    JSON.stringify({ auditBand3, auditAfterCombat3, falseAir3,
      usNoCic3: usNoCic3.mul, usCic3: usCic3.mul }));
  // 推定誤差の判断事項2026-12-28: 暗号逓増・過大寄せ・戦果申告・脅威構成
  // 諜報戦第1段階: 旧暗号逓増は廃止し、相手別解読度で誤差が縮む
  const sig1939 = api.estimateErrorModel({ eraYear: 1943, detailLevel: 1, observer: 'US', reconDoctrine: { stage: 1 }, cryptoLevel: 0 });
  const sig1941 = api.estimateErrorModel({ eraYear: 1943, detailLevel: 1, observer: 'US', reconDoctrine: { stage: 1 }, cryptoLevel: 45 });
  const sig1943 = api.estimateErrorModel({ eraYear: 1943, detailLevel: 1, observer: 'US', reconDoctrine: { stage: 1 }, cryptoLevel: 88 });
  let claimSum = 0, claimBelow = 0, claimUs44Sum = 0, claimUs44Below = 0;
  let claimJp44Sum = 0, claimJp44Below = 0;
  for (let i = 0; i < 4000; i++) {
    const c = api.claimedLossValue(100, { observer: 'JP', eraYear: 1935, turn: 10 + i, key: `base${i}`, kind: 'claimAir' });
    claimSum += c; if (c < 100) claimBelow++;
    const cu = api.claimedLossValue(100, { observer: 'US', eraYear: 1944, turn: 10 + i, key: `base${i}`, kind: 'claimAir' });
    claimUs44Sum += cu; if (cu < 100) claimUs44Below++;
    const cj = api.claimedLossValue(100, { observer: 'JP', eraYear: 1944, turn: 10 + i, key: `base${i}`, kind: 'claimAir' });
    claimJp44Sum += cj; if (cj < 100) claimJp44Below++;
  }
  check('推定誤差判断事項: 解読度・推定過大寄せ・戦果申告・脅威機種構成',
    sig1939.mul > sig1941.mul && sig1941.mul > sig1943.mul
    // 戦果申告の水準調整2026-12-28: 日本系は後期ほど悪化（1944年+48%）、
    // 米系1944年は+20%へ底上げ、下側圧縮で真値割れは数%以下
    && Math.abs(api.claimBiasRate('JP', 1935) - 0.25) < 1e-9
    && Math.abs(api.claimBiasRate('JP', 1944) - 0.48) < 1e-9
    && Math.abs(api.claimBiasRate('US', 1944) - 0.20) < 1e-9
    && api.claimBiasRate('JP', 1944) > api.claimBiasRate('JP', 1942)
    && api.claimBiasRate('JP', 1942) > api.claimBiasRate('JP', 1935)
    && claimSum / 4000 > 118 && claimSum / 4000 < 132
    && claimBelow / 4000 < 0.02
    && claimJp44Sum / 4000 > 140 && claimJp44Sum / 4000 < 156
    && claimJp44Below / 4000 < 0.02
    && claimUs44Sum / 4000 > 113 && claimUs44Sum / 4000 < 127
    && claimUs44Below / 4000 < 0.02
    && claimUs44Sum / 4000 < claimJp44Sum / 4000 - 15
    && api.claimedLossValue(100, null) === 100
    && api.claimedLossValue(0, { observer: 'JP', eraYear: 1935, turn: 1, key: 'x' }) === 0
    && api.airCountWithError(55, 0.6, 0, 0.99) > 55
    && api.airThreatLevelOf(45, []) === 2
    && api.airThreatLevelOf(36, ['g3m_96']) === 2
    && api.airThreatLevelOf(22, ['g3m_96']) === 2 && api.airThreatLevelOf(45, ['g3m_96']) === 3
    && api.airThreatLevelOf(10, ['g3m_96']) === 0 && api.airThreatLevelOf(45, ['ki34']) === 1
    && api.airThreatLevelOf(45, ['h4h_91']) === 1
    && api.airThreatLevelOf(0, ['g3m_96']) === -1,
    JSON.stringify({ sig1939: sig1939.mul, sig1943: sig1943.mul,
      claimAvg: claimSum / 4000, claimBelow: claimBelow / 4000,
      claimJp44Avg: claimJp44Sum / 4000, claimJp44Below: claimJp44Below / 4000,
      claimUs44Avg: claimUs44Sum / 4000, claimUs44Below: claimUs44Below / 4000 }));
  // 諜報戦第1段階（2026-12-28）: 上限カーブ・2値・守り側操作・機関投資
  const intelApi = globalThis.SolomonIntelligence;
  const stIntel = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelApi.ensureIntelligence(stIntel);
  const jpUsOps35 = intelApi.cryptoLevel(stIntel, 'JP', 'US', 'ops');
  const defAdd = intelApi.defenseAction(stIntel, 'JP', 'additive');
  const defMachineOnJp = intelApi.defenseAction(stIntel, 'JP', 'machine');
  const defMachineOnUs = intelApi.defenseAction(stIntel, 'US', 'machine');
  const poolBefore = stIntel.historical?.mobilization?.JP?.skilled;
  const agencyUp = intelApi.setAgencyLevel(stIntel, 'JP', 3);
  const poolAfter = stIntel.historical?.mobilization?.JP?.skilled;
  check('諜報戦第1段階: 上限カーブ・方式別守り・熟練工配属',
    intelApi.cryptoCap('US', 'JP', 'ops', 1942.45) === 40
    && intelApi.cryptoCap('US', 'JP', 'ops', 1943.5) === 75
    && intelApi.cryptoCap('US', 'JP', 'ops', 1944.5) === 88
    && intelApi.cryptoCap('US', 'JP', 'ops', 1942) < 25
    && intelApi.cryptoCap('JP', 'US', 'ops', 1944) === 12
    && intelApi.cryptoCap('JP', 'US', 'aux', 1944) === 45
    && intelApi.cryptoCap('UK', 'DE', 'ops', 1942.5) === 35 && intelApi.cryptoCap('UK', 'DE', 'ops', 1941.5) === 70
    && intelApi.cryptoCap('DE', 'UK', 'aux', 1944) < intelApi.cryptoCap('DE', 'UK', 'aux', 1942)
    && jpUsOps35 > 0 && jpUsOps35 <= intelApi.cryptoCap('JP', 'US', 'ops', 1935)
    && defAdd.ok && !defMachineOnJp.ok && defMachineOnUs.ok
    && agencyUp.ok && (poolBefore == null || poolAfter === poolBefore - 350)
    && intelApi.summaryFor(stIntel, 'JP').rows.length > 0
    && intelApi.stageOf(88) === 4 && intelApi.stageOf(10) === 0,
    JSON.stringify({ jpUsOps35, poolBefore, poolAfter }));
  // 諜報戦監査2026-12-28: 初期配属の錬金防止・正規化・連打防止・二重処理・全相手表示
  const stIntel2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const poolInit = stIntel2.historical.mobilization.JP.skilled;
  intelApi.ensureIntelligence(stIntel2);
  const poolPaid = stIntel2.historical.mobilization.JP.skilled;
  intelApi.setAgencyLevel(stIntel2, 'JP', 0);
  const poolRefunded = stIntel2.historical.mobilization.JP.skilled;
  stIntel2.intelligence.warnedTurn = { US: 999999, XX: 5 };
  stIntel2.intelligence.crypto.JP.XX = { ops: { a: 100, b: 100 } };
  stIntel2.intelligence.crypto.JP.US.ops = { a: 100, b: 100 };
  stIntel2.intelligence.agencies.JP.priority = ['US', 'US', 'UK'];
  intelApi.ensureIntelligence(stIntel2);
  const spam1 = intelApi.defenseAction(stIntel2, 'JP', 'additive');
  const spam2 = intelApi.defenseAction(stIntel2, 'JP', 'auxUpdate');
  const turnBefore = stIntel2.currentTurn;
  intelApi.processIntelligenceTurn(stIntel2, [], 'JP');
  const agencyAfterOnce = stIntel2.intelligence.agencies.DE.level;
  intelApi.processIntelligenceTurn(stIntel2, [], 'JP');
  check('諜報戦監査: 初期配属支払い・正規化・守り連打・二重処理・全相手行',
    poolPaid === poolInit - 450 && poolRefunded === poolInit
    && stIntel2.intelligence.warnedTurn.US <= turnBefore && !stIntel2.intelligence.warnedTurn.XX
    && !stIntel2.intelligence.crypto.JP.XX
    && intelApi.cryptoLevel(stIntel2, 'JP', 'US', 'ops') <= intelApi.cryptoCap('JP', 'US', 'ops', 1935)
    && stIntel2.intelligence.agencies.JP.priority.length === 2
    && spam1.ok && !spam2.ok
    && stIntel2.intelligence.agencies.DE.level === agencyAfterOnce
    && intelApi.summaryFor(stIntel2, 'JP').rows.length >= 10
    && intelApi.summaryFor(stIntel2, 'NEUTRAL') === null,
    JSON.stringify({ poolInit, poolPaid, poolRefunded, spam1, spam2 }));
  // 諜報戦第2段階「諜報任務」（2026-12-28）: 二段化・地域差・範囲限定記録・罰・AI
  const stMis = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelApi.ensureIntelligence(stMis);
  const misBase = (id) => stMis.bases.find((b) => b.id === id);
  const oddsNanjing = intelApi.missionOdds(stMis, 'JP', 'garrison', misBase('nanjing'));
  const oddsSydney = intelApi.missionOdds(stMis, 'JP', 'garrison', misBase('sydney'));
  const oddsSfDock = intelApi.missionOdds(stMis, 'JP', 'dockyard', misBase('san_francisco'));
  const oddsTokyo = intelApi.missionOdds(stMis, 'US', 'garrison', misBase('tokyo'));
  const startRun = intelApi.startMission(stMis, 'JP', 'garrison', 'nanjing');
  const startFull = intelApi.startMission(stMis, 'JP', 'supply', 'singapore');
  intelApi.setAgencyLevel(stMis, 'JP', 3);
  const startSabPeace = intelApi.startMission(stMis, 'JP', 'sabotage', 'singapore');
  const startBuild = intelApi.startMission(stMis, 'JP', 'garrison', 'sydney');
  check('諜報任務: 地域差（アジア厚く本土ほぼ不成立）・二段化・枠と交戦条件',
    oddsNanjing.p > 0.4 && oddsNanjing.strength >= 20
    && oddsSydney.p <= 0.08 && oddsSydney.homeland && oddsSfDock.p <= 0.18
    && oddsTokyo.p <= 0.08
    && startRun.ok && !startRun.building && startRun.mission.phase === 'run'
    && startRun.mission.resolveTurn - startRun.mission.startedTurn <= 10
    && !startFull.ok && !startSabPeace.ok
    && startBuild.ok && startBuild.building && startBuild.mission.phase === 'build'
    && startBuild.mission.resolveTurn - startBuild.mission.startedTurn >= 15,
    JSON.stringify({ oddsNanjing, oddsSydney, oddsSfDock, oddsTokyo, startFull, startSabPeace }));
  intelApi.cancelMission(stMis, 'JP', startBuild.mission.id);
  // 範囲限定記録: 守備任務の成功で工廠・工業の記録が開かない／出所・信頼度が付く
  const nanjingMis = misBase('nanjing');
  api.ensureBaseIntel(nanjingMis);
  nanjingMis.intel.JP.dockyardKnown = null;
  nanjingMis.intel.JP.estIndustryLv = null;
  let garrisonDone = false;
  for (let i = 0; i < 40 && !garrisonDone; i++) {
    const m = stMis.intelligence.missions.find((x) => x.side === 'JP' && x.type === 'garrison');
    if (!m) {
      const r = intelApi.startMission(stMis, 'JP', 'garrison', 'nanjing');
      if (!r.ok) break;
      r.mission.resolveTurn = stMis.currentTurn + 1;
    } else m.resolveTurn = stMis.currentTurn + 1;
    stMis.currentTurn++;
    intelApi.processIntelligenceTurn(stMis, [], 'JP');
    garrisonDone = Boolean(nanjingMis.intel.JP.estSource);
  }
  check('諜報任務: 成果は範囲限定の推定帯＋出所・信頼度（真値を出さない）',
    garrisonDone
    && [0, 150, 550, 1200, 2400, 4800, 9200, 16000, 26000, 40000].includes(nanjingMis.intel.JP.estDefenderMen)
    && nanjingMis.intel.JP.dockyardKnown === null
    && nanjingMis.intel.JP.estIndustryLv === null
    && nanjingMis.intel.JP.estConfidence >= 1 && nanjingMis.intel.JP.estConfidence <= 3
    && nanjingMis.intel.JP.estDefenderTurn > 0,
    JSON.stringify(nanjingMis.intel.JP));
  // 正規化: 不正な任務・網・防諜を落とす／旧セーブ相当（項目なし）へ初期資産を補完
  const stMis2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelApi.ensureIntelligence(stMis2);
  stMis2.intelligence.missions = [
    { id: 1, side: 'JP', type: 'garrison', target: 'CN', baseId: 'nanjing', zoneId: 'zone_china_inland', phase: 'run', startedTurn: 1, resolveTurn: 999999 },
    { id: 2, side: 'XX', type: 'garrison', target: 'CN', baseId: 'nanjing', zoneId: 'z', phase: 'run' },
    { id: 3, side: 'JP', type: 'bogus', target: 'CN', baseId: 'nanjing', zoneId: 'z', phase: 'run' },
    'junk'
  ];
  stMis2.intelligence.networks.JP['CN|zone_china_inland'].strength = 999;
  stMis2.intelligence.networks.XX = { 'CN|z': { target: 'CN', zoneId: 'z', strength: 50 } };
  stMis2.intelligence.counter.US = { zone_philippines: { level: 999, untilTurn: 50 }, bad: 'x' };
  intelApi.ensureIntelligence(stMis2);
  const stMisOld = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  delete stMisOld.intelligence;
  intelApi.ensureIntelligence(stMisOld);
  check('諜報任務: 正規化と旧セーブ補完（初期資産・枠・上限）',
    stMis2.intelligence.missions.length === 1
    && stMis2.intelligence.missions[0].resolveTurn <= (stMis2.currentTurn || 1) + 200
    && stMis2.intelligence.networks.JP['CN|zone_china_inland'].strength <= 100
    && !stMis2.intelligence.networks.XX
    && stMis2.intelligence.counter.US.zone_philippines.level <= 100
    && !stMis2.intelligence.counter.US.bad
    && Object.keys(stMisOld.intelligence.networks.JP).length >= 5
    && intelApi.missionSummaryFor(stMisOld, 'JP').networks.length >= 5
    && intelApi.missionSummaryFor(stMisOld, 'NEUTRAL') === null,
    JSON.stringify({ missions: stMis2.intelligence.missions.length }));
  // AIも同じ枠で任務を回し、長期でも枠超過・例外がない
  const stMisAi = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelApi.ensureIntelligence(stMisAi);
  for (let i = 0; i < 120; i++) {
    stMisAi.currentTurn++;
    intelApi.processIntelligenceTurn(stMisAi, [], 'JP');
  }
  const slotViolations = Object.keys(stMisAi.intelligence.agencies).filter((side) =>
    stMisAi.intelligence.missions.filter((m) => m.side === side).length
      > intelApi.AGENCY_SLOTS[stMisAi.intelligence.agencies[side].level]);
  check('諜報任務: AIも任務枠・資産・罰を共有し長期で破綻しない',
    stMisAi.intelligence.missionSeq > 0 && slotViolations.length === 0
    && Object.values(stMisAi.intelligence.networks).some((n) => Object.keys(n).length > 0),
    JSON.stringify({ seq: stMisAi.intelligence.missionSeq, slotViolations }));
  // 諜報任務監査2026-12-28: ソ連本土キャップ・真珠湾平時例外・正規化の枠/重複・
  // 第三者占領で畳む・範囲外項目を新規記録しない
  const oddsVlad = intelApi.missionOdds(stMis, 'JP', 'garrison', misBase('vladivostok'));
  const oddsPearl = intelApi.missionOdds(stMis, 'JP', 'garrison', misBase('pearl_harbor'));
  const stMis3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelApi.ensureIntelligence(stMis3);
  stMis3.intelligence.missions = Array.from({ length: 20 }, (_, i) => ({
    id: i + 1, side: 'JP', type: 'garrison', target: 'CN', baseId: 'nanjing',
    zoneId: 'zone_china_inland', phase: 'run', startedTurn: 1, resolveTurn: 5
  }));
  stMis3.intelligence.counter.US = { zone_philippines: { level: 80, untilTurn: 999999 } };
  stMis3.intelligence.networks.JP['CN|zone_nowhere'] = { target: 'CN', zoneId: 'zone_nowhere', strength: 50 };
  stMis3.intelligence.techReports.JP = [{ target: 'US', text: '<img onerror=x>', turn: 1, confidence: 2 }];
  intelApi.ensureIntelligence(stMis3);
  const stMis4 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelApi.ensureIntelligence(stMis4);
  intelApi.setAgencyLevel(stMis4, 'JP', 3);
  const rOcc = intelApi.startMission(stMis4, 'JP', 'garrison', 'nanjing');
  stMis4.bases.find((b) => b.id === 'nanjing').owner = 'SU';
  stMis4.currentTurn++;
  intelApi.processIntelligenceTurn(stMis4, [], 'JP');
  check('諜報任務監査: 本土キャップ・正規化・対象変化で畳む',
    oddsVlad.p <= 0.03 && oddsVlad.homeland
    && oddsPearl.p > oddsVlad.p && oddsPearl.p <= 0.32
    && stMis3.intelligence.missions.length === 1
    && stMis3.intelligence.counter.US.zone_philippines.untilTurn <= (stMis3.currentTurn || 1) + 120
    && !stMis3.intelligence.networks.JP['CN|zone_nowhere']
    && !/[<>]/.test(stMis3.intelligence.techReports.JP[0].text)
    && rOcc.ok && !stMis4.intelligence.missions.some((m) => m.id === rOcc.mission.id),
    JSON.stringify({ oddsVlad, oddsPearl, missions: stMis3.intelligence.missions.length }));
  // 諜報戦第3段階「欺瞞と防諜」（2026-12-28）: 同盟共有・カバー・警戒帯・
  // 戦略級欺瞞の前提・正規化。真値は書き換えない
  const stDec = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelApi.ensureIntelligence(stDec);
  stDec.eraYear = 1944; stDec.eraMonth = 6;
  globalThis.SolomonHistorical.setPair(stDec, 'UK', 'US', { alignment: 'ally', war: false });
  stDec.intelligence.crypto.US.JP.ops = { a: 95, b: 95 };
  stDec.intelligence.crypto.UK.JP.ops = { a: 20, b: 20 };
  const ukShared = intelApi.sharedCryptoLevel(stDec, 'UK', 'JP', 'ops');
  const ukOwn = intelApi.cryptoLevel(stDec, 'UK', 'JP', 'ops');
  const share43 = intelApi.shareRate('US', 'UK', 1944);
  const share41 = intelApi.shareRate('US', 'UK', 1941.5);
  const shareAxis = intelApi.shareRate('JP', 'DE', 1944);
  const coverOn = intelApi.coverAction(stDec, 'JP');
  const coverState = stDec.intelligence.cover.JP;
  stDec.intelligence.cover.XX = true;
  stDec.intelligence.deceptions = [{ side: 'JP', target: 'US', zoneId: 'zone_solomons', untilTurn: 999999, level: 9 },
    { side: 'JP', target: 'JP', zoneId: 'zone_solomons', untilTurn: 10, level: 1 }];
  stDec.intelligence.captureCooldown = { 'JP>US': 999999, bad: 5 };
  intelApi.ensureIntelligence(stDec);
  const decNorm = stDec.intelligence.deceptions;
  const stDec2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelApi.ensureIntelligence(stDec2);
  const stratNoAgency = intelApi.startMission(stDec2, 'JP', 'deceptionStrategic', 'manila');
  check('諜報戦第3段階: 同盟共有・カバー・警戒帯・戦略級欺瞞前提・正規化',
    ukShared > ukOwn && ukShared <= intelApi.cryptoCap('UK', 'JP', 'ops', 1944.4) + 20
    && share43 === 0.75 && share41 === 0.25 && shareAxis === 0.05
    && coverOn.ok && coverState === true && !stDec.intelligence.cover.XX
    && intelApi.alertBandOf(10) === '平常' && intelApi.alertBandOf(45) === '疑念'
    && intelApi.alertBandOf(70) === '強い疑念'
    && decNorm.length === 1 && decNorm[0].level === 2
    && decNorm[0].untilTurn <= (stDec.currentTurn || 1) + 36
    && stDec.intelligence.captureCooldown['JP>US'] <= (stDec.currentTurn || 1) + 120
    && !stDec.intelligence.captureCooldown.bad
    && !stratNoAgency.ok
    && intelApi.summaryFor(stDec, 'JP').cover === true
    && intelApi.summaryFor(stDec, 'JP').rows.every((r) => typeof r.alertRisk === 'string'),
    JSON.stringify({ ukShared, ukOwn, share43, decNorm, stratNoAgency }));
  // 諜報戦第3段階監査: 戦略級欺瞞の成功経路（効果登録・推定帯上昇・残り期間）
  // と陽動不在では効果が出ないこと、警戒正確値を画面用要約に出さないこと
  const stDec3 = world.createStrategicScenarioState('long_1935_01_01', 'US');
  intelApi.ensureIntelligence(stDec3);
  stDec3.eraYear = 1944; stDec3.eraMonth = 6;
  globalThis.SolomonHistorical.setPair(stDec3, 'US', 'JP', { alignment: 'hostile', war: true });
  stDec3.intelligence.agencies.US.level = 5;
  stDec3.intelligence.networks.US['JP|zone_south_china_sea'] =
    { target: 'JP', zoneId: 'zone_south_china_sea', strength: 90, lastUsedTurn: 1 };
  const takaoDec = stDec3.bases.find((b) => b.id === 'takao_tw');
  const manilaDec = stDec3.bases.find((b) => b.id === 'manila');
  api.ensureBaseIntel(manilaDec);
  manilaDec.intel.JP.estDefenderMen = 550;
  manilaDec.intel.JP.estAirCount = 20;
  manilaDec.intel.JP.everInspected = true;
  const feintDec = { id: 'feint_dec', owner: 'US', name: '陽動部隊', lat: takaoDec.lat,
    lon: takaoDec.lon, dockedBaseId: null, radioSilence: false,
    ships: [{ sunk: false }, { sunk: false }] };
  stDec3.fleets.push(feintDec);
  let decDone = false;
  for (let i = 0; i < 60 && !decDone; i++) {
    const m = stDec3.intelligence.missions.find((x) => x.side === 'US'
      && x.type === 'deceptionStrategic');
    if (!m) {
      const r = intelApi.startMission(stDec3, 'US', 'deceptionStrategic', 'takao_tw');
      if (!r.ok) break;
      r.mission.resolveTurn = stDec3.currentTurn + 1;
    } else if (m.phase === 'cooldown') m.resolveTurn = stDec3.currentTurn;
    else m.resolveTurn = stDec3.currentTurn + 1;
    stDec3.currentTurn++;
    intelApi.processIntelligenceTurn(stDec3, [], 'US');
    decDone = stDec3.intelligence.deceptions.some((d) => d.side === 'US');
  }
  const decRec = stDec3.intelligence.deceptions.find((d) => d.side === 'US');
  const decSummary = intelApi.summaryFor(stDec3, 'US');
  check('諜報戦第3段階監査: 戦略級欺瞞の成功で効果登録・推定帯上昇・警戒は帯のみ',
    decDone && decRec && decRec.untilTurn - stDec3.currentTurn <= 30
    && decRec.baseIds.includes('manila')
    && manilaDec.intel.JP.estDefenderMen > 550
    && manilaDec.intel.JP.estSource === '各地からの報告'
    && decSummary.deceptions.length >= 1
    && decSummary.defense.alert === undefined
    && typeof decSummary.defense.alertBand === 'string',
    JSON.stringify({ decDone, decRec, manila: manilaDec.intel.JP.estDefenderMen }));
  // 陽動部隊が解決時に居なければ効果は出ない
  const stDec4 = world.createStrategicScenarioState('long_1935_01_01', 'US');
  intelApi.ensureIntelligence(stDec4);
  stDec4.eraYear = 1944; stDec4.eraMonth = 6;
  globalThis.SolomonHistorical.setPair(stDec4, 'US', 'JP', { alignment: 'hostile', war: true });
  stDec4.intelligence.agencies.US.level = 5;
  stDec4.intelligence.networks.US['JP|zone_south_china_sea'] =
    { target: 'JP', zoneId: 'zone_south_china_sea', strength: 90, lastUsedTurn: 1 };
  const takao4 = stDec4.bases.find((b) => b.id === 'takao_tw');
  stDec4.fleets.push({ ...feintDec, id: 'feint_dec4', lat: takao4.lat, lon: takao4.lon });
  const rDec4 = intelApi.startMission(stDec4, 'US', 'deceptionStrategic', 'takao_tw');
  stDec4.fleets = stDec4.fleets.filter((f) => f.id !== 'feint_dec4');
  if (rDec4.ok) rDec4.mission.resolveTurn = stDec4.currentTurn + 1;
  stDec4.currentTurn++;
  intelApi.processIntelligenceTurn(stDec4, [], 'US');
  check('諜報戦第3段階監査: 陽動不在では戦略級欺瞞の効果が出ない',
    rDec4.ok && stDec4.intelligence.deceptions.length === 0,
    JSON.stringify({ rDec4: rDec4.ok, dec: stDec4.intelligence.deceptions }));
  // 監査2026-12-25: 航空脅威区分は推定駐機数の帯だけ（事前推定で湧かない）・
  // 中立と不正帯では不明・sanitize冪等・占領で旧所有者の推定帯が消える
  const turn3 = st3.currentTurn || 1;
  const probe3 = { ...sing3, airbaseLv: 5, intel: { JP: { everInspected: true, lastTurn: turn3,
    estAirCount: 0, estSupplyBand: 3 } } };
  const probeAir3 = { ...sing3, intel: { JP: { everInspected: true, lastTurn: turn3,
    estAirCount: 45, estSupplyBand: 99 } } };
  const probeNeutral3 = { ...sing3, owner: 'NEUTRAL', intel: { JP: { everInspected: true,
    lastTurn: turn3, estAirCount: 150, estSupplyBand: 3 } } };
  const badBandBase3 = { ...sing3, intel: { JP: { everInspected: true, lastTurn: turn3,
    estSupplyBand: '2' } } };
  api.ensureBaseIntel(badBandBase3);
  const sanitizedOnce3 = JSON.stringify(badBandBase3.intel.JP);
  api.ensureBaseIntel(badBandBase3);
  const capProbe3 = { ...sing3, owner: 'NEUTRAL', groundUnits: [], airUnits: {},
    intel: { JP: { everInspected: true, lastTurn: turn3, estSupplyBand: 3, estAirCount: 90,
      confirmedAirKeys: ['x'] },
      US: { everInspected: true, lastTurn: turn3, estSupplyBand: 2, estAirCount: 45,
        confirmedAirKeys: ['y'] } } };
  api.captureBase(capProbe3, 'JP', { bases: [capProbe3], eraYear: 1942, eraMonth: 1, factions: {} }, []);
  check('情報レイヤー第3段階監査: 航空脅威は帯だけ・中立/不正は不明・占領で旧推定消去',
    api.estimateBaseForObserver(probe3, 'JP', turn3 + 5).airThreatLevel === null
    && api.estimateBaseForObserver(probe3, 'JP', turn3 + 5).supplyBand === 3
    && api.estimateBaseForObserver(probe3, 'JP', turn3 + 6).supplyBand === null
    && api.estimateBaseForObserver(probeAir3, 'JP', turn3).airThreatLevel === 2
    && api.estimateBaseForObserver(probeAir3, 'JP', turn3).supplyBand === null
    && api.estimateBaseForObserver(probeAir3, 'JP', turn3 + 6).airThreatLevel === null
    && api.estimateBaseForObserver(probeNeutral3, 'JP', turn3).supplyBand === null
    && api.estimateBaseForObserver(probeNeutral3, 'JP', turn3).airThreatLevel === null
    && badBandBase3.intel.JP.estSupplyBand === null
    && JSON.stringify(badBandBase3.intel.JP) === sanitizedOnce3
    && capProbe3.owner === 'JP'
    && capProbe3.intel.JP.estSupplyBand === null && capProbe3.intel.JP.estAirCount === null
    && capProbe3.intel.JP.confirmedAirKeys.length === 0
    && capProbe3.intel.US.estSupplyBand === null && capProbe3.intel.US.estAirCount === null,
    JSON.stringify({ probe: api.estimateBaseForObserver(probe3, 'JP', turn3 + 5), capProbe3: capProbe3.intel }));
  // 真値漏れ修正2026-12-26: 拠点intel帯への誤差横展開・概数化・推定ビュー
  let bandShifted3 = 0, bandMatched3 = 0;
  const defenderBands3 = [[1, 0], [300, 150], [800, 550], [1600, 1200], [3200, 2400], [6400, 4800], [12000, 9200], [20000, 16000], [32000, 26000], [Infinity, 40000]];
  for (let i = 0; i < 2000; i++) {
    const men = 200 + ((i * 104729) % 20000);
    const est = api.intelBandWithError(men, defenderBands3, err1935.airRate,
      api.intelEstimateNoise(`base${i}`, 'JP', 100 + (i % 50), 'defender'),
      api.intelEstimateDraw(`base${i}`, 'JP', 100 + (i % 50), 'defenderFalse'));
    const trueMid = defenderBands3.find(([lim]) => men < lim)[1];
    if (est === trueMid) bandMatched3++; else bandShifted3++;
  }
  const leakBase3 = { ...sing3, intel: {} };
  api.recordBaseIntelSnapshot(leakBase3, 'JP', { turn: 20, detailLevel: 2,
    eraYear: 1935, reconDoctrine: { stage: 1 }, berthedShipCount: 7, dockyardJobCount: 3 });
  const leakSnap3 = { ...leakBase3.intel.JP };
  api.clearBaseEstimateOnOwnerChange(leakBase3);
  const tacAiSrc3 = fs.readFileSync(path.join(root, 'game/tactical-ai.js'), 'utf8');
  check('真値漏れ修正: intel帯誤差・概数化・AI推定ビュー・perceivesSub条件',
    bandShifted3 > 50 && bandMatched3 > bandShifted3
    && api.intelBandWithError(0, defenderBands3, err1935.airRate, 0, 0.99) === 0
    && [0, 150, 550, 1200, 2400, 4800, 9200, 16000, 26000, 40000].includes(leakSnap3.estDefenderMen)
    && leakBase3.intel.JP.estDefenderMen === null
    && leakBase3.intel.JP.estBerthedShips === null
    && leakBase3.intel.JP.dockyardActivityLv === null
    && api.approxAirLossText(1) === '数機' && api.approxAirLossText(23) === '約20機'
    && api.approxMenText(40) === '数十名' && api.approxMenText(1234) === '約1,250名'
    && api.runwayDamageBandLabel(73) === '大破・制限中'
    && tacAiSrc3.includes('estimateBaseForObserver?.(b, aiSide, strategicTurn)')
    && !tacAiSrc3.includes('(b.runwayDamage || 0) < 85')
    && tacAiSrc3.includes("perceivesSub: lv >= 2 && rolesStr.includes('潜水艦')")
    && !tacAiSrc3.includes("perceivesSub: ef.type === 'SS'"),
    JSON.stringify({ bandShifted3, bandMatched3, leakSnap3 }));
  const shipsSrc3 = fs.readFileSync(path.join(root, 'data/ships.js'), 'utf8');
  const groundSrc3 = fs.readFileSync(path.join(root, 'data/ground.js'), 'utf8');
  const tacAiSrc3b = tacAiSrc3;
  check('真値漏れ監査: 境界値・概数ヘルパー・ログ視点・時刻単位',
    api.scaleMidWithError(2, 0.3, 0.5) === 1.5 && api.scaleMidWithError(4, 0.3, 0.5) === 3.5
    && api.scaleMidWithError(2, 1, 1) === 3.5
    && api.intelBandWithError(3, [[1, 0], [3, 2], [6, 4.5], [10, 8], [16, 13], [Infinity, 20]], 0.6, -0.1, 0.99) === 4.5
    && api.approxMenText(5) === '数名' && api.approxMenText(NaN) === '不明'
    && api.approxAirLossText(Infinity) === '不明' && api.runwayDamageBandLabel(NaN) === '不明'
    && !shipsSrc3.includes('健全度${target.hp}')
    && groundSrc3.includes('部隊・命令詳細は不明')
    && tacAiSrc3b.includes('battleState.currentTurn || turn'),
    JSON.stringify({ scale2: api.scaleMidWithError(2, 0.3, 0.5) }));
  // 戦況報告文精査（2026-12-28）: 主語・述語を一括整形し、ゼロ件・損傷のみ・
  // 廃棄のみでも文がねじれない。敵は概数申告＋損傷の有無まで。
  const airClause = globalThis.SolomonAircraft?.formatAirLossClause;
  const airSrcReport = fs.readFileSync(path.join(root, 'data/aircraft.js'), 'utf8');
  const shipsSrcReport = fs.readFileSync(path.join(root, 'data/ships.js'), 'utf8');
  check('戦況報告文: 航空損害文の敵味方・ゼロ件・損傷のみが成立する',
    typeof airClause === 'function'
    && airClause('自軍攻撃隊', 0, 0, true) === '自軍攻撃隊に損失はなかった'
    && airClause('自軍直掩機', 1, 0, true) === '自軍直掩機は1機を喪失'
    && airClause('自軍直掩機', 0, 2, true, 1) === '自軍直掩機は廃棄1機・損傷2機'
    && airClause('敵攻撃隊', 0, 0, false) === '敵攻撃隊の損失は確認されなかった'
    && airClause('敵攻撃隊', 0, 3, false) === '敵攻撃隊に損傷機もある模様（喪失は未確認）'
    && /敵攻撃隊は.+機を喪失したと推定。損傷機もある模様/.test(airClause('敵攻撃隊', 5, 2, false))
    && !airSrcReport.includes('滑走路破壊は無効')
    && !shipsSrcReport.includes('滑走路破壊は無効')
    && !shipsSrcReport.includes('敵水際陣地は制圧状態（反撃火力大幅低下中）')
    && shipsSrcReport.includes('自軍水際陣地は制圧状態'),
    JSON.stringify({ enemy: airClause?.('敵攻撃隊', 5, 2, false) }));
  const estFresh = api.estimateBaseForObserver(sing3, 'JP', st3.currentTurn || 1);
  const estStale = api.estimateBaseForObserver(sing3, 'JP', (st3.currentTurn || 1) + 6);
  check('情報公開第3段階: 鮮度で不確実性が増し工廠稼働は期限切れで不明',
    estFresh.freshness === 1 && estFresh.uncertainty < 0.3
    && estStale.freshness === 0 && estStale.uncertainty >= 0.7 && estStale.dockyardActivityLv === null,
    JSON.stringify({ estFresh, estStale }));
  const plan3 = ai3.estimatedEnemyBase(st3, 'JP', sing3);
  // 計画守備は不確実性で上乗せされるが、過信する陣営（日本・委任スケール）
  // の推定偏りで推定値そのものを下回ることがある（AI人間らしさ第1段階）
  check('情報公開第3段階: AI計画守備は不確実性と推定偏りで決まる',
    plan3.defMenPlan >= plan3.defMen * 0.85 && plan3.defMenPlan > 0
    && plan3.biasMul < 1,
    JSON.stringify({ defMen: plan3.defMen, defMenPlan: plan3.defMenPlan, biasMul: plan3.biasMul }));
  const enemyFleet3 = st3.fleets.find((f) => f.owner === 'UK' && !f.dockedBaseId)
    || st3.fleets.find((f) => f.owner === 'UK');
  enemyFleet3.dockedBaseId = null;
  enemyFleet3.intel = enemyFleet3.intel || {};
  enemyFleet3.intel.JP = { visible: false, everSpotted: false, lastLat: null, lastLon: null, lastTurn: 0, estimatedCount: 0 };
  const contactsUnseen = ai3.estimatedEnemyFleetContacts(st3, 'JP', 'UK');
  enemyFleet3.intel.JP = { visible: true, everSpotted: true, lastLat: enemyFleet3.lat, lastLon: enemyFleet3.lon,
    lastTurn: st3.currentTurn || 1, estimatedCount: 5 };
  const contactsSeen = ai3.estimatedEnemyFleetContacts(st3, 'JP', 'UK');
  check('情報公開第3段階: 敵艦隊接触は発見済みのみ推定隻数で返る',
    contactsSeen.length === contactsUnseen.length + 1
    && contactsSeen.some((c) => c.estCount > 4 && c.estCount <= 5 && c.visible),
    JSON.stringify(contactsSeen));
  const aiSrc3 = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
  check('情報公開第3段階: 侵攻・河川封鎖・陸上攻勢が推定ビュー経由',
    aiSrc3.includes('estimatedEnemyBase(strategicState, side, b)')
    && aiSrc3.includes('estimatedEnemyFleetContacts(strategicState, side, b.owner)')
    && aiSrc3.includes('updateStrategicBaseIntel?.(strategicState, side, turn, eraYear, eraMonth)')
    && !aiSrc3.includes('const enemyNavalNear = (strategicState.fleets || [])'));
  globalThis.SolomonRng.setState(rngState3);
} catch (e) { check('情報公開範囲第3段階回帰', false, e.stack); }

try {
  // 情報公開範囲第3段階監査: 正確値漏れ・不正intel・接触鮮度の回帰
  const aiA = globalThis.SolomonStrategicAI;
  const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const singA = stA.bases.find((b) => b.id === 'singapore');
  singA.airUnits = { ...(singA.airUnits || {}), audit_probe: 42 };
  singA.runwayDamage = 73;
  const jpFleetA = stA.fleets.find((f) => f.owner === 'JP');
  jpFleetA.dockedBaseId = null; jpFleetA.lat = singA.lat; jpFleetA.lon = singA.lon;
  // 自軍艦の停泊と自軍・徴用ジョブは敵の在泊・稼働に数えない
  const jpDockedA = stA.fleets.find((f) => f.owner === 'JP' && f !== jpFleetA);
  jpDockedA.dockedBaseId = 'singapore';
  stA.buildQueue = [
    { id: 'qa1', baseId: 'singapore', owner: 'UK' },
    { id: 'qa2', baseId: 'singapore', owner: 'JP' },
    { id: 'qa3', baseId: 'singapore', owner: 'UK', kind: 'requisition' }
  ];
  api.updateStrategicBaseIntel(stA, 'JP', stA.currentTurn || 1, 1935, 1);
  const snapA = singA.intel.JP;
  check('情報公開第3段階監査: 駐機数・滑走路被害は帯の中点だけを記録',
    [0, 3, 10, 22, 45, 90, 150].includes(snapA.estAirCount) && snapA.estAirCount !== 42
    && [0, 25, 65, 85, 95].includes(snapA.runwayDamageKnown) && snapA.runwayDamageKnown !== 73,
    JSON.stringify(snapA));
  check('情報公開第3段階監査: 在泊・工廠ジョブは所有者側だけを数える（稼働区分は誤差で隣へずれる場合あり）',
    snapA.dockyardActivityLv >= 0 && snapA.dockyardActivityLv <= 2,
    JSON.stringify({ berthed: snapA.estBerthedShips, activity: snapA.dockyardActivityLv }));
  // 不正intelの正規化（未来ターン・負数・巨大値・未知項目・HTML文字列）
  singA.intel = { JP: { everInspected: true, lastTurn: 999999, detailLevel: 99,
    estDefenderMen: -5000, estAirCount: 99999, dockyardKnown: true,
    dockyardActivityLv: 99, dockyardActivityTurn: 999999,
    dockyardSource: '<script>x</script>', evilExact: 12345 },
    XX: { everInspected: true, estDefenderMen: 12345 } };
  api.ensureBaseIntel(singA);
  const cleanA = singA.intel.JP;
  const estBadA = api.estimateBaseForObserver(singA, 'JP', 10);
  check('情報公開第3段階監査: 不正intelは正規化され未来記録は鮮度1にならない',
    !singA.intel.XX && !('evilExact' in cleanA) && cleanA.detailLevel === 2
    && cleanA.estDefenderMen >= 0 && cleanA.estAirCount <= 150
    && cleanA.dockyardActivityLv === null && !cleanA.dockyardSource.includes('<')
    && estBadA.freshness === 0 && estBadA.dockyardActivityLv === null,
    JSON.stringify({ cleanA, estBadA }));
  // 工業事前推定から正確な港Lv境界が漏れない（Lv3とLv4で同一）
  const port3A = { ...singA, portLv: 3, intel: {} };
  const port4A = { ...singA, portLv: 4, intel: {} };
  check('情報公開第3段階監査: 事前推定は規模区分のみで港Lv3/4を判別できない',
    api.estimateBaseForObserver(port3A, 'JP', 1).industrySum
      === api.estimateBaseForObserver(port4A, 'JP', 1).industrySum);
  // 古いvisible接触と全艦撃沈艦隊は接触として残らない
  const ukFleetA = stA.fleets.find((f) => f.owner === 'UK');
  ukFleetA.dockedBaseId = null;
  ukFleetA.intel = { JP: { visible: true, everSpotted: true, lastLat: ukFleetA.lat,
    lastLon: ukFleetA.lon, lastTurn: 1, estimatedCount: 7 } };
  stA.currentTurn = 100;
  const staleContactsA = aiA.estimatedEnemyFleetContacts(stA, 'JP', 'UK')
    .filter((c) => c.estCount >= 7);
  ukFleetA.intel.JP.lastTurn = 100;
  ukFleetA.ships.forEach((sh) => { sh.sunk = true; });
  const sunkContactsA = aiA.estimatedEnemyFleetContacts(stA, 'JP', 'UK');
  check('情報公開第3段階監査: 古いvisible接触・全艦撃沈艦隊は接触に残らない',
    staleContactsA.length === 0 && sunkContactsA.length === 0,
    JSON.stringify({ staleContactsA, sunkContactsA }));
  const aiSrcA = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
  check('情報公開第3段階監査: 揚陸見積もりは推定港Lv・作戦カウントは友好分のみ',
    aiSrcA.includes('portLv: Math.round(est.portLv)')
    && aiSrcA.includes('非同盟AIの秘密作戦を全知で数えない'));
} catch (e) { check('情報公開範囲第3段階監査回帰', false, e.stack); }


try {
  const readSrc = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  const app = readSrc('ui/strategic-app.js');
  check('全体監査: 強襲上陸・甲標的の敵拠点探索が友好ゲートで塞がれない',
    !app.includes('(!isFriendlyOwner(b.owner, fleet.owner) && b.accessOwner !== fleet.owner) || !predicate(b)')
    && app.includes('b.owner !== f.owner && !api.isAlliedFaction(b.owner, f.owner)')
    && app.includes('b.canLand !== false || (b.riverPort && api.riverLandingCheck'));
  check('全体監査: 戦術帰還は手動セーブを上書きせずオートセーブへ',
    app.includes("saveGameToSlot('pacificwar_strategic_autosave', 'strategic-autosave')")
    && !app.includes("saveGameToSlot('pacificwar_strategic_save', 'strategic-autosave')"));
  const ai = readSrc('game/strategic-ai.js') + readSrc('game/strategic-ai-import.js'), econ = readSrc('game/strategic-economy.js'); // 輸入配備は2026-12-30に切り出し
  check('全体監査: AI退役・輸入配備が搭乗員基準へ通知される',
    ai.includes('noteAircraftTransfer?.(strategicState, side, -retire)')
    && ai.includes('noteAircraftTransfer?.(strategicState, side, delivered)'));
  check('全体監査: 改装完了で損傷が全回復しない',
    econ.includes('改装は修理ではない') && econ.includes('oldParts.get(p.id)'));
  check('全体監査: 守備隊流用と敵港維持消費を防止（条約港停泊のみ例外）',
    econ.includes('u.owner === owner && !u.marching')
    && econ.includes('b.accessOwner !== f.owner')
    && econ.includes('canFleetTreatyDock?.(strategicState, f, b))) return;'));
  const tb = readSrc('ui/tactical-battle.js'), tm = readSrc('ui/tactical-modals.js');
  check('全体監査: 作戦命令・戦果の敵正確情報を推定化',
    tb.includes('詳細は偵察で判明') && tm.includes('作戦中は推定のみ'));
} catch (e) { check('全体監査回帰', false, e.stack); }



console.log('[残課題監査] 回帰（2026-12-17）');
try {
  const hist2 = globalThis.SolomonHistorical;
  // 西海岸増設船台はホワイトリストのみ（マニラ・占領地は対象外）
  const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist2.ensureHistoricalSystems(stW); stW.eraYear = 1943; stW.eraMonth = 6;
  hist2.setPair(stW, 'JP', 'US', { war: true, alignment: 'hostile', relation: -100 });
  const bonusAt = (id) => hist2.usEmergencyWestCoastBonusWays(stW, stW.bases.find((b) => b.id === id));
  check('監査: 西海岸増設船台はSF+4・SD/シアトル+3・LA/ポートランド/真珠湾+1・マニラ0（合計13枠不変）',
    bonusAt('san_francisco') === 4 && bonusAt('san_diego') === 3 && bonusAt('seattle') === 3
    && bonusAt('los_angeles') === 1 && bonusAt('portland') === 1
    && bonusAt('pearl_harbor') === 1 && bonusAt('manila') === 0,
    JSON.stringify(['san_francisco','san_diego','seattle','los_angeles','portland','pearl_harbor','manila'].map(bonusAt)));
  // 旧形式ミラー取込が isAlliedPair 経由でも走る
  const stL = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist2.ensureHistoricalSystems(stL);
  hist2.setPair(stL, 'JP', 'TH', { war: false, alignment: 'ally', relation: 60 });
  stL.declaredWars = [{ a: 'JP', b: 'TH' }];
  check('監査: 旧形式ミラーの交戦が同盟判定より優先される',
    hist2.isAlliedPair('JP', 'TH', stL) === false && hist2.isWarPair('JP', 'TH', stL) === true);
  // actorSideガード: 他国拠点の拡張・編成・鉄道破壊は拒否
  const anshan = stW.bases.find((b) => b.id === 'anshan') || stW.bases.find((b) => b.owner === 'MAN');
  check('監査: 同盟国拠点への拡張・編成はactorSideで拒否される',
    hist2.startBaseExpansion(stW, anshan, 'port', 'JP').ok === false
    && hist2.startUnitFormation(stW, anshan.id, 'infantry', {}, 'JP').ok === false);
  // 配分係数の飽和なし・最低3%保証
  const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist2.ensureHistoricalSystems(stA);
  let minShare = 1;
  for (const side of Object.keys(stA.historical.allocation || {})) {
    for (const kind of Object.keys(stA.historical.allocation[side] || {})) {
      for (const v of Object.values(stA.historical.allocation[side][kind] || {})) minShare = Math.min(minShare, v);
    }
  }
  check('監査: 国家配分の最低3%が保証される', minShare >= 0.0299, `min=${minShare}`);
  // スーラバヤは1937年3月まで改装中
  const sura = stA.fleets.flatMap((f) => (f.ships || []).map((sh) => ({ f, sh })))
    .find((x) => (x.sh.name || '').includes('ゼーヴェン') || (x.sh.classKey || '').includes('soerabaia'));
  check('監査: スーラバヤは初期配置で改装中（1937年3月完了）',
    !!sura && !!(sura.f.repairJob || sura.sh.repairJob), JSON.stringify(sura && sura.f.repairJob));
} catch (e) { check('残課題監査回帰', false, e.stack); }

console.log('[セーブ圧縮保存] 回帰');
try {
  const cui = globalThis.SolomonCommonUI;
  const hist = globalThis.SolomonHistorical;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  api.declareWar(st, 'JP', 'US', []);
  const rawSave = api.exportStrategicSaveData(st);
  const scoreBefore = hist.strategicScore(st, 'JP').total;
  const meta = { scenarioTitle: st.scenarioTitle, playerSide: 'JP', currentTurn: st.currentTurn, eraYear: st.eraYear, baseCount: st.bases.length };
  const enc = await cui.encodeStoredPayload('strategic-save', rawSave, meta);
  const header = cui.parseStoredHeader(enc.text);
  check('圧縮保存: gzip封筒に形式・版・圧縮方式・metaヘッダが付き大幅に縮む',
    enc.compression === 'gzip' && header.version === 1 && header.compression === 'gzip'
    && header.kind === 'strategic-save' && header.meta.baseCount === EXPECTED_BASE_COUNT
    && enc.storedChars < enc.rawChars * 0.2,
    JSON.stringify({ raw: enc.rawChars, stored: enc.storedChars, header }));
  const dec = await cui.decodeStoredPayload(enc.text);
  const restored = api.importStrategicSaveData(dec.text);
  check('圧縮保存: 往復で拠点355件・外交状態・スコアが一致する',
    dec.ok && restored.bases.length === EXPECTED_BASE_COUNT
    && hist.isWarPair('JP', 'US', restored)
    && hist.strategicScore(restored, 'JP').total === scoreBefore,
    JSON.stringify({ bases: restored.bases.length, score: hist.strategicScore(restored, 'JP').total, scoreBefore }));
  // 旧形式: v3非圧縮・v2（ミラー付き）とも封筒なしで読める
  const legacyV3 = await cui.decodeStoredPayload(rawSave);
  check('圧縮保存: v3非圧縮セーブを旧形式として読み込める',
    legacyV3.ok && legacyV3.legacy && api.importStrategicSaveData(legacyV3.text).bases.length === EXPECTED_BASE_COUNT);
  const v2obj = JSON.parse(rawSave);
  v2obj.saveFormatVersion = 2;
  v2obj.diplomacy = { US: { relation: -100 } };
  v2obj.declaredWars = [{ a: 'JP', b: 'US', year: 1941, month: 12 }];
  delete v2obj.historical;
  const legacyV2 = await cui.decodeStoredPayload(JSON.stringify(v2obj));
  const restoredV2 = api.importStrategicSaveData(legacyV2.text);
  check('圧縮保存: v2以前のセーブ（外交ミラー付き）も読み込める',
    legacyV2.ok && legacyV2.legacy && restoredV2.bases.length === EXPECTED_BASE_COUNT && hist.isWarPair('JP', 'US', restoredV2));
  // Blob/Response が無い環境でも圧縮・解凍できる（ReadableStream直接組み立て。
  // Blob.stream 依存で圧縮可能なのに非圧縮へ落ちる回帰防止。2026-12-19 CI対策）
  const savedBlob = globalThis.Blob, savedResponse = globalThis.Response;
  globalThis.Blob = undefined; globalThis.Response = undefined;
  const encNoBlob = await cui.encodeStoredPayload('strategic-save', rawSave, meta);
  const decNoBlob = await cui.decodeStoredPayload(encNoBlob.text);
  globalThis.Blob = savedBlob; globalThis.Response = savedResponse;
  check('圧縮保存: Blob/Responseが無い環境でもgzip圧縮・解凍できる',
    encNoBlob.compression === 'gzip' && decNoBlob.ok && decNoBlob.text === rawSave,
    encNoBlob.compression);
  // フォールバック: CompressionStream が無い環境では非圧縮封筒で保存・読込できる
  const savedCS = globalThis.CompressionStream;
  globalThis.CompressionStream = undefined;
  const encNone = await cui.encodeStoredPayload('strategic-save', rawSave, meta);
  const decNone = await cui.decodeStoredPayload(encNone.text);
  globalThis.CompressionStream = savedCS;
  check('圧縮保存: 圧縮APIが無い環境では非圧縮封筒へフォールバックする',
    encNone.compression === 'none' && decNone.ok && decNone.text === rawSave);
  // 圧縮失敗（コンストラクタ例外）でもフォールバックする
  globalThis.CompressionStream = class { constructor() { throw new Error('unsupported'); } };
  const encThrow = await cui.encodeStoredPayload('strategic-save', rawSave, meta);
  globalThis.CompressionStream = savedCS;
  check('圧縮保存: 圧縮処理が失敗しても非圧縮で保存できる', encThrow.compression === 'none');
  // 解凍APIが無い環境では圧縮セーブを誤読せず理由付きで失敗する
  const savedDS = globalThis.DecompressionStream;
  globalThis.DecompressionStream = undefined;
  const decNoApi = await cui.decodeStoredPayload(enc.text);
  globalThis.DecompressionStream = savedDS;
  check('圧縮保存: 解凍APIが無い環境では理由付きで読み込み失敗になる',
    !decNoApi.ok && /読み込めません/.test(decNoApi.reason));
  // 破損ペイロード
  const corrupt = enc.text.replace(/"payload":"[^"]+"/, '"payload":"!!!not-base64!!!"');
  const decCorrupt = await cui.decodeStoredPayload(corrupt);
  check('圧縮保存: 破損した圧縮データは理由付きで失敗する', !decCorrupt.ok && Boolean(decCorrupt.reason));
  // 保存失敗で既存セーブを壊さない（容量不足を模擬）
  localStorage.clear();
  const firstSave = await cui.saveStoredPayload('pacificwar_strategic_save', 'strategic-save', rawSave, meta);
  const storedBefore = cui.storageGet('pacificwar_strategic_save');
  const realSetItem = localStorage.setItem;
  localStorage.setItem = () => { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; };
  const failedSave = await cui.saveStoredPayload('pacificwar_strategic_save', 'strategic-save', rawSave, meta);
  localStorage.setItem = realSetItem;
  check('圧縮保存: 保存失敗でも既存セーブがそのまま残る',
    firstSave.ok && !failedSave.ok && cui.storageGet('pacificwar_strategic_save') === storedBefore);
  // 競合: 同一キーへの連続保存は呼び出し順に書き、最後のスナップショットが残る
  const p1 = cui.saveStoredPayload('pacificwar_strategic_autosave', 'strategic-autosave', 'first-'.repeat(20000), {});
  const p2 = cui.saveStoredPayload('pacificwar_strategic_autosave', 'strategic-autosave', 'second', {});
  await Promise.all([p1, p2]);
  const queued = await cui.loadStoredPayload('pacificwar_strategic_autosave');
  check('圧縮保存: 保存中の二重保存でも順序が守られ最後の内容が残る', queued.ok && queued.text === 'second');
  // 削除: 圧縮中の保存が削除後に復活しない
  const p3 = cui.saveStoredPayload('pacificwar_strategic_autosave', 'strategic-autosave', 'data-'.repeat(20000), {});
  const pDel = cui.removeStoredPayload('pacificwar_strategic_autosave');
  await Promise.all([p3, pDel]);
  check('圧縮保存: 保存中の削除でデータが復活しない', cui.storageGet('pacificwar_strategic_autosave') === null);
  // 同種欠陥全体検索: 直接の localStorage/sessionStorage 使用は共通層だけ
  const srcFiles = [];
  for (const dir of ['ui', 'game', 'data', 'map']) {
    for (const f of fs.readdirSync(path.join(root, dir))) if (f.endsWith('.js')) srcFiles.push(`${dir}/${f}`);
  }
  const directUsers = srcFiles.filter((f) => f !== 'ui/common.js'
    && /(^|[^.\w])(localStorage|sessionStorage)\s*\./.test(fs.readFileSync(path.join(root, f), 'utf8')));
  check('圧縮保存: 保存先への直接アクセスは共通層（ui/common.js）だけに統一されている',
    directUsers.length === 0, directUsers.join(','));
  const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  const modSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
  const tacSrc = fs.readFileSync(path.join(root, 'ui/tactical-app.js'), 'utf8');
  check('圧縮保存: 手動・オート・バックアップ・ハンドオフ・結果の全経路が圧縮保存を通る',
    appSrc.includes("saveGameToSlot('pacificwar_strategic_save', 'strategic-save')")
    && appSrc.includes("saveGameToSlot('pacificwar_strategic_autosave', 'strategic-autosave')")
    && modSrc.includes("saveStoredPayload('pacificwar_strategic_backup', 'strategic-backup'")
    && modSrc.includes("saveStoredPayload('pacificwar_tactical_handoff', 'tactical-handoff'")
    && tacSrc.includes("saveStoredPayload('pacificwar_tactical_result', 'tactical-result'")
    && tacSrc.includes("decodeStoredPayload(rawHandoff, ['tactical-handoff'])"));
} catch (e) { check('セーブ圧縮保存回帰', false, e.stack); }


console.log('[全体監査2026-12-18] バグチェック・軽量化回帰');
try {
  const hist = globalThis.SolomonHistorical, shipApi = globalThis.SolomonShips;
  const econ = globalThis.SolomonStrategicEconomy, stock = globalThis.SolomonStrategicStockpile;
  // 艦載機の基地移転が例外にならない（actorSide未定義の回帰）
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const fleet = st.fleets.find((f) => f.id === 'jp_1935_1st_fleet');
    const base = st.bases.find((b) => b.id === 'kure');
    fleet.dockedBaseId = 'kure'; fleet.lat = base.lat; fleet.lon = base.lon;
    let r = null, err = null;
    try { r = stock.transferCarrierAirToBase(fleet, base, 'a2n_90', 3, st, 'JP'); } catch (e) { err = e; }
    check('全体監査: 艦載機の基地移転が例外なく判定できる', !err && r && typeof r.ok === 'boolean', err?.stack || r?.reason || '');
  }
  // 合併で定員が上限を超えない
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const base = st.bases.find((b) => b.id === 'tokyo') || st.bases[0];
    base.groundUnits = [
      { id: 'mg1', name: '合併甲', owner: base.owner, category: 'infantry', manpower: 1000, establishment: 15000, orgPct: 100, equipment: {} },
      { id: 'mg2', name: '合併乙', owner: base.owner, category: 'infantry', manpower: 1000, establishment: 15000, orgPct: 100, equipment: {} }
    ];
    const r = hist.mergeGroundUnits(st, base.id, 'mg1');
    const target = base.groundUnits.find((u) => u.id === 'mg1');
    check('全体監査: 合併後の定員が兵科上限12000を超えない',
      r.ok && target.manpower === 2000 && target.establishment <= 12000,
      `men=${target?.manpower} est=${target?.establishment}`);
  }
  // 交戦中の仏印進駐判断は消費されない
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    hist.setPair(st, 'JP', 'FR', { war: true, alignment: 'hostile', relation: -100 });
    st.historical.pendingDecisions.push('northern_indochina');
    const r = hist.applyDecision(st, 'northern_indochina', true, []);
    const hanoi = st.bases.find((b) => b.id === 'hanoi');
    check('全体監査: 交戦中の進駐判断は使用権を付与せず消費されない',
      !r.ok && st.historical.decisionsDone.northern_indochina !== 'accepted' && hanoi.accessOwner !== 'JP');
  }
  // 艦隊分離で燃料容量が増殖しない＋機材が分割される
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const fleet = st.fleets.find((f) => f.id === 'jp_1935_south_seas');
    fleet.maxFuel = 200; fleet.fuel = 200; fleet.baseFuelPerHour = 10;
    fleet.equipmentCargo = { aircraft: { a2n_90: 6 }, weapons: {} }; fleet.cargoLoad = {}; fleet.troopLoad = [];
    const aliveN = fleet.ships.filter((sh) => !sh.sunk).length;
    const r = shipApi.splitFleet(fleet, [1], st);
    const totalMax = fleet.maxFuel + (r.newFleet?.maxFuel || 0);
    const eqTotal = (fleet.equipmentCargo.aircraft.a2n_90 || 0)
      + (r.newFleet?.equipmentCargo?.aircraft?.a2n_90 || 0);
    check('全体監査: 艦隊分離で燃料容量・機材総量が保存される',
      r.ok && totalMax === 200 && eqTotal === 6 && aliveN >= 3,
      `max=${totalMax} eq=${eqTotal}`);
  }
  // 河川港第1段階: 遡航区分内の艦隊は入港・泊地補給可、区分超は不可。
  // 初期停泊は民国第二艦隊=南京・仏印艦隊=サイゴン・アムール小艦隊=ハバロフスク。
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const riverFleet = st.fleets.filter((f) => f.dockedBaseId)
      .filter((f) => st.bases.find((b) => b.id === f.dockedBaseId)?.riverPort)
      .map((f) => `${f.id}@${f.dockedBaseId}`).sort();
    const cnFleet = st.fleets.find((f) => f.id === 'cn_1935_2nd_fleet');
    const nanjing = st.bases.find((b) => b.id === 'nanjing');
    cnFleet.fuel = 10;
    const r = api.resupplyFleetAtBase(cnFleet, nanjing, 999);
    const bbFleet = { owner: 'CN', lat: nanjing.lat, lon: nanjing.lon, dockedBaseId: null, fuel: 10, maxFuel: 1000, ships: [{ name: '大和', classKey: 'yamato_bb' }] };
    const rBb = api.resupplyFleetAtBase(bbFleet, nanjing, 999);
    check('河川港第1段階: 初期停泊4件が河川港で、区分内は泊地補給可・戦艦は不可',
      JSON.stringify(riverFleet) === JSON.stringify(['cn_1935_2nd_fleet@nanjing', 'fr_1935_indochina@saigon', 'man_1935_jiangfang@jiamusi', 'su_1935_amur@khabarovsk'])
      && r.ok && !rBb.ok && rBb.reason.includes('大和'),
      `river=${riverFleet} r=${JSON.stringify(r)} rBb=${JSON.stringify(rBb)}`);
  }
  // 河川港第1段階監査（2026-12-23）: 読込転送・毎ターン停泊解除・荷下ろし不可・修理不進行の回帰
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const loaded = econ.importStrategicSaveData(econ.exportStrategicSaveData(st));
    const dockOf = (s, id) => s.fleets.find((f) => f.id === id)?.dockedBaseId;
    const loadOk = dockOf(loaded, 'cn_1935_2nd_fleet') === 'nanjing'
      && dockOf(loaded, 'fr_1935_indochina') === 'saigon'
      && dockOf(loaded, 'su_1935_amur') === 'khabarovsk';
    // 南京停泊の民国第二艦隊に修理ジョブを付け、ターン進行で停泊維持＋修理進行を確認
    const cnFleet = st.fleets.find((f) => f.id === 'cn_1935_2nd_fleet');
    cnFleet.ships[0].repairJob = { daysLeft: 3, totalDays: 3, baseId: 'nanjing' };
    econ.processStrategicTurn(st);
    const turnOk = dockOf(st, 'cn_1935_2nd_fleet') === 'nanjing'
      && dockOf(st, 'fr_1935_indochina') === 'saigon'
      && dockOf(st, 'su_1935_amur') === 'khabarovsk'
      && !cnFleet.ships[0].repairJob;
    // 自軍河川港への荷下ろしは可、遡航区分超過艦は不可
    const cq = st.bases.find((b) => b.id === 'chongqing');
    const tpFleet = { owner: 'CN', short: '小型輸送船団', lat: cq.lat, lon: cq.lon, dockedBaseId: 'chongqing', type: 'TP',
      ships: [{ name: '小型輸送船', classKey: 'cn_requisitioned_tp' }], cargoLoad: { food: 50 }, troopLoad: [] };
    const unloadOk = api.unloadFleetCargoToBase(tpFleet, cq, 999).ok;
    const sg = { ...st.bases.find((b) => b.id === 'saigon'), owner: 'JP' };
    const bbFleet = { owner: 'JP', short: '大和隊', lat: sg.lat, lon: sg.lon, dockedBaseId: null, type: 'BB',
      ships: [{ name: '大和', classKey: 'yamato_bb' }], cargoLoad: { food: 50 }, troopLoad: [] };
    const bbUnload = api.unloadFleetCargoToBase(bbFleet, sg, 999);
    check('河川港監査: 読込・ターン進行で河川港停泊を維持し修理が進み、自軍河川港へ荷下ろし可・区分超過は不可',
      loadOk && turnOk && unloadOk && !bbUnload.ok && bbUnload.reason.includes('大和'),
      `load=${loadOk} turn=${turnOk} unload=${unloadOk} bb=${JSON.stringify(bbUnload)}`);
  }
  // 重複貿易契約は上限までしか配送されない
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.tradeContracts = [
      { id: 't1', owner: 'JP', partner: 'US', resourceKey: 'crudeOil', amountPerTurn: 500, status: 'active' },
      { id: 't2', owner: 'JP', partner: 'US', resourceKey: 'crudeOil', amountPerTurn: 500, status: 'active' }
    ];
    globalThis.SolomonStrategicTrade.processTradeContracts(st, []);
    check('全体監査: 重複貿易契約が統合される', st.tradeContracts.length === 1,
      `n=${st.tradeContracts.length}`);
  }
  // 旧セーブ異常値: 工場ロット・修理工期が正規化される
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const raw = JSON.parse(econ.exportStrategicSaveData(st));
    raw.factoryQueue = [{ id: 'fq1', kind: 'aircraft', itemKey: 'a2n_90', owner: 'JP', baseId: 'tokyo', lotSize: 999999, daysLeft: 10, totalDays: 10 }];
    raw.fleets[0].ships[0].repairJob = { daysLeft: 'x' };
    raw.fleets[0].ships[0].refitJob = { daysLeft: null, presetKey: 'unknown_preset_xyz' };
    const loaded = econ.importStrategicSaveData(JSON.stringify(raw));
    check('全体監査: 旧セーブの工場ロット・修理改装ジョブが正規化される',
      loaded.factoryQueue[0].lotSize <= 24
      && Number.isFinite(loaded.fleets[0].ships[0].repairJob.daysLeft)
      && loaded.fleets[0].ships[0].refitJob === null,
      `lot=${loaded.factoryQueue[0].lotSize}`);
  }
  // 陸路輸送に人口を指定できない
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const r = globalThis.SolomonStrategicTransport.createLandConvoyRoute(st,
      { fromBaseId: 'tokyo', toBaseId: 'nagoya', resources: ['population', 'population'] });
    const route = (st.landConvoys || []).find((lc) => lc.id === r.route?.id);
    check('全体監査: 陸路輸送の品目が有効資源だけに絞られる',
      !route || !route.resources.includes('population'), JSON.stringify(route?.resources));
  }
} catch (e) { check('全体監査2026-12-18回帰', false, e.stack); }

console.log('[基本操作] 取消・解体・解散・スクラップ・行軍取消回帰');
try {
  const econ = globalThis.SolomonStrategicEconomy;
  const stock = globalThis.SolomonStrategicStockpile;
  const hist = globalThis.SolomonHistorical;
  const ground = globalThis.SolomonGround;
  const mk = () => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    return st;
  };

  // 工場生産取消: 費用記録・逓減返還・他国拒否・二重取消拒否
  {
    const st = mk();
    const tokyo = st.bases.find((b) => b.id === 'tokyo');
    tokyo.aluminum = 5000; tokyo.iron = 5000; tokyo.avgas = 5000; tokyo.ammo = 5000; tokyo.machineTools = 500;
    const entry = world.getAvailableAircraftCatalog(st, 'JP')[0];
    const alu0 = tokyo.aluminum;
    const r = stock.startFactoryProduction(st, tokyo, 'aircraft', entry.airKey);
    check('基本操作: 工場生産に支払い内訳が記録される',
      r.ok && r.job.paidCost && r.job.paidSkilled > 0 && r.job.resourceSources,
      JSON.stringify({ ok: r.ok, reason: r.reason }));
    check('基本操作: 他国の工場生産は取り消せない',
      !stock.cancelFactoryProduction(st, r.job.id, 'US').ok);
    const c = stock.cancelFactoryProduction(st, r.job.id, 'JP');
    check('基本操作: 工場生産取消で資材が逓減返還されラインが空く',
      c.ok && tokyo.aluminum > alu0 - (r.job.paidCost.aluminum || 0) && tokyo.aluminum <= alu0
      && !st.factoryQueue.some((q) => q.id === r.job.id), JSON.stringify(c));
    check('基本操作: 工場生産の二重取消は拒否される',
      !stock.cancelFactoryProduction(st, r.job.id, 'JP').ok);
    // 旧セーブ形式（支払い記録なし）は返還なしで除去のみ
    st.factoryQueue.push({ id: 'old_fac', kind: 'aircraft', itemKey: entry.airKey, itemName: '旧',
      owner: 'JP', baseId: 'tokyo', lotSize: 6, unitLabel: '機', daysLeft: 10, totalDays: 20 });
    const alu1 = tokyo.aluminum;
    const c2 = stock.cancelFactoryProduction(st, 'old_fac', 'JP');
    check('基本操作: 支払い記録なし旧ジョブは返還なしで除去のみ',
      c2.ok && tokyo.aluminum === alu1 && !st.factoryQueue.some((q) => q.id === 'old_fac'));
  }

  // 軍艦建造取消: historicalInit拒否・返還・他国拒否
  {
    const st = mk();
    const histJob = (st.buildQueue || []).find((q) => q.historicalInit);
    check('基本操作: 開戦前工事（historicalInit）は取消不可',
      !histJob || !econ.cancelShipConstruction(st, histJob.id, histJob.owner).ok);
    const yard = st.bases.find((b) => b.owner === 'JP' && b.isDockyard && (b.portLv || 0) >= 4
      && !(st.buildQueue || []).some((q) => q.baseId === b.id && q.historicalInit));
    const entry = world.getAvailableBuildCatalog(st, 'JP')
      .find((c) => (globalThis.SolomonShips.SHIP_CLASSES[c.classKey]?.role === 'DD'));
    yard.iron = 3000; yard.heavyOil = 3000; yard.ammo = 3000; yard.cement = 3000; yard.machineTools = 999;
    const iron0 = yard.iron;
    const r = econ.startShipConstruction(st, yard, entry.classKey, '取消試験艦', 'JP');
    check('基本操作: 軍艦建造に支払い内訳が記録される',
      r.ok && r.job.paidCost?.iron > 0, JSON.stringify({ ok: r.ok, reason: r.reason }));
    check('基本操作: 他国の艦艇建造は取り消せない',
      !econ.cancelShipConstruction(st, r.job.id, 'US').ok);
    const c = econ.cancelShipConstruction(st, r.job.id, 'JP');
    check('基本操作: 軍艦建造取消で資材が逓減返還され船台が空く',
      c.ok && yard.iron > iron0 - r.job.paidCost.iron && yard.iron <= iron0
      && !st.buildQueue.some((q) => q.id === r.job.id), JSON.stringify(c));
  }

  // 建造UI表示日数と実工期の一致（2026-12-25 保守性）:
  // 工作機械を控除した後の係数で評価する見積もりを起工側と共有する。
  // 中間在庫帯・潤沢・ゼロのいずれでも表示見積もり＝起工後の実工期で、
  // 控除量は従来どおり round(鉄鋼/25) を在庫上限で切った量。
  {
    const cases = [];
    [0, 40, 120, 99999].forEach((stockMt) => {
      const st = mk();
      const yard = st.bases.find((b) => b.owner === 'JP' && b.isDockyard && (b.portLv || 0) >= 4
        && !(st.buildQueue || []).some((q) => q.baseId === b.id && q.historicalInit));
      const entry = world.getAvailableBuildCatalog(st, 'JP')
        .find((c) => (globalThis.SolomonShips.SHIP_CLASSES[c.classKey]?.role === 'DD'));
      yard.iron = 3000; yard.heavyOil = 3000; yard.ammo = 3000; yard.cement = 3000;
      yard.machineTools = stockMt;
      const rc = entry.resourceCost || { iron: entry.cost.cement };
      const quoted = econ.quoteShipConstructionDays(st, yard, entry, rc.iron);
      const r = econ.startShipConstruction(st, yard, entry.classKey, '見積もり試験艦', 'JP');
      const paidMt = Math.min(stockMt, Math.round((rc.iron || 200) / 25));
      cases.push({ stockMt, quoted, ok: r.ok, days: r.job?.daysLeft,
        stockAfter: yard.machineTools, expectedAfter: stockMt - paidMt });
    });
    check('建造見積もり: 表示日数が実工期と一致し工作機械控除量は不変',
      cases.every((c) => c.ok && c.quoted === c.days && c.stockAfter === c.expectedAfter),
      JSON.stringify(cases));
  }

  // 修理・改装取消: 損傷不変・返還・無償改装は返還なし
  {
    const st = mk();
    const fleet = st.fleets.find((f) => f.owner === 'JP' && f.dockedBaseId
      && (f.ships || []).some((sh) => !sh.sunk && !sh.repairJob && !sh.refitJob));
    const base = st.bases.find((b) => b.id === fleet.dockedBaseId);
    base.owner = 'JP'; base.portLv = Math.max(2, base.portLv || 0);
    base.iron = 5000; base.cement = 5000;
    const ship = fleet.ships.find((sh) => !sh.sunk);
    ship.parts = (ship.parts || []).map((pt) => ({ ...pt, hp: Math.floor((pt.maxHp || 100) * 0.5) }));
    const iron0 = base.iron;
    const r = econ.startShipRepair(ship, base, st);
    check('基本操作: 修理に支払い内訳と工期が記録される',
      r.ok && ship.repairJob.paidCost && ship.repairJob.totalDays > 0,
      JSON.stringify({ ok: r.ok, reason: r.reason }));
    const hpBefore = JSON.stringify(ship.parts);
    const c = econ.cancelShipRepairOrRefit(st, fleet.id, ship.name, 'JP');
    check('基本操作: 修理取消で損傷はそのまま・資材逓減返還',
      c.ok && !ship.repairJob && JSON.stringify(ship.parts) === hpBefore
      && base.iron > iron0 - (r.ok ? 200 : 0) && base.iron <= iron0, JSON.stringify(c));
    // 無償改装（waiveCost）は取消しても資源が増えない
    const ship2 = fleet.ships.find((sh) => !sh.sunk && sh !== ship
      && (globalThis.SolomonShips.SHIP_CLASSES[sh.classKey]?.refitOptions || []).length);
    if (ship2) {
      const preset = globalThis.SolomonShips.SHIP_CLASSES[ship2.classKey].refitOptions
        .find((rk) => !globalThis.SolomonShips.REFIT_PRESETS[rk]?.minYear
          || globalThis.SolomonShips.REFIT_PRESETS[rk].minYear <= 1935);
      base.portLv = 5;
      const rr = preset ? econ.startShipRefit(ship2, preset, base, st, { waiveCost: true }) : { ok: false };
      const iron1 = base.iron;
      const cc = rr.ok ? econ.cancelShipRepairOrRefit(st, fleet.id, ship2.name, 'JP') : { ok: false };
      check('基本操作: 無償改装の取消で資源が増えない',
        !rr.ok || (cc.ok && base.iron === iron1 && !ship2.refitJob), JSON.stringify(cc));
    }
  }

  // 工事取消: 施設・試掘・拡張・鉄道／編成は弾く／materialEquivalent不返還
  {
    const st = mk();
    const tokyo = st.bases.find((b) => b.id === 'tokyo');
    tokyo.cement = 3000; tokyo.iron = 3000;
    const r = econ.startFacilityConstruction(st, tokyo, 'cementPlant', 'JP');
    const cement0 = tokyo.cement;
    const c = r.ok ? econ.cancelConstructionJob(st, r.job.id, 'JP') : { ok: false };
    check('基本操作: 施設建設取消で資材逓減返還・施工枠解放',
      c.ok && tokyo.cement > cement0 && tokyo.cement <= cement0 + r.job.cost.cement
      && !st.facilityQueue.some((q) => q.id === r.job.id), JSON.stringify(c));
    check('基本操作: 他国の工事は取り消せない',
      !econ.cancelConstructionJob(st, 'nonexistent', 'US').ok);
    st.facilityQueue.push({ id: 'form_x', kind: 'unitFormation', baseId: 'tokyo', owner: 'JP',
      label: '編成', daysLeft: 10, totalDays: 20 });
    check('基本操作: 編成ジョブは工事取消では弾かれる',
      !econ.cancelConstructionJob(st, 'form_x', 'JP').ok
      && st.facilityQueue.some((q) => q.id === 'form_x'));
    // 旧セーブ cost欠落ジョブは返還なし除去
    st.facilityQueue.push({ id: 'old_fac_job', kind: 'facility', baseId: 'tokyo', owner: 'JP',
      facilityKey: 'ammoFactory', label: '旧工事', daysLeft: 10, totalDays: 20 });
    const cement1 = tokyo.cement;
    const c2 = econ.cancelConstructionJob(st, 'old_fac_job', 'JP');
    check('基本操作: cost欠落の旧工事は返還なしで除去のみ',
      c2.ok && tokyo.cement === cement1);
    // 試掘取消で軽油返還＋燃料同期
    const depBase = st.bases.find((b) => world.POTENTIAL_MAJOR_DEPOSITS?.[b.id]
      && world.POTENTIAL_MAJOR_DEPOSITS[b.id].minYear <= 1935);
    if (depBase) {
      depBase.owner = 'JP'; depBase.cement = 9999; depBase.iron = 9999; depBase.diesel = 9999;
      const sr = econ.startDepositSurvey(st, depBase, 'JP');
      const diesel0 = depBase.diesel;
      const sc = sr.ok ? econ.cancelConstructionJob(st, sr.job.id, 'JP') : { ok: false };
      check('基本操作: 試掘取消で軽油が返還され燃料合計が同期する',
        sc.ok && depBase.diesel > diesel0
        && depBase.fuel === Math.round((depBase.heavyOil || 0) + (depBase.diesel || 0) + (depBase.avgas || 0)),
        JSON.stringify(sc));
    }
  }

  // 施設解体: 一次産業下限・屑鉄返還・往復赤字・ライン超過拒否
  {
    const st = mk();
    const tokyo = st.bases.find((b) => b.id === 'tokyo');
    const primary = Object.entries(tokyo.industry || {}).find(([k, lv]) => lv === 1
      && world.INDUSTRIAL_FACILITY_TYPES[k]?.category === 'primary');
    if (primary) {
      check('基本操作: 一次産業Lv1は解体できない（鉱床永久喪失防止）',
        !econ.demolishFacility(st, tokyo, primary[0], 'JP').ok);
    }
    tokyo.industry.cementPlant = 3;
    const scrap0 = tokyo.scrapIron || 0;
    const q = econ.facilityDemolitionQuote(st, tokyo, 'cementPlant', 'JP');
    const d = econ.demolishFacility(st, tokyo, 'cementPlant', 'JP');
    check('基本操作: 施設解体でLv-1・屑鉄回収（建設費より少ない）',
      q.ok && d.ok && tokyo.industry.cementPlant === 2
      && (tokyo.scrapIron || 0) > scrap0
      && q.scrapIronBack < world.INDUSTRIAL_FACILITY_TYPES.cementPlant.cost.iron,
      JSON.stringify(d));
    check('基本操作: 他国の施設は解体できない',
      !econ.demolishFacility(st, tokyo, 'cementPlant', 'US').ok);
    // 軍需工場: 生産中ジョブが解体後ラインを超える間は不可
    tokyo.industry.militaryFactory = 1;
    st.factoryQueue = [1].map((i) => ({ id: `fq_${i}`, kind: 'aircraft', itemKey: 'x',
      itemName: 'x', owner: 'JP', baseId: 'tokyo', lotSize: 6, daysLeft: 10, totalDays: 20 }));
    check('基本操作: 生産中ジョブ超過時は軍需工場を解体できない',
      !econ.facilityDemolitionQuote(st, tokyo, 'militaryFactory', 'JP').ok);
  }

  // 艦隊解散・艦艇スクラップ
  {
    const st = mk();
    const fleet = st.fleets.find((f) => f.owner === 'JP' && f.dockedBaseId
      && (f.ships || []).filter((sh) => !sh.sunk).length >= 3
      && !(st.autoConvoys || []).some((ac) => ac.fleetId === f.id && (ac.active || ac.suspended)));
    const base = st.bases.find((b) => b.id === fleet.dockedBaseId);
    fleet.cargoLoad = {}; fleet.troopLoad = []; fleet.equipmentCargo = { aircraft: {}, weapons: {} };
    fleet.ships.forEach((sh) => { sh.repairJob = null; sh.refitJob = null; delete sh.pendingDetach; delete sh.pendingConvoyRouteId; });
    const shipCount = fleet.ships.filter((sh) => !sh.sunk).length;
    const fuel0 = fleet.fuel || 0;
    check('基本操作: 他国の艦隊は解散できない', !econ.disbandFleet(st, fleet.id, 'US').ok);
    const d = econ.disbandFleet(st, fleet.id, 'JP');
    const singles = st.fleets.filter((f) => f.dockedBaseId === base.id && f.owner === 'JP'
      && (f.ships || []).filter((sh) => !sh.sunk).length === 1
      && fleet.ships.some((sh) => sh.name === f.ships[0].name));
    check('基本操作: 艦隊解散で単艦待機へ分かれ燃料合計がほぼ保存される',
      d.ok && singles.length === shipCount
      && Math.abs(singles.reduce((a, f) => a + (f.fuel || 0), 0) - fuel0) <= shipCount,
      JSON.stringify({ d: d.ok, singles: singles.length, shipCount }));
    // スクラップ: 乗員損失なし・艦載機移転・返還が建造費未満
    const st2 = mk();
    const f2 = st2.fleets.find((f) => f.owner === 'JP' && f.dockedBaseId
      && (f.ships || []).some((sh) => !sh.sunk && Object.values(sh.airUnits || {}).some((c) => c > 0)));
    const b2 = st2.bases.find((b) => b.id === f2.dockedBaseId);
    b2.owner = 'JP'; b2.portLv = Math.max(2, b2.portLv || 0);
    f2.cargoLoad = {}; f2.troopLoad = [];
    const ship = f2.ships.find((sh) => !sh.sunk && Object.values(sh.airUnits || {}).some((c) => c > 0));
    ship.repairJob = null; ship.refitJob = null;
    const poolBefore = Object.values(stock.getFactionStockpile(st2, 'JP')?.aircraft || {}).reduce((a, c) => a + c, 0);
    const airBefore = Object.values(b2.airUnits || {}).reduce((a, c) => a + c, 0)
      + Object.values(ship.airUnits).reduce((a, c) => a + c, 0) + poolBefore;
    const mob = st2.historical.mobilization.JP;
    mob.lastShipCrewDemand = hist.shipCrewNeed ? 100000 : mob.lastShipCrewDemand;
    const demand0 = mob.lastShipCrewDemand;
    const scrapIron0 = b2.scrapIron || 0;
    const s = econ.scrapShip(st2, f2.id, ship.name, 'JP');
    const poolAfter = Object.values(stock.getFactionStockpile(st2, 'JP')?.aircraft || {}).reduce((a, c) => a + c, 0);
    const airAfter = Object.values(b2.airUnits || {}).reduce((a, c) => a + c, 0) + poolAfter;
    check('基本操作: スクラップで艦載機が基地・備蓄へ移り総数が保たれ乗員基準が下がる',
      s.ok && airAfter === airBefore && mob.lastShipCrewDemand < demand0
      && (b2.scrapIron || 0) >= scrapIron0
      && !f2.ships.some((sh) => sh.name === ship.name), JSON.stringify(s));
    check('基本操作: 他国の艦は除籍できない',
      !econ.scrapShip(st2, f2.id, f2.ships[0]?.name, 'US').ok);
  }

  // 行軍取消・帰還
  {
    const st = mk();
    const from = st.bases.find((b) => b.owner === 'JP' && (b.landRoutes || []).length
      && (b.groundUnits || []).some((u) => u.owner === 'JP' && !u.marching && (u.manpower || 0) > 0));
    const route = from.landRoutes.find((lr) => {
      const dst = st.bases.find((x) => x.id === lr.to);
      return dst && (dst.owner === 'JP' || hist.isAlliedPair?.('JP', dst.owner));
    }) || from.landRoutes[0];
    const unit = from.groundUnits.find((u) => u.owner === 'JP' && !u.marching && (u.manpower || 0) > 0);
    const started = ground.startLandMarch(from, route.to, [unit.id], st, 'JP');
    check('基本操作: 行軍開始（取消試験の前提）', started.ok && Boolean(unit.marching),
      JSON.stringify(started));
    check('基本操作: 他国の部隊の行軍は取り消せない',
      !ground.cancelLandMarch(st, from.id, unit.id, 'US').ok);
    const c0 = ground.cancelLandMarch(st, from.id, unit.id, 'JP');
    check('基本操作: 進捗0の行軍は即時取消で駐留へ戻る',
      c0.ok && c0.cancelled && !unit.marching && from.groundUnits.includes(unit));
    // 進捗ありは帰還行軍になり、到着しても消滅しない
    ground.startLandMarch(from, route.to, [unit.id], st, 'JP');
    unit.marching.progressNm = Math.max(1, (unit.marching.totalNm || 10) / 2);
    const c1 = ground.cancelLandMarch(st, from.id, unit.id, 'JP');
    check('基本操作: 進捗ありの行軍取消は帰還行軍になる',
      c1.ok && c1.returning && unit.marching?.returning && unit.marching.toBaseId === from.id,
      JSON.stringify(c1));
    check('基本操作: 帰還行軍中は再取消できない',
      !ground.cancelLandMarch(st, from.id, unit.id, 'JP').ok);
    unit.marching.progressNm = unit.marching.totalNm;
    ground.processHourlyGroundOperations(st);
    check('基本操作: 帰還到着で部隊が消滅せず駐留へ戻る',
      !unit.marching && from.groundUnits.filter((u) => u.id === unit.id).length === 1);
  }

  // セーブ往復: 支払い記録が保持され改竄値がクランプされる
  {
    const st = mk();
    const raw = JSON.parse(econ.exportStrategicSaveData(st));
    raw.buildQueue = [{ id: 'b1', baseId: 'tokyo', owner: 'JP', classKey: 'dd_x', shipName: '試験',
      daysLeft: 10, totalDays: 20, paidCost: { iron: 99999999 }, paidSkilled: 99999999 }];
    raw.factoryQueue = [{ id: 'f1', kind: 'aircraft', itemKey: 'a2n_90', itemName: 'x', owner: 'JP',
      baseId: 'tokyo', lotSize: 6, daysLeft: 10, totalDays: 20,
      paidCost: { aluminum: 99999999 }, paidSkilled: 99999999, resourceSources: { tokyo: { aluminum: 99999999 } } }];
    const loaded = econ.importStrategicSaveData(JSON.stringify(raw));
    check('基本操作: 改竄された支払い記録は読込でクランプされる',
      loaded.buildQueue[0].paidCost.iron <= 100000 && loaded.buildQueue[0].paidSkilled <= 30000
      && loaded.factoryQueue[0].paidCost.aluminum <= 100000
      && loaded.factoryQueue[0].resourceSources.tokyo.aluminum <= 100000);
  }

  // 試掘・拡張・鉄道工事取消（合成ジョブ）と中国調達予約の戻し
  {
    const st = mk();
    const tokyo = st.bases.find((b) => b.id === 'tokyo');
    tokyo.cement = 1000; tokyo.iron = 1000; tokyo.diesel = 1000;
    st.facilityQueue.push({ id: 'sv1', kind: 'survey', baseId: 'tokyo', owner: 'JP',
      label: '試掘', daysLeft: 45, totalDays: 90, cost: { cement: 160, iron: 140, diesel: 90, materialEquivalent: 390 } });
    const c = econ.cancelConstructionJob(st, 'sv1', 'JP');
    check('基本操作: 試掘取消で軽油返還・資材換算は返還対象外・燃料同期',
      c.ok && tokyo.diesel === 1000 + Math.floor(90 * 0.65)
      && tokyo.cement === 1000 + Math.floor(160 * 0.65)
      && tokyo.fuel === Math.round((tokyo.heavyOil || 0) + tokyo.diesel + (tokyo.avgas || 0)),
      JSON.stringify(c));
    st.facilityQueue.push({ id: 'ex1', kind: 'baseExpansion', expansionKind: 'port', baseId: 'tokyo',
      owner: 'JP', label: '港湾拡張', daysLeft: 90, totalDays: 90,
      cost: { cement: 100, iron: 100, manpower: 1000, skilled: 200, materialEquivalent: 200 } });
    const c2 = econ.cancelConstructionJob(st, 'ex1', 'JP');
    check('基本操作: 拡張取消で開始直後は資材90%返還',
      c2.ok && c2.refunded.cement === 90 && c2.refundedManpower > 0, JSON.stringify(c2));
    const nagoya = st.bases.find((b) => b.id === 'nagoya');
    st.facilityQueue.push({ id: 'rw1', kind: 'railwayConstruction', constructionKind: 'double',
      baseId: 'tokyo', targetBaseId: 'nagoya', owner: 'JP', label: '複線化',
      daysLeft: 10, totalDays: 100, cost: { cement: 100, iron: 100, manpower: 500, skilled: 100 } });
    const c3 = econ.cancelConstructionJob(st, 'rw1', 'JP');
    check('基本操作: 鉄道工事取消で完了直前は資材約45%返還',
      c3.ok && c3.refunded.cement === Math.floor(100 * (0.9 - 0.5 * 0.9)), JSON.stringify(c3));
    // 中国調達予約の戻し
    const cp = globalThis.SolomonStrategicTransport.ensureChinaProcurement(st);
    cp.reservedByKey.test_key = 12;
    st.factoryQueue.push({ id: 'cn1', kind: 'ground', itemKey: 'x', itemName: 'x', owner: 'CN',
      baseId: 'tokyo', lotSize: 12, unitLabel: '門/両', daysLeft: 10, totalDays: 20,
      chinaReserveKey: 'test_key', chinaReserveCount: 12 });
    tokyo.owner = 'CN';
    const c4 = stock.cancelFactoryProduction(st, 'cn1', 'CN');
    check('基本操作: 工場取消で中国調達予約が戻る',
      c4.ok && cp.reservedByKey.test_key === 0, JSON.stringify(c4));
  }


  // 監査2026-12-19回帰: スクラップ原資・乗員繰越・容量・白名单・owner補完・解散保存
  {
    const st = mk();
    const tokyo = st.bases.find((b) => b.id === 'tokyo');
    // カタログ外主力艦のスクラップ原資が排水量相応になる（扶桑級相当）
    const fleet = { id: 'audit_f', owner: 'JP', dockedBaseId: 'tokyo', ships: [], cargoLoad: {}, troopLoad: [] };
    const fuso = st.fleets.flatMap((f) => f.ships || []).find((sh) => sh.name === '扶桑')
      || { name: '扶桑', classKey: 'bb_fuso', airUnits: {} };
    fleet.ships = [{ ...fuso, name: '扶桑', repairJob: null, refitJob: null, airUnits: {} }];
    st.fleets.push(fleet);
    const q = econ.shipScrapQuote(st, fleet, fleet.ships[0], 'JP');
    check('監査: カタログ外主力艦のスクラップ屑鉄が排水量相応（無価値化しない）',
      q.scrapIronBack > 100, JSON.stringify(q));
    // 乗員: 基準未反映艦の除籍で繰越が消えない
    const mob = st.historical.mobilization.JP;
    const demand = hist.embarkedCrewDemand(st, 'JP');
    mob.lastShipCrewDemand = demand; mob.crewLossCarry = 300;
    hist.noteShipScrapped(st, 'JP', fleet.ships[0].classKey, demand + 1500);
    check('監査: 就役直後艦の除籍で乗員基準を二重に引かない',
      mob.lastShipCrewDemand === demand && mob.crewLossCarry === 300,
      JSON.stringify({ d: mob.lastShipCrewDemand, demand }));
    // 艦載機容量: 飛行場Lv0では基地へ移らず備蓄へ
    const st3 = mk();
    const f3 = st3.fleets.find((f) => f.owner === 'JP' && f.dockedBaseId
      && (f.ships || []).some((sh) => !sh.sunk && Object.values(sh.airUnits || {}).some((c) => c > 0)));
    const b3 = st3.bases.find((b) => b.id === f3.dockedBaseId);
    b3.owner = 'JP'; b3.portLv = Math.max(2, b3.portLv || 0); b3.airbaseLv = 0; b3.airUnits = {};
    f3.cargoLoad = {}; f3.troopLoad = [];
    const ship3 = f3.ships.find((sh) => !sh.sunk && Object.values(sh.airUnits || {}).some((c) => c > 0));
    ship3.repairJob = null; ship3.refitJob = null;
    const airN = Object.values(ship3.airUnits).reduce((a, c) => a + c, 0);
    const s3 = econ.scrapShip(st3, f3.id, ship3.name, 'JP');
    check('監査: 収容上限0の基地へ艦載機が移らず備蓄へ回る',
      s3.ok && s3.airMoved === 0 && s3.airToPool === airN
      && Object.values(b3.airUnits).reduce((a, c) => a + c, 0) === 0, JSON.stringify(s3));
    // 白名单: 改竄paidCostの任意キーで拠点フィールドが書き換わらない＋owner補完＋予約クランプ
    const raw = JSON.parse(econ.exportStrategicSaveData(mk()));
    raw.buildQueue = [{ id: 'bx', baseId: 'tokyo', classKey: 'dd_x', shipName: '試験',
      daysLeft: 10, totalDays: 20, paidCost: { iron: 100, portLv: 90000 } }];
    raw.facilityQueue = [{ id: 'fx', kind: 'facility', baseId: 'tokyo', label: '試験',
      daysLeft: 10, totalDays: 20, cost: { iron: 100, portLv: 90000 } }];
    raw.factoryQueue = [{ id: 'cnx', kind: 'aircraft', itemKey: 'a2n_90', itemName: 'x', owner: 'JP',
      baseId: 'tokyo', lotSize: 12, daysLeft: 10, totalDays: 20,
      chinaReserveKey: 'k', chinaReserveCount: 9999,
      paidCost: { iron: 10 }, resourceSources: { tokyo: { iron: 9999 } } }];
    const loaded = econ.importStrategicSaveData(JSON.stringify(raw));
    const cnx = loaded.factoryQueue.find((q) => q.id === 'cnx');
    check('監査: 支払い記録の任意キーが除去されownerが補完される',
      !('portLv' in loaded.buildQueue.find((q) => q.id === 'bx').paidCost)
      && loaded.buildQueue.find((q) => q.id === 'bx').owner === 'JP'
      && loaded.facilityQueue.find((q) => q.id === 'fx').owner === 'JP'
      && cnx && cnx.chinaReserveCount <= 12
      && cnx.resourceSources.tokyo.iron <= 10,
      JSON.stringify({cnx, ids: loaded.factoryQueue.map((q) => q.id)}));
    const portBefore = loaded.bases.find((b) => b.id === 'tokyo').portLv;
    econ.cancelShipConstruction(loaded, 'bx', 'JP');
    check('監査: 建造取消でportLvが書き換わらない',
      loaded.bases.find((b) => b.id === 'tokyo').portLv === portBefore);
    // 損傷施設の解体逓減
    const st4 = mk(); const t4 = st4.bases.find((b) => b.id === 'tokyo');
    t4.industry = t4.industry || {}; t4.industry.steelWorks = 5;
    t4.industryDamage = t4.industryDamage || {}; t4.industryDamage.steelWorks = 0;
    const qSound = econ.facilityDemolitionQuote(st4, t4, 'steelWorks', 'JP');
    t4.industryDamage.steelWorks = 5;
    const qDmg = econ.facilityDemolitionQuote(st4, t4, 'steelWorks', 'JP');
    check('監査: 全損傷施設の解体屑鉄が逓減する',
      qDmg.scrapIronBack < qSound.scrapIronBack * 0.5,
      JSON.stringify({ qSound: qSound.scrapIronBack, qDmg: qDmg.scrapIronBack }));
    // 解散の合計厳密保存
    const st5 = mk();
    const fl5 = st5.fleets.find((f) => f.owner === 'JP' && f.dockedBaseId
      && (f.ships || []).filter((sh) => !sh.sunk).length === 2
      && !(st5.autoConvoys || []).some((ac) => ac.fleetId === f.id && (ac.active || ac.suspended)));
    if (fl5) {
      fl5.cargoLoad = {}; fl5.troopLoad = []; fl5.equipmentCargo = { aircraft: {}, weapons: {} };
      fl5.ships.forEach((sh) => { sh.repairJob = null; sh.refitJob = null; delete sh.pendingDetach; delete sh.pendingConvoyRouteId; });
      fl5.fuel = 1; fl5.maxFuel = 3; fl5.baseFuelPerHour = 1;
      const d5 = econ.disbandFleet(st5, fl5.id, 'JP');
      const singles5 = st5.fleets.filter((f) => (f.ships || []).length === 1
        && fl5.ships.some((sh) => sh.name === f.ships[0].name));
      check('監査: 艦隊解散で燃料・最大燃料・消費の合計が厳密に保存される',
        d5.ok && singles5.reduce((a, f) => a + f.fuel, 0) === 1
        && singles5.reduce((a, f) => a + f.maxFuel, 0) === 3
        && singles5.reduce((a, f) => a + f.baseFuelPerHour, 0) === 1,
        JSON.stringify(singles5.map((f) => [f.fuel, f.maxFuel, f.baseFuelPerHour])));
    }
    // 同盟部隊の解散・合併はactorSideで拒否
    const st6 = mk();
    const allyBase = st6.bases.find((b) => b.owner && b.owner !== 'JP'
      && (b.groundUnits || []).some((u) => u.owner === b.owner && !u.marching));
    if (allyBase) {
      const au = allyBase.groundUnits.find((u) => u.owner === allyBase.owner && !u.marching);
      check('監査: 同盟部隊は関数経由でも解散・合併できない',
        !hist.disbandGroundUnit(st6, allyBase.id, au.id, 'JP').ok
        && !hist.mergeGroundUnits(st6, allyBase.id, au.id, 'JP').ok);
    }
    // 返還ゼロ文面
    const st7 = mk();
    st7.factoryQueue.push({ id: 'z1', kind: 'aircraft', itemKey: 'a2n_90', itemName: '試験機',
      owner: 'JP', baseId: 'tokyo', lotSize: 6, unitLabel: '機', daysLeft: 10, totalDays: 20 });
    const cz = stock.cancelFactoryProduction(st7, 'z1', 'JP');
    check('監査: 支払い記録なし取消は返還なしと明示される',
      cz.ok && cz.summary.includes('返還なし'), cz.summary);
  }

  // UI経路: ボタンとバインドが存在する
  {
    const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    check('基本操作UI: 工事取消・行軍取消・艦隊解散ボタンとバインドがある',
      appSrc.includes('data-cancel-construction') && appSrc.includes('data-cancel-march')
      && appSrc.includes('btn-fleet-disband') && appSrc.includes('復旧優先を解除'));
    check('基本操作UI: 生産・建造・修理取消、施設解体、除籍ボタンとバインドがある',
      modalSrc.includes('data-cancel-factory') && modalSrc.includes('data-cancel-shipbuild')
      && modalSrc.includes('data-cancel-dockwork') && modalSrc.includes('data-demolish-fac')
      && modalSrc.includes('data-scrap-ship') && modalSrc.includes('data-cancel-construction')
      && modalSrc.includes('他国工事') && appSrc.includes('data-cancel-march-fallen')
      && appSrc.includes('disbandFleetQuote'));
  }
} catch (e) { check('基本操作回帰', false, e.stack); }


console.log('[同盟国要請] 第1段階回帰');
try {
  const hist = globalThis.SolomonHistorical;
  const econ = globalThis.SolomonStrategicEconomy;
  const trade = globalThis.SolomonStrategicTrade;
  const ai = globalThis.SolomonStrategicAI;
  const mk = () => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    return st;
  };

  // 満州国（傀儡）: 通常・強いとも通り、重複要請は拒否、貿易上限と補充が上乗せされる
  {
    const st = mk();
    const cap0 = trade.getTradeCap(st, 'MAN', 'coal');
    const supply0 = trade.getTradeSupplyPerTurn(st, 'MAN', 'coal');
    const outlook = hist.allyRequestOutlook(st, 'MAN', 'resource', 'normal');
    const r = hist.issueAllyRequest(st, 'MAN', 'resource', 'normal', []);
    check('要請: 満州国への資源供出（通常）が受諾され見込みが高い',
      outlook.ok && outlook.outlook === '通りやすい' && r.ok && r.result === 'accepted'
      && hist.allyRequestEffect(st, 'MAN', 'resource') === 1,
      JSON.stringify({ outlook, r }));
    check('要請: 資源供出で貿易上限と輸出余力補充が上乗せされる',
      trade.getTradeCap(st, 'MAN', 'coal') > cap0
      && trade.getTradeSupplyPerTurn(st, 'MAN', 'coal') >= supply0,
      JSON.stringify({ cap0, cap1: trade.getTradeCap(st, 'MAN', 'coal'), supply0 }));
    check('要請: 進行中の同じ要請は重ねて出せない',
      !hist.issueAllyRequest(st, 'MAN', 'resource', 'light', []).ok);
    const w = hist.withdrawAllyRequest(st, 'MAN', 'resource', []);
    check('要請: 取り下げでき、直後の再要請は間隔を空ける',
      w.ok && hist.allyRequestEffect(st, 'MAN', 'resource') === 0
      && !hist.issueAllyRequest(st, 'MAN', 'resource', 'light', []).ok);
  }

  // タイ: 同盟前は資源交渉のみ・強い要請は同盟後でも拒否・1944年以降は冷却
  {
    const st = mk();
    check('要請: タイ同盟前は建設・労働力要請を出せない',
      !hist.allyRequestEligibility(st, 'TH', 'construction').ok
      && !hist.allyRequestEligibility(st, 'TH', 'labor').ok
      && hist.allyRequestEligibility(st, 'TH', 'resource').ok);
    hist.setPair(st, 'JP', 'TH', { alignment: 'ally', access: true });
    const normal = hist.issueAllyRequest(st, 'TH', 'resource', 'normal', []);
    check('要請: タイ同盟後の資源供出（通常）が受諾される',
      normal.ok && normal.result === 'accepted', JSON.stringify(normal));
    const strong = hist.issueAllyRequest(st, 'TH', 'labor', 'strong', []);
    check('要請: タイへの強い労働力要請は拒否され関係が下がる',
      strong.ok && strong.result === 'rejected' && hist.relationValue(st, 'TH') < 5,
      JSON.stringify(strong));
    const st44 = mk();
    st44.eraYear = 1944; st44.eraMonth = 8;
    hist.setPair(st44, 'JP', 'TH', { alignment: 'ally', access: true });
    const cooled = hist.issueAllyRequest(st44, 'TH', 'resource', 'normal', []);
    check('要請: 1944年後半のタイは冷却して通常要請が条件付き止まりになる',
      cooled.ok && cooled.result === 'conditional', JSON.stringify(cooled));
  }

  // 仏印: 進駐前は不可、使用権後は軽い要請が通り強い要請は摩擦で拒否
  {
    const st = mk();
    check('要請: 仏印進駐前は要請を出せない',
      !hist.allyRequestEligibility(st, 'FR', 'resource').ok);
    hist.setPair(st, 'JP', 'FR', { alignment: 'vichy', access: true });
    st.bases.filter((b) => ['hanoi', 'haiphong'].includes(b.id)).forEach((b) => { b.accessOwner = 'JP'; });
    const light = hist.issueAllyRequest(st, 'FR', 'labor', 'light', []);
    const strong = hist.issueAllyRequest(st, 'FR', 'resource', 'strong', []);
    check('要請: 仏印は軽い労働力要請が通り、強い資源要請は拒否される',
      light.ok && light.result === 'accepted' && strong.ok && strong.result === 'rejected',
      JSON.stringify({ light, strong }));
  }

  // 期間失効・疲れ・負担（満州国の治安と産出への跳ね返り）
  {
    const st = mk();
    hist.issueAllyRequest(st, 'MAN', 'resource', 'strong', []);
    hist.issueAllyRequest(st, 'MAN', 'labor', 'strong', []);
    const manBase = st.bases.find((b) => b.owner === 'MAN' && (b.prodPerTurn?.coal || 0) > 0)
      || st.bases.find((b) => b.owner === 'MAN');
    const sec0 = manBase.security ?? 70;
    for (let i = 0; i < 25; i++) { st.currentTurn += 1; hist.processAllyRequests(st, []); }
    const summary = hist.allyRequestSummary(st, 'MAN');
    check('要請: 強い要請を続けると負担が積もり満州国の治安と産出係数が下がる',
      summary.burden > 20 && (manBase.security ?? 70) < sec0
      && (manBase.allyBurdenFactor || 1) < 1,
      JSON.stringify({ burden: summary.burden, sec0, sec1: manBase.security, f: manBase.allyBurdenFactor }));
    check('要請: 強い要請は60日で失効し間隔を空ける',
      hist.allyRequestSummary(st, 'MAN').active.length === 0
      && !hist.allyRequestEligibility(st, 'MAN', 'resource').ok);
    st.currentTurn += 11;
    check('要請: 失効から約30日空ければ再び出せる',
      hist.allyRequestEligibility(st, 'MAN', 'resource').ok);
  }

  // 労働力要請: 同盟国の工事が速くなる（編成ジョブは対象外）
  {
    const st = mk();
    hist.issueAllyRequest(st, 'MAN', 'labor', 'normal', []);
    const manBase = st.bases.find((b) => b.owner === 'MAN');
    st.facilityQueue.push({ id: 'ally_job1', kind: 'facility', baseId: manBase.id, owner: 'MAN',
      facilityKey: 'steelWorks', label: '製鉄所', daysLeft: 30, totalDays: 30 });
    // ターン進行のキュー処理と同じ速度係数で直接確かめる（advanceQueueItemsは非公開のため効果量で判定）
    check('要請: 労働力要請の効果量が工事速度へ渡る',
      hist.allyRequestEffect(st, 'MAN', 'labor') === 1);
    const econSrc = fs.readFileSync(path.join(root, 'game/strategic-economy.js'), 'utf8');
    check('要請: 工事キュー進行に労働力要請の速度係数が配線されている',
      econSrc.includes('allyLaborEffectForJob')
      && econSrc.includes('allyBurdenFactor'));
  }

  // 供与上限: 既定60/月、消費は上限内だけ、月替わりで回復
  {
    const st = mk();
    const s0 = hist.allyRequestSummary(st, 'TH');
    check('供与上限: 既定値は控えめな60/月',
      s0.aidCapMonthly === 60 && s0.aidRemaining === 60, JSON.stringify(s0));
    check('供与上限: 上限内の消費だけ記録される',
      hist.consumeAllyAid(st, 'TH', 30).ok && hist.consumeAllyAid(st, 'TH', 30).ok
      && !hist.consumeAllyAid(st, 'TH', 30).ok
      && hist.allyAidRemaining(st, 'TH') === 0);
    st.eraMonth += 1;
    check('供与上限: 月が替わると供与枠が回復する',
      hist.allyAidRemaining(st, 'TH') === 60);
    check('供与上限: 設定は30刻みで0〜300に収まる',
      hist.setAllyAidCap(st, 'TH', 45).aidCapMonthly === 60
      && hist.setAllyAidCap(st, 'TH', 9999).aidCapMonthly === 300
      && hist.setAllyAidCap(st, 'TH', -50).aidCapMonthly === 0);
  }

  // 無断消費の解消: 上限0では日本の工作機械が減らず、供与が止まる
  {
    const st = mk();
    st.eraYear = 1942; st.eraMonth = 2;
    hist.setPair(st, 'JP', 'TH', { alignment: 'ally', access: true });
    hist.setPair(st, 'TH', 'US', { alignment: 'hostile', war: true });
    hist.setPair(st, 'JP', 'US', { alignment: 'hostile', war: true });
    st.bases.filter((b) => b.owner === 'JP').forEach((b) => { b.machineTools = Math.max(b.machineTools || 0, 200); });
    const jpTools = () => st.bases.filter((b) => b.owner === 'JP')
      .reduce((a, b) => a + (b.machineTools || 0), 0);
    hist.setAllyAidCap(st, 'TH', 0);
    if (!st.importReplenishment) st.importReplenishment = {};
    st.importReplenishment.TH = { credit: 1.5, totalAircraft: 0, totalEquipment: 0, lastSupplier: null };
    const before = jpTools();
    const blocked = ai.runImportedReplenishment(st, 'TH');
    check('供与上限: 上限0では日本の工作機械が無断消費されず供与が止まる',
      jpTools() === before && (blocked?.delivered || 0) === 0 && blocked?.reason === 'aidCap',
      JSON.stringify(blocked));
    hist.setAllyAidCap(st, 'TH', 60);
    let delivered = 0;
    for (let i = 0; i < 10 && delivered === 0; i++) {
      st.importReplenishment.TH.credit = 1.5;
      delivered = ai.runImportedReplenishment(st, 'TH')?.delivered || 0;
    }
    check('供与上限: 上限内では供与が届き工作機械30が上限勘定で消費される',
      delivered > 0 && jpTools() === before - 30
      && hist.allyRequestSummary(st, 'TH').aidUsed === 30,
      JSON.stringify({ delivered, before, after: jpTools() }));
  }

  // 旧セーブ互換: 要請フィールドなしで既定値補完、改竄値はクランプ、往復で保持
  {
    const st = mk();
    hist.issueAllyRequest(st, 'MAN', 'construction', 'normal', []);
    hist.setAllyAidCap(st, 'TH', 90);
    const saved = JSON.parse(econ.exportStrategicSaveData(st));
    check('要請セーブ: 形式v3のまま要請状態が保存される',
      saved.saveFormatVersion === 3
      && saved.historical.diplomacyPairs['JP-MAN'].allyRequest.active.length === 1);
    const back = econ.importStrategicSaveData(JSON.stringify(saved));
    check('要請セーブ: 読込後も進行中要請と供与上限が保持される',
      hist.allyRequestSummary(back, 'MAN').active.length === 1
      && hist.allyRequestSummary(back, 'TH').aidCapMonthly === 90);
    const old = JSON.parse(econ.exportStrategicSaveData(mk()));
    Object.values(old.historical.diplomacyPairs).forEach((p) => { delete p.allyRequest; });
    const backOld = econ.importStrategicSaveData(JSON.stringify(old));
    check('要請セーブ: 旧セーブは要請なし・供与上限既定で補完される',
      hist.allyRequestSummary(backOld, 'MAN').active.length === 0
      && hist.allyRequestSummary(backOld, 'TH').aidCapMonthly === 60);
    const tampered = JSON.parse(econ.exportStrategicSaveData(mk()));
    tampered.historical.diplomacyPairs['JP-MAN'].allyRequest = {
      fatigue: 9999, burden: -50, aidCapMonthly: 99999, aidUsed: 99999,
      active: [{ category: 'resource', strength: 'strong', acceptedLevel: 99, remainingDays: 9999, totalDays: 9999 },
        { category: 'resource', strength: 'light', acceptedLevel: 1, remainingDays: 10 },
        { category: 'bogus', strength: 'light', remainingDays: 10 }],
      cooldownUntilTurn: { resource: 'x', bogus: 5 }
    };
    const backT = econ.importStrategicSaveData(JSON.stringify(tampered));
    const sumT = hist.allyRequestSummary(backT, 'MAN');
    check('要請セーブ: 改竄値はクランプされ不正な要請は除去される',
      sumT.aidCapMonthly === 300 && sumT.active.length === 1
      && sumT.active[0].remainingDays <= 90 && sumT.active[0].acceptedLevel === 1,
      JSON.stringify(sumT));
  }


  // 2026-12-19監査修正の回帰
  {
    // 1. 仏印はヴィシー単独（使用権なし）では要請できない
    const st = mk(); st.eraYear = 1940; st.eraMonth = 7;
    hist.setPair(st, 'JP', 'FR', { alignment: 'vichy', access: false });
    check('監査1: 1940年7月ヴィシー単独・使用権なしの仏印へは全要請不可',
      ['resource', 'construction', 'labor'].every((c) => !hist.allyRequestEligibility(st, 'FR', c).ok));
    // 5. タイ強い単独は拒否、1944年後半＋共通の敵＋関係低下で通常は条件付き
    const stTh = mk(); hist.setPair(stTh, 'JP', 'TH', { alignment: 'ally', access: true });
    const strongAlone = hist.issueAllyRequest(stTh, 'TH', 'resource', 'strong', []);
    check('監査5: タイ同盟後・単独の強い要請は拒否される',
      strongAlone.result === 'rejected', JSON.stringify(strongAlone));
    const st44 = mk(); st44.eraYear = 1944; st44.eraMonth = 8;
    hist.setPair(st44, 'JP', 'TH', { alignment: 'ally', access: true, relation: -15 });
    hist.setPair(st44, 'JP', 'UK', { alignment: 'hostile', war: true });
    hist.setPair(st44, 'TH', 'UK', { alignment: 'hostile', war: true });
    const cooled44 = hist.issueAllyRequest(st44, 'TH', 'resource', 'normal', []);
    check('監査5: 1944年後半・関係-15・共通の敵ありの通常要請は条件付き止まり',
      cooled44.result === 'conditional', JSON.stringify(cooled44));
    // 13/17. 見込み表示と分類差
    const stM = mk();
    check('監査13/17: 見込みは結果区分寄りで、労働力は資源より通りにくい',
      hist.allyRequestOutlook(stM, 'MAN', 'resource', 'normal').outlook === '通りやすい'
      && hist.allyRequestOutlook(stM, 'MAN', 'labor', 'normal').score
        === hist.allyRequestOutlook(stM, 'MAN', 'resource', 'normal').score - 3);
    // 14. 拒否理由は負の理由
    const stR = mk(); hist.setPair(stR, 'JP', 'TH', { alignment: 'ally', access: true });
    hist.setPair(stR, 'JP', 'UK', { alignment: 'hostile', war: true });
    hist.setPair(stR, 'TH', 'UK', { alignment: 'hostile', war: true });
    hist.ensureAllyRequest(stR, 'TH').fatigue = 30;
    const rej = hist.issueAllyRequest(stR, 'TH', 'labor', 'strong', []);
    check('監査14: 拒否理由に前向きな理由が出ない',
      rej.result === 'rejected' && !/前向き|協力の理由があります/.test(rej.reason), JSON.stringify(rej));
  }
  {
    // 2. 同盟解消・使用権喪失・交戦で進行中要請が失効し反発も止まる
    const st = mk(); hist.setPair(st, 'JP', 'TH', { alignment: 'ally', access: true });
    hist.issueAllyRequest(st, 'TH', 'construction', 'normal', []);
    hist.ensureAllyRequest(st, 'TH').burden = 80;
    hist.setPair(st, 'JP', 'TH', { alignment: 'neutral', access: false });
    const logs = []; hist.processAllyRequests(st, logs);
    check('監査2: 同盟解消で進行中要請が失効しログと負担係数リセットがある',
      hist.allyRequestEffect(st, 'TH', 'construction') === 0
      && hist.allyRequestSummary(st, 'TH').active.length === 0
      && logs.some((x) => x.includes('失効'))
      && st.bases.filter((b) => b.owner === 'TH').every((b) => b.allyBurdenFactor === 1),
      JSON.stringify(logs));
    const stFr = mk(); hist.setPair(stFr, 'JP', 'FR', { alignment: 'vichy', access: true });
    stFr.bases.filter((b) => ['hanoi', 'haiphong'].includes(b.id)).forEach((b) => { b.accessOwner = 'JP'; });
    hist.issueAllyRequest(stFr, 'FR', 'labor', 'light', []);
    hist.setPair(stFr, 'JP', 'FR', { alignment: 'hostile', access: false, war: true });
    check('監査2: 交戦・使用権喪失後は効果がゼロになる',
      hist.allyRequestEffect(stFr, 'FR', 'labor') === 0);
    // 読込時に提示不可要請が除去される
    const saved = JSON.parse(econ.exportStrategicSaveData(mk()));
    saved.historical.diplomacyPairs['FR-JP'].allyRequest = {
      active: [{ category: 'resource', strength: 'light', acceptedLevel: 1, remainingDays: 30, totalDays: 90 }] };
    const back = econ.importStrategicSaveData(JSON.stringify(saved));
    check('監査2: 改竄セーブの提示不可要請は読込時に除去される',
      hist.allyRequestSummary(back, 'FR').active.length === 0);
  }
  {
    // 3/8/18. 負担係数の再導出・下限0.82・輸出余力と稼働率への反映
    const st = mk();
    const manBase = st.bases.find((b) => b.owner === 'MAN' && (b.prodPerTurn?.coal || 0) > 0);
    const est0 = trade.partnerOutputEstimate(st, 'MAN', 'coal');
    hist.ensureAllyRequest(st, 'MAN').burden = 100;
    manBase.allyBurdenFactor = 0; // 改竄
    hist.refreshAllyBurdenFactors(st);
    check('監査3/8: 負担係数は下限0.82で再導出され輸出余力推定にも効く',
      manBase.allyBurdenFactor === 0.82
      && trade.partnerOutputEstimate(st, 'MAN', 'coal') < est0,
      JSON.stringify({ f: manBase.allyBurdenFactor, est0 }));
    manBase.owner = 'JP'; hist.refreshAllyBurdenFactors(st);
    check('監査3: 所有者変更後は負担係数が1へ戻る', manBase.allyBurdenFactor === 1);
    const econSrc = fs.readFileSync(path.join(root, 'game/strategic-economy.js'), 'utf8');
    check('監査18: 施設稼働率ratioに負担係数が含まれる',
      (econSrc.match(/ratio:.*occupationMul/g) || []).length >= 3
      && econSrc.includes('Math.min(occupationMul, allyBurdenMul)'));
  }
  {
    // 4/22. 実供与でだけ見返りが効き、冷却で関係が逆に上がらない
    const st = mk(); hist.setPair(st, 'JP', 'TH', { alignment: 'ally', access: true });
    hist.setAllyAidCap(st, 'TH', 300);
    const capOnly = hist.allyRequestOutlook(st, 'TH', 'resource', 'normal').score;
    hist.consumeAllyAid(st, 'TH', 60);
    const withAid = hist.allyRequestOutlook(st, 'TH', 'resource', 'normal').score;
    check('監査4: 供与上限の設定だけでは受諾ボーナスが効かず実供与で効く',
      withAid === capOnly + 6, JSON.stringify({ capOnly, withAid }));
    const st2 = mk(); hist.setPair(st2, 'JP', 'TH', { alignment: 'ally', access: true });
    const rec2 = hist.ensureAllyRequest(st2, 'TH');
    rec2.burden = 40; rec2.aidUsed = 60; // reliefが冷却を上回る条件
    const rel0 = hist.relationValue(st2, 'TH');
    hist.processAllyRequests(st2, []);
    check('監査4: 負担冷却で関係値が逆に上昇しない',
      hist.relationValue(st2, 'TH') <= rel0, JSON.stringify({ rel0, rel1: hist.relationValue(st2, 'TH') }));
    rec2.aidCapNotifiedMonth = st2.eraYear * 12 + st2.eraMonth;
    hist.setAllyAidCap(st2, 'TH', 120);
    check('監査22: 上限を引き上げると到達通知フラグが消える', rec2.aidCapNotifiedMonth === 0);
    // 前月実供与の保持
    const st3 = mk(); hist.consumeAllyAid(st3, 'TH', 60);
    st3.eraMonth += 1;
    check('監査4: 前月の実供与量が保持される',
      hist.allyRequestSummary(st3, 'TH').aidUsedPrevMonth === 60
      && hist.allyRequestSummary(st3, 'TH').aidUsed === 0);
  }
  {
    // 6/19. 負担回復・治安回復・満州国occupationResistanceの上書き防止
    const st = mk();
    hist.ensureAllyRequest(st, 'MAN').burden = 50;
    const manBase = st.bases.find((b) => b.owner === 'MAN');
    manBase.occupationResistance = 33;
    for (let i = 0; i < 10; i++) hist.processAllyRequests(st, []);
    check('監査6: 要請なし時の負担回復が速い（0.6/ターン）',
      Math.abs(hist.allyRequestSummary(st, 'MAN').burden - 44) < 0.01,
      JSON.stringify(hist.allyRequestSummary(st, 'MAN').burden));
    const st2 = mk();
    const man2 = st2.bases.find((b) => b.owner === 'MAN');
    man2.occupationResistance = 33;
    hist.processAllyRequests(st2, []);
    check('監査19: 要請なしの満州国でoccupationResistanceが上書きされない',
      man2.occupationResistance === 33);
    const stFr = mk(); hist.setPair(stFr, 'JP', 'FR', { alignment: 'vichy', access: true });
    const hanoi = stFr.bases.find((b) => b.id === 'hanoi');
    hanoi.accessOwner = 'JP'; hanoi.security = 50;
    for (let i = 0; i < 20; i++) hist.processAllyRequests(stFr, []);
    check('監査6: 仏印の治安が基準へ緩やかに戻る', hanoi.security > 50, String(hanoi.security));
  }
  {
    // 9. 仏印は使用権拠点だけが対象（南部進駐後もラオスは対象外）
    const st = mk(); hist.setPair(st, 'JP', 'FR', { alignment: 'vichy', access: true });
    st.bases.filter((b) => ['hanoi', 'haiphong'].includes(b.id)).forEach((b) => { b.accessOwner = 'JP'; });
    hist.ensureAllyRequest(st, 'FR').burden = 100;
    const saigon = st.bases.find((b) => b.id === 'saigon');
    const hanoi = st.bases.find((b) => b.id === 'hanoi');
    saigon.security = 60; hanoi.security = 60;
    hist.issueAllyRequest(st, 'FR', 'labor', 'light', []);
    hist.processAllyRequests(st, []);
    check('監査9: 北部進駐のみでは産出係数・治安が北部拠点だけに及ぶ',
      hanoi.allyBurdenFactor < 1 && saigon.allyBurdenFactor === 1 && saigon.security === 60,
      JSON.stringify({ h: hanoi.allyBurdenFactor, s: saigon.allyBurdenFactor, sec: saigon.security }));
    st.historical.flags.southernIndochina = true;
    saigon.accessOwner = 'JP'; // 南部進駐で使用権を得た拠点
    const vientiane = st.bases.find((b) => b.id === 'vientiane');
    hist.refreshAllyBurdenFactors(st);
    check('監査9: 南部進駐後は使用権拠点が対象になり、使用権のないラオスは対象外',
      saigon.allyBurdenFactor < 1 && vientiane.allyBurdenFactor === 1);
    // 10. 泰緬鉄道と分類名
    const stTh = mk(); hist.setPair(stTh, 'JP', 'TH', { alignment: 'ally', access: true });
    hist.issueAllyRequest(stTh, 'TH', 'labor', 'normal', []);
    const job = { kind: 'railwayConstruction', owner: 'JP', baseId: 'kanchanaburi', railwayId: 'kanchanaburi|moulmein' };
    check('監査10: 泰緬鉄道工事にタイ労働力効果が接続し分類名が相手国別',
      hist.allyLaborEffectForJob(stTh, job) > 0
      && hist.allyCategoryLabel('TH', 'labor').includes('警備')
      && !hist.allyCategoryLabel('MAN', 'labor').includes('警備')
      && !hist.allyCategoryLabel('FR', 'labor').includes('警備'));
    // 11. 資源供出は説明文の品目だけ
    const stM = mk();
    const ironCap0 = trade.getTradeCap(stM, 'MAN', 'iron');
    const coalCap0 = trade.getTradeCap(stM, 'MAN', 'coal');
    hist.issueAllyRequest(stM, 'MAN', 'resource', 'normal', []);
    check('監査11: 資源供出は対象品目（石炭）に効き対象外（鉄鋼）に効かない',
      trade.getTradeCap(stM, 'MAN', 'coal') > coalCap0
      && trade.getTradeCap(stM, 'MAN', 'iron') === ironCap0);
  }
  {
    // 12/15. 建設傾きの比例・タイ治安の強さ別・条件付き取り下げ無罰則
    const aiSrc = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
    check('監査12: 建設優先の選定の傾きが効果量に比例する',
      aiSrc.includes('allyConstructionMag * (allyPreferred.length - rank(e.fk))'));
    const st = mk(); st.eraYear = 1944; st.eraMonth = 8;
    hist.setPair(st, 'JP', 'TH', { alignment: 'ally', access: true, relation: -15 });
    const cond = hist.issueAllyRequest(st, 'TH', 'resource', 'normal', []);
    const rel0 = hist.relationValue(st, 'TH');
    const w = hist.withdrawAllyRequest(st, 'TH', 'resource', []);
    check('監査15: 条件付き受諾の即時取り下げに罰則がない',
      cond.result === 'conditional' && w.ok
      && hist.relationValue(st, 'TH') === rel0
      && hist.allyRequestEligibility(st, 'TH', 'resource').ok,
      JSON.stringify({ cond, rel0 }));
    const stTh = mk(); hist.setPair(stTh, 'JP', 'TH', { alignment: 'ally', access: true });
    hist.consumeAllyAid(stTh, 'TH', 60);
    const strongCond = hist.issueAllyRequest(stTh, 'TH', 'labor', 'strong', []);
    const bangkok = stTh.bases.find((b) => b.id === 'bangkok');
    bangkok.security = 70;
    hist.processAllyRequests(stTh, []);
    check('監査12: 強い労働力要請（条件付き含む）でタイ治安が下がる',
      strongCond.result === 'conditional' && bangkok.security < 70,
      JSON.stringify({ strongCond, sec: bangkok.security }));
  }
  {
    // 7/16/20/23. UI・wiki文面
    const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    const wikiEntry = globalThis.SolomonWiki.ENTRIES.find((e) => e.id === 'ally-requests');
    const wikiText = (wikiEntry?.body || []).join('\n');
    check('監査7/16/20: 支援上限UIはタイ・満州国で別々に・結果通知・強さ選択初期化がある',
      modalSrc.includes("['TH', 'MAN'].includes(fp.code)")
      && modalSrc.includes('タイとは別のこの上限')
      && modalSrc.includes('満州国とは別のこの上限')
      && modalSrc.includes('【要請結果】')
      && modalSrc.includes('allyReqStateRef'));
    check('監査23: wikiが実態（同盟前は資源交渉のみ・負担残留・支援上限はタイと満州国で別々等）に合う',
      wikiText.includes('同盟前は資源の交渉のみ')
      && wikiText.includes('出す前に')
      && wikiText.includes('負担は期間終了後も')
      && wikiText.includes('支援の上限はタイと満州国で別々の設定です')
      && wikiText.includes('条件付き止まり'));
  }
  {
    // 21. 改竄クランプ強化と対象外国にレコードを作らない
    const st = mk();
    trade.getTradeCap(st, 'US', 'ironOre');
    check('監査21: 対象外の国にallyRequestレコードが生成されず効果もゼロ',
      hist.allyRequestEffect(st, 'US', 'resource') === 0
      && !st.historical.diplomacyPairs['JP-US'].allyRequest);
    const saved = JSON.parse(econ.exportStrategicSaveData(mk()));
    saved.historical.diplomacyPairs['JP-MAN'].allyRequest = {
      aidUsed: 45.7,
      active: [
        { category: 'constructor', strength: 'light', remainingDays: 10, totalDays: 90 },
        { category: 'resource', strength: 'constructor', remainingDays: 10, totalDays: 90 },
        { category: 'resource', strength: 'light', acceptedLevel: 0.7, remainingDays: 10, totalDays: 999, startedTurn: -5 },
        { category: 'resource', strength: 'strong', acceptedLevel: 1, remainingDays: 50, totalDays: 999, startedTurn: 3 }],
      cooldownUntilTurn: { constructor: 5, labor: 99999999 } };
    const back = econ.importStrategicSaveData(JSON.stringify(saved));
    const rec = back.historical.diplomacyPairs['JP-MAN'].allyRequest;
    check('監査21: prototypeキー除去・重複は有効な方・期間/係数/間隔クランプ',
      rec.active.length === 1 && rec.active[0].strength === 'strong'
      && rec.active[0].totalDays === 60 && rec.active[0].remainingDays === 50
      && rec.aidUsed === 46 && !Object.hasOwn(rec.cooldownUntilTurn, 'constructor')
      && rec.cooldownUntilTurn.labor <= 100000,
      JSON.stringify(rec));
  }

  // 第2段階: 軍事方向性・船舶護衛・基地協力
  {
    // 満州国: 軍事方向性（対ソ防衛）が通り、内容が保存・表示される
    const st = mk();
    const r = hist.issueAllyRequest(st, 'MAN', 'military', 'normal', [], 'soviet_defense');
    const summary = hist.allyRequestSummary(st, 'MAN');
    check('要請2: 満州国への軍事方向性（対ソ防衛・通常）が受諾され内容が残る',
      r.ok && r.result === 'accepted'
      && hist.allyRequestOption(st, 'MAN', 'military') === 'soviet_defense'
      && summary.active[0].optionLabel.includes('対ソ国境'),
      JSON.stringify({ r, summary }));
    // 対ソ圧力はソ連と交戦していないと出せない
    const st2 = mk();
    check('要請2: ソ連と非交戦では対ソ圧力を出せない',
      !hist.allyRequestEligibility(st2, 'MAN', 'military', 'soviet_pressure').ok
      && hist.allyRequestEligibility(st2, 'MAN', 'military', 'soviet_defense').ok);
    // 不正な内容は弾かれる
    check('要請2: 候補にない内容は出せない',
      !hist.allyRequestEligibility(st2, 'MAN', 'military', 'burma_offensive').ok);
  }
  {
    // タイ: 同盟前は軍事・船舶・基地も出せず、ビルマ進出は英国と交戦後
    const st = mk();
    check('要請2: タイ同盟前は軍事・船舶・基地要請を出せない',
      !hist.allyRequestEligibility(st, 'TH', 'military', 'homeland_defense').ok
      && !hist.allyRequestEligibility(st, 'TH', 'shipping', 'escort').ok
      && !hist.allyRequestEligibility(st, 'TH', 'base', 'airfield').ok);
    hist.setPair(st, 'JP', 'TH', { alignment: 'ally', access: true });
    check('要請2: 英国と非交戦ではビルマ進出を求められない',
      !hist.allyRequestEligibility(st, 'TH', 'military', 'burma_offensive').ok
      && hist.allyRequestEligibility(st, 'TH', 'military', 'preserve').ok);
    hist.setPair(st, 'TH', 'UK', { alignment: 'hostile', war: true });
    hist.setPair(st, 'JP', 'UK', { alignment: 'hostile', war: true });
    const light = hist.issueAllyRequest(st, 'TH', 'military', 'light', [], 'burma_offensive');
    check('要請2: 英国と交戦後のビルマ進出（軽い）が受諾される',
      light.ok && light.result === 'accepted'
      && hist.allyRequestOption(st, 'TH', 'military') === 'burma_offensive',
      JSON.stringify(light));
  }
  {
    // 仏印: 軍事・船舶は使用権があっても出せず、基地協力は出せる
    const st = mk();
    hist.setPair(st, 'JP', 'FR', { alignment: 'vichy', access: true });
    st.bases.filter((b) => ['hanoi', 'haiphong'].includes(b.id)).forEach((b) => { b.accessOwner = 'JP'; });
    check('要請2: 仏印へ軍事・船舶要請は出せず基地協力は出せる',
      !hist.allyRequestEligibility(st, 'FR', 'military', 'homeland_defense').ok
      && !hist.allyRequestEligibility(st, 'FR', 'shipping', 'transport').ok
      && hist.allyRequestEligibility(st, 'FR', 'base', 'airfield').ok);
    const r = hist.issueAllyRequest(st, 'FR', 'base', 'light', [], 'airfield');
    check('要請2: 仏印への基地協力（軽い・飛行場）が受諾される',
      r.ok && r.result === 'accepted' && hist.allyRequestOption(st, 'FR', 'base') === 'airfield',
      JSON.stringify(r));
  }
  {
    // 攻勢要請を受けた同盟国の陸路進出（戦力・補給が足りる場合のみ）
    const setup = (withRequest) => {
      const st = mk(); st.eraYear = 1942; st.eraMonth = 2;
      hist.setPair(st, 'JP', 'TH', { alignment: 'ally', access: true });
      hist.setPair(st, 'TH', 'UK', { alignment: 'hostile', war: true });
      hist.setPair(st, 'JP', 'UK', { alignment: 'hostile', war: true });
      const chiangMai = st.bases.find((b) => b.id === 'chiang_mai');
      const lashio = st.bases.find((b) => b.id === 'lashio');
      chiangMai.groundUnits = [{ id: 'th_test_army', owner: 'TH', name: 'タイ軍テスト部隊',
        manpower: 20000, orgPct: 90, equipment: {} }];
      chiangMai.food = 5000; chiangMai.ammo = 5000;
      lashio.groundUnits = (lashio.groundUnits || []).filter((u) => u.owner !== 'UK');
      lashio.groundUnits.push({ id: 'uk_test_garrison', owner: 'UK', name: '英軍テスト守備隊',
        manpower: 500, orgPct: 90, equipment: {} });
      if (withRequest) hist.issueAllyRequest(st, 'TH', 'military', 'light', [], 'burma_offensive');
      return { st, chiangMai };
    };
    const noReq = setup(false);
    check('要請2: 攻勢要請がなければ同盟国は陸路進出しない',
      ai.runAiAllyLandOffensive(noReq.st, 'TH', 1942, 2, []) === 0);
    const withReq = setup(true);
    const logs = [];
    const launched = ai.runAiAllyLandOffensive(withReq.st, 'TH', 1942, 2, logs);
    const marching = withReq.chiangMai.groundUnits.some((u) => u.marching?.toBaseId === 'lashio');
    check('要請2: ビルマ進出要請でタイ軍がラシオへ進撃し守備も残る',
      launched === 1 && marching
      && withReq.chiangMai.groundUnits.filter((u) => !u.marching)
        .reduce((a, u) => a + (u.manpower || 0), 0) >= 800
      && logs.some((x) => x.includes('同盟国作戦')),
      JSON.stringify({ launched, marching, logs }));
    // 補給が薄ければ進撃しない（自滅防止）
    const thin = setup(true);
    thin.chiangMai.food = 0; thin.chiangMai.ammo = 0;
    check('要請2: 補給が薄い拠点からは進撃しない',
      ai.runAiAllyLandOffensive(thin.st, 'TH', 1942, 2, []) === 0);
  }
  {
    // AI接続の配線（防衛・温存の出撃抑制、護衛随伴、輸送融通、基地拡張）
    const aiSrc = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
    check('要請2: AI接続（進出抑制・方面優先・護衛随伴・輸送融通・基地拡張）が配線されている',
      aiSrc.includes("allyReq(strategicState, side, 'military')")
      && aiSrc.includes('theaterBonus')
      && aiSrc.includes("allyShipOps.option === 'escort'")
      && aiSrc.includes('playerPorts')
      && aiSrc.includes("allyReq(strategicState, side, 'base')")
      && aiSrc.includes('startBaseExpansion'));
  }
  {
    // セーブ往復で内容が保持され、改竄した内容・仏印軍事要請は除去される
    const st = mk();
    hist.issueAllyRequest(st, 'MAN', 'military', 'normal', [], 'security');
    const back = econ.importStrategicSaveData(econ.exportStrategicSaveData(st));
    check('要請2: セーブ往復で要請の内容が保持される',
      hist.allyRequestOption(back, 'MAN', 'military') === 'security');
    const saved = JSON.parse(econ.exportStrategicSaveData(mk()));
    saved.historical.diplomacyPairs['JP-MAN'].allyRequest = { active: [
      { category: 'military', strength: 'normal', acceptedLevel: 1, remainingDays: 80, totalDays: 90, option: 'bogus_option' }] };
    saved.historical.diplomacyPairs['FR-JP'] = { relation: 0, alignment: 'vichy', war: false, access: true,
      allyRequest: { active: [
        { category: 'military', strength: 'light', acceptedLevel: 1, remainingDays: 80, totalDays: 90, option: 'preserve' }] } };
    const back2 = econ.importStrategicSaveData(JSON.stringify(saved));
    check('要請2監査: 内容が不正な軍事要請と仏印の軍事要請は読込時に要請ごと除去される',
      hist.allyRequestEffect(back2, 'MAN', 'military') === 0
      && hist.allyRequestOption(back2, 'MAN', 'military') === null
      && hist.allyRequestEffect(back2, 'FR', 'military') === 0
      && hist.allyRequestSummary(back2, 'FR').active.length === 0,
      JSON.stringify(back2.historical.diplomacyPairs['FR-JP'].allyRequest));
  }

  // 第2段階監査回帰
  {
    // 攻勢内容の交戦条件は継続中も再検証され、和平で失効する
    const st = mk(); st.eraYear = 1942; st.eraMonth = 2;
    hist.setPair(st, 'JP', 'TH', { alignment: 'ally', access: true });
    hist.setPair(st, 'TH', 'UK', { alignment: 'hostile', war: true });
    hist.setPair(st, 'JP', 'UK', { alignment: 'hostile', war: true });
    hist.issueAllyRequest(st, 'TH', 'military', 'light', [], 'burma_offensive');
    const before = hist.allyRequestEffect(st, 'TH', 'military');
    hist.setPair(st, 'TH', 'UK', { alignment: 'neutral', war: false });
    const logs = []; hist.processAllyRequests(st, logs);
    check('要請2監査: 和平後はシャン州進出要請が失効する',
      before > 0 && hist.allyRequestEffect(st, 'TH', 'military') === 0
      && hist.allyRequestSummary(st, 'TH').active.length === 0, JSON.stringify(logs));
    // 日本のみ対ソ交戦では対ソ圧力を出せない
    const st2 = mk();
    hist.setPair(st2, 'JP', 'SU', { alignment: 'hostile', war: true });
    check('要請2監査: 日本のみ対ソ交戦では対ソ圧力を出せない',
      !hist.allyRequestEligibility(st2, 'MAN', 'military', 'soviet_pressure').ok);
    hist.setPair(st2, 'MAN', 'SU', { alignment: 'hostile', war: true });
    check('要請2監査: 満州国がソ連と交戦中なら対ソ圧力を出せる',
      hist.allyRequestEligibility(st2, 'MAN', 'military', 'soviet_pressure').ok);
    // 内容なし・他国用内容は提示不可
    check('要請2監査: 内容なし・他国用内容の軍事要請は出せない',
      !hist.allyRequestEligibility(mk(), 'MAN', 'military', null).ok
      && !hist.allyRequestEligibility(mk(), 'MAN', 'resource', 'burma_offensive').ok);
    // タイ同盟解消後は資源も出せない
    const st3 = mk();
    hist.setPair(st3, 'JP', 'TH', { alignment: 'ally', access: true });
    hist.ensureAllyRequest(st3, 'TH');
    hist.setPair(st3, 'JP', 'TH', { alignment: 'neutral', access: false });
    check('要請2監査: タイ同盟解消後は資源要請も出せない',
      !hist.allyRequestEligibility(st3, 'TH', 'resource').ok);
    // 仏印は使用権拠点がなければ基地要請を出せない
    const st4 = mk(); hist.setPair(st4, 'JP', 'FR', { alignment: 'vichy', access: true });
    check('要請2監査: 使用権拠点のない仏印へ基地要請を出せない',
      !hist.allyRequestEligibility(st4, 'FR', 'base', 'airfield').ok);
  }
  {
    // 着火後取り下げの負担踏み倒し防止: 受諾時に負担が先積みされ、
    // 条件付きでも数日後の取り下げには間隔が空く
    const st = mk();
    const r = hist.issueAllyRequest(st, 'MAN', 'base', 'normal', [], 'airfield');
    const burden0 = hist.allyRequestSummary(st, 'MAN').burden;
    check('要請2監査: 受諾時に負担が先積みされる', r.ok && burden0 > 0, JSON.stringify({ r, burden0 }));
    const st2 = mk(); st2.eraYear = 1942; st2.eraMonth = 2;
    hist.setPair(st2, 'JP', 'TH', { alignment: 'ally', access: true });
    hist.setPair(st2, 'TH', 'UK', { alignment: 'hostile', war: true });
    hist.setPair(st2, 'JP', 'UK', { alignment: 'hostile', war: true });
    const cond = hist.issueAllyRequest(st2, 'TH', 'military', 'normal', [], 'burma_offensive');
    st2.currentTurn += 1; hist.processAllyRequests(st2, []);
    hist.withdrawAllyRequest(st2, 'TH', 'military', []);
    check('要請2監査: 条件付きでも数日後の取り下げには間隔が空く',
      cond.result === 'conditional'
      && !hist.allyRequestEligibility(st2, 'TH', 'military', 'burma_offensive').ok,
      JSON.stringify(cond));
    // 治安維持の上乗せは他分類を重ねても増えない
    const mkSec = (extra) => {
      const s2 = mk();
      hist.issueAllyRequest(s2, 'MAN', 'military', 'light', [], 'security');
      if (extra) { hist.issueAllyRequest(s2, 'MAN', 'resource', 'strong', []);
        hist.issueAllyRequest(s2, 'MAN', 'labor', 'strong', []); }
      const b = s2.bases.find((x) => x.owner === 'MAN'); b.security = 50;
      hist.processAllyRequests(s2, []);
      return b.security;
    };
    check('要請2監査: 治安維持中に他分類を重ねると治安はむしろ下がる',
      mkSec(true) < mkSec(false), JSON.stringify({ a: mkSec(false), b: mkSec(true) }));
  }
  {
    // 船舶要請の抽象接続（輸送船融通で輸送効率、護衛で損失抑制の入口）
    const st = mk();
    st.historical.shipping.MAN.cargo = Math.round(st.historical.shipping.MAN.cargo * 0.5);
    const mul0 = hist.shippingMultiplier(st, 'MAN', 'coal');
    hist.issueAllyRequest(st, 'MAN', 'shipping', 'normal', [], 'transport');
    const mul1 = hist.shippingMultiplier(st, 'MAN', 'coal');
    const jpMul = hist.shippingMultiplier(st, 'JP', 'coal');
    check('要請2監査: 輸送船融通が抽象船腹の輸送効率へ接続する',
      mul1 > mul0 && jpMul > 0, JSON.stringify({ mul0, mul1, jpMul }));
  }

  // 第3段階: 独伊の技術・貿易・情報要請と仏印摩擦イベント
  {
    const mkAxis = (y, m, warUK = false) => {
      const st = mk(); st.eraYear = y; st.eraMonth = m;
      hist.setPair(st, 'JP', 'DE', { alignment: 'ally' });
      hist.setPair(st, 'JP', 'IT', { alignment: 'ally' });
      if (warUK) {
        hist.setPair(st, 'JP', 'UK', { alignment: 'hostile', war: true });
        hist.setPair(st, 'DE', 'UK', { alignment: 'hostile', war: true });
        hist.setPair(st, 'IT', 'UK', { alignment: 'hostile', war: true });
      }
      return st;
    };
    // 三国同盟前は出せず、軍事・資源は同盟後も出せない
    check('要請3: 三国同盟前の独伊へは要請を出せない',
      !hist.allyRequestEligibility(mk(), 'DE', 'technology').ok
      && !hist.allyRequestEligibility(mk(), 'IT', 'trade').ok);
    const st41 = mkAxis(1941, 12, true);
    check('要請3: 独伊へ軍事・資源供出は出せず技術・貿易・情報のみ',
      !hist.allyRequestEligibility(st41, 'DE', 'military', 'x').ok
      && !hist.allyRequestEligibility(st41, 'IT', 'resource').ok
      && hist.allyRequestEligibility(st41, 'DE', 'technology').ok
      && hist.allyRequestEligibility(st41, 'IT', 'intelligence').ok);
    // 釣り合い: 1941年12月は通常受諾・強いは条件付き止まり、1944年は通常も拒否
    check('要請3: 独技術協力は1941年通常受諾・強い条件付き、1944年通常拒否',
      hist.allyRequestOutlook(st41, 'DE', 'technology', 'normal').score >= 55
      && hist.allyRequestOutlook(st41, 'DE', 'technology', 'strong').score < 55
      && hist.allyRequestOutlook(mkAxis(1944, 6, true), 'DE', 'technology', 'normal').score < 38,
      JSON.stringify([hist.allyRequestOutlook(st41, 'DE', 'technology', 'normal'),
        hist.allyRequestOutlook(mkAxis(1944, 6, true), 'DE', 'technology', 'normal')]));
    // 年代条件: 伊休戦・独降伏で失効
    check('要請3: 伊は1943年9月休戦・独は1945年5月降伏で要請不可',
      !hist.allyRequestEligibility(mkAxis(1943, 9, true), 'IT', 'technology').ok
      && hist.allyRequestEligibility(mkAxis(1943, 8, true), 'IT', 'technology').ok
      && !hist.allyRequestEligibility(mkAxis(1945, 5, true), 'DE', 'technology').ok);
    const stExpire = mkAxis(1943, 8, true);
    hist.issueAllyRequest(stExpire, 'IT', 'technology', 'light', []);
    stExpire.eraYear = 1943; stExpire.eraMonth = 9;
    const expireLogs = []; hist.processAllyRequests(stExpire, expireLogs);
    check('要請3: 伊休戦で進行中の要請が失効する',
      hist.allyRequestEffect(stExpire, 'IT', 'technology') === 0
      && hist.allyRequestSummary(stExpire, 'IT').active.length === 0, JSON.stringify(expireLogs));
    // 貿易拡大: 鉄鋼の上限と補充が上乗せされる（工作機械は経路遮断で届かない）
    const stTrade = mkAxis(1941, 12, true);
    const cap0 = trade.getTradeCap(stTrade, 'DE', 'iron');
    const rTrade = hist.issueAllyRequest(stTrade, 'DE', 'trade', 'normal', []);
    check('要請3: 独貿易拡大で鉄鋼の貿易上限が上乗せされる',
      rTrade.result === 'accepted' && trade.getTradeCap(stTrade, 'DE', 'iron') > cap0
      && trade.getTradeCap(stTrade, 'DE', 'machineTools') === 0,
      JSON.stringify({ cap0, cap1: trade.getTradeCap(stTrade, 'DE', 'iron') }));
    // 技術協力: 研究進捗が速くなる（上限つき）
    const researchProgress = (withAlly) => {
      const st = mkAxis(1941, 12, true);
      if (withAlly) hist.issueAllyRequest(st, 'DE', 'technology', 'normal', []);
      const node = globalThis.SolomonTechTree.TECH_TREE_DEFS.JP
        .find((n) => n.minYear <= 1941 && !(n.prereq || []).length
          && !st.factions.JP.unlockedTechs.includes(n.key));
      st.factions.JP.activeResearchKeys = [node.key];
      st.factions.JP.techProgress[node.key] = 0;
      globalThis.SolomonTechTree.advanceFactionResearchAndDoctrine(st, 30, false);
      return st.factions.JP.techProgress[node.key] || 0;
    };
    check('要請3: 独技術協力で研究進捗が速くなる',
      researchProgress(true) > researchProgress(false),
      JSON.stringify({ withAlly: researchProgress(true), without: researchProgress(false) }));
    // 情報協力の入口（効果量が索敵側へ渡る）
    const stIntel = mkAxis(1941, 12, true);
    hist.issueAllyRequest(stIntel, 'DE', 'intelligence', 'normal', []);
    check('要請3: 独情報協力の効果量が取得できる',
      hist.allyRequestEffect(stIntel, 'DE', 'intelligence') === 1);
    // セーブ往復と改竄クランプ（摩擦・独伊要請）
    const saved = JSON.parse(econ.exportStrategicSaveData(stIntel));
    const back = econ.importStrategicSaveData(JSON.stringify(saved));
    check('要請3セーブ: 独伊要請が往復で保持される',
      hist.allyRequestSummary(back, 'DE').active.length === 1);
    const tampered = JSON.parse(econ.exportStrategicSaveData(mkAxis(1941, 12, true)));
    tampered.historical.diplomacyPairs['DE-JP'].allyRequest = {
      friction: 9999, frictionStage: 99,
      active: [{ category: 'military', strength: 'light', acceptedLevel: 1, remainingDays: 30 },
        { category: 'technology', strength: 'light', acceptedLevel: 1, remainingDays: 30 }]
    };
    const backT = econ.importStrategicSaveData(JSON.stringify(tampered));
    const sumT = hist.allyRequestSummary(backT, 'DE');
    check('要請3セーブ: 独軍事要請は除去され独伊に摩擦は残らない',
      sumT.active.length === 1 && sumT.active[0].category === 'technology' && sumT.friction === 0,
      JSON.stringify(sumT));
  }
  {
    // 仏印摩擦: 強い要請を出すこと自体が摩擦を積み、段階イベントが発火する
    const mkFr = (y = 1941, m = 8) => {
      const st = mk(); st.eraYear = y; st.eraMonth = m;
      hist.setPair(st, 'JP', 'FR', { alignment: 'vichy', access: true });
      ['hanoi', 'haiphong', 'saigon', 'cam_ranh'].forEach((id) => {
        const b = st.bases.find((x) => x.id === id); if (b && b.owner === 'FR') b.accessOwner = 'JP';
      });
      return st;
    };
    const st = mkFr();
    const rel0 = hist.relationValue(st, 'FR');
    hist.issueAllyRequest(st, 'FR', 'labor', 'strong', []);
    check('要請3: 仏印への強い要請は断られても摩擦が積む',
      hist.allyRequestSummary(st, 'FR').friction >= 10,
      JSON.stringify(hist.allyRequestSummary(st, 'FR')));
    // 摩擦を閾値まで積むと段階イベント（抗議）が一度だけ発火する
    const rec = hist.ensureAllyRequest(st, 'FR'); rec.friction = 35; rec.burden = 60;
    const logs1 = []; hist.processAllyRequests(st, logs1);
    const logs2 = []; hist.processAllyRequests(st, logs2);
    check('要請3: 摩擦30で抗議イベントが一度だけ発火し関係が下がる',
      logs1.some((x) => x.includes('仏印との摩擦')) && !logs2.some((x) => x.includes('抗議'))
      && hist.relationValue(st, 'FR') < rel0, JSON.stringify({ logs1, logs2 }));
    // 1945年3月以降・摩擦60以上で武装解除イベント、摩擦が低ければ発火しない
    const st45 = mkFr(1945, 3);
    const rec45 = hist.ensureAllyRequest(st45, 'FR'); rec45.friction = 70; rec45.burden = 60;
    const frUnit = st45.bases.find((b) => b.id === 'hanoi')?.groundUnits?.find((u) => u.owner === 'FR');
    const men0 = frUnit?.manpower || 0;
    const logs45 = []; hist.processAllyRequests(st45, logs45);
    check('要請3: 1945年3月・摩擦限界で仏印軍武装解除イベントが発火する',
      logs45.some((x) => x.includes('武装解除')) && (frUnit?.manpower || 0) < men0,
      JSON.stringify(logs45));
    const stCalm = mkFr(1945, 3);
    const logsCalm = []; hist.processAllyRequests(stCalm, logsCalm);
    check('要請3: 摩擦を抑えていれば1945年3月でも武装解除は起きない',
      !logsCalm.some((x) => x.includes('武装解除')), JSON.stringify(logsCalm));
  }


  // 第3段階監査回帰: 経路遮断・武装解除後の停止・改竄・連打逓減
  {
    const mkAxis2 = (y, m) => {
      const st = mk(); st.eraYear = y; st.eraMonth = m;
      hist.setPair(st, 'JP', 'DE', { alignment: 'ally' });
      hist.setPair(st, 'JP', 'IT', { alignment: 'ally' });
      return st;
    };
    // 独伊の大量輸送は経路遮断で細り、伊休戦後は全品目止まる（補充も含む）
    const st42 = mkAxis2(1942, 1);
    check('要請3監査: 独鉄鋼・伊工作機械は経路遮断で細り補充も止まる',
      hist.embargoMultiplier(st42, 'DE', 'iron') <= 0.1
      && hist.embargoMultiplier(st42, 'IT', 'machineTools') <= 0.05
      && trade.getTradeSupplyPerTurn(st42, 'DE', 'machineTools') === 0
      && trade.getTradeCap(mkAxis2(1943, 10), 'IT', 'iron') === 0
      && trade.getTradeSupplyPerTurn(mkAxis2(1943, 10), 'IT', 'iron') === 0,
      JSON.stringify({ deIron: hist.embargoMultiplier(st42, 'DE', 'iron'),
        itMt: hist.embargoMultiplier(st42, 'IT', 'machineTools') }));
    // 三国同盟前の年代ゲートと見込みの強さ検証
    const st35 = mkAxis2(1935, 1);
    check('要請3監査: 1935年に同盟化していても独伊要請は出せない',
      !hist.allyRequestEligibility(st35, 'DE', 'technology').ok
      && !hist.allyRequestOutlook(mkAxis2(1941, 12), 'DE', 'technology', 'bogus').ok);
    // 改竄: acceptedLevel 不正の要請は除去され、独伊レコードに摩擦は残らない
    const tam2 = JSON.parse(econ.exportStrategicSaveData(mkAxis2(1941, 12)));
    tam2.historical.diplomacyPairs['DE-JP'].allyRequest = {
      friction: 90, frictionStage: 3,
      active: [{ category: 'technology', strength: 'light', remainingDays: 30, acceptedLevel: 'x' },
        { category: 'trade', strength: 'light', remainingDays: 30, acceptedLevel: 0.5 }]
    };
    const back2 = econ.importStrategicSaveData(JSON.stringify(tam2));
    const sum2 = hist.allyRequestSummary(back2, 'DE');
    check('要請3監査: 受諾水準が不正な要請は除去され独伊に摩擦は残らない',
      sum2.active.length === 1 && sum2.active[0].category === 'trade' && sum2.friction === 0,
      JSON.stringify(sum2));
  }
  {
    const mkFr2 = (y = 1945, m = 3) => {
      const st = mk(); st.eraYear = y; st.eraMonth = m;
      hist.setPair(st, 'JP', 'FR', { alignment: 'vichy', access: true });
      ['hanoi', 'haiphong', 'saigon', 'cam_ranh'].forEach((id) => {
        const b = st.bases.find((x) => x.id === id); if (b && b.owner === 'FR') b.accessOwner = 'JP';
      });
      return st;
    };
    // 武装解除後は要請不可・部隊は抑留され補充で戻らない
    const st = mkFr2();
    const rec = hist.ensureAllyRequest(st, 'FR'); rec.friction = 70; rec.burden = 60;
    const logs = []; hist.processAllyRequests(st, logs);
    const frUnit = st.bases.find((b) => b.id === 'hanoi')?.groundUnits?.find((u) => u.owner === 'FR');
    const menAfter = frUnit?.manpower || 0;
    hist.processGroundReplenishment?.(st, []);
    check('要請3監査: 武装解除後は要請不可で仏印軍は補充で戻らない',
      logs.some((x) => x.includes('武装解除'))
      && !hist.allyRequestEligibility(st, 'FR', 'resource').ok
      && frUnit?.disarmed === true && (frUnit?.manpower || 0) === menAfter
      && hist.allyRequestSummary(st, 'FR').frictionLabel.includes('武装解除済み'),
      JSON.stringify({ logs, menAfter, men: frUnit?.manpower }));
    // 摩擦85以上では協力停止（新規要請不可）
    const st85 = mkFr2(1944, 1);
    hist.ensureAllyRequest(st85, 'FR').friction = 90;
    check('要請3監査: 摩擦85以上では仏印への要請を出せない',
      !hist.allyRequestEligibility(st85, 'FR', 'resource').ok);
    // 使用権拠点が無ければ資源要請も摩擦イベントも成立しない
    const stNone = mkFr2();
    stNone.bases.forEach((b) => { if (b.owner === 'FR') b.accessOwner = null; });
    hist.ensureAllyRequest(stNone, 'FR').friction = 70;
    const logsNone = []; hist.processAllyRequests(stNone, logsNone);
    check('要請3監査: 使用権拠点が無ければ要請も武装解除も起きない',
      !hist.allyRequestEligibility(stNone, 'FR', 'resource').ok
      && !logsNone.some((x) => x.includes('武装解除')), JSON.stringify(logsNone));
    // 強い要請の同ターン連打は摩擦が逓減する
    const stSpam = mkFr2(1941, 8);
    ['resource', 'construction', 'labor', 'base'].forEach((cat) =>
      hist.issueAllyRequest(stSpam, 'FR', cat, 'strong', [], cat === 'base' ? 'airfield' : null));
    check('要請3監査: 強い要請の同ターン連打で摩擦が跳ね上がらない',
      hist.allyRequestSummary(stSpam, 'FR').friction <= 19,
      JSON.stringify(hist.allyRequestSummary(stSpam, 'FR')));
  }

  // UI配線: 外交画面に要請ボタン・強さ・供与上限・取り下げがある
  {
    const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    check('要請UI: 要請・強さ・取り下げ・供与上限のボタンとバインドがある',
      modalSrc.includes('data-ally-request=') && modalSrc.includes("bindAll($('faction-modal-body'), 'data-ally-request'")
      && modalSrc.includes('data-ally-strength=') && modalSrc.includes('data-ally-withdraw=')
      && modalSrc.includes('data-ally-aidcap=') && modalSrc.includes('受諾の見込み')
      && modalSrc.includes('data-ally-option=') && modalSrc.includes('allyRequestOptions') && modalSrc.includes('ALLY_REQUEST_PARTNER_CATEGORIES')
      && modalSrc.includes('frictionLabel'));
    const wiki = globalThis.SolomonWiki;
    check('要請UI: wikiに同盟国への要請項目がある',
      wiki.ENTRIES.some((e) => e.id === 'ally-requests'));
  }
} catch (e) { check('同盟国要請回帰', false, e.stack); }


console.log('[overall-audit] 全体監査回帰');
try {
  const base = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const saved = JSON.parse(api.exportStrategicSaveData(base));
  saved.playerSide = 'XX'; saved.strategicTurnDays = -5; saved.rngSeed = 'abc';
  saved.fleets.push(null); saved.fleets[0].ships.push(null);
  saved.pendingEncounters = [{ involvesPlayer: true, fleetIds: 123 }, { involvesPlayer: true, fleetIds: ['x'] }];
  saved.facilityQueue = [{ kind: 'bogus', baseId: 'tokyo', daysLeft: 1 }, { kind: 'facility', facilityKey: undefined, baseId: 'tokyo', daysLeft: 1 }];
  saved.buildQueue = [{ kind: 'ship', classKey: 'bogus_class', baseId: 'tokyo', daysLeft: 1 }];
  saved.factoryQueue = [{ kind: 'aircraft', itemKey: 'bogus_air', baseId: 'tokyo', daysLeft: 1 }, { kind: 'bogus', itemKey: 'x', baseId: 'tokyo', daysLeft: 1 }];
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  check('全体監査: 壊れたセーブ（担当・艦隊null・遭遇・キュー・日数・シード）が読めてターンが進む',
    restored.playerSide === 'JP' && restored.strategicTurnDays >= 1 && Number.isFinite(restored.rngSeed)
    && restored.fleets.every((f) => f && f.ships.every(Boolean))
    && restored.pendingEncounters.every((e) => Array.isArray(e.fleetIds))
    && Boolean(api.processStrategicTurn(restored))
    && restored.facilityQueue.length === 0 && restored.buildQueue.length === 0 && restored.factoryQueue.length === 0
    && !restored.bases.find((b) => b.id === 'tokyo').industry.undefined);
  const hist = globalThis.SolomonHistorical;
  check('全体監査: 未知陣営ペア判定で無限再帰しない',
    hist.isAlliedPair('XX', 'JP', restored) === false && hist.isWarPair('XX', 'JP', restored) === false);
  const tacSrc = fs.readFileSync(path.join(root, 'ui/tactical-modals.js'), 'utf8');
  const commonSrc = fs.readFileSync(path.join(root, 'ui/common.js'), 'utf8');
  check('全体監査: 識別図譜の未開示note検索・輜重タブ・戦果指数の伏せ',
    tacSrc.includes("cat.aircraft?.[ak]?.lv") && tacSrc.includes("cat.weapons?.[wk]?.lv")
    && tacSrc.includes("['logistics', '輜重・輸送']") && tacSrc.includes('作戦中は推定のみ（正確な指数は'));
  check('全体監査: ダイアログ単一表示キュー・inert・Escape最前面のみ',
    commonSrc.includes('dialogChain') && commonSrc.includes('el.inert = true')
    && commonSrc.includes('open[open.length - 1]'));
  const uiSrc = ['ui/wiki.js', 'ui/strategic-modals.js', 'ui/strategic-app.js']
    .map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  check('全体監査: プレイヤー向け文面に tier3・/T 略記が残らない',
    !uiSrc.includes('tier3）') && !uiSrc.includes('/T') && !uiSrc.includes('判定後も判定後も'));
} catch (e) { check('全体監査回帰', false, e.stack); }

console.log('[save-consistency] 海戦判断・戦術途中保存・乱数状態（2026-12-20）');
try {
  const rng = globalThis.SolomonRng;
  // 乱数内部状態の取得・復元（0も正規状態、異常値は拒否して現状態を壊さない）
  rng.setSeed(12345);
  rng.random(); rng.random(); rng.random();
  const savedState = rng.getState();
  const expectedSeq = [rng.random(), rng.random(), rng.random()];
  check('乱数状態: getState/setStateで同じ続きが得られる',
    rng.setState(savedState) && [rng.random(), rng.random(), rng.random()].join() === expectedSeq.join());
  const beforeBad = rng.getState();
  check('乱数状態: 異常値の復元は拒否され現状態が変わらない',
    rng.setState('abc') === false && rng.setState(NaN) === false && rng.getState() === beforeBad
    && rng.setState(0) === true && rng.getState() === 0);

  // 戦略セーブ: 乱数内部状態が保存され、読込後は同じ続きになる（引き直し不可）
  const stRng = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  rng.setSeed(999);
  for (let i = 0; i < 5; i++) rng.random();
  const exportedRng = api.exportStrategicSaveData(stRng);
  const parsedRng = JSON.parse(exportedRng);
  const expectedAfterSave = [rng.random(), rng.random(), rng.random()];
  const restoredRng = api.importStrategicSaveData(exportedRng);
  check('乱数状態: 戦略セーブ（v3）に内部状態が含まれ読込で続きが再現される',
    parsedRng.saveFormatVersion === 3 && Number.isFinite(parsedRng.rngState)
    && restoredRng.rngState === parsedRng.rngState
    && [rng.random(), rng.random(), rng.random()].join() === expectedAfterSave.join(),
    `rngState=${parsedRng.rngState}`);

  // 旧セーブ（rngStateなし）: 読めて、読込のたびに同じ乱数列から始まる
  const legacySave = JSON.parse(exportedRng);
  delete legacySave.rngState;
  const legacyText = JSON.stringify(legacySave);
  const legacy1 = api.importStrategicSaveData(legacyText);
  const legacySeq1 = [rng.random(), rng.random()];
  const legacy2 = api.importStrategicSaveData(legacyText);
  const legacySeq2 = [rng.random(), rng.random()];
  check('乱数状態: 旧セーブ（内部状態なし）が読めて読込ごとに同じ列になる',
    legacy1.bases.length === EXPECTED_BASE_COUNT && legacy2.bases.length === EXPECTED_BASE_COUNT
    && legacySeq1.join() === legacySeq2.join());

  // 壊れた rngState は旧セーブ扱い／数値は32bitへ正規化
  const brokenSave = JSON.parse(exportedRng);
  brokenSave.rngState = 'abc';
  const brokenRestored = api.importStrategicSaveData(JSON.stringify(brokenSave));
  const hugeSave = JSON.parse(exportedRng);
  hugeSave.rngState = 2 ** 40 + 123;
  const hugeRestored = api.importStrategicSaveData(JSON.stringify(hugeSave));
  check('乱数状態: 壊れた内部状態でも読めて正規化される',
    brokenRestored.bases.length === EXPECTED_BASE_COUNT && brokenRestored.rngState === undefined
    && hugeRestored.rngState === ((2 ** 40 + 123) >>> 0));

  // 戦術途中状態: ターン・位置・損傷・ログ・乱数列が保存/復元で戻る
  const bs = api.createBattleState({ eraYear: 1942, eraMonth: 8, playerSide: 'JP', currentTurn: 1, bases: api.bases });
  bs.currentTurn = 12;
  const bsFleet = bs.fleets.find((f) => f.owner === 'JP' && (f.ships || []).length);
  bsFleet.lat += 0.5; bsFleet.lon -= 0.25;
  bsFleet.fuel = 123.4;
  bsFleet.ships[0].fire = true;
  bs.battleLog = ['[水上砲雷撃・潜水艦・対潜戦]', 'テスト戦闘ログ'];
  rng.setSeed(4242);
  rng.random(); rng.random();
  const bsExported = api.exportBattleState(bs);
  const bsExpected = [rng.random(), rng.random()];
  const bsRestored = api.importBattleState(JSON.stringify(bsExported));
  const bsFleetR = bsRestored.fleets.find((f) => f.id === bsFleet.id);
  check('戦術途中保存: ターン・位置・損傷・ログ・乱数列が復元される',
    bsRestored.currentTurn === 12 && Math.abs(bsFleetR.lat - bsFleet.lat) < 1e-9
    && bsFleetR.fuel === 123.4 && bsFleetR.ships[0].fire === true
    && bsRestored.battleLog.includes('テスト戦闘ログ')
    && Number.isFinite(bsExported.rngState)
    && [rng.random(), rng.random()].join() === bsExpected.join());
  // 旧ハンドオフ（rngStateなし）も読める
  const legacyBs = JSON.parse(JSON.stringify(bsExported));
  delete legacyBs.rngState;
  const legacyBsRestored = api.importBattleState(JSON.stringify(legacyBs));
  check('戦術途中保存: 旧ハンドオフ（内部状態なし）が読める',
    legacyBsRestored.currentTurn === 12 && legacyBsRestored.fleets.length === bs.fleets.length);

  // 戦術再開時の選択部隊・操作モード保存（2026-12-25 保守性）:
  // 任意項目 tacticalUi の往復・欠落（旧形式）・不正値の正規化
  const uiBs = JSON.parse(JSON.stringify(bsExported));
  uiBs.tacticalUi = { selectedType: 'fleet', selectedId: bsFleet.id, activeMode: 'waypoint' };
  const uiRestored = api.importBattleState(JSON.stringify(uiBs));
  const uiBadBs = JSON.parse(JSON.stringify(bsExported));
  uiBadBs.tacticalUi = { selectedType: 'fleet', selectedId: 42, activeMode: 'bogus' };
  const uiBadRestored = api.importBattleState(JSON.stringify(uiBadBs));
  const uiModeBadBs = JSON.parse(JSON.stringify(bsExported));
  uiModeBadBs.tacticalUi = { selectedType: 'base', selectedId: 'kure', activeMode: 'bogus' };
  const uiModeBadRestored = api.importBattleState(JSON.stringify(uiModeBadBs));
  const uiNoneBs = JSON.parse(JSON.stringify(bsExported));
  uiNoneBs.tacticalUi = { selectedType: 'none', selectedId: 'kure', activeMode: 'air_recon' };
  const uiNoneRestored = api.importBattleState(JSON.stringify(uiNoneBs));
  check('戦術再開保存: 選択部隊・操作モードが往復し欠落・不正値は従来初期値へ落ちる',
    uiRestored.tacticalUi.selectedType === 'fleet'
    && uiRestored.tacticalUi.selectedId === bsFleet.id
    && uiRestored.tacticalUi.activeMode === 'waypoint'
    && legacyBsRestored.tacticalUi === null
    && uiBadRestored.tacticalUi === null
    && uiModeBadRestored.tacticalUi.activeMode === 'inspect'
    && uiNoneRestored.tacticalUi.selectedId === null);
  // 索敵諸元・兵装の保存（2026-12-27 保守性・軽量化）: 往復と不正値クランプ
  const uiFullBs = JSON.parse(JSON.stringify(bsExported));
  uiFullBs.tacticalUi = { selectedType: 'fleet', selectedId: bsFleet.id, activeMode: 'air_strike',
    reconParams: { bearingDeg: 725, rangeNm: 99999, spreadDeg: -5, lineCount: 99, twoStage: true },
    strikeOrdnance: { waveType: 'fighter_only', bombType: 'ap', baseTargetMode: 'troops', ordnance: 'bomb' } };
  const uiFullRestored = api.importBattleState(JSON.stringify(uiFullBs));
  const uiJunkBs = JSON.parse(JSON.stringify(bsExported));
  uiJunkBs.tacticalUi = { selectedType: 'fleet', selectedId: bsFleet.id, activeMode: 'inspect',
    reconParams: 'bogus', strikeOrdnance: { waveType: 'bogus', bombType: 42 } };
  const uiJunkRestored = api.importBattleState(JSON.stringify(uiJunkBs));
  check('戦術再開保存: 索敵諸元・兵装が往復し不正値は初期値・範囲内へ寄せられる',
    uiFullRestored.tacticalUi.reconParams.bearingDeg === 5
    && uiFullRestored.tacticalUi.reconParams.rangeNm === 3000
    && uiFullRestored.tacticalUi.reconParams.spreadDeg === 0
    && uiFullRestored.tacticalUi.reconParams.lineCount === 8
    && uiFullRestored.tacticalUi.reconParams.twoStage === true
    && uiFullRestored.tacticalUi.strikeOrdnance.waveType === 'fighter_only'
    && uiFullRestored.tacticalUi.strikeOrdnance.bombType === 'ap'
    && uiFullRestored.tacticalUi.strikeOrdnance.baseTargetMode === 'troops'
    && uiFullRestored.tacticalUi.strikeOrdnance.ordnance === 'bomb'
    && uiJunkRestored.tacticalUi.reconParams === undefined
    && uiJunkRestored.tacticalUi.strikeOrdnance.waveType === 'standard'
    && uiJunkRestored.tacticalUi.strikeOrdnance.bombType === 'gp'
    && uiRestored.tacticalUi.reconParams === undefined);

  // 配線の静的確認（実クリックは ui.js 側）
  const stratAppSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  const stratModalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
  const tacAppSrc = fs.readFileSync(path.join(root, 'ui/tactical-app.js'), 'utf8');
  check('海戦判断: 判断待ち中はターン進行ボタン無効化＋ハンドラ二重ガード＋文面明記',
    stratAppSrc.includes('nextTurnBtn.disabled = pendingCount > 0')
    && stratAppSrc.includes('海戦の指揮方針を決めるまで、次の3日へは進めません')
    && stratModalSrc.includes('指揮方針を決めるまで次の3日へは進めません'));
  check('戦術途中保存: ターン後・操作後・画面離脱時にハンドオフへ自動保存する配線',
    tacAppSrc.includes('function saveBattleProgress()')
    && tacAppSrc.includes("saveStoredPayload('pacificwar_tactical_handoff', 'tactical-handoff'")
    && tacAppSrc.includes("window.addEventListener('pagehide', saveBattleProgress)")
    && tacAppSrc.includes('戦闘の続きから再開しました'));

  // --- 2026-12-20監査の回帰 ---
  // 読込が途中で例外になっても現行ゲームの乱数列が壊れない
  const corruptSave = JSON.parse(exportedRng);
  // intel='x' 等の部分破損は改竄耐性で修復して読めるようになったため
  // （監査2027-01-01）、読込失敗の再現には拠点データ欠落を使う
  corruptSave.bases = [];
  corruptSave.rngState = 424242;
  rng.setState(777);
  let importThrew = false;
  try { api.importStrategicSaveData(JSON.stringify(corruptSave)); } catch { importThrew = true; }
  check('監査: 読込失敗で現行の乱数列が壊れない', importThrew && rng.getState() === 777,
    `threw=${importThrew} state=${rng.getState()}`);

  // 判断待ちはプレイヤー関与・両軍実在のものだけ残る（詰み防止）
  const pendSave = JSON.parse(exportedRng);
  const jpFleetId = pendSave.fleets.find((f) => f.owner === 'JP').id;
  const usFleetId = pendSave.fleets.find((f) => f.owner === 'US').id;
  const mkEnc = (id, involvesPlayer, axis, allies) => ({
    id, zoneId: 'z', zoneName: 'テスト海域', battleName: 'テスト海戦', lat: 10, lon: 140,
    involvesPlayer, fleetIds: [...axis, ...allies], axisFleets: axis, alliesFleets: allies,
    sideAOwners: ['JP'], sideBOwners: ['US'], baseIds: []
  });
  pendSave.pendingEncounters = [
    mkEnc('enc_ai_only', false, [jpFleetId], [usFleetId]),
    mkEnc('enc_ghost', true, ['no_such_fleet'], [usFleetId]),
    mkEnc('enc_valid', true, [jpFleetId], [usFleetId])
  ];
  const pendRestored = api.importStrategicSaveData(JSON.stringify(pendSave));
  check('監査: 判断待ちはプレイヤー関与・両軍実在のものだけ残る',
    pendRestored.pendingEncounters.length === 1 && pendRestored.pendingEncounters[0].id === 'enc_valid',
    `pending=${pendRestored.pendingEncounters.map((e) => e.id).join(',')}`);

  // 戦術データ検証・文字列rngState・旧ハンドオフの決定的再開
  let tacThrew = false;
  try { api.importBattleState('{}'); } catch { tacThrew = true; }
  const strRngBs = JSON.parse(JSON.stringify(bsExported));
  strRngBs.rngState = '12345';
  api.importBattleState(JSON.stringify(strRngBs));
  const strRngState = rng.getState();
  const legacySeqA = (() => { api.importBattleState(JSON.stringify(legacyBs)); return [rng.random(), rng.random()]; })();
  const legacySeqB = (() => { api.importBattleState(JSON.stringify(legacyBs)); return [rng.random(), rng.random()]; })();
  check('監査: 戦術データ検証・文字列内部状態・旧ハンドオフ決定的再開',
    tacThrew && strRngState === 12345 && legacySeqA.join() === legacySeqB.join(),
    `threw=${tacThrew} strState=${strRngState}`);

  // 配線の静的確認（参加部隊ロック・モーダル二重実行・種別判定・再開導線・増援除外）
  const tacBattleSrc = fs.readFileSync(path.join(root, 'ui/tactical-battle.js'), 'utf8');
  const transitionSrc = fs.readFileSync(path.join(root, 'game/tactical-transition.js'), 'utf8');
  check('監査: 判断待ち中の参加部隊ロックと陸戦前倒し停止の配線',
    stratAppSrc.includes('encounterLockBlocks')
    && stratAppSrc.includes("encounterLockBlocks('艦隊統合'")
    && stratAppSrc.includes("encounterLockBlocks('入港'")
    && stratAppSrc.includes("encounterLockBlocks('攻撃発進'")
    && tacBattleSrc.includes('海戦判断待ちのため実行不可'));
  check('監査: 判断モーダルの同時実行防止と残留結果の掃除',
    stratModalSrc.includes('encounterActionEncId')
    && stratModalSrc.includes("removeStoredPayload('pacificwar_tactical_result')")
    && stratAppSrc.includes('isEncounterActionInProgress'));
  check('監査: 戦闘種別判定・再開導線・別タブ終了検知・増援の二重参加防止',
    tacAppSrc.includes("startsWith('encounter_')")
    && tacAppSrc.includes("window.addEventListener('storage'")
    && tacAppSrc.includes('if (!resumedMidBattle) runReconCheck')
    && stratAppSrc.includes('btn-resume-tactical')
    && transitionSrc.includes('otherPendingFleetIds'));
} catch (e) { check('海戦判断・セーブ整合回帰', false, e.stack); }


try {
  // 真値漏れ同種欠陥4〜6回帰（2026-12-26）
  const hist46 = globalThis.SolomonHistorical;
  const st46 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist46.ensureHistoricalSystems(st46); hist46.ensureRailways(st46);
  const rngBefore46 = globalThis.SolomonRng.getState();
  // 鉄道intel: 決定的・同ターン再記録で引き直さない・乱数列不変
  const rail46 = hist46.allRailwayDefs(st46).find((rw) => {
    const a = st46.bases.find((b) => b.id === rw.from), b = st46.bases.find((x) => x.id === rw.to);
    return a && b && a.owner !== 'JP' && b.owner !== 'JP';
  });
  hist46.ensureRailways(st46)[rail46.id].condition = 20;
  const snap46a = hist46.recordRailIntel(st46, 'JP', rail46.id, '索敵・偵察', { detailLevel: 1 });
  const snap46b = hist46.recordRailIntel(st46, 'JP', rail46.id, '索敵・偵察', { detailLevel: 1 });
  check('真値漏れ4-6: 鉄道intelは決定的で同ターン再記録でも揺れない',
    snap46a === snap46b && ['不通','大破','一部損傷'].includes(snap46a.conditionBand)
    && globalThis.SolomonRng.getState() === rngBefore46);
  // 地上戦: 非関与・未偵察は不可視、偵察推定でのみ可視、関与時は正確
  const gbBase = st46.bases.find((b) => b.owner === 'US');
  gbBase.groundUnits = (gbBase.groundUnits || []).filter((u) => u.owner === 'US');
  gbBase.groundBattle = { active: true, phaseLabel: '圧迫', breakthrough: 63 };
  const gbNone = api.groundBattleViewForObserver(gbBase, 'JP', st46.currentTurn || 1);
  api.recordBaseIntelSnapshot(gbBase, 'JP', { turn: st46.currentTurn || 1, detailLevel: 2, spotterName: '拠点偵察', noRandomEstimate: true });
  const gbEst = api.groundBattleViewForObserver(gbBase, 'JP', st46.currentTurn || 1);
  const gbOwn = api.groundBattleViewForObserver(gbBase, 'US', st46.currentTurn || 1);
  check('真値漏れ4-6: 地上戦は非関与未偵察で不可視・推定可視・関与時正確',
    !gbNone.visible && gbEst.visible && gbEst.estimated && gbEst.breakthrough === null
    && gbOwn.visible && gbOwn.involved && gbOwn.breakthrough === 63,
    JSON.stringify({ gbNone, gbEst, gbOwn }));
  // 外交カード・図譜・天候・主因・対潜ログの静的配線
  const mod46 = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
  const tacMod46 = fs.readFileSync(path.join(root, 'ui/tactical-modals.js'), 'utf8');
  const app46 = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  const histSrc46 = fs.readFileSync(path.join(root, 'game/historical-systems.js'), 'utf8');
  const ships46 = fs.readFileSync(path.join(root, 'data/ships.js'), 'utf8');
  const map46 = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
  const ai46 = fs.readFileSync(path.join(root, 'game/tactical-ai.js'), 'utf8');
  check('真値漏れ4-6: 外交定性・図譜帯化・天候不明・主因定性・対潜帯・艦隊推定針路・AI対AI配線',
    mod46.includes('国力規模') && tacMod46.includes('speedBand') && tacMod46.includes('estNum')
    && app46.includes('不明（偵察で確認できます）')
    && histSrc46.includes('敵航空圧（推定）') && histSrc46.includes('敵艦隊圧（推定）')
    && (ships46.includes('対潜の強さ') || ships46.includes('aswPower')),
    '');
  check('真値漏れ4-6: 地図地上戦ビュー・推定針路・精度1中立色・AI対AI発進',
    map46.includes('groundBattleViewForObserver') && map46.includes('推定針路')
    && map46.includes('#94a3b8') && ai46.includes('AI対AI戦争も発進判断する'));
  check('真値漏れ4-6: 推定記録で乱数列を消費しない',
    globalThis.SolomonRng.getState() === rngBefore46);
  // 監査修正回帰（2026-12-26）: held近接目視の鮮度・種固定・天候鮮度・
  // 鉄道intel保持/未知帯/未来記録・gb.ageTurns・対潜種固定・図譜帯化
  const smap46 = globalThis.SolomonStrategicMap;
  const enemyFleet46 = st46.fleets.find((f) => f.owner !== 'JP'
    && (f.ships || []).some((sh) => !sh.sunk));
  const cur46 = st46.currentTurn || 1;
  enemyFleet46.intel = enemyFleet46.intel || {};
  enemyFleet46.intel.JP = { visible: true, everSpotted: true, lastTurn: cur46 - 2,
    detailLevel: 3, estimatedCount: 7, estimatedRoles: '駆逐艦7',
    estimatedSizeBand: '中', estimatedTopCategory: 'DD', estimatedTopLabel: '駆逐艦',
    misidentifiedNote: '', headingText: '北進（推定）', headingDeg: 0,
    estSpeedKt: 18, estSpeedBand: '巡航', closeVisual: true };
  const heldOld46 = smap46.fleetDisplayEstimate(enemyFleet46, 3, 'JP', 1935, cur46, st46);
  enemyFleet46.intel.JP = { ...enemyFleet46.intel.JP, lastTurn: cur46 };
  const heldNow46 = smap46.fleetDisplayEstimate(enemyFleet46, 3, 'JP', 1935, cur46, st46);
  check('監査修正: held近接目視は今ターンだけ正確扱い（古い記録で艦名一覧を出さない）',
    heldOld46 && heldOld46.closeVisual === false && heldNow46 && heldNow46.closeVisual === true,
    JSON.stringify({ heldOld46, heldNow46 }));
  // 鉄道intel: 鮮度内・詳細度不変なら再記録で引き直さず、詳細向上で更新。
  // 未知帯はnull、未来記録は無効。
  const railTurn46 = st46.currentTurn || 1;
  hist46.ensureRailways(st46)[rail46.id].condition = 90;
  st46.currentTurn = railTurn46 + 1;
  const railKeep46 = hist46.recordRailIntel(st46, 'JP', rail46.id, '索敵・偵察', { detailLevel: 1 });
  const railUp46 = hist46.recordRailIntel(st46, 'JP', rail46.id, '索敵・偵察', { detailLevel: 2 });
  st46.historical.railIntel.JP[rail46.id] = { turn: st46.currentTurn, detailLevel: 1,
    conditionBand: '未知の帯', congested: false, source: '索敵・偵察' };
  const railUnknown46 = hist46.railIntelFor(st46, 'JP', rail46.id);
  st46.historical.railIntel.JP[rail46.id] = { turn: st46.currentTurn + 10, detailLevel: 1,
    conditionBand: '良好', congested: false, source: '索敵・偵察' };
  const railFuture46 = hist46.railIntelFor(st46, 'JP', rail46.id);
  st46.currentTurn = railTurn46;
  check('監査修正: 鉄道intelは鮮度内保持・詳細向上で更新・未知帯null・未来記録無効',
    railKeep46 === snap46a && railUp46 !== snap46a && railUp46.detailLevel === 2
    && railUnknown46 && railUnknown46.conditionBand === null && railFuture46 === null,
    JSON.stringify({ railKeep46, railUp46, railUnknown46, railFuture46 }));
  const sol46 = fs.readFileSync(path.join(root, 'map/solomon-map.js'), 'utf8');
  const recon46 = fs.readFileSync(path.join(root, 'game/recon-combat.js'), 'utf8');
  check('監査修正: 種固定・天候鮮度・ageTurns・対潜種・図譜帯化の配線',
    map46.includes('seedTurn') && app46.includes('age >= 2')
    && app46.includes('季節性の荒天・降雨の可能性（${age}ターン前')
    && app46.includes('gb.ageTurns') && !app46.includes('${gb.age}')
    && ships46.includes("0, 'aswPower'") && !recon46.includes("turn: turn > 72 ? Math.floor(turn / 72) : turn }")
    && sol46.includes("'flightPlanes')") && sol46.includes('stratTurn')
    && tacMod46.includes('estArm') && tacMod46.includes('なし〜小')
    && tacMod46.includes('bandShift')
    && histSrc46.includes("estimatedRoles||'').includes('潜水')"));
} catch (e) { check('真値漏れ同種欠陥4〜6回帰', false, e.stack); }

try {
  // 真値漏れ残課題回帰（2026-12-28）: 推定脅威ビュー・潜在上限帯・
  // 使用権開示・突破度段階化・潜在記録の真値除去
  const unit28 = { id: 'yokosuka', lat: 35, lon: 140 };
  const mkFlight28 = (over) => ({ id: 'raid28', owner: 'US', mission: 'strike',
    name: '敵攻撃隊', lat: 35.5, lon: 140, prevLat: 36, prevLon: 140,
    targetLat: 35, targetLon: 140, targetBaseId: 'yokosuka',
    squadrons: { sbd_3: 18 }, ...over });
  const threatA28 = api.perceivedAirThreat(mkFlight28({}), 'JP', unit28,
    { phase: 'day', eraYear: 1942, sensorNm: 117 });
  const threatB28 = api.perceivedAirThreat(mkFlight28({ mission: 'recon',
    name: '索敵隊', targetLat: 0, targetLon: 0, targetBaseId: null }),
    'JP', unit28, { phase: 'day', eraYear: 1942, sensorNm: 117 });
  const threatSmall28 = api.perceivedAirThreat(
    mkFlight28({ squadrons: { sbd_3: 1 } }), 'JP', unit28,
    { phase: 'day', eraYear: 1942, sensorNm: 117 });
  const threatAway28 = api.perceivedAirThreat(
    mkFlight28({ prevLat: 35.2 }), 'JP', unit28,
    { phase: 'day', eraYear: 1942, sensorNm: 117 });
  check('真値漏れ残課題: 推定脅威は任務・目標不変で規模と接近だけで決まる',
    threatA28.likelyStrike && JSON.stringify(threatA28) === JSON.stringify(threatB28)
    && !threatSmall28.likelyStrike && !threatAway28.closing
    && !threatAway28.likelyStrike,
    JSON.stringify({ threatA28, threatSmall28, threatAway28 }));
  const st28 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const capBase28 = st28.bases.find((b) => b.owner === 'US');
  capBase28.maxPortLv = 3;
  const cap3_28 = api.estimateBaseForObserver(capBase28, 'JP', 1).estPortCap;
  capBase28.maxPortLv = 4;
  const cap4_28 = api.estimateBaseForObserver(capBase28, 'JP', 1).estPortCap;
  check('真値漏れ残課題: 潜在上限は規模帯で同帯内の正確値を漏らさない',
    cap3_28 === cap4_28 && cap3_28 === 3.5, `${cap3_28}/${cap4_28}`);
  const ui28 = globalThis.SolomonStrategicUI;
  const third28 = { owner: 'US', accessOwner: 'UK', intel: {} };
  const thirdSeen28 = { owner: 'US', accessOwner: 'UK',
    intel: { JP: { everInspected: true, detailLevel: 2, lastTurn: 10 } } };
  const ownAccess28 = { owner: 'TH', accessOwner: 'JP', intel: {} };
  check('真値漏れ残課題: 使用権は自国・同盟か確認済みの場合だけ開示',
    ui28.formatBaseAccessOwnerHtml(third28, 'JP', 10) === ''
    && ui28.formatBaseAccessOwnerHtml(thirdSeen28, 'JP', 12).includes('詳細不明')
    && ui28.formatBaseAccessOwnerHtml(thirdSeen28, 'JP', 20) === ''
    && !ui28.formatBaseAccessOwnerHtml(thirdSeen28, 'JP', 12).includes('英国')
    && ui28.formatBaseAccessOwnerHtml(ownAccess28, 'JP').includes('使用権'));
  const tacAi28 = fs.readFileSync(path.join(root, 'game/tactical-ai.js'), 'utf8');
  const airSo28 = fs.readFileSync(path.join(root, 'game/air-standing-orders.js'), 'utf8');
  const ground28 = fs.readFileSync(path.join(root, 'data/ground.js'), 'utf8');
  const battleUi28 = fs.readFileSync(path.join(root, 'ui/tactical-battle.js'), 'utf8');
  const stratAi28 = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
  check('真値漏れ残課題: 任務種別・真目標・defenderMenOf・報告真値の静的除去',
    !tacAi28.includes('eraMonth) && fl.mission')
    && !airSo28.includes('fl.targetBaseId') && !airSo28.includes('fl.targetFleetId === unit.id')
    && !airSo28.includes("fl.mission!== 'strike'")
    && !stratAi28.includes('defenderMenOf')
    && !ground28.includes('attMen: menOf(currentSides')
    && battleUi28.includes('btSegW') && !battleUi28.includes('width:${breakthrough}%'));
  // 監査2026-12-28: 単機は推定3機にならず、接線・静止は接近でない
  const threatStill28 = api.perceivedAirThreat(
    mkFlight28({ prevLat: 35.5, prevLon: 140 }), 'JP', unit28,
    { phase: 'day', eraYear: 1942, sensorNm: 117 });
  const recon28 = fs.readFileSync(path.join(root, 'game/recon-combat.js'), 'utf8');
  const trans28 = fs.readFileSync(path.join(root, 'game/tactical-transition.js'), 'utf8');
  const solMap28 = fs.readFileSync(path.join(root, 'map/solomon-map.js'), 'utf8');
  check('真値漏れ残課題監査: 小編隊推定・接近判定・監視哨探知・戦果伏せ',
    threatSmall28.estCount < 3 && !threatStill28.closing
    && recon28.includes('if (!threat.detected && !wt.box) return;')
    && trans28.includes('maskPhaseLine')
    && solMap28.includes('perceivedAirThreat(fl, playerSide, unit')
    && !solMap28.includes("敵航空隊${fl.status === 'shadowing'"));
  // 警戒圏の年代・電探分離（2026-12-28）: 1935年目視網は狭く、
  // 電探・CIC・哨戒機で広がる。艦隊も艦載対空電探を読む
  const warnBase28 = { id: 'wb28', owner: 'JP', lat: 35, lon: 140,
    airType: 'airfield', airbaseLv: 3, facilities: { radar: { lv: 0 } } };
  const warnRadarBase28 = { ...warnBase28, facilities: { radar: { lv: 2 } } };
  const cic28 = { reconDoctrine: { airDefenseDetectBonusNm: 30 } };
  const w1935 = api.airWarningRangeNm('base', warnBase28, { eraYear: 1935, phase: 'day' });
  const w1944vis = api.airWarningRangeNm('base', warnBase28, { eraYear: 1944, phase: 'day' });
  const w1942radar = api.airWarningRangeNm('base', warnRadarBase28, { eraYear: 1942, phase: 'day' });
  const w1944cic = api.airWarningRangeNm('base', warnRadarBase28,
    { eraYear: 1944, phase: 'day', factionState: cic28, patrolAir: true });
  const wCicNoRadar = api.airWarningRangeNm('base', warnBase28,
    { eraYear: 1944, phase: 'day', factionState: cic28 });
  const warnFleet28 = { id: 'wf28', owner: 'US', lat: 35, lon: 140, type: 'CV',
    ships: [{ classKey: 'yorktown_cv', name: 'ヨークタウン' }] };
  const wFleet1935 = api.airWarningRangeNm('fleet', warnFleet28, { eraYear: 1935, phase: 'day' });
  globalThis.SolomonShips?.setEraYear?.(1942); // 艦載電探の年代ゲートを同期
  const wFleet1942 = api.airWarningRangeNm('fleet', warnFleet28, { eraYear: 1942, phase: 'day' });
  globalThis.SolomonShips?.setEraYear?.(1935);
  const patrol28 = api.hasPatrolAirNear(
    [{ mission: 'recon', status: 'outbound', squadrons: { e13a: 1 }, owner: 'JP', lat: 35.5, lon: 140 },
     { mission: 'strike', status: 'outbound', squadrons: { b5n: 9 }, owner: 'JP', lat: 35.1, lon: 140 }], 'JP', warnBase28);
  const patrolReturn28 = api.hasPatrolAirNear(
    [{ mission: 'recon', status: 'returning', squadrons: { e13a: 1 }, owner: 'JP', lat: 35.5, lon: 140 },
     null], 'JP', warnBase28);
  const wNight28 = api.airWarningRangeNm('base', warnBase28, { eraYear: 1935, phase: 'night' });
  const wWatch28 = api.airWarningRangeNm('base',
    { id: 'ww28', owner: 'JP', lat: 35, lon: 140, airType: 'watchtower', airbaseLv: 3,
      facilities: { radar: { lv: 3 } } }, { eraYear: 1935, phase: 'day' });
  const wSub28 = api.airWarningRangeNm('fleet',
    { id: 'ws28', owner: 'JP', lat: 35, lon: 140, type: 'SS', subDepth: 'deep',
      ships: [{ classKey: 'i121', name: '伊121' }] }, { eraYear: 1944, phase: 'day' });
  check('警戒圏分離: 1935年目視は狭く電探・CIC・哨戒機で広がる',
    w1935 < w1944vis && w1944vis < w1942radar && w1942radar < w1944cic
    && wCicNoRadar - w1944vis === 15
    && wFleet1935 <= 50 && wFleet1942 > wFleet1935 + 30 && patrol28
    && !patrolReturn28 && wNight28 <= 25 && wWatch28 < w1935 && wSub28 === 0
    && w1944cic <= 145
    && tacAi28.includes('airWarningRangeNm') && airSo28.includes('airWarningRangeNm'),
    JSON.stringify({ w1935, w1944vis, w1942radar, w1944cic, wCicNoRadar,
      wFleet1935, wFleet1942, patrol28 }));
} catch (e) { check('真値漏れ残課題回帰', false, e.stack); }

// AI細部5件（2026-12-26）: 港1→2枠予約・資材航路、特設艦艇/AO造船、
// 大改装レーン、AI洋上給油、燃料会計統一の回帰
console.log('[AI細部5件] 回帰');
try {
  const ai1226 = globalThis.SolomonStrategicAI;
  const hist1226 = globalThis.SolomonHistorical;
  const econ1226 = globalThis.SolomonStrategicEconomy;
  const logi1226 = globalThis.SolomonLogistics;
  const ships1226 = globalThis.SolomonShips;
  const wx1226 = globalThis.SolomonWeather;
  wx1226.setDate(1, 15, 1938, 12345); // 好天（16N/144Eで移送倍率1）
  const mkState1226 = (year) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'US');
    hist1226.ensureHistoricalSystems(st);
    st.eraYear = year;
    return st;
  };
  const rich1226 = (st) => st.bases.forEach((b) => {
    b.iron = 99999; b.cement = 99999; b.heavyOil = 99999; b.ammo = 99999;
    b.machineTools = 9999; b.manpower = 9999999; b.skilled = 999999;
  });
  const mkFleet1226 = (st, owner, id, classKey, n, extra = {}) => {
    const base = st.bases.find((b) => b.owner === owner) || st.bases[0];
    const fleet = { id, name: id, short: id, owner, type: 'DD',
      formation: 'double_column', lat: base.lat, lon: base.lon,
      dockedBaseId: base.id, speedMode: 'cruise', radioSilence: true,
      fuel: 1000, maxFuel: 1200, baseFuelPerHour: 8, maxShips: 20,
      waypoints: [], cargoLoad: {}, troopLoad: [],
      ships: Array.from({ length: n }, (_, i) => ({ name: `${id}_${i}`,
        classKey, mods: [], airUnits: {} })), ...extra };
    st.fleets.push(fleet);
    return fleet;
  };
  const doctrine1226 = { desiredFleetCount: 6, mobilizationYear: 1937,
    shipPriority: ['CV', 'BB', 'CA', 'CL', 'DD', 'DE', 'PB', 'SS', 'TP'] };

  // 1a. 港枠予約: 資材不足のみの港候補がある間、飛行場拡張は同時1件まで
  {
    const setupIndustry = (tinCement, runningAir) => {
      const st = mkState1226(1940);
      const tin = st.bases.find((b) => b.id === 'tinian');
      const air = st.bases.find((b) => b.owner === 'JP' && (b.portLv || 0) === 2
        && (b.airbaseLv || 0) === 1 && (b.maxAirbaseLv || 0) >= 2);
      st.bases.forEach((b) => {
        if (b.owner === 'JP' && b !== tin && b !== air) b.owner = 'NEUTRAL';
      });
      Object.assign(tin, { cement: tinCement, iron: 500, ammo: 500, food: 500 });
      Object.assign(air, { cement: 5000, iron: 5000, ammo: 500, food: 500 });
      if (!(air.groundUnits || []).some((u) => u.owner === 'JP')) {
        air.groundUnits = [{ id: 'g1226', owner: 'JP', manpower: 1000,
          marching: false, equipment: {} }];
      }
      st.facilityQueue = runningAir ? [{ id: 'run_air1226', owner: 'JP',
        kind: 'baseExpansion', expansionKind: 'airfield',
        baseId: 'somewhere_else', daysLeft: 100 }] : [];
      ai1226.runAiIndustry(st, 'JP', 1940, []);
      return st.facilityQueue.filter((q) => q.kind === 'baseExpansion');
    };
    const reserved = setupIndustry(100, true);
    check('AI港1→2: 資材不足のみの港候補で飛行場拡張2件目を予約ブロック',
      reserved.length === 1 && reserved[0].id === 'run_air1226',
      JSON.stringify(reserved.map((q) => [q.expansionKind, q.baseId])));
    const firstAir = setupIndustry(100, false);
    check('AI港1→2: 飛行場拡張1件目は従来どおり開始できる',
      firstAir.length === 1 && firstAir[0].expansionKind === 'airfield',
      JSON.stringify(firstAir.map((q) => [q.expansionKind, q.baseId])));
    const portStarts = setupIndustry(500, true);
    check('AI港1→2: 資材が揃えば予約枠で港拡張を開始できる',
      portStarts.some((q) => q.expansionKind === 'port' && q.baseId === 'tinian'),
      JSON.stringify(portStarts.map((q) => [q.expansionKind, q.baseId])));
  }

  // 1b. 港資材航路: 通常需要門以下でも守備ある港Lv1へ航路、無守備は対象外
  {
    const setupRoute = (guarded) => {
      const st = mkState1226(1940);
      st.autoConvoys = [];
      st.bases.forEach((b) => {
        if (b.owner === 'JP') {
          b.cement = Math.max(b.cement || 0, 1000);
          b.iron = Math.max(b.iron || 0, 1000);
          b.ammo = Math.max(b.ammo || 0, 600);
          b.food = Math.max(b.food || 0, 600);
        }
      });
      const tin = st.bases.find((b) => b.id === 'tinian');
      tin.cement = 100; tin.iron = 500;
      if (!guarded) { tin.groundUnits = []; tin.airUnits = {}; }
      const need = ai1226.aiFrontPortNeed(st, tin);
      const mat = ai1226.aiPortExpansionMaterialNeed(st, tin);
      const tokyo = st.bases.find((b) => b.id === 'tokyo');
      for (let i = 1; i <= 3; i++) {
        st.fleets.push({ id: `jp_wait_tp1226_${i}`, name: `待機輸送${i}`,
          short: `待機${i}`, owner: 'JP', type: 'TP',
          formation: 'double_column', lat: tokyo.lat, lon: tokyo.lon,
          dockedBaseId: 'tokyo', speedMode: 'cruise', radioSilence: true,
          fuel: 1000, maxFuel: 1200, baseFuelPerHour: 8, maxShips: 20,
          waypoints: [], cargoLoad: {}, troopLoad: [],
          ships: [{ name: `待機輸送船${i}号`, classKey: 'tp_transport',
            mods: [], airUnits: {} }] });
      }
      ai1226.runAiTransportAssignment(st, 'JP', false);
      return { st, need, mat };
    };
    const guarded = setupRoute(true);
    check('AI港1→2: 需要門以下でも港資材不足で航路候補化し新設する',
      guarded.need <= 320 && guarded.mat > 0
      && guarded.st.autoConvoys.some((r) => r.owner === 'JP'
        && r.toBaseId === 'tinian'),
      JSON.stringify({ need: guarded.need, mat: guarded.mat,
        routes: guarded.st.autoConvoys.map((r) => r.toBaseId) }));
    const unguarded = setupRoute(false);
    check('AI港1→2: 無守備・無航空の小拠点は資材需要の対象外',
      unguarded.mat === 0
      && !unguarded.st.autoConvoys.some((r) => r.toBaseId === 'tinian'),
      JSON.stringify({ mat: unguarded.mat,
        routes: unguarded.st.autoConvoys.map((r) => r.toBaseId) }));
  }

  // 2. 特設艦艇・AO造船
  {
    const setupBuild = (year) => {
      const st = mkState1226(year);
      st.buildQueue = [];
      rich1226(st);
      return st;
    };
    const added1226 = (st, side) => st.buildQueue
      .filter((q) => q.owner === side).map((q) => q.classKey);
    // 総艦数上限でもPB目標未満ならPB着工だけ例外
    let st = setupBuild(1942);
    st.fleets = st.fleets.filter((f) => f.owner !== 'JP');
    mkFleet1226(st, 'JP', 'fill_dd1226', 'kagero_dd', 55);
    mkFleet1226(st, 'JP', 'fill_ao1226', 'ao_high_speed', 1);
    ai1226.runAiShipbuilding(st, 'JP', doctrine1226, true);
    const pbJobs = added1226(st, 'JP');
    check('AI特設: 総艦数上限でもPB目標未満ならPB着工が例外許可される',
      pbJobs.length > 0
      && pbJobs.every((k) => ships1226.SHIP_CLASSES[k]?.role === 'PB')
      && pbJobs.some((k) => ['aux_gunboat', 'aux_subchaser'].includes(k)),
      pbJobs.join(','));
    // PB目標到達＋AO保有ありなら上限で追加着工しない
    st = setupBuild(1942);
    st.fleets = st.fleets.filter((f) => f.owner !== 'JP');
    mkFleet1226(st, 'JP', 'fill_dd1226', 'kagero_dd', 50);
    mkFleet1226(st, 'JP', 'fill_pb1226', 'aux_gunboat', 12);
    mkFleet1226(st, 'JP', 'fill_ao1226', 'ao_high_speed', 1);
    ai1226.runAiShipbuilding(st, 'JP', doctrine1226, true);
    check('AI特設: PB目標到達後は上限例外で追加着工しない',
      added1226(st, 'JP').length === 0, added1226(st, 'JP').join(','));
    // AO保有0・交戦中は上限でもAO1隻だけ例外
    st = setupBuild(1942);
    st.fleets = st.fleets.filter((f) => f.owner !== 'JP');
    mkFleet1226(st, 'JP', 'fill_dd1226', 'kagero_dd', 50);
    mkFleet1226(st, 'JP', 'fill_pb1226', 'aux_gunboat', 12);
    ai1226.runAiShipbuilding(st, 'JP', doctrine1226, true);
    check('AI特設: AO保有0・交戦中は上限でもAO着工が例外許可される',
      added1226(st, 'JP').length === 1
      && ships1226.SHIP_CLASSES[added1226(st, 'JP')[0]]?.role === 'AO',
      added1226(st, 'JP').join(','));
    // 河川優先: 河川正面では特設より河川艦艇が先
    st = setupBuild(1937);
    st.eraMonth = 7;
    hist1226.setPair(st, 'SU', 'MAN',
      { war: true, alignment: 'hostile', relation: -100 });
    const amur = st.fleets.find((f) => f.id === 'su_1935_amur');
    st.fleets = [amur];
    ai1226.runAiShipbuilding(st, 'SU', doctrine1226, true);
    check('AI特設: 河川目標未充足では河川艦艇が特設ボーナスより優先',
      added1226(st, 'SU').length > 0
      && ships1226.SHIP_CLASSES[added1226(st, 'SU')[0]]?.riverine === true,
      added1226(st, 'SU').join(','));
    // 船腹下限: 下限を切る特設起工はしない（非特設PBへ回る）
    st = setupBuild(1938);
    st.fleets = st.fleets.filter((f) => f.owner !== 'JP');
    mkFleet1226(st, 'JP', 'river1226', 'seta_gunboat', 8);
    mkFleet1226(st, 'JP', 'fill_dd1226', 'kagero_dd', 40);
    mkFleet1226(st, 'JP', 'fill_ao1226', 'ao_high_speed', 1);
    st.historical.shipping.JP.cargo = hist1226.SHIPPING_BASE.JP.cargo * 0.25 + 100;
    ai1226.runAiShipbuilding(st, 'JP', doctrine1226, false);
    check('AI特設: 船腹下限を切る場合は特設艦艇を起工しない',
      added1226(st, 'JP').length > 0
      && !added1226(st, 'JP').some((k) => ['aux_gunboat', 'aux_subchaser'].includes(k)),
      added1226(st, 'JP').join(','));
    // 満州国制限: 特設駆潜艇はカタログに無く起工されない
    st = setupBuild(1938);
    const manCat = world.getAvailableBuildCatalog(st, 'MAN').map((c) => c.classKey);
    st.fleets = st.fleets.filter((f) => f.owner !== 'MAN');
    st.bases.find((b) => b.id === 'dalian').owner = 'MAN';
    ai1226.runAiShipbuilding(st, 'MAN',
      { desiredFleetCount: 2, mobilizationYear: 1939,
        shipPriority: ['PB', 'TP', 'DD'] }, false);
    check('AI特設: 満州国は特設駆潜艇を建造できない（共有範囲維持）',
      !manCat.includes('aux_subchaser')
      && !added1226(st, 'MAN').includes('aux_subchaser'),
      JSON.stringify({ manCat, jobs: added1226(st, 'MAN') }));
    // 英国AOは現地建造でなく本土オフマップ枠
    st = setupBuild(1942);
    st.fleets = st.fleets.filter((f) => f.owner !== 'UK');
    mkFleet1226(st, 'UK', 'fill_dd1226', 'uk_tribal_dd', 70);
    mkFleet1226(st, 'UK', 'fill_pb1226', 'rin_sloop', 12);
    mkFleet1226(st, 'UK', 'fill_emp1226', 'uk_empire_tp', 2);
    ai1226.runAiShipbuilding(st, 'UK', doctrine1226, true);
    check('AI特設: 英国AOは上限例外でも本土オフマップ枠で起工する',
      (st.ukOffmap?.queue || []).some((q) => q.kind === 'ship'
        && ships1226.SHIP_CLASSES[q.classKey]?.role === 'AO')
      && !added1226(st, 'UK').some((k) => ships1226.SHIP_CLASSES[k]?.role === 'AO'),
      JSON.stringify({ offmap: (st.ukOffmap?.queue || []).map((q) => q.classKey),
        local: added1226(st, 'UK') }));
  }

  // 3. 大改装レーン
  {
    const st = mkState1226(1944);
    rich1226(st);
    st.factions.JP.unlockedTechs = [...(st.factions.JP.unlockedTechs || []),
      'jp_nav_shinano_conv', 'jp_nav_treaty_exit'];
    const tokyo = st.bases.find((b) => b.id === 'tokyo');
    const fleet = mkFleet1226(st, 'JP', 'refit1226', 'ise_bb', 1,
      { dockedBaseId: 'tokyo', lat: tokyo.lat, lon: tokyo.lon });
    fleet.ships = [
      { name: '伊勢', classKey: 'ise_bb', mods: [], airUnits: {} },
      { name: '千歳', classKey: 'chitose_cs', mods: [], airUnits: {} },
      { name: '球磨', classKey: 'kuma_cl', mods: [], airUnits: {} },
      { name: '大和', classKey: 'yamato_bb', mods: [], airUnits: {} },
      { name: '最上', classKey: 'mogami_cl', mods: [], airUnits: {} },
    ];
    st.fleets = st.fleets.filter((f) => f.owner !== 'JP' || f === fleet);
    const yamatoQuote = econ1226.quoteShipRefit(fleet.ships[3],
      'yamato_carrier_conversion', tokyo, st, { ownerSide: 'JP' });
    const caQuote = econ1226.quoteShipRefit(fleet.ships[4],
      'ca_20cm_refit', tokyo, st, { ownerSide: 'JP' });
    const r1 = ai1226.runAiShipRefits(st, 'JP', []);
    const large1 = fleet.ships.filter((s) => s.refitJob
      && s.refitJob.totalDays > 120 && s.refitJob.totalDays <= 360);
    const r2 = ai1226.runAiShipRefits(st, 'JP', []);
    const r3 = ai1226.runAiShipRefits(st, 'JP', []);
    const largeAll = fleet.ships.filter((s) => s.refitJob
      && s.refitJob.totalDays > 120 && s.refitJob.totalDays <= 360);
    // 2027-01-01: 戦前近代化レーン（最上型20.3cm換装）も同時1隻で、
    // 大改装レーンと合わせて全体同時2隻が上限
    check('大改装レーン: 121〜360日変換改装は同時1隻・戦前近代化レーンも同時1隻で全体2隻まで',
      r1 === 1 && large1.length === 1 && r2 === 1 && r3 === 0
      && largeAll.length === 2
      && fleet.ships.filter((s) => s.refitJob).length === 2,
      JSON.stringify(fleet.ships.map((s) => [s.name,
        s.refitJob?.presetKey, s.refitJob?.totalDays])));
    check('大改装レーン: 大和型空母化900日はAI自発対象外',
      yamatoQuote.ok && yamatoQuote.days === 900 && !fleet.ships[3].refitJob,
      JSON.stringify({ ok: yamatoQuote.ok, days: yamatoQuote.days }));
    check('戦前近代化レーン: ca_20cm_refitは実工期180日で判定されAI着工対象',
      caQuote.ok && caQuote.days === 180
      && fleet.ships[4].refitJob?.presetKey === 'ca_20cm_refit',
      JSON.stringify({ ok: caQuote.ok, days: caQuote.days,
        presetDays: ships1226.REFIT_PRESETS.ca_20cm_refit.days }));
  }

  // 4・5. 燃料会計統一とAI洋上給油
  {
    const mkShipFleet = (id, owner, fuel, cargoLoad, classKey, extra = {}) => ({
      id, name: id, short: id, owner, type: 'DD', formation: 'double_column',
      lat: 16, lon: 144, dockedBaseId: null, speedMode: 'cruise',
      radioSilence: true, fuel, maxFuel: 1000, baseFuelPerHour: 8,
      maxShips: 20, waypoints: [], cargoLoad, troopLoad: [],
      ships: [{ name: `${id}艦`, classKey, mods: [], airUnits: {} }], ...extra });
    // 燃料0＋積載燃料で移動消費できる（積載→艦隊燃料の順）
    const f0 = mkShipFleet('f0_1226', 'JP', 0, { heavyOil: 400 }, 'kagero_dd');
    const usable0 = logi1226.fleetUsableFuel(f0);
    const consumed0 = logi1226.consumeFleetUsableFuel(f0, 150);
    check('燃料会計: 艦隊燃料0でも積載燃料で航行消費できる',
      usable0.total === 400 && consumed0.fromCargo === 150
      && f0.fuel === 0 && f0.cargoLoad.heavyOil === 250,
      JSON.stringify({ usable0, consumed0, cargo: f0.cargoLoad }));
    // 幻の75%: タンク余剰は同一艦隊の使用可能燃料へ加算しない
    const fFull = mkShipFleet('ffull_1226', 'JP', 1000, {}, 'ao_high_speed');
    const usableFull = logi1226.fleetUsableFuel(fFull);
    const supplyFull = logi1226.getFleetAvailableOilerFuel(fFull);
    check('燃料会計: タンク余剰の二重計上なし（別艦隊余力のみ）',
      usableFull.total === 1000 && supplyFull.tankFuel === 750
      && supplyFull.cargoTotal === 0,
      JSON.stringify({ usableFull, supplyFull }));
    // 荒天中止域では積載分0
    const fStorm = mkShipFleet('fstorm_1226', 'JP', 100,
      { heavyOil: 400 }, 'kagero_dd');
    const usableStorm = logi1226.fleetUsableFuel(fStorm, { transferMul: 0.4 });
    logi1226.consumeFleetUsableFuel(fStorm, 50, { transferMul: 0.4 });
    check('燃料会計: 荒天中止域では積載燃料を使えない',
      usableStorm.total === 100 && usableStorm.weatherAbort === true
      && fStorm.fuel === 50 && fStorm.cargoLoad.heavyOil === 400,
      JSON.stringify({ usableStorm, fuel: fStorm.fuel,
        cargo: fStorm.cargoLoad }));
    // 航路見積もりと共通会計の一致
    const fRoute = mkShipFleet('froute_1226', 'JP', 0,
      { heavyOil: 400 }, 'kagero_dd');
    const stats = logi1226.calcFleetRouteStats(fRoute, [[16, 145]],
      { mode: 'tactical' });
    check('燃料会計: 航路見積もりが共通会計と一致する',
      stats.usableFuel === logi1226.fleetUsableFuel(fRoute).total
      && stats.cargoFuel === 400 && stats.outOfFuel === false,
      JSON.stringify(stats));
    // 戦略移動: 燃料0＋積載で実際に進み積載から引く
    const stMove = mkState1226(1938);
    const fMove = mkShipFleet('fmove_1226', 'JP', 0,
      { heavyOil: 400 }, 'kagero_dd', { waypoints: [[16, 146]] });
    econ1226.processFleetOpenSeaMovement(fMove, stMove, [], 'JP');
    check('燃料会計: 戦略移動は燃料0＋積載燃料で進み積載から消費する',
      fMove.lon > 144 && fMove.fuel === 0 && fMove.cargoLoad.heavyOil < 400,
      JSON.stringify({ lon: fMove.lon, fuel: fMove.fuel,
        cargo: fMove.cargoLoad }));
    // 戦術・委任移動の配線（共通ヘルパー使用）
    const tacSrc = fs.readFileSync(path.join(root, 'ui/tactical-app.js'), 'utf8');
    const transSrc = fs.readFileSync(
      path.join(root, 'game/tactical-transition.js'), 'utf8');
    const tacAiSrc = fs.readFileSync(
      path.join(root, 'game/tactical-ai.js'), 'utf8');
    const stratAiSrc = fs.readFileSync(
      path.join(root, 'game/strategic-ai.js'), 'utf8');
    check('燃料会計: 戦術・委任移動と詳細表示が共通会計へ寄っている',
      tacSrc.includes('consumeFleetUsableFuel')
      && tacSrc.includes('積載燃料')
      && transSrc.includes('consumeFleetUsableFuel')
      && tacAiSrc.includes('aiRefuelFromNearbyOiler')
      && stratAiSrc.includes('aiRefuelFromNearbyOiler'));
    // AI洋上給油: 45nm以内・閾値+0.10未満で給油、任務変更なし・25%上限
    const target = mkShipFleet('tgt_1226', 'JP', 300, {}, 'kagero_dd');
    const oiler = mkShipFleet('oil_1226', 'JP', 800,
      { heavyOil: 2000 }, 'ao_high_speed',
      { lon: 144.3, waypoints: [[17, 145]] });
    const refuel = logi1226.aiRefuelFromNearbyOiler(target, [target, oiler],
      { threshold: 0.35, budgetKey: 'test1226' });
    check('AI洋上給油: 近くの友軍給油艦隊から最大25%まで給油する',
      refuel.ok && refuel.transferred > 0 && refuel.transferred <= 250
      && target.fuel > 300
      && JSON.stringify(oiler.waypoints) === JSON.stringify([[17, 145]]),
      JSON.stringify({ refuel, fuel: target.fuel }));
    const far = mkShipFleet('far_1226', 'JP', 300, {}, 'kagero_dd');
    const farOiler = mkShipFleet('faroil_1226', 'JP', 800,
      { heavyOil: 2000 }, 'ao_high_speed', { lon: 146 });
    const farRes = logi1226.aiRefuelFromNearbyOiler(far, [far, farOiler],
      { threshold: 0.35, budgetKey: 'test1226far' });
    const enough = mkShipFleet('enough_1226', 'JP', 600, {}, 'kagero_dd');
    const enoughRes = logi1226.aiRefuelFromNearbyOiler(enough,
      [enough, oiler], { threshold: 0.35, budgetKey: 'test1226enough' });
    const river = mkShipFleet('river_1226', 'JP', 300, {}, 'seta_gunboat');
    const riverRes = logi1226.aiRefuelFromNearbyOiler(river, [river, oiler],
      { threshold: 0.35, budgetKey: 'test1226river' });
    check('AI洋上給油: 45nm超・燃料十分・河川艦艇は対象外',
      !farRes.ok && far.fuel === 300 && !enoughRes.ok && !riverRes.ok,
      JSON.stringify({ farRes, enoughRes, riverRes }));
    // セーブ往復で形式v3維持（積載燃料・給油予算キー込み）
    const stSave = mkState1226(1942);
    const saveFleet = mkShipFleet('save_1226', 'JP', 0,
      { heavyOil: 321 }, 'ao_high_speed');
    stSave.fleets.push(saveFleet);
    const raw = api.exportStrategicSaveData(stSave);
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const back = api.importStrategicSaveData(raw);
    const backFleet = back.fleets.find((f) => f.id === 'save_1226');
    check('AI細部: セーブ往復で形式v3と積載燃料が維持される',
      parsed.saveFormatVersion === 3 && back.saveFormatVersion === 3
      && backFleet && backFleet.cargoLoad.heavyOil === 321,
      JSON.stringify({ version: parsed.saveFormatVersion,
        cargo: backFleet?.cargoLoad }));
  }
} catch (e) { check('AI細部5件回帰', false, e.stack); }


try {
  // AI人間らしさ第1段階回帰（2026-12-27）
  const aiP = globalThis.SolomonStrategicAI;
  const stP = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stP.eraYear = 1942;
  const jpP = aiP.aiPersonality(stP, 'JP', { eraYear: 1942, scale: 1 });
  const usP = aiP.aiPersonality(stP, 'US', { eraYear: 1942, scale: 1 });
  const us44 = aiP.aiPersonality(stP, 'US', { eraYear: 1944, scale: 1 });
  const jp44 = aiP.aiPersonality(stP, 'JP', { eraYear: 1944, scale: 1 });
  const su42 = aiP.aiPersonality(stP, 'SU', { eraYear: 1942, scale: 1 });
  const su45 = aiP.aiPersonality(stP, 'SU', { eraYear: 1945, scale: 1 });
  check('AI個性: 日本は資源執着・維持固執・決戦が高く補給配慮が低い',
    jpP.resource === 0.85 && jpP.holdfast === 0.70 && jpP.decisive === 0.75
    && jpP.overconfidence === 0.60 && jpP.logisticsCare === -0.35 && jpP.reactionDelay === 0.9,
    JSON.stringify(jpP));
  check('AI個性: 年代変化（日本は本土防衛へ、米国・ソ連は反応が速くなる）',
    jp44.homeland > jpP.homeland && jp44.resource >= 0.8
    && us44.reactionDelay < usP.reactionDelay && us44.aggression > usP.aggression
    && su45.reactionDelay < su42.reactionDelay && su45.aggression > su42.aggression,
    JSON.stringify({ jp44, us44, su45 }));
  check('AI個性: 全陣営に13パラメータがあり学習速度を含む',
    ['JP','US','UK','NL','AU','CN','CCP','MAN','TH','DE','IT','SU','FR'].every((s) =>
      aiP.AI_PERSONALITY_KEYS.length === 13
      && aiP.AI_PERSONALITY_KEYS.every((k) => Number.isFinite(aiP.aiPersonality(stP, s, { scale: 1 })[k]))));
  // 委任・同盟スケーリング: 自軍側は偏差半分、同盟国は0.6倍
  const jpDelegated = aiP.aiPersonality(stP, 'JP', { eraYear: 1942 });
  check('AI個性: 委任側は偏差が半分に抑えられる',
    Math.abs(jpDelegated.resource - 0.425) < 1e-9 && jpDelegated.scale === 0.5,
    JSON.stringify(jpDelegated));
  // 推定の偏り: 過信する日本は敵を小さく、慎重な米国1942は大きく見る
  check('AI個性: 推定の偏りは過信で過小・慎重で過大になる',
    aiP.aiEstimateBiasMul(jpP) < 0.95 && aiP.aiEstimateBiasMul(usP) > 1.0
    && aiP.aiEstimateBiasMul(aiP.aiPersonality(stP, 'JP', { eraYear: 1942 })) > aiP.aiEstimateBiasMul(jpP),
    JSON.stringify({ jp: aiP.aiEstimateBiasMul(jpP), us: aiP.aiEstimateBiasMul(usP) }));
  // 重み付き選択: 近い候補では2番手も採り得て、圧倒的先頭では抽選しない
  const rngStateP = globalThis.SolomonRng.getState();
  globalThis.SolomonRng.setSeed(20261227);
  let secondPicked = 0;
  for (let i = 0; i < 200; i++) {
    const pick = aiP.aiWeightedPick([{ score: 100, id: 'a' }, { score: 92, id: 'b' }], jpP);
    if (pick.id === 'b') secondPicked++;
  }
  const dominant = aiP.aiWeightedPick([{ score: 1000, id: 'a' }, { score: 0, id: 'b' }], jpP);
  check('AI個性: 判断の揺れで2番手も採り得て、圧倒的先頭は確定する',
    secondPicked > 10 && secondPicked < 190 && dominant.id === 'a',
    `second=${secondPicked}/200`);
  // 反応遅延: 遅い国ほど判断が立つ割合が低い
  globalThis.SolomonRng.setSeed(20261228);
  const frP = aiP.aiPersonality(stP, 'FR', { eraYear: 1942, scale: 1 });
  let jpAct = 0, frAct = 0;
  for (let i = 0; i < 400; i++) { if (aiP.aiReactionGate(jpP)) jpAct++; }
  for (let i = 0; i < 400; i++) { if (aiP.aiReactionGate(frP)) frAct++; }
  check('AI個性: 反応遅延の大きい国ほど判断が遅れる',
    jpAct > frAct + 60, `JP=${jpAct}/400 FR=${frAct}/400`);
  globalThis.SolomonRng.setState(rngStateP);
  // 種別判定は公知の地理のみ（資源・象徴・本土）
  const singP = stP.bases.find((b) => b.id === 'singapore');
  const kindP = aiP.aiBaseKindWeights(singP, 'UK');
  check('AI個性: シンガポールは象徴拠点（資源産地ではない）として判定される',
    kindP.resource === 0 && kindP.prestige === 1, JSON.stringify(kindP));
  // 無効化フラグとセーブ往復（形式v3不変・旧セーブ互換）
  const stOff = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stOff.aiPersonalityDisabled = true;
  const neutralP = aiP.aiPersonality(stOff, 'US', { eraYear: 1942, scale: 1 });
  const rawP = api.exportStrategicSaveData(stOff);
  const backP = api.importStrategicSaveData(rawP);
  check('AI個性: 無効化で中立になりセーブ往復で形式v3が維持される',
    neutralP.resource === 0 && neutralP.reactionDelay === 0 && neutralP.scale === 0
    && backP.saveFormatVersion === 3 && backP.aiPersonalityDisabled === undefined
    && !rawP.includes('aiPersonalityDisabled')); // 比較専用フラグはセーブへ残さない
  // wikiに説明がある
  const wikiSrcP = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('AI個性: wikiに個性と判断ミスの説明がある',
    wikiSrcP.includes('ai-personality') && wikiSrcP.includes('資源地帯'));
  // 監査2026-12-27: 無効化・中立では揺れも遅延も残らない（乱数を消費しない）
  const rngBeforeNeutral = globalThis.SolomonRng.getState();
  const neutralPick = aiP.aiWeightedPick([{ score: 100, id: 'a' }, { score: 99, id: 'b' }], neutralP);
  const neutralGate = aiP.aiReactionGate(neutralP);
  check('AI個性監査: 無効化時は最善手で確定し反応遅延も乱数消費もない',
    neutralPick.id === 'a' && neutralGate === true
    && globalThis.SolomonRng.getState() === rngBeforeNeutral);
  // 監査2026-12-27: 年代アンカー（ソ連1944年は対日攻勢的にならない、日本1938年は資源執着が弱い）
  const su44 = aiP.aiPersonality(stP, 'SU', { eraYear: 1944, scale: 1 });
  const jp38 = aiP.aiPersonality(stP, 'JP', { eraYear: 1938, scale: 1 });
  const us38 = aiP.aiPersonality(stP, 'US', { eraYear: 1938, scale: 1 });
  check('AI個性監査: 年代アンカーで早期の対日攻勢化・南方資源過大評価を防ぐ',
    su44.aggression < 0 && su44.reactionDelay >= 2.4 && su45.aggression > 0.7
    && jp38.resource < jpP.resource && us38.aggression < 0,
    JSON.stringify({ su44, jp38, us38 }));
  // 監査2026-12-27: 資源リストの史実整合（未発見油田・非産地を除き、ビルマ油田を含む）
  const kindOf = (id) => aiP.aiBaseKindWeights(stP.bases.find((b) => b.id === id), 'JP');
  check('AI個性監査: 資源判定は真の産地に寄せ未発見油田の知識漏れがない',
    kindOf('yenangyaung').resource === 1 && kindOf('benxi').resource === 1
    && kindOf('tsitsihar').resource === 0 && kindOf('harbin').resource === 0
    && kindOf('batavia').resource === 1 && kindOf('batavia').prestige === 0
    && kindOf('jakarta').prestige === 1);
} catch (e) { check('AI人間らしさ第1段階回帰', false, e.stack); }

try {
  // AI人間らしさ第2段階回帰（2026-12-27）: 学習・戦訓接続・推定偏りの勝敗連動
  const aiL = globalThis.SolomonStrategicAI;
  const stL = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stL.eraYear = 1942; stL.currentTurn = 500;
  const jpBefore = aiL.aiPersonality(stL, 'JP', { eraYear: 1942, scale: 1 });
  // 失敗を重ねると慎重さ・補給配慮・連携が増え、過信・分散・反応遅延が減る
  for (let i = 0; i < 6; i++) aiL.recordAiLearning(stL, 'JP', 'failure', 1);
  const jpAfterFail = aiL.aiPersonality(stL, 'JP', { eraYear: 1942, scale: 1 });
  check('AI学習: 失敗で慎重さ・補給配慮・連携が増え過信と推定過小が和らぐ',
    jpAfterFail.caution > jpBefore.caution
    && jpAfterFail.logisticsCare > jpBefore.logisticsCare
    && jpAfterFail.coordination > jpBefore.coordination
    && jpAfterFail.overconfidence < jpBefore.overconfidence
    && jpAfterFail.dispersion < jpBefore.dispersion
    && jpAfterFail.reactionDelay < jpBefore.reactionDelay
    && aiL.aiEstimateBiasMul(jpAfterFail) > aiL.aiEstimateBiasMul(jpBefore),
    JSON.stringify({ before: jpBefore, after: jpAfterFail }));
  // 学習上限: 何度失敗しても補正は上限内・国らしさ（資源執着等）は残る
  for (let i = 0; i < 40; i++) aiL.recordAiLearning(stL, 'JP', 'failure', 2);
  const jpCapped = aiL.aiPersonality(stL, 'JP', { eraYear: 1942, scale: 1 });
  check('AI学習: 補正に上限があり国らしさが消えない',
    stL.aiLearning.JP.caution <= aiL.AI_LEARNING_CAPS.caution + 1e-9
    && stL.aiLearning.JP.logistics <= aiL.AI_LEARNING_CAPS.logistics + 1e-9
    && jpCapped.resource === 0.85 && jpCapped.holdfast === 0.70
    && jpCapped.logisticsCare < 0.1,
    JSON.stringify({ entry: stL.aiLearning.JP, p: jpCapped }));
  // 成功で勢いと過信が増え、推定は過小寄りになる
  const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stW.eraYear = 1942; stW.currentTurn = 500;
  const usBefore = aiL.aiPersonality(stW, 'US', { eraYear: 1942, scale: 1 });
  for (let i = 0; i < 6; i++) aiL.recordAiLearning(stW, 'US', 'success', 1);
  const usAfterWin = aiL.aiPersonality(stW, 'US', { eraYear: 1942, scale: 1 });
  check('AI学習: 成功で勢いと過信が増え推定が過小寄りになる',
    usAfterWin.learningMomentum > 0.3
    && usAfterWin.overconfidence > usBefore.overconfidence
    && aiL.aiEstimateBiasMul(usAfterWin) < aiL.aiEstimateBiasMul(usBefore),
    JSON.stringify({ before: usBefore, after: usAfterWin }));
  // 学習速度: 米国（速い）は満州国（遅い）より1回の失敗で大きく動く
  const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stS.eraYear = 1942; stS.currentTurn = 500;
  aiL.recordAiLearning(stS, 'US', 'failure', 1);
  aiL.recordAiLearning(stS, 'MAN', 'failure', 1);
  check('AI学習: 学習速度の高い国ほど経験で大きく動く',
    stS.aiLearning.US.caution > stS.aiLearning.MAN.caution * 1.5,
    JSON.stringify({ us: stS.aiLearning.US, man: stS.aiLearning.MAN }));
  // 戦訓接続と自軍損害の検出（初回は基準記録のみ、二重記録しない）
  const stD = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stD.eraYear = 1942; stD.currentTurn = 500;
  aiL.observeAiLearning(stD);
  const baseDoc = stD.aiLearning.US.seenDoctrines;
  stD.factions.US.unlockedDoctrines = [...(stD.factions.US.unlockedDoctrines || []), 'test_doc_1'];
  aiL.observeAiLearning(stD);
  const coordAfterDoc = stD.aiLearning.US.coordination;
  aiL.observeAiLearning(stD); // 再呼び出しで二重記録しない
  const coordNoDouble = stD.aiLearning.US.coordination;
  stD.sunkShipRecords = [...(stD.sunkShipRecords || []),
    { owner: 'US', ship: { classKey: 't2_tanker_ao' } }];
  aiL.observeAiLearning(stD);
  check('AI学習: 戦訓取得と自軍輸送船損失を検出して学び二重記録しない',
    coordAfterDoc > 0 && coordNoDouble === coordAfterDoc
    && stD.aiLearning.US.seenDoctrines === baseDoc + 1
    && stD.aiLearning.US.logistics > 0 && stD.aiLearning.US.losses >= 1,
    JSON.stringify(stD.aiLearning.US));
  // 委任側は学習補正も偏差スケーリングの内側で抑えられる
  const jpDelegatedLearned = aiL.aiPersonality(stL, 'JP', { eraYear: 1942 });
  check('AI学習: 委任側は学習による変化も敵側より小さい',
    Math.abs(jpDelegatedLearned.caution - jpBefore.caution * 0.5)
      < Math.abs(jpCapped.caution - jpBefore.caution),
    JSON.stringify({ delegated: jpDelegatedLearned, enemy: jpCapped }));
  // 時間経過で勢いは薄れる
  const stT = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stT.eraYear = 1942; stT.currentTurn = 500;
  for (let i = 0; i < 6; i++) aiL.recordAiLearning(stT, 'US', 'success', 1);
  const momNow = aiL.aiPersonality(stT, 'US', { eraYear: 1942, scale: 1 }).learningMomentum;
  stT.currentTurn = 500 + 120;
  const momLater = aiL.aiPersonality(stT, 'US', { eraYear: 1942, scale: 1 }).learningMomentum;
  check('AI学習: 直近の勝敗ほど効き古い勢いは薄れる',
    momLater < momNow * 0.4 && momLater > 0, `now=${momNow} later=${momLater}`);
  // セーブ往復で学習状態が残り形式v3不変・異常値は正規化される
  const rawL = api.exportStrategicSaveData(stL);
  const backL = api.importStrategicSaveData(rawL);
  check('AI学習: セーブ往復で学習状態が維持され形式v3が不変',
    backL.saveFormatVersion === 3
    && Math.abs(backL.aiLearning.JP.caution - stL.aiLearning.JP.caution) < 1e-9
    && backL.aiLearning.JP.losses === stL.aiLearning.JP.losses,
    JSON.stringify(backL.aiLearning?.JP));
  const wikiSrcL = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('AI学習: wikiに学習の説明がある', wikiSrcL.includes('経験からも学びます'));
  // 監査2026-12-27: 沈没学習の実経路（戦術抽出→沈没→書き戻し→観測）
  const ttL = globalThis.SolomonTacticalTransition;
  const stR = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stR.eraYear = 1942; stR.eraMonth = 8; stR.currentTurn = 500;
  globalThis.SolomonHistorical.setPair(stR, 'JP', 'US', { war: true, alignment: 'hostile', relation: -100 });
  const jpR = stR.fleets.find((f) => f.owner === 'JP' && f.type !== 'TP' && (f.ships || []).some((sh) => !sh.sunk));
  const usR = stR.fleets.find((f) => f.owner === 'US' && f.type !== 'TP' && (f.ships || []).filter((sh) => !sh.sunk).length >= 2);
  jpR.dockedBaseId = null; jpR.lat = 0; jpR.lon = 160; jpR.waypoints = [];
  usR.dockedBaseId = null; usR.lat = 0.5; usR.lon = 160.5; usR.waypoints = [];
  aiL.observeAiLearning(stR); // 基準記録
  const encR = ttL.detectEncounters(stR).find((e) => e.fleetIds.includes(jpR.id) && e.fleetIds.includes(usR.id));
  const tacR = ttL.extractEncounter(stR, encR);
  const tacUsR = tacR.fleets.find((f) => f.id === usR.id);
  tacUsR.ships[0].sunk = true;
  ttL.recordSunkShips(tacR, tacUsR);
  tacUsR.ships = tacUsR.ships.filter((sh) => !sh.sunk);
  ttL.applyOutcome(stR, tacR);
  aiL.observeAiLearning(stR);
  check('AI学習監査: 戦術沈没が台帳へ統合され損害学習が発火する',
    (stR.sunkShipRecords || []).some((r) => r.owner === 'US' && r.encounterId === encR.id)
    && stR.aiLearning.US.losses >= 1 && stR.aiLearning.US.caution > 0,
    JSON.stringify({ records: stR.sunkShipRecords, us: stR.aiLearning.US }));
  check('AI学習監査: 学習状態が戦術状態へ引き継がれる',
    Boolean(tacR.aiLearning) && tacR.aiLearningTurnBase === 500,
    JSON.stringify({ base: tacR.aiLearningTurnBase }));
  // 戦略側沈没（空襲・火災進行）の同期
  const ukFleetR = stR.fleets.find((f) => f.owner === 'UK' && (f.ships || []).some((sh) => !sh.sunk));
  ukFleetR.ships.find((sh) => !sh.sunk).sunk = true;
  aiL.observeAiLearning(stR);
  check('AI学習監査: 戦略側で沈んだ艦も台帳へ同期され学ぶ',
    (stR.sunkShipRecords || []).some((r) => r.owner === 'UK')
    && stR.aiLearning.UK.losses >= 1,
    JSON.stringify(stR.aiLearning.UK));
  // 部分エントリのNaN汚染・無効化バースト・戦訓再取得
  const stP2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stP2.eraYear = 1942; stP2.currentTurn = 500;
  stP2.aiLearning = { US: { caution: 0.1 } };
  aiL.recordAiLearning(stP2, 'US', 'failure', 1);
  check('AI学習監査: 部分エントリでもNaNにならない',
    Number.isFinite(stP2.aiLearning.US.logistics) && Number.isFinite(stP2.aiLearning.US.losses),
    JSON.stringify(stP2.aiLearning.US));
  aiL.observeAiLearning(stP2);
  const coordBase = stP2.aiLearning.US.coordination;
  stP2.factions.US.unlockedDoctrines = [...(stP2.factions.US.unlockedDoctrines || []), 'audit_doc'];
  aiL.observeAiLearning(stP2);
  const coordOnce = stP2.aiLearning.US.coordination;
  stP2.factions.US.unlockedDoctrines = stP2.factions.US.unlockedDoctrines.filter((k) => k !== 'audit_doc');
  aiL.observeAiLearning(stP2);
  stP2.factions.US.unlockedDoctrines = [...stP2.factions.US.unlockedDoctrines, 'audit_doc'];
  aiL.observeAiLearning(stP2);
  check('AI学習監査: 戦訓の再取得で二重に学ばない',
    coordOnce > coordBase && stP2.aiLearning.US.coordination === coordOnce,
    JSON.stringify(stP2.aiLearning.US));
  stP2.aiPersonalityDisabled = true;
  stP2.sunkShipRecords = [...(stP2.sunkShipRecords || []),
    { owner: 'US', ship: { name: '無効化中沈没', classKey: 'fletcher_dd' } }];
  aiL.observeAiLearning(stP2);
  const lossesDisabled = stP2.aiLearning.US.losses;
  delete stP2.aiPersonalityDisabled;
  aiL.observeAiLearning(stP2);
  check('AI学習監査: 無効化中の損害が再有効化で一括記録されない',
    stP2.aiLearning.US.losses === lossesDisabled,
    JSON.stringify(stP2.aiLearning.US));
  // 全滅侵攻艦隊の任務終了処理
  const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stA.eraYear = 1942; stA.currentTurn = 500;
  stA.fleets.push({ id: 'audit_dead_invasion', owner: 'US', short: '全滅侵攻部隊', type: 'TP',
    lat: 0, lon: 160, dockedBaseId: null, waypoints: [[1, 161]], fuel: 0, maxFuel: 1000,
    ships: [{ name: '沈没輸送船', classKey: 'us_requisitioned_tp', sunk: true }],
    aiInvasionTargetId: stA.bases.find((b) => b.owner === 'JP')?.id,
    aiInvasion: { targetId: stA.bases.find((b) => b.owner === 'JP')?.id, phase: 'sail', landedOnce: false },
    troopLoad: [{ manpower: 2000 }], cargoLoad: { ammo: 100 } });
  aiL.processStrategicAITurn(stA, []);
  const deadA = stA.fleets.find((f) => f.id === 'audit_dead_invasion');
  check('AI学習監査: 全滅侵攻は失敗学習・再準備期間・積載喪失になる',
    !deadA.aiInvasionTargetId && deadA.troopLoad.length === 0
    && (stA.aiInvasionCooldown.US || 0) > 500 && stA.aiLearning.US.losses >= 1,
    JSON.stringify({ dead: deadA, cooldown: stA.aiInvasionCooldown, us: stA.aiLearning.US }));
  // 任務中艦隊への給油（救援到着後に燃料が回復する）
  const stF = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stF.eraYear = 1942; stF.eraMonth = 1; stF.currentTurn = 501; // 米国艦隊運用の輪番ターン
  globalThis.SolomonHistorical.setPair(stF, 'JP', 'US', { war: true, alignment: 'hostile', relation: -100 });
  const invF = stF.fleets.find((f) => f.owner === 'US' && (f.ships || []).some((sh) => !sh.sunk));
  invF.dockedBaseId = null; invF.lat = 0; invF.lon = 160; invF.waypoints = [];
  invF.fuel = 0; invF.maxFuel = 1000; invF.cargoLoad = {};
  const jpBaseF = stF.bases.find((b) => b.owner === 'JP');
  invF.aiInvasionTargetId = jpBaseF.id;
  invF.aiInvasion = { targetId: jpBaseF.id, phase: 'sail', prepTurnsLeft: 0, launchedTurn: 501, landedOnce: false };
  const oilerShipF = globalThis.SolomonShips.ensureShipState({ name: '監査給油艦', classKey: 't2_tanker_ao' });
  stF.fleets.push({ id: 'audit_oiler', owner: 'US', short: '監査給油部隊', type: 'TP',
    lat: 0.1, lon: 160.1, dockedBaseId: null, waypoints: [], fuel: 1000, maxFuel: 1000,
    ammoPct: 100, waterPct: 100, ships: [oilerShipF], cargoLoad: { heavyOil: 2000 }, troopLoad: [] });
  aiL.processStrategicAITurn(stF, []);
  check('AI学習監査: 任務中の燃料切れ艦隊も給油を受けられる',
    invF.fuel > 0, `fuel=${invF.fuel}`);
} catch (e) { check('AI人間らしさ第2段階回帰', false, e.stack); }

try {
  // AI人間らしさ第3段階回帰（2026-12-27）: 疲労・士気・難易度NORMAL/EASY
  const aiC = globalThis.SolomonStrategicAI;
  const resKeysC = globalThis.SolomonConstants.RESOURCE_KEYS;
  const totResC = (st, side, k) => st.bases.filter((b) => b.owner === side)
    .reduce((a, b) => a + (b[k] || 0), 0);
  // 難易度: NORMALは従来どおり（初期スコア660）、EASYは初期資源+50%
  const stN = world.createStrategicScenarioState('long_1935_01_01', 'JP', 'NORMAL');
  const stE = world.createStrategicScenarioState('long_1935_01_01', 'JP', 'EASY');
  const stBad = world.createStrategicScenarioState('long_1935_01_01', 'JP', 'HARD');
  check('難易度: NORMALは従来どおりで初期スコア660・不正値はNORMAL',
    stN.difficulty === 'NORMAL' && stBad.difficulty === 'NORMAL'
    && globalThis.SolomonHistorical.strategicScore(stN, 'JP').total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */,
    JSON.stringify({ n: stN.difficulty, bad: stBad.difficulty }));
  check('難易度: EASYは自軍初期資源が約+50%で他陣営は不変・保管上限の超過は増えない',
    stE.difficulty === 'EASY'
    && resKeysC.every((k) => totResC(stE, 'JP', k) >= totResC(stN, 'JP', k) * 1.49)
    && resKeysC.every((k) => totResC(stE, 'US', k) === totResC(stN, 'US', k)),
    JSON.stringify(resKeysC.map((k) => [k, totResC(stN, 'JP', k), totResC(stE, 'JP', k)])));
  check('難易度: EASY初期スコアは備蓄分だけ上がる（678）',
    globalThis.SolomonHistorical.strategicScore(stE, 'JP').total === 678,
    JSON.stringify(globalThis.SolomonHistorical.strategicScore(stE, 'JP')));
  // 疲労: 作戦継続で上がり、帰投・休養で回復する
  const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stC.eraYear = 1942; stC.currentTurn = 500;
  globalThis.SolomonHistorical.setPair(stC, 'JP', 'US', { war: true, alignment: 'hostile', relation: -100 });
  stC.fleets.filter((f) => f.owner === 'US').forEach((f) => {
    f.dockedBaseId = null; f.waypoints = [[0, 160]];
    f.aiInvasionTargetId = stC.bases.find((b) => b.owner === 'JP')?.id;
  });
  aiC.observeAiCondition(stC); // 基準ターン
  for (let i = 0; i < 40; i++) { stC.currentTurn += 1; aiC.observeAiCondition(stC); }
  const fatigueBusy = stC.aiCondition.US.fatigue;
  const pBusy = aiC.aiPersonality(stC, 'US', { eraYear: 1942, scale: 1 });
  stC.fleets.filter((f) => f.owner === 'US').forEach((f) => {
    f.dockedBaseId = stC.bases.find((b) => b.owner === 'US')?.id;
    f.waypoints = []; f.aiInvasionTargetId = null;
  });
  for (let i = 0; i < 24; i++) { stC.currentTurn += 1; aiC.observeAiCondition(stC); }
  const fatigueRested = stC.aiCondition.US.fatigue;
  check('AI疲労: 長期作戦で溜まり帰投・休養で回復する',
    fatigueBusy > 0.7 && fatigueRested < fatigueBusy * 0.25,
    `busy=${fatigueBusy} rested=${fatigueRested}`);
  const stFresh = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stFresh.eraYear = 1942; stFresh.currentTurn = stC.currentTurn;
  const pFresh = aiC.aiPersonality(stFresh, 'US', { eraYear: 1942, scale: 1 });
  check('AI疲労: 反応遅延が増え連携が落ちる',
    pBusy.reactionDelay > pFresh.reactionDelay + 0.5
    && pBusy.coordination < pFresh.coordination
    && pBusy.fatigue > 0.7,
    JSON.stringify({ busy: pBusy, fresh: pFresh }));
  // 委任側は疲労の効きも抑えられる
  const pBusyDelegated = aiC.aiPersonality(stC, 'JP', { eraYear: 1942 });
  stC.aiCondition.JP = { fatigue: 1, morale: 0, lastTurn: stC.currentTurn, fatigueTurn: stC.currentTurn };
  const pJpTiredDelegated = aiC.aiPersonality(stC, 'JP', { eraYear: 1942 });
  const pJpTiredEnemy = aiC.aiPersonality(stC, 'JP', { eraYear: 1942, scale: 1 });
  check('AI疲労: 委任側は疲労による反応遅延も敵側より小さい',
    pJpTiredDelegated.fatigue === 0.5 && pJpTiredEnemy.fatigue === 1
    && pJpTiredDelegated.reactionDelay < pJpTiredEnemy.reactionDelay,
    JSON.stringify({ delegated: pJpTiredDelegated, enemy: pJpTiredEnemy, before: pBusyDelegated }));
  // 士気: 連勝で攻勢意欲が上がり、連敗・損害で下がり、時間で薄れる
  const stM = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stM.eraYear = 1942; stM.currentTurn = 500;
  const aggBase = aiC.aiPersonality(stM, 'US', { eraYear: 1942, scale: 1 }).aggression;
  for (let i = 0; i < 4; i++) aiC.recordAiLearning(stM, 'US', 'success', 1);
  const moraleUp = stM.aiCondition.US.morale;
  const aggUp = aiC.aiPersonality(stM, 'US', { eraYear: 1942, scale: 1 }).aggression;
  for (let i = 0; i < 8; i++) aiC.recordAiLearning(stM, 'US', 'failure', 1);
  const moraleDown = stM.aiCondition.US.morale;
  const aggDown = aiC.aiPersonality(stM, 'US', { eraYear: 1942, scale: 1 }).aggression;
  check('AI士気: 連勝で攻勢意欲が上がり連敗で下がる',
    moraleUp > 0.5 && aggUp > aggBase && moraleDown < -0.5 && aggDown < aggBase,
    JSON.stringify({ moraleUp, aggUp, moraleDown, aggDown, aggBase }));
  stM.currentTurn += 48;
  const moraleLater = aiC.aiPersonality(stM, 'US', { eraYear: 1942, scale: 1 }).morale;
  check('AI士気: 短期の勢いとして時間で薄れる（学習より速い）',
    Math.abs(moraleLater) < Math.abs(moraleDown) * 0.2,
    `down=${moraleDown} later=${moraleLater}`);
  // 二重記録しない: 観測を繰り返しても士気は勝敗分だけ
  const stM2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stM2.eraYear = 1942; stM2.currentTurn = 500;
  aiC.recordAiLearning(stM2, 'US', 'success', 1);
  const moraleOnce = stM2.aiCondition.US.morale;
  aiC.observeAiCondition(stM2); aiC.observeAiCondition(stM2);
  check('AI士気: 観測の繰り返しで二重に上がらない',
    stM2.aiCondition.US.morale === moraleOnce,
    `once=${moraleOnce} now=${stM2.aiCondition.US.morale}`);
  // セーブ往復: 難易度・疲労・士気が残り、旧セーブはNORMAL・平常
  const rawE = api.exportStrategicSaveData(stE);
  const backE = api.importStrategicSaveData(rawE);
  const rawOld = JSON.parse(api.exportStrategicSaveData(stN));
  delete rawOld.difficulty; delete rawOld.aiCondition;
  const backOld = api.importStrategicSaveData(JSON.stringify(rawOld));
  stC.difficulty = 'EASY';
  const backC = api.importStrategicSaveData(api.exportStrategicSaveData(stC));
  check('難易度・疲労士気: セーブ往復で維持され旧セーブはNORMAL・平常・形式v3不変',
    backE.difficulty === 'EASY' && backE.saveFormatVersion === 3
    && backOld.difficulty === 'NORMAL' && Object.keys(backOld.aiCondition).length === 0
    && backC.difficulty === 'EASY'
    && Math.abs(backC.aiCondition.US.fatigue - stC.aiCondition.US.fatigue) < 1e-9,
    JSON.stringify({ e: backE.difficulty, old: backOld.difficulty, c: backC.aiCondition?.US }));
  // 開始画面とwiki
  const stratHtmlC = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8');
  const wikiSrcC = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('難易度: 開始画面にNORMAL/EASY選択がありwikiに疲労・士気・難易度の説明がある',
    stratHtmlC.includes('data-difficulty="NORMAL"') && stratHtmlC.includes('data-difficulty="EASY"')
    && wikiSrcC.includes('疲労と士気') && wikiSrcC.includes('初期資源（15物資）が50%多い'));
} catch (e) { check('AI人間らしさ第3段階回帰', false, e.stack); }

try {
  // 1941〜44年配置AI検証回帰（2027-01-01）: 英豪テンポと防御側拠点喪失学習
  const aiE = globalThis.SolomonStrategicAI;
  const stE2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const uk41 = aiE.aiPersonality(stE2, 'UK', { eraYear: 1941, scale: 1 });
  const uk44 = aiE.aiPersonality(stE2, 'UK', { eraYear: 1944, scale: 1 });
  const us44b = aiE.aiPersonality(stE2, 'US', { eraYear: 1944, scale: 1 });
  const au41 = aiE.aiPersonality(stE2, 'AU', { eraYear: 1941, scale: 1 });
  const au44 = aiE.aiPersonality(stE2, 'AU', { eraYear: 1944, scale: 1 });
  check('AI年代: 英国は1941年防勢・遅延から1944年攻勢・連携へ移るが米国並みにはならない',
    uk41.aggression < 0 && uk41.reactionDelay === 2.0 && uk44.aggression > 0.25
    && uk44.reactionDelay === 1.0 && uk44.coordination > uk41.coordination
    && uk44.logisticsCare > uk41.logisticsCare && uk44.aggression < us44b.aggression,
    JSON.stringify({ uk41, uk44 }));
  check('AI年代: 豪州も1944年に攻勢・連携が上がる',
    au44.aggression > au41.aggression && au44.coordination > au41.coordination
    && au44.reactionDelay < au41.reactionDelay, JSON.stringify({ au41, au44 }));
  // 防御側拠点喪失: 初回は基準のみ、敵への移転で1回だけ失敗学習、同盟移転は無視
  const stB = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stB.eraYear = 1942;
  globalThis.SolomonHistorical.setPair(stB, 'UK', 'JP', { war: true, alignment: 'hostile', relation: -100 });
  aiE.observeAiLearning(stB);
  const ukLoss0 = stB.aiLearning.UK.losses;
  const sing = stB.bases.find((b) => b.id === 'singapore');
  sing.owner = 'JP';
  aiE.observeAiLearning(stB);
  const ukLoss1 = stB.aiLearning.UK.losses;
  aiE.observeAiLearning(stB); // 二重記録しない
  check('AI学習: 防御側拠点喪失を1回だけ失敗として学ぶ',
    ukLoss1 === ukLoss0 + 1 && stB.aiLearning.UK.losses === ukLoss1
    && stB.aiLearning.UK.caution > 0,
    JSON.stringify(stB.aiLearning.UK));
  const auBase = stB.bases.find((b) => b.owner === 'AU');
  const auLoss0 = stB.aiLearning.AU.losses;
  auBase.owner = 'UK'; // 同盟内移転は喪失に数えない
  aiE.observeAiLearning(stB);
  check('AI学習: 同盟内移転は拠点喪失に数えない',
    stB.aiLearning.AU.losses === auLoss0, JSON.stringify(stB.aiLearning.AU));
  // 手順習熟（鼠輸送・撤収・封鎖成功の受け皿）は勢いを上げない
  const stD2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  aiE.recordAiLearning(stD2, 'UK', 'doctrine', 0.4);
  check('AI学習: 手順習熟は連携・補給配慮だけを小さく上げ勢いを上げない',
    stD2.aiLearning.UK.coordination > 0 && stD2.aiLearning.UK.logistics > 0
    && stD2.aiLearning.UK.momentum === 0 && stD2.aiLearning.UK.wins === 0,
    JSON.stringify(stD2.aiLearning.UK));
  // 非交戦相手への移転は防御敗北に数えず、スナップショットは自軍分のみ
  const ukBase2 = stB.bases.find((b) => b.owner === 'UK');
  const ukLoss2 = stB.aiLearning.UK.losses;
  ukBase2.owner = 'SU';
  aiE.observeAiLearning(stB);
  check('AI学習: 非交戦相手への移転は拠点喪失に数えず保持は自軍分のみ',
    stB.aiLearning.UK.losses === ukLoss2
    && Object.values(stB.aiLearning.UK.seenBaseOwners).every((v) => v === 'UK'),
    JSON.stringify({ losses: stB.aiLearning.UK.losses, held: Object.keys(stB.aiLearning.UK.seenBaseOwners).length }));
} catch (e) { check('1941〜44年配置AI検証回帰', false, e.stack); }

try {
  // 米英AI侵攻停止欠陥 案A・案B回帰（2026-12-27）
  const aiF = globalThis.SolomonStrategicAI;
  const shipApiF = globalThis.SolomonShips;
  const mkShipF = (name, classKey) => shipApiF.ensureShipState({ name, classKey });
  // 案A: 同一港の単艦輸送船が護衛艦隊へ統合される（プレイヤーは対象外）
  const stMerge = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const singapore = stMerge.bases.find((b) => b.id === 'singapore');
  stMerge.fleets.push(
    { id: 'fix_escort', owner: 'UK', short: '検証護衛隊', type: 'DD',
      lat: singapore.lat, lon: singapore.lon, dockedBaseId: singapore.id, waypoints: [],
      fuel: 1500, maxFuel: 1500, ammoPct: 100, waterPct: 100,
      ships: [mkShipF('検証護衛1', 'uk_tribal_dd'), mkShipF('検証護衛2', 'uk_tribal_dd')],
      troopLoad: [], cargoLoad: {} },
    { id: 'fix_single_tp', owner: 'UK', short: '検証単艦輸送船', type: 'TP',
      lat: singapore.lat, lon: singapore.lon, dockedBaseId: singapore.id, waypoints: [],
      fuel: 800, maxFuel: 800, ammoPct: 100, waterPct: 100,
      ships: [mkShipF('検証輸送船', 'uk_empire_tp')], troopLoad: [], cargoLoad: {} });
  const mergedCount = aiF.mergeDockedSingleTransports(stMerge, 'UK');
  const hostF = stMerge.fleets.find((f) => (f.ships || [])
    .some((sh) => sh.name === '検証輸送船'));
  check('侵攻編成: 同一港の単艦輸送船が護衛艦隊へ統合される',
    mergedCount >= 1 && !stMerge.fleets.some((f) => f.id === 'fix_single_tp')
    && hostF && hostF.id !== 'fix_single_tp'
    && (hostF.ships || []).some((sh) => !sh.sunk
      && ['DD', 'CL', 'CA', 'BB'].includes(shipApiF.SHIP_CLASSES[sh.classKey]?.role)),
    JSON.stringify({ mergedCount, host: hostF?.id }));
  check('侵攻編成: プレイヤー艦隊は自動統合されない',
    aiF.mergeDockedSingleTransports(stMerge, 'JP') === 0);
  // 案A: 別港の輸送船と護衛艦隊は部隊のある港へ合流回航する
  const stRendezvous = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const calcutta = stRendezvous.bases.find((b) => b.id === 'calcutta');
  const singaporeR = stRendezvous.bases.find((b) => b.id === 'singapore');
  const rendezvousTp = { id: 'fix_rendezvous_tp', owner: 'UK', short: '検証回航輸送船', type: 'TP',
    lat: calcutta.lat, lon: calcutta.lon, dockedBaseId: calcutta.id, waypoints: [],
    fuel: 3000, maxFuel: 3000, ammoPct: 100, waterPct: 100,
    ships: [mkShipF('検証回航輸送船', 'uk_empire_tp')], troopLoad: [], cargoLoad: {} };
  stRendezvous.fleets.push(
    { id: 'fix_rendezvous_escort', owner: 'UK', short: '検証回航護衛隊', type: 'DD',
      lat: singaporeR.lat, lon: singaporeR.lon, dockedBaseId: singaporeR.id, waypoints: [],
      fuel: 1500, maxFuel: 1500, ammoPct: 100, waterPct: 100,
      ships: [mkShipF('検証回航護衛1', 'uk_tribal_dd'), mkShipF('検証回航護衛2', 'uk_tribal_dd')],
      troopLoad: [], cargoLoad: {} },
    rendezvousTp);
  aiF.mergeDockedSingleTransports(stRendezvous, 'UK', { rendezvous: true });
  check('侵攻編成: 別港の単艦輸送船は部隊と護衛のある港へ合流回航する',
    Boolean(rendezvousTp.aiTransportRendezvousBaseId)
    && !rendezvousTp.dockedBaseId && rendezvousTp.waypoints.length > 0,
    JSON.stringify({ dest: rendezvousTp.aiTransportRendezvousBaseId,
      wp: rendezvousTp.waypoints.length }));
  // 案B: 港近くで未停泊・任務なしの艦隊は入港し積載部隊を降ろす
  const stDock = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const manila = stDock.bases.find((b) => b.id === 'manila');
  const returnFleet = { id: 'fix_return', owner: 'US', short: '検証帰投隊', type: 'DD',
    lat: manila.lat + 0.1, lon: manila.lon, dockedBaseId: null, waypoints: [],
    fuel: 900, maxFuel: 1000, ammoPct: 90, waterPct: 100,
    ships: [mkShipF('検証帰投艦', 'fletcher_dd')],
    troopLoad: [{ id: 'fix_unit', name: '検証帰投部隊', owner: 'US', manpower: 500, equipment: {} }],
    cargoLoad: {} };
  stDock.fleets.push(returnFleet);
  const dockedCount = aiF.autoDockNearbyAiFleets(stDock, 'US');
  check('侵攻編成: 帰投艦隊は味方港へ入港し部隊を降ろして候補へ戻る',
    dockedCount >= 1 && returnFleet.dockedBaseId === manila.id
    && (manila.groundUnits || []).some((u) => u.name === '検証帰投部隊'),
    JSON.stringify({ dockedCount, docked: returnFleet.dockedBaseId }));
  // 案A: 燃料・修理ゲート（低燃料・修理中では出撃せず、整えば出撃する）
  const setupGate = (fuel, repair) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'SU');
    st.aiPersonalityDisabled = true; st.currentTurn = 100; st.eraYear = 1935; st.eraMonth = 1;
    globalThis.SolomonHistorical.setPair(st, 'JP', 'UK',
      { war: true, alignment: 'hostile', relation: -100 });
    const home = st.bases.find((b) => b.id === 'takao_tw');
    home.groundUnits = [...(home.groundUnits || []),
      { id: 'fix_gate_unit', name: '検証派遣部隊', owner: 'JP', manpower: 30000, equipment: {}, orgPct: 100 }];
    st.fleets = st.fleets.filter((f) => f.owner !== 'JP');
    const ships = [mkShipF('検証駆逐1', 'kagero_dd'), mkShipF('検証駆逐2', 'kagero_dd'),
      mkShipF('検証輸送1', 'jp_requisitioned_tp'), mkShipF('検証輸送2', 'jp_requisitioned_tp'),
      mkShipF('検証輸送3', 'jp_requisitioned_tp'), mkShipF('検証輸送4', 'jp_requisitioned_tp')];
    if (repair) ships[0].repairJob = { daysLeft: 10, totalDays: 10 };
    const fleet = { id: 'fix_gate_fleet', owner: 'JP', short: '検証侵攻隊', type: 'DD',
      lat: home.lat, lon: home.lon, dockedBaseId: home.id, waypoints: [],
      fuel, maxFuel: 2000, ammoPct: 100, waterPct: 100, ships, troopLoad: [], cargoLoad: {} };
    st.fleets.push(fleet);
    aiF.runAiInvasion(st, 'JP', 1935, 1, []);
    return fleet.aiInvasionTargetId || null;
  };
  check('侵攻編成: 燃料50%未満・修理中では新規侵攻に出ず、整えば出撃する',
    setupGate(100, false) === null && setupGate(2000, true) === null
    && setupGate(2000, false) !== null);
  // 案A: 燃料0作戦は期限付きで中止され同時1作戦枠を塞ぎ続けない
  const stFuel0 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stFuel0.currentTurn = 500; stFuel0.eraYear = 1942; stFuel0.eraMonth = 1;
  globalThis.SolomonHistorical.setPair(stFuel0, 'JP', 'US',
    { war: true, alignment: 'hostile', relation: -100 });
  const jpTarget = stFuel0.bases.find((b) => b.owner === 'JP' && b.portLv >= 2);
  const stuckFleet = { id: 'fix_stuck', owner: 'US', short: '検証滞留隊', type: 'TP',
    lat: 0, lon: 160, dockedBaseId: null, waypoints: [[1, 161]],
    fuel: 0, maxFuel: 1000, ammoPct: 80, waterPct: 100,
    ships: [mkShipF('検証滞留輸送船', 'us_requisitioned_tp')],
    troopLoad: [{ id: 'fix_stuck_unit', name: '検証滞留部隊', owner: 'US', manpower: 1000, equipment: {} }],
    cargoLoad: {}, aiInvasionTargetId: jpTarget.id,
    aiInvasion: { targetId: jpTarget.id, phase: 'sail', prepTurnsLeft: 0,
      launchedTurn: 480, landedOnce: false, fuelEmptySinceTurn: 494 } };
  stFuel0.fleets.push(stuckFleet);
  aiF.runAiInvasion(stFuel0, 'US', 1942, 1, []);
  check('侵攻編成: 燃料0作戦は6ターンで中止され帰投航路が設定される',
    !stuckFleet.aiInvasionTargetId && (stFuel0.aiInvasionCooldown.US || 0) > 500
    && (stuckFleet.waypoints?.length > 0 || stuckFleet.dockedBaseId),
    JSON.stringify({ target: stuckFleet.aiInvasionTargetId,
      cooldown: stFuel0.aiInvasionCooldown.US, wp: stuckFleet.waypoints?.length }));
  // 案B: 作戦完了時は占領地の港へ入港し残存部隊を降ろす
  const stDone = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stDone.currentTurn = 500; stDone.eraYear = 1942; stDone.eraMonth = 1;
  const captured = stDone.bases.find((b) => b.id === 'hong_kong');
  captured.owner = 'UK';
  const doneFleet = { id: 'fix_done', owner: 'UK', short: '検証完了隊', type: 'DD',
    lat: captured.lat, lon: captured.lon, dockedBaseId: null, waypoints: [],
    fuel: 900, maxFuel: 1000, ammoPct: 80, waterPct: 100,
    ships: [mkShipF('検証完了艦', 'uk_tribal_dd')],
    troopLoad: [{ id: 'fix_done_unit', name: '検証残存部隊', owner: 'UK', manpower: 400, equipment: {} }],
    cargoLoad: {}, aiInvasionTargetId: captured.id,
    aiInvasion: { targetId: captured.id, phase: 'land', prepTurnsLeft: 0,
      launchedTurn: 490, landedOnce: true } };
  stDone.fleets.push(doneFleet);
  aiF.runAiInvasion(stDone, 'UK', 1942, 1, []);
  check('侵攻編成: 作戦完了後は占領地の港へ入港し残存部隊を降ろす',
    !doneFleet.aiInvasionTargetId && doneFleet.dockedBaseId === captured.id
    && (captured.groundUnits || []).some((u) => u.name === '検証残存部隊'),
    JSON.stringify({ docked: doneFleet.dockedBaseId }));
  // wiki
  const wikiSrcF = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('侵攻編成: wikiに輸送船編入・燃料ゲート・帰投入港の説明がある',
    wikiSrcF.includes('単艦の輸送船を護衛艦隊へ編入')
    && wikiSrcF.includes('燃料が半分未満'));
} catch (e) { check('米英AI侵攻停止欠陥 案A・案B回帰', false, e.stack); }



// 諜報戦第4段階「細部」回帰（2026-12-28）
try {
  const intelApi4 = global.SolomonIntelligence;
  const st4 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelApi4.ensureIntelligence(st4);
  check('諜報第4段階: 1935年初期は豪のみ監視網骨格Lv1・英日米は未整備',
    st4.intelligence.watchNet.AU.level === 1 && st4.intelligence.watchNet.UK.level === 0
    && st4.intelligence.watchNet.JP.level === 0 && st4.intelligence.watchNet.US.level === 0,
    JSON.stringify(st4.intelligence.watchNet));
  const rWatchEarly = intelApi4.buildWatchNetwork(st4, 'JP');
  check('諜報第4段階: 日本の哨戒線は1935年には整備できない（開戦前後の動員が前提）',
    !rWatchEarly.ok, JSON.stringify(rWatchEarly));
  st4.eraYear = 1941; st4.eraMonth = 12;
  const rWatch = intelApi4.buildWatchNetwork(st4, 'JP');
  check('諜報第4段階: 1941年12月に特設監視艇の整備を開始できる',
    rWatch.ok && st4.intelligence.watchNet.JP.buildingUntilTurn > st4.currentTurn,
    JSON.stringify(rWatch));
  st4.currentTurn = st4.intelligence.watchNet.JP.buildingUntilTurn;
  intelApi4.processIntelligenceTurn(st4, [], 'JP');
  check('諜報第4段階: 整備完了で監視網Lv1になる',
    st4.intelligence.watchNet.JP.level === 1, JSON.stringify(st4.intelligence.watchNet.JP));
  check('諜報第4段階: 通報遅延は監視網Lvで短くなる',
    intelApi4.watchReportDelayHours('JP', 1942, 1, 100) > 0
    && intelApi4.watchReportDelayHours('JP', 1935, 1, 100) > intelApi4.watchReportDelayHours('JP', 1942, 1, 100)
    && intelApi4.watchReportDelayHours('JP', 1942, 1, 900) > intelApi4.watchReportDelayHours('JP', 1942, 1, 100));
  // 方位測定局: 主要拠点に初期配置、建設で増設
  const dfInit = st4.bases.filter((b) => (b.facilities?.df?.lv || 0) > 0);
  check('諜報第4段階: 方位測定局が年代・所有者条件で初期配置される（1935年は日英のみ）',
    dfInit.length >= 4 && dfInit.every((b) => ['JP', 'UK'].includes(b.owner))
    && dfInit.some((b) => b.id === 'hong_kong') && !dfInit.some((b) => b.id === 'singapore'),
    JSON.stringify(dfInit.map((b) => b.id)));
  const dfBase = st4.bases.find((b) => b.owner === 'JP' && (b.portLv || 0) >= 1 && (b.facilities?.df?.lv || 0) < 3);
  dfBase.cement = 999; dfBase.iron = 999;
  const rDf = intelApi4.startDfStation(st4, 'JP', dfBase.id);
  check('諜報第4段階: 方位測定局の建設を開始できる',
    rDf.ok && st4.facilityQueue.some((q) => q.kind === 'dfStation' && q.baseId === dfBase.id),
    JSON.stringify(rDf));
  const rDfDup = intelApi4.startDfStation(st4, 'JP', dfBase.id);
  check('諜報第4段階: 同一拠点で方位測定局工事は重複しない', !rDfDup.ok);
  // 捕虜尋問の組織カーブ
  check('諜報第4段階: 捕虜尋問は1942年前半は低く1944年に米豪が本格化・日本は中位止まり',
    intelApi4.powOrgFactor('US', 1942.2) < intelApi4.powOrgFactor('US', 1944)
    && intelApi4.powOrgFactor('JP', 1944) < intelApi4.powOrgFactor('US', 1944));
  // 破壊工作の投入手段
  const sabBase = st4.bases.find((b) => b.owner === 'UK' && (b.portLv || 0) > 0);
  const oddsSab = intelApi4.missionOdds(st4, 'JP', 'sabotage', sabBase);
  check('諜報第4段階: 破壊工作の投入手段が自動決定される',
    typeof oddsSab.insertion === 'string' && oddsSab.insertion.length > 0,
    JSON.stringify(oddsSab.insertion));
  // 改竄セーブの正規化
  st4.intelligence.watchNet.JP.level = 99;
  st4.intelligence.watchNet.XX = { level: 3 };
  st4.intelligence.powReports.JP = [{ target: 'US', text: '<script>x</script>報告', turn: 1, confidence: 9 }];
  intelApi4.ensureIntelligence(st4);
  check('諜報第4段階: 監視網・捕虜報告の改竄が正規化される',
    st4.intelligence.watchNet.JP.level <= 3 && !st4.intelligence.watchNet.XX
    && st4.intelligence.powReports.JP.length === 0,
    JSON.stringify(st4.intelligence.powReports.JP));
  const sum4 = intelApi4.summaryFor(st4, 'JP');
  check('諜報第4段階: summaryに監視網・方位測定局・捕虜報告が出る',
    sum4.watchNet && Array.isArray(sum4.dfStations) && Array.isArray(sum4.powReports));
  // 監視哨通報は航空処理とAI警戒の両経路へ届く（二重消費しない）
  const wtBase = { id: 'wt_test', name: '検証監視哨', owner: 'AU', airType: 'watchtower',
    airbaseLv: 1, lat: -9, lon: 160, facilities: {},
    pendingWatchReports: [{ key: 'k1', deliverHour: 10, report: { reporterOwner: 'AU', estCount: 12 } }] };
  const logi4 = global.SolomonLogistics;
  const repOther = logi4.checkWatchtowerDetections([], [wtBase], 'day', 1942, 12, 'ai:JP');
  const repAir = logi4.checkWatchtowerDetections([], [wtBase], 'day', 1942, 12, 'air:AU');
  const repAi = logi4.checkWatchtowerDetections([], [wtBase], 'day', 1942, 12, 'ai:AU');
  const repAir2 = logi4.checkWatchtowerDetections([], [wtBase], 'day', 1942, 13, 'air:AU');
  check('諜報第4段階: 監視哨通報は陣営別に両経路へ1回ずつ届き他陣営に食われない',
    repOther.length === 0 && repAir.length === 1 && repAi.length === 1 && repAir2.length === 0,
    JSON.stringify([repOther.length, repAir.length, repAi.length, repAir2.length]));
  wtBase.pendingWatchReports.push({ key: 'bad', deliverHour: 12, report: null },
    { key: 'future', deliverHour: 1e9, report: { reporterOwner: 'AU' } });
  const repBad = logi4.checkWatchtowerDetections([], [wtBase], 'day', 1942, 12, 'air:AU');
  check('諜報第4段階: 改竄保留通報（null・未来時刻）は配信されない',
    repBad.length === 0 && wtBase.pendingWatchReports.every((r) => r.report && r.deliverHour <= 36),
    JSON.stringify(wtBase.pendingWatchReports));
  check('諜報第4段階: 中継なし孤立哨は最遅・Lv1網は迎撃に間に合う遅延',
    intelApi4.watchReportDelayHours('AU', 1942, 1, Infinity, st4) > 12
    && intelApi4.watchReportDelayHours('AU', 1942, 1, 100, st4) <= 2);
  const wiki4 = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('諜報第4段階: wikiに捕虜尋問・監視網・方位測定の説明がある',
    wiki4.includes('捕虜尋問は操作しなくても自動で進み')
    && wiki4.includes('特設監視艇の哨戒線もコーストウォッチャー連絡網も'));
  // 監視哨通報の幾何学化（2026-12-28）: 遅延の絶対閾値でなく警報余裕で判定
  const geoFarSlow = intelApi4.watchAlertGeometry({ etaHours: 4, delayHours: 2.5, watchNetLevel: 1, phase: 'day' });
  const geoNearFast = intelApi4.watchAlertGeometry({ etaHours: 0.5, delayHours: 0.25, watchNetLevel: 1, phase: 'day' });
  const geoTooLate = intelApi4.watchAlertGeometry({ etaHours: 0.5, delayHours: 0.75, watchNetLevel: 1, phase: 'day' });
  check('幾何学化: 遅い通報でも遠方探知なら余裕十分・速い通報でも近距離は直掩のみ',
    geoFarSlow.quality === 'ample' && geoFarSlow.level === 3
    && geoNearFast.quality === 'capOnly' && geoNearFast.level === 2
    && geoTooLate.quality === 'none',
    JSON.stringify([geoFarSlow, geoNearFast, geoTooLate]));
  // 敵対・同盟判定は現在状態の外交を見るため、太平洋開戦後の状態にする
  st4.eraYear = 1942; st4.eraMonth = 8;
  globalThis.SolomonHistorical.setPair(st4, 'JP', 'AU', { alignment: 'hostile', war: true });
  globalThis.SolomonHistorical.setPair(st4, 'JP', 'US', { alignment: 'hostile', war: true });
  globalThis.SolomonHistorical.setPair(st4, 'AU', 'US', { alignment: 'co_belligerent' });
  intelApi4.ensureIntelligence(st4);
  const mkWatchScene = (name, owner, baseLon, prevLon) => {
    const wt = { id: `wt_geo_${name}`, name: '検証監視哨', owner, airType: 'watchtower',
      airbaseLv: 1, lat: -9, lon: 157, facilities: {}, pendingWatchReports: [] };
    const base = { id: `base_geo_${name}`, name: '検証飛行場', short: '検証飛行場', owner,
      airType: 'airfield', airbaseLv: 2, portLv: 2, lat: -9, lon: baseLon, facilities: {} };
    const fl = { id: `fl_geo_${name}`, owner: 'JP', lat: -9, lon: 157,
      prevLat: -9, prevLon, squadrons: { zero_11: 20 } };
    logi4.checkWatchtowerDetections([fl], [wt, base], 'day', 1942, 10, `air:${owner}`);
    const delivered = logi4.checkWatchtowerDetections([], [wt, base], 'day', 1942, 12, `air:${owner}`);
    return { wt, base, delivered };
  };
  const sceneFar = mkWatchScene('far', 'AU', 161, 156.7);
  check('幾何学化: 遠方監視哨の通報は余裕十分で警報成立し警報先へ刻印される',
    sceneFar.delivered.length === 1 && sceneFar.delivered[0].alertQuality === 'ample'
    && sceneFar.delivered[0].likelyStrike === true
    && sceneFar.base.watchAlert?.quality === 'ample',
    JSON.stringify([sceneFar.delivered, sceneFar.wt.pendingWatchReports, logi4.isEnemyFaction('AU', 'JP'), logi4.isAlliedFaction('AU', 'US')]));
  const sceneNear = mkWatchScene('near', 'AU', 158, 154.3);
  check('幾何学化: 近距離監視哨は遅延2時間未満でも警報不成立になる',
    sceneNear.delivered.length === 1 && sceneNear.delivered[0].delayHours <= 2
    && sceneNear.delivered[0].alertQuality === 'none'
    && sceneNear.delivered[0].likelyStrike === false,
    JSON.stringify([sceneNear.delivered, sceneNear.wt.pendingWatchReports]));
  const sceneUs = mkWatchScene('us', 'US', 161, 156.7);
  check('幾何学化: 米監視哨は豪コーストウォッチャー網の受益で遅延が短くなる',
    sceneUs.delivered.length === 1 && sceneUs.delivered[0].delayHours <= 1
    && sceneUs.delivered[0].alertQuality === 'ample',
    JSON.stringify([sceneUs.delivered, sceneUs.wt.pendingWatchReports]));
  // 改竄保留通報の警報フィールドは正規化される（理由文の注入・eta水増し）
  const wtForge = { id: 'wt_geo_forge', name: '検証監視哨', owner: 'AU', airType: 'watchtower',
    airbaseLv: 1, lat: -9, lon: 160, facilities: {},
    pendingWatchReports: [{ key: 'forge', deliverHour: 10, report: {
      reporterOwner: 'AU', estCount: 12, alertQuality: 'ample',
      alertReason: '<script>x</script>', etaHours: 99, marginHours: 99,
      defendedBaseId: 'base_geo_far', flightId: 'fl_geo_far', likelyStrike: true } }] };
  const repForge = logi4.checkWatchtowerDetections([], [wtForge], 'day', 1942, 12, 'air:AU');
  check('幾何学化: 改竄通報の理由文・到着推定が正規化される',
    repForge.length === 1 && !repForge[0].alertReason.includes('<')
    && repForge[0].etaHours <= 8 && repForge[0].marginHours <= 8,
    JSON.stringify(repForge));
  check('幾何学化: wikiに警報余裕の説明がある',
    wiki4.includes('警報余裕で判定し') && wiki4.includes('直掩のみ・警報不成立の4段階'));
  // 幾何学化監査（2026-12-28）: 境界・上書き・候補・受益・改竄・保持・日付変更線
  check('幾何学化監査: 余裕0.5時間で余裕十分・処理が間に合わなければ直掩のみにならない',
    intelApi4.watchAlertGeometry({ etaHours: 1.5, delayHours: 0.5, watchNetLevel: 1, phase: 'day' }).quality === 'ample'
    && intelApi4.watchAlertGeometry({ etaHours: 0.8, delayHours: 0.75, watchNetLevel: 0, phase: 'night' }).quality === 'none');
  const wtForge2 = { id: 'wt_geo_forge2', name: '検証監視哨', owner: 'AU', airType: 'watchtower',
    airbaseLv: 1, lat: -9, lon: 160, facilities: {},
    pendingWatchReports: [{ key: 'forge2', deliverHour: 10, report: {
      reporterOwner: 'AU', estCount: 20, alertQuality: 'ample',
      watchtowerName: '<img src=x onerror=1>', headingText: '<b>東進</b>',
      etaHours: 0.5, delayHours: 0.75, marginHours: -1,
      defendedBaseId: 'base_geo_far', flightId: 'fl_forge2', likelyStrike: true } }] };
  const repForge2 = logi4.checkWatchtowerDetections([], [wtForge2, sceneFar.base], 'day', 1942, 12, 'air:AU');
  check('幾何学化監査: 不整合な改竄質は格下げされ文字列注入が除去され有効警報を上書きしない',
    repForge2.length === 1 && repForge2[0].alertQuality === 'none'
    && repForge2[0].likelyStrike === false
    && !repForge2[0].watchtowerName.includes('<') && !repForge2[0].headingText.includes('<')
    && sceneFar.base.watchAlert?.quality === 'ample',
    JSON.stringify([repForge2, sceneFar.base.watchAlert]));
  const wtPort = { id: 'wt_geo_port', name: '検証監視哨', owner: 'AU', airType: 'watchtower',
    airbaseLv: 1, lat: -9, lon: 157, facilities: {}, pendingWatchReports: [] };
  const portBase = { id: 'port_geo', name: '検証港', short: '検証港', owner: 'AU',
    airType: 'airfield', airbaseLv: 0, portLv: 3, lat: -9, lon: 159, facilities: {} };
  const airBase2 = { id: 'air_geo2', name: '検証飛行場2', short: '検証飛行場2', owner: 'AU',
    airType: 'airfield', airbaseLv: 2, portLv: 2, lat: -9, lon: 161, facilities: {} };
  logi4.checkWatchtowerDetections(
    [{ id: 'fl_geo_port', owner: 'JP', lat: -9, lon: 157, prevLat: -9, prevLon: 156.7, squadrons: { zero_11: 20 } }],
    [wtPort, portBase, airBase2], 'day', 1942, 10, 'air:AU');
  check('幾何学化監査: 港が飛行場への警報を奪わない',
    wtPort.pendingWatchReports[0]?.report.defendedBaseId === 'air_geo2',
    JSON.stringify(wtPort.pendingWatchReports));
  globalThis.SolomonHistorical.setPair(st4, 'AU', 'US', { alignment: 'hostile', war: true });
  const sceneUsHostile = mkWatchScene('us_hostile', 'US', 161, 156.7);
  check('幾何学化監査: 敵対化した同盟の監視網は受益できない',
    sceneUsHostile.wt.pendingWatchReports[0]?.report.delayHours >= 12,
    JSON.stringify(sceneUsHostile.wt.pendingWatchReports));
  globalThis.SolomonHistorical.setPair(st4, 'AU', 'US', { alignment: 'co_belligerent' });
  const wtSlow = { id: 'wt_geo_slow', name: '検証監視哨', owner: 'AU', airType: 'watchtower',
    airbaseLv: 1, lat: -9, lon: 160, facilities: {},
    pendingWatchReports: [{ key: 'slow', deliverHour: 46, report: { reporterOwner: 'AU', estCount: 12 } }] };
  logi4.checkWatchtowerDetections([], [wtSlow], 'day', 1937, 11, 'ai:JP');
  check('幾何学化監査: 遅延36時間の正規通報が保持フィルタで消えない',
    wtSlow.pendingWatchReports.length === 1
    && logi4.calcPointToSegmentNm(0, 179.9, 0, -179.9, 0, 179.8) < 20,
    JSON.stringify(wtSlow.pendingWatchReports));
} catch (e) { check('諜報戦第4段階回帰', false, e.stack); }

// 特設監視艇の哨戒線と戦略マップ監視哨（2026-12-29）回帰
try {
  const intelW = global.SolomonIntelligence;
  const logiW = global.SolomonLogistics;
  const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelW.ensureIntelligence(stW);
  const baseIdsW = new Set(stW.bases.map((b) => b.id));
  check('監視哨配置: 全哨のアンカー拠点が実在し拠点数は増えない',
    intelW.WATCH_POST_DEFS.every((d) => baseIdsW.has(d.anchorBaseId))
    && stW.bases.length === EXPECTED_BASE_COUNT,
    JSON.stringify(intelW.WATCH_POST_DEFS.filter((d) => !baseIdsW.has(d.anchorBaseId)).map((d) => d.id)));
  const viewJp35 = intelW.watchMapViewFor(stW, 'JP');
  const viewAu35 = intelW.watchMapViewFor(stW, 'AU');
  check('監視哨配置: 1935年は豪骨格のみ稼働・日本哨戒線は無く敵の哨は見えない',
    viewAu35.posts.some((x) => x.active)
    && viewJp35.posts.every((x) => x.owner === 'JP' && !x.active)
    && viewJp35.sectors.every((x) => x.maxBoats === 0 && x.boats === 0),
    JSON.stringify({ au: viewAu35.posts.filter((x) => x.active).length, jp: viewJp35.posts.length }));
  check('哨戒線: 航空探知率は実効で昼62%・夜11%・艦隊は昼60%・夜15%・穴は0',
    Math.abs(intelW.picketDetectionChance(1, 'day') - 0.62) < 0.001
    && Math.abs(intelW.picketDetectionChance(1, 'night') - 0.11) < 0.001
    && Math.abs(intelW.picketFleetDetectionChance(1, 'day') - 0.60) < 0.001
    && Math.abs(intelW.picketFleetDetectionChance(1, 'night') - 0.15) < 0.001
    && intelW.picketDetectionChance(0, 'day') === 0
    && intelW.picketDetectionChance(0.5, 'day') < intelW.picketDetectionChance(1, 'day')
    && intelW.picketDetectionChance(1, 'day', 0.3) < 0.3);
  check('哨戒線: 区画横断判定（主線147〜153度）',
    logiW.segmentCrossesBox({ latMin: 32, latMax: 36, lonMin: 147, lonMax: 153 }, 34, 155, 34, 145)
    && !logiW.segmentCrossesBox({ latMin: 32, latMax: 36, lonMin: 147, lonMax: 153 }, 20, 155, 20, 145));
  // 1942年: 日本Lv1で主線が立ち、徴用・維持コストが払われる
  stW.eraYear = 1942; stW.eraMonth = 3;
  stW.intelligence.watchNet.JP.level = 1;
  intelW.ensureIntelligence(stW);
  const cargoBefore = stW.historical.shipping.JP.cargo;
  const skilledBefore = stW.historical.mobilization.JP.skilled;
  const yokoW = stW.bases.find((b) => b.id === 'yokosuka');
  yokoW.diesel = 999; yokoW.food = 999;
  intelW.processWatchAssetsTurn(stW, [], 'JP');
  const viewJp42 = intelW.watchMapViewFor(stW, 'JP');
  const mainSectors = viewJp42.sectors.filter((x) => x.line === 'main');
  check('哨戒線: 1942年Lv1で主線5区画に徴用が進み船腹・熟練工を払う',
    mainSectors.length === 5 && mainSectors.every((x) => x.maxBoats === 8 && x.boats === 1)
    && stW.historical.shipping.JP.cargo === cargoBefore - 5 * 110
    && stW.historical.mobilization.JP.skilled < skilledBefore,
    JSON.stringify(mainSectors.map((x) => [x.boats, x.maxBoats])));
  check('哨戒線: 敵陣営の要約・表示に日本の区画と穴が出ない',
    intelW.summaryFor(stW, 'US').picket === null
    && intelW.watchMapViewFor(stW, 'US').sectors.length === 0);
  // 残留網: ブーゲンビル占領後も豪哨は残り、発見で消える。日本島嶼哨は陥落で消える
  const bougW = stW.bases.find((b) => b.id === 'bougainville');
  const bougOwner = bougW.owner;
  bougW.owner = 'JP';
  stW.intelligence.watchNet.AU.level = 2;
  let sensorW = intelW.watchSensorsFor(stW).find((x) => x.id === 'cw_bougainville');
  const residualOk = sensorW.active && sensorW.residual;
  stW.intelligence.watchPostState.cw_bougainville.discovered = true;
  sensorW = intelW.watchSensorsFor(stW).find((x) => x.id === 'cw_bougainville');
  const discoveredOk = !sensorW.active;
  bougW.owner = bougOwner;
  const trukW = stW.bases.find((b) => b.id === 'truk');
  const trukOwner = trukW.owner;
  trukW.owner = 'US';
  const islandGone = !intelW.watchSensorsFor(stW).find((x) => x.id === 'jp_truk').active;
  trukW.owner = trukOwner;
  check('監視哨配置: コーストウォッチャーは占領後も残留し発見で消え、日本島嶼哨は陥落で消える',
    residualOk && discoveredOk && islandGone);
  // 艦隊目視通報: 遅延後に精度1推定のみ
  globalThis.SolomonHistorical.setPair(stW, 'JP', 'US', { alignment: 'hostile', war: true });
  const sectorSensor = intelW.watchSensorsFor(stW, 'day')
    .find((x) => x.id === 'jp_picket_main_3');
  sectorSensor.fleetDetectionChance = 0.95;
  const enemyFleetW = { id: 'wt_enemy_fleet', owner: 'US', type: 'TF',
    lat: 34, lon: 150, prevLat: 34, prevLon: 151,
    ships: Array.from({ length: 12 }, () => ({ sunk: false })) };
  let fleetReportsW = [];
  for (let bucket = 0; bucket < 40 && !sectorSensor.pendingFleetReports.length; bucket++) {
    logiW.checkWatchFleetDetections([enemyFleetW], stW.bases, [sectorSensor],
      'day', 1942, bucket * 12);
  }
  const pendW = sectorSensor.pendingFleetReports[0];
  if (pendW) {
    fleetReportsW = logiW.checkWatchFleetDetections([enemyFleetW], stW.bases,
      [sectorSensor], 'day', 1942, Math.ceil(pendW.deliverHour));
  }
  check('哨戒線: 敵艦隊の目視通報は遅延後に推定帯のみ届く',
    Boolean(pendW) && fleetReportsW.length === 1
    && typeof fleetReportsW[0].estSizeBand === 'string'
    && !JSON.stringify(fleetReportsW).includes('wt_enemy_fleet'),
    JSON.stringify(fleetReportsW));
  // 解散で船腹が戻る
  const cargoMid = stW.historical.shipping.JP.cargo;
  const rDisband = intelW.setPicketEnabled(stW, 'JP', false);
  check('哨戒線: 解散・徴用解除で船腹が戻り艇は0になる',
    rDisband.ok && stW.historical.shipping.JP.cargo > cargoMid
    && intelW.watchMapViewFor(stW, 'JP').sectors.every((x) => x.boats === 0),
    JSON.stringify(rDisband));
  // 改竄正規化
  stW.intelligence.picketState.jp_picket_main_1.boats = 999;
  stW.intelligence.picketState.evil_sector = { boats: 5 };
  stW.intelligence.watchPostState.evil_post = { discovered: false };
  intelW.ensureIntelligence(stW);
  check('哨戒線: 改竄セーブ（過大艇数・未知区画/哨）が正規化される',
    stW.intelligence.picketState.jp_picket_main_1.boats <= 8
    && !stW.intelligence.picketState.evil_sector
    && !stW.intelligence.watchPostState.evil_post);
  // 監査2026-12-29回帰: 保留通報がセンサー作り直しを跨いで保存・配信される
  intelW.setPicketEnabled(stW, 'JP', true);
  stW.intelligence.picketState.jp_picket_main_3.boats = 8;
  stW.intelligence.picketState.jp_picket_main_3.accountedBoats = 8;
  const sensorA = intelW.watchSensorsFor(stW, 'day')
    .find((x) => x.id === 'jp_picket_main_3');
  sensorA.detectionChance = 0.98;
  const flightW = { id: 'wt_flight_1', owner: 'US', lat: 34, lon: 149,
    prevLat: 34, prevLon: 152, squadrons: { b17: 24 } };
  let pendAir = null;
  for (let h = 0; h < 48 && !pendAir; h += 6) {
    logiW.checkWatchtowerDetections([flightW], stW.bases, 'day', 1942,
      7200 + h, 'air:JP', [sensorA]);
    pendAir = stW.intelligence.picketState.jp_picket_main_3
      .pendingWatchReports[0] || null;
    flightW.id = `wt_flight_${h}`;
  }
  let deliveredAir = [];
  if (pendAir) {
    const sensorB = intelW.watchSensorsFor(stW, 'day')
      .find((x) => x.id === 'jp_picket_main_3');
    deliveredAir = logiW.checkWatchtowerDetections([], stW.bases, 'day', 1942,
      Math.ceil(pendAir.deliverHour), 'air:JP', [sensorB]);
  }
  check('監査: 哨戒区画の保留通報がセンサー作り直し後も遅延配信される',
    Boolean(pendAir) && deliveredAir.length === 1,
    JSON.stringify({ pend: Boolean(pendAir), delivered: deliveredAir.length }));
  // 艦隊通報は探知時点固定（配信前に移動・入港しても真の現在位置を出さない）
  const sensorC = intelW.watchSensorsFor(stW, 'day')
    .find((x) => x.id === 'jp_picket_main_3');
  sensorC.fleetDetectionChance = 0.98;
  const fleetFixed = { id: 'wt_fleet_fixed', owner: 'US', type: 'TF',
    lat: 34.4, lon: 150.4, prevLat: 34.4, prevLon: 151.4,
    ships: Array.from({ length: 12 }, () => ({ sunk: false })),
    intel: {}, knownBy: {} };
  logiW.ensureFleetIntel?.(fleetFixed);
  let pendFixed = null;
  for (let t = 0; t < 30 && !pendFixed; t++) {
    logiW.checkWatchFleetDetections([fleetFixed], stW.bases, [sensorC],
      'day', 1942, 14400 + t * 72);
    pendFixed = sensorC.pendingFleetReports[0] || null;
  }
  let fixedOk = false;
  if (pendFixed) {
    fleetFixed.lat = 35.28; fleetFixed.lon = 139.67;
    fleetFixed.dockedBaseId = 'yokosuka';
    const sensorD = intelW.watchSensorsFor(stW, 'day')
      .find((x) => x.id === 'jp_picket_main_3');
    logiW.checkWatchFleetDetections([fleetFixed], stW.bases, [sensorD],
      'day', 1942, Math.ceil(pendFixed.deliverHour));
    const intelFixed = fleetFixed.intel.JP;
    // 推定位置は探知時点の真位置から決定的誤差の範囲内（精度1・1942年で
    // 最大約29nm）で、真座標そのものではなく、配信時点の現在位置でもない
    fixedOk = intelFixed.visible && intelFixed.detailLevel === 1
      && intelFixed.posEstimated === true
      && logiW.calcNauticalMiles(34.4, 150.4,
        intelFixed.lastLat, intelFixed.lastLon) >= 1.4
      && logiW.calcNauticalMiles(34.4, 150.4,
        intelFixed.lastLat, intelFixed.lastLon) <= 30
      && logiW.calcNauticalMiles(35.28, 139.67,
        intelFixed.lastLat, intelFixed.lastLon) > 100;
    // 精度1通報で高精度接触を格下げしない
    intelFixed.detailLevel = 3;
    const sensorE = intelW.watchSensorsFor(stW, 'day')
      .find((x) => x.id === 'jp_picket_main_3');
    sensorE.pendingFleetReports.push({ key: 'downgrade-test',
      fleetId: fleetFixed.id, deliverHour: Math.ceil(pendFixed.deliverHour),
      delayHours: 1, delivered: false, seenHour: pendFixed.seenHour,
      estLat: 34, estLon: 150, estSizeBand: '小', estCount: 3 });
    logiW.checkWatchFleetDetections([fleetFixed], stW.bases, [sensorE],
      'day', 1942, Math.ceil(pendFixed.deliverHour));
    fixedOk = fixedOk && fleetFixed.intel.JP.detailLevel === 3;
  }
  check('監査: 艦隊通報は探知時点の推定位置のみで高精度接触を格下げしない',
    fixedOk, JSON.stringify(fleetFixed.intel.JP || {}));
  // 日付変更線を跨ぐ線分は哨戒区画を誤横断しない
  check('監査: 日付変更線跨ぎ線分が哨戒区画を誤横断しない',
    !logiW.segmentCrossesBox({ latMin: 32, latMax: 36, lonMin: 147, lonMax: 153 },
      34, 179, 34, -179));
  // 横須賀・東京占領下では占領側在庫を消費しない
  const tokyoW = stW.bases.find((b) => b.id === 'tokyo');
  const yokoOwnerW = yokoW.owner, tokyoOwnerW = tokyoW.owner;
  yokoW.owner = 'US'; tokyoW.owner = 'US';
  yokoW.diesel = 500; yokoW.food = 500;
  intelW.processWatchAssetsTurn(stW, [], 'JP');
  const occupiedOk = yokoW.diesel === 500 && yokoW.food === 500
    && stW.intelligence.picketState.jp_picket_main_3.starved === true;
  yokoW.owner = yokoOwnerW; tokyoW.owner = tokyoOwnerW;
  check('監査: 本土占領下では哨戒線が占領側在庫を消費せず休止する', occupiedOk);
  // 年代ゲート: 1940年に日本の哨戒線整備は開始できない
  const stGate = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelW.ensureIntelligence(stGate);
  stGate.eraYear = 1940; stGate.eraMonth = 6;
  stGate.intelligence.agencies.JP.level = Math.max(1,
    stGate.intelligence.agencies.JP.level || 0);
  const gate1940 = intelW.buildWatchNetwork(stGate, 'JP');
  stGate.eraYear = 1941; stGate.eraMonth = 10;
  const gate1941 = intelW.buildWatchNetwork(stGate, 'JP');
  check('監査: 日本の哨戒線整備は1941年秋以降（1940年は不可）',
    !gate1940.ok && gate1941.ok,
    JSON.stringify({ gate1940, gate1941 }));
  // 残留不能哨（フナフティ）は占領で消え、残留遅延上乗せは小さい
  const funaW = stW.bases.find((b) => b.id === 'funafuti');
  const funaOwnerW = funaW.owner;
  funaW.owner = 'JP';
  stW.intelligence.watchNet.UK.level = 2;
  const funaSensor = intelW.watchSensorsFor(stW)
    .find((x) => x.id === 'cw_funafuti');
  bougW.owner = 'JP';
  stW.intelligence.watchPostState.cw_bougainville.discovered = false;
  const bougSensor2 = intelW.watchSensorsFor(stW)
    .find((x) => x.id === 'cw_bougainville');
  bougW.owner = bougOwner;
  funaW.owner = funaOwnerW;
  check('監査: 小環礁哨は残留できず、残留網の遅延上乗せは0.4時間',
    !funaSensor.active && bougSensor2.residual && bougSensor2.delayExtraHours === 0.4,
    JSON.stringify({ funa: funaSensor.active,
      delay: bougSensor2.delayExtraHours }));
  const wikiW = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  const htmlW = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8');
  check('監視哨配置: wikiと監視レイヤーボタンがある',
    wikiW.includes('東経147〜153度を主線として簡略化') && htmlW.includes('id="layer-watch"'));
  // 最終較正2027-01-01: 維持費・艇単位損耗・充足率の効き・残留網の昼夜差
  const up8 = intelW.picketUpkeep(8);
  const up12 = intelW.picketUpkeep(12);
  const up0 = intelW.picketUpkeep(0);
  check('較正: 維持費は区画8隻で軽油1・糧食1・熟練工2、12隻で各2、0隻で0',
    up8.diesel === 1 && up8.food === 1 && up8.skilled === 2
    && up12.diesel === 2 && up12.food === 2 && up12.skilled === 2
    && up0.diesel === 0 && up0.food === 0 && up0.skilled === 0,
    JSON.stringify({ up8, up12 }));
  const qAmb42 = intelW.picketPerBoatLossChance(1942, {});
  const qAmb44 = intelW.picketPerBoatLossChance(1944, {});
  const qSub = intelW.picketPerBoatLossChance(1944, { submarines: 1 });
  const qFleet = intelW.picketPerBoatLossChance(1944,
    { surfaceFleets: 1, maxSurfaceShips: 12 });
  const qCap = intelW.picketPerBoatLossChance(1945,
    { submarines: 9, surfaceFleets: 9, maxSurfaceShips: 30, airThreat: true });
  check('較正: 損耗は艇単位で1944年以降に増え、脅威で上がり上限で止まる',
    qAmb42 > 0 && qAmb44 > qAmb42 && qSub > qAmb44 && qFleet > qSub
    && qCap <= 0.06 && qCap > qFleet,
    JSON.stringify({ qAmb42, qAmb44, qSub, qFleet, qCap }));
  check('較正: 充足50%の昼間探知は約36%（充足率の効きを線形寄りに）',
    Math.abs(intelW.picketDetectionChance(0.5, 'day') - 0.356) < 0.01
    && Math.abs(intelW.picketFleetDetectionChance(0.5, 'day') - 0.345) < 0.01,
    JSON.stringify(intelW.picketDetectionChance(0.5, 'day')));
  bougW.owner = 'JP';
  stW.intelligence.watchPostState.cw_bougainville.discovered = false;
  const resDay = intelW.watchSensorsFor(stW, 'day')
    .find((x) => x.id === 'cw_bougainville');
  const resNight = intelW.watchSensorsFor(stW, 'night')
    .find((x) => x.id === 'cw_bougainville');
  bougW.owner = bougOwner;
  check('較正: 残留網の航空探知は昼75%・夜22%で夜間に強くならない',
    resDay.residual && resDay.detectionChance === 0.75
    && resNight.detectionChance === 0.22,
    JSON.stringify({ day: resDay.detectionChance, night: resNight.detectionChance }));
  const sumJpCal = intelW.summaryFor(stW, 'JP');
  check('較正: 要約に維持費合計が出て、敵陣営には出ない',
    sumJpCal.picket && sumJpCal.picket.upkeep
    && Number.isFinite(sumJpCal.picket.upkeep.diesel)
    && intelW.summaryFor(stW, 'US').picket === null,
    JSON.stringify(sumJpCal.picket?.upkeep));
  // 改竄耐性: 累計徴用・喪失数の過大値と enabled 文字列
  stW.intelligence.picketState.totalRequisitioned = 99999;
  stW.intelligence.picketState.jp_picket_main_1.losses = 99999;
  stW.intelligence.picketState.enabled = 'false';
  intelW.ensureIntelligence(stW);
  check('較正: 改竄セーブの累計徴用・喪失数が上限へ丸められ文字列enabledは解散扱い',
    stW.intelligence.picketState.totalRequisitioned <= 400
    && stW.intelligence.picketState.jp_picket_main_1.losses <= 999
    && stW.intelligence.picketState.enabled === false,
    JSON.stringify(stW.intelligence.picketState.totalRequisitioned));
  intelW.setPicketEnabled(stW, 'JP', true);
} catch (e) { check('特設監視艇・監視哨回帰', false, e.stack); }

console.log('[諜報戦の残り2026-12-29] 回帰');
try {
  const intelR = globalThis.SolomonIntelligence;
  const stR = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelR.ensureIntelligence(stR);
  intelR.setAgencyLevel(stR, 'JP', 5);
  const baseR = (id) => stR.bases.find((b) => b.id === id);
  // A: 構築免除（技術・戦術級欺瞞は網なしでも運用、戦略級は構築のまま）
  delete stR.intelligence.networks.JP['AU|zone_tasman'];
  const rTechExempt = intelR.startMission(stR, 'JP', 'tech', 'sydney');
  intelR.cancelMission(stR, 'JP', rTechExempt.mission?.id);
  globalThis.SolomonHistorical.setPair(stR, 'JP', 'CN', { alignment: 'hostile', war: true });
  const rDecExempt = intelR.startMission(stR, 'JP', 'deception', 'nanjing');
  intelR.cancelMission(stR, 'JP', rDecExempt.mission?.id);
  const rStratBuild = intelR.startMission(stR, 'JP', 'deceptionStrategic', 'sydney');
  check('諜報戦の残りA: 技術・戦術級欺瞞は構築免除、戦略級は構築のまま',
    rTechExempt.ok && !rTechExempt.building && rTechExempt.buildExempt
    && rTechExempt.mission.phase === 'run'
    && rDecExempt.ok && !rDecExempt.building && rDecExempt.mission.phase === 'run'
    && (!rStratBuild.ok || rStratBuild.building),
    JSON.stringify({ rTechExempt: rTechExempt.ok, rDecExempt: rDecExempt.ok, rStratBuild }));
  if (rStratBuild.ok) intelR.cancelMission(stR, 'JP', rStratBuild.mission.id);
  // A: 占領ショック（段階化・30ターン再適用なし・占領者側は無傷）
  stR.intelligence.networks.JP['UK|zone_malacca'] = { target: 'UK', zoneId: 'zone_malacca', strength: 40, lastUsedTurn: 1 };
  stR.intelligence.networks.US['UK|zone_malacca'] = { target: 'UK', zoneId: 'zone_malacca', strength: 40, lastUsedTurn: 1 };
  stR.intelligence.networks.UK['JP|zone_malacca'] = { target: 'JP', zoneId: 'zone_malacca', strength: 40, lastUsedTurn: 1 };
  stR.intelligence.networks.US['JP|zone_philippines'] = { target: 'JP', zoneId: 'zone_philippines', strength: 35, lastUsedTurn: 1 };
  const shock1 = intelR.applyOccupationShock(stR, baseR('singapore'), 'UK', 'JP', [], 'JP');
  const shock2 = intelR.applyOccupationShock(stR, baseR('penang'), 'UK', 'JP', [], 'JP');
  const manila = baseR('manila') || stR.bases.find((b) => b.zoneId === 'zone_philippines');
  intelR.applyOccupationShock(stR, manila, 'US', 'JP', [], 'JP');
  check('諜報戦の残りA: 占領ショックは協力で段階化・再適用間隔あり',
    stR.intelligence.networks.US['UK|zone_malacca'].strength === 20
    && stR.intelligence.networks.UK['JP|zone_malacca'].strength === 20
    && stR.intelligence.networks.JP['UK|zone_malacca'].strength === 40
    && shock1.length >= 2 && shock2.length === 0
    && stR.intelligence.networks.US['JP|zone_philippines'].strength === 26.2,
    JSON.stringify({ shock1, shock2, manila: manila?.id }));
  // A+B: 同盟国圏の検出と共有摩擦（共有率半減・期限切れで回復）
  globalThis.SolomonHistorical.setPair(stR, 'JP', 'TH', { alignment: 'ally', war: false });
  const oddsSphere = intelR.missionOdds(stR, 'JP', 'garrison', baseR('singapore'));
  const shareBefore = intelR.effectiveShareRate(stR, 'JP', 'TH', 1944);
  stR.intelligence.shareFriction['JP-TH'] = (stR.currentTurn || 1) + 30;
  const shareDuring = intelR.effectiveShareRate(stR, 'JP', 'TH', 1944);
  stR.intelligence.shareFriction['JP-TH'] = (stR.currentTurn || 1) - 1;
  const shareAfter = intelR.effectiveShareRate(stR, 'JP', 'TH', 1944);
  const intelSrcR = fs.readFileSync(path.join(root, 'game/intelligence-war.js'), 'utf8');
  check('諜報戦の残りA: 同盟国圏検出と発覚摩擦（共有×0.7・再編24ターン）',
    oddsSphere.alliedSphere.includes('TH')
    && Math.abs(shareDuring - shareBefore * 0.7) < 1e-9 && shareAfter === shareBefore
    && intelSrcR.includes('frictionAllies.length ? 24 : 12')
    && intelSrcR.includes('intel.shareFriction'),
    JSON.stringify({ alliedSphere: oddsSphere.alliedSphere, shareBefore, shareDuring, shareAfter }));
  // B: 協力基盤の相手別化と旧形式低下の移行（相手Aの報復が相手Bに効かない）
  const stCoop = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelR.ensureIntelligence(stCoop);
  stCoop.intelligence.cooperation.JP = { zone_china_inland: 40 };
  intelR.ensureIntelligence(stCoop);
  const nanjingC = stCoop.bases.find((b) => b.id === 'nanjing');
  const coopCn = intelR.cooperationOf(stCoop.intelligence, 'JP', nanjingC, 'CN');
  const coopCcp = intelR.cooperationOf(stCoop.intelligence, 'JP', nanjingC, 'CCP');
  check('諜報戦の残りB: 協力基盤は陣営×相手×海域（上書き・旧形式移行）',
    intelR.coopBaseOf('JP', 'CN', 'zone_china_inland') === 0.65
    && intelR.coopBaseOf('JP', 'CCP', 'zone_china_inland') === 0.45
    && intelR.coopBaseOf('JP', 'UK', 'zone_malacca') === 0.65
    && stCoop.intelligence.cooperation.JP['CN|zone_china_inland'] === 40
    && !stCoop.intelligence.cooperation.JP.zone_china_inland
    && coopCn < 0.65 && coopCcp === 0.45,
    JSON.stringify({ coopCn, coopCcp, coop: stCoop.intelligence.cooperation.JP }));
  // B: 研究加速（技術偵察成功で自軍同分野研究へ上限付き加算）
  const stBoost = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stBoost.eraYear = 1944; // 年代・前提条件を満たす候補で加速を確認する
  intelR.ensureIntelligence(stBoost);
  intelR.setAgencyLevel(stBoost, 'JP', 5);
  const defsJp = globalThis.SolomonTechTree.TECH_TREE_DEFS.JP;
  const pickNode = (defs, tabs) => defs.find((n) => tabs.includes(n.tab)
    && n.requiredDays >= 200 && !n.effect?.nukeUnlocked && (n.minYear || 0) <= 1944
    && !(stBoost.factions.JP.unlockedTechs || []).includes(n.key));
  const ownNodes = [pickNode(defsJp, ['naval', 'weapon_naval']), pickNode(defsJp, ['army', 'weapon_army']),
    pickNode(defsJp, ['air', 'weapon_air']), pickNode(defsJp, ['science'])].filter(Boolean);
  ownNodes.forEach((n) => (n.prereq || []).forEach((pk) => {
    if (!stBoost.factions.JP.unlockedTechs.includes(pk)) stBoost.factions.JP.unlockedTechs.push(pk);
  }));
  stBoost.factions.JP.activeResearchKeys = ownNodes.map((n) => n.key);
  stBoost.factions.JP.techProgress = {};
  ownNodes.forEach((n) => { stBoost.factions.JP.techProgress[n.key] = 0; });
  // CNのツリー基礎はUS側のため、対象ノードはUS定義から選ぶ
  stBoost.factions.CN.activeResearchKeys = [globalThis.SolomonTechTree.TECH_TREE_DEFS.US
    .find((n) => ['naval', 'weapon_naval'].includes(n.tab) && n.requiredDays >= 200)?.key].filter(Boolean);
  let boosted = false;
  for (let i = 0; i < 80 && !boosted; i++) {
    const m = stBoost.intelligence.missions.find((x) => x.side === 'JP' && x.type === 'tech');
    if (!m) {
      const r = intelR.startMission(stBoost, 'JP', 'tech', 'nanjing');
      if (!r.ok) break;
      r.mission.resolveTurn = stBoost.currentTurn + 1;
    } else m.resolveTurn = stBoost.currentTurn + 1;
    stBoost.currentTurn++;
    intelR.processIntelligenceTurn(stBoost, [], 'JP');
    boosted = ownNodes.some((n) => (stBoost.factions.JP.techProgress[n.key] || 0) > 0);
  }
  const boostTotal = ownNodes.reduce((a, n) => a + (stBoost.factions.JP.techProgress[n.key] || 0), 0);
  check('諜報戦の残りB: 技術偵察成功で研究加速（上限付き・報告文に明記）',
    boosted && boostTotal >= 1 && boostTotal <= 15
    && Object.values(stBoost.intelligence.techBoost.JP.byNode).every((v) => v <= 30)
    && stBoost.intelligence.techReports.JP.some((r) => r.text.includes('参考になりました')),
    JSON.stringify({ boosted, boostTotal, reports: stBoost.intelligence.techReports.JP }));
  // B: AI作戦予告入力（解読度だけから導く・平時は中立・接触推定へ反映）
  const stWarn = world.createStrategicScenarioState('long_1935_01_01', 'US');
  intelR.ensureIntelligence(stWarn);
  stWarn.eraYear = 1944; stWarn.eraMonth = 6;
  const warnPeace = intelR.operationWarningFor(stWarn, 'US', 'JP');
  globalThis.SolomonHistorical.setPair(stWarn, 'US', 'JP', { alignment: 'hostile', war: true });
  stWarn.intelligence.crypto.US.JP.ops = { a: 100, b: 70 };
  const warn3 = intelR.operationWarningFor(stWarn, 'US', 'JP');
  stWarn.intelligence.crypto.US.JP.ops = { a: 100, b: 10 };
  stWarn.intelligence.crypto.US.JP.aux = { a: 100, b: 50 };
  const warnAux = intelR.operationWarningFor(stWarn, 'US', 'JP');
  const aiR = globalThis.SolomonStrategicAI;
  const jpFleet = stWarn.fleets.find((f) => f.owner === 'JP');
  jpFleet.dockedBaseId = null;
  jpFleet.intel = jpFleet.intel || {};
  jpFleet.intel.US = { visible: true, everSpotted: true, lastLat: jpFleet.lat, lastLon: jpFleet.lon,
    lastTurn: stWarn.currentTurn || 1, estimatedCount: 5 };
  const contactAux = aiR.estimatedEnemyFleetContacts(stWarn, 'US', 'JP')
    .find((c) => Math.abs(c.lat - jpFleet.lat) < 0.01);
  stWarn.intelligence.crypto.US.JP.ops = { a: 100, b: 70 };
  const contactWarn = aiR.estimatedEnemyFleetContacts(stWarn, 'US', 'JP')
    .find((c) => Math.abs(c.lat - jpFleet.lat) < 0.01);
  const aiSrcR = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
  check('諜報戦の残りB: AI作戦予告入力（段階係数・補助系統・迎撃配線）',
    warnPeace.threatMul === 1 && warnPeace.interceptBonus === 0
    && warn3.stage === 3 && warn3.threatMul === 1.20 && warn3.interceptBonus === 0.09
    && warnAux.threatMul === 1.05 && warnAux.interceptBonus === 0.03
    && contactAux && contactWarn && contactWarn.estCount > contactAux.estCount
    && aiSrcR.includes('operationWarningFor') && aiSrcR.includes('warningBonus'),
    JSON.stringify({ warnPeace, warn3, warnAux, contactAux, contactWarn }));
  // 監査2026-12-29: 旧形式協力低下が実セーブ往復でも移行される（キー順序不問）
  const saveApiR = globalThis.SolomonStrategicSave;
  const stLegacy = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelR.ensureIntelligence(stLegacy);
  stLegacy.intelligence.cooperation.JP = { zone_china_inland: 40, 'CN|zone_china_inland': 10 };
  const restoredLegacy = saveApiR.importStrategicSaveData(
    JSON.stringify(JSON.parse(saveApiR.exportStrategicSaveData(stLegacy))));
  check('諜報戦の残り監査: 旧形式協力低下が実セーブ往復で移行される',
    restoredLegacy.intelligence.cooperation.JP['CN|zone_china_inland'] === 40
    && !restoredLegacy.intelligence.cooperation.JP.zone_china_inland,
    JSON.stringify(restoredLegacy.intelligence.cooperation.JP));
  // 監査2026-12-29: 機関Lv低下でも進行中任務は完了まで残る
  const stLv = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelR.ensureIntelligence(stLv);
  intelR.setAgencyLevel(stLv, 'JP', 5);
  ['sydney', 'manila', 'singapore', 'hong_kong'].forEach((id) => {
    intelR.startMission(stLv, 'JP', 'tech', id);
  });
  const missionsBeforeLv = stLv.intelligence.missions.filter((m) => m.side === 'JP').length;
  stLv.intelligence.agencies.JP.level = 0;
  intelR.summaryFor(stLv, 'JP');
  check('諜報戦の残り監査: 機関Lv低下でも進行中任務は消えない',
    missionsBeforeLv >= 3
    && stLv.intelligence.missions.filter((m) => m.side === 'JP').length === missionsBeforeLv,
    JSON.stringify({ missionsBeforeLv,
      after: stLv.intelligence.missions.filter((m) => m.side === 'JP').length }));
  // 監査2026-12-29: 同盟内移転では占領ショックが起きない
  const stAllyShock = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  intelR.ensureIntelligence(stAllyShock);
  stAllyShock.intelligence.networks.JP['UK|zone_malacca'] =
    { target: 'UK', zoneId: 'zone_malacca', strength: 40, lastUsedTurn: 1 };
  globalThis.SolomonHistorical.setPair(stAllyShock, 'UK', 'US', { alignment: 'ally', war: false });
  const allyShock = intelR.applyOccupationShock(stAllyShock,
    stAllyShock.bases.find((b) => b.id === 'singapore'), 'UK', 'US', [], 'JP');
  check('諜報戦の残り監査: 同盟内移転では占領ショックが起きない',
    allyShock.length === 0
    && stAllyShock.intelligence.networks.JP['UK|zone_malacca'].strength === 40,
    JSON.stringify(allyShock));
} catch (e) { check('諜報戦の残り2026-12-29回帰', false, e.stack); }

console.log('[全体点検2026-12-29] 回帰');
try {
  const C = globalThis.SolomonConstants;
  check('全体点検: 日付変更線跨ぎの補間・円平均が反対側へ飛ばない',
    Math.abs(C.interpLon(178, -178, 0.25) - 179) < 1e-9
    && Math.abs(C.interpLon(-178, 178, 0.5)) === 180
    && Math.abs(C.meanLon([179, -179])) === 180
    && Math.abs(C.meanLon([170, -170])) === 180
    && C.meanLon([]) === 0);
  // 通商破壊: 任務「通商破壊」の艦隊が同一海域・半径内の敵船団を襲撃する
  const stRaid = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stRaid.mode = 'strategic'; stRaid.eraYear = 1942; stRaid.eraMonth = 8;
  const mkShip = (classKey, name) => ({ classKey, name, sunk: false, torpCount: 8 });
  const raider = { id: 'raid_test', name: '通商破壊隊', short: '通商破壊隊', owner: 'JP', type: 'SS',
    lat: 20, lon: 144, strategicZoneId: 'zone_marianas', dockedBaseId: null,
    mission: 'raiding', subDepth: 'periscope', ships: [mkShip('i6_ss', '伊6')] };
  const convoyNear = { id: 'convoy_near', name: '近距離船団', short: '近距離船団', owner: 'US', type: 'TP',
    lat: 20.5, lon: 144.5, strategicZoneId: 'zone_marianas', dockedBaseId: null,
    ships: [mkShip('tp_transport', '輸送船1')] };
  const convoyFar = { id: 'convoy_far', name: '遠距離船団', short: '遠距離船団', owner: 'US', type: 'TP',
    lat: 35, lon: 160, strategicZoneId: 'zone_marianas', dockedBaseId: null,
    ships: [mkShip('tp_transport', '輸送船2')] };
  globalThis.SolomonHistorical.setPair(stRaid, 'JP', 'US', { war: true, alignment: 'hostile' });
  stRaid.fleets = [raider, convoyFar, convoyNear];
  stRaid.pendingEncounters = [];
  const zone = world.STRATEGIC_SEA_ZONES.find((z) => z.id === 'zone_marianas');
  const raidRes = api.resolveStrategicCommerceRaiding(stRaid, [zone], 1942, 8);
  check('全体点検: 通商破壊任務が半径内の敵船団だけを対象にする',
    raidRes.reports.length === 1 && raidRes.reports[0].convoyName === '近距離船団',
    JSON.stringify(raidRes.reports));
  stRaid.pendingEncounters = [{ id: 'enc_raid', fleetIds: ['raid_test'] }];
  check('全体点検: 判断待ち海戦の参加艦隊は通商破壊で二重解決しない',
    api.resolveStrategicCommerceRaiding(stRaid, [zone], 1942, 8).reports.length === 0);
  // セーブ正規化: waypoint異常値とturnDays
  const stSave = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stSave.strategicTurnDays = 7;
  stSave.fleets[0].waypoints = [[10, 190], [null, 'x'], 'bad', [999, -190], [5, 135]];
  const restored = api.importStrategicSaveData(api.exportStrategicSaveData(stSave));
  check('全体点検: waypoint異常値が除去・正規化されturnDaysは3固定',
    restored.strategicTurnDays === 3
    && JSON.stringify(restored.fleets[0].waypoints) === JSON.stringify([[10, -170], [90, 170], [5, 135]]),
    JSON.stringify(restored.fleets[0].waypoints));
  check('全体点検: isFriendly正本と沿岸上限正本が公開されている',
    api.isFriendlyFaction('JP', 'JP') === true
    && api.isFriendlyFaction('NEUTRAL', 'JP') === false
    && api.shipCoastalMaxNm({}) === api.RIVERINE_COASTAL_MAX_NM
    && api.shipCoastalMaxNm({ coastalMaxNm: 120 }) === 120);
} catch (e) { check('全体点検2026-12-29回帰', false, e.stack); }


console.log('[地上進撃AI] 回帰');
try {
  const ground = globalThis.SolomonGround;
  // 共通判断: 橋頭堡2,410名が守備12,600名へ突撃しない（待機）
  const jpPlan = ground.evaluateGroundAdvancePlan({ ownMen: 2410,
    estimatedDefMen: 12600, estHours: 40, remainingHours: 72,
    food: 500, ammo: 500, supplyEff: 0.75, orgPct: 95, personality: {} });
  check('地上進撃: 兵力比が足りなければ橋頭堡を保持する',
    jpPlan.decision === 'hold' && jpPlan.availableMen < jpPlan.needMen
    && jpPlan.reserveMen >= 600, JSON.stringify(jpPlan));
  // 兵力・補給・時間が揃えば進撃（準備時間つき）
  const usPlan = ground.evaluateGroundAdvancePlan({ ownMen: 10800,
    estimatedDefMen: 618, estHours: 40, remainingHours: 200,
    food: 1200, ammo: 950, supplyEff: 0.75, orgPct: 95,
    personality: { caution: 0.3, logisticsCare: 0.65, aggression: 0.25 } });
  check('地上進撃: 条件が揃えば進撃し、投入は上限まで・守備が残る',
    usPlan.decision === 'advance' && usPlan.marchMenCap <= usPlan.availableMen
    && usPlan.reserveMen >= 3000 && usPlan.preparationHours >= 24,
    JSON.stringify(usPlan));
  // 補給不足は待機、崩壊＋圧倒的敵＋退路ありは撤収
  const thinPlan = ground.evaluateGroundAdvancePlan({ ownMen: 10800,
    estimatedDefMen: 618, estHours: 40, remainingHours: 200,
    food: 0, ammo: 0, supplyEff: 0.75, orgPct: 95, personality: {} });
  const withdrawPlan = ground.evaluateGroundAdvancePlan({ ownMen: 1000,
    estimatedDefMen: 500, estHours: 20, remainingHours: 72,
    food: 0, ammo: 0, supplyEff: 0.75, orgPct: 30, personality: {},
    adjacentThreatMen: 5000, hasRetreatRoute: true });
  check('地上進撃: 補給不足は待機、崩壊時は撤収を選ぶ',
    thinPlan.decision === 'hold' && withdrawPlan.decision === 'withdraw',
    JSON.stringify({ thinPlan, withdrawPlan }));
  // 非鉄道陸路の見積もりは歴史システム初期化を誘発せず、行軍時間は従来どおり
  // 中立拠点への見積もりで歴史システム初期化が起きないことを見る
  // （交戦判定は前段テストの外交状態に引かれるため中立で切り分ける）
  const miniFrom = { id: 'mini_from', short: '出発地', owner: 'JP',
    landRoutes: [{ to: 'mini_to', terrain: 'coastal_track', nm: 15 }],
    groundUnits: [{ id: 'mini_u', name: 'テスト部隊', owner: 'JP',
      category: 'infantry', manpower: 1000, orgPct: 95, equipment: {} }] };
  const miniTo = { id: 'mini_to', short: '目的地', owner: 'NEUTRAL', groundUnits: [] };
  const mini = { eraYear: 1942, eraMonth: 8, currentTurn: 1, bases: [miniFrom, miniTo] };
  const quote = ground.landMarchQuote(miniFrom, 'mini_to', ['mini_u'], mini, 'JP');
  check('地上進撃: 沿岸道の見積もりで歴史システムを初期化しない',
    quote.ok && quote.congestion === 2.5 && quote.estHours === 40 && !mini.historical,
    JSON.stringify({ quote: { ok: quote.ok, reason: quote.reason,
      estHours: quote.estHours, congestion: quote.congestion },
      historical: Boolean(mini.historical) }));
  const tac = api.createBattleState({ scenarioId: 'short_1942_08_24',
    eraYear: 1942, eraMonth: 8, eraDay: 24, playerSide: 'JP' });
  api.declareWar(tac, 'JP', 'US', []);
  // 戦術AI: 日本軍は待機（無謀な進撃なし）、米軍は準備を経てから進撃
  const tacAi = globalThis.SolomonTacticalAI;
  const jpLogs = [];
  const jpLaunched = tacAi.runAiGroundAdvance(tac, 'JP',
    { turn: 2, eraYear: 1942, eraMonth: 8, personality: {}, viewerSide: 'JP', logs: jpLogs });
  check('地上進撃: ソロモンで日本軍AIは橋頭堡を保持する',
    jpLaunched === 0
    && tac.aiGroundAdvance.JP.decisions['tassafaronga>guadalcanal'].decision === 'hold',
    JSON.stringify(tac.aiGroundAdvance.JP.decisions));
  const usLogs = [];
  const within72 = tacAi.runAiGroundAdvance(tac, 'US',
    { turn: 2, eraYear: 1942, eraMonth: 8, personality: {}, viewerSide: 'JP', logs: usLogs });
  check('地上進撃: 72時間では準備込みで間に合わず米軍AIは準備を始めない',
    within72 === 0 && !tac.aiGroundAdvance.US.prep['guadalcanal>tassafaronga']
    && tac.aiGroundAdvance.US.decisions['guadalcanal>tassafaronga'].decision === 'hold',
    JSON.stringify(tac.aiGroundAdvance.US));
  tac.maxTurn = 200;
  const prepLaunched = tacAi.runAiGroundAdvance(tac, 'US',
    { turn: 2, eraYear: 1942, eraMonth: 8, personality: {}, viewerSide: 'JP', logs: usLogs });
  const laterLaunched = tacAi.runAiGroundAdvance(tac, 'US',
    { turn: 60, eraYear: 1942, eraMonth: 8, personality: {}, viewerSide: 'JP', logs: usLogs });
  const henderson = tac.bases.find((b) => b.id === 'guadalcanal');
  const marching = henderson.groundUnits.filter((u) => u.marching?.toBaseId === 'tassafaronga');
  const reserve = henderson.groundUnits.filter((u) => !u.marching && u.owner === 'US')
    .reduce((a, u) => a + (u.manpower || 0), 0);
  check('地上進撃: 米軍AIは準備後に進撃し、守備を残し、敵兵力は伏せる',
    prepLaunched === 0 && laterLaunched === 1 && marching.length >= 1
    && reserve >= 4000
    && usLogs.some((x) => x.includes('敵陸上部隊') && !/\d+名/.test(x)),
    JSON.stringify({ prepLaunched, laterLaunched, reserve, usLogs }));
  // 戦略AI一般化: 英軍が準備1ターンを経て隣接敵拠点へ進撃する。
  // タイなど同盟要請で動く陣営は一般経路では動かない。
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  st.eraYear = 1942; st.eraMonth = 2; st.currentTurn = 10;
  const hist = globalThis.SolomonHistorical;
  hist.setPair(st, 'UK', 'TH', { alignment: 'hostile', war: true });
  const lashio = st.bases.find((b) => b.id === 'lashio');
  const chiangMai = st.bases.find((b) => b.id === 'chiang_mai');
  st.bases.forEach((b) => { if (b.owner === 'UK' && b.id !== 'lashio') b.groundUnits = []; });
  lashio.groundUnits = [{ id: 'uk_adv_test', owner: 'UK', name: '英軍テスト部隊',
    category: 'infantry', manpower: 20000, orgPct: 95, equipment: {} }];
  lashio.food = 8000; lashio.ammo = 8000;
  chiangMai.groundUnits = [{ id: 'th_def_test', owner: 'TH', name: 'タイ軍テスト守備隊',
    category: 'infantry', manpower: 500, orgPct: 90, equipment: {} }];
  const ai = globalThis.SolomonStrategicAI;
  const firstTurn = ai.runAiLandOffensive(st, 'UK', 1942, 2, []);
  st.currentTurn = 11;
  const secondTurn = ai.runAiLandOffensive(st, 'UK', 1942, 2, []);
  check('地上進撃: 戦略AI一般陣営は準備後に隣接拠点へ進撃する',
    firstTurn === 0 && secondTurn === 1
    && lashio.groundUnits.some((u) => u.marching?.toBaseId === 'chiang_mai')
    && lashio.groundUnits.filter((u) => !u.marching)
      .reduce((a, u) => a + (u.manpower || 0), 0) >= 6000,
    JSON.stringify({ firstTurn, secondTurn,
      units: lashio.groundUnits.map((u) => [u.manpower, u.marching?.toBaseId || null]) }));
  const thFirst = ai.runAiLandOffensive(st, 'TH', 1942, 2, []);
  st.currentTurn = 12;
  const thSecond = ai.runAiLandOffensive(st, 'TH', 1942, 2, []);
  check('地上進撃: 同盟要請で動く陣営は一般経路では進撃しない',
    thFirst === 0 && thSecond === 0
    && !st.aiGroundAdvancePrep?.TH
    && !chiangMai.groundUnits.some((u) => u.owner === 'TH' && u.marching),
    JSON.stringify({ thFirst, thSecond, prep: st.aiGroundAdvancePrep?.TH }));
  // 監査回帰: 異常値は守備0と誤認しない
  const nanPlan = ground.evaluateGroundAdvancePlan({ ownMen: 10000,
    estimatedDefMen: NaN, estHours: 10, remainingHours: NaN,
    food: 1000, ammo: 1000, orgPct: 95, personality: {} });
  const nullPlan = ground.evaluateGroundAdvancePlan(null);
  check('地上進撃監査: 推定NaNは中規模扱い・null入力でも例外なし',
    nanPlan.estimatedDefMen === 1000 && nullPlan.decision === 'hold',
    JSON.stringify({ nanPlan, nullPlan }));
  // 監査回帰: 複数陸路は利用可能な代替路を選ぶ
  const multiFrom = { id: 'multi_from', short: '出発地', owner: 'JP',
    landRoutes: [
      { to: 'multi_to', terrain: 'coastal_track', nm: 15, name: '未開通路', openedYear: 1950 },
      { to: 'multi_to', terrain: 'coastal_track', nm: 20, name: '開通済み路', openedYear: 1930 }],
    groundUnits: [{ id: 'multi_u', name: 'テスト部隊', owner: 'JP',
      category: 'infantry', manpower: 1000, orgPct: 95, equipment: {} }] };
  const multiTo = { id: 'multi_to', short: '目的地', owner: 'NEUTRAL', groundUnits: [] };
  const multiQuote = ground.landMarchQuote(multiFrom, 'multi_to', ['multi_u'],
    { eraYear: 1942, eraMonth: 8, currentTurn: 1, bases: [multiFrom, multiTo] }, 'JP');
  check('地上進撃監査: 複数陸路では開通済みの代替路を使う',
    multiQuote.ok && multiQuote.route.name === '開通済み路',
    JSON.stringify(multiQuote));
  // 監査回帰: 分割で属性と充足クレジットが保存される
  const splitUnit = { id: 'split_u', name: '分割テスト部隊', owner: 'JP',
    category: 'infantry', manpower: 10000, orgPct: 90, equipment: {},
    templateKey: 'tmpl_x', templateLabel: 'テスト編成', experience: 0.7,
    establishment: 10000, equipmentFillSeeded: true,
    equipmentCreditByCat: { infantryWeapon: 2.02 } };
  const splitRes = ground.splitGroundDetachment(splitUnit, 5000, 3, 'adv');
  const creditSum = (splitUnit.equipmentCreditByCat.infantryWeapon || 0)
    + (splitRes.unit.equipmentCreditByCat.infantryWeapon || 0);
  ground.restoreGroundDetachment(splitUnit, splitRes.unit);
  ground.restoreGroundDetachment(splitUnit, splitRes.unit);
  check('地上進撃監査: 分割で属性保持・クレジット保存・二重復元なし',
    splitRes.unit.templateKey === 'tmpl_x' && splitRes.unit.experience === 0.7
    && Math.abs(creditSum - 2.02) < 1e-9 && splitUnit.manpower === 10000,
    JSON.stringify({ splitUnit, creditSum }));
  // 監査回帰: 戦術の進撃準備は保存・復元で残り、判断記録は保存へ出ない
  const tacSave = api.createBattleState({ scenarioId: 'short_1942_08_24',
    eraYear: 1942, eraMonth: 8, eraDay: 24, playerSide: 'JP', currentTurn: 10 });
  tacSave.aiGroundAdvance = { US: {
    prep: { 'guadalcanal>tassafaronga': { sinceTurn: 5, lastSeenTurn: 10 } },
    decisions: { 'guadalcanal>tassafaronga': { ownMen: 9999 } },
    launched: [], history: [{ kind: 'decision' }], cooldownUntilTurn: 0 } };
  const exportedTac = api.exportBattleState(tacSave);
  const restoredTac = api.importBattleState(JSON.stringify(exportedTac));
  check('地上進撃監査: 戦術の準備は復元され判断記録は保存へ出ない',
    restoredTac.aiGroundAdvance.US.prep['guadalcanal>tassafaronga'].sinceTurn === 5
    && !exportedTac.aiGroundAdvance.US.decisions
    && !exportedTac.aiGroundAdvance.US.history,
    JSON.stringify(exportedTac.aiGroundAdvance));
} catch (e) { check('地上進撃AI回帰', false, e.stack); }


try {
  // 戦果申告と推定誤差の残り（2027-01-01）回帰
  const rngBeforeCE = globalThis.SolomonRng.getState();
  const ceBase = { id: 'ce_base', short: 'CE', owner: 'US', lat: 0, lon: 0,
    airType: 'airfield', airbaseLv: 3, portLv: 2, runwayDamage: 10,
    fortLevel: 5, minefields: 9, airUnits: { f4f_wildcat: 40 },
    groundUnits: [{ owner: 'US', manpower: 5000, marching: false }],
    facilities: {}, industry: {}, intel: {} };
  // 詳細1では要塞帯だけ記録し地雷原は未確認、詳細2で地雷原帯も記録
  api.recordBaseIntelSnapshot(ceBase, 'JP', { turn: 10, detailLevel: 1, eraYear: 1942 });
  const ceLv1 = { ...ceBase.intel.JP };
  api.recordBaseIntelSnapshot(ceBase, 'JP', { turn: 11, detailLevel: 2, eraYear: 1942,
    isCombatReport: true, combatReportText: '地上駐機約30機撃破と報告' });
  const ceSnap = ceBase.intel.JP;
  check('残り: 要塞・地雷原は推定帯だけ記録し正確値を残さない',
    [0, 1, 2.5, 4.5].includes(ceLv1.estFortBand) && ceLv1.estMinefieldBand == null
    && [0, 1, 2.5, 4.5].includes(ceSnap.estFortBand)
    && [0, 1.5, 4, 8].includes(ceSnap.estMinefieldBand)
    && ceSnap.combatReportTurn === 11 && !ceSnap.claimCorrectionText,
    JSON.stringify({ ceLv1, ceSnap }));
  // 後日偵察で訂正文が付き、推定ビューは帯だけを返す
  ceBase.airUnits = { f4f_wildcat: 5 };
  api.recordBaseIntelSnapshot(ceBase, 'JP', { turn: 13, detailLevel: 2, eraYear: 1942 });
  const ceEst = api.estimateBaseForObserver(ceBase, 'JP', 13);
  check('残り: 後日偵察で戦果申告の訂正が付き推定ビューは帯のみ',
    ceBase.intel.JP.claimCorrectionText.includes('後日偵察による訂正')
    && ceBase.intel.JP.claimCorrectionText.includes('未確認の申告')
    && ceBase.intel.JP.claimCorrectionTurn === 13
    && [0, 1, 2.5, 4.5].includes(ceEst.estFortBand)
    && [0, 1.5, 4, 8].includes(ceEst.estMinefieldBand)
    && api.fortBandLabel(null).includes('不明')
    && api.minefieldBandLabel(0).includes('確認できず'),
    JSON.stringify({ corr: ceBase.intel.JP.claimCorrectionText, ceEst }));
  // 使用権のみ友好分類の共通化
  const ceAccess = { ...ceBase, id: 'ce_access', owner: 'FR', accessOwner: 'JP',
    groundUnits: [{ owner: 'JP', manpower: 3000, marching: false },
      { owner: 'FR', manpower: 1000, marching: false }], intel: {} };
  const ceAccessEst = api.estimateBaseForObserver(ceAccess, 'JP', 13);
  check('残り: 使用権のみは友好側・概況で使用権駐留も守備推定に入る',
    api.baseDisclosureForObserver(ceAccess, 'JP') === 'access'
    && api.isFriendlyDisclosureBase(ceAccess, 'JP') === true
    && api.isFriendlyDisclosureBase(ceBase, 'JP') === false
    && ceAccessEst.disclosure === 'access' && ceAccessEst.defMen > 2000
    && [0, 1, 2.5, 4.5].includes(ceAccessEst.estFortBand),
    JSON.stringify(ceAccessEst));
  // 艦隊intel隻数過大寄せは実測悪化で不採用: 平均は真値近傍に留まる
  const reconCE = globalThis.SolomonReconCombat;
  const byRoleCE = {};
  Object.entries(globalThis.SolomonShips.SHIP_CLASSES)
    .forEach(([k, v]) => { if (!byRoleCE[v.role]) byRoleCE[v.role] = k; });
  let fleetSumCE = 0; const fleetNCE = 2000;
  for (let i = 0; i < fleetNCE; i++) {
    const f = { id: `ce_f${i}`, short: 'ce', owner: 'US', type: 'CV',
      ships: [['CV', 2], ['CA', 2], ['DD', 8]].flatMap(([role, n]) =>
        Array.from({ length: n }, () => ({ classKey: byRoleCE[role], sunk: false }))) };
    fleetSumCE += reconCE.generateEstimatedReport(f, 3,
      { observer: 'JP', turn: 1000 + i, eraYear: 1935 }).count;
  }
  check('残り: 艦隊推定隻数の過大寄せは不採用で平均は真値近傍',
    fleetSumCE / fleetNCE > 11.5 && fleetSumCE / fleetNCE < 12.5,
    `mean=${fleetSumCE / fleetNCE}`);
  // 鉄道intel過大寄せ: 索敵由来は良好側へ寄り、戦果報告由来は寄せない
  const histCE = globalThis.SolomonHistorical;
  const stCE = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histCE.ensureHistoricalSystems(stCE); histCE.ensureRailways(stCE);
  const railDefsCE = histCE.allRailwayDefs(stCE).slice(0, 300);
  const bandIdxCE = { '不通': 0, '大破': 1, '一部損傷': 2, '良好': 3 };
  const railMeanCE = (source) => {
    let sum = 0, n = 0;
    railDefsCE.forEach((rw, i) => {
      histCE.ensureRailways(stCE)[rw.id].condition = 60; // 真帯=一部損傷(2)
      stCE.currentTurn = 500 + i;
      if (stCE.historical.railIntel?.JP) delete stCE.historical.railIntel.JP[rw.id];
      const snap = histCE.recordRailIntel(stCE, 'JP', rw.id, source, { detailLevel: 1, force: true });
      if (snap) { sum += bandIdxCE[snap.conditionBand]; n++; }
    });
    return sum / Math.max(1, n);
  };
  const railReconCE = railMeanCE('索敵・偵察');
  const railClaimCE = railMeanCE('戦果報告');
  check('残り: 鉄道intelは索敵由来だけ良好側へ寄る',
    railReconCE > railClaimCE + 0.02 && railReconCE > 2,
    `recon=${railReconCE} claim=${railClaimCE}`);
  // 甲板格納火災: 敵側は集約先へ積み個別行を出さない
  const deckShipCE = { name: 'CE空母', classKey: 'akagi_cv',
    airUnits: { zero_52: 20 }, parts: [] };
  globalThis.SolomonShips.ensureShipState(deckShipCE);
  const hangarCE = deckShipCE.parts.find((pt) => pt.type === 'hangar');
  hangarCE.armor = 0; deckShipCE.parts = [hangarCE];
  const sinkCE = { destroyed: 0, damaged: 0 };
  const rngStateCE = globalThis.SolomonRng.getState();
  globalThis.SolomonRng.setSeed(20270101);
  for (let i = 0; i < 80 && sinkCE.destroyed + sinkCE.damaged === 0; i++) {
    hangarCE.hp = 100; hangarCE.fire = 0; hangarCE.flood = 0;
    deckShipCE.sunk = false; deckShipCE.airUnits = { zero_52: 20 };
    delete deckShipCE.airDeckFireStageApplied; delete deckShipCE.airRepairQueue;
    const logsCE = globalThis.SolomonShips.applyHitToShip(deckShipCE,
      { kind: 'bomb', penetration: 30, power: 20, reportFriendly: false, claimSink: sinkCE });
    if (logsCE.length) throw new Error(`敵個別行が出た: ${logsCE.join('/')}`);
  }
  globalThis.SolomonRng.setState(rngStateCE);
  check('残り: 甲板火災は敵個別行なしで集約先へ積まれる',
    sinkCE.destroyed + sinkCE.damaged > 0, JSON.stringify(sinkCE));
  // 監査2027-01-01: 同盟・使用権概況帯は10ターン単位で安定し揺れない
  const ceAllyBand = (t) => api.estimateBaseForObserver(
    { ...ceAccess, fortLevel: 0, minefields: 0 }, 'JP', t).estFortBand;
  check('残り監査: 概況の要塞帯は10ターン単位で安定する',
    ceAllyBand(11) === ceAllyBand(19) && ceAllyBand(21) === ceAllyBand(29),
    `${ceAllyBand(11)}/${ceAllyBand(19)}/${ceAllyBand(21)}/${ceAllyBand(29)}`);
  // 監査2027-01-01: 訂正は戦果申告を含む報告だけに付き、断定文面にしない
  const ceLanding = { ...ceBase, id: 'ce_landing', intel: {} };
  api.recordBaseIntelSnapshot(ceLanding, 'JP', { turn: 10, detailLevel: 2,
    eraYear: 1942, isCombatReport: true,
    combatReportText: '強襲上陸実施（歩兵／橋頭堡確保）' });
  api.recordBaseIntelSnapshot(ceLanding, 'JP', { turn: 12, detailLevel: 2, eraYear: 1942 });
  check('残り監査: 上陸実施報告に撃破訂正を付けず訂正文は断定しない',
    !ceLanding.intel.JP.claimCorrectionText
    && !ceBase.intel.JP.claimCorrectionText.includes('確認できていません'),
    JSON.stringify({ landing: ceLanding.intel.JP.claimCorrectionText,
      corr: ceBase.intel.JP.claimCorrectionText }));
  // 監査2027-01-01: 使用権拠点が索敵源になり、未来ターン記録は推定に出ない
  const ceAccessSrc = { id: 'ce_acc_src', owner: 'FR', accessOwner: 'JP',
    lat: 0, lon: 0, airType: 'airfield', airbaseLv: 3, portLv: 2,
    groundUnits: [], airUnits: {}, facilities: {}, industry: {}, intel: {} };
  const ceEnemyNear = { ...ceBase, id: 'ce_enemy_near', lat: 0, lon: 1, intel: {} };
  api.updateStrategicBaseIntel(
    { bases: [ceAccessSrc, ceEnemyNear], fleets: [], factions: {} },
    'JP', 10, 1942, 1);
  const ceFuture = { ...ceBase, id: 'ce_future',
    intel: { JP: { ...ceBase.intel.JP, estFortTurn: 99, estMinefieldTurn: 99 } } };
  const ceFutureEst = api.estimateBaseForObserver(ceFuture, 'JP', 13);
  check('残り監査: 使用権拠点が索敵源になり未来記録は推定に出ない',
    ceEnemyNear.intel.JP.everInspected === true
    && ceFutureEst.estFortBand == null && ceFutureEst.estMinefieldBand == null,
    JSON.stringify({ near: ceEnemyNear.intel.JP.everInspected, ceFutureEst }));
  // 監査2027-01-01: 戦果メモは記録時点で浄化される
  const ceClean = { ...ceBase, id: 'ce_clean', intel: {} };
  api.recordBaseIntelSnapshot(ceClean, 'JP', { turn: 10, detailLevel: 2,
    eraYear: 1942, isCombatReport: true,
    combatReportText: '<b>地上駐機約30機撃破と報告</b>' });
  check('残り監査: 戦果メモは記録時点で浄化される',
    !/[<>]/.test(ceClean.intel.JP.combatReportText),
    ceClean.intel.JP.combatReportText);
  check('残り: 推定・訂正・分類で乱数列を消費しない',
    globalThis.SolomonRng.getState() === rngBeforeCE);
} catch (e) { check('戦果申告と推定誤差の残り回帰', false, e.stack); }


console.log('[拠点の個性・地形系試作] 回帰');
try {
  const traitIds = Object.keys(api.BASE_TERRAIN_TRAITS || {});
  const stTrait = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const baseIdsTrait = new Set(stTrait.bases.map((b) => b.id));
  check('地形個性: 34拠点（試作18＋第6段階16）が全て実在し、倍率は小さくプラスとマイナスを持つ',
    traitIds.length === 34 && traitIds.every((id) => baseIdsTrait.has(id))
    && traitIds.every((id) => {
      const t = api.getBaseTerrainTrait({ id, fortLevel: 5 }); // 洞窟系は要塞化後にプラスが出る
      const vals = [t.defenderMul, t.shellingMul, t.runwayRepairMul, t.fortifyCostMul, t.coastalMul];
      // 方向込み判定: 守備・復旧・沿岸は1超がプラス、被害・費用は1未満がプラス
      const plus = t.defenderMul > 1 || t.shellingMul < 1 || t.runwayRepairMul > 1
        || t.fortifyCostMul < 1 || t.coastalMul > 1;
      const minus = t.defenderMul < 1 || t.shellingMul > 1 || t.runwayRepairMul < 1
        || t.fortifyCostMul > 1 || t.coastalMul < 1;
      return t.hasTrait && t.label && t.text
        && vals.every((v) => v >= 0.70 && v <= 1.40) && plus && minus;
    }),
    JSON.stringify(traitIds));
  const iwo0 = api.getBaseTerrainTrait({ id: 'iwo_jima', fortLevel: 0 });
  const iwo5 = api.getBaseTerrainTrait({ id: 'iwo_jima', fortLevel: 5 });
  const naha0 = api.getBaseTerrainTrait({ id: 'naha', fortLevel: 0 });
  const naha5 = api.getBaseTerrainTrait({ id: 'naha', fortLevel: 5 });
  check('地形個性: 硫黄島・那覇は要塞化で洞窟陣地が強くなるが費用は重い',
    iwo5.defenderMul > iwo0.defenderMul && iwo5.shellingMul < iwo0.shellingMul
    && naha5.defenderMul > naha0.defenderMul && naha5.shellingMul < naha0.shellingMul
    && iwo0.fortifyCostMul > 1 && naha0.fortifyCostMul > 1
    && api.getBaseTerrainTrait({ id: 'tokyo', fortLevel: 5 }).hasTrait === false,
    JSON.stringify({ iwo0, iwo5, naha0, naha5 }));
  // 監査是正: 洞窟陣地は要塞化前には効かず、要塞耐久が落ちれば効きも落ちる。
  // 改竄ID（__proto__等）で個性あり扱いにならない。
  const peleliu0 = api.getBaseTerrainTrait({ id: 'peleliu', fortLevel: 0 });
  const peleliu5 = api.getBaseTerrainTrait({ id: 'peleliu', fortLevel: 5 });
  const iwoWorn = api.getBaseTerrainTrait({ id: 'iwo_jima', fortLevel: 5, fortIntegrity: 20 });
  check('地形個性監査: 陣地は要塞化で育ち、耐久低下と改竄IDに耐える',
    iwo0.defenderMul === 1 && iwo0.shellingMul === 1
    && naha0.defenderMul === 1 && naha0.shellingMul === 1
    && peleliu5.defenderMul > peleliu0.defenderMul
    && peleliu5.shellingMul < peleliu0.shellingMul
    && iwoWorn.defenderMul < iwo5.defenderMul
    && iwoWorn.shellingMul > iwo5.shellingMul
    && api.getBaseTerrainTrait({ id: '__proto__', fortLevel: 5 }).hasTrait === false
    && api.getBaseTerrainTrait({ id: 'constructor', fortLevel: 5 }).hasTrait === false
    && api.getBaseTerrainTrait({ id: 'iwo_jima', fortLevel: 'x' }).defenderMul === 1,
    JSON.stringify({ peleliu0, peleliu5, iwoWorn }));
  // 第6段階: 拡張16拠点。洞窟・窑洞・環礁陣地は要塞Lv連動で、要塞化前は
  // 自然地形分だけ。気候系使用済みと大都市型は重ねず、他系統とは
  // 既存の重なり（港湾2・気候2）以外で重ならない。
  const stage6Terrain = ['eniwetok', 'ulithi', 'tinian', 'miyako', 'ishigaki',
    'amami_oshima', 'chongqing', 'yanan', 'shanhaiguan', 'zhangjiakou',
    'kokoda', 'baguio', 'nagano', 'cam_ranh', 'port_blair', 'ponape'];
  check('地形個性 第6段階: 拡張16拠点の型と要塞連動が正しく他系統と重ならない',
    stage6Terrain.every((id) => api.BASE_TERRAIN_TRAITS[id]
      && !api.BASE_INDUSTRY_TRAITS[id] && !api.BASE_PORT_TRAITS[id]
      && !api.BASE_CLIMATE_TRAITS[id] && !api.BASE_TRANSPORT_TRAITS[id])
    && api.getBaseTerrainTrait({ id: 'miyako', fortLevel: 0 }).defenderMul === 1
    && api.getBaseTerrainTrait({ id: 'miyako', fortLevel: 5 }).defenderMul > 1
    && api.getBaseTerrainTrait({ id: 'miyako', fortLevel: 5 }).shellingMul < 1
    && api.getBaseTerrainTrait({ id: 'yanan', fortLevel: 5 }).defenderMul
      > api.getBaseTerrainTrait({ id: 'yanan', fortLevel: 0 }).defenderMul
    && api.getBaseTerrainTrait({ id: 'eniwetok', fortLevel: 0 }).shellingMul > 1
    && api.getBaseTerrainTrait({ id: 'eniwetok', fortLevel: 5 }).defenderMul > 1
    && api.getBaseTerrainTrait({ id: 'ulithi', fortLevel: 0 }).shellingMul < 1
    && api.getBaseTerrainTrait({ id: 'tinian', fortLevel: 0 }).runwayRepairMul > 1
    && api.getBaseTerrainTrait({ id: 'tinian', fortLevel: 0 }).shellingMul > 1
    && api.getBaseTerrainTrait({ id: 'chongqing', fortLevel: 0 }).defenderMul > 1
    && api.getBaseTerrainTrait({ id: 'kokoda', fortLevel: 0 }).defenderMul
      > api.getBaseTerrainTrait({ id: 'baguio', fortLevel: 0 }).defenderMul
    && api.getBaseTerrainTrait({ id: 'cam_ranh', fortLevel: 0 }).coastalMul > 1
    && api.getBaseTerrainTrait({ id: 'port_blair', fortLevel: 0 }).shellingMul > 1
    && ['kwajalein', 'paramushiro', 'etorofu', 'imphal', 'tokyo', 'osaka', 'nagoya']
      .every((id) => !api.BASE_TERRAIN_TRAITS[id]),
    JSON.stringify(stage6Terrain));
  // 守備戦力・沿岸防御・滑走路復旧への配線
  const mkTraitBase = (id) => ({ id, owner: 'JP', ammo: 500, food: 500, fuel: 500,
    cement: 500, fortLevel: 0, minefields: 0, airType: 'airfield', airbaseLv: 3,
    runwayDamage: 50, facilities: {}, groundUnits: [{ owner: 'JP', manpower: 5000,
      orgPct: 100, equipment: {} }] });
  const groundTrait = globalThis.SolomonGround;
  const peleliuBase = mkTraitBase('peleliu');
  const plainBase = mkTraitBase('tokyo');
  const defPeleliu = groundTrait.calcGroundForceCombatPower(
    peleliuBase.groundUnits, peleliuBase, true, {}).power;
  const defPlain = groundTrait.calcGroundForceCombatPower(
    plainBase.groundUnits, plainBase, true, {}).power;
  const wakeBase = mkTraitBase('wake');
  wakeBase.groundUnits = [{ owner: 'JP', manpower: 1000, orgPct: 100, equipment: {} }];
  const plainCoastal = mkTraitBase('tokyo');
  plainCoastal.groundUnits = [{ owner: 'JP', manpower: 1000, orgPct: 100, equipment: {} }];
  check('地形個性: 守備戦力と沿岸防御へ配線される',
    defPeleliu > defPlain
    && api.summarizeBaseDefense(wakeBase).coastalDefense
      > api.summarizeBaseDefense(plainCoastal).coastalDefense,
    JSON.stringify({ defPeleliu, defPlain,
      wake: api.summarizeBaseDefense(wakeBase).coastalDefense,
      plain: api.summarizeBaseDefense(plainCoastal).coastalDefense }));
  const repairSlow = mkTraitBase('rabaul');
  const repairFast = mkTraitBase('pearl_harbor');
  repairSlow.groundUnits = []; repairFast.groundUnits = [];
  api.processHourlyBaseRepairs([repairSlow, repairFast], 'JP', {});
  check('地形個性: ラバウルは復旧が遅く真珠湾は速い',
    repairSlow.runwayDamage > repairFast.runwayDamage,
    JSON.stringify({ slow: repairSlow.runwayDamage, fast: repairFast.runwayDamage }));
  // UI・wiki・戦闘経路の配線（ソース確認）
  const appSrcTrait = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  const wikiSrcTrait = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  const groundSrcTrait = fs.readFileSync(path.join(root, 'data/ground.js'), 'utf8');
  const shipsSrcTrait = fs.readFileSync(path.join(root, 'data/ships.js'), 'utf8');
  const airSrcTrait = fs.readFileSync(path.join(root, 'data/aircraft.js'), 'utf8');
  check('地形個性: 詳細表示・要塞化費用・wiki・砲爆撃経路へ配線される',
    appSrcTrait.includes('terrainTraitHtml')
    && appSrcTrait.includes('fortifyCostMul')
    && wikiSrcTrait.includes('base-terrain-personality')
    && groundSrcTrait.includes('traitShellingMul')
    && shipsSrcTrait.includes('getBaseTerrainTrait')
    && airSrcTrait.includes('getBaseTerrainTrait'));
} catch (e) { check('拠点の個性・地形系試作回帰', false, e.stack); }

console.log('[拠点の個性・工業・資源系試作] 回帰');
try {
  const indIds = Object.keys(api.BASE_INDUSTRY_TRAITS || {});
  const stInd = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const baseMapInd = new Map(stInd.bases.map((b) => [b.id, b]));
  check('工業個性: 32拠点（試作16＋第5段階16）が実在し他系統と重ならず、倍率は小さくプラスとマイナスを持つ',
    indIds.length === 32 && indIds.every((id) => baseMapInd.has(id))
    && indIds.every((id) => !api.BASE_TERRAIN_TRAITS[id] && !api.BASE_PORT_TRAITS[id]
      && !api.BASE_CLIMATE_TRAITS[id] && !api.BASE_TRANSPORT_TRAITS[id])
    && indIds.every((id) => {
      const raw = api.BASE_INDUSTRY_TRAITS[id];
      const outs = Object.values(raw.outputMul || {});
      const ins = Object.values(raw.inputMul || {});
      const plus = outs.some((v) => v > 1) || ins.some((v) => v < 1)
        || (raw.repairMul || 1) > 1 || (raw.buildDaysMul || 1) < 1;
      const minus = outs.some((v) => v < 1) || ins.some((v) => v > 1)
        || (raw.burnMul || 1) > 1 || (raw.repairMul || 1) < 1 || (raw.buildDaysMul || 1) > 1;
      return raw.label && raw.text && plus && minus
        && [...outs, ...ins, raw.burnMul || 1, raw.repairMul || 1, raw.buildDaysMul || 1]
          .every((v) => v >= 0.75 && v <= 1.20);
    }),
    JSON.stringify(indIds));
  // 施設連動: 1935年に無い施設（興南アルミ・宇部人造石油・パラオ鉱山）は効かない
  const konan35 = api.getBaseIndustryTrait(baseMapInd.get('konan'));
  const ube35 = api.getBaseIndustryTrait(baseMapInd.get('ube'));
  const palau35 = api.getBaseIndustryTrait(baseMapInd.get('palau'));
  const konanBuilt = api.getBaseIndustryTrait({ id: 'konan', industry: { aluminumSmelter: 2 } });
  check('工業個性: 将来施設は建つまで効かず、改竄ID・異常Lvに耐える',
    konan35.hasTrait && !konan35.active && konan35.burnMul === 1
    && !ube35.active && !palau35.active
    && konanBuilt.active && konanBuilt.outputMul.aluminumSmelter > 1 && konanBuilt.burnMul > 1
    && api.getBaseIndustryTrait({ id: '__proto__', industry: { steelWorks: 2 } }).hasTrait === false
    && api.getBaseIndustryTrait({ id: 'constructor', industry: {} }).hasTrait === false
    && api.getBaseIndustryTrait({ id: 'kamaishi', industry: { steelWorks: 'x' } }).active === false
    && api.getBaseIndustryTrait({ id: 'tokyo', industry: { steelWorks: 2 } }).hasTrait === false,
    JSON.stringify({ konan35, konanBuilt }));
  // 産出・原料消費の配線（同一条件で個性あり／なしを比べる）
  const econInd = globalThis.SolomonStrategicEconomy;
  const cloneForInd = (id, rename) => {
    const b = JSON.parse(JSON.stringify(baseMapInd.get(id)));
    if (rename) b.id = `${id}_plain`;
    b.groundUnits = []; b.groundBattle = null; b.security = 70; b.allyBurdenFactor = 1;
    ['iron', 'heavyOil', 'diesel', 'avgas'].forEach((k) => { b[k] = 0; });
    ['ironOre', 'scrapIron', 'bauxite', 'machineTools', 'food', 'water', 'ammo', 'coal', 'crudeOil'].forEach((k) => { b[k] = 100000; });
    b.maxStock = Object.fromEntries(Object.keys(b.maxStock || {}).map((k) => [k, 1000000]));
    return b;
  };
  const kamaishiSim = econInd.simulateBaseIndustry(cloneForInd('kamaishi'), stInd.factions).breakdown;
  const kamaishiPlain = econInd.simulateBaseIndustry(cloneForInd('kamaishi', true), stInd.factions).breakdown;
  const kitaSim = econInd.simulateBaseIndustry(cloneForInd('kitakyushu'), stInd.factions).breakdown;
  const kitaPlain = econInd.simulateBaseIndustry(cloneForInd('kitakyushu', true), stInd.factions).breakdown;
  const fushunSim = econInd.simulateBaseIndustry(cloneForInd('fushun'), stInd.factions).breakdown;
  const fushunPlain = econInd.simulateBaseIndustry(cloneForInd('fushun', true), stInd.factions).breakdown;
  const palembangSim = econInd.simulateBaseIndustry(cloneForInd('batavia'), stInd.factions).breakdown;
  const palembangPlain = econInd.simulateBaseIndustry(cloneForInd('batavia', true), stInd.factions).breakdown;
  check('工業個性: 製鉄・石炭・精油の産出と原料消費へ配線される',
    kamaishiSim.iron.produced > kamaishiPlain.iron.produced
    && kitaSim.iron.produced > kitaPlain.iron.produced
    && kitaSim.ironOre.consumed > kitaPlain.ironOre.consumed
    && fushunSim.coal.produced > fushunPlain.coal.produced
    && palembangSim.heavyOil.produced > palembangPlain.heavyOil.produced,
    JSON.stringify({ kamaishi: [kamaishiSim.iron.produced, kamaishiPlain.iron.produced],
      kita: [kitaSim.ironOre.consumed, kitaPlain.ironOre.consumed],
      fushun: [fushunSim.coal.produced, fushunPlain.coal.produced],
      palembang: [palembangSim.heavyOil.produced, palembangPlain.heavyOil.produced] }));
  // 増築工期（パラオ鉱山）と対象外施設への不適用
  const palauQ = JSON.parse(JSON.stringify(baseMapInd.get('palau')));
  palauQ.industry = { ...palauQ.industry, bauxiteMine: 1 };
  palauQ.cement = 100000; palauQ.iron = 100000;
  const palauPlainQ = JSON.parse(JSON.stringify(palauQ)); palauPlainQ.id = 'palau_plain';
  const daysTrait = econInd.facilityConstructionQuote(stInd, palauQ, 'bauxiteMine', palauQ.owner).days;
  const daysPlain = econInd.facilityConstructionQuote(stInd, palauPlainQ, 'bauxiteMine', palauQ.owner).days;
  const daysOther = econInd.facilityConstructionQuote(stInd, palauQ, 'cementPlant', palauQ.owner).days;
  const daysOtherPlain = econInd.facilityConstructionQuote(stInd, palauPlainQ, 'cementPlant', palauQ.owner).days;
  check('工業個性: 増築工期は対象施設だけに効く',
    daysTrait > daysPlain && daysOther === daysOtherPlain,
    JSON.stringify({ daysTrait, daysPlain, daysOther, daysOtherPlain }));
  // 第5段階: 拡張16拠点の型と方向。マイナスは増築工期だけにしない
  // （工業系監査の教訓）。非公知（玉門・ペカンバル・コムソモリスク）は
  // 施設が建つまで効かず、敵側AIにも出ない。港湾系使用済みと京浜は重ねない。
  const stage5Ind = ['nagoya', 'nagasaki', 'benxi', 'jixi', 'tangshan', 'datong',
    'taiyuan', 'yumen', 'karaganda', 'komsomolsk', 'okha', 'toyohara',
    'kushiro', 'miri', 'san_diego', 'pekanbaru'];
  check('工業個性 第5段階: 拡張16拠点の型と方向が正しく、非公知は施設連動で敵に出ない',
    stage5Ind.every((id) => {
      const raw = api.BASE_INDUSTRY_TRAITS[id];
      return raw && ((raw.burnMul || 1) > 1 || (raw.repairMul || 1) < 1);
    })
    && api.getBaseIndustryTrait(baseMapInd.get('nagoya')).active
    && api.getBaseIndustryTrait(baseMapInd.get('nagoya')).outputMul.militaryFactory > 1
    && api.getBaseIndustryTrait(baseMapInd.get('tangshan')).outputMul.coalMine > 1
    && api.getBaseIndustryTrait(baseMapInd.get('benxi')).inputMul.steelWorks < 1
    && api.getBaseIndustryTrait(baseMapInd.get('taiyuan')).outputMul.ammoFactory > 1
    && api.getBaseIndustryTrait(baseMapInd.get('miri')).outputMul.oilField > 1
    && !api.getBaseIndustryTrait(baseMapInd.get('yumen')).active
    && !api.getBaseIndustryTrait(baseMapInd.get('pekanbaru')).active
    && !api.getBaseIndustryTrait(baseMapInd.get('komsomolsk')).active
    && api.getBaseIndustryTrait({ id: 'yumen', industry: { oilField: 1 } }).active
    && ['yumen', 'pekanbaru', 'komsomolsk'].every((id) => {
      const foe = api.getBasePersonalityAiFactors(
        { id, industry: { oilField: 2, steelWorks: 2, militaryFactory: 2 } },
        { friendly: false, month: 7 });
      return ['attackDifficulty', 'captureValue', 'holdCost', 'buildEase']
        .every((k) => foe[k] === 1);
    })
    && api.getBasePersonalityAiFactors(
      { id: 'yumen', industry: { oilField: 2 } }, { friendly: true, month: 7 }).captureValue > 1
    && ['osaka', 'kobe', 'wuhan', 'seattle', 'tokyo', 'fuxin'].every(
      (id) => !api.BASE_INDUSTRY_TRAITS[id]),
    JSON.stringify(stage5Ind));
  // 軍需工場集積の配線: 屑鉄・工作機械の一次産出へ1回だけ効き、
  // 製鉄所の個性では屑鉄へ重ねない（二重計上防止）。
  const nagoyaProd = cloneForInd('nagoya');
  const nagoyaPlainProd = cloneForInd('nagoya', true);
  const kamaishiScrap = cloneForInd('kamaishi');
  const kamaishiScrapPlain = cloneForInd('kamaishi', true);
  check('工業個性 第5段階: 軍需工場集積は屑鉄・工作機械へ配線され製鉄個性とは重ならない',
    econInd.getEffectivePrimaryProd(nagoyaProd, 'machineTools')
      > econInd.getEffectivePrimaryProd(nagoyaPlainProd, 'machineTools')
    && econInd.getEffectivePrimaryProd(nagoyaProd, 'scrapIron')
      > econInd.getEffectivePrimaryProd(nagoyaPlainProd, 'scrapIron')
    && econInd.getEffectivePrimaryProd(kamaishiScrap, 'scrapIron')
      === econInd.getEffectivePrimaryProd(kamaishiScrapPlain, 'scrapIron'),
    JSON.stringify({
      mt: [econInd.getEffectivePrimaryProd(nagoyaProd, 'machineTools'),
        econInd.getEffectivePrimaryProd(nagoyaPlainProd, 'machineTools')],
      scrap: [econInd.getEffectivePrimaryProd(nagoyaProd, 'scrapIron'),
        econInd.getEffectivePrimaryProd(nagoyaPlainProd, 'scrapIron')]
    }));
  // UI・wiki・焼失・復旧経路の配線（ソース確認）
  const appSrcInd = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  const wikiSrcInd = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  const econSrcInd = fs.readFileSync(path.join(root, 'game/strategic-economy.js'), 'utf8');
  const shipsSrcInd = fs.readFileSync(path.join(root, 'data/ships.js'), 'utf8');
  const airSrcInd = fs.readFileSync(path.join(root, 'data/aircraft.js'), 'utf8');
  check('工業個性: 詳細表示（敵は公知のみ）・wiki・焼失・復旧経路へ配線される',
    appSrcInd.includes('industryTraitHtml') && appSrcInd.includes('publicKnown')
    && wikiSrcInd.includes('base-industry-personality')
    && econSrcInd.includes('repairMul') && econSrcInd.includes('traitOutputMul')
    && shipsSrcInd.includes('getBaseIndustryTrait') && airSrcInd.includes('getBaseIndustryTrait'));
} catch (e) { check('拠点の個性・工業・資源系試作回帰', false, e.stack); }

console.log('[拠点の個性・港湾・補給系試作] 回帰');
try {
  const portIds = Object.keys(api.BASE_PORT_TRAITS || {});
  const stPort = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const baseMapPort = new Map(stPort.bases.map((b) => [b.id, b]));
  const econPort = globalThis.SolomonStrategicEconomy;
  const histPort = globalThis.SolomonHistorical;
  check('港湾個性: 36拠点（試作16＋第4段階20）が実在し工業・気候・交通系と重ならず地形系とは2拠点だけ重なり、倍率は小さくプラスとマイナスを持つ',
    portIds.length === 36 && portIds.every((id) => baseMapPort.has(id))
    && portIds.every((id) => !api.BASE_INDUSTRY_TRAITS[id] && !api.BASE_CLIMATE_TRAITS[id] && !api.BASE_TRANSPORT_TRAITS[id])
    && JSON.stringify(portIds.filter((id) => api.BASE_TERRAIN_TRAITS[id]).sort())
      === JSON.stringify(['pearl_harbor', 'singapore'])
    && portIds.every((id) => {
      const t = api.getBasePortTrait(baseMapPort.get(id));
      const vals = [t.throughputMul, t.shipRepairMul, t.supplyUseMul,
        t.captureKeepMul, t.mineThreatMul, t.portExpandDaysMul];
      // 方向込み判定: 荷役・修理・機雷・接収は1超がプラス、糧食消費・拡張工期は1未満がプラス
      const plus = t.throughputMul > 1 || t.shipRepairMul > 1 || t.supplyUseMul < 1
        || t.captureKeepMul > 1 || t.mineThreatMul > 1 || t.portExpandDaysMul < 1;
      const minus = t.throughputMul < 1 || t.shipRepairMul < 1 || t.supplyUseMul > 1
        || t.captureKeepMul < 1 || t.mineThreatMul < 1 || t.portExpandDaysMul > 1;
      return t.hasTrait && t.label && t.text && plus && minus
        && vals.every((v) => v >= 0.80 && v <= 1.20);
    }),
    JSON.stringify(portIds));
  // 施設・年代連動: シンガポール修理は港湾Lv5から、バンコク喫水制限はLv4以上で解消。
  // 荷役は港湾Lv2未満、修理は工廠なしでは効かない。改竄ID・異常Lvに耐える。
  check('港湾個性: 施設連動と改竄耐性（セレター完成・クロントーイ整備の抽象）',
    api.getBasePortTrait({ id: 'singapore', portLv: 4, isDockyard: true }).shipRepairMul === 1
    && api.getBasePortTrait({ id: 'singapore', portLv: 5, isDockyard: true }).shipRepairMul > 1
    && api.getBasePortTrait({ id: 'bangkok', portLv: 2 }).throughputMul < 1
    && api.getBasePortTrait({ id: 'bangkok', portLv: 4 }).throughputMul === 1
    && api.getBasePortTrait({ id: 'singapore', portLv: 1, isDockyard: true }).throughputMul === 1
    && api.getBasePortTrait({ id: 'pearl_harbor', portLv: 4, isDockyard: false }).shipRepairMul === 1
    && api.getBasePortTrait({ id: '__proto__', portLv: 5, isDockyard: true }).hasTrait === false
    && api.getBasePortTrait({ id: 'constructor', portLv: 5 }).hasTrait === false
    && api.getBasePortTrait({ id: 'singapore', portLv: 'x', isDockyard: true }).throughputMul === 1
    && api.getBasePortTrait({ id: 'tokyo', portLv: 5, isDockyard: true }).hasTrait === false);
  // 第4段階: 型ごとの方向（大貿易港・鎮守府・玄関口・潮汐土砂・河川港・中継港）
  check('港湾個性 第4段階: 拡張20拠点の型と方向が正しく、前進泊地は入れていない',
    api.getBasePortTrait({ id: 'osaka', portLv: 5 }).throughputMul > 1
    && api.getBasePortTrait({ id: 'osaka', portLv: 5 }).captureKeepMul < 1
    && api.getBasePortTrait({ id: 'kobe', portLv: 4, isDockyard: true }).shipRepairMul > 1
    && api.getBasePortTrait({ id: 'moji', portLv: 4 }).mineThreatMul > 1
    && api.getBasePortTrait({ id: 'yokosuka', portLv: 5, isDockyard: true }).shipRepairMul
      > api.getBasePortTrait({ id: 'maizuru', portLv: 4, isDockyard: true }).shipRepairMul
    && api.getBasePortTrait({ id: 'sasebo', portLv: 5, isDockyard: true }).shipRepairMul > 1
    && api.getBasePortTrait({ id: 'maizuru', portLv: 4 }).portExpandDaysMul > 1
    && api.getBasePortTrait({ id: 'dalian', portLv: 4, isDockyard: true }).throughputMul > 1
    && api.getBasePortTrait({ id: 'busan', portLv: 4 }).throughputMul > 1
    && api.getBasePortTrait({ id: 'incheon', portLv: 3 }).throughputMul < 1
    && api.getBasePortTrait({ id: 'incheon', portLv: 3 }).supplyUseMul < 1
    && api.getBasePortTrait({ id: 'tianjin', portLv: 3 }).portExpandDaysMul > 1
    && api.getBasePortTrait({ id: 'qingdao', portLv: 4 }).supplyUseMul < 1
    && api.getBasePortTrait({ id: 'guangzhou', portLv: 3 }).mineThreatMul > 1
    && api.getBasePortTrait({ id: 'haiphong', portLv: 3 }).supplyUseMul < 1
    && api.getBasePortTrait({ id: 'wuhan', portLv: 3 }).supplyUseMul < 1
    && api.getBasePortTrait({ id: 'penang', portLv: 3 }).captureKeepMul < 1
    && api.getBasePortTrait({ id: 'colombo', portLv: 4 }).supplyUseMul > 1
    && api.getBasePortTrait({ id: 'bombay', portLv: 5, isDockyard: true }).shipRepairMul > 1
    && api.getBasePortTrait({ id: 'karachi', portLv: 4 }).portExpandDaysMul > 1
    && api.getBasePortTrait({ id: 'auckland', portLv: 4 }).supplyUseMul < 1
    && api.getBasePortTrait({ id: 'seattle', portLv: 5, isDockyard: true }).shipRepairMul > 1
    && api.getBasePortTrait({ id: 'noumea', portLv: 3 }).hasTrait === false
    && api.getBasePortTrait({ id: 'espiritu_santo', portLv: 1 }).hasTrait === false
    && api.getBasePortTrait({ id: 'darwin', portLv: 3 }).hasTrait === false);
  // 荷役・糧食維持・機雷脅威の配線（同一条件で個性あり／なしを比べる）
  const clonePort = (id, rename) => {
    const b = JSON.parse(JSON.stringify(baseMapPort.get(id)));
    if (rename) b.id = `${id}_plain`;
    return b;
  };
  const unloadAt = (rename) => {
    const b = clonePort('singapore', rename);
    b.owner = 'JP'; b.ammo = 0; b.maxStock = { ...b.maxStock, ammo: 1000000 };
    const fleet = { owner: 'JP', short: '輸送船団', lat: b.lat, lon: b.lon,
      dockedBaseId: b.id, type: 'TP',
      ships: Array.from({ length: 10 }, (_, i) => ({ name: `輸送船${i}`, classKey: 'cn_requisitioned_tp' })),
      cargoLoad: { ammo: 100000 }, troopLoad: [] };
    api.unloadFleetCargoToBase(fleet, b, 999);
    return b.ammo;
  };
  const mineAt = (rename) => {
    const b = clonePort('manila', rename);
    b.ammo = 500; b.minefields = 5; b.groundUnits = [];
    b.facilities = { ...(b.facilities || {}), mines: { lv: 2 } };
    return api.summarizeBaseDefense(b).mineThreat;
  };
  check('港湾個性: 荷役・糧食維持・機雷脅威へ配線される',
    unloadAt(false) > unloadAt(true)
    && econPort.getBaseUpkeepConsumption(clonePort('singapore')).food
      > econPort.getBaseUpkeepConsumption(clonePort('singapore', true)).food
    && econPort.getBaseUpkeepConsumption(clonePort('rangoon')).food
      < econPort.getBaseUpkeepConsumption(clonePort('rangoon', true)).food
    && mineAt(false) > mineAt(true),
    JSON.stringify({ unload: [unloadAt(false), unloadAt(true)],
      mine: [mineAt(false), mineAt(true)] }));
  // 占領時接収・艦艇修理・港湾拡張工期の配線
  const captureAmmo = (rename) => {
    const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    histPort.ensureHistoricalSystems(stC);
    histPort.setPair(stC, 'JP', 'UK', { war: true, alignment: 'hostile' });
    const b = stC.bases.find((x) => x.id === 'singapore');
    if (rename) b.id = 'singapore_plain';
    b.ammo = 1000; b.food = 1000; b.groundUnits = []; b.airUnits = {};
    api.captureBase(b, 'JP', stC, []);
    return b.owner === 'JP' ? b.ammo : -1;
  };
  const repairDays = (rename) => {
    const b = clonePort('pearl_harbor', rename);
    b.iron = 100000; b.cement = 100000;
    const ship = JSON.parse(JSON.stringify(
      stPort.fleets.find((f) => f.ships && f.ships.length).ships[0]));
    ship.parts.forEach((part) => { part.hp = 20; });
    delete ship.repairJob; delete ship.refitJob;
    return econPort.startShipRepair(ship, b, null).days;
  };
  const calcPort = clonePort('calcutta'); calcPort.cement = 100000; calcPort.iron = 100000;
  const calcPlain = clonePort('calcutta', true); calcPlain.cement = 100000; calcPlain.iron = 100000;
  check('港湾個性: 占領時接収・艦艇修理・港湾拡張工期（飛行場拡張には掛けない）へ配線される',
    captureAmmo(false) > 0 && captureAmmo(false) < captureAmmo(true)
    && repairDays(false) < repairDays(true)
    && histPort.baseExpansionQuote(stPort, calcPort, 'port').days
      > histPort.baseExpansionQuote(stPort, calcPlain, 'port').days
    && histPort.baseExpansionQuote(stPort, calcPort, 'airfield').days
      === histPort.baseExpansionQuote(stPort, calcPlain, 'airfield').days,
    JSON.stringify({ capture: [captureAmmo(false), captureAmmo(true)],
      repair: [repairDays(false), repairDays(true)] }));
  // UI・wiki・定期船団・前線補給経路の配線（ソース確認）
  const appSrcPort = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  const wikiSrcPort = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  const transportSrcPort = fs.readFileSync(path.join(root, 'game/strategic-transport.js'), 'utf8');
  const stockpileSrcPort = fs.readFileSync(path.join(root, 'game/strategic-stockpile.js'), 'utf8');
  const histSrcPort = fs.readFileSync(path.join(root, 'game/historical-systems.js'), 'utf8');
  const econSrcPort = fs.readFileSync(path.join(root, 'game/strategic-economy.js'), 'utf8');
  check('港湾個性: 詳細表示・wiki・荷役/補給/修理の各経路へ配線される',
    appSrcPort.includes('portTraitHtml')
    && wikiSrcPort.includes('base-port-personality')
    && transportSrcPort.includes('getBasePortTrait')
    && stockpileSrcPort.includes('getBasePortTrait')
    && histSrcPort.includes('getBasePortTrait')
    && econSrcPort.includes('shipRepairMul') && econSrcPort.includes('supplyUseMul'));
} catch (e) { check('拠点の個性・港湾・補給系試作回帰', false, e.stack); }

console.log('[拠点の個性・気候系試作] 回帰');
try {
  const climIds = Object.keys(api.BASE_CLIMATE_TRAITS || {});
  const stClim = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const baseMapClim = new Map(stClim.bases.map((b) => [b.id, b]));
  const econClim = globalThis.SolomonStrategicEconomy;
  const histClim = globalThis.SolomonHistorical;
  // 年間を通じたプラス／マイナス判定（季節で切り替わる拠点は月をまたいで見る）
  const climPlusMinus = (id) => {
    let plus = false, minus = false;
    for (let m = 1; m <= 12; m++) {
      const t = api.getBaseClimateTrait({ id }, m);
      if (t.orgRecoveryMul > 1 || t.waterUseMul < 1 || t.buildDaysMul < 1) plus = true;
      if (t.sortieMul < 1 || t.orgRecoveryMul < 1 || t.waterUseMul > 1 || t.buildDaysMul > 1) minus = true;
      if (![t.sortieMul, t.orgRecoveryMul, t.waterUseMul, t.buildDaysMul]
        .every((v) => v >= 0.40 && v <= 1.40)) return false;
    }
    return plus && minus;
  };
  check('気候個性: 37拠点（試作16＋第3段階21）が実在し工業・港湾・交通系と重ならず地形系とはアッツ・キスカだけ重なり、年間でプラスとマイナスを持つ',
    climIds.length === 37 && climIds.every((id) => baseMapClim.has(id))
    && climIds.every((id) => !api.BASE_INDUSTRY_TRAITS[id] && !api.BASE_PORT_TRAITS[id] && !api.BASE_TRANSPORT_TRAITS[id])
    && JSON.stringify(climIds.filter((id) => api.BASE_TERRAIN_TRAITS[id]).sort())
      === JSON.stringify(['attu', 'kiska'])
    && climIds.every(climPlusMinus)
    && climIds.every((id) => api.getBaseClimateTrait({ id }, 1).label
      && api.getBaseClimateTrait({ id }, 1).text),
    JSON.stringify(climIds));
  // 季節連動と改竄耐性
  check('気候個性: 季節で切り替わり、改竄ID・異常月に耐える',
    api.getBaseClimateTrait({ id: 'attu' }, 7).sortieMul < 1
    && api.getBaseClimateTrait({ id: 'attu' }, 1).sortieMul === 1
    && api.getBaseClimateTrait({ id: 'new_georgia' }, 1).orgRecoveryMul
      < api.getBaseClimateTrait({ id: 'new_georgia' }, 7).orgRecoveryMul
    && api.getBaseClimateTrait({ id: 'tashkent' }, 7).waterUseMul
      > api.getBaseClimateTrait({ id: 'tashkent' }, 1).waterUseMul
    && api.getBaseClimateTrait({ id: 'alice_springs' }, 1).waterUseMul
      > api.getBaseClimateTrait({ id: 'alice_springs' }, 7).waterUseMul
    && api.getBaseClimateTrait({ id: 'yakutsk' }, 1).buildDaysMul > 1
    && api.getBaseClimateTrait({ id: 'yakutsk' }, 7).buildDaysMul < 1
    && api.getBaseClimateTrait({ id: '__proto__' }, 7).hasTrait === false
    && api.getBaseClimateTrait({ id: 'constructor' }, 7).hasTrait === false
    && api.getBaseClimateTrait({ id: 'attu' }, 'x').sortieMul === 1
    && api.getBaseClimateTrait({ id: 'attu' }, 13).sortieMul === 1
    && api.getBaseClimateTrait({ id: 'tokyo' }, 7).hasTrait === false);
  // 第3段階: 型ごとの季節方向（霧・極寒・大陸性・オアシス・高地・
  // モンスーン・マラリア・雨季乾季・砂漠・淡水レンズ・サイクロン）
  check('気候個性 第3段階: 横展開21拠点の型と季節方向が正しい',
    api.getBaseClimateTrait({ id: 'paramushiro' }, 7).sortieMul < 1
    && api.getBaseClimateTrait({ id: 'etorofu' }, 1).sortieMul === 1
    && api.getBaseClimateTrait({ id: 'shemya' }, 8).waterUseMul < 1
    && api.getBaseClimateTrait({ id: 'nome' }, 1).buildDaysMul > 1
    && api.getBaseClimateTrait({ id: 'provideniya' }, 7).buildDaysMul < 1
    && api.getBaseClimateTrait({ id: 'okhotsk' }, 1).sortieMul < 1
    && api.getBaseClimateTrait({ id: 'khabarovsk' }, 1).buildDaysMul > 1
    && api.getBaseClimateTrait({ id: 'khabarovsk' }, 1).buildDaysMul
      < api.getBaseClimateTrait({ id: 'yakutsk' }, 1).buildDaysMul
    && api.getBaseClimateTrait({ id: 'irkutsk' }, 7).buildDaysMul < 1
    && api.getBaseClimateTrait({ id: 'hami' }, 7).waterUseMul > 1
    && api.getBaseClimateTrait({ id: 'kashgar' }, 7).orgRecoveryMul > 1
    && api.getBaseClimateTrait({ id: 'dunhuang' }, 1).buildDaysMul < 1
    && api.getBaseClimateTrait({ id: 'lhasa' }, 7).orgRecoveryMul
      < api.getBaseClimateTrait({ id: 'xining' }, 7).orgRecoveryMul
    && api.getBaseClimateTrait({ id: 'lhasa' }, 7).sortieMul < 1
    && api.getBaseClimateTrait({ id: 'imphal' }, 7).sortieMul < 1
    && api.getBaseClimateTrait({ id: 'imphal' }, 1).sortieMul === 1
    && api.getBaseClimateTrait({ id: 'imphal' }, 7).orgRecoveryMul < 1
    && api.getBaseClimateTrait({ id: 'wewak' }, 1).orgRecoveryMul
      < api.getBaseClimateTrait({ id: 'wewak' }, 7).orgRecoveryMul
    && api.getBaseClimateTrait({ id: 'bougainville' }, 1).waterUseMul < 1
    && api.getBaseClimateTrait({ id: 'darwin' }, 1).waterUseMul < 1
    && api.getBaseClimateTrait({ id: 'darwin' }, 7).waterUseMul > 1
    && api.getBaseClimateTrait({ id: 'darwin' }, 1).sortieMul < 1
    && api.getBaseClimateTrait({ id: 'darwin' }, 7).sortieMul === 1
    && api.getBaseClimateTrait({ id: 'phoenix' }, 7).waterUseMul
      > api.getBaseClimateTrait({ id: 'phoenix' }, 1).waterUseMul
    && api.getBaseClimateTrait({ id: 'kwajalein' }, 7).waterUseMul > 1
    && api.getBaseClimateTrait({ id: 'nauru' }, 7).orgRecoveryMul < 1
    && api.getBaseClimateTrait({ id: 'suva' }, 1).sortieMul < 1
    && api.getBaseClimateTrait({ id: 'suva' }, 7).sortieMul === 1);
  // 真水維持の配線（天候の現在月を夏に合わせて乾燥地／多雨地を比べる）
  const cloneClim = (id, rename) => {
    const b = JSON.parse(JSON.stringify(baseMapClim.get(id)));
    if (rename) b.id = `${id}_plain`;
    b.groundUnits = [{ owner: b.owner, manpower: 10000, orgPct: 80, equipment: {} }];
    return b;
  };
  const wxDateBeforeClim = globalThis.SolomonWeather.getCurrentDate();
  globalThis.SolomonWeather.setDate(7, 15, 1942);
  const waterTash = econClim.getBaseUpkeepConsumption(cloneClim('tashkent')).water;
  const waterTashPlain = econClim.getBaseUpkeepConsumption(cloneClim('tashkent', true)).water;
  const waterGeorgia = econClim.getBaseUpkeepConsumption(cloneClim('new_georgia')).water;
  const waterGeorgiaPlain = econClim.getBaseUpkeepConsumption(cloneClim('new_georgia', true)).water;
  check('気候個性: 真水維持へ配線される（乾燥地は重く多雨地は軽い）',
    waterTash > waterTashPlain && waterGeorgia < waterGeorgiaPlain,
    JSON.stringify({ waterTash, waterTashPlain, waterGeorgia, waterGeorgiaPlain }));
  globalThis.SolomonWeather.setDate(wxDateBeforeClim.month, wxDateBeforeClim.day, wxDateBeforeClim.year, wxDateBeforeClim.seed);
  // 工事工期の配線（施設建設と港湾・飛行場拡張。見積もり月の倍率で固定）
  const yakQ = cloneClim('yakutsk');
  yakQ.cement = 100000; yakQ.iron = 100000;
  const yakPlainQ = cloneClim('yakutsk', true);
  yakPlainQ.cement = 100000; yakPlainQ.iron = 100000;
  const stWinter = { ...stClim, eraMonth: 1 };
  const stSummer = { ...stClim, eraMonth: 7 };
  check('気候個性: 工事工期へ配線される（冬季シベリアは遅く夏季は速い）',
    histClim.baseExpansionQuote(stWinter, yakQ, 'airfield').days
      > histClim.baseExpansionQuote(stWinter, yakPlainQ, 'airfield').days
    && histClim.baseExpansionQuote(stSummer, yakQ, 'airfield').days
      < histClim.baseExpansionQuote(stSummer, yakPlainQ, 'airfield').days
    && econClim.facilityConstructionQuote(stWinter, yakQ, 'civilianFactory', yakQ.owner).days
      > econClim.facilityConstructionQuote(stWinter, yakPlainQ, 'civilianFactory', yakPlainQ.owner).days,
    JSON.stringify({
      winter: histClim.baseExpansionQuote(stWinter, yakQ, 'airfield').days,
      winterPlain: histClim.baseExpansionQuote(stWinter, yakPlainQ, 'airfield').days,
      summer: histClim.baseExpansionQuote(stSummer, yakQ, 'airfield').days,
      summerPlain: histClim.baseExpansionQuote(stSummer, yakPlainQ, 'airfield').days
    }));
  // UI・wiki・出撃・組織回復経路の配線（ソース確認）
  const appSrcClim = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  const wikiSrcClim = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  const airSrcClim = fs.readFileSync(path.join(root, 'data/aircraft.js'), 'utf8');
  const groundSrcClim = fs.readFileSync(path.join(root, 'data/ground.js'), 'utf8');
  const standingSrcClim = fs.readFileSync(path.join(root, 'game/air-standing-orders.js'), 'utf8');
  const stockpileSrcClim = fs.readFileSync(path.join(root, 'game/strategic-stockpile.js'), 'utf8');
  const econSrcClim = fs.readFileSync(path.join(root, 'game/strategic-economy.js'), 'utf8');
  const histSrcClim = fs.readFileSync(path.join(root, 'game/historical-systems.js'), 'utf8');
  check('気候個性: 詳細表示・wiki・出撃/組織回復/真水/工事の各経路へ配線される',
    appSrcClim.includes('climateTraitHtml')
    && wikiSrcClim.includes('base-climate-personality')
    && airSrcClim.includes('getBaseClimateTrait')
    && groundSrcClim.includes('getBaseClimateTrait')
    && standingSrcClim.includes('getBaseClimateTrait')
    && stockpileSrcClim.includes('getBaseClimateTrait')
    && econSrcClim.includes('orgRecoveryMul') && econSrcClim.includes('waterUseMul')
    && histSrcClim.includes('climateDaysMul'));
} catch (e) { check('拠点の個性・気候系試作回帰', false, e.stack); }

console.log('[拠点の個性・AI評価接続（推し順第1段階）] 回帰');
try {
  const persIds = [...new Set([
    ...Object.keys(api.BASE_TERRAIN_TRAITS || {}),
    ...Object.keys(api.BASE_INDUSTRY_TRAITS || {}),
    ...Object.keys(api.BASE_PORT_TRAITS || {}),
    ...Object.keys(api.BASE_CLIMATE_TRAITS || {}),
    ...Object.keys(api.BASE_TRANSPORT_TRAITS || {}),
    ...Object.keys(api.BASE_PROVISION_TRAITS || {}),
    ...Object.keys(api.BASE_HISTORY_TRAITS || {}),
    ...Object.keys(api.BASE_CIVIC_TRAITS || {})
  ])];
  const factorKeys = ['attackDifficulty', 'captureValue', 'holdCost', 'buildEase'];
  check('AI評価: 全個性拠点の係数が小さな範囲に収まり、敵側は0.03刻みの帯になる',
    persIds.length === 190
    && persIds.every((id) => {
      const own = api.getBasePersonalityAiFactors(
        { id, fortLevel: 3, portLv: 4, isDockyard: true,
          industry: { steelWorks: 2, coalMine: 2, refinery: 2, oilField: 2,
            aluminumSmelter: 2, syntheticFuel: 2, ammoFactory: 2, bauxiteMine: 2,
            militaryFactory: 2 } },
        { friendly: true, month: 7 });
      const foe = api.getBasePersonalityAiFactors({ id }, { friendly: false, month: 7 });
      return own.hasTrait && foe.hasTrait
        && factorKeys.every((k) => own[k] >= 0.88 && own[k] <= 1.12
          && foe[k] >= 0.88 && foe[k] <= 1.12
          && Math.abs(((foe[k] - 1) / 0.03) - Math.round((foe[k] - 1) / 0.03)) < 1e-9);
    }),
    JSON.stringify(persIds.length));
  // 真値漏れ防止: 敵側は要塞Lv・施設・港湾Lvを変えても変わらず、
  // 非公知の工業（興南）は敵側に出ない。自軍側は状態で変わる。
  const iwoFoe0 = api.getBasePersonalityAiFactors({ id: 'iwo_jima', fortLevel: 0 }, { friendly: false, month: 7 });
  const iwoFoe5 = api.getBasePersonalityAiFactors({ id: 'iwo_jima', fortLevel: 5 }, { friendly: false, month: 7 });
  const iwoOwn0 = api.getBasePersonalityAiFactors({ id: 'iwo_jima', fortLevel: 0 }, { friendly: true, month: 7 });
  const iwoOwn5 = api.getBasePersonalityAiFactors({ id: 'iwo_jima', fortLevel: 5 }, { friendly: true, month: 7 });
  const konanFoe = api.getBasePersonalityAiFactors(
    { id: 'konan', industry: { aluminumSmelter: 3 } }, { friendly: false, month: 7 });
  const konanOwn = api.getBasePersonalityAiFactors(
    { id: 'konan', industry: { aluminumSmelter: 3 } }, { friendly: true, month: 7 });
  const singFoe = api.getBasePersonalityAiFactors(
    { id: 'singapore', portLv: 5, isDockyard: true }, { friendly: false, month: 7 });
  const singFoeLow = api.getBasePersonalityAiFactors(
    { id: 'singapore', portLv: 1, isDockyard: false }, { friendly: false, month: 7 });
  const georgiaFoe = api.getBasePersonalityAiFactors(
    { id: 'new_georgia' }, { friendly: false, month: 1 });
  check('AI評価: 敵側は状態非依存の帯評価で、非公知工業を漏らさない',
    JSON.stringify(iwoFoe0) === JSON.stringify(iwoFoe5)
    && iwoOwn5.attackDifficulty > iwoOwn0.attackDifficulty
    && factorKeys.every((k) => konanFoe[k] === 1)
    && konanOwn.captureValue > 1
    && JSON.stringify(singFoe) === JSON.stringify(singFoeLow)
    && singFoe.captureValue > 1
    && georgiaFoe.holdCost > 1 && georgiaFoe.captureValue < 1
    && api.getBasePersonalityAiFactors({ id: 'nanjing' }, { friendly: false }).hasTrait === false
    && api.getBasePersonalityAiFactors({ id: '__proto__' }, { friendly: false }).hasTrait === false
    && api.getBasePersonalityAiFactors(null, { friendly: true }).attackDifficulty === 1,
    JSON.stringify({ iwoFoe0, iwoOwn5, konanFoe, singFoe, georgiaFoe }));
  const aiSrcPers = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
  const tacSrcPers = fs.readFileSync(path.join(root, 'game/tactical-ai.js'), 'utf8');
  check('AI評価: 侵攻・陸上攻勢・建設・輸送需要・戦術目標へ配線される',
    aiSrcPers.includes('personalityAiFactors')
    && aiSrcPers.includes('persScore')
    && aiSrcPers.includes('attackDifficulty - 1) * 0.5')
    && aiSrcPers.includes('holdCost - 1) * 0.5')
    && tacSrcPers.includes('getBasePersonalityAiFactors'));
} catch (e) { check('拠点の個性・AI評価接続回帰', false, e.stack); }

console.log('[拠点の個性・交通結節・軌間系試作（推し順第2段階）] 回帰');
try {
  const transIds = Object.keys(api.BASE_TRANSPORT_TRAITS || {});
  const stTrans = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const baseMapTrans = new Map(stTrans.bases.map((b) => [b.id, b]));
  check('交通個性: 代表13拠点が実在し既存4系統と重ならず、プラスとマイナスを持つ',
    transIds.length === 13 && transIds.every((id) => baseMapTrans.has(id))
    && transIds.every((id) => !api.BASE_TERRAIN_TRAITS[id] && !api.BASE_INDUSTRY_TRAITS[id]
      && !api.BASE_PORT_TRAITS[id] && !api.BASE_CLIMATE_TRAITS[id])
    && transIds.every((id) => {
      const t = api.getBaseTransportTrait({ id });
      const plus = t.landThroughputMul > 1 || t.marchHoursMul < 1 || t.supplyUseMul < 1;
      const minus = t.landThroughputMul < 1 || t.marchHoursMul > 1 || t.supplyUseMul > 1;
      return t.hasTrait && t.label && t.text && plus && minus
        && t.landThroughputMul >= 0.94 && t.landThroughputMul <= 1.08
        && t.marchHoursMul >= 0.96 && t.marchHoursMul <= 1.07
        && t.supplyUseMul >= 0.97 && t.supplyUseMul <= 1.03;
    })
    && api.getBaseTransportTrait({ id: 'manzhouli' }).landThroughputMul < 1
    && api.getBaseTransportTrait({ id: 'xuzhou' }).landThroughputMul > 1
    && api.getBaseTransportTrait({ id: '__proto__' }).hasTrait === false
    && api.getBaseTransportTrait({ id: 'tokyo' }).hasTrait === false,
    JSON.stringify(transIds));
  // 糧食維持への配線（結節都市は重く、積替え駅の集積は軽い）
  const econTrans = globalThis.SolomonStrategicEconomy;
  const cloneTrans = (id, plain = false) => {
    const b = JSON.parse(JSON.stringify(baseMapTrans.get(id)));
    if (plain) b.id = `${id}_plain`;
    b.population = 2000;
    b.groundUnits = [{ owner: b.owner, manpower: 5000, marching: false }];
    return b;
  };
  check('交通個性: 糧食維持へ配線される（結節は重く積替え駅は軽い）',
    econTrans.getBaseUpkeepConsumption(cloneTrans('xuzhou')).food
      > econTrans.getBaseUpkeepConsumption(cloneTrans('xuzhou', true)).food
    && econTrans.getBaseUpkeepConsumption(cloneTrans('manzhouli')).food
      < econTrans.getBaseUpkeepConsumption(cloneTrans('manzhouli', true)).food);
  const appSrcTrans = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  const wikiSrcTrans = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  const groundSrcTrans = fs.readFileSync(path.join(root, 'data/ground.js'), 'utf8');
  const histSrcTrans = fs.readFileSync(path.join(root, 'game/historical-systems.js'), 'utf8');
  const transportSrcTrans = fs.readFileSync(path.join(root, 'game/strategic-transport.js'), 'utf8');
  check('交通個性: 詳細表示・wiki・行軍/鉄道配分/前線補給へ配線される',
    appSrcTrans.includes('transportTraitHtml')
    && wikiSrcTrans.includes('base-transport-personality')
    && groundSrcTrans.includes('getBaseTransportTrait')
    && histSrcTrans.includes('getBaseTransportTrait')
    && transportSrcTrans.includes('getBaseTransportTrait'));
} catch (e) { check('拠点の個性・交通結節・軌間系試作回帰', false, e.stack); }


console.log('[拠点の個性・食料産地／医療保養系（推し順第7段階）] 回帰');
try {
  const provIds = Object.keys(api.BASE_PROVISION_TRAITS || {});
  const stProv = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const baseMapProv = new Map(stProv.bases.map((b) => [b.id, b]));
  const foodIds = provIds.filter((id) => api.BASE_PROVISION_TRAITS[id].kind === 'food');
  const medIds = provIds.filter((id) => api.BASE_PROVISION_TRAITS[id].kind === 'medical');
  check('食料・医療個性: 代表16拠点（食料10・医療6）が実在し、プラスとマイナスを持つ',
    provIds.length === 16 && foodIds.length === 10 && medIds.length === 6
    && provIds.every((id) => baseMapProv.has(id))
    && provIds.every((id) => {
      const t = api.getBaseProvisionTrait({ id });
      const plus = t.foodProdMul > 1 || t.orgRecoveryMul > 1;
      const minus = t.supplyUseMul > 1 || t.waterUseMul > 1 || t.captureKeepMul < 1;
      return t.hasTrait && t.label && t.text && plus && minus
        && t.foodProdMul >= 1 && t.foodProdMul <= 1.07
        && t.orgRecoveryMul >= 1 && t.orgRecoveryMul <= 1.10
        && t.supplyUseMul >= 1 && t.supplyUseMul <= 1.04
        && t.waterUseMul >= 1 && t.waterUseMul <= 1.06
        && t.captureKeepMul >= 0.94 && t.captureKeepMul <= 1;
    })
    // 食料は産出に一本化し、医療は組織回復だけをプラスにする（二重計上回避）
    && foodIds.every((id) => api.getBaseProvisionTrait({ id }).orgRecoveryMul === 1)
    && medIds.every((id) => api.getBaseProvisionTrait({ id }).foodProdMul === 1
      && api.getBaseProvisionTrait({ id }).waterUseMul === 1
      && api.getBaseProvisionTrait({ id }).captureKeepMul === 1)
    // 食料10拠点は既存個性と重ならず、医療の重なりはバギオ・大連・青島だけ
    && foodIds.every((id) => !api.BASE_TERRAIN_TRAITS[id] && !api.BASE_INDUSTRY_TRAITS[id]
      && !api.BASE_PORT_TRAITS[id] && !api.BASE_CLIMATE_TRAITS[id]
      && !api.BASE_TRANSPORT_TRAITS[id])
    && medIds.filter((id) => api.BASE_TERRAIN_TRAITS[id] || api.BASE_INDUSTRY_TRAITS[id]
      || api.BASE_PORT_TRAITS[id] || api.BASE_CLIMATE_TRAITS[id]
      || api.BASE_TRANSPORT_TRAITS[id]).sort().join(',') === 'baguio,dalian,qingdao'
    && api.getBaseProvisionTrait({ id: '__proto__' }).hasTrait === false
    && api.getBaseProvisionTrait({ id: 'tokyo' }).hasTrait === false
    && api.getBaseProvisionTrait({ id: 'noumea' }).hasTrait === false,
    JSON.stringify(provIds));
  // 糧食産出・維持・真水への配線（産出は増え、灌漑の真水と病院の糧食は重い）
  const econProv = globalThis.SolomonStrategicEconomy;
  const cloneProv = (id, plain = false) => {
    const b = JSON.parse(JSON.stringify(baseMapProv.get(id)));
    if (plain) b.id = `${id}_plain`;
    b.population = 2000;
    b.groundUnits = [{ owner: b.owner, manpower: 5000, marching: false }];
    return b;
  };
  check('食料・医療個性: 糧食産出と維持・真水へ配線される',
    econProv.getEffectivePrimaryProd(cloneProv('changsha'), 'food')
      > econProv.getEffectivePrimaryProd(cloneProv('changsha', true), 'food')
    && econProv.getEffectivePrimaryProd(cloneProv('changsha'), 'coal')
      === econProv.getEffectivePrimaryProd(cloneProv('changsha', true), 'coal')
    && econProv.getBaseUpkeepConsumption(cloneProv('changsha')).water
      > econProv.getBaseUpkeepConsumption(cloneProv('changsha', true)).water
    && econProv.getBaseUpkeepConsumption(cloneProv('matsuyama')).food
      > econProv.getBaseUpkeepConsumption(cloneProv('matsuyama', true)).food
    // 大連は港湾系と重なっても糧食維持の合成上限1.10を超えない
    && econProv.getBaseUpkeepConsumption(cloneProv('dalian')).food
      <= Math.round((Math.round(5000 / 500) + Math.round(2000 * 0.15)) * 1.10));
  // AI評価への接続（敵側は0.03刻み帯で、食料産地は奪取価値が上がる）
  const changshaFoe = api.getBasePersonalityAiFactors({ id: 'changsha' }, { friendly: false, month: 7 });
  const sendaiFoe = api.getBasePersonalityAiFactors({ id: 'sendai' }, { friendly: false, month: 7 });
  check('食料・医療個性: AI評価へ接続され敵側は帯評価になる',
    changshaFoe.hasTrait && changshaFoe.captureValue > 1
    && sendaiFoe.hasTrait && sendaiFoe.captureValue > 1
    && ['attackDifficulty', 'captureValue', 'holdCost', 'buildEase'].every((k) =>
      Math.abs(((changshaFoe[k] - 1) / 0.03) - Math.round((changshaFoe[k] - 1) / 0.03)) < 1e-9));
  const appSrcProv = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  const wikiSrcProv = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  const econSrcProv = fs.readFileSync(path.join(root, 'game/strategic-economy.js'), 'utf8');
  const histSrcProv = fs.readFileSync(path.join(root, 'game/historical-systems.js'), 'utf8');
  const groundSrcProv = fs.readFileSync(path.join(root, 'data/ground.js'), 'utf8');
  const logiSrcProv = fs.readFileSync(path.join(root, 'game/logistics.js'), 'utf8');
  check('食料・医療個性: 詳細表示・wiki・産出/維持/回復/接収の各経路へ配線される',
    appSrcProv.includes('provisionTraitHtml')
    && wikiSrcProv.includes('base-provision-personality')
    && econSrcProv.includes('foodProdMul') && econSrcProv.includes('orgRecoveryMul')
    && histSrcProv.includes('getBaseProvisionTrait')
    && groundSrcProv.includes('getBaseProvisionTrait')
    && logiSrcProv.includes('captureKeepMul * getBaseProvisionTrait'));
} catch (e) { check('拠点の個性・食料産地／医療保養系回帰', false, e.stack); }

console.log('[拠点の個性・歴史・象徴系（推し順第8段階）] 回帰');
try {
  const histIds = Object.keys(api.BASE_HISTORY_TRAITS || {});
  const stHist = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const baseMapHist = new Map(stHist.bases.map((b) => [b.id, b]));
  check('歴史・象徴個性: 首都7拠点が実在し既存6系統と重ならず、プラスとマイナスを持つ',
    histIds.length === 7 && histIds.every((id) => baseMapHist.has(id))
    && histIds.every((id) => !api.BASE_TERRAIN_TRAITS[id] && !api.BASE_INDUSTRY_TRAITS[id]
      && !api.BASE_PORT_TRAITS[id] && !api.BASE_CLIMATE_TRAITS[id]
      && !api.BASE_TRANSPORT_TRAITS[id] && !api.BASE_PROVISION_TRAITS[id])
    && histIds.every((id) => {
      const t = api.getBaseHistoryTrait({ id });
      return t.hasTrait && t.label && t.text
        && t.orgRecoveryMul > 1 && t.orgRecoveryMul <= 1.06
        && t.supplyUseMul > 1 && t.supplyUseMul <= 1.04;
    })
    // 敏感な史実・原爆関連には効果を付けない（南京・広島・長崎は歴史系なし）
    && api.getBaseHistoryTrait({ id: 'nanjing' }).hasTrait === false
    && api.getBaseHistoryTrait({ id: 'hiroshima' }).hasTrait === false
    && api.getBaseHistoryTrait({ id: 'nagasaki' }).hasTrait === false
    && api.getBaseHistoryTrait({ id: '__proto__' }).hasTrait === false,
    JSON.stringify(histIds));
  // 糧食維持への配線（首都の消費は重い）
  const econHist = globalThis.SolomonStrategicEconomy;
  const cloneHist = (id, plain = false) => {
    const b = JSON.parse(JSON.stringify(baseMapHist.get(id)));
    if (plain) b.id = `${id}_plain`;
    b.population = 2000;
    b.groundUnits = [{ owner: b.owner, manpower: 5000, marching: false }];
    return b;
  };
  check('歴史・象徴個性: 糧食維持へ配線される（首都の消費）',
    econHist.getBaseUpkeepConsumption(cloneHist('tokyo')).food
      > econHist.getBaseUpkeepConsumption(cloneHist('tokyo', true)).food
    && econHist.getBaseUpkeepConsumption(cloneHist('canberra')).food
      > econHist.getBaseUpkeepConsumption(cloneHist('canberra', true)).food);
  // AI評価への接続（実務分だけ。敵側は0.03刻み帯で状態非依存）
  const tokyoOwn = api.getBasePersonalityAiFactors({ id: 'tokyo' }, { friendly: true, month: 7 });
  const tokyoFoe = api.getBasePersonalityAiFactors({ id: 'tokyo', fortLevel: 5, portLv: 5 }, { friendly: false, month: 7 });
  const tokyoFoeLow = api.getBasePersonalityAiFactors({ id: 'tokyo', fortLevel: 0, portLv: 1 }, { friendly: false, month: 7 });
  check('歴史・象徴個性: AI評価へ接続され敵側は帯評価で状態非依存',
    tokyoOwn.hasTrait && tokyoOwn.captureValue > 1 && tokyoOwn.holdCost > 1
    && JSON.stringify(tokyoFoe) === JSON.stringify(tokyoFoeLow)
    && ['attackDifficulty', 'captureValue', 'holdCost', 'buildEase'].every((k) =>
      Math.abs(((tokyoFoe[k] - 1) / 0.03) - Math.round((tokyoFoe[k] - 1) / 0.03)) < 1e-9),
    JSON.stringify({ tokyoOwn, tokyoFoe }));
  const appSrcHist = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  const wikiSrcHist = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  const econSrcHist = fs.readFileSync(path.join(root, 'game/strategic-economy.js'), 'utf8');
  const histSrcHist = fs.readFileSync(path.join(root, 'game/historical-systems.js'), 'utf8');
  const groundSrcHist = fs.readFileSync(path.join(root, 'data/ground.js'), 'utf8');
  const logiSrcHist = fs.readFileSync(path.join(root, 'game/logistics.js'), 'utf8');
  check('歴史・象徴個性: 詳細表示・wiki・維持/回復の各経路へ配線される',
    appSrcHist.includes('historyTraitHtml')
    && wikiSrcHist.includes('base-history-personality')
    && econSrcHist.includes('getBaseHistoryTrait')
    && histSrcHist.includes('getBaseHistoryTrait')
    && groundSrcHist.includes('getBaseHistoryTrait')
    && logiSrcHist.includes('getBaseProvisionTrait(b).supplyUseMul * getBaseHistoryTrait(b).supplyUseMul'));
} catch (e) { check('拠点の個性・歴史・象徴系回帰', false, e.stack); }


console.log('[拠点の個性・通信/都市/火山/学術/漁業系（推し順第9段階）] 回帰');
try {
  const civicIds = Object.keys(api.BASE_CIVIC_TRAITS || {});
  const stCivic = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const baseMapCivic = new Map(stCivic.bases.map((b) => [b.id, b]));
  const byKindCivic = (kind) => civicIds.filter((id) => api.BASE_CIVIC_TRAITS[id].kind === kind);
  check('通信/都市/火山/学術/漁業個性: 22拠点が実在し既存7系統と重ならず、プラスとマイナスを持つ',
    civicIds.length === 22
    && byKindCivic('comms').length === 5 && byKindCivic('urban').length === 4
    && byKindCivic('volcanic').length === 4 && byKindCivic('academic').length === 4
    && byKindCivic('fishery').length === 5
    && civicIds.every((id) => baseMapCivic.has(id))
    && civicIds.every((id) => !api.BASE_TERRAIN_TRAITS[id] && !api.BASE_INDUSTRY_TRAITS[id]
      && !api.BASE_PORT_TRAITS[id] && !api.BASE_CLIMATE_TRAITS[id]
      && !api.BASE_TRANSPORT_TRAITS[id] && !api.BASE_PROVISION_TRAITS[id]
      && !api.BASE_HISTORY_TRAITS[id])
    && civicIds.every((id) => {
      const t = api.getBaseCivicTrait({ id });
      const plus = t.orgRecoveryMul > 1 || t.foodProdMul > 1;
      const minus = t.supplyUseMul > 1 || t.waterUseMul > 1 || t.buildDaysMul > 1;
      return t.hasTrait && t.label && t.text && plus && minus
        && t.orgRecoveryMul <= 1.05 && t.supplyUseMul <= 1.06
        && t.foodProdMul <= 1.06 && t.waterUseMul <= 1.03 && t.buildDaysMul <= 1.05;
    })
    // 敏感な史実には効果を付けない（南京は無個性のまま）
    && api.getBaseCivicTrait({ id: 'nanjing' }).hasTrait === false
    && api.getBaseCivicTrait({ id: '__proto__' }).hasTrait === false,
    JSON.stringify(civicIds));
  // 糧食維持・真水維持・糧食産出への配線
  const econCivic = globalThis.SolomonStrategicEconomy;
  const cloneCivic = (id, plain = false) => {
    const b = JSON.parse(JSON.stringify(baseMapCivic.get(id)));
    if (plain) b.id = `${id}_plain`;
    b.population = 2000;
    b.groundUnits = [{ owner: b.owner, manpower: 5000, marching: false }];
    return b;
  };
  check('通信/都市/火山/学術/漁業個性: 維持消費と糧食産出へ配線される',
    econCivic.getBaseUpkeepConsumption(cloneCivic('kuala_lumpur')).food
      > econCivic.getBaseUpkeepConsumption(cloneCivic('kuala_lumpur', true)).food
    && econCivic.getBaseUpkeepConsumption(cloneCivic('xiamen')).food
      > econCivic.getBaseUpkeepConsumption(cloneCivic('xiamen', true)).food
    && econCivic.getBaseUpkeepConsumption(cloneCivic('nemuro')).water
      > econCivic.getBaseUpkeepConsumption(cloneCivic('nemuro', true)).water
    && econCivic.getEffectivePrimaryProd(cloneCivic('nemuro'), 'food')
      > econCivic.getEffectivePrimaryProd(cloneCivic('nemuro', true), 'food')
    && econCivic.getEffectivePrimaryProd(cloneCivic('bali'), 'food')
      > econCivic.getEffectivePrimaryProd(cloneCivic('bali', true), 'food'));
  // 建設工期への配線（火山は施設建設が重い）
  const quoteCivic = econCivic.facilityConstructionQuote(stCivic, cloneCivic('kagoshima'), 'civilianFactory');
  const quoteCivicPlain = econCivic.facilityConstructionQuote(stCivic, cloneCivic('kagoshima', true), 'civilianFactory');
  check('地震・火山個性: 施設建設工期へ配線される',
    Number.isFinite(quoteCivic?.days) && Number.isFinite(quoteCivicPlain?.days)
    && quoteCivic.days > quoteCivicPlain.days,
    JSON.stringify({ quoteCivic: quoteCivic?.days, quoteCivicPlain: quoteCivicPlain?.days }));
  // AI評価への接続（実務分だけ。敵側は0.03刻み帯で状態非依存）
  const xiamenOwn = api.getBasePersonalityAiFactors({ id: 'xiamen' }, { friendly: true, month: 7 });
  const xiamenFoe = api.getBasePersonalityAiFactors({ id: 'xiamen', fortLevel: 5, portLv: 5 }, { friendly: false, month: 7 });
  const xiamenFoeLow = api.getBasePersonalityAiFactors({ id: 'xiamen', fortLevel: 0, portLv: 1 }, { friendly: false, month: 7 });
  const kagoshimaOwn = api.getBasePersonalityAiFactors({ id: 'kagoshima' }, { friendly: true, month: 7 });
  check('通信/都市/火山/学術/漁業個性: AI評価へ接続され敵側は帯評価で状態非依存',
    xiamenOwn.hasTrait && xiamenOwn.captureValue > 1 && xiamenOwn.holdCost > 1
    && kagoshimaOwn.buildEase < 1
    && JSON.stringify(xiamenFoe) === JSON.stringify(xiamenFoeLow)
    && ['attackDifficulty', 'captureValue', 'holdCost', 'buildEase'].every((k) =>
      Math.abs(((xiamenFoe[k] - 1) / 0.03) - Math.round((xiamenFoe[k] - 1) / 0.03)) < 1e-9),
    JSON.stringify({ xiamenOwn, xiamenFoe, kagoshimaOwn }));
  const appSrcCivic = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  const wikiSrcCivic = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  const econSrcCivic = fs.readFileSync(path.join(root, 'game/strategic-economy.js'), 'utf8');
  const histSrcCivic = fs.readFileSync(path.join(root, 'game/historical-systems.js'), 'utf8');
  const groundSrcCivic = fs.readFileSync(path.join(root, 'data/ground.js'), 'utf8');
  const logiSrcCivic = fs.readFileSync(path.join(root, 'game/logistics.js'), 'utf8');
  check('通信/都市/火山/学術/漁業個性: 詳細表示・wiki・維持/回復/工期の各経路へ配線される',
    appSrcCivic.includes('civicTraitHtml')
    && wikiSrcCivic.includes('base-civic-personality')
    && econSrcCivic.includes('getBaseCivicTrait')
    && histSrcCivic.includes('getBaseCivicTrait')
    && histSrcCivic.includes('civicDaysMul')
    && groundSrcCivic.includes('getBaseCivicTrait')
    && logiSrcCivic.includes('getBaseHistoryTrait(b).supplyUseMul * getBaseCivicTrait(b).supplyUseMul'));
} catch (e) { check('拠点の個性・通信/都市/火山/学術/漁業系回帰', false, e.stack); }

};
