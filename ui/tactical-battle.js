(function(global){
    // 戦術戦闘: 1ターン1時間・最大72時間（3日）。指揮（時間単位指示）／委任（自動解決）
    function openTacticalBattle(base, strategicState, renderDetailPanel) {
      const playerSide = strategicState.playerSide || 'JP';
      let hour = 0; const logLines = [`【${base.name}攻防戦】戦術戦闘開始（1ターン=1時間、最大72時間）`];
      const modal = document.createElement('div');
      modal.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.88);z-index:9999;display:flex;align-items:center;justify-content:center;';
      document.body.appendChild(modal);
      // 参加戦力: 近傍艦隊（艦砲射撃）と基地航空隊（航空支援）
      const nearbyFleets = (strategicState.fleets || []).filter((f) => f.owner === playerSide && (f.ships || []).some((sh) => !sh.sunk) && Math.abs((f.lat ?? 999) - base.lat) < 3 && Math.abs((f.lon ?? 999) - base.lon) < 3);
      const airCount = Object.values(base.airUnits || {}).reduce((a, c) => a + c, 0);
      const supportLabel = [nearbyFleets.length ? `艦隊${nearbyFleets.length}部隊（艦砲射撃可）` : '', airCount ? `基地航空隊${airCount}機（航空支援可）` : ''].filter(Boolean).join('・') || 'なし（陸上部隊のみ）';
      const render = () => {
        const mine = (base.groundUnits || []).filter((u) => u.owner === playerSide && !u.marching);
        const enemy = (base.groundUnits || []).filter((u) => u.owner !== playerSide && !u.marching && (u.manpower || 0) > 0);
        const done = !enemy.length || !mine.length || hour >= 72;
        modal.innerHTML = `<div style="background:#0b1e33;border:1px solid #38bdf8;border-radius:10px;padding:14px;max-width:640px;width:94%;max-height:90vh;overflow:auto;color:#e0f2fe;">
          <b style="font-size:15px;">⚔ ${base.name} 戦術戦闘</b> <span style="color:#fde68a;">経過 ${hour}時間 / 72時間</span>
          <canvas id="tb-map" width="600" height="260" style="width:100%;border:1px solid #1e3a5f;border-radius:6px;background:#0a2a44;"></canvas>
          <div style="margin:8px 0;font-size:12px;">自軍: ${mine.map((u) => `${u.name}(${u.manpower}名)`).join('・') || 'なし'}<br>敵軍: ${enemy.map((u) => `${u.name}(${u.manpower}名)`).join('・') || 'なし'}<br>参加戦力: ${supportLabel}</div>
          <div style="background:#020617;border:1px solid #1e3a5f;border-radius:6px;padding:8px;font-size:11px;height:180px;overflow:auto;">${logLines.slice(-40).join('<br>')}</div>
          <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;">
          ${done ? `<button id="tb-close" class="chip ok">戦闘終了（戦略マップへ）</button>` : `
            <button id="tb-attack" class="chip">攻撃（1時間）</button>
            <button id="tb-defend" class="chip">防御・砲撃（1時間）</button>
            ${nearbyFleets.length ? '<button id="tb-naval" class="chip">艦砲射撃（1時間）</button>' : ''}
            ${airCount ? '<button id="tb-air" class="chip">航空支援（1時間）</button>' : ''}
            <button id="tb-delegate" class="chip">AIに委任（決着まで自動）</button>
            <button id="tb-close" class="chip">中断して戻る</button>`}
          </div></div>`;
        // 戦術マップ描画: 実海岸線データを拠点周辺で切り出し
        const cv = modal.querySelector('#tb-map');
        if (cv && window.SolomonCoastline && base.lat !== undefined) {
          const ctx = cv.getContext('2d'), span = 2.6;
          const px = (lat, lon) => [((lon - (base.lon - span)) / (span * 2)) * cv.width, ((base.lat + span * 0.45 - lat) / (span * 0.9)) * cv.height];
          ctx.fillStyle = '#0a2a44'; ctx.fillRect(0, 0, cv.width, cv.height);
          ctx.fillStyle = '#2d4a35'; ctx.strokeStyle = '#7fb069'; ctx.lineWidth = 1;
          window.SolomonCoastline.forEach((ring) => {
            ctx.beginPath(); let started = false;
            for (let i = 0; i + 1 < ring.length; i += 2) {
              const [x, y] = px(ring[i], ring[i + 1]);
              if (x < -80 || x > cv.width + 80 || y < -80 || y > cv.height + 80) { started = false; continue; }
              if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
            }
            ctx.fill(); ctx.stroke();
          });
          const [bx, by] = px(base.lat, base.lon);
          ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(bx, by, 6, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.fillText(base.short, bx + 9, by + 4);
          mine.forEach((u, i) => { ctx.fillStyle = '#38bdf8'; ctx.fillRect(bx - 46, by - 24 + i * 16, 34, 12); ctx.fillStyle = '#082f49'; ctx.font = '9px sans-serif'; ctx.fillText(u.name.slice(0, 6), bx - 44, by - 15 + i * 16); });
          enemy.forEach((u, i) => { ctx.fillStyle = '#f87171'; ctx.fillRect(bx + 16, by - 24 + i * 16, 34, 12); ctx.fillStyle = '#450a0a'; ctx.font = '9px sans-serif'; ctx.fillText(u.name.slice(0, 6), bx + 18, by - 15 + i * 16); });
          ctx.fillStyle = 'rgba(224,242,254,0.8)'; ctx.font = '10px sans-serif'; ctx.fillText('戦術マップ（実海岸線・拠点周辺約300nm）', 8, 16);
        }
        const step = (hours) => { const res = window.SolomonGround?.resolveBaseGroundBattle?.(base, strategicState, playerSide, hours); hour += hours; (res?.logs || []).forEach((l) => logLines.push(l)); if (res?.captured) logLines.push(`【占領】${base.name}を確保！`); render(); };
        const atk = modal.querySelector('#tb-attack'); if (atk) atk.onclick = () => step(1);
        const def = modal.querySelector('#tb-defend'); if (def) def.onclick = () => step(1);
        const supportAttack = (kind) => {
          const targets = (base.groundUnits || []).filter((u) => u.owner !== playerSide && !u.marching && (u.manpower || 0) > 0);
          if (!targets.length) { render(); return; }
          const power = kind === 'naval' ? nearbyFleets.reduce((a, f) => a + (f.ships || []).filter((sh) => !sh.sunk).length * 14, 0) : airCount * 3;
          const t = targets[0]; const loss = Math.min(t.manpower, Math.round(power * (0.5 + (window.SolomonRng ? window.SolomonRng.random() : 0.5))));
          t.manpower -= loss; hour += 1;
          logLines.push(kind === 'naval' ? `【艦砲射撃】近傍艦隊が${base.short}の${t.name}を砲撃、約${loss}名の損害。` : `【航空支援】基地航空隊が${t.name}を爆撃、約${loss}名の損害。`);
          if (t.manpower <= 0) { base.groundUnits = base.groundUnits.filter((u) => u !== t); logLines.push(`・${t.name}は壊滅した。`); }
          render();
        };
        const nav = modal.querySelector('#tb-naval'); if (nav) nav.onclick = () => supportAttack('naval');
        const air = modal.querySelector('#tb-air'); if (air) air.onclick = () => supportAttack('air');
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
      <div style="margin:10px 0;font-size:12px;">${units.length ? units.map((u, i) => `<label style="display:block;margin:4px 0;"><input type="checkbox" class="gm-unit" value="${u.id}" checked> ${u.name}（${u.manpower}名）</label>`).join('') : '移動可能な自軍部隊がいません。'}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">${dests.map(({ lr, d }) => { const friendly = d.owner === playerSide || window.SolomonLogistics?.isAlliedFaction?.(d.owner, playerSide); return `<button class="chip gm-dest" data-to="${d.id}">${friendly ? '移動' : '進撃'}: ${d.short}（${lr.nm}nm）</button>`; }).join('')}<button class="chip" id="gm-close">閉じる</button></div></div>`;
    modal.querySelector('#gm-close').onclick = () => modal.remove();
    modal.querySelectorAll('.gm-dest').forEach((btn) => { btn.onclick = () => {
      const ids = Array.from(modal.querySelectorAll('.gm-unit:checked')).map((el) => el.value);
      if (!ids.length) { alert('移動させる部隊を選択してください。'); return; }
      const dst = strategicState.bases.find((x) => x.id === btn.dataset.to);
      const friendly = dst.owner === playerSide || window.SolomonLogistics?.isAlliedFaction?.(dst.owner, playerSide);
      const enemyThere = (dst.groundUnits || []).some((u) => u.owner !== playerSide && (u.manpower || 0) > 0);
      if (!confirm(`選択部隊を${dst.short}へ${friendly ? '移動' : '進撃'}させますか？${enemyThere ? '\n※敵部隊がいるため、到着後に戦術戦闘（指揮／委任選択）になります。' : friendly ? '' : '\n※敵部隊がいないため、到着と同時に占領します。'}`)) return;
      const res = window.SolomonGround?.startLandMarch?.(base, btn.dataset.to, ids, strategicState);
      alert(res?.ok ? `${res.movedNames.join('・')}が${res.destName}へ${friendly ? '移動' : '進撃'}開始（${res.terrainLabel}・${res.distNm}nm・約${res.estHours}時間）。` : (res?.reason || '移動できません。'));
      modal.remove(); renderDetailPanel();
    }; });
  }
  global.SolomonTacticalBattle = { openTacticalBattle, openGroundMove };
})(window);
