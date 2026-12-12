(function(global){
  // 戦術戦闘: ショートシナリオ型グリッドマップ。1ターン1時間・最大72時間。
  // 自軍ユニットをタップ→移動先マス/隣接敵をタップ。委任も可。
  function openTacticalBattle(base, strategicState, renderDetailPanel) {
    const playerSide = strategicState.playerSide || 'JP';
    let hour = 0; const logLines = [`【${base.name}攻防戦】戦術戦闘開始（1ターン=1時間、最大72時間）`];
    const W = 14, H = 9;
    const mine0 = (base.groundUnits || []).filter((u) => u.owner === playerSide && !u.marching);
    const enemy0 = (base.groundUnits || []).filter((u) => u.owner !== playerSide && !u.marching && (u.manpower || 0) > 0);
    mine0.forEach((u, i) => { u.tx = 2; u.ty = Math.min(H - 1, 1 + i * 2); });
    enemy0.forEach((u, i) => { u.tx = W - 3; u.ty = Math.min(H - 1, 1 + i * 2); });
    let selected = null;
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.92);z-index:9999;display:flex;align-items:center;justify-content:center;';
    document.body.appendChild(modal);
    const nearbyFleets = (strategicState.fleets || []).filter((f) => f.owner === playerSide && (f.ships || []).some((sh) => !sh.sunk) && Math.abs((f.lat ?? 999) - base.lat) < 3 && Math.abs((f.lon ?? 999) - base.lon) < 3);
    const airCount = Object.values(base.airUnits || {}).reduce((a, c) => a + c, 0);
    const rng = () => global.SolomonRng ? global.SolomonRng.random() : 0.5;
    const render = () => {
      const mine = (base.groundUnits || []).filter((u) => u.owner === playerSide && !u.marching && (u.manpower || 0) > 0);
      const enemy = (base.groundUnits || []).filter((u) => u.owner !== playerSide && !u.marching && (u.manpower || 0) > 0);
      const done = !enemy.length || !mine.length || hour >= 72;
      let grid = '';
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const u = [...mine, ...enemy].find((v) => v.tx === x && v.ty === y);
        const isBase = x === W - 3 && y === Math.floor(H / 2);
        const bg = u ? (u.owner === playerSide ? '#0369a1' : '#991b1b') : isBase ? '#713f12' : ((x + y) % 2 ? '#14532d' : '#166534');
        const label = u ? `${u.name.slice(0, 4)}<br>${u.manpower}` : isBase ? base.short : '';
        const sel = selected && u === selected ? 'outline:2px solid #facc15;' : '';
        grid += `<div data-cell="${x},${y}" style="background:${bg};${sel}border:1px solid #052e16;color:#fff;font-size:9px;line-height:1.2;display:flex;align-items:center;justify-content:center;text-align:center;min-height:34px;cursor:pointer;">${label}</div>`;
      }
      modal.innerHTML = `<div style="background:#0b1e33;border:1px solid #38bdf8;border-radius:10px;padding:12px;max-width:720px;width:96%;max-height:94vh;overflow:auto;color:#e0f2fe;">
        <b style="font-size:15px;">⚔ ${base.name} 戦術戦闘</b> <span style="color:#fde68a;">経過 ${hour}時間 / 72時間</span>
        <div style="font-size:11px;margin:4px 0;">自軍ユニットをタップ→移動先マス、または隣接する敵をタップで攻撃。${selected ? `選択中: ${selected.name}` : ''}</div>
        <div style="display:grid;grid-template-columns:repeat(${W},1fr);gap:1px;">${grid}</div>
        <div style="margin:8px 0;font-size:12px;">自軍: ${mine.map((u) => `${u.name}(${u.manpower}名)`).join('・') || 'なし'}<br>敵軍: ${enemy.map((u) => `${u.name}(${u.manpower}名)`).join('・') || 'なし'}<br>参加戦力: ${[nearbyFleets.length ? `艦隊${nearbyFleets.length}部隊（艦砲射撃可）` : '', airCount ? `基地航空隊${airCount}機（航空支援可）` : ''].filter(Boolean).join('・') || 'なし'}</div>
        <div style="background:#020617;border:1px solid #1e3a5f;border-radius:6px;padding:8px;font-size:11px;height:110px;overflow:auto;">${logLines.slice(-30).join('<br>')}</div>
        <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;">
        ${done ? '<button id="tb-close" class="chip ok">戦闘終了（戦略マップへ）</button>' : `
          <button id="tb-wait" class="chip">1時間待機・砲撃</button>
          ${nearbyFleets.length ? '<button id="tb-naval" class="chip">艦砲射撃（1時間）</button>' : ''}
          ${airCount ? '<button id="tb-air" class="chip">航空支援（1時間）</button>' : ''}
          <button id="tb-delegate" class="chip">AIに委任（決着まで自動）</button>
          <button id="tb-close" class="chip">中断して戻る</button>`}
        </div></div>`;
      const step = (hours) => { const res = global.SolomonGround?.resolveBaseGroundBattle?.(base, strategicState, playerSide, hours); hour += hours; (res?.logs || []).forEach((l) => logLines.push(l)); if (res?.captured) logLines.push(`【占領】${base.name}を確保！`); render(); };
      modal.querySelectorAll('[data-cell]').forEach((cell) => { cell.onclick = () => {
        if (done) return;
        const [x, y] = cell.dataset.cell.split(',').map(Number);
        const u = [...mine, ...enemy].find((v) => v.tx === x && v.ty === y);
        if (u && u.owner === playerSide) { selected = u; render(); return; }
        if (!selected) return;
        const dist = Math.abs(selected.tx - x) + Math.abs(selected.ty - y);
        if (u && u.owner !== playerSide) {
          if (dist > 2) { logLines.push('敵が遠すぎます（射程2マス）。接近してください。'); render(); return; }
          const loss = Math.min(u.manpower, Math.round(selected.manpower * 0.03 * (0.6 + rng())));
          u.manpower -= loss; logLines.push(`【攻撃】${selected.name}が${u.name}を攻撃、約${loss}名の損害。`);
          if (u.manpower <= 0) { base.groundUnits = base.groundUnits.filter((v) => v !== u); logLines.push(`・${u.name}は壊滅した。`); }
          hour += 1; render(); return;
        }
        if (dist <= 3 && !u) { selected.tx = x; selected.ty = y; hour += 1; logLines.push(`【移動】${selected.name}が前進した。`); render(); }
      }; });
      const wait = modal.querySelector('#tb-wait'); if (wait) wait.onclick = () => step(1);
      const support = (kind) => { const t = enemy[0]; if (!t) return; const power = kind === 'naval' ? nearbyFleets.reduce((a, f) => a + (f.ships || []).filter((sh) => !sh.sunk).length * 14, 0) : airCount * 3; const loss = Math.min(t.manpower, Math.round(power * (0.5 + rng()))); t.manpower -= loss; hour += 1; logLines.push(kind === 'naval' ? `【艦砲射撃】${t.name}に約${loss}名の損害。` : `【航空支援】${t.name}に約${loss}名の損害。`); if (t.manpower <= 0) base.groundUnits = base.groundUnits.filter((v) => v !== t); render(); };
      const nav = modal.querySelector('#tb-naval'); if (nav) nav.onclick = () => support('naval');
      const air = modal.querySelector('#tb-air'); if (air) air.onclick = () => support('air');
      const del = modal.querySelector('#tb-delegate'); if (del) del.onclick = () => { logLines.push('【委任】現地指揮官に戦闘を委任した。'); step(Math.max(1, 72 - hour)); };
      modal.querySelector('#tb-close').onclick = () => { modal.remove(); renderDetailPanel(); };
    };
    render();
  }

  // 陸上部隊編成・移動: 部隊ごとに選択して移動/進撃
  function openGroundMove(base, strategicState, renderDetailPanel) {
    const playerSide = strategicState.playerSide || 'JP';
    const units = (base.groundUnits || []).filter((u) => u.owner === playerSide && !u.marching);
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.88);z-index:9999;display:flex;align-items:center;justify-content:center;';
    document.body.appendChild(modal);
    const dests = (base.landRoutes || []).map((lr) => { const d = strategicState.bases.find((x) => x.id === lr.to); return d ? { lr, d } : null; }).filter(Boolean);
    modal.innerHTML = `<div style="background:#0b1e33;border:1px solid #38bdf8;border-radius:10px;padding:14px;max-width:560px;width:94%;max-height:90vh;overflow:auto;color:#e0f2fe;">
      <b style="font-size:15px;">陸上部隊編成・移動（${base.name}）</b>
      <div style="margin:10px 0;font-size:12px;">${units.length ? units.map((u) => `<label style="display:block;margin:4px 0;"><input type="checkbox" class="gm-unit" value="${u.id}" checked> ${u.name}（${u.manpower}名）</label>`).join('') : '移動可能な自軍部隊がいません。'}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">${dests.map(({ lr, d }) => { const friendly = d.owner === playerSide || global.SolomonLogistics?.isAlliedFaction?.(d.owner, playerSide); return `<button class="chip gm-dest" data-to="${d.id}">${friendly ? '移動' : '進撃'}: ${d.short}（${lr.nm}nm）</button>`; }).join('')}<button class="chip" id="gm-close">閉じる</button></div></div>`;
    modal.querySelector('#gm-close').onclick = () => modal.remove();
    modal.querySelectorAll('.gm-dest').forEach((btn) => { btn.onclick = () => {
      const ids = Array.from(modal.querySelectorAll('.gm-unit:checked')).map((el) => el.value);
      if (!ids.length) return;
      const dst = strategicState.bases.find((x) => x.id === btn.dataset.to);
      const friendly = dst.owner === playerSide || global.SolomonLogistics?.isAlliedFaction?.(dst.owner, playerSide);
      const enemyThere = (dst.groundUnits || []).some((u) => u.owner !== playerSide && (u.manpower || 0) > 0);
      const res = global.SolomonGround?.startLandMarch?.(base, btn.dataset.to, ids, strategicState);
      modal.innerHTML = `<div style="background:#0b1e33;border:1px solid #38bdf8;border-radius:10px;padding:16px;max-width:440px;width:92%;color:#e0f2fe;">${res?.ok ? `${res.movedNames.join('・')}が${res.destName}へ${friendly ? '移動' : '進撃'}開始（${res.terrainLabel}・${res.distNm}nm・約${res.estHours}時間）。` : (res?.reason || '移動できません。')}<div style="margin-top:10px;"><button class="chip ok" id="gm-ok">OK</button></div></div>`; modal.querySelector('#gm-ok').onclick = () => { modal.remove(); renderDetailPanel(); }; return;
      modal.remove(); renderDetailPanel();
    }; });
  }
  global.SolomonTacticalBattle = { openTacticalBattle, openGroundMove };
})(window);
