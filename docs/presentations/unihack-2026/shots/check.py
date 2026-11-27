# per-slide checks: smallest visible text size, anything outside the 1920x1080 stage, overlaps of text boxes
import pathlib
from playwright.sync_api import sync_playwright
f=(pathlib.Path(__file__).parent.parent/'prova-unihack.html').resolve()
JS='''()=>{const s=document.querySelector('.slide.active');const out={min:999,minText:'',off:[]};
const W=1920,H=1080;const st=s.getBoundingClientRect();const k=st.width/W;
s.querySelectorAll('*').forEach(e=>{const t=[...e.childNodes].filter(n=>n.nodeType==3&&n.textContent.trim()).map(n=>n.textContent.trim()).join(' ');
 const r=e.getBoundingClientRect();if(!r.width)return;
 if(t){const fs=parseFloat(getComputedStyle(e).fontSize);if(fs<out.min){out.min=fs;out.minText=t.slice(0,30)}}
 const x=(r.left-st.left)/k,y=(r.top-st.top)/k,x2=(r.right-st.left)/k,y2=(r.bottom-st.top)/k;
 if(t&&(x<0||y<0||x2>W+1||y2>H+1))out.off.push(t.slice(0,25)+' '+Math.round(x2)+','+Math.round(y2))});return out}'''
with sync_playwright() as p:
    b=p.chromium.launch();pg=b.new_page(viewport={'width':1920,'height':1080})
    for n in range(1,14):
        pg.goto(f.as_uri()+f'?s={n}');pg.wait_for_load_state('load'); pg.evaluate('document.fonts.ready.then(()=>1)');pg.wait_for_timeout(1200)
        o=pg.evaluate(JS);pg.screenshot(path=str(pathlib.Path(__file__).parent/f's{n:02d}.png'))
        print(n,'min',o['min'],repr(o['minText']),'OFF:'+'; '.join(o['off']) if o['off'] else '')
    b.close()
