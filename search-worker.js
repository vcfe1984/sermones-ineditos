/* Buscador: lee el índice posicional ya construido (tools/build.py) sin tener que indexar en el teléfono. */
const STOP = new Set('a al ante como con contra cual cuando de del desde donde durante e el ella ellas ellos en entre era es esa ese eso esta este esto fue ha han hasta la las le les lo los mas me mi muy ni no nos o os para pero por porque que se si sin sobre son su sus te tu un una uno unos unas y ya'.split(' '));
const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const TOK = /[\u3400-\u9fff]|(?:(?![\u3400-\u9fff])[\p{L}\p{N}])+/gu;
const toks = s => fold(s).match(TOK) || [];

let B = null, vocab, poff, titleEnd, bodyEnd, blockEnds, noteEnd, pb0, meta, lib, ready = null;
function init(m) {
  if (ready) return ready;
  lib = m.lib;
  ready = fetch(m.url).then(r => { if (!r.ok) throw new Error('index'); return r.arrayBuffer(); }).then(buf => {
    B = new Uint8Array(buf);
    const dv = new DataView(buf), n = [0, 1, 2, 3, 4].map(i => dv.getUint32(i * 4, true));
    let o = 20; const st = n.map(x => { const s = o; o += x; return s; });
    vocab = new TextDecoder().decode(B.subarray(st[0], st[0] + n[0])).split('\n');
    P = st[1]; poff = new Uint32Array(vocab.length + 1);
    for (let i = 0; i < vocab.length; i++) poff[i + 1] = poff[i] + vi();
    P = st[2]; const N = lib.docs.length;
    titleEnd = new Uint32Array(N); bodyEnd = new Uint32Array(N); noteEnd = new Uint32Array(N);
    for (let i = 0; i < N; i++) { titleEnd[i] = vi(); bodyEnd[i] = vi(); noteEnd[i] = vi(); }
    P = st[3]; blockEnds = [];
    for (let i = 0; i < N; i++) { const c = vi(), a = new Uint32Array(c); let p = titleEnd[i]; for (let j = 0; j < c; j++) a[j] = p += vi(); blockEnds.push(a); }
    pb0 = st[4];
    postMessage({ type: 'ready' });
  }).catch(e => { ready = null; postMessage({ type: 'error' }); throw e; });
  return ready;
}
let P = 0;
function vi() { let r = 0, s = 0, b; do { b = B[P++]; r |= (b & 127) << s; s += 7; } while (b & 128); return r >>> 0; }
function lower(w) { let a = 0, b = vocab.length; while (a < b) { const m = (a + b) >> 1; if (vocab[m] < w) a = m + 1; else b = m; } return a; }
/* recorre las apariciones de una palabra: cb(doc, posiciones) */
function postings(ti, ok, cb) {
  P = pb0 + poff[ti]; const df = vi(); let d = -1;
  for (let i = 0; i < df; i++) {
    d += vi(); const tf = vi(), ps = new Uint32Array(tf); let p = 0;
    for (let j = 0; j < tf; j++) ps[j] = p += vi();
    if (!ok || ok[d]) cb(d, ps);
  }
  return df;
}
/* palabra de la consulta → Map(doc → {p: posiciones, w: peso}) incluyendo derivadas (misericordi… ) */
function lookup(w, ok, exact) {
  const out = new Map(); let i = lower(w);
  const add = (ti, k) => postings(ti, ok, (d, ps) => { const e = out.get(d); if (e) { e.p.push(ps); e.w = Math.max(e.w, k); e.n += ps.length * k; } else out.set(d, { p: [ps], w: k, n: ps.length * k }); });
  if (exact || w.length < 3 || /^\d+$/.test(w)) { if (vocab[i] === w) add(i, 1); return out; }
  for (let c = 0; i < vocab.length && vocab[i].startsWith(w) && c < 400; i++, c++) add(i, vocab[i] === w ? 1 : vocab[i].length - w.length <= 2 ? .8 : .45);
  return out;
}
function lookupPhrase(ws, ok) {
  let cur = null;
  ws.forEach((w, k) => {
    const m = lookup(w, ok, true), nx = new Map();
    for (const [d, e] of m) {
      if (cur && !cur.has(d)) continue;
      const s = new Set(); const prev = cur && cur.get(d);
      for (const a of e.p) for (const p of a) if (p >= k && (!prev || prev.has(p - k))) s.add(p - k);
      if (s.size) nx.set(d, s);
    }
    cur = nx;
  });
  const out = new Map();
  for (const [d, s] of cur || []) out.set(d, { p: [Uint32Array.from(s).sort()], w: 1, n: s.size });
  return out;
}
function parse(q) {
  const phrases = [];
  const rest = q.replace(/"([^"]+)"?|«([^»]+)»?|“([^”]+)”?/g, (_, a, b, c) => { const t = toks(a || b || c); if (t.length > 1) { phrases.push(t); return ' '; } return ' ' + (t[0] || '') + ' '; });
  // en chino, cada grupo de caracteres seguidos es una frase
  const rest2 = rest.replace(/[\u3400-\u9fff]{2,}/g, x => { phrases.push(toks(x)); return ' '; });
  const all = toks(rest2); let words = all.filter(w => !STOP.has(w));
  if (!words.length && !phrases.length) words = all;
  return { words: [...new Set(words)], phrases };
}
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return 9;
  let r = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { let prev = r[0]; r[0] = i; let mn = i; for (let j = 1; j <= b.length; j++) { const t = r[j]; r[j] = Math.min(r[j] + 1, r[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; mn = Math.min(mn, r[j]); } if (mn > max) return 9; }
  return r[b.length];
}
function suggest(words) {
  let changed = false;
  const out = words.map(w => {
    const i = lower(w); if ((vocab[i] || '').startsWith(w) || w.length < 4) return w;
    let best = null, bs = 0; const max = w.length > 6 ? 2 : 1;
    for (let j = 0; j < vocab.length; j++) { const l = lev(w, vocab[j], max); if (l <= max) { P = pb0 + poff[j]; const s = Math.log(1 + vi()) - l * 3; if (!best || s > bs) { best = vocab[j]; bs = s; } } }
    if (best) { changed = true; return best; } return w;
  });
  return changed ? out.join(' ') : null;
}
const blockOf = (d, p) => { const a = blockEnds[d]; if (p < titleEnd[d]) return -1; if (p >= bodyEnd[d]) return -2; let l = 0, h = a.length - 1; while (l < h) { const m = (l + h) >> 1; if (a[m] > p) h = m; else l = m + 1; } return l; };

function search({ q, filter, notes }) {
  const { words, phrases } = parse(q);
  if (!words.length && !phrases.length) return { results: [], terms: [], phrases: [] };
  const N = lib.docs.length, ok = new Uint8Array(N);
  lib.docs.forEach((d, i) => { ok[i] = (!d.d || filter.one === d.i) && (filter.g == null || d.g === filter.g) && (filter.h == null || (d.h || []).includes(filter.h)) && (!filter.l || (d.l || 'es') === filter.l) && (!filter.one || d.i === filter.one) ? 1 : 0; });
  const lists = phrases.map(p => lookupPhrase(p, ok)).concat(words.map(w => lookup(w, ok)));
  lists.sort((a, b) => a.size - b.size);
  const res = [];
  for (const d of lists[0].keys()) {
    if (!lists.every(l => l.has(d))) continue;
    const lim = notes ? noteEnd[d] : bodyEnd[d];
    const at = new Map(); let score = 0, inAll = true, titleHits = 0, hits = 0;
    lists.forEach((l, k) => {
      const e = l.get(d); let got = false, tit = false;
      for (const a of e.p) for (const p of a) {
        if (p >= lim) continue; got = true; hits++;
        const b = blockOf(d, p); if (b === -1) { tit = true; continue; }
        const x = at.get(b) || { m: 0, n: 0 }; x.m |= 1 << k; x.n++; at.set(b, x);
      }
      if (!got) inAll = false;
      const idf = Math.log(1 + N / (l.size + 1)), dl = lib.docs[d].w / 1800;
      score += idf * (e.n * 2.2 / (e.n + 1.2 * (.35 + .65 * dl))) * e.w;
      if (tit) { titleHits++; score += idf * 2.5 * e.w; }
    });
    if (!inAll) continue;
    let bb = null, bs = -1;
    for (const [b, x] of at) { let c = 0, m = x.m; while (m) { c += m & 1; m >>= 1; } const s = c * 10 + Math.min(x.n, 5) - (b === -2 ? 4 : 0); if (s > bs || (s === bs && b >= 0 && b < bb)) { bs = s; bb = b; } }
    const near = bs < 0 ? 0 : Math.floor(bs / 10) / lists.length;
    score *= .6 + .6 * near;
    if (titleHits === lists.length) score *= 1.5;
    res.push({ d, b: bb == null ? -1 : bb, s: score, n: hits });
  }
  res.sort((a, b) => b.s - a.s || a.d - b.d);
  const out = { results: res, terms: words, phrases: phrases.map(p => p.join(' ')) };
  if (!res.length && words.length) out.suggest = suggest(words);
  return out;
}

/* ---- fragmentos: se leen del paquete de texto correspondiente */
const chunks = new Map();
function chunk(k) {
  if (chunks.has(k)) return chunks.get(k);
  const p = fetch('data/' + lib.chunks[k][0]).then(r => { if (!r.ok) throw 0; return r.json(); });
  p.catch(() => chunks.delete(k)); chunks.set(k, p);
  if (chunks.size > 14) chunks.delete(chunks.keys().next().value);
  return p;
}
const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>' };
const plain = h => h.replace(/<a class="fn".*?<\/a>/g, '').replace(/<br>/g, ' ').replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt);/g, m => ENT[m]).replace(/\s+/g, ' ').trim();
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const foldKeep = s => { let o = ''; for (const ch of s) { const f = fold(ch); o += f.length === ch.length ? f : (f + ch).slice(0, ch.length); } return o; };
const rx = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function matcher(terms, phrases) {
  const cjk = /[\u3400-\u9fff]/;
  const parts = phrases.map(p => p.split(' ').map(rx).join(cjk.test(p) ? '[^\\p{L}\\p{N}]*' : '[^\\p{L}\\p{N}]+') + (cjk.test(p) ? '' : '(?![\\p{L}\\p{N}])'))
    .concat([...terms].sort((a, b) => b.length - a.length).map(t => rx(t) + (cjk.test(t) ? '' : t.length < 3 || /^\d+$/.test(t) ? '(?![\\p{L}\\p{N}])' : '[\\p{L}\\p{N}]*')));
  return parts.length ? new RegExp((cjk.test(terms.join('') + phrases.join('')) ? '' : '(?<![\\p{L}\\p{N}])') + '(?:' + parts.join('|') + ')', 'gu') : null;
}
function snippet(text, re, len = 270) {
  const f = foldKeep(text); let start = 0, end = text.length;
  if (re && text.length > len) {
    re.lastIndex = 0; const m = re.exec(f);
    start = Math.max(0, (m ? m.index : 0) - 90);
    if (start) { const sp = text.indexOf(' ', start); if (sp > 0 && sp - start < 20) start = sp + 1; }
    end = Math.min(text.length, start + len);
    if (end < text.length) { const sp = text.lastIndexOf(' ', end); if (sp > start + len * .7) end = sp; }
  }
  let out = '', at = start, m;
  if (re) { re.lastIndex = start; while ((m = re.exec(f)) && m.index < end) { if (!m[0]) break; const e = Math.min(end, m.index + m[0].length); out += esc(text.slice(at, m.index)) + '<mark>' + esc(text.slice(m.index, e)) + '</mark>'; at = e; } }
  return (start ? '… ' : '') + out + esc(text.slice(at, end)) + (end < text.length ? ' …' : '');
}
async function snippets(id, hits, terms, phrases) {
  const re = matcher(terms, phrases), by = new Map();
  hits.forEach(h => { const k = lib.docs[h.d].k; if (!by.has(k)) by.set(k, []); by.get(k).push(h); });
  for (const [k, hs] of by) {
    let c; try { c = await chunk(k); } catch (e) { continue; }
    if (id !== latest) return;
    postMessage({ type: 'snips', id, snips: hs.map(h => {
      const r = c[lib.docs[h.d].i]; let t = '', note = false;
      if (h.b === -2) { note = true; for (const x of Object.values(r.n || {})) { const p = plain(x); if (re) { re.lastIndex = 0; if (re.test(foldKeep(p))) { t = p; break; } } } }
      else { const m = r.h.match(new RegExp(` id="b${Math.max(0, h.b)}">([\\s\\S]*?)(?= id="b${Math.max(0, h.b) + 1}">|$)`)); t = m ? plain(m[1].replace(/<[^>]*$/, '')) : ''; }
      return { d: h.d, note, h: snippet(t, re) };
    }) });
  }
}
let latest = 0, last = null;
onmessage = async e => {
  const m = e.data;
  if (m.type === 'init') { init(m).catch(() => {}); return; }
  latest = m.id;
  try { await init(m); } catch (e) { return; }
  if (m.id !== latest) return;
  if (m.type === 'search') { last = search(m); last.key = m.key; }
  if (!last) return;
  const page = last.results.slice(m.from, m.from + m.count);
  postMessage({ type: 'results', id: m.id, results: page, total: last.results.length, passages: last.results.reduce((a, r) => a + r.n, 0), terms: last.terms, phrases: last.phrases, suggest: last.suggest });
  snippets(m.id, page, last.terms, last.phrases);
};
