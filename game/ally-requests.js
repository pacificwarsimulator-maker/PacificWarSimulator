// 同盟国への要請 第1〜第3段階: game/historical-systems.js から切り出し
// （2026-12-30 巨大ファイル分割）。
// 読み込み順: historical-systems.js の前、両ページ（index.html / strategic.html）。
// historical 側は読み込み時の分割代入で同一参照を受け取り、従来の公開API名
// （SolomonHistorical.issueAllyRequest 等）を維持する（本ファイルの同梱が欠けると
// historical-systems 自体が読み込めないため、push時の同梱確認が必須）。
// 依存は FACTIONS・clamp（historical 冒頭と同定義を再掲）と、
// pair・isWarPair・changeRelation（SolomonHistorical 経由で呼び出し時解決。
// changeRelation は未公開のため relationValue＋setRelationValue で同義に再構成）。
// ロジック自体は切り出し前と逐語同一で、動作・バランスは不変。
(function(global) {
const FACTIONS = global.SolomonConstants.ALL_FACTIONS; // 正本: game/constants.js
const clamp = (v,min,max) => Math.max(min,Math.min(max,Number.isFinite(v)?v:min));
const pair = (state,a,b) => global.SolomonHistorical.pair(state,a,b);
const isWarPair = (a,b,state) => global.SolomonHistorical.isWarPair(a,b,state);
const changeRelation = (state,partner,delta) => global.SolomonHistorical.setRelationValue(state,partner,global.SolomonHistorical.relationValue(state,partner)+delta);

// === 同盟国への要請 第1〜第3段階（2026-12-19、docs/ally-requests-design-2026-12-19.md） ===
// 要請は命令ではなく、同盟国AIの優先順位と資源配分への働きかけ。状態は外交ペア
// （diplomacyPairs）配下の allyRequest に置き、セーブ形式v3のまま旧セーブでは
// 「要請なし・供与上限は控えめな既定値」で補完する。
// 2026-12-19監査修正: 資格の再検証、負担係数の再導出、実供与による見返り判定、
// 仏印の使用権範囲限定、改竄クランプ強化など（記録文書の監査節参照）。
const ALLY_REQUEST_PARTNERS=['MAN','TH','FR','DE','IT'];
const ALLY_REQUEST_CATEGORIES={
resource:{label:'資源の供出を増やす',burdenWeight:1.15,scorePenalty:0},
construction:{label:'建設の優先順位を傾ける',burdenWeight:0.8,scorePenalty:1},
labor:{label:'労働力の協力を求める',burdenWeight:1.35,scorePenalty:3},
// 第2段階: 軍事行動の方向性・船舶護衛・基地協力。仏印へ軍事・船舶は提示しない。
military:{label:'軍事行動の方向性を求める',burdenWeight:1.5,scorePenalty:6},
shipping:{label:'船舶・護衛の協力を求める',burdenWeight:1.2,scorePenalty:4},
base:{label:'基地・通行の協力を求める',burdenWeight:1.0,scorePenalty:2},
// 第3段階: 遠方の同盟（独伊）向け。軍事・資源供出は提示しない。
technology:{label:'技術協力・技術交流を求める',burdenWeight:0.7,scorePenalty:4},
trade:{label:'貿易拡大を求める',burdenWeight:0.9,scorePenalty:2},
intelligence:{label:'情報・索敵の協力を求める',burdenWeight:0.6,scorePenalty:3}};
// 国ごとに提示できる分類。独伊は技術・貿易・情報のみ、仏印は軍事・船舶なし。
const ALLY_REQUEST_PARTNER_CATEGORIES={
MAN:['resource','construction','labor','military','shipping','base'],
TH:['resource','construction','labor','military','shipping','base'],
FR:['resource','construction','labor','base'],
DE:['technology','trade','intelligence'],
IT:['technology','trade','intelligence']};
// 分類ごとの内容（方面・方向）。拠点単位の指定は直接操作に近づくため方面まで。
const ALLY_REQUEST_OPTIONS={
MAN:{
military:[
{key:'soviet_defense',label:'防衛：対ソ国境方面を固める',detail:'国境方面の部隊の 組織率回復を優先し、無理な進出は控えます。対ソ防衛の主力は関東軍であり、満州国軍はその補助です。'},
{key:'security',label:'防衛：治安維持を優先する',detail:'満州国軍の警備を優先し、治安の回復に力を入れます。'},
{key:'soviet_pressure',label:'攻勢：対ソ国境方面で圧力をかける',detail:'ソ連と交戦している場合に、国境方面への進出を優先します。戦力と補給が足りない進撃はしません。'}],
shipping:[
{key:'transport',label:'輸送船の融通',detail:'商船を日本への輸送へ回し、対日輸送の船腹を厚くします。相手の船腹はその分細ります。'},
{key:'escort',label:'沿岸護衛への協力',detail:'哨戒艇など小艦艇を沿岸哨戒と船団護衛へ優先して回します。'}],
base:[
{key:'airfield',label:'飛行場の優先整備・共同使用',detail:'飛行場の拡張を優先し、共同使用に備えます。'},
{key:'port',label:'港湾の優先整備・共同使用',detail:'港湾の拡張を優先し、共同使用に備えます。'}]},
TH:{
military:[
{key:'burma_offensive',label:'攻勢：シャン州方面へ進出する',detail:'日泰とも英国と交戦している場合に、ビルマ北東部のシャン州方面（ラシオ方面）への進出を優先します。ラングーンなどビルマ中南部は対象にしません。戦力と補給が足りない進撃はしません。'},
{key:'homeland_defense',label:'防衛：本土防衛を固める',detail:'本土の守りを優先し、無理な進出は控えます。'},
{key:'preserve',label:'戦力温存：無理な進出を控える',detail:'艦隊と部隊の温存を優先し、新しい進出作戦は控えます。'}],
shipping:[
{key:'transport',label:'輸送船の融通',detail:'商船を日本への輸送へ回し、対日輸送の船腹を厚くします。相手の船腹はその分細ります。'},
{key:'escort',label:'海上護衛への協力',detail:'艦艇を船団の護衛と哨戒へ優先して回します。'}],
base:[
{key:'airfield',label:'飛行場の優先整備・共同使用',detail:'飛行場の拡張を優先し、共同使用に備えます。'},
{key:'port',label:'港湾の優先整備・共同使用',detail:'港湾の拡張を優先し、共同使用に備えます。'}]},
FR:{
base:[
{key:'airfield',label:'飛行場の優先整備・共同使用',detail:'使用権のある拠点で飛行場の拡張を優先します。'},
{key:'port',label:'港湾の優先整備・共同使用',detail:'使用権のある拠点で港湾の拡張を優先します。'}]}};
const allyRequestOptions=(partner,category)=>ALLY_REQUEST_OPTIONS[partner]?.[category]||[];
const allyOptionDef=(partner,category,option)=>allyRequestOptions(partner,category).find(o=>o.key===option)||null;
const ALLY_REQUEST_STRENGTHS={
light:{label:'軽い',magnitude:0.6,days:90,fatigue:6,scorePenalty:0},
normal:{label:'通常',magnitude:1,days:90,fatigue:12,scorePenalty:12},
strong:{label:'強い',magnitude:1.6,days:60,fatigue:22,scorePenalty:26}};
const ALLY_AID_CAP_DEFAULT=60; // 工作機械/月。1回の輸入補充供与30の2回分（控えめな既定値）
const ALLY_AID_CAP_MAX=300;
const ALLY_AID_BONUS_THRESHOLD=60; // 見返りとみなす直近（当月または前月）の実供与量
const ALLY_RESOURCE_ITEMS={MAN:['ironOre','coal','food'],TH:['food'],FR:['ironOre','food'],DE:['iron','machineTools'],IT:['iron','machineTools']};
const ALLY_FR_INDOCHINA_BASES=['hanoi','haiphong','da_nang','qui_nhon','vientiane','luang_prabang','phnom_penh','saigon','cam_ranh','lang_son','savannakhet'];
const allyPartnerLabel=(partner)=>({MAN:'満州国',TH:'タイ',FR:'仏印',DE:'ドイツ',IT:'イタリア'}[partner]||global.SolomonLogistics?.ownerLabel?.(partner)||partner);
const allyCategoryLabel=(partner,category)=>category==='labor'&&partner==='TH'
?'労働力と警備の協力を求める':(ALLY_REQUEST_CATEGORIES[category]?.label||category);
const allyCategoryDetail=(partner,category)=>{
if(category==='resource')return partner==='MAN'?'鉄鉱石・石炭・糧食の出荷を優先してもらいます。貿易契約で輸入しているこれらの品目に効きます。'
:partner==='TH'?'米（糧食）の出荷を優先してもらいます。貿易契約で輸入している糧食に効きます。'
:'鉄鉱石・米（糧食）の出荷を優先してもらいます。貿易契約で輸入しているこれらの品目に効きます。';
if(category==='construction')return partner==='MAN'?'製鉄・炭鉱など重工業の建設を優先してもらいます。'
:partner==='TH'?'工場など産業施設の建設を優先してもらいます。'
:'使用権のある拠点で産業施設の整備を優先してもらいます。';
if(category==='military')return partner==='MAN'?'満州国軍の守りと進出の方向を傾けます。部隊を直接動かすことはできません。'
:'タイ軍の進出と守りの方向を傾けます。部隊を直接動かすことはできません。';
if(category==='shipping')return partner==='MAN'?'商船の対日輸送と沿岸哨戒の優先順位を傾けます。相手の船腹はその分細ります。':'商船の対日輸送と船団護衛の優先順位を傾けます。相手の船腹はその分細ります。';
if(category==='technology')return partner==='DE'?'潜水艦・航空などの技術交流を深め、こちらの研究を少し速くしてもらいます。遠距離のため効果には上限があります。'
:'航空・艦艇などの技術交流を深め、こちらの研究を少し速くしてもらいます。遠距離のため効果には上限があります。';
if(category==='trade')return '鉄鋼・工作機械の輸出枠を広げてもらいます。貿易契約で輸入している品目に効きます。経路が遮断されると届きません。';
if(category==='intelligence')return '欧州方面の情報と索敵の知見を共有してもらい、こちらの発見率を少し上げます。遠距離のため効果には上限があります。';
if(category==='base')return partner==='FR'?'使用権のある拠点で、飛行場・港湾の整備と共同使用を優先してもらいます。'
:'飛行場・港湾の整備を優先し、共同使用に備えてもらいます。';
return partner==='TH'?'工事への労務提供と警備の肩代わりを求めます。工事は速くなりますが、徴発が過ぎると反発を招きます。'
:'工事への労務提供を求めます。工事は速くなりますが、徴発が過ぎると反発を招きます。';};
const allyNormalizedRecords=new WeakSet();
function normalizeAllyRequestRecord(rec,partner=null){
const out=(rec&&typeof rec==='object'&&!Array.isArray(rec))?rec:{};
out.fatigue=clamp(Number.isFinite(out.fatigue)?out.fatigue:0,0,100);
out.burden=clamp(Number.isFinite(out.burden)?out.burden:0,0,100);
out.aidCapMonthly=clamp(Number.isFinite(out.aidCapMonthly)?Math.round(out.aidCapMonthly/30)*30:ALLY_AID_CAP_DEFAULT,0,ALLY_AID_CAP_MAX);
out.aidUsed=clamp(Number.isFinite(out.aidUsed)?Math.round(out.aidUsed):0,0,ALLY_AID_CAP_MAX);
out.aidUsedPrevMonth=clamp(Number.isFinite(out.aidUsedPrevMonth)?Math.round(out.aidUsedPrevMonth):0,0,ALLY_AID_CAP_MAX);
out.aidMonthKey=Number.isFinite(out.aidMonthKey)?clamp(Math.round(out.aidMonthKey),0,100000):0;
out.aidCapNotifiedMonth=Number.isFinite(out.aidCapNotifiedMonth)?clamp(Math.round(out.aidCapNotifiedMonth),0,100000):0;
out.everAllied=Boolean(out.everAllied);
// 仏印の摩擦蓄積（第3段階）。段階イベントは一度だけ発火し、摩擦自体は緩やかに回復する。
out.friction=partner==='FR'?clamp(Number.isFinite(out.friction)?out.friction:0,0,100):0;
out.frictionStage=partner==='FR'?clamp(Number.isFinite(out.frictionStage)?Math.round(out.frictionStage):0,0,4):0;
out.strongFrictionTurn=Number.isFinite(out.strongFrictionTurn)?clamp(Math.round(out.strongFrictionTurn),0,100000):0;
// 分類ごとの重複は「有効な方」（残り期間×効果量が大きい方）を残す。自前プロパティ
// のみ許可し、constructor 等の prototype 由来キーは通さない。
const byCategory=new Map();
(Array.isArray(out.active)?out.active:[]).forEach(r=>{
if(!r||typeof r!=='object'||Array.isArray(r))return;
if(!Object.hasOwn(ALLY_REQUEST_CATEGORIES,r.category)||!Object.hasOwn(ALLY_REQUEST_STRENGTHS,r.strength))return;
const maxDays=ALLY_REQUEST_STRENGTHS[r.strength].days;
r.totalDays=clamp(Number.isFinite(r.totalDays)?Math.round(r.totalDays):maxDays,1,maxDays);
r.remainingDays=clamp(Number.isFinite(r.remainingDays)?Math.round(r.remainingDays):r.totalDays,0,r.totalDays);
if(r.remainingDays<=0)return;
// 内容（方面・方向）はその国・分類の許可一覧にあるものだけ残す（改竄対策）。
// 内容が必須の分類（軍事・船舶・基地）で内容が不正・欠落した要請は要請ごと除去する。
const optDefs=partner?allyRequestOptions(partner,r.category)
:Object.values(ALLY_REQUEST_OPTIONS).flatMap(byCat=>byCat[r.category]||[]);
if(optDefs.length&&!optDefs.some(o=>o.key===r.option))return;
if(!optDefs.length&&r.option!==undefined)delete r.option;
if(r.acceptedLevel!==0.5&&r.acceptedLevel!==1)return; // 改竄・欠落した受諾水準の要請は除去
r.startedTurn=Number.isFinite(r.startedTurn)?clamp(Math.round(r.startedTurn),1,100000):1;
if(!['ally','puppet','access','neutral'].includes(r.issuedForm))delete r.issuedForm;
const prev=byCategory.get(r.category);
const weight=(x)=>x.remainingDays*ALLY_REQUEST_STRENGTHS[x.strength].magnitude*x.acceptedLevel;
if(!prev||weight(r)>weight(prev))byCategory.set(r.category,r);});
out.active=[...byCategory.values()];
if(!out.cooldownUntilTurn||typeof out.cooldownUntilTurn!=='object'||Array.isArray(out.cooldownUntilTurn))out.cooldownUntilTurn={};
Object.keys(out.cooldownUntilTurn).forEach(k=>{
if(!Object.hasOwn(ALLY_REQUEST_CATEGORIES,k)||!Number.isFinite(out.cooldownUntilTurn[k]))delete out.cooldownUntilTurn[k];
else out.cooldownUntilTurn[k]=clamp(Math.round(out.cooldownUntilTurn[k]),0,100000);});
allyNormalizedRecords.add(out);
return out;}
function ensureAllyRequest(state,partner){
if(!state||!ALLY_REQUEST_PARTNERS.includes(partner))return null;
const player=state.playerSide||'JP';
const p=pair(state,player,partner);
if(!p||typeof p!=='object')return null;
if(!allyNormalizedRecords.has(p.allyRequest))p.allyRequest=normalizeAllyRequestRecord(p.allyRequest,partner);
if(p.alignment==='ally')p.allyRequest.everAllied=true;
const monthKey=(state.eraYear||1935)*12+(state.eraMonth||1);
if(p.allyRequest.aidMonthKey!==monthKey){
p.allyRequest.aidUsedPrevMonth=(monthKey-p.allyRequest.aidMonthKey===1)?p.allyRequest.aidUsed
:p.allyRequest.aidMonthKey===0?p.allyRequest.aidUsedPrevMonth:0;
if(p.allyRequest.aidMonthKey===0){p.allyRequest.aidMonthKey=monthKey;return p.allyRequest;}
p.allyRequest.aidMonthKey=monthKey;p.allyRequest.aidUsed=0;}
return p.allyRequest;}
// 提示・継続の資格。仏印はヴィシー単独では不可で使用権が必須。タイは同盟前は
// 資源交渉のみだが、同盟成立後に解消した場合は進行中要請も失効させる。
function allyRequestQualified(state,partner,category,active=null){
if(!state||!ALLY_REQUEST_PARTNERS.includes(partner))return false;
if(category&&!Object.hasOwn(ALLY_REQUEST_CATEGORIES,category))return false;
const p=pair(state,state.playerSide||'JP',partner);
if(!p||p.war)return false;
if(category&&!ALLY_REQUEST_PARTNER_CATEGORIES[partner]?.includes(category))return false;
if(partner==='DE'||partner==='IT'){
// 三国同盟（1940年9月判断）成立後のみ。伊は1943年9月の休戦、独は1945年5月の降伏で失効。
if(p.alignment!=='ally')return false;
const ym=(state.eraYear||1935)*12+(state.eraMonth||1);
return ym>=1940*12+9&&(partner==='IT'?ym<1943*12+9:ym<1945*12+5);}
if(partner==='MAN')return p.alignment==='puppet';
if(partner==='FR'){
const rec=p.allyRequest;
// 武装解除後（段階4）と摩擦85以上では協力は停止し、進行中要請も失効する。
// 使用権拠点が残っていなければ資源要請・摩擦イベントも成立しない。
if(!p.access||category==='military'||category==='shipping')return false;
if((rec?.frictionStage||0)>=4||(rec?.friction||0)>=85)return false;
return (state.bases||[]).some(b=>allyBaseInScope(state,'FR',b));}
if(active&&allyRequestOptions(partner,category).length
&&!allyOptionDef(partner,category,active.option))return false;
if(active?.option==='burma_offensive'
&&!(isWarPair('TH','UK',state)&&isWarPair(state.playerSide||'JP','UK',state)))return false;
if(active?.option==='soviet_pressure'&&!isWarPair('MAN','SU',state))return false;
if(partner==='TH'){
if(p.alignment==='ally')return true;
if(active?.issuedForm==='ally')return false;
const rec=p.allyRequest;
if(rec?.everAllied&&category&&category!=='resource')return false;
if(rec?.everAllied&&active)return false;
return !category||category==='resource';}
return false;}
// 負担の反発（産出・治安・関係冷却）が続いてよい相手か。交戦・同盟解消・
// 使用権喪失後は反発も止め、負担は回復だけが進む。
function allyBurdenApplies(state,partner){
if(!allyRequestQualified(state,partner))return false;
if(partner==='TH'){
const p=pair(state,state.playerSide||'JP',partner);
if(p.alignment!=='ally'&&p.allyRequest?.everAllied)return false;}
return true;}
function allyBaseInScope(state,partner,base){
if(!base||base.owner!==partner)return false;
if(partner!=='FR')return true;
// 仏印は使用権のある拠点だけが対象（北部進駐ではハノイ・ハイフォン、
// 南部進駐後は使用権を得た南部拠点も加わる。ラオスなど使用権のない拠点は除く）
return ALLY_FR_INDOCHINA_BASES.includes(base.id)&&base.accessOwner===(state?.playerSide||'JP');}
function allyBurdenFactorFor(state,partner){
if(!ALLY_REQUEST_PARTNERS.includes(partner)||!allyBurdenApplies(state,partner))return 1;
const rec=ensureAllyRequest(state,partner);if(!rec)return 1;
const raw=partner==='MAN'?1-Math.min(0.18,rec.burden*0.0018):1-Math.min(0.10,rec.burden*0.001);
return Number(clamp(raw,0.82,1).toFixed(3));}
// 全拠点を対象に所有者と負担から再導出する（所有者変更・改竄係数の残留防止）
function refreshAllyBurdenFactors(state){
const factors={};
ALLY_REQUEST_PARTNERS.forEach(partner=>{factors[partner]=allyBurdenFactorFor(state,partner);});
(state?.bases||[]).forEach(b=>{
b.allyBurdenFactor=ALLY_REQUEST_PARTNERS.includes(b.owner)&&allyBaseInScope(state,b.owner,b)
?factors[b.owner]:1;});}
function pruneIneligibleAllyRequests(state,logs=null){
ALLY_REQUEST_PARTNERS.forEach(partner=>{
const rec=ensureAllyRequest(state,partner);if(!rec)return;
rec.active=rec.active.filter(r=>{
if(allyRequestQualified(state,partner,r.category,r))return true;
if(logs)logs.push(`${allyPartnerLabel(partner)}との関係が変わったため、「${allyCategoryLabel(partner,r.category)}」は失効しました。`);
return false;});});
refreshAllyBurdenFactors(state);}
function allyRequestEligibility(state,partner,category,option=null){
if(!ALLY_REQUEST_PARTNERS.includes(partner))return{ok:false,reason:'この国への要請はまだ用意されていません。'};
if(!Object.hasOwn(ALLY_REQUEST_CATEGORIES,category))return{ok:false,reason:'要請の内容を選んでください。'};
const p=pair(state,state.playerSide||'JP',partner),rec=ensureAllyRequest(state,partner);
if(p.war)return{ok:false,reason:'交戦中の相手には要請を出せません。'};
if(partner==='MAN'&&p.alignment!=='puppet')return{ok:false,reason:'満州国との関係が変わっているため、要請を出せません。'};
if(partner==='TH'&&p.alignment!=='ally'&&rec.everAllied)
return{ok:false,reason:'同盟が解消されているため、要請を出せません。'};
if(partner==='TH'&&p.alignment!=='ally'&&category!=='resource')
return{ok:false,reason:'同盟が成立していないため、この要請は出せません。同盟前は資源の交渉のみです。'};
// 独伊は地図の外の相手なので、地図内拠点の有無では判定しない
if(partner!=='DE'&&partner!=='IT'&&!(state.bases||[]).some(b=>b.owner===partner))
return{ok:false,reason:'相手の拠点が残っていないため、要請を出せません。'};
if(partner==='FR'&&!p.access)
return{ok:false,reason:'仏印へ進駐して使用権を得ていないため、要請を出せません。'};
if(partner==='FR'&&(rec.frictionStage||0)>=4)
return{ok:false,reason:'仏印軍の武装解除後は、仏印当局との協力は停止しています。'};
if(partner==='FR'&&(rec.friction||0)>=85)
return{ok:false,reason:'仏印当局との関係が険悪化し、協力はほぼ止まっています。摩擦が和らぐまで要請は出せません。'};
if(partner==='FR'&&!(state.bases||[]).some(b=>allyBaseInScope(state,'FR',b)))
return{ok:false,reason:'使用権のある仏印拠点が残っていないため、要請を出せません。'};
if(partner==='FR'&&(category==='military'||category==='shipping'))
return{ok:false,reason:'仏印は共同で戦う相手ではないため、軍事・船舶の要請は出せません。資源・建設・労働力・基地の協力に限られます。'};
if(!ALLY_REQUEST_PARTNER_CATEGORIES[partner]?.includes(category))
return{ok:false,reason:(partner==='DE'||partner==='IT')
?'遠方の同盟相手には、技術・貿易・情報の協力だけを求められます。軍事行動や資源供出は求められません。'
:'この国にはその内容の要請を出せません。'};
if(partner==='DE'||partner==='IT'){
const ym=(state.eraYear||1935)*12+(state.eraMonth||1);
if(partner==='IT'&&ym>=1943*12+9)
return{ok:false,reason:'イタリア王国政府は休戦したため、要請を出せません。'};
if(partner==='DE'&&ym>=1945*12+5)
return{ok:false,reason:'ドイツは降伏したため、要請を出せません。'};
if(p.alignment!=='ally'||ym<1940*12+9)
return{ok:false,reason:'三国同盟が成立していないため、要請を出せません。'};}
// 内容（方面・方向）の指定と年代・交戦条件
const optDefs=allyRequestOptions(partner,category);
if(optDefs.length&&!allyOptionDef(partner,category,option))
return{ok:false,reason:'要請の内容（方面・方向）を選んでください。'};
if(!optDefs.length&&option)
return{ok:false,reason:'この要請には内容（方面・方向）の指定はありません。'};
if(option==='burma_offensive'&&!(isWarPair(partner,'UK',state)&&isWarPair(state.playerSide||'JP','UK',state)))
return{ok:false,reason:'日泰とも英国と交戦していないため、シャン州方面への進出は求められません。'};
if(option==='soviet_pressure'&&!isWarPair(partner,'SU',state))
return{ok:false,reason:'満州国がソ連と交戦していないため、国境方面への圧力は求められません。'};
if(rec.active.some(r=>r.category===category))
return{ok:false,reason:'同じ内容の要請がすでに進行中です。終わるか取り下げるまで待ってください。'};
const cooldown=rec.cooldownUntilTurn[category]||0,turn=state.currentTurn||1;
if(cooldown>turn)return{ok:false,reason:`前回の要請から間隔を空けています。あと約${(cooldown-turn)*3}日お待ちください。`};
return{ok:true,reason:'',pair:p,rec};}
function allyActualAid(rec){return Math.max(rec?.aidUsed||0,rec?.aidUsedPrevMonth||0);}
function allyRequestScore(state,partner,category,strength,option=null){
const player=state?.playerSide||'JP',p=pair(state,player,partner),rec=ensureAllyRequest(state,partner);
const st=Object.hasOwn(ALLY_REQUEST_STRENGTHS,strength)?ALLY_REQUEST_STRENGTHS[strength]:ALLY_REQUEST_STRENGTHS.normal;
const form=p.alignment==='puppet'?{base:78,sensitivity:0.5}
:p.alignment==='ally'?{base:66,sensitivity:1}
:(partner==='FR'&&p.access)?{base:58,sensitivity:1.3}
:{base:38,sensitivity:1.2};
let score=form.base+(Number.isFinite(p.relation)?p.relation:0)*0.25;
const reasons=[]; // {text,positive} 拒否時は負の理由だけを選ぶ
const commonEnemy=FACTIONS.some(o=>o!==player&&o!==partner&&isWarPair(player,o,state)&&isWarPair(partner,o,state));
if(commonEnemy){score+=8;reasons.push({text:'共通の敵と戦っているため、協力の理由があります',positive:true});}
score-=st.scorePenalty*form.sensitivity;
score-=(ALLY_REQUEST_CATEGORIES[category]?.scorePenalty||0);
if(category==='labor')reasons.push({text:'労働力の提供は相手の負担が重い内容です',positive:false});
if(category==='military')reasons.push({text:'軍事行動の方向を変える要請は、相手にとって重い判断です',positive:false});
if(option==='preserve'){score+=4;reasons.push({text:'戦力温存は相手の負担が軽い内容です',positive:true});}
if(option==='burma_offensive'){score-=3;reasons.push({text:'シャン州方面への進出は、補給と損耗の負担が大きい内容です',positive:false});}
// 対ソ緊張期（1938年7月〜1939年9月の国境紛争期、1941年6〜12月の関特演期、
// 1945年以降）は国境防衛の要請が通りやすい。中立条約下の1942〜44年には付けない。
const ymNow=(state.eraYear||1935)*12+(state.eraMonth||1);
if(option==='soviet_defense'&&((ymNow>=1938*12+7&&ymNow<=1939*12+9)
||(ymNow>=1941*12+6&&ymNow<=1941*12+12)||ymNow>=1945*12+1)){
score+=4;reasons.push({text:'ソ連との緊張が高まっており、国境防衛の必要性が共有されています',positive:true});}
if(strength==='strong'){
reasons.push({text:'強い要請は相手の負担が大きくなります',positive:false});
// 傀儡以外への強い要請は、タイ・仏印とも原則拒否される釣り合いにする
if(p.alignment!=='puppet')score-=6;}
score-=rec.fatigue*0.7;
if(rec.fatigue>=25)reasons.push({text:'要請が続いており、相手に疲れが見えます',positive:false});
score-=rec.burden*0.18;
if(rec.burden>=40)reasons.push({text:'これまでの負担が積み重なっています',positive:false});
// タイの冷却は1944年7月のピブン失脚以降（関係値-20と二重にならない弱さ）
const year=state.eraYear||1935,month=state.eraMonth||1;
const phibunFallen=Boolean(state.historical?.flags?.phibunFall)||year>1944||(year===1944&&month>=7);
if(partner==='TH'&&p.alignment==='ally'&&phibunFallen){
score-=year>=1945?20:12;
reasons.push({text:'国内情勢の変化で、日本への協力に慎重になっています',positive:false});}
// 見返りは上限設定ではなく直近の実供与で判定する（同盟前は効かせない）
if(partner==='TH'&&p.alignment==='ally'&&allyActualAid(rec)>=ALLY_AID_BONUS_THRESHOLD){
score+=6;reasons.push({text:'こちらからの支援が実際に届いているため、前向きです',positive:true});}
// 仏印は1944年後半（ヴィシー崩壊）以降、緊張が高まり通りにくくなる
if(partner==='FR'&&p.access&&(year>1944||(year===1944&&month>=8))){
score-=year>=1945?14:8;
reasons.push({text:'仏印側の情勢が不安定で、日本への協力に慎重になっています',positive:false});}
if(partner==='FR'&&strength==='strong'){score-=10;reasons.push({text:'使用権の範囲を超える強い要請は、仏印側の反発を招きます',positive:false});}
// 仏印の摩擦が積もるほど通りが悪くなる（段階イベントと連動）
if(partner==='FR'&&rec.friction>=30){
score-=Math.min(12,rec.friction*0.12);
reasons.push({text:'仏印当局との摩擦が積み重なっており、協力に慎重になっています',positive:false});}
// 独伊は遠距離で、欧州情勢で余力が大きく変わる（効果にも上限を付ける）
if(partner==='DE'||partner==='IT'){
score-=4;reasons.push({text:'遠距離のため、協力できる範囲には限りがあります',positive:false});
const ym=(state.eraYear||1935)*12+(state.eraMonth||1);
let europe=0;
if(partner==='DE')europe=ym<=1941*12+12?6:ym<=1942*12+12?2:ym<=1943*12+12?-8:ym<=1944*12+12?-18:-30;
else europe=ym<=1941*12+12?4:ym<=1942*12+12?-2:ym<1943*12+7?-12:-24;
// 独は1945年に入ると貿易・技術に回す余力がほぼない
if(partner==='DE'&&ym>=1945*12+1)europe-=category==='trade'?18:10;
score+=europe;
if(europe>0)reasons.push({text:'欧州情勢に余力があり、協力に応じやすい時期です',positive:true});
else if(europe<0)reasons.push({text:'欧州情勢が厳しく、協力に回す余力が乏しい時期です',positive:false});}
return{score:Math.round(clamp(score,0,100)),reasons,rec,pair:p};}
function allyRequestOutlook(state,partner,category,strength,option=null){
if(!Object.hasOwn(ALLY_REQUEST_STRENGTHS,strength))return{ok:false,reason:'要請の強さを選んでください。',outlook:'出せません'};
const elig=allyRequestEligibility(state,partner,category,option);
if(!elig.ok)return{ok:false,reason:elig.reason,outlook:'出せません'};
const{score,reasons}=allyRequestScore(state,partner,category,strength,option);
// 結果区分（55/38）に寄せた見込み表示
return{ok:true,score,outlook:score>=55?'通りやすい':score>=38?'条件付きになりやすい':'断られやすい',reasons};}
function issueAllyRequest(state,partner,category,strength='normal',logs=[],optionArg=null){
const option=typeof optionArg==='string'?optionArg:(optionArg?.option||null);
const elig=allyRequestEligibility(state,partner,category,option);
if(!elig.ok)return{ok:false,reason:elig.reason};
if(!Object.hasOwn(ALLY_REQUEST_STRENGTHS,strength))return{ok:false,reason:'要請の強さを選んでください。'};
const st=ALLY_REQUEST_STRENGTHS[strength];
const{score,reasons,rec,pair:p}=allyRequestScore(state,partner,category,strength,option);
const optDef=allyOptionDef(partner,category,option);
const label=allyPartnerLabel(partner),catLabel=allyCategoryLabel(partner,category)
+(optDef?`（${optDef.label}）`:'');
rec.fatigue=clamp(rec.fatigue+st.fatigue*(score>=55?1:score>=38?0.7:0.4),0,100);
// 仏印へ使用権の範囲を超える強い要請を出すこと自体が摩擦を積む（断られても同じ）
if(partner==='FR'&&strength==='strong'){
// 同じターンに分類を替えて連打しても摩擦が一気に跳ねないよう逓減させる
const sameTurn=rec.strongFrictionTurn===(state.currentTurn||1);
rec.friction=clamp(rec.friction+(sameTurn?3:10),0,100);
rec.strongFrictionTurn=state.currentTurn||1;}
if(score<38){
rec.cooldownUntilTurn[category]=(state.currentTurn||1)+10;
if(partner!=='MAN')changeRelation(state,partner,strength==='strong'?-5:-3);
const negative=reasons.filter(r=>!r.positive);
const reason=negative[negative.length-1]?.text||'国内事情により、今は応じられないとの回答です';
logs.push(`${label}へ「${catLabel}」（${st.label}）を求めましたが、断られました。${reason}。`);
return{ok:true,result:'rejected',score,reason};}
const acceptedLevel=score>=55?1:0.5;
const issuedForm=p.alignment==='puppet'?'puppet':p.alignment==='ally'?'ally':p.access?'access':'neutral';
rec.active.push({category,strength,acceptedLevel,remainingDays:st.days,totalDays:st.days,startedTurn:state.currentTurn||1,issuedForm,...(optDef?{option:optDef.key}:{})});
// 着工・進撃・航路作成などの「着火」だけ借りて即取り下げる踏み倒しを防ぐため、
// 受諾時に約12日分の負担を先に積む（継続中の負担加算は従来どおり）。
rec.burden=clamp(rec.burden+ALLY_REQUEST_CATEGORIES[category].burdenWeight*st.magnitude*acceptedLevel*4,0,100);
const positive=reasons.filter(r=>r.positive);
const reason=positive[positive.length-1]?.text||'相手の事情の範囲内で応じられるとの回答です';
if(acceptedLevel<1){
logs.push(`${label}へ「${catLabel}」（${st.label}）を求め、弱い形なら可能との条件付きで受け入れられました。効果と負担は半分です。不要なら外交画面から取り下げられます。`);
return{ok:true,result:'conditional',score,acceptedLevel,days:st.days,reason};}
logs.push(`${label}へ「${catLabel}」（${st.label}）を求め、受け入れられました。約${st.days}日間、相手の優先順位が傾きます。`);
return{ok:true,result:'accepted',score,acceptedLevel,days:st.days,reason};}
function withdrawAllyRequest(state,partner,category,logs=[]){
const rec=ensureAllyRequest(state,partner);
if(!rec)return{ok:false,reason:'要請の相手国を選んでください。'};
const idx=rec.active.findIndex(r=>r.category===category);
if(idx<0)return{ok:false,reason:'進行中の要請がありません。'};
const[removed]=rec.active.splice(idx,1);
const ageDays=removed.totalDays-removed.remainingDays;
if(removed.acceptedLevel>=1){
rec.cooldownUntilTurn[category]=(state.currentTurn||1)+10;
if(ageDays<15&&partner!=='MAN')changeRelation(state,partner,-2);
}else if(ageDays>=3){
// 条件付き受諾の無料取り下げは発行直後（効果が動き出す前）だけに限る。
// 数日経ってから取り下げる場合は短い間隔を空ける（関係悪化はない）。
rec.cooldownUntilTurn[category]=(state.currentTurn||1)+5;}
logs.push(`${allyPartnerLabel(partner)}への「${allyCategoryLabel(partner,category)}」を取り下げました。`);
return{ok:true};}
function setAllyAidCap(state,partner,capMonthly){
const rec=ensureAllyRequest(state,partner);
if(!rec||!Number.isFinite(capMonthly))return{ok:false,reason:'支援の上限を入力してください。'};
const prev=rec.aidCapMonthly;
rec.aidCapMonthly=clamp(Math.round(capMonthly/30)*30,0,ALLY_AID_CAP_MAX);
if(rec.aidCapMonthly>prev)rec.aidCapNotifiedMonth=0; // 上限到達通知を再び出せるように
return{ok:true,aidCapMonthly:rec.aidCapMonthly,aidUsed:rec.aidUsed,aidRemaining:Math.max(0,rec.aidCapMonthly-rec.aidUsed)};}
function allyAidRemaining(state,partner){
const rec=ensureAllyRequest(state,partner);
return rec?Math.max(0,rec.aidCapMonthly-rec.aidUsed):0;}
// プレイヤーの工作機械が消費されるのは供与上限の範囲内だけ。消費できたら記録する。
function consumeAllyAid(state,partner,amount){
const rec=ensureAllyRequest(state,partner);
if(!rec||!(amount>0))return{ok:false,reason:'供与の相手国を選んでください。'};
if(rec.aidUsed+amount>rec.aidCapMonthly)return{ok:false,reason:'支援の上限に達しています。',aidCapMonthly:rec.aidCapMonthly,aidUsed:rec.aidUsed};
rec.aidUsed+=amount;
return{ok:true,aidCapMonthly:rec.aidCapMonthly,aidUsed:rec.aidUsed,aidRemaining:rec.aidCapMonthly-rec.aidUsed};}
function allyRequestEffect(state,partner,category,base=null){
if(!ALLY_REQUEST_PARTNERS.includes(partner))return 0;
const rec=ensureAllyRequest(state,partner);
const active=rec?.active.find(r=>r.category===category);
if(!active||!allyRequestQualified(state,partner,category,active))return 0;
if(base&&!allyBaseInScope(state,partner,base))return 0;
return (ALLY_REQUEST_STRENGTHS[active.strength]?.magnitude||1)*active.acceptedLevel;}
// 進行中要請の内容（方面・方向）。効果量と合わせてAIの優先順位付けに使う。
function allyRequestOption(state,partner,category){
if(!ALLY_REQUEST_PARTNERS.includes(partner))return null;
const rec=ensureAllyRequest(state,partner);
const active=rec?.active.find(r=>r.category===category);
if(!active||!allyRequestQualified(state,partner,category,active))return null;
return allyOptionDef(partner,category,active.option)?.key||null;}
// 工事ジョブへの労働力効果。泰緬鉄道のように所有者が日本でも、端点がタイなら
// タイの労働力協力が効く。仏印は使用権範囲内の拠点の工事だけに効く。
function allyLaborEffectForJob(state,job){
if(!job)return 0;
const bases=state?.bases||[];
const base=bases.find(b=>b.id===job.baseId)||null;
const owners=new Set();
if(job.owner)owners.add(job.owner);
if(base)owners.add(base.owner);
if(job.railwayId)String(job.railwayId).split('|').forEach(id=>{
const end=bases.find(b=>b.id===id);if(end)owners.add(end.owner);});
let best=0;
owners.forEach(owner=>{
if(!ALLY_REQUEST_PARTNERS.includes(owner))return;
const scopedBase=base&&base.owner===owner?base:null;
best=Math.max(best,allyRequestEffect(state,owner,'labor',scopedBase));});
return best;}
function allyRequestSummary(state,partner){
const rec=ensureAllyRequest(state,partner);
if(!rec)return null;
const burdenLabel=rec.burden>=55?'重い':rec.burden>25?'中くらい':'軽い'; // 摩擦・関係悪化の開始（負担25超）と境界を合わせる
return{active:rec.active.filter(r=>allyRequestQualified(state,partner,r.category,r)).map(r=>({category:r.category,option:r.option||null,
optionLabel:allyOptionDef(partner,r.category,r.option)?.label||'',
label:allyCategoryLabel(partner,r.category)+(allyOptionDef(partner,r.category,r.option)?`（${allyOptionDef(partner,r.category,r.option).label}）`:''),
strength:r.strength,strengthLabel:ALLY_REQUEST_STRENGTHS[r.strength].label,
acceptedLevel:r.acceptedLevel,remainingDays:Math.ceil(r.remainingDays)})),
fatigueLabel:rec.fatigue>=45?'かなり疲れている':rec.fatigue>=22?'疲れが見える':'問題なし',
burden:rec.burden,burdenLabel,aidCapMonthly:rec.aidCapMonthly,aidUsed:rec.aidUsed,
aidUsedPrevMonth:rec.aidUsedPrevMonth,
aidRemaining:Math.max(0,rec.aidCapMonthly-rec.aidUsed),
friction:rec.friction||0,
frictionLabel:(rec.frictionStage||0)>=4?'武装解除済み（協力停止）':(rec.friction||0)>=85?'かなり険悪（協力ほぼ停止）':(rec.friction||0)>=60?'険悪':(rec.friction||0)>=30?'摩擦が目立つ':'問題なし'};}
function processAllyRequests(state,logs=[]){
if(!state)return;
const days=Number.isFinite(state.strategicTurnDays)?Math.max(1,state.strategicTurnDays):3;
const turnScale=days/3;
pruneIneligibleAllyRequests(state,logs);
ALLY_REQUEST_PARTNERS.forEach(partner=>{
const rec=ensureAllyRequest(state,partner);
if(!rec)return;
rec.fatigue=clamp(rec.fatigue-0.3*turnScale,0,100);
let burdenAdd=0,magnitudeSum=0;
rec.active=rec.active.filter(r=>{
r.remainingDays-=days;
burdenAdd+=ALLY_REQUEST_CATEGORIES[r.category].burdenWeight
*(ALLY_REQUEST_STRENGTHS[r.strength]?.magnitude||1)*r.acceptedLevel*turnScale;
magnitudeSum+=(ALLY_REQUEST_STRENGTHS[r.strength]?.magnitude||1)*r.acceptedLevel;
if(r.remainingDays>0)return true;
rec.cooldownUntilTurn[r.category]=(state.currentTurn||1)+10;
logs.push(`${allyPartnerLabel(partner)}への「${allyCategoryLabel(partner,r.category)}」の期間が終わりました。同じ内容は約30日空けてから再び求められます。`);
return false;});
// 要請がない間は負担が速く回復し、要請中は遅い。失効後も負担はしばらく残る。
rec.burden=clamp(rec.burden+burdenAdd-(rec.active.length?0.05:0.6)*turnScale,0,100);
const applies=allyBurdenApplies(state,partner);
const laborActive=rec.active.find(r=>r.category==='labor');
const militaryActive=rec.active.find(r=>r.category==='military');
(state.bases||[]).filter(b=>b.owner===partner).forEach(b=>{
if(!allyBaseInScope(state,partner,b)||b.groundBattle?.active)return;
const sec=b.security??70;
if(partner==='MAN'){
if(applies&&(rec.burden>0||magnitudeSum>0)){
const secBonus=(militaryActive?.option==='security')?0.06*(ALLY_REQUEST_STRENGTHS[militaryActive.strength]?.magnitude||1)*militaryActive.acceptedLevel:0;
b.security=clamp(sec-(rec.burden/100*0.12+magnitudeSum*0.03-secBonus)*turnScale,5,95);
b.occupationResistance=clamp(100-b.security,5,95);}
// 要請も負担もないときは occupationResistance を上書きしない
}else if(partner==='FR'){
if(applies&&magnitudeSum>0)b.security=clamp(sec-(rec.burden/100*0.08)*turnScale,20,95);
else b.security=clamp(sec+Math.sign(70-sec)*Math.min(Math.abs(70-sec),0.05*turnScale),20,95);
}else if(partner==='TH'){
if(applies&&((laborActive&&laborActive.strength==='strong')
||(militaryActive&&militaryActive.strength==='strong'&&militaryActive.option!=='preserve')))
b.security=clamp(sec-0.04*turnScale,20,95);
else{
const target=applies&&laborActive?75:70;
b.security=clamp(sec+Math.sign(target-sec)*Math.min(Math.abs(target-sec),0.05*turnScale),20,95);}}});
// 防衛・温存の要請は、対象方面の部隊の組織率回復として効く
// （満州国は対ソ国境拠点、タイは本土拠点。進出抑制はAI側で接続済み）。
if(applies&&militaryActive&&['soviet_defense','homeland_defense','preserve'].includes(militaryActive.option)){
const mag=(ALLY_REQUEST_STRENGTHS[militaryActive.strength]?.magnitude||1)*militaryActive.acceptedLevel;
const borderIds=['manzhouli','hailar','heihe','suifenhe','tsitsihar','jiamusi'];
(state.bases||[]).filter(b=>b.owner===partner&&!b.groundBattle?.active
&&(militaryActive.option!=='soviet_defense'||borderIds.includes(b.id)))
.forEach(b=>{(b.groundUnits||[]).filter(u=>u.owner===partner&&!u.marching)
.forEach(u=>{u.orgPct=clamp((u.orgPct??100)+0.25*mag*turnScale,0,95);});});}
// タイの冷却と仏印の摩擦は関係値に現れる。実供与がある間だけ冷却が緩み、
// 符号が反転して関係が上がることはない。
if(partner==='TH'&&applies&&rec.burden>35){
const p=pair(state,state.playerSide||'JP',partner);
const relief=(p.alignment==='ally'&&allyActualAid(rec)>=ALLY_AID_BONUS_THRESHOLD)?0.05:0;
changeRelation(state,partner,-Math.max(0,(rec.burden-35)/100*0.25-relief)*turnScale);}
if(partner==='FR'&&applies&&rec.burden>25){
changeRelation(state,partner,-((rec.burden-25)/100*0.2)*turnScale);}
// 仏印の摩擦蓄積と段階イベント（第3段階）。負担が重い間は摩擦が積み、
// 軽い間は緩やかに回復する。段階イベントは一度だけ発火する。
if(partner==='FR'){
if(applies&&rec.burden>25)rec.friction=clamp(rec.friction+(rec.burden-25)/100*0.6*turnScale,0,100);
else rec.friction=clamp(rec.friction-0.05*turnScale,0,100);
const accessBases=(state.bases||[]).filter(b=>allyBaseInScope(state,'FR',b));
const frictionEvent=(stage,threshold,relationDelta,securityDelta,text)=>{
if(rec.frictionStage>=stage||rec.friction<threshold)return;
rec.frictionStage=stage;changeRelation(state,'FR',relationDelta);
accessBases.forEach(b=>{b.security=clamp((b.security??70)-securityDelta,5,95);});
logs.push(text);};
// 摩擦85以上では協力停止で applies が偽になるが、段階イベント自体は発火させる
const frictionApplies=accessBases.length>0&&pair(state,state.playerSide||'JP','FR').access
&&!pair(state,state.playerSide||'JP','FR').war&&(rec.frictionStage||0)<4;
if(frictionApplies){
frictionEvent(1,30,-5,3,'【仏印との摩擦】使用権の範囲を超える要求が重なり、仏印当局から抗議を受けました。現地の治安もやや悪化しています。');
frictionEvent(2,60,-8,5,'【仏印との摩擦】仏印軍との緊張が高まり、各地で小競り合いと警戒強化が続いています。協力はますます得にくくなります。');
frictionEvent(3,85,-12,8,'【仏印との摩擦】仏印当局との関係は険悪化し、行政・治安への協力はほぼ止まりました。このままでは実力行使しか残りません。');
// 1945年3月以降、摩擦が限界に達していれば明号作戦型の武装解除へ接続する。
// 摩擦を抑えていれば発火せず、共存のまま終戦を迎えられる。
const ymNow=(state.eraYear||1935)*12+(state.eraMonth||1);
if(rec.frictionStage<4&&rec.friction>=60&&ymNow>=1945*12+3&&ymNow<=1945*12+12){
rec.frictionStage=4;changeRelation(state,'FR',-30);
accessBases.forEach(b=>{
b.security=clamp((b.security??70)-10,5,95);
(b.groundUnits||[]).filter(u=>u.owner==='FR').forEach(u=>{
// 武装解除・抑留: 兵力は抑留分だけ残し、装備を取り上げ、補充・再編成を止める
u.manpower=Math.round((u.manpower||0)*0.25);u.orgPct=clamp(Math.min(u.orgPct??90,15),0,95);
u.equipment={};u.abstractEquipment={};u.equipmentFill=0;u.equipmentFillBaseline=0;u.disarmed=true;});});
rec.active=[]; // 協力停止に伴い進行中の要請も失効する
logs.push('【仏印処理】積み重なった摩擦の末、使用権拠点の仏印軍の武装解除に踏み切りました。仏印当局との協力は停止し、行政・治安は混乱しています。');}}}});
refreshAllyBurdenFactors(state);}
global.SolomonAllyRequests = {
ALLY_REQUEST_PARTNERS,ALLY_REQUEST_CATEGORIES,ALLY_REQUEST_PARTNER_CATEGORIES,ALLY_REQUEST_OPTIONS,
allyRequestOptions,allyOptionDef,ALLY_REQUEST_STRENGTHS,ALLY_AID_CAP_DEFAULT,ALLY_AID_CAP_MAX,
ALLY_AID_BONUS_THRESHOLD,ALLY_RESOURCE_ITEMS,ALLY_FR_INDOCHINA_BASES,
allyPartnerLabel,allyCategoryLabel,allyCategoryDetail,normalizeAllyRequestRecord,ensureAllyRequest,
allyRequestQualified,allyBurdenApplies,allyBaseInScope,allyBurdenFactorFor,refreshAllyBurdenFactors,
pruneIneligibleAllyRequests,allyRequestEligibility,allyRequestScore,allyRequestOutlook,
issueAllyRequest,withdrawAllyRequest,setAllyAidCap,allyAidRemaining,consumeAllyAid,
allyRequestEffect,allyRequestOption,allyLaborEffectForJob,allyRequestSummary,processAllyRequests
};
})(window);
