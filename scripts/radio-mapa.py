#!/usr/bin/env python3
"""Mapa de la ràdio, amb dades de Natural Earth (domini públic, github.com/nvkelso/natural-earth-vector, carpeta geojson).
Ús: scripts/radio-mapa.py ne_50m_admin_0_countries.geojson ne_10m_admin_1_states_provinces.geojson   (cal shapely)
 - radio/mapa.json: { clau: [camí SVG, [x0,y0,x1,y1] del tros més gran] }. Claus: ISO2 dels estats, i _PC (Països Catalans) i _OC (Occitània).
 - radio/territoris.json: { nom: [anells lon,lat] }, per dir on és un lloc sense anomenar l'estat («Tolosa, Occitània»).
Projecció equirectangular amb el paral·lel 40: x = lon·cos(40°), y = −lat.
Els límits d'Occitània, la Franja i l'Aran són aproximats (departaments i línies traçades a mà)."""
import json, math, sys
from shapely.geometry import shape, Polygon
from shapely.ops import unary_union
K = math.cos(math.radians(40))

def polis(g): return [p for p in (g.geoms if hasattr(g, 'geoms') else [g]) if p.geom_type == 'Polygon' and not p.is_empty]
def cami(g):
    s, gran = '', None
    for p in polis(g):
        for n, anell in enumerate([p.exterior, *p.interiors]):
            pts = []
            for lon, lat in anell.coords:
                q = (round(lon * K, 2), round(-lat, 2))
                if not pts or abs(q[0] - pts[-1][0]) + abs(q[1] - pts[-1][1]) > 0.09: pts.append(q)
            if len(pts) < 4: continue
            xs, ys = [q[0] for q in pts], [q[1] for q in pts]
            caixa = [min(xs), min(ys), max(xs), max(ys)]
            s += f'M{pts[0][0]:g},{pts[0][1]:g}l' + ' '.join(f'{round(b[0]-a[0],2):g},{round(b[1]-a[1],2):g}' for a, b in zip(pts, pts[1:])) + 'z'
            a = (caixa[2] - caixa[0]) * (caixa[3] - caixa[1])
            if n == 0 and (gran is None or a > gran[0]): gran = (a, caixa)
    return s, gran

out = {}
for f in json.load(open(sys.argv[1]))['features']:
    p = f['properties']
    iso = p.get('ISO_A2_EH') or p['ISO_A2']
    if iso == 'AQ': continue
    if iso in ('-99', '', None): iso = '_' + p['ADM0_A3']
    s, gran = cami(shape(f['geometry']))
    if s: out[iso] = [s, gran[1]] if iso not in out else [out[iso][0] + s, out[iso][1]]

prov = {f['properties']['iso_3166_2']: shape(f['geometry']).buffer(0) for f in json.load(open(sys.argv[2]))['features']
        if f['properties']['iso_a2'] in ('ES', 'FR', 'IT', 'AD') and f['geometry']}
andorra = unary_union([g for k, g in prov.items() if k.startswith('AD')])
de = lambda pre, cs: unary_union([prov[f'{pre}-{c}'] for c in cs.split()])
aran = Polygon([(.60, 42.70), (.66, 42.87), (.86, 42.86), (1.07, 42.80), (1.09, 42.71), (.95, 42.65), (.76, 42.61)]).intersection(prov['ES-L'])
franja = Polygon([(.35, 42.4), (.22, 41.95), (.15, 41.6), (.0, 41.15), (-.08, 40.75), (.5, 40.7), (.6, 41.2), (.5, 41.6), (.6, 41.9), (.9, 42.1), (.9, 42.5)]).intersection(de('ES', 'HU Z TE'))
# Iparralde: l'oest dels Pirineus Atlàntics; la resta és el Bearn
ipar = prov['FR-64'].intersection(Polygon([(-3, 42), (-.72, 42.8), (-.8, 43.1), (-1.0, 43.4), (-1.35, 43.56), (-1.45, 43.8), (-3, 43.8)]))
valls = Polygon([(6.4, 45.12), (7.1, 45.05), (7.35, 44.75), (7.45, 44.45), (7.6, 44.15), (6.9, 44.0), (6.4, 44.6)]).intersection(de('IT', 'TO CN'))
alguer = Polygon([(8.0, 40.45), (8.0, 40.7), (8.35, 40.68), (8.42, 40.52), (8.38, 40.42)]).intersection(prov['IT-SS'])
T = {
    'Vall d’Aran': aran,
    'Catalunya': de('ES', 'B GI L T').difference(aran),
    'País Valencià': de('ES', 'CS V A'),
    'Illes Balears': prov['ES-PM'],
    'Catalunya Nord': prov['FR-66'],
    'Franja de Ponent': franja,
    'Occitània': unary_union([de('FR', '04 05 06 13 83 84 30 34 48 07 26 43 15 63 46 12 81 82 31 32 65 09 11 40 33 47 24 19 87 23'), prov['FR-64'].difference(ipar)]),
    'País Basc': unary_union([de('ES', 'NA SS BI VI'), ipar]),
    'Galícia': de('ES', 'OR PO C LU'),
    'Còrsega': de('FR', '2A 2B'),
    'Bretanya': de('FR', '29 22 56 35 44'),
}
tanca = lambda g: g.buffer(.02).buffer(-.02).simplify(.01)
for k, g in (('_PC', unary_union([T[n] for n in ('Catalunya', 'País Valencià', 'Illes Balears', 'Catalunya Nord', 'Franja de Ponent')] + [alguer, andorra])),
             ('_OC', unary_union([T['Occitània'], aran, valls]))):
    out[k] = [cami(tanca(g))[0], [round(v, 2) for v in (g.bounds[0] * K, -g.bounds[3], g.bounds[2] * K, -g.bounds[1])]]
json.dump(out, open('radio/mapa.json', 'w'), separators=(',', ':'))
# Amb un marge de 0,03° perquè els llocs de costa hi caiguin a dins
json.dump({n: [[[round(x, 3), round(y, 3)] for x, y in p.exterior.coords] for p in polis(g.buffer(.03).simplify(.01))] for n, g in T.items()},
          open('radio/territoris.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'formes')
