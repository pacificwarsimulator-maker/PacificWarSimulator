(function(global) {
  const cui = global.SolomonCommonUI || {};
  const { $, bindAll, openModal, closeModal, isFriendlyOwner, mkSelect, mkFilterBar } = cui;

  let activeTreeTab = 'weapon_naval', activeDoctrineBranch = 'all', selectedTreeNodeKey = null, treeNotice = '', treeScrollLeft = 0, treeScrollTop = 0;
  let activeFactoryTab = 'pool', factoryBaseId = 'tokyo', poolTargetSpec = 'base', poolDonateSide = 'MAN';
  let activeAirFilter = 'all', activeGroundFilter = 'all', activeDockShipFilter = 'all', facilityBaseId = 'tokyo';
  let activeConvoyTab = 'sea';
  const riverDeploySel = {}; // 河川艦艇の配備先選択（classKey -> baseId / 'yard'）

  const SEA_CONVOY_PRESETS = [
    { key: 'custom', label: '【カスタム選択】下のチェックボックスで往路・復路品目を個別指定', out: null, ret: null },
    { key: 'raw_to_jp', label: '資源還送（原油・鉄鉱石・ボーキサイト → 帰路: 弾薬・セメント）', out: ['crudeOil', 'ironOre', 'bauxite'], ret: ['ammo', 'cement'] },
    { key: 'manchu_steel', label: '日満重工業（鉄鉱石・鉄鋼・糧食 → 帰路: 弾薬・セメント・重油）', out: ['ironOre', 'iron', 'food'], ret: ['ammo', 'cement', 'heavyOil'] },
    { key: 'front_supply', label: '前線兵站補給（重油・軽油・航燃・弾薬・糧食・真水）', out: ['heavyOil', 'diesel', 'avgas', 'ammo', 'food', 'water'], ret: [] },
    { key: 'oil_tanker', label: '南方油槽船団（原油・重油 → 帰路: 弾薬・糧食）', out: ['crudeOil', 'heavyOil'], ret: ['ammo', 'food'] },
    { key: 'steel_inputs', label: '製鉄原料還送（鉄鉱石・屑鉄・石炭 → 帰路: 工作機械・弾薬）', out: ['ironOre', 'scrapIron', 'coal'], ret: ['machineTools', 'ammo'] }
  ];

  const cleanLabel = (s) => String(s || '').replace(/^[^\w\u3040-\u30ff\u4e00-\u9faf\[【]+/g, '').trim();

  function resolveActiveBase(bases, sel, presetId, curId, fallback = 'tokyo') {
    if (presetId && bases.some((b) => b.id === presetId)) return presetId;
    if (!presetId && sel?.selectedType === 'base' && bases.some((b) => b.id === sel.selectedId)) return sel.selectedId;
    return bases.some((b) => b.id === curId) ? curId : (bases[0]?.id || fallback);
  }

  function formatEquipmentSummary(eqCargo, airApi = global.SolomonAircraft, groundApi = global.SolomonGround) {
    return [
      ...Object.entries(eqCargo?.aircraft || {}).filter(([, c]) => c > 0).map(([ak, c]) => `${airApi?.AIRCRAFT_TYPES?.[ak]?.short || ak}×${c}機`),
      ...Object.entries(eqCargo?.weapons || {}).filter(([, c]) => c > 0).map(([wk, c]) => `${groundApi?.GROUND_WEAPON_TYPES?.[wk]?.name || '不明な兵器'}×${c}`)
    ].join('・') || '';
  }

  // 拠点詳細に「1ターン（3日）の資源収支」を産出・消費・純増減・備蓄上限つきで表示する
  function formatBaseProductionSummary(base, factions) {
    const api = global.SolomonLogistics;
    if (!base || !api?.getAllResourceTypes) return '';
    const breakdown = api.getBaseResourceBreakdown
      ? api.getBaseResourceBreakdown(base, factions)
      : Object.fromEntries(Object.entries(api.getBaseResourceNetDelta?.(base, factions) || {}).map(([k, net]) => [k, { produced: Math.max(0, net), consumed: Math.max(0, -net), net }]));
    const rows = api.getAllResourceTypes()
      .map((r) => ({ meta: r, ...(breakdown[r.key] || { produced: 0, consumed: 0, net: 0 }) }))
      .filter((row) => row.produced > 0 || row.consumed > 0 || base.maxStock?.[row.meta.key] === 0);
    const tierNote0 = (base.tier || 2) >= 3 ? '<div style="color:#fbbf24;font-size:11px;">小拠点：工業系の固有産出はありません（糧食・真水は人口に応じた少量、人口の多い都市型では地方建材＝セメントも少量。施設産出と備蓄は別）。不足分は輸送か施設工事で賄います。</div>' : '';
    if (!rows.length) return `<div class="prod-summary"><div class="prod-summary-title">1ターンの資源収支（3日）</div>${tierNote0}<div style="color:#8fb7d9;">この拠点では資源の産出・消費がありません。</div></div>`;

    const fmt = (n) => Math.round(n).toLocaleString();
    const rowHtml = rows.map((row) => {
      const stock = Math.round(base[row.meta.key] || 0);
      const cap = Number.isFinite(base.maxStock?.[row.meta.key]) ? Math.round(base.maxStock[row.meta.key]) : null;
      const atCap = cap !== null && stock >= cap;
      const netColor = row.net > 0 ? '#4ade80' : row.net < 0 ? '#f87171' : '#94a3b8';
      const netText = row.net > 0 ? `+${fmt(row.net)}` : row.net < 0 ? fmt(row.net) : '±0';
      const daysText = row.net < 0 && stock > 0 ? `<span class="prod-days">約${Math.max(1, Math.floor(stock / -row.net))}ターン分</span>` : '';
      return `<div class="prod-row">
        <span class="prod-name">${row.meta.icon} ${row.meta.short}</span>
        <span class="prod-flow">${row.produced > 0 ? `<span style="color:#86efac;">産出 +${fmt(row.produced)}</span>` : ''}${row.produced > 0 && row.consumed > 0 ? ' ' : ''}${row.consumed > 0 ? `<span style="color:#fca5a5;">消費 -${fmt(row.consumed)}</span>` : ''}</span>
        <span class="prod-net" style="color:${netColor};">純 ${netText}/ターン</span>
        <span class="prod-stock">備蓄 ${fmt(stock)}${cap !== null ? `/${fmt(cap)}` : ''}${atCap ? ' <span style="color:#fbbf24;">[上限・超過分は廃棄]</span>' : ''}${daysText}</span>
      </div>`;
    }).join('');
    const repairNote = (base.industry?.civilianFactory || 0) > 0 && Object.values(base.industryDamage || {}).some((d) => d > 0)
      ? `<div style="color:#94a3b8;font-size:11px;">民需工場の自動復旧が起きたターンはセメントを${api.AUTO_REPAIR_CEMENT_COST ?? 0}消費します（確率事象のため収支には含みません）。</div>` : '';
    return `<div class="prod-summary"><div class="prod-summary-title">1ターンの資源収支（3日）<span class="prod-summary-note">輸送・作戦消費、工場・造船の生産消費は含みません（部隊・航空隊の維持消費は含みます）</span></div>${tierNote0}${rowHtml}${repairNote}</div>`;
  }

  // === 情報設計「今やるべきこと」 ===
  // 参謀報告欄の上部に常設する優先度つきTODO。ターンごとにログへ流さないため
  // 警告の連発にならず、解消すれば自動で消える。平時に任意性の高い項目
  // （編成・建設）は出さず、放置すると損をする項目だけを拾う。
  // 項目: {id, priority(1=至急/2=重要/3=推奨), title, reason, action, actionLabel, baseId?}
  function buildStaffTodoItems(state) {
    const api = global.SolomonLogistics, hist = global.SolomonHistorical;
    if (!state || !api) return [];
    const side = state.playerSide || 'JP', turn = state.currentTurn || 1;
    const items = [];
    const push = (id, priority, title, reason, action, actionLabel, baseId) =>
      items.push({ id, priority, title, reason, action, actionLabel, ...(baseId ? { baseId } : {}) });

    // 海戦・判断事項（未判断は至急、保留は再検討待ちとして重要）
    const encounters = (state.pendingEncounters || []).filter((e) => e.involvesPlayer).length;
    if (encounters > 0) push('encounter', 1, `海戦が発生しています（${encounters}件）`,
      '指揮／委任を選ぶまで戦況が確定しません。', 'tactical', '海戦へ');
    const decTitle = (id) => hist?.DECISIONS?.[id]?.title || '外交判断';
    const pending = state.historical?.pendingDecisions || [];
    if (pending.length) push('decision-pending', 1, `未判断の外交判断が${pending.length}件あります`,
      `${pending.map(decTitle).join('・')}。期限を過ぎると時機を逸します。`, 'factions', '外交画面へ');
    const held = state.historical?.heldDecisions || [];
    if (held.length) push('decision-held', 2, `保留中の判断が${held.length}件あります`,
      `${held.map(decTitle).join('・')}。外交画面「判断事項」から再検討でき、期限切れで時機逸失になります。`, 'factions', '外交画面へ');

    // 研究枠の空き（放置したターンの進捗は取り戻せないため至急）
    const fState = state.factions?.[side];
    if (fState && api.getMaxResearchSlots) {
      const maxSlots = api.getMaxResearchSlots(fState, side);
      const activeKeys = fState.activeResearchKeys || [];
      const active = activeKeys.length;
      if (active < maxSlots) {
        // 指定可能な候補がなければ警告しない（候補不足時は実効空き分のみ）
        const tabs = (global.SolomonTechTree?.TREE_TABS || []).map((t) => t.key).filter((k) => k !== 'doctrine'); // 戦訓は研究枠を使わない
        const seen = new Set();
        let candidates = 0;
        tabs.forEach((tab) => (api.getTreeNodesByTab?.(side, tab) || []).forEach((n) => {
          if (seen.has(n.key)) return;
          seen.add(n.key);
          const isDoc = n.nodeType === 'doctrine';
          const unlocked = isDoc ? (fState.unlockedDoctrines || []).includes(n.key) : (fState.unlockedTechs || []).includes(n.key);
          if (unlocked || activeKeys.includes(n.key)) return;
          if ((state.eraYear || 1935) < (n.minYear || 0)) return;
          if (api.isNodeLockedByExclusion?.(fState, n)) return;
          const prereqOk = (n.prereq || []).every((pk) => isDoc
            ? (fState.unlockedDoctrines || []).includes(pk) : (fState.unlockedTechs || []).includes(pk));
          if (prereqOk) candidates++;
        }));
        const usableFree = Math.min(maxSlots - active, candidates);
        if (usableFree > 0) push('research-free', 1, `研究枠が${usableFree}枠空いています（使用中${active}/${maxSlots}枠）`,
          '空き枠は研究進捗を生みません。技術・戦訓画面で研究を指定してください。', 'tech', '技術・戦訓へ');
      }
    }

    // 禁輸・貿易契約停止（契約のある相手のみ。無関係な国の禁輸で騒がない）
    const contracts = (state.tradeContracts || []).filter((c) => c.owner === side);
    const embargo = state.historical?.embargo || {};
    const embargoed = [...new Set(contracts.map((c) => c.partner))]
      .map((p) => ({ p, lv: embargo[p] || 0 })).filter((x) => x.lv > 0)
      .sort((a, b) => b.lv - a.lv);
    if (embargoed.length) {
      const worst = embargoed[0].lv;
      push('embargo', worst >= 3 ? 1 : 2,
        `禁輸を受けています（${embargoed.map((x) => `${global.SolomonStrategicWorld?.STRATEGIC_FACTION_PROFILES?.[x.p]?.name || api.ownerLabel?.(x.p) || x.p} Lv${x.lv}`).join('・')}）`,
        worst >= 4 ? '全面禁輸で輸入が停止しています。備蓄の切り崩しと南方の資源確保が急務です。'
          : '輸入量が制限されています。代替供給先と備蓄の持ちを確認してください。',
        'factions', '外交画面へ');
    }
    const suspended = contracts.filter((c) => c.status === 'suspended' && (c.amountPerTurn || 0) > 0);
    if (suspended.length) push('trade-suspended', 2, `貿易契約が${suspended.length}件停止中です`,
      '開戦などで止まった輸入です。収支への影響を外交画面で確認してください。', 'factions', '外交画面へ');

    // 貿易収支: 全国純増減＋有効な輸入契約量（船腹・禁輸の目減り前）の概算で
    // 在庫が尽きるまでのターン数が短い品目だけ警告する（平時の誤警告回避）。
    if (api.getNationalLogisticsSummary) {
      const summary = api.getNationalLogisticsSummary(state);
      const importByKey = {};
      contracts.filter((c) => c.status === 'active').forEach((c) => {
        importByKey[c.resourceKey] = (importByKey[c.resourceKey] || 0) + (c.amountPerTurn || 0);
      });
      const tight = ['crudeOil', 'ironOre', 'bauxite', 'scrapIron', 'coal', 'machineTools']
        .map((k) => {
          const net = (summary.netDelta[k] || 0) + (importByKey[k] || 0);
          const stock = summary.totals[k] || 0;
          return { k, net, runway: net < 0 ? stock / -net : Infinity };
        })
        .filter((x) => x.runway < 40)
        .sort((a, b) => a.runway - b.runway);
      if (tight.length) {
        const worst = tight[0];
        push('trade-balance', worst.runway < 15 ? 1 : 2,
          `輸入込みでも不足する物資があります（${tight.map((x) => `${api.getResourceLabel?.(x.k) || x.k} 約${Math.max(0, Math.floor(x.runway))}ターン分`).join('・')}）`,
          '現在の消費と輸入契約のままでは在庫が尽きます（同盟国を含む全国収支の概算）。輸入増量・消費抑制・代替供給先を検討してください（船腹や禁輸で実到着はさらに細ります）。',
          'factions', '外交画面へ');
      }
      // 原料不足で止まっている工業拠点（国家兵站の既存警告への導線）
      const stopped = summary.shortageBases.filter((sb) => sb.alerts.some((a) => a.ratio <= 0));
      const degraded = summary.shortageBases.filter((sb) => !stopped.includes(sb));
      if (stopped.length) push('industry-stopped', 2, `原料不足で停止中の工業拠点が${stopped.length}件あります`,
        `${stopped.slice(0, 3).map((sb) => sb.baseShort).join('・')}${stopped.length > 3 ? '他' : ''}。国家兵站で不足原料を確認してください。`,
        'logistics', '国家兵站へ');
      else if (degraded.length >= 3) push('industry-degraded', 3, `原料不足で稼働低下中の工業拠点が${degraded.length}件あります`,
        '国家兵站で不足原料と輸送配分を確認してください。', 'logistics', '国家兵站へ');
      // 分布の隘路: 全国では足りていても工業拠点の原料在庫が数ターンで尽きる場合を拾う
      // （輸送が届く前に止まる拠点をT1から見えるようにする。輸送・生産消費は含まない概算）
      if (api.getBaseResourceBreakdown) {
        const shortRunway = [];
        (state.bases || []).filter((b) => b.owner === side
          && Object.values(b.industry || {}).some((lv) => lv > 0)).forEach((b) => {
          Object.entries(api.getBaseResourceBreakdown(b, state.factions) || {}).forEach(([k, row]) => {
            if (row.net < 0 && (b[k] || 0) > 0) {
              const runway = (b[k] || 0) / -row.net;
              if (runway < 8) shortRunway.push({ b, k, runway });
            }
          });
        });
        if (shortRunway.length >= 3) {
          shortRunway.sort((a, b) => a.runway - b.runway);
          const top = shortRunway[0];
          push('industry-distribution', 3,
            `工業拠点の原料在庫が短い拠点があります（${shortRunway.length}件・最短 ${top.b.short} ${api.getResourceLabel?.(top.k) || top.k} 約${Math.floor(top.runway)}ターン分）`,
            '全国収支が足りていても、輸送が届く前に原料切れで止まる拠点があります。定期輸送と輸送配分を確認してください（輸送・生産消費を含まない概算）。',
            'logistics', '国家兵站へ');
        }
      }
    }

    // 前線拠点の補給不足: 交戦中・敵部隊同居の拠点は閾値を緩く、平時の後方は
    // 在庫ゼロのときだけ拾う（初期配備の小拠点を警告だらけにしない）。
    const supplyAlerts = (state.bases || [])
      .filter((b) => b.owner === side)
      .map((b) => {
        const men = (b.groundUnits || []).filter((u) => u.owner === side && !u.marching)
          .reduce((a, u) => a + (u.manpower || 0), 0);
        if (men < 500) return null;
        const front = Boolean(b.groundBattle?.active)
          || (b.groundUnits || []).some((u) => u.owner !== side && !isFriendlyOwner(u.owner, side) && (u.manpower || 0) > 0);
        const ammo = b.ammo || 0, food = b.food || 0;
        const lack = [];
        if (ammo <= 0 || (front && ammo < 500)) lack.push(`弾薬${Math.round(ammo)}`);
        if (food <= 0 || (front && food < 500)) lack.push(`糧食${Math.round(food)}`);
        if (!lack.length) return null;
        return { b, front, lack, critical: ammo <= 0 || food <= 0 || (front && (ammo < 200 || food < 200)) };
      })
      .filter(Boolean)
      .sort((a, b) => (b.critical - a.critical) || (b.front - a.front));
    if (supplyAlerts.length) {
      const top = supplyAlerts[0];
      push('front-supply', top.critical ? 1 : 2,
        `${top.front ? '前線' : '駐留'}拠点の補給が不足しています（${supplyAlerts.length}拠点）`,
        `${supplyAlerts.slice(0, 3).map((x) => `${x.b.short}: ${x.lack.join('・')}`).join(' ／ ')}。定期輸送か船団で弾薬・糧食を送ってください。`,
        'base', `${top.b.short}へ`, top.b.id);
    }

    // 生産キューの空き: 工場は完全停止のときだけ重要、造船は推奨。
    // 編成は平時に任意性が高いため、交戦中のみ推奨として出す。
    const ownBases = (state.bases || []).filter((b) => b.owner === side);
    const factoryBases = ownBases.filter((b) => (b.industry?.militaryFactory || 0) > 0);
    if (factoryBases.length && !(state.factoryQueue || []).some((q) => (q.owner || side) === side)) {
      push('factory-idle', 2, '工場の生産予定が空いています',
        '航空機・陸軍兵器の生産が止まっています。工場・備蓄で発注してください。', 'factory', '工場・備蓄へ');
    }
    if (ownBases.some((b) => b.isDockyard) && !(state.buildQueue || []).some((q) => (q.owner || side) === side)) {
      push('dock-idle', 3, '造船の建造予定が空いています',
        '工廠の船台が遊んでいます。起工するか、改装・修理に回してください。', 'dock', '造船・改装へ');
    }
    // 船腹・鉄道車両の不足（抽象生産で補充する。発注中なら出さない）
    if (hist?.abstractProductionSpec) {
      const shipSpecs = ['merchantCargo', 'merchantTanker'].map((k) => hist.abstractProductionSpec(state, side, k)).filter(Boolean);
      const lowShip = shipSpecs.filter((sp) => (sp.current + sp.queued) / Math.max(1, sp.base) < 0.85);
      if (lowShip.length) push('shipping-low', 2, `船腹が不足しています（${lowShip.map((sp) => `${sp.label}${Math.round(sp.current / 10000)}万トン`).join('・')}）`,
        '商船は造船工廠で船台と鉄鋼を使って建造します。船腹不足は輸入と前線補給を細らせます。', 'dock', '造船・改装へ',
        ownBases.find((b) => b.isDockyard && (b.portLv || 0) >= 4)?.id);
      const railSpecs = ['railLocomotive', 'railWagon'].map((k) => hist.abstractProductionSpec(state, side, k)).filter(Boolean);
      const lowRail = railSpecs.filter((sp) => (sp.current + sp.queued) / Math.max(1, sp.base) < 0.85);
      if (lowRail.length) push('rail-stock-low', 2, `鉄道車両が不足しています（${lowRail.map((sp) => `${sp.label}${Math.round(sp.current)}両`).join('・')}）`,
        '機関車・貨車は軍需工場の「鉄道車両」タブで生産します。車両不足は鉄道輸送容量を圧迫します。', 'factory-rail', '鉄道車両タブへ');
    }
    const atWar = (hist?.FACTIONS || []).some((o) => o !== side && hist.isWarPair?.(side, o, state));
    if (atWar && !(state.facilityQueue || []).some((q) => q.kind === 'unitFormation' && (q.owner || side) === side)) {
      push('formation-idle', 3, '部隊編成が行われていません',
        '交戦中です。損耗補充と前線増強のため、自軍拠点から編成を検討してください。', 'logistics', '国家兵站へ');
    }

    // 開始直後の案内（数ターンで消える）
    if (turn <= 2) push('start-guide', 3, '開始直後の確認順序',
      '外交（貿易・目標）→技術・戦訓（研究枠）→国家兵站（不足物資）の順に確認すると迷いません。詳しくはwikiのチュートリアル1へ。',
      'wiki', 'wikiへ');

    return items.sort((a, b) => a.priority - b.priority);
  }

  const TODO_PRIORITY_LABEL = { 1: '[至急]', 2: '[重要]', 3: '[推奨]' };
  const TODO_PRIORITY_COLOR = { 1: '#f87171', 2: '#fbbf24', 3: '#7dd3fc' };
  function renderStaffTodo(ctxObj) {
    const box = $('strat-todo');
    if (!box) return [];
    const { strategicState, updateAll, setSelection } = ctxObj;
    const items = buildStaffTodoItems(strategicState);
    // ヘッダーバッジ: 研究枠空きと未判断は画面を切り替えなくても気付けるようにする
    const techBtn = $('btn-open-tech'), facBtn = $('btn-open-factions');
    const researchFree = items.some((i) => i.id === 'research-free');
    if (techBtn) {
      const badge = $('tech-badge');
      if (badge) badge.hidden = !researchFree;
      techBtn.classList.toggle('combat-alert', researchFree);
      techBtn.title = researchFree ? '研究枠が空いています' : '';
    }
    const pendingCount = (strategicState.historical?.pendingDecisions || []).length;
    const heldCount = (strategicState.historical?.heldDecisions || []).length;
    const decisionCount = pendingCount + heldCount; // 保留も期限切れで時機を逸するためバッジに含める
    if (facBtn) {
      const badge = $('faction-badge');
      if (badge) { badge.textContent = decisionCount ? String(decisionCount) : ''; badge.hidden = !decisionCount; }
      facBtn.classList.toggle('combat-alert', decisionCount > 0);
      facBtn.title = decisionCount
        ? `外交判断が未判断${pendingCount}件・保留中${heldCount}件あります（保留も期限を過ぎると時機を逸します）` : '';
    }
    if (!items.length) {
      box.innerHTML = '<div style="padding:4px 6px;font-size:10px;color:#4ade80;border-bottom:1px solid #1d4263;">今やるべきこと: なし（参謀報告を確認してください）</div>';
      return items;
    }
    const shown = items; // 上下分割スクロールで到達できるため表示上限は設けない
    const prevScrollTop = box.scrollTop;
    box.innerHTML = `<div style="padding:4px 6px;border-bottom:1px solid #1d4263;">`
      + `<div style="font-size:10.5px;font-weight:bold;color:#ffe58f;">今やるべきこと（${items.length}件）</div>`
      + shown.map((i) => `<div class="todo-item">`
        + `<div class="todo-item-title"><span style="color:${TODO_PRIORITY_COLOR[i.priority]};">${TODO_PRIORITY_LABEL[i.priority]}</span> ${i.title}</div>`
        + `<div class="todo-item-reason">${i.reason}</div>`
        + `<button type="button" class="chip todo-action" data-todo-action="${i.action}"${i.baseId ? ` data-todo-base="${i.baseId}"` : ''}>${i.actionLabel} ▶</button></div>`).join('')
      + '</div>';
    box.scrollTop = prevScrollTop; // 再描画で読んでいる位置を先頭へ戻さない
    bindAll(box, 'data-todo-action', (action, el) => {
      if (action === 'tech') { treeNotice = ''; renderTechModal(ctxObj); }
      else if (action === 'factions') renderFactionModal(ctxObj);
      else if (action === 'factory') renderFactoryAndPoolModal(ctxObj);
      else if (action === 'factory-rail') renderFactoryAndPoolModal(ctxObj, null, 'rail');
      else if (action === 'dock') { if (el?.dataset?.todoBase) setSelection?.('base', el.dataset.todoBase); renderDockModal(ctxObj); }
      else if (action === 'logistics') renderLogisticsSummaryModal(ctxObj);
      else if (action === 'wiki') global.SolomonWiki?.openWiki('tutorial');
      else if (action === 'tactical') {
        const enc = (strategicState.pendingEncounters || [])[0];
        if (enc) openEncounterModal(enc, ctxObj);
      } else if (action === 'base' && el?.dataset?.todoBase) {
        setSelection?.('base', el.dataset.todoBase);
        const b = (strategicState.bases || []).find((x) => x.id === el.dataset.todoBase);
        const smap = global.SolomonStrategicMap, c = $('strat-canvas');
        if (b && smap?.focusGeo) smap.focusGeo(b.lat, b.lon, Math.max(smap.DETAIL_SCALE, smap.getView().scale), c?.clientWidth || 640, c?.clientHeight || 360);
        updateAll?.();
      }
    });
    return items;
  }

  function drawHoiTreeConnectors(nodes) {
    const stageEl = $('hoi-tree-stage'), gridEl = $('hoi-grid-container'), svgEl = $('hoi-svg-connectors');
    if (!stageEl || !gridEl || !svgEl) return;
    const sRect = stageEl.getBoundingClientRect();
    if (sRect.width <= 0 || sRect.height <= 0) return;
    svgEl.setAttribute('viewBox', `0 0 ${sRect.width} ${sRect.height}`);

    const cardCenters = new Map();
    gridEl.querySelectorAll('[data-node-key]').forEach((el) => {
      const r = el.getBoundingClientRect();
      cardCenters.set(el.dataset.nodeKey, {
        cx: r.left - sRect.left + r.width * 0.5, top: r.top - sRect.top, bottom: r.bottom - sRect.top,
        cy: r.top - sRect.top + r.height * 0.5, left: r.left - sRect.left, right: r.right - sRect.left
      });
    });

    let svgHtml = '';
    const drawnExPairs = new Set();
    nodes.forEach((n) => {
      const dst = cardCenters.get(n.key);
      if (!dst) return;
      (n.prereq || []).forEach((pk) => {
        const src = cardCenters.get(pk);
        if (!src) return;
        const midY = (src.bottom + dst.top) * 0.5;
        svgHtml += `<path d="M ${src.cx} ${src.bottom} L ${src.cx} ${midY} L ${dst.cx} ${midY} L ${dst.cx} ${dst.top}" fill="none" stroke="#4785b8" stroke-width="2.2" stroke-linecap="round"/>` +
          `<polygon points="${dst.cx - 4.5},${dst.top - 5.5} ${dst.cx + 4.5},${dst.top - 5.5} ${dst.cx},${dst.top}" fill="#7dd3fc"/>`;
      });
      (n.mutuallyExclusive || []).forEach((exKey) => {
        const pairId = [n.key, exKey].sort().join('::');
        if (drawnExPairs.has(pairId)) return;
        drawnExPairs.add(pairId);
        const peer = cardCenters.get(exKey);
        if (!peer) return;
        const [lNode, rNode] = dst.cx <= peer.cx ? [dst, peer] : [peer, dst];
        const y = (lNode.cy + rNode.cy) * 0.5, mx = (lNode.right + rNode.left) * 0.5;
        svgHtml += `<line x1="${lNode.right}" y1="${y}" x2="${rNode.left}" y2="${y}" stroke="#f59e0b" stroke-width="2.2" stroke-dasharray="4,2"/>` +
          `<rect x="${mx - 12}" y="${y - 9}" width="24" height="18" rx="4" fill="#451a03" stroke="#f59e0b" stroke-width="1.5"/>` +
          `<text x="${mx}" y="${y + 3.5}" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#fde68a">&gt;&lt;</text>`;
      });
    });
    svgEl.innerHTML = svgHtml;
  }

  function attachTreeDragScroll(vp) {
    if (!vp) return;
    let down = false, sx = 0, sy = 0, sl = 0, st = 0;
    vp.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      down = true; sx = e.pageX - vp.offsetLeft; sy = e.pageY - vp.offsetTop; sl = vp.scrollLeft; st = vp.scrollTop;
    });
    ['mouseleave', 'mouseup'].forEach((ev) => vp.addEventListener(ev, () => { down = false; }));
    vp.addEventListener('mousemove', (e) => {
      if (!down) return;
      e.preventDefault();
      vp.scrollLeft = sl - ((e.pageX - vp.offsetLeft) - sx);
      vp.scrollTop = st - ((e.pageY - vp.offsetTop) - sy);
    });
  }

  function renderTechModal(ctxObj) {
    const api = global.SolomonLogistics, airApi = global.SolomonAircraft, treeApi = global.SolomonTechTree;
    const { strategicState, addStratLog } = ctxObj;
    const side = strategicState.playerSide, fState = strategicState.factions[side], baseSide = api.getAllianceKey(side) === 'AXIS' ? 'JP' : 'US';
    api.ensureFactionProgression(fState, side, strategicState.eraYear);
    const maxSlots = api.getMaxResearchSlots(fState, side);

    const rawTabs = treeApi?.TREE_TABS || [
      { key: 'weapon_naval', label: '海軍兵器開発', cols: 8, desc: '' },
      { key: 'weapon_army', label: '陸軍兵器開発', cols: 8, desc: '' },
      { key: 'weapon_air', label: '航空兵器開発', cols: 8, desc: '' },
      { key: 'science', label: '科学・工業力ツリー', cols: 8, desc: '' },
      { key: 'doctrine', label: '戦訓ツリー', cols: 8, desc: '' }
    ];
    const curTabMeta = rawTabs.find((t) => t.key === activeTreeTab) || rawTabs[0];
    const tabBarHtml = `<div class="hoi-tabs">${rawTabs.map((t) => `<button type="button" class="hoi-tab ${activeTreeTab === t.key ? 'active' : ''}" data-hoi-tab="${t.key}">${cleanLabel(t.label)}</button>`).join('')}</div>`;
    const activeSummary = treeApi?.getFactionActiveSummary ? treeApi.getFactionActiveSummary(fState, side) : [];
    const bonusStripHtml = `<div class="hoi-bonus-strip"><span style="color:#7dd3fc;font-weight:bold;white-space:nowrap;">[適用中ボーナス]</span>${activeSummary.map((it) => `<span class="hoi-bonus-pill">${cleanLabel(it.label)}: <b>${it.value}</b></span>`).join('')}</div>`;

    let extraCtrlHtml = '';
    if (activeTreeTab === 'weapon_naval') {
      const torps = Object.values(airApi?.TORPEDO_PROFILES?.[baseSide]?.variants || {});
      extraCtrlHtml = `<div class="hoi-subbar hoi-extra-bar"><span><b>配備航空魚雷（戦略工廠切替）:</b></span><div class="chip-row" style="margin-top:0;">${torps.map((tv) => { const dev = treeApi?.isTorpedoUnlocked ? treeApi.isTorpedoUnlocked(fState, side, tv.key) : true; return `<button type="button" class="chip ${fState.torpedoKey === tv.key ? 'active' : ''}" data-torp-key="${tv.key}" ${dev ? '' : 'disabled title="未開発"'}>${tv.short}（威力×${tv.powerMul}/命中×${tv.hitMul}）${dev ? '' : '・未開発'}</button>`; }).join('')}</div></div>`;
    } else if (activeTreeTab === 'doctrine') {
      const branches = [['all', '全系統ハイライト', 0], ['naval_doc', '海軍砲雷・潜水戦訓', 0], ['recon_doc', '索敵・通信戦訓', 1], ['air_doc', '航空機動部隊戦訓', 2], ['amphib_doc', '陸軍・水陸両用戦訓', 5]];
      extraCtrlHtml = `<div class="hoi-subbar hoi-extra-bar"><span><b>戦訓系統フォーカス:</b></span><div class="chip-row" style="margin-top:0;">${branches.map(([br, lbl, col]) => `<button type="button" class="chip ${activeDoctrineBranch === br ? 'active' : ''}" data-doc-branch="${br}" data-scroll-col="${col}">${lbl}</button>`).join('')}</div></div>`;
    } else {
      extraCtrlHtml = `<div class="hoi-subbar hoi-extra-bar"><span style="color:#9bc5e8;">${curTabMeta.desc}</span><span style="color:#7dd3fc;">※アンロック後は「工場・備蓄」または「造船・改装」で生産・建造可能になります</span></div>`;
    }

    const nodes = api.getTreeNodesByTab(side, activeTreeTab);
    if (!nodes.some((n) => n.key === selectedTreeNodeKey)) {
      selectedTreeNodeKey = (nodes.find((n) => (fState.activeResearchKeys || []).includes(n.key)) || nodes[0])?.key || null;
    }

    const maxTier = nodes.reduce((m, n) => Math.max(m, n.tier || 0), 0);
    const numCols = Math.max(curTabMeta.cols || 8, nodes.reduce((m, n) => Math.max(m, (n.col || 0) + 1), 3));
    const gridCells = [];

    for (let t = 0; t <= maxTier; t++) {
      for (let c = 0; c < numCols; c++) {
        const cellNodes = nodes.filter((item) => (item.tier || 0) === t && (item.col || 0) === c);
        if (!cellNodes.length) { gridCells.push('<div style="width:192px;min-height:1px;"></div>'); continue; }
        const cellCards = cellNodes.map((n) => {
        const isDoc = n.nodeType === 'doctrine';
        const unl = isDoc ? fState.unlockedDoctrines.includes(n.key) : fState.unlockedTechs.includes(n.key);
        const lockedByEx = !unl && api.isNodeLockedByExclusion(fState, n);
        const prereqOk = (n.prereq || []).every((pk) => isDoc ? fState.unlockedDoctrines.includes(pk) : fState.unlockedTechs.includes(pk));
        const yearOk = strategicState.eraYear >= n.minYear;
        const dimCls = (isDoc && activeDoctrineBranch !== 'all' && (n.branch || 'naval_doc') !== activeDoctrineBranch) ? 'dimmed-branch' : '';
        const selCls = n.key === selectedTreeNodeKey ? 'selected-node' : '';
        const efDetails = treeApi?.getNodeEffectDetails ? treeApi.getNodeEffectDetails(n, side, fState) : { badges: [] };
        const efBadgesHtml = efDetails.badges.length ? `<div class="hoi-effect-badges">${efDetails.badges.slice(0, 3).map((b) => `<span class="hoi-ef-badge">${cleanLabel(b)}</span>`).join('')}</div>` : '';

        if (isDoc) {
          const canBuy = !unl && !lockedByEx && prereqOk && yearOk && (fState.doctrinePoints || 0) >= n.costPts;
          const cls = `${unl ? 'unlocked' : lockedByEx ? 'excluded' : canBuy ? 'available' : ''} ${dimCls} ${selCls}`;
          const statusTag = unl ? '[確立済]' : lockedByEx ? '[排他ロック]' : `${n.costPts <= 10 ? '[序盤] ' : ''}${n.costPts}pt (${n.minYear}〜)`;
          const btnHtml = unl ? '' : lockedByEx ? '<span style="font-size:9px;color:#fca5a5;">反対ルート選択済</span>' : `<button type="button" class="chip ok" style="width:100%;padding:4px;" data-doc-key="${n.key}" ${canBuy ? '' : 'disabled'}>戦訓消費で採用</button>`;
          return `<div class="hoi-node ${cls}" data-node-key="${n.key}" data-select-node="${n.key}"><div class="hoi-node-head"><span class="hoi-node-title">${n.name}</span><span class="hoi-node-tag">${statusTag}</span></div>${efBadgesHtml}<div class="hoi-node-desc">${n.desc}</div><div class="hoi-node-foot">${btnHtml}</div></div>`;
        } else {
          const prog = fState.techProgress[n.key] || 0;
          const pct = unl ? 100 : Math.min(100, Math.round((prog / n.requiredDays) * 100));
          const foc = (fState.activeResearchKeys || []).includes(n.key);
          const avail = !unl && !lockedByEx && prereqOk && yearOk;
          const cls = `${unl ? 'unlocked' : lockedByEx ? 'excluded' : foc ? 'active-research' : avail ? 'available' : ''} ${dimCls} ${selCls}`;
          const stage = treeApi?.getWeaponStage ? treeApi.getWeaponStage(fState, n) : null;
          const statusTag = unl ? '[量産]' : lockedByEx ? '[排他ロック]' : `${stage ? stage.label + ' ' : ''}${Math.round(prog)}/${n.requiredDays}日`;
          const btnHtml = unl ? '' : lockedByEx ? '<span style="font-size:9px;color:#fca5a5;">反対ルート選択済</span>' : avail ? `<button type="button" class="chip ${foc ? 'active' : ''}" style="width:100%;padding:4px;" data-tech-focus="${n.key}">${foc ? '★ 研究中（解除）' : '研究枠に指定'}</button>` : `<span style="font-size:9px;color:#64748b;">${n.minYear}年〜 / 前提未達</span>`;
          return `<div class="hoi-node ${cls}" data-node-key="${n.key}" data-select-node="${n.key}"><div class="hoi-node-head"><span class="hoi-node-title">${n.name}</span><span class="hoi-node-tag">${statusTag}</span></div><div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>${efBadgesHtml}<div class="hoi-node-desc">${n.desc}</div><div class="hoi-node-foot">${btnHtml}</div></div>`;
        }
        }).join('');
        gridCells.push(`<div style="display:flex;flex-direction:column;gap:8px;width:192px;">${cellCards}</div>`);
      }
    }

    const selNode = nodes.find((n) => n.key === selectedTreeNodeKey) || nodes[0];
    let inspectorHtml = '';
    if (selNode) {
      const isDoc = selNode.nodeType === 'doctrine';
      const unl = isDoc ? fState.unlockedDoctrines.includes(selNode.key) : fState.unlockedTechs.includes(selNode.key);
      const lockedByEx = !unl && api.isNodeLockedByExclusion(fState, selNode);
      const prereqOk = (selNode.prereq || []).every((pk) => isDoc ? fState.unlockedDoctrines.includes(pk) : fState.unlockedTechs.includes(pk));
      const yearOk = strategicState.eraYear >= selNode.minYear;
      const details = treeApi?.getNodeEffectDetails ? treeApi.getNodeEffectDetails(selNode, side, fState) : { lines: [], exclusiveNames: [], leadsToNames: [] };
      const rowsHtml = details.lines.map((ln) => `<div class="hoi-insp-row"><div><span style="font-size:9px;color:#7dd3fc;">[${cleanLabel(ln.cat)}]</span> <b>${cleanLabel(ln.label)}</b></div><div style="font-size:9.5px;color:#cbd5e1;">${ln.detail}</div></div>`).join('') || `<div class="hoi-insp-row"><div style="font-size:9.5px;color:#cbd5e1;">${selNode.desc}</div></div>`;
      const exWarnHtml = details.exclusiveNames.length ? `<div class="hoi-insp-row warn" style="grid-column:1 / -1;"><b style="color:#fbbf24;">[注意] 排他分岐（&gt;&lt;）トレードオフ:</b> この${isDoc ? '戦訓' : '技術'}を選択すると、対抗ルートである「<b>${details.exclusiveNames.join('・')}</b>」は永久に選択不可になります。</div>` : '';
      const kit = treeApi?.WEAPON_MOD_KITS?.[selNode.key];
      const kitHtml = kit ? `<div style="font-size:9.5px;color:#fde68a;margin-top:4px;"><b>仮想改修:</b> ${kit.label}（${kit.tradeoff}）生産組み込み可 ${unl ? `<button type="button" class="chip ok" style="padding:2px 8px;" data-refit-kit="${selNode.key}">現地改修（最大24・鉄鋼/アルミ消費・5ターン間隔）</button>` : '（開発完了で現地改修可）'}</div>` : '';
      const prereqNames = (selNode.prereq || []).map((pk) => { const pn = nodes.find((x) => x.key === pk); const got = isDoc ? fState.unlockedDoctrines.includes(pk) : fState.unlockedTechs.includes(pk); return `${pn ? pn.name : pk}${got ? '（達成済）' : '（未達成）'}`; });
      const prereqHtml = prereqNames.length ? `<div style="font-size:9.5px;color:#fcd34d;margin-top:4px;"><b>前提:</b> ${prereqNames.join(' ／ ')}</div>` : '';
      const descHtml = `<div style="font-size:9.5px;color:#cbd5e1;margin-top:4px;">${selNode.desc || ''}</div>`;
      const leadsHtml = details.leadsToNames.length ? `<div style="font-size:9.5px;color:#9bc5e8;margin-top:4px;"><b>派生先:</b> ${details.leadsToNames.join(' ／ ')}</div>` : '';
      const lineageHtml = details.lineageNames?.length ? `<div style="font-size:9.5px;color:#a5b4fc;margin-top:4px;"><b>系譜:</b> ${details.lineageNames.join(' ／ ')}</div>` : '';
      const isFocused = (fState.activeResearchKeys || []).includes(selNode.key);
      const inspActionHtml = unl ? '<span style="color:#4ade80;font-weight:bold;">[習得・適用済み]</span>'
        : lockedByEx ? '<span style="color:#f87171;font-weight:bold;">[排他ルート選択済みのためロック]</span>'
        : isDoc ? `<button type="button" class="chip ok" style="padding:4px 10px;" data-doc-key="${selNode.key}" ${prereqOk && yearOk && (fState.doctrinePoints || 0) >= selNode.costPts ? '' : 'disabled'}>戦訓 ${selNode.costPts}pt 消費で採用する</button>`
        : (prereqOk && yearOk) ? `<button type="button" class="chip ${isFocused ? 'active' : 'ok'}" style="padding:4px 10px;" data-tech-focus="${selNode.key}">${isFocused ? '★ 研究中（解除する）' : '▶ この技術を研究枠に指定'}</button>`
        : `<span style="color:#94a3b8;font-size:10px;">開放条件: ${selNode.minYear}年以降・前提達成</span>`;

      inspectorHtml = `<div class="hoi-inspector"><div class="hoi-insp-head"><div><b style="color:#fff3c4;font-size:11.5px;">[詳細] ${selNode.name}</b> <span style="font-size:9.5px;color:#7dd3fc;">（基準年: ${selNode.minYear}年〜 / ${isDoc ? `必要戦訓: ${selNode.costPts}pt` : `研究期間: ${selNode.requiredDays}日`}）</span></div><div>${inspActionHtml}</div></div><div class="hoi-insp-grid">${rowsHtml}${exWarnHtml}</div>${descHtml}${prereqHtml}${leadsHtml}${lineageHtml}${kitHtml}</div>`;
    }

    const prevVp = $('hoi-tree-viewport'); if (prevVp) { treeScrollLeft = prevVp.scrollLeft || 0; treeScrollTop = prevVp.scrollTop || 0; }
    const noticeHtml = treeNotice ? `<div style="color:#ffa39e;font-weight:bold;width:100%;font-size:10px;">[警告] ${treeNotice}</div>` : '';
    const body = $('tech-modal-body');
    body.innerHTML = `<div class="hoi-subbar hoi-head-bar"><span>陣営: <b>${api.ownerLabel(side)}</b>（${strategicState.eraYear}年）｜同時研究枠: <b style="color:#7dd3fc;">${(fState.activeResearchKeys || []).length}/${maxSlots}枠</b></span><span>保有戦訓ポイント: <b style="color:#ffe58f;font-size:12px;">${Math.floor(fState.doctrinePoints || 0)} pt</b></span>${noticeHtml}</div>${bonusStripHtml}${tabBarHtml}${extraCtrlHtml}<div class="hoi-tree-viewport" id="hoi-tree-viewport"><div class="hoi-tree-stage" id="hoi-tree-stage"><svg class="hoi-svg-layer" id="hoi-svg-connectors"></svg><div class="hoi-grid" id="hoi-grid-container" style="grid-template-columns:repeat(${numCols}, 192px);">${gridCells.join('')}</div></div></div>${inspectorHtml}`;

    bindAll(body, 'data-hoi-tab', (k) => { activeTreeTab = k; treeNotice = ''; renderTechModal(ctxObj); });
    bindAll(body, 'data-select-node', (k, _el, e) => { if (!e?.target?.closest('button')) { selectedTreeNodeKey = k; renderTechModal(ctxObj); } });
    bindAll(body, 'data-doc-branch', (br, el) => { activeDoctrineBranch = br; const colIdx = Number(el?.dataset?.scrollCol || 0); treeScrollLeft = Math.max(0, colIdx * 208 - 20); treeScrollTop = 0; renderTechModal(ctxObj); const vp = $('hoi-tree-viewport'); if (vp) vp.scrollLeft = treeScrollLeft; });
    bindAll(body, 'data-torp-key', (k) => { treeNotice = ''; const r = api.setManualTorpedoType(fState, side, k); if (r.ok) { addStratLog(`航空魚雷の標準配備を「${r.spec.name}」へ切り替えました。`, 'tech'); renderTechModal(ctxObj); } });
    bindAll(body, 'data-doc-key', (k) => { treeNotice = ''; selectedTreeNodeKey = k; const r = api.unlockDoctrineByPlayer(fState, side, k, strategicState.eraYear); if (!r.ok) { treeNotice = r.reason; renderTechModal(ctxObj); return; } addStratLog(`【戦訓確立】「${r.node.name}」を採用しました！`, 'tech'); renderTechModal(ctxObj); });
    bindAll(body, 'data-refit-kit', (k) => { treeNotice = ''; const r = treeApi.applyFieldRefit(strategicState, side, k); if (!r.ok) treeNotice = r.reason; else addStratLog(r.summary, 'tech'); renderTechModal(ctxObj); });
    bindAll(body, 'data-tech-focus', (k) => { treeNotice = ''; selectedTreeNodeKey = k; const r = api.toggleResearchFocus(fState, side, k, strategicState.eraYear); if (!r.ok) treeNotice = r.reason; renderTechModal(ctxObj); ctxObj.updateAll?.(); });

    attachTreeDragScroll($('hoi-tree-viewport'));
    const restoredVp = $('hoi-tree-viewport'); if (restoredVp) { restoredVp.scrollLeft = treeScrollLeft; restoredVp.scrollTop = treeScrollTop; }
    openModal('tech-modal');
    requestAnimationFrame(() => drawHoiTreeConnectors(nodes));
  }

  function redrawOpenTechConnectors(side) {
    if ($('tech-modal')?.classList.contains('open') && global.SolomonLogistics) {
      requestAnimationFrame(() => drawHoiTreeConnectors(global.SolomonLogistics.getTreeNodesByTab(side, activeTreeTab)));
    }
  }

  function renderLogisticsSummaryModal(ctxObj) {
    const api = global.SolomonLogistics, world = global.SolomonStrategicWorld, smap = global.SolomonStrategicMap;
    const { strategicState, setSelection, updateAll } = ctxObj;
    const body = $('logistics-summary-body');
    if (!body || !api?.getNationalLogisticsSummary) return;

    const summary = api.getNationalLogisticsSummary(strategicState);
    const resCats = world?.RESOURCE_CATEGORIES || [], allRes = api.getAllResourceTypes();

    const catCardsHtml = resCats.map((cat) => {
      const rows = cat.keys.map((rk) => {
        const meta = allRes.find((r) => r.key === rk) || { icon: '■', short: rk };
        const tot = summary.totals[rk] || 0, delta = summary.netDelta[rk] || 0;
        const deltaColor = delta > 0 ? '#4ade80' : delta < 0 ? '#f87171' : '#94a3b8';
        return `<div style="display:flex;justify-content:space-between;align-items:center;padding:3px 6px;background:rgba(10,24,40,0.75);border-radius:4px;font-size:10.5px;"><span>${meta.icon} <b>${meta.short}</b></span><span><b style="color:#f8fafc;">${tot.toLocaleString()}</b> <span style="color:${deltaColor};font-size:9.5px;font-weight:bold;margin-left:4px;">(${delta > 0 ? `+${delta}/ターン` : delta < 0 ? `${delta}/ターン` : '±0/ターン'})</span></span></div>`;
      }).join('');
      return `<div class="tree-node"><div style="font-weight:bold;color:#7dd3fc;margin-bottom:4px;font-size:11px;">${cat.label}</div><div style="display:grid;grid-template-columns:1fr;gap:3px;">${rows}</div></div>`;
    }).join('');

    const shortageHtml = summary.shortageBases.length
      ? summary.shortageBases.map((sb) => {
          const alertText = sb.alerts.map((a) => `${a.facilityShort}:${a.shortageLabel}(${a.ratio <= 0 ? '停止' : `${Math.round(a.ratio * 100)}%`})`).join('・');
          return `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:5px 7px;margin-top:4px;border-radius:5px;background:rgba(127,29,29,0.55);border:1px solid #ef4444;"><div style="font-size:10px;color:#fecaca;"><b>[警告] ${sb.baseShort}</b> — ${alertText}</div><button type="button" class="chip warn" style="white-space:nowrap;" data-jump-shortage-base="${sb.baseId}">拠点へ移動 ▶</button></div>`;
        }).join('')
      : '<div style="font-size:10.5px;color:#4ade80;margin-top:4px;">[正常] 現在、原料不足や損傷で稼働停止している工業拠点はありません。</div>';

    const side = strategicState.playerSide || 'JP';
    const baseProdRows = (strategicState.bases || [])
      .filter((b) => b.owner === side || api.isAlliedFaction?.(b.owner, side))
      .map((b) => {
        const delta = api.getBaseResourceNetDelta(b, strategicState.factions);
        const items = allRes.filter((r) => (delta[r.key] || 0) !== 0)
          .map((r) => `<span style="color:${delta[r.key] > 0 ? '#4ade80' : '#f87171'};">${r.short}${delta[r.key] > 0 ? '+' : ''}${delta[r.key]}</span>`)
          .join('・');
        const score = allRes.reduce((acc, r) => acc + Math.max(0, delta[r.key] || 0), 0);
        return { b, items, score };
      })
      .filter((row) => row.items)
      .sort((a, b) => b.score - a.score)
      .map((row) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:4px 7px;margin-top:3px;border-radius:5px;background:rgba(10,24,40,0.75);"><div style="font-size:10.5px;"><b>${row.b.short}</b> <span style="color:#9bc5e8;">純増減/ターン:</span> ${row.items}</div><button type="button" class="chip" style="white-space:nowrap;" data-jump-shortage-base="${row.b.id}">拠点へ ▶</button></div>`)
      .join('');
    const baseProdHtml = `<div class="box" style="margin-top:6px;"><b>[拠点別 1ターンの資源純増減]（プラスの純増減合計が多い順）</b><div style="font-size:9.5px;color:#9bc5e8;margin-top:2px;">プラスの資源がその拠点の産出、マイナスは精製・工場の原料消費です。部隊・航空隊の維持消費を含み、輸送と作戦消費は含みません。</div>${baseProdRows || '<div style="font-size:10.5px;color:#8fb7d9;margin-top:4px;">産出のある拠点がありません。</div>'}</div>`;

    body.innerHTML = `<div class="box"><b>自軍・同盟圏 兵站総括（対象 ${summary.baseCount}拠点）</b><div style="font-size:9.5px;color:#9bc5e8;margin-top:2px;">各資源の現在総備蓄量と、毎ターン（3日）あたりの採掘・精製・工場の原料・石炭・工作機械消費と部隊・航空隊・都市の維持消費を含む純増減見込みを表示しています（輸送・工場生産・艦隊の作戦消費と、民需工場の自動復旧セメント消費は含みません）。マイナスの品目は総備蓄÷純減で何ターン持つか目安になります。</div></div>` +
      `<div class="grid-2" style="grid-template-columns:repeat(auto-fit, minmax(210px, 1fr));">${catCardsHtml}</div>` +
      `<div class="box" style="margin-top:6px;border-color:${summary.shortageBases.length ? '#ef4444' : '#336699'};"><b>[原料不足・稼働低下拠点一覧]（${summary.shortageBases.length}拠点）:</b>${shortageHtml}</div>` + baseProdHtml;

    bindAll(body, 'data-jump-shortage-base', (baseId) => {
      const b = (strategicState.bases || []).find((x) => x.id === baseId);
      setSelection('base', baseId);
      closeModal('logistics-summary-modal');
      if (b && smap?.focusGeo) {
        const c = $('strat-canvas');
        smap.focusGeo(b.lat, b.lon, Math.max(smap.DETAIL_SCALE, smap.getView().scale), c?.clientWidth || 640, c?.clientHeight || 360);
      }
      updateAll();
    });
    openModal('logistics-summary-modal');
  }

  function renderFacilityModal(ctxObj, presetBaseId = null) {
    const api = global.SolomonLogistics, world = global.SolomonStrategicWorld;
    const { strategicState, addStratLog, updateAll, getSelection, setSelection } = ctxObj;
    const side = strategicState.playerSide || 'JP', friendlyBases = (strategicState.bases || []).filter((b) => b.owner === side); // 同盟国資産方針: 産業建設は自国拠点のみ
    facilityBaseId = resolveActiveBase(friendlyBases, getSelection(), presetBaseId, facilityBaseId);

    const activeBase = friendlyBases.find((b) => b.id === facilityBaseId) || friendlyBases[0], body = $('facility-modal-body');
    if (!activeBase) { body.innerHTML = '<div class="box">自軍の拠点が見つかりません。</div>'; return openModal('facility-modal'); }

    const facDefs = world.INDUSTRIAL_FACILITY_TYPES || {}, recipes = world.REFINING_RECIPES || {}, statusMap = api.simulateBaseIndustry ? api.simulateBaseIndustry(activeBase, strategicState.factions).industryStatus : (activeBase.industryStatus || {});
    const allBaseQueue = (strategicState.facilityQueue || []).filter((q) => q.baseId === activeBase.id);
// 敵・中立所有ジョブの名称・残日数は霧の対象（占有数だけ示す）
const baseQueue = allBaseQueue.filter((q) =>!q.owner || q.owner === side || isFriendlyOwner(q.owner, side));
const hiddenQueueCount = allBaseQueue.length - baseQueue.length;
    const civLv = api.effectiveIndustryLv ? api.effectiveIndustryLv(activeBase, 'civilianFactory') : (activeBase.industry?.civilianFactory || 0), civLvRaw = activeBase.industry?.civilianFactory || 0, maxSlots = api.getFacilityConstructionSlots ? api.getFacilityConstructionSlots(activeBase) : Math.min(3, Math.max(1, Math.ceil(civLv / 2)));

    const baseSelectorHtml = `<div class="box"><b>対象拠点切替:</b><div class="chip-row" style="max-height:58px;overflow-y:auto;">${friendlyBases.map((b) => {
      const hasShortage = Object.values(api.simulateBaseIndustry ? api.simulateBaseIndustry(b, strategicState.factions).industryStatus : (b.industryStatus || {})).some((st) => st?.shortageKey);
      return `<button type="button" class="chip ${b.id === activeBase.id ? 'active' : ''}" data-facbuild-base="${b.id}">${hasShortage ? '[!]' : ''}${b.short}</button>`;
    }).join('')}</div><div style="margin-top:4px;font-size:10px;color:#9bc5e8;"><b>${activeBase.name}</b> ｜ 建設施工枠: <b style="color:#fde68a;">${allBaseQueue.length}/${maxSlots}件</b>${hiddenQueueCount? `（うち他国工事${hiddenQueueCount}件が枠を占有中・詳細不明）`: ''}（民需工場Lv${civLvRaw}${civLv !== civLvRaw ? `・実効${civLv}` : ''}）｜ 備蓄: セメント<b>${Math.round(activeBase.cement || 0)}</b> / 鉄鋼<b>${Math.round(activeBase.iron || 0)}</b> / 軽油<b>${Math.round(activeBase.diesel || 0)}</b></div></div>`;

    const queueHtml = baseQueue.length ? `<div class="box" style="border-color:#f59e0b;"><b>[施工中プロジェクト]</b> ${baseQueue.map((q) => `${q.label}（残${q.daysLeft}日 / 約${Math.ceil(q.daysLeft / 3)}T）${['facility','survey','baseExpansion','railwayConstruction'].includes(q.kind)&&q.owner===side?` <button type="button" class="chip warn" data-cancel-construction="${q.id}" title="工事を取消します（進捗が浅いほど返還率が高い）">工事取消</button>`:''}`).join(' ／ ')}</div>` : '';

    let surveyHtml = '';
    const dep = world.POTENTIAL_MAJOR_DEPOSITS?.[activeBase.id];
    if (dep) {
      const discovered = (activeBase.discoveredDepositIds || []).includes(dep.id), surveying = baseQueue.some((q) => q.kind === 'survey');
      const yearOk = (strategicState.eraYear || 1935) >= dep.minYear;
      const sq = api.depositSurveyQuote?.(strategicState, activeBase, side);
      const sc = sq?.cost || dep.surveyCost || { cement: 160, iron: 140, diesel: 90 };
      const sLack = sq && !sq.ok && !discovered && !surveying && yearOk ? sq.blockers[0] : '';
      const btnText = discovered ? '[完了] 発見・開鉱済み' : surveying ? '[進行中] 地質試掘実施中...' : !yearOk ? `${dep.minYear}年以降に試掘可能` : `${sLack ? '試掘不可: ' : ''}地質試掘プロジェクト開始（${sq?.days ?? dep.surveyDays}日 / セメント${sc.cement}・鉄鋼${sc.iron}・軽油${sc.diesel}・資材換算${sc.materialEquivalent ?? (sc.cement + sc.iron + sc.diesel)}）${sLack ? ` ${sLack}` : ''}`;
      surveyHtml = `<div class="tree-node ${discovered ? 'unlocked' : 'available'}" style="border-color:#2dd4bf;"><div style="display:flex;justify-content:space-between;align-items:center;"><b style="color:#5eead4;">[潜在大規模鉱床] ${dep.name}</b><span style="font-size:10px;color:#fde68a;">最大Lv${dep.newMaxLv}開放</span></div><div style="font-size:9.5px;color:#cbd5e1;margin:2px 0;">${dep.desc}</div><div class="chip-row"><button type="button" class="chip ok" id="btn-start-deposit-survey" ${discovered || surveying || !yearOk || sLack ? 'disabled' : ''} title="${sLack || btnText}">${btnText}</button></div></div>`;
    }

    const cardsHtml = Object.values(facDefs).map((def) => {
      const fk = def.key, curLv = activeBase.industry?.[fk] || 0, maxLv = api.getBaseFacilityLimit ? api.getBaseFacilityLimit(activeBase, fk) : (def.maxLv || 8);
      const st = statusMap[fk], isPrimaryUnavailable = def.category === 'primary' && curLv <= 0 && maxLv <= 0, inProgress = baseQueue.some((q) => q.kind !== 'survey' && q.facilityKey === fk);
      const statusBadge = curLv <= 0 ? '<span style="color:#94a3b8;font-size:9.5px;">未建設</span>'
        : st?.shortageKey ? `<span style="color:${st.ratio <= 0 ? '#f87171' : '#fbbf24'};font-weight:bold;font-size:9.5px;">${st.ratio <= 0 ? '[停止]' : '[警告]'} ${st.shortageLabel}（稼働${Math.round(st.ratio * 100)}%）${st.outputText ? ` (${st.outputText})` : ''}</span>`
        : st?.capped ? `<span style="color:#fbbf24;font-weight:bold;font-size:9.5px;">[上限] ${st.outputText || '備蓄上限'}</span>`
        : `<span style="color:#4ade80;font-size:9.5px;">[稼働中]${st?.outputText ? ` (${st.outputText})` : ''}</span>`;

      const rec = recipes[fk];
      const ioNote = rec?.facilityKey === 'steelWorks'
        ? `消費: 鉄鉱石${rec.inputPerLv - (rec.scrapSubstitutePerLv || 0)}〜${rec.inputPerLv}/Lv＋屑鉄${rec.scrapPerLv}/Lv＋石炭${rec.coalPerLv}/Lv → 生産: ${Object.entries(rec.outputsPerLv || {}).map(([ok, v]) => `${api.getResourceLabel(ok)}${v}/Lv`).join('・')}（屑鉄不足で効率低下）`
        : rec && (rec.inputKey || rec.coalPerLv || Object.keys(rec.outputsPerLv || {}).length) ? `消費: ${[rec.inputKey ? `${api.getResourceLabel(rec.inputKey)}${rec.inputPerLv}/Lv` : null, rec.coalPerLv ? `石炭${rec.coalPerLv}/Lv` : null].filter(Boolean).join('＋') || 'なし'} → 生産: ${Object.entries(rec.outputsPerLv || {}).map(([ok, v]) => `${api.getResourceLabel(ok)}${v}/Lv`).join('・')}` : def.desc;
      const isExpand = curLv > 0;
      const fq = api.facilityConstructionQuote?.(strategicState, activeBase, fk, side);
      const lack = fq && !fq.ok ? fq.blockers[0] : '';
      const costText = fq ? `${fq.days}日 / セメント${fq.cost.cement}・鉄鋼${fq.cost.iron}・資材換算${fq.cost.materialEquivalent}・人的資源${fq.cost.manpower}名・熟練工${fq.cost.skilled}名` : '';

      const btnHtml = isPrimaryUnavailable ? '<span style="font-size:9.5px;color:#64748b;">天然資源なし（新規建設不可）</span>'
        : curLv >= maxLv ? `<span style="font-size:9.5px;color:#7dd3fc;">規模上限到達（Lv${maxLv}）</span>`
        : inProgress ? '<span style="font-size:9.5px;color:#fde68a;">[建設・拡張工事中]</span>'
        : `<button type="button" class="chip ok" data-build-fac="${fk}" ${lack ? 'disabled' : ''} title="${lack || costText}">${lack ? '建設不可: ' : ''}${isExpand ? `Lv${curLv + 1}へ増築` : 'Lv1 新規建設'}（${costText}）${lack ? ` ${lack}` : ''}</button>`;

      const dq = curLv > 0 ? api.facilityDemolitionQuote?.(strategicState, activeBase, fk, side) : null;
      const demolishHtml = dq ? `<button type="button" class="chip warn" data-demolish-fac="${fk}" ${dq.ok ? '' : 'disabled'} title="${dq.ok ? `Lv${curLv}からLv${dq.targetLv}へ解体し、屑鉄約${dq.scrapIronBack}を回収します${dq.warnings.length ? '。' + dq.warnings.join('') : ''}` : dq.reason}">${dq.ok? `Lv${dq.targetLv}へ解体（屑鉄約${dq.scrapIronBack}回収）`: `解体不可: ${dq.reason}`}</button>` : '';
      return `<div class="tree-node ${curLv > 0 ? 'unlocked' : ''}"><div style="display:flex;justify-content:space-between;align-items:center;"><b>${def.label} <span style="color:#ffe58f;">Lv${curLv}/${maxLv}</span></b>${statusBadge}</div><div style="font-size:9.5px;color:#9bc5e8;margin:2px 0;">${ioNote}</div><div class="chip-row">${btnHtml}${demolishHtml}</div></div>`;
    }).join('');

    body.innerHTML = `${baseSelectorHtml}${queueHtml}${surveyHtml}<div class="grid-2">${cardsHtml}</div>`;
    bindAll(body, 'data-facbuild-base', (id) => { facilityBaseId = id; setSelection('base', id); renderFacilityModal(ctxObj, id); });
    if ($('btn-start-deposit-survey')) {
      $('btn-start-deposit-survey').onclick = () => {
        const r = api.startDepositSurvey(strategicState, activeBase, side);
        if (!r.ok) return addStratLog(`地質試掘不可: ${r.reason}`);
        addStratLog(`【地質試掘着手】${activeBase.short}にて「${r.deposit.name}」の試掘プロジェクトを開始（工期${r.job.daysLeft}日・セメント${r.job.cost.cement}・鉄鋼${r.job.cost.iron}・軽油${r.job.cost.diesel}）。`, 'tech');
        renderFacilityModal(ctxObj); updateAll();
      };
    }
    bindAll(body, 'data-cancel-construction', async (jid) => {
      const q = (strategicState.facilityQueue || []).find((x) => x.id === jid); if (!q) return;
      const progress = Math.max(0, Math.min(1, 1 - (q.daysLeft || 0) / Math.max(1, q.totalDays || 1)));
      const hasPaid = Boolean(q.cost && Object.keys(q.cost).length);
if (!await window.confirmDialog(`${q.label}の工事を取消しますか？進捗約${Math.round(progress * 100)}%のため、${hasPaid? `資材の約${Math.round((0.9 - 0.5 * progress) * 100)}%と労働力の約${Math.round((0.9 - 0.4 * progress) * 100)}%が返還されます`: '支払い記録がないため返還はありません（施工枠の解放のみ）'}。施工枠が空きます。`)) return;
      const r = api.cancelConstructionJob(strategicState, jid, side);
      addStratLog(r.ok ? `【工事取消】${r.summary}` : `取消不可: ${r.reason}`, 'tech');
      renderFacilityModal(ctxObj); updateAll();
    });
    bindAll(body, 'data-demolish-fac', async (fk) => {
      const dq = api.facilityDemolitionQuote?.(strategicState, activeBase, fk, side);
      if (!dq?.ok) return addStratLog(`解体不可: ${dq?.reason || '不明'}`);
      if (!await window.confirmDialog(`${activeBase.short}の${dq.def.label}をLv${dq.curLv}からLv${dq.targetLv}へ解体しますか？屑鉄約${dq.scrapIronBack}を回収します（セメント・労働力は戻りません）。${dq.warnings.join('')}`)) return;
      const r = api.demolishFacility(strategicState, activeBase, fk, side);
      addStratLog(r.ok ? `【施設解体】${r.summary}` : `解体不可: ${r.reason}`, 'tech');
      renderFacilityModal(ctxObj); updateAll();
    });
    bindAll(body, 'data-build-fac', (fk) => {
      const r = api.startFacilityConstruction(strategicState, activeBase, fk, side);
      if (!r.ok) return addStratLog(`施設建設不可: ${r.reason}`);
        addStratLog(`【施設着工】${activeBase.short}にて「${r.job.label}」を着工しました（工期${r.job.daysLeft}日・セメント${r.job.cost.cement}・鉄鋼${r.job.cost.iron}・人的資源${r.job.cost.manpower}名・熟練工${r.job.cost.skilled}名）。`, 'tech');
      renderFacilityModal(ctxObj); updateAll();
    });
    openModal('facility-modal');
  }

  function renderAutoConvoyModal(ctxObj) {
    const api = global.SolomonLogistics, { strategicState, addStratLog, updateAll } = ctxObj;
    const side = strategicState.playerSide || 'JP', body = $('convoy-modal-body');
    const allRes = api.getAllResourceTypes ? api.getAllResourceTypes() : [];

    const topTabsHtml = `<div class="hoi-tabs">` +
      `<button type="button" class="hoi-tab ${activeConvoyTab === 'sea' ? 'active' : ''}" data-convoy-tab="sea">海上船団航路（港湾⇔港湾）</button>` +
      `<button type="button" class="hoi-tab ${activeConvoyTab === 'land' ? 'active' : ''}" data-convoy-tab="land">陸路・鉄道定期輸送（鉄道高速長距離）</button>` +
      `</div>`;

    let contentHtml = '';
    if (activeConvoyTab === 'land') {
      const friendlyBases = (strategicState.bases || []).filter((b) => isFriendlyOwner(b.owner, side));
      const activeLand = (strategicState.landConvoys || []).filter((lc) => lc.owner === side);

      const landListHtml = activeLand.length
        ? activeLand.map((lc) => {
            const resLabels = (lc.resources || []).map((k) => api.getResourceLabel(k)).join('・');
            const transitInfo = lc.inTransitCargo
              ? `輸送中（到着まで残${lc.etaTurns}T）`
              : `1便上限 ${lc.batchCapacity || 450} ／ 所要 ${lc.transitTurns || 1}T (${lc.totalNm || 0}nm)`;
            return `<div class="tree-node unlocked"><div style="display:flex;justify-content:space-between;align-items:center;"><b>[${lc.allRail ? '鉄道' : '陸路'}] ${lc.name}${lc.oneWay ? ' [片道]' : ''}</b><button type="button" class="chip warn" data-del-landconvoy="${lc.id}">ルート解除</button></div>` +
              `<div style="font-size:10px;color:#fde68a;margin-top:2px;">経路: <b>${lc.pathSummary || `${lc.fromBaseId}→${lc.toBaseId}`}</b></div>` +
              `<div style="font-size:10px;color:#d1fae5;margin-top:2px;">輸送資源: <b>${resLabels}</b>（地元残量キープ: <b>${lc.reserveMin || 0}</b>） ／ ${transitInfo}</div></div>`;
          }).join('')
        : '<div class="box" style="color:#8fb7d9;">現在設定されている陸路・鉄道の定期輸送ルートはありません（例：鞍山・ハルビンから釜山への鉄鉱石・穀物集約など）。</div>';

      const landFormHtml = friendlyBases.length >= 2
        ? `<div class="box" style="border-color:#f59e0b;"><b>新規・上書き 陸路・鉄道定期輸送ルートの設定:</b>` +
          `<div style="margin-top:5px;display:grid;grid-template-columns:1fr;gap:6px;">` +
          `<div style="display:flex;gap:8px;flex-wrap:wrap;"><span>積出拠点: ${mkSelect('lc-from', friendlyBases.map((b) => `<option value="${b.id}" ${b.id === 'anzan' ? 'selected' : ''}>${b.short}（${api.ownerLabel(b.owner)}）</option>`).join(''))}</span>` +
          `<span>集約先拠点: ${mkSelect('lc-to', friendlyBases.map((b) => `<option value="${b.id}" ${b.id === 'busan' ? 'selected' : ''}>${b.short}（${api.ownerLabel(b.owner)}）</option>`).join(''))}</span></div>` +
          `<div id="lc-path-preview" style="font-size:10px;color:#7dd3fc;padding:4px 6px;background:rgba(10,24,40,0.8);border-radius:4px;">経路確認中...</div>` +
          `<div><b>輸送対象資源（複数選択可）:</b><div class="chip-row" id="lc-res-checks">${allRes.map((r, idx) => `<label style="display:inline-flex;align-items:center;gap:3px;font-size:10px;background:#0f263d;padding:2px 6px;border-radius:3px;border:1px solid #2b5b84;"><input type="checkbox" class="lc-res-cb" value="${r.key}" ${idx < 3 ? 'checked' : ''}> ${r.short}</label>`).join('')}</div></div>` +
          `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:10px;">` +
          `<span>積出元残量キープ: ${mkSelect('lc-reserve', [0, 100, 200, 300, 500].map((v) => `<option value="${v}">${v} 残す</option>`).join(''))}</span>` +
          `<label style="display:inline-flex;align-items:center;gap:4px;"><input type="checkbox" id="lc-oneway"> 輸送完了後に自動解除（片道便）</label></div>` +
          `<button type="button" class="chip ok" style="padding:6px;font-size:11px;" id="btn-create-landconvoy">この陸路・鉄道ルートで定期輸送を開始する ▶</button></div></div>`
        : '<div class="box">設定可能な拠点がありません。</div>';

      contentHtml = `<div style="font-size:10px;color:#fde68a;margin-bottom:6px;">鉄道敷設区間は1ターン（3日）あたり約900nm相当の長距離・大容量（最大600/ターン）を輸送でき、満州・朝鮮・本土の資源を港湾や工業拠点へ効率的に集約できます。</div>${landListHtml}${landFormHtml}`;
    } else {
      const tpFleets = (strategicState.fleets || []).filter((f) => f.owner === side && f.type === 'TP' && (f.ships || []).some((sh) => !sh.sunk));
      // 河川港も定期輸送の寄港地候補に出す（遡航区分は設定時に判定し理由を表示する）
      const portBases = (strategicState.bases || []).filter((b) => isFriendlyOwner(b.owner, side) && b.isPort !== false && (b.portLv || 0) > 0);
      const portLabel = (b) => `${b.short}${b.riverPort ? '（河川港）' : ''}（${api.ownerLabel(b.owner)}）`;
      const activeConvoys = (strategicState.autoConvoys || []).filter((ac) => ac.owner === side && (ac.active || ac.suspended));

      const activeListHtml = activeConvoys.length
        ? activeConvoys.map((ac) => {
            const fl = (strategicState.fleets || []).find((f) => f.id === ac.fleetId);
            const b1 = (strategicState.bases || []).find((b) => b.id === ac.fromBaseId), b2 = (strategicState.bases || []).find((b) => b.id === ac.toBaseId);
            const outLabels = (ac.outboundResources || []).map((k) => api.getResourceLabel(k)).join('・');
            const retLabels = (ac.returnResources || []).map((k) => api.getResourceLabel(k)).join('・') || 'なし';
            const info = fl && api.convoyAssignmentInfo ? api.convoyAssignmentInfo(strategicState, fl) : null;
            const shipChips = fl ? (fl.ships || []).filter((sh) => !sh.sunk).map((sh) =>
              `<button type="button" class="chip" data-detach-ship="${fl.id}|${encodeURIComponent(sh.name)}" title="配備を解除して港待機へ戻す（洋上では入港時解除の予約）">${sh.name}${sh.pendingDetach ? '（解除予約中・押すと取消）' : ' ✕解除'}</button>`).join('') : '';
            return `<div class="tree-node unlocked"><div style="display:flex;justify-content:space-between;align-items:center;"><b>[海上${ac.oneWay ? '片道' : '定期'}] ${ac.name}（担当: ${fl?.short || '不明'}）</b><button type="button" class="chip warn" data-del-convoy="${ac.id}">航路解除</button></div><div style="font-size:10px;color:#d1fae5;margin-top:2px;">往路（${b1?.short}→${b2?.short}）: <b>${outLabels}</b>${ac.oneWay ? '' : ` ／ 復路（${b2?.short}→${b1?.short}）: <b>${retLabels}</b>`}</div><div style="font-size:9.5px;color:#9bc5e8;">現在状態: ${ac.suspended ? `一時停止中（${ac.suspendReason || '寄港地喪失'}）` : ac.phase === 'return' ? `復路運航中（→${b1?.short}）` : `往路運航中（→${b2?.short}）`}${info ? ` ／ 輸送船${info.transportCount}隻・護衛${info.escortCount}隻・1便輸送量${info.cargoCapacity}・巡航${info.cruiseKt}kt・損失リスク${info.riskLabel}` : ''}</div>${shipChips ? `<div class="chip-row" style="margin-top:3px;">${shipChips}</div>` : ''}</div>`;
          }).join('')
        : '<div class="box" style="color:#8fb7d9;">現在設定されている海上輸送航路はありません。</div>';

      const waitingShips = api.listUnassignedTransportShips ? api.listUnassignedTransportShips(strategicState, side) : [];
      const waitingEscorts = api.listUnassignedEscortShips ? api.listUnassignedEscortShips(strategicState, side) : [];
      const waitingHtml = waitingShips.length
        ? `<div class="box" style="border-color:#f59e0b;"><b>港で待機中の輸送船（未配備 ${waitingShips.length}隻）:</b><div style="font-size:9.5px;color:#9bc5e8;margin:2px 0;">建造した輸送船はここに待機します。既存航路へ増強配備（寄港地で待機していれば船団入港時に合流）、または都度輸送（片道）・新規定期航路へ配備できます。新規航路の積出港は待機港へ自動で合わせ、揚陸港・品目は下の航路設定が使われます。</div>` +
          waitingShips.map((w) => {
            const base = (strategicState.bases || []).find((b) => b.id === w.baseId);
            const sc = window.SolomonShips?.SHIP_CLASSES?.[w.classKey];
            const routeBtns = w.pendingRouteId ? '' : activeConvoys
              .filter((ac) => ac.fromBaseId === w.baseId || ac.toBaseId === w.baseId)
              .map((ac) => `<button type="button" class="chip ok" data-assign-ship="${w.fleetId}|${encodeURIComponent(w.shipName)}|${ac.id}">→ ${ac.name}へ配備</button>`).join('');
            const newBtns = w.pendingRouteId ? '' : `<button type="button" class="chip" data-assign-new="${w.fleetId}|${encodeURIComponent(w.shipName)}|oneway">都度輸送（${base?.short || w.baseId}発・片道）へ配備</button><button type="button" class="chip" data-assign-new="${w.fleetId}|${encodeURIComponent(w.shipName)}|regular">新規定期航路（${base?.short || w.baseId}発）へ配備</button>`;
            const noRouteHint = !w.pendingRouteId && !routeBtns && activeConvoys.length
              ? `<div style="font-size:9.5px;color:#fde68a;">既存航路の寄港地と待機港（${base?.short || w.baseId}）が合わないため増強配備ボタンは出ていません。新規航路ならこのまま配備できます。</div>` : '';
            return `<div style="margin-top:4px;font-size:10px;"><b>${w.shipName}</b>（${sc?.name || w.classKey}／${base?.short || w.baseId}で待機${w.pendingRouteId ? '・配備予約中' : ''}）<div class="chip-row">${routeBtns}${newBtns}${w.pendingRouteId ? `<button type="button" class="chip warn" data-detach-ship="${w.fleetId}|${encodeURIComponent(w.shipName)}">配備予約を取消</button>` : ''}</div>${noRouteHint}</div>`;
          }).join('') + `</div>`
        : '';
      const formHtml = (tpFleets.length || waitingShips.length) && portBases.length >= 2
        ? `<div class="box" style="border-color:#2dd4bf;"><b>新規・上書き 海上輸送航路の設定:</b><div style="font-size:9.5px;color:#fde68a;">担当船団に既存航路がある場合、その航路は閉じて置き換わります。</div><div style="margin-top:5px;display:grid;grid-template-columns:1fr;gap:5px;">` +
          (tpFleets.length ? `<div>担当輸送・油槽船団: ${mkSelect('ac-fleet', tpFleets.map((f) => `<option value="${f.id}">${f.name}（${(f.ships || []).filter((s) => !s.sunk).length}隻）</option>`).join(''))}</div>` : '<div style="font-size:9.5px;color:#fde68a;">待機中の輸送船を配備する場合は、上の待機船一覧のボタンを使ってください（積出港は待機港へ自動で合わせ、揚陸港・品目は下の設定が使われます）。</div>') +
          `<div style="display:flex;gap:6px;flex-wrap:wrap;"><span>積出港: ${mkSelect('ac-from', portBases.map((b) => `<option value="${b.id}" ${b.id === 'dalian' ? 'selected' : ''}>${portLabel(b)}</option>`).join(''))}</span><span>揚陸港: ${mkSelect('ac-to', portBases.map((b) => `<option value="${b.id}" ${b.id === 'kitakyushu' ? 'selected' : ''}>${portLabel(b)}</option>`).join(''))}</span></div>` +
          `<div>輸送品目の組み合わせ: ${mkSelect('ac-preset', SEA_CONVOY_PRESETS.map((p) => `<option value="${p.key}">${p.label}</option>`).join(''), 'max-width:100%;')}</div>` +
          `<div id="ac-custom-box" style="padding:4px 6px;background:rgba(10,24,40,0.7);border-radius:4px;font-size:10px;">` +
          `<div><b>カスタム往路資源:</b><div class="chip-row">${allRes.map((r, i) => `<label style="display:inline-flex;align-items:center;gap:2px;margin-right:4px;"><input type="checkbox" class="ac-out-cb" value="${r.key}" ${i < 2 ? 'checked' : ''}> ${r.short}</label>`).join('')}</div></div>` +
          `<div style="margin-top:3px;"><b>カスタム復路資源（往復時）:</b><div class="chip-row">${allRes.map((r) => `<label style="display:inline-flex;align-items:center;gap:2px;margin-right:4px;"><input type="checkbox" class="ac-ret-cb" value="${r.key}"> ${r.short}</label>`).join('')}</div></div></div>` +
          `<label style="display:inline-flex;align-items:center;gap:4px;font-size:10px;"><input type="checkbox" id="ac-oneway"> 揚陸完了後に自動解除（片道輸送）</label>` +
          (tpFleets.length ? `<button type="button" class="chip ok" style="padding:6px;font-size:11px;" id="btn-create-autoconvoy">この航路で海上輸送を開始する ▶</button>` : '') + `</div></div>`
        : '<div class="box">定期航路に割り当て可能な輸送船団・油槽船団（TP）がありません（造船画面で商船を徴用して輸送船にする、造船工廠で「特設輸送船」「油槽船」等を建造する、艦隊分離で輸送船団を編成する、のいずれかで確保してください）。</div>';

      const escortHtml = waitingEscorts.length
        ? `<div class="box" style="border-color:#38bdf8;"><b>港で待機中の護衛艦（未配備 ${waitingEscorts.length}隻）:</b>` +
          waitingEscorts.map((w) => {
            const base = (strategicState.bases || []).find((b) => b.id === w.baseId);
            const sc = window.SolomonShips?.SHIP_CLASSES?.[w.classKey];
            const routeBtns = w.pendingRouteId ? '' : activeConvoys
              .filter((ac) => ac.fromBaseId === w.baseId || ac.toBaseId === w.baseId)
              .map((ac) => `<button type="button" class="chip ok" data-assign-ship="${w.fleetId}|${encodeURIComponent(w.shipName)}|${ac.id}">→ ${ac.name}へ護衛配備</button>`).join('');
            const noRouteHint = !w.pendingRouteId && !routeBtns
              ? `<div style="font-size:9.5px;color:#fde68a;">寄港地が待機港（${base?.short || w.baseId}）と合う航路がありません。護衛艦は既存航路への増強配備のみ可能なため、寄港地へ回航するか、輸送船の新規航路を作ってからその寄港地で待機させてください。</div>` : '';
            return `<div style="margin-top:4px;font-size:10px;"><b>${w.shipName}</b>（${sc?.name || w.classKey}／${base?.short || w.baseId}で待機${w.pendingRouteId ? '・配備予約中' : ''}）<div class="chip-row">${routeBtns}${w.pendingRouteId ? `<button type="button" class="chip warn" data-detach-ship="${w.fleetId}|${encodeURIComponent(w.shipName)}">配備予約を取消</button>` : ''}</div>${noRouteHint}</div>`;
          }).join('') + `</div>` : '';
      contentHtml = `<div style="font-size:10px;color:#bde0fe;margin-bottom:6px;">設定された輸送船団は毎ターン自動で積出港・揚陸港の間を運航します。「片道輸送」を選ぶと到着・揚陸後に自動で航路を終了します。輸送船を増やすほど1便の輸送量が増え、遅い船を入れると船団速度はその船に合わせられます。護衛艦を編入すると損失リスクが下がります。河川港（武漢・重慶・マンダレー等）へも航路を引けますが、遡航できる船の大きさに制限があります（上流は小型輸送船のみ、中流は中型まで）。河川区間の輸送量は水運の容量を陸路輸送と分け合います。</div>${activeListHtml}${waitingHtml}${escortHtml}${formHtml}`;
    }

    body.innerHTML = `${topTabsHtml}${contentHtml}`;

    bindAll(body, 'data-convoy-tab', (tab) => { activeConvoyTab = tab; renderAutoConvoyModal(ctxObj); });
    bindAll(body, 'data-del-convoy', (id) => {
      if (api.removeAutoConvoyRoute?.(strategicState, id, side)) {
        addStratLog('海上輸送航路を解除しました。');
        renderAutoConvoyModal(ctxObj); updateAll();
      }
    });
    bindAll(body, 'data-assign-ship', (val) => {
      const [fleetId, shipNameEnc, routeId] = val.split('|');
      const r = api.assignShipToConvoyRoute(strategicState, { fleetId, shipName: decodeURIComponent(shipNameEnc), routeId, actorSide: side });
      if (!r.ok) return addStratLog(`配備不可: ${r.reason}`);
      addStratLog(r.joined ? `【輸送船配備】${r.shipName}が${r.routeName}の船団へ合流しました（1便輸送量${r.info.cargoCapacity}）。`
        : `【輸送船配備予約】${r.shipName}は${r.routeName}の船団が寄港したときに合流します。`, 'tech');
      renderAutoConvoyModal(ctxObj); updateAll();
    });
    bindAll(body, 'data-detach-ship', (val) => {
      const [fleetId, shipNameEnc] = val.split('|');
      const r = api.detachShipFromConvoy(strategicState, { fleetId, shipName: decodeURIComponent(shipNameEnc), actorSide: side });
      if (!r.ok) return addStratLog(`配備解除不可: ${r.reason}`);
      addStratLog(r.cancelledDetach ? `【解除予約取消】${r.shipName}の解除予約を取り消しました。`
        : r.cancelledReservation ? `【配備予約取消】${r.shipName}の配備予約を取り消しました。`
        : r.reserved ? `【配備解除予約】${r.shipName}は次の寄港で船団を離れて港待機へ戻ります。`
        : `【輸送船配備解除】${r.shipName}は港待機へ戻りました。`, 'tech');
      renderAutoConvoyModal(ctxObj); updateAll();
    });
    bindAll(body, 'data-assign-new', (val) => {
      const [fleetId, shipNameEnc, mode] = val.split('|');
      if (!$('ac-from') || !$('ac-to') || !$('ac-preset')) return addStratLog('揚陸港・品目の設定欄がありません（友好港が2つ未満のため航路を設定できません）。');
      // 積出港は待機港へ自動で合わせる（揚陸港が待機港なら選んでいた2港を入れ替える）
      const srcFleet = (strategicState.fleets || []).find((f) => f.id === fleetId);
      let adjustedNote = '';
      if (srcFleet?.dockedBaseId && $('ac-from').value !== srcFleet.dockedBaseId) {
        const dockBase = (strategicState.bases || []).find((b) => b.id === srcFleet.dockedBaseId);
        if ($('ac-to').value === srcFleet.dockedBaseId) $('ac-to').value = $('ac-from').value;
        $('ac-from').value = srcFleet.dockedBaseId;
        adjustedNote = `積出港を待機港（${dockBase?.short || srcFleet.dockedBaseId}）に合わせて`;
      }
      const oneWay = mode === 'oneway';
      const preset = SEA_CONVOY_PRESETS.find((p) => p.key === $('ac-preset').value) || SEA_CONVOY_PRESETS[0];
      const outRes = preset.out || Array.from(body.querySelectorAll('.ac-out-cb:checked')).map((el) => el.value);
      const retRes = oneWay ? [] : (preset.ret || Array.from(body.querySelectorAll('.ac-ret-cb:checked')).map((el) => el.value));
      const r = api.createConvoyRouteForShip(strategicState, {
        fleetId, shipName: decodeURIComponent(shipNameEnc), actorSide: side,
        fromBaseId: $('ac-from').value, toBaseId: $('ac-to').value,
        outboundResources: outRes, returnResources: retRes, oneWay
      });
      if (!r.ok) return addStratLog(`配備不可: ${r.reason}`);
      addStratLog(`【輸送船配備】${adjustedNote}${r.shipName}を${oneWay ? '都度輸送（片道）' : '定期航路'}「${r.route.name}」へ配備しました。`, 'tech');
      renderAutoConvoyModal(ctxObj); updateAll();
    });
    bindAll(body, 'data-del-landconvoy', (id) => {
      if (api.removeLandConvoyRoute?.(strategicState, id, side)) {
        addStratLog('陸路・鉄道定期輸送ルートを解除しました。');
        renderAutoConvoyModal(ctxObj); updateAll();
      }
    });

    if ($('ac-preset') && $('ac-custom-box')) {
      const syncCustomBox = () => { $('ac-custom-box').style.display = $('ac-preset').value === 'custom' ? 'block' : 'none'; };
      $('ac-preset').onchange = syncCustomBox;
      syncCustomBox();
    }

    if ($('btn-create-autoconvoy')) {
      $('btn-create-autoconvoy').onclick = () => {
        if (!$('ac-fleet') || !$('ac-from') || !$('ac-to') || !$('ac-preset')) return addStratLog('配備可能な輸送船団がありません。待機船一覧のボタンを使ってください。');
        const oneWay = Boolean($('ac-oneway')?.checked);
        const pKey = $('ac-preset').value;
        const preset = SEA_CONVOY_PRESETS.find((p) => p.key === pKey) || SEA_CONVOY_PRESETS[0];
        const outRes = preset.out || Array.from(body.querySelectorAll('.ac-out-cb:checked')).map((el) => el.value);
        const retRes = oneWay ? [] : (preset.ret || Array.from(body.querySelectorAll('.ac-ret-cb:checked')).map((el) => el.value));
        const r = api.createAutoConvoyRoute(strategicState, {
          fleetId: $('ac-fleet').value,
          fromBaseId: $('ac-from').value,
          toBaseId: $('ac-to').value,
          outboundResources: outRes,
          returnResources: retRes,
          oneWay
        });
        if (!r.ok) return addStratLog(`海上航路設定不可: ${r.reason}`);
        addStratLog(`【海上輸送設定】${r.route.name}の運航を開始しました。`, 'tech');
        renderAutoConvoyModal(ctxObj); updateAll();
      };
    }

    if ($('lc-from') && $('lc-to')) {
      const updatePathPreview = () => {
        const pv = $('lc-path-preview');
        if (!pv || !api.findLandTransportPath) return;
        const pInfo = api.findLandTransportPath(strategicState, $('lc-from').value, $('lc-to').value, side);
        pv.innerHTML = !pInfo
          ? '<span style="color:#f87171;">[警告] 支配下の陸路・鉄道網で接続されていない区間です。</span>'
          : `経路: <b>${pInfo.pathSummary}</b> ／ 種別: <b style="color:#fde68a;">${pInfo.allRail ? '全線鉄道（高速・大容量）' : pInfo.hasRail ? '鉄道＋道路併用' : '一般道路'}</b> ／ 距離: <b>${pInfo.totalNm}nm</b>（所要 <b>${pInfo.transitTurns}T</b>・1便上限 <b>${pInfo.batchCapacity}</b>）`;
      };
      $('lc-from').onchange = updatePathPreview;
      $('lc-to').onchange = updatePathPreview;
      updatePathPreview();
    }

    if ($('btn-create-landconvoy')) {
      $('btn-create-landconvoy').onclick = () => {
        const checkedRes = Array.from(body.querySelectorAll('.lc-res-cb:checked')).map((el) => el.value);
        const r = api.createLandConvoyRoute(strategicState, {
          fromBaseId: $('lc-from').value,
          toBaseId: $('lc-to').value,
          resources: checkedRes,
          reserveMin: Number($('lc-reserve')?.value || 0),
          oneWay: Boolean($('lc-oneway')?.checked)
        });
        if (!r.ok) return addStratLog(`陸路輸送設定不可: ${r.reason}`);
        addStratLog(`【陸路定期輸送設定】${r.route.name}（${r.pathInfo.pathSummary}・所要${r.pathInfo.transitTurns}T）を開始しました。`, 'tech');
        renderAutoConvoyModal(ctxObj); updateAll();
      };
    }

    openModal('convoy-modal');
  }

  function openFerryModal(fromBase, ctxObj) {
    const api = global.SolomonLogistics, airApi = global.SolomonAircraft, { strategicState, addStratLog, updateAll } = ctxObj;
    if (!fromBase || !airApi) return;
    const side = strategicState.playerSide || 'JP', airEntries = Object.entries(fromBase.airUnits || {}).filter(([, c]) => c > 0), body = $('ferry-modal-body');
    const isAllyOrigin = fromBase.owner !== side;
    const visibleEntries = isAllyOrigin ? airEntries.filter(([ak]) => airApi.AIRCRAFT_TYPES?.[ak]?.owner === side) : airEntries;
    if (isAllyOrigin && !visibleEntries.length) { body.innerHTML = `<div class="box">${fromBase.short}は同盟国の基地です。同盟機の移転は同盟国が担当します（自軍機の空輸受入は可能です）。</div>`; return openModal('ferry-modal'); }
    $('ferry-modal-title').textContent = `基地間自力空輸（出発: ${fromBase.short}）`;

    if (!airEntries.length) { body.innerHTML = `<div class="box">${fromBase.short}には空輸可能な航空機が配備されていません。</div>`; return openModal('ferry-modal'); }

    const techRangeMul = strategicState.factions?.[side]?.techBonuses?.airRangeMul || 1.0;
    const friendlyBases = (strategicState.bases || []).filter((b) => b.id !== fromBase.id && (isAllyOrigin ? b.owner === side : (isFriendlyOwner(b.owner, side) || b.accessOwner === side)) && ['airfield', 'seaplane'].includes(b.airType) && (b.airbaseLv || 0) > 0);

    const rowsHtml = visibleEntries.map(([ak, cnt]) => {
      const sp = airApi.AIRCRAFT_TYPES?.[ak], maxFerryNm = Math.round((sp?.rangeNm || 350) * 2.0 * techRangeMul);
      const reachable = friendlyBases
        .filter((b) => !(b.airType === 'seaplane' && !sp?.isSeaplane) && !(b.airType === 'airfield' && (b.runwayDamage || 0) >= 85))
        .map((b) => ({ b, dist: Math.round(api.calcNauticalMiles(fromBase.lat, fromBase.lon, b.lat, b.lon)) }))
        .filter((x) => x.dist <= maxFerryNm)
        .sort((a, b) => a.dist - b.dist);

      const destBtns = reachable.length
        ? reachable.map(({ b, dist }) => `<button type="button" class="chip ok" data-exec-ferry="${ak}:${b.id}:${Math.min(6, cnt)}">→ ${b.short} (${dist}nm${dist > 600 && !sp?.isSeaplane && !sp?.isLarge ? '[長距離]' : ''})</button>`).join('')
        : `<span style="font-size:9.5px;color:#94a3b8;">フェリー航続限界（${maxFerryNm}nm）内に到着可能な味方航空基地がありません</span>`;
      return `<div class="tree-node"><div style="display:flex;justify-content:space-between;"><b>${sp?.name || ak}（配備 ${cnt}機）</b><span style="color:#7dd3fc;">増槽フェリー限界: ${maxFerryNm}nm</span></div><div class="chip-row">${destBtns}</div></div>`;
    }).join('');

    body.innerHTML = `<div class="box">出発基地 航空機燃料: <b>${fromBase.avgas ?? fromBase.fuel}</b> ｜ 行動半径の2倍以内の味方航空基地へ最大6機単位で自力空輸します。</div>${rowsHtml}`;
    bindAll(body, 'data-exec-ferry', (val) => {
      const [ak, toId, cntStr] = val.split(':'), toBase = (strategicState.bases || []).find((b) => b.id === toId);
      const r = api.ferryAircraftBetweenBases(strategicState, fromBase, toBase, ak, Number(cntStr), side);
      if (!r.ok) return addStratLog(`空輸不可: ${r.reason}`);
      addStratLog(r.summary, 'tech'); openFerryModal(fromBase, ctxObj); updateAll();
    });
    openModal('ferry-modal');
  }

  function renderFactoryAndPoolModal(ctxObj, presetBaseId = null, presetTab = null) {
    const api = global.SolomonLogistics, world = global.SolomonStrategicWorld, shipApi = global.SolomonShips, airApi = global.SolomonAircraft, groundApi = global.SolomonGround;
    const { strategicState, addStratLog, updateAll, getSelection, setSelection } = ctxObj;
    if (presetTab) activeFactoryTab = presetTab;

    const side = strategicState.playerSide || 'JP', pool = api.ensureStrategicStockpile(strategicState);
    const ownBases = (strategicState.bases || []).filter((b) => b.owner === side).sort((a, b) => (world.isHomelandBase?.(b, side) ? 1 : 0) - (world.isHomelandBase?.(a, side) ? 1 : 0));
    factoryBaseId = resolveActiveBase(ownBases, getSelection(), presetBaseId, factoryBaseId);

    const activeBase = ownBases.find((b) => b.id === factoryBaseId) || ownBases[0];
    const isHomeland = Boolean(world.isHomelandBase?.(activeBase, side)), body = $('factory-modal-body');
    if (!activeBase) { body.innerHTML = '<div class="box">自軍拠点が見つかりません。</div>'; return openModal('factory-modal'); }

    const baseSelectorHtml = `<div class="box"><b>作業拠点選択:</b> <span style="font-size:10px;color:${isHomeland ? '#4ade80' : '#ffa39e'};font-weight:bold;">${isHomeland ? '[本土拠点] 国家備蓄出し入れ・工場発注可' : '[外地拠点] 国家備蓄からの出し入れ不可・本土拠点を選択してください'}</span>` +
      `<div class="chip-row" style="max-height:54px;overflow-y:auto;">${ownBases.map((b) => `<button type="button" class="chip ${b.id === activeBase.id ? 'active' : ''}" data-fac-base="${b.id}">${world.isHomelandBase?.(b, side) ? '[本土]' : ''}${b.short}</button>`).join('')}</div>` +
      `<div style="margin-top:4px;font-size:10px;color:#9bc5e8;">${activeBase.name} 工業資材: 鉄鋼<b>${activeBase.iron ?? 0}</b> / アルミ<b>${activeBase.aluminum ?? 0}</b> / 航燃<b>${activeBase.avgas ?? 0}</b> / 軽油<b>${activeBase.diesel ?? 0}</b> / 弾薬<b>${activeBase.ammo ?? 0}</b></div></div>`;

    const tabHtml = `<div class="hoi-tabs">${[['pool', '国家備蓄（配備・回収・解体・供与）'], ['aircraft', '航空機工場（アルミ・航燃消費）'], ['ground', '陸軍工廠（鉄鋼・軽油消費）'], ['rail', '鉄道車両（機関車・貨車）']].map(([k, lbl]) => `<button type="button" class="hoi-tab ${activeFactoryTab === k ? 'active' : ''}" data-fac-tab="${k}">${lbl}</button>`).join('')}</div>`;
    const allQueue = strategicState.factoryQueue || [], baseQueue = allQueue.filter((q) => q.baseId === activeBase.id && (q.owner || side) === side);
const occupiedLines = allQueue.filter((q) => q.baseId === activeBase.id).length;
    const maxLines = api.getFactoryMaxLines ? api.getFactoryMaxLines(activeBase) : Math.min(6, Math.max(2, activeBase.industry?.militaryFactory || 2));

    let contentHtml = '';
    if (activeFactoryTab === 'rail') {
      const hist = window.SolomonHistorical;
      const milLv = activeBase.industry?.militaryFactory || 0;
      const queueHtml = `<div class="box"><b>${activeBase.short} 軍需工場Lv${milLv} 稼働ライン（自軍${baseQueue.length}件／占有${occupiedLines}/${maxLines}ライン）:</b> ${baseQueue.length ? baseQueue.map((q) => `${q.itemName}×${q.lotSize}${q.unitLabel}(残${q.daysLeft}日)${['railLocomotive', 'railWagon'].includes(q.kind) ? ` <button type="button" class="chip warn" data-cancel-rail="${q.id}">取消</button>` : ''}`).join(' ／ ') : '待機中'}</div>`;
      const cards = ['railLocomotive', 'railWagon'].map((kind) => {
        const spec = hist?.abstractProductionSpec?.(strategicState, side, kind);
        if (!spec) return '';
        const ratio = Math.round(spec.current / Math.max(1, spec.base) * 100);
        return `<div class="tree-node"><div style="display:flex;justify-content:space-between;align-items:center;"><b>${spec.label}</b><span style="font-size:10px;color:#7dd3fc;">保有 <b>${Math.round(spec.current).toLocaleString()}</b>両（初期比${ratio}%）${spec.queued ? `・生産中${spec.queued}両` : ''}</span></div>` +
          `<div style="font-size:9.5px;color:#9bc5e8;margin:2px 0;">1ロット${spec.lotSize}両。完成分が鉄道輸送能力へ反映されます（上限${spec.cap.toLocaleString()}両）。摩耗で少しずつ減るため、定期的な補充が必要です。</div>` +
          `<div class="chip-row"><button type="button" class="chip ok" data-order-rail="${kind}" ${isHomeland && milLv > 0 ? '' : `disabled title="${!isHomeland ? '外地拠点では発注できません（本土拠点を選択）' : '軍需工場がありません'}"`}>${isHomeland && milLv > 0 ? '' : (!isHomeland ? '発注不可（外地拠点）: ' : '発注不可（軍需工場なし）: ')}${spec.lotSize}両 生産発注（名目約${spec.days}日・工作機械等で変動 / 鉄鋼${spec.cost.iron}・石炭${spec.cost.coal || 0}・工作機械${spec.machineTools}・熟練工${spec.skilled}・人的資源${spec.manpower}）</button></div></div>`;
      }).join('');
      contentHtml = `${queueHtml}<div style="font-size:10px;color:#bde0fe;margin-bottom:6px;">機関車・貨車は軍需工場ラインを使って生産します。航空機・陸軍兵器と同じラインを奪い合うため、鉄道隘路が深刻なときに優先してください。</div><div class="grid-2">${cards}</div>`;
    } else if (activeFactoryTab === 'aircraft' || activeFactoryTab === 'ground') {
      const isAir = activeFactoryTab === 'aircraft';
      const rawCatalog = isAir ? (world.getAvailableAircraftCatalog?.(strategicState, side) || []) : (world.getAvailableGroundCatalog?.(strategicState, side) || []);
      const prodMul = window.SolomonTechTree?.industryProdMulOf?.(strategicState.factions, side) || 1.0, milLv = activeBase.industry?.militaryFactory || 0;

      const filterDefs = isAir
        ? [['all', 'すべて'], ['fighter', '戦闘機'], ['diveBomber', '急降下爆撃'], ['torpedoBomber', '艦攻・雷撃'], ['levelBomber', '陸上攻撃機'], ['recon', '偵察・飛行艇・他']]
        : [['all', 'すべて'], ['armor', '戦車・装甲車'], ['artillery', '野砲・重砲'], ['antiAir', '高射砲・機関砲'], ['infantry', '歩兵・工兵・他']];
      const activeKey = isAir ? activeAirFilter : activeGroundFilter;
      const filterBarHtml = mkFilterBar(filterDefs, activeKey, isAir ? 'data-air-filter' : 'data-ground-filter', '0 0 4px 0');

      const filteredCatalog = activeKey === 'all' ? rawCatalog : rawCatalog.filter((entry) => {
        if (isAir) {
          const cat = airApi?.AIRCRAFT_TYPES?.[entry.airKey]?.category || entry.category || 'fighter';
          return activeKey === 'recon' ? !['fighter', 'diveBomber', 'torpedoBomber', 'levelBomber'].includes(cat) : cat === activeKey;
        }
        const cat = groundApi?.GROUND_WEAPON_TYPES?.[entry.weaponKey]?.category || entry.category || 'artillery';
        if (activeKey === 'artillery') return ['artillery', 'coastalArtillery'].includes(cat);
        return activeKey === 'infantry' ? !['armor', 'artillery', 'coastalArtillery', 'antiAir'].includes(cat) : cat === activeKey;
      });

      const queueHtml = `<div class="box"><b>${activeBase.short} 軍需工場Lv${milLv}${api.effectiveIndustryLv && api.effectiveIndustryLv(activeBase, 'militaryFactory') !== milLv ? `（実効${api.effectiveIndustryLv(activeBase, 'militaryFactory')}）` : ''} 稼働ライン（自軍${baseQueue.length}件／占有${occupiedLines}/${maxLines}ライン）:</b> ${baseQueue.length ? baseQueue.map((q) => `${q.itemName}×${q.lotSize}${q.unitLabel}(残${q.daysLeft}日)${['aircraft','ground'].includes(q.kind)?` <button type="button" class="chip warn" data-cancel-factory="${q.id}" title="生産を取消します（進捗が浅いほど資材・労働力の返還率が高い）">取消</button>`:''}`).join(' ／ ') : '待機中'}</div>`;
      const cardsHtml = milLv <= 0
        ? '<div class="box warn-text">この拠点には軍需工場施設がありません（京浜・横須賀・中京・大阪・神戸・呉・北九州・佐世保・長崎・舞鶴・室蘭を選択してください）。</div>'
        : `<div class="grid-2">${filteredCatalog.map((entry) => {
            const key = isAir ? entry.airKey : entry.weaponKey, spec = isAir ? airApi?.AIRCRAFT_TYPES?.[key] : groundApi?.GROUND_WEAPON_TYPES?.[key];
            const effDays = Math.max(6, Math.round(entry.buildDays / (Math.sqrt(prodMul) * (api.getMachineToolFactor ? api.getMachineToolFactor(activeBase) : 1) * (window.SolomonHistorical?.allocationFactor?.(strategicState, side, isAir ? 'aircraft' : 'army') ?? 1)))), inPool = (isAir ? pool.aircraft[key] : pool.weapons[key]) || 0, rc = entry.resourceCost || {};
            const costStr = isAir ? `アルミ${rc.aluminum || 60}・鉄鋼${rc.iron || 25}・航燃${rc.avgas || 35}・弾薬${rc.ammo || 40}` : `鉄鋼${rc.iron || 60}・軽油${rc.diesel || 30}・弾薬${rc.ammo || 45}`;
            const eraYear = strategicState.eraYear || 1935;
            const successorName = entry.successorKey ? (isAir ? airApi?.AIRCRAFT_TYPES?.[entry.successorKey]?.name : groundApi?.GROUND_WEAPON_TYPES?.[entry.successorKey]?.name) : null;
            const windowText = Number.isFinite(entry.maxYear) && entry.maxYear < 1949
              ? `生産可能：${entry.minYear}〜${entry.maxYear}年${entry.maxYear <= eraYear ? '（今年で生産終了）' : entry.maxYear === eraYear + 1 ? '（来年で生産終了）' : ''}${successorName ? `／後継：${successorName}` : ''}`
              : `生産可能：${entry.minYear}年〜（終了予定なし）${successorName ? `／後継：${successorName}` : ''}`;
            return `<div class="tree-node"><div style="display:flex;justify-content:space-between;align-items:center;"><b>${spec?.name || key}</b><span style="font-size:10px;color:#7dd3fc;">備蓄在庫: <b>${inPool}</b>${isAir ? '機' : '門/両'}</span></div><div style="font-size:9.5px;color:#9bc5e8;margin:2px 0;">${isAir ? `速度${spec?.speedKt || 0}kt / 半径${spec?.rangeNm || 0}nm / ${spec?.traitLabel || ''}` : (spec?.note || '')}</div><div style="font-size:9.5px;color:#fbbf24;margin:2px 0;">${windowText}</div><div class="chip-row"><button type="button" class="chip ok" data-order-fac="${activeFactoryTab}:${key}" ${isHomeland ? '' : 'disabled title="外地拠点では発注できません（本土拠点を選択）"'}>${isHomeland ? '' : '発注不可（外地拠点）: '}${entry.lotSize}${isAir ? '機' : '門/両'} 生産発注（${effDays}日 / ${costStr}）</button></div></div>`;
          }).join('') || '<div class="box">生産可能な兵器がありません。</div>'}</div>`;
      contentHtml = `${queueHtml}${filterBarHtml}${cardsHtml}`;
    } else {
      const dockedFleets = (strategicState.fleets || []).filter((f) => f.owner === side && f.dockedBaseId === activeBase.id);
      const carrierShips = dockedFleets.flatMap((f) => (f.ships || []).filter((sh) => !sh.sunk && (shipApi?.SHIP_CLASSES?.[sh.classKey]?.airCap || 0) > 0).map((sh) => ({ fleet: f, ship: sh, sc: shipApi.SHIP_CLASSES[sh.classKey] })));
      const targetOptions = [
        `<option value="base">${activeBase.short} 基地航空隊（現在 ${Object.values(activeBase.airUnits || {}).reduce((a, c) => a + c, 0)}/${(activeBase.airbaseLv || 0) * (activeBase.airType === 'airfield' ? 24 : 12)}機）</option>`,
        ...carrierShips.map(({ fleet, ship, sc }) => `<option value="ship:${fleet.id}:${ship.name}">[艦載] ${ship.name}（${fleet.short} / ${Object.values(ship.airUnits || {}).reduce((a, c) => a + c, 0)}/${sc.airCap}機）</option>`)
      ];
      if (!['base', ...carrierShips.map(({ fleet, ship }) => `ship:${fleet.id}:${ship.name}`)].includes(poolTargetSpec)) poolTargetSpec = 'base';

      const allyCands = (api.ALL_FACTIONS || []).filter((c) => c !== side && isFriendlyOwner(c, side)); if (!allyCands.includes(poolDonateSide)) poolDonateSide = allyCands[0] || ''; const allyOptions = allyCands.map((c) => `<option value="${c}" ${poolDonateSide === c ? 'selected' : ''}>${api.ownerLabel(c)}</option>`).join('') || '<option value="">供与先なし</option>';
      const ownQueue = allQueue.filter((q) => (q.owner || side) === side); const activeQueueBanner = ownQueue.length? `<div class="box" style="border-color:#d48806;"><b>[本土工場生産中]（完了後備蓄へ入れる）:</b> ${ownQueue.map((q) => { const qb = (strategicState.bases || []).find((b) => b.id === q.baseId); const lost = qb && qb.owner!== side; return `[${q.baseShort}] ${q.itemName}×${q.lotSize}${q.unitLabel}(残${q.daysLeft}日)${lost? '（拠点喪失のため取消不可）': ['aircraft','ground'].includes(q.kind)? ` <button type="button" class="chip warn" data-cancel-factory="${q.id}">取消</button>`: ['railLocomotive','railWagon'].includes(q.kind)? ` <button type="button" class="chip warn" data-cancel-rail="${q.id}">取消</button>`: ''}`;}).join(' ／ ')}</div>`: '';
      const targetBarHtml = `<div class="box" style="border-color:#38bdf8;"><div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;"><span><b>航空機配備先:</b> ${mkSelect('sel-pool-target', targetOptions.join(''))}</span><span><b>供与先同盟国:</b> ${mkSelect('sel-pool-donate', allyOptions)}</span></div></div>`;

      const airEntries = Object.entries(pool.aircraft || {}).filter(([, cnt]) => cnt > 0);
      const airPoolHtml = airEntries.length
        ? airEntries.map(([ak, cnt]) => {
            const sp = airApi?.AIRCRAFT_TYPES?.[ak];
            return `<div class="tree-node"><div style="display:flex;justify-content:space-between;align-items:center;"><b>[航空機] ${sp?.name || ak}</b><span style="color:#ffe58f;font-weight:bold;">備蓄在庫: ${cnt}機</span></div><div style="font-size:9.5px;color:#9bc5e8;">速度${sp?.speedKt || 0}kt / 半径${sp?.rangeNm || 0}nm / ${sp?.traitLabel || ''}</div><div class="chip-row"><button type="button" class="chip ok" data-pool-deploy="aircraft:${ak}:6" ${isHomeland && cnt >= 6 ? '' : `disabled title="${!isHomeland ? '外地拠点では配備できません（本土拠点を選択）' : '備蓄在庫が6機未満です'}"`}>6機配備${isHomeland && cnt >= 6 ? '' : (!isHomeland ? '（外地拠点）' : '（在庫不足）')}</button><button type="button" class="chip ok" data-pool-deploy="aircraft:${ak}:12" ${isHomeland && cnt >= 12 ? '' : `disabled title="${!isHomeland ? '外地拠点では配備できません（本土拠点を選択）' : '備蓄在庫が12機未満です'}"`}>12機配備${isHomeland && cnt >= 12 ? '' : (!isHomeland ? '（外地拠点）' : '（在庫不足）')}</button><button type="button" class="chip drill" data-pool-donate="aircraft:${ak}:6" ${isHomeland && cnt >= 6 ? '' : `disabled title="${!isHomeland ? '外地拠点では実施できません（本土拠点を選択）' : '備蓄在庫が6機未満です'}"`}>同盟国へ6機供与(+戦訓)${isHomeland && cnt >= 6 ? '' : (!isHomeland ? '（外地拠点）' : '（在庫不足）')}</button><button type="button" class="chip warn" data-pool-scrap="aircraft:${ak}:6" ${isHomeland && cnt >= 6 ? '' : `disabled title="${!isHomeland ? '外地拠点では実施できません（本土拠点を選択）' : '備蓄在庫が6機未満です'}"`}>6機解体(アルミ/鉄還元)${isHomeland && cnt >= 6 ? '' : (!isHomeland ? '（外地拠点）' : '（在庫不足）')}</button></div></div>`;
          }).join('')
        : '<div class="box" style="color:#8fb7d9;">国家備蓄に未配備の航空機はありません。</div>';

      const deployedAirRows = [
        ...Object.entries(activeBase.airUnits || {}).filter(([, c]) => c > 0).map(([ak, cnt]) => ({ src: 'base', label: `${activeBase.short}基地`, ak, cnt })),
        ...carrierShips.flatMap(({ fleet, ship }) => Object.entries(ship.airUnits || {}).filter(([, c]) => c > 0).map(([ak, cnt]) => ({ src: `ship:${fleet.id}:${ship.name}`, label: `[艦]${ship.name}`, ak, cnt })))
      ];
      const retrieveAirHtml = isHomeland && deployedAirRows.length
        ? `<div class="box"><b>本土配備機・在泊艦載機の備蓄へ戻す:</b><div class="chip-row">${deployedAirRows.map((r) => {
            const shortName = airApi?.AIRCRAFT_TYPES?.[r.ak]?.short || r.ak;
            return `<button type="button" class="chip" data-pool-retrieve="aircraft:${r.ak}:${r.src}:${Math.min(6, r.cnt)}">${r.label}: ${shortName}(${r.cnt}機) → 6機回収</button>` + (r.cnt > 6 ? `<button type="button" class="chip active" data-pool-retrieve="aircraft:${r.ak}:${r.src}:${r.cnt}">全${r.cnt}機回収</button>` : '');
          }).join('')}</div></div>`
        : '';

      const wpEntries = Object.entries(pool.weapons || {}).filter(([, cnt]) => cnt > 0);
      const wpPoolHtml = wpEntries.length
        ? wpEntries.map(([wk, cnt]) => {
            const wp = groundApi?.GROUND_WEAPON_TYPES?.[wk];
            return `<div class="tree-node"><div style="display:flex;justify-content:space-between;align-items:center;"><b>[陸戦兵器] ${wp?.name || wk}</b><span style="color:#ffe58f;font-weight:bold;">備蓄在庫: ${cnt}門/両</span></div><div style="font-size:9.5px;color:#9bc5e8;">${wp?.note || ''}</div><div class="chip-row"><button type="button" class="chip ok" data-pool-deploy="ground:${wk}:4" ${isHomeland && cnt >= 4 ? '' : `disabled title="${!isHomeland ? '外地拠点では配備できません（本土拠点を選択）' : '備蓄在庫が4未満です'}"`}>${activeBase.short}守備隊へ4配備${isHomeland && cnt >= 4 ? '' : (!isHomeland ? '（外地拠点）' : '（在庫不足）')}</button><button type="button" class="chip drill" data-pool-donate="ground:${wk}:4" ${isHomeland && cnt >= 4 ? '' : `disabled title="${!isHomeland ? '外地拠点では実施できません（本土拠点を選択）' : '備蓄在庫が4未満です'}"`}>同盟国へ4供与(+戦訓)${isHomeland && cnt >= 4 ? '' : (!isHomeland ? '（外地拠点）' : '（在庫不足）')}</button><button type="button" class="chip warn" data-pool-scrap="ground:${wk}:4" ${isHomeland && cnt >= 4 ? '' : `disabled title="${!isHomeland ? '外地拠点では実施できません（本土拠点を選択）' : '備蓄在庫が4未満です'}"`}>4解体(鉄鋼還元)${isHomeland && cnt >= 4 ? '' : (!isHomeland ? '（外地拠点）' : '（在庫不足）')}</button></div></div>`;
          }).join('')
        : '<div class="box" style="color:#8fb7d9;">国家備蓄に未配備の陸戦兵器はありません。</div>';

      const baseEqChips = (activeBase.groundUnits || []).filter((u) => u.owner === side && !u.marching).flatMap((u) =>
        Object.entries(u.equipment || {}).filter(([, cnt]) => cnt > 0).map(([wk, cnt]) => `<button type="button" class="chip" data-pool-retrieve="ground:${wk}:base:${Math.min(4, cnt)}">${groundApi?.GROUND_WEAPON_TYPES?.[wk]?.name || '不明な兵器'}(${cnt}) → 回収</button>`)
      );
      const retrieveWpHtml = isHomeland && baseEqChips.length ? `<div class="box"><b>${activeBase.short}駐留部隊の装備回収:</b><div class="chip-row">${baseEqChips.join('')}</div></div>` : '';

      contentHtml = `${activeQueueBanner}${targetBarHtml}<div style="font-weight:bold;color:#7dd3fc;margin:4px 0;">未配備航空機の備蓄</div>${airPoolHtml}${retrieveAirHtml}<div style="font-weight:bold;color:#7dd3fc;margin:6px 0 4px;">未配備陸戦兵器の備蓄</div>${wpPoolHtml}${retrieveWpHtml}`;
    }

    const runPoolAction = (res) => { if (!res.ok) return addStratLog(res.reason, 'combat', { failure: true }); addStratLog(res.summary, 'tech'); renderFactoryAndPoolModal(ctxObj); updateAll(); };

    body.innerHTML = `${baseSelectorHtml}${tabHtml}${contentHtml}`;
    bindAll(body, 'data-fac-base', (id) => { factoryBaseId = id; setSelection('base', id); renderFactoryAndPoolModal(ctxObj, id); });
    bindAll(body, 'data-fac-tab', (t) => { activeFactoryTab = t; renderFactoryAndPoolModal(ctxObj); });
    bindAll(body, 'data-air-filter', (fk) => { activeAirFilter = fk; renderFactoryAndPoolModal(ctxObj); });
    bindAll(body, 'data-ground-filter', (fk) => { activeGroundFilter = fk; renderFactoryAndPoolModal(ctxObj); });
    if ($('sel-pool-target')) { $('sel-pool-target').value = poolTargetSpec; $('sel-pool-target').onchange = (e) => { poolTargetSpec = e.target.value; }; }
    if ($('sel-pool-donate')) { $('sel-pool-donate').value = poolDonateSide; $('sel-pool-donate').onchange = (e) => { poolDonateSide = e.target.value; }; }
    bindAll(body, 'data-order-fac', (val) => { const [kind, key] = val.split(':'), r = api.startFactoryProduction(strategicState, activeBase, kind, key); if (!r.ok) return addStratLog(`生産発注不可: ${r.reason}`); addStratLog(`【工場生産発注】${activeBase.short}にて「${r.job.itemName}」${r.job.lotSize}${r.job.unitLabel}の生産を開始（工期${r.job.daysLeft}日）。`, 'tech'); renderFactoryAndPoolModal(ctxObj); updateAll(); });
    bindAll(body, 'data-order-rail', (kind) => { const r = api.startRailVehicleProduction(strategicState, activeBase, kind); if (!r.ok) return addStratLog(`生産発注不可: ${r.reason}`); addStratLog(`【鉄道車両発注】${activeBase.short}にて「${r.job.itemName}」${r.job.lotSize}両の生産を開始（工期${r.job.daysLeft}日）。`, 'tech'); renderFactoryAndPoolModal(ctxObj); updateAll(); });
    bindAll(body, 'data-cancel-rail', async (id) => { const q = (strategicState.factoryQueue || []).find((x) => x.id === id); if (!q) return; const progress = Math.max(0, Math.min(1, 1 - (q.daysLeft || 0) / Math.max(1, q.totalDays || 1))); if (!await window.confirmDialog(`${q.itemName}×${q.lotSize}${q.unitLabel || ''}の生産を取消しますか？進捗約${Math.round(progress * 100)}%のため、資材・労働力の一部が逓減返還されます。`)) return; const r = api.cancelRailVehicleProduction?.(strategicState, id, side); if (!r?.ok) return addStratLog(`取消不可: ${r?.reason || '不明'}`); addStratLog(`【生産取消】${r.summary}`, 'tech'); renderFactoryAndPoolModal(ctxObj); updateAll(); });
    bindAll(body, 'data-cancel-factory', async (id) => {
      const q = (strategicState.factoryQueue || []).find((x) => x.id === id); if (!q) return;
      const progress = Math.max(0, Math.min(1, 1 - (q.daysLeft || 0) / Math.max(1, q.totalDays || 1)));
      const hasPaid = Boolean(q.paidCost || q.resourceSources || q.paidMachineTools || q.paidSkilled || q.paidManpower);
if (!await window.confirmDialog(`${q.itemName}×${q.lotSize}${q.unitLabel || ''}の生産を取消しますか？進捗約${Math.round(progress * 100)}%のため、${hasPaid? `資材の約${Math.round((0.9 - 0.5 * progress) * 100)}%と労働力の約${Math.round((0.9 - 0.4 * progress) * 100)}%が返還されます`: '支払い記録がないため返還はありません（ラインの解放のみ）'}。生産ラインが空きます。`)) return;
      const r = api.cancelFactoryProduction?.(strategicState, id, side);
      if (!r?.ok) return addStratLog(`取消不可: ${r?.reason || '不明'}`);
      addStratLog(`【生産取消】${r.summary}`, 'tech'); renderFactoryAndPoolModal(ctxObj); updateAll();
    });
    bindAll(body, 'data-pool-deploy', (val) => { const [kind, key, cnt] = val.split(':'); runPoolAction(api.deployFromStockpile(strategicState, activeBase, kind, key, kind === 'aircraft' ? poolTargetSpec : 'base', Number(cnt))); });
    bindAll(body, 'data-pool-retrieve', (val) => { const p = val.split(':'); runPoolAction(api.retrieveToStockpile(strategicState, activeBase, p[0], p[1], p.slice(2, -1).join(':'), Number(p[p.length - 1]))); });
    bindAll(body, 'data-pool-scrap', (val) => { const [kind, key, cnt] = val.split(':'); runPoolAction(api.scrapFromStockpile(strategicState, activeBase, kind, key, Number(cnt))); });
    bindAll(body, 'data-pool-donate', (val) => { const [kind, key, cnt] = val.split(':'); runPoolAction(api.donateFromStockpile(strategicState, activeBase, poolDonateSide, kind, key, Number(cnt))); });

    openModal('factory-modal');
  }

  function renderDockModal(ctxObj) {
    const api = global.SolomonLogistics, world = global.SolomonStrategicWorld, shipApi = global.SolomonShips;
    const { strategicState, addStratLog, updateAll, getSelection, setSelection } = ctxObj;
    const side = strategicState.playerSide;
     // 条約港停泊中でも造船・修理の対象にはしない（停泊と最低限の補給のみ。
     // 非友好港の備蓄正確値・修理/改装ボタンへ到達させない。2026-12-23）
     const canOperateDock = (b) => (isFriendlyOwner(b.owner, side) || b.accessOwner === side) && b.isPort !== false && (b.portLv || 0) >= 1 && ((!b.riverPort && ((b.portLv || 0) >= 2 || Boolean(api.getDockedRepairShipBonus?.(strategicState, b)?.hasRepairShip)))
// 自軍艦在泊の友好港は常に対象（修理取消・スクラップ不可理由へ到達できるように）
|| (strategicState.fleets || []).some((f) => f.owner === side && f.dockedBaseId === b.id && (f.ships || []).some((sh) => !sh.sunk)));
    const dockBases = strategicState.bases.filter(canOperateDock);
    const sel = getSelection();
    const targetBase = (sel.selectedType === 'base' ? strategicState.bases.find((b) => b.id === sel.selectedId && canOperateDock(b)) : null) || dockBases[0];
    const body = $('dock-modal-body');
     if (!targetBase) { body.innerHTML = '<div class="box">港湾Lv2以上の自軍・同盟軍泊地（または工作艦随伴泊地・自軍艦在泊港）がありません。</div>'; return openModal('dock-modal');}

    const arInfo = api.getDockedRepairShipBonus ? api.getDockedRepairShipBonus(strategicState, targetBase) : { hasRepairShip: false, shipNames: [] };
    const arBannerHtml = arInfo.hasRepairShip ? `<div style="margin-top:4px;padding:4px 6px;border-radius:4px;background:rgba(13,148,136,0.28);border:1px solid #2dd4bf;font-size:10px;color:#99f6e4;"><b>[工作艦支援稼働中]（${arInfo.shipNames.join('・')}）:</b> 兵装改装および損傷修理・工期短縮支援が利用可能です。空母化など造船工廠必須の大改装は工作艦では代替できず工期短縮も受けません。船台占有の大改装（伊勢型航空戦艦化など）は工期短縮を受けますが、着工・進行には港湾Lv4以上の造船工廠が必要です。</div>` : '';

    const baseSelectHtml = `<div class="box"><b>作業拠点切替:</b><div class="chip-row">${dockBases.map((b) => {
      const bAr = api.getDockedRepairShipBonus?.(strategicState, b)?.hasRepairShip;
      return `<button type="button" class="chip ${b.id === targetBase.id ? 'active' : ''}" data-dock-base="${b.id}">${b.short}(港Lv${b.portLv}${b.isDockyard ? '・工廠' : ''}${bAr ? '・工作艦' : ''})</button>`;
    }).join('')}</div><div style="margin-top:4px;font-size:10px;color:#9bc5e8;">備蓄: 鉄鋼<b>${targetBase.iron ?? 0}</b> / 重油<b>${targetBase.heavyOil ?? targetBase.fuel}</b> / 弾薬<b>${targetBase.ammo}</b> / セメント<b>${targetBase.cement}</b></div>${arBannerHtml}</div>`;

    const anchored = strategicState.fleets.filter((f) => f.owner === side && f.dockedBaseId === targetBase.id);
    const shipsHtml = anchored.flatMap((f) => (f.ships || []).filter((sh) => !sh.sunk).map((sh) => {
      const sc = shipApi.SHIP_CLASSES[sh.classKey], st = shipApi.getShipEffectiveStats(sh, strategicState.factions[side]);
      const availRefits = (sc?.refitOptions || []).filter((rk) => !shipApi.getShipAppliedMods(sh).includes(rk) && !(['aa_1943', 'aa_1944', 'asw_upgrade'].includes(rk) && (sc?.build?.minYear || 1935) >= (shipApi.REFIT_PRESETS[rk]?.minYear || 0)));
      const busy = sh.refitJob ? `[改装中] ${sh.refitJob.label}（残${sh.refitJob.daysLeft}日）` : sh.repairJob ? `[修理入渠中]（残${sh.repairJob.daysLeft}日）` : '';
      const scrapQ = !busy ? api.shipScrapQuote?.(strategicState, f, sh, side) : null;
      const scrapHtml = scrapQ ? `<button type="button" class="chip warn" data-scrap-ship="${f.id}:${sh.name}" ${scrapQ.ok ? '' : 'disabled'} title="${scrapQ.ok ? `除籍・解体して屑鉄約${scrapQ.scrapIronBack}・鉄鋼約${scrapQ.ironBack}・弾薬約${scrapQ.ammoBack}を回収します。艦載機は基地へ移り、乗員は損失計上されません。` : scrapQ.reason}">除籍・解体${scrapQ.ok ? '' : `不可: ${scrapQ.reason}`}</button>` : '';
      return `<div class="tree-node"><div><b>${sh.name}</b> (${sc?.name || '艦級不明'} / ${f.short}) — <b>${st.condition}</b></div>${busy ? `<div style="color:#ffe58f;margin-top:3px;">${busy} <button type="button" class="chip warn" data-cancel-dockwork="${f.id}:${sh.name}" title="工事を取消します（進捗が浅いほど資材・熟練工の返還率が高い）">工事取消</button></div>` : `<div class="chip-row">${st.severity > 0 || (sh.landingCraftLost || 0) > 0 ? `<button type="button" class="chip ok" data-repair-ship="${f.id}:${sh.name}">損傷修理入渠</button>` : ''}${availRefits.map((rk) => { const p = shipApi.REFIT_PRESETS[rk]; const q = api.quoteShipRefit ? api.quoteShipRefit(sh, rk, targetBase, strategicState, { ownerSide: f.owner }) : null; const d = q?.days ?? (p.days || (p.convertMap ? 180 : p.kind === 'fieldMod' ? 6 : 18)); const costText = q?.cost ? `鉄鋼${q.cost.iron}・セメント${q.cost.cement}・弾薬${q.cost.ammo}・熟練工${q.cost.skilled}` : ''; const reqText = (q?.requirements || []).join('／'); const locked = q ? !q.ok : false; const title = [reqText ? `必須条件: ${reqText}` : '', q?.assistedByRepairShip ? '工作艦支援で工期短縮中' : '', locked ? `不可理由: ${q.reason}` : ''].filter(Boolean).join('。').replace(/"/g, '&quot;'); return `<button type="button" class="chip" data-refit-ship="${f.id}:${sh.name}:${rk}" ${locked ? 'disabled' : ''} title="${title}">${p.label}（実工期${d}日${q?.assistedByRepairShip ? '・工作艦支援' : ''}／${costText}${reqText ? `／${reqText}` : ''}${locked ? `／不可: ${q.reason}` : ''}）</button>`; }).join('')}${scrapHtml}</div>`}</div>`;
    })).join('') || '<div class="box">この泊地に入港中の艦艇はありません。</div>';

    const buildSpeedMul = strategicState.factions?.[side]?.techBonuses?.buildSpeedMul || 1.0;
    // 英国本土枠・米国供与艦は東洋造船所の一覧に出さない（押せるのに必ず弾かれるボタンを作らない）。
    const rawCatalog = (world.getAvailableBuildCatalog?.(strategicState, side) || [])
      .filter((c) => side !== 'UK' || window.SolomonStrategicAI?.isUkLocalShipClass?.(c.classKey));
    const shipRoleTabs = [['all', 'すべて'], ['BB', '戦艦'], ['CV', '空母'], ['CA_CL', '巡洋艦'], ['DD', '駆逐・海防'], ['SS', '潜水艦'], ['TP', '輸送・特務・補助']];
    const roleGroups = { BB: ['BB', 'BC'], CV: ['CV', 'CVL', 'CVE'], CA_CL: ['CA', 'CL', 'CLT'], DD: ['DD', 'DE', 'PB'], SS: ['SS'] };
    const mainRoles = Object.values(roleGroups).flat();
    const filteredShips = activeDockShipFilter === 'all' ? rawCatalog : rawCatalog.filter((c) => {
      const role = shipApi.SHIP_CLASSES[c.classKey]?.role || c.role || 'DD';
      return roleGroups[activeDockShipFilter] ? roleGroups[activeDockShipFilter].includes(role) : !mainRoles.includes(role);
    });

    const histApi = window.SolomonHistorical;
    const ownDock = targetBase.owner === side;
    const merchantHtml = ownDock && targetBase.isDockyard && (targetBase.portLv || 0) >= 4 && histApi?.abstractProductionSpec
      ? `<div class="box" style="border-color:#2dd4bf;"><b>商船・タンカー建造（船腹を増やす）:</b><div style="font-size:9.5px;color:#9bc5e8;margin:2px 0;">軍艦と同じ中小型船台と鉄鋼を消費します。完成分は船腹トン数へ加算され、貿易輸入・前線補給・英国東洋輸送の輸送能力になります。</div><div class="chip-row">${['merchantCargo', 'merchantTanker'].map((kind) => {
          const spec = histApi.abstractProductionSpec(strategicState, targetBase.owner, kind);
          if (!spec) return '';
          return `<button type="button" class="chip ok" data-build-merchant="${kind}">${spec.label} ${Math.round(spec.lotSize / 10000 * 10) / 10}万トン建造（名目約${spec.days}日・配分等で変動 / 鉄${spec.cost.iron}・セ${spec.cost.cement}・重${spec.cost.heavyOil}・工作機械${spec.machineTools}・熟練工${spec.skilled}）現在${Math.round(spec.current / 10000)}万トン${spec.queued ? `・建造中${Math.round(spec.queued / 10000)}万トン` : ''}</button>`;
        }).join('')}</div></div>`
      : '';
    // 国別徴用輸送船（2026-12-20）: 工廠が無くても港湾Lv2以上で使える転換経路。
    const reqQuote = api.requisitionedTransportQuote?.(strategicState, targetBase, side);
    const reqJobs = (strategicState.buildQueue || []).filter((q) => q.kind === 'requisition' && q.baseId === targetBase.id && (q.owner || side) === side);
    const reqFuelText = reqQuote?.spec ? (reqQuote.spec.fuelUseMul <= 0.95 ? '燃料消費は少なめ' : reqQuote.spec.fuelUseMul >= 1.1 ? '燃料消費は多め' : '燃料消費は標準的') : '';
    const requisitionHtml = reqQuote?.spec ? `<div class="box" style="border-color:#fbbf24;"><b>商船を徴用して輸送船にする（${reqQuote.spec.name}）:</b><div style="font-size:9.5px;color:#9bc5e8;margin:2px 0;">民間の貨物船を軍の輸送船へ転用します。積載${reqQuote.spec.cargo}・巡航${reqQuote.spec.cruiseKt}kt・揚陸艇${reqQuote.spec.landing}隻分・乗員${reqQuote.crewNeed}名、${reqFuelText}です。貨物船腹から1隻分${reqQuote.spec.tonnage.toLocaleString()}トンを引き出すため、その分だけ貿易・前線補給に回る船は細ります（現在の貨物船腹 約${Math.round(reqQuote.cargo / 10000)}万トン）。艤装は${reqQuote.spec.days}日、造船工廠は不要です。完成すると港で待機する輸送船になり、定期輸送画面から配備できます。</div><div class="chip-row"><button type="button" class="chip ok" data-requisition-transport="1" ${reqQuote.ok ? '' : 'disabled'} title="${reqQuote.ok ? `貨物船腹${reqQuote.spec.tonnage.toLocaleString()}トンを${reqQuote.spec.name}1隻へ転換します` : (reqQuote.blockers||[reqQuote.reason]).join('／')}">${reqQuote.spec.name}を艤装（${reqQuote.spec.days}日 / 鉄鋼${reqQuote.spec.cost.iron}・セメント${reqQuote.spec.cost.cement}・弾薬${reqQuote.spec.cost.ammo}・熟練工${reqQuote.spec.skilled}・船腹-${reqQuote.spec.tonnage.toLocaleString()}トン）${reqQuote.ok ? '' : `／不可: ${(reqQuote.blockers||[reqQuote.reason]).join('／')}`}</button></div>${reqJobs.length ? `<div style="margin-top:5px;"><b>艤装中:</b> ${reqJobs.map((q) => `${q.shipName}(残${q.daysLeft}日) <button type="button" class="chip warn" data-cancel-requisition="${q.id}" title="取消すると船は商船へ戻り、船腹は全額返還されます">取消</button>`).join('・')}</div>` : ''}</div>` : '';
    // 英国客船（2026-12-20）: 1939年以降の大型客船徴用。通常の徴用船とは
    // 別枠で、史実艦名プールから就役し生涯6隻まで。
    const linerQuote = side === 'UK' ? api.requisitionedTransportQuote?.(strategicState, targetBase, side, 'uk_hmt_liner_tp') : null;
    const linerJobs = reqJobs.filter((q) => q.classKey === 'uk_hmt_liner_tp');
    const linerHtml = linerQuote?.spec ? `<div class="box" style="border-color:#f472b6;"><b>大型客船を徴用して兵員輸送船にする（${linerQuote.spec.name}）:</b><div style="font-size:9.5px;color:#9bc5e8;margin:2px 0;">定期客船を高速兵員輸送船へ転用します。積載${linerQuote.spec.cargo}・巡航${linerQuote.spec.cruiseKt}kt・揚陸艇${linerQuote.spec.landing}隻分・乗員${linerQuote.crewNeed}名、燃料消費は多めです。貨物船腹から1隻分${linerQuote.spec.tonnage.toLocaleString()}トンを引き出します。艤装は${linerQuote.spec.days}日、生涯6隻までで、就役名は史実艦名（エンプレス・オブ・アジア等）から順に付き、沈んだ名は戻りません。${linerQuote.pooledName ? `次の就役名は「${linerQuote.pooledName}」です。` : ''}${linerJobs.length ? ` 艤装中: ${linerJobs.map((q) => `${q.shipName}(残${q.daysLeft}日)`).join('・')}（取消は上の徴用ボックスの艤装中一覧から）` : ''}</div><div class="chip-row"><button type="button" class="chip ok" data-requisition-liner="1" ${linerQuote.ok ? '' : 'disabled'} title="${linerQuote.ok ? `貨物船腹${linerQuote.spec.tonnage.toLocaleString()}トンを${linerQuote.pooledName || linerQuote.spec.name}へ転換します` : (linerQuote.blockers||[linerQuote.reason]).join('／')}">${linerQuote.spec.name}を艤装（${linerQuote.spec.days}日 / 鉄鋼${linerQuote.spec.cost.iron}・セメント${linerQuote.spec.cost.cement}・弾薬${linerQuote.spec.cost.ammo}・熟練工${linerQuote.spec.skilled}・船腹-${linerQuote.spec.tonnage.toLocaleString()}トン）${linerQuote.ok ? '' : `／不可: ${(linerQuote.blockers||[linerQuote.reason]).join('／')}`}</button></div></div>` : '';
    const buildHtml = !ownDock
      ? '<div class="box" style="color:#9bc5e8;">同盟国の泊地です。新造艦・商船の起工は同盟国が担当します。自軍艦の修理・改装はこの泊地で可能です。</div>'
      : targetBase.isDockyard
      ? `<div class="box"><b>新造艦建造（最大3隻同時／建艦効率 ×${buildSpeedMul.toFixed(2)}）:</b>${side === 'UK' ? '<div style="font-size:9.5px;color:#9bc5e8;margin:2px 0;">英国の東洋造船所では小艦艇（哨戒艦・護衛艦・現地輸送艦）だけを建造できます。Empire型標準貨物船・グレン級・デール級・LST（2）・LCI（L）などは英国本土枠で建造・供与され、船腹を使って東洋へ回航されます（自動で進みます）。</div>' : ''}${mkFilterBar(shipRoleTabs, activeDockShipFilter, 'data-dock-filter')}<div class="chip-row" style="max-height:140px;overflow-y:auto;">${filteredShips.map((c) => {
          const shipRole = shipApi.SHIP_CLASSES[c.classKey]?.role;
          const allocKind = ['DD','PB','DE','APD'].includes(shipRole) ? 'escort' : 'naval';
          const effDays = Math.max(15, Math.round(c.buildDays / (buildSpeedMul * (api.getMachineToolFactor ? api.getMachineToolFactor(targetBase) : 1) * (window.SolomonHistorical?.productionMultiplier?.(strategicState, side, allocKind) || 1))));
          const rc = c.resourceCost || { iron: c.cost.cement, heavyOil: c.cost.fuel, ammo: c.cost.ammo, cement: 100 };
          const eraYear = strategicState.eraYear || 1935;
          const successorName = c.successorKey ? shipApi.SHIP_CLASSES[c.successorKey]?.name : null;
          const windowText = Number.isFinite(c.maxYear) && c.maxYear < 1949
            ? `／建造可能${c.minYear}〜${c.maxYear}年${c.maxYear <= eraYear ? '（今年で建造終了）' : c.maxYear === eraYear + 1 ? '（来年で建造終了）' : ''}${successorName ? `・後継：${successorName}` : ''}`
            : `／建造可能${c.minYear}年〜${successorName ? `・後継：${successorName}` : ''}`;
          const reqTonnage = window.SolomonHistorical?.requisitionedClassTonnage?.(c.classKey) || 0;
          const reqTanker = window.SolomonHistorical?.requisitionedTankerTonnage?.(c.classKey) || 0;
          const reqText = reqTonnage ? `・船腹-${reqTonnage.toLocaleString()}トン（徴用）` : reqTanker ? `・タンカー船腹-${reqTanker.toLocaleString()}トン（徴用）` : '';
          const sc = shipApi.SHIP_CLASSES[c.classKey];
          if (sc?.riverine) {
            // 河川艦艇は配備方式と配備先を選んでから起工する（2026-12-23）。
            const quote = api.riverDeployQuote?.(c.classKey);
            const cands = api.riverDeployCandidates?.(strategicState, side, c.classKey, targetBase) || [];
            let sel = riverDeploySel[c.classKey];
            if (quote?.requiresDeploy) {
              if (!cands.some((x) => x.baseId === sel)) sel = cands[0]?.baseId || '';
            } else if (sel !== 'yard' && !cands.some((x) => x.baseId === sel)) sel = 'yard';
            riverDeploySel[c.classKey] = sel;
            const deploy = sel && sel !== 'yard';
            const days = effDays + (deploy ? (quote?.extraDays || 0) : 0);
            const cost = deploy && quote
              ? Object.fromEntries(Object.entries(rc).map(([k, v]) => [k, Math.ceil((v || 0) * quote.costMul)])) : rc;
            const opts = [
              ...(quote?.requiresDeploy ? [] : [`<option value="yard" ${sel === 'yard' ? 'selected' : ''}>工廠で就役（沿岸自力回航）</option>`]),
              ...cands.map((x) => `<option value="${x.baseId}" ${sel === x.baseId ? 'selected' : ''}>${x.label}へ配備${x.nmFromYard != null ? `（工廠から約${x.nmFromYard}海里）` : ''}</option>`)
            ].join('') || '<option value="">配備先なし（河川港・条約港を確保してください）</option>';
            const destName = deploy ? (cands.find((x) => x.baseId === sel)?.base.short || sel) : '工廠';
            const extraLabel = quote?.mode === 'coastal' ? '回航配備' : quote?.mode === 'rail' ? '鉄道輸送' : '組立';
            return `<div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;margin:2px 0;"><span style="font-size:10px;">${sc.name}（${quote?.label || '河川艦艇'}・沿岸上限${quote?.coastalMaxNm || 300}海里${deploy ? `・${extraLabel}+${quote.extraDays}日・費用+${Math.round((quote.costMul - 1) * 100)}%` : ''}）</span><select data-river-deploy="${c.classKey}" aria-label="${sc.name}の配備先">${opts}</select><button type="button" class="chip" data-build-class="${c.classKey}" ${sel ? '' : 'disabled'}>起工→${destName}配備（${days}日 / 鉄${cost.iron}・重${cost.heavyOil}・弾${cost.ammo}・セ${cost.cement}${windowText}）</button></div>`;
          }
          return `<button type="button" class="chip" data-build-class="${c.classKey}">${shipApi.SHIP_CLASSES[c.classKey]?.name || c.classKey}（${effDays}日 / 鉄${rc.iron}・重${rc.heavyOil}・弾${rc.ammo}・セ${rc.cement}${reqText}${windowText}）</button>`;
        }).join('') || '<span style="color:#8fb7d9;font-size:10px;">該当艦種の建造可能な設計艦がありません。</span>'}</div><div style="margin-top:5px;"><b>建造中:</b> ${(strategicState.buildQueue || []).filter((q) => q.baseId === targetBase.id && (!q.owner || q.owner === side || isFriendlyOwner(q.owner, side))).map((q) => `${q.shipName}(残${q.daysLeft}日${q.riverDeployBaseId ? `・配備先${strategicState.bases.find((b) => b.id === q.riverDeployBaseId)?.short || q.riverDeployBaseId}` : ''}${q.waitingRiverDeploy ? '・配備待機中' : ''})${['merchantCargo', 'merchantTanker'].includes(q.kind) && (q.owner || side) === side ? ` <button type="button" class="chip warn" data-cancel-merchant="${q.id}">取消</button>` : q.classKey && !q.kind && (q.owner || side) === side && !q.historicalInit ? ` <button type="button" class="chip warn" data-cancel-shipbuild="${q.id}" title="建造を取消します（進捗が浅いほど資材・熟練工の返還率が高い）">建造取消</button>` : q.historicalInit ? '（開戦前工事・取消不可）' : ''}`).join('・') || 'なし'}${(strategicState.buildQueue || []).some((q) => q.baseId === targetBase.id && q.owner && q.owner !== side && !isFriendlyOwner(q.owner, side)) ? '（他国建造が船台を占有中・詳細不明）' : ''}</div></div>`
      : '<div class="box" style="color:#8fb7d9;">※大型造船工廠なし（新造艦建造は工廠拠点で行ってください）</div>';

    body.innerHTML = `${baseSelectHtml}${merchantHtml}${requisitionHtml}${linerHtml}${buildHtml}<div style="font-weight:bold;color:#7dd3fc;margin:5px 0;">在泊艦艇の兵装改装・修理</div>${shipsHtml}`;
    bindAll(body, 'data-dock-base', (id) => { setSelection('base', id); renderDockModal(ctxObj); });
    bindAll(body, 'data-dock-filter', (rk) => { activeDockShipFilter = rk; renderDockModal(ctxObj); });
    body.querySelectorAll('[data-river-deploy]').forEach((el) => {
      el.onchange = (e) => { riverDeploySel[el.getAttribute('data-river-deploy')] = e.target.value; renderDockModal(ctxObj); };
    });
    bindAll(body, 'data-build-class', (ck) => {
      const sel = riverDeploySel[ck];
      const opts = sel && sel !== 'yard' ? { riverDeployBaseId: sel, riverDeployMode: 'deploy' } : {};
      const r = api.startShipConstruction(strategicState, targetBase, ck, '', side, opts);
      if (!r.ok) return addStratLog(`建造不可: ${r.reason}`);
      const dest = r.job.riverDeployBaseId
        ? strategicState.bases.find((b) => b.id === r.job.riverDeployBaseId)?.short : null;
      addStratLog(`【新造艦起工】${targetBase.short}工廠にて「${r.job.shipName}」を起工（工期${r.job.daysLeft}日${dest ? `・完成後は${dest}へ配備` : ''}）。`, 'tech');
      renderDockModal(ctxObj); updateAll();
    });
    bindAll(body, 'data-build-merchant', (kind) => { const r = api.startMerchantConstruction(strategicState, targetBase, kind, side); if (!r.ok) return addStratLog(`建造不可: ${r.reason}`); addStratLog(`【商船起工】${targetBase.short}工廠にて${r.job.shipName}を起工（工期${r.job.daysLeft}日）。`, 'tech'); renderDockModal(ctxObj); updateAll(); });
    bindAll(body, 'data-requisition-transport', () => { const r = api.startRequisitionedTransport?.(strategicState, targetBase, side); if (!r?.ok) return addStratLog(`徴用不可: ${r?.reason || '不明'}`); addStratLog(`【徴用開始】${targetBase.short}で貨物船を徴用し「${r.job.shipName}」の艤装を開始（工期${r.job.daysLeft}日・貨物船腹-${r.job.paidShippingTonnage.toLocaleString()}トン）。`, 'tech'); renderDockModal(ctxObj); updateAll(); });
    bindAll(body, 'data-requisition-liner', () => { const r = api.startRequisitionedTransport?.(strategicState, targetBase, side, 'uk_hmt_liner_tp'); if (!r?.ok) return addStratLog(`徴用不可: ${r?.reason || '不明'}`); addStratLog(`【客船徴用開始】${targetBase.short}で大型客船「${r.job.shipName}」の艤装を開始（工期${r.job.daysLeft}日・貨物船腹-${r.job.paidShippingTonnage.toLocaleString()}トン）。`, 'tech'); renderDockModal(ctxObj); updateAll(); });
    bindAll(body, 'data-cancel-requisition', async (id) => { const q = (strategicState.buildQueue || []).find((x) => x.id === id); if (!q) return; if (!await window.confirmDialog(`${q.shipName}の徴用艤装を取消しますか？船は商船へ戻り、船腹は全額返還されます（資材・熟練工は進捗に応じて一部返還）。`)) return; const r = api.cancelRequisitionedTransport?.(strategicState, id, side); if (!r?.ok) return addStratLog(`取消不可: ${r?.reason || '不明'}`); addStratLog(`【徴用取消】${r.summary}`, 'tech'); renderDockModal(ctxObj); updateAll(); });
    bindAll(body, 'data-cancel-merchant', async (id) => { const q = (strategicState.buildQueue || []).find((x) => x.id === id); if (!q) return; const progress = Math.max(0, Math.min(1, 1 - (q.daysLeft || 0) / Math.max(1, q.totalDays || 1))); if (!await window.confirmDialog(`${q.shipName}の建造を取消しますか？進捗約${Math.round(progress * 100)}%のため、資材・労働力の一部が逓減返還されます。`)) return; const r = api.cancelMerchantConstruction?.(strategicState, id, side); if (!r?.ok) return addStratLog(`取消不可: ${r?.reason || '不明'}`); addStratLog(`【建造取消】${r.summary}`, 'tech'); renderDockModal(ctxObj); updateAll(); });
    bindAll(body, 'data-cancel-shipbuild', async (id) => {
      const q = (strategicState.buildQueue || []).find((x) => x.id === id); if (!q) return;
      const progress = Math.max(0, Math.min(1, 1 - (q.daysLeft || 0) / Math.max(1, q.totalDays || 1)));
      const hasPaid = Boolean(q.paidCost || q.paidMachineTools || q.paidSkilled);
if (!await window.confirmDialog(`${q.shipName}の建造を取消しますか？進捗約${Math.round(progress * 100)}%のため、${hasPaid? `資材の約${Math.round((0.9 - 0.5 * progress) * 100)}%と熟練工の約${Math.round((0.9 - 0.4 * progress) * 100)}%が返還されます`: '支払い記録がないため返還はありません（船台の解放のみ）'}。船台が空きます。`)) return;
      const r = api.cancelShipConstruction?.(strategicState, id, side);
      if (!r?.ok) return addStratLog(`取消不可: ${r?.reason || '不明'}`);
      addStratLog(`【建造取消】${r.summary}`, 'tech'); renderDockModal(ctxObj); updateAll();
    });
    bindAll(body, 'data-cancel-dockwork', async (val) => {
      const [fid, sname] = val.split(':');
      const sh = strategicState.fleets.find((x) => x.id === fid)?.ships.find((x) => x.name === sname);
      const job = sh?.repairJob || sh?.refitJob; if (!sh || !job) return;
      const isRefit = Boolean(sh.refitJob);
      const progress = Math.max(0, Math.min(1, 1 - (job.daysLeft || 0) / Math.max(1, job.totalDays || job.daysLeft || 1)));
       const hasPaid = Boolean(job.paidCost);
if (!await window.confirmDialog(`${sh.name}の${isRefit? `改装「${job.label || ''}」`: '修理'}を取消しますか？進捗約${Math.round(progress * 100)}%のため、${hasPaid? `資材の約${Math.round((0.9 - 0.5 * progress) * 100)}%と熟練工の約${Math.round((0.9 - 0.4 * progress) * 100)}%が返還されます`: '無償工事または支払い記録がないため返還はありません'}。${isRefit? '艦級・兵装は改装前のままです。': '損傷はそのまま残ります。'}`)) return;
      const r = api.cancelShipRepairOrRefit?.(strategicState, fid, sname, side);
      if (!r?.ok) return addStratLog(`取消不可: ${r?.reason || '不明'}`);
      addStratLog(`【工事取消】${r.summary}`, 'tech'); renderDockModal(ctxObj); updateAll();
    });
    bindAll(body, 'data-scrap-ship', async (val) => {
      const [fid, sname] = val.split(':');
      const fleet = strategicState.fleets.find((x) => x.id === fid);
      const sh = fleet?.ships.find((x) => x.name === sname); if (!fleet || !sh) return;
      const q = api.shipScrapQuote?.(strategicState, fleet, sh, side);
      if (!q?.ok) return addStratLog(`除籍・解体不可: ${q?.reason || '不明'}`);
      if (!await window.confirmDialog(`${sh.name}を除籍・解体しますか？屑鉄約${q.scrapIronBack}・鉄鋼約${q.ironBack}・弾薬約${q.ammoBack}を回収します。${q.airCount ? `艦載機${q.airCount}機は基地へ移ります。` : ''}乗員は損失計上されません。建造上限（累計）は回復しません。この操作は取り消せません。`)) return;
      const r = api.scrapShip?.(strategicState, fid, sname, side);
      if (!r?.ok) return addStratLog(`除籍・解体不可: ${r?.reason || '不明'}`);
      addStratLog(`【除籍・解体】${r.summary}`, 'tech'); renderDockModal(ctxObj); updateAll();
    });
    bindAll(body, 'data-repair-ship', (val) => { const [fid, sname] = val.split(':'), sh = strategicState.fleets.find((x) => x.id === fid)?.ships.find((x) => x.name === sname), r = api.startShipRepair(sh, targetBase, strategicState); if (!r.ok) return addStratLog(`修理不可: ${r.reason}`); addStratLog(`【入渠修理】${targetBase.short}にて${sh.name}の修理開始（工期${r.days}日${r.assistedByRepairShip ? '・工作艦支援' : ''}）。`, 'tech'); renderDockModal(ctxObj); updateAll(); });
    bindAll(body, 'data-refit-ship', async (val) => {
      const [fid, sname, rk] = val.split(':');
      const fleet = strategicState.fleets.find((x) => x.id === fid);
      const sh = fleet?.ships.find((x) => x.name === sname);
      if (!sh) return;
      const q = api.quoteShipRefit ? api.quoteShipRefit(sh, rk, targetBase, strategicState, { ownerSide: fleet.owner }) : null;
      if (q && !q.ok) return addStratLog(`改装不可: ${q.reason}`);
      const costText = q?.cost ? `鉄鋼${q.cost.iron}・セメント${q.cost.cement}・弾薬${q.cost.ammo}・熟練工${q.cost.skilled}` : '';
      const reqText = (q?.requirements || []).join('／');
      if (!await window.confirmDialog(`${sh.name}の「${q?.label || rk}」を${targetBase.short}で着工しますか？実工期${q?.days ?? ''}日${q?.assistedByRepairShip ? '（工作艦支援で短縮）' : ''}、費用は${costText}です。${reqText ? `必須条件: ${reqText}。` : ''}工事中は出撃できません。`)) return;
      const r = api.startShipRefit(sh, rk, targetBase, strategicState, { ownerSide: fleet.owner });
      if (!r.ok) return addStratLog(`改装不可: ${r.reason}`);
      addStratLog(`【兵装改装】${targetBase.short}にて${sh.name}の「${r.label}」着工（工期${r.days}日${r.assistedByRepairShip ? '・工作艦支援' : ''}）。`, 'tech');
      renderDockModal(ctxObj); updateAll();
    });
    openModal('dock-modal');
  }

  function openLoadingModal(fleet, base, ctxObj) {
    const api = global.SolomonLogistics, world = global.SolomonStrategicWorld, airApi = global.SolomonAircraft, groundApi = global.SolomonGround;
    const { strategicState, addStratLog, updateAll } = ctxObj;
    if (!fleet || !base) return;
    // 条約港停泊では積載不可。非友好港の備蓄正確値も表示しない（2026-12-23）
    if (!isFriendlyOwner(base.owner, fleet.owner) && base.accessOwner !== fleet.owner) {
      addStratLog(`${base.short}は条約港のため、停泊と最低限の補給だけが認められています。積載は自軍・同盟国の港で行ってください。`, 'warn');
      return;
    }
    const side = strategicState.playerSide || 'JP', isHomeland = Boolean(world.isHomelandBase?.(base, side)), pool = api.ensureStrategicStockpile(strategicState);
    const cap = api.getFleetCargoCapacity(fleet), curLoad = fleet.cargoLoad || {}, curTotal = api.getFleetUsedCargoWeight(fleet);
    const troops = (base.groundUnits || []).filter((u) => u.owner === fleet.owner && !u.marching); // 同盟部隊の乗船・運用は同盟国が担当
    const resList = api.is12ResourceBase?.(base) ? api.getAllResourceTypes() : api.SUPPLY_TYPES, body = $('load-modal-body');

    let poolLoadHtml = '';
    if (isHomeland) {
      const airItems = Object.entries(pool.aircraft || {}).filter(([, c]) => c > 0);
      const wpItems = Object.entries(pool.weapons || {}).filter(([, c]) => c > 0);
      poolLoadHtml = `<div class="box" style="border-color:#38bdf8;"><b>[国家備蓄] 輸送機材を積載（分解梱包）:</b>` +
        `${airItems.length ? airItems.map(([ak, c]) => `<div style="display:flex;justify-content:space-between;align-items:center;margin-top:3px;"><span>[航空機] ${airApi?.AIRCRAFT_TYPES?.[ak]?.name || '不明な航空機'}（備蓄:${c}機）</span><button type="button" class="chip ok" data-load-pool="aircraft:${ak}:6">+6機積載</button></div>`).join('') : '<div style="color:#8fb7d9;font-size:10px;">備蓄に未配備航空機なし</div>'}` +
        `${wpItems.map(([wk, c]) => `<div style="display:flex;justify-content:space-between;align-items:center;margin-top:3px;"><span>[兵器] ${groundApi?.GROUND_WEAPON_TYPES?.[wk]?.name || '不明な兵器'}（備蓄:${c}）</span><button type="button" class="chip ok" data-load-pool="ground:${wk}:4">+4積載</button></div>`).join('')}</div>`;
    }

    body.innerHTML = `<div class="box"><b>積載先:</b> ${fleet.name} ｜ <b>積出拠点:</b> ${base.name}<br>貨物積載容量: <b>${curTotal}/${cap.maxSupply}</b> ｜ 部隊収容: <b>${(fleet.troopLoad || []).reduce((a, u) => a + u.manpower, 0)}/${cap.maxTroops}名</b><br>輸送機材積載中: <b>${formatEquipmentSummary(fleet.equipmentCargo, airApi, groundApi) || 'なし'}</b></div>` +
      `${poolLoadHtml}` +
      `<div class="box"><b>15物資の積み込み:</b><div style="margin-top:5px;">${resList.map((t) => `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px;"><span>${t.icon}${t.label}（拠点:${base[t.key] || 0} / 積載済:${curLoad[t.key] || 0}）</span><span><button type="button" class="chip" data-load-sup="${t.key}:100">+100</button> <button type="button" class="chip" data-load-sup="${t.key}:300">+300</button></span></div>`).join('')}</div></div>` +
      `<div class="box"><b>地上部隊の乗船:</b><div style="margin-top:5px;">${troops.length ? troops.map((u) => `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;"><span>${u.name}（${u.manpower}名）</span><button type="button" class="chip ok" data-load-troop="${u.id}">乗船積載</button></div>`).join('') : '<div style="color:#8fb7d9;">駐留部隊なし</div>'}</div></div>`;

    bindAll(body, 'data-load-pool', (v) => { const [kind, key, cnt] = v.split(':'), r = api.loadPoolEquipmentToFleet(strategicState, fleet, base, kind, key, Number(cnt)); if (!r.ok) return addStratLog(`機材積載不可: ${r.reason}`); addStratLog(r.summary, 'tech'); openLoadingModal(fleet, base, ctxObj); updateAll(); });
    bindAll(body, 'data-load-sup', (v) => { const [k, a] = v.split(':'), r = api.loadCargoAndTroopsToFleet(fleet, base, { [k]: Number(a) }, []); if (!r.ok) return addStratLog(`積載不可: ${r.reason}`); addStratLog(`【物資積載】${base.short}→${fleet.short}（${r.summaryText}）。`); openLoadingModal(fleet, base, ctxObj); updateAll(); });
    bindAll(body, 'data-load-troop', (id) => { const r = api.loadCargoAndTroopsToFleet(fleet, base, null, [id]); if (!r.ok) return addStratLog(`乗船不可: ${r.reason}`); addStratLog(`【部隊積載】${base.short}→${fleet.short}（${r.summaryText}）。`); openLoadingModal(fleet, base, ctxObj); updateAll(); });
    openModal('load-modal');
  }

  function openStratSplitModal(fleet, ctxObj) {
    const api = global.SolomonLogistics, shipApi = global.SolomonShips, { strategicState, addStratLog, updateAll, setSelection } = ctxObj;
    const alive = (fleet?.ships || []).filter((sh) => !sh.sunk);
    if (alive.length < 2 || !shipApi) return;
    const fState = strategicState.factions[fleet.owner], body = $('strat-split-body');
    $('strat-split-title').textContent = `${fleet.short} - 分遣隊編制`;
    // 河川艦艇は見分け表示（河川港第3段階3a）。混成艦隊は河川艦艇の
    // 沿岸上限に艦隊全体が引きずられるため、分離の判断材料を出す。
    const riverineOf = (sh) => shipApi.SHIP_CLASSES?.[sh.classKey]?.riverine
      ? ` <span style="color:#7dd3fc;">[河川艦艇・沿岸${shipApi.SHIP_CLASSES[sh.classKey].coastalMaxNm ?? 300}nm]</span>` : '';
    const isMixed = alive.some((sh) => shipApi.SHIP_CLASSES?.[sh.classKey]?.riverine)
      && alive.some((sh) => !shipApi.SHIP_CLASSES?.[sh.classKey]?.riverine);
    body.innerHTML = '<div style="margin-bottom:6px;color:#b7d2eb;font-size:10.5px;">分遣隊へ編入する艦艇を選択してください（本隊にも最低1隻残す必要があります）。</div>' +
      (isMixed ? '<div style="margin-bottom:6px;color:#fde68a;font-size:10.5px;">河川艦艇と海洋艦の混成艦隊です。河川艦艇は外洋航行ができず、艦隊全体が沿岸上限（最も小さい艦に合わせます）に制限されます。河川艦艇だけを分離すると海洋艦は通常航行に戻ります。</div>' : '') +
      alive.map((sh, idx) => { const st = shipApi.getShipEffectiveStats(sh, fState); return `<label class="split-row"><span><input type="checkbox" class="strat-split-cb" value="${idx}"> <b>${st.name}</b> (${st.className}/${st.maxKt}kt)${riverineOf(sh)}</span><span>${st.condition}</span></label>`; }).join('') +
      '<div class="chip-row" style="margin-top:8px;"><button type="button" class="chip ok" style="flex:1;padding:6px;" id="exec-strat-split">選択した艦艇を分遣隊として分離</button></div>';
    $('exec-strat-split').onclick = () => {
      const checked = Array.from(body.querySelectorAll('.strat-split-cb:checked')).map((el) => Number(el.value));
      const res = shipApi.splitFleet(fleet, checked, strategicState);
      if (!res.ok) return addStratLog(`艦隊分離不可: ${res.reason}`);
      res.newFleet.strategicZoneId = fleet.strategicZoneId; res.newFleet.dockedBaseId = fleet.dockedBaseId || null;
      // 分離で停泊資格を失った側（条約港の海洋艦・遡航区分超過等）は停泊を引き継がない
      [fleet, res.newFleet].forEach((fl) => {
        const dockBase = fl.dockedBaseId ? (strategicState.bases || []).find((b) => b.id === fl.dockedBaseId) : null;
        if (dockBase && ((!isFriendlyOwner(dockBase.owner, fl.owner) && dockBase.accessOwner !== fl.owner
          && !api.canFleetTreatyDock?.(strategicState, fl, dockBase)) || !api.canFleetDock(fl, dockBase).ok)) {
          fl.dockedBaseId = null;
        }
      });
      if (fleet.type === 'TP') fleet.tacticalCommand = Boolean(fleet.tacticalCommand) && api.hasConvoyEscortShip(fleet);
      if (res.newFleet.type === 'TP') res.newFleet.tacticalCommand = api.hasConvoyEscortShip(res.newFleet);
      closeModal('strat-split-modal');
      addStratLog(`【艦隊分離】${fleet.short}から「${res.newFleet.name}」（${res.detachedNames.join('・')}）を分派しました。`);
      setSelection('fleet', res.newFleet.id); updateAll();
    };
    openModal('strat-split-modal');
  }

  // 判断モーダル（外交・改装共通）: 実行／保留／見送り。保留・見送りは外交画面から再検討できる。
  function showDecisionModal(ctxObj, id, onDone) {
    const { strategicState, addStratLog, updateAll } = ctxObj;
    const def = global.SolomonHistorical?.DECISIONS?.[id];
    if (!def) { if (onDone) onDone(); return; }
    const m = document.createElement('div');
    m.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.88);z-index:10000;display:flex;align-items:center;justify-content:center;padding:8px;';
    m.innerHTML = `<div style="background:#0b1e33;border:1px solid #38bdf8;border-radius:10px;padding:16px;max-width:460px;width:92%;color:#e0f2fe;"><b>${def.category || '外交判断'}：${def.title}</b><div style="margin:10px 0;font-size:13px;line-height:1.6;">${def.body}</div><div style="font-size:10.5px;color:#9bc5e8;margin-bottom:10px;">保留した判断は外交画面の「判断事項」からいつでも再検討できます。見送った場合も一定期間後に再提示されます。</div><div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="chip ok" id="hist-yes">実行する</button><button type="button" class="chip" id="hist-hold">保留する</button><button type="button" class="chip" id="hist-no">見送る</button></div></div>`;
    document.body.appendChild(m);
    const finish = (fn) => {
      const logs = [];
      fn(logs);
      logs.forEach((x) => addStratLog && addStratLog(x, 'diplomacy'));
      m.remove();
      if (updateAll) updateAll();
      if (onDone) onDone();
    };
    m.querySelector('#hist-yes').onclick = () => finish((logs) => global.SolomonHistorical.applyDecision(strategicState, id, true, logs));
    m.querySelector('#hist-hold').onclick = () => finish((logs) => global.SolomonHistorical.holdDecision(strategicState, id, logs));
    m.querySelector('#hist-no').onclick = () => finish((logs) => global.SolomonHistorical.applyDecision(strategicState, id, false, logs));
  }

  // 最終判定モーダル: 判定表示と「判定後もそのまま続ける」配線（continueAfterJudgment）。
  function showJudgmentModal(ctxObj, onDone) {
    const { strategicState, addStratLog, updateAll } = ctxObj;
    const judgment = strategicState.historical?.finalJudgment;
    if (!judgment) { if (onDone) onDone(); return; }
    const parts = judgment.parts || {};
    const m = document.createElement('div');
    m.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.92);z-index:10001;display:flex;align-items:center;justify-content:center;padding:8px;';
    m.innerHTML = `<div style="background:#0b1e33;border:1px solid #facc15;border-radius:10px;padding:18px;max-width:500px;width:94%;color:#e0f2fe;"><div style="font-size:12px;color:#fde68a;">最終判定（${judgment.year}年${judgment.month}月）</div><div style="font-size:26px;font-weight:bold;margin:6px 0;">${judgment.result}</div><div style="font-size:13px;line-height:1.7;">${judgment.detail}</div><div style="font-size:11.5px;color:#9bc5e8;margin:10px 0;line-height:1.7;">戦略スコア <b>${judgment.score}</b>（拠点${parts.bases ?? '-'}／軍事${parts.military ?? '-'}／備蓄${parts.reserves ?? '-'}／外交${parts.diplomacy ?? '-'}／船腹${parts.shipping ?? '-'}／目標${parts.objectives ?? '-'}／疲弊等${parts.penalties ?? '-'}）<br>中間目標達成 ${judgment.objectivesAchieved ?? '-'}／6　本土保持 ${judgment.heldHomeland ?? '-'}/6　南方資源圏 ${judgment.southern ?? '-'}/4</div><div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="chip ok" id="judge-continue">判定後もそのまま続ける</button><button type="button" class="chip" id="judge-close">判定を受け入れて閉じる</button></div></div>`;
    document.body.appendChild(m);
    const finish = (cont) => {
      global.SolomonHistorical?.acknowledgeJudgment?.(strategicState, cont);
      if (addStratLog) addStratLog(cont ? '【最終判定】判定後もそのまま継続します。' : '【最終判定】判定を受け入れました（このまま操作を続けることもできます）。', 'diplomacy');
      m.remove();
      if (updateAll) updateAll();
      if (onDone) onDone();
    };
    m.querySelector('#judge-continue').onclick = () => finish(true);
    m.querySelector('#judge-close').onclick = () => finish(false);
  }

  let factionNotice = '';
  const allyReqStrength = {}; // 同盟国への要請の強さ選択（国ごと、既定は通常）
  const allyReqOption = {}; // 要請の内容選択（国・分類ごと、既定は先頭の候補）
  let allyReqStateRef = null; // 新規開始・読込で状態が変わったら強さ選択を初期化する
  function renderFactionModal(ctxObj) {
    const api = global.SolomonLogistics, world = global.SolomonStrategicWorld, smap = global.SolomonStrategicMap, { strategicState, addStratLog } = ctxObj;
    if (allyReqStateRef !== strategicState) { allyReqStateRef = strategicState; Object.keys(allyReqStrength).forEach((k) => delete allyReqStrength[k]); Object.keys(allyReqOption).forEach((k) => delete allyReqOption[k]); }
    const dInfo = world.getStrategicDateInfo(strategicState.currentTurn, 3), playerSide = strategicState.playerSide || 'JP';
    const exportCap = api.getExportCapacity ? api.getExportCapacity(strategicState, playerSide) : 0;
    const tradeCost = api.getTradeContractCost ? api.getTradeContractCost(strategicState, playerSide) : 0;
    const hist=global.SolomonHistorical?.summary?.(strategicState,playerSide);
    const allocRow=(kind,key,label,value)=>{const effFactor=['naval','escort'].includes(key)?global.SolomonHistorical?.productionMultiplier?.(strategicState,playerSide,key):global.SolomonHistorical?.allocationFactor?.(strategicState,playerSide,key);const eff=kind==='steel'?` <span style="color:#9bc5e8;">実効係数${Math.round((effFactor||1)*100)}%</span>`:'';return `<div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-top:3px;font-size:10px;"><span>${label} <b>${Math.round(value*100)}%</b>${eff}</span><span><button type="button" class="chip" data-alloc="${kind}|${key}|-0.05">−5%</button> <button type="button" class="chip" data-alloc="${kind}|${key}|0.05">＋5%</button></span></div>`;};
    const score=global.SolomonHistorical?.strategicScore?.(strategicState,playerSide), objectives=global.SolomonHistorical?.objectiveStatus?.(strategicState)||[], judgment=strategicState.historical?.finalJudgment;
    const objectiveHtml=score?`<div class="box"><b>戦略スコア ${score.total}</b>（拠点${score.parts.bases}／軍事${score.parts.military}／備蓄${score.parts.reserves}／外交${score.parts.diplomacy}／船腹${score.parts.shipping}／目標${score.parts.objectives}／疲弊等${score.parts.penalties||0}）<br><span style="font-size:10px;color:#9bc5e8;">勝利目安 ${score.victoryScore}・大勝利目安 ${score.greatVictoryScore}（本土保持・南方資源圏・中間目標の条件も必要。開戦を見送った存続は勝利になりません）</span>${judgment?`<br><b>最終判定：${judgment.result}</b> ${judgment.detail}`:''}<br>${objectives.map(o=>`${o.achieved?'✅':o.expired?'❌':'🎯'} ${o.year}年 ${o.title}（${o.held}/${o.need}${o.gateOk?'':'・前提未達'}）`).join('<br>')}</div>`:'';
    const allocationHtml=hist?`<div class="box"><b>国家配分</b><div style="font-size:10px;color:#9bc5e8;">船腹は軍事輸送・経済輸送・前線補給（交戦中の前線拠点へ弾薬・糧食を少量配送）、鉄鋼は艦艇・商船・航空機・陸軍・護衛艦・民需で競合します（合計100%）。初期配分は国別で、変更していない配分は年代とともに戦時体制へ緩やかに移行します。±5%で変更した配分は移行が止まります。</div>${allocRow('shipping','military','船腹・軍事輸送',hist.shipping.allocation.military)}${allocRow('shipping','economy','船腹・経済輸送',hist.shipping.allocation.economy)}${allocRow('shipping','frontline','船腹・前線補給',hist.shipping.allocation.frontline)}${allocRow('steel','naval','鉄鋼・艦艇',hist.mobilization.steelAllocation.naval)}${allocRow('steel','merchant','鉄鋼・商船',hist.mobilization.steelAllocation.merchant)}${allocRow('steel','aircraft','鉄鋼・航空機',hist.mobilization.steelAllocation.aircraft)}${allocRow('steel','army','鉄鋼・陸軍',hist.mobilization.steelAllocation.army)}${allocRow('steel','escort','鉄鋼・護衛艦',hist.mobilization.steelAllocation.escort||0)}${allocRow('steel','civilian','鉄鋼・民需',hist.mobilization.steelAllocation.civilian||0)}<div style="margin-top:6px;border-top:1px solid rgba(125,211,252,0.25);padding-top:5px;font-size:10px;">鉄道車両: 機関車<b>${Math.round(hist.railStock?.locomotives||0)}</b>／貨車<b>${Math.round(hist.railStock?.wagons||0)}</b>／石炭備蓄<b>${Math.round(hist.railStock?.coal||0)}</b>・容量係数<b>${Math.round((hist.railCapacityFactor||1)*100)}%</b><br>石炭輸入<b>${Math.round(hist.shipping?.lastCoalImport||0)}/ターン</b>・石炭船比率<b>${Math.round((hist.shipping?.coalShipShare||0)*100)}%</b>（輸入石炭は鉄道備蓄と商船燃料へ）<br>鉄道優先: ${[['military','軍需'],['civilian','民需'],['coal','石炭']].map(([k,label])=>`<button type="button" class="chip ${hist.railStock?.priority===k?'ok':''}" data-rail-priority="${k}" ${hist.railStock?.priority===k?'disabled':''}>${label}</button>`).join(' ')}<br><span style="color:#9bc5e8;">軍需は輸送・行軍が速い代わりに工場効率と治安が低下、民需は工場効率が上がる代わりに輸送容量が低下、石炭は備蓄を安定させます。</span></div></div>`:'';
    const cards = Object.values(world.STRATEGIC_FACTION_PROFILES || {}).map((fp) => {
      const isPlayer = fp.code === playerSide, isAlly = !isPlayer && isFriendlyOwner(fp.code, playerSide), atWar = api.areFactionsAtWar(fp.code, playerSide, dInfo.year, dInfo.month);
      const rel = isPlayer ? '<span style="color:#60a5fa;">[自国・青]</span>' : isAlly ? '<span style="color:#4ade80;">[同盟・緑]</span>' : atWar ? '<span style="color:#f87171;">[交戦・赤]</span>' : '<span style="color:#facc15;">[非交戦・黄]</span>';
      const relation = window.SolomonHistorical?.relationValue?.(strategicState, fp.code);
      const alignment=hist?.alignment?.[fp.code], embargo=hist?.embargo?.[fp.code];
      const tradeRows = !isPlayer && !atWar && world.TRADE_EXPORT_CAPACITY?.[fp.code] ? Object.keys(world.TRADE_EXPORT_CAPACITY[fp.code]).map((rk) => {
        const cap = api.getTradeCap ? api.getTradeCap(strategicState, fp.code, rk) : 0;
        const cur = (strategicState.tradeContracts || []).find((c) => c.owner === playerSide && c.partner === fp.code && c.resourceKey === rk)?.amountPerTurn || 0;
        const label = api.getResourceLabel ? api.getResourceLabel(rk) : rk;
        const pool = api.getTradePoolInfo ? api.getTradePoolInfo(strategicState, fp.code, rk) : null;
        const poolText = cap <= 0 ? ' <span style="color:#fca5a5;">経路遮断・輸入不可</span>'
          : pool ? ` <span style="color:#9bc5e8;">輸出余力: ${pool.stock > cap * 4 ? '十分' : pool.stock > cap ? 'やや逼迫' : '逼迫'}・価格${pool.price}</span>` : '';
        return `<div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-top:3px;font-size:10px;"><span>${label} 輸入 <b>${cur}</b>/上限${cap} /ターン${poolText}</span><span><button type="button" class="chip" data-trade="${fp.code}|${rk}|-50" ${cur <= 0 ? 'disabled' : ''}>−50</button> <button type="button" class="chip" data-trade="${fp.code}|${rk}|50" ${cur >= cap ? 'disabled' : ''}>＋50</button></span></div>`;
      }).join('') : '';
      // 同盟国への要請（満州国・タイ・仏印・独伊。国ごとに提示できる分類が違う）
      let allyRows = '';
      const histApi = global.SolomonHistorical;
      if (!isPlayer && histApi?.ALLY_REQUEST_PARTNERS?.includes(fp.code)) {
        const strength = allyReqStrength[fp.code] || 'normal';
        const summary = histApi.allyRequestSummary(strategicState, fp.code);
        const strengthBtns = Object.entries(histApi.ALLY_REQUEST_STRENGTHS).map(([k, v]) =>
          `<button type="button" class="chip ${strength === k ? 'ok' : ''}" data-ally-strength="${fp.code}|${k}" ${strength === k ? 'disabled' : ''}>${v.label}</button>`).join(' ');
        const catRows = Object.entries(histApi.ALLY_REQUEST_CATEGORIES)
          .filter(([cat]) => (histApi.ALLY_REQUEST_PARTNER_CATEGORIES?.[fp.code] || []).includes(cat))
          .map(([cat, def]) => {
          // 内容（方面・方向）の候補がある分類は、選んだ内容で見込みを出す
          const optDefs = histApi.allyRequestOptions ? histApi.allyRequestOptions(fp.code, cat) : [];
          // 既定は提示可能な内容を優先する（例: 英国と非交戦の間はシャン州進出で
          // ボタンが無効にならないよう、本土防衛側を既定にする）
          const optKey = optDefs.some((o) => o.key === allyReqOption[`${fp.code}|${cat}`])
            ? allyReqOption[`${fp.code}|${cat}`]
            : (optDefs.find((o) => histApi.allyRequestEligibility(strategicState, fp.code, cat, o.key).ok)?.key
              || optDefs[0]?.key || null);
          const outlook = histApi.allyRequestOutlook(strategicState, fp.code, cat, strength, optKey);
          const note = outlook.ok ? `受諾の見込み: ${outlook.outlook}` : outlook.reason;
          const selOpt = optDefs.find((o) => o.key === optKey);
          const optBtns = optDefs.length
            ? `<br>${optDefs.map((o) => `<button type="button" class="chip ${optKey === o.key ? 'ok' : ''}" data-ally-option="${fp.code}|${cat}|${o.key}" ${optKey === o.key ? 'disabled' : ''} title="${o.detail}">${o.label}</button>`).join(' ')}`
              + (selOpt ? `<br><span style="color:#9bc5e8;">${selOpt.detail}</span>` : '')
            : '';
          return `<div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-top:3px;font-size:10px;"><span>${histApi.allyCategoryLabel ? histApi.allyCategoryLabel(fp.code, cat) : def.label}<br><span style="color:#9bc5e8;">${histApi.allyCategoryDetail(fp.code, cat)} ${note}</span>${optBtns}</span><span><button type="button" class="chip" data-ally-request="${fp.code}|${cat}" ${outlook.ok ? '' : 'disabled'}>要請する</button></span></div>`;
        }).join('');
        const activeRows = summary.active.map((r) =>
          `<div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-top:3px;font-size:10px;"><span>進行中: ${r.label}（${r.strengthLabel}${r.acceptedLevel < 1 ? '・条件付き' : ''}、残り約${r.remainingDays}日）</span><span><button type="button" class="chip" data-ally-withdraw="${fp.code}|${r.category}">取り下げる</button></span></div>`).join('');
        allyRows = `<div style="margin-top:5px;border-top:1px solid rgba(125,211,252,0.25);padding-top:4px;">`
          + `<div style="font-size:10px;"><b>同盟国への要請</b> <span style="color:#9bc5e8;">命令ではなく、相手の優先順位への働きかけです。負担: ${summary.burdenLabel}／相手の様子: ${summary.fatigueLabel}${fp.code === 'FR' ? `／仏印当局との摩擦: ${summary.frictionLabel}` : ''}</span></div>`
          + `<div style="font-size:10px;margin-top:3px;">強さ: ${strengthBtns} <span style="color:#9bc5e8;">強いほど効果と反発が大きくなります（期間は軽い・通常90日、強い60日）${fp.code === 'FR' && strength === 'strong' ? '。使用権の範囲を超える強い要請は、断られても仏印当局との摩擦が積みます' : ''}</span></div>`
          + catRows + activeRows
          + (fp.code === 'TH' ? `<div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-top:5px;font-size:10px;"><span>支援の上限（工作機械/月） <b>${summary.aidCapMonthly}</b>（今月の供与 ${summary.aidUsed}）<br><span style="color:#9bc5e8;">タイへの航空機・装備供与で消費される工作機械は、この上限の範囲内だけです</span></span><span><button type="button" class="chip" data-ally-aidcap="${fp.code}|-30" ${summary.aidCapMonthly <= 0 ? 'disabled' : ''}>−30</button> <button type="button" class="chip" data-ally-aidcap="${fp.code}|30" ${summary.aidCapMonthly >= 300 ? 'disabled' : ''}>＋30</button></span></div>` : '')
          + `</div>`;
      }
      return `<div class="tree-node ${dInfo.year >= fp.activeFromYear ? 'unlocked' : ''}"><div style="display:flex;justify-content:space-between;"><b style="color:${smap.resolveDiplomaticColor(fp.code, playerSide, dInfo.year, dInfo.month)};">${fp.name}</b><span>${rel}</span></div><div style="font-size:10px;color:#cbd5e1;margin:2px 0;">初期工業力: <b>${fp.baseIndustry}</b> / 初期造船枠: <b>${fp.dockyardSlots}</b> / 初期研究枠: <b>${fp.researchSlots}${relation !== undefined && !isPlayer ? ` / 自国への感情: <b>${relation >= 40 ? '良好' : relation >= 10 ? 'やや良好' : relation > -10 ? '中立' : relation > -40 ? 'やや悪化' : '悪化'}</b>` : ''}${alignment?` / 外交状態: <b>${{ally:'同盟',co_belligerent:'共同交戦',neutral:'中立',vichy:'ヴィシー',puppet:'傀儡',united_front:'統一戦線',hostile:'敵対'}[alignment]||'不明'}</b>`:''}${embargo?` / 禁輸Lv${embargo}`:''}</div><div style="font-size:9.5px;color:#9bc5e8;">${fp.note}</div>${tradeRows ? `<div style="margin-top:5px;border-top:1px solid rgba(125,211,252,0.25);padding-top:4px;">${tradeRows}</div>` : ''}${allyRows}</div>`;
    }).join('');
    // 再描画（配分・貿易・鉄道優先の操作）でスクロール位置が先頭へ戻らないよう保持する。
    // スクロール容器は body 自身ではなく親の .modal-card。初回表示（未open）は先頭から。
    const factionBody=$('faction-modal-body');
    const factionCard=factionBody?.closest?.('.modal-card');
    const factionBackdrop=$('faction-modal');
    const keepScroll=factionBackdrop?.classList?.contains('open')?factionCard?.scrollTop:null;
    const chinaProc=global.SolomonStrategicTransport?.chinaProcurementSummary?.(strategicState);
    const chinaProcHtml=chinaProc?`<div class="box"><b>中国軍の兵器調達（推定）</b><div style="font-size:10px;color:#9bc5e8;">国民党軍の主力兵器は輸入・供与に依存し、港湾占領と援蒋ルート遮断で細ります。共産党軍は鹵獲主体です。正確な納入量は不明です。</div><div style="font-size:11px;margin-top:4px;">輸入購入: <b>${chinaProc.importText}</b><br>ソ連供与: <b>${chinaProc.suText}</b><br>米英供与: <b>${chinaProc.usText}</b></div></div>`:'';
    const ukOff=global.SolomonStrategicAI?.ukOffmapSummary?.(strategicState);
    const ukResText=ukOff?.resourceBand?Object.entries(ukOff.resourceBand).map(([k,band])=>`${ukOff.resourceLabels?.[k]||k} <b>${playerSide==='UK'?`${ukOff.resourceStock?.[k]??0}`:band}</b>`).join('／'):'';
    const ukOffHtml=ukOff?`<div class="box"><b>英国の東洋補充（推定）</b><div style="font-size:10px;color:#9bc5e8;">主力艦・航空機・重装備は英国本土で生産され、船腹を使って東洋へ輸送されます。シンガポール・香港を落としても止まりませんが、欧州情勢と船腹で細ります。生産には本土の鉄鋼・アルミ・弾薬・工作機械の原資が要り、商船建造や同盟国供与とも同じ勘定を奪い合います。正確な生産・輸送状況は不明です。</div><div style="font-size:11px;margin-top:4px;">情勢: <b>${ukOff.eraLabel}</b>／東洋への配分: <b>${ukOff.alloc>=0.6?'厚い':ukOff.alloc>=0.4?'通常':'薄い'}</b>${ukResText?`<br>本土原資: ${ukResText}`:''}</div></div>`:'';
    const usEmg=global.SolomonStrategicAI?.usEmergencySummary?.(strategicState);
    const usEmgHtml=usEmg?`<div class="box"><b>米国の緊急造船（推定）</b><div style="font-size:10px;color:#9bc5e8;">大西洋岸・メキシコ湾岸の新規造船所でリバティ船・ヴィクトリー船・タンカーが量産され、パナマ運河経由で太平洋側へ回航されます。西海岸の造船所を叩いても止まりません。正確な建造量は不明です。</div><div style="font-size:11px;margin-top:4px;">情勢: <b>${usEmg.eraLabel}</b>／造船枠: <b>${usEmg.ways>=12?'最大規模':usEmg.ways>=6?'大規模':usEmg.ways>=2?'拡大中':'小規模'}</b></div></div>`:'';
    const cond=global.SolomonHistorical?.conditionLinkageSummary?.(strategicState);
    const condHtml=cond?`<div class="box"><b>情勢による増勢・補給の変化</b><div style="font-size:10px;color:#9bc5e8;">年代だけで戦時体制へ進まず、交戦・緊張・進駐・欧州情勢で増勢と補給が変わります。外交で緊張を下げれば米軍の前進増強を遅らせられ、仏印進駐は仏印軍を日本の補給網へ入れる代わりに船腹・糧食を消費します。</div><div style="font-size:11px;margin-top:4px;">米国: <b>${cond.us.label}</b><br>仏印: <b>${cond.fr.label}</b>${cond.fr.japanLinked?'／日本補給網に接続中':''}<br>ソ連: <b>${cond.su.label}</b>／豪州: <b>${cond.au.manpowerCapped?'人的資源の上限に近づいている':'動員拡大中'}</b></div></div>`:'';
    const decisionList=global.SolomonHistorical?.decisionStatus?.(strategicState)||[];
    const decisionHtml=decisionList.length?`<div class="box"><b>判断事項</b><div style="font-size:10px;color:#9bc5e8;">保留・見送りした判断はここから再検討できます。</div>${decisionList.map(d=>{
      const label={pending:'判断待ち',held:'保留中',declined:d.retryInTurns>0?`見送り（再提示まで約${Math.ceil(d.retryInTurns/10)}か月）`:'見送り',accepted:'実行済み',expired:'時機逸失'}[d.status]||d.status;
      const btn=d.canReconsider?` <button type="button" class="chip ok" data-decision-reopen="${d.id}">${d.status==='pending'?'判断する':'再検討する'}</button>`:'';
      return `<div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-top:3px;font-size:11px;"><span>${d.category}：${d.title} <span style="color:#9bc5e8;">${label}</span></span><span>${btn}</span></div>`;
    }).join('')}</div>`:'';
    factionBody.innerHTML = `<div class="box">現在日時: <b>${dInfo.dateText}</b>（平時・非交戦の陣営間では海域遭遇しても戦闘は発生しません）<br>貿易: 輸出枠の使用量 <b>${tradeCost} / 上限${exportCap}</b>（残り${Math.max(0, exportCap - tradeCost)}。民需工場の輸出品で支払い。輸入量は各国カードで±50/ターンずつ交渉できます）${hist?`<br>船腹: 貨物<b>${Math.round(hist.shipping.cargo/10000)}万トン</b>／タンカー<b>${Math.round(hist.shipping.tanker/10000)}万トン</b>・効率${Math.round(hist.shipping.efficiency*100)}%　動員Lv${hist.mobilization.level}・疲弊${Math.round(hist.mobilization.fatigue)}　搭乗員${Math.round(hist.mobilization.aircrew)}名（練度${Math.round(hist.mobilization.aircrewQuality)}）　人的資源${Math.round(hist.mobilization.manpower/10000)}万人／熟練工${Math.round(hist.mobilization.skilled/10000)}万人／艦艇乗員${Math.round((hist.mobilization.navalCrew||0)/10000)}万人／船員${Math.round((hist.mobilization.seamen||0)/10000)}万人`:''}${factionNotice ? `<br><span style="color:#fca5a5;">${factionNotice}</span>` : ''}</div>${objectiveHtml}${condHtml}${chinaProcHtml}${ukOffHtml}${usEmgHtml}${decisionHtml}${allocationHtml}<div class="grid-2">${cards}</div>`;
    bindAll($('faction-modal-body'), 'data-decision-reopen', (id) => {
      const logs=[]; const r=global.SolomonHistorical.reopenDecision(strategicState,id,logs);
      logs.forEach((x)=>addStratLog&&addStratLog(x,'diplomacy'));
      if(!r.ok){factionNotice=r.reason;renderFactionModal(ctxObj); ctxObj.updateAll?.();return;}
      closeModal('faction-modal');
      showDecisionModal(ctxObj,id,()=>renderFactionModal(ctxObj));
    });
    bindAll($('faction-modal-body'), 'data-rail-priority', (v) => { const r=global.SolomonHistorical.setRailPriority(strategicState,playerSide,v); factionNotice=r.ok?'':r.reason; if(r.ok&&addStratLog)addStratLog(`【鉄道優先】${{military:'軍需',civilian:'民需',coal:'石炭'}[v]}優先へ切り替えました。`,'diplomacy'); renderFactionModal(ctxObj); ctxObj.updateAll?.(); });
    bindAll($('faction-modal-body'), 'data-alloc', (v) => { const [kind,key,delta]=v.split('|'); const r=global.SolomonHistorical.adjustAllocation(strategicState,playerSide,kind,key,Number(delta)); factionNotice=r.ok?'':r.reason; renderFactionModal(ctxObj); ctxObj.updateAll?.(); });
    bindAll($('faction-modal-body'), 'data-trade', (v) => {
      const [partner, rk, delta] = v.split('|');
      const cur = (strategicState.tradeContracts || []).find((c) => c.owner === playerSide && c.partner === partner && c.resourceKey === rk)?.amountPerTurn || 0;
      const r = api.setTradeContract(strategicState, partner, rk, cur + Number(delta));
      factionNotice = r.ok ? '' : r.reason;
      if (r.ok && addStratLog) addStratLog(`【貿易交渉】${api.ownerLabel ? api.ownerLabel(partner) : partner}からの${api.getResourceLabel ? api.getResourceLabel(rk) : rk}輸入を${r.amount}/ターンに設定しました。`, 'diplomacy');
      renderFactionModal(ctxObj); ctxObj.updateAll?.();
    });
    bindAll($('faction-modal-body'), 'data-ally-strength', (v) => { const [partner, k] = v.split('|'); allyReqStrength[partner] = k; renderFactionModal(ctxObj); ctxObj.updateAll?.(); });
    bindAll($('faction-modal-body'), 'data-ally-option', (v) => { const [partner, cat, opt] = v.split('|'); allyReqOption[`${partner}|${cat}`] = opt; renderFactionModal(ctxObj); ctxObj.updateAll?.(); });
    bindAll($('faction-modal-body'), 'data-ally-request', (v) => {
      const [partner, cat] = v.split('|');
      const logs = [];
      const optDefs = global.SolomonHistorical.allyRequestOptions ? global.SolomonHistorical.allyRequestOptions(partner, cat) : [];
      const optKey = optDefs.some((o) => o.key === allyReqOption[`${partner}|${cat}`])
        ? allyReqOption[`${partner}|${cat}`]
        : (optDefs.find((o) => global.SolomonHistorical.allyRequestEligibility(strategicState, partner, cat, o.key).ok)?.key
          || optDefs[0]?.key || null);
      const r = global.SolomonHistorical.issueAllyRequest(strategicState, partner, cat, allyReqStrength[partner] || 'normal', logs, optKey);
      // 結果と理由はログだけでなく外交モーダル内にも表示する
      factionNotice = !r.ok ? r.reason
        : r.result === 'accepted' ? `【要請結果】${global.SolomonHistorical.allyPartnerLabel(partner)}に受け入れられました。${r.reason || ''}`
        : r.result === 'conditional' ? `【要請結果】${global.SolomonHistorical.allyPartnerLabel(partner)}から弱い形なら可能との条件付き回答です。効果と負担は半分で、不要なら取り下げられます。`
        : `【要請結果】${global.SolomonHistorical.allyPartnerLabel(partner)}に断られました。${r.reason || ''}`;
      logs.forEach((x) => addStratLog && addStratLog(x, 'diplomacy'));
      renderFactionModal(ctxObj); ctxObj.updateAll?.();
    });
    bindAll($('faction-modal-body'), 'data-ally-withdraw', (v) => {
      const [partner, cat] = v.split('|');
      const logs = [];
      const r = global.SolomonHistorical.withdrawAllyRequest(strategicState, partner, cat, logs);
      factionNotice = r.ok ? '' : r.reason;
      logs.forEach((x) => addStratLog && addStratLog(x, 'diplomacy'));
      renderFactionModal(ctxObj); ctxObj.updateAll?.();
    });
    bindAll($('faction-modal-body'), 'data-ally-aidcap', (v) => {
      const [partner, delta] = v.split('|');
      const cur = global.SolomonHistorical.allyRequestSummary(strategicState, partner)?.aidCapMonthly || 0;
      const r = global.SolomonHistorical.setAllyAidCap(strategicState, partner, cur + Number(delta));
      factionNotice = r.ok ? '' : r.reason;
      if (r.ok && addStratLog) addStratLog(`【同盟国支援】${global.SolomonHistorical.allyPartnerLabel(partner)}への支援上限を工作機械${r.aidCapMonthly}/月に設定しました。`, 'diplomacy');
      renderFactionModal(ctxObj); ctxObj.updateAll?.();
    });
    openModal('faction-modal');
    if (keepScroll!=null&&factionCard) factionCard.scrollTop=keepScroll;
  }

  function renderSunkSummaryHtml(outcome) {
    const sunkOf = (owners, fb) => owners?.length ? owners.flatMap((o) => outcome.stats[o]?.sunk || []) : fb;
    const axisSunk = sunkOf(outcome.sideAOwners, outcome.stats.AXIS?.sunk || outcome.stats.JP.sunk);
    const alliesSunk = sunkOf(outcome.sideBOwners, outcome.stats.ALLIES?.sunk || outcome.stats.US.sunk);
    const lbl = (owners, fb) => owners?.length ? owners.map((o) => global.SolomonLogistics?.ownerLabel?.(o) || o).join('・') : fb;
    return `<div>${lbl(outcome.sideAOwners, '枢軸')}撃沈: ${axisSunk.join('・') || 'なし'}</div><div>${lbl(outcome.sideBOwners, '連合')}撃沈: ${alliesSunk.join('・') || 'なし'}</div>`;
  }

  const PHASE_LABELS = { recon: '索敵', air: '航空戦', surface: '砲雷撃戦', pursuit: '追撃・離脱' };
    const sideLabel = (owners, fallback) => owners?.length ? owners.map((o) => global.SolomonLogistics?.ownerLabel?.(o) || o).join('・') : fallback;
function renderBattleReportHtml(report) {
    if (!report) return '';
    const phaseHtml = Object.entries(PHASE_LABELS).map(([key, label]) => {
      const lines = report.phases?.[key] || [];
      if (!lines.length) return '';
      return `<div style="margin-top:6px;"><b>【${label}】</b>${lines.slice(0, 6).map((l) => `<div style="font-size:10.5px;opacity:.92;">${l}</div>`).join('')}${lines.length > 6 ? `<div style="font-size:10px;color:#9bc5e8;">他${lines.length - 6}件（参謀報告ログに記録）</div>` : ''}</div>`;
    }).join('');
    const HIT_LABELS = { gun: '砲', torp: '雷', bomb: '爆', strafe: '掃射', depth: '爆雷', mine: '機雷', fire: '火災', flood: '浸水', explosion: '誘爆', other: '他' };
    const hitText = (r) => Object.entries(HIT_LABELS)
      .filter(([cat]) => (r.hits?.[cat] || 0) > 0 || (r.damageBy?.[cat] || 0) > 0)
      .map(([cat, label]) => (r.hits?.[cat] || 0) > 0 ? `${label}${r.hits[cat]}` : `${label}損傷${r.damageBy[cat]}`)
      .join(' ') || '―';
    const rows = (report.shipRows || []).slice(0, 24).map((r) =>
      `<tr><td>${r.name}</td><td>${r.fleetShort}</td><td>${r.dmgBefore}%→${r.dmgAfter}%</td>` +
      `<td>${hitText(r)}</td>` +
      `<td class="state-cell">${[r.flood ? '浸水' : '', r.fire ? '火災' : '', ...(r.worstParts || [])].filter(Boolean).join('・') || '―'}</td>` +
      `<td><b>${r.verdict}</b></td></tr>`).join('');
    const sum = report.summary || {};
    return `<div class="box" style="border-color:#ffd166;background:rgba(32,24,6,0.9);max-height:62vh;overflow-y:auto;">` +
      `<div style="font-size:14px;font-weight:bold;color:#fff3c4;">${report.battleName}</div>` +
      `<div style="font-size:12px;font-weight:bold;margin:3px 0;">判定: ${report.verdict}</div>` +
      `<div style="font-size:11px;">戦果集計: ${sideLabel(sum.sideAOwners, '枢軸')}喪失 沈没${sum.axisSunk || 0}隻・大破${sum.axisHeavy || 0}隻 ／ ${sideLabel(sum.sideBOwners, '連合')}喪失 沈没${sum.alliesSunk || 0}隻・大破${sum.alliesHeavy || 0}隻 ／ 航空機喪失 ${report.airLoss || 0}機</div>` +
      phaseHtml +
      (rows ? `<div class="report-table-wrap"><table class="report-table" style="width:100%;font-size:10.5px;margin-top:8px;border-collapse:collapse;"><tr><th align="left">艦名</th><th align="left">所属</th><th align="left">損傷</th><th align="left">被弾内訳</th><th align="left">状態・主要損傷</th><th align="left">判定</th></tr>${rows}</table></div>${(report.shipRows || []).length > 24 ? `<div style="font-size:10px;color:#9bc5e8;">他${report.shipRows.length - 24}隻は省略（表示は24隻まで）</div>` : ''}` : '<div style="margin-top:6px;">艦艇の損傷は記録されていません。</div>') +
      `</div>`;
  }

  let encounterActionEncId = null; // 指揮移行・委任の実行中は両ボタンを止める（閉じて開き直しても保持）
  function openEncounterModal(enc, ctxObj) {
    const api = global.SolomonLogistics, { strategicState, addStratLog, updateAll } = ctxObj;
    if (!enc) return;
    const remaining = (strategicState.pendingEncounters || []).filter((e) => e.involvesPlayer).length;
    $('encounter-modal-title').textContent = `[海戦発生] ${enc.battleName || enc.zoneName} — 指揮方針の選択${remaining > 1 ? `（残り${remaining}件）` : ''}`;
    // 情報精度は地図・詳細パネルと同じ基準（索敵精度と識別記録の高い方）に揃える。
    // 正確な隻数・空母数は精度3のみ、精度2以下は推定表示にする。
    const fmtNames = (ids) => (ids || []).map((id) => {
      const f = strategicState.fleets.find((x) => x.id === id); if (!f) return null;
      const playerSide = strategicState.playerSide || 'JP';
      const friendly = f.owner === playerSide || api.isAlliedFaction?.(f.owner, playerSide);
      const alive = (f.ships || []).filter((sh) => !sh.sunk);
      if (friendly) {
        const cv = alive.filter((sh) => global.SolomonShips?.isCarrierRole?.(global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role)).length;
        return `${f.short}（${alive.length}隻${cv ? `・空母${cv}` : ''}）`;
      }
      const rq = global.SolomonStrategicMap?.reconQuality?.(f, strategicState.bases, strategicState.fleets, playerSide, strategicState.eraYear || 1935, strategicState.eraMonth || 1) || 0;
      const lv = Math.max(f.intel?.[playerSide]?.detailLevel || 0, rq);
      const approx = alive.length <= 2 ? '数隻' : `約${Math.max(5, Math.round(alive.length / 5) * 5)}隻`;
      if (lv >= 3) {
        const cv = alive.filter((sh) => global.SolomonShips?.isCarrierRole?.(global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role)).length;
        return `${f.short}（${alive.length}隻${cv ? `・空母${cv}` : ''}）`;
      }
      if (lv === 2) return `${api.ownerLabel(f.owner)}艦隊（推定${approx}）`;
      if (lv === 1) return `正体不明の敵艦隊（推定規模${approx}）`;
      return '正体不明の敵艦隊';
    }).filter(Boolean).join('・') || 'なし';
    const baseNames = (enc.baseIds || []).map((id) => strategicState.bases.find((b) => b.id === id)?.short).filter(Boolean).join('・');
    $('encounter-modal-body').innerHTML =
      `<div class="box" style="border-color:#ff7875;background:rgba(48,18,16,0.85);"><div style="font-size:12px;font-weight:bold;color:#fff3c4;">交戦海域: ${enc.zoneName}</div>` +
      `<div style="margin-top:4px;"><b>${sideLabel(enc.sideAOwners, '枢軸軍')}:</b> ${fmtNames(enc.axisFleets)}</div><div><b>${sideLabel(enc.sideBOwners, '連合軍')}:</b> ${fmtNames(enc.alliesFleets)}</div>` +
      (baseNames ? `<div style="margin-top:2px;"><b>参加基地航空:</b> ${baseNames}</div>` : '') +
      '<div style="margin-top:6px;font-size:10px;color:#ffd599;">※「自ら指揮」は1時間刻み最大72ターンの戦術マップへ移行（戦略時間は停止）、「司令官に委任」は戦略マップで解決し作戦報告を表示します。指揮方針を決めるまで次の3日へは進めません。閉じて戦況を確認したり任務・姿勢・航路を見直したりはできますが、参加部隊の編成・入出港・補給・即時攻撃はできません。</div></div>' +
      '<div class="chip-row" style="margin-top:8px;"><button type="button" class="chip warn" style="flex:1;padding:7px;font-size:11px;" id="btn-enc-direct">自ら指揮する（戦術マップへ）</button><button type="button" class="chip ok" style="flex:1;padding:7px;font-size:11px;" id="btn-enc-auto">司令官に委任する</button></div>';

    // 戦術移行用データ（バックアップ＋ハンドオフ）は対で扱う。どちらか一方でも
    // 残ると古い戦闘へ誤って移行したり次回起動で誤適用したりするため、掃除は両キー行う。
    const clearTacticalTransferKeys = async () => {
      const cui = global.SolomonCommonUI;
      if (!cui?.removeStoredPayload) return;
      // 結果も含めて対で掃除する（残留結果が次のバックアップへ誤適用されるのを防ぐ）
      await Promise.all([
        cui.removeStoredPayload('pacificwar_tactical_handoff'),
        cui.removeStoredPayload('pacificwar_strategic_backup'),
        cui.removeStoredPayload('pacificwar_tactical_result')
      ]);
    };
    const setEncounterButtonsDisabled = (disabled) => {
      ['btn-enc-direct', 'btn-enc-auto'].forEach((id) => { const b = $(id); if (b) b.disabled = disabled; });
    };
    if (encounterActionEncId === enc.id) setEncounterButtonsDisabled(true);
    $('btn-enc-direct').onclick = async () => {
      const btn = $('btn-enc-direct');
      if (btn?.disabled || encounterActionEncId) return; // 委任との同時実行・二重押下を防ぐ
      encounterActionEncId = enc.id;
      setEncounterButtonsDisabled(true);
      if (btn) btn.textContent = '戦術マップへ移行中…';
      try {
        const tacState = api.extractTacticalScenarioFromStrategic(strategicState, enc);
        const cui = global.SolomonCommonUI;
        if (!tacState || !cui?.saveStoredPayload) throw new Error('戦術データ生成に失敗しました。');
        // 文字列化は同期に済ませてから圧縮保存する。バックアップ→ハンドオフの順に書き、
        // 失敗したら残留データを掃除して、古い戦闘へ誤って移行しないようにする。
        const backupText = api.exportStrategicSaveData ? api.exportStrategicSaveData(strategicState) : JSON.stringify(strategicState);
        const handoffText = JSON.stringify(api.exportBattleState(tacState));
        const side = strategicState.playerSide || 'JP';
        const backupMeta = {
          scenarioTitle: strategicState.scenarioTitle || '', playerSide: side,
          currentTurn: strategicState.currentTurn || 1, eraYear: strategicState.eraYear || 1935,
          ownFleetCount: (strategicState.fleets || []).filter((f) => f.owner === side).length,
          ownBaseCount: (strategicState.bases || []).filter((b) => b.owner === side).length,
          baseCount: (strategicState.bases || []).length
        };
        await cui.removeStoredPayload('pacificwar_tactical_result'); // 古い結果を新しい戦闘へ誤適用しない
        const backupRes = await cui.saveStoredPayload('pacificwar_strategic_backup', 'strategic-backup', backupText, backupMeta);
        if (!backupRes.ok) throw new Error(backupRes.reason);
        const handoffRes = await cui.saveStoredPayload('pacificwar_tactical_handoff', 'tactical-handoff', handoffText, { currentTurn: strategicState.currentTurn || 1 });
        if (!handoffRes.ok) throw new Error(handoffRes.reason);
        window.location.href = './index.html';
      } catch (e) {
        // 保存失敗・生成失敗のいずれでも、対の片割れや旧残留を残さない
        await clearTacticalTransferKeys();
        encounterActionEncId = null;
        setEncounterButtonsDisabled(false);
        if (btn) btn.textContent = '自ら指揮する（戦術マップへ）';
        const reason = e?.message || 'ブラウザへ保存できませんでした。';
        addStratLog(`【戦術移行中止】${reason}`, 'combat');
        window.noticeDialog?.(`戦術マップへ移行できませんでした。${reason}`);
      }
    };
    $('btn-enc-auto').onclick = async () => {
      const autoBtn = $('btn-enc-auto');
      if (autoBtn?.disabled || encounterActionEncId) return; // 指揮移行との同時実行・二重押下を防ぐ
      encounterActionEncId = enc.id;
      setEncounterButtonsDisabled(true);
      const res = api.resolveDelegatedBattle(strategicState, enc);
      if (res.ok && res.report) {
        addStratLog(`【委任戦闘決着・${res.report.battleName}】判定: ${res.report.verdict}（${sideLabel(res.report.summary.sideAOwners, '枢軸')}喪失${res.report.summary.axisSunk}隻 / ${sideLabel(res.report.summary.sideBOwners, '連合')}喪失${res.report.summary.alliesSunk}隻）`, 'combat');
        (res.logs || []).slice(0, 40).forEach((l) => addStratLog(l, 'combat'));
        $('encounter-modal-title').textContent = `作戦報告 — ${res.report.battleName}`;
        const next = (strategicState.pendingEncounters || [])[0];
        $('encounter-modal-body').innerHTML = renderBattleReportHtml(res.report) +
          (next ? `<div class="chip-row" style="margin-top:8px;"><button type="button" class="chip warn" style="flex:1;padding:7px;font-size:11px;" id="btn-enc-next">次の海戦へ（残り${strategicState.pendingEncounters.length}件）</button></div>` : '');
        if (next) $('btn-enc-next').onclick = () => openEncounterModal(next, ctxObj);
      } else {
        addStratLog(`【委任戦闘失敗】${res.reason || '原因不明のため実行できませんでした'}`, 'combat');
      }
      // 委任で決着した戦闘の残留ハンドオフ・バックアップは掃除する
      // （残ると次回起動や短編開始で古い戦闘へ誤って移行・再適用しかねない）
      if (res.ok) await clearTacticalTransferKeys();
      encounterActionEncId = null;
      if (!res.ok) setEncounterButtonsDisabled(false);
      updateAll();
    };
    openModal('encounter-modal');
  }

  function showReturnedBattleSummary(report, addStratLog, ctxObj) {
    const world = global.SolomonStrategicWorld;
    if (!report?.outcome) return;
    const o = report.outcome, zName = (world.STRATEGIC_SEA_ZONES || []).find((z) => z.id === report.syncInfo?.zoneId)?.name || '作戦海域';
    addStratLog(`【戦術指揮帰還・${zName}】判定: ${o.verdict}（生還${report.syncInfo?.survivingCount || 0}隻 / 戦没${report.syncInfo?.lostCount || 0}隻）`, 'combat');
    $('encounter-modal-title').textContent = `作戦報告 — ${report.syncInfo?.report?.battleName || `${zName}沖海戦`}`;
    const next = ctxObj?.strategicState?.pendingEncounters?.[0];
    $('encounter-modal-body').innerHTML = (report.syncInfo?.report ? renderBattleReportHtml(report.syncInfo.report)
      : `<div class="box"><b>総合判定: ${o.verdict}</b>${renderSunkSummaryHtml(o)}</div>`) +
      (next ? `<div class="chip-row" style="margin-top:8px;"><button type="button" class="chip warn" style="flex:1;padding:7px;font-size:11px;" id="btn-enc-next">次の海戦へ（残り${ctxObj.strategicState.pendingEncounters.length}件）</button></div>` : '');
    if (next) $('btn-enc-next').onclick = () => openEncounterModal(next, ctxObj);
    openModal('encounter-modal');
  }

  global.SolomonStrategicUI = {
    formatEquipmentSummary,
    formatBaseProductionSummary,
    buildStaffTodoItems,
    renderStaffTodo,
    resetTreeNotice: () => { treeNotice = ''; },
    redrawOpenTechConnectors,
    renderTechModal,
    renderLogisticsSummaryModal,
    renderFacilityModal,
    renderAutoConvoyModal,
    openFerryModal,
    renderFactoryAndPoolModal,
    renderDockModal,
    openLoadingModal,
    openStratSplitModal,
    renderFactionModal,
    showDecisionModal,
    showJudgmentModal,
    openEncounterModal,
    isEncounterActionInProgress: () => Boolean(encounterActionEncId),
    showReturnedBattleSummary
  };
})(window);
