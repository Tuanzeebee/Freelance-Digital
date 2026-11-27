import pathlib
from playwright.sync_api import sync_playwright
f=(pathlib.Path(__file__).parent.parent/'prova-unihack.html').resolve()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1920,'height':1080})
    for n in range(1,14):
        pg.goto(f.as_uri()+f'?s={n}'); pg.wait_for_load_state('load'); pg.evaluate('document.fonts.ready.then(()=>1)'); pg.wait_for_timeout(1300)
        pg.screenshot(path=str(pathlib.Path(__file__).parent/f's{n:02d}.png'))
    b.close()
print('shots ok')
