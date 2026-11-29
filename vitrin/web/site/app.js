// Vitrin web sürümü — arayüz. Sitelerden gelen metinler yalnızca textContent ile yazılır (HTML olarak değil).
// Ekranlar iOS sürümüyle aynı: Keşfet, Favoriler, Geçmiş, Ayarlar + oynatıcı.
import { CATEGORIES, SORTS } from './core/catalog.js';
import { DEDUPE_LEVELS } from './core/dedupe.js';
import { createNet, describeError } from './core/net.js';
import { builtInProviders, wordpress, customSite } from './core/providers.js';
import { createStore } from './core/store.js';
import { createBrowser } from './core/browse.js';
import { clock, compact } from './core/text.js';

const store = createStore(localStorage);
const net = createNet();
const getProviders = () => builtInProviders().concat(store.settings.customSites.map(wordpress));
const browser = createBrowser({ net, store, getProviders, onChange: () => { if (ui.view === 'browse') renderMain(); } });
const S = browser.state;
const ui = { view: 'browse', player: null, relayStatus: 'aranıyor…', showHealth: false };

// ---------------------------------------------------------------- küçük DOM yardımcıları

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'checked' || k === 'value' || k === 'selected' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...nodes(children));
  return el;
}
/** İç içe dizileri düzleştirir; null/false/'' (koşullu parçalar) atlanır, metin düğüme çevrilir. */
function nodes(list) {
  return [list].flat(Infinity).filter((c) => c != null && c !== false && c !== '')
    .map((c) => (c instanceof Node ? c : document.createTextNode(String(c))));
}
const $ = (id) => document.getElementById(id);
const providerName = (id) => getProviders().find((p) => p.id === id)?.name || id;

