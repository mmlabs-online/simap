const { chromium } = require('playwright');
const fs = require('fs');
const root = '/home/user/simap/public/sprites/';
const png = 'data:image/png;base64,' + fs.readFileSync(root + 'office.png').toString('base64');
const atlas = JSON.parse(fs.readFileSync(root + 'office.json'));
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ deviceScaleFactor: 2 });
  await p.setContent('<body style="margin:0;background:#f4f5f7"><canvas id=c></canvas></body>');
  await p.evaluate(async ({ png, atlas }) => {
    const F = atlas.frames || atlas;
    const img = new Image(); img.src = png; await img.decode();
    const lavender = ['#d3cdea', '#cbc4e5', '#bcb3db'];
    const NEW = [
      ['floor.mint', 'Mint', ['#d3ebdf', '#c8e3d6', '#b4d5c5']],
      ['floor.sky', 'Sky blue', ['#d2e3f3', '#c6daee', '#b1c9e2']],
      ['floor.sand', 'Sand', ['#efe4cb', '#e7dabd', '#d7c7a4']],
      ['floor.peach', 'Peach', ['#f4dbd1', '#eccfc3', '#dfbaab']],
      ['floor.grey', 'Light grey', ['#e5e4e1', '#dbd9d5', '#c9c6c0']],
    ];
    const S = 3, TW = 5, TH = 4, PW = TW * 32, PH = TH * 32 + 14, COLS = 5, GAP = 8;
    const panels = [['floor.wood','Wood (có sẵn)'],['floor.carpet','Carpet (có sẵn)'],['floor.carpet.alt','Carpet alt (có sẵn)'],['floor.lavender','Lavender (có sẵn)'],null, ...NEW.map(n=>[n[0], n[1]+' (mới)', n[2]])];
    const c = document.getElementById('c');
    const rows = 2;
    c.width = (COLS * (PW + GAP) + GAP) * S; c.height = (rows * (PH + GAP) + GAP + 14) * S;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.scale(S, S);
    g.fillStyle = '#f4f5f7'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#2a3140'; g.font = 'bold 8px sans-serif';
    g.fillText('Hàng trên: 4 sàn hiện có · Hàng dưới: 5 màu đề xuất cho SIM-135', GAP, 10);
    // build tile canvas for a recoloured lavender
    const fr = F['floor.lavender'];
    const tile = (tones) => {
      const t = document.createElement('canvas'); t.width = t.height = 32;
      const x = t.getContext('2d'); x.drawImage(img, fr.x, fr.y, 32, 32, 0, 0, 32, 32);
      if (!tones) return t;
      const d = x.getImageData(0, 0, 32, 32);
      const hex = (i) => '#' + [0,1,2].map(k => d.data[i+k].toString(16).padStart(2,'0')).join('');
      const rgb = (h) => [1,3,5].map(k => parseInt(h.slice(k,k+2),16));
      for (let i = 0; i < d.data.length; i += 4) {
        const j = lavender.indexOf(hex(i));
        if (j >= 0) { const [r,gg,bb] = rgb(tones[j]); d.data[i]=r; d.data[i+1]=gg; d.data[i+2]=bb; }
      }
      x.putImageData(d, 0, 0); return t;
    };
    const draw = (key, tx, ty, ox, oy) => { const f = F[key]; g.drawImage(img, f.x, f.y, f.w, f.h, ox + tx*32 + f.anchor[0], oy + ty*32 + f.anchor[1], f.w, f.h); };
    panels.forEach((pn, i) => {
      if (!pn) return;
      const col = i % COLS, row = Math.floor(i / COLS);
      const ox = GAP + col * (PW + GAP), oy = 16 + GAP + row * (PH + GAP);
      const t = pn[2] ? tile(pn[2]) : (() => { const f = F[pn[0]]; const t = document.createElement('canvas'); t.width=t.height=32; t.getContext('2d').drawImage(img,f.x,f.y,32,32,0,0,32,32); return t; })();
      for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) g.drawImage(t, ox + x*32, oy + y*32);
      draw('desk.single.s', 1, 1, ox, oy); draw('device.monitor.s', 1, 1, ox, oy);
      draw('chair.office.n', 1, 2, ox, oy); draw('chair.office.n', 2, 2, ox, oy);
      if (F['plant']) draw('plant', 4, 0, ox, oy);
      g.fillStyle = '#2a3140'; g.font = '7px sans-serif'; g.fillText(pn[1], ox, oy + TH*32 + 9);
    });
  }, { png, atlas });
  await p.locator('#c').screenshot({ path: '/home/user/simap/.cache/floor-preview.png' });
  await b.close();
})();
