'use strict';
// スモークテスト分割: catalog: 拠点拡充（tools/smoke/catalog.js から切り出し、
// 集約ファイルが従来の順序どおり逐次実行する。単体セクションではない）
module.exports = async function run(ctx) {
  const { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites, EXPECTED_BASE_COUNT } = ctx;
// 拠点拡充（中国・満州・ソ連）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_CN = ['hefei','xiangyang','yichang','hengyang','shaoguan','ganzhou','wenzhou','baoji','yinchuan','urumqi','dali'];
  const NEW_MAN = ['jilin','jiamusi','yanji','tonghua','chifeng','hailar','andong','yingkou'];
  const NEW_SU = ['ussuriysk','blagoveshchensk','svobodny','ulan_ude','irkutsk','komsomolsk','nikolaevsk'];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  check('拠点拡充: 中国11・満州8・ソ連7・広州湾・豊原が実在し所有者が正しい',
    NEW_CN.every((id) => byId.get(id)?.owner === 'CN') && NEW_MAN.every((id) => byId.get(id)?.owner === 'MAN')
    && NEW_SU.every((id) => byId.get(id)?.owner === 'SU') && byId.get('zhanjiang')?.owner === 'FR' && byId.get('toyohara')?.owner === 'JP',
    `bases=${st.bases.length}`);
  check('拠点拡充: 新拠点に人口・地形・守備隊・陸路接続がある',
    [...NEW_CN, ...NEW_MAN, ...NEW_SU, 'zhanjiang', 'toyohara'].every((id) => { const b = byId.get(id);
      return b && (b.population > 0 || id === 'nikolaevsk') && b.battleTerrain && (b.groundUnits || []).length > 0 && (b.landRoutes || []).length > 0; }));
  const railDefs = world.STRATEGIC_RAILWAYS;
  check('拠点拡充: 全鉄道路線の両端拠点が実在する',
    railDefs.every((rw) => byId.has(rw.from) && byId.has(rw.to)),
    railDefs.filter((rw) => !byId.has(rw.from) || !byId.has(rw.to)).map((rw) => rw.id).join(','));
  check('拠点拡充: 分割路線（粤漢・安奉・滇緬・シベリア鉄道）が新拠点を経由する',
    byId.get('hengyang').landRoutes.some((r) => r.to === 'shaoguan')
    && byId.get('andong').landRoutes.some((r) => r.to === 'benxi') && byId.get('benxi').landRoutes.some((r) => r.to === 'mukden') && !byId.get('andong').landRoutes.some((r) => r.to === 'mukden')
    && byId.get('dali').landRoutes.some((r) => r.to === 'kunming')
    && byId.get('irkutsk').landRoutes.some((r) => r.to === 'ulan_ude')
    && !byId.get('changsha').landRoutes.some((r) => r.to === 'guangzhou'));
  check('拠点拡充: 援蒋ルートが新拠点を経由する',
    world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_northwest').pathNodeIds.includes('urumqi')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_burma_road').pathNodeIds.includes('dali')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_hk_canton').pathNodeIds.includes('hengyang'));
  check('拠点拡充監査: 佳木斯鉄道は図佳1937・綏佳1940、吉林-牡丹江直通なし、ソ連線は広軌',
    railDefs.find((r) => r.id === 'jiamusi|botanko')?.openedYear === 1937
    && railDefs.find((r) => r.id === 'harbin|jiamusi')?.openedYear === 1940
    && !railDefs.some((r) => r.id === 'jilin|botanko' || r.id === 'hsinking|botanko')
    && railDefs.find((r) => r.id === 'vladivostok|ussuriysk')?.gauge === 'broad'
    && byId.get('ussuriysk').short === 'ヴォロシーロフ');
  check('拠点拡充監査: 援蒋遮断要衝が新経由地を含む',
    world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_hk_canton').chokepointIds.includes('hengyang')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_burma_road').chokepointIds.includes('dali')
    && !world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_indochina').chokepointIds.includes('nanning'));
  check('拠点拡充監査: 海路が双方向で内陸港へ入らない',
    st.bases.every((b) => (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === b.id) && (byId.get(r.to)?.portLv || 0) > 0)));
  // 旧セーブ補完: 新拠点を除去し、旧直通路線を残したセーブを読み込む
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  const drop = new Set([...NEW_CN, ...NEW_MAN, ...NEW_SU, 'zhanjiang', 'toyohara']);
  saved.bases = saved.bases.filter((b) => !drop.has(b.id));
  const cs = saved.bases.find((b) => b.id === 'changsha');
  cs.landRoutes = [...(cs.landRoutes || []), { to: 'guangzhou', terrain: 'railway', name: '粤漢線南段（旧）', railwayId: 'changsha|guangzhou', kind: 'railway', nm: 300 }];
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('拠点拡充: 旧セーブへ新拠点と新路線が補完され旧直通が除去される（現行形式v3）',
    [...drop].every((id) => rById.has(id)) && rById.get('changsha').landRoutes.some((r) => r.to === 'hengyang')
    && !rById.get('changsha').landRoutes.some((r) => r.to === 'guangzhou') && restored.saveFormatVersion === 3,
    `bases=${restored.bases.length}`);
} catch (e) { check('拠点拡充回帰', false, e.stack); }

// 拠点拡充（南方資源圏32）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_NL = ['jakarta','medan','tarakan','banjarmasin','makassar','menado','kupang','ambon','sorong'];
  const NEW_UK = ['kuala_lumpur','ipoh','penang','kuching','miri','sandakan','mandalay','myitkyina','toungoo','moulmein'];
  const NEW_FR = ['vientiane','luang_prabang','da_nang'];
  const NEW_TH = ['chiang_mai','khorat','hat_yai','kanchanaburi'];
  const NEW_US = ['baguio','legazpi','cebu','iloilo','zamboanga','puerto_princesa'];
  const NEW_SOUTH = [...NEW_NL, ...NEW_UK, ...NEW_FR, ...NEW_TH, ...NEW_US];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  check('南方拠点拡充: 蘭印9・英領10・仏印3・タイ4・フィリピン6が実在し所有者が正しい',
    NEW_NL.every((id) => byId.get(id)?.owner === 'NL') && NEW_UK.every((id) => byId.get(id)?.owner === 'UK')
    && NEW_FR.every((id) => byId.get(id)?.owner === 'FR') && NEW_TH.every((id) => byId.get(id)?.owner === 'TH')
    && NEW_US.every((id) => byId.get(id)?.owner === 'US') && st.bases.length === EXPECTED_BASE_COUNT,
    `bases=${st.bases.length}`);
  check('南方拠点拡充: 新拠点に地形・守備隊と陸路または海路接続がある',
    NEW_SOUTH.every((id) => { const b = byId.get(id);
      return b && b.battleTerrain && (b.groundUnits || []).length > 0
        && ((b.landRoutes || []).length > 0 || (b.routes || []).length > 0); }));
  check('南方拠点拡充: 資源は集約拠点から分割され総量が膨らんでいない',
    (() => { const sum = (owner, key) => st.bases.filter((b) => b.owner === owner)
        .reduce((a, b) => a + (b.industry?.[key] || 0), 0);
      return sum('NL', 'oilField') === 10 && sum('NL', 'bauxiteMine') === 1
        && byId.get('batavia').industry.oilField === 4 && byId.get('tarakan').industry.oilField === 2
        && byId.get('balikpapan').industry.oilField === 2 && byId.get('medan').industry.refinery === 1
        && byId.get('singapore').industry.ironMine === 0 && byId.get('kuantan').industry.ironMine === 1 && byId.get('kuala_lumpur').industry.bauxiteMine === 1 && byId.get('singapore').industry.bauxiteMine === 0 && byId.get('bintan').industry.bauxiteMine === 1 && byId.get('batavia').industry.bauxiteMine === 0
        && byId.get('sorong').industry.oilField === 0; })(),
    `NL oil=${st.bases.filter((b) => b.owner === 'NL').reduce((a, b) => a + (b.industry?.oilField || 0), 0)}`);
  const railDefs = world.STRATEGIC_RAILWAYS;
  check('南方拠点拡充: マレー縦貫・ビルマ鉄道・仏印縦貫が新拠点を経由し直通が残っていない',
    byId.get('hat_yai').landRoutes.some((r) => r.to === 'alor_setar') && byId.get('alor_setar').landRoutes.some((r) => r.to === 'ipoh') && !byId.get('hat_yai').landRoutes.some((r) => r.to === 'ipoh')
    && byId.get('mandalay').landRoutes.some((r) => r.to === 'lashio')
    && byId.get('da_nang').landRoutes.some((r) => r.to === 'qui_nhon') && byId.get('qui_nhon').landRoutes.some((r) => r.to === 'cam_ranh') && !byId.get('da_nang').landRoutes.some((r) => r.to === 'cam_ranh') && byId.get('cam_ranh').landRoutes.some((r) => r.to === 'saigon')
    && !railDefs.some((r) => r.id === 'bangkok|singapore' || r.id === 'rangoon|lashio' || r.id === 'hanoi|saigon' || r.id === 'da_nang|saigon')
    && railDefs.find((r) => r.id === 'kuala_lumpur|singapore')?.gauge === 'metre'
    && railDefs.find((r) => r.id === 'mandalay|myitkyina')?.gauge === 'metre'
    && railDefs.find((r) => r.id === 'manila|legazpi')?.openedYear === 1938);
  check('南方拠点拡充: ビルマ・ルートがタウングー・マンダレーを経由し遮断要衝に含む',
    world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_burma_road').pathNodeIds.includes('mandalay')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_burma_road').chokepointIds.includes('toungoo'));
  check('南方拠点拡充: 海路が双方向で内陸港へ入らない',
    st.bases.every((b) => (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === b.id) && (byId.get(r.to)?.portLv || 0) > 0)));
  // 旧セーブ補完: 新拠点を除去し、旧直通路線を残したセーブを読み込む
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  const drop = new Set(NEW_SOUTH);
  saved.bases = saved.bases.filter((b) => !drop.has(b.id));
  const bk = saved.bases.find((b) => b.id === 'bangkok');
  bk.landRoutes = [...(bk.landRoutes || []), { to: 'singapore', terrain: 'railway', name: 'マレー縦貫鉄道（旧）', railwayId: 'bangkok|singapore', kind: 'railway', nm: 800 }];
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('南方拠点拡充: 旧セーブへ新拠点と分割路線が補完され旧直通が除去される（現行形式v3）',
    NEW_SOUTH.every((id) => rById.has(id)) && rById.get('bangkok').landRoutes.some((r) => r.to === 'prachuap')
    && !rById.get('bangkok').landRoutes.some((r) => r.to === 'singapore') && restored.saveFormatVersion === 3,
    `bases=${restored.bases.length}`);
  // 監査回帰: 軌間・内陸港・泰緬端点・使用権・旧セーブ資源二重計上
  check('南方監査: シャム東北線はメーター軌（東北本線と誤判定しない）',
    railDefs.find((r) => r.id === 'bangkok|khorat')?.gauge === 'metre');
  check('南方監査: クアラルンプールは内陸拠点で海路・港湾を持たない',
    byId.get('kuala_lumpur').portLv === 0 && byId.get('kuala_lumpur').routes.length === 0
    && !byId.get('singapore').routes.some((r) => r.to === 'kuala_lumpur'));
  check('南方監査: 泰緬鉄道候補はカンチャナブリ—モールメインで国境陸路は完成前なし',
    globalThis.SolomonHistorical.NEW_LINE_CANDIDATES.some((c) => c.from === 'kanchanaburi' && c.to === 'moulmein' && !c.legacyOnly)
    && !byId.get('kanchanaburi').landRoutes.some((r) => r.to === 'moulmein'));
  {
    const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stA.eraYear = 1941; stA.eraMonth = 12; stA.currentTurn = 850;
    globalThis.SolomonHistorical.applyDecision(stA, 'thai_access', true, []);
    globalThis.SolomonHistorical.applyDecision(stA, 'southern_indochina', true, []);
    const aById = new Map(stA.bases.map((b) => [b.id, b]));
    check('南方監査: タイ通行・南部仏印の使用権が新拠点へ及ぶ',
      ['chiang_mai','khorat','hat_yai','kanchanaburi','da_nang'].every((id) => aById.get(id).accessOwner === 'JP') && !aById.get('vientiane').accessOwner);
  }
  {
    const savedOld = JSON.parse(api.exportStrategicSaveData(st));
    savedOld.bases = savedOld.bases.filter((b) => !NEW_SOUTH.includes(b.id));
    const ob = savedOld.bases.find((b) => b.id === 'batavia'); ob.industry.oilField = 5; ob.industry.bauxiteMine = 2;
    const ok2 = savedOld.bases.find((b) => b.id === 'balikpapan'); ok2.industry.oilField = 4;
    const restoredOld = api.importStrategicSaveData(JSON.stringify(savedOld));
    const nlOil = restoredOld.bases.filter((b) => b.owner === 'NL').reduce((a, b) => a + (b.industry?.oilField || 0), 0);
    check('南方監査: 拡充前セーブでも蘭印油田総量が膨らまない', nlOil === 10, `NL oil=${nlOil}`);
  }

  // 南方監査提案の実装: 守備隊史実規模化・マンダレー河川港・仏印縦貫段階開通
  {
    const totalMp = (owner) => st.bases.filter((b) => b.owner === owner)
      .reduce((a, b) => a + (b.groundUnits || []).filter((u) => u.owner === owner).reduce((x, u) => x + (u.manpower || 0), 0), 0);
    check('南方提案: 蘭印・仏印・タイ守備隊が1935年平時規模へ増強（動員総数は入れない）',
      totalMp('NL') === 26400 && totalMp('FR') === 25750 /* 拠点追加第2段階でタヒチ守備100 */ && totalMp('TH') === 16900
      && byId.get('jakarta').groundUnits.reduce((a, u) => a + u.manpower, 0) + byId.get('bandung').groundUnits.reduce((a, u) => a + u.manpower, 0) === 9100
      && byId.get('hanoi').groundUnits.reduce((a, u) => a + u.manpower, 0) + byId.get('haiphong').groundUnits.reduce((a, u) => a + u.manpower, 0) + byId.get('lang_son').groundUnits.reduce((a, u) => a + u.manpower, 0) === 11000
      && byId.get('bangkok').groundUnits.reduce((a, u) => a + u.manpower, 0) === 8100 /* 第4段階Cでナコンへ300分割 */
      && byId.get('hat_yai').groundUnits.reduce((a, u) => a + u.manpower, 0) === 400,
      `NL=${totalMp('NL')} FR=${totalMp('FR')} TH=${totalMp('TH')}`);
    const mand = byId.get('mandalay');
    check('南方提案: マンダレーは河川港Lv2・海上上陸不可・イラワジ川水運で接続',
      mand.portLv === 2 && mand.riverPort === true && mand.canLand === false
      && mand.routes.every((r) => r.kind === 'river') && mand.routes.some((r) => r.to === 'yenangyaung')
      && mand.landRoutes.some((r) => r.to === 'yenangyaung' && r.name.includes('イラワジ川水運'))
      && byId.get('yenangyaung').landRoutes.some((r) => r.to === 'rangoon'));
    // 第2段階: マンダレー—ラングーン水運はイェナンジャウン経由に分割済み
    check('南方提案: 仏印縦貫は北半分既開通・南半分1936年開通（段階開通）',
      (railDefs.find((r) => r.id === 'hanoi|da_nang')?.openedYear || 0) <= 1935
      && railDefs.find((r) => r.id === 'da_nang|qui_nhon')?.openedYear === 1936 && railDefs.find((r) => r.id === 'qui_nhon|cam_ranh')?.openedYear === 1936 && railDefs.find((r) => r.id === 'cam_ranh|saigon')?.openedYear === 1913
      && railDefs.find((r) => r.id === 'hanoi|da_nang')?.gauge === 'metre');
    // 旧セーブ: マンダレー港Lv0・守備隊小規模のまま読み込み、港だけ引き上げ・部隊は上書きしない
    const savedM = JSON.parse(api.exportStrategicSaveData(st));
    const sm = savedM.bases.find((b) => b.id === 'mandalay'); sm.portLv = 0;
    sm.groundUnits = [{ id: 'mandalay_garrison', name: '旧守備隊', owner: 'UK', category: 'infantry', manpower: 800, orgPct: 100, equipment: {} }];
    const sj = savedM.bases.find((b) => b.id === 'jakarta');
    sj.groundUnits = [{ id: 'jakarta_garrison', name: '旧バタビア守備隊', owner: 'NL', category: 'infantry', manpower: 1800, orgPct: 100, equipment: {} }];
    const restoredM = api.importStrategicSaveData(JSON.stringify(savedM));
    const rm = restoredM.bases.find((b) => b.id === 'mandalay');
    const rj = restoredM.bases.find((b) => b.id === 'jakarta');
    check('南方提案: 旧セーブでマンダレー河川港が補完され既存守備隊は上書きされない',
      rm.portLv === 2 && rm.riverPort === true && rm.canLand === false
      && rm.groundUnits.reduce((a, u) => a + u.manpower, 0) === 800
      && rj.groundUnits.reduce((a, u) => a + u.manpower, 0) === 1800
      && restoredM.saveFormatVersion === 3);
    // 河川港拡張はLv3まで可・浜辺処理は0のまま
    const stE = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const me = stE.bases.find((b) => b.id === 'mandalay');
    me.owner = 'JP'; me.cement = 9999; me.iron = 9999; me.groundUnits.forEach((u) => { u.owner = 'JP'; });
    const exp = globalThis.SolomonHistorical.startBaseExpansion(stE, me, 'port');
    const stOld = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const hn = stOld.bases.find((b) => b.id === 'hanoi');
    hn.landRoutes.find((r) => r.to === 'da_nang').openedYear = 1936; // 旧形式セーブの残存値
    globalThis.SolomonHistorical.ensureRailways(stOld);
    check('南方提案: 旧形式セーブの仏印縦貫開通年が路線定義へ再同期される',
      hn.landRoutes.find((r) => r.to === 'da_nang').openedYear === 1927);
    check('南方提案: 河川港は拡張でき上限Lv3・上陸受入は生じない',
      exp.ok === true && exp.job.label.includes('河川港')
      && (() => { globalThis.SolomonHistorical.completeBaseExpansion(stE, exp.job, me, [], 'JP');
        return me.portLv === 3 && me.beachThroughput === 0 && me.canLand === false; })());
  }
} catch (e) { check('南方拠点拡充回帰', false, e.stack); }


// 拠点拡充（太平洋島嶼38）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_JP = ['tinian','rota','yap','ulithi','ponape','kusaie','eniwetok','jaluit','wotje','maloelap','mili'];
  const NEW_SOL = ['bougainville','tulagi','new_georgia','admiralty','kavieng','santa_cruz'];
  const NEW_SP = ['tarawa','makin','funafuti','suva','apia','tongatapu','noumea'];
  const NEW_NG = ['lae','wewak','hollandia','madang','milne_bay','buna'];
  const NEW_USP = ['guam','johnston','palmyra','canton'];
  const NEW_AU = ['townsville','sydney','perth','auckland'];
  const NEW_PAC = [...NEW_JP, ...NEW_SOL, ...NEW_SP, ...NEW_NG, ...NEW_USP, ...NEW_AU];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  check('太平洋拠点拡充: 内南洋11・ソロモン/ビスマルク6・ギルバート/南太平洋7・ニューギニア6・米領4・豪州NZ4が実在し所有者が正しい',
    NEW_JP.every((id) => byId.get(id)?.owner === 'JP')
    && byId.get('bougainville').owner === 'AU' && byId.get('tulagi').owner === 'UK'
    && byId.get('noumea').owner === 'FR' && byId.get('hollandia').owner === 'NL'
    && byId.get('guam').owner === 'US' && byId.get('canton').owner === 'UK'
    && NEW_AU.every((id) => byId.get(id)?.owner === 'AU') && st.bases.length === EXPECTED_BASE_COUNT,
    `bases=${st.bases.length}`);
  check('太平洋拠点拡充: 新拠点に地形・海路接続があり海路が双方向（パースは内陸化のため除外）',
    NEW_PAC.filter((id) => id !== 'perth').every((id) => { const b = byId.get(id);
      return b && b.battleTerrain && (b.routes || []).length > 0
        && b.routes.every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0); }));
  check('太平洋拠点拡充: 1935年は小規模守備・未開発環礁は無守備・飛行場なし',
    ['ulithi','eniwetok','wotje','maloelap','mili','makin','funafuti','palmyra','canton']
      .every((id) => (byId.get(id).groundUnits || []).length === 0 && byId.get(id).airbaseLv === 0)
    && (byId.get('johnston').groundUnits || []).length === 0
    && NEW_JP.every((id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0) <= 250)
    && byId.get('guam').groundUnits.reduce((a, u) => a + u.manpower, 0) === 250 && !byId.get('guam').groundUnits.some((u) => (u.equipment?.us_5in51_coastal || 0) > 0)
    && byId.get('tinian').airbaseLv === 0 && byId.get('tarawa').airbaseLv === 0);
  check('太平洋拠点拡充: サイパン/テニアン・ブリスベン/シドニー分割と南太平洋海域',
    byId.get('saipan').name.includes('サイパン島') && byId.get('tinian').routes.some((r) => r.to === 'saipan')
    && byId.get('brisbane').name.includes('ブリスベン軍港') && byId.get('sydney').isDockyard === true
    && world.STRATEGIC_SEA_ZONES.some((z) => z.id === 'zone_south_pacific')
    && byId.get('suva').zoneId === 'zone_south_pacific' && byId.get('auckland').zoneId === 'zone_south_pacific');
  check('太平洋拠点拡充: 米豪連絡線が海路でつながる（真珠湾—カントン—パゴパゴ—アピア—スバ—オークランド）',
    byId.get('palmyra').routes.some((r) => r.to === 'canton')
    && byId.get('canton').routes.some((r) => r.to === 'pago_pago')
    && byId.get('pago_pago').routes.some((r) => r.to === 'apia')
    && byId.get('apia').routes.some((r) => r.to === 'suva')
    && byId.get('suva').routes.some((r) => r.to === 'auckland')
    && byId.get('guam').routes.some((r) => r.to === 'rota'));
  // 旧セーブ補完: 新拠点を除去したセーブを読み込む
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  saved.bases = saved.bases.filter((b) => !NEW_PAC.includes(b.id));
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('太平洋拠点拡充: 旧セーブへ新拠点と海路が補完される（現行形式v3）',
    NEW_PAC.every((id) => rById.has(id)) && rById.get('saipan').routes.some((r) => r.to === 'tinian')
    && rById.get('pearl_harbor').routes.some((r) => r.to === 'johnston')
    && restored.saveFormatVersion === 3 && restored.bases.length === EXPECTED_BASE_COUNT,
    `bases=${restored.bases.length}`);
  // 進行年セーブ: 周辺が日本支配なら新拠点も追随し敵拠点が湧かない
  const saved43 = JSON.parse(api.exportStrategicSaveData(st));
  saved43.eraYear = 1943; saved43.eraMonth = 6;
  saved43.bases = saved43.bases.filter((b) => !NEW_PAC.includes(b.id));
  saved43.declaredWars = [{ a: 'JP', b: 'AU', year: 1941, month: 12 }, { a: 'JP', b: 'UK', year: 1941, month: 12 }];
  saved43.bases.forEach((b) => { if (['rabaul','guadalcanal','truk','kwajalein','tulagi','buin','santa_isabel'].includes(b.id)) b.owner = 'JP'; });
  const restored43 = api.importStrategicSaveData(JSON.stringify(saved43));
  check('太平洋拠点拡充: 進行年セーブでは周辺所有へ追随する',
    restored43.bases.find((b) => b.id === 'bougainville').owner === 'JP'
    && restored43.bases.find((b) => b.id === 'new_georgia').owner === 'JP');
  // 太平洋監査回帰: 平時進行年旧セーブで敵飛び地・同盟国所有が反転しない
  const saved36 = JSON.parse(api.exportStrategicSaveData(st));
  saved36.eraYear = 1936;
  saved36.bases = saved36.bases.filter((b) => !NEW_PAC.includes(b.id));
  const restored36 = api.importStrategicSaveData(JSON.stringify(saved36));
  const r36 = new Map(restored36.bases.map((b) => [b.id, b]));
  check('太平洋監査: 平時進行年旧セーブでグアム・タラワ・アピアの所有と守備が不変',
    r36.get('guam').owner === 'US' && r36.get('tarawa').owner === 'UK' && r36.get('apia').owner === 'AU'
    && r36.get('guam').groundUnits.reduce((a, u) => a + u.manpower, 0) === 250);
  // 太平洋監査回帰: 水上機・不時着場から飛行場へ転換建設でき、地形上限を超えない
  const stExp = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const tinian = stExp.bases.find((b) => b.id === 'tinian');
  tinian.cement = 5000; tinian.iron = 5000;
  const expRes = globalThis.SolomonHistorical.startBaseExpansion(stExp, tinian, 'airfield');
  check('太平洋監査: テニアン（不時着場）に飛行場を新設できる', expRes.ok === true, JSON.stringify(expRes));
  if (expRes.ok) {
    globalThis.SolomonHistorical.completeBaseExpansion(stExp, expRes.job, tinian, [], 'JP');
    check('太平洋監査: 飛行場転換完了でairfield Lv1になる', tinian.airType === 'airfield' && tinian.airbaseLv === 1);
  }
  const ulithi = stExp.bases.find((b) => b.id === 'ulithi');
  ulithi.cement = 5000; ulithi.iron = 5000;
  check('太平洋監査: ウルシー（水上機専用泊地）は滑走路建設不可',
    globalThis.SolomonHistorical.startBaseExpansion(stExp, ulithi, 'airfield').ok === false);
  const tarawa = stExp.bases.find((b) => b.id === 'tarawa');
  tarawa.owner = 'JP'; tarawa.airType = 'airfield'; tarawa.airbaseLv = 1; tarawa.cement = 5000; tarawa.iron = 5000;
  check('太平洋監査: 環礁は飛行場Lv1が上限（地形上限）',
    globalThis.SolomonHistorical.startBaseExpansion(stExp, tarawa, 'airfield').ok === false);
  // 太平洋監査回帰: 豪州鉄道接続と本土判定
  check('太平洋監査: 豪州鉄道（新拠点経由でタウンズビル—ブリスベン—シドニー—パース）と本土判定',
    byId.get('townsville').landRoutes.some((r) => r.to === 'rockhampton')
    && byId.get('brisbane').landRoutes.some((r) => r.to === 'newcastle_au')
    && byId.get('adelaide').landRoutes.some((r) => r.to === 'kalgoorlie') && byId.get('kalgoorlie').landRoutes.some((r) => r.to === 'perth')
    && world.isHomelandBase(byId.get('townsville'), 'AU') && world.isHomelandBase(byId.get('auckland'), 'AU')
    && world.isHomelandBase(byId.get('perth'), 'AU') && byId.get('perth').zoneId === 'zone_indian_ocean');
  // 太平洋監査回帰: 海路ウェイポイントがニューギニア北岸で大迂回しない
  const wpDist = (a, b) => {
    const pts = [[a.lat, a.lon], ...globalThis.SolomonSeaRoute.buildSeaWaypoints([a.lat, a.lon], [b.lat, b.lon])];
    let d = 0; for (let i = 1; i < pts.length; i++) d += api.calcNauticalMiles(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    return d;
  };
  check('太平洋監査: アドミラルティ—カビエン海路がグアム経由の大迂回にならない',
    wpDist(byId.get('admiralty'), byId.get('kavieng')) < 700,
    `dist=${Math.round(wpDist(byId.get('admiralty'), byId.get('kavieng')))}nm`);
  check('太平洋監査: パース—シドニー海路が豪州北回りにならない',
    wpDist(byId.get('fremantle'), byId.get('sydney')) < 3000,
    `dist=${Math.round(wpDist(byId.get('fremantle'), byId.get('sydney')))}nm`);
  // 太平洋監査回帰: 1935年施設・守備の年代是正
  check('太平洋監査: 1935年はヤップ・ツラギ・スバ等に水上機施設なし、内南洋は南洋庁警察',
    ['yap','ponape','jaluit','tulagi','admiralty','kavieng','suva','apia','noumea'].every((id) => byId.get(id).airbaseLv === 0)
    && byId.get('yap').groundUnits[0].name.includes('南洋庁警察')
    && byId.get('saipan').population === 2 && !byId.get('saipan').name.includes('本庁')
    && byId.get('rabaul').groundUnits.reduce((a, u) => a + u.manpower, 0) === 50);
} catch (e) { check('太平洋拠点拡充回帰', false, e.stack); }


// 拠点拡充（本土12・朝鮮9・満州9）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_HOME = ['hakodate','asahikawa','aomori','akita','kanazawa','kyoto','kobe','okayama','takamatsu','moji','nagasaki','kumamoto'];
  const NEW_KOR = ['incheon','daejeon','daegu','jeonju','gwangju','wonsan','hamhung','rajin','sinuiju'];
  const NEW_MAN = ['benxi','fuxin','jixi','heihe','manzhouli','ulanhot','siping','liaoyang','suifenhe'];
  const NEW_HKM = [...NEW_HOME, ...NEW_KOR, ...NEW_MAN];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0);
  check('本土朝鮮満州拡充: 本土12・朝鮮9・満州9が実在し所有者が正しい（375拠点）',
    NEW_HOME.every((id) => byId.get(id)?.owner === 'JP') && NEW_KOR.every((id) => byId.get(id)?.owner === 'JP')
    && NEW_MAN.every((id) => byId.get(id)?.owner === 'MAN') && st.bases.length === EXPECTED_BASE_COUNT,
    `bases=${st.bases.length}`);
  check('本土朝鮮満州拡充: 全新拠点に地形・人口・陸路接続があり鉄道両端が実在',
    NEW_HKM.every((id) => { const b = byId.get(id);
      return b && b.battleTerrain && b.population > 0 && (b.landRoutes || []).length > 0
        && b.landRoutes.every((r) => byId.has(r.to)); }));
  check('本土朝鮮満州拡充: 海路が双方向で内陸拠点に海路なし',
    NEW_HKM.every((id) => { const b = byId.get(id);
      return (b.portLv > 0 || (b.routes || []).length === 0)
        && (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0); })
    && byId.get('kyoto').portLv === 0 && byId.get('heihe').riverPort === true && byId.get('heihe').canLand === false);
  check('本土朝鮮満州拡充: 工業・資源は分割で総量を抑える（神戸/大阪・本渓湖/鞍山・阜新/撫順・秋田/新潟）',
    byId.get('kobe').industry.steelWorks === 1 && byId.get('osaka').industry.steelWorks === 1
    && byId.get('benxi').industry.ironMine === 1 && byId.get('anzan').industry.ironMine === 2
    && !byId.get('fuxin').industry.coalMine && byId.get('fushun').industry.coalMine === 4
    && byId.get('benxi').industry.coalMine === 1 && !byId.get('anzan').industry.coalMine && byId.get('liaoyang').industry.coalMine === 1
    && byId.get('jixi').industry.coalMine === 1 && !(byId.get('seishin').industry.coalMine > 0)
    && byId.get('akita').industry.oilField === 1 && !(byId.get('niigata').industry.oilField > 0));
  check('本土朝鮮満州拡充: 内地師団が衛戍地へ移り本土判定に新拠点が含まれる',
    mp('aomori') >= 7000 && mp('takamatsu') >= 7000 && mp('kumamoto') >= 7000 && mp('kanazawa') >= 7000 && mp('asahikawa') === 1500
    && NEW_HOME.every((id) => world.isHomelandBase(byId.get(id), 'JP'))
    && byId.get('keijo').groundUnits.some((u) => u.id.startsWith('korea_20div')));
  check('本土朝鮮満州拡充: 鉄道幹線が新拠点経由でつながる（東海道・京釜・満鉄）',
    byId.get('osaka').landRoutes.some((r) => r.to === 'kyoto') && byId.get('kyoto').landRoutes.some((r) => r.to === 'nagoya')
    && byId.get('busan').landRoutes.some((r) => r.to === 'daegu') && byId.get('daejeon').landRoutes.some((r) => r.to === 'keijo')
    && byId.get('anzan').landRoutes.some((r) => r.to === 'liaoyang') && byId.get('siping').landRoutes.some((r) => r.to === 'hsinking')
    && byId.get('aomori').landRoutes.some((r) => r.to === 'hakodate' && r.chokepoint === 'ferry'));
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  saved.bases = saved.bases.filter((b) => !NEW_HKM.includes(b.id));
  const agg = saved.bases.find((b) => b.id === 'osaka');
  agg.industry.steelWorks = 2; agg.population = 320; // 拡充前の集約値
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('本土朝鮮満州拡充: 旧セーブへ新拠点が補完され集約側が再同期される（現行形式v3）',
    NEW_HKM.every((id) => rById.has(id)) && rById.get('osaka').industry.steelWorks === 1
    && rById.get('kyoto').landRoutes.some((r) => r.to === 'osaka')
    && restored.saveFormatVersion === 3 && restored.bases.length === EXPECTED_BASE_COUNT,
    `bases=${restored.bases.length}`);
} catch (e) { check('本土朝鮮満州拠点拡充回帰', false, e.stack); }

// 本土・朝鮮・満州監査回帰（バイパス・開通年・旧セーブ・ソ連攻勢・セーブ容量）
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0);
  const railDefs = world.STRATEGIC_RAILWAYS;
  const railById = new Map(railDefs.map((r) => [r.id, r]));
  const pairSet = new Set(railDefs.flatMap((r) => [`${r.from}|${r.to}`, `${r.to}|${r.from}`]));
  check('本土朝鮮満州監査: 旧直通バイパスが残っていない',
    ['kure|osaka', 'asahikawa|hakodate', 'kitakyushu|ube', 'vladivostok|suifenhe', 'anzan|benxi', 'jixi|jiamusi', 'rajin|yanji']
      .every((id) => !pairSet.has(id))
    && pairSet.has('sapporo|hakodate') && pairSet.has('andong|benxi') && pairSet.has('benxi|mukden'));
  check('本土朝鮮満州監査: 鉄道開通年・種別・容量・軌間が史実寄り',
    railById.get('pyongyang|wonsan')?.openedYear === 1941
    && (railById.get('konan|seishin')?.openedYear || 0) === 0
    && railById.get('jinzhou|fuxin')?.openedYear === 1938
    && railById.get('siping|tonghua')?.openedYear === 1938
    && railById.get('botanko|jixi')?.openedYear === 1937
    && railById.get('andong|benxi')?.kind === 'railway' && railById.get('benxi|mukden')?.kind === 'railway'
    && railById.get('ube|moji')?.capacity === 96 && railById.get('ube|moji')?.chokepoint === 'ferry'
    && railById.get('blagoveshchensk|heihe')?.kind === 'road'
    && railById.get('ussuriysk|suifenhe')?.kind === 'railway' && railById.get('ussuriysk|suifenhe')?.gauge === 'broad'
    && railById.get('takamatsu|hiroshima')?.chokepoint === 'ferry');
  check('本土朝鮮満州監査: 内陸都市に港・海路・上陸可がなく羅津港と人口・地形が是正済み',
    ['keijo', 'sapporo', 'gwangju'].every((id) => byId.get(id).portLv === 0 && byId.get(id).routes.length === 0 && byId.get(id).canLand === false)
    && byId.get('rajin').portLv === 2 && byId.get('kobe').population === 91
    && byId.get('kyoto').battleTerrain === 'urban' && byId.get('benxi').battleTerrain === 'mountain'
    && byId.get('suifenhe').battleTerrain === 'mountain' && byId.get('okayama').battleTerrain === 'plain'
    && byId.get('hakodate').zoneId === 'zone_home_islands');
  check('本土朝鮮満州監査: 朝鮮軍配置が衛戍地へ再配分され総量が膨らまない',
    mp('hamhung') === 1800 && mp('daegu') === 1500 && mp('pyongyang') === 2500
    && mp('busan') === 1200 && mp('rajin') === 400 && mp('incheon') === 300 && mp('keijo') <= 11800);
  {
    const ids = st.bases.flatMap((b) => (b.groundUnits || []).map((u) => u.id));
    check('本土朝鮮満州監査: 初期部隊IDが一意', new Set(ids).size === ids.length,
      `units=${ids.length} unique=${new Set(ids).size}`);
  }
  {
    // 並行路線（綏佳線鉄道と松花江水運）が互いを上書きしない
    globalThis.SolomonHistorical.ensureRailways(st);
    const harbinRoutes = byId.get('harbin').landRoutes.filter((r) => r.to === 'jiamusi');
    check('本土朝鮮満州監査: 並行路線が共存し綏佳線が鉄道として使える',
      harbinRoutes.some((r) => r.railwayId === 'harbin|jiamusi' && r.kind === 'railway' && r.openedYear === 1940)
      && harbinRoutes.some((r) => r.railwayId === 'jiamusi|harbin' && r.kind === 'road'),
      JSON.stringify(harbinRoutes.map((r) => [r.railwayId, r.kind, r.openedYear])));
  }
  {
    // 本土・朝鮮・満州の再占領拠点で治安が回復する
    const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const osaka = stS.bases.find((b) => b.id === 'osaka');
    osaka.security = 38;
    globalThis.SolomonHistorical.processHistoricalSystems(stS, { year: 1935, month: 1 }, []);
    check('本土朝鮮満州監査: 本土拠点の治安が回復する', osaka.security > 38, `security=${osaka.security}`);
  }
  {
    // ソ連1945年攻勢がザバイカル・アムール・沿海州の複数軸で始まる
    const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stW.eraYear = 1945; stW.eraMonth = 8;
    api.declareWar(stW, 'SU', 'JP', []);
    api.declareWar(stW, 'SU', 'MAN', []);
    globalThis.SolomonStrategicAI.runAiLandOffensive(stW, 'SU', 1945, 8, []);
    const targets = stW.bases.filter((b) => b.owner === 'SU')
      .flatMap((b) => (b.groundUnits || []).filter((u) => u.marching).map((u) => u.marching.toBaseId));
    check('本土朝鮮満州監査: ソ連攻勢が国境駅経由の複数軸で始まる',
      targets.includes('manzhouli') && targets.includes('heihe') && targets.includes('suifenhe'),
      `targets=${targets.join(',')}`);
  }
  {
    // 旧セーブ: 投資超過分を保持し、飛び地湧き・綏芬河無血反転を起こさない
    const NEW_HKM = ['hakodate','asahikawa','aomori','akita','kanazawa','kyoto','kobe','okayama','takamatsu','moji','nagasaki','kumamoto',
      'incheon','daejeon','daegu','jeonju','gwangju','mokpo','wonsan','hamhung','rajin','sinuiju',
      'benxi','fuxin','jixi','heihe','manzhouli','ulanhot','siping','liaoyang','suifenhe'];
    const saved = JSON.parse(api.exportStrategicSaveData(st));
    saved.eraYear = 1944; saved.eraMonth = 6;
    saved.bases = saved.bases.filter((b) => !NEW_HKM.includes(b.id));
    const agg = saved.bases.find((b) => b.id === 'osaka');
    agg.industry.steelWorks = 4; // プレイヤー投資済みの集約値
    saved.declaredWars = [...(saved.declaredWars || []), { a: 'US', b: 'JP', year: 1941, month: 12 }];
    ['keijo', 'busan', 'pyongyang', 'konan', 'seishin'].forEach((id) => {
      const b = saved.bases.find((x) => x.id === id); if (b) b.owner = 'US';
    });
    const restored = api.importStrategicSaveData(JSON.stringify(saved));
    const rById = new Map(restored.bases.map((b) => [b.id, b]));
    check('本土朝鮮満州監査: 旧セーブ再同期で投資超過分が保持される',
      rById.get('osaka').industry.steelWorks === 3 && rById.get('kobe').industry.steelWorks === 1,
      `osaka=${rById.get('osaka').industry.steelWorks}`);
    check('本土朝鮮満州監査: 朝鮮占領下の旧セーブで新拠点が飛び地化しない',
      ['incheon', 'daejeon', 'daegu', 'jeonju', 'gwangju', 'mokpo', 'wonsan', 'hamhung', 'rajin'].every((id) => rById.get(id).owner === 'US'),
      ['incheon','daejeon','daegu','jeonju','gwangju','mokpo','wonsan','hamhung','rajin'].map((id) => `${id}:${rById.get(id).owner}`).join(','));
    const saved2 = JSON.parse(api.exportStrategicSaveData(st));
    saved2.eraYear = 1945; saved2.eraMonth = 9;
    saved2.bases = saved2.bases.filter((b) => !NEW_HKM.includes(b.id));
    saved2.declaredWars = [...(saved2.declaredWars || []), { a: 'SU', b: 'JP', year: 1945, month: 8 }, { a: 'SU', b: 'MAN', year: 1945, month: 8 }];
    const restored2 = api.importStrategicSaveData(JSON.stringify(saved2));
    const suifenhe = restored2.bases.find((b) => b.id === 'suifenhe');
    check('本土朝鮮満州監査: 対ソ交戦中旧セーブでも綏芬河が無血反転しない',
      suifenhe.owner === 'MAN', `owner=${suifenhe.owner}`);
  }
  {
    const raw = api.exportStrategicSaveData(st);
    const restored = api.importStrategicSaveData(raw);
    check('本土朝鮮満州監査: セーブ容量が削減され往復で拠点・艦隊intelが再生成される',
      raw.length < 1100000 && restored.bases.length === EXPECTED_BASE_COUNT
      && restored.bases.every((b) => b.intel && typeof b.intel === 'object')
      && restored.fleets.every((f) => f.intel && typeof f.intel === 'object'),
      `bytes=${raw.length}`);
  }
} catch (e) { check('本土朝鮮満州監査回帰', false, e.stack); }

// 拠点拡充（インド11・豪州10・NZ2）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_IND = ['delhi','madras','karachi','lahore','ahmedabad','nagpur','hyderabad','bangalore','trincomalee','dibrugarh','imphal'];
  const NEW_AU2 = ['melbourne','adelaide','canberra','hobart','cairns','rockhampton','newcastle_au','fremantle','broome','port_hedland'];
  const NEW_NZ = ['wellington','christchurch'];
  const NEW_IA = [...NEW_IND, ...NEW_AU2, ...NEW_NZ];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0);
  check('インド豪州拡充: インド11・豪州10・NZ2が実在し所有者が正しい（375拠点）',
    NEW_IND.every((id) => byId.get(id)?.owner === 'UK')
    && [...NEW_AU2, ...NEW_NZ].every((id) => byId.get(id)?.owner === 'AU')
    && st.bases.length === EXPECTED_BASE_COUNT, `bases=${st.bases.length}`);
  check('インド豪州拡充: 全新拠点に地形・陸路または海路接続があり両端が実在',
    NEW_IA.every((id) => { const b = byId.get(id);
      return b && b.battleTerrain && ((b.landRoutes || []).length > 0 || (b.routes || []).length > 0)
        && (b.landRoutes || []).every((r) => byId.has(r.to))
        && (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0)
        && (b.portLv > 0 || (b.routes || []).length === 0); }));
  check('インド豪州拡充: 工業・資源は集約分割（トリンコマリー/コロンボ・ニューカッスル/シドニー・フリーマントル/パース・ナーグプル石炭）',
    byId.get('trincomalee').isDockyard === true && byId.get('colombo').isDockyard === false
    && byId.get('newcastle_au').industry.steelWorks === 1 && byId.get('sydney').industry.steelWorks === 1
    && byId.get('perth').portLv === 0 && byId.get('perth').routes.length === 0 && byId.get('fremantle').portLv === 4
    && byId.get('nagpur').industry.coalMine === 1 && byId.get('calcutta').industry.coalMine === 3
    && byId.get('dibrugarh').industry.oilField === 1 && byId.get('dibrugarh').industry.refinery === 1 && !(byId.get('port_hedland').industry.ironMine > 0) && !(byId.get('nagpur').industry.ironMine > 0)
    && byId.get('newcastle_au').industry.coalMine === 2 && byId.get('brisbane').industry.coalMine === 1);
  check('インド豪州拡充: 鉄道軌間（インド広軌/メートル・QLD狭軌・VIC広軌・WA/NZ狭軌）と豪州本土判定',
    byId.get('calcutta').landRoutes.find((r) => r.to === 'patna')?.gauge === 'broad' && byId.get('patna').landRoutes.find((r) => r.to === 'delhi')?.gauge === 'broad'
    && byId.get('calcutta').landRoutes.find((r) => r.to === 'dimapur')?.gauge === 'metre' && !byId.get('calcutta').landRoutes.some((r) => r.to === 'dibrugarh')
    && byId.get('townsville').landRoutes.find((r) => r.to === 'rockhampton')?.gauge === 'narrow'
    && byId.get('melbourne').landRoutes.find((r) => r.to === 'adelaide')?.gauge === 'broad'
    && byId.get('perth').landRoutes.find((r) => r.to === 'fremantle')?.gauge === 'narrow'
    && byId.get('auckland').landRoutes.find((r) => r.to === 'wellington')?.gauge === 'narrow'
    && [...NEW_AU2, ...NEW_NZ].every((id) => world.isHomelandBase(byId.get(id), 'AU')));
  check('インド豪州拡充: 1935年守備は英印軍・豪州市民軍の平時規模（小拠点は小規模）',
    mp('delhi') === 6000 && mp('lahore') === 8000 && mp('melbourne') === 6000 && mp('sydney') === 5900
    && mp('imphal') === 400 && mp('broome') === 200 && mp('canberra') === 400);
  const hump = world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_hump_airlift');
  check('インド豪州拡充: ハンプ空輸がアッサム（ディマプル）起点に接続',
    hump.chokepointIds.includes('dimapur') && hump.pathNodeIds[1] === 'dimapur');
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  saved.bases = saved.bases.filter((b) => !NEW_IA.includes(b.id));
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('インド豪州拡充: 旧セーブへ新拠点が補完される（現行形式v3・331拠点）',
    NEW_IA.every((id) => rById.has(id)) && restored.saveFormatVersion === 3 && restored.bases.length === EXPECTED_BASE_COUNT,
    `bases=${restored.bases.length}`);
  // 監査回帰: via符号・投影範囲・軌間・陸路順序・旧セーブ再同期/路線引き継ぎ
  const railDefsIA = world.STRATEGIC_RAILWAYS;
  check('インド豪州監査: 豪NZ鉄道viaが南半球にあり全拠点が投影範囲内',
    railDefsIA.filter((r) => ['townsville','rockhampton','brisbane','sydney','melbourne','adelaide','perth','auckland'].includes(r.from) || ['rockhampton','brisbane','newcastle_au','melbourne','adelaide','perth','port_hedland','wellington'].includes(r.to))
      .every((r) => (r.via || []).every(([lat]) => lat < 0))
    && st.bases.every((b) => b.lat >= -46 && b.lat <= 65)); // 地図東・北拡張2026-12-25: 北限58→65°N（フェアバンクス64.84°Nを含む）
  check('インド豪州監査: マドラス—バンガロール広軌・大陸横断は要衝で容量減・パース—ポートヘッドランド—ブルーム順',
    byId.get('madras').landRoutes.find((r) => r.to === 'bangalore')?.gauge === 'broad'
    && railDefsIA.find((r) => r.id === 'adelaide|kalgoorlie')?.capacity < 550
    && byId.get('perth').landRoutes.some((r) => r.to === 'geraldton')
    && byId.get('geraldton').landRoutes.some((r) => r.to === 'port_hedland')
    && !byId.get('perth').landRoutes.some((r) => r.to === 'broome')
    && byId.get('port_hedland').landRoutes.some((r) => r.to === 'broome'));
  const savedOldIA = JSON.parse(api.exportStrategicSaveData(st));
  savedOldIA.bases = savedOldIA.bases.filter((b) => !NEW_IA.includes(b.id));
  const aggOld = (id) => savedOldIA.bases.find((b) => b.id === id);
  aggOld('colombo').isDockyard = true; aggOld('perth').portLv = 4;
  aggOld('sydney').industry = { ...aggOld('sydney').industry, steelWorks: 1, ammoFactory: 2, militaryFactory: 2, civilianFactory: 3 };
  aggOld('calcutta').industry.coalMine = 3; aggOld('brisbane').industry.coalMine = 3; aggOld('auckland').industry.civilianFactory = 2;
  savedOldIA.historical = savedOldIA.historical || {};
  savedOldIA.historical.railways = { ...(savedOldIA.historical.railways || {}),
    'townsville|brisbane': { condition: 37, capacityMul: 1, doubleTrack: false, gauge: 'narrow', kind: 'railway' },
    'brisbane|sydney': { condition: 44, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'railway' },
    'sydney|perth': { condition: 51, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'railway' } };
  savedOldIA.historical.railwayRepairPriority = 'townsville|brisbane';
  const restoredOldIA = api.importStrategicSaveData(JSON.stringify(savedOldIA));
  const roById = new Map(restoredOldIA.bases.map((b) => [b.id, b]));
  check('インド豪州監査: 旧セーブ集約分割再同期（造船廠・港Lv・製鉄・石炭の二重化なし）',
    roById.get('colombo').isDockyard === false && roById.get('trincomalee').isDockyard === true
    && roById.get('perth').portLv === 0
    && roById.get('sydney').industry.steelWorks === 1 && roById.get('newcastle_au').industry.steelWorks === 1
    && roById.get('calcutta').industry.coalMine === 3 && roById.get('brisbane').industry.coalMine === 1
    && roById.get('auckland').industry.civilianFactory === 2);
  check('インド豪州監査: 旧直通鉄道の損傷状態が分割区間へ引き継がれ孤児が残らない',
    restoredOldIA.historical.railways['townsville|rockhampton']?.condition === 37
    && restoredOldIA.historical.railways['brisbane|newcastle_au']?.condition === 44
    && restoredOldIA.historical.railways['adelaide|kalgoorlie']?.condition === 51 && restoredOldIA.historical.railways['kalgoorlie|perth']?.condition === 51
    && !restoredOldIA.historical.railways['townsville|brisbane']
    && restoredOldIA.historical.railwayRepairPriority === 'townsville|rockhampton');
} catch (e) { check('インド豪州拠点拡充回帰', false, e.stack); }

// 拠点拡充第1段階（太平洋島嶼10・東南アジア10、257→277）回帰 2026-12-18
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_PAC = { buin: 'AU', biak: 'NL', morotai: 'NL', efate: 'NEUTRAL', pago_pago: 'US', nauru: 'AU', majuro: 'JP', roi_namur: 'JP', cape_gloucester: 'AU', woleai: 'JP' };
  const NEW_SEA = { phnom_penh: 'FR', kota_bharu: 'UK', songkhla: 'TH', prachuap: 'TH', chumphon: 'TH', akyab: 'UK', clark: 'US', lingayen: 'US', kendari: 'NL', pontianak: 'NL' };
  const NEW20 = [...Object.keys(NEW_PAC), ...Object.keys(NEW_SEA)];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0);
  check('拠点拡充1: 太平洋10・東南アジア10が実在し1935年所有者が正しい（375拠点）',
    Object.entries({ ...NEW_PAC, ...NEW_SEA }).every(([id, o]) => byId.get(id)?.owner === o)
    && st.bases.length === EXPECTED_BASE_COUNT, `bases=${st.bases.length}`);
  check('拠点拡充1: 全新拠点tier3・工業ゼロ・地形明示・接続先実在・海路双方向',
    NEW20.every((id) => { const b = byId.get(id);
      return b.tier === 3 && (id === 'phnom_penh' ? b.industry.civilianFactory === 1 : Object.values(b.industry).every((v) => !v)) && b.battleTerrain
        && ((b.landRoutes || []).length > 0 || (b.routes || []).length > 0)
        && (b.landRoutes || []).every((r) => byId.has(r.to))
        && (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0)
        && (b.portLv > 0 || (b.routes || []).length === 0); }));
  check('拠点拡充1監査: 1935年飛行場（未設営はLv0、アキャブはLv1、クラークはLv2）',
    ['buin','biak','morotai','efate','pago_pago','nauru','majuro','roi_namur','cape_gloucester','woleai','kendari','kota_bharu','lingayen','chumphon'].every((id) => byId.get(id).airbaseLv === 0)
    && byId.get('akyab').airbaseLv === 1
    && byId.get('clark').airbaseLv === 2 && byId.get('clark').portLv === 0 && byId.get('clark').canLand === false
    && byId.get('phnom_penh').airbaseLv === 1 && !byId.get('songkhla').routes.some((r) => r.to === 'penang'));
  check('拠点拡充1: プノンペンは河川港（強襲上陸不可・メコン河川辺でサイゴン接続・陸路でバンコク/サイゴン接続）',
    byId.get('phnom_penh').riverPort === true && byId.get('phnom_penh').canLand === false
    && byId.get('phnom_penh').routes.length === 2 && byId.get('phnom_penh').routes.every((r) => r.kind === 'river')
    && byId.get('phnom_penh').routes.some((r) => r.to === 'saigon') && byId.get('phnom_penh').routes.some((r) => r.to === 'savannakhet')
    && byId.get('phnom_penh').landRoutes.some((r) => r.to === 'bangkok')
    && byId.get('phnom_penh').landRoutes.some((r) => r.to === 'saigon')
    && !byId.get('bangkok').landRoutes.some((r) => r.to === 'saigon'));
  check('拠点拡充1: 守備は無守備・警備隊規模を明示（自動生成の過大守備なし）',
    mp('efate') === 0 && mp('buin') === 50 && mp('cape_gloucester') === 0 && mp('nauru') === 50
    && mp('majuro') === 0 && mp('roi_namur') === 0 && mp('woleai') === 0
    && mp('biak') === 50 && mp('morotai') === 50 && mp('pago_pago') === 100
    && mp('phnom_penh') === 1200 && mp('kota_bharu') === 100 && mp('songkhla') === 100
    && mp('prachuap') === 200 && mp('chumphon') === 100 && mp('akyab') === 300
    && mp('clark') === 800 && mp('lingayen') === 100 && mp('kendari') === 100 && mp('pontianak') === 300);
  check('拠点拡充1: 同一島・実在鉄道・低容量連絡路の陸路接続と旧直通の廃止',
    byId.get('buin').landRoutes.some((r) => r.to === 'bougainville' && r.kind === 'road' && r.capacity <= 70)
    && byId.get('cape_gloucester').landRoutes.some((r) => r.to === 'rabaul' && r.kind === 'road' && r.capacity <= 70)
    && byId.get('kota_bharu').landRoutes.some((r) => r.to === 'kuala_lumpur' && r.kind === 'railway' && r.gauge === 'metre')
    && byId.get('songkhla').landRoutes.some((r) => r.to === 'hat_yai' && r.kind === 'railway')
    && byId.get('prachuap').landRoutes.some((r) => r.to === 'bangkok') && byId.get('prachuap').landRoutes.some((r) => r.to === 'chumphon')
    && byId.get('chumphon').landRoutes.some((r) => r.to === 'nakhon_si_thammarat') && byId.get('nakhon_si_thammarat').landRoutes.some((r) => r.to === 'hat_yai') && !byId.get('chumphon').landRoutes.some((r) => r.to === 'hat_yai') /* 第4段階Cでナコン分割 */
    && !byId.get('bangkok').landRoutes.some((r) => r.to === 'hat_yai')
    && byId.get('clark').landRoutes.some((r) => r.to === 'manila' && r.gauge === 'narrow')
    && byId.get('clark').landRoutes.some((r) => r.to === 'lingayen')
    && byId.get('lingayen').landRoutes.some((r) => r.to === 'baguio' && r.kind === 'road')
    && !byId.get('manila').landRoutes.some((r) => r.to === 'baguio')
    && byId.get('kendari').landRoutes.some((r) => r.to === 'makassar' && r.kind === 'road' && r.capacity <= 70)
    && byId.get('hat_yai').portLv === 0 && byId.get('hat_yai').routes.length === 0);
  check('拠点拡充1: 人口・守備・工業の総量相殺（集約側を分割分だけ減算）',
    byId.get('saigon').population === 25 && byId.get('phnom_penh').population === 10
    && byId.get('bangkok').population === 63 && byId.get('hat_yai').population === 1 /* 第4段階Cでナコンへ2分割 */ && byId.get('songkhla').population === 2
    && byId.get('manila').population === 52 /* 第4段階Cでカガヤンへ4分割 */ && byId.get('rangoon').population + byId.get('port_blair').population === 41 && byId.get('akyab').population === 3
    && mp('saigon') + mp('cam_ranh') === 6800 && mp('bangkok') === 8100 && mp('hat_yai') === 400 && mp('rangoon') + mp('port_blair') === 2600
    && mp('ambon') + mp('ternate') === 1000 && mp('makassar') === 700 && mp('jakarta') + mp('bandung') === 9100
    && st.bases.reduce((a, b) => a + Object.values(b.industry).reduce((x, y) => x + y, 0), 0) > 0
    && NEW20.every((id) => id === 'phnom_penh' || !Object.values(byId.get(id).industry).some((v) => v > 0)));
  // 旧セーブ補完: 新20拠点を除去し、旧直通路線状態を持たせて復元する
  const savedOld = JSON.parse(api.exportStrategicSaveData(st));
  savedOld.bases = savedOld.bases.filter((b) => !NEW20.includes(b.id));
  savedOld.historical = savedOld.historical || {};
  savedOld.historical.railways = { ...(savedOld.historical.railways || {}),
    'bangkok|hat_yai': { condition: 41, capacityMul: 1, doubleTrack: false, gauge: 'metre', kind: 'railway' },
    'bangkok|saigon': { condition: 52, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'manila|baguio': { condition: 63, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' } };
  savedOld.historical.railwayRepairPriority = 'bangkok|hat_yai';
  savedOld.bases.find((b) => b.id === 'bangkok').industry.civilianFactory = 4; // プレイヤー投資は再同期で削らない
  const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('拠点拡充1: 旧セーブへ新20拠点が補完され集約側が再同期される（375拠点）',
    NEW20.every((id) => rById.has(id)) && restored.saveFormatVersion === 3 && restored.bases.length === EXPECTED_BASE_COUNT
    && rById.get('hat_yai').portLv === 0 && rById.get('saigon').population === 25
    && (rById.get('saigon').airUnits.potez_25 || 0) + (rById.get('phnom_penh').airUnits.potez_25 || 0) === 6
    && rById.get('phnom_penh').riverPort === true && rById.get('clark').portLv === 0
    && rById.get('bangkok').industry.civilianFactory === 4,
    `bases=${restored.bases.length}`);
  check('拠点拡充1: 旧直通路線の損傷状態が分割区間へ引き継がれ孤児が残らない',
    restored.historical.railways['bangkok|prachuap']?.condition === 41
    && restored.historical.railways['chumphon|nakhon_si_thammarat']?.condition === 41 && restored.historical.railways['nakhon_si_thammarat|hat_yai']?.condition === 41 /* 第4段階Cでナコン分割 */
    && restored.historical.railways['bangkok|phnom_penh']?.condition === 52
    && restored.historical.railways['phnom_penh|saigon']?.condition === 52
    && restored.historical.railways['manila|clark']?.condition === 63
    && restored.historical.railways['manila|clark']?.kind === 'railway' && restored.historical.railways['manila|clark']?.gauge === 'narrow'
    && restored.historical.railways['clark|lingayen']?.kind === 'railway' && restored.historical.railways['clark|lingayen']?.gauge === 'narrow'
    && restored.historical.railways['lingayen|baguio']?.condition === 63
    && !restored.historical.railways['bangkok|hat_yai']
    && !restored.historical.railways['bangkok|saigon']
    && !restored.historical.railways['manila|baguio']
    && restored.historical.railwayRepairPriority === 'bangkok|prachuap');
} catch (e) { check('拠点拡充第1段階回帰', false, e.stack); }



// 英蘭仏太平洋派遣兵器 2026-12-16 回帰
try {
  const ships = globalThis.SolomonShips;
  const air = globalThis.SolomonAircraft.AIRCRAFT_TYPES;
  const groundAll = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
  const byOwner = (obj, o) => Object.values(obj).filter((x) => x.owner === o).length;
  check('英蘭仏・英印: 艦艇UK72・NL22・FR19（インド・海峡植民地沿岸徴用船追加後）（国別徴用輸送船・英国客船・沿岸徴用船・Empire船含む）、航空機UK55・NL25・FR20、陸上UK54・NL25・FR22',
    byOwner(ships.SHIP_CLASSES, 'UK') === 72 && byOwner(ships.SHIP_CLASSES, 'NL') === 22 && byOwner(ships.SHIP_CLASSES, 'FR') === 19
    && byOwner(air, 'UK') === 55 && byOwner(air, 'NL') === 25 && byOwner(air, 'FR') === 20
    && byOwner(groundAll, 'UK') === 54 && byOwner(groundAll, 'NL') === 25 && byOwner(groundAll, 'FR') === 22);
  check('英蘭仏: 代表兵器が存在しdev・reqTechなし（minYear解禁）',
    ['uk_queen_elizabeth_bb', 'uk_renown_bc', 'uk_king_george_v_bb', 'uk_illustrious_cv', 'de_ruyter', 'java_class', 'k_xiv_class', 'o19_class', 'duguay_trouin_cl', 'richelieu_bb'].every((k) => ships.SHIP_CLASSES[k]?.build && !ships.SHIP_CLASSES[k].build.dev && !ships.SHIP_CLASSES[k].build.reqTech)
    && ['uk_buffalo_1', 'uk_hurricane_2b', 'uk_spitfire_8', 'uk_beaufighter_10', 'cw21b_demon', 'brewster_b339c', 'p40e_kittyhawk_nl', 'ms406', 'potez_542'].every((k) => air[k]?.build && !air[k].build.dev && !air[k].build.reqTech)
    && ['uk_25pdr', 'uk_valentine_3', 'uk_sherman_5', 'madsen_lmg', 'bofors_80_aa', 'fr_75_mountain', 'fr_renault_ft'].every((k) => groundAll[k]?.build && !groundAll[k].build.dev && !groundAll[k].build.reqTech));
  check('英蘭仏: 本土専用・欧州専用兵器を含まない',
    !Object.values(ships.SHIP_CLASSES).some((x) => /アーク・ロイヤル|フッド|ダンケルク|シュルクーフ/.test(x.name || ''))
    && !Object.values(air).some((x) => /フォッカーD\.XXI|ドヴォアティーヌD\.520|タイフーン/.test(x.name || '')));
  const stUK = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const deployed = new Set([
    ...stUK.fleets.flatMap((fl) => (fl.ships || []).flatMap((sh) => [sh.classKey, ...Object.keys(sh.airUnits || {})])),
    ...stUK.bases.flatMap((b) => [...Object.keys(b.airUnits || {}), ...(b.groundUnits || []).flatMap((u) => Object.keys(u.equipment || {}))]),
    ...Object.keys(stUK.stockpile?.aircraft || {}), ...Object.keys(stUK.stockpile?.weapons || {})
  ]);
  const allSpecs = { ...ships.SHIP_CLASSES, ...air, ...groundAll };
  const futureDeployed = [...deployed].filter((k) => ['UK', 'NL', 'FR'].includes(allSpecs[k]?.owner) && (allSpecs[k]?.build?.minYear || 1935) > 1935);
  check('英蘭仏: 1935年初期配備へ将来兵器が混入しない（建造中のデ・ロイテルは除く）', futureDeployed.length === 0, futureDeployed.join(','));
  const ukFleet = stUK.fleets.find((f) => f.id === 'uk_1935_china_station');
  const nlFleet = stUK.fleets.find((f) => f.id === 'nl_1935_east_indies');
  const frFleet = stUK.fleets.find((f) => f.id === 'fr_1935_indochina');
  check('英蘭仏: 1935年初期艦隊が実艦級（代理艦級なし）',
    ukFleet.ships.every((sh) => ships.SHIP_CLASSES[sh.classKey]?.owner === 'UK')
    && nlFleet.ships.every((sh) => ships.SHIP_CLASSES[sh.classKey]?.owner === 'NL')
    && frFleet.ships.every((sh) => ships.SHIP_CLASSES[sh.classKey]?.owner === 'FR')
    && stUK.buildQueue.some((q) => q.classKey === 'de_ruyter'));
  check('英蘭仏: 1935年初期地上部隊に固有装備が配備される',
    stUK.bases.flatMap((b) => b.groundUnits || []).some((u) => (u.equipment?.madsen_lmg || 0) > 0)
    && stUK.bases.flatMap((b) => b.groundUnits || []).some((u) => (u.equipment?.fr_fm2429 || 0) > 0)
    && stUK.bases.flatMap((b) => b.groundUnits || []).some((u) => (u.equipment?.uk_lee_enfield_set || 0) > 0));
  // 輸入補充の機種・装備選択が自陣営カタログから選ばれる（ソース配線）
  const aiSrc = fs.readFileSync(path.join(root, 'game/strategic-ai-import.js'), 'utf8'); // 輸入補充は2026-12-30に切り出し
  check('英蘭仏: 輸入補充は能力・年代スコアと自陣営陸上カタログで選択する',
    aiSrc.includes('airScore') && aiSrc.includes('ownGround') && aiSrc.includes('getAvailableGroundCatalog'));
  // 解禁年サンプル（派遣開始年）
  check('英蘭仏: 解禁年が派遣開始年（QE/ヴァリアント型1944・ウォースパイト型1942・レパルス型1941・バッファロー1941・MS406は1939）',
    ships.SHIP_CLASSES.uk_queen_elizabeth_bb.build.minYear === 1944
    && ships.SHIP_CLASSES.uk_warspite_bb.build.minYear === 1942
    && ships.SHIP_CLASSES.uk_repulse_bc.build.minYear === 1941
    && ships.SHIP_CLASSES.uk_renown_bc.build.minYear === 1944
    && air.uk_buffalo_1.build.minYear === 1941
    && air.ms406.build.minYear === 1939
    && groundAll.uk_25pdr.build.minYear === 1940
    && groundAll.bofors_80_aa.build.minYear === 1936);
  check('英蘭仏監査: グラディエーター混入なし・ハリケーンI/ブレニムI/O21級等を追加',
    !air.uk_gladiator_2 && Boolean(air.uk_hurricane_1 && air.uk_blenheim_1 && air.seafire_mk3_fr)
    && Boolean(ships.SHIP_CLASSES.uk_eagle_cv && ships.SHIP_CLASSES.uk_shoreham_sloop && ships.SHIP_CLASSES.o21_class && ships.SHIP_CLASSES.zwaardvisch_class));
  check('英蘭仏監査: ハーミーズ魚雷なし・ネルソン魚雷なし・スーラバヤ主砲2門・ウェリントン雷撃可',
    ships.SHIP_CLASSES.uk_hermes_cv.torpPower === 0 && ships.SHIP_CLASSES.uk_hermes_cv.airCap === 20
    && ships.SHIP_CLASSES.uk_nelson_bb.torpPower === 0
    && ships.SHIP_CLASSES.soerabaia.gunPower === 30 && /単装砲×2基/.test(ships.SHIP_CLASSES.soerabaia.armament.main)
    && air.uk_wellington_14.canTorpedo === true && air.fokker_t4a.canTorpedo === true);
  check('英蘭仏監査: 輸入補充がweaponKeyで選択しundefinedキーを生成しない配線',
    aiSrc.includes('allowedFor(unit, k)') && aiSrc.includes('ownGround[0]?.weaponKey')
    && aiSrc.includes("procurementCandidates(strategicState, 'ground', side, 'aid'")
    && !aiSrc.includes('ownGround[0].itemKey'));
  check('英蘭仏監査: 1935年東インド艦隊はトリンコマリー・旗艦プリモゲ・シンガポール沿岸砲',
    stUK.fleets.find((f) => f.id === 'uk_1935_east_indies')?.dockedBaseId === 'trincomalee'
    && frFleet.ships.some((sh) => sh.name === 'プリモゲ')
    && stUK.bases.find((b) => b.id === 'singapore').groundUnits.some((u) => (u.equipment?.uk_15in_coastal || 0) > 0));
} catch (e) { check('英蘭仏太平洋派遣兵器回帰', false, e.stack); }

// 全体総点検 2026-12-15 回帰: 5系統監査の修正が再発しないことを確認する
try {
  const hist = globalThis.SolomonHistorical, ai = globalThis.SolomonStrategicAI;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const src = (f) => fs.readFileSync(path.join(root, f), 'utf8');

  // 【長期歴史】外国艦に日本水偵が載らない・代替水偵・日本戦車連隊
  const foreignShips = st.fleets.filter((f) => f.owner !== 'JP').flatMap((f) => f.ships.map((sh) => ({ owner: f.owner, sh })));
  check('総点検: 外国艦に日本機（九四式水偵等）が搭載されていない',
    foreignShips.every(({ owner, sh }) => Object.keys(sh.airUnits || {}).every((k) => {
      const spec = globalThis.SolomonAircraft.AIRCRAFT_TYPES[k];
      return spec && (spec.owners || [spec.owner]).includes(owner);
    })));
  const ukCa = st.fleets.find((f) => f.owner === 'UK')?.ships.find((sh) => sh.name === 'ケント');
  const auAv = st.fleets.flatMap((f) => f.ships).find((sh) => sh.name === 'アルバトロス');
  check('総点検: 英実艦級の艦載水偵はウォーラス・豪代理艦は日本機なし',
    ukCa?.classKey === 'uk_county_kent_ca' && (ukCa?.airUnits?.uk_walrus || 0) >= 1 && !(auAv?.airUnits?.alf_94 > 0));
  const tankRegs = st.bases.flatMap((b) => (b.groundUnits || []).filter((u) => /^tank_\dreg/.test(u.id || '')).map((u) => ({ base: b.id, u })));
  check('総点検: 日本戦車第1・2・4連隊が1935年配置にあり九七式中戦車を含まない',
    new Set(tankRegs.map(({ u }) => u.id.split('_').slice(0, 2).join('_'))).size >= 3
    && tankRegs.some(({ u }) => (u.equipment?.type89_iro || 0) > 0)
    && tankRegs.every(({ u }) => !u.equipment?.type97_chiha),
    JSON.stringify(tankRegs.map((t) => t.base)));

  // 【陸海空】信濃名称・P-400 build・支援兵科既定命令
  check('総点検: 信濃は大和型改装表記で改大鳳型表記が残っていない',
    !/改大鳳型/.test(src('data/ships-jp.js') + src('data/tech-tree.js'))
    && /大和型改装/.test(globalThis.SolomonShips.SHIP_CLASSES.shinano_cv.name));
  check('総点検: P-400に生産buildがある', Boolean(globalThis.SolomonAircraft.AIRCRAFT_TYPES.p400.build));
  const ground = globalThis.SolomonGround;
  const mkSupport = (category) => ({ id: 'x', owner: 'JP', category, manpower: 300, orgPct: 100, equipment: {} });
  check('総点検: 支援兵科の既定命令（偵察・通信・衛生=待機、治安=防御）',
    ['recon', 'signals', 'medical'].every((c) => ground.getDefaultOperationOrder(mkSupport(c), false) === 'wait')
    && ground.getDefaultOperationOrder(mkSupport('security'), false) === 'defense');

  // 【技術UIセーブ】研究枠・ki10前提・セーブ正規化
  const tree = globalThis.SolomonTechTree;
  check('総点検: 研究枠はプロファイル基準（JP3・US3・FR最低1）',
    tree.getMaxResearchSlots(st.factions.JP, 'JP') === 3
    && tree.getMaxResearchSlots(st.factions.US, 'US') === 3
    && tree.getMaxResearchSlots(st.factions.FR, 'FR') >= 1);
  check('総点検: 九五式戦闘機が前提未達のまま初期解禁されていない',
    !(st.factions.JP.unlockedTechs || []).includes('jp_wpn_ki10')
    || (st.factions.JP.unlockedTechs || []).includes('jp_sci_base_eng'));
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  saved.tradeContracts = null; saved.landConvoys = [null, 3]; saved.eraYear = '9999'; saved.eraMonth = 99; saved.currentTurn = -5;
  if (saved.fleets[0]) { saved.fleets[0].lat = 'x'; saved.fleets[0].fuel = '120'; }
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  check('総点検: セーブ正規化（配列null・年月・ターン・艦隊数値、現行形式v3）',
    Array.isArray(restored.tradeContracts) && Array.isArray(restored.landConvoys)
    && restored.eraYear >= 1935 && restored.eraYear <= 1949 && restored.eraMonth >= 1 && restored.eraMonth <= 12
    && restored.currentTurn >= 1 && Number.isFinite(restored.fleets[0].lat) && restored.fleets[0].fuel === 120
    && restored.saveFormatVersion === 3);

  // 【経済外交AI】停止中契約拒否・判断見送り逓増・供与遮断・守備判定
  const stTrade = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stTrade.tradeContracts = [{ id: 't1', owner: 'JP', partner: 'US', resourceKey: 'crudeOil', amountPerTurn: 100, status: 'suspended' }];
  const rej = api.setTradeContract(stTrade, 'US', 'crudeOil', 0);
  check('総点検: 停止中契約の変更は理由付きで拒否される', !rej.ok && /停止中/.test(rej.reason || ''));
  check('総点検: 判断見送りの再提示間隔が逓増する',
    hist.decisionRetryTurns('x', 0) === 120 && hist.decisionRetryTurns('x', 1) === 240 && hist.decisionRetryTurns('x', 5) === 480
    && hist.decisionRetryTurns('thai_burma_railway', 0) === 40);
  const stAid = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  api.declareWar(stAid, 'JP', 'US', []);
  // タイが日本と同盟している状態を外交ペアで再現する
  const hAid = hist.ensureHistoricalSystems(stAid);
  hAid.diplomacyPairs = hAid.diplomacyPairs || {};
  const allyKey = Object.keys(hAid.diplomacyPairs).find((k) => k.includes('JP') && k.includes('TH'));
  if (allyKey) hAid.diplomacyPairs[allyKey] = { ...hAid.diplomacyPairs[allyKey], alignment: 'ally', relation: 100 };
  check('総点検: 日本同盟タイへの米供与が遮断される（同盟ペアがある場合）',
    !allyKey || ai.importSupplyFactor(stAid, 'TH', 'US') === 0, `allyKey=${allyKey}`);
  const stDef = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  api.declareWar(stDef, 'JP', 'UK', []);
  const defBase = stDef.bases.find((b) => b.id === 'singapore') || stDef.bases.find((b) => b.owner === 'UK');
  const beforeMen = ai.estimatedEnemyBase(stDef, 'JP', defBase).defMenPlan;
  defBase.groundUnits.push({ id: 'uk_extra', owner: 'UK', category: 'infantry', manpower: 5000, orgPct: 100, equipment: {} });
  check('総点検: AI侵攻守備判定は真値でなく推定守備を使う（未偵察の増援で変わらない）',
    ai.estimatedEnemyBase(stDef, 'JP', defBase).defMenPlan === beforeMen);

  // 【マップ輸送】スケールバー・クラスタ上限・支援装備充足・新線候補
  const smap = globalThis.SolomonStrategicMap;
  const bar = smap.scaleBarSpec(900, 400);
  check('総点検: スケールバーが実距離整合の幅とラベルを持つ',
    bar && bar.widthPx > 20 && bar.widthPx < 400 && bar.nm > 0);
  const nodes = smap.computeBaseScreenNodes(st.bases, 900, 400, {});
  check('総点検: 広域クラスタ構成員が上限28件以内',
    nodes.every((n) => (n.cluster?.length || 1) <= 28));
  const supBase = { groundUnits: [
    { owner: 'JP', category: 'engineer', manpower: 1000, equipmentFill: 0 },
    { owner: 'JP', category: 'signals', manpower: 1000, equipmentFill: 1 }
  ] };
  check('総点検: 支援兵科は装備不足で効果が逓減する',
    hist.supportManpower(supBase, 'JP', 'engineer') === 500
    && hist.supportManpower(supBase, 'JP', 'signals') === 1000);
  // 保守性点検: 支援兵科効果・石炭単価の正本ピン留め（集約先を変えたらここも更新する）
  {
    const SB = hist.SUPPORT_BALANCE;
    const recs = world.REFINING_RECIPES;
    check('保守性: 支援兵科効果定数が正本表に集約されている',
      SB?.engineer?.requiredMen === 500 && SB?.medical?.evacRate === 0.25 && SB?.medical?.fullMen === 500
      && SB?.security?.garrisonWeight === 1.5 && SB?.recon?.baseAccuracy === 0.6
      && hist.SUPPORT_TEMPLATES.engineer.skilledFrac === 0.35
      && hist.divisionSupportCost().manpower === 1000);
    check('保守性: 石炭・屑鉄単価が精製レシピに内包されている',
      recs.steelWorks.coalPerLv === 70 && recs.syntheticFuel.coalPerLv === 100
      && recs.steelWorks.scrapPerLv === 50
      && !/coalNeedPerLv = .*\? 70/.test(src('game/strategic-economy.js')));
    check('保守性: industryProdMul取得が一本化されている',
      globalThis.SolomonTechTree.industryProdMulOf({ JP: { techBonuses: { industryProdMul: 1.14 } } }, 'JP') === 1.14
      && globalThis.SolomonTechTree.industryProdMulOf({}, 'JP') === 1
      && !src('game/strategic-stockpile.js').includes('techBonuses?.industryProdMul'));
  }
  const candSapporo = hist.railwayConstructionCandidates(st, 'sapporo');
  check('総点検: 青函候補は連絡船整備としてのみ出て軌間が明示される',
    candSapporo.every((c) => c.kind !== 'newRail' || c.targetBaseId !== 'ominato')
    && hist.NEW_LINE_CANDIDATES.every((c) => Boolean(c.gauge)));

  // 配線の回帰（ソース確認: 実経路で再現しにくい分岐）
  const wiring = [
    ['貿易配送の港空き容量再配分', 'game/strategic-trade.js', /free/],
    ['中間目標の期限後遡及防止', 'game/historical-systems.js', /pastDeadline/],
    ['外交旧ミラー取込', 'game/historical-systems.js', /importLegacyDiplomacyMirrors/],
    ['仏印使用権の所有者確認', 'game/historical-systems.js', /owner === 'FR'|owner==='FR'/],
    ['AI前線補充の陣営上限とコスト', 'game/strategic-ai.js', /factionAirRoom/],
    ['対抗射撃の二重発砲防止', 'data/ground.js', /counterArtillery/],
    ['車両損耗の保有数比例', 'data/ground.js', /armorAttrition/],
    ['二段索敵twoStage転送', 'data/aircraft.js', /twoStage/],
    ['遅延フライトのセンサー除外', 'game/recon-combat.js', /delayTurns/],
    ['海戦クラスタ直径上限', 'game/tactical-transition.js', /900/],
    ['戦略ターン火災浸水処理', 'game/strategic-economy.js', /processShipTurnDamage/],
    ['石炭二重消費防止', 'game/strategic-economy.js', /coalBudget|coalRatio/],
    ['鉄道ロック送出元基準と真水配分', 'game/strategic-transport.js', /fromBaseId/],
    ['輸送停止と奪還後再開', 'game/strategic-transport.js', /suspended/],
    ['モーダル失敗トースト共通化', 'ui/common.js', /showFailureToast/],
    ['南方表示/4', 'ui/strategic-modals.js', /\/4/]
  ];
  wiring.forEach(([name, file, re]) => check(`総点検配線: ${name}`, re.test(src(file))));
} catch (e) { check('全体総点検回帰', false, e.stack); }


// === 中華民国軍・共産党軍 歴史考証と兵器実装 回帰 ===
try {
  const stCN = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const groundTypes = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
  const airTypes = globalThis.SolomonAircraft.AIRCRAFT_TYPES;
  // 1935年初期配備に minYear>1935 の装備・機種が混入していない
  const badGround = [];
  stCN.bases.forEach((b) => (b.groundUnits || []).forEach((u) => Object.keys(u.equipment || {}).forEach((k) => {
    const y = groundTypes[k]?.build?.minYear; if (y && y > 1935) badGround.push(`${b.id}:${k}(${y})`);
  })));
  check('中国軍: 1935年初期配備に1936年以降の陸上装備が混入しない', badGround.length === 0, badGround.join(','));
  const badAir = [];
  stCN.bases.forEach((b) => Object.keys(b.airUnits || {}).forEach((k) => {
    const y = airTypes[k]?.build?.minYear; if (y && y > 1935) badAir.push(`${b.id}:${k}(${y})`);
  }));
  check('中国軍: 1935年初期配備に1936年以降の機種が混入しない', badAir.length === 0, badAir.join(','));
  // CN/CCP 陸上生産カタログが空でない
  const cnGroundCat = world.GROUND_BUILD_CATALOG.filter((e) => e.owner === 'CN');
  const ccpGroundCat = world.GROUND_BUILD_CATALOG.filter((e) => e.owner === 'CCP');
  check('中国軍: CN陸上生産カタログは国内生産品のみ', cnGroundCat.length >= 5
    && cnGroundCat.every((e) => !e.procurement || e.procurement.mode === 'domestic' || e.procurement.domesticCopy)
    && !cnGroundCat.some((e) => /t26|panzer|vickers|cv35|lefh18|import_truck/.test(e.weaponKey)), `CN=${cnGroundCat.map((e) => e.weaponKey).join(',')}`);
  check('共産党軍: CCP陸上生産カタログが軽装備のみで存在する', ccpGroundCat.length >= 5
    && ccpGroundCat.every((e) => !/t26|panzer|vickers|cv35|_aa|_at/.test(e.weaponKey)), `CCP=${ccpGroundCat.length}`);
  // 供与機はCN国内量産不可、ホーク系は生産可
  const cnAirCat = world.AIRCRAFT_BUILD_CATALOG.filter((e) => e.owner === 'CN').map((e) => e.airKey);
  check('中国空軍: 供与機は国内量産カタログに入らない',
    !cnAirCat.includes('i16_cn') && !cnAirCat.includes('p40b_avg') && !cnAirCat.includes('p40_e')
    && cnAirCat.includes('hawk_2') && cnAirCat.includes('hawk_3'), cnAirCat.join(','));
  // 援蒋ルート供与機種が実在し、史実外機種（F2A/F4F）が残っていない
  const aidKeys = Object.entries(airTypes).filter(([, sp]) => sp.procurement?.mode === 'aid').map(([k]) => k);
  check('援蒋ルート: 供与機種はprocurement定義から自動生成されF2A/F4F/ホークIIIを含まない',
    aidKeys.length >= 10 && aidKeys.every((k) => airTypes[k].procurement.routes?.length)
    && !aidKeys.includes('f2a_buffalo') && !aidKeys.includes('f4f_4') && !aidKeys.includes('hawk_3')
    && ['db3_cn', 'p51_b', 'b25_j', 'c47', 'i153_cn'].every((k) => aidKeys.includes(k))
    && world.AID_CHIANG_ROUTES.every((r) => !r.airSupportKeys && !r.airSupportKey), aidKeys.join(','));
  // 中央軍の厚みと張学良・装甲部隊の存在
  const cnMen = stCN.bases.flatMap((b) => b.groundUnits || []).filter((u) => u.owner === 'CN')
    .reduce((a, u) => a + (u.manpower || 0), 0);
  const allNames = stCN.bases.flatMap((b) => b.groundUnits || []).map((u) => u.name).join(' ');
  check('中国軍: 1935年CN総兵力が集約規模を維持し中央軍・東北軍が実在する',
    cnMen > 200000 && /中央軍/.test(allNames) && /張学良/.test(allNames) && /装甲部隊/.test(allNames), `CN=${cnMen}`);
  // CCP出現イベント（1937年1月に延安がCCP化し紅軍が配置される）
  const stCCP = world.createStrategicScenarioState('long_1935_01_01', 'JP'); const hist = globalThis.SolomonHistorical;
  hist.processHistoricalSystems(stCCP, { year: 1937, month: 1 }, []);
  const yanan = stCCP.bases.find((b) => b.id === 'yanan');
  check('共産党軍: 1937年に延安がCCP根拠地化し紅軍が配置される',
    yanan.owner === 'CCP' && (yanan.groundUnits || []).some((u) => u.owner === 'CCP' && u.manpower >= 3000),
    `owner=${yanan.owner} units=${(yanan.groundUnits || []).length}`);
  // 1937年開戦でMANも交戦状態
  hist.processHistoricalSystems(stCCP, { year: 1937, month: 7 }, []);
  check('中国戦線: 1937年開戦で満州国軍もCN/CCPと交戦状態になる',
    hist.isWarPair('MAN', 'CN', stCCP) && hist.isWarPair('MAN', 'CCP', stCCP));
  // 調達区分: 輸入・供与・鹵獲品は国内生産に入らず、納入は港湾・援蒋ルートに連動する
  const transport = globalThis.SolomonStrategicTransport;
  const cnImportKeys = Object.entries(groundTypes).filter(([, sp]) => sp.procurement?.mode === 'import').map(([k]) => k);
  const cnAidKeys = Object.entries(groundTypes).filter(([, sp]) => sp.procurement?.mode === 'aid').map(([k]) => k);
  check('中国調達: 輸入・供与の陸上装備に調達区分が付く', cnImportKeys.length >= 10 && cnAidKeys.length >= 5,
    `import=${cnImportKeys.join(',')} aid=${cnAidKeys.join(',')}`);
  const stProc = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  for (let i = 0; i < 240; i++) transport.processChinaProcurement(stProc, { year: 1936, month: 6 }, []);
  check('中国調達: 平時に輸入港経由で輸入兵器が納入される',
    (stProc.chinaProcurement.totals.import || 0) > 0, JSON.stringify(stProc.chinaProcurement.totals));
  const stBlock = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stBlock.bases.forEach((b) => { if (['shanghai', 'guangzhou', 'tianjin', 'qingdao', 'fuzhou', 'xiamen', 'shantou', 'hangzhou', 'lianyungang'].includes(b.id)) b.owner = 'JP'; });
  for (let i = 0; i < 240; i++) transport.processChinaProcurement(stBlock, { year: 1938, month: 6 }, []);
  check('中国調達: 輸入港を全て失うと輸入納入が止まる',
    !(stBlock.chinaProcurement.totals.import > 0) && transport.chinaProcurementStatus(stBlock, { year: 1938, month: 6 }).importFactor === 0,
    JSON.stringify(stBlock.chinaProcurement.totals));
  const stAid = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stAid.aidRoutes.aid_northwest.active = true; stAid.aidRoutes.aid_northwest.blocked = false;
  for (let i = 0; i < 240; i++) transport.processChinaProcurement(stAid, { year: 1938, month: 6 }, []);
  const aidDelivered = stAid.chinaProcurement.totals.aidSU || 0;
  stAid.aidRoutes.aid_northwest.active = false; stAid.aidRoutes.aid_northwest.blocked = true;
  for (let i = 0; i < 240; i++) transport.processChinaProcurement(stAid, { year: 1938, month: 7 }, []);
  check('中国調達: ソ連供与は西北ルート開通で届き遮断で止まる',
    aidDelivered > 0 && (stAid.chinaProcurement.totals.aidSU || 0) === aidDelivered,
    `aidSU=${aidDelivered}->${stAid.chinaProcurement.totals.aidSU}`);
  const stBurma = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stBurma.aidRoutes.aid_burma_road.active = true; stBurma.aidRoutes.aid_burma_road.blocked = false;
  for (let i = 0; i < 300; i++) transport.processChinaProcurement(stBurma, { year: 1943, month: 6 }, []);
  check('中国調達: 米供与陸上装備はビルマ・ルート経由で届く',
    (stBurma.chinaProcurement.totals.aidUS || 0) > 0, JSON.stringify(stBurma.chinaProcurement.totals));
  // CCP鹵獲: 敵装備のある拠点を占領すると鹵獲装備が接収される
  const stCap = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.processHistoricalSystems(stCap, { year: 1937, month: 7 }, []); stCap.eraYear = 1937; stCap.eraMonth = 7;
  const capBase = stCap.bases.find((b) => b.id === 'taiyuan') || stCap.bases.find((b) => b.owner === 'CN');
  capBase.owner = 'JP'; // 鹵獲は日本軍占領拠点の奪取で発生する
  capBase.groundUnits = [
    { id: 'ccp_cap_test', name: '八路軍部隊', owner: 'CCP', manpower: 3000, organization: 85, equipment: {}, marching: null },
    { id: 'jp_cap_test', name: '日本軍部隊', owner: 'JP', manpower: 100, organization: 50, equipment: { type92_hmg: 20, type91_10cm: 12 }, marching: null }
  ];
  globalThis.SolomonLogistics.captureBase(capBase, 'CCP', stCap, []);
  const capUnit = (capBase.groundUnits || []).find((u) => u.owner === 'CCP');
  check('共産党軍: 拠点占領で鹵獲装備が接収される',
    capBase.owner === 'CCP' && Object.values(capUnit?.equipment || {}).reduce((a, v) => a + v, 0) > 0
    && (stCap.chinaProcurement?.totals?.capture || 0) > 0,
    JSON.stringify(capUnit?.equipment || {}));
  // 旧式中国艦は建造不可、寧海級のみ建造可
  const shipCat = world.SHIP_BUILD_CATALOG.filter((e) => e.owner === 'CN').map((e) => e.classKey);
  check('中国海軍: 建造可は寧海級のみで旧式艦は初期配備専用',
    shipCat.length === 1 && shipCat[0] === 'ninghai_cl', shipCat.join(','));
  // --- 中国軍監査 回帰 ---
  // 砲兵配分: 中央軍に野砲・150mm×24、地方野砲は大幅削減
  const cnEq = {};
  stCN.bases.forEach((b) => (b.groundUnits || []).filter((u) => u.owner === 'CN').forEach((u) => {
    Object.entries(u.equipment || {}).forEach(([k, v]) => { cnEq[k] = (cnEq[k] || 0) + v; });
  }));
  const centralArtEq = {};
  stCN.bases.flatMap((b) => b.groundUnits || []).filter((u) => (u.id || '').startsWith('central_artillery_nanjing'))
    .forEach((u) => Object.entries(u.equipment || {}).forEach(([k, v]) => { centralArtEq[k] = (centralArtEq[k] || 0) + v; }));
  check('中国監査: 中央直轄砲兵150mm×12・野砲配備、地方野砲は削減済み',
    centralArtEq.cn_150mm_howitzer === 12 && (centralArtEq.cn_75mm_field || 0) >= 12
    && (cnEq.cn_75mm_field || 0) <= 72, JSON.stringify(cnEq));
  // 重慶陥落で全ルート停止・供与停止
  const stCQ = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  Object.values(stCQ.aidRoutes).forEach((r) => { r.active = true; r.blocked = false; });
  stCQ.bases.find((b) => b.id === 'chongqing').owner = 'JP';
  transport.processAidChiangRoutes(stCQ, { year: 1943, month: 6 }, []);
  for (let i = 0; i < 200; i++) transport.processChinaProcurement(stCQ, { year: 1943, month: 6 }, []);
  check('中国監査: 重慶陥落で援蒋ルート全停止・供与が止まる',
    Object.values(stCQ.aidRoutes).every((r) => !r.active)
    && !(stCQ.chinaProcurement.totals.aidUS > 0) && !(stCQ.chinaProcurement.totals.aidSU > 0),
    JSON.stringify(stCQ.chinaProcurement.totals));
  // 満杯でも部隊が湧かない・クレジット保持
  const stFull = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const unitCountBefore = stFull.bases.flatMap((b) => b.groundUnits || []).length;
  stFull.bases.forEach((b) => { (b.groundUnits || []).forEach((u) => { u.equipment = { cn_zb26_lmg: 999 }; });
    if ((b.airbaseLv || 0) > 0) b.airUnits = { hawk_2: (b.airbaseLv || 1) * 24 }; });
  for (let i = 0; i < 300; i++) transport.processChinaProcurement(stFull, { year: 1936, month: 6 }, []);
  check('中国監査: 納入先満杯でも800名部隊が湧かず余剰は所有者プール上限内',
    stFull.bases.flatMap((b) => b.groundUnits || []).length === unitCountBefore
    && Object.values(stFull.stockpileBySide?.CN?.weapons || {}).every((v) => v <= 240)
    && Object.values(stFull.stockpileBySide?.CN?.aircraft || {}).every((v) => v <= 240),
    `units=${unitCountBefore} credit=${stFull.chinaProcurement.credit.import} pool=${JSON.stringify(stFull.stockpileBySide?.CN)}`);
  // 総数上限: CV-35等は上限で止まる
  const stCapTotal = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stCapTotal.chinaProcurement = { credit: {}, totals: {}, deliveredByKey: { cn_cv35: 20 }, status: {} };
  const cvCands = transport.procurementCandidates(stCapTotal, 'ground', 'CN', 'import', { year: 1937, month: 6 });
  check('中国監査: 総数上限到達機種は候補から外れる', !cvCands.some((c) => c.key === 'cn_cv35'));
  // グラジエーターは輸入・香港経由のみ、P-40Bはビルマのみ、重装備はハンプ不可
  check('中国監査: グラジエーター輸入化・P-40Bビルマ限定・M3/M4ハンプ不可',
    airTypes.gladiator_cn.procurement.mode === 'import'
    && airTypes.gladiator_cn.procurement.routes.join() === 'aid_hk_canton'
    && airTypes.p40b_avg.procurement.routes.join() === 'aid_burma_road'
    && groundTypes.cn_m3_stuart.procurement.routes.join() === 'aid_burma_road'
    && groundTypes.cn_m4_sherman.procurement.heavy === true);
  // 旧セーブ正規化: 文字列・負数・aidRoutes欠落
  const stOld = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stOld.chinaProcurement = { credit: { import: 'x' }, totals: { import: '52', aidUS: -3 }, deliveredByKey: { cn_cv35: '20' }, status: null };
  delete stOld.aidRoutes;
  transport.ensureChinaProcurement(stOld); transport.ensureAidRoutes(stOld, 1938);
  const sumOld = transport.chinaProcurementSummary(stOld);
  check('中国監査: 旧セーブ正規化で累計が有限非負・表示が止まらない',
    stOld.chinaProcurement.totals.import === 0 && stOld.chinaProcurement.totals.aidUS === 0
    && stOld.chinaProcurement.deliveredByKey.cn_cv35 === 0
    && Object.keys(stOld.aidRoutes).length === world.AID_CHIANG_ROUTES.length && Boolean(sumOld.importText));
  // 延安: 1935年10月にCCP化・守備隊後退、1937年1月増強、条件外では保留
  const stY = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.processHistoricalSystems(stY, { year: 1935, month: 10 }, []);
  const yb35 = stY.bases.find((b) => b.id === 'yanan');
  const xian35 = stY.bases.find((b) => b.id === 'xian');
  check('中国監査: 1935年10月に延安CCP化・紅軍配置・守備隊は西安へ後退',
    yb35.owner === 'CCP' && (yb35.groundUnits || []).some((u) => u.id === 'ccp_red_army_core' && u.manpower >= 3000)
    && (xian35.groundUnits || []).some((u) => (u.id || '').startsWith('yanan_garrison')),
    `owner=${yb35.owner}`);
  hist.processHistoricalSystems(stY, { year: 1937, month: 1 }, []);
  check('中国監査: 1937年1月は紅軍増強（6000名）',
    (yb35.groundUnits || []).find((u) => u.id === 'ccp_red_army_core')?.manpower >= 6000);
  const stY2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stY2.bases.find((b) => b.id === 'yanan').owner = 'JP';
  hist.processHistoricalSystems(stY2, { year: 1935, month: 10 }, []);
  stY2.bases.find((b) => b.id === 'yanan').owner = 'CN';
  hist.processHistoricalSystems(stY2, { year: 1936, month: 3 }, []);
  check('中国監査: 延安イベントは条件を満たすまで保留される',
    stY2.bases.find((b) => b.id === 'yanan').owner === 'CCP');
  // 鹵獲: 重砲・高射砲・騎兵・行軍中は対象外、合計35%
  const stCap2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.processHistoricalSystems(stCap2, { year: 1937, month: 7 }, []); stCap2.eraYear = 1937; stCap2.eraMonth = 7;
  const capBase2 = stCap2.bases.find((b) => b.id === 'taiyuan');
  capBase2.owner = 'JP';
  capBase2.groundUnits = [
    { id: 'ccp_cap2', name: '八路軍部隊', owner: 'CCP', manpower: 10000, organization: 85, equipment: {}, marching: null },
    { id: 'jp_cap2', name: '日本軍部隊', owner: 'JP', manpower: 100, organization: 50, marching: null,
      equipment: { type92_hmg: 20, type96_15cm: 12, type88_75mm_aa: 10, jp_cavalry: 10, type38_75mm: 12 } },
    { id: 'jp_cap2m', name: '日本軍行軍部隊', owner: 'JP', manpower: 100, organization: 50,
      marching: { toBaseId: 'xian' }, equipment: { type92_hmg: 40 } }
  ];
  globalThis.SolomonLogistics.captureBase(capBase2, 'CCP', stCap2, []);
  const capEq2 = (capBase2.groundUnits || []).find((u) => u.owner === 'CCP')?.equipment || {};
  check('中国監査: 鹵獲は重砲・高射・騎兵・行軍中を除外し合計35%',
    (capEq2.ccp_hmg || 0) === 7 && (capEq2.ccp_mountain_gun || 0) === 4
    && Object.values(capEq2).reduce((a, v) => a + v, 0) === 11, JSON.stringify(capEq2));
  // 艦艇諸元: buoyancy排水量順・湖鵬速力
  const shipClasses = globalThis.SolomonShips.SHIP_CLASSES;
  check('中国監査: 艦艇buoyancyが排水量順・湖鵬は高速',
    shipClasses.haichi_cl.buoyancy > shipClasses.haiyung_cl.buoyancy
    && shipClasses.haiyung_cl.buoyancy > shipClasses.yingswei_cl.buoyancy
    && shipClasses.yatsen_cl.buoyancy > shipClasses.yongjian_pb.buoyancy
    && shipClasses.hupeng_tb.maxKt >= 20 && shipClasses.hupeng_tb.buoyancy <= 8);
  // ホーク組立: until後はカタログから外れ、タイ国内生産に入らない
  const st39 = world.createStrategicScenarioState('long_1935_01_01', 'JP'); st39.eraYear = 1939; st39.eraMonth = 6;
  check('中国監査: ホーク組立は1938年で終了する',
    !world.getAvailableAircraftCatalog(st39, 'CN').some((c) => c.airKey === 'hawk_3'));
} catch (e) { check('中国軍回帰', false, e.stack); }


// 航空機数保存則: 攻撃/護衛二重割当・稼働率水増し・参照シードで機体が増殖しないこと
try {
  const airApi = globalThis.SolomonAircraft;
  const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const sumMap = (m) => Object.values(m || {}).reduce((a, v) => a + Math.max(0, v || 0), 0);
  const mkBase = (units) => {
    const b = stA.bases.find((x) => x.id === 'nanjing') || stA.bases[0];
    const c = JSON.parse(JSON.stringify(b));
    c.owner = 'CN'; c.airType = 'airfield'; c.airbaseLv = 3; c.runwayDamage = 0; c.runwayLength = 1500;
    c.food = 100; c.ammo = 500; c.avgas = 500; c.fuel = 500; c.airUnits = units;
    c.ordnanceState = { mode: 'bomb', rearmTurnsLeft: 0, capRatio: 0.5 };
    return c;
  };
  // 戦闘爆撃機（攻撃・護衛両該当）6機のみ: 発進+在庫が6を超えない
  const b6 = mkBase({ hawk_3: 6 });
  const r6 = airApi.launchAirMission('base', b6, 'strike', b6.lat + 0.5, b6.lon + 0.5, null, 'day', null, {}, stA.factions, '目標', null);
  check('機数保存: ホークIII6機の攻撃発進で増殖しない',
    r6.ok && sumMap(b6.airUnits) + sumMap(r6.flight.squadrons) === 6,
    `base=${sumMap(b6.airUnits)} flight=${r6.ok ? sumMap(r6.flight.squadrons) : r6.reason}`);
  // 稼働率>1でも ready は在庫を超えない
  const b20 = mkBase({ hawk_3: 20 });
  const ready20 = airApi.getReadyAirMap('base', b20, false);
  check('機数保存: 稼働率補正後もreadyが在庫を超えない', (ready20.hawk_3 || 0) <= 20, JSON.stringify(ready20));
  const r20 = airApi.launchAirMission('base', b20, 'strike', b20.lat + 0.5, b20.lon + 0.5, null, 'day', null, {}, stA.factions, '目標', null);
  check('機数保存: ホークIII20機の攻撃発進で増殖しない',
    r20.ok && sumMap(b20.airUnits) + sumMap(r20.flight.squadrons) === 20,
    `base=${sumMap(b20.airUnits)} flight=${r20.ok ? sumMap(r20.flight.squadrons) : r20.reason}`);
  // 戦闘機隊のみ・索敵でも保存
  const bf = mkBase({ hawk_3: 9 });
  const rf = airApi.launchAirMission('base', bf, 'strike', bf.lat + 0.5, bf.lon + 0.5, null, 'day', null, { waveType: 'fighter_only' }, stA.factions, '目標', null);
  check('機数保存: 戦闘機隊発進で増殖しない', rf.ok && sumMap(bf.airUnits) + sumMap(rf.flight.squadrons) === 9,
    `base=${sumMap(bf.airUnits)} flight=${rf.ok ? sumMap(rf.flight.squadrons) : rf.reason}`);
  const br = mkBase({ hawk_3: 9 });
  const rr = airApi.launchReconSector('base', br, { bearingDeg: 90, rangeNm: 200, spreadDeg: 60, lineCount: 8 }, 'day', stA.factions);
  const reconFlight = rr.ok ? rr.flights.reduce((a, f) => a + sumMap(f.squadrons), 0) : -1;
  check('機数保存: 索敵発進で増殖しない', rr.ok && sumMap(br.airUnits) + reconFlight === 9,
    `base=${sumMap(br.airUnits)} flight=${reconFlight}`);
  // airUnits 欠落拠点を参照しても初期配備が湧かない
  const bMiss = mkBase(null); delete bMiss.airUnits; bMiss.id = 'tulagi';
  const readyMiss = airApi.getReadyAirMap('base', bMiss, false);
  check('機数保存: airUnits欠落拠点の参照で初期配備が湧かない', sumMap(readyMiss) === 0 && sumMap(bMiss.airUnits) === 0,
    JSON.stringify(bMiss.airUnits));
  // 飛行中機は総数照合に数える（出撃中の搭乗員誤計上・補充枠空き防止）
  const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const beforeC = globalThis.SolomonHistorical.countAircraft(stC, 'JP');
  stC.airFlights = [{ id: 't1', owner: 'JP', squadrons: { zero_21: 7 } }];
  check('機数保存: countAircraftが飛行中機を含む', globalThis.SolomonHistorical.countAircraft(stC, 'JP') === beforeC + 7,
    `${beforeC} -> ${globalThis.SolomonHistorical.countAircraft(stC, 'JP')}`);
} catch (e) { check('機数保存則回帰', false, e.stack); }

// 河川・湖描写と陸海整合回帰（2026-12-15）
try {
  const iw = globalThis.SolomonStrategicMap.INLAND_WATERWAYS;
  check('内陸水系: 河川149・湖36件で座標が全て有限（地図東・北拡張2026-12-25＋リオグランデ川2027-01-01）',
    iw.filter((w) => w.type === 'river').length === 149 && iw.filter((w) => w.type === 'lake').length === 36
    && iw.every((w) => w.coords.length >= 2 && w.coords.every(([la, lo]) => Number.isFinite(la) && Number.isFinite(lo))),
    `river=${iw.filter((w) => w.type === 'river').length} lake=${iw.filter((w) => w.type === 'lake').length}`);
  // 鉄道・公路が海を横切らない（連絡船・渡船・水運は例外、最大海上区間0.35度以下）
  const world2 = globalThis.SolomonStrategicWorld;
  const rows2 = new Map(world2.STRATEGIC_BASE_ROWS.map((r) => [r[0], r]));
  const sr = globalThis.SolomonSeaRoute;
  const maxSeaRun = (pts) => {
    let run = 0, mx = 0;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      const steps = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05));
      for (let k = 1; k < steps; k++) {
        const t = k / steps;
        if (!sr.isLand(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) { run += Math.hypot(b[0] - a[0], b[1] - a[1]) / steps; mx = Math.max(mx, run); }
        else run = 0;
      }
    }
    return mx;
  };
  const railViol = world2.STRATEGIC_RAILWAYS.filter((rw) => rw.chokepoint !== 'ferry' && !/連絡船|渡船|水運/.test(rw.name))
    .filter((rw) => {
      const f = rows2.get(rw.from), t = rows2.get(rw.to);
      return f && t && maxSeaRun([[f[4], f[5]], ...(rw.via || []), [t[4], t[5]]]) > 0.35;
    });
  check('陸海整合: 鉄道・公路が海を横切らない（例外除く全路線）', railViol.length === 0,
    railViol.map((r) => r.name).join(','));
  // 地形残り2026-12-24: 非渡船の海上連続区間は端点0.2度除外で6nm（0.1度）以下
  // （沿岸鉄道が湾を切る13辺の via 是正。渡船・連絡船・水運は対象外）
  const maxSeaRunExcl = (pts) => {
    const lens = pts.slice(1).map((b, i) => Math.hypot(b[0] - pts[i][0], b[1] - pts[i][1]));
    const total = lens.reduce((a, b) => a + b, 0);
    let run = 0, mx = 0, travelled = 0;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], seg = lens[i - 1];
      const steps = Math.max(2, Math.ceil(seg / 0.01));
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, d = travelled + seg * t;
        if (d < 0.2 || total - d < 0.2) { run = 0; continue; }
        if (!sr.isLand(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) { run += seg / steps; mx = Math.max(mx, run); }
        else run = 0;
      }
      travelled += seg;
    }
    return mx;
  };
  const railSeaViol = world2.STRATEGIC_RAILWAYS
    .filter((rw) => rw.chokepoint !== 'ferry' && !/連絡船|渡船|水運/.test(rw.name))
    .filter((rw) => {
      const f = rows2.get(rw.from), t = rows2.get(rw.to);
      return f && t && maxSeaRunExcl([[f[4], f[5]], ...(rw.via || []), [t[4], t[5]]]) > 0.1;
    });
  check('陸海整合: 非渡船陸路の海上連続区間が6nm以下（端点0.2度除外）', railSeaViol.length === 0,
    railSeaViol.map((r) => r.name).join(','));
  // 海路が陸地を横切らない（代表港ペア、端点0.4度以内除外、陸上区間0.3度以下）
  const maxLandRun = (pts, exclA = 0.4, exclB = 0.4) => {
    let run = 0, mx = 0, travelled = 0;
    const dLonW = (x, y) => { let d = y - x; if (d > 180) d -= 360; if (d < -180) d += 360; return d; };
    const total = pts.reduce((s, p, i) => i ? s + Math.hypot(p[0] - pts[i - 1][0], dLonW(pts[i - 1][1], p[1])) : s, 0);
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      const seg = Math.hypot(b[0] - a[0], dLonW(a[1], b[1]));
      const steps = Math.max(2, Math.ceil(seg / 0.05));
      for (let k = 1; k < steps; k++) {
        const t = k / steps, d = travelled + seg * t;
        if (d > exclA && d < total - exclB && sr.isLand(a[0] + (b[0] - a[0]) * t, a[1] + dLonW(a[1], b[1]) * t)) { run += seg / steps; mx = Math.max(mx, run); }
        else run = 0;
      }
      travelled += seg;
    }
    return mx;
  };
  const seaPairs = [['tokyo', 'singapore'], ['kure', 'manila'], ['sasebo', 'shanghai'], ['hong_kong', 'saigon'],
    ['singapore', 'jakarta'], ['fremantle', 'sydney'], ['tokyo', 'pearl_harbor'], ['calcutta', 'singapore'],
    ['bangkok', 'hong_kong'], ['vladivostok', 'tokyo'], ['sydney', 'auckland'], ['manila', 'guam'],
    ['singapore', 'kota_bharu'], ['rangoon', 'akyab'], ['manila', 'lingayen'], ['kuching', 'pontianak'],
    ['ambon', 'morotai'], ['sorong', 'biak'], ['noumea', 'efate'], ['apia', 'pago_pago'], ['tarawa', 'nauru'], ['yap', 'woleai'],
    ['merauke', 'port_moresby'], ['finschhafen', 'cape_gloucester'], ['abemama', 'funafuti'], ['kuantan', 'singapore'],
    ['tavoy', 'penang'], ['aparri', 'takao_tw'], ['sarmi_wakde', 'biak'], ['vella_lavella', 'buin'], ['peleliu', 'davao']];
  const seaViol = seaPairs.filter(([x, y]) => {
    const a = rows2.get(x), b = rows2.get(y);
    if (!a || !b) return true;
    const pts = [[a[4], a[5]], ...sr.buildSeaWaypoints([a[4], a[5]], [b[4], b[5]])];
    // 沖合アプローチ港（オークランド等）は港出口区間を河川港と同様に除外する
    const approachIds = new Set(['auckland', 'hangzhou', 'rangoon', 'tianjin', 'alor_setar', 'osaka', 'cebu']);
    return maxLandRun(pts, approachIds.has(x) ? 1.3 : 0.4, approachIds.has(y) ? 1.3 : 0.4) > 0.3;
  });
  check('陸海整合: 代表海路が陸地を横切らない', seaViol.length === 0, seaViol.map((p) => p.join('-')).join(','));
  // 監査回帰（2026-12-15夜）: 合流ギャップ・新線候補・北平アプローチ・直線描画残存
  const distPtSeg = (pt, a, b) => { const dx = b[1] - a[1], dy = b[0] - a[0]; const L = dx * dx + dy * dy || 1e-9;
    let t = ((pt[1] - a[1]) * dx + (pt[0] - a[0]) * dy) / L; t = Math.max(0, Math.min(1, t));
    return Math.hypot(pt[0] - (a[0] + dy * t), pt[1] - (a[1] + dx * t)); };
  const endGap = (name) => { const w = iw.find((x) => x.name === name); const end = w.coords[w.coords.length - 1]; let best = 99;
    iw.forEach((o) => { if (o === w) return; for (let i = 1; i < o.coords.length; i++) best = Math.min(best, distPtSeg(end, o.coords[i - 1], o.coords[i])); });
    return best; };
  check('水系監査: 主要支流の合流ギャップが閉じている（松花江・柳江・嫩江・牡丹江等）',
    ['松花江', '柳江', '嫩江', '牡丹江', 'マランビジー川（豪州）', 'ブラマプトラ川', 'チェナブ川・パンジナド川', '鬱江（南寧経由支流）']
      .every((n) => endGap(n) <= 0.05),
    ['松花江', '柳江', '嫩江'].map((n) => n + endGap(n).toFixed(2)).join(','));
  check('水系監査: 湖ポリゴンに自己交差がなく平滑化・bboxが事前計算されている',
    iw.every((w) => w.smooth && w.bbox && w.bbox.minLat <= w.bbox.maxLat));
  const candViol = (globalThis.SolomonHistorical?.NEW_LINE_CANDIDATES || []).filter((c) => !c.legacyOnly && !c.seaCrossing)
    .filter((c) => { const f = rows2.get(c.from), t = rows2.get(c.to);
      return f && t && maxSeaRun([[f[4], f[5]], ...(c.via || []), [t[4], t[5]]]) > 0.35; });
  check('陸海整合: 新線候補（京奉線等）も海を横切らない', candViol.length === 0,
    candViol.map((c) => c.from + '|' + c.to).join(','));
  const bp = rows2.get('tianjin'), ic = rows2.get('incheon');
  const bpPts = sr.buildSeaWaypoints([bp[4], bp[5]], [ic[4], ic[5]]);
  check('海路監査: 天津は塘沽沖アプローチを経由し陸上斜行しない',
    bpPts.length >= 2 && Math.abs(bpPts[0][0] - 38.95) < 0.01 && Math.abs(bpPts[0][1] - 117.75) < 0.01
    && maxLandRun([[38.95, 117.75], ...bpPts.slice(1)]) <= 0.3,
    JSON.stringify(bpPts));
  check('海路監査: 陸上タップ用nearestSeaPointが海面を返す',
    (() => { const q = sr.nearestSeaPoint(35.0, 138.0, 3); return q && !sr.isLand(q[0], q[1]); })());
  const mapSrc2 = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
  check('表示監査: シーレーン・貿易・船団・陸路輸送・援蒋が折れ線描画（直線残存なし）',
    mapSrc2.includes('drawSeaLink(b, dst') && mapSrc2.includes('seaLinkPts(src, homePort, true)')
    && mapSrc2.includes('drawLandRoute(nodes')
    && !/drawGeoLink\(b, dst|drawGeoLink\(src, homePort|drawGeoLink\(baseMap\.get\(ac\./.test(mapSrc2));
  check('表示監査: 水運・渡船は水色系破線で区別される',
    mapSrc2.includes("/連絡船|渡船|水運/.test(rw.name"));
} catch (e) { check('河川・湖/陸海整合回帰', false, e.stack); }


// 河川縮小時省略＋陸軍部隊新規編成・解散回帰（2026-12-15）
try {
  const iw2 = globalThis.SolomonStrategicMap.INLAND_WATERWAYS;
  const eff = globalThis.SolomonStrategicMap.effectiveWaterwayMinScale;
  const visRivers = (sc) => iw2.filter((w) => w.type === 'river' && sc >= eff(w) * 0.8).length;
  check('河川省略: 広域(s=1)では河川を描かない', visRivers(1) === 0, `n=${visRivers(1)}`);
  check('河川省略: s=2.8では大河・主要河川のみ', visRivers(2.8) > 0 && visRivers(2.8) < 40, `n=${visRivers(2.8)}`);
  check('河川省略: 詳細(s=9)では全河川を表示', visRivers(9) === iw2.filter((w) => w.type === 'river').length);
  check('河川省略: 大河は小河川より早く表示される',
    eff(iw2.find((w) => w.name === '長江')) < eff(iw2.find((w) => w.name === '利根川')));
  const histF = globalThis.SolomonHistorical;
  check('通常編成: 6兵科13テンプレートがそろう',
    Object.keys(histF.REGULAR_TEMPLATES).length === 13
    && ['infantry_division', 'artillery_regiment', 'armor_battalion', 'cavalry_regiment', 'antiAir_battalion', 'logistics_regiment'].every((k) => histF.REGULAR_TEMPLATES[k]));
  const stF = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histF.ensureHistoricalSystems(stF);
  const mobF0 = stF.historical.mobilization.JP.manpower;
  const poolF0 = { ...stF.stockpile.weapons };
  const formF = histF.startUnitFormation(stF, 'tokyo', 'infantry_regiment');
  check('通常編成: 人的資源と備蓄プール装備を消費して開始できる',
    formF.ok && stF.historical.mobilization.JP.manpower === mobF0 - 3000
    && (stF.stockpile.weapons.type92_hmg || 0) < (poolF0.type92_hmg || 0)
    && formF.job.equipmentFill > 0 && formF.job.equipmentFill < 1,
    JSON.stringify(formF.job?.equipment));
  const logsF = []; histF.completeUnitFormation(stF, formF.job, logsF, 'JP');
  const newUnit = stF.bases.find((b) => b.id === 'tokyo').groundUnits.at(-1);
  check('通常編成: 完了で歩兵部隊が配備される',
    newUnit.category === 'infantry' && newUnit.manpower === 3000 && newUnit.formedViaFormation === true, newUnit.name);
  const mobF1 = stF.historical.mobilization.JP.manpower;
  const disF = histF.disbandGroundUnit(stF, 'tokyo', newUnit.id);
  check('解散: 組織率75%では人的資源約61%が返還される',
    disF.ok && disF.manpowerBack === 1830 && stF.historical.mobilization.JP.manpower === mobF1 + 1830
    && (stF.stockpile.weapons.type92_hmg || 0) > 0
    && !stF.bases.find((b) => b.id === 'tokyo').groundUnits.some((u) => u.id === newUnit.id));
  const marchUnit = stF.bases.find((b) => b.id === 'tokyo').groundUnits[0];
  marchUnit.marching = { toBaseId: 'osaka' };
  check('解散: 行軍中は解散できない', !histF.disbandGroundUnit(stF, 'tokyo', marchUnit.id).ok);
  marchUnit.marching = null;
  const formG = histF.startUnitFormation(stF, 'osaka', 'armor_battalion');
  stF.bases.find((b) => b.id === 'osaka').owner = 'US';
  const poolG0 = stF.stockpile.weapons.type89_iro || 0;
  const logsG = []; histF.completeUnitFormation(stF, formG.job, logsG, 'JP');
  check('通常編成: 拠点喪失で中断し装備が返還される',
    formG.ok && logsG.some((l) => l.includes('編成中断')) && (stF.stockpile.weapons.type89_iro || 0) > poolG0);
  const uiSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  check('通常編成UI: 編成・解散ボタンと確認ダイアログがある',
    uiSrc.includes('REGULAR_TEMPLATES') && uiSrc.includes('data-disband-unit') && uiSrc.includes('disbandGroundUnit'));
} catch (e) { check('河川省略/通常編成・解散回帰', false, e.stack); }



// 編成取消・合併・師団支援付属・AI兵科別編成・解散返還率回帰（2026-12-15）
try {
  const histM = globalThis.SolomonHistorical;
  const stM = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histM.ensureHistoricalSystems(stM);
  const tokyoM = stM.bases.find((b) => b.id === 'tokyo');
  // 取消: 進捗0では人的資源90%返還、二重取消は拒否
  const mobM0 = stM.historical.mobilization.JP.manpower;
  const formM = histM.startUnitFormation(stM, 'tokyo', 'infantry_battalion');
  const cancelM = histM.cancelUnitFormation(stM, formM.job.id);
  check('編成取消: 開始直後は人的資源90%が返還されジョブが消える',
    formM.ok && cancelM.ok && cancelM.manpowerBack === 900
    && stM.historical.mobilization.JP.manpower === mobM0 - 100
    && !stM.facilityQueue.some((q) => q.id === formM.job.id), cancelM.summary);
  check('編成取消: 二重取消は拒否される', !histM.cancelUnitFormation(stM, formM.job.id).ok);
  // 取消: 進捗が進むほど返還率が下がる
  const formM2 = histM.startUnitFormation(stM, 'tokyo', 'infantry_battalion');
  formM2.job.daysLeft = Math.round(formM2.job.totalDays * 0.1);
  const cancelM2 = histM.cancelUnitFormation(stM, formM2.job.id);
  check('編成取消: 完了直前は返還率が約54%まで下がる',
    cancelM2.ok && cancelM2.manpowerBack >= 500 && cancelM2.manpowerBack < 600, `${cancelM2.manpowerBack}`);
  // 合併: 同兵科を最大部隊へ、加重平均と上限
  tokyoM.groundUnits = [
    { id: 'm1', owner: 'JP', name: '甲歩兵隊', category: 'infantry', manpower: 3000, orgPct: 90, experience: 60, equipment: { type38_rifle: 30 }, equipmentFill: 1, establishment: 3000 },
    { id: 'm2', owner: 'JP', name: '乙歩兵隊', category: 'infantry', manpower: 1000, orgPct: 50, experience: 40, equipment: { type38_rifle: 10 }, equipmentFill: 0.5, establishment: 1000 },
    { id: 'm3', owner: 'JP', name: '丙砲兵隊', category: 'artillery', manpower: 600, orgPct: 80, experience: 50, equipment: {}, establishment: 600 },
  ];
  const mergeM = histM.mergeGroundUnits(stM, 'tokyo', 'm2');
  const mergedM = tokyoM.groundUnits.find((u) => u.id === 'm1');
  check('合併: 同兵科が合計され組織率・経験が加重平均になる',
    mergeM.ok && mergedM.manpower === 4000 && mergedM.orgPct === 80 && mergedM.experience === 55
    && mergedM.equipment.type38_rifle === 40 && !tokyoM.groundUnits.some((u) => u.id === 'm2')
    && tokyoM.groundUnits.some((u) => u.id === 'm3'), mergeM.summary);
  check('合併: 合併相手がいなければ拒否される', !histM.mergeGroundUnits(stM, 'tokyo', 'm3').ok);
  // 合併上限: 超過分は供出側に残る
  tokyoM.groundUnits = [
    { id: 'm4', owner: 'JP', name: '大歩兵隊', category: 'infantry', manpower: 11000, orgPct: 80, experience: 50, equipment: {}, establishment: 11000 },
    { id: 'm5', owner: 'JP', name: '小歩兵隊', category: 'infantry', manpower: 3000, orgPct: 80, experience: 50, equipment: {}, establishment: 3000 },
  ];
  const mergeCap = histM.mergeGroundUnits(stM, 'tokyo', 'm5');
  check('合併: 上限12000名を超えず超過分が残る',
    mergeCap.ok && tokyoM.groundUnits.find((u) => u.id === 'm4').manpower === 12000
    && tokyoM.groundUnits.find((u) => u.id === 'm5').manpower === 2000);
  // 師団支援付属
  const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histM.ensureHistoricalSystems(stS);
  const mobS0 = stS.historical.mobilization.JP.manpower;
  const formS = histM.startUnitFormation(stS, 'tokyo', 'infantry_division', { withSupport: true });
  check('師団支援付属: 人的資源8000名を消費し訓練が延びる',
    formS.ok && formS.job.withSupport && formS.job.supportManpower === 1000
    && stS.historical.mobilization.JP.manpower === mobS0 - 8000
    && formS.job.totalDays > 120, formS.job?.label);
  histM.completeUnitFormation(stS, formS.job, [], 'JP');
  const tokyoS = stS.bases.find((b) => b.id === 'tokyo');
  check('師団支援付属: 完成時に工兵・偵察・通信・衛生が配備される',
    ['engineer', 'recon', 'signals', 'medical'].every((c) =>
      tokyoS.groundUnits.some((u) => u.category === c && u.templateKey === 'division_support')));
  // 解散返還率: 低組織率は大幅に低い
  const hiRates = histM.disbandRefundRates({ orgPct: 100, experience: 60 });
  const loRates = histM.disbandRefundRates({ orgPct: 10, experience: 40 });
  check('解散返還率: 低組織率部隊の返還率は高組織率より大幅に低い',
    loRates.manpowerRate < hiRates.manpowerRate - 0.25
    && loRates.equipmentRate < hiRates.equipmentRate - 0.25
    && hiRates.manpowerRate <= 0.75 && loRates.manpowerRate >= 0.30,
    `hi=${hiRates.manpowerRate.toFixed(2)} lo=${loRates.manpowerRate.toFixed(2)}`);
  // AI兵科別編成: 砲兵不足の陣営は砲兵を選ぶ（30ターン目・交戦状態を直接構築）
  const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histM.ensureHistoricalSystems(stA);
  stA.currentTurn = 30;
  // USを交戦状態にし、歩兵だけ厚くして砲兵不足を作る
  if (histM.pair) { const pr = histM.pair(stA, 'US', 'JP'); if (pr) { pr.war = true; pr.relation = -100; } }
  stA.bases.filter((b) => b.owner === 'US').forEach((b) => { b.groundUnits = (b.groundUnits || []).filter((u) => u.category === 'infantry'); });
  const jobsBefore = (stA.facilityQueue || []).filter((q) => q.kind === 'unitFormation' && q.owner === 'US').length;
  // processHistoricalSystems経由でAI編成を回す
  histM.processHistoricalSystems(stA, { year: 1935, month: 4 }, []);
  const usJobs = (stA.facilityQueue || []).filter((q) => q.kind === 'unitFormation' && q.owner === 'US');
  check('AI兵科別編成: 不足兵科（歩兵以外も含む）を編成する',
    usJobs.length > jobsBefore, usJobs.map((q) => q.category).join(','));
  const uiSrcM = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  check('UI: 編成取消・合併・支援付属ボタンがある',
    uiSrcM.includes('data-cancel-formation') && uiSrcM.includes('data-merge-unit')
    && uiSrcM.includes('infantry_division_support') && uiSrcM.includes('disbandRefundRates'));
} catch (e) { check('編成取消/合併/支援付属/AI兵科/解散返還率回帰', false, e.stack); }


// 編成・解散監査修正の回帰（2026-12-16）
try {
  const histR = globalThis.SolomonHistorical;
  // 師団支援付属: 熟練工二重計上なし・付属装備配分
  const stR = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histR.ensureHistoricalSystems(stR);
  stR.stockpile.weapons = { type92_hmg: 500, type38_75mm: 200, type94_truck: 200, bulldozer: 10, jp_cavalry: 10 };
  const tokyoR = stR.bases.find((b) => b.id === 'tokyo');
  const beforeR = tokyoR.groundUnits.length;
  const formR = histR.startUnitFormation(stR, 'tokyo', 'infantry_division', { withSupport: true });
  histR.completeUnitFormation(stR, formR.job, [], 'JP');
  const addedR = tokyoR.groundUnits.slice(beforeR);
  check('監査修正: 師団付属の熟練工計上は消費873と一致（1186でない）',
    addedR.reduce((a, u) => a + (u.skilledInvested || 0), 0) === 873
    && addedR.find((u) => u.category === 'infantry').skilledInvested === 560);
  check('監査修正: 付属装備は各付属部隊へ配分される',
    addedR.find((u) => u.category === 'engineer').equipment.bulldozer === 1
    && addedR.find((u) => u.category === 'recon').equipment.jp_cavalry === 2
    && !addedR.find((u) => u.category === 'infantry').equipment.bulldozer);
  // 拠点喪失後の取消拒否
  const formR2 = histR.startUnitFormation(stR, 'osaka', 'infantry_battalion');
  stR.bases.find((b) => b.id === 'osaka').owner = 'US';
  check('監査修正: 拠点喪失後の編成取消は拒否される',
    formR2.ok && !histR.cancelUnitFormation(stR, formR2.job.id).ok);
  // 合併: 無関係0名部隊を消さない・定員保存
  const stR2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histR.ensureHistoricalSystems(stR2);
  const tokyoR2 = stR2.bases.find((b) => b.id === 'tokyo');
  tokyoR2.groundUnits = [
    { id: 'ra', owner: 'JP', name: '甲', category: 'infantry', manpower: 11000, orgPct: 80, experience: 50, equipment: {}, establishment: 12000, skilledInvested: 100 },
    { id: 'rb', owner: 'JP', name: '乙', category: 'infantry', manpower: 3000, orgPct: 80, experience: 50, equipment: {}, establishment: 3000, skilledInvested: 90 },
    { id: 'rc', owner: 'JP', name: '丙砲', category: 'artillery', manpower: 0, orgPct: 80, experience: 50, equipment: { type38_75mm: 5 }, establishment: 600 },
  ];
  histR.mergeGroundUnits(stR2, 'tokyo', 'rb');
  check('監査修正: 合併で無関係な0名部隊が消えず定員・熟練工合計が保存される',
    tokyoR2.groundUnits.some((u) => u.id === 'rc')
    && tokyoR2.groundUnits.filter((u) => ['ra', 'rb'].includes(u.id)).reduce((a, u) => a + u.establishment, 0) === 15000
    && tokyoR2.groundUnits.filter((u) => ['ra', 'rb'].includes(u.id)).reduce((a, u) => a + u.skilledInvested, 0) === 190);
  // 敵同拠点（groundBattle非active）では解散・合併不可、can判定と一致
  const pairR = histR.pair(stR2, 'JP', 'US'); if (pairR) pairR.war = true;
  tokyoR2.groundBattle = null;
  tokyoR2.groundUnits.push({ id: 're', owner: 'US', name: '敵', category: 'infantry', manpower: 2000, orgPct: 80, experience: 50, equipment: {}, establishment: 2000 });
  check('監査修正: 敵同拠点では解散・合併不可（can判定共通）',
    !histR.canDisbandGroundUnit(stR2, 'tokyo', 'ra').ok
    && !histR.canMergeGroundUnits(stR2, 'tokyo', 'ra').ok
    && !histR.disbandGroundUnit(stR2, 'tokyo', 'ra').ok);
  // 返還実額・上限超過プール切り下げなし
  const mobR = stR2.historical.mobilization.JP;
  const capR = histR.mobilizationCap('JP', 'manpower', mobR.level);
  mobR.manpower = capR + 5000;
  const addedRefund = histR.refundManpower(stR2, 'JP', { manpower: 1000 });
  check('監査修正: 返還で上限超過プールが切り下げられず実加算額が返る',
    mobR.manpower === capR + 5000 && addedRefund.manpower === 0);
  // AI装備: 候補なし陣営の抽象充足・CN歩兵に騎兵なし・UK偵察にjp_cavalryなし
  const stR3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  histR.ensureHistoricalSystems(stR3);
  const ukBaseR = stR3.bases.find((b) => b.owner === 'UK' && (b.tier || 3) <= 2);
  const ukForm = histR.startUnitFormation(stR3, ukBaseR.id, 'infantry_regiment');
  const ukRecon = histR.startUnitFormation(stR3, ukBaseR.id, 'recon');
  const cnBaseR = stR3.bases.find((b) => b.owner === 'CN' && (b.tier || 3) <= 2);
  const cnForm = histR.startUnitFormation(stR3, cnBaseR.id, 'infantry_regiment');
  check('監査修正: AI編成装備はプール引き当て＋充足率下限0.7で崩れない',
    ukForm.ok && ukForm.job.equipmentFill >= 0.7);
  check('監査修正: AI支援装備が全陣営jp_cavalryにならない',
    ukRecon.ok && !ukRecon.job.equipment.jp_cavalry);
  check('監査修正: CN歩兵連隊に騎兵装備が混ざらない',
    cnForm.ok && !cnForm.job.equipment.cn_cavalry);
  // category欠落ジョブは半分返還＋ログ
  const logsR = [];
  histR.completeUnitFormation(stR3,
    { id: 'badR', kind: 'unitFormation', category: 'unknown_cat', baseId: 'tokyo', owner: 'JP', label: '不明編成', manpower: 1000, supportManpower: 0, skilledNeed: 100, equipment: {} },
    logsR, 'JP');
  check('監査修正: category欠落ジョブは無言消滅せず中断ログが出る',
    logsR.some((l) => l.includes('編成中断')));
  // 解散返還率の実範囲
  const loR = histR.disbandRefundRates({ orgPct: 0, experience: 0 });
  const hiR = histR.disbandRefundRates({ orgPct: 100, experience: 100 });
  check('監査修正: 解散返還率実範囲（人的32.5〜72.5%・装備42.5〜87.5%）',
    Math.abs(loR.manpowerRate - 0.325) < 1e-9 && Math.abs(hiR.manpowerRate - 0.725) < 1e-9
    && Math.abs(loR.equipmentRate - 0.425) < 1e-9 && Math.abs(hiR.equipmentRate - 0.875) < 1e-9);
} catch (e) { check('編成・解散監査修正回帰', false, e.stack); }




// 拠点拡充第2段階（太平洋島嶼10・東南アジア10、277→297）回帰 2026-12-18
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW_PAC2 = { sarmi_wakde: 'NL', aitape: 'AU', finschhafen: 'AU', kiriwina: 'AU', merauke: 'NL', green_island: 'AU', emirau: 'AU', vella_lavella: 'UK', abemama: 'UK', peleliu: 'JP' };
  const NEW_SEA2 = { yenangyaung: 'UK', pekanbaru: 'NL', kalewa: 'UK', kuantan: 'UK', pattani: 'TH', tavoy: 'UK', aparri: 'US', tacloban: 'US', semarang: 'NL', bali: 'NL' };
  const NEW20B = [...Object.keys(NEW_PAC2), ...Object.keys(NEW_SEA2)];
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + u.manpower, 0);
  check('拠点拡充2: 太平洋10・東南アジア10が実在し1935年所有者が正しい（375拠点）',
    Object.entries({ ...NEW_PAC2, ...NEW_SEA2 }).every(([id, o]) => byId.get(id)?.owner === o)
    && st.bases.length === EXPECTED_BASE_COUNT, `bases=${st.bases.length}`);
  check('拠点拡充2: 全新拠点tier3・地形明示・接続先実在・海路双方向（工業はイェナンジャウン油田のみ）',
    NEW20B.every((id) => { const b = byId.get(id);
      return b.tier === 3 && b.battleTerrain
        && (id === 'yenangyaung' ? b.industry.oilField === 1 : id === 'kuantan' ? b.industry.ironMine === 1 : id === 'semarang' ? b.industry.civilianFactory === 1 : Object.values(b.industry).every((v) => !v))
        && ((b.landRoutes || []).length > 0 || (b.routes || []).length > 0)
        && (b.landRoutes || []).every((r) => byId.has(r.to))
        && (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0); }));
  check('拠点拡充2: 1935年飛行場（未設営Lv0、スマラン・バリはLv1、アパリは監査でLv0）',
    NEW20B.filter((id) => !['semarang', 'bali'].includes(id)).every((id) => byId.get(id).airbaseLv === 0)
    && ['semarang', 'bali'].every((id) => byId.get(id).airbaseLv === 1));
  check('拠点拡充2: 河川港（イェナンジャウン・カレワ・ペカンバルは強襲上陸不可、河川辺で接続）',
    ['yenangyaung', 'kalewa', 'pekanbaru'].every((id) => byId.get(id).riverPort === true && byId.get(id).canLand === false)
    && byId.get('yenangyaung').routes.every((r) => r.kind === 'river')
    && byId.get('kalewa').routes.some((r) => r.to === 'mandalay' && r.kind === 'river')
    && byId.get('pekanbaru').routes.some((r) => r.to === 'singapore' && r.kind === 'river')
    && !byId.get('pekanbaru').routes.some((r) => r.to === 'medan')
    && byId.get('pekanbaru').landRoutes.some((r) => r.to === 'medan' && r.capacity <= 20) && byId.get('pekanbaru').landRoutes.some((r) => r.to === 'batavia' && r.capacity <= 20));
  check('拠点拡充2: 守備は無守備・警備隊規模を明示（自動生成の過大守備なし）',
    ['sarmi_wakde', 'kiriwina', 'green_island', 'emirau', 'vella_lavella', 'abemama', 'peleliu'].every((id) => mp(id) === 0)
    && mp('aitape') === 50 && mp('finschhafen') === 50 && mp('merauke') === 100
    && mp('yenangyaung') === 100 && mp('pekanbaru') === 100 && mp('kalewa') === 50
    && mp('kuantan') === 100 && mp('pattani') === 200 && mp('tavoy') === 200
    && mp('aparri') === 100 && mp('tacloban') === 100 && mp('semarang') === 600 && mp('bali') === 200);
  check('拠点拡充2: 因果是正（油田はイェナンジャウン、精油はラングーン、ミナス潜在鉱床はペカンバル）',
    byId.get('yenangyaung').industry.oilField === 1 && byId.get('rangoon').industry.oilField === 0
    && byId.get('rangoon').industry.refinery === 1
    && world.POTENTIAL_MAJOR_DEPOSITS.pekanbaru?.id === 'sumatra_minas_oil'
    && world.POTENTIAL_MAJOR_DEPOSITS.pekanbaru.minYear === 1944 && world.POTENTIAL_MAJOR_DEPOSITS.pekanbaru.unlockLv === 3
    && !world.POTENTIAL_MAJOR_DEPOSITS.batavia);
  check('拠点拡充2: 陸路接続と旧直通の廃止（カレワ接続・ジャワ/スマトラ分割・水運分割）',
    byId.get('imphal').landRoutes.some((r) => r.to === 'kalewa' && r.kind === 'road' && r.capacity <= 70 && r.chokepoint === 'pass')
    && byId.get('kalewa').landRoutes.some((r) => r.to === 'mandalay' && r.kind === 'road')
    && byId.get('jakarta').landRoutes.some((r) => r.to === 'semarang' && r.kind === 'railway' && r.gauge === 'narrow')
    && byId.get('semarang').landRoutes.some((r) => r.to === 'soerabaja' && r.kind === 'railway')
    && !byId.get('jakarta').landRoutes.some((r) => r.to === 'soerabaja')
    && !byId.get('jakarta').routes.some((r) => r.to === 'soerabaja')
    && byId.get('medan').landRoutes.some((r) => r.to === 'pekanbaru' && r.capacity <= 70)
    && byId.get('pekanbaru').landRoutes.some((r) => r.to === 'batavia' && r.capacity <= 70)
    && !byId.get('medan').landRoutes.some((r) => r.to === 'batavia')
    && byId.get('rangoon').landRoutes.some((r) => r.to === 'yenangyaung')
    && byId.get('yenangyaung').landRoutes.some((r) => r.to === 'mandalay')
    && byId.get('yenangyaung').landRoutes.some((r) => r.to === 'meiktila' && r.kind === 'road' && r.capacity <= 70) && !byId.get('yenangyaung').landRoutes.some((r) => r.to === 'toungoo')
    && byId.get('pattani').landRoutes.some((r) => r.to === 'kota_bharu' && r.kind === 'road' && r.gauge === 'metre')
    && byId.get('tavoy').landRoutes.some((r) => r.to === 'moulmein' && r.kind === 'road' && r.capacity <= 70)
    && byId.get('kuala_lumpur').landRoutes.some((r) => r.to === 'kuantan' && r.capacity <= 70)
    && byId.get('kalewa').landRoutes.some((r) => r.to === 'mandalay' && r.capacity <= 85)
    && !byId.get('rangoon').landRoutes.some((r) => r.to === 'mandalay' && /水運/.test(r.name))
    && byId.get('kuala_lumpur').landRoutes.some((r) => r.to === 'kuantan' && r.kind === 'road')
    && byId.get('hat_yai').landRoutes.some((r) => r.to === 'pattani' && r.kind === 'road')
    && byId.get('aparri').landRoutes.some((r) => r.to === 'lingayen' && r.kind === 'road')
    && !byId.get('kota_bharu').routes.some((r) => r.to === 'singapore')
    && !byId.get('moulmein').routes.some((r) => r.to === 'penang'));
  check('拠点拡充2: 人口・守備の総量相殺（集約側を分割分だけ減算）',
    byId.get('rangoon').population + byId.get('port_blair').population === 41 && byId.get('yenangyaung').population === 2
    && byId.get('jakarta').population + byId.get('bandung').population === 61 && byId.get('semarang').population === 20
    && byId.get('soerabaja').population === 33 && byId.get('bali').population === 2
    && byId.get('kiriwina').population === 1 && byId.get('kalewa').population === 0 && byId.get('mandalay').population === 15
    && byId.get('bangkok').population === 63 && byId.get('pattani').population === 1
    && mp('rangoon') + mp('port_blair') === 2600 && mp('jakarta') + mp('bandung') === 9100 && mp('soerabaja') === 7800
    && mp('medan') + mp('sabang') + mp('padang') === 1400 && mp('bangkok') === 8100 && mp('kuala_lumpur') === 600 && mp('manila') === 2700 /* 第4段階Cでカガヤンへ300分割 */);
  // 実経路: イェナンジャウン原油が鉄道網自動配分でラングーン精油所へ供給され続ける
  {
    const stOil = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    for (let i = 0; i < 60; i++) api.processStrategicTurn(stOil);
    const rg = stOil.bases.find((b) => b.id === 'rangoon');
    check('拠点拡充2監査: イェナンジャウン原油がラングーン精油所へ自動供給される（60ターン）',
      rg.crudeOil > 1000 && rg.heavyOil > 0, `rangoon crude=${Math.round(rg.crudeOil)}`);
    // ペカンバル試掘資材が陸路網自動配分で集まる（AI試掘の到達性）
    const stSur = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stSur.currentTurn = 1100; stSur.eraYear = 1944; // 1943年相当。試掘資材の集積開始（minYear1944-2）以降
    for (let i = 0; i < 40; i++) api.processStrategicTurn(stSur);
    const pek = stSur.bases.find((b) => b.id === 'pekanbaru');
    const quote = api.depositSurveyQuote(stSur, pek);
    check('拠点拡充2監査: ペカンバル試掘資材が集積し試掘開始可能になる',
      quote.ok, `cement=${Math.round(pek.cement)} iron=${Math.round(pek.iron)} diesel=${Math.round(pek.diesel)} blockers=${quote.blockers?.join('/')}`);
  }
  // 旧セーブ補完: 新20拠点を除去し、旧直通路線・発見済みミナス・ラングーン油田を持たせて復元する
  const savedOld = JSON.parse(api.exportStrategicSaveData(st));
  savedOld.bases = savedOld.bases.filter((b) => !NEW20B.includes(b.id));
  savedOld.historical = savedOld.historical || {};
  savedOld.historical.railways = { ...(savedOld.historical.railways || {}),
    'jakarta|soerabaja': { condition: 44, capacityMul: 1, doubleTrack: false, gauge: 'metre', kind: 'railway' },
    'medan|batavia': { condition: 55, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'rangoon|mandalay': { condition: 66, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' } };
  const oldRangoon = savedOld.bases.find((b) => b.id === 'rangoon');
  oldRangoon.industry.oilField = 2; // 旧集約油田Lv1＋プレイヤー投資1
  const oldPal = savedOld.bases.find((b) => b.id === 'batavia');
  oldPal.discoveredDepositIds = ['sumatra_minas_oil'];
  oldPal.industry.oilField = 7; oldPal.resourceCaps = { ...(oldPal.resourceCaps || {}), oilField: 16 };
  savedOld.bases.find((b) => b.id === 'jakarta').industry.civilianFactory = 5; // プレイヤー投資は再同期で削らない
  const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('拠点拡充2: 旧セーブへ新20拠点が補完され集約側が再同期される（375拠点）',
    NEW20B.every((id) => rById.has(id)) && restored.saveFormatVersion === 3 && restored.bases.length === EXPECTED_BASE_COUNT
    && rById.get('jakarta').population === 44 && rById.get('jakarta').industry.civilianFactory === 5 && rById.get('bandung').industry.civilianFactory === 1
    && rById.get('yenangyaung').riverPort === true && rById.get('kalewa').canLand === false,
    `bases=${restored.bases.length}`);
  check('拠点拡充2: 油田・ミナス発見状態が二重化せず移転する（旧セーブ）',
    rById.get('rangoon').industry.oilField === 1 && rById.get('yenangyaung').industry.oilField === 1
    && (rById.get('pekanbaru').discoveredDepositIds || []).includes('sumatra_minas_oil')
    && !(rById.get('batavia').discoveredDepositIds || []).includes('sumatra_minas_oil')
    && rById.get('batavia').industry.oilField === 4 && rById.get('pekanbaru').industry.oilField === 3
    && rById.get('pekanbaru').resourceCaps.oilField === 16 && rById.get('batavia').resourceCaps.oilField <= 16, JSON.stringify({rangoon:rById.get('rangoon').industry.oilField,yen:rById.get('yenangyaung').industry.oilField,pal:rById.get('batavia').industry.oilField,pek:rById.get('pekanbaru').industry.oilField,pekCap:rById.get('pekanbaru').resourceCaps.oilField,palCap:rById.get('batavia').resourceCaps.oilField}));
  check('拠点拡充2: 旧直通路線の損傷状態が分割区間へ引き継がれ孤児が残らない',
    restored.historical.railways['jakarta|semarang']?.condition === 44
    && restored.historical.railways['semarang|soerabaja']?.condition === 44
    && restored.historical.railways['medan|pekanbaru']?.condition === 55
    && restored.historical.railways['pekanbaru|batavia']?.condition === 55
    && restored.historical.railways['rangoon|yenangyaung']?.condition === 66
    && restored.historical.railways['yenangyaung|mandalay']?.condition === 66
    && !restored.historical.railways['jakarta|soerabaja']
    && !restored.historical.railways['medan|batavia']
    && !restored.historical.railways['rangoon|mandalay']);
} catch (e) { check('拠点拡充第2段階回帰', false, e.stack); }



// 仏印分割（サイゴン/カムラン湾・ハノイ/ハイフォン、297→299）回帰 2026-12-18
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const eq = (id, k) => (byId.get(id).groundUnits || []).reduce((a, u) => a + (u.equipment?.[k] || 0), 0);
  check('仏印分割: 345拠点・都市/外港の役割と1935年施設が史実整合',
    st.bases.length === EXPECTED_BASE_COUNT
    && byId.get('hanoi').short === 'ハノイ' && byId.get('hanoi').portLv === 0 && byId.get('hanoi').routes.length === 0 && byId.get('hanoi').canLand === false && byId.get('hanoi').airbaseLv === 2
    && byId.get('haiphong').short === 'ハイフォン' && byId.get('haiphong').tier === 3 && byId.get('haiphong').portLv === 3 && byId.get('haiphong').airbaseLv === 0 && byId.get('haiphong').industry.cementPlant === 1
    && byId.get('saigon').short === 'サイゴン' && byId.get('saigon').tier === 2 && byId.get('saigon').portLv === 4 && byId.get('saigon').riverPort === true && byId.get('saigon').canLand === false && byId.get('saigon').airbaseLv === 2
    && byId.get('cam_ranh').short === 'カムラン湾' && byId.get('cam_ranh').tier === 3 && byId.get('cam_ranh').portLv === 2 && byId.get('cam_ranh').airbaseLv === 1 && !Object.values(byId.get('cam_ranh').industry).some((v) => v > 0)
    && st.fleets.find((f) => f.owner === 'FR')?.dockedBaseId === 'saigon' /* 河川港第1段階でサイゴン停泊へ復帰 */);
  check('仏印分割: 兵力・装備・工業・産出係数は総量不変、人口は史実是正',
    mp('hanoi') + mp('haiphong') + mp('lang_son') === 11000 && mp('saigon') + mp('cam_ranh') === 6800
    && eq('hanoi', 'fr_rifle_set') + eq('haiphong', 'fr_rifle_set') + eq('lang_son', 'fr_rifle_set') === 30 && eq('haiphong', 'fr_138_coastal') === 2 && eq('cam_ranh', 'fr_138_coastal') === 2
    && eq('saigon', 'fr_rifle_set') + eq('cam_ranh', 'fr_rifle_set') === 24 && eq('saigon', 'fr_240_coastal') === 3
    && ['hanoi','haiphong','saigon','cam_ranh'].reduce((a, id) => a + Object.values(byId.get(id).industry).reduce((x, y) => x + y, 0), 0) === 4
    && byId.get('hanoi').population + byId.get('haiphong').population + byId.get('lang_son').population === 22
    && byId.get('saigon').population + byId.get('cam_ranh').population === 25);
  check('仏印分割: 実在交通路だけが都市と外港を結び旧直通が残らない',
    byId.get('hanoi').landRoutes.some((r) => r.to === 'haiphong' && r.gauge === 'metre')
    && byId.get('da_nang').landRoutes.some((r) => r.to === 'qui_nhon' && r.openedYear === 1936) && byId.get('qui_nhon').landRoutes.some((r) => r.to === 'cam_ranh' && r.openedYear === 1936)
    && byId.get('cam_ranh').landRoutes.some((r) => r.to === 'saigon' && r.openedYear === 1913)
    && !byId.get('da_nang').landRoutes.some((r) => r.to === 'saigon')
    && byId.get('haiphong').routes.some((r) => r.to === 'hong_kong') && byId.get('cam_ranh').routes.some((r) => r.to === 'manila')
    && byId.get('saigon').routes.some((r) => r.to === 'cam_ranh') && !byId.get('saigon').routes.some((r) => r.to === 'manila'));
  {
    const aid = world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_indochina');
    const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stA.eraYear = 1941; stA.eraMonth = 12; stA.currentTurn = 850;
    globalThis.SolomonHistorical.applyDecision(stA, 'northern_indochina', true, []);
    globalThis.SolomonHistorical.applyDecision(stA, 'southern_indochina', true, []);
    const aById = new Map(stA.bases.map((b) => [b.id, b]));
    check('仏印分割: 援蒋ルートと南北仏印進駐が新拠点へ接続する',
      aid.endYear === 1940 && aid.endMonth === 6 && aid.chokepointIds.join(',') === 'haiphong,hanoi,gejiu' && aid.pathNodeIds.join(',') === 'haiphong,hanoi,gejiu,kunming,chongqing'
      && ['hanoi','haiphong','saigon','cam_ranh'].every((id) => aById.get(id).accessOwner === 'JP')
      && !['zhanjiang','vientiane','luang_prabang'].some((id) => aById.get(id).accessOwner === 'JP'));
  }
  // 旧セーブ: 集約座標・セメント・使用権・停泊艦隊・旧直通路線・港湾工事を持たせて復元する
  const savedOld = JSON.parse(api.exportStrategicSaveData(st));
  savedOld.bases = savedOld.bases.filter((b) => !['haiphong', 'cam_ranh'].includes(b.id));
  const oldHanoi = savedOld.bases.find((b) => b.id === 'hanoi');
  oldHanoi.lat = 20.84; oldHanoi.lon = 106.78; oldHanoi.portLv = 3; oldHanoi.industry.cementPlant = 2; oldHanoi.accessOwner = 'JP'; oldHanoi.groundUnits[0].manpower += 3000;
  const oldSaigon = savedOld.bases.find((b) => b.id === 'saigon');
  oldSaigon.lat = 11.88; oldSaigon.lon = 109.25; oldSaigon.accessOwner = 'JP'; oldSaigon.airbaseLv = 3; oldSaigon.groundUnits[0].manpower += 400;
  savedOld.historical = savedOld.historical || {}; savedOld.historical.flags = { ...(savedOld.historical.flags || {}), northernIndochina: true, southernIndochina: true };
  savedOld.historical.railways = { ...(savedOld.historical.railways || {}), 'da_nang|saigon': { condition: 57, capacityMul: 1, doubleTrack: false, gauge: 'metre', kind: 'railway' } };
  savedOld.facilityQueue = [...(savedOld.facilityQueue || []), { id: 'old_hanoi_port_exp', kind: 'baseExpansion', expansionKind: 'port', baseId: 'hanoi', baseShort: 'ハイフォン', owner: 'FR', targetLv: 4, daysLeft: 30, totalDays: 30 }, { id: 'old_saigon_port_exp', kind: 'baseExpansion', expansionKind: 'port', baseId: 'saigon', baseShort: 'カムラン湾', owner: 'FR', targetLv: 5, daysLeft: 30, totalDays: 30 }, { id: 'old_cement_fac', kind: 'facility', facilityKey: 'cementPlant', baseId: 'hanoi', baseShort: 'ハイフォン', owner: 'FR', daysLeft: 30, totalDays: 30 }];
  savedOld.autoConvoys = [{ id: 'old_convoy', owner: 'FR', fleetId: savedOld.fleets.find((f) => f.owner === 'FR').id, fromBaseId: 'hanoi', toBaseId: 'saigon', outboundResources: ['food'], returnResources: [], phase: 'outbound', active: true }];
  const frFleet = savedOld.fleets.find((f) => f.owner === 'FR'); if (frFleet) { frFleet.dockedBaseId = 'hanoi'; frFleet.lat = 20.84; frFleet.lon = 106.78; }
  const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  const rMp = (id) => (rById.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('仏印分割: 旧セーブで座標・工業投資・使用権・艦隊・路線・工事が移行し純増しない',
    restored.bases.length === EXPECTED_BASE_COUNT && rById.get('hanoi').lat === 21.03 && rById.get('saigon').lat === 10.78
    && rById.get('hanoi').portLv === 0 && rById.get('hanoi').industry.cementPlant === 1 && rById.get('haiphong').industry.cementPlant === 1
    && rById.get('haiphong').accessOwner === 'JP' && rById.get('cam_ranh').accessOwner === 'JP'
    && rMp('hanoi') + rMp('haiphong') + rMp('lang_son') === 11000 && rMp('saigon') + rMp('cam_ranh') === 6800
    && restored.historical.railways['da_nang|qui_nhon']?.condition === 57 && restored.historical.railways['qui_nhon|cam_ranh']?.condition === 57 && restored.historical.railways['cam_ranh|saigon']?.condition === 57
    && !restored.historical.railways['da_nang|saigon'] && !restored.historical.railways['da_nang|cam_ranh']
    && restored.facilityQueue.some((q) => q.id === 'old_hanoi_port_exp' && q.baseId === 'haiphong')
    && restored.facilityQueue.some((q) => q.id === 'old_saigon_port_exp' && q.baseId === 'cam_ranh' && q.targetLv === 3)
    && restored.facilityQueue.some((q) => q.id === 'old_cement_fac' && q.baseId === 'haiphong')
    && ['hanoi','haiphong','saigon','cam_ranh'].reduce((a, id) => a + rById.get(id).airbaseLv, 0) === 5
    && restored.autoConvoys[0].fromBaseId === 'haiphong' && restored.autoConvoys[0].toBaseId === 'cam_ranh'
    && restored.fleets.find((f) => f.owner === 'FR')?.dockedBaseId === 'haiphong');
  // 現行セーブで消した使用権は再読込で復活しない
  delete rById.get('haiphong').accessOwner; delete rById.get('cam_ranh').accessOwner;
  const restored2 = api.importStrategicSaveData(api.exportStrategicSaveData(restored));
  // 監査回帰: 占領・駐留中の旧セーブで他国部隊を削らずFR守備・使用権を復活させない
  {
    const occ = JSON.parse(api.exportStrategicSaveData(st));
    occ.bases = occ.bases.filter((b) => !['haiphong', 'cam_ranh'].includes(b.id));
    occ.eraYear = 1941;
    const oh = occ.bases.find((b) => b.id === 'hanoi');
    oh.owner = 'JP'; oh.groundUnits = [{ id: 'jp_occ', owner: 'JP', name: '占領部隊', category: 'infantry', manpower: 12000, orgPct: 90, equipment: {}, initialGarrison: true }];
    delete oh.accessOwner;
    const os = occ.bases.find((b) => b.id === 'saigon');
    os.groundUnits[0].manpower += 400; delete os.accessOwner;
    occ.historical = occ.historical || {}; occ.historical.flags = { ...(occ.historical.flags || {}), northernIndochina: true, southernIndochina: true };
    const ro = api.importStrategicSaveData(JSON.stringify(occ));
    const roBy = new Map(ro.bases.map((b) => [b.id, b]));
    const roMp = (id) => (roBy.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    check('仏印分割監査: 占領旧セーブで新拠点が占領側へ追随し他国部隊・喪失使用権が壊れない',
      roBy.get('haiphong').owner === 'JP' && roMp('haiphong') === 0 && !roBy.get('haiphong').accessOwner
      && roMp('hanoi') === 12000
      && roBy.get('cam_ranh').owner === 'FR' && !roBy.get('cam_ranh').accessOwner);
    // 装備・定員の純増防止（通常移行・進行年）
    const eqTot = (id, k) => (rById.get(id).groundUnits || []).reduce((a, u) => a + (u.equipment?.[k] || 0), 0);
    check('仏印分割監査: 旧セーブ移行で沿岸砲・小銃が二重化しない',
      eqTot('hanoi', 'fr_138_coastal') + eqTot('haiphong', 'fr_138_coastal') <= 4
      && eqTot('saigon', 'fr_rifle_set') + eqTot('cam_ranh', 'fr_rifle_set') <= 24);
  }
  // 監査回帰: 河川港・内陸への揚陸量ゼロとハイフォン―湛江航路の迂回解消
  {
    const fleet = st.fleets.find((f) => f.owner === 'FR');
    const liftH = globalThis.SolomonShips.computeLandingLift(fleet, byId.get('hanoi'), st.factions, 1);
    const liftS = globalThis.SolomonShips.computeLandingLift(fleet, byId.get('saigon'), st.factions, 1);
    const hp = byId.get('haiphong'), zj = byId.get('zhanjiang');
    const wp = globalThis.SolomonSeaRoute.buildSeaWaypoints([hp.lat, hp.lon], [zj.lat, zj.lon]);
    let seaLen = 0; const pts = [[hp.lat, hp.lon], ...wp];
    for (let i = 1; i < pts.length; i++) seaLen += globalThis.SolomonLogistics.calcNauticalMiles(pts[i-1][0], pts[i-1][1], pts[i][0], pts[i][1]);
    const stored = hp.routes.find((r) => r.to === 'zhanjiang')?.nm || 0;
    // ハノイ（内陸）は揚陸量ゼロ。サイゴン（河川港Lv4）は河川揚陸受入量
    // 600名/ターンが上限になる（3c。旧「河川港もゼロ」から更新）
    check('仏印分割監査: 内陸拠点の揚陸量がゼロ・サイゴンは河川揚陸受入量600名で湛江航路が大迂回しない',
      liftH.maxLiftMen === 0 && liftS.beachCapTotal === 600 && liftS.maxLiftMen <= 600 && stored > 0 && seaLen < stored * 1.6,
      `lift=${liftH.maxLiftMen}/${liftS.maxLiftMen} sea=${Math.round(seaLen)} stored=${stored}`);
  }
  check('仏印分割: 現行セーブの使用権削除が再読込で復活しない',
    !restored2.bases.find((b) => b.id === 'haiphong').accessOwner && !restored2.bases.find((b) => b.id === 'cam_ranh').accessOwner);
} catch (e) { check('仏印分割回帰', false, e.stack); }

// 拠点拡充第1段階12件（299→311）回帰 2026-12-18
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW12 = { sanya: 'CN', haikou: 'CN', taipei: 'JP', tianjin: 'CN', okha: 'SU', bandung: 'NL',
    bintan: 'NL', alor_setar: 'UK', sabang: 'NL', jolo: 'US', chittagong: 'UK', dimapur: 'UK' };
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('拠点拡充S1: 12件が実在し1935年所有・tier3・港/飛行場が設計どおり（375拠点）',
    st.bases.length === EXPECTED_BASE_COUNT && Object.entries(NEW12).every(([id, o]) => byId.get(id)?.owner === o && byId.get(id).tier === (id === 'taipei' ? 2 : id === 'tianjin' ? 1 : 3))
    && byId.get('sanya').portLv === 1 && byId.get('sanya').airbaseLv === 0
    && byId.get('haikou').portLv === 2 && byId.get('haikou').airbaseLv === 0
    && byId.get('taipei').portLv === 3 && byId.get('taipei').airbaseLv === 0
    && byId.get('tianjin').portLv === 3 && byId.get('tianjin').airbaseLv === 0
    && byId.get('okha').portLv === 1 && byId.get('okha').airbaseLv === 1 && byId.get('okha').industry.oilField === 1
    && byId.get('bandung').portLv === 0 && byId.get('bandung').airbaseLv === 2 && byId.get('bandung').routes.length === 0 && byId.get('bandung').canLand === false
    && byId.get('bintan').portLv === 1 && byId.get('bintan').industry.bauxiteMine === 1
    && byId.get('alor_setar').portLv === 1 && byId.get('alor_setar').airbaseLv === 1
    && byId.get('sabang').portLv === 2 && byId.get('sabang').airbaseLv === 0
    && byId.get('jolo').portLv === 1 && byId.get('jolo').airbaseLv === 0
    && byId.get('chittagong').portLv === 3 && byId.get('chittagong').airbaseLv === 0
    && byId.get('dimapur').portLv === 0 && byId.get('dimapur').airbaseLv === 0 && byId.get('dimapur').canLand === false
    && byId.get('beiping').portLv === 0 && byId.get('beiping').routes.length === 0 && byId.get('beiping').canLand === false);
  check('拠点拡充S1: 人口・守備の総量相殺（集約側を分割分だけ減算）',
    byId.get('guangzhou').population + byId.get('haikou').population + byId.get('sanya').population === 120
    && byId.get('takao_tw').population + byId.get('taipei').population === 45
    && byId.get('beiping').population + byId.get('tianjin').population === 285
    && byId.get('nikolaevsk').population + byId.get('okha').population + byId.get('alexandrovsk_sakhalinsky').population === 2
    && byId.get('jakarta').population + byId.get('bandung').population === 61
    && byId.get('batavia').population + byId.get('bintan').population === 11
    && byId.get('penang').population + byId.get('alor_setar').population === 15
    && byId.get('medan').population + byId.get('sabang').population + byId.get('padang').population === 14
    && byId.get('zamboanga').population + byId.get('jolo').population === 5
    && byId.get('calcutta').population + byId.get('chittagong').population + byId.get('dimapur').population === 145
    && mp('guangzhou') + mp('haikou') + mp('sanya') === 10000
    && mp('takao_tw') + mp('taipei') === 4500 && mp('beiping') + mp('tianjin') + mp('tangshan') === 11500
    && mp('nikolaevsk') + mp('okha') + mp('alexandrovsk_sakhalinsky') === 1350 && mp('jakarta') + mp('bandung') === 9100
    && mp('batavia') + mp('bintan') === 1200 && mp('penang') + mp('alor_setar') === 1000
    && mp('medan') + mp('sabang') + mp('padang') === 1400 && mp('zamboanga') + mp('jolo') === 800
    && mp('calcutta') + mp('chittagong') + mp('dimapur') === 7000);
  check('拠点拡充S1: 資源移転3件＋ビンタン＋オハ相殺で工業総量が膨らまない',
    byId.get('kuantan').industry.ironMine === 1 && !byId.get('kuala_lumpur').industry.ironMine
    && byId.get('kuala_lumpur').industry.bauxiteMine === 1 && !byId.get('singapore').industry.bauxiteMine
    && byId.get('legazpi').industry.ironMine === 1 && !byId.get('manila').industry.ironMine
    && byId.get('bintan').industry.bauxiteMine === 1 && !byId.get('batavia').industry.bauxiteMine
    && byId.get('okha').industry.oilField === 1 && !byId.get('nikolaevsk').industry.civilianFactory /* 判断2: ソ連民需削減 */
    && byId.get('taipei').industry.civilianFactory === 1 && byId.get('tianjin').industry.civilianFactory === 3 && byId.get('bandung').industry.civilianFactory === 1
    && ['sanya','haikou','alor_setar','sabang','jolo','chittagong','dimapur']
      .every((id) => !Object.values(byId.get(id).industry).some((v) => v > 0)));
  check('拠点拡充S1: 実在接続（縦貫鉄道・北寧/津浦・マレー縦貫・アッサム鉄道）と旧直通の廃止',
    byId.get('taipei').landRoutes.some((r) => r.to === 'takao_tw' && r.kind === 'railway' && r.gauge === 'narrow')
    && byId.get('jakarta').landRoutes.some((r) => r.to === 'bandung' && r.kind === 'railway' && r.gauge === 'narrow')
    && byId.get('haikou').landRoutes.some((r) => r.to === 'sanya' && r.kind === 'road' && r.capacity <= 70)
    && byId.get('shanhaiguan').landRoutes.some((r) => r.to === 'tangshan') && byId.get('tangshan').landRoutes.some((r) => r.to === 'tianjin') && byId.get('tianjin').landRoutes.some((r) => r.to === 'beiping')
    && byId.get('tianjin').landRoutes.some((r) => r.to === 'jinan')
    && !byId.get('shanhaiguan').landRoutes.some((r) => r.to === 'beiping') && !byId.get('beiping').landRoutes.some((r) => r.to === 'jinan')
    && byId.get('hat_yai').landRoutes.some((r) => r.to === 'alor_setar') && byId.get('alor_setar').landRoutes.some((r) => r.to === 'ipoh')
    && !byId.get('hat_yai').landRoutes.some((r) => r.to === 'ipoh')
    && byId.get('calcutta').landRoutes.some((r) => r.to === 'chittagong' && r.gauge === 'metre')
    && byId.get('chittagong').landRoutes.some((r) => r.to === 'dimapur')
    && byId.get('dimapur').landRoutes.some((r) => r.to === 'dibrugarh') && byId.get('dimapur').landRoutes.some((r) => r.to === 'imphal' && r.chokepoint === 'pass')
    && !byId.get('dibrugarh').landRoutes.some((r) => r.to === 'imphal')
    && Object.keys(NEW12).every((id) => { const b = byId.get(id);
      return b.battleTerrain && ((b.landRoutes || []).length > 0 || (b.routes || []).length > 0)
        && (b.landRoutes || []).every((r) => byId.has(r.to))
        && (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0); }));
  // 旧セーブ（299拠点）補完: 12件除去＋旧集約値・旧直通路線・旧資源配置を持たせて復元する
  const savedOld = JSON.parse(api.exportStrategicSaveData(st));
  savedOld.bases = savedOld.bases.filter((b) => !Object.keys(NEW12).includes(b.id));
  const ob = (id) => savedOld.bases.find((b) => b.id === id);
  ob('guangzhou').groundUnits[0].manpower += 1800; ob('takao_tw').groundUnits[0].manpower += 2500;
  ob('beiping').portLv = 3; ob('beiping').airbaseLv = 3;
  ob('beiping').groundUnits = [{ id: 'china_garrison', owner: 'JP', name: '支那駐屯軍（天津・北平分遣）', category: 'infantry', manpower: 1800, orgPct: 100, equipment: { type92_hmg: 12, type38_75mm: 12, horse: 20 }, initialGarrison: true }];
  ob('jakarta').groundUnits[0].manpower += 2500; ob('jakarta').airbaseLv = 3;
  ob('batavia').groundUnits[0].manpower += 100; ob('batavia').industry.bauxiteMine = 1;
  ob('penang').groundUnits[0].manpower += 100; ob('penang').airbaseLv = 2;
  ob('medan').groundUnits[0].manpower += 200; ob('zamboanga').groundUnits[0].manpower += 200;
  ob('calcutta').groundUnits[0].manpower += 400;
  ob('nikolaevsk').groundUnits[0].manpower += 150; (ob('nikolaevsk').industry ??= {}).civilianFactory = 1; // 空industryは既定値省略で保存されない（2027-01-01）
  ob('kuala_lumpur').industry = { ironMine: 1, civilianFactory: 1 };
  ob('singapore').industry.bauxiteMine = 1; ob('manila').industry.ironMine = 1;
  ob('kuantan').industry = {}; ob('legazpi').industry = { civilianFactory: 1 };
  savedOld.historical = savedOld.historical || {};
  savedOld.historical.railways = { ...(savedOld.historical.railways || {}),
    'shanhaiguan|beiping': { condition: 47, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'railway' },
    'beiping|jinan': { condition: 53, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'railway' },
    'hat_yai|ipoh': { condition: 59, capacityMul: 1, doubleTrack: false, gauge: 'metre', kind: 'railway' },
    'dibrugarh|imphal': { condition: 61, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' } };
  savedOld.autoConvoys = [{ id: 'old_tj_convoy', owner: savedOld.fleets[0].owner, fleetId: savedOld.fleets[0].id, fromBaseId: 'beiping', toBaseId: 'qingdao', outboundResources: ['food'], returnResources: [], phase: 'outbound', active: true }];
  const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  const rMp = (id) => (rById.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('拠点拡充S1: 旧セーブへ12件が補完され守備・工業・路線が純増なく移行する',
    restored.bases.length === EXPECTED_BASE_COUNT && Object.keys(NEW12).every((id) => rById.has(id))
    && rMp('guangzhou') + rMp('haikou') + rMp('sanya') === 10000
    && rMp('takao_tw') + rMp('taipei') === 4500 && rMp('beiping') + rMp('tianjin') === 1800
    && rMp('jakarta') + rMp('bandung') === 9100 && rMp('calcutta') + rMp('chittagong') + rMp('dimapur') === 7000
    && rById.get('beiping').portLv === 0 && rById.get('tianjin').portLv === 3
    && rById.get('jakarta').airbaseLv === 2 && rById.get('bandung').airbaseLv === 2
    && rById.get('penang').airbaseLv === 1 && rById.get('alor_setar').airbaseLv === 1
    && rById.get('kuantan').industry.ironMine === 1 && !rById.get('kuala_lumpur').industry.ironMine
    && rById.get('kuala_lumpur').industry.bauxiteMine === 1 && !rById.get('singapore').industry.bauxiteMine
    && rById.get('legazpi').industry.ironMine === 1 && !rById.get('manila').industry.ironMine
    && rById.get('bintan').industry.bauxiteMine === 1 && !rById.get('batavia').industry.bauxiteMine
    && rById.get('okha').industry.oilField === 1 && rById.get('nikolaevsk').industry.civilianFactory === 1
    && restored.historical.railways['shanhaiguan|tangshan']?.condition === 47 && restored.historical.railways['tangshan|tianjin']?.condition === 47
    && restored.historical.railways['tianjin|beiping']?.condition === 47
    && restored.historical.railways['tianjin|jinan']?.condition === 53
    && restored.historical.railways['hat_yai|alor_setar']?.condition === 59
    && restored.historical.railways['alor_setar|ipoh']?.condition === 59
    && restored.historical.railways['dimapur|imphal']?.condition === 61
    && !restored.historical.railways['shanhaiguan|beiping'] && !restored.historical.railways['hat_yai|ipoh']
    && restored.autoConvoys[0].fromBaseId === 'tianjin',
    `bases=${restored.bases.length} tj=${rMp('tianjin')}`);
  // 監査回帰: 天津は物資のみ艦隊で無血占領できず、海路の大迂回・非対称が解消している
  {
    const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    api.declareWar(stW, 'JP', 'CN', []);
    const tj = stW.bases.find((b) => b.id === 'tianjin');
    const f = stW.fleets.find((x) => x.owner === 'JP');
    f.troopLoad = null; f.cargoLoad = { food: 100 }; f.portOpDoneTurn = -1;
    const r = globalThis.SolomonShips.executeAmphibiousLanding(f, tj, 'day', 1, stW.factions, null, stW);
    const seaLen = (a, b) => { const pts = [[a.lat, a.lon], ...globalThis.SolomonSeaRoute.buildSeaWaypoints([a.lat, a.lon], [b.lat, b.lon])];
      let L = 0; for (let i = 1; i < pts.length; i++) L += globalThis.SolomonLogistics.calcNauticalMiles(pts[i-1][0], pts[i-1][1], pts[i][0], pts[i][1]); return L; };
    const pairs = [['sanya','haikou'],['okha','nikolaevsk'],['tianjin','qingdao'],['taipei','takao_tw'],['sabang','medan'],['alor_setar','penang'],['chittagong','calcutta']];
    const ratios = pairs.map(([x, y]) => { const a = byId.get(x), b = byId.get(y);
      const direct = globalThis.SolomonLogistics.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon);
      return Math.max(seaLen(a, b), seaLen(b, a)) / direct; });
    check('拠点拡充S1監査: 天津の物資のみ無血占領不可・新拠点海路が大迂回しない',
      !r.ok && tj.owner === 'CN' && ratios.every((x) => x < 2.2), `ratios=${ratios.map((x) => x.toFixed(2)).join(',')}`);
  }
} catch (e) { check('拠点拡充第1段階12件回帰', false, e.stack); }

// 拠点拡充第2段階10件（311→321）回帰 2026-12-18
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW10 = { xiamen: 'CN', jiujiang: 'CN', lianyungang: 'CN', tangshan: 'CN', yumen: 'CN',
    baoshan: 'CN', hanzhong: 'CN', miyako: 'JP', ishigaki: 'JP', mokpo: 'JP' };
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const sumOwner = (owner, fn) => st.bases.filter((b) => b.owner === owner).reduce((a, b) => a + fn(b), 0);
  check('拠点拡充S2: 10件が実在し1935年所有・tier3・港/飛行場が史実整合（375拠点）',
    st.bases.length === EXPECTED_BASE_COUNT && Object.entries(NEW10).every(([id, o]) => byId.get(id)?.owner === o && byId.get(id).tier === 3)
    && byId.get('xiamen').portLv === 3 && byId.get('xiamen').airbaseLv === 1 && byId.get('xiamen').canLand
    && byId.get('jiujiang').portLv === 2 && byId.get('jiujiang').airbaseLv === 0 && byId.get('jiujiang').riverPort && !byId.get('jiujiang').canLand && byId.get('jiujiang').routes.length === 2 && byId.get('jiujiang').routes.every((r) => r.kind === 'river')
    && byId.get('lianyungang').portLv === 1 && byId.get('lianyungang').airbaseLv === 0
    && byId.get('tangshan').portLv === 0 && byId.get('tangshan').airbaseLv === 0 && !byId.get('tangshan').canLand && byId.get('tangshan').industry.coalMine === 3 && byId.get('datong').industry.coalMine === 1 /* 判断2: 中国炭鉱14Lv */ && byId.get('taiyuan').industry.coalMine === 2 && !byId.get('beiping').industry.coalMine
    && byId.get('yumen').portLv === 0 && byId.get('yumen').airbaseLv === 0 && !byId.get('yumen').industry.oilField && !byId.get('yumen').industry.refinery
    && world.POTENTIAL_MAJOR_DEPOSITS.yumen?.id === 'yumen_oil_field' && world.POTENTIAL_MAJOR_DEPOSITS.yumen.minYear === 1939 && !world.POTENTIAL_MAJOR_DEPOSITS.lanzhou
    && byId.get('baoshan').portLv === 0 && byId.get('baoshan').airbaseLv === 1
    && byId.get('hanzhong').portLv === 0 && byId.get('hanzhong').airbaseLv === 1
    && byId.get('miyako').portLv === 1 && byId.get('miyako').airbaseLv === 0
    && byId.get('ishigaki').portLv === 1 && byId.get('ishigaki').airbaseLv === 1
    && byId.get('mokpo').portLv === 2 && byId.get('mokpo').airbaseLv === 0
    && ['xiamen','jiujiang','lianyungang','baoshan','hanzhong','miyako','ishigaki','mokpo']
      .every((id) => !Object.values(byId.get(id).industry).some((v) => v > 0)));
  check('拠点拡充S2: 守備・工業の総量相殺（基礎産出はtier3生産ゼロ化後の値）',
    mp('fuzhou') + mp('xiamen') === 3600 && mp('nanchang') + mp('jiujiang') === 5000
    && mp('xuzhou') + mp('lianyungang') === 7000 && mp('beiping') + mp('tangshan') === 6400
    && mp('lanzhou') + mp('zhangye') + mp('yumen') === 7000 /* 第4段階Cで張掖へ500分割 */ && mp('dali') + mp('baoshan') === 3500
    && mp('xian') + mp('baoji') + mp('hanzhong') === 17000
    && mp('naha') + mp('miyako') + mp('ishigaki') === 900 && mp('gwangju') + mp('mokpo') === 400
    && sumOwner('CN', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 260900
    && sumOwner('JP', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 154200 /* 日本本土7件守備+2,900 */
    && sumOwner('CN', (b) => Object.values(b.industry).reduce((a, v) => a + v, 0)) === 80 /* 判断2: 炭鉱-2・弾薬-4 */
    && sumOwner('JP', (b) => Object.values(b.industry).reduce((a, v) => a + v, 0)) === 169 /* 日本本土7件工業+3 */
    && sumOwner('CN', (b) => b.prodPerTurn.food) === 4341 && sumOwner('CN', (b) => b.prodPerTurn.water) === 3951
    && sumOwner('CN', (b) => b.prodPerTurn.fuel) === 0 && sumOwner('CN', (b) => b.prodPerTurn.coal) === 1120
    && sumOwner('JP', (b) => b.prodPerTurn.food) === 5595 && sumOwner('JP', (b) => b.prodPerTurn.water) === 5429 /* 日本本土7件 */
    && sumOwner('JP', (b) => b.prodPerTurn.fuel) === 0
    && sumOwner('CN', (b) => b.prodPerTurn.cement) === 125 && sumOwner('JP', (b) => b.prodPerTurn.cement) === 807 /* 判断3: 固有産出引き下げ */
    && sumOwner('CN', (b) => b.population) === 1866 && sumOwner('JP', (b) => b.population) === 2023 /* 日本本土7件+47万 */
    && globalThis.SolomonHistorical.strategicScore(st, 'JP').total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */ /* 青葉・加古は改装前だが射出機装備済み（2026-12-24監査で是正） */);
  check('拠点拡充S2: 実在接続と旧直通の廃止・援蒋ルートへの挿入',
    byId.get('fuzhou').landRoutes.some((r) => r.to === 'xiamen' && r.kind === 'road' && !r.openedYear)
    && byId.get('nanchang').landRoutes.some((r) => r.to === 'jiujiang' && r.kind === 'railway' && r.capacity === 252 && !r.chokepoint)
    && byId.get('jiujiang').landRoutes.some((r) => r.to === 'wuhan' && r.capacity === 495)
    && byId.get('jiujiang').landRoutes.some((r) => r.to === 'nanjing' && r.capacity === 495)
    && !byId.get('nanchang').landRoutes.some((r) => r.to === 'wuhan') && !byId.get('nanjing').landRoutes.some((r) => r.to === 'wuhan')
    && !byId.get('nanjing').routes.some((r) => r.to === 'wuhan') && !byId.get('wuhan').routes.some((r) => r.to === 'nanjing')
    && byId.get('xuzhou').landRoutes.some((r) => r.to === 'lianyungang' && r.kind === 'railway' && r.capacity === 495)
    && byId.get('shanhaiguan').landRoutes.some((r) => r.to === 'tangshan') && byId.get('tangshan').landRoutes.some((r) => r.to === 'tianjin')
    && !byId.get('shanhaiguan').landRoutes.some((r) => r.to === 'tianjin')
    && byId.get('lanzhou').landRoutes.some((r) => r.to === 'wuwei') && byId.get('wuwei').landRoutes.some((r) => r.to === 'zhangye') && byId.get('zhangye').landRoutes.some((r) => r.to === 'yumen') && !byId.get('lanzhou').landRoutes.some((r) => r.to === 'yumen') /* 第4段階Cで張掖分割・第2群で武威分割 */ && byId.get('yumen').landRoutes.some((r) => r.to === 'dunhuang') && byId.get('dunhuang').landRoutes.some((r) => r.to === 'hami') && byId.get('hami').landRoutes.some((r) => r.to === 'urumqi')
    && !byId.get('urumqi').landRoutes.some((r) => r.to === 'lanzhou')
    && byId.get('lashio').landRoutes.some((r) => r.to === 'baoshan' && r.openedYear === 1938)
    && byId.get('baoshan').landRoutes.some((r) => r.to === 'dali' && r.openedYear === 1938)
    && !byId.get('lashio').landRoutes.some((r) => r.to === 'dali')
    && !byId.get('xian').landRoutes.some((r) => r.to === 'hanzhong')
    && byId.get('baoji').landRoutes.some((r) => r.to === 'hanzhong' && r.openedYear === 1936)
    && byId.get('hanzhong').landRoutes.some((r) => r.to === 'chengdu') && byId.get('hanzhong').landRoutes.some((r) => r.to === 'chongqing')
    && !byId.get('xian').landRoutes.some((r) => r.to === 'chongqing') && !byId.get('baoji').landRoutes.some((r) => r.to === 'chengdu')
    && byId.get('gwangju').landRoutes.some((r) => r.to === 'mokpo' && r.kind === 'railway' && r.capacity === 495)
    && !byId.get('busan').routes.some((r) => r.to === 'incheon') && !byId.get('taipei').routes.some((r) => r.to === 'naha')
    && !byId.get('fuzhou').routes.some((r) => r.to === 'hong_kong') && !byId.get('shantou').routes.some((r) => r.to === 'fuzhou')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_burma_road').pathNodeIds.includes('baoshan')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_northwest').pathNodeIds.includes('yumen')
    && Object.keys(NEW10).every((id) => { const b = byId.get(id);
      return b.battleTerrain && ((b.landRoutes || []).length > 0 || (b.routes || []).length > 0)
        && (b.landRoutes || []).every((r) => byId.has(r.to))
        && (b.routes || []).every((r) => byId.get(r.to)?.routes?.some((x) => x.to === id) && (byId.get(r.to)?.portLv || 0) > 0); }));
  // 旧セーブ（311拠点）補完: 10件除去＋旧集約守備・旧資源配置・旧直通路線を持たせて復元する
  const savedOld = JSON.parse(api.exportStrategicSaveData(st));
  savedOld.bases = savedOld.bases.filter((b) => !Object.keys(NEW10).includes(b.id));
  const ob = (id) => savedOld.bases.find((b) => b.id === id);
  ob('fuzhou').groundUnits[0].manpower += 1200;
  ob('nanchang').groundUnits[0].manpower += 1200;
  ob('xuzhou').groundUnits[0].manpower += 600;
  ob('beiping').groundUnits.find((u) => u.owner === 'CN').manpower += 800;
  ob('beiping').groundUnits.find((u) => u.owner === 'JP').manpower += 200;
  ob('beiping').industry.coalMine = 2;
  ob('lanzhou').groundUnits[0].manpower += 200;
  ob('lanzhou').industry.refinery = 1;
  ob('dali').groundUnits[0].manpower += 800;
  ob('xian').groundUnits[0].manpower += 3000;
  ob('naha').groundUnits[0].manpower += 100;
  ob('gwangju').groundUnits[0].manpower += 150;
  savedOld.historical = savedOld.historical || {};
  savedOld.historical.railways = { ...(savedOld.historical.railways || {}),
    'shanhaiguan|tianjin': { condition: 47, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'railway' },
    'nanchang|wuhan': { condition: 53, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'nanjing|wuhan': { condition: 59, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'urumqi|lanzhou': { condition: 61, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'lashio|dali': { condition: 67, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'lashio|kunming': { condition: 79, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'xian|chongqing': { condition: 71, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
    'baoji|chengdu': { condition: 73, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' } };
  savedOld.facilityQueue = [...(savedOld.facilityQueue || []),
    { id: 'old_yumen_survey', kind: 'survey', baseId: 'lanzhou', baseShort: '蘭州', depositId: 'yumen_oil_field', daysLeft: 30, totalDays: 105 }];
  const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  const rMp = (id) => (rById.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('拠点拡充S2: 旧セーブへ10件が補完され守備・工業・路線が純増なく移行する',
    restored.bases.length === EXPECTED_BASE_COUNT && Object.keys(NEW10).every((id) => rById.has(id))
    && rMp('fuzhou') + rMp('xiamen') === 3600 && rMp('nanchang') + rMp('jiujiang') === 5000
    && rMp('xuzhou') + rMp('lianyungang') === 7000 && rMp('beiping') + rMp('tangshan') === 6400
    && rMp('lanzhou') + rMp('zhangye') + rMp('yumen') + rMp('wuwei') + rMp('dunhuang') === 7700 /* 第2群分は保存済みで純増 */ && rMp('dali') + rMp('baoshan') === 3500
    && rMp('xian') + rMp('baoji') + rMp('hanzhong') === 17000
    && rMp('naha') + rMp('miyako') + rMp('ishigaki') === 900 && rMp('gwangju') + rMp('mokpo') === 400
    && !rById.get('beiping').industry.coalMine && rById.get('tangshan').industry.coalMine === 3 /* 判断2 */
    && !rById.get('lanzhou').industry.refinery && rById.get('yumen').industry.refinery === 1 && !rById.get('yumen').industry.oilField
    && restored.facilityQueue.find((q) => q.id === 'old_yumen_survey')?.baseId === 'yumen'
    && restored.historical.railways['shanhaiguan|tangshan']?.condition === 47
    && restored.historical.railways['tangshan|tianjin']?.condition === 47
    && restored.historical.railways['nanchang|jiujiang']?.condition === 53
    && restored.historical.railways['jiujiang|wuhan']?.condition === 53
    && restored.historical.railways['jiujiang|nanjing']?.condition === 59
    && restored.historical.railways['urumqi|hami']?.condition === 61 && restored.historical.railways['hami|dunhuang']?.condition === 61 && restored.historical.railways['dunhuang|yumen']?.condition === 61 /* 第1候補群で哈密分割・第2群で敦煌分割 */
    && restored.historical.railways['yumen|zhangye']?.condition === 61 && restored.historical.railways['zhangye|wuwei']?.condition === 61 && restored.historical.railways['wuwei|lanzhou']?.condition === 61 /* 第4段階Cで張掖分割・第2群で武威分割 */
    && restored.historical.railways['lashio|baoshan']?.condition === 67
    && restored.historical.railways['baoshan|dali']?.condition === 67 && restored.historical.railways['dali|kunming']?.condition === 79
    && restored.historical.railways['xian|baoji']?.condition === 71 && restored.historical.railways['baoji|hanzhong']?.condition === 71
    && restored.historical.railways['hanzhong|chongqing']?.condition === 71
    && restored.historical.railways['baoji|hanzhong']?.condition === 71
    && restored.historical.railways['hanzhong|chengdu']?.condition === 73
    && !restored.historical.railways['shanhaiguan|tianjin'] && !restored.historical.railways['nanchang|wuhan']
    && !restored.historical.railways['urumqi|lanzhou'] && !restored.historical.railways['lashio|dali'],
    `bases=${restored.bases.length} tangshan=${rMp('tangshan')}`);
  // 発見済み玉門油田の旧セーブ移転と新拠点海路の迂回比
  {
    const savedFound = JSON.parse(api.exportStrategicSaveData(st));
    savedFound.bases = savedFound.bases.filter((b) => !Object.keys(NEW10).includes(b.id));
    const lz = savedFound.bases.find((b) => b.id === 'lanzhou');
    lz.industry.oilField = 3; lz.industry.refinery = 1;
    lz.discoveredDepositIds = ['yumen_oil_field'];
    lz.resourceCaps = { ...(lz.resourceCaps || {}), oilField: 6 };
    const restoredFound = api.importStrategicSaveData(JSON.stringify(savedFound));
    const fById = new Map(restoredFound.bases.map((b) => [b.id, b]));
    const seaLen = (a, b) => { const pts = [[a.lat, a.lon], ...globalThis.SolomonSeaRoute.buildSeaWaypoints([a.lat, a.lon], [b.lat, b.lon])];
      let L = 0; for (let i = 1; i < pts.length; i++) L += globalThis.SolomonLogistics.calcNauticalMiles(pts[i-1][0], pts[i-1][1], pts[i][0], pts[i][1]); return L; };
    const pairs = [['xiamen','fuzhou'],['xiamen','hong_kong'],['lianyungang','shanghai'],['mokpo','busan'],['mokpo','incheon'],['miyako','naha'],['ishigaki','taipei']];
    const ratios = pairs.map(([x, y]) => { const a = byId.get(x), b = byId.get(y);
      const direct = globalThis.SolomonLogistics.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon);
      return Math.max(seaLen(a, b), seaLen(b, a)) / direct; });
    const savedAbnormal = JSON.parse(api.exportStrategicSaveData(st));
    savedAbnormal.bases.find((b) => b.id === 'yumen').discoveredDepositIds = ['yumen_oil_field'];
    savedAbnormal.facilityQueue = [...(savedAbnormal.facilityQueue || []),
      { id: 'stale_yumen_survey', kind: 'survey', baseId: 'lanzhou', baseShort: '蘭州', depositId: 'yumen_oil_field', daysLeft: 30, totalDays: 105 },
      { id: 'stale_beiping_coal', kind: 'facility', facilityKey: 'coalMine', baseId: 'beiping', baseShort: '北平', label: '炭鉱 Lv.3', targetLv: 3, daysLeft: 30, totalDays: 90 }];
    const restoredAbnormal = api.importStrategicSaveData(JSON.stringify(savedAbnormal));
    check('拠点拡充S2監査: 異常系セーブの残留キューが二重化・無言消費にならない',
      !restoredAbnormal.facilityQueue.some((q) => q.id === 'stale_yumen_survey')
      && restoredAbnormal.facilityQueue.find((q) => q.id === 'stale_beiping_coal')?.baseId === 'tangshan'
      && restoredAbnormal.facilityQueue.find((q) => q.id === 'stale_beiping_coal')?.targetLv === 4 /* 判断2: 唐山初期3Lv+1 */);
    check('拠点拡充S2監査: 発見済み玉門油田が実地へ移り新拠点海路が大迂回しない',
      fById.get('yumen').discoveredDepositIds.includes('yumen_oil_field')
      && !fById.get('lanzhou').discoveredDepositIds.includes('yumen_oil_field')
      && fById.get('yumen').industry.oilField === 3 && !fById.get('lanzhou').industry.oilField
      && fById.get('yumen').industry.refinery === 1 && !fById.get('lanzhou').industry.refinery
      && ratios.every((x) => x < 2.2), `ratios=${ratios.map((x) => x.toFixed(2)).join(',')}`);
  }
  // 平時の条約駐屯は敵対関係だけでは地上戦にならない（唐山追加で4拠点目になった同種欠陥）
  {
    const stPeace = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stPeace.rngSeed = 20261216;
    const ids = ['tangshan', 'beiping', 'tianjin', 'shanhaiguan'];
    const before = Object.fromEntries(ids.map((id) => [id,
      stPeace.bases.find((b) => b.id === id).groundUnits.reduce((a, u) => a + u.manpower, 0)]));
    const resPeace = api.processStrategicTurn(stPeace);
    check('拠点拡充S2監査: 平時の支那駐屯軍同居拠点で地上戦が始まらない',
      !globalThis.SolomonHistorical.isWarPair('JP', 'CN', stPeace)
      && ids.every((id) => { const b = stPeace.bases.find((x) => x.id === id);
        return b.owner === 'CN' && !b.groundBattle?.active
          && b.groundUnits.reduce((a, u) => a + u.manpower, 0) === before[id]; })
      && !(resPeace?.logs || []).some((l) => /唐山|北平|天津|山海関/.test(l) && /直接戦闘|砲撃・/.test(l)),
      JSON.stringify(before));
  }
  // 監査2: 旧セーブのinitialGarrison未定義・路線分割キュー・長江水運経路・福厦渡船
  {
    const savedLegacy = JSON.parse(api.exportStrategicSaveData(st));
    savedLegacy.bases.forEach((b) => (b.groundUnits || []).forEach((u) => { delete u.initialGarrison; }));
    savedLegacy.facilityQueue = [...(savedLegacy.facilityQueue || []),
      { id: 'legacy_rail_q', kind: 'railwayConstruction', constructionKind: 'upgrade', railwayId: 'nanjing|wuhan', baseId: 'nanjing', baseShort: '南京', targetBaseId: 'wuhan', label: '鉄道化: 南京—武漢', daysLeft: 30, totalDays: 90 }];
    const restoredLegacy = api.importStrategicSaveData(JSON.stringify(savedLegacy));
    const lById = new Map(restoredLegacy.bases.map((b) => [b.id, b]));
    const railQs = restoredLegacy.facilityQueue.filter((q) => q.id.startsWith('legacy_rail_q'));
    const waterPath = globalThis.SolomonStrategicTransport.findLandTransportPath(st, 'nanjing', 'wuhan', 'CN');
    check('拠点拡充S2監査2: 旧セーブ駐屯・分割キュー・水運経路・渡船要衝',
      ['tangshan','beiping','tianjin','shanhaiguan'].every((id) => lById.get(id).groundUnits.every((u) => u.initialGarrison === true))
      && railQs.length === 2 && railQs.every((q) => q.baseId === 'jiujiang' && /九江/.test(q.label))
      && waterPath?.nodeIds.join('>') === 'nanjing>jiujiang>wuhan' && waterPath.batchCapacity > 220
      && byId.get('fuzhou').landRoutes.find((r) => r.to === 'xiamen')?.chokepoint === 'ferry'
      && byId.get('fuzhou').landRoutes.find((r) => r.to === 'xiamen')?.capacity === 96,
      JSON.stringify({ railQs: railQs.map((q) => [q.railwayId, q.baseId, q.label]), water: waterPath?.nodeIds, batch: waterPath?.batchCapacity }));
  }
} catch (e) { check('拠点拡充第2段階10件回帰', false, e.stack); }


// 拠点拡充第3段階8件（321→329）回帰 2026-12-19
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const NEW8 = { adak: 'US', kiska: 'US', kodiak: 'US', thursday_island: 'AU',
    manokwari: 'NL', alice_springs: 'AU', qui_nhon: 'FR', ternate: 'NL' };
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const sumOwner = (owner, fn) => st.bases.filter((b) => b.owner === owner).reduce((a, b) => a + fn(b), 0);
  const ownerCount = (owner) => st.bases.filter((b) => b.owner === owner).length;
  check('拠点拡充S3: 8件が実在し1935年所有・tier3・港/飛行場が史実整合（375拠点）',
    st.bases.length === EXPECTED_BASE_COUNT && Object.entries(NEW8).every(([id, o]) => byId.get(id)?.owner === o && byId.get(id).tier === 3
      && !Object.values(byId.get(id).industry).some((v) => v > 0))
    && ownerCount('US') === 51 && ownerCount('AU') === 43 /* デンバー・エルパソ追加2027-01-01 */ && ownerCount('NL') === 28 && ownerCount('FR') === 15 /* 拠点追加第2段階 */
    && byId.get('adak').portLv === 1 && byId.get('adak').airbaseLv === 0 && mp('adak') === 0
    && byId.get('kiska').portLv === 1 && byId.get('kiska').airbaseLv === 0 && mp('kiska') === 0
    && byId.get('kodiak').portLv === 1 && byId.get('kodiak').airbaseLv === 0 && mp('kodiak') === 0 && byId.get('kodiak').lat < 58
    && byId.get('thursday_island').portLv === 1 && byId.get('thursday_island').airbaseLv === 1 && mp('thursday_island') === 50
    && byId.get('manokwari').portLv === 1 && byId.get('manokwari').airbaseLv === 0 && mp('manokwari') === 50
    && byId.get('alice_springs').portLv === 0 && byId.get('alice_springs').airbaseLv === 1 && mp('alice_springs') === 0
    && byId.get('alice_springs').routes.length === 0 && !byId.get('alice_springs').canLand
    && byId.get('qui_nhon').portLv === 2 && byId.get('qui_nhon').airbaseLv === 0 && mp('qui_nhon') === 500
    && byId.get('ternate').portLv === 2 && byId.get('ternate').airbaseLv === 0 && mp('ternate') === 100
    && byId.get('attu').name === 'アッツ島（アリューシャン西部）'
    && ['adak','kiska','kodiak','thursday_island','manokwari','qui_nhon','ternate'].every((id) => byId.get(id).canLand));
  check('拠点拡充S3: 守備・人口・工業の総量相殺と糧食真水の自給純増',
    mp('cairns') + mp('thursday_island') === 300 && mp('sorong') + mp('manokwari') === 150
    && mp('da_nang') + mp('qui_nhon') === 3500 && mp('ambon') + mp('ternate') === 1000
    && sumOwner('US', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 21050 /* デンバー800・エルパソ2,000 */
    && sumOwner('AU', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 33200
    && sumOwner('NL', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 26400
    && sumOwner('FR', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 25750
    && sumOwner('US', (b) => b.population) === 400 && sumOwner('AU', (b) => b.population) === 384 /* デンバー30万・エルパソ10万 */
    && sumOwner('NL', (b) => b.population) === 175 && sumOwner('FR', (b) => b.population) === 80
    && byId.get('da_nang').population + byId.get('qui_nhon').population === 4
    && byId.get('ambon').population + byId.get('ternate').population === 3
    && sumOwner('US', (b) => b.prodPerTurn.food) === 2702 && sumOwner('US', (b) => b.prodPerTurn.water) === 2467 /* 第4段階Cハウランド環礁自給+3/+2、拠点追加第1段階ノーム+8/+8、デンバー・エルパソ糧食+200・真水+170 */
    && sumOwner('AU', (b) => b.prodPerTurn.food) === 2233 && sumOwner('AU', (b) => b.prodPerTurn.water) === 1989
    && sumOwner('NL', (b) => b.prodPerTurn.food) === 878 && sumOwner('NL', (b) => b.prodPerTurn.water) === 823
    && sumOwner('FR', (b) => b.prodPerTurn.food) === 516 && sumOwner('FR', (b) => b.prodPerTurn.water) === 476
    && globalThis.SolomonHistorical.strategicScore(st, 'JP').total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */ /* 青葉・加古は改装前だが射出機装備済み（2026-12-24監査で是正） */);
  check('拠点拡充S3: 海路・陸路の分割と旧直通の廃止',
    byId.get('attu').routes.some((r) => r.to === 'shemya') && byId.get('shemya').routes.some((r) => r.to === 'kiska') && !byId.get('attu').routes.some((r) => r.to === 'kiska') && byId.get('kiska').routes.some((r) => r.to === 'adak') /* 第4段階Cでシェミヤ分割 */
    && byId.get('adak').routes.some((r) => r.to === 'dutch_harbor') && !byId.get('attu').routes.some((r) => r.to === 'dutch_harbor')
    && byId.get('dutch_harbor').routes.some((r) => r.to === 'cold_bay') && byId.get('cold_bay').routes.some((r) => r.to === 'kodiak')
    && byId.get('kodiak').routes.some((r) => r.to === 'sitka') && byId.get('sitka').routes.some((r) => r.to === 'seattle')
    && !byId.get('dutch_harbor').routes.some((r) => r.to === 'kodiak') && !byId.get('kodiak').routes.some((r) => r.to === 'seattle')
    && byId.get('merauke').routes.some((r) => r.to === 'thursday_island')
    && byId.get('thursday_island').routes.some((r) => r.to === 'port_moresby')
    && byId.get('thursday_island').routes.some((r) => r.to === 'cairns')
    && !byId.get('merauke').routes.some((r) => r.to === 'port_moresby')
    && byId.get('sorong').routes.some((r) => r.to === 'manokwari') && byId.get('manokwari').routes.some((r) => r.to === 'biak')
    && !byId.get('sorong').routes.some((r) => r.to === 'biak') && !byId.get('sorong').routes.some((r) => r.to === 'menado')
    && byId.get('ternate').routes.some((r) => r.to === 'morotai') && byId.get('ternate').routes.some((r) => r.to === 'menado')
    && byId.get('ternate').routes.some((r) => r.to === 'ambon') && byId.get('ternate').routes.some((r) => r.to === 'sorong')
    && byId.get('da_nang').routes.some((r) => r.to === 'qui_nhon') && byId.get('qui_nhon').routes.some((r) => r.to === 'cam_ranh')
    && !byId.get('da_nang').routes.some((r) => r.to === 'cam_ranh')
    && byId.get('da_nang').landRoutes.some((r) => r.to === 'qui_nhon' && r.openedYear === 1936 && r.gauge === 'metre')
    && byId.get('qui_nhon').landRoutes.some((r) => r.to === 'cam_ranh' && r.openedYear === 1936)
    && byId.get('adelaide').landRoutes.some((r) => r.to === 'alice_springs' && r.kind === 'railway' && r.gauge === 'narrow' && r.capacity === 140)
    && byId.get('alice_springs').landRoutes.some((r) => r.to === 'darwin' && r.kind === 'road' && r.openedYear === 1940 && r.capacity === 70)
    && !byId.get('darwin').routes.some((r) => r.to === 'alice_springs'));
  {
    // 補給接続: アリス南は1935年から、北連絡路は1940年開通後に容量70でダーウィンへ届く
    const transport = globalThis.SolomonStrategicTransport;
    const south = transport.findLandTransportPath(st, 'adelaide', 'alice_springs', 'AU');
    const north1935 = transport.findLandTransportPath(st, 'alice_springs', 'darwin', 'AU');
    const st1940 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st1940.eraYear = 1940;
    const north1940 = transport.findLandTransportPath(st1940, 'alice_springs', 'darwin', 'AU');
    check('拠点拡充S3: アリススプリングスの陸上補給（南1935年・北1940年開通ゲート）',
      south?.nodeIds.join('>') === 'adelaide>alice_springs' && south.batchCapacity > 0 && south.batchCapacity <= 180
      && north1935 === null
      && north1940?.nodeIds.join('>') === 'alice_springs>darwin' && north1940.batchCapacity > 0 && north1940.batchCapacity <= 90,
      JSON.stringify({ south: south?.batchCapacity, north: north1940?.batchCapacity }));
  }
  {
    // 使用権: 南部仏印進駐でクイニョンにも使用権が及び、要請仕組みの対象判定へ接続する
    const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stA.eraYear = 1941; stA.eraMonth = 12; stA.currentTurn = 850;
    globalThis.SolomonHistorical.applyDecision(stA, 'southern_indochina', true, []);
    const aById = new Map(stA.bases.map((b) => [b.id, b]));
    check('拠点拡充S3: 南部仏印進駐の使用権と要請対象判定にクイニョンが入る',
      aById.get('qui_nhon').accessOwner === 'JP'
      && globalThis.SolomonHistorical.allyBaseInScope(stA, 'FR', aById.get('qui_nhon'))
      && !globalThis.SolomonHistorical.allyBaseInScope(stA, 'FR', aById.get('vientiane')));
  }
  {
    // 作戦成立: 交戦下でキスカへ強襲上陸でき、内陸アリスへは上陸できない
    const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    globalThis.SolomonStrategicTrade.declareWar(stW, 'JP', 'US', []);
    const kiska = stW.bases.find((b) => b.id === 'kiska');
    const fleet = { id: 's3_landing', name: '上陸艦隊', short: '上陸艦隊', owner: 'JP', type: 'TP',
      lat: kiska.lat, lon: kiska.lon, ammoPct: 100, fuel: 9999, maxFuel: 9999, waypoints: [],
      ships: [{ name: 'tp_a', classKey: 'tp_transport' }, { name: 'tp_b', classKey: 'tp_transport' }],
      troopLoad: [{ id: 's3_troops', name: '上陸隊', owner: 'JP', category: 'infantry', manpower: 2000, orgPct: 100, equipment: {} }] };
    const r = globalThis.SolomonShips.executeAmphibiousLanding(fleet, kiska, 'day', 5, stW.factions, null, stW);
    const alice = stW.bases.find((b) => b.id === 'alice_springs');
    const fleet2 = { ...fleet, id: 's3_landing2', lat: alice.lat, lon: alice.lon,
      troopLoad: [{ id: 's3_troops2', name: '上陸隊', owner: 'JP', category: 'infantry', manpower: 2000, orgPct: 100, equipment: {} }] };
    const r2 = globalThis.SolomonShips.executeAmphibiousLanding(fleet2, alice, 'day', 5, stW.factions, null, stW);
    check('拠点拡充S3: キスカへ強襲上陸が成立し内陸アリスへは上陸できない',
      r.ok && kiska.groundUnits.some((u) => u.owner === 'JP') && !r2.ok,
      `kiska=${r.ok} alice=${r2.ok} ${r2.reason || ''}`);
  }
  {
    // スコア: 全8件占領でも拠点分+8に留まり閾値整合を崩さない
    const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const before = globalThis.SolomonHistorical.strategicScore(stS, 'JP');
    Object.keys(NEW8).forEach((id) => { stS.bases.find((b) => b.id === id).owner = 'JP'; });
    const after = globalThis.SolomonHistorical.strategicScore(stS, 'JP');
    check('拠点拡充S3: 日本初期スコア不変・全8件占領時の増分は拠点分+8',
      before.total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */ && after.parts.bases - before.parts.bases === 8 && after.total < after.victoryScore,
      `before=${before.total} after=${after.total}`);
  }
  {
    // ラベル: 短縮名は正式名方針の範囲で、最接近拠点との距離が既存最接近（木浦―光州32nm）を下回らない
    const shorts = { adak: 'アダック', kiska: 'キスカ', kodiak: 'コディアック', thursday_island: '木曜島',
      manokwari: 'マノクワリ', alice_springs: 'アリススプリングス', qui_nhon: 'クイニョン', ternate: 'テルナテ' };
    const nearest = Object.keys(NEW8).map((id) => {
      const b = byId.get(id);
      return Math.min(...st.bases.filter((x) => x.id !== id)
        .map((x) => globalThis.SolomonLogistics.calcNauticalMiles(b.lat, b.lon, x.lat, x.lon)));
    });
    check('拠点拡充S3: 地図ラベルと近接距離（最接近90nm以上）',
      Object.entries(shorts).every(([id, s]) => byId.get(id).short === s)
      && nearest.every((d) => d >= 90),
      `nearest=${nearest.map((d) => Math.round(d)).join(',')}`);
  }
  {
    // 新海路の迂回比（ゲート整理3クラスタ込みで全ペア2.2未満）
    const seaLen = (a, b) => { const pts = [[a.lat, a.lon], ...globalThis.SolomonSeaRoute.buildSeaWaypoints([a.lat, a.lon], [b.lat, b.lon])];
      let L = 0; for (let i = 1; i < pts.length; i++) L += globalThis.SolomonLogistics.calcNauticalMiles(pts[i-1][0], pts[i-1][1], pts[i][0], pts[i][1]); return L; };
    const pairs = [['attu','kiska'],['kiska','adak'],['adak','dutch_harbor'],['dutch_harbor','kodiak'],['kodiak','seattle'],
      ['merauke','thursday_island'],['thursday_island','port_moresby'],['thursday_island','cairns'],
      ['sorong','manokwari'],['manokwari','biak'],['ternate','morotai'],['ternate','menado'],['ternate','ambon'],['ternate','sorong'],
      ['da_nang','qui_nhon'],['qui_nhon','cam_ranh']];
    const ratios = pairs.map(([x, y]) => { const a = byId.get(x), b = byId.get(y);
      const direct = globalThis.SolomonLogistics.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon);
      return Math.max(seaLen(a, b), seaLen(b, a)) / direct; });
    check('拠点拡充S3: 新海路16ペアが大迂回しない（比2.2未満）',
      ratios.every((x) => x < 2.2), `ratios=${ratios.map((x) => x.toFixed(2)).join(',')}`);
  }
  // 旧セーブ（321拠点）補完: 8件除去＋旧集約守備・旧名称・旧直通路線・進駐済み使用権を持たせて復元する
  const savedOld = JSON.parse(api.exportStrategicSaveData(st));
  savedOld.bases = savedOld.bases.filter((b) => !Object.keys(NEW8).includes(b.id));
  const ob = (id) => savedOld.bases.find((b) => b.id === id);
  ob('cairns').groundUnits[0].manpower += 50;
  ob('sorong').groundUnits[0].manpower += 50;
  ob('da_nang').groundUnits[0].manpower += 500;
  ob('da_nang').population = 4; ob('da_nang').accessOwner = 'JP';
  ob('ambon').groundUnits[0].manpower += 100;
  ob('ambon').population = 3;
  ob('attu').name = 'アッツ島・キスカ島（アリューシャン）';
  savedOld.historical = savedOld.historical || {};
  savedOld.historical.flags = { ...(savedOld.historical.flags || {}), southernIndochina: true };
  savedOld.historical.railways = { ...(savedOld.historical.railways || {}),
    'da_nang|cam_ranh': { condition: 43, capacityMul: 1, doubleTrack: false, gauge: 'metre', kind: 'railway' } };
  const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  const rMp = (id) => (rById.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('拠点拡充S3: 旧セーブへ8件が補完され守備・名称・路線・使用権が純増なく移行する（v3維持）',
    restored.bases.length === EXPECTED_BASE_COUNT && restored.saveFormatVersion === 3
    && Object.keys(NEW8).every((id) => rById.has(id))
    && rMp('cairns') + rMp('thursday_island') === 300 && rMp('sorong') + rMp('manokwari') === 150
    && rMp('da_nang') + rMp('qui_nhon') === 3500 && rMp('ambon') + rMp('ternate') === 1000
    && rById.get('attu').name === 'アッツ島（アリューシャン西部）'
    && rById.get('da_nang').population === 2 && rById.get('qui_nhon').population === 2
    && rById.get('qui_nhon').accessOwner === 'JP'
    && restored.historical.railways['da_nang|qui_nhon']?.condition === 43
    && restored.historical.railways['qui_nhon|cam_ranh']?.condition === 43
    && !restored.historical.railways['da_nang|cam_ranh'],
    `bases=${restored.bases.length}`);
  {
    // 集約側占領済みの旧セーブでは新拠点も追随し、旧所有者の守備・使用権を復活させない
    const occ = JSON.parse(api.exportStrategicSaveData(st));
    occ.bases = occ.bases.filter((b) => !Object.keys(NEW8).includes(b.id));
    const dn = occ.bases.find((b) => b.id === 'da_nang');
    dn.owner = 'JP'; dn.accessOwner = 'JP';
    dn.groundUnits = [{ id: 'jp_da_nang', name: '日本軍 トゥーラン守備隊', owner: 'JP', category: 'infantry', manpower: 2000, orgPct: 100, equipment: {} }];
    occ.historical = occ.historical || {};
    occ.historical.flags = { ...(occ.historical.flags || {}), southernIndochina: true };
    const restoredOcc = api.importStrategicSaveData(JSON.stringify(occ));
    const oById = new Map(restoredOcc.bases.map((b) => [b.id, b]));
    check('拠点拡充S3: トゥーラン占領済み旧セーブでクイニョンが追随し守備・使用権が復活しない',
      oById.get('qui_nhon').owner === 'JP' && oById.get('qui_nhon').groundUnits.length === 0
      && !oById.get('qui_nhon').accessOwner);
  }

  {
    // 監査是正: 潜在上限が実上限（キスカ・テルナテ水上機専用、マノクワリ等Lv2止まり）
    check('拠点拡充S3監査: 新規8件の港・飛行場拡張上限が設計潜在値と一致する',
      byId.get('kiska').maxAirType === 'seaplane' && byId.get('kiska').maxAirbaseLv === 1 && byId.get('kiska').maxPortLv === 2
      && byId.get('ternate').maxAirType === 'seaplane' && byId.get('ternate').maxAirbaseLv === 1
      && byId.get('manokwari').maxAirbaseLv === 2 && byId.get('manokwari').maxPortLv === 2
      && byId.get('adak').maxAirbaseLv === 2 && byId.get('kodiak').maxPortLv === 2
      && byId.get('alice_springs').maxPortLv === 0 && byId.get('alice_springs').relayHub === true
      && byId.get('qui_nhon').maxAirbaseLv === 2 && byId.get('qui_nhon').maxPortLv === 3);
  }
  {
    // 監査是正: アリス中継で自動配分がダーウィンへ弾薬を届ける（1940年開通後）
    const stR = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stR.eraYear = 1940;
    const rId = new Map(stR.bases.map((b) => [b.id, b]));
    rId.get('darwin').ammo = 0; rId.get('alice_springs').ammo = 0; rId.get('adelaide').ammo = 5000;
    for (let i = 0; i < 4; i++) { stR.currentTurn++; globalThis.SolomonStrategicTransport.processRailwayNetworkDistribution(stR); }
    check('拠点拡充S3監査: アリス中継の自動配分でダーウィンへ弾薬が届く',
      rId.get('darwin').ammo > 0, `darwin=${rId.get('darwin').ammo} alice=${rId.get('alice_springs').ammo}`);
  }
  {
    // 監査是正: 改竄値クランプ・南部進駐フラグなしでは使用権を継承しない
    const tam = JSON.parse(api.exportStrategicSaveData(st));
    const tq = tam.bases.find((b) => b.id === 'qui_nhon');
    Object.assign(tq, { owner: 'XX', accessOwner: 'JP', portLv: 99, airbaseLv: 99, isDockyard: true,
      fortLevel: 99, minefields: 99, security: 9999, lat: 89, lon: 999, food: 1e12,
      industry: { militaryFactory: 99 }, airUnits: { zero_21: 99999 }, groundUnits: { bad: 1 } });
    tam.historical = tam.historical || {}; tam.historical.flags = {};
    const tamRestored = api.importStrategicSaveData(JSON.stringify(tam));
    const tq2 = tamRestored.bases.find((b) => b.id === 'qui_nhon');
    const noFlag = JSON.parse(api.exportStrategicSaveData(st));
    noFlag.bases = noFlag.bases.filter((b) => b.id !== 'qui_nhon');
    noFlag.bases.find((b) => b.id === 'da_nang').accessOwner = 'JP';
    noFlag.historical = noFlag.historical || {}; noFlag.historical.flags = {};
    const noFlagRestored = api.importStrategicSaveData(JSON.stringify(noFlag));
    check('拠点拡充S3監査: 改竄値がクランプされ進駐フラグなしでは使用権を継承しない',
      tq2.owner === 'FR' && tq2.portLv <= 3 && tq2.airbaseLv <= 2 && !tq2.isDockyard
      && tq2.fortLevel <= 5 && tq2.minefields <= 10 && tq2.security <= 100
      && Math.abs(tq2.lat - 13.77) < 0.01 && tq2.food <= 100000 && Array.isArray(tq2.groundUnits)
      && !noFlagRestored.bases.find((b) => b.id === 'qui_nhon').accessOwner);
  }
} catch (e) { check('拠点拡充第3段階8件回帰', false, e.stack); }

// ディリ後追い（329→330、NEUTRAL＋イベント連動）回帰 2026-12-19
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const dili = byId.get('dili');
  const mp = (b) => (b.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('ディリ: 345拠点・NEUTRAL・tier3・1935年港1飛行場0守備0・上限港2飛行場1',
    st.bases.length === EXPECTED_BASE_COUNT && dili.owner === 'NEUTRAL' && dili.tier === 3
    && dili.portLv === 1 && dili.airbaseLv === 0 && mp(dili) === 0
    && dili.maxPortLv === 2 && dili.maxAirbaseLv === 1 && dili.canLand
    && dili.short === 'ディリ' && dili.name.includes('ポルトガル領ティモール')
    && !Object.values(dili.industry).some((v) => v > 0)
    && st.bases.filter((b) => b.owner === 'NEUTRAL').length === 8 /* 拠点追加第2段階でカブール追加 */
    && globalThis.SolomonHistorical.strategicScore(st, 'JP').total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */ /* 青葉・加古は改装前だが射出機装備済み（2026-12-24監査で是正） */);
  check('ディリ: クパン・ダーウィン・アンボンと海路接続しラベル近接は152nm級',
    ['kupang', 'darwin', 'ambon'].every((id) => dili.routes.some((r) => r.to === id)
      && byId.get(id).routes.some((r) => r.to === 'dili'))
    && Math.min(...st.bases.filter((x) => x.id !== 'dili')
      .map((x) => globalThis.SolomonLogistics.calcNauticalMiles(dili.lat, dili.lon, x.lat, x.lon))) >= 140);
  {
    // 小スンダ北側ゲート: クパン―スラバヤとバリクパパン―ダーウィンの大迂回が縮む
    const seaLen = (a, b) => { const pts = [[a.lat, a.lon], ...globalThis.SolomonSeaRoute.buildSeaWaypoints([a.lat, a.lon], [b.lat, b.lon])];
      let L = 0; for (let i = 1; i < pts.length; i++) L += globalThis.SolomonLogistics.calcNauticalMiles(pts[i-1][0], pts[i-1][1], pts[i][0], pts[i][1]); return L; };
    const pairs = [['kupang', 'dili'], ['dili', 'darwin'], ['dili', 'ambon'], ['kupang', 'soerabaja'], ['balikpapan', 'darwin']];
    const lens = pairs.map(([x, y]) => Math.round(Math.max(seaLen(byId.get(x), byId.get(y)), seaLen(byId.get(y), byId.get(x)))));
    check('ディリ: 小スンダ北側ゲートで実経路が短縮される（クパン―スラバヤ900nm未満）',
      lens[0] < 200 && lens[1] < 500 && lens[2] < 380 && lens[3] < 900 && lens[4] < 1350,
      `lens=${lens.join(',')}`);
  }
  {
    // 連合軍進駐イベント: 交戦＋南部仏印進駐で発火し、単発で守備400・飛行場1
    const stE = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stE.eraYear = 1941; stE.eraMonth = 12; stE.currentTurn = 850;
    const hist = globalThis.SolomonHistorical;
    hist.applyDecision(stE, 'southern_indochina', true, []);
    const logs = [];
    hist.processHistoricalSystems(stE, { year: 1941, month: 12 }, logs);
    const dE = stE.bases.find((b) => b.id === 'dili');
    const men1 = mp(dE);
    hist.processHistoricalSystems(stE, { year: 1942, month: 1 }, []);
    check('ディリ: 1941年12月に連合軍進駐が発火し単発（AU・守備400・飛行場1）',
      dE.owner === 'AU' && men1 === 400 && mp(dE) === 400 && dE.airbaseLv === 1
      && stE.historical.flags.diliAlliedOccupation === true
      && logs.some((l) => l.includes('ディリ進駐')),
      `owner=${dE.owner} men=${men1}/${mp(dE)} air=${dE.airbaseLv}`);
  }
  {
    // 回避経路: 南部仏印を見送り交戦もなければ発火しない。1943年以降は失効する
    const stN = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stN.eraYear = 1941; stN.eraMonth = 12; stN.currentTurn = 850;
    const hist = globalThis.SolomonHistorical;
    hist.processHistoricalSystems(stN, { year: 1941, month: 12 }, []);
    const dN = stN.bases.find((b) => b.id === 'dili');
    const stillNeutral = dN.owner === 'NEUTRAL' && mp(dN) === 0;
    hist.processHistoricalSystems(stN, { year: 1943, month: 1 }, []);
    check('ディリ: 交戦・南方進出がなければ進駐せず1943年で失効する',
      stillNeutral && dN.owner === 'NEUTRAL'
      && stN.historical.timelineDone.dili_allied_occupation1941 === true);
  }
  {
    // 中立侵犯: 開戦前の占領で関係悪化と禁輸、ログが出る
    const stV = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const hist = globalThis.SolomonHistorical;
    hist.ensureHistoricalSystems(stV);
    const before = ['US', 'UK', 'AU', 'NL'].map((x) => hist.relationValue(stV, x));
    const dV = stV.bases.find((b) => b.id === 'dili');
    dV.groundUnits = [{ id: 'jp_dili', name: '日本軍 ディリ上陸隊', owner: 'JP', category: 'infantry', manpower: 1000, orgPct: 100, equipment: {} }];
    const logs = [];
    globalThis.SolomonLogistics.captureBase(dV, 'JP', stV, logs);
    const after = ['US', 'UK', 'AU', 'NL'].map((x) => hist.relationValue(stV, x));
    check('ディリ: 開戦前占領は中立侵犯ペナルティ（関係-20・禁輸Lv1以上）',
      dV.owner === 'JP' && stV.historical.flags.diliNeutralViolation === true
      && after.every((v, i) => v === before[i] - 20)
      && ['US', 'UK', 'AU', 'NL'].every((x) => (stV.historical.embargo[x] || 0) >= 1)
      && logs.some((l) => l.includes('中立侵犯')),
      `before=${before} after=${after}`);
  }
  {
    // 旧セーブ（329拠点）補完: ディリがNEUTRALで補完され、クパン占領済みなら追随する
    const savedOld = JSON.parse(api.exportStrategicSaveData(st));
    savedOld.bases = savedOld.bases.filter((b) => b.id !== 'dili');
    const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
    const rDili = restored.bases.find((b) => b.id === 'dili');
    const occ = JSON.parse(api.exportStrategicSaveData(st));
    occ.bases = occ.bases.filter((b) => b.id !== 'dili');
    const kup = occ.bases.find((b) => b.id === 'kupang');
    kup.owner = 'JP';
    kup.groundUnits = [{ id: 'jp_kupang', name: '日本軍 クパン守備隊', owner: 'JP', category: 'infantry', manpower: 1500, orgPct: 100, equipment: {} }];
    const restoredOcc = api.importStrategicSaveData(JSON.stringify(occ));
    const oDili = restoredOcc.bases.find((b) => b.id === 'dili');
    check('ディリ: 旧セーブへ補完され所有追随が正しい（v3維持）',
      restored.bases.length === EXPECTED_BASE_COUNT && restored.saveFormatVersion === 3
      && rDili.owner === 'NEUTRAL' && mp(rDili) === 0
      && oDili.owner === 'JP' && mp(oDili) === 0,
      `restored=${restored.bases.length}/${rDili.owner} occ=${oDili.owner}`);
  }
  {
    // 改竄クランプ: 所有者・施設Lv・座標が現行定義へ寄る
    const tam = JSON.parse(api.exportStrategicSaveData(st));
    const td = tam.bases.find((b) => b.id === 'dili');
    Object.assign(td, { owner: 'XX', accessOwner: 'JP', portLv: 99, airbaseLv: 99, lat: 89, lon: 999, food: 1e12, groundUnits: { bad: 1 } });
    const tamRestored = api.importStrategicSaveData(JSON.stringify(tam));
    const td2 = tamRestored.bases.find((b) => b.id === 'dili');
    check('ディリ: 改竄値がクランプされる（中立ディリのaccessOwnerは削除）',
      td2.owner === 'NEUTRAL' && !td2.accessOwner && td2.portLv <= 2 && td2.airbaseLv <= 1
      && Math.abs(td2.lat - (-8.56)) < 0.01 && td2.food <= 100000 && Array.isArray(td2.groundUnits));
  }

  {
    // 監査修正: 1国交戦では免除されず、全3国交戦後は抗議ログのみ
    const hist = globalThis.SolomonHistorical;
    const mkCapture = (wars) => {
      const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      hist.ensureHistoricalSystems(stC);
      wars.forEach((x) => hist.setPair(stC, 'JP', x, { war: true, alignment: 'hostile' }));
      const before = ['US', 'UK', 'AU', 'NL'].map((x) => hist.relationValue(stC, x));
      const embBefore = { ...stC.historical.embargo };
      const dC = stC.bases.find((b) => b.id === 'dili');
      dC.groundUnits = [{ id: 'jp_dili2', name: '日本軍 ディリ上陸隊', owner: 'JP', category: 'infantry', manpower: 1000, orgPct: 100, equipment: {} }];
      const logs = [];
      globalThis.SolomonLogistics.captureBase(dC, 'JP', stC, logs);
      return { stC, before, embBefore, logs };
    };
    const one = mkCapture(['UK']);
    check('ディリ監査: 英1国交戦だけでは中立侵犯が免除されない',
      one.stC.historical.flags.diliNeutralViolation === true
      && ['US', 'UK', 'AU', 'NL'].every((x) => (one.stC.historical.embargo[x] || 0) >= 1)
      && one.logs.some((l) => l.includes('中立侵犯')));
    const all = mkCapture(['UK', 'AU', 'NL']);
    const afterAll = ['US', 'UK', 'AU', 'NL'].map((x) => hist.relationValue(all.stC, x));
    check('ディリ監査: 英豪蘭全交戦後の占領はポルトガル抗議ログのみ（ペナルティなし）',
      !all.stC.historical.flags.diliNeutralViolation
      && all.stC.historical.flags.diliPortugalProtest === true
      && afterAll.every((v, i) => v === all.before[i])
      && ['US', 'UK', 'AU', 'NL'].every((x) => (all.stC.historical.embargo[x] || 0) === (all.embBefore[x] || 0))
      && all.logs.some((l) => l.includes('ポルトガル抗議')));
  }
  {
    // 監査修正: 守備定員膨張なし・備蓄不足減員・既存部隊との合計調整・日本部隊時は保留
    const hist = globalThis.SolomonHistorical;
    const mkEvent = (setup) => {
      const stE2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      stE2.eraYear = 1941; stE2.eraMonth = 12; stE2.currentTurn = 850;
      hist.ensureHistoricalSystems(stE2);
      ['AU', 'NL'].forEach((x) => hist.setPair(stE2, 'JP', x, { war: true, alignment: 'hostile' }));
      stE2.bases.find((b) => b.id === 'jakarta').owner = 'JP'; // 南方リスト追加分のみで発火
      stE2.bases.find((b) => b.id === 'kupang').owner = 'JP'; // 足場はダーウィンのみ
      setup?.(stE2, stE2.bases.find((b) => b.id === 'dili'));
      const logs = [];
      hist.processHistoricalSystems(stE2, { year: 1941, month: 12 }, logs);
      return { stE2, d: stE2.bases.find((b) => b.id === 'dili'), logs };
    };
    const full = mkEvent();
    const sparrow = full.d.groundUnits.find((u) => u.id === 'au_dili_sparrow_force');
    full.stE2.eraYear = 1945; full.stE2.eraMonth = 6;
    hist.processGarrisonGrowth(full.stE2, []);
    check('ディリ監査: 豪蘭交戦＋ジャカルタ占領＋ダーウィン足場で発火し定員は膨張しない',
      full.d.owner === 'AU' && sparrow && sparrow.manpower === 400
      && sparrow.initialGarrison === false && sparrow.establishment === 400
      && sparrow.name.includes('スパロー・フォース分遣隊')
      && full.logs.some((l) => l.includes('日本軍に使われれば') && l.includes('抗議')));
    const short = mkEvent((stE2, d) => {
      stE2.historical.mobilization.AU.manpower = 100;
      d.groundUnits = [{ id: 'nl_dili', name: '蘭印軍分遣隊', owner: 'NL', category: 'infantry', manpower: 50, orgPct: 90, equipment: {}, initialGarrison: false }];
    });
    check('ディリ監査: 備蓄不足時は減員編成し非AU部隊を削除しない',
      short.d.owner === 'AU' && mp(short.d) === 150
      && short.d.groundUnits.some((u) => u.id === 'nl_dili' && u.manpower === 50));
    const existing = mkEvent((stE2, d) => {
      d.groundUnits = [{ id: 'au_existing', name: '豪州軍 既存部隊', owner: 'AU', category: 'infantry', manpower: 300, establishment: 300, orgPct: 90, equipment: {}, initialGarrison: false }];
    });
    check('ディリ監査: AU既存部隊があれば合計400名目安に調整する',
      existing.d.owner === 'AU' && mp(existing.d) === 400);
    const jpHeld = mkEvent((stE2, d) => {
      d.groundUnits = [{ id: 'jp_present', name: '日本軍 先遣隊', owner: 'JP', category: 'infantry', manpower: 200, orgPct: 90, equipment: {}, initialGarrison: false }];
    });
    check('ディリ監査: 日本部隊がいる場合は進駐を保留し部隊を削除しない',
      jpHeld.d.owner === 'NEUTRAL' && jpHeld.d.groundUnits.some((u) => u.id === 'jp_present' && u.manpower === 200)
      && !jpHeld.stE2.historical.timelineDone.dili_allied_occupation1941);
    // 足場喪失→奪還で発火
    const lost = mkEvent((stE2) => { stE2.bases.find((b) => b.id === 'darwin').owner = 'JP'; });
    const heldNeutral = lost.d.owner === 'NEUTRAL';
    lost.stE2.bases.find((b) => b.id === 'darwin').owner = 'AU';
    hist.processHistoricalSystems(lost.stE2, { year: 1942, month: 2 }, []);
    check('ディリ監査: 足場喪失では発火せず奪還後に発火する',
      heldNeutral && lost.d.owner === 'AU' && mp(lost.d) === 400);
  }
  {
    // 監査修正: 旧セーブの汎用反転でクパン追随が上書きされない／クパンAUは進駐済み扱い
    const mkOld = (eraYear, kupangOwner, others = {}) => {
      const saved = JSON.parse(api.exportStrategicSaveData(st));
      saved.eraYear = eraYear; saved.eraMonth = 6;
      saved.bases = saved.bases.filter((b) => b.id !== 'dili');
      saved.bases.find((b) => b.id === 'kupang').owner = kupangOwner;
      Object.entries(others).forEach(([id, owner]) => { saved.bases.find((b) => b.id === id).owner = owner; });
      const restored2 = api.importStrategicSaveData(JSON.stringify(saved));
      return { restored2, d: restored2.bases.find((b) => b.id === 'dili') };
    };
    const flipped = mkOld(1942, 'JP', { darwin: 'AU', ambon: 'AU' });
    const auDone = mkOld(1942, 'AU');
    const expired = mkOld(1943, 'NL');
    check('ディリ監査: 旧セーブ反転・クパンAU進駐済み・1943年失効が妥当',
      flipped.d.owner === 'JP'
      && auDone.d.owner === 'AU' && auDone.d.airbaseLv === 1 && mp(auDone.d) === 400
      && auDone.d.name.includes('連合軍進駐')
      && auDone.restored2.historical?.flags?.diliAlliedOccupation === true
      && expired.d.owner === 'NEUTRAL'
      && expired.restored2.historical?.timelineDone?.dili_allied_occupation1941 === true,
      `flip=${flipped.d.owner} au=${auDone.d.owner}/${mp(auDone.d)} exp=${expired.d.owner}`);
    const d41 = world.createStrategicBases('long_1941_12_07').find((b) => b.id === 'dili'); // 1941年シナリオは準備中のため拠点生成で確認
    check('ディリ監査: 1941年シナリオは飛行場Lv1既設・NEUTRAL',
      d41.owner === 'NEUTRAL' && d41.airbaseLv === 1 && d41.portLv === 1);
  }
} catch (e) { check('ディリ後追い回帰', false, e.stack); }

// コロンバンガラ後追い（330→331、推し案A: 正式名ラベル・ヴィラ実地座標）回帰 2026-12-19
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const kolo = byId.get('kolombangara');
  const mp = (b) => (b.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('コロンバンガラ: 345拠点・UK・tier3・1935年港1飛行場0守備0・上限港1飛行場1',
    st.bases.length === EXPECTED_BASE_COUNT && kolo.owner === 'UK' && kolo.tier === 3
    && kolo.portLv === 1 && kolo.airbaseLv === 0 && mp(kolo) === 0
    && kolo.maxPortLv === 1 && kolo.maxAirbaseLv === 1 && kolo.canLand
    && kolo.short === 'コロンバンガラ' && kolo.name === 'コロンバンガラ島・ヴィラ（英領ソロモン）'
    && kolo.lat === -8.13 && kolo.lon === 157.14 && kolo.population === 0
    && !Object.values(kolo.industry).some((v) => v > 0)
    && kolo.prodPerTurn.food === 8 && kolo.prodPerTurn.water === 8
    && kolo.prodPerTurn.cement === 0 && kolo.prodPerTurn.fuel === 0
    && globalThis.SolomonHistorical.strategicScore(st, 'JP').total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */ /* 青葉・加古は改装前だが射出機装備済み（2026-12-24監査で是正） */);
  const dist = (a, b) => globalThis.SolomonLogistics.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon);
  const ng = byId.get('new_georgia'), vella = byId.get('vella_lavella');
  check('コロンバンガラ: ニュージョージア・ベララベラと海路接続し直通は分割廃止される',
    ['new_georgia', 'vella_lavella'].every((id) => kolo.routes.some((r) => r.to === id)
      && byId.get(id).routes.some((r) => r.to === 'kolombangara'))
    && !vella.routes.some((r) => r.to === 'new_georgia')
    && !ng.routes.some((r) => r.to === 'vella_lavella')
    && dist(kolo, ng) > 12 && dist(kolo, ng) < 17
    && dist(kolo, vella) > 35 && dist(kolo, vella) < 43,
    `ng=${dist(kolo, ng).toFixed(1)} vella=${dist(kolo, vella).toFixed(1)}`);
  // ラベル配置: 詳細倍率で正式名・ニュージョージア・ベララベラが脱落しない（試作合格の固定）
  {
    const smap = globalThis.SolomonStrategicMap;
    const texts = [];
    const mockCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '',
      save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, stroke() {}, fill() {},
      clearRect() {}, fillRect() {}, strokeRect() {}, setLineDash() {}, clip() {}, translate() {},
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
      arc() {}, ellipse() {}, rect() {}, measureText: (t) => ({ width: String(t).length * 9.5 }), // 実フォント相当（監査: 8px固定は実幅より狭く脱落を見逃す）
      fillText: (t) => texts.push(String(t)) };
    const drawAt = (scale, w, h) => {
      texts.length = 0;
      smap.focusGeo(kolo.lat, kolo.lon, scale, w, h);
      smap.drawStrategicMap(mockCtx, w, h, { bases: st.bases, fleets: st.fleets, factions: st.factions,
        autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
        eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
        mapLayers: {}, currentTurn: 1, tradeContracts: st.tradeContracts, historical: st.historical, airFlights: [], combatMarkers: [] });
      return [...texts];
    };
    check('コロンバンガラ: 詳細倍率で正式名ラベルが近接拠点と共に脱落しない',
      [[10.5, 900, 400], [16, 900, 400], [10.5, 800, 360]].every(([scale, w, h]) => {
        const t = drawAt(scale, w, h);
        return ['コロンバンガラ', 'ニュージョージア', 'ベララベラ'].every((n) => t.some((x) => x.startsWith(n)));
      }));
    smap.focusGeo(kolo.lat, kolo.lon, 10.5, 900, 400);
    const nodes = smap.computeBaseScreenNodes(st.bases, 900, 400, { playerSide: 'JP' });
    const kn = nodes.find((n) => n.base.id === 'kolombangara');
    const nn = nodes.find((n) => n.base.id === 'new_georgia');
    check('コロンバンガラ: 散らし配置でマーカーが分離し当たり判定が一致する',
      kn && nn && Math.hypot(kn.x - nn.x, kn.y - nn.y) >= 18
      && smap.findHitUnit(kn.x, kn.y, 900, 400, st.bases, st.fleets, 'JP', 1935, 1)?.item?.id === 'kolombangara'
      && smap.findHitUnit(nn.x, nn.y, 900, 400, st.bases, st.fleets, 'JP', 1935, 1)?.item?.id === 'new_georgia');
  }
  // 旧セーブ補完: 集約側ニュージョージアへ再同期し、占領済みなら所有追随（守備は復活させない）
  {
    const savedOld = JSON.parse(api.exportStrategicSaveData(st));
    savedOld.bases = savedOld.bases.filter((b) => b.id !== 'kolombangara');
    const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
    const rKolo = restored.bases.find((b) => b.id === 'kolombangara');
    const stWar = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    globalThis.SolomonHistorical.setPair(stWar, 'JP', 'US', { alignment: 'hostile', war: true });
    const occ = JSON.parse(api.exportStrategicSaveData(stWar));
    occ.eraYear = 1943; occ.eraMonth = 8;
    occ.bases = occ.bases.filter((b) => b.id !== 'kolombangara');
    occ.bases.find((b) => b.id === 'new_georgia').owner = 'JP';
    const restoredOcc = api.importStrategicSaveData(JSON.stringify(occ));
    const oKolo = restoredOcc.bases.find((b) => b.id === 'kolombangara');
    check('コロンバンガラ: 旧セーブへ補完され所有追随が正しい（v3維持）',
      restored.bases.length === EXPECTED_BASE_COUNT && restored.saveFormatVersion === 3
      && rKolo.owner === 'UK' && mp(rKolo) === 0
      && oKolo.owner === 'JP' && mp(oKolo) === 0,
      `restored=${restored.bases.length}/${rKolo.owner} occ=${oKolo.owner}`);
  }
  // 改竄クランプ: 港・飛行場Lvは拠点別上限へ寄る
  {
    const tam = JSON.parse(api.exportStrategicSaveData(st));
    const tk = tam.bases.find((b) => b.id === 'kolombangara');
    tk.portLv = 99; tk.airbaseLv = 99; tk.maxPortLv = 99; tk.maxAirbaseLv = 99;
    const tamRestored = api.importStrategicSaveData(JSON.stringify(tam));
    const tk2 = tamRestored.bases.find((b) => b.id === 'kolombangara');
    check('コロンバンガラ: 改竄した港・飛行場Lvが上限へクランプされる',
      tk2.portLv <= 1 && tk2.airbaseLv <= 1 && tk2.maxPortLv === 1 && tk2.maxAirbaseLv === 1,
      `port=${tk2.portLv}/${tk2.maxPortLv} air=${tk2.airbaseLv}/${tk2.maxAirbaseLv}`);
  }
  const bases41 = world.createStrategicBases('long_1941_12_07');
  const k41 = bases41.find((b) => b.id === 'kolombangara');
  check('コロンバンガラ: 1941年シナリオは飛行場未設営・UK・港1',
    k41.owner === 'UK' && k41.airbaseLv === 0 && k41.portLv === 1);
  // 監査回帰: 1941年の英領ソロモン中部は無守備・飛行場未設営（汎用プリセットで守備1,000名が湧かない）
  check('コロンバンガラ監査: 1941年のコロンバンガラ・ニュージョージア・ベララベラは無守備・飛行場0',
    ['kolombangara', 'new_georgia', 'vella_lavella'].every((id) => {
      const b = bases41.find((x) => x.id === id);
      return b && mp(b) === 0 && b.airbaseLv === 0 && b.portLv === 1;
    }));
  // 監査回帰: コロンバンガラ―ベララベラ海路が島を横断しない（南回りゲート経由・陸上連続は島中央への接近分のみ）
  {
    const sr = globalThis.SolomonSeaRoute;
    const wp = [[kolo.lat, kolo.lon], ...sr.buildSeaWaypoints([kolo.lat, kolo.lon], [vella.lat, vella.lon])];
    let maxRun = 0, len = 0;
    for (let i = 1; i < wp.length; i++) {
      const a = wp[i - 1], b = wp[i], dLat = b[0] - a[0], dl = b[1] - a[1], L = Math.hypot(dLat, dl);
      len += L * 60; let run = 0; const steps = Math.ceil(L / 0.004);
      for (let j = 1; j < steps; j++) { const t = j / steps;
        if (i === 1 && L * t * 60 <= 3) { run = 0; continue; } // 両端3nmは港・島中央への接近分として除外
        if (i === wp.length - 1 && L * (1 - t) * 60 <= 3) { run = 0; continue; }
        if (sr.isLand(a[0] + dLat * t, a[1] + dl * t)) { run += L / steps * 60; maxRun = Math.max(maxRun, run); } else run = 0; }
    }
    check('コロンバンガラ監査: ベララベラ海路は島横断直行にならない',
      wp.length > 2 && maxRun < 8 && len > 35 && len < 75 /* 島影補完2026-12-26で経路短縮 */, `wp=${wp.length} len=${Math.round(len)} maxLand=${maxRun.toFixed(1)}`);
  }
  // 監査回帰: 改竄したmaxStock・工業・埋蔵上限・未知機種で在庫・産出を膨らませられない（全拠点共通）
  {
    const tam2 = JSON.parse(api.exportStrategicSaveData(st));
    const t2 = tam2.bases.find((b) => b.id === 'kolombangara');
    t2.food = 1e9; t2.maxStock = { food: 1e9 }; t2.industry = { oilField: 99, steelWorks: 99, cementPlant: 99 };
    t2.resourceCaps = { oilField: 99 }; t2.airUnits = { unknown_plane_xyz: 2000 };
    t2.groundUnits = Array.from({ length: 50 }, (_, i) => ({ id: `tam${i}`, owner: 'UK', manpower: 200000, equipment: {} }));
    const r2 = api.importStrategicSaveData(JSON.stringify(tam2)).bases.find((b) => b.id === 'kolombangara');
    check('コロンバンガラ監査: 改竄maxStock・工業・埋蔵上限・未知機種・部隊数がクランプされる',
      r2.food <= 20000 && (r2.industry.oilField || 0) <= 1 && r2.industry.steelWorks <= 8
      && r2.industry.cementPlant <= 8 && (r2.resourceCaps.oilField || 0) <= 1
      && !r2.airUnits.unknown_plane_xyz && r2.groundUnits.length <= 50
      && r2.groundUnits.every((u) => u.manpower <= 100000),
      `food=${r2.food} oil=${r2.industry.oilField} steel=${r2.industry.steelWorks} units=${r2.groundUnits.length}`);
    const tam3 = JSON.parse(api.exportStrategicSaveData(st));
    const t3 = tam3.bases.find((b) => b.id === 'kolombangara');
    t3.maxStock = 'broken'; t3.prodPerTurn = 'broken'; t3.resourceCaps = 'broken';
    const r3 = api.importStrategicSaveData(JSON.stringify(tam3)).bases.find((b) => b.id === 'kolombangara');
    check('コロンバンガラ監査: 型違いコンテナが正本値へ復元される',
      typeof r3.maxStock === 'object' && typeof r3.prodPerTurn === 'object'
      && r3.prodPerTurn.food === 8 && r3.maxStock.food > 0);
  }
  // 監査回帰: wiki拠点数と実拠点数が一致する（次回追加時の更新漏れ検出）
  check('コロンバンガラ監査: wikiの拠点数表示が実拠点数と一致する',
    (globalThis.SolomonWiki?.ENTRIES || []).some((e) => JSON.stringify(e).includes(`${st.bases.length}拠点`)));
} catch (e) { check('コロンバンガラ後追い回帰', false, e.stack); }

// 残りゲート4クラスタ地図整理（NZ・フィリピン・ビルマ沿岸・福建沿岸）回帰 2026-12-19
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const seaLen = (a, b) => { const pts = [[a.lat, a.lon], ...globalThis.SolomonSeaRoute.buildSeaWaypoints([a.lat, a.lon], [b.lat, b.lon])];
    let L = 0; for (let i = 1; i < pts.length; i++) L += globalThis.SolomonLogistics.calcNauticalMiles(pts[i-1][0], pts[i-1][1], pts[i][0], pts[i][1]); return L; };
  const pairLen = (x, y) => Math.max(seaLen(byId.get(x), byId.get(y)), seaLen(byId.get(y), byId.get(x)));
  const nz = [pairLen('melbourne', 'wellington'), pairLen('auckland', 'christchurch'), pairLen('auckland', 'wellington')];
  // 監査是正: オークランドはワイテマタ港（東岸）起点。西岸マヌカウ経由の地峡横切りはしない。
  // 2026-12-22に北島粗リング除去＋ランギトト水道アプローチ＋NZ東岸コリドーで
  // ウェリントン約684nm・クライストチャーチ約783nm（監査前は地峡横切り西岸回り733nm）。
  check('地図整理NZ: メルボルン―ウェリントンの大迂回が解消しオークランドは東岸回りになる',
    nz[0] < 1600 && nz[1] > 600 && nz[1] < 850 && nz[2] > 500 && nz[2] < 720, `lens=${nz.map((v) => Math.round(v)).join(',')}`);
  const ph = [pairLen('legazpi', 'manila'), pairLen('cebu', 'iloilo'), pairLen('cebu', 'manila'), pairLen('lingayen', 'manila')];
  check('地図整理フィリピン: サンベルナルジノ・タニョン経由で実経路が短縮される',
    ph[0] < 470 && ph[1] < 260 && ph[2] < 500 && ph[3] < 260, `lens=${ph.map((v) => Math.round(v)).join(',')}`);
  const bm = [pairLen('akyab', 'rangoon'), pairLen('rangoon', 'calcutta'), pairLen('rangoon', 'bangkok'), pairLen('rangoon', 'singapore')];
  check('地図整理ビルマ: デルタ沖合アプローチでアキャブ・カルカッタ・バンコク方面が短縮される',
    bm[0] < 520 && bm[1] < 780 && bm[2] < 2050 && bm[3] < 1180, `lens=${bm.map((v) => Math.round(v)).join(',')}`);
  const fj = [pairLen('hangzhou', 'fuzhou'), pairLen('hangzhou', 'wenzhou'), pairLen('fuzhou', 'xiamen')];
  check('地図整理福建: 杭州湾アプローチと沿岸ゲートで実経路が短縮される',
    fj[0] < 470 && fj[1] < 310 && fj[2] < 220, `lens=${fj.map((v) => Math.round(v)).join(',')}`);
  // 接続性と旧セーブ互換: 拠点追加なし・海路ペア数不変・セーブ往復でv3維持
  const pairSet = new Set();
  st.bases.forEach((b) => (b.routes || []).forEach((r) => pairSet.add([b.id, r.to].sort().join('|'))));
  const restored = api.importStrategicSaveData(api.exportStrategicSaveData(st));
  // 監査回帰: アプローチ経由（寧波沖・ラングーン河口・ワイテマタ沖）と悪化ペア上限・陸上直行防止
  const wpOf = (x, y) => globalThis.SolomonSeaRoute.buildSeaWaypoints(
    [byId.get(x).lat, byId.get(x).lon], [byId.get(y).lat, byId.get(y).lon]);
  const hasPt = (pts, la, lo) => pts.some((q) => Math.abs(q[0] - la) < 0.01 && Math.abs(q[1] - lo) < 0.01);
  check('地図整理監査: 杭州は寧波沖・ラングーンは河口経由・オークランドは東岸沖を経由する',
    hasPt(wpOf('hangzhou', 'fuzhou'), 29.95, 121.95)
    && hasPt(wpOf('rangoon', 'penang'), 16.45, 96.32) && hasPt(wpOf('rangoon', 'penang'), 16.0, 96.6)
    && hasPt(wpOf('auckland', 'wellington'), -35.85, 175.05)
    // ウェリントン接近時のみ経度174.61まで寄る。オークランド側（緯度-38以北）は東岸沖を保つ
    && wpOf('auckland', 'wellington').filter((q) => q[0] > -38).every((q) => q[1] > 174.7));
  check('地図整理監査: マニラ逆行スパー解消と内海航路・悪化ペア上限',
    pairLen('legazpi', 'manila') < 390 && pairLen('cebu', 'manila') < 440
    && pairLen('manila', 'davao') < 860 && pairLen('auckland', 'noumea') < 1100
    && pairLen('cebu', 'davao') < 480 && pairLen('wenzhou', 'fuzhou') < 220);
  check('地図整理監査: 大阪―舞鶴が本州横断直行にならない',
    pairLen('osaka', 'maizuru') > 400, `len=${Math.round(pairLen('osaka', 'maizuru'))}`);
  check('地図整理: 拠点432・海路517ペアで旧セーブ往復がv3のまま成立する',
    st.bases.length === EXPECTED_BASE_COUNT && pairSet.size === 538 /* 日本本土7件で海路+14 */
    && restored.bases.length === EXPECTED_BASE_COUNT && restored.saveFormatVersion === 3,
    `bases=${st.bases.length} pairs=${pairSet.size}`);
} catch (e) { check('残りゲート4クラスタ地図整理回帰', false, e.stack); }


// 拠点拡充第4段階A（331→345、14件）回帰 2026-12-25
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const sumOwner = (owner, fn) => st.bases.filter((b) => b.owner === owner).reduce((a, b) => a + fn(b), 0);
  const ownerCount = (owner) => st.bases.filter((b) => b.owner === owner).length;
  // [id, owner, portLv1935, airLv1935, manpower, population, maxPort, maxAir]
  const NEW14 = [
    ['etorofu', 'JP', 1, 0, 0, 0, 2, 2], ['amami_oshima', 'JP', 2, 0, 200, 7, 3, 2],
    ['guisui', 'CN', 0, 0, 2000, 6, 0, 2], ['bengbu', 'CN', 1, 1, 800, 8, 2, 2],
    ['yueyang', 'CN', 2, 0, 1000, 5, 3, 2], ['lang_son', 'FR', 0, 0, 1500, 1, 0, 2],
    ['savannakhet', 'FR', 1, 0, 400, 1, 2, 2], ['meiktila', 'UK', 0, 0, 300, 1, 0, 3],
    ['padang', 'NL', 3, 1, 300, 5, 3, 2], ['labuan', 'UK', 2, 0, 100, 0, 2, 2],
    ['jesselton', 'UK', 2, 0, 100, 1, 3, 2], ['santa_isabel', 'UK', 1, 0, 0, 0, 1, 1],
    ['port_blair', 'UK', 2, 0, 100, 1, 2, 2], ['kokoda', 'AU', 0, 1, 0, 0, 0, 1],
  ];
  check('拠点拡充S4A: 14件が実在し1935年所有・tier3・港/飛行場/守備/人口/上限が設計どおり（375拠点）',
    st.bases.length === EXPECTED_BASE_COUNT
    && st.bases.filter((b) => b.tier === 1).length === 30
    && st.bases.filter((b) => b.tier === 2).length === 86 /* 拠点追加第2段階でtier2 3件、デンバー・エルパソで+2 */
    && st.bases.filter((b) => b.tier === 3).length === 334 /* 日本本土7件tier3 */ /* 拠点追加第2段階でtier3 7件 */
    && ownerCount('JP') === 90 /* 日本本土7件 */ && ownerCount('CN') === 81 && ownerCount('FR') === 15
    && ownerCount('UK') === 59 && ownerCount('NL') === 28 && ownerCount('AU') === 43
    && NEW14.every(([id, owner, port, air, men, pop, maxPort, maxAir]) => {
      const b = byId.get(id);
      return b && b.owner === owner && b.tier === 3 && b.portLv === port && b.airbaseLv === air
        && mp(id) === men && b.population === pop && b.maxPortLv === maxPort && b.maxAirbaseLv === maxAir;
    })
    && NEW14.filter(([id]) => id !== 'padang')
      .every(([id]) => !Object.values(byId.get(id).industry).some((v) => v > 0))
    && byId.get('padang').industry.cementPlant === 1 && byId.get('padang').industry.coalMine === 1
    && !byId.get('medan').industry.cementPlant
    && byId.get('santa_isabel').maxAirType === 'seaplane'
    && globalThis.SolomonHistorical.strategicScore(st, 'JP').total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */);
  check('拠点拡充S4A: 人口・守備・工業の陣営総量が331拠点時点と不変（糧食真水は自給下限分のみ純増）',
    sumOwner('JP', (b) => b.population) === 2023 /* 日本本土7件+47万 */ && sumOwner('CN', (b) => b.population) === 1866
    && sumOwner('FR', (b) => b.population) === 80 && sumOwner('NL', (b) => b.population) === 175
    && sumOwner('UK', (b) => b.population) === 901 /* シブ人口2→1万（歴史考証2027-01-01） */ && sumOwner('AU', (b) => b.population) === 384
    && sumOwner('JP', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 154200 /* 日本本土7件守備+2,900 */
    && sumOwner('CN', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 260900
    && sumOwner('FR', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 25750
    && sumOwner('NL', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 26400
    && sumOwner('UK', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 62850 /* ヴィザガパタム守備800→300（歴史考証2027-01-01） */
    && sumOwner('AU', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 33200
    && sumOwner('JP', (b) => b.prodPerTurn.food) === 5595 /* 日本本土7件 */ && sumOwner('CN', (b) => b.prodPerTurn.food) === 4341
    && sumOwner('FR', (b) => b.prodPerTurn.food) === 516 && sumOwner('NL', (b) => b.prodPerTurn.food) === 878
    && sumOwner('UK', (b) => b.prodPerTurn.food) === 3028 /* シブ人口減で自給分-1（歴史考証2027-01-01） */ && sumOwner('AU', (b) => b.prodPerTurn.food) === 2233
    && sumOwner('NL', (b) => b.prodPerTurn.cement) === 48 && sumOwner('CN', (b) => b.prodPerTurn.cement) === 125);
  const seaTo = (a, b) => byId.get(a).routes.some((r) => r.to === b);
  const landTo = (a, b) => byId.get(a).landRoutes.some((r) => r.to === b);
  check('拠点拡充S4A: 海路・陸路の分割接続と旧直通の廃止',
    seaTo('etorofu', 'ominato') && seaTo('etorofu', 'toyohara') && seaTo('etorofu', 'paramushiro')
    && !seaTo('ominato', 'paramushiro') && !seaTo('muroran', 'paramushiro')
    && seaTo('amami_oshima', 'kagoshima') && seaTo('amami_oshima', 'naha') && !seaTo('kagoshima', 'naha')
    && landTo('datong', 'guisui') && landTo('guisui', 'baotou') && !landTo('datong', 'baotou')
    && landTo('xuzhou', 'bengbu') && landTo('bengbu', 'nanjing') && landTo('hefei', 'bengbu')
    && !landTo('xuzhou', 'nanjing') && !landTo('hefei', 'xuzhou')
    && landTo('wuhan', 'yueyang') && landTo('yueyang', 'changsha') && !landTo('wuhan', 'changsha')
    && landTo('nanning', 'lang_son') && landTo('lang_son', 'hanoi') && !landTo('nanning', 'hanoi')
    && landTo('vientiane', 'savannakhet') && landTo('savannakhet', 'da_nang') && landTo('savannakhet', 'khorat')
    && landTo('toungoo', 'meiktila') && landTo('meiktila', 'mandalay') && landTo('yenangyaung', 'meiktila')
    && !landTo('toungoo', 'mandalay')
    && seaTo('padang', 'sabang') && seaTo('padang', 'jakarta')
    && seaTo('labuan', 'miri') && seaTo('labuan', 'jesselton') && seaTo('jesselton', 'sandakan')
    && !seaTo('miri', 'sandakan') && !seaTo('labuan', 'sandakan')
    && landTo('miri', 'jesselton') && landTo('jesselton', 'sandakan') && !landTo('miri', 'sandakan')
    && seaTo('santa_isabel', 'buin') && seaTo('santa_isabel', 'new_georgia') && seaTo('santa_isabel', 'tulagi')
    && !seaTo('bougainville', 'tulagi')
    && seaTo('port_blair', 'rangoon') && seaTo('port_blair', 'calcutta')
    && seaTo('port_blair', 'madras') && seaTo('port_blair', 'sabang')
    && !seaTo('calcutta', 'rangoon') && !seaTo('rangoon', 'sabang')
    && landTo('buna', 'kokoda') && landTo('kokoda', 'port_moresby') && !seaTo('buna', 'port_moresby'));
  check('拠点拡充S4A: 河川港の遡航区分・上陸可否・下流連鎖',
    ['bengbu', 'yueyang', 'savannakhet'].every((id) => byId.get(id).riverPort === true
      && byId.get(id).riverClass === 'upper' && byId.get(id).canLand === false)
    && byId.get('bengbu').routes.some((r) => r.to === 'nanjing' && r.kind === 'river')
    && byId.get('yueyang').routes.some((r) => r.to === 'wuhan' && r.kind === 'river')
    && byId.get('yueyang').routes.some((r) => r.to === 'yichang' && r.kind === 'river')
    && byId.get('savannakhet').routes.some((r) => r.to === 'phnom_penh' && r.kind === 'river')
    && api.riverDownstreamChain(byId.get('yichang'), st.bases).map((b) => b.id).join(',')
      === 'yueyang,wuhan,jiujiang,nanjing'
    && api.TREATY_PORT_IDS.includes('yueyang') && api.TREATY_PORT_IDS.length === 15
    && byId.get('kokoda').portLv === 0 && byId.get('kokoda').routes.length === 0
    && byId.get('kokoda').canLand === false
    && byId.get('kokoda').landRoutes.every((r) => r.capacity <= 21));
  // 新海路の実経路/直線比とラベル近接
  {
    const dist = (a, b) => globalThis.SolomonLogistics.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon);
    const newSeaPairs = [];
    NEW14.forEach(([id]) => byId.get(id).routes.forEach((r) => {
      if (r.kind === 'sea') newSeaPairs.push([id, r.to, r.nm]);
    }));
    const worst = newSeaPairs.map(([a, b, nm]) => nm / Math.max(1, dist(byId.get(a), byId.get(b))));
    const nearest = NEW14.map(([id]) => Math.min(...st.bases
      .filter((b) => b.id !== id).map((b) => dist(byId.get(id), b))));
    check('拠点拡充S4A: 新海路が大迂回せず（比2.2未満）ラベル近接は40nm以上（最接近ココダ―ブナ41nm）',
      worst.every((v) => v < 2.2) && Math.min(...nearest) >= 40,
      `worst=${Math.max(...worst).toFixed(2)} nearest=${Math.min(...nearest).toFixed(0)}nm`);
  }
  // UI経路: 詳細倍率で新拠点ラベルが脱落せず、マーカー当たり判定で選択できる
  {
    const smap = globalThis.SolomonStrategicMap;
    const texts = [];
    const mockCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '',
      save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, stroke() {}, fill() {},
      clearRect() {}, fillRect() {}, strokeRect() {}, setLineDash() {}, clip() {}, translate() {},
      createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
      arc() {}, ellipse() {}, rect() {}, measureText: (t) => ({ width: String(t).length * 9.5 }),
      fillText: (t) => texts.push(String(t)) };
    const labelOk = [['meiktila', 'メイッティーラ'], ['lang_son', '諒山'], ['kokoda', 'ココダ'],
      ['padang', 'パダン'], ['jesselton', 'ジェッセルトン']].every(([id, short]) => {
      const b = byId.get(id);
      texts.length = 0;
      smap.focusGeo(b.lat, b.lon, 16, 900, 400);
      smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
        autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
        eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
        mapLayers: {}, currentTurn: 1, tradeContracts: st.tradeContracts, historical: st.historical, airFlights: [], combatMarkers: [] });
      return texts.some((t) => t.startsWith(short));
    });
    const hitOk = ['meiktila', 'lang_son', 'kokoda', 'etorofu', 'port_blair'].every((id) => {
      const b = byId.get(id);
      smap.focusGeo(b.lat, b.lon, 16, 900, 400);
      const nodes = smap.computeBaseScreenNodes(st.bases, 900, 400, { playerSide: 'JP' });
      const n = nodes.find((x) => x.base.id === id);
      return n && smap.findHitUnit(n.x, n.y, 900, 400, st.bases, st.fleets, 'JP', 1935, 1)?.item?.id === id;
    });
    check('拠点拡充S4A: 詳細倍率で新拠点ラベルが脱落せずUI経路で選択できる', labelOk && hitOk);
  }
  // 旧セーブ補完: 14件除去＋旧直通路線状態＋メダン集約セメント工場で復元し純増しない
  {
    const savedOld = JSON.parse(api.exportStrategicSaveData(st));
    savedOld.bases = savedOld.bases.filter((b) => !NEW14.some(([id]) => id === b.id));
    const oldMedan = savedOld.bases.find((b) => b.id === 'medan');
    oldMedan.industry.cementPlant = 1; // 331拠点時点の集約状態
    oldMedan.groundUnits[0].manpower += 300; // パダン分を含む集約守備
    savedOld.bases.find((b) => b.id === 'hanoi').groundUnits[0].manpower += 1500; // 諒山分を含む集約守備
    savedOld.historical = savedOld.historical || {};
    savedOld.historical.flags = { ...(savedOld.historical.flags || {}), northernIndochina: true };
    savedOld.bases.find((b) => b.id === 'hanoi').accessOwner = 'JP';
    savedOld.historical.railways = { ...(savedOld.historical.railways || {}),
      'datong|baotou': { condition: 43, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'railway' },
      'miri|sandakan': { condition: 55, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
      'hefei|xuzhou': { condition: 31, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'railway' } };
    const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
    const rById = new Map(restored.bases.map((b) => [b.id, b]));
    const rMp = (id) => (rById.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    check('拠点拡充S4A: 旧セーブへ14件が補完され路線・使用権・セメント工場が純増なく移行する（v3維持）',
      restored.bases.length === EXPECTED_BASE_COUNT && restored.saveFormatVersion === 3
      && NEW14.every(([id]) => rById.has(id))
      && restored.historical.railways['datong|guisui']?.condition === 43
      && restored.historical.railways['guisui|baotou']?.condition === 43
      && !restored.historical.railways['datong|baotou']
      && restored.historical.railways['miri|jesselton']?.condition === 55
      && restored.historical.railways['jesselton|sandakan']?.condition === 55
      && restored.historical.railways['xuzhou|bengbu']?.condition === 31
      && restored.historical.railways['hefei|bengbu']?.condition === 31
      && !restored.historical.railways['bengbu|xuzhou']
      && rById.get('lang_son').accessOwner === 'JP'
      && rById.get('padang').industry.cementPlant === 1
      && !rById.get('medan').industry.cementPlant
      && rMp('hanoi') + rMp('lang_son') === 8000
      && rMp('medan') + rMp('padang') === 1200,
      `bases=${restored.bases.length}`);
    // 集約側占領済み旧セーブでは新拠点が占領側へ追随し守備が復活しない
    const stWar = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    globalThis.SolomonHistorical.setPair(stWar, 'JP', 'US', { alignment: 'hostile', war: true });
    const occ = JSON.parse(api.exportStrategicSaveData(stWar));
    occ.eraYear = 1943; occ.eraMonth = 8;
    occ.bases = occ.bases.filter((b) => !NEW14.some(([id]) => id === b.id));
    occ.bases.find((b) => b.id === 'hanoi').owner = 'JP';
    occ.bases.find((b) => b.id === 'tulagi').owner = 'JP';
    const restoredOcc = api.importStrategicSaveData(JSON.stringify(occ));
    const oById = new Map(restoredOcc.bases.map((b) => [b.id, b]));
    const oMp = (id) => (oById.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    check('拠点拡充S4A: 集約側占領済み旧セーブで新拠点が追随し守備・使用権が復活しない',
      oById.get('lang_son').owner === 'JP' && oMp('lang_son') === 0 && !oById.get('lang_son').accessOwner
      && oById.get('santa_isabel').owner === 'JP' && oMp('santa_isabel') === 0);
  }
  // 情報公開: 未索敵の敵新拠点は推定表示で真値を出さない
  {
    const est = api.estimateBaseForObserver(byId.get('meiktila'), 'JP', st.currentTurn || 1);
    check('拠点拡充S4A: 敵新拠点の詳細は推定表示になり真値を出さない',
      !!est && !est.inspected && est.uncertainty === 1 && est.defMen !== 300
      && est.dockyardActivityLv === null,
      JSON.stringify(est));
  }
  // 監査修正: 奄美の本土扱い、ビルマ・ルート要衝、名称の年代整合
  {
    const burma = (world.AID_CHIANG_ROUTES || []).find((r) => r.id === 'aid_burma_road');
    check('拠点拡充S4A監査: 奄美が本土扱いでビルマ・ルート要衝にメイッティーラが入る',
      world.isHomelandBase(byId.get('amami_oshima'), 'JP') === true
      && world.isHomelandBase(byId.get('etorofu'), 'JP') === true
      && !!burma && burma.chokepointIds.includes('meiktila') && burma.pathNodeIds.includes('meiktila')
      && !byId.get('labuan').name.includes('給炭')
      && byId.get('guisui').groundUnits.every((u) => u.name.startsWith('傅作義軍 帰綏守備隊')),
      JSON.stringify({amami: world.isHomelandBase(byId.get('amami_oshima'), 'JP'), etorofu: world.isHomelandBase(byId.get('etorofu'), 'JP'), labuan: byId.get('labuan').name, guisui: byId.get('guisui').groundUnits.map((u) => u.name)}));
  }
} catch (e) { check('拠点拡充S4A回帰', false, e.stack); }


// 拠点拡充第4段階B（345→355、10件）回帰 2026-12-25
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const sumOwner = (owner, fn) => st.bases.filter((b) => b.owner === owner).reduce((a, b) => a + fn(b), 0);
  const ownerCount = (owner) => st.bases.filter((b) => b.owner === owner).length;
  // [id, owner, portLv1935, airLv1935, manpower, population, maxPort, maxAir]
  const NEW10 = [
    ['los_angeles', 'US', 4, 2, 600, 70, 5, 4], ['portland', 'US', 2, 1, 400, 30, 3, 2],
    ['sitka', 'US', 1, 0, 100, 0, 2, 2], ['cold_bay', 'US', 1, 0, 0, 0, 2, 3],
    ['sovetskaya_gavan', 'SU', 1, 0, 350, 0, 3, 2], ['posyet', 'SU', 1, 0, 1500, 1, 2, 2],
    ['iman', 'SU', 0, 1, 2000, 1, 0, 2], ['borzya', 'SU', 0, 1, 2500, 1, 0, 2],
    ['alexandrovsk_sakhalinsky', 'SU', 2, 0, 400, 1, 3, 2], ['birobidzhan', 'SU', 0, 1, 2500, 1, 0, 2],
  ];
  check('拠点拡充S4B: 10件が実在し1935年所有・tier（LAのみtier2）・港/飛行場/守備/人口/上限が設計どおり（375拠点）',
    st.bases.length === EXPECTED_BASE_COUNT
    && st.bases.filter((b) => b.tier === 1).length === 30
    && st.bases.filter((b) => b.tier === 2).length === 86 /* デンバー・エルパソ追加2027-01-01 */
    && st.bases.filter((b) => b.tier === 3).length === 334 /* 日本本土7件tier3 */
    && ownerCount('US') === 51 && ownerCount('SU') === 37 /* デンバー・エルパソ追加2027-01-01 */ && ownerCount('JP') === 90 /* 日本本土7件 */
    && NEW10.every(([id, owner, port, air, men, pop, maxPort, maxAir]) => {
      const b = byId.get(id);
      return b && b.owner === owner && b.tier === (id === 'los_angeles' ? 2 : 3) && b.portLv === port && b.airbaseLv === air
        && mp(id) === men && b.population === pop && b.maxPortLv === maxPort && b.maxAirbaseLv === maxAir
        && (id === 'los_angeles' || id === 'portland' ? true : !Object.values(b.industry).some((v) => v > 0)) && !b.isDockyard && !b.riverPort;
    })
    && byId.get('sitka').maxAirType === 'seaplane'
    && globalThis.SolomonHistorical.strategicScore(st, 'JP').total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */);
  check('拠点拡充S4B: SU総量はクラスノヤルスク純増分（人口+16万・守備+2500・軍需+1・炭鉱+1）込み、USはLA tier2化の純増分を明示固定（人口+50万・糧食+232・真水+212・セメント+47・軍需+4）',
    sumOwner('US', (b) => b.population) === 400 /* デンバー・エルパソ追加2027-01-01 */ && sumOwner('SU', (b) => b.population) === 323 /* 拠点追加第2段階中央アジア+90万（2027-01-01） */
    && sumOwner('US', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 21050 /* デンバー・エルパソ守備+2,800 */
    && sumOwner('SU', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 144300
    && sumOwner('US', (b) => b.prodPerTurn.food) === 2702 && sumOwner('US', (b) => b.prodPerTurn.water) === 2467 /* デンバー・エルパソ分 */
    && sumOwner('SU', (b) => b.prodPerTurn.food) === 2534 && sumOwner('SU', (b) => b.prodPerTurn.water) === 2289
    && sumOwner('US', (b) => b.prodPerTurn.cement) === 404 /* デンバーセメント工場+固有 */ && sumOwner('SU', (b) => b.prodPerTurn.cement) === 70
    && sumOwner('US', (b) => b.industry.militaryFactory) === 24 /* サクラメント軍需1 */
    && sumOwner('SU', (b) => b.industry.militaryFactory) === 12
    && sumOwner('SU', (b) => b.industry.coalMine) === 11 /* 判断2＋クラスノヤルスク1＋ケメロヴォ3＋カラガンダ2 */
    && byId.get('los_angeles').industry.oilField === 2 && byId.get('los_angeles').industry.refinery === 2
    && byId.get('los_angeles').industry.militaryFactory === 4 && byId.get('los_angeles').industry.civilianFactory === 4
    && byId.get('los_angeles').population > byId.get('san_francisco').population
    && byId.get('san_francisco').population > byId.get('seattle').population
    && byId.get('seattle').population > byId.get('san_diego').population);
  const seaTo = (a, b) => byId.get(a).routes.some((r) => r.to === b);
  const landTo = (a, b) => byId.get(a).landRoutes.some((r) => r.to === b);
  check('拠点拡充S4B: 海路・陸路の分割接続と旧直通の廃止',
    seaTo('los_angeles', 'san_diego') && seaTo('los_angeles', 'san_francisco') && seaTo('los_angeles', 'pearl_harbor')
    && !seaTo('san_francisco', 'san_diego')
    && seaTo('portland', 'seattle') && seaTo('portland', 'san_francisco') && seaTo('seattle', 'san_francisco')
    && byId.get('portland').routes.find((r) => r.to === 'seattle').nm > 300 && byId.get('portland').routes.find((r) => r.to === 'seattle').nm < 400 /* フアン・デ・フカ海峡経由2026-12-26 */
    && byId.get('los_angeles').routes.find((r) => r.to === 'san_francisco').nm < 450
    && seaTo('sitka', 'seattle') && seaTo('sitka', 'kodiak') && !seaTo('kodiak', 'seattle')
    && seaTo('cold_bay', 'dutch_harbor') && seaTo('cold_bay', 'kodiak') && !seaTo('dutch_harbor', 'kodiak')
    && landTo('seattle', 'portland') && landTo('portland', 'sacramento') && landTo('sacramento', 'san_francisco') && !landTo('portland', 'san_francisco') /* アメリカ本土追加でサクラメント経由へ分割 */
    && landTo('san_francisco', 'los_angeles') && landTo('los_angeles', 'san_diego')
    && seaTo('sovetskaya_gavan', 'nikolaevsk') && seaTo('sovetskaya_gavan', 'vladivostok')
    && seaTo('sovetskaya_gavan', 'alexandrovsk_sakhalinsky')
    && seaTo('posyet', 'vladivostok') && seaTo('posyet', 'rajin') && !seaTo('vladivostok', 'rajin')
    && !seaTo('vladivostok', 'seishin') && !seaTo('vladivostok', 'toyohara')
    && !seaTo('alexandrovsk_sakhalinsky', 'okha') && seaTo('alexandrovsk_sakhalinsky', 'nikolaevsk')
    && seaTo('alexandrovsk_sakhalinsky', 'toyohara') && !seaTo('okha', 'toyohara')
    && landTo('ussuriysk', 'iman') && landTo('iman', 'khabarovsk') && !landTo('ussuriysk', 'khabarovsk')
    && landTo('iman', 'jixi')
    && landTo('khabarovsk', 'birobidzhan') && landTo('birobidzhan', 'svobodny') && !landTo('khabarovsk', 'svobodny')
    && landTo('birobidzhan', 'jiamusi')
    && landTo('chita', 'borzya') && landTo('borzya', 'manzhouli') && !landTo('chita', 'manzhouli')
    && landTo('borzya', 'hailar')
    && landTo('vladivostok', 'posyet') && landTo('posyet', 'rajin') && landTo('posyet', 'yanji')
    && !landTo('vladivostok', 'seishin')
    && landTo('alexandrovsk_sakhalinsky', 'toyohara')
    && byId.get('komsomolsk').landRoutes.find((r) => r.to === 'sovetskaya_gavan')?.openedYear === 1945
    && byId.get('vladivostok').landRoutes.find((r) => r.to === 'posyet')?.openedYear === 1941);
  // 新海路の実経路/直線比とラベル近接（ポシェット―羅津29nmは実地座標の例外）
  {
    const dist = (a, b) => globalThis.SolomonLogistics.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon);
    const newSeaPairs = [];
    NEW10.forEach(([id]) => byId.get(id).routes.forEach((r) => {
      if (r.kind === 'sea') newSeaPairs.push([id, r.to, r.nm]);
    }));
    // ポートランドはコロンビア川を遡る内陸河港で直線比が本質的に大きい（シアトル635nm/直線126nm）ため比判定から除き、nm下限は接続チェック側で固定する
    const worst = newSeaPairs.filter(([a, b]) => a !== 'portland' && b !== 'juneau') /* ジュノーはインサイドパッセージで直線比が本質的に大きい */.map(([a, b, nm]) => nm / Math.max(1, dist(byId.get(a), byId.get(b))));
    const nearest = NEW10.map(([id]) => Math.min(...st.bases
      .filter((b) => b.id !== id).map((b) => dist(byId.get(id), b))));
    check('拠点拡充S4B: 新海路が大迂回せず（比2.5未満、ポシェット―羅津の沿岸迂回2.46が最大）ラベル近接は29nmが最接近',
      worst.every((v) => v < 2.5) && Math.min(...nearest) >= 28 && Math.min(...nearest) < 32,
      `worst=${Math.max(...worst).toFixed(2)} nearest=${Math.min(...nearest).toFixed(0)}nm`);
  }
  // 1941年シナリオ: 潜在施設を出さず小守備がプリセットへ戻らない
  {
    const b41 = new Map(world.createStrategicBases('long_1941_12_07').map((b) => [b.id, b])); // 1941年シナリオは準備中のため拠点生成を直接確認
    const mp41 = (id) => (b41.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    check('拠点拡充S4B: 1941年も未設営施設を出さず分割守備が維持される',
      b41.get('sovetskaya_gavan').portLv === 1 && b41.get('sovetskaya_gavan').airbaseLv === 0
      && b41.get('cold_bay').airbaseLv === 0 && mp41('cold_bay') === 0
      && b41.get('sitka').airbaseLv === 1 && mp41('sitka') === 100
      && mp41('los_angeles') === 600 && mp41('san_diego') === 1200
      && mp41('portland') === 400 && mp41('seattle') === 1300
      && mp41('posyet') === 1500 && mp41('komsomolsk') === 2150);
  }
  // UI経路: 詳細倍率で新拠点ラベルが脱落せず、マーカー当たり判定で選択できる
  {
    const smap = globalThis.SolomonStrategicMap;
    const texts = [];
    const mockCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '',
      save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, stroke() {}, fill() {},
      clearRect() {}, fillRect() {}, strokeRect() {}, setLineDash() {}, clip() {}, translate() {},
      createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
      arc() {}, ellipse() {}, rect() {}, measureText: (t) => ({ width: String(t).length * 9.5 }),
      fillText: (t) => texts.push(String(t)) };
    const labelOk = [['los_angeles', 'ロサンゼルス'], ['portland', 'ポートランド'], ['posyet', 'ポシェット'],
      ['birobidzhan', 'ビロビジャン'], ['sovetskaya_gavan', 'ソヴェツカヤ']].every(([id, short]) => {
      const b = byId.get(id);
      texts.length = 0;
      smap.focusGeo(b.lat, b.lon, 16, 900, 400);
      smap.drawStrategicMap(mockCtx, 900, 400, { bases: st.bases, fleets: st.fleets, factions: st.factions,
        autoConvoys: st.autoConvoys, landConvoys: st.landConvoys, aidRoutes: st.aidRoutes, playerSide: 'JP',
        eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [],
        mapLayers: {}, currentTurn: 1, tradeContracts: st.tradeContracts, historical: st.historical, airFlights: [], combatMarkers: [] });
      return texts.some((t) => t.startsWith(short));
    });
    const hitOk = ['los_angeles', 'portland', 'sitka', 'cold_bay', 'posyet', 'iman', 'borzya', 'birobidzhan'].every((id) => {
      const b = byId.get(id);
      smap.focusGeo(b.lat, b.lon, 16, 900, 400);
      const nodes = smap.computeBaseScreenNodes(st.bases, 900, 400, { playerSide: 'JP' });
      const n = nodes.find((x) => x.base.id === id);
      return n && smap.findHitUnit(n.x, n.y, 900, 400, st.bases, st.fleets, 'JP', 1935, 1)?.item?.id === id;
    });
    check('拠点拡充S4B: 詳細倍率で新拠点ラベルが脱落せずUI経路で選択できる', labelOk && hitOk);
  }
  // 旧セーブ補完: 10件除去＋旧直通路線状態で復元し純増しない
  {
    const savedOld = JSON.parse(api.exportStrategicSaveData(st));
    savedOld.bases = savedOld.bases.filter((b) => !NEW10.some(([id]) => id === b.id));
    savedOld.bases.find((b) => b.id === 'san_diego').groundUnits[0].manpower += 600;
    savedOld.bases.find((b) => b.id === 'seattle').groundUnits[0].manpower += 500;
    savedOld.bases.find((b) => b.id === 'vladivostok').groundUnits[0].manpower += 1500;
    savedOld.historical = savedOld.historical || {};
    savedOld.historical.railways = { ...(savedOld.historical.railways || {}),
      'ussuriysk|khabarovsk': { condition: 47, capacityMul: 1, doubleTrack: false, gauge: 'broad', kind: 'railway' },
      'chita|manzhouli': { condition: 59, capacityMul: 1, doubleTrack: false, gauge: 'broad', kind: 'railway' },
      'vladivostok|seishin': { condition: 71, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' } };
    const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
    const rById = new Map(restored.bases.map((b) => [b.id, b]));
    const rMp = (id) => (rById.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    check('拠点拡充S4B: 旧セーブへ10件が補完され路線・守備が純増なく移行する（v3維持）',
      restored.bases.length === EXPECTED_BASE_COUNT && restored.saveFormatVersion === 3
      && NEW10.every(([id]) => rById.has(id))
      && restored.historical.railways['ussuriysk|iman']?.condition === 47
      && restored.historical.railways['iman|khabarovsk']?.condition === 47
      && !restored.historical.railways['ussuriysk|khabarovsk']
      && restored.historical.railways['chita|borzya']?.condition === 59
      && restored.historical.railways['borzya|manzhouli']?.condition === 59
      && restored.historical.railways['vladivostok|posyet']?.condition === 71
      && !restored.historical.railways['vladivostok|seishin']
      && rMp('san_diego') + rMp('los_angeles') === 1800
      && rMp('seattle') + rMp('portland') + rMp('sitka') === 1800
      && rMp('vladivostok') + rMp('posyet') === 32000,
      `bases=${restored.bases.length}`);
    // 集約側占領済み旧セーブでは新拠点が占領側へ追随し守備が復活しない
    const stWar = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    globalThis.SolomonHistorical.setPair(stWar, 'JP', 'US', { alignment: 'hostile', war: true });
    const occ = JSON.parse(api.exportStrategicSaveData(stWar));
    occ.eraYear = 1943; occ.eraMonth = 8;
    occ.bases = occ.bases.filter((b) => !NEW10.some(([id]) => id === b.id));
    occ.bases.find((b) => b.id === 'san_diego').owner = 'JP';
    occ.bases.find((b) => b.id === 'vladivostok').owner = 'JP';
    const restoredOcc = api.importStrategicSaveData(JSON.stringify(occ));
    const oById = new Map(restoredOcc.bases.map((b) => [b.id, b]));
    const oMp = (id) => (oById.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    check('拠点拡充S4B: 集約側占領済み旧セーブで新拠点が追随し守備が復活しない',
      oById.get('los_angeles').owner === 'JP' && oMp('los_angeles') === 0
      && oById.get('posyet').owner === 'JP' && oMp('posyet') === 0);
    // LA tier2化の旧セーブ移行: tier3時代（工業ゼロ・港3・人口20万）から
    // tier・人口・上限は同期、初期施設・港Lvは下限引き上げ、投資超過分は保持
    const laOld = JSON.parse(api.exportStrategicSaveData(st));
    const laSaved = laOld.bases.find((b) => b.id === 'los_angeles');
    laSaved.tier = 3; laSaved.population = 20; laSaved.portLv = 3; laSaved.maxPortLv = 4; laSaved.maxAirbaseLv = 3;
    Object.keys(laSaved.industry).forEach((k) => { laSaved.industry[k] = 0; });
    laSaved.industry.militaryFactory = 6; // プレイヤー投資の超過分
    const laRestored = api.importStrategicSaveData(JSON.stringify(laOld));
    const laB = laRestored.bases.find((b) => b.id === 'los_angeles');
    check('LA tier2化: 旧セーブでtier・人口・初期施設・港Lvが引き上がり投資超過分が保持される（v3維持）',
      laRestored.saveFormatVersion === 3 && laB.tier === 2 && laB.population === 70
      && laB.portLv === 4 && laB.maxPortLv === 5 && laB.maxAirbaseLv === 4
      && laB.industry.oilField === 2 && laB.industry.refinery === 2
      && laB.industry.civilianFactory === 4 && laB.industry.militaryFactory === 6
      && laB.prodPerTurn.crudeOil === 260 && laB.prodPerTurn.food === 260,
      JSON.stringify({ tier: laB.tier, pop: laB.population, port: laB.portLv, ind: laB.industry }));
  }
  // 情報公開: 未索敵の敵新拠点は推定表示で真値を出さない
  {
    const est = api.estimateBaseForObserver(byId.get('posyet'), 'JP', st.currentTurn || 1);
    check('拠点拡充S4B: 敵新拠点の詳細は推定表示になり真値を出さない',
      !!est && !est.inspected && est.uncertainty === 1 && est.defMen !== 1500
      && est.dockyardActivityLv === null,
      JSON.stringify(est));
  }
} catch (e) { check('拠点拡充S4B回帰', false, e.stack); }


// 全拠点点検 判断5〜7・9・13・14（2026-12-25）回帰: モンゴル・チベットNEUTRAL拠点、
// ガダルカナル英領明記、独モンスーン戦隊、延安移管の占領時保留、ALSIB/ダリストロイ、
// 東海岸建造艦の回航方式。拠点数355→357、日本初期スコア660。
try {
  const hist = globalThis.SolomonHistorical, ground = globalThis.SolomonGround;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const menOf = (b) => (b.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const indTotal = (b) => Object.values(b.industry || {}).reduce((a, v) => a + (v || 0), 0);
  check('判断5: ウランバートル・ラサがNEUTRAL・tier3・工業ゼロ・港0で450拠点、スコア660',
    st.bases.length === EXPECTED_BASE_COUNT && EXPECTED_BASE_COUNT === 450
    && ['ulaanbaatar', 'lhasa'].every((id) => { const b = byId.get(id);
      return b && b.owner === 'NEUTRAL' && b.tier === 3 && indTotal(b) === 0
        && b.portLv === 0 && b.maxPortLv === 0 && b.airbaseLv === 0; })
    && byId.get('ulaanbaatar').maxAirbaseLv === 2 && byId.get('lhasa').maxAirbaseLv === 1
    && byId.get('ulaanbaatar').population === 4 && byId.get('lhasa').population === 3
    && hist.strategicScore(st, 'JP').total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */,
    `bases=${st.bases.length} score=${hist.strategicScore(st, 'JP').total}`);
  check('判断5: 現地守備（モンゴル3000・チベット1000）と陸路接続（ステップ70・高原35）',
    menOf(byId.get('ulaanbaatar')) === 3000 && menOf(byId.get('lhasa')) === 1000
    && (byId.get('ulaanbaatar').groundUnits || []).every((u) => u.owner === 'NEUTRAL')
    && byId.get('ulaanbaatar').landRoutes.map((r) => r.to).sort().join(',') === 'choibalsan,ulan_ude,zhangjiakou'
    && byId.get('ulaanbaatar').landRoutes.every((r) => r.capacity === 70 && r.kind === 'road')
    && byId.get('lhasa').landRoutes.map((r) => r.to).sort().join(',') === 'chengdu,xining'
    && byId.get('lhasa').landRoutes.every((r) => r.capacity === 21 && r.chokepoint === 'pass'),
    JSON.stringify(byId.get('lhasa').landRoutes));
  check('判断6: ガダルカナル1935年名称に英領ソロモン明記・NEUTRAL維持、ディリ/エスピリトゥサント中立維持',
    byId.get('guadalcanal').owner === 'NEUTRAL' && /英領ソロモン/.test(byId.get('guadalcanal').name)
    && byId.get('dili').owner === 'NEUTRAL' && /ポルトガル領/.test(byId.get('dili').name)
    && byId.get('espiritu_santo').owner === 'NEUTRAL' && /英仏共同統治/.test(byId.get('espiritu_santo').name));
  // NEUTRAL守備隊だけでは占領・戦闘が起きず、侵入部隊は守備撃破まで占領できない
  {
    const st2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const ub = st2.bases.find((b) => b.id === 'ulaanbaatar');
    ground.resolveBaseGroundBattle(ub, st2, 'JP', 72);
    const aloneOk = ub.owner === 'NEUTRAL' && !ub.groundBattle && menOf(ub) === 3000;
    hist.ensureHistoricalSystems(st2);
    const relBefore = st2.historical.diplomacyPairs['JP-SU']?.relation;
    ub.groundUnits.push({ id: 'jp_inv', name: '日本歩兵', owner: 'JP', category: 'infantry', manpower: 5000, orgPct: 100, equipment: {}, operationOrder: 'attack' });
    ground.resolveBaseGroundBattle(ub, st2, 'JP', 72);
    const relAtInvasion = st2.historical.diplomacyPairs['JP-SU']?.relation;
    check('判断5: NEUTRAL守備隊単独では無事、侵入時は抵抗して即占領できない',
      aloneOk && ub.owner === 'NEUTRAL' && ub.groundBattle?.contested === true && menOf(ub) < 8000,
      `owner=${ub.owner} men=${menOf(ub)}`);
    check('監査F3: 中立侵犯ペナルティは占領完了時でなく初回侵入（交戦開始）で発火する',
      st2.historical.flags.mongoliaNeutralViolation === true && ub.owner === 'NEUTRAL'
      && (relBefore == null || relAtInvasion == null || relAtInvasion <= relBefore - 40),
      `rel=${relBefore}->${relAtInvasion} owner=${ub.owner}`);
    // 守備壊滅後は占領でき、ペナルティは単発（占領時に二重に悪化しない）
    ub.groundUnits = ub.groundUnits.filter((u) => u.owner !== 'NEUTRAL');
    ground.resolveBaseGroundBattle(ub, st2, 'JP', 72);
    const relAfter = st2.historical.diplomacyPairs['JP-SU']?.relation;
    check('判断5: 守備壊滅後に占領でき、モンゴル中立侵犯は単発で二重発火しない',
      ub.owner === 'JP' && relAfter === relAtInvasion,
      `owner=${ub.owner} rel=${relAtInvasion}->${relAfter}`);
  }
  // 1936年ソ連使用権・1939年増強（占領済みなら発火しない）
  {
    const st3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st3.eraYear = 1936; st3.eraMonth = 3;
    hist.processHistoricalSystems(st3, { year: 1936, month: 3 }, []);
    const ub = st3.bases.find((b) => b.id === 'ulaanbaatar');
    const ok36 = ub.owner === 'NEUTRAL' && ub.accessOwner === 'SU' && menOf(ub) >= 6000 && ub.airbaseLv >= 1;
    st3.eraYear = 1939; st3.eraMonth = 5;
    hist.processHistoricalSystems(st3, { year: 1939, month: 5 }, []);
    check('判断5: 1936年相互援助でソ連使用権＋守備6000級、1939年ノモンハンで12000級へ増強（首都＋東部国境抽象）',
      ok36 && menOf(ub) >= 12000, `access=${ub.accessOwner} men=${menOf(ub)}`);
  }
  // 旧セーブ補完: 357拠点化前のセーブへ2拠点がNEUTRALのまま補完される
  {
    const old = JSON.parse(api.exportStrategicSaveData(st));
    old.eraYear = 1943; old.eraMonth = 8;
    old.bases = old.bases.filter((b) => !['ulaanbaatar', 'lhasa'].includes(b.id));
    const restored = api.importStrategicSaveData(JSON.stringify(old));
    const rById = new Map(restored.bases.map((b) => [b.id, b]));
    check('判断5: 旧セーブへウランバートル・ラサがNEUTRAL・守備圧縮で補完される（v3維持）',
      restored.saveFormatVersion === 3 && restored.bases.length === EXPECTED_BASE_COUNT
      && rById.get('ulaanbaatar').owner === 'NEUTRAL' && rById.get('lhasa').owner === 'NEUTRAL'
      && menOf(rById.get('ulaanbaatar')) >= 1500 && menOf(rById.get('ulaanbaatar')) <= 1502 && menOf(rById.get('lhasa')) >= 500 && menOf(rById.get('lhasa')) <= 502,
      `ub=${menOf(rById.get('ulaanbaatar'))} lhasa=${menOf(rById.get('lhasa'))}`);
  }
  // 判断9: 延安をプレイヤーが占領済みなら移管は保留され、強制移管しない
  {
    const stY = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const yb = stY.bases.find((b) => b.id === 'yanan');
    yb.owner = 'JP';
    stY.eraYear = 1935; stY.eraMonth = 10;
    hist.processHistoricalSystems(stY, { year: 1935, month: 10 }, []);
    check('判断9: 延安占領済みではCCP移管が保留され強制移管・紅軍湧きしない',
      yb.owner === 'JP' && !(yb.groundUnits || []).some((u) => u.id === 'ccp_red_army_core')
      && !stY.historical.timelineDone.red_army_shaanbei1935);
    // CN所有へ戻せば移管が発火する（保留が失効しない）
    yb.owner = 'CN';
    hist.processHistoricalSystems(stY, { year: 1935, month: 11 }, []);
    check('判断9: 保留後に延安がCN所有へ戻れば移管＋紅軍守備4500が発火する',
      yb.owner === 'CCP' && (yb.groundUnits || []).some((u) => u.id === 'ccp_red_army_core' && u.manpower >= 4500));
  }
  // 判断14: 東海岸建造6隻が回航方式で、船台占有・建造消費に数えない
  {
    const ids = ['build_init_phelps', 'build_init_quincy', 'build_init_porter', 'build_init_vincennes', 'build_init_yorktown', 'build_init_enterprise'];
    const jobs = ids.map((id) => st.buildQueue.find((q) => q.id === id));
    const sf = byId.get('san_francisco');
    check('判断14: 東海岸建造6隻がhistoricalArrival付き回航ジョブ（到着時期不変）',
      jobs.every((q) => q && q.historicalArrival && q.historicalArrival.fromShipyard)
      && jobs.map((q) => q.daysLeft).join(',') === '421,525,604,785,1003,1227'
      && jobs[4].historicalArrival.airUnits.f3f === 18 && jobs[5].historicalArrival.airUnits.sb2u === 18);
    check('判断14: 回航ジョブはサンフランシスコ船台を占有しない',
      hist.shipyardUse(st, sf, 'CV') === 0 && hist.shipyardUse(st, sf, 'DD') === 0,
      `cv=${hist.shipyardUse(st, sf, 'CV')} dd=${hist.shipyardUse(st, sf, 'DD')}`);
    // 旧セーブ読み替え: 進行中ジョブへhistoricalArrivalが付き残日数は保持
    const old = JSON.parse(api.exportStrategicSaveData(st));
    old.buildQueue.forEach((q) => { if (ids.includes(q.id)) { delete q.historicalArrival; q.daysLeft = 100; } });
    const restored = api.importStrategicSaveData(JSON.stringify(old));
    check('判断14: 旧セーブ進行中ジョブが回航方式へ読み替わり残日数を保持する',
      ids.every((id) => { const q = restored.buildQueue.find((x) => x.id === id);
        return q && q.historicalArrival && q.daysLeft === 100; }));
  }
  // 監査F1: ソ連使用権下ウランバートルでソ連実部隊とモンゴル守備隊は交戦しない
  {
    const stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stA);
    const ub = stA.bases.find((b) => b.id === 'ulaanbaatar');
    ub.accessOwner = 'SU';
    ub.groundUnits.push({ id: 'su_real', name: 'ソ連実部隊', owner: 'SU', category: 'infantry', manpower: 4000, orgPct: 90, equipment: {} });
    const menBefore = menOf(ub);
    ground.resolveBaseGroundBattle(ub, stA, 'JP', 72);
    const noBattle = ub.owner === 'NEUTRAL' && !ub.groundBattle && menOf(ub) === menBefore
      && !stA.historical.flags.mongoliaNeutralViolation;
    // 第三国（日本）侵入時はモンゴル守備隊＋ソ連部隊が守備側として抵抗する
    ub.groundUnits.push({ id: 'jp_inv2', name: '日本歩兵', owner: 'JP', category: 'infantry', manpower: 5000, orgPct: 100, equipment: {}, operationOrder: 'attack' });
    ground.resolveBaseGroundBattle(ub, stA, 'JP', 72);
    check('監査F1: 使用権側（ソ連）と現地守備隊は交戦せず、第三国侵入時は守備側として抵抗する',
      noBattle && ub.owner === 'NEUTRAL' && ub.groundBattle?.contested === true
      && ub.groundBattle.defenderSide === 'SU' && menOf(ub) < menBefore + 5000
      && stA.historical.flags.mongoliaNeutralViolation === true,
      `men=${menBefore}->${menOf(ub)} def=${ub.groundBattle?.defenderSide}`);
  }
  // 監査F2: 5,000名侵入で守備壊滅後に占領完了する（org下限デッドロックなし）
  {
    const stB = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const ub = stB.bases.find((b) => b.id === 'ulaanbaatar');
    ub.groundUnits.push({ id: 'jp_inv3', name: '日本歩兵', owner: 'JP', category: 'infantry', manpower: 5000, orgPct: 100, equipment: {}, operationOrder: 'attack' });
    let turns = 0;
    while (ub.owner === 'NEUTRAL' && turns < 60) { ground.resolveBaseGroundBattle(ub, stB, 'JP', 72); turns++; }
    check('監査F2: NEUTRAL占領デッドロックなし（5,000名で60ターン以内に占領完了）',
      ub.owner === 'JP' && turns < 60, `owner=${ub.owner} turns=${turns} men=${menOf(ub)}`);
  }
  // 監査F8・F10: 1945年モンゴル守備20000級、NEUTRAL首都の守備推定は帯へ寄る
  {
    const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const ub = stC.bases.find((b) => b.id === 'ulaanbaatar');
    const lh = stC.bases.find((b) => b.id === 'lhasa');
    const estUb = api.estimateBaseForObserver(ub, 'JP', 1);
    const estLh = api.estimateBaseForObserver(lh, 'JP', 1);
    stC.eraYear = 1945; stC.eraMonth = 8;
    hist.ensureHistoricalSystems(stC);
    hist.setPair(stC, 'JP', 'SU', { alignment: 'hostile', war: true });
    hist.processHistoricalSystems(stC, { year: 1945, month: 8 }, []);
    check('監査F8・F10: 1945年モンゴル守備20000級、NEUTRAL首都守備推定は1000〜3000級の帯（真値でない）',
      menOf(ub) >= 20000 && estUb.defMen >= 1000 && estUb.defMen <= 3000 && estUb.defMen !== 3000
      && estLh.defMen >= 1000 && estLh.defMen <= 3000 && !estUb.inspected,
      `ubMen=${menOf(ub)} estUb=${estUb.defMen} estLh=${estLh.defMen}`);
  }
  // 監査F4: historicalInit欠落でもhistoricalArrivalジョブは船台を占有しない
  {
    const sf = byId.get('san_francisco');
    const stD = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stD.buildQueue = [{ id: 'arr_only', baseId: 'san_francisco', owner: 'US', classKey: 'yorktown_cv', shipName: '回航艦', daysLeft: 100, historicalArrival: { fromShipyard: 'east_coast' } }];
    check('監査F4: historicalArrivalのみ（historicalInit欠落）でも船台を占有しない',
      hist.shipyardUse(stD, sf, 'CV') === 0, `use=${hist.shipyardUse(stD, sf, 'CV')}`);
  }
  // 監査F11: 延安移管は日本部隊同居中で保留、1937年増強は期限付きで後年湧きしない
  {
    const stE = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const yb = stE.bases.find((b) => b.id === 'yanan');
    yb.groundUnits.push({ id: 'jp_cohabit', name: '日本部隊', owner: 'JP', category: 'infantry', manpower: 2000, orgPct: 90, equipment: {} });
    stE.eraYear = 1935; stE.eraMonth = 10;
    hist.processHistoricalSystems(stE, { year: 1935, month: 10 }, []);
    const held = yb.owner === 'CN' && !(yb.groundUnits || []).some((u) => u.id === 'ccp_red_army_core');
    yb.groundUnits = yb.groundUnits.filter((u) => u.id !== 'jp_cohabit');
    hist.processHistoricalSystems(stE, { year: 1935, month: 11 }, []);
    const transferred = yb.owner === 'CCP' && (yb.groundUnits || []).some((u) => u.id === 'ccp_red_army_core');
    // 後年（1939年）に初めて1937年増強を処理しても湧かない
    const stF = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const ybF = stF.bases.find((b) => b.id === 'yanan');
    ybF.owner = 'CCP';
    ybF.groundUnits = (ybF.groundUnits || []).filter((u) => u.owner === 'CCP');
    stF.eraYear = 1939; stF.eraMonth = 6;
    hist.processHistoricalSystems(stF, { year: 1939, month: 6 }, []);
    check('監査F11: 延安移管は日本部隊同居中で保留し解消後に発火、1937年増強は1939年に湧かない',
      held && transferred && !(ybF.groundUnits || []).some((u) => u.id === 'ccp_red_army_core')
      && stF.historical.timelineDone.ccp_yanan1937 === true,
      `held=${held} transferred=${transferred} ybF=${(ybF.groundUnits || []).map((u) => u.id).join(',')}`);
  }
} catch (e) { check('判断5〜7・9・13・14回帰(catalog)', false, e.stack); }

// アメリカ本土拠点10件（357→367、2026-12-25）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const sumUS = (fn) => st.bases.filter((b) => b.owner === 'US').reduce((a, b) => a + fn(b), 0);
  // [id, tier, port1935, air1935, men, pop, maxPort, maxAir]
  const NEW10US = [
    ['phoenix', 3, 0, 1, 100, 5, 0, 3], ['salt_lake_city', 3, 0, 1, 200, 14, 0, 3],
    ['anchorage', 3, 1, 1, 100, 0, 2, 3], ['fairbanks', 3, 1, 1, 100, 0, 1, 3],
    ['sacramento', 2, 1, 1, 300, 9, 2, 3], ['bakersfield', 3, 0, 1, 50, 3, 0, 2],
    ['boise', 3, 0, 1, 50, 2, 0, 2], ['spokane', 3, 0, 1, 100, 11, 0, 3], // ボイシ1935年Lv1はブース市営飛行場（1926年開設。現空港用地取得1936年と混同しない。監査2026-12-25担当2）
    ['reno', 3, 0, 1, 50, 2, 0, 2], ['las_vegas', 3, 0, 1, 50, 1, 0, 2],
  ];
  check('米本土追加: 10件が実在し1935年所有・tier・港/飛行場/守備/人口/上限が設計どおり（375拠点）',
    st.bases.length === EXPECTED_BASE_COUNT
    && NEW10US.every(([id, tier, port, air, men, pop, maxPort, maxAir]) => {
      const b = byId.get(id);
      return b && b.owner === 'US' && b.tier === tier && b.portLv === port && b.airbaseLv === air
        && mp(id) === men && b.population === pop && b.maxPortLv === maxPort && b.maxAirbaseLv === maxAir
        && !b.isDockyard;
    })
    && byId.get('sacramento').riverPort && !byId.get('sacramento').canLand
    && NEW10US.filter(([id]) => id !== 'sacramento' && id !== 'anchorage' && id !== 'fairbanks') /* フェアバンクスはタナナ川河川港2026-12-26 */
      .every(([id]) => byId.get(id).portLv === 0 && byId.get(id).maxPortLv === 0 && byId.get(id).routes.length === 0)
    && globalThis.SolomonHistorical.strategicScore(st, 'JP').total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */);
  check('米本土追加: 工業はサクラメント（民需2・軍需1）の純増とカーン郡油田の移転のみ、銅は抽象化しない',
    byId.get('sacramento').industry.civilianFactory === 2 && byId.get('sacramento').industry.militaryFactory === 1
    && byId.get('bakersfield').industry.oilField === 1 && byId.get('san_francisco').industry.oilField === 2
    && NEW10US.filter(([id]) => id !== 'sacramento' && id !== 'bakersfield')
      .every(([id]) => !Object.values(byId.get(id).industry).some((v) => v > 0))
    && sumUS((b) => Object.values(b.industry).reduce((a, v) => a + v, 0)) === 106 /* デンバー・エルパソ工業9Lv−集約移転6Lv */
    && sumUS((b) => b.prodPerTurn.crudeOil) === 650
    && sumUS((b) => b.population) === 400 /* デンバー・エルパソ追加2027-01-01 */
    && sumUS((b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 21050 /* ノーム守備100＋デンバー800・エルパソ2,000 */
    && sumUS((b) => b.prodPerTurn.food) === 2702 && sumUS((b) => b.prodPerTurn.water) === 2467 /* デンバー・エルパソ分 */
    && sumUS((b) => b.prodPerTurn.cement) === 404 /* デンバーセメント工場+固有 */);
  const landTo = (a, b) => byId.get(a).landRoutes.some((r) => r.to === b);
  const seaTo = (a, b) => byId.get(a).routes.some((r) => r.to === b);
  check('米本土追加: 陸路網（幹線・公路・アラスカ鉄道）と海路・河川辺の接続、旧直通の分割',
    landTo('seattle', 'spokane') && landTo('spokane', 'portland') && landTo('portland', 'boise')
    && landTo('boise', 'salt_lake_city') && landTo('salt_lake_city', 'reno') && landTo('reno', 'sacramento')
    && landTo('portland', 'sacramento') && landTo('sacramento', 'san_francisco') && !landTo('portland', 'san_francisco')
    && landTo('sacramento', 'bakersfield') && landTo('bakersfield', 'los_angeles')
    && landTo('las_vegas', 'los_angeles') && landTo('las_vegas', 'salt_lake_city')
    && landTo('phoenix', 'los_angeles') && landTo('anchorage', 'fairbanks')
    && byId.get('anchorage').landRoutes.find((r) => r.to === 'fairbanks').capacity === 108
    && byId.get('reno').landRoutes.find((r) => r.to === 'sacramento').chokepoint === 'pass'
    && byId.get('reno').landRoutes.find((r) => r.to === 'sacramento').capacity === 297
    && byId.get('bakersfield').landRoutes.find((r) => r.to === 'los_angeles').capacity === 297
    && byId.get('bakersfield').landRoutes.find((r) => r.to === 'los_angeles').chokepoint === 'pass'
    && byId.get('seattle').landRoutes.find((r) => r.to === 'spokane').capacity === 495
    && byId.get('boise').landRoutes.find((r) => r.to === 'reno').capacity === 160
    && byId.get('phoenix').landRoutes.find((r) => r.to === 'las_vegas').capacity === 160
    && seaTo('anchorage', 'kodiak') && seaTo('anchorage', 'sitka')
    && byId.get('sacramento').routes.some((r) => r.to === 'san_francisco' && r.kind === 'river')
    && NEW10US.every(([id]) => byId.get(id).landRoutes.length >= 1)
    && NEW10US.every(([id]) => byId.get(id).landRoutes.every((r) => r.nm > 0 && r.nm < 600)));
  // 1941年シナリオ: 訓練・防衛飛行場の開設を反映し小守備がプリセットへ戻らない
  {
    const b41 = new Map(world.createStrategicBases('long_1941_12_07').map((b) => [b.id, b]));
    const mp41 = (id) => (b41.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    check('米本土追加: 1941年はエルメンドルフ／ラッド／ガウエン等が飛行場Lv2で小守備を維持（リノはLv1）',
      ['anchorage', 'fairbanks', 'phoenix', 'salt_lake_city', 'sacramento', 'bakersfield', 'las_vegas', 'spokane', 'boise']
        .every((id) => b41.get(id).airbaseLv === 2)
      && b41.get('reno').airbaseLv === 1 && mp41('anchorage') === 100 && mp41('sacramento') === 300);
  }
  // 旧セーブ補完: 10件除去＋旧直通路線・旧油田配置で復元し総量が膨らまない
  {
    const savedOld = JSON.parse(api.exportStrategicSaveData(st));
    savedOld.bases = savedOld.bases.filter((b) => !NEW10US.some(([id]) => id === b.id));
    savedOld.bases.find((b) => b.id === 'san_francisco').industry.oilField = 3;
    savedOld.historical = savedOld.historical || {};
    savedOld.historical.railways = { ...(savedOld.historical.railways || {}),
      'portland|san_francisco': { condition: 63, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'railway' } };
    const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
    const rById = new Map(restored.bases.map((b) => [b.id, b]));
    check('米本土追加: 旧セーブへ10件が補完され油田移転・路線分割が総量不変で移行する（v3維持）',
      restored.bases.length === EXPECTED_BASE_COUNT && restored.saveFormatVersion === 3
      && NEW10US.every(([id]) => rById.has(id) && rById.get(id).owner === 'US')
      && rById.get('san_francisco').industry.oilField === 2 && rById.get('bakersfield').industry.oilField === 1
      && restored.historical.railways['portland|sacramento']?.condition === 63
      && restored.historical.railways['sacramento|san_francisco']?.condition === 63
      && !restored.historical.railways['portland|san_francisco'],
      `bases=${restored.bases.length}`);
    // 進行年・西海岸占領済み旧セーブでは内陸新拠点が占領側へ追随し守備が復活しない
    const stWar = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    globalThis.SolomonHistorical.setPair(stWar, 'JP', 'US', { alignment: 'hostile', war: true });
    const occ = JSON.parse(api.exportStrategicSaveData(stWar));
    occ.eraYear = 1943; occ.eraMonth = 8;
    occ.bases = occ.bases.filter((b) => !NEW10US.some(([id]) => id === b.id));
    ['seattle', 'portland', 'san_francisco', 'los_angeles', 'san_diego', 'kodiak', 'sitka'].forEach((id) => {
      occ.bases.find((b) => b.id === id).owner = 'JP';
    });
    const restoredOcc = api.importStrategicSaveData(JSON.stringify(occ));
    const oById = new Map(restoredOcc.bases.map((b) => [b.id, b]));
    const oMp = (id) => (oById.get(id).groundUnits || []).filter((u) => u.owner === 'US')
      .reduce((a, u) => a + (u.manpower || 0), 0);
    check('米本土追加: 占領済み旧セーブで新拠点が追随し米守備が復活しない',
      oById.get('sacramento').owner === 'JP' && oMp('sacramento') === 0
      && oById.get('anchorage').owner === 'JP' && oById.get('fairbanks').owner === 'JP'
      && oMp('fairbanks') === 0,
      `sac=${oById.get('sacramento').owner} anch=${oById.get('anchorage').owner} fair=${oById.get('fairbanks').owner}`);
  }
  // 情報公開: 未索敵の敵新拠点は推定表示で真値を出さない
  {
    const est = api.estimateBaseForObserver(byId.get('sacramento'), 'JP', st.currentTurn || 1);
    check('米本土追加: 敵新拠点の詳細は推定表示になり真値を出さない',
      !!est && !est.inspected && est.uncertainty === 1 && est.defMen !== 300
      && est.dockyardActivityLv === null,
      JSON.stringify(est));
  }
} catch (e) { check('米本土追加回帰', false, e.stack); }

// 拠点拡充第4段階C（367→374、7件）回帰 2026-12-26
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const mp = (id) => (byId.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const sumOwner = (owner, fn) => st.bases.filter((b) => b.owner === owner).reduce((a, b) => a + fn(b), 0);
  // [id, owner, portLv1935, airLv1935, manpower, population, maxPort, maxAir]
  const NEW7 = [
    ['saiki', 'JP', 1, 2, 300, 2, 2, 3], ['zhangye', 'CN', 0, 0, 500, 2, 0, 1],
    ['nakhon_si_thammarat', 'TH', 1, 0, 300, 2, 2, 2], ['cagayan_de_oro', 'US', 2, 0, 300, 4, 3, 2],
    ['shemya', 'US', 1, 0, 0, 0, 2, 3], ['hilo', 'US', 2, 1, 200, 2, 3, 2],
    ['howland_baker', 'US', 1, 0, 0, 0, 1, 2],
  ];
  check('拠点拡充S4C: 7件が実在し1935年所有・tier3・港/飛行場/守備/人口/上限が設計どおり（375拠点）',
    st.bases.length === EXPECTED_BASE_COUNT
    && st.bases.filter((b) => b.tier === 1).length === 30
    && st.bases.filter((b) => b.tier === 2).length === 86 /* デンバー・エルパソ追加2027-01-01 */
    && st.bases.filter((b) => b.tier === 3).length === 334 /* 日本本土7件tier3 */
    && NEW7.every(([id, owner, port, air, men, pop, maxPort, maxAir]) => {
      const b = byId.get(id);
      return b && b.owner === owner && b.tier === 3 && b.portLv === port && b.airbaseLv === air
        && mp(id) === men && b.population === pop && b.maxPortLv === maxPort && b.maxAirbaseLv === maxAir
        && !Object.values(b.industry).some((v) => v > 0) && !b.isDockyard;
    })
    && byId.get('zhangye').routes.length === 0 && !byId.get('zhangye').canLand
    && byId.get('howland_baker').waterSource === 'none'
    && world.isHomelandBase(byId.get('saiki'), 'JP') && world.isHomelandBase(byId.get('hilo'), 'US')
    && globalThis.SolomonHistorical.strategicScore(st, 'JP').total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */);
  check('拠点拡充S4C: 人口・守備・工業・糧食真水セメントの陣営総量は367拠点時点と不変（米糧食+3・真水+2の環礁自給のみ）',
    sumOwner('JP', (b) => b.population) === 2023 /* 日本本土7件+47万 */ && sumOwner('CN', (b) => b.population) === 1866
    && sumOwner('TH', (b) => b.population) === 85 && sumOwner('US', (b) => b.population) === 400 /* デンバー・エルパソ追加2027-01-01 */
    && sumOwner('JP', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 154200 /* 日本本土7件守備+2,900 */
    && sumOwner('CN', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 260900
    && sumOwner('TH', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 16900
    && sumOwner('US', (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0)) === 21050 /* デンバー・エルパソ守備+2,800 */
    && sumOwner('JP', (b) => b.prodPerTurn.food) === 5595 && sumOwner('JP', (b) => b.prodPerTurn.water) === 5429 /* 日本本土7件 */
    && sumOwner('CN', (b) => b.prodPerTurn.food) === 4341 && sumOwner('CN', (b) => b.prodPerTurn.water) === 3951
    && sumOwner('TH', (b) => b.prodPerTurn.food) === 224 && sumOwner('TH', (b) => b.prodPerTurn.water) === 194
    && sumOwner('US', (b) => b.prodPerTurn.food) === 2702 && sumOwner('US', (b) => b.prodPerTurn.water) === 2467 /* デンバー・エルパソ分 */
    && sumOwner('JP', (b) => b.prodPerTurn.cement) === 807 && sumOwner('CN', (b) => b.prodPerTurn.cement) === 125
    && sumOwner('TH', (b) => b.prodPerTurn.cement) === 40 && sumOwner('US', (b) => b.prodPerTurn.cement) === 404 /* デンバーセメント工場+固有 */
    && mp('sasebo') + mp('saiki') === 2400 && mp('lanzhou') + mp('zhangye') + mp('wuwei') === 7300 /* 第2群で武威+500純増 */
    && mp('bangkok') + mp('nakhon_si_thammarat') === 8400 && mp('manila') + mp('cagayan_de_oro') === 3000
    && mp('pearl_harbor') + mp('hilo') === 3000);
  const landTo = (a, b) => byId.get(a).landRoutes.some((r) => r.to === b);
  const seaTo = (a, b) => byId.get(a).routes.some((r) => r.to === b);
  check('拠点拡充S4C: 接続は主要経路のみで旧直通辺（陸路3・海路3）が廃止される',
    seaTo('saiki', 'kure') && seaTo('saiki', 'miyazaki') && byId.get('saiki').routes.length === 2 /* 日本本土7件で宮崎海路追加 */
    && landTo('saiki', 'miyazaki') && !landTo('saiki', 'kagoshima') && byId.get('saiki').landRoutes.length === 1 /* 日本本土7件で日豊本線を宮崎で分割 */
    && byId.get('saiki').landRoutes[0].gauge === 'narrow'
    && landTo('yumen', 'zhangye') && landTo('zhangye', 'wuwei') && landTo('wuwei', 'lanzhou') && !landTo('zhangye', 'lanzhou') && !landTo('yumen', 'lanzhou')
    && byId.get('zhangye').landRoutes.filter((r) => !['xining','wuwei'].includes(r.to)).every((r) => r.capacity === 80) && byId.get('zhangye').landRoutes.find((r) => r.to === 'wuwei').capacity === 80 && byId.get('zhangye').landRoutes.find((r) => r.to === 'xining').capacity === 96 /* 中国本土推し8件で西寧接続 */
    && landTo('chumphon', 'nakhon_si_thammarat') && landTo('nakhon_si_thammarat', 'hat_yai')
    && !landTo('chumphon', 'hat_yai')
    && seaTo('chumphon', 'nakhon_si_thammarat') && seaTo('nakhon_si_thammarat', 'songkhla')
    && !seaTo('chumphon', 'songkhla')
    && landTo('zamboanga', 'cagayan_de_oro') && landTo('cagayan_de_oro', 'davao')
    && !landTo('zamboanga', 'davao')
    && seaTo('zamboanga', 'cagayan_de_oro') && seaTo('cagayan_de_oro', 'davao')
    && !seaTo('zamboanga', 'davao')
    && seaTo('attu', 'shemya') && seaTo('shemya', 'kiska') && !seaTo('attu', 'kiska')
    && seaTo('hilo', 'pearl_harbor') && byId.get('hilo').routes.length === 1
    && seaTo('howland_baker', 'canton') && seaTo('howland_baker', 'tarawa')
    && byId.get('howland_baker').routes.length === 2
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_northwest').pathNodeIds.includes('zhangye')
    && world.AID_CHIANG_ROUTES.find((r) => r.id === 'aid_northwest').chokepointIds.includes('zhangye'));
  // 新海路の迂回比とラベル近接（カガヤン―ダバオはミンダナオ東岸回りが実航路のため例外固定）
  {
    const logi = globalThis.SolomonLogistics;
    const pairs = [['saiki', 'kure'], ['chumphon', 'nakhon_si_thammarat'], ['nakhon_si_thammarat', 'songkhla'],
      ['zamboanga', 'cagayan_de_oro'], ['attu', 'shemya'], ['shemya', 'kiska'],
      ['hilo', 'pearl_harbor'], ['howland_baker', 'canton'], ['howland_baker', 'tarawa']];
    const ratios = pairs.map(([x, y]) => {
      const a = byId.get(x), b = byId.get(y);
      return a.routes.find((r) => r.to === y).nm / logi.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon);
    });
    const cdNm = byId.get('cagayan_de_oro').routes.find((r) => r.to === 'davao').nm;
    const nearest = NEW7.map(([id]) => {
      const a = byId.get(id);
      return Math.min(...st.bases.filter((b) => b.id !== id)
        .map((b) => logi.calcNauticalMiles(a.lat, a.lon, b.lat, b.lon)));
    });
    check('拠点拡充S4C: 新海路が大迂回せず（比2.2未満、カガヤン―ダバオ東岸回り451nm）ラベル近接は36nm以上',
      ratios.every((v) => v < 2.2) && cdNm === 451 && Math.min(...nearest) >= 35,
      `ratios=${ratios.map((v) => v.toFixed(2)).join(',')} nearest=${nearest.map((v) => Math.round(v)).join(',')}`);
  }
  // 1941年シナリオ: 未設営飛行場の潜在値を出さず小守備がプリセットへ戻らない
  {
    const b41 = new Map(world.createStrategicBases('long_1941_12_07').map((b) => [b.id, b]));
    const mp41 = (id) => (b41.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    check('拠点拡充S4C: 1941年はシェミヤ・ハウランド・ナコン飛行場Lv0無守備、張掖・カガヤンLv1、佐伯Lv2',
      b41.get('shemya').airbaseLv === 0 && mp41('shemya') === 0
      && b41.get('howland_baker').airbaseLv === 0 && mp41('howland_baker') === 0
      && b41.get('nakhon_si_thammarat').airbaseLv === 0 && mp41('nakhon_si_thammarat') === 300
      && b41.get('zhangye').airbaseLv === 0 /* 張掖は1941年も常設飛行場なし（2027-01-01是正） */ && b41.get('zhangye').maxAirbaseLv === 1 && mp41('zhangye') === 500
      && b41.get('cagayan_de_oro').airbaseLv === 1 && mp41('cagayan_de_oro') === 300
      && b41.get('saiki').airbaseLv === 2 && b41.get('hilo').airbaseLv === 2 && mp41('hilo') === 200);
  }
  // 旧セーブ補完: 7件除去＋旧直通路線状態で復元し総量が膨らまない
  {
    const savedOld = JSON.parse(api.exportStrategicSaveData(st));
    savedOld.bases = savedOld.bases.filter((b) => !NEW7.some(([id]) => id === b.id));
    // 旧セーブでは集約側が分割前の守備を持つ（再同期控除の二重化を避ける再現）
    savedOld.bases.find((b) => b.id === 'sasebo').groundUnits[0].manpower += 300;
    savedOld.bases.find((b) => b.id === 'lanzhou').groundUnits[0].manpower += 500;
    savedOld.bases.find((b) => b.id === 'bangkok').groundUnits[0].manpower += 300;
    savedOld.bases.find((b) => b.id === 'manila').groundUnits[0].manpower += 300;
    savedOld.bases.find((b) => b.id === 'pearl_harbor').groundUnits[0].manpower += 200;
    savedOld.historical = savedOld.historical || {};
    savedOld.historical.railways = { ...(savedOld.historical.railways || {}),
      'yumen|lanzhou': { condition: 57, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' },
      'chumphon|hat_yai': { condition: 43, capacityMul: 1, doubleTrack: false, gauge: 'metre', kind: 'railway' },
      'zamboanga|davao': { condition: 71, capacityMul: 1, doubleTrack: false, gauge: 'standard', kind: 'road' } };
    const restored = api.importStrategicSaveData(JSON.stringify(savedOld));
    const rById = new Map(restored.bases.map((b) => [b.id, b]));
    const rMp = (id) => (rById.get(id).groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    check('拠点拡充S4C: 旧セーブへ7件が補完され路線分割・守備総量が純増なく移行する（v3維持）',
      restored.bases.length === EXPECTED_BASE_COUNT && restored.saveFormatVersion === 3
      && NEW7.every(([id, owner]) => rById.has(id) && rById.get(id).owner === owner)
      && restored.historical.railways['yumen|zhangye']?.condition === 57
      && restored.historical.railways['zhangye|wuwei']?.condition === 57 && restored.historical.railways['wuwei|lanzhou']?.condition === 57
      && restored.historical.railways['chumphon|nakhon_si_thammarat']?.condition === 43
      && restored.historical.railways['nakhon_si_thammarat|hat_yai']?.condition === 43
      && restored.historical.railways['zamboanga|cagayan_de_oro']?.condition === 71
      && restored.historical.railways['cagayan_de_oro|davao']?.condition === 71
      && !restored.historical.railways['yumen|lanzhou']
      && !restored.historical.railways['chumphon|hat_yai']
      && !restored.historical.railways['zamboanga|davao']
      && rMp('sasebo') + rMp('saiki') === 2400 && rMp('lanzhou') + rMp('zhangye') + rMp('wuwei') === 7300 /* 第2群で武威+500純増 */
      && rMp('bangkok') + rMp('nakhon_si_thammarat') === 8400
      && rMp('manila') + rMp('cagayan_de_oro') === 3000 && rMp('pearl_harbor') + rMp('hilo') === 3000,
      `bases=${restored.bases.length}`);
    // 集約側占領済み旧セーブでは新拠点が占領側へ追随し守備が復活しない
    const stWar = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    globalThis.SolomonHistorical.setPair(stWar, 'JP', 'US', { alignment: 'hostile', war: true });
    const occ = JSON.parse(api.exportStrategicSaveData(stWar));
    occ.eraYear = 1943; occ.eraMonth = 8;
    occ.bases = occ.bases.filter((b) => !NEW7.some(([id]) => id === b.id));
    // カントン（英領）占領も含める: ハウランド・ベーカー（米領）は追随しない
    ['manila', 'pearl_harbor', 'dutch_harbor', 'canton'].forEach((id) => {
      occ.bases.find((b) => b.id === id).owner = 'JP';
    });
    const restoredOcc = api.importStrategicSaveData(JSON.stringify(occ));
    const oById = new Map(restoredOcc.bases.map((b) => [b.id, b]));
    const oMp = (id) => (oById.get(id).groundUnits || []).filter((u) => u.owner === 'US')
      .reduce((a, u) => a + (u.manpower || 0), 0);
    check('拠点拡充S4C: 占領済み旧セーブでカガヤン・ヒロ・シェミヤが追随し米守備が復活しない',
      oById.get('cagayan_de_oro').owner === 'JP' && oMp('cagayan_de_oro') === 0
      && oById.get('hilo').owner === 'JP' && oMp('hilo') === 0
      && oById.get('shemya').owner === 'JP' && oMp('shemya') === 0
      && oById.get('howland_baker').owner === 'US',
      `cag=${oById.get('cagayan_de_oro').owner} hilo=${oById.get('hilo').owner} shemya=${oById.get('shemya').owner}`);
  }
  // 情報公開: 未索敵の敵新拠点は推定表示で真値を出さない
  {
    const est = api.estimateBaseForObserver(byId.get('cagayan_de_oro'), 'JP', st.currentTurn || 1);
    check('拠点拡充S4C: 敵新拠点の詳細は推定表示になり真値を出さない',
      !!est && !est.inspected && est.uncertainty === 1 && est.defMen !== 300
      && est.dockyardActivityLv === null,
      JSON.stringify(est));
  }
  // 監査2026-12-26: 1941年汎用守備の装備が所有国別で、タイ守備隊に米軍装備が付かない。
  // カガヤンは比島軍の装備劣弱（充足0.62）、ヒロはハワイ守備（0.85）として扱う
  {
    const b41 = new Map(world.createStrategicBases('long_1941_12_07').map((b) => [b.id, b]));
    const eqKeys = (id) => (b41.get(id).groundUnits || []).flatMap((u) => Object.keys(u.equipment || {}));
    const hist = globalThis.SolomonHistorical;
    const fillOf = (id) => {
      const b = byId.get(id);
      const u = JSON.parse(JSON.stringify(b.groundUnits[0]));
      delete u.equipmentFill; delete u.equipmentFillSeeded; delete u.equipmentFillBaseline;
      hist.ensureEquipmentFill(u, b);
      return u.equipmentFillBaseline;
    };
    check('拠点拡充S4C監査: 1941年タイ・豪州守備に米軍装備が付かず装備充足の地域率が効く',
      eqKeys('nakhon_si_thammarat').includes('th_rifle_set')
      && !eqKeys('nakhon_si_thammarat').some((k) => k.startsWith('us_') || k === 'lvt_amtrac')
      && !eqKeys('bangkok').some((k) => k.startsWith('us_') || k === 'lvt_amtrac')
      && !eqKeys('sydney').some((k) => k.startsWith('us_') || k === 'lvt_amtrac')
      && Math.abs(fillOf('cagayan_de_oro') - 0.62) < 0.01
      && Math.abs(fillOf('hilo') - 0.85) < 0.01,
      `nakhon=${eqKeys('nakhon_si_thammarat')} cagFill=${fillOf('cagayan_de_oro')} hiloFill=${fillOf('hilo')}`);
  }
} catch (e) { check('拠点拡充S4C回帰', false, e.stack); }



// クラスノヤルスク追加（374→375、2027-01-01）回帰
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const k = byId.get('krasnoyarsk');
  const menOf = (b) => (b.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('クラスノヤルスク: 実在・SU所有・tier2・飛行場Lv2/上限3・河川港Lv1/上限2・人口16万・守備プリセット2500名・初期航空隊なし（375拠点）',
    st.bases.length === EXPECTED_BASE_COUNT && EXPECTED_BASE_COUNT === 450
    && k && k.owner === 'SU' && k.tier === 2 && k.short === 'クラスノヤルスク'
    && k.name === 'クラスノヤルスク（エニセイ川・シベリア鉄道結節）'
    && k.lat === 56.02 && k.lon === 92.87 && k.zoneId === 'zone_manchuria'
    && k.airbaseLv === 2 && k.maxAirbaseLv === 3 && k.portLv === 1 && k.maxPortLv === 2
    && k.population === 16 && menOf(k) === 2500
    && Object.keys(k.airUnits || {}).length === 0
    && k.industry.militaryFactory === 1 && k.industry.civilianFactory === 2
    && k.industry.coalMine === 1 && !k.industry.ammoFactory,
    k ? `tier=${k.tier} air=${k.airbaseLv}/${k.maxAirbaseLv} port=${k.portLv}/${k.maxPortLv} pop=${k.population} men=${menOf(k)}` : 'missing');
  check('クラスノヤルスク: 鉄道はイルクーツク・ノボシビルスク2辺（実経路via付き）で海路・河川辺なし',
    k.landRoutes.length === 2 && k.landRoutes.some((r) => r.to === 'irkutsk') && k.landRoutes.some((r) => r.to === 'novosibirsk')
    && k.landRoutes[0].kind === 'railway'
    && byId.get('irkutsk').landRoutes.some((r) => r.to === 'krasnoyarsk')
    && (k.routes || []).length === 0
    && world.STRATEGIC_RAILWAYS.filter((rw) => rw.from === 'krasnoyarsk' || rw.to === 'krasnoyarsk').length === 2
    && (world.STRATEGIC_RAILWAYS.find((rw) => rw.id === 'irkutsk|krasnoyarsk' || rw.id === 'krasnoyarsk|irkutsk')?.via || []).length === 6,
    `land=${k.landRoutes.map((r) => r.to)} routes=${(k.routes || []).length}`);
  check('クラスノヤルスク: 河川港・上流区分・上陸不可・下流連鎖なし・結氷11〜4月（エニセイ川文面）',
    k.riverPort === true && k.riverClass === 'upper' && k.canLand === false
    && api.RIVER_DOWNSTREAM_PORT.krasnoyarsk === null
    && api.riverDownstreamChain(k, st.bases).length === 0
    && api.riverPortFrozen({ eraMonth: 1 }, k) === true
    && api.riverPortFrozen({ eraMonth: 11 }, k) === true
    && api.riverPortFrozen({ eraMonth: 4 }, k) === true
    && api.riverPortFrozen({ eraMonth: 5 }, k) === false
    && api.riverPortFrozen({ eraMonth: 10 }, k) === false
    && api.riverFrozenReason(k).includes('シベリア河川の結氷期（11〜4月）')
    && st.bases.filter((b) => b.riverPort).length === 36 /* 中国本土推し8件で河川港+4 */);
  // ソ連総量（相殺なし純増。追加前: 人口100万・prodArr[885,1290,1976,1846,1170]・軍需7・民需12・炭鉱5）
  const su = st.bases.filter((b) => b.owner === 'SU');
  const suRows = world.STRATEGIC_BASE_ROWS.filter((r) => r[3] === 'SU');
  const prodSums = [0, 1, 2, 3, 4].map((i) => suRows.reduce((a, r) => a + r[13][i], 0));
  const indSum = (key) => su.reduce((a, b) => a + (b.industry?.[key] || 0), 0);
  check('クラスノヤルスク: ソ連総量は人口100→116万・prodArr係数+85/+130/+210/+185/+140・軍需7→8・民需12→14・炭鉱5→6（SU19拠点・tier2全78）',
    su.length === 37 && su.reduce((a, b) => a + (b.population || 0), 0) === 323
    && JSON.stringify(prodSums) === JSON.stringify([1700, 2445, 3976, 3626, 2390])
    && indSum('militaryFactory') === 12 && indSum('civilianFactory') === 23
    && indSum('coalMine') === 11 && indSum('ammoFactory') === 3
    && st.bases.filter((b) => b.tier === 2).length === 86, /* デンバー・エルパソ追加2027-01-01 */
    `pop=${su.reduce((a, b) => a + (b.population || 0), 0)} prod=${prodSums}`);
  // ALSIB: クラスノヤルスク喪失中は開始保留、保持で開始し飛行場Lv3化、係数は+6%のまま。
  // 継続条件もクラスノヤルスク保持を含む。疎開工場は1942年に弾薬+1・軍需+1（一度だけ）。
  {
    const hist = globalThis.SolomonHistorical;
    const mk = (yy, mm) => {
      const s2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      s2.eraYear = yy; s2.eraMonth = mm;
      hist.setPair(s2, 'SU', 'DE', { alignment: 'hostile', war: true });
      hist.setPair(s2, 'US', 'SU', { alignment: 'co_belligerent' });
      return s2;
    };
    const stA = mk(1942, 9);
    stA.bases.find((b) => b.id === 'krasnoyarsk').owner = 'JP';
    hist.processHistoricalSystems(stA, { year: 1942, month: 9 }, []);
    const heldOff = !stA.historical.flags.alsibRoute;
    const kA = stA.bases.find((b) => b.id === 'krasnoyarsk');
    kA.owner = 'SU';
    hist.processHistoricalSystems(stA, { year: 1942, month: 10 }, []);
    const started = !!stA.historical.flags.alsibRoute && kA.airbaseLv === 3
      && Math.abs(hist.offmapNorthSupplyFactor(stA, 'SU')
        - (stA.historical.flags.dalstroyGold ? 1.03 * 1.06 : 1.06)) < 1e-9;
    kA.owner = 'JP';
    const stopped = Math.abs(hist.offmapNorthSupplyFactor(stA, 'SU')
      - (stA.historical.flags.dalstroyGold ? 1.03 : 1)) < 1e-9;
    check('クラスノヤルスク: ALSIBは終点喪失中は開始保留・保持で開始し飛行場Lv3化、継続も終点保持が条件（+6%二重加算なし）',
      heldOff && started && stopped,
      `held=${heldOff} started=${started} air=${kA.airbaseLv} stopped=${stopped}`);
    const stE = mk(1942, 1);
    const kE = stE.bases.find((b) => b.id === 'krasnoyarsk');
    const ammo0 = kE.industry.ammoFactory || 0; const mil0 = kE.industry.militaryFactory || 0;
    hist.processHistoricalSystems(stE, { year: 1942, month: 1 }, []);
    const onceOk = kE.industry.ammoFactory === ammo0 + 1 && kE.industry.militaryFactory === mil0 + 1;
    hist.processHistoricalSystems(stE, { year: 1942, month: 2 }, []);
    const noDouble = kE.industry.ammoFactory === ammo0 + 1 && kE.industry.militaryFactory === mil0 + 1;
    const stE2 = mk(1942, 1);
    stE2.bases.find((b) => b.id === 'krasnoyarsk').owner = 'JP';
    hist.processHistoricalSystems(stE2, { year: 1942, month: 1 }, []);
    const occupiedOff = !(stE2.bases.find((b) => b.id === 'krasnoyarsk').industry.ammoFactory);
    check('クラスノヤルスク: 疎開イベントで1942年に弾薬工場+1・軍需工場+1（一度だけ、占領中は保留）',
      onceOk && noDouble && occupiedOff,
      `ammo=${kE.industry.ammoFactory} mil=${kE.industry.militaryFactory}`);
  }
  // オフマップ鉄鋼流入: イルクーツク／クラスノヤルスクのどちらか保持で流入継続
  {
    const factorOf = (mutate) => {
      const s2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      mutate(s2);
      const rec = api.processOffmapResourceInflow(s2);
      return rec?.byFaction?.SU?.[0]?.factor;
    };
    const both = factorOf(() => {});
    const onlyK = factorOf((s2) => { s2.bases.find((b) => b.id === 'irkutsk').owner = 'JP'; });
    const onlyI = factorOf((s2) => { s2.bases.find((b) => b.id === 'krasnoyarsk').owner = 'JP'; });
    const neither = factorOf((s2) => {
      ['irkutsk', 'krasnoyarsk', 'novosibirsk', 'omsk', 'kemerovo', 'tashkent'].forEach((id) => {
        s2.bases.find((b) => b.id === id).owner = 'JP';
      });
    });
    check('クラスノヤルスク: オフマップ鉄鋼流入はイルクーツク／クラスノヤルスクどちらか保持で継続し両方喪失で細る',
      both === 1 && onlyK === 1 && onlyI === 1 && neither === 0.15,
      `both=${both} onlyK=${onlyK} onlyI=${onlyI} neither=${neither}`);
  }
  // 旧セーブ補完: クラスノヤルスク無し旧セーブへ補完され、工業は二重化せず
  // イルクーツク工業も差し引かれない。イルクーツク占領済みでは所有追随し守備復活なし
  {
    const raw = JSON.parse(api.exportStrategicSaveData(st));
    raw.bases = raw.bases.filter((b) => b.id !== 'krasnoyarsk');
    const restored = api.importStrategicSaveData(JSON.stringify(raw));
    const rById = new Map(restored.bases.map((b) => [b.id, b]));
    const rk = rById.get('krasnoyarsk'); const ri = rById.get('irkutsk');
    const occ = JSON.parse(api.exportStrategicSaveData(st));
    occ.eraYear = 1943; occ.eraMonth = 8;
    occ.bases = occ.bases.filter((b) => b.id !== 'krasnoyarsk');
    occ.bases.find((b) => b.id === 'irkutsk').owner = 'JP';
    const restoredOcc = api.importStrategicSaveData(JSON.stringify(occ));
    const ok2 = new Map(restoredOcc.bases.map((b) => [b.id, b])).get('krasnoyarsk');
    const okSuMen = (ok2.groundUnits || []).filter((u) => u.owner === 'SU')
      .reduce((a, u) => a + (u.manpower || 0), 0);
    check('クラスノヤルスク: 旧セーブへ補完され工業二重化なし、イルクーツク占領済みでは所有追随しソ連守備が復活しない（375拠点）',
      restored.bases.length === EXPECTED_BASE_COUNT && rk && rk.owner === 'SU'
      && rk.industry.militaryFactory === 1 && rk.industry.civilianFactory === 2
      && rk.industry.coalMine === 1
      && ri.industry.ammoFactory === 1 && ri.industry.militaryFactory === 1
      && ri.industry.civilianFactory === 2 && ri.industry.coalMine === 1
      && ok2.owner === 'JP' && okSuMen === 0,
      `rk=${rk?.owner}/${rk?.industry?.militaryFactory} occ=${ok2.owner}/${okSuMen}`);
  }
  // 監査（2027-01-01）: 鉄道via全区間が陸上を通ること（線分サンプリング）
  {
    const sr = globalThis.SolomonSeaRoute;
    const rw = world.STRATEGIC_RAILWAYS.find((r) => r.id === 'krasnoyarsk|irkutsk');
    const pts = [[k.lat, k.lon], ...(rw?.via || []),
      [byId.get('irkutsk').lat, byId.get('irkutsk').lon]];
    let seaPts = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      for (let t = 0; t <= 1; t += 0.01) {
        if (!sr.isLand(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t,
          pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t)) seaPts++;
      }
    }
    check('クラスノヤルスク監査: 鉄道via全区間が陸上を通り海上区間ゼロ、1935年セメント工場なし',
      seaPts === 0 && !k.industry.cementPlant, `seaPts=${seaPts}`);
  }
  // 監査（2027-01-01）: 河川港拡張上限Lv3（cap表maxPortLvより優先）が
  // セーブ往復で戻らないこと。同種の蚌埠・サワンナケート・フェアバンクス・
  // サクラメントも同じ。改竄Lv5はLv3へクランプされる
  {
    const s2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const ids = ['krasnoyarsk', 'fairbanks', 'sacramento', 'bengbu', 'savannakhet'];
    ids.forEach((id) => { s2.bases.find((b) => b.id === id).portLv = 3; });
    const back = api.importStrategicSaveData(api.exportStrategicSaveData(s2));
    const kept = ids.every((id) => back.bases.find((b) => b.id === id).portLv === 3);
    const raw = JSON.parse(api.exportStrategicSaveData(s2));
    raw.bases.find((b) => b.id === 'krasnoyarsk').portLv = 5;
    const clamped = api.importStrategicSaveData(JSON.stringify(raw))
      .bases.find((b) => b.id === 'krasnoyarsk').portLv;
    check('クラスノヤルスク監査: 河川港Lv3拡張がセーブ往復で維持され改竄Lv5はLv3へクランプ（同種5港）',
      kept && clamped === 3, `kept=${kept} clamped=${clamped}`);
  }
  // 監査（2027-01-01）: ALSIB開始済み旧セーブ（374拠点）でも補完時に
  // 飛行場Lv3が反映されること。イベントログはscope区分どおり
  // （日本プレイヤーへ正確文面が出ず、ソ連プレイヤーへ出る）
  {
    const hist = globalThis.SolomonHistorical;
    const raw = JSON.parse(api.exportStrategicSaveData(st));
    raw.bases = raw.bases.filter((b) => b.id !== 'krasnoyarsk');
    raw.eraYear = 1943; raw.eraMonth = 8;
    raw.historical.flags.alsibRoute = true;
    raw.historical.timelineDone = raw.historical.timelineDone || {};
    raw.historical.timelineDone.alsib_route1942 = true;
    const restored = api.importStrategicSaveData(JSON.stringify(raw));
    const rk = restored.bases.find((b) => b.id === 'krasnoyarsk');
    const logsOf = (ps) => {
      const s3 = world.createStrategicScenarioState('long_1935_01_01', ps);
      s3.eraYear = 1942; s3.eraMonth = 9;
      hist.setPair(s3, 'SU', 'DE', { alignment: 'hostile', war: true });
      hist.setPair(s3, 'US', 'SU', { alignment: 'co_belligerent' });
      const logs = [];
      hist.processHistoricalSystems(s3, { year: 1942, month: 9 }, logs);
      return logs;
    };
    const jpLogs = logsOf('JP'), suLogs = logsOf('SU');
    check('クラスノヤルスク監査: ALSIB開始済み旧セーブ補完で飛行場Lv3、ログscopeは日本へ概況・ソ連へ正確文面',
      rk.airbaseLv === 3
      && !jpLogs.some((l) => l.includes('シブチャジマシュ') || l.includes('クラスノヤルスクが終点'))
      && suLogs.some((l) => l.includes('クラスノヤルスクが終点'))
      && suLogs.some((l) => l.includes('シブチャジマシュ')),
      `air=${rk.airbaseLv} jp=${jpLogs.length} su=${suLogs.length}`);
  }
  // 再監査（2027-01-01）: 疎開期限・独ソ戦前提、ALSIB改竄フラグ年代下限、
  // 同盟所有イルクーツク旧セーブの追随例外、流入使用権、河川港改竄クランプ
  // 同種、単独河川港の配備候補除外、鉄道via実座標
  {
    const hist = globalThis.SolomonHistorical;
    const mk = (yy, mm, war = true) => {
      const s2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
      s2.eraYear = yy; s2.eraMonth = mm;
      if (war) hist.setPair(s2, 'SU', 'DE', { alignment: 'hostile', war: true });
      hist.setPair(s2, 'US', 'SU', { alignment: 'co_belligerent' });
      return s2;
    };
    const ammoOf = (s2) => s2.bases.find((b) => b.id === 'krasnoyarsk').industry.ammoFactory || 0;
    const late = mk(1946, 1); hist.processHistoricalSystems(late, { year: 1946, month: 1 }, []);
    const noWar = mk(1942, 1, false); hist.processHistoricalSystems(noWar, { year: 1942, month: 1 }, []);
    const inTime = mk(1944, 12); hist.processHistoricalSystems(inTime, { year: 1944, month: 12 }, []);
    check('クラスノヤルスク再監査: 疎開は1946年1月以降発火せず、独ソ戦が前提（1944年12月は発火）',
      ammoOf(late) === 0 && ammoOf(noWar) === 0 && ammoOf(inTime) === 1,
      `late=${ammoOf(late)} noWar=${ammoOf(noWar)} inTime=${ammoOf(inTime)}`);
    const rawF = JSON.parse(api.exportStrategicSaveData(st));
    rawF.historical.flags.alsibRoute = true;
    const restoredF = api.importStrategicSaveData(JSON.stringify(rawF));
    const s35 = mk(1935, 1); s35.historical.flags.alsibRoute = true;
    check('クラスノヤルスク再監査: ALSIB改竄フラグは1935年では飛行場Lv3化も補充係数も効かない',
      restoredF.bases.find((b) => b.id === 'krasnoyarsk').airbaseLv === 2
      && Math.abs(hist.offmapNorthSupplyFactor(s35, 'SU') - 1) < 1e-9,
      `air=${restoredF.bases.find((b) => b.id === 'krasnoyarsk').airbaseLv}`);
    const ally = JSON.parse(api.exportStrategicSaveData(st));
    ally.eraYear = 1943; ally.eraMonth = 8;
    ally.bases = ally.bases.filter((b) => b.id !== 'krasnoyarsk');
    ally.bases.find((b) => b.id === 'irkutsk').owner = 'US';
    const restoredAlly = api.importStrategicSaveData(JSON.stringify(ally));
    const ak = restoredAlly.bases.find((b) => b.id === 'krasnoyarsk');
    check('クラスノヤルスク再監査: イルクーツク同盟所有の旧セーブでは追随せずソ連所有・守備ありで補完',
      ak.owner === 'SU' && menOf(ak) > 0, `owner=${ak.owner} men=${menOf(ak)}`);
    const access = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    ['irkutsk', 'krasnoyarsk', 'novosibirsk', 'omsk', 'kemerovo', 'tashkent'].forEach((id) => {
      const b = access.bases.find((x) => x.id === id); b.owner = 'JP'; b.accessOwner = 'SU';
    });
    const accessFactor = api.processOffmapResourceInflow(access)?.byFaction?.SU?.[0]?.factor;
    const rawP = JSON.parse(api.exportStrategicSaveData(st));
    rawP.bases.find((b) => b.id === 'wuhan').portLv = 99;
    rawP.bases.find((b) => b.id === 'saigon').portLv = 99;
    const restoredP = api.importStrategicSaveData(JSON.stringify(rawP));
    check('クラスノヤルスク再監査: 流入は使用権でも継続し、河川港改竄Lvは上限Lv3（初期Lv4のサイゴンは保持）',
      accessFactor === 1
      && restoredP.bases.find((b) => b.id === 'wuhan').portLv === 3
      && restoredP.bases.find((b) => b.id === 'saigon').portLv === 4,
      `factor=${accessFactor}`);
    const cands = api.riverDeployCandidates(st, 'SU', 'shkval_monitor', byId.get('vladivostok')) || [];
    const candsRail = api.riverDeployCandidates(st, 'SU', 'bka1124_gunboat', byId.get('vladivostok')) || [];
    const rw2 = world.STRATEGIC_RAILWAYS.find((r) => r.id === 'krasnoyarsk|irkutsk');
    check('クラスノヤルスク再監査: 単独河川港は河川艦艇配備候補に入らず、鉄道via後半は実座標',
      !cands.some((c) => c.baseId === 'krasnoyarsk')
      && !candsRail.some((c) => c.baseId === 'krasnoyarsk')
      && JSON.stringify(rw2.via.slice(3)) === JSON.stringify([[54.57, 100.57], [53.92, 102.04], [53.16, 103.07]]),
      `cands=${cands.map((c) => c.baseId)} via=${JSON.stringify(rw2.via)}`);
  }
} catch (e) { check('クラスノヤルスク回帰', false, e.stack); }


// 拠点追加第1段階（375→382、2027-01-01）: 前提単位の台帳0省略と7拠点
console.log('[拠点追加第1段階] 台帳0省略・シベリア3件・ALSIB経路4件');
try {
  const st1 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId1 = new Map(st1.bases.map((b) => [b.id, b]));
  const hist1 = globalThis.SolomonHistorical;
  check('第1段階: 450拠点で7件の所有・tier・飛行場/港・人口が設計どおり',
    st1.bases.length === EXPECTED_BASE_COUNT
    && byId1.get('novosibirsk').owner === 'SU' && byId1.get('novosibirsk').tier === 2
    && byId1.get('novosibirsk').population === 32 && byId1.get('novosibirsk').riverPort
    && byId1.get('omsk').population === 25 && byId1.get('omsk').riverPort
    && byId1.get('kemerovo').industry.coalMine === 3 && byId1.get('kemerovo').portLv === 0
    && byId1.get('magadan').tier === 3 && byId1.get('magadan').portLv === 2
    && byId1.get('yakutsk').tier === 3 && byId1.get('yakutsk').riverPort
    && byId1.get('anadyr').airbaseLv === 0 && byId1.get('nome').owner === 'US'
    && byId1.get('nome').airbaseLv === 0
    && ['magadan', 'yakutsk', 'anadyr', 'nome'].every((id) =>
      Object.values(byId1.get(id).industry).every((v) => v === 0)),
    `bases=${st1.bases.length}`);
  check('第1段階: 鉄道3辺と海路5辺が接続し単独河川港は下流なし',
    byId1.get('novosibirsk').landRoutes.map((r) => r.to).sort().join(',') === 'barnaul,kemerovo,krasnoyarsk,omsk'
    && byId1.get('magadan').routes.map((r) => r.to).sort().join(',') === 'okha,okhotsk,petropavlovsk'
    && byId1.get('anadyr').routes.map((r) => r.to).sort().join(',') === 'attu,nome,provideniya'
    && byId1.get('nome').routes.map((r) => r.to).sort().join(',') === 'anadyr,dutch_harbor,provideniya'
    && api.RIVER_DOWNSTREAM_PORT.novosibirsk === null
    && api.RIVER_DOWNSTREAM_PORT.omsk === null
    && api.RIVER_DOWNSTREAM_PORT.yakutsk === null
    && world.STRATEGIC_RAILWAYS.filter((rw) => ['novosibirsk', 'omsk', 'kemerovo'].includes(rw.from)
      || ['novosibirsk', 'omsk', 'kemerovo'].includes(rw.to)).length === 6 /* 残り18件でパヴロダル接続 */ /* 拠点追加第2段階でバルナウル・カラガンダ接続 */);
  // 前提単位: 台帳0省略（正の値は保持・元状態不変・旧0明示形式も読める）
  const raw1 = api.exportStrategicSaveData(st1);
  const parsed1 = JSON.parse(raw1);
  const ledgerEntries = Object.values(parsed1.limitedUnitLedger || {})
    .flatMap((t) => Object.values(t));
  const back1 = api.importStrategicSaveData(raw1);
  const oldForm = JSON.parse(raw1);
  oldForm.limitedUnitLedger.JP = { ...(oldForm.limitedUnitLedger.JP || {}), 'ship:zero_test': 0 };
  const backOld = api.importStrategicSaveData(JSON.stringify(oldForm));
  check('第1段階前提: 台帳は0省略で正の値のみ保存し、旧0明示形式も読める',
    ledgerEntries.length > 0 && ledgerEntries.every((v) => v > 0)
    && raw1.length < 760000 && back1.bases.length === EXPECTED_BASE_COUNT
    && backOld.bases.length === EXPECTED_BASE_COUNT
    && Object.values(st1.limitedUnitLedger).some((t) => Object.values(t).includes(0)),
    `chars=${raw1.length} entries=${ledgerEntries.length}`);
  // 係数の拠点保持結び直し: マガダン喪失で金+3%が止まり、ヤクーツク/ノーム喪失でALSIB+6%が止まる
  const mkFactor = (mut) => {
    const s2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    s2.eraYear = 1943; s2.eraMonth = 6;
    hist1.ensureHistoricalSystems(s2);
    s2.historical.flags.dalstroyGold = true;
    s2.historical.flags.alsibRoute = true;
    hist1.setPair(s2, 'US', 'SU', { alignment: 'co_belligerent' });
    if (mut) mut(s2);
    return hist1.offmapNorthSupplyFactor(s2, 'SU');
  };
  const lose = (id) => (s2) => { s2.bases.find((b) => b.id === id).owner = 'JP'; };
  check('第1段階: ダリストロイ/ALSIB係数は拠点保持が継続条件（上限1.10・二重計上なし）',
    Math.abs(mkFactor(null) - 1.03 * 1.06) < 1e-9
    && Math.abs(mkFactor(lose('magadan')) - 1.06) < 1e-9
    && Math.abs(mkFactor(lose('yakutsk')) - 1.03) < 1e-9
    && Math.abs(mkFactor(lose('nome')) - 1.03) < 1e-9,
    `full=${mkFactor(null)}`);
  // 疎開・アナディリ・ノームイベント
  const ev = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  ev.eraYear = 1943; ev.eraMonth = 6;
  hist1.ensureHistoricalSystems(ev);
  hist1.setPair(ev, 'SU', 'DE', { alignment: 'hostile', war: true });
  hist1.processHistoricalSystems(ev, { year: 1943, month: 6 }, []);
  const evById = new Map(ev.bases.map((b) => [b.id, b]));
  check('第1段階: 疎開（ノボシビルスク軍需+2民需+1・オムスク軍需+2）と飛行場供用が発火する',
    evById.get('novosibirsk').industry.militaryFactory === 3
    && evById.get('novosibirsk').industry.civilianFactory === 3
    && evById.get('omsk').industry.militaryFactory === 3
    && evById.get('anadyr').airbaseLv === 1
    && evById.get('nome').airbaseLv === 1,
    `novo=${JSON.stringify(evById.get('novosibirsk').industry)}`);
  // 旧セーブ補完: 7件欠落でも382へ戻り、集約側占領時は追随・同盟所有時は追随しない
  const rawOld = JSON.parse(api.exportStrategicSaveData(st1));
  const stage1Ids = ['novosibirsk', 'omsk', 'kemerovo', 'magadan', 'yakutsk', 'anadyr', 'nome'];
  rawOld.bases = rawOld.bases.filter((b) => !stage1Ids.includes(b.id));
  const restored1 = api.importStrategicSaveData(JSON.stringify(rawOld));
  const occ1 = JSON.parse(JSON.stringify(rawOld));
  occ1.bases.find((b) => b.id === 'irkutsk').owner = 'JP';
  const restoredOcc1 = api.importStrategicSaveData(JSON.stringify(occ1));
  const ally1 = JSON.parse(JSON.stringify(rawOld));
  ally1.bases.find((b) => b.id === 'irkutsk').owner = 'US';
  const restoredAlly1 = api.importStrategicSaveData(JSON.stringify(ally1));
  const men1 = (b) => (b.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  check('第1段階: 旧セーブ補完で450拠点へ戻り、占領追随・同盟非追随が働く',
    restored1.bases.length === EXPECTED_BASE_COUNT
    && restoredOcc1.bases.find((b) => b.id === 'novosibirsk').owner === 'JP'
    && men1(restoredOcc1.bases.find((b) => b.id === 'novosibirsk')) === 0
    && restoredAlly1.bases.find((b) => b.id === 'novosibirsk').owner === 'SU'
    && men1(restoredAlly1.bases.find((b) => b.id === 'novosibirsk')) > 0);
  // 監査2027-01-01回帰: ヤクーツク陸路・河川港上限・台帳異常値・無血反転防止・守備枯渇防止
  check('第1段階監査: ヤクーツクにレナ公路連絡路があり孤立していない',
    byId1.get('yakutsk').landRoutes.some((r) => r.to === 'aldan' && r.kind === 'road')
    && st1.bases.every((b) => (b.routes || []).length + (b.landRoutes || []).length > 0));
  check('第1段階監査: 河川港拡張上限は拠点上限Lv2を尊重する',
    hist1.baseExpansionQuote(st1, byId1.get('novosibirsk'), 'port').max === 2
    && hist1.baseExpansionQuote(st1, byId1.get('yakutsk'), 'port').max === 2);
  const badLedger = JSON.parse(raw1);
  badLedger.limitedUnitLedger = { JP: { 'ship:frac': 0.5, 'ship:neg': -3, 'ship:big': 1e21 } };
  const badOut = JSON.parse(api.exportStrategicSaveData(api.importStrategicSaveData(JSON.stringify(badLedger))));
  const badVals = Object.values(badOut.limitedUnitLedger || {}).flatMap((t) => Object.values(t));
  check('第1段階監査: 台帳の小数・負値・巨大値を保存へ残さない',
    badVals.every((v) => Number.isInteger(v) && v > 0 && v <= 100000), `vals=${badVals}`);
  const flip = JSON.parse(JSON.stringify(rawOld));
  flip.eraYear = 1942;
  flip.bases.find((b) => b.id === 'dutch_harbor').owner = 'JP';
  const restoredFlip = api.importStrategicSaveData(JSON.stringify(flip));
  check('第1段階監査: 単独隣接の占領でノームが無血反転しない',
    restoredFlip.bases.find((b) => b.id === 'nome').owner === 'US');
  const menRestored = (id) => men1(restored1.bases.find((b) => b.id === id));
  check('第1段階監査: 旧セーブ補完でマガダン守備と集約側守備が枯渇しない',
    menRestored('magadan') >= 400 && menRestored('okha') >= 100
    && menRestored('nome') >= 100 && menRestored('fairbanks') >= 100,
    `magadan=${menRestored('magadan')} okha=${menRestored('okha')} nome=${menRestored('nome')} fairbanks=${menRestored('fairbanks')}`);
} catch (e) { check('拠点追加第1段階回帰', false, e.stack); }

// 拠点追加第2段階（382→392、2027-01-01）: 中央アジア4件・タヒチ・豪州2件・パトナ・クリスマス島・カブール
console.log('[拠点追加第2段階] 中央アジア・タヒチ・カルグーリー・ジェラルトン・パトナ・クリスマス島・カブール');
try {
  const st2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId2 = new Map(st2.bases.map((b) => [b.id, b]));
  const men2 = (b) => (b.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const stage2Ids = ['barnaul', 'karaganda', 'alma_ata', 'tashkent', 'tahiti',
    'kalgoorlie', 'geraldton', 'patna', 'christmas_island', 'kabul'];
  check('第2段階: 450拠点で10件の所有・tier・人口（1935年概数）が設計どおり',
    st2.bases.length === EXPECTED_BASE_COUNT
    && byId2.get('barnaul').owner === 'SU' && byId2.get('barnaul').tier === 3
    && byId2.get('barnaul').population === 12 && byId2.get('barnaul').riverPort
    && byId2.get('karaganda').tier === 2 && byId2.get('karaganda').population === 8
    && byId2.get('karaganda').industry.coalMine === 2
    && byId2.get('alma_ata').population === 20 && byId2.get('tashkent').population === 50
    && byId2.get('tahiti').owner === 'FR' && byId2.get('tahiti').airType === 'seaplane'
    && byId2.get('kalgoorlie').owner === 'AU' && byId2.get('geraldton').portLv === 2
    && byId2.get('patna').owner === 'UK' && byId2.get('patna').population === 16
    && byId2.get('patna').riverPort
    && byId2.get('christmas_island').owner === 'UK'
    && byId2.get('christmas_island').tier === 3
    && byId2.get('kabul').owner === 'NEUTRAL' && byId2.get('kabul').population === 12
    && men2(byId2.get('kabul')) === 4000
    && (byId2.get('kabul').groundUnits || []).every((u) => u.owner === 'NEUTRAL')
    && !byId2.get('kabul').accessOwner
    && ['barnaul', 'tahiti', 'kalgoorlie', 'geraldton', 'patna', 'christmas_island', 'kabul']
      .every((id) => Object.values(byId2.get(id).industry).every((v) => v === 0)),
    `bases=${st2.bases.length}`);
  check('第2段階: トルクスィブ経路・カラガンダ接続・カイバル峠・分割辺が接続し孤立ゼロ',
    byId2.get('barnaul').landRoutes.map((r) => r.to).sort().join(',') === 'novosibirsk,semipalatinsk'
    && byId2.get('alma_ata').landRoutes.map((r) => r.to).sort().join(',') === 'frunze,kashgar,semipalatinsk,tashkent,yining' /* 中国本土推し8件で伊寧接続 */
    && byId2.get('karaganda').landRoutes.map((r) => r.to).sort().join(',') === 'omsk,pavlodar'
    && byId2.get('karaganda').landRoutes[0].gauge === 'broad'
    && byId2.get('kabul').landRoutes.map((r) => r.to).join(',') === 'lahore'
    && byId2.get('kabul').landRoutes[0].chokepoint === 'pass'
    && byId2.get('patna').landRoutes.map((r) => r.to).sort().join(',') === 'calcutta,delhi'
    && !byId2.get('calcutta').landRoutes.some((r) => r.to === 'delhi')
    && byId2.get('kalgoorlie').landRoutes.map((r) => r.to).sort().join(',') === 'adelaide,perth'
    && !byId2.get('adelaide').landRoutes.some((r) => r.to === 'perth')
    && byId2.get('geraldton').landRoutes.map((r) => r.to).sort().join(',') === 'perth,port_hedland'
    && !byId2.get('perth').landRoutes.some((r) => r.to === 'port_hedland')
    && byId2.get('tahiti').routes.map((r) => r.to).sort().join(',') === 'christmas_island,nuku_hiva,pago_pago'
    && byId2.get('christmas_island').routes.map((r) => r.to).sort().join(',') === 'palmyra,tahiti'
    && api.RIVER_DOWNSTREAM_PORT.barnaul === 'novosibirsk'
    && api.RIVER_DOWNSTREAM_PORT.patna === 'calcutta'
    && st2.bases.every((b) => (b.routes || []).length + (b.landRoutes || []).length > 0));
  // カブール中立侵犯ペナルティ（英ソ関係悪化・単発）
  const kabulLogs = [];
  const kabulState = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  globalThis.SolomonHistorical.ensureHistoricalSystems(kabulState);
  const kabulBase = kabulState.bases.find((b) => b.id === 'kabul');
  const relBefore = globalThis.SolomonHistorical.pair(kabulState, 'JP', 'UK')?.relation;
  const fired = api.applyNeutralViolationPenalty
    ? api.applyNeutralViolationPenalty(kabulBase, 'JP', kabulState, kabulLogs) : null;
  check('第2段階: カブール侵入で中立侵犯ペナルティが発火し英ソ関係が悪化する',
    fired === true && kabulLogs.some((l) => l.includes('アフガニスタン'))
    && (relBefore == null
      || globalThis.SolomonHistorical.pair(kabulState, 'JP', 'UK').relation <= relBefore),
    `fired=${fired} logs=${kabulLogs.join('/')}`);
  // 旧セーブ補完: 10件欠落でも392へ戻り、カブール・タヒチは集約側占領で無血追随しない
  const rawOld2 = JSON.parse(api.exportStrategicSaveData(st2));
  rawOld2.bases = rawOld2.bases.filter((b) => !stage2Ids.includes(b.id));
  const restored2 = api.importStrategicSaveData(JSON.stringify(rawOld2));
  const occ2 = JSON.parse(JSON.stringify(rawOld2));
  occ2.eraYear = 1942;
  occ2.bases.find((b) => b.id === 'lahore').owner = 'JP';
  occ2.bases.find((b) => b.id === 'noumea').owner = 'JP';
  occ2.bases.find((b) => b.id === 'novosibirsk').owner = 'JP';
  const restoredOcc2 = api.importStrategicSaveData(JSON.stringify(occ2));
  const rById2 = new Map(restored2.bases.map((b) => [b.id, b]));
  check('第2段階: 旧セーブ補完で450拠点へ戻り、集約側最低守備と無血追随防止が働く',
    restored2.bases.length === EXPECTED_BASE_COUNT
    && men2(rById2.get('kabul')) === 4000 && men2(rById2.get('karaganda')) >= 2500
    && men2(rById2.get('omsk')) >= 100 && men2(rById2.get('novosibirsk')) >= 100
    && restoredOcc2.bases.find((b) => b.id === 'kabul').owner === 'NEUTRAL'
    && men2(restoredOcc2.bases.find((b) => b.id === 'kabul')) > 0
    && restoredOcc2.bases.find((b) => b.id === 'tahiti').owner === 'FR'
    && restoredOcc2.bases.find((b) => b.id === 'barnaul').owner === 'JP',
    `kabul=${men2(rById2.get('kabul'))} omsk=${men2(rById2.get('omsk'))}`);
  const raw2 = api.exportStrategicSaveData(st2);
  check('第2段階: 初期セーブが760,000文字ガード内に余裕を持って収まる',
    raw2.length < 760000, `chars=${raw2.length} margin=${760000 - raw2.length}`);
} catch (e) { check('拠点追加第2段階回帰', false, e.stack); }

// 拠点追加第2段階コード監査（2027-01-01）: 連鎖旧セーブ・カブール改竄耐性・
// 分割損傷・タシュケント入口・校正表・幾何・基本操作
console.log('[拠点追加第2段階監査] 連鎖補完・中立侵犯・分割損傷・入口・校正・幾何');
try {
  const histA = globalThis.SolomonHistorical;
  const menA = (b) => (b.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const stage2IdsA = ['barnaul', 'karaganda', 'alma_ata', 'tashkent', 'tahiti',
    'kalgoorlie', 'geraldton', 'patna', 'christmas_island', 'kabul'];
  const stage1IdsA = ['novosibirsk', 'omsk', 'kemerovo', 'magadan', 'yakutsk', 'anadyr', 'nome'];
  const freshA = () => {
    const s = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    histA.ensureHistoricalSystems(s); return s;
  };
  const oldSaveA = (drop, mutate) => {
    const raw = JSON.parse(api.exportStrategicSaveData(freshA()));
    raw.bases = raw.bases.filter((b) => !drop.includes(b.id));
    if (mutate) mutate(raw);
    return api.importStrategicSaveData(JSON.stringify(raw));
  };
  // 連鎖補完: 第1段階前の旧セーブ（集約側ノボシビルスク・オムスクも欠落）でも
  // 占領追随と守備差引が効く（修正前はバルナウル等がSU守備ありで湧いていた）
  const chainOcc = oldSaveA([...stage1IdsA, ...stage2IdsA], (raw) => {
    raw.eraYear = 1942;
    const ir = raw.bases.find((b) => b.id === 'irkutsk');
    ir.owner = 'JP';
    ir.groundUnits = [{ id: 'jp_chain', name: '日本軍', owner: 'JP', category: 'infantry',
      manpower: 5000, initialGarrison: false, equipment: {} }];
  });
  const chainBy = new Map(chainOcc.bases.map((b) => [b.id, b]));
  const chain1935 = oldSaveA([...stage1IdsA, ...stage2IdsA]);
  const chain1935By = new Map(chain1935.bases.map((b) => [b.id, b]));
  check('第2段階監査: 連鎖旧セーブでも中央アジア4件が集約側占領へ追随し守備が湧かない',
    chainOcc.bases.length === EXPECTED_BASE_COUNT
    && ['barnaul', 'karaganda', 'alma_ata', 'tashkent']
      .every((id) => chainBy.get(id).owner === 'JP' && menA(chainBy.get(id)) === 0)
    && chainBy.get('kabul').owner === 'NEUTRAL' && menA(chainBy.get('kabul')) > 0
    && chainBy.get('tahiti').owner === 'FR' && chainBy.get('christmas_island').owner === 'UK'
    && menA(chain1935By.get('novosibirsk')) === 100 && menA(chain1935By.get('omsk')) === 100
    && menA(chain1935By.get('barnaul')) === 800 && menA(chain1935By.get('tashkent')) === 2500,
    `barnaul=${chainBy.get('barnaul').owner}/${menA(chainBy.get('barnaul'))} novo1935=${menA(chain1935By.get('novosibirsk'))}`);
  // カブール中立侵犯: 英ソ各-30・単発・ログ。英自身の侵入ではソ連だけ下がる
  const kabulPen = (invader, mutate) => {
    const s = freshA();
    if (mutate) mutate(s);
    const b = s.bases.find((x) => x.id === 'kabul');
    const before = { UK: histA.pair(s, invader, 'UK')?.relation, SU: histA.pair(s, invader, 'SU')?.relation };
    const logs = [];
    const fired = api.applyNeutralViolationPenalty(b, invader, s, logs);
    const after = { UK: histA.pair(s, invader, 'UK')?.relation, SU: histA.pair(s, invader, 'SU')?.relation };
    const fired2 = api.applyNeutralViolationPenalty(b, invader, s, logs);
    return { fired, fired2, before, after, logs };
  };
  const penJp = kabulPen('JP');
  const penUk = kabulPen('UK');
  const penFlag = kabulPen('JP', (s) => { s.historical.flags.afghanistanNeutralViolation = 'false'; });
  const rawAccess = JSON.parse(api.exportStrategicSaveData(freshA()));
  rawAccess.bases.find((b) => b.id === 'kabul').accessOwner = 'JP';
  const restoredAccess = api.importStrategicSaveData(JSON.stringify(rawAccess));
  histA.ensureHistoricalSystems(restoredAccess);
  const accessLogs = [];
  const accessFired = api.applyNeutralViolationPenalty(
    restoredAccess.bases.find((b) => b.id === 'kabul'), 'JP', restoredAccess, accessLogs);
  check('第2段階監査: カブール侵犯は英ソ各-30・単発で、フラグ/使用権改竄でも回避できない',
    penJp.fired === true && penJp.fired2 === false && penJp.logs.length === 1
    && penJp.after.UK === penJp.before.UK - 30 && penJp.after.SU === penJp.before.SU - 30
    && penUk.fired === true && penUk.after.SU === penUk.before.SU - 30
    && penUk.logs[0].includes('ソ連との関係') && !penUk.logs[0].includes('英国・ソ連')
    && penFlag.fired === true
    && !restoredAccess.bases.find((b) => b.id === 'kabul').accessOwner && accessFired === true,
    `jp=${JSON.stringify(penJp.after)} ukLog=${penUk.logs[0] || ''}`);
  check('第2段階監査: カブールへ宣戦布告できない（NEUTRAL外交扱い）',
    globalThis.SolomonStrategicTrade.declareWar(freshA(), 'JP', 'NEUTRAL', []).ok === false
    && globalThis.SolomonStrategicTrade.declareWar(freshA(), 'NEUTRAL', 'JP', []).ok === false);
  // 分割3辺の損傷引き継ぎと異常値クランプ
  const splitCases = [['calcutta|delhi', ['calcutta|patna', 'patna|delhi']],
    ['adelaide|perth', ['adelaide|kalgoorlie', 'kalgoorlie|perth']],
    ['perth|port_hedland', ['perth|geraldton', 'geraldton|port_hedland']]];
  const splitOk = splitCases.every(([oldId, newIds]) => {
    const r = oldSaveA(stage2IdsA, (raw) => {
      raw.historical.railways = { [oldId]: { damagePct: 77, condition: 23, destroyed: true } };
    });
    return !r.historical.railways[oldId] && newIds.every((id) => {
      const rec = r.historical.railways[id];
      return rec && rec.damagePct === 77 && rec.condition === 23 && rec.destroyed === true;
    });
  });
  const splitTamper = oldSaveA(stage2IdsA, (raw) => {
    raw.historical.railways = { 'calcutta|delhi': { damagePct: 9999, condition: -50, destroyed: 'yes' } };
  });
  check('第2段階監査: 分割3辺へ損傷が引き継がれ異常値はクランプされる',
    splitOk
    && splitTamper.historical.railways['calcutta|patna'].damagePct === 100
    && splitTamper.historical.railways['calcutta|patna'].condition === 0
    && splitTamper.historical.railways['calcutta|patna'].destroyed === false);
  // タシュケントのオフマップ鉄鋼入口: 単独保持で係数1、全入口喪失で0.15
  const inflowFactor = (mutate) => {
    const s = freshA(); mutate(new Map(s.bases.map((b) => [b.id, b])));
    s.currentTurn = 99;
    return api.processOffmapResourceInflow(s)?.byFaction?.SU?.[0]?.factor;
  };
  check('第2段階監査: タシュケント単独保持でソ連流入係数1、全入口喪失で0.15',
    inflowFactor((m) => ['irkutsk', 'krasnoyarsk', 'novosibirsk', 'omsk']
      .forEach((id) => { m.get(id).owner = 'JP'; })) === 1
    && inflowFactor((m) => ['irkutsk', 'krasnoyarsk', 'novosibirsk', 'omsk', 'tashkent']
      .forEach((id) => { m.get(id).owner = 'JP'; })) === 0.15);
  // 炭鉱較正・貿易校正表・初期拠点数
  const stCal = freshA();
  const tradeA = globalThis.SolomonStrategicTrade;
  check('第2段階監査: ソ連石炭908/T・校正比9.080と初期拠点数表が初期実測に一致する（カラガンダ個性2027-01-02第5段階で再校正）',
    tradeA.partnerOutputEstimate(stCal, 'SU', 'coal') === 908
    && tradeA.INITIAL_OUTPUT_RATIO.SU.coal === 9.080
    && Object.entries(tradeA.INITIAL_BASE_COUNT)
      .every(([side, n]) => stCal.bases.filter((b) => b.owner === side).length === n)
    && Math.abs(tradeA.partnerDomesticDemand(stCal, 'TH', 'food')
      - tradeA.DOMESTIC_DEMAND_REFERENCE.TH.food) < 0.5,
    `coal=${tradeA.partnerOutputEstimate(stCal, 'SU', 'coal')}`);
  // 幾何: ゲート全海面、新規鉄道via海上区間ゼロ、新規海路の陸上連続なし
  const srA = globalThis.SolomonSeaRoute;
  const byCal = new Map(stCal.bases.map((b) => [b.id, b]));
  const seaRunOf = (pts) => {
    let maxRun = 0, run = 0;
    for (let i = 1; i < pts.length; i++) {
      let dl = pts[i][1] - pts[i - 1][1];
      if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
      const len = Math.hypot(pts[i][0] - pts[i - 1][0], dl);
      const steps = Math.max(2, Math.ceil(len / 0.05));
      for (let j = 1; j < steps; j++) {
        const t = j / steps;
        if (!srA.isLand(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + dl * t)) {
          run += len / steps; maxRun = Math.max(maxRun, run);
        } else run = 0;
      }
    }
    return maxRun;
  };
  const newRailSea = world.STRATEGIC_RAILWAYS
    .filter((rw) => stage2IdsA.includes(rw.from) || stage2IdsA.includes(rw.to))
    .map((rw) => seaRunOf([[byCal.get(rw.from).lat, byCal.get(rw.from).lon],
      ...(rw.via || []), [byCal.get(rw.to).lat, byCal.get(rw.to).lon]]));
  const wpTableA = globalThis.SolomonSeaRouteWaypoints;
  let newSeaLandMax = 0;
  stCal.bases.forEach((b) => (b.routes || []).forEach((r) => {
    if (r.kind === 'river' || (!stage2IdsA.includes(b.id) && !stage2IdsA.includes(r.to))) return;
    const pts = wpTableA[`${b.id}|${r.to}`] || [...(wpTableA[[b.id, r.to].sort().join('|')] || [])].reverse();
    for (let i = 1; i < pts.length; i++) {
      newSeaLandMax = Math.max(newSeaLandMax,
        srA.segmentLand(pts[i - 1], pts[i], i === 1 ? 0.4 : 0, i === pts.length - 1 ? 0.4 : 0).maxRun);
    }
  }));
  check('第2段階監査: ゲート520点全海面・新規鉄道via海上ゼロ・新規海路陸上連続なし',
    srA._auditGates.length === 520 && srA._auditGates.every(([la, lo]) => !srA.isLand(la, lo))
    && newRailSea.every((v) => v === 0) && newSeaLandMax <= 0.16,
    `railSea=${newRailSea.map((v) => v.toFixed(2)).join(',')} seaLand=${newSeaLandMax.toFixed(2)}`);
  // 基本操作: 拡張上限・河川揚陸の逐次性と結氷
  const quoteA = (id, kind) => histA.baseExpansionQuote(stCal, byCal.get(id), kind, byCal.get(id).owner);
  const fleetA = { id: 'audit_pb', owner: 'JP', ships: [{ name: 'PB', classKey: 'seta_gunboat' }] };
  stCal.eraMonth = 6;
  const patnaUnsecured = api.riverLandingCheck(stCal, fleetA, byCal.get('patna'));
  byCal.get('calcutta').owner = 'JP'; byCal.get('novosibirsk').owner = 'JP';
  const patnaSecured = api.riverLandingCheck(stCal, fleetA, byCal.get('patna'));
  const barnaulJun = api.riverLandingCheck(stCal, fleetA, byCal.get('barnaul'));
  stCal.eraMonth = 1;
  const barnaulJan = api.riverLandingCheck(stCal, fleetA, byCal.get('barnaul'));
  check('第2段階監査: 河川港上限Lv2・水上機専用は滑走路不可・河川揚陸は下流確保と結氷で判定',
    quoteA('barnaul', 'port').max === 2 && quoteA('patna', 'port').max === 2
    && quoteA('tahiti', 'airfield').blockers.some((s) => s.includes('水上機専用'))
    && quoteA('christmas_island', 'airfield').blockers.some((s) => s.includes('水上機専用'))
    && patnaUnsecured.ok === false && patnaSecured.ok === true && patnaSecured.capMen === 150
    && barnaulJun.ok === true && barnaulJan.ok === false && barnaulJan.frozen === true,
    `patna=${patnaUnsecured.ok}/${patnaSecured.ok} barnaul=${barnaulJun.ok}/${barnaulJan.ok}`);
} catch (e) { check('拠点追加第2段階監査回帰', false, e.stack); }


// デンバー・エルパソ追加（392→394、2027-01-01）: 史実忠実・集約/流入相殺・旧セーブ補完
console.log('[デンバー・エルパソ追加] 米国本土内陸・相殺・旧セーブ補完');
try {
  const stD = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byD = new Map(stD.bases.map((b) => [b.id, b]));
  const menD = (b) => (b.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const usD = stD.bases.filter((b) => b.owner === 'US');
  const facD = (k) => usD.reduce((a, b) => a + (b.industry?.[k] || 0), 0);
  const den = byD.get('denver'), elp = byD.get('el_paso');
  check('デンバー・エルパソ: 450拠点で所有・tier・人口・飛行場/港・守備が設計どおり',
    stD.bases.length === EXPECTED_BASE_COUNT && EXPECTED_BASE_COUNT === 450
    && den.owner === 'US' && den.tier === 2 && den.population === 30
    && den.airbaseLv === 1 && den.maxAirbaseLv === 3 && den.portLv === 0 && den.maxPortLv === 0
    && menD(den) === 800
    && elp.owner === 'US' && elp.tier === 2 && elp.population === 10
    && elp.airbaseLv === 1 && elp.maxAirbaseLv === 3 && elp.portLv === 0 && elp.maxPortLv === 0
    && menD(elp) === 2000
    && den.lat === 39.74 && den.lon === -104.99 && elp.lat === 31.76 && elp.lon === -106.49,
    `den=${den.population}/${menD(den)} elp=${elp.population}/${menD(elp)}`);
  check('デンバー・エルパソ: 米国総量は軍需24・民需29で不変、製鉄7・炭鉱2・セメント9・鉄鉱3（集約移転＋流入相殺）',
    facD('militaryFactory') === 24 && facD('civilianFactory') === 29
    && facD('steelWorks') === 7 && facD('coalMine') === 2
    && facD('cementPlant') === 9 && facD('ironMine') === 3
    && byD.get('san_francisco').industry.militaryFactory === 5
    && byD.get('san_francisco').industry.civilianFactory === 4
    && !(byD.get('san_francisco').industry.ironMine > 0)
    && byD.get('san_diego').industry.militaryFactory === 5
    && byD.get('san_diego').industry.civilianFactory === 4
    && den.industry.steelWorks === 1 && den.industry.coalMine === 1
    && den.industry.cementPlant === 1 && den.industry.ironMine === 1
    && usD.reduce((a, b) => a + (b.population || 0), 0) === 400,
    `mil=${facD('militaryFactory')} civ=${facD('civilianFactory')} steel=${facD('steelWorks')}`);
  check('デンバー・エルパソ: 鉄道3辺（UP・ATSFラトン峠・SP）が接続し孤立ゼロ、東方へ辺なし',
    den.landRoutes.map((r) => r.to).sort().join(',') === 'albuquerque,salt_lake_city'
    && elp.landRoutes.map((r) => r.to).sort().join(',') === 'albuquerque,phoenix'
    && den.landRoutes.find((r) => r.to === 'albuquerque').chokepoint === 'pass'
    && stD.bases.every((b) => (b.routes || []).length + (b.landRoutes || []).length > 0));
  // 旧セーブ補完: 2件欠落＋旧集約工業（SF軍需6・民需6・鉄鉱1、SD軍需6・民需5）でも
  // 394へ戻り、移転で総量が膨らまない。集約側占領時は所有追随し、同盟所有時は追随しない
  const rawOldD = JSON.parse(api.exportStrategicSaveData(stD));
  rawOldD.bases = rawOldD.bases.filter((b) => !['denver', 'el_paso'].includes(b.id));
  const sfOld = rawOldD.bases.find((b) => b.id === 'san_francisco');
  sfOld.industry.militaryFactory = 6; sfOld.industry.civilianFactory = 6; sfOld.industry.ironMine = 1;
  const sdOld = rawOldD.bases.find((b) => b.id === 'san_diego');
  sdOld.industry.militaryFactory = 6; sdOld.industry.civilianFactory = 5;
  const restoredD = api.importStrategicSaveData(JSON.stringify(rawOldD));
  const rByD = new Map(restoredD.bases.map((b) => [b.id, b]));
  const rUsD = restoredD.bases.filter((b) => b.owner === 'US');
  const rFacD = (k) => rUsD.reduce((a, b) => a + (b.industry?.[k] || 0), 0);
  const occD = JSON.parse(JSON.stringify(rawOldD));
  occD.eraYear = 1942;
  occD.bases.find((b) => b.id === 'salt_lake_city').owner = 'JP';
  occD.bases.find((b) => b.id === 'phoenix').owner = 'UK';
  const restoredOccD = api.importStrategicSaveData(JSON.stringify(occD));
  check('デンバー・エルパソ: 旧セーブ補完で450拠点・工業総量不変、占領追随と同盟非追随が働く',
    restoredD.bases.length === EXPECTED_BASE_COUNT
    && rFacD('militaryFactory') === 24 && rFacD('civilianFactory') === 29
    && rFacD('ironMine') === 3
    && rByD.get('san_francisco').industry.militaryFactory === 5
    && menD(rByD.get('denver')) === 800 && menD(rByD.get('el_paso')) === 2000
    && menD(rByD.get('salt_lake_city')) >= 100 && menD(rByD.get('phoenix')) >= 100
    && restoredOccD.bases.find((b) => b.id === 'denver').owner === 'JP'
    && restoredOccD.bases.find((b) => b.id === 'el_paso').owner === 'US',
    `mil=${rFacD('militaryFactory')} civ=${rFacD('civilianFactory')} slc=${menD(rByD.get('salt_lake_city'))} phx=${menD(rByD.get('phoenix'))}`);
  // 監査2027-01-01: 現行セーブで解体したデンバー・エルパソの施設は読込で
  // 復活せず、集約側SF・サンディエゴの工場も減らない（移転は旧セーブ補完時のみ）。
  // 工事キューも現行セーブでは移らず、旧セーブでは実地へ付け替わる
  const rawDemD = JSON.parse(api.exportStrategicSaveData(stD));
  const demD = (id) => rawDemD.bases.find((b) => b.id === id);
  delete demD('denver').industry.militaryFactory;
  delete demD('denver').industry.civilianFactory;
  delete demD('denver').industry.cementPlant;
  delete demD('el_paso').industry.militaryFactory;
  delete demD('el_paso').industry.civilianFactory;
  rawDemD.facilityQueue = [
    { id: 'audit_q_sf', kind: 'facility', facilityKey: 'civilianFactory', baseId: 'san_francisco', baseShort: 'サンフランシスコ', targetLv: 5, label: '民需工場 Lv.5' },
    { id: 'audit_q_sd', kind: 'facility', facilityKey: 'militaryFactory', baseId: 'san_diego', baseShort: 'サンディエゴ', targetLv: 6, label: '軍需工場 Lv.6' }];
  const restoredDemD = api.importStrategicSaveData(JSON.stringify(rawDemD));
  const demByD = new Map(restoredDemD.bases.map((b) => [b.id, b]));
  const oldQueueD = JSON.parse(JSON.stringify(rawOldD));
  oldQueueD.facilityQueue = [
    { id: 'audit_q_sf', kind: 'facility', facilityKey: 'civilianFactory', baseId: 'san_francisco', baseShort: 'サンフランシスコ', targetLv: 7, label: '民需工場 Lv.7' },
    { id: 'audit_q_sd', kind: 'facility', facilityKey: 'militaryFactory', baseId: 'san_diego', baseShort: 'サンディエゴ', targetLv: 7, label: '軍需工場 Lv.7' }];
  const restoredOldQueueD = api.importStrategicSaveData(JSON.stringify(oldQueueD));
  const queueAtD = (stQ, id) => (stQ.facilityQueue || []).find((q) => q.id === id)?.baseId;
  check('デンバー・エルパソ監査: 解体施設が読込で復活せず集約側も減らず、工事は旧セーブでのみ付け替わる',
    !(demByD.get('denver').industry.militaryFactory > 0)
    && !(demByD.get('denver').industry.civilianFactory > 0)
    && !(demByD.get('denver').industry.cementPlant > 0)
    && !(demByD.get('el_paso').industry.militaryFactory > 0)
    && !(demByD.get('el_paso').industry.civilianFactory > 0)
    && demByD.get('san_francisco').industry.militaryFactory === 5
    && demByD.get('san_francisco').industry.civilianFactory === 4
    && demByD.get('san_diego').industry.militaryFactory === 5
    && demByD.get('san_diego').industry.civilianFactory === 4
    && queueAtD(restoredDemD, 'audit_q_sf') === 'san_francisco'
    && queueAtD(restoredDemD, 'audit_q_sd') === 'san_diego'
    && queueAtD(restoredOldQueueD, 'audit_q_sf') === 'denver'
    && queueAtD(restoredOldQueueD, 'audit_q_sd') === 'el_paso');
  // 1941年シナリオ: ローリー／ビッグス飛行場で両拠点とも飛行場Lv2、総量不変
  const by41D = new Map(world.createStrategicBases('long_1941_12_07').map((b) => [b.id, b]));
  check('デンバー・エルパソ監査: 1941年は飛行場Lv2・港0で米国軍需24・民需29',
    by41D.get('denver').airbaseLv === 2 && by41D.get('el_paso').airbaseLv === 2
    && by41D.get('denver').portLv === 0 && by41D.get('el_paso').portLv === 0
    && [...by41D.values()].filter((b) => b.owner === 'US')
      .reduce((a, b) => a + (b.industry?.militaryFactory || 0), 0) === 24
    && [...by41D.values()].filter((b) => b.owner === 'US')
      .reduce((a, b) => a + (b.industry?.civilianFactory || 0), 0) === 29);
  const rawD = api.exportStrategicSaveData(stD);
  check('デンバー・エルパソ: 初期セーブが760,000文字ガード内に余裕を持って収まる',
    rawD.length < 760000, `chars=${rawD.length} margin=${760000 - rawD.length}`);
} catch (e) { check('デンバー・エルパソ追加回帰', false, e.stack); }


// 日本本土7拠点追加（394→401、2027-01-01）: tier3純増・旧セーブ補完
console.log('[日本本土7拠点追加] 浜松・松山・宮崎・釧路・帯広・稚内・留萌');
try {
  const stJ = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byJ = new Map(stJ.bases.map((b) => [b.id, b]));
  const menJ = (b) => (b.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const jpJ = stJ.bases.filter((b) => b.owner === 'JP');
  const facJ = (k) => jpJ.reduce((a, b) => a + (b.industry?.[k] || 0), 0);
  // 飛行場は1935年実在値（歴史考証2027-01-01）: 松山・宮崎・釧路・稚内は未設営Lv0
  const specJ = { hamamatsu: [17, 2, 1, 800], matsuyama: [10, 0, 2, 500], miyazaki: [6, 0, 1, 300],
    kushiro: [7, 0, 3, 400], obihiro: [3, 1, 0, 400], wakkanai: [2, 0, 2, 300], rumoi: [2, 0, 2, 200] };
  check('日本本土7件: 450拠点で所有・tier3・人口・飛行場/港・守備が設計どおり',
    stJ.bases.length === EXPECTED_BASE_COUNT && EXPECTED_BASE_COUNT === 450
    && Object.entries(specJ).every(([id, [pop, air, port, men]]) => {
      const b = byJ.get(id);
      return b.owner === 'JP' && b.tier === 3 && b.population === pop
        && b.airbaseLv === air && b.portLv === port && menJ(b) === men;
    }),
    Object.keys(specJ).map((id) => `${id}=${byJ.get(id).population}/${menJ(byJ.get(id))}`).join(' '));
  check('日本本土7件: 日本総量は人口2,023万・軍需28不変・民需52・炭鉱14・石炭1,120/T、スコア660',
    jpJ.length === 90 && jpJ.reduce((a, b) => a + (b.population || 0), 0) === 2023
    && facJ('militaryFactory') === 28 && facJ('civilianFactory') === 52
    && facJ('coalMine') === 14
    && jpJ.reduce((a, b) => a + (b.prodPerTurn?.coal || 0), 0) === 1120
    && byJ.get('hamamatsu').industry.civilianFactory === 1
    && !(byJ.get('hamamatsu').industry.militaryFactory > 0)
    && byJ.get('matsuyama').industry.civilianFactory === 1
    && byJ.get('kushiro').industry.coalMine === 1
    && !(byJ.get('rumoi').industry.coalMine > 0)
    && globalThis.SolomonHistorical.strategicScore(stJ, 'JP').total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */,
    `pop=${jpJ.reduce((a, b) => a + (b.population || 0), 0)} civ=${facJ('civilianFactory')}`);
  check('日本本土7件: 鉄道・海路が接続し孤立ゼロ、東海道・日豊・稚泊は分割辺になる',
    byJ.get('hamamatsu').landRoutes.map((r) => r.to).sort().join(',') === 'nagoya,tokyo'
    && byJ.get('miyazaki').landRoutes.map((r) => r.to).sort().join(',') === 'kagoshima,saiki'
    && byJ.get('obihiro').landRoutes.map((r) => r.to).sort().join(',') === 'kushiro,sapporo'
    && byJ.get('wakkanai').landRoutes.map((r) => r.to).sort().join(',') === 'asahikawa,toyohara'
    && byJ.get('rumoi').landRoutes.map((r) => r.to).join(',') === 'sapporo'
    && byJ.get('matsuyama').routes.map((r) => r.to).sort().join(',') === 'hiroshima,kochi,kure,takamatsu'
    && stJ.bases.every((b) => (b.routes || []).length + (b.landRoutes || []).length > 0));
  const rawOldJ = JSON.parse(api.exportStrategicSaveData(stJ));
  rawOldJ.bases = rawOldJ.bases.filter((b) => !Object.keys(specJ).includes(b.id));
  const restoredJ = api.importStrategicSaveData(JSON.stringify(rawOldJ));
  const occJ = JSON.parse(JSON.stringify(rawOldJ));
  occJ.eraYear = 1942;
  occJ.bases.find((b) => b.id === 'nagoya').owner = 'DE';
  occJ.bases.find((b) => b.id === 'takamatsu').owner = 'UK';
  const restoredOccJ = api.importStrategicSaveData(JSON.stringify(occJ));
  check('日本本土7件: 旧セーブ補完で450拠点へ戻り、占領追随と同盟非追随が働く',
    restoredJ.bases.length === EXPECTED_BASE_COUNT
    && Object.entries(specJ).every(([id, [, , , men]]) =>
      menJ(restoredJ.bases.find((b) => b.id === id)) === men)
    && restoredOccJ.bases.find((b) => b.id === 'hamamatsu').owner === 'DE'
    && restoredOccJ.bases.find((b) => b.id === 'matsuyama').owner === 'JP');
  // 監査2027-01-01: 予讃線は四国内の陸上鉄道（連絡路名でroad化・渡船要衝・標準軌に
  // ならない）、根室・宗谷・留萌本線も狭軌。鹿児島—宮崎海路は日向灘沿岸航路で
  // 外洋ゲート経由206nm（直線の4.3倍）にならない
  const railJ = (x, y) => byJ.get(x).landRoutes.find((r) => r.to === y);
  check('日本本土7件監査: 予讃・根室・宗谷・留萌は狭軌鉄道（容量385）で渡船要衝なし、宮崎—鹿児島海路は沿岸航路',
    [['matsuyama', 'takamatsu'], ['obihiro', 'sapporo'], ['kushiro', 'obihiro'],
     ['wakkanai', 'asahikawa'], ['rumoi', 'sapporo']].every(([x, y]) => {
      const r = railJ(x, y);
      return r && r.kind === 'railway' && r.gauge === 'narrow' && r.capacity === 385 && !r.chokepoint;
    })
    && byJ.get('miyazaki').routes.find((r) => r.to === 'kagoshima').nm <= 150,
    `matsuyama=${JSON.stringify(railJ('matsuyama', 'takamatsu'))} seaNm=${byJ.get('miyazaki').routes.find((r) => r.to === 'kagoshima').nm}`);
  // 歴史考証2027-01-01: 1941年12月も松山（1943年使用開始）・宮崎（赤江1943年）・
  // 稚内（声問未成）は飛行場Lv0、釧路愛国（1938年完成）はLv1
  // 1941年シナリオはdisabledで状態生成が1935年へ落ちるため、拠点生成を直接呼ぶ
  const by41J = new Map(world.createStrategicBases('long_1941_12_07').map((b) => [b.id, b]));
  check('日本本土7件歴史考証: 1941年飛行場は浜松2・釧路1・帯広1、松山・宮崎・稚内・留萌0',
    by41J.get('hamamatsu').airbaseLv === 2 && by41J.get('kushiro').airbaseLv === 1
    && by41J.get('obihiro').airbaseLv === 1
    && ['matsuyama', 'miyazaki', 'wakkanai', 'rumoi'].every((id) => by41J.get(id).airbaseLv === 0),
    ['hamamatsu', 'matsuyama', 'miyazaki', 'kushiro', 'obihiro', 'wakkanai', 'rumoi']
      .map((id) => `${id}=${by41J.get(id).airbaseLv}`).join(' '));
  const rawJ = api.exportStrategicSaveData(stJ);
  check('日本本土7件: 初期セーブが760,000文字ガード内に余裕を持って収まる',
    rawJ.length < 760000, `chars=${rawJ.length} margin=${760000 - rawJ.length}`);
} catch (e) { check('日本本土7拠点追加回帰', false, e.stack); }

// セーブ余裕作り: 拠点既定値省略（2027-01-01）
console.log('[セーブ余裕作り] 拠点既定値省略・旧形式互換・改竄耐性');
try {
  const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const tokyoS = stS.bases.find((b) => b.id === 'tokyo');
  tokyoS.fortLevel = 3; tokyoS.fortIntegrity = 0; tokyoS.minefields = 2;
  tokyoS.equipmentStock = { type38_75mm: 0, type92_hmg: 5 };
  tokyoS.airUnits = { ...tokyoS.airUnits, zero_fighter: 0 };
  const inlandS = stS.bases.find((b) => b.portLv === 0 && b.airbaseLv === 0);
  inlandS.heavyOil = 0; inlandS.iron = 0; inlandS.industry = {};
  inlandS.airUnits = {}; inlandS.groundUnits = [];
  const rawS = api.exportStrategicSaveData(stS);
  const parsedS = JSON.parse(rawS);
  const pInlandS = parsedS.bases.find((b) => b.id === inlandS.id);
  const pTokyoS = parsedS.bases.find((b) => b.id === 'tokyo');
  check('既定値省略: マーカー付きで0/false/null/空・security70・allyBurdenFactor1を保存しない',
    parsedS.baseDefaultsOmitted === 1 && parsedS.saveFormatVersion === 3
    && ['portLv', 'airbaseLv', 'crudeOil', 'heavyOil', 'iron', 'industry', 'airUnits',
      'groundUnits', 'security', 'allyBurdenFactor', 'runwayDamage', 'occupationResistance']
      .every((k) => !(k in pInlandS) || inlandS[k] !== undefined && inlandS[k] !== 0 && inlandS[k] !== 70 && inlandS[k] !== 1)
    && !parsedS.bases.some((b) => b.ordnanceState && 'rearmTurnsLeft' in b.ordnanceState
      && b.ordnanceState.rearmTurnsLeft === 0)
    && rawS.length < 720000 /* 450拠点 */ ,
    `chars=${rawS.length} margin=${760000 - rawS.length}`);
  check('既定値省略: 非既定値とfortIntegrity0は残り、入れ子0項目だけ落ちる',
    pTokyoS.fortLevel === 3 && pTokyoS.fortIntegrity === 0 && pTokyoS.minefields === 2
    && pTokyoS.equipmentStock.type92_hmg === 5 && !('type38_75mm' in pTokyoS.equipmentStock)
    && !('zero_fighter' in (pTokyoS.airUnits || {}))
    && tokyoS.equipmentStock.type38_75mm === 0 && tokyoS.airUnits.zero_fighter === 0);
  const backS = api.importStrategicSaveData(rawS);
  const FIELDS_S = ['owner', 'portLv', 'airbaseLv', 'isDockyard', 'security', 'allyBurdenFactor',
    'occupationResistance', 'beachThroughput', 'runwayLength', 'runwayDamage', 'crudeOil',
    'heavyOil', 'diesel', 'avgas', 'ironOre', 'iron', 'bauxite', 'aluminum', 'cement', 'coal',
    'scrapIron', 'machineTools', 'ammo', 'food', 'water'];
  const fieldDiffsS = [];
  stS.bases.forEach((b) => {
    const r = backS.bases.find((x) => x.id === b.id);
    FIELDS_S.forEach((f) => {
      const a = b[f] ?? (f === 'security' ? 70 : f === 'allyBurdenFactor' ? 1 : 0);
      if (a !== r[f]) fieldDiffsS.push(`${b.id}.${f}:${a}->${r[f]}`);
    });
    const ik = new Set([...Object.keys(b.industry || {}), ...Object.keys(r.industry || {})]);
    // industry空拠点への史実工場下限補完（既存仕様）は旧形式でも同じため、
    // ここでは保存前にあった工業Lvが減らないことだけ見る
    ik.forEach((k) => { if ((r.industry?.[k] || 0) < (b.industry?.[k] || 0)) fieldDiffsS.push(`${b.id}.industry.${k}`); });
    const ak = new Set([...Object.keys(b.airUnits || {}), ...Object.keys(r.airUnits || {})]);
    ak.forEach((k) => { if ((b.airUnits?.[k] || 0) !== (r.airUnits?.[k] || 0)) fieldDiffsS.push(`${b.id}.airUnits.${k}`); });
    if ((b.groundUnits || []).length !== (r.groundUnits || []).length) fieldDiffsS.push(`${b.id}.groundUnits`);
  });
  const rInlandS = backS.bases.find((b) => b.id === inlandS.id);
  check('既定値省略: 往復で全拠点の主要フィールドが意味論的に一致する',
    backS.bases.length === EXPECTED_BASE_COUNT && fieldDiffsS.length === 0
    && rInlandS.portLv === 0 && rInlandS.heavyOil === 0 && rInlandS.iron === 0
    && rInlandS.security === 70 && rInlandS.allyBurdenFactor === 1
    && rInlandS.groundBattle === null && rInlandS.accessOwner === null
    && backS.bases.every((b) => b.ordnanceState?.rearmTurnsLeft === 0
      || (b.ordnanceState?.rearmTurnsLeft || 0) > 0),
    fieldDiffsS.slice(0, 10).join(','));
  // 再保存の安定性: 読込後の再書き出しもガード内・拠点部が安定する
  const rawS2 = api.exportStrategicSaveData(backS);
  const rawS3 = api.exportStrategicSaveData(api.importStrategicSaveData(rawS2));
  check('既定値省略: 読込後の再保存も760,000文字内・拠点部が安定する',
    rawS2.length < 760000
    && JSON.stringify(JSON.parse(rawS2).bases) === JSON.stringify(JSON.parse(rawS3).bases),
    `chars2=${rawS2.length} chars3=${rawS3.length}`);
  // 旧形式（既定値明示・マーカーなし）も同じ状態へ読める
  const DEF_S = { portLv: 0, airbaseLv: 0, runwayLength: 0, beachThroughput: 0, runwayDamage: 0,
    fortLevel: 0, minefields: 0, prepSuppressTurns: 0, prepSuppressPower: 0, occupationResistance: 0,
    operationResolvedTurn: 0, operationExecutedTurn: 0, security: 70, allyBurdenFactor: 1,
    isDockyard: false, groundBattle: null, lastOperationReport: null, accessOwner: null,
    industry: {}, airUnits: {}, equipmentStock: {}, facilities: {}, knownBy: {}, groundUnits: [],
    airRepairQueue: [], crudeOil: 0, heavyOil: 0, diesel: 0, avgas: 0, ironOre: 0, iron: 0,
    bauxite: 0, aluminum: 0, cement: 0, coal: 0, scrapIron: 0, machineTools: 0, ammo: 0,
    food: 0, water: 0 };
  const oldFormS = JSON.parse(rawS);
  delete oldFormS.baseDefaultsOmitted;
  oldFormS.bases.forEach((b) => {
    Object.entries(DEF_S).forEach(([k, v]) => {
      if (!(k in b)) b[k] = Array.isArray(v) ? [] : (v && typeof v === 'object' ? {} : v);
    });
    if (b.ordnanceState && !('rearmTurnsLeft' in b.ordnanceState)) b.ordnanceState.rearmTurnsLeft = 0;
  });
  const backOldS = api.importStrategicSaveData(JSON.stringify(oldFormS));
  const oldDiffsS = [];
  backS.bases.forEach((b) => {
    const r = backOldS.bases.find((x) => x.id === b.id);
    FIELDS_S.forEach((f) => { if (b[f] !== r[f]) oldDiffsS.push(`${b.id}.${f}`); });
  });
  check('既定値省略: 旧形式（明示・マーカーなし）も新形式と同じ状態へ読める',
    backOldS.bases.length === EXPECTED_BASE_COUNT && oldDiffsS.length === 0,
    oldDiffsS.slice(0, 10).join(','));
  // マーカーなし欠落は従来移行（初期定義からの種付け）を維持する
  const legacyS = JSON.parse(rawS);
  delete legacyS.baseDefaultsOmitted;
  legacyS.bases.forEach((b) => { delete b.scrapIron; delete b.machineTools; });
  const backLegacyS = api.importStrategicSaveData(JSON.stringify(legacyS));
  check('既定値省略: マーカーなし旧セーブの欠落は従来どおり初期値で補完される',
    backLegacyS.bases.find((b) => b.id === 'tokyo').scrapIron > 0
    && backLegacyS.bases.find((b) => b.id === 'tokyo').machineTools > 0);
  // 改竄・型異常（マーカーあり）で例外死・復活・暴走しない
  const tamS = JSON.parse(rawS);
  const tbS = tamS.bases.find((b) => b.id === 'tokyo');
  tbS.portLv = 'x'; tbS.security = null; tbS.industry = 'boom'; tbS.airUnits = [1, 2];
  tbS.groundUnits = 'x'; tbS.crudeOil = -50; tbS.beachThroughput = 1e12;
  tbS.runwayLength = 'abc'; tbS.isDockyard = 'yes'; tbS.knownBy = 42;
  tbS.ordnanceState = { mode: 'bomb', rearmTurnsLeft: 'zz' };
  const tb2S = tamS.bases.find((b) => b.id === 'osaka');
  tb2S.portLv = '3'; tb2S.security = '55';
  let backTamS = null;
  try { backTamS = api.importStrategicSaveData(JSON.stringify(tamS)); } catch { /* 下で判定 */ }
  const rTamS = backTamS?.bases.find((b) => b.id === 'tokyo');
  check('既定値省略: 型異常・巨大値でも読込でき既定・上限へ寄る',
    Boolean(backTamS) && rTamS.portLv === 0 && rTamS.security === 70
    && rTamS.crudeOil === 0 && rTamS.beachThroughput === 0 && rTamS.runwayLength === 0
    && Array.isArray(rTamS.groundUnits) && rTamS.ordnanceState.rearmTurnsLeft === 0
    && backTamS.bases.find((b) => b.id === 'osaka').portLv === 3
    && backTamS.bases.find((b) => b.id === 'osaka').security === 55
    && api.exportStrategicSaveData(backTamS).length < 760000);
} catch (e) { check('セーブ余裕作り（拠点既定値省略）回帰', false, e.stack); }


// 第1候補群8拠点追加（401→409、2027-01-01）: tier3工業ゼロ純増・旧セーブ補完
console.log('[第1候補群8拠点追加] 哈密・喀什・通遼・江陵・シブ・ヴィザガパタム・マウントアイザ・アルバカーキ');
try {
  const stG = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byG = new Map(stG.bases.map((b) => [b.id, b]));
  const menG = (b) => (b.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  // [所有, 人口(万), 飛行場1935, 港, 守備, 短縮名]。史実根拠は
  // docs/base-addition-first-group-history-audit-2027-01-01.md（哈密空港1932年
  // 完成、喀什は1934年省政権復帰で馬木提部2,000+省軍400・ソ連建設飛行場実在、
  // 江陵飛行場1939年頃開設、シブ飛行場は占領期Tekuが最初・人口は1947年9,983人で
  // 1万人、ヴィザガパタム内港1933年開港・守備は港湾警備級300、マウントアイザ
  // 鉄道1929年開通・飛行場1934年実在、アルバカーキ空港1928/29年開港）
  const specG = { hami: ['CN', 3, 1, 0, 800, '哈密'], kashgar: ['CN', 5, 1, 0, 2400, '喀什'],
    tongliao: ['MAN', 5, 0, 0, 600, '通遼'], gangneung: ['JP', 3, 0, 1, 300, '江陵'],
    sibu: ['UK', 1, 0, 2, 100, 'シブ'], visakhapatnam: ['UK', 6, 0, 3, 300, 'ヴィザガパタム'],
    mount_isa: ['AU', 0, 1, 0, 50, 'マウントアイザ'], albuquerque: ['US', 3, 1, 0, 100, 'アルバカーキ'] };
  check('第1候補群: 450拠点で所有・tier3・人口・飛行場/港・守備・短縮名が設計どおり、工業ゼロ',
    stG.bases.length === EXPECTED_BASE_COUNT && EXPECTED_BASE_COUNT === 450
    && Object.entries(specG).every(([id, [owner, pop, air, port, men, short]]) => {
      const b = byG.get(id);
      return b.owner === owner && b.tier === 3 && b.population === pop && b.short === short
        && b.airbaseLv === air && b.portLv === port && menG(b) === men
        && !Object.values(b.industry || {}).some((v) => v > 0);
    }),
    Object.keys(specG).map((id) => `${id}=${byG.get(id).owner}/${byG.get(id).population}/${menG(byG.get(id))}`).join(' '));
  const popG = (owner) => stG.bases.filter((b) => b.owner === owner)
    .reduce((a, b) => a + (b.population || 0), 0);
  const indG = (owner, k) => stG.bases.filter((b) => b.owner === owner)
    .reduce((a, b) => a + (b.industry?.[k] || 0), 0);
  check('第1候補群: 陣営別人口はCN1,814・JP2,023・MAN305・UK901・AU384・US400万、工業総量不変、スコア660',
    popG('CN') === 1866 && popG('JP') === 2023 && popG('MAN') === 308 && popG('UK') === 901
    && popG('AU') === 384 && popG('US') === 400
    && indG('JP', 'militaryFactory') === 28 && indG('JP', 'civilianFactory') === 52
    && indG('CN', 'militaryFactory') === 9 && indG('UK', 'civilianFactory') === 25
    && indG('US', 'militaryFactory') === 24 && indG('AU', 'civilianFactory') === 16
    && indG('MAN', 'civilianFactory') === 20
    && globalThis.SolomonHistorical.strategicScore(stG, 'JP').total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */,
    `CN=${popG('CN')} JP=${popG('JP')} UK=${popG('UK')} US=${popG('US')}`);
  const landG = (id) => byG.get(id).landRoutes.map((r) => r.to).sort().join(',');
  const seaG = (id) => byG.get(id).routes.map((r) => r.to).sort().join(',');
  check('第1候補群: 接続は実経路どおりで孤立ゼロ、分割辺（西北公路・東海岸・ATSF）が成立する',
    landG('hami') === 'dunhuang,urumqi' && landG('kashgar') === 'aksu,alma_ata,hotan'
    && landG('tongliao') === 'jinzhou,siping' && landG('gangneung') === 'keijo'
    && seaG('gangneung') === 'busan,wonsan' && landG('sibu') === 'miri' && seaG('sibu') === 'kuching,miri'
    && landG('visakhapatnam') === 'calcutta,madras' && seaG('visakhapatnam') === 'calcutta,madras'
    && landG('mount_isa') === 'townsville' && landG('albuquerque') === 'denver,el_paso'
    && !byG.get('kuching').landRoutes.some((r) => r.to === 'miri')
    && !byG.get('denver').landRoutes.some((r) => r.to === 'el_paso')
    && !byG.get('calcutta').landRoutes.some((r) => r.to === 'madras')
    && !byG.get('urumqi').landRoutes.some((r) => r.to === 'yumen')
    && stG.bases.every((b) => (b.routes || []).length + (b.landRoutes || []).length > 0));
  const railG = (x, y) => byG.get(x).landRoutes.find((r) => r.to === y);
  check('第1候補群: 軌間・容量・要衝が実態どおり（広軌東海岸・狭軌QLD・公路容量・峠要衝）',
    railG('calcutta', 'visakhapatnam').gauge === 'broad' && railG('calcutta', 'visakhapatnam').capacity === 330
    && railG('visakhapatnam', 'madras').capacity === 550
    && railG('townsville', 'mount_isa').gauge === 'narrow' && railG('townsville', 'mount_isa').capacity === 385
    && railG('siping', 'tongliao').capacity === 495 && railG('tongliao', 'jinzhou').capacity === 495
    && railG('urumqi', 'hami').kind === 'road' && railG('urumqi', 'hami').capacity === 80
    && railG('kuqa', 'urumqi').capacity === 50 && railG('kashgar', 'aksu').capacity === 50
    && railG('kashgar', 'alma_ata').capacity === 30 && railG('kashgar', 'alma_ata').chokepoint === 'pass'
    && railG('keijo', 'gangneung').capacity === 96 && railG('keijo', 'gangneung').chokepoint === 'pass'
    && railG('denver', 'albuquerque').capacity === 297 && railG('denver', 'albuquerque').chokepoint === 'pass'
    && railG('albuquerque', 'el_paso').capacity === 495
    && railG('siping', 'tongliao').name.includes('四鄭線・大鄭線')
    && railG('tongliao', 'jinzhou').name.includes('大鄭線・奉山線')
    && byG.get('sibu').routes.find((r) => r.to === 'kuching').kind === 'river');
  const rawOldG = JSON.parse(api.exportStrategicSaveData(stG));
  rawOldG.bases = rawOldG.bases.filter((b) => !Object.keys(specG).includes(b.id));
  const restoredG = api.importStrategicSaveData(JSON.stringify(rawOldG));
  const occG = JSON.parse(JSON.stringify(rawOldG));
  occG.eraYear = 1942;
  occG.bases.find((b) => b.id === 'urumqi').owner = 'JP'; // 枢軸占領時は追随（同盟・中立所有では非追随）
  occG.bases.find((b) => b.id === 'keijo').owner = 'DE'; // 枢軸占領時は追随
  occG.bases.find((b) => b.id === 'el_paso').owner = 'DE';
  occG.bases.find((b) => b.id === 'madras').owner = 'JP';
  const restoredOccG = api.importStrategicSaveData(JSON.stringify(occG));
  const allyG = JSON.parse(JSON.stringify(rawOldG));
  allyG.eraYear = 1942;
  allyG.bases.find((b) => b.id === 'kuching').owner = 'AU'; // UKの同盟側所有では非追随
  const restoredAllyG = api.importStrategicSaveData(JSON.stringify(allyG));
  check('第1候補群: 旧セーブ補完で450拠点へ戻り、占領追随と同盟非追随が働く',
    restoredG.bases.length === EXPECTED_BASE_COUNT
    && Object.entries(specG).every(([id, [owner, , , , men]]) => {
      const b = restoredG.bases.find((x) => x.id === id);
      return b.owner === owner && menG(b) === men;
    })
    && restoredOccG.bases.find((b) => b.id === 'hami').owner === 'JP'
    && restoredOccG.bases.find((b) => b.id === 'kashgar').owner === 'JP'
    && restoredOccG.bases.find((b) => b.id === 'gangneung').owner === 'DE'
    && restoredOccG.bases.find((b) => b.id === 'albuquerque').owner === 'DE'
    && restoredOccG.bases.find((b) => b.id === 'visakhapatnam').owner === 'JP'
    && restoredAllyG.bases.find((b) => b.id === 'sibu').owner === 'UK',
    `hami=${restoredOccG.bases.find((b) => b.id === 'hami').owner} sibu=${restoredAllyG.bases.find((b) => b.id === 'sibu').owner}`);
  // 1941年12月: 哈密・喀什・マウントアイザ・江陵（1939年頃開設）・
  // ヴィザガパタムLv1、アルバカーキ市営空港Lv2、通遼・シブは飛行場なしLv0
  const by41G = new Map(world.createStrategicBases('long_1941_12_07').map((b) => [b.id, b]));
  check('第1候補群歴史考証: 1941年飛行場は哈密1・喀什1・マウントアイザ1・江陵1・ヴィザガパタム1・アルバカーキ2、通遼・シブ0',
    by41G.get('hami').airbaseLv === 1 && by41G.get('kashgar').airbaseLv === 1
    && by41G.get('mount_isa').airbaseLv === 1 && by41G.get('gangneung').airbaseLv === 1
    && by41G.get('visakhapatnam').airbaseLv === 1 && by41G.get('albuquerque').airbaseLv === 2
    && ['tongliao', 'sibu'].every((id) => by41G.get(id).airbaseLv === 0)
    && ['hami', 'kashgar', 'tongliao', 'mount_isa', 'albuquerque']
      .every((id) => by41G.get(id).portLv === 0 && by41G.get(id).maxPortLv === 0),
    Object.keys(specG).map((id) => `${id}=${by41G.get(id).airbaseLv}`).join(' '));
  const rawG = api.exportStrategicSaveData(stG);
  check('第1候補群: 初期セーブが760,000文字ガード内に余裕を持って収まる',
    rawG.length < 760000, `chars=${rawG.length} margin=${760000 - rawG.length}`);
} catch (e) { check('第1候補群8拠点追加回帰', false, e.stack); }

// 第1候補群＋セーブ既定値省略コード監査（2027-01-01）:
// docs/base-addition-first-group-audit-2027-01-01.md
console.log('[第1候補群監査] 再保存安定・鉄道既定省略・型異常・接続地理・追随');
try {
  const NEW8A = ['hami', 'kashgar', 'tongliao', 'gangneung', 'sibu',
    'visakhapatnam', 'mount_isa', 'albuquerque'];
  // 再保存を3巡しても760,000文字ガード内・拠点部と鉄道部が安定する
  // （監査前は1巡目759,277文字・2巡目761,577文字でガード超過。
  // 読込生成の historical.railways 既定367件と tradePools null項目の
  // 増殖が主因で、書き出し側の既定省略で是正した）
  let stA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const cycleCharsA = [];
  let prevBasesA = null;
  let basesStableA = true;
  for (let i = 0; i < 4; i++) {
    const rawA = api.exportStrategicSaveData(stA);
    cycleCharsA.push(rawA.length);
    const basesJsonA = JSON.stringify(JSON.parse(rawA).bases);
    if (prevBasesA !== null && i >= 2 && basesJsonA !== prevBasesA) basesStableA = false;
    prevBasesA = basesJsonA;
    stA = api.importStrategicSaveData(rawA);
  }
  check('監査: 読込→再保存を3巡しても760,000文字内・拠点部が安定する',
    cycleCharsA.every((n) => n < 760000) && basesStableA
    && stA.bases.length === EXPECTED_BASE_COUNT,
    `chars=${cycleCharsA.join('/')}`);
  // 鉄道既定レコードは省略され、損傷・改軌したレコードだけ残って往復する
  const stRailA = api.importStrategicSaveData(
    api.exportStrategicSaveData(world.createStrategicScenarioState('long_1935_01_01', 'JP')));
  const railCountA = Object.keys(stRailA.historical.railways).length;
  const dmgIdA = 'calcutta|visakhapatnam';
  stRailA.historical.railways[dmgIdA] = { ...stRailA.historical.railways[dmgIdA],
    condition: 40, damagePct: 25 };
  stRailA.historical.railways['denver|albuquerque'] = {
    ...stRailA.historical.railways['denver|albuquerque'], doubleTrack: true };
  const snapRailA = JSON.stringify(stRailA.historical.railways);
  const rawRailA = api.exportStrategicSaveData(stRailA);
  const savedRailA = JSON.parse(rawRailA).historical.railways;
  const backRailA = api.importStrategicSaveData(rawRailA);
  check('監査: 鉄道既定レコードは省略され損傷・複線化分だけ残り、読込で全区間再生成される',
    Object.keys(savedRailA).length === 2
    && savedRailA[dmgIdA].condition === 40 && savedRailA[dmgIdA].damagePct === 25
    && savedRailA['denver|albuquerque'].doubleTrack === true
    && Object.keys(backRailA.historical.railways).length === railCountA
    && backRailA.historical.railways[dmgIdA].condition === 40
    && JSON.stringify(stRailA.historical.railways) === snapRailA,
    `saved=${Object.keys(savedRailA).join(',')} regen=${Object.keys(backRailA.historical.railways).length}/${railCountA}`);
  // 型異常の残留是正: null既定項目・knownBy・兵装転換・要塞耐久
  const rawTamA = JSON.parse(api.exportStrategicSaveData(
    world.createStrategicScenarioState('long_1935_01_01', 'JP')));
  Object.assign(rawTamA.bases.find((b) => b.id === 'tokyo'), {
    groundBattle: 'x', lastOperationReport: 42,
    knownBy: { JP: 'x', US: 1, ZZ: true }, ordnanceState: 'x', fortIntegrity: -50 });
  Object.assign(rawTamA.bases.find((b) => b.id === 'kure'), {
    ordnanceState: { mode: 'bomb', rearmTurnsLeft: 1e9 }, fortIntegrity: 'x' });
  Object.assign(rawTamA.bases.find((b) => b.id === 'osaka'), {
    ordnanceState: { mode: 'bomb', rearmTurnsLeft: -5 }, fortIntegrity: 250 });
  const backTamA = api.importStrategicSaveData(JSON.stringify(rawTamA));
  const btA = backTamA.bases.find((b) => b.id === 'tokyo');
  const bkA = backTamA.bases.find((b) => b.id === 'kure');
  const boA = backTamA.bases.find((b) => b.id === 'osaka');
  check('監査: 型異常（文字列groundBattle等）が正規形へ寄り真値が増えない',
    btA.groundBattle === null && btA.lastOperationReport === null
    && btA.knownBy.JP === false && btA.knownBy.US === false && !('ZZ' in btA.knownBy)
    && btA.ordnanceState === undefined && btA.fortIntegrity === 0
    && bkA.ordnanceState.rearmTurnsLeft === 72 && bkA.fortIntegrity === undefined
    && boA.ordnanceState.rearmTurnsLeft === 0 && boA.fortIntegrity === 100);
  // マーカーの型違いでも補完が働き、省略値が初期定義から復活しない
  const stMarkA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stMarkA.bases.find((b) => b.id === 'gangneung').portLv = 0;
  stMarkA.bases.find((b) => b.id === 'hami').airbaseLv = 0;
  const rawMarkA = api.exportStrategicSaveData(stMarkA);
  check('監査: マーカーが文字列・数値・オブジェクトでも省略値が復活しない',
    ['1', 2, {}, []].every((mv) => {
      const p = JSON.parse(rawMarkA);
      p.baseDefaultsOmitted = mv;
      const r = api.importStrategicSaveData(JSON.stringify(p));
      return r.bases.find((b) => b.id === 'gangneung').portLv === 0
        && r.bases.find((b) => b.id === 'hami').airbaseLv === 0;
    }));
  // 接続地理: 全拠点到達可能・陸海とも双方向・新8件のviaは実座標で陸上
  const stGeoA = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byGeoA = new Map(stGeoA.bases.map((b) => [b.id, b]));
  const seenGeoA = new Set(['tokyo']);
  const queueGeoA = ['tokyo'];
  while (queueGeoA.length) {
    const cur = queueGeoA.pop();
    [...(byGeoA.get(cur).landRoutes || []), ...(byGeoA.get(cur).routes || [])]
      .forEach((r) => { if (!seenGeoA.has(r.to)) { seenGeoA.add(r.to); queueGeoA.push(r.to); } });
  }
  const symGeoA = stGeoA.bases.every((b) => ['landRoutes', 'routes'].every((k) =>
    (b[k] || []).every((r) => byGeoA.get(r.to)?.[k]?.some((x) => x.to === b.id))));
  const srA = globalThis.SolomonSeaRoute;
  const viaLandA = world.STRATEGIC_RAILWAYS
    .filter((d) => NEW8A.includes(d.from) || NEW8A.includes(d.to))
    .every((d) => (d.via || []).length > 0
      && d.via.every(([la, lo]) => srA.isLand(la, lo)));
  check('監査: 全450拠点が陸海グラフで到達可能・双方向対称・新8件のviaは陸上実座標',
    seenGeoA.size === EXPECTED_BASE_COUNT && symGeoA && viaLandA,
    `reach=${seenGeoA.size} sym=${symGeoA} viaLand=${viaLandA}`);
  // 旧セーブ補完の追随判定を集約側所有者ごとに固定する
  const rawOldA = JSON.parse(api.exportStrategicSaveData(stGeoA));
  rawOldA.bases = rawOldA.bases.filter((b) => !NEW8A.includes(b.id));
  const aggOfA = { hami: 'urumqi', kashgar: 'urumqi', tongliao: 'siping',
    gangneung: 'keijo', sibu: 'kuching', visakhapatnam: 'madras',
    mount_isa: 'townsville', albuquerque: 'el_paso' };
  const followA = (id, aggOwner) => {
    const p = JSON.parse(JSON.stringify(rawOldA));
    p.eraYear = 1942;
    p.bases.find((b) => b.id === aggOfA[id]).owner = aggOwner;
    return api.importStrategicSaveData(JSON.stringify(p)).bases.find((b) => b.id === id).owner;
  };
  check('監査: 集約側の枢軸占領では追随し、同盟・中立・SU所有では非追随',
    NEW8A.every((id) => followA(id, 'JP') === 'JP' || id === 'gangneung')
    && followA('gangneung', 'DE') === 'DE' && followA('tongliao', 'CN') === 'CN'
    && followA('sibu', 'AU') === 'UK' && followA('mount_isa', 'US') === 'AU'
    && followA('albuquerque', 'UK') === 'US' && followA('hami', 'SU') === 'CN'
    && followA('visakhapatnam', 'NEUTRAL') === 'UK');
} catch (e) { check('第1候補群監査回帰', false, e.stack); }


// 中国本土推し8拠点追加（409→417、2027-01-01）: tier3工業ゼロ純増・旧セーブ補完
console.log('[中国本土推し8拠点追加] 伊寧・阿克蘇・西寧・煙台・梧州・百色・万県・個旧');
try {
  const stC = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byC = new Map(stC.bases.map((b) => [b.id, b]));
  const menC = (b) => (b.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const specC = { yining: [4, 0, 0, 600, '伊寧'], aksu: [3, 0, 0, 400, '阿克蘇'],
    xining: [5, 1, 0, 1200, '西寧'], yantai: [8, 0, 2, 300, '煙台'],
    wuzhou: [6, 0, 2, 300, '梧州'], baise: [2, 0, 1, 200, '百色'],
    wanxian: [8, 0, 2, 300, '万県'], gejiu: [5, 0, 0, 300, '個旧'] };
  check('中国本土推し8件: 450拠点で所有CN・tier3・人口・飛行場/港・守備・短縮名が設計どおり、工業ゼロ',
    stC.bases.length === EXPECTED_BASE_COUNT && EXPECTED_BASE_COUNT === 450
    && Object.entries(specC).every(([id, [pop, air, port, men, short]]) => {
      const b = byC.get(id);
      return b.owner === 'CN' && b.tier === 3 && b.population === pop && b.short === short
        && b.airbaseLv === air && b.portLv === port && menC(b) === men
        && !Object.values(b.industry || {}).some((v) => v > 0);
    }),
    Object.keys(specC).map((id) => `${id}=${byC.get(id).population}/${menC(byC.get(id))}`).join(' '));
  const popC = (owner) => stC.bases.filter((b) => b.owner === owner)
    .reduce((a, b) => a + (b.population || 0), 0);
  check('中国本土推し8件: CN人口1,866万（推し8件+41万・第2群+52万、多倫はMAN）、日本初期スコア660不変',
    popC('CN') === 1866 && popC('JP') === 2023
    && globalThis.SolomonHistorical.strategicScore(stC, 'JP').total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */,
    `CN=${popC('CN')}`);
  const landC = (id) => byC.get(id).landRoutes.map((r) => r.to).sort().join(',');
  const seaC = (id) => byC.get(id).routes.map((r) => r.to).sort().join(',');
  check('中国本土推し8件: 接続は実経路どおりで孤立ゼロ、分割辺5件が成立する',
    landC('yining') === 'alma_ata,tacheng,urumqi' && landC('aksu') === 'kashgar,kuqa'
    && landC('xining') === 'lanzhou,lhasa,zhangye' && landC('yantai') === 'jinan'
    && seaC('yantai') === 'dalian,qingdao' && landC('wuzhou') === 'liuzhou'
    && seaC('wuzhou') === 'guangzhou,nanning' && landC('baise') === 'kunming,nanning,xingyi'
    && seaC('baise') === 'nanning' && landC('wanxian') === 'chongqing,yichang'
    && seaC('wanxian') === 'chongqing,yichang' && landC('gejiu') === 'hanoi,kunming'
    && !byC.get('kashgar').landRoutes.some((r) => r.to === 'urumqi')
    && !byC.get('lanzhou').landRoutes.some((r) => r.to === 'lhasa')
    && !byC.get('nanning').landRoutes.some((r) => r.to === 'kunming')
    && !byC.get('yichang').landRoutes.some((r) => r.to === 'chongqing')
    && !byC.get('hanoi').landRoutes.some((r) => r.to === 'kunming')
    && stC.bases.every((b) => (b.routes || []).length + (b.landRoutes || []).length > 0));
  const railC = (x, y) => byC.get(x).landRoutes.find((r) => r.to === y);
  check('中国本土推し8件: 軌間・容量・要衝・河川港が実態どおり',
    railC('gejiu', 'hanoi').gauge === 'metre' && railC('gejiu', 'hanoi').capacity === 215
    && railC('gejiu', 'kunming').capacity === 215
    && railC('yining', 'alma_ata').capacity === 50 && railC('kuqa', 'urumqi').capacity === 50
    && railC('xining', 'lhasa').capacity === 21 && railC('xining', 'zhangye').capacity === 96
    && railC('wanxian', 'yichang').capacity === 297 && railC('wanxian', 'chongqing').capacity === 495
    && byC.get('wuzhou').riverPort && byC.get('baise').riverPort && byC.get('wanxian').riverPort
    && byC.get('nanning').riverPort && byC.get('nanning').portLv === 1
    && !byC.get('wuzhou').canLand && !byC.get('wanxian').canLand && byC.get('yantai').canLand
    && byC.get('wuzhou').routes.find((r) => r.to === 'guangzhou').kind === 'river'
    && byC.get('baise').routes.find((r) => r.to === 'nanning').kind === 'river');
  const rawOldC = JSON.parse(api.exportStrategicSaveData(stC));
  rawOldC.bases = rawOldC.bases.filter((b) => !Object.keys(specC).includes(b.id));
  const restoredC = api.importStrategicSaveData(JSON.stringify(rawOldC));
  const occC = JSON.parse(JSON.stringify(rawOldC));
  occC.eraYear = 1942;
  occC.bases.find((b) => b.id === 'urumqi').owner = 'JP';
  occC.bases.find((b) => b.id === 'qingdao').owner = 'JP';
  occC.bases.find((b) => b.id === 'kunming').owner = 'JP';
  const restoredOccC = api.importStrategicSaveData(JSON.stringify(occC));
  const allyC = JSON.parse(JSON.stringify(rawOldC));
  allyC.eraYear = 1942;
  allyC.bases.find((b) => b.id === 'lanzhou').owner = 'SU';
  const restoredAllyC = api.importStrategicSaveData(JSON.stringify(allyC));
  check('中国本土推し8件: 旧セーブ補完で450拠点へ戻り、占領追随と同盟非追随が働く',
    restoredC.bases.length === EXPECTED_BASE_COUNT
    && Object.entries(specC).every(([id, [, , , men]]) => {
      const b = restoredC.bases.find((x) => x.id === id);
      return b.owner === 'CN' && menC(b) === men;
    })
    && restoredOccC.bases.find((b) => b.id === 'yining').owner === 'JP'
    && restoredOccC.bases.find((b) => b.id === 'aksu').owner === 'JP'
    && restoredOccC.bases.find((b) => b.id === 'yantai').owner === 'JP'
    && restoredOccC.bases.find((b) => b.id === 'gejiu').owner === 'JP'
    && restoredAllyC.bases.find((b) => b.id === 'xining').owner === 'CN',
    `yining=${restoredOccC.bases.find((b) => b.id === 'yining').owner} xining=${restoredAllyC.bases.find((b) => b.id === 'xining').owner}`);
  const by41C = new Map(world.createStrategicBases('long_1941_12_07').map((b) => [b.id, b]));
  check('中国本土推し8件歴史考証: 1941年飛行場は西寧1のみ、他は0',
    by41C.get('xining').airbaseLv === 1
    && ['yining', 'aksu', 'yantai', 'wuzhou', 'baise', 'wanxian', 'gejiu']
      .every((id) => by41C.get(id).airbaseLv === 0)
    && ['yining', 'aksu', 'xining', 'gejiu'].every((id) => by41C.get(id).maxPortLv === 0));
  check('中国本土推し8件監査: 分割5ペアに陸海とも直通辺がなく、南寧—梧州河川辺と南寧港上限がある',
    [['kashgar','urumqi'],['lanzhou','lhasa'],['nanning','kunming'],['yichang','chongqing'],['hanoi','kunming']]
      .every(([x, y]) => !byC.get(x).landRoutes.some((r) => r.to === y)
        && !byC.get(x).routes.some((r) => r.to === y)
        && !byC.get(y).landRoutes.some((r) => r.to === x)
        && !byC.get(y).routes.some((r) => r.to === x))
    && byC.get('nanning').routes.find((r) => r.to === 'wuzhou')?.kind === 'river'
    && byC.get('nanning').maxPortLv === 3
    && byC.get('yining').landRoutes.find((r) => r.to === 'urumqi').nm < 320
    && byC.get('yantai').landRoutes.find((r) => r.to === 'jinan').nm < 260
    && byC.get('wuzhou').landRoutes.find((r) => r.to === 'liuzhou').nm < 200
    && byC.get('wanxian').landRoutes.find((r) => r.to === 'chongqing').nm < 160);
  const rawC = api.exportStrategicSaveData(stC);
  check('中国本土推し8件: 初期セーブが760,000文字ガード内に余裕を持って収まる',
    rawC.length < 760000, `chars=${rawC.length} margin=${760000 - rawC.length}`);
} catch (e) { check('中国本土推し8拠点追加回帰', false, e.stack); }


// 中国本土第2群15拠点追加（417→432、2027-01-01）: tier3工業ゼロ純増・旧セーブ補完
console.log('[中国本土第2群15拠点追加] 庫車・和田・塔城・阿勒泰・敦煌・武威・多倫・北海・宜賓・思茅・興義・臨汾・信陽・上饒・芷江');
try {
  const stD2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byD2 = new Map(stD2.bases.map((b) => [b.id, b]));
  const menD2 = (b) => (b.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
  const specD2 = { kuqa: [2, 300, '庫車'], hotan: [3, 300, '和田'], tacheng: [2, 300, '塔城'],
    altay: [2, 200, '阿勒泰'], dunhuang: [2, 200, '敦煌'], wuwei: [5, 500, '武威'],
    duolun: [3, 600, '多倫'], beihai: [5, 300, '北海'], yibin: [8, 300, '宜賓'],
    simao: [2, 200, '思茅'], xingyi: [3, 300, '興義'], linfen: [5, 500, '臨汾'],
    xinyang: [5, 500, '信陽'], shangrao: [5, 300, '上饒'], zhijiang: [3, 300, '芷江'] };
  check('中国本土第2群: 450拠点で所有CN・tier3・人口・守備・短縮名が設計どおり、工業ゼロ・1935年飛行場Lv0',
    stD2.bases.length === EXPECTED_BASE_COUNT && EXPECTED_BASE_COUNT === 450
    && Object.entries(specD2).every(([id, [pop, men, short]]) => {
      const b = byD2.get(id);
      return b.owner === (id === 'duolun' ? 'MAN' : 'CN') && b.tier === 3 && b.population === pop && b.short === short
        && b.airbaseLv === 0 && menD2(b) === men
        && !Object.values(b.industry || {}).some((v) => v > 0);
    })
    && byD2.get('beihai').portLv === 2 && byD2.get('yibin').portLv === 2
    && byD2.get('yibin').riverPort && !byD2.get('yibin').canLand);
  const popD2 = (owner) => stD2.bases.filter((b) => b.owner === owner)
    .reduce((a, b) => a + (b.population || 0), 0);
  check('中国本土第2群: CN人口1,866万（+52万、多倫はMAN）、日本初期スコア660不変',
    popD2('CN') === 1866 && popD2('JP') === 2023
    && globalThis.SolomonHistorical.strategicScore(stD2, 'JP').total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */);
  check('中国本土第2群: 分割6ペアに陸海とも直通辺がなく、接続で孤立ゼロ',
    [['aksu','urumqi'],['hami','yumen'],['zhangye','lanzhou'],['zhengzhou','wuhan'],
     ['zhengzhou','xiangyang'],['hangzhou','nanchang']]
      .every(([x, y]) => !byD2.get(x).landRoutes.some((r) => r.to === y)
        && !byD2.get(x).routes.some((r) => r.to === y)
        && !byD2.get(y).landRoutes.some((r) => r.to === x)
        && !byD2.get(y).routes.some((r) => r.to === x))
    && stD2.bases.every((b) => (b.routes || []).length + (b.landRoutes || []).length > 0)
    && byD2.get('beihai').routes.map((r) => r.to).sort().join(',') === 'haikou,zhanjiang'
    && byD2.get('yibin').routes.find((r) => r.to === 'chongqing').kind === 'river');
  const rawOldD2 = JSON.parse(api.exportStrategicSaveData(stD2));
  rawOldD2.bases = rawOldD2.bases.filter((b) => !Object.keys(specD2).includes(b.id));
  const restoredD2 = api.importStrategicSaveData(JSON.stringify(rawOldD2));
  const occD2 = JSON.parse(JSON.stringify(rawOldD2));
  occD2.eraYear = 1942;
  occD2.bases.find((b) => b.id === 'urumqi').owner = 'JP';
  occD2.bases.find((b) => b.id === 'wuhan').owner = 'JP';
  const restoredOccD2 = api.importStrategicSaveData(JSON.stringify(occD2));
  const allyD2 = JSON.parse(JSON.stringify(rawOldD2));
  allyD2.eraYear = 1942;
  allyD2.bases.find((b) => b.id === 'lanzhou').owner = 'SU';
  const restoredAllyD2 = api.importStrategicSaveData(JSON.stringify(allyD2));
  check('中国本土第2群: 旧セーブ補完で450拠点へ戻り、占領追随と同盟非追随が働く',
    restoredD2.bases.length === EXPECTED_BASE_COUNT
    && Object.entries(specD2).every(([id, [, men]]) => {
      const b = restoredD2.bases.find((x) => x.id === id);
      return b.owner === (id === 'duolun' ? 'MAN' : 'CN') && menD2(b) === men;
    })
    && restoredOccD2.bases.find((b) => b.id === 'kuqa').owner === 'JP'
    && restoredOccD2.bases.find((b) => b.id === 'xinyang').owner === 'JP'
    && restoredAllyD2.bases.find((b) => b.id === 'wuwei').owner === 'CN');
  const by41D2 = new Map(world.createStrategicBases('long_1941_12_07').map((b) => [b.id, b]));
  check('中国本土第2群歴史考証: 1941年飛行場は芷江Lv1のみ、他はLv0',
    by41D2.get('zhijiang').airbaseLv === 1
    && Object.keys(specD2).filter((id) => id !== 'zhijiang')
      .every((id) => by41D2.get(id).airbaseLv === 0));
  const rawD2 = api.exportStrategicSaveData(stD2);
  check('中国本土第2群: 初期セーブが760,000文字ガード内に収まる',
    rawD2.length < 760000, `chars=${rawD2.length} margin=${760000 - rawD2.length}`);
} catch (e) { check('中国本土第2群15拠点追加回帰', false, e.stack); }


// 追加拠点残り18件（432→450）＋セーブ圧縮回帰 2027-01-01
try {
  const stR = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byR = new Map(stR.bases.map((b) => [b.id, b]));
  const menR = (b) => (b.groundUnits || []).reduce((a, u) => a + u.manpower, 0);
  const specR = {
    kochi: ['JP', 10, 300], matsue: ['JP', 7, 300], nagano: ['JP', 10, 300],
    abashiri: ['JP', 3, 200], nemuro: ['JP', 3, 200], minamitorishima: ['JP', 0, 50],
    nuku_hiva: ['FR', 0, 50], christmas_island_indian: ['UK', 0, 50],
    provideniya: ['SU', 0, 100], ust_kut: ['SU', 1, 200], aldan: ['SU', 1, 200],
    okhotsk: ['SU', 1, 100], semipalatinsk: ['SU', 10, 800], pavlodar: ['SU', 5, 500],
    frunze: ['SU', 10, 800], samarkand: ['SU', 15, 1000],
    choibalsan: ['NEUTRAL', 1, 1000], juneau: ['US', 0, 100],
  };
  check('残り18件: 450拠点で所有・tier3・人口・守備が設計どおり、工業ゼロ',
    stR.bases.length === EXPECTED_BASE_COUNT
    && Object.entries(specR).every(([id, [owner, pop, men]]) => {
      const b = byR.get(id);
      return b && b.owner === owner && b.tier === 3 && b.population === pop && menR(b) === men
        && !Object.values(b.industry).some((v) => v > 0)
        && ((b.routes || []).length + (b.landRoutes || []).length > 0);
    })
    && byR.get('ust_kut').riverPort && byR.get('pavlodar').riverPort
    && byR.get('semipalatinsk').airbaseLv === 1 && byR.get('frunze').airbaseLv === 1
    && byR.get('samarkand').airbaseLv === 1 && byR.get('kochi').airbaseLv === 0
    && globalThis.SolomonHistorical.strategicScore(stR, 'JP').total === 660);
  const rawR = api.exportStrategicSaveData(stR);
  const backR = api.importStrategicSaveData(rawR);
  const rawR2 = api.exportStrategicSaveData(backR);
  check('セーブ圧縮: 部隊既定値・knownBy・ordnanceState省略で往復一致し余裕が戻る',
    rawR.length < 650000 && rawR2.length < 700000
    && backR.bases.every((b) => b.knownBy && b.knownBy.JP === true && b.ordnanceState)
    && backR.bases.every((b) => (b.groundUnits || []).every((u) =>
      !u.operationOrder || u.operationOrderSource
      && (u.equipmentFill == null || u.equipmentFillSeeded === true))),
    `chars=${rawR.length}/${rawR2.length}`);
  const oldR = JSON.parse(rawR);
  oldR.bases = oldR.bases.filter((b) => !Object.keys(specR).includes(b.id));
  const restoredR = api.importStrategicSaveData(JSON.stringify(oldR));
  check('残り18件: 旧セーブ補完で450拠点へ戻る',
    restoredR.bases.length === EXPECTED_BASE_COUNT
    && Object.entries(specR).every(([id, [owner, , men]]) => {
      const b = restoredR.bases.find((x) => x.id === id);
      return b.owner === owner && menR(b) === men;
    }));
} catch (e) { check('追加拠点残り18件回帰', false, e.stack); }

};
