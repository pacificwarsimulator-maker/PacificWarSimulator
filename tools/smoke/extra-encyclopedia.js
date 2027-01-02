'use strict';
// スモークテスト分割: extra: wiki・兵器図鑑（tools/smoke/extra.js から切り出し、
// 集約ファイルが従来の順序どおり逐次実行する。単体セクションではない）
module.exports = async function run(ctx) {
  const { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites, EXPECTED_BASE_COUNT } = ctx;
console.log('[wiki] ゲーム内wiki回帰');
try {
  const wiki = globalThis.SolomonWiki;
  const catIds = new Set(wiki.CATEGORIES.map((c) => c[0]));
  check('wiki: 11カテゴリ・30項目以上でID重複なし',
    wiki.CATEGORIES.length === 11 && wiki.ENTRIES.length >= 30
    && new Set(wiki.ENTRIES.map((e) => e.id)).size === wiki.ENTRIES.length
    && wiki.ENTRIES.every((e) => catIds.has(e.cat) && e.title && e.body.length));
  check('wiki: 全カテゴリに項目がある',
    wiki.CATEGORIES.every(([id]) => wiki.ENTRIES.some((e) => e.cat === id)));
  check('wiki: キーワード検索で絞り込める',
    wiki.searchEntries('禁輸').some((e) => e.id === 'embargo')
    && wiki.searchEntries('イラスト AI').some((e) => e.id === 'catalog'
      && e.body.some((b) => b.includes('兵器図鑑のイラストはAIで作成したもので')))
    && wiki.searchEntries('存在しない用語xyz').length === 0
    && wiki.searchEntries('', 'tutorial').every((e) => e.cat === 'tutorial'));
  check('wiki監査: 第4段階の読み方（同盟の線種・勢力の模式・内陸・サイクロン）が説明されている',
    ['一点鎖線', '無主地', '満州・中国内陸', 'サイクロン', '全方位に模式表示']
      .every((t) => wiki.ENTRIES.some((e) => e.body.some((b) => b.includes(t)))));
  check('wiki: 複数キーワードAND検索（半角・全角空白）',
    wiki.searchEntries('禁輸 石油').some((e) => e.id === 'embargo')
    && wiki.searchEntries('禁輸　石油').some((e) => e.id === 'embargo')
    && wiki.searchEntries('禁輸 存在しない用語xyz').length === 0);
  const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
  check('wiki: 検索欄を再描画せず部分更新する（IME変換保護）',
    wikiSrc.includes('updateWikiResults') && wikiSrc.includes('id="wiki-count"')
    && !wikiSrc.includes('scrollIntoView'));
  const wikiHtml = wiki.renderWikiHtml({ query: '', cat: 'all' });
  check('wiki: 目次・検索欄・全項目が描画される',
    wikiHtml.includes('id="wiki-search"') && wikiHtml.includes('data-wiki-jump="purpose"')
    && wikiHtml.includes('id="wiki-entry-first-steps"') && !wikiHtml.includes('読むだけ'));
  const stratHtml = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8');
  const idxHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  check('wiki: スタート画面と両画面に入口・モーダル・閉じるボタンがある',
    stratHtml.includes('id="tab-menu-wiki"') && stratHtml.includes('id="wiki-modal"')
    && stratHtml.includes('data-close-modal="wiki-modal"') && idxHtml.includes('id="wiki-btn"')
    && idxHtml.includes('id="wiki-modal"'));
} catch (e) { check('wiki回帰', false, e.stack); }


console.log('[兵器図鑑] 全兵器収録・検索・フィルタ回帰');
try {
  const enc = globalThis.SolomonWeaponEncyclopedia;
  const all = enc.collectEntries();
  const byKind = (k) => all.filter((e) => e.kind === k).length;
  check('兵器図鑑: 艦艇437・航空機414・陸上装備391の全1242件を収録',
    all.length === 1242 && byKind('ship') === 437 && byKind('air') === 414 && byKind('ground') === 391,
    `total=${all.length} ship=${byKind('ship')} air=${byKind('air')} ground=${byKind('ground')}`);
  // 自動生成の「ゲームでの働き」は諸元表の言い換えにすぎないため削除
  // （2026-12-25 解説文検証）。解説（desc）と史実エピソードは全件残す。
  check('兵器図鑑: 全件に解説があり、自動生成の定型解説はない',
    all.every((e) => e.name && e.desc && e.categoryLabel && !('commentary' in e)));
  const episodes = globalThis.SolomonWeaponEpisodes || {};
  const epKeys = Object.keys(episodes);
  check('兵器図鑑: 史実エピソード全1242件で全キーが実在兵器',
    epKeys.length === 1242 && epKeys.every((k) => all.some((e) => e.key === k))
    && all.filter((e) => e.episode).length === epKeys.length, `episodes=${epKeys.length}`);
  // 解説文検証の監査（2026-12-25）: 定型締め削除で文末が読点のまま
  // 切れた未完文（ka_tsu・a2n_90・d4y_4）と開発者用語「本型」の残存を防ぐ。
  check('兵器図鑑: エピソードは全件句点で終わり開発者用語が残っていない',
    all.every((e) => e.episode.endsWith('。') && !/(^|[^基])本型/.test(e.episode)
      && !e.episode.includes('抽象') && !e.episode.includes('図鑑イラスト')));
  // エピソード分類の削除（2026-12-21）: 全件にエピソードがあるため
  // 「エピソード有のみ」絞り込みと一覧の「／エピソード有」表示は不要。
  // 本文（詳細の史実エピソード）と本文検索は残す。
  {
    const html = enc.renderHtml({ kind: 'all' });
    const sample = all.find((e) => e.episode);
    check('兵器図鑑: エピソード分類（絞り込み・一覧表示）なし、本文は詳細に残る',
      !html.includes('id="enc-episode"') && !html.includes('エピソード：すべて')
      && !html.includes('エピソード有')
      && enc.filterEntries({ episodeOnly: true }).length === all.length
      && sample && enc.detailHtml(sample).includes('<h4>史実エピソード</h4>'));
  }
  check('兵器図鑑: 検索・陣営/種別/年台フィルタが効く',
    enc.filterEntries({ query: '零戦' }).length > 0
    && enc.filterEntries({ kind: 'ship', owner: 'JP', yearBand: '1944' }).every((e) => e.kind === 'ship' && e.owners.includes('JP') && e.year >= 1944)
    && enc.filterEntries({ kind: 'air', owner: 'US', category: 'fighter' }).every((e) => e.category === 'fighter')
    && enc.filterEntries({ query: '存在しない兵器xyz' }).length === 0);
  // 不足カタログ追加・ホーク区分修正（2026-12-31）: タイ絞り込みで
  // ホークII/IIIが各1件、真珠湾の艦・米軍機がカタログへ接続される。
  {
    const thHawk = (short) => enc.filterEntries({ kind: 'air', owner: 'TH' })
      .filter((e) => e.short === short).map((e) => e.key);
    const phMap = globalThis.SolomonPearlHarborMap;
    const phs = globalThis.SolomonPearlHarborScenario;
    const shipClasses = globalThis.SolomonShips.SHIP_CLASSES;
    const airTypes = globalThis.SolomonAircraft.AIRCRAFT_TYPES;
    const unconnected = phMap.MOORINGS.filter((m) => !m.catalogKey).map((m) => m.id).sort();
    const phState = phs.createState({ skipMidget: true, seed: 19411207 });
    const tampered = JSON.parse(JSON.stringify(phState));
    tampered.ships.find((s) => s.id === 'utah').catalogKey = 'yamato_bb';
    tampered.ships.find((s) => s.id === 'allen').catalogKey = 'fletcher_dd';
    tampered.airfields.find((a) => a.id === 'wheeler').aircraftKeys = ['zero_21'];
    const tamperOk = phs.validateState(tampered);
    check('図鑑接続: タイのホークII/III各1件・表記ゆれ検索・真珠湾69隻接続と未接続27隻',
      JSON.stringify(thHawk('ホークII')) === JSON.stringify(['th_hawk_2'])
      && JSON.stringify(thHawk('ホークIII')) === JSON.stringify(['th_hawk_3'])
      && enc.filterEntries({ query: 'バグレイ' }).some((e) => e.key === 'bagley_dd')
      && enc.filterEntries({ query: 'ナーウォール' }).some((e) => e.key === 'narwhal_ss')
      && enc.filterEntries({ query: 'ボボリンク' }).some((e) => e.key === 'bird_minesweeper')
      && phMap.MOORINGS.length === 96
      && phMap.MOORINGS.filter((m) => m.catalogKey).length === 69
      && phMap.MOORINGS.find((m) => m.id === 'california').catalogKey === 'tennessee_bb'
      && phMap.MOORINGS.every((m) => !m.catalogKey || shipClasses[m.catalogKey])
      && JSON.stringify(unconnected) === JSON.stringify(
        ['allen', 'argonne', 'avocet', 'cachalot', 'castor', 'cockatoo', 'condor',
          'crossbill', 'hulbert', 'medusa', 'ontario', 'perry', 'pyro',
          'ramapo', 'reedbird', 'rigel', 'sanadin', 'solace', 'sumner', 'swan',
          'tangier', 'thornton', 'trever', 'wasmuth', 'whitney', 'widgeon', 'zane'])
      && Object.values(phs.US_AIRFIELD_FORCES)
        .every((f) => f.aircraftKeys.length > 0 && f.aircraftKeys.every((k) => airTypes[k])),
      `unconnected=${unconnected.join(',')}`);
    check('図鑑接続: 真珠湾開始状態へ複写され改竄セーブで差し替えられない',
      phState.ships.find((s) => s.id === 'utah').catalogKey === 'utah_target'
      && phState.ships.find((s) => s.id === 'allen').catalogKey === null
      && phState.airfields.find((a) => a.id === 'wheeler').aircraftKeys.includes('p40_b')
      && tamperOk
      && tampered.ships.find((s) => s.id === 'utah').catalogKey === 'utah_target'
      && tampered.ships.find((s) => s.id === 'allen').catalogKey === null
      && JSON.stringify(tampered.airfields.find((a) => a.id === 'wheeler').aircraftKeys)
        === JSON.stringify(['p40_b', 'p40_c', 'p36']));
  }
  // 総点検（2026-12-31）: 掲載年と解禁年の分離、調達品の入手方法、
  // 徴用船の重複行なし、検索ハイフン正規化、輸送機区分、アンソン陸上機。
  {
    const detailOf = (kind, key) => enc.detailHtml(
      enc.collectEntries().find((e) => e.kind === kind && e.key === key));
    const armored = detailOf('ship', 'armored_cruiser');
    const thHawk2 = detailOf('air', 'th_hawk_2');
    const cnT26 = detailOf('ground', 'cn_t26');
    const p51b = detailOf('air', 'p51_b');
    const reqShip = enc.collectEntries().find((e) => e.kind === 'ship' && e.spec.requisition);
    const reqHtml = detailOf('ship', reqShip.key);
    check('総点検: 図鑑の掲載年分離・調達表示・重複行なし・検索正規化',
      armored.includes('登場・掲載年') && armored.includes('建造可能年')
      && !armored.includes('建造・生産解禁年（ゲーム内）</span><b>1940年')
      && thHawk2.includes('新規生産はできません（初期配備・供与のみ）')
      && !thHawk2.includes('生産・建造期間')
      && cnT26.includes('入手方法') && cnT26.includes('国内生産不可')
      && p51b.includes('中華民国') && p51b.includes('外国供与')
      && (reqHtml.match(/入手方法/g) || []).length === 1
      && enc.filterEntries({ query: 'p51' }).length > 0
      && enc.filterEntries({ query: 'B29' }).length > 0
      && enc.filterEntries({ kind: 'air', category: 'transport' })
        .some((e) => e.key === 'c47')
      && !globalThis.SolomonAircraft.AIRCRAFT_TYPES.au_anson.isSeaplane,
      `armored=${armored.slice(0, 200)}`);
  }
  // 種別ドロップダウンの並び（2026-12-21）: 大分類の見出し＋役割順。
  // 全33種別が重複・欠落なく一度ずつ出て、見出し順と小見出しが意図どおり。
  {
    const groupLabels = (kind) => enc.categoryGroups(kind).map((g) => g.label);
    const flatCats = (kind) => enc.categoryGroups(kind).flatMap((g) => g.options.map(([v]) => v));
    const allCats = flatCats('all');
    check('兵器図鑑: 種別は大分類見出し＋役割順で全35種別が一度ずつ出る',
      JSON.stringify(groupLabels('all')) === JSON.stringify(['艦艇（437件）', '航空機（414件）', '陸上装備（391件）'])
      && allCats.length === 35 && new Set(allCats).size === 35
      && JSON.stringify(allCats) === JSON.stringify([
        'CV', 'CVL', 'CVE', 'BB', 'CA', 'CL', 'DD', 'DE', 'SS', 'PB',
        'CS', 'AV', 'AS', 'AR', 'AO', 'AF', 'AMC', 'APD', 'LSV', 'TP',
        'fighter', 'diveBomber', 'torpedoBomber', 'levelBomber', 'recon', 'transport',
        'armor', 'artillery', 'coastalArtillery', 'antiAir', 'infantryWeapon',
        'specialWeapon', 'landingCraft', 'heavyMachinery', 'logistics'])
      && JSON.stringify(groupLabels('ship')) === JSON.stringify(['主力艦', '駆逐・護衛・潜水', '補助・輸送'])
      && JSON.stringify(flatCats('ship')) === JSON.stringify(allCats.slice(0, 20))
      && JSON.stringify(groupLabels('air')) === JSON.stringify([null])
      && JSON.stringify(groupLabels('ground')) === JSON.stringify(['戦闘装備', '上陸・支援'])
      && JSON.stringify(flatCats('ground')) === JSON.stringify(allCats.slice(26)));
    const lsvOption = enc.categoryGroups('all').flatMap((g) => g.options).find(([v]) => v === 'LSV');
    const lsvJp = all.find((e) => e.kind === 'ship' && e.category === 'LSV' && e.owners.includes('JP'));
    const lsvUk = all.find((e) => e.kind === 'ship' && e.category === 'LSV' && e.owners.includes('UK'));
    check('兵器図鑑: 種別表示は陸軍特殊船・揚陸艦、詳細の艦種表示は艦ごとのまま',
      lsvOption && lsvOption[1] === '陸軍特殊船・揚陸艦'
      && lsvJp && lsvJp.categoryLabel === '陸軍特殊船'
      && lsvUk && lsvUk.categoryLabel === '揚陸艦'
      && enc.filterEntries({ kind: 'all', category: 'LSV' }).length
        === all.filter((e) => e.category === 'LSV').length);
    // 並び順表に無い新しい種別は末尾の「その他」へ五十音順で自動追加される。
    const synthetic = [
      { kind: 'ship', category: 'BB', categoryLabel: '戦艦' },
      { kind: 'ship', category: 'ZZ_NEW', categoryLabel: '新種別艦' },
      { kind: 'ground', category: 'AA_NEW', categoryLabel: '新種別装備' },
      { kind: 'air', category: 'fighter', categoryLabel: '戦闘機' }
    ];
    const synthGroups = enc.categoryGroups('all', synthetic);
    check('兵器図鑑: 未知の種別は末尾のその他へ五十音順で自動追加される',
      synthGroups[synthGroups.length - 1].label === 'その他'
      && JSON.stringify(synthGroups[synthGroups.length - 1].options)
        === JSON.stringify([['ZZ_NEW', '新種別艦'], ['AA_NEW', '新種別装備']])
      && synthGroups[0].label === '艦艇（2件）');
    // 描画経路でも optgroup 見出しと選択状態が届く。
    const catSelect = (html) => {
      const m = html.match(/<select id="enc-category"[^>]*>([\s\S]*?)<\/select>/);
      return m ? m[1] : '';
    };
    const allSelect = catSelect(enc.renderHtml({ kind: 'all', category: 'BB' }));
    const shipSelect = catSelect(enc.renderHtml({ kind: 'ship', category: 'LSV' }));
    check('兵器図鑑: 種別ドロップダウン描画に見出しと選択状態が届く',
      allSelect.startsWith('<option value="all"')
      && allSelect.includes('<optgroup label="艦艇（437件）">')
      && allSelect.includes('<optgroup label="航空機（414件）">')
      && allSelect.includes('<optgroup label="陸上装備（391件）">')
      && allSelect.indexOf('value="CV"') < allSelect.indexOf('value="BB"')
      && allSelect.indexOf('value="BB"') < allSelect.indexOf('value="fighter"')
      && allSelect.includes('<option value="BB" selected>戦艦</option>')
      && shipSelect.includes('<optgroup label="主力艦">')
      && shipSelect.includes('<optgroup label="駆逐・護衛・潜水">')
      && shipSelect.includes('<optgroup label="補助・輸送">')
      && shipSelect.includes('<option value="LSV" selected>陸軍特殊船・揚陸艦</option>'));
  }
  const encHtml = enc.renderHtml({ query: '大和', kind: 'ship' });
  check('兵器図鑑: 艦艇詳細に艦影SVGと性能が描画される',
    encHtml.includes('<svg') && encHtml.includes('大和型') && !encHtml.includes('ゲームでの働き') && encHtml.includes('史実エピソード'));
  // 兵器イラスト（2026-12-19 第1段階）: 神州丸は図鑑で通常絵のみ、
  // 未登録は現行表示、manifestとディスク上の画像が一致する
  {
    const manifest = globalThis.SolomonWeaponArtManifest;
    const shinshu = all.find((e) => e.kind === 'ship' && e.key === 'lsv_shinshumaru');
    const shinshuHtml = enc.detailHtml(shinshu);
    const yamatoHtml = enc.detailHtml(all.find((e) => e.key === 'yamato_bb'));
    const airHtml = enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'a5m_96'));
    const coastalHtml = enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'jp_14cm_coastal'));
    const coastal20Html = enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'jp_20cm_coastal'));
    const coastal15Html = enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'jp_15cm_coastal'));
    const type95Html = enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'type95_hago'));
    const cn152Html = enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'cn_152mm_coastal'));
    const type90Html = enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'type90_field_gun'));
    const type95GunHtml = enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'type95_field_gun'));
    const type90MotHtml = enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'type90_motorized_field_gun'));
    const groundNoArtHtml = enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'type89_150mm'));
    check('兵器イラスト: 図鑑詳細は通常絵のみで注記なし、未登録は現行表示へフォールバック',
      shinshuHtml.includes('src="assets/weapon-art/ship/lsv_shinshumaru.svg?v=')
      && !shinshuHtml.includes('lsv_shinshumaru_fire.svg')
      && !shinshuHtml.includes('イラストは姿の一例です')
      && shinshuHtml.includes('enc-art-fallback')
      && !yamatoHtml.includes('<img') && yamatoHtml.includes('<svg')
      && !airHtml.includes('<img')
      && manifest.path('ship', 'lsv_shinshumaru', false).startsWith('assets/weapon-art/ship/lsv_shinshumaru.svg?v=')
      && manifest.path('ship', 'lsv_shinshumaru', true).startsWith('assets/weapon-art/ship/lsv_shinshumaru_fire.svg?v=')
      && manifest.path('ship', 'yamato_bb', false) === null
      && manifest.path('air', 'lsv_shinshumaru', true) === null
      && manifest.path('ship', '../etc/passwd', false) === null
      && manifest.path('ship', '__proto__', false) === null
      && manifest.path('ship', 'constructor', false) === null
      && manifest.path('shipFire', 'lsv_shinshumaru', false) === null
      && manifest.path('constructor', 'name', false) === null
      && coastalHtml.includes('src="assets/weapon-art/ground/jp_14cm_coastal.svg?v=')
      && coastalHtml.includes('三年式14cm単装沿岸砲')
      && !groundNoArtHtml.includes('<img')
      && manifest.path('ground', 'jp_14cm_coastal', false).startsWith('assets/weapon-art/ground/jp_14cm_coastal.svg?v=')
      && manifest.path('ground', 'jp_14cm_coastal', true) === null);
    check('兵器イラスト: 四一式20cm単装沿岸砲は図鑑詳細に通常絵のみ表示',
      coastal20Html.includes('src="assets/weapon-art/ground/jp_20cm_coastal.svg?v=')
      && coastal20Html.includes('四一式20cm単装沿岸砲')
      && !coastal20Html.includes('三年式20cm単装沿岸砲')
      && coastal20Html.includes('width="1280" height="720"')
      && !coastal20Html.includes('イラストは姿の一例です')
      && !coastal20Html.includes('jp_20cm_coastal_fire.svg')
      && !groundNoArtHtml.includes('<img')
      && manifest.path('ground', 'jp_20cm_coastal', false).startsWith('assets/weapon-art/ground/jp_20cm_coastal.svg?v=')
      && manifest.path('ground', 'jp_20cm_coastal', true) === null
      && JSON.stringify(manifest.size('ground', 'jp_20cm_coastal', false)) === '[1280,720]'
      && manifest.size('ground', 'jp_20cm_coastal', true) === null);
    check('兵器イラスト: 四五式15cm加農砲は図鑑詳細に通常絵のみ表示',
      coastal15Html.includes('src="assets/weapon-art/ground/jp_15cm_coastal.svg?v=')
      && coastal15Html.includes('四五式15cm加農砲')
      && coastal15Html.includes('width="1280" height="720"')
      && !coastal15Html.includes('イラストは姿の一例です')
      && !coastal15Html.includes('jp_15cm_coastal_fire.svg')
      && !groundNoArtHtml.includes('<img')
      && manifest.path('ground', 'jp_15cm_coastal', false).startsWith('assets/weapon-art/ground/jp_15cm_coastal.svg?v=')
      && manifest.path('ground', 'jp_15cm_coastal', true) === null
      && JSON.stringify(manifest.size('ground', 'jp_15cm_coastal', false)) === '[1280,720]'
      && manifest.size('ground', 'jp_15cm_coastal', true) === null);
    check('兵器イラスト: 九五式軽戦車（ハ号）は図鑑詳細に通常絵のみ表示',
      type95Html.includes('src="assets/weapon-art/ground/type95_hago.svg?v=')
      && type95Html.includes('九五式軽戦車（ハ号）')
      && type95Html.includes('width="1280" height="720"')
      && !type95Html.includes('イラストは姿の一例です')
      && !type95Html.includes('type95_hago_fire.svg')
      && (type95Html.match(/<img/g) || []).length === 1
      && manifest.path('ground', 'type95_hago', false).startsWith('assets/weapon-art/ground/type95_hago.svg?v=')
      && manifest.path('ground', 'type95_hago', true) === null
      && JSON.stringify(manifest.size('ground', 'type95_hago', false)) === '[1280,720]'
      && manifest.size('ground', 'type95_hago', true) === null);
    check('兵器イラスト: 中華民国軍15.2cm沿岸砲は図鑑詳細に通常絵のみ表示',
      cn152Html.includes('src="assets/weapon-art/ground/cn_152mm_coastal.svg?v=')
      && cn152Html.includes('15.2cm沿岸砲（要塞砲）')
      && cn152Html.includes('width="1280" height="720"')
      && !cn152Html.includes('イラストは姿の一例です')
      && !cn152Html.includes('cn_152mm_coastal_fire.svg')
      && (cn152Html.match(/<img/g) || []).length === 1
      && manifest.path('ground', 'cn_152mm_coastal', false).startsWith('assets/weapon-art/ground/cn_152mm_coastal.svg?v=')
      && manifest.path('ground', 'cn_152mm_coastal', true) === null
      && JSON.stringify(manifest.size('ground', 'cn_152mm_coastal', false)) === '[1280,720]'
      && manifest.size('ground', 'cn_152mm_coastal', true) === null);
    check('兵器イラスト: 九〇式野砲は図鑑詳細に通常絵のみ表示',
      type90Html.includes('src="assets/weapon-art/ground/type90_field_gun.svg?v=')
      && type90Html.includes('九〇式野砲')
      && type90Html.includes('width="1280" height="720"')
      && !type90Html.includes('イラストは姿の一例です')
      && !type90Html.includes('type90_field_gun_fire.svg')
      && (type90Html.match(/<img/g) || []).length === 1
      && !type95GunHtml.includes('<img')
      && manifest.path('ground', 'type90_field_gun', false).startsWith('assets/weapon-art/ground/type90_field_gun.svg?v=')
      && manifest.path('ground', 'type90_field_gun', true) === null
      && manifest.path('ground', 'type95_field_gun', false) === null
      && JSON.stringify(manifest.size('ground', 'type90_field_gun', false)) === '[1280,720]'
      && manifest.size('ground', 'type90_field_gun', true) === null
      && type90Html.includes('牽引負担（ゲーム内）') && type90Html.includes('移動倍率（ゲーム内）')
      && type90MotHtml.includes('機動九〇式野砲') && !type90MotHtml.includes('<img')
      && type90MotHtml.includes('牽引負担（ゲーム内）') && type90MotHtml.includes('0.5')
      && type90MotHtml.includes('移動倍率（ゲーム内）') && type90MotHtml.includes('0.95')
      && manifest.path('ground', 'type90_motorized_field_gun', false) === null);
    // 中華民国軍15.2cm沿岸砲の監査回帰: 検索・陣営/種別フィルタで到達でき、
    // 隣接する未登録の20.3cm沿岸砲へ画像が漏れず、艦艇用注記も混入しないこと。
    const cn203Html = enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'cn_203mm_coastal'));
    check('兵器イラスト: 中華民国軍15.2cm沿岸砲は検索到達・隣接装備へ漏れない',
      enc.filterEntries({ query: '15.2cm沿岸砲' }).some((e) => e.key === 'cn_152mm_coastal')
      && enc.filterEntries({ kind: 'ground', owner: 'CN', category: 'coastalArtillery' })
        .some((e) => e.key === 'cn_152mm_coastal')
      && cn152Html.includes('alt="15.2cm沿岸砲（要塞砲）のイラスト"')
      && !cn152Html.includes('搭載機') && !cn152Html.includes('艦により')
      && cn152Html.includes('呉淞・江陰・虎門要塞に据えられた')
      && !cn203Html.includes('<img')
      && manifest.path('ground', 'cn_203mm_coastal', false) === null);
    // 四五式15cm加農砲の監査回帰: 八九式15cm加農砲（野戦重砲）と混同せず、
    // 図鑑の定型文が沿岸砲を対戦車・攻勢支援と誤述しないこと。
    // 1943年は島嶼要塞化技術による生産解禁年で、制式年1912年と分けて表示する。
    const type89Html = enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'type89_150mm'));
    check('兵器イラスト: 四五式15cm加農砲と八九式15cm加農砲を混同しない',
      coastal15Html.includes('四五式15cm加農砲（要塞砲）')
      && coastal15Html.includes('1912年制式の固定式重沿岸砲')
      && coastal15Html.includes('建造・生産解禁年（ゲーム内）')
      && coastal15Html.includes('1943年')
      && !coastal15Html.includes('機甲部隊の天敵')
      && !coastal15Html.includes('攻勢の火力支援')
      && coastal15Html.includes('対艦（沿岸）攻撃')
      && type89Html.includes('八九式15cm加農砲')
      && !type89Html.includes('<img')
      && manifest.path('ground', 'type89_150mm', false) === null);
    // 陸上装備初登録の監査回帰: イラスト注記は出さない（wikiへ移設）、
    // imgは本来の縦横比を予約する寸法属性付き、manifest.sizeは未登録・火災絵でnull
    const airEntry = all.find((e) => e.kind === 'air' && e.key === 'a5m_96');
    const origPath = manifest.path; const origSize = manifest.size;
    let airArtHtml = '';
    try {
      manifest.path = (kind, key, variant) => (kind === 'air'
        && (variant === 'normal' || variant === false)
        ? 'assets/weapon-art/ground/jp_14cm_coastal.svg' : origPath(kind, key, variant));
      manifest.size = (kind, key, variant) => (kind === 'air'
        && (variant === 'normal' || variant === false)
        ? [1280, 720] : origSize(kind, key, variant));
      airArtHtml = enc.detailHtml(airEntry);
    } finally { manifest.path = origPath; manifest.size = origSize; }
    check('兵器イラスト: 注記は出さず寸法属性が本来の縦横比を予約する',
      airArtHtml.includes('<img') && airArtHtml.includes('width="1280" height="720"')
      && !coastalHtml.includes('イラストは姿の一例です')
      && !coastalHtml.includes('搭載機') && !coastalHtml.includes('艦により')
      && coastalHtml.includes('width="1280" height="720"')
      && shinshuHtml.includes('width="1280" height="480"')
      && !airArtHtml.includes('イラストは姿の一例です')
      && !airArtHtml.includes('搭載機')
      && JSON.stringify(manifest.size('ground', 'jp_14cm_coastal', false)) === '[1280,720]'
      && JSON.stringify(manifest.size('ship', 'lsv_shinshumaru', true)) === '[1280,480]'
      && manifest.size('ground', 'jp_14cm_coastal', true) === null
      && manifest.size('air', 'jp_14cm_coastal', false) === null
      && manifest.size('ground', '__proto__', false) === null
      && manifest.size('shipFire', 'lsv_shinshumaru', false) === null);
    const catalogOfEra = (kind, key) => Boolean(
      ({ ship: globalThis.SolomonShips.SHIP_CLASSES,
        air: globalThis.SolomonAircraft.AIRCRAFT_TYPES,
        ground: globalThis.SolomonGround.GROUND_WEAPON_TYPES })[kind][key]);
    const diskKeys = { ship: [], shipFire: [], shipSubmerged: [], shipRefit: [], shipRefitFire: [], shipEra: [], air: [], airEra: [], ground: [], groundEra: [] };
    ['ship', 'air', 'ground'].forEach((kind) => {
      const dir = path.join(root, 'assets', 'weapon-art', kind);
      (fs.existsSync(dir) ? fs.readdirSync(dir) : []).forEach((name) => {
        if (!name.endsWith('.svg')) return;
        const key = name.slice(0, -4);
        // 生成ツールと分類を揃える: 完全一致キーを接尾辞判定より先に見る
        if (catalogOfEra(kind, key)) diskKeys[kind].push(key);
        else if (kind === 'ship' && key.endsWith('_refit_fire')) diskKeys.shipRefitFire.push(key.slice(0, -'_refit_fire'.length));
        else if (kind === 'ship' && key.endsWith('_refit')) diskKeys.shipRefit.push(key.slice(0, -'_refit'.length));
        else if (kind === 'ship' && key.endsWith('_submerged')) diskKeys.shipSubmerged.push(key.slice(0, -'_submerged'.length));
        else if (kind === 'ship' && key.endsWith('_fire')) diskKeys.shipFire.push(key.slice(0, -5));
        else if (key.endsWith('_era')) diskKeys[`${kind}Era`].push(key.slice(0, -4));
        else diskKeys[kind].push(key);
      });
    });
    const catalogOf = { ship: globalThis.SolomonShips.SHIP_CLASSES,
      air: globalThis.SolomonAircraft.AIRCRAFT_TYPES,
      ground: globalThis.SolomonGround.GROUND_WEAPON_TYPES };
    const sameSet = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
    check('兵器イラスト: manifestと画像ファイルが一致し全キーがカタログに実在（再生成漏れ検出）',
      ['ship', 'air', 'ground'].every((kind) => {
        const dir = path.join(root, 'assets', 'weapon-art', kind);
        return (fs.existsSync(dir) ? fs.readdirSync(dir) : []).every((name) =>
          (name === '.gitkeep' || /^[a-z0-9_]+\.(webp|svg)$/.test(name))
          && fs.statSync(path.join(dir, name)).isFile());
      })
      && sameSet(diskKeys.ship, Object.keys(manifest.ship))
      && sameSet(diskKeys.shipFire, Object.keys(manifest.shipFire))
      && sameSet(diskKeys.shipSubmerged, Object.keys(manifest.shipSubmerged))
      && sameSet(diskKeys.shipRefit, Object.keys(manifest.shipRefit))
      && sameSet(diskKeys.shipRefitFire, Object.keys(manifest.shipRefitFire))
      && sameSet(diskKeys.air, Object.keys(manifest.air))
      && sameSet(diskKeys.ground, Object.keys(manifest.ground))
      && sameSet(diskKeys.shipEra, Object.keys(manifest.shipEra))
      && sameSet(diskKeys.airEra, Object.keys(manifest.airEra))
      && sameSet(diskKeys.groundEra, Object.keys(manifest.groundEra))
      && ['ship', 'air', 'ground'].every((kind) => diskKeys[`${kind}Era`].every((k) =>
        diskKeys[kind].includes(k)
        && Number.isInteger(catalogOf[kind][k]?.artEraSwitchYear)))
      && diskKeys.shipFire.every((k) => diskKeys.ship.includes(k))
      && diskKeys.shipSubmerged.every((k) => diskKeys.ship.includes(k)
        && catalogOf.ship[k]?.role === 'SS')
      && diskKeys.shipRefit.every((k) => diskKeys.ship.includes(k)
        && catalogOf.ship[k]?.artRefitMod)
      && diskKeys.shipRefitFire.every((k) => diskKeys.shipRefit.includes(k))
      && ['ship', 'air', 'ground'].every((kind) => diskKeys[kind].every((k) => catalogOf[kind][k]))
      // manifestの寸法・内容ハッシュと実ファイル（内包WebP）の一致まで見る
      // （manifest手編集・再生成漏れでキャッシュバスティングが静かに
      // 無効化されるドリフトを検出する）
      && ['ship', 'air', 'ground'].every((kind) => diskKeys[kind].every((k) => {
        const svg = fs.readFileSync(path.join(root, 'assets', 'weapon-art', kind, `${k}.svg`), 'utf8');
        const m = svg.match(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="(\d+)" height="(\d+)" viewBox="0 0 \1 \2"><image width="\1" height="\2" href="data:image\/webp;base64,([A-Za-z0-9+/=]+)"\/><\/svg>\n?$/);
        if (!m || svg.length >= 400 * 1024) return false;
        const expected = kind === 'ship' ? ['1280', '480'] : ['1280', '720'];
        if (m[1] !== expected[0] || m[2] !== expected[1]) return false;
        if (Buffer.from(m[3], 'base64').length > 256 * 1024) return false;
        const entry = manifest[kind][k];
        const hash = require('crypto').createHash('sha256')
          .update(Buffer.from(m[3], 'base64')).digest('hex').slice(0, 8);
        return entry && entry[0] === Number(m[1]) && entry[1] === Number(m[2]) && entry[2] === hash;
      }))
      && diskKeys.shipFire.every((k) => {
        const svg = fs.readFileSync(path.join(root, 'assets', 'weapon-art', 'ship', `${k}_fire.svg`), 'utf8');
        const m = svg.match(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1280" height="480" viewBox="0 0 1280 480"><image width="1280" height="480" href="data:image\/webp;base64,([A-Za-z0-9+/=]+)"\/><\/svg>\n?$/);
        if (!m) return false;
        const entry = manifest.shipFire[k];
        const hash = require('crypto').createHash('sha256')
          .update(Buffer.from(m[1], 'base64')).digest('hex').slice(0, 8);
        return entry && entry[0] === 1280 && entry[1] === 480 && entry[2] === hash;
      })
      && diskKeys.shipSubmerged.every((k) => {
        const svg = fs.readFileSync(path.join(root, 'assets', 'weapon-art', 'ship', `${k}_submerged.svg`), 'utf8');
        const m = svg.match(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1280" height="480" viewBox="0 0 1280 480"><image width="1280" height="480" href="data:image\/webp;base64,([A-Za-z0-9+/=]+)"\/><\/svg>\n?$/);
        if (!m) return false;
        const entry = manifest.shipSubmerged[k];
        const hash = require('crypto').createHash('sha256')
          .update(Buffer.from(m[1], 'base64')).digest('hex').slice(0, 8);
        return entry && entry[0] === 1280 && entry[1] === 480 && entry[2] === hash;
      })
      && [['shipRefit', '_refit'], ['shipRefitFire', '_refit_fire']].every(([bucket, suffix]) =>
        diskKeys[bucket].every((k) => {
          const svg = fs.readFileSync(path.join(root, 'assets', 'weapon-art', 'ship', `${k}${suffix}.svg`), 'utf8');
          const m = svg.match(/base64,([A-Za-z0-9+/=]+)"/);
          if (!m || !svg.includes('width="1280" height="480"')) return false;
          const entry = manifest[bucket][k];
          const hash = require('crypto').createHash('sha256')
            .update(Buffer.from(m[1], 'base64')).digest('hex').slice(0, 8);
          return entry && entry[0] === 1280 && entry[1] === 480 && entry[2] === hash;
        }))
      && [['shipEra', 'ship'], ['airEra', 'air'], ['groundEra', 'ground']]
        .every(([bucket, kind]) => diskKeys[bucket].every((k) => {
          const svg = fs.readFileSync(path.join(root, 'assets', 'weapon-art', kind, `${k}_era.svg`), 'utf8');
          const m = svg.match(/base64,([A-Za-z0-9+/=]+)"/);
          const expected = kind === 'ship' ? [1280, 480] : [1280, 720];
          if (!m || !svg.includes(`width="${expected[0]}" height="${expected[1]}"`)) return false;
          const entry = manifest[bucket][k];
          const hash = require('crypto').createHash('sha256')
            .update(Buffer.from(m[1], 'base64')).digest('hex').slice(0, 8);
          return entry && entry[0] === expected[0] && entry[1] === expected[1] && entry[2] === hash;
        })));
    // 扶桑型（改装前）登録: 図鑑は通常絵のみ（改装後は別キーで登録済み）
    const fusoHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'fuso_1935_bb'));
    const iseHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'ise_1935_bb'));
    check('兵器イラスト: 扶桑型戦艦（改装前）は図鑑で通常絵のみ',
      fusoHtml.includes('src="assets/weapon-art/ship/fuso_1935_bb.svg?v=')
      && !fusoHtml.includes('fuso_1935_bb_fire.svg')
      && fusoHtml.includes('扶桑型戦艦（改装前）')
      && manifest.path('ship', 'fuso_1935_bb', true).startsWith('assets/weapon-art/ship/fuso_1935_bb_fire.svg?v=')
      // 歴史考証回帰: 第一次改装後の扶桑型・大改装前の伊勢型とも高角砲は
      // 12.7cm連装へ換装済み（8cm単装は換装前の姿）。扶桑型の副砲は16門。
      && fusoHtml.includes('15cm単装副砲×16・12.7cm連装高角砲×4基(8門)')
      && !fusoHtml.includes('8cm単装高角砲')
      && iseHtml.includes('14cm単装副砲×16・12.7cm連装高角砲×4基(8門)')
      && !iseHtml.includes('8cm単装高角砲'));
    // 赤城型（三段甲板）登録: 図鑑は通常絵のみ
    const akagiHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'akagi_3deck_cv'));
    check('兵器イラスト: 赤城型空母（三段甲板時代）は図鑑で通常絵のみ',
      akagiHtml.includes('src="assets/weapon-art/ship/akagi_3deck_cv.svg?v=')
      && !akagiHtml.includes('akagi_3deck_cv_fire.svg')
      && akagiHtml.includes('赤城型空母（三段甲板時代）')
      && manifest.path('ship', 'akagi_3deck_cv', true).startsWith('assets/weapon-art/ship/akagi_3deck_cv_fire.svg?v='));
    // 加賀型（三段甲板）登録: 図鑑は通常絵のみ
    const kagaHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'kaga_3deck_cv'));
    check('兵器イラスト: 加賀型空母（三段甲板時代）は図鑑で通常絵のみ',
      kagaHtml.includes('src="assets/weapon-art/ship/kaga_3deck_cv.svg?v=')
      && !kagaHtml.includes('kaga_3deck_cv_fire.svg')
      && kagaHtml.includes('加賀型空母（三段甲板時代）')
      && manifest.path('ship', 'kaga_3deck_cv', true).startsWith('assets/weapon-art/ship/kaga_3deck_cv_fire.svg?v='));
    // 加賀（改装後）登録: 図鑑は通常絵のみ、三段甲板時代とは別キー
    const kagaCvHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'kaga_cv'));
    check('兵器イラスト: 加賀型正規空母（近代化改装後）は図鑑で通常絵のみ',
      kagaCvHtml.includes('src="assets/weapon-art/ship/kaga_cv.svg?v=')
      && !kagaCvHtml.includes('kaga_cv_fire.svg')
      && !kagaCvHtml.includes('kaga_3deck_cv.svg')
      && kagaCvHtml.includes('加賀型正規空母（近代化改装後）')
      && manifest.path('ship', 'kaga_cv', true).startsWith('assets/weapon-art/ship/kaga_cv_fire.svg?v='));
    // 赤城（改装後）登録: 図鑑は通常絵のみ、三段甲板時代とは別キー
    const akagiCvHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'akagi_cv'));
    check('兵器イラスト: 赤城型正規空母（近代化改装後）は図鑑で通常絵のみ',
      akagiCvHtml.includes('src="assets/weapon-art/ship/akagi_cv.svg?v=')
      && !akagiCvHtml.includes('akagi_cv_fire.svg')
      && akagiCvHtml.includes('赤城型正規空母（近代化改装後）')
      && manifest.path('ship', 'akagi_cv', true).startsWith('assets/weapon-art/ship/akagi_cv_fire.svg?v='));
    // 防空基幹船登録: 図鑑は通常絵のみ
    const aaEscortHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'tp_aa_escort_ship'));
    check('兵器イラスト: 防空基幹船（高角砲・機銃増備船）は図鑑で通常絵のみ',
      aaEscortHtml.includes('src="assets/weapon-art/ship/tp_aa_escort_ship.svg?v=')
      && !aaEscortHtml.includes('tp_aa_escort_ship_fire.svg')
      && aaEscortHtml.includes('防空基幹船（高角砲・機銃増備船）')
      && manifest.path('ship', 'tp_aa_escort_ship', true).startsWith('assets/weapon-art/ship/tp_aa_escort_ship_fire.svg?v='));
    // 工作艦朝日登録: 図鑑は通常絵のみ
    const asahiHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'asahi_ar'));
    check('兵器イラスト: 工作艦 朝日は図鑑で通常絵のみ',
      asahiHtml.includes('src="assets/weapon-art/ship/asahi_ar.svg?v=')
      && !asahiHtml.includes('asahi_ar_fire.svg')
      && asahiHtml.includes('工作艦 朝日')
      && manifest.path('ship', 'asahi_ar', true).startsWith('assets/weapon-art/ship/asahi_ar_fire.svg?v='));
    // 高速タンカー登録: 図鑑は通常絵のみ、TL型タンカーとは別キー
    const aoHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'ao_high_speed'));
    check('兵器イラスト: 高速タンカー（川崎型）は図鑑で通常絵のみ',
      aoHtml.includes('src="assets/weapon-art/ship/ao_high_speed.svg?v=')
      && !aoHtml.includes('ao_high_speed_fire.svg')
      && aoHtml.includes('高速タンカー（川崎型）')
      && manifest.path('ship', 'ao_high_speed', true).startsWith('assets/weapon-art/ship/ao_high_speed_fire.svg?v=')
      && manifest.path('ship', 'ao_tl1', false) === null
      && manifest.path('ship', 'ao_tl2', false) === null);
    // 球磨型軽巡登録: 図鑑は通常絵のみ、派生の北上型重雷装巡洋艦とは別キー
    const kumaHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'kuma_cl'));
    check('兵器イラスト: 球磨型軽巡は図鑑で通常絵のみ', 
      kumaHtml.includes('src="assets/weapon-art/ship/kuma_cl.svg?v=')
      && !kumaHtml.includes('kuma_cl_fire.svg')
      && kumaHtml.includes('球磨型軽巡')
      && manifest.path('ship', 'kuma_cl', true).startsWith('assets/weapon-art/ship/kuma_cl_fire.svg?v=')
      && manifest.path('ship', 'kitakami_torpedo_cl', false) === null
      && manifest.path('ship', 'nagara_cl', false) === null);
    // 若竹型駆逐艦登録: 図鑑は通常絵のみ、神風型・峯風型とは別キー
    const wakatakeHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'wakatake_dd'));
    check('兵器イラスト: 若竹型駆逐艦は図鑑で通常絵のみ',
      wakatakeHtml.includes('src="assets/weapon-art/ship/wakatake_dd.svg?v=')
      && !wakatakeHtml.includes('wakatake_dd_fire.svg')
      && wakatakeHtml.includes('若竹型駆逐艦')
      && manifest.path('ship', 'wakatake_dd', true).startsWith('assets/weapon-art/ship/wakatake_dd_fire.svg?v=')
      && manifest.path('ship', 'kamikaze_dd', false) === null
      && manifest.path('ship', 'minekaze_dd', false) === null);
    // 若竹型監査回帰: 検索・陣営/種別フィルタ到達、樅型を含む隣接艦級への
    // 漏れなし、艦艇詳細の状態別切替と二段フォールバック、識別図譜SVG維持
    const wakatakeEntry = all.find((e) => e.kind === 'ship' && e.key === 'wakatake_dd');
    const wakatakeUi = globalThis.SolomonTacticalUI;
    const mkWakatake = (hp, fire = 0) => ({ classKey: 'wakatake_dd',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const wakatakeLayout = wakatakeEntry.spec.layout || 'dd';
    const wakatakeCalm = wakatakeUi.buildShipDetailArt(wakatakeLayout, mkWakatake(100), '若竹型駆逐艦');
    const wakatakeHit = wakatakeUi.buildShipDetailArt(wakatakeLayout, mkWakatake(85), '若竹型駆逐艦');
    const wakatakeBurning = wakatakeUi.buildShipDetailArt(wakatakeLayout, mkWakatake(100, 1), '若竹型駆逐艦');
    const wakatakeHeavy = wakatakeUi.buildShipDetailArt(wakatakeLayout, mkWakatake(40), '若竹型駆逐艦');
    const wakatakeCatalog = wakatakeUi.buildShipCatalogArt(wakatakeLayout, 'wakatake_dd', '若竹型駆逐艦');
    check('若竹型監査: 検索到達・隣接艦級分離・詳細状態別切替・識別図譜SVG維持',
      all.filter((e) => e.key === 'wakatake_dd').length === 1
      && enc.filterEntries({ query: '若竹型駆逐艦' }).some((e) => e.key === 'wakatake_dd')
      && enc.filterEntries({ kind: 'ship', owner: 'JP', category: wakatakeEntry.category })
        .some((e) => e.key === 'wakatake_dd')
      && wakatakeHtml.includes('width="1280" height="480"')
      && wakatakeHtml.includes('alt="若竹型駆逐艦のイラスト"')
      && wakatakeHtml.includes('onerror=')
      && manifest.path('ship', 'momi_dd', false) === null
      && manifest.path('ship', 'momi_dd', true) === null
      && manifest.path('ship', 'kamikaze_dd', true) === null
      && manifest.path('ship', 'minekaze_dd', true) === null
      && wakatakeCalm.includes('src="assets/weapon-art/ship/wakatake_dd.svg?v=')
      && wakatakeHit.includes('src="assets/weapon-art/ship/wakatake_dd.svg?v=')
      && wakatakeBurning.includes('src="assets/weapon-art/ship/wakatake_dd_fire.svg?v=')
      && wakatakeHeavy.includes('src="assets/weapon-art/ship/wakatake_dd_fire.svg?v=')
      && wakatakeBurning.includes('dataset.artFallback')
      && wakatakeBurning.includes("this.src='assets/weapon-art/ship/wakatake_dd.svg?v=")
      && wakatakeBurning.includes('ship-detail-art-fallback')
      && !wakatakeCatalog.includes('<img') && wakatakeCatalog.includes('<svg'));
    // 龍驤型軽空母（補強前）登録: 図鑑は通常絵のみ、補強後とは別キー
    const ryujo1935Html = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'ryujo_1935_cv'));
    const ryujoHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'ryujo_cv'));
    const ryujoEntry = all.find((e) => e.kind === 'ship' && e.key === 'ryujo_1935_cv');
    const ryujoUi = globalThis.SolomonTacticalUI;
    const mkRyujo = (hp, fire = 0) => ({ classKey: 'ryujo_1935_cv',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const ryujoLayout = ryujoEntry.spec.layout || 'cvl';
    const ryujoCalm = ryujoUi.buildShipDetailArt(ryujoLayout, mkRyujo(100), '龍驤型軽空母（補強前）');
    const ryujoHit = ryujoUi.buildShipDetailArt(ryujoLayout, mkRyujo(85), '龍驤型軽空母（補強前）');
    const ryujoBurning = ryujoUi.buildShipDetailArt(ryujoLayout, mkRyujo(100, 1), '龍驤型軽空母（補強前）');
    const ryujoHeavy = ryujoUi.buildShipDetailArt(ryujoLayout, mkRyujo(40), '龍驤型軽空母（補強前）');
    const ryujoCatalog = ryujoUi.buildShipCatalogArt(ryujoLayout, 'ryujo_1935_cv', '龍驤型軽空母（補強前）');
    check('兵器イラスト: 龍驤型軽空母（補強前）は図鑑で通常絵のみ・補強後と別絵',
      ryujo1935Html.includes('src="assets/weapon-art/ship/ryujo_1935_cv.svg?v=')
      && !ryujo1935Html.includes('ryujo_1935_cv_fire.svg')
      && ryujo1935Html.includes('龍驤型軽空母（補強前）')
      && ryujo1935Html.includes('width="1280" height="480"')
      && (ryujo1935Html.match(/<img/g) || []).length === 1
      && manifest.path('ship', 'ryujo_1935_cv', false)
        .startsWith('assets/weapon-art/ship/ryujo_1935_cv.svg?v=')
      && manifest.path('ship', 'ryujo_1935_cv', true)
        .startsWith('assets/weapon-art/ship/ryujo_1935_cv_fire.svg?v=')
      && JSON.stringify(manifest.size('ship', 'ryujo_1935_cv', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'ryujo_1935_cv', true)) === '[1280,480]'
      && ryujoHtml.includes('src="assets/weapon-art/ship/ryujo_cv.svg?v=')
      && !ryujoHtml.includes('ryujo_1935_cv.svg')
      && manifest.path('ship', 'ryujo_cv', false)
        .startsWith('assets/weapon-art/ship/ryujo_cv.svg?v=')
      && manifest.path('ship', 'ryujo_cv', true)
        .startsWith('assets/weapon-art/ship/ryujo_cv_fire.svg?v=')
      && ryujoCalm.includes('src="assets/weapon-art/ship/ryujo_1935_cv.svg?v=')
      && ryujoHit.includes('src="assets/weapon-art/ship/ryujo_1935_cv.svg?v=')
      && ryujoBurning.includes('src="assets/weapon-art/ship/ryujo_1935_cv_fire.svg?v=')
      && ryujoHeavy.includes('src="assets/weapon-art/ship/ryujo_1935_cv_fire.svg?v=')
      && ryujoBurning.includes('dataset.artFallback')
      && ryujoBurning.includes("this.src='assets/weapon-art/ship/ryujo_1935_cv.svg?v=")
      && ryujoBurning.includes('ship-detail-art-fallback')
      && !ryujoCatalog.includes('<img') && ryujoCatalog.includes('<svg'));
    // 龍驤（補強前）監査回帰: 検索・陣営/種別フィルタ到達、補強後と
    // 鳳翔への漏れなし、図鑑のalt・読み込み失敗時SVGフォールバック併記
    check('龍驤（補強前）監査: 検索到達・隣接艦級分離・図鑑フォールバック併記',
      all.filter((e) => e.key === 'ryujo_1935_cv').length === 1
      && enc.filterEntries({ query: '龍驤型軽空母（補強前）' })
        .some((e) => e.key === 'ryujo_1935_cv')
      && enc.filterEntries({ kind: 'ship', owner: 'JP', category: ryujoEntry.category })
        .some((e) => e.key === 'ryujo_1935_cv')
      && ryujo1935Html.includes('alt="龍驤型軽空母（補強前）のイラスト"')
      && ryujo1935Html.includes('onerror=')
      && ryujo1935Html.includes('enc-art-fallback')
      && manifest.path('ship', 'hosho_cv', false) === null
      && manifest.path('ship', 'hosho_cv', true) === null);
    // 龍驤型軽空母（補強後）登録: 図鑑は通常絵のみ、補強前とは別キー・別絵。
    // 艦艇詳細は無傷・被弾のみ通常絵、火災あり・大破で火災絵、識別図譜はSVG維持
    const ryujoCvEntry = all.find((e) => e.kind === 'ship' && e.key === 'ryujo_cv');
    const mkRyujoCv = (hp, fire = 0) => ({ classKey: 'ryujo_cv',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const ryujoCvLayout = ryujoCvEntry.spec.layout || 'cvl';
    const ryujoCvCalm = ryujoUi.buildShipDetailArt(ryujoCvLayout, mkRyujoCv(100), '龍驤型軽空母');
    const ryujoCvHit = ryujoUi.buildShipDetailArt(ryujoCvLayout, mkRyujoCv(85), '龍驤型軽空母');
    const ryujoCvBurning = ryujoUi.buildShipDetailArt(ryujoCvLayout, mkRyujoCv(100, 1), '龍驤型軽空母');
    const ryujoCvHeavy = ryujoUi.buildShipDetailArt(ryujoCvLayout, mkRyujoCv(40), '龍驤型軽空母');
    const ryujoCvCatalog = ryujoUi.buildShipCatalogArt(ryujoCvLayout, 'ryujo_cv', '龍驤型軽空母');
    check('兵器イラスト: 龍驤型軽空母（補強後）は図鑑で通常絵のみ・補強前と別絵',
      ryujoHtml.includes('src="assets/weapon-art/ship/ryujo_cv.svg?v=')
      && !ryujoHtml.includes('ryujo_cv_fire.svg')
      && !ryujoHtml.includes('ryujo_1935_cv.svg')
      && ryujoHtml.includes('龍驤型軽空母')
      && ryujoHtml.includes('width="1280" height="480"')
      && ryujoHtml.includes('alt="龍驤型軽空母のイラスト"')
      && (ryujoHtml.match(/<img/g) || []).length === 1
      && JSON.stringify(manifest.size('ship', 'ryujo_cv', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'ryujo_cv', true)) === '[1280,480]'
      && manifest.ship.ryujo_cv[2] !== manifest.ship.ryujo_1935_cv[2]
      && manifest.shipFire.ryujo_cv[2] !== manifest.shipFire.ryujo_1935_cv[2]
      && ryujoCvCalm.includes('src="assets/weapon-art/ship/ryujo_cv.svg?v=')
      && ryujoCvHit.includes('src="assets/weapon-art/ship/ryujo_cv.svg?v=')
      && ryujoCvBurning.includes('src="assets/weapon-art/ship/ryujo_cv_fire.svg?v=')
      && ryujoCvHeavy.includes('src="assets/weapon-art/ship/ryujo_cv_fire.svg?v=')
      && ryujoCvBurning.includes('dataset.artFallback')
      && ryujoCvBurning.includes("this.src='assets/weapon-art/ship/ryujo_cv.svg?v=")
      && ryujoCvBurning.includes('ship-detail-art-fallback')
      && !ryujoCvCatalog.includes('<img') && ryujoCvCatalog.includes('<svg'));
    // 龍驤（補強後）監査回帰: 検索・陣営/種別/年代フィルタ到達、鳳翔への
    // 漏れなし、図鑑の読み込み失敗時SVGフォールバック併記
    check('龍驤（補強後）監査: 検索到達・隣接艦級分離・図鑑フォールバック併記',
      all.filter((e) => e.key === 'ryujo_cv').length === 1
      && enc.filterEntries({ query: '龍驤型軽空母' })
        .some((e) => e.key === 'ryujo_cv')
      && enc.filterEntries({ kind: 'ship', owner: 'JP',
        category: ryujoCvEntry.category, yearBand: '1939' })
        .some((e) => e.key === 'ryujo_cv')
      && ryujoHtml.includes('onerror=')
      && ryujoHtml.includes('enc-art-fallback')
      && manifest.path('ship', 'hosho_cv', false) === null
      && manifest.path('ship', 'hosho_cv', true) === null);
    // 川内型軽巡登録: 図鑑は通常絵のみ、球磨型とは別絵、長良型・天龍型へ漏れない。
    // 艦艇詳細は無傷・被弾のみ通常絵、火災あり・大破で火災絵、識別図譜はSVG維持
    const sendaiEntry = all.find((e) => e.kind === 'ship' && e.key === 'sendai_cl');
    const sendaiHtml = enc.detailHtml(sendaiEntry);
    const mkSendai = (hp, fire = 0) => ({ classKey: 'sendai_cl',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const sendaiLayout = sendaiEntry.spec.layout || 'cl';
    const sendaiCalm = ryujoUi.buildShipDetailArt(sendaiLayout, mkSendai(100), '川内型軽巡');
    const sendaiHit = ryujoUi.buildShipDetailArt(sendaiLayout, mkSendai(85), '川内型軽巡');
    const sendaiBurning = ryujoUi.buildShipDetailArt(sendaiLayout, mkSendai(100, 1), '川内型軽巡');
    const sendaiHeavy = ryujoUi.buildShipDetailArt(sendaiLayout, mkSendai(40), '川内型軽巡');
    const sendaiCatalog = ryujoUi.buildShipCatalogArt(sendaiLayout, 'sendai_cl', '川内型軽巡');
    check('兵器イラスト: 川内型軽巡は図鑑で通常絵のみ・隣接艦級へ漏れない',
      all.filter((e) => e.key === 'sendai_cl').length === 1
      && enc.filterEntries({ query: '川内型軽巡' }).some((e) => e.key === 'sendai_cl')
      && enc.filterEntries({ kind: 'ship', owner: 'JP', category: sendaiEntry.category })
        .some((e) => e.key === 'sendai_cl')
      && sendaiHtml.includes('src="assets/weapon-art/ship/sendai_cl.svg?v=')
      && !sendaiHtml.includes('sendai_cl_fire.svg')
      && !sendaiHtml.includes('kuma_cl.svg')
      && sendaiHtml.includes('川内型軽巡')
      && sendaiHtml.includes('width="1280" height="480"')
      && sendaiHtml.includes('alt="川内型軽巡のイラスト"')
      && sendaiHtml.includes('onerror=')
      && sendaiHtml.includes('enc-art-fallback')
      && (sendaiHtml.match(/<img/g) || []).length === 1
      && manifest.path('ship', 'sendai_cl', false)
        .startsWith('assets/weapon-art/ship/sendai_cl.svg?v=')
      && manifest.path('ship', 'sendai_cl', true)
        .startsWith('assets/weapon-art/ship/sendai_cl_fire.svg?v=')
      && JSON.stringify(manifest.size('ship', 'sendai_cl', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'sendai_cl', true)) === '[1280,480]'
      && manifest.ship.sendai_cl[2] !== manifest.ship.kuma_cl[2]
      && manifest.shipFire.sendai_cl[2] !== manifest.shipFire.kuma_cl[2]
      && manifest.path('ship', 'nagara_cl', false) === null
      && manifest.path('ship', 'nagara_cl', true) === null
      && manifest.path('ship', 'tenryu_cl', false) === null
      && manifest.path('ship', 'tenryu_cl', true) === null
      && sendaiCalm.includes('src="assets/weapon-art/ship/sendai_cl.svg?v=')
      && sendaiHit.includes('src="assets/weapon-art/ship/sendai_cl.svg?v=')
      && sendaiBurning.includes('src="assets/weapon-art/ship/sendai_cl_fire.svg?v=')
      && sendaiHeavy.includes('src="assets/weapon-art/ship/sendai_cl_fire.svg?v=')
      && sendaiBurning.includes('dataset.artFallback')
      && sendaiBurning.includes("this.src='assets/weapon-art/ship/sendai_cl.svg?v=")
      && sendaiBurning.includes('ship-detail-art-fallback')
      && !sendaiCatalog.includes('<img') && sendaiCatalog.includes('<svg'));
    // 川内型監査回帰: 艦名検索・年代/種別フィルタ・選択描画で到達でき、
    // URLは通常絵・火災絵とも内容ハッシュちょうどで終わる。隣接艦級
    // （長良型・天龍型・夕張型）の詳細自体にも画像は出ず、球磨型は
    // 自前の絵のみ。図鑑の読み込み失敗時は隠したSVGへ戻し、艦艇詳細は
    // 火災絵→通常絵→SVGの二段フォールバック、通常絵は直接SVGへ戻す。
    // 種別違い・不正variant・大文字キーでも登録絵を引けない。
    const sendaiRender = enc.renderHtml({ query: '川内型軽巡', selected: 'ship:sendai_cl' });
    const sendaiNeighborHtml = ['nagara_cl', 'tenryu_cl', 'yubari_cl']
      .map((k) => enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === k)));
    const sendaiKumaHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'kuma_cl'));
    check('川内型監査: 艦名検索・選択描画・正確なハッシュURL・隣接詳細と二段フォールバック',
      enc.filterEntries({ query: '神通' }).some((e) => e.key === 'sendai_cl')
      && enc.filterEntries({ kind: 'ship', owner: 'JP', category: 'CL', yearBand: '1935' })
        .some((e) => e.key === 'sendai_cl')
      && (sendaiRender.match(/<img/g) || []).length === 1
      && sendaiRender.indexOf('<img') > sendaiRender.indexOf('id="enc-detail"')
      && manifest.path('ship', 'sendai_cl', false)
        === `assets/weapon-art/ship/sendai_cl.svg?v=${manifest.ship.sendai_cl[2]}`
      && manifest.path('ship', 'sendai_cl', true)
        === `assets/weapon-art/ship/sendai_cl_fire.svg?v=${manifest.shipFire.sendai_cl[2]}`
      && manifest.path('ship', 'sendai_cl', 'normal') === manifest.path('ship', 'sendai_cl', false)
      && manifest.path('ship', 'sendai_cl', 'fire') === manifest.path('ship', 'sendai_cl', true)
      && /^[0-9a-f]{8}$/.test(manifest.ship.sendai_cl[2])
      && /^[0-9a-f]{8}$/.test(manifest.shipFire.sendai_cl[2])
      && manifest.ship.sendai_cl[2] !== manifest.shipFire.sendai_cl[2]
      && sendaiHtml.includes(`src="${manifest.path('ship', 'sendai_cl', false)}"`)
      && sendaiNeighborHtml.every((html) => !html.includes('<img')
        && !html.includes('sendai_cl'))
      && sendaiKumaHtml.includes('src="assets/weapon-art/ship/kuma_cl.svg?v=')
      && !sendaiKumaHtml.includes('sendai_cl')
      && sendaiHtml.includes("onerror=\"var p=this.parentNode;p.style.display='none';"
        + "var n=p.nextElementSibling;if(n&&n.classList.contains('enc-art-fallback'))"
        + "n.style.display='block';\"")
      && sendaiHtml.includes('onload="if(!this.naturalWidth)this.onerror();"')
      && sendaiHtml.includes('class="enc-art enc-art-fallback" style="display:none"')
      && sendaiHtml.indexOf('enc-art-caption') < sendaiHtml.indexOf('class="enc-lead"')
      && sendaiBurning.includes('alt="川内型軽巡のイラスト（火災・大破）"')
      && sendaiBurning.includes(`this.src='${manifest.path('ship', 'sendai_cl', false)}'`)
      && !sendaiBurning.includes('イラストは姿の一例です')
      && !sendaiBurning.includes("c.classList.contains('enc-art-caption')")
      && !sendaiCalm.includes('dataset.artFallback')
      && sendaiCalm.includes('ship-detail-art-fallback')
      && manifest.path('ship', 'sendai_cl', 'submerged') === null
      && manifest.size('ship', 'sendai_cl', 'submerged') === null
      && manifest.path('air', 'sendai_cl', false) === null
      && manifest.path('ground', 'sendai_cl', false) === null
      && manifest.path('ship', 'sendai_cl', 'bogus') === null
      && manifest.size('ship', 'sendai_cl', 'bogus') === null
      && manifest.path('ship', 'SENDAI_CL', false) === null);
    // 神川丸級登録: 図鑑は通常絵のみ、秋津洲型・千歳型へ漏れない。
    // 艦艇詳細は無傷・被弾のみ通常絵、火災あり・大破で火災絵、識別図譜はSVG維持
    const kamikawaEntry = all.find((e) => e.kind === 'ship' && e.key === 'av_kamikawa');
    const kamikawaHtml = enc.detailHtml(kamikawaEntry);
    const mkKamikawa = (hp, fire = 0) => ({ classKey: 'av_kamikawa',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const kamikawaLayout = kamikawaEntry.spec.layout || 'ca_tone';
    const kamikawaCalm = ryujoUi.buildShipDetailArt(kamikawaLayout, mkKamikawa(100), '特設水上機母艦（神川丸級）');
    const kamikawaHit = ryujoUi.buildShipDetailArt(kamikawaLayout, mkKamikawa(85), '特設水上機母艦（神川丸級）');
    const kamikawaBurning = ryujoUi.buildShipDetailArt(kamikawaLayout, mkKamikawa(100, 1), '特設水上機母艦（神川丸級）');
    const kamikawaHeavy = ryujoUi.buildShipDetailArt(kamikawaLayout, mkKamikawa(40), '特設水上機母艦（神川丸級）');
    const kamikawaCatalog = ryujoUi.buildShipCatalogArt(kamikawaLayout, 'av_kamikawa', '特設水上機母艦（神川丸級）');
    const kamikawaNeighborHtml = ['akitsushima_av', 'chitose_cs']
      .map((k) => enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === k)));
    check('兵器イラスト: 神川丸級は図鑑で通常絵のみ・隣接艦級へ漏れない',
      all.filter((e) => e.key === 'av_kamikawa').length === 1
      && enc.filterEntries({ query: '神川丸' }).some((e) => e.key === 'av_kamikawa')
      && enc.filterEntries({ kind: 'ship', owner: 'JP', category: 'AV' })
        .some((e) => e.key === 'av_kamikawa')
      && kamikawaHtml.includes('src="assets/weapon-art/ship/av_kamikawa.svg?v=')
      && !kamikawaHtml.includes('av_kamikawa_fire.svg')
      && kamikawaEntry.year === 1937
      && kamikawaHtml.includes('1937年') && !kamikawaHtml.includes('1935年以前')
      && kamikawaHtml.includes('高速貨物船「川型」を改装した特設水上機母艦')
      && kamikawaHtml.includes('前線に水上機基地を開き')
      && kamikawaHtml.includes('1937〜1942年')
      && kamikawaEntry.spec.airCap === 12 && kamikawaHtml.includes('搭載機（実運用数）') && kamikawaHtml.includes('12機')
      && kamikawaHtml.includes('生涯上限') && kamikawaHtml.includes('4隻')
      && world.limitedCapOf('ship', 'av_kamikawa')?.total === 4
      && world.getProductionWindow('ship', 'av_kamikawa', 'JP')?.minYear === 1937
      && world.getProductionWindow('ship', 'av_kamikawa', 'JP')?.maxYear === 1942
      && !kamikawaHtml.includes('イラストは姿の一例です')
      && !kamikawaBurning.includes('イラストは姿の一例です')
      && kamikawaHtml.includes('特設水上機母艦（神川丸級）')
      && kamikawaHtml.includes('width="1280" height="480"')
      && kamikawaHtml.includes('alt="特設水上機母艦（神川丸級）のイラスト"')
      && kamikawaHtml.includes('onerror=')
      && kamikawaHtml.includes('enc-art-fallback')
      && (kamikawaHtml.match(/<img/g) || []).length === 1
      && manifest.path('ship', 'av_kamikawa', false)
        === `assets/weapon-art/ship/av_kamikawa.svg?v=${manifest.ship.av_kamikawa[2]}`
      && manifest.path('ship', 'av_kamikawa', true)
        === `assets/weapon-art/ship/av_kamikawa_fire.svg?v=${manifest.shipFire.av_kamikawa[2]}`
      && JSON.stringify(manifest.size('ship', 'av_kamikawa', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'av_kamikawa', true)) === '[1280,480]'
      && manifest.ship.av_kamikawa[2] !== manifest.shipFire.av_kamikawa[2]
      && kamikawaNeighborHtml.every((html) => !html.includes('<img')
        && !html.includes('av_kamikawa'))
      && manifest.path('ship', 'akitsushima_av', false) === null
      && manifest.path('ship', 'akitsushima_av', true) === null
      && manifest.path('ship', 'chitose_cs', false) === null
      && manifest.path('ship', 'chitose_cs', true) === null
      && kamikawaCalm.includes('src="assets/weapon-art/ship/av_kamikawa.svg?v=')
      && kamikawaHit.includes('src="assets/weapon-art/ship/av_kamikawa.svg?v=')
      && kamikawaBurning.includes('src="assets/weapon-art/ship/av_kamikawa_fire.svg?v=')
      && kamikawaHeavy.includes('src="assets/weapon-art/ship/av_kamikawa_fire.svg?v=')
      && kamikawaBurning.includes('alt="特設水上機母艦（神川丸級）のイラスト（火災・大破）"')
      && kamikawaBurning.includes('dataset.artFallback')
      && kamikawaBurning.includes("this.src='assets/weapon-art/ship/av_kamikawa.svg?v=")
      && kamikawaBurning.includes('ship-detail-art-fallback')
      && !kamikawaCatalog.includes('<img') && kamikawaCatalog.includes('<svg'));
    // 伊勢型（改装前）登録: 図鑑は通常絵のみ、航空戦艦とは別キー。
    // 艦艇詳細は無傷・被弾のみ通常絵、火災あり・大破で火災絵、識別図譜はSVG維持
    const ise1935Entry = all.find((e) => e.kind === 'ship' && e.key === 'ise_1935_bb');
    const ise1935Html = enc.detailHtml(ise1935Entry);
    const mkIse1935 = (hp, fire = 0) => ({ classKey: 'ise_1935_bb',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const ise1935Layout = ise1935Entry.spec.layout || 'bb';
    const ise1935Calm = ryujoUi.buildShipDetailArt(ise1935Layout, mkIse1935(100), '伊勢型戦艦（改装前）');
    const ise1935Hit = ryujoUi.buildShipDetailArt(ise1935Layout, mkIse1935(85), '伊勢型戦艦（改装前）');
    const ise1935Burning = ryujoUi.buildShipDetailArt(ise1935Layout, mkIse1935(100, 1), '伊勢型戦艦（改装前）');
    const ise1935Heavy = ryujoUi.buildShipDetailArt(ise1935Layout, mkIse1935(40), '伊勢型戦艦（改装前）');
    const ise1935Catalog = ryujoUi.buildShipCatalogArt(ise1935Layout, 'ise_1935_bb', '伊勢型戦艦（改装前）');
    const iseNeighborHtml = ['ise_hybrid_bb']
      .map((k) => enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === k)));
    check('兵器イラスト: 伊勢型戦艦（改装前）は図鑑で通常絵のみ・航空戦艦と別キー',
      all.filter((e) => e.key === 'ise_1935_bb').length === 1
      && enc.filterEntries({ query: '伊勢型戦艦（改装前）' })
        .some((e) => e.key === 'ise_1935_bb')
      && enc.filterEntries({ kind: 'ship', owner: 'JP', category: ise1935Entry.category })
        .some((e) => e.key === 'ise_1935_bb')
      && ise1935Html.includes('src="assets/weapon-art/ship/ise_1935_bb.svg?v=')
      && !ise1935Html.includes('ise_1935_bb_fire.svg')
      && ise1935Html.includes('伊勢型戦艦（改装前）')
      && ise1935Html.includes('36cm連装砲×6基(12門)')
      && ise1935Html.includes('14cm単装副砲×16・12.7cm連装高角砲×4基(8門)')
      && ise1935Html.includes('40mm連装機関砲×2基')
      && ise1935Html.includes('width="1280" height="480"')
      && ise1935Html.includes('alt="伊勢型戦艦（改装前）のイラスト"')
      && ise1935Html.includes('onerror=')
      && ise1935Html.includes('enc-art-fallback')
      && (ise1935Html.match(/<img/g) || []).length === 1
      && manifest.path('ship', 'ise_1935_bb', false)
        === `assets/weapon-art/ship/ise_1935_bb.svg?v=${manifest.ship.ise_1935_bb[2]}`
      && manifest.path('ship', 'ise_1935_bb', true)
        === `assets/weapon-art/ship/ise_1935_bb_fire.svg?v=${manifest.shipFire.ise_1935_bb[2]}`
      && JSON.stringify(manifest.size('ship', 'ise_1935_bb', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'ise_1935_bb', true)) === '[1280,480]'
      && manifest.ship.ise_1935_bb[2] !== manifest.shipFire.ise_1935_bb[2]
      && iseNeighborHtml.every((html) => html.includes('src="assets/weapon-art/ship/ise_hybrid_bb.svg?v=')
        && !html.includes('ise_1935_bb'))
      && manifest.ship.ise_1935_bb[2] !== manifest.ship.ise_hybrid_bb[2]
      && ise1935Calm.includes('src="assets/weapon-art/ship/ise_1935_bb.svg?v=')
      && ise1935Hit.includes('src="assets/weapon-art/ship/ise_1935_bb.svg?v=')
      && ise1935Burning.includes('src="assets/weapon-art/ship/ise_1935_bb_fire.svg?v=')
      && ise1935Heavy.includes('src="assets/weapon-art/ship/ise_1935_bb_fire.svg?v=')
      && ise1935Burning.includes('alt="伊勢型戦艦（改装前）のイラスト（火災・大破）"')
      && ise1935Burning.includes('dataset.artFallback')
      && ise1935Burning.includes("this.src='assets/weapon-art/ship/ise_1935_bb.svg?v=")
      && ise1935Burning.includes('ship-detail-art-fallback')
      && !ise1935Catalog.includes('<img') && ise1935Catalog.includes('<svg'));

    // 伊勢型（1937年・近代化改装後）登録: 図鑑は通常絵のみ、
    // 改装前・航空戦艦とは別キー。艦艇詳細は火災あり・大破で火災絵
    const iseBbEntry = all.find((e) => e.kind === 'ship' && e.key === 'ise_bb');
    const iseBbHtml = enc.detailHtml(iseBbEntry);
    const mkIseBb = (hp, fire = 0) => ({ classKey: 'ise_bb',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const iseBbLayout = iseBbEntry.spec.layout || 'bb';
    const iseBbCalm = ryujoUi.buildShipDetailArt(iseBbLayout, mkIseBb(100), '伊勢型戦艦');
    const iseBbHit = ryujoUi.buildShipDetailArt(iseBbLayout, mkIseBb(85), '伊勢型戦艦');
    const iseBbBurning = ryujoUi.buildShipDetailArt(iseBbLayout, mkIseBb(100, 1), '伊勢型戦艦');
    const iseBbHeavy = ryujoUi.buildShipDetailArt(iseBbLayout, mkIseBb(40), '伊勢型戦艦');
    const iseBbCatalog = ryujoUi.buildShipCatalogArt(iseBbLayout, 'ise_bb', '伊勢型戦艦');
    const iseBbHybridHtml = enc.detailHtml(
      all.find((e) => e.kind === 'ship' && e.key === 'ise_hybrid_bb'));
    check('兵器イラスト: 伊勢型戦艦（近代化改装後）は図鑑で通常絵のみ・航空戦艦と別キー',
      all.filter((e) => e.key === 'ise_bb').length === 1
      && enc.filterEntries({ query: '伊勢型戦艦' })
        .some((e) => e.key === 'ise_bb')
      && enc.filterEntries({ kind: 'ship', owner: 'JP', category: iseBbEntry.category })
        .some((e) => e.key === 'ise_bb')
      && iseBbHtml.includes('src="assets/weapon-art/ship/ise_bb.svg?v=')
      && !iseBbHtml.includes('ise_bb_fire.svg')
      && !iseBbHtml.includes('ise_1935_bb.svg')
      && iseBbHtml.includes('伊勢型戦艦')
      && iseBbHtml.includes('36cm連装砲×6基(12門)')
      && iseBbHtml.includes('14cm単装副砲×16・12.7cm連装高角砲×4基(8門)')
      && iseBbHtml.includes('25mm連装機銃×10基(20挺)')
      && iseBbHtml.includes('width="1280" height="480"')
      && iseBbHtml.includes('alt="伊勢型戦艦のイラスト"')
      && iseBbHtml.includes('onerror=')
      && iseBbHtml.includes('enc-art-fallback')
      && (iseBbHtml.match(/<img/g) || []).length === 1
      && manifest.path('ship', 'ise_bb', false)
        === `assets/weapon-art/ship/ise_bb.svg?v=${manifest.ship.ise_bb[2]}`
      && manifest.path('ship', 'ise_bb', true)
        === `assets/weapon-art/ship/ise_bb_fire.svg?v=${manifest.shipFire.ise_bb[2]}`
      && JSON.stringify(manifest.size('ship', 'ise_bb', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'ise_bb', true)) === '[1280,480]'
      && manifest.ship.ise_bb[2] !== manifest.shipFire.ise_bb[2]
      && manifest.ship.ise_bb[2] !== manifest.ship.ise_1935_bb[2]
      && iseBbHybridHtml.includes('src="assets/weapon-art/ship/ise_hybrid_bb.svg?v=')
      && !iseBbHybridHtml.includes('ise_bb.svg')
      && manifest.ship.ise_bb[2] !== manifest.ship.ise_hybrid_bb[2]
      && iseBbCalm.includes('src="assets/weapon-art/ship/ise_bb.svg?v=')
      && iseBbHit.includes('src="assets/weapon-art/ship/ise_bb.svg?v=')
      && iseBbBurning.includes('src="assets/weapon-art/ship/ise_bb_fire.svg?v=')
      && iseBbHeavy.includes('src="assets/weapon-art/ship/ise_bb_fire.svg?v=')
      && iseBbBurning.includes('alt="伊勢型戦艦のイラスト（火災・大破）"')
      && iseBbBurning.includes('dataset.artFallback')
      && iseBbBurning.includes("this.src='assets/weapon-art/ship/ise_bb.svg?v=")
      && iseBbBurning.includes('ship-detail-art-fallback')
      && !iseBbCatalog.includes('<img') && iseBbCatalog.includes('<svg'));

    // 伊勢型航空戦艦登録: 図鑑は通常絵のみ、改装前・近代化改装後とは別キー。
    // 艦艇詳細は火災あり・大破で火災絵、識別図譜はSVG維持
    const iseHybridEntry = all.find((e) => e.kind === 'ship' && e.key === 'ise_hybrid_bb');
    const iseHybridHtml = enc.detailHtml(iseHybridEntry);
    const mkIseHybrid = (hp, fire = 0) => ({ classKey: 'ise_hybrid_bb',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const iseHybridLayout = iseHybridEntry.spec.layout || 'bb';
    const iseHybridCalm = ryujoUi.buildShipDetailArt(iseHybridLayout, mkIseHybrid(100), '伊勢型航空戦艦（改装型）');
    const iseHybridHit = ryujoUi.buildShipDetailArt(iseHybridLayout, mkIseHybrid(85), '伊勢型航空戦艦（改装型）');
    const iseHybridBurning = ryujoUi.buildShipDetailArt(iseHybridLayout, mkIseHybrid(100, 1), '伊勢型航空戦艦（改装型）');
    const iseHybridHeavy = ryujoUi.buildShipDetailArt(iseHybridLayout, mkIseHybrid(40), '伊勢型航空戦艦（改装型）');
    const iseHybridCatalog = ryujoUi.buildShipCatalogArt(iseHybridLayout, 'ise_hybrid_bb', '伊勢型航空戦艦（改装型）');
    check('兵器イラスト: 伊勢型航空戦艦は図鑑で通常絵のみ・改装前後と別キー',
      all.filter((e) => e.key === 'ise_hybrid_bb').length === 1
      && enc.filterEntries({ query: '伊勢型航空戦艦' })
        .some((e) => e.key === 'ise_hybrid_bb')
      && enc.filterEntries({ kind: 'ship', owner: 'JP', category: iseHybridEntry.category })
        .some((e) => e.key === 'ise_hybrid_bb')
      && iseHybridHtml.includes('src="assets/weapon-art/ship/ise_hybrid_bb.svg?v=')
      && !iseHybridHtml.includes('ise_hybrid_bb_fire.svg')
      && !iseHybridHtml.includes('ise_1935_bb.svg')
      && !iseHybridHtml.includes('ise_bb.svg')
      && iseHybridHtml.includes('伊勢型航空戦艦（改装型）')
      && iseHybridHtml.includes('36cm連装砲×4基(8門)')
      && iseHybridHtml.includes('12.7cm連装高角砲×8基(16門)（14cm副砲は全廃）')
      && iseHybridHtml.includes('25mm三連装機銃×19基(57挺)（改装完了時）')
      && iseHybridHtml.includes('width="1280" height="480"')
      && iseHybridHtml.includes('alt="伊勢型航空戦艦（改装型）のイラスト"')
      && iseHybridHtml.includes('onerror=')
      && iseHybridHtml.includes('enc-art-fallback')
      && (iseHybridHtml.match(/<img/g) || []).length === 1
      && manifest.path('ship', 'ise_hybrid_bb', false)
        === `assets/weapon-art/ship/ise_hybrid_bb.svg?v=${manifest.ship.ise_hybrid_bb[2]}`
      && manifest.path('ship', 'ise_hybrid_bb', true)
        === `assets/weapon-art/ship/ise_hybrid_bb_fire.svg?v=${manifest.shipFire.ise_hybrid_bb[2]}`
      && JSON.stringify(manifest.size('ship', 'ise_hybrid_bb', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'ise_hybrid_bb', true)) === '[1280,480]'
      && manifest.ship.ise_hybrid_bb[2] !== manifest.shipFire.ise_hybrid_bb[2]
      && manifest.ship.ise_hybrid_bb[2] !== manifest.ship.ise_1935_bb[2]
      && manifest.ship.ise_hybrid_bb[2] !== manifest.ship.ise_bb[2]
      && iseHybridCalm.includes('src="assets/weapon-art/ship/ise_hybrid_bb.svg?v=')
      && iseHybridHit.includes('src="assets/weapon-art/ship/ise_hybrid_bb.svg?v=')
      && iseHybridBurning.includes('src="assets/weapon-art/ship/ise_hybrid_bb_fire.svg?v=')
      && iseHybridHeavy.includes('src="assets/weapon-art/ship/ise_hybrid_bb_fire.svg?v=')
      && iseHybridBurning.includes('alt="伊勢型航空戦艦（改装型）のイラスト（火災・大破）"')
      && iseHybridBurning.includes('dataset.artFallback')
      && iseHybridBurning.includes("this.src='assets/weapon-art/ship/ise_hybrid_bb.svg?v=")
      && iseHybridBurning.includes('ship-detail-art-fallback')
      && !iseHybridCatalog.includes('<img') && iseHybridCatalog.includes('<svg'));

    // 特設砲艦登録（2026-12-23）: 図鑑は通常絵のみ、艦艇詳細は
    // 火災あり・大破で火災絵、勢多型へ漏れない
    // （特設駆潜艇は同日別途登録済みで、砲艦絵は混ざらない）
    const auxGunboatEntry = all.find((e) => e.kind === 'ship' && e.key === 'aux_gunboat');
    const auxGunboatHtml = enc.detailHtml(auxGunboatEntry);
    const auxSubchaserHtml = enc.detailHtml(
      all.find((e) => e.kind === 'ship' && e.key === 'aux_subchaser'));
    const setaHtml = enc.detailHtml(
      all.find((e) => e.kind === 'ship' && e.key === 'seta_gunboat'));
    const mkAuxGunboat = (hp, fire = 0) => ({ classKey: 'aux_gunboat',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const auxLayout = auxGunboatEntry.spec.layout || 'aux';
    const auxCalm = ryujoUi.buildShipDetailArt(auxLayout, mkAuxGunboat(100), '特設砲艦');
    const auxHit = ryujoUi.buildShipDetailArt(auxLayout, mkAuxGunboat(85), '特設砲艦');
    const auxBurning = ryujoUi.buildShipDetailArt(auxLayout, mkAuxGunboat(100, 1), '特設砲艦');
    const auxHeavy = ryujoUi.buildShipDetailArt(auxLayout, mkAuxGunboat(40), '特設砲艦');
    const auxCatalog = ryujoUi.buildShipCatalogArt(auxLayout, 'aux_gunboat', '特設砲艦');
    check('兵器イラスト: 特設砲艦は図鑑で通常絵のみ・勢多型へ漏れない',
      all.filter((e) => e.key === 'aux_gunboat').length === 1
      && enc.filterEntries({ query: '特設砲艦' })
        .some((e) => e.key === 'aux_gunboat')
      && auxGunboatHtml.includes('src="assets/weapon-art/ship/aux_gunboat.svg?v=')
      && !auxGunboatHtml.includes('aux_gunboat_fire.svg')
      && auxGunboatHtml.includes('特設砲艦')
      && auxGunboatHtml.includes('12cm単装砲×1基(1門)')
      && auxGunboatHtml.includes('width="1280" height="480"')
      && auxGunboatHtml.includes('alt="特設砲艦のイラスト"')
      && auxGunboatHtml.includes('onerror=')
      && auxGunboatHtml.includes('enc-art-fallback')
      && (auxGunboatHtml.match(/<img/g) || []).length === 1
      && !auxSubchaserHtml.includes('aux_gunboat')
      && !setaHtml.includes('<img')
      && manifest.path('ship', 'aux_gunboat', false)
        === `assets/weapon-art/ship/aux_gunboat.svg?v=${manifest.ship.aux_gunboat[2]}`
      && manifest.path('ship', 'aux_gunboat', true)
        === `assets/weapon-art/ship/aux_gunboat_fire.svg?v=${manifest.shipFire.aux_gunboat[2]}`
      && manifest.path('ship', 'seta_gunboat', false) === null
      && JSON.stringify(manifest.size('ship', 'aux_gunboat', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'aux_gunboat', true)) === '[1280,480]'
      && manifest.ship.aux_gunboat[2] !== manifest.shipFire.aux_gunboat[2]
      && auxCalm.includes('src="assets/weapon-art/ship/aux_gunboat.svg?v=')
      && auxHit.includes('src="assets/weapon-art/ship/aux_gunboat.svg?v=')
      && auxBurning.includes('src="assets/weapon-art/ship/aux_gunboat_fire.svg?v=')
      && auxHeavy.includes('src="assets/weapon-art/ship/aux_gunboat_fire.svg?v=')
      && auxBurning.includes('alt="特設砲艦のイラスト（火災・大破）"')
      && auxBurning.includes('dataset.artFallback')
      && auxBurning.includes("this.src='assets/weapon-art/ship/aux_gunboat.svg?v=")
      && auxBurning.includes('ship-detail-art-fallback')
      && !auxCatalog.includes('<img') && auxCatalog.includes('<svg'));

    // 特設駆潜艇登録（2026-12-23）: 図鑑は通常絵のみ、艦艇詳細は
    // 火災あり・大破で火災絵、第十三号型・特設砲艦へ漏れない
    const auxSubEntry = all.find((e) => e.kind === 'ship' && e.key === 'aux_subchaser');
    const no13Html = enc.detailHtml(
      all.find((e) => e.kind === 'ship' && e.key === 'subchaser_no13'));
    const mkAuxSub = (hp, fire = 0) => ({ classKey: 'aux_subchaser',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const auxSubLayout = auxSubEntry.spec.layout || 'aux';
    const auxSubCalm = ryujoUi.buildShipDetailArt(auxSubLayout, mkAuxSub(100), '特設駆潜艇');
    const auxSubHit = ryujoUi.buildShipDetailArt(auxSubLayout, mkAuxSub(85), '特設駆潜艇');
    const auxSubBurning = ryujoUi.buildShipDetailArt(auxSubLayout, mkAuxSub(100, 1), '特設駆潜艇');
    const auxSubHeavy = ryujoUi.buildShipDetailArt(auxSubLayout, mkAuxSub(40), '特設駆潜艇');
    const auxSubCatalog = ryujoUi.buildShipCatalogArt(auxSubLayout, 'aux_subchaser', '特設駆潜艇');
    check('兵器イラスト: 特設駆潜艇は図鑑で通常絵のみ・第十三号型へ漏れない',
      all.filter((e) => e.key === 'aux_subchaser').length === 1
      && enc.filterEntries({ query: '特設駆潜艇' })
        .some((e) => e.key === 'aux_subchaser')
      && auxSubchaserHtml.includes('src="assets/weapon-art/ship/aux_subchaser.svg?v=')
      && !auxSubchaserHtml.includes('aux_subchaser_fire.svg')
      && auxSubchaserHtml.includes('特設駆潜艇')
      && auxSubchaserHtml.includes('8cm単装砲×1基(1門)')
      && auxSubchaserHtml.includes('width="1280" height="480"')
      && auxSubchaserHtml.includes('alt="特設駆潜艇のイラスト"')
      && auxSubchaserHtml.includes('onerror=')
      && auxSubchaserHtml.includes('enc-art-fallback')
      && (auxSubchaserHtml.match(/<img/g) || []).length === 1
      && !no13Html.includes('<img')
      && manifest.path('ship', 'aux_subchaser', false)
        === `assets/weapon-art/ship/aux_subchaser.svg?v=${manifest.ship.aux_subchaser[2]}`
      && manifest.path('ship', 'aux_subchaser', true)
        === `assets/weapon-art/ship/aux_subchaser_fire.svg?v=${manifest.shipFire.aux_subchaser[2]}`
      && manifest.path('ship', 'subchaser_no13', false) === null
      && JSON.stringify(manifest.size('ship', 'aux_subchaser', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'aux_subchaser', true)) === '[1280,480]'
      && manifest.ship.aux_subchaser[2] !== manifest.shipFire.aux_subchaser[2]
      && manifest.ship.aux_subchaser[2] !== manifest.ship.aux_gunboat[2]
      && auxSubCalm.includes('src="assets/weapon-art/ship/aux_subchaser.svg?v=')
      && auxSubHit.includes('src="assets/weapon-art/ship/aux_subchaser.svg?v=')
      && auxSubBurning.includes('src="assets/weapon-art/ship/aux_subchaser_fire.svg?v=')
      && auxSubHeavy.includes('src="assets/weapon-art/ship/aux_subchaser_fire.svg?v=')
      && auxSubBurning.includes('alt="特設駆潜艇のイラスト（火災・大破）"')
      && auxSubBurning.includes('dataset.artFallback')
      && auxSubBurning.includes("this.src='assets/weapon-art/ship/aux_subchaser.svg?v=")
      && auxSubBurning.includes('ship-detail-art-fallback')
      && !auxSubCatalog.includes('<img') && auxSubCatalog.includes('<svg'));

    // 海大6型潜水艦登録（2026-12-23）: 図鑑は通常絵のみ、艦艇詳細は
    // 潜望鏡深度／深々度かつ港外で潜行絵、浮上・停泊中は通常絵、
    // 親艦級（海大1〜5型）・海大7型へ漏れない
    const kaidai6Entry = all.find((e) => e.kind === 'ship' && e.key === 'kaidai6_ss');
    const kaidai6Html = enc.detailHtml(kaidai6Entry);
    const kaidaiHtml = enc.detailHtml(
      all.find((e) => e.kind === 'ship' && e.key === 'kaidai_ss'));
    const kaidai7Html = enc.detailHtml(
      all.find((e) => e.kind === 'ship' && e.key === 'kaidai7_ss'));
    const mkKaidai6 = (hp, fire = 0) => ({ classKey: 'kaidai6_ss',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const kaidai6Art = (ship, opts) => ryujoUi.buildShipDetailArt(
      'ss', ship, '海大6型潜水艦', null, opts);
    const kaidai6Surface = kaidai6Art(mkKaidai6(100), { subDepth: 'surface' });
    const kaidai6Periscope = kaidai6Art(mkKaidai6(100), { subDepth: 'periscope' });
    const kaidai6Deep = kaidai6Art(mkKaidai6(100), { subDepth: 'deep' });
    const kaidai6Docked = kaidai6Art(mkKaidai6(100),
      { subDepth: 'periscope', dockedBaseId: 'kure' });
    const kaidai6BurningSub = kaidai6Art(mkKaidai6(100, 1), { subDepth: 'periscope' });
    const kaidai6Catalog = ryujoUi.buildShipCatalogArt('ss', 'kaidai6_ss', '海大6型潜水艦');
    check('兵器イラスト: 海大6型潜水艦は図鑑で通常絵のみ・潜航中だけ潜行絵',
      all.filter((e) => e.key === 'kaidai6_ss').length === 1
      && enc.filterEntries({ query: '海大6型' })
        .some((e) => e.key === 'kaidai6_ss')
      && kaidai6Html.includes('src="assets/weapon-art/ship/kaidai6_ss.svg?v=')
      && !kaidai6Html.includes('kaidai6_ss_submerged.svg')
      && !kaidai6Html.includes('kaidai6_ss_fire.svg')
      && kaidai6Html.includes('海大6型潜水艦')
      && kaidai6Html.includes('10cm単装高角砲×1門（伊171以降は12cm単装砲）')
      && kaidai6Html.includes('53cm前後魚雷発射管×6門（艦首4門・艦尾2門、魚雷14本）')
      && globalThis.SolomonShips.SHIP_CLASSES.kaidai6_ss.torpCount === 14
      && globalThis.SolomonShips.SHIP_CLASSES.kaidai6_ss.maxKt === 23
      && kaidai7Html.includes('53cm艦首魚雷発射管×6門（九五式魚雷12本）')
      && kaidai7Html.includes('25mm連装機銃×1基(2挺)')
      && globalThis.SolomonShips.SHIP_CLASSES.kaidai7_ss.torpCount === 12
      && kaidai6Html.includes('width="1280" height="480"')
      && kaidai6Html.includes('alt="海大6型潜水艦のイラスト"')
      && (kaidai6Html.match(/<img/g) || []).length === 1
      && !kaidaiHtml.includes('<img')
      && !kaidai7Html.includes('<img')
      && manifest.path('ship', 'kaidai6_ss', 'normal')
        === `assets/weapon-art/ship/kaidai6_ss.svg?v=${manifest.ship.kaidai6_ss[2]}`
      && manifest.path('ship', 'kaidai6_ss', 'submerged')
        === `assets/weapon-art/ship/kaidai6_ss_submerged.svg?v=${manifest.shipSubmerged.kaidai6_ss[2]}`
      && manifest.path('ship', 'kaidai6_ss', 'fire') === null
      && manifest.path('ship', 'kaidai_ss', false) === null
      && manifest.path('ship', 'kaidai7_ss', false) === null
      && JSON.stringify(manifest.size('ship', 'kaidai6_ss', 'normal')) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'kaidai6_ss', 'submerged')) === '[1280,480]'
      && manifest.ship.kaidai6_ss[2] !== manifest.shipSubmerged.kaidai6_ss[2]
      && kaidai6Surface.includes('src="assets/weapon-art/ship/kaidai6_ss.svg?v=')
      && !kaidai6Surface.includes('kaidai6_ss_submerged.svg')
      && kaidai6Periscope.includes('src="assets/weapon-art/ship/kaidai6_ss_submerged.svg?v=')
      && kaidai6Periscope.includes('alt="海大6型潜水艦のイラスト（潜航中）"')
      && kaidai6Periscope.includes('dataset.artFallback')
      && kaidai6Periscope.includes("this.src='assets/weapon-art/ship/kaidai6_ss.svg?v=")
      && kaidai6Deep.includes('src="assets/weapon-art/ship/kaidai6_ss_submerged.svg?v=')
      && kaidai6Docked.includes('src="assets/weapon-art/ship/kaidai6_ss.svg?v=')
      && !kaidai6Docked.includes('kaidai6_ss_submerged.svg')
      && kaidai6BurningSub.includes('src="assets/weapon-art/ship/kaidai6_ss_submerged.svg?v=')
      && kaidai6BurningSub.includes('data-fire="1"')
      && !kaidai6Catalog.includes('<img') && kaidai6Catalog.includes('<svg'));

    // 伊121型機雷敷設潜水艦登録（2026-12-24）: 図鑑は通常絵のみ、
    // 艦艇詳細は潜望鏡深度／深々度かつ港外で潜行絵、浮上・停泊中は
    // 通常絵、親艦級（海大1〜5型）へ漏れない
    const i121Entry = all.find((e) => e.kind === 'ship' && e.key === 'i121_ss');
    const i121Html = enc.detailHtml(i121Entry);
    const mkI121 = (hp, fire = 0) => ({ classKey: 'i121_ss',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const i121Art = (ship, opts) => ryujoUi.buildShipDetailArt(
      'ss', ship, '伊121型機雷敷設潜水艦', null, opts);
    const i121Surface = i121Art(mkI121(100), { subDepth: 'surface' });
    const i121Periscope = i121Art(mkI121(100), { subDepth: 'periscope' });
    const i121Deep = i121Art(mkI121(100), { subDepth: 'deep' });
    const i121Docked = i121Art(mkI121(100),
      { subDepth: 'periscope', dockedBaseId: 'kure' });
    const i121BurningSub = i121Art(mkI121(100, 1), { subDepth: 'periscope' });
    const i121Catalog = ryujoUi.buildShipCatalogArt(
      'ss', 'i121_ss', '伊121型機雷敷設潜水艦');
    check('兵器イラスト: 伊121型機雷敷設潜水艦は図鑑で通常絵のみ・潜航中だけ潜行絵',
      all.filter((e) => e.key === 'i121_ss').length === 1
      && enc.filterEntries({ query: '伊121型' })
        .some((e) => e.key === 'i121_ss')
      && i121Html.includes('src="assets/weapon-art/ship/i121_ss.svg?v=')
      && !i121Html.includes('i121_ss_submerged.svg')
      && !i121Html.includes('i121_ss_fire.svg')
      && i121Html.includes('伊121型機雷敷設潜水艦')
      && i121Html.includes('12cm単装甲板砲×1門')
      && i121Html.includes('53cm艦首魚雷発射管×4門・機雷42個')
      && globalThis.SolomonShips.SHIP_CLASSES.i121_ss.torpCount === 12
      && globalThis.SolomonShips.SHIP_CLASSES.i121_ss.cargo === 4
      && i121Html.includes('width="1280" height="480"')
      && i121Html.includes('alt="伊121型機雷敷設潜水艦のイラスト"')
      && (i121Html.match(/<img/g) || []).length === 1
      && !kaidaiHtml.includes('<img')
      && manifest.path('ship', 'i121_ss', 'normal')
        === `assets/weapon-art/ship/i121_ss.svg?v=${manifest.ship.i121_ss[2]}`
      && manifest.path('ship', 'i121_ss', 'submerged')
        === `assets/weapon-art/ship/i121_ss_submerged.svg?v=${manifest.shipSubmerged.i121_ss[2]}`
      && manifest.path('ship', 'i121_ss', 'fire') === null
      && manifest.path('ship', 'kaidai_ss', 'submerged') === null
      && JSON.stringify(manifest.size('ship', 'i121_ss', 'normal')) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'i121_ss', 'submerged')) === '[1280,480]'
      && manifest.ship.i121_ss[2] !== manifest.shipSubmerged.i121_ss[2]
      && i121Surface.includes('src="assets/weapon-art/ship/i121_ss.svg?v=')
      && !i121Surface.includes('i121_ss_submerged.svg')
      && i121Periscope.includes('src="assets/weapon-art/ship/i121_ss_submerged.svg?v=')
      && i121Periscope.includes('alt="伊121型機雷敷設潜水艦のイラスト（潜航中）"')
      && i121Periscope.includes('dataset.artFallback')
      && i121Periscope.includes("this.src='assets/weapon-art/ship/i121_ss.svg?v=")
      && i121Deep.includes('src="assets/weapon-art/ship/i121_ss_submerged.svg?v=')
      && i121Docked.includes('src="assets/weapon-art/ship/i121_ss.svg?v=')
      && !i121Docked.includes('i121_ss_submerged.svg')
      && i121BurningSub.includes('src="assets/weapon-art/ship/i121_ss_submerged.svg?v=')
      && i121BurningSub.includes('data-fire="1"')
      && !i121Catalog.includes('<img') && i121Catalog.includes('<svg'));

    // ポートランド級重巡登録（2026-12-24）: 図鑑は通常絵のみ、
    // 艦艇詳細は火災あり・大破で火災絵、隣接重巡へ漏れない
    const portlandEntry = all.find((e) => e.kind === 'ship' && e.key === 'portland_ca');
    const portlandHtml = enc.detailHtml(portlandEntry);
    const northamptonHtml = enc.detailHtml(
      all.find((e) => e.kind === 'ship' && e.key === 'northampton_ca'));
    const newOrleansHtml = enc.detailHtml(
      all.find((e) => e.kind === 'ship' && e.key === 'neworleans_ca'));
    const mkPortland = (hp, fire = 0) => ({ classKey: 'portland_ca',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const portlandLayout = portlandEntry.spec.layout || 'ca_us';
    const portlandCalm = ryujoUi.buildShipDetailArt(
      portlandLayout, mkPortland(100), 'ポートランド級重巡');
    const portlandHit = ryujoUi.buildShipDetailArt(
      portlandLayout, mkPortland(85), 'ポートランド級重巡');
    const portlandBurning = ryujoUi.buildShipDetailArt(
      portlandLayout, mkPortland(100, 1), 'ポートランド級重巡');
    const portlandHeavy = ryujoUi.buildShipDetailArt(
      portlandLayout, mkPortland(40), 'ポートランド級重巡');
    const portlandCatalog = ryujoUi.buildShipCatalogArt(
      portlandLayout, 'portland_ca', 'ポートランド級重巡');
    check('兵器イラスト: ポートランド級重巡は図鑑で通常絵のみ・隣接重巡へ漏れない',
      all.filter((e) => e.key === 'portland_ca').length === 1
      && enc.filterEntries({ query: 'ポートランド級' })
        .some((e) => e.key === 'portland_ca')
      && portlandHtml.includes('src="assets/weapon-art/ship/portland_ca.svg?v=')
      && !portlandHtml.includes('portland_ca_fire.svg')
      && portlandHtml.includes('ポートランド級重巡')
      && portlandHtml.includes('20.3cm三連装砲×3基(9門)')
      && portlandHtml.includes('12.7cm単装高角砲×4基(4門)')
      && portlandHtml.includes('12.7mm機銃')
      && globalThis.SolomonShips.SHIP_CLASSES.portland_ca.armament.torp === 'なし'
      && globalThis.SolomonShips.SHIP_CLASSES.portland_ca.airCap === 4
      && globalThis.SolomonShips.SHIP_CLASSES.portland_ca.aa === 10
      && portlandHtml.includes('width="1280" height="480"')
      && portlandHtml.includes('alt="ポートランド級重巡のイラスト"')
      && portlandHtml.includes('onerror=')
      && portlandHtml.includes('enc-art-fallback')
      && (portlandHtml.match(/<img/g) || []).length === 1
      && !northamptonHtml.includes('<img')
      && !newOrleansHtml.includes('<img')
      && manifest.path('ship', 'portland_ca', false)
        === `assets/weapon-art/ship/portland_ca.svg?v=${manifest.ship.portland_ca[2]}`
      && manifest.path('ship', 'portland_ca', true)
        === `assets/weapon-art/ship/portland_ca_fire.svg?v=${manifest.shipFire.portland_ca[2]}`
      && manifest.path('ship', 'northampton_ca', false) === null
      && manifest.path('ship', 'neworleans_ca', false) === null
      && JSON.stringify(manifest.size('ship', 'portland_ca', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'portland_ca', true)) === '[1280,480]'
      && manifest.ship.portland_ca[2] !== manifest.shipFire.portland_ca[2]
      && portlandCalm.includes('src="assets/weapon-art/ship/portland_ca.svg?v=')
      && portlandHit.includes('src="assets/weapon-art/ship/portland_ca.svg?v=')
      && portlandBurning.includes('src="assets/weapon-art/ship/portland_ca_fire.svg?v=')
      && portlandHeavy.includes('src="assets/weapon-art/ship/portland_ca_fire.svg?v=')
      && portlandBurning.includes('alt="ポートランド級重巡のイラスト（火災・大破）"')
      && portlandBurning.includes('dataset.artFallback')
      && portlandBurning.includes("this.src='assets/weapon-art/ship/portland_ca.svg?v=")
      && portlandBurning.includes('ship-detail-art-fallback')
      && !portlandCatalog.includes('<img') && portlandCatalog.includes('<svg'));

    // 逸仙級軽巡登録（2027-01-01）: 図鑑は通常絵のみ、
    // 艦艇詳細は火災あり・大破で火災絵、隣接中華民国軽巡へ漏れない
    const yatsenEntry = all.find((e) => e.kind === 'ship' && e.key === 'yatsen_cl');
    const yatsenHtml = enc.detailHtml(yatsenEntry);
    const ninghaiHtml = enc.detailHtml(
      all.find((e) => e.kind === 'ship' && e.key === 'ninghai_cl'));
    const mkYatsen = (hp, fire = 0) => ({ classKey: 'yatsen_cl',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const yatsenLayout = yatsenEntry.spec.layout || 'cl';
    const yatsenCalm = ryujoUi.buildShipDetailArt(
      yatsenLayout, mkYatsen(100), '逸仙級軽巡');
    const yatsenHit = ryujoUi.buildShipDetailArt(
      yatsenLayout, mkYatsen(85), '逸仙級軽巡');
    const yatsenBurning = ryujoUi.buildShipDetailArt(
      yatsenLayout, mkYatsen(100, 1), '逸仙級軽巡');
    const yatsenHeavy = ryujoUi.buildShipDetailArt(
      yatsenLayout, mkYatsen(40), '逸仙級軽巡');
    const yatsenCatalog = ryujoUi.buildShipCatalogArt(
      yatsenLayout, 'yatsen_cl', '逸仙級軽巡');
    const yatsenIdent = ryujoUi.buildCatalogEntryArt(
      'ship', 'yatsen_cl', '逸仙級軽巡',
      { allowArt: true, fallbackHtml: yatsenCatalog });
    const yatsenIdentHidden = ryujoUi.buildCatalogEntryArt(
      'ship', 'yatsen_cl', '逸仙級軽巡',
      { allowArt: false, fallbackHtml: yatsenCatalog });
    check('兵器イラスト: 逸仙級軽巡は図鑑で通常絵のみ・隣接軽巡へ漏れない',
      all.filter((e) => e.key === 'yatsen_cl').length === 1
      && enc.filterEntries({ query: '逸仙' })
        .some((e) => e.key === 'yatsen_cl')
      && yatsenHtml.includes('src="assets/weapon-art/ship/yatsen_cl.svg?v=')
      && !yatsenHtml.includes('yatsen_cl_fire.svg')
      && yatsenHtml.includes('逸仙級軽巡')
      && yatsenHtml.includes('15.2cm単装砲×1・14cm単装砲×1')
      && yatsenHtml.includes('width="1280" height="480"')
      && yatsenHtml.includes('alt="逸仙級軽巡のイラスト"')
      && (yatsenHtml.match(/<img/g) || []).length === 1
      && !ninghaiHtml.includes('<img')
      && manifest.path('ship', 'yatsen_cl', false)
        === `assets/weapon-art/ship/yatsen_cl.svg?v=${manifest.ship.yatsen_cl[2]}`
      && manifest.path('ship', 'yatsen_cl', true)
        === `assets/weapon-art/ship/yatsen_cl_fire.svg?v=${manifest.shipFire.yatsen_cl[2]}`
      && manifest.path('ship', 'ninghai_cl', false) === null
      && JSON.stringify(manifest.size('ship', 'yatsen_cl', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'yatsen_cl', true)) === '[1280,480]'
      && manifest.ship.yatsen_cl[2] !== manifest.shipFire.yatsen_cl[2]
      && yatsenCalm.includes('src="assets/weapon-art/ship/yatsen_cl.svg?v=')
      && yatsenHit.includes('src="assets/weapon-art/ship/yatsen_cl.svg?v=')
      && yatsenBurning.includes('src="assets/weapon-art/ship/yatsen_cl_fire.svg?v=')
      && yatsenHeavy.includes('src="assets/weapon-art/ship/yatsen_cl_fire.svg?v=')
      && yatsenBurning.includes('alt="逸仙級軽巡のイラスト（火災・大破）"')
      && yatsenIdent.includes('src="assets/weapon-art/ship/yatsen_cl.svg?v=')
      && !yatsenIdent.includes('yatsen_cl_fire.svg')
      && !yatsenIdentHidden.includes('<img')
      && yatsenIdentHidden.includes('<svg')
      && !yatsenCatalog.includes('<img') && yatsenCatalog.includes('<svg'));

    // 永建級砲艦登録（2027-01-02）: 図鑑は通常絵のみ、
    // 艦艇詳細は火災あり・大破で火災絵、隣接中華民国砲艦へ漏れない
    const yongjianEntry = all.find((e) => e.kind === 'ship' && e.key === 'yongjian_pb');
    const yongjianHtml = enc.detailHtml(yongjianEntry);
    const zhongshanHtml = enc.detailHtml(
      all.find((e) => e.kind === 'ship' && e.key === 'zhongshan_pb'));
    const mkYongjian = (hp, fire = 0) => ({ classKey: 'yongjian_pb',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const yongjianLayout = yongjianEntry.spec.layout || 'aux';
    const yongjianCalm = ryujoUi.buildShipDetailArt(
      yongjianLayout, mkYongjian(100), '永建級砲艦');
    const yongjianHit = ryujoUi.buildShipDetailArt(
      yongjianLayout, mkYongjian(85), '永建級砲艦');
    const yongjianBurning = ryujoUi.buildShipDetailArt(
      yongjianLayout, mkYongjian(100, 1), '永建級砲艦');
    const yongjianHeavy = ryujoUi.buildShipDetailArt(
      yongjianLayout, mkYongjian(40), '永建級砲艦');
    const yongjianCatalog = ryujoUi.buildShipCatalogArt(
      yongjianLayout, 'yongjian_pb', '永建級砲艦');
    const yongjianIdent = ryujoUi.buildCatalogEntryArt(
      'ship', 'yongjian_pb', '永建級砲艦',
      { allowArt: true, fallbackHtml: yongjianCatalog });
    const yongjianIdentHidden = ryujoUi.buildCatalogEntryArt(
      'ship', 'yongjian_pb', '永建級砲艦',
      { allowArt: false, fallbackHtml: yongjianCatalog });
    check('兵器イラスト: 永建級砲艦は図鑑で通常絵のみ・隣接砲艦へ漏れない',
      all.filter((e) => e.key === 'yongjian_pb').length === 1
      && enc.filterEntries({ query: '永建' })
        .some((e) => e.key === 'yongjian_pb')
      && yongjianHtml.includes('src="assets/weapon-art/ship/yongjian_pb.svg?v=')
      && !yongjianHtml.includes('yongjian_pb_fire.svg')
      && yongjianHtml.includes('永建級砲艦')
      && yongjianHtml.includes('10.2cm単装砲×1門')
      && yongjianHtml.includes('4.7cm単装砲×4門')
      && yongjianHtml.includes('width="1280" height="480"')
      && yongjianHtml.includes('alt="永建級砲艦のイラスト"')
      && yongjianHtml.includes('onerror=')
      && yongjianHtml.includes('enc-art-fallback')
      && (yongjianHtml.match(/<img/g) || []).length === 1
      && !zhongshanHtml.includes('<img')
      && manifest.path('ship', 'yongjian_pb', false)
        === `assets/weapon-art/ship/yongjian_pb.svg?v=${manifest.ship.yongjian_pb[2]}`
      && manifest.path('ship', 'yongjian_pb', true)
        === `assets/weapon-art/ship/yongjian_pb_fire.svg?v=${manifest.shipFire.yongjian_pb[2]}`
      && manifest.path('ship', 'zhongshan_pb', false) === null
      && JSON.stringify(manifest.size('ship', 'yongjian_pb', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'yongjian_pb', true)) === '[1280,480]'
      && manifest.ship.yongjian_pb[2] !== manifest.shipFire.yongjian_pb[2]
      && yongjianCalm.includes('src="assets/weapon-art/ship/yongjian_pb.svg?v=')
      && yongjianHit.includes('src="assets/weapon-art/ship/yongjian_pb.svg?v=')
      && yongjianBurning.includes('src="assets/weapon-art/ship/yongjian_pb_fire.svg?v=')
      && yongjianHeavy.includes('src="assets/weapon-art/ship/yongjian_pb_fire.svg?v=')
      && yongjianBurning.includes('alt="永建級砲艦のイラスト（火災・大破）"')
      && yongjianBurning.includes('dataset.artFallback')
      && yongjianBurning.includes("this.src='assets/weapon-art/ship/yongjian_pb.svg?v=")
      && yongjianBurning.includes('ship-detail-art-fallback')
      && yongjianIdent.includes('src="assets/weapon-art/ship/yongjian_pb.svg?v=')
      && !yongjianIdent.includes('yongjian_pb_fire.svg')
      && !yongjianIdentHidden.includes('<img')
      && yongjianIdentHidden.includes('<svg')
      && !yongjianCatalog.includes('<img') && yongjianCatalog.includes('<svg'));

    // 永綏級河川砲艦登録（2027-01-02）: 図鑑は通常絵のみ、
    // 艦艇詳細は火災あり・大破で火災絵、隣接中華民国砲艦へ漏れない
    const yongsuiEntry = all.find((e) => e.kind === 'ship' && e.key === 'yongsui_gunboat');
    const yongsuiHtml = enc.detailHtml(yongsuiEntry);
    const minshengHtml = enc.detailHtml(
      all.find((e) => e.kind === 'ship' && e.key === 'minsheng_gunboat'));
    const mkYongsui = (hp, fire = 0) => ({ classKey: 'yongsui_gunboat',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const yongsuiLayout = yongsuiEntry.spec.layout || 'aux';
    const yongsuiCalm = ryujoUi.buildShipDetailArt(
      yongsuiLayout, mkYongsui(100), '永綏級河川砲艦');
    const yongsuiHit = ryujoUi.buildShipDetailArt(
      yongsuiLayout, mkYongsui(85), '永綏級河川砲艦');
    const yongsuiBurning = ryujoUi.buildShipDetailArt(
      yongsuiLayout, mkYongsui(100, 1), '永綏級河川砲艦');
    const yongsuiHeavy = ryujoUi.buildShipDetailArt(
      yongsuiLayout, mkYongsui(40), '永綏級河川砲艦');
    const yongsuiCatalog = ryujoUi.buildShipCatalogArt(
      yongsuiLayout, 'yongsui_gunboat', '永綏級河川砲艦');
    const yongsuiIdent = ryujoUi.buildCatalogEntryArt(
      'ship', 'yongsui_gunboat', '永綏級河川砲艦',
      { allowArt: true, fallbackHtml: yongsuiCatalog });
    const yongsuiIdentHidden = ryujoUi.buildCatalogEntryArt(
      'ship', 'yongsui_gunboat', '永綏級河川砲艦',
      { allowArt: false, fallbackHtml: yongsuiCatalog });
    check('兵器イラスト: 永綏級河川砲艦は図鑑で通常絵のみ・隣接砲艦へ漏れない',
      all.filter((e) => e.key === 'yongsui_gunboat').length === 1
      && enc.filterEntries({ query: '永綏' })
        .some((e) => e.key === 'yongsui_gunboat')
      && yongsuiHtml.includes('src="assets/weapon-art/ship/yongsui_gunboat.svg?v=')
      && !yongsuiHtml.includes('yongsui_gunboat_fire.svg')
      && yongsuiHtml.includes('永綏級河川砲艦')
      && yongsuiHtml.includes('15cm単装砲×1門')
      && yongsuiHtml.includes('12cm単装砲×1門')
      && yongsuiHtml.includes('width="1280" height="480"')
      && yongsuiHtml.includes('alt="永綏級河川砲艦のイラスト"')
      && yongsuiHtml.includes('onerror=')
      && yongsuiHtml.includes('enc-art-fallback')
      && (yongsuiHtml.match(/<img/g) || []).length === 1
      && !minshengHtml.includes('<img')
      && manifest.path('ship', 'yongsui_gunboat', false)
        === `assets/weapon-art/ship/yongsui_gunboat.svg?v=${manifest.ship.yongsui_gunboat[2]}`
      && manifest.path('ship', 'yongsui_gunboat', true)
        === `assets/weapon-art/ship/yongsui_gunboat_fire.svg?v=${manifest.shipFire.yongsui_gunboat[2]}`
      && manifest.path('ship', 'minsheng_gunboat', false) === null
      && manifest.path('ship', 'minsheng_gunboat', true) === null
      /* 長江版差し替え（2027-01-02）の退行固定: 旧絵へ戻ると落ちる */
      && manifest.ship.yongsui_gunboat[2] === 'aaf0d6a6'
      && manifest.shipFire.yongsui_gunboat[2] === '90a69d12'
      && JSON.stringify(manifest.size('ship', 'yongsui_gunboat', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'yongsui_gunboat', true)) === '[1280,480]'
      && manifest.ship.yongsui_gunboat[2] !== manifest.shipFire.yongsui_gunboat[2]
      && yongsuiCalm.includes('src="assets/weapon-art/ship/yongsui_gunboat.svg?v=')
      && yongsuiHit.includes('src="assets/weapon-art/ship/yongsui_gunboat.svg?v=')
      && yongsuiBurning.includes('src="assets/weapon-art/ship/yongsui_gunboat_fire.svg?v=')
      && yongsuiHeavy.includes('src="assets/weapon-art/ship/yongsui_gunboat_fire.svg?v=')
      && yongsuiBurning.includes('alt="永綏級河川砲艦のイラスト（火災・大破）"')
      && yongsuiBurning.includes('dataset.artFallback')
      && yongsuiBurning.includes("this.src='assets/weapon-art/ship/yongsui_gunboat.svg?v=")
      && yongsuiBurning.includes('ship-detail-art-fallback')
      && yongsuiIdent.includes('src="assets/weapon-art/ship/yongsui_gunboat.svg?v=')
      && !yongsuiIdent.includes('yongsui_gunboat_fire.svg')
      && !yongsuiIdentHidden.includes('<img')
      && yongsuiIdentHidden.includes('<svg')
      && !yongsuiCatalog.includes('<img') && yongsuiCatalog.includes('<svg'));

    // 初春型駆逐艦1934年改装後姿の作り直し絵（2027-01-02差し替え）: 図鑑は通常絵のみ、
    // 艦艇詳細は火災あり・大破で火災絵、隣接白露型へ漏れない。
    // 1944年改装後絵は aa_1944 施工済み艦だけ切り替える
    const hatsuharuEntry = all.find((e) => e.kind === 'ship' && e.key === 'hatsuharu_dd');
    const hatsuharuHtml = enc.detailHtml(hatsuharuEntry);
    const shiratsuyuHtml = enc.detailHtml(
      all.find((e) => e.kind === 'ship' && e.key === 'shiratsuyu_dd'));
    const mkHatsuharu = (hp, fire = 0, mods = []) => ({ classKey: 'hatsuharu_dd', mods,
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const hatsuharuLayout = hatsuharuEntry.spec.layout || 'aux';
    const hatsuharuCalm = ryujoUi.buildShipDetailArt(
      hatsuharuLayout, mkHatsuharu(100), '初春型駆逐艦');
    const hatsuharuHit = ryujoUi.buildShipDetailArt(
      hatsuharuLayout, mkHatsuharu(85), '初春型駆逐艦');
    const hatsuharuBurning = ryujoUi.buildShipDetailArt(
      hatsuharuLayout, mkHatsuharu(100, 1), '初春型駆逐艦');
    const hatsuharuHeavy = ryujoUi.buildShipDetailArt(
      hatsuharuLayout, mkHatsuharu(40), '初春型駆逐艦');
    const hatsuharuRefitMod = ryujoUi.buildShipDetailArt(
      hatsuharuLayout, mkHatsuharu(100, 0, ['aa_1944']), '初春型駆逐艦');
    const hatsuharuAswOnly = ryujoUi.buildShipDetailArt(
      hatsuharuLayout, mkHatsuharu(100, 0, ['asw_upgrade']), '初春型駆逐艦');
    // 中間増備（aa_defense）のみでも1944年絵へ切り替えない
    // （条件は aa_1944 のみ。2027-01-02監査で回帰追加）
    const hatsuharuAaDefenseOnly = ryujoUi.buildShipDetailArt(
      hatsuharuLayout, mkHatsuharu(100, 0, ['aa_defense']), '初春型駆逐艦');
    const hatsuharuRefitBurning = ryujoUi.buildShipDetailArt(
      hatsuharuLayout, mkHatsuharu(100, 1, ['aa_1944']), '初春型駆逐艦');
    const hatsuharuRefitHeavy = ryujoUi.buildShipDetailArt(
      hatsuharuLayout, mkHatsuharu(40, 0, ['aa_1944']), '初春型駆逐艦');
    const hatsuharuCatalog = ryujoUi.buildShipCatalogArt(
      hatsuharuLayout, 'hatsuharu_dd', '初春型駆逐艦');
    const hatsuharuIdent = ryujoUi.buildCatalogEntryArt(
      'ship', 'hatsuharu_dd', '初春型駆逐艦',
      { allowArt: true, fallbackHtml: hatsuharuCatalog });
    const hatsuharuIdentHidden = ryujoUi.buildCatalogEntryArt(
      'ship', 'hatsuharu_dd', '初春型駆逐艦',
      { allowArt: false, fallbackHtml: hatsuharuCatalog });
    check('兵器イラスト: 初春型駆逐艦は図鑑で通常絵のみ・隣接駆逐艦へ漏れない',
      all.filter((e) => e.key === 'hatsuharu_dd').length === 1
      && enc.filterEntries({ query: '初春' })
        .some((e) => e.key === 'hatsuharu_dd')
      && hatsuharuHtml.includes('src="assets/weapon-art/ship/hatsuharu_dd.svg?v=')
      && !hatsuharuHtml.includes('hatsuharu_dd_fire.svg')
      && !hatsuharuHtml.includes('hatsuharu_dd_refit')
      && hatsuharuHtml.includes('初春型駆逐艦')
      && hatsuharuHtml.includes('12.7cm連装×2・単装×1(5門)')
      && hatsuharuHtml.includes('61cm三連装魚雷×2基(6門)')
      && hatsuharuHtml.includes('width="1280" height="480"')
      && hatsuharuHtml.includes('alt="初春型駆逐艦のイラスト"')
      && hatsuharuHtml.includes('onerror=')
      && hatsuharuHtml.includes('enc-art-fallback')
      && (hatsuharuHtml.match(/<img/g) || []).length === 1
      && !shiratsuyuHtml.includes('<img')
      && manifest.path('ship', 'hatsuharu_dd', false)
        === `assets/weapon-art/ship/hatsuharu_dd.svg?v=${manifest.ship.hatsuharu_dd[2]}`
      && manifest.path('ship', 'hatsuharu_dd', true)
        === `assets/weapon-art/ship/hatsuharu_dd_fire.svg?v=${manifest.shipFire.hatsuharu_dd[2]}`
      && manifest.path('ship', 'shiratsuyu_dd', false) === null
      && manifest.path('ship', 'shiratsuyu_dd', true) === null
      && manifest.path('ship', 'hatsuharu_dd', 'refit')
        === `assets/weapon-art/ship/hatsuharu_dd_refit.svg?v=${manifest.shipRefit.hatsuharu_dd[2]}`
      && manifest.path('ship', 'hatsuharu_dd', 'refit_fire')
        === `assets/weapon-art/ship/hatsuharu_dd_refit_fire.svg?v=${manifest.shipRefitFire.hatsuharu_dd[2]}`
      && hatsuharuEntry.spec.artRefitMod === 'aa_1944'
      && manifest.ship.hatsuharu_dd[2] === 'c3557bc6'
      && manifest.shipFire.hatsuharu_dd[2] === 'ef7e00bf'
      && manifest.shipRefit.hatsuharu_dd[2] === 'b829b515'
      && manifest.shipRefitFire.hatsuharu_dd[2] === 'b091b9a0'
      && JSON.stringify(manifest.size('ship', 'hatsuharu_dd', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'hatsuharu_dd', true)) === '[1280,480]'
      && manifest.ship.hatsuharu_dd[2] !== manifest.shipFire.hatsuharu_dd[2]
      && hatsuharuCalm.includes('src="assets/weapon-art/ship/hatsuharu_dd.svg?v=')
      && hatsuharuHit.includes('src="assets/weapon-art/ship/hatsuharu_dd.svg?v=')
      && hatsuharuRefitMod.includes('src="assets/weapon-art/ship/hatsuharu_dd_refit.svg?v=')
      && hatsuharuAswOnly.includes('src="assets/weapon-art/ship/hatsuharu_dd.svg?v=')
      && !hatsuharuAswOnly.includes('hatsuharu_dd_refit')
      && hatsuharuAaDefenseOnly.includes('src="assets/weapon-art/ship/hatsuharu_dd.svg?v=')
      && !hatsuharuAaDefenseOnly.includes('hatsuharu_dd_refit')
      && hatsuharuRefitMod.includes('alt="初春型駆逐艦のイラスト（改装後）"')
      && hatsuharuRefitBurning.includes('alt="初春型駆逐艦のイラスト（改装後・火災・大破）"')
      && JSON.stringify(manifest.size('ship', 'hatsuharu_dd', 'refit')) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'hatsuharu_dd', 'refit_fire')) === '[1280,480]'
      && hatsuharuRefitBurning.includes('src="assets/weapon-art/ship/hatsuharu_dd_refit_fire.svg?v=')
      && hatsuharuRefitHeavy.includes('src="assets/weapon-art/ship/hatsuharu_dd_refit_fire.svg?v=')
      && hatsuharuRefitBurning.includes("this.src='assets/weapon-art/ship/hatsuharu_dd_refit.svg?v=")
      && hatsuharuBurning.includes('src="assets/weapon-art/ship/hatsuharu_dd_fire.svg?v=')
      && hatsuharuHeavy.includes('src="assets/weapon-art/ship/hatsuharu_dd_fire.svg?v=')
      && hatsuharuBurning.includes('alt="初春型駆逐艦のイラスト（火災・大破）"')
      && hatsuharuBurning.includes('dataset.artFallback')
      && hatsuharuBurning.includes("this.src='assets/weapon-art/ship/hatsuharu_dd.svg?v=")
      && hatsuharuBurning.includes('ship-detail-art-fallback')
      && hatsuharuIdent.includes('src="assets/weapon-art/ship/hatsuharu_dd.svg?v=')
      && !hatsuharuIdent.includes('hatsuharu_dd_fire.svg')
      && !hatsuharuIdentHidden.includes('<img')
      && hatsuharuIdentHidden.includes('<svg')
      && !hatsuharuCatalog.includes('<img') && hatsuharuCatalog.includes('<svg'));

    // 給糧艦間宮登録（2026-12-24）: 図鑑は改装前通常絵のみ、艦艇詳細は
    // aa_1944施工済みで改装後絵へ切替（aa_defenseのみでは改装前）、
    // 火災・大破で各火災絵、伊良湖・迅鯨型等へ漏れない
    const mamiyaEntry = all.find((e) => e.kind === 'ship' && e.key === 'mamiya_af');
    const mamiyaHtml = enc.detailHtml(mamiyaEntry);
    const irakoHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'irako_af'));
    const jingeiHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'jingei_as'));
    const mkMamiya = (hp, fire = 0, mods = []) => ({ classKey: 'mamiya_af', mods,
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const mamiyaLayout = mamiyaEntry.spec.layout || 'aux';
    const mamiyaCalm = ryujoUi.buildShipDetailArt(mamiyaLayout, mkMamiya(100), '給糧艦 間宮');
    const mamiyaDefense = ryujoUi.buildShipDetailArt(
      mamiyaLayout, mkMamiya(100, 0, ['aa_defense']), '給糧艦 間宮');
    const mamiyaBurning = ryujoUi.buildShipDetailArt(mamiyaLayout, mkMamiya(100, 1), '給糧艦 間宮');
    const mamiyaRefit = ryujoUi.buildShipDetailArt(
      mamiyaLayout, mkMamiya(100, 0, ['aa_defense', 'aa_1944']), '給糧艦 間宮');
    const mamiyaRefitBurning = ryujoUi.buildShipDetailArt(
      mamiyaLayout, mkMamiya(100, 1, ['aa_1944']), '給糧艦 間宮');
    const mamiyaRefitHeavy = ryujoUi.buildShipDetailArt(
      mamiyaLayout, mkMamiya(40, 0, ['aa_1944']), '給糧艦 間宮');
    const mamiyaCatalog = ryujoUi.buildShipCatalogArt(mamiyaLayout, 'mamiya_af', '給糧艦 間宮');
    check('兵器イラスト: 給糧艦間宮は図鑑で改装前通常絵のみ・aa_1944で改装後絵へ切替',
      all.filter((e) => e.key === 'mamiya_af').length === 1
      && mamiyaHtml.includes('src="assets/weapon-art/ship/mamiya_af.svg?v=')
      && !mamiyaHtml.includes('mamiya_af_fire.svg')
      && !mamiyaHtml.includes('mamiya_af_refit')
      && mamiyaHtml.includes('給糧艦 間宮')
      && mamiyaHtml.includes('14cm単装砲×2門')
      && mamiyaHtml.includes('8cm単装高角砲×2門')
      && globalThis.SolomonShips.SHIP_CLASSES.mamiya_af.aa === 3
      && globalThis.SolomonShips.SHIP_CLASSES.mamiya_af.artRefitMod === 'aa_1944'
      && !globalThis.SolomonShips.SHIP_CLASSES.jingei_as.artRefitMod
      && !globalThis.SolomonShips.SHIP_CLASSES.taigei_as.artRefitMod
      && !globalThis.SolomonShips.SHIP_CLASSES.kashino_af.artRefitMod
      && mamiyaHtml.includes('width="1280" height="480"')
      && mamiyaHtml.includes('alt="給糧艦 間宮のイラスト"')
      && (mamiyaHtml.match(/<img/g) || []).length === 1
      && !irakoHtml.includes('<img') && !jingeiHtml.includes('<img')
      && manifest.path('ship', 'mamiya_af', 'normal')
        === `assets/weapon-art/ship/mamiya_af.svg?v=${manifest.ship.mamiya_af[2]}`
      && manifest.path('ship', 'mamiya_af', 'fire')
        === `assets/weapon-art/ship/mamiya_af_fire.svg?v=${manifest.shipFire.mamiya_af[2]}`
      && manifest.path('ship', 'mamiya_af', 'refit')
        === `assets/weapon-art/ship/mamiya_af_refit.svg?v=${manifest.shipRefit.mamiya_af[2]}`
      && manifest.path('ship', 'mamiya_af', 'refit_fire')
        === `assets/weapon-art/ship/mamiya_af_refit_fire.svg?v=${manifest.shipRefitFire.mamiya_af[2]}`
      && manifest.path('ship', 'irako_af', 'refit') === null
      && manifest.path('ship', 'jingei_as', 'refit') === null
      && JSON.stringify(manifest.size('ship', 'mamiya_af', 'refit')) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'mamiya_af', 'refit_fire')) === '[1280,480]'
      && new Set([manifest.ship.mamiya_af[2], manifest.shipFire.mamiya_af[2],
        manifest.shipRefit.mamiya_af[2], manifest.shipRefitFire.mamiya_af[2]]).size === 4
      && mamiyaCalm.includes('src="assets/weapon-art/ship/mamiya_af.svg?v=')
      && mamiyaDefense.includes('src="assets/weapon-art/ship/mamiya_af.svg?v=')
      && !mamiyaDefense.includes('mamiya_af_refit')
      && mamiyaBurning.includes('src="assets/weapon-art/ship/mamiya_af_fire.svg?v=')
      && mamiyaBurning.includes('alt="給糧艦 間宮のイラスト（火災・大破）"')
      && mamiyaRefit.includes('src="assets/weapon-art/ship/mamiya_af_refit.svg?v=')
      && mamiyaRefit.includes('alt="給糧艦 間宮のイラスト（改装後）"')
      && mamiyaRefitBurning.includes('src="assets/weapon-art/ship/mamiya_af_refit_fire.svg?v=')
      && mamiyaRefitBurning.includes('alt="給糧艦 間宮のイラスト（改装後・火災・大破）"')
      && mamiyaRefitBurning.includes('dataset.artFallback')
      && mamiyaRefitBurning.includes("this.src='assets/weapon-art/ship/mamiya_af_fire.svg?v=")
      && mamiyaRefitBurning.includes("this.src='assets/weapon-art/ship/mamiya_af_refit.svg?v=")
      && mamiyaRefitBurning.includes("this.src='assets/weapon-art/ship/mamiya_af.svg?v=")
      && mamiyaRefitHeavy.includes('src="assets/weapon-art/ship/mamiya_af_refit_fire.svg?v=')
      && !mamiyaCatalog.includes('<img') && mamiyaCatalog.includes('<svg'));
    // 間宮監査回帰（2026-12-24）: 潜航中は火災・改装後でも潜行絵が最優先
    // （将来の潜水艦改装後絵でも壊れないよう、伊121へ切替条件と
    // 全 variant の登録を一時的に偽装して候補順を実測する）。
    // あわせて artRefitMod を持つ全艦級で、切替条件が実在する改装で
    // その艦級の改装候補に含まれることを固定する（生成ツールも検証する）。
    {
      const i121Spec = globalThis.SolomonShips.SHIP_CLASSES.i121_ss;
      const origPath = manifest.path;
      let subRefitFire = ''; let subRefitCalm = '';
      try {
        i121Spec.artRefitMod = 'aa_1944';
        manifest.path = (kind, key, variant) => (kind === 'ship' && key === 'i121_ss'
          ? `assets/weapon-art/ship/i121_ss${variant === 'normal' ? '' : `_${variant}`}.svg?v=stub`
          : origPath(kind, key, variant));
        const mkI121 = (fire) => ({ classKey: 'i121_ss', mods: ['aa_1944'],
          parts: Array.from({ length: 10 }, () => ({ hp: 100, fire, flood: 0 })) });
        subRefitFire = ryujoUi.buildShipDetailArt(
          'ss', mkI121(1), '伊121型', null, { subDepth: 'deep' });
        subRefitCalm = ryujoUi.buildShipDetailArt(
          'ss', mkI121(0), '伊121型', null, { subDepth: 'periscope' });
      } finally {
        delete i121Spec.artRefitMod;
        manifest.path = origPath;
      }
      const chainOf = (html) => [...html.matchAll(/this\.src='([^']+)'/g)].map((m) => m[1]);
      check('間宮監査: 潜航中は火災・改装後でも潜行絵が最優先・切替条件は実在改装',
        subRefitFire.includes('src="assets/weapon-art/ship/i121_ss_submerged.svg?v=stub"')
        && JSON.stringify(chainOf(subRefitFire)) === JSON.stringify([
          'assets/weapon-art/ship/i121_ss_refit_fire.svg?v=stub',
          'assets/weapon-art/ship/i121_ss_fire.svg?v=stub',
          'assets/weapon-art/ship/i121_ss_refit.svg?v=stub',
          'assets/weapon-art/ship/i121_ss.svg?v=stub'])
        && subRefitCalm.includes('src="assets/weapon-art/ship/i121_ss_submerged.svg?v=stub"')
        && JSON.stringify(chainOf(subRefitCalm)) === JSON.stringify([
          'assets/weapon-art/ship/i121_ss_refit.svg?v=stub',
          'assets/weapon-art/ship/i121_ss.svg?v=stub'])
        && Object.values(globalThis.SolomonShips.SHIP_CLASSES)
          .filter((sc) => sc.artRefitMod)
          .every((sc) => [].concat(sc.artRefitMod).every((mk) =>
            globalThis.SolomonShips.REFIT_PRESETS[mk]
            && (sc.refitOptions || []).includes(mk))));
    }

    // 神州丸差し替え（2026-12-25）: 図鑑は改装前通常絵のみ、
    // 艦艇詳細は aa_defense 施工済みで改装後絵へ切替。派生する
    // 一等・二等輸送艦へ artRefitMod が漏れないこと。
    const shinshuEntry = all.find((e) => e.kind === 'ship' && e.key === 'lsv_shinshumaru');
    const shinshuDetailHtml = enc.detailHtml(shinshuEntry);
    const mkShinshu = (hp, fire = 0, mods = []) => ({ classKey: 'lsv_shinshumaru', mods,
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const shinshuLayout = shinshuEntry.spec.layout || 'lsv';
    const shinshuCalm = ryujoUi.buildShipDetailArt(shinshuLayout, mkShinshu(100), '陸軍特殊船 神州丸');
    const shinshuBurning = ryujoUi.buildShipDetailArt(
      shinshuLayout, mkShinshu(100, 1), '陸軍特殊船 神州丸');
    const shinshuRefit = ryujoUi.buildShipDetailArt(
      shinshuLayout, mkShinshu(100, 0, ['aa_defense']), '陸軍特殊船 神州丸');
    const shinshuRefitBurning = ryujoUi.buildShipDetailArt(
      shinshuLayout, mkShinshu(100, 1, ['aa_defense', 'aa_1944']), '陸軍特殊船 神州丸');
    const shinshuRefitHeavy = ryujoUi.buildShipDetailArt(
      shinshuLayout, mkShinshu(40, 0, ['aa_defense']), '陸軍特殊船 神州丸');
    const shinshuCatalog = ryujoUi.buildShipCatalogArt(
      shinshuLayout, 'lsv_shinshumaru', '陸軍特殊船 神州丸');
    // 神州丸監査（2026-12-25）: aa_1944 は aa_defense 未施工でも単独施工
    // できるため、その場合も改装後絵へ切り替わること。
    const shinshu1944Only = ryujoUi.buildShipDetailArt(
      shinshuLayout, mkShinshu(100, 0, ['aa_1944']), '陸軍特殊船 神州丸');
    check('兵器イラスト: 神州丸は図鑑で改装前通常絵のみ・aa_defenseで改装後絵へ切替',
      all.filter((e) => e.key === 'lsv_shinshumaru').length === 1
      && shinshuDetailHtml.includes('src="assets/weapon-art/ship/lsv_shinshumaru.svg?v=')
      && !shinshuDetailHtml.includes('lsv_shinshumaru_fire.svg')
      && !shinshuDetailHtml.includes('lsv_shinshumaru_refit')
      && shinshuDetailHtml.includes('陸軍特殊船 神州丸')
      && shinshuDetailHtml.includes('九八式20mm高射機関砲は未装備')
      && globalThis.SolomonShips.SHIP_CLASSES.lsv_shinshumaru.aa === 7
      && JSON.stringify(globalThis.SolomonShips.SHIP_CLASSES.lsv_shinshumaru.artRefitMod) === '["aa_defense","aa_1944"]'
      && !globalThis.SolomonShips.SHIP_CLASSES.transport_no1.artRefitMod
      && !globalThis.SolomonShips.SHIP_CLASSES.transport_no2.artRefitMod
      && shinshuDetailHtml.includes('width="1280" height="480"')
      && (shinshuDetailHtml.match(/<img/g) || []).length === 1
      && manifest.path('ship', 'lsv_shinshumaru', 'refit')
        === `assets/weapon-art/ship/lsv_shinshumaru_refit.svg?v=${manifest.shipRefit.lsv_shinshumaru[2]}`
      && manifest.path('ship', 'lsv_shinshumaru', 'refit_fire')
        === `assets/weapon-art/ship/lsv_shinshumaru_refit_fire.svg?v=${manifest.shipRefitFire.lsv_shinshumaru[2]}`
      && manifest.path('ship', 'transport_no1', 'refit') === null
      && manifest.path('ship', 'transport_no2', 'refit') === null
      && JSON.stringify(manifest.size('ship', 'lsv_shinshumaru', 'refit')) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'lsv_shinshumaru', 'refit_fire')) === '[1280,480]'
      && new Set([manifest.ship.lsv_shinshumaru[2], manifest.shipFire.lsv_shinshumaru[2],
        manifest.shipRefit.lsv_shinshumaru[2],
        manifest.shipRefitFire.lsv_shinshumaru[2]]).size === 4
      && shinshuCalm.includes('src="assets/weapon-art/ship/lsv_shinshumaru.svg?v=')
      && !shinshuCalm.includes('lsv_shinshumaru_refit')
      && shinshuBurning.includes('src="assets/weapon-art/ship/lsv_shinshumaru_fire.svg?v=')
      && shinshuRefit.includes('src="assets/weapon-art/ship/lsv_shinshumaru_refit.svg?v=')
      && shinshuRefit.includes('alt="陸軍特殊船 神州丸のイラスト（改装後）"')
      && shinshuRefitBurning.includes('src="assets/weapon-art/ship/lsv_shinshumaru_refit_fire.svg?v=')
      && shinshuRefitBurning.includes('alt="陸軍特殊船 神州丸のイラスト（改装後・火災・大破）"')
      && shinshuRefitBurning.includes("this.src='assets/weapon-art/ship/lsv_shinshumaru_fire.svg?v=")
      && shinshuRefitBurning.includes("this.src='assets/weapon-art/ship/lsv_shinshumaru_refit.svg?v=")
      && shinshuRefitBurning.includes("this.src='assets/weapon-art/ship/lsv_shinshumaru.svg?v=")
      && shinshuRefitHeavy.includes('src="assets/weapon-art/ship/lsv_shinshumaru_refit_fire.svg?v=')
      && shinshu1944Only.includes('src="assets/weapon-art/ship/lsv_shinshumaru_refit.svg?v=')
      && !shinshuCatalog.includes('<img') && shinshuCatalog.includes('<svg'));

    // レキシントン級（1935年／1942年改装後）登録（2026-12-28）:
    // 図鑑は1935年通常絵のみ、艦艇詳細は火災・大破で火災絵。
    // 1942年改装後は artRefitMod（専用1942年改装／aa_1943／aa_1944）の
    // いずれか施工済みで改装後通常絵／改装後火災絵へ切り替える。
    const lexEntry = all.find((e) => e.kind === 'ship' && e.key === 'lexington_cv');
    const lexHtml = enc.detailHtml(lexEntry);
    const yorktownHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'yorktown_cv'));
    const mkLex = (hp, fire = 0, mods = []) => ({ classKey: 'lexington_cv', mods,
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const lexLayout = lexEntry.spec.layout || 'cv';
    const lexCalm = ryujoUi.buildShipDetailArt(lexLayout, mkLex(100), 'レキシントン級空母');
    const lexBurning = ryujoUi.buildShipDetailArt(lexLayout, mkLex(100, 1), 'レキシントン級空母');
    const lexHeavy = ryujoUi.buildShipDetailArt(lexLayout, mkLex(40), 'レキシントン級空母');
    const lexRefit1942 = ryujoUi.buildShipDetailArt(
      lexLayout, mkLex(100, 0, ['lexington_aa_refit_1942']), 'レキシントン級空母');
    const lexRefit1944Burning = ryujoUi.buildShipDetailArt(
      lexLayout, mkLex(100, 1, ['aa_1944']), 'レキシントン級空母');
    const lexRefit1943Heavy = ryujoUi.buildShipDetailArt(
      lexLayout, mkLex(40, 0, ['aa_1943']), 'レキシントン級空母');
    check('兵器イラスト: レキシントン級1935年は図鑑で通常絵のみ・1942年改装後は改装済み艦だけ切替',
      all.filter((e) => e.key === 'lexington_cv').length === 1
      && lexHtml.includes('src="assets/weapon-art/ship/lexington_cv.svg?v=')
      && !lexHtml.includes('lexington_cv_fire.svg')
      && !lexHtml.includes('lexington_cv_refit')
      && lexHtml.includes('レキシントン級空母')
      && lexHtml.includes('20.3cm連装砲×4基(8門、1942年撤去)')
      && lexHtml.includes('12.7cm単装高角砲×12基(12門)')
      && lexHtml.includes('width="1280" height="480"')
      && lexHtml.includes('alt="レキシントン級空母のイラスト"')
      && (lexHtml.match(/<img/g) || []).length === 1
      && !yorktownHtml.includes('<img')
      && JSON.stringify(globalThis.SolomonShips.SHIP_CLASSES.lexington_cv.artRefitMod)
        === '["lexington_aa_refit_1942","aa_1943","aa_1944"]'
      && !globalThis.SolomonShips.SHIP_CLASSES.yorktown_cv.artRefitMod
      && manifest.path('ship', 'lexington_cv', 'normal')
        === `assets/weapon-art/ship/lexington_cv.svg?v=${manifest.ship.lexington_cv[2]}`
      && manifest.path('ship', 'lexington_cv', 'fire')
        === `assets/weapon-art/ship/lexington_cv_fire.svg?v=${manifest.shipFire.lexington_cv[2]}`
      && manifest.path('ship', 'lexington_cv', 'refit')
        === `assets/weapon-art/ship/lexington_cv_refit.svg?v=${manifest.shipRefit.lexington_cv[2]}`
      && manifest.path('ship', 'lexington_cv', 'refit_fire')
        === `assets/weapon-art/ship/lexington_cv_refit_fire.svg?v=${manifest.shipRefitFire.lexington_cv[2]}`
      && manifest.path('ship', 'yorktown_cv', 'refit') === null
      && manifest.path('ship', 'yorktown_cv', 'refit_fire') === null
      && JSON.stringify(manifest.size('ship', 'lexington_cv', 'normal')) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'lexington_cv', 'fire')) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'lexington_cv', 'refit')) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'lexington_cv', 'refit_fire')) === '[1280,480]'
      && new Set([manifest.ship.lexington_cv[2], manifest.shipFire.lexington_cv[2],
        manifest.shipRefit.lexington_cv[2], manifest.shipRefitFire.lexington_cv[2]]).size === 4
      && lexCalm.includes('src="assets/weapon-art/ship/lexington_cv.svg?v=')
      && !lexCalm.includes('lexington_cv_fire.svg')
      && lexBurning.includes('src="assets/weapon-art/ship/lexington_cv_fire.svg?v=')
      && lexBurning.includes('alt="レキシントン級空母のイラスト（火災・大破）"')
      && lexHeavy.includes('src="assets/weapon-art/ship/lexington_cv_fire.svg?v=')
      && lexRefit1942.includes('src="assets/weapon-art/ship/lexington_cv_refit.svg?v=')
      && lexRefit1942.includes('alt="レキシントン級空母のイラスト（改装後）"')
      && lexRefit1944Burning.includes('src="assets/weapon-art/ship/lexington_cv_refit_fire.svg?v=')
      && lexRefit1944Burning.includes('alt="レキシントン級空母のイラスト（改装後・火災・大破）"')
      && lexRefit1944Burning.includes('dataset.artFallback')
      && lexRefit1944Burning.includes("this.src='assets/weapon-art/ship/lexington_cv_fire.svg?v=")
      && lexRefit1944Burning.includes("this.src='assets/weapon-art/ship/lexington_cv_refit.svg?v=")
      && lexRefit1944Burning.includes("this.src='assets/weapon-art/ship/lexington_cv.svg?v=")
      && lexRefit1943Heavy.includes('src="assets/weapon-art/ship/lexington_cv_refit_fire.svg?v='));

    // レキシントン級解説（2026-12-28）: 冒頭と史実エピソードは諸元・工期・
    // 改装前提の説明文にせず、1935年姿と姉妹艦の場面から読ませる。
    check('兵器図鑑: レキシントン級解説は仕様説明でなく姉妹艦の読み物',
      lexEntry.desc.includes('巨大なアイランドを挟んで並ぶ20.3cm砲塔')
      && lexEntry.episode.includes('1929年の演習ではサラトガが戦艦部隊を離れて南から回り込み')
      && lexEntry.episode.includes('レキシントンらが守るパナマ運河を急襲した')
      && lexEntry.episode.includes('サラトガは雷撃修理で20.3cm砲塔を両用砲へ換えた')
      && lexEntry.episode.includes('火災を抑えた後に燃料蒸気が爆発して失われた')
      && !lexEntry.desc.includes('工期60日')
      && !lexEntry.desc.includes('施工が前提')
      && !lexEntry.episode.includes('実験場として')
      && lexHtml.includes('空母は戦艦の傘ではなく要所を叩く矛にもなる'));

    // 兵器解説書き直し5件（2026-12-28）: 大和型新造時・鳳翔1944年型・
    // 妙高型改装前・古鷹型改装前・長門型改装前は、門数・工期・ゲーム内
    // 数値の説明文にせず、見どころと場面から読ませる。
    {
      const byKey = (k) => all.find((e) => e.kind === 'ship' && e.key === k);
      const yamatoE = byKey('yamato_bb');
      const hoshoE = byKey('hosho_1944_cv');
      const myokoE = byKey('myoko_1935_ca');
      const furutakaE = byKey('furutaka_early_ca');
      const nagatoE = byKey('nagato_1935_bb');
      check('兵器図鑑: 解説書き直し5件は仕様説明でなく読み物',
        yamatoE.desc.includes('存在そのものを秘匿して造られた、史上最大の戦艦')
        && yamatoE.episode.includes('決戦の出番を待ち続けた巨艦の姿は、戦艦の時代の終わりそのものだった')
        && !yamatoE.desc.includes('砲撃力124') && !yamatoE.desc.includes('24挺')
        && hoshoE.desc.includes('世界初の新造空母が、1944年に飛行甲板を伸ばして')
        && hoshoE.desc.includes('史実では練習空母だったが、本作では実戦にも投入できる')
        && hoshoE.episode.includes('空母の黎明期から見届けた長寿の艦')
        && !hoshoE.desc.includes('搭載上限21機')
        && myokoE.desc.includes('条約型重巡の先駆け')
        && myokoE.episode.includes('羽黒は1945年にマラッカ海峡で沈み')
        && !myokoE.desc.includes('20cm連装砲5基10門')
        && furutakaE.desc.includes('日本初の重巡洋艦')
        && furutakaE.episode.includes('重巡の始まりを担った2隻は、そろってソロモンに消えた')
        && !furutakaE.desc.includes('射出機は1931')
        && nagatoE.desc.includes('日本海軍の象徴')
        && nagatoE.episode.includes('長門は終戦まで残った唯一の日本戦艦となった')
        && !nagatoE.desc.includes('14cm単装副砲20門'));
    }

    // 兵器解説再精査（2026-12-28）: 全1,230件の冒頭解説にゲーム仕様語
    // （生涯○隻まで・建造不可・改装でのみ到達・解禁・工期等）を残さず
    // （鳳翔1944年型の「本作では」は史実との食い違い明記として例外）、
    // 冒頭解説の重複をなくし、史実誤りの代表例を固定する。
    {
      const specWords = ['生涯', '建造不可', '改装でのみ', '解禁', '工期',
        '入手窓', '仮想改装を許可', '図鑑絵', '図鑑の搭載機数'];
      const descSet = new Set(all.map((e) => e.desc));
      const byKeyAll = (k) => all.find((e) => e.key === k);
      check('兵器図鑑: 再精査で冒頭解説の仕様語と重複がなく史実誤りが直っている',
        all.every((e) => !specWords.some((w) => e.desc.includes(w)))
        && descSet.size === all.length
        && byKeyAll('yamato_1944_bb').desc.includes('武蔵は高角砲増設が間に合わず')
        && !byKeyAll('yamato_1944_bb').desc.includes('115挺')
        && byKeyAll('fubuki_dd').episode.includes('エスペランス岬沖の夜戦で沈んだ')
        && byKeyAll('ki102_b').episode.includes('排気タービンを備えて高高度での迎撃を狙った')
        && byKeyAll('b17_d').episode.includes('C型になかった尾部銃座を備えて')
        && byKeyAll('m6_37_spg').desc.includes('ダッジ小型トラック')
        && byKeyAll('au_sentinel').episode.includes('鋳造車体に2ポンド砲を載せた')
        && byKeyAll('etorofu_de').name === '択捉型海防艦'
        && byKeyAll('etorofu_de').desc.includes('量産型海防艦の先駆け'));
    }

    // 短い解説の読み物調書き直し第1段階（2027-01-01）: 15字未満382件の
    // うち1935年まで66件と1936〜39年上位34件の計100件を書き直し、
    // 短い解説は282件まで減った。1935年までの掲載は全件が読み物調で、
    // 型式コードの括弧表記を入れていない。
    {
      const byKeyStage1 = (k) => all.find((e) => e.key === k);
      check('兵器図鑑: 短い解説書き直し第1段階100件（残りは第4段階で0件）',
        all.filter((e) => e.desc.length < 15).length === 0
        && all.filter((e) => (e.year || 9999) <= 1935)
          .every((e) => e.desc.length >= 15)
        && byKeyStage1('northampton_ca').desc.includes('条約型重巡')
        && byKeyStage1('i121_ss').name === '伊121型機雷敷設潜水艦'
        && byKeyStage1('vestal_ar').name === 'ヴェスタル級工作艦'
        && byKeyStage1('soryu_cv').desc.includes('正規空母らしい一隻')
        && byKeyStage1('kate_12').desc.includes('空母攻撃隊の要')
        && byKeyStage1('uk_bren_lmg').desc.includes('分隊の火力')
        && !all.some((e) => /\([A-Z][A-Za-z0-9-]*\)/.test(e.desc)));
    }

    // 短い解説の読み物調書き直し第2段階（2027-01-01）: 1940〜42年の
    // 106件を書き直し、短い解説は282件から176件へ減った。1942年までの
    // 掲載は1936〜39年の残り20件を除き読み物調。旧解説が艦名の一部に
    // 当たる4件（チャージャー級等）で艦名を壊していないことも固定する。
    {
      const byKeyStage2 = (k) => all.find((e) => e.key === k);
      check('兵器図鑑: 短い解説書き直し第2段階106件で残り0件',
        all.filter((e) => e.desc.length < 15).length === 0
        && all.filter((e) => e.year >= 1940 && e.year <= 1942)
          .every((e) => e.desc.length >= 15)
        && byKeyStage2('charger_cve').name === 'チャージャー級護衛空母'
        && byKeyStage2('dixie_ad').name === 'ディキシー級駆逐艦母艦'
        && byKeyStage2('fulton_as').name === 'フルトン級潜水艦母艦'
        && byKeyStage2('subchaser_pc').name === 'PC級駆潜艇'
        && byKeyStage2('zuiho_cvl').desc.includes('飛行甲板を載せ')
        && byKeyStage2('zero_22').desc.includes('航続力を取り戻した')
        && byKeyStage2('f4f_3a').desc.includes('高空での力の差')
        && byKeyStage2('lcvp').desc.includes('前扉を倒せば')
        && byKeyStage2('in_valentine').desc.includes('歩兵に付いて行く'));
    }

    // 短い解説の読み物調書き直し第3段階（2027-01-01）: 1936〜39年20件と
    // 1943年60件、1944年以降20件の計100件を書き直し、短い解説は176件から
    // 76件へ減った。1936〜43年の掲載は全件読み物調。旧解説が艦名の一部に
    // 当たる艦（LCI歩兵揚陸艇等）で艦名を壊していないことも固定する。
    {
      const byKeyStage3 = (k) => all.find((e) => e.key === k);
      check('兵器図鑑: 短い解説書き直し第3段階100件で残り0件',
        all.filter((e) => e.desc.length < 15).length === 0
        && all.filter((e) => e.year >= 1936 && e.year <= 1943)
          .every((e) => e.desc.length >= 15)
        && all.filter((e) => e.desc.length < 15)
          .every((e) => e.year >= 1944)
        && byKeyStage3('lci_tp').name === 'LCI歩兵揚陸艇'
        && byKeyStage3('lsd_tp').name === 'アシュランド級ドック型揚陸艦'
        && byKeyStage3('apa_tp').name === 'ベイフィールド級攻撃輸送艦'
        && byKeyStage3('aka_tp').name === 'アンドロメダ級攻撃貨物艦'
        && byKeyStage3('admirable_minesweeper').name === 'アドミラブル級掃海艇'
        && byKeyStage3('lct_tp').name === 'LCT戦車揚陸艇'
        && byKeyStage3('matsu_dd').desc.includes('割り切って造られた')
        && byKeyStage3('zero_52').desc.includes('主翼を切り詰めて')
        && byKeyStage3('kaiten_ss').desc.includes('帰還を前提としない')
        && byKeyStage3('su_37mm_aa').desc.includes('ソ連の標準軽高射砲')
        && !all.some((e) => /\([A-Z][A-Za-z0-9-]*\)/.test(e.desc)));
    }

    // 短い解説の読み物調書き直し第4段階・最終（2027-01-01）: 残り76件
    // （1944年以降）を書き直し、短い解説は0件になった。旧解説が艦名の
    // 一部に当たる艦（LSM中型揚陸艦等）で艦名を壊していないこと、特攻
    // 兵器の桜花を美化せず事実のみ書いていることも固定する。
    {
      const byKeyStage4 = (k) => all.find((e) => e.key === k);
      check('兵器図鑑: 短い解説書き直し第4段階76件で残り0件・全件読み物調',
        all.filter((e) => e.desc.length < 15).length === 0
        && all.every((e) => e.desc.length >= 15)
        && byKeyStage4('lsm_tp').name === 'LSM中型揚陸艦'
        && byKeyStage4('victory_tp').name === 'ビクトリー船'
        && byKeyStage4('mount_mckinley_agc').name === 'マウント・マッキンリー級指揮艦'
        && byKeyStage4('casa_grande_lsd').name === 'カサ・グランデ級ドック型揚陸艦'
        && byKeyStage4('in_sherman').name === 'シャーマン中戦車（英印軍）'
        && byKeyStage4('ohka').desc.includes('帰還を前提としない')
        && byKeyStage4('zero_52c').desc.includes('最後の粘り')
        && byKeyStage4('ki100_5').desc.includes('整備の悩みが消えた')
        && byKeyStage4('ad1').desc.includes('万能攻撃機')
        && byKeyStage4('type3_chinu').desc.includes('温存された')
        && !all.some((e) => /\([A-Z][A-Za-z0-9-]*\)/.test(e.desc)));
    }

    // 高雄型重巡（改装前）登録（2026-12-23）: 図鑑は通常絵のみ、
    // 艦艇詳細は火災あり・大破で火災絵、改装後 takao_ca へ漏れない
    const takaoEarlyEntry = all.find((e) => e.kind === 'ship' && e.key === 'takao_early_ca');
    const takaoEarlyHtml = enc.detailHtml(takaoEarlyEntry);
    const takaoModernHtml = enc.detailHtml(
      all.find((e) => e.kind === 'ship' && e.key === 'takao_ca'));
    const mkTakaoEarly = (hp, fire = 0) => ({ classKey: 'takao_early_ca',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const takaoEarlyLayout = takaoEarlyEntry.spec.layout || 'ca';
    const takaoEarlyCalm = ryujoUi.buildShipDetailArt(
      takaoEarlyLayout, mkTakaoEarly(100), '高雄型重巡（改装前）');
    const takaoEarlyHit = ryujoUi.buildShipDetailArt(
      takaoEarlyLayout, mkTakaoEarly(85), '高雄型重巡（改装前）');
    const takaoEarlyBurning = ryujoUi.buildShipDetailArt(
      takaoEarlyLayout, mkTakaoEarly(100, 1), '高雄型重巡（改装前）');
    const takaoEarlyHeavy = ryujoUi.buildShipDetailArt(
      takaoEarlyLayout, mkTakaoEarly(40), '高雄型重巡（改装前）');
    const takaoEarlyCatalog = ryujoUi.buildShipCatalogArt(
      takaoEarlyLayout, 'takao_early_ca', '高雄型重巡（改装前）');
    check('兵器イラスト: 高雄型重巡（改装前）は図鑑で通常絵のみ・改装後へ漏れない',
      all.filter((e) => e.key === 'takao_early_ca').length === 1
      && enc.filterEntries({ query: '高雄型重巡（改装前）' })
        .some((e) => e.key === 'takao_early_ca')
      && takaoEarlyHtml.includes('src="assets/weapon-art/ship/takao_early_ca.svg?v=')
      && !takaoEarlyHtml.includes('takao_early_ca_fire.svg')
      && takaoEarlyHtml.includes('高雄型重巡（改装前）')
      && takaoEarlyHtml.includes('20.3cm連装砲×5基(10門)')
      && takaoEarlyHtml.includes('12cm単装高角砲×4基(4門)')
      && takaoEarlyHtml.includes('61cm連装魚雷×4基(8門)')
      && takaoEarlyHtml.includes('毘式40mm単装機関砲×2基')
      && !takaoEarlyHtml.includes('25mm連装機銃×4基(8挺)')
      && globalThis.SolomonShips.SHIP_CLASSES.takao_early_ca.weaponLabels.sec_p
        === '12cm単装高角砲・13mm機銃'
      && globalThis.SolomonShips.REFIT_PRESETS.takao_modernize.deltaAa
        === globalThis.SolomonShips.SHIP_CLASSES.takao_ca.aa
          - globalThis.SolomonShips.SHIP_CLASSES.takao_early_ca.aa
      && globalThis.SolomonShips.SHIP_CLASSES.myoko_1935_ca.armament.mg
        .startsWith('13mm機銃')
      && globalThis.SolomonShips.SHIP_CLASSES.myoko_1935_ca.weaponLabels.mg1
        === '1・2番20cm連装砲'
      && takaoEarlyHtml.includes('width="1280" height="480"')
      && takaoEarlyHtml.includes('alt="高雄型重巡（改装前）のイラスト"')
      && takaoEarlyHtml.includes('onerror=')
      && takaoEarlyHtml.includes('enc-art-fallback')
      && (takaoEarlyHtml.match(/<img/g) || []).length === 1
      && !takaoModernHtml.includes('<img')
      && manifest.path('ship', 'takao_early_ca', false)
        === `assets/weapon-art/ship/takao_early_ca.svg?v=${manifest.ship.takao_early_ca[2]}`
      && manifest.path('ship', 'takao_early_ca', true)
        === `assets/weapon-art/ship/takao_early_ca_fire.svg?v=${manifest.shipFire.takao_early_ca[2]}`
      && manifest.path('ship', 'takao_ca', false) === null
      && JSON.stringify(manifest.size('ship', 'takao_early_ca', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'takao_early_ca', true)) === '[1280,480]'
      && manifest.ship.takao_early_ca[2] !== manifest.shipFire.takao_early_ca[2]
      && takaoEarlyCalm.includes('src="assets/weapon-art/ship/takao_early_ca.svg?v=')
      && takaoEarlyHit.includes('src="assets/weapon-art/ship/takao_early_ca.svg?v=')
      && takaoEarlyBurning.includes('src="assets/weapon-art/ship/takao_early_ca_fire.svg?v=')
      && takaoEarlyHeavy.includes('src="assets/weapon-art/ship/takao_early_ca_fire.svg?v=')
      && takaoEarlyBurning.includes('alt="高雄型重巡（改装前）のイラスト（火災・大破）"')
      && takaoEarlyBurning.includes('dataset.artFallback')
      && takaoEarlyBurning.includes("this.src='assets/weapon-art/ship/takao_early_ca.svg?v=")
      && takaoEarlyBurning.includes('ship-detail-art-fallback')
      && !takaoEarlyCatalog.includes('<img') && takaoEarlyCatalog.includes('<svg'));

    // 安宅型河川砲艦登録（2026-12-23）: 図鑑は通常絵のみ、
    // 艦艇詳細は火災あり・大破で火災絵、他河川砲艦へ漏れない
    const atakaEntry = all.find((e) => e.kind === 'ship' && e.key === 'ataka_gunboat');
    const atakaHtml = enc.detailHtml(atakaEntry);
    const atakaSetaHtml = enc.detailHtml(
      all.find((e) => e.kind === 'ship' && e.key === 'seta_gunboat'));
    const mkAtaka = (hp, fire = 0) => ({ classKey: 'ataka_gunboat',
      parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
    const atakaLayout = atakaEntry.spec.layout || 'pb';
    const atakaCalm = ryujoUi.buildShipDetailArt(
      atakaLayout, mkAtaka(100), '安宅型河川砲艦');
    const atakaHit = ryujoUi.buildShipDetailArt(
      atakaLayout, mkAtaka(85), '安宅型河川砲艦');
    const atakaBurning = ryujoUi.buildShipDetailArt(
      atakaLayout, mkAtaka(100, 1), '安宅型河川砲艦');
    const atakaHeavy = ryujoUi.buildShipDetailArt(
      atakaLayout, mkAtaka(40), '安宅型河川砲艦');
    const atakaCatalog = ryujoUi.buildShipCatalogArt(
      atakaLayout, 'ataka_gunboat', '安宅型河川砲艦');
    check('兵器イラスト: 安宅型河川砲艦は図鑑で通常絵のみ・他河川砲艦へ漏れない',
      all.filter((e) => e.key === 'ataka_gunboat').length === 1
      && enc.filterEntries({ query: '安宅型河川砲艦' })
        .some((e) => e.key === 'ataka_gunboat')
      && atakaHtml.includes('src="assets/weapon-art/ship/ataka_gunboat.svg?v=')
      && !atakaHtml.includes('ataka_gunboat_fire.svg')
      && atakaHtml.includes('安宅型河川砲艦')
      && atakaHtml.includes('12cm単装砲×1門・8cm単装高角砲×2門')
      && atakaHtml.includes('width="1280" height="480"')
      && atakaHtml.includes('alt="安宅型河川砲艦のイラスト"')
      && atakaHtml.includes('onerror=')
      && atakaHtml.includes('enc-art-fallback')
      && (atakaHtml.match(/<img/g) || []).length === 1
      && !atakaSetaHtml.includes('<img')
      && manifest.path('ship', 'ataka_gunboat', false)
        === `assets/weapon-art/ship/ataka_gunboat.svg?v=${manifest.ship.ataka_gunboat[2]}`
      && manifest.path('ship', 'ataka_gunboat', true)
        === `assets/weapon-art/ship/ataka_gunboat_fire.svg?v=${manifest.shipFire.ataka_gunboat[2]}`
      && manifest.path('ship', 'seta_gunboat', false) === null
      && manifest.path('ship', 'uji_gunboat', false) === null
      && manifest.path('ship', 'fushimi_gunboat', false) === null
      && JSON.stringify(manifest.size('ship', 'ataka_gunboat', false)) === '[1280,480]'
      && JSON.stringify(manifest.size('ship', 'ataka_gunboat', true)) === '[1280,480]'
      && manifest.ship.ataka_gunboat[2] !== manifest.shipFire.ataka_gunboat[2]
      && atakaCalm.includes('src="assets/weapon-art/ship/ataka_gunboat.svg?v=')
      && atakaHit.includes('src="assets/weapon-art/ship/ataka_gunboat.svg?v=')
      && atakaBurning.includes('src="assets/weapon-art/ship/ataka_gunboat_fire.svg?v=')
      && atakaHeavy.includes('src="assets/weapon-art/ship/ataka_gunboat_fire.svg?v=')
      && atakaBurning.includes('alt="安宅型河川砲艦のイラスト（火災・大破）"')
      && atakaBurning.includes('dataset.artFallback')
      && atakaBurning.includes("this.src='assets/weapon-art/ship/ataka_gunboat.svg?v=")
      && atakaBurning.includes('ship-detail-art-fallback')
      && !atakaCatalog.includes('<img') && atakaCatalog.includes('<svg'));

    // 安宅型監査（2026-12-23）: 1934年改装後の兵装・河川砲艦の
    // 対空表記・艦影パラメータ・電探判定の二重管理是正
    const riverCls = globalThis.SolomonShips.SHIP_CLASSES;
    check('監査: 安宅型は1934年改装後の兵装で河川砲艦の表記・艦影が整合',
      riverCls.ataka_gunboat.armament.main === '12cm単装砲×1門・8cm単装高角砲×2門'
      && riverCls.ataka_gunboat.armament.aaGun === '8cm単装高角砲×2門'
      && riverCls.ataka_gunboat.armament.mg.includes('13mm連装機銃')
      && riverCls.ataka_gunboat.gunPower === 9
      && riverCls.ataka_gunboat.note.includes('長江警備の旗艦を務めた大型河川砲艦')
      && riverCls.uji_gunboat.armament.aaGun === '主砲兼対空両用'
      && riverCls.uji_gunboat.armament.mg.includes('25mm連装機銃×2基(4挺)')
      && riverCls.seta_gunboat.armament.main === '8cm単装高角砲×2門'
      && riverCls.seta_gunboat.armament.aaGun === '主砲兼対空両用'
      && riverCls.seta_gunboat.note.includes('4隻')
      && riverCls.fushimi_gunboat.gunPower === 4
      && !riverCls.fushimi_gunboat.note.includes('1.26m')
      && ['ataka_gunboat', 'uji_gunboat', 'fushimi_gunboat', 'seta_gunboat']
        .every((k) => !riverCls[k].weaponLabels.hull_p.includes('船倉'))
      && ['ataka_gunboat', 'uji_gunboat', 'fushimi_gunboat', 'luzon_gunboat',
        'panay_gunboat', 'guam_gunboat', 'uk_falcon_gunboat', 'doudart_gunboat',
        'yongsui_gunboat', 'minsheng_gunboat', 'shkval_monitor', 'bka1124_gunboat']
        .every((k) => globalThis.SolomonShips.radarFromYear(k, []) === null));

    // 扶桑型（1938年・近代化改装後）登録: 図鑑は通常絵のみ、
    // ①改装前・③対空強化とは別キー
    const fusoBbHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'fuso_bb'));
    check('兵器イラスト: 扶桑型戦艦（改装後）は図鑑で通常絵のみ',
      fusoBbHtml.includes('src="assets/weapon-art/ship/fuso_bb.svg?v=')
      && !fusoBbHtml.includes('fuso_bb_fire.svg')
      && fusoBbHtml.includes('扶桑型戦艦（近代化改装後）')
      && manifest.path('ship', 'fuso_bb', true).startsWith('assets/weapon-art/ship/fuso_bb_fire.svg?v='));
    // 扶桑型（1944年・対空強化）登録: 図鑑は通常絵のみ、
    // ①改装前・②近代化改装後とは別キー（3時期とも登録済み）
    const fuso1944Html = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'fuso_1944_bb'));
    check('兵器イラスト: 扶桑型戦艦（対空強化）は図鑑で通常絵のみ',
      fuso1944Html.includes('src="assets/weapon-art/ship/fuso_1944_bb.svg?v=')
      && !fuso1944Html.includes('fuso_1944_bb_fire.svg')
      && !fuso1944Html.includes('fuso_bb.svg')
      && fuso1944Html.includes('扶桑型戦艦（対空強化）')
      && manifest.path('ship', 'fuso_1944_bb', false).startsWith('assets/weapon-art/ship/fuso_1944_bb.svg?v=')
      && manifest.path('ship', 'fuso_1944_bb', true).startsWith('assets/weapon-art/ship/fuso_1944_bb_fire.svg?v='));
    // 九〇式艦上戦闘機登録（航空機初登録）: 図鑑は通常絵のみ、火災絵なし
    const a2nHtml = enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'a2n_90'));
    check('兵器イラスト: 九〇式艦上戦闘機は図鑑で通常絵のみ（航空機初登録）',
      a2nHtml.includes('src="assets/weapon-art/air/a2n_90.svg?v=')
      && !a2nHtml.includes('a2n_90_fire.svg')
      && a2nHtml.includes('九〇式艦上戦闘機')
      && a2nHtml.includes('width="1280" height="720"')
      && !a2nHtml.includes('イラストは姿の一例です')
      && manifest.path('air', 'a2n_90', false).startsWith('assets/weapon-art/air/a2n_90.svg?v=')
      && a2nHtml.includes('class="enc-art enc-art-air"')
      && a2nHtml.includes('alt="九〇式艦上戦闘機のイラスト"')
      && a2nHtml.includes('onerror=')
      && !a2nHtml.includes('搭載機')
      && manifest.path('air', 'a2n_90', true) === null
      && manifest.path('air', 'a2n_90', 'submerged') === null
      && manifest.size('air', 'a2n_90', 'submerged') === null
      && JSON.stringify(manifest.size('air', 'a2n_90', false)) === '[1280,720]'
      && manifest.path('air', 'a5m_96', false) === null
      && !airHtml.includes('<img'));
    // 九一式戦闘機登録: 図鑑は通常絵のみ、火災絵なし、九二式・九五式へ漏れない
    const type91Entry = all.find((e) => e.kind === 'air' && e.key === 'type91_fighter');
    const type91Html = enc.detailHtml(type91Entry);
    check('兵器イラスト: 九一式戦闘機は図鑑で通常絵のみ・隣接機種へ漏れない',
      all.filter((e) => e.key === 'type91_fighter').length === 1
      && enc.filterEntries({ query: '九一式戦闘機' })
        .some((e) => e.key === 'type91_fighter')
      && enc.filterEntries({ kind: 'air', owner: 'JP', category: type91Entry.category })
        .some((e) => e.key === 'type91_fighter')
      && type91Html.includes('src="assets/weapon-art/air/type91_fighter.svg?v=')
      && !type91Html.includes('type91_fighter_fire.svg')
      && !type91Html.includes('a2n_90.svg')
      && type91Html.includes('九一式戦闘機')
      && type91Html.includes('width="1280" height="720"')
      && type91Html.includes('class="enc-art enc-art-air"')
      && type91Html.includes('alt="九一式戦闘機のイラスト"')
      && !type91Html.includes('イラストは姿の一例です')
      && type91Html.includes('onerror=')
      && (type91Html.match(/<img/g) || []).length === 1
      && manifest.path('air', 'type91_fighter', false)
        .startsWith('assets/weapon-art/air/type91_fighter.svg?v=')
      && manifest.path('air', 'type91_fighter', true) === null
      && manifest.path('air', 'type91_fighter', 'submerged') === null
      && JSON.stringify(manifest.size('air', 'type91_fighter', false)) === '[1280,720]'
      && manifest.air.type91_fighter[2] !== manifest.air.a2n_90[2]
      && manifest.path('air', 'ki10_95', false) === null);
    // 九一式監査回帰: 短縮名検索と選択描画で到達でき、URLは内容ハッシュ
    // ちょうどで終わる。隣接機種の詳細自体にも画像は出ず、航空機の
    // 読み込み失敗時は画像の枠だけを隠して本文（enc-lead）を残す。
    // 種別違い・不正variant・大文字キーでも登録絵を引けない。
    const type91Render = enc.renderHtml({ query: '九一式戦闘機', selected: 'air:type91_fighter' });
    const type91NeighborHtml = ['ki10_95', 'a5m_96']
      .map((k) => enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === k)));
    check('九一式監査: 短縮名検索・選択描画・正確なハッシュURL・隣接詳細と失敗時表示',
      enc.filterEntries({ query: '九一戦' }).some((e) => e.key === 'type91_fighter')
      && enc.filterEntries({ kind: 'air', owner: 'JP', category: 'fighter', yearBand: '1935' })
        .some((e) => e.key === 'type91_fighter')
      && (type91Render.match(/<img/g) || []).length === 1
      && type91Render.indexOf('<img') > type91Render.indexOf('id="enc-detail"')
      && manifest.path('air', 'type91_fighter', false)
        === `assets/weapon-art/air/type91_fighter.svg?v=${manifest.air.type91_fighter[2]}`
      && /^[0-9a-f]{8}$/.test(manifest.air.type91_fighter[2])
      && type91Html.includes(`src="${manifest.path('air', 'type91_fighter', false)}"`)
      && type91NeighborHtml.every((html) => !html.includes('<img')
        && !html.includes('type91_fighter'))
      && type91Html.includes("onerror=\"var p=this.parentNode;p.style.display='none';"
        + "var n=p.nextElementSibling;if(n&&n.classList.contains('enc-art-fallback'))"
        + "n.style.display='block';\"")
      && type91Html.includes('onload="if(!this.naturalWidth)this.onerror();"')
      && !type91Html.includes('class="enc-art enc-art-fallback"')
      && !type91Html.includes('enc-art-caption')
      && type91Html.indexOf('<img') < type91Html.indexOf('class="enc-lead"')
      && manifest.path('ship', 'type91_fighter', false) === null
      && manifest.path('ground', 'type91_fighter', false) === null
      && manifest.path('air', 'type91_fighter', 'bogus') === null
      && manifest.size('air', 'type91_fighter', 'bogus') === null
      && manifest.path('air', 'TYPE91_FIGHTER', false) === null);
    // 九二式戦闘機登録（2026-12-23）: 図鑑は通常絵のみ、火災絵・潜行絵なし、
    // 九一式・九五式へ漏れない
    const type92Entry = all.find((e) => e.kind === 'air' && e.key === 'type92_fighter');
    const type92Html = enc.detailHtml(type92Entry);
    check('兵器イラスト: 九二式戦闘機は図鑑で通常絵のみ・隣接機種へ漏れない',
      all.filter((e) => e.key === 'type92_fighter').length === 1
      && enc.filterEntries({ query: '九二式戦闘機' })
        .some((e) => e.key === 'type92_fighter')
      && enc.filterEntries({ query: '九二戦' })
        .some((e) => e.key === 'type92_fighter')
      && type92Html.includes('src="assets/weapon-art/air/type92_fighter.svg?v=')
      && !type92Html.includes('type92_fighter_fire.svg')
      && !type92Html.includes('type92_fighter_submerged.svg')
      && !type92Html.includes('type91_fighter.svg')
      && type92Html.includes('九二式戦闘機')
      && type92Html.includes('高速複葉戦闘機')
      && type92Html.includes('width="1280" height="720"')
      && type92Html.includes('class="enc-art enc-art-air"')
      && type92Html.includes('alt="九二式戦闘機のイラスト"')
      && !type92Html.includes('イラストは姿の一例です')
      && type92Html.includes('onerror=')
      && (type92Html.match(/<img/g) || []).length === 1
      && manifest.path('air', 'type92_fighter', false)
        === `assets/weapon-art/air/type92_fighter.svg?v=${manifest.air.type92_fighter[2]}`
      && /^[0-9a-f]{8}$/.test(manifest.air.type92_fighter[2])
      && manifest.path('air', 'type92_fighter', true) === null
      && manifest.path('air', 'type92_fighter', 'submerged') === null
      && JSON.stringify(manifest.size('air', 'type92_fighter', false)) === '[1280,720]'
      && manifest.air.type92_fighter[2] !== manifest.air.type91_fighter[2]
      && manifest.path('air', 'ki10_95', false) === null
      && !enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'ki10_95'))
        .includes('<img'));
    // 九二式監査回帰: 武装表記とエピソードの生産規模・年代を史実へ是正し、
    // 速度・空戦能力の序列（九一式＜九二式＜九五式）と後継関係を固定する。
    const type92Spec = globalThis.SolomonAircraft.AIRCRAFT_TYPES.type92_fighter;
    check('九二式監査: 武装表記・エピソード年代・隣接機種との序列を是正',
      type92Spec.traitLabel.includes('7.7mm機銃2挺')
      && episodes.type92_fighter.includes('1932年に制式採用')
      && episodes.type92_fighter.includes('計385機')
      && !episodes.type92_fighter.includes('限られた規模')
      && type92Html.includes('7.7mm機銃2挺')
      && type92Html.includes('計385機')
      && globalThis.SolomonAircraft.AIRCRAFT_TYPES.type91_fighter.speedKt < type92Spec.speedKt
      && type92Spec.speedKt < globalThis.SolomonAircraft.AIRCRAFT_TYPES.ki10_95.speedKt
      && globalThis.SolomonAircraft.AIRCRAFT_TYPES.type91_fighter.airCombat < type92Spec.airCombat
      && type92Spec.airCombat < globalThis.SolomonAircraft.AIRCRAFT_TYPES.ki10_95.airCombat
      && manifest.path('ship', 'type92_fighter', false) === null
      && manifest.path('ground', 'type92_fighter', false) === null
      && manifest.path('air', 'type92_fighter', 'bogus') === null
      && manifest.size('air', 'type92_fighter', 'bogus') === null
      && manifest.path('air', 'TYPE92_FIGHTER', false) === null);
    // 九三式単発軽爆撃機登録（2026-12-23）: 図鑑は通常絵のみ、
    // 火災絵・潜行絵なし、九七式軽爆撃機へ漏れない
    // （九三式双発軽爆撃機は2026-12-27に登録済み）
    const ki3Entry = all.find((e) => e.kind === 'air' && e.key === 'ki3_93_light');
    const ki3Html = enc.detailHtml(ki3Entry);
    check('兵器イラスト: 九三式単発軽爆撃機は図鑑で通常絵のみ・隣接機種へ漏れない',
      all.filter((e) => e.key === 'ki3_93_light').length === 1
      && enc.filterEntries({ query: '九三式単発軽爆撃機' })
        .some((e) => e.key === 'ki3_93_light')
      && enc.filterEntries({ query: '九三式単軽' })
        .some((e) => e.key === 'ki3_93_light')
      && ki3Html.includes('src="assets/weapon-art/air/ki3_93_light.svg?v=')
      && !ki3Html.includes('ki3_93_light_fire.svg')
      && !ki3Html.includes('ki3_93_light_submerged.svg')
      && !ki3Html.includes('type92_fighter.svg')
      && ki3Html.includes('九三式単発軽爆撃機')
      && ki3Html.includes('陸軍単発軽爆・直協爆撃')
      && ki3Html.includes('width="1280" height="720"')
      && ki3Html.includes('class="enc-art enc-art-air"')
      && ki3Html.includes('alt="九三式単発軽爆撃機のイラスト"')
      && !ki3Html.includes('イラストは姿の一例です')
      && ki3Html.includes('onerror=')
      && (ki3Html.match(/<img/g) || []).length === 1
      && manifest.path('air', 'ki3_93_light', false)
        === `assets/weapon-art/air/ki3_93_light.svg?v=${manifest.air.ki3_93_light[2]}`
      && /^[0-9a-f]{8}$/.test(manifest.air.ki3_93_light[2])
      && manifest.path('air', 'ki3_93_light', true) === null
      && manifest.path('air', 'ki3_93_light', 'submerged') === null
      && JSON.stringify(manifest.size('air', 'ki3_93_light', false)) === '[1280,720]'
      && manifest.air.ki3_93_light[2] !== manifest.air.type92_fighter[2]
      && manifest.path('air', 'ki30', false) === null
      && !enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'ki30'))
        .includes('<img'));
    // 八九式艦上攻撃機登録（2026-12-23）: 図鑑は通常絵のみ、
    // 火災絵・潜行絵なし、九四式艦上爆撃機・九七艦攻一二型へ漏れない
    const b2mEntry = all.find((e) => e.kind === 'air' && e.key === 'b2m_89');
    const b2mHtml = enc.detailHtml(b2mEntry);
    check('兵器イラスト: 八九式艦上攻撃機は図鑑で通常絵のみ・隣接機種へ漏れない',
      all.filter((e) => e.key === 'b2m_89').length === 1
      && enc.filterEntries({ query: '八九式艦上攻撃機' })
        .some((e) => e.key === 'b2m_89')
      && enc.filterEntries({ query: '八九艦攻' })
        .some((e) => e.key === 'b2m_89')
      && b2mHtml.includes('src="assets/weapon-art/air/b2m_89.svg?v=')
      && !b2mHtml.includes('b2m_89_fire.svg')
      && !b2mHtml.includes('b2m_89_submerged.svg')
      && !b2mHtml.includes('ki3_93_light.svg')
      && b2mHtml.includes('八九式艦上攻撃機')
      && b2mHtml.includes('複葉三座の初期艦上攻撃機')
      && b2mHtml.includes('width="1280" height="720"')
      && b2mHtml.includes('class="enc-art enc-art-air"')
      && b2mHtml.includes('alt="八九式艦上攻撃機のイラスト"')
      && !b2mHtml.includes('イラストは姿の一例です')
      && b2mHtml.includes('onerror=')
      && (b2mHtml.match(/<img/g) || []).length === 1
      && manifest.path('air', 'b2m_89', false)
        === `assets/weapon-art/air/b2m_89.svg?v=${manifest.air.b2m_89[2]}`
      && /^[0-9a-f]{8}$/.test(manifest.air.b2m_89[2])
      && manifest.path('air', 'b2m_89', true) === null
      && manifest.path('air', 'b2m_89', 'submerged') === null
      && JSON.stringify(manifest.size('air', 'b2m_89', false)) === '[1280,720]'
      && manifest.air.b2m_89[2] !== manifest.air.ki3_93_light[2]
      && manifest.path('air', 'd1a1_94', false) === null
      && manifest.path('air', 'kate_12', false) === null
      && !enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'd1a1_94'))
        .includes('<img')
      && !enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'kate_12'))
        .includes('<img'));
    // 九一式飛行艇登録（2026-12-23）: 図鑑は通常絵のみ、
    // 火災絵・潜行絵なし、九七式飛行艇・二式飛行艇へ漏れない
    const h4hEntry = all.find((e) => e.kind === 'air' && e.key === 'h4h_91');
    const h4hHtml = enc.detailHtml(h4hEntry);
    check('兵器イラスト: 九一式飛行艇は図鑑で通常絵のみ・隣接機種へ漏れない',
      all.filter((e) => e.key === 'h4h_91').length === 1
      && enc.filterEntries({ query: '九一式飛行艇' })
        .some((e) => e.key === 'h4h_91')
      && enc.filterEntries({ query: '九一飛行艇' })
        .some((e) => e.key === 'h4h_91')
      && h4hHtml.includes('src="assets/weapon-art/air/h4h_91.svg?v=')
      && !h4hHtml.includes('h4h_91_fire.svg')
      && !h4hHtml.includes('h4h_91_submerged.svg')
      && !h4hHtml.includes('b2m_89.svg')
      && h4hHtml.includes('九一式飛行艇')
      && h4hHtml.includes('中型双発哨戒飛行艇')
      && h4hHtml.includes('width="1280" height="720"')
      && h4hHtml.includes('class="enc-art enc-art-air"')
      && h4hHtml.includes('alt="九一式飛行艇のイラスト"')
      && !h4hHtml.includes('イラストは姿の一例です')
      && h4hHtml.includes('onerror=')
      && (h4hHtml.match(/<img/g) || []).length === 1
      && manifest.path('air', 'h4h_91', false)
        === `assets/weapon-art/air/h4h_91.svg?v=${manifest.air.h4h_91[2]}`
      && /^[0-9a-f]{8}$/.test(manifest.air.h4h_91[2])
      && manifest.path('air', 'h4h_91', true) === null
      && manifest.path('air', 'h4h_91', 'submerged') === null
      && JSON.stringify(manifest.size('air', 'h4h_91', false)) === '[1280,720]'
      && manifest.air.h4h_91[2] !== manifest.air.b2m_89[2]
      && manifest.path('air', 'mavis_97', false) === null
      && manifest.path('air', 'emily_2', false) === null
      && !enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'mavis_97'))
        .includes('<img')
      && !enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'emily_2'))
        .includes('<img'));
    // 九三式装甲自動車登録（2026-12-23）: 図鑑は通常絵のみ、
    // 火災絵・潜行絵なし、九二式重装甲車・九四式軽装甲車・
    // 九七式軽装甲車テケへ漏れない
    const type93CarEntry = all.find((e) => e.kind === 'ground' && e.key === 'type93_armored_car');
    const type93CarHtml = enc.detailHtml(type93CarEntry);
    check('兵器イラスト: 九三式装甲自動車は図鑑で通常絵のみ・隣接装備へ漏れない',
      all.filter((e) => e.key === 'type93_armored_car').length === 1
      && enc.filterEntries({ query: '九三式装甲自動車' })
        .some((e) => e.key === 'type93_armored_car')
      && enc.filterEntries({ query: '装甲自動車' })
        .some((e) => e.key === 'type93_armored_car')
      && type93CarHtml.includes('src="assets/weapon-art/ground/type93_armored_car.svg?v=')
      && !type93CarHtml.includes('type93_armored_car_fire.svg')
      && !type93CarHtml.includes('type93_armored_car_submerged.svg')
      && !type93CarHtml.includes('type95_hago.svg')
      && type93CarHtml.includes('九三式装甲自動車')
      && type93CarHtml.includes('上海海軍特別陸戦隊向けに少数生産された六輪装甲自動車')
      && type93CarHtml.includes('width="1280" height="720"')
      && type93CarHtml.includes('class="enc-art enc-art-ground"')
      && type93CarHtml.includes('alt="九三式装甲自動車のイラスト"')
      && !type93CarHtml.includes('イラストは姿の一例です')
      && type93CarHtml.includes('onerror=')
      && (type93CarHtml.match(/<img/g) || []).length === 1
      && manifest.path('ground', 'type93_armored_car', false)
        === `assets/weapon-art/ground/type93_armored_car.svg?v=${manifest.ground.type93_armored_car[2]}`
      && /^[0-9a-f]{8}$/.test(manifest.ground.type93_armored_car[2])
      && manifest.path('ground', 'type93_armored_car', true) === null
      && manifest.path('ground', 'type93_armored_car', 'submerged') === null
      && JSON.stringify(manifest.size('ground', 'type93_armored_car', false)) === '[1280,720]'
      && manifest.ground.type93_armored_car[2] !== manifest.ground.type95_hago[2]
      && manifest.path('ground', 'type92_tankette', false) === null
      && manifest.path('ground', 'type94_tankette', false) === null
      && manifest.path('ground', 'type97_teke', false) === null
      && !enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'type92_tankette'))
        .includes('<img')
      && !enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'type94_tankette'))
        .includes('<img')
      && !enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'type97_teke'))
        .includes('<img'));
    const groundTypes93 = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
    check('九三式装甲自動車監査: 武装表記・対装甲序列・エピソード採用年と生産数を是正',
      episodes.type93_armored_car.includes('ヴィッカース重機関銃1挺')
      && episodes.type93_armored_car.includes('十一年式軽機関銃4挺')
      && episodes.type93_armored_car.includes('砲は無く')
      && type93CarHtml.includes('ヴィッカース重機関銃1挺')
      && groundTypes93.type93_armored_car.hardAttack
        === groundTypes93.type94_tankette.hardAttack
      && groundTypes93.type93_armored_car.hardAttack
        < groundTypes93.type92_tankette.hardAttack
      && groundTypes93.type92_tankette.note.includes('13.2mm機関砲')
      && groundTypes93.type94_tankette.note.includes('車載機銃のみ')
      && episodes.type93_armored_car.includes('1933年に採用')
      && episodes.type93_armored_car.includes('生産は3〜5輌')
      && episodes.type93_armored_car.includes('上海海軍特別陸戦隊')
      && !episodes.type93_armored_car.includes('小回りの利く'));
    // 騎兵連隊装備登録（2026-12-23）: 図鑑は通常絵のみ、
    // 火災絵・潜行絵なし、中国騎兵師装備・共産党騎兵小部隊へ漏れない
    const jpCavalryEntry = all.find((e) => e.kind === 'ground' && e.key === 'jp_cavalry');
    const jpCavalryHtml = enc.detailHtml(jpCavalryEntry);
    check('兵器イラスト: 騎兵連隊装備は図鑑で通常絵のみ・隣接装備へ漏れない',
      all.filter((e) => e.key === 'jp_cavalry').length === 1
      && enc.filterEntries({ query: '騎兵連隊装備' })
        .some((e) => e.key === 'jp_cavalry')
      && enc.filterEntries({ query: '騎兵連隊' })
        .some((e) => e.key === 'jp_cavalry')
      && jpCavalryHtml.includes('src="assets/weapon-art/ground/jp_cavalry.svg?v=')
      && !jpCavalryHtml.includes('jp_cavalry_fire.svg')
      && !jpCavalryHtml.includes('jp_cavalry_submerged.svg')
      && jpCavalryHtml.includes('騎兵連隊装備')
      && jpCavalryHtml.includes('機動偵察と追撃を担う騎兵')
      && jpCavalryHtml.includes('width="1280" height="720"')
      && jpCavalryHtml.includes('class="enc-art enc-art-ground"')
      && jpCavalryHtml.includes('alt="騎兵連隊装備のイラスト"')
      && !jpCavalryHtml.includes('イラストは姿の一例です')
      && jpCavalryHtml.includes('onerror=')
      && (jpCavalryHtml.match(/<img/g) || []).length === 1
      && manifest.path('ground', 'jp_cavalry', false)
        === `assets/weapon-art/ground/jp_cavalry.svg?v=${manifest.ground.jp_cavalry[2]}`
      && /^[0-9a-f]{8}$/.test(manifest.ground.jp_cavalry[2])
      && manifest.path('ground', 'jp_cavalry', true) === null
      && manifest.path('ground', 'jp_cavalry', 'submerged') === null
      && JSON.stringify(manifest.size('ground', 'jp_cavalry', false)) === '[1280,720]'
      && manifest.ground.jp_cavalry[2] !== manifest.ground.type93_armored_car[2]
      && manifest.path('ground', 'cn_cavalry', false) === null
      && manifest.path('ground', 'ccp_cavalry', false) === null
      && !enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'cn_cavalry'))
        .includes('<img')
      && !enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'ccp_cavalry'))
        .includes('<img'));
    const groundTypesCav = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
    check('騎兵連隊装備監査: 兵装表記・編制規模・エピソード1941年機甲兵統合を是正',
      groundTypesCav.jp_cavalry.note.includes('軍刀・騎兵銃と軽・重機関銃')
      && !groundTypesCav.jp_cavalry.note.includes('約950名')
      && jpCavalryHtml.includes('軍刀・騎兵銃と軽・重機関銃')
      && groundTypesCav.jp_cavalry.softAttack > groundTypesCav.cn_cavalry.softAttack
      && groundTypesCav.cn_cavalry.softAttack > groundTypesCav.ccp_cavalry.softAttack
      && groundTypesCav.jp_cavalry.speedMul > groundTypesCav.cn_cavalry.speedMul
      && groundTypesCav.cn_cavalry.note.includes('小銃・機関銃・軽砲')
      && groundTypesCav.ccp_cavalry.note.includes('小銃中心で重火器は乏しい')
      && !episodes.jp_cavalry.includes('約950名')
      && episodes.jp_cavalry.includes('1941年に騎兵科は戦車兵と統合')
      && !episodes.jp_cavalry.includes('役割は次第に縮小した'));
    // 九二式重機関銃登録（2026-12-24）: 図鑑は通常絵のみ、
    // 火災絵・潜行絵なし、マキシム重機関銃・二四式重機関銃・
    // M1917A1重機関銃へ漏れない
    const type92HmgEntry = all.find((e) => e.kind === 'ground' && e.key === 'type92_hmg');
    const type92HmgHtml = enc.detailHtml(type92HmgEntry);
    check('兵器イラスト: 九二式重機関銃は図鑑で通常絵のみ・隣接装備へ漏れない',
      all.filter((e) => e.key === 'type92_hmg').length === 1
      && enc.filterEntries({ query: '九二式重機関銃' })
        .some((e) => e.key === 'type92_hmg')
      && enc.filterEntries({ query: '重機関銃' })
        .some((e) => e.key === 'type92_hmg')
      && type92HmgHtml.includes('src="assets/weapon-art/ground/type92_hmg.svg?v=')
      && !type92HmgHtml.includes('type92_hmg_fire.svg')
      && !type92HmgHtml.includes('type92_hmg_submerged.svg')
      && !type92HmgHtml.includes('jp_cavalry.svg')
      && type92HmgHtml.includes('九二式重機関銃')
      && type92HmgHtml.includes('7.7mm空冷式・30発保弾板給弾')
      && type92HmgHtml.includes('width="1280" height="720"')
      && type92HmgHtml.includes('class="enc-art enc-art-ground"')
      && type92HmgHtml.includes('alt="九二式重機関銃のイラスト"')
      && !type92HmgHtml.includes('イラストは姿の一例です')
      && type92HmgHtml.includes('onerror=')
      && (type92HmgHtml.match(/<img/g) || []).length === 1
      && manifest.path('ground', 'type92_hmg', false)
        === `assets/weapon-art/ground/type92_hmg.svg?v=${manifest.ground.type92_hmg[2]}`
      && /^[0-9a-f]{8}$/.test(manifest.ground.type92_hmg[2])
      && manifest.path('ground', 'type92_hmg', true) === null
      && manifest.path('ground', 'type92_hmg', 'submerged') === null
      && JSON.stringify(manifest.size('ground', 'type92_hmg', false)) === '[1280,720]'
      && manifest.ground.type92_hmg[2] !== manifest.ground.jp_cavalry[2]
      && manifest.path('ground', 'su_maxim_hmg', false) === null
      && manifest.path('ground', 'cn_type24_hmg', false) === null
      && manifest.path('ground', 'm1917a1_hmg', false) === null
      && !enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'su_maxim_hmg'))
        .includes('<img')
      && !enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'cn_type24_hmg'))
        .includes('<img')
      && !enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'm1917a1_hmg'))
        .includes('<img'));
    const groundTypes92 = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
    check('九二式重機関銃: 武装表記・エピソード採用年と口径を明記',
      groundTypes92.type92_hmg.note.includes('7.7mm空冷式・30発保弾板給弾')
      && type92HmgHtml.includes('7.7mm空冷式・30発保弾板給弾')
      && groundTypes92.type92_hmg.softAttack === groundTypes92.su_maxim_hmg.softAttack
      && groundTypes92.type92_hmg.defense === groundTypes92.cn_type24_hmg.defense
      && episodes.type92_hmg.includes('1932年に制式採用された7.7mm重機関銃')
      && episodes.type92_hmg.includes('30発保弾板で給弾')
      && episodes.type92_hmg.includes('毎分約450発'));
    // 九二式重機関銃監査（2026-12-24）: 他の重機関銃全件へ
    // イラストが漏れず、隣接3件の口径表記欠落を是正
    const otherHmgKeys = ['su_maxim_hmg', 'cn_type24_hmg', 'm1917a1_hmg',
      'm2hb_hmg', 'cn_maxim_hmg', 'ccp_hmg', 'uk_vickers_mmg',
      'vickers_m23_hmg', 'schwarzlose_m12', 'colt_browning_m30_127',
      'fr_hotchkiss_m1914', 'au_vickers_mmg', 'th_vickers_hmg'];
    check('九二式重機関銃監査: 他重機関銃へ漏れず隣接口径表記を是正',
      otherHmgKeys.every((k) => groundTypes92[k]
        && manifest.path('ground', k, false) === null
        && !enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === k))
          .includes('<img'))
      && groundTypes92.su_maxim_hmg.note.includes('7.62mm水冷式・ベルト給弾')
      && groundTypes92.cn_type24_hmg.note.includes('7.92mm水冷式・ベルト給弾')
      && groundTypes92.m1917a1_hmg.note.includes('7.62mm（.30-06）水冷式・ベルト給弾')
      && episodes.su_maxim_hmg.includes('7.62mmのM1910')
      && episodes.cn_type24_hmg.includes('7.92mm二四式水冷重機関銃')
      && episodes.m1917a1_hmg.includes('7.62mm（.30-06）水冷式'));
    const airTypes = globalThis.SolomonAircraft.AIRCRAFT_TYPES;
    check('九三式単軽監査: 特性武装表記・エピソード採用年と生産数を是正',
      airTypes.ki3_93_light.traitLabel.includes('7.7mm機銃2挺')
      && airTypes.ki3_93_light.traitLabel.includes('爆弾最大500kg')
      && ki3Html.includes('7.7mm機銃2挺')
      && episodes.ki3_93_light.includes('1933年に九三式単発軽爆撃機として採用')
      && episodes.ki3_93_light.includes('計243機')
      && !episodes.ki3_93_light.includes('1930年代半ばに配備')
      && airTypes.ki3_93_light.speedKt < airTypes.ki30.speedKt);
    check('八九艦攻監査: 特性機銃表記・エピソード採用年と生産数を是正',
      airTypes.b2m_89.traitLabel.includes('複葉三座の初期艦上攻撃機')
      && episodes.b2m_89.includes('800kg爆弾')
      && b2mHtml.includes('複葉三座の初期艦上攻撃機')
      && episodes.b2m_89.includes('1932年に八九式艦上攻撃機として採用')
      && episodes.b2m_89.includes('計204機')
      && episodes.b2m_89.includes('ブラックバーン社')
      && airTypes.b2m_89.speedKt < airTypes.b4y_96.speedKt
      && airTypes.b4y_96.speedKt < airTypes.kate_12.speedKt);
    check('九一飛行艇監査: 特性武装表記・エピソード運用開始年と生産数を是正',
      airTypes.h4h_91.traitLabel.includes('広域洋上索敵を担う中型双発哨戒飛行艇')
      && h4hHtml.includes('広域洋上索敵を担う中型双発哨戒飛行艇')
      && episodes.h4h_91.includes('1933年に九一式一号飛行艇として運用が始まり')
      && episodes.h4h_91.includes('計47機')
      && episodes.h4h_91.includes('1937年に製造を終え')
      && !episodes.h4h_91.includes('大型飛行艇')
      && airTypes.h4h_91.speedKt < airTypes.mavis_97.speedKt
      && airTypes.mavis_97.speedKt < airTypes.emily_2.speedKt
      && airTypes.h4h_91.rangeNm < airTypes.mavis_97.rangeNm);
    check('九〇式監査: 諸元ラベル・九五式後継関係・エピソード年代を是正',
      a2nHtml.includes('速度（ゲーム内）') && a2nHtml.includes('135kt')
      && a2nHtml.includes('行動半径（ゲーム内）') && a2nHtml.includes('260nm')
      && !a2nHtml.includes('最高速度135kt') && !a2nHtml.includes('航続距離260nm')
      && airTypes.a2n_90.traitLabel.includes('7.7mm機銃2挺')
      && airTypes.a4n_95.build.minYear === 1936
      && airTypes.a4n_95.traitLabel.includes('九〇式の後継機')
      && episodes.a2n_90.includes('1932年に採用')
      && episodes.a2n_90.includes('後継の九五式艦戦')
      && episodes.a2n_90.includes('1937年の日中戦争初期'));
    // 球磨監査回帰: 5500トン型の対空年代・射出機注記・同種軽巡の史実是正・
    // L型episodeの図鑑絵注記削除（本人指示）
    const sc = globalThis.SolomonShips.SHIP_CLASSES;
    check('球磨監査: 対空年代・射出機注記・軽巡同種是正・L型注記削除',
      sc.kuma_cl.armament.mg.includes('13mm連装機銃×2基(4挺)（1930年代改装後')
      && !sc.kuma_cl.armament.aaGun.includes('8cm単装高角砲×2')
      && sc.nagara_cl.armament.mg.includes('1930年代改装後')
      && sc.sendai_cl.weaponLabels.sec_p === '13mm連装機銃'
      && sc.kuma_cl.note.includes('北上・大井は後に重雷装艦へ改装された')
      && sc.yubari_cl.armament.main.includes('単装砲×2基(6門)')
      && sc.agano_cl.airCap === 2
      && sc.agano_cl.armament.main === '15.2cm連装砲×3基(6門)'
      && sc.oyodo_cl.weaponLabels.mg2 === '2番15.5cm三連装砲'
      && sc.katori_cl.weaponLabels.mg1 === '前部14cm連装砲'
      && episodes.sendai_cl.includes('石炭混焼缶を増やしたため4本煙突')
      && episodes.l_type_ss.endsWith('輸入技術と国産化の橋渡しをした型である。')
      && !episodes.l_type_ss.includes('なお図鑑絵'));
    // L型潜水艦登録: 図鑑は通常絵のみ（潜行絵・火災絵は出さない）
    const lTypeHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'l_type_ss'));
    check('兵器イラスト: L型潜水艦は図鑑で通常絵のみ、潜行絵は艦艇詳細専用',
      lTypeHtml.includes('src="assets/weapon-art/ship/l_type_ss.svg?v=')
      && !lTypeHtml.includes('l_type_ss_submerged.svg')
      && !lTypeHtml.includes('l_type_ss_fire.svg')
      && lTypeHtml.includes('L型潜水艦')
      && manifest.path('ship', 'l_type_ss', 'submerged')
        .startsWith('assets/weapon-art/ship/l_type_ss_submerged.svg?v=')
      && manifest.path('ship', 'l_type_ss', 'fire') === null
      && manifest.path('ship', 'ro_boat_ss', 'submerged') === null);
    // L型監査回帰: 諸元はL4型（呂六十型）代表に統一し、区画ラベルと一致させる。
    // 旧表記「12cm砲・53cm×4門10本・13mm機銃」はどの型にもない混成だった。
    const lCls = globalThis.SolomonShips.SHIP_CLASSES.l_type_ss;
    const ro35Cls = globalThis.SolomonShips.SHIP_CLASSES.ro35_ss;
    const ro100Cls = globalThis.SolomonShips.SHIP_CLASSES.ro100_ss;
    check('L型潜水艦監査: L4型代表諸元・ラベル一致・図鑑絵注記なし',
      lCls.armament.main.includes('40口径8cm単装砲')
      && lCls.armament.torp.includes('53cm艦首魚雷発射管×6門（魚雷12本）')
      && lCls.torpCount === 12
      && lCls.weaponLabels.mg1 === '8cm単装甲板砲'
      && lCls.weaponLabels.torp === '53cm艦首魚雷発射管(6門)'
      && lTypeHtml.includes('最終型の呂六十型は旧式ながら緒戦の哨戒に投入された')
      && lTypeHtml.includes('1920〜27年に竣工')
      && !lTypeHtml.includes('なお図鑑絵')
      && !lTypeHtml.includes('12cm単装甲板砲')
      // 同種: 呂三五型・呂百型の汎用武装表記と搭載数を是正
      && ro35Cls.armament.main.includes('8cm単装高角砲')
      && ro35Cls.torpCount === 10 && ro100Cls.torpCount === 8
      && ro100Cls.armament.main === 'なし'
      && globalThis.SolomonShips.SHIP_CLASSES.i351_ss.weaponLabels.mg1 === '8.1cm迫撃砲'
      && globalThis.SolomonShips.SHIP_CLASSES.kaiten_ss.weaponLabels.torp === '1.55t炸薬弾頭');
    // 魚雷補給回帰: torpCount未定義級（サルゴ級等）でも上限は初期搭載12本と
    // 一致し、補給で魚雷が0本に潰れないこと
    {
      const subFleet2 = { id: 'audit_sub', owner: 'US', type: 'SS', short: '監査潜水隊',
        lat: 35, lon: 140, dockedBaseId: 'audit_port', fuel: 500, maxFuel: 500,
        ammoPct: 100, waterPct: 100, batteryPct: 100,
        ships: [{ name: 'サルゴ監査', classKey: 'sargo_ss', sunk: false, torpCount: 3 }] };
      const auditBase = { id: 'audit_port', owner: 'US', short: '監査港', lat: 35, lon: 140,
        portLv: 3, fuel: 0, ammo: 999, water: 999, food: 999 };
      const rr = api.resupplyFleetAtBase(subFleet2, auditBase, 4242);
      check('潜水艦魚雷補給: torpCount未定義級でも初期搭載まで補充される',
        rr.ok && subFleet2.ships[0].torpCount === 12,
        `ok=${rr.ok} torp=${subFleet2.ships[0].torpCount} reason=${rr.reason || ''}`);
    }
    // 高速タンカー監査回帰: 「神国丸・東亜丸級」は存在しない級のため川崎型へ是正。
    // 巡航16kt、初期武装は神国丸1941年例（15cm砲・7.6cm高角砲・7.7mm機銃、爆雷なし）。
    // 派生の速吸・神威・知床・能登呂が基底の武装を誤継承しないこと
    const aoCls = globalThis.SolomonShips.SHIP_CLASSES;
    check('高速タンカー監査: 川崎型名称・巡航・初期武装と派生艦の分離',
      aoCls.ao_high_speed.cruiseKt === 16 && aoCls.ao_high_speed.maxKt === 19
      && aoHtml.includes('1万総トン級') && aoHtml.includes('東亜丸・神国丸は徴用後')
      && aoHtml.includes('15cm単装砲×2門') && aoHtml.includes('7.6cm単装高角砲×2門')
      && !aoHtml.includes('25mm連装機銃') && !aoHtml.includes('爆雷投射機')
      && aoCls.hayasui_ao.armament.aaGun.includes('12.7cm連装高角砲')
      && aoCls.kamoi_ao.armament.main.includes('14cm単装砲')
      && aoCls.shiretoko_ao.armament.aaGun.includes('8cm単装高角砲')
      && aoCls.notoro_ao.armament.main.includes('12cm単装砲')
      && aoCls.neches_ao.name.includes('カナワハ級'));
    // 名称表記は「高速タンカー（川崎型）」に統一する（note・エピソードは不変）。
    // 図鑑詳細、識別図譜の艦影ラベル、艦艇詳細の実効諸元・イラスト代替文で確認する。
    const aoStats = globalThis.SolomonShips.getShipEffectiveStats(
      { name: '神国丸', classKey: 'ao_high_speed', mods: [], refits: [], fieldMods: [] });
    const aoCatalogArt = globalThis.SolomonTacticalUI.buildShipCatalogArt(
      aoCls.ao_high_speed.layout, 'ao_high_speed', aoCls.ao_high_speed.name, { year: 1941 });
    const aoDetailArt = globalThis.SolomonTacticalUI.buildShipDetailArt(
      aoStats.layout,
      { classKey: 'ao_high_speed', parts: [{ hp: 100, fire: 0, flood: 0 }] },
      aoStats.className, aoStats, { year: 1941 });
    check('高速タンカー名称表記: 図鑑・識別図譜・艦艇詳細で川崎型表記',
      aoCls.ao_high_speed.name === '高速タンカー（川崎型）'
      && aoHtml.includes('高速タンカー（川崎型）')
      && !aoHtml.includes('東亜丸／神国丸）')
      && aoCatalogArt.includes('高速タンカー（川崎型） 側面図')
      && aoStats.className === '高速タンカー（川崎型）'
      && aoDetailArt.includes('alt="高速タンカー（川崎型）のイラスト"'));
    // 工作艦朝日監査回帰: 掲載年1937（初期配備表示にしない）、速力は工作艦時12kt、
    // 兵装は7.6cm高角砲2門・13mm機銃（明石の12.7cm・25mmと混同しない）、
    // エピソードは条約武装解除→1937年8月改装→1942年5月25日サーモン雷撃
    check('工作艦朝日監査: 掲載年・速力・兵装・明石との分離',
      globalThis.SolomonShips.SHIP_CLASSES.asahi_ar.catalogYear === 1937
      && globalThis.SolomonShips.SHIP_CLASSES.asahi_ar.maxKt === 12
      && globalThis.SolomonShips.SHIP_CLASSES.asahi_ar.cruiseKt === 10
      && asahiHtml.includes('1937年')
      && asahiHtml.includes('登場・掲載年（ゲーム内）')
      && !asahiHtml.includes('初期配備')
      && asahiHtml.includes('7.6cm（八糎）単装高角砲×2門')
      && asahiHtml.includes('13mm機銃×2')
      && !asahiHtml.includes('25mm連装機銃')
      && asahiHtml.includes('1937年8月に工作艦へ改装')
      && asahiHtml.includes('木製のダミー砲')
      && asahiHtml.includes('1942年5月25日')
      && manifest.path('ship', 'akashi_ar', false) === null
      && manifest.path('ship', 'akashi_ar', true) === null);
    // 防空基幹船監査回帰: ゲーム内抽象化と史実（陸軍の8隻・75mm/20mm・
    // 電探/護衛指揮なし）を説明文で区別し、イラスト武装（75mm単装6門・
    // 20mm単装4門）と矛盾させない
    check('防空基幹船監査: 抽象化の明記と史実エピソード・イラスト武装の整合',
      aaEscortHtml.includes('史実の陸軍防空基幹船')
      && aaEscortHtml.includes('高角砲と機銃、対空電探で船団防空を担う姿')
      && aaEscortHtml.includes('神州丸を含む軍隊輸送船8隻')
      && aaEscortHtml.includes('船舶高射砲連隊の船砲隊が臨時に布陣する方式')
      && aaEscortHtml.includes('八八式75ミリ単装高射砲（各船6門）と九八式20ミリ単装機関砲（4〜10門）')
      && aaEscortHtml.includes('対空電探や護衛指揮を備えた艦ではなく'));
    // 赤城監査回帰: 改装後の掲載年1938（1935年図譜で三段甲板型を消さない）、
    // 三段甲板時代の最大速力31kt・機銃は少数、イラストURLは内容ハッシュ付き
    const shipClasses = globalThis.SolomonShips.SHIP_CLASSES;
    const akagiPostHtml = enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'akagi_cv'));
    check('赤城監査: 改装後掲載年・速力・機銃文面・イラストURLハッシュ',
      shipClasses.akagi_cv.catalogYear === 1938
      && akagiPostHtml.includes('1938年')
      && shipClasses.akagi_3deck_cv.maxKt === 31
      && shipClasses.kaga_3deck_cv.maxKt === 27
      && shipClasses.ryujo_1935_cv.maxKt === 29 && shipClasses.ryujo_cv.maxKt === 29
      && shipClasses.akagi_3deck_cv.armament.mg === '留式7.7mm機銃×2挺（1931年時点）'
      && shipClasses.kaga_3deck_cv.armament.mg === '13mm連装機銃×4基(8挺)・留式7.7mm機銃×2挺（1931年時点）'
      && /^assets\/weapon-art\/ship\/fuso_1935_bb\.svg\?v=[0-9a-f]{8}$/.test(manifest.path('ship', 'fuso_1935_bb', false))
      && JSON.stringify(manifest.size('ship', 'fuso_1935_bb', false)) === '[1280,480]'
      // 加賀episode: 搭載機数は常用／補用込みを区別し、処分雷撃まで書く
      && enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'kaga_cv'))
        .includes('常用72機・補用込み約90機')
      && enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'kaga_cv'))
        .includes('駆逐艦萩風の魚雷で処分'));
    // 加賀監査回帰: 龍驤の時期表記・掲載年1936、蒼龍は電探なし（飛鷹は明示）、
    // 加賀改装後は常用72機基準、manifest全ハッシュ相異なる・WebP原本一致
    const allHashes = ['ship', 'shipFire', 'shipSubmerged', 'shipRefit', 'shipRefitFire', 'shipEra', 'air', 'airEra', 'ground', 'groundEra']
      .flatMap((kind) => Object.values(manifest[kind]).map((e) => e[2]));
    const webpMatches = ['ship', 'air', 'ground'].every((kind) => {
      const dir = path.join(root, 'assets', 'weapon-art', kind);
      const webps = (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
        .filter((n) => n.endsWith('.webp')).map((n) => n.slice(0, -5)).sort();
      const svgs = (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
        .filter((n) => n.endsWith('.svg')).map((n) => n.slice(0, -4)).sort();
      // リポジトリ複製環境（.webp原本なし・.svgが正本）では原本一致を免除する。
      // 一部だけ欠ける場合は下の集合一致でNGになる。
      if (webps.length === 0) return true;
      return JSON.stringify(webps) === JSON.stringify(svgs) && svgs.every((k) => {
        const svg = fs.readFileSync(path.join(dir, `${k}.svg`), 'utf8');
        const m = svg.match(/base64,([A-Za-z0-9+/=]+)"/);
        return m && Buffer.from(m[1], 'base64')
          .equals(fs.readFileSync(path.join(dir, `${k}.webp`)));
      });
    });
    // 図鑑汎用ループ: manifest登録全件（艦艇・航空機・陸上）が通常絵のみで表示される
    // （新規登録時に列挙チェック追加を忘れてもここで捕捉する）
    const encGenericFailures = [...Object.keys(manifest.ship).map((k) => ['ship', k]),
      ...Object.keys(manifest.air).map((k) => ['air', k]),
      ...Object.keys(manifest.ground).map((k) => ['ground', k])]
      .filter(([kind, key]) => {
        const entry = all.find((e) => e.kind === kind && e.key === key);
        const html = entry ? enc.detailHtml(entry) : '';
        const size = manifest.size(kind, key, false);
        return !entry
          || !html.includes(`src="${manifest.path(kind, key, false)}"`)
          || html.includes(`${key}_fire.svg`)
          || html.includes(`${key}_submerged.svg`)
          || html.includes(`${key}_refit.svg`)
          || html.includes(`${key}_refit_fire.svg`)
          || (html.match(/<img/g) || []).length !== 1
          || !html.includes(`alt="${entry.name}のイラスト"`)
          || !size || !html.includes(`width="${size[0]}" height="${size[1]}"`)
          || html.includes('イラストは姿の一例です');
      }).map(([kind, key]) => `${kind}:${key}`);
    // 登録件数の期待値はここ1か所だけに置く（2026-12-25 保守性: 重複削除。
    // 生成ツール側に置くと誤追加・誤削除を検知するガードの意味が消えるため）
    check('兵器イラスト: 登録件数と図鑑汎用表示（通常絵のみ・寸法・注記なし）',
      Object.keys(manifest.ship).length === 37
      && Object.keys(manifest.shipFire).length === 34
      && Object.keys(manifest.shipSubmerged).length === 3
      && Object.keys(manifest.shipRefit).length === 4
      && Object.keys(manifest.shipRefitFire).length === 4
      && Object.keys(manifest.air).length === 13
      && Object.keys(manifest.ground).length === 9
      && Object.keys(manifest.shipEra).length === 0
      && Object.keys(manifest.airEra).length === 1
      && Object.keys(manifest.groundEra).length === 0
      && encGenericFailures.length === 0, encGenericFailures.join(','));
    // 九三式重爆イラスト登録（2026-12-25）: 二型の絵・単葉文面・フォールバック
    {
      const ki1 = all.find((e) => e.kind === 'air' && e.key === 'ki1_93_heavy');
      const ki1Html = enc.detailHtml(ki1);
      const ki30Html = enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'ki30'));
      check('兵器イラスト: 九三式重爆は二型の通常絵のみ・単葉文面・未登録機はフォールバック',
        ki1Html.includes('src="assets/weapon-art/air/ki1_93_heavy.svg?v=')
        && (ki1Html.match(/<img/g) || []).length === 1
        && ki1Html.includes('width="1280" height="720"')
        && ki1Html.includes('双発低翼単葉重爆撃機')
        && !ki1Html.includes('低速複葉双発')
        && !ki1Html.includes('図鑑の絵は')
        && manifest.path('air', 'ki1_93_heavy', false).startsWith('assets/weapon-art/air/ki1_93_heavy.svg?v=')
        && manifest.path('air', 'ki1_93_heavy', true) === null
        && JSON.stringify(manifest.size('air', 'ki1_93_heavy', false)) === '[1280,720]'
        && !ki30Html.includes('<img'));
    }
    // 九三式双発軽爆撃機イラスト登録（2026-12-27）: 一型の絵・通常絵のみ・
    // 隣接機種（九三式単軽・九七式軽爆）へ漏れない
    {
      const ki2 = all.find((e) => e.kind === 'air' && e.key === 'ki2_93_twinlight');
      const ki2Html = enc.detailHtml(ki2);
      const ki30Html = enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'ki30'));
      check('兵器イラスト: 九三式双発軽爆撃機は一型の通常絵のみ・隣接機種へ漏れない',
        all.filter((e) => e.key === 'ki2_93_twinlight').length === 1
        && enc.filterEntries({ query: '九三式双発軽爆撃機' })
          .some((e) => e.key === 'ki2_93_twinlight')
        && ki2Html.includes('src="assets/weapon-art/air/ki2_93_twinlight.svg?v=')
        && !ki2Html.includes('ki2_93_twinlight_fire.svg')
        && !ki2Html.includes('ki2_93_twinlight_submerged.svg')
        && !ki2Html.includes('ki3_93_light.svg')
        && !ki2Html.includes('ki1_93_heavy.svg')
        && (ki2Html.match(/<img/g) || []).length === 1
        && ki2Html.includes('width="1280" height="720"')
        && ki2Html.includes('class="enc-art enc-art-air"')
        && ki2Html.includes('alt="九三式双発軽爆撃機のイラスト"')
        && ki2Html.includes('開放式風防・固定脚の一型が代表の双発軽爆')
        && ki2Html.includes('ユンカースK37')
        && manifest.path('air', 'ki2_93_twinlight', false)
          === `assets/weapon-art/air/ki2_93_twinlight.svg?v=${manifest.air.ki2_93_twinlight[2]}`
        && /^[0-9a-f]{8}$/.test(manifest.air.ki2_93_twinlight[2])
        && manifest.path('air', 'ki2_93_twinlight', true) === null
        && manifest.path('air', 'ki2_93_twinlight', 'submerged') === null
        && JSON.stringify(manifest.size('air', 'ki2_93_twinlight', false)) === '[1280,720]'
        && manifest.air.ki2_93_twinlight[2] !== manifest.air.ki3_93_light[2]
        && !ki30Html.includes('<img'));
    }
    // 九五式艦上戦闘機イラスト登録（2026-12-27）: 通常絵のみ・
    // 隣接機種（九〇式艦戦・九六式艦戦）へ漏れない
    {
      const a4n = all.find((e) => e.kind === 'air' && e.key === 'a4n_95');
      const a4nHtml = enc.detailHtml(a4n);
      const a5mHtml = enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'a5m_96'));
      check('兵器イラスト: 九五式艦上戦闘機は通常絵のみ・隣接機種へ漏れない',
        all.filter((e) => e.key === 'a4n_95').length === 1
        && enc.filterEntries({ query: '九五式艦上戦闘機' })
          .some((e) => e.key === 'a4n_95')
        && enc.filterEntries({ query: '九五艦戦' })
          .some((e) => e.key === 'a4n_95')
        && a4nHtml.includes('src="assets/weapon-art/air/a4n_95.svg?v=')
        && !a4nHtml.includes('a4n_95_fire.svg')
        && !a4nHtml.includes('a4n_95_submerged.svg')
        && !a4nHtml.includes('a2n_90.svg')
        && (a4nHtml.match(/<img/g) || []).length === 1
        && a4nHtml.includes('width="1280" height="720"')
        && a4nHtml.includes('class="enc-art enc-art-air"')
        && a4nHtml.includes('alt="九五式艦上戦闘機のイラスト"')
        && a4nHtml.includes('日本海軍最後の複葉艦戦・九〇式の後継機／7.7mm機銃2挺')
        && a4nHtml.includes('221機級')
        && manifest.path('air', 'a4n_95', false)
          === `assets/weapon-art/air/a4n_95.svg?v=${manifest.air.a4n_95[2]}`
        && /^[0-9a-f]{8}$/.test(manifest.air.a4n_95[2])
        && manifest.path('air', 'a4n_95', true) === null
        && manifest.path('air', 'a4n_95', 'submerged') === null
        && JSON.stringify(manifest.size('air', 'a4n_95', false)) === '[1280,720]'
        && manifest.air.a4n_95[2] !== manifest.air.a2n_90[2]
        && manifest.path('air', 'a5m_96', false) === null
        && !a5mHtml.includes('<img'));
    }
    // F4B-4艦上戦闘機イラスト登録（2026-12-28）: 通常絵のみ・
    // 隣接機種（F3F）へ漏れない
    {
      const f4b = all.find((e) => e.kind === 'air' && e.key === 'f4b_4');
      const f4bHtml = enc.detailHtml(f4b);
      const f3fHtml = enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'f3f'));
      check('兵器イラスト: F4B-4艦上戦闘機は通常絵のみ・隣接機種へ漏れない',
        all.filter((e) => e.key === 'f4b_4').length === 1
        && enc.filterEntries({ query: 'F4B-4艦上戦闘機' })
          .some((e) => e.key === 'f4b_4')
        && f4bHtml.includes('src="assets/weapon-art/air/f4b_4.svg?v=')
        && !f4bHtml.includes('f4b_4_fire.svg')
        && !f4bHtml.includes('f4b_4_submerged.svg')
        && (f4bHtml.match(/<img/g) || []).length === 1
        && f4bHtml.includes('width="1280" height="720"')
        && f4bHtml.includes('class="enc-art enc-art-air"')
        && f4bHtml.includes('alt="F4B-4艦上戦闘機のイラスト"')
        && f4bHtml.includes('1930年代前半の米空母主力複葉艦戦')
        && f4bHtml.includes('ボーイング製の複葉艦上戦闘機F4B系列の後期型')
        && manifest.path('air', 'f4b_4', false)
          === `assets/weapon-art/air/f4b_4.svg?v=${manifest.air.f4b_4[2]}`
        && /^[0-9a-f]{8}$/.test(manifest.air.f4b_4[2])
        && manifest.path('air', 'f4b_4', true) === null
        && manifest.path('air', 'f4b_4', 'submerged') === null
        && JSON.stringify(manifest.size('air', 'f4b_4', false)) === '[1280,720]'
        && manifest.air.f4b_4[2] !== manifest.air.a4n_95[2]
        && manifest.path('air', 'f3f', false) === null
        && !f3fHtml.includes('<img'));
    }
    // フィアットCR.32イラスト登録（2027-01-01）: 中華民国専用区分
    // （他国用の同型区分なし）・通常絵のみ・隣接機種（ホークII）へ
    // 漏れない・識別図譜は案A（allowArt時のみ表示）
    {
      const cr32 = all.find((e) => e.kind === 'air' && e.key === 'cr32_fiat');
      const cr32Html = enc.detailHtml(cr32);
      const hawk2Html = enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'hawk_2'));
      const thHawk2Html = enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'th_hawk_2'));
      const cr32Ident = ryujoUi.buildCatalogEntryArt(
        'air', 'cr32_fiat', 'フィアットCR.32',
        { allowArt: true, fallbackHtml: '' });
      const cr32IdentHidden = ryujoUi.buildCatalogEntryArt(
        'air', 'cr32_fiat', 'フィアットCR.32',
        { allowArt: false, fallbackHtml: '' });
      check('兵器イラスト: フィアットCR.32は通常絵のみ・隣接機種へ漏れない',
        all.filter((e) => e.key === 'cr32_fiat').length === 1
        && JSON.stringify(cr32.owners) === '["CN"]'
        && enc.filterEntries({ query: 'フィアットCR.32' })
          .some((e) => e.key === 'cr32_fiat')
        && cr32Html.includes('src="assets/weapon-art/air/cr32_fiat.svg?v=')
        && !cr32Html.includes('cr32_fiat_fire.svg')
        && !cr32Html.includes('cr32_fiat_submerged.svg')
        && (cr32Html.match(/<img/g) || []).length === 1
        && cr32Html.includes('width="1280" height="720"')
        && cr32Html.includes('class="enc-art enc-art-air"')
        && cr32Html.includes('alt="フィアットCR.32のイラスト"')
        && cr32Html.includes('1934〜36年広東空軍輸入・1936年に中央へ編入')
        && manifest.path('air', 'cr32_fiat', false)
          === `assets/weapon-art/air/cr32_fiat.svg?v=${manifest.air.cr32_fiat[2]}`
        && /^[0-9a-f]{8}$/.test(manifest.air.cr32_fiat[2])
        && manifest.path('air', 'cr32_fiat', true) === null
        && manifest.path('air', 'cr32_fiat', 'submerged') === null
        && JSON.stringify(manifest.size('air', 'cr32_fiat', false)) === '[1280,720]'
        && manifest.air.cr32_fiat[2] !== manifest.air.f4b_4[2]
        && cr32Ident.includes('src="assets/weapon-art/air/cr32_fiat.svg?v=')
        && !cr32IdentHidden.includes('<img')
        && !cr32IdentHidden.includes('cr32_fiat.svg')
        && manifest.path('air', 'hawk_2', false) === null
        && manifest.path('air', 'th_hawk_2', false) === null
        && !hawk2Html.includes('<img')
        && !thHawk2Html.includes('<img')
        && !thHawk2Html.includes('cr32_fiat.svg'));
      // 改竄セーブの原型由来キー（監査2027-01-01）: 識別図譜の正規化と
      // 記録・移行が例外やゴミキーを作らない
      const protoCat = api.ensureIntelCatalog(JSON.parse(
        '{"JP":{"ships":{"constructor":{"lv":3,"notes":["x"]},"__proto__":{"lv":3}}}}'));
      const protoMig = { fleets: [{ owner: 'JP', ships: [{ classKey: 'constructor' }] }],
        intelCatalog: { JP: { ships: { constructor: { lv: 3, notes: [] } } } } };
      api.migrateRemovedShipClasses(protoMig);
      check('識別図譜: 原型由来キーで例外・ゴミキーを作らない',
        protoCat.JP.ships.constructor.lv === 3
        && !Object.hasOwn(protoCat.JP.ships, '__proto__')
        && api.recordCatalogIntel(protoCat, 'JP', 'ships', 'toString', 2, '確認') === true
        && protoCat.JP.ships.toString.lv === 2
        && api.recordCatalogIntel(protoCat, 'JP', 'ships', '__proto__', 3) === false
        && api.recordCatalogIntel(protoCat, 'JP', '__proto__', 'p26probe', 3) === false
        && !Object.hasOwn(Object.prototype, 'p26probe')
        && api.recordCatalogIntel(protoCat, '__proto__', 'ships', 'p26probe', 3) === false
        && protoMig.fleets[0].ships[0].classKey === 'constructor'
        && Object.keys(protoMig.intelCatalog.JP.ships).join() === 'constructor');
    }
    // P-26ピーシューターイラスト登録（2027-01-01）: 米国区分
    // （中華民国用P-26C／モデル281は別区分）・通常絵のみ・
    // 隣接機種（P-26C・P-35）へ漏れない・識別図譜は案A
    {
      const p26 = all.find((e) => e.kind === 'air' && e.key === 'p26');
      const p26Html = enc.detailHtml(p26);
      const p26cHtml = enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'p26_peashooter'));
      const p35Html = enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'p35'));
      const p26Ident = ryujoUi.buildCatalogEntryArt(
        'air', 'p26', 'P-26ピーシューター',
        { allowArt: true, fallbackHtml: '' });
      const p26IdentHidden = ryujoUi.buildCatalogEntryArt(
        'air', 'p26', 'P-26ピーシューター',
        { allowArt: false, fallbackHtml: '' });
      check('兵器イラスト: P-26ピーシューターは通常絵のみ・隣接機種へ漏れない',
        all.filter((e) => e.key === 'p26').length === 1
        && JSON.stringify(p26.owners) === '["US"]'
        && enc.filterEntries({ query: 'P-26ピーシューター' })
          .some((e) => e.key === 'p26')
        && p26Html.includes('src="assets/weapon-art/air/p26.svg?v=')
        && !p26Html.includes('p26_fire.svg')
        && !p26Html.includes('p26_submerged.svg')
        && (p26Html.match(/<img/g) || []).length === 1
        && p26Html.includes('width="1280" height="720"')
        && p26Html.includes('class="enc-art enc-art-air"')
        && p26Html.includes('alt="P-26ピーシューターのイラスト"')
        && p26Html.includes('金属の翼で新しい時代へ踏み出した')
        && manifest.path('air', 'p26', false)
          === `assets/weapon-art/air/p26.svg?v=${manifest.air.p26[2]}`
        && /^[0-9a-f]{8}$/.test(manifest.air.p26[2])
        && manifest.path('air', 'p26', true) === null
        && manifest.path('air', 'p26', 'submerged') === null
        && JSON.stringify(manifest.size('air', 'p26', false)) === '[1280,720]'
        && new Set(Object.values(manifest.air).map((v) => v[2])).size
          === Object.keys(manifest.air).length
        && p26Ident.includes('src="assets/weapon-art/air/p26.svg?v=')
        && !p26IdentHidden.includes('<img')
        && !p26IdentHidden.includes('p26.svg')
        && JSON.stringify(all.find((e) => e.key === 'p26_peashooter').owners) === '["CN"]'
        && JSON.stringify(all.find((e) => e.key === 'p35').owners) === '["US"]'
        && manifest.path('air', 'p26_peashooter', false) === null
        && manifest.path('air', 'p35', false) === null
        && !p26cHtml.includes('<img')
        && !p26cHtml.includes('p26.svg')
        && !p35Html.includes('<img')
        && !p35Html.includes('p26.svg'));
    }
    // P-26年代別イラスト（2027-01-01）: 1940年まで1935年仕様、
    // 1941年以降は現行イラスト。図鑑・識別図譜とも切り替わり、
    // 敵Lv1・Lv2では年代絵も出ない。異常年は通常絵へ倒す
    {
      const p26 = all.find((e) => e.kind === 'air' && e.key === 'p26');
      const era1935 = enc.detailHtml(p26, { year: 1935 });
      const era1940 = enc.detailHtml(p26, { year: 1940 });
      const era1941 = enc.detailHtml(p26, { year: 1941 });
      const eraBad = enc.detailHtml(p26, { year: 'x' });
      const ident1935 = ryujoUi.buildCatalogEntryArt('air', 'p26', 'P-26ピーシューター',
        { allowArt: true, year: 1935, artEraSwitchYear: 1941, fallbackHtml: '' });
      const ident1941 = ryujoUi.buildCatalogEntryArt('air', 'p26', 'P-26ピーシューター',
        { allowArt: true, year: 1941, artEraSwitchYear: 1941, fallbackHtml: '' });
      const identHidden1935 = ryujoUi.buildCatalogEntryArt('air', 'p26', 'P-26ピーシューター',
        { allowArt: false, year: 1935, artEraSwitchYear: 1941, fallbackHtml: '' });
      check('兵器イラスト: P-26は1940年まで1935年仕様・1941年以降は現行イラスト',
        p26.spec.artEraSwitchYear === 1941
        && era1935.includes('src="assets/weapon-art/air/p26_era.svg?v=')
        && era1940.includes('src="assets/weapon-art/air/p26_era.svg?v=')
        && era1941.includes('src="assets/weapon-art/air/p26.svg?v=')
        && !era1941.includes('p26_era.svg')
        && eraBad.includes('src="assets/weapon-art/air/p26.svg?v=')
        && era1935.includes('1940年までは当時の塗装、1941年以降は後の塗装')
        && ident1935.includes('src="assets/weapon-art/air/p26_era.svg?v=')
        && ident1935.includes('登録イラスト（当時の姿）')
        && ident1941.includes('src="assets/weapon-art/air/p26.svg?v=')
        && !identHidden1935.includes('<img')
        && !identHidden1935.includes('p26_era.svg')
        && manifest.normalVariantForYear('air', 'p26', 1940, 1941) === 'era'
        && manifest.normalVariantForYear('air', 'p26', 1941, 1941) === 'normal'
        && manifest.normalVariantForYear('air', 'p26', NaN, 1941) === 'normal'
        && manifest.normalVariantForYear('air', 'p26', null, 1941) === 'normal'
        && manifest.normalVariantForYear('air', 'p26', '', 1941) === 'normal'
        && manifest.normalVariantForYear('air', 'p26', [], 1941) === 'normal'
        && manifest.normalVariantForYear('air', 'p26', true, 1941) === 'normal'
        && manifest.normalVariantForYear('air', 'p26', -5, 1941) === 'normal'
        && manifest.normalVariantForYear('air', 'p26', 1940.5, 1941) === 'normal'
        && manifest.normalVariantForYear('air', 'p26', '1940', 1941) === 'normal'
        && manifest.normalVariantForYear('air', 'p26', 1935, 'x') === 'normal'
        && manifest.normalVariantForYear('air', 'p26', 1935, 1941.5) === 'normal'
        // 年代絵の読み込み失敗時は通常絵へ落とす配線がある
        && era1935.includes('artFallback') && era1935.includes('air/p26.svg?v=')
        && ident1935.includes('artFallback') && ident1935.includes('air/p26.svg?v=')
        // 派生・輸出型へ切替年を継承しない
        && all.find((e) => e.key === 'p26_peashooter').spec.artEraSwitchYear === undefined
        // 年未指定の図鑑詳細は前回表示年を引き継がず通常絵
        && enc.detailHtml(p26).includes('src="assets/weapon-art/air/p26.svg?v=')
        && manifest.path('air', 'p26', 'era')
          === `assets/weapon-art/air/p26_era.svg?v=${manifest.airEra.p26[2]}`
        && JSON.stringify(manifest.size('air', 'p26', 'era')) === '[1280,720]');
    }
    // 九五式水上偵察機イラスト登録（2026-12-25）: 通常絵のみ・単フロート文面・未登録機はフォールバック
    {
      const e8n = all.find((e) => e.kind === 'air' && e.key === 'e7k_95');
      const e8nHtml = enc.detailHtml(e8n);
      const alfHtml = enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'alf_94'));
      check('兵器イラスト: 九五式水上偵察機は通常絵のみ・単フロート文面・未登録機はフォールバック',
        e8nHtml.includes('src="assets/weapon-art/air/e7k_95.svg?v=')
        && (e8nHtml.match(/<img/g) || []).length === 1
        && e8nHtml.includes('width="1280" height="720"')
        && e8nHtml.includes('複葉・単フロート水偵・戦艦/巡洋艦搭載')
        && !e8nHtml.includes('E8N')
        && e8nHtml.includes('双フロートの九四式水上偵察機とは姿が異なる')
        && manifest.path('air', 'e7k_95', false).startsWith('assets/weapon-art/air/e7k_95.svg?v=')
        && manifest.path('air', 'e7k_95', true) === null
        && JSON.stringify(manifest.size('air', 'e7k_95', false)) === '[1280,720]'
        && !alfHtml.includes('<img'));
    }
    // 金剛型第一次改装イラスト登録（2026-12-26）: 図鑑は通常絵のみ、
    // 艦艇詳細は火災あり・大破で火災絵。第二次改装後・1944年
    // （対空強化）は別艦級で別絵を登録済み。第一次改装絵が
    // 他時期へ漏れないことと
    // 3時期の表示名も固定する
    {
      const kongo1935 = all.find((e) => e.kind === 'ship' && e.key === 'kongo_1935_bb');
      const kongo1935Html = enc.detailHtml(kongo1935);
      const kongoLaterHtml = ['kongo_bb', 'kongo_1944_bb']
        .map((k) => enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === k)));
      const mkKongo1935 = (hp, fire = 0) => ({ classKey: 'kongo_1935_bb',
        parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
      const kongoLayout = kongo1935.spec.layout || 'bb';
      const kongoCalm = ryujoUi.buildShipDetailArt(kongoLayout, mkKongo1935(100),
        '金剛型戦艦（第一次改装後）');
      const kongoHit = ryujoUi.buildShipDetailArt(kongoLayout, mkKongo1935(85),
        '金剛型戦艦（第一次改装後）');
      const kongoBurning = ryujoUi.buildShipDetailArt(kongoLayout, mkKongo1935(100, 1),
        '金剛型戦艦（第一次改装後）');
      const kongoHeavy = ryujoUi.buildShipDetailArt(kongoLayout, mkKongo1935(40),
        '金剛型戦艦（第一次改装後）');
      const kongoCatalog = ryujoUi.buildShipCatalogArt(kongoLayout, 'kongo_1935_bb',
        '金剛型戦艦（第一次改装後）');
      check('兵器イラスト: 金剛型（第一次改装後）は図鑑で通常絵のみ・後期型へ漏れない・3時期の表示名',
        shipClasses.kongo_1935_bb.name === '金剛型戦艦（第一次改装後）'
        && shipClasses.kongo_bb.name === '金剛型高速戦艦（第二次改装後）'
        && shipClasses.kongo_1944_bb.name === '金剛型高速戦艦（対空強化）'
        && !shipClasses.kongo_1935_bb.artRefitMod
        && !shipClasses.kongo_bb.artRefitMod
        && !shipClasses.kongo_1944_bb.artRefitMod
        && kongo1935Html.includes('src="assets/weapon-art/ship/kongo_1935_bb.svg?v=')
        && !kongo1935Html.includes('kongo_1935_bb_fire.svg')
        && kongo1935Html.includes('36cm連装砲×4基(8門)')
        && kongo1935Html.includes('width="1280" height="480"')
        && kongo1935Html.includes('alt="金剛型戦艦（第一次改装後）のイラスト"')
        && (kongo1935Html.match(/<img/g) || []).length === 1
        && manifest.path('ship', 'kongo_1935_bb', false)
          === `assets/weapon-art/ship/kongo_1935_bb.svg?v=${manifest.ship.kongo_1935_bb[2]}`
        && manifest.path('ship', 'kongo_1935_bb', true)
          === `assets/weapon-art/ship/kongo_1935_bb_fire.svg?v=${manifest.shipFire.kongo_1935_bb[2]}`
        && JSON.stringify(manifest.size('ship', 'kongo_1935_bb', false)) === '[1280,480]'
        && JSON.stringify(manifest.size('ship', 'kongo_1935_bb', true)) === '[1280,480]'
        && manifest.ship.kongo_1935_bb[2] !== manifest.shipFire.kongo_1935_bb[2]
        && manifest.ship.kongo_bb && manifest.shipFire.kongo_bb
        && manifest.ship.kongo_1935_bb[2] !== manifest.ship.kongo_bb[2]
        && manifest.shipFire.kongo_1935_bb[2] !== manifest.shipFire.kongo_bb[2]
        && manifest.ship.kongo_1944_bb && manifest.shipFire.kongo_1944_bb
        && manifest.ship.kongo_1935_bb[2] !== manifest.ship.kongo_1944_bb[2]
        && manifest.shipFire.kongo_1935_bb[2] !== manifest.shipFire.kongo_1944_bb[2]
        && kongoLaterHtml.every((html) => !html.includes('kongo_1935_bb'))
        && kongoCalm.includes('src="assets/weapon-art/ship/kongo_1935_bb.svg?v=')
        && kongoHit.includes('src="assets/weapon-art/ship/kongo_1935_bb.svg?v=')
        && kongoBurning.includes('src="assets/weapon-art/ship/kongo_1935_bb_fire.svg?v=')
        && kongoHeavy.includes('src="assets/weapon-art/ship/kongo_1935_bb_fire.svg?v=')
        && kongoBurning.includes('alt="金剛型戦艦（第一次改装後）のイラスト（火災・大破）"')
        && kongoBurning.includes('dataset.artFallback')
        && kongoBurning.includes("this.src='assets/weapon-art/ship/kongo_1935_bb.svg?v=")
        && !kongoCatalog.includes('<img') && kongoCatalog.includes('<svg'));
    }
    // 金剛型第二次改装イラスト登録（2026-12-26）: 図鑑は通常絵のみ、
    // 艦艇詳細は火災あり・大破で火災絵。第一次改装・1944年対空強化へ
    // 漏れないこと（1944年も別絵を登録済み）
    {
      const kongoRefit2 = all.find((e) => e.kind === 'ship' && e.key === 'kongo_bb');
      const kongoRefit2Html = enc.detailHtml(kongoRefit2);
      const kongoOtherHtml = ['kongo_1935_bb', 'kongo_1944_bb']
        .map((k) => enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === k)));
      const mkKongoRefit2 = (hp, fire = 0) => ({ classKey: 'kongo_bb',
        parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
      const kongoRefit2Layout = kongoRefit2.spec.layout || 'bb';
      const kongoRefit2Calm = ryujoUi.buildShipDetailArt(kongoRefit2Layout,
        mkKongoRefit2(100), '金剛型高速戦艦（第二次改装後）');
      const kongoRefit2Hit = ryujoUi.buildShipDetailArt(kongoRefit2Layout,
        mkKongoRefit2(85), '金剛型高速戦艦（第二次改装後）');
      const kongoRefit2Burning = ryujoUi.buildShipDetailArt(kongoRefit2Layout,
        mkKongoRefit2(100, 1), '金剛型高速戦艦（第二次改装後）');
      const kongoRefit2Heavy = ryujoUi.buildShipDetailArt(kongoRefit2Layout,
        mkKongoRefit2(40), '金剛型高速戦艦（第二次改装後）');
      const kongoRefit2Catalog = ryujoUi.buildShipCatalogArt(kongoRefit2Layout,
        'kongo_bb', '金剛型高速戦艦（第二次改装後）');
      check('兵器イラスト: 金剛型（第二次改装後）は図鑑で通常絵のみ・他時期へ漏れない',
        shipClasses.kongo_bb.name === '金剛型高速戦艦（第二次改装後）'
        && !shipClasses.kongo_bb.artRefitMod
        && kongoRefit2Html.includes('src="assets/weapon-art/ship/kongo_bb.svg?v=')
        && !kongoRefit2Html.includes('kongo_bb_fire.svg')
        && !kongoRefit2Html.includes('kongo_1935_bb')
        && kongoRefit2Html.includes('36cm連装砲×4基(8門)')
        && kongoRefit2Html.includes('15cm単装副砲×14')
        && kongoRefit2Html.includes('12.7cm連装高角砲×4基(8門)')
        && kongoRefit2Html.includes('width="1280" height="480"')
        && kongoRefit2Html.includes('alt="金剛型高速戦艦（第二次改装後）のイラスト"')
        && (kongoRefit2Html.match(/<img/g) || []).length === 1
        && manifest.path('ship', 'kongo_bb', false)
          === `assets/weapon-art/ship/kongo_bb.svg?v=${manifest.ship.kongo_bb[2]}`
        && manifest.path('ship', 'kongo_bb', true)
          === `assets/weapon-art/ship/kongo_bb_fire.svg?v=${manifest.shipFire.kongo_bb[2]}`
        && JSON.stringify(manifest.size('ship', 'kongo_bb', false)) === '[1280,480]'
        && JSON.stringify(manifest.size('ship', 'kongo_bb', true)) === '[1280,480]'
        && manifest.ship.kongo_bb[2] !== manifest.shipFire.kongo_bb[2]
        && manifest.ship.kongo_bb[2] !== manifest.ship.kongo_1935_bb[2]
        && manifest.shipFire.kongo_bb[2] !== manifest.shipFire.kongo_1935_bb[2]
        && manifest.ship.kongo_1944_bb && manifest.shipFire.kongo_1944_bb
        && manifest.ship.kongo_bb[2] !== manifest.ship.kongo_1944_bb[2]
        && manifest.shipFire.kongo_bb[2] !== manifest.shipFire.kongo_1944_bb[2]
        && kongoOtherHtml.every((html) => !html.includes('ship/kongo_bb.svg')
          && !html.includes('ship/kongo_bb_fire.svg'))
        && kongoRefit2Calm.includes('src="assets/weapon-art/ship/kongo_bb.svg?v=')
        && kongoRefit2Hit.includes('src="assets/weapon-art/ship/kongo_bb.svg?v=')
        && kongoRefit2Burning.includes('src="assets/weapon-art/ship/kongo_bb_fire.svg?v=')
        && kongoRefit2Heavy.includes('src="assets/weapon-art/ship/kongo_bb_fire.svg?v=')
        && kongoRefit2Burning.includes('alt="金剛型高速戦艦（第二次改装後）のイラスト（火災・大破）"')
        && kongoRefit2Burning.includes('dataset.artFallback')
        && kongoRefit2Burning.includes("this.src='assets/weapon-art/ship/kongo_bb.svg?v=")
        && !kongoRefit2Catalog.includes('<img') && kongoRefit2Catalog.includes('<svg'));
    }
    // 金剛型1944年対空強化イラスト登録（2026-12-26）: 図鑑は通常絵のみ、
    // 艦艇詳細は火災あり・大破で火災絵。第一次・第二次改装へ漏れない
    {
      const kongo1944 = all.find((e) => e.kind === 'ship' && e.key === 'kongo_1944_bb');
      const kongo1944Html = enc.detailHtml(kongo1944);
      const kongoEarlierHtml = ['kongo_1935_bb', 'kongo_bb']
        .map((k) => enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === k)));
      const mkKongo1944 = (hp, fire = 0) => ({ classKey: 'kongo_1944_bb',
        parts: Array.from({ length: 10 }, () => ({ hp, fire, flood: 0 })) });
      const kongo1944Layout = kongo1944.spec.layout || 'bb';
      const kongo1944Calm = ryujoUi.buildShipDetailArt(kongo1944Layout,
        mkKongo1944(100), '金剛型高速戦艦（対空強化）');
      const kongo1944Hit = ryujoUi.buildShipDetailArt(kongo1944Layout,
        mkKongo1944(85), '金剛型高速戦艦（対空強化）');
      const kongo1944Burning = ryujoUi.buildShipDetailArt(kongo1944Layout,
        mkKongo1944(100, 1), '金剛型高速戦艦（対空強化）');
      const kongo1944Heavy = ryujoUi.buildShipDetailArt(kongo1944Layout,
        mkKongo1944(40), '金剛型高速戦艦（対空強化）');
      const kongo1944Catalog = ryujoUi.buildShipCatalogArt(kongo1944Layout,
        'kongo_1944_bb', '金剛型高速戦艦（対空強化）');
      check('兵器イラスト: 金剛型（対空強化）は図鑑で通常絵のみ・他時期へ漏れない',
        shipClasses.kongo_1944_bb.name === '金剛型高速戦艦（対空強化）'
        && !shipClasses.kongo_1944_bb.artRefitMod
        && kongo1944Html.includes('src="assets/weapon-art/ship/kongo_1944_bb.svg?v=')
        && !kongo1944Html.includes('kongo_1944_bb_fire.svg')
        && kongo1944Html.includes('36cm連装砲×4基(8門)')
        && kongo1944Html.includes('15cm単装副砲×8')
        && kongo1944Html.includes('12.7cm連装高角砲×6基(12門)')
        && kongo1944Html.includes('25mm機銃群')
        && kongo1944Html.includes('width="1280" height="480"')
        && kongo1944Html.includes('alt="金剛型高速戦艦（対空強化）のイラスト"')
        && (kongo1944Html.match(/<img/g) || []).length === 1
        && manifest.path('ship', 'kongo_1944_bb', false)
          === `assets/weapon-art/ship/kongo_1944_bb.svg?v=${manifest.ship.kongo_1944_bb[2]}`
        && manifest.path('ship', 'kongo_1944_bb', true)
          === `assets/weapon-art/ship/kongo_1944_bb_fire.svg?v=${manifest.shipFire.kongo_1944_bb[2]}`
        && JSON.stringify(manifest.size('ship', 'kongo_1944_bb', false)) === '[1280,480]'
        && JSON.stringify(manifest.size('ship', 'kongo_1944_bb', true)) === '[1280,480]'
        && manifest.ship.kongo_1944_bb[2] !== manifest.shipFire.kongo_1944_bb[2]
        && manifest.ship.kongo_1944_bb[2] !== manifest.ship.kongo_1935_bb[2]
        && manifest.ship.kongo_1944_bb[2] !== manifest.ship.kongo_bb[2]
        && manifest.shipFire.kongo_1944_bb[2] !== manifest.shipFire.kongo_1935_bb[2]
        && manifest.shipFire.kongo_1944_bb[2] !== manifest.shipFire.kongo_bb[2]
        && kongoEarlierHtml.every((html) => !html.includes('kongo_1944_bb'))
        && kongo1944Calm.includes('src="assets/weapon-art/ship/kongo_1944_bb.svg?v=')
        && kongo1944Hit.includes('src="assets/weapon-art/ship/kongo_1944_bb.svg?v=')
        && kongo1944Burning.includes('src="assets/weapon-art/ship/kongo_1944_bb_fire.svg?v=')
        && kongo1944Heavy.includes('src="assets/weapon-art/ship/kongo_1944_bb_fire.svg?v=')
        && kongo1944Burning.includes('alt="金剛型高速戦艦（対空強化）のイラスト（火災・大破）"')
        && kongo1944Burning.includes('dataset.artFallback')
        && kongo1944Burning.includes("this.src='assets/weapon-art/ship/kongo_1944_bb.svg?v=")
        && !kongo1944Catalog.includes('<img') && kongo1944Catalog.includes('<svg'));
    }
    // 型式コード併記41件の削除（2026-12-25）: 名称・詳細にコードを出さず、
    // 図鑑検索でだけ型式コードから引ける（表示しない検索用エイリアス）
    {
      const codeKeys = ['seiran_m6a', 'f1m2_pete', 'a7m_reppu', 'b7a_ryusei', 'c6n_saiun',
        'p1y_ginga', 'd3a_96', 'd4y_1', 'b6n_2', 'd4y2_saiun2', 'n1k1_kyofu', 'n1k2_shiden',
        'n1k2_shidenkai', 'j2m_raiden', 'ki102', 'ki51', 'l2d', 'ki56', 'd4y_2', 'd4y_3',
        'd4y_4', 'b6n_1', 'h6k5', 'h8k2_12', 'f1m1', 'n1k3_j', 'j2m2_11', 'j2m5_33',
        'ki36', 'ki30', 'ki32', 'ki15', 'ki57', 'ki54', 'e15k', 'c6n2', 'b7a1', 'p1y2',
        'ki102_b', 'a7m1', 'g5n'];
      const codeEntries = codeKeys.map((k) => all.find((e) => e.kind === 'air' && e.key === k));
      const airNames = all.filter((e) => e.kind === 'air').map((e) => e.name);
      check('型式コード併記削除: 41件の名称・詳細にコードなし・名称重複なし・検索では引ける',
        codeEntries.every((e) => e && e.searchAlias && !e.name.includes('（' + e.searchAlias + '）')
          && !enc.detailHtml(e).includes(e.searchAlias))
        && new Set(airNames).size === airNames.length
        && enc.filterEntries({ query: 'M6A1' })[0]?.key === 'seiran_m6a'
        && enc.filterEntries({ query: 'ki-51' })[0]?.key === 'ki51'
        && enc.filterEntries({ query: 'Ki-102a' })[0]?.key === 'ki102_b'
        && enc.filterEntries({ query: 'D4Y1' })[0]?.key === 'd4y_1');
    }
    check('加賀監査: 龍驤時期・蒼龍電探・加賀常用72・ハッシュ相異なる・WebP原本一致',
      shipClasses.ryujo_cv.catalogYear === 1936
      && shipClasses.ryujo_1935_cv.note.includes('1934年の復原性改善後')
      && !shipClasses.ryujo_1935_cv.note.includes('竣工時')
      && shipClasses.soryu_cv.airRadarNm === 0
      && shipClasses.hiyo_cv.airRadarNm === 40
      && shipClasses.kaga_cv.airCap === 72
      && new Set(allHashes).size === allHashes.length
      && webpMatches
      // 改装後加賀監査: 25mm機銃の年代注記・土佐型代替の経緯・単艦明記、
      // 龍驤は常用36機基準、瑞鳳・大鷹の電探早出し是正（千歳型軽空母1944は維持）、
      // 飛鷹の機銃は竣工時8基
      && shipClasses.kaga_cv.armament.mg.includes('1940年に4基増設し15基30挺')
      && kagaCvHtml.includes('土佐型戦艦')
      && kagaCvHtml.includes('1934年6月〜1935年6月の大改装')
      && shipClasses.kaga_cv.note.includes('（単艦）')
      && shipClasses.akagi_cv.note.includes('（単艦）')
      && enc.detailHtml(all.find((e) => e.kind === 'ship' && e.key === 'ryujo_cv'))
        .includes('常用36機・補用込み約48機')
      && shipClasses.zuiho_cvl.airRadarNm === 0
      && shipClasses.taiyo_cve.airRadarNm === 0
      && shipClasses.chitose_cvl.airRadarNm === 35
      && shipClasses.hiyo_cv.armament.mg.includes('25mm三連装機銃×8基'));

    // 生成ツール異常系CI回帰: 一時複製で実行し、異常登録を弾いて
    // manifest・SVGを書き換えないことを確認する（CIは生成ツールを直接走らせない）。
    {
      const os = require('os');
      const { spawnSync } = require('child_process');
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pws-weapon-art-'));
      const copyRel = (rel) => {
        const src = path.join(root, rel);
        const dst = path.join(tmp, rel);
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.cpSync(src, dst, { recursive: true });
      };
      let generatorOk = false;
      let generatorDetail = '';
      try {
        ['tools/build-weapon-art-manifest.js', 'game/rng.js', 'game/constants.js', 'data/ships.js',
          'data/ships-jp.js', 'data/ships-allies.js', 'data/aircraft.js', 'data/ground.js',
          'assets/weapon-art', 'ui/weapon-art-manifest.js'].forEach(copyRel);
        const manifestFile = path.join(tmp, 'ui/weapon-art-manifest.js');
        const manifestBefore = fs.readFileSync(manifestFile);
        const runTool = (args = []) => spawnSync(process.execPath,
          [path.join(tmp, 'tools/build-weapon-art-manifest.js'), ...args],
          { cwd: tmp, encoding: 'utf8' });
        const artBytes = (kind, key) => {
          const webp = path.join(tmp, 'assets/weapon-art', kind, `${key}.webp`);
          if (fs.existsSync(webp)) return fs.readFileSync(webp);
          const svg = fs.readFileSync(path.join(tmp, 'assets/weapon-art', kind, `${key}.svg`), 'utf8');
          return Buffer.from(svg.match(/base64,([A-Za-z0-9+/=]+)"/)[1], 'base64');
        };
        const a2nBytes = artBytes('air', 'a2n_90');
        const cases = [];
        const addCase = (name, rel, bytes) => cases.push([name, rel, bytes]);
        addCase('航空機fire', 'assets/weapon-art/air/a2n_90_fire.webp', a2nBytes);
        addCase('航空機submerged', 'assets/weapon-art/air/a2n_90_submerged.webp', a2nBytes);
        addCase('陸上fire', 'assets/weapon-art/ground/jp_14cm_coastal_fire.webp',
          artBytes('ground', 'jp_14cm_coastal'));
        addCase('同一画像の別キー', 'assets/weapon-art/air/a5m_96.webp', a2nBytes);
        addCase('カタログ外キー', 'assets/weapon-art/air/unknown_air.webp', a2nBytes);
        addCase('孤立ファイル', 'assets/weapon-art/air/orphan.png', Buffer.from('not webp'));
        const wrongSize = Buffer.from(a2nBytes);
        wrongSize.writeUInt16LE(1279, 26); // VP8フレーム幅だけ1279へ偽装
        addCase('航空機寸法違い', 'assets/weapon-art/air/a2n_90.webp', wrongSize);
        // VP8Xアニメーション＋EXIFフラグ付きラッパー（静止画前提を強制する）
        const frameChunk = a2nBytes.subarray(12);
        const vp8xPayload = Buffer.alloc(10);
        vp8xPayload[0] = 0x0e; // animation + EXIF + XMP
        vp8xPayload.writeUIntLE(1279, 4, 3);
        vp8xPayload.writeUIntLE(719, 7, 3);
        const vp8xChunk = Buffer.alloc(18);
        vp8xChunk.write('VP8X', 0, 'ascii');
        vp8xChunk.writeUInt32LE(10, 4);
        vp8xPayload.copy(vp8xChunk, 8);
        const animated = Buffer.concat([
          Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), vp8xChunk, frameChunk]);
        animated.writeUInt32LE(animated.length - 8, 4);
        addCase('アニメーション・メタデータ', 'assets/weapon-art/air/a2n_90.webp', animated);

        const positive = runTool();
        const failures = [];
        if (positive.status !== 0 || !fs.readFileSync(manifestFile).equals(manifestBefore)) {
          failures.push(`正常系:${positive.status}:${positive.stderr || positive.stdout}`);
        }
        cases.forEach(([name, rel, bytes]) => {
          const file = path.join(tmp, rel);
          const existed = fs.existsSync(file);
          const before = existed ? fs.readFileSync(file) : null;
          const svgFile = rel.endsWith('.webp') ? file.replace(/\.webp$/, '.svg') : null;
          const svgExisted = Boolean(svgFile && fs.existsSync(svgFile));
          const svgBefore = svgExisted ? fs.readFileSync(svgFile) : null;
          try {
            fs.writeFileSync(file, bytes);
            const result = runTool();
            const svgAfter = svgFile && fs.existsSync(svgFile) ? fs.readFileSync(svgFile) : null;
            const svgUnchanged = svgExisted
              ? Boolean(svgAfter && svgAfter.equals(svgBefore)) : svgAfter === null;
            if (result.status === 0 || !fs.readFileSync(manifestFile).equals(manifestBefore)
              || !svgUnchanged) failures.push(name);
          } finally {
            if (existed) fs.writeFileSync(file, before); else fs.rmSync(file, { force: true });
            if (svgFile && svgExisted) fs.writeFileSync(svgFile, svgBefore);
            else if (svgFile) fs.rmSync(svgFile, { force: true });
          }
        });
        // 間宮監査（2026-12-24）: artRefitMod が実在しない改装キー／
        // その艦級の改装候補にない改装だと、改装後絵へ永遠に
        // 切り替わらないため生成ツールが弾くこと。
        // 初春型監査（2027-01-02）: 先頭一致置換だと初春型追加後に
        // 間宮を対象にしなくなるため、艦級ごとの文脈で置換し両方を試す。
        const jpFile = path.join(tmp, 'data/ships-jp.js');
        const jpBefore = fs.readFileSync(jpFile, 'utf8');
        for (const [name, anchor, bogus] of [
          ['間宮artRefitMod実在しない改装', "supplySaveMul: 0.75, artRefitMod: 'aa_1944'", 'aa_9999'],
          ['間宮artRefitMod改装候補外', "supplySaveMul: 0.75, artRefitMod: 'aa_1944'", 'aa_1943'],
          ['初春artRefitMod実在しない改装', "name: '初春型駆逐艦', artRefitMod: 'aa_1944'", 'aa_9999'],
          ['初春artRefitMod改装候補外', "name: '初春型駆逐艦', artRefitMod: 'aa_1944'", 'aa_1943']]) {
          try {
            if (!jpBefore.includes(anchor)) { failures.push(`${name}:置換対象なし`); continue; }
            fs.writeFileSync(jpFile,
              jpBefore.replace(anchor, anchor.replace("'aa_1944'", `'${bogus}'`)));
            const result = runTool();
            if (result.status === 0
              || !fs.readFileSync(manifestFile).equals(manifestBefore)) failures.push(name);
          } finally {
            fs.writeFileSync(jpFile, jpBefore);
          }
        }
        // 保守性・軽量化（2026-12-27）: --check は書き込まず検証のみで、
        // 生成物が一致していれば成功・陳腐化していれば失敗する。
        const checkRun = runTool(['--check']);
        if (checkRun.status !== 0
          || !fs.readFileSync(manifestFile).equals(manifestBefore)) failures.push('--check正常系');
        const staleSvg = path.join(tmp, 'assets/weapon-art/air/a2n_90.svg');
        const staleBefore = fs.readFileSync(staleSvg);
        try {
          fs.writeFileSync(staleSvg, Buffer.concat([staleBefore, Buffer.from(' ')]));
          const staleRun = runTool(['--check']);
          if (staleRun.status === 0) failures.push('--check陳腐化検知');
          if (!fs.readFileSync(staleSvg).equals(Buffer.concat([staleBefore, Buffer.from(' ')]))) {
            failures.push('--check書き込みなし');
          }
        } finally {
          fs.writeFileSync(staleSvg, staleBefore);
        }
        if (runTool(['--bogus']).status === 0) failures.push('不明引数');
        generatorOk = failures.length === 0;
        generatorDetail = failures.join(',');
      } catch (e) {
        generatorDetail = e.stack;
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
      check('兵器イラスト: 生成ツール異常系を弾きmanifest・SVGを書き換えない',
        generatorOk, generatorDetail);
    }
  }
  const stratHtml2 = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8');
  const idxHtml2 = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  check('兵器図鑑: トップメニューと両画面に入口・モーダルがある',
    stratHtml2.includes('id="tab-menu-encyclopedia"') && stratHtml2.includes('id="btn-open-encyclopedia"')
    && stratHtml2.includes('id="encyclopedia-modal"') && idxHtml2.includes('id="encyclopedia-btn"')
    && idxHtml2.includes('id="encyclopedia-modal"')
    && !stratHtml2.includes('読むだけの説明') && !idxHtml2.includes('読むだけの説明'));
} catch (e) { check('兵器図鑑回帰', false, e.stack); }

};
