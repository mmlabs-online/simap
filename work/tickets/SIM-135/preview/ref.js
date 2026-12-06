const { chromium } = require('playwright');
const fs = require('fs');
const root = '/home/user/simap/public/sprites/';
const png = 'data:image/png;base64,' + fs.readFileSync(root + 'office.png').toString('base64');
const atlas = JSON.parse(fs.readFileSync(root + 'office.json'));
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ deviceScaleFactor: 2 });
  await p.setContent('<body style="margin:0"><canvas id=c></canvas></body>');
  await p.evaluate(async ({ png, atlas }) => {
    const F = atlas.frames || atlas;
    const img = new Image(); img.src = png; await img.decode();
    const C = { g:'#8fa98a', G:'#647f62', r:'#d64a52', R:'#a8343c', p:'#f2a7a7', b:'#c98a4b', B:'#a86d36', k:'#3a2a20', w:'#ffffff', W:'#e9ecef', a:'#a9c2d4', A:'#7b9bb2', s:'#c9d3db', n:'#7fa0a8', N:'#5f8088', c:'#e8b8a0', i:'#fffaf2' };
    const mk = (bg, items, extra) => { const t=document.createElement('canvas'); t.width=t.height=32; const x=t.getContext('2d');
      x.fillStyle=bg; x.fillRect(0,0,32,32); if (extra) extra((a,b2,w,h,c)=>{x.fillStyle=c;x.fillRect(a,b2,w,h)});
      for (const [m,ox,oy] of items) m.forEach((row,y)=>[...row].forEach((ch,xx)=>{ if(C[ch]){x.fillStyle=C[ch]; x.fillRect((ox+xx)%32,(oy+y)%32,1,1);} }));
      return t; };
    const holly = ['.g.....g.','ggg...ggg','gGgg.ggGg','.gGgrgGg.','..ggrrgg.','....rR...'];
    const pine = ['..n..','.nNn.','n.N.n','.nNn.','..N..'];
    const bow = ['rr...rr','rrr.rrr','.rrRrr.','..r.r..','.r...r.'];
    const berry = ['r.','rR'];
    const flake = ['...a...','.a.a.a.','..aAa..','aaAAAaa','..aAa..','.a.a.a.','...a...'];
    const flakeS = ['.a.','aAa','.a.'];
    const fpine = ['..A..','.aAa.','a.A.a','.aAa.','a.A.a','..A..'];
    const sberry = ['s.','.s'];
    const D = {0:['AAA','A.A','A.A','A.A','AAA'],2:['AAA','..A','AAA','A..','AAA'],7:['AAA','..A','.A.','.A.','.A.']};
    const y2027 = [0,1,2,3,4].map(y=>[...'2027'].map(d=>D[d][y]+'.').join(''));
    const ginger = ['....rr...','...rrrr.w','..WWWWW..','...bbb...','..bkbkb..','..cbbbc..','bbbbibbbb','.bbbrbbb.','..bbibb..','..bb.bb..','.bbb.bbb.'];
    const speck = ['B'], dotR=['r'];
    const T = [
      ['Holly & quả đỏ (Christmas)', mk('#faf6ee', [[holly,2,3],[pine,21,4],[bow,18,20],[berry,6,22],[berry,26,14],[berry,13,14],[['r'],29,29]])],
      ['Holly thưa (Christmas)', mk('#faf6ee', [[holly,11,11],[berry,3,4],[berry,25,24],[['r'],27,5],[['r'],5,27]])],
      ['Tuyết xanh băng (Winter)', mk('#f4f6f8', [[flake,3,4],[flakeS,22,22],[fpine,21,5],[sberry,10,24],[['s'],28,15],[['s'],15,16]])],
      ['Tuyết 2027 (New Year)', mk('#f4f6f8', [[y2027,8,13],[flakeS,3,3],[flakeS,26,25],[['a'],27,6],[['s'],5,26],[['a'],15,22]])],
      ['Bánh gừng (Christmas)', mk('#fbf7f0', [[ginger,11,10],[speck,4,5],[speck,25,4],[dotR,7,26],[speck,27,24],[dotR,24,15],[speck,16,28],[dotR,3,16]])],
      ['Nhà bánh gừng – viền kem', mk('#d29a62', [[['r'],15,15],[['w'],7,7],[['w'],23,23],[['r'],23,7],[['r'],7,23]], (r)=>{ for(let x=0;x<32;x++){ const y=(x%4<2)?1:2; r(x,y,1,1,'#ffffff'); r(x,y+28,1,1,'#ffffff'); r(y,x,1,1,'#ffffff'); r(y+28,x,1,1,'#ffffff'); } r(0,0,32,1,'#b98450'); r(0,0,1,32,'#b98450'); })],
    ];
    const S=3, TW=5, TH=4, PW=TW*32, PH=TH*32+14, COLS=3, GAP=8, rows=Math.ceil(T.length/COLS);
    const c=document.getElementById('c'); c.width=(COLS*(PW+GAP)+GAP)*S; c.height=(rows*(PH+GAP)+GAP+16)*S;
    const g=c.getContext('2d'); g.imageSmoothingEnabled=false; g.scale(S,S);
    g.fillStyle='#f4f5f7'; g.fillRect(0,0,c.width,c.height);
    g.fillStyle='#2a3140'; g.font='bold 8px sans-serif'; g.fillText('Sàn theo design tham khảo (pixel art, bản nháp)', GAP, 11);
    const draw=(key,tx,ty,ox,oy)=>{const f=F[key]; if(!f) return; g.drawImage(img,f.x,f.y,f.w,f.h,ox+tx*32+f.anchor[0],oy+ty*32+f.anchor[1],f.w,f.h);};
    T.forEach(([name,t],i)=>{ const col=i%COLS,row=Math.floor(i/COLS); const ox=GAP+col*(PW+GAP), oy=16+GAP+row*(PH+GAP);
      for(let y=0;y<TH;y++)for(let x=0;x<TW;x++) g.drawImage(t,ox+x*32,oy+y*32);
      draw('desk.single.s',1,1,ox,oy); draw('device.monitor.s',1,1,ox,oy); draw('chair.office.n',1,2,ox,oy); draw('chair.office.n',2,2,ox,oy);
      g.fillStyle='#2a3140'; g.font='7px sans-serif'; g.fillText(`${String.fromCharCode(65+i)}. ${name}`, ox, oy+TH*32+9); });
    // zoomed single tiles strip
  }, { png, atlas });
  await p.locator('#c').screenshot({ path: '/home/user/simap/.cache/floor-ref-preview.png' });
  await b.close();
})();
