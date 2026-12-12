// CSS/JS変更時にバージョンクエリを自動更新: node tools/bump-version.js
const fs=require('fs');const v='v='+new Date().toISOString().slice(0,10).replace(/-/g,'')+'-'+Date.now().toString(36);
for(const f of ['strategic.html','index.html']){let s=fs.readFileSync(f,'utf8');s=s.replace(/\?v=[A-Za-z0-9-]+/g,'?'+v);fs.writeFileSync(f,s);}
console.log('version:',v);
