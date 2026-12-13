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
    // 拠点固有マップ: 拠点IDシードで地形生成（同じ拠点は常に同じ地形）
    let seed = 0; for (const c of String(base.id)) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
    const srnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const TERRAIN = { plain:{icon:'',cost:1,def:1,bg:'repeating-linear-gradient(45deg,#c2b280 0 6px,#b8a878 6px 12px)'}, forest:{icon:'🌲🌲',cost:2,def:1.3,bg:'radial-gradient(circle at 30% 40%,#4d7c0f,#365314)'}, hill:{icon:'⛰',cost:2,def:1.25,bg:'linear-gradient(135deg,#a8a29e,#78716c)'}, mountain:{icon:'🏔',cost:3,def:1.5,bg:'linear-gradient(135deg,#78716c,#44403c)'}, city:{icon:'🏙',cost:2,def:1.4,bg:'repeating-linear-gradient(0deg,#d6d3d1 0 4px,#a8a29e 4px 8px)'}, river:{icon:'〰',cost:3,def:0.8,bg:'linear-gradient(135deg,#38bdf8,#0369a1)'}, road:{icon:'═',cost:1,def:1,bg:'linear-gradient(180deg,#e7e5e4,#c2b280 40%,#c2b280 60%,#e7e5e4)'}, jungle:{icon:'🌴🌴',cost:3,def:1.4,bg:'radial-gradient(circle at 40% 40%,#15803d,#052e16)'}, beach:{icon:'🏖',cost:2,def:0.9,bg:'linear-gradient(135deg,#fde68a,#38bdf8)'}, paddy:{icon:'🌾',cost:2,def:1.1,bg:'repeating-linear-gradient(0deg,#a3e635 0 5px,#65a30d 5px 10px)'}, village:{icon:'🏠',cost:2,def:1.3,bg:'linear-gradient(135deg,#d6d3d1,#a8a29e)'}, airfield:{icon:'✈',cost:1,def:1,bg:'linear-gradient(180deg,#c2b280,#78716c)'}, fort:{icon:'⬢',cost:2,def:1.6,bg:'linear-gradient(135deg,#57534e,#292524)'}, pillbox:{icon:'◉',cost:2,def:1.8,bg:'linear-gradient(135deg,#44403c,#1c1917)'}, mg:{icon:'≣',cost:2,def:1.5,bg:'linear-gradient(135deg,#713f12,#451a03)'}, mine:{icon:'✹',cost:3,def:1,bg:'repeating-linear-gradient(45deg,#7f1d1d 0 5px,#c2b280 5px 10px)'}, atobstacle:{icon:'✕',cost:4,def:1.2,bg:'repeating-linear-gradient(90deg,#57534e 0 4px,#c2b280 4px 8px)'} };
    const terrain = [];
    const riverX = 3 + Math.floor(srnd() * 8);
    for (let y = 0; y < H; y++) { terrain[y] = []; for (let x = 0; x < W; x++) {
      let t = 'plain'; const r = srnd();
      if (x === riverX + (y % 3 === 0 ? 1 : 0)) t = 'river';
      else if (y === Math.floor(H/2)) t = 'road';
      else if (Math.abs(x-(W-3)) + Math.abs(y-Math.floor(H/2)) <= 2) t = 'city';
      else if (r < 0.10) t = Math.abs(base.lat||30) < 23 ? 'jungle' : 'forest'; else if (r < 0.16) t = 'forest'; else if (r < 0.21) t = 'hill'; else if (r < 0.24) t = 'mountain'; else if (r < 0.27) t = 'paddy'; else if (r < 0.29) t = 'village'; else if (r < 0.30 && (base.portLv||0) > 0) t = 'beach'; else if (r < 0.31) t = 'fort'; else if ((base.fortLevel||0) >= 1 && r < 0.31 + (base.fortLevel||0)*0.02) t = ['pillbox','mg','atobstacle','fort'][Math.floor(srnd()*4)]; else if ((base.minefields||0) > 0 && r < 0.31 + (base.fortLevel||0)*0.02 + (base.minefields||0)*0.015) t = 'mine';
      terrain[y][x] = t;
    } }
    [...mine0, ...enemy0].forEach((u) => { u.ap = 4; u.initialManpower = u.manpower; });
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.92);z-index:9999;display:flex;align-items:center;justify-content:center;';
    document.body.appendChild(modal);
    const rng = () => global.SolomonRng ? global.SolomonRng.random() : 0.5;
    const render = () => {
      const mine = (base.groundUnits || []).filter((u) => u.owner === playerSide && !u.marching && (u.manpower || 0) > 0);
      const enemy = (base.groundUnits || []).filter((u) => u.owner !== playerSide && !u.marching && (u.manpower || 0) > 0);
      const done = !enemy.length || !mine.length || hour >= 72;
      let grid = '';
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const u = [...mine, ...enemy].find((v) => v.tx === x && v.ty === y);
        const isBase = x === W - 3 && y === Math.floor(H / 2);
        const bg = u ? (u.owner === playerSide ? 'linear-gradient(180deg,#0284c7,#075985)' : 'linear-gradient(180deg,#dc2626,#7f1d1d)') : TERRAIN[terrain[y][x]].bg;
        const label = u ? `${u.name.slice(0, 4)}<br>${u.manpower}${u.owner===playerSide?' AP'+(u.ap??4):''}` : isBase ? base.short : TERRAIN[terrain[y][x]].icon;
        const reach = selected && !u && (Math.abs(selected.tx-x)+Math.abs(selected.ty-y)) <= 3 && TERRAIN[terrain[y][x]].cost <= (selected.ap??4); const sel = selected && u === selected ? 'filter:brightness(1.5);' : reach ? 'filter:brightness(1.35) saturate(1.4);' : '';
        grid += `<div data-cell="${x},${y}" style="background:${bg};${sel}clip-path:polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%);color:#fff;font-size:11px;line-height:1.2;display:flex;align-items:center;justify-content:center;text-align:center;aspect-ratio:1.1547;cursor:pointer;margin-bottom:-24%;${y%2?'transform:translateX(50%);':''}">${label}</div>`;
      }
      modal.innerHTML = `<div style="background:#0b1e33;border:1px solid #38bdf8;border-radius:10px;padding:12px;max-width:720px;width:96%;max-height:94vh;overflow:auto;color:#e0f2fe;">
        <b style="font-size:15px;">⚔ ${base.name} 戦術戦闘</b> <span style="color:#fde68a;">経過 ${hour}時間 / 72時間 ${(hour%24)>=18||(hour%24)<6?'🌙夜間（移動・命中低下）':'☀昼間'}</span>
        <div style="font-size:11px;margin:4px 0;">自軍ユニットをタップ→移動先マス、または隣接する敵をタップで攻撃。${selected ? `選択中: ${selected.name}` : ''}</div>
        <div style="display:grid;grid-template-columns:repeat(${W},1fr);gap:0;padding-right:4%;background:#8a7d5a;border-radius:6px;padding:6px 4% 18px 6px;">${grid}</div>
        <div style="margin:8px 0;font-size:12px;">自軍: ${mine.map((u) => `${u.name}(${u.manpower}名)`).join('・') || 'なし'}<br>敵軍: ${enemy.map((u) => `${u.name}(${u.manpower}名)`).join('・') || 'なし'}</div>
        <div style="background:#020617;border:1px solid #1e3a5f;border-radius:6px;padding:8px;font-size:11px;height:110px;overflow:auto;">${logLines.slice(-30).join('<br>')}</div>
        <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;">
        ${done ? '<button id="tb-close" class="chip ok">戦闘終了（戦略マップへ）</button>' : `
          <button id="tb-wait" class="chip">1時間待機・砲撃</button>
          <button id="tb-delegate" class="chip">AIに委任（決着まで自動）</button>
          <button id="tb-close" class="chip">中断して戻る</button>`}
        </div></div>`;
      const enemyTurn = () => { enemy.forEach((e) => { if (!mine.length) return; const t = mine.reduce((a,b)=> (Math.abs(b.tx-e.tx)+Math.abs(b.ty-e.ty)) < (Math.abs(a.tx-e.tx)+Math.abs(a.ty-e.ty)) ? b : a, mine[0]); const d = Math.abs(t.tx-e.tx)+Math.abs(t.ty-e.ty); if (d <= 2) { const loss = Math.min(t.manpower, Math.round(e.manpower*0.025*(0.6+rng())/TERRAIN[terrain[t.ty][t.tx]].def)); t.manpower -= loss; logLines.push(`【敵反撃】${e.name}が${t.name}を攻撃、約${loss}名の損害。`); if (t.manpower<=0) base.groundUnits = base.groundUnits.filter(v=>v!==t); } else { e.tx += Math.sign(t.tx-e.tx); if (Math.abs(t.ty-e.ty)>0 && rng()<0.5) e.ty += Math.sign(t.ty-e.ty); logLines.push(`【敵移動】${e.name}が接近してきた。`); } }); };
      const step = (hours) => { [...mine, ...enemy].forEach((u) => { u.ap = 4; }); enemyTurn(); const res = global.SolomonGround?.resolveBaseGroundBattle?.(base, strategicState, playerSide, hours); hour += hours; (res?.logs || []).forEach((l) => logLines.push(l)); if (res?.captured) logLines.push(`【占領】${base.name}を確保！`); render(); };
      modal.querySelectorAll('[data-cell]').forEach((cell) => { cell.onclick = () => {
        if (done) return;
        const [x, y] = cell.dataset.cell.split(',').map(Number);
        const u = [...mine, ...enemy].find((v) => v.tx === x && v.ty === y);
        if (u && u.owner === playerSide) { selected = u; render(); return; }
        if (!selected) return;
        const dist = Math.abs(selected.tx - x) + Math.abs(selected.ty - y);
        if (u && u.owner !== playerSide) {
          const hasArty = Object.keys(selected.equipment||{}).some(k=>/75mm|150mm|howitzer|field|mortar/.test(k)); const range = hasArty ? 4 : 2; if (dist > range) { logLines.push(`敵が遠すぎます（射程${range}マス）。接近してください。`); render(); return; } if (dist>2) logLines.push('【砲撃】砲兵の間接射撃！');
          if ((selected.ap ?? 4) < 2) { logLines.push('行動力不足で攻撃できません（必要2）。'); render(); return; } selected.ap -= 2; const nightMul = ((hour%24)>=18||(hour%24)<6) ? 0.6 : 1; const flank = mine.filter(m=>Math.abs(m.tx-u.tx)+Math.abs(m.ty-u.ty)<=2).length; const flankMul = flank>=2 ? 1.5 : 1; if (flank>=2) logLines.push('【側面攻撃】複数方向からの攻撃で損害増大！'); const loss = Math.min(u.manpower, Math.round(selected.manpower * 0.03 * (0.6 + rng()) * nightMul * flankMul / TERRAIN[terrain[u.ty][u.tx]].def));
          u.manpower -= loss; logLines.push(`【攻撃】${selected.name}が${u.name}を攻撃、約${loss}名の損害。`);
          if (u.manpower <= 0) { base.groundUnits = base.groundUnits.filter((v) => v !== u); logLines.push(`・${u.name}は壊滅した。`); } else if (u.manpower < (u.initialManpower||u.manpower)*0.35 && rng()<0.5) { u.tx = Math.min(W-1,u.tx+2); logLines.push(`【退却】${u.name}は士気が崩れ後退した！`); }
          hour += 1; render(); return;
        }
        if (!u) {
          const cost = TERRAIN[terrain[y][x]].cost + Math.max(0, dist - 1);
          if ((selected.ap ?? 4) < cost) { logLines.push(`行動力不足（必要${cost}・残${selected.ap ?? 4}）。1時間待機で回復します。`); render(); return; }
          selected.ap = (selected.ap ?? 4) - cost; selected.tx = x; selected.ty = y; if (terrain[y][x] === 'mine') { const ml = Math.round(selected.manpower * 0.02); selected.manpower -= ml; logLines.push(`【地雷】${selected.name}が地雷原に進入、約${ml}名の損害！`); }
          const zoc = enemy.some((e) => Math.abs(e.tx - x) + Math.abs(e.ty - y) <= 1);
          if (zoc) { selected.ap = 0; logLines.push(`【移動】${selected.name}が前進、敵ZOCに入り停止。`); } else logLines.push(`【移動】${selected.name}が${TERRAIN[terrain[y][x]].label}へ前進（AP残${selected.ap}）。`);
          render();
        }
      }; });
      const wait = modal.querySelector('#tb-wait'); if (wait) wait.onclick = () => step(1);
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
      <div style="margin:10px 0;font-size:12px;">${units.length ? units.map((u) => `<label style="display:block;margin:4px 0;"><input type="checkbox" class="gm-unit" value="${u.id}" checked> ${u.name}（${u.manpower}名） <button type="button" class="chip gm-split" data-id="${u.id}">兵科ごとに分割</button></label>`).join('') : '移動可能な自軍部隊がいません。'}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">${dests.map(({ lr, d }) => { const friendly = d.owner === playerSide || global.SolomonLogistics?.isAlliedFaction?.(d.owner, playerSide); return `<button class="chip gm-dest" data-to="${d.id}">${friendly ? '移動' : '進撃'}: ${d.short}（${lr.nm}nm）</button>`; }).join('')}<button class="chip" id="gm-close">閉じる</button></div></div>`;
    modal.querySelector('#gm-close').onclick = () => modal.remove();
    modal.querySelectorAll('.gm-split').forEach((btn)=>{ btn.onclick=(ev)=>{ ev.preventDefault(); const res=global.SolomonGround?.splitUnitByBranch?.(base,btn.dataset.id); modal.innerHTML=`<div style="background:#0b1e33;border:1px solid #38bdf8;border-radius:10px;padding:16px;max-width:440px;width:92%;color:#e0f2fe;">${res?.ok?'兵科ごとに分割しました：'+res.names.join('・'):(res?.reason||'分割できません')}<div style="margin-top:10px;"><button class="chip ok" id="gm-ok2">OK</button></div></div>`; modal.querySelector('#gm-ok2').onclick=()=>{modal.remove();renderDetailPanel();}; }; });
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
