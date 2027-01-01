// 海上航路探索: Natural Earth海岸線ポリゴン上で陸地を避けるウェイポイントを生成する
// 構成: 海峡ゲート経路（Dijkstra、ゲート間辺はキャッシュ）＋沿岸グリッドA*（フォールバック）
// 港湾拠点の座標は市街地＝陸上判定になることが多いため、端点から最寄り海面までの距離分は
// 陸上区間として数えない（河川港は河口ゲートまでの直線を河川航行として許容する）。
(function(global){
  // グリッド範囲は戦略マップ投影範囲と一致させる（2026-12-25 東252°E・北65°N、
  // 2027-01-01 デンバー・エルパソ追加で東257°Eへ拡張。豪州南岸・タスマニア・
  // NZ南島回り航路のため南緯46度まで）。陸地判定自体は全球海岸線のため範囲外でも
  // 正しいが、沿岸グリッドA*はこの範囲内だけを探索する。
  const STEP=0.5, MIN_LAT=-46, MAX_LAT=65, MIN_LON=66, MAX_LON=257;
  // [-30,330) に正規化（米西海岸・ハワイは180超）。よくある範囲では剰余を省くが、
  // 浮動小数の演算順・結果は剰余版と完全一致させる（(lon+30)-30 は lon 自体と1ulpずれる場合がある）
  const normLon=(lon)=>{
    if(lon>=-30&&lon<330)return (lon+30)-30;
    if(lon>=330&&lon<690)return (lon+30)-360-30;
    if(lon>-390&&lon<-30)return (lon+30)+360-30;
    let x=(lon+30)%360;if(x<0)x+=360;return x-30;
  };
  const dLonOf=(a,b)=>{let d=normLon(b)-normLon(a);if(d>180)d-=360;if(d<-180)d+=360;return d;};
  const distOf=(a,b)=>Math.hypot(b[0]-a[0],dLonOf(a[1],b[1]));
  const routeCache=new Map();
  // キャッシュ上限では全消去せず古い順に間引く（正本: game/constants.js。
  // 単体読込時は全消去へフォールバック）
  const trimCache=(cache,limit)=>{
    if(global.SolomonConstants?.trimCache)global.SolomonConstants.trimCache(cache,limit);
    else if(cache.size>limit)cache.clear();
  };

  // --- 陸地判定: 全リング走査は重い（ユーラシア大陸リングだけで約4,000辺）ため、
  // 辺を緯度帯（1/32度）へ登録し、判定点の帯にある辺だけ偶奇判定する。
  // 帯幅を変えても、判定緯度をまたぐ辺は必ずその帯へ登録されるため偶奇結果は不変。
  // 辺データは型付き配列へ [x1,y1,y2,dx,dy,xmax] の順で詰める（dx/dy は従来式の
  // 減算を事前計算したもので、交点計算の演算順・結果は従来と完全一致する） ---
  const BAND=0.03125, NBAND=Math.ceil(180/BAND);
  let bands=null, parity=null, stamp=null, touchedBuf=null, curStamp=0, holeStart=Infinity;
  function ensureBands(){
    if(bands)return bands;
    const coast=global.SolomonCoastline||[];
    const holes=global.SolomonCoastlineHoles||[]; // 穴（カスピ海）: 外環内でも海として差し引く
    const allRings=holes.length?coast.concat(holes):coast;
    // 1周目で帯ごとの辺数を数え、型付き配列を確保してから2周目で詰める
    const counts=new Int32Array(NBAND);
    const eachEdge=(fn)=>{
      allRings.forEach((flat,ring)=>{
        const n=flat.length/2;if(n<3)return;
        for(let i=0;i<n;i++){
          const j=(i+1)%n;
          const y1=flat[2*i],x1=normLon(flat[2*i+1]),y2=flat[2*j],x2=normLon(flat[2*j+1]);
          if(y1===y2)continue; // 水平辺はレイキャスティングで数えられない
          const lo=Math.max(0,Math.floor((Math.min(y1,y2)+90)/BAND));
          const hi=Math.min(NBAND-1,Math.floor((Math.max(y1,y2)+90)/BAND));
          fn(x1,y1,x2,y2,ring,lo,hi);
        }
      });
    };
    eachEdge((x1,y1,x2,y2,ring,lo,hi)=>{for(let b=lo;b<=hi;b++)counts[b]++;});
    bands=Array.from(counts,(c)=>({d:new Float64Array(c*6),ring:new Int32Array(c),n:c}));
    const cursor=new Int32Array(NBAND);
    eachEdge((x1,y1,x2,y2,ring,lo,hi)=>{
      for(let b=lo;b<=hi;b++){
        const band=bands[b],k=cursor[b]++,o=k*6;
        band.d[o]=x1;band.d[o+1]=y1;band.d[o+2]=y2;
        band.d[o+3]=x2-x1;band.d[o+4]=y2-y1;band.d[o+5]=Math.max(x1,x2);
        band.ring[k]=ring;
      }
    });
    // 帯内を xmax 降順に並べ替える。判定点より西で終わる辺は交点も西で
    // 数えられないため、その位置で走査を打ち切れる（偶奇は順序不問で結果不変。
    // 2026-12-25 軽量化: 経度バケットの代わりに帯内ソートで西側辺を一括除外）
    bands.forEach((band)=>{
      if(band.n<2)return;
      const order=Array.from({length:band.n},(_,k)=>k)
        .sort((a,b)=>band.d[b*6+5]-band.d[a*6+5]);
      const d2=new Float64Array(band.d.length),ring2=new Int32Array(band.n);
      order.forEach((k,i)=>{d2.set(band.d.subarray(k*6,k*6+6),i*6);ring2[i]=band.ring[k];});
      band.d=d2;band.ring=ring2;
    });
    parity=new Uint8Array(allRings.length);stamp=new Int32Array(allRings.length);
    touchedBuf=new Int32Array(allRings.length); holeStart=coast.length;
    return bands;
  }
  function isLand(lat,lon){
    if(lat<-90||lat>90)return false;
    lon=normLon(lon);
    const band=ensureBands()[Math.min(NBAND-1,Math.max(0,Math.floor((lat+90)/BAND)))];
    if(curStamp>=2147483646){stamp.fill(0);curStamp=0;} // スタンプ溢れ防止（結果不変）
    curStamp++;let touched=0;
    const d=band.d,ringOf=band.ring,n=band.n,lonWest=lon-1e-9;
    for(let k=0;k<n;k++){
      const o=k*6;
      // 辺全体が判定点より西（交点も西）なら数えられない。1e-9 の余裕は交点計算の
      // 丸め誤差（最大でも1e-12程度）より大きく、境界付近の辺は従来どおり計算する。
      // 帯内は xmax 降順のため、ここで以降全て西側と分かり打ち切れる
      if(d[o+5]<lonWest)break;
      if(((d[o+1]>lat)!==(d[o+2]>lat))&&(lon<d[o+3]*(lat-d[o+1])/d[o+4]+d[o])){
        const ring=ringOf[k];
        if(stamp[ring]!==curStamp){stamp[ring]=curStamp;parity[ring]=0;touchedBuf[touched++]=ring;}
        parity[ring]^=1;
      }
    }
    let onLand=false;
    for(let i=0;i<touched;i++){
      if(!parity[touchedBuf[i]])continue;
      if(touchedBuf[i]>=holeStart)return false; // 穴の中は海
      onLand=true;
    }
    return onLand;
  }

  // 線分上の陸地区間を測る。exclA/exclB は両端から除外する距離（度、港の陸上分）。
  // crossOnly=true なら crosses の真偽だけを返し、最初の陸上サンプルで打ち切る
  // （サンプル位置・除外判定は通常版と同一なので真偽は変わらない）。
  // abortRun/abortLandLen を超えた時点で打ち切る場合は、呼び出し側が「閾値を超えた」
  // ことだけを使う前提で、maxRun/landLen は途中までの値を返す。
  function segmentLand(a,b,exclA=0,exclB=0,step=0.08,crossOnly=false,abortRun=Infinity,abortLandLen=Infinity){
    const dLat=b[0]-a[0],dl=dLonOf(a[1],b[1]),len=Math.hypot(dLat,dl);
    if(len<1e-9)return crossOnly?false:{crosses:false,maxRun:0,landLen:0,worst:null,len};
    const steps=Math.max(2,Math.ceil(len/step)),lon0=normLon(a[1]),stepLen=len/steps;
    let run=0,crosses=false,maxRun=0,landLen=0,worst=null;
    for(let i=1;i<steps;i++){
      const t=i/steps,fromA=len*t;
      if(fromA<=exclA||len-fromA<=exclB){run=0;continue;}
      const lat=a[0]+dLat*t,lon=lon0+dl*t;
      if(isLand(lat,lon)){
        if(crossOnly)return true;
        run+=stepLen;landLen+=stepLen;crosses=true;
        if(run>maxRun){maxRun=run;worst=[lat,normLon(lon)];}
        if(run>abortRun||landLen>abortLandLen)break;
      }else run=0;
    }
    return crossOnly?false:{crosses,maxRun,landLen,worst,len};
  }
  const segmentCrosses=(a,b,exclA=0,exclB=0,step=0.08)=>segmentLand(a,b,exclA,exclB,step,true);
  function segmentCrossesLand(a,b){return segmentCrosses(a,b);}
  // 除外量の違う2条件（通常／厳密）の陸上長を1回の走査で同時に測る（evalPath用）。
  // サンプル位置・加算順は segmentLand を2回呼んだ場合と同一で、結果は完全一致する。
  function segmentLandDual(a,b,exclA,exclB,strictA,strictB){
    const dLat=b[0]-a[0],dl=dLonOf(a[1],b[1]),len=Math.hypot(dLat,dl);
    if(len<1e-9)return {len,landLen:0,maxRun:0,strictLandLen:0};
    const steps=Math.max(2,Math.ceil(len/0.08)),lon0=normLon(a[1]),stepLen=len/steps;
    let run=0,landLen=0,maxRun=0,strictLandLen=0;
    for(let i=1;i<steps;i++){
      const t=i/steps,fromA=len*t;
      const exclE=fromA<=exclA||len-fromA<=exclB;
      const exclS=fromA<=strictA||len-fromA<=strictB;
      if(exclE&&exclS){run=0;continue;}
      const lat=a[0]+dLat*t,lon=lon0+dl*t;
      if(isLand(lat,lon)){
        if(!exclE){run+=stepLen;landLen+=stepLen;if(run>maxRun)maxRun=run;}
        else run=0;
        if(!exclS)strictLandLen+=stepLen;
      }else run=0;
    }
    return {len,landLen,maxRun,strictLandLen};
  }

  // 端点（港）が陸上なら最寄り海面までの距離を除外量とする（河川港は最大10度まで）
  const exclCache=new Map();
  function endpointExcl(p){
    const key=p[0].toFixed(2)+','+normLon(p[1]).toFixed(2);
    if(exclCache.has(key))return exclCache.get(key);
    let excl=0;
    if(isLand(p[0],p[1])){
      excl=10;
      outer:
      for(let rad=0.1;rad<=10;rad+=rad<1?0.05:0.25){
        for(let k=0;k<36;k++){
          const t=k/36*2*Math.PI;
          if(!isLand(p[0]+rad*Math.sin(t),normLon(p[1])+rad*Math.cos(t))){excl=rad+0.05;break outer;}
        }
      }
    }
    trimCache(exclCache,4000);
    exclCache.set(key,excl);
    return excl;
  }

  // --- 海峡・沖合ゲート（全て海面上。陸上判定の点は実行時に除外される） ---
  const GATES=[
    // 日本・朝鮮・黄海・東シナ海
    [34.8,139.9],[35.0,139.8],[34.9,139.3],[34.3,138.3],[34.0,138.8],[18.5,110.3],[19.2,110.95],[19.9,111.05],[5.8,96.4],[5.45,97.6],[4.95,98.45],[4.15,98.75],[38.7,119.3],[38.45,120.9],[37.85,122.15],[37.45,122.8],[36.8,122.55],[46.2,143.6],[45.85,142.75],[33.8,135.0],[34.4,135.2],
    [33.7,134.9],[34.25,135.0],[33.95,132.2],[33.2,132.1],[33.95,130.95],[33.3,129.2],[32.9,129.3],[34.3,129.7],
    [34.0,128.9],[35.2,129.4],[34.6,127.8],[34.3,126.3],[35.5,124.8],[37.0,124.0],[38.8,124.3],
    [38.5,121.8],[38.3,120.8],[39.0,118.2],[37.5,122.5],[35.8,120.8],[33.5,121.5],[31.0,122.8],
    [29.0,122.3],[26.0,120.0],[23.5,119.0],[21.9,120.8],[18.5,121.8],[26.5,127.0],[24.5,124.5],
    [27.5,129.5],[30.5,131.0],[32.0,132.5],[34.6,136.9],[35.8,135.3],[38.5,133.5],[40.5,135.5],
    [43.0,137.5],[42.8,132.0],[39.3,128.0],[38.0,142.5],[40.0,142.2],[42.0,144.5],[44.5,143.5],
    [41.4,140.3],[41.6,141.6],[43.8,140.8],[45.0,141.3],[45.7,142.0],[49.0,143.5],[52.0,141.5],
    [53.5,141.8],[53.9,142.4],[54.3,141.9],[46.5,151.5],[44.5,147.5],[50.6,156.8],[52.8,159.0],
    // 華南・東南アジア・インド洋
    [22.2,114.5],[21.0,111.5],[18.8,110.9],[19.8,111.1],[24.5,120.2],[23.5,119.9],[38.9,117.9],[38.4,118.6],[37.8,119.5],[37.8,120.9],[21.5,89.5],[21.8,91.0],[21.2,90.5],[20.8,89.8],[19.5,111.3],[20.3,109.9],[19.0,107.5],[20.5,108.5],[20.6,109.3],[20.15,110.0],[20.3,110.5],[21.0,110.7],[16.0,112.0],[12.5,109.8],
    [8.0,109.5],[8.5,107.0],[5.8,105.8],[3.0,104.5],[1.3,104.0],[1.25,104.2],[1.15,103.6],[1.0,103.2],[1.8,102.8],[2.8,101.2],[5.5,99.5],[6.0,97.5],
    [10.0,92.5],[16.0,96.0],[21.0,88.0],[13.0,80.8],[5.8,80.5],[15.0,72.5],[10.0,75.5],[8.0,77.5],[24.5,66.8],
    [12.55,100.95],[12.0,101.0],[11.0,101.2],[10.5,101.5],[8.0,103.5],[6.5,102.5],
    // フィリピン・インドネシア
    [16.5,119.5],[14.3,120.3],[13.2,120.2],[13.6,121.3],[12.7,124.3],[9.8,125.6],[10.8,125.8],
    [12.0,126.0],[7.5,127.0],[6.5,125.8],[4.5,123.5],[8.5,121.5],[10.5,118.5],[7.8,117.0],
    [11.5,123.5],[10.5,122.8],[6.8,115.8],[5.0,119.0],[3.5,108.0],[0.8,108.5],[0.5,104.5],[0.5,118.5],
    [-2.0,118.0],[-5.5,110.5],[-6.0,105.8],[-6.8,105.2],[-5.8,106.2],[-8.5,110.5],[-8.7,116.0],[-9.2,116.2],[-7.8,116.3],[-8.0,119.5],
    [-5.0,129.5],[-3.8,128.2],[-2.5,131.0],[2.0,96.5],[-2.0,100.5],[-5.5,103.5],
    // ニューギニア・ソロモン・南太平洋
    [-1.0,140.0],[-2.6,141.8],[-2.4,141.0],[-3.0,142.9],[-3.3,143.6],[-7.7,114.4],[-8.4,114.5],[-0.5,147.0],[-3.5,150.0],[-5.5,147.0],[-6.0,152.5],[-9.0,159.0],[-10.5,162.5],
    [-8.28,157.22],[-8.28,157.0],[-8.26,156.94],[-8.02,156.88],[-7.9,156.75],[-8.05,156.95],[-15.0,167.5],[-20.8,165.5],[-22.8,166.8],[-22.5,167.5],[-17.5,178.5],[-18.5,180.5],[-16.0,183.0],[-14.0,188.0],[-2.8,188.3],
    // 中部・北部太平洋〜米西海岸
    [13.5,145.0],[16.0,146.5],[20.0,147.0],[24.5,141.8],[27.5,142.5],[7.5,148.5],[7.0,155.0],
    [8.0,162.0],[9.5,170.5],[19.5,166.8],[28.3,182.7],[53.0,173.5],[52.5,180.0],[54.2,193.0],
    [16.8,190.5],[6.0,198.0],[21.0,198.0],[20.0,157.0],[21.0,206.0],[37.5,233.5],[32.5,240.5],
    [48.4,234.8],[48.3,237.0],[47.5,235.5],[26.0,214.0],[32.0,222.0],[30.0,235.0],[25.0,210.0],[35.0,150.0],
    // 豪州・NZ
    [-10.0,142.0],[-14.5,145.8],[-18.5,147.5],[-27.0,154.0],[-34.0,151.8],[-35.0,151.2],
    [-37.0,150.0],[-38.8,146.5],[-39.5,148.5],[-43.45,147.95],[-44.5,150.5],[-38.0,160.0],
    [-36.8,176.2],[-35.5,174.8],[-40.0,177.5],[-42.0,175.5],[-44.0,173.8],[-41.55,174.75],[-43.5,173.2],[-40.5,172.5],[-42.0,171.0],[-45.0,167.0],[-47.0,167.5],[-36.2,136.8],[-35.5,138.2],[-38.0,128.0],
    [-35.5,129.5],[-35.2,118.0],[-35.5,115.0],[-32.5,115.0],[-33.8,114.8],[-34.8,115.2],[-21.5,113.8],[-17.5,121.5],
    [-11.0,130.8],[-11.8,129.8],[-10.5,125.5],
    // 河口・湾口の近接ゲート（港から沖合ゲートへ直行できない湾・デルタ用）
    [31.2,122.0],[16.4,96.3],[48.35,236.5],[-41.35,174.85],[22.6,113.8],[-6.0,106.9],
    [-7.2,112.8],[-2.3,105.0],[-27.3,153.3],[-33.85,151.35],[-38.3,144.7],[-35.1,138.4],
    [37.3,126.3],[38.7,125.0],[10.3,107.0],[20.7,107.0],[42.9,131.9],[36.0,120.6],
    [30.3,121.8],[24.4,118.2],[34.5,136.8],[33.9,131.0],[32.6,129.9],
    [7.0,76.5],[-38.1,144.65],[34.55,134.6],[34.4,133.9],[34.2,133.3],[34.15,132.7],
    // 監査追加: バシー・カリマタ・アラフラ・大隅・フォーボー海峡、伊勢湾・紀伊水道・有明海・タイ湾〜マレー東岸の近接ゲート
    [21.4,121.9],[20.0,122.0],[-2.5,109.0],[-10.8,136.0],[-12.5,141.5],[30.9,130.9],[-46.6,168.3],
    [34.7,136.85],[34.45,136.9],[33.95,134.95],[34.55,135.35],[34.6,135.25],[32.95,130.35],[31.35,130.65],
    [13.2,100.85],[9.3,100.0],[7.5,100.8],[5.9,103.2],[4.5,103.6],[2.5,104.3],[34.3,132.35],[33.75,131.6],
    [32.6,130.45],[32.75,130.5],[31.2,130.65],[30.95,130.7],[31.0,130.2],[31.4,130.0],[31.8,129.9],[32.2,129.85],[32.4,129.75],[33.85,132.1],[33.92,131.05],[33.88,131.35],[33.95,131.75],[34.1,132.45],[13.55,120.95],[13.3,121.6],[12.9,122.6],[12.55,123.9],
    [33.9,131.2],[33.85,131.7],[21.5,88.0],[20.5,87.5],[7.2,100.6],[6.6,99.9],[29.5,122.0],[28.5,121.8],[34.6,140.3],[38.3,141.6],[37.5,141.4],[36.5,141.2],[35.8,140.9],[39.5,142.2],
    // 拠点拡充第2段階: 福建沿岸（厦門—福州）と朝鮮南岸（木浦—釜山）の沿岸ゲート
    [24.65,118.75],[25.15,119.65],[34.2,127.5],[34.6,128.6],[25.48,119.84],[24.73,118.84],
    // 拠点拡充第3段階: BC沿岸（コディアック—シアトル）・ニューギニア北岸（ソロン—マノクワリ—ビアク）・ハルマヘラ（テルナテ周辺）
    [55,220],[53,224],[52.25,228.35],[51,230],[49.5,232],[48.3,234],[-0.2,133.6],[-0.5,135.2],
    [0.2,126.9],[-1.2,127.8],[-1.6,129.3],[-1.2,130.4],[-7.2,120.5],[-7.6,122.5],[-6.5,124.0],[-7.0,126.0],[-8.0,128.0],[-9.5,129.5], // ディリ段階: 小スンダ北側（フローレス海・バンダ海南部）
    // 地図整理（残り4クラスタ）: NZ・クック海峡（西岸・クック海峡・バス海峡南回り・タスマン海）
    [-42.2,174.3],[-37.8,174.3],[-41.45,174.25],[-39.6,173.6],[-38.5,144.6],[-39.3,146.4],[-39.5,150.5],[-38.5,149.5],
    // 地図整理: フィリピン（サンベルナルジノ海峡・タニョン海峡・ミンダナオ東岸・ルソン西岸）
    [13.2,124.4],[12.65,124.15],[12.45,123.7],[9.0,123.2],[9.1,122.9],[9.6,122.4],[10.2,122.2],[10.55,122.35],
    [12.5,120.3],[7.0,121.9],[9.5,126.8],[12.8,125.6],[6.8,126.3],[15.8,119.8],[15.0,119.9],[14.0,120.45],[11.2,124.3],[10.8,124.2],
    // 地図整理: ビルマ沿岸（イラワジデルタ沖合・テナセリム沿岸・タイ湾沿岸）
    [16.0,96.6],[14.5,97.8],[16.45,97.45],[1.4,104.3],[1.8,104.4],[6.8,101.8],
    // 監査追加: NZ東岸（東岬・ネーピア沖・ケープ・パリサー沖）・北岬沖
    [-37.6,179.0],[-38.6,178.7],[-39.8,177.9],[-40.6,176.8],[-41.7,175.3],[-34.5,173.0],
    // 監査追加: フィリピン内海（ビサヤ海・シブヤン海・ボホール海・スリガオ海峡・ボリナオ沖）・ダバオ湾口
    [10.9,123.6],[12.8,122.3],[10.0,124.7],[9.7,125.1],[16.35,119.85],[6.85,125.95],[16.45,96.32],[-36.0,168.0],[-35.0,164.0],[-34.0,158.0],[35.5,131.5],[35.9,132.5],[35.6,133.5],[35.7,134.5],
    // 地図整理: 福建沿岸（寧波沖・浙東沿岸・閩江口沖）
    [29.95,121.95],[29.8,122.2],[29.65,122.4],[28.0,121.45],[27.9,121.2],[25.9,120.1],[26.6,120.4],
    // 海路データ是正（2026-12-22）: 瀬戸内〜関門の内海ゲート列（紀伊水道→備讃瀬戸→
    // 燧灘→安芸灘→周防灘→関門）と朝鮮南岸ゲート密化。全点海面上で区間陸上0を実測済み。
    // ただしゲート追加だけでは simplify の粗い見通し判定で島嶼を横切る直線化が残るため、
    // 名指しペアは下の CORRIDORS（必須経由点列）で内海を辿らせる。
    [34.55,134.9],[34.4,134.75],[34.3,133.4],[34.25,133.15],[34.1,133.05],[34.05,132.35],
    [33.9,132.2],[33.7,132.05],[33.8,131.55],[33.95,131.1],[33.92,130.9],
    [34.7,126.2],[34.45,126.45],[34.3,126.5],[34.3,127.3],[34.5,127.75],[34.65,128.1],
    [34.8,128.4],[34.95,128.5],[35.0,128.65],[35.05,129.0]
    // 海岸線第2段階（2026-12-22）: 実データ海岸線で海峡・沿岸の見通しが厳しくなり
    // 大迂回した区間へゲート追加（樺太北端〜アムール河口、福建沿岸、チモール北岸、
    // ハルマヘラ東岸、スリガオ海峡〜ミンダナオ東岸）。全点海面上で実測済み。
    ,[54.45,142.85],[54.35,141.95],[53.95,141.35],[24.55,118.75],[25.0,119.55],[25.45,119.95],
    [-10.05,123.25],[-9.55,123.6],[-8.95,124.35],[-8.35,125.2],[0.9,128.6],[1.6,129.1],[2.3,128.95],
    [10.9,125.25],[10.2,125.75],[9.5,126.3],[8.6,126.8]
    // 地図東・北拡張（2026-12-25）: クック湾（アンカレッジ沖）・プリンス・ウィリアム湾・
    // アラスカ湾・ユーコン河口沖。全点海面上で実測済み。末尾追加で既存ゲート番号は不変。
    ,[60.95,-151.2],[60.2,-152.2],[60.6,-147.0],[59.5,-145.0],[58.5,-150.0],[63.0,-165.5]
    // 地形・地理残り（2026-12-26）: 海峡・沿岸の接続が無く大迂回していた3区間へ追加。
    // 全点海面上で、隣接ゲート区間の陸上横断0を実測済み。末尾追加で既存ゲート番号は不変。
    // (1) フアン・デ・フカ海峡〜ピュージェット湾: シアトル（ブレマートン含む）への
    //     外洋からの入口はバンクーバー島南側の同海峡→アドミラルティ・インレットが
    //     実航路で、島北側（ジョージア海峡）はバンクーバー方面。従来は海峡内に
    //     ゲートが無く、ポートランド―シアトルが島回りの635nmになっていた。
    //     列はシアトル沖（エドモンズ沖）→アドミラルティ・インレット→海峡東部・
    //     中央部・西部→フラッタリー岬北西沖→ワシントン州沖（アラヴァ岬西方）。
    ,[47.82,-122.46],[47.95,-122.55],[48.08,-122.7],[48.22,-123.05],[48.28,-123.6],
    [48.35,-124.2],[48.45,-124.8],[47.9,-124.85]
    // (2) 紀伊半島南岸: 名古屋（伊勢湾）から大阪・神戸・瀬戸内へは紀伊半島を
    //     潮岬回りで南下して紀伊水道へ入るのが実航路。従来は南岸にゲートが無く、
    //     名古屋―神戸652nm・名古屋―大阪660nmと四国南方経由の大迂回だった。
    //     列は大王崎東方沖→志摩南方→尾鷲南東沖→新宮南東沖→潮岬南方→紀伊水道南口。
    ,[34.35,136.95],[33.95,136.85],[33.75,136.35],[33.55,135.95],[33.3,135.55],[33.55,135.2]
    // (3) 玄界灘〜平戸西方: 関門西口から佐世保へは響灘・玄界灘を西進し平戸島
    //     西方から入るのが実航路。従来は玄界灘にゲートが無く、北九州―佐世保118nm・
    //     広島―佐世保261nm（対馬海峡回り）と膨らんでいた。
    //     列は響灘沖（宗像沖）→唐津北西沖→平戸西方沖。
    ,[34.0,130.55],[33.6,129.7],[33.45,129.45]
    // 拠点・地形・横画面の残り（2027-01-01）: シアトル周辺ゲートの続き。
    // (1) オレゴン・北カリフォルニア沿岸: シアトル―サンフランシスコは沿岸
    //     ゲート不足で973nm（実航路約800nm）と膨らんでいた。列はコロンビア川口
    //     沖→オレゴン沿岸→メンドシノ岬沖→ポイントアリーナ沖。
    // (2) アラスカ湾: シアトル―アンカレッジはクック湾ゲート孤立成分で未接続
    //     だった。列はヤクタット沖→アラスカ湾中央→キーナイ半島南沖で、
    //     既存のBC沿岸ゲート列とクック湾ゲート列を結ぶ。
    ,[45.5,-124.4],[44.0,-124.6],[42.5,-124.7],[41.0,-124.6],[39.5,-124.2],[38.3,-123.6]
    ,[56.5,-138.5],[57.5,-141.5],[58.8,-144.5],[59.8,-148.5]
    // 拠点追加第1段階（2027-01-01）: マガダン湾（ナガエフ湾口〜シェリホフ湾）・
    // アナディリ湾・ベーリング海峡・ノートン湾（ノーム沖）〜ベーリング海東岸。
    // 末尾追加で既存ゲート番号は不変。陸上判定の点は自動で除外される。
    ,[59.2,150.9],[58.3,151.6],[57.0,153.2],[55.5,155.0]
    ,[64.4,178.6],[63.4,180.6],[62.2,183.5],[64.8,189.0],[64.2,193.8],[63.0,193.2],[60.5,192.0],[58.0,194.5],[55.5,194.0]
    // 拠点追加第2段階（2027-01-01）: ジェラルトン沖・西豪州沿岸、タヒチ沖〜南太平洋東部、
    // クリスマス島（太平洋）沖。末尾追加で既存ゲート番号は不変。
    ,[-28.8,114.2],[-30.3,114.8],[-26.5,113.2],[-24.0,113.2]
    ,[-17.3,210.0],[-16.0,205.0],[-15.0,200.0],[2.3,202.3],[4.0,200.0]
  ];
  let gatePts=null;
  const gateEdgeCache=new Map(), endpointGateCache=new Map();
  function gates(){
    if(!gatePts)gatePts=GATES.filter(g=>!isLand(g[0],g[1]));
    return gatePts;
  }
  // ゲート同士の辺（陸地を横切らず24度以内）。一度調べたらキャッシュする
  function gateEdgeLen(i,j){
    const key=i<j?i*1000+j:j*1000+i;
    if(gateEdgeCache.has(key))return gateEdgeCache.get(key);
    const gs=gates(),d=distOf(gs[i],gs[j]);
    const ok=d<=24&&!segmentCrosses(gs[i],gs[j]);
    gateEdgeCache.set(key,ok?d:-1);
    return ok?d:-1;
  }
  // ゲートごとの接続先一覧（相手番号の昇順）。Dijkstra の緩和順序を従来
  // （全ゲートを番号順に走査）と同一に保ち、同点時の経路選択を変えない
  const gateAdjCache=new Map();
  function gateNeighbors(i){
    let list=gateAdjCache.get(i);
    if(list)return list;
    list=[];
    const gs=gates();
    for(let j=0;j<gs.length;j++){
      if(j===i)continue;
      const l=gateEdgeLen(i,j);
      if(l>=0)list.push([j,l]);
    }
    gateAdjCache.set(i,list);
    return list;
  }
  // 端点から各ゲートへ直行できるか（端点の陸上分は除外）
  function endpointGateLens(p,excl){
    const key=p[0].toFixed(2)+','+normLon(p[1]).toFixed(2)+'|'+excl.toFixed(2);
    if(endpointGateCache.has(key))return endpointGateCache.get(key);
    const gs=gates(),lens=new Float64Array(gs.length).fill(-1),dists=new Float64Array(gs.length);
    for(let i=0;i<gs.length;i++){
      const d=distOf(p,gs[i]);dists[i]=d;
      if(d>24)continue;
      // maxRun が0.4を超えたら不採用が確定するので、そこで走査を打ち切る
      // （採用される場合の landLen/maxRun は最後まで測った値のまま）
      const info=segmentLand(p,gs[i],excl,0,0.08,false,0.4);
      if(!info.crosses)lens[i]=d;
      // デルタ・湾口の小さい陸上区間はペナルティ付きで許容する
      else if(info.maxRun<=0.4)lens[i]=d+8*info.landLen+2*info.maxRun;
    }
    if(excl>1){ // 河川港: 最寄りゲート3件までは河川航行として許容（陸上区間に重いペナルティ）
      const near=gs.map((g,i)=>[dists[i],i]).sort((x,y)=>x[0]-y[0]).slice(0,3);
      for(const [d,i] of near)if(lens[i]<0)lens[i]=d+3*segmentLand(p,gs[i]).landLen;
    }
    trimCache(endpointGateCache,2000);
    endpointGateCache.set(key,lens);
    return lens;
  }
  function gatePath(a,b,exclA,exclB){
    const gs=gates(),G=gs.length,N=G+2,START=0,GOAL=G+1;
    const fromA=endpointGateLens(a,exclA),toB=endpointGateLens(b,exclB);
    const dist=new Float64Array(N).fill(Infinity),prev=new Int32Array(N).fill(-1),done=new Uint8Array(N);
    dist[START]=0;
    for(let iter=0;iter<N;iter++){
      let cur=-1,best=Infinity;
      for(let i=0;i<N;i++)if(!done[i]&&dist[i]<best){best=dist[i];cur=i;}
      if(cur<0||cur===GOAL)break;
      done[cur]=1;
      if(cur===START){
        for(let i=0;i<G;i++){
          const d=fromA[i];
          if(d>=0&&dist[cur]+d<dist[i+1]){dist[i+1]=dist[cur]+d;prev[i+1]=cur;}
        }
      }else{
        const ci=cur-1;
        for(const [j,l] of gateNeighbors(ci)){
          if(!done[j+1]&&dist[cur]+l<dist[j+1]){dist[j+1]=dist[cur]+l;prev[j+1]=cur;}
        }
        const d=toB[ci];
        if(d>=0&&dist[cur]+d<dist[GOAL]){dist[GOAL]=dist[cur]+d;prev[GOAL]=cur;}
      }
    }
    if(!isFinite(dist[GOAL]))return null;
    const path=[b];let k=prev[GOAL];
    while(k>0){path.push(gs[k-1]);k=prev[k];}
    path.push(a);
    return path.reverse();
  }

  // --- 沿岸グリッドA*（ゲートで届かない場所のフォールバック） ---
  let landGrid=null;
  function ensureGrid(){
    if(landGrid)return landGrid;
    const rows=Math.floor((MAX_LAT-MIN_LAT)/STEP)+1,cols=Math.floor((MAX_LON-MIN_LON)/STEP)+1;
    landGrid={rows,cols,cells:new Uint8Array(rows*cols)};
    for(let r=0;r<rows;r++)for(let c=0;c<cols;c++)
      landGrid.cells[r*cols+c]=isLand(MIN_LAT+r*STEP,MIN_LON+c*STEP)?1:0;
    // 海セルの連結成分（最大成分＝外洋）。湾・ラグーン内に閉じたセルからA*が脱出できない問題への対策
    const comp=new Int32Array(rows*cols).fill(-1);let compId=0,mainComp=-1,mainSize=0;
    const DIRS=[[1,0],[-1,0],[0,1],[0,-1]];
    for(let i=0;i<rows*cols;i++){
      if(landGrid.cells[i]||comp[i]>=0)continue;
      let size=0;const stack=[i];comp[i]=compId;
      while(stack.length){const k=stack.pop();size++;const r=Math.floor(k/cols),c=k%cols;
        for(const [dr,dc] of DIRS){const nr=r+dr,nc=c+dc;
          if(nr<0||nc<0||nr>=rows||nc>=cols)continue;const nk=nr*cols+nc;
          if(!landGrid.cells[nk]&&comp[nk]<0){comp[nk]=compId;stack.push(nk);}}}
      if(size>mainSize){mainSize=size;mainComp=compId;}
      compId++;
    }
    landGrid.comp=comp;landGrid.mainComp=mainComp;
    return landGrid;
  }
  const cellCenter=(r,c)=>[MIN_LAT+r*STEP,MIN_LON+c*STEP];
  function nearestSeaCell(p,excl,mainOnly=false){
    const g=ensureGrid();
    const r0=Math.max(0,Math.min(g.rows-1,Math.round((p[0]-MIN_LAT)/STEP)));
    const c0=Math.max(0,Math.min(g.cols-1,Math.round((normLon(p[1])-MIN_LON)/STEP)));
    let best=null,bestScore=Infinity,firstRad=-1;
    for(let rad=0;rad<(mainOnly?40:24);rad++){
      if(firstRad>=0&&rad>firstRad+3)break;
      for(let dr=-rad;dr<=rad;dr++)for(let dc=-rad;dc<=rad;dc++){
        if(Math.max(Math.abs(dr),Math.abs(dc))!==rad)continue;
        const r=r0+dr,c=c0+dc;
        if(r<0||c<0||r>=g.rows||c>=g.cols||g.cells[r*g.cols+c])continue;
        if(mainOnly&&g.comp[r*g.cols+c]!==g.mainComp)continue;
        if(firstRad<0)firstRad=rad;
        const center=cellCenter(r,c),d0=distOf(p,center);
        // 陸上長が既に最良スコアを超える分だけあれば不採用確定なので走査を打ち切る
        // （採用される候補の landLen は最後まで測った値のまま）
        const score=d0+3*segmentLand(p,center,excl,0,0.08,false,Infinity,(bestScore-d0)/3+1e-9).landLen;
        if(score<bestScore){bestScore=score;best={r,c};}
      }
    }
    return best||{r:r0,c:c0};
  }
  // A*作業バッファは再利用し、触れたセルだけ戻す（全セル分の確保・初期化を避ける）。
  // gridPath は再帰・再入しない前提（呼び出し側は逐次実行のみ）
  let gridBuffers=null;
  function gridPath(a,b,exclA,exclB,mainOnly=false){
    const g=ensureGrid(),s=nearestSeaCell(a,exclA,mainOnly),t=nearestSeaCell(b,exclB,mainOnly);
    const cols=g.cols,N=g.rows*cols,cells=g.cells;
    if(!gridBuffers||gridBuffers.score.length!==N){
      gridBuffers={score:new Float64Array(N).fill(Infinity),came:new Int32Array(N).fill(-1),
        closed:new Uint8Array(N),touched:[]};
    }
    const {score,came,closed,touched}=gridBuffers;
    touched.length=0;
    const h=(r,c)=>Math.hypot(r-t.r,c-t.c);
    // 二分ヒープ（f値, セル番号）。比較・交換順は従来と同一で同点時の取り出し順も不変
    const heapF=[],heapK=[];
    const swap=(i,j)=>{const tf=heapF[i];heapF[i]=heapF[j];heapF[j]=tf;
      const tk2=heapK[i];heapK[i]=heapK[j];heapK[j]=tk2;};
    const push=(f,k)=>{heapF.push(f);heapK.push(k);let i=heapF.length-1;
      while(i>0){const p=(i-1)>>1;if(heapF[p]<=heapF[i])break;swap(p,i);i=p;}};
    const pop=()=>{const top=heapK[0],lf=heapF.pop(),lk=heapK.pop();
      if(heapF.length){heapF[0]=lf;heapK[0]=lk;let i=0;
        for(;;){let m=i;const l=2*i+1,r=l+1;
          if(l<heapF.length&&heapF[l]<heapF[m])m=l;
          if(r<heapF.length&&heapF[r]<heapF[m])m=r;
          if(m===i)break;
          swap(m,i);i=m;}}
      return top;};
    const sk=s.r*cols+s.c,tk=t.r*cols+t.c;
    try{
      score[sk]=0;touched.push(sk);push(h(s.r,s.c),sk);
      while(heapF.length){
        const cur=pop();if(closed[cur])continue;closed[cur]=1;
        if(cur===tk){
          const path=[];let k=cur;
          while(k>=0){path.push(cellCenter(Math.floor(k/cols),k%cols));k=came[k];}
          path.reverse();
          return [a,...path,b];
        }
        const r=Math.floor(cur/cols),c=cur%cols,curScore=score[cur];
        for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
          if(!dr&&!dc)continue;
          const nr=r+dr,nc=c+dc;
          if(nr<0||nc<0||nr>=g.rows||nc>=cols||cells[nr*cols+nc])continue;
          // 斜め移動は両隣が海のときだけ（陸地の角をかすめる横切り防止）
          if(dr&&dc&&(cells[(r+dr)*cols+c]||cells[r*cols+c+dc]))continue;
          // 移動コストは Math.hypot(dr,dc) と同一値（1 または √2）
          const nk=nr*cols+nc,ns=curScore+(dr&&dc?Math.SQRT2:1);
          if(ns<score[nk]){
            if(score[nk]===Infinity)touched.push(nk);
            score[nk]=ns;came[nk]=cur;push(ns+h(nr,nc),nk);
          }
        }
      }
      return null;
    }finally{
      for(const k of touched){score[k]=Infinity;came[k]=-1;closed[k]=0;}
      touched.length=0;
    }
  }

  // 見通し線で中間点を間引く。点数が少なければDPで最短の間引き、グリッド経路は貪欲法＋長さ保証
  function simplify(pts,exclA,exclB,strictA,strictB){
    if(pts.length<=2)return pts;
    // 近道判定は厳密な端点除外量（港の陸上分のみ）で行う。許容分(+0.3度)で判定すると
    // 短区間で島を横断する近道が「見通し可」になる（コロンバンガラ―ベララベラ監査）
    const sA=exclA>1?Infinity:(strictA!=null?strictA:Math.max(0,exclA-0.3)),sB=exclB>1?Infinity:(strictB!=null?strictB:Math.max(0,exclB-0.3)); // 河川港の河川航行区間は陸上判定から外す
    const los=(i,j)=>!segmentCrosses(pts[i],pts[j],i===0?sA:0,j===pts.length-1?sB:0);
    if(pts.length<=25){
      const n=pts.length,best=new Float64Array(n).fill(Infinity),prev=new Int32Array(n).fill(-1);
      best[0]=0;
      for(let j=1;j<n;j++)for(let i=0;i<j;i++){
        if(!isFinite(best[i]))continue;
        if(j>i+1&&!los(i,j))continue; // 隣接点同士は無条件に接続（修復・評価に回す）
        // 隣接区間の陸上横断は間引きコストへ重く数える（短区間でゲートを飛ばして
        // 島を横断する近道が選ばれるのを防ぐ。コロンバンガラ―ベララベラ監査）
        let c=best[i]+distOf(pts[i],pts[j]);
        if(j===i+1){const info=segmentLand(pts[i],pts[j],i===0?sA:0,j===pts.length-1?sB:0);
          c+=info.landLen*40+Math.max(0,info.maxRun-0.1)*120;}
        if(c<best[j]){best[j]=c;prev[j]=i;}
      }
      const out=[];let k=n-1;
      while(k>0){out.push(pts[k]);k=prev[k];}
      out.push(pts[0]);
      return out.reverse();
    }
    const out=[pts[0]];let i=0;
    while(i<pts.length-1){
      const eA=i===0?sA:0;
      let j=Math.min(pts.length-1,i+12);
      const eB=()=>j===pts.length-1?sB:0;
      while(j>i+1&&segmentCrosses(pts[i],pts[j],eA,eB(),0.18))j--;
      while(j>i+1&&segmentCrosses(pts[i],pts[j],eA,eB(),0.08))j--;
      out.push(pts[j]);i=j;
    }
    const lenOf=(ps)=>ps.reduce((sum,p,k)=>k?sum+distOf(ps[k-1],p):0,0);
    return lenOf(out)<=lenOf(pts)*1.02?out:pts;
  }
  function evalPath(pts,exclA,exclB,strictA,strictB){
    let len=0,maxRun=0,landLen=0,strictLandLen=0;
    for(let i=1;i<pts.length;i++){
      // 河川港（excl>1）の最初/最後の区間は河川航行として陸上判定から外す
      const eA=i===1?(exclA>1?Infinity:exclA):0, eB=i===pts.length-1?(exclB>1?Infinity:exclB):0;
      // 端点許容分（+0.3度）の中の陸地もスコアでは軽く数える（海上の端点への陸地かすめ防止）。
      // 通常／厳密の2条件は1回の走査で同時に測る（結果は2回測った場合と完全一致）
      const sA=i===1?(exclA>1?Infinity:(strictA!=null?strictA:Math.max(0,exclA-0.3))):0, sB=i===pts.length-1?(exclB>1?Infinity:(strictB!=null?strictB:Math.max(0,exclB-0.3))):0;
      const info=segmentLandDual(pts[i-1],pts[i],eA,eB,sA,sB);
      len+=info.len;landLen+=info.landLen;maxRun=Math.max(maxRun,info.maxRun);
      strictLandLen+=info.strictLandLen;
    }
    return {pts,len,maxRun,landLen,strictLandLen,valid:maxRun<=0.08};
  }
  const pathScore=(ev)=>ev.len+Math.max(0,ev.maxRun-0.1)*120+ev.landLen*40+(ev.strictLandLen||0)*20;
  // 陸地を横切る区間へ迂回点を挿入して修復する（候補は陸上区間の垂線方向＋局所グリッド経路）
  let repairCalls=0;
  function repairSegment(p,q,exclP,exclQ,depth){
    const info=segmentLand(p,q,exclP,exclQ);
    if(!info.crosses||depth>=3||repairCalls>300)return [p,q];
    repairCalls++;
    const mid=info.worst||[(p[0]+q[0])/2,normLon(p[1])+dLonOf(p[1],q[1])/2];
    const dLat=q[0]-p[0],dl=dLonOf(p[1],q[1]),len=Math.hypot(dLat,dl)||1;
    const perp=[-dl/len,dLat/len],cands=[];
    for(const off of [0.4,0.8,1.2,1.8,2.6,3.6,5.0])for(const side of [1,-1]){
      const cand=[mid[0]+perp[0]*off*side,normLon(mid[1]+perp[1]*off*side)];
      if(isLand(cand[0],cand[1]))continue;
      const l=segmentLand(p,cand,exclP,0),r=segmentLand(cand,q,0,exclQ);
      cands.push({cand,score:Math.max(l.maxRun,r.maxRun)*100+(l.landLen+r.landLen)*10+(l.len+r.len)*0.05});
    }
    cands.sort((x,y)=>x.score-y.score);
    let best={path:[p,q],score:pathScore(evalPath([p,q],exclP,exclQ))};
    for(const {cand} of cands.slice(0,3)){
      const path=[...repairSegment(p,cand,exclP,0,depth+1),...repairSegment(cand,q,0,exclQ,depth+1).slice(1)];
      const ev=evalPath(path,exclP,exclQ),score=pathScore(ev);
      if(score<best.score)best={path,score,ev};
      if(ev.valid)break;
    }
    // 半島を回るような迂回は垂線候補では作れないため、局所グリッド経路も候補にする
    if(depth<=1&&(!best.ev||!best.ev.valid)){
      const local=gridPath(p,q,exclP,exclQ,true);
      if(local){
        const path=simplify(local,exclP,exclQ),ev=evalPath(path,exclP,exclQ),score=pathScore(ev);
        if(score<best.score)best={path,score,ev};
      }
    }
    return best.path;
  }
  function repairPath(pts,exclA,exclB){
    repairCalls=0;
    const out=[pts[0]];
    for(let i=1;i<pts.length;i++){
      const eA=i===1?(exclA>1?Infinity:exclA):0, eB=i===pts.length-1?(exclB>1?Infinity:exclB):0;
      const seg=repairSegment(pts[i-1],pts[i],eA,eB,0);
      out.push(...seg.slice(1));
    }
    return out;
  }

  // 内陸に座標がある海洋港の沖合アプローチ点。天津拠点は座標が市街（海河沿い）で港湾は塘沽のため、
  // そのままでは河川港扱い（初区間陸上無制限）になり艦隊が陸上を斜行する。塘沽沖を経由させる。
  // 値は沖合点1点、または拠点から沖へ向かう経由点の列（河口→沖合待機点など）
  // オークランド東岸アプローチ列（下記PORT_APPROACHとNZコリドーで共有）
  const AKL_APPROACH=[[-36.80,174.84],[-36.74,174.85],[-36.68,175.08],[-36.45,175.18],[-36.15,175.22],[-35.85,175.05]];
  const PORT_APPROACH={
    '39.13,117.20':[38.95,117.75], // 天津=塘沽沖
    '6.12,100.37':[6.05,100.22], // アロースター=クアラケダー沖
    '16.80,96.15':[[16.45,96.32],[16.0,96.6]], // ラングーン=河口（エレファント岬付近）→河口沖待機点
    // 杭州・寧波: 銭塘江口→杭州湾南岸沖→寧波（鎮海）沖の経由点列。1点直行では
    // 杭州湾南岸を横切り陸上47nmだった（2026-12-22是正。列の区間陸上は港湾分のみ）
    '30.25,120.16':[[30.30,120.30],[30.30,121.40],[30.05,121.70],[29.95,121.95]],
    // オークランド: ワイテマタ港→ランギトト水道（ランギトト島北西側の深水アプローチ、
    // 水先乗船位置-36.74,174.85付近）→ハウラキ湾→北口沖の経由点列。西岸マヌカウは
    // 砂州のため大型船の出口にしない。2026-12-22に北島の手書き粗リングを除去して湾が
    // 海判定に戻ったため列を寄せ直したが、当初の第1点(-36.82,174.92)はランギトト島の
    // 南東側＝タマキ海峡側で実航路と食い違っていたため、同日監査で水道側へ是正した
    // （全区間海面上。湾内島嶼リングは未収録のため実地理の島岸すれすれは残る）。
    // 列自体は必要（外すとシドニー／ウェリントン方面で地峡を横切る近道を選ぶ）
    '-36.85,174.76':AKL_APPROACH,
    '45.52,-122.68':[[45.65,-122.78],[45.90,-122.90],[46.14,-122.95],[46.19,-123.83],[46.25,-124.05]], // ポートランド=ウィラメット川合流部→コロンビア川→河口沖（内陸河港のため必須。第4段階B監査）
    '61.22,-149.90':[[61.10,-150.40],[61.00,-150.80],[60.95,-151.20],[60.60,-151.90],[60.25,-152.25]], // アンカレッジ=クック湾を南下して湾口沖へ（2026-12-25拡張。拠点座標61.22,-149.90と対。経由点間は陸上0を実測）
    '34.67,135.25':[34.5,135.2], // 大阪=大阪湾口沖。端点除外が区間を覆い舞鶴へ本州横断直行になるのを防ぐ
    '35.08,136.88':[[34.85,136.82],[34.6,136.82],[34.5,136.8]], // 名古屋=伊勢湾を南下して湾口沖へ。無いと大王崎沖ゲートへの間引き近道が知多半島を横切り、厳密修復で伊豆回りへ倒れる（2026-12-26）
    '10.32,123.90':[10.25,124.15], // セブ=マクタン海峡東口沖
    '8.43,99.96':[8.35,100.30], // ナコンシータマラート=シャム湾岸沖（ソンクラー方面の北回り迂回防止、2026-12-26第4段階C）
    '7.20,100.60':[7.25,100.80] // ソンクラー=港沖（同上）
  };
  const approachOf=(p)=>{
    const lonN=normLon(p[1]);
    // 西経の港（ポートランド等）は負経度のキーでも引けるようにする（normLonは237.32等へ寄せる）
    const v=PORT_APPROACH[p[0].toFixed(2)+','+lonN.toFixed(2)]||PORT_APPROACH[p[0].toFixed(2)+','+(lonN-360).toFixed(2)];
    if(!v)return null;
    return Array.isArray(v[0])?v.map(q=>q.slice()):[v.slice()];
  };
  // 名指しペアの必須経由点列（コリドー、2026-12-22 海路データ是正）。
  // 瀬戸内・朝鮮南岸のように島嶼が密で、ゲート＋見通し間引きだけでは島を横切る
  // 直線化が残る区間は、内海・沿岸の航路を経由点列で固定する。端点座標（小数2桁）で
  // 照合し、逆方向は列を反転する。経由点は全て海面上、区間の陸上連続は
  // 小島かすめ級（最大約4.1nm、スモークで0.08度未満を機械検証）。
  // 手動航路で同じ2拠点を結んだ場合にも同じ形になる。
  const SETO_WEST=[[34.55,134.9],[34.4,134.75],[34.4,133.9],[34.3,133.4],[34.25,133.15],[34.1,133.05],[34.15,132.7]];
  const CORRIDORS=[
    // 神戸—呉・大阪—呉: 明石海峡→播磨灘→備讃瀬戸→燧灘→安芸灘
    ['34.68,135.19','34.22,132.52',SETO_WEST],
    ['34.67,135.25','34.22,132.52',[[34.5,135.2],...SETO_WEST]],
    // 呉—宇部・呉—佐世保: 安芸灘→周防灘（→関門→玄界灘）
    ['34.22,132.52','33.95,131.25',[[34.05,132.35],[33.9,132.2],[33.7,132.05],[33.8,131.55]]],
    ['34.22,132.52','33.16,129.72',[[34.05,132.35],[33.9,132.2],[33.7,132.05],[33.8,131.55],[33.95,131.1],[33.95,130.95],[33.92,130.9],[34.05,130.65],[34.1,130.3],[34.0,130.0],[33.8,129.65],[33.45,129.3],[33.1,129.45]]],
    // 宇部—北九州: 周防灘→関門海峡
    ['33.95,131.25','33.88,130.82',[[33.95,131.1],[33.95,130.95],[33.92,130.9]]],
    // 木浦—釜山: 朝鮮南岸の島嶼間を沿岸航路で辿る（旧経路は西へ回る212nm）
    ['34.79,126.39','35.10,129.04',[[34.7,126.2],[34.45,126.45],[34.3,126.5],[34.3,127.3],[34.5,127.75],[34.65,128.1],[34.8,128.4],[34.95,128.5],[35.0,128.65],[35.05,129.0]]],
    // NZ東岸（2026-12-22海岸線監査）: アプローチ北口から内側探索に任せると、
    // クライストチャーチ方面は北口から戻ってオークランド地峡を横切り西岸へ抜け
    // （陸上連続4.4nm）、シドニー方面は北岬をかすめる（陸上3.6nm）ため固定する。
    // コリドーはアプローチを迂回するので列の先頭にアプローチ列自体を含む。
    // オークランド—ウェリントン・—クライストチャーチ: ハウラキ湾北口→ベイ・オブ・
    // プレンティ沖→イースト岬沖→クック海峡東口（→カイコウラ沖→バンクス半島北東沖）
    // 第2段階（実データ海岸線）でワイララパ沿岸・カイコウラ沿岸・バンクス半島が
    // 彫れたため、経由点を沖合へ寄せ直した（全区間陸上0を実測）。関門の
    // [33.9,130.85] も陸判定になったため [33.92,130.9] へ移した。
    ['-36.85,174.76','-41.29,174.78',[...AKL_APPROACH,[-37.5,178.5],[-37.7143,178.9],[-38,178.5],[-38.5,178.5],[-39.8,178.0],[-41.5,176],[-41.65,175.65],[-41.9,175.2143],[-41.5,175],[-41.6843,174.6138]]],
    ['-36.85,174.76','-43.53,172.64',[...AKL_APPROACH,[-37.5,178.5],[-37.7143,178.9],[-38,178.5],[-38.5,178.5],[-39.8,178.0],[-41.5,176],[-41.65,175.65],[-42.4,174.6],[-43.1,174.0],[-43.7,173.5],[-43.67,173.11]]],
    // オークランド—シドニー: ハウラキ湾北口→北岬沖→タスマン海（逆方向探索の
    // クリーンな形に合わせる。順方向探索は北岬半島をかすめていた）
    ['-36.85,174.76','-33.87,151.21',[...AKL_APPROACH,[-35.5,174.8],[-34.5,174],[-34,169],[-34,163],[-34,157]]]
    // 海岸線第2段階（2026-12-22）: 実データ海岸線で大迂回した3ペアを固定する。
    // オハ—ニコラエフスク: 樺太北端を回ってアムール河口へ。
    // テルナテ—モロタイ: ハルマヘラ西岸を北上し北岸を東へ。
    // マニラ—ダバオ: サンベルナルジノ海峡→レイテ南（スリガオ海峡）→ミンダナオ東岸。
    ,['53.59,142.95','53.14,140.73',[[54.0,143.15],[54.45,142.85],[54.35,141.95],[53.95,141.35],[53.55,140.9]]],
    ['0.79,127.38','2.05,128.32',[[1.35,127.15],[1.95,127.55],[2.35,128.0],[2.28,128.2]]],
    ['14.55,120.85','7.07,125.61',[[14,120.45],[13.55,120.95],[12.45,123.7],[12.55,123.9],[11.2,124.3],[10.6,124.55],[10.05,124.85],[9.8,125.45],[9.5,126.3],[8.6,126.8],[7.5,127],[6.9,126.45],[6.35,126.3],[6.45,125.95]]],
    // 日本本土7拠点追加監査（2027-01-01）: 鹿児島—宮崎は日向灘沿岸ゲートが無く
    // 外洋ゲート[32,132.5]経由206nm（直線48nmの4.3倍）になっていた。薩摩半島南端→
    // 大隅海峡東口→志布志湾沖→日南沖→宮崎の沿岸航路で固定する（全経由点海面上）。
    ['31.59,130.56','31.91,131.42',[[30.95,130.7],[31.0,131.15],[31.15,131.35],[31.55,131.75]]]
  ];
  const corridorOf=(a,b)=>{
    const ka=a[0].toFixed(2)+','+normLon(a[1]).toFixed(2);
    const kb=b[0].toFixed(2)+','+normLon(b[1]).toFixed(2);
    for(const [x,y,via] of CORRIDORS){
      if(ka===x&&kb===y)return via.map(q=>q.slice());
      if(ka===y&&kb===x)return via.slice().reverse().map(q=>q.slice());
    }
    return null;
  };
  // 最寄り海面点（手動航路で陸上をタップしたときのスナップ用）。見つからなければnull
  function nearestSeaPoint(lat,lon,maxDeg=3){
    if(!isLand(lat,lon))return [lat,lon];
    for(let rad=0.1;rad<=maxDeg;rad+=rad<1?0.05:0.1){
      for(let k=0;k<48;k++){
        const t=k/48*2*Math.PI,la=lat+rad*Math.sin(t),lo=normLon(lon)+rad*Math.cos(t);
        if(!isLand(la,lo))return [Number(la.toFixed(4)),Number((lo>180?lo-360:lo).toFixed(4))];
      }
    }
    return null;
  }
  function buildSeaWaypointsOneWay(start,end){
    const a=[start[0],normLon(start[1])],b=[end[0],normLon(end[1])];
    const corridor=corridorOf(a,b);
    if(corridor)return [...corridor,[end[0],end[1]]];
    const apA=approachOf(a),apB=approachOf(b);
    if(apA||apB){
      // 終点は入力座標そのまま渡す（normLon経由の浮動小数誤差を到着点へ持ち込まない）
      const inner=buildSeaWaypointsOneWay(apA?apA[apA.length-1]:start,apB?apB[apB.length-1]:end);
      const out=[];
      if(apA)out.push(...apA);
      out.push(...inner);
      if(apB)out.push(...apB.slice(0,-1).reverse(),[end[0],end[1]]);
      out[out.length-1]=[end[0],end[1]];
      return out;
    }
    const cacheKey=a.map(v=>v.toFixed(2)).join(',')+'|'+b.map(v=>v.toFixed(2)).join(',');
    if(routeCache.has(cacheKey))return routeCache.get(cacheKey).map(p=>p.slice());
    const finish=(pts)=>{
      const out=pts.slice(1).map(([lat,lon])=>[Number(lat.toFixed(4)),Number((lon>180?lon-360:lon).toFixed(4))]);
      out[out.length-1]=[end[0],end[1]]; // 到着点は入力座標そのまま
      trimCache(routeCache,4000);
      routeCache.set(cacheKey,out.map(p=>p.slice()));
      return out;
    };
    if(distOf(a,b)<0.01)return finish([a,b]);
    const exclA0=endpointExcl(a),exclB0=endpointExcl(b);
    // 短区間では端点除外量が区間全体を覆い陸上横断を見逃すため、区間長の30%を上限にする
    // （河川港の長い除外量>1度は従来どおり。コロンバンガラ―ベララベラ監査で是正）
    const segLen=distOf(a,b);
    // 上限は短区間（60nm未満）だけに掛ける。長い区間では従来の許容分が沿岸・河口の
    // 小さい陸上区間を吸収しており、厳密化すると大迂回になる（監査回帰で確認）
    const shortSeg=segLen<1;
    const exclA=exclA0>1?exclA0:(shortSeg?Math.min(exclA0+0.3,segLen*0.3):exclA0+0.3);
    const exclB=exclB0>1?exclB0:(shortSeg?Math.min(exclB0+0.3,segLen*0.3):exclB0+0.3);
    const strictA=shortSeg?Math.min(exclA0,segLen*0.3):exclA0;
    const strictB=shortSeg?Math.min(exclB0,segLen*0.3):exclB0;
    const losA=shortSeg?strictA:exclA, losB=shortSeg?strictB:exclB;
    if(!segmentCrosses(a,b,exclA,exclB))return finish([a,b]);

    const candidates=[];
    const gp=gatePath(a,b,exclA0,exclB0);
    if(gp)candidates.push(evalPath(simplify(gp,exclA,exclB,losA,losB),exclA,exclB,strictA,strictB));
    const straight=distOf(a,b);
    // ゲート経路が無い・陸地を横切る・迂回が大きい・短距離（沿岸グリッドが勝ちやすい）なら比較する
    if(!candidates.length||!candidates[0].valid||candidates[0].len>straight*1.25+1.5||straight<15){
      const grid=gridPath(a,b,exclA,exclB);
      if(grid)candidates.push(evalPath(simplify(grid,exclA,exclB,losA,losB),exclA,exclB,strictA,strictB));
      // 湾内セルに閉じ込められて届かない／ゲートも無く陸地を横切る場合は外洋成分のセルから再試行
      if(!grid||(!gp&&candidates.length&&!candidates[candidates.length-1].valid)){
        const grid2=gridPath(a,b,exclA,exclB,true);
        if(grid2)candidates.push(evalPath(simplify(grid2,exclA,exclB,losA,losB),exclA,exclB,strictA,strictB));
      }
    }
    if(!candidates.length)return finish(repairPath([a,b],exclA,exclB));
    // 陸地を横切る候補は修復してから、長さ＋陸上ペナルティで選ぶ
    // （有効だが大迂回の経路より、修復で直る短い経路を優先するため）
    for(let i=0;i<candidates.length;i++){
      if(!candidates[i].valid){
        const repaired=evalPath(repairPath(candidates[i].pts,exclA,exclB),exclA,exclB,strictA,strictB);
        if(pathScore(repaired)<pathScore(candidates[i]))candidates[i]=repaired;
      }
      candidates[i].score=pathScore(candidates[i]);
    }
    candidates.sort((x,y)=>x.score-y.score);
    let chosen=candidates[0];
    // 端点許容分の中に陸地が残る場合は、厳密な除外量で修復を試みる（海上の端点へのかすめ対策）
    if(chosen.strictLandLen>0.03){ // 閾値は沿岸ゲート列を飛ばす近道（厳密陸上0.079度）を拾う水準（2026-12-22）
      const sA=exclA>1?exclA:strictA,sB=exclB>1?exclB:strictB;
      const repaired=evalPath(repairPath(chosen.pts,sA,sB),exclA,exclB,strictA,strictB);
      if(repaired.strictLandLen<chosen.strictLandLen&&pathScore(repaired)<=pathScore(chosen)+2)chosen=repaired;
    }
    return finish(chosen.pts);
  }

  // 方向非対称の解消: 両方向を計算し、長さ＋陸上ペナルティの小さい方を採用する。
  // 採用結果は入力座標の完全一致キーでキャッシュする（片方向キャッシュが効いても
  // 毎回スコア計算の線分走査が走っていた分を省く。返り値はコピーで従来どおり）
  const routePairCache=new Map();
  // sea/ferry辺のウェイポイント焼き込み表（data/sea-route-waypoints.js、軽量化2026-12-29）。
  // 値は生成時点の buildSeaWaypoints 出力そのものなので、拠点間辺の冷間生成
  // （456辺で約1.6秒）を省いても描画・航行の結果は不変。逆方向が順方向の
  // 反転と一致しない6辺は逆方向エントリを持ち、それ以外は反転で導出する。
  // 表が未読込のページ（戦術画面）では従来どおり計算する。鮮度は
  // tools/build-sea-route-nm.js --check が再計算と照合する。
  let bakedIndex=null,bakedSource=null;
  const bakedWaypoints=(key)=>{
    const table=global.SolomonSeaRouteWaypoints;
    if(!table||typeof table!=='object')return null;
    if(bakedSource!==table){
      bakedSource=table;bakedIndex=new Map();
      const coordKey=(a,b)=>a[0]+','+a[1]+'|'+b[0]+','+b[1];
      // 辞書順方向を先に登録し、逆方向エントリ（不一致6辺）で上書きする
      const entries=Object.entries(table).sort(([x],[y])=>{
        const xr=x.split('|'),yr=y.split('|');
        return (xr[0]>xr[1]?1:0)-(yr[0]>yr[1]?1:0);});
      for(const [,pts] of entries){
        // 壊れたエントリ（null点・非数値）は例外にせず計算フォールバックへ回す（監査2026-12-29）
        if(!Array.isArray(pts)||pts.length<2
          ||!pts.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])))continue;
        const startPt=pts[0],endPt=pts[pts.length-1];
        bakedIndex.set(coordKey(startPt,endPt),pts.slice(1));
        const revKey=coordKey(endPt,startPt);
        if(!bakedIndex.has(revKey)){
          bakedIndex.set(revKey,[...pts.slice(1,-1)].reverse().concat([startPt]));
        }
      }
    }
    return bakedIndex.get(key)||null;
  };
  // 焼き込み表・キャッシュを使わない再計算（監査用。スモークが表の鮮度を
  // 自己照合にならない形で検証するために使う。監査2026-12-29）
  function computeSeaWaypoints(start,end){
    const fwd=buildSeaWaypointsOneWay(start,end);
    const revRaw=buildSeaWaypointsOneWay(end,start);
    const rev=revRaw.slice(0,-1).reverse(); rev.push([end[0],end[1]]);
    const score=(pts)=>{let len=0,land=0,prev=[start[0],start[1]];
      pts.forEach((q)=>{const info=segmentLand(prev,q,0.4,0.4);len+=info.len;land+=info.landLen;prev=q;});
      return len+land*10;};
    const chosen=score(rev)<score(fwd)-0.01?rev:fwd;
    return chosen;
  }
  function buildSeaWaypoints(start,end){
    const key=start[0]+','+start[1]+'|'+end[0]+','+end[1];
    const cached=routePairCache.get(key);
    if(cached)return cached.map(p=>p.slice());
    const baked=bakedWaypoints(key);
    if(baked){
      const out=baked.map(p=>p.slice());
      trimCache(routePairCache,4000);
      routePairCache.set(key,out.map(p=>p.slice()));
      return out;
    }
    const chosen=computeSeaWaypoints(start,end);
    trimCache(routePairCache,4000);
    routePairCache.set(key,chosen.map(p=>p.slice()));
    return chosen;
  }
  global.SolomonSeaRoute={isLand,segmentCrossesLand,segmentLand,buildSeaWaypoints,nearestSeaPoint,
    _auditComputeSeaWaypoints:computeSeaWaypoints,
    // 監査用: コリドー・アプローチ経由点列（スモークで陸上横断を機械検証する）
    _auditCorridors:CORRIDORS.map(([x,y,via])=>({from:x,to:y,via:via.map(q=>q.slice())})),
    _auditApproaches:Object.entries(PORT_APPROACH).map(([k,v])=>({at:k,via:(Array.isArray(v[0])?v:[v]).map(q=>q.slice())})),
    _auditGates:GATES.map(g=>g.slice()),
    // 監査用: 沿岸グリッド範囲（戦略マップ投影範囲と一致することの機械検証用）
    _auditGridBounds:{minLat:MIN_LAT,maxLat:MAX_LAT,minLon:MIN_LON,maxLon:MAX_LON,step:STEP}};
})(typeof window!=='undefined'?window:globalThis);
