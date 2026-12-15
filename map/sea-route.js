// 海上航路探索: Natural Earth海岸線ポリゴン上で陸地を避けるウェイポイントを生成する
(function(global){
  const STEP=0.75, MIN_LAT=-46, MAX_LAT=58, MIN_LON=66, MAX_LON=246; // 豪州南岸・タスマニア・NZ南島回り航路のため南緯46度まで
  const normLon=(lon)=>lon<-30?lon+360:lon;
  let rings=null, landGrid=null; const routeCache=new Map();
  function ensureRings(){
    if(rings)return rings;
    rings=(global.SolomonCoastline||[]).map(flat=>{
      const pts=[];let minLat=90,maxLat=-90,minLon=999,maxLon=-999;
      for(let i=0;i<flat.length;i+=2){const lat=flat[i],lon=normLon(flat[i+1]);pts.push([lat,lon]);minLat=Math.min(minLat,lat);maxLat=Math.max(maxLat,lat);minLon=Math.min(minLon,lon);maxLon=Math.max(maxLon,lon);}
      return {pts,minLat,maxLat,minLon,maxLon};
    });
    return rings;
  }
  function isLand(lat,lon){
    lon=normLon(lon);
    for(const r of ensureRings()){
      if(lat<r.minLat||lat>r.maxLat||lon<r.minLon||lon>r.maxLon)continue;
      let inside=false;const p=r.pts;
      for(let i=0,j=p.length-1;i<p.length;j=i++){
        const [yi,xi]=p[i],[yj,xj]=p[j];
        if(((yi>lat)!==(yj>lat))&&(lon<(xj-xi)*(lat-yi)/((yj-yi)||1e-9)+xi))inside=!inside;
      }
      if(inside)return true;
    }
    return false;
  }
  function segmentCrossesLand(a,b){
    const dLat=b[0]-a[0];let dLon=normLon(b[1])-normLon(a[1]);if(dLon>180)dLon-=360;if(dLon<-180)dLon+=360;
    const steps=Math.max(2,Math.ceil(Math.hypot(dLat,dLon)/0.22));
    for(let i=1;i<steps;i++){const t=i/steps;if(isLand(a[0]+dLat*t,normLon(a[1])+dLon*t))return true;}
    return false;
  }
  function ensureGrid(){
    if(landGrid)return landGrid;
    const rows=Math.floor((MAX_LAT-MIN_LAT)/STEP)+1, cols=Math.floor((MAX_LON-MIN_LON)/STEP)+1;
    landGrid={rows,cols,cells:new Uint8Array(rows*cols)};
    for(let r=0;r<rows;r++)for(let c=0;c<cols;c++)landGrid.cells[r*cols+c]=isLand(MIN_LAT+r*STEP,MIN_LON+c*STEP)?1:0;
    return landGrid;
  }
  const cellOf=(lat,lon)=>({r:Math.max(0,Math.min(ensureGrid().rows-1,Math.round((lat-MIN_LAT)/STEP))),c:Math.max(0,Math.min(ensureGrid().cols-1,Math.round((normLon(lon)-MIN_LON)/STEP)))});
  function nearestSea(cell){
    const g=ensureGrid();if(!g.cells[cell.r*g.cols+cell.c])return cell;
    for(let rad=1;rad<24;rad++)for(let dr=-rad;dr<=rad;dr++)for(let dc=-rad;dc<=rad;dc++){
      if(Math.max(Math.abs(dr),Math.abs(dc))!==rad)continue;
      const r=cell.r+dr,c=cell.c+dc;
      if(r>=0&&c>=0&&r<g.rows&&c<g.cols&&!g.cells[r*g.cols+c])return{r,c};
    }
    return cell;
  }
  const GATES=[[34.2,129.2],[33.95,130.95],[33.2,132.1],[34.6,135.0],[35.0,139.8],[41.3,141.3],[43.5,142.0],[45.7,142.0],[39.5,121.8],[37.5,122.5],[31.0,122.8],[26.0,120.0],[22.2,114.5],[20.0,110.2],[16.0,112.0],[8.0,109.5],[5.8,105.8],[1.3,104.0],[6.0,97.5],[10.0,92.5],[13.5,100.8],[18.5,121.8],[21.9,120.8],[24.5,124.5],[27.5,129.5],[30.5,131.0],[34.0,138.8],[38.0,142.5],[42.0,144.5],[-8.5,115.5],[-6.0,105.8],[0.5,104.5],[3.5,108.0],[-2.5,131.0],[-5.5,147.0],[-9.5,160.0],[-15.0,167.5],[20.0,157.0],[13.5,145.0],[35.0,150.0],[-35.0,150.0],[-1.0,140.0],[-0.5,147.0],[-3.5,150.0],[-6.0,152.5],[-35.5,115.0],[-38.0,128.0],[-38.5,142.0],[-37.0,150.0],[-10.0,142.0]]; // ビスマルク海・ニューギニア北岸・豪州南岸ゲート
  function gatePath(a,b){
    const nodes=[a,...GATES,b],dist=new Map([[0,0]]),prev=new Map(),open=[0],seen=new Set();
    while(open.length){let bi=0;for(let i=1;i<open.length;i++)if((dist.get(open[i])||1e9)<(dist.get(open[bi])||1e9))bi=i;const cur=open.splice(bi,1)[0];if(seen.has(cur))continue;seen.add(cur);if(cur===nodes.length-1){const path=[];let k=cur;while(k!=null){path.push(nodes[k]);k=prev.get(k);}return path.reverse().slice(1);}
      for(let n=0;n<nodes.length;n++){if(n===cur||seen.has(n))continue;const d=Math.hypot(nodes[cur][0]-nodes[n][0],nodes[cur][1]-nodes[n][1]);if(d>20||segmentCrossesLand(nodes[cur],nodes[n]))continue;const nd=(dist.get(cur)||0)+d;if(nd<(dist.get(n)??1e9)){dist.set(n,nd);prev.set(n,cur);open.push(n);}}}
    return null;
  }
  function buildSeaWaypoints(start,end){
    const a=[start[0],normLon(start[1])],b=[end[0],normLon(end[1])];const cacheKey=a.map(v=>v.toFixed(2)).join(',')+'|'+b.map(v=>v.toFixed(2)).join(',');if(routeCache.has(cacheKey))return routeCache.get(cacheKey).map(p=>p.slice());const finish=(pts)=>{if(routeCache.size>4000)routeCache.clear();routeCache.set(cacheKey,pts.map(p=>p.slice()));return pts;};
    if(!segmentCrossesLand(a,b))return finish([end]);
    const gp=gatePath(a,b);
    const pathLen=(pts)=>{let d=0,prev=a;for(const q of pts){d+=Math.hypot(q[0]-prev[0],normLon(q[1])-prev[1]);prev=[q[0],normLon(q[1])];}return d;};
    // ゲート経路が直線距離の1.6倍を超える大迂回なら、沿岸グリッド経路と比較して短い方を採る
    if(gp&&pathLen(gp)<=Math.hypot(b[0]-a[0],b[1]-a[1])*1.6)return finish(gp.map(([lat,lon])=>[lat,lon>180?lon-360:lon]));
    const g=ensureGrid(),s=nearestSea(cellOf(a[0],a[1])),t=nearestSea(cellOf(b[0],b[1]));
    const key=(r,c)=>r*g.cols+c, open=[key(s.r,s.c)], came=new Map(), score=new Map([[key(s.r,s.c),0]]), seen=new Set();
    const h=(r,c)=>Math.hypot(r-t.r,c-t.c);
    while(open.length){
      let bi=0;for(let i=1;i<open.length;i++)if((score.get(open[i])||1e9)+h(Math.floor(open[i]/g.cols),open[i]%g.cols)<(score.get(open[bi])||1e9)+h(Math.floor(open[bi]/g.cols),open[bi]%g.cols))bi=i;
      const cur=open.splice(bi,1)[0];if(seen.has(cur))continue;seen.add(cur);
      const r=Math.floor(cur/g.cols),c=cur%g.cols;
      if(r===t.r&&c===t.c){
        const path=[];let k=cur;
        while(k!=null){path.push([MIN_LAT+Math.floor(k/g.cols)*STEP,MIN_LON+(k%g.cols)*STEP]);k=came.get(k);}
        path.reverse();
        const pts=[a,...path,b],simple=[pts[0]];let i=0;
        while(i<pts.length-1){let j=pts.length-1;while(j>i+1&&segmentCrossesLand(pts[i],pts[j]))j--;simple.push(pts[j]);i=j;}
        const gridPts=simple.slice(1).map(([lat,lon])=>[Number(lat.toFixed(3)),Number((lon>180?lon-360:lon).toFixed(3))]);
        const gridCrosses=gridPts.some((q,i)=>segmentCrossesLand(i===0?a:gridPts[i-1],q));
        if(gp&&(gridCrosses||pathLen(gp)<=pathLen(gridPts)))return finish(gp.map(([lat,lon])=>[lat,lon>180?lon-360:lon]));
        return finish(gridPts);
      }
      for(const [dr,dc] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
        const nr=r+dr,nc=c+dc;if(nr<0||nc<0||nr>=g.rows||nc>=g.cols||g.cells[nr*g.cols+nc])continue;
        const nk=key(nr,nc),ns=(score.get(cur)||0)+Math.hypot(dr,dc);
        if(ns<(score.get(nk)??1e9)){score.set(nk,ns);came.set(nk,cur);open.push(nk);}
      }
    }
    if(gp)return finish(gp.map(([lat,lon])=>[lat,lon>180?lon-360:lon]));
    return finish([end]);
  }
  global.SolomonSeaRoute={isLand,segmentCrossesLand,buildSeaWaypoints};
})(typeof window!=='undefined'?window:globalThis);
