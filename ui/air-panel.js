// 航空パネル共通部品（戦略画面 strategic.html / 戦術画面 index.html 共用）
// 扇形索敵・攻撃発進・直掩配分・兵装転換のHTML生成と操作バインドを一本化する。
// 画面固有の差異（CSSクラス、常設命令、原子爆弾命令、魚雷詳細表示など）は
// variant（'strategic' | 'tactical'）とコールバック／extraHtml で吸収し、
// 生成HTMLと状態遷移は従来の各画面実装と同一に保つ。
(function (global) {
'use strict';

const CAP_RATIOS = [0, 0.25, 0.5, 0.75, 1];
const DIST_PRESETS = [200, 300, 420];
const SPREAD_PRESETS = [30, 60, 90, 120];
const LINE_PRESETS = [1, 2, 3, 4, 5, 6, 7, 8];

// 直掩/護衛配分チップ。attrName は画面ごとに異なる（data-air-cap / data-cap-ratio / data-st-cap）。
function buildCapHtml(o) {
const al = o.airApi?.getCapAndEscortAllocation?.(o.sourceType, o.unit);
if (!al || al.totalFighters <= 0) return '';
const label = `直掩/護衛配分: <b>直掩${al.capReserved}機(${al.capPct}%) / 護衛${al.escortAvail}機(${al.escortPct}%)</b>`;
if (o.variant === 'strategic') {
return `<div>${label}</div><div class="chip-row">${CAP_RATIOS.map((r) => `<button type="button" class="chip ${Math.abs(al.capRatio - r) < 0.05? 'active': ''}" ${o.attrName}="${r}">直掩${Math.round(r * 100)}%</button>`).join('')}</div>`;
}
return `<div class="recon-row" style="margin-top:4px;border-top:1px dashed rgba(43,91,132,0.45);padding-top:3px;"><span>${label}</span></div><div class="route-chip-list">${CAP_RATIOS.map((r) => `<button type="button" class="route-chip ${Math.abs(al.capRatio - r) < 0.05? 'active': ''}" ${o.attrName}="${r}">直掩${Math.round(r * 100)}%</button>`).join('')}</div>`;
}

// 扇形索敵指令パネル。reconParams を上限へクランプする副作用も従来通り。
// 戻り値 { html, capAl}。索敵不可（maxLines<=0）なら html は空。
function buildReconHtml(o) {
const { api, airApi, sourceType, unit, reconParams, factions, variant} = o;
const cap = airApi.getReconCapability(sourceType, unit, reconParams.lineCount, factions);
if (cap.maxLines <= 0) return { html: '', capAl: cap};
reconParams.lineCount = Math.max(1, Math.min(cap.maxLines, reconParams.lineCount || 3));
const capAl = airApi.getReconCapability(sourceType, unit, reconParams.lineCount, factions);
if (variant === 'strategic') {
reconParams.rangeNm = Math.max(60, Math.min(capAl.maxRangeNm, reconParams.rangeNm || 300));
} else {
reconParams.rangeNm = Math.max(60, Math.min(capAl.maxRangeNm, reconParams.rangeNm || Math.min(300, capAl.maxRangeNm)));
reconParams.spreadDeg = reconParams.lineCount === 1? 0: (reconParams.spreadDeg <= 0? 60: reconParams.spreadDeg);
}
const distPresets = [...DIST_PRESETS, capAl.maxRangeNm].filter((v, i, arr) => v <= capAl.maxRangeNm && arr.indexOf(v) === i);
const bearing = `${String(Math.round(reconParams.bearingDeg)).padStart(3, '0')}°(${api.bearingToCompass(reconParams.bearingDeg)})`;
const spreadLabel = reconParams.lineCount === 1? '0°(単線)': `${reconParams.spreadDeg}°`;
const linesLabel = `索敵線数: <b>${reconParams.lineCount}本</b>（${capAl.useDedicated ? '偵察機' : '代替機'}を保有${capAl.useDedicated ? capAl.dedicatedPlanes : capAl.fallbackPlanes}機中${reconParams.lineCount}機発進）`;
const launchLabel = `索敵隊発進（${reconParams.lineCount}機${reconParams.twoStage && capAl.twoStageSearch? '・二段': ''}）`;

if (variant === 'strategic') {
const html = `<div style="color:#b7eb8f;"><b>扇形索敵指令</b>（海図タップで方角・距離指定）</div>`
+ `<div>中心方位: <b>${bearing}</b> <button type="button" class="chip" data-rc-deg="-15">-15°</button><button type="button" class="chip" data-rc-deg="15">+15°</button></div>`
+ `<div>進出距離: <b>${reconParams.rangeNm}nm</b> (上限${capAl.maxRangeNm}nm)</div><div class="chip-row">${distPresets.map((d) => `<button type="button" class="chip ${reconParams.rangeNm === d? 'active': ''}" data-rc-dist="${d}">${d === capAl.maxRangeNm? `最大(${d}nm)`: `${d}nm`}</button>`).join('')}</div>`
+ `<div>扇の開き角: <b>${spreadLabel}</b></div><div class="chip-row">${SPREAD_PRESETS.map((ang) => `<button type="button" class="chip ${reconParams.spreadDeg === ang && reconParams.lineCount > 1? 'active': ''}" data-rc-ang="${ang}">${ang}°</button>`).join('')}</div>`
+ `<div>${linesLabel}</div><div class="chip-row">${LINE_PRESETS.filter((n) => n <= capAl.maxLines).map((n) => `<button type="button" class="chip ${reconParams.lineCount === n? 'active': ''}" data-rc-lines="${n}">${n}線</button>`).join('')}</div>`
+ (capAl.twoStageSearch? `<div class="chip-row"><button type="button" class="chip ${reconParams.twoStage? 'active': ''}" data-rc-twostage="1">二段索敵（第二波は近距離・少数）</button></div>`: `<div style="color:#94a3b8;">二段索敵は戦訓ツリーで解放</div>`)
+ `<div class="chip-row"><button type="button" class="chip ok" data-rc-launch="1">${launchLabel}</button></div>`;
return { html, capAl};
}

const stepDeg = reconParams.lineCount > 1? Math.round(reconParams.spreadDeg / (reconParams.lineCount - 1)): 0;
const gapAtTipNm = reconParams.lineCount > 1? Math.max(0, Math.round(reconParams.rangeNm * ((stepDeg * Math.PI) / 180) - capAl.reconWidthNm * 2)): 0;
const html = `<div class="recon-panel-box"><div style="font-weight:bold;color:#b7eb8f;">扇形索敵指令（海図タップで方角・距離指定）</div>`
+ `<div class="recon-row"><span>中心方位: <b>${bearing}</b></span><div><button type="button" class="route-chip" data-rc-deg="-15">-15°</button> <button type="button" class="route-chip" data-rc-deg="15">+15°</button></div></div>`
+ `<div class="recon-row"><span>進出距離: <b>${reconParams.rangeNm}nm</b> (上限${capAl.maxRangeNm}nm)</span></div><div class="route-chip-list">${distPresets.map((d) => `<button type="button" class="route-chip ${reconParams.rangeNm === d? 'active': ''}" data-rc-dist="${d}">${d === capAl.maxRangeNm? `最大(${d}nm)`: `${d}nm`}</button>`).join('')}</div>`
+ `<div class="recon-row"><span>扇の開き角: <b>${spreadLabel}</b></span></div><div class="route-chip-list">${SPREAD_PRESETS.map((ang) => `<button type="button" class="route-chip ${reconParams.spreadDeg === ang && reconParams.lineCount > 1? 'active': ''}" data-rc-ang="${ang}">${ang}°</button>`).join('')}</div>`
+ `<div class="recon-row"><span>${linesLabel}</span></div><div class="route-chip-list">${LINE_PRESETS.filter((n) => n <= capAl.maxLines).map((n) => `<button type="button" class="route-chip ${reconParams.lineCount === n? 'active': ''}" data-rc-lines="${n}">${n}線</button>`).join('')}</div>`
+ `<div style="margin-top:4px;font-size:9.5px;color:${gapAtTipNm > 15? '#ffd599': '#95de64'};">${reconParams.lineCount > 1? `線間隔:${stepDeg}° / 先端死角幅:約${gapAtTipNm}nm`: `単線索敵（視認幅:${capAl.reconWidthNm}nm）`}</div>`
+ (capAl.twoStageSearch? `<div class="route-chip-list"><button type="button" class="route-chip ${reconParams.twoStage? 'active': ''}" data-rc-twostage="1">二段索敵（第二波は近距離・少数）</button></div>`: `<div style="margin-top:4px;font-size:9.5px;color:#94a3b8;">二段索敵は戦訓ツリーで解放</div>`)
+ `<div class="recon-row" style="margin-top:5px;"><button type="button" class="recon-launch-btn" id="rc-exec-launch">${launchLabel}</button></div></div>`;
return { html, capAl};
}

// 攻撃発進指令パネル。extraHtml は画面固有の末尾要素
// （戦略: 原子爆弾命令 / 戦術: 直掩配分チップ）。
function buildStrikeHtml(o) {
const { api, airApi, sourceType, unit, strikeOrdnance, factions, variant} = o;
const readyMap = airApi.getReadyAirMap(sourceType, unit, false);
const hasB = Boolean(airApi.hasStrikeAircraft?.(readyMap)), hasF = Boolean(airApi.hasFighterAircraft?.(readyMap));
if (!hasB && hasF) strikeOrdnance.waveType = 'fighter_only'; else if (hasB &&!hasF) strikeOrdnance.waveType = 'standard';
const isFtrOnly = strikeOrdnance.waveType === 'fighter_only';
const bombSide = api.getAllianceKey?.(unit.owner) === 'AXIS'? 'JP': 'US';
const bombProfiles = airApi.BOMB_PROFILES?.[unit.owner] || airApi.BOMB_PROFILES[bombSide];
const stCap = airApi.getStrikeCapability?.(sourceType, unit, strikeOrdnance, factions);
// 長距離半径は攻撃機4機以上で届く目安。少数機だけなら更に遠くまで
// 届く場合があるため、実構成と合わせて示す（監査2026-12-29）
const capSummary = stCap?.canStrike
? `出撃編隊: <b>${stCap.summary}</b>（行動半径 <b>${stCap.maxRangeNm}nm</b>${stCap.longRangeNm > stCap.maxRangeNm ? `／遠距離目標へは届く機種のみ（${stCap.longRangeSummary || `攻撃${stCap.longRangeStrikeCount}機・護衛${stCap.longRangeEscortCount}機`}）で約 <b>${stCap.longRangeNm}nm</b>まで・燃料消費増${stCap.absoluteRangeNm > stCap.longRangeNm ? `・少数機なら最大${stCap.absoluteRangeNm}nm` : ''}` : (stCap.absoluteRangeNm > stCap.maxRangeNm ? `／少数機の長距離編隊なら最大 <b>${stCap.absoluteRangeNm}nm</b>・燃料消費増` : '')}）`
: null;

if (variant === 'strategic') {
const html = `<div style="color:#ffa39e;"><b>${isFtrOnly? '戦闘機銃撃指令': '攻撃発進指令'}（敵艦隊・敵拠点・目標海域を海図でタップ）</b></div>`
+ (hasB && hasF? `<div class="chip-row"><button type="button" class="chip ${!isFtrOnly? 'active': ''}" data-wave-type="standard">標準攻撃隊</button><button type="button" class="chip ${isFtrOnly? 'active': ''}" data-wave-type="fighter_only">戦闘機隊のみ（低空銃撃）</button></div>`: '')
+ (capSummary? `<div style="color:#fff3c4;">${capSummary}</div>`: `<div style="color:#ffa39e;">※直掩配分が100%のため護衛・銃撃機なし</div>`)
+ (isFtrOnly? '': `<div>爆弾種別:</div><div class="chip-row"><button type="button" class="chip ${strikeOrdnance.bombType === 'ap'? 'active': ''}" data-bomb-type="ap">${bombProfiles.ap.label}</button><button type="button" class="chip ${strikeOrdnance.bombType === 'gp'? 'active': ''}" data-bomb-type="gp">${bombProfiles.gp.label}</button></div>`)
+ `<div>敵拠点目標方針:</div><div class="chip-row"><button type="button" class="chip ${strikeOrdnance.baseTargetMode === 'airfield'? 'active': ''}" data-base-strike-mode="airfield">飛行場・駐機集中</button><button type="button" class="chip ${strikeOrdnance.baseTargetMode === 'troops'? 'active': ''}" data-base-strike-mode="troops">港湾・守備陣地制圧</button></div>`
+ (o.extraHtml || '');
return { html, hasB, hasF, isFtrOnly, readyMap};
}

const ord = airApi.ensureUnitOrdnance(sourceType, unit), hasTorp = airApi.hasTorpedoCapableAircraft(sourceType, unit);
const curBomb = bombProfiles[strikeOrdnance.bombType] || bombProfiles.gp;
const curTorp = airApi.getActiveTorpedoSpec?.(bombSide, o.getFactionOf?.(unit.owner)) || { name: '航空魚雷', detail: ''};
const torpTxt =!hasTorp? '対象機なし（爆装のみ）': ord.rearmTurnsLeft > 0? `転換中（残${ord.rearmTurnsLeft}h）`: ord.mode === 'torpedo'? `雷装（${curTorp.name}）`: '爆装（大型爆弾）';
const html = `<div class="strike-panel-box"><div style="font-weight:bold;color:#ffa39e;">${isFtrOnly? '戦闘機銃撃指令（敵拠点・小型艦艇をタップ）': '攻撃発進指令（敵艦隊・敵拠点・目標海域をタップ）'}</div>`
+ `${hasB && hasF? `<div class="recon-row" style="margin-top:3px;"><span>出撃編隊区分:</span></div><div class="route-chip-list"><button type="button" class="route-chip ${!isFtrOnly? 'active': ''}" data-wave-type="standard">標準攻撃隊</button><button type="button" class="route-chip ${isFtrOnly? 'active': ''}" data-wave-type="fighter_only">戦闘機隊のみ（低空銃撃）</button></div>`: ''}`
+ `${capSummary? `<div style="margin-top:3px;font-size:10px;color:#fff3c4;">${capSummary}</div>`: `<div style="margin-top:3px;font-size:10px;color:#ffa39e;">※直掩配分が100%のため護衛・銃撃機なし</div>`}`
+ (isFtrOnly? `<div style="margin-top:4px;font-size:9.5px;color:#ffd599;">※ 戦闘機のみで超低空突入し機銃掃射（行動半径85%）。</div>`
: `<div class="recon-row"><span>艦攻・陸攻兵装: <b>${torpTxt}</b></span>${hasTorp? `<button type="button" class="route-chip ${ord.rearmTurnsLeft > 0? 'rearm-busy': ''}" id="st-rearm-btn" ${ord.rearmTurnsLeft > 0? 'disabled': ''}>${ord.mode === 'torpedo'? '爆装へ転換（1時間）': '雷装へ転換（1時間）'}</button>`: ''}</div>`
+ `<div class="recon-row"><span>爆弾種別:</span></div><div class="route-chip-list"><button type="button" class="route-chip ${strikeOrdnance.bombType === 'ap'? 'active': ''}" data-bomb-type="ap">${bombProfiles.ap.label}</button><button type="button" class="route-chip ${strikeOrdnance.bombType === 'gp'? 'active': ''}" data-bomb-type="gp">${bombProfiles.gp.label}</button></div><div style="margin-top:4px;font-size:9.5px;color:#ffccc7;">※ ${curBomb.detail}</div>`)
+ `<div class="recon-row" style="margin-top:5px;border-top:1px dashed rgba(255,120,117,0.35);padding-top:4px;"><span>敵拠点目標方針:</span></div><div class="route-chip-list"><button type="button" class="route-chip ${strikeOrdnance.baseTargetMode === 'airfield'? 'active': ''}" data-base-strike-mode="airfield">飛行場・駐機集中</button><button type="button" class="route-chip ${strikeOrdnance.baseTargetMode === 'troops'? 'active': ''}" data-base-strike-mode="troops">港湾・守備陣地制圧</button></div>${o.extraHtml || ''}</div>`;
return { html, hasB, hasF, isFtrOnly, readyMap};
}

// 索敵パラメータ操作のバインド。戦術画面だけ開き角変更で単線→複線へ戻す。
function bindReconControls(o) {
const { root, bindAll, reconParams, refresh, variant} = o;
bindAll(root, 'data-rc-deg', (v) => { reconParams.bearingDeg = (reconParams.bearingDeg + Number(v) + 360) % 360; refresh();});
bindAll(root, 'data-rc-dist', (v) => { reconParams.rangeNm = Number(v); refresh();});
bindAll(root, 'data-rc-ang', (v) => {
reconParams.spreadDeg = Number(v);
if (variant === 'tactical' && reconParams.lineCount === 1 && o.capAl.maxLines >= 2) reconParams.lineCount = Math.min(3, o.capAl.maxLines);
refresh();
});
bindAll(root, 'data-rc-lines', (v) => { reconParams.lineCount = Number(v); if (reconParams.lineCount > 1 && reconParams.spreadDeg === 0) reconParams.spreadDeg = 60; refresh();});
bindAll(root, 'data-rc-twostage', () => { reconParams.twoStage =!reconParams.twoStage; refresh();});
if (o.onLaunch) bindAll(root, 'data-rc-launch', o.onLaunch);
}

function bindStrikeControls(o) {
const { root, bindAll, strikeOrdnance} = o;
bindAll(root, 'data-wave-type', (v) => { strikeOrdnance.waveType = v; o.onWaveType?.();});
bindAll(root, 'data-bomb-type', (v) => { strikeOrdnance.bombType = v; o.onBombType?.();});
bindAll(root, 'data-base-strike-mode', (v) => { strikeOrdnance.baseTargetMode = v; o.onBaseStrikeMode?.();});
}

// 直掩配分変更（状態更新＋ログ文生成）。ログ末尾は画面で異なるため suffix で受ける。
function applyCapRatio(airApi, sourceType, unit, ratio, suffix = 'に変更しました。') {
const r = Number(ratio);
airApi.ensureUnitOrdnance(sourceType, unit).capRatio = r;
return `${unit.short}: 戦闘機配分を「直掩${Math.round(r * 100)}% / 護衛${Math.round((1 - r) * 100)}%」${suffix}`;
}

// 兵装転換開始（状態更新＋ログ文生成）。
function startRearm(airApi, sourceType, unit) {
const res = airApi.startOrdnanceConversion(sourceType, unit);
if (!res.ok) return { ok: false, log: `${res.reason}`};
return { ok: true, log: `${unit.short}の攻撃機を「${res.label}」へ転換開始（完了まで1時間）。`};
}

function reconLaunchLog(api, unit, res) {
return `${unit.short}から${res.summary}が方位${String(res.bearingDeg).padStart(3, '0')}°(${api.bearingToCompass(res.bearingDeg)})・開き角${res.spreadDeg}°・${res.actualLines}索敵線・進出${res.rangeNm}nmで発進！${res.secondWaveLines? `（二段索敵: 第一波${res.actualLines}機＋第二波${res.secondWaveLines}機・近距離${res.secondRangeNm}nmを2時間遅れで発進）`: ''}`;
}

global.SolomonAirPanel = {
buildCapHtml, buildReconHtml, buildStrikeHtml,
bindReconControls, bindStrikeControls,
applyCapRatio, startRearm, reconLaunchLog
};
})(window);
