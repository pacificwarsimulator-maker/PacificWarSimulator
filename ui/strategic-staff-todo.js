// 参謀TODO（今やるべきこと）: ui/strategic-modals.js から切り出し（2026-12-24 保守性）
// 他モーダルの描画は SolomonStrategicUI 公開API経由で呼ぶ（循環参照を避ける）。
(function(global) {
  const cui = global.SolomonCommonUI || {};
  const { $, bindAll, isFriendlyOwner } = cui;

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
      if (action === 'tech') { global.SolomonStrategicUI.resetTreeNotice(); global.SolomonStrategicUI.renderTechModal(ctxObj); }
      else if (action === 'factions') global.SolomonStrategicUI.renderFactionModal(ctxObj);
      else if (action === 'factory') global.SolomonStrategicUI.renderFactoryAndPoolModal(ctxObj);
      else if (action === 'factory-rail') global.SolomonStrategicUI.renderFactoryAndPoolModal(ctxObj, null, 'rail');
      else if (action === 'dock') { if (el?.dataset?.todoBase) setSelection?.('base', el.dataset.todoBase); global.SolomonStrategicUI.renderDockModal(ctxObj); }
      else if (action === 'logistics') global.SolomonStrategicUI.renderLogisticsSummaryModal(ctxObj);
      else if (action === 'wiki') cui.openWikiLazy?.('tutorial');
      else if (action === 'tactical') {
        const enc = (strategicState.pendingEncounters || [])[0];
        if (enc) global.SolomonStrategicUI.openEncounterModal(enc, ctxObj);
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


  global.SolomonStrategicStaffTodo = { buildStaffTodoItems, renderStaffTodo };
})(window);