// Simgeler: sabit, uygulamanın kendi yazdığı SVG yolları (dışarıdan gelen veri değil).
const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  play: '<path d="M8 5.5v13l11-6.5z"/>',
  sort: '<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  thumb: '<path d="M7 10v11M15 5.9 14 10h5.8a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 18.4 21H7V10l4-8a3 3 0 0 1 3 3.9z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  film: '<rect x="2" y="3" width="20" height="18" rx="2"/><path d="M7 3v18M17 3v18M2 8h5M2 16h5M17 8h5M17 16h5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
};
function icon(name, extra = '') {
  const span = document.createElement('span');
  const fill = name === 'play' ? ' fill' : '';
  span.innerHTML = `<svg class="i${fill} ${extra}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  return span.firstChild;
}

// ---------------------------------------------------------------- aracı (relay) bulma

async function detectRelay() {
  const custom = store.settings.relayURL.trim().replace(/\/+$/, '');
  const candidates = custom ? [custom] : [new URL('r', location.href).href.replace(/\/+$/, '')];
  for (const base of candidates) {
    try {
      const res = await fetch(`${base}?ping=1`, { credentials: 'omit' });
      if (res.ok && (await res.json()).vitrin === 'relay') {
        net.relayBase = base;
        ui.relayStatus = 'bağlı';
        return;
      }
    } catch { /* yok */ }
  }
  net.relayBase = null;
  ui.relayStatus = custom ? 'adrese ulaşılamadı' : 'yok';
}

// ---------------------------------------------------------------- ortak parçalar

/** Safari'de (ana ekrandan değil) açıldıysa kurulum profilini öner. */
function installBanner() {
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (standalone || sessionStorage.getItem('vitrin.kurulumGizle')) return null;
  return h('div', { class: 'install' },
    h('div', { class: 'grow' },
      h('strong', {}, 'Ana ekrana kur'),
      h('small', {}, 'Profili indir → Ayarlar › Profil İndirildi › Yükle. Uygulama tam ekran açılır.')),
    h('a', { class: 'btn primary small', href: 'vitrin.mobileconfig' }, 'Kur'),
    h('button', { class: 'icon', type: 'button', 'aria-label': 'Gizle',
      onclick: () => { sessionStorage.setItem('vitrin.kurulumGizle', '1'); renderMain(); } }, icon('x')));
}

function chip(label, on, onclick, extraClass = '') {
  return h('button', { class: `chip ${on ? 'on' : ''} ${extraClass}`, type: 'button', 'aria-pressed': on ? 'true' : 'false', onclick }, label);
}

function emptyState(art, title, text, ...actions) {
  return h('div', { class: 'empty' }, h('div', { class: 'art' }, icon(art)), h('h2', {}, title), h('p', {}, text),
    actions.length ? h('div', { class: 'actions' }, actions) : null);
}

/** Video kapağı: önce doğrudan yüklenir; görsel sunucusu erişilemezse aracı üzerinden yeniden denenir. */
function thumbImage(url) {
  const img = h('img', { src: net.asset(url), alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
  img.addEventListener('load', () => img.classList.add('ready'));
  img.addEventListener('error', () => {
    const proxied = net.imageProxyURL(url);
    if (proxied && img.dataset.proxied !== '1') { img.dataset.proxied = '1'; img.src = proxied; }
    else img.replaceWith(h('span', { class: 'ph' }, icon('film')));
  });
  return img;
}

function card(v) {
  const extra = S.alternates.get(v.id)?.length || 0;
  const progress = store.progress(v);
  const meta = [];
  if (v.views > 0) meta.push(`${compact(v.views)} izlenme`);
  if (v.rating > 0) meta.push(`%${Math.round(v.rating)}`);
  return h('button', { class: 'card', type: 'button', onclick: () => openPlayer(v) },
    h('span', { class: 'thumb' },
      v.thumbnail ? thumbImage(v.thumbnail) : h('span', { class: 'ph' }, icon('film')),
      h('span', { class: 'badge tl' }, h('span', { class: 'sdot' }), providerName(v.providerID) + (extra ? ` +${extra}` : '')),
      v.maxHeight && h('span', { class: `badge tr ${v.maxHeight >= 720 ? 'hd' : ''}` }, `${v.maxHeight}p`),
      v.durationSec > 0 && h('span', { class: 'badge br' }, clock(v.durationSec)),
      store.isFavorite(v) && h('span', { class: 'badge bl fav', 'aria-label': 'Favori' }, icon('heart', 'fill')),
      progress > 0.01 && h('span', { class: 'progress' }, h('span', { style: `width:${Math.round(progress * 100)}%` }))),
    h('span', { class: 'title' }, v.title),
    meta.length ? h('span', { class: 'meta' }, meta.join(' · ')) : null);
}

function skeletons(n = 6) {
  return h('div', { class: 'grid loading', 'aria-label': 'Yükleniyor', role: 'status' },
    Array.from({ length: n }, () => h('div', { class: 'skeleton' }, h('div', { class: 'thumb' }), h('div', { class: 'line' }), h('div', { class: 'line short' }))));
}

// ---------------------------------------------------------------- kaynak durumu

/** Her kaynak için son aramadaki durum: { name, state: ok|warn|bad|off, detail, ms } */
function sourceHealth() {
  const disabled = store.settings.disabled;
  return getProviders().map((p) => {
    const s = S.sources[p.name];
    if (disabled.includes(p.id)) return { name: p.name, state: 'off', detail: 'Kapalı' };
    if (p.relayForSearch && !net.hasRelay) return { name: p.name, state: 'off', detail: 'Aracı gerekli' };
    if (S.pending.includes(p.name)) return { name: p.name, state: 'wait', detail: 'Aranıyor…' };
    if (!s) return { name: p.name, state: 'off', detail: S.loading ? 'Sırada' : 'Henüz aranmadı' };
    if (s.error) return { name: p.name, state: 'bad', detail: s.error };
    const detail = s.cached ? `${s.count} sonuç · önbellekten` : `${s.count} sonuç · ${(s.ms / 1000).toFixed(1).replace('.', ',')} sn`;
    return { name: p.name, state: !s.cached && s.ms > 4000 ? 'warn' : 'ok', detail: s.ms > 4000 && !s.cached ? detail + ' · yavaş' : detail };
  });
}

function healthPanel() {
  return h('div', { class: 'health', id: 'health' },
    sourceHealth().map((r) => h('div', { class: 'health-row' },
      h('span', { class: `dot ${r.state === 'ok' ? '' : r.state}` }),
      h('span', { class: 'grow' }, r.name, h('small', {}, r.detail)))),
    h('div', { class: 'row-actions' },
      h('button', { class: 'btn small', type: 'button', onclick: () => browser.reload() }, icon('refresh'), 'Yeniden dene')));
}

// ---------------------------------------------------------------- Keşfet

let rendered = { view: null, ids: [] };   // ızgarada şu an duran kartlar (yenileri sona eklenir, liste baştan kurulmaz)

function browseHead() {
  const draft = $('main')?.querySelector('input[name=q]')?.value ?? S.freeText;
  const health = sourceHealth();
  const bad = health.filter((r) => r.state === 'bad').length;
  const searches = store.searches;

  const hidden = [];
  if (S.hiddenDuplicates) hidden.push(`${S.hiddenDuplicates} yinelenen`);
  if (S.hiddenWatched) hidden.push(`${S.hiddenWatched} izlenmiş`);
  const fails = Object.entries(S.failures);
  const runSearch = (text) => { S.freeText = text; store.addSearch(text); browser.refresh(); };

  return h('div', { id: 'head' },
    h('header', { class: 'appbar' },
      h('div', { class: 'appbar-row' },
        h('div', { class: 'brand' }, h('span', { class: 'brand-mark' }, icon('play')), h('h1', { class: 'page-title' }, 'Vitrin')),
        h('button', { class: `pill ${bad ? 'bad' : ''}`, type: 'button', 'aria-expanded': ui.showHealth ? 'true' : 'false', 'aria-controls': 'health',
          onclick: () => { ui.showHealth = !ui.showHealth; renderMain(); } },
          h('span', { class: 'dot' }), bad ? `${bad} kaynak sorunlu` : 'Kaynaklar')),
      h('div', { class: 'searchwrap' },
        h('form', { class: 'search', role: 'search', onsubmit: (e) => { e.preventDefault(); e.target.q.blur(); runSearch(e.target.q.value); } },
          icon('search'),
          h('input', { name: 'q', type: 'search', value: draft, placeholder: 'Ara — Türkçe ya da İngilizce', 'aria-label': 'Ara',
            autocomplete: 'off', enterkeyhint: 'search',
            onfocus: (e) => e.target.closest('.searchwrap')?.classList.add('open'),
            onblur: (e) => { const w = e.target.closest('.searchwrap'); setTimeout(() => w?.classList.remove('open'), 250); } }),
          (draft || S.freeText) && h('button', { class: 'clear-q', type: 'button', 'aria-label': 'Aramayı temizle',
            onclick: (e) => { e.currentTarget.form.q.value = ''; runSearch(''); } }, icon('x'))),
        searches.length > 0 && h('div', { class: 'recent' }, h('small', {}, 'Son aramalar'),
          searches.map((t) => h('button', { class: 'chip small', type: 'button',
            // Dokunuş, arama kutusu odağını kaybetmeden önce yakalanır.
            onpointerdown: (e) => e.preventDefault(), onclick: () => runSearch(t) }, t)),
          h('button', { class: 'link', type: 'button', onpointerdown: (e) => e.preventDefault(),
            onclick: () => { store.clearSearches(); renderMain(); } }, 'Temizle')))),

    installBanner(),

    h('div', { class: 'chips', role: 'group', 'aria-label': 'Kategoriler' },
      S.selected.size > 0 && chip(`✕ Temizle (${S.selected.size})`, false, () => { S.selected.clear(); browser.refresh(); }, 'clear'),
      CATEGORIES.map((c) => chip(c.title, S.selected.has(c.id), () => {
        S.selected.has(c.id) ? S.selected.delete(c.id) : S.selected.add(c.id);
        browser.refresh();
      }))),

    h('div', { class: 'controls' },
      S.selected.size > 1 && h('div', { class: 'segmented', role: 'group', 'aria-label': 'Birleştirme' },
        [['all', 'Hepsi (VE)'], ['any', 'Herhangi (VEYA)']].map(([id, label]) => h('button', { type: 'button', class: S.combine === id ? 'on' : '',
          'aria-pressed': S.combine === id ? 'true' : 'false', onclick: () => { S.combine = id; browser.refresh(); } }, label))),
      h('span', { class: 'grow' }),
      h('label', { class: 'select' }, icon('sort'),
        h('select', { 'aria-label': 'Sıralama', onchange: (e) => { S.sort = e.target.value; browser.refresh(); } },
          SORTS.map((s) => h('option', { value: s.id, selected: S.sort === s.id }, s.title))), icon('down'))),

    ui.showHealth && healthPanel(),
    hidden.length > 0 && h('p', { class: 'status' }, `${hidden.join(' · ')} video gizlendi`),
    S.skippedForRelay.length > 0 && h('div', { class: 'notice' }, icon('info'),
      h('div', {}, h('p', {}, `Aracı olmadığı için kapalı: ${S.skippedForRelay.join(', ')}.`), h('p', {}, 'Ayrıntı Ayarlar\'da.'))),
    fails.length > 0 && h('div', { class: 'notice warn', role: 'alert' }, icon('alert'),
      h('div', { class: 'grow' }, fails.map(([n, m]) => h('p', {}, `${n}: ${m}`)),
        h('div', { class: 'actions' },
          h('button', { class: 'btn small', type: 'button', onclick: () => browser.reload() }, icon('refresh'), 'Yeniden dene'),
          !ui.showHealth && h('button', { class: 'btn small ghost', type: 'button', onclick: () => { ui.showHealth = true; renderMain(); } }, 'Kaynak durumu')))));
}

function browseFoot() {
  const list = S.videos;
  let body = null;
  if (S.loading && !list.length) body = skeletons();
  else if (S.loading) body = h('div', { class: 'loading-more loading', role: 'status', 'aria-label': 'Yükleniyor' }, h('span', { class: 'spinner' }));
  else if (!list.length) {
    const actions = [];
    if (S.selected.size) actions.push(h('button', { class: 'btn', type: 'button', onclick: () => { S.selected.clear(); browser.refresh(); } }, 'Kategorileri temizle'));
    if (S.freeText) actions.push(h('button', { class: 'btn', type: 'button', onclick: () => { S.freeText = ''; browser.refresh(); } }, 'Aramayı temizle'));
    actions.push(h('button', { class: 'btn ghost', type: 'button', onclick: () => switchView('settings') }, 'Kaynakları yönet'));
    body = emptyState('search', 'Sonuç yok', S.selected.size > 1 && S.combine === 'all'
      ? 'Seçtiğin kategorilerin hepsine uyan video bulunamadı. “Herhangi (VEYA)” seçeneğini ya da daha az kategoriyi dene.'
      : 'Farklı bir kategori, arama ya da kaynak dene.', ...actions);
  } else if (!browser.canLoadMore) body = h('p', { class: 'end' }, 'Hepsi bu kadar');
  return h('div', { id: 'foot' }, body, h('div', { id: 'sentinel' }));
}

function renderGrid(root, head, list, foot) {
  let grid = $('grid');
  const ids = list.map((v) => v.id);
  const continues = grid && rendered.view === ui.view && rendered.ids.length <= ids.length && rendered.ids.every((id, i) => id === ids[i]);
  if (!grid || rendered.view !== ui.view) { grid = h('div', { id: 'grid', class: 'grid' }); root.replaceChildren(head, grid, foot); }
  else { $('head').replaceWith(head); $('foot').replaceWith(foot); }
  if (continues) grid.append(...list.slice(rendered.ids.length).map(card));
  else grid.replaceChildren(...list.map(card));
  rendered = { view: ui.view, ids };
}

function renderBrowse(root) {
  // Yeniden çizimde yazılmakta olan aramayı, odağı ve kategori şeridinin kaydırmasını koru.
  const oldInput = root.querySelector('input[name=q]');
  const hadFocus = oldInput && document.activeElement === oldInput;
  const chipScroll = root.querySelector('.chips')?.scrollLeft || 0;
  renderGrid(root, browseHead(), S.videos, browseFoot());
  const chips = root.querySelector('.chips');
  if (chips) chips.scrollLeft = chipScroll;
  if (hadFocus) root.querySelector('input[name=q]')?.focus();
  scrollWatcher.disconnect();          // eski (DOM'dan çıkmış) gözcü bırakılır
  scrollWatcher.observe($('sentinel'));
}

const scrollWatcher = new IntersectionObserver((entries) => {
  if (entries.some((e) => e.isIntersecting) && S.videos.length && !S.loading && ui.view === 'browse') browser.loadMore();
}, { rootMargin: '700px' });

// ---------------------------------------------------------------- Favoriler ve Geçmiş

function pageHead(title, count) {
  return h('div', { id: 'head' }, h('header', { class: 'appbar' }, h('div', { class: 'appbar-row' },
    h('h1', { class: 'page-title grow' }, title), count != null && h('span', { class: 'pill' }, String(count)))));
}

function renderFavorites(root) {
  const list = store.favorites;
  const foot = h('div', { id: 'foot' }, !list.length && emptyState('heart', 'Henüz favori yok',
    'Bir videoyu açıp kalp simgesine dokunarak buraya ekleyebilirsin.',
    h('button', { class: 'btn primary', type: 'button', onclick: () => switchView('browse') }, 'Keşfete git')));
  renderGrid(root, pageHead('Favoriler', list.length || null), list, foot);
}

function renderHistory(root) {
  const recent = store.recent;
  const resumable = recent.filter((e) => store.resumePosition(e.video) > 0);
  rendered = { view: null, ids: [] };
  root.replaceChildren(...nodes([
    pageHead('Geçmiş'),
    !recent.length && emptyState('clock', 'Henüz izlenen yok', 'Açtığın videolar burada görünür; yarım kalanlara kaldığın yerden devam edebilirsin.',
      h('button', { class: 'btn primary', type: 'button', onclick: () => switchView('browse') }, 'Keşfete git')),
    resumable.length > 0 && h('div', { class: 'section-head' }, h('h2', {}, 'Kaldığın yerden devam et')),
    resumable.length > 0 && h('div', { class: 'rail' }, resumable.map((e) => card(e.video))),
    recent.length > 0 && h('div', { class: 'section-head' }, h('h2', {}, 'Son izlenenler'), h('span', { class: 'count' }, String(recent.length))),
    recent.length > 0 && h('div', { class: 'grid', id: 'grid' }, recent.map((e) => card(e.video))),
    recent.length > 0 && h('div', { class: 'row-actions' },
      h('button', { class: 'btn danger', type: 'button', onclick: () => { store.clearHistory(); renderMain(); } }, 'Geçmişi temizle'))]));
}

// ---------------------------------------------------------------- Ayarlar

function renderSettings(root) {
  rendered = { view: null, ids: [] };
  const st = store.settings;
  const toggle = (label, checked, onchange, sub) => h('label', { class: 'row' },
    h('span', { class: 'grow' }, label, sub && h('small', {}, sub)),
    h('span', { class: 'switch' }, h('input', { type: 'checkbox', role: 'switch', checked, onchange: (e) => onchange(e.target.checked) }), h('span')));
  const group = (title, ...rows) => [h('h3', { class: 'group-title' }, title), h('div', { class: 'group' }, rows)];
  const foot = (...text) => h('p', { class: 'foot' }, ...text);

  root.replaceChildren(h('div', { id: 'settings' },
    pageHead('Ayarlar'),

    group('Kaynak durumu', sourceHealth().map((r) => h('div', { class: 'health-row' },
      h('span', { class: `dot ${r.state === 'ok' ? '' : r.state}` }), h('span', { class: 'grow' }, r.name, h('small', {}, r.detail)))),
    h('div', { class: 'row-actions' }, h('button', { class: 'btn small', type: 'button', onclick: async () => { await browser.reload(); renderMain(); } }, icon('refresh'), 'Hepsini yeniden dene'))),
    foot('Son aramada her kaynağın verdiği sonuç sayısı ve yanıt süresi. Bir kaynak bozulursa diğerleri çalışmaya devam eder; bozuk kaynak o arama boyunca tekrar sorulmaz.'),

    group('Reklam engelleyici',
      h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Reklam engelleyici DNS', h('small', {}, 'Telefonun tamamında reklam ve izleyicileri engeller')),
        h('a', { class: 'btn small', href: 'reklamsiz-dns.mobileconfig' }, 'Kur'))),
    h('ul', { class: 'foot list' },
      h('li', {}, 'XVideos, XNXX, RedTube, Doeda ve Doeda One videoları telefonun kendi oynatıcısında açılır — reklamsız.'),
      h('li', {}, 'Diğer sitelerin gömülü oynatıcıları korumalı çerçevede açılır: açılır pencereler, yeni sekme reklamları ve siteye yönlendirme engellenir.'),
      h('li', {}, 'DNS profili ücretsiz AdGuard DNS\'i şifreli kullanır; yetişkin siteleri engellemez. Aynı anda tek DNS ayarı etkin olur (Ayarlar › Genel › VPN ve Aygıt Yönetimi › DNS).')),

    group('Filtreler',
      h('label', { class: 'row' }, h('span', { class: 'grow' }, 'Yinelenenleri gizle'),
        h('span', { class: 'select' }, h('select', { onchange: (e) => { store.update({ dedupeLevel: Number(e.target.value) }); renderMain(); } },
          DEDUPE_LEVELS.map((l) => h('option', { value: l.id, selected: st.dedupeLevel === l.id }, l.title))), icon('down'))),
      toggle('İzlediklerimi gizle', st.hideWatched, (on) => store.update({ hideWatched: on })),
      h('div', { class: 'row-actions' }, h('button', { class: 'btn small danger', type: 'button', disabled: store.watchedCount === 0,
        onclick: () => { store.clearHistory(); renderMain(); } }, `İzleme geçmişini temizle (${store.watchedCount} video)`))),
    foot(DEDUPE_LEVELS[st.dedupeLevel].detail, ' Gizlenen kopyalar kaybolmaz: kartta “+1” olarak görünür ve oynatıcıdan seçilebilir.'),

    group('Kaynaklar',
      getProviders().map((p) => toggle(p.name, !st.disabled.includes(p.id), (on) => {
        const d = new Set(store.settings.disabled);
        on ? d.delete(p.id) : d.add(p.id);
        store.update({ disabled: [...d] });
      }, [p.lang === 'tr' ? 'Türkçe' : 'Yabancı',
          p.relayForSearch && !net.hasRelay ? 'aracı gerekli — şu an kapalı' : null,
          !p.relayForSearch && p.relayForPlayback && !net.hasRelay ? 'oynatma için aracı gerekli' : null].filter(Boolean).join(' · '))),
      st.customSites.map((site) => h('div', { class: 'row' }, h('span', { class: 'grow' }, site.name, h('small', {}, site.baseURL)),
        h('button', { class: 'btn small danger', type: 'button', onclick: () => {
          store.update({ customSites: store.settings.customSites.filter((x) => x.id !== site.id) }); renderMain();
        } }, 'Sil')))),

    group('Site ekle (WordPress)',
      h('form', { class: 'stack', onsubmit: (e) => {
        e.preventDefault();
        const f = e.target;
        const site = customSite(f.name.value, f.address.value, f.lang.value);
        const msg = !site ? 'Alan adı geçersiz görünüyor.' : getProviders().some((p) => p.id === site.id) ? 'Bu site zaten ekli.' : null;
        if (msg) { f.querySelector('.err').textContent = msg; return; }
        store.update({ customSites: store.settings.customSites.concat([site]) });
        renderMain();
      } },
        h('input', { name: 'name', placeholder: 'Site adı (isteğe bağlı)', autocomplete: 'off', 'aria-label': 'Site adı' }),
        h('input', { name: 'address', placeholder: 'Alan adı — örn. ornek.com', autocomplete: 'off', autocapitalize: 'none', inputmode: 'url', 'aria-label': 'Alan adı' }),
        h('label', { class: 'row', style: 'padding:0' }, h('span', { class: 'grow' }, 'Arama dili'),
          h('span', { class: 'select' }, h('select', { name: 'lang' }, h('option', { value: 'tr' }, 'Türkçe'), h('option', { value: 'en' }, 'İngilizce')), icon('down'))),
        h('button', { class: 'btn', type: 'submit' }, 'Siteyi ekle'),
        h('p', { class: 'err', role: 'alert' }))),

    group('Aracı (relay)',
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault();
        store.update({ relayURL: e.target.relay.value.trim() });
        ui.relayStatus = 'aranıyor…'; renderMain();
        await detectRelay(); renderMain();
      } },
        h('input', { name: 'relay', value: st.relayURL, placeholder: 'https://…workers.dev/r (isteğe bağlı)', autocomplete: 'off', autocapitalize: 'none', inputmode: 'url', 'aria-label': 'Aracı adresi' }),
        h('button', { class: 'btn', type: 'submit' }, 'Kaydet ve dene'))),
    foot(`Durum: ${ui.relayStatus}. Tarayıcı, izin vermeyen sitelerin arama sonuçlarını doğrudan okuyamaz; bu istekler aracıdan geçer. Videolar ve oynatıcılar telefonundan doğrudan yüklenir; tek istisna, dosyalarını yalnızca kendi oynatıcılarına veren Türk siteleridir (Doeda, Doeda One). Uygulama aracıyla aynı adreste kuruluysa burayı boş bırak.`),

    group('Yerel uygulama (IPA)',
      h('div', { class: 'row' }, h('span', { class: 'grow' }, 'iOS uygulaması', h('small', {}, 'Kendi oynatıcısı ve kalite menüsü olan sürüm (SideStore / AltStore)')),
        h('a', { class: 'btn small', href: 'ipa/' }, 'Kurulum'))),

    group('Ağ, gizlilik ve güvenlik',
      h('div', { class: 'row' }, h('span', { class: 'grow' }, 'DNS ve VPN', h('small', {}, 'Telefonun DNS ve VPN ayarları olduğu gibi kullanılır.'))),
      h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Güvenlik filtresi', h('small', {}, 'Reşit olmayanları çağrıştıran içerikler her zaman filtrelenir; kapatılamaz.'))),
      h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Veriler', h('small', {}, 'Geçmiş, favoriler ve aramalar yalnızca bu cihazda saklanır.'))))));
}

// ---------------------------------------------------------------- görünümler ve sekme çubuğu

const TABS = [['browse', 'Keşfet', 'grid'], ['favorites', 'Favoriler', 'heart'], ['history', 'Geçmiş', 'clock'], ['settings', 'Ayarlar', 'gear']];

function switchView(view) {
  const leavingSettings = ui.view === 'settings' && view !== 'settings';
  ui.view = view;
  window.scrollTo(0, 0);
  if (leavingSettings) browser.refresh();   // kaynak/filtre değişiklikleri uygulanır
  renderMain();
}

function renderTabs() {
  const nav = $('tabs');
  nav.replaceChildren(...nodes(TABS.map(([id, label, ic]) => h('button', { type: 'button', class: ui.view === id ? 'on' : '', 'aria-label': label,
    'aria-current': ui.view === id ? 'page' : null, onclick: () => (ui.view === id ? window.scrollTo({ top: 0, behavior: 'smooth' }) : switchView(id)) },
    icon(ic, ui.view === id && ic === 'heart' ? 'fill' : ''), h('span', {}, label)))));
}

function renderMain() {
  const root = $('main');
  if (!root) return;
  if (ui.view !== 'browse') scrollWatcher.disconnect();
  if (ui.view === 'browse') renderBrowse(root);
  else if (ui.view === 'favorites') renderFavorites(root);
  else if (ui.view === 'history') renderHistory(root);
  else renderSettings(root);
  renderTabs();
}

/** Favori / ilerleme gibi kart içi değişikliklerde ızgarayı baştan kurmak için. */
function redrawGrid() { rendered = { view: null, ids: [] }; renderMain(); }

// ---------------------------------------------------------------- oynatıcı

async function openPlayer(video) {
  const sources = [video].concat(S.alternates.get(video.id) || []);
  ui.player = { video, sources, current: video, status: 'loading', source: null, error: null, guarded: true, variant: 0 };
  renderPlayer();
  await loadPlayback();
}

const unguardedSites = () => store.settings.unguarded || [];

/** Bu tarayıcının oynatabileceği akışlar (iPhone'da HLS dahil), en iyisi başta. */
function playableVariants(videos) {
  const probe = document.createElement('video');
  const hls = !!probe.canPlayType('application/vnd.apple.mpegurl');
  return (videos || []).filter((v) => !v.hls || hls);
}

async function loadPlayback() {
  const p = ui.player;
  if (!p) return;
  const target = p.current;
  Object.assign(p, { status: 'loading', source: null, error: null, note: null, variant: 0,
    resumeAt: store.resumePosition(p.video), seekTo: 0, guarded: !unguardedSites().includes(target.providerID) });
  renderPlayer();
  try {
    const provider = getProviders().find((x) => x.id === target.providerID);
    if (!provider) throw new Error('Kaynak bulunamadı.');
    let source = await provider.playback(target, net);
    if (ui.player !== p || p.current !== target) return;
    if (source?.videos) {
      const videos = playableVariants(source.videos);
      source = videos.length ? { ...source, videos } : source.fallback ? { embed: source.fallback } : null;
    }
    if (!source || (!source.embed && !source.videos)) throw new Error('Oynatılabilir kaynak bulunamadı.');
    Object.assign(p, { status: 'ready', source });
    store.markWatched(p.video);   // "İzlediklerimi gizle" için
    store.saveProgress(p.video, store.resumePosition(p.video), p.video.durationSec);   // Geçmiş'te başa gelir
  } catch (e) {
    if (ui.player !== p || p.current !== target) return;
    Object.assign(p, { status: 'failed', error: describeError(e) });
  }
  renderPlayer();
}

/** Doğrudan akış açılamadı: sonraki kaliteyi, o da yoksa sitenin gömülü oynatıcısını dene. */
function onVideoError(p) {
  if (ui.player !== p || !p.source?.videos) return;
  if (p.variant + 1 < p.source.videos.length) {
    p.variant++;
    p.note = 'Bu kalite açılamadı, bir sonrakine geçildi.';
  } else if (p.source.fallback) {
    p.source = { embed: p.source.fallback };
    p.note = 'Video doğrudan açılamadı; sitenin oynatıcısına geçildi.';
  } else {
    Object.assign(p, { status: 'failed', error: 'Video açılamadı. Site engelliyse VPN/DNS açıkken tekrar dene.' });
  }
  renderPlayer();
}

/** Doğrudan oynatmada konum her 5 saniyede ve kapanırken kaydedilir. */
function saveProgressOf(p) {
  const el = $('player')?.querySelector('video');
  if (p && el && el.currentTime > 0) store.saveProgress(p.video, el.currentTime, Number.isFinite(el.duration) ? el.duration : p.video.durationSec);
}

function playerFrame(p) {
  if (p.status === 'loading') return h('div', { class: 'frame center', role: 'status' }, h('span', { class: 'spinner' }), h('p', {}, 'Yükleniyor…'));
  if (p.status === 'failed') {
    return h('div', { class: 'frame center' },
      icon('alert'), h('p', {}, `Oynatılamadı: ${p.error}`),
      h('div', { class: 'row-chips' }, p.sources.filter((s) => s !== p.current).map((s) =>
        h('button', { class: 'btn small', type: 'button', onclick: () => { p.current = s; loadPlayback(); } }, `${providerName(s.providerID)} kaynağını dene`))));
  }
  if (p.source.videos) {
    const variant = p.source.videos[p.variant];
    let lastSave = 0;
    const el = h('video', { src: variant.url, controls: true, playsinline: true, autoplay: true, preload: 'auto',
      referrerpolicy: 'no-referrer', onerror: () => onVideoError(p),
      ontimeupdate: () => { if (Date.now() - lastSave > 5000) { lastSave = Date.now(); saveProgressOf(p); } },
      onpause: () => saveProgressOf(p) });
    const start = p.seekTo || p.resumeAt;
    if (start > 0) el.addEventListener('loadedmetadata', () => { el.currentTime = start; }, { once: true });
    return h('div', { class: 'frame' }, el);
  }
  // Korumalı çerçeve: site açılmaz; yeni pencere ve üst sayfayı değiştirme izni verilmez.
  // Bazı oynatıcılar korumalı çerçevede çalışmaz; kullanıcı o site için gevşek modu seçebilir.
  return h('div', { class: 'frame' }, h('iframe', {
    src: p.source.embed, title: 'Oynatıcı', referrerpolicy: 'origin', allowfullscreen: true,
    allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture',
    // Gevşek modda da üst sayfaya gitme (siteye yönlendirme) izni hiçbir zaman verilmez.
    sandbox: p.guarded ? 'allow-scripts allow-same-origin allow-presentation allow-forms'
      : 'allow-scripts allow-same-origin allow-presentation allow-forms allow-popups',
  }));
}

function setGuarded(p, guarded) {
  const list = new Set(unguardedSites());
  guarded ? list.delete(p.current.providerID) : list.add(p.current.providerID);
  store.update({ unguarded: [...list] });
  p.guarded = guarded;
  renderPlayer();
}

function playerOptions(p) {
  if (p.status !== 'ready') return null;
  const out = [];
  if (p.note) out.push(h('div', { class: 'notice warn' }, icon('alert'), h('p', {}, p.note)));
  if (p.source.videos) {
    if (p.resumeAt > 0) {
      out.push(h('div', { class: 'notice' }, icon('clock'), h('div', { class: 'grow' }, h('p', {}, `Kaldığın yerden devam ediliyor (${clock(p.resumeAt)}).`),
        h('button', { class: 'link', type: 'button', onclick: () => {
          const el = $('player').querySelector('video');
          if (el) el.currentTime = 0;
          p.resumeAt = 0; p.seekTo = 0; renderPlayer();
        } }, 'Baştan başla'))));
    }
    if (p.source.videos.length > 1) {
      out.push(h('div', { class: 'option-group' }, h('small', {}, 'Kalite'),
        h('div', { class: 'row-chips', role: 'radiogroup', 'aria-label': 'Kalite' }, p.source.videos.map((v, i) => chip(v.label, i === p.variant, () => {
          const video = $('player').querySelector('video');
          p.seekTo = video ? video.currentTime : 0;
          p.resumeAt = 0;
          p.variant = i;
          p.note = null;
          renderPlayer();
        }, 'quality-opt')))));
    }
    out.push(h('p', { class: 'foot' }, 'Video telefonun kendi oynatıcısında açılıyor; site açılmaz, reklam yok.',
      p.source.fallback ? h('button', { class: 'link', type: 'button', onclick: () => { p.source = { embed: p.source.fallback }; p.note = null; renderPlayer(); } }, ' Açılmıyorsa sitenin oynatıcısıyla aç') : null));
  } else {
    out.push(h('div', { class: 'notice' }, icon('shield'), h('div', { class: 'grow' },
      h('p', {}, p.guarded
        ? 'Kaliteyi oynatıcıdaki ⚙ menüsünden seç. Site açılmaz; çıkış linkleri ve açılır pencereler engelli.'
        : 'Gevşek mod (bu site için hatırlanır): oynatıcı açılır pencere açabilir, ama uygulamayı siteye götüremez.'),
      p.guarded
        ? h('button', { class: 'link', type: 'button', onclick: () => setGuarded(p, false) }, 'Video açılmadıysa gevşek modu dene')
        : h('button', { class: 'link', type: 'button', onclick: () => setGuarded(p, true) }, 'Korumalı moda dön'))));
  }
  return out;
}

function renderPlayer() {
  const host = $('player');
  const p = ui.player;
  if (!p) { host.hidden = true; host.replaceChildren(); document.body.classList.remove('locked'); return; }
  const v = p.current;
  const meta = [];
  if (v.views > 0) meta.push(h('span', {}, icon('eye'), `${compact(v.views)} izlenme`));
  if (v.rating > 0) meta.push(h('span', {}, icon('thumb'), `%${Math.round(v.rating)}`));
  if (v.durationSec > 0) meta.push(h('span', {}, icon('clock'), clock(v.durationSec)));
  if (v.addedAt) meta.push(h('span', {}, icon('calendar'), new Date(v.addedAt).toLocaleDateString('tr-TR')));
  const fav = store.isFavorite(p.video);

  host.hidden = false;
  document.body.classList.add('locked');
  const key = [p.status, p.current.id, p.source?.embed || '', p.source?.videos ? p.variant : '', p.guarded, p.error || ''].join('|');
  const oldFrame = host.querySelector(':scope > .frame');
  const frame = oldFrame && oldFrame.dataset.key === key ? oldFrame : playerFrame(p);
  frame.dataset.key = key;
  host.replaceChildren(...nodes([
    h('div', { class: 'sheet-top' },
      h('button', { class: 'icon', type: 'button', 'aria-label': 'Kapat', onclick: closePlayer }, icon('back')),
      h('span', { class: 't grow' }, providerName(v.providerID)),
      h('button', { class: `icon ${fav ? 'on' : ''}`, type: 'button', 'aria-label': 'Favori', 'aria-pressed': fav ? 'true' : 'false',
        onclick: () => { store.toggleFavorite(p.video); renderPlayer(); } }, icon('heart', fav ? 'fill' : ''))),
    frame,
    h('div', { class: 'sheet-body' },
      h('h1', {}, v.title),
      meta.length ? h('div', { class: 'meta-row' }, meta) : null,
      playerOptions(p),
      p.sources.length > 1 && h('div', { class: 'option-group' }, h('small', {}, `Kaynak · ${p.sources.length} sitede var`),
        h('div', { class: 'row-chips', role: 'radiogroup', 'aria-label': 'Kaynak' },
          p.sources.map((s) => chip(providerName(s.providerID), s === p.current, () => { if (s !== p.current) { saveProgressOf(p); p.current = s; loadPlayback(); } }, 'source-opt')))),
      (v.tags || []).length > 0 && h('div', { class: 'tags' }, v.tags.slice(0, 25).map((t) => h('span', {}, t))))]));
}

function closePlayer() {
  saveProgressOf(ui.player);
  ui.player = null;
  renderPlayer();
  redrawGrid();
}

// ---------------------------------------------------------------- açılış

function renderAgeGate() {
  $('app').replaceChildren(h('div', { class: 'gate' },
    h('div', { class: 'gate-badge' }, '18+'),
    h('h1', {}, 'Yetişkin içerik'),
    h('p', {}, 'Bu uygulama 18 yaş ve üzeri içindir. Devam ederek 18 yaşından büyük olduğunu ve bulunduğun yerde bu içeriğe erişimin sorumluluğunun sana ait olduğunu onaylıyorsun.'),
    h('button', { class: 'btn primary', type: 'button', onclick: () => { store.update({ ageConfirmed: true }); start(); } }, '18 yaşından büyüğüm')));
}

async function start() {
  if (!store.settings.ageConfirmed) return renderAgeGate();
  $('app').replaceChildren(h('main', { id: 'main' }), h('nav', { id: 'tabs', class: 'tabbar', 'aria-label': 'Sekmeler' }),
    h('section', { id: 'player', class: 'sheet', hidden: true, 'aria-label': 'Oynatıcı' }));
  renderMain();
  await detectRelay();
  browser.refresh();
}

addEventListener('pagehide', () => saveProgressOf(ui.player));
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
start();
