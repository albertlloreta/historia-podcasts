"""Descarrega les transcripcions d'En guàrdia! Hora a hora de Radioteca (MCP públic, sense autenticació).

Ús: python3 scripts/radioteca-transcripcions.py <carpeta_sortida> [--index]
  --index  només refà l'índex d'episodis (index.json)
Desa <carpeta>/index.json i <carpeta>/<episode_id>.json. Es pot interrompre i reprendre:
només baixa els episodis que no tenen fitxer. S'atura si el servidor diu que s'ha esgotat la quota.
"""
import json, os, re, sys, time, urllib.request

URL = 'https://mcp.radioteca.cat/mcp'
PROG = 'en-guardia/hora-a-hora'
UA = {'User-Agent': 'historia.allr.cat transcripcions (https://historia.allr.cat)',
      'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream'}


class Quota(Exception):
    pass


def crida(nom, args):
    cos = json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call',
                      'params': {'name': nom, 'arguments': args}}).encode()
    for intent in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(URL, cos, UA), timeout=60) as r:
                res = json.load(r)
            break
        except Exception as e:
            if intent == 3:
                raise
            time.sleep(5 * (intent + 1))
    if 'error' in res:
        raise RuntimeError(res['error'])
    r = res['result']
    text = r['content'][0]['text'] if r.get('content') else ''
    if r.get('isError'):
        if re.search(r'quota|limit|429', text, re.I):
            raise Quota(text)
        raise RuntimeError(text)
    time.sleep(0.4)
    return json.loads(text)


def num(h):
    m = re.match(r'(\d+)\s*-', h.get('name', '')) or re.match(r'(?:Capítol|Guió)\s+([\d.]+)', h.get('description', ''))
    return int(m.group(1).replace('.', '')) if m else None


def index(out):
    eps = {}
    for any_ in range(2010, time.localtime().tm_year + 1):
        p = 1
        while True:
            r = crida('search_episodes', {'query': '', 'program_id': PROG, 'year': any_, 'limit': 10, 'page': p})
            nous = [h for h in r['hits'] if h['episode_id'] not in eps]
            for h in r['hits']:
                d = h.get('subheading', '')[:10]
                eps[h['episode_id']] = {'episode_id': h['episode_id'], 'titol': h['name'], 'num': num(h),
                                        'data': '-'.join(reversed(d.split('-'))), 'url': h['url']}
            if len(r['hits']) < 10 or not nous:
                break
            p += 1
        print(any_, len(eps), file=sys.stderr)
    llista = sorted(eps.values(), key=lambda e: e['data'], reverse=True)
    json.dump(llista, open(f'{out}/index.json', 'w'), ensure_ascii=False, indent=1)
    return llista


def baixa(out, e):
    ep = crida('get_episode', {'episode_id': e['episode_id']})
    reg = dict(e, audio_url=ep.get('audio_url'), durada=ep.get('duration_seconds'),
               convidats=[g['name'] for g in ep.get('guests', [])], hashtags=ep.get('hashtags', []))
    if ep.get('has_transcript'):
        trossos, off = [], 0
        while off is not None:
            t = crida('get_transcript', {'episode_id': e['episode_id'], 'offset': off, 'max_chars': 6000})
            trossos.append(t['text'])
            off = t.get('next_offset')
        reg['transcripcio'] = ''.join(trossos)
    else:
        reg['transcripcio'] = None
    json.dump(reg, open(f"{out}/{e['episode_id']}.json", 'w'), ensure_ascii=False, indent=1)
    return reg['transcripcio'] is not None


def main():
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    if '--index' in sys.argv or not os.path.exists(f'{out}/index.json'):
        llista = index(out)
        if '--index' in sys.argv:
            print(len(llista), 'episodis')
            return
    llista = json.load(open(f'{out}/index.json'))
    fets = amb = 0
    try:
        for e in llista:
            if os.path.exists(f"{out}/{e['episode_id']}.json"):
                continue
            amb += baixa(out, e)
            fets += 1
            print(f"{e['data']} {e['num']} {e['titol']}", file=sys.stderr)
    except Quota as q:
        print('Quota esgotada:', q, file=sys.stderr)
    tots = sum(1 for e in llista if os.path.exists(f"{out}/{e['episode_id']}.json"))
    print(f'baixats ara: {fets} ({amb} amb transcripció) · total {tots}/{len(llista)}')


main()
