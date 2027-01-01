(function(global){
  // 作戦命令型陸戦: 部隊ごとに攻撃/防御/砲撃/包囲/後退/待機を設定する。
  // 旧ヘックス戦術戦闘は廃止。命令は次回戦略ターン、または即時実行で3日分解決する。
  function openOperationOrders(base, strategicState, renderDetailPanel) {
    const playerSide = strategicState.playerSide || 'JP';
    const ground = global.SolomonGround;
    const orders = ground?.OPERATION_ORDERS || {};
    const isDefender = base.owner === playerSide || global.SolomonLogistics?.isAlliedFaction?.(base.owner, playerSide);
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.92);z-index:9999;display:flex;align-items:center;justify-content:center;';
    document.body.appendChild(modal);
    let reportLines = (base.lastOperationReport?.logs || []).slice();

    const ownUnits = () => (base.groundUnits || []).filter((u) => u.owner === playerSide && !u.marching && (u.manpower || 0) > 0);
    const enemyUnits = () => (base.groundUnits || []).filter((u) => u.owner !== playerSide && global.SolomonLogistics?.areFactionsAtWar?.(u.owner, playerSide, strategicState.eraYear||1935, strategicState.eraMonth||1) && !u.marching && (u.manpower || 0) > 0);
    const esc = global.SolomonCommonUI.escapeHtml; // 正本: ui/common.js

    const render = () => {
      const mine = ownUnits(), enemy = enemyUnits();
      const selectedOrders = new Map(mine.map((u) => [u.id, ground?.getEffectiveOperationOrder?.(u, isDefender, playerSide) || 'wait']));
      const bombardUnits = mine.filter((u) => selectedOrders.get(u.id) === 'bombard');
      const bombardMen = bombardUnits.reduce((a, u) => a + (u.manpower || 0), 0);
      const screenMen = mine.reduce((a, u) => {
        const profile = ground?.getUnitBranchProfile?.(u);
        if (!profile?.isScreenBranch) return a;
        const order = selectedOrders.get(u.id);
        if (['attack','defense','encircle'].includes(order)) return a + (u.manpower || 0) * (u.reserve && order === 'defense' ? 0.75 : 1);
        if (order === 'wait') return a + (u.manpower || 0) * 0.5;
        if (order === 'bombard') return a + (u.manpower || 0) * 0.25;
        return a;
      }, 0);
      const screenRatio = bombardMen > 0 ? screenMen / bombardMen : 1;
      const enemyArtillery = enemy.some((u) => ground?.getUnitBranchProfile?.(u)?.hasArtillery);
      const warnings = [];
      if (bombardUnits.length && bombardUnits.some((u) => !ground?.getUnitBranchProfile?.(u)?.hasArtillery)) warnings.push('砲兵装備がない部隊に砲撃命令が出ています。その部隊の砲撃は有効になりません。');
      if (bombardUnits.length && screenRatio < 0.5) warnings.push(`掩護歩兵が不足しています（掩護比${Math.round(screenRatio*100)}%）。敵歩兵・機甲の逆襲を受ける危険があります。歩兵・機甲を攻撃/防御/包囲に置いてください。`);
      if (bombardUnits.length && enemyArtillery) warnings.push('敵砲兵がいる模様です。砲撃すると対抗射撃を受ける可能性があります。');
      if (!isDefender && mine.length && mine.every((u) => ['bombard','retreat','wait'].includes(selectedOrders.get(u.id)))) warnings.push('現在の命令では占領できません。占領には歩兵・機甲などの攻撃/防御/包囲が必要です。');
      const reserveMen = mine.filter((u) => u.reserve && selectedOrders.get(u.id) === 'defense').reduce((a, u) => a + (u.manpower || 0), 0);
      const ownScreenMen = mine.filter((u) => ground?.getUnitBranchProfile?.(u)?.isScreenBranch).reduce((a, u) => a + (u.manpower || 0), 0);
      if (reserveMen > 0 && ownScreenMen > 0 && reserveMen / ownScreenMen > 0.4) warnings.push(`予備隊が掩護戦力の${Math.round(reserveMen / ownScreenMen * 100)}%を占めています。前線が薄くなり突破されやすくなります。推奨は25〜40%です。`);
      const terrain = ground?.getBattleTerrain?.(base) || { label: '平原', desc: '' };
      const breakthrough = Math.max(0, Math.min(100, base.groundBattle?.breakthrough || 0));
      // バーは4段階の中点幅だけ（正確値を幅から読めないように。2026-12-28）
      const btSegW = breakthrough >= 75 ? 87 : breakthrough >= 50 ? 62
        : breakthrough >= 25 ? 37 : 12;
      const phase = ground?.getBreakthroughPhase?.(breakthrough) || { label: '膠着' };
      const ownMen = (base.groundUnits || []).filter((u) => !u.marching && (u.owner === playerSide || global.SolomonLogistics?.isAlliedFaction?.(u.owner, playerSide))).reduce((a, u) => a + (u.manpower || 0), 0);
      // 敵兵力の実数は表示・予測に使わない（推定値のみ）
      const assaultMen = mine.filter((u) => ['attack','encircle'].includes(selectedOrders.get(u.id)) && ground?.getUnitBranchProfile?.(u)?.isScreenBranch).reduce((a, u) => a + (u.manpower || 0), 0);
      const reconAcc=global.SolomonHistorical?.reconAccuracy?.(base,playerSide)||0.6;
      // 部隊ID固定の種（ターン引き直し平均化防止）
      const estimateMen=(u)=>{let hash=0;const seed=String(u.id||u.name); for(let i=0;i<seed.length;i++)hash=(hash*31+seed.charCodeAt(i))%997;const err=(hash/997-0.5)*2*(1-reconAcc);return Math.max(100,Math.round(u.manpower*(1+err)/100)*100);};
      const forecast = isDefender
        ? (reserveMen > 0 ? '予備隊で突破口を塞ぐ構えです。' : breakthrough >= 50 ? '突破口が開いています。予備隊の指定を検討してください。' : '防衛線を維持する構えです。')
        : assaultMen <= 0 ? '歩兵・機甲の突入がないため、突破口は開きません。'
        : ownMen > enemy.reduce((a,u)=>a+estimateMen(u),0) * 1.4 ? '突破が進みそうな戦力比です。'
        : ownMen < enemy.reduce((a,u)=>a+estimateMen(u),0) * 0.7 ? '押し返されそうな戦力比です。砲撃制圧や増援を検討してください。'
        : '膠着しそうな戦力比です。砲撃と歩兵攻撃の組み合わせが重要です。';

      const unitRows = mine.map((u) => {
        const profile = ground?.getUnitBranchProfile?.(u) || {};
        const current = selectedOrders.get(u.id);
        const equipment = Object.entries(u.equipment || {}).filter(([,c]) => c > 0)
          .map(([k,c]) => `${ground?.GROUND_WEAPON_TYPES?.[k]?.name || k}×${c}`).join('・') || '装備なし';
        const eqDetail = global.SolomonHistorical?.equipmentFillDetail?.(u, base);
        const eqText = eqDetail ? `装備充足${Math.round(eqDetail.fill*100)}%（基準${Math.round(eqDetail.baseline*100)}%${eqDetail.shortest && eqDetail.fill < eqDetail.baseline - 0.05 ? `・最不足:${eqDetail.shortest.label}${Math.round(eqDetail.shortest.fill*100)}%` : ''}）` : '';
        return `<div style="border:1px solid #1e3a5f;border-radius:8px;padding:8px;margin:7px 0;background:#07182b;">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;"><b>${esc(u.name)}</b><span>${esc(profile.branchLabel || '歩兵')}／${u.manpower}名／組織率${Math.round(u.orgPct ?? 100)}%／${esc(eqText)}</span></div>
          <div style="font-size:11px;color:#9bc5e8;margin:3px 0;">${esc(equipment)}${profile.hasArtillery ? `／砲兵火力${Math.round(profile.artilleryPower)}` : ''}</div>
          <label style="font-size:12px;">作戦命令 <select class="op-order" data-unit-id="${esc(u.id)}" style="background:#0b1e33;color:#e0f2fe;border:1px solid #38bdf8;border-radius:5px;padding:5px;">
            ${Object.values(orders).map((o) => `<option value="${o.key}" ${o.key === current ? 'selected' : ''}>${o.label}</option>`).join('')}
          </select></label>
          <span style="font-size:11px;color:#bae6fd;">${esc(orders[current]?.desc || '')}</span>
          ${profile.isScreenBranch ? `<label style="display:block;font-size:12px;margin-top:5px;color:${current === 'defense' ? '#fde68a' : '#64748b'};"><input type="checkbox" class="op-reserve" data-unit-id="${esc(u.id)}" ${u.reserve && current === 'defense' ? 'checked' : ''} ${current !== 'defense' || (u.reserveCooldownUntilTurn || 0) >= (strategicState.currentTurn || 1) ? 'disabled' : ''}> 予備隊（防御命令のみ・突破時に自動逆襲${(u.reserveCooldownUntilTurn || 0) >= (strategicState.currentTurn || 1) ? '・投入直後のため指定不可' : ''}）</label>` : ''}
        </div>`;
      }).join('');

      modal.innerHTML = `<div style="background:#0b1e33;border:1px solid #38bdf8;border-radius:10px;padding:14px;max-width:760px;width:96%;max-height:94vh;overflow:auto;color:#e0f2fe;">
        <b style="font-size:16px;">⚔ 作戦命令：${esc(base.name)}</b>
        <div style="font-size:12px;margin:6px 0;">${isDefender ? '守備側' : '攻撃側'}として、部隊ごとに命令を設定します。命令は変更した時点で保存されます。「閉じる」だけでも次回戦略ターン（3日）で自動解決されます。</div>
        <div style="font-size:12px;background:#020617;border:1px solid #1e3a5f;border-radius:7px;padding:8px;">
          敵軍（偵察精度${Math.round(reconAcc*100)}%）：${enemy.length ? `敵部隊（推定合計約${Math.round(enemy.reduce((a,u)=>a+estimateMen(u),0)/500)*500}名級${enemyArtillery ? '・砲兵ありと推定' : ''}）` : '確認できる敵部隊なし'}<br>
          拠点防御：${(() => {
            // 自軍部隊が同居している場合は直接観測できる範囲として正確表示。
            // 同居が無ければ偵察記録（observedDefenses）経由か「確認できず」。
            // 不存在は確定しない。観測記録は鮮度5ターン以内だけ使い、
            // 沿岸砲・泊地機雷を要塞・陸上地雷原へ読み替えない（2026-12-28）
            const directObs = isDefender || mine.length > 0;
            const snapDef = base.intel?.[playerSide];
            const obsAge = snapDef?.observedTurn
              ? (strategicState.currentTurn || 1) - snapDef.observedTurn : Infinity;
            const observed = obsAge >= 0 && obsAge <= 5
              ? (snapDef.observedDefenses || []) : [];
            // 要塞・地雷原推定帯（2027-01-01）: 同居でなければ偵察記録の帯だけ
            const fortAge = snapDef?.estFortTurn
              ? (strategicState.currentTurn || 1) - snapDef.estFortTurn : Infinity;
            const mineAge = snapDef?.estMinefieldTurn
              ? (strategicState.currentTurn || 1) - snapDef.estMinefieldTurn : Infinity;
            const fort = directObs
              ? ((base.fortLevel || 0) > 0 ? '陣地ありと推定' : '要塞確認できず')
              : fortAge >= 0 && fortAge <= 5 && Number.isFinite(snapDef?.estFortBand)
                ? (window.SolomonLogistics?.fortBandLabel?.(snapDef.estFortBand) || '要塞確認できず')
                : observed.includes('掩体壕・トーチカ群') ? '陣地ありと推定' : '要塞確認できず';
            const mineF = directObs
              ? ((base.minefields || 0) > 0 ? '地雷原警戒が必要' : '地雷原確認できず')
              : mineAge >= 0 && mineAge <= 5 && Number.isFinite(snapDef?.estMinefieldBand)
                ? (window.SolomonLogistics?.minefieldBandLabel?.(snapDef.estMinefieldBand) || '地雷原確認できず')
                : observed.includes('泊地機雷原警戒') ? '泊地機雷原警戒と推定' : '地雷原確認できず';
            return `${fort}／${mineF}`;
          })()}（詳細は偵察で判明）<br>
          地形：${esc(terrain.label)}（${esc(terrain.desc)}）<br>
          戦況：${esc(phase.label)}／${esc(forecast)}
          <div style="height:9px;background:#1e293b;border-radius:99px;overflow:hidden;margin-top:5px;"><div style="height:100%;width:${btSegW}%;background:${breakthrough >= 75 ? '#ef4444' : breakthrough >= 50 ? '#f59e0b' : breakthrough >= 25 ? '#38bdf8' : '#64748b'};"></div></div>
        </div>
        ${warnings.length ? `<div style="margin:8px 0;padding:8px;border:1px solid #f59e0b;border-radius:7px;background:rgba(120,53,15,.55);font-size:12px;">${warnings.map((w) => `⚠ ${esc(w)}`).join('<br>')}</div>` : ''}
        ${mine.length ? unitRows : '<div style="margin:12px 0;">命令できる自軍部隊がいません。</div>'}
        ${reportLines.length ? `<div style="margin-top:10px;background:#020617;border:1px solid #1e3a5f;border-radius:7px;padding:8px;font-size:11px;max-height:150px;overflow:auto;"><b>直近の作戦報告</b><br>${reportLines.map(esc).join('<br>')}</div>` : ''}
        <div style="margin-top:12px;display:flex;gap:7px;flex-wrap:wrap;">
          <button id="op-save" class="chip ok">閉じる（変更は保存済み）</button>
          <button id="op-execute" class="chip" style="background:#7f1d1d;" ${mine.length && enemy.length && base.operationExecutedTurn !== (strategicState.currentTurn || 1) && !(strategicState.pendingEncounters || []).some((e) => e.involvesPlayer) ? '' : 'disabled'}>${(strategicState.pendingEncounters || []).some((e) => e.involvesPlayer) ? '海戦判断待ちのため実行不可' : base.operationExecutedTurn === (strategicState.currentTurn || 1) ? '今ターンは実行済み' : enemy.length? '今すぐ実行（3日分を前倒し）' : '確認できる敵部隊がないため実行不要'}</button>
        </div>
        <div style="font-size:11px;color:#9bc5e8;margin-top:7px;">「今すぐ実行」はこの場で3日分を前倒し解決します（弾薬消費・損害は取消不可）。即時実行した拠点は次回戦略ターンで二重に解決されません。</div>
      </div>`;

      const saveOrders = () => {
        modal.querySelectorAll('.op-order').forEach((sel) => {
          const unit = mine.find((u) => u.id === sel.dataset.unitId);
          if (unit) ground?.setOperationOrder?.(unit, sel.value);
        });
        const currentOrders = new Map(Array.from(modal.querySelectorAll('.op-order')).map((sel) => [sel.dataset.unitId, sel.value]));
        modal.querySelectorAll('.op-reserve').forEach((box) => {
          const unit = mine.find((u) => u.id === box.dataset.unitId);
          if (unit) ground?.setReserve?.(unit, box.checked && currentOrders.get(unit.id) === 'defense', strategicState.currentTurn || 1);
        });
      };
      modal.querySelectorAll('.op-order').forEach((sel) => { sel.onchange = () => { saveOrders(); render(); }; });
      modal.querySelectorAll('.op-reserve').forEach((box) => { box.onchange = () => { saveOrders(); render(); }; });
      const saveBtn = modal.querySelector('#op-save');
      if (saveBtn) saveBtn.onclick = () => { saveOrders(); modal.remove(); renderDetailPanel(); };
      const execBtn = modal.querySelector('#op-execute');
      if (execBtn) execBtn.onclick = () => {
        if ((strategicState.pendingEncounters || []).some((e) => e.involvesPlayer)) return; // 海戦判断待ち中は時間を前倒ししない
        if (base.operationExecutedTurn === (strategicState.currentTurn || 1)) return;
        saveOrders();
        base.operationExecutedTurn = strategicState.currentTurn || 1;
        const res = ground?.resolveBaseGroundBattle?.(base, strategicState, playerSide, window.SolomonConstants.STRATEGIC_TURN_HOURS);
        base.operationResolvedTurn = (strategicState.currentTurn || 1) + 1;
        reportLines = res?.logs?.length ? res.logs : ['作戦を実行しましたが、交戦は発生しませんでした。'];
        render();
        renderDetailPanel();
      };
    };
    render();
  }

  // 陸上部隊編成・移動: 部隊ごとに選択して移動/進撃
  function openGroundMove(base, strategicState, renderDetailPanel) {
    const playerSide = strategicState.playerSide || 'JP';
    const units = (base.groundUnits || []).filter((u) => u.owner === playerSide && !u.marching && (u.manpower || 0) > 0);
    const esc = global.SolomonCommonUI.escapeHtml; // 正本: ui/common.js
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.88);z-index:9999;display:flex;align-items:center;justify-content:center;padding:8px;';
    document.body.appendChild(modal);
    const dests = (base.landRoutes || []).map((lr) => { const d = strategicState.bases.find((x) => x.id === lr.to); return d ? { lr, d } : null; }).filter(Boolean);
    const destLabel = ({ lr, d }, ids) => {
      const friendly = d.owner === playerSide || global.SolomonLogistics?.isAlliedFaction?.(d.owner, playerSide);
      const q = ids.length ? global.SolomonGround?.landMarchQuote?.(base, d.id, ids, strategicState, playerSide) : null;
      const eta = q?.ok ? `・約${q.estHours}時間${q.congestion > 1.05 ? `・渋滞で所要約${Math.round(q.congestion * 100)}%` : ''}` : (q && !q.ok ? `・${q.reason}` : '');
      return `${friendly ? '移動' : '進撃'}: ${esc(d.short)}（${lr.nm}nm${eta}）`;
    };
    modal.innerHTML = `<div style="background:#0b1e33;border:1px solid #38bdf8;border-radius:10px;padding:14px;max-width:560px;width:94%;max-height:90vh;overflow:auto;color:#e0f2fe;">
      <b style="font-size:15px;">陸上部隊編成・移動（${esc(base.name)}）</b>
      <div style="margin:10px 0;font-size:12px;">${units.length ? units.map((u) => `<label style="display:block;margin:4px 0;"><input type="checkbox" class="gm-unit" value="${esc(u.id)}" checked> ${esc(u.name)}（${u.manpower}名） <button type="button" class="chip gm-split" data-id="${esc(u.id)}">兵科ごとに分割</button></label>`).join('') : '移動可能な自軍部隊がいません。'}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">${dests.map((dest) => `<button type="button" class="chip gm-dest" data-to="${esc(dest.d.id)}">${destLabel(dest, units.map((u) => u.id))}</button>`).join('')}<button type="button" class="chip" id="gm-close">閉じる</button><div id="gm-msg" style="margin-top:8px;color:#fca5a5;font-size:12px;"></div></div></div>`;
    modal.querySelector('#gm-close').onclick = () => modal.remove();
    // 選択部隊が変わったら渋滞・所要時間の表示も実行条件へ合わせ直す
    modal.querySelectorAll('.gm-unit').forEach((box) => { box.onchange = () => {
      const ids = Array.from(modal.querySelectorAll('.gm-unit:checked')).map((el) => el.value);
      modal.querySelectorAll('.gm-dest').forEach((btn) => {
        const dest = dests.find((x) => x.d.id === btn.dataset.to);
        if (dest) btn.textContent = destLabel(dest, ids);
      });
    }; });
    modal.querySelectorAll('.gm-split').forEach((btn)=>{ btn.onclick=(ev)=>{ ev.preventDefault(); const res=global.SolomonGround?.splitUnitByBranch?.(base,btn.dataset.id); modal.innerHTML=`<div style="background:#0b1e33;border:1px solid #38bdf8;border-radius:10px;padding:16px;max-width:440px;width:92%;color:#e0f2fe;">${res?.ok?'兵科ごとに分割しました：'+res.names.map(esc).join('・'):esc(res?.reason||'分割できません')}<div style="margin-top:10px;"><button type="button" class="chip ok" id="gm-ok2">編成・移動へ戻る</button></div></div>`; modal.querySelector('#gm-ok2').onclick=()=>{modal.remove();renderDetailPanel();openGroundMove(base,strategicState,renderDetailPanel);}; }; });
    modal.querySelectorAll('.gm-dest').forEach((btn) => { btn.onclick = () => {
      const ids = Array.from(modal.querySelectorAll('.gm-unit:checked')).map((el) => el.value);
      if (!ids.length) { const msg = modal.querySelector('#gm-msg'); if (msg) msg.textContent = '移動する部隊を1つ以上選択してください。'; return; }
      const dst = strategicState.bases.find((x) => x.id === btn.dataset.to);
      const friendly = dst.owner === playerSide || global.SolomonLogistics?.isAlliedFaction?.(dst.owner, playerSide);
      const res = global.SolomonGround?.startLandMarch?.(base, btn.dataset.to, ids, strategicState, playerSide);
      modal.innerHTML = `<div style="background:#0b1e33;border:1px solid #38bdf8;border-radius:10px;padding:16px;max-width:440px;width:92%;color:#e0f2fe;">${res?.ok ? `${res.movedNames.join('・')}が${res.destName}へ${friendly ? '移動' : '進撃'}開始（${res.terrainLabel}・${res.distNm}nm・約${res.estHours}時間${res.congestion > 1.05 ? `・渋滞で所要約${Math.round(res.congestion * 100)}%` : ''}）。` : (res?.reason || '移動できません。')}<div style="margin-top:10px;"><button class="chip ok" id="gm-ok">了解</button></div></div>`; modal.querySelector('#gm-ok').onclick = () => { modal.remove(); renderDetailPanel(); };
    }; });
  }
  global.SolomonTacticalBattle = { openOperationOrders, openGroundMove };
})(window);
