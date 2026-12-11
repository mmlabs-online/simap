import json,struct
D='/tmp/claude-0/s/972799141425/scratchpad/design'
d=json.load(open('/home/user/simap/public/sprites/office.json')); f=d.get('frames',d)
IMW=struct.unpack('>II',open(D+'/office.png','rb').read()[16:24])[0]
def spr(k,x,y,s=2):
    r=f[k]; return f'<div class="sprite" style="position:absolute;left:{x}px;top:{y}px;width:{r["w"]*s}px;height:{r["h"]*s}px;background-position:-{r["x"]*s}px -{r["y"]*s}px;background-size:{IMW*s}px auto"></div>'
CSS='''
:root{--font-app-sans:"Be Vietnam Pro";--font-serif:"Fraunces"}
*{box-sizing:border-box}
body{margin:0;font-family:"Be Vietnam Pro",sans-serif;background:#e9ebe4;color:var(--color-text-primary);padding:32px}
h1.sheet{font-size:22px;margin:0 0 4px} p.sub{margin:0 0 24px;color:var(--color-text-secondary);font-size:14px}
.row{display:flex;gap:28px;align-items:flex-start}
.opt{width:560px}
.opt h2{font-size:16px;margin:0 0 4px}.opt .why{font-size:13px;color:var(--color-text-secondary);margin:0 0 10px;min-height:56px}
.stage{position:relative;height:600px;border-radius:12px;overflow:hidden;background:var(--color-canvas);border:1px solid var(--color-border)}
.stage .hdr{height:52px;background:#fff;border-bottom:1px solid var(--color-border);display:flex;align-items:center;gap:10px;padding:0 16px}
.stage .logo{width:28px;height:28px;border-radius:6px;background:#a8603a}
.stage .bar{height:10px;border-radius:5px;background:#e3e6df}
.stage .body{padding:20px;display:grid;grid-template-columns:2fr 1fr;gap:14px}
.stage .blk{background:#fff;border:1px solid var(--color-border);border-radius:10px;height:160px}
.scrim{position:absolute;inset:0;background:var(--color-scrim);display:flex;align-items:center;justify-content:center;padding:16px}
.x{position:absolute;top:10px;right:10px;width:36px;height:36px;border:0;border-radius:8px;background:transparent;display:grid;place-items:center;color:var(--color-text-secondary)}
.sprite{background-image:url(office.png);image-rendering:pixelated;background-repeat:no-repeat}
.btn-px{display:inline-flex;align-items:center;justify-content:center;height:44px;padding:0 22px;border:0;border-radius:8px;background:var(--color-pixel-primary);color:#fff;font:600 14px/20px "Be Vietnam Pro";box-shadow:var(--shadow-pixel)}
.chip-px{font:600 12px/18px ui-monospace,monospace;padding:1px 8px;background:#fff;color:var(--color-text-pixel);box-shadow:0 -2px 0 0 var(--px-outline),0 2px 0 0 var(--px-outline),-2px 0 0 0 var(--px-outline),2px 0 0 0 var(--px-outline)}
.serif{font-family:"Fraunces",Georgia,serif;font-style:italic;font-weight:400;color:var(--color-pixel-primary)}
ul.notes{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px}
ul.notes li{display:flex;gap:10px;font-size:14px;line-height:20px;color:var(--color-text-pixel)}
ul.notes li::before{content:"";flex:none;width:8px;height:8px;margin-top:6px;background:var(--color-pixel-primary)}
.a{position:relative;width:420px;max-width:100%;background:var(--color-cream);border-radius:16px;box-shadow:var(--shadow-dialog);overflow:hidden}
.a .scene{position:relative;height:132px;overflow:hidden;background:linear-gradient(to bottom,var(--px-wall) 0 62%,var(--px-outline) 62% calc(62% + 3px),#eadfca calc(62% + 3px) 100%)}
.a .x{background:rgba(255,255,255,.85);z-index:2}
.a .scene>div:nth-last-child(-n+2){left:auto!important}
.a .scene>div:nth-last-child(2){right:62px}
.a .scene>div:nth-last-child(1){right:6px}
.a .strip{display:flex;align-items:center;gap:8px;padding:8px 20px;background:var(--color-tile);border-top:1px solid var(--color-divider);border-bottom:1px solid var(--color-divider);color:var(--color-text-pixel);font:600 12px/20px "Be Vietnam Pro";letter-spacing:.04em;text-transform:uppercase}
.a .mark{width:8px;height:8px;background:var(--color-pixel-primary)}
.a .content{padding:18px 20px 8px}
.a h3{margin:0 0 12px;font:600 22px/30px "Be Vietnam Pro";color:var(--color-text-pixel)}
.a .foot{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 20px 20px}
.hint{font-size:12px;color:var(--color-text-secondary)}
.b{position:relative;width:440px;background:#fff;border:4px solid var(--color-pixel-primary);box-shadow:var(--shadow-pixel),var(--shadow-dialog)}
.b .top{display:flex;gap:14px;align-items:center;padding:20px 48px 14px 20px;background:var(--color-tile);border-bottom:2px dashed var(--color-border-strong)}
.b .eyebrow{font:600 12px/20px "Be Vietnam Pro";text-transform:uppercase;letter-spacing:.06em;color:var(--color-pixel-primary)}
.b h3{margin:6px 0 0;font:600 20px/28px "Be Vietnam Pro";color:var(--color-text-pixel)}
.b .content{padding:16px 20px}
.b .foot{display:flex;justify-content:flex-end;padding:0 20px 20px}
.c{position:relative;width:400px;background:#fff;border-radius:16px;box-shadow:var(--shadow-dialog);padding:22px 22px 20px}
.c .head{display:flex;gap:12px;align-items:center;margin-bottom:14px;padding-right:32px}
.c .ico{width:56px;height:56px;border-radius:12px;background:var(--color-tile);display:grid;place-items:center;box-shadow:inset 0 0 0 1px var(--color-divider);overflow:hidden}
.c .eyebrow{font:500 13px "Be Vietnam Pro";color:var(--color-text-secondary)}
.c h3{margin:2px 0 0;font:600 20px/28px "Be Vietnam Pro"}
.c .foot{display:flex;justify-content:space-between;align-items:center;margin-top:18px}
.c .btn-px{background:var(--color-workspace-action);box-shadow:0 4px 0 #8f3417}
.reco{display:inline-block;font:600 11px "Be Vietnam Pro";background:var(--color-pixel-primary);color:#fff;padding:2px 8px;border-radius:99px;margin-left:6px;vertical-align:2px}
'''
HEAD=f'<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="static/chunks/0z0_b99yegdq5.css"><link rel="stylesheet" href="tokens.css"><style>{CSS}</style></head><body>'
X='<button class="x" aria-label="Close"><svg width="18" height="18" viewBox="0 0 18 18"><path d="M4 4l10 10M14 4L4 14" stroke="currentColor" stroke-width="2"/></svg></button>'
notes='<ul class="notes"><li>Your cookie balance now sits in the header, next to the theme switch.</li><li>The Online list on the check-in view is tidier: same-width cards, Thanks inside the card.</li><li>Announcements now open as a pop-up. Re-read them any time from Help → What\'s new.</li></ul>'
def stage(inner,h=None,style=''):
    hs=f'height:{h}px;' if h else ''
    return f'<div class="stage" style="{hs}{style}"><div class="hdr"><div class="logo"></div><div class="bar" style="width:80px"></div><div style="flex:1"></div><div class="bar" style="width:120px"></div></div><div class="body"><div class="blk"></div><div class="blk"></div><div class="blk"></div><div class="blk"></div></div><div class="scrim">{inner}</div></div>'
