'use strict';
// スモークテスト分割: extra セクション（tools/smoke-test.js が子プロセスで並行実行する）
module.exports = async function run(ctx) {
  const { check, root, fs, path, vm, api, world, loadOrder, apiOverwrites } = ctx;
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
  check('兵器図鑑: 艦艇428・航空機408・陸上装備368の全1204件を収録',
    all.length === 1204 && byKind('ship') === 428 && byKind('air') === 408 && byKind('ground') === 368,
    `total=${all.length} ship=${byKind('ship')} air=${byKind('air')} ground=${byKind('ground')}`);
  check('兵器図鑑: 全件に解説とゲームでの働きがある',
    all.every((e) => e.name && e.desc && e.commentary && e.categoryLabel));
  const episodes = globalThis.SolomonWeaponEpisodes || {};
  const epKeys = Object.keys(episodes);
  check('兵器図鑑: 史実エピソード全1204件で全キーが実在兵器',
    epKeys.length === 1204 && epKeys.every((k) => all.some((e) => e.key === k))
    && all.filter((e) => e.episode).length === epKeys.length, `episodes=${epKeys.length}`);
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
  // 種別ドロップダウンの並び（2026-12-21）: 大分類の見出し＋役割順。
  // 全33種別が重複・欠落なく一度ずつ出て、見出し順と小見出しが意図どおり。
  {
    const groupLabels = (kind) => enc.categoryGroups(kind).map((g) => g.label);
    const flatCats = (kind) => enc.categoryGroups(kind).flatMap((g) => g.options.map(([v]) => v));
    const allCats = flatCats('all');
    check('兵器図鑑: 種別は大分類見出し＋役割順で全33種別が一度ずつ出る',
      JSON.stringify(groupLabels('all')) === JSON.stringify(['艦艇（428件）', '航空機（408件）', '陸上装備（368件）'])
      && allCats.length === 33 && new Set(allCats).size === 33
      && JSON.stringify(allCats) === JSON.stringify([
        'CV', 'CVL', 'CVE', 'BB', 'CA', 'CL', 'DD', 'DE', 'SS', 'PB',
        'CS', 'AV', 'AS', 'AR', 'AO', 'AF', 'AMC', 'APD', 'LSV', 'TP',
        'fighter', 'diveBomber', 'torpedoBomber', 'levelBomber', 'recon',
        'armor', 'artillery', 'coastalArtillery', 'antiAir', 'infantryWeapon',
        'landingCraft', 'heavyMachinery', 'logistics'])
      && JSON.stringify(groupLabels('ship')) === JSON.stringify(['主力艦', '駆逐・護衛・潜水', '補助・輸送'])
      && JSON.stringify(flatCats('ship')) === JSON.stringify(allCats.slice(0, 20))
      && JSON.stringify(groupLabels('air')) === JSON.stringify([null])
      && JSON.stringify(groupLabels('ground')) === JSON.stringify(['戦闘装備', '上陸・支援'])
      && JSON.stringify(flatCats('ground')) === JSON.stringify(allCats.slice(25)));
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
      && allSelect.includes('<optgroup label="艦艇（428件）">')
      && allSelect.includes('<optgroup label="航空機（408件）">')
      && allSelect.includes('<optgroup label="陸上装備（368件）">')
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
    encHtml.includes('<svg') && encHtml.includes('大和型') && encHtml.includes('ゲームでの働き'));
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
      && cn152Html.includes('呉淞・江陰・虎門要塞の沿岸砲')
      && !cn203Html.includes('<img')
      && manifest.path('ground', 'cn_203mm_coastal', false) === null);
    // 四五式15cm加農砲の監査回帰: 八九式15cm加農砲（野戦重砲）と混同せず、
    // 図鑑の定型文が沿岸砲を対戦車・攻勢支援と誤述しないこと。
    // 1943年は島嶼要塞化技術による生産解禁年で、制式年1912年と分けて表示する。
    const type89Html = enc.detailHtml(all.find((e) => e.kind === 'ground' && e.key === 'type89_150mm'));
    check('兵器イラスト: 四五式15cm加農砲と八九式15cm加農砲を混同しない',
      coastal15Html.includes('四五式15cm加農砲（要塞砲）')
      && coastal15Html.includes('1912年制式の50口径重沿岸砲')
      && coastal15Html.includes('八九式15cm加農砲とは別物')
      && coastal15Html.includes('改造固定式では仰角43度・約22.6km')
      && coastal15Html.includes('建造・生産解禁年（ゲーム内）')
      && coastal15Html.includes('1943年')
      && !coastal15Html.includes('機甲部隊の天敵')
      && !coastal15Html.includes('攻勢の火力支援')
      && coastal15Html.includes('沿岸砲として、接近する敵艦隊へ重い一撃を与えます')
      && type89Html.includes('八九式15cm加農砲')
      && !type89Html.includes('<img')
      && manifest.path('ground', 'type89_150mm', false) === null);
    // 陸上装備初登録の監査回帰: イラスト注記は出さない（wikiへ移設）、
    // imgは本来の縦横比を予約する寸法属性付き、manifest.sizeは未登録・火災絵でnull
    const airEntry = all.find((e) => e.kind === 'air' && e.key === 'a5m_96');
    const origPath = manifest.path; const origSize = manifest.size;
    let airArtHtml = '';
    try {
      manifest.path = (kind, key, fire) => (kind === 'air' && !fire
        ? 'assets/weapon-art/ground/jp_14cm_coastal.svg' : origPath(kind, key, fire));
      manifest.size = (kind, key, fire) => (kind === 'air' && !fire
        ? [1280, 720] : origSize(kind, key, fire));
      airArtHtml = enc.detailHtml(airEntry);
    } finally { manifest.path = origPath; manifest.size = origSize; }
    check('兵器イラスト: 注記は出さず寸法属性が本来の縦横比を予約する',
      !coastalHtml.includes('イラストは姿の一例です')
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
    const diskKeys = { ship: [], shipFire: [], shipSubmerged: [], air: [], ground: [] };
    ['ship', 'air', 'ground'].forEach((kind) => {
      const dir = path.join(root, 'assets', 'weapon-art', kind);
      (fs.existsSync(dir) ? fs.readdirSync(dir) : []).forEach((name) => {
        if (!name.endsWith('.svg')) return;
        const key = name.slice(0, -4);
        if (key.endsWith('_submerged')) diskKeys.shipSubmerged.push(key.slice(0, -'_submerged'.length));
        else if (key.endsWith('_fire')) diskKeys.shipFire.push(key.slice(0, -5));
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
      && sameSet(diskKeys.air, Object.keys(manifest.air))
      && sameSet(diskKeys.ground, Object.keys(manifest.ground))
      && diskKeys.shipFire.every((k) => diskKeys.ship.includes(k))
      && diskKeys.shipSubmerged.every((k) => diskKeys.ship.includes(k)
        && catalogOf.ship[k]?.role === 'SS')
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
      }));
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
      && asahiHtml.includes('工作艦 朝日（旧式戦艦改造・追加建造不可）')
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
      && kamikawaHtml.includes('川崎汽船の高速貨物船「川型」')
      && kamikawaHtml.includes('1937年に竣工・徴用')
      && kamikawaHtml.includes('1941年の改装で射出機1基と水上機12機')
      && kamikawaHtml.includes('1937〜1942年')
      && kamikawaEntry.spec.airCap === 12 && kamikawaHtml.includes('12機まで搭載')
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
      && riverCls.ataka_gunboat.note.includes('826ロングトン')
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
    const type91NeighborHtml = ['ki10_95', 'a4n_95']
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
    // 火災絵・潜行絵なし、九三式双発軽爆撃機・九七式軽爆撃機へ漏れない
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
      && manifest.path('air', 'ki2_93_twinlight', false) === null
      && manifest.path('air', 'ki30', false) === null
      && !enc.detailHtml(all.find((e) => e.kind === 'air' && e.key === 'ki2_93_twinlight'))
        .includes('<img')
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
      && b2mHtml.includes('複葉三座艦攻・7.7mm機銃2挺・魚雷または800kg爆弾搭載')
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
      && type93CarHtml.includes('海軍陸戦隊用装甲車')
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
      groundTypes93.type93_armored_car.note.includes('ヴィッカース重機関銃1挺')
      && groundTypes93.type93_armored_car.note.includes('十一年式軽機関銃4挺')
      && groundTypes93.type93_armored_car.note.includes('砲は無く')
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
      && groundTypesCav.jp_cavalry.note.includes('約950名')
      && jpCavalryHtml.includes('軍刀・騎兵銃と軽・重機関銃')
      && groundTypesCav.jp_cavalry.softAttack > groundTypesCav.cn_cavalry.softAttack
      && groundTypesCav.cn_cavalry.softAttack > groundTypesCav.ccp_cavalry.softAttack
      && groundTypesCav.jp_cavalry.speedMul > groundTypesCav.cn_cavalry.speedMul
      && groundTypesCav.cn_cavalry.note.includes('小銃・機関銃・軽砲')
      && groundTypesCav.ccp_cavalry.note.includes('小銃中心で重火器は乏しい')
      && episodes.jp_cavalry.includes('約950名')
      && episodes.jp_cavalry.includes('騎兵3個中隊と機関銃中隊')
      && episodes.jp_cavalry.includes('1941年に騎兵科は戦車兵と統合')
      && !episodes.jp_cavalry.includes('役割は次第に縮小した'));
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
      airTypes.b2m_89.traitLabel.includes('7.7mm機銃2挺')
      && airTypes.b2m_89.traitLabel.includes('800kg爆弾')
      && b2mHtml.includes('7.7mm機銃2挺')
      && episodes.b2m_89.includes('1932年に八九式艦上攻撃機として採用')
      && episodes.b2m_89.includes('計204機')
      && episodes.b2m_89.includes('ブラックバーン社')
      && airTypes.b2m_89.speedKt < airTypes.b4y_96.speedKt
      && airTypes.b4y_96.speedKt < airTypes.kate_12.speedKt);
    check('九一飛行艇監査: 特性武装表記・エピソード運用開始年と生産数を是正',
      airTypes.h4h_91.traitLabel.includes('7.7mm旋回機銃3挺')
      && airTypes.h4h_91.traitLabel.includes('250kg爆弾2発')
      && h4hHtml.includes('7.7mm旋回機銃3挺')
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
      sc.kuma_cl.armament.mg === '13mm連装機銃×2基(4挺)'
      && !sc.kuma_cl.armament.aaGun.includes('8cm単装高角砲×2')
      && sc.nagara_cl.armament.mg === sc.kuma_cl.armament.mg
      && sc.sendai_cl.weaponLabels.sec_p === '13mm連装機銃'
      && sc.kuma_cl.note.includes('射出機を装備したのは球磨・多摩のみ')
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
      && lTypeHtml.includes('L4型＝呂六十型が代表')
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
      && aoHtml.includes('1万総トン級') && aoHtml.includes('東亜丸は1934年、神国丸は1940年竣工')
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
      && aaEscortHtml.includes('抽象化した艦級')
      && aaEscortHtml.includes('神州丸を含む軍隊輸送船8隻')
      && aaEscortHtml.includes('八八式75mm単装高射砲6門と九八式20mm単装機関砲4〜10門')
      && aaEscortHtml.includes('図鑑イラストは75mm単装高射砲6門・20mm単装機関砲4門の姿')
      && aaEscortHtml.includes('八八式75ミリ単装高射砲（各船6門）と九八式20ミリ単装機関砲（4〜10門）')
      && aaEscortHtml.includes('図鑑イラストは75ミリ単装高射砲6門と20ミリ単装機関砲4門を布陣した姿')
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
    const allHashes = ['ship', 'shipFire', 'shipSubmerged', 'air', 'ground']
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
          || (html.match(/<img/g) || []).length !== 1
          || !html.includes(`alt="${entry.name}のイラスト"`)
          || !size || !html.includes(`width="${size[0]}" height="${size[1]}"`)
          || html.includes('イラストは姿の一例です');
      }).map(([kind, key]) => `${kind}:${key}`);
    check('兵器イラスト: 登録件数と図鑑汎用表示（通常絵のみ・寸法・注記なし）',
      Object.keys(manifest.ship).length === 28
      && Object.keys(manifest.shipFire).length === 25
      && Object.keys(manifest.shipSubmerged).length === 3
      && Object.keys(manifest.air).length === 6
      && Object.keys(manifest.ground).length === 8
      && encGenericFailures.length === 0, encGenericFailures.join(','));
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
      && shipClasses.hiyo_cv.armament.mg.includes('25mm連装機銃×8基'));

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
        ['tools/build-weapon-art-manifest.js', 'game/rng.js', 'data/ships.js',
          'data/ships-jp.js', 'data/ships-allies.js', 'data/aircraft.js', 'data/ground.js',
          'assets/weapon-art', 'ui/weapon-art-manifest.js'].forEach(copyRel);
        const manifestFile = path.join(tmp, 'ui/weapon-art-manifest.js');
        const manifestBefore = fs.readFileSync(manifestFile);
        const runTool = () => spawnSync(process.execPath,
          [path.join(tmp, 'tools/build-weapon-art-manifest.js')],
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

console.log('[保守性] セーブ差分保存・索敵一本化・戦術マップ描画回帰');
try {
  const stS = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const fleetS = stS.fleets.find((f) => (f.ships || []).length);
  const shipS = fleetS.ships[0];
  shipS.parts[0].hp = 42; shipS.parts[0].fire = 1;
  if (shipS.parts[1]) shipS.parts[1].flood = 2;
  const rawS = api.exportStrategicSaveData(stS);
  check('セーブ差分保存: 初期セーブが670KB未満で元状態を変更しない（331拠点。実保存はgzip圧縮）',
    rawS.length < 670000 && shipS.parts[0].hp === 42 && !!stS.bases[0].name
    && Object.values(stS.bases[0].industry).includes(0), `chars=${rawS.length}`);
  const backS = api.importStrategicSaveData(rawS);
  const shipB = backS.fleets.find((f) => f.id === fleetS.id).ships[0];
  check('セーブ差分保存: 損傷区画が再生成・復元され無傷艦も区画を持つ',
    shipB.parts.length === shipS.parts.length && shipB.parts[0].hp === 42 && shipB.parts[0].fire === 1
    && (!shipS.parts[1] || shipB.parts[1].flood === 2) && !!shipB.parts[0].label
    && backS.fleets.flatMap((f) => f.ships || []).every((sh) => Array.isArray(sh.parts) && sh.parts.length > 0)
    && backS.bases.length === 331 && !!backS.bases[0].name && Number.isFinite(backS.bases[0].fuel));
  const smapS = globalThis.SolomonStrategicMap;
  const jpFleet = stS.fleets.find((f) => f.owner === 'JP');
  const farFleet = { owner: 'US', lat: 0, lon: -150, ships: [{ sunk: false }] };
  check('索敵一本化: 自軍は可視・精度3、遠方敵は不可視・精度0',
    smapS.isStrategicFleetVisible(jpFleet, stS.bases, stS.fleets, 'JP', 1935, 1)
    && smapS.reconQuality(jpFleet, stS.bases, stS.fleets, 'JP', 1935, 1) === 3
    && !smapS.isStrategicFleetVisible(farFleet, stS.bases, stS.fleets, 'JP', 1935, 1)
    && smapS.reconQuality(farFleet, stS.bases, stS.fleets, 'JP', 1935, 1) === 0
    && smapS.strategicReconRatio(farFleet, stS.bases, stS.fleets, 'JP', 1935, 1) > 1);
  // 戦術マップ描画（従来スモーク未実行）を記録型ctxで回す
  const prevPath2D2 = globalThis.Path2D;
  globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} rect() {} addPath() {} };
  const tCalls = [];
  const tCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '', globalAlpha: 1,
    save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo(x, y) { tCalls.push([x, y]); }, lineTo(x, y) { tCalls.push([x, y]); },
    stroke() {}, fill() {}, clearRect() {}, fillRect() {}, strokeRect() {}, setLineDash() {}, clip() {}, translate() {}, rotate() {},
    arc(x, y, r) { tCalls.push([x, y, r]); }, ellipse(x, y, rx, ry) { tCalls.push([x, y, rx, ry]); }, rect() {},
    quadraticCurveTo() {}, bezierCurveTo() {}, drawImage() {},
    measureText: (t) => ({ width: String(t).length * 8 }), fillText(t, x, y) { tCalls.push([x, y]); },
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) };
  const bsT = api.createBattleState({ eraYear: 1942, playerSide: 'JP', currentTurn: 10, bases: api.bases });
  const prevCreateElement = document.createElement;
  document.createElement = () => ({ width: 0, height: 0, style: {}, getContext: () => tCtx });
  try { globalThis.SolomonMap.drawMap(tCtx, 900, 400, bsT); } finally { document.createElement = prevCreateElement; }
  check('戦術マップ描画: 例外なく有限座標で描画される',
    tCalls.length > 100 && tCalls.every((c) => c.every(Number.isFinite)), `calls=${tCalls.length}`);
  if (prevPath2D2 === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevPath2D2;
} catch (e) { check('保守性回帰', false, e.stack); }


console.log('[保守性2] 外交一本化・セーブ第2弾・描画ゴールデン');
try {
  const hist = globalThis.SolomonHistorical;
  // 旧セーブ形（declaredWars のみ・関係値は diplomacy のみ）からペア正本へ同期される
  const stD2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stD2.historical.diplomacyPairs['JP-US'].war = false;
  delete stD2.historical.diplomacyPairs['JP-US'].warSince;
  stD2.declaredWars = [{ a: 'JP', b: 'US', year: 1941, month: 12 }];
  stD2.diplomacy = { US: { relation: -77 } };
  hist.ensureHistoricalSystems(stD2);
  check('外交一本化最終: 旧ミラーの戦争・関係値がペアへ取り込まれミラーは削除される',
    stD2.historical.diplomacyPairs['JP-US'].war === true
    && stD2.historical.diplomacyPairs['JP-US'].warSince?.year === 1941
    && hist.relationValue(stD2, 'US') === -77
    && hist.isWarPair('JP', 'US', stD2)
    && !('declaredWars' in stD2) && !('diplomacy' in stD2));
  // 宣戦・停戦はペア正本のみへ書き、ミラーを再生成しない
  const stD3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  check('外交一本化最終: 初期状態にミラーが無く初期関係値はペアから読める',
    !('declaredWars' in stD3) && !('diplomacy' in stD3)
    && hist.relationValue(stD3, 'CN') === -30 && hist.relationValue(stD3, 'MAN') === 80);
  api.declareWar(stD3, 'SU', 'JP');
  check('外交一本化最終: SU→JP宣戦で関係値-100がペアのみへ書かれる',
    hist.isWarPair('JP', 'SU', stD3) && hist.relationValue(stD3, 'SU') === -100
    && stD3.historical.diplomacyPairs['JP-SU'].warSince
    && !('declaredWars' in stD3) && !('diplomacy' in stD3));
  api.makePeace(stD3, 'SU', 'JP');
  check('外交一本化最終: 停戦でペアの交戦とwarSinceが消えミラーは無い',
    !hist.isWarPair('JP', 'SU', stD3)
    && !stD3.historical.diplomacyPairs['JP-SU'].warSince
    && !('declaredWars' in stD3) && !('diplomacy' in stD3));
  // 旧セーブ3形式: ミラーのみ／両方あり（交戦OR・関係値はミラー優先）／正本のみ
  const legacyBase = () => JSON.parse(api.exportStrategicSaveData(world.createStrategicScenarioState('long_1935_01_01', 'JP')));
  const svMirror = legacyBase();
  svMirror.saveFormatVersion = 2; delete svMirror.historical;
  svMirror.declaredWars = [{ a: 'JP', b: 'US', year: 1941, month: 12 }];
  svMirror.diplomacy = { US: { relation: -77 }, CN: { relation: -44 } };
  const backMirror = api.importStrategicSaveData(JSON.stringify(svMirror));
  const svBoth = legacyBase();
  svBoth.saveFormatVersion = 2;
  svBoth.historical.diplomacyPairs['JP-US'].war = false;
  svBoth.historical.diplomacyPairs['JP-US'].relation = 10;
  svBoth.declaredWars = [{ a: 'JP', b: 'US', year: 1942, month: 1 }];
  svBoth.diplomacy = { US: { relation: -55 } };
  const backBoth = api.importStrategicSaveData(JSON.stringify(svBoth));
  const svCanon = legacyBase();
  svCanon.historical.diplomacyPairs['JP-US'].war = true;
  svCanon.historical.diplomacyPairs['JP-US'].warSince = { year: 1941, month: 12 };
  svCanon.historical.diplomacyPairs['JP-US'].relation = -33;
  const backCanon = api.importStrategicSaveData(JSON.stringify(svCanon));
  const reExported = JSON.parse(api.exportStrategicSaveData(backMirror));
  check('外交一本化最終: 旧セーブ（ミラーのみ／両方／正本のみ）復元とv3保存',
    hist.isWarPair('JP', 'US', backMirror) && hist.relationValue(backMirror, 'US') === -77
    && hist.relationValue(backMirror, 'CN') === -44
    && !('declaredWars' in backMirror) && !('diplomacy' in backMirror)
    && hist.isWarPair('JP', 'US', backBoth) && hist.relationValue(backBoth, 'US') === -55
    && backBoth.historical.diplomacyPairs['JP-US'].warSince?.year === 1942
    && hist.isWarPair('JP', 'US', backCanon) && hist.relationValue(backCanon, 'US') === -33
    && reExported.saveFormatVersion === 3
    && !('declaredWars' in reExported) && !('diplomacy' in reExported));
  // セーブ第2弾: industryStatus と intelCatalog 既定分は保存されず、読込で復元される
  const stS2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stS2.bases[0].industryStatus = { steelMill: { status: '稼働' } };
  const raw2 = api.exportStrategicSaveData(stS2);
  const parsed2 = JSON.parse(raw2);
  const back2 = api.importStrategicSaveData(raw2);
  check('セーブ第2弾: industryStatus省略・図譜既定省略と読込復元',
    !raw2.includes('industryStatus')
    && Object.keys(parsed2.intelCatalog?.JP?.ships || {}).length === 0
    && Object.keys(back2.intelCatalog?.JP?.ships || {}).length > 0
    && back2.bases.every((b) => b.industryStatus && typeof b.industryStatus === 'object'),
    `bytes=${raw2.length}`);
  // 描画コール列ゴールデン（時刻固定・記録型ctx・本土標準ビュー）
  const crypto = require('crypto');
  const prevNow = Date.now; Date.now = () => 1000000;
  const prevP2 = globalThis.Path2D;
  globalThis.Path2D = class { constructor() { this.ops = []; } moveTo(...a) { this.ops.push(['m', ...a]); } lineTo(...a) { this.ops.push(['l', ...a]); } closePath() { this.ops.push(['c']); } rect(...a) { this.ops.push(['r', ...a]); } addPath(p) { this.ops.push(['a', p && p.ops ? p.ops.length : 0]); } };
  try {
    const log = [];
    const target = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '', globalAlpha: 1, shadowBlur: 0, shadowColor: '' };
    const rctx = new Proxy(target, {
      get(t, k) { if (k in t) return t[k];
        return (...a) => { log.push([k, ...a.map((x) => (x && x.ops ? ['Path2D', x.ops] : x))]);
          if (k === 'measureText') return { width: String(a[0]).length * 8 };
          if (k === 'createLinearGradient' || k === 'createRadialGradient') return { addColorStop: (...g) => log.push(['addColorStop', ...g]) }; }; },
      set(t, k, v) { t[k] = v; log.push(['set', k, v]); return true; }
    });
    const smapG = globalThis.SolomonStrategicMap;
    smapG.focusGeo(35.5, 138, 9, 900, 400);
    smapG.drawStrategicMap(rctx, 900, 400, { bases: stS2.bases, fleets: stS2.fleets, factions: stS2.factions,
      autoConvoys: stS2.autoConvoys, landConvoys: stS2.landConvoys, aidRoutes: stS2.aidRoutes, playerSide: 'JP',
      eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo', pendingEncounters: [], mapLayers: {},
      currentTurn: 1, tradeContracts: stS2.tradeContracts, historical: stS2.historical, airFlights: [], combatMarkers: [] });
    // 数値は0.001pxへ丸めてからハッシュ化する（2026-12-19 CI失敗の教訓）。
    // 描画座標は Math.cos（投影のCOS_REF）・Math.sinハッシュ（海岸線ゆらぎ）等の
    // 超越関数由来で、実装の最終ビット差がエンジン版（CI Node 20 / ローカル Node 24）で
    // 異なりうる。生の倍精度値をそのままJSON化すると、コール列が同一（20,510件）でも
    // ハッシュだけがずれてCIが落ち続ける。丸め後の k/1000 はIEEEで正しく丸められ
    // 環境によらず同一になり、0.001px超の描画変化は従来どおり検出できる。
    // 量子を0.01以上に粗くしないこと: 38.475 のような10進格子値が丸め境界に
    // ちょうど乗り、微小差で反転して逆に不安定になる（実測で確認）。
    const normalize = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 + 0
      : Array.isArray(v) ? v.map(normalize) : v);
    const hash = crypto.createHash('sha256').update(JSON.stringify(normalize(log))).digest('hex');
    check('描画ゴールデン: 本土標準ビューの描画コール列が基準と一致',
      hash === '3c9a5ddadd19f7f0b7c710d68515c38a0bab6e478571e8eaf9e413002eae6ce0', `hash=${hash} calls=${log.length}`); // B案質感刷新第1段階2026-12-21（海深度グラデーション・等深線バンド・緯度陸色・沿岸浅海帯・グリッド目盛り分離で描画変化。背景キャッシュは実canvas無し環境では直接描画。監査2026-12-21で海岸線を全リング一括描画＋浅海帯の海クリップへ変更。第2段階2026-12-21で地形の脱・楕円（不規則輪郭・羽根重ね・密度勾配記号）とラベル/マーカーのハロー文字化、監査2026-12-21でハロー正規化・アクセント下地・クリップ平行移動再利用・海底地形/地形リージョン/国境の地理是正により描画変化。第3段階2026-12-21で航路・鉄道・補給線の角丸め、補給線の横ずれとフロー点列、LODフェードにより描画変化。監査2026-12-21で横ずれの区間全体陸海判定・倍率連動の横ずれ/丸め量・段階説明文の是正により描画変化。段階名「戦域」→「地域」改名2026-12-21で倍率表示文字列のみ変化。第4段階2026-12-21で季節表現（1月の雪線・退色・結氷）・天候グラデーション/渦/流線・Okabe-Ito系パレットにより描画変化。監査2026-12-21で雪線の経度補正・結氷の海域別時期・台風渦の回転方向是正により描画変化。第1〜4段階再監査2026-12-21で雪線・結氷・地形リージョン・国境・海底地形・天候ゾーンの地理是正と天候記号クリップにより描画変化。第5段階2026-12-21で拠点意匠マーカー（白記号・施設刻み・二重環・落ち影）・地名階層（字間・下線）・艦隊船体シルエットと航跡・地理ラベルの字間と陸海色分け・山記号散布とティント・樹木記号散布により描画変化。第5段階監査2026-12-21で刻み左右分離・装飾/航跡占有・艦隊進路判定・地理ラベル優先順位と誤色・地形描画順と面積密度・雪帽判定・脊梁分割・季節層の重なり順により描画変化。海路データ是正2026-12-22で並行海路の横ずれ・河川辺/連絡船の様式・軌間ティック間隔・海判定拠点ラベルの陸側寄せにより描画変化。海路監査2026-12-22で呉—佐世保コリドーの九州横断是正・枕木ティック長さの軌間対応・ラベル陸側方位の中央値化により描画変化。地形・地理データ細部2026-12-22で海溝6件追加・plateau/forest新種別・チベット置換・中国山脈リージョン・砂漠平野是正により描画変化。同日監査でトンガ海溝帯の自己交差是正・スンダ/マニラ海溝東縁の海側寄せにより描画変化。海岸線第2段階2026-12-22でNatural Earth 50m再生成（tol0.01・660リング）により海岸線描画が変化。同日夜の切り出し全球化（1424リング・カスピ海の穴・ラベル陸側方位の円環中央値）により海岸線描画が変化）情報公開範囲第1段階2026-12-22で未判明敵工廠の港扱い・敵鉄道の初期軌間表示により描画変化。・数値0.001px丸め後の基準
  } finally {
    Date.now = prevNow;
    if (prevP2 === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevP2;
  }
  // 背景キャッシュ（B案質感刷新 第1段階）: 実canvas相当の偽canvasで
  // 構築→同ビュー再利用→余白内パン再利用→余白超え/倍率変更で再構築を確認する
  {
    const smapB = globalThis.SolomonStrategicMap;
    let dprVar = 1, failContext = false;
    const drawImages = [], canvases = [];
    const mkCtx = () => new Proxy({ measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      drawImage: (...a) => drawImages.push(a),
      getTransform: () => ({ a: dprVar }) },
      { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });
    class FakeCanvas { constructor() { this.width = 0; this.height = 0; } getContext() { return failContext ? null : mkCtx(); } }
    const prevCreate = document.createElement, prevHC = globalThis.HTMLCanvasElement;
    document.createElement = () => { const c = new FakeCanvas(); canvases.push(c); return c; };
    globalThis.HTMLCanvasElement = FakeCanvas;
    try {
      const drawBg = (w = 900, h = 400, eraMonth = 1, mapLayers = {}, onNeedRedraw = undefined) => smapB.drawStrategicMap(mkCtx(), w, h, { bases: stS2.bases, fleets: stS2.fleets, onNeedRedraw,
        factions: stS2.factions, autoConvoys: stS2.autoConvoys, landConvoys: stS2.landConvoys,
        aidRoutes: stS2.aidRoutes, playerSide: 'JP', eraYear: 1935, eraMonth, selectedType: 'base',
        selectedId: 'tokyo', pendingEncounters: [], mapLayers, currentTurn: 1,
        tradeContracts: stS2.tradeContracts, historical: stS2.historical, airFlights: [], combatMarkers: [] });
      smapB.focusGeo(35.5, 138, 9, 900, 400);
      const s0 = smapB.getBackgroundCacheStats();
      drawBg();
      const s1 = smapB.getBackgroundCacheStats();
      drawBg(); // 同ビュー: 再利用
      const v1 = smapB.getView();
      smapB.setView(v1.scale, v1.offsetX + 40, v1.offsetY - 30, 900, 400);
      drawBg(); // 余白内パン: 画像移動のみで再利用
      const s2 = smapB.getBackgroundCacheStats();
      smapB.focusGeo(10, 160, 9, 900, 400);
      drawBg(); // 余白を超える移動: 再構築
      const s3 = smapB.getBackgroundCacheStats();
      smapB.focusGeo(10, 160, 12, 900, 400);
      drawBg(); // 倍率変更: 再構築
      const s4 = smapB.getBackgroundCacheStats();
      check('背景キャッシュ: 構築・同ビュー/余白内パン再利用・余白超え/倍率変更で再構築',
        s1.builds === s0.builds + 1 && s2.builds === s1.builds && s2.hits >= s1.hits + 2
        && s3.builds === s2.builds + 1 && s4.builds === s3.builds + 1,
        JSON.stringify({ s0, s1, s2, s3, s4 }));
      // 監査2026-12-21: 情報レイヤーは動的層なので再構築しない。第4段階2026-12-21で
      // 季節表現が背景へ入ったため月変更では再構築する。リサイズ・DPR変更も再構築。
      // オフスクリーン取得失敗では例外にせず直接描画へ戻し、次回に構築し直す
      drawBg(900, 400, 8, { control: true, seaControl: true, recon: true });
      const s5 = smapB.getBackgroundCacheStats();
      drawBg(900, 400, 8, {}); // 同月でレイヤーだけ切替: 再構築しない
      const s5b = smapB.getBackgroundCacheStats();
      drawBg(800, 400); // リサイズ: 再構築
      const s6 = smapB.getBackgroundCacheStats();
      drawBg(); // 元サイズへ戻す: 再構築
      dprVar = 2;
      drawBg(); // DPR変更: 再構築（canvasは余白込み寸法×DPR）
      const s7 = smapB.getBackgroundCacheStats();
      const lastCanvas = canvases[0], lastImg = drawImages[drawImages.length - 1]; // 背景canvasは再利用される先頭要素（場レイヤーの試行canvasが後ろに増える）
      smapB.focusGeo(10, 160, 13, 900, 400);
      failContext = true;
      drawBg(); // 取得失敗: 直接描画へフォールバックし例外にしない
      const s8 = smapB.getBackgroundCacheStats();
      failContext = false;
      drawBg(); // 復旧後は構築し直す
      const s9 = smapB.getBackgroundCacheStats();
      check('背景キャッシュ監査: 月変更で再構築・レイヤー切替では再構築せず・リサイズ/DPRで再構築・取得失敗フォールバック・転写寸法',
        s5.builds === s4.builds + 1 && s5b.builds === s5.builds && s6.builds === s5b.builds + 1 && s7.builds === s6.builds + 2
        && lastCanvas.width === (900 + 288) * 2 && lastCanvas.height === (400 + 288) * 2
        && lastImg[1] === -144 && lastImg[2] === -144 && lastImg[3] === 900 + 288 && lastImg[4] === 400 + 288
        && s8.builds === s7.builds && s8.fallbacks === s7.fallbacks + 1 && s9.builds === s8.builds + 1,
        JSON.stringify({ s4, s5, s5b, s6, s7, s8, s9, lastImg: lastImg.slice(1) }));
      // 監査2026-12-21: ピンチ連続ズーム（倍率比1.1）では再構築せず拡大転写で凌ぐ
      smapB.focusGeo(10, 160, 14.3, 900, 400);
      drawBg(900, 400, 1, {}, () => {});
      const s10 = smapB.getBackgroundCacheStats();
      check('背景キャッシュ監査: ピンチ中は拡大転写で再構築を遅延する',
        s10.builds === s9.builds && s10.scaledHits === (s9.scaledHits || 0) + 1,
        JSON.stringify({ s9, s10, canvases: canvases.length }));
    } finally {
      document.createElement = prevCreate;
      if (prevHC === undefined) delete globalThis.HTMLCanvasElement; else globalThis.HTMLCanvasElement = prevHC;
      smapB.focusGeo(35.5, 138, 9, 900, 400);
    }
  }
  // B案質感刷新第4段階（情報レイヤー統合・季節表現）: 場ラスタ＋等値線のキャッシュ、
  // 索敵輪郭の校正（単独源で実半径に一致）、Okabe-Ito系パレットを回帰で固定する
  {
    const smapF = globalThis.SolomonStrategicMap;
    check('第4段階パレット: 自軍=青・敵対=朱・中立=橙（Okabe-Ito系）',
      smapF.resolveDiplomaticColor('JP', 'JP', 1935, 1) === '#3896d7'
      && smapF.DIPLOMATIC_PALETTE.enemy.join(',') === '235,125,45'
      && smapF.resolveDiplomaticColor('NEUTRAL', 'JP', 1935, 1) === '#f2c341'
      && smapF.resolveDiplomaticClass('JP', 'JP', 1935, 1) === 'self',
      smapF.resolveDiplomaticColor('JP', 'JP', 1935, 1));
    const fieldCanvases = [];
    const mkFieldCtx = (owner) => new Proxy({ measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (img) => { owner.img = img; },
      drawImage: () => {}, getTransform: () => ({ a: 1 }) },
      { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });
    class FieldCanvas { constructor() { this.width = 0; this.height = 0; this.img = null; } getContext() { return mkFieldCtx(this); } }
    const prevCreateF = document.createElement, prevHCF = globalThis.HTMLCanvasElement;
    document.createElement = () => { const c = new FieldCanvas(); fieldCanvases.push(c); return c; };
    globalThis.HTMLCanvasElement = FieldCanvas;
    try {
      const drawF = (mapLayers, onNeedRedraw = undefined, bases = stS2.bases, fleets = stS2.fleets) =>
        smapF.drawStrategicMap(mkFieldCtx({}), 900, 400, { bases, fleets, onNeedRedraw,
          factions: stS2.factions, autoConvoys: [], landConvoys: [], aidRoutes: [],
          playerSide: 'JP', eraYear: 1935, eraMonth: 1, selectedType: null, selectedId: null,
          pendingEncounters: [], mapLayers, currentTurn: 1,
          tradeContracts: [], historical: stS2.historical, airFlights: [], combatMarkers: [] });
      smapF.focusGeo(35.5, 138, 9, 900, 400);
      const f0 = smapF.getFieldCacheStats();
      drawF({ control: true, airRange: true, seaControl: true, recon: true });
      const f1 = smapF.getFieldCacheStats();
      drawF({ control: true, airRange: true, seaControl: true, recon: true }); // 同条件: 再利用
      const vF = smapF.getView();
      smapF.setView(vF.scale, vF.offsetX + 40, vF.offsetY - 30, 900, 400);
      drawF({ control: true, seaControl: true, recon: true }); // 余白内パン: 画像移動のみ
      const f2 = smapF.getFieldCacheStats();
      smapF.focusGeo(35.5, 138, 9.9, 900, 400);
      drawF({ control: true, seaControl: true, recon: true }, () => {}); // ピンチ: 拡大転写
      const f3 = smapF.getFieldCacheStats();
      check('第4段階場キャッシュ: 構築・再利用・パン再利用・ピンチ拡大転写',
        f1.builds >= f0.builds + 3 && f2.builds === f1.builds && f2.hits > f1.hits
        && f3.builds === f2.builds && f3.scaledHits > f2.scaledHits,
        JSON.stringify({ f0, f1, f2, f3 }));
      // 索敵輪郭の校正: 自軍拠点1つだけの索敵圏は、平時半径260nmの内側が塗られ
      // 300nm先は塗られない（輪郭が実半径から大きくずれない）
      smapF.focusGeo(35, 138, 9, 900, 400);
      const soloBase = [{ id: 'solo', short: '単独', lat: 35, lon: 138, owner: 'JP', tier: 1, airbaseLv: 1, portLv: 1, zoneId: null, airUnits: {} }];
      const beforeSolo = fieldCanvases.length;
      drawF({ recon: true }, undefined, soloBase, []);
      const reconCanvas = fieldCanvases.slice(beforeSolo).find((c) => c.img && c.width < 400);
      const ppdPx = Math.abs(smapF.geoToPixel(36, 138, 900, 400).y - smapF.geoToPixel(35, 138, 900, 400).y);
      const cellOf = (nmEast) => {
        const px = 450 + (nmEast / 60) * ppdPx, py = 200;
        const i = Math.floor((px + 144) / 6), j = Math.floor((py + 144) / 6);
        return reconCanvas.img.data[(j * reconCanvas.width + i) * 4 + 3];
      };
      // 監査回帰: ピンチ＋大きなパンで拡大転写が画面端を空白にする場合は凌がず作り直す
      smapF.focusGeo(35.5, 138, 9, 900, 400);
      drawF({ control: true });
      const fB0 = smapF.getFieldCacheStats();
      const vB = smapF.getView();
      smapF.setView(12, vB.offsetX + 900, vB.offsetY, 900, 400);
      drawF({ control: true }, () => {});
      const fB1 = smapF.getFieldCacheStats();
      check('質感第4段階監査: 転写で空白が出るピンチ＋パンは場を作り直す',
        fB1.builds > fB0.builds, JSON.stringify({ fB0, fB1 }));
      // 監査回帰: 中立拠点も中立色の場が構築される（無塗りにならない）
      const neutralBase = [{ id: 'dili', short: 'ディリ', lat: -8.5, lon: 125.6, owner: 'NEUTRAL', tier: 3, airbaseLv: 0, portLv: 1, zoneId: null, airUnits: {} }];
      const beforeN = fieldCanvases.length;
      smapF.focusGeo(-8.5, 125.6, 9, 900, 400);
      drawF({ control: true }, undefined, neutralBase, []);
      const neutralCanvas = fieldCanvases.slice(beforeN).find((c) => c.img && c.width < 400);
      check('質感第4段階監査: 中立拠点の勢力圏が塗られる',
        !!neutralCanvas && neutralCanvas.img.data.some((v, i) => i % 4 === 3 && v > 0),
        neutralCanvas ? 'alpha found' : 'no canvas');
      check('第4段階索敵校正: 単独源の覆域は260nm内側で塗られ300nm先は塗られない',
        !!reconCanvas && cellOf(200) > 0 && cellOf(300) === 0,
        reconCanvas ? `a200=${cellOf(200)} a300=${cellOf(300)} ppdPx=${ppdPx.toFixed(1)}` : 'no canvas');
    } finally {
      document.createElement = prevCreateF;
      if (prevHCF === undefined) delete globalThis.HTMLCanvasElement; else globalThis.HTMLCanvasElement = prevHCF;
      smapF.focusGeo(35.5, 138, 9, 900, 400);
    }
  }
  // B案質感刷新第2段階: 地形の脱・楕円＋ラベルのハロー文字化
  {
    const helpers = globalThis.SolomonMapHelpers;
    const hCalls = [];
    const hCtx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'center', textBaseline: 'middle', lineJoin: '', lineCap: '', miterLimit: 10,
      save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() { hCalls.push(['stroke', this.strokeStyle]); },
      setLineDash(d) { hCalls.push(['dash', d.length]); },
      fillRect() { hCalls.push(['fillRect']); }, strokeRect() { hCalls.push(['strokeRect']); },
      measureText: (t) => ({ width: String(t).length * 9 }),
      strokeText(t) { hCalls.push(['strokeText', String(t), this.strokeStyle, this.lineWidth, this.textAlign]); },
      fillText(t) { hCalls.push(['fillText', String(t)]); } };
    const bounds = { left: 3, right: 3, top: 5, bottom: 5, cornerRight: 56, cornerBottom: 126 };
    const placed = helpers.drawHaloLabel(hCtx, '京浜', 100, 100, 'bold 10px sans-serif', '#ffffff', '#3b82f6',
      900, 400, [], 12, bounds);
    check('質感第2段階: ハロー文字はピル背景なしで縁取り＋文字＋アクセント線を描く',
      placed && hCalls.filter((c) => c[0] === 'strokeText').length === 1
      && hCalls.filter((c) => c[0] === 'fillText').length === 1
      && !hCalls.some((c) => c[0] === 'fillRect' || c[0] === 'strokeRect')
      && hCalls.some((c) => c[0] === 'stroke' && c[1] === '#3b82f6'), JSON.stringify(hCalls));
    // 監査回帰: 呼び出し側の textAlign=center・破線に引きずられない。アクセント線は文字の後＋暗い下地つき。
    // 半透明文字は縁取りも連動して薄くなる（地理名・最終確認の残像の意味を消さない）。
    const fillIdx = hCalls.findIndex((c) => c[0] === 'fillText');
    const accentIdx = hCalls.findIndex((c) => c[0] === 'stroke' && c[1] === '#3b82f6');
    const underIdx = hCalls.findIndex((c) => c[0] === 'stroke' && String(c[1]).startsWith('rgba(3,14,24'));
    hCtx.font = '8.5px sans-serif';
    helpers.fillHaloText(hCtx, '残像', 200, 100, 'rgba(200,220,240,0.20)');
    const ghostHalo = hCalls.filter((c) => c[0] === 'strokeText').pop();
    check('質感監査: ハローはtextAlign・破線を正規化し、アクセント線は文字後＋下地、半透明文字は縁取りも薄い',
      hCalls[0][0] === 'dash' && hCalls[0][1] === 0
      && hCalls.find((c) => c[0] === 'strokeText')[4] === 'left'
      && fillIdx >= 0 && underIdx > fillIdx && accentIdx > underIdx
      && ghostHalo[2] === 'rgba(3,14,24,0.250)' && ghostHalo[3] < 2.9,
      JSON.stringify(hCalls));
    // 戦略マップ実描画: ハロー縁取りが出て、山記号・樹木記号（楕円の樹冠＋落ち影）が散布されること（第5段階）。
    // 同じビューを2回描いて描画コール列が一致すること（不規則輪郭・記号配置の決定性）。
    const smap2 = globalThis.SolomonStrategicMap;
    const mkRec = (log) => new Proxy(
      { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', lineJoin: '', lineCap: '', globalAlpha: 1, miterLimit: 10 },
      { get(t, k) { if (k in t) return t[k];
          return (...a) => { log.push([k, ...a.map((x) => (x && x.ops ? 'Path2D' : x))]);
            if (k === 'measureText') return { width: String(a[0]).length * 8 };
            if (k === 'createLinearGradient' || k === 'createRadialGradient') return { addColorStop() {} }; }; },
        set(t, k, v) { t[k] = v; log.push(['set', k, v]); return true; } });
    const state2 = { bases: stS2.bases, fleets: [], factions: stS2.factions, autoConvoys: [], landConvoys: [],
      aidRoutes: {}, playerSide: 'JP', eraYear: 1935, eraMonth: 1, selectedType: 'base', selectedId: 'tokyo',
      pendingEncounters: [], mapLayers: {}, currentTurn: 1, tradeContracts: [], historical: stS2.historical,
      airFlights: [], combatMarkers: [] };
    const prevP22 = globalThis.Path2D;
    globalThis.Path2D = class { constructor() { this.ops = []; } moveTo() {} lineTo() {} closePath() {} rect() {} addPath() {} };
    try {
      const drawLog = (lat, lon, scale) => {
        const log = [];
        smap2.focusGeo(lat, lon, scale, 900, 400);
        smap2.drawStrategicMap(mkRec(log), 900, 400, state2);
        return log;
      };
      drawLog(35.5, 138, 9); // 海路リンクの漸進生成キャッシュを温める
      const logA = drawLog(35.5, 138, 9), logB = drawLog(35.5, 138, 9);
      const logJ = drawLog(0.8, 114, 6); // ボルネオ密林
      const count = (log, k) => log.filter((c) => c[0] === k).length;
      check('質感第2・5段階: ハロー縁取りと山・樹木記号が出て、描画が決定的',
        count(logA, 'strokeText') > 10 && count(logJ, 'strokeText') > 5
        && count(logA, 'ellipse') > 50 && count(logJ, 'ellipse') > 500 // 樹木記号の樹冠2円＋拠点の落ち影（第5段階）
        && JSON.stringify(logA) === JSON.stringify(logB),
        `japan strokeText=${count(logA, 'strokeText')} ellipse=${count(logA, 'ellipse')} borneo ellipse=${count(logJ, 'ellipse')}`);
      // 第5段階回帰: 字間（letterSpacing）・山記号の岩肌色・施設刻みの色が出ること。
      // 艦隊は船体シルエット＋航跡（淡青のV字）で描かれること。
      const setVals = (log) => log.filter((c) => c[0] === 'set').map((c) => `${c[1]}=${c[2]}`);
      const logF = (() => {
        const log = [];
        smap2.focusGeo(34, 138, 9, 900, 400);
        smap2.drawStrategicMap(mkRec(log), 900, 400, { ...state2, fleets: [
          { id: 'test_cv', owner: 'JP', type: 'CV', short: '機動部隊', lat: 33.5, lon: 137.5,
            waypoints: [[32.5, 139.5]], ships: [{ classKey: 'akagi_cv', sunk: false }] }] });
        return log;
      })();
      check('質感第5段階: 字間・山記号・施設刻み・船体と航跡が出る',
        setVals(logA).some((v) => v.startsWith('letterSpacing=') && v !== 'letterSpacing=0px')
        && setVals(logA).some((v) => v.startsWith('fillStyle=rgba(196,164,112'))
        && setVals(logA).some((v) => v === 'fillStyle=rgba(125,211,252,0.95)')
        && setVals(logF).some((v) => v.startsWith('strokeStyle=rgba(190,228,252'))
        && logF.some((c) => c[0] === 'fillText' && String(c[1]).includes('機動部隊')),
        `letterSpacing=${setVals(logA).filter((v) => v.startsWith('letterSpacing')).slice(0, 3).join(',')}`);
      // 第5段階監査回帰（2026-12-21）: 施設刻みの左右分離・地理ラベル誤色・雪帽の地理/季節・
      // ハロー濃度・計測の状態漏れ。
      const tickLog = (() => {
        const log = [];
        const bases2 = stS2.bases.map((b) => b.id === 'tokyo' ? { ...b, owner: 'JP', portLv: 5, airbaseLv: 5 } : b);
        smap2.focusGeo(35.5, 138, 9, 900, 400);
        smap2.drawStrategicMap(mkRec(log), 900, 400, { ...state2, bases: bases2 });
        return log;
      })();
      const tickRects = (color) => {
        const out = []; let cur = '';
        tickLog.forEach((c) => { if (c[0] === 'set' && c[1] === 'fillStyle') cur = c[2];
          if (c[0] === 'fillRect' && cur === color && c[3] < 1 && c[4] === 2.2) out.push(c); });
        return out;
      };
      const portTicks = tickRects('rgba(125,211,252,0.95)'), airTicks = tickRects('rgba(253,224,71,0.95)');
      const tickOverlap = portTicks.some((a) => airTicks.some((b) => Math.abs(a[2] - b[2]) < 2.5
        && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]));
      const honshuFill = (() => { let cur = ''; for (const c of logA) {
        if (c[0] === 'set' && c[1] === 'fillStyle') cur = c[2];
        if (c[0] === 'fillText' && c[1] === '本州') return cur; } return ''; })();
      const snowCount = (lat, lon, month) => {
        const log = []; smap2.focusGeo(lat, lon, 12, 900, 400);
        smap2.drawStrategicMap(mkRec(log), 900, 400, { ...state2, eraMonth: month });
        return setVals(log).filter((v) => v.startsWith('fillStyle=rgba(238,242,240')).length;
      };
      const hCtx2 = { font: '20px serif', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'center', textBaseline: 'middle', letterSpacing: '0px',
        save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, setLineDash() {},
        fillRect() {}, strokeRect() {}, measureText: (tx) => ({ width: String(tx).length * 9 }),
        strokeText() {}, fillText() {} };
      helpers.spacedWidth(hCtx2, '京浜', 'bold 10px sans-serif', 1.2);
      const fontPreserved = hCtx2.font === '20px serif';
      hCtx2.font = '8.5px sans-serif';
      const haloCalls = [];
      hCtx2.strokeText = function () { haloCalls.push(this.strokeStyle); };
      helpers.fillHaloText(hCtx2, '残像', 0, 0, 'rgba(200,220,240,0.05)');
      check('質感第5段階監査: 刻み左右分離・本州の陸色・雪帽の地理季節・ハロー濃度・計測状態',
        portTicks.length >= 5 && airTicks.length >= 5 && !tickOverlap
        && honshuFill.startsWith('rgba(226,216,188')
        && snowCount(-7.2, 110.5, 1) === 0 && snowCount(29, 88, 1) > 0
        && fontPreserved && haloCalls[0] === 'rgba(3,14,24,0.063)'
        && smap2.TERRAIN_REGIONS.length === 103,
        `port=${portTicks.length} air=${airTicks.length} overlap=${tickOverlap} honshu=${honshuFill} halo=${haloCalls[0]} snowJava=${snowCount(-7.2, 110.5, 1)} snowHim=${snowCount(29, 88, 1)} font=${fontPreserved} regions=${smap2.TERRAIN_REGIONS.length}`);
    } finally {
      if (prevP22 === undefined) delete globalThis.Path2D; else globalThis.Path2D = prevP22;
      smap2.focusGeo(35.5, 138, 9, 900, 400);
    }
  }
} catch (e) { check('保守性2回帰', false, e.stack); }

console.log('[収支単一化] 表示netと実処理増減の特性化');
try {
  const resKeys = world.RESOURCE_TYPES.map((r) => r.key);
  const compareBreakdownToProcess = (st) => {
    const before = new Map(st.bases.map((b) => [b.id,
      Object.fromEntries(resKeys.map((k) => [k, b[k] || 0]))]));
    const shown = new Map(st.bases.map((b) => [b.id, api.getBaseResourceBreakdown(b, st.factions)]));
    api.processBaseIndustryAndRefining(st);
    const mismatches = [];
    st.bases.forEach((b) => {
      resKeys.forEach((k) => {
        const row = shown.get(b.id)[k];
        const delta = (b[k] || 0) - before.get(b.id)[k];
        if (!row || row.produced < 0 || row.consumed < 0 || row.net !== row.produced - row.consumed
          || Math.abs(delta - row.net) > 1e-9) {
          mismatches.push(`${b.id}.${k}: delta=${delta} net=${row?.net} produced=${row?.produced} consumed=${row?.consumed}`);
        }
      });
    });
    return mismatches;
  };
  // 初期状態: 全331拠点・全15物資。民需工場の自動復旧は損傷なしのため発生しない
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const mismatches = compareBreakdownToProcess(st);
    check('収支単一化: 初期状態の全331拠点・全15物資で表示net＝実処理増減',
      st.bases.length === 331 && resKeys.length === 15 && mismatches.length === 0,
      mismatches.slice(0, 8).join(' / '));
  }
  // 原料・石炭・屑鉄・工作機械不足と維持消費不足が重なる状態
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.bases.forEach((b, i) => {
      resKeys.forEach((k, j) => { b[k] = (i * 7 + j * 13) % 29; });
    });
    const mismatches = compareBreakdownToProcess(st);
    check('収支単一化: 在庫不足状態でも全拠点・全物資で表示net＝実処理増減',
      mismatches.length === 0, mismatches.slice(0, 8).join(' / '));
  }
  // 備蓄上限到達・上限超過（超過分は廃棄され、在庫は減らない）
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.bases.forEach((b, i) => {
      resKeys.forEach((k) => { b[k] = (b.maxStock?.[k] || 0) + (i % 3) * 123; });
    });
    const mismatches = compareBreakdownToProcess(st);
    check('収支単一化: 備蓄上限・上限超過でも表示net＝実処理増減',
      mismatches.length === 0, mismatches.slice(0, 8).join(' / '));
  }
  // 施設損傷（民需工場は全損にして確率的な自動復旧セメント消費を分離する）
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.bases.forEach((b, i) => {
      b.industryDamage = Object.fromEntries(Object.entries(b.industry || {})
        .map(([fk, lv]) => [fk, fk === 'civilianFactory' ? lv : Math.ceil(lv / 2)]));
      resKeys.forEach((k, j) => { b[k] = (i * 11 + j * 17) % 211; });
    });
    const mismatches = compareBreakdownToProcess(st);
    check('収支単一化: 施設損傷・部分稼働でも表示net＝実処理増減',
      mismatches.length === 0, mismatches.slice(0, 8).join(' / '));
  }
  // 備蓄上限が明示的に0の物資は産出が格納されず、表示と実処理で一致する
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const b = st.bases.find((x) => x.id === 'kitakyushu');
    b.maxStock = { ...b.maxStock, iron: 0 };
    b.iron = 0;
    const shown = api.getBaseResourceBreakdown(b, st.factions).iron;
    api.processBaseIndustryAndRefining(st);
    check('収支単一化: 備蓄上限0では鉄鋼産出が格納されず表示と一致',
      shown.produced === 0 && b.iron === 0
      && b.industryStatus.steelWorks.outputText.includes('備蓄上限'),
      `shown=${JSON.stringify(shown)} status=${b.industryStatus.steelWorks.outputText}`);
  }
  // 施設稼働表示は理論産出ではなく実際に格納された量（上限到達時は備蓄上限と表示）
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const b = st.bases.find((x) => x.id === 'kitakyushu');
    b.iron = b.maxStock.iron;
    api.processBaseIndustryAndRefining(st);
    check('収支単一化: 上限到達時の製鉄所表示は格納量基準になる',
      b.industryStatus.steelWorks.outputText.includes('備蓄上限')
      && !b.industryStatus.steelWorks.outputText.includes('鉄鋼+'),
      b.industryStatus.steelWorks.outputText);
  }
  // 民需工場の自動復旧は確率事象として収支表示から意図的に除外される
  // （起きたターンのみセメントを定数分だけ追加消費し、損傷が1減る）
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.bases.forEach((b) => {
      if ((b.industry?.civilianFactory || 0) > 0) { b.industryDamage = { steelWorks: 1 }; b.cement = 1000; }
    });
    const shown = new Map(st.bases.map((b) => [b.id, api.getBaseResourceBreakdown(b, st.factions).cement.net]));
    const before = new Map(st.bases.map((b) => [b.id, b.cement]));
    api.processBaseIndustryAndRefining(st);
    const repaired = st.bases.filter((b) => (b.industry?.civilianFactory || 0) > 0
      && (b.industryDamage?.steelWorks || 0) === 0);
    const ok = st.bases.every((b) => {
      const diff = (b.cement - before.get(b.id)) - shown.get(b.id);
      return diff === 0 || diff === -api.AUTO_REPAIR_CEMENT_COST;
    });
    check('収支単一化: 自動復旧の追加消費は定数分のみで表示除外が明示される',
      ok && repaired.length > 0, `repaired=${repaired.length}`);
  }
  // 表示計算自体は拠点状態を変更しない（在庫・稼働状態・組織率）
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const snapshot = () => JSON.stringify(st.bases.map((b) => [
      ...resKeys.map((k) => b[k] || 0), b.industryStatus || null,
      (b.groundUnits || []).map((u) => u.orgPct ?? null)
    ]));
    const before = snapshot();
    st.bases.forEach((b) => api.getBaseResourceBreakdown(b, st.factions));
    check('収支単一化: 収支表示の計算は拠点状態を変更しない', snapshot() === before);
  }
} catch (e) { check('収支単一化回帰', false, e.stack); }
console.log('[収支監査] 2026-12-19監査修正の回帰');
try {
  const mk = () => world.createStrategicScenarioState('long_1935_01_01', 'JP');
  { // 石炭不足警告と人造石油×製鉄の競合
    const st = mk(); const b = st.bases.find((x) => x.id === 'kitakyushu');
    b.coal = 0; b.ironOre = 9999; b.scrapIron = 9999;
    const sim = api.simulateBaseIndustry(b, st.factions);
    check('収支監査: 石炭0で製鉄所に石炭不足警告が出る',
      sim.industryStatus.steelWorks.shortageKey === 'coal' && sim.industryStatus.steelWorks.ratio < 1,
      JSON.stringify(sim.industryStatus.steelWorks));
  }
  { // 上限到達時は原料・石炭を廃棄消費しない
    const st = mk(); const b = st.bases.find((x) => x.id === 'kitakyushu');
    b.iron = b.maxStock.iron; b.ammo = b.maxStock.ammo;
    const bd = api.getBaseResourceBreakdown(b, st.factions);
    check('収支監査: 出力上限時は原料・石炭消費が絞られる',
      bd.ironOre.consumed === 0 && bd.scrapIron.consumed === 0,
      `ironOre=${bd.ironOre.consumed} scrap=${bd.scrapIron.consumed} coal=${bd.coal.consumed}`);
  }
  { // 全損施設の表示
    const st = mk(); const b = st.bases.find((x) => x.id === 'kitakyushu');
    b.industryDamage = { militaryFactory: b.industry.militaryFactory, ironMine: 0, steelWorks: b.industry.steelWorks };
    const sim = api.simulateBaseIndustry(b, st.factions);
    check('収支監査: 全損した軍需工場・製鉄所は停止表示で生産枠0',
      sim.industryStatus.militaryFactory.shortageKey === 'damage'
      && sim.industryStatus.militaryFactory.outputText === '停止中'
      && api.getFactoryMaxLines(b) === 0
      && sim.industryStatus.steelWorks.shortageKey === 'damage',
      JSON.stringify(sim.industryStatus.militaryFactory));
    const b2 = st.bases.find((x) => (x.industry?.ironMine || 0) > 0);
    b2.industryDamage = { ironMine: b2.industry.ironMine };
    const sim2 = api.simulateBaseIndustry(b2, st.factions);
    check('収支監査: 全損した一次施設は停止表示になる',
      sim2.industryStatus.ironMine.shortageKey === 'damage' && sim2.industryStatus.ironMine.outputText === '停止中',
      JSON.stringify(sim2.industryStatus.ironMine));
  }
  { // 地上戦中は産業半減、敵・行軍部隊は維持消費に数えない
    const st = mk(); const b = st.bases.find((x) => x.id === 'kitakyushu');
    const normal = api.getBaseResourceBreakdown(b, st.factions).iron.produced;
    b.groundBattle = { active: true };
    const battle = api.getBaseResourceBreakdown(b, st.factions).iron.produced;
    check('収支監査: 地上戦中は産業産出が半減する', battle > 0 && battle <= Math.ceil(normal / 2) + 1,
      `normal=${normal} battle=${battle}`);
    const up0 = api.getBaseUpkeepConsumption(b).food;
    b.groundUnits = [...(b.groundUnits || []),
      { owner: 'US', manpower: 100000, marching: null },
      { owner: 'JP', manpower: 100000, marching: { toBaseId: 'kure' } }];
    check('収支監査: 敵部隊・行軍中部隊は所有者の維持消費に数えない',
      api.getBaseUpkeepConsumption(b).food === up0,
      `before=${up0} after=${api.getBaseUpkeepConsumption(b).food}`);
  }
  { // 上限参照の正本と一次産出・上限式の正本化
    check('収支監査: capOfは明示0を0、欠落を無制限と読む',
      api.capOf({ iron: 0 }, 'iron') === 0 && api.capOf({}, 'iron') === 99999);
    const st = mk();
    const ok = st.bases.every((b) => {
      const prim = world.primaryProductionOf(b.industry || {});
      return Object.entries(prim).every(([k, v]) => (b.prodPerTurn?.[k] || 0) === v)
        && JSON.stringify(b.maxStock) === JSON.stringify(world.buildMaxStockOf(b.industry || {}, b.portLv, b.airbaseLv, b.isDockyard));
    });
    check('収支監査: 全331拠点の一次産出・備蓄上限が係数表の正本と一致', ok);
    const b = st.bases.find((x) => x.id === 'kitakyushu');
    const before = JSON.stringify([b.prodPerTurn, b.maxStock]);
    api.recalculateBaseIndustrialCapacity(b);
    check('収支監査: 産業容量の再計算が冪等', JSON.stringify([b.prodPerTurn, b.maxStock]) === before);
  }
  { // 全国集計・参謀警告の鮮度（読込直後でも現在状態で警告）
    const st = mk();
    st.bases.forEach((b) => { delete b.industryStatus; });
    const b = st.bases.find((x) => x.id === 'kitakyushu');
    b.coal = 0; b.ironOre = 9999; b.scrapIron = 9999;
    const summary = api.getNationalLogisticsSummary(st);
    check('収支監査: 全国集計の不足警告は前ターン値でなく現在状態',
      summary.shortageBases.some((sb) => sb.baseId === 'kitakyushu'
        && sb.alerts.some((a) => a.shortageLabel === '石炭不足')),
      JSON.stringify(summary.shortageBases.slice(0, 3)));
  }
  { // 異常値防御
    const st = mk(); const b = st.bases.find((x) => x.id === 'kitakyushu');
    b.industryDamage = { steelWorks: -5 };
    check('収支監査: 負の損傷で実効LvがLvを超えない',
      api.effectiveIndustryLv(b, 'steelWorks') === b.industry.steelWorks);
    b.iron = NaN; b.coal = -100;
    const bd = api.getBaseResourceBreakdown(b, st.factions);
    check('収支監査: NaN・負数在庫でも収支が有限値になる',
      Object.values(bd).every((r) => Number.isFinite(r.produced) && Number.isFinite(r.consumed) && Number.isFinite(r.net)));
  }
  { // 鉄道石炭の初期均衡（大国が慢性的に枯渇しない）
    const st = mk(); const hist = globalThis.SolomonHistorical;
    hist.ensureHistoricalSystems(st);
    const before = Object.fromEntries(Object.entries(st.historical.railStock).map(([k, v]) => [k, v.coal]));
    for (let i = 0; i < 20; i++) hist.processHistoricalSystems?.(st, []);
    const ratios = Object.entries(before).map(([k, v]) => [k, st.historical.railStock[k].coal / Math.max(1, v)]);
    check('収支監査: 鉄道石炭が20ターンで枯渇域へ落ちない',
      ratios.every(([, r]) => r > 0.75), ratios.map(([k, r]) => `${k}=${r.toFixed(2)}`).join(' '));
  }
  { // 貿易校正表が初期実測と一致し、初期補充が固定される
    const st = mk(); const trade = globalThis.SolomonStrategicTrade;
    let ok = true; const detail = [];
    Object.entries(world.TRADE_EXPORT_CAPACITY).forEach(([partner, items]) => {
      Object.entries(items).forEach(([res, cap]) => {
        const domRef = trade.DOMESTIC_DEMAND_REFERENCE[partner]?.[res];
        if (domRef !== undefined && st.bases.some((b) => b.owner === partner)) {
          const dom = Math.round(trade.partnerDomesticDemand(st, partner, res));
          if (Math.abs(dom - domRef) > 1) { ok = false; detail.push(`${partner}.${res} dom ${dom}!=${domRef}`); }
        }
        const ratioRef = trade.INITIAL_OUTPUT_RATIO[partner]?.[res];
        const ratio = trade.partnerOutputEstimate(st, partner, res) / cap;
        if (ratioRef !== undefined && Math.abs(ratio - ratioRef) > 0.01) { ok = false; detail.push(`${partner}.${res} ratio ${ratio.toFixed(3)}!=${ratioRef}`); }
        if (ratioRef === undefined && ratio > 1.01) { ok = false; detail.push(`${partner}.${res} ratio未登録 ${ratio.toFixed(3)}`); }
      });
    });
    check('収支監査: 貿易校正表が初期実測と一致する', ok, detail.join(' / '));
    check('収支監査: 初期貿易補充スナップショット（TH糧食・AU鉄鉱・SU原油）',
      trade.getTradeSupplyPerTurn(st, 'TH', 'food') === 213
      && trade.getTradeSupplyPerTurn(st, 'AU', 'ironOre') === 174
      && trade.getTradeSupplyPerTurn(st, 'SU', 'crudeOil') === 100,
      `TH=${trade.getTradeSupplyPerTurn(st, 'TH', 'food')} AU=${trade.getTradeSupplyPerTurn(st, 'AU', 'ironOre')} SU=${trade.getTradeSupplyPerTurn(st, 'SU', 'crudeOil')}`);
  }
  { // 使用権拠点の不足が地図バッジで漏れない（ソース確認）
    const mapSrc = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
    check('収支監査: 地図の不足・停泊バッジ判定に使用権を含めない',
      !mapSrc.includes('accessOwner === playerSide || Boolean(logi?.isAlliedFaction'));
    const transportSrc = fs.readFileSync(path.join(root, 'game/strategic-transport.js'), 'utf8');
    const groundSrc = fs.readFileSync(path.join(root, 'data/ground.js'), 'utf8');
    check('収支監査: 上限0を無制限と読む旧式が輸送・揚陸系に残っていない',
      !transportSrc.includes('|| 99999') && !groundSrc.includes('|| 99999'));
  }
} catch (e) { check('収支監査回帰', false, e.stack); }


console.log('[情報設計] 今やるべきこと・研究枠警告');
try {
  const uiTodo = globalThis.SolomonStrategicUI;
  const mkTodoState = () => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1935; st.eraMonth = 1;
    api.ensureFactionProgression(st.factions.JP, 'JP', 1935);
    return st;
  };
  const stTodo = mkTodoState();
  const initial = uiTodo.buildStaffTodoItems(stTodo);
  check('今やるべきこと: 開始直後は研究枠空き(至急)と工場空きが出て優先度順',
    initial[0]?.id === 'research-free' && initial[0].priority === 1
    && initial.some((i) => i.id === 'factory-idle')
    && initial.every((i, idx) => idx === 0 || initial[idx - 1].priority <= i.priority)
    && initial.every((i) => i.title && i.reason && i.action && i.actionLabel),
    JSON.stringify(initial.map((i) => i.id)));
  check('今やるべきこと: 平時の初期配備で前線補給・禁輸・判断の誤警告が出ない',
    !initial.some((i) => ['front-supply', 'embargo', 'decision-pending', 'decision-held', 'formation-idle'].includes(i.id)));
  stTodo.factions.JP.activeResearchKeys = ['x', 'y', 'z', 'w', 'v'];
  stTodo.factoryQueue = [{ baseId: 'tokyo' }];
  stTodo.currentTurn = 10;
  check('今やるべきこと: 研究枠と工場を埋めると該当警告が消える',
    !uiTodo.buildStaffTodoItems(stTodo).some((i) => ['research-free', 'factory-idle', 'start-guide'].includes(i.id)));
  const decIds = Object.keys(globalThis.SolomonHistorical.DECISIONS);
  stTodo.historical.pendingDecisions = [decIds[0]];
  stTodo.historical.heldDecisions = [decIds[1]];
  stTodo.historical.embargo.US = 4;
  const frontBase = stTodo.bases.find((b) => b.owner === 'JP'
    && (b.groundUnits || []).some((u) => u.owner === 'JP' && u.manpower >= 500));
  frontBase.groundBattle = { active: true }; frontBase.ammo = 100; frontBase.food = 0;
  const crisis = uiTodo.buildStaffTodoItems(stTodo);
  check('今やるべきこと: 未判断・全面禁輸・前線補給不足が至急、保留が重要で出る',
    ['decision-pending', 'embargo', 'front-supply'].every((id) => crisis.some((i) => i.id === id && i.priority === 1))
    && crisis.some((i) => i.id === 'decision-held' && i.priority === 2)
    && crisis.find((i) => i.id === 'front-supply')?.baseId === frontBase.id,
    JSON.stringify(crisis.map((i) => `${i.priority}:${i.id}`)));
  const sparse = mkTodoState();
  delete sparse.historical; delete sparse.factoryQueue; delete sparse.buildQueue; delete sparse.tradeContracts;
  sparse.factions = {};
  check('今やるべきこと: 旧セーブ相当の欠落フィールドでも例外なく判定できる',
    Array.isArray(uiTodo.buildStaffTodoItems(sparse)) && uiTodo.buildStaffTodoItems(null).length === 0);
  check('スクショ監査: 工業拠点の原料分布警告と同盟国含む概算明記が出る',
    initial.some((i) => i.id === 'industry-distribution')
    && initial.find((i) => i.id === 'trade-balance')?.reason.includes('同盟国を含む'));
  const stratHtml = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8');
  const commonCss = fs.readFileSync(path.join(root, 'ui/common.css'), 'utf8');
  const stratApp = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  check('スクショ監査: 地域ジャンプボタン削除・レイヤーバー上部移設・左select共通クラス',
    !stratHtml.includes('theater-bar') && !stratHtml.includes('data-theater')
    && !commonCss.includes('.theater-') && !stratApp.includes('theater-bar')
    && stratHtml.includes('id="layer-bar"') && stratHtml.includes('class="quick-jump-select"'));
  check('wiki: 今やるべきこととセーブ差分の項目が検索できる',
    globalThis.SolomonWiki.searchEntries('研究枠空き').some((e) => e.id === 'staff-todo')
    && globalThis.SolomonWiki.searchEntries('差分保存').some((e) => e.id === 'save'));
} catch (e) { check('情報設計回帰', false, e.stack); }


console.log('[生産統一・研究再設計・守備成長]');
try {
  const stP = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const stock = globalThis.SolomonStrategicStockpile;
  const usBase = stP.bases.find((b) => b.owner === 'US' && (b.industry?.militaryFactory || 0) > 0);
  ['aluminum','iron','avgas','ammo','diesel'].forEach((k) => { usBase[k] = 5000; });
  const usAir = world.getAvailableAircraftCatalog(stP, 'US')[0];
  const order = stock.startFactoryProduction(stP, usBase, 'aircraft', usAir.airKey, 'US');
  check('生産統一: AI陣営が自軍工場から発注でき所有者つきジョブになる', order.ok && order.job.owner === 'US', JSON.stringify(order));
  const playerPoolBefore = JSON.stringify(stP.stockpile);
  order.job.daysLeft = 0;
  // 完了処理はターン本体経由（キュー完了フェーズ）
  api.processStrategicTurn(stP);
  const usPool = stock.getFactionStockpile(stP, 'US');
  check('生産統一: 完成品は所有者プールへ入りプレイヤープールへ混入しない',
    (usPool.aircraft[usAir.airKey] || 0) >= (usAir.lotSize || 6) || (stP.bases.filter((b) => b.owner === 'US')
      .reduce((a, b) => a + (b.airUnits?.[usAir.airKey] || 0), 0) > 0), JSON.stringify(usPool));
  check('生産統一: 陣営別プールはセーブ往復で保持されプレイヤー分は重複保存されない', (() => {
    const raw = api.exportStrategicSaveData(stP);
    const parsed = JSON.parse(raw);
    if (parsed.stockpileBySide?.JP) return false;
    const back = api.importStrategicSaveData(raw);
    return Boolean(back.stockpileBySide?.US);
  })());
  const tree = globalThis.SolomonTechTree;
  const stR = world.createStrategicScenarioState('long_1935_01_01', 'CN');
  check('研究再設計: 枠上限5・SU基礎2', tree.getMaxResearchSlots({ techBonuses: { researchSlotsBonus: 9 } }, 'JP') === 5
    && tree.getMaxResearchSlots(stR.factions.SU, 'SU') === 2);
  check('研究再設計: LEGACY付与は設計開始年到達前には発動しない', (() => {
    const f = { unlockedTechs: ['us_air_monoplane_37'], unlockedDoctrines: [], techProgress: {}, activeResearchKeys: [], techBonuses: {}, doctrine: { formationBonuses: {} } };
    tree.ensureFactionProgression(f, 'US', 1937);
    return !f.unlockedTechs.includes('us_wpn_sbd3');
  })());
  check('技術再編: 廃止ノード移行はlegacyGrantsApplied済みでも発動し前提閉包を付与', (() => {
    const f = { unlockedTechs: ['jp_air_1936', 'jp_air_kate_mavis', 'jp_air_1940', 'jp_air_range_agile'], unlockedDoctrines: [], techProgress: { jp_air_ginga: 100 }, activeResearchKeys: ['jp_air_ginga'], legacyGrantsApplied: true, techBonuses: {}, doctrine: { formationBonuses: {} } };
    tree.ensureFactionProgression(f, 'JP', 1944);
    return f.unlockedTechs.includes('jp_wpn_zero_21') && f.unlockedTechs.includes('jp_wpn_betty')
      && f.unlockedTechs.includes('jp_air_range_agile') && !f.unlockedTechs.includes('jp_air_1940')
      && f.techProgress.jp_wpn_p1y === 100 && !('jp_air_ginga' in f.techProgress);
  })());
  check('技術再編: 戦訓倍率圧縮と暗号・対潜の史実逆転是正', (() => {
    const jp = tree.DOCTRINE_TREE_DEFS.JP, us = tree.DOCTRINE_TREE_DEFS.US;
    const maxBonus = Math.max(...[...jp, ...us].flatMap((n) => Object.values(n.bonus || {})));
    const jpTech = Object.fromEntries(tree.TECH_TREE_DEFS.JP.map((n) => [n.key, n]));
    const usTech = Object.fromEntries(tree.TECH_TREE_DEFS.US.map((n) => [n.key, n]));
    return maxBonus <= 1.18
      && jpTech.jp_sci_crypto_2.effect.antiSigintBonus < usTech.us_sci_magic_crypto.effect.antiSigintBonus
      && jpTech.jp_nav_escort_kaibokan.effect.shipAswMul < usTech.us_hedgehog_asw.effect.shipAswMul
      && !jpTech.jp_nav_i201_highspeed.effect.shipAswMul && !usTech.us_balao_fleet_sub.effect.shipAswMul
      && jp.find((n) => n.key === 'jp_doc_asw_convoy').prereq.includes('jp_doc_escort_force_42')
      && usTech.us_sci_qc_sonar && usTech.us_sci_manhattan.effect.nukeUnlocked;
  })());
  check('戦訓拡充: 日米とも1935年・10pt級の序盤戦訓が4件あり前提なし', (() => {
    const early = (defs) => defs.filter((n) => n.minYear <= 1935 && n.costPts <= 10);
    return tree.DOCTRINE_TREE_DEFS.JP.length === 35 && tree.DOCTRINE_TREE_DEFS.US.length === 32
      && early(tree.DOCTRINE_TREE_DEFS.JP).length === 4 && early(tree.DOCTRINE_TREE_DEFS.US).length === 4
      && [...early(tree.DOCTRINE_TREE_DEFS.JP), ...early(tree.DOCTRINE_TREE_DEFS.US)]
        .every((n) => n.costPts === tree.DOCTRINE_BALANCE.earlyCostPts && !(n.prereq || []).length);
  })());
  check('戦訓拡充: キー重複なし・前提実在・循環なし・配置マス重複なし・排他相手実在', (() => {
    for (const side of ['JP', 'US']) {
      const defs = tree.DOCTRINE_TREE_DEFS[side];
      const keys = new Set(defs.map((n) => n.key));
      if (keys.size !== defs.length) return false;
      const cells = new Set(defs.map((n) => `${n.tier}/${n.col}`));
      if (cells.size !== defs.length) return false;
      const byKey = Object.fromEntries(defs.map((n) => [n.key, n]));
      for (const n of defs) {
        if (!(n.prereq || []).every((k) => keys.has(k))) return false;
        if (!(n.mutuallyExclusive || []).every((k) => keys.has(k))) return false;
        if (!(n.costPts > 0) || n.tier < 0 || n.tier > 5 || n.col < 0 || n.col > 7) return false;
        // 循環検出（DFS）
        const seen = new Set(); const stack = [...(n.prereq || [])];
        while (stack.length) {
          const k = stack.pop();
          if (k === n.key) return false;
          if (seen.has(k)) continue;
          seen.add(k); stack.push(...(byKey[k]?.prereq || []));
        }
      }
    }
    return true;
  })());
  check('戦訓拡充: 効果上限（陣形1.18・上陸効率JP1.07/US1.17・掃海JP0.18/US0.45・索敵線上限+2）', (() => {
    const all = [...tree.DOCTRINE_TREE_DEFS.JP, ...tree.DOCTRINE_TREE_DEFS.US];
    const maxBonus = Math.max(...all.flatMap((n) => Object.values(n.bonus || {})));
    const mk = (side) => {
      const f = { unlockedTechs: [], unlockedDoctrines: tree.DOCTRINE_TREE_DEFS[side].map((n) => n.key), techBonuses: {}, doctrine: {} };
      tree.recalculateFactionModifiers(f, side);
      return f;
    };
    const jpF = mk('JP'), usF = mk('US');
    return maxBonus <= tree.DOCTRINE_BALANCE.maxFormationBonus
      && jpF.doctrine.amphibPrep.efficiencyMul === 1.07 && usF.doctrine.amphibPrep.efficiencyMul === 1.17
      && jpF.doctrine.amphibPrep.mineClearProb === 0.18 && usF.doctrine.amphibPrep.mineClearProb === 0.45
      && jpF.doctrine.recon.maxLinesBonus <= 2 && usF.doctrine.recon.maxLinesBonus <= 2
      && jpF.techBonuses.groundDefenseMul === 1.08 && jpF.techBonuses.groundAttackMul === 1.04;
  })());
  check('戦訓拡充: 旧セーブ相当（新規未取得）でも既存取得が壊れず、索敵効果が詳細表示に出る', (() => {
    const f = { unlockedTechs: [], unlockedDoctrines: ['jp_doc_night_torp', 'jp_doc_floatplane_search'], techProgress: {}, activeResearchKeys: [], techBonuses: {}, doctrine: {} };
    tree.ensureFactionProgression(f, 'JP', 1938);
    tree.recalculateFactionModifiers(f, 'JP');
    const node = tree.DOCTRINE_TREE_DEFS.JP.find((n) => n.key === 'jp_doc_flying_boat_patrol_38');
    const det = tree.getNodeEffectDetails({ ...node, nodeType: 'doctrine' }, 'JP', f);
    const detText = JSON.stringify(det);
    return f.unlockedDoctrines.includes('jp_doc_night_torp')
      && !f.unlockedDoctrines.includes('jp_doc_long_range_gunnery_35')
      && detText.includes('索敵線上限');
  })());
  check('戦訓拡充: AIは安い序盤戦訓から取得する', (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const us = st.factions.US;
    us.doctrinePoints = 10; us.unlockedDoctrines = [];
    tree.advanceFactionResearchAndDoctrine(st, 3);
    return us.unlockedDoctrines.length === 1
      && tree.DOCTRINE_TREE_DEFS.US.find((n) => n.key === us.unlockedDoctrines[0]).costPts === 10;
  })());
  check('戦訓監査: 死に成分なし（前提・基礎値に支配される成分を表示しない）', (() => {
    const byKey = (side, k) => tree.DOCTRINE_TREE_DEFS[side].find((n) => n.key === k);
    return !byKey('JP', 'jp_doc_army_artillery_38').amphibPrep
      && byKey('JP', 'jp_doc_sub_recon_39').bonus.evasionMul > byKey('JP', 'jp_doc_sub_screen').bonus.evasionMul
      && !byKey('JP', 'jp_doc_floatplane_search').recon.floatplaneSearch
      && !byKey('US', 'us_doc_shadow_contact').recon.detectionMul
      && !byKey('US', 'us_doc_amphib_fire').amphibPrep.allowedRoles
      && !byKey('JP', 'jp_doc_amphib_support').amphibPrep.suppressHours;
  })());
  check('戦訓監査: 旧セーブの排他両取得是正・欠落時一括付与なし・異常ポイント正規化', (() => {
    const f = { unlockedTechs: [], unlockedDoctrines: ['jp_doc_big_gun_decisive', 'jp_doc_carrier_mass', 'unknown_key', 'jp_doc_big_gun_decisive'], techProgress: {}, activeResearchKeys: [], techBonuses: {}, doctrine: {}, doctrinePoints: NaN };
    tree.ensureFactionProgression(f, 'JP', 1944);
    const g = { unlockedTechs: [], techProgress: {}, activeResearchKeys: [], techBonuses: {}, doctrine: {} };
    tree.ensureFactionProgression(g, 'JP', 1944);
    return f.unlockedDoctrines.length === 1 && f.doctrinePoints === 30 && g.unlockedDoctrines.length === 0;
  })());
  check('戦訓監査: AIは節目戦訓へ貯蓄し安い戦訓で割り込まない', (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'US');
    st.eraYear = 1943;
    const jp = st.factions.JP;
    jp.unlockedDoctrines = ['jp_doc_asw_listening_35', 'jp_doc_escort_force_42'];
    jp.doctrinePoints = 50; // 海上護衛総司令部75ptへ貯蓄中（安い未取得があっても買わない）
    tree.advanceFactionResearchAndDoctrine(st, 3);
    const saved = jp.unlockedDoctrines.length === 2 && jp.doctrinePoints > 50;
    jp.doctrinePoints = 80;
    tree.advanceFactionResearchAndDoctrine(st, 3);
    return saved && jp.unlockedDoctrines.includes('jp_doc_asw_convoy');
  })());
  const stG = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const batavia = stG.bases.find((b) => b.id === 'jakarta');
  const beforeEst = (batavia.groundUnits || []).reduce((a, u) => a + (u.establishment || u.manpower || 0), 0);
  stG.eraYear = 1941; stG.eraMonth = 12;
  globalThis.SolomonHistorical.processGarrisonGrowth(stG, []);
  const smoothedEst = (batavia.groundUnits || []).reduce((a, u) => a + (u.establishment || 0), 0);
  for (let i = 0; i < 40; i++) globalThis.SolomonHistorical.processGarrisonGrowth(stG, []);
  const afterEst = (batavia.groundUnits || []).reduce((a, u) => a + (u.establishment || 0), 0);
  const bandungEst = (stG.bases.find((b) => b.id === 'bandung').groundUnits || []).reduce((a, u) => a + (u.establishment || 0), 0);
  check('守備成長: jakartaは平滑化しつつ15,000を超えず到達する',
    smoothedEst > beforeEst && smoothedEst < 15000 && afterEst <= 15000 && afterEst + bandungEst >= 13000, // バンドン分割で初期6,600+2,500
    `${beforeEst}->${smoothedEst}->${afterEst}`);
  const sing = stG.bases.find((b) => b.id === 'singapore');
  check('守備成長: 前進派遣が編成ジョブ経由で開始される',
    (stG.facilityQueue || []).some((q) => q.kind === 'unitFormation' && q.baseId === 'singapore')
    || Boolean(stG.historical.garrisonDispatchDone && Object.keys(stG.historical.garrisonDispatchDone).length),
    JSON.stringify(stG.historical.garrisonDispatchDone));

  // --- 監査修正回帰 ---
  const hist = globalThis.SolomonHistorical;
  check('監査: TH守備第一段階は1940-10', JSON.stringify(hist.GARRISON_GROWTH.TH[0]) === JSON.stringify([1940, 10, 1.35]),
    JSON.stringify(hist.GARRISON_GROWTH.TH[0]));
  check('監査: FR研究枠表示は1', world.STRATEGIC_FACTION_PROFILES.FR.researchSlots === 1);
  // 守備倍率・役割配分・条件連動（2026-12-16調整）
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1941; st.eraMonth = 12;
    // 未開戦1941年12月: 米国は条件連動で2.8倍上限（開戦後は経過で追いつく）
    for (let i = 0; i < 60; i++) hist.processGarrisonGrowth(st, []);
    const estBy = {};
    st.bases.forEach((b) => (b.groundUnits || []).forEach((u) => {
      estBy[u.owner] = (estBy[u.owner] || 0) + (u.establishment || u.manpower || 0);
    }));
    const baseEst = (id) => (st.bases.find((b) => b.id === id).groundUnits || [])
      .reduce((a, u) => a + (u.establishment || 0), 0);
    check('守備倍率: 1941年12月定員が設計目標帯に入る',
      estBy.NL >= 45000 && estBy.NL <= 55000 && estBy.FR >= 38000 && estBy.FR <= 45000
      && estBy.TH >= 30000 && estBy.TH <= 36000 && estBy.UK >= 150000 && estBy.UK <= 175000
      && estBy.AU >= 55000 && estBy.AU <= 70000 && estBy.US >= 40000 && estBy.US <= 45000,
      JSON.stringify(estBy));
    check('守備配分: 首都集中を緩め油田・前線へ寄せる',
      baseEst('jakarta') <= 15000 && baseEst('batavia') + baseEst('bintan') >= 2500 && baseEst('bangkok') <= 14000
      && baseEst('hat_yai') + baseEst('songkhla') + baseEst('prachuap') + baseEst('chumphon') >= 1500 && baseEst('singapore') >= 5500 && baseEst('manila') + baseEst('clark') + baseEst('lingayen') >= 5500,
      JSON.stringify({ jakarta: baseEst('jakarta'), palembang: baseEst('batavia'), bangkok: baseEst('bangkok'), hatYai: baseEst('hat_yai'), singapore: baseEst('singapore'), manila: baseEst('manila') }));
    // 条件連動: 交戦中は追加動員、仏印は1940年6月以降無効
    const stWar = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stWar.eraYear = 1941; stWar.eraMonth = 12;
    globalThis.SolomonHistorical.setPair(stWar, 'JP', 'NL', { war: true, alignment: 'hostile' }); globalThis.SolomonHistorical.setPair(stWar, 'JP', 'FR', { war: true, alignment: 'hostile' });
    for (let i = 0; i < 60; i++) hist.processGarrisonGrowth(stWar, []);
    const warEst = (id) => (stWar.bases.find((b) => b.id === id).groundUnits || [])
      .filter((u) => u.owner !== 'JP').reduce((a, u) => a + (u.establishment || 0), 0);
    check('守備条件連動: 交戦で追加動員し仏印は補給途絶で増えない',
      warEst('soerabaja') > baseEst('soerabaja') && warEst('saigon') === baseEst('saigon'),
      JSON.stringify({ soerabaja: [baseEst('soerabaja'), warEst('soerabaja')], saigon: [baseEst('saigon'), warEst('saigon')] }));
    // 監査: 条件連動の失効で定員がラチェットしない（仏印1940年6月以降）
    const stFr = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stFr.eraYear = 1940; stFr.eraMonth = 5;
    globalThis.SolomonHistorical.setPair(stFr, 'DE', 'FR', { war: true, alignment: 'hostile' });
    if (stFr.historical.mobilization.FR) stFr.historical.mobilization.FR.level = 3;
    for (let i = 0; i < 60; i++) hist.processGarrisonGrowth(stFr, []);
    const frEst = (st) => ['saigon', 'phnom_penh'].reduce((sum, id) => sum + (st.bases.find((b) => b.id === id).groundUnits || [])
      .reduce((a, u) => a + (u.establishment || 0), 0), 0);
    const frBefore = frEst(stFr);
    stFr.eraYear = 1941; stFr.eraMonth = 12;
    for (let i = 0; i < 60; i++) hist.processGarrisonGrowth(stFr, []);
    check('監査: 仏印定員は補給途絶後に条件連動分が残らない',
      frEst(stFr) <= baseEst('saigon') + baseEst('phnom_penh') + 1 && frBefore > 9000,
      JSON.stringify({ frBefore, frAfter: frEst(stFr), peace: baseEst('saigon') + baseEst('phnom_penh') }));
    check('監査: 条件連動は上限10%・ソ連成長は1945年増強',
      hist.GARRISON_BALANCE.maxConditionBonus === 0.10
      && JSON.stringify(hist.GARRISON_GROWTH.SU) === JSON.stringify([[1938, 7, 1.15], [1939, 9, 1.3], [1941, 6, 1.45], [1943, 1, 1.55], [1945, 1, 2.1], [1945, 5, 2.6]]),
      JSON.stringify(hist.GARRISON_BALANCE.maxConditionBonus));
    const inv = globalThis.SolomonStrategicAI.INVASION_BALANCE;
    check('侵攻比率: 派遣上限拡大と本土ゲート維持',
      inv.maxEmbark.from1940 === 20000 && inv.maxEmbark.from1942 === 26000
      && inv.requiredRatio.fortified === 1.5 && inv.requiredRatioFloor.fortified === 1.2
      && inv.homelandRatio === 1.7 && inv.homelandMinYear === 1944,
      JSON.stringify(inv));
  })();
  // 陸軍総量の史実規模化（英印軍・満州国軍・ソ連極東軍）と艦艇5隻（2026-12-17）
  (() => {
    const bal = hist.GARRISON_BALANCE;
    check('英印軍: インド後方は志願軍拡大倍率・正面はUK一般倍率で分離',
      bal.indiaBases.length === 14 && bal.indiaGrowth[bal.indiaGrowth.length - 1][2] === 7.0
      && hist.GARRISON_GROWTH.UK[hist.GARRISON_GROWTH.UK.length - 1][2] === 2.2
      && bal.unitCapBySide.UK === 26000 && bal.unitCapBySide.SU === 28000);
    check('満州国軍: 1940年徴兵開始を軸に段階成長する',
      JSON.stringify(hist.GARRISON_GROWTH.MAN) === JSON.stringify([[1937, 7, 1.15], [1940, 4, 1.5], [1941, 12, 1.8], [1943, 1, 2.15], [1945, 1, 2.0]]));
    const disp = hist.FORWARD_DISPATCH;
    const count = (side, minYear) => disp.filter((d) => d[2] === side && d[0] >= minYear).length;
    check('増勢派遣: 英印軍師団新編・満州国軍・ソ連東送の編成派遣が登録されている',
      disp.filter((d) => d[2] === 'UK' && bal.indiaBases.includes(d[3])).length === 8
      && count('MAN', 1940) === 6 && disp.filter((d) => d[2] === 'SU' && d[0] === 1945).length === 3);
    // 1945年1月の定員骨格: インド後方は大きく、シンガポール正面は上陸成立帯に留まる
    const st45 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st45.eraYear = 1945; st45.eraMonth = 1;
    for (let i = 0; i < 80; i++) hist.processGarrisonGrowth(st45, []);
    const estAt = (id) => (st45.bases.find((b) => b.id === id).groundUnits || [])
      .reduce((a, u) => a + (u.establishment || 0), 0);
    const indiaEst = bal.indiaBases.reduce((a, id) => a + estAt(id), 0);
    check('英印軍: 1945年インド後方定員が骨格規模へ届き正面は過大でない',
      indiaEst >= 200000 && indiaEst <= 260000 && estAt('singapore') <= 12000 && estAt('rangoon') <= 11000,
      JSON.stringify({ indiaEst, singapore: estAt('singapore'), rangoon: estAt('rangoon') }));
    // 増員は無原資でない: 補充で人的資源プールが減り装備充足が希釈される
    const stFill = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stFill.eraYear = 1943; stFill.eraMonth = 6; stFill.historical.mobilization.UK.level = 2;
    const poolBefore = stFill.historical.mobilization.UK.manpower;
    for (let i = 0; i < 60; i++) { hist.processGarrisonGrowth(stFill, []); hist.processGroundReplenishment(stFill, []); }
    const delhiInf = stFill.bases.find((b) => b.id === 'delhi').groundUnits
      .filter((u) => u.category === 'infantry').sort((a, b) => b.manpower - a.manpower)[0];
    check('英印軍: 増員は人的資源を消費し装備充足が希釈される（無原資生成でない）',
      stFill.historical.mobilization.UK.manpower < poolBefore && delhiInf.manpower > 10000
      && (delhiInf.equipmentFill || 1) < 0.82,
      JSON.stringify({ pool: [poolBefore, Math.round(stFill.historical.mobilization.UK.manpower)], men: Math.round(delhiInf.manpower), fill: delhiInf.equipmentFill }));
    // ソ連: 対独戦中は1.3上限で頭打ち、1945年5月解放後は東送で厚くなる
    const stSu = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stSu.historical.flags = { ...(stSu.historical.flags || {}), pacificWar: true };
    stSu.eraYear = 1943; stSu.eraMonth = 6;
    const suCapped = hist.conditionalGarrisonFactor(stSu, 'SU', 2.6);
    stSu.eraYear = 1945; stSu.eraMonth = 6;
    const suReleased = hist.conditionalGarrisonFactor(stSu, 'SU', 2.6);
    check('ソ連極東軍: 対独戦中は頭打ち・1945年5月以降に解放される',
      suCapped === 1.3 && suReleased === 2.6 && hist.suFarEastCapMul(stSu) === 1,
      JSON.stringify({ suCapped, suReleased }));
    // 艦艇5隻: 1935年1月1日の実在・配備に基づく初期配置と解禁年
    const st35 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const placed = st35.fleets.flatMap((f) => f.ships.map((s) => ({ name: s.name, classKey: s.classKey, baseId: f.dockedBaseId })));
    const has = (name, baseId) => placed.some((s) => s.name === name && s.baseId === baseId);
    check('艦艇: 夕張は横須賀警備隊・デ・ゼーヴェン・プロヴィンシェンはスラバヤに初期配置',
      has('夕張', 'yokosuka') && has('デ・ゼーヴェン・プロヴィンシェン', 'soerabaja'));
    check('艦艇: イーグル・ベアルン・レンジャーは1935年1月に太平洋初期配置なし',
      !placed.some((s) => ['uk_eagle_cv', 'bearn_cv', 'ranger_cv'].includes(s.classKey)));
    const rangerQ = (st35.buildQueue || []).filter((q) => q.classKey === 'ranger_cv');
    check('艦艇: レンジャーは1935年4月サンディエゴ到着を建造キューで表し二重建造不可',
      rangerQ.length === 1 && rangerQ[0].baseId === 'san_diego' && rangerQ[0].daysLeft === 104
      && !world.getAvailableBuildCatalog(st35, 'US').some((c) => c.classKey === 'ranger_cv'));
    const ships = globalThis.SolomonShips.SHIP_CLASSES;
    check('艦艇: イーグル建造解禁1937年・識別掲載1935年、ベアルンは1945年輸送艦のまま',
      ships.uk_eagle_cv.build.minYear === 1937 && ships.uk_eagle_cv.build.catalogYear === 1935
      && ships.bearn_cv.build.minYear === 1945
      && !world.getAvailableBuildCatalog(st35, 'UK').some((c) => c.classKey === 'uk_eagle_cv'));
    st35.eraYear = 1937;
    check('艦艇: イーグルは1937年に建造（極東再派遣）可能になる',
      world.getAvailableBuildCatalog(st35, 'UK').some((c) => c.classKey === 'uk_eagle_cv'));
  })();
  // 分割合併保存
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const base = st.bases.find((b) => b.id === 'jakarta');
    base.groundUnits.forEach((u) => { u.garrisonBaseEst = u.establishment || u.manpower || 0; u.skilledInvested = 1000; });
    const u0 = base.groundUnits[0];
    u0.abstractEquipment = { bofors_40mm: 5 };
    u0.equipment = { ...(u0.equipment || {}), bofors_40mm: 10 };
    const sum = (units, k) => units.reduce((a, u) => a + (u[k] || 0), 0);
    const before = { est: sum(base.groundUnits, 'garrisonBaseEst'), skilled: sum(base.groundUnits, 'skilledInvested') };
    const split = globalThis.SolomonGround.splitUnitByBranch(base, u0.id);
    const afterSplit = { est: sum(base.groundUnits, 'garrisonBaseEst'), skilled: sum(base.groundUnits, 'skilledInvested') };
    check('監査: 分割でgarrisonBaseEst/skilledInvested按分保存',
      Math.abs(before.est - afterSplit.est) <= base.groundUnits.length
      && Math.abs(before.skilled - afterSplit.skilled) <= base.groundUnits.length,
      JSON.stringify({ before, afterSplit, split: Boolean(split) }));
    const units = base.groundUnits.filter((u) => u.owner === 'NL');
    if (units.length >= 2) {
      units[1].category = units[0].category;
      units[1].garrisonGrowth = 123;
      const estBefore = sum(units, 'garrisonBaseEst');
      const r = hist.mergeGroundUnits(st, base.id, units[0].id);
      check('監査: 合併でgarrisonBaseEst比例保存・garrisonGrowth移行',
        r.ok && Math.abs(sum(base.groundUnits.filter((u) => u.owner === 'NL'), 'garrisonBaseEst') - estBefore) <= 2
        && (units[0].garrisonGrowth || 0) > 0, JSON.stringify({ r, estBefore, estAfter: sum(base.groundUnits.filter((u) => u.owner === 'NL'), 'garrisonBaseEst'), growth: units[0].garrisonGrowth }));
    }
  })();
  // 敵同居延期
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const base = st.bases.find((b) => b.id === 'jakarta');
    st.eraYear = 1941; st.eraMonth = 12;
    const est0 = base.groundUnits.reduce((a, u) => a + (u.establishment || 0), 0);
    globalThis.SolomonHistorical.setPair(st, 'JP', 'NL', { war: true, alignment: 'hostile' });
    base.groundUnits.push({ id: 'enemy_probe', name: '敵部隊', owner: 'JP', category: 'infantry', manpower: 500, orgPct: 100, equipment: {} });
    hist.processGarrisonGrowth(st, []);
    const est1 = base.groundUnits.filter((u) => u.owner === 'NL').reduce((a, u) => a + (u.establishment || 0), 0);
    check('監査: 敵同居で守備成長延期', est1 === est0, `${est0}->${est1}`);
  })();
  // 抽象装備: 未解禁・候補なし上限・返納分離
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    const tpl = { manpower: 6000, equipment: { artillery: 24, armor: 12 } };
    const r = hist.resolveFormationEquipment(st, 'NL', tpl);
    const abstractKeys = Object.keys(r.equipmentAbstract || {});
    const groundTypes = globalThis.SolomonGround.GROUND_WEAPON_TYPES;
    const lockedGranted = abstractKeys.filter((k) => {
      const req = groundTypes[k]?.build?.reqTech;
      return req && !(st.factions.NL?.unlockedTechs || []).includes(req);
    });
    check('監査: 未解禁兵器を抽象給付しない', lockedGranted.length === 0, lockedGranted.join(','));
    const pool = stock.getFactionStockpile(st, 'NL');
    const beforePool = JSON.stringify(pool.weapons);
    hist.returnEquipmentToPool(st, 'NL', r.equipment, 1, r.equipmentAbstract);
    const returned = Object.entries(pool.weapons).reduce((a, [k, v]) => a + v - (JSON.parse(beforePool)[k] || 0), 0);
    const realTotal = Object.entries(r.equipment).reduce((a, [k, v]) => a + v - (r.equipmentAbstract[k] || 0), 0);
    check('監査: 返納は実プール分のみ（抽象分は実在庫化しない）', returned === realTotal, `${returned} vs real ${realTotal}`);
  })();
  // LEGACY一度だけ
  (() => {
    const f = { unlockedTechs: [], unlockedDoctrines: [], techProgress: {}, activeResearchKeys: [], techBonuses: {}, doctrine: { formationBonuses: {} } };
    tree.ensureFactionProgression(f, 'US', 1944);
    f.unlockedTechs.push('us_air_navy_priority');
    tree.ensureFactionProgression(f, 'US', 1944);
    check('監査: LEGACY無料カスケード停止（移行後研究で後継が無料解禁されない）',
      !f.unlockedTechs.includes('us_wpn_f6f5'), f.unlockedTechs.join(','));
  })();
  // 研究繰越: 次ターン新規のみ・失効
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const f = st.factions.JP;
    tree.ensureFactionProgression(f, 'JP', 1935);
    f.researchCarryQueue = [{ days: 20, forTurn: (st.currentTurn || 1) + 1, slot: 0 }, { days: 99, forTurn: 1, slot: 1 }];
    tree.ensureFactionProgression(f, 'JP', 1935);
    check('監査: 繰越セーブ正規化（上限30・不正除去）',
      f.researchCarryQueue.every((e) => e.days <= 30), JSON.stringify(f.researchCarryQueue));
  })();
  // 中国予約/納入分離
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const cnBase = st.bases.find((b) => b.owner === 'CN' && (b.industry?.militaryFactory || 0) > 0)
      || st.bases.find((b) => b.owner === 'CN');
    cnBase.industry = { ...(cnBase.industry || {}), militaryFactory: Math.max(2, cnBase.industry?.militaryFactory || 0) };
    ['aluminum', 'iron', 'avgas', 'ammo', 'diesel'].forEach((k) => { cnBase[k] = 9999; });
    const cat = world.getAvailableGroundCatalog(st, 'CN').filter((c) => c.procurement?.totalCap);
    if (cat.length) {
      const entry = cat[0];
      const r = stock.startFactoryProduction(st, cnBase, 'ground', entry.weaponKey, 'CN');
      const cp = st.chinaProcurement;
      check('監査: 中国生産は予約計上し納入と分離',
        !r.ok || ((cp.reservedByKey[entry.weaponKey] || 0) === r.job.lotSize
          && !(cp.deliveredByKey[entry.weaponKey] > 0 && r.job.lotSize > 0 && cp.deliveredByKey[entry.weaponKey] === r.job.lotSize && !cp.reservedByKey[entry.weaponKey])),
        JSON.stringify({ ok: r.ok, reserved: cp?.reservedByKey, delivered: cp?.deliveredByKey }));
    } else check('監査: 中国生産は予約計上し納入と分離', true, '候補なし');
  })();
  // セーブ旧形式正規化
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.factoryQueue = [{ baseId: 'tokyo', itemKey: 'zero_21', lotSize: 'x' }, null, { foo: 1 }];
    st.stockpileBySide = { US: { aircraft: { f4f4: -3, pby_5: 5.7, undefined: 12 }, weapons: null } };
    const raw = api.exportStrategicSaveData(st);
    const back = api.importStrategicSaveData(raw);
    check('監査: 旧セーブ工場ジョブ・全陣営プール正規化',
      back.factoryQueue.length === 1 && back.factoryQueue[0].owner === 'JP' && back.factoryQueue[0].lotSize > 0
      && back.stockpileBySide.US.aircraft.pby_5 === 5 && !back.stockpileBySide.US.aircraft.undefined && !back.stockpileBySide.US.aircraft.f4f4,
      JSON.stringify({ q: back.factoryQueue, pool: back.stockpileBySide.US }));
  })();
  // 研究候補0警告抑制
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    api.ensureFactionProgression(st.factions.JP, 'JP', 1935);
    st.factions.JP.activeResearchKeys = [];
    st.factions.JP.unlockedTechs = ['__all__'];
    // 全ノード解禁相当にする
    const tabs = globalThis.SolomonTechTree.TREE_TABS.map((t) => t.key);
    const all = tabs.flatMap((t) => api.getTreeNodesByTab('JP', t).map((n) => n.key));
    st.factions.JP.unlockedTechs = all;
    st.factions.JP.unlockedDoctrines = all;
    const items = globalThis.SolomonStrategicUI.buildStaffTodoItems(st);
    check('監査: 研究候補0で枠空き警告抑制', !items.some((i) => i.id === 'research-free'),
      JSON.stringify(items.map((i) => i.id)));
  })();
  // 派遣期限・プレイヤー自動消費なし（ログ通知）
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    const logs = [];
    st.eraYear = 1943; st.eraMonth = 6; // シンガポール派遣期限(1941-12+18ヶ月)超過後
    hist.processGarrisonGrowth(st, logs);
    const singJobs = (st.facilityQueue || []).filter((q) => q.kind === 'unitFormation' && q.baseId === 'singapore' && q.owner === 'JP');
    check('監査: プレイヤー陣営へ前進派遣を自動編成しない', singJobs.length === 0,
      JSON.stringify(st.historical.garrisonDispatchDone));
  })();
} catch (e) { check('生産統一・研究・守備回帰', false, e.stack); }


// 英国オフマップ化（A案）回帰
try {
  const ai = globalThis.SolomonStrategicAI, econ = globalThis.SolomonStrategicEconomy,
    stock = globalThis.SolomonStrategicStockpile;
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    const sg = st.bases.find((b) => b.id === 'singapore');
    check('英オフマップ: 東洋造船所で主力艦建造不可・小艦艇可',
      econ.startShipConstruction(st, sg, 'uk_county_kent_ca').ok === false
      && econ.startShipConstruction(st, sg, 'uk_insect_gunboat').ok === true);
    check('英オフマップ: 現地工場は航空機・重装備不可、軽装備可',
      stock.startFactoryProduction(st, sg, 'aircraft', 'westland_wapiti', 'UK').ok === false
      && stock.startFactoryProduction(st, sg, 'ground', 'uk_18pdr', 'UK').ok === false
      && stock.startFactoryProduction(st, sg, 'ground', 'uk_lee_enfield_set', 'UK').ok === true);
    const allocAt = (y, m) => { st.eraYear = y; st.eraMonth = m; return ai.ukOffmapEra(st).alloc; };
    check('英オフマップ: 欧州情勢で東洋配分率が細り独降伏で回復',
      allocAt(1940, 7) < allocAt(1939, 10) && allocAt(1940, 7) < allocAt(1941, 7)
      && allocAt(1945, 6) > allocAt(1944, 1));
  })();
  (() => {
    // シンガポール・香港陥落後も本土枠→輸送→トリンコマリー到着が続く
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1942; st.eraMonth = 3;
    ['singapore', 'hong_kong'].forEach((id) => { st.bases.find((b) => b.id === id).owner = 'JP'; });
    const entry = world.getAvailableGroundCatalog(st, 'UK').find((c) => c.weaponKey === 'uk_25pdr');
    const ordered = ai.startUkOffmapJob(st, 'ground', entry);
    for (let i = 0; i < 60; i++) ai.processUkOffmap(st, [], 3);
    check('英オフマップ: 星港陥落後も重装備が到着しプールへ入る',
      ordered.ok && (st.stockpileBySide?.UK?.weapons?.uk_25pdr || 0) === entry.lotSize
      && st.ukOffmap.totals.ground === entry.lotSize && st.ukOffmap.queue.length === 0,
      JSON.stringify({ pool: st.stockpileBySide?.UK, totals: st.ukOffmap.totals }));
    // 船腹ゼロでは輸送が止まる（消滅しない）
    st.historical.shipping.UK.cargo = 0;
    const airEntry = world.getAvailableAircraftCatalog(st, 'UK').find((c) => c.airKey === 'uk_buffalo_1');
    ai.startUkOffmapJob(st, 'aircraft', airEntry);
    for (let i = 0; i < 40; i++) ai.processUkOffmap(st, [], 3);
    check('英オフマップ: 船腹ゼロで輸送待機し到着しない',
      st.ukOffmap.queue.length === 1 && st.ukOffmap.queue[0].phase === 'transit'
      && st.ukOffmap.queue[0].waitingShipping === true && st.ukOffmap.totals.aircraft === 0,
      JSON.stringify(st.ukOffmap.queue));
  })();
  (() => {
    // 旧セーブ移行: 東洋で建造中だった主力艦・航空機は本土枠へ引き継ぐ
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.buildQueue.push({ id: 'legacy1', baseId: 'singapore', owner: 'UK', classKey: 'uk_county_kent_ca', shipName: '旧巡', daysLeft: 100, totalDays: 520 });
    st.factoryQueue.push({ id: 'legacy2', baseId: 'singapore', owner: 'UK', kind: 'aircraft', itemKey: 'uk_osprey', itemName: 'オスプレイ', lotSize: 12, daysLeft: 10, totalDays: 24 });
    ai.ensureUkOffmap(st);
    const raw = econ.exportStrategicSaveData(st);
    const back = econ.importStrategicSaveData(raw);
    check('英オフマップ: 旧セーブ移行とセーブ往復',
      st.ukOffmap.queue.length === 2 && !st.buildQueue.some((q) => q.owner === 'UK')
      && back.ukOffmap.queue.length === 2,
      JSON.stringify({ q: st.ukOffmap.queue.map((j) => j.kind), back: back.ukOffmap?.queue?.length }));
    delete back.ukOffmap;
    check('英オフマップ: フィールド欠落旧セーブでも要約が動く',
      Boolean(ai.ukOffmapSummary(back).eraLabel));
  })();
  (() => {
    // 監査回帰: 輸送容量不足でも永久停止しない（部分輸送）・未知キー除去・発注検証
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1942; st.eraMonth = 3;
    globalThis.SolomonHistorical.ensureHistoricalSystems(st);
    const airEntry = world.getAvailableAircraftCatalog(st, 'UK').find((c) => c.airKey === 'uk_buffalo_1');
    const ordered = ai.startUkOffmapJob(st, 'aircraft', airEntry);
    st.historical.shipping.UK.cargo = 2000000; // 同時容量4,080t < ロット10,800t
    for (let i = 0; i < 120; i++) ai.processUkOffmap(st, [], 3);
    const job = st.ukOffmap.queue[0];
    check('英オフマップ監査: 容量不足ロットが部分輸送で進む（デッドロックなし）',
      ordered.ok && (!job || job.daysLeft < (job.transitTotalDays || 999)),
      JSON.stringify(job));
    st.ukOffmap.queue.push({ id: 'bad1', kind: 'aircraft', itemKey: 'nonexistent_xyz', lotSize: 6, phase: 'transit', daysLeft: 0 });
    st.ukOffmap.queue.push({ id: job?.id || 'dup', kind: 'ground', itemKey: 'uk_lee_enfield_set', lotSize: 4, phase: 'transit', daysLeft: 0 });
    ai.ensureUkOffmap(st);
    check('英オフマップ監査: 未知キー・軽装備ジョブを除去しプールを汚さない',
      !st.ukOffmap.queue.some((j) => j.itemKey === 'nonexistent_xyz' || j.itemKey === 'uk_lee_enfield_set')
      && !(st.stockpileBySide?.UK?.aircraft?.nonexistent_xyz),
      JSON.stringify(st.ukOffmap.queue.map((j) => j.itemKey)));
    const st35 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    check('英オフマップ監査: 将来機種・未知艦級・現地小艦艇の本土枠発注を拒否',
      ai.startUkOffmapJob(st35, 'aircraft', { airKey: 'uk_seafire_l3', lotSize: 12, buildDays: 24 }).ok === false
      && ai.startUkOffmapJob(st35, 'ship', { classKey: 'nope_bb', buildDays: 100 }).ok === false
      && ai.startUkOffmapJob(st35, 'ship', { classKey: 'uk_insect_gunboat', buildDays: 60 }).ok === false);
    const sg = st.bases.find((b) => b.id === 'singapore');
    st.eraYear = 1944;
    check('英オフマップ監査: モニターはPB分類でも現地建造不可',
      econ.startShipConstruction(st, sg, 'uk_roberts_monitor').ok === false
      && ai.isUkLocalShipClass('uk_roberts_monitor') === false
      && ai.isUkLocalShipClass('uk_insect_gunboat') === true);
    const stEta = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    stEta.eraYear = 1942; stEta.eraMonth = 3;
    globalThis.SolomonHistorical.ensureHistoricalSystems(stEta);
    ai.startUkOffmapJob(stEta, 'aircraft', world.getAvailableAircraftCatalog(stEta, 'UK').find((c) => c.airKey === 'uk_buffalo_1'));
    stEta.historical.shipping.UK.cargo = 0;
    for (let i = 0; i < 40; i++) ai.processUkOffmap(stEta, [], 3);
    check('英オフマップ監査: 船腹ゼロ時のETAは目安なし（null）',
      ai.ukOffmapSummary(stEta).queue[0]?.etaDays === null,
      JSON.stringify(ai.ukOffmapSummary(stEta).queue));
    const stPort = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    check('英オフマップ監査: 1942年4月前はシンガポール、後はトリンコマリーが到着港',
      ai.ukOffmapArrivalPort(stPort)?.id === 'singapore'
      && (stPort.eraYear = 1942, stPort.eraMonth = 6, ai.ukOffmapArrivalPort(stPort)?.id === 'trincomalee'));
  })();
  (() => {
    // 資材原資（2026-12-18）: 発注で原資を消費し、不足時は労働力も引かずに拒否する
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = 1942; st.eraMonth = 3;
    globalThis.SolomonHistorical.ensureHistoricalSystems(st);
    ai.ensureUkOffmap(st);
    const entry = world.getAvailableGroundCatalog(st, 'UK').find((c) => c.weaponKey === 'uk_25pdr');
    const cost = ai.ukOffmapOrderCost('ground', entry, entry.lotSize);
    const before = { ...st.ukOffmap.stock };
    const skilled0 = st.historical.mobilization.UK.skilled;
    const ordered = ai.startUkOffmapJob(st, 'ground', entry);
    check('英原資: 発注で鉄鋼・弾薬・工作機械を原資プールから消費',
      ordered.ok && cost.iron > 0 && cost.machineTools === 5
      && st.ukOffmap.stock.iron === before.iron - cost.iron
      && st.ukOffmap.stock.ammo === before.ammo - cost.ammo
      && st.ukOffmap.stock.machineTools === before.machineTools - cost.machineTools
      && ordered.job.paidCost.iron === cost.iron,
      JSON.stringify({ cost, before, after: st.ukOffmap.stock }));
    st.ukOffmap.stock.iron = 0;
    st.ukOffmap.queue = []; // 枠満杯でなく原資不足で落ちることを見る
    const skilled1 = st.historical.mobilization.UK.skilled;
    const denied = ai.startUkOffmapJob(st, 'ground', entry);
    check('英原資: 原資不足は発注不可で労働力・在庫を引かない',
      denied.ok === false && denied.reason.includes('鉄鋼') && !denied.reason.includes('iron')
      && st.historical.mobilization.UK.skilled === skilled1 && skilled1 < skilled0
      && st.ukOffmap.queue.length === 0,
      JSON.stringify(denied));
    // 補充はターンに1回だけ。船腹ゼロでも下限70%で補充される
    st.ukOffmap.stock = { iron: 0, aluminum: 0, ammo: 0, machineTools: 0 };
    st.historical.shipping.UK.cargo = 0;
    st.currentTurn = 500;
    ai.processUkOffmap(st, [], 3);
    const once = { ...st.ukOffmap.stock };
    ai.processUkOffmap(st, [], 3);
    check('英原資: 補充は1ターン1回・船腹ゼロでも下限補充',
      once.iron > 0 && st.ukOffmap.stock.iron === once.iron
      && Math.abs(once.iron - 32 * 0.7) < 0.01,
      JSON.stringify(once));
    // 旧セーブ補完・異常値クランプ・要約の帯表示
    delete st.ukOffmap.stock;
    ai.ensureUkOffmap(st);
    const filled = st.ukOffmap.stock.iron === Math.round(ai.UK_OFFMAP.stockCap.iron * ai.UK_OFFMAP.initialStockRatio);
    st.ukOffmap.stock.iron = 999999; st.ukOffmap.stock.ammo = -5;
    ai.ensureUkOffmap(st);
    const summary = ai.ukOffmapSummary(st);
    check('英原資: 旧セーブは初期比率で補完し異常値をクランプ、要約に帯表示',
      filled && st.ukOffmap.stock.iron === ai.UK_OFFMAP.stockCap.iron
      && st.ukOffmap.stock.ammo === 0 && summary.resourceBand.iron === '潤沢'
      && summary.resourceBand.ammo === '枯渇' && summary.supplyRates.iron > 0,
      JSON.stringify(summary.resourceBand));
  })();
  (() => {
    // 統合勘定: 英国商船の鉄鋼は拠点でなく原資プールから引き、取消でプールへ戻る
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    globalThis.SolomonHistorical.ensureHistoricalSystems(st);
    ai.ensureUkOffmap(st);
    const yard = st.bases.find((b) => b.owner === 'UK' && b.isDockyard && (b.portLv || 0) >= 4);
    yard.cement = 5000; yard.heavyOil = 5000; yard.machineTools = 500;
    const baseIron0 = yard.iron, poolIron0 = st.ukOffmap.stock.iron;
    const r = econ.startMerchantConstruction(st, yard, 'merchantCargo');
    check('英原資: 商船鉄鋼は原資プール払いで拠点鉄鋼は不変',
      r.ok && yard.iron === baseIron0 && st.ukOffmap.stock.iron === poolIron0 - r.spec.cost.iron
      && r.job.paidUkOffmapIron === r.spec.cost.iron,
      JSON.stringify({ r: r.ok, reason: r.reason, baseIron0, yardIron: yard.iron }));
    const poolAfterOrder = st.ukOffmap.stock.iron;
    const cancelled = econ.cancelMerchantConstruction(st, r.job.id);
    check('英原資: 商船取消の鉄鋼返還は原資プールへ戻る',
      cancelled.ok && st.ukOffmap.stock.iron > poolAfterOrder && yard.iron === baseIron0,
      JSON.stringify({ cancelled: cancelled.ok, poolAfterOrder, pool: st.ukOffmap.stock.iron }));
    st.ukOffmap.stock.iron = 0;
    const denied = econ.startMerchantConstruction(st, yard, 'merchantCargo');
    check('英原資: 原資枯渇では英国商船も起工できない',
      denied.ok === false && denied.reason.includes('鉄鋼'), JSON.stringify(denied));
  })();
  (() => {
    // 統合勘定: 英国供与は原資の工作機械も引くため、枯渇時は供与元になれない
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    globalThis.SolomonHistorical.ensureHistoricalSystems(st);
    ai.ensureUkOffmap(st);
    const pools = globalThis.SolomonStrategicTrade.ensureTradePools(st);
    if (pools.US?.machineTools) pools.US.machineTools.stock = 0; // 米国を外して英国だけにする
    st.ukOffmap.stock.machineTools = 0;
    const denied = ai.runImportedReplenishment(st, 'AU');
    st.ukOffmap.stock.machineTools = 50;
    const allowed = ai.runImportedReplenishment(st, 'AU');
    check('英原資: 原資枯渇時は英国供与が止まり、回復で再開する',
      denied?.reason === 'noSupplierStock' && allowed?.supplier === 'UK',
      JSON.stringify({ denied, allowed }));
  })();
  (() => {
    // 監査指摘: 本土枠ジョブは itemKey 保存のため、少数上限の建造中集計で数える
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    ai.ensureUkOffmap(st);
    const before = world.countLimitedHoldings(st, 'UK', 'aircraft', 'p59');
    st.ukOffmap.queue.push({ id: 'ukoff-test', kind: 'aircraft', itemKey: 'p59', lotSize: 12, daysLeft: 30, totalDays: 30, phase: 'building' });
    check('英原資監査: 本土枠の建造中航空機が少数上限集計に入る',
      world.countLimitedHoldings(st, 'UK', 'aircraft', 'p59') === before + 12,
      JSON.stringify({ before, after: world.countLimitedHoldings(st, 'UK', 'aircraft', 'p59') }));
  })();
} catch (e) { check('英オフマップ回帰', false, e.stack); }


console.log('[抽象生産・輸送船配備] 商船/鉄道車両/定期・都度配備回帰');
try {
  const hist = globalThis.SolomonHistorical, econ = globalThis.SolomonStrategicEconomy;
  const stock = globalThis.SolomonStrategicStockpile, tp = globalThis.SolomonStrategicTransport;
  const ai = globalThis.SolomonStrategicAI;
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    const tokyo = st.bases.find((b) => b.id === 'tokyo');
    const iron0 = tokyo.iron, cargo0 = st.historical.shipping.JP.cargo;
    const r = econ.startMerchantConstruction(st, tokyo, 'merchantCargo');
    check('抽象生産: 商船発注で鉄鋼を消費し船台キューへ入る',
      r.ok && tokyo.iron === iron0 - r.spec.cost.iron
      && st.buildQueue.some((q) => q.kind === 'merchantCargo' && q.tonnage === 30000),
      JSON.stringify(r));
    const rail = stock.startRailVehicleProduction(st, tokyo, 'railLocomotive');
    check('抽象生産: 機関車発注が工場キューへ入る',
      rail.ok && st.factoryQueue.some((q) => q.kind === 'railLocomotive' && q.lotSize === 42),
      JSON.stringify(rail));
    st.buildQueue.forEach((q) => { if (q.kind === 'merchantCargo') q.daysLeft = 0; });
    st.factoryQueue.forEach((q) => { q.daysLeft = 0; });
    const loco0 = st.historical.railStock.JP.locomotives;
    econ.processStrategicTurn(st);
    check('抽象生産: 商船完成で船腹が増え、機関車完成で車両が増える',
      st.historical.shipping.JP.cargo > cargo0 + 25000
      && st.historical.railStock.JP.locomotives >= loco0 + 40,
      `cargo ${cargo0}->${st.historical.shipping.JP.cargo} loco ${loco0}->${st.historical.railStock.JP.locomotives}`);
    // セーブ往復で新ジョブ種別が落ちない
    econ.startMerchantConstruction(st, tokyo, 'merchantTanker');
    stock.startRailVehicleProduction(st, tokyo, 'railWagon');
    const back = econ.importStrategicSaveData(econ.exportStrategicSaveData(st));
    stock.ensureStrategicStockpile(back);
    check('抽象生産: セーブ往復で商船・鉄道車両ジョブが残る',
      back.buildQueue.some((q) => q.kind === 'merchantTanker')
      && back.factoryQueue.some((q) => q.kind === 'railWagon'));
    // 上限・船台競合
    const stCap = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(stCap);
    stCap.historical.shipping.JP.cargo = hist.abstractProductionCap('JP', 'merchantCargo');
    check('抽象生産: 船腹上限では発注できない',
      econ.startMerchantConstruction(stCap, stCap.bases.find((b) => b.id === 'tokyo'), 'merchantCargo').ok === false);
  })();
  (() => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    const waiting = tp.listUnassignedTransportShips(st, 'JP');
    check('輸送船配備: 待機輸送船が一覧に出る', waiting.length >= 2, JSON.stringify(waiting));
    const route = st.autoConvoys[0];
    const routeFleet = st.fleets.find((f) => f.id === route.fleetId);
    const capBefore = tp.convoyAssignmentInfo(st, routeFleet).cargoCapacity;
    // 寄港地（大連）で待機する船を作って増強配備（予約→合流）
    const dalian = st.bases.find((b) => b.id === 'dalian');
    const w = waiting[0];
    const srcFleet = st.fleets.find((f) => f.id === w.fleetId);
    srcFleet.dockedBaseId = 'dalian'; srcFleet.lat = dalian.lat; srcFleet.lon = dalian.lon;
    routeFleet.dockedBaseId = null;
    const assign = tp.assignShipToConvoyRoute(st, { fleetId: w.fleetId, shipName: w.shipName, routeId: route.id });
    check('輸送船配備: 寄港地待機船は配備予約になる', assign.ok && assign.reserved === true, JSON.stringify(assign));
    routeFleet.dockedBaseId = 'dalian'; routeFleet.lat = dalian.lat; routeFleet.lon = dalian.lon;
    tp.processAutoConvoyRoutes(st, []);
    check('輸送船配備: 船団入港で合流し輸送量が増える',
      routeFleet.ships.some((sh) => sh.name === w.shipName)
      && tp.convoyAssignmentInfo(st, routeFleet).cargoCapacity > capBefore,
      `cap ${capBefore}->${tp.convoyAssignmentInfo(st, routeFleet).cargoCapacity}`);
    const detach = tp.detachShipFromConvoy(st, { fleetId: routeFleet.id, shipName: w.shipName });
    // 洋上なら解除予約→寄港時に港待機へ戻る実経路を通す
    routeFleet.dockedBaseId = 'dalian'; routeFleet.lat = dalian.lat; routeFleet.lon = dalian.lon;
    routeFleet.waypoints = []; routeFleet.cargoLoad = {}; route.departedTurn = st.currentTurn; // 揚陸済みを想定
    tp.processAutoConvoyRoutes(st, []);
    check('輸送船配備: 解除で港待機へ戻る',
      detach.ok && tp.listUnassignedTransportShips(st, 'JP').some((x) => x.shipName === w.shipName),
      JSON.stringify(detach));
    // 都度輸送（片道）へ配備
    const w2 = tp.listUnassignedTransportShips(st, 'JP').find((x) => x.shipName === w.shipName);
    const oneWay = tp.createConvoyRouteForShip(st, { fleetId: w2.fleetId, shipName: w2.shipName,
      fromBaseId: 'dalian', toBaseId: 'kitakyushu', outboundResources: ['ironOre'], returnResources: [], oneWay: true });
    check('輸送船配備: 都度輸送（片道）を新設できる',
      oneWay.ok && st.autoConvoys.some((ac) => ac.id === oneWay.route.id && ac.oneWay),
      JSON.stringify(oneWay));
    // 寄港地以外での予約は拒否
    const w3 = tp.listUnassignedTransportShips(st, 'JP')[0];
    if (w3) {
      const palau = st.bases.find((b) => b.id === 'palau');
      const f3 = st.fleets.find((f) => f.id === w3.fleetId);
      f3.dockedBaseId = 'palau'; f3.lat = palau.lat; f3.lon = palau.lon;
      const bad = tp.assignShipToConvoyRoute(st, { fleetId: w3.fleetId, shipName: w3.shipName, routeId: route.id });
      check('輸送船配備: 寄港地以外での配備予約は拒否', bad.ok === false, JSON.stringify(bad));
    }
  })();
  (() => {
    // AI発注・配備（同一経路）
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.historical.shipping.US.cargo = hist.SHIPPING_BASE.US.cargo * 0.7;
    st.historical.railStock.US.locomotives = hist.RAIL_STOCK_BASE.US.locomotives * 0.7;
    ai.runAiAbstractProduction(st, 'US', true, true);
    check('抽象生産AI: 船腹・車両不足で商船と鉄道車両を発注する',
      st.buildQueue.some((q) => q.owner === 'US' && q.kind === 'merchantCargo')
      && st.factoryQueue.some((q) => q.owner === 'US' && q.kind === 'railLocomotive'),
      JSON.stringify({ b: st.buildQueue.filter((q) => q.owner === 'US').map((q) => q.kind),
        f: st.factoryQueue.filter((q) => q.owner === 'US').map((q) => q.kind) }));
  })();
  (() => {
    // AI輸送船配備: 侵攻用予備を超える待機輸送船で定期航路を新設する
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    const sf = st.bases.find((b) => b.id === 'san_francisco');
    for (let i = 1; i <= 4; i++) {
      st.fleets.push({ id: `us_waiting_tp_${i}`, name: `米輸送船${i}隊`, short: `米輸送船${i}`, owner: 'US',
        type: 'TP', formation: 'double_column', lat: sf.lat, lon: sf.lon, dockedBaseId: sf.id,
        speedMode: 'cruise', radioSilence: true, fuel: 1000, maxFuel: 1200, baseFuelPerHour: 8,
        maxShips: 20, waypoints: [], cargoLoad: {}, troopLoad: [],
        ships: [{ name: `米輸送船${i}号`, classKey: 'liberty_tp', mods: [], airUnits: {} }] });
    }
    ai.runAiTransportAssignment(st, 'US', true);
    check('輸送船配備AI: 余剰待機輸送船で航路を新設する',
      (st.autoConvoys || []).some((ac) => ac.owner === 'US'),
      JSON.stringify((st.autoConvoys || []).map((ac) => ac.owner + ':' + ac.name)));
  })();
  (() => {
    // 監査回帰: 取消返金・異常ジョブ正規化・燃料増殖防止・予約孤児化防止
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    const tokyo = st.bases.find((b) => b.id === 'tokyo');
    const iron0 = tokyo.iron;
    const r = econ.startMerchantConstruction(st, tokyo, 'merchantCargo');
    const cancel = econ.cancelMerchantConstruction(st, r.job.id);
    check('抽象生産監査: 商船取消で資材が逓減返還される',
      cancel.ok && tokyo.iron > iron0 - r.spec.cost.iron && tokyo.iron <= iron0
      && !st.buildQueue.some((q) => q.id === r.job.id), JSON.stringify(cancel));
    const rail = stock.startRailVehicleProduction(st, tokyo, 'railWagon');
    const railCancel = stock.cancelRailVehicleProduction(st, rail.job.id);
    check('抽象生産監査: 鉄道車両取消で返還される',
      railCancel.ok && !st.factoryQueue.some((q) => q.id === rail.job.id), JSON.stringify(railCancel));
    // 異常ジョブ（負トン数）はセーブ読込で除去され上限回避できない
    st.buildQueue.push({ id: 'bad_job', kind: 'merchantCargo', owner: 'JP', baseId: 'tokyo',
      shipName: '異常', tonnage: -1000000, daysLeft: 10, totalDays: 10 });
    const back = econ.importStrategicSaveData(econ.exportStrategicSaveData(st));
    check('抽象生産監査: 負トン数ジョブは読込で除去される',
      !back.buildQueue.some((q) => q.id === 'bad_job'));
    // 初期建造艦も船台を占有する（神戸）
    const st2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st2);
    const kobe = st2.bases.find((b) => b.id === 'kobe');
    if (kobe) {
      kobe.iron = 9999; kobe.cement = 9999; kobe.heavyOil = 9999; kobe.machineTools = 999;
      let ordered = 0;
      for (let i = 0; i < 6; i++) if (econ.startMerchantConstruction(st2, kobe, 'merchantCargo').ok) ordered++;
      check('抽象生産監査: 初期建造艦込みで船台上限を超えない', ordered <= 4, `ordered=${ordered}`);
    }
    // 航路解除で配備予約が消える／他航路船団からの引き抜き拒否／新規航路失敗時副作用なし
    const st3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st3);
    const route = st3.autoConvoys[0];
    const waiting = tp.listUnassignedTransportShips(st3, 'JP');
    const w = waiting[0];
    const src = st3.fleets.find((fl) => fl.id === w.fleetId);
    src.dockedBaseId = 'dalian';
    const routeFleet = st3.fleets.find((fl) => fl.id === route.fleetId);
    routeFleet.dockedBaseId = null;
    tp.assignShipToConvoyRoute(st3, { fleetId: w.fleetId, shipName: w.shipName, routeId: route.id });
    const shipObj = src.ships.find((sh) => sh.name === w.shipName);
    tp.removeAutoConvoyRoute(st3, route.id);
    check('輸送船配備監査: 航路解除で配備予約が整理される', !shipObj.pendingConvoyRouteId);
    const badNew = tp.createConvoyRouteForShip(st3, { fleetId: w.fleetId, shipName: w.shipName,
      fromBaseId: 'dalian', toBaseId: 'dalian', outboundResources: ['ironOre'], returnResources: [], oneWay: true });
    check('輸送船配備監査: 新規航路失敗時に船が切り離されない',
      badNew.ok === false && src.ships.some((sh) => sh.name === w.shipName), JSON.stringify(badNew));
    // APDは輸送船として数え護衛に二重計上しない
    const info = tp.convoyAssignmentInfo(st3, { type: 'TP', ships: [
      { name: 'APD1', classKey: 'apd_us' }, { name: 'APD2', classKey: 'apd_us' }] });
    check('輸送船配備監査: APDは護衛に二重計上されない',
      info.transportCount === 2 && info.escortCount === 0, JSON.stringify(info));
    // 積出港が待機港と違ってもエラーにせず自動で合わせる（スクショ再現: 横須賀待機・積出=大連）
    const st4 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st4);
    const wait4 = tp.listUnassignedTransportShips(st4, 'JP');
    const yoko = st4.bases.find((b) => b.id === 'yokosuka');
    const f4 = st4.fleets.find((fl) => fl.id === wait4[0].fleetId);
    f4.dockedBaseId = 'yokosuka'; f4.lat = yoko.lat; f4.lon = yoko.lon;
    const auto = tp.createConvoyRouteForShip(st4, { fleetId: wait4[0].fleetId, shipName: wait4[0].shipName,
      fromBaseId: 'dalian', toBaseId: 'kitakyushu', outboundResources: ['ironOre'], returnResources: [], oneWay: true });
    check('輸送船配備UX: 積出港不一致でも待機港へ自動調整して配備できる',
      auto.ok && auto.route.fromBaseId === 'yokosuka' && auto.route.toBaseId === 'kitakyushu'
      && auto.fromAdjusted?.fromShort === '横須賀', JSON.stringify(auto));
    // 揚陸港が待機港なら2港を入れ替える
    const wait5 = tp.listUnassignedTransportShips(st4, 'JP');
    if (wait5.length) {
      const f5 = st4.fleets.find((fl) => fl.id === wait5[0].fleetId);
      f5.dockedBaseId = 'yokosuka'; f5.lat = yoko.lat; f5.lon = yoko.lon;
      const swap = tp.createConvoyRouteForShip(st4, { fleetId: wait5[0].fleetId, shipName: wait5[0].shipName,
        fromBaseId: 'dalian', toBaseId: 'yokosuka', outboundResources: ['ironOre'], returnResources: [], oneWay: false });
      check('輸送船配備UX: 揚陸港が待機港なら2港を入れ替えて配備できる',
        swap.ok && swap.route.fromBaseId === 'yokosuka' && swap.route.toBaseId === 'dalian'
        && swap.fromAdjusted?.swapped === true, JSON.stringify(swap));
    }
    // 全画面ボタンは文字ラベル（両画面＋状態連動）
    const stratHtml2 = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8');
    const idxHtml2 = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const commonSrc = fs.readFileSync(path.join(root, 'ui/common.js'), 'utf8');
    check('全画面ボタン: 文字ラベルで状態が分かる',
      stratHtml2.includes('id="fullscreen-btn"') && stratHtml2.includes('id="start-fullscreen-btn"') && stratHtml2.includes('>全画面</button>')
      && idxHtml2.includes('>全画面</button>') && commonSrc.includes("'全画面解除' : '全画面'")
      && fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8').includes("bindFullscreenButton('start-fullscreen-btn'")
      && !stratHtml2.includes('>[ ]</button>') && !idxHtml2.includes('>[ ]</button>'));
  })();
} catch (e) { check('抽象生産・輸送船配備回帰', false, e.stack); }


console.log('[米国緊急造船] 大西洋岸オフマップ枠・西海岸増設船台回帰');
try {
  const hist = globalThis.SolomonHistorical, econ = globalThis.SolomonStrategicEconomy;
  const ai = globalThis.SolomonStrategicAI;
  const mkWar = (y, m) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.eraYear = y; st.eraMonth = m;
    hist.setPair(st, 'JP', 'US', { war: true, alignment: 'hostile', relation: -100 });
    st.bases.filter((b) => b.owner === 'US').forEach((b) => { b.iron = 3000; b.cement = 3000; b.heavyOil = 3000; });
    return st;
  };
  // 年代・総動員条件で枠が増える（未開戦は部分転換で絞られる）
  const stPeace = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stPeace); stPeace.eraYear = 1943; stPeace.eraMonth = 6;
  check('米緊急造船: 枠は年代連動で未開戦は部分転換に絞られる',
    hist.usEmergencyEra(mkWar(1940, 6)).ways === 0
    && hist.usEmergencyEra(mkWar(1941, 6)).ways === 2
    && hist.usEmergencyEra(mkWar(1942, 6)).ways === 6
    && hist.usEmergencyEra(mkWar(1943, 6)).ways === 10
    && hist.usEmergencyEra(mkWar(1945, 10)).ways === 7
    && hist.usEmergencyEra(stPeace).ways === 4,
    JSON.stringify({ war43: hist.usEmergencyEra(mkWar(1943, 6)), peace43: hist.usEmergencyEra(stPeace) }));
  // 発注で鉄鋼・熟練工を消費し、枠上限で止まる
  const st = mkWar(1943, 6);
  const ironPool0 = globalThis.SolomonStrategicTrade.ensureTradePools(st).US.iron.stock;
  const skilled0 = st.historical.mobilization.US.skilled;
  const r1 = ai.startUsEmergencyMerchantJob(st, 'merchantCargo');
  check('米緊急造船: 発注で鉄鋼・熟練工を消費しオフマップ枠へ入る',
    r1.ok && r1.job.tonnage === 90000
    && globalThis.SolomonStrategicTrade.ensureTradePools(st).US.iron.stock === ironPool0 - r1.spec.cost.iron
    && st.historical.mobilization.US.skilled === skilled0 - r1.spec.skilled
    && hist.abstractProductionSpec(st, 'US', 'merchantCargo').queued >= 90000,
    JSON.stringify(r1));
  let ordered = 1;
  for (let i = 0; i < 20; i++) if (ai.startUsEmergencyMerchantJob(st, 'merchantCargo').ok) ordered++;
  check('米緊急造船: 船台枠（10）を超えて発注できない',
    ordered === 10 && ai.usEmergencyBuildingCount(st) === 10, `ordered=${ordered}`);
  // 建造→回航→到着で船腹が増える（実ターン経路）
  const cargo0 = st.historical.shipping.US.cargo;
  st.usEmergencyShipbuilding.queue.forEach((j) => { j.daysLeft = 0; });
  econ.processStrategicTurn(st); // 建造完了→回航へ
  check('米緊急造船: 建造完了後は回航フェーズへ移る',
    st.usEmergencyShipbuilding.queue.every((j) => j.phase === 'transit')
    && st.historical.shipping.US.cargo <= cargo0,
    JSON.stringify(st.usEmergencyShipbuilding.queue.map((j) => j.phase)));
  st.usEmergencyShipbuilding.queue.forEach((j) => { j.daysLeft = 0; });
  econ.processStrategicTurn(st); // 到着→船腹編入
  check('米緊急造船: 回航後に到着し船腹へ編入される（編入上限90万t/ターン・回航損耗あり）',
    st.usEmergencyShipbuilding.queue.length === 0
    && st.historical.shipping.US.cargo > cargo0 + 800000
    && st.usEmergencyShipbuilding.totals.arrived === 10,
    `cargo ${cargo0}->${st.historical.shipping.US.cargo} totals=${JSON.stringify(st.usEmergencyShipbuilding.totals)}`);
  // 到着港を全て失えば沖合待機し、奪還で到着する（消滅しない）
  const st2 = mkWar(1943, 6);
  ai.startUsEmergencyMerchantJob(st2, 'merchantCargo');
  const job2 = st2.usEmergencyShipbuilding.queue[0];
  job2.phase = 'transit'; job2.daysLeft = 0;
  ['san_francisco', 'san_diego', 'seattle', 'pearl_harbor'].forEach((id) => {
    st2.bases.find((b) => b.id === id).owner = 'JP';
  });
  ai.processUsEmergencyShipbuilding(st2, [], 3);
  const waiting = st2.usEmergencyShipbuilding.queue.length === 1 && job2.waitingPort === true;
  st2.bases.find((b) => b.id === 'san_francisco').owner = 'US';
  ai.processUsEmergencyShipbuilding(st2, [], 3);
  check('米緊急造船: 到着港喪失で沖合待機し奪還で到着する',
    waiting && st2.usEmergencyShipbuilding.queue.length === 0
    && st2.usEmergencyShipbuilding.totals.arrived === 1);
  // 資材不足・上限・未知種別は発注APIで拒否（無原資生成なし）
  const st3 = mkWar(1943, 6);
  const pools3 = globalThis.SolomonStrategicTrade.ensureTradePools(st3).US; pools3.iron.stock = 0; pools3.scrapIron.stock = 0;
  const noIron = ai.startUsEmergencyMerchantJob(st3, 'merchantCargo');
  const st4 = mkWar(1943, 6);
  st4.historical.shipping.US.cargo = hist.abstractProductionCap('US', 'merchantCargo', st4);
  check('米緊急造船: 鉄鋼不足・船腹上限・未知種別では発注できない',
    noIron.ok === false && st3.usEmergencyShipbuilding.queue.length === 0
    && ai.startUsEmergencyMerchantJob(st4, 'merchantCargo').ok === false
    && ai.startUsEmergencyMerchantJob(st4, 'railWagon').ok === false);
  // 西海岸増設船台: 通常船台が埋まっても商船は増設枠で起工でき、軍艦判定は増設分を数えない
  const st5 = mkWar(1943, 6);
  const sf = st5.bases.find((b) => b.id === 'san_francisco');
  sf.machineTools = 999;
  let west = 0;
  for (let i = 0; i < 12; i++) if (econ.startMerchantConstruction(st5, sf, 'merchantCargo', 'US').ok) west++;
  const emergencyJobs = st5.buildQueue.filter((q) => q.baseId === sf.id && q.emergencyWay).length;
  // サンフランシスコは初期建造キューが通常船台を占有するため、商船は増設枠4件で頭打ちになる
  check('米緊急造船: 西海岸増設船台で通常枠を超えて商船起工できる',
    west === 4 && emergencyJobs === 4,
    `west=${west} emergency=${emergencyJobs} queue=${st5.buildQueue.filter((q) => q.baseId === sf.id).length}`);
  // セーブ往復・異常キュー正規化・9万tロットが読込で縮まない
  const back = econ.importStrategicSaveData(econ.exportStrategicSaveData(st5));
  const st6 = mkWar(1943, 6);
  ai.startUsEmergencyMerchantJob(st6, 'merchantCargo');
  st6.usEmergencyShipbuilding.queue.push({ id: 'bad1', kind: 'aircraft', tonnage: 999999, phase: 'transit', daysLeft: 0 });
  st6.usEmergencyShipbuilding.queue.push({ id: st6.usEmergencyShipbuilding.queue[0].id, kind: 'merchantCargo', tonnage: 999999, phase: 'transit', daysLeft: 0 });
  ai.ensureUsEmergency(st6);
  check('米緊急造船: セーブ往復で増設船台ジョブが残り異常キューは正規化される',
    back.buildQueue.some((q) => q.emergencyWay && q.tonnage === 90000)
    && !st6.usEmergencyShipbuilding.queue.some((j) => j.kind === 'aircraft')
    && st6.usEmergencyShipbuilding.queue.every((j) => j.tonnage <= 120000)
    && new Set(st6.usEmergencyShipbuilding.queue.map((j) => j.id)).size === st6.usEmergencyShipbuilding.queue.length);
  // AI発注経路: 目標不足ならオフマップ枠を埋める
  const st7 = mkWar(1943, 6);
  ai.runAiAbstractProduction(st7, 'US', true, true);
  check('米緊急造船AI: 船腹不足で大西洋岸枠へ発注する',
    ai.usEmergencyBuildingCount(st7) >= 6,
    `building=${ai.usEmergencyBuildingCount(st7)}`);
} catch (e) { check('米国緊急造船回帰', false, e.stack); }

console.log('[国家配分・輸出国内消費] 国別年代別初期値と輸出余力競合回帰');
try {
  const hist = globalThis.SolomonHistorical, trade = globalThis.SolomonStrategicTrade;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st);
  // 全陣営・全年代帯・両種類で合計100%・最低3%
  let profileOk = true;
  for (const side of hist.FACTIONS) for (const kind of ['steel', 'shipping']) {
    for (const year of [1935, 1937, 1941, 1944]) {
      const a = hist.initialAllocation(side, kind, year);
      const total = Object.values(a).reduce((x, v) => x + v, 0);
      if (Math.abs(total - 1) > 1e-9 || Object.values(a).some((v) => v < 0.03 - 1e-9)) profileOk = false;
    }
  }
  check('国家配分: 全陣営・年代帯で合計100%・最低3%', profileOk);
  // 産業構造の骨格: 日本は造船優先・護衛薄い、米国は平時民需厚く戦時商船/航空へ、英国は護衛厚い、中国は陸軍・民需偏重
  const jp35 = hist.initialAllocation('JP', 'steel', 1935), us35 = hist.initialAllocation('US', 'steel', 1935);
  const us44 = hist.initialAllocation('US', 'steel', 1944), uk41 = hist.initialAllocation('UK', 'steel', 1941);
  const cn35 = hist.initialAllocation('CN', 'steel', 1935);
  check('国家配分: 国別初期値が産業構造を反映する',
    jp35.naval > us35.naval && jp35.escort < uk41.escort && us35.civilian > 0.4
    && us44.merchant > us35.merchant && us44.aircraft > us35.aircraft && us44.civilian < us35.civilian
    && cn35.army + cn35.civilian > 0.75 && cn35.naval <= 0.05,
    JSON.stringify({ jp35, us35, us44, uk41, cn35 }));
  check('国家配分: 初期状態へ国別配分が入る',
    Math.abs(st.historical.mobilization.JP.steelAllocation.naval - 0.30) < 1e-9
    && Math.abs(st.historical.mobilization.US.steelAllocation.civilian - 0.43) < 1e-9
    && Math.abs(st.historical.shipping.UK.allocation.economy - 0.56) < 1e-9);
  // 年代ドリフト: 未調整プレイヤーとAIは目標へ寄り、手動調整した種類は止まる
  const stD = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stD); stD.eraYear = 1944;
  const jpEscort0 = stD.historical.mobilization.JP.steelAllocation.escort;
  const usMerchant0 = stD.historical.mobilization.US.steelAllocation.merchant;
  for (let i = 0; i < 200; i++) hist.processAllocationDrift(stD);
  const drifted = stD.historical.mobilization.JP.steelAllocation.escort > jpEscort0 + 0.03
    && stD.historical.mobilization.US.steelAllocation.merchant > usMerchant0 + 0.03;
  hist.adjustAllocation(stD, 'JP', 'steel', 'escort', -0.05);
  const jpEscortManual = stD.historical.mobilization.JP.steelAllocation.escort;
  for (let i = 0; i < 50; i++) hist.processAllocationDrift(stD);
  check('国家配分: 年代ドリフトは未調整のみ進み手動調整後は止まる',
    drifted && Math.abs(stD.historical.mobilization.JP.steelAllocation.escort - jpEscortManual) < 1e-9
    && Math.abs(Object.values(stD.historical.mobilization.JP.steelAllocation).reduce((a, v) => a + v, 0) - 1) < 1e-9,
    JSON.stringify(stD.historical.mobilization.JP.steelAllocation));
  // 輸出プール: 1935年基準では国内消費が基準量と一致し補充は従来値（米国原油721・屑鉄442）
  const detail35 = trade.getTradeSupplyDetail(st, 'US', 'crudeOil');
  check('輸出国内消費: 1935年基準では補充量が従来値と一致する',
    detail35.supplyPerTurn === 721 && detail35.domesticDemand === detail35.referenceDemand
    && trade.getTradeSupplyPerTurn(st, 'US', 'scrapIron') === 442,
    JSON.stringify(detail35));
  // 動員で国内消費が膨らむと輸出余力が細る（米国鉄鋼・屑鉄は緊急造船と競合しても下限以上）
  const stW = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stW); stW.eraYear = 1944; stW.historical.mobilization.US.level = 3;
  const ironWar = trade.getTradeSupplyDetail(stW, 'US', 'iron');
  const scrapWar = trade.getTradeSupplyDetail(stW, 'US', 'scrapIron');
  check('輸出国内消費: 総動員で国内消費が増え輸出余力が細る',
    ironWar.demandMultiplier === 1.55 && ironWar.domesticDemand > ironWar.referenceDemand
    && ironWar.supplyPerTurn < 250 && ironWar.supplyPerTurn >= 13
    && scrapWar.supplyPerTurn < 442 && scrapWar.supplyPerTurn > 100,
    JSON.stringify({ ironWar, scrapWar }));
  // 工場増設でも国内消費が増えて輸出余力が細る（平時でも競合する）
  const stF = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stF);
  const supplyBefore = trade.getTradeSupplyPerTurn(stF, 'UK', 'machineTools');
  stF.bases.filter((b) => b.owner === 'UK').forEach((b) => { b.industry = b.industry || {}; b.industry.militaryFactory = (b.industry.militaryFactory || 0) + 2; });
  const supplyAfter = trade.getTradeSupplyPerTurn(stF, 'UK', 'machineTools');
  check('輸出国内消費: 相手国の工場増設で工作機械の輸出余力が細る',
    supplyAfter < supplyBefore, `${supplyBefore} -> ${supplyAfter}`);
  // 傀儡（満州）は輸出優先で国内競合が弱い: 同条件の非同盟国より補充が保たれる
  const stM = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stM); stM.historical.mobilization.MAN.level = 2;
  const manCoal = trade.getTradeSupplyDetail(stM, 'MAN', 'coal');
  check('輸出国内消費: 傀儡・同盟は輸出優先で競合が弱い',
    manCoal.supplyPerTurn > 240, JSON.stringify(manCoal));
  // 補充経路: プール補充は国内消費差し引き後の量だけ増える（二重補充なし）
  const stP = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stP); stP.historical.mobilization.US.level = 3; stP.eraYear = 1944;
  const pools = trade.ensureTradePools(stP);
  pools.US.scrapIron.stock = 0; stP.tradePoolTurn = 0; stP.currentTurn = 999;
  trade.processTradeContracts(stP, []);
  const expected = trade.getTradeSupplyPerTurn(stP, 'US', 'scrapIron');
  check('輸出国内消費: プール補充は差し引き後の量だけ増える',
    pools.US.scrapIron.stock <= expected && pools.US.scrapIron.stock > 0,
    `stock=${pools.US.scrapIron.stock} expected<=${expected}`);
} catch (e) { check('国家配分・輸出国内消費回帰', false, e.stack); }

console.log('[装備希釈] カテゴリ別充足・補充・国別難度回帰');
try {
  const hist = globalThis.SolomonHistorical;
  const econ = globalThis.SolomonStrategicEconomy;
  const stock = globalThis.SolomonStrategicStockpile;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st);
  // 初期充足: 日米英高め・中国低め・比島低め
  const fillOf = (owner, baseId) => {
    const b = st.bases.find((x) => x.id === baseId);
    const u = b.groundUnits.find((x) => x.owner === owner && x.category === 'infantry');
    return u ? hist.ensureEquipmentFill(u, b) : null;
  };
  check('装備希釈: 初期充足は日本高め・中国/比島低め',
    fillOf('JP', 'tokyo') > 0.85 && fillOf('CN', 'shanhaiguan') < 0.65
    && fillOf('US', 'baguio') < 0.7,
    `JP=${fillOf('JP','tokyo')} CN=${fillOf('CN','shanhaiguan')} USbag=${fillOf('US','baguio')}`);
  // 戦闘損耗で充足低下・人的補充で希釈
  const bT = st.bases.find((b) => b.id === 'tokyo');
  const uT = bT.groundUnits.find((u) => u.owner === 'JP' && u.category === 'infantry');
  const f0 = hist.ensureEquipmentFill(uT, bT);
  hist.applyEquipmentAttrition(uT, 0.3);
  check('装備希釈: 戦闘損耗で充足率が下がる', uT.equipmentFill < f0 - 0.05,
    `${f0}->${uT.equipmentFill}`);
  const f1 = uT.equipmentFill;
  uT.manpower = Math.round(uT.manpower * 1.5);
  hist.computeEquipmentFill(uT);
  check('装備希釈: 人的補充で装備充足が薄まる', uT.equipmentFill < f1 - 0.05,
    `${f1}->${uT.equipmentFill}`);
  check('装備希釈: 戦力係数は基準相対で逓減する',
    hist.equipmentCombatFactor(uT) < 1 && hist.equipmentCombatFactor(uT) >= 0.65);
  // プール引き当てで回復、プール空では回復しない
  const st2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st2);
  const b2 = st2.bases.find((b) => b.id === 'tokyo');
  const u2 = b2.groundUnits.find((u) => u.owner === 'JP' && u.category === 'infantry');
  u2.manpower = 3000; u2.establishment = 3000; u2.operationOrder = 'wait';
  hist.ensureEquipmentFill(u2, b2);
  hist.applyEquipmentAttrition(u2, 0.5);
  const fDamaged = u2.equipmentFill;
  const pool = stock.getFactionStockpile(st2, 'JP');
  const rifleKey = Object.keys(globalThis.SolomonGround.GROUND_WEAPON_TYPES)
    .find((k) => globalThis.SolomonGround.GROUND_WEAPON_TYPES[k].category === 'infantryWeapon'
      && globalThis.SolomonGround.GROUND_WEAPON_TYPES[k].owner === 'JP');
  pool.weapons[rifleKey] = 200;
  const poolBefore = pool.weapons[rifleKey];
  hist.processGroundReplenishment(st2, []);
  check('装備希釈: 備蓄プール引き当てで充足回復し在庫が減る',
    u2.equipmentFill > fDamaged && pool.weapons[rifleKey] < poolBefore,
    `${fDamaged}->${u2.equipmentFill} pool ${poolBefore}->${pool.weapons[rifleKey]}`);
  // recalcEquipmentFill が単調増加しない
  const fBefore = u2.equipmentFill;
  hist.applyEquipmentAttrition(u2, 0.5);
  stock.recalcEquipmentFill(u2);
  check('装備希釈: recalcEquipmentFillは単調増加しない', u2.equipmentFill < fBefore);
  // 国別難度係数と供給係数（日本は船腹感応度が高い）
  const bal = hist.EQUIPMENT_FILL_BALANCE;
  check('装備希釈: 国別難度（米は装備速く経験薄い・中は装備遅い）',
    bal.replenishment.US.equipment > bal.replenishment.JP.equipment
    && bal.replenishment.US.recruitExp < bal.replenishment.JP.recruitExp
    && bal.replenishment.CN.equipment < bal.replenishment.UK.equipment
    && bal.replenishment.JP.shippingSensitivity > bal.replenishment.US.shippingSensitivity);
  // セーブ往復で充足情報が残る
  const back = econ.importStrategicSaveData(econ.exportStrategicSaveData(st2));
  const bu = back.bases.find((b) => b.id === 'tokyo').groundUnits
    .find((u) => u.owner === 'JP' && u.category === 'infantry');
  check('装備希釈: セーブ往復で充足・基準・抽象保有が残る',
    Number.isFinite(bu.equipmentFill) && Number.isFinite(bu.equipmentFillBaseline)
    && bu.equipmentCreditByCat && typeof bu.equipmentCreditByCat === 'object');
  // 旧セーブ（新フィールドなし）移行
  const legacy = JSON.parse(JSON.stringify(econ.exportStrategicSaveData(st2)));
  const strip = (o) => { if (o && typeof o === 'object') { delete o.equipmentCreditByCat;
    delete o.equipmentNeedProfile; delete o.equipmentFillBaseline; delete o.equipmentFillSeeded;
    Object.values(o).forEach(strip); } };
  strip(legacy);
  const migrated = econ.importStrategicSaveData(legacy);
  const mu = migrated.bases.find((b) => b.id === 'tokyo').groundUnits[0];
  check('装備希釈: 旧セーブは既存充足を基準に移行できる',
    Number.isFinite(hist.ensureEquipmentFill(mu)) && mu.equipmentFillSeeded === true);
} catch (e) { check('装備希釈回帰', false, e.stack); }

console.log('[条件連動] 米国開戦条件・仏印自活/進駐・ソ連上限・英置換・豪人的上限回帰');
try {
  const hist = globalThis.SolomonHistorical, ai = globalThis.SolomonStrategicAI;
  const mk = (y, m) => { const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    st.eraYear = y; st.eraMonth = m; hist.ensureHistoricalSystems(st); return st; };
  // 米国: 未開戦1943年は3.0倍で頭打ち、開戦後は経過で4.2倍へ追いつく
  const stPeace = mk(1943, 6);
  const peaceFactor = hist.conditionalGarrisonFactor(stPeace, 'US', 4.2);
  const stWar = mk(1944, 6);
  hist.setPair(stWar, 'JP', 'US', { alignment: 'hostile', war: true });
  stWar.historical.diplomacyPairs['JP-US'].warSince = { year: 1943, month: 1 };
  const warFactor = hist.conditionalGarrisonFactor(stWar, 'US', 4.2);
  check('条件連動: 米国未開戦は1943年増勢が進まず遅延開戦で追いつく',
    peaceFactor === 3.0 && warFactor > 3.9 && hist.usPacificWarMonths(stWar) >= 17,
    JSON.stringify({ peaceFactor, warFactor, months: hist.usPacificWarMonths(stWar) }));
  // 緊急造船・船腹上限
  const specPeace = hist.abstractProductionSpec(stPeace, 'US', 'merchantCargo');
  const specWar = hist.abstractProductionSpec(stWar, 'US', 'merchantCargo');
  check('条件連動: 米緊急造船と船腹上限は総動員条件',
    specPeace.days > specWar.days && specPeace.cap < specWar.cap
    && specWar.cap === Math.round(9000000 * 3.6),
    JSON.stringify({ peace: [specPeace.days, specPeace.cap], war: [specWar.days, specWar.cap] }));
  // 前進派遣: 緊張低では遅延、禁輸Lv2で史実時期
  const dispatchCount = (st) => Object.keys(st.historical.garrisonDispatchDone || {}).length
    + (st.facilityQueue || []).filter((q) => q.kind === 'unitFormation' && q.owner === 'US').length;
  const stLow = mk(1941, 8); stLow.historical.embargo.US = 0;
  hist.setRelationValue(stLow, 'US', 0);
  for (let i = 0; i < 5; i++) hist.processGarrisonGrowth(stLow, []);
  const stHigh = mk(1941, 8); stHigh.historical.embargo.US = 2;
  for (let i = 0; i < 5; i++) hist.processGarrisonGrowth(stHigh, []);
  check('条件連動: 米前進派遣は緊張度で遅延する',
    dispatchCount(stHigh) > dispatchCount(stLow),
    JSON.stringify({ low: dispatchCount(stLow), high: dispatchCount(stHigh) }));
  // 仏印: 自活減衰で充足・航空が減り、進駐接続で目標回復＋糧食消費・船腹占有
  const stFr = mk(1944, 1);
  const saigon = stFr.bases.find((b) => b.id === 'saigon');
  const frUnits = stFr.bases.flatMap((b) => (b.groundUnits || []).filter((u) => u.owner === 'FR')
    .map((u) => { hist.ensureEquipmentFill(u, b); return u; }));
  const avgFill = () => frUnits.reduce((a, u) => a + u.equipmentFill, 0) / Math.max(1, frUnits.length);
  const fillBefore = avgFill();
  const airKey = Object.keys(saigon.airUnits || {})[0] || 'fr_ms406';
  saigon.airUnits = { [airKey]: 100 };
  for (let t = 0; t < 120; t++) { stFr.currentTurn = 1000 + t; hist.processConditionLinkage(stFr, []); }
  check('条件連動: 仏印自活で装備充足と航空機が減衰する',
    avgFill() < fillBefore && (saigon.airUnits[airKey] || 0) < 100
    && hist.frReplenishTarget(stFr) === 0.55,
    JSON.stringify({ fill: [fillBefore, avgFill()], air: saigon.airUnits[airKey] }));
  const stLink = mk(1942, 1);
  stLink.historical.flags.southernIndochina = true;
  const sg2 = stLink.bases.find((b) => b.id === 'saigon');
  if (sg2.owner === 'FR') sg2.accessOwner = 'JP';
  stLink.bases.filter((b) => b.owner === 'JP').forEach((b) => { b.food = Math.max(b.food || 0, 500); });
  const foodBefore = stLink.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.food || 0), 0);
  stLink.currentTurn = 500; hist.processConditionLinkage(stLink, []);
  const foodAfter = stLink.bases.filter((b) => b.owner === 'JP').reduce((a, b) => a + (b.food || 0), 0);
  check('条件連動: 仏印進駐接続で目標回復し糧食・船腹を消費する',
    hist.frJapanLinked(stLink) && hist.frReplenishTarget(stLink) === 0.75
    && foodAfter < foodBefore && stLink.historical.shipping.JP.conditionOccupiedTonnage === 80000,
    JSON.stringify({ food: [foodBefore, foodAfter], quality: stLink.historical.conditionLinkage.frLinkQuality }));
  // ソ連上限
  const stSu = mk(1943, 1);
  const capWar = hist.aiFormationCap('SU', stSu);
  const stSu45 = mk(1945, 6);
  hist.setPair(stSu45, 'JP', 'US', { alignment: 'hostile', war: true });
  const capReleased = hist.aiFormationCap('SU', stSu45);
  const stSuPeace = mk(1945, 6);
  check('条件連動: ソ連地図内上限は対独戦中×0.5・独降伏＋太平洋交戦で解放',
    capWar === 540000 && capReleased === 1080000 && hist.aiFormationCap('SU', stSuPeace) === 540000
    && hist.conditionalGarrisonFactor(stSuPeace, 'SU', 1.65) === 1.3,
    JSON.stringify({ capWar, capReleased }));
  // 英緊急枠・置換需要
  const stUk = mk(1942, 9);
  hist.setPair(stUk, 'JP', 'UK', { alignment: 'hostile', war: true });
  const eraWar = ai.ukOffmapEra(stUk);
  const stUkPeace = mk(1942, 9);
  check('条件連動: 英ハリケーン緊急輸送枠は日英交戦条件',
    eraWar.emergencyAirSlot === true && eraWar.airSlots === ai.ukOffmapEra(stUkPeace).airSlots + 1,
    JSON.stringify({ war: eraWar.airSlots, peace: ai.ukOffmapEra(stUkPeace).airSlots }));
  // 豪州人的上限の定数と要約
  const summary = hist.conditionLinkageSummary(mk(1944, 6));
  check('条件連動: 豪州1944年人的上限と外交要約が取れる',
    hist.CONDITION_LINKAGE.au.manpowerMulFrom1944 === 0.7 && summary.au.manpowerCapped === true
    && Boolean(summary.us.label) && Boolean(summary.fr.label) && Boolean(summary.su.label),
    JSON.stringify(summary));
  // 旧セーブ互換: conditionLinkage欠落でも要約・処理が動く
  const stOld = mk(1942, 1); delete stOld.historical.conditionLinkage;
  check('条件連動: 旧セーブ欠落フィールドを補完できる',
    Boolean(hist.conditionLinkageSummary(stOld).us.label)
    && Boolean(hist.processConditionLinkage(stOld, [])));
} catch (e) { check('条件連動回帰', false, e.stack); }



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
  const east = world.STRATEGIC_RAILWAYS.find((r) => r.id === 'calcutta|madras');
  const bombayMadras = world.STRATEGIC_RAILWAYS.find((r) => r.id === 'bombay|madras');
  const madras = st.bases.find((b) => b.id === 'madras');
  check('インド幹線: 東海岸線・ボンベイ—マドラス線が広軌で接続（要衝で容量逓減）',
    east?.gauge === 'broad' && east?.capacity === 330 && east.chokepoint === 'bridge' && east.via.length >= 5
    && bombayMadras?.gauge === 'broad' && bombayMadras?.capacity === 330 && bombayMadras.chokepoint === 'pass'
    && madras.landRoutes.length >= 5,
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
    railSnap?.conditionBand === '大破' && railSnap.age === 0 && railSnap.weight === 1);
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
  const readSrc = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  const app = readSrc('ui/strategic-app.js');
  check('全体監査: 強襲上陸・甲標的の敵拠点探索が友好ゲートで塞がれない',
    !app.includes('(!isFriendlyOwner(b.owner, fleet.owner) && b.accessOwner !== fleet.owner) || !predicate(b)')
    && app.includes('b.owner !== f.owner && !api.isAlliedFaction(b.owner, f.owner)')
    && app.includes('b.canLand !== false || (b.riverPort && api.riverLandingCheck'));
  check('全体監査: 戦術帰還は手動セーブを上書きせずオートセーブへ',
    app.includes("saveGameToSlot('pacificwar_strategic_autosave', 'strategic-autosave')")
    && !app.includes("saveGameToSlot('pacificwar_strategic_save', 'strategic-autosave')"));
  const ai = readSrc('game/strategic-ai.js'), econ = readSrc('game/strategic-economy.js');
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
  check('監査: 西海岸増設船台はSF/SD/シアトル+4・真珠湾+1・マニラ0',
    bonusAt('san_francisco') === 4 && bonusAt('san_diego') === 4 && bonusAt('seattle') === 4
    && bonusAt('pearl_harbor') === 1 && bonusAt('manila') === 0,
    JSON.stringify(['san_francisco','san_diego','seattle','pearl_harbor','manila'].map(bonusAt)));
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
    && header.kind === 'strategic-save' && header.meta.baseCount === 331
    && enc.storedChars < enc.rawChars * 0.2,
    JSON.stringify({ raw: enc.rawChars, stored: enc.storedChars, header }));
  const dec = await cui.decodeStoredPayload(enc.text);
  const restored = api.importStrategicSaveData(dec.text);
  check('圧縮保存: 往復で拠点331件・外交状態・スコアが一致する',
    dec.ok && restored.bases.length === 331
    && hist.isWarPair('JP', 'US', restored)
    && hist.strategicScore(restored, 'JP').total === scoreBefore,
    JSON.stringify({ bases: restored.bases.length, score: hist.strategicScore(restored, 'JP').total, scoreBefore }));
  // 旧形式: v3非圧縮・v2（ミラー付き）とも封筒なしで読める
  const legacyV3 = await cui.decodeStoredPayload(rawSave);
  check('圧縮保存: v3非圧縮セーブを旧形式として読み込める',
    legacyV3.ok && legacyV3.legacy && api.importStrategicSaveData(legacyV3.text).bases.length === 331);
  const v2obj = JSON.parse(rawSave);
  v2obj.saveFormatVersion = 2;
  v2obj.diplomacy = { US: { relation: -100 } };
  v2obj.declaredWars = [{ a: 'JP', b: 'US', year: 1941, month: 12 }];
  delete v2obj.historical;
  const legacyV2 = await cui.decodeStoredPayload(JSON.stringify(v2obj));
  const restoredV2 = api.importStrategicSaveData(legacyV2.text);
  check('圧縮保存: v2以前のセーブ（外交ミラー付き）も読み込める',
    legacyV2.ok && legacyV2.legacy && restoredV2.bases.length === 331 && hist.isWarPair('JP', 'US', restoredV2));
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
    !decNoApi.ok && /対応していません/.test(decNoApi.reason));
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
    check('河川港第1段階: 初期停泊3件が河川港で、区分内は泊地補給可・戦艦は不可',
      JSON.stringify(riverFleet) === JSON.stringify(['cn_1935_2nd_fleet@nanjing', 'fr_1935_indochina@saigon', 'su_1935_amur@khabarovsk'])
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
      (econSrc.match(/ratio:.*allyBurdenMul/g) || []).length >= 3);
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
    check('監査7/16/20: 支援上限UIはタイのみ・結果通知・強さ選択初期化がある',
      modalSrc.includes("fp.code === 'TH' ? `<div")
      && modalSrc.includes('【要請結果】')
      && modalSrc.includes('allyReqStateRef'));
    check('監査23: wikiが実態（同盟前は資源交渉のみ・負担残留・支援上限はタイのみ等）に合う',
      wikiText.includes('同盟前は資源の交渉のみ')
      && wikiText.includes('出す前に')
      && wikiText.includes('負担は要請の期間が終わっても')
      && wikiText.includes('支援の上限はタイだけ')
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
    legacy1.bases.length === 331 && legacy2.bases.length === 331
    && legacySeq1.join() === legacySeq2.join());

  // 壊れた rngState は旧セーブ扱い／数値は32bitへ正規化
  const brokenSave = JSON.parse(exportedRng);
  brokenSave.rngState = 'abc';
  const brokenRestored = api.importStrategicSaveData(JSON.stringify(brokenSave));
  const hugeSave = JSON.parse(exportedRng);
  hugeSave.rngState = 2 ** 40 + 123;
  const hugeRestored = api.importStrategicSaveData(JSON.stringify(hugeSave));
  check('乱数状態: 壊れた内部状態でも読めて正規化される',
    brokenRestored.bases.length === 331 && brokenRestored.rngState === undefined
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
    && tacAppSrc.includes('保存されていた戦闘の続きから再開しました'));

  // --- 2026-12-20監査の回帰 ---
  // 読込が途中で例外になっても現行ゲームの乱数列が壊れない
  const corruptSave = JSON.parse(exportedRng);
  corruptSave.fleets[0].intel = 'x';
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


console.log('[歴史考証] 2026-12-20 全体考証回帰');
try {
  const ships = globalThis.SolomonShips, air = globalThis.SolomonAircraft, ground = globalThis.SolomonGround;
  const tech = globalThis.SolomonTechTree, hist = globalThis.SolomonHistorical;
  const st1935 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const baseOf = (id) => st1935.bases.find((b) => b.id === id);
  const fleetShips = st1935.fleets.flatMap((f) => f.ships);
  check('歴史考証: 1935年初期編成に神川丸がおらず出雲は装甲巡洋艦',
    !fleetShips.some((sh) => sh.name === '神川丸')
    && fleetShips.find((sh) => sh.name === '出雲')?.classKey === 'armored_cruiser');
  check('歴史考証: 平海・千代田・シドニーの建造キューと豪州艦隊母港',
    st1935.buildQueue.find((q) => q.id === 'build_init_pinghai')?.daysLeft === 534
    && st1935.buildQueue.some((q) => q.shipName === '千代田' && q.daysLeft === 1460)
    && st1935.buildQueue.find((q) => q.id === 'build_init_sydney')?.baseId === 'sydney'
    && st1935.fleets.find((f) => f.id === 'au_1935_fleet')?.dockedBaseId === 'sydney');
  check('歴史考証: ウェーク/ミッドウェー/ビルマ飛行場と延安・資源産地',
    baseOf('wake').airbaseLv === 0 && baseOf('midway').airbaseLv === 0
    && ['lashio', 'myitkyina', 'mandalay', 'toungoo'].every((id) => baseOf(id).airbaseLv === 1)
    && (baseOf('yanan').industry.ammoFactory || 0) === 0
    && baseOf('haiphong').industry.coalMine === 1 && baseOf('adelaide').industry.ironMine === 1
    && !baseOf('kunming').name.includes('滇緬公路') && !baseOf('lashio').name.includes('滇緬公路'));
  check('歴史考証: 英潜水艦諸元と速力・タンカー・兵装文面',
    ['uk_porpoise_ss', 'uk_s_ss', 'uk_t_ss', 'uk_u_ss', 'uk_xe_midget'].every((k) => Number.isFinite(ships.SHIP_CLASSES[k].airCap) && ships.SHIP_CLASSES[k].buoyancy > 0)
    && ships.SHIP_CLASSES.takao_ca.maxKt === 34 && ships.SHIP_CLASSES.kuma_cl.maxKt === 36
    && ships.SHIP_CLASSES.lexington_cv.maxKt === 33 && ships.SHIP_CLASSES.t2_tanker_ao.maxKt === 16
    && ships.SHIP_CLASSES.ao_tl1.cruiseKt === 16
    && ships.SHIP_CLASSES.gridley_dd.armament.torp.includes('16門')
    && ships.SHIP_CLASSES.th_rattanakosin_gunboat.torpPower === 0);
  // 電探年代ゲート: 1935年は米巡洋艦も電探なし、1940年以降有効、日本は1943年から
  const mkShip = (classKey) => ships.ensureShipState({ name: 'test', classKey, mods: [] });
  ships.setEraYear(1935);
  const radar1935 = ships.getShipEffectiveStats(mkShip('neworleans_ca')).airRadarNm;
  ships.setEraYear(1941);
  const radar1941 = ships.getShipEffectiveStats(mkShip('neworleans_ca')).airRadarNm;
  const jpRadar1941 = ships.getShipEffectiveStats(mkShip('fuso_1944_bb')).airRadarNm;
  ships.setEraYear(1944);
  const jpRadar1944 = ships.getShipEffectiveStats(mkShip('fuso_1944_bb')).airRadarNm;
  ships.setEraYear(1945);
  check('歴史考証: 電探は年代ゲートで1935年に効かない',
    radar1935 === 0 && radar1941 > 0 && jpRadar1941 === 0 && jpRadar1944 > 0,
    `us1935=${radar1935} us1941=${radar1941} jp1941=${jpRadar1941} jp1944=${jpRadar1944}`);
  // 高雄型改装前は電探なし（諸元0）で、文面もソロモン投入時の電探装備を
  // うたわない。電探増備は1943年以降として明記する（艦影は1943年から描画）。
  check('歴史考証: 高雄型改装前の電探文面は1943年以降の増備として明記',
    ships.SHIP_CLASSES.takao_early_ca.airRadarNm === 0
    && ships.SHIP_CLASSES.takao_early_ca.surfaceRadarNm === 0
    && ships.SHIP_CLASSES.takao_early_ca.note.includes('電探はなく')
    && ships.SHIP_CLASSES.takao_early_ca.note.includes('電探は1943年以降の増備')
    && !ships.SHIP_CLASSES.takao_early_ca.note.includes('機銃・電探の小規模な増備のみでソロモン')
    && (globalThis.SolomonWeaponEpisodes || {}).takao_early_ca.includes('ソロモン戦線投入時も電探はなかった')
    && (globalThis.SolomonWeaponEpisodes || {}).takao_early_ca.includes('電探は1943年以降に増備')
    && ships.SHIP_CLASSES.portland_ca.note.includes('レーダーの増設は1940年代に入ってから'));
  check('歴史考証: 上限（改装形態・試作・高速タンカー・千歳型別名）',
    world.LIMITED_UNIT_CAPS.ship.ise_hybrid_bb.total === 2
    && world.LIMITED_UNIT_CAPS.ship.chitose_cvl.total === 2
    && world.LIMITED_UNIT_CAPS.ship.ao_high_speed.total === 8
    && world.LIMITED_UNIT_CAPS.aircraft.a7m_reppu.mode === 'holding'
    && world.LIMITED_UNIT_CAPS.ground.th_bofors_40_aa.total === 1);
  check('歴史考証: 航空・陸上装備の解禁年と型式',
    air.AIRCRAFT_TYPES.kate_12.build.minYear === 1939
    && air.AIRCRAFT_TYPES.kikka_jet.airCombat <= 6
    && air.AIRCRAFT_TYPES.ki102_b.name.includes('甲型')
    && air.AIRCRAFT_TYPES.sb2c_helldiver.build.minYear === 1944
    && ground.GROUND_WEAPON_TYPES.type88_75mm_aa.build.minYear === 1935
    && ground.GROUND_WEAPON_TYPES.type99_105.name.includes('山砲')
    && !baseOf('nanjing').airUnits?.he66);
  const jpNode = (k) => tech.TECH_TREE_DEFS.JP.find((n) => n.key === k);
  const usNode = (k) => tech.TECH_TREE_DEFS.US.find((n) => n.key === k);
  const jpDoc = (k) => tech.DOCTRINE_TREE_DEFS.JP.find((n) => n.key === k);
  check('歴史考証: 技術・戦訓の無効効果と前提是正',
    jpDoc('jp_doc_sub_attrition').bonus.evasionMul > 1.04
    && jpNode('jp_nav_escort_kaibokan').effect.shipAswMul > 1.17
    && jpNode('jp_nav_escort_kaibokan').effect.unlockHulls.includes('ao_tl2')
    && jpNode('jp_nav_shinano_conv').prereq.includes('jp_yamato_design')
    && !jpNode('jp_nav_oxygen_torp').effect.shipAswMul
    && usNode('us_air_std_44').effect.airSurvivabilityMul > 1.08
    && !usNode('us_nuclear_sub_plan').effect.unlockUnits);
  const dipState = (y, m) => { const s2 = world.createStrategicScenarioState('long_1935_01_01', 'JP'); hist.ensureHistoricalSystems(s2); s2.eraYear = y; s2.eraMonth = m; hist.processHistoricalSystems(s2, { year: y, month: m }, []); return s2; };
  check('歴史考証: 外交年代（独蘭1940年5月・仏休戦・ソ連援助は共同交戦でない）',
    hist.isWarPair('DE', 'NL', dipState(1939, 9)) === false
    && hist.isWarPair('DE', 'NL', dipState(1940, 5)) === true
    && hist.isWarPair('DE', 'FR', dipState(1940, 8)) === false
    && hist.isWarPair('SU', 'CCP', dipState(1938, 1)) === false
    && hist.isWarPair('SU', 'CN', dipState(1938, 1)) === false);
} catch (e) { check('歴史考証回帰', false, e.stack); }


// 小拠点・前線補給バランス（2026-12-20 優先度2）
try {
  const hist = globalThis.SolomonHistorical;
  const ai = globalThis.SolomonStrategicAI;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st);
  const byId = (id) => st.bases.find((b) => b.id === id);
  // 無守備・無航空・非交戦の港1（コロンバンガラ）は前線補給の対象にならない
  const ukPlan = hist.frontlineSupplyPlan(st, 'UK', 1000);
  check('小拠点: 無人の港1は前線補給を受けず、需要のある拠点が受ける',
    !ukPlan.some((x) => x.baseId === 'kolombangara') && ukPlan.length > 0
    && ukPlan.every((x) => x.ammo <= x.throughput && x.food <= x.throughput),
    JSON.stringify(ukPlan));
  check('小拠点: 前線補給の配達総量がプールを超えない',
    ukPlan.reduce((a, x) => a + x.ammo, 0) <= 1000
    && ukPlan.reduce((a, x) => a + x.food, 0) <= 1000);
  // 交戦中の大拠点が、弾薬絶対量の少ない無人小拠点より優先される
  const sing = byId('singapore');
  sing.groundBattle = { active: true }; sing.ammo = 200; sing.food = 200;
  const ukPlan2 = hist.frontlineSupplyPlan(st, 'UK', 1000);
  const singPlan = ukPlan2.find((x) => x.baseId === 'singapore');
  check('小拠点: 交戦中の大拠点が最大シェアを受ける',
    Boolean(singPlan) && ukPlan2.every((x) => x.ammo <= singPlan.ammo),
    JSON.stringify(ukPlan2));
  // 港1の揚陸上限（65）を超えず、余りは他拠点へ再配分される
  const ishigaki = byId('ishigaki');
  ishigaki.ammo = 0; ishigaki.food = 0;
  const jpPlan = hist.frontlineSupplyPlan(st, 'JP', 1000);
  const ishiPlan = jpPlan.find((x) => x.baseId === 'ishigaki');
  check('小拠点: 港1の受取は揚陸上限以内で余りが再配分される',
    (!ishiPlan || (ishiPlan.ammo <= 65 && ishiPlan.food <= 65))
    && jpPlan.reduce((a, x) => a + x.ammo, 0) > 65,
    JSON.stringify(jpPlan));
  // AI輸送の需要判定: 無人小拠点は0、守備のある小拠点は正
  check('小拠点: AI輸送需要は無人0・守備あり正',
    ai.aiFrontPortNeed(st, byId('kolombangara')) === 0
    && ai.aiFrontPortNeed(st, byId('manokwari')) > 0);
  byId('kolombangara').groundUnits = [{ id: 'g_kolo', name: '守備隊', owner: 'UK', manpower: 800, equipment: {} }];
  check('小拠点: 守備を置くとAI輸送・前線補給の需要が生まれる',
    ai.aiFrontPortNeed(st, byId('kolombangara')) > 0
    && hist.frontlineSupplyPlan(st, 'UK', 1000).some((x) => x.baseId === 'kolombangara'));
  // 小規模拡張の費用・工期（Lv0→1 / 1→2 は抑え、Lv2→3 は従来）
  const adakAir = hist.baseExpansionQuote(st, byId('adak'), 'airfield');
  const koloAir = hist.baseExpansionQuote(st, byId('kolombangara'), 'airfield');
  const trukPort = hist.baseExpansionQuote(st, byId('truk'), 'port');
  check('小拠点: 小規模拡張は応急設営として費用・工期が抑えられる',
    adakAir.cost.cement === 140 && adakAir.cost.iron === 90 && adakAir.days <= 115
    && koloAir.cost.cement === 140 && trukPort.cost.cement === 460,
    JSON.stringify({ adakAir, koloAir, trukPort }));
  // AI自発の小拠点開発: 資材のある需要拠点へ拡張が着工される
  const st2 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st2);
  st2.eraYear = 1942; st2.eraMonth = 6;
  const adak = st2.bases.find((b) => b.id === 'adak');
  adak.groundUnits = [{ id: 'g_adak', name: '守備隊', owner: 'US', manpower: 1000, equipment: {} }];
  adak.cement = 600; adak.iron = 600;
  for (let i = 0; i < 3; i++) { st2.currentTurn = i + 1; globalThis.SolomonStrategicAI.processStrategicAITurn(st2, []); }
  check('小拠点: AIが需要のある小拠点の拡張に自発着工する',
    (st2.facilityQueue || []).some((q) => q.owner === 'US' && q.kind === 'baseExpansion'),
    JSON.stringify((st2.facilityQueue || []).filter((q) => q.kind === 'baseExpansion')));
  // 拡張完了で備蓄上限が新しいLvへ即時追随する
  const adak2 = byId('adak');
  const ammoCapBefore = adak2.maxStock.ammo;
  hist.completeBaseExpansion(st, { expansionKind: 'airfield', label: '飛行場 Lv.1' }, adak2, [], 'JP');
  check('小拠点: 拡張完了で備蓄上限が追随する',
    adak2.airbaseLv === 1 && adak2.maxStock.ammo > ammoCapBefore,
    JSON.stringify({ before: ammoCapBefore, after: adak2.maxStock.ammo }));

  // --- バグチェック回帰（2026-12-20） ---
  const mkBase = (id, over = {}) => ({ id, owner: 'UK', portLv: 1, tier: 3, isPort: true,
    groundUnits: [{ owner: 'UK', manpower: 1000 }], airUnits: {},
    ammo: 0, food: 0, maxStock: { ammo: 1000, food: 1000 }, ...over });
  // 交戦拠点が大不足の非交戦拠点に選出枠から押し出されない
  const battleBases = Array.from({ length: 8 }, (_, i) => mkBase(`battle_${i}`,
    { groundUnits: [], groundBattle: { active: true }, ammo: 476, food: 1000 }));
  const battlePlan = hist.frontlineSupplyPlan(
    { bases: [...battleBases, mkBase('big_rear', { groundUnits: [{ owner: 'UK', manpower: 10000 }] })], facilityQueue: [] },
    'UK', 1000);
  check('小拠点監査: 交戦拠点が選出枠から押し出されない',
    battleBases.every((b) => battlePlan.some((x) => x.baseId === b.id)),
    JSON.stringify(battlePlan));
  // 片品目のプールが選出枠の都合で丸ごと未使用にならない
  const foodBases = Array.from({ length: 8 }, (_, i) => mkBase(`food_${i}`, { ammo: 1000, food: 0 }));
  const itemPlan = hist.frontlineSupplyPlan(
    { bases: [...foodBases, mkBase('ammo_only', { ammo: 0, food: 1000 })], facilityQueue: [] }, 'UK', 1000);
  check('小拠点監査: 品目別プールが未使用にならない',
    itemPlan.some((x) => x.baseId === 'ammo_only' && x.ammo > 0)
    && itemPlan.reduce((a, x) => a + x.ammo, 0) <= 1000
    && itemPlan.reduce((a, x) => a + x.food, 0) <= 1000,
    JSON.stringify(itemPlan));
  // 壊れた入力・敵部隊のみ・重複拠点で壊れない
  check('小拠点監査: 壊れたプール・非配列・敵部隊のみは配達なし',
    hist.frontlineSupplyPlan({ bases: [mkBase('a')], facilityQueue: [] }, 'UK', 'abc').length === 0
    && hist.frontlineSupplyPlan({ bases: {}, facilityQueue: {} }, 'UK', 100).length === 0
    && hist.frontlineSupplyPlan({ bases: [mkBase('enemy_only',
      { groundUnits: [{ owner: 'JP', manpower: 5000 }] })], facilityQueue: [] }, 'UK', 100).length === 0);
  const dupPlan = hist.frontlineSupplyPlan(
    { bases: [mkBase('dup'), mkBase('dup')], facilityQueue: [] }, 'UK', 1000);
  check('小拠点監査: 重複拠点で揚陸上限が二重にならない',
    dupPlan.length === 1 && dupPlan[0].ammo <= 65 && dupPlan[0].food <= 65,
    JSON.stringify(dupPlan));
  // AI需要: 敵・行軍中・他陣営工事は数えない
  const kolo = byId('kolombangara');
  kolo.groundUnits = [{ owner: 'JP', manpower: 2000 }, { owner: 'UK', manpower: 2000, marching: true }];
  check('小拠点監査: AI需要は敵・行軍中部隊を数えない', ai.aiFrontPortNeed(st, kolo) === 0);
  // AI輸送: 需要の大きい小拠点への新規航路が既存航路の増強より優先され、復路で糧食を持ち帰らない
  const st3 = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st3);
  const sf3 = st3.bases.find((b) => b.id === 'san_francisco');
  const adak3 = st3.bases.find((b) => b.id === 'adak');
  adak3.groundUnits = [{ id: 'g_adak3', name: '守備隊', owner: 'US', manpower: 1000, equipment: {} }];
  adak3.ammo = 0; adak3.food = 0; adak3.cement = 0; adak3.iron = 0;
  for (let i = 1; i <= 6; i++) {
    st3.fleets.push({ id: `us_audit_tp_${i}`, name: `米輸送船${i}隊`, short: `米輸送船${i}`, owner: 'US',
      type: 'TP', formation: 'double_column', lat: sf3.lat, lon: sf3.lon, dockedBaseId: sf3.id,
      speedMode: 'cruise', radioSilence: true, fuel: 1000, maxFuel: 1200, baseFuelPerHour: 8,
      maxShips: 20, waypoints: [], cargoLoad: {}, troopLoad: [],
      ships: [{ name: `米輸送船${i}号`, classKey: 'liberty_tp', mods: [], airUnits: {} }] });
  }
  const tp3 = globalThis.SolomonStrategicTransport;
  tp3.createConvoyRouteForShip(st3, { fleetId: 'us_audit_tp_1', shipName: '米輸送船1号',
    fromBaseId: 'san_francisco', toBaseId: 'pearl_harbor',
    outboundResources: ['ammo', 'food'], returnResources: [], oneWay: false });
  ai.runAiTransportAssignment(st3, 'US', false);
  const adakRoute = (st3.autoConvoys || []).find((ac) => ac.owner === 'US' && ac.toBaseId === 'adak');
  check('小拠点監査: 小拠点新規航路が増強より優先され復路で糧食を持ち帰らない',
    Boolean(adakRoute) && !(adakRoute.returnResources || []).includes('food'),
    JSON.stringify((st3.autoConvoys || []).map((ac) => [ac.fromBaseId, ac.toBaseId, ac.returnResources])));
  // 拡張完了が目標Lvを超えない
  const kolo2 = byId('kolombangara');
  const portBefore = kolo2.portLv;
  hist.completeBaseExpansion(st, { expansionKind: 'port', label: '港湾 Lv.1', targetLv: portBefore }, kolo2, [], 'JP');
  check('小拠点監査: 拡張完了が目標Lvを超えない', kolo2.portLv === portBefore);
} catch (e) { check('小拠点・前線補給回帰', false, e.stack); }


// 国別徴用輸送船（2026-12-20）: 全陣営転換・船腹勘定・AI確保・旧セーブ移行
try {
  const hist = globalThis.SolomonHistorical;
  const ai = globalThis.SolomonStrategicAI;
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(st);
  // 日本初期貨物船腹は特設輸送船5隻分（30,000トン）を差し引いた387万トン
  check('徴用: 日本初期船腹は特設輸送船5隻分を差し引く',
    st.historical.shipping.JP.cargo === 3870000, String(st.historical.shipping.JP.cargo));
  // 移行は冪等（再実行で二重に引かない）
  hist.ensureHistoricalSystems(st);
  check('徴用: 船腹勘定移行は冪等', st.historical.shipping.JP.cargo === 3870000);
  // 輸送船を建造できない陣営（蘭）でも徴用できる。蘭印船は5,000トン
  const batavia = st.bases.find((b) => b.owner === 'NL' && (b.portLv || 0) >= 2 && !b.riverPort);
  const nlBefore = st.historical.shipping.NL.cargo;
  const r1 = api.startRequisitionedTransport(st, batavia, 'NL');
  check('徴用: 蘭でも転換でき国別艦級で船腹が5,000トン減る',
    r1.ok && r1.job.classKey === 'nl_requisitioned_tp'
    && st.historical.shipping.NL.cargo === nlBefore - 5000, r1.reason || '');
  // 取消で船腹は全額戻る
  const c1 = api.cancelRequisitionedTransport(st, r1.job.id, 'NL');
  check('徴用: 取消で船腹が全額戻る',
    c1.ok && c1.tonnageBack === 5000 && st.historical.shipping.NL.cargo === nlBefore);
  // 港湾Lv1・同盟国港・船腹不足では不可
  const kolo = st.bases.find((b) => b.id === 'kolombangara');
  check('徴用: 港湾Lv1では不可', !api.startRequisitionedTransport(st, kolo, 'UK').ok);
  check('徴用: 同盟国港では不可（同盟国が担当）',
    !api.startRequisitionedTransport(st, batavia, 'JP').ok);
  const stPoor = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stPoor);
  stPoor.historical.shipping.TH.cargo = 2000;
  const bangkok = stPoor.bases.find((b) => b.owner === 'TH' && (b.portLv || 0) >= 2 && !b.riverPort);
  check('徴用: 船腹不足では不可',
    !api.startRequisitionedTransport(stPoor, bangkok, 'TH').ok
    && stPoor.historical.shipping.TH.cargo === 2000);
  // 日本の特設輸送船建造でも船腹から引き、取消で戻る（二重計上解消）
  const stJp = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stJp);
  const jpDock = stJp.bases.find((b) => b.owner === 'JP' && b.isDockyard && (b.portLv || 0) >= 4);
  const jpBefore = stJp.historical.shipping.JP.cargo;
  const rJp = api.startShipConstruction(stJp, jpDock, 'tp_transport', '', 'JP');
  check('徴用: 特設輸送船建造で船腹から6,000トン引く',
    rJp.ok && stJp.historical.shipping.JP.cargo === jpBefore - 6000
    && rJp.job.paidShippingTonnage === 6000, rJp.reason || '');
  const cJp = api.cancelShipConstruction(stJp, rJp.job.id, 'JP');
  check('徴用: 特設輸送船建造取消で船腹が戻る',
    cJp.ok && stJp.historical.shipping.JP.cargo === jpBefore);
  // 高速タンカー（川崎型）も徴用船のためタンカー船腹から引く
  const tankerBefore = stJp.historical.shipping.JP.tanker;
  const rAo = api.startShipConstruction(stJp, jpDock, 'ao_high_speed', '', 'JP');
  check('徴用: 高速タンカー建造でタンカー船腹から10,000トン引く',
    rAo.ok && stJp.historical.shipping.JP.tanker === tankerBefore - 10000, rAo.reason || '');
  api.cancelShipConstruction(stJp, rAo.job.id, 'JP');
  check('徴用: 高速タンカー建造取消でタンカー船腹が戻る',
    stJp.historical.shipping.JP.tanker === tankerBefore);
  // AIが輸送船ゼロの陣営で徴用により確保する（蘭・タイ・満州国・豪州）
  const stAi = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stAi);
  const started = ['NL', 'TH', 'MAN', 'AU'].map((side) => ai.runAiRequisition(stAi, side, true));
  check('徴用: AIが輸送船ゼロ陣営で国別艦級の徴用を開始する',
    started.every((n) => n >= 1)
    && stAi.buildQueue.filter((q) => q.kind === 'requisition').length >= 4
    && stAi.buildQueue.filter((q) => q.kind === 'requisition')
      .every((q) => q.classKey === hist.requisitionedTransportSpec(q.owner)?.classKey),
    JSON.stringify(started));
  // 艤装完了で港待機の単艦輸送船団として就役する
  const stDone = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stDone);
  const bkk = stDone.bases.find((b) => b.owner === 'TH' && (b.portLv || 0) >= 2 && !b.riverPort);
  const rDone = api.startRequisitionedTransport(stDone, bkk, 'TH');
  rDone.job.daysLeft = 1;
  api.processStrategicTurn(stDone);
  const commissioned = stDone.fleets.some((f) => f.owner === 'TH' && f.dockedBaseId === bkk.id
    && (f.ships || []).some((sh) => sh.classKey === 'th_requisitioned_tp' && !sh.sunk));
  check('徴用: 艤装完了で港待機輸送船として就役する', commissioned);
  // 旧セーブ移行: 旗が無く特設輸送船を持つ状態から一度だけ差し引く
  const stOld = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stOld);
  delete stOld.historical.requisitionAccountingV1;
  stOld.historical.shipping.JP.cargo = 3900000;
  hist.ensureHistoricalSystems(stOld);
  const once = stOld.historical.shipping.JP.cargo;
  hist.ensureHistoricalSystems(stOld);
  check('徴用: 旧セーブ移行は一度だけ差し引く',
    once === 3870000 && stOld.historical.shipping.JP.cargo === 3870000, String(once));
  // 国別艦級は建造カタログに入らず、各陣営の図鑑・識別図譜対象になる
  const catalogKeys = (world.getAvailableBuildCatalog(st, 'JP') || []).map((c) => c.classKey);
  const shipApiReq = globalThis.SolomonShips;
  const reqDefs = shipApiReq.REQUISITIONED_TRANSPORT_DEFS;
  const reqClasses = Object.entries(reqDefs).map(([side, def]) => [side, def, shipApiReq.SHIP_CLASSES[def.classKey]]);
  check('徴用: 国別13艦級が新造カタログ外・所有陣営と転換条件が一致する',
    reqClasses.length === 13 && !shipApiReq.SHIP_CLASSES.requisitioned_tp
    && reqClasses.every(([side, def, cls]) => cls && cls.owner === side
      && JSON.stringify(cls.owners) === JSON.stringify([side]) && cls.role === 'TP'
      && cls.catalogYear === 1935 && !cls.build && !catalogKeys.includes(def.classKey)
      && hist.requisitionedTransportSpec(side)?.classKey === def.classKey
      && hist.requisitionedClassTonnage(def.classKey) === def.tonnage
      && cls.requisition.tonnage === def.tonnage && cls.requisition.days === def.days));
  // 戦時標準船との序列: 徴用船は積載12以下・対空1以下・揚陸艇2以下に抑える
  const liberty = shipApiReq.SHIP_CLASSES.liberty_tp;
  const victory = shipApiReq.SHIP_CLASSES.victory_tp;
  const t2 = shipApiReq.SHIP_CLASSES.t2_tanker_ao;
  const jpReq = shipApiReq.SHIP_CLASSES.jp_requisitioned_tp;
  const jpSpecial = shipApiReq.SHIP_CLASSES.tp_transport;
  check('徴用: 戦時標準船・特設輸送船との序列が逆転しない',
    reqClasses.every(([, , cls]) => cls.cargo <= 12 && cls.aa <= 1
      && cls.landingCraftCap <= 2 && cls.buoyancy <= 35
      && cls.cruiseKt <= 11 && cls.maxKt <= 14)
    && jpReq.cargo < jpSpecial.cargo && jpReq.aa < jpSpecial.aa
    && jpReq.buoyancy < jpSpecial.buoyancy && jpReq.cruiseKt < jpSpecial.cruiseKt
    && reqClasses.every(([, , cls]) => cls.cargo < liberty.cargo && cls.aa < liberty.aa
      && cls.landingCraftCap < liberty.landingCraftCap && cls.cargo < victory.cargo
      && cls.maxKt < victory.maxKt && cls.cargo < t2.cargo && cls.aa < t2.aa));
  // 国別特色と燃費・乗員の配線
  const fleetOf = (classKey) => ({ owner: 'JP', type: 'TP', formation: 'double_column',
    speedMode: 'cruise', baseFuelPerHour: 10, ecoFuelMultiplier: 0.55, maxFuelMultiplier: 1.8,
    ships: [shipApiReq.ensureShipState({ name: '検証船', classKey, mods: [], airUnits: {} })] });
  const jpFuel = api.getFleetMovementSpec(fleetOf('jp_requisitioned_tp'), null).fuelPerHour;
  const deFuel = api.getFleetMovementSpec(fleetOf('de_requisitioned_tp'), null).fuelPerHour;
  check('徴用: 国別特色（米英大型・蘭独高速効率・日本揚陸艇と燃費・小国小型）と乗員',
    shipApiReq.SHIP_CLASSES.us_requisitioned_tp.cargo === 12
    && shipApiReq.SHIP_CLASSES.uk_requisitioned_tp.cargo === 12
    && shipApiReq.SHIP_CLASSES.nl_requisitioned_tp.cruiseKt === 11
    && shipApiReq.SHIP_CLASSES.de_requisitioned_tp.cruiseKt === 11
    && jpReq.landingCraftCap === 2 && jpReq.fuelUseMul > 1.1
    && shipApiReq.SHIP_CLASSES.th_requisitioned_tp.cargo < jpReq.cargo
    && shipApiReq.SHIP_CLASSES.ccp_requisitioned_tp.landingCraftCap === 0
    && Math.abs(jpFuel / deFuel - 1.15 / 0.9) < 0.001
    && hist.shipCrewNeed('us_requisitioned_tp') === 180
    && hist.shipCrewNeed('ccp_requisitioned_tp') === 60);
  // 旧汎用艦級の移行: 全容器・台帳・図譜・スナップショット・冪等性
  const stMigReq = {
    bases: [{ id: 'batavia', owner: 'NL' }, { id: 'bangkok', owner: 'TH' }],
    fleets: [
      { id: 'f-nl', owner: 'NL', ships: [{ name: '旧蘭船', classKey: 'requisitioned_tp' }] },
      { id: 'f-th', owner: 'TH', ships: [{ name: '旧泰船', classKey: 'requisitioned_tp' }] }
    ],
    withdrawnFleets: [{ owner: 'JP', ships: [{ name: '旧日船', classKey: 'requisitioned_tp' }] }],
    pendingReinforcements: [{ fleet: { owner: 'US', ships: [{ name: '旧米船', classKey: 'requisitioned_tp' }] } }],
    sunkShipRecords: [{ owner: 'UK', ship: { name: '旧英船', classKey: 'requisitioned_tp' } }],
    buildQueue: [
      { id: 'q-th', kind: 'requisition', owner: 'TH', baseId: 'bangkok', classKey: 'requisitioned_tp', paidShippingTonnage: 6000 },
      { id: 'q-nl', kind: 'requisition', baseId: 'batavia', classKey: 'requisitioned_tp', paidShippingTonnage: 6000 }
    ],
    ukOffmap: { queue: [{ classKey: 'requisitioned_tp' }] },
    limitedUnitLedger: { TH: { 'ship:requisitioned_tp': 2, 'ship:th_requisitioned_tp': 1 } },
    intelCatalog: { JP: { ships: { requisitioned_tp: { lv: 2, notes: ['旧識別'] } } } },
    beforeSnapshot: { ships: {
      'TH|旧泰船|requisitioned_tp|0': { owner: 'TH', name: '旧泰船', classKey: 'requisitioned_tp' },
      'NL|旧蘭船|requisitioned_tp|0': { owner: 'NL', name: '旧蘭船', classKey: 'requisitioned_tp' }
    } }
  };
  api.migrateRemovedShipClasses(stMigReq);
  const migOnceReq = JSON.stringify(stMigReq);
  api.migrateRemovedShipClasses(stMigReq);
  check('徴用: 旧汎用艦級が所有者別の国別艦級へ移行し冪等（支払い記録保持・曖昧な図譜は落とす）',
    stMigReq.fleets[0].ships[0].classKey === 'nl_requisitioned_tp'
    && stMigReq.fleets[1].ships[0].classKey === 'th_requisitioned_tp'
    && stMigReq.withdrawnFleets[0].ships[0].classKey === 'jp_requisitioned_tp'
    && stMigReq.pendingReinforcements[0].fleet.ships[0].classKey === 'us_requisitioned_tp'
    && stMigReq.sunkShipRecords[0].ship.classKey === 'uk_requisitioned_tp'
    && stMigReq.buildQueue[0].classKey === 'th_requisitioned_tp'
    && stMigReq.buildQueue[0].paidShippingTonnage === 6000
    && stMigReq.buildQueue[1].owner === 'NL'
    && stMigReq.buildQueue[1].classKey === 'nl_requisitioned_tp'
    && stMigReq.ukOffmap.queue.length === 0
    && stMigReq.limitedUnitLedger.TH['ship:th_requisitioned_tp'] === 3
    && !('ship:requisitioned_tp' in stMigReq.limitedUnitLedger.TH)
    && !stMigReq.intelCatalog.JP.ships.requisitioned_tp
    && Object.keys(stMigReq.beforeSnapshot.ships).every((k) => !k.includes('|requisitioned_tp|'))
    && JSON.stringify(stMigReq) === migOnceReq);
  // 所有者不明の旧汎用船・ジョブは未知艦級として残さず、英国本土枠へも入れない
  const stMigBrokenReq = {
    fleets: [{ id: 'f-broken', owner: 'NEUTRAL', ships: [{ name: '所有者不明船', classKey: 'requisitioned_tp' }] }],
    buildQueue: [
      { id: 'q-broken-owner', kind: 'requisition', owner: 'NEUTRAL', baseId: 'nowhere', classKey: 'requisitioned_tp' },
      { id: 'q-broken-kind', kind: 'ship', owner: 'TH', baseId: 'bangkok', classKey: 'requisitioned_tp' }
    ],
    bases: [{ id: 'bangkok', owner: 'TH' }],
    sunkShipRecords: [{ owner: 'NEUTRAL', ship: { name: '所有者不明沈没船', classKey: 'requisitioned_tp' } }],
    limitedUnitLedger: { NEUTRAL: { 'ship:requisitioned_tp': 1 } },
    beforeSnapshot: { ships: {
      'NEUTRAL|所有者不明船|requisitioned_tp|0': { owner: 'NEUTRAL', name: '所有者不明船', classKey: 'requisitioned_tp' },
      'TH|キーから推定|requisitioned_tp|0': { name: 'キーから推定', classKey: 'requisitioned_tp' }
    } }
  };
  api.migrateRemovedShipClasses(stMigBrokenReq);
  const stUkBadReq = { ukOffmap: { migratedLegacy: true, queue: [
    { id: 'bad-req', kind: 'ship', classKey: 'uk_requisitioned_tp', daysLeft: 1, totalDays: 1 }
  ] } };
  ai.ensureUkOffmap(stUkBadReq);
  check('徴用: 所有者不明の旧汎用船は除去され英国本土枠へ徴用船が入らない',
    stMigBrokenReq.fleets[0].ships.length === 0
    && stMigBrokenReq.buildQueue.length === 0
    && stMigBrokenReq.sunkShipRecords.length === 0
    && !('ship:requisitioned_tp' in stMigBrokenReq.limitedUnitLedger.NEUTRAL)
    && Boolean(stMigBrokenReq.beforeSnapshot.ships['TH|キーから推定|th_requisitioned_tp|0'])
    && Object.keys(stMigBrokenReq.beforeSnapshot.ships).length === 1
    && stUkBadReq.ukOffmap.queue.length === 0);
  // 戦術ハンドオフでは区画生成より前に移行し、輸送船の区画になる
  const tacReq = api.createBattleState({
    eraYear: 1942, eraMonth: 8, playerSide: 'JP', currentTurn: 1, bases: [],
    fleets: [{ id: 'f-th-tac', name: 'タイ輸送船団', short: 'タイ輸送', owner: 'TH', type: 'TP',
      formation: 'double_column', lat: 0, lon: 100, speedMode: 'cruise', fuel: 100, maxFuel: 100,
      baseFuelPerHour: 5, maxShips: 4,
      ships: [{ name: '旧タイ徴用船', classKey: 'requisitioned_tp', mods: [], airUnits: {} }] }]
  });
  check('徴用: 戦術ハンドオフの旧汎用船は国別艦級と輸送船区画で再開する',
    tacReq.fleets[0].ships[0].classKey === 'th_requisitioned_tp'
    && tacReq.fleets[0].ships[0].parts.some((p) => p.id === 'hull_p')
    && !tacReq.fleets[0].ships[0].parts.some((p) => p.type === 'torpedo'));
  // 識別図譜は所有者が1陣営だけ特定できる場合に引き継ぐ
  const stMigIntel = {
    fleets: [{ owner: 'TH', ships: [{ name: '旧泰船', classKey: 'requisitioned_tp' }] }],
    intelCatalog: { JP: { ships: {
      requisitioned_tp: { lv: 2, notes: ['旧識別'] },
      th_requisitioned_tp: { lv: 1, notes: ['新識別'] }
    } } }
  };
  api.migrateRemovedShipClasses(stMigIntel);
  check('徴用: 特定できる旧識別記録は国別艦級へ合算される',
    stMigIntel.intelCatalog.JP.ships.th_requisitioned_tp.lv === 2
    && JSON.stringify(stMigIntel.intelCatalog.JP.ships.th_requisitioned_tp.notes) === '["新識別","旧識別"]'
    && !stMigIntel.intelCatalog.JP.ships.requisitioned_tp);
} catch (e) { check('徴用輸送船回帰', false, e.stack); }

// 英国輸送船（2026-12-20）: Empire船・徴用客船・史実艦名プール・年代是正
try {
  const hist = globalThis.SolomonHistorical;
  const ai = globalThis.SolomonStrategicAI;
  const shipApiUk = globalThis.SolomonShips;
  const empire = shipApiUk.SHIP_CLASSES.uk_empire_tp;
  const liner = shipApiUk.SHIP_CLASSES.uk_hmt_liner_tp;
  check('英国輸送船: Empire船は1940年新造・客船は1939年徴用で諸元が推し案どおり',
    empire && empire.owner === 'UK' && empire.role === 'TP' && empire.catalogYear === 1940
    && empire.build?.minYear === 1940 && empire.ecoKt === 8.5 && empire.cruiseKt === 10 && empire.maxKt === 11.5
    && empire.aa === 3 && empire.cargo === 14 && empire.landingCraftCap === 2 && empire.buoyancy === 36
    && empire.build.resourceCost.iron === 100 && empire.build.resourceCost.cement === 40
    && empire.build.resourceCost.ammo === 60
    && liner && liner.owner === 'UK' && liner.role === 'TP' && liner.catalogYear === 1939 && !liner.build
    && liner.ecoKt === 14 && liner.cruiseKt === 17 && liner.maxKt === 20
    && liner.aa === 4 && liner.cargo === 16 && liner.landingCraftCap === 1 && liner.buoyancy === 50
    && liner.crewNeed === 400 && liner.fuelUseMul === 1.6
    && liner.requisition.tonnage === 15000 && liner.requisition.days === 45
    && liner.requisition.cost.iron === 30 && liner.requisition.cost.cement === 15
    && liner.requisition.cost.ammo === 20
    && JSON.stringify(liner.requisition.namePool) === JSON.stringify(
      ['エンプレス・オブ・オーストラリア', 'エンプレス・オブ・ジャパン', 'エンプレス・オブ・カナダ',
       'エンプレス・オブ・ロシア', 'エンプレス・オブ・アジア', 'アクィタニア'])
    && !liner.requisition.namePool.includes('エンプレス・オブ・ブリテン'));
  check('英国輸送船: デール1937・グレン1940・LST/LCI1943へ年代是正し上限が付く',
    shipApiUk.SHIP_CLASSES.uk_dale_tanker.catalogYear === 1937
    && shipApiUk.SHIP_CLASSES.uk_dale_tanker.build.minYear === 1937
    && shipApiUk.SHIP_CLASSES.uk_glen_lsi.catalogYear === 1940
    && shipApiUk.SHIP_CLASSES.uk_glen_lsi.build.minYear === 1940
    && shipApiUk.SHIP_CLASSES.uk_lst2.build.minYear === 1943
    && shipApiUk.SHIP_CLASSES.uk_lci_l.build.minYear === 1943
    && /米国で建造され英国へ供与/.test(shipApiUk.SHIP_CLASSES.uk_lst2.note)
    && /米国で建造され英国へ供与/.test(shipApiUk.SHIP_CLASSES.uk_lci_l.note)
    && world.limitedCapOf('ship', 'uk_hmt_liner_tp')?.total === 6
    && world.limitedCapOf('ship', 'uk_hmt_liner_tp')?.mode === 'lifetime'
    && world.limitedCapOf('ship', 'uk_glen_lsi')?.total === 4
    && world.limitedCapOf('ship', 'uk_dale_tanker')?.total === 4
    && world.limitedCapOf('ship', 'uk_dale_tanker')?.mode === 'holding');
  check('英国輸送船: Empire船・LCIは現地建造不可で本土枠のみ、客船は本土枠に入らない',
    !ai.isUkLocalShipClass('uk_empire_tp') && !ai.isUkLocalShipClass('uk_lci_l')
    && !ai.isUkLocalShipClass('uk_glen_lsi') && !ai.isUkLocalShipClass('uk_dale_tanker'));
  // Empire船の本土枠発注: 船腹は引かず、商船鉄鋼原資へ計上する
  const stEmp = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stEmp);
  stEmp.eraYear = 1940;
  const cargoBeforeEmp = stEmp.historical.shipping.UK.cargo;
  const offEmp = ai.ensureUkOffmap(stEmp);
  offEmp.stock = { iron: 5000, aluminum: 5000, ammo: 5000, machineTools: 5000 };
  const entryEmp = (world.SHIP_BUILD_CATALOG || []).find((c) => c.classKey === 'uk_empire_tp');
  const rEmp = ai.startUkOffmapJob(stEmp, 'ship', entryEmp);
  check('英国輸送船: Empire船発注は船腹を引かず商船鉄鋼原資と競合する',
    rEmp.ok && stEmp.historical.shipping.UK.cargo === cargoBeforeEmp
    && (offEmp.spent.merchantIron || 0) >= 100
    && offEmp.queue.some((j) => j.classKey === 'uk_empire_tp'), rEmp.reason || '');
  // 客船: 1938年は不可、1939年は史実艦名で艤装開始・取消で名が戻る
  const stLin = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stLin);
  const ukPort = stLin.bases.find((b) => b.owner === 'UK' && (b.portLv || 0) >= 2 && !b.riverPort);
  stLin.eraYear = 1938;
  check('英国輸送船: 客船は1939年前に徴用できない',
    !api.startRequisitionedTransport(stLin, ukPort, 'UK', 'uk_hmt_liner_tp').ok);
  stLin.eraYear = 1939;
  const cargoBeforeLin = stLin.historical.shipping.UK.cargo;
  const rLin = api.startRequisitionedTransport(stLin, ukPort, 'UK', 'uk_hmt_liner_tp');
  check('英国輸送船: 客船艤装は船腹15,000トンを引き史実艦名が付く',
    rLin.ok && rLin.job.shipName === 'エンプレス・オブ・オーストラリア'
    && rLin.job.paidShippingTonnage === 15000
    && stLin.historical.shipping.UK.cargo === cargoBeforeLin - 15000, rLin.reason || '');
  const cLin = api.cancelRequisitionedTransport(stLin, rLin.job.id, 'UK');
  const qLin2 = api.requisitionedTransportQuote(stLin, ukPort, 'UK', 'uk_hmt_liner_tp');
  check('英国輸送船: 艤装取消で船腹全額返還され艦名も戻る',
    cLin.ok && stLin.historical.shipping.UK.cargo === cargoBeforeLin
    && qLin2.pooledName === 'エンプレス・オブ・オーストラリア');
  // 就役で台帳へ記録され、沈んでも名は再使用されない
  const rLin2 = api.startRequisitionedTransport(stLin, ukPort, 'UK', 'uk_hmt_liner_tp');
  rLin2.job.daysLeft = 1;
  api.processStrategicTurn(stLin);
  const linerShip = stLin.fleets.flatMap((f) => f.ships || [])
    .find((sh) => sh.classKey === 'uk_hmt_liner_tp' && !sh.sunk);
  check('英国輸送船: 客船が港待機で就役し使用済み艦名台帳へ記録される',
    Boolean(linerShip) && linerShip.name === 'エンプレス・オブ・オーストラリア'
    && (stLin.usedShipNames?.uk_hmt_liner_tp || []).includes('エンプレス・オブ・オーストラリア'));
  if (linerShip) linerShip.sunk = true;
  const qLin3 = api.requisitionedTransportQuote(stLin, ukPort, 'UK', 'uk_hmt_liner_tp');
  check('英国輸送船: 沈んだ客船の名は再使用されず次の名になる',
    qLin3.pooledName === 'エンプレス・オブ・ジャパン');
  // セーブ往復で台帳と客船ジョブが残る
  stLin.eraYear = 1939; // ターン処理で実日付（1935年）へ戻るため再設定
  const rLin3 = api.startRequisitionedTransport(stLin, ukPort, 'UK', 'uk_hmt_liner_tp');
  const savedLin = api.exportStrategicSaveData(stLin);
  const loadedLin = api.importStrategicSaveData(savedLin);
  check('英国輸送船: セーブ往復で艦名台帳と客船艤装ジョブが保持される',
    rLin3.ok && loadedLin
    && (loadedLin.usedShipNames?.uk_hmt_liner_tp || []).includes('エンプレス・オブ・オーストラリア')
    && (loadedLin.buildQueue || []).some((q) => q.kind === 'requisition'
      && q.classKey === 'uk_hmt_liner_tp' && q.shipName === 'エンプレス・オブ・ジャパン'
      && q.paidShippingTonnage === 15000),
    JSON.stringify({ r: rLin3.reason, used: loadedLin?.usedShipNames,
      jobs: (loadedLin?.buildQueue || []).filter((q) => q.kind === 'requisition') }));
  // 生涯上限6隻に達したら徴用不可
  const stCap = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stCap);
  stCap.eraYear = 1942;
  stCap.limitedUnitLedger = stCap.limitedUnitLedger || {};
  stCap.limitedUnitLedger.UK = { ...(stCap.limitedUnitLedger.UK || {}), 'ship:uk_hmt_liner_tp': 6 };
  const ukPortCap = stCap.bases.find((b) => b.owner === 'UK' && (b.portLv || 0) >= 2 && !b.riverPort);
  check('英国輸送船: 客船は生涯6隻で打ち止めになる',
    !api.requisitionedTransportQuote(stCap, ukPortCap, 'UK', 'uk_hmt_liner_tp').ok);
  // AI英国は開戦後に客船を優先確保する
  const stAiUk = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stAiUk);
  stAiUk.eraYear = 1940;
  const startedUk = ai.runAiRequisition(stAiUk, 'UK', true);
  check('英国輸送船: AI英国が客船を徴用確保する',
    startedUk >= 1 && stAiUk.buildQueue.some((q) => q.kind === 'requisition'
      && q.classKey === 'uk_hmt_liner_tp' && q.shipName === 'エンプレス・オブ・オーストラリア'),
    JSON.stringify(startedUk));
  // AI英国は1940年以降、Empire船の新造枠を残して徴用を抑える
  const stAiCap = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stAiCap);
  stAiCap.eraYear = 1940;
  const ukFleetCap = stAiCap.fleets.find((f) => f.owner === 'UK');
  ukFleetCap.ships.push(
    { name: 'エンプレス・オブ・アジア', classKey: 'uk_hmt_liner_tp', mods: [], airUnits: {} },
    { name: '英国徴用輸送船1号', classKey: 'uk_requisitioned_tp', mods: [], airUnits: {} },
    { name: '英国徴用輸送船2号', classKey: 'uk_requisitioned_tp', mods: [], airUnits: {} },
    { name: '英国徴用輸送船3号', classKey: 'uk_requisitioned_tp', mods: [], airUnits: {} });
  check('英国輸送船: AI英国はEmpire船枠を残し徴用だけで埋めない',
    ai.runAiRequisition(stAiCap, 'UK', true) === 0);
  // AI船腹下限は実トン数で判定（客船15,000t後に通常船7,000tを重ねない）
  const stAiFloor = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stAiFloor);
  stAiFloor.eraYear = 1940;
  stAiFloor.historical.shipping.UK.cargo = hist.SHIPPING_BASE.UK.cargo * 0.25 + 20000;
  check('英国輸送船: AI徴用の船腹下限は客船分を含め実トン数で止まる',
    ai.runAiRequisition(stAiFloor, 'UK', true) === 1
    && stAiFloor.historical.shipping.UK.cargo >= hist.SHIPPING_BASE.UK.cargo * 0.25);
  // migratedLegacy済みセーブでも現地建造不可になったLCI（L）ジョブは本土枠へ移る
  const stLegacyLci = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stLegacyLci);
  ai.ensureUkOffmap(stLegacyLci);
  stLegacyLci.buildQueue.push({ id: 'legacy_lci', baseId: 'singapore', owner: 'UK',
    classKey: 'uk_lci_l', shipName: 'LCI旧', daysLeft: 40, totalDays: 80 });
  ai.ensureUkOffmap(stLegacyLci);
  ai.ensureUkOffmap(stLegacyLci);
  check('英国輸送船: 移行済みセーブのLCI（L）現地ジョブも本土枠へ移り二重化しない',
    !stLegacyLci.buildQueue.some((q) => q.id === 'legacy_lci')
    && stLegacyLci.ukOffmap.queue.filter((q) => q.classKey === 'uk_lci_l').length === 1);
  // 本土枠キュー内のEmpire船も輸送目標に数え、徴用で二重確保しない
  const stAiQueue = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stAiQueue);
  stAiQueue.eraYear = 1940;
  ai.ensureUkOffmap(stAiQueue);
  stAiQueue.fleets.find((f) => f.owner === 'UK').ships.push(
    { name: 'エンプレス・オブ・アジア', classKey: 'uk_hmt_liner_tp', mods: [], airUnits: {} },
    { name: '英国徴用輸送船1号', classKey: 'uk_requisitioned_tp', mods: [], airUnits: {} });
  stAiQueue.ukOffmap.queue.push(
    { id: 'emp_q1', kind: 'ship', classKey: 'uk_empire_tp', shipName: 'Empire型1号', phase: 'building', daysLeft: 50, totalDays: 90, lotSize: 1 },
    { id: 'emp_q2', kind: 'ship', classKey: 'uk_empire_tp', shipName: 'Empire型2号', phase: 'building', daysLeft: 60, totalDays: 90, lotSize: 1 });
  check('英国輸送船: AI徴用は本土枠キューのEmpire船も数えて止まる',
    ai.runAiRequisition(stAiQueue, 'UK', true) === 0);
  // 徴用船で輸送目標が埋まっていてもAI英国はEmpire船を発注する
  const stAiEmp = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stAiEmp);
  stAiEmp.eraYear = 1940; stAiEmp.eraMonth = 6;
  ai.ensureUkOffmap(stAiEmp);
  Object.keys(stAiEmp.ukOffmap.stock).forEach((k) => { stAiEmp.ukOffmap.stock[k] = 99999; });
  stAiEmp.fleets.find((f) => f.owner === 'UK').ships.push(
    { name: 'エンプレス・オブ・アジア', classKey: 'uk_hmt_liner_tp', mods: [], airUnits: {} },
    ...[1, 2, 3, 4, 5].map((i) => ({ name: `英国徴用輸送船${i}号`, classKey: 'uk_requisitioned_tp', mods: [], airUnits: {} })),
    // 総艦数上限（32隻）に達していてもEmpire船枠は確保される
    ...[1, 2, 3, 4, 5, 6, 7].map((i) => ({ name: `英国駆逐艦${i}号`, classKey: 'uk_vw_dd', mods: [], airUnits: {} })));
  for (let i = 0; i < 3 && !stAiEmp.ukOffmap.queue.some((q) => q.classKey === 'uk_empire_tp'); i++) {
    stAiEmp.currentTurn = i + 1;
    ai.processStrategicAITurn(stAiEmp, []);
  }
  check('英国輸送船: AI英国は徴用船充足時もEmpire船を本土枠へ発注する',
    stAiEmp.ukOffmap.queue.some((q) => q.classKey === 'uk_empire_tp'),
    JSON.stringify(stAiEmp.ukOffmap.queue.map((q) => q.classKey)));
  // 使用済み艦名台帳は実在プール外のキー・名前を保持しない
  const stUsedJunk = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  stUsedJunk.usedShipNames = { uk_hmt_liner_tp: ['エンプレス・オブ・アジア', '存在しない船'],
    junk_key: Array.from({ length: 500 }, (_, i) => `junk${i}`) };
  const loadedJunk = api.importStrategicSaveData(api.exportStrategicSaveData(stUsedJunk));
  check('英国輸送船: 使用済み艦名台帳は実在プールだけに正規化される',
    JSON.stringify(loadedJunk.usedShipNames) === JSON.stringify({ uk_hmt_liner_tp: ['エンプレス・オブ・アジア'] }),
    JSON.stringify(loadedJunk.usedShipNames).slice(0, 200));
  // 生涯上限の旧セーブ種付けは沈没分も数える（グレン級5隻目を復活させない）
  const stGlenSeed = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stGlenSeed);
  stGlenSeed.eraYear = 1944;
  const ukFleetSeed = stGlenSeed.fleets.find((f) => f.owner === 'UK');
  ukFleetSeed.ships.push(
    ...[1, 2, 3].map((i) => ({ name: `グレン級${i}号`, classKey: 'uk_glen_lsi', mods: [], airUnits: {} })));
  stGlenSeed.sunkShipRecords = [{ owner: 'UK', fleetId: 'old_fleet',
    ship: { name: 'グレン級4号', classKey: 'uk_glen_lsi' } }];
  if (stGlenSeed.limitedUnitLedger?.UK) delete stGlenSeed.limitedUnitLedger.UK['ship:uk_glen_lsi'];
  const glenOrder = ai.startUkOffmapJob(stGlenSeed, 'ship', { classKey: 'uk_glen_lsi' });
  check('英国輸送船: グレン級生涯上限は沈没記録込みで種付けされ5隻目を拒否する',
    !glenOrder.ok && glenOrder.reason.includes('総数上限'),
    JSON.stringify(glenOrder));
  // 徴用客船の除籍は商船への返還として船腹へ戻る
  const stScrap = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stScrap);
  const ukPortScrap = stScrap.bases.find((b) => b.owner === 'UK' && (b.portLv || 0) >= 2 && !b.riverPort);
  const ukFleetScrap = stScrap.fleets.find((f) => f.owner === 'UK');
  ukFleetScrap.dockedBaseId = ukPortScrap.id;
  ukFleetScrap.ships.push({ name: 'エンプレス・オブ・アジア', classKey: 'uk_hmt_liner_tp', mods: [], airUnits: {} });
  const cargoBeforeScrap = stScrap.historical.shipping.UK.cargo;
  const scrapRes = api.scrapShip(stScrap, ukFleetScrap.id, 'エンプレス・オブ・アジア', 'UK');
  check('英国輸送船: 徴用客船の除籍で船腹15,000トンが商船へ返還される',
    scrapRes.ok && scrapRes.tonnageBack === 15000
    && stScrap.historical.shipping.UK.cargo === cargoBeforeScrap + 15000,
    JSON.stringify(scrapRes).slice(0, 200));
  // 表示監査: 本土枠艦は造船画面の一覧から外し、図鑑・識別点・艦種名を実態へ合わせる
  const encUk = globalThis.SolomonWeaponEncyclopedia;
  const encDetail = (k) => encUk.detailHtml(encUk.collectEntries().find((e) => e.kind === 'ship' && e.key === k));
  const modalSrcUk = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
  const tacticalSrcUk = fs.readFileSync(path.join(root, 'ui/tactical-modals.js'), 'utf8');
  check('英国輸送船: 本土枠艦は現地建造一覧に出ず図鑑に入手方法・上限・実工期が出る',
    modalSrcUk.includes("side !== 'UK' || window.SolomonStrategicAI?.isUkLocalShipClass?.(c.classKey)")
    && encDetail('uk_empire_tp').includes('英国本土で新造し東洋へ回航')
    && encDetail('uk_empire_tp').includes('90日＋東洋への回航')
    && encDetail('uk_glen_lsi').includes('生涯上限') && encDetail('uk_glen_lsi').includes('4隻')
    && encDetail('uk_glen_lsi').includes('英国／揚陸艦')
    && encDetail('uk_dale_tanker').includes('同時保有上限')
    && encDetail('uk_lst2').includes('米国で建造され英国へ供与')
    && tacticalSrcUk.includes("uk_glen_lsi: '識別点: 高速貨物船型船体")
    && tacticalSrcUk.includes("uk_lst2: '識別点: 低い船体・艦首の大きな扉")
    && tacticalSrcUk.includes("uk_lci_l: '識別点: 小型で低い船体"));

  // --- バグチェック・歴史考証回帰（2026-12-20 夜） ---
  // 徴用船の除籍は船腹返還のみで屑鉄等を併給しない（資源ファーム封鎖）
  check('監査: 徴用客船除籍は船腹返還のみでスクラップ併給なし',
    scrapRes.tonnageBack === 15000 && !scrapRes.refunded.scrapIron
    && !scrapRes.refunded.iron && !scrapRes.refunded.ammo,
    JSON.stringify(scrapRes).slice(0, 200));
  // 移行: 沈没した徴用系艦も差し引き、旧ジョブへ支払い記録を補記する
  const stMig = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stMig);
  const jpShipsMig = stMig.fleets.filter((f) => f.owner === 'JP')
    .flatMap((f) => f.ships || []).filter((sh) => sh.classKey === 'tp_transport');
  jpShipsMig.slice(0, 2).forEach((sh) => { sh.sunk = true; });
  stMig.historical.shipping.JP.cargo = 3900000;
  delete stMig.historical.requisitionAccountingV1;
  const oldJob = { id: 'old_tp_job', owner: 'JP', classKey: 'tp_transport', shipName: '旧特設輸送船',
    baseId: stMig.bases.find((b) => b.owner === 'JP' && b.isDockyard)?.id, daysLeft: 30, totalDays: 60 };
  stMig.buildQueue.push(oldJob);
  hist.ensureHistoricalSystems(stMig);
  check('監査: 移行は沈没分も差し引き旧ジョブへ支払い記録を補記する',
    jpShipsMig.length === 5 && stMig.historical.shipping.JP.cargo === 3900000 - 36000
    && oldJob.paidShippingTonnage === 6000,
    JSON.stringify({ n: jpShipsMig.length, cargo: stMig.historical.shipping.JP.cargo, paid: oldJob.paidShippingTonnage }));
  // 生涯上限台帳が実保有より小さい異常セーブでも除籍で枠が復活しない
  const stLed = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stLed);
  const ukFleetLed = stLed.fleets.find((f) => f.owner === 'UK');
  for (let i = 1; i <= 4; i++) ukFleetLed.ships.push({ name: `グレン級${i}号`, classKey: 'uk_glen_lsi', mods: [], airUnits: {} });
  stLed.limitedUnitLedger = { UK: { 'ship:uk_glen_lsi': 0 } };
  const roomBefore = world.limitedCapRoom(stLed, 'UK', 'ship', 'uk_glen_lsi');
  ukFleetLed.ships = ukFleetLed.ships.filter((sh) => sh.classKey !== 'uk_glen_lsi');
  check('監査: 台帳が小さい異常セーブでも生涯枠は復活しない',
    roomBefore === 0 && world.limitedCapRoom(stLed, 'UK', 'ship', 'uk_glen_lsi') === 0);
  // AI積出港: 空の主要港・需要のある小拠点からは航路を作らない
  const stOrigin = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stOrigin);
  const sfO = stOrigin.bases.find((b) => b.id === 'san_francisco');
  const adakO = stOrigin.bases.find((b) => b.id === 'adak');
  ['ammo', 'food', 'cement', 'iron'].forEach((k) => { sfO[k] = 0; });
  adakO.groundUnits = [{ id: 'g_adak_o', name: '守備隊', owner: 'US', manpower: 2000, equipment: {} }];
  adakO.ammo = 0; adakO.food = 0;
  for (let i = 1; i <= 6; i++) {
    stOrigin.fleets.push({ id: `us_origin_tp_${i}`, name: `米輸送船${i}隊`, short: `米輸送船${i}`, owner: 'US',
      type: 'TP', formation: 'double_column', lat: sfO.lat, lon: sfO.lon, dockedBaseId: sfO.id,
      speedMode: 'cruise', radioSilence: true, fuel: 1000, maxFuel: 1200, baseFuelPerHour: 8,
      maxShips: 20, waypoints: [], cargoLoad: {}, troopLoad: [],
      ships: [{ name: `米輸送船${i}号`, classKey: 'liberty_tp', mods: [], airUnits: {} }] });
  }
  ai.runAiTransportAssignment(stOrigin, 'US', true);
  check('監査: AIは空の主要港を積出港に航路を作らない',
    !(stOrigin.autoConvoys || []).some((ac) => ac.owner === 'US' && ac.fromBaseId === 'san_francisco'),
    JSON.stringify((stOrigin.autoConvoys || []).map((ac) => `${ac.fromBaseId}->${ac.toBaseId}`)));
  // 歴史文面: グレン級改装3隻・ブリテン排除理由・艦名プール徴用順
  check('監査: グレン級文面と艦名プール順が史実に合う',
    shipApiUk.SHIP_CLASSES.uk_glen_lsi.note.includes('LSI改装は3隻')
    && !shipApiUk.SHIP_CLASSES.uk_glen_lsi.note.includes('ビルマ・マレー上陸作戦に参加')
    && liner.requisition.namePool[0] === 'エンプレス・オブ・オーストラリア'
    && liner.requisition.namePool[4] === 'エンプレス・オブ・アジア');

} catch (e) { check('英国輸送船回帰', false, e.stack); }


// 海路グラフと補給・封鎖の接続 第1段階（2026-12-22）
try {
  const hist = globalThis.SolomonHistorical;
  const mkWar = () => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.eraYear = 1943; st.eraMonth = 8;
    const pairs = st.historical.diplomacyPairs;
    for (const o of ['US', 'UK', 'AU', 'NL']) {
      const k = ['JP', o].sort().join('-');
      if (pairs[k]) { pairs[k].war = true; pairs[k].alignment = 'hostile'; }
    }
    return st;
  };
  const byId = (st, id) => st.bases.find((b) => b.id === id);
  // 平時（交戦相手なし）は全拠点満額で現行と同一
  const stPeace = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stPeace);
  const peace = hist.seaSupplyArrival(stPeace, 'UK');
  check('封鎖: 交戦相手なしは全拠点到達率1.00',
    Object.values(peace.byBase).every((v) => v.rate === 1));
  // A: ムンダ・ベララベラ保持時は補給成立、B: 両隣接が敵で孤立（下限）
  const st = mkWar();
  for (const id of ['kolombangara', 'new_georgia', 'vella_lavella', 'buin', 'bougainville', 'rabaul']) byId(st, id).owner = 'JP';
  byId(st, 'kolombangara').airbaseLv = 1; byId(st, 'new_georgia').airbaseLv = 1; byId(st, 'vella_lavella').airbaseLv = 1;
  byId(st, 'guadalcanal').owner = 'US'; byId(st, 'guadalcanal').airbaseLv = 3;
  byId(st, 'guadalcanal').airUnits = { f4f_4: 60 };
  byId(st, 'kolombangara').groundUnits = [{ id: 'g_kolo_jp', owner: 'JP', manpower: 5000, equipment: {} }];
  byId(st, 'kolombangara').ammo = 0; byId(st, 'kolombangara').food = 0;
  const rateA = hist.supplyArrivalRate(st, 'JP', 'kolombangara');
  byId(st, 'new_georgia').owner = 'US'; byId(st, 'new_georgia').airbaseLv = 2;
  byId(st, 'new_georgia').airUnits = { f4f_4: 40 };
  byId(st, 'vella_lavella').owner = 'US'; byId(st, 'vella_lavella').airbaseLv = 2;
  byId(st, 'vella_lavella').airUnits = { f4f_4: 40 };
  st.currentTurn = 99;
  const infoB = hist.seaSupplyArrival(st, 'JP').byBase.kolombangara;
  check('封鎖: コロンバンガラは保持時成立・両隣接陥落で孤立（0.35未満・下限0.05以上）',
    rateA > 0.6 && infoB.rate < 0.35 && infoB.rate >= 0.05 && Boolean(infoB.bottleneck),
    JSON.stringify({ rateA, infoB }));
  // 前線補給は到達率で細り、未達分は再配分されない
  const plan = hist.frontlineSupplyPlan(st, 'JP', 1000);
  const koloPlan = plan.find((x) => x.baseId === 'kolombangara');
  check('封鎖: 前線補給が到達率で細り未達分が記録される',
    Boolean(koloPlan) && koloPlan.arrivalRate < 0.35
    && (koloPlan.blockedAmmo + koloPlan.blockedFood) > (koloPlan.ammo + koloPlan.food)
    && plan.reduce((a, x) => a + x.ammo, 0) <= 1000,
    JSON.stringify(koloPlan));
  // 護衛艦隊（護衛任務・洋上）を海路沿いに置くと到達率が回復する
  const kolo = byId(st, 'kolombangara'), buin = byId(st, 'buin');
  st.fleets.push({ id: 'jp_escort_test', name: '護衛隊', short: '護衛隊', owner: 'JP', type: 'DD',
    formation: 'double_column', lat: (kolo.lat + buin.lat) / 2, lon: (kolo.lon + buin.lon) / 2,
    dockedBaseId: null, mission: 'escort', speedMode: 'cruise', fuel: 1000, maxFuel: 1200,
    waypoints: [], cargoLoad: {}, troopLoad: [],
    ships: Array.from({ length: 8 }, (_, i) => ({ name: `駆逐艦${i}`, classKey: 'kagero_dd', mods: [], airUnits: {} })) });
  st.currentTurn = 100;
  const rateEscort = hist.supplyArrivalRate(st, 'JP', 'kolombangara');
  check('封鎖: 護衛艦隊で到達率が回復する', rateEscort > infoB.rate,
    JSON.stringify({ before: infoB.rate, after: rateEscort }));
  // 補充供給係数にも到達率が効く
  const unit = { owner: 'JP', operationOrder: 'defense' };
  const repl = hist.replenishmentSupplyFactor
    ? hist.replenishmentSupplyFactor(st, kolo, unit) : null;
  check('封鎖: 補充供給係数に到達率が反映される',
    !repl || (repl.arrivalRate != null && repl.arrivalRate < 0.5),
    JSON.stringify(repl));
  // 壊れた入力で壊れない
  check('封鎖: 壊れた入力でも例外にならない',
    hist.seaSupplyArrival(null, 'JP').edges.length === 0
    && hist.supplyArrivalRate({ bases: [] }, 'JP', 'x') === 1
    && hist.frontlineSupplyPlan({ bases: [{ id: 'a', owner: 'UK', portLv: 1, tier: 3, isPort: true, groundUnits: [{ owner: 'UK', manpower: 1000 }], airUnits: {}, ammo: 0, food: 0, maxStock: { ammo: 1000, food: 1000 } }], facilityQueue: [] }, 'UK', 100).length >= 0);
  // 監査2026-12-22: ターン内の開戦・所有変更がキャッシュに即反映される
  const stCache = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stCache);
  const peaceRate = hist.supplyArrivalRate(stCache, 'JP', 'kolombangara');
  const pairsC = stCache.historical.diplomacyPairs;
  for (const o of ['US', 'UK', 'AU', 'NL']) {
    const k = ['JP', o].sort().join('-');
    if (pairsC[k]) { pairsC[k].war = true; pairsC[k].alignment = 'hostile'; }
  }
  byId(stCache, 'kolombangara').owner = 'JP';
  byId(stCache, 'new_georgia').owner = 'US'; byId(stCache, 'new_georgia').airbaseLv = 3;
  byId(stCache, 'new_georgia').airUnits = { f4f_4: 80 };
  byId(stCache, 'vella_lavella').owner = 'US'; byId(stCache, 'vella_lavella').airbaseLv = 3;
  byId(stCache, 'vella_lavella').airUnits = { f4f_4: 80 };
  const warRateSameTurn = hist.supplyArrivalRate(stCache, 'JP', 'kolombangara');
  check('封鎖監査: ターン内の開戦・陥落が到達率へ即反映される（平時キャッシュを返さない）',
    peaceRate === 1 && warRateSameTurn < 0.35,
    JSON.stringify({ peaceRate, warRateSameTurn }));
  // 監査2026-12-22: 中立中継の主因表示と陸路の二重計上なし
  const stLand = mkWar();
  const landInfo = hist.seaSupplyArrival(stLand, 'JP');
  const neutralCauses = Object.values(landInfo.byBase)
    .map((v) => v.bottleneck?.cause || '').filter((c) => c.includes('中継'));
  check('封鎖監査: 中立中継を敵支配下と表示しない',
    neutralCauses.every((c) => !c.includes('（敵支配下）') || c.length > 0)
    && !neutralCauses.some((c) => c.includes('中立') && c.includes('敵支配下')),
    JSON.stringify(neutralCauses.slice(0, 5)));
  const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
  const mapSrc = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
  check('封鎖監査: 敵・中立拠点の詳細と地図に正確な到達率・孤立バッジを出さない',
    appSrc.includes('isFriendlyOwner(b.owner, playerSide)\n        ? window.SolomonHistorical?.seaSupplyArrival')
    && mapSrc.includes('isolatedBaseIds && isFriendlyBase && isolatedBaseIds.has(b.id)')
    && mapSrc.includes('cFriendly(cb) && isolatedBaseIds.has(cb.id)'));
} catch (e) { check('封鎖・補給到達率回帰', false, e.stack); }


// 海路データ是正一括（2026-12-22）回帰: 辺種別・河川辺・nm焼き込み・ゲート/コリドー・軌間
try {
  const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byId = new Map(st.bases.map((b) => [b.id, b]));
  const edges = new Map();
  st.bases.forEach((b) => (b.routes || []).forEach((r) => {
    const key = [b.id, r.to].sort().join('|');
    if (!edges.has(key)) edges.set(key, r);
  }));
  const kindCount = { sea: 0, river: 0, ferry: 0 };
  edges.forEach((r) => { kindCount[r.kind || 'sea']++; });
  check('海路是正: 辺445（sea419・river16・ferry10）で保存nmが焼き込み表と完全一致',
    edges.size === 445 && kindCount.sea === 419 && kindCount.river === 16 && kindCount.ferry === 10
    && Object.keys(globalThis.SolomonSeaRouteNm).length === 445
    && [...edges.entries()].every(([k, r]) => globalThis.SolomonSeaRouteNm[k] === r.nm && r.nm > 0),
    JSON.stringify(kindCount));
  check('海路是正: 海路辺ゼロの港がなく、旧9河川港は河川辺で接続する',
    st.bases.every((b) => (b.portLv || 0) <= 0 || (b.routes || []).length > 0)
    && ['jiujiang', 'xiangyang', 'jiamusi', 'blagoveshchensk', 'heihe', 'mandalay', 'phnom_penh', 'yenangyaung', 'kalewa']
      .every((id) => byId.get(id).routes.some((r) => r.kind === 'river')));
  check('海路是正: 回航辺（大阪—舞鶴）と直行置換辺（武漢—重慶・メダン—ペカンバル）が削除され陸路/河川連鎖で接続',
    !byId.get('osaka').routes.some((r) => r.to === 'maizuru')
    && byId.get('osaka').landRoutes.some((r) => r.to === 'maizuru')
    && !byId.get('wuhan').routes.some((r) => r.to === 'chongqing')
    && byId.get('wuhan').routes.some((r) => r.to === 'yichang' && r.kind === 'river')
    && !byId.get('medan').routes.some((r) => r.to === 'pekanbaru'));
  check('海路是正: ペカンバル・ハバロフスクは河川港で canLand=false（河川揚陸は別判定）',
    ['pekanbaru', 'khabarovsk'].every((id) => byId.get(id).riverPort === true
      && byId.get(id).canLand === false && byId.get(id).portLv >= 1)
    && byId.get('pekanbaru').routes.some((r) => r.to === 'singapore' && r.kind === 'river')
    && byId.get('khabarovsk').routes.filter((r) => r.kind === 'river').length === 3);
  check('海路是正: 瀬戸内コリドーと朝鮮南岸で実経路長が是正される',
    edges.get('kobe|kure').nm >= 140 && edges.get('kobe|kure').nm <= 155
    && edges.get('busan|mokpo').nm >= 170 && edges.get('busan|mokpo').nm <= 195
    && edges.get('kure|sasebo').nm >= 200 && edges.get('kure|sasebo').nm <= 245
    && edges.get('bangkok|rangoon').nm > 1500,
    JSON.stringify({ kobeKure: edges.get('kobe|kure').nm, mokpoBusan: edges.get('busan|mokpo').nm, kureSasebo: edges.get('kure|sasebo').nm }));
  const wpOf = (x, y) => globalThis.SolomonSeaRoute.buildSeaWaypoints(
    [byId.get(x).lat, byId.get(x).lon], [byId.get(y).lat, byId.get(y).lon]);
  const hasPt = (pts, la, lo) => pts.some((q) => Math.abs(q[0] - la) < 0.01 && Math.abs(q[1] - lo) < 0.01);
  check('海路是正: 杭州・オークランドのアプローチが経由点列になる',
    hasPt(wpOf('hangzhou', 'shanghai'), 30.30, 121.40) && hasPt(wpOf('hangzhou', 'shanghai'), 29.95, 121.95)
    && hasPt(wpOf('auckland', 'wellington'), -36.68, 175.08) && hasPt(wpOf('auckland', 'wellington'), -35.85, 175.05));
  check('海路是正: 軌間監査（ジャワ・ルソンは狭軌、マレー・ビルマはメートル軌、インドは広軌）',
    byId.get('jakarta').landRoutes.find((r) => r.to === 'semarang')?.gauge === 'narrow'
    && byId.get('clark').landRoutes.find((r) => r.to === 'manila')?.gauge === 'narrow'
    && byId.get('kuala_lumpur').landRoutes.find((r) => r.to === 'singapore')?.gauge === 'metre'
    && byId.get('calcutta').landRoutes.find((r) => r.to === 'madras')?.gauge === 'broad');
  // 旧セーブ移行: kind/nm を落とした routes と港Lv0ハバロフスクが現行定義へ寄る
  const saved = JSON.parse(api.exportStrategicSaveData(st));
  // exportはroutesを保存しないため、旧形式セーブを模してroutesを注入してから壊す
  saved.bases.forEach((b) => {
    b.routes = JSON.parse(JSON.stringify(byId.get(b.id).routes || []));
    b.routes.forEach((r) => { delete r.kind; delete r.seaSegment; r.nm = 1; r.waypoints = []; });
  });
  const dupBase = saved.bases.find((b) => b.id === 'pekanbaru');
  dupBase.routes.push({ to: 'singapore', kind: 'sea', nm: 999, waypoints: [] }); // 重複辺（古いkind）
  saved.bases.find((b) => b.id === 'osaka').routes.push({ to: 'maizuru', kind: 'sea', nm: 51, waypoints: [] }); // 削除辺の残存
  saved.bases.find((b) => b.id === 'khabarovsk').portLv = 0;
  saved.fleets = saved.fleets || [];
  // 遡航区分超過（戦艦）の停泊だけ外港へ移る。区分内艦隊が残ることは河川港監査で確認済み
  saved.fleets.push({ id: 'audit_river_fleet', name: '監査艦隊', short: '監査', owner: 'JP', type: 'BB', dockedBaseId: 'pekanbaru', lat: 0, lon: 0, ships: [{ name: '大和', classKey: 'yamato_bb' }] });
  saved.autoConvoys = saved.autoConvoys || [];
  saved.autoConvoys.push({ id: 'audit_river_convoy', name: '監査航路', owner: 'JP', fromBaseId: 'pekanbaru', toBaseId: 'khabarovsk', active: true, suspended: false, fleetId: 'audit_river_fleet', shipNames: [], outboundResources: ['ammo'], returnResources: [] });
  const restored = api.importStrategicSaveData(JSON.stringify(saved));
  const rById = new Map(restored.bases.map((b) => [b.id, b]));
  check('海路是正: 旧セーブのroutes種別・nm・河川viaとハバロフスク港Lvが移行で是正される',
    rById.get('khabarovsk').portLv === 1 && rById.get('khabarovsk').riverPort === true
    && rById.get('jiujiang').routes.every((r) => r.kind === 'river' && r.nm > 50)
    && rById.get('kobe').routes.find((r) => r.to === 'kure')?.nm === edges.get('kobe|kure').nm
    && !rById.get('osaka').routes.some((r) => r.to === 'maizuru')
    && rById.get('pekanbaru').routes.filter((r) => r.to === 'singapore').length === 1
    && rById.get('pekanbaru').routes.find((r) => r.to === 'singapore')?.seaSegment === true
    && restored.fleets.find((f) => f.id === 'audit_river_fleet')?.dockedBaseId === 'singapore'
    && restored.autoConvoys.find((ac) => ac.id === 'audit_river_convoy')?.fromBaseId === 'singapore'
    && restored.autoConvoys.find((ac) => ac.id === 'audit_river_convoy')?.toBaseId === 'vladivostok',
    JSON.stringify({ khab: rById.get('khabarovsk').portLv, pek: rById.get('pekanbaru').routes,
      fleet: restored.fleets.find((f) => f.id === 'audit_river_fleet')?.dockedBaseId,
      convoy: restored.autoConvoys.find((ac) => ac.id === 'audit_river_convoy') }));
  // 封鎖グラフへ河川辺・連絡船辺が種別付きで参加する
  const hist = globalThis.SolomonHistorical;
  hist.ensureHistoricalSystems(st);
  st.eraYear = 1943; st.eraMonth = 8;
  const pairs = st.historical.diplomacyPairs;
  for (const o of ['US', 'UK', 'AU', 'NL']) {
    const k = ['JP', o].sort().join('-');
    if (pairs[k]) { pairs[k].war = true; pairs[k].alignment = 'hostile'; }
  }
  const arrival = hist.seaSupplyArrival(st, 'JP');
  check('海路是正: 封鎖グラフに河川辺16・短距離航路辺10が種別付きで参加する',
    arrival.edges.filter((e) => e.kind === 'river').length === 16
    && arrival.edges.filter((e) => e.kind === 'ferry').length === 10
    && arrival.edges.every((e) => e.pass >= 0.05 && e.pass <= 1));
  // 監査追加: コリドー・アプローチ経由点列が陸上を横断しない
  const sr = globalThis.SolomonSeaRoute;
  const corridorBad = (sr._auditCorridors || []).filter((c) => {
    const pts = c.via;
    // 経由点自体は海面上。区間は小島かすめ（最大連続陸上0.08度未満）まで許容し、
    // 九州横断級（旧呉—佐世保は連続23nm）の陸上横断を検出する
    return pts.some((p) => sr.isLand(p[0], p[1]))
      || pts.some((p, i) => i > 0 && sr.segmentLand(pts[i - 1], p).maxRun >= 0.08);
  });
  check('海路監査: コリドー経由点列は全区間海面上（呉—佐世保の九州横断を是正）',
    corridorBad.length === 0, JSON.stringify(corridorBad.map((c) => c.from + '>' + c.to)));
  // 海岸線第1段階（2026-12-22）: NZ北島の手書き粗リング除去でハウラキ湾が海判定に戻る。
  // 南島・タスマニアは実データが無いため粗リングを残す（消すと陸地ごと消える）。
  // オークランド拠点座標は港湾座標のまま海判定とし、ラベルは既存の陸側寄せで吸収する。
  const akl = byId.get('auckland');
  // 経路全体の両端0.4度だけを除外して陸上連続区間を測る（監査是正: 旧測定は
  // 区間ごとに両端0.4度を除外していたため、経由点近傍の地峡横切りを隠していた）
  const pathLandMaxNm = (pts) => {
    const lens = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0],
      ((q[1] - pts[i][1] + 540) % 360) - 180));
    const total = lens.reduce((a, v) => a + v, 0);
    let acc = 0, run = 0, mx = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], len = lens[i - 1];
      const dLon = ((b[1] - a[1] + 540) % 360) - 180;
      const steps = Math.max(2, Math.ceil(len / 0.01)), sl = len / steps;
      for (let k = 1; k < steps; k++) {
        const t = k / steps, fromStart = acc + len * t;
        if (fromStart <= 0.4 || total - fromStart <= 0.4) { run = 0; continue; }
        if (sr.isLand(a[0] + (b[0] - a[0]) * t, a[1] + dLon * t)) { run += sl; mx = Math.max(mx, run); }
        else run = 0;
      }
      acc += len;
    }
    return mx * 60;
  };
  const aklEdgeMaxNm = Math.max(...['sydney', 'suva', 'tongatapu', 'noumea', 'wellington', 'christchurch']
    .flatMap((id) => {
      const dst = byId.get(id);
      return [pathLandMaxNm([[akl.lat, akl.lon], ...wpOf('auckland', id)]),
        pathLandMaxNm([[dst.lat, dst.lon], ...wpOf(id, 'auckland')])];
    }));
  // 第2段階（2026-12-22）: Natural Earth 50m再生成（戦域tol0.01・小島全保持）。
  // 同日夜に切り出しを全球化（1424リング・穴1件）したため件数は全球分。
  // NZ南島・タスマニアの手書き粗リングは実データへ置換され、オークランド拠点座標は
  // 実地形では陸判定になる（港湾座標として正しく、座標は動かさない）。
  check('海岸線第2段階: ハウラキ湾・ウェリントン港が海判定で北島/南島/タスマニア内陸は陸判定',
    globalThis.SolomonCoastline.length === 1424
    && globalThis.SolomonCoastline.reduce((acc, r) => acc + r.length / 2, 0) === 34045
    && [[-36.84, 174.78], [-36.65, 174.95], [-36.78, 174.92], [-41.35, 174.85]]
      .every(([la, lo]) => !sr.isLand(la, lo))
    && [[-37.8, 175.3], [-43.6, 171.2], [-42.0, 146.6]].every(([la, lo]) => sr.isLand(la, lo))
    // バンクス半島・タスマニア東岸の実地形（粗リングでは海判定だった沖合の陸側）
    && sr.isLand(-43.75, 173.05) && !sr.isLand(-43.74, 173.3)
    // 地理スポット（海岸線監査）: スチュワート島・トンガは陸、クック海峡・宗谷海峡は海
    && sr.isLand(-46.98, 167.85) && sr.isLand(-21.14, -175.2)
    && !sr.isLand(-41.3, 174.4) && !sr.isLand(45.7, 142.0)
    && akl.lat === -36.85 && akl.lon === 174.76 && sr.isLand(akl.lat, akl.lon)
    && akl.landRoutes.some((r) => r.to === 'wellington'),
    `rings=${globalThis.SolomonCoastline.length}`);
  check('海岸線第2段階: 全アプローチ経由点列が海面上でオークランド発着6辺の陸上横断が小さい',
    (sr._auditApproaches || []).every((a) => a.via.every((p) => !sr.isLand(p[0], p[1]))
      && a.via.every((p, i) => i === 0 || sr.segmentLand(a.via[i - 1], p, 0, 0, 0.01).maxRun < 0.08))
    // 監査是正後は両方向とも端点除外のみで陸上連続1nm未満（旧: 地峡横切り4.4nm・北岬3.6nm）
    && aklEdgeMaxNm <= 1
    // アプローチはランギトト水道（島北西側・水先位置）を通り、タマキ海峡側へ出ない
    && hasPt(wpOf('auckland', 'suva'), -36.74, 174.85)
    && !hasPt(wpOf('auckland', 'suva'), -36.82, 174.92)
    // 拠点→第1経由点区間も陸上0（旧回帰は via 点間しか見ていなかった）
    && sr.segmentLand([akl.lat, akl.lon], wpOf('auckland', 'suva')[0], 0, 0, 0.01).maxRun === 0
    // 第2段階でオークランドは陸判定になったため、ラベル陸側寄せは不要（null）になる
    && globalThis.SolomonStrategicMap?._auditLandwardLabelAngle?.(akl) === null,
    `aklEdgeMaxNm=${aklEdgeMaxNm.toFixed(2)}`);
  // 海岸線監査: ゲート465点は全て海面上（陸上ゲートは実行時に黙って除外されるため
  // データ側で固定する）。再生成ツールは未知の引数で生成物を上書きしない
  check('海岸線監査: ゲート全点が海面上で再生成ツールが未知の引数を拒否する',
    (sr._auditGates || []).length === 465
    && sr._auditGates.every(([la, lo]) => !sr.isLand(la, lo))
    && fs.readFileSync(path.join(root, 'tools/build-coastline.js'), 'utf8').includes('未知の引数'));
  // 切り出し境界の是正（2026-12-22夜）: 全球化で旧境界（緯度61°/-49°・経度63°/249°）の
  // 直線が画面内に入らない。継ぎ目（-30°/330°）を跨ぐグリーンランド両側・南極・
  // 北極圏が陸判定で、カスピ海（穴）は海判定。ラベル陸側方位は0°跨ぎでも東を向く。
  check('海岸線全球化: 旧切り出し境界の直線が無く継ぎ目跨ぎ・極地・カスピ海の判定が正しい',
    (globalThis.SolomonCoastlineHoles || []).length === 1
    && !sr.isLand(42, 51) // カスピ海（穴）
    && sr.isLand(72, -40) && sr.isLand(76, -20) // グリーンランド西・東（継ぎ目跨ぎ）
    && sr.isLand(-88, 200) && sr.isLand(-80, 0) // 南極
    && sr.isLand(80, 20) && sr.isLand(65, -18) // スヴァールバル・氷島
    && sr.isLand(48, 2) && sr.isLand(-33, -70) // 仏・智（旧範囲外）
    && globalThis.SolomonCoastline.every((r) => {
      for (let i = 0; i + 3 < r.length; i += 2) {
        // 旧境界上の長い直線区間（5°超）が残っていない
        if (Math.abs(r[i] - 61) < 0.011 && Math.abs(r[i + 2] - 61) < 0.011 && Math.abs(r[i + 3] - r[i + 1]) > 5) return false;
        if (Math.abs(r[i] + 49) < 0.011 && Math.abs(r[i + 2] + 49) < 0.011 && Math.abs(r[i + 3] - r[i + 1]) > 5) return false;
        if (Math.abs(r[i + 1] - 63) < 0.011 && Math.abs(r[i + 3] - 63) < 0.011 && Math.abs(r[i + 2] - r[i]) > 5) return false;
        if (Math.abs(r[i + 1] - 249) < 0.011 && Math.abs(r[i + 3] - 249) < 0.011 && Math.abs(r[i + 2] - r[i]) > 5) return false;
      }
      return true;
    })
    && ['colombo', 'takao_tw', 'incheon'].every((id) => {
      const a = globalThis.SolomonStrategicMap?._auditLandwardLabelAngle?.(byId.get(id));
      return typeof a === 'number' && Math.abs(a) < 0.7; // 東向き（画面角度0付近）
    }));
  check('海路監査: 軌間（同蒲線762mm軽便軌・スマトラ狭軌・咸鏡線は1935年開通済み）',
    byId.get('taiyuan').landRoutes.find((r) => r.to === 'datong')?.gauge === 'light'
    && byId.get('taiyuan').landRoutes.find((r) => r.to === 'datong')?.openedYear === 1939
    && byId.get('medan').landRoutes.find((r) => r.to === 'pekanbaru')?.gauge === 'narrow'
    && (byId.get('konan').landRoutes.find((r) => r.to === 'seishin')?.openedYear || 0) === 0
    && !byId.get('andong').routes.some((r) => r.to === 'sinuiju')
    && byId.get('bougainville').routes.find((r) => r.to === 'buin')?.kind === 'sea');
  // アムール結氷期は河川辺通過率が落ちる
  const stWinter = world.createStrategicScenarioState('long_1935_01_01', 'JP');
  hist.ensureHistoricalSystems(stWinter);
  stWinter.eraYear = 1943;
  for (const o of ['US', 'UK', 'AU', 'NL', 'SU']) {
    const k = ['JP', o].sort().join('-');
    if (stWinter.historical.diplomacyPairs[k]) { stWinter.historical.diplomacyPairs[k].war = true; stWinter.historical.diplomacyPairs[k].alignment = 'hostile'; }
  }
  stWinter.eraMonth = 8;
  const summerPass = hist.seaSupplyArrival(stWinter, 'JP').edges
    .find((x) => [x.from, x.to].sort().join('|') === 'blagoveshchensk|khabarovsk')?.pass;
  stWinter.eraMonth = 1;
  const winterEdge = hist.seaSupplyArrival(stWinter, 'JP').edges
    .find((x) => [x.from, x.to].sort().join('|') === 'blagoveshchensk|khabarovsk');
  check('海路監査: アムール水系河川辺は結氷期に通過率が落ち主因に結氷が出る',
    winterEdge && winterEdge.pass < summerPass && /結氷/.test(winterEdge.cause || ''),
    JSON.stringify({ summerPass, winterPass: winterEdge?.pass, cause: winterEdge?.cause }));
} catch (e) { check('海路データ是正回帰', false, e.stack); }

// 河川港第2段階2a AI素通り封鎖（2026-12-23）回帰:
// 河川艦艇を含む艦隊（純河川・混成とも）は通常出撃・護衛・迎撃・哨戒・
// 侵攻に出ず帰投のみ。帰投は候補港を距離順に全件試し計画経由必須、
// 全滅時は直線フォールバックせず待機＋再試行間隔。統合で混ぜない。
console.log('[河川港2a] AI素通り封鎖回帰');
try {
  const ai = globalThis.SolomonStrategicAI;
  const mkState = () => world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkFleet = (id, owner, type, classes, at, st, extra = {}) => {
    const b = byIdOf(st).get(at);
    return { id, owner, type, short: id, name: id, lat: b.lat, lon: b.lon, dockedBaseId: null,
      waypoints: [], fuel: 1000, maxFuel: 1000, ammoPct: 100, waterPct: 100,
      ships: classes.map((c, i) => ({ name: `${c}_${i}`, classKey: c })), ...extra };
  };
  // 停泊中の混成艦隊は敵艦隊近傍・重点海域があっても出撃しない
  {
    const st = mkState();
    api.declareWar(st, 'JP', 'CN', []);
    const mixed = mkFleet('mixed', 'JP', 'CL', ['seta_gunboat', 'mutsuki_dd', 'mutsuki_dd'], 'sasebo', st, { dockedBaseId: 'sasebo' });
    const enemy = mkFleet('enemy', 'CN', 'CL', ['ninghai_cl'], 'qingdao', st);
    st.fleets = [mixed, enemy]; st.autoConvoys = [];
    ai.runAiFleetOperations(st, 'JP', { priorityZones: ['zone_east_china_sea'] }, true, 1937, 8);
    check('河川港2a: 停泊中の混成艦隊は迎撃・哨戒に出ず停泊を維持する',
      mixed.dockedBaseId === 'sasebo' && mixed.waypoints.length === 0
      && ai.fleetHasRiverineShips(mixed) && !ai.fleetHasRiverineShips(enemy));
  }
  // 洋上の混成艦隊の帰投は候補港を距離順に全件試す（最寄りの
  // プエルトプリンセサは計画不可、次点リンガエンへ計画経由で戻る）
  {
    const st = mkState();
    const mixed = mkFleet('mixed', 'US', 'DD', ['luzon_gunboat', 'clemson_dd'], 'saigon', st);
    st.fleets = [mixed]; st.autoConvoys = [];
    ai.runAiFleetOperations(st, 'US', { priorityZones: ['zone_central_pacific'] }, true, 1942, 1);
    const lingayen = byIdOf(st).get('lingayen');
    const last = mixed.waypoints[mixed.waypoints.length - 1];
    check('河川港2a: 混成艦隊の帰投は最寄り港の計画失敗で止まらず次点港へ計画経由する',
      !mixed.dockedBaseId && last && last[0] === lingayen.lat && last[1] === lingayen.lon
      && mixed.aiRiverineHomeRetryTurn === undefined,
      `last=${JSON.stringify(last)}`);
  }
  // 帰投計画が全候補港で失敗したら直線で進まず待機し、再試行間隔を空ける
  {
    const st = mkState();
    st.currentTurn = 10;
    const mixed = mkFleet('mixed', 'CN', 'CL', ['chuyou_pb', 'ninghai_cl'], 'wuhan', st);
    st.fleets = [mixed]; st.autoConvoys = [];
    ai.runAiFleetOperations(st, 'CN', { priorityZones: ['zone_east_china_sea'] }, true, 1937, 8);
    const retryTurn = mixed.aiRiverineHomeRetryTurn;
    st.currentTurn = 12;
    ai.runAiFleetOperations(st, 'CN', { priorityZones: [] }, true, 1937, 8);
    const duringCooldown = mixed.aiRiverineHomeRetryTurn;
    st.currentTurn = retryTurn + 1;
    ai.runAiFleetOperations(st, 'CN', { priorityZones: [] }, true, 1937, 8);
    check('河川港2a: 帰投計画全滅時は待機し再試行間隔後に再試行する',
      mixed.waypoints.length === 0 && !mixed.dockedBaseId
      && retryTurn === 16 && duringCooldown === 16 && mixed.aiRiverineHomeRetryTurn > retryTurn,
      `retry=${retryTurn} during=${duringCooldown} after=${mixed.aiRiverineHomeRetryTurn}`);
  }
  // AI統合で河川艦艇と海洋艦を混ぜない（海洋艦同士・純河川同士は統合可）
  {
    const st = mkState();
    const host = mkFleet('host', 'UK', 'DD', ['uk_vw_dd', 'uk_vw_dd', 'uk_vw_dd'], 'hong_kong', st, { dockedBaseId: 'hong_kong' });
    const tinyR = mkFleet('tinyR', 'UK', 'PB', ['uk_insect_gunboat'], 'hong_kong', st, { dockedBaseId: 'hong_kong' });
    const tinyO = mkFleet('tinyO', 'UK', 'DD', ['uk_vw_dd'], 'hong_kong', st, { dockedBaseId: 'hong_kong' });
    st.fleets = [host, tinyR, tinyO]; st.autoConvoys = [];
    ai.runAiFleetOperations(st, 'UK', { priorityZones: [] }, false, 1935, 1);
    const st2 = mkState();
    const host2 = mkFleet('host2', 'UK', 'PB', ['uk_insect_gunboat', 'uk_insect_gunboat'], 'hong_kong', st2, { dockedBaseId: 'hong_kong' });
    const tinyR2 = mkFleet('tinyR2', 'UK', 'PB', ['uk_falcon_gunboat'], 'hong_kong', st2, { dockedBaseId: 'hong_kong' });
    st2.fleets = [host2, tinyR2]; st2.autoConvoys = [];
    ai.runAiFleetOperations(st2, 'UK', { priorityZones: [] }, false, 1935, 1);
    check('河川港2a: AI統合で河川艦艇と海洋艦を混ぜず、同種同士は統合する',
      host.ships.length === 4 && !ai.fleetHasRiverineShips(host)
      && st.fleets.includes(tinyR) && tinyR.ships.length === 1
      && st2.fleets.length === 1 && st2.fleets[0].ships.length === 3,
      `host=${host.ships.length} fleets=${st.fleets.map((f) => f.id).join(',')} pure=${st2.fleets.map((f) => `${f.id}:${f.ships.length}`).join(',')}`);
  }
  // 侵攻候補から含有艦隊を除外する（輸送船を積める混成でも出撃しない）
  {
    const st = mkState();
    api.declareWar(st, 'JP', 'US', []);
    const mixed = mkFleet('mixed', 'US', 'TP',
      ['panay_gunboat', 'liberty_tp', 'liberty_tp', 'liberty_tp', 'clemson_dd'], 'manila', st, { dockedBaseId: 'manila' });
    st.fleets = [mixed]; st.autoConvoys = [];
    ai.runAiInvasion(st, 'US', 1942, 1, []);
    check('河川港2a: 河川艦艇を含む艦隊は侵攻候補から除外される',
      !mixed.aiInvasionTargetId && !(mixed.troopLoad || []).length && mixed.dockedBaseId === 'manila');
  }
  // 進行中侵攻の含有艦隊は中止帰投し、候補港を全件試す
  {
    const st = mkState();
    st.currentTurn = 20;
    api.declareWar(st, 'JP', 'US', []);
    byIdOf(st).get('manila').owner = 'JP';
    const mixed = mkFleet('mixed', 'US', 'DD', ['luzon_gunboat', 'clemson_dd'], 'saigon', st, {
      aiInvasionTargetId: 'manila',
      aiInvasion: { targetId: 'manila', phase: 'sail', prepTurnsLeft: 0, launchedTurn: 18, landedOnce: false },
      troopLoad: [{ id: 't1', name: 't', owner: 'US', category: 'infantry', manpower: 1000, equipment: {} }]
    });
    st.fleets = [mixed]; st.autoConvoys = [];
    ai.runAiInvasion(st, 'US', 1942, 1, []);
    const lingayen = byIdOf(st).get('lingayen');
    const last = mixed.waypoints[mixed.waypoints.length - 1];
    check('河川港2a: 進行中侵攻の混成艦隊は中止し次点港へ計画経由で帰投する',
      !mixed.aiInvasionTargetId && last && last[0] === lingayen.lat && last[1] === lingayen.lon,
      `target=${mixed.aiInvasionTargetId} last=${JSON.stringify(last)}`);
  }
  // 中止帰投の計画が全滅したら直線フォールバックせず待機する
  {
    const st = mkState();
    st.currentTurn = 20;
    api.declareWar(st, 'JP', 'CN', []);
    byIdOf(st).get('shanghai').owner = 'JP';
    const mixed = mkFleet('mixed', 'CN', 'CL', ['chuyou_pb', 'ninghai_cl'], 'wuhan', st, {
      aiInvasionTargetId: 'shanghai',
      aiInvasion: { targetId: 'shanghai', phase: 'sail', prepTurnsLeft: 0, launchedTurn: 18, landedOnce: false },
      troopLoad: [{ id: 't1', name: 't', owner: 'CN', category: 'infantry', manpower: 1000, equipment: {} }]
    });
    st.fleets = [mixed]; st.autoConvoys = [];
    ai.runAiInvasion(st, 'CN', 1937, 8, []);
    check('河川港2a: 中止帰投の計画全滅時は直線で進まず待機し再試行時刻を持つ',
      !mixed.aiInvasionTargetId && mixed.waypoints.length === 0 && mixed.aiRiverineHomeRetryTurn === 26,
      `wp=${JSON.stringify(mixed.waypoints)} retry=${mixed.aiRiverineHomeRetryTurn}`);
  }
  // 侵攻目標フィルタ: 河川港は限定版河川揚陸の条件を満たす場合のみ（3c。
  // 旧2aの !riverPort 一律除外から更新。データ依存にしない）
  {
    const src = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
    check('河川港3c: 侵攻目標フィルタは河川港を riverLandingCheck 通過時のみ含める',
      src.includes('logi.riverLandingCheck?.(strategicState, fleet, b)?.ok')
      && !src.includes('b.canLand !== false && !b.riverPort && isWar(b.owner)'));
  }
  // 戦術AI: 含有艦隊は哨戒へ出ず最寄り自軍港へ寄せ、海洋艦隊は従来どおり動く
  {
    // 外交のアクティブ状態を日米開戦へ寄せる（先行テストの平時状態では
    // runEnemyAI が米軍を敵として処理しない）
    const warState = mkState();
    api.declareWar(warState, 'JP', 'US', []);
    globalThis.SolomonRng.setSeed(424242);
    const bs = api.createBattleState({ eraYear: 1942, playerSide: 'JP', currentTurn: 10, bases: api.bases });
    // 先行テストの拠点状態変更に左右されないよう、拠点は最小構成で固定する
    bs.bases = [
      { id: 'guadalcanal', owner: 'US', short: 'ガダルカナル', lat: -9.44, lon: 160.05, portLv: 2, airbaseLv: 0, isPort: true, airUnits: {}, groundUnits: [] },
      { id: 'tulagi', owner: 'US', short: 'ツラギ', lat: -9.1, lon: 160.15, portLv: 3, airbaseLv: 0, isPort: true, airUnits: {}, groundUnits: [] },
      { id: 'buin_shortland', owner: 'JP', short: 'ブイン', lat: -6.8, lon: 155.8, portLv: 3, airbaseLv: 0, isPort: true, airUnits: {}, groundUnits: [] }
    ];
    const mkTac = (id, classes) => ({ id, owner: 'US', type: 'DD', short: id, name: id,
      lat: -9.5, lon: 160.5, waypoints: [], fuel: 1000, maxFuel: 1000, ammoPct: 100, waterPct: 100,
      radioSilence: true, ships: classes.map((c, i) => ({ name: `${c}_${i}`, classKey: c })) });
    const mixed = mkTac('mixed', ['luzon_gunboat', 'clemson_dd']);
    const ocean = mkTac('ocean', ['clemson_dd', 'clemson_dd']);
    bs.fleets = [mixed, ocean];
    globalThis.SolomonTacticalAI.runEnemyAI(bs, null, null);
    const guadalcanal = bs.bases.find((b) => b.id === 'guadalcanal');
    const mixedLast = mixed.waypoints[mixed.waypoints.length - 1];
    check('河川港2a: 戦術AIで混成艦隊は哨戒に出ず帰投先へ寄り、海洋艦隊は従来どおり動く',
      mixedLast && mixedLast[0] === guadalcanal.lat && mixedLast[1] === guadalcanal.lon
      && ocean.waypoints.length > 0
      && JSON.stringify(ocean.waypoints[ocean.waypoints.length - 1]) !== JSON.stringify(mixedLast),
      `mixed=${JSON.stringify(mixed.waypoints)} ocean=${JSON.stringify(ocean.waypoints)}`);
  }
} catch (e) { check('河川港2a回帰', false, e.stack); }

// 河川港第2段階2b 封鎖圧の河川接続（2026-12-23）回帰:
// 純河川辺へ艦隊圧（ポリライン45nm以内の最寄り1辺・狭窄倍率2.0）、
// 並行水運陸路辺へも同圧、護衛加算の河川拡張、結氷期ゼロ、停泊中除外。
console.log('[河川港2b] 封鎖圧の河川接続回帰');
try {
  const hist = globalThis.SolomonHistorical;
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkWar = (side, enemies, month = 8) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.eraYear = 1943; st.eraMonth = month;
    st.weatherSeed = 20261223; // 新規ゲームのseedは時刻依存のため、天候倍率を固定する
    enemies.forEach((o) => {
      const k = [side, o].sort().join('-');
      if (st.historical.diplomacyPairs[k]) {
        st.historical.diplomacyPairs[k].war = true;
        st.historical.diplomacyPairs[k].alignment = 'hostile';
      }
    });
    st.fleets = []; st.autoConvoys = [];
    // 航空・守備圧を消して艦隊圧だけを測る
    st.bases.forEach((b) => { b.airbaseLv = 0; b.airUnits = {}; b.groundUnits = []; b.fortLevel = 0; });
    return st;
  };
  const pbFleet = (owner, lat, lon, extra = {}) => ({ id: `pb_${owner}_${lat}`, owner, mission: 'patrol',
    lat, lon, dockedBaseId: null,
    ships: Array.from({ length: 4 }, (_, i) => ({ name: `砲艦${i}`, classKey: 'seta_gunboat' })), ...extra });
  const edgeOf = (st, side, a, b) => hist.seaSupplyArrival(st, side).edges
    .find((e) => [e.from, e.to].sort().join('|') === [a, b].sort().join('|'));
  // 九江—武漢間 via [30.22,115.05] に敵PB×4: 通過率0.776・隣接辺は不変
  {
    const st = mkWar('CN', ['JP']);
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan', 'yichang']
      .forEach((id) => { byIdOf(st).get(id).owner = 'CN'; });
    st.fleets = [pbFleet('JP', 30.22, 115.05)];
    const e = edgeOf(st, 'CN', 'jiujiang', 'wuhan');
    // 天候第2段階で辺通過率へ荒天倍率が入るため、隣接辺は艦隊なし基準と比べる
    const base = mkWar('CN', ['JP']);
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan', 'yichang']
      .forEach((id) => { byIdOf(base).get(id).owner = 'CN'; });
    check('河川港2b: 敵艦隊近傍の河川辺通過率が下がり、最寄り1辺だけに効く',
      Math.abs(e.pass - 0.776) < 0.01 && /河川哨戒/.test(e.cause || '')
      && edgeOf(st, 'CN', 'nanjing', 'jiujiang').pass === edgeOf(base, 'CN', 'nanjing', 'jiujiang').pass
      && edgeOf(st, 'CN', 'wuhan', 'yichang').pass === edgeOf(base, 'CN', 'wuhan', 'yichang').pass,
      JSON.stringify(e));
  }
  // 45nm外・停泊中・回避任務は効かない
  {
    const passes = [[31.22, 115.05, {}], [30.22, 115.05, { dockedBaseId: 'wuhan' }],
      [30.22, 115.05, { mission: 'avoid' }]].map(([lat, lon, extra]) => {
      const st = mkWar('CN', ['JP']);
      ['jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'CN'; });
      st.fleets = [pbFleet('JP', lat, lon, extra)];
      return edgeOf(st, 'CN', 'jiujiang', 'wuhan').pass;
    });
    // 天候第2段階で辺通過率へ荒天倍率が入るため、艦隊なし基準と比べる
    const baseState = mkWar('CN', ['JP']);
    ['jiujiang', 'wuhan'].forEach((id) => { byIdOf(baseState).get(id).owner = 'CN'; });
    const basePass = edgeOf(baseState, 'CN', 'jiujiang', 'wuhan').pass;
    check('河川港2b: 45nm外・停泊中・回避任務の敵艦隊は河川辺に効かない',
      passes.every((p) => p === basePass), JSON.stringify({ passes, basePass }));
  }
  // 並行水運辺への迂回無効化防止: 長江連鎖のみで武漢到達率が下がる
  {
    const rates = [false, true].map((withFleet) => {
      const st = mkWar('JP', ['CN']);
      ['shanghai', 'nanjing', 'jiujiang', 'wuhan']
        .forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
      const keep = new Set(['nanjing|shanghai', 'jiujiang|nanjing', 'jiujiang|wuhan']);
      st.bases.forEach((b) => {
        b.routes = (b.routes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
        b.landRoutes = (b.landRoutes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
      });
      if (withFleet) st.fleets = [pbFleet('CN', 30.22, 115.05)];
      return hist.supplyArrivalRate(st, 'JP', 'wuhan');
    });
    check('河川港2b: 並行水運辺へ迂回しても封鎖が無効化されない',
      Math.abs(rates[0] - 0.85) < 0.01 && Math.abs(rates[1] - 0.66) < 0.01,
      JSON.stringify(rates));
  }
  // 河川辺と対にならない松花江水運（鉄道開通前）も単独で封鎖できる
  {
    const rates = [false, true].map((withFleet) => {
      const st = mkWar('SU', ['JP']);
      st.eraYear = 1938; // 綏佳線（1940年開通）前は水運辺だけが陸路接続
      ['jiamusi', 'harbin', 'khabarovsk'].forEach((id) => { byIdOf(st).get(id).owner = 'SU'; });
      const khab = byIdOf(st).get('khabarovsk');
      khab.riverPort = false; khab.tier = 1; khab.portLv = 5; // 補給源にする
      const keep = new Set(['harbin|jiamusi', 'jiamusi|khabarovsk']);
      st.bases.forEach((b) => {
        b.routes = (b.routes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
        b.landRoutes = (b.landRoutes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
      });
      const j = byIdOf(st).get('jiamusi'), h = byIdOf(st).get('harbin');
      if (withFleet) st.fleets = [pbFleet('JP', (j.lat + h.lat) / 2, (j.lon + h.lon) / 2)];
      return [hist.supplyArrivalRate(st, 'SU', 'harbin'), hist.supplyArrivalRate(st, 'SU', 'jiamusi')];
    });
    check('河川港2b: 松花江水運辺も封鎖でき、隣接河川辺へは波及しない',
      Math.abs(rates[0][0] - 0.85) < 0.01 && Math.abs(rates[1][0] - 0.66) < 0.01
      && Math.abs(rates[1][1] - 0.85) < 0.01,
      JSON.stringify(rates));
  }
  // 結氷期（アムール11〜4月）は艦隊圧ゼロ（通過率は結氷×0.4のみ）
  {
    const passes = [[8, false], [8, true], [1, false], [1, true]].map(([month, withFleet]) => {
      const st = mkWar('SU', ['JP'], month);
      ['komsomolsk', 'khabarovsk'].forEach((id) => { byIdOf(st).get(id).owner = 'SU'; });
      if (withFleet) st.fleets = [pbFleet('JP', 49.55, 136.65)];
      return edgeOf(st, 'SU', 'komsomolsk', 'khabarovsk').pass;
    });
    check('河川港2b: 結氷期は艦隊圧ゼロで、夏期だけ河川辺通過率が下がる',
      passes[0] === 1 && Math.abs(passes[1] - 0.776) < 0.01
      && Math.abs(passes[2] - 0.4) < 0.01 && Math.abs(passes[3] - 0.4) < 0.01,
      JSON.stringify(passes));
  }
  // 定期輸送の護衛加算と味方護衛艦隊で河川辺通過率が回復する
  {
    const mk = (extra) => {
      const st = mkWar('CN', ['JP']);
      ['jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'CN'; });
      st.fleets = [pbFleet('JP', 30.22, 115.05)];
      extra(st);
      return edgeOf(st, 'CN', 'jiujiang', 'wuhan').pass;
    };
    const base = mk(() => {});
    const convoy = mk((st) => {
      st.fleets.push({ id: 'cn_convoy', owner: 'CN', dockedBaseId: 'jiujiang',
        ships: [{ name: '輸送船', classKey: 'cn_requisitioned_tp' }] });
      st.autoConvoys = [{ owner: 'CN', fleetId: 'cn_convoy', fromBaseId: 'jiujiang', toBaseId: 'wuhan', active: true, suspended: false }];
    });
    const escort = mk((st) => { st.fleets.push(pbFleet('CN', 30.22, 115.05, { mission: 'escort' })); });
    check('河川港2b: 定期輸送の護衛加算と味方護衛艦隊が河川辺にも効く',
      convoy > base && Math.abs(escort - 0.817) < 0.01,
      JSON.stringify({ base, convoy, escort }));
  }
  // キャッシュ署名: 同ターンで45nm境界を跨ぐ艦隊移動が即反映される
  {
    const st = mkWar('CN', ['JP']);
    ['jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'CN'; });
    const fleet = pbFleet('JP', 30.82, 115.05); // viaから北へ約36nm
    st.fleets = [fleet];
    const inside = edgeOf(st, 'CN', 'jiujiang', 'wuhan').pass;
    fleet.lat = 31.12; // 約54nm（旧0.5度刻み署名では同セル）
    const outside = edgeOf(st, 'CN', 'jiujiang', 'wuhan').pass;
    check('河川港2b: 45nm境界を跨ぐ艦隊移動が同ターンの到達率へ即反映される',
      inside < 1 && outside === 1, JSON.stringify({ inside, outside }));
  }
  // 情報公開: 表示側は到達率％・主因・通過率色分けのみで敵圧の正確値を出さない
  {
    const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    const mapSrc = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
    check('河川港2b: 表示側に敵圧の正確値（P/E）を出さない',
      !/arrivalInfo\.(P|E)\b/.test(appSrc) && !/e\.(P|E)\b/.test(mapSrc)
      && mapSrc.includes('e.pass'));
  }
} catch (e) { check('河川港2b回帰', false, e.stack); }


// 河川港第2段階2c 定期輸送の河川港宛先（2026-12-23）回帰:
// 容量枠共有（自動配分前の予約）、遡航区分、通過率減衰、読込防御、
// 待機一覧・AI宛先・UI候補の解禁。
console.log('[河川港2c] 定期輸送の河川港宛先回帰');
try {
  const hist = globalThis.SolomonHistorical;
  const tp = globalThis.SolomonStrategicTransport;
  const econ = globalThis.SolomonStrategicEconomy;
  const ai = globalThis.SolomonStrategicAI;
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkFleet = (st, id, owner, classKeys, baseId) => {
    const b = byIdOf(st).get(baseId);
    const f = { id, name: id, short: id, owner, type: 'TP', formation: 'double_column',
      lat: b.lat, lon: b.lon, dockedBaseId: baseId, speedMode: 'cruise', radioSilence: true,
      fuel: 2000, maxFuel: 2000, baseFuelPerHour: 8, maxShips: 20, waypoints: [], cargoLoad: {}, troopLoad: [],
      ships: classKeys.map((c, i) => ({ name: `${id}_${i}`, classKey: c, mods: [], airUnits: {} })) };
    st.fleets.push(f);
    return f;
  };
  const mkState = () => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = [];
    return st;
  };
  // 河川港宛先航路の作成と河川via経由の出港
  {
    const st = mkState();
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    byIdOf(st).get('shanghai').ammo = 5000;
    byIdOf(st).get('wuhan').ammo = 0;
    const f = mkFleet(st, 'river_tp', 'JP', ['jp_requisitioned_tp', 'jp_requisitioned_tp'], 'shanghai');
    const r = tp.createAutoConvoyRoute(st, { fleetId: f.id, fromBaseId: 'shanghai', toBaseId: 'wuhan',
      outboundResources: ['ammo'], returnResources: [] });
    st.currentTurn = 5;
    tp.reserveAutoConvoyRiverCapacity(st);
    tp.processAutoConvoyRoutes(st, []);
    check('河川港2c: 河川港宛先航路を作成でき河川via経由で出港する',
      r.ok && JSON.stringify(r.route.pathNodeIds) === JSON.stringify(['shanghai', 'nanjing', 'jiujiang', 'wuhan'])
      && (f.cargoLoad.ammo || 0) > 0 && !f.dockedBaseId
      && f.waypoints.some((p) => p[0] === 30.22 && p[1] === 115.05)
      && f.waypoints[f.waypoints.length - 1][0] === byIdOf(st).get('wuhan').lat,
      JSON.stringify({ r: r.reason, cargo: f.cargoLoad, wp: f.waypoints }));
  }
  // 容量枠共有: 予約を自動配分より前に寄せ、合計が枠を超えない
  {
    const st = mkState();
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    const sh = byIdOf(st).get('shanghai'), wh = byIdOf(st).get('wuhan');
    ['ammo', 'food', 'cement', 'iron', 'heavyOil', 'diesel'].forEach((k) => { sh[k] = 5000; wh[k] = 0; });
    const f = mkFleet(st, 'river_big', 'JP', Array(10).fill('jp_requisitioned_tp'), 'shanghai');
    const r = tp.createAutoConvoyRoute(st, { fleetId: f.id, fromBaseId: 'shanghai', toBaseId: 'wuhan',
      outboundResources: ['ammo'], returnResources: [] });
    st.currentTurn = 5;
    const cap = hist.effectiveRailCapacity(st, 'jiujiang|wuhan', 'JP');
    tp.reserveAutoConvoyRiverCapacity(st);
    const reserved = r.route.riverReserve?.amount;
    tp.processRailwayNetworkDistribution(st);
    const shAmmoAfterAuto = sh.ammo;
    tp.processAutoConvoyRoutes(st, []);
    const usage = hist.railUsageInfo(st, 'jiujiang|wuhan', 'JP');
    check('河川港2c: 容量枠予約で自動配分と合わせても枠を超えず積載は予約量まで',
      r.ok && reserved === cap && shAmmoAfterAuto === 5000
      && (f.cargoLoad.ammo || 0) === cap && usage.used <= usage.capacity,
      JSON.stringify({ cap, reserved, cargo: f.cargoLoad, usage, shAmmoAfterAuto }));
  }
  // 予約なし単独呼び出し（旧セーブ形式の航路）でも残枠上限で二重計上しない
  {
    const st = mkState();
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    byIdOf(st).get('shanghai').ammo = 5000;
    byIdOf(st).get('wuhan').ammo = 0;
    const f = mkFleet(st, 'river_old', 'JP', Array(10).fill('jp_requisitioned_tp'), 'shanghai');
    st.autoConvoys = [{ id: 'old_river', name: '上海⇔武漢 定期船団', owner: 'JP', fleetId: f.id,
      fromBaseId: 'shanghai', toBaseId: 'wuhan', outboundResources: ['ammo'], returnResources: [],
      oneWay: false, phase: 'outbound', departedTurn: -1, active: true }];
    st.currentTurn = 5;
    const cap = hist.effectiveRailCapacity(st, 'jiujiang|wuhan', 'JP');
    tp.processAutoConvoyRoutes(st, []);
    const usage = hist.railUsageInfo(st, 'jiujiang|wuhan', 'JP');
    check('河川港2c: 旧形式航路でも残枠上限で積み枠を超えない',
      (f.cargoLoad.ammo || 0) === cap && usage.used <= usage.capacity
      && JSON.stringify(st.autoConvoys[0].pathNodeIds) === JSON.stringify(['shanghai', 'nanjing', 'jiujiang', 'wuhan']),
      JSON.stringify({ cap, cargo: f.cargoLoad, usage }));
  }
  // 遡航区分: 上流は小型輸送船のみ（JP徴用10は不可、CN徴用5は可）
  {
    const st = mkState();
    ['shanghai', 'chongqing'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    const jp = mkFleet(st, 'jp_tp', 'JP', ['jp_requisitioned_tp'], 'shanghai');
    const bad = tp.createAutoConvoyRoute(st, { fleetId: jp.id, fromBaseId: 'shanghai', toBaseId: 'chongqing',
      outboundResources: ['ammo'] });
    ['shanghai', 'chongqing'].forEach((id) => { byIdOf(st).get(id).owner = 'CN'; });
    const cn = mkFleet(st, 'cn_tp', 'CN', ['cn_requisitioned_tp'], 'shanghai');
    const good = tp.createAutoConvoyRoute(st, { fleetId: cn.id, fromBaseId: 'shanghai', toBaseId: 'chongqing',
      outboundResources: ['ammo'], owner: 'CN' });
    const leg = tp.planConvoyLeg(st, cn, byIdOf(st).get('shanghai'), byIdOf(st).get('chongqing'));
    check('河川港2c: 遡航区分超過船団は拒否され小型輸送船は上流へ入れる',
      bad.ok === false && /遡航できません/.test(bad.reason || '')
      && good.ok && leg.ok && leg.nm === 984,
      JSON.stringify({ bad: bad.reason, good: good.reason, nm: leg.nm }));
  }
  // 通過率減衰: 航路辺通過率の積で到達量が減り、護衛加算は全区間に効く
  {
    const st = mkState();
    st.eraYear = 1943; st.eraMonth = 8;
    const k = ['CN', 'JP'].sort().join('-');
    st.historical.diplomacyPairs[k].war = true;
    st.historical.diplomacyPairs[k].alignment = 'hostile';
    st.fleets = [];
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'CN'; });
    st.bases.forEach((b) => { b.airbaseLv = 0; b.airUnits = {}; b.groundUnits = []; b.fortLevel = 0; });
    byIdOf(st).get('shanghai').ammo = 5000;
    byIdOf(st).get('wuhan').ammo = 0;
    const f = mkFleet(st, 'cn_river', 'CN', ['cn_requisitioned_tp', 'cn_requisitioned_tp'], 'shanghai');
    const r = tp.createAutoConvoyRoute(st, { fleetId: f.id, fromBaseId: 'shanghai', toBaseId: 'wuhan',
      outboundResources: ['ammo'], returnResources: [], owner: 'CN' });
    st.fleets.push({ id: 'jp_pb', owner: 'JP', mission: 'patrol', lat: 30.22, lon: 115.05, dockedBaseId: null,
      ships: Array.from({ length: 4 }, (_, i) => ({ name: `砲艦${i}`, classKey: 'seta_gunboat' })) });
    st.currentTurn = 5;
    tp.processAutoConvoyRoutes(st, []);
    const loaded = f.cargoLoad.ammo || 0, legPass = r.route.legPass;
    const wh = byIdOf(st).get('wuhan');
    f.lat = wh.lat; f.lon = wh.lon; f.waypoints = [];
    st.currentTurn = 6;
    tp.processAutoConvoyRoutes(st, []);
    const edgePass = () => hist.seaSupplyArrival(st, 'CN').edges
      .find((e) => [e.from, e.to].sort().join('|') === 'jiujiang|wuhan').pass;
    const withPath = edgePass();
    r.route.pathNodeIds = ['shanghai', 'wuhan'];
    const directOnly = edgePass();
    check('河川港2c: 到達量は航路辺通過率の積で減衰し護衛加算は全区間に効く',
      loaded === 450 && legPass < 0.9 && wh.ammo === Math.floor(loaded * legPass) && wh.ammo < loaded
      && withPath > directOnly,
      JSON.stringify({ loaded, legPass, delivered: wh.ammo, withPath, directOnly }));
  }
  // 読込: 新規河川航路は消えず、遡航できない旧航路だけ外港へ付け替える
  {
    const st = mkState();
    ['singapore', 'pekanbaru'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    const f = mkFleet(st, 'peka_tp', 'JP', ['jp_requisitioned_tp'], 'singapore');
    const r = tp.createAutoConvoyRoute(st, { fleetId: f.id, fromBaseId: 'singapore', toBaseId: 'pekanbaru',
      outboundResources: ['ammo'] });
    const back = econ.importStrategicSaveData(econ.exportStrategicSaveData(st));
    const kept = back.autoConvoys.find((ac) => ac.fleetId === 'peka_tp');
    const st2 = mkState();
    ['medan', 'pekanbaru', 'singapore'].forEach((id) => { byIdOf(st2).get(id).owner = 'JP'; });
    mkFleet(st2, 'old_big', 'JP', ['liberty_tp'], 'medan');
    st2.autoConvoys = [{ id: 'old_peka', name: 'メダン⇔ペカンバル 定期船団', owner: 'JP',
      fleetId: 'old_big', fromBaseId: 'medan', toBaseId: 'pekanbaru',
      outboundResources: ['ammo'], returnResources: [], oneWay: false, phase: 'outbound',
      departedTurn: -1, active: true }];
    const back2 = econ.importStrategicSaveData(econ.exportStrategicSaveData(st2));
    const moved = back2.autoConvoys.find((ac) => ac.id === 'old_peka');
    check('河川港2c: 読込で河川航路が消えず遡航不可の旧航路だけ付け替える',
      r.ok && kept && kept.toBaseId === 'pekanbaru' && !kept.suspended
      && moved && moved.fromBaseId === 'medan' && moved.toBaseId === 'singapore',
      JSON.stringify({ kept: kept && [kept.fromBaseId, kept.toBaseId, kept.suspended],
        moved: moved && [moved.fromBaseId, moved.toBaseId, moved.suspended] }));
  }
  // 待機一覧・配備: 河川港待機艦が出て、区分超過艦の合流は拒否される
  {
    const st = mkState();
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    const f = mkFleet(st, 'river_main', 'JP', ['jp_requisitioned_tp'], 'shanghai');
    const r = tp.createAutoConvoyRoute(st, { fleetId: f.id, fromBaseId: 'shanghai', toBaseId: 'wuhan',
      outboundResources: ['ammo'], returnResources: [] });
    mkFleet(st, 'wait_big', 'JP', ['liberty_tp'], 'wuhan');
    mkFleet(st, 'wait_small', 'JP', ['jp_requisitioned_tp'], 'wuhan');
    const waiting = tp.listUnassignedTransportShips(st, 'JP').filter((w) => w.baseId === 'wuhan');
    const big = waiting.find((w) => w.fleetId === 'wait_big');
    const small = waiting.find((w) => w.fleetId === 'wait_small');
    const badAssign = big && tp.assignShipToConvoyRoute(st,
      { fleetId: big.fleetId, shipName: big.shipName, routeId: r.route.id });
    const goodAssign = small && tp.assignShipToConvoyRoute(st,
      { fleetId: small.fleetId, shipName: small.shipName, routeId: r.route.id });
    check('河川港2c: 待機一覧に河川港停泊艦が出て区分超過艦の配備は拒否される',
      waiting.length === 2 && badAssign && badAssign.ok === false
      && goodAssign && goodAssign.ok === true && goodAssign.reserved === true,
      JSON.stringify({ waiting: waiting.map((w) => w.fleetId), badAssign, goodAssign }));
  }
  // AI配備: 需要のある河川港へ航路を新設する（距離は河川経路nm）
  {
    const st = mkState();
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan', 'yichang', 'chongqing']
      .forEach((id) => { byIdOf(st).get(id).owner = 'CN'; });
    const sh = byIdOf(st).get('shanghai'), wh = byIdOf(st).get('wuhan');
    ['ammo', 'food', 'cement', 'iron'].forEach((k2) => { sh[k2] = 3000; });
    wh.ammo = 0; wh.food = 0; wh.cement = 0; wh.iron = 0;
    wh.groundUnits = [{ id: 'g1', owner: 'CN', manpower: 5000, category: 'infantry' }];
    for (let i = 1; i <= 5; i++) mkFleet(st, `cn_wait_${i}`, 'CN', ['cn_requisitioned_tp'], 'shanghai');
    const need = ai.aiFrontPortNeed(st, wh);
    ai.runAiTransportAssignment(st, 'CN', true);
    check('河川港2c: AIが需要のある河川港へ定期輸送を配備する',
      need > 320 && st.autoConvoys.some((ac) => ac.owner === 'CN' && ac.toBaseId === 'wuhan'),
      JSON.stringify({ need, routes: st.autoConvoys.map((ac) => [ac.fromBaseId, ac.toBaseId]) }));
  }
  // UI候補・貿易の扱い（表示と対象外の固定）
  {
    const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    const tradeSrc = fs.readFileSync(path.join(root, 'game/strategic-trade.js'), 'utf8');
    check('河川港2c: UI候補に河川港が出て貿易は海洋港のみのまま',
      modalSrc.includes('portLabel') && modalSrc.includes('（河川港）')
      && !modalSrc.includes('!b.riverPort && (b.portLv || 0) > 0')
      && tradeSrc.includes('!b.riverPort && (b.portLv || 0) >= 3'));
  }
  // 短いターン進行で例外なく河川航路が残る
  {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    ['shanghai', 'nanjing', 'jiujiang', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    byIdOf(st).get('shanghai').ammo = 5000;
    const f = mkFleet(st, 'river_turn', 'JP', ['jp_requisitioned_tp', 'jp_requisitioned_tp'], 'shanghai');
    const r = tp.createAutoConvoyRoute(st, { fleetId: f.id, fromBaseId: 'shanghai', toBaseId: 'wuhan',
      outboundResources: ['ammo'], returnResources: [] });
    for (let i = 0; i < 3; i++) econ.processStrategicTurn(st);
    check('河川港2c: 短いターン進行で例外なく河川航路が残る',
      r.ok && st.autoConvoys.some((ac) => ac.id === r.route.id && (ac.active || ac.suspended)),
      JSON.stringify(st.autoConvoys.filter((ac) => ac.id === r.route.id)
        .map((ac) => [ac.active, ac.suspended, ac.phase])));
  }
} catch (e) { check('河川港2c回帰', false, e.stack); }


// 河川港第2段階監査（2026-12-23）回帰
console.log('[河川港2監査] 監査修正回帰');
try {
  const hist = globalThis.SolomonHistorical;
  const tp = globalThis.SolomonStrategicTransport;
  const econ = globalThis.SolomonStrategicEconomy;
  const ai = globalThis.SolomonStrategicAI;
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkState = () => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = [];
    return st;
  };
  const mkFleet = (st, id, owner, type, classes, baseId, extra = {}) => {
    const b = byIdOf(st).get(baseId);
    const f = { id, name: id, short: id, owner, type, formation: 'double_column',
      lat: b.lat, lon: b.lon, dockedBaseId: baseId, speedMode: 'cruise', radioSilence: true,
      fuel: 2000, maxFuel: 2000, ammoPct: 100, waterPct: 100, baseFuelPerHour: 8, maxShips: 20,
      waypoints: [], cargoLoad: {}, troopLoad: [],
      ships: classes.map((c, i) => ({ name: `${id}_${i}`, classKey: c, mods: [], airUnits: {} })), ...extra };
    st.fleets.push(f);
    return f;
  };
  // 河川中途から陸地を横切って海洋港へ湧かない
  {
    const st = mkState();
    const f = mkFleet(st, 'mid_river', 'JP', 'PB', ['seta_gunboat'], 'nanjing', { dockedBaseId: null, lat: 30.53, lon: 117.06 });
    const plan = api.planFleetRouteToBase(st, f, byIdOf(st).get('nanjing'));
    check('河川港2監査: 河川中途の経路は河川辺の両端港へ戻る',
      plan.ok && ['nanjing', 'jiujiang'].includes(plan.path[0])
      && !plan.waypoints.some((p) => p[0] === byIdOf(st).get('shanghai').lat && p[1] === byIdOf(st).get('shanghai').lon),
      JSON.stringify(plan.path));
  }
  // 定期輸送: 河川艦艇の外洋便拒否・敵中継拒否・海洋便の減衰辺列
  {
    const st = mkState();
    const f = mkFleet(st, 'escort_river', 'JP', 'TP', ['jp_requisitioned_tp', 'seta_gunboat'], 'sasebo');
    const bad = tp.createAutoConvoyRoute(st, { fleetId: f.id, fromBaseId: 'sasebo', toBaseId: 'palau', outboundResources: ['ammo'] });
    ['shanghai', 'wuhan'].forEach((id) => { byIdOf(st).get(id).owner = 'JP'; });
    const f2 = mkFleet(st, 'river_tp2', 'JP', 'TP', ['jp_requisitioned_tp'], 'shanghai');
    const enemyRelay = tp.planConvoyLeg(st, f2, byIdOf(st).get('shanghai'), byIdOf(st).get('wuhan'));
    const ocean = tp.planConvoyLeg(st, f2, byIdOf(st).get('shanghai'), byIdOf(st).get('tokyo'));
    check('河川港2監査: 河川艦艇の外洋定期便と敵中継河川便を拒否し海洋便はグラフ辺列を持つ',
      bad.ok === false && enemyRelay.ok === false && ocean.ok && ocean.edges.length > 1,
      JSON.stringify({ bad: bad.reason, relay: enemyRelay.reason, oceanEdges: ocean.edges?.length }));
  }
  // AIゲート: waypoint保持・修理中でも帰投し、停泊後は積載を降ろす
  {
    const st = mkState();
    const f = mkFleet(st, 'mixed_stuck', 'JP', 'DD', ['seta_gunboat', 'mutsuki_dd'], 'sasebo',
      { dockedBaseId: null, fuel: 0, waypoints: [[0, 0]] });
    f.ships[1].repairJob = { daysLeft: 3 };
    ai.runAiFleetOperations(st, 'JP', { priorityZones: [] }, true, 1937, 8);
    const routedHome = f.dockedBaseId === 'sasebo' || f.waypoints.some((p) => p[0] !== 0);
    const st2 = mkState();
    const g = mkFleet(st2, 'mixed_cargo', 'JP', 'TP', ['jp_requisitioned_tp', 'seta_gunboat'], 'sasebo',
      { cargoLoad: { ammo: 100 }, troopLoad: [{ id: 'u1', name: '部隊', owner: 'JP', manpower: 500, category: 'infantry' }] });
    ai.runAiFleetOperations(st2, 'JP', { priorityZones: [] }, false, 1935, 1);
    check('河川港2監査: 含有艦隊はwaypoint・修理中でも帰投判定へ入り停泊後に積載を降ろす',
      routedHome && !(g.cargoLoad.ammo > 0) && !(g.troopLoad || []).length,
      JSON.stringify({ wp: f.waypoints, dock: f.dockedBaseId, cargo: g.cargoLoad, troops: g.troopLoad }));
  }
  // 建造: 回航不能工廠では起工拒否、ソ連は起工可（完成時鉄道輸送配備）
  {
    const st = mkState();
    st.eraYear = 1936;
    const sf = byIdOf(st).get('san_francisco');
    ['iron', 'heavyOil', 'ammo', 'cement'].forEach((k) => { sf[k] = 9999; });
    // 現地配備方式（2026-12-23）: 分解組立は配備先候補（平時の条約港
    // 上海を含む）があれば外洋工廠でも起工でき、候補が無ければ起工不可。
    const bad = econ.startShipConstruction(st, sf, 'luzon_gunboat');
    const stWar = mkState(); stWar.eraYear = 1936;
    const sfWar = byIdOf(stWar).get('san_francisco');
    ['iron', 'heavyOil', 'ammo', 'cement'].forEach((k) => { sfWar[k] = 9999; });
    stWar.bases.forEach((b) => { if (b.riverPort) b.owner = 'JP'; });
    byIdOf(stWar).get('hong_kong').owner = 'JP';
    ['CN-JP', 'JP-US'].forEach((k) => {
      if (stWar.historical.diplomacyPairs[k]) {
        stWar.historical.diplomacyPairs[k].war = true;
        stWar.historical.diplomacyPairs[k].alignment = 'hostile';
      }
    });
    const warPair = ['CN', 'US'].sort().join('-');
    if (stWar.historical.diplomacyPairs[warPair]) {
      stWar.historical.diplomacyPairs[warPair].war = true;
      stWar.historical.diplomacyPairs[warPair].alignment = 'hostile';
    }
    const noCand = econ.startShipConstruction(stWar, sfWar, 'luzon_gunboat');
    const vl = byIdOf(st).get('vladivostok');
    ['iron', 'heavyOil', 'ammo', 'cement'].forEach((k) => { vl[k] = 9999; });
    const good = econ.startShipConstruction(st, vl, 'bka1124_gunboat');
    check('河川港2監査: 河川艦艇は配備先候補があれば起工でき無ければ不可、ソ連は鉄道輸送で起工できる',
      bad.ok !== false && bad.job?.riverDeployBaseId === 'shanghai'
      && noCand.ok === false && /配備先/.test(noCand.reason || '')
      && good.ok !== false && good.job?.riverDeployMode === 'rail',
      JSON.stringify({ bad: bad.reason, deploy: bad.job?.riverDeployBaseId,
        noCand: noCand.reason, good: good.reason }));
  }
  // 封鎖: 実在しない船団の航路で護衛加算が効かず、P/Eを返さない
  {
    const st = mkState();
    st.eraYear = 1943; st.eraMonth = 8;
    const k = ['CN', 'JP'].sort().join('-');
    st.historical.diplomacyPairs[k].war = true;
    st.historical.diplomacyPairs[k].alignment = 'hostile';
    st.fleets = [{ id: 'jp_pb', owner: 'JP', mission: 'patrol', lat: 30.22, lon: 115.05, dockedBaseId: null,
      ships: Array.from({ length: 4 }, (_, i) => ({ name: `砲艦${i}`, classKey: 'seta_gunboat' })) }];
    const passOf = () => hist.seaSupplyArrival(st, 'CN').edges
      .find((e) => [e.from, e.to].sort().join('|') === 'jiujiang|wuhan');
    const before = passOf();
    st.autoConvoys = [{ id: 'ghost', owner: 'CN', fleetId: 'nonexistent', fromBaseId: 'shanghai',
      toBaseId: 'wuhan', active: true, pathNodeIds: ['shanghai', 'nanjing', 'jiujiang', 'wuhan'] }];
    const after = passOf();
    check('河川港2監査: 実在しない船団の航路は護衛加算されず敵圧正確値を返さない',
      before.pass === after.pass && before.P === undefined && before.E === undefined,
      JSON.stringify({ before, after }));
  }
  // 読込正規化: suspended維持・legPass範囲・異常値除去
  {
    const st = mkState();
    const f = mkFleet(st, 'norm_tp', 'JP', 'TP', ['jp_requisitioned_tp'], 'shanghai');
    st.autoConvoys = [{ id: 'norm_route', name: 'x', owner: 'JP', fleetId: f.id,
      fromBaseId: 'shanghai', toBaseId: 'sasebo', outboundResources: ['ammo'], returnResources: [],
      oneWay: false, phase: 'outbound', departedTurn: -1, active: true, suspended: true,
      suspendReason: '編成超過', legPass: -5, pathNodeIds: ['shanghai', 'nope', 'sasebo'],
      riverReserve: { turn: 3, amount: -10, fromBaseId: 'shanghai', resources: ['ammo', 'bad'], railwayIds: ['x', 5] } }];
    const back = econ.importStrategicSaveData(econ.exportStrategicSaveData(st));
    const ac = back.autoConvoys.find((x) => x.id === 'norm_route');
    check('河川港2監査: 読込で一時停止と理由を維持し異常値を正規化する',
      ac && ac.suspended === true && ac.suspendReason === '編成超過' && ac.legPass === 0.05
      && JSON.stringify(ac.pathNodeIds) === JSON.stringify(['shanghai', 'sasebo'])
      && ac.riverReserve.amount === 0 && JSON.stringify(ac.riverReserve.resources) === JSON.stringify(['ammo']),
      JSON.stringify(ac));
  }
  // 歴史・表示の固定
  {
    const ships = globalThis.SolomonShips.SHIP_CLASSES;
    const mapSrc = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
    const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    check('河川港2監査: 1124型終了年・諸元と河川港グリフ・砲撃ボタン',
      ships.bka1124_gunboat.maxKt === 21 && ships.uji_gunboat.maxKt === 19
      && mapSrc.includes("kind === 'river'") && appSrc.includes('btn-river-bombard'));
  }
} catch (e) { check('河川港2監査回帰', false, e.stack); }

// 条約港停泊・松花江結氷（2026-12-23 小段階）回帰
console.log('[条約港・松花江] 条約港停泊と結氷判定回帰');
try {
  const hist = globalThis.SolomonHistorical;
  const tp = globalThis.SolomonStrategicTransport;
  const econ = globalThis.SolomonStrategicEconomy;
  const ai = globalThis.SolomonStrategicAI;
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkState = () => {
    const st = world.createStrategicScenarioState('long_1935_01_01', 'JP');
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = [];
    return st;
  };
  const setWar = (st, a, b) => {
    const k = [a, b].sort().join('-');
    st.historical.diplomacyPairs[k].war = true;
    st.historical.diplomacyPairs[k].alignment = 'hostile';
  };
  // 定義: 条約港14港のみ・初期配備2艦隊が停泊可・海洋艦のみ不可・交戦で失効
  {
    const st = mkState();
    const shanghai = byIdOf(st).get('shanghai');
    const jp3 = st.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
    const usY = st.fleets.find((f) => f.id === 'us_1935_yangtze');
    const oceanOnly = { ...jp3, ships: jp3.ships.filter((sh) => !api.fleetRiverineShips({ ships: [sh] }).length) };
    const nonTreaty = ['qingdao', 'lianyungang', 'zhanjiang', 'sanya', 'xiangyang']
      .map((id) => byIdOf(st).get(id)).filter(Boolean);
    const before = api.canFleetTreatyDock(st, jp3, shanghai) && api.canFleetTreatyDock(st, usY, shanghai)
      && jp3.dockedBaseId === 'shanghai' && usY.dockedBaseId === 'shanghai'
      && shanghai.owner === 'CN'
      && api.TREATY_PORT_IDS.length === 14
      && api.TREATY_PORT_IDS.every((id) => { const b = byIdOf(st).get(id); return b && b.owner === 'CN' && (b.portLv || 0) >= 1; })
      && nonTreaty.every((b) => !api.isTreatyPortBase(b))
      && !api.canFleetTreatyDock(st, oceanOnly, shanghai);
    setWar(st, 'JP', 'CN');
    check('条約港: 定義14港・初期2艦隊停泊可・海洋艦のみ不可・交戦で失効',
      before && !api.canFleetTreatyDock(st, jp3, shanghai) && api.canFleetTreatyDock(st, usY, shanghai));
  }
  // 最低限の補給: 燃料半分・弾薬50%・真水回復・揚陸艇補充なし
  {
    const st = mkState();
    const shanghai = byIdOf(st).get('shanghai');
    ['heavyOil', 'diesel', 'avgas', 'ammo', 'water', 'food', 'coal'].forEach((k) => { shanghai[k] = 99999; });
    const jp3 = st.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
    jp3.fuel = 0; jp3.ammoPct = 0; jp3.waterPct = 0;
    jp3.ships[0].landingCraftLost = 3;
    const r = api.resupplyFleetAtBase(jp3, shanghai, 99, st);
    check('条約港: 最低限の補給は燃料半分・弾薬50%までで揚陸艇は補充されない',
      r.ok && r.treaty && jp3.fuel <= Math.floor(jp3.maxFuel / 2) && jp3.ammoPct === 50
      && jp3.waterPct === 100 && jp3.ships[0].landingCraftLost === 3,
      JSON.stringify({ r, fuel: jp3.fuel, maxFuel: jp3.maxFuel, ammo: jp3.ammoPct }));
  }
  // ターン処理: 平時は停泊維持、交戦開始で失効しログ・AI帰投判定へ
  {
    const st = mkState();
    econ.processStrategicTurn(st);
    const jp3 = st.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
    const usY = st.fleets.find((f) => f.id === 'us_1935_yangtze');
    const kept = jp3.dockedBaseId === 'shanghai' && usY.dockedBaseId === 'shanghai';
    setWar(st, 'JP', 'CN');
    const res = econ.processStrategicTurn(st);
    ai.runAiFleetOperations(st, 'JP', { priorityZones: [] }, true, 1937, 8);
    // 勢多型（沿岸上限150nm）を含む混成艦隊は上海から沿岸連鎖で帰投
    // できないため、AIは直線で進まず待機＋再試行間隔に入る（艦隊分離は
    // 河川港第3段階）。失効・ログ・帰投判定へ戻ること自体を検証する。
    check('条約港: 平時停泊維持・交戦で失効し失効ログと帰投判定へ戻る',
      kept && jp3.dockedBaseId !== 'shanghai' && usY.dockedBaseId === 'shanghai'
      && (res.logs || []).some((l) => l.includes('条約港停泊の失効'))
      && (jp3.dockedBaseId || (jp3.waypoints || []).length > 0
        || jp3.aiRiverineHomeRetryTurn !== undefined),
      JSON.stringify({ kept, dock: jp3.dockedBaseId, wp: jp3.waypoints,
        retry: jp3.aiRiverineHomeRetryTurn }));
  }
  // 禁止経路: 修理・積載・揚陸・定期輸送宛先
  {
    const st = mkState();
    const shanghai = byIdOf(st).get('shanghai');
    ['iron', 'cement', 'ammo', 'food', 'water'].forEach((k) => { shanghai[k] = 99999; });
    shanghai.portLv = Math.max(3, shanghai.portLv || 0);
    const jp3 = st.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
    const ship = jp3.ships[0];
    ship.parts = (ship.parts || []).map((pt) => ({ ...pt, hp: Math.floor((pt.maxHp || 100) * 0.5) }));
    const repair = econ.startShipRepair(ship, shanghai, st);
    const load = api.loadCargoAndTroopsToFleet(jp3, shanghai, { ammo: 10 }, []);
    const unload = api.unloadFleetCargoToBase(jp3, shanghai, 99);
    const tpFleet = { id: 'tp_treaty', name: 'tp', short: 'tp', owner: 'JP', type: 'TP',
      lat: byIdOf(st).get('sasebo').lat, lon: byIdOf(st).get('sasebo').lon, dockedBaseId: 'sasebo',
      fuel: 2000, maxFuel: 2000, ships: [{ name: '輸送船', classKey: 'jp_requisitioned_tp', mods: [] }] };
    st.fleets.push(tpFleet);
    const convoy = tp.createAutoConvoyRoute(st, { fleetId: tpFleet.id, fromBaseId: 'sasebo',
      toBaseId: 'shanghai', outboundResources: ['ammo'] });
    check('条約港: 修理・積載・揚陸・定期輸送宛先は認められない',
      repair.ok === false && /条約港/.test(repair.reason || '')
      && load.ok === false && unload.ok === false && convoy.ok === false,
      JSON.stringify({ repair: repair.reason, load: load.reason, unload: unload.reason, convoy: convoy.reason }));
  }
  // セーブ読込後も条件を満たせば停泊維持
  {
    const st = mkState();
    const back = econ.importStrategicSaveData(econ.exportStrategicSaveData(st));
    const jp3 = back.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
    check('条約港: セーブ読込後も上海停泊を維持できる',
      jp3.dockedBaseId === 'shanghai'
      && api.canFleetTreatyDock(back, jp3, back.bases.find((b) => b.id === 'shanghai')));
  }
  // 松花江結氷: 水系名判定で冬期通過率低下・艦隊圧ゼロ・原因表示
  {
    const mkSonghua = (month, withFleet) => {
      const st = mkState();
      st.eraYear = 1938; st.eraMonth = month;
      setWar(st, 'SU', 'JP');
      ['jiamusi', 'harbin', 'khabarovsk'].forEach((id) => { byIdOf(st).get(id).owner = 'SU'; });
      const khab = byIdOf(st).get('khabarovsk');
      khab.riverPort = false; khab.tier = 1; khab.portLv = 5;
      const keep = new Set(['harbin|jiamusi', 'jiamusi|khabarovsk']);
      st.bases.forEach((b) => {
        b.airbaseLv = 0; b.airUnits = {}; b.groundUnits = []; b.fortLevel = 0;
        b.routes = (b.routes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
        b.landRoutes = (b.landRoutes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
      });
      st.fleets = [];
      if (withFleet) {
        const j = byIdOf(st).get('jiamusi'), h = byIdOf(st).get('harbin');
        st.fleets = [{ id: 'jp_pb_songhua', owner: 'JP', mission: 'patrol',
          lat: (j.lat + h.lat) / 2, lon: (j.lon + h.lon) / 2, dockedBaseId: null,
          ships: Array.from({ length: 4 }, (_, i) => ({ name: `砲艦${i}`, classKey: 'seta_gunboat' })) }];
      }
      return st;
    };
    const summer = hist.supplyArrivalRate(mkSonghua(8, false), 'SU', 'harbin');
    const summerFleet = hist.supplyArrivalRate(mkSonghua(8, true), 'SU', 'harbin');
    const winterSt = mkSonghua(1, false);
    const winter = hist.supplyArrivalRate(winterSt, 'SU', 'harbin');
    const winterFleet = hist.supplyArrivalRate(mkSonghua(1, true), 'SU', 'harbin');
    const cause = hist.seaSupplyArrival(winterSt, 'SU').byBase.harbin?.bottleneck?.cause || '';
    check('松花江: 結氷期は通過率が落ち艦隊圧ゼロで原因に結氷期が出る',
      winter < summer * 0.5 && Math.abs(winterFleet - winter) < 0.001
      && summerFleet < summer && /結氷期/.test(cause),
      JSON.stringify({ summer, summerFleet, winter, winterFleet, cause }));
  }
  // 海峡連絡船は凍らない（青函・稚泊）
  {
    const rate = (month, srcId, dstId) => {
      const st = mkState();
      st.eraYear = 1943; st.eraMonth = month;
      setWar(st, 'JP', 'US');
      const src = byIdOf(st).get(srcId);
      src.owner = 'JP'; src.tier = 1; src.portLv = 5; src.riverPort = false;
      byIdOf(st).get(dstId).owner = 'JP';
      const keep = new Set([[srcId, dstId].sort().join('|')]);
      st.bases.forEach((b) => {
        b.airbaseLv = 0; b.airUnits = {}; b.groundUnits = []; b.fortLevel = 0;
        b.routes = (b.routes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
        b.landRoutes = (b.landRoutes || []).filter((r) => keep.has([b.id, r.to].sort().join('|')));
      });
      st.fleets = [];
      return hist.supplyArrivalRate(st, 'JP', dstId);
    };
    const seikan = [rate(8, 'aomori', 'hakodate'), rate(1, 'aomori', 'hakodate')];
    const chihaku = [rate(8, 'ominato', 'toyohara'), rate(1, 'ominato', 'toyohara')];
    check('松花江: 青函・稚泊連絡船は冬期でも結氷扱いにならない',
      Math.abs(seikan[0] - seikan[1]) < 0.001 && Math.abs(chihaku[0] - chihaku[1]) < 0.001
      && seikan[1] > 0.5 && chihaku[1] > 0.5,
      JSON.stringify({ seikan, chihaku }));
  }
  // 表示・情報公開: 艦隊詳細文面・造船/積載モーダル遮断・wiki説明
  {
    const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
    check('条約港: 詳細表示・モーダル遮断・wiki説明が揃っている',
      appSrc.includes('条約港停泊中') && appSrc.includes('canFleetTreatyDock')
      && modalSrc.includes('条約港停泊中でも造船・修理の対象にはしない')
      && modalSrc.includes('非友好港の備蓄正確値も表示しない')
      && wikiSrc.includes('条約港停泊') && wikiSrc.includes('松花江は結氷期'));
  }
} catch (e) { check('条約港・松花江回帰', false, e.stack); }

// 河川艦艇の現地配備方式（2026-12-23）回帰:
// 区分（kit/coastal/local/rail）・沿岸上限の艦隊内最小値・配備先候補と
// 条約港失効・起工時の組立増分・完成時振替/工廠待機・英国本土枠接続・図鑑。
console.log('[河川艦艇現地配備] 区分・配備先・完成時処理回帰');
try {
  const ships = globalThis.SolomonShips;
  const ai = globalThis.SolomonStrategicAI;
  const hist = globalThis.SolomonHistorical;
  const mkState = () => { const st = world.createStrategicScenarioState('long_1935_01_01', 'JP'); hist.ensureHistoricalSystems(st); return st; };
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const rich = (b) => { ['iron', 'heavyOil', 'ammo', 'cement'].forEach((k) => { b[k] = 99999; }); return b; };
  const riverClasses = Object.entries(ships.SHIP_CLASSES).filter(([, sc]) => sc.riverine);
  const byMode = (m) => riverClasses.filter(([, sc]) => sc.riverDeploy === m).map(([k]) => k).sort();
  check('現地配備: 全21艦級に区分と沿岸上限があり伏見型・インセクト級は沿岸自力',
    riverClasses.length === 21
    && riverClasses.every(([, sc]) => ['kit', 'coastal', 'local', 'rail'].includes(sc.riverDeploy)
      && sc.coastalMaxNm >= 100 && sc.coastalMaxNm <= 450)
    && JSON.stringify(byMode('kit')) === JSON.stringify(['argus_gunboat', 'doudart_gunboat',
      'guam_gunboat', 'luzon_gunboat', 'panay_gunboat', 'seta_gunboat', 'shkval_monitor',
      'uk_falcon_gunboat'].sort())
    && JSON.stringify(byMode('coastal')) === JSON.stringify(['ataka_gunboat', 'fushimi_gunboat',
      'francis_garnier_gunboat', 'uji_gunboat', 'uk_dragonfly_gunboat',
      'uk_insect_gunboat'].sort())
    && byMode('local').length === 6 && JSON.stringify(byMode('rail')) === JSON.stringify(['bka1124_gunboat'])
    && ships.SHIP_CLASSES.seta_gunboat.coastalMaxNm === 150
    && ships.SHIP_CLASSES.ataka_gunboat.coastalMaxNm === 450
    && ships.SHIP_CLASSES.uk_insect_gunboat.coastalMaxNm === 300,
    JSON.stringify(riverClasses.map(([k, sc]) => [k, sc.riverDeploy, sc.coastalMaxNm])));
  check('現地配備: 中国6艦級は現地専用で新規建造不可、組立増分はkit+20〜45日/+10〜20%・rail+15日/+5%',
    byMode('local').every((k) => !ships.SHIP_CLASSES[k].build
      && api.riverDeployQuote(k).canDeploy === false)
    && byMode('kit').every((k) => { const q = api.riverDeployQuote(k);
      return q.requiresDeploy && q.extraDays >= 20 && q.extraDays <= 45
        && q.costMul >= 1.10 && q.costMul <= 1.20; })
    && api.riverDeployQuote('bka1124_gunboat').extraDays === 15
    && api.riverDeployQuote('bka1124_gunboat').costMul === 1.05
    && api.riverDeployQuote('ataka_gunboat').requiresDeploy === false);
  // 沿岸上限は艦隊内最小値。kit150nmでは香港→マニラ級ホップ不可、
  // 安宅型450nmでは沿岸辺可。混成では小さい方に引きずられる。
  {
    const st = mkState();
    const edge = (nm, kind = 'sea') => ({ to: 'x', kind, nm });
    const fleetOf = (keys) => ({ owner: 'JP', ships: keys.map((c) => ({ name: c, classKey: c })) });
    const hk = byIdOf(st).get('hong_kong'), manila = byIdOf(st).get('manila');
    const setaAtHk = { ...fleetOf(['seta_gunboat']), lat: hk.lat, lon: hk.lon, dockedBaseId: 'hong_kong' };
    check('現地配備: 沿岸上限は艦隊内最小値で辺判定し勢多型は香港→マニラ不可・安宅型は450nm辺可',
      api.fleetCoastalMaxNm(fleetOf(['ataka_gunboat', 'seta_gunboat'])) === 150
      && api.fleetCoastalMaxNm(fleetOf(['mutsuki_dd'])) === null
      && !api.canFleetUseRouteEdge(fleetOf(['seta_gunboat']), edge(200))
      && api.canFleetUseRouteEdge(fleetOf(['seta_gunboat']), edge(150))
      && api.canFleetUseRouteEdge(fleetOf(['ataka_gunboat']), edge(450))
      && !api.canFleetUseRouteEdge(fleetOf(['ataka_gunboat']), edge(451))
      && api.canFleetUseRouteEdge(fleetOf(['seta_gunboat']), edge(900, 'river'))
      && !api.planFleetRouteToBase(st, setaAtHk, manila).ok);
  }
  // 配備先候補: 平時は条約港上海が入り、交戦で消える。自軍河川港が優先。
  {
    const st = mkState();
    const kure = byIdOf(st).get('kure');
    const cands = api.riverDeployCandidates(st, 'JP', 'seta_gunboat', kure);
    const pair = ['CN', 'JP'].sort().join('-');
    st.historical.diplomacyPairs[pair].war = true;
    st.historical.diplomacyPairs[pair].alignment = 'hostile';
    const warCands = api.riverDeployCandidates(st, 'JP', 'seta_gunboat', kure);
    const st2 = mkState();
    byIdOf(st2).get('wuhan').owner = 'JP';
    const cands2 = api.riverDeployCandidates(st2, 'JP', 'seta_gunboat', byIdOf(st2).get('kure'));
    check('現地配備: 候補に平時の条約港上海が入り交戦で消え既定は工廠に近い上海になる',
      cands.some((c) => c.baseId === 'shanghai' && c.kind === 'treaty')
      && !warCands.some((c) => c.kind === 'treaty')
      && cands2.some((c) => c.baseId === 'wuhan' && c.kind === 'friendly')
      && cands[0]?.baseId === 'shanghai' && warCands.every((c) => c.kind === 'friendly')
      && !cands.some((c) => ['chongqing', 'tianjin', 'nanjing'].includes(c.baseId)),
      JSON.stringify({ cands: cands.map((c) => c.baseId), war: warCands.map((c) => c.baseId),
        first2: cands2[0]?.baseId }));
  }
  // 起工: kitは配備先・組立日数・費用増分がジョブに入る。沿岸自力は
  // 工廠就役が既定で、現地組立も選べる。候補なし・localは起工不可。
  {
    const st = mkState(); st.eraYear = 1936;
    const kure = rich(byIdOf(st).get('kure'));
    const q = api.riverDeployQuote('seta_gunboat');
    const r = api.startShipConstruction(st, kure, 'seta_gunboat', '', 'JP',
      { riverDeployBaseId: 'shanghai', riverDeployMode: 'deploy' });
    const baseDays = ships.SHIP_CLASSES.seta_gunboat.build.buildDays;
    st.eraYear = 1941; // 宇治型（1940年解禁・沿岸自力）で工廠就役を確かめる
    const rCoast = api.startShipConstruction(st, kure, 'uji_gunboat', '', 'JP');
    const rCoastDeploy = api.startShipConstruction(st, kure, 'uji_gunboat', '', 'JP',
      { riverDeployBaseId: 'shanghai', riverDeployMode: 'deploy' });
    const rBad = api.startShipConstruction(st, kure, 'seta_gunboat', '', 'JP',
      { riverDeployBaseId: 'tokyo', riverDeployMode: 'deploy' });
    check('現地配備: kit起工で配備先・組立日数・費用増分が入り沿岸自力は工廠就役既定/現地組立選択可',
      r.ok && r.job.riverDeployBaseId === 'shanghai' && r.job.riverDeployMode === 'kit'
      && r.job.riverDeployExtraDays === q.extraDays && r.job.daysLeft > baseDays
      && rCoast.ok && !rCoast.job.riverDeployBaseId
      && rCoastDeploy.ok && rCoastDeploy.job.riverDeployBaseId === 'shanghai'
      && rBad.ok === false,
      JSON.stringify({ r: r.reason, days: r.job?.daysLeft, baseDays,
        coast: rCoast.reason, bad: rBad.reason }));
  }
  // 完成時: 指定先が交戦で無効なら自軍河川港へ振替、無ければ工廠待機。
  {
    const mkJob = (st, name) => ({ id: `river_${name}`, baseId: 'kure', owner: 'JP',
      classKey: 'seta_gunboat', shipName: name, daysLeft: 1, totalDays: 60,
      paidCost: { iron: 0, cement: 0, ammo: 0, heavyOil: 0 },
      riverDeployBaseId: 'shanghai', riverDeployMode: 'kit' });
    const st = mkState();
    byIdOf(st).get('wuhan').owner = 'JP';
    const pair = ['CN', 'JP'].sort().join('-');
    st.historical.diplomacyPairs[pair].war = true;
    st.historical.diplomacyPairs[pair].alignment = 'hostile';
    st.buildQueue.push(mkJob(st, '振替勢多'));
    api.processStrategicTurn(st);
    const diverted = st.fleets.some((f) => f.dockedBaseId !== 'shanghai'
      && byIdOf(st).get(f.dockedBaseId)?.riverPort
      && (f.ships || []).some((sh) => sh.name === '振替勢多' && !sh.sunk));
    const stWait = mkState();
    // 同盟（満州国）の河川港も使えない状態にして工廠待機を確かめる
    stWait.bases.forEach((b) => { if (b.riverPort) b.owner = 'CN'; });
    stWait.historical.diplomacyPairs[pair].war = true;
    stWait.historical.diplomacyPairs[pair].alignment = 'hostile';
    stWait.buildQueue.push(mkJob(stWait, '待機勢多'));
    api.processStrategicTurn(stWait);
    const waiting = stWait.buildQueue.find((j) => j.shipName === '待機勢多');
    const stranded = stWait.fleets.some((f) => (f.ships || []).some((sh) => sh.name === '待機勢多'));
    check('現地配備: 完成時に指定先無効なら自軍河川港へ振替、無ければ工廠待機で座礁しない',
      diverted && waiting && waiting.waitingRiverDeploy === true && !stranded,
      JSON.stringify({ diverted, waiting: waiting && waiting.daysLeft, stranded }));
  }
  // 旧ジョブ（配備先なし）は最寄り自動配備へフォールバックする。
  {
    const st = mkState();
    byIdOf(st).get('wuhan').owner = 'JP';
    st.buildQueue.push({ id: 'river_legacy', baseId: 'kure', owner: 'JP',
      classKey: 'seta_gunboat', shipName: '旧勢多', daysLeft: 1, totalDays: 60,
      paidCost: { iron: 0, cement: 0, ammo: 0, heavyOil: 0 } });
    api.processStrategicTurn(st);
    check('現地配備: 配備先の無い旧ジョブは最寄りの自軍・同盟河川港へ自動配備される',
      st.fleets.some((f) => byIdOf(st).get(f.dockedBaseId)?.riverPort
        && (f.ships || []).some((sh) => sh.name === '旧勢多' && !sh.sunk)));
  }
  // 英国本土枠: 配備先指定が有効な場合だけ河川艦艇を発注でき、
  // 到着時に配備先へ就役する。指定なしは従来どおり現地建造扱い。
  {
    const st = mkState();
    const entry = { classKey: 'uk_insect_gunboat' };
    const noDest = ai.startUkOffmapJob(st, 'ship', entry);
    const withDest = ai.startUkOffmapJob(st, 'ship', entry, { riverDeployBaseId: 'hong_kong' });
    if (withDest.ok) {
      withDest.job.phase = 'transit'; withDest.job.daysLeft = 1;
      ai.processUkOffmap(st, [], 3);
    }
    check('現地配備: 英国本土枠は配備先指定時のみ河川艦艇を発注でき香港へ就役する',
      noDest.ok === false && withDest.ok
      && withDest.job.riverDeployBaseId === 'hong_kong'
      && st.fleets.some((f) => f.owner === 'UK' && f.dockedBaseId === 'hong_kong'
        && (f.ships || []).some((sh) => sh.classKey === 'uk_insect_gunboat' && !sh.sunk)),
      JSON.stringify({ noDest: noDest.reason, withDest: withDest.reason }));
  }
  // 図鑑表示と建造UIの配備先選択、AI造船の河川艦艇解禁（3bで需要・上限付き）。
  {
    const enc = globalThis.SolomonWeaponEncyclopedia;
    const seta = enc.collectEntries().find((e) => e.key === 'seta_gunboat');
    const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    const aiSrc = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
    check('現地配備: 図鑑に配備方式・沿岸上限が出て建造UIに配備先選択がありAI造船は需要・上限付きで河川艦艇を建造する',
      enc.detailHtml(seta).includes('分解輸送・現地組立')
      && enc.detailHtml(seta).includes('150海里')
      && modalSrc.includes('data-river-deploy') && modalSrc.includes('riverDeployCandidates')
      && aiSrc.includes('riverineTarget') && aiSrc.includes('riverDeployCandidates'));
    // AI造船の実挙動は河川港3b節で検証する
  }

  // 監査2026-12-23回帰: 無料現地配備・海図タップ連鎖・方式別候補・
  // 地上戦闘中候補・沿岸自力の工廠復帰・英国本土枠正規化。
  {
    const st = mkState(); st.eraYear = 1936;
    const bombay = rich(byIdOf(st).get('bombay'));
    const yardTry = api.startShipConstruction(st, bombay, 'uk_insect_gunboat', '', 'UK');
    const deployTry = api.startShipConstruction(st, bombay, 'uk_insect_gunboat', '', 'UK',
      { riverDeployBaseId: 'rangoon', riverDeployMode: 'deploy' });
    const railCands = api.riverDeployCandidates(st, 'SU', 'bka1124_gunboat', byIdOf(st).get('vladivostok'));
    const battleSt = mkState();
    const wuhan = byIdOf(battleSt).get('wuhan');
    wuhan.owner = 'JP'; wuhan.groundBattle = { active: true };
    const battleCands = api.riverDeployCandidates(battleSt, 'JP', 'seta_gunboat', byIdOf(battleSt).get('kure'));
    check('現地配備監査: 回航不可工廠の工廠就役は不可で配備先選択必須、rail候補は友好河川港のみ、戦闘中拠点は候補外',
      yardTry.ok === false && deployTry.ok && deployTry.job.riverDeployChoice === 'deploy'
      && railCands.length > 0 && railCands.every((c) => c.kind === 'friendly' && c.base.riverPort)
      && !railCands.some((c) => ['shanghai', 'chongqing'].includes(c.baseId))
      && !battleCands.some((c) => c.baseId === 'wuhan'),
      JSON.stringify({ yard: yardTry.reason, deploy: deployTry.reason,
        rail: railCands.map((c) => c.baseId) }));
  }
  {
    const st = mkState();
    const shanghai = byIdOf(st).get('shanghai');
    const fleet = { owner: 'JP', lat: shanghai.lat, lon: shanghai.lon, dockedBaseId: 'shanghai',
      waypoints: [], ships: [{ name: '勢多', classKey: 'seta_gunboat' }] };
    const mid1 = [shanghai.lat + 1.2, shanghai.lon + 1.8];
    const mid2 = [shanghai.lat + 2.4, shanghai.lon + 3.6];
    const tap1 = api.riverineSeaTapCheck(st, fleet, mid1);
    fleet.waypoints = [mid1]; fleet.dockedBaseId = null;
    const tap2 = api.riverineSeaTapCheck(st, fleet, mid2);
    check('現地配備監査: 海図タップ連鎖は寄港圏からの累積で上限を超えると不可',
      tap1.ok && !tap2.ok && tap2.cumulative > 150,
      JSON.stringify({ tap1, tap2 }));
  }
  {
    const st = mkState();
    const pair = ['CN', 'JP'].sort().join('-');
    st.historical.diplomacyPairs[pair].war = true;
    st.historical.diplomacyPairs[pair].alignment = 'hostile';
    st.bases.forEach((b) => { if ((b.riverPort || ['hong_kong', 'haiphong', 'rangoon'].includes(b.id)) && b.owner !== 'CN') b.owner = 'CN'; });
    st.buildQueue.push({ id: 'river_coastal_fallback', baseId: 'kure', owner: 'JP',
      classKey: 'uji_gunboat', shipName: '復帰安宅', daysLeft: 1, totalDays: 90,
      paidCost: { iron: 0, cement: 0, ammo: 0, heavyOil: 0 },
      riverDeployBaseId: 'shanghai', riverDeployMode: 'coastal', riverDeployChoice: 'deploy' });
    api.processStrategicTurn(st);
    check('現地配備監査: 沿岸自力艦は配備先失効時に工廠就役へ戻り待機しない',
      st.fleets.some((f) => (f.ships || []).some((sh) => sh.name === '復帰安宅' && !sh.sunk))
      && !st.buildQueue.some((j) => j.shipName === '復帰安宅'));
  }
  {
    const st = mkState();
    st.ukOffmap = { queue: [
      { id: 'uk_bad1', kind: 'ship', classKey: 'kent_ca', phase: 'transit', daysLeft: 1,
        totalDays: 10, lotSize: 1, riverDeployBaseId: 'hong_kong', riverDeployMode: 'coastal' },
      { id: 'uk_bad2', kind: 'ship', classKey: 'uk_insect_gunboat', phase: 'transit', daysLeft: 1,
        totalDays: 10, lotSize: 1, riverDeployBaseId: 'no_such_base', riverDeployMode: 'kit' },
    ] };
    ai.processUkOffmap(st, [], 3);
    const q = st.ukOffmap.queue;
    check('現地配備監査: 英国本土枠は非河川艦の配備先を落とし消えた配備先は振替・待機へ回す',
      !q.some((j) => j.id === 'uk_bad1' && j.riverDeployBaseId)
      && (st.fleets.some((f) => (f.ships || []).some((sh) => sh.classKey === 'uk_insect_gunboat' && !sh.sunk))
        || q.some((j) => j.id === 'uk_bad2' && j.waitingPort)),
      JSON.stringify(q.map((j) => [j.id, j.riverDeployBaseId, j.riverDeployMissing, j.waitingPort])));
  }
} catch (e) { check('河川艦艇現地配備回帰', false, e.stack); }

// 河川港第3段階3a AI艦隊分離（2026-12-23）回帰:
// AI混成艦隊はAIターン冒頭（侵攻前）に二分割され海洋艦が解放される。
// 条約港では河川側だけ停泊継続・海洋艦は出港帰投。プレイヤーは対象外。
console.log('[河川港3a] AI艦隊分離回帰');
try {
  const ai = globalThis.SolomonStrategicAI;
  const hist = globalThis.SolomonHistorical;
  const mkState = (player = 'JP') => {
    const st = world.createStrategicScenarioState('long_1935_01_01', player);
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = [];
    return st;
  };
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const riverShipsOf = (f) => api.fleetRiverineShips(f).map((sh) => sh.name);
  // 初期混成4艦隊（民国第一・第二、英支那、仏印）がAIターンで分離され、
  // プレイヤー（日本第三艦隊）と純河川（米揚子江哨戒隊）は分かれない
  {
    const st = mkState('JP');
    ai.processStrategicAITurn(st, []);
    const oceanOf = (id) => st.fleets.find((f) => f.id === id);
    const riverOf = (id) => st.fleets.find((f) => f.id.startsWith(`${id}_river_`));
    const mixedIds = ['cn_1935_1st_fleet', 'cn_1935_2nd_fleet', 'uk_1935_china_station', 'fr_1935_indochina'];
    check('河川港3a: 初期混成AI艦隊がAIターンで分離され海洋艦が解放される',
      mixedIds.every((id) => {
        const ocean = oceanOf(id), river = riverOf(id);
        return ocean && river && !ai.fleetHasRiverineShips(ocean)
          && river.ships.every((sh) => api.fleetRiverineShips({ ships: [sh] }).length)
          && river.dockedBaseId === ocean.dockedBaseId;
      })
      && oceanOf('uk_1935_china_station').ships.some((sh) => sh.name === 'ハーミーズ')
      && riverShipsOf(riverOf('uk_1935_china_station')).length === 3,
      st.fleets.filter((f) => mixedIds.some((id) => f.id.startsWith(id)))
        .map((f) => `${f.id}:${f.ships.map((s) => s.name).join('/')}`).join(' | '));
    const jp3 = oceanOf('jp_1935_3rd_fleet');
    check('河川港3a: プレイヤー艦隊と純河川艦隊は自動分離されない',
      jp3 && ai.fleetHasRiverineShips(jp3) && !riverOf('jp_1935_3rd_fleet')
      && oceanOf('us_1935_yangtze') && !riverOf('us_1935_yangtze'));
  }
  // 条約港停泊（上海・日本第三艦隊がAIの場合）: 河川側は停泊継続、
  // 海洋艦は停泊を引き継がず帰投航路を持つ。燃料合計・再試行印・
  // mission/stance/intelの引き継ぎも確認する
  {
    const st = mkState('CN');
    const jp3 = st.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
    jp3.mission = 'patrol'; jp3.stance = 'cautious'; jp3.aiRiverineHomeRetryTurn = 99;
    const fuelBefore = jp3.fuel, maxFuelBefore = jp3.maxFuel;
    const res = ai.runAiRiverineFleetSeparation(st, 'JP', []);
    const river = res[0]?.riverineFleet;
    const last = jp3.waypoints[jp3.waypoints.length - 1];
    const homeNearLast = last && st.bases.some((b) => b.owner === 'JP' && !b.riverPort
      && api.calcNauticalMiles(last[0], last[1], b.lat, b.lon) <= 60);
    check('河川港3a: 条約港では河川側が停泊継続し海洋艦は出港・帰投する',
      res.length === 1 && river && river.dockedBaseId === 'shanghai'
      && riverShipsOf(river).join('・') === '安宅・勢多'
      && !jp3.dockedBaseId && !ai.fleetHasRiverineShips(jp3)
      && last && homeNearLast
      && api.canFleetTreatyDock(st, river, byIdOf(st).get('shanghai')),
      `riverDock=${river?.dockedBaseId} oceanDock=${jp3.dockedBaseId} last=${JSON.stringify(last)}`);
    check('河川港3a: 燃料は隻数比按分で合計保存、再試行印は消えmission/stance/intelを引き継ぐ',
      jp3.fuel + river.fuel === fuelBefore && jp3.maxFuel + river.maxFuel === maxFuelBefore
      && jp3.aiRiverineHomeRetryTurn === undefined && river.aiRiverineHomeRetryTurn === undefined
      && river.mission === 'patrol' && river.stance === 'cautious'
      && river.strategicZoneId === jp3.strategicZoneId
      && river.intel && river.intel !== jp3.intel
      && river.ammoPct === jp3.ammoPct && river.waterPct === jp3.waterPct);
  }
  // 洋上・侵攻中: 海洋艦が作戦・積載・waypointを保持し、河川側は空荷で再計画待ち
  {
    const st = mkState('JP');
    const hk = byIdOf(st).get('hong_kong');
    const mixed = { id: 'mixed_inv', owner: 'UK', type: 'TP', short: '混成侵攻隊', name: '混成侵攻隊',
      lat: hk.lat, lon: hk.lon, dockedBaseId: null, waypoints: [[10, 110]], fuel: 800, maxFuel: 1000,
      ammoPct: 70, waterPct: 60, baseFuelPerHour: 12, mission: 'escort', stance: 'aggressive',
      aiInvasionTargetId: 'manila',
      aiInvasion: { targetId: 'manila', phase: 'sail', prepTurnsLeft: 0, launchedTurn: 1, landedOnce: false },
      cargoLoad: { ammo: 100 }, equipmentCargo: { aircraft: {}, weapons: { type38_rifle: 2 } },
      troopLoad: [{ id: 't1', name: 't', owner: 'UK', category: 'infantry', manpower: 500, equipment: {} }],
      ships: [{ name: 'モス', classKey: 'uk_insect_gunboat' }, { name: '輸送船', classKey: 'liberty_tp' },
        { name: '駆逐艦', classKey: 'uk_vw_dd' }, { name: '軽巡', classKey: 'uk_c_class_cl' }] };
    st.fleets = [mixed];
    const res = ai.runAiRiverineFleetSeparation(st, 'UK', []);
    const river = res[0]?.riverineFleet;
    check('河川港3a: 侵攻中は海洋艦が作戦・積載部隊・貨物・機材・waypointを保持する',
      res.length === 1 && mixed.aiInvasionTargetId === 'manila' && mixed.troopLoad.length === 1
      && mixed.cargoLoad.ammo === 100 && mixed.equipmentCargo.weapons.type38_rifle === 2
      && mixed.waypoints.length === 1 && mixed.fuel === 600 && mixed.maxFuel === 750
      && river && river.fuel === 200 && river.maxFuel === 250 && river.ammoPct === 70 && river.waterPct === 60
      && !river.cargoLoad && !river.troopLoad && !river.equipmentCargo && river.waypoints.length === 0
      && river.mission === 'escort' && river.stance === 'aggressive');
  }
  // 後回し条件: 定期輸送船団・海戦判断待ち・戦域離脱中・工事港外の修理中河川艦艇。
  // 同港停泊中の修理は工事継続で分離できる
  {
    const st = mkState('JP');
    const hk = byIdOf(st).get('hong_kong');
    const mkMixed = (id, extra = {}) => ({ id, owner: 'UK', type: 'DD', short: id, name: id,
      lat: hk.lat, lon: hk.lon, dockedBaseId: 'hong_kong', waypoints: [], fuel: 500, maxFuel: 500,
      ammoPct: 100, waterPct: 100, baseFuelPerHour: 8,
      ships: [{ name: `${id}砲艦`, classKey: 'uk_insect_gunboat' }, { name: `${id}駆逐艦`, classKey: 'uk_vw_dd' }], ...extra });
    const convoy = mkMixed('convoy_mixed');
    const encounter = mkMixed('encounter_mixed');
    const withdraw = mkMixed('withdraw_mixed', { withdrawDest: '本土' });
    const repairingAway = mkMixed('repair_away');
    repairingAway.ships[0].repairJob = { daysLeft: 5, totalDays: 5, baseId: 'singapore' };
    const repairingHere = mkMixed('repair_here');
    repairingHere.ships[0].repairJob = { daysLeft: 5, totalDays: 5, baseId: 'hong_kong' };
    st.fleets = [convoy, encounter, withdraw, repairingAway, repairingHere];
    st.autoConvoys = [{ id: 'ac1', fleetId: 'convoy_mixed', active: true }];
    st.pendingEncounters = [{ id: 'enc1', fleetIds: ['encounter_mixed'] }];
    const res = ai.runAiRiverineFleetSeparation(st, 'UK', []);
    check('河川港3a: 船団・海戦判断待ち・離脱中・工事港外修理は後回し、同港修理は工事継続で分離',
      res.length === 1 && res[0].fleet.id === 'repair_here'
      && [convoy, encounter, withdraw, repairingAway].every((f) => ai.fleetHasRiverineShips(f))
      && res[0].riverineFleet.dockedBaseId === 'hong_kong'
      && res[0].riverineFleet.ships[0].repairJob?.baseId === 'hong_kong',
      res.map((r) => r.fleet.id).join(','));
    // プレイヤー陣営を指定しても分離しない
    const stP = mkState('UK');
    stP.fleets = [mkMixed('player_mixed')];
    check('河川港3a: プレイヤー陣営を指定した分離呼び出しでも分かれない',
      ai.runAiRiverineFleetSeparation(stP, 'UK', []).length === 0
      && ai.fleetHasRiverineShips(stP.fleets[0]));
  }
  // プレイヤー向け表示: 分離モーダルの河川艦艇表示と混成合流警告
  {
    const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    const tacModalSrc = fs.readFileSync(path.join(root, 'ui/tactical-modals.js'), 'utf8');
    const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
    check('河川港3a: 分離モーダルに河川艦艇・沿岸上限、合流に混成警告がある',
      modalSrc.includes('河川艦艇・沿岸') && modalSrc.includes('混成艦隊です')
      && tacModalSrc.includes('河川艦艇・沿岸')
      && appSrc.includes('河川艦艇混成') && appSrc.includes('混成艦隊になります')
      && wikiSrc.includes('AI陣営では自動で河川部隊と海洋艦に分けられ'));
  }
} catch (e) { check('河川港3a AI艦隊分離回帰', false, e.stack); }




// 河川港第3段階3b AI遡航封鎖ミッション＋AI造船解禁（2026-12-23）回帰:
// 純河川艦隊が敵河川辺のvia中点へ遡航・滞留して封鎖圧を出し、撤退条件・
// 結氷期除外・防御的封鎖・艦砲射撃・セーブ正規化・造船上限を守る。
console.log('[河川港3b] AI遡航封鎖ミッション回帰');
try {
  const ai = globalThis.SolomonStrategicAI;
  const hist = globalThis.SolomonHistorical;
  const mkState = (player = 'CN') => {
    const st = world.createStrategicScenarioState('long_1935_01_01', player);
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = []; st.pendingEncounters = [];
    return st;
  };
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const edgeOf = (st, x, y) => ai.riverBlockadeEdges(st)
    .find((e) => [e.fromId, e.toId].sort().join('|') === [x, y].sort().join('|'));
  const warJpCn = (st) => hist.setPair(st, 'JP', 'CN',
    { war: true, alignment: 'hostile', relation: -100 });
  // 日本第三艦隊を分離した河川側だけを残した状態（上海・対中交戦）
  const mkJpRiver = () => {
    const st = mkState('CN');
    warJpCn(st);
    const res = ai.runAiRiverineFleetSeparation(st, 'JP', []);
    const fleet = res[0].riverineFleet;
    st.fleets = [fleet];
    fleet.fuel = fleet.maxFuel; fleet.ammoPct = 100;
    return { st, fleet };
  };

  // ミッション開始・遡航経路（via中点が最終waypoint）・通常運用除外
  {
    const { st, fleet } = mkJpRiver();
    const logs = [];
    const launched = ai.runAiRiverBlockade(st, 'JP', 1935, 1, logs);
    const edge = edgeOf(st, 'shanghai', 'nanjing');
    const last = fleet.waypoints[fleet.waypoints.length - 1];
    check('河川港3b: 純河川艦隊が敵河川辺へ遡航封鎖ミッションを開始しvia中点へ向かう',
      launched.length === 1 && fleet.aiRiverBlockade?.phase === 'sail'
      && fleet.aiRiverBlockade.mode === 'offensive'
      && [fleet.aiRiverBlockade.edgeFromId, fleet.aiRiverBlockade.edgeToId].sort().join('|') === 'nanjing|shanghai'
      && !fleet.dockedBaseId && fleet.mission === 'patrol'
      && last && Math.abs(last[0] - edge.mid[0]) < 1e-9 && Math.abs(last[1] - edge.mid[1]) < 1e-9
      && fleet.aiRiverBlockade.untilTurn > st.currentTurn,
      JSON.stringify({ launched: launched.map((x) => [x.mode, x.score]), op: fleet.aiRiverBlockade, last }));
    const wpBefore = JSON.stringify(fleet.waypoints);
    ai.runAiFleetOperations(st, 'JP', { priorityZones: [] }, true, 1935, 1);
    check('河川港3b: ミッション中艦隊は通常運用・分離の対象から外れる',
      JSON.stringify(fleet.waypoints) === wpBefore
      && ai.runAiRiverineFleetSeparation(st, 'JP', []).length === 0
      && fleet.aiRiverBlockade?.phase === 'sail');
    // AIターン統合: 分離→封鎖が同ターンでつながる
    const stTurn = mkState('CN');
    warJpCn(stTurn);
    ai.processStrategicAITurn(stTurn, []);
    check('河川港3b: AIターンで分離後の河川側が同ターンに封鎖へ出撃する',
      stTurn.fleets.some((f) => f.owner === 'JP' && f.aiRiverBlockade
        && f.ships.every((sh) => api.fleetRiverineShips({ ships: [sh] }).length)),
      stTurn.fleets.filter((f) => f.owner === 'JP' && f.aiRiverBlockade).map((f) => f.id).join(','));
  }

  // 滞留で封鎖圧が効く（停泊中は効かず、中点滞留で辺通過率が下がる）
  {
    const { st, fleet } = mkJpRiver();
    const shanghai = byIdOf(st).get('shanghai');
    fleet.dockedBaseId = 'shanghai'; fleet.lat = shanghai.lat; fleet.lon = shanghai.lon;
    const passOf = () => hist.seaSupplyArrival(st, 'CN').edges
      .find((e) => e.kind === 'river'
        && [e.from, e.to].sort().join('|') === 'nanjing|shanghai')?.pass;
    const passDocked = passOf();
    const edge = edgeOf(st, 'shanghai', 'nanjing');
    fleet.dockedBaseId = null; fleet.lat = edge.mid[0]; fleet.lon = edge.mid[1];
    const launched = ai.runAiRiverBlockade(st, 'JP', 1935, 1, []);
    const passBlockade = passOf();
    check('河川港3b: via中点に未停泊・patrolで滞留すると封鎖圧で辺通過率が下がる',
      launched.length === 1 && fleet.aiRiverBlockade?.phase === 'blockade'
      && !fleet.dockedBaseId && fleet.mission === 'patrol' && fleet.waypoints.length === 0
      && passBlockade < passDocked,
      `passDocked=${passDocked} passBlockade=${passBlockade} phase=${fleet.aiRiverBlockade?.phase}`);
  }

  // 撤退条件: 弾薬不足で帰投→帰投先停泊で完了・クールダウン。
  // 燃料不足・停戦・辺両端の自軍化でも帰投へ移る
  {
    const { st, fleet } = mkJpRiver();
    byIdOf(st).get('shanghai').owner = 'JP'; // 帰投先を確保
    const edge = edgeOf(st, 'shanghai', 'nanjing');
    fleet.dockedBaseId = null; fleet.lat = edge.mid[0]; fleet.lon = edge.mid[1];
    ai.runAiRiverBlockade(st, 'JP', 1935, 1, []);
    fleet.ammoPct = 50;
    ai.runAiRiverBlockade(st, 'JP', 1935, 1, []);
    const returning = fleet.aiRiverBlockade?.phase === 'return' && fleet.waypoints.length > 0;
    const shanghai = byIdOf(st).get('shanghai');
    fleet.lat = shanghai.lat; fleet.lon = shanghai.lon; fleet.waypoints = [];
    ai.runAiRiverBlockade(st, 'JP', 1935, 1, []);
    check('河川港3b: 弾薬55%未満で撤退し帰投先停泊で完了・クールダウンが入る',
      returning && !fleet.aiRiverBlockade && fleet.dockedBaseId === 'shanghai'
      && (st.aiRiverBlockadeCooldown?.JP || 0) > st.currentTurn,
      `returning=${returning} dock=${fleet.dockedBaseId} cd=${st.aiRiverBlockadeCooldown?.JP}`);
    // クールダウン中は再出撃しない
    fleet.ammoPct = 100;
    check('河川港3b: クールダウン中は新規ミッションを開始しない',
      ai.runAiRiverBlockade(st, 'JP', 1935, 1, []).length === 0 && !fleet.aiRiverBlockade);

    const retreatCases = [
      ['燃料不足', (s, f) => { f.fuel = f.maxFuel * 0.3; }],
      ['停戦', (s) => hist.setPair(s, 'JP', 'CN', { war: false, alignment: 'neutral', relation: 0 })],
      ['辺両端の自軍化', (s) => { byIdOf(s).get('nanjing').owner = 'JP'; }],
      ['作戦期限', (s, f) => { f.aiRiverBlockade.untilTurn = s.currentTurn; }],
    ];
    const retreatOk = retreatCases.every(([name, mutate]) => {
      const c = mkJpRiver();
      byIdOf(c.st).get('shanghai').owner = 'JP';
      const e = edgeOf(c.st, 'shanghai', 'nanjing');
      c.fleet.dockedBaseId = null; c.fleet.lat = e.mid[0]; c.fleet.lon = e.mid[1];
      ai.runAiRiverBlockade(c.st, 'JP', 1935, 1, []);
      if (!c.fleet.aiRiverBlockade) return false;
      mutate(c.st, c.fleet);
      ai.runAiRiverBlockade(c.st, 'JP', 1935, 1, []);
      return !c.fleet.aiRiverBlockade || c.fleet.aiRiverBlockade.phase === 'return';
    });
    check('河川港3b: 燃料不足・停戦・辺両端の自軍化・期限到達で撤退する', retreatOk);
  }

  // 結氷期対象外＋防御的封鎖（アムール・夏は出撃し冬は出ない。
  // 南京の民国河川部隊が上海陥落後に防御的封鎖へ出る）
  {
    const mkSu = (month) => {
      const st = mkState('JP');
      st.eraMonth = month;
      hist.setPair(st, 'SU', 'MAN', { war: true, alignment: 'hostile', relation: -100 });
      const fleet = st.fleets.find((f) => f.id === 'su_1935_amur');
      st.fleets = [fleet];
      fleet.fuel = fleet.maxFuel; fleet.ammoPct = 100;
      return { st, fleet };
    };
    const winter = mkSu(1);
    const winterLaunched = ai.runAiRiverBlockade(winter.st, 'SU', 1935, 1, []);
    const summer = mkSu(7);
    const summerLaunched = ai.runAiRiverBlockade(summer.st, 'SU', 1935, 7, []);
    check('河川港3b: 結氷期のアムール辺は対象外で、夏は防御的封鎖に出撃する',
      winterLaunched.length === 0 && !winter.fleet.aiRiverBlockade
      && summerLaunched.length === 1 && summer.fleet.aiRiverBlockade?.mode === 'defensive',
      JSON.stringify({ winter: winterLaunched.length,
        summer: summerLaunched.map((x) => [x.edge.fromId, x.edge.toId, x.mode, x.score]) }));

    const st = mkState('JP');
    warJpCn(st);
    const res = ai.runAiRiverineFleetSeparation(st, 'CN', []);
    const fleet = res.map((r) => r.riverineFleet).find((f) => f.dockedBaseId === 'nanjing')
      || res[0].riverineFleet;
    st.fleets = [fleet];
    byIdOf(st).get('shanghai').owner = 'JP';
    fleet.dockedBaseId = 'nanjing';
    const nanjing = byIdOf(st).get('nanjing');
    fleet.lat = nanjing.lat; fleet.lon = nanjing.lon;
    fleet.fuel = fleet.maxFuel; fleet.ammoPct = 100;
    const launched = ai.runAiRiverBlockade(st, 'CN', 1935, 1, []);
    check('河川港3b: 自軍河川港の下流辺への防御的封鎖も同じ仕組みで出撃する',
      launched.length === 1 && fleet.aiRiverBlockade?.mode === 'defensive'
      && [fleet.aiRiverBlockade.edgeFromId, fleet.aiRiverBlockade.edgeToId].sort().join('|') === 'nanjing|shanghai',
      JSON.stringify(launched.map((x) => [x.edge.fromId, x.edge.toId, x.mode, x.score])));
  }

  // 艦砲射撃の任意実行（45nm圏の敵河川港・弾薬消費・間隔）と
  // セーブ互換の正規化（異常値・対象辺消失・混成化の安全な解除）
  {
    const st = mkState('JP');
    st.eraMonth = 7;
    hist.setPair(st, 'SU', 'MAN', { war: true, alignment: 'hostile', relation: -100 });
    const fleet = st.fleets.find((f) => f.id === 'su_1935_amur');
    const edge = edgeOf(st, 'heihe', 'blagoveshchensk');
    fleet.dockedBaseId = null; fleet.lat = edge.mid[0]; fleet.lon = edge.mid[1];
    fleet.waypoints = []; fleet.fuel = fleet.maxFuel; fleet.ammoPct = 100;
    fleet.aiRiverBlockade = { edgeFromId: 'heihe', edgeToId: 'blagoveshchensk', phase: 'blockade' };
    st.fleets = [fleet];
    ai.runAiRiverBlockade(st, 'SU', 1935, 7, []);
    check('河川港3b: 滞留中に45nm圏の敵河川港へ艦砲射撃し弾薬を消費する',
      fleet.aiRiverBlockade?.phase === 'blockade'
      && fleet.aiRiverBlockade.lastBombardTurn === st.currentTurn
      && fleet.ammoPct < 100 && fleet.portOpDoneTurn === st.currentTurn
      && Number.isFinite(fleet.aiRiverBlockade.untilTurn),
      `ammo=${fleet.ammoPct} last=${fleet.aiRiverBlockade?.lastBombardTurn}`);

    const c = mkJpRiver();
    const badEdge = { ...c.fleet, id: 'bad_edge', ships: c.fleet.ships.slice(),
      waypoints: [[0, 0]], aiRiverBlockade: { edgeFromId: 'no_such', edgeToId: 'nanjing', phase: 'sail' } };
    const badPhase = { ...c.fleet, id: 'bad_phase', ships: c.fleet.ships.slice(),
      waypoints: [[0, 0]], aiRiverBlockade: { edgeFromId: 'shanghai', edgeToId: 'nanjing', phase: 'bogus' } };
    const mixed = { ...c.fleet, id: 'mixed_mission',
      ships: [...c.fleet.ships, { name: '駆逐艦', classKey: 'fubuki_dd' }],
      waypoints: [[0, 0]],
      aiRiverBlockade: { edgeFromId: 'shanghai', edgeToId: 'nanjing', phase: 'sail', untilTurn: 'x' } };
    const valid = { ...c.fleet, id: 'valid_mission', ships: c.fleet.ships.slice(),
      dockedBaseId: null, waypoints: [],
      aiRiverBlockade: { edgeFromId: 'nanjing', edgeToId: 'shanghai', phase: 'blockade',
        homeId: 'no_such_base', untilTurn: NaN } };
    const e2 = edgeOf(c.st, 'shanghai', 'nanjing');
    valid.lat = e2.mid[0]; valid.lon = e2.mid[1];
    c.st.fleets = [badEdge, badPhase, mixed, valid];
    c.st.aiRiverBlockadeCooldown = { JP: c.st.currentTurn + 50 }; // 解除直後の再出撃と切り分ける
    ai.runAiRiverBlockade(c.st, 'JP', 1935, 1, []);
    check('河川港3b: セーブ異常値・対象辺消失・混成化は安全に解除し正常分は正規化される',
      !badEdge.aiRiverBlockade && badEdge.waypoints.length === 0
      && !badPhase.aiRiverBlockade && badPhase.waypoints.length === 0
      && !mixed.aiRiverBlockade
      && valid.aiRiverBlockade?.phase === 'blockade'
      && valid.aiRiverBlockade.homeId === null
      && Number.isFinite(valid.aiRiverBlockade.untilTurn)
      && valid.aiRiverBlockade.edgeFromId === e2.fromId);
  }

  // AI造船の河川艦艇解禁: 河川正面がある場合だけ需要・上限の範囲で建造し、
  // kit/railは配備先候補へ現地組立配備する。正面が無ければ建造しない
  {
    const doctrine = { desiredFleetCount: 6,
      shipPriority: ['CV', 'BB', 'CA', 'CL', 'DD', 'DE', 'PB', 'SS', 'TP'] };
    const boostYards = (st, side) => (st.bases || [])
      .filter((b) => b.owner === side && b.isDockyard)
      .forEach((b) => { b.iron = 9000; b.heavyOil = 9000; b.cement = 9000; b.ammo = 9000; b.machineTools = 900; });
    const tpFleet = (side, base) => ({ id: `tp_${side}`, owner: side, type: 'TP',
      short: '輸送隊', name: '輸送隊', lat: base.lat, lon: base.lon, dockedBaseId: base.id,
      waypoints: [], fuel: 1000, maxFuel: 1000, ammoPct: 100, waterPct: 100,
      ships: Array.from({ length: 6 }, (_, i) => ({ name: `輸送船${i}`, classKey: 'liberty_tp' })) });

    // ソ連: 対満交戦・夏。シュクヴァル級（kit）がハバロフスク等へ配備される
    const stSu = mkState('JP');
    stSu.eraYear = 1937; stSu.eraMonth = 7;
    hist.setPair(stSu, 'SU', 'MAN', { war: true, alignment: 'hostile', relation: -100 });
    const amur = stSu.fleets.find((f) => f.id === 'su_1935_amur');
    stSu.fleets = [amur, tpFleet('SU', byIdOf(stSu).get('vladivostok'))];
    stSu.buildQueue = [];
    boostYards(stSu, 'SU');
    ai.runAiShipbuilding(stSu, 'SU', doctrine, true);
    const riverJobs = (stSu.buildQueue || []).filter((q) => q.owner === 'SU'
      && globalThis.SolomonShips.SHIP_CLASSES[q.classKey]?.riverine);
    check('河川港3b: AI造船は河川正面がある場合に河川艦艇を配備先付きで建造する',
      riverJobs.length >= 1
      && riverJobs.every((q) => q.riverDeployBaseId || q.riverDeployChoice === 'yard'),
      JSON.stringify((stSu.buildQueue || []).map((q) => [q.classKey, q.riverDeployBaseId, q.riverDeployChoice])));

    // 上限到達（保有6隻＝目標）では河川艦艇を追加建造しない
    const stCap = mkState('JP');
    stCap.eraYear = 1937; stCap.eraMonth = 7;
    hist.setPair(stCap, 'SU', 'MAN', { war: true, alignment: 'hostile', relation: -100 });
    const amurCap = stCap.fleets.find((f) => f.id === 'su_1935_amur');
    amurCap.ships = Array.from({ length: 6 }, (_, i) => ({ name: `モニター${i}`, classKey: 'shkval_monitor' }));
    stCap.fleets = [amurCap, tpFleet('SU', byIdOf(stCap).get('vladivostok'))];
    stCap.buildQueue = [];
    boostYards(stCap, 'SU');
    ai.runAiShipbuilding(stCap, 'SU', doctrine, true);
    check('河川港3b: 河川艦艇が需要目標に達したらAIは追加建造しない',
      !(stCap.buildQueue || []).some((q) => globalThis.SolomonShips.SHIP_CLASSES[q.classKey]?.riverine),
      JSON.stringify((stCap.buildQueue || []).map((q) => q.classKey)));

    // 河川正面が無い平時の日本は河川艦艇を建造しない
    const stJp = mkState('CN');
    const jp3 = stJp.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
    stJp.fleets = [jp3, tpFleet('JP', byIdOf(stJp).get('kure'))];
    stJp.buildQueue = [];
    boostYards(stJp, 'JP');
    ai.runAiShipbuilding(stJp, 'JP', doctrine, false);
    check('河川港3b: 河川正面が無い陣営は河川艦艇を建造しない',
      !(stJp.buildQueue || []).some((q) => globalThis.SolomonShips.SHIP_CLASSES[q.classKey]?.riverine),
      JSON.stringify((stJp.buildQueue || []).map((q) => q.classKey)));

    const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
    check('河川港3b: wikiにAI河川封鎖とAI河川艦艇建造の説明がある',
      wikiSrc.includes('AI陣営の河川部隊は') && wikiSrc.includes('AIも河川艦艇を新規建造します'));
  }
} catch (e) { check('河川港3b AI遡航封鎖ミッション回帰', false, e.stack); }

// 河川港第3段階3c 河川揚陸・限定版（2026-12-23）回帰:
// 下流河川港の確保（逐次性）・遡航区分全艦適用・受入量港Lv×150名/ターン・
// 水際損害の重さ・AI目標化条件・前線補給の河川港配分・セーブ互換を守る。
console.log('[河川港3c] 河川揚陸・限定版回帰');
try {
  const ai = globalThis.SolomonStrategicAI;
  const hist = globalThis.SolomonHistorical;
  const shipApi = globalThis.SolomonShips;
  const mkState = (player = 'JP') => {
    const st = world.createStrategicScenarioState('long_1935_01_01', player);
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = []; st.pendingEncounters = [];
    hist.setPair(st, 'JP', 'CN', { war: true, alignment: 'hostile', relation: -100 });
    return st;
  };
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkFleet = (id, owner, classes, at, troopsMen = 0) => ({
    id, owner, type: 'TP', short: id, name: id, lat: at.lat, lon: at.lon,
    dockedBaseId: null, waypoints: [], fuel: 1000, maxFuel: 1000,
    ammoPct: 100, waterPct: 100, mission: 'patrol', stance: 'cautious',
    ships: classes.map((c, i) => ({ name: `${c}_${i}`, classKey: c })),
    troopLoad: troopsMen > 0
      ? [{ id: `${id}_unit`, name: '揚陸部隊', owner, category: 'infantry', manpower: troopsMen, orgPct: 100, equipment: {} }]
      : null,
    cargoLoad: { ammo: 100, food: 100 }
  });

  // 下流未確保では揚陸不可（武漢は南京→九江、重慶は宜昌が壁）
  {
    const st = mkState('JP');
    const byId = byIdOf(st);
    const wuhan = byId.get('wuhan'), chongqing = byId.get('chongqing');
    const fleet = mkFleet('river_atk', 'JP', ['mutsuki_dd', 'jp_requisitioned_tp'], wuhan, 1000);
    const chkWuhan = api.riverLandingCheck(st, fleet, wuhan);
    const resWuhan = shipApi.executeAmphibiousLanding(fleet, wuhan, 'day', 10, st.factions, null, st);
    // 南京・九江・武漢を確保しても宜昌が敵なら重慶へは行けない
    ['nanjing', 'jiujiang', 'wuhan'].forEach((id) => { byId.get(id).owner = 'JP'; });
    const upperFleet = mkFleet('river_upper', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], chongqing, 500);
    const chkChongqing = api.riverLandingCheck(st, upperFleet, chongqing);
    check('河川港3c: 下流河川港未確保では河川揚陸できず理由に確保順序が出る',
      !chkWuhan.ok && chkWuhan.reason.includes('南京→九江')
      && !resWuhan.ok && resWuhan.reason.includes('下流河川港')
      && !chkChongqing.ok && chkChongqing.reason.includes('宜昌'),
      `${chkWuhan.reason} / ${chkChongqing.reason}`);
    check('河川港3c: 下流連鎖は南京→九江→武漢→宜昌→重慶の順で定義される',
      api.riverDownstreamChain(chongqing, st.bases).map((b) => b.id).join(',')
        === 'yichang,wuhan,jiujiang,nanjing'
      && api.riverDownstreamChain(byId.get('nanjing'), st.bases).length === 0
      && api.riverDownstreamChain(byId.get('kalewa'), st.bases).map((b) => b.id).join(',')
        === 'yenangyaung'
      && api.riverDownstreamChain(byId.get('heihe'), st.bases).map((b) => b.id).join(',')
        === 'khabarovsk,komsomolsk');
  }

  // 確保済みでは揚陸可・受入量は港Lv×150名/ターンで共有上限になる
  {
    const st = mkState('JP');
    const byId = byIdOf(st);
    byId.get('nanjing').owner = 'JP'; byId.get('jiujiang').owner = 'JP';
    const wuhan = byId.get('wuhan');
    wuhan.groundUnits = []; wuhan.groundBattle = null;
    const fleet = mkFleet('river_atk2', 'JP', ['mutsuki_dd', 'jp_requisitioned_tp', 'jp_requisitioned_tp'], wuhan, 2000);
    const lift = shipApi.computeLandingLift(fleet, wuhan, st.factions, 10);
    globalThis.SolomonRng.setSeed(20261223);
    const res = shipApi.executeAmphibiousLanding(fleet, wuhan, 'day', 10, st.factions, null, st);
    const liftAfter = shipApi.computeLandingLift(
      mkFleet('river_atk3', 'JP', ['mutsuki_dd', 'jp_requisitioned_tp'], wuhan, 1000),
      wuhan, st.factions, 10);
    check('河川港3c: 下流確保済みでは河川揚陸でき受入量は港Lv×150名/ターン',
      lift.riverLanding && lift.beachCapTotal === (wuhan.portLv || 0) * 150 && lift.maxLiftMen <= lift.beachCapTotal
      && res.ok && res.riverLanding && res.maxLiftMen <= (wuhan.portLv || 0) * 150
      && res.totalLandedMen > 0 && res.remainingMen > 0,
      JSON.stringify({ lift: [lift.maxLiftMen, lift.beachCapTotal], res: [res.ok, res.totalLandedMen, res.remainingMen, res.reason] }));
    check('河川港3c: 受入量は同ターンの他艦隊と共有される',
      liftAfter.beachUsedMen > 0 && liftAfter.beachCap === liftAfter.beachCapTotal - liftAfter.beachUsedMen
      && liftAfter.beachCap < liftAfter.beachCapTotal,
      JSON.stringify([liftAfter.beachCap, liftAfter.beachCapTotal, liftAfter.beachUsedMen]));
  }

  // 遡航区分は全艦に適用（上流はPB＋小型TPのみ、中流はCL不可）
  {
    const st = mkState('JP');
    const byId = byIdOf(st);
    ['nanjing', 'jiujiang', 'wuhan', 'yichang'].forEach((id) => { byId.get(id).owner = 'JP'; });
    const chongqing = byId.get('chongqing');
    const ddFleet = mkFleet('river_dd', 'JP', ['mutsuki_dd', 'cn_requisitioned_tp'], chongqing, 500);
    const pbFleet = mkFleet('river_pb', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], chongqing, 500);
    const clFleet = mkFleet('river_cl', 'JP', ['tenryu_cl'], byId.get('jiujiang'), 500);
    byId.get('nanjing').owner = 'JP';
    check('河川港3c: 遡航区分を全艦に適用し上流はPB＋小型TPのみ可',
      !api.riverLandingCheck(st, ddFleet, chongqing).ok
      && api.riverLandingCheck(st, pbFleet, chongqing).ok
      && api.riverLandingCheck(st, pbFleet, chongqing).capMen === (chongqing.portLv || 0) * 150
      && !api.riverLandingCheck(st, clFleet, byId.get('jiujiang')).ok);
  }

  // 水際損害は通常上陸より重い（同じ守備・同じ艦隊で比較）
  {
    const mkDefended = (st, base) => {
      base.owner = 'CN'; base.ammo = 2000; base.food = 2000; base.fuel = 2000;
      base.facilities = { ...(base.facilities || {}),
        coastal: { lv: 3 }, mines: { lv: 2 }, bunker: { lv: 1 }, aa: { lv: 0 } };
      base.groundUnits = [{ id: `${base.id}_def`, name: '守備隊', owner: 'CN',
        category: 'infantry', manpower: 2000, orgPct: 100, equipment: {} }];
      base.groundBattle = null;
      delete base.landingThroughputUsedTurn; delete base.landingThroughputUsedMen;
      delete base.landingThroughputUsedSupply; delete base.landingThroughputWindowEndTurn;
      return base;
    };
    const stRiver = mkState('JP');
    byIdOf(stRiver).get('nanjing').owner = 'JP'; byIdOf(stRiver).get('jiujiang').owner = 'JP';
    const wuhan = mkDefended(stRiver, byIdOf(stRiver).get('wuhan'));
    const riverFleet = mkFleet('river_dmg', 'JP', ['mutsuki_dd', 'jp_requisitioned_tp', 'jp_requisitioned_tp'], wuhan, 3000);
    globalThis.SolomonRng.setSeed(777);
    const resRiver = shipApi.executeAmphibiousLanding(riverFleet, wuhan, 'day', 10, stRiver.factions, null, stRiver);
    const stSea = mkState('JP');
    const shanghai = mkDefended(stSea, byIdOf(stSea).get('shanghai'));
    const seaFleet = mkFleet('sea_dmg', 'JP', ['mutsuki_dd', 'jp_requisitioned_tp', 'jp_requisitioned_tp'], shanghai, 3000);
    globalThis.SolomonRng.setSeed(777);
    const resSea = shipApi.executeAmphibiousLanding(seaFleet, shanghai, 'day', 10, stSea.factions, null, stSea);
    check('河川港3c: 機雷・沿岸砲の水際損害は通常上陸より重い',
      resRiver.ok && resSea.ok && resRiver.waterCasRate > resSea.waterCasRate,
      `river=${resRiver.waterCasRate} sea=${resSea.waterCasRate}`);
  }

  // 友好河川港への荷下ろしは既存どおり（港Lv1でも受入量の範囲で降ろせる）
  {
    const st = mkState('JP');
    const heihe = byIdOf(st).get('heihe');
    heihe.owner = 'JP'; heihe.portLv = 1; heihe.groundUnits = [];
    const fleet = mkFleet('river_unload', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], heihe, 500);
    const res = api.unloadFleetCargoToBase(fleet, heihe, 10);
    const landedMen = (heihe.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    check('河川港3c: 友好河川港への荷下ろしは受入量の範囲で従来どおり可',
      res.ok && landedMen === 150
      && (fleet.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0) === 350,
      JSON.stringify({ ok: res.ok, landedMen, reason: res.reason }));
  }

  // AI目標化: 下流隣接港確保済み＋揚陸量が守備を上回る場合のみ。
  // 九江が強固でも武漢へ跳ばない（逐次性）
  {
    const mkAiState = (jiujiangDef) => {
      const st = mkState('CN');
      const byId = byIdOf(st);
      st.bases.forEach((b) => { b.owner = 'JP'; });
      byId.get('jiujiang').owner = 'CN'; byId.get('wuhan').owner = 'CN';
      const nanjing = byId.get('nanjing');
      nanjing.groundUnits = [{ id: 'nanjing_garrison', name: '南京守備隊', owner: 'JP',
        category: 'infantry', manpower: 9000, orgPct: 100, equipment: {} }];
      nanjing.ammo = 3000; nanjing.food = 3000;
      byId.get('jiujiang').groundUnits = [{ id: 'jiujiang_def', name: '九江守備隊', owner: 'CN',
        category: 'infantry', manpower: jiujiangDef, orgPct: 100, equipment: {} }];
      byId.get('wuhan').groundUnits = [{ id: 'wuhan_def', name: '武漢守備隊', owner: 'CN',
        category: 'infantry', manpower: 300, orgPct: 100, equipment: {} }];
      const fleet = mkFleet('ai_river_inv', 'JP',
        ['mutsuki_dd', 'jp_requisitioned_tp', 'jp_requisitioned_tp', 'jp_requisitioned_tp'], nanjing, 0);
      fleet.dockedBaseId = 'nanjing'; fleet.troopLoad = null; fleet.cargoLoad = null;
      st.fleets = [fleet];
      st.aiInvasionCooldown = {};
      return { st, fleet };
    };
    const weak = mkAiState(500);
    ai.runAiInvasion(weak.st, 'JP', 1938, 7, []);
    const embarked = (weak.fleet.troopLoad || []).reduce((a, u) => a + (u.manpower || 0), 0);
    const lastWp = weak.fleet.waypoints[weak.fleet.waypoints.length - 1];
    const jiujiang = byIdOf(weak.st).get('jiujiang');
    check('河川港3c: AIは下流確保済み＋揚陸量が守備超えの場合に河川港を目標化する',
      weak.fleet.aiInvasionTargetId === 'jiujiang' && embarked > 500
      && lastWp && api.calcNauticalMiles(lastWp[0], lastWp[1], jiujiang.lat, jiujiang.lon) <= 45,
      JSON.stringify({ target: weak.fleet.aiInvasionTargetId, embarked }));
    const strong = mkAiState(20000);
    ai.runAiInvasion(strong.st, 'JP', 1938, 7, []);
    check('河川港3c: AIは守備が揚陸量を上回る河川港を目標化せず下流を跳ばない',
      !strong.fleet.aiInvasionTargetId,
      `target=${strong.fleet.aiInvasionTargetId}`);
    // 進行中に下流港を失えば中止する
    const lost = mkAiState(500);
    ai.runAiInvasion(lost.st, 'JP', 1938, 7, []);
    byIdOf(lost.st).get('nanjing').owner = 'CN';
    ai.runAiInvasion(lost.st, 'JP', 1938, 7, []);
    check('河川港3c: AI河川揚陸は進行中に下流港を失えば中止する',
      !lost.fleet.aiInvasionTargetId);
  }

  // 前線補給配分: 河川港も配分先になる（受入上限は0.6倍）
  {
    const st = mkState('JP');
    const wuhan = byIdOf(st).get('wuhan');
    wuhan.owner = 'JP'; wuhan.ammo = 0; wuhan.food = 0;
    wuhan.maxStock = { ...(wuhan.maxStock || {}), ammo: 5000, food: 5000 };
    wuhan.groundUnits = [{ id: 'wuhan_jp', name: '武漢駐留隊', owner: 'JP',
      category: 'infantry', manpower: 6000, orgPct: 100, equipment: {} }];
    wuhan.groundBattle = { active: true, attackerSide: 'CN', defenderSide: 'JP' };
    const plan = hist.frontlineSupplyPlan(st, 'JP', 1000);
    const entry = plan.find((x) => x.baseId === 'wuhan');
    check('河川港3c: 前線補給配分に河川港が含まれ受入上限は0.6倍',
      Boolean(entry) && entry.throughput === Math.round((30 + 35 * (wuhan.portLv || 0)) * 0.6),
      JSON.stringify(entry || plan.map((x) => x.baseId)));
  }

  // セーブ互換: 河川揚陸作戦中の状態が往復し判定も維持される
  {
    const st = mkState('JP');
    const byId = byIdOf(st);
    byId.get('nanjing').owner = 'JP'; byId.get('jiujiang').owner = 'JP';
    const wuhan = byId.get('wuhan');
    const fleet = mkFleet('river_save', 'JP', ['mutsuki_dd', 'jp_requisitioned_tp'], wuhan, 1000);
    fleet.aiInvasionTargetId = 'wuhan';
    fleet.aiInvasion = { targetId: 'wuhan', homeId: 'nanjing', phase: 'sail',
      prepTurnsLeft: 1, launchedTurn: 5, embarkedMen: 1000, landedOnce: false };
    st.fleets = [fleet];
    const back = api.importStrategicSaveData(api.exportStrategicSaveData(st));
    const backFleet = (back.fleets || []).find((f) => f.id === 'river_save');
    const backWuhan = (back.bases || []).find((b) => b.id === 'wuhan');
    check('河川港3c: セーブ往復で河川揚陸作戦と下流確保判定が維持される',
      backFleet?.aiInvasionTargetId === 'wuhan' && backWuhan?.riverPort === true
      && api.riverLandingCheck(back, backFleet, backWuhan).ok);
  }

  // プレイヤー向け表示: 揚陸ボタン・不可理由・wiki説明
  {
    const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
    check('河川港3c: 揚陸UIに河川揚陸ボタンと不可理由、wikiに限定条件の説明がある',
      appSrc.includes('河川揚陸不可') && appSrc.includes('riverLandingCheck')
      && appSrc.includes('受入量は小さい（港規模で変動）')
      && !appSrc.includes('受入${(landingTarget.portLv||0)*150}名/ターン')
      && wikiSrc.includes('下流河川港を全て自軍・同盟が確保')
      && wikiSrc.includes('港Lv×150名/ターン'));
  }
} catch (e) { check('河川港3c 河川揚陸・限定版回帰', false, e.stack); }

// 河川港第3段階監査（2026-12-23）回帰: 監査で直した欠陥の再発防止。
console.log('[河川港3監査] 監査修正回帰');
try {
  const ai = globalThis.SolomonStrategicAI;
  const hist = globalThis.SolomonHistorical;
  const shipApi = globalThis.SolomonShips;
  const stock = globalThis.SolomonStrategicStockpile;
  const transport = globalThis.SolomonStrategicTransport;
  const tt = globalThis.SolomonTacticalTransition;
  const mkState = (player = 'JP', warJpCn = false) => {
    const st = world.createStrategicScenarioState('long_1935_01_01', player);
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = []; st.pendingEncounters = [];
    if (warJpCn) hist.setPair(st, 'JP', 'CN', { war: true, alignment: 'hostile', relation: -100 });
    return st;
  };
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkFleet = (id, owner, classes, at, troopsMen = 0) => ({
    id, owner, type: 'TP', short: id, name: id, lat: at.lat, lon: at.lon,
    dockedBaseId: null, waypoints: [], fuel: 1000, maxFuel: 1000,
    ammoPct: 100, waterPct: 100, baseFuelPerHour: 10,
    mission: 'patrol', stance: 'cautious',
    ships: classes.map((c, i) => ({ name: `${c}_${i}`, classKey: c })),
    troopLoad: troopsMen > 0
      ? [{ id: `${id}_unit`, name: '揚陸部隊', owner, category: 'infantry', manpower: troopsMen, orgPct: 100, equipment: {} }]
      : null,
    cargoLoad: null
  });
  const mkMixed = (id, at, dockedBaseId, extra = {}) => ({
    id, owner: 'UK', type: 'DD', short: id, name: id, lat: at.lat, lon: at.lon,
    dockedBaseId, waypoints: [], fuel: 500, maxFuel: 500,
    ammoPct: 100, waterPct: 100, baseFuelPerHour: 8,
    ships: [{ name: `${id}砲艦`, classKey: 'uk_insect_gunboat' },
      { name: `${id}駆逐艦`, classKey: 'uk_vw_dd' }],
    ...extra
  });
  const mkJpRiver = () => {
    const st = mkState('CN', true);
    const res = ai.runAiRiverineFleetSeparation(st, 'JP', []);
    const fleet = res[0].riverineFleet;
    st.fleets = [fleet];
    fleet.fuel = fleet.maxFuel; fleet.ammoPct = 100;
    return { st, fleet };
  };
  const edgeOf = (st, x, y) => ai.riverBlockadeEdges(st)
    .find((e) => [e.fromId, e.toId].sort().join('|') === [x, y].sort().join('|'));

  // 3a: 内陸河川港から出る海洋艦は河川via経路で帰投する（陸地横断しない）
  {
    const st = mkState('JP');
    const byId = byIdOf(st);
    const fleet = mkMixed('audit_inland', byId.get('nanjing'), 'nanjing');
    st.fleets = [fleet];
    const res = ai.runAiRiverineFleetSeparation(st, 'UK', []);
    check('河川港3監査: 内陸河川港分離で海洋艦は複数waypointの計画経路で帰投する',
      res.length === 1 && res[0].riverineFleet.dockedBaseId === 'nanjing'
      && !fleet.dockedBaseId && fleet.waypoints.length > 1,
      JSON.stringify(fleet.waypoints));
  }
  // 3a: 容量超過・工事側が詰む修理・沿岸上限外洋上は分離を後回しする
  {
    const st = mkState('JP');
    const byId = byIdOf(st);
    const capacity = mkMixed('audit_capacity', byId.get('hong_kong'), 'hong_kong', {
      troopLoad: [{ id: 'cap_unit', name: '部隊', owner: 'UK', category: 'infantry', manpower: 180, orgPct: 100, equipment: {} }]
    });
    const repair = mkMixed('audit_repair', byId.get('shanghai'), 'shanghai');
    repair.ships[1].repairJob = { daysLeft: 5, totalDays: 5, baseId: 'shanghai' };
    const offshore = mkMixed('audit_offshore', { lat: 15, lon: 115 }, null);
    st.fleets = [capacity, repair, offshore];
    check('河川港3監査: 容量超過・条約港修理・沿岸上限外洋上では分離しない',
      ai.runAiRiverineFleetSeparation(st, 'UK', []).length === 0
      && st.fleets.every((f) => ai.fleetHasRiverineShips(f)));
  }
  // 3a: 燃料境界値で合計を保存し、名前欠落・再分離でも壊れない
  {
    const st = mkState('JP');
    const hk = byIdOf(st).get('hong_kong');
    const zero = mkMixed('audit_zero', hk, 'hong_kong',
      { fuel: -100, maxFuel: 0, baseFuelPerHour: 0 });
    delete zero.name; delete zero.short;
    const one = mkMixed('audit_one', hk, 'hong_kong',
      { fuel: 1, maxFuel: 1, baseFuelPerHour: 1, name: 'X（河川部隊）（河川部隊）', short: 'X河川隊河川隊' });
    st.fleets = [zero, one];
    const res = ai.runAiRiverineFleetSeparation(st, 'UK', []);
    const riverOf = (id) => res.find((r) => r.fleet.id === id)?.riverineFleet;
    const rz = riverOf('audit_zero'), ro = riverOf('audit_one');
    check('河川港3監査: 燃料0/1境界で合計保存し名前欠落・再分離名が壊れない',
      res.length === 2 && rz && ro
      && zero.maxFuel + rz.maxFuel === 0 && zero.fuel + rz.fuel === 0
      && zero.baseFuelPerHour + rz.baseFuelPerHour === 0
      && one.maxFuel + ro.maxFuel === 1 && one.fuel + ro.fuel === 1
      && one.baseFuelPerHour + ro.baseFuelPerHour === 1
      && !rz.name.includes('undefined') && ro.name === 'X（河川部隊）',
      JSON.stringify([zero.maxFuel, rz?.maxFuel, rz?.name, ro?.name]));
  }

  // 3b: 貨物・重損傷・敵港の古い停泊では封鎖へ出撃しない
  {
    const cases = [
      (f) => { f.cargoLoad = { ammo: 1 }; },
      (f) => {
        shipApi.ensureShipState?.(f.ships[0]);
        if (f.ships[0].parts?.[0]) f.ships[0].parts[0].fire = true;
      },
      (f, st) => {
        const nanjing = byIdOf(st).get('nanjing');
        f.dockedBaseId = 'nanjing'; f.lat = nanjing.lat; f.lon = nanjing.lon;
      }
    ];
    const ok = cases.every((mutate) => {
      const { st, fleet } = mkJpRiver();
      mutate(fleet, st);
      return ai.runAiRiverBlockade(st, 'JP', 1935, 1, []).length === 0
        && !fleet.aiRiverBlockade;
    });
    check('河川港3監査: 貨物積載・重損傷・停泊資格なしでは封鎖出撃しない', ok);
  }
  // 3b: 異常セーブの同一辺重複は1件へ正規化されクールダウンが入る
  {
    const { st, fleet } = mkJpRiver();
    const edge = edgeOf(st, 'shanghai', 'nanjing');
    const clones = [0, 1, 2].map((i) => {
      const f = JSON.parse(JSON.stringify(fleet));
      f.id = `audit_dup_${i}`;
      f.dockedBaseId = null; f.lat = edge.mid[0]; f.lon = edge.mid[1];
      f.waypoints = []; f.mission = 'patrol';
      f.aiRiverBlockade = { edgeFromId: 'shanghai', edgeToId: 'nanjing',
        phase: 'blockade', homeId: 'shanghai', launchedTurn: st.currentTurn,
        untilTurn: st.currentTurn + 45, mode: 'offensive', lastBombardTurn: 99999 };
      return f;
    });
    st.fleets = clones;
    ai.runAiRiverBlockade(st, 'JP', 1935, 1, []);
    const kept = clones.filter((f) => f.aiRiverBlockade);
    check('河川港3監査: 同一辺3重封鎖は1件へ正規化され未来の砲撃印も消える',
      kept.length === 1 && kept[0].aiRiverBlockade.lastBombardTurn === undefined
      && (st.aiRiverBlockadeCooldown?.JP || 0) > st.currentTurn,
      `kept=${kept.length} cd=${st.aiRiverBlockadeCooldown?.JP}`);
  }
  // 3b: 同盟の封鎖辺へ重ねず、帰投燃料枯渇と第三国端点で停滞しない
  {
    const allied = mkJpRiver();
    allied.st.fleets.push({ id: 'audit_man', owner: 'MAN', type: 'PB',
      short: '満州河川隊', name: '満州河川隊', lat: 31, lon: 121,
      dockedBaseId: null, waypoints: [], fuel: 500, maxFuel: 500,
      ammoPct: 100, waterPct: 100,
      ships: [{ name: '満州砲艦', classKey: 'seta_gunboat' }],
      aiRiverBlockade: { edgeFromId: 'shanghai', edgeToId: 'nanjing', phase: 'blockade' } });
    const alliedOk = ai.runAiRiverBlockade(allied.st, 'JP', 1935, 1, []).length === 0
      && !allied.fleet.aiRiverBlockade;

    const ret = mkJpRiver();
    ret.fleet.dockedBaseId = null; ret.fleet.fuel = 0;
    ret.fleet.waypoints = [[31, 121]];
    ret.fleet.aiRiverBlockade = { edgeFromId: 'shanghai', edgeToId: 'nanjing',
      phase: 'return', homeId: 'shanghai', launchedTurn: ret.st.currentTurn,
      untilTurn: ret.st.currentTurn + 45, mode: 'offensive' };
    ai.runAiRiverBlockade(ret.st, 'JP', 1935, 1, []);
    const returnOk = !ret.fleet.aiRiverBlockade && ret.fleet.waypoints.length === 0
      && (ret.fleet.aiRiverineHomeRetryTurn || 0) > ret.st.currentTurn;

    const third = mkJpRiver();
    const edge = edgeOf(third.st, 'shanghai', 'nanjing');
    byIdOf(third.st).get('shanghai').owner = 'US';
    third.fleet.dockedBaseId = null;
    third.fleet.lat = edge.mid[0]; third.fleet.lon = edge.mid[1];
    third.fleet.waypoints = []; third.fleet.mission = 'patrol';
    third.fleet.aiRiverBlockade = { edgeFromId: 'shanghai', edgeToId: 'nanjing',
      phase: 'blockade', homeId: 'shanghai', launchedTurn: third.st.currentTurn,
      untilTurn: third.st.currentTurn + 45, mode: 'defensive' };
    ai.runAiRiverBlockade(third.st, 'JP', 1935, 1, []);
    const thirdOk = !third.fleet.aiRiverBlockade
      || (third.fleet.aiRiverBlockade.phase === 'return'
        && third.fleet.aiRiverBlockade.mode === 'offensive');
    check('河川港3監査: 同盟重複回避・帰投燃料枯渇解除・第三国端点撤退',
      alliedOk && returnOk && thirdOk,
      JSON.stringify({ alliedOk, returnOk, thirdOk, op: third.fleet.aiRiverBlockade }));
  }
  // 3b: 侵攻との二重所属では侵攻を先行実行せず封鎖側を解除する
  {
    const { st, fleet } = mkJpRiver();
    fleet.waypoints = [[31, 121]];
    fleet.aiInvasionTargetId = 'nanjing';
    fleet.aiInvasion = { targetId: 'nanjing', phase: 'sail', prepTurnsLeft: 0,
      launchedTurn: st.currentTurn, landedOnce: false };
    fleet.aiRiverBlockade = { edgeFromId: 'shanghai', edgeToId: 'nanjing',
      phase: 'sail', homeId: 'shanghai', launchedTurn: st.currentTurn,
      untilTurn: st.currentTurn + 45, mode: 'offensive' };
    ai.runAiInvasion(st, 'JP', 1935, 1, []);
    const before = JSON.stringify(fleet.waypoints);
    ai.runAiRiverBlockade(st, 'JP', 1935, 1, []);
    check('河川港3監査: 侵攻・封鎖の二重所属は侵攻航路を保って封鎖を解除する',
      before === '[[31,121]]' && JSON.stringify(fleet.waypoints) === before
      && !fleet.aiRiverBlockade && fleet.aiInvasionTargetId === 'nanjing'
      && (st.aiRiverBlockadeCooldown?.JP || 0) > st.currentTurn);
  }
  // 3b: AI造船は正面のない同盟河川港へ配備せず、弾薬不足では起工しない
  {
    const doctrine = { desiredFleetCount: 6,
      shipPriority: ['CV', 'BB', 'CA', 'CL', 'DD', 'DE', 'PB', 'SS', 'TP'] };
    const mkBuildState = (ammo) => {
      const st = mkState('CN', true);
      st.eraYear = 1937; st.eraMonth = 7;
      const byId = byIdOf(st);
      const jp3 = st.fleets.find((f) => f.id === 'jp_1935_3rd_fleet');
      const kure = byId.get('kure');
      const tp = mkFleet('audit_tp', 'JP', Array(6).fill('liberty_tp'), kure);
      tp.dockedBaseId = 'kure';
      st.fleets = [jp3, tp];
      st.buildQueue = [];
      st.bases.filter((b) => b.owner === 'JP' && b.isDockyard).forEach((b) => {
        b.iron = 9000; b.heavyOil = 9000; b.cement = 9000;
        b.ammo = ammo; b.machineTools = 900;
      });
      ai.runAiShipbuilding(st, 'JP', doctrine, true);
      return (st.buildQueue || []).filter((q) => q.owner === 'JP'
        && shipApi.SHIP_CLASSES[q.classKey]?.riverine);
    };
    const jobs = mkBuildState(9000);
    const noAmmoJobs = mkBuildState(0);
    check('河川港3監査: AI河川艦艇を佳木斯・黒河へ死蔵配備せず弾薬も判定する',
      jobs.every((q) => !['jiamusi', 'heihe'].includes(q.riverDeployBaseId))
      && noAmmoJobs.length === 0,
      JSON.stringify({ jobs: jobs.map((q) => [q.classKey, q.riverDeployBaseId, q.riverDeployChoice]),
        noAmmo: noAmmoJobs.map((q) => q.classKey) }));
  }
  // 同種検索: 作戦中艦隊は統合・輸送候補から外れる
  {
    const st = mkState('JP');
    const kure = byIdOf(st).get('kure');
    const target = mkFleet('audit_merge_a', 'JP', ['mutsuki_dd'], kure);
    const donor = mkFleet('audit_merge_b', 'JP', ['liberty_tp'], kure);
    donor.dockedBaseId = 'kure';
    donor.aiRiverBlockade = { edgeFromId: 'shanghai', edgeToId: 'nanjing', phase: 'sail' };
    st.fleets = [target, donor];
    const merge = shipApi.mergeFleets(target, donor, st);
    const listed = transport.listUnassignedTransportShips(st, 'JP');
    check('河川港3監査: 封鎖中艦隊は統合できず輸送候補にも出ない',
      !merge.ok && !listed.some((x) => x.fleetId === donor.id),
      JSON.stringify({ merge, listed }));
  }

  // 3c: 友好河川港の部隊・機材荷下ろしは受入量を共有する
  {
    const st = mkState('JP');
    const wuhan = byIdOf(st).get('wuhan');
    wuhan.owner = 'JP'; wuhan.groundUnits = []; wuhan.groundBattle = null;
    delete wuhan.landingThroughputUsedTurn; delete wuhan.landingThroughputUsedMen;
    delete wuhan.landingThroughputUsedSupply; delete wuhan.landingThroughputWindowEndTurn;
    const f1 = mkFleet('audit_unload1', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], wuhan, 1000);
    const f2 = mkFleet('audit_unload2', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], wuhan, 1000);
    api.unloadFleetCargoToBase(f1, wuhan, 10);
    api.unloadFleetCargoToBase(f2, wuhan, 10);
    const landed = (wuhan.groundUnits || []).reduce((a, u) => a + (u.manpower || 0), 0);
    check('河川港3監査: 友好河川港の部隊荷下ろしは港Lv3でも受入量450名を共有する',
      landed === 450 && wuhan.landingThroughputUsedMen === 450,
      JSON.stringify({ landed, used: wuhan.landingThroughputUsedMen }));
  }
  {
    const st = mkState('JP');
    st.currentTurn = 10;
    const wuhan = byIdOf(st).get('wuhan');
    wuhan.owner = 'JP'; wuhan.groundUnits = []; wuhan.groundBattle = null;
    delete wuhan.landingThroughputUsedTurn; delete wuhan.landingThroughputUsedMen;
    delete wuhan.landingThroughputUsedSupply; delete wuhan.landingThroughputWindowEndTurn;
    const mkEqFleet = (id) => {
      const f = mkFleet(id, 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], wuhan);
      f.dockedBaseId = 'wuhan';
      f.equipmentCargo = { aircraft: {}, weapons: { type38_rifle: 100 } };
      return f;
    };
    const f1 = mkEqFleet('audit_eq1'), f2 = mkEqFleet('audit_eq2');
    const r1 = stock.unloadFleetEquipmentToBase(st, f1, wuhan);
    const r2 = stock.unloadFleetEquipmentToBase(st, f2, wuhan);
    check('河川港3監査: 機材荷下ろしは物資枠195を共有し実施済み印も付く',
      r1.ok && !r2.ok && f1.portOpDoneTurn === 10
      && wuhan.landingThroughputUsedSupply === 195
      && f1.equipmentCargo.weapons.type38_rifle === 61,
      JSON.stringify({ r1, r2, used: wuhan.landingThroughputUsedSupply,
        left: f1.equipmentCargo.weapons.type38_rifle }));
  }
  // 3c: 戦術抽出でも受入量ウィンドウは72時間維持される
  {
    const st = mkState('JP');
    const nanjing = byIdOf(st).get('nanjing');
    delete nanjing.landingThroughputUsedTurn; delete nanjing.landingThroughputUsedMen;
    delete nanjing.landingThroughputUsedSupply; delete nanjing.landingThroughputWindowEndTurn;
    const fleet = mkFleet('audit_tac', 'JP', ['mutsuki_dd'], nanjing, 500);
    st.fleets = [fleet];
    const tac = tt.extractEncounter(st, { id: 'audit_enc', zoneId: 'audit',
      battleName: '監査海戦', fleetIds: [fleet.id], baseIds: ['nanjing'],
      lat: nanjing.lat, lon: nanjing.lon, sideAOwners: ['JP'], sideBOwners: ['CN'] });
    const tacBase = tac.bases.find((b) => b.id === 'nanjing');
    check('河川港3監査: 戦術抽出時に河川港受入量ウィンドウが72時間へ張られる',
      tacBase?.landingThroughputWindowEndTurn === 72
      && tacBase.landingThroughputUsedTurn === 1
      && tacBase.landingThroughputUsedMen === 0,
      JSON.stringify(tacBase && [tacBase.landingThroughputUsedTurn,
        tacBase.landingThroughputUsedMen, tacBase.landingThroughputWindowEndTurn]));
  }
  // 3c: 使用権港は確保に数え、地上戦中の下流港は確保に数えない
  {
    const st = mkState('JP', true);
    const byId = byIdOf(st);
    const nanjing = byId.get('nanjing'), jiujiang = byId.get('jiujiang');
    const wuhan = byId.get('wuhan');
    nanjing.owner = 'CN'; nanjing.accessOwner = 'JP'; nanjing.groundBattle = null;
    jiujiang.owner = 'JP'; jiujiang.groundBattle = { active: true };
    const fleet = mkFleet('audit_downstream', 'JP',
      ['mutsuki_dd', 'jp_requisitioned_tp'], wuhan, 500);
    const blocked = api.riverLandingCheck(st, fleet, wuhan);
    jiujiang.groundBattle = null;
    const allowed = api.riverLandingCheck(st, fleet, wuhan);
    check('河川港3監査: 使用権港は確保、地上戦中の下流港は未確保として扱う',
      !blocked.ok && blocked.reason.includes('九江') && allowed.ok,
      `${blocked.reason} / ${allowed.reason || 'ok'}`);
  }
  // 3c: 受入量枯渇は種別付きで返り、UI/wiki表示も監査修正どおり
  {
    const st = mkState('JP', true);
    const byId = byIdOf(st);
    byId.get('nanjing').owner = 'JP'; byId.get('jiujiang').owner = 'JP';
    const wuhan = byId.get('wuhan');
    wuhan.landingThroughputUsedTurn = 10;
    wuhan.landingThroughputUsedMen = 450;
    wuhan.landingThroughputUsedSupply = 0;
    delete wuhan.landingThroughputWindowEndTurn;
    const fleet = mkFleet('audit_throughput', 'JP',
      ['mutsuki_dd', 'jp_requisitioned_tp'], wuhan, 500);
    const res = shipApi.executeAmphibiousLanding(fleet, wuhan, 'day', 10, st.factions, null, st);
    const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    const tacSrc = fs.readFileSync(path.join(root, 'ui/tactical-app.js'), 'utf8');
    const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
    const aiSrc = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
    check('河川港3監査: 受入量枯渇は待機種別で返り橋頭堡補給・戦術理由・wikiが一致する',
      !res.ok && res.code === 'throughput'
      && aiSrc.includes("r.code === 'throughput'")
      && aiSrc.includes('sequentialRiver')
      && appSrc.includes('橋頭堡補給揚陸') && appSrc.includes('hasCargoLoad')
      && tacSrc.includes('河川揚陸（受入量は小さい）') && tacSrc.includes('blockedRiverB')
      && wikiSrc.includes('遡航や艦砲射撃自体は下流未確保でもできます')
      && !wikiSrc.includes('三峡を素通りすることはできません'),
      JSON.stringify(res));
  }
} catch (e) { check('河川港3監査 監査修正回帰', false, e.stack); }


// 河川港第3段階 判断待ち全件の推し案実装（2026-12-23）回帰:
// 結氷期揚陸制限・封鎖スコア推定帯・前線補給と定期輸送の二重取り防止・
// 使用権港統一・次回監査項目（混成合流警告／索敵推定写し／配備救済／
// 建造役割優先度／候補順／準備砲撃前提／戦術艦砲射撃／受入量正規化）。
console.log('[河川港3判断待ち] 推し案実装回帰');
try {
  const ai = globalThis.SolomonStrategicAI;
  const hist = globalThis.SolomonHistorical;
  const shipApi = globalThis.SolomonShips;
  const stock = globalThis.SolomonStrategicStockpile;
  const transport = globalThis.SolomonStrategicTransport;
  const mkState = (player = 'JP') => {
    const st = world.createStrategicScenarioState('long_1935_01_01', player);
    hist.ensureHistoricalSystems(st);
    st.autoConvoys = []; st.landConvoys = []; st.pendingEncounters = [];
    return st;
  };
  const byIdOf = (st) => new Map(st.bases.map((b) => [b.id, b]));
  const mkFleet = (id, owner, classes, at, troopsMen = 0) => ({
    id, owner, type: 'TP', short: id, name: id, lat: at.lat, lon: at.lon,
    dockedBaseId: null, waypoints: [], fuel: 1000, maxFuel: 1000,
    ammoPct: 100, waterPct: 100, baseFuelPerHour: 10,
    mission: 'patrol', stance: 'cautious',
    ships: classes.map((c, i) => ({ name: `${c}_${i}`, classKey: c })),
    troopLoad: troopsMen > 0
      ? [{ id: `${id}_unit`, name: '揚陸部隊', owner, category: 'infantry', manpower: troopsMen, orgPct: 100, equipment: {} }]
      : null,
    cargoLoad: null
  });

  // 2. 結氷期: 敵河川港揚陸・友好荷下ろし・機材・AI目標化を止め、夏は可
  {
    const st = mkState('JP');
    hist.setPair(st, 'JP', 'SU', { war: true, alignment: 'hostile', relation: -100 });
    const byId = byIdOf(st);
    byId.get('komsomolsk').owner = 'JP'; byId.get('komsomolsk').groundBattle = null;
    const khab = byId.get('khabarovsk');
    const fleet = mkFleet('frozen_atk', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], khab, 500);
    st.eraMonth = 1;
    const winterChk = api.riverLandingCheck(st, fleet, khab);
    const winterRes = shipApi.executeAmphibiousLanding(fleet, khab, 'day', 10, st.factions, null, st);
    st.eraMonth = 7;
    const summerChk = api.riverLandingCheck(st, fleet, khab);
    check('河川港3判断待ち: 結氷期は河川揚陸不可で理由に結氷が出て夏は可',
      !winterChk.ok && winterChk.frozen && winterChk.reason.includes('結氷期')
      && !winterRes.ok && winterRes.reason.includes('結氷期') && summerChk.ok,
      `${winterChk.reason} / summer=${summerChk.ok}`);

    const st2 = mkState('JP');
    st2.eraMonth = 2;
    const heihe = byIdOf(st2).get('heihe');
    heihe.owner = 'JP'; heihe.groundUnits = [];
    const unloadFleet = mkFleet('frozen_unload', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], heihe, 300);
    unloadFleet.cargoLoad = { ammo: 50 };
    const unloadRes = api.unloadFleetCargoToBase(unloadFleet, heihe, 10, st2);
    const eqFleet = mkFleet('frozen_eq', 'JP', ['seta_gunboat', 'cn_requisitioned_tp'], heihe);
    eqFleet.dockedBaseId = 'heihe';
    eqFleet.equipmentCargo = { aircraft: {}, weapons: { type38_rifle: 10 } };
    st2.currentTurn = 10;
    const eqRes = stock.unloadFleetEquipmentToBase(st2, eqFleet, heihe);
    st2.eraMonth = 8;
    const summerUnload = api.unloadFleetCargoToBase(unloadFleet, heihe, 11, st2);
    check('河川港3判断待ち: 友好河川港への荷下ろし・機材も結氷期は止まり夏は可',
      !unloadRes.ok && unloadRes.frozen && !eqRes.ok && eqRes.frozen && summerUnload.ok,
      JSON.stringify([unloadRes.reason, eqRes.reason, summerUnload.ok]));
  }

  // 3. 封鎖スコア推定帯: 敵在庫を大きく変えてもスコアが変わらない
  {
    const mkJpRiver = () => {
      const st = mkState('CN');
      hist.setPair(st, 'JP', 'CN', { war: true, alignment: 'hostile', relation: -100 });
      const res = ai.runAiRiverineFleetSeparation(st, 'JP', []);
      const fleet = res[0].riverineFleet;
      st.fleets = [fleet];
      fleet.fuel = fleet.maxFuel; fleet.ammoPct = 100;
      return { st, fleet };
    };
    const a = mkJpRiver();
    const scoreA = ai.runAiRiverBlockade(a.st, 'JP', 1935, 1, [])[0]?.score;
    const b = mkJpRiver();
    const nanjing = byIdOf(b.st).get('nanjing');
    nanjing.ammo = 99999; nanjing.food = 99999; nanjing.cement = 99999; nanjing.iron = 99999;
    const scoreB = ai.runAiRiverBlockade(b.st, 'JP', 1935, 1, [])[0]?.score;
    check('河川港3判断待ち: 封鎖スコアは敵在庫の正確値に依存しない（推定帯）',
      Number.isFinite(scoreA) && scoreA === scoreB, `a=${scoreA} b=${scoreB}`);
  }

  // 5. 前線補給: 到着見込みの定期輸送分を不足から差し引く
  {
    const mkFront = (withConvoy) => {
      const st = mkState('JP');
      hist.setPair(st, 'JP', 'CN', { war: true, alignment: 'hostile', relation: -100 });
      const wuhan = byIdOf(st).get('wuhan');
      wuhan.owner = 'JP'; wuhan.ammo = 0; wuhan.food = 0;
      wuhan.maxStock = { ...(wuhan.maxStock || {}), ammo: 5000, food: 5000 };
      wuhan.groundUnits = [{ id: 'wuhan_jp2', name: '武漢駐留隊', owner: 'JP',
        category: 'infantry', manpower: 6000, orgPct: 100, equipment: {} }];
      wuhan.groundBattle = { active: true, attackerSide: 'CN', defenderSide: 'JP' };
      if (withConvoy) {
        const convoyFleet = mkFleet('front_convoy', 'JP', ['liberty_tp'], wuhan);
        convoyFleet.cargoLoad = { ammo: 100000, food: 100000 };
        st.fleets = [convoyFleet];
        st.autoConvoys = [{ id: 'front_route', owner: 'JP', fleetId: convoyFleet.id,
          fromBaseId: 'shanghai', toBaseId: 'wuhan', phase: 'outbound',
          active: true, departedTurn: (st.currentTurn || 1) - 1 }];
      }
      return hist.frontlineSupplyPlan(st, 'JP', 1000).find((x) => x.baseId === 'wuhan');
    };
    const without = mkFront(false);
    const withC = mkFront(true);
    check('河川港3判断待ち: 前線補給は到着見込みの定期輸送分を差し引き二重取りしない',
      Boolean(without) && (without.ammo > 0 || without.food > 0) && !withC,
      JSON.stringify({ without, withC }));
  }

  // 6. 使用権港: 補給・荷下ろし・定期輸送宛先・修理が認められる
  {
    const st = mkState('JP');
    const saigon = byIdOf(st).get('saigon');
    saigon.owner = 'FR'; saigon.accessOwner = 'JP'; saigon.groundUnits = [];
    st.bases.forEach((b) => { if (b.owner === 'FR') b.accessOwner = 'JP'; });
    saigon.ammo = 5000; saigon.food = 5000; saigon.water = 5000;
    saigon.heavyOil = 5000; saigon.diesel = 5000; saigon.coal = 5000;
    const fleet = mkFleet('access_fleet', 'JP', ['mutsuki_dd', 'jp_requisitioned_tp'], saigon, 300);
    fleet.dockedBaseId = 'saigon'; fleet.fuel = 100; fleet.ammoPct = 40;
    const resupply = api.resupplyFleetAtBase(fleet, saigon, 10, st);
    fleet.portOpDoneTurn = 0;
    const unload = api.unloadFleetCargoToBase(fleet, saigon, 11, st);
    const tpFleet = mkFleet('access_tp', 'JP', ['cn_requisitioned_tp'], byIdOf(st).get('phnom_penh'));
    tpFleet.dockedBaseId = 'phnom_penh';
    st.fleets = [fleet, tpFleet];
    const route = transport.createAutoConvoyRoute(st, { owner: 'JP', fleetId: tpFleet.id,
      fromBaseId: 'phnom_penh', toBaseId: 'saigon', outboundResources: ['ammo'] });
    check('河川港3判断待ち: 使用権港で補給・荷下ろし・定期輸送宛先が認められる',
      resupply.ok && !resupply.treaty && unload.ok && route.ok,
      JSON.stringify({ resupply, unload: unload.reason, route: route.reason }));
  }

  // 7a. 索敵推定の写し: AI分離・プレイヤー分離とも隻数比で按分される
  {
    const st = mkState('JP');
    const hk = byIdOf(st).get('hong_kong');
    const mixed = { id: 'intel_mixed', owner: 'UK', type: 'DD', short: '混成隊',
      name: '混成隊', lat: hk.lat, lon: hk.lon, dockedBaseId: 'hong_kong',
      waypoints: [], fuel: 500, maxFuel: 500, ammoPct: 100, waterPct: 100,
      baseFuelPerHour: 8,
      ships: [{ name: '砲艦', classKey: 'uk_insect_gunboat' },
        { name: '駆逐艦', classKey: 'uk_vw_dd' }],
      intel: { JP: { visible: true, everSpotted: true, detailLevel: 2,
        estimatedCount: 10, estimatedRoles: '旧推定', misidentifiedNote: '旧誤認' } },
      knownBy: { JP: true } };
    st.fleets = [mixed];
    const res = ai.runAiRiverineFleetSeparation(st, 'UK', []);
    const river = res[0]?.riverineFleet;
    const aiOk = river && river.intel.JP.estimatedCount === 5
      && mixed.intel.JP.estimatedCount === 5
      && river.intel.JP.estimatedRoles === '';

    const src = mkFleet('intel_split', 'JP', ['mutsuki_dd', 'mutsuki_dd', 'mutsuki_dd', 'mutsuki_dd'], hk);
    src.intel = { CN: { visible: true, everSpotted: true, detailLevel: 2,
      estimatedCount: 8, estimatedRoles: '旧推定', misidentifiedNote: '' } };
    src.knownBy = { CN: true };
    const splitRes = shipApi.splitFleet(src, [0], { fleets: [src], autoConvoys: [] });
    const playerOk = splitRes.ok && splitRes.newFleet.intel.CN.estimatedCount === 2
      && src.intel.CN.estimatedCount === 6;
    check('河川港3判断待ち: 分離時の索敵推定は隻数比で按分され水増しされない',
      aiOk && playerOk,
      JSON.stringify({ river: river?.intel?.JP, main: mixed.intel.JP,
        det: splitRes.newFleet?.intel?.CN, src: src.intel.CN }));
  }

  // 7b. 配備救済: 長期待機ジョブは工廠で就役する
  {
    const st = mkState('JP');
    const byId = byIdOf(st);
    const kure = byId.get('kure');
    st.bases.forEach((b) => { if (b.riverPort) { b.owner = 'CN'; delete b.accessOwner; } });
    hist.setPair(st, 'JP', 'CN', { war: true, alignment: 'hostile', relation: -100 });
    st.buildQueue = [{ id: 'wait_job', owner: 'JP', baseId: 'kure',
      classKey: 'seta_gunboat', shipName: '待機砲艦', daysLeft: 0, totalDays: 60,
      riverDeployChoice: 'deploy', riverDeployBaseId: 'wuhan',
      waitingRiverDeploy: true, riverDeployWaitTurns: 39 }];
    const econ = globalThis.SolomonStrategicEconomy;
    const logs = [];
    econ.processStrategicTurn(st, logs);
    const commissioned = (st.fleets || []).some((f) => (f.ships || [])
      .some((sh) => sh.name === '待機砲艦'));
    check('河川港3判断待ち: 配備予約が解けないジョブは長期待機後に工廠で就役する',
      commissioned && !(st.buildQueue || []).some((q) => q.id === 'wait_job'),
      JSON.stringify({ commissioned, queue: (st.buildQueue || []).map((q) => q.id) }));
  }

  // 7c. 戦術艦砲射撃対象に河川港が入り、混成合流警告が戦術画面にある
  {
    const st = mkState('JP');
    hist.setPair(st, 'JP', 'CN', { war: true, alignment: 'hostile', relation: -100 });
    const wuhan = byIdOf(st).get('wuhan');
    wuhan.knownBy = { ...(wuhan.knownBy || {}), JP: true };
    const fleet = mkFleet('tac_bombard', 'JP', ['mutsuki_dd'], wuhan);
    const found = api.findNearbyEnemyBase(fleet, 15, st.bases, 'JP');
    const tacSrc = fs.readFileSync(path.join(root, 'ui/tactical-app.js'), 'utf8');
    check('河川港3判断待ち: 戦術画面で河川港が艦砲射撃対象になり混成合流警告がある',
      found?.base?.id === 'wuhan' && tacSrc.includes('河川艦艇混成')
      && tacSrc.includes('（河川港）'),
      JSON.stringify(found?.base?.id));
  }

  // 7d. 異常セーブの受入量記録が正規化される
  {
    const st = mkState('JP');
    st.currentTurn = 20;
    const wuhan = byIdOf(st).get('wuhan');
    wuhan.landingThroughputUsedTurn = 9999;
    wuhan.landingThroughputUsedMen = -50;
    wuhan.landingThroughputUsedSupply = 'x';
    wuhan.landingThroughputWindowEndTurn = 72;
    const nanjing = byIdOf(st).get('nanjing');
    nanjing.landingThroughputUsedTurn = 20;
    nanjing.landingThroughputUsedMen = 999999;
    nanjing.landingThroughputUsedSupply = 999999;
    const back = api.importStrategicSaveData(api.exportStrategicSaveData(st));
    const backWuhan = back.bases.find((b) => b.id === 'wuhan');
    const backNanjing = back.bases.find((b) => b.id === 'nanjing');
    check('河川港3判断待ち: 異常セーブの受入量記録は未来・負数・上限超過が正規化される',
      backWuhan.landingThroughputUsedTurn === undefined
      && backWuhan.landingThroughputWindowEndTurn === undefined
      && backNanjing.landingThroughputUsedMen === (backNanjing.portLv || 0) * 150
      && backNanjing.landingThroughputUsedSupply
        === Math.round((backNanjing.portLv || 0) * 150 * 0.30) + 60,
      JSON.stringify([backWuhan.landingThroughputUsedTurn,
        backNanjing.landingThroughputUsedMen, backNanjing.landingThroughputUsedSupply]));
  }

  // 8. wikiに抽象化・結氷・使用権港の明示がある
  {
    const wikiSrc = fs.readFileSync(path.join(root, 'ui/wiki.js'), 'utf8');
    const aiSrc = fs.readFileSync(path.join(root, 'game/strategic-ai.js'), 'utf8');
    check('河川港3判断待ち: wikiにプノンペン抽象化・結氷期・使用権港の明示がある',
      wikiSrc.includes('プノンペンの下流をサイゴンとする連鎖')
      && wikiSrc.includes('江陰のような河口閉塞線')
      && wikiSrc.includes('結氷期（11月〜4月）には河川が凍結')
      && wikiSrc.includes('使用権のある港では停泊の維持')
      && aiSrc.includes('fleetHasRiverineShips(b.f)')
      && aiSrc.includes('fleetGunPower'));
  }
} catch (e) { check('河川港3判断待ち 推し案実装回帰', false, e.stack); }


};
