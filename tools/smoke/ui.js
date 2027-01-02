// UIスモーク: ui/strategic-app.js・ui/tactical-app.js 本体をDOMスタブで実際に起動し、
// 「条件を満たすのにボタンが出ない／満たさないのに出る」欠陥（2026-12-17全体監査の
// 強襲上陸ボタン欠陥の構造的原因）を実経路で機械チェックする。
// 手法: 細工したセーブ／戦術ハンドオフを localStorage へ投入 → app再起動 →
// セーブ読込・部隊選択の実操作 → 詳細パネルの描画HTMLとボタン配線を検証する。
'use strict';
module.exports = async (ctx) => {
  const { check, root, fs, path, vm, api, world, domStub, cancelAnimationFrames, EXPECTED_BASE_COUNT } = ctx;
  const $ = (id) => document.getElementById(id);
  const tick = () => new Promise((r) => setImmediate(r));
  const renderedHtml = []; // 内部キー露出チェック用に全描画を集める
  const collect = (html) => { if (html) renderedHtml.push(html); return html || ''; };

  console.log('[ui] 静的対応チェック（描画↔配線）');
  try {
    const uiFiles = fs.readdirSync(path.join(root, 'ui')).filter((f) => f.endsWith('.js'));
    const src = Object.fromEntries(uiFiles.map((f) => [f, fs.readFileSync(path.join(root, 'ui', f), 'utf8')]));
    const allSrc = Object.values(src).join('\n');
    const htmlSrc = ['strategic.html', 'index.html'].map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
    // 描画されるdata属性: ui描画の data-x= 形式とHTML静的の data-x= 形式のみ。
    // bindAll等の引数リテラルは描画証拠にしない（配線側の自己証明になるため）。
    const rendered = new Set([
      ...[...allSrc.matchAll(/(data-[a-z0-9-]+)=/g)].map((m) => m[1]),
      ...[...htmlSrc.matchAll(/(data-[a-z0-9-]+)=/g)].map((m) => m[1])
    ]);
    // 配線されるdata属性: bindAllの引数と querySelector(All) の属性セレクタのみ。
    const bound = new Set([
      ...[...allSrc.matchAll(/bindAll\([^,]+,\s*['"](data-[a-z0-9-]+)['"]/g)].map((m) => m[1]),
      ...[...allSrc.matchAll(/querySelector(?:All)?\(\s*['"`][^'"`]*\[(data-[a-z0-9-]+)[\]=]/g)].map((m) => m[1])
    ]);
    // 許容リスト: クラス経由で配線され dataset で読まれる付随属性のみ。
    // 理由必須とし、描画箇所と dataset 読取箇所の実在を機械検証する
    // （どちらかが消えたら許容も失効して不合格になる）。
    const DATA_ATTR_ALLOW = {
      'data-dc': '.dc-btnクラスで配線しdataset.dcで読む',
      'data-id': '.gm-splitクラスで配線しdataset.idで読む',
      'data-to': '.gm-destクラスで配線しdataset.toで読む',
      'data-unit-id': '.op-order/.op-reserveの値保持でdataset.unitIdで読む',
      'data-sc-dis': 'data-sc-idのハンドラ内でdataset.scDisを読む付随属性',
      'data-todo-base': 'data-todo-actionのハンドラ内でdataset.todoBaseを読む付随属性',
      'data-scroll-col': 'data-doc-branchのハンドラ内でdataset.scrollColを読む付随属性',
      'data-owner': '諜報任務の拠点selectでdataset.ownerを読む付随属性',
      'data-catalog-key': '真珠湾目標確認の図鑑ボタンでdataset.catalogKeyを読む付随属性'
    };
    const camelOf = (attr) => attr.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const staleAllow = Object.entries(DATA_ATTR_ALLOW)
      .filter(([attr, reason]) => !reason || !rendered.has(attr)
        || !new RegExp(`dataset\\??\\.${camelOf(attr)}\\b`).test(allSrc))
      .map(([attr]) => attr);
    check('UI対応: 許容リストのdata属性は理由・描画・dataset読取が実在する',
      staleAllow.length === 0, staleAllow.join(','));
    // 艦影メタデータ（表示専用）: ship-parametric-art.js と、フォールバック
    // 旧シルエット（tactical-modals.js の data-year/data-radar/
    // data-legacy-silhouette）の中だけで描画される属性に限る。
    // 他ファイルやHTMLでも描画されるようになったら通常の配線チェック対象に戻る。
    const shipSrc = src['ship-parametric-art.js'] || '';
    const legacyMeta = ['data-year', 'data-radar', 'data-legacy-silhouette'];
    const otherSrc = Object.entries(src).filter(([f]) => f !== 'ship-parametric-art.js').map(([, s]) => s).join('\n');
    const nonArtSrc = Object.entries(src)
      .filter(([f]) => !['ship-parametric-art.js', 'tactical-modals.js'].includes(f))
      .map(([, s]) => s).join('\n');
    const shipMetaOnly = new Set([
      ...[...shipSrc.matchAll(/(data-[a-z0-9-]+)=/g)].map((m) => m[1])
        .filter((a) => !otherSrc.includes(`${a}=`) && !htmlSrc.includes(`${a}=`)),
      ...legacyMeta.filter((a) => (src['tactical-modals.js'] || '').includes(`${a}=`)
        && !nonArtSrc.includes(`${a}=`) && !htmlSrc.includes(`${a}=`))
    ]);
    const unbound = [...rendered].filter((a) => !bound.has(a) && !(a in DATA_ATTR_ALLOW) && !shipMetaOnly.has(a));
    check('UI対応: 描画されるdata属性はすべて配線先がある（到達不能ボタンなし）', unbound.length === 0, unbound.join(','));
    // 属性名を引数で渡す描画箇所だけを paramRendered とする（bindAll引数は除外）。
    // 対象は mkFilterBar(...) / buildCapSliderHtml(...) の引数と attrName: '...' のみで、
    // ヘルパー定義側が実際に ${attr}= / ${o.attrName}= と展開することも検証する。
    const paramRendered = new Set();
    for (const call of allSrc.matchAll(/(?:mkFilterBar|buildCapSliderHtml)\((?:[^()]|\([^()]*\))*\)/g)) {
      for (const m of call[0].matchAll(/['"](data-[a-z0-9-]+)['"]/g)) paramRendered.add(m[1]);
    }
    for (const m of allSrc.matchAll(/attrName:\s*['"](data-[a-z0-9-]+)['"]/g)) paramRendered.add(m[1]);
    const paramHelpersOk = (src['common.js'] || '').includes('${attr}="')
      && (src['air-panel.js'] || '').includes('${o.attrName}="')
      && /buildCapSliderHtml = \(sourceType, unit, attrName\) =>\s*window\.SolomonAirPanel\.buildCapHtml\(\{[^}]*attrName/.test(src['tactical-app.js'] || '');
    check('UI対応: 属性名引数の描画ヘルパーが実際に属性を展開する', paramHelpersOk);
    const unrendered = [...bound].filter((a) => !rendered.has(a) && !paramRendered.has(a));
    check('UI対応: 配線されるdata属性はすべて描画経路がある', unrendered.length === 0, unrendered.join(','));
    // btn-*: ui描画分とHTML静的分（strategic.html/index.html）の両方を対象化する。
    // 配線は $(id).onclick= 等の代入か addEventListener、または同じタグの
    // data属性が bindAll 等で配線されている場合（btn-mode-* の data-mode）だけ認める。
    // $('id') の参照だけ（disabled切替等）では不合格。
    const btnIds = new Set([
      ...[...allSrc.matchAll(/id="(btn-[a-z0-9-]+)"/g)].map((m) => m[1]),
      ...[...htmlSrc.matchAll(/id="(btn-[a-z0-9-]+)"/g)].map((m) => m[1])
    ]);
    const btnTagDataAttrs = new Map();
    for (const tag of [...allSrc.matchAll(/<button[^>]*>/g), ...htmlSrc.matchAll(/<button[^>]*>/g)]) {
      const idMatch = tag[0].match(/id="(btn-[a-z0-9-]+)"/);
      if (idMatch) btnTagDataAttrs.set(idMatch[1],
        [...tag[0].matchAll(/(data-[a-z0-9-]+)=/g)].map((m) => m[1]));
    }
    const isBtnWired = (id) => {
      const escId = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const direct = new RegExp(
        `(?:\\$\\('${escId}'\\)|getElementById\\('${escId}'\\)|querySelector\\('#${escId}'\\))`
        + `\\s*(?:\\?\\.)?\\.(?:on(?:click|change|input)\\s*=|addEventListener\\()`);
      if (direct.test(allSrc)) return true;
      return (btnTagDataAttrs.get(id) || []).some((a) => bound.has(a));
    };
    const unwiredBtns = [...btnIds].filter((id) => !isBtnWired(id));
    check('UI対応: 描画・HTML静的のbtn-*はすべて配線がある（参照のみは不可）',
      unwiredBtns.length === 0, unwiredBtns.join(','));
    // id参照: $() に加え getElementById / querySelector('#…') も拾う。
    // 存在証拠は HTML静的・ui描画の id="…" と、idを引数で受ける描画ヘルパー
    // mkSelect('id',…) / selectHtml('id',…) のみ（ヘルパー定義の展開も検証する）。
    const refIds = new Set([
      ...[...allSrc.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map((m) => m[1]),
      ...[...allSrc.matchAll(/getElementById\('([a-z0-9-]+)'\)/g)].map((m) => m[1]),
      ...[...allSrc.matchAll(/querySelector(?:All)?\('#([a-z0-9-]+)/g)].map((m) => m[1])
    ]);
    const idHelpersOk = (src['common.js'] || '').includes('<select id="${id}"')
      && (src['weapon-encyclopedia.js'] || '').includes('<select id="${id}"');
    check('UI対応: id描画ヘルパー（mkSelect/selectHtml）が実際にidを展開する', idHelpersOk);
    const missingIds = [...refIds].filter((id) =>
      !htmlSrc.includes(`id="${id}"`) && !allSrc.includes(`id="${id}"`)
      && !allSrc.includes(`mkSelect('${id}'`) && !allSrc.includes(`selectHtml('${id}'`));
    check('UI対応: $()/getElementById/querySelector参照idはHTML・描画・idヘルパーのいずれかに存在する',
      missingIds.length === 0, missingIds.join(','));
    // 横画面・ラベル配置残課題 2026-12-24 単位1: 外交前倒し・戦術1時間右固定・フェード動的化
    const stratHtml = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8');
    const tacHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const navOrder = ['btn-open-tech', 'btn-open-factions', 'btn-open-logistics-sum', 'btn-open-facility',
      'btn-open-dock', 'btn-open-factory', 'btn-open-convoy', 'btn-open-catalog',
      'btn-open-encyclopedia', 'btn-open-wiki', 'btn-open-start']
      .map((id) => stratHtml.indexOf(`id="${id}"`));
    check('上部メニュー: 戦略ナビは技術戦訓・外交を先頭側、参照系を末尾に置く',
      navOrder.every((v, i) => v >= 0 && (i === 0 || v > navOrder[i - 1])), navOrder.join(','));
    // モーダルのフォーカス管理（2027-01-02）: 全モーダルが管理対象で
    // 開時フォーカス移動・Tab循環・閉時復帰・背後inertの対象になる
    const modalTags = [...(stratHtml + tacHtml)
      .matchAll(/<div id="[a-z-]+" class="modal-backdrop"[^>]*>/g)].map((m) => m[0]);
    check('モーダル: 全モーダルがフォーカス管理対象（data-focus-managed・aria-modal）',
      modalTags.length >= 20 && modalTags.every((tag) =>
        tag.includes('data-focus-managed="1"') && tag.includes('role="dialog"')
        && tag.includes('aria-modal="true"')),
      modalTags.filter((tag) => !tag.includes('data-focus-managed')).join(' '));
    const tacNavEnd = tacHtml.indexOf('</nav>');
    const tacNext = tacHtml.indexOf('id="next-turn-btn"');
    check('上部メニュー: 戦術「1時間進める」はナビ外の右固定領域にある',
      tacNext > tacNavEnd && tacHtml.slice(tacNavEnd, tacNext).includes('header-right'),
      `navEnd=${tacNavEnd} next=${tacNext}`);
    const cssSrc = fs.readFileSync(path.join(root, 'ui/common.css'), 'utf8');
    check('南方上陸導線: レイヤーバーはバー内横スクロール、低高さでは図鑑フィルタ1行化（2026-12-25）',
      /\.layer-bar \{[^}]*overflow-x: auto/.test(cssSrc)
      && /\.layer-btn \{[^}]*flex: 0 0 auto/.test(cssSrc)
      && cssSrc.includes('.enc-filters { flex-wrap: nowrap; overflow-x: auto;'));
    check('横スクロール列フェード: 常時マスクを廃止し動的クラス3種を持つ',
      !/\.header-nav \{[^}]*mask-image/.test(cssSrc)
      && cssSrc.includes('.scroll-fade-r') && cssSrc.includes('.scroll-fade-l ')
      && cssSrc.includes('.scroll-fade-lr'));
    const fadeEl = document.createElement('div');
    const fadeState = () => ['scroll-fade-r', 'scroll-fade-l', 'scroll-fade-lr']
      .filter((c) => fadeEl.classList.contains(c)).join('+') || 'none';
    const setFade = (scrollWidth, clientWidth, scrollLeft) => {
      fadeEl.scrollWidth = scrollWidth; fadeEl.clientWidth = clientWidth; fadeEl.scrollLeft = scrollLeft;
      globalThis.SolomonCommonUI.updateScrollFade(fadeEl);
      return fadeState();
    };
    check('横スクロール列フェード: 溢れなし/先頭/途中/末尾で切り替わる',
      setFade(300, 300, 0) === 'none' && setFade(500, 300, 0) === 'scroll-fade-r'
      && setFade(500, 300, 100) === 'scroll-fade-lr' && setFade(500, 300, 200) === 'none' // 末尾到達=フェードなし（承認仕様。監査2026-12-24）
      && setFade(300, 300, 0) === 'none');
    // 単位3: 航路指定の入口では出港せず、最初の有効な目標指定時に出港する
    const stratAppSrc = src['strategic-app.js'] || '';
    check('航路指定: 入口はモード切替のみで出港・ロック判定は目標指定時',
      stratAppSrc.includes("if ($('btn-strat-route')) $('btn-strat-route').onclick = () => { routeAssignMode = !routeAssignMode; updateAll(); };")
      && stratAppSrc.includes('航路指定中（目標をタップ／再押下で取消）')
      && stratAppSrc.includes("if (f.dockedBaseId && encounterLockBlocks('出港', [f.id])) return;"));
    // 単位2: 端拠点の内寄せ候補とオーバーレイ占有の実寸化
    const stratMapSrc = fs.readFileSync(path.join(root, 'map/strategic-map.js'), 'utf8');
    // 監査2026-12-24: 航路指定の無効目標・ロック非対称・モード残留、フェード対象漏れ
    const commonSrc = fs.readFileSync(path.join(root, 'ui/common.js'), 'utf8');
    check('横画面監査: 自港・港なし拠点タップは無効で停泊・モード維持、ロックは出港時のみ',
      stratAppSrc.includes('は現在停泊中の港です') && stratAppSrc.includes('は港のない拠点のため艦隊は入港できません')
      && !stratAppSrc.includes("encounterLockBlocks('航行命令', [f.id], [hitR.item.id])")
      && stratAppSrc.includes("if (sailFleet.dockedBaseId && encounterLockBlocks('出港', [sailFleet.id])) return;"));
    check('横画面監査: 鼠輸送・定期航路中は航路指定不可、開始・フォールバックでモード解除',
      stratAppSrc.includes('は航路指定できません') && stratAppSrc.includes('選択艦隊が消滅して拠点へフォールバックしたら航路指定モードも解除する'));
    check('横画面監査: フェード対象に技術モーダルのボーナス帯を含む',
      commonSrc.includes('.hoi-bonus-strip') && !commonSrc.includes("want = 'scroll-fade-l';"));
    const solomonSrc2 = fs.readFileSync(path.join(root, 'map/solomon-map.js'), 'utf8');
    check('横画面監査: 離脱海域ラベルは艦隊・拠点の後段、スケールバー占有は文字まで覆う',
      solomonSrc2.includes("drawWithdrawalZones(ctx, w, h, pxPerNm, state?.withdrawalZones, playerSide, occupied, 'label')")
      && solomonSrc2.includes('{ x: 20, y: h - 48, w: bar.sw + 20, h: 24 }'));
    check('初期端ラベル: 内寄せ候補2段とオーバーレイ占有64x39がある',
      stratMapSrc.includes('端拠点専用の内寄せ候補2段')
      && stratMapSrc.includes('w: 64 + sa.left, h: 39') && stratMapSrc.includes('Math.min(269 + offCount * 6, Math.max(0, w - 146 - 2 * Math.max(sa.left, sa.right)))')); // 監査2026-12-24/25＋横画面残り2026-12-26: レイヤーバー実幅269px（監視ボタン追加2026-12-29）＋非表示3文字分、片側73px確保＋セーフエリア
    check('横画面残り: レイヤーバーは低幅でも開閉ボタンと重ならず横スクロールフェード対象',
      cssSrc.includes('max-width: calc(100% - 146px - 2 * max(env(safe-area-inset-left), env(safe-area-inset-right)))')
      && commonSrc.includes('.layer-bar'));
  } catch (e) { check('UI静的対応チェック', false, e.stack); }

  console.log('[ui] DOMスタブ・rAF（セレクタ／親子／イベント）');
  try {
    const box = document.createElement('div');
    box.innerHTML = '<div class="wrap"><button type="button" class="pick" data-kind="a">A</button>'
      + '<input type="checkbox" class="cb" value="1" checked><input type="checkbox" class="cb" value="2"></div>'
      + '<button type="button" class="pick" data-kind="b">B</button>';
    check('DOMスタブ: 子孫セレクタと[attr="値"]が効く',
      box.querySelectorAll('.wrap .pick').length === 1
      && box.querySelectorAll('.wrap .pick')[0].dataset.kind === 'a'
      && box.querySelectorAll('[data-kind="b"]').length === 1
      && box.querySelectorAll('.wrap > .pick').length === 1);
    check('DOMスタブ: :checkedが効き、要素のquerySelectorAllは子孫だけを返す',
      box.querySelectorAll('.cb:checked').map((el) => el.value).join(',') === '1'
      && box.querySelector('.wrap').querySelectorAll('.pick').length === 1
      && box.querySelectorAll('.pick').length === 2);
    let inputFired = 0;
    const searchEl = document.createElement('input');
    searchEl.oninput = () => { inputFired++; };
    searchEl.dispatch('input');
    searchEl.scrollTo({ top: 12, left: 3 });
    searchEl.setSelectionRange(1, 4);
    check('DOMスタブ: dispatchがon<type>全般を呼び、scrollTo/setSelectionRangeが効く',
      inputFired === 1 && searchEl.scrollTop === 12 && searchEl.scrollLeft === 3
      && searchEl.selectionStart === 1 && searchEl.selectionEnd === 4);
    let clicks = 0;
    const hiddenBtn = document.createElement('button');
    hiddenBtn.onclick = () => { clicks++; };
    hiddenBtn.style.display = 'none';
    hiddenBtn.click();
    const hiddenAttrBtn = document.createElement('div');
    hiddenAttrBtn.innerHTML = '<button type="button" hidden>隠</button>';
    hiddenAttrBtn.querySelector('button').onclick = () => { clicks++; };
    hiddenAttrBtn.querySelector('button').click();
    hiddenBtn.style.display = '';
    hiddenBtn.click();
    check('DOMスタブ: display:none・hiddenの要素ではclickが発火しない', clicks === 1, `clicks=${clicks}`);
    let rafRan = false;
    requestAnimationFrame(() => { rafRan = true; });
    await tick();
    check('rAF: キュー消化でコールバックが実行される', rafRan);
  } catch (e) { check('UI DOMスタブ・rAF', false, e.stack); }

  // ---- 戦略画面: 起動ヘルパ ----
  // app再起動はページ再読込に相当するため、前ページのrAF残りは破棄する
  const runApp = (file) => {
    cancelAnimationFrames?.();
    return vm.runInThisContext(fs.readFileSync(path.join(root, file), 'utf8'), { filename: file });
  };
  let bootError = null;
  globalThis.__PWS_RENDER_BOOT_ERROR__ = (m) => { bootError = m; };
  // 初回は実描画（drawStrategicMap）を通し、以降のシナリオは描画だけ省略して高速化する
  const realDraw = globalThis.SolomonStrategicMap.drawStrategicMap;
  let drawCalls = 0;
  const stubDraw = () => { globalThis.SolomonStrategicMap.drawStrategicMap = () => { drawCalls++; }; };

  // ロング限定化（2027-01-02）: 既存経路は解錠状態で検証する。
  // 合言葉平文は書かず、crypto.subtle のダイジェストを正しいハッシュ値へ
  // 差し替えて解錠を注入する。未解錠回帰は opts.unlocked=false で起動する
  const DEV_HASH_HEX = '9781b257b69aa798897f96cc880015666816228f70e96991213f9ee3fbff7307';
  const setCryptoStub = (mode) => {
    const subtle = mode === null ? undefined : {
      digest: async () => {
        const hex = mode ? DEV_HASH_HEX : '0'.repeat(64);
        const bytes = new Uint8Array(hex.match(/../g).map((h) => parseInt(h, 16)));
        return bytes.buffer;
      }
    };
    Object.defineProperty(globalThis, 'crypto', {
      value: subtle ? { subtle } : {}, configurable: true, writable: true
    });
  };
  async function bootStrategic(state, opts = {}) {
    bootError = null;
    domStub.resetDom('strategic.html');
    localStorage.clear(); sessionStorage.clear();
    globalThis.location.hash = opts.hash || '';
    globalThis.location.pathname = '/strategic.html'; globalThis.location.search = '';
    const unlocked = opts.unlocked !== false;
    if (unlocked) {
      setCryptoStub(true);
      localStorage.setItem('pacificwar_dev_passphrase', 'test-dummy');
    } else if (opts.cryptoValid) {
      // フラグメント照合成功の検証用（合言葉平文は使わない）
      setCryptoStub(true);
    } else {
      setCryptoStub(opts.noSubtle ? null : false);
    }
    if (opts.consent !== false) {
      localStorage.setItem('pacificwar_start_consent_version', '2027-01-02-1');
    }
    if (opts.guide !== false) {
      // 既存テストは遊び方誘導ウィンドウを既読として開始経路を検証する
      localStorage.setItem('pacificwar_scenario_guide_hidden_short_1941_12_07_pearl_harbor', '2027-01-02-1');
      localStorage.setItem('pacificwar_scenario_guide_hidden_short_1942_08_24', '2027-01-02-1');
    }
    if (opts.preset) {
      for (const [k, v] of Object.entries(opts.preset)) localStorage.setItem(k, v);
    }
    if (state) localStorage.setItem('pacificwar_strategic_save', api.exportStrategicSaveData(state));
    runApp('ui/strategic-app.js');
    await tick(); await tick();
    check('UI戦略: app起動でブートエラーが出ていない', !bootError, String(bootError));
    if (state && unlocked) {
      $('tab-menu-load').click();
      const slotBtn = $('load-slot-container').querySelectorAll('[data-load-slot]')[0];
      // 読込失敗をサイレントに読み飛ばさない: スロット描画と再開完了を明示チェックする
      check('UI戦略: セーブスロットが描画される', Boolean(slotBtn),
        $('load-slot-container').innerHTML.slice(0, 200));
      if (slotBtn) slotBtn.click();
      check('UI戦略: セーブ読込が完了しスタート画面が閉じる',
        Boolean(slotBtn) && !bootError && $('start-screen').classList.contains('hidden')
        && $('strat-log').innerHTML.includes('再開しました'),
        `bootError=${bootError} log=${$('strat-log').innerHTML.slice(0, 200)}`);
    }
    return bootError;
  }
  const detail = () => collect($('strat-detail')?.innerHTML);
  const hasBtn = (html, id) => html.includes(`id="${id}"`);
  const btnDisabled = (html, id) => new RegExp(`id="${id}"[^>]*disabled`).test(html);
  function selectStrat(kind, id) {
    const jump = $('strat-jump');
    jump.value = `${kind}:${id}`;
    jump.onchange();
    return detail();
  }
  const newState = () => world.createStrategicScenarioState('long_1935_01_01', 'JP');
  const jpFleet = (st) => st.fleets.find((f) => f.owner === 'JP');
  const placeFleet = (f, base, dLat = 0.3, dLon = 0.3) => {
    f.lat = base.lat + dLat; f.lon = base.lon + dLon; f.dockedBaseId = null; f.waypoints = [];
  };
  const troops = () => [{ id: 'ui_t1', name: '上陸隊', owner: 'JP', category: 'infantry', manpower: 7000, orgPct: 100, equipment: {} }];
  const makeMidgetMother = (f, count) => {
    const ship = { ...f.ships[0], classKey: 'i361_ss', name: '伊361', midgetCount: count };
    f.ships = [ship, ...f.ships.slice(1)];
  };
  const unlockMidget = (st) => {
    st.factions.JP.unlockedTechs = [...new Set([...(st.factions.JP.unlockedTechs || []), 'jp_midget_sub'])];
  };

  console.log('[ui] 戦略画面: 実起動・新規開始');
  try {
    const err = await bootStrategic(null);
    check('UI戦略: app本体が実HTMLのidで起動し初期描画できる', !err && detail().length > 1000, String(err));
    check('UI戦略: シナリオカードが描画され開始ボタンが配線されている',
      $('scenario-list-container').innerHTML.includes('data-sc-id="long_1935_01_01"') && typeof $('btn-start-new-game').onclick === 'function');
    $('btn-start-new-game').click();
    await tick();
    const baseHtml = detail();
    check('UI戦略: 新規開始で自軍本土拠点の編成・施設・備蓄ボタンが出る',
      hasBtn(baseHtml, 'btn-base-facility') && hasBtn(baseHtml, 'btn-base-pool') && baseHtml.includes('data-form-unit='));
    const fleetOpt = $('strat-jump').options.find((o) => o.value.startsWith('fleet:'));
    const fleetHtml = selectStrat('fleet', fleetOpt.value.slice(6));
    check('UI戦略: 在泊艦隊は出港・積載が出て上陸・入港は出ない',
      hasBtn(fleetHtml, 'btn-strat-undock') && hasBtn(fleetHtml, 'btn-open-load')
      && !hasBtn(fleetHtml, 'btn-amphib-landing') && !hasBtn(fleetHtml, 'btn-strat-dock'));
    stubDraw();
  } catch (e) { check('UI戦略: 実起動', false, e.stack); stubDraw(); }

  console.log('[ui] 真珠湾攻撃ショートシナリオ: 選択から判定まで');
  try {
    await bootStrategic(null);
    const pearlCard = $('scenario-list-container')
      .querySelectorAll('[data-sc-id]')
      .find((el) => el.dataset.scId === 'short_1941_12_07_pearl_harbor');
    check('UI真珠湾: シナリオカードが選択可能（準備中ではない）',
      Boolean(pearlCard) && pearlCard.dataset.scDis === '0'
      && $('scenario-list-container').innerHTML.includes('真珠湾攻撃')
      && !$('scenario-list-container').innerHTML.includes('真珠湾攻撃（準備中）'));
    pearlCard.click();
    $('btn-start-new-game').click();
    await tick();
    const phUi = globalThis.SolomonPearlHarborUI;
    const phState = phUi.getState();
    check('UI真珠湾: 開始で甲標的侵入フェーズ（5隻・06:00）から入れる',
      phUi.isOpen() && phState && phState.phase === 'midget'
      && phState.midgets.length === 5 && phState.clock === '06:00'
      && Boolean($('pearl-harbor-screen'))
      && $('ph-phase').textContent.includes('甲標的')
      && $('ph-midget-panel').innerHTML.includes('湾口接近中')
      && !$('ph-midget-panel').innerHTML.includes('infiltrating'));
    // 初期拡大率B案（2026-12-30）: 序盤は1.75倍のフェーズ別初期表示から入る
    check('UI真珠湾: 初期表示は序盤1.75倍（B案）',
      phUi.getView()?.scale === 1.75 && phUi.getView()?.initialPhase === 'midget');
    // 地図非表示回帰（2026-12-30実機）: 本文がflex-wrap:wrapだと行高さが
    // 右パネルの内容高さで決まり地図領域が画面外へ伸びる。単一行＋高さ拘束を固定する
    const phCss = fs.readFileSync(path.join(root, 'ui/common.css'), 'utf8');
    const phScreenHtml = $('pearl-harbor-screen').innerHTML;
    check('UI真珠湾: 地図領域の高さが画面内に拘束される（wrap行高さ欠陥の回帰）',
      phScreenHtml.includes('class="ph-body"')
      && phScreenHtml.includes('class="ph-map-wrap"')
      && phScreenHtml.includes('class="ph-aside"')
      // ヘッダーは1行化済みで、画面HTMLにflex-wrap:wrapは残らない
      && !phScreenHtml.includes('flex-wrap:wrap')
      && phScreenHtml.includes('class="ph-header"')
      && phScreenHtml.includes('id="ph-panel-toggle"'),
      phScreenHtml.slice(0, 200));
    // UI改善項目13: タップ領域36px底上げとセーフエリア残り
    check('UI真珠湾UI13: ボタン・セレクト36pxとズーム行セーフエリア',
      phCss.includes('#pearl-harbor-screen button, #pearl-harbor-screen select { min-height: 36px; }')
      && phCss.includes('.ph-zoom-row {')
      && phCss.includes('env(safe-area-inset-bottom)')
      && phScreenHtml.includes('class="ph-zoom-row"')
      // 監査2026-12-31: 例外値の詳細度・インライン32px残り・候補内スクロール
      && phCss.includes('#pearl-harbor-screen .ph-header button { min-height: 34px; }')
      && phCss.includes('#pearl-harbor-screen .ph-event-banner-head button { min-height: 40px; }')
      && !fs.readFileSync(path.join(root, 'ui/pearl-harbor-ui.js'), 'utf8')
        .includes('min-height:32px')
      && fs.readFileSync(path.join(root, 'ui/pearl-harbor-ui.js'), 'utf8')
        .includes('max-height:min(180px,38dvh);overflow-y:auto;'));
    check('UI真珠湾: レイアウトCSSが単一行・高さ拘束・縦画面積み上げを持つ',
      /\.ph-body \{[^}]*flex-wrap: nowrap;[^}]*min-height: 0;[^}]*overflow: hidden;/.test(phCss)
      && /\.ph-map-wrap \{[^}]*min-height: 0;[^}]*max-height: 100%;/.test(phCss)
      && /\.ph-aside \{[^}]*min-height: 0;[^}]*max-height: 100%;[^}]*overflow-y: auto;/.test(phCss)
      && /@media \(max-width: 640px\) \{[\s\S]*?\.ph-body \{ flex-direction: column; \}/.test(phCss)
      && /\.ph-header \{[^}]*flex: 0 0 calc\(40px \+ env\(safe-area-inset-top\)\);[^}]*flex-wrap: nowrap;/.test(phCss)
      && /\.ph-panel-closed \.ph-aside \{ display: none; \}/.test(phCss)
      && /\.ph-panel-closed #ph-panel-toggle \{[^}]*flex: 0 0 calc\(44px/.test(phCss));
    // UI改善項目14・15: 遊び方・全画面入口と数値の尺度・意味
    {
      const phUiSrc = fs.readFileSync(path.join(root, 'ui/pearl-harbor-ui.js'), 'utf8');
      check('UI真珠湾UI14: ヘッダーに遊び方・全画面入口があり既存共通入口へ配線される',
        Boolean($('ph-help')) && Boolean($('ph-fullscreen'))
        && $('ph-help').textContent.includes('遊び方')
        && $('ph-fullscreen').textContent.includes('全画面')
        && phUiSrc.includes("openWikiLazy('intro', 'pearlHarbor')")
        && phUiSrc.includes("bindFullscreenButton('ph-fullscreen'"));
      $('ph-help').click();
      await tick();
      check('UI真珠湾UI14: 遊び方でwikiモーダルが開き真珠湾の章が出る',
        $('wiki-modal').classList.contains('open')
        && ($('wiki-modal-body').innerHTML.includes('真珠湾攻撃ショートの遊び方')
          || $('wiki-modal-body').innerHTML.includes('読み込んでいます')));
      $('wiki-modal').classList.remove('open');
      check('UI真珠湾UI15: 電池・姿勢・発覚報告・即応度・得点に尺度と意味が出る',
        /電池 \d+\/100（現在の姿勢で約\d+ターン分）/.test($('ph-midget-panel').innerHTML)
        && $('ph-midget-panel').innerHTML.includes('姿勢の目安')
        && $('ph-midget-panel').innerHTML.includes('発覚報告はまだありません')
        && !$('ph-midget-panel').innerHTML.includes('reportScore')
        && $('ph-unit-detail').innerHTML.includes('米軍即応度:')
        && $('ph-unit-detail').innerHTML.includes('対空')
        && /判定の目安|あと\d+点で|目安\d+点/.test($('ph-score').title || ''));
      // 項目14・15監査: 667幅ヘッダー圧縮、入口の失敗時案内、
      // 警報成立予定ターンの帯表示、電池ターン数の境界、滑走路段階
      check('UI真珠湾UI14監査: 667幅ヘッダー圧縮と入口の失敗時案内',
        phCss.includes('@media (max-width: 760px)')
        && phCss.includes('.ph-phase, .ph-deadline { font-size: 10px; }')
        && phCss.includes('.ph-header button { padding: 0 3px; font-size: 10px; }')
        && phUiSrc.includes("document.getElementById('wiki-modal')")
        && phUiSrc.includes('お使いのブラウザは全画面表示に対応していません'));
      {
        const st = phUi.getState();
        const savedAlertTurn = st.alertTurn;
        const savedPreAlert = st.preAlertMinute;
        const savedBattery = st.midgets[0].battery;
        const savedRunway = st.airfields[0].runwayDamage;
        st.alertTurn = st.turn + 2; // 成立予定（未来）では「成立」と言わない
        st.preAlertMinute = 500;
        st.midgets[0].battery = 7; // 通常航行3.5/ターンで動けるのは1ターン
        st.airfields[0].runwayDamage = 85;
        document.querySelectorAll('[data-ph-unit]')[0].click();
        const bandOk = $('ph-midget-panel').innerHTML.includes('一般警報が伝わり始めています')
          && !$('ph-midget-panel').innerHTML.includes('一般警報が成立しています')
          && $('ph-midget-panel').innerHTML.includes('電池 7/100（現在の姿勢で約1ターン分）');
        const targetToggle = [...document.querySelectorAll('[data-ph-section]')]
          .find((el) => el.dataset.phSection === 'target');
        if (targetToggle) targetToggle.click();
        const runwayOk = $('ph-target-panel').innerHTML
          .includes('深刻な被害（新たな戦闘機発進が止まる水準）')
          && $('ph-target-panel').innerHTML.includes('正確な損傷値や機数ではなく')
          && !$('ph-target-panel').innerHTML.includes('SBDなど到着機');
        if (targetToggle) {
          const again = [...document.querySelectorAll('[data-ph-section]')]
            .find((el) => el.dataset.phSection === 'target');
          if (again) again.click();
        }
        st.alertTurn = savedAlertTurn;
        st.preAlertMinute = savedPreAlert;
        st.midgets[0].battery = savedBattery;
        st.airfields[0].runwayDamage = savedRunway;
        document.querySelectorAll('[data-ph-unit]')[0].click();
        check('UI真珠湾UI15監査: 警報帯・電池境界・滑走路段階の表示が正確',
          bandOk && runwayOk,
          `${bandOk} / ${runwayOk} / ${$('ph-midget-panel').innerHTML.slice(0, 160)}`);
      }
    }
    // UI改善項目16・17: 文面統一と選択・魚雷可否の視覚手がかり
    {
      const detailHtml = $('ph-unit-detail').innerHTML;
      const listHtml = $('ph-unit-list').innerHTML;
      check('UI真珠湾UI16: 状態語・飛行場所属・艦種・魚雷印の文面が統一される',
        $('ph-phase').textContent.includes('ターン')
        && !/\dT$/.test($('ph-phase').textContent)
        && detailHtml.includes('待機中')
        && detailHtml.includes('ヒッカム陸軍飛行場')
        && detailHtml.includes('ホイーラー陸軍飛行場')
        && detailHtml.includes('ベローズ陸軍補助飛行場（マップ外）')
        && detailHtml.includes('パイロ（弾薬艦・無傷・×魚雷不可）')
        && detailHtml.includes('キャスター（補給艦・無傷・×魚雷不可）')
        && detailHtml.includes('△魚雷可')
        && !detailHtml.includes('施設目標'),
        detailHtml.slice(0, 200));
      check('UI真珠湾UI17: 選択中中隊が一覧・詳細で▶印と文字で分かる',
        listHtml.includes('▶選択中')
        && listHtml.includes('aria-current="true"')
        && detailHtml.includes('▶選択中')
        && detailHtml.includes('現在目標: ▶'));
      // 中隊を選び直すと現在目標が地図の選択表示へ同期する
      // （選択目標ラベルはlayoutLabels側で▶付きになる。catalog-mapで検証）
      const secondUnit = document.querySelectorAll('[data-ph-unit]')[1];
      if (secondUnit) secondUnit.click();
      const firstUnit = document.querySelectorAll('[data-ph-unit]')[0];
      if (firstUnit) firstUnit.click();
      check('UI真珠湾UI17: 中隊選択で詳細の現在目標が追随する',
        $('ph-unit-detail').innerHTML.includes('▶選択中'));
    }
    // 右パネルexact表示と地図粗化の統一: 正確な損傷値・機数を出さない
    {
      const st = phUi.getState();
      const ship = st.ships[0];
      const field = st.airfields[0];
      const facility = st.facilities[0];
      const saved = {
        damage: ship.damage, fire: ship.fire, flooding: ship.flooding,
        torpedoHits: ship.torpedoHits, bombHits: ship.bombHits,
        parked: field.parked, destroyed: field.destroyed,
        damagedAircraft: field.damagedAircraft,
        runwayDamage: field.runwayDamage, scrambled: field.scrambled,
        facilityDamage: facility.damage
      };
      ship.damage = 37; ship.fire = 63; ship.flooding = 41;
      ship.torpedoHits = 2; ship.bombHits = 3;
      // 火災だけある小型艦も列挙され「無傷」と言わない（監査2026-12-31）
      const smallShip = st.ships.find((x) => x.kind === 'destroyer');
      const smallSaved = { damage: smallShip.damage, fire: smallShip.fire,
        flooding: smallShip.flooding, status: smallShip.status };
      smallShip.damage = 0; smallShip.fire = 80; smallShip.flooding = 0;
      // 駐機が尽きた飛行場へ「密集駐機」を残さない
      const emptyField = st.airfields[1];
      const emptySaved = { parked: emptyField.parked,
        denseParking: emptyField.denseParking };
      emptyField.parked = 0; emptyField.denseParking = true;
      field.parked = 47; field.destroyed = 23; field.damagedAircraft = 11;
      field.runwayDamage = 63; field.scrambled = 8;
      facility.damage = 37;
      const toggle = [...document.querySelectorAll('[data-ph-section]')]
        .find((el) => el.dataset.phSection === 'target');
      if (toggle) toggle.click();
      const panelHtml = $('ph-target-panel').innerHTML;
      const phUiSrc = fs.readFileSync(path.join(root, 'ui/pearl-harbor-ui.js'), 'utf8');
      const coarseOk = !panelHtml.includes('損傷 37')
        && !panelHtml.includes('魚雷2・爆弾3命中')
        && !panelHtml.includes('駐機 47')
        && !panelHtml.includes('破壊 23機')
        && !panelHtml.includes('損傷 11機')
        && !panelHtml.includes('滑走路損傷 63')
        && !panelHtml.includes('発進 8機')
        && panelHtml.includes('駐機 中程度')
        && panelHtml.includes('破壊 少なめ')
        && panelHtml.includes('損傷機 少なめ')
        && panelHtml.includes('発進 わずか')
        && /小破|中破|大破/.test(panelHtml)
        && panelHtml.includes(`${smallShip.name}: 被害・全艦炎上に近い火災`)
        && panelHtml.includes('ダウンズ: 無傷 ｜ ×魚雷不可（乾ドック内）')
        && panelHtml.includes('病院船ソレース（攻撃対象外）')
        && !panelHtml.includes('ソレース:')
        && !(panelHtml.split(`${emptyField.name}:`)[1] || '')
          .split('<div>')[0].includes('密集駐機')
        && !phUiSrc.includes('${a.parked}/')
        && !phUiSrc.includes('torpedoHits}・爆弾');
      const again = [...document.querySelectorAll('[data-ph-section]')]
        .find((el) => el.dataset.phSection === 'target');
      if (again) again.click();
      Object.assign(ship, {
        damage: saved.damage, fire: saved.fire, flooding: saved.flooding,
        torpedoHits: saved.torpedoHits, bombHits: saved.bombHits
      });
      Object.assign(field, {
        parked: saved.parked, destroyed: saved.destroyed,
        damagedAircraft: saved.damagedAircraft,
        runwayDamage: saved.runwayDamage, scrambled: saved.scrambled
      });
      facility.damage = saved.facilityDamage;
      Object.assign(smallShip, smallSaved);
      Object.assign(emptyField, emptySaved);
      document.querySelectorAll('[data-ph-unit]')[0].click();
      check('UI真珠湾右パネル統一: 正確な損傷値・機数を出さず段階語と帯で示す',
        coarseOk, panelHtml.slice(0, 240));
    }
    // 甲標的の姿勢指定がUI経路で届く
    const stanceSel = document.querySelectorAll('[data-ph-midget-stance]')[0];
    stanceSel.value = 'cautious';
    stanceSel.onchange();
    check('UI真珠湾: 甲標的の航行姿勢を指定できる',
      phUi.getState().midgets[0].stance === 'cautious');
    // 中隊選択→目標・攻撃時刻の命令確定（兵装は史実配分で固定）
    const unitBtn = document.querySelectorAll('[data-ph-unit]')[0];
    unitBtn.click();
    check('UI真珠湾項目7: 目標セレクトが分類され粗い状態が併記され兵装セレクトがない',
      !$('ph-order-loadout')
      && $('ph-unit-detail').innerHTML.includes('<optgroup label="戦艦">')
      && $('ph-unit-detail').innerHTML.includes('<optgroup label="巡洋艦">')
      && $('ph-unit-detail').innerHTML.includes('<optgroup label="駆逐艦">')
      && $('ph-unit-detail').innerHTML.includes('<optgroup label="その他艦艇">')
      && $('ph-unit-detail').innerHTML.includes('<optgroup label="飛行場">')
      && $('ph-unit-detail').innerHTML.includes('<optgroup label="施設">')
      && $('ph-unit-detail').innerHTML.includes('無傷')
      && !/損傷\d/.test($('ph-unit-detail').innerHTML)
      && $('ph-unit-detail').innerHTML.includes('史実配分で固定'));
    // C案（2026-12-31）: 目標セレクト105件（艦95＋飛行場7＋施設3）、
    // ソレースは出ず、ビショップ・ポイント4隻とスワン注記が出る
    check('UI真珠湾C案: 目標セレクト105件でソレース除外・沿岸掃海艇とスワン注記あり', (() => {
      const html = $('ph-unit-detail').innerHTML;
      const targetHtml = (html.split('id="ph-order-target"')[1] || '').split('</select>')[0];
      const options = (targetHtml.match(/<option /g) || []).length;
      return options === 105
        && !targetHtml.includes('value="solace"')
        && ['cockatoo', 'crossbill', 'condor', 'reedbird', 'swan']
          .every((id) => targetHtml.includes(`value="${id}"`))
        && targetHtml.includes('×魚雷不可（マリン鉄道上）');
    })());
    check('UI真珠湾項目8残り: 混雑プレビューが確定前に表示され変更で更新される',
      $('ph-order-congestion').textContent.includes('混雑見込み')
      && $('ph-order-congestion').textContent.includes('%')
      && (() => {
        const before = $('ph-order-congestion').textContent;
        $('ph-order-target').value = 'nevada';
        $('ph-order-target').onchange();
        return $('ph-order-congestion').textContent.includes('混雑見込み')
          && $('ph-order-congestion').textContent !== before;
      })(), `${$('ph-order-target')?.value} / ${$('ph-order-turn')?.value} / ${$('ph-order-congestion')?.textContent}`);
    $('ph-order-target').value = 'maryland';
    $('ph-order-apply').click();
    check('UI真珠湾: 中隊の目標指定が命令として確定する',
      phUi.getState().units[0].targetId === 'maryland'
      && $('ph-notice').textContent.includes('命令を確定'));
    const realConfirmPearl = globalThis.confirmDialog;
    const pearlConfirmMsgs = [];
    globalThis.confirmDialog = async (msg) => { pearlConfirmMsgs.push(msg); return true; };
    $('ph-advance-milestone').click();
    await tick();
    check('UI真珠湾: 節目進行で航空フェーズ（07:45）へ接続する',
      phUi.getState().phase === 'air' && phUi.getState().clock === '07:45');
    // 初期表示のままなら航空フェーズの初期表示（1.45倍）へ自動で切り替わる
    check('UI真珠湾: フェーズ移行で初期表示が航空1.45倍（B案）へ切り替わる',
      phUi.getView()?.scale === 1.45 && phUi.getView()?.initialPhase === 'air');
    // 掃射複数回: 第1波制空隊の1回目掃射後、中隊詳細から中止できる
    $('ph-advance').click(); await tick();
    $('ph-advance').click(); await tick();
    $('ph-advance').click(); await tick();
    const strafeFighter = phUi.getState().units
      .find((u) => u.wave === 1 && u.role === 'fighter');
    const fighterBtn = document.querySelectorAll('[data-ph-unit]')
      .find((b) => b.dataset.phUnit === strafeFighter.id);
    if (fighterBtn) fighterBtn.click();
    check('UI真珠湾掃射複数回: 掃射中の中隊詳細に回数と中止ボタンが出て中止できる',
      strafeFighter.status === 'attacking' && strafeFighter.strafePasses === 1
      && Boolean($('ph-order-abort'))
      && $('ph-unit-detail').innerHTML.includes('機銃掃射 1/3回実施済み')
      && (() => {
        $('ph-order-abort').click();
        return strafeFighter.status === 'returning'
          && $('ph-notice').textContent.includes('中止');
      })(),
      `${strafeFighter.status}/${strafeFighter.strafePasses}`);
    $('ph-advance-milestone').click();
    await tick();
    $('ph-advance-milestone').click();
    await tick();
    check('UI真珠湾: 第3波の決定パネルが09:10に表示される',
      phUi.getState().turn === 18 && Boolean($('ph-third-launch'))
      && $('ph-third-wave').innerHTML.includes('第3波を実施しますか'));
    $('ph-third-decline').click();
    $('ph-advance-milestone').click();
    await tick();
    check('UI真珠湾: 終了まで進めると勝敗判定が表示される',
      phUi.getState().finished === true
      && $('ph-judgment').innerHTML.includes('判定:')
      && /大勝利|勝利|引き分け|敗北/.test($('ph-judgment').innerHTML)
      && $('ph-advance').disabled === true,
      $('ph-judgment').innerHTML.slice(0, 200));
    // 独自イベント16: 終了時に発火したイベントの時系列（作戦の記録）が出る
    // 件数が多い場合は既定で折りたたみ、見出しと件数で存在を示す（監査2026-12-31）
    check('UI真珠湾16: 終了時に作戦の記録（発火イベントの時系列）が出る',
      $('ph-judgment').innerHTML.includes('作戦の記録')
      && (/\d+件/.test($('ph-judgment').innerHTML)
        || $('ph-judgment').innerHTML.includes('トラ・トラ・トラ')));
    // 判定画面の結果別イラストv2: 終了時に判定に応じたバナーが出て、
    // 読み込み失敗時は画像だけ隠れて判定文字が残る
    const judgmentArt = globalThis.SolomonPearlHarborJudgmentArt;
    check('UI真珠湾判定絵: 判定4段階すべてにイラストが登録され未知の判定はnull',
      ['大勝利', '勝利', '引き分け', '敗北'].every((r) =>
        /^assets\/pearl-harbor-judgment\/[a-z_]+\.svg\?v=[0-9a-f]{8}$/.test(judgmentArt.path(r) || ''))
      && judgmentArt.path('大敗北') === null
      && judgmentArt.size('大勝利').join('x') === '1280x549'
      && ['great_victory', 'victory', 'draw', 'defeat'].every((k) =>
        fs.existsSync(path.join(root, 'assets', 'pearl-harbor-judgment', `${k}.svg`))));
    check('UI真珠湾判定絵: 終了時の判定区画にバナーと判定文字・得点・失敗時フォールバックが出る',
      $('ph-judgment').innerHTML.includes('ph-judgment-art')
      && $('ph-judgment').innerHTML.includes('assets/pearl-harbor-judgment/')
      && $('ph-judgment').innerHTML.includes('ph-judgment-art-rank')
      && $('ph-judgment').innerHTML.includes('ph-judgment-art-score')
      && $('ph-judgment').innerHTML.includes("onerror=\"this.style.display='none';\""),
      $('ph-judgment').innerHTML.slice(0, 300));
    // 結果判定画面（ソロモン型モーダル、2027-01-02）: 終了遷移で自動表示され、
    // 最終総合評価・内訳・戦果損耗・作戦の記録が出て、閉じて開き直せる
    check('UI真珠湾結果画面: 終了で自動表示され判定・内訳・記録が出る',
      phUi.isResultModalOpen()
      && $('ph-result-title').textContent.includes('【作戦終了】戦果・勝敗判定')
      && $('ph-result-body').innerHTML.includes('最終総合評価')
      && /判定: (大勝利|勝利|引き分け|敗北)（\d+点）/.test($('ph-result-body').innerHTML)
      && $('ph-result-body').innerHTML.includes('得点内訳')
      && $('ph-result-body').innerHTML.includes('艦艇戦果')
      && $('ph-result-body').innerHTML.includes('沈没・転覆・使用不能')
      && $('ph-result-body').innerHTML.includes('作戦の記録')
      && $('ph-result-body').innerHTML.includes('四捨五入')
      && !/損傷\s*\d+\s*\/\s*\d+/.test($('ph-result-body').innerHTML),
      $('ph-result-body').innerHTML.slice(0, 240));
    $('ph-result-map').click();
    const resultClosed = !phUi.isResultModalOpen();
    $('ph-result-open').click();
    const resultReopened = phUi.isResultModalOpen();
    $('ph-result-close').click();
    check('UI真珠湾結果画面: 閉じて右パネルから開き直せる',
      resultClosed && resultReopened && !phUi.isResultModalOpen());
    // 結果画面監査（2027-01-02）: 内訳全項目・右パネル丸め注記・Tab閉じ込め・
    // 背景ドラッグ・画面外Escape・切断された戻り先・改竄セーブ・450点ちょうど・
    // 最初から確認キャンセル／確定・横画面フッター常時表示
    $('ph-result-open').click();
    check('UI真珠湾結果画面監査: 内訳7項目を0含め全て出し右パネルにも丸め注記がある',
      ['艦艇戦果', '基地航空隊戦果', '航路閉塞（ネバダ座礁）', '甲標的戦果',
        '施設戦果', '第3波の代償', '日本軍損失', '実施なし・0点']
        .every((label) => $('ph-result-body').innerHTML.includes(label))
      && $('ph-judgment').innerHTML.includes('四捨五入'),
      $('ph-result-body').innerHTML.slice(0, 300));
    $('ph-result-title-btn').focus();
    const resultTabEv = $('ph-result-title-btn').dispatch('keydown', { key: 'Tab' });
    const resultTabTrap = resultTabEv.defaultPrevented
      && document.activeElement.id === 'ph-result-close';
    const resultShiftEv = $('ph-result-close')
      .dispatch('keydown', { key: 'Tab', shiftKey: true });
    const resultShiftTrap = resultShiftEv.defaultPrevented
      && document.activeElement.id === 'ph-result-title-btn';
    $('ph-result-body').dispatch('pointerdown');
    $('ph-result-modal').dispatch('pointerup');
    $('ph-result-modal').dispatch('click');
    const resultDragKeeps = phUi.isResultModalOpen();
    $('ph-result-modal').dispatch('pointerdown');
    $('ph-result-modal').dispatch('pointerup');
    $('ph-result-modal').dispatch('click');
    check('UI真珠湾結果画面監査: Tabが循環し背景ドラッグでは閉じず背景クリックで閉じる',
      resultTabTrap && resultShiftTrap && resultDragKeeps && !phUi.isResultModalOpen(),
      `${resultTabTrap}/${resultShiftTrap}/${resultDragKeeps}`);
    $('ph-result-open').click();
    $('ph-close').focus();
    $('ph-close').dispatch('keydown', { key: 'Escape' });
    check('UI真珠湾結果画面監査: フォーカスが画面外でもEscapeで閉じて開き直しボタンへ戻る',
      !phUi.isResultModalOpen() && document.activeElement.id === 'ph-result-open',
      document.activeElement.id);
    $('ph-result-open').click();
    document.querySelectorAll('[data-ph-section]')
      .find((b) => b.dataset.phSection === 'judgment').click();
    const resultDetachedGone = !$('ph-result-open');
    $('ph-result-close').click();
    const resultDetachedFocus = document.activeElement.id === 'ph-close';
    document.querySelectorAll('[data-ph-section]')
      .find((b) => b.dataset.phSection === 'judgment').click();
    check('UI真珠湾結果画面監査: 戻り先が再描画で消えたら代替ボタンへフォーカスする',
      resultDetachedGone && resultDetachedFocus && Boolean($('ph-result-open')),
      `${resultDetachedGone}/${document.activeElement.id}`);
    const resultTamper = JSON.parse(JSON.stringify(phUi.getState()));
    resultTamper.ships[0].name = '<img src=x onerror=alert(1)>';
    resultTamper.ships[0].status = 'sunk';
    resultTamper.stats.japaneseLost = '<script>alert(2)</script>';
    resultTamper.airfields[0].destroyed = '999999';
    if (resultTamper.log[0]) resultTamper.log[0].message = '<svg onload=alert(3)>';
    localStorage.setItem('pacificwar_pearl_harbor_save',
      JSON.stringify({ version: 2, savedAt: Date.now(), state: resultTamper }));
    phUi.close(); phUi.open();
    check('UI真珠湾結果画面監査: 改竄した終了済みセーブでもXSS文字列が出ず自動表示する',
      phUi.isResultModalOpen()
      && !$('ph-result-body').innerHTML.includes('<img src=x')
      && !$('ph-result-body').innerHTML.includes('<script>')
      && !$('ph-result-body').innerHTML.includes('<svg onload')
      && !$('ph-judgment').innerHTML.includes('<img src=x')
      && /判定: (大勝利|勝利|引き分け|敗北)（\d+点）/.test($('ph-result-body').innerHTML),
      $('ph-result-body').innerHTML.slice(0, 240));
    const resultExact = JSON.parse(JSON.stringify(phUi.getState()));
    const resultEngine = globalThis.SolomonPearlHarborScenario;
    for (const ship of resultExact.ships) {
      ship.status = ship.berth === 'drydock' ? 'drydock' : 'moored';
      ship.damage = 0; ship.fire = 0; ship.flooding = 0;
    }
    for (const field of resultExact.airfields) {
      field.destroyed = 0; field.damagedAircraft = 0;
      field.parked = field.initialParked; field.scrambled = 0;
    }
    for (const facility of resultExact.facilities) {
      facility.damage = 0; facility.status = 'intact';
    }
    resultExact.stats.japaneseLost = 0;
    resultExact.stats.japaneseDamaged = 0;
    resultExact.stats.midgetTorpedoHits = 0;
    resultExact.stats.midgetEntered = 0;
    // 沈没艦を足して450点を少し超えたところから、損傷機数（0.5点刻み）で
    // ちょうど450点へ寄せる（セーブ検証の上限内）
    for (const ship of resultExact.ships) {
      if (resultEngine.judge(resultExact).score > 500) break;
      if (ship.nonTarget) continue;
      ship.status = ship.berth === 'drydock' ? 'disabled' : 'sunk';
      ship.damage = 140;
    }
    let resultGuard = 0;
    while (resultEngine.judge(resultExact).score !== 450 && resultGuard++ < 400) {
      resultExact.stats.japaneseDamaged++;
    }
    localStorage.setItem('pacificwar_pearl_harbor_save',
      JSON.stringify({ version: 2, savedAt: Date.now(), state: resultExact }));
    phUi.close(); phUi.open();
    check('UI真珠湾結果画面監査: ちょうど450点は「0点上回りました」にならない',
      phUi.isResultModalOpen()
      && $('ph-result-body').innerHTML.includes('判定: 大勝利（450点）')
      && $('ph-result-body').innerHTML.includes('ちょうど大勝利の目安450点に達しました')
      && !$('ph-result-body').innerHTML.includes('0点上回りました'),
      $('ph-result-body').innerHTML.slice(0, 300));
    globalThis.confirmDialog = async () => false;
    $('ph-result-restart').click(); await tick(); await tick();
    const resultCancelKeeps = phUi.isResultModalOpen() && phUi.getState().finished
      && document.activeElement.id === 'ph-result-restart';
    globalThis.confirmDialog = async () => true;
    $('ph-result-restart').click(); await tick(); await tick();
    check('UI真珠湾結果画面監査: 最初からキャンセルで画面が残り確定で新規開始へ移る',
      resultCancelKeeps && !phUi.isResultModalOpen() && !phUi.getState().finished
      && phUi.getState().phase === 'midget'
      && document.activeElement.id === 'ph-advance',
      `${resultCancelKeeps}/${document.activeElement.id}`);
    globalThis.confirmDialog = async (msg) => { pearlConfirmMsgs.push(msg); return true; };
    const resultCss = fs.readFileSync(path.join(root, 'ui/common.css'), 'utf8');
    check('UI真珠湾結果画面監査: 横画面でもヘッダーとフッターが常時見えるレイアウト',
      resultCss.includes('.ph-result-card { width: 100%; max-width: 680px; max-height: 100%; display: flex; flex-direction: column;')
      && resultCss.includes('#ph-result-body { flex: 1 1 auto; min-height: 0; overflow-x: hidden; overflow-y: auto;')
      && resultCss.includes('.ph-result-footer { flex: 0 0 auto;')
      && resultCss.includes('@media (max-height: 500px)'));
    // 手動ズームした場合はフェーズ移行で初期表示へ勝手に戻さない（B案）
    phUi.open({ fresh: true });
    $('ph-zoom-in').click();
    const manualScale = phUi.getView()?.scale;
    $('ph-advance-milestone').click();
    await tick();
    if (realConfirmPearl) globalThis.confirmDialog = realConfirmPearl;
    check('UI真珠湾: 手動ズーム後はフェーズ移行でも表示を戻さない',
      phUi.getState().phase === 'air' && manualScale > 1.75
      && phUi.getView()?.scale === manualScale && !phUi.getView()?.initialPhase);
    // 「全体」は従来どおり1.00倍
    $('ph-zoom-reset').click();
    check('UI真珠湾: 「全体」で1.00倍の全範囲表示に戻る',
      phUi.getView()?.scale === 1 && !phUi.getView()?.initialPhase);
    // UI改善項目11: 倍率表示と「初期表示」で局面の初期表示へ戻る
    check('UI真珠湾UI11: 倍率表示が出て初期表示ボタンで航空1.45倍へ戻る',
      $('ph-zoom-scale').textContent === '1.00倍'
      && ($('ph-zoom-initial').click(),
        phUi.getView()?.scale === 1.45 && phUi.getView()?.initialPhase === 'air')
      && $('ph-zoom-scale').textContent === '1.45倍',
      $('ph-zoom-scale').textContent);
    // UI改善項目10: 局面遷移通知（航空移行・第1波開始・第2波・第3波決定・終了）
    globalThis.confirmDialog = async () => true;
    phUi.open({ fresh: true });
    $('ph-advance-milestone').click();
    await tick();
    const noticeAir = $('ph-notice').textContent;
    $('ph-advance').click(); await tick();
    $('ph-advance').click(); await tick();
    const noticeAttack = $('ph-notice').textContent;
    $('ph-advance-milestone').click(); await tick();
    const noticeWave2 = $('ph-notice').textContent;
    $('ph-advance-milestone').click(); await tick();
    const noticeDecision = $('ph-notice').textContent;
    $('ph-advance-milestone').click(); await tick();
    const noticeEnd = $('ph-notice').textContent;
    check('UI真珠湾UI10: 局面遷移が通知に出て古い報告が残らない',
      noticeAir.includes('航空フェーズへ移行しました')
      && noticeAttack.includes('第1波の攻撃が始まりました')
      && noticeWave2.includes('第2波が到達しました')
      && noticeDecision.includes('第3波を実施するか決める時刻になりました')
      && noticeEnd.includes('作戦が終了しました')
      && !noticeEnd.includes('直近の報告'),
      [noticeAir, noticeAttack, noticeWave2, noticeDecision, noticeEnd].join(' | ').slice(0, 400));
    // UI10・11監査（2026-12-31）: 新着報告の件数は戦況報告の増加件数と一致し
    // （攻撃結果・バナー分を含む）、甲標的要約の合計は5隻、時刻・ターンは
    // 「第Nターン（開始〜終了）」で統一され、通知は押して全文表示できる
    phUi.open({ fresh: true });
    const auditLogBefore = phUi.getState().log.length;
    $('ph-advance-milestone').click();
    await tick();
    const auditAirNotice = $('ph-notice').textContent;
    const auditAirFresh = phUi.getState().log.length - auditLogBefore;
    const auditMidgetCounts = [...auditAirNotice.matchAll(/(\d+)隻/g)]
      .map((m) => Number(m[1]));
    // 操作結果（命令確定）が局面遷移の長文より前に出る
    $('ph-order-apply').click();
    const auditOrderNotice = $('ph-notice').textContent;
    $('ph-notice').click();
    const auditExpanded = $('pearl-harbor-screen').className.includes('ph-notice-expanded')
      && $('ph-notice').getAttribute('aria-expanded') === 'true';
    $('ph-notice').click();
    const auditCollapsed = !$('pearl-harbor-screen').className.includes('ph-notice-expanded');
    $('ph-advance').click(); await tick();
    $('ph-advance').click(); await tick();
    const auditAttackStartNotice = $('ph-notice').textContent;
    // 第3ターンの攻撃結果（messageを持たない報告）も件数と最新要約に入る
    const auditLogBeforeAttack = phUi.getState().log.length;
    $('ph-advance').click(); await tick();
    const auditAttackNotice = $('ph-notice').textContent;
    const auditAttackFresh = phUi.getState().log.length - auditLogBeforeAttack;
    check('UI真珠湾UI10監査: 新着件数が戦況報告の増加と一致し甲標的要約は5隻・通知を全文表示できる',
      auditAirNotice.includes(`新着報告${auditAirFresh}件`)
      && auditAirNotice.includes('うち') && auditAirNotice.includes('左下バナー')
      && auditMidgetCounts.reduce((sum, n) => sum + n, 0) === 5
      && auditAirNotice.includes('第1ターン（07:45〜07:50）')
      && auditAirNotice.includes('第3ターン（07:55〜08:00）')
      && auditOrderNotice.indexOf('命令を確定しました') >= 0
      && auditOrderNotice.indexOf('命令を確定しました')
        < auditOrderNotice.indexOf('航空フェーズへ移行しました')
      && auditExpanded && auditCollapsed
      && auditAttackNotice.includes(`新着報告${auditAttackFresh}件`)
      && auditAttackNotice.includes('を攻撃:')
      && auditAttackStartNotice.includes('第1波の攻撃が始まりました（第3ターン（07:55〜08:00））'),
      [auditAirNotice, auditAttackNotice].join(' | ').slice(0, 500));
    // 667幅では期限表示が「期限〜時刻」だけにならず、第何波か残る
    globalThis.innerWidth = 667;
    $('ph-notice').click(); $('ph-notice').click();
    check('UI真珠湾UI10監査: 667幅でも期限表示に第何波の期限か残る',
      $('ph-deadline').textContent.includes('第2波変更〜08:40'),
      $('ph-deadline').textContent);
    delete globalThis.innerWidth;
    // UI10・11監査（コード・状態遷移）: 複数遷移を一度に跨いでも順序どおり
    // 欠落・重複なく出て、航空移行・第3波進入のログ文面と二重にならない。
    // 決定期限切れ→終了、第3波攻撃開始→終了も同じ進行で順に出る
    phUi.open({ fresh: true });
    $('ph-advance-milestone').click(); await tick();
    $('ph-advance-milestone').click(); await tick();
    const auditMultiNotice = $('ph-notice').textContent;
    $('ph-advance-milestone').click(); await tick();
    $('ph-third-launch').click();
    $('ph-advance-milestone').click(); await tick();
    const auditWave3Notice = $('ph-notice').textContent;
    check('UI真珠湾UI10監査: 複数遷移が順序どおり出て局面ログと二重にならない',
      auditMultiNotice.indexOf('第1波の攻撃が始まりました') >= 0
      && auditMultiNotice.indexOf('第1波の攻撃が始まりました')
        < auditMultiNotice.indexOf('第2波が到達しました')
      && !noticeAir.includes('航空攻撃フェーズ開始')
      && noticeEnd.includes('第3波の決定期限')
      && noticeEnd.indexOf('第3波の決定期限')
        < noticeEnd.indexOf('作戦が終了しました')
      && auditWave3Notice.indexOf('第3波が13:00に到達しました') >= 0
      && auditWave3Notice.indexOf('第3波が13:00に到達しました')
        < auditWave3Notice.indexOf('作戦が終了しました')
      && !auditWave3Notice.includes('再武装した第3波がオアフ島へ接近'),
      [auditMultiNotice, noticeEnd, auditWave3Notice].join(' | ').slice(0, 500));
    // UI11監査: 1.45倍から8回拡大した15.997倍は「16.00倍」表示と同時に
    // ＋が無効化される。2本目の指はピンチ拡縮になり（2026-12-31実装）、
    // 離しても地図クリックにならない。pointercancel後もドラッグが残らない
    $('ph-zoom-initial').click();
    for (let i = 0; i < 8; i++) $('ph-zoom-in').click();
    const auditZoomLimit = $('ph-zoom-scale').textContent === '16.00倍'
      && $('ph-zoom-in').disabled === true
      && $('ph-zoom-out').disabled === false;
    const auditCanvas = $('ph-canvas');
    const auditCandidates = $('ph-candidates').innerHTML;
    const auditOffsetX = phUi.getView().offsetX;
    auditCanvas.dispatch('pointerdown',
      { clientX: 400, clientY: 250, pointerId: 1, button: 0, isPrimary: true });
    auditCanvas.dispatch('pointerdown',
      { clientX: 100, clientY: 100, pointerId: 2, button: 0, isPrimary: false });
    auditCanvas.dispatch('pointermove',
      { clientX: 200, clientY: 200, pointerId: 2 });
    auditCanvas.dispatch('pointerup',
      { clientX: 200, clientY: 200, pointerId: 2 });
    const auditSecondFingerIgnored = phUi.getView().scale < 16
      && $('ph-candidates').innerHTML === auditCandidates;
    const auditOffsetAfterPinch = phUi.getView().offsetX;
    auditCanvas.dispatch('pointermove',
      { clientX: 430, clientY: 250, pointerId: 1 });
    const auditPanned = phUi.getView().offsetX === auditOffsetAfterPinch + 30;
    auditCanvas.dispatch('pointerup',
      { clientX: 900, clientY: 250, pointerId: 1 });
    const auditOffsetAfterDrag = phUi.getView().offsetX;
    auditCanvas.dispatch('pointerdown',
      { clientX: 400, clientY: 250, pointerId: 3, button: 0, isPrimary: true });
    auditCanvas.dispatch('pointermove',
      { clientX: 420, clientY: 250, pointerId: 3 });
    auditCanvas.dispatch('pointercancel', { pointerId: 3 });
    auditCanvas.dispatch('pointermove',
      { clientX: 520, clientY: 250, pointerId: 3 });
    auditCanvas.dispatch('pointerup',
      { clientX: 520, clientY: 250, pointerId: 3 });
    check('UI真珠湾UI11監査: 限界表示で＋無効・複数ポインタとキャンセルで跳ばない',
      auditZoomLimit && auditSecondFingerIgnored && auditPanned
      && phUi.getView().offsetX === auditOffsetAfterDrag + 20
      && $('ph-candidates').innerHTML === auditCandidates,
      `scale=${$('ph-zoom-scale').textContent} offset=${phUi.getView().offsetX}`);
    if (realConfirmPearl) globalThis.confirmDialog = realConfirmPearl;
    $('ph-close').click();
    check('UI真珠湾: タイトルへ戻れる', phUi.isOpen() === false);
    stubDraw();
  } catch (e) { check('UI真珠湾: 核心操作経路', false, e.stack); stubDraw(); }

  console.log('[ui] 真珠湾UI改善: パネル順序・折りたたみ・期限警告・期限表示');
  try {
    const phUi2 = globalThis.SolomonPearlHarborUI;
    const realConfirm2 = globalThis.confirmDialog;
    let confirmAnswer = true;
    const confirmMsgs2 = [];
    globalThis.confirmDialog = async (msg) => { confirmMsgs2.push(msg); return confirmAnswer; };
    const orderOf = (id) => String([...$('ph-aside').children].findIndex((el) => el.id === id));
    // 甲標的序盤: 甲標的が最上部、中隊詳細はその直下、判定は折りたたみ
    phUi2.open({ fresh: true });
    check('UI真珠湾改善: 序盤は甲標的→中隊詳細の順で判定は折りたたみ・次の期限を常時表示',
      orderOf('ph-midget-panel') === '1' && orderOf('ph-unit-detail') === '2'
      && $('ph-judgment').innerHTML.includes('▶')
      && !$('ph-judgment').innerHTML.includes('艦艇戦果')
      && $('ph-deadline').textContent.includes('期限:第1波変更〜07:55')
      && $('ph-deadline').title.includes('第1波の計画変更は第2ターン（07:50〜07:55）まで')
      && $('ph-unit-detail').innerHTML.includes('変更期限: 第2ターン（07:50〜07:55）まで'),
      $('ph-deadline').textContent);
    // 折りたたみ開閉が効く
    document.querySelectorAll('[data-ph-section]')
      .find((b) => b.dataset.phSection === 'judgment').click();
    const judgmentOpened = $('ph-judgment').innerHTML.includes('艦艇戦果');
    document.querySelectorAll('[data-ph-section]')
      .find((b) => b.dataset.phSection === 'judgment').click();
    check('UI真珠湾改善: 判定パネルを開閉できる',
      judgmentOpened && !$('ph-judgment').innerHTML.includes('艦艇戦果'));
    // 航空フェーズ: 中隊詳細が最上部、甲標的は折りたたみ、第2波一覧は既定で閉じている
    const st2 = phUi2.getState();
    st2.phase = 'air'; st2.turn = 7; st2.clock = '08:15'; st2.prologueTurn = 22;
    document.querySelectorAll('[data-ph-unit]')[0].click();
    check('UI真珠湾改善: 航空時は中隊詳細が最上部で甲標的・第2波一覧は折りたたみ',
      orderOf('ph-unit-detail') === '1' && orderOf('ph-unit-list') === '2' && orderOf('ph-midget-panel') === '4'
      && document.querySelectorAll('[data-ph-midget-stance]').length === 0
      && !document.querySelectorAll('[data-ph-unit]')
        .some((b) => st2.units.find((u) => u.id === b.dataset.phUnit)?.wave === 2)
      && $('ph-deadline').textContent.includes('期限:第2波変更〜08:40')
      && $('ph-deadline').title.includes('第2波の計画変更は第11ターン（08:35〜08:40）まで'),
      $('ph-deadline').textContent);
    // 第2波一覧を開いて選ぶと期限表示が第11ターンで統一される
    document.querySelectorAll('[data-ph-wave]')
      .find((b) => b.dataset.phWave === '2').click();
    const wave2Btn = document.querySelectorAll('[data-ph-unit]')
      .find((b) => st2.units.find((u) => u.id === b.dataset.phUnit)?.wave === 2);
    wave2Btn.click();
    check('UI真珠湾改善: 第2波の変更期限は時刻＋ターンで表示される',
      $('ph-unit-detail').innerHTML.includes('変更期限: 第11ターン（08:35〜08:40）まで'),
      $('ph-unit-detail').innerHTML.slice(0, 300));
    // 第2波期限ターンで単発進行: キャンセルでは進まず、承認で進む
    st2.turn = 11; st2.clock = '08:35';
    document.querySelectorAll('[data-ph-unit]')[0].click();
    confirmAnswer = false;
    $('ph-advance').click();
    await tick();
    const stayedAt11 = st2.turn === 11
      && confirmMsgs2.at(-1).includes('第2波の計画変更期限（第11ターン（08:35〜08:40））');
    confirmAnswer = true;
    $('ph-advance').click();
    await tick();
    check('UI真珠湾改善: 期限跨ぎ単発進行は警告しキャンセルで止まる',
      stayedAt11 && st2.turn === 12, confirmMsgs2.at(-1));
    // 第3波決定窓の最終ターンで節目進行: 決定権が消える警告
    st2.turn = 24; st2.clock = '09:40'; st2.thirdWaveDecided = false;
    document.querySelectorAll('[data-ph-unit]')[0].click();
    check('UI真珠湾改善: 決定窓では決定パネルが中隊詳細より上・期限を常時表示',
      orderOf('ph-third-wave') === '1' && orderOf('ph-unit-detail') === '2'
      && $('ph-deadline').textContent.includes('期限:第3波決定〜09:45')
      && $('ph-deadline').title.includes('第3波の決定は第24ターン（09:40〜09:45）まで'),
      $('ph-deadline').textContent);
    confirmAnswer = false;
    $('ph-advance-milestone').click();
    await tick();
    check('UI真珠湾改善: 決定窓を跨ぐ節目進行は警告しキャンセルで決定権が残る',
      st2.turn === 24 && !st2.finished
      && confirmMsgs2.at(-1).includes('第3波の決定期限（第24ターン（09:40〜09:45））'),
      confirmMsgs2.at(-1));
    // 第3波実施後の変更期限表示（13:00までではない）
    st2.turn = 18; st2.clock = '09:10';
    document.querySelectorAll('[data-ph-unit]')[0].click();
    $('ph-third-launch').click();
    document.querySelectorAll('[data-ph-wave]')
      .find((b) => b.dataset.phWave === '3').click();
    const wave3Btn = document.querySelectorAll('[data-ph-unit]')
      .find((b) => st2.units.find((u) => u.id === b.dataset.phUnit)?.wave === 3);
    wave3Btn.click();
    check('UI真珠湾改善: 第3波の変更期限は第27ターン（09:55〜10:00）で13:00表示が残らない',
      $('ph-unit-detail').innerHTML.includes('変更期限: 第27ターン（09:55〜10:00）まで')
      && !$('ph-unit-detail').innerHTML.includes('13:00）まで')
      && $('ph-third-wave').innerHTML.includes('変更は第27ターン（09:55〜10:00）まで'),
      $('ph-unit-detail').innerHTML.slice(0, 300));
    // 第3波期限ターンで節目進行（終了まで）も警告する
    st2.turn = 27; st2.clock = '09:55';
    document.querySelectorAll('[data-ph-unit]')[0].click();
    confirmAnswer = false;
    $('ph-advance-milestone').click();
    await tick();
    check('UI真珠湾改善: 第3波変更期限を跨ぐ節目進行も警告する',
      st2.turn === 27 && !st2.finished
      && confirmMsgs2.at(-1).includes('第3波の計画変更期限（第27ターン（09:55〜10:00））'),
      confirmMsgs2.at(-1));
    // 監査2026-12-30: 決定窓が開く前のヘッダーは09:10〜09:45（09:40ではない）
    st2.turn = 15; st2.clock = '08:55';
    st2.thirdWaveDecided = false; st2.thirdWaveLaunched = false;
    document.querySelectorAll('[data-ph-unit]')[0].click();
    check('UI真珠湾改善監査: 決定窓前の次の期限は第18〜24ターン（09:10〜09:45）',
      $('ph-deadline').textContent.includes('第3波決定 09:10〜09:45')
      && $('ph-deadline').title.includes('第3波の決定は第18〜24ターン（09:10〜09:45）'),
      $('ph-deadline').textContent);
    // 監査2026-12-30: 中隊選択の自動スクロールは命令欄の実位置へ寄せる
    // （offsetTop単独だとヘッダー分だけ行き過ぎ、航空時は先頭固定で埋まる）
    const asideEl = $('ph-aside');
    const detailEl = $('ph-unit-detail');
    asideEl.scrollTop = 500;
    asideEl.getBoundingClientRect = () => ({ top: 100, left: 0, width: 360, height: 290 });
    detailEl.getBoundingClientRect = () => ({ top: 200, left: 0, width: 344, height: 216 });
    document.querySelectorAll('[data-ph-unit]')[0].click();
    check('UI真珠湾改善監査: 中隊選択で命令欄の実位置へスクロールする',
      asideEl.scrollTop === 552, String(asideEl.scrollTop));
    // 監査2026-12-30: 確認表示中に状態が変わったら進行を中止する
    // （決定期限の警告中に第3波を実施しても、変更期限を無警告で跨がない）
    st2.turn = 24; st2.clock = '09:40';
    st2.thirdWaveDecided = false; st2.thirdWaveLaunched = false;
    document.querySelectorAll('[data-ph-unit]')[0].click();
    // 独自イベント15: 決定パネルに判断材料（米空母不在・損害状況）が添う
    check('UI真珠湾15: 第3波決定パネルに判断材料の参謀報告が出る',
      $('ph-third-wave').innerHTML.includes('判断材料（参謀報告）')
      && $('ph-third-wave').innerHTML.includes('米空母の姿は確認されていません')
      && $('ph-third-wave').innerHTML.includes('燃料と帰路の安全'));
    globalThis.confirmDialog = async (msg) => {
      confirmMsgs2.push(msg);
      globalThis.SolomonPearlHarborScenario.decideThirdWave(st2, true);
      return true;
    };
    $('ph-advance-milestone').click();
    await tick();
    check('UI真珠湾改善監査: 確認中に状態が変わったら進行を中止する',
      st2.turn === 24 && st2.thirdWaveLaunched === true && !st2.finished,
      `turn=${st2.turn} launched=${st2.thirdWaveLaunched}`);
    if (realConfirm2) globalThis.confirmDialog = realConfirm2;
    $('ph-close').click();
    stubDraw();
  } catch (e) { check('UI真珠湾改善: パネル・期限経路', false, e.stack); stubDraw(); }

  console.log('[ui] 真珠湾UI改善第2弾: 地図クリック確認・損傷マーカー');
  try {
    const phUi3 = globalThis.SolomonPearlHarborUI;
    const phm3 = globalThis.SolomonPearlHarborMap;
    phUi3.open({ fresh: true });
    const st3 = phUi3.getState();
    const canvas3 = $('ph-canvas');
    const clickMap = (x, y) => {
      canvas3.dispatch('pointerdown', { clientX: x, clientY: y });
      canvas3.dispatch('pointerup', { clientX: x, clientY: y });
    };
    const view3 = phm3.resolveView(phUi3.getView(), 800, 500);
    // 飛行場を目標にできる中隊（雷撃中隊以外）を選んでから確認する
    const unit3 = st3.units.find((u) => u.wave === 1 && ['fighter', 'dive'].includes(u.role));
    document.querySelectorAll('[data-ph-unit]')
      .find((b) => b.dataset.phUnit === unit3.id).click();
    const targetBefore = unit3.targetId;
    // 密集する艦中心を押しても即時命令にならず、候補一覧が出る
    const shipPts = st3.ships.map((ship) => ({
      ship, p: phm3.geoToPixel(ship.lat, ship.lon, 800, 500, view3)
    }));
    const dense = shipPts.find((a) => shipPts.some((b) => b.ship.id !== a.ship.id
      && Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y) < 4));
    clickMap(dense.p.x, dense.p.y);
    check('UI真珠湾改善2: 密集艦中心クリックは候補一覧を出し命令を変えない',
      document.querySelectorAll('[data-ph-candidate]').length > 1
      && unit3.targetId === targetBefore,
      `candidates=${document.querySelectorAll('[data-ph-candidate]').length}`);
    // C案: 候補先頭は押した艦で、ソレースは候補に入らない
    check('UI真珠湾C案: 候補一覧の先頭は押した艦でソレースを含まない',
      document.querySelectorAll('[data-ph-candidate]')[0].dataset.phCandidate === dense.ship.id
      && ![...document.querySelectorAll('[data-ph-candidate]')]
        .some((b) => b.dataset.phCandidate === 'solace'));
    // 候補一覧は閉じられ、閉じても命令は変わらない（閲覧で開いた場合）
    $('ph-candidates-close').click();
    check('UI真珠湾改善2: 候補一覧を閉じても命令は変わらない',
      document.querySelectorAll('[data-ph-candidate]').length === 0
      && unit3.targetId === targetBefore);
    // C案: ソレース中心クリックは候補・確認を開かず対象外を通知する
    const solacePt = shipPts.find((a) => a.ship.id === 'solace');
    clickMap(solacePt.p.x, solacePt.p.y);
    check('UI真珠湾C案: ソレースを押すと病院船のため攻撃対象外と通知し命令を変えない',
      $('ph-notice').textContent.includes('病院船のため攻撃対象外です')
      && document.querySelectorAll('[data-ph-candidate]').length === 0
      && !$('ph-inspect-confirm')
      && unit3.targetId === targetBefore,
      `notice=${$('ph-notice').textContent}`);
    // 項目16・17監査: 候補を閉じたら現在目標の▶表示へ戻る
    check('UI真珠湾UI17監査: 候補を閉じると現在目標の▶表示へ戻る',
      $('ph-unit-detail').innerHTML.includes('（地図でも▶印）')
      && !$('ph-unit-detail').innerHTML.includes('候補を選ぶと地図で▶表示'));
    // 飛行場を押すと目標の確認が開くだけで、命令はまだ変わらない
    let inspected = null;
    for (const field of st3.airfields) {
      const p = phm3.geoToPixel(field.lat, field.lon, 800, 500, view3);
      clickMap(p.x, p.y);
      if ($('ph-inspect-confirm')) { inspected = field; break; }
      if ($('ph-candidates-close')) $('ph-candidates-close').click();
      if ($('ph-inspect-close')) $('ph-inspect-close').click();
    }
    check('UI真珠湾改善2: 地図クリックは目標の確認を開くだけで命令を変えない',
      Boolean(inspected) && unit3.targetId === targetBefore
      && $('ph-candidates').innerHTML.includes('目標の確認')
      && $('ph-candidates').innerHTML.includes('この目標にする'),
      inspected ? inspected.id : 'no-inspect');
    // 「この目標にする」で初めて命令が確定し、確認パネルは閉じる
    $('ph-inspect-confirm').click();
    check('UI真珠湾改善2: 「この目標にする」で命令が確定する',
      unit3.targetId === inspected.id && !$('ph-inspect-confirm')
      && $('ph-notice').textContent.includes('目標を'),
      `${targetBefore} -> ${unit3.targetId} inspected=${inspected.id} notice=${$('ph-notice').textContent}`);
    // 確認パネルを閉じるだけでは命令は変わらない
    let reopened = false;
    for (const field of st3.airfields) {
      if (field.id === inspected.id) continue;
      const p = phm3.geoToPixel(field.lat, field.lon, 800, 500, view3);
      clickMap(p.x, p.y);
      if ($('ph-inspect-close')) { reopened = true; break; }
      if ($('ph-candidates-close')) $('ph-candidates-close').click();
    }
    if (reopened) $('ph-inspect-close').click();
    check('UI真珠湾改善2: 確認パネルを閉じても命令は変わらない',
      reopened && unit3.targetId === inspected.id && !$('ph-inspect-confirm'));
    // 損傷マーカー: 艦中心描画で最近傍誤認が起きない（横スマホ・横PC）
    const uiSrc3 = fs.readFileSync(path.join(root, 'ui/pearl-harbor-ui.js'), 'utf8');
    let centerMisattr = 0;
    for (const [w3, h3] of [[484, 292], [374, 240], [920, 620]]) {
      const v3 = phm3.resolveView(phm3.initialView(w3, h3, 'air'), w3, h3);
      const pts3 = st3.ships.map((ship) => ({
        ship, p: phm3.geoToPixel(ship.lat, ship.lon, w3, h3, v3)
      }));
      for (const a of pts3) {
        let nearest = null; let nd = Infinity;
        for (const b of pts3) {
          const d = Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y);
          if (d < nd) { nd = d; nearest = b.ship; }
        }
        if (nearest.id !== a.ship.id) centerMisattr++;
      }
    }
    check('UI真珠湾改善2: 損傷マーカーは艦中心描画で他艦のものに見えない',
      centerMisattr === 0
      && !uiSrc3.includes('p.x + 9, p.y - 7')
      && uiSrc3.includes("'#f59e0b'") && uiSrc3.includes("'#ef4444'"),
      `misattr=${centerMisattr}`);
    // 監査回帰: 兵装不適合では確定ボタンを出さず理由をパネル内に出す
    const torpUnit = st3.units.find((u) => u.wave === 1 && u.role === 'torpedo');
    document.querySelectorAll('[data-ph-unit]')
      .find((b) => b.dataset.phUnit === torpUnit.id).click();
    let blockedPanel = false;
    for (const field of st3.airfields) {
      const p = phm3.geoToPixel(field.lat, field.lon, 800, 500, view3);
      clickMap(p.x, p.y);
      if ($('ph-candidates').innerHTML.includes('目標の確認')) {
        blockedPanel = !$('ph-inspect-confirm')
          && $('ph-candidates').innerHTML.includes('攻撃できません');
        break;
      }
      if ($('ph-candidates-close')) $('ph-candidates-close').click();
    }
    check('UI真珠湾改善2監査: 兵装不適合では確定ボタンを出さず理由を示す', blockedPanel);
    if ($('ph-inspect-close')) $('ph-inspect-close').click();
    // 監査回帰: 候補一覧は先頭へ戻り、中隊選択でも消えず、拒否時も維持される
    const aside3 = $('ph-aside');
    aside3.scrollTop = 999;
    clickMap(dense.p.x, dense.p.y);
    const candOpened = document.querySelectorAll('[data-ph-candidate]').length > 1;
    const scrolledTop = aside3.scrollTop === 0;
    document.querySelectorAll('[data-ph-unit]')
      .find((b) => b.dataset.phUnit === unit3.id).click();
    const candKept = document.querySelectorAll('[data-ph-candidate]').length > 1;
    check('UI真珠湾改善2監査: 候補一覧は先頭表示で中隊選択でも消えない',
      candOpened && scrolledTop && candKept && aside3.scrollTop === 0,
      `opened=${candOpened} top=${scrolledTop} kept=${candKept}`);
    if ($('ph-candidates-close')) $('ph-candidates-close').click();
    $('ph-close').click();
    stubDraw();
  } catch (e) { check('UI真珠湾改善2: 地図クリック確認経路', false, e.stack); stubDraw(); }

  console.log('[ui] 真珠湾UI改善項目5: ヘッダー1行化・右パネル開閉・集約ラベル');
  try {
    const phUi5 = globalThis.SolomonPearlHarborUI;
    const phm5 = globalThis.SolomonPearlHarborMap;
    const realConfirm5 = globalThis.confirmDialog;
    globalThis.confirmDialog = async () => true;
    phUi5.open({ fresh: true });
    const st5 = phUi5.getState();
    const canvas5 = $('ph-canvas');
    const clickMap5 = (x, y) => {
      canvas5.dispatch('pointerdown', { clientX: x, clientY: y });
      canvas5.dispatch('pointerup', { clientX: x, clientY: y });
    };
    check('UI真珠湾改善5: 開始時は右パネルが開きヘッダーは短縮表示・通知はヘッダー内',
      phUi5.isPanelOpen() === true
      && !$('pearl-harbor-screen').className.includes('ph-panel-closed')
      && $('ph-panel-toggle').textContent.includes('地図を広げる')
      && $('ph-phase').textContent.includes('甲標的 06:00')
      && $('ph-deadline').textContent.includes('期限:第1波変更〜07:55')
      && $('ph-notice').textContent.length > 0
      && $('ph-notice').title.startsWith($('ph-notice').textContent)
      && $('ph-notice').title.includes('押すと全文'));
    // 集約ラベルを押すと戦艦列へ拡大する（個別艦名への誘導）
    const view5 = phm5.resolveView(phUi5.getView(), 800, 500);
    const rowLabel5 = phm5.layoutLabels(800, 500, view5)
      .find((l) => l.id === 'battleship_row');
    clickMap5(rowLabel5.rect.x + rowLabel5.rect.w / 2,
      rowLabel5.rect.y + rowLabel5.rect.h / 2);
    check('UI真珠湾改善5: 集約ラベル押下で戦艦列へ拡大する',
      Boolean(rowLabel5) && rowLabel5.text === 'バトルシップ・ロウ（戦艦7隻）'
      && phUi5.getView()?.scale === 9,
      rowLabel5 ? rowLabel5.text : 'no-row-label');
    // 閉じると右端44pxの縦ボタンだけが残る形（クラスで制御）
    $('ph-panel-toggle').click();
    const closed5 = phUi5.isPanelOpen() === false
      && $('pearl-harbor-screen').className.includes('ph-panel-closed')
      && $('ph-panel-toggle').textContent.includes('命令パネルを開く');
    // 閉じた状態で密集艦を押すと候補一覧とともに自動展開する
    $('ph-zoom-reset').click();
    const shipPts5 = st5.ships.map((ship) => ({
      ship, p: phm5.geoToPixel(ship.lat, ship.lon, 800, 500, phUi5.getView())
    }));
    const dense5 = shipPts5.find((a) => shipPts5.some((b) => b.ship.id !== a.ship.id
      && Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y) < 4));
    clickMap5(dense5.p.x, dense5.p.y);
    check('UI真珠湾改善5: パネルを閉じられ地図クリックで自動展開する',
      closed5 && phUi5.isPanelOpen() === true
      && document.querySelectorAll('[data-ph-candidate]').length > 1);
    if ($('ph-candidates-close')) $('ph-candidates-close').click();
    // 中隊選択でも自動展開する
    $('ph-panel-toggle').click();
    document.querySelectorAll('[data-ph-unit]')[0].click();
    const unitExpand5 = phUi5.isPanelOpen() === true;
    // 甲標的→航空の局面遷移でも自動展開する
    $('ph-panel-toggle').click();
    $('ph-advance-milestone').click();
    await tick();
    check('UI真珠湾改善5: 中隊選択・局面遷移で自動展開する',
      unitExpand5 && st5.phase === 'air' && phUi5.isPanelOpen() === true);
    // 監査回帰: 手動表示の開閉で表示中心が維持される（canvas幅が開閉で変わる条件）
    Object.defineProperty(canvas5, 'clientWidth',
      { configurable: true, get: () => (phUi5.isPanelOpen() ? 484 : 800) });
    Object.defineProperty(canvas5, 'clientHeight',
      { configurable: true, get: () => 350 });
    $('ph-zoom-in').click();
    const centerOf5 = () => {
      const w = canvas5.clientWidth;
      return phm5.pixelToGeo(w / 2, 175, w, 350, phUi5.getView());
    };
    const centerOpen5 = centerOf5();
    $('ph-panel-toggle').click();
    const centerClosed5 = centerOf5();
    $('ph-panel-toggle').click();
    const centerReopen5 = centerOf5();
    check('UI真珠湾改善5監査: 手動表示の開閉で表示中心が維持される',
      Math.abs(centerClosed5.lon - centerOpen5.lon) < 0.001
      && Math.abs(centerClosed5.lat - centerOpen5.lat) < 0.001
      && Math.abs(centerReopen5.lon - centerOpen5.lon) < 0.001,
      `${centerOpen5.lon} -> ${centerClosed5.lon} -> ${centerReopen5.lon}`);
    // 監査回帰: 即応度は右パネル（中隊詳細）でも確認できる
    check('UI真珠湾改善5監査: 即応度が右パネルにも出る',
      $('ph-unit-detail').innerHTML.includes('米軍即応度:'));
    if (realConfirm5) globalThis.confirmDialog = realConfirm5;
    $('ph-close').click();
    stubDraw();
  } catch (e) { check('UI真珠湾改善5: パネル開閉経路', false, e.stack); stubDraw(); }

  console.log('[ui] 真珠湾信号イベント: バナー表示と再開時の非再表示');
  try {
    const phUi6 = globalThis.SolomonPearlHarborUI;
    const realConfirm6 = globalThis.confirmDialog;
    globalThis.confirmDialog = async () => true;
    phUi6.open({ fresh: true });
    const st6 = phUi6.getState();
    const bannerHiddenAtStart = $('ph-event-banner').style.display === 'none';
    // バナーはキュー方式: 同時に発火したKGMBとト連送も閉じるごとに順に出る
    // （警報分岐のバナーが先に出る場合があるため、目的の文面まで閉じ進める）
    const closeBannerUntil = (text) => {
      for (let i = 0; i < 8; i++) {
        if ($('ph-event-banner').innerHTML.includes(text)) return true;
        const btn = $('ph-event-banner-close');
        if (!btn) return false;
        btn.click();
      }
      return $('ph-event-banner').innerHTML.includes(text);
    };
    $('ph-advance-milestone').click();
    await tick();
    const bannerKgmb = closeBannerUntil('KGMB')
      && $('ph-log-panel').innerHTML.includes('KGMB');
    if ($('ph-event-banner-close')) $('ph-event-banner-close').click();
    const bannerTo = closeBannerUntil('ト・ト・ト')
      && $('ph-log-panel').innerHTML.includes('ト・ト・ト');
    if ($('ph-event-banner-close')) $('ph-event-banner-close').click();
    const bannerClosed = $('ph-event-banner').style.display === 'none';
    $('ph-advance').click();
    await tick();
    const bannerTora = $('ph-event-banner').style.display === 'block'
      && ($('ph-event-banner').innerHTML.includes('トラ・トラ・トラ')
        || $('ph-event-banner').innerHTML.includes('奇襲ならず'));
    if ($('ph-event-banner-close')) $('ph-event-banner-close').click();
    $('ph-advance').click();
    await tick();
    const bannerRamsey = closeBannerUntil('真珠湾空襲さる')
      && st6.log.filter((e) => e.type === 'signal_event').length === 4;
    if ($('ph-event-banner-close')) $('ph-event-banner-close').click();
    $('ph-advance').click();
    await tick();
    const signalCountAtEmergency = st6.log.filter((e) => e.type === 'signal_event').length;
    const bannerEmergency = closeBannerUntil('緊急放送')
      && signalCountAtEmergency >= 6
      && $('ph-log-panel').innerHTML.includes('[07:55〜08:00]');
    // 再開（セーブから）では発火済みバナーを再表示しない
    $('ph-close').click();
    phUi6.open({});
    await tick();
    const bannerNotReshown = $('ph-event-banner').style.display === 'none'
      && phUi6.getState().log.filter((e) => e.type === 'signal_event').length === signalCountAtEmergency;
    check('UI真珠湾信号イベント: バナーが順に出て閉じられ、再開で再表示されない',
      bannerHiddenAtStart && bannerKgmb && bannerTo && bannerClosed && bannerTora
      && bannerRamsey && bannerEmergency && bannerNotReshown,
      `start=${bannerHiddenAtStart} kgmb=${bannerKgmb} to=${bannerTo} closed=${bannerClosed} tora=${bannerTora} ramsey=${bannerRamsey} emergency=${bannerEmergency} resume=${bannerNotReshown}`);
    if (realConfirm6) globalThis.confirmDialog = realConfirm6;
    $('ph-close').click();
    stubDraw();
  } catch (e) { check('UI真珠湾信号イベント: バナー経路', false, e.stack); stubDraw(); }

  console.log('[ui] 真珠湾UI改善項目18・19: 細部統一・キーボード・読み上げ');
  try {
    const phUi7 = globalThis.SolomonPearlHarborUI;
    const phm7 = globalThis.SolomonPearlHarborMap;
    const realConfirm7 = globalThis.confirmDialog;
    globalThis.confirmDialog = async () => true;
    const unitBtn7 = (id) => document.querySelectorAll('[data-ph-unit]')
      .find((b) => b.dataset.phUnit === id);
    // 項目18: 命令不可理由は期限切れと進入中を区別する
    phUi7.open({ fresh: true });
    let st7 = phUi7.getState();
    const unit7 = st7.units.find((u) => u.wave === 1);
    st7.phase = 'air'; st7.turn = 3; st7.clock = '07:55'; st7.prologueTurn = 22;
    unitBtn7(unit7.id).click();
    const deadlineReason7 = $('ph-unit-detail').innerHTML
      .includes('第1波の計画変更期限（第2ターン（07:50〜07:55））を過ぎているため')
      && !$('ph-unit-detail').innerHTML.includes('進入済み、または変更期限');
    unit7.status = 'approaching';
    unitBtn7(unit7.id).click();
    const approachingReason7 = $('ph-unit-detail').innerHTML
      .includes('この中隊は進入中のため、命令は変更できません');
    check('UI真珠湾UI18: 命令不可理由が期限切れと進入中を区別する',
      deadlineReason7 && approachingReason7,
      $('ph-unit-detail').innerHTML.slice(0, 240));
    // 項目18・19: 甲標的の目標艦が沈んでもセレクト表示が実状態と合い、
    // ラベルがあり、命令変更の成功通知が出てフォーカスも残る
    phUi7.open({ fresh: true });
    st7 = phUi7.getState();
    const midget7 = st7.midgets[0];
    const deadShip7 = st7.ships.find((ship) => ship.id === midget7.targetId);
    deadShip7.status = 'sunk';
    document.querySelectorAll('[data-ph-unit]')[0].click();
    const midgetHtml7 = $('ph-midget-panel').innerHTML;
    const deadTargetShown7 = midgetHtml7
      .includes(`<option value="${deadShip7.id}" selected disabled>`)
      && midgetHtml7.includes('目標艦を選び直してください')
      && midgetHtml7.includes('aria-label="甲標的1の航行姿勢"')
      && midgetHtml7.includes('aria-label="甲標的1の目標艦"');
    const stance7 = document.querySelectorAll('[data-ph-midget-stance]')[0];
    stance7.focus();
    stance7.value = 'cautious';
    stance7.onchange();
    check('UI真珠湾UI18: 甲標的の沈没目標を表示し成功通知とフォーカスが残る',
      deadTargetShown7
      && $('ph-notice').textContent
        .includes(`甲標的1の命令を変更しました（姿勢: 慎重航行、目標艦: ${deadShip7.name}（沈没））`)
      && document.activeElement?.dataset?.phMidgetStance === midget7.id,
      `${deadTargetShown7} / ${$('ph-notice').textContent}`);
    // 項目18: 終了時は進行・節目ボタンとも「作戦終了」で無効色になる
    st7.finished = true;
    document.querySelectorAll('[data-ph-unit]')[0].click();
    const css7 = fs.readFileSync(path.join(root, 'ui/common.css'), 'utf8');
    check('UI真珠湾UI18: 終了時は進行ボタンが作戦終了表示で無効色になる',
      $('ph-advance').disabled === true
      && $('ph-advance').textContent === '作戦終了'
      && $('ph-advance-milestone').disabled === true
      && $('ph-advance-milestone').textContent === '作戦終了'
      && css7.includes('.ph-header .ph-btn-primary:disabled')
      && css7.includes('background: #334155')
      && document.querySelectorAll('[data-ph-midget-stance]')[0].disabled === true);
    // 項目18: 非目標ラベルのクリックが無反応にならない
    phUi7.open({ fresh: true });
    st7 = phUi7.getState();
    const view7 = phm7.resolveView(phUi7.getView(), 800, 500);
    const targetIds7 = new Set([...st7.ships, ...st7.airfields,
      ...(st7.facilities || [])].map((t) => t.id));
    const nonTarget7 = phm7.layoutLabels(800, 500, view7, {})
      .find((l) => l.id === 'honolulu_city' && !targetIds7.has(l.id)
        && st7.ships.every((ship) => {
          const pt = phm7.geoToPixel(ship.lat, ship.lon, 800, 500, view7);
          return Math.hypot(pt.x - (l.rect.x + l.rect.w / 2),
            pt.y - (l.rect.y + l.rect.h / 2)) > 60;
        })
        && (() => {
          const feat = phm7.featureAtPixel(l.rect.x + l.rect.w / 2,
            l.rect.y + l.rect.h / 2, 800, 500, view7, 20,
            { departedShipIds: [], shipStates: {} });
          return !feat
            || !['mooring', 'airfield', 'facility'].includes(feat.anchorKind);
        })());
    let nonTargetNotice7 = false;
    if (nonTarget7) {
      const cx = nonTarget7.rect.x + nonTarget7.rect.w / 2;
      const cy = nonTarget7.rect.y + nonTarget7.rect.h / 2;
      $('ph-canvas').dispatch('pointerdown', { clientX: cx, clientY: cy });
      $('ph-canvas').dispatch('pointerup', { clientX: cx, clientY: cy });
      nonTargetNotice7 = $('ph-notice').textContent.includes('地名・区域の表示です');
    }
    check('UI真珠湾UI18: 非目標ラベルのクリックで理由が通知される',
      Boolean(nonTarget7) && nonTargetNotice7,
      nonTarget7 ? `${nonTarget7.text} / ${$('ph-notice').textContent}` : 'no-label');
    // 項目19: 波タブのtablist/tabpanel・ロービングtabindex・矢印キー、
    // 折りたたみのaria-controls、render後のフォーカス復元
    const waveTab1 = $('ph-wave-tab-1');
    const tabStructure7 = Boolean(waveTab1)
      && $('ph-unit-list').innerHTML.includes('role="tablist"')
      && $('ph-unit-list').innerHTML.includes('role="tabpanel"')
      && waveTab1.getAttribute('aria-controls') === 'ph-wave-panel'
      && waveTab1.getAttribute('tabindex') === '0'
      && $('ph-wave-tab-2').getAttribute('tabindex') === '-1'
      && $('ph-wave-panel').getAttribute('aria-labelledby') === 'ph-wave-tab-1';
    waveTab1.focus();
    waveTab1.dispatch('keydown', { key: 'ArrowRight' });
    const waveKey7 = document.activeElement === $('ph-wave-tab-2')
      && $('ph-wave-tab-2').getAttribute('aria-selected') === 'true'
      && $('ph-wave-panel').getAttribute('aria-labelledby') === 'ph-wave-tab-2';
    const judgmentToggle7 = document.querySelectorAll('[data-ph-section]')
      .find((b) => b.dataset.phSection === 'judgment');
    judgmentToggle7.focus();
    judgmentToggle7.click();
    const sectionFocus7 = document.activeElement?.dataset?.phSection === 'judgment'
      && document.activeElement.getAttribute('aria-controls')
        === 'ph-section-judgment-body'
      && Boolean($('ph-section-judgment-body'));
    check('UI真珠湾UI19: 波タブ構造・矢印キー・折りたたみ対応とフォーカス復元',
      tabStructure7 && waveKey7 && sectionFocus7,
      `${tabStructure7} / ${waveKey7} / ${sectionFocus7}`);
    // 項目19: 地図のキーボード操作（パン・ズーム・Enterで確認）と読み上げ説明
    const canvas7 = $('ph-canvas');
    canvas7.focus();
    const offsetBefore7 = phUi7.getView().offsetX;
    canvas7.dispatch('keydown', { key: 'ArrowLeft' });
    const panned7 = phUi7.getView().offsetX !== offsetBefore7;
    const scaleBefore7 = phUi7.getView().scale;
    canvas7.dispatch('keydown', { key: '+' });
    const zoomed7 = phUi7.getView().scale > scaleBefore7;
    canvas7.dispatch('keydown', { key: 'Enter' });
    check('UI真珠湾UI19: 地図は矢印・＋・Enterで操作でき説明に選択中隊が出る',
      canvas7.getAttribute('tabindex') === '0'
      && panned7 && zoomed7
      && $('ph-candidates').innerHTML.includes('目標の確認')
      && document.activeElement === ($('ph-inspect-confirm') || $('ph-inspect-close'))
      && (canvas7.getAttribute('aria-label') || '').includes('選択中は第')
      && (canvas7.getAttribute('aria-label') || '').includes('現在目標は'),
      canvas7.getAttribute('aria-label'));
    if ($('ph-inspect-close')) $('ph-inspect-close').click();
    if ($('ph-order-apply')) $('ph-order-apply').click();
    // ピンチ／ホイール（2026-12-31）: 2本指で拡縮し、離しても目標確認が
    // 誤発火しない。ホイールはカーソル位置中心に拡縮する
    const pinchScale0 = phUi7.getView().scale;
    canvas7.dispatch('pointerdown', { pointerId: 1, clientX: 300, clientY: 250 });
    canvas7.dispatch('pointerdown', { pointerId: 2, clientX: 400, clientY: 250 });
    canvas7.dispatch('pointermove', { pointerId: 2, clientX: 500, clientY: 250 });
    const pinchZoomed7 = phUi7.getView().scale > pinchScale0 * 1.9;
    canvas7.dispatch('pointerup', { pointerId: 2, clientX: 500, clientY: 250 });
    canvas7.dispatch('pointerup', { pointerId: 1, clientX: 300, clientY: 250 });
    const pinchNoClick7 = !$('ph-candidates').innerHTML.includes('目標の確認');
    const wheelScale0 = phUi7.getView().scale;
    canvas7.dispatch('wheel', { deltaY: -120, clientX: 400, clientY: 250 });
    const wheelZoomed7 = phUi7.getView().scale > wheelScale0;
    canvas7.dispatch('wheel', { deltaY: 120, clientX: 400, clientY: 250 });
    const wheelBack7 = phUi7.getView().scale < wheelScale0 * 1.01;
    check('UI真珠湾ピンチ・ホイール: 2本指とホイールで拡縮し誤発火しない',
      pinchZoomed7 && pinchNoClick7 && wheelZoomed7 && wheelBack7
      && (canvas7.getAttribute('aria-label') || '').includes('ピンチ'),
      `${pinchScale0}->${phUi7.getView().scale} / ${pinchNoClick7}`);
    // ピンチ監査（2026-12-31）: 右ボタン解放で目標確認が誤発火しない。
    // ボタンなしマウス移動（解放取りこぼし）で幽霊ポインタが残らない。
    // deltaY=0のホイールでは何も起きない
    const noticeBefore7 = $('ph-notice').textContent;
    canvas7.dispatch('pointerdown', { pointerId: 5, button: 0, clientX: 400, clientY: 250 });
    canvas7.dispatch('pointerup', { pointerId: 5, button: 2, clientX: 400, clientY: 250 });
    const rightUpNoClick7 = !$('ph-candidates').innerHTML.includes('目標の確認')
      && $('ph-notice').textContent === noticeBefore7;
    canvas7.dispatch('pointermove', { pointerId: 5, pointerType: 'mouse', buttons: 0, clientX: 430, clientY: 250 });
    const ghostScale7 = phUi7.getView().scale;
    canvas7.dispatch('pointermove', { pointerId: 5, pointerType: 'mouse', buttons: 0, clientX: 460, clientY: 250 });
    const ghostGone7 = phUi7.getView().scale === ghostScale7
      && !$('ph-candidates').innerHTML.includes('目標の確認');
    canvas7.dispatch('wheel', { deltaY: 0, deltaX: -120, clientX: 400, clientY: 250 });
    const wheelZero7 = phUi7.getView().scale === ghostScale7;
    check('UI真珠湾ピンチ監査: 右ボタン解放・幽霊ポインタ・横ホイールで誤発火しない',
      rightUpNoClick7 && ghostGone7 && wheelZero7,
      `${rightUpNoClick7} / ${ghostGone7} / ${wheelZero7}`);
    // 項目19: 通知はボタンとライブ領域を分け、バナー本文だけがstatusになる
    const noticeLive7 = $('ph-notice').getAttribute('aria-live') === null
      && $('ph-notice-live').getAttribute('aria-live') === 'polite'
      && $('ph-notice').textContent.length > 0
      && $('ph-notice-live').textContent.replace(/\u00a0$/, '')
        === $('ph-notice').textContent;
    $('ph-advance-milestone').click();
    await tick();
    const bannerLive7 = $('ph-event-banner').getAttribute('role') === 'region'
      && $('ph-event-banner').innerHTML.includes('role="status"')
      && $('ph-event-banner').innerHTML.includes('aria-live="polite"');
    const bannerClose7 = $('ph-event-banner-close');
    let bannerFocus7 = false;
    if (bannerClose7) {
      bannerClose7.focus();
      bannerClose7.click();
      bannerFocus7 = document.activeElement === $('ph-advance')
        || document.activeElement === $('ph-close');
    }
    check('UI真珠湾UI19: 通知・バナーの読み上げが分かれ閉鎖後もフォーカスが残る',
      noticeLive7 && bannerLive7 && bannerFocus7,
      `${noticeLive7} / ${bannerLive7} / ${bannerFocus7}`);
    // 項目19: wikiモーダルの初期フォーカス・Tab閉じ込め・呼び出し元復帰
    $('ph-help').focus();
    $('ph-help').click();
    await tick();
    const wikiModal7 = $('wiki-modal');
    const wikiOpened7 = wikiModal7.classList.contains('open')
      && wikiModal7.getAttribute('role') === 'dialog'
      && wikiModal7.getAttribute('aria-modal') === 'true'
      && wikiModal7.contains(document.activeElement);
    const wikiFocusables7 = [...wikiModal7.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), '
      + 'select:not([disabled]), textarea:not([disabled]), '
      + '[tabindex]:not([tabindex="-1"])')];
    let wikiTrap7 = false;
    if (wikiFocusables7.length > 1) {
      wikiFocusables7[wikiFocusables7.length - 1].focus();
      wikiModal7.dispatch('keydown', { key: 'Tab' });
      wikiTrap7 = document.activeElement === wikiFocusables7[0];
    }
    const wikiClose7 = wikiModal7.querySelector('[data-close-modal="wiki-modal"]');
    if (wikiClose7) wikiClose7.click();
    await new Promise((r) => setTimeout(r, 10));
    check('UI真珠湾UI19: wikiはdialogでフォーカスが入り閉じると遊び方へ戻る',
      wikiOpened7 && wikiTrap7
      && !wikiModal7.classList.contains('open')
      && document.activeElement === $('ph-help'),
      `${wikiOpened7} / ${wikiTrap7} / ${document.activeElement?.id}`);
    // 項目19: 核心操作がキーボード相当の操作列で判定まで届く
    phUi7.open({ fresh: true });
    st7 = phUi7.getState();
    const coreUnit7 = st7.units.find((u) => u.wave === 1 && u.role === 'dive')
      || st7.units[0];
    unitBtn7(coreUnit7.id).focus();
    unitBtn7(coreUnit7.id).click();
    const coreFocus7 = document.activeElement === $('ph-order-target');
    $('ph-order-target').value = 'maryland';
    $('ph-order-apply').focus();
    $('ph-order-apply').click();
    const coreOrder7 = coreUnit7.targetId === 'maryland'
      && document.activeElement === $('ph-order-apply');
    $('ph-advance-milestone').focus();
    $('ph-advance-milestone').click();
    await tick();
    $('ph-advance-milestone').click();
    await tick();
    $('ph-advance-milestone').click();
    await tick();
    const coreDecision7 = Boolean($('ph-third-decline'));
    if (coreDecision7) {
      $('ph-third-decline').focus();
      $('ph-third-decline').click();
    }
    const coreAfterDecision7 = document.activeElement === $('ph-advance');
    $('ph-advance-milestone').focus();
    $('ph-advance-milestone').click();
    await tick();
    check('UI真珠湾UI19: 中隊選択→目標確定→進行→第3波決定→判定が届く',
      coreFocus7 && coreOrder7 && coreDecision7 && coreAfterDecision7
      && st7.finished === true
      && $('ph-judgment').innerHTML.includes('判定:')
      && document.activeElement !== document.body,
      `${coreFocus7} / ${coreOrder7} / ${coreDecision7} / ${coreAfterDecision7} / finished=${st7.finished}`);
    // 監査2026-12-31: 開閉フォーカス・背後inert・DOM順・ロービング・修飾キー
    phUi7.close();
    const caller7 = document.createElement('button');
    caller7.id = 'ph-audit-caller'; caller7.textContent = '呼出元';
    document.body.appendChild(caller7);
    caller7.focus();
    phUi7.open({ fresh: true });
    const inertOk7 = [...document.body.children]
      .filter((el) => el.id !== 'pearl-harbor-screen' && el.id !== 'wiki-modal')
      .every((el) => el.inert === true)
      && document.activeElement === $('ph-advance');
    const asideIds7 = [...$('ph-aside').children].map((el) => el.id);
    const domOrder7 = asideIds7.indexOf('ph-midget-panel')
      < asideIds7.indexOf('ph-unit-detail')
      && asideIds7.indexOf('ph-unit-detail') < asideIds7.indexOf('ph-unit-list');
    const unitRows7 = document.querySelectorAll('[data-ph-unit]');
    const roving7 = unitRows7.filter((b) => b.getAttribute('tabindex') === '0').length === 1;
    unitRows7[0].focus();
    unitRows7[0].dispatch('keydown', { key: 'ArrowDown' });
    const rowArrow7 = document.activeElement === unitRows7[1];
    const canvasAudit7 = $('ph-canvas');
    canvasAudit7.focus();
    const scaleAudit7 = phUi7.getView().scale;
    const ctrlEv7 = canvasAudit7.dispatch('keydown', { key: '+', ctrlKey: true });
    const ctrlIgnored7 = phUi7.getView().scale === scaleAudit7
      && !ctrlEv7.defaultPrevented;
    canvasAudit7.dispatch('keydown', { key: '＋' });
    const fullwidth7 = phUi7.getView().scale > scaleAudit7;
    // 甲標的の魚雷切れでは目標艦セレクトを無効化する
    st7 = phUi7.getState();
    st7.midgets[0].torpedoes = 0;
    document.querySelectorAll('[data-ph-unit]')[0].click();
    const midgetNoTorpedo7 = document
      .querySelectorAll('[data-ph-midget-target]')[0].disabled === true
      && $('ph-midget-panel').innerHTML.includes('魚雷を使い切っているため');
    phUi7.close();
    const closeFocus7 = document.activeElement === caller7
      && [...document.body.children].every((el) => !el.inert);
    caller7.remove();
    check('UI真珠湾UI18・19監査: 開閉inert・DOM順・ロービング・修飾/全角キー・魚雷切れ',
      inertOk7 && domOrder7 && roving7 && rowArrow7 && ctrlIgnored7
      && fullwidth7 && midgetNoTorpedo7 && closeFocus7,
      `${inertOk7}/${domOrder7}/${roving7}/${rowArrow7}/${ctrlIgnored7}/${fullwidth7}/${midgetNoTorpedo7}/${closeFocus7}`);
    if (realConfirm7) globalThis.confirmDialog = realConfirm7;
    stubDraw();
  } catch (e) { check('UI真珠湾UI18・19: 細部・キーボード経路', false, e.stack); stubDraw(); }

  console.log('[ui] 戦略画面: 上陸・甲標的・入港・空輸の表示条件');
  try {
    // 敵拠点（マニラ）沖・部隊積載・甲標的母艦・交戦中 → 上陸/準備砲撃/甲標的が出て入港は出ない
    let st = newState();
    let f = jpFleet(st);
    const manila = st.bases.find((b) => b.id === 'manila');
    placeFleet(f, manila); f.troopLoad = troops(); makeMidgetMother(f, 3); unlockMidget(st);
    api.declareWar(st, 'JP', 'US', []);
    await bootStrategic(st);
    let html = selectStrat('fleet', f.id);
    check('UI上陸: 敵拠点沖の積載艦隊に強襲上陸・準備砲撃・甲標的が出る（2026-12-17欠陥の回帰）',
      hasBtn(html, 'btn-amphib-landing') && hasBtn(html, 'btn-amphib-prep') && hasBtn(html, 'btn-midget-strike')
      && html.includes(manila.short), html.slice(0, 200));
    check('UI上陸: 艦隊名直下に上陸可能バッジが出る（2026-12-25導線）',
      hasBtn(html, 'btn-landing-jump') && html.includes('[上陸可能]'), html.slice(0, 200));
    check('UI入港: 敵港は入港先にならない', !hasBtn(html, 'btn-strat-dock'));
    // 敵拠点詳細にも上陸案内と近傍艦隊への誘導が出る（敵守備の正確値は出さない）
    const enemyHtml = selectStrat('base', manila.id);
    check('UI上陸: 敵拠点詳細に上陸可能案内と艦隊選択誘導が出る（2026-12-25導線）',
      enemyHtml.includes('[上陸可能]') && enemyHtml.includes(`data-select-landing-fleet="${f.id}"`),
      enemyHtml.slice(0, 300));
    html = selectStrat('fleet', f.id);
    // 押下経路: 交戦中も確認ダイアログを挟み、取消では実行せず、承認で実行関数へ届く
    const realConfirmLanding = globalThis.confirmDialog;
    let landingConfirmMsg = '';
    try {
      globalThis.confirmDialog = async (msg) => { landingConfirmMsg = msg; return false; };
      $('btn-amphib-landing').click();
      await tick();
      const cancelledLanding = landingConfirmMsg.includes('揚陸見込み')
        && landingConfirmMsg.includes('積載部隊')
        && !/上陸|橋頭堡|占領/.test($('strat-log').innerHTML);
      globalThis.confirmDialog = async () => true;
      $('btn-amphib-landing').click();
      await tick();
      check('UI上陸: 確認取消で実行せず、承認でボタン押下が実行経路へ届きログに残る',
        cancelledLanding && /上陸|橋頭堡|占領/.test($('strat-log').innerHTML),
        `${landingConfirmMsg} / ${$('strat-log').innerHTML.slice(0, 200)}`);
    } finally {
      if (realConfirmLanding) globalThis.confirmDialog = realConfirmLanding;
    }

    // 部隊なし → 上陸は出ず甲標的は出る
    st = newState(); f = jpFleet(st);
    placeFleet(f, st.bases.find((b) => b.id === 'manila')); f.troopLoad = [];
    makeMidgetMother(f, 3); unlockMidget(st); api.declareWar(st, 'JP', 'US', []);
    await bootStrategic(st); html = selectStrat('fleet', f.id);
    check('UI上陸: 積載部隊がなければ上陸ボタンは出ず甲標的は出る',
      !hasBtn(html, 'btn-amphib-landing') && hasBtn(html, 'btn-midget-strike'));
    check('UI上陸: ボタンが出ない理由（最寄り候補・未積載）が艦隊詳細に出る（2026-12-25導線）',
      html.includes('[上陸条件]') && html.includes('未積載'), html.slice(0, 300));

    // 非交戦の敵国拠点 → 上陸は出る（宣戦確認つき）・甲標的は出ない（交戦が要求条件）
    st = newState(); f = jpFleet(st);
    placeFleet(f, st.bases.find((b) => b.id === 'manila')); f.troopLoad = troops();
    makeMidgetMother(f, 3); unlockMidget(st);
    await bootStrategic(st); html = selectStrat('fleet', f.id);
    check('UI条件: 非交戦国へは上陸が出て甲標的は出ない（要求条件と表示条件の一致）',
      hasBtn(html, 'btn-amphib-landing') && !hasBtn(html, 'btn-midget-strike'));

    // 中立拠点 → 上陸は出て甲標的は出ない
    st = newState(); f = jpFleet(st);
    const neutral = st.bases.find((b) => b.owner === 'NEUTRAL' && b.canLand !== false);
    placeFleet(f, neutral); f.troopLoad = troops(); makeMidgetMother(f, 3); unlockMidget(st);
    await bootStrategic(st); html = selectStrat('fleet', f.id);
    check('UI条件: 中立拠点へは上陸が出て甲標的は出ない',
      hasBtn(html, 'btn-amphib-landing') && !hasBtn(html, 'btn-midget-strike'));

    // 友好港沖・貨物積載 → 入港・揚陸が出て上陸は出ない。入港クリックで拠点表示へ移る
    st = newState(); f = jpFleet(st);
    const kure = st.bases.find((b) => b.id === 'kure');
    placeFleet(f, kure); f.troopLoad = troops(); f.cargoLoad = { fuel: 100 };
    await bootStrategic(st); html = selectStrat('fleet', f.id);
    check('UI入港: 友好港沖では入港・揚陸が出て上陸は出ない',
      hasBtn(html, 'btn-strat-dock') && hasBtn(html, 'btn-unload-cargo') && !hasBtn(html, 'btn-amphib-landing'));
    const dockLabel = html.match(/id="btn-strat-dock">([^<]+)へ入港/)?.[1];
    $('btn-strat-dock').click();
    check('UI入港: 入港クリックで拠点詳細へ切り替わる', Boolean(dockLabel) && detail().includes(dockLabel), dockLabel);

    // 在泊・甲標的消耗 → 再搭載が出て発進・上陸は出ない
    st = newState(); f = jpFleet(st);
    f.dockedBaseId = kure.id; f.lat = kure.lat; f.lon = kure.lon; f.troopLoad = troops();
    makeMidgetMother(f, 1); unlockMidget(st);
    await bootStrategic(st); html = selectStrat('fleet', f.id);
    check('UI甲標的: 在泊中は再搭載が出て発進・上陸は出ない',
      hasBtn(html, 'btn-midget-replenish') && !hasBtn(html, 'btn-midget-strike') && !hasBtn(html, 'btn-amphib-landing'));
    check('UI上陸: 入港中の積載艦隊には出港が必要な旨と最寄り候補が出る（2026-12-25導線）',
      html.includes('[上陸条件]') && html.includes('入港中（出港が必要です）'), html.slice(0, 300));
    // 積載モーダル: 次手順案内と閉じる導線
    $('btn-open-load').click();
    const loadHtml = $('load-modal-body').innerHTML;
    check('UI積載: 積載モーダルに次手順案内と閉じて艦隊詳細への導線が出る（2026-12-25導線）',
      loadHtml.includes('次手順') && loadHtml.includes('出港') && hasBtn(loadHtml, 'btn-load-next-close'),
      loadHtml.slice(0, 300));

    // 空輸: 友好飛行場近傍の艦載機あり艦隊 → 空輸補充。遠方艦隊 → 出ない
    st = newState(); f = jpFleet(st);
    const airKey = Object.keys(globalThis.SolomonAircraft.AIRCRAFT_TYPES)[0];
    f.ships[0] = { ...f.ships[0], airUnits: { [airKey]: 6 } };
    placeFleet(f, kure, 0.5, 0.5);
    const far = st.fleets.filter((x) => x.owner === 'JP')[1];
    far.ships[0] = { ...far.ships[0], airUnits: { [airKey]: 6 } };
    far.lat = 0; far.lon = 180; far.dockedBaseId = null; far.waypoints = [];
    await bootStrategic(st);
    html = selectStrat('fleet', f.id);
    const farHtml = selectStrat('fleet', far.id);
    check('UI空輸: 友好飛行場近傍でのみ艦載機空輸補充が出る',
      html.includes('data-cv-transfer=') && !farHtml.includes('data-cv-transfer='));
  } catch (e) { check('UI戦略: 上陸・甲標的・入港・空輸', false, e.stack); }

  console.log('[ui] 戦略画面: 拠点・編成・航空発進・外交判断・図鑑');
  try {
    // 拠点マトリクス: 自軍本土（編成可）／人的資源なし（編成不可表示）／敵拠点（操作なし）／交戦中敵拠点（作戦命令）
    let st = newState();
    const kure = st.bases.find((b) => b.id === 'kure');
    kure.cement = 0; kure.ammo = 0;
    await bootStrategic(st);
    let html = selectStrat('base', 'kure');
    check('UI編成: 自軍拠点に編成ボタンが出て要塞化・地雷は資源不足で無効化される',
      html.includes('data-form-unit=') && btnDisabled(html, 'btn-fortify') && btnDisabled(html, 'btn-mine'));
    const manilaHtml = selectStrat('base', 'manila');
    check('UI拠点: 敵拠点には自軍操作ボタンが出ず概算表示になる',
      !manilaHtml.includes('data-form-unit=') && !hasBtn(manilaHtml, 'btn-base-facility') && manilaHtml.includes('施設概算'));

    st = newState();
    if (st.historical?.mobilization?.JP) { st.historical.mobilization.JP.manpower = 0; st.historical.mobilization.JP.skilled = 0; }
    const contested = st.bases.find((b) => b.id === 'manila');
    contested.groundUnits = [...(contested.groundUnits || []),
      { id: 'ui_g1', name: '橋頭堡部隊', owner: 'JP', category: 'infantry', manpower: 2000, orgPct: 100, equipment: {} }];
    await bootStrategic(st);
    html = selectStrat('base', 'kure');
    check('UI編成: 人的資源・熟練工不足では編成不可と理由が表示される',
      html.includes('編成不可') && /人的資源不足|熟練工不足/.test(html));
    const contestedHtml = selectStrat('base', 'manila');
    check('UI拠点: 自軍部隊がいる敵拠点には作戦命令ボタンが出る', hasBtn(contestedHtml, 'btn-operation-orders'));

    // 航空発進: 航空機のある自軍基地で索敵/攻撃モードが開く
    st = newState();
    const airBase = st.bases.find((b) => b.owner === 'JP' && (b.airbaseLv || 0) > 0
      && Object.values(b.airUnits || {}).some((c) => c > 0));
    await bootStrategic(st);
    html = selectStrat('base', airBase.id);
    const hasAirBtns = html.includes('data-air-mode="recon"') && html.includes('data-air-mode="strike"');
    let reconOpened = false, strikeOpened = false;
    if (hasAirBtns) {
      $('strat-detail').querySelectorAll('[data-air-mode]').find((el) => el.dataset.airMode === 'recon').click();
      reconOpened = detail().includes('data-rc-launch=');
      $('strat-detail').querySelectorAll('[data-air-mode]').find((el) => el.dataset.airMode === 'strike').click();
      strikeOpened = detail().includes('data-wave-type=');
    }
    check('UI航空: 自軍基地で扇形索敵・攻撃発進パネルが開く', hasAirBtns && reconOpened && strikeOpened,
      `base=${airBase.id} btns=${hasAirBtns} recon=${reconOpened} strike=${strikeOpened}`);
    check('UI航空: 常設命令の任務ボタンが出る', detail().includes('data-so-mission=') && detail().includes('data-so-set='));

    // 外交判断モーダル: 判断待ちを投入して読込 → 実行/保留/見送りが出て保留で閉じる
    st = newState();
    st.historical.pendingDecisions = ['tripartite'];
    await bootStrategic(st);
    const decisionShown = Boolean($('hist-yes') && $('hist-hold') && $('hist-no'));
    if (decisionShown) { $('hist-hold').click(); await tick(); }
    check('UI外交判断: 判断待ちモーダルが出て保留で閉じる', decisionShown && !$('hist-hold'));

    // 最終判定モーダル
    st = newState();
    st.historical.judgmentPendingModal = true;
    st.historical.finalJudgment = { year: 1945, month: 8, result: '敗北', detail: '判定文', score: 600,
      parts: { bases: 1, military: 2, reserves: 3, diplomacy: 4, shipping: 5, objectives: 6, penalties: 0 },
      objectivesAchieved: 0, heldHomeland: 0, southern: 0 };
    await bootStrategic(st);
    const judgmentShown = Boolean($('judge-continue') && $('judge-close'));
    if (judgmentShown) { $('judge-continue').click(); await tick(); }
    check('UI最終判定: 判定モーダルが出て継続で閉じログ文が重複しない',
      judgmentShown && !$('judge-continue') && !$('strat-log').innerHTML.includes('判定後も判定後も'));

    // 兵器図鑑フィルタ: 種別チップ・所有国・検索が件数表示へ反映される
    await bootStrategic(null);
    const enc = globalThis.SolomonWeaponEncyclopedia;
    enc.openEncyclopedia();
    const allCount = $('enc-count').textContent;
    $('enc-chips').querySelectorAll('[data-enc-kind]').find((el) => el.dataset.encKind === 'air').click();
    const ownerSel = $('enc-owner'); ownerSel.value = 'JP'; ownerSel.dispatch('change');
    const search = $('enc-search'); search.value = '零戦'; search.dispatch('input');
    const expected = enc.filterEntries({ query: '零戦', kind: 'air', owner: 'JP', category: 'all', yearBand: 'all', sort: 'year' }).length;
    collect($('encyclopedia-modal-body').innerHTML);
    check('UI図鑑: 種別・所有国・検索フィルタが件数へ反映される',
      allCount !== $('enc-count').textContent && $('enc-count').textContent === `${expected}件` && expected > 0,
      `all=${allCount} now=${$('enc-count').textContent} expected=${expected}`);
    // ヘッダーボタン: 外交モーダル（判断事項・貿易交渉）と技術モーダルが開く
    $('btn-open-factions').click();
    collect($('faction-modal-body').innerHTML);
    check('UI外交画面: ヘッダーから開いて判断事項・配分が描画される',
      $('faction-modal-body').innerHTML.includes('国家配分') && $('faction-modal-body').innerHTML.includes('data-alloc=')
      && $('faction-modal-body').innerHTML.includes('data-trade='),
      $('faction-modal-body').innerHTML.slice(0, 160));
    check('UI外交画面: 満州国・タイ・仏印カードに要請と支援上限が出て、他国には出ない',
      $('faction-modal-body').innerHTML.includes('data-ally-request="MAN|resource"')
      && $('faction-modal-body').innerHTML.includes('data-ally-request="TH|resource"')
      && $('faction-modal-body').innerHTML.includes('data-ally-request="FR|resource"')
      && $('faction-modal-body').innerHTML.includes('data-ally-aidcap="TH|30"')
      && $('faction-modal-body').innerHTML.includes('data-ally-aidcap="MAN|30"')
      && $('faction-modal-body').innerHTML.includes('タイとは別のこの上限')
      && $('faction-modal-body').innerHTML.includes('受諾の見込み')
      && $('faction-modal-body').innerHTML.includes('data-ally-request="MAN|military"')
      && $('faction-modal-body').innerHTML.includes('data-ally-option="MAN|military|soviet_defense"')
      && $('faction-modal-body').innerHTML.includes('data-ally-request="FR|base"')
      && !$('faction-modal-body').innerHTML.includes('data-ally-request="US|'));
    // 判断8・12: 外交画面に国家人口の別掲（全13陣営）と英国勘定の前提差が出る
    {
      const factionHtml = $('faction-modal-body').innerHTML;
      const natPop = globalThis.SolomonStrategicUI.NATIONAL_POPULATION_1935 || {};
      check('判断12: 国家人口1935年概数が全13陣営分あり外交画面に別掲される',
        Object.keys(world.STRATEGIC_FACTION_PROFILES).length === 13
        && Object.keys(world.STRATEGIC_FACTION_PROFILES).every((c) => natPop[c]?.label && natPop[c]?.note)
        && factionHtml.includes('国家人口（1935年・史実概数・表示用）')
        && factionHtml.includes('本土約6,900万人') && factionHtml.includes('インド約3億6,000万人')
        && factionHtml.includes('約4億8,000万人') && factionHtml.includes('中国人口の内数')
        && factionHtml.includes('生産や人的資源の数値には接続していません')
        && factionHtml.includes('拠点の人口は都市人口'));
      check('判断8: 英国貿易枠（本土・帝国総量）と東洋原資（東洋配分）の前提差が外交画面に出る',
        factionHtml.includes('英国の勘定は二つあります')
        && factionHtml.includes('英国本土と帝国全体の輸出余力')
        && factionHtml.includes('東洋へ回す配分だけを切り取った別勘定')
        && factionHtml.includes('母集団が違います'));
      const tokyoPopHtml = selectStrat('base', 'tokyo');
      const manilaPopHtml = selectStrat('base', 'manila');
      check('判断11・12: 自軍拠点詳細に開始時規模と都市人口注記が出て、敵拠点に真値は出ない',
        tokyoPopHtml.includes('規模: 主要拠点（1935〜37年の開始時規模で、戦時潜在力ではありません')
        && tokyoPopHtml.includes('都市人口: 約660万人')
        && tokyoPopHtml.includes('国家人口ではありません')
        && !manilaPopHtml.includes('都市人口: 約')
        && !manilaPopHtml.includes('規模:'));
      const wiki = globalThis.SolomonWiki;
      check('判断8・11・12・15: wikiに英国勘定・tier方針・人口の別掲・初期スコア660が明記される',
        wiki.searchEntries('昆明').some((e) => e.id === 'base-tier')
        && wiki.ENTRIES.find((e) => e.id === 'base-tier').body.join('').includes('延安は小拠点')
        && wiki.ENTRIES.find((e) => e.id === 'trade').body.join('').includes('英国本土と帝国全体の輸出余力')
        && wiki.ENTRIES.find((e) => e.id === 'uk-offmap').body.join('').includes('東洋配分だけの勘定')
        && wiki.ENTRIES.find((e) => e.id === 'mobilization').body.join('').includes('英国は本土のみ')
        && wiki.ENTRIES.find((e) => e.id === 'victory').body.join('').includes('戦略スコアは、NORMALで660、EASYで678')
        && wiki.ENTRIES.find((e) => e.id === 'victory').body.join('').includes('勝利の目安1000・大勝利の目安1180はこの開始値から測った据え置き'));
      // 米本土追加監査（2026-12-25担当3）: wiki拠点数・ALSIB/オフマップ説明の追随と、
      // 新拠点（敵）の詳細で真値を出さないこと
      {
        const wikiAll = wiki.ENTRIES.map((e) => `${e.title} ${e.keywords || ''} ${e.body.join('')}`).join('\n');
        const fairHtml = selectStrat('base', 'fairbanks');
        const anchHtml = selectStrat('base', 'anchorage');
        check('米本土追加UI: wikiは450拠点・ALSIB保持条件・マガダン/ヤクーツク拠点化を明記し旧文面が残らない',
          wikiAll.includes('450拠点') && !wikiAll.includes('401拠点')
          && wikiAll.includes('空輸は引渡し地点とノームを米国が、ヤクーツクと終点のクラスノヤルスクをソ連が保持している間だけ続きます')
          && wikiAll.includes('マガダン（ダリストロイ金鉱）とヤクーツク（ALSIB空路の司令部）は拠点として置かれ')
          && !wikiAll.includes('地図北限の外')
          && fairHtml.includes('フェアバンクス') && anchHtml.includes('アンカレッジ')
          && !fairHtml.includes('都市人口: 約') && !anchHtml.includes('都市人口: 約'),
          `fair=${fairHtml.slice(0, 120)} anch=${anchHtml.slice(0, 120)}`);
      }
      check('監査F9: 国家人口別掲が是正値（満州3500・蘭印6500・仏印2200・朝鮮2300・台湾520・CCP陝北100万級）',
        natPop.MAN.label.includes('3,500万人') && natPop.NL.note.includes('蘭印約6,500万人')
        && natPop.FR.note.includes('仏印約2,200万人') && natPop.JP.note.includes('朝鮮約2,300万人')
        && natPop.JP.note.includes('台湾約520万人') && natPop.CCP.label.includes('陝北根拠地は約100万人級'));
      check('監査F4・F7: wiki船台文面が占有しない旨、使用権表示ヘルパーが「使用権: ソ連」を出す',
        wiki.ENTRIES.map((e) => e.body.join('')).join('').includes('初期建造艦＝開戦前から工事中の艦や回航中の艦は船台を占有しません')
        && !wiki.ENTRIES.map((e) => e.body.join('')).join('').includes('初期建造艦も船台を占有します')
        && globalThis.SolomonStrategicUI.formatBaseAccessOwnerHtml({ owner: 'NEUTRAL', accessOwner: 'SU' }).includes('使用権: ソ連')
        && globalThis.SolomonStrategicUI.formatBaseAccessOwnerHtml({ owner: 'JP', accessOwner: 'JP' }) === '');
      check('wiki初心者校正: 冒頭は公開ショート優先・用語集に基本語・真値表現なし・段落が長すぎない',
        wiki.ENTRIES.find((e) => e.id === 'start-here').body[0].includes('いま遊べるのは、真珠湾攻撃と第二次ソロモン海戦')
        && wiki.ENTRIES.find((e) => e.id === 'pearlHarbor').body[0].includes('まず全体像です')
        && wiki.ENTRIES.find((e) => e.id === 'terms1').body.join('').includes('索敵＝敵を探すこと')
        && !wiki.ENTRIES.some((e) => e.body.join('').includes('真値'))
        && wiki.ENTRIES.every((e) => e.body.every((para) => para.length <= 900)));
      check('wiki監査: 開発中ロング表示・章指定でも全カテゴリ検索・セーブ再開経路・ボタン名・改行記号なし', (() => {
        const html = wiki.renderWikiHtml({ query: '', cat: 'economy' });
        const save = wiki.ENTRIES.find((e) => e.id === 'save').body.join('');
        const all = wiki.ENTRIES.map((e) => e.body.join('')).join('');
        return html.includes('開発中ロング中心')
          && save.includes('戦闘の続きから再開する') && save.includes('途中保存は削除され')
          && all.includes('「5分進める」') && all.includes('「節目まで」')
          && !all.includes('\\n')
          && wiki.searchEntries('セーブできない', 'all').some((e) => e.id === 'save');
      })());
      const score0 = globalThis.SolomonHistorical.strategicScore(newState(), 'JP');
      check('判断15: 日本初期スコア660・勝利1000・大勝利1180が据え置き',
        score0.total === 660 /* 追加拠点残り18件でJP拠点+6・南鳥島で+7 */ && score0.victoryScore === 1000 && score0.greatVictoryScore === 1180
        && score0.parts.bases === 361 /* 日本本土7件 */ && score0.parts.military === 202,
        JSON.stringify(score0));
    }
    $('btn-open-tech').click();
    collect($('tech-modal-body').innerHTML);
    check('UI技術画面: ヘッダーから開いて技術ツリーが描画される',
      $('tech-modal-body').innerHTML.length > 500);
    // ヘッダーモーダル実クリック（未実行領域の解消: 工場備蓄・定期輸送・国家兵站）
    for (const [btn, body] of [['btn-open-factory', 'factory-modal-body'],
      ['btn-open-convoy', 'convoy-modal-body'], ['btn-open-logistics-sum', 'logistics-summary-body']]) {
      $(btn).click();
      const html = collect($(body).innerHTML);
      check(`UIモーダル実クリック: ${btn} が描画され内部値が露出しない`,
        html.length > 200 && !html.includes('undefined') && !html.includes('NaN'),
        html.slice(0, 160));
    }
    // ターン進行ボタン（実経路: 戦略ターン＋AIターン）
    $('btn-start-new-game').click();
    await tick();
    const dateBefore = $('strat-date-badge').textContent;
    $('btn-next-strat-turn').click();
    await tick();
    check('UI戦略: ターン進行ボタンで日付が進む', $('strat-date-badge').textContent !== dateBefore,
      `${dateBefore} -> ${$('strat-date-badge').textContent}`);
    // wiki
    globalThis.SolomonWiki.openWiki();
    collect($('wiki-modal-body').innerHTML);
    check('UIwiki: 開いて本文が描画される', $('wiki-modal-body').innerHTML.length > 500
      && $('wiki-modal').classList.contains('open'));
    // 遅延読込ローダ実経路（2026-12-24スリム化）: 未読込→ローディング→失敗文面→再試行→開く
    {
      const realWiki = globalThis.SolomonWiki;
      const findLazyScript = () => [...document.body.children]
        .filter((el) => String(el.src || '').includes('ui/wiki.js')).pop();
      try {
        delete globalThis.SolomonWiki;
        $('wiki-modal').classList.remove('open');
        $('btn-open-wiki').click();
        const loadingShown = $('wiki-modal').classList.contains('open')
          && $('wiki-modal-body').innerHTML.includes('読み込んでいます');
        const firstScript = findLazyScript();
        if (firstScript?.onerror) firstScript.onerror();
        await tick();
        const failureShown = $('wiki-modal-body').innerHTML.includes('読み込みに失敗しました');
        const retryBtn = $('wiki-modal-body').querySelector('[data-lazy-retry]');
        if (retryBtn) retryBtn.click();
        const secondScript = findLazyScript();
        // 読込完了しても宣言グローバルが無い場合は失敗として扱い、script要素を
        // 残さず再試行できる（バグチェック2027-01-01）
        if (secondScript?.onload) secondScript.onload();
        await tick();
        const missingGlobalFailure = $('wiki-modal-body').innerHTML.includes('読み込みに失敗しました')
          && Boolean(secondScript) && !document.body.children.includes(secondScript);
        const retryBtn2 = $('wiki-modal-body').querySelector('[data-lazy-retry]');
        if (retryBtn2) retryBtn2.click();
        const thirdScript = findLazyScript();
        globalThis.SolomonWiki = realWiki;
        if (thirdScript?.onload) thirdScript.onload();
        await tick();
        check('UI遅延読込: wiki初回はローディング→失敗文面→再試行で開く',
          loadingShown && failureShown && Boolean(retryBtn) && secondScript !== firstScript
          && missingGlobalFailure && Boolean(retryBtn2)
          && thirdScript !== secondScript
          && $('wiki-modal-body').innerHTML.length > 500
          && !$('wiki-modal-body').innerHTML.includes('読み込みに失敗しました'),
          `loading=${loadingShown} failure=${failureShown} retry=${Boolean(retryBtn)} missingGlobal=${missingGlobalFailure}`);
      } finally {
        globalThis.SolomonWiki = realWiki;
      }
    }
    // 真珠湾遅延読込実経路（2027-01-01）: 読込中は開始ボタン無効化＋文言、
    // 読込中にシナリオ選択が変わったら開かず、失敗はnoticeDialogで知らせて再試行できる
    {
      const cuiLazy = globalThis.SolomonCommonUI;
      const realLoadLazyBundle = cuiLazy.loadLazyBundle;
      const realNotice = globalThis.noticeDialog;
      const notices = [];
      let resolveLoad = null, loadMode = 'pending';
      try {
        await bootStrategic(null);
        globalThis.noticeDialog = (msg) => { notices.push(String(msg)); return Promise.resolve(true); };
        const stubLoadLazyBundle = (name) => {
          if (name !== 'pearlHarbor') return realLoadLazyBundle(name);
          if (loadMode === 'fail') return Promise.reject(new Error('test load failure'));
          return new Promise((resolve) => { resolveLoad = resolve; });
        };
        cuiLazy.loadLazyBundle = stubLoadLazyBundle;
        const selectCard = (id) => $('scenario-list-container')
          .querySelectorAll('[data-sc-id]').find((el) => el.dataset.scId === id).click();
        selectCard('short_1941_12_07_pearl_harbor');
        const startBtn = $('btn-start-new-game');
        const startBtnText = startBtn.textContent;
        startBtn.click();
        await tick();
        const loadingShown = startBtn.disabled && startBtn.textContent.includes('読み込んでいます');
        selectCard('long_1935_01_01'); // 読込中に選択変更
        resolveLoad();
        await tick();
        const notOpenedAfterChange = !globalThis.SolomonPearlHarborUI.isOpen()
          && !startBtn.disabled && startBtn.textContent === startBtnText;
        loadMode = 'fail';
        selectCard('short_1941_12_07_pearl_harbor');
        startBtn.click();
        await tick(); await tick();
        const failureNoticed = notices.some((m) => m.includes('真珠湾攻撃シナリオの読み込みに失敗しました'))
          && !startBtn.disabled && startBtn.textContent === startBtnText
          && !globalThis.SolomonPearlHarborUI.isOpen();
        cuiLazy.loadLazyBundle = realLoadLazyBundle;
        startBtn.click();
        await tick(); await tick();
        const retryOpened = globalThis.SolomonPearlHarborUI.isOpen();
        if (retryOpened) globalThis.SolomonPearlHarborUI.close();
        // 読込中にロード画面へ移る／wikiモーダルを開いた場合は後から被せない
        // （バグチェック2027-01-01）。戻って押し直せば開く。
        cuiLazy.loadLazyBundle = stubLoadLazyBundle;
        loadMode = 'pending';
        startBtn.click();
        await tick();
        $('tab-menu-load').click();
        resolveLoad();
        await tick();
        const notOpenedOnLoadPane = !globalThis.SolomonPearlHarborUI.isOpen() && !startBtn.disabled;
        $('tab-menu-scenario').click();
        startBtn.click();
        await tick();
        $('wiki-modal').classList.add('open');
        resolveLoad();
        await tick();
        const notOpenedUnderWiki = !globalThis.SolomonPearlHarborUI.isOpen() && !startBtn.disabled;
        $('wiki-modal').classList.remove('open');
        cuiLazy.loadLazyBundle = realLoadLazyBundle;
        startBtn.click();
        await tick(); await tick();
        const reopenedAfterReturn = globalThis.SolomonPearlHarborUI.isOpen();
        if (reopenedAfterReturn) globalThis.SolomonPearlHarborUI.close();
        // 未知の束名は無言で成功扱いにしない
        let unknownBundleRejected = false;
        try { await realLoadLazyBundle('__no_such_bundle__'); } catch { unknownBundleRejected = true; }
        check('UI遅延読込: 真珠湾は読込中無効化・選択変更で開かず・失敗後再試行で開く',
          loadingShown && notOpenedAfterChange && failureNoticed && retryOpened
          && notOpenedOnLoadPane && notOpenedUnderWiki && reopenedAfterReturn
          && unknownBundleRejected,
          `loading=${loadingShown} change=${notOpenedAfterChange} fail=${failureNoticed} retry=${retryOpened} loadPane=${notOpenedOnLoadPane} wiki=${notOpenedUnderWiki} reopen=${reopenedAfterReturn} unknown=${unknownBundleRejected} notices=${notices.join('|')}`);
      } finally {
        cuiLazy.loadLazyBundle = realLoadLazyBundle;
        if (realNotice) globalThis.noticeDialog = realNotice;
        if (globalThis.SolomonPearlHarborUI.isOpen()) globalThis.SolomonPearlHarborUI.close();
      }
    }
    // 海戦判断待ち中は「3日進める」が無効化され、押しても日付が進まない（2026-12-20）
    {
      const stPend = newState();
      const jpF = jpFleet(stPend);
      const usF = stPend.fleets.find((f) => f.owner === 'US');
      stPend.pendingEncounters = [{
        id: 'enc_ui_test', zoneId: 'ui_test', zoneName: 'テスト海域', battleName: 'テスト海戦',
        lat: jpF.lat, lon: jpF.lon, involvesPlayer: true, detectedTurn: stPend.currentTurn,
        fleetIds: [jpF.id, usF.id], axisFleets: [jpF.id], alliesFleets: [usF.id],
        sideAOwners: ['JP'], sideBOwners: ['US'], baseIds: []
      }];
      await bootStrategic(stPend);
      const pendDate = $('strat-date-badge').textContent;
      const nextBtn = $('btn-next-strat-turn');
      const disabledWhilePending = nextBtn.disabled === true
        && String(nextBtn.title).includes('指揮方針を決めるまで');
      nextBtn.click(); // 無効化中は発火しない
      await tick();
      // 無効化を外して押しても、ハンドラ側ガードで進まず判断画面が開く
      nextBtn.disabled = false;
      nextBtn.click();
      await tick();
      check('UI海戦判断: 判断待ち中は3日進められず判断画面が開く',
        disabledWhilePending && nextBtn.textContent.includes('海戦判断待ち') && $('strat-date-badge').textContent === pendDate
        && $('encounter-modal').classList.contains('open')
        && $('encounter-modal-body').innerHTML.includes('指揮方針を決めるまで次の3日へは進めません'),
        `disabled=${disabledWhilePending} date=${pendDate}->${$('strat-date-badge').textContent} modal=${$('encounter-modal').classList.contains('open')}`);
    }
  } catch (e) { check('UI戦略: 拠点・編成・航空・判断・図鑑', false, e.stack); }

  console.log('[ui] 同盟国資産の操作権限（方針統一）');
  try {
    const st = newState();
    await bootStrategic(st);
    // 鞍山（満州国・自軍部隊なし）: 建設・訓練・空輸・行軍ボタンなし、同盟駐留は共有情報として表示
    const anzanHtml = selectStrat('base', 'anzan');
    check('UI同盟拠点: 産業建設・訓練・空輸・行軍ボタンが出ず同盟国運用の注記が出る',
      !hasBtn(anzanHtml, 'btn-base-facility') && !hasBtn(anzanHtml, 'btn-base-drill')
      && !hasBtn(anzanHtml, 'btn-base-ferry') && !hasBtn(anzanHtml, 'btn-ground-move')
      && anzanHtml.includes('同盟国の拠点です'), anzanHtml.slice(0, 200));
    check('UI同盟拠点: 同盟駐留部隊を敵部隊と誤表示しない',
      anzanHtml.includes('同盟駐留（概況）') && !anzanHtml.includes('交戦中の敵部隊あり'));
    // 奉天（満州国・関東軍駐留。日本機は京城へ寄せたため配備機なし）:
    // 自軍行軍のみ可、建設・訓練・空輸は不可
    const mukdenHtml = selectStrat('base', 'mukden');
    check('UI同盟拠点: 自軍部隊の行軍は出るが建設・訓練・空輸は出ない',
      hasBtn(mukdenHtml, 'btn-ground-move') && !hasBtn(mukdenHtml, 'btn-base-ferry')
      && !hasBtn(mukdenHtml, 'btn-base-facility') && !hasBtn(mukdenHtml, 'btn-base-drill'));
    // 産業モーダル: 対象は自軍拠点のみ
    $('btn-open-facility').click();
    const facHtml = collect($('facility-modal-body').innerHTML);
    check('UI産業: 対象拠点切替に同盟国拠点が含まれない',
      !facHtml.includes('data-facbuild-base="anzan"') && facHtml.includes('data-facbuild-base="dalian"'));
    // 造船モーダル: 同盟港（営口）では起工不可・修理案内のみ
    selectStrat('base', 'yingkou');
    $('btn-open-dock').click();
    const dockHtml = collect($('dock-modal-body').innerHTML);
    check('UI造船: 同盟港では新造艦・商船の起工ボタンが出ない',
      dockHtml.includes('同盟国の泊地です') && !dockHtml.includes('data-build-class=')
      && !dockHtml.includes('data-build-merchant='), dockHtml.slice(0, 200));

    // 実行経路ガード（UIを迂回しても同盟資産を操作できない／AIの自国運用は止まらない）
    const gs = newState();
    const gAnzan = gs.bases.find((b) => b.id === 'anzan');
    const gMukden = gs.bases.find((b) => b.id === 'mukden');
    const gDalian = gs.bases.find((b) => b.id === 'dalian');
    const facGuard = api.startFacilityConstruction(gs, gAnzan, 'steelWorks', 'JP');
    const trainGuard = api.executeUnitTraining(gs, 'base', 'anzan');
    const gBangkok = gs.bases.find((b) => b.id === 'bangkok');
    const ferryGuard = api.ferryAircraftBetweenBases(gs, gBangkok, gDalian, 'hawk_2', 6, 'JP');
    check('実行ガード: 同盟拠点の施設建設・訓練・同盟機移転は拒否される',
      !facGuard.ok && !trainGuard.ok && !ferryGuard.ok,
      JSON.stringify([facGuard.reason, trainGuard.reason, ferryGuard.reason]));
    const aiState = newState();
    const aiAnzan = aiState.bases.find((b) => b.id === 'anzan');
    aiAnzan.cement = 9999; aiAnzan.iron = 9999;
    const aiBuild = api.startFacilityConstruction(aiState, aiAnzan, 'steelWorks');
    check('実行ガード: 同盟国AIの自国施設建設は止まらない', aiBuild.ok === true, JSON.stringify(aiBuild));
    // 自軍機の同盟基地への空輸受入は許可
    gDalian.airUnits = { type88_recon: 6 }; gDalian.avgas = 999;
    const ferryIn = api.ferryAircraftBetweenBases(gs, gDalian, gMukden, 'type88_recon', 6, 'JP');
    const ferryBack = api.ferryAircraftBetweenBases(gs, gMukden, gDalian, 'type88_recon', 6, 'JP');
    check('実行ガード: 自軍機の同盟基地への空輸受入と帰還空輸は許可される',
      ferryIn.ok === true && ferryBack.ok === true, JSON.stringify([ferryIn, ferryBack]));
    // 同盟工廠の起工ガード（呉を同盟所有に細工）
    const kure = gs.bases.find((b) => b.id === 'kure'); kure.owner = 'MAN';
    const shipGuard = api.startShipConstruction(gs, kure, 'kagero_dd', '', 'JP');
    const merchGuard = api.startMerchantConstruction(gs, kure, 'merchantCargo', 'JP');
    check('実行ガード: 同盟工廠での新造艦・商船起工は拒否される', !shipGuard.ok && !merchGuard.ok,
      JSON.stringify([shipGuard.reason, merchGuard.reason]));
    // 同盟部隊の乗船・行軍ガード
    const fleet = jpFleet(gs); const yingkou = gs.bases.find((b) => b.id === 'yingkou');
    fleet.dockedBaseId = 'yingkou'; fleet.lat = yingkou.lat; fleet.lon = yingkou.lon; fleet.troopLoad = [];
    const allyUnit = yingkou.groundUnits.find((u) => u.owner === 'MAN');
    const loadGuard = api.loadCargoAndTroopsToFleet(fleet, yingkou, null, [allyUnit.id]);
    const marchGuard = globalThis.SolomonGround.startLandMarch(gAnzan, 'dalian',
      [gAnzan.groundUnits.find((u) => u.owner === 'MAN').id], gs, 'JP');
    check('実行ガード: 同盟部隊の乗船・行軍は拒否され部隊は残る',
      !loadGuard.ok && !marchGuard.ok && yingkou.groundUnits.includes(allyUnit),
      JSON.stringify([loadGuard.reason, marchGuard.reason]));
    // 同盟国の輸送航路は削除できない
    gs.landConvoys = [{ id: 'ally_route', owner: 'MAN', fromBaseId: 'anzan', toBaseId: 'dalian', active: true }];
    const removedAlly = api.removeLandConvoyRoute(gs, 'ally_route', 'JP');
    check('実行ガード: 同盟国の陸路輸送航路は削除できない',
      removedAlly === false && gs.landConvoys.length === 1);
  } catch (e) { check('UI同盟国資産の操作権限', false, e.stack); }


  console.log('[ui] 大和型監査: 改装UI・識別図譜');
  try {
    const st = newState();
    st.eraYear = 1945; st.eraMonth = 6; st.currentTurn = 1270;
    {
      const defs = globalThis.SolomonTechTree.TECH_TREE_DEFS.JP;
      const want = new Set(['jp_25mm_aa_net', 'jp_nav_shinano_conv']);
      let grew = true;
      while (grew) { grew = false; defs.forEach((d) => { if (want.has(d.key)) (d.prereq || []).forEach((pk) => { if (!want.has(pk)) { want.add(pk); grew = true; } }); }); }
      st.factions.JP.unlockedTechs = [...new Set([...(st.factions.JP.unlockedTechs || []), ...want])];
    }
    const kure = st.bases.find((b) => b.id === 'kure');
    kure.iron = 999999; kure.cement = 999999; kure.ammo = 999999; kure.heavyOil = 999999;
    const yamato = { name: '大和', classKey: 'yamato_bb', sunk: false, mods: [], refits: [], fieldMods: [], airUnits: {} };
    const akashi = { name: '明石', classKey: 'akashi_ar', sunk: false, mods: [], refits: [], fieldMods: [], airUnits: {} };
    st.fleets.push({ id: 'ui_yamato_fleet', owner: 'JP', short: '大和隊', type: 'BB',
      dockedBaseId: 'kure', lat: kure.lat, lon: kure.lon, ships: [yamato, akashi], waypoints: [] });
    await bootStrategic(st);
    selectStrat('base', 'kure');
    $('btn-open-dock').click();
    const dockHtml = collect($('dock-modal-body').innerHTML);
    const refitSeg = (rk) => dockHtml.split('data-refit-ship=').find((seg) => seg.includes(rk)) || '';
    check('監査9 UI: 工作艦バナーが空母化を代替不可と明記し、改装ボタンに実工期・費用・必須条件が出る',
      dockHtml.includes('空母化など造船工廠必須の大改装は工作艦では代替できず')
      && !dockHtml.includes('造船工廠と同等の兵装改装')
      && refitSeg('yamato_aa_refit_1944').includes('実工期67日')
      && refitSeg('yamato_aa_refit_1944').includes('工作艦支援')
      && refitSeg('yamato_carrier_conversion').includes('実工期900日')
      && refitSeg('yamato_carrier_conversion').includes('鉄鋼720')
      && refitSeg('yamato_carrier_conversion').includes('生涯1隻まで')
      && !refitSeg('yamato_carrier_conversion').includes('実工期900日・工作艦支援'),
      dockHtml.slice(0, 300));
    // 確認ダイアログ: 取消では着工せず、承認で着工する
    const realConfirm = globalThis.confirmDialog;
    let confirmMsg = '';
    try {
      globalThis.confirmDialog = async (msg) => { confirmMsg = msg; return false; };
      $('dock-modal-body').querySelectorAll('[data-refit-ship]')
        .find((el) => el.dataset.refitShip.endsWith('yamato_aa_refit_1944')).click();
      await tick();
      const cancelled = confirmMsg.includes('実工期67日') && confirmMsg.includes('必須条件')
        && !$('strat-log').innerHTML.includes('対空兵装大改装（両舷副砲撤去・高角砲／機銃増備・13号電探追加）」着工');
      globalThis.confirmDialog = async () => true;
      $('dock-modal-body').querySelectorAll('[data-refit-ship]')
        .find((el) => el.dataset.refitShip.endsWith('yamato_aa_refit_1944')).click();
      await tick();
      check('監査9 UI: 着工前確認ダイアログ（取消で着工せず・承認で実工期つき着工ログ）',
        cancelled && $('strat-log').innerHTML.includes('着工（工期67日・工作艦支援）'),
        `${confirmMsg} / ${refitSeg('yamato_aa_refit_1944').slice(0, 300)} / ${$('strat-log').innerHTML.slice(0, 200)}`);
    } finally {
      if (realConfirm) globalThis.confirmDialog = realConfirm;
    }
    // 識別図譜: 1945年・信濃型技術解禁済みでも大和型最終形が消えない
    $('btn-open-catalog').click();
    const shipsTab = $('catalog-body').querySelectorAll('[data-cat-grp]')
      .find((el) => el.dataset.catGrp === 'ships');
    if (shipsTab) shipsTab.click();
    const catHtml = collect($('catalog-body').innerHTML);
    check('監査5 UI: 1945年識別図譜に大和型最終形と信濃型が両方掲載される',
      catHtml.includes('大和型戦艦（1945年最終形）') && catHtml.includes('信濃型')
      // 改装前加賀監査: 時期艦級は両方掲載（改装後が表示可能でも改装前を消さない）
      && catHtml.includes('加賀型空母（三段甲板時代）')
      && catHtml.includes('加賀型正規空母（近代化改装後）'),
      JSON.stringify(['大和型戦艦（1945年最終形）','信濃型','加賀型空母（三段甲板時代）','加賀型正規空母（近代化改装後）'].map((n) => [n, catHtml.includes(n)])));
  } catch (e) { check('UI大和型監査: 改装UI・識別図譜', false, e.stack); }

  console.log('[ui] 戦術画面: 実起動・モード・上陸/補給ボタン');
  const realTacDraw = globalThis.SolomonMap.drawMap;
  try {
    // 実ブラウザでは戦術画面への遷移でJSが再読込され外交状態は同盟判定へ戻る。
    // 同一プロセスで戦略シナリオを回した後でも同条件になるよう交戦状態を明示する。
    const warState = newState();
    api.declareWar(warState, 'JP', 'US', []);
    globalThis.SolomonHistorical.ensureHistoricalSystems(warState);
    // ハンドオフなし・ショート開始でもない → 戦略画面へ戻すガード
    domStub.resetDom('index.html');
    localStorage.clear(); sessionStorage.clear();
    runApp('ui/tactical-app.js');
    check('UI戦術: ハンドオフなしでは戦略画面へ戻す', String(globalThis.location.href).includes('strategic.html'));

    const bootTactical = async (battleState, compressed = false) => {
      domStub.resetDom('index.html');
      localStorage.clear(); sessionStorage.clear();
      const handoffText = JSON.stringify(api.exportBattleState(battleState));
      if (compressed) {
        await globalThis.SolomonCommonUI.saveStoredPayload('pacificwar_tactical_handoff', 'tactical-handoff', handoffText, {});
      } else {
        localStorage.setItem('pacificwar_tactical_handoff', handoffText);
      }
      runApp('ui/tactical-app.js');
      await tick(); await tick(); // 非同期起動（解凍）の完了待ち
    };
    const tacDetail = () => collect($('detail-meta')?.innerHTML);
    const selectTac = (kind, id) => {
      const sel = $('quick-jump-select');
      sel.value = `${kind}:${id}`;
      sel.onchange();
      return tacDetail();
    };
    const newBattle = () => api.createBattleState({ eraYear: 1942, eraMonth: 8, playerSide: 'JP', currentTurn: 1, bases: api.bases });

    // 初期選択（無線封止中の空母艦隊）: 索敵・攻撃は無効、航路指定は有効。実描画を通す
    let bs = newBattle();
    await bootTactical(bs);
    check('UI戦術: app本体が起動し無線封止中は索敵・攻撃発進が無効化される',
      $('btn-mode-recon').disabled && $('btn-mode-strike').disabled && !$('btn-mode-waypoint').disabled
      && tacDetail().length > 100);
    globalThis.SolomonMap.drawMap = () => {};

    // 無線封止解除 → 索敵・攻撃が有効化され、モードボタンで設定パネルが開く
    bs = newBattle();
    const cv = bs.fleets.find((f) => f.owner === 'JP' && f.type === 'CV');
    cv.radioSilence = false;
    await bootTactical(bs);
    selectTac('fleet', cv.id);
    const modesEnabled = !$('btn-mode-recon').disabled && !$('btn-mode-strike').disabled;
    document.querySelectorAll('[data-mode]').find((el) => el.dataset.mode === 'air_recon').click();
    const reconPanel = collect($('recon-config-box').innerHTML).includes('rc-exec-launch');
    document.querySelectorAll('[data-mode]').find((el) => el.dataset.mode === 'air_strike').click();
    const strikePanel = collect($('recon-config-box').innerHTML).includes('data-wave-type=');
    check('UI戦術航空: 封止解除で索敵・攻撃モードが開く', modesEnabled && reconPanel && strikePanel,
      `modes=${modesEnabled} recon=${reconPanel} strike=${strikePanel}`);

    // 艦隊陣形変更（2027-01-02）: ソロモン自軍艦隊詳細に5陣形ボタンが出て、
    // 押すと選択中表示が移る。戦略画面（ロング）にも同じ入口がある。
    selectTac('fleet', cv.id);
    const formBtns = document.querySelectorAll('[data-fleet-formation]');
    const ringBtn = formBtns.find((el) => el.dataset.fleetFormation === 'ring');
    if (ringBtn) ringBtn.click();
    const formHtml = tacDetail();
    const stratSrcForm = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    check('UI艦隊陣形: ソロモンで陣形5種を変更でき、ロングにも入口がある',
      formBtns.length === 5 && Boolean(ringBtn)
      && formHtml.includes('艦隊陣形: <b>輪型陣</b>')
      && /data-fleet-formation="ring"[^>]*class="[^"]*active|class="[^"]*active[^"]*"[^>]*data-fleet-formation="ring"/.test(formHtml)
      && stratSrcForm.includes('data-fleet-formation') && stratSrcForm.includes('艦隊陣形:'),
      `btns=${formBtns.length} html=${formHtml.slice(formHtml.indexOf('艦隊陣形'), formHtml.indexOf('艦隊陣形') + 200)}`);

    // 敵拠点近傍・部隊積載 → 艦砲射撃・強襲上陸。友好港近傍・貨物 → 泊地補給・揚陸
    bs = newBattle();
    const enemyBase = bs.bases.find((b) => b.id === 'tulagi'); // 既知・上陸可の敵拠点
    const ownBase = bs.bases.find((b) => b.owner === 'JP');
    const atk = bs.fleets.find((f) => f.owner === 'JP' && f.type !== 'SS');
    atk.lat = enemyBase.lat + 0.1; atk.lon = enemyBase.lon + 0.1; atk.troopLoad = troops(); atk.radioSilence = false;
    const sup = bs.fleets.filter((f) => f.owner === 'JP' && f.id !== atk.id)[0];
    sup.lat = ownBase.lat + 0.1; sup.lon = ownBase.lon + 0.1;
    sup.cargoLoad = { fuel: 50 }; sup.troopLoad = []; sup.radioSilence = false;
    await bootTactical(bs);
    const atkHtml = selectTac('fleet', atk.id);
    const supHtml = selectTac('fleet', sup.id);
    check('UI戦術上陸: 敵拠点近傍の積載艦隊に艦砲射撃・上陸ボタンが出る',
      hasBtn(atkHtml, 'btn-bombard-base') && hasBtn(atkHtml, 'btn-amphib-landing'), `enemy=${enemyBase.id}`);
    check('UI戦術補給: 友好港近傍では泊地補給・揚陸が出て上陸は出ない',
      hasBtn(supHtml, 'btn-port-resupply') && hasBtn(supHtml, 'btn-unload-cargo') && !hasBtn(supHtml, 'btn-amphib-landing'));

    // ソロモン3点（2026-12-28実プレイ指摘）: 直接上陸不可のヘンダーソンにも
    // 艦砲射撃ボタンが出る／ムンダ監視哨は滑走路・航空施設なしと判定される／
    // 偵察記録が左パネルに出る（timeBaseHour既定で鮮度判定が成立する）
    const henderson = bs.bases.find((b) => b.id === 'guadalcanal');
    atk.lat = henderson.lat + 0.1; atk.lon = henderson.lon;
    const hendersonHtml = selectTac('fleet', atk.id);
    const munda = bs.bases.find((b) => b.id === 'new_georgia');
    munda.knownBy = { ...(munda.knownBy || {}), JP: true };
    const stratTurnSmoke = globalThis.SolomonConstants.strategicTurnFromHourBase(bs.timeBaseHour, null);
    api.recordBaseIntelSnapshot(munda, 'JP', { turn: bs.currentTurn, intelTurn: stratTurnSmoke, eraYear: 1942, detailLevel: 2, spotterName: '偵察機' });
    const mundaHtml = selectTac('base', munda.id);
    check('UIソロモン3点: ヘンダーソン艦砲射撃ボタン・ムンダ航空施設なし・偵察が左パネルに出る',
      hasBtn(hendersonHtml, 'btn-bombard-base')
      && bs.timeBaseHour > 0 && stratTurnSmoke === 1
      && munda.intel.JP.estAirbaseLv === 0
      && munda.intel.JP.runwayStatus === '滑走路・航空施設なし'
      && mundaHtml.includes('航空施設: なしと推定')
      && mundaHtml.includes('滑走路・航空施設なしと推定'),
      `timeBase=${bs.timeBaseHour} estAir=${munda.intel.JP.estAirbaseLv} rw=${munda.intel.JP.runwayStatus}`);
    const emerg = { ...munda, id: 'emerg_smoke', airType: 'emergency', airbaseLv: 2, maxAirType: 'emergency', maxAirbaseLv: 2, airUnits: {}, intel: {} };
    api.recordBaseIntelSnapshot(emerg, 'JP', { turn: 1, intelTurn: 1, eraYear: 1942, detailLevel: 2, spotterName: '偵察機' });
    const emergEst = api.estimateBaseForObserver(emerg, 'JP', 1);
    const oldShort = api.importBattleState(JSON.stringify({ ...api.exportBattleState(bs), timeBaseHour: null,
      bases: bs.bases.map((b) => b.id === 'new_georgia'
        ? { ...b, intel: { JP: { ...b.intel.JP, lastTurn: 30, estAirTurn: 30 } } } : b) }));
    const encState = api.createBattleState({ scenarioId: 'encounter_zone_x', encounter: { id: 'e1' }, eraYear: 1942, playerSide: 'JP', currentTurn: 1, bases: api.bases });
    check('UIソロモン3点同種: 不時着場も航空脅威なし・旧セーブ鮮度修復・遭遇戦は基準なし維持',
      emerg.intel.JP.estAirbaseLv === 0 && emerg.intel.JP.estAirCount === 0
      && emerg.intel.JP.runwayStatus === '不時着場程度' && emergEst.airbaseLv === 0 && emergEst.airCount === 0
      && oldShort.timeBaseHour === 72
      && oldShort.bases.find((b) => b.id === 'new_georgia').intel.JP.lastTurn === 1
      && encState.timeBaseHour === null,
      `emerg=${emerg.intel.JP.estAirbaseLv}/${emerg.intel.JP.estAirCount} old=${oldShort.timeBaseHour}`);


    // ソロモン再点検回帰（2026-12-28）: 初期配備（伊33・P-400・無線封止・
    // 第六戦隊が陸上ポリゴン上でない）・二重離脱防止・分離復活防止
    {
      const bs0 = newBattle();
      const i33 = bs0.fleets.find((f) => f.id === 'jp_sub_i33');
      const div6 = bs0.fleets.find((f) => f.id === 'jp_cruiser_div6');
      const guad = bs0.bases.find((b) => b.id === 'guadalcanal');
      check('再点検初期配備: 伊33置換・P-400は5機・全艦隊無線封止・第六戦隊は海上',
        !bs0.fleets.some((f) => f.id === 'jp_sub_i25') && Boolean(i33)
        && Math.abs(i33.lat + 9.35) < 0.01 && Math.abs(i33.lon - 163.58) < 0.01
        && !(i33.ships || []).some((sh) => sh.airUnits && Object.keys(sh.airUnits).length)
        && guad.airUnits.p400 === 5
        && bs0.fleets.every((f) => f.radioSilence === true)
        && !globalThis.SolomonMap.isPointOnLand(div6.lat, div6.lon, bs0.bases),
        `i33=${i33?.lat},${i33?.lon} p400=${guad.airUnits.p400} div6=${div6.lat},${div6.lon}`);
      const wzFleet = bs0.fleets.find((f) => f.owner === 'JP' && f.type !== 'SS');
      wzFleet.lat = -3.0; wzFleet.lon = 154.5;
      const zone = api.findWithdrawalZoneForFleet(wzFleet, bs0.withdrawalZones)?.zone;
      const w1 = api.withdrawFleetFromTheater(wzFleet, bs0, zone, '手動離脱');
      const w2 = api.withdrawFleetFromTheater(wzFleet, bs0, zone, '手動離脱');
      const splitAfter = globalThis.SolomonShips.splitFleet(wzFleet, [0], bs0);
      check('再点検離脱: 二重離脱は拒否され離脱済み艦隊は分離で復活しない',
        w1.ok && !w2.ok && bs0.withdrawnFleets.filter((f) => f.id === wzFleet.id).length === 1
        && !splitAfter.ok,
        `w2=${w2.reason} split=${splitAfter.reason}`);
      // 第六戦隊AI: 日本を敵AIとして回すと進路が付く（陸上初期位置の解消）
      const bsAi = api.createBattleState({ eraYear: 1942, eraMonth: 8, playerSide: 'US', currentTurn: 1, bases: api.bases });
      globalThis.SolomonTacticalAI.runEnemyAI(bsAi, 'US', []);
      const div6Ai = bsAi.fleets.find((f) => f.id === 'jp_cruiser_div6');
      check('再点検AI: 第六戦隊に陸地接触しない進路が付く',
        div6Ai.waypoints.length > 0
        && !globalThis.SolomonMap.checkRouteLandCollision([[div6Ai.lat, div6Ai.lon], ...div6Ai.waypoints], bsAi.bases).hasCollision,
        `wp=${JSON.stringify(div6Ai.waypoints)}`);
      // エスピリトゥサントラベル: 既定表示800x360・scale0.6で描画される
      const drawn = [];
      const ctxStub = new Proxy({}, { get: (t, k) => {
        if (k === 'measureText') return (txt) => ({ width: String(txt).length * 10.5 });
        if (k === 'fillText') return (txt, x, y) => drawn.push([String(txt), x, y]);
        if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: () => {} });
        if (k === 'canvas') return { width: 800, height: 360 };
        return typeof k === 'string' ? () => {} : undefined;
      }, set: () => true });
      const mapApi = globalThis.SolomonMap;
      const savedView = { ...mapApi.getView() };
      mapApi.setView(0.6, 0, 0, 800, 360);
      realTacDraw(ctxStub, 800, 360, { bases: bs0.bases, fleets: bs0.fleets, airFlights: [], combatMarkers: [], withdrawalZones: bs0.withdrawalZones, selectedType: 'none', selectedId: null, phase: 'day', playerSide: 'JP', currentTurn: 1, timeBaseHour: bs0.timeBaseHour });
      mapApi.setView(savedView.scale, savedView.offsetX, savedView.offsetY, 800, 360);
      check('再点検表示: エスピリトゥサントの拠点ラベルが画面端でも描画される',
        drawn.some(([t]) => t === 'エスピリトゥサント'),
        `drawn=${drawn.filter(([t]) => t.includes('エスピリ')).length}`);
    }

    // 再点検UI: タサファロンガ（港Lv0・canLand）へ重油のみでも揚陸でき、
    // 泊地補給は出ない。無線表示は状態＋次操作。
    bs = newBattle();
    const tassa = bs.bases.find((b) => b.id === 'tassafaronga');
    const supFleet = bs.fleets.filter((f) => f.owner === 'JP' && f.type !== 'SS')[1];
    supFleet.lat = tassa.lat + 0.05; supFleet.lon = tassa.lon + 0.05;
    supFleet.cargoLoad = { heavyOil: 50 }; supFleet.troopLoad = []; supFleet.radioSilence = true;
    await bootTactical(bs);
    const tassaHtml = selectTac('fleet', supFleet.id);
    check('再点検揚陸: タサファロンガへ重油のみ積載でも揚陸ボタンが出て泊地補給は出ない',
      hasBtn(tassaHtml, 'btn-unload-cargo') && !hasBtn(tassaHtml, 'btn-port-resupply')
      && tassaHtml.includes('無線封止中（緊急発進のみ可）／解除する'),
      tassaHtml.slice(0, 240));
    if ($('btn-unload-cargo')) $('btn-unload-cargo').click();
    check('再点検揚陸: 揚陸実行後は積載が消えボタンも消える',
      !hasBtn(tacDetail(), 'btn-unload-cargo'));

    // 再点検UI: 選択切替で索敵パネルが陳腐化しない／常設命令は現在兵装
    // （爆装）で設定され、無線封止中は警告が出る
    bs = newBattle();
    const cvs = bs.fleets.filter((f) => f.owner === 'JP' && f.type === 'CV');
    const cvA = cvs[0], cvB = cvs[1] || cvs[0];
    cvA.radioSilence = false; cvB.radioSilence = false;
    cvB.ordnanceState = { mode: 'bomb', rearmTurnsLeft: 0, capRatio: 0.5 };
    await bootTactical(bs);
    selectTac('fleet', cvA.id);
    document.querySelectorAll('[data-mode]').find((el) => el.dataset.mode === 'air_recon').click();
    const panelBefore = collect($('recon-config-box').innerHTML).includes('rc-exec-launch');
    const cvBHtml = selectTac('fleet', cvB.id);
    const panelAfter = collect($('recon-config-box').innerHTML);
    check('再点検選択切替: 艦隊を切り替えると旧艦隊の索敵パネルが残らない',
      panelBefore && !panelAfter.includes('rc-exec-launch')
      && cvBHtml.includes('無線封止解除中／封止する'),
      `before=${panelBefore} after=${panelAfter.slice(0, 80)}`);
    document.querySelectorAll('[data-so-mission]').find((el) => el.dataset.soMission === 'fleetStrike')?.click();
    document.querySelectorAll('[data-so-set]')[0]?.click();
    check('再点検常設命令: 爆装中の艦隊は爆装待機で設定される（常時雷装でない）',
      tacDetail().includes('爆装待機') && !tacDetail().includes('雷装待機'),
      tacDetail().slice(0, 240));
    bs = newBattle();
    const silentCv = bs.fleets.find((f) => f.owner === 'JP' && f.type === 'CV');
    silentCv.radioSilence = true;
    await bootTactical(bs);
    const silentHtml = selectTac('fleet', silentCv.id);
    check('再点検常設命令: 無線封止中の警告に防空緊急発進の例外が出る',
      silentHtml.includes('無線封止中') && silentHtml.includes('防空戦闘の緊急発進だけは封止中でも行います'));

    // 再点検UI: 帰投指令中は分離・艦砲・上陸・補給・揚陸・索敵/攻撃・
    // 常設命令が無効化され理由が出る／実施済みターンも無効化
    bs = newBattle();
    const tulagiB = bs.bases.find((b) => b.id === 'tulagi');
    const retFleet = bs.fleets.find((f) => f.owner === 'JP' && f.type === 'CV');
    retFleet.lat = tulagiB.lat + 0.05; retFleet.lon = tulagiB.lon + 0.05;
    retFleet.troopLoad = troops(); retFleet.cargoLoad = { fuel: 50 };
    retFleet.withdrawDest = 'トラック泊地'; retFleet.radioSilence = false;
    const doneFleet = bs.fleets.filter((f) => f.owner === 'JP' && f.id !== retFleet.id && f.type !== 'SS')[0];
    const ownPort = bs.bases.find((b) => b.owner === 'JP' && (b.portLv || 0) >= 1);
    doneFleet.lat = ownPort.lat + 0.05; doneFleet.lon = ownPort.lon + 0.05;
    doneFleet.cargoLoad = { fuel: 50 }; doneFleet.troopLoad = [];
    doneFleet.portOpDoneTurn = bs.currentTurn;
    await bootTactical(bs);
    const retHtml = selectTac('fleet', retFleet.id);
    check('再点検帰投中: 操作ボタンが無効化され理由が表示される',
      retHtml.includes('帰投指令中')
      && retHtml.includes('id="btn-split-fleet" disabled')
      && /id="btn-bombard-base"[^>]* disabled/.test(retHtml)
      && /id="btn-amphib-landing"[^>]* disabled/.test(retHtml)
      && retHtml.includes('id="unit-recon-btn" disabled')
      && retHtml.includes('id="unit-strike-btn" disabled')
      && /data-so-set="1" disabled/.test(retHtml),
      retHtml.slice(0, 300));
    const doneHtml = selectTac('fleet', doneFleet.id);
    check('再点検実施済み: 同一ターン実施済みは揚陸・補給が無効化され理由が出る',
      doneHtml.includes('今ターンは実施済み')
      && /id="btn-unload-cargo"[^>]* disabled/.test(doneHtml)
      && /id="btn-port-resupply"[^>]* disabled/.test(doneHtml),
      doneHtml.slice(0, 300));

    // 再点検UI: 橋頭堡は自軍の非初期駐屯部隊がある場合だけ補給揚陸可
    for (const [initialGarrison, expectBtn] of [[true, false], [false, true]]) {
      bs = newBattle();
      const tul = bs.bases.find((b) => b.id === 'tulagi');
      tul.groundUnits = [{ id: 'bh1', name: '橋頭堡部隊', owner: 'JP', category: 'infantry', manpower: 1000, orgPct: 100, marching: false, initialGarrison }];
      const bhFleet = bs.fleets.filter((f) => f.owner === 'JP' && f.type !== 'SS')[0];
      bhFleet.lat = tul.lat + 0.05; bhFleet.lon = tul.lon + 0.05;
      bhFleet.cargoLoad = { avgas: 50 }; bhFleet.troopLoad = [];
      await bootTactical(bs);
      const bhHtml = selectTac('fleet', bhFleet.id);
      check(`再点検橋頭堡: 初期駐屯=${initialGarrison}では橋頭堡補給揚陸ボタン${expectBtn ? 'が出る' : 'は出ない'}`,
        hasBtn(bhHtml, 'btn-amphib-landing') === expectBtn, bhHtml.slice(0, 200));
    }

    // 再点検UI: 戦域離脱後は詳細が消え、旧ボタンが残らない
    bs = newBattle();
    const exitFleet = bs.fleets.filter((f) => f.owner === 'JP' && f.type !== 'SS')[0];
    exitFleet.lat = -3.0; exitFleet.lon = 154.5;
    await bootTactical(bs);
    const exitHtml = selectTac('fleet', exitFleet.id);
    if ($('btn-manual-withdraw')) $('btn-manual-withdraw').click();
    check('再点検離脱UI: 離脱後は詳細名・旧ボタンが消える',
      hasBtn(exitHtml, 'btn-manual-withdraw')
      && $('detail-name').textContent === '戦域離脱'
      && !hasBtn(tacDetail(), 'btn-manual-withdraw')
      && !hasBtn(tacDetail(), 'btn-split-fleet'),
      `name=${$('detail-name').textContent}`);

    // 敵拠点選択 → 自軍操作ボタンなし・モード無効。未探知敵艦隊選択 → 旧詳細が残らない
    const enemyHtml = selectTac('base', enemyBase.id);
    check('UI戦術: 敵拠点には自軍操作ボタンが出ずモードも無効',
      !hasBtn(enemyHtml, 'btn-amphib-landing') && !enemyHtml.includes('data-land-march=')
      && $('btn-mode-waypoint').disabled && $('btn-mode-strike').disabled);
    const enemyFleet = bs.fleets.find((f) => f.owner !== 'JP');
    if (enemyFleet) {
      const staleHtml = selectTac('fleet', enemyFleet.id);
      check('UI戦術: 未探知敵艦隊を選んでも前の詳細・ボタンが残らない',
        !hasBtn(staleHtml, 'btn-split-fleet') && !hasBtn(staleHtml, 'btn-amphib-landing'));
    }
    // 自軍拠点選択
    const baseHtml = selectTac('base', ownBase.id);
    check('UI戦術拠点: 自軍拠点詳細が描画される', baseHtml.includes(ownBase.short) || baseHtml.length > 100);

    // 同盟艦隊は概況のみ（艦名チップ・燃料・艦詳細を出さない）。敵艦は開けない。自軍艦はダメコンあり。
    bs = newBattle();
    const ownFleet = bs.fleets.find((f) => f.owner === 'JP' && (f.ships || []).length);
    const allyFleet = JSON.parse(JSON.stringify(ownFleet));
    allyFleet.id = 'ui_ally_fleet'; allyFleet.owner = 'MAN';
    allyFleet.name = '満州国艦隊'; allyFleet.short = '満州艦隊';
    bs.fleets.push(allyFleet);
    await bootTactical(bs);
    const allyDetailHtml = selectTac('fleet', allyFleet.id);
    const allyChip = $('fleet-ship-chips')?.querySelectorAll('.ship-chip')[0];
    globalThis.SolomonTacticalUI.openShipDetailModal(allyFleet, allyFleet.ships[0], bs);
    check('UI戦術同盟艦: 艦隊詳細は概況のみで艦チップ・艦詳細・燃料を出さない',
      allyDetailHtml.includes('同盟艦隊（概況）')
      && !allyChip && !$('ship-modal').classList.contains('open')
      && !allyDetailHtml.includes('燃料:'),
      `chip=${allyChip?.tagName} detail=${allyDetailHtml.slice(0, 160)}`);
    $('ship-modal').classList.remove('open');
    const enemyFleet2 = bs.fleets.find((f) => f.owner !== 'JP' && f.owner !== 'MAN' && (f.ships || []).length);
    globalThis.SolomonTacticalUI.openShipDetailModal(enemyFleet2, enemyFleet2.ships[0], bs);
    check('UI戦術敵艦: 艦詳細モーダルは開けない', !$('ship-modal').classList.contains('open'));
    selectTac('fleet', ownFleet.id);
    const ownChip = $('fleet-ship-chips')?.querySelectorAll('.ship-chip')[0];
    if (ownChip) ownChip.click();
    check('UI戦術自軍艦: チップ押下で詳細が開きダメコン操作部が出る',
      Boolean(ownChip) && $('ship-modal').classList.contains('open')
      && $('modal-ship-body').innerHTML.includes('data-dc='));
    $('ship-modal').classList.remove('open');

    // 自軍潜水艦チップ: 潜航中（港外）は艦艇詳細に潜行絵が出る実経路
    const subFleet = JSON.parse(JSON.stringify(ownFleet));
    subFleet.id = 'ui_sub_fleet'; subFleet.type = 'SS';
    subFleet.name = '第1潜水隊'; subFleet.short = '第1潜水隊';
    subFleet.subDepth = 'periscope'; subFleet.dockedBaseId = null;
    subFleet.ships = [JSON.parse(JSON.stringify(ownFleet.ships[0]))];
    subFleet.ships[0].name = '呂号1'; subFleet.ships[0].classKey = 'l_type_ss';
    bs.fleets.push(subFleet);
    await bootTactical(bs);
    selectTac('fleet', subFleet.id);
    const subChip = $('fleet-ship-chips')?.querySelectorAll('.ship-chip')[0];
    if (subChip) subChip.click();
    const subModalBody = collect($('modal-ship-body').innerHTML);
    check('UI戦術自軍潜水艦: チップ押下で潜行絵の艦艇詳細が開く',
      Boolean(subChip) && subChip.tagName === 'BUTTON'
      && $('ship-modal').classList.contains('open')
      && subModalBody.includes('l_type_ss_submerged.svg')
      && subModalBody.includes('潜航中'),
      `chip=${subChip?.tagName} body=${subModalBody.slice(0, 200)}`);
    $('ship-modal').classList.remove('open');
    // 港内停泊中は深度が潜望鏡深度のままでも通常絵（入港で深度は戻らない仕様の吸収）
    subFleet.dockedBaseId = 'yokosuka';
    await bootTactical(bs);
    selectTac('fleet', subFleet.id);
    const dockedChip = $('fleet-ship-chips')?.querySelectorAll('.ship-chip')[0];
    if (dockedChip) dockedChip.click();
    const dockedModalBody = collect($('modal-ship-body').innerHTML);
    check('UI戦術自軍潜水艦: 港内停泊中はチップ押下で通常絵の艦艇詳細が開く',
      Boolean(dockedChip) && $('ship-modal').classList.contains('open')
      && dockedModalBody.includes('l_type_ss.svg')
      && !dockedModalBody.includes('l_type_ss_submerged.svg'),
      `chip=${dockedChip?.tagName} body=${dockedModalBody.slice(0, 200)}`);
    $('ship-modal').classList.remove('open');

    // ターン進行ボタン（実経路）
    const before = $('turn-badge').textContent;
    $('next-turn-btn').click();
    await tick();
    check('UI戦術: 1時間進めるボタンでターンが進む', $('turn-badge').textContent !== before,
      `${before} -> ${$('turn-badge').textContent}`);
    // 戦術途中保存: ターン進行後にハンドオフへ途中状態が書かれ、
    // そのまま再起動（再読み込み相当）すると続きから再開する（2026-12-20）
    {
      const cui = globalThis.SolomonCommonUI;
      let savedMid = null;
      for (let i = 0; i < 200 && !savedMid; i++) {
        const raw = cui.storageGet('pacificwar_tactical_handoff');
        if (raw) {
          const dec = await cui.decodeStoredPayload(raw, ['tactical-handoff']);
          if (dec.ok) { const p = JSON.parse(dec.text); if (p.currentTurn >= 2) savedMid = p; }
        }
        if (!savedMid) await new Promise((r) => setTimeout(r, 5));
      }
      check('UI戦術途中保存: ターン進行後の途中状態（乱数内部状態・ログ込み）が保存される',
        Boolean(savedMid) && Number.isFinite(savedMid.rngState)
        && Array.isArray(savedMid.battleLog) && savedMid.battleLog.length > 0,
        savedMid ? `turn=${savedMid.currentTurn} rngState=${savedMid.rngState} log=${savedMid.battleLog?.length}` : '保存なし');
      // 保存済みハンドオフのまま再起動 → 続きから再開
      domStub.resetDom('index.html');
      sessionStorage.clear();
      runApp('ui/tactical-app.js');
      for (let i = 0; i < 200 && !$('log-box').innerHTML.includes('続きから再開'); i++) await new Promise((r) => setTimeout(r, 5));
      check('UI戦術途中保存: 再読み込みで続きから再開しログが戻る',
        $('log-box').innerHTML.includes('戦闘の続きから再開しました'),
        $('log-box').innerHTML.slice(0, 200));
      // 再開のたびに索敵再実行で乱数列・ログが進まない（2026-12-20監査）
      const readHandoff = async () => {
        for (let i = 0; i < 200; i++) {
          const raw = cui.storageGet('pacificwar_tactical_handoff');
          if (raw) {
            const dec = await cui.decodeStoredPayload(raw, ['tactical-handoff']);
            if (dec.ok) { const p = JSON.parse(dec.text); if (p.currentTurn >= 2) return p; }
          }
          await new Promise((r) => setTimeout(r, 5));
        }
        return null;
      };
      const beforeSecond = await readHandoff();
      domStub.resetDom('index.html');
      sessionStorage.clear();
      runApp('ui/tactical-app.js');
      for (let i = 0; i < 200 && !$('log-box').innerHTML.includes('続きから再開'); i++) await new Promise((r) => setTimeout(r, 5));
      await new Promise((r) => setTimeout(r, 50));
      const afterSecond = await readHandoff();
      check('UI戦術途中保存: 再開を繰り返しても乱数列とログが進まない',
        Boolean(beforeSecond && afterSecond)
        && afterSecond.rngState === beforeSecond.rngState
        && afterSecond.battleLog.length === beforeSecond.battleLog.length,
        beforeSecond && afterSecond
          ? `rng ${beforeSecond.rngState}->${afterSecond.rngState} log ${beforeSecond.battleLog.length}->${afterSecond.battleLog.length}`
          : '保存なし');
    }

    // ソロモンショート監査（2026-12-23）: 実開始経路・日付・終了ロック・情報公開
    {
      const cui = globalThis.SolomonCommonUI;
      // ショート実開始（sessionStorageフラグのみ、ハンドオフなし）
      domStub.resetDom('index.html');
      localStorage.clear(); sessionStorage.clear();
      sessionStorage.setItem('pacificwar_short_scenario_start', '1');
      runApp('ui/tactical-app.js');
      for (let i = 0; i < 200 && $('detail-meta').innerHTML.length <= 100; i++) await new Promise((r) => setTimeout(r, 5));
      let shortSaved = null;
      for (let i = 0; i < 200 && !shortSaved; i++) {
        const raw = cui.storageGet('pacificwar_tactical_handoff');
        if (raw) {
          const dec = await cui.decodeStoredPayload(raw, ['tactical-handoff']);
          if (dec.ok) shortSaved = JSON.parse(dec.text);
        }
        if (!shortSaved) await new Promise((r) => setTimeout(r, 5));
      }
      check('UIショート開始: 8/24開始・シナリオID・天候seedが保存される',
        $('turn-badge').textContent.includes('T1/72') && $('turn-badge').textContent.includes('8/24 06:00')
        && shortSaved?.scenarioId === 'short_1942_08_24' && shortSaved?.eraDay === 24
        && shortSaved?.maxTurn === 72 && Number.isFinite(shortSaved?.weatherSeed)
        && shortSaved.weatherSeed !== 20261223,
        `badge=${$('turn-badge').textContent} saved=${JSON.stringify(shortSaved && { scenarioId: shortSaved.scenarioId, eraDay: shortSaved.eraDay, weatherSeed: shortSaved.weatherSeed })}`);
      sessionStorage.clear();

      // getTurnInfo: 開始日基準の暦日（他月の海戦でも8/24固定にならない）
      check('UI戦術日付: ターン情報が開始日から暦日を作る',
        api.getTurnInfo(1, 72, { eraYear: 1942, eraMonth: 8, eraDay: 24 }).dateText === '8/24 06:00'
        && api.getTurnInfo(19, 72, { eraYear: 1942, eraMonth: 8, eraDay: 24 }).dateText === '8/25 00:00'
        && api.getTurnInfo(72, 72, { eraYear: 1942, eraMonth: 8, eraDay: 24 }).dateText === '8/27 05:00'
        && api.getTurnInfo(25, 72, { eraYear: 1935, eraMonth: 1, eraDay: 15 }).dateText === '1/16 06:00');

      // 旧ショートセーブ（eraDay=15）の移行と、初期艦載水偵の年代
      const bsOld = newBattle();
      const migrated = api.importBattleState(JSON.stringify({ ...api.exportBattleState(bsOld), eraDay: 15, scenarioId: 'solomon_1942_08' }));
      const histJpShips = bsOld.fleets.filter((f) => f.owner === 'JP').flatMap((f) => f.ships);
      const histUsShips = bsOld.fleets.filter((f) => f.owner === 'US').flatMap((f) => f.ships);
      check('UIショート初期配備: 旧セーブeraDay移行と1942年型艦載水偵',
        migrated.eraDay === 24
        && histJpShips.every((sh) => !sh.airUnits?.alf_94 && !sh.airUnits?.e7k_95)
        && histJpShips.some((sh) => sh.airUnits?.jake_0 > 0)
        && histUsShips.filter((sh) => ['neworleans_ca', 'portland_ca', 'pensacola_ca'].includes(sh.classKey))
          .every((sh) => sh.airUnits?.os2u_3 > 0));

      // 作戦中モーダル: 真値の勝敗文言・戦果指数ptを漏らさない
      globalThis.SolomonTacticalUI.openOutcomeModal(bsOld, false, false, null);
      const midBody = collect($('outcome-modal-body').innerHTML);
      check('UI戦果モーダル: 作戦中は勝敗文言と戦果指数ptを出さない',
        midBody.includes('作戦中（最終判定は作戦期間終了後）')
        && !/戦果指数 -?\d+(\.\d+)?pt/.test(midBody) && !midBody.includes('戦術的敗北')
        && (midBody.match(/自軍内訳/g) || []).length === 1 && !/滑走路被害 -?\d+(\.\d+)?pt/.test(midBody),
        midBody.slice(0, 200));
      globalThis.SolomonTacticalUI.openOutcomeModal(bsOld, true, false, null);
      const finalBody = collect($('outcome-modal-body').innerHTML);
      check('UI戦果モーダル: 最終判定では勝敗文言と戦果指数ptを出す',
        /戦果指数 -?\d+(\.\d+)?pt/.test(finalBody) && finalBody.includes('最終総合評価')
        && (finalBody.match(/指数内訳/g) || []).length === 2);
      // 戦略帰還時の最終判定は敵側を推定化し、短編最終画面のみ正確表示
      globalThis.SolomonTacticalUI.openOutcomeModal(bsOld, true, true, null);
      const stratFinalBody = collect($('outcome-modal-body').innerHTML);
      check('UI戦果モーダル: 戦略帰還時は最終画面でも敵側が推定表示になる',
        stratFinalBody.includes('損耗内訳（推定）')
        && stratFinalBody.includes('戦略画面へ帰還するため')
        && (stratFinalBody.match(/指数内訳/g) || []).length === 1,
        stratFinalBody.slice(0, 300));
      $('outcome-modal').classList.remove('open');

      // 終了状態（T72）で再開: 最終判定が自動で開き、操作ボタンが無効
      bs = newBattle();
      bs.currentTurn = 72;
      const endBase = bs.bases.find((b) => b.id === 'tulagi');
      const endFleet = bs.fleets.find((f) => f.owner === 'JP' && f.type !== 'SS');
      endFleet.lat = endBase.lat + 0.1; endFleet.lon = endBase.lon + 0.1;
      endFleet.troopLoad = troops(); endFleet.radioSilence = false;
      await bootTactical(bs);
      const autoOpened = $('outcome-modal').classList.contains('open');
      $('outcome-modal').classList.remove('open');
      selectTac('fleet', endFleet.id);
      const bombardBtn = $('btn-bombard-base');
      const runwayBefore = endBase.runwayDamage || 0;
      if (bombardBtn) bombardBtn.click();
      check('UI戦術終了: T72再開で最終判定が開き艦砲射撃等の操作が無効',
        autoOpened && $('next-turn-btn').disabled
        && Boolean(bombardBtn) && bombardBtn.disabled
        && (endBase.runwayDamage || 0) === runwayBefore,
        `auto=${autoOpened} bombardDisabled=${bombardBtn?.disabled}`);
      const endChip = $('fleet-ship-chips')?.querySelectorAll('.ship-chip')[0];
      if (endChip) endChip.click();
      check('再点検終了: T72では艦艇詳細のダメコンボタンも無効化される',
        Boolean(endChip) && $('modal-ship-body').innerHTML.includes('data-dc=')
        && /data-dc="[^"]+" disabled/.test($('modal-ship-body').innerHTML));
      $('ship-modal').classList.remove('open');

      // 天候第3段階・1時間刻み: 暴風域中心で損傷するが沈没せず、停泊中は無傷
      const wx = globalThis.SolomonWeather;
      let storm = null;
      for (let seed = 1; seed < 200 && !storm; seed++) {
        const big = wx.getStormsAt(1942, 9, 15, { seed }).find((x) => x.intensity >= 0.8);
        if (big) storm = { seed, ...big };
      }
      const bsWx = newBattle();
      const wxFleet = bsWx.fleets.find((f) => f.id === 'jp_3rd_vanguard');
      wxFleet.lat = storm.lat; wxFleet.lon = storm.lon; delete wxFleet.dockedBaseId;
      const dockFleet = bsWx.fleets.find((f) => f.id === 'jp_2nd_fleet');
      dockFleet.lat = storm.lat; dockFleet.lon = storm.lon; dockFleet.dockedBaseId = 'rabaul';
      const dockBefore = JSON.stringify(dockFleet.ships.map((sh) => sh.parts.map((pt) => pt.hp)));
      wx.setDate(9, 15, 1942, storm.seed);
      let hazardLogs = [];
      for (let t = 1; t <= 72; t++) { bsWx.currentTurn = t; hazardLogs.push(...api.processHourlyWeatherHazard(bsWx, 'JP')); }
      check('UI荒天損傷: 1時間刻みで暴風域中心の艦隊が損傷し沈没せず停泊中は無傷',
        hazardLogs.length > 0
        && wxFleet.ships.every((sh) => !sh.sunk && sh.parts.every((pt) => (pt.hp ?? 100) >= 45))
        && wxFleet.ships.some((sh) => sh.parts.some((pt) => (pt.hp ?? 100) < 100))
        && dockBefore === JSON.stringify(dockFleet.ships.map((sh) => sh.parts.map((pt) => pt.hp))),
        `logs=${hazardLogs.length}`);

      // 判断待ち推し案（2026-12-23）: 初期判定・改装名・委任粒度・戦術UI
      // 勝敗判定見直し（2026-12-28）: 初期拠点点は両陣営135ptで差0。
      const savedBasesForOutcome = JSON.parse(JSON.stringify(api.bases));
      const freshBattle = () => api.createBattleState({ scenarioId: 'short_1942_08_24', eraYear: 1942, eraMonth: 8, eraDay: 24, playerSide: 'JP' });
      const initOutcome = api.evaluateScenarioOutcome(freshBattle());
      const bsHenderson = freshBattle();
      bsHenderson.bases.find((b) => b.id === 'guadalcanal').owner = 'JP';
      const hendersonOutcome = api.evaluateScenarioOutcome(bsHenderson);
      check('UIショート判定: 開始直後は差0でヘンダーソン奪回は決定的勝利',
        initOutcome.axisNet === 135 && initOutcome.alliesNet === 135
        && initOutcome.playerDiff === 0
        && initOutcome.stats.JP.airLossPts === 0 && initOutcome.stats.US.airLossPts === 0
        && initOutcome.stats.JP.groundLossPts === 0 && initOutcome.stats.US.groundLossPts === 0
        && initOutcome.verdict.includes('引き分け')
        && hendersonOutcome.verdict.includes('決定的勝利'),
        `init=${initOutcome.axisNet}/${initOutcome.alliesNet} ${initOutcome.verdict} henderson=${hendersonOutcome.verdict}`);
      // 1942年8月24日初期配置の同時是正（2027-01-01）: 時刻定義・
      // TF18補給分離・水上機配備時期・秋月電探・B-17・サラトガ稼働72機・
      // ヘンダーソン電探なし・TF11護衛艦を両側まとめて固定する。
      const bsInit = freshBattle();
      const baseAirSum = (id) => Object.values(bsInit.bases.find((b) => b.id === id)?.airUnits || {})
        .reduce((a, c) => a + c, 0);
      const tf11Init = bsInit.fleets.find((f) => f.id === 'us_tf11');
      const tf18Init = bsInit.fleets.find((f) => f.id === 'us_tf18');
      const saraInit = tf11Init.ships.find((sh) => sh.name === 'サラトガ');
      const akizukiInit = bsInit.fleets.flatMap((f) => f.ships).find((sh) => sh.name === '秋月');
      const shipApiInit = globalThis.SolomonShips;
      shipApiInit.setEraYear(1944);
      const akizukiRadar1944 = shipApiInit.getShipEffectiveStats(akizukiInit, null);
      shipApiInit.setEraYear(1942);
      const turn1Info = api.getTurnInfo(1, 72, bsInit);
      const turn72Info = api.getTurnInfo(72, 72, bsInit);
      check('初期配置同時是正: 8/24 06:00開始・8/27 06:00終了と両側の史実値が一致',
        turn1Info.dateText === '8/24 06:00' && turn72Info.dateText === '8/27 05:00'
        && Boolean(tf18Init.withdrawDest) && tf18Init.name.includes('海戦不参加')
        && baseAirSum('santa_isabel') === 0 && baseAirSum('buin_shortland') === 8
        && !(bsInit.bases.find((b) => b.id === 'buin_shortland').airUnits?.rufe_2 > 0)
        && akizukiRadar1944.airRadarNm === 0 && akizukiRadar1944.surfaceRadarNm === 0
        && bsInit.bases.find((b) => b.id === 'espiritu_santo').airUnits?.b17_e === 6
        && saraInit.airUnits.f4f_4 === 27 && saraInit.airUnits.sbd_3 === 32
        && saraInit.airUnits.tbf_1 === 13
        && (bsInit.bases.find((b) => b.id === 'guadalcanal').facilities?.radar?.lv || 0) === 0
        && tf11Init.ships.length === 12
        && ['オーストラリア', 'ホバート', 'デューイ', 'バグレイ', 'パターソン']
          .every((n) => tf11Init.ships.some((sh) => sh.name === n))
        && !tf11Init.ships.some((sh) => sh.name === 'デール'),
        `t1=${turn1Info.dateText} t72=${turn72Info.dateText} tf11=${tf11Init.ships.map((sh) => sh.name).join(',')}`);
      // ソロモンの残り（2027-01-01）: ラバウル／エスピリトゥサント同時是正、
      // 艦隊真水の日次消費、候補複数化、分離時の部隊明示移転。
      const rabaulAir = bsInit.bases.find((b) => b.id === 'rabaul').airUnits || {};
      const espirituAir = bsInit.bases.find((b) => b.id === 'espiritu_santo').airUnits || {};
      const bsWater = freshBattle();
      const waterFleet = bsWater.fleets.find((f) => f.id === 'jp_3rd_fleet');
      const dockedFleet = bsWater.fleets.find((f) => f.id === 'jp_2nd_fleet');
      dockedFleet.dockedBaseId = 'rabaul';
      const waterBefore = waterFleet.waterPct, dockedBefore = dockedFleet.waterPct;
      api.processDailyBaseLogistics(bsWater.bases, 'JP', bsWater.fleets);
      const candFleet = bsInit.fleets.find((f) => f.id === 'jp_reinforce');
      const guadal = bsInit.bases.find((b) => b.id === 'guadalcanal');
      candFleet.lat = guadal.lat; candFleet.lon = guadal.lon;
      const enemyCands = api.findNearbyEnemyBases(candFleet, 60, bsInit.bases, 'JP');
      const bsSplit = freshBattle();
      const splitSrc = bsSplit.fleets.find((f) => (f.troopLoad || []).length >= 1 && f.ships.filter((sh) => !sh.sunk).length >= 2);
      const splitTroopId = splitSrc.troopLoad[0].id;
      const splitRes = shipApiInit.splitFleet(splitSrc, [0], bsSplit, { troopIds: [splitTroopId] });
      check('ソロモンの残り: 両側配備・真水消費・候補複数・分離部隊移転',
        rabaulAir.zero_21 === 24 && rabaulAir.zero_32 === 10 && rabaulAir.val_11 === 4
        && rabaulAir.betty_11 === 32 && rabaulAir.emily_2 === 2 && rabaulAir.mavis_97 === 3
        && espirituAir.pby_5 === 10 && espirituAir.b17_e === 6 && espirituAir.f4f_3 === 12
        && waterFleet.waterPct === waterBefore - 8 && dockedFleet.waterPct === dockedBefore
        && enemyCands.length >= 2 && enemyCands[0].nm <= enemyCands[1].nm
        && splitRes.ok && splitRes.newFleet.troopLoad?.some((u) => u.id === splitTroopId)
        && !splitSrc.troopLoad.some((u) => u.id === splitTroopId),
        `rabaul=${JSON.stringify(rabaulAir)} water=${waterBefore}->${waterFleet.waterPct} cands=${enemyCands.length} split=${splitRes.ok}`);
      // 哨戒艇1隻沈没（12pt）は差-12で引き分け帯、タイボ無血占領は+10。
      const bsPb = freshBattle();
      const pbShip = bsPb.fleets.filter((f) => f.owner === 'JP')
        .flatMap((f) => f.ships)
        .find((sh) => globalThis.SolomonShips.SHIP_CLASSES[sh.classKey]?.role === 'PB');
      pbShip.sunk = true;
      const pbOutcome = api.evaluateScenarioOutcome(bsPb);
      const bsTaivu = freshBattle();
      bsTaivu.bases.find((b) => b.id === 'taivu_point').owner = 'JP';
      const taivuOutcome = api.evaluateScenarioOutcome(bsTaivu);
      check('UIショート判定: 哨戒艇沈没とタイボ無血占領では判定が動かない',
        pbOutcome.playerDiff === -12 && pbOutcome.verdict.includes('引き分け')
        && taivuOutcome.playerDiff === 10 && taivuOutcome.verdict.includes('引き分け'),
        `pb=${pbOutcome.playerDiff} taivu=${taivuOutcome.playerDiff}`);
      // 増援揚陸（最大30pt）＋ヘンダーソン滑走路被害90%（上限20pt×90%=18pt）＋タイボ10ptで戦術的勝利。
      const bsMission = freshBattle();
      const reinforceFleet = bsMission.fleets.find((f) => f.id === 'jp_reinforce');
      const taivuBase = bsMission.bases.find((b) => b.id === 'taivu_point');
      taivuBase.owner = 'JP';
      const landedTroops = reinforceFleet.troopLoad || [];
      landedTroops[0].id = `${landedTroops[0].id}_ech_30_1`; // 分波揚陸の新IDでも追えること
      taivuBase.groundUnits.push(...landedTroops);
      reinforceFleet.troopLoad = null;
      bsMission.bases.find((b) => b.id === 'guadalcanal').runwayDamage = 90;
      const missionOutcome = api.evaluateScenarioOutcome(bsMission);
      check('UIショート判定: 増援揚陸と滑走路被害が任務点になる',
        missionOutcome.stats.JP.reinforcementPts === 30
        && missionOutcome.stats.JP.runwayPts === 18
        && missionOutcome.playerDiff === 58
        && missionOutcome.verdict.includes('戦術的勝利'),
        `diff=${missionOutcome.playerDiff} ${JSON.stringify(missionOutcome.stats.JP)}`);
      // 揚陸失敗減点（2027-01-01）: 終了時にのみ、揚陸できなかった割合で
      // 最大10pt。途中は0、全量揚陸は終了時も0、半量は5pt。米側は揚陸
      // 任務を持たないため0。最終モーダル内訳に出て、作戦中は額を伏せる。
      const bsPenalty = freshBattle();
      const penaltyMid = api.evaluateScenarioOutcome(bsPenalty);
      bsPenalty.currentTurn = bsPenalty.maxTurn;
      const penaltyFinal = api.evaluateScenarioOutcome(bsPenalty);
      globalThis.SolomonTacticalUI.openOutcomeModal(bsPenalty, true, false, null);
      const penaltyFinalBody = collect($('outcome-modal-body').innerHTML);
      globalThis.SolomonTacticalUI.openOutcomeModal(bsPenalty, false, false, null);
      const penaltyMidBody = collect($('outcome-modal-body').innerHTML);
      $('outcome-modal').classList.remove('open');
      const bsHalf = freshBattle();
      const halfFleet = bsHalf.fleets.find((f) => f.id === 'jp_reinforce');
      const halfTroops = halfFleet.troopLoad || [];
      halfTroops[0].manpower = 415; // 415＋650＝1,065名（全2,130名の半量）
      bsHalf.bases.find((b) => b.id === 'tassafaronga').groundUnits.push(...halfTroops);
      halfFleet.troopLoad = null;
      bsHalf.currentTurn = bsHalf.maxTurn;
      const halfOutcome = api.evaluateScenarioOutcome(bsHalf);
      const bsFull = freshBattle();
      const fullFleet = bsFull.fleets.find((f) => f.id === 'jp_reinforce');
      bsFull.bases.find((b) => b.id === 'taivu_point').groundUnits.push(...(fullFleet.troopLoad || []));
      fullFleet.troopLoad = null;
      bsFull.currentTurn = bsFull.maxTurn;
      const missionFinalOutcome = api.evaluateScenarioOutcome(bsFull);
      check('UIショート判定: 揚陸失敗減点は終了時にのみ未揚陸割合で付く',
        penaltyMid.stats.JP.landingPenaltyPts === 0 && penaltyMid.playerDiff === 0
        && penaltyFinal.stats.JP.landingPenaltyPts === 10 && penaltyFinal.playerDiff === -10
        && penaltyFinal.stats.US.landingPenaltyPts === 0
        && penaltyFinal.stats.AXIS.landingPenaltyPts === 10
        && halfOutcome.stats.JP.reinforcementPts === 15
        && halfOutcome.stats.JP.landingPenaltyPts === 5
        && missionFinalOutcome.stats.JP.landingPenaltyPts === 0
        && missionFinalOutcome.playerDiff === 30
        && penaltyFinalBody.includes('揚陸失敗減点 10pt')
        && !/揚陸失敗減点 -?\d+(\.\d+)?pt/.test(penaltyMidBody),
        `mid=${penaltyMid.playerDiff} final=${penaltyFinal.playerDiff} half=${halfOutcome.stats.JP.landingPenaltyPts} missionFinal=${missionFinalOutcome.playerDiff}`);
      // 揚陸失敗減点監査（2027-01-01）: 改竄ターン・拠点/部隊重複・兵員数
      // 巨大化・所有者不一致で減点を回避できず、型異常でも判定が落ちない。
      // 荒天分割乗船の _wxpart_ 先遣波も揚陸生存に数え、境界（1割/9割）も固定。
      const landPenaltyTroops = (bs, mutate) => {
        const fleet = bs.fleets.find((f) => f.id === 'jp_reinforce');
        const troops = fleet.troopLoad || [];
        if (mutate) mutate(troops, bs);
        bs.bases.find((b) => b.id === 'tassafaronga').groundUnits.push(...troops);
        fleet.troopLoad = null;
        bs.currentTurn = bs.maxTurn;
        return api.evaluateScenarioOutcome(bs);
      };
      const bsTurnTamper = freshBattle();
      bsTurnTamper.currentTurn = 72; bsTurnTamper.maxTurn = 9999;
      const turnTamperOutcome = api.evaluateScenarioOutcome(bsTurnTamper);
      const bsTurnType = freshBattle();
      bsTurnType.currentTurn = '72';
      const turnTypeOutcome = api.evaluateScenarioOutcome(bsTurnType);
      const dupBaseOutcome = landPenaltyTroops(freshBattle(), (troops, bs) => {
        troops[0].manpower = 415; // 半量1,065名
        const tassa = bs.bases.find((b) => b.id === 'tassafaronga');
        bs.bases.push(JSON.parse(JSON.stringify({ ...tassa, groundUnits: troops })));
      });
      const hugeMenOutcome = landPenaltyTroops(freshBattle(), (troops) => {
        troops[0].manpower = 30000; troops[1].manpower = 0;
      });
      const wrongOwnerOutcome = landPenaltyTroops(freshBattle(), (troops) => {
        troops.forEach((u) => { u.owner = 'US'; });
      });
      const wxPartOutcome = landPenaltyTroops(freshBattle(), (troops) => {
        troops[0].id = 'jp_ichiki_2nd_wxpart_2027-01-01|tassafaronga';
      });
      const tenthOutcome = landPenaltyTroops(freshBattle(), (troops) => {
        troops[0].manpower = 213; troops[1].manpower = 0; // 全量の1割
      });
      const nineTenthOutcome = landPenaltyTroops(freshBattle(), (troops) => {
        troops[0].manpower = 1267; // 1,267＋650＝1,917名（全量の9割）
      });
      const bsBroken = freshBattle();
      bsBroken.currentTurn = bsBroken.maxTurn;
      bsBroken.bases.push(null);
      bsBroken.bases.find((b) => b.id === 'tassafaronga').groundUnits.push(null);
      bsBroken.bases.find((b) => b.id === 'taivu_point').groundUnits = 'broken';
      const brokenOutcome = api.evaluateScenarioOutcome(bsBroken);
      const bsEncLeak = freshBattle();
      bsEncLeak.currentTurn = bsEncLeak.maxTurn;
      bsEncLeak.scenarioId = 'encounter_zone_x'; bsEncLeak.encounter = null;
      const encLeakOutcome = api.evaluateScenarioOutcome(bsEncLeak, { isFinal: true });
      check('UIショート判定監査: 揚陸失敗減点は改竄・型異常・戦略海戦漏れに耐える',
        turnTamperOutcome.stats.JP.landingPenaltyPts === 10
        && turnTypeOutcome.stats.JP.landingPenaltyPts === 0
        && dupBaseOutcome.stats.JP.landingPenaltyPts === 5
        && hugeMenOutcome.stats.JP.landingPenaltyPts === 3.1
        && hugeMenOutcome.stats.JP.reinforcementPts === 20.8
        && wrongOwnerOutcome.stats.JP.landingPenaltyPts === 10
        && wrongOwnerOutcome.stats.JP.reinforcementPts === 0
        && wxPartOutcome.stats.JP.landingPenaltyPts === 0
        && wxPartOutcome.stats.JP.reinforcementPts === 30
        && tenthOutcome.stats.JP.landingPenaltyPts === 9
        && nineTenthOutcome.stats.JP.landingPenaltyPts === 1
        && brokenOutcome.stats.JP.landingPenaltyPts === 10
        && encLeakOutcome.hasTheaterBases === false
        && encLeakOutcome.stats.JP.landingPenaltyPts === 0,
        `turnTamper=${turnTamperOutcome.stats.JP.landingPenaltyPts} dup=${dupBaseOutcome.stats.JP.landingPenaltyPts} huge=${hugeMenOutcome.stats.JP.landingPenaltyPts} wx=${wxPartOutcome.stats.JP.landingPenaltyPts} broken=${brokenOutcome.stats.JP.landingPenaltyPts} enc=${encLeakOutcome.stats.JP.landingPenaltyPts}`);
      // 揚陸失敗減点UI監査（2027-01-01）: 米側・同盟のみ・中立・未知の
      // 視点、戦略帰還、参加陣営の重複/集計キー混入、改竄艦名・異常値で
      // 減点額や正確な内訳が漏れず、表示も壊れないこと。
      const outcomeBodyOf = (bs, isFinal, strat) => {
        globalThis.SolomonTacticalUI.openOutcomeModal(bs, isFinal, strat, null);
        const body = collect($('outcome-modal-body').innerHTML);
        $('outcome-modal').classList.remove('open');
        return body;
      };
      const bsUsView = freshBattle(); bsUsView.playerSide = 'US';
      const usMidBody = outcomeBodyOf(bsUsView, false, false);
      bsUsView.currentTurn = bsUsView.maxTurn;
      const usFinalBody = outcomeBodyOf(bsUsView, true, false);
      const usStratBody = outcomeBodyOf(bsUsView, true, true);
      const allyViewBodies = ['UK', 'MAN', 'SU', 'XX'].map((ps) => {
        const bs = freshBattle(); bs.playerSide = ps;
        const mid = outcomeBodyOf(bs, false, false);
        bs.currentTurn = bs.maxTurn;
        return { ps, mid, strat: outcomeBodyOf(bs, true, true) };
      });
      const bsNeither = freshBattle();
      bsNeither.playerSide = 'DE'; bsNeither.currentTurn = bsNeither.maxTurn;
      bsNeither.encounter = { sideAOwners: ['JP', 'IT'], sideBOwners: ['US', 'UK'] };
      const neitherBody = outcomeBodyOf(bsNeither, true, true);
      const bsDupOwners = freshBattle();
      bsDupOwners.currentTurn = bsDupOwners.maxTurn;
      bsDupOwners.encounter = { sideAOwners: ['JP', 'JP', 'AXIS', 'XX'], sideBOwners: ['US', 'US'] };
      const dupShip = bsDupOwners.fleets.find((f) => f.owner === 'JP').ships[0];
      dupShip.sunk = true; dupShip.name = '<img src=x onerror=alert(1)>';
      const dupOwnersBody = outcomeBodyOf(bsDupOwners, true, true);
      const bsBadValues = freshBattle();
      bsBadValues.bases.find((b) => b.id === 'tassafaronga').groundUnits.push(
        { id: 'jp_ichiki_2nd', owner: 'JP', manpower: NaN },
        { id: 'jp_yokosuka_5th', owner: 'JP', manpower: Infinity });
      bsBadValues.currentTurn = NaN; bsBadValues.maxTurn = NaN;
      const badMidBody = outcomeBodyOf(bsBadValues, false, false);
      const badMidTitle = $('outcome-modal-title').textContent;
      const badFinalBody = outcomeBodyOf(bsBadValues, true, false);
      const bsHalfView = freshBattle();
      const halfViewFleet = bsHalfView.fleets.find((f) => f.id === 'jp_reinforce');
      const halfViewTroops = halfViewFleet.troopLoad || [];
      halfViewTroops[0].manpower = 415; // 415＋650＝1,065名（全2,130名の半量）
      bsHalfView.bases.find((b) => b.id === 'tassafaronga').groundUnits.push(...halfViewTroops);
      halfViewFleet.troopLoad = null;
      bsHalfView.currentTurn = bsHalfView.maxTurn;
      const halfFinalBody = outcomeBodyOf(bsHalfView, true, false);
      $('outcome-modal').classList.remove('open');
      // 核心操作の実経路: ヘッダー「戦果」ボタンで開き、閉じるボタンで閉じる
      $('outcome-btn').click();
      const outcomeBtnOpened = $('outcome-modal').classList.contains('open');
      const outcomeBtnBody = collect($('outcome-modal-body').innerHTML);
      $('close-outcome-modal').click();
      const outcomeBtnClosed = !$('outcome-modal').classList.contains('open');
      const solomonWiki = (globalThis.SolomonWiki?.ENTRIES || [])
        .find((e) => e.id === 'solomonVictory')?.body.join('') || '';
      check('UI戦果モーダル監査: 減点表示は視点・戦略帰還・改竄セーブで漏れない',
        usMidBody.includes('米側に揚陸失敗減点はありません')
        && !/揚陸失敗減点 -?\d+(\.\d+)?pt/.test(usMidBody)
        && usFinalBody.includes('揚陸失敗減点 10pt') && usFinalBody.includes('揚陸失敗減点 0pt')
        && usFinalBody.includes('本シナリオでは日本側のみで、米側に揚陸任務はありません')
        && !usStratBody.includes('揚陸失敗減点 10pt') && usStratBody.includes('揚陸失敗減点 0pt')
        && allyViewBodies.every(({ mid, strat }) => !mid.includes('自軍内訳')
          && (mid.match(/作戦中は推定のみ/g) || []).length >= 2
          && !/揚陸失敗減点 -?\d+(\.\d+)?pt/.test(mid)
          && (strat.match(/損耗内訳（推定）/g) || []).length === 2
          && !strat.includes('揚陸失敗減点 10pt') && !strat.includes('125pt') && !strat.includes('135pt'))
        && (neitherBody.match(/損耗内訳（推定）/g) || []).length === 2
        && !/戦果指数 -?\d+(\.\d+)?pt/.test(neitherBody)
        && dupOwnersBody.includes('撃沈喪失:</b> 1隻')
        && dupOwnersBody.includes('&lt;img src=x onerror=alert(1)&gt;')
        && !dupOwnersBody.includes('<img src=x onerror')
        && badMidTitle.includes('T1/72')
        && !/NaN|Infinity/.test(badMidBody + badFinalBody)
        && badFinalBody.includes('揚陸失敗減点 10pt')
        && halfFinalBody.includes('増援揚陸 15pt') && halfFinalBody.includes('揚陸失敗減点 5pt')
        && outcomeBtnOpened && outcomeBtnClosed
        && outcomeBtnBody.includes('揚陸失敗減点')
        && (outcomeBtnBody.includes('指数内訳') || outcomeBtnBody.includes('自軍内訳'))
        && solomonWiki.includes('最大10ptの揚陸失敗減点')
        && solomonWiki.includes('米側は開始時点で上陸済みのため減点はありません')
        && solomonWiki.includes('自軍分を含めて伏せられて'),
        `usMid=${usMidBody.slice(0, 160)} ally=${allyViewBodies.map((x) => x.ps).join(',')} badTitle=${badMidTitle} btn=${outcomeBtnOpened}/${outcomeBtnClosed} btnBody=${outcomeBtnBody.slice(0, 200)}`);
      // AI戦力発揮第1段階（2026-12-29）: 輸送任務AIの目的地・夜間突入・中止。
      const runDelegatedJp = (bs, turn) => {
        bs.currentTurn = turn;
        const info = api.getTurnInfo(turn, 72, bs);
        bs.playerSide = 'US';
        globalThis.SolomonTacticalAI.runEnemyAI(bs, info, { delegatedOwners: ['JP'], delegatedPlayerSide: 'JP' });
        bs.playerSide = 'JP';
        return bs.fleets.find((f) => f.id === 'jp_reinforce');
      };
      const bsTpDay = freshBattle();
      const tpDay = runDelegatedJp(bsTpDay, 2); // 07:00 昼間・航空圏内
      const tassaDay = bsTpDay.bases.find((b) => b.id === 'tassafaronga');
      const tulagiDay = bsTpDay.bases.find((b) => b.id === 'tulagi');
      const wpDay = tpDay.waypoints?.[tpDay.waypoints.length - 1];
      // 昼間は目的地・ツラギへ直接向かわず、待機距離で止まるか退く
      // （帰投航路でも合格しないよう目的地種別と速力も固定。監査2026-12-29）
      check('輸送任務AI: 昼間は敵拠点ツラギへ向かわず待機距離で止まる',
        tpDay.aiTpMission?.destId === 'tassafaronga' && tpDay.aiTpMission.aborted === false
        && (!wpDay || (api.calcNauticalMiles(wpDay[0], wpDay[1], tassaDay.lat, tassaDay.lon)
            >= api.calcNauticalMiles(tpDay.lat, tpDay.lon, tassaDay.lat, tassaDay.lon) - 20
          && api.calcNauticalMiles(wpDay[0], wpDay[1], tulagiDay.lat, tulagiDay.lon) > 200)),
        `wp=${JSON.stringify(wpDay)} pos=${tpDay.lat},${tpDay.lon} mission=${JSON.stringify(tpDay.aiTpMission)}`);
      // 昼間待機幾何（2026-12-30）: 縮む待機点を追わず、推定航空圏の
      // 外縁へ退いて制圧待ちに入る。
      check('輸送任務AI: 昼間は安全待機距離へ退いて制圧待ちに入る',
        tpDay.aiTpMission?.waitSinceTurn === 2
        && tpDay.speedMode === 'max' && Boolean(wpDay)
        && api.calcNauticalMiles(wpDay[0], wpDay[1], tassaDay.lat, tassaDay.lon) > 270,
        `speed=${tpDay.speedMode} wp=${JSON.stringify(wpDay)} mission=${JSON.stringify(tpDay.aiTpMission)}`);
      const bsTpNight = freshBattle();
      const tpNightFleet = bsTpNight.fleets.find((f) => f.id === 'jp_reinforce');
      tpNightFleet.lat = -8.6; tpNightFleet.lon = 159.2; // タサファロンガまで約60nm
      const tpNight = runDelegatedJp(bsTpNight, 14); // 19:00 夜間
      const tassaNight = bsTpNight.bases.find((b) => b.id === 'tassafaronga');
      const wpNight = tpNight.waypoints?.[tpNight.waypoints.length - 1];
      // 監査2026-12-30: 巡航で黎明までに届く距離では巡航で突入する
      check('輸送任務AI: 夜間は味方橋頭堡へ突入する（届く距離では巡航）',
        tpNight.speedMode === 'cruise' && Boolean(wpNight)
        && api.calcNauticalMiles(wpNight[0], wpNight[1], tassaNight.lat, tassaNight.lon) < 60,
        `speed=${tpNight.speedMode} wp=${JSON.stringify(wpNight)}`);
      const bsTpAbort = freshBattle();
      const tpAbortFleet = bsTpAbort.fleets.find((f) => f.id === 'jp_reinforce');
      tpAbortFleet.aiTpMission = { escort0: 11, tp0: 3, destId: 'tassafaronga', aborted: false };
      let escortKept = 0;
      tpAbortFleet.ships.forEach((sh) => {
        const role = globalThis.SolomonShips.SHIP_CLASSES[sh.classKey]?.role;
        if (role !== 'TP' && ++escortKept > 1) sh.sunk = true;
      });
      const tpAbort = runDelegatedJp(bsTpAbort, 2);
      check('輸送任務AI: 護衛をほぼ失うと任務中止して帰投する',
        tpAbort.aiTpMission?.aborted === true
        && (tpAbort.waypoints?.length || 0) > 0
        && tpAbort.waypoints[tpAbort.waypoints.length - 1][1] < tpAbort.lon,
        `aborted=${tpAbort.aiTpMission?.aborted} wp=${JSON.stringify(tpAbort.waypoints)}`);
      // 監査回帰（2026-12-29）: 改竄aborted文字列は中止にならない。
      const bsTpTamper = freshBattle();
      const tpTamperFleet = bsTpTamper.fleets.find((f) => f.id === 'jp_reinforce');
      tpTamperFleet.aiTpMission = { escort0: 999, tp0: 999, destId: 'tassafaronga', aborted: 'false' };
      const tpTamper = runDelegatedJp(bsTpTamper, 14);
      check('輸送任務AI監査: 改竄aborted文字列・巨大初期値で誤中止しない',
        tpTamper.aiTpMission?.aborted === false && tpTamper.aiTpMission.escort0 <= 11
        && tpTamper.aiTpMission.tp0 <= 3,
        `mission=${JSON.stringify(tpTamper.aiTpMission)}`);
      // 監査回帰: 輸送船1/3喪失＋昼間＋未制圧圏では護衛が残っていても反転する
      // （田中船団型。護衛残存率単独では発動しない条件）。
      const bsTpLoss = freshBattle();
      const tpLossFleet = bsTpLoss.fleets.find((f) => f.id === 'jp_reinforce');
      tpLossFleet.aiTpMission = { escort0: 11, tp0: 3, destId: 'tassafaronga', aborted: false };
      let tpSunk = 0;
      tpLossFleet.ships.forEach((sh) => {
        const role = globalThis.SolomonShips.SHIP_CLASSES[sh.classKey]?.role;
        if (role === 'TP' && tpSunk < 1) { sh.sunk = true; tpSunk += 1; }
      });
      const tpLoss = runDelegatedJp(bsTpLoss, 2);
      check('輸送任務AI監査: 輸送船1/3喪失と昼間の未制圧圏で反転する',
        tpLoss.aiTpMission?.aborted === true,
        `mission=${JSON.stringify(tpLoss.aiTpMission)}`);
      // 監査回帰: 中止後に帰港すれば任務が閉じ、再試行できる。
      const bsTpRetry = freshBattle();
      const tpRetryFleet = bsTpRetry.fleets.find((f) => f.id === 'jp_reinforce');
      const buinBase = bsTpRetry.bases.find((b) => b.id === 'buin_shortland');
      tpRetryFleet.lat = buinBase.lat; tpRetryFleet.lon = buinBase.lon;
      tpRetryFleet.aiTpMission = { escort0: 11, tp0: 3, destId: 'tassafaronga', aborted: true };
      const tpRetry = runDelegatedJp(bsTpRetry, 2);
      check('輸送任務AI監査: 中止後の帰港で任務が閉じて再試行できる',
        tpRetry.aiTpMission?.aborted === false,
        `mission=${JSON.stringify(tpRetry.aiTpMission)}`);
      // 汎用帰投が先行しても輸送任務中止として記録し、掩護を解ける形にする。
      const bsTpGenericRetreat = freshBattle();
      const tpGenericFleet = bsTpGenericRetreat.fleets.find((f) => f.id === 'jp_reinforce');
      tpGenericFleet.fuel = 0;
      tpGenericFleet.aiTpMission = { escort0: 11, tp0: 3, destId: 'tassafaronga', aborted: false };
      const tpGeneric = runDelegatedJp(bsTpGenericRetreat, 2);
      check('輸送任務AI: 汎用帰投でも任務中止フラグが立つ',
        tpGeneric.aiTpMission?.aborted === true
        && (tpGeneric.waypoints?.length || 0) > 0,
        `mission=${JSON.stringify(tpGeneric.aiTpMission)} wp=${JSON.stringify(tpGeneric.waypoints)}`);
      // 制圧待ち時刻の改竄・未来値で永久待機にしない。
      const bsTpWaitTamper = freshBattle();
      const tpWaitTamperFleet = bsTpWaitTamper.fleets.find((f) => f.id === 'jp_reinforce');
      tpWaitTamperFleet.aiTpMission = { escort0: 11, tp0: 3, destId: 'tassafaronga',
        aborted: false, waitSinceTurn: 9999, stagingWaitDone: 'yes' };
      const tpWaitTamper = runDelegatedJp(bsTpWaitTamper, 2);
      check('輸送任務AI監査: 制圧待ち時刻の改竄で永久待機しない',
        tpWaitTamper.aiTpMission?.waitSinceTurn === 2
        && tpWaitTamper.aiTpMission?.stagingWaitDone === false,
        `mission=${JSON.stringify(tpWaitTamper.aiTpMission)}`);
      // 攻撃配分（2026-12-30）: 既に十分な味方攻撃隊が向かう船団へ、
      // 別の発進元がさらに重ねない（次点へ回す／見送る）。
      const bsAlloc = freshBattle();
      const allocConvoy = bsAlloc.fleets.find((f) => f.id === 'jp_reinforce');
      const allocHenderson = bsAlloc.bases.find((b) => b.id === 'guadalcanal');
      allocConvoy.intel.US = { ...allocConvoy.intel.US, visible: true,
        everSpotted: true, detailLevel: 3, estimatedCount: 16,
        estimatedRoles: '輸送船', lastLat: allocConvoy.lat,
        lastLon: allocConvoy.lon, lastTurn: 2, headingDeg: 135, estSpeedKt: 10 };
      bsAlloc.airFlights.push({ id: 'alloc_existing', owner: 'US',
        mission: 'strike', status: 'outbound', originType: 'base',
        originId: 'guadalcanal', lat: allocHenderson.lat, lon: allocHenderson.lon,
        targetLat: allocConvoy.lat, targetLon: allocConvoy.lon,
        targetFleetId: 'jp_reinforce', targetBaseId: null,
        speedKt: 180, squadrons: { sbd: 80 } });
      bsAlloc.currentTurn = 2;
      globalThis.SolomonTacticalAI.runEnemyAI(bsAlloc,
        api.getTurnInfo(2, 72, bsAlloc), null);
      const allocFlights = bsAlloc.airFlights.filter((fl) =>
        fl.mission === 'strike' && fl.targetFleetId === 'jp_reinforce');
      check('攻撃配分AI: 十分な攻撃が向かう目標へ重ねない',
        allocFlights.length === 1 && allocFlights[0].id === 'alloc_existing',
        `flights=${JSON.stringify(allocFlights.map((fl) => [fl.id, fl.originId]))}`);
      // 空母航空戦是正（2027-01-01）: 索敵の既定方位は自軍要衝への
      // 方位ではなく、既知の敵飛行場の方向へ向ける。日本機動部隊は
      // ブイン（後方・南西）でなくツラギ／ヘンダーソン方向（南東）を、
      // 米TF11はサンタ・イサベル方向（北西）を索敵する。
      const bsSearch = freshBattle();
      bsSearch.currentTurn = 2;
      bsSearch.playerSide = 'US';
      globalThis.SolomonTacticalAI.runEnemyAI(bsSearch,
        api.getTurnInfo(2, 72, bsSearch),
        { delegatedOwners: ['JP'], delegatedPlayerSide: 'JP' });
      bsSearch.playerSide = 'JP';
      globalThis.SolomonTacticalAI.runEnemyAI(bsSearch,
        api.getTurnInfo(2, 72, bsSearch), null);
      const jpSearch = bsSearch.airFlights.filter((fl) =>
        fl.mission === 'recon' && fl.originId === 'jp_3rd_fleet');
      const usSearch = bsSearch.airFlights.filter((fl) =>
        fl.mission === 'recon' && fl.originId === 'us_tf11');
      check('索敵AI: 既定方位は敵飛行場方向で後方を索敵しない',
        jpSearch.length > 0
        && jpSearch.every((fl) => fl.sectorBearingDeg >= 70
          && fl.sectorBearingDeg <= 190)
        && usSearch.length > 0
        && usSearch.every((fl) => fl.sectorBearingDeg >= 220
          && fl.sectorBearingDeg <= 350),
        `jp=${JSON.stringify(jpSearch.map((fl) => fl.sectorBearingDeg))} us=${JSON.stringify(usSearch.map((fl) => fl.sectorBearingDeg))}`);
      // 空母航空戦是正の監査回帰（2027-01-01）: 25nm以内の敵飛行場しか
      // 無い場合・滑走路被害推定が大きい場合でも固定方位へ戻さず、
      // 使用権が自軍にある拠点・自軍所有・中立は敵飛行場に数えない。
      const searchBearingsWithHenderson = (distNm, mutate) => {
        const bs = freshBattle();
        const cv = bs.fleets.find((f) => f.id === 'jp_3rd_fleet');
        bs.bases.forEach((b) => {
          if (b.owner === 'US' && b.id !== 'guadalcanal') b.owner = 'NEUTRAL';
        });
        const hend = bs.bases.find((b) => b.id === 'guadalcanal');
        const pt = api.calcDestinationPoint(cv.lat, cv.lon, 90, distNm);
        hend.lat = pt[0]; hend.lon = pt[1];
        if (mutate) mutate(hend, bs, cv);
        bs.currentTurn = 2;
        bs.playerSide = 'US';
        globalThis.SolomonTacticalAI.runEnemyAI(bs,
          api.getTurnInfo(2, 72, bs),
          { delegatedOwners: ['JP'], delegatedPlayerSide: 'JP' });
        return bs.airFlights
          .filter((fl) => fl.mission === 'recon'
            && fl.originId === 'jp_3rd_fleet')
          .map((fl) => fl.sectorBearingDeg);
      };
      const eastSearch = (brgs) => brgs.length > 0
        && brgs.every((b) => b >= 30 && b <= 125);
      check('索敵AI監査: 25nm以内の敵飛行場だけでもその方向を索敵する',
        eastSearch(searchBearingsWithHenderson(10)),
        JSON.stringify(searchBearingsWithHenderson(10)));
      check('索敵AI監査: 滑走路被害推定85以上でも敵方向を失わない',
        eastSearch(searchBearingsWithHenderson(200, (hend) => {
          hend.intel.JP = { ...hend.intel.JP, everInspected: true,
            lastTurn: 1, runwayDamageKnown: 95, runwayDamageTurn: 1 };
        })));
      check('索敵AI監査: 使用権が自軍・自軍所有・中立は敵飛行場に数えない',
        !eastSearch(searchBearingsWithHenderson(200, (hend) => {
          hend.accessOwner = 'JP';
        }))
        && !eastSearch(searchBearingsWithHenderson(200, (hend) => {
          hend.owner = 'JP';
        }))
        && !eastSearch(searchBearingsWithHenderson(200, (hend) => {
          hend.owner = 'NEUTRAL';
        })));
      // ゴースト接触は既定方位より優先し、接触データの型改竄
      // （艦種推定が数値）で例外死しない。複数ゴーストの選択順は
      // 実測で悪化したため従来どおり（監査記録参照）。
      const bsGhostAudit = freshBattle();
      const ghostAuditCv = bsGhostAudit.fleets.find((f) => f.id === 'jp_3rd_fleet');
      const setGhostAudit = (id, brg, dist, age, roles) => {
        const f = bsGhostAudit.fleets.find((x) => x.id === id);
        const pt = api.calcDestinationPoint(ghostAuditCv.lat, ghostAuditCv.lon,
          brg, dist);
        f.intel.JP = { ...f.intel.JP, visible: false, everSpotted: true,
          detailLevel: 3, estimatedCount: 5, estimatedRoles: roles,
          estimatedSizeBand: '中', lastLat: pt[0], lastLon: pt[1],
          lastTurn: 2 - age, headingDeg: null, estSpeedKt: null };
      };
      setGhostAudit('us_tf16', 90, 100, 0, 123);
      bsGhostAudit.currentTurn = 2;
      bsGhostAudit.playerSide = 'US';
      globalThis.SolomonTacticalAI.runEnemyAI(bsGhostAudit,
        api.getTurnInfo(2, 72, bsGhostAudit),
        { delegatedOwners: ['JP'], delegatedPlayerSide: 'JP' });
      const ghostAuditBearings = bsGhostAudit.airFlights
        .filter((fl) => fl.mission === 'recon'
          && fl.originId === 'jp_3rd_fleet')
        .map((fl) => fl.sectorBearingDeg);
      check('索敵AI監査: ゴースト優先で型改竄でも例外死しない',
        eastSearch(ghostAuditBearings), JSON.stringify(ghostAuditBearings));
      // 龍驤の飛行場攻撃任務の再設計（2027-01-01）: 軽空母級分派隊は
      // 船団作戦に連動して陸上飛行場を制圧し、正規空母本隊は温存する。
      // 小規模水上機基地へは空母の攻撃隊を送らない。
      const bsSuppression = freshBattle();
      const ryujoSuppressionFleet = bsSuppression.fleets
        .find((f) => f.id === 'jp_ryujo_det');
      ryujoSuppressionFleet.ordnanceState = { mode: 'bomb', rearmTurnsLeft: 0,
        capRatio: 0.38 };
      bsSuppression.bases.find((b) => b.id === 'rabaul').airUnits = {};
      bsSuppression.currentTurn = 2;
      bsSuppression.playerSide = 'US';
      globalThis.SolomonTacticalAI.runEnemyAI(bsSuppression,
        api.getTurnInfo(2, 72, bsSuppression),
        { delegatedOwners: ['JP'], delegatedPlayerSide: 'JP' });
      const carrierBaseFlights = bsSuppression.airFlights.filter((fl) =>
        fl.mission === 'strike' && fl.originType === 'fleet'
        && fl.targetBaseId);
      check('制圧任務AI: 龍驤分派隊がヘンダーソンを制圧し本隊は温存する',
        carrierBaseFlights.some((fl) => fl.originId === 'jp_ryujo_det'
          && fl.targetBaseId === 'guadalcanal')
        && !carrierBaseFlights.some((fl) => fl.originId === 'jp_3rd_fleet')
        && !carrierBaseFlights.some((fl) =>
          ['tulagi', 'santa_isabel'].includes(fl.targetBaseId))
        && ryujoSuppressionFleet.aiLastCarrierBaseStrikeTurn === 2,
        `flights=${JSON.stringify(carrierBaseFlights.map((fl) => [fl.originId, fl.targetBaseId]))}`);
      // 艦隊目標を絶対優先する: 射程内に敵艦隊接触があれば制圧へ回らない。
      const bsSuppressionFleet = freshBattle();
      const ryujoSuppressionFleet2 = bsSuppressionFleet.fleets
        .find((f) => f.id === 'jp_ryujo_det');
      ryujoSuppressionFleet2.ordnanceState = { mode: 'bomb', rearmTurnsLeft: 0,
        capRatio: 0.38 };
      bsSuppressionFleet.bases.find((b) => b.id === 'rabaul').airUnits = {};
      const tf11Near = bsSuppressionFleet.fleets
        .find((f) => f.id === 'us_tf11');
      const tf11Pt = api.calcDestinationPoint(ryujoSuppressionFleet2.lat,
        ryujoSuppressionFleet2.lon, 135, 150);
      tf11Near.lat = tf11Pt[0]; tf11Near.lon = tf11Pt[1];
      tf11Near.intel.JP = { ...tf11Near.intel.JP, visible: true,
        everSpotted: true, detailLevel: 3, estimatedCount: 12,
        estimatedRoles: '空母', lastLat: tf11Pt[0], lastLon: tf11Pt[1],
        lastTurn: 2, headingDeg: 315, estSpeedKt: 20 };
      bsSuppressionFleet.currentTurn = 2;
      bsSuppressionFleet.playerSide = 'US';
      globalThis.SolomonTacticalAI.runEnemyAI(bsSuppressionFleet,
        api.getTurnInfo(2, 72, bsSuppressionFleet),
        { delegatedOwners: ['JP'], delegatedPlayerSide: 'JP' });
      check('制圧任務AI: 艦隊目標が見えれば飛行場制圧へ回らない',
        !bsSuppressionFleet.airFlights.some((fl) =>
          fl.originId === 'jp_ryujo_det' && fl.targetBaseId),
        `flights=${JSON.stringify(bsSuppressionFleet.airFlights.filter((fl) => fl.originId === 'jp_ryujo_det').map((fl) => [fl.mission, fl.targetBaseId, fl.targetFleetId]))}`);
      // 情報経路: 接近する大編隊を探知した側は来襲方向から発進元海面を
      // 推定し、警戒を上げる。改竄した推定値でも例外死しない。
      const bsRaidInfo = freshBattle();
      const hendersonRaidBase = bsRaidInfo.bases
        .find((b) => b.id === 'guadalcanal');
      const raidPrev = api.calcDestinationPoint(hendersonRaidBase.lat,
        hendersonRaidBase.lon, 315, 160);
      const raidNow = api.calcDestinationPoint(hendersonRaidBase.lat,
        hendersonRaidBase.lon, 315, 20);
      bsRaidInfo.airFlights.push({ id: 'raid_info_test', owner: 'JP',
        mission: 'strike', status: 'outbound', originType: 'fleet',
        originId: 'jp_ryujo_det', prevLat: raidPrev[0],
        prevLon: raidPrev[1], lat: raidNow[0], lon: raidNow[1],
        targetLat: hendersonRaidBase.lat, targetLon: hendersonRaidBase.lon,
        targetFleetId: null, targetBaseId: 'guadalcanal',
        speedKt: 165, squadrons: { kate_12: 9, zero_21: 12 } });
      bsRaidInfo.aiMemory = { US: { alertLevel: 0,
        raidOriginEst: { lat: 'x', lon: null, turn: 'y' } } };
      bsRaidInfo.currentTurn = 3;
      globalThis.SolomonTacticalAI.runEnemyAI(bsRaidInfo,
        api.getTurnInfo(3, 72, bsRaidInfo), null);
      const raidEst = bsRaidInfo.aiMemory?.US?.raidOriginEst;
      check('来襲推定AI: 探知した攻撃隊の発進元海面を推定し警戒を上げる',
        Boolean(raidEst) && Number.isFinite(raidEst.lat)
        && raidEst.lat > hendersonRaidBase.lat
        && raidEst.lon < hendersonRaidBase.lon
        && (bsRaidInfo.aiMemory?.US?.alertLevel || 0) > 0,
        `est=${JSON.stringify(raidEst)} alert=${bsRaidInfo.aiMemory?.US?.alertLevel}`);
      // 監査回帰（2027-01-01）: 軽空母級分派隊は船団連動の制圧対象に
      // 限り、正規空母本隊は敵空母を24時間知覚していない場合に限る。
      // 制圧刻印の未来値・文字列で48時間制限を解禁しない。AIメモリの
      // クールダウン欠落で発進が永久に止まらない。
      const suppressionAudit = (setup) => {
        const bs = freshBattle();
        bs.bases.find((b) => b.id === 'rabaul').airUnits = {};
        const ry = bs.fleets.find((f) => f.id === 'jp_ryujo_det');
        ry.ordnanceState = { mode: 'bomb', rearmTurnsLeft: 0, capRatio: 0.38 };
        setup(bs, ry);
        bs.currentTurn = 2;
        bs.playerSide = 'US';
        globalThis.SolomonTacticalAI.runEnemyAI(bs,
          api.getTurnInfo(2, 72, bs),
          { delegatedOwners: ['JP'], delegatedPlayerSide: 'JP' });
        return bs.airFlights.filter((fl) => fl.mission === 'strike'
          && fl.targetBaseId).map((fl) => fl.originId);
      };
      const minorNoConvoy = suppressionAudit((bs) => {
        bs.fleets = bs.fleets.filter((f) => f.id !== 'jp_reinforce');
        bs.aiMemory = { JP: { alertLevel: 0, strikeCooldownUntil: 0,
          lastSigintTurn: -99, lastEnemyCvThreatTurn: -100 } };
      });
      const stampTamper = [9999, 'x'].map((stamp) => suppressionAudit((bs, ry) => {
        ry.aiLastCarrierBaseStrikeTurn = stamp;
      }));
      const cooldownMissing = suppressionAudit((bs) => {
        bs.aiMemory = { JP: { alertLevel: 0 } };
      });
      check('制圧任務AI監査: 軽空母は船団連動なしでは制圧せず刻印改竄で解禁しない',
        minorNoConvoy.length === 0
        && stampTamper.every((flights) => flights.length === 0)
        && cooldownMissing.includes('jp_ryujo_det'),
        `minor=${JSON.stringify(minorNoConvoy)} stamp=${JSON.stringify(stampTamper)} cooldown=${JSON.stringify(cooldownMissing)}`);
      // 圏外ガード: トラック・中心座標の無い戦略海戦・離脱海域なしで
      // ソロモンの固定座標へ向かわない。
      const outsideWaypointDist = (setup) => {
        const bs = freshBattle();
        const cv = bs.fleets.find((f) => f.id === 'jp_3rd_fleet');
        setup(bs, cv);
        bs.fleets.forEach((f) => {
          if (f.intel?.JP) {
            f.intel.JP.visible = false;
            f.intel.JP.everSpotted = false;
          }
        });
        bs.currentTurn = 3;
        bs.playerSide = 'US';
        globalThis.SolomonTacticalAI.runEnemyAI(bs,
          api.getTurnInfo(3, 72, bs),
          { delegatedOwners: ['JP'], delegatedPlayerSide: 'JP' });
        return (cv.waypoints || []).map((w) => api.calcNauticalMiles(
          cv.lat, cv.lon, w[0], w[1]));
      };
      const trukDists = outsideWaypointDist((bs, cv) => {
        bs.scenarioId = 'encounter_test';
        bs.encounter = { id: 'x' };
        bs.tacticalCenter = { lat: -7.45, lon: 151.85 };
        cv.lat = -7.45; cv.lon = 151.85; cv.waypoints = [];
      });
      const noCenterDists = outsideWaypointDist((bs, cv) => {
        bs.scenarioId = 'encounter_test';
        bs.encounter = { id: 'x' };
        delete bs.tacticalCenter;
        cv.lat = 28.2; cv.lon = -177.38; cv.waypoints = [];
      });
      const noZoneDists = outsideWaypointDist((bs, cv) => {
        bs.scenarioId = 'encounter_test';
        bs.encounter = { id: 'x' };
        bs.tacticalCenter = { lat: 28.2, lon: -177.38 };
        bs.withdrawalZones = [];
        cv.lat = 28.2; cv.lon = -177.38; cv.waypoints = [];
        cv.withdrawDest = '横須賀';
      });
      check('待機座標監査: 圏外・中心なし・離脱海域なしでソロモンへ向かわない',
        trukDists.every((d) => d < 150)
        && noCenterDists.every((d) => d < 150)
        && noZoneDists.length === 0,
        `truk=${JSON.stringify(trukDists)} noCenter=${JSON.stringify(noCenterDists)} noZone=${JSON.stringify(noZoneDists)}`);
      // 年・AIメモリ・リスト型の改竄でも例外死しない。
      const bsTamper = freshBattle();
      bsTamper.eraYear = 'abc';
      bsTamper.aiMemory = 'x';
      bsTamper.currentTurn = 2;
      bsTamper.playerSide = 'US';
      const tamperRes = globalThis.SolomonTacticalAI.runEnemyAI(bsTamper,
        api.getTurnInfo(2, 72, bsTamper),
        { delegatedOwners: ['JP'], delegatedPlayerSide: 'JP' });
      const bsTamperList = freshBattle();
      bsTamperList.bases = {};
      bsTamperList.airFlights = 123;
      bsTamperList.currentTurn = 2;
      bsTamperList.playerSide = 'US';
      const tamperListRes = globalThis.SolomonTacticalAI.runEnemyAI(
        bsTamperList, api.getTurnInfo(2, 72, bsTamperList),
        { delegatedOwners: ['JP'], delegatedPlayerSide: 'JP' });
      check('改竄耐性監査: 年・AIメモリ・リスト型の異常で例外死しない',
        Boolean(tamperRes && tamperListRes));
      // 監査回帰（2026-12-30）: 今夜届かない夜間突入で翌昼の圏内静止に
      // 化けない。制圧待ち中は到達可能な夜まで安全待機を保つ。
      const bsTpNightHold = freshBattle();
      const tpNightHoldFleet = bsTpNightHold.fleets.find((f) => f.id === 'jp_reinforce');
      tpNightHoldFleet.aiTpMission = { escort0: 11, tp0: 3, destId: 'tassafaronga',
        aborted: false, waitSinceTurn: 2, stagingWaitDone: false };
      const tpNightHold = runDelegatedJp(bsTpNightHold, 13); // 18:00・目的地まで約237nm
      const tassaHold = bsTpNightHold.bases.find((b) => b.id === 'tassafaronga');
      const wpHold = tpNightHold.waypoints?.[tpNightHold.waypoints.length - 1];
      check('輸送任務AI監査: 今夜届かない夜は突入せず安全待機を保つ',
        tpNightHold.aiTpMission?.stagingWaitDone === false
        && Boolean(wpHold)
        && api.calcNauticalMiles(wpHold[0], wpHold[1], tassaHold.lat, tassaHold.lon) > 260,
        `speed=${tpNightHold.speedMode} wp=${JSON.stringify(wpHold)} mission=${JSON.stringify(tpNightHold.aiTpMission)}`);
      // 監査回帰: 黎明後に推定航空圏内で静止しない（退くか急ぐ）。
      const bsTpDawn = freshBattle();
      const tpDawnFleet = bsTpDawn.fleets.find((f) => f.id === 'jp_reinforce');
      const tassaDawn = bsTpDawn.bases.find((b) => b.id === 'tassafaronga');
      const dawnPt = api.calcDestinationPoint(tassaDawn.lat, tassaDawn.lon, 315, 116);
      tpDawnFleet.lat = dawnPt[0]; tpDawnFleet.lon = dawnPt[1];
      tpDawnFleet.aiTpMission = { escort0: 11, tp0: 3, destId: 'tassafaronga',
        aborted: false, waitSinceTurn: 2, stagingWaitDone: true };
      const tpDawn = runDelegatedJp(bsTpDawn, 27); // 翌日08:00・圏内116nm
      check('輸送任務AI監査: 昼間の推定航空圏内で静止しない',
        tpDawn.speedMode === 'max' && (tpDawn.waypoints?.length || 0) > 0,
        `speed=${tpDawn.speedMode} wp=${JSON.stringify(tpDawn.waypoints)}`);
      // 制圧待ち時間切れ4分岐（監査2026-12-31 L4/H3/M6）: 個性を中立化し、
      // 推定航空圧の推移・積載・延長済みで分岐を決定的に踏む。
      const runWaitBranch = (mutate) => {
        const bs = freshBattle();
        bs.aiPersonalityDisabled = true;
        const fl = bs.fleets.find((f) => f.id === 'jp_reinforce');
        fl.aiTpMission = { escort0: 11, tp0: 3, destId: 'tassafaronga',
          aborted: false, waitSinceTurn: 2, stagingWaitDone: false,
          waitDanger0: 1, waitDecision: null, waitExtended: false };
        // 推定航空圧を高く固定し、制圧未了の分岐帯に入れる
        const henderson = bs.bases.find((b) => b.id === 'guadalcanal');
        henderson.intel = henderson.intel || {};
        henderson.intel.JP = { ...(henderson.intel.JP || {}),
          everInspected: true, lastTurn: 1, estAirCount: 90, estAirTurn: 1,
          observedTurn: 1, confirmedAirKeys: [] };
        mutate(fl, bs);
        return runDelegatedJp(bs, 30); // 翌日11:00・待ち28時間で時間切れ
      };
      const tpPress = runWaitBranch((fl) => { fl.aiTpMission.waitDanger0 = 200; });
      check('制圧待ち分岐: 制圧が効いていれば強行する',
        tpPress.aiTpMission?.waitDecision === 'press'
        && tpPress.aiTpMission?.stagingWaitDone === true
        && tpPress.aiTpMission?.aborted === false,
        `mission=${JSON.stringify(tpPress.aiTpMission)}`);
      const tpExtend = runWaitBranch(() => {});
      check('制圧待ち分岐: もう一夜待つは次の薄暮＋夜明けまで保証する',
        tpExtend.aiTpMission?.waitDecision === 'extend'
        && tpExtend.aiTpMission?.waitUntilTurn >= 30 + 18
        && tpExtend.aiTpMission?.stagingWaitDone === false,
        `mission=${JSON.stringify(tpExtend.aiTpMission)}`);
      const tpRat = runWaitBranch((fl) => {
        fl.aiTpMission.waitExtended = true;
        fl.troopLoad = [{ id: 'rat_troop', manpower: 500, owner: 'JP' }];
      });
      check('制圧待ち分岐: 高速艦輸送へ切替は宛先保持で即帰投する',
        tpRat.aiTpMission?.waitDecision === 'rat'
        && tpRat.aiTpMission?.aborted === true
        && tpRat.aiPreferRatTransport?.destId === 'tassafaronga'
        && (tpRat.waypoints?.length || 0) > 0
        && tpRat.waypoints[tpRat.waypoints.length - 1][1] < tpRat.lon,
        `mission=${JSON.stringify(tpRat.aiTpMission)} pref=${JSON.stringify(tpRat.aiPreferRatTransport)} wp=${JSON.stringify(tpRat.waypoints)}`);
      const tpAbortBranch = runWaitBranch((fl) => {
        fl.aiTpMission.waitExtended = true;
      });
      check('制圧待ち分岐: 中止決定ターンに目的地へ進まず帰投する',
        tpAbortBranch.aiTpMission?.waitDecision === 'abort'
        && tpAbortBranch.aiTpMission?.aborted === true
        && (tpAbortBranch.waypoints?.length || 0) > 0
        && tpAbortBranch.waypoints[tpAbortBranch.waypoints.length - 1][1] < tpAbortBranch.lon,
        `mission=${JSON.stringify(tpAbortBranch.aiTpMission)} wp=${JSON.stringify(tpAbortBranch.waypoints)}`);
      // 揚陸後離脱（H4）: 部分揚陸では離脱せず、全量揚陸で離脱する
      const bsUnload = freshBattle();
      const unloadFleet = bsUnload.fleets.find((f) => f.id === 'jp_reinforce');
      const tassaUnload = bsUnload.bases.find((b) => b.id === 'tassafaronga');
      unloadFleet.lat = tassaUnload.lat; unloadFleet.lon = tassaUnload.lon;
      unloadFleet.aiTpMission = { escort0: 11, tp0: 3, destId: 'tassafaronga', aborted: false };
      const tpPartial = runDelegatedJp(bsUnload, 14); // 19:00 夜間
      const partialKept = Boolean(tpPartial.aiTpMission)
        && tpPartial.aiTpMission.aborted === false;
      unloadFleet.troopLoad = null;
      unloadFleet.cargoLoad = { food: 10 };
      unloadFleet.equipmentCargo = { aircraft: {}, weapons: {} };
      delete unloadFleet.portOpDoneTurn;
      const tpUnloaded = runDelegatedJp(bsUnload, 15);
      check('揚陸AI: 部分揚陸では離脱せず全量揚陸で離脱する',
        partialKept && !tpUnloaded.aiTpMission
        && (tpUnloaded.waypoints?.length || 0) > 0,
        `partialKept=${partialKept} mission=${JSON.stringify(tpUnloaded.aiTpMission)} wp=${JSON.stringify(tpUnloaded.waypoints)}`);
      // 制圧ボーナス目標選択（M3）: 制圧待ち中の船団を脅かす飛行場が
      // 砲撃目標になる
      const bsSupp = freshBattle();
      const suppConvoy = bsSupp.fleets.find((f) => f.id === 'jp_reinforce');
      suppConvoy.aiTpMission = { escort0: 11, tp0: 3, destId: 'tassafaronga',
        aborted: false, waitSinceTurn: 1, stagingWaitDone: false };
      runDelegatedJp(bsSupp, 2);
      const suppVanguard = bsSupp.fleets.find((f) => f.id === 'jp_3rd_vanguard');
      const suppCover = bsSupp.fleets.find((f) => f.id === 'jp_2nd_fleet');
      const suppCoverWp = suppCover.waypoints?.[suppCover.waypoints.length - 1];
      check('制圧・掩護AI: 制圧待ち船団の脅威飛行場を砲撃し掩護は海上に就く',
        suppVanguard.aiSurfaceMission?.kind === 'bombard'
        && suppVanguard.aiSurfaceMission?.targetId === 'guadalcanal'
        && suppCover.aiSurfaceMission?.kind === 'cover'
        && Boolean(suppCoverWp)
        && !globalThis.SolomonMap?.isPointOnLand(suppCoverWp[0], suppCoverWp[1], bsSupp.bases),
        `vanguard=${JSON.stringify(suppVanguard.aiSurfaceMission)} cover=${JSON.stringify(suppCover.aiSurfaceMission)} wp=${JSON.stringify(suppCoverWp)}`);
      // 監査回帰: 座標指定（目標IDなし）の先行攻撃も配分で数える。
      const bsAllocCoord = freshBattle();
      const allocCoordConvoy = bsAllocCoord.fleets.find((f) => f.id === 'jp_reinforce');
      const allocCoordHenderson = bsAllocCoord.bases.find((b) => b.id === 'guadalcanal');
      allocCoordConvoy.intel.US = { ...allocCoordConvoy.intel.US, visible: true,
        everSpotted: true, detailLevel: 3, estimatedCount: 16,
        estimatedRoles: '輸送船', lastLat: allocCoordConvoy.lat,
        lastLon: allocCoordConvoy.lon, lastTurn: 2, headingDeg: 135, estSpeedKt: 10 };
      bsAllocCoord.airFlights.push({ id: 'alloc_coord_existing', owner: 'US',
        mission: 'strike', status: 'outbound', originType: 'base',
        originId: 'guadalcanal', lat: allocCoordHenderson.lat, lon: allocCoordHenderson.lon,
        targetLat: allocCoordConvoy.lat, targetLon: allocCoordConvoy.lon,
        targetFleetId: null, targetBaseId: null,
        speedKt: 180, squadrons: { sbd: 80 } });
      bsAllocCoord.currentTurn = 2;
      globalThis.SolomonTacticalAI.runEnemyAI(bsAllocCoord,
        api.getTurnInfo(2, 72, bsAllocCoord), null);
      const allocCoordFlights = bsAllocCoord.airFlights.filter((fl) =>
        fl.mission === 'strike' && fl.id !== 'alloc_coord_existing'
        && (fl.targetFleetId === 'jp_reinforce'
          || (Number.isFinite(fl.targetLat)
            && api.calcNauticalMiles(fl.targetLat, fl.targetLon,
              allocCoordConvoy.lat, allocCoordConvoy.lon) <= 30)));
      check('攻撃配分AI監査: 座標指定の先行攻撃も数えて重ねない',
        allocCoordFlights.length === 0,
        `flights=${JSON.stringify(allocCoordFlights.map((fl) => [fl.id, fl.originId]))}`);
      // 監査回帰: 占領で前所有者の航空常設命令を継承しない。
      const bsCaptureOrder = freshBattle();
      const captureOrderBase = bsCaptureOrder.bases.find((b) => b.id === 'guadalcanal');
      captureOrderBase.airStandingOrder = { mission: 'baseStrike', targetBaseId: 'buin_shortland' };
      captureOrderBase.aiLastBaseStrikeTurn = 10;
      globalThis.SolomonLogistics.captureBase(captureOrderBase, 'JP', bsCaptureOrder, []);
      check('占領監査: 前所有者の航空常設命令・発進刻印を継承しない',
        captureOrderBase.owner === 'JP'
        && !captureOrderBase.airStandingOrder
        && captureOrderBase.aiLastBaseStrikeTurn === undefined,
        `owner=${captureOrderBase.owner} order=${JSON.stringify(captureOrderBase.airStandingOrder)}`);
      // AI戦力発揮第2段階（2026-12-29）: 水上艦隊の任務付与。
      const bsSurf = freshBattle();
      runDelegatedJp(bsSurf, 2);
      const surfVanguard = bsSurf.fleets.find((f) => f.id === 'jp_3rd_vanguard');
      const surfSecond = bsSurf.fleets.find((f) => f.id === 'jp_2nd_fleet');
      const surfConvoy = bsSurf.fleets.find((f) => f.id === 'jp_reinforce');
      const surfCoverWp = surfSecond.waypoints?.[surfSecond.waypoints.length - 1];
      check('水上任務AI: 砲撃艦隊と輸送掩護艦隊が割り当てられる',
        surfVanguard.aiSurfaceMission?.kind === 'bombard'
        && surfVanguard.aiSurfaceMission?.targetId === 'guadalcanal'
        && surfSecond.aiSurfaceMission?.kind === 'cover'
        && surfSecond.aiSurfaceMission?.targetId === 'jp_reinforce'
        && Boolean(surfCoverWp)
        && api.calcNauticalMiles(surfCoverWp[0], surfCoverWp[1],
          surfConvoy.lat, surfConvoy.lon) < 90,
        `vanguard=${JSON.stringify(surfVanguard.aiSurfaceMission)} second=${JSON.stringify(surfSecond.aiSurfaceMission)} wp=${JSON.stringify(surfCoverWp)}`);
      const bsPatrol = freshBattle();
      bsPatrol.currentTurn = 2;
      globalThis.SolomonTacticalAI.runEnemyAI(bsPatrol,
        api.getTurnInfo(2, 72, bsPatrol), null);
      const surfScreen = bsPatrol.fleets.find((f) => f.id === 'us_tf62_screen');
      check('水上任務AI: 米警戒隊はヘンダーソン接近路で哨戒する',
        surfScreen.aiSurfaceMission?.kind === 'patrol'
        && surfScreen.aiSurfaceMission?.targetId === 'guadalcanal',
        `screen=${JSON.stringify(surfScreen.aiSurfaceMission)}`);
      // 夜間15nm以内で砲撃し、同夜の再砲撃はしない
      const bsBombard = freshBattle();
      const bombardFleet = bsBombard.fleets.find((f) => f.id === 'jp_3rd_vanguard');
      const hendersonBombard = bsBombard.bases.find((b) => b.id === 'guadalcanal');
      bombardFleet.lat = hendersonBombard.lat + 0.15;
      bombardFleet.lon = hendersonBombard.lon;
      runDelegatedJp(bsBombard, 14); // 19:00 夜間
      const ammoAfterBombard = bombardFleet.ammoPct;
      const runwayAfterBombard = hendersonBombard.runwayDamage || 0;
      bombardFleet.lat = hendersonBombard.lat + 0.15;
      bombardFleet.lon = hendersonBombard.lon;
      runDelegatedJp(bsBombard, 15); // 同夜20:00
      check('水上任務AI: 夜間艦砲射撃は1夜1回で実施後に離れる',
        bombardFleet.aiLastBombard?.turn === 14
        && bombardFleet.aiLastBombard?.targetId === 'guadalcanal'
        && ammoAfterBombard < 100 && runwayAfterBombard > 0
        && bombardFleet.ammoPct === ammoAfterBombard,
        `ammo=${ammoAfterBombard}->${bombardFleet.ammoPct} runway=${runwayAfterBombard} mission=${JSON.stringify(bombardFleet.aiSurfaceMission)} last=${JSON.stringify(bombardFleet.aiLastBombard)}`);
      // 昼間は15nm以内でも砲撃せず圏外へ退く。改竄した未来の砲撃
      // 時刻でも同夜再砲撃にならない。
      const bsDayBombard = freshBattle();
      const dayFleet = bsDayBombard.fleets.find((f) => f.id === 'jp_3rd_vanguard');
      const hendersonDay = bsDayBombard.bases.find((b) => b.id === 'guadalcanal');
      dayFleet.lat = hendersonDay.lat + 0.15; dayFleet.lon = hendersonDay.lon;
      runDelegatedJp(bsDayBombard, 2);
      const bsTamperSurf = freshBattle();
      const tamperFleet = bsTamperSurf.fleets.find((f) => f.id === 'jp_3rd_vanguard');
      const hendersonTamper = bsTamperSurf.bases.find((b) => b.id === 'guadalcanal');
      tamperFleet.lat = hendersonTamper.lat + 0.15;
      tamperFleet.lon = hendersonTamper.lon;
      tamperFleet.aiSurfaceMission = { kind: 'bombard',
        targetId: 'guadalcanal', lastBombardTurn: 9999 };
      runDelegatedJp(bsTamperSurf, 14);
      check('水上任務AI監査: 昼間砲撃せず改竄時刻でも再砲撃しない',
        (hendersonDay.runwayDamage || 0) === 0 && dayFleet.speedMode === 'max'
        && (hendersonTamper.runwayDamage || 0) === 0
        && (tamperFleet.ammoPct ?? 100) === 100,
        `dayRunway=${hendersonDay.runwayDamage} daySpeed=${dayFleet.speedMode} tamperRunway=${hendersonTamper.runwayDamage} tamperAmmo=${tamperFleet.ammoPct}`);
      // 戦略海戦（encounter）では任務を付与しない。旧任務・砲撃記録も残さない
      const bsEncounterSurf = freshBattle();
      bsEncounterSurf.encounter = { fleetIds: [], baseIds: [] };
      bsEncounterSurf.fleets.find((f) => f.id === 'jp_3rd_vanguard')
        .aiSurfaceMission = { kind: 'bombard', targetId: 'guadalcanal', lastBombardTurn: 1 };
      bsEncounterSurf.fleets.find((f) => f.id === 'jp_3rd_vanguard')
        .aiLastBombard = { turn: 1, targetId: 'guadalcanal' };
      runDelegatedJp(bsEncounterSurf, 2);
      check('水上任務AI: 戦略海戦では任務付与しない',
        bsEncounterSurf.fleets.filter((f) => f.owner === 'JP')
          .every((f) => !f.aiSurfaceMission && !f.aiLastBombard),
        `missions=${JSON.stringify(bsEncounterSurf.fleets.filter((f) => f.aiSurfaceMission).map((f) => f.id))}`);
      // 監査回帰: 同夜に別艦隊が砲撃済みの目標は再砲撃しない
      // （砲撃艦隊が任務を外れても記録が残る）。
      const bsSameNight = freshBattle();
      const sameNightFleet = bsSameNight.fleets.find((f) => f.id === 'jp_3rd_vanguard');
      const hendersonSameNight = bsSameNight.bases.find((b) => b.id === 'guadalcanal');
      sameNightFleet.lat = hendersonSameNight.lat + 0.15;
      sameNightFleet.lon = hendersonSameNight.lon;
      bsSameNight.fleets.find((f) => f.id === 'jp_2nd_fleet')
        .aiLastBombard = { turn: 14, targetId: 'guadalcanal' };
      runDelegatedJp(bsSameNight, 14);
      check('水上任務AI監査: 同夜に砲撃済みの目標を別艦隊が再砲撃しない',
        (hendersonSameNight.runwayDamage || 0) === 0
        && (sameNightFleet.ammoPct ?? 100) === 100
        && sameNightFleet.aiSurfaceMission?.kind !== 'bombard',
        `runway=${hendersonSameNight.runwayDamage} ammo=${sameNightFleet.ammoPct} mission=${JSON.stringify(sameNightFleet.aiSurfaceMission)}`);
      // 監査回帰: 弾薬35〜49%の保持艦隊は砲撃任務を占有しない
      const bsAmmoHolder = freshBattle();
      const ammoHolderFleet = bsAmmoHolder.fleets.find((f) => f.id === 'jp_3rd_vanguard');
      ammoHolderFleet.ammoPct = 46;
      ammoHolderFleet.aiSurfaceMission = { kind: 'bombard',
        targetId: 'guadalcanal', lastBombardTurn: 0 };
      runDelegatedJp(bsAmmoHolder, 2);
      check('水上任務AI監査: 弾薬不足の保持艦隊は砲撃任務を占有しない',
        ammoHolderFleet.aiSurfaceMission?.kind !== 'bombard',
        `mission=${JSON.stringify(ammoHolderFleet.aiSurfaceMission)}`);
      // 監査回帰: 委任時の砲撃ログは実プレイヤー視点で出す
      // （自軍艦隊名が出て、敵視点マスクにならない）。
      const bsViewerMask = freshBattle();
      const viewerFleet = bsViewerMask.fleets.find((f) => f.id === 'jp_3rd_vanguard');
      const hendersonViewer = bsViewerMask.bases.find((b) => b.id === 'guadalcanal');
      viewerFleet.lat = hendersonViewer.lat + 0.15;
      viewerFleet.lon = hendersonViewer.lon;
      bsViewerMask.currentTurn = 14;
      bsViewerMask.playerSide = 'US';
      const viewerRes = globalThis.SolomonTacticalAI.runEnemyAI(bsViewerMask,
        api.getTurnInfo(14, 72, bsViewerMask),
        { delegatedOwners: ['JP'], delegatedPlayerSide: 'JP' });
      bsViewerMask.playerSide = 'JP';
      check('水上任務AI監査: 委任時の砲撃ログは実プレイヤー視点で出す',
        (viewerRes.logs || []).some((l) => l.includes(viewerFleet.name)
          && l.includes('艦砲射撃')),
        `logs=${JSON.stringify(viewerRes.logs)}`);
      // AI戦力発揮第3段階（2026-12-29）: 航続距離を意識した攻撃配分。
      // ラバウル標準編隊は九九艦爆420nmで頭打ちだが、ヘンダーソン
      // （約565nm）へは陸攻＋増槽長距離護衛の零戦だけで届く。
      const bsLong = freshBattle();
      const rabaulTempo = bsLong.bases.find((b) => b.id === 'rabaul');
      const hendersonLong = bsLong.bases.find((b) => b.id === 'guadalcanal');
      const airApiLong = globalThis.SolomonAircraft;
      const rabaulCap = airApiLong.getStrikeCapability('base', rabaulTempo,
        { bombType: 'gp' }, bsLong.factions);
      const rabaulLaunch = airApiLong.launchAirMission('base', rabaulTempo, 'strike',
        hendersonLong.lat, hendersonLong.lon, null, 'day', null,
        { bombType: 'gp', baseTargetMode: 'airfield' }, bsLong.factions,
        hendersonLong.short, hendersonLong.id);
      check('長距離配分: ラバウル陸攻が増槽護衛付きでヘンダーソンへ届く',
        rabaulCap.maxRangeNm === 420 && rabaulCap.longRangeNm > 565
        && rabaulLaunch.ok && rabaulLaunch.flight.longRange === true
        && rabaulLaunch.flight.escortExtended === true
        && rabaulLaunch.flight.escortPowerMul === 0.8
        && (rabaulLaunch.flight.squadrons.betty_11 || 0) >= 12
        && (rabaulLaunch.flight.squadrons.zero_21 || 0) > 0
        && !(rabaulLaunch.flight.squadrons.val_11 > 0),
        `cap=${rabaulCap.maxRangeNm}/${rabaulCap.longRangeNm} res=${JSON.stringify(rabaulLaunch.flight?.squadrons)} reason=${rabaulLaunch.reason || ''}`);
      // エスピリトゥサントB-17は護衛F4F（420nm）が届かず無護衛長距離攻撃になる。
      const bsB17 = freshBattle();
      const espirituLong = bsB17.bases.find((b) => b.id === 'espiritu_santo');
      const hendersonB17 = bsB17.bases.find((b) => b.id === 'guadalcanal');
      const b17Launch = airApiLong.launchAirMission('base', espirituLong, 'strike',
        hendersonB17.lat, hendersonB17.lon, null, 'day', null,
        { bombType: 'gp', baseTargetMode: 'airfield' }, bsB17.factions,
        hendersonB17.short, hendersonB17.id);
      check('長距離配分: B-17は護衛なしで長距離攻撃できる',
        b17Launch.ok && b17Launch.flight.longRange === true
        && (b17Launch.flight.squadrons.b17_e || 0) >= 4
        && !(b17Launch.flight.squadrons.f4f_4 > 0),
        `res=${JSON.stringify(b17Launch.flight?.squadrons)} reason=${b17Launch.reason || ''}`);
      // 近距離目標では従来の標準編隊（短航続機・護衛込み）を維持する。
      const bsNear = freshBattle();
      const rabaulNear = bsNear.bases.find((b) => b.id === 'rabaul');
      const buinNear = bsNear.bases.find((b) => b.id === 'buin_shortland');
      const nearLaunch = airApiLong.launchAirMission('base', rabaulNear, 'strike',
        buinNear.lat, buinNear.lon, null, 'day', null,
        { bombType: 'gp', baseTargetMode: 'airfield' }, bsNear.factions,
        buinNear.short, buinNear.id);
      check('長距離配分: 近距離目標では標準編隊を維持する',
        nearLaunch.ok && !nearLaunch.flight.longRange
        && (nearLaunch.flight.squadrons.val_11 || 0) > 0,
        `res=${JSON.stringify(nearLaunch.flight?.squadrons)} reason=${nearLaunch.reason || ''}`);
      // 届く攻撃機が無ければ従来どおり発進できない（長距離でも上限あり）。
      const bsTooFar = freshBattle();
      const rabaulFar = bsTooFar.bases.find((b) => b.id === 'rabaul');
      const farLaunch = airApiLong.launchAirMission('base', rabaulFar, 'strike',
        -20, 170, null, 'day', null, { bombType: 'gp' }, bsTooFar.factions, '遠方', null);
      check('長距離配分: 届く機種が無い目標へは発進できない',
        !farLaunch.ok && farLaunch.reason.includes('行動半径'),
        `reason=${farLaunch.reason || ''}`);
      // 監査回帰（2026-12-29）: 護衛が律速する編隊でも標準半径へ増槽延伸を
      // 混ぜない。陸攻＋零戦だけなら標準半径は零戦の素の550nmで、
      // 565nm先は長距離編隊（燃料増・対抗力低下・AIゲート対象）になる。
      const bsEscortLimit = freshBattle();
      const rabaulEscort = bsEscortLimit.bases.find((b) => b.id === 'rabaul');
      const hendersonEscort = bsEscortLimit.bases.find((b) => b.id === 'guadalcanal');
      rabaulEscort.airUnits = { betty_11: 12, zero_21: 12 };
      const escortCap = airApiLong.getStrikeCapability('base', rabaulEscort,
        { bombType: 'gp' }, bsEscortLimit.factions);
      const escortLaunch = airApiLong.launchAirMission('base', rabaulEscort, 'strike',
        hendersonEscort.lat, hendersonEscort.lon, null, 'day', null,
        { bombType: 'gp', baseTargetMode: 'airfield' }, bsEscortLimit.factions,
        hendersonEscort.short, hendersonEscort.id);
      check('長距離配分監査: 護衛律速でも標準半径に増槽延伸を混ぜない',
        escortCap.maxRangeNm === 550 && escortCap.longRangeNm > 565
        && escortLaunch.ok && escortLaunch.flight.longRange === true
        && escortLaunch.flight.escortExtended === true
        && escortLaunch.flight.escortPowerMul === 0.8
        && escortLaunch.summary.includes('増槽護衛'),
        `cap=${escortCap.maxRangeNm}/${escortCap.longRangeNm} res=${JSON.stringify(escortLaunch.flight?.squadrons)} summary=${escortLaunch.summary || ''} reason=${escortLaunch.reason || ''}`);
      // 監査回帰: 雷装先読みでは航続が短く測れる（AIゲート・常設命令用）。
      // 実発進へ先読み指定を渡しても現在の兵装で測る。
      const bsTorp = freshBattle();
      const rabaulTorp = bsTorp.bases.find((b) => b.id === 'rabaul');
      rabaulTorp.airUnits = { betty_11: 12, zero_21: 12 };
      const torpCap = airApiLong.getStrikeCapability('base', rabaulTorp,
        { bombType: 'ap', torpedoMode: 'torpedo', targetRangeNm: 565 },
        bsTorp.factions);
      check('長距離配分監査: 雷装先読みは航続短縮込みで編隊を測る',
        torpCap.strikeCount > 0 && torpCap.maxRangeNm >= 565
        && torpCap.maxRangeNm < escortCap.longRangeNm,
        `torpCap=${torpCap.maxRangeNm} strike=${torpCap.strikeCount}`);
      // AI戦力発揮第4段階（2026-12-29）: 離脱・中止判断の拡張。
      // 中破2隻を護衛付きで分離帰投させ、本隊は作戦を続ける。
      const bsDetach = freshBattle();
      const detachFleet = bsDetach.fleets.find((f) => f.id === 'jp_3rd_vanguard');
      const detachAliveBefore = detachFleet.ships.filter((sh) => !sh.sunk).length;
      detachFleet.ships.filter((sh) => !sh.sunk).slice(0, 2)
        .forEach((sh) => { if (sh.parts?.[0]) sh.parts[0].hp = 0; });
      runDelegatedJp(bsDetach, 2);
      const detachedFleet = bsDetach.fleets.find((f) => f.aiRetreatOrder === true);
      const mainMediumLeft = detachFleet.ships.filter((sh) => !sh.sunk
        && globalThis.SolomonShips.getShipEffectiveStats(sh).severity >= 2).length;
      check('離脱判断: 中破艦を分離帰投させ本隊は残る',
        Boolean(detachedFleet) && mainMediumLeft === 0
        && detachFleet.ships.filter((sh) => !sh.sunk).length >= 2
        && detachAliveBefore > detachFleet.ships.filter((sh) => !sh.sunk).length
        && detachedFleet.speedMode === 'max',
        `detached=${detachedFleet?.id} mainMedium=${mainMediumLeft} speed=${detachedFleet?.speedMode}`);
      // 監査回帰（第4段階）: 未接触（ゴースト）状態の敵分離は観測者へ
      // 漏らさない。分派にゴーストが複製されず、本隊推定隻数も変わらない。
      const bsGhost = freshBattle();
      const ghostFleet = bsGhost.fleets.find((f) => f.id === 'jp_3rd_vanguard');
      ghostFleet.intel = { US: { visible: false, everSpotted: true, lastTurn: 1,
        lastLat: ghostFleet.lat + 0.1, lastLon: ghostFleet.lon + 0.1,
        detailLevel: 3, estimatedCount: 10, estimatedSizeBand: '大',
        posEstimated: true, posErrBearingDeg: 45, posErrNm: 8 } };
      ghostFleet.knownBy = { US: true };
      const ghostSplit = globalThis.SolomonShips.splitFleet(ghostFleet, [0], bsGhost);
      check('離脱判断監査: ゴースト状態の分離は観測者へ漏れない',
        ghostSplit.ok && !ghostSplit.newFleet.intel?.US?.everSpotted
        && ghostFleet.intel.US.estimatedCount === 10,
        `detIntel=${JSON.stringify(ghostSplit.newFleet?.intel?.US)} mainEst=${ghostFleet.intel.US.estimatedCount}`);
      // 大破艦隊はeco固定でなく最大船速で帰投する。
      const bsFastRetreat = freshBattle();
      const fastFleet = bsFastRetreat.fleets.find((f) => f.id === 'jp_cruiser_div6');
      fastFleet.ships.forEach((sh) => (sh.parts || []).forEach((pt) => { pt.hp = 0; }));
      runDelegatedJp(bsFastRetreat, 2);
      check('離脱判断: 大破艦隊は最大船速で帰投する',
        fastFleet.speedMode === 'max' && (fastFleet.waypoints?.length || 0) > 0,
        `speed=${fastFleet.speedMode} wp=${JSON.stringify(fastFleet.waypoints)}`);
      // 攻撃隊が枯渇した空母は推定航空圏の深部から昼間に退く。
      const bsCvRetreat = freshBattle();
      const ryujoFleet = bsCvRetreat.fleets.find((f) => f.id === 'jp_ryujo_det');
      const hendersonCv = bsCvRetreat.bases.find((b) => b.id === 'guadalcanal');
      ryujoFleet.ships.forEach((sh) => { if (sh.airUnits) sh.airUnits = {}; });
      if (ryujoFleet.airUnits) ryujoFleet.airUnits = {};
      // 偵察で推定駐機40機を確認済みの状態にする（推定航空圧の前提）
      hendersonCv.intel = { JP: { everInspected: true, lastTurn: 1, estAirTurn: 1,
        observedTurn: 1, estAirCount: 40, estAirbaseLv: 2, detailLevel: 2,
        confirmedAirKeys: ['sbd_3'] } };
      const ryujoDistBefore = api.calcNauticalMiles(
        ryujoFleet.lat, ryujoFleet.lon, hendersonCv.lat, hendersonCv.lon);
      runDelegatedJp(bsCvRetreat, 2);
      const ryujoWp = ryujoFleet.waypoints?.[ryujoFleet.waypoints.length - 1];
      check('離脱判断: 攻撃隊枯渇の空母は推定航空圏深部から退く',
        ryujoFleet.speedMode === 'max' && Boolean(ryujoWp)
        && api.calcNauticalMiles(ryujoWp[0], ryujoWp[1],
          hendersonCv.lat, hendersonCv.lon) > ryujoDistBefore,
        `speed=${ryujoFleet.speedMode} dist=${Math.round(ryujoDistBefore)} wp=${JSON.stringify(ryujoWp)}`);
      // AI戦力発揮第5段階（2026-12-29）: 威力・テンポ較正。
      // 滑走路復旧は大拠点でも毎時4ptが上限（夜間砲撃の被害が
      // 1時間未満で消えない）。
      const bsRunway = freshBattle();
      const hendersonRw = bsRunway.bases.find((b) => b.id === 'guadalcanal');
      hendersonRw.runwayDamage = 55; hendersonRw.cement = 999;
      api.processHourlyBaseRepairs(bsRunway.bases, 'JP', bsRunway.factions);
      check('テンポ較正: 滑走路復旧は毎時4ptが上限',
        hendersonRw.runwayDamage >= 51 && hendersonRw.runwayDamage < 55,
        `rw=${hendersonRw.runwayDamage}`);
      // 空母の出撃枠は搭載機の約4割強（大型空母2隻編成で48機超）。
      const bsSortie = freshBattle();
      const jpCvFleet = bsSortie.fleets.filter((f) => f.owner === 'JP' && f.type === 'CV')
        .sort((a, b) => (b.ships?.length || 0) - (a.ships?.length || 0))[0];
      const sortieCap = globalThis.SolomonAircraft.getStrikeCapability(
        'fleet', jpCvFleet, { bombType: 'gp' }, bsSortie.factions);
      check('テンポ較正: 空母の1波出撃枠が48機を超える',
        sortieCap.strikeCount > 48, `strike=${sortieCap.strikeCount} fleet=${jpCvFleet.id}`);
      // 長距離基地攻撃は目標が艦隊でも12時間間隔（往復8時間級は1日1回）。
      const bsLongInt = freshBattle();
      const rabaulTempo2 = bsLongInt.bases.find((b) => b.id === 'rabaul');
      rabaulTempo2.aiLastLongBaseStrikeTurn = 2;
      runDelegatedJp(bsLongInt, 3);
      const rabaulTempo2Flights = (bsLongInt.airFlights || [])
        .filter((fl) => fl.originId === 'rabaul' && fl.longRange);
      check('テンポ較正: 長距離基地攻撃は12時間間隔',
        rabaulTempo2Flights.length === 0, `flights=${rabaulTempo2Flights.length}`);
      // 監査2026-12-29: 直掩留保は飛行中護衛込みの総数基準（第2波で
      // 直掩分まで護衛へ転用しない）。戦闘機54・飛行中護衛24・留保率0.38
      // なら留保21・護衛可能は残30-21=9機。
      const bsCapAlloc = freshBattle();
      const rabaulCapAudit = bsCapAlloc.bases.find((b) => b.id === 'rabaul');
      rabaulCapAudit.airUnits = { zero_52: 30 };
      rabaulCapAudit.ordnanceState = { mode: 'bomb', rearmTurnsLeft: 0, capRatio: 0.38 };
      const capAllocAudit = globalThis.SolomonAircraft.getCapAndEscortAllocation('base', rabaulCapAudit, 24);
      check('テンポ監査: 直掩留保は飛行中護衛込み総数基準',
        capAllocAudit.capReserved === 21 && capAllocAudit.escortAvail === 9,
        `reserved=${capAllocAudit.capReserved} avail=${capAllocAudit.escortAvail}`);
      // 再監査2027-01-01: NaN・非オブジェクトの直掩配分率は初期値へ戻り、
      // 留保・護衛数がNaN化しない。範囲外は0〜1へ丸める。
      rabaulCapAudit.ordnanceState = { mode: 'bomb', rearmTurnsLeft: 0, capRatio: NaN };
      const capNanAudit = globalThis.SolomonAircraft.getCapAndEscortAllocation('base', rabaulCapAudit, 0);
      rabaulCapAudit.ordnanceState = 'broken';
      const capBrokenAudit = globalThis.SolomonAircraft.getCapAndEscortAllocation('base', rabaulCapAudit, 0);
      rabaulCapAudit.ordnanceState = { mode: 'bomb', rearmTurnsLeft: 0, capRatio: 1.7 };
      const capOverAudit = globalThis.SolomonAircraft.getCapAndEscortAllocation('base', rabaulCapAudit, 0);
      check('直掩再監査: NaN・破損・範囲外の配分率を正規化する',
        Number.isFinite(capNanAudit.capReserved) && Number.isFinite(capNanAudit.escortAvail)
        && Number.isFinite(capBrokenAudit.capReserved)
        && capOverAudit.capRatio === 1 && capOverAudit.escortAvail === 0,
        JSON.stringify({ nan: capNanAudit, broken: capBrokenAudit, over: capOverAudit }));
      // 監査2026-12-29: 戦略側で復旧済みの被害分（フロア）は二重復旧せず、
      // 新規被害分だけ直す。小被害のセメント消費も実修理量に連動する。
      const bsFloor = freshBattle();
      const hendersonFloor = bsFloor.bases.find((b) => b.id === 'guadalcanal');
      hendersonFloor.runwayDamage = 55; hendersonFloor.cement = 999;
      api.processHourlyBaseRepairs(bsFloor.bases, 'JP', bsFloor.factions,
        { hourStamp: 10, damageFloors: { guadalcanal: 55 } });
      const floorHeld = hendersonFloor.runwayDamage === 55 && hendersonFloor.cement === 999;
      hendersonFloor.runwayDamage = 58;
      api.processHourlyBaseRepairs(bsFloor.bases, 'JP', bsFloor.factions,
        { hourStamp: 11, damageFloors: { guadalcanal: 55 } });
      check('テンポ監査: 復旧フロアで二重復旧せず新規被害分だけ直す',
        floorHeld && hendersonFloor.runwayDamage === 55
        && hendersonFloor.cement === 999 - 5 && hendersonFloor.lastBaseRepairHour === 11,
        `rw=${hendersonFloor.runwayDamage} cement=${hendersonFloor.cement}`);
      // 監査2026-12-29: 発進刻印は手動・常設命令・AI共通（nowHour一元化）。
      const bsStamp = freshBattle();
      const rabaulStamp = bsStamp.bases.find((b) => b.id === 'rabaul');
      const hendersonStamp = bsStamp.bases.find((b) => b.id === 'guadalcanal');
      const stampLaunch = globalThis.SolomonAircraft.launchAirMission('base', rabaulStamp,
        'strike', hendersonStamp.lat, hendersonStamp.lon, null, 'day', null,
        { bombType: 'gp', baseTargetMode: 'airfield', nowHour: 7 }, bsStamp.factions,
        hendersonStamp.short, hendersonStamp.id);
      check('テンポ監査: 発進刻印が経路共通で刻まれる',
        stampLaunch.ok && rabaulStamp.aiLastStrikeTurn === 7
        && rabaulStamp.aiLastBaseStrikeTurn === 7
        && (!stampLaunch.flight.longRange || rabaulStamp.aiLastLongBaseStrikeTurn === 7),
        `ok=${stampLaunch.ok} stamp=${rabaulStamp.aiLastStrikeTurn}/${rabaulStamp.aiLastLongBaseStrikeTurn}`);
      // 航空機・地上部隊損失: ヘンダーソン駐機全滅と地上1,250名減で米側損失点が付く。
      const bsLoss = freshBattle();
      const hendersonBase = bsLoss.bases.find((b) => b.id === 'guadalcanal');
      hendersonBase.airUnits = {};
      hendersonBase.groundUnits[0].manpower -= 1250;
      const lossOutcome = api.evaluateScenarioOutcome(bsLoss);
      check('UIショート判定: 航空機・地上部隊損失が損失点になる',
        lossOutcome.stats.US.airLostCount === 36 && lossOutcome.stats.US.airLossPts > 0
        && lossOutcome.stats.US.groundLostMen === 1250 && lossOutcome.stats.US.groundLossPts === 8.3,
        `us=${JSON.stringify(lossOutcome.stats.US)}`);
      // 監査回帰: 史実再現（龍驤・駆逐艦・輸送船沈没、千歳・神通級とエンタープライズ大破、揚陸なし）は戦術的敗北に着地する。
      const bsHist = freshBattle();
      const auditRoleOf = (sh) => globalThis.SolomonShips.SHIP_CLASSES[sh.classKey]?.role;
      const auditJpShips = bsHist.fleets.filter((f) => f.owner === 'JP').flatMap((f) => f.ships);
      const auditUsShips = bsHist.fleets.filter((f) => f.owner === 'US').flatMap((f) => f.ships);
      const auditSinkName = (ships, name) => { const sh = ships.find((x) => x.name === name); if (sh) sh.sunk = true; return sh; };
      const auditHeavyName = (ships, name) => { const sh = ships.find((x) => x.name === name); if (sh) (sh.parts || []).forEach((pt) => { pt.hp = 0; }); return sh; };
      auditSinkName(auditJpShips, '龍驤'); auditSinkName(auditJpShips, '睦月'); auditSinkName(auditJpShips, '金龍丸');
      auditHeavyName(auditJpShips, '千歳'); auditHeavyName(auditJpShips, '神通'); auditHeavyName(auditUsShips, 'エンタープライズ');
      const histOutcome = api.evaluateScenarioOutcome(bsHist);
      check('UIショート判定監査: 史実再現は戦術的敗北に着地する',
        histOutcome.playerDiff <= -55 && histOutcome.playerDiff > -140 && histOutcome.verdict.includes('戦術的敗北'),
        `diff=${histOutcome.playerDiff} ${histOutcome.verdict}`);
      // 監査回帰: 大破艦は戦域離脱しても損失点が消えない。
      const bsWd = freshBattle();
      const wdFleet = bsWd.fleets.find((f) => f.owner === 'US' && f.ships.some((sh) => auditRoleOf(sh) === 'CV'));
      const wdCv = wdFleet.ships.find((sh) => auditRoleOf(sh) === 'CV');
      (wdCv.parts || []).forEach((pt) => { pt.hp = 0; });
      bsWd.fleets = bsWd.fleets.filter((f) => f !== wdFleet);
      bsWd.withdrawnFleets = [...(bsWd.withdrawnFleets || []), wdFleet];
      const wdOutcome = api.evaluateScenarioOutcome(bsWd);
      check('UIショート判定監査: 大破離脱艦の損失点は消えない',
        wdOutcome.stats.US.shipLossPts >= 54, `usShipLoss=${wdOutcome.stats.US.shipLossPts}`);
      // 監査回帰: 境界ちょうど-55で表示差と判定が一致する（浮動小数点対策）。
      const bsEdge = freshBattle();
      bsEdge.bases.forEach((b) => { b.airUnits = {}; b.airRepairQueue = []; });
      bsEdge.fleets.forEach((f) => f.ships.forEach((sh) => { sh.airUnits = {}; sh.airRepairQueue = []; }));
      const edgeOutcome = api.evaluateScenarioOutcome(bsEdge);
      check('UIショート判定監査: 指数は小数1桁で有限',
        Number.isFinite(edgeOutcome.playerDiff) && Math.round(edgeOutcome.playerDiff * 10) / 10 === edgeOutcome.playerDiff,
        `diff=${edgeOutcome.playerDiff}`);
      api.createBattleState({ eraYear: 1942, eraMonth: 8, playerSide: 'JP', bases: savedBasesForOutcome });
      const bsEncounter = newBattle();
      bsEncounter.encounter = { sideAOwners: ['JP'], sideBOwners: ['US'] };
      const encounterOutcome = api.evaluateScenarioOutcome(bsEncounter);
      check('UI海戦判定: 戦略海戦ではソロモン拠点点が判定へ漏れない',
        encounterOutcome.axisNet === 0 && encounterOutcome.alliesNet === 0
        && encounterOutcome.hasTheaterBases === false,
        `enc=${encounterOutcome.axisNet}/${encounterOutcome.alliesNet}`);
      const shipApi2 = globalThis.SolomonShips;
      check('UI改装名: 対空改装は年代中立の第一段階・第二段階表記',
        shipApi2.REFIT_PRESETS.aa_1943.label === '対空兵装強化（第一段階）'
        && shipApi2.REFIT_PRESETS.aa_1944.label === '対空機銃増設（第二段階）'
        && shipApi2.REFIT_PRESETS.aa_1943.minYear === 1943
        && shipApi2.REFIT_PRESETS.aa_1944.minYear === 1944);
      const transitionSrc = fs.readFileSync(path.join(root, 'game/tactical-transition.js'), 'utf8');
      check('UI委任粒度: 委任解決は指揮経路と同じT2〜T72の71回進行',
        transitionSrc.includes('for (let h = 2; h <= TACTICAL_MAX_TURN; h++)')
        && transitionSrc.includes('firstHour: h === 2'));

      // 戦術画面の洋上給油UI・航空常設命令UI（実経路）
      bs = newBattle();
      const cvFleet = bs.fleets.find((f) => f.owner === 'JP' && f.type === 'CV');
      cvFleet.radioSilence = false;
      cvFleet.fuel = Math.max(0, (cvFleet.maxFuel || 1000) - 200);
      const oilerFleet = JSON.parse(JSON.stringify(bs.fleets.find((f) => f.owner === 'JP' && f.id !== cvFleet.id && f.type !== 'SS')));
      oilerFleet.id = 'ui_oiler_fleet'; oilerFleet.name = '給油部隊'; oilerFleet.short = '給油部隊';
      oilerFleet.lat = cvFleet.lat + 0.1; oilerFleet.lon = cvFleet.lon + 0.1;
      oilerFleet.cargoLoad = { heavyOil: 500 }; oilerFleet.troopLoad = [];
      delete oilerFleet.dockedBaseId; delete cvFleet.dockedBaseId;
      bs.fleets.push(oilerFleet);
      await bootTactical(bs);
      const cvHtml = selectTac('fleet', cvFleet.id);
      const fuelBefore = Number((cvHtml.match(/燃料: <b>(\d+)\//) || [])[1]);
      const refuelBtn = document.querySelectorAll('[data-rendezvous-refuel]')[0];
      if (refuelBtn) refuelBtn.click();
      const fuelAfter = Number((tacDetail().match(/燃料: <b>(\d+)\//) || [])[1]);
      check('UI戦術洋上給油: 45nm以内の友軍給油部隊から給油受領できる',
        cvHtml.includes('data-rendezvous-refuel=') && Boolean(refuelBtn)
        && Number.isFinite(fuelBefore) && fuelAfter > fuelBefore
        && fuelAfter - fuelBefore <= Math.ceil((cvFleet.maxFuel || 1000) * 0.25),
        `fuel ${fuelBefore}->${fuelAfter}`);
      const soHtml = tacDetail();
      const missionBtn = document.querySelectorAll('[data-so-mission]').find((el) => el.dataset.soMission === 'fleetStrike');
      if (missionBtn) missionBtn.click();
      const soSetBtn = document.querySelectorAll('[data-so-set]')[0];
      if (soSetBtn) soSetBtn.click();
      check('UI戦術常設命令: 艦隊詳細から設定でき現在命令が表示される',
        soHtml.includes('data-so-set=') && Boolean(missionBtn) && Boolean(soSetBtn)
        && tacDetail().includes('現在: 敵艦隊攻撃'),
        tacDetail().slice(0, 200));
      const soClearBtn = document.querySelectorAll('[data-so-clear]')[0];
      if (soClearBtn) soClearBtn.click();
      check('UI戦術常設命令: 解除できる',
        Boolean(soClearBtn) && !tacDetail().includes('現在: 敵艦隊攻撃'));
    }
  } catch (e) { check('UI戦術', false, e.stack); }
  globalThis.SolomonMap.drawMap = realTacDraw;
  globalThis.SolomonStrategicMap.drawStrategicMap = realDraw;


  console.log('[ui] セーブ圧縮保存: 実経路');
  let realConfirmDialog = null;
  try {
    const cui = globalThis.SolomonCommonUI;
    // 圧縮セーブ: カードはヘッダだけで描画され、読込で再開できる
    const st = newState();
    st.currentTurn = 7;
    domStub.resetDom('strategic.html');
    localStorage.clear(); sessionStorage.clear();
    setCryptoStub(true);
    localStorage.setItem('pacificwar_dev_passphrase', 'test-dummy');
    localStorage.setItem('pacificwar_start_consent_version', '2027-01-02-1');
    const saveRes = await cui.saveStoredPayload('pacificwar_strategic_save', 'strategic-save',
      api.exportStrategicSaveData(st),
      { scenarioTitle: st.scenarioTitle, playerSide: 'JP', currentTurn: 7, eraYear: 1935, ownFleetCount: 3, ownBaseCount: 10, baseCount: EXPECTED_BASE_COUNT });
    runApp('ui/strategic-app.js');
    await tick(); await tick();
    $('tab-menu-load').click();
    await tick(); await tick();
    const cardHtml = $('load-slot-container').innerHTML;
    check('UI圧縮セーブ: ヘッダ情報でカードが描画される（解凍なし）',
      saveRes.ok && saveRes.compression === 'gzip' && cardHtml.includes('第7ターン') && cardHtml.includes('10拠点'),
      cardHtml.slice(0, 200));
    $('load-slot-container').querySelectorAll('[data-load-slot]')[0].click();
    for (let i = 0; i < 2000 && !$('strat-log').innerHTML.includes('再開しました'); i++) await new Promise((r) => setTimeout(r, 5));
    check('UI圧縮セーブ: 圧縮セーブから再開できる',
      $('start-screen').classList.contains('hidden') && $('strat-log').innerHTML.includes('再開しました'),
      $('strat-log').innerHTML.slice(0, 200));
    // 手動セーブ押下で圧縮保存され、手動枠が封筒になる
    // 差し替えた confirmDialog は finally で必ず元へ戻す（後続セクションへ漏らさない）
    realConfirmDialog = globalThis.confirmDialog;
    globalThis.confirmDialog = async () => true;
    $('btn-save-strat').click();
    for (let i = 0; i < 2000 && !$('strat-log').innerHTML.includes('保存しました'); i++) await new Promise((r) => setTimeout(r, 5));
    const manualHeader = cui.parseStoredHeader(cui.storageGet('pacificwar_strategic_save'));
    check('UI圧縮セーブ: 手動セーブが圧縮封筒で保存される',
      Boolean(manualHeader) && manualHeader.compression === 'gzip' && manualHeader.meta.baseCount === EXPECTED_BASE_COUNT,
      JSON.stringify(manualHeader));
    // 圧縮ハンドオフで戦術画面が起動する
    const bs = api.createBattleState({ eraYear: 1942, eraMonth: 8, playerSide: 'JP', currentTurn: 1, bases: api.bases });
    domStub.resetDom('index.html');
    localStorage.clear(); sessionStorage.clear();
    await cui.saveStoredPayload('pacificwar_tactical_handoff', 'tactical-handoff',
      JSON.stringify(api.exportBattleState(bs)), {});
    runApp('ui/tactical-app.js');
    for (let i = 0; i < 2000 && $('detail-meta').innerHTML.length <= 100; i++) await new Promise((r) => setTimeout(r, 5));
    check('UI圧縮ハンドオフ: 圧縮ハンドオフから戦術画面が起動する',
      $('detail-meta').innerHTML.length > 100 && !$('btn-mode-waypoint').disabled);
  } catch (e) { check('UIセーブ圧縮保存', false, e.stack); }
  finally {
    if (realConfirmDialog) globalThis.confirmDialog = realConfirmDialog;
  }


  console.log('[ui] 鉄道工事見積もり・自動配分隘路・後退渋滞（残課題6後半）');
  try {
    const hist = globalThis.SolomonHistorical, ground = globalThis.SolomonGround;
    const transport = globalThis.SolomonStrategicTransport;
    // 静的: 表示側が見積もりAPIを使い、費用式をUIへ重複させない
    const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    const modalSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    const tacSrc = fs.readFileSync(path.join(root, 'ui/tactical-app.js'), 'utf8');
    const battleSrc = fs.readFileSync(path.join(root, 'ui/tactical-battle.js'), 'utf8');
    check('UI工事: 確認・ボタンが見積もりAPI経由で費用式を重複させない',
      appSrc.includes('railwayConstructionQuote') && appSrc.includes('baseExpansionQuote')
      && appSrc.includes('railwayRepairQuote') && !appSrc.includes('180+')
      && modalSrc.includes('facilityConstructionQuote') && modalSrc.includes('depositSurveyQuote')
      && !modalSrc.includes('needCement = Math.round((def.cost')
      && tacSrc.includes('landMarchQuote') && battleSrc.includes('landMarchQuote'));

    // 鉄道工事: 候補見積もり＝実行消費・工期、資材不足は理由つき
    {
      const st = newState(); hist.ensureHistoricalSystems(st);
      const tokyo = st.bases.find((b) => b.id === 'tokyo');
      const cands = hist.railwayConstructionCandidates(st, 'tokyo');
      check('鉄道工事: 全候補に費用・工期見積もりが付く',
        cands.length > 0 && cands.every((c) => c.quote && c.quote.cost.cement > 0 && c.quote.cost.iron > 0
          && c.quote.cost.materialEquivalent === c.quote.cost.cement + c.quote.cost.iron && c.quote.days >= 60),
        JSON.stringify(cands[0]?.quote));
      tokyo.cement = 0;
      const short = hist.railwayConstructionCandidates(st, 'tokyo')[0];
      check('鉄道工事: 資材不足は必要量・現在量・不足分つきで不可になる',
        !short.quote.ok && /セメント不足（必要\d+・現在0・あと\d+）/.test(short.quote.blockers.join('／')),
        short.quote.blockers.join('／'));
      tokyo.cement = 99999; tokyo.iron = 99999;
      const q = hist.railwayConstructionQuote(st, 'tokyo', short.kind, short.railwayId || short.targetBaseId);
      const before = { c: tokyo.cement, i: tokyo.iron,
        m: st.historical.mobilization.JP.manpower, sk: st.historical.mobilization.JP.skilled };
      const r = hist.startRailwayConstruction(st, 'tokyo', short.kind, short.railwayId || short.targetBaseId);
      check('鉄道工事: 見積もりと実行の消費・工期が一致する',
        r.ok && r.job.daysLeft === q.days && r.job.cost.cement === q.cost.cement && r.job.cost.iron === q.cost.iron
        && before.c - tokyo.cement === q.cost.cement && before.i - tokyo.iron === q.cost.iron
        && before.m - st.historical.mobilization.JP.manpower === q.cost.manpower
        && before.sk - st.historical.mobilization.JP.skilled === q.cost.skilled,
        JSON.stringify({ q: q.cost, job: r.job?.cost }));
      // 復旧見積もり: 通常はrate、優先指定時のみpriorityRate（実処理と一致）
      const lr = tokyo.landRoutes[0];
      st.historical.railways[lr.railwayId].condition = 30;
      const rq = hist.railwayRepairQuote(st, 'tokyo', lr.railwayId);
      hist.setRailwayRepairPriority(st, lr.railwayId);
      const rqPri = hist.railwayRepairQuote(st, 'tokyo', lr.railwayId);
      check('鉄道復旧: 回復ターン数と毎ターン資材が実処理定数と一致する',
        rq.turns === Math.ceil(70 / hist.RAIL_REPAIR.rate) && rq.rate === hist.RAIL_REPAIR.rate
        && rqPri.turns === Math.ceil(70 / hist.RAIL_REPAIR.priorityRate)
        && rqPri.rate === hist.RAIL_REPAIR.priorityRate
        && rq.costPerTurn.cement === hist.RAIL_REPAIR.cementPerTurn
        && rq.totalCost.cement === rq.costPerTurn.cement * rq.turns,
        JSON.stringify({ rq, rqPri }));
      // 拡張・施設見積もり
      const eq = api.baseExpansionQuote(st, tokyo, 'airfield');
      const fq = api.facilityConstructionQuote(st, tokyo, 'steelWorks', 'JP');
      check('工事同種: 拡張・施設にも費用・労働力・工期見積もりが付く',
        eq.cost.cement > 0 && eq.days >= 45 && fq.cost.manpower > 0 && fq.days >= 24
        && fq.cost.materialEquivalent === fq.cost.cement + fq.cost.iron,
        JSON.stringify({ eq: eq.cost, fq: fq.cost }));
      tokyo.cement = 0;
      const fqShort = api.facilityConstructionQuote(st, tokyo, 'steelWorks', 'JP');
      check('工事同種: 施設建設の資材不足も理由つきで不可になる',
        !fqShort.ok && /セメント不足/.test(fqShort.blockers.join('／')), fqShort.blockers.join('／'));
    }

    // 自動配分隘路: 場所と不足量が集約報告へ入り、通知は5ターンに1回まで
    {
      const st = newState(); hist.ensureHistoricalSystems(st);
      const rw = hist.allRailwayDefs(st).find((r) => {
        const a = st.bases.find((b) => b.id === r.from), b = st.bases.find((x) => x.id === r.to);
        return a?.owner === 'JP' && b?.owner === 'JP' && (a.industry?.steelWorks || 0) > 0;
      });
      const a = st.bases.find((b) => b.id === rw.from), b = st.bases.find((x) => x.id === rw.to);
      st.bases.forEach((x) => { x.scrapIron = 0; });
      a.scrapIron = 0; b.scrapIron = 5000;
      hist.reserveRailCapacity(st, rw.id, hist.effectiveRailCapacity(st, rw, 'JP'), 'JP');
      transport.processRailwayNetworkDistribution(st);
      const items = transport.collectLogisticsBottlenecks(st);
      const auto = items.find((i) => i.kind === 'railAutoBottleneck');
      check('自動配分隘路: 場所・路線名・不足量つきで集約される',
        Boolean(auto) && auto.shortfall > 0 && /不足/.test(auto.text) && auto.text.includes('―'),
        JSON.stringify(items.slice(0, 2)));
      st.currentTurn = 5;
      const logs1 = []; transport.processLogisticsReport(st, logs1);
      st.currentTurn = 6;
      const logs2 = []; transport.processLogisticsReport(st, logs2);
      check('自動配分隘路: 参謀報告は集約1行で頻度制限される',
        logs1.filter((l) => l.includes('兵站隘路報告')).length === 1
        && logs2.filter((l) => l.includes('兵站隘路報告')).length === 0,
        JSON.stringify({ logs1, logs2 }));
    }

    // 陸路定期輸送の繰越: 隘路区間つきで集約され、即時ログは出ない
    {
      const st = newState(); hist.ensureHistoricalSystems(st);
      const made = transport.createLandConvoyRoute(st, { fromBaseId: 'tokyo', toBaseId: 'sendai', resources: ['iron'], reserveMin: 0 });
      const tokyo = st.bases.find((b) => b.id === 'tokyo'), sendai = st.bases.find((b) => b.id === 'sendai');
      tokyo.iron = 5000; sendai.iron = 0;
      (made.pathInfo.edges || []).forEach((e) => hist.reserveRailCapacity(st, e.railwayId, 99999, 'JP'));
      const logs = [];
      transport.processLandConvoyRoutes(st, logs);
      const lc = st.landConvoys.find((x) => x.id === made.route.id);
      const items = transport.collectLogisticsBottlenecks(st);
      check('陸路繰越: 隘路区間と不足量が記録され即時ログなしで集約される',
        lc.backlog > 0 && Boolean(lc.backlogInfo?.routeName)
        && !logs.some((l) => l.includes('鉄道輸送隘路'))
        && items.some((i) => i.kind === 'railBacklog' && i.text.includes('繰越') && i.text.includes(lc.backlogInfo.routeName)),
        JSON.stringify({ backlog: lc.backlog, info: lc.backlogInfo, logs }));
    }

    // 行軍見積もり＝実行、後退にも渋滞と容量予約
    {
      const st = newState(); hist.ensureHistoricalSystems(st);
      const tokyo = st.bases.find((b) => b.id === 'tokyo');
      const route = tokyo.landRoutes[0];
      tokyo.landRoutes.forEach((lr) => hist.reserveRailCapacity(st, lr.railwayId, 99999, 'JP', st.currentTurn + 1));
      tokyo.groundUnits = [{ id: 'ui_march1', name: '行軍師団', owner: 'JP', category: 'infantry', manpower: 20000, orgPct: 100, equipment: {} }];
      const mq = ground.landMarchQuote(tokyo, route.to, ['ui_march1'], st, 'JP');
      const mr = ground.startLandMarch(tokyo, route.to, ['ui_march1'], st, 'JP');
      check('行軍: 見積もりの渋滞・所要時間が実行と一致する',
        mq.ok && mq.congestion > 1 && mr.ok && mr.congestion === mq.congestion && mr.estHours === mq.estHours
        && Math.abs(tokyo.groundUnits[0].marching.totalNm - mq.totalNm) < 0.001,
        JSON.stringify({ mq: mq.congestion, mr: mr.congestion }));
      // 後退: 敵同居で後退命令→渋滞つき行軍と容量予約
      const st2 = newState(); hist.ensureHistoricalSystems(st2);
      const base2 = st2.bases.find((b) => b.id === 'tokyo');
      base2.landRoutes.forEach((lr) => hist.reserveRailCapacity(st2, lr.railwayId, 99999, 'JP', st2.currentTurn + 1));
      const retreater = { id: 'ui_ret1', name: '後退師団', owner: 'JP', category: 'infantry', manpower: 20000, orgPct: 90, equipment: {}, operationOrder: 'retreat', operationOrderSource: 'player' };
      base2.groundUnits = [retreater,
        { id: 'ui_enemy1', name: '敵師団', owner: 'US', category: 'infantry', manpower: 20000, orgPct: 100, equipment: {} }];
      api.declareWar(st2, 'JP', 'US', []);
      const res = ground.resolveBaseGroundBattle(base2, st2, 'JP', 72);
      check('後退行軍: 前進と同じ渋滞・路線容量予約が適用される',
        Boolean(retreater.marching) && retreater.marching.congestion > 1 && Boolean(retreater.marching.railwayId)
        && res.logs.some((l) => l.includes('後退')),
        JSON.stringify({ marching: retreater.marching, logs: res.logs.slice(0, 4) }));
    }

    // 実画面経路: 拠点詳細に費用・工期・不足理由が出る
    {
      const st = newState(); hist.ensureHistoricalSystems(st); hist.ensureRailways(st);
      const tokyo = st.bases.find((b) => b.id === 'tokyo');
      tokyo.cement = 0;
      const lr = tokyo.landRoutes[0];
      st.historical.railways[lr.railwayId].condition = 30;
      await bootStrategic(st);
      const html = selectStrat('base', 'tokyo');
      check('UI工事ボタン: 鉄道工事に費用・工期・資材不足理由が表示される',
        html.includes('data-rail-build=') && html.includes('資材換算') && html.includes('工期')
        && html.includes('セメント不足') && /data-rail-build="[^"]*" disabled/.test(html),
        html.slice(html.indexOf('data-rail-build'), html.indexOf('data-rail-build') + 300));
      check('UI工事ボタン: 復旧優先に回復見込みと毎ターン資材が表示される',
        html.includes('鉄道復旧優先') && html.includes('ターン') && html.includes('セメント10/鉄鋼5/ターン'),
        html.slice(html.indexOf('data-repair-rail'), html.indexOf('data-repair-rail') + 300));
    }
  } catch (e) { check('UI鉄道工事・隘路・後退渋滞', false, e.stack); }

  // 横画面総点検（2026-12-19）: 駐留部隊カード・合併先明記・todoカード
  try {
    const st = newState(); globalThis.SolomonHistorical.ensureHistoricalSystems(st);
    await bootStrategic(st);
    const html = selectStrat('base', 'osaka');
    const cards = html.split('class="unit-card"').length - 1;
    const titleCount = Number(html.match(/駐留部隊（(\d+)部隊）/)?.[1] || 0);
    check('UI駐留カード: 大阪の駐留部隊が部隊ごとのカードで表示される',
      cards >= 2 && cards === titleCount && html.includes('第4師団（大阪）') && html.includes('第10師団（姫路）'),
      `cards=${cards} title=${titleCount}`);
    check('UI駐留カード: 兵員・装備充足・状態がカード内に分かれて出る',
      /兵員 <b>\d+名<\/b>/.test(html) && html.includes('装備充足 <b>') && html.includes('状態 <b>'));
    check('UI駐留カード: 合併ボタンは兵科ごとの合併先カードだけに出て、供出側には合併先が明記される',
      (html.match(/data-merge-unit=/g) || []).length >= 1
      && (html.match(/data-merge-unit=/g) || []).length < cards && html.includes('合併先：')
      && (html.match(/data-disband-unit=/g) || []).length === cards,
      `merge=${(html.match(/data-merge-unit=/g) || []).length} disband=${(html.match(/data-disband-unit=/g) || []).length}`);
    const todoHtml = $('strat-todo')?.innerHTML || '';
    check('UI参謀報告: todoはカード形式で操作ボタンが付く',
      !todoHtml.includes('data-todo-action=') || todoHtml.includes('class="todo-item"'),
      todoHtml.slice(0, 200));
    const css = fs.readFileSync(path.join(root, 'ui/common.css'), 'utf8');
    check('UI艦艇詳細イラスト注記: flex行で絵を圧迫せず下段全幅に回る',
      css.includes('.ship-silhouette-wrap { margin: 5px 0; display: flex; flex-wrap: wrap;')
      && css.includes('.ship-silhouette-wrap .enc-art-caption { flex-basis: 100%; order: 3; }'));
    check('UI横画面CSS: 右パネル上下分割・セーフエリア・タップ底上げが入っている',
      css.includes('#strat-todo') && css.includes('max-height: 58%')
      && css.includes('env(safe-area-inset-left)') && css.includes('.unit-card-actions .unit-action'));
    check('UI横画面監査CSS: セーフエリアは左右パネルで分離し、フェード末尾と小さい操作対象を底上げする',
      css.includes('#left-panel { padding-left: max(8px, env(safe-area-inset-left)); }')
      && css.includes('#right-panel { padding-right: max(8px, env(safe-area-inset-right)); }')
      && css.includes('.hoi-head-bar, .hoi-extra-bar .chip-row, .wiki-chips { padding-right: 18px;')
      && css.includes('.ship-chip, .route-chip { min-height: 30px;')
      && css.includes('.log-filter-btn { min-height: 30px; }')
      && css.includes('.cat-subtab { min-height: 30px;')
      && css.includes('.mode-btn { min-height: 30px; }')
      && css.includes('.wiki-toc-item { min-height: 30px;'));
    const appSrc = fs.readFileSync(path.join(root, 'ui/strategic-app.js'), 'utf8');
    check('UI倍率: クラスタタップと拠点ジャンプは詳細表示開始倍率以上へ拡大する',
      appSrc.includes('hit.cluster?.length > 1) smap.focusGeo(hit.item.lat, hit.item.lon, smap.DETAIL_SCALE')
      && appSrc.includes('Math.max(smap.DETAIL_SCALE, smap.getView().scale)')
      && appSrc.includes('maxS: smap.MAX_SCALE')
      && !/(DETAIL_SCALE|MAX_SCALE|MIN_SCALE) \|\|/.test(appSrc));
    // 横画面残課題2〜6＋実機指摘（2026-12-19）: バッジ・主要操作前倒し・パネル内部表示・rAF合流
    const stratHtml = fs.readFileSync(path.join(root, 'strategic.html'), 'utf8');
    check('UI横画面残課題: 警告はバッジ表示で交戦ボタンは右側に固定される',
      stratHtml.includes('id="tech-badge"') && stratHtml.includes('id="faction-badge"')
      && stratHtml.indexOf('class="header-right"') < stratHtml.indexOf('id="btn-open-tactical"')
      && stratHtml.indexOf('id="btn-open-tactical"') < stratHtml.indexOf('id="fullscreen-btn"')
      && css.includes('.hdr-badge'));
    check('UI実機指摘: 保存ボタンは折り返さず、右パネル見出しは省略されない',
      css.includes('#btn-save-strat { white-space: nowrap; flex-shrink: 0; }')
      && css.includes('.panel-title > span, .panel-heading > span { overflow: visible;'));
    const tokyoHtml = selectStrat('base', 'tokyo');
    check('UI横画面残課題: 拠点の主要操作が駐留一覧より前にあり、建設・編成は後ろに分かれる',
      tokyoHtml.indexOf('class="base-primary-actions"') >= 0
      && tokyoHtml.indexOf('class="base-primary-actions"') < tokyoHtml.indexOf('駐留部隊（')
      && tokyoHtml.indexOf('id="btn-ground-move"') < tokyoHtml.indexOf('駐留部隊（')
      && tokyoHtml.indexOf('class="base-secondary-actions"') > tokyoHtml.indexOf('駐留部隊（'),
      tokyoHtml.slice(0, 400));
    check('UI実機指摘: 拠点情報は項目ごとの行に分かれ、施設チップは2列グリッドになる',
      tokyoHtml.includes('class="base-detail-title"') && tokyoHtml.includes('class="base-facts"')
      && tokyoHtml.includes('<span>航空</span>') && tokyoHtml.includes('<span>港湾</span>')
      && tokyoHtml.includes('class="ind-badge-row"') && css.includes('.ind-badge-row { display: grid;'));
    {
      const el = document.createElement('canvas');
      el.getBoundingClientRect = () => ({ left: 0, top: 0 });
      let view = { scale: 2, offsetX: 0, offsetY: 0 }, moveCalls = 0;
      globalThis.SolomonCommonUI.attachPanZoom(el, {
        getView: () => view,
        setView: (scale, offsetX, offsetY) => { view = { scale, offsetX, offsetY }; }
      }, { minS: 1, maxS: 48, getSize: () => ({ w: 441, h: 359 }),
        onMoveUpdate: () => { moveCalls++; }, onUpdate: () => { moveCalls += 100; } });
      el._listeners.touchstart[0]({ touches: [{ clientX: 100, clientY: 100 }] });
      for (let i = 1; i <= 5; i++) el._listeners.touchmove[0]({ touches: [{ clientX: 100 + i * 10, clientY: 100 }] });
      const beforeFrame = moveCalls;
      await tick();
      check('UI横画面残課題: パン再描画はrAFへ合流し、表示位置だけ即時更新される',
        beforeFrame === 0 && moveCalls === 1 && view.offsetX === 50,
        `before=${beforeFrame} calls=${moveCalls} offsetX=${view.offsetX}`);
    }
    const modalsSrc = fs.readFileSync(path.join(root, 'ui/strategic-modals.js'), 'utf8');
    const staffTodoSrc = fs.readFileSync(path.join(root, 'ui/strategic-staff-todo.js'), 'utf8');
    check('UI横画面監査: 外交バッジは保留中判断も数え、外交操作後はtodo・バッジを更新する',
      staffTodoSrc.includes('heldDecisions') && staffTodoSrc.includes('decisionCount = pendingCount + heldCount')
      && (modalsSrc.match(/renderFactionModal\(ctxObj\); ctxObj\.updateAll/g) || []).length >= 5);
    check('UI横画面監査: バッジは絶対配置でボタン幅が変わらず、stickyは見出しの下に収まる',
      css.includes('.hdr-badge { position: absolute;')
      && css.includes('.cat-sticky-nav { position: sticky; top: 50px;'));
    // 実機指摘 2026-12-21: 主要操作の入れ子スクローラがスワイプを吸い、左パネルが横にも揺れた
    check('UI実機指摘: 主要操作は入れ子スクローラでなく、左右パネルは縦スクロールのみ',
      !/\.base-primary-actions \{[^}]*position: sticky/.test(css)
      && !/\.base-primary-actions \{[^}]*overflow-y: auto/.test(css)
      && css.includes('.side-panel { background: #0a1929;')
      && /\.side-panel \{[^}]*overflow-x: hidden; overflow-y: auto;[^}]*touch-action: pan-y;/.test(css)
      && /#strat-todo \{[^}]*overflow-x: hidden;[^}]*touch-action: pan-y;/.test(css)
      && /#strat-log \{[^}]*overflow-x: hidden;[^}]*touch-action: pan-y;/.test(css)
      && css.includes('.res-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }'));
    const anzanHtml = selectStrat('base', 'anzan');
    check('UI横画面監査: 主要操作が空の同盟拠点では空の追随バーを出さない',
      !anzanHtml.includes('class="base-primary-actions"'), anzanHtml.slice(0, 300));
    check('UI横画面監査: 海戦判断ボタン・参謀報告の文面が実態と年代に合う',
      stratHtml.includes('海戦判断なし') && stratHtml.includes('<span>参謀報告</span>')
      && !stratHtml.includes('大本営・統合参謀報告') && appSrc.includes("'海戦判断'"));
  } catch (e) { check('UI横画面総点検', false, e.stack); }


  console.log('[ui] 一般公開前確認: ロング限定化・真珠湾・ソロモン回帰（2027-01-02）');
  try {
    const cards = () => $('scenario-list-container').querySelectorAll('[data-sc-id]');
    const card = (id) => cards().find((el) => el.dataset.scId === id);
    const dialog = () => document.querySelector('.game-dialog');
    const clickDialog = async (idx) => {
      const btn = dialog()?.querySelectorAll('[data-dialog-index]')
        .find((el) => el.dataset.dialogIndex === String(idx));
      if (btn) btn.click();
      await tick(); await tick();
      return Boolean(btn);
    };

    // 注意ウィンドウ: 未同意では表示され開始できず、チェック後に進める
    await bootStrategic(null, { unlocked: false, consent: false });
    const consentModal = $('start-consent-modal');
    const consentInitiallyBlocked = consentModal
      && !consentModal.classList.contains('hidden')
      && $('start-screen').inert
      && $('btn-start-new-game').disabled
      && $('btn-start-consent-agree').disabled
      && consentModal.textContent.includes('開発途中')
      && consentModal.textContent.includes('横画面')
      && consentModal.textContent.includes('セーブデータ')
      && consentModal.textContent.includes('真珠湾攻撃')
      && consentModal.textContent.includes('第二次ソロモン海戦');
    $('btn-start-new-game').click();
    await tick();
    const consentStartBlocked = !$('start-screen').classList.contains('hidden')
      && !globalThis.SolomonPearlHarborUI?.isOpen();
    const consentCheckbox = $('start-consent-checkbox');
    consentCheckbox.checked = true;
    consentCheckbox.onchange();
    const consentAgreeEnabled = !$('btn-start-consent-agree').disabled;
    $('btn-start-consent-agree').click();
    const consentSavedAndHidden = consentModal.classList.contains('hidden')
      && !$('start-screen').inert
      && !$('btn-start-new-game').disabled
      && localStorage.getItem('pacificwar_start_consent_version') === '2027-01-02-1';
    check('公開前: 注意ウィンドウは同意チェック前は開始できず同意後に保存して閉じる',
      consentInitiallyBlocked && consentStartBlocked && consentAgreeEnabled && consentSavedAndHidden,
      `${consentInitiallyBlocked}/${consentStartBlocked}/${consentAgreeEnabled}/${consentSavedAndHidden}`);
    // 同意済みでは再表示しない
    await bootStrategic(null, { unlocked: false });
    check('公開前: 同意済みでは注意ウィンドウを再表示しない',
      $('start-consent-modal').classList.contains('hidden')
      && !$('btn-start-new-game').disabled
      && !$('start-screen').inert);

    // 遊び方誘導: 真珠湾開始時に表示され、やめるで戻り、次回非表示を付けて開始すると保存される
    await bootStrategic(null, { unlocked: false, guide: false });
    $('btn-start-new-game').click();
    await tick(); await tick();
    const guideModal = $('scenario-guide-modal');
    const pearlGuideShown = guideModal && !guideModal.classList.contains('hidden')
      && $('scenario-guide-title').textContent.includes('真珠湾攻撃の遊び方')
      && guideModal.textContent.includes('まず甲標的')
      && guideModal.textContent.includes('勝ち方')
      && guideModal.textContent.includes('次回からこの案内を表示しない')
      && $('start-screen').inert
      && !globalThis.SolomonPearlHarborUI?.isOpen();
    $('btn-scenario-guide-cancel').click();
    await tick();
    const pearlGuideCancelled = guideModal.classList.contains('hidden')
      && !$('start-screen').inert
      && !globalThis.SolomonPearlHarborUI?.isOpen()
      && !localStorage.getItem('pacificwar_scenario_guide_hidden_short_1941_12_07_pearl_harbor');
    $('btn-start-new-game').click();
    await tick(); await tick();
    $('scenario-guide-hide-checkbox').checked = true;
    $('btn-scenario-guide-start').click();
    await tick(); await tick(); await tick();
    check('公開前: 真珠湾開始時に遊び方誘導が出て、やめるで戻り、次回非表示付き開始で保存される',
      pearlGuideShown && pearlGuideCancelled
      && guideModal.classList.contains('hidden')
      && globalThis.SolomonPearlHarborUI?.isOpen()
      && localStorage.getItem('pacificwar_scenario_guide_hidden_short_1941_12_07_pearl_harbor') === '2027-01-02-1',
      `${pearlGuideShown}/${pearlGuideCancelled}`);
    globalThis.SolomonPearlHarborUI?.close?.();
    // 遊び方誘導: ソロモンは別の文面で出て、真珠湾の非表示保存に引きずられない
    await bootStrategic(null, { unlocked: false, guide: false,
      preset: { pacificwar_scenario_guide_hidden_short_1941_12_07_pearl_harbor: '2027-01-02-1' } });
    card('short_1942_08_24').click();
    $('btn-start-new-game').click();
    await tick(); await tick();
    const solomonGuideShown = !$('scenario-guide-modal').classList.contains('hidden')
      && $('scenario-guide-title').textContent.includes('第二次ソロモン海戦の遊び方')
      && $('scenario-guide-modal').textContent.includes('まず索敵')
      && $('scenario-guide-modal').textContent.includes('ヘンダーソン飛行場');
    $('btn-scenario-guide-cancel').click();
    await tick();
    check('公開前: ソロモン開始時にも専用の遊び方誘導が出る',
      solomonGuideShown && $('scenario-guide-modal').classList.contains('hidden'));
    // 遊び方誘導: 非表示保存済みでは出ずにそのまま始まる
    await bootStrategic(null, { unlocked: false });
    $('btn-start-new-game').click();
    await tick(); await tick(); await tick();
    check('公開前: 遊び方誘導を非表示保存済みでは出ずに開始する',
      $('scenario-guide-modal').classList.contains('hidden')
      && globalThis.SolomonPearlHarborUI?.isOpen());
    globalThis.SolomonPearlHarborUI?.close?.();

    // 未解錠: ショート2枚・初期選択真珠湾・担当/難易度非表示・副題
    await bootStrategic(null, { unlocked: false });
    check('公開前: 未解錠では真珠湾・ソロモンの2枚だけが出て真珠湾が初期選択',
      cards().map((el) => el.dataset.scId).join(',')
        === 'short_1941_12_07_pearl_harbor,short_1942_08_24'
      && card('short_1941_12_07_pearl_harbor').getAttribute('aria-checked') === 'true'
      && card('short_1941_12_07_pearl_harbor').getAttribute('tabindex') === '0'
      && card('short_1942_08_24').getAttribute('aria-checked') === 'false'
      && card('short_1942_08_24').getAttribute('tabindex') === '-1'
      && $('scenario-list-container').getAttribute('role') === 'radiogroup'
      && $('nation-box').style.display === 'none'
      && $('difficulty-box').style.display === 'none'
      && $('start-sub').textContent.includes('公開中：真珠湾攻撃・第二次ソロモン海戦'));
    // カードのキーボード選択（矢印/Home/End/Enter/Space＋フォーカス復帰）
    card('short_1941_12_07_pearl_harbor').focus();
    card('short_1941_12_07_pearl_harbor').dispatch('keydown', { key: 'ArrowRight' });
    const arrowMoved = card('short_1942_08_24').getAttribute('aria-checked') === 'true'
      && document.activeElement?.dataset?.scId === 'short_1942_08_24';
    card('short_1942_08_24').dispatch('keydown', { key: 'Home' });
    const homeMoved = card('short_1941_12_07_pearl_harbor').getAttribute('aria-checked') === 'true'
      && document.activeElement?.dataset?.scId === 'short_1941_12_07_pearl_harbor';
    card('short_1941_12_07_pearl_harbor').dispatch('keydown', { key: 'End' });
    const endMoved = card('short_1942_08_24').getAttribute('aria-checked') === 'true'
      && document.activeElement?.dataset?.scId === 'short_1942_08_24';
    card('short_1941_12_07_pearl_harbor').dispatch('keydown', { key: 'Enter' });
    const enterSelected = card('short_1941_12_07_pearl_harbor').getAttribute('aria-checked') === 'true'
      && document.activeElement?.dataset?.scId === 'short_1941_12_07_pearl_harbor';
    card('short_1942_08_24').dispatch('keydown', { key: ' ' });
    check('公開前: シナリオカードを矢印/Home/End/Enter/Spaceで選択できフォーカスが戻る',
      arrowMoved && homeMoved && endMoved && enterSelected
      && card('short_1942_08_24').getAttribute('aria-checked') === 'true'
      && document.activeElement?.dataset?.scId === 'short_1942_08_24',
      `${arrowMoved}/${homeMoved}/${endMoved}/${enterSelected}`);
    // 選択状態を細工してロング系にしても開始できない（二重ガード）
    card('short_1941_12_07_pearl_harbor').click();
    const pearlDef = world.STRATEGIC_SCENARIOS
      .find((sc) => sc.id === 'short_1941_12_07_pearl_harbor');
    pearlDef.kind = 'long';
    $('btn-start-new-game').click();
    await tick(); await tick(); await tick();
    const longBlocked = Boolean(dialog())
      && dialog().textContent.includes('開発中のため、現在は開始できません')
      && !globalThis.SolomonPearlHarborUI.isOpen()
      && !$('start-screen').classList.contains('hidden');
    await clickDialog(0);
    pearlDef.kind = 'short';
    check('公開前: 未解錠でロング系IDに細工しても開始せず通知する', longBlocked);

    // 解錠: 4枚・担当/難易度表示・1935初期選択
    await bootStrategic(null);
    check('公開前: 解錠では4枚が出て担当国家・難易度が表示され1935が初期選択',
      cards().length === 4
      && card('long_1935_01_01').getAttribute('aria-checked') === 'true'
      && $('nation-box').style.display !== 'none'
      && $('difficulty-box').style.display !== 'none'
      && $('start-sub').textContent.includes('1935〜1948'));
    // フラグメント照合成功: 保存＋フラグメント除去＋解錠
    await bootStrategic(null, { unlocked: false, cryptoValid: true, hash: '#dev=test-dummy' });
    check('公開前: フラグメント照合成功で保存されURLから除去されて解錠する',
      cards().length === 4
      && localStorage.getItem('pacificwar_dev_passphrase') === 'test-dummy'
      && globalThis.location.hash === '');
    // フラグメント照合失敗: 未解錠＋除去
    await bootStrategic(null, { unlocked: false, hash: '#dev=wrong-value' });
    check('公開前: フラグメント照合失敗では未解錠のままURLから除去される',
      cards().length === 2 && globalThis.location.hash === ''
      && !localStorage.getItem('pacificwar_dev_passphrase'));
    // #dev=off: 保存削除＋未解錠
    await bootStrategic(null, { unlocked: false, cryptoValid: true, hash: '#dev=off',
      preset: { pacificwar_dev_passphrase: 'test-dummy' } });
    check('公開前: #dev=offで保存が消えて未解錠に戻る',
      cards().length === 2 && globalThis.location.hash === ''
      && !localStorage.getItem('pacificwar_dev_passphrase'));
    // crypto.subtle無し: 保存があっても未解錠、ショートは選べる
    await bootStrategic(null, { unlocked: false, noSubtle: true,
      preset: { pacificwar_dev_passphrase: 'test-dummy' } });
    check('公開前: crypto.subtleが無い環境では未解錠のままショートを選べる',
      cards().length === 2
      && card('short_1941_12_07_pearl_harbor').getAttribute('aria-checked') === 'true');

    // 未解錠の戦略セーブ: 再開不可（無効化＋文面）、削除は確認後に可能
    await bootStrategic(newState(), { unlocked: false });
    $('tab-menu-load').click();
    const lockedLoadBtn = $('load-slot-container').querySelectorAll('[data-load-slot]')[0];
    const lockedDeleteBtn = $('load-slot-container').querySelectorAll('[data-delete-slot]')[0];
    const lockedSaveShown = Boolean(lockedLoadBtn) && lockedLoadBtn.disabled
      && $('load-slot-container').innerHTML
        .includes('開発中のため現在は再開できません（データは保持されています）')
      && Boolean(lockedDeleteBtn) && !lockedDeleteBtn.disabled;
    lockedDeleteBtn.click();
    await tick(); await tick();
    const deleteConfirmFocus = document.activeElement?.dataset?.dialogIndex === '1';
    await clickDialog(1); // キャンセル
    const saveKeptAfterCancel = Boolean(localStorage.getItem('pacificwar_strategic_save'));
    $('load-slot-container').querySelectorAll('[data-delete-slot]')[0].click();
    await tick(); await tick();
    await clickDialog(0); // 実行
    check('公開前: 未解錠では戦略セーブ再開が無効化され削除だけ確認後にできる',
      lockedSaveShown && deleteConfirmFocus && saveKeptAfterCancel
      && !localStorage.getItem('pacificwar_strategic_save'),
      `${lockedSaveShown}/${deleteConfirmFocus}/${saveKeptAfterCancel}`);

    // ロング海戦の途中保存: 未解錠では再開ボタンを出さず、破棄は確認付き
    await bootStrategic(null, { unlocked: false, preset: {
      pacificwar_tactical_handoff: '{}', pacificwar_strategic_backup: '{}' } });
    const resumeHidden = $('btn-resume-tactical').style.display === 'none'
      && $('btn-discard-tactical').style.display === 'block';
    $('btn-discard-tactical').click();
    await tick(); await tick();
    const discardConfirmFocus = document.activeElement?.dataset?.dialogIndex === '1';
    await clickDialog(1);
    const midKept = Boolean(localStorage.getItem('pacificwar_tactical_handoff'))
      && Boolean(localStorage.getItem('pacificwar_strategic_backup'));
    $('btn-discard-tactical').click();
    await tick(); await tick();
    await clickDialog(0);
    check('公開前: ロング途中保存は未解錠で再開を出さず破棄は確認後に消える',
      resumeHidden && discardConfirmFocus && midKept
      && !localStorage.getItem('pacificwar_tactical_handoff')
      && !localStorage.getItem('pacificwar_strategic_backup')
      && $('btn-discard-tactical').style.display === 'none');

    // ソロモン途中保存のみ: 再開は出る。新規開始は確認でキャンセルできる
    await bootStrategic(null, { unlocked: false, preset: {
      pacificwar_tactical_handoff: '{}' } });
    const solomonResumeShown = $('btn-resume-tactical').style.display === 'block';
    card('short_1942_08_24').click();
    globalThis.location.href = '';
    $('btn-start-new-game').click();
    await tick(); await tick();
    const solomonConfirm = Boolean(dialog())
      && dialog().textContent.includes('保存された戦闘があります')
      && document.activeElement?.dataset?.dialogIndex === '1';
    await clickDialog(1);
    check('公開前: ソロモン新規開始は既存途中保存があると確認しキャンセルで保持する',
      solomonResumeShown && solomonConfirm
      && Boolean(localStorage.getItem('pacificwar_tactical_handoff'))
      && !String(globalThis.location.href).includes('index.html'));

    // ソロモン開始のsessionStorage失敗: 理由を表示して遷移しない
    await bootStrategic(null, { unlocked: false });
    card('short_1942_08_24').click();
    globalThis.location.href = '';
    const realSessionSet = sessionStorage.setItem;
    sessionStorage.setItem = () => { throw new Error('quota'); };
    $('btn-start-new-game').click();
    await tick(); await tick();
    const sessionFailShown = Boolean(dialog())
      && dialog().textContent.includes('ソロモン海戦を開始できませんでした')
      && dialog().textContent.includes('保存できませんでした')
      && !String(globalThis.location.href).includes('index.html');
    await clickDialog(0);
    sessionStorage.setItem = realSessionSet;
    check('公開前: ソロモン開始で保存に失敗したら理由を表示して遷移しない',
      sessionFailShown);

    // 戦術帰還: 未解錠では適用せず結果・バックアップを保持する
    await bootStrategic(null, { unlocked: false, preset: {
      pacificwar_tactical_result: '{"keep":1}',
      pacificwar_strategic_backup: '{"keep":2}' } });
    await tick(); await tick();
    check('公開前: 未解錠では戦術帰還を適用せずスタート画面と保持データを残す',
      !$('start-screen').classList.contains('hidden')
      && localStorage.getItem('pacificwar_tactical_result') === '{"keep":1}'
      && localStorage.getItem('pacificwar_strategic_backup') === '{"keep":2}'
      && cards().length === 2);

    // 真珠湾: 破損セーブ通知・小隊0表示なし・結果モーダル背後inert
    await bootStrategic(null, { unlocked: false, preset: {
      pacificwar_pearl_harbor_save: '{broken' } });
    $('btn-start-new-game').click();
    await tick(); await tick(); await tick();
    const phUi2 = globalThis.SolomonPearlHarborUI;
    const corruptNoticed = phUi2.isOpen()
      && $('pearl-harbor-screen').textContent
        .includes('データを読み込めなかったため、最初から開始しました');
    const phState2 = phUi2.getState();
    const firstUnit = phState2.units[0];
    firstUnit.flights = [9, 0, 0]; firstUnit.damaged = 0;
    document.querySelectorAll('[data-ph-unit]')
      .find((el) => el.dataset.phUnit === firstUnit.id)?.click();
    const squadronTrimmed = $('ph-unit-detail').textContent.includes('小隊 9')
      && !$('ph-unit-detail').textContent.includes('9+0');
    firstUnit.flights = [0, 0];
    document.querySelectorAll('[data-ph-unit]')
      .find((el) => el.dataset.phUnit === firstUnit.id)?.click();
    const squadronOmitted = !$('ph-unit-detail').textContent.includes('小隊')
      && !$('ph-unit-detail').textContent.includes('（）');
    phState2.finished = true;
    document.querySelectorAll('[data-ph-unit]')
      .find((el) => el.dataset.phUnit === firstUnit.id)?.click();
    $('ph-result-open')?.click();
    const phRoot = $('pearl-harbor-screen'), phModal = $('ph-result-modal');
    const behindInert = phUi2.isResultModalOpen()
      && [...phRoot.children].filter((el) => el !== phModal).every((el) => el.inert)
      && !phModal.inert;
    $('ph-result-close').click();
    const behindRestored = !phUi2.isResultModalOpen()
      && [...phRoot.children].filter((el) => el !== phModal).every((el) => !el.inert);
    phUi2.close();
    check('公開前真珠湾: 破損セーブ通知・小隊0除去/省略・結果モーダル背後inertと復元',
      corruptNoticed && squadronTrimmed && squadronOmitted
      && behindInert && behindRestored,
      `${corruptNoticed}/${squadronTrimmed}/${squadronOmitted}/${behindInert}/${behindRestored} children=${[...phRoot.children].map((el) => `${el.id || el.className}:${Boolean(el.inert)}`).join(',')}`);

    // ソロモン: 陸地回避の指定例（3例は衝突ゼロ、ラバウルは残存を検出）
    const bsAvoid = api.createBattleState({ eraYear: 1942, eraMonth: 8,
      playerSide: 'JP', currentTurn: 1, bases: api.bases });
    const avoidCases = [
      ['jp_reinforce', 'taivu_point'], ['jp_2nd_fleet', 'tulagi'],
      ['jp_ryujo_det', 'buin_shortland'], ['jp_3rd_fleet', 'rabaul']
    ].map(([fid, bid]) => {
      const f = bsAvoid.fleets.find((x) => x.id === fid);
      const b = bsAvoid.bases.find((x) => x.id === bid);
      return globalThis.SolomonMap.buildAvoidanceWaypoints(
        [f.lat, f.lon], [b.lat, b.lon], bsAvoid.bases);
    });
    check('公開前ソロモン: 回避経路は指定3例で衝突ゼロ、残る例は衝突として検出される',
      avoidCases.slice(0, 3).every((r) => !r.hasCollision && r.waypoints.length > 0)
      && avoidCases[3].hasCollision && Boolean(avoidCases[3].collisionIsland),
      avoidCases.map((r) => `${r.hasCollision}:${r.collisionIsland}`).join(','));

    // ソロモン: 改竄セーブのターン・陣営・airFlights正規化
    const tampered = api.exportBattleState(bsAvoid);
    tampered.currentTurn = 999.7; tampered.maxTurn = 12.9;
    tampered.playerSide = 'XX';
    tampered.airFlights = [null, [], 'x', 42,
      { id: 'ok-flight', owner: 'JP', aircraft: { zero: 3 } }];
    const imported = api.importBattleState(JSON.stringify(tampered));
    const tampered2 = api.exportBattleState(bsAvoid);
    tampered2.currentTurn = 0; tampered2.maxTurn = -5;
    const imported2 = api.importBattleState(JSON.stringify(tampered2));
    check('公開前ソロモン: 改竄セーブのターン・陣営・飛行隊要素が正規化される',
      imported.maxTurn === 12 && imported.currentTurn === 12
      && imported.playerSide === 'JP'
      && imported.airFlights.length === 1
      && imported2.maxTurn === globalThis.SolomonConstants.TACTICAL_MAX_TURN
      && imported2.currentTurn === 1,
      `${imported.currentTurn}/${imported.maxTurn}/${imported.playerSide}/${imported.airFlights.length}`);

    // ソロモン実画面: 名前エスケープ・モーダルフォーカス・タイトル確認
    const bootTac2 = async (battleState) => {
      domStub.resetDom('index.html');
      localStorage.clear(); sessionStorage.clear();
      localStorage.setItem('pacificwar_tactical_handoff',
        JSON.stringify(api.exportBattleState(battleState)));
      runApp('ui/tactical-app.js');
      await tick(); await tick();
    };
    const bsEsc = api.createBattleState({ eraYear: 1942, eraMonth: 8,
      playerSide: 'JP', currentTurn: 1, bases: api.bases });
    const escFleet = bsEsc.fleets.find((f) => f.owner === 'JP');
    escFleet.short = '<img src=x onerror=alert(1)>';
    escFleet.name = '<svg onload=alert(2)>';
    escFleet.troopLoad = [{ id: 'esc_t1', name: '<b>部隊</b>', owner: 'JP',
      category: 'infantry', manpower: 1000, orgPct: 100, equipment: {} }];
    bsEsc.bases[0].short = '<script>alert(3)</script>';
    await bootTac2(bsEsc);
    const jumpHtml = $('quick-jump-select').innerHTML;
    const jumpSel = $('quick-jump-select');
    jumpSel.value = `fleet:${escFleet.id}`; jumpSel.onchange();
    const detailHtml2 = $('detail-meta').innerHTML;
    $('btn-split-fleet')?.click();
    const splitHtml = $('split-modal-body').innerHTML;
    const splitEscaped = !splitHtml.includes('<b>部隊</b>')
      && splitHtml.includes('&lt;b&gt;部隊&lt;/b&gt;');
    $('close-split-modal')?.click();
    check('公開前ソロモン: 艦隊・拠点・部隊名がinnerHTMLへ生で出ない',
      !jumpHtml.includes('<img') && !jumpHtml.includes('<script>')
      && jumpHtml.includes('&lt;img')
      && !detailHtml2.includes('<img') && splitEscaped,
      `jumpImg=${jumpHtml.includes('<img')} jumpScript=${jumpHtml.includes('<script>')} detailImg=${detailHtml2.includes('<img')} detailTroop=${detailHtml2.includes('<b>部隊</b>')} detailEsc=${detailHtml2.includes('&lt;img')} detail=${detailHtml2.slice(0, 300)}`);

    $('catalog-btn').focus();
    $('catalog-btn').click();
    const catalogParts = [
      $('catalog-modal').classList.contains('open'),
      $('catalog-modal').getAttribute('role') === 'dialog',
      $('catalog-modal').getAttribute('aria-modal') === 'true',
      document.activeElement?.id === 'close-catalog-modal',
      $('main-workspace').inert === true, !$('catalog-modal').inert];
    const catalogOpen = catalogParts.every(Boolean);
    const turnBefore = $('turn-badge').textContent;
    $('next-turn-btn').click();
    const turnHeld = $('turn-badge').textContent === turnBefore;
    document.dispatchEvent({ type: 'keydown', key: 'Tab', shiftKey: false,
      preventDefault() {} });
    const tabInside = $('catalog-modal').contains(document.activeElement);
    document.dispatchEvent({ type: 'keydown', key: 'Tab', shiftKey: true,
      preventDefault() {} });
    const shiftTabInside = $('catalog-modal').contains(document.activeElement);
    document.dispatchEvent({ type: 'keydown', key: 'Escape', preventDefault() {} });
    check('公開前ソロモン: 戦術モーダルは背後inert・Tab循環・Escape・復帰しターンが進まない',
      catalogOpen && turnHeld && tabInside && shiftTabInside
      && !$('catalog-modal').classList.contains('open')
      && !$('main-workspace').inert
      && document.activeElement?.id === 'catalog-btn',
      `${catalogOpen}/${turnHeld}/${tabInside}/${shiftTabInside}/${document.activeElement?.id} parts=${catalogParts.join('/')} focus=${document.activeElement?.id} mainInert=${$('main-workspace').inert}`);

    $('title-menu-btn').click();
    await tick(); await tick();
    const titleConfirm = Boolean(dialog())
      && dialog().textContent.includes('途中保存は削除され')
      && document.activeElement?.dataset?.dialogIndex === '1';
    await clickDialog(1);
    check('公開前ソロモン: タイトルへは確認しキャンセルで途中保存を保持する',
      titleConfirm && Boolean(localStorage.getItem('pacificwar_tactical_handoff')));

    // 判定画面の再戦導線: 保存失敗時は理由を表示し途中保存を消さない
    const bsFinal = api.createBattleState({ eraYear: 1942, eraMonth: 8,
      playerSide: 'JP', currentTurn: 1, bases: api.bases });
    bsFinal.currentTurn = bsFinal.maxTurn;
    await bootTac2(bsFinal);
    const replayBtn = $('btn-outcome-replay');
    const replayShown = Boolean(replayBtn)
      && replayBtn.textContent.includes('もう一度プレイ')
      && $('outcome-modal').classList.contains('open');
    globalThis.location.href = '';
    const realSessionSet2 = sessionStorage.setItem;
    sessionStorage.setItem = () => { throw new Error('quota'); };
    if (replayBtn) replayBtn.click();
    await tick(); await tick();
    await clickDialog(0); // 確認を実行
    const replayFailShown = Boolean(dialog())
      && dialog().textContent.includes('新しい戦闘を開始できませんでした')
      && dialog().textContent.includes('保存できませんでした')
      && Boolean(localStorage.getItem('pacificwar_tactical_handoff'))
      && !String(globalThis.location.href).includes('index.html');
    await clickDialog(0);
    sessionStorage.setItem = realSessionSet2;
    check('公開前ソロモン: 再戦導線は保存失敗時に理由を表示し途中保存を保持する',
      replayShown && replayFailShown, `${replayShown}/${replayFailShown}`);
  } catch (e) { check('公開前確認回帰', false, e.stack); }

  // 内部キー露出: 全描画HTMLに undefined/NaN/[object や生の所有者コード表示が混ざらない
  try {
    const joined = renderedHtml.join('\n');
    check('UI表示: 描画HTMLに undefined・NaN・[object が露出しない',
      !/undefined|NaN|\[object/.test(joined), joined.match(/.{80}(?:undefined|NaN|\[object).{80}/s)?.[0]);
    check('UI表示: 描画HTMLに内部キーそのままの表示（>JP<等）が露出しない',
      !/>(JP|US|UK|NEUTRAL)</.test(joined));
  } catch (e) { check('UI表示: 内部キー露出', false, e.stack); }
};
