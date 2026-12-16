// Přenosník stavu notebook → displej. Server vidí jen zašifrovaný balík (AES-GCM) a náhodné číslo místnosti
// odvozené z kódu displeje; klíč ani kód se na server nikdy neposílají.

const HEAD = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' };
const TTL = 36 * 3600e3, MAX = 1000000;
const out = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: HEAD });

// store: { get(key) → string|null, set(key, string), del(key) }; kvidi testům jde dosadit paměť
export function makeRelay(store, clock = Date.now) {
  return async function relay(req) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEAD });
    const u = new URL(req.url), room = u.searchParams.get('room') || '', t = clock();
    if (!/^[0-9a-f]{32}$/.test(room)) return out({ error: 'room' }, 400);
    const load = async () => {
      const raw = await store.get(room); if (!raw) return null;
      let r = null; try { r = JSON.parse(raw); } catch (e) {}
      if (!r || t - r.at > TTL) { await store.del(room); return null; }
      return r;
    };
    if (req.method === 'POST') {
      const txt = await req.text();
      if (txt.length > MAX) return out({ error: 'size' }, 413);
      let j = null; try { j = JSON.parse(txt); } catch (e) {}
      if (!j || typeof j.d !== 'string' || !Number.isInteger(j.rev)) return out({ error: 'body' }, 400);
      const prev = await load(), seq = (prev ? prev.seq : 0) + 1;
      await store.set(room, JSON.stringify({ seq, rev: j.rev, d: j.d, at: t }));
      return out({ now: t, seq, rev: j.rev });
    }
    if (req.method !== 'GET') return out({ error: 'method' }, 405);
    if (u.searchParams.get('scr') === '1') await store.set(room + '.beat', String(t));
    const rec = await load(), beat = Number(await store.get(room + '.beat')) || 0, since = Number(u.searchParams.get('seq'));
    const o = { now: t, seq: rec ? rec.seq : 0, rev: rec ? rec.rev : -1, scrAge: beat ? t - beat : -1 };
    if (rec && since !== rec.seq) o.state = { rev: rec.rev, d: rec.d };
    return out(o);
  };
}

export default async (req) => {
  const { getStore } = await import('@netlify/blobs');
  const s = getStore({ name: 'rooms', consistency: 'strong' });
  return makeRelay({ get: k => s.get(k), set: (k, v) => s.set(k, v), del: k => s.delete(k) })(req);
};
export const config = { path: '/api/relay' };
