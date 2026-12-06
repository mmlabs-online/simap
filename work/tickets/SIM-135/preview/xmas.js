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
    const mk = (fn) => { const t = document.createElement('canvas'); t.width = t.height = 32; const x = t.getContext('2d'); const r = (a,b,w,h,c)=>{x.fillStyle=c;x.fillRect(a,b,w,h)}; fn(r); return t; };
    const px = (r, pts, c) => pts.forEach(([a,b]) => r(a,b,1,1,c));
    const flake = (r, cx, cy, c) => { r(cx-2,cy,5,1,c); r(cx,cy-2,1,5,c); px(r,[[cx-1,cy-1],[cx+1,cy-1],[cx-1,cy+1],[cx+1,cy+1]],c); };
    const star = (r, cx, cy, c, k) => { r(cx-1,cy,3,1,c); r(cx,cy-1,1,3,c); if(k) px(r,[[cx,cy]],k); };
    const D = {0:['111','101','101','101','111'],2:['111','001','111','100','111'],7:['111','001','010','010','010']};
    const digits = (r, s, x0, y0, c) => [...s].forEach((d,i)=>D[d].forEach((row,y)=>[...row].forEach((v,x)=>v==='1'&&r(x0+i*4+x,y0+y,1,1,c))));
    const T = [
      ['Plaid Giáng sinh', mk(r => { r(0,0,32,32,'#d9837a'); r(0,10,32,6,'#7fae86'); r(10,0,6,32,'#7fae86'); r(10,10,6,6,'#5f9068'); r(0,25,32,1,'#f3e6d0'); r(25,0,1,32,'#f3e6d0'); r(0,4,32,1,'#c96f66'); r(4,0,1,32,'#c96f66'); })],
      ['Tuyết (snow)', mk(r => { r(0,0,32,32,'#eef3f8'); flake(r,7,8,'#c9d9ea'); flake(r,23,22,'#c9d9ea'); px(r,[[20,6],[5,24],[14,15],[28,12],[11,29]],'#d8e4f0'); px(r,[[16,3],[2,14],[26,30]],'#ffffff'); })],
      ['Kẹo gậy (candy cane)', mk(r => { r(0,0,32,32,'#f6efe6'); for (let y=0;y<32;y++) for (let x=0;x<32;x++) if (((x+y)%16)<5) r(x,y,1,1,'#e58a80'); for (let y=0;y<32;y++) for (let x=0;x<32;x++) if (((x+y)%16)===7) r(x,y,1,1,'#9cc4a2'); })],
      ['Xanh thông + đèn', mk(r => { r(0,0,32,32,'#b7d6b4'); r(0,15,32,1,'#a6c9a3'); r(15,0,1,32,'#a6c9a3'); [[5,5,'#e86a5a'],[21,7,'#f2c14e'],[9,22,'#f2c14e'],[25,24,'#5a7bd6'],[13,12,'#ffffff']].forEach(([a,b,c])=>{r(a,b,2,2,c)}); })],
      ['Đêm Giao thừa', mk(r => { r(0,0,32,32,'#3e4f78'); star(r,6,6,'#f2c14e','#fff3c4'); star(r,22,19,'#f2c14e','#fff3c4'); px(r,[[17,5],[4,20],[27,9],[12,27],[29,28],[13,14]],'#c6d0e6'); })],
      ['Confetti Năm mới', mk(r => { r(0,0,32,32,'#f7efd9'); [[3,4,'#f2c14e'],[12,2,'#e86a5a'],[22,6,'#14b8a6'],[28,15,'#5a7bd6'],[7,13,'#e86a5a'],[17,16,'#f2c14e'],[4,25,'#5a7bd6'],[13,27,'#14b8a6'],[24,26,'#e86a5a'],[27,2,'#f2c14e']].forEach(([a,b,c],i)=>r(a,b,i%2?2:1,i%2?1:2,c)); })],
      ['Vàng 2027', mk(r => { r(0,0,32,32,'#f1dfae'); r(0,31,32,1,'#e3cc8f'); r(31,0,1,32,'#e3cc8f'); digits(r,'2027',8,13,'#d4b46a'); star(r,4,4,'#fff6d8'); star(r,27,26,'#fff6d8'); })],
    ];
    const S=3, TW=5, TH=4, PW=TW*32, PH=TH*32+14, COLS=4, GAP=8, rows=Math.ceil(T.length/COLS);
    const c=document.getElementById('c'); c.width=(COLS*(PW+GAP)+GAP)*S; c.height=(rows*(PH+GAP)+GAP+16)*S;
    const g=c.getContext('2d'); g.imageSmoothingEnabled=false; g.scale(S,S);
    g.fillStyle='#f4f5f7'; g.fillRect(0,0,c.width,c.height);
    g.fillStyle='#2a3140'; g.font='bold 8px sans-serif'; g.fillText('Mẫu sàn chủ đề Christmas & New Year 2027 (bản nháp)', GAP, 11);
    const draw=(key,tx,ty,ox,oy)=>{const f=F[key]; if(!f) return; g.drawImage(img,f.x,f.y,f.w,f.h,ox+tx*32+f.anchor[0],oy+ty*32+f.anchor[1],f.w,f.h);};
    T.forEach(([name,t],i)=>{ const col=i%COLS,row=Math.floor(i/COLS); const ox=GAP+col*(PW+GAP), oy=16+GAP+row*(PH+GAP);
      for(let y=0;y<TH;y++)for(let x=0;x<TW;x++) g.drawImage(t,ox+x*32,oy+y*32);
      draw('desk.single.s',1,1,ox,oy); draw('device.monitor.s',1,1,ox,oy); draw('chair.office.n',1,2,ox,oy); draw('chair.office.n',2,2,ox,oy);
      g.fillStyle='#2a3140'; g.font='7px sans-serif'; g.fillText(`${i+1}. ${name}`, ox, oy+TH*32+9); });
  }, { png, atlas });
  await p.locator('#c').screenshot({ path: '/home/user/simap/.cache/floor-xmas-preview.png' });
  await b.close();
})();
