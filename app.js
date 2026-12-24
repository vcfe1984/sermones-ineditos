/* Sermones inéditos — app */
(() => {
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const view = $('#view');
const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = n => Number(n).toLocaleString('es', { useGrouping: 'always' });
const store = {
  get(k, d) { try { const v = localStorage.getItem('sermones.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('sermones.' + k, JSON.stringify(v)); } catch (e) {} }
};
const HUES = ['#1F4E79', '#8E2F3C', '#7A5A14', '#4C6B3C', '#A0522D', '#5B4A86', '#2F6B6B', '#6B5B4B', '#5F6B76'];
const LANG = { it: 'Italiano', pt: 'Portugués', en: 'Inglés', de: 'Alemán', fr: 'Francés', la: 'Latín', uk: 'Ucraniano', ru: 'Ruso', zh: 'Chino' };
const DATA_CACHE = 'sermones-datos';
const svg = (p, c = '') => `<svg class="${c}" viewBox="0 0 24 24">${p}</svg>`;
const ICON = {
  copy: svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
  link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  mark: svg('<path d="M7 4h10v16l-5-3.5L7 20z"/>'),
  share: svg('<path d="M12 15V4M8 8l4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>'),
  print: svg('<path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2M7 14h10v6H7z"/>'),
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  play: svg('<path d="M8 5v14l11-7z"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>', 'ln'),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>', 's-ico'),
  orn: svg('<path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z"/>')
};
let LIB = null;
const META = new Map(), CHUNKS = new Map();
const settings = Object.assign({ theme: 'auto', size: 19, font: 'serif' }, store.get('settings', {}));
let marks = store.get('marks', []);
let pendingHL = null, cameFrom = '#/';
const scrollMemo = new Map();
const mins = d => Math.max(1, Math.round(d.w / 210)) + ' min';
const cat = d => LIB.cats[d.g];
const chip = d => d.l ? `<span class="tag">${LANG[d.l] || d.l}</span>` : '';

/* ---------------------------------------------------------------- arranque y rutas */
async function boot() {
  applySettings();
  try { LIB = await fetch('data/library.json').then(r => { if (!r.ok) throw 0; return r.json(); }); }
  catch (e) { view.innerHTML = '<div class="empty"><div class="big">No se pudo cargar la biblioteca</div>Compruebe la conexión e inténtelo de nuevo.</div>'; return; }
  LIB.docs.forEach((d, i) => { d.x = i; META.set(d.i, d); });
  setupChrome();
  addEventListener('hashchange', route);
  route();
  setupSW();
}
let currentKey = '';
function route() {
  if (currentKey) scrollMemo.set(currentKey, scrollY);
  const [path, qs] = location.hash.replace(/^#\/?/, '').split('?');
  let parts; try { parts = path.split('/').filter(Boolean).map(decodeURIComponent); } catch (e) { parts = []; }
  closeAll(); findOff();
  document.body.classList.remove('in-doc', 'title-visible', 'no-toc');
  if (parts[0] === 'd' && META.has(parts[1])) { currentKey = 'd/' + parts[1]; return showDoc(META.get(parts[1]), parts[2]); }
  view.dataset.doc = '';
  cameFrom = location.hash || '#/';
  if (parts[0] === 'c' || parts[0] === 't') { currentKey = parts.join('/'); if (showList(parts[0], parts[1])) return; }
  if (parts[0] === 'buscar') { currentKey = 'buscar'; return showSearch(new URLSearchParams(qs || '')); }
  if (parts[0] === 'guardados') { currentKey = 'guardados'; return showMarks(); }
  currentKey = 'home'; cameFrom = '#/'; showHome();
}
function go(h) { if (location.hash === h) route(); else location.hash = h; }
const restore = k => scrollTo(0, scrollMemo.get(k) || 0);

/* ---------------------------------------------------------------- inicio */
function today() {
  const pool = LIB.docs.filter(d => d.g < 4 && !d.l && !d.d && d.w > 500 && d.w < 3200);
  const n = new Date(), day = Math.floor(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / 864e5);
  return pool[(day * 7919) % pool.length];
}
function showHome() {
  document.title = LIB.title;
  const last = store.get('last'), lm = last && META.get(last.d), td = today();
  const count = LIB.cats.map((c, i) => LIB.docs.filter(d => d.g === i).length);
  view.innerHTML = `<div class="home">
    <section class="hero">
      <div class="overline">P. Carlos Miguel Buela</div>
      <h1>Sermones inéditos</h1>
      <form class="searchbox" id="home-search" role="search">${ICON.search}
        <input type="search" id="home-q" placeholder="Buscar en ${num(LIB.docs.length)} textos…" autocomplete="off" enterkeyhint="search" aria-label="Buscar"><kbd>/</kbd></form>
      <div class="hint">Pruebe <code>confianza María</code>, <code>"siete palabras"</code> o un código, <code>C 016</code></div>
      <div class="duo">
        ${lm ? `<a class="continue" href="#/d/${lm.i}/${last.a || ''}"><span class="c-ico">${ICON.play}</span><span><span class="c-s">Continuar leyendo</span><span class="c-t">${esc(lm.t)}</span></span></a>` : ''}
        <a class="continue" href="#/d/${td.i}"><span class="c-ico">${ICON.sun}</span><span><span class="c-s">Para leer hoy · ${mins(td)}</span><span class="c-t">${esc(td.t)}</span></span></a>
      </div>
    </section>
    <section class="group"><div class="group-head"><h2>Secciones</h2></div>
      <div class="cards">${LIB.cats.map((c, i) => `<a class="card" href="#/c/${c.id}" style="--hue:${HUES[i]}"><span class="t">${esc(c.title)}</span><span class="m"><span><b>${count[i]}</b> textos</span></span></a>`).join('')}</div></section>
    <section class="group"><div class="group-head"><h2>Temas</h2><span>según el título</span></div>
      <div class="themes">${LIB.themes.map((t, i) => `<a class="chip" href="#/t/${t[0]}">${esc(t[1])} <span>${LIB.docs.filter(d => (d.h || []).includes(i)).length}</span></a>`).join('')}</div></section>
    <div class="foot">${num(LIB.docs.length)} textos · ${num(Math.round(LIB.docs.reduce((a, d) => a + d.w, 0) / 1e5) / 10)} millones de palabras · versión ${LIB.version}, ${esc(LIB.built)}<br>
      Material de trabajo sin revisión editorial. Algunos textos recogen escritos de otros autores.</div>
  </div>`;
  const inp = $('#home-q');
  const f = () => { if (inp.value.trim()) go('#/buscar?q=' + encodeURIComponent(inp.value)); };
  inp.addEventListener('input', f);
  $('#home-search').addEventListener('submit', e => { e.preventDefault(); f(); });
  restore('home');
}

/* ---------------------------------------------------------------- listas */
const listState = {};
function row(d) {
  return `<li><a class="row" href="#/d/${d.i}">${d.c ? `<span class="rc">${esc(d.c)}</span>` : '<span class="rc"></span>'}<span class="rt">${esc(d.t)}${chip(d)}</span><span class="rm">${d.y ? d.y + ' · ' : ''}${mins(d)}</span></a></li>`;
}
function showList(kind, id) {
  const i = kind === 'c' ? LIB.cats.findIndex(c => c.id === id) : LIB.themes.findIndex(t => t[0] === id);
  if (i < 0) return false;
  const title = kind === 'c' ? LIB.cats[i].title : LIB.themes[i][1];
  const all = LIB.docs.filter(d => kind === 'c' ? d.g === i : (d.h || []).includes(i));
  const pend = kind === 'c' ? LIB.pending.filter(p => p.g === i) : [];
  const st = listState[kind + id] || (listState[kind + id] = { q: '', l: '', s: 'code' });
  const langs = [...new Set(all.map(d => d.l || 'es'))];
  document.title = title + ' · ' + LIB.title;
  view.innerHTML = `<div class="page"><div class="list-head"><div class="overline">${kind === 'c' ? 'Sección' : 'Tema'}</div><h1>${esc(title)}</h1><span class="muted" id="l-n"></span></div>
    <div class="list-tools"><input type="search" id="l-q" placeholder="Filtrar por título o código" aria-label="Filtrar" value="${esc(st.q)}" autocomplete="off">
      ${langs.length > 1 ? `<select id="l-l" aria-label="Idioma"><option value="">Todos los idiomas</option>${langs.map(l => `<option value="${l}">${l === 'es' ? 'Español' : LANG[l]}</option>`).join('')}</select>` : ''}
      <select id="l-s" aria-label="Orden"><option value="code">Por código</option><option value="az">Alfabético</option><option value="short">Más breves</option><option value="year">Por año</option></select></div>
    <ul class="rows${all.some(d => d.c) ? '' : ' nocode'}" id="l-rows"></ul>
    ${pend.length ? `<details class="pend"><summary>${pend.length === 1 ? '1 texto pendiente' : pend.length + ' textos pendientes'}: están en el catálogo, pero falta el contenido</summary><ul class="rows">${pend.map(p => `<li><div class="row off"><span class="rc">${esc(p.c)}</span><span class="rt">${esc(p.t)}</span><span class="rm">${p.r ? 'archivo dañado' : 'falta el texto'}</span></div></li>`).join('')}</ul></details>` : ''}</div>`;
  const draw = () => {
    const ws = fold(st.q).split(/\s+/).filter(Boolean);
    let r = all.filter(d => (!st.l || (d.l || 'es') === st.l) && ws.every(w => fold(d.c + ' ' + d.c.replace(/\s0*/, '') + ' ' + d.t + ' ' + (d.y || '')).includes(w)));
    if (st.s === 'az') r = [...r].sort((a, b) => a.t.replace(/^[^\p{L}\p{N}]+/u, '').localeCompare(b.t.replace(/^[^\p{L}\p{N}]+/u, ''), 'es'));
    if (st.s === 'short') r = [...r].sort((a, b) => a.w - b.w);
    if (st.s === 'year') r = r.filter(d => d.y).sort((a, b) => a.y - b.y);
    $('#l-n').textContent = `${num(r.length)} texto${r.length === 1 ? '' : 's'}${st.s === 'year' ? ' con fecha en el encabezado' : ''}`;
    $('#l-rows').innerHTML = r.map(row).join('') || '<div class="empty">Ningún título coincide con el filtro.</div>';
  };
  $('#l-s').value = st.s; if ($('#l-l')) $('#l-l').value = st.l;
  $('#l-q').oninput = e => { st.q = e.target.value; draw(); };
  $('#l-s').onchange = e => { st.s = e.target.value; draw(); };
  if ($('#l-l')) $('#l-l').onchange = e => { st.l = e.target.value; draw(); };
  draw(); restore(currentKey);
  return true;
}

/* ---------------------------------------------------------------- lectura */
function loadChunk(k) {
  if (!CHUNKS.has(k)) {
    const p = fetch('data/' + LIB.chunks[k][0]).then(r => { if (!r.ok) throw 0; return r.json(); });
    p.catch(() => CHUNKS.delete(k)); CHUNKS.set(k, p);
    if (CHUNKS.size > 6) CHUNKS.delete(CHUNKS.keys().next().value);
  }
  return CHUNKS.get(k);
}
let cur = null;
async function showDoc(d, anchor) {
  document.body.classList.add('in-doc');
  $('#bar-doc-title').textContent = d.t;
  document.title = d.t + ' · ' + LIB.title;
  const fresh = view.dataset.doc !== d.i;
  if (fresh) {
    view.dataset.doc = '';
    view.innerHTML = '<div class="loading"><span><span class="spinner"></span>Abriendo…</span></div>';
    const key = currentKey; let r;
    try { r = (await loadChunk(d.k))[d.i]; } catch (e) {
      if (key === currentKey) view.innerHTML = '<div class="empty"><div class="big">Texto no disponible</div>Aún no está descargado en este dispositivo. Conéctese a internet y vuelva a abrirlo.</div>'; return;
    }
    if (key !== currentKey) return;
    cur = r;
    const nb = (k => { for (let i = d.x + k; LIB.docs[i] && LIB.docs[i].g === d.g; i += k) return LIB.docs[i]; });
    const prev = nb(-1), next = nb(1);
    const sib = d.c ? LIB.docs.filter(x => x.c === d.c && x !== d) : [];
    const toc = r.t || [], nk = Object.keys(r.n || {});
    const tocHTML = toc.map(t => `<li class="l${t[1]}" style="--lv:${t[1]}"><a href="#/d/${d.i}/b${t[0]}" data-a="b${t[0]}">${esc(t[2])}</a></li>`).join('');
    view.innerHTML = `<div class="reader${toc.length ? '' : ' solo'}" style="--hue:${HUES[d.g]}">
      <aside class="reader-side"><div class="overline" style="margin:4px 12px 10px">Índice</div><ol class="toc-list" id="side-toc">${tocHTML}</ol></aside>
      <div class="reader-main"><article class="doc" id="doc" lang="${d.l || 'es'}">
        <header class="doc-head"><div class="overline"><a class="muted-a" href="#/c/${cat(d).id}">${esc(cat(d).title)}</a>${d.c ? ' · ' + esc(d.c) : ''}</div>
          <h1 id="doc-h1">${esc(d.t)}</h1>
          <div class="meta">${d.y ? `<span>${d.y}</span>` : ''}<span>${mins(d)}</span><span>${num(d.w)} palabras</span>${nk.length ? `<span>${nk.length} nota${nk.length > 1 ? 's' : ''}</span>` : ''}${d.l ? `<span>${LANG[d.l]}</span>` : ''}</div>
          ${sib.length ? `<div class="variants">${sib.map(s => `<a class="chip" href="#/d/${s.i}">${esc(s.t)}${chip(s)}</a>`).join('')}</div>` : ''}
          <div class="doc-tools"><button class="btn" data-tool="save">${ICON.mark}<span></span></button><button class="btn" data-tool="copy">${ICON.copy}Copiar</button>${navigator.share ? `<button class="btn" data-tool="share">${ICON.share}Compartir</button>` : ''}<button class="btn" data-tool="print">${ICON.print}Imprimir</button></div>
        </header>
        ${r.h}
        ${nk.length ? `<details class="notes" id="notes"${nk.length < 12 ? ' open' : ''}><summary>Notas (${nk.length})</summary>${nk.map(k => `<div id="n${k}"><a class="nn" href="#" data-back="${k}">${k.replace('e', '')}</a>${r.n[k]}</div>`).join('')}</details>` : ''}
        <nav class="doc-nav">${prev ? `<a class="prev" href="#/d/${prev.i}"><small>Anterior${prev.c ? ' · ' + esc(prev.c) : ''}</small><span>${esc(prev.t)}</span></a>` : ''}${next ? `<a class="next" href="#/d/${next.i}"><small>Siguiente${next.c ? ' · ' + esc(next.c) : ''}</small><span>${esc(next.t)}</span></a>` : ''}</nav>
      </article></div></div>`;
    view.dataset.doc = d.i;
    $('#toc-title').textContent = d.t; $('#toc-list').innerHTML = tocHTML;
    markSaved(); observeTitle();
    if (!anchor) restore(currentKey);
  }
  document.body.classList.toggle('no-toc', !(cur && cur.t));
  if (!anchor && fresh) store.set('last', { d: d.i, a: '' });
  const hl = pendingHL; pendingHL = null;
  if (hl) requestAnimationFrame(() => findOn(hl, anchor));
  else if (anchor) requestAnimationFrame(() => { const el = document.getElementById(anchor); if (el) { el.scrollIntoView({ block: 'start' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 2400); } });
}

/* resaltado de la búsqueda y salto entre apariciones */
const rx = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const foldKeep = s => { let o = ''; for (const ch of s) { const f = fold(ch); o += f.length === ch.length ? f : (f + ch).slice(0, ch.length); } return o; };
let hits = [], hit = -1;
function findOn({ terms, phrases, note }, anchor) {
  const cjk = /[\u3400-\u9fff]/, any = cjk.test(terms.join('') + phrases.join(''));
  const parts = phrases.map(p => p.split(' ').map(rx).join(any ? '[^\\p{L}\\p{N}]*' : '[^\\p{L}\\p{N}]+') + (any ? '' : '(?![\\p{L}\\p{N}])'))
    .concat([...terms].sort((a, b) => b.length - a.length).map(t => rx(t) + (any ? '' : t.length < 3 || /^\d+$/.test(t) ? '(?![\\p{L}\\p{N}])' : '[\\p{L}\\p{N}]*')));
  if (!parts.length) return;
  const re = new RegExp((any ? '' : '(?<![\\p{L}\\p{N}])') + '(?:' + parts.join('|') + ')', 'gu');
  hits = [];
  for (const el of $$('#doc [id^="b"], #notes>div')) {
    if (el.querySelector('[id^="b"]')) continue;
    // une los trozos de texto del bloque para encontrar frases partidas por cursivas o notas
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentNode.closest('.fn,.nn') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const nodes = []; let n, all = ''; while ((n = w.nextNode())) { nodes.push([n, all.length]); all += n.nodeValue; }
    const f = foldKeep(all), rs = []; let m; re.lastIndex = 0;
    while ((m = re.exec(f)) && m[0]) rs.push([m.index, m.index + m[0].length]);
    if (!rs.length) continue;
    const groups = rs.map(() => []);
    for (const [node, off] of nodes.reverse()) {
      const len = node.nodeValue.length;
      for (let i = rs.length - 1; i >= 0; i--) {
        const a = Math.max(rs[i][0] - off, 0), b = Math.min(rs[i][1] - off, len);
        if (a >= b) continue;
        const r = document.createRange(); r.setStart(node, a); r.setEnd(node, b);
        const mk = document.createElement('mark'); r.surroundContents(mk); groups[i].unshift(mk);
      }
    }
    hits.push(...groups.filter(g => g.length));
  }
  if (!hits.length) { const el = anchor && document.getElementById(anchor); if (el) el.scrollIntoView(); return; }
  const el = note ? $('#notes') : anchor && document.getElementById(anchor);
  let i = el ? hits.findIndex(h => el.contains(h[0])) : 0;
  $('#findbar').hidden = false; findGo(Math.max(0, i));
}
function findGo(i) {
  (hits[hit] || []).forEach(m => m.classList.remove('cur'));
  hit = (i + hits.length) % hits.length;
  hits[hit].forEach(m => m.classList.add('cur'));
  const dt = hits[hit][0].closest('details'); if (dt) dt.open = true;
  hits[hit][0].scrollIntoView({ block: 'center' });
  $('#find-n').textContent = `${hit + 1} de ${hits.length}`;
}
function findOff() {
  $('#findbar').hidden = true; hits = []; hit = -1;
  $$('#doc mark').forEach(m => { const p = m.parentNode; m.replaceWith(...m.childNodes); p.normalize(); });
}

let io = null;
function observeTitle() {
  if (io) io.disconnect();
  io = new IntersectionObserver(es => es.forEach(e => document.body.classList.toggle('title-visible', e.isIntersecting)), { rootMargin: '-60px 0px 0px 0px' });
  io.observe($('#doc-h1'));
}
let ticking = false, saveT = null;
function onScroll() {
  $('#topbar').classList.toggle('scrolled', scrollY > 4);
  if (!view.dataset.doc || ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    const doc = $('#doc'); if (!doc) return;
    const max = document.documentElement.scrollHeight - innerHeight;
    $('#progress').style.width = (max > 0 ? Math.min(100, scrollY / max * 100) : 0) + '%';
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      const b = topBlock(); if (!b || !view.dataset.doc) return;
      store.set('last', { d: view.dataset.doc, a: b.id === 'b0' ? '' : b.id });
      const n = +b.id.slice(1), t = ((cur && cur.t) || []).filter(t => t[0] <= n).pop();
      $$('.toc-list a').forEach(a => a.classList.toggle('active', !!t && a.dataset.a === 'b' + t[0]));
      const s = $('#side-toc a.active'), box = $('.reader-side');
      if (s && box) { const r = s.getBoundingClientRect(), q = box.getBoundingClientRect(); if (r.top < q.top + 40 || r.bottom > q.bottom - 40) box.scrollTop += r.top - q.top - q.height / 3; }
    }, 200);
  });
}
function topBlock() {
  const bs = $$('#doc [id^="b"]'); let l = 0, h = bs.length - 1, r = null;
  while (l <= h) { const m = (l + h) >> 1; if (bs[m].getBoundingClientRect().bottom > 90) { r = bs[m]; h = m - 1; } else l = m + 1; }
  return r;
}

/* ---------------------------------------------------------------- citar, copiar, guardar */
const cite = d => `P. Carlos Buela, «${d.t.replace(/[«»]/g, '"')}»${d.c ? ` (${d.c})` : ''}, inédito`;
const url = (d, a) => location.href.split('#')[0] + `#/d/${d.i}${a ? '/' + a : ''}`;
function plain(el) { const c = el.cloneNode(true); $$('.fn,.act,.nn', c).forEach(x => x.remove()); $$('br', c).forEach(x => x.replaceWith('\n')); return c.textContent.trim(); }
function wholeText() { return $$('#doc [id^="b"]').filter(e => !e.querySelector('[id^="b"]')).map(plain).filter(Boolean).join('\n\n'); }
async function copy(t, msg) {
  try { await navigator.clipboard.writeText(t); }
  catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
  toast(msg);
}
async function share(d, text, a) { try { await navigator.share({ title: d.t, text, url: url(d, a) }); } catch (e) {} }
const markIdx = (d, a) => marks.findIndex(m => m.d === d.i && m.a === a);
function toggleMark(d, a, text) {
  const i = markIdx(d, a);
  if (i >= 0) { marks.splice(i, 1); toast('Quitado de Guardados'); }
  else { marks.unshift({ d: d.i, a, t: text.length > 260 ? text.slice(0, 260) + '…' : text }); toast('Guardado'); }
  store.set('marks', marks); markSaved();
}
function markSaved() {
  const d = META.get(view.dataset.doc); if (!d) return;
  $$('#doc .saved').forEach(p => p.classList.remove('saved'));
  marks.forEach(m => { if (m.d === d.i && m.a) { const el = document.getElementById(m.a); if (el) el.classList.add('saved'); } });
  const b = $('[data-tool="save"]'), on = markIdx(d, '') >= 0;
  b.classList.toggle('on', on); $('span', b).textContent = on ? 'Guardado' : 'Guardar'; b.setAttribute('aria-pressed', on);
}
function unpick() { $$('#doc .picked').forEach(p => p.classList.remove('picked')); $$('#doc .act').forEach(a => a.remove()); }
function docClicks(e) {
  const d = META.get(view.dataset.doc); if (!d) return;
  const fn = e.target.closest('a.fn');
  if (fn) { e.preventDefault(); const n = cur.n && cur.n[fn.dataset.fn]; if (n) openPop(fn, `<div class="p-k">Nota ${esc(fn.textContent)}</div>${n}`); return; }
  const back = e.target.closest('[data-back]');
  if (back) { e.preventDefault(); const a = $(`#doc a.fn[data-fn="${back.dataset.back}"]`); if (a) { a.scrollIntoView({ block: 'center' }); const p = a.closest('[id^="b"]'); p.classList.add('flash'); setTimeout(() => p.classList.remove('flash'), 2400); } return; }
  const tool = e.target.closest('[data-tool]');
  if (tool) {
    const t = tool.dataset.tool;
    if (t === 'save') toggleMark(d, '', wholeText());
    if (t === 'copy') copy(`${d.t}\n\n${wholeText()}\n\n— ${cite(d)}`, 'Texto completo copiado');
    if (t === 'share') share(d, cite(d));
    if (t === 'print') { const n = $('#notes'); if (n) n.open = true; print(); }
    return;
  }
  const act = e.target.closest('.act'); if (act) { paraMenu(d, act.parentNode, act); return; }
  if (e.target.closest('a,button,summary')) return;
  const img = e.target.closest('.doc img'); if (img) { open(img.src, '_blank'); return; }
  if (String(getSelection())) return;
  const p = e.target.closest('#doc p[id^="b"], #doc li[id^="b"]');
  const was = p && p.classList.contains('picked'); unpick();
  if (p && !was) { p.classList.add('picked'); p.style.position = 'relative'; const b = document.createElement('button'); b.className = 'act'; b.type = 'button'; b.textContent = '¶'; b.setAttribute('aria-label', 'Opciones del párrafo'); p.append(b); }
}
function paraMenu(d, p, anchor) {
  const text = plain(p), quote = `«${text}»\n— ${cite(d)}`;
  openPop(anchor, `<div class="p-k">Párrafo</div><div class="pop-actions">
    <button data-act="copy">${ICON.copy}Copiar con cita</button><button data-act="link">${ICON.link}Copiar enlace</button>
    ${navigator.share ? `<button data-act="share">${ICON.share}Compartir</button>` : ''}<button data-act="mark">${ICON.mark}${markIdx(d, p.id) >= 0 ? 'Quitar de Guardados' : 'Guardar párrafo'}</button></div>`);
  $('#pop-in').onclick = e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'copy') copy(quote, 'Párrafo copiado');
    if (b.dataset.act === 'link') copy(url(d, p.id), 'Enlace copiado');
    if (b.dataset.act === 'share') share(d, quote, p.id);
    if (b.dataset.act === 'mark') toggleMark(d, p.id, text);
    closePop(); unpick();
  };
}
function openPop(anchor, html) {
  const pop = $('#pop'); $('#pop-in').innerHTML = html; $('#pop-in').onclick = null; $('#pop-in').scrollTop = 0;
  pop.style.left = pop.style.top = ''; pop.classList.add('open'); pop.setAttribute('aria-hidden', 'false');
  const r = anchor.getBoundingClientRect(), q = pop.getBoundingClientRect();
  let top = r.bottom + 10; if (top + q.height > innerHeight - 12) top = Math.max(12, r.top - q.height - 10);
  pop.style.left = Math.min(Math.max(12, r.left + r.width / 2 - q.width / 2), innerWidth - q.width - 12) + 'px'; pop.style.top = top + 'px';
}
function closePop() { $('#pop').classList.remove('open'); $('#pop').setAttribute('aria-hidden', 'true'); }

function showMarks() {
  document.title = 'Guardados · ' + LIB.title;
  const ms = marks.map((m, i) => ({ m, i, d: META.get(m.d) })).filter(x => x.d);
  view.innerHTML = `<div class="page"><div class="page-head"><h1>Guardados</h1>${ms.length ? '<button class="btn small" id="m-copy">Copiar todo</button>' : ''}</div>
    ${ms.length ? `<ul class="results">${ms.map(({ m, i, d }) => `<li class="mark-item"><a class="result" style="--hue:${HUES[d.g]}" href="#/d/${d.i}${m.a ? '/' + m.a : ''}"><div class="r-top"><span class="r-doc">${esc(d.c || cat(d).title)}</span><span>${m.a ? 'Párrafo' : 'Texto completo'}</span></div><span class="r-t">${esc(d.t)}</span><div class="snip">${esc(m.t)}</div></a>
      <button class="icon-btn rm" data-i="${i}" aria-label="Quitar">${svg('<path d="M6 6l12 12M18 6L6 18"/>')}</button></li>`).join('')}</ul>`
    : '<div class="empty"><div class="big">Aún no ha guardado nada</div>Dentro de un texto, pulse «Guardar»; o toque un párrafo y después ¶ para guardar solo ese párrafo.</div>'}</div>`;
  $$('.rm', view).forEach(b => b.onclick = () => { marks.splice(+b.dataset.i, 1); store.set('marks', marks); showMarks(); });
  const c = $('#m-copy'); if (c) c.onclick = () => copy(ms.map(({ m, d }) => `«${m.t}»\n— ${cite(d)}`).join('\n\n'), 'Lista copiada');
  restore('guardados');
}

/* ---------------------------------------------------------------- búsqueda */
let worker = null, reqId = 0, workerReady = false;
const S = { q: '', f: '', l: '', notes: true };
let R = null;   // resultados mostrados
function searchWorker() {
  if (worker) return worker;
  worker = new Worker('search-worker.js');
  worker.onmessage = e => {
    const m = e.data;
    if (m.type === 'ready') workerReady = true;
    if (m.type === 'error') { const st = $('#res-status'); if (st) st.textContent = 'El índice de búsqueda aún no está descargado. Conéctese a internet y pruebe de nuevo.'; }
    if (m.id !== reqId) return;
    if (m.type === 'results') drawResults(m);
    if (m.type === 'snips') m.snips.forEach(s => { if (!R) return; R.snips[s.d] = s; const el = $(`#s-results [data-x="${s.d}"] .snip`); if (el) el.innerHTML = snipHTML(s); });
  };
  worker.postMessage({ type: 'init', url: 'data/' + LIB.index[0], lib: { chunks: LIB.chunks, docs: LIB.docs } });
  return worker;
}
const snipHTML = s => (s.note ? '<span class="fnote">En nota: </span>' : '') + s.h;
function showSearch(params) {
  document.title = 'Buscar · ' + LIB.title;
  S.q = params.get('q') || ''; S.f = params.get('en') || ''; S.l = params.get('l') || '';
  const one = META.get(S.f);
  view.innerHTML = `<div class="search">
    <form class="searchbox" id="s-form" role="search">${ICON.search}<input type="search" id="s-q" placeholder="Palabras, &quot;frase exacta&quot; o código" autocomplete="off" enterkeyhint="search" aria-label="Buscar" value="${esc(S.q)}">
      <button type="button" class="clear" id="s-clear" aria-label="Borrar"${S.q ? '' : ' hidden'}>${svg('<path d="M6 6l12 12M18 6L6 18"/>')}</button></form>
    <div class="list-tools" style="position:static">
      <select id="s-f" aria-label="Dónde buscar" style="flex:1 1 200px;min-width:0"><option value="">En todos los textos</option>${one ? `<option value="${one.i}">Solo en «${esc(one.t)}»</option>` : ''}
        <optgroup label="Secciones">${LIB.cats.map(c => `<option value="c:${c.id}">${esc(c.title)}</option>`).join('')}</optgroup><optgroup label="Temas">${LIB.themes.map(t => `<option value="t:${t[0]}">${esc(t[1])}</option>`).join('')}</optgroup></select>
      <select id="s-l" aria-label="Idioma"><option value="">Todos los idiomas</option><option value="es">Español</option>${[...new Set(LIB.docs.map(d => d.l).filter(Boolean))].map(l => `<option value="${l}">${LANG[l]}</option>`).join('')}</select></div>
    <div class="res-meta"><span id="res-status" role="status"></span><label><input type="checkbox" id="s-notes"${S.notes ? ' checked' : ''}> Incluir notas</label></div>
    <div id="s-results"></div></div>`;
  const inp = $('#s-q'); let t;
  $('#s-f').value = S.f; $('#s-l').value = S.l;
  const again = () => { const p = new URLSearchParams(); if (S.q) p.set('q', S.q); if (S.f) p.set('en', S.f); if (S.l) p.set('l', S.l); history.replaceState(null, '', '#/buscar' + (p.toString() ? '?' + p : '')); cameFrom = location.hash; runSearch(); };
  inp.addEventListener('input', () => { $('#s-clear').hidden = !inp.value; clearTimeout(t); t = setTimeout(() => { S.q = inp.value; again(); }, 180); });
  $('#s-clear').onclick = () => { inp.value = S.q = ''; $('#s-clear').hidden = true; again(); inp.focus(); };
  $('#s-form').onsubmit = e => { e.preventDefault(); inp.blur(); };
  $('#s-f').onchange = e => { S.f = e.target.value; again(); };
  $('#s-l').onchange = e => { S.l = e.target.value; again(); };
  $('#s-notes').onchange = e => { S.notes = e.target.checked; again(); };
  $('#s-results').onclick = e => {
    const sg = e.target.closest('[data-sug]'); if (sg) { inp.value = S.q = sg.dataset.sug; again(); return; }
    if (e.target.closest('#s-more')) { reqId++; R.id = reqId; searchWorker().postMessage({ type: 'more', id: reqId, from: R.list.length, count: 30 }); return; }
    const a = e.target.closest('a.result'); if (a && R) { const s = R.list.find(r => r.d === +a.dataset.x); pendingHL = { terms: R.terms, phrases: R.phrases, note: s && s.b === -2 }; }
  };
  const key = JSON.stringify(S);
  if (R && R.key === key && scrollMemo.get('buscar')) { const old = R; R = null; paint(old); restore('buscar'); }
  else { scrollTo(0, 0); runSearch(); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
}
function codeHits(q) {
  const m = q.trim().match(/^(c|s|m|o|a|e|art|rcn)[\s.]*0*(\d{1,3})([ab])?$/i); if (!m) return [];
  const c = `${m[1].toUpperCase()} ${m[2].padStart(3, '0')}${(m[3] || '').toLowerCase()}`;
  return LIB.docs.filter(d => d.c === c || (!m[3] && d.c.replace(/[ab]$/, '') === c));
}
function runSearch() {
  const q = S.q.trim(), st = $('#res-status'), box = $('#s-results');
  reqId++; R = null;
  if (!q) {
    st.textContent = '';
    box.innerHTML = `<div class="empty"><div class="big">Buscar en todos los textos</div>No importan los acentos ni las mayúsculas.
      <div class="tips"><div class="tip"><code>dolor redentor</code><br>textos con todas las palabras</div><div class="tip"><code>"noche oscura"</code><br>frase exacta, entre comillas</div><div class="tip"><code>misericordi</code><br>también encuentra misericordia, misericordioso…</div><div class="tip"><code>S 215</code> · <code>ART 41</code><br>ir a un texto por su código</div></div></div>`;
    searchWorker(); return;
  }
  st.innerHTML = '<span class="spinner"></span>' + (workerReady ? 'Buscando…' : 'Preparando la búsqueda…');
  const f = {}; if (S.f.startsWith('c:')) f.g = LIB.cats.findIndex(c => c.id === S.f.slice(2)); else if (S.f.startsWith('t:')) f.h = LIB.themes.findIndex(t => t[0] === S.f.slice(2)); else if (S.f) f.one = S.f;
  if (S.l) f.l = S.l;
  searchWorker().postMessage({ type: 'search', id: reqId, q, filter: f, notes: S.notes, from: 0, count: 30 });
}
function drawResults(m) {
  if (!$('#s-results')) return;
  if (R && R.id === m.id) { R.list.push(...m.results); paint(R); return; }
  paint({ id: m.id, key: JSON.stringify(S), q: S.q, list: m.results, total: m.total, passages: m.passages, terms: m.terms, phrases: m.phrases, suggest: m.suggest, snips: {} });
}
function paint(r) {
  R = r;
  const jumps = codeHits(r.q);
  $('#res-status').textContent = r.total ? `${num(r.total)} texto${r.total === 1 ? '' : 's'} · ${num(r.passages)} aparicion${r.passages === 1 ? '' : 'es'}` : '';
  $('#s-results').innerHTML = jumps.map(d => `<a class="jump" href="#/d/${d.i}">${ICON.arrow}<span>${esc(d.c)} · <b>${esc(d.t)}</b></span></a>`).join('')
    + (r.suggest ? `<div class="empty" style="padding:24px">¿Quiso decir <button class="btn small" data-sug="${esc(r.suggest)}">${esc(r.suggest)}</button>?</div>` : '')
    + (!r.total && !jumps.length && !r.suggest ? '<div class="empty"><div class="big">Sin resultados</div>Pruebe con menos palabras o busque «En todos los textos».</div>' : '')
    + `<ul class="results">${r.list.map(x => { const d = LIB.docs[x.d], s = r.snips[x.d]; return `<li><a class="result" data-x="${x.d}" style="--hue:${HUES[d.g]}" href="#/d/${d.i}${x.b >= 0 ? '/b' + x.b : ''}"><div class="r-top"><span class="r-doc">${esc(cat(d).title)}</span><span>${esc(d.c)}</span>${chip(d)}<span style="margin-left:auto">${x.n > 1 ? num(x.n) + ' apariciones' : ''}</span></div><span class="r-t">${esc(d.t)}</span><div class="snip">${s ? snipHTML(s) : ''}</div></a></li>`; }).join('')}</ul>`
    + (r.total > r.list.length ? `<button class="btn more" id="s-more">Mostrar más (${num(r.total - r.list.length)})</button>` : '');
}

/* ---------------------------------------------------------------- barra, ajustes */
function setupChrome() {
  addEventListener('scroll', onScroll, { passive: true });
  view.addEventListener('click', docClicks);
  $('#btn-back').onclick = () => go(cameFrom);
  $('#btn-toc').onclick = () => { $('#toc').classList.add('open'); $('#toc').setAttribute('aria-hidden', 'false'); $('#scrim').classList.add('on'); const a = $('#toc-list a.active'); if (a) a.scrollIntoView({ block: 'center' }); };
  $('#btn-search').onclick = () => { const id = view.dataset.doc; go(id ? '#/buscar?en=' + id : '#/buscar'); };
  $('#btn-marks').onclick = () => go('#/guardados');
  $('#btn-settings').onclick = openSettings;
  $('#scrim').onclick = closeAll; $$('[data-close]').forEach(b => b.onclick = closeAll);
  $('#settings').addEventListener('click', e => { if (e.target.id === 'settings') closeAll(); });
  $('#toc-list').addEventListener('click', e => { if (e.target.closest('a')) closeAll(); });
  $('#find-prev').onclick = () => findGo(hit - 1); $('#find-next').onclick = () => findGo(hit + 1); $('#find-x').onclick = findOff;
  document.addEventListener('click', e => { if (!e.target.closest('#pop,a.fn,.act')) closePop(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closeAll(); findOff(); unpick(); return; }
    if (e.key === '/' && !e.metaKey && !e.ctrlKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); const i = $('#home-q') || $('#s-q'); if (i) i.focus(); else $('#btn-search').click(); }
  });
  const set = k => e => { const b = e.target.closest('button'); if (b) { settings[k] = b.dataset.v; saveSettings(); } };
  $('#seg-theme').onclick = set('theme'); $('#seg-font').onclick = set('font');
  $('#size').oninput = e => { settings.size = +e.target.value; saveSettings(); };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applySettings);
  $('#btn-text').onclick = () => sync(false, true); $('#btn-img').onclick = () => { store.set('imgs', 1); sync(true, true); };
}
function closeAll() {
  $('#toc').classList.remove('open'); $('#toc').setAttribute('aria-hidden', 'true'); $('#scrim').classList.remove('on');
  $('#settings').classList.remove('open'); $('#settings').setAttribute('aria-hidden', 'true'); closePop();
}
function applySettings() {
  const r = document.documentElement;
  if (settings.theme === 'auto') delete r.dataset.theme; else r.dataset.theme = settings.theme;
  if (settings.font === 'sans') r.dataset.font = 'sans'; else delete r.dataset.font;
  r.style.setProperty('--read-size', settings.size + 'px');
  $$('#seg-theme button').forEach(b => b.classList.toggle('on', b.dataset.v === settings.theme));
  $$('#seg-font button').forEach(b => b.classList.toggle('on', b.dataset.v === settings.font));
  $('#size').value = settings.size; $('#size-val').textContent = settings.size + ' px';
  $('meta[name="theme-color"]').content = getComputedStyle(r).getPropertyValue('--bg').trim();
}
function saveSettings() { const b = view.dataset.doc && topBlock(), o = b ? b.getBoundingClientRect().top : 0; applySettings(); store.set('settings', settings); if (b) scrollBy(0, b.getBoundingClientRect().top - o); }
function openSettings() {
  applySettings(); $('#settings').classList.add('open'); $('#settings').setAttribute('aria-hidden', 'false');
  $('#about-line').textContent = `${num(LIB.docs.length)} textos · versión ${LIB.version}, ${LIB.built}`;
  const alone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  $('#ios-hint').hidden = alone || !(/iphone|ipad|ipod/i.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
  offlineStatus();
}

/* ---------------------------------------------------------------- textos sin conexión */
const mb = n => (n / 1e6).toLocaleString('es', { maximumFractionDigits: 0 }) + ' MB';
const files = img => [LIB.index, ...LIB.chunks].map(c => ['data/' + c[0], c[1]]).concat(img ? LIB.images.map(c => ['data/img/' + c[0], c[1]]) : []);
let syncing = null, wantImg = false;
async function missing(img) {
  const c = await caches.open(DATA_CACHE), have = new Set((await c.keys()).map(r => r.url));
  return files(img).filter(f => !have.has(new URL(f[0], location.href).href));
}
async function sync(img, loud) {
  if (!('caches' in window)) return;
  if (syncing) { wantImg = wantImg || img; return; }
  const c = await caches.open(DATA_CACHE), todo = await missing(img);
  const total = todo.reduce((a, f) => a + f[1], 0); let done = 0, fail = false;
  if (todo.length) {
    syncing = { done: 0, total, img }; offlineStatus();
    const next = async () => { while (todo.length && !fail) { const f = todo.shift(); try { const r = await fetch(f[0]); if (!r.ok) throw 0; await c.put(f[0], r); done += f[1]; syncing.done = done; progress(); } catch (e) { fail = true; } } };
    await Promise.all([next(), next(), next(), next()]);
    syncing = null;
  }
  if (!fail) {
    const keep = new Set(files(true).map(f => new URL(f[0], location.href).href));
    for (const r of await c.keys()) if (!keep.has(r.url)) c.delete(r);
    if (total) { toast(img ? 'Textos e imágenes guardados: ya funciona sin conexión' : 'Textos guardados: ya funciona sin conexión'); if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); }
  } else if (loud) toast('La descarga se interrumpió. Se retomará donde quedó.');
  offlineStatus();
  if (wantImg && !fail) { wantImg = false; sync(true, loud); }
}
function progress() { if (!syncing) return; $('#dl').hidden = false; $('#dl i').style.width = syncing.done / syncing.total * 100 + '%'; $('#offline-line').textContent = `Descargando ${syncing.img ? 'imágenes y textos' : 'los textos'}: ${mb(syncing.done)} de ${mb(syncing.total)}`; }
async function offlineStatus() {
  const bt = $('#btn-text'), bi = $('#btn-img'), l = $('#offline-line');
  if (!('caches' in window) || !('serviceWorker' in navigator)) { l.textContent = 'No disponible en este navegador.'; return; }
  if (syncing) { bt.hidden = bi.hidden = true; progress(); return; }
  $('#dl').hidden = true;
  const t = await missing(false), i = (await missing(true)).length - t.length;
  l.textContent = t.length ? 'Los textos aún no están completos en este dispositivo.' : i ? 'Todos los textos están guardados en este dispositivo.' : 'Todo está guardado en este dispositivo, imágenes incluidas.';
  bt.hidden = !t.length; bi.hidden = !i || !!t.length; bi.textContent = `Descargar también las imágenes (${mb(LIB.images.reduce((a, x) => a + x[1], 0))})`;
}

let toastT;
function toast(msg, action, fn, sticky) {
  const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action)}</button>` : ''}`;
  if (action) $('button', t).onclick = () => { t.classList.remove('show'); fn(); };
  t.classList.add('show'); clearTimeout(toastT); if (!sticky) toastT = setTimeout(() => t.classList.remove('show'), 2800);
}
let deferred = null;
function setupSW() {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('#btn-install').hidden = false; });
  $('#btn-install').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#btn-install').hidden = true; };
  $('#btn-update').onclick = () => location.reload();
  if (!('serviceWorker' in navigator)) return;
  const first = !navigator.serviceWorker.controller;
  const save = navigator.connection && navigator.connection.saveData;
  navigator.serviceWorker.register('sw.js').then(reg => {
    const offer = w => toast('Hay una versión nueva.', 'Actualizar', () => w.postMessage('skipWaiting'), true);
    if (reg.waiting && !first) offer(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller && !first) offer(w); }); });
    $('#btn-update').onclick = async () => {
      const b = $('#btn-update'); b.disabled = true; b.textContent = 'Comprobando…'; let ok = true; try { await reg.update(); } catch (e) { ok = false; }
      setTimeout(() => { b.disabled = false; b.textContent = 'Buscar actualizaciones'; if (reg.waiting) { closeAll(); offer(reg.waiting); } else toast(!ok ? 'Sin conexión: inténtelo más tarde' : reg.installing ? 'Descargando la nueva versión…' : 'Ya tiene la última versión'); }, 1200);
    };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    navigator.serviceWorker.ready.then(r => setTimeout(() => { if (r.active && navigator.onLine) r.active.postMessage('repair'); if (!save && navigator.onLine) sync(!!store.get('imgs')); }, 3000));
  }).catch(() => {});
  let re = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!first && !re) { re = true; location.reload(); } });
}
boot();
})();
