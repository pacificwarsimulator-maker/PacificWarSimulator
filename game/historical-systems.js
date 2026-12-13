// 歴史考証システム: 外交・禁輸・船腹・動員・中国統治・上陸/基地建設
(function(global) {
const rngRandom = () => global.SolomonRng? global.SolomonRng.random(): Math.random();
const FACTIONS = ['JP','US','UK','NL','AU','IT','DE','CN','CCP','MAN','TH','FR'];
const pairKey = (a,b) => [a,b].sort().join('-');
const clamp = (v,min,max) => Math.max(min,Math.min(max,Number.isFinite(v)?v:min));
let activeState = null;

const SHIPPING_BASE = {
JP:{cargo:5600000,tanker:700000}, US:{cargo:9000000,tanker:2500000}, UK:{cargo:14000000,tanker:3000000},
NL:{cargo:2500000,tanker:700000}, AU:{cargo:900000,tanker:100000}, IT:{cargo:3000000,tanker:400000},
DE:{cargo:4000000,tanker:500000}, CN:{cargo:600000,tanker:50000}, CCP:{cargo:20000,tanker:0},
MAN:{cargo:300000,tanker:30000}, TH:{cargo:250000,tanker:30000}, FR:{cargo:2500000,tanker:400000}
};
const MOBILIZATION_BASE = {
JP:{manpower:4200000,skilled:900000,aircrew:6000,aircrewQuality:82,navalCrew:180000,seamen:90000},
US:{manpower:12000000,skilled:3500000,aircrew:18000,aircrewQuality:72,navalCrew:300000,seamen:180000},
UK:{manpower:6500000,skilled:2200000,aircrew:16000,aircrewQuality:76,navalCrew:260000,seamen:220000},
NL:{manpower:900000,skilled:350000,aircrew:2500,aircrewQuality:68,navalCrew:45000,seamen:50000},
AU:{manpower:1100000,skilled:450000,aircrew:5000,aircrewQuality:70,navalCrew:35000,seamen:25000},
IT:{manpower:3800000,skilled:900000,aircrew:7000,aircrewQuality:66,navalCrew:120000,seamen:70000},
DE:{manpower:8000000,skilled:2800000,aircrew:16000,aircrewQuality:78,navalCrew:160000,seamen:80000},
CN:{manpower:9000000,skilled:500000,aircrew:1800,aircrewQuality:55,navalCrew:25000,seamen:30000},
CCP:{manpower:2500000,skilled:120000,aircrew:100,aircrewQuality:40,navalCrew:1000,seamen:2000},
MAN:{manpower:1200000,skilled:250000,aircrew:900,aircrewQuality:58,navalCrew:8000,seamen:12000},
TH:{manpower:900000,skilled:180000,aircrew:700,aircrewQuality:55,navalCrew:12000,seamen:10000},
FR:{manpower:3500000,skilled:1100000,aircrew:7000,aircrewQuality:68,navalCrew:90000,seamen:60000}
};
const RAIL_STOCK_BASE={
JP:{locomotives:4200,wagons:68000,coal:9000},US:{locomotives:50000,wagons:1800000,coal:120000},UK:{locomotives:20000,wagons:650000,coal:60000},
NL:{locomotives:900,wagons:22000,coal:5000},AU:{locomotives:2200,wagons:45000,coal:9000},IT:{locomotives:5500,wagons:110000,coal:9000},
DE:{locomotives:22000,wagons:600000,coal:70000},CN:{locomotives:1200,wagons:12000,coal:3500},CCP:{locomotives:80,wagons:800,coal:300},
MAN:{locomotives:900,wagons:14000,coal:6000},TH:{locomotives:180,wagons:3500,coal:900},FR:{locomotives:16000,wagons:450000,coal:45000}};
const DECISIONS = {
wang_regime:{year:1940,month:3,title:'汪兆銘政権の樹立',body:'南京に汪兆銘政権を樹立しますか？占領地の治安と資源徴収は改善しますが、重慶との和平は遠のき、米英関係が悪化します。'},
northern_indochina:{year:1940,month:9,title:'北部仏印進駐',body:'北部仏印へ進駐しますか？ハノイ周辺の基地使用権を得て仏印援蒋ルートを遮断できますが、米英の部分禁輸を招きます。'},
tripartite:{year:1940,month:9,title:'日独伊三国同盟',body:'三国同盟を締結しますか？独伊との連携と技術供与は強まりますが、米英関係が悪化し禁輸が進みます。'},
soviet_neutrality:{year:1941,month:4,title:'日ソ中立条約',body:'日ソ中立条約を締結しますか？北方の安全が高まり南進しやすくなりますが、重慶へのソ連援助と米英援助が増えます。'},
southern_indochina:{year:1941,month:7,title:'南部仏印進駐',body:'南部仏印へ進駐しますか？サイゴン・カムラン湾の使用権を得てマレー方面へ進出できますが、米英蘭の資産凍結と石油禁輸を招きます。'},
thai_access:{year:1941,month:12,title:'タイ通行要求',body:'タイへ通行と基地使用を要求しますか？成功すればマレー作戦が容易になりますが、米英との開戦が近づきます。'}
};

function defaultAlignment(a,b,year=1935,month=1) {
const k=pairKey(a,b);
if (a===b) return 'ally';
if (['JP-MAN'].includes(k)) return 'puppet';
if (k==='CCP-CN') return (year>1937||(year===1937&&month>=7))?'united_front':'hostile';
if (k==='JP-TH') return (year>1941||(year===1941&&month>=12))?'ally':'neutral';
if (k==='FR-JP') return year>=1940?'vichy':'neutral';
if (['DE-JP','IT-JP','DE-IT'].includes(k)) return (year>1940||(year===1940&&month>=9))?'ally':'neutral';
const axis=['JP','MAN'], allies=['US','UK','NL','AU','CN','CCP'];
if (axis.includes(a)&&axis.includes(b)) return 'ally';
if (allies.includes(a)&&allies.includes(b)) return k==='CCP-CN'?defaultAlignment(a,b,year,month):'ally';
if ((axis.includes(a)&&allies.includes(b))||(allies.includes(a)&&axis.includes(b))) return 'hostile';
if (['DE','IT'].includes(a)||['DE','IT'].includes(b)) {
const other=['DE','IT'].includes(a)?b:a;
if (allies.includes(other)) return year>=1939?'hostile':'neutral';
return 'neutral';
}
return 'neutral';
}
function historicalWar(a,b,year=1935,month=1) {
const pair=[a,b], has=(...xs)=>xs.some(x=>pair.includes(x));
if (has('CN','CCP')&&has('JP','MAN')) return year>1937||(year===1937&&month>=7);
if (has('JP','MAN','TH')&&has('US','UK','NL','AU')) return year>1941||(year===1941&&month>=12);
if (has('DE')&&has('UK','FR','AU','NL')) return year>1939||(year===1939&&month>=9);
if (has('IT')&&has('UK','FR','AU','NL')) return year>1940||(year===1940&&month>=6);
if (has('DE','IT')&&has('US')) return year>1941||(year===1941&&month>=12);
return false;
}
function ensureHistoricalSystems(state) {
if (!state) return null;
activeState=state;
const year=state.eraYear||1935, month=state.eraMonth||1;
if (!state.historical || typeof state.historical!=='object') state.historical={};
const h=state.historical;
h.version=1;
if (!h.diplomacyPairs) h.diplomacyPairs={};
FACTIONS.forEach((a)=>FACTIONS.forEach((b)=>{
if (a>=b) return;
const k=pairKey(a,b);
if (!h.diplomacyPairs[k]) h.diplomacyPairs[k]={relation:0,alignment:defaultAlignment(a,b,year,month),war:historicalWar(a,b,year,month),access:false};
}));
if (!h.embargo) h.embargo={};
['US','UK','NL','AU','FR'].forEach((p)=>{ if(h.embargo[p]==null)h.embargo[p]=0;});
if (!h.flags) h.flags={};
if (!Array.isArray(h.pendingDecisions)) h.pendingDecisions=[];
if (!h.decisionsDone) h.decisionsDone={};
if (!h.shipping) h.shipping={};
FACTIONS.forEach((side)=>{
if (!h.shipping[side]) h.shipping[side]={...SHIPPING_BASE[side],repair:0,allocation:{military:0.34,economy:0.46,frontline:0.20},losses:0,efficiency:1};
});
if (!h.mobilization) h.mobilization={};
FACTIONS.forEach((side)=>{
if (!h.mobilization[side]) h.mobilization[side]={...MOBILIZATION_BASE[side],level:year>=1941?2:year>=1937?1:0,fatigue:0,
steelAllocation:{naval:0.28,merchant:0.16,escort:0.08,aircraft:0.16,army:0.18,civilian:0.14}};
});
if (!h.railStock||typeof h.railStock!=='object') h.railStock={};
FACTIONS.forEach((side)=>{if(!h.railStock[side]||typeof h.railStock[side]!=='object')h.railStock[side]={...RAIL_STOCK_BASE[side],priority:'military'};});
if (!h.china) h.china={wangRegime:false,guerrillaPressure:year>=1937?35:8,security:{}};
if (!h.europe) h.europe={franceFallen:year>=1940,barbarossa:year>=1941,italyArmistice:year>=1943,germanySurrender:year>=1945,sovietEntry:false};
const finite=(v,d)=>Number.isFinite(v)?v:d;
FACTIONS.forEach((side)=>{const ship=h.shipping[side];ship.cargo=Math.max(0,finite(ship.cargo,SHIPPING_BASE[side].cargo));ship.tanker=Math.max(0,finite(ship.tanker,SHIPPING_BASE[side].tanker));ship.losses=Math.max(0,finite(ship.losses,0));ship.efficiency=clamp(finite(ship.efficiency,1),0.2,1.2);if(!ship.allocation)ship.allocation={military:0.34,economy:0.46,frontline:0.20};['military','economy','frontline'].forEach(k=>ship.allocation[k]=clamp(finite(ship.allocation[k],0.33),0.03,0.9));const mob=h.mobilization[side];Object.entries(MOBILIZATION_BASE[side]).forEach(([k,v])=>mob[k]=Math.max(0,finite(mob[k],v)));mob.level=clamp(finite(mob.level,0),0,3);mob.fatigue=clamp(finite(mob.fatigue,0),0,60);if(!mob.steelAllocation)mob.steelAllocation={naval:0.28,merchant:0.16,escort:0.08,aircraft:0.16,army:0.18,civilian:0.14};Object.keys(mob.steelAllocation).forEach(k=>mob.steelAllocation[k]=clamp(finite(mob.steelAllocation[k],0.1),0.03,0.9));const rs=h.railStock[side];Object.entries(RAIL_STOCK_BASE[side]).forEach(([k,v])=>rs[k]=clamp(finite(rs[k],v),0,v*1.6));if(!['military','civilian','coal'].includes(rs.priority))rs.priority='military';});
Object.values(h.diplomacyPairs).forEach(p=>{p.relation=clamp(finite(p.relation,0),-100,100);p.war=Boolean(p.war);p.access=Boolean(p.access);});
(state.bases||[]).forEach((base)=>{
if (base.security==null) base.security=base.owner==='JP'&&['beiping','shanghai','nanjing','wuhan','guangzhou'].includes(base.id)?45:70;
if (base.occupationResistance==null) base.occupationResistance=base.owner==='JP'?35:0;
if (base.beachThroughput==null) base.beachThroughput=Math.round(650+(base.portLv||0)*260);
if (base.runwayLength==null) base.runwayLength=(base.airbaseLv||0)*450;
(base.groundUnits||[]).forEach((u)=>assignUnitTemplate(u,base));
});
return h;
}
function pair(state,a,b) {
const h=ensureHistoricalSystems(state||activeState);
return h?.diplomacyPairs?.[pairKey(a,b)] || {alignment:defaultAlignment(a,b,state?.eraYear||1935,state?.eraMonth||1),war:historicalWar(a,b,state?.eraYear||1935,state?.eraMonth||1),access:false,relation:0};
}
function getAllianceKey(side) {
const state=activeState;
if (!state) return ['JP','MAN'].includes(side)?'AXIS':['US','UK','NL','AU','CN','CCP'].includes(side)?'ALLIES':'NEUTRAL';
ensureHistoricalSystems(state);
if (['JP','MAN'].includes(side)) return 'AXIS';
if (['US','UK','NL','AU','CN','CCP'].includes(side)) return 'ALLIES';
if (side==='TH') return pair(state,'JP','TH').alignment==='ally'?'AXIS':'NEUTRAL';
if (['DE','IT'].includes(side)) return pair(state,'JP',side).alignment==='ally'?'AXIS':'NEUTRAL';
return 'NEUTRAL';
}
function isAlliedPair(a,b,state=activeState) {
if (!a||!b||a==='NEUTRAL'||b==='NEUTRAL') return false;
if (a===b) return true;
const p=pair(state,a,b);
return ['ally','co_belligerent','puppet','united_front'].includes(p.alignment);
}
function isWarPair(a,b,state=activeState) {
if (!a||!b||a===b||a==='NEUTRAL'||b==='NEUTRAL') return false;
if (state && (state.declaredWars||[]).some(w=>(w.a===a&&w.b===b)||(w.a===b&&w.b===a))) return true;
return Boolean(pair(state,a,b).war);
}
function setPair(state,a,b,patch) { Object.assign(pair(state,a,b),patch);}
function changeRelation(state,partner,delta) {
if (!state.diplomacy) state.diplomacy={};
if (!state.diplomacy[partner]) state.diplomacy[partner]={relation:0};
state.diplomacy[partner].relation=clamp((state.diplomacy[partner].relation||0)+delta,-100,100);
const p=pair(state,state.playerSide||'JP',partner); p.relation=state.diplomacy[partner].relation;
}
function embargoMultiplier(state,partner,resourceKey) {
const h=ensureHistoricalSystems(state), level=h.embargo[partner]||0;
if (level<=0) return 1;
if (level===1) return ['avgas','iron','ironOre'].includes(resourceKey)?0.5:0.85;
if (level===2) return ['iron','ironOre','bauxite','aluminum'].includes(resourceKey)?0.25:resourceKey==='crudeOil'?0.7:0.6;
if (level===3) return 0.12;
return 0;
}
function shippingMultiplier(state,owner,resourceKey) {
const h=ensureHistoricalSystems(state), ship=h.shipping[owner];
if (!ship) return 1;
const tanker=['crudeOil','heavyOil','diesel','avgas'].includes(resourceKey);
const base=tanker?SHIPPING_BASE[owner]?.tanker:SHIPPING_BASE[owner]?.cargo;
if (!base) return 0.25;
const tonnage=tanker?ship.tanker:ship.cargo;
const allocation=ship.allocation?.economy??0.46;
return clamp((tonnage/base)*(allocation/0.46)*(ship.efficiency||1),0.05,1.25);
}
function assignUnitTemplate(unit,base=null) {
if (!unit || unit.templateKey) return unit;
const name=unit.name||'', men=unit.manpower||0;
let key='infantry_division', label='歩兵師団', quality=1, supply=1, artillery=0.75, mobility=0.8;
if (/海兵|陸戦隊/.test(name)) {key='marine';label='海軍陸戦隊';quality=1.08;supply=1.15;artillery=0.65;mobility=0.9;}
else if (/治安|警備|守備/.test(name)||men<3500) {key='garrison';label='治安・守備部隊';quality=0.72;supply=0.65;artillery=0.4;mobility=0.55;}
else if (/独立混成|旅団/.test(name)) {key='independent_brigade';label='独立混成旅団';quality=0.86;supply=0.8;artillery=0.6;mobility=0.75;}
else if (men>=16000) {key='type_a_division';label='甲師団';quality=1.18;supply=1.35;artillery=1.15;mobility=0.9;}
else if (men>=9000) {key='type_b_division';label='乙師団';quality=1.02;supply=1.05;artillery=0.9;mobility=0.82;}
if (unit.owner==='CN' && /第87師|第88師|教導/.test(name)) quality=1.12;
if (unit.owner==='CN' && /宋哲元|韓復榘|晋綏|広東|広西|川軍|陝西|馬家|滇軍/.test(name)) quality*=0.82;
if (unit.owner==='CCP') {quality=0.78;supply=0.55;mobility=1.05;}
unit.templateKey=key; unit.templateLabel=label; unit.templateQuality=quality;
unit.supplyDemandMul=supply; unit.artilleryFill=artillery; unit.mobilityMul=mobility;
unit.experience=unit.experience??Math.round(45+quality*25); unit.establishment=unit.establishment||Math.max(men,Math.min(key==='type_a_division'?19000:key==='type_b_division'?14000:key==='independent_brigade'?7000:key==='garrison'?3500:10000,men*1.25));
return unit;
}
function queueDecision(state,id,logs) {
const h=ensureHistoricalSystems(state);
if (h.decisionsDone[id] || h.pendingDecisions.includes(id)) return;
if ((state.playerSide||'JP')==='JP') { h.pendingDecisions.push(id); logs?.push(`${DECISIONS[id].title}について判断が必要です。`);}
else applyDecision(state,id,true,logs);
}
function applyDecision(state,id,accept,logs=[]) {
const h=ensureHistoricalSystems(state);
h.pendingDecisions=h.pendingDecisions.filter(x=>x!==id);
h.decisionsDone[id]=accept?'accepted':'declined';
if (!accept) { logs.push(`${DECISIONS[id]?.title||id}を見送りました。`); return {ok:true};}
if (id==='wang_regime') {
h.china.wangRegime=true; h.china.guerrillaPressure=Math.max(5,h.china.guerrillaPressure-12);
['US','UK'].forEach(p=>changeRelation(state,p,-12));
logs.push('南京政権が樹立され、占領地統治と資源徴収が改善しました。重慶との和平は遠のきました。');
} else if (id==='northern_indochina') {
h.flags.northernIndochina=true; setPair(state,'JP','FR',{alignment:'vichy',access:true});
['US','UK','NL'].forEach(p=>{h.embargo[p]=Math.max(h.embargo[p]||0,2);changeRelation(state,p,-25);});
const hanoi=(state.bases||[]).find(b=>b.id==='hanoi'); if(hanoi)hanoi.accessOwner='JP';
logs.push('ハノイ周辺の基地使用権を獲得し、仏印援蒋ルートを遮断しました。米英蘭は部分禁輸を強化しました。');
} else if (id==='tripartite') {
setPair(state,'JP','DE',{alignment:'ally'}); setPair(state,'JP','IT',{alignment:'ally'});
['US','UK'].forEach(p=>{h.embargo[p]=Math.max(h.embargo[p]||0,1);changeRelation(state,p,-18);});
logs.push('日独伊三国同盟を締結しました。独伊との連携は強まりましたが、米英関係が悪化しました。');
} else if (id==='soviet_neutrality') {
h.flags.sovietNeutrality=true; logs.push('北方の安全が高まり、南進しやすくなりました。');
} else if (id==='southern_indochina') {
h.flags.southernIndochina=true; setPair(state,'JP','FR',{alignment:'vichy',access:true});
['US','UK','NL','AU'].forEach(p=>{h.embargo[p]=4;changeRelation(state,p,-60);});
const saigon=(state.bases||[]).find(b=>b.id==='saigon'); if(saigon)saigon.accessOwner='JP';
logs.push('サイゴン・カムラン湾の使用権を獲得しました。米英蘭は資産凍結と石油禁輸に踏み切りました。');
} else if (id==='thai_access') {
setPair(state,'JP','TH',{alignment:'ally',access:true});
const bangkok=(state.bases||[]).find(b=>b.id==='bangkok'); if(bangkok)bangkok.accessOwner='JP';
logs.push('タイの通行権と基地使用権を獲得しました。マレー方面作戦が容易になりました。');
}
return {ok:true};
}
function processTimeline(state,date,logs) {
const h=ensureHistoricalSystems(state), y=date.year,m=date.month; if(!h.timelineDone)h.timelineDone={}; const once=(id,fn)=>{if(!h.timelineDone[id]){h.timelineDone[id]=true;fn();}};
const at=(yy,mm)=>y>yy||(y===yy&&m>=mm);
if (at(1937,7)) once('china1937',()=>{ setPair(state,'CN','CCP',{alignment:'united_front'}); setPair(state,'JP','CN',{alignment:'hostile',war:true}); setPair(state,'JP','CCP',{alignment:'hostile',war:true}); h.china.guerrillaPressure=Math.max(h.china.guerrillaPressure,35);});
if (at(1939,9)) { h.europe.ww2=true; setPair(state,'DE','UK',{alignment:'hostile',war:true}); setPair(state,'DE','FR',{alignment:'hostile',war:true});}
if (at(1940,6)) { h.europe.franceFallen=true; setPair(state,'JP','FR',{alignment:'vichy'});}
if (at(1940,3)) queueDecision(state,'wang_regime',logs);
if (at(1940,9)) { queueDecision(state,'northern_indochina',logs); queueDecision(state,'tripartite',logs);}
if (at(1941,4)) queueDecision(state,'soviet_neutrality',logs);
if (at(1941,6)) h.europe.barbarossa=true;
if (at(1941,7)) queueDecision(state,'southern_indochina',logs);
if (at(1941,12)) once('pacific1941',()=>{if(h.flags.southernIndochina){['US','UK','NL','AU'].forEach(p=>setPair(state,'JP',p,{alignment:'hostile',war:true}));queueDecision(state,'thai_access',logs);}});
if (at(1943,9)) once('italy1943',()=>{h.europe.italyArmistice=true;setPair(state,'JP','IT',{alignment:'neutral'});});
if (at(1945,5)) once('germany1945',()=>{h.europe.germanySurrender=true;setPair(state,'JP','DE',{alignment:'neutral'});});
if (at(1945,8)) h.europe.sovietEntry=true;
}
function processShipping(state,logs) {
const h=ensureHistoricalSystems(state);
FACTIONS.forEach((side)=>{
const ship=h.shipping[side]; if(!ship)return;
const enemies=FACTIONS.filter(other=>isWarPair(side,other,state));
const escortShips=(state.fleets||[]).filter(f=>f.owner===side).reduce((a,f)=>a+(f.ships||[]).filter(sh=>!sh.sunk&&['DD','PB','DE','APD'].includes(global.SolomonShips?.SHIP_CLASSES?.[sh.classKey]?.role)).length,0);
const majorWar=enemies.some(x=>['US','UK','NL','AU','DE','IT'].includes(x));
      const threat=majorWar?(side==='JP'?0.0018:0.0009):enemies.length?0.00035:0.00008;
const escortFactor=clamp(1-escortShips/180,0.45,1);
const militaryExposure=0.65+(ship.allocation?.military||0.34);
const lossRate=threat*escortFactor*militaryExposure;
const cargoLoss=Math.round(ship.cargo*lossRate), tankerLoss=Math.round(ship.tanker*lossRate*1.15);
ship.cargo=Math.max(0,ship.cargo-cargoLoss); ship.tanker=Math.max(0,ship.tanker-tankerLoss);
ship.losses=(ship.losses||0)+cargoLoss+tankerLoss;
ship.efficiency=clamp(1-(enemies.length?0.18:0.03)-Math.max(0,0.45-(ship.allocation?.economy||0.46))*0.35,0.45,1);
const build=(state.bases||[]).filter(b=>b.owner===side).reduce((a,b)=>a+(b.industry?.civilianFactory||0),0);
ship.cargo=Math.min((SHIPPING_BASE[side]?.cargo||1000000)*1.35,ship.cargo+Math.round(build*260*(h.mobilization[side]?.steelAllocation?.merchant||0.16)));
ship.tanker=Math.min((SHIPPING_BASE[side]?.tanker||200000)*1.5,ship.tanker+Math.round(build*55*(h.mobilization[side]?.steelAllocation?.merchant||0.16)));
if (side===(state.playerSide||'JP') && enemies.length && (state.currentTurn%10===0)) {
logs.push(`商船船腹 貨物${Math.round(ship.cargo/10000)}万トン／タンカー${Math.round(ship.tanker/10000)}万トン、輸送効率${Math.round(ship.efficiency*100)}%。護衛不足は輸入と前線補給を圧迫しています。`);
}
});
}
function processMobilization(state) {
const h=ensureHistoricalSystems(state), year=state.eraYear||1935;
FACTIONS.forEach((side)=>{
const mob=h.mobilization[side]; if(!mob)return;
const atWar=FACTIONS.some(other=>isWarPair(side,other,state));
mob.level=year>=1944&&atWar?3:year>=1941&&atWar?2:year>=1937&&atWar?1:0;
mob.fatigue=clamp((mob.fatigue||0)+(mob.level>=3?0.45:mob.level===2?0.16:-0.08),0,60);
const trainingBase=side==='JP'?55:side==='US'?220:side==='UK'?150:45;
const fuelFactor=side==='JP'&&year>=1944?0.45:1;
mob.aircrew=Math.min((MOBILIZATION_BASE[side]?.aircrew||5000)*4,(mob.aircrew||0)+Math.round(trainingBase*(0.7+mob.level*0.35)*fuelFactor));
mob.aircrewQuality=clamp((mob.aircrewQuality||60)+(side==='JP'&&year>=1943?-0.22:0.04),25,95);
mob.manpower=Math.min((MOBILIZATION_BASE[side]?.manpower||1000000)*1.8,Math.max(0,(mob.manpower||0)+Math.round((MOBILIZATION_BASE[side]?.manpower||1000000)*0.00035)));
mob.skilled=Math.min((MOBILIZATION_BASE[side]?.skilled||200000)*1.6,Math.max(0,(mob.skilled||0)+Math.round((MOBILIZATION_BASE[side]?.skilled||200000)*0.00025)));
});
}
function processChina(state,logs) {
const h=ensureHistoricalSystems(state);
if ((state.eraYear||1935)<1937) return;
h.china.guerrillaPressure=clamp(h.china.guerrillaPressure+(h.china.wangRegime?-0.03:0.06),5,90);
(state.bases||[]).forEach((base)=>{
const inChina=['beiping','shanghai','nanjing','wuhan','guangzhou','xuzhou','jinan','taiyuan','shijiazhuang','zhengzhou','luoyang','datong','chengdu','chongqing','kunming','xian','lanzhou','changsha','nanchang','hangzhou','nanning','guiyang','guilin','liuzhou','shantou','yanan'].includes(base.id);
if (!inChina) return;
const garrison=(base.groundUnits||[]).filter(u=>u.owner===base.owner).reduce((a,u)=>a+(u.manpower||0),0);
if (base.owner==='JP') {
base.security=clamp((base.security??45)+(garrison>=8000?0.7:garrison>=3000?0.25:-0.55)+(h.china.wangRegime?0.25:0)+(h.railStock?.JP?.priority==='military'?-0.04:h.railStock?.JP?.priority==='civilian'?0.03:0)-h.china.guerrillaPressure/180,5,95);
base.occupationResistance=clamp(100-base.security,5,95);
if (base.security<35) {
base.ammo=Math.max(0,(base.ammo||0)-18); base.food=Math.max(0,(base.food||0)-24);
if (rngRandom()<0.08) {
const keys=Object.keys(base.industry||{}).filter(k=>(base.industry[k]||0)>0);
if(keys.length){const k=keys[Math.floor(rngRandom()*keys.length)];base.industryDamage=base.industryDamage||{};base.industryDamage[k]=Math.min(base.industry[k],(base.industryDamage[k]||0)+1);}
if ((state.playerSide||'JP')==='JP') logs.push(`${base.short}周辺で遊撃活動が活発化し、補給線と産業施設に被害が出ました。治安度${Math.round(base.security)}。`);
}
}
} else {
base.security=clamp((base.security??70)+0.15,20,95); base.occupationResistance=0;
}
});
}
function productionMultiplier(state,owner,kind='industry') {
const h=ensureHistoricalSystems(state), mob=h.mobilization[owner];
if(!mob)return 1;
const levelMul=[0.72,0.9,1.08,1.16][mob.level||0];
const fatigueMul=1-(mob.fatigue||0)/220;
const steel=mob.steelAllocation||{};
const kindMul=kind==='naval'?0.65+(steel.naval||0.28)*1.4:kind==='aircraft'?0.7+(steel.aircraft||0.16)*1.8:kind==='army'?0.7+(steel.army||0.18)*1.6:1;
const railPriority=h.railStock?.[owner]?.priority;const railMul=railPriority==='civilian'?1.08:railPriority==='military'?0.94:0.98;return clamp(levelMul*fatigueMul*kindMul*railMul,0.35,1.45);
}
function shipyardSlots(base,role) {
const port=base?.portLv||0;
if (!base?.isDockyard||port<4)return 0;
if (['BB','CV'].includes(role)) return port>=5?2:1;
if (['CA','CL','CVL','CS'].includes(role)) return 2;
return 4;
}
function canStartShipConstruction(state,base,classKey) {
ensureHistoricalSystems(state);
const role=global.SolomonShips?.SHIP_CLASSES?.[classKey]?.role||'DD';
const slots=shipyardSlots(base,role);
const used=(state.buildQueue||[]).filter(q=>q.baseId===base.id).filter(q=>{
const r=global.SolomonShips?.SHIP_CLASSES?.[q.classKey]?.role||'DD';
return (['BB','CV'].includes(role)&&['BB','CV'].includes(r))||(!['BB','CV'].includes(role)&&!['BB','CV'].includes(r));
}).length;
if (used>=slots) return {ok:false,reason:`${base.short}の${['BB','CV'].includes(role)?'大型':'中小型'}船台（最大${slots}隻同時）が満杯です。商船・護衛艦建造との競合を避けるため起工できません。`};
const mob=state.historical.mobilization[base.owner];
const crewNeed=['BB','CV'].includes(role)?1800:['CA','CL'].includes(role)?800:350;
if ((mob?.navalCrew||0)<crewNeed) return {ok:false,reason:`艦艇乗員が不足しています（必要${crewNeed}名）。`};
return {ok:true,crewNeed,slots,used};
}
function consumeShipConstruction(state,base,classKey) {
const check=canStartShipConstruction(state,base,classKey);
if(check.ok) state.historical.mobilization[base.owner].navalCrew-=check.crewNeed;
return check;
}
function startBaseExpansion(state,base,kind) {
const h=ensureHistoricalSystems(state);
if (!base || !['port','airfield'].includes(kind)) return {ok:false,reason:'拡張対象がありません。'};
if(kind==='port'&&(base.isPort===false||base.canLand===false))return{ok:false,reason:'内陸拠点では港湾拡張できません。'}; if(kind==='airfield'&&base.airType&&base.airType!=='airfield')return{ok:false,reason:'水上機基地では滑走路拡張できません。'}; const cur=kind==='port'?(base.portLv||0):(base.airbaseLv||0);
const max=kind==='port'?5:(base.maxAirbaseLv||5);
if (cur>=max) return {ok:false,reason:`${base.short}の${kind==='port'?'港湾':'飛行場'}は最大Lv${max}です。`};
if (!Array.isArray(state.facilityQueue)) state.facilityQueue=[];
if (state.facilityQueue.some(q=>q.baseId===base.id&&q.kind==='baseExpansion'&&q.expansionKind===kind)) return {ok:false,reason:'同じ拡張工事が進行中です。'};
const engineers=(base.groundUnits||[]).filter(u=>u.owner===base.owner&&!u.marching&&(u.category==='engineer'||u.templateKey==='garrison')).reduce((a,u)=>a+(u.manpower||0),0);
const heavy=(base.groundUnits||[]).filter(u=>u.owner===base.owner&&!u.marching).reduce((a,u)=>a+(u.equipment?.bulldozer||0)+(u.equipment?.grader||0),0);
if (cur>=2 && engineers<500) return {ok:false,reason:'大規模拡張には工兵・設営部隊500名以上を現地へ輸送する必要があります。'};
const needCement=180+cur*140, needIron=120+cur*100;
if ((base.cement||0)<needCement||(base.iron||0)<needIron) return {ok:false,reason:`建設資材不足（セメント${needCement}・鉄鋼${needIron}）。`};
base.cement-=needCement; base.iron-=needIron;
const seabees=base.owner==='US'&&(state.eraYear||1935)>=1942?1.45:1;
const days=Math.max(45,Math.round((150+cur*90)/(seabees*(1+Math.min(0.6,engineers/4000)+Math.min(0.4,heavy/30)))));
const job={id:`baseexp_${Date.now()}_${Math.floor(rngRandom()*9999)}`,kind:'baseExpansion',expansionKind:kind,baseId:base.id,baseShort:base.short,owner:base.owner,
label:`${kind==='port'?'港湾':'飛行場'} Lv.${cur+1}`,targetLv:cur+1,daysLeft:days,totalDays:days,cost:{cement:needCement,iron:needIron}};
state.facilityQueue.push(job);
return {ok:true,job};
}
function completeBaseExpansion(state,job,base,logs,playerSide) {
if (job.expansionKind==='port') { base.portLv=Math.min(5,(base.portLv||0)+1); base.beachThroughput=Math.round(650+base.portLv*260);}
else { base.airbaseLv=Math.min(base.maxAirbaseLv||5,(base.airbaseLv||0)+1); base.runwayLength=(base.airbaseLv||0)*450;}
if (base.owner===playerSide) logs.push(`${base.short}の${job.label}が完成しました。`);
}
function landingPreparationFactor(fleet,base) {
const prep=fleet?.amphibPrep?.baseId===base?.id?(fleet.amphibPrep.points||0):0;
return {points:prep,defenseMul:clamp(1-prep*0.09,0.45,1),liftMul:clamp(0.78+prep*0.07,0.78,1.25),throughput:Math.round((base?.beachThroughput||900)*(0.75+prep*0.08))};
}
function recordLandingPreparation(fleet,base,points=1) {
if(!fleet||!base)return;
if(fleet.amphibPrep?.baseId!==base.id)fleet.amphibPrep={baseId:base.id,points:0};
fleet.amphibPrep.points=clamp((fleet.amphibPrep.points||0)+points,0,5);
}
function adjustAllocation(state,side,kind,key,delta){const h=ensureHistoricalSystems(state);const target=kind==='shipping'?h.shipping[side]?.allocation:h.mobilization[side]?.steelAllocation;if(!target||target[key]==null)return{ok:false,reason:'配分項目がありません。'};const next=clamp(target[key]+delta,0.03,0.75),actual=next-target[key];const others=Object.keys(target).filter(k=>k!==key),otherTotal=others.reduce((a,k)=>a+target[k],0);if(otherTotal-actual<others.length*0.03)return{ok:false,reason:'他項目の最低配分を下回ります。'};target[key]=next;others.forEach(k=>{target[k]=Math.max(0.03,target[k]-actual*(target[k]/otherTotal));});const total=Object.values(target).reduce((a,v)=>a+v,0);Object.keys(target).forEach(k=>target[k]/=total);return{ok:true,allocation:{...target}};}
function airReadiness(state,owner,aircraftCount=0){const h=ensureHistoricalSystems(state||activeState),mob=h?.mobilization?.[owner];if(!mob)return 1;const crewRatio=aircraftCount>0?clamp(mob.aircrew/Math.max(1,aircraftCount*1.4),0.35,1.15):1;const quality=0.55+(mob.aircrewQuality||60)/130;const maintenance=clamp(0.72+(mob.skilled/Math.max(1,(MOBILIZATION_BASE[owner]?.skilled||500000)))*0.3,0.65,1.05);return clamp(crewRatio*quality*maintenance,0.3,1.12);}
function processGroundReplenishment(state,logs){const h=ensureHistoricalSystems(state);(state.bases||[]).forEach(base=>{(base.groundUnits||[]).forEach(unit=>{assignUnitTemplate(unit,base);if(unit.owner!==base.owner||unit.marching)return;const target=unit.establishment||unit.manpower||0; if((base.food||0)<=0||base.groundBattle?.active)return;if((unit.manpower||0)>=target*0.92)return;const mob=h.mobilization[unit.owner];if(!mob||mob.manpower<500)return;const add=Math.min(450,Math.round(target*0.035),mob.manpower);unit.manpower+=add;mob.manpower-=add;unit.orgPct=clamp((unit.orgPct??80)-2,20,100);unit.experience=clamp((unit.experience||60)-0.4,20,100);});});}
const OBJECTIVES=[
{id:'north_china_1937',year:1937,month:12,title:'華北の確保',desc:'北平・天津を確保する',ids:['beiping'],need:1,bonus:80},
{id:'southern_resources_1941',year:1941,month:12,title:'南方資源圏の確保',desc:'バタビア・シンガポール・マニラのうち2拠点以上',ids:['batavia','singapore','manila'],need:2,bonus:160},
{id:'defense_perimeter_1942',year:1942,month:12,title:'防衛圏の形成',desc:'ラバウル・ポートモレスビー・ミッドウェーのうち2拠点以上',ids:['rabaul','port_moresby','midway'],need:2,bonus:140},
{id:'inner_pacific_1944',year:1944,month:12,title:'内南洋の保持',desc:'サイパン・硫黄島・那覇のうち2拠点以上を保持',ids:['saipan','iwo_jima','naha'],need:2,bonus:140},
{id:'homeland_1945',year:1945,month:12,title:'本土防衛',desc:'京浜・大阪・呉・横須賀をすべて保持',ids:['tokyo','osaka','kure','yokosuka'],need:4,bonus:180}];
function strategicScore(state,side='JP'){const h=ensureHistoricalSystems(state);const owned=(state.bases||[]).filter(b=>b.owner===side);const baseScore=owned.reduce((a,b)=>a+({1:10,2:4,3:1}[b.tier]||1)+Object.values(b.industry||{}).reduce((x,v)=>x+(v||0),0)*2,0);const ships=(state.fleets||[]).filter(f=>f.owner===side).reduce((a,f)=>a+(f.ships||[]).filter(sh=>!sh.sunk).length,0);const aircraft=owned.reduce((a,b)=>a+Object.values(b.airUnits||{}).reduce((x,v)=>x+(v||0),0),0);const ground=owned.reduce((a,b)=>a+(b.groundUnits||[]).filter(u=>u.owner===side).reduce((x,u)=>x+(u.manpower||0),0),0);const reserves=['crudeOil','ironOre','bauxite'].reduce((a,k)=>a+owned.reduce((x,b)=>x+(b[k]||0),0),0);const diplomacy=Object.values(state.diplomacy||{}).reduce((a,d)=>a+Math.max(0,d.relation||0),0);const shipping=h.shipping[side];const objectiveBonus=Object.values(h.objectives||{}).filter(o=>o.achieved).reduce((a,o)=>a+(o.bonus||0),0);const parts={bases:Math.round(baseScore),military:Math.round(ships*8+aircraft*0.35+ground/2500),reserves:Math.round(Math.min(220,reserves/900)),diplomacy:Math.round(diplomacy*0.6),shipping:Math.round(((shipping?.cargo||0)+(shipping?.tanker||0))/90000),objectives:objectiveBonus};return{total:Object.values(parts).reduce((a,v)=>a+v,0),parts,owned:owned.length,ships,aircraft,ground};}
function objectiveStatus(state){const h=ensureHistoricalSystems(state);if(!h.objectives)h.objectives={};return OBJECTIVES.map(o=>{const held=o.ids.filter(id=>(state.bases||[]).find(b=>b.id===id)?.owner===(state.playerSide||'JP')).length;const rec=h.objectives[o.id]||{};return{...o,held,achieved:Boolean(rec.achieved),expired:Boolean(rec.expired)};});}
function processObjectives(state,date,logs){const h=ensureHistoricalSystems(state);if(!h.objectives)h.objectives={};OBJECTIVES.forEach(o=>{if(h.objectives[o.id])return;const due=date.year>o.year||(date.year===o.year&&date.month>=o.month);if(!due)return;const held=o.ids.filter(id=>(state.bases||[]).find(b=>b.id===id)?.owner===(state.playerSide||'JP')).length;const achieved=held>=o.need;h.objectives[o.id]={achieved,expired:!achieved,bonus:achieved?o.bonus:0,held};logs.push(achieved?`【中間目標達成】${o.title}（${o.desc}）を達成しました。戦略スコア+${o.bonus}。`:`【中間目標未達成】${o.title}（${o.desc}）は${held}/${o.need}拠点でした。`);});
 const homeland=['tokyo','osaka','kure','yokosuka','nagoya','sasebo'];const heldHomeland=homeland.filter(id=>(state.bases||[]).find(b=>b.id===id)?.owner===(state.playerSide||'JP')).length;
 if(!h.finalJudgment&&!h.continueAfterJudgment&&(date.year>=1949||heldHomeland<=2)){const score=strategicScore(state,state.playerSide||'JP');const southern=['batavia','singapore','manila'].filter(id=>(state.bases||[]).find(b=>b.id===id)?.owner===(state.playerSide||'JP')).length;let result='敗北',detail='本土主要拠点の過半を喪失しました。';if(date.year>=1949&&heldHomeland>=5&&southern>=2){result='大勝利';detail='南方資源圏と本土を保持したまま1948年末へ到達し、講和に持ち込みました。';}else if(date.year>=1949&&heldHomeland>=5){result='勝利';detail='本土を保持したまま1948年末へ到達しました。';}else if(date.year>=1949&&heldHomeland>=3){result='引き分け';detail='本土は保持しましたが、本土外の勢力圏を大きく失いました。';}h.finalJudgment={result,detail,score:score.total,year:date.year,month:date.month};logs.push(`【最終判定】${result}（戦略スコア${score.total}）${detail}このままサンドボックスとして続けることもできます。`);}}
function railCapacityFactor(state,side){const h=ensureHistoricalSystems(state),rs=h.railStock?.[side],base=RAIL_STOCK_BASE[side];if(!rs||!base)return 1;const vehicle=Math.sqrt(clamp(rs.locomotives/base.locomotives,0,1.6)*clamp(rs.wagons/base.wagons,0,1.6));const coalFactor=clamp(0.55+0.45*(rs.coal/base.coal),0.45,1.05);const priorityMul=rs.priority==='military'?1.18:rs.priority==='civilian'?0.82:1.0;return clamp(vehicle*coalFactor*priorityMul,0.35,1.25);}
function effectiveRailCapacity(state,route,owner){if(!route)return 0;const def=typeof route==='string'?(global.SolomonStrategicWorld?.STRATEGIC_RAILWAYS||[]).find(r=>r.id===route):route;if(!def)return 0;const cond=railwayCondition(state,def.id||def.railwayId);if(cond<=0)return 0;const condMul=cond<50?0.5:0.65+0.35*(cond/100);return Math.max(0,Math.round((def.capacity||550)*condMul*railCapacityFactor(state,owner||state?.playerSide||'JP')));}
function railUsageForTurn(state,turn){const h=ensureHistoricalSystems(state);if(!h.railUsage||h.railUsage.turn!==turn)h.railUsage={turn,routes:{}};return h.railUsage;}
function reserveRailCapacity(state,railwayId,amount,owner,turn){if(!railwayId||amount<=0)return Math.max(0,amount||0);const useTurn=turn??(state.currentTurn||1);const usage=railUsageForTurn(state,useTurn);const cap=effectiveRailCapacity(state,railwayId,owner);const rec=usage.routes[railwayId]||(usage.routes[railwayId]={used:0,capacity:cap});rec.capacity=cap;const granted=Math.max(0,Math.min(amount,cap-rec.used));rec.used+=granted;return granted;}
function railRemainingCapacity(state,railwayId,owner,turn){const cap=effectiveRailCapacity(state,railwayId,owner);const usage=state.historical?.railUsage;const used=usage&&usage.turn===(turn??(state.currentTurn||1))?(usage.routes?.[railwayId]?.used||0):0;return Math.max(0,cap-used);}
function railUsageInfo(state,railwayId,owner){const cap=effectiveRailCapacity(state,railwayId,owner);const usage=state.historical?.railUsage;const rec=usage?.routes?.[railwayId];return{capacity:cap,used:rec?.used||0,ratio:cap>0?(rec?.used||0)/cap:0,turn:usage?.turn||null};}
function railCongestionFactor(state,route,demand,owner){const cap=effectiveRailCapacity(state,route,owner);if(cap<=0)return 2;const remaining=railRemainingCapacity(state,route.railwayId||route.id,owner,(state.currentTurn||1)+1);const effective=Math.max(1,remaining);return demand<=effective?1:1+Math.min(1.5,(demand-effective)/effective);}
function setRailPriority(state,side,priority){const h=ensureHistoricalSystems(state);if(!h.railStock[side]||!['military','civilian','coal'].includes(priority))return{ok:false,reason:'鉄道優先の指定が不正です。'};h.railStock[side].priority=priority;return{ok:true,priority};}
function processRailStock(state,logs){const h=ensureHistoricalSystems(state);FACTIONS.forEach(side=>{const rs=h.railStock[side],base=RAIL_STOCK_BASE[side];if(!rs||!base)return;const owned=(state.bases||[]).filter(b=>b.owner===side);const civilian=owned.reduce((a,b)=>a+(b.industry?.civilianFactory||0),0);const mines=owned.reduce((a,b)=>a+(b.industry?.ironMine||0),0);const steel=h.mobilization[side]?.steelAllocation||{};const buildMul=0.6+((steel.army||0.18)+(steel.civilian||0.14))*1.4;const atWar=FACTIONS.some(o=>isWarPair(side,o,state));const wear=atWar?0.0012:0.00045;rs.locomotives=clamp(rs.locomotives+Math.round(civilian*0.55*buildMul)-Math.round(rs.locomotives*wear),0,base.locomotives*1.6);rs.wagons=clamp(rs.wagons+Math.round(civilian*14*buildMul)-Math.round(rs.wagons*wear),0,base.wagons*1.6);const coalSupply=(civilian*18+mines*90+base.coal*0.035)*(rs.priority==='coal'?1.35:rs.priority==='military'?0.88:1);const coalUse=base.coal*0.055*(rs.locomotives/base.locomotives)*(rs.priority==='military'?1.12:rs.priority==='coal'?0.9:1);rs.coal=clamp(rs.coal+coalSupply-coalUse,0,base.coal*1.6);if(side===(state.playerSide||'JP')&&rs.coal<base.coal*0.25&&(state.currentTurn%10===0))logs.push(`【石炭不足】鉄道用石炭備蓄が低下し、輸送容量が圧迫されています（備蓄${Math.round(rs.coal)}）。`);});}
function ensureRailways(state){const h=ensureHistoricalSystems(state);if(!h.railways||typeof h.railways!=='object')h.railways={};const defs=global.SolomonStrategicWorld?.STRATEGIC_RAILWAYS||[];defs.forEach(rw=>{if(!h.railways[rw.id]||typeof h.railways[rw.id]!=='object')h.railways[rw.id]={condition:100};h.railways[rw.id].condition=clamp(Number.isFinite(h.railways[rw.id].condition)?h.railways[rw.id].condition:100,0,100);});
const byPair=new Map();defs.forEach(rw=>{byPair.set(`${rw.from}|${rw.to}`,rw);byPair.set(`${rw.to}|${rw.from}`,rw);});
(state.bases||[]).forEach(base=>(base.landRoutes||[]).forEach(lr=>{const rw=byPair.get(`${base.id}|${lr.to}`);if(rw){lr.railwayId=rw.id;lr.chokepoint=rw.chokepoint;lr.capacity=rw.capacity;if(!lr.name)lr.name=rw.name;if(lr.openedYear==null)lr.openedYear=rw.openedYear||0;}}));
return h.railways;}
function railwayCondition(state,id){if(!id)return 100;return ensureRailways(state)[id]?.condition??100;}
function demolishRailway(state,baseId,railwayId){const base=(state.bases||[]).find(b=>b.id===baseId);if(!base)return{ok:false,reason:'拠点が見つかりません。'};const route=(base.landRoutes||[]).find(lr=>lr.railwayId===railwayId);if(!route?.chokepoint)return{ok:false,reason:'破壊できる要衝区間ではありません。'};const can=(base.groundUnits||[]).some(u=>u.owner===base.owner&&!u.marching&&(u.category==='engineer'||global.SolomonGround?.getUnitBranchProfile?.(u)?.hasArtillery||global.SolomonGround?.getUnitBranchProfile?.(u)?.dominantBranch==='heavyMachinery'));if(!can)return{ok:false,reason:'橋梁破壊には工兵または砲兵が必要です。'};ensureRailways(state)[railwayId].condition=0;return{ok:true,summary:`${route.name}の要衝を破壊し、不通にしました。`};}
function processRailways(state,logs){const railways=ensureRailways(state),defs=global.SolomonStrategicWorld?.STRATEGIC_RAILWAYS||[];[...defs].sort((a,b)=>(b.id===state.historical?.railwayRepairPriority)-(a.id===state.historical?.railwayRepairPriority)).forEach(rw=>{const rec=railways[rw.id];if(!rec)return;const ends=[rw.from,rw.to].map(id=>(state.bases||[]).find(b=>b.id===id)).filter(Boolean);const lowSec=ends.some(b=>b.owner==='JP'&&(b.security??70)<40);if(lowSec&&rec.condition>0&&rngRandom()<0.08){rec.condition=Math.max(0,rec.condition-18);logs.push(`【鉄道破壊工作】${rw.name}が遊撃隊に破壊され、状態${Math.round(rec.condition)}になりました。`);}
if(rec.condition<100){const repairBase=ends.find(b=>(b.groundUnits||[]).some(u=>u.owner===b.owner&&!u.marching&&u.category==='engineer'&&(u.manpower||0)>=500));if(repairBase&&(repairBase.cement||0)>=10&&(repairBase.iron||0)>=5){repairBase.cement-=10;repairBase.iron-=5;const before=rec.condition;rec.condition=Math.min(100,rec.condition+(rw.id===state.historical?.railwayRepairPriority?22:14));if(before<50&&rec.condition>=50)logs.push(`【鉄道復旧】${rw.name}が再開しました（状態${Math.round(rec.condition)}）。`);}}});}
function setRailwayRepairPriority(state,railwayId){ensureRailways(state);state.historical.railwayRepairPriority=railwayId||null;return{ok:true,railwayId:state.historical.railwayRepairPriority};}
function damageRailwaysByBombardment(state,base,power,scale=1){const railways=ensureRailways(state);let worst=null;(base.landRoutes||[]).forEach(lr=>{if(!lr.railwayId||!railways[lr.railwayId])return;const dmg=Math.min(9,Math.max(1,(power/90)*(lr.chokepoint?1.8:1)*scale));const rec=railways[lr.railwayId];rec.condition=clamp(rec.condition-dmg,0,100);if(!worst||rec.condition<worst.condition)worst={name:lr.name,condition:rec.condition};});return worst?`鉄道損傷（最低状態${Math.round(worst.condition)}）`:'';}
function processHistoricalSystems(state,date,logs=[]) {
const h=ensureHistoricalSystems(state);
processTimeline(state,date,logs);
processShipping(state,logs);
processMobilization(state);
processChina(state,logs);
processRailStock(state,logs);
processRailways(state,logs);
    processGroundReplenishment(state,logs);
processObjectives(state,date,logs);
return h;
}
function summary(state,side) {
const h=ensureHistoricalSystems(state), ship=h.shipping[side], mob=h.mobilization[side];
return {shipping:ship,mobilization:mob,railStock:h.railStock?.[side],railCapacityFactor:railCapacityFactor(state,side),embargo:{...h.embargo},china:h.china,europe:h.europe,
alignment:Object.fromEntries(FACTIONS.filter(x=>x!==side).map(x=>[x,pair(state,side,x).alignment]))};
}

global.SolomonHistorical={ensureHistoricalSystems,hasActiveState:()=>Boolean(activeState),getAllianceKey,isAlliedPair,isWarPair,pair,embargoMultiplier,shippingMultiplier,
assignUnitTemplate,applyDecision,DECISIONS,processHistoricalSystems,productionMultiplier,canStartShipConstruction,consumeShipConstruction,
startBaseExpansion,completeBaseExpansion,landingPreparationFactor,recordLandingPreparation,summary,adjustAllocation,airReadiness,strategicScore,objectiveStatus,OBJECTIVES,railwayCondition,demolishRailway,ensureRailways,setRailwayRepairPriority,damageRailwaysByBombardment,railCapacityFactor,effectiveRailCapacity,reserveRailCapacity,railRemainingCapacity,railUsageInfo,railCongestionFactor,setRailPriority,RAIL_STOCK_BASE};
})(window);
