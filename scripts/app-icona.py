"""Genera les icones de l'app (img/app/) amb Chrome i sips. Ús, des de l'arrel: python3 scripts/app-icona.py"""
import os, subprocess, tempfile
F, OUT, S = os.path.abspath('radio/fonts/dm-serif-display.woff2'), 'img/app', tempfile.mkdtemp()
CH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
def html(px,k,rodo):
  # k: escala del dibuix (maskable i apple: zona segura)
  t=''.join(f'<rect x="{x-3}" y="{392 if i%4 else 372}" width="6" height="{40 if i%4 else 60}" fill="#fdf6e3" opacity="{.5 if i%4 else .9}"/>' for i,x in enumerate(range(48,465,32))) if k<1.1 else ''
  return f'''<style>@font-face{{font-family:D;src:url(file://{F})}}html,body{{margin:0;background:transparent}}svg{{display:block}}</style>
<svg xmlns="http://www.w3.org/2000/svg" width="{px}" height="{px}" viewBox="0 0 512 512"><rect width="512" height="512" rx="{rodo}" fill="#002b36"/>
<g transform="translate(256 256) scale({k}) translate(-256 -256)"><clipPath id="c"><rect x="0" y="0" width="262" height="512"/></clipPath><g clip-path="url(#c)"><text x="274" y="322" text-anchor="middle" font-family="D" font-size="330" fill="#fdf6e3">H</text></g><rect x="230" y="203" width="106" height="12" fill="#fdf6e3"/>{t}
<rect x="325" y="76" width="22" height="{356 if k<1.1 else 300}" rx="11" fill="#f0644d"/><circle cx="336" cy="80" r="29" fill="#f0644d"/></g></svg>'''
for nom,px,k,r in (('icona-512',512,1,96),('icona-192',192,1,96),('icona-maskable-512',512,.72,0),('apple-touch-icon',180,.86,0),('favicon-48',48,1.3,96)):
  open(f'{S}/i.html','w').write(html(512,k,r))
  subprocess.run([CH,'--headless=new',f'--user-data-dir={S}/chrome-icona','--allow-file-access-from-files','--hide-scrollbars','--force-device-scale-factor=1','--default-background-color=00000000','--window-size=512,512','--virtual-time-budget=3000',f'--screenshot={S}/{nom}.png',f'file://{S}/i.html'],capture_output=True)
  subprocess.run(['sips','-z',str(px),str(px),f'{S}/{nom}.png','--out',f'{OUT}/{nom}.png'],capture_output=True)
