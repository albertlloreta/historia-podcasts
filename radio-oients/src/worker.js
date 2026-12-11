// Comptador d'oients de la ràdio (historia.allr.cat/radio/).
// Cada pàgina oberta manté un WebSocket i diu «on» quan posa la ràdio i «off» quan la para.
// També dona l'hora, per afinar el rellotge.
// Audiència: mentre hi ha algú, cada cinc minuts es desa quanta gent escolta, i res de qui és. Es consulta
// al tauler de Cloudflare: Durable Objects > Sala > Data Studio > objecte «radio», taula «audiencia».
//   quan    inici del tram, en UTC
//   oients  gent escoltant en aquell moment (hores escoltades = suma d'oients × 5 / 60)
//   maxim   màxim del tram
//   inicis  vegades que algú ha engegat la ràdio (una reconnexió també compta)
import { DurableObject } from 'cloudflare:workers';

const ORIGENS = /^https:\/\/(historia\.allr\.cat|([a-z0-9-]+\.)?portes-de-troia\.pages\.dev)$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const TRAM = 300_000;
const CADUCA = 150_000; // sense cap «ping» en aquest temps, la connexió es dona per morta

export class Sala extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Es respon sense despertar l'objecte
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.tram = Number(env.TRAM) || TRAM;
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS audiencia (quan TEXT PRIMARY KEY, oients INTEGER NOT NULL DEFAULT 0, maxim INTEGER NOT NULL DEFAULT 0, inicis INTEGER NOT NULL DEFAULT 0)');
  }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ on: false, des: Date.now() });
    server.send(JSON.stringify({ n: this.compta(), hora: Date.now() }));
    return new Response(null, { status: 101, webSocket: client });
  }

  compta(fora) {
    const ara = Date.now();
    let n = 0;
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === fora || ws.readyState !== WebSocket.OPEN) continue;
      const a = ws.deserializeAttachment() || {};
      const vist = Math.max(a.des || 0, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() || 0);
      if (a.on && ara - vist < CADUCA) n++;
    }
    return n;
  }

  avisa(fora) {
    const m = JSON.stringify({ n: this.compta(fora) });
    for (const ws of this.ctx.getWebSockets()) if (ws !== fora) try { ws.send(m); } catch {}
  }

  apunta(oients, n, inicis) {
    const quan = new Date(Math.floor(Date.now() / this.tram) * this.tram).toISOString().slice(0, 19).replace('T', ' ');
    this.ctx.storage.sql.exec('INSERT INTO audiencia VALUES (?, ?, ?, ?) ON CONFLICT (quan) DO UPDATE SET oients = max(oients, excluded.oients), maxim = max(maxim, excluded.maxim), inicis = inicis + excluded.inicis', quan, oients, n, inicis);
  }

  properTram() { return this.ctx.storage.setAlarm((Math.floor(Date.now() / this.tram) + 1) * this.tram); }

  async alarm() {
    const n = this.compta();
    if (!n) return; // sense ningú no s'apunta res, fins que algú torni a engegar la ràdio
    this.apunta(n, n, 0);
    await this.properTram();
  }

  async webSocketMessage(ws, msg) {
    if (msg !== 'on' && msg !== 'off') return;
    const on = msg === 'on', abans = ws.deserializeAttachment()?.on;
    ws.serializeAttachment({ on, des: Date.now() });
    if (on === !!abans) return;
    this.avisa();
    if (!on) return;
    this.apunta(0, this.compta(), 1);
    if (await this.ctx.storage.getAlarm() === null) await this.properTram();
  }

  webSocketClose(ws) { if (ws.deserializeAttachment()?.on) this.avisa(ws); }
  webSocketError(ws) { this.webSocketClose(ws); }
}

export default {
  async fetch(req, env) {
    const origen = req.headers.get('Origin') || '';
    // Només el nombre, per a la tira de la portada (sense mantenir cap connexió oberta)
    if (new URL(req.url).pathname === '/n') {
      const h = { 'cache-control': 'no-store', vary: 'Origin' };
      if (ORIGENS.test(origen)) h['access-control-allow-origin'] = origen;
      return Response.json({ n: await env.SALA.getByName('radio').compta() }, { headers: h });
    }
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Comptador d’oients de historia.allr.cat/radio/', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    if (!ORIGENS.test(origen)) return new Response('Origen no permès', { status: 403 });
    return env.SALA.getByName('radio').fetch(req);
  },
};
