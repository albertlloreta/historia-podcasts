#!/usr/bin/env node
// Graella de la ràdio (historia.allr.cat/radio/).
//   node scripts/radio-graella.mjs            genera les fitxes que llegeix la pàgina → radio/f/*.json (ho fa el deploy)
//   node scripts/radio-graella.mjs --nova     a més, sorteja una graella nova → radio/graella.json (es puja al git)
// La graella és una llista fixa [id, segons] a partir d'un instant («inici»); en acabar-se, torna a començar.
// Tothom calcula què sona amb l'hora, i per això tothom sent el mateix. Amb --nova es respecta el que sona ara i les 24 h següents.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
process.chdir(new URL('..', import.meta.url).pathname);
const json = f => JSON.parse(readFileSync(f, 'utf8'));

// Part del temps d'emissió de cada època. A les dades, la contemporània és gairebé el 60 %.
const QUOTA = { prehistoria: 0.02, antiguitat: 0.21, medieval: 0.27, moderna: 0.2, contemporania: 0.3 };
// Part del temps de cada programa: els dos pòdcasts d'història manen, sense arraconar la resta.
const FONT = { 'en-guardia': 0.37, 'portes-de-troia': 0.33, ateneu: 0.14, 'institut-humanitats': 0.11, 'sons-edat-mitjana': 0.05 };
const DIES = 300;                  // llargada mínima de la graella; s'allarga fins que hagin sonat tots els capítols
const DESCANS = 30 * 86400;        // temps mínim abans de repetir un capítol
const DURADA = [8 * 60, 130 * 60]; // fora els talls massa curts i les sessions de més de dues hores
const PAUSA = 4;                   // segons entre capítols

const PREFIX = { 'portes-de-troia': ['pdt', 'num'], 'en-guardia': ['eg', 'id_3cat'], 'sons-edat-mitjana': ['sons', 'id_3cat'], 'institut-humanitats': ['ih', 'nid'], ateneu: ['at', 'nid'] };

// Com parseRange de functions/mcp.js
function rang(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  const m = s.match(/^(-?\d+)\s*(aC|dC)?(?:\s*[-–]?\s*(-?\d+)\s*(aC|dC)?)?$/i);
  if (!m) { const n = s.match(/-?\d+/); return n ? [+n[0], +n[0]] : null; }
  const ac = x => x && /aC/i.test(x);
  let a = +m[1], b = m[3] != null ? +m[3] : a;
  if (ac(m[2])) a = -Math.abs(a);
  if (ac(m[4])) { b = -Math.abs(b); if (!m[2] && a > 0) a = -a; }
  if (a < 0 && b > 0 && b < -a) b = -b;
  return a <= b ? [a, b] : [b, a];
}
// Mateixos talls que getEra (index.html)
const epoca = y => (y < -3000 ? 'prehistoria' : y < 500 ? 'antiguitat' : y < 1500 ? 'medieval' : y < 1800 ? 'moderna' : 'contemporania');

const durades = json('radio/durades.json');
const tots = [];
for (const f of ['episodis-portes-de-troia', 'episodis-en-guardia', 'episodis-sons-edat-mitjana', 'sessions-institut-humanitats', 'sessions-ateneu'])
  for (const e of json(f + '.json')) {
    const [p, k] = PREFIX[e.podcast], r = rang(e.data_historica);
    if (!e.titol || e[k] == null) continue;
    const clau = e.id_3cat ? `3cat:${e.id_3cat}` : e.mp3 ? `at:${e.mp3}` : e.ivoox ? `ivoox:${e.ivoox}` : null;
    const seg = Math.round((clau && durades[clau]) || 0);
    tots.push({ e, id: `${p}-${e[k]}`, r, era: r && epoca(r[0]), clau, seg, emet: !!r && !e.idioma && seg >= DURADA[0] && seg <= DURADA[1] });
  }
const perId = new Map(tots.map(x => [x.id, x]));
const emissio = [...perId.values()].filter(x => x.emet);

