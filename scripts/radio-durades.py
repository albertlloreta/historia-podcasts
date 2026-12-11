#!/usr/bin/env python3
"""Mesura la durada real (segons) de cada àudio per a la graella de la ràdio → radio/durades.json.
Només consulta els que falten: rellançar-lo quan hi hagi capítols nous. 0 = àudio no disponible.
 - 3Cat: durada de l'API i comprovació que l'MP3 existeix.
 - iVoox: mida de l'original (HEAD, sense anuncis) / bitrate (ffprobe).
 - Ateneu: ffprobe a través del proxy de historia.allr.cat."""
import json, os, subprocess, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
OUT = 'radio/durades.json'
FONTS = ['episodis-portes-de-troia.json', 'episodis-en-guardia.json', 'episodis-sons-edat-mitjana.json',
         'sessions-institut-humanitats.json', 'sessions-ateneu.json']

def obre(url, metode='GET'):
    return urllib.request.urlopen(urllib.request.Request(url, method=metode, headers={'User-Agent': 'Mozilla/5.0'}), timeout=40)

def probe(url, camp):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', f'format={camp}', '-of', 'csv=p=0', url],
                       capture_output=True, text=True, timeout=90)
    return float(r.stdout.strip())

def mesura(clau):
    tipus, i = clau.split(':')
    if tipus == '3cat':
        d = json.load(obre(f'https://api-media.3cat.cat/pvideo/media.jsp?media=audio&idint={i}'))
        m = d['media']; m = m[0] if isinstance(m, list) else m
        u = m['url']; u = u if isinstance(u, str) else u[0]['file']
        obre(u, 'HEAD').close()
        return d['informacio']['durada']['milisegons'] / 1000
    if tipus == 'ivoox':
        u = f'https://www.ivoox.com/listen_mn_{i}_1.mp3'
        with obre(u, 'HEAD') as r: mida = int(r.headers['Content-Length'])
        return mida * 8 / probe(u, 'bit_rate')
    return probe(f'https://historia.allr.cat/ateneu/{i}.mp3', 'duration')

def clau(e):
    return f"3cat:{e['id_3cat']}" if e.get('id_3cat') else f"at:{e['mp3']}" if e.get('mp3') else f"ivoox:{e['ivoox']}" if e.get('ivoox') else None

if __name__ == '__main__':
    durades = json.load(open(OUT)) if os.path.exists(OUT) else {}
    falten = [c for f in FONTS for e in json.load(open(f)) if (c := clau(e)) and not durades.get(c)]
    falten = list(dict.fromkeys(falten))
    print(len(falten), 'per mesurar', flush=True)
    desa = lambda: json.dump(durades, open(OUT, 'w'), indent=0, sort_keys=True)
    with ThreadPoolExecutor(5) as ex:
        fut = {ex.submit(mesura, c): c for c in falten}
        for n, f in enumerate(as_completed(fut), 1):
            c = fut[f]
            try: durades[c] = round(f.result(), 1)
            except Exception as err: durades[c] = 0; print('ERROR', c, err, flush=True)
            if n % 100 == 0: desa(); print(n, flush=True)
    desa(); print('fet', flush=True)
