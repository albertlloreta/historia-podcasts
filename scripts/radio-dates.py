#!/usr/bin/env python3
"""Data original d'emissió dels capítols que no la porten a les dades → radio/dates.json { clau: "AAAA-MM-DD" }.
 - En Guàrdia: API de 3Cat. - A les Portes de Troia: feed d'iVoox (les dates de portesdetroia.cat són de la migració del web).
La resta de fonts ja la tenen (data_emissio, data_sessio). Només consulta les que falten."""
import email.utils, json, os, re, urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
OUT = 'radio/dates.json'
obre = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=60).read()
dates = json.load(open(OUT)) if os.path.exists(OUT) else {}

pdt = {e['ivoox'] for e in json.load(open('episodis-portes-de-troia.json')) if e.get('ivoox')}
for it in ET.fromstring(obre('https://feeds.ivoox.com/feed_fg_f186177_filtro_1.xml')).iter('item'):
    text = ' '.join([it.findtext('guid') or '', it.findtext('link') or '', *(x.get('url', '') for x in it.iter('enclosure'))])
    d = it.findtext('pubDate')
    for i in set(re.findall(r'\d{5,}', text)) & pdt:
        if d: dates[f'ivoox:{i}'] = email.utils.parsedate_to_datetime(d).strftime('%Y-%m-%d')
print('PdT', sum(f'ivoox:{i}' in dates for i in pdt), 'de', len(pdt))

def eg(i):
    try: return i, json.loads(obre(f'https://api-media.3cat.cat/pvideo/media.jsp?media=audio&idint={i}'))['informacio']['data_emissio']['utc'][:10]
    except Exception as e: return i, None
ids = [e['id_3cat'] for e in json.load(open('episodis-en-guardia.json')) if f"3cat:{e['id_3cat']}" not in dates]
with ThreadPoolExecutor(5) as ex:
    for i, d in ex.map(eg, ids):
        if d: dates[f'3cat:{i}'] = d
        else: print('sense data', i)
json.dump(dates, open(OUT, 'w'), indent=0, sort_keys=True)
print(len(dates), 'dates')