// ── Sorteig ──
// Els capítols en parts («(I)», «2a part») van seguits i en ordre.
const ROMA = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6 };
function part(t, pdt) {
  const s = t.replace(/^\d+\s*-\s*/, '').trim();
  let m = s.match(/^(.*?)[\s:.,(-]*\(?(\d)(?:a|ª|na|ra|ta)\.? part\)?$/i);
  if (m) return [m[1].toLowerCase(), +m[2]];
  m = s.match(/^(.*?)[\s(]+(primer|segon|tercer|quart|cinquè|darrer|últim)a? (?:capítol|part)\)?$/i);
  if (m) return [m[1].toLowerCase(), { primer: 1, segon: 2, tercer: 3, quart: 4, 'cinquè': 5 }[m[2].toLowerCase()] || 9];
  m = s.match(/^(.*?)\s*\(?\b(I{1,3}|IV|VI?)\)$/) || (pdt && s.match(/^(.*?)\s+(I{1,3}|IV|VI?)$/));
  return m ? [m[1].toLowerCase(), ROMA[m[2].toLowerCase()]] : null;
}
function sorteja(inicials) {
  const blocs = new Map();
  for (const x of emissio) {
    const p = part(x.e.titol, x.e.podcast === 'portes-de-troia'), k = p ? `${x.e.podcast}|${p[0]}` : x.id;
    (blocs.get(k) || blocs.set(k, []).get(k)).push({ x, n: p ? p[1] : 0 });
  }
  if (process.env.SERIES) for (const b of blocs.values()) if (b.length > 1) console.log('sèrie:', b.sort((a, c) => a.n - c.n).map(o => o.x.e.titol).join(' → '));
  const pots = Object.fromEntries(Object.keys(QUOTA).map(k => [k, []]));
  for (const b of blocs.values()) { b.sort((a, c) => a.n - c.n); pots[b[0].x.era].push(b.map(o => o.x)); }
  for (const pot of Object.values(pots)) for (let i = 0; i < pot.length; i++) pot[i] = { xs: pot[i], cops: 0, darrer: -Infinity };
  const emes = Object.fromEntries([...Object.keys(QUOTA), ...Object.keys(FONT)].map(k => [k, 0]));
  const out = [...inicials];
  let total = 0, ult = inicials.at(-1);
  for (const x of inicials) for (const b of pots[x.era]) if (b.xs.includes(x)) { b.cops = 1; b.darrer = 0; }
  // Qui va més endarrerit respecte de la seva quota
  const deute = (k, q) => (q * total - emes[k]) / q + Math.random();
  const mes = (l, f) => l.reduce((a, b) => (f(b) > f(a) ? b : a));
  while (total < DIES * 86400 || Object.values(pots).some(l => l.some(b => !b.cops))) {
    const era = mes(Object.keys(QUOTA).filter(k => k !== ult?.era && pots[k].length), k => deute(k, QUOTA[k]));
    let lliures = pots[era].filter(b => total - b.darrer >= DESCANS);
    if (!lliures.length) lliures = [pots[era].reduce((a, b) => (b.darrer < a.darrer ? b : a))];
    const altres = lliures.filter(b => b.xs[0].e.podcast !== ult?.e.podcast);
    if (altres.length) lliures = altres;
    const font = mes([...new Set(lliures.map(b => b.xs[0].e.podcast))], k => deute(k, FONT[k]));
    lliures = lliures.filter(b => b.xs[0].e.podcast === font);
    // Primer els que han sonat menys; entre una dotzena a l'atzar, el que menys s'assembli al d'abans
    const min = Math.min(...lliures.map(b => b.cops));
    const punts = b => (b.xs[0].e.tematiques || []).filter(t => ult?.e.tematiques?.includes(t)).length;
    const bloc = lliures.filter(b => b.cops === min).map(b => [Math.random(), b]).sort((a, b) => a[0] - b[0]).slice(0, 12)
      .map(b => b[1]).reduce((a, b) => (punts(b) < punts(a) ? b : a));
    for (const x of bloc.xs) { out.push(x); emes[era] += x.seg; emes[font] += x.seg; total += x.seg; ult = x; }
    bloc.cops++; bloc.darrer = total;
  }
  return out;
}

if (process.argv.includes('--nova')) {
  const ara = Math.floor(Date.now() / 1000);
  let inici = ara, conserva = [];
  if (existsSync('radio/graella.json')) {
    const g = json('radio/graella.json'), cicle = g.items.reduce((s, i) => s + i[1], 0);
    let t = ara - ((ara - g.inici) % cicle), i = 0;
    while (t + g.items[i][1] <= ara) t += g.items[i++][1];
    inici = t;
    for (; t < ara + 86400; i = (i + 1) % g.items.length) { conserva.push(g.items[i]); t += g.items[i][1]; }
  }
  const fixos = conserva.map(([id]) => perId.get(id)).filter(Boolean);
  if (fixos.length !== conserva.length) throw new Error('Hi ha capítols ja programats que no són a les dades');
  const items = sorteja(fixos).map((x, i) => (i < conserva.length ? conserva[i] : [x.id, x.seg + PAUSA]));
  writeFileSync('radio/graella.json', JSON.stringify({ inici, items }).replace(/\],\[/g, '],\n['));
  const h = {}; let s = 0;
  for (const [id, d] of items) { h[perId.get(id).era] = (h[perId.get(id).era] || 0) + d; s += d; }
  console.log(`Graella: ${items.length} emissions, ${(s / 86400).toFixed(0)} dies, ${new Set(items.map(i => i[0])).size} capítols diferents`);
  for (const k in QUOTA) console.log(`  ${k}: ${(100 * h[k] / s).toFixed(1)} %`);
  for (const k in FONT) console.log(`  ${k}: ${(100 * items.reduce((t, [id, d]) => t + (perId.get(id).e.podcast === k ? d : 0), 0) / s).toFixed(1)} %`);
}

// ── Capítols semblants: pes dels noms compartits segons com són de rars, més proximitat en el temps ──
const trets = x => {
  const e = x.e;
  return [...(e.personatges || []).map(p => ['p:' + (p.qid || p.nom), 3]), ...(e.esdeveniments || []).map(p => ['e:' + (p.qid || p.nom), 3]),
    ...(e.civilitzacions || []).map(c => ['c:' + c, 1.2]), ...(e.lloc ? [['l:' + (e.lloc.qid || e.lloc.nom), 1]] : []),
    ...(e.tematiques || []).map(t => ['t:' + t, 0.6]), ...(e.paisos || []).map(t => ['s:' + t, 0.4])];
};
const index = new Map();
for (const x of tots) for (const [k] of (x.t = trets(x))) (index.get(k) || index.set(k, []).get(k)).push(x);
const serieDe = x => part(x.e.titol, x.e.podcast === 'portes-de-troia')?.[0];
function semblants(x) {
  const p = new Map();
  for (const [k, w] of x.t) {
    const l = index.get(k), v = w * Math.log(tots.length / l.length);
    for (const y of l) if (y !== x) p.set(y, (p.get(y) || 0) + v);
  }
  const s = serieDe(x);
  const mig = r => (r[0] + r[1]) / 2;
  const llista = [...p].map(([y, v]) => {
    if (s && serieDe(y) === s) v += 20;
    if (x.r && y.r) {
      const d = Math.abs(mig(x.r) - mig(y.r)), abast = Math.max(40, (2030 - mig(x.r)) / 12);
      v += 6 * Math.exp(-d / abast);
    }
    return [y, v];
  }).sort((a, b) => b[1] - a[1]);
  const out = [], vistos = new Set([x.e.titol.toLowerCase()]);
  for (const [y] of llista) {
    const t = y.e.titol.toLowerCase();
    if (vistos.has(t) || !y.e.enllac) continue;
    vistos.add(t); out.push(y);
    if (out.length === 4) break;
  }
  return out;
}

// En quants capítols surt cada nom: la ràdio només enllaça al filtre del web si n'hi ha algun altre
const CAMPS = { pers: 'personatges', esdev: 'esdeveniments', civ: 'civilitzacions' };
const cops = new Map();
const nomsDe = e => [...(e.lloc ? [['lloc', e.lloc.nom]] : []), ...Object.entries(CAMPS).flatMap(([k, c]) => (e[c] || []).map(p => [k, p.nom || p]))];
for (const { e } of tots) for (const t of nomsDe(e)) cops.set(t.join(':'), (cops.get(t.join(':')) || 0) + 1);

// ── Zona ── Les dades només porten estats actuals, i Occitània no és França ni els Països Catalans, Espanya.
// Amb un lloc concret, es diu el territori on és; sense, es pinta al mapa el territori de què es parla.
const territoris = json('radio/territoris.json');
const dins = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const territori = l => l?.lat != null && Object.keys(territoris).find(n => territoris[n].some(r => dins(l.lon, l.lat, r)));
const ESTAT = { 'Occitània': 'FR', 'Catalunya Nord': 'FR', 'Còrsega': 'FR', Bretanya: 'FR' }; // la resta, ES
const OCCITA = /occit|c[àa]tar|albig|trobador|gasc/i;
// Llocs que són tot un territori: no s'hi posa cap punt
const FORMES = { 'Occitània': '_OC', 'Països Catalans': '_PC' };
function zona(e) {
  const terr = territori(e.lloc), forma = FORMES[e.lloc?.nom];
  const punt = e.lloc?.lat != null && !forma ? [e.lloc.lat, e.lloc.lon] : undefined;
  let paisos = [...(e.paisos || [])], formes = [], noms = [];
  if (terr) {
    const basc = terr === 'País Basc';
    paisos = paisos.filter(p => p !== (ESTAT[terr] || 'ES') && !(basc && p === 'FR') && !(terr === 'Vall d’Aran' && p === 'FR'));
    if (e.ambit_catala) paisos = paisos.filter(p => p !== 'ES');
    if (terr !== e.lloc.nom) noms.push(terr);
  }
  const occ = OCCITA.test([e.titol, ...(e.civilitzacions || []), ...(e.esdeveniments || []).map(p => p.nom)].join(' '));
  if (!punt) {
    if ((occ && paisos.includes('FR')) || forma === '_OC') { formes.push('_OC'); if (e.lloc?.nom !== 'Occitània') noms.push('Occitània'); paisos = paisos.filter(p => p !== 'FR'); }
    if (e.ambit_catala && paisos.includes('ES')) { formes.push('_PC'); paisos = paisos.filter(p => p !== 'ES'); }
  } else if (occ && !terr && paisos.includes('FR') && paisos[0] !== 'FR') { noms.push('Occitània'); paisos = paisos.filter(p => p !== 'FR'); }
  return { punt, territoris: noms.length ? noms : undefined, pc: formes.includes('_PC') || undefined, paisos, formes: [...formes, ...paisos] };
}

const dates = json('radio/dates.json');
const net = t => t.replace(/^\d+\s*-\s+/, '').replace(/\s+:/g, ':').trim();
const curt = x => ({ titol: net(x.e.titol), font: x.e.podcast, quan: x.e.data_historica, enllac: x.e.enllac });
rmSync('radio/f', { recursive: true, force: true });
mkdirSync('radio/f', { recursive: true });
const ids = new Set(json('radio/graella.json').items.map(i => i[0]));
for (const id of ids) {
  const x = perId.get(id);
  if (!x) throw new Error(`La graella té un capítol que no és a les dades: ${id}`);
  const { e } = x;
  writeFileSync(`radio/f/${id}.json`, JSON.stringify({
    ...curt(x), rang: x.r, era: x.era, audio: x.clau, descripcio: e.descripcio || undefined,
    clau: `${e.podcast}:${e.id_3cat ?? e.nid ?? e.num}`, ...zona(e),
    noms: nomsDe(e).map(([k, nom]) => [k, nom, cops.get(`${k}:${nom}`)]), regions: e.regions, tematiques: e.tematiques,
    emes: e.data_emissio || e.data_sessio || dates[x.clau], veus: e.ponents || e.convidats, semblants: semblants(x).map(curt),
  }));
}
// Xifres del peu: capítols diferents i durada total sense repetir-ne cap
const segons = [...ids].reduce((t, id) => t + perId.get(id).seg, 0);
writeFileSync('radio/f/xifres.json', JSON.stringify({ capitols: ids.size, hores: Math.round(segons / 3600), dies: Math.floor(segons / 86400) }));
console.log(`${ids.size} fitxes a radio/f, ${Math.round(segons / 3600)} hores (${Math.floor(segons / 86400)} dies)`);