scene=spr('window.double',36,10)+spr('whiteboard',150,2)+spr('lamp.floor',2,36)+spr('plant.tall',262,30)+spr('counter.coffee',318,20)
A=f'''<div class="a">{X}<div class="scene">{scene}</div><div class="strip"><span class="mark"></span>What's new<span style="flex:1"></span><span class="chip-px" style="text-transform:none;letter-spacing:0">v0.3.7</span></div><div class="content"><h3>simap 0.3.7 is <span class="serif">here</span></h3>{notes}</div><div class="foot"><span class="hint">Read again: Help → What's new</span><button class="btn-px">Got it</button></div></div>'''
B=f'''<div class="b">{X}<div class="top"><div style="position:relative;width:64px;height:48px;flex:none">{spr('whiteboard',0,0,1)}</div><div><div class="eyebrow">What's new &nbsp;<span class="chip-px" style="letter-spacing:0;text-transform:none">v0.3.7</span></div><h3>simap 0.3.7 is here</h3></div></div><div class="content">{notes}</div><div class="foot"><button class="btn-px">Got it</button></div></div>'''
C=f'''<div class="c">{X}<div class="head"><div class="ico"><div style="position:relative;width:35px;height:57px">{spr('plant.small',0,0,1)}</div></div><div><div class="eyebrow">What's new · v0.3.7</div><h3>simap 0.3.7 is here</h3></div></div>{notes}<div class="foot"><span class="hint">Help → What's new</span><button class="btn-px">Got it</button></div></div>'''
opts=[('A · Office notice board <span class="reco">Recommended</span>','A small pixel office scene on top (window, whiteboard, plant, coffee), then the cream "arrival" card with the tile strip and the green pixel button. Matches the sign-in / check-in welcome look.',A),
('B · Pixel frame','The 4 px pixel-green frame with a pixel drop shadow (as the sign-in frame). More "game", heavier border; the whiteboard sprite as the icon.',B),
('C · Clean card + sprite icon','Closest to today but calmer: UI-kit card, a sprite in the icon tile, orange action button. Least "game".',C)]
open(D+'/page.html','w').write(HEAD+'<h1 class="sheet">BUG-023 · "What\'s new" pop-up: 3 design directions</h1><p class="sub">simap tokens, the cream / tile / pixel-green "arrival" style and real office sprites. Sample text shows what a good announcement looks like.</p><div class="row">'+''.join(f'<div class="opt"><h2>{t}</h2><p class="why">{w}</p>{stage(i)}</div>' for t,w,i in opts)+'</div></body></html>')
open(D+'/mobile.html','w').write(HEAD.replace('padding:32px','padding:0')+'<div style="width:390px">'+stage(A,780,'border-radius:0;border:0')+'</div></body></html>')
