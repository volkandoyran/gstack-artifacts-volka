// Vitrin web sürümü — arayüz. Sitelerden gelen metinler yalnızca textContent ile yazılır (HTML olarak değil).
// Ekranlar: Keşfet (ana sayfa), Favoriler (ve özel koleksiyonlar), Geçmiş, Ayarlar, oynatıcı ve alt paneller
// (filtre, sıralama, kaynak durumu, koleksiyon). İnternet yokken kayıtlı videolar ve kapakları açılır. Görsel dil style.css'teki tasarım sisteminden gelir.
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
const browser = createBrowser({ net, store, getProviders, onChange: () => {
  if (ui.view === 'browse') renderMain();
  if (ui.sheet?.kind === 'health') renderSheet();
} });
const S = browser.state;
const ui = { view: 'browse', player: null, sheet: null, relayStatus: 'aranıyor…', collection: null, offline: navigator.onLine === false };

// ---------------------------------------------------------------- küçük DOM yardımcıları

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'checked' || k === 'value' || k === 'selected' || k === 'disabled') el[k] = v;
    else if (k === 'style') el.style.cssText = v;   // CSSOM: sıkı CSP'de (style-src 'self') çalışır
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
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  thumb: '<path d="M7 10v11M15 5.9 14 10h5.8a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 18.4 21H7V10l4-8a3 3 0 0 1 3 3.9z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8M21 3v5h-5"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  film: '<rect x="2" y="3" width="20" height="18" rx="2"/><path d="M7 3v18M17 3v18M2 8h5M2 16h5M17 8h5M17 16h5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 13 9 5 9-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  offline: '<path d="m3 3 18 18M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 4.3-2.6M19 12.9a10 10 0 0 0-2-1.5M2 8.8a15 15 0 0 1 4-2.6M22 8.8A15 15 0 0 0 11.6 5M12 20h.01"/>',
};
function icon(name, extra = '') {
  if (!ICONS[name]) throw new Error(`Tanımsız simge: ${name}`);   // eksik simge sessizce boş kalmasın
  const span = document.createElement('span');
  const fill = name === 'play' ? ' fill' : '';
  span.innerHTML = `<svg class="i${fill} ${extra}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  return span.firstChild;
}

// ---------------------------------------------------------------- bildirimler (toast)

function toast(message, { action = null, onAction = null, kind = 'ok', ms = 3600 } = {}) {
  const host = $('toasts');
  if (!host) return;
  const el = h('div', { class: `toast ${kind}`, role: 'status' }, icon(kind === 'ok' ? 'check' : 'alert'), h('span', {}, message),
    action && h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { onAction?.(); dismiss(); } }, action));
  const dismiss = () => { el.classList.add('out'); setTimeout(() => el.remove(), 200); };
  host.replaceChildren(el);   // aynı anda tek bildirim: üst üste yığılmaz
  setTimeout(dismiss, ms);
}

// ---------------------------------------------------------------- aracı (relay) bulma

async function detectRelay() {
  const custom = store.settings.relayURL.trim().replace(/\/+$/, '');
  const candidates = custom ? [custom] : [new URL('r', location.href).href.replace(/\/+$/, '')];
  if (ui.offline) {
    // İnternet yokken denenemez: kayıtlı kapaklar (önbellekteki /img) bulunabilsin diye adres
    // geçici olarak varsayılır; bağlantı gelince yeniden denetlenir.
    net.relayBase = candidates[0];
    ui.relayStatus = 'çevrimdışı';
    return;
  }
  for (const base of candidates) {
    try {
      const res = await fetch(`${base}?ping=1`, { credentials: 'same-origin' });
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

function chip(label, on, onclick, extraClass = '', attrs = {}) {
  return h('button', { class: `chip ${on ? 'on' : ''} ${extraClass}`, type: 'button', 'aria-pressed': on ? 'true' : 'false', onclick, ...attrs },
    on && icon('check'), label);
}

function emptyState(art, title, text, ...actions) {
  return h('div', { class: 'empty' }, h('div', { class: 'art' }, icon(art)), h('h2', {}, title), h('p', {}, text),
    actions.length ? h('div', { class: 'actions' }, actions) : null);
}

/** Safari'de (ana ekrandan değil) açıldıysa kurulum profilini öner — sade, tek satır. */
function installBanner() {
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (standalone || sessionStorage.getItem('vitrin.kurulumGizle')) return null;
  return h('div', { class: 'install' },
    h('span', { class: 'grow' }, h('strong', {}, 'Ana ekrana ekle'), h('span', { class: 'more' }, ' — profil ile tam ekran uygulama olarak açılır.')),
    h('a', { class: 'btn sm', href: 'vitrin.mobileconfig' }, 'Kur'),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Gizle',
      onclick: () => { sessionStorage.setItem('vitrin.kurulumGizle', '1'); renderMain(); } }, icon('x')));
}

/** Video kapağı: önce doğrudan yüklenir; görsel sunucusu erişilemezse aracı üzerinden yeniden denenir. */
function thumbImage(url) {
  // Çevrimdışıyken kapak, uygulamanın önbelleğindeki kopyadan (aracı adresi) istenir.
  const offlineCopy = ui.offline ? net.imageProxyURL(url) : null;
  const img = h('img', { src: offlineCopy || net.asset(url), alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
  img.addEventListener('load', () => img.classList.add('ready'));
  img.addEventListener('error', () => {
    const proxied = net.imageProxyURL(url);
    if (proxied && !offlineCopy && img.dataset.proxied !== '1') { img.dataset.proxied = '1'; img.src = proxied; }
    else img.replaceWith(h('span', { class: 'ph' }, icon('film')));
  });
  return img;
}

/** Favori ekle/çıkar: düğme durumunu günceller, kısa animasyon ve geri alınabilir bildirim gösterir. */
function toggleFavorite(v, button) {
  const added = store.toggleFavorite(v);
  if (button) {
    button.setAttribute('aria-pressed', added ? 'true' : 'false');
    button.setAttribute('aria-label', added ? 'Favorilerden çıkar' : 'Favorilere ekle');
    button.querySelector('svg')?.classList.toggle('fill', added);
    button.classList.remove('pop'); void button.offsetWidth; button.classList.add('pop');
  }
  toast(added ? 'Favorilere eklendi' : 'Favorilerden çıkarıldı', { action: 'Geri al', onAction: () => {
    store.toggleFavorite(v);
    if (ui.view === 'favorites') redrawGrid(); else refreshFavoriteButtons();
  } });
  if (ui.view === 'favorites' && !added) redrawGrid();
  renderTop();
  return added;
}

function refreshFavoriteButtons() {
  for (const btn of document.querySelectorAll('.fav-toggle[data-id]')) {
    const fav = store.favorites.some((f) => f.id === btn.dataset.id);
    btn.setAttribute('aria-pressed', fav ? 'true' : 'false');
    btn.setAttribute('aria-label', fav ? 'Favorilerden çıkar' : 'Favorilere ekle');
    btn.querySelector('svg')?.classList.toggle('fill', fav);
  }
  renderTop();
}

function card(v) {
  const extra = S.alternates.get(v.id)?.length || 0;
  const progress = store.progress(v);
  const fav = store.isFavorite(v);
  const info = [];
  if (v.views > 0) info.push(`${compact(v.views)} izlenme`);
  if (v.rating > 0) info.push(`%${Math.round(v.rating)}`);
  if (progress > 0.01) info.push(progress > 0.97 ? 'İzlendi' : `%${Math.round(progress * 100)} izlendi`);
  const favBtn = h('button', { class: 'fav-toggle', type: 'button', 'data-id': v.id, 'aria-pressed': fav ? 'true' : 'false',
    'aria-label': fav ? 'Favorilerden çıkar' : 'Favorilere ekle', onclick: (e) => toggleFavorite(v, e.currentTarget) },
  h('span', {}, icon('heart', fav ? 'fill' : '')));
  return h('article', { class: 'card', 'data-id': v.id },
    h('button', { class: 'card-open', type: 'button', onclick: (e) => openPlayer(v, e.currentTarget) },
      h('span', { class: 'thumb' },
        v.thumbnail ? thumbImage(v.thumbnail) : h('span', { class: 'ph' }, icon('film')),
        v.durationSec > 0 && h('span', { class: 'badge br' }, clock(v.durationSec)),
        progress > 0.01 && h('span', { class: 'progress', 'aria-hidden': 'true' }, h('span', { style: `width:${Math.round(progress * 100)}%` }))),
      h('span', { class: 'title' }, v.title),
      h('span', { class: 'meta' },
        h('span', { class: 'src' }, providerName(v.providerID) + (extra ? ` +${extra}` : '')),
        v.maxHeight && h('span', { class: `q ${v.maxHeight >= 720 ? 'hd' : ''}` }, `${v.maxHeight}p`),
        info.length ? h('span', { class: 'info' }, info.join(' · ')) : null)),
    favBtn);
}

function skeletons(n = 8) {
  return h('div', { class: 'grid loading', role: 'status', 'aria-label': 'Yükleniyor' },
    Array.from({ length: n }, () => h('div', { class: 'skeleton', 'aria-hidden': 'true' }, h('div', { class: 'thumb' }), h('div', { class: 'line' }), h('div', { class: 'line short' }))));
}

// ---------------------------------------------------------------- kaynak durumu

/** Her kaynak için son aramadaki durum: { name, id, state: ok|warn|bad|off|wait, label, detail } */
function sourceHealth() {
  const disabled = store.settings.disabled;
  return getProviders().map((p) => {
    const s = S.sources[p.name];
    const base = { id: p.id, name: p.name };
    if (disabled.includes(p.id)) return { ...base, state: 'off', label: 'Kapalı', detail: 'Ayarlar\'dan kapatıldı' };
    if (p.relayForSearch && !net.hasRelay) return { ...base, state: 'off', label: 'Kapalı', detail: 'Aracı gerekli' };
    if (S.pending.includes(p.name)) return { ...base, state: 'wait', label: 'Aranıyor', detail: 'Aranıyor…' };
    if (!s) return { ...base, state: 'off', label: 'Beklemede', detail: S.loading ? 'Sırada' : 'Henüz aranmadı' };
    if (s.error) return { ...base, state: 'bad', label: 'Sorun', detail: s.error };
    const sec = (s.ms / 1000).toFixed(1).replace('.', ',');
    const detail = s.cached ? `${s.count} sonuç · önbellekten` : `${s.count} sonuç · ${sec} sn${s.ms > 4000 ? ' · yavaş' : ''}`;
    return { ...base, state: !s.cached && s.ms > 4000 ? 'warn' : 'ok', label: s.ms > 4000 && !s.cached ? 'Yavaş' : 'Çalışıyor', detail };
  });
}

function healthRows() {
  return sourceHealth().map((r) => h('div', { class: 'health-row' },
    h('span', { class: `dot ${r.state === 'ok' ? '' : r.state}`, 'aria-hidden': 'true' }),
    h('span', { class: 'grow' }, r.name, h('small', {}, r.detail)),
    h('span', { class: 'state' }, r.label)));
}

// ---------------------------------------------------------------- üst çubuk

const PAGES = { favorites: 'Favoriler', history: 'Geçmiş', settings: 'Ayarlar' };
// Telefonda gezinme alttaki sekme çubuğunda (başparmak erişimi); geniş ekranda üst çubukta.
const compactMQ = matchMedia('(max-width: 767px)');
compactMQ.addEventListener?.('change', () => renderMain());
const TABS = [['browse', 'Keşfet', 'grid'], ['favorites', 'Favoriler', 'heart'], ['history', 'Geçmiş', 'clock'], ['settings', 'Ayarlar', 'gear']];

function renderTabs() {
  const nav = $('tabs');
  if (!nav) return;
  const compactNow = compactMQ.matches;
  nav.hidden = !compactNow;
  document.body.classList.toggle('has-tabbar', compactNow);
  if (!compactNow) { nav.replaceChildren(); return; }
  const favCount = store.favorites.length;
  nav.replaceChildren(...nodes(TABS.map(([view, label, ic]) => h('button', { type: 'button', 'aria-label': label,
    'aria-current': ui.view === view ? 'page' : null, onclick: () => {
      if (ui.view !== view) return switchView(view);
      // Zaten bu sekmedeyken: önce başa kaydır; en üstteyken Keşfet'e dokunmak akışı yeniler.
      if (view === 'browse' && scrollY < 8 && !ui.offline && !S.loading) refreshFeed();
      else window.scrollTo({ top: 0, behavior: 'smooth' });
    } },
  h('span', { class: 'tab-icon' }, icon(ic, ui.view === view && ic === 'heart' ? 'fill' : ''),
    view === 'favorites' && favCount > 0 && ui.view !== 'favorites' ? h('span', { class: 'count', 'aria-hidden': 'true' }, String(Math.min(favCount, 99))) : null),
  h('span', { class: 'tab-label', 'aria-hidden': 'true' }, label)))));
}

function renderTop() {
  const top = $('top');
  if (!top) return;
  const bad = Object.keys(S.failures).length;
  const favCount = store.favorites.length;
  const navBtn = (view, label, ic, extra = null) => h('button', { class: 'icon-btn', type: 'button', 'aria-label': label,
    'aria-current': ui.view === view ? 'page' : null, title: label, onclick: () => switchView(view) },
  icon(ic, ui.view === view && ic === 'heart' ? 'fill' : ''), extra);
  const compactNow = compactMQ.matches;
  top.replaceChildren(h('div', { class: 'wrap' },
    ui.view === 'browse' || compactNow
      ? h('button', { class: 'brand', type: 'button', 'aria-label': 'Vitrin ana sayfa',
        onclick: () => (ui.view === 'browse' ? window.scrollTo({ top: 0, behavior: 'smooth' }) : switchView('browse')) },
        h('span', { class: 'brand-mark' }, icon('play')), h('span', { class: 'brand-name' }, 'Vitrin'))
      : h('button', { class: 'back', type: 'button', 'aria-label': 'Keşfet', onclick: () => switchView('browse') }, icon('back'), 'Keşfet'),
    h('nav', { class: 'nav', 'aria-label': 'Sayfalar' },
      ui.offline && h('span', { class: 'net-pill', role: 'status', title: 'İnternet bağlantısı yok' }, icon('offline', 'sm'), 'Çevrimdışı'),
      // Çevrimdışıyken kaynak durumu gösterilmez (yeşil nokta yanıltırdı; "Çevrimdışı" etiketi yeter).
      ui.view === 'browse' && !ui.offline && h('button', { class: 'icon-btn', type: 'button', title: 'Kaynak durumu',
        'aria-label': `Kaynak durumu${S.loading ? ': aranıyor' : bad ? `: ${bad} kaynak sorunlu` : ''}`, onclick: () => openSheet('health') },
      icon('activity'), h('span', { class: `status-dot ${S.loading && S.pending.length ? 'wait' : bad ? 'bad' : ''}`, 'aria-hidden': 'true' })),
      !compactNow && [
        navBtn('history', 'Geçmiş', 'clock'),
        navBtn('favorites', 'Favoriler', 'heart', favCount > 0 && ui.view !== 'favorites' ? h('span', { class: 'count', 'aria-hidden': 'true' }, String(Math.min(favCount, 99))) : null),
        navBtn('settings', 'Ayarlar', 'gear')])));
  renderTabs();
  syncSavedCovers();
}

addEventListener('scroll', () => $('top')?.classList.toggle('scrolled', scrollY > 4), { passive: true });

// ---------------------------------------------------------------- Keşfet

let rendered = { view: null, ids: [] };   // ızgarada şu an duran kartlar (yenileri sona eklenir, liste baştan kurulmaz)

function runSearch(text) {
  const input = searchEl?.querySelector('input[name=q]');
  if (input && input.value !== text) input.value = text;
  S.freeText = text; store.addSearch(text); browser.refresh();
}

// Arama kutusu bir kez kurulur ve sayfa yeniden çizilirken yerinde kalır: sonuçlar akarken
// telefonda klavye kapanmaz, yazılan harf ya da otomatik düzeltme kesilmez.
let searchEl = null, searchesKey = null;
function searchBox() {
  if (!searchEl) {
    searchEl = h('div', { class: 'searchwrap' },
      h('form', { class: 'search', role: 'search', onsubmit: (e) => { e.preventDefault(); e.target.q.blur(); runSearch(e.target.q.value); } },
        icon('search'),
        h('input', { name: 'q', type: 'search', value: S.freeText, placeholder: 'Ara — Türkçe ya da İngilizce', 'aria-label': 'Video ara',
          autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search',
          onfocus: (e) => searchEl.classList.add('open'),
          onblur: () => setTimeout(() => searchEl.classList.remove('open'), 250) }),
        h('button', { class: 'icon-btn clear-q', type: 'button', 'aria-label': 'Aramayı temizle',
          onclick: (e) => { const q = e.currentTarget.form.q; q.value = ''; runSearch(''); q.focus(); } }, icon('x'))),
      h('div', { class: 'recent' }));
    searchesKey = null;
  }
  const searches = store.searches;
  const key = JSON.stringify(searches);
  if (key !== searchesKey) {
    searchesKey = key;
    const recent = searchEl.querySelector('.recent');
    recent.hidden = !searches.length;
    recent.replaceChildren(...nodes([h('span', { class: 'label' }, 'Son aramalar'),
      searches.map((t) => h('button', { class: 'chip', type: 'button',
        // Dokunuş, arama kutusu odağını kaybetmeden önce yakalanır.
        onpointerdown: (e) => e.preventDefault(), onclick: () => runSearch(t) }, t)),
      h('button', { class: 'chip ghost', type: 'button', onpointerdown: (e) => e.preventDefault(),
        onclick: () => { store.clearSearches(); searchBox(); } }, 'Temizle')]));
  }
  return searchEl;
}

function browseHead() {
  const hidden = [];
  if (S.hiddenDuplicates) hidden.push(`${S.hiddenDuplicates} yinelenen`);
  if (S.hiddenWatched) hidden.push(`${S.hiddenWatched} izlenmiş`);
  const fails = Object.keys(S.failures);
  const home = S.selected.size === 0 && !S.freeText.trim();
  const sortTitle = home && S.sort === 'relevance' ? 'Önerilen' : SORTS.find((s) => s.id === S.sort)?.title || 'İlgili';
  const n = S.selected.size;

  return h('div', { id: 'head' },
    installBanner(),

    h('div', { class: 'filterbar' },
      h('button', { class: `chip strong ${n ? 'on' : ''}`, type: 'button', 'aria-label': `Filtreler${n ? `, ${n} etkin` : ''}`, 'aria-haspopup': 'dialog',
        onclick: () => openSheet('filters') }, icon('sliders'), 'Filtreler', n > 0 && h('span', { class: 'badge-n', 'aria-hidden': 'true' }, String(n))),
      h('div', { class: 'chips grow', role: 'group', 'aria-label': 'Kategoriler' },
        n > 0 && chip('Temizle', false, () => { S.selected.clear(); browser.refresh(); }, 'clear ghost', { 'aria-label': 'Kategorileri temizle' }),
        // Seçili kategoriler başa gelir: çok kategori varken seçimler kaybolmaz.
        CATEGORIES.filter((c) => S.selected.has(c.id)).concat(CATEGORIES.filter((c) => !S.selected.has(c.id))).map((c) => chip(c.title, S.selected.has(c.id), () => {
          S.selected.has(c.id) ? S.selected.delete(c.id) : S.selected.add(c.id);
          browser.refresh();
        })))),

    S.skippedForRelay.length > 0 && h('div', { class: 'notice' }, icon('info'),
      h('div', {}, h('p', {}, `Aracı olmadığı için kapalı: ${S.skippedForRelay.join(', ')}.`), h('p', {}, 'Ayrıntı Ayarlar\'da.'))),
    fails.length > 0 && h('div', { class: 'notice warn', role: 'alert' }, icon('alert'),
      h('div', { class: 'grow' },
        h('p', {}, h('strong', {}, fails.length === 1 ? '1 kaynak şu an sonuç vermiyor' : `${fails.length} kaynak şu an sonuç vermiyor`), `: ${fails.join(', ')}. Diğer kaynakların sonuçları gösteriliyor.`),
        h('div', { class: 'actions' },
          h('button', { class: 'btn sm', type: 'button', onclick: () => browser.reload() }, icon('refresh'), 'Yeniden dene'),
          h('button', { class: 'btn sm ghost', type: 'button', onclick: () => openSheet('health') }, 'Ayrıntılar')))),

    h('div', { class: 'resultbar' },
      h('p', { class: 'summary grow', 'aria-live': 'polite' },
        S.videos.length ? h('strong', {}, `${S.videos.length} video`) : (S.loading ? 'Aranıyor…' : ''),
        hidden.length ? `${S.videos.length ? ' · ' : ''}${hidden.join(' · ')} video gizlendi` : ''),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Akışı yenile', title: 'Yeni videolar getir',
        disabled: ui.offline || S.loading, onclick: refreshFeed }, icon('refresh')),
      h('button', { class: 'chip', type: 'button', 'aria-label': `Sıralama: ${sortTitle}`, 'aria-haspopup': 'dialog', onclick: () => openSheet('sort') },
        icon('sort', 'sm'), sortTitle)));
}

/** Akışı baştan getirir (önbellek atlanır): ana sayfada yeni videolar ve farklı bir başlangıç. */
function refreshFeed() {
  window.scrollTo({ top: 0 });
  browser.reload();
}

function browseFoot() {
  const list = S.videos;
  let body = null;
  if (ui.offline && !list.length) {
    body = emptyState('offline', 'İnternet bağlantısı yok', 'Arama için internet gerekir. Favorilerin, koleksiyonların ve geçmişin çevrimdışı da açılır.',
      h('button', { class: 'btn primary', type: 'button', onclick: () => switchView('favorites') }, 'Favorilere git'));
  } else if (S.loading && !list.length) body = skeletons();
  else if (S.loading) body = h('div', { class: 'loading-more loading', role: 'status', 'aria-label': 'Yükleniyor' }, h('span', { class: 'spinner' }));
  else if (!list.length) {
    const actions = [];
    if (S.selected.size) actions.push(h('button', { class: 'btn', type: 'button', onclick: () => { S.selected.clear(); browser.refresh(); } }, 'Kategorileri temizle'));
    if (S.freeText) actions.push(h('button', { class: 'btn', type: 'button', onclick: () => runSearch('') }, 'Aramayı temizle'));
    actions.push(h('button', { class: 'btn ghost', type: 'button', onclick: () => openSheet('health') }, 'Kaynak durumu'));
    body = emptyState('search', 'Sonuç bulunamadı', S.selected.size > 1 && S.combine === 'all'
      ? 'Seçtiğin kategorilerin hepsine birden uyan video yok. Filtrelerden “Herhangi biri” eşleşmesini ya da daha az kategoriyi dene.'
      : 'Farklı bir kelime, kategori ya da kaynak dene.', ...actions);
  } else if (!browser.canLoadMore) body = h('p', { class: 'end' }, 'Hepsi bu kadar');
  return h('div', { id: 'foot' }, body, h('div', { id: 'sentinel' }));
}

function renderGrid(root, head, list, foot, featured = false, pre = null) {
  let grid = $('grid');
  const ids = list.map((v) => v.id);
  const continues = grid && rendered.view === ui.view && rendered.ids.length <= ids.length && rendered.ids.every((id, i) => id === ids[i]);
  if (!grid || rendered.view !== ui.view) {
    grid = h('div', { id: 'grid', class: 'grid' });
    root.replaceChildren(h('div', { class: 'wrap' }, pre, head, grid, foot));
  } else { $('head').replaceWith(head); $('foot').replaceWith(foot); }
  grid.classList.toggle('featured', featured && list.length >= 3);
  if (continues) grid.append(...list.slice(rendered.ids.length).map(card));
  else grid.replaceChildren(...list.map(card));
  rendered = { view: ui.view, ids };
}

function renderBrowse(root) {
  // Yeniden çizimde kategori şeridinin kaydırması korunur (arama kutusu zaten yerinde kalır).
  const chipScroll = root.querySelector('.chips')?.scrollLeft || 0;
  renderGrid(root, browseHead(), S.videos, browseFoot(), true, searchBox());
  const chips = root.querySelector('.chips');
  if (chips) chips.scrollLeft = chipScroll;
  scrollWatcher.disconnect();          // eski (DOM'dan çıkmış) gözcü bırakılır
  scrollWatcher.observe($('sentinel'));
}

const scrollWatcher = new IntersectionObserver((entries) => {
  if (entries.some((e) => e.isIntersecting) && S.videos.length && !S.loading && !ui.offline && ui.view === 'browse') browser.loadMore();
}, { rootMargin: '800px' });

// ---------------------------------------------------------------- Favoriler ve Geçmiş

function pageHead(title, count = null) {
  return h('div', { id: 'head', class: 'page-head' }, h('h1', {}, title), count != null && h('span', { class: 'count' }, String(count)));
}

function renderFavorites(root) {
  const col = ui.collection ? store.collection(ui.collection) : null;
  if (!col) ui.collection = null;
  const list = col ? col.videos : store.favorites;
  const pick = (id) => { if (ui.collection !== id) { ui.collection = id; renderMain(); } };
  const head = h('div', { id: 'head' },
    h('div', { class: 'page-head' }, h('h1', {}, 'Favoriler'), store.favorites.length > 0 && h('span', { class: 'count' }, String(store.favorites.length))),
    h('div', { class: 'colbar' }, h('div', { class: 'chips', role: 'group', 'aria-label': 'Koleksiyonlar' },
      chip('Tüm favoriler', !col, () => pick(null)),
      store.collections.map((c) => chip(`${c.name} · ${c.videos.length}`, col?.id === c.id, () => pick(c.id), 'col-chip')),
      h('button', { class: 'chip ghost', type: 'button', onclick: () => openSheet('name') }, icon('plus', 'sm'), 'Yeni koleksiyon'))),
    col && h('div', { class: 'col-head' },
      h('p', { class: 'grow' }, h('strong', {}, col.name), ` · ${col.videos.length} video`),
      h('button', { class: 'btn sm ghost', type: 'button', onclick: () => openSheet('name', { renameID: col.id }) }, icon('edit', 'sm'), 'Adını değiştir'),
      h('button', { class: 'btn sm ghost danger', type: 'button', onclick: () => deleteCollectionWithUndo(col) }, icon('trash', 'sm'), 'Sil')));
  const empty = col
    ? emptyState('folder', 'Koleksiyon boş', 'Bir videoyu açıp “Koleksiyona ekle”ye dokunarak buraya ekleyebilirsin.',
      h('button', { class: 'btn primary', type: 'button', onclick: () => switchView('browse') }, 'Keşfete git'))
    : emptyState('heart', 'Henüz favori yok', 'Bir videonun kapağındaki ya da oynatıcıdaki kalp simgesine dokunarak buraya ekleyebilirsin.',
      h('button', { class: 'btn primary', type: 'button', onclick: () => switchView('browse') }, 'Keşfete git'));
  renderGrid(root, head, list, h('div', { id: 'foot' }, !list.length && empty));
  // Seçili koleksiyon şeritte görünür kalsın.
  root.querySelector('.colbar .chip.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** Koleksiyonu siler; birkaç saniye "Geri al" ile aynen geri getirilebilir. */
function deleteCollectionWithUndo(col) {
  const snap = store.deleteCollection(col.id);
  ui.collection = null; renderMain();
  toast(`“${col.name}” silindi`, { action: 'Geri al', ms: 6000, onAction: () => { store.restoreCollection(snap); ui.collection = col.id; renderMain(); } });
}

function renderHistory(root) {
  const recent = store.recent;
  const resumable = recent.filter((e) => store.resumePosition(e.video) > 0);
  rendered = { view: null, ids: [] };
  root.replaceChildren(h('div', { class: 'wrap' },
    pageHead('Geçmiş', recent.length || null),
    !recent.length && emptyState('clock', 'Henüz izlenen yok', 'Açtığın videolar burada görünür; yarım kalanlara kaldığın yerden devam edebilirsin.',
      h('button', { class: 'btn primary', type: 'button', onclick: () => switchView('browse') }, 'Keşfete git')),
    resumable.length > 0 && h('div', { class: 'section-head' }, h('h2', {}, 'Kaldığın yerden devam et')),
    resumable.length > 0 && h('div', { class: 'rail' }, resumable.map((e) => card(e.video))),
    recent.length > 0 && h('div', { class: 'section-head' }, h('h2', {}, 'Son izlenenler')),
    recent.length > 0 && h('div', { class: 'grid', id: 'grid' }, recent.map((e) => card(e.video))),
    recent.length > 0 && h('div', { class: 'row-actions page-actions' },
      h('button', { class: 'btn danger', type: 'button', onclick: clearHistoryWithUndo }, 'Geçmişi temizle'))));
}

/** Geçmişi temizler; birkaç saniye "Geri al" ile aynen geri getirilebilir. */
function clearHistoryWithUndo() {
  const snap = store.historySnapshot();
  const n = store.watchedCount;
  store.clearHistory(); renderMain();
  toast(`İzleme geçmişi temizlendi (${n} video)`, { action: 'Geri al', ms: 6000, onAction: () => { store.restoreHistory(snap); renderMain(); toast('Geçmiş geri getirildi'); } });
}

// ---------------------------------------------------------------- Ayarlar

function renderSettings(root) {
  rendered = { view: null, ids: [] };
  const st = store.settings;
  const health = new Map(sourceHealth().map((r) => [r.id, r]));
  const toggle = (label, checked, onchange, sub, lead = null) => h('label', { class: 'row' }, lead,
    h('span', { class: 'text' }, h('span', {}, label), sub && h('small', {}, sub)),
    h('span', { class: 'switch' }, h('input', { type: 'checkbox', role: 'switch', checked, onchange: (e) => onchange(e.target.checked) }), h('span')));
  const group = (title, ...rows) => [h('h3', { class: 'group-title' }, title), h('div', { class: 'group' }, rows)];
  const foot = (...text) => h('p', { class: 'foot' }, ...text);
  const segmented = (label, options, value, onpick) => h('div', { class: 'segmented', role: 'group', 'aria-label': label },
    options.map(([id, title]) => h('button', { type: 'button', 'aria-pressed': id === value ? 'true' : 'false', 'data-id': id, onclick: (e) => onpick(id, e) }, title)));

  const sources = getProviders().map((p) => {
    const r = health.get(p.id);
    const sub = [p.lang === 'tr' ? 'Türkçe' : 'Yabancı',
      p.relayForSearch && !net.hasRelay ? 'aracı gerekli — şu an kapalı' : null,
      !p.relayForSearch && p.relayForPlayback && !net.hasRelay ? 'oynatma için aracı gerekli' : null,
      r && !st.disabled.includes(p.id) && !(p.relayForSearch && !net.hasRelay) ? r.detail : null].filter(Boolean).join(' · ');
    return toggle(p.name, !st.disabled.includes(p.id), (on) => {
      const d = new Set(store.settings.disabled);
      on ? d.delete(p.id) : d.add(p.id);
      store.update({ disabled: [...d] });
      toast(on ? `${p.name} açıldı` : `${p.name} kapatıldı`);
    }, sub, h('span', { class: `status-dot ${r?.state === 'bad' ? 'bad' : r?.state === 'wait' ? 'wait' : r?.state === 'off' ? 'off' : ''}`, 'aria-hidden': 'true' }));
  });

  const left = [
    group('Kaynaklar', sources,
      st.customSites.map((site) => h('div', { class: 'row' }, h('span', { class: 'text' }, h('span', {}, site.name), h('small', {}, site.baseURL)),
        h('button', { class: 'btn sm danger', type: 'button', onclick: () => {
          store.update({ customSites: store.settings.customSites.filter((x) => x.id !== site.id) }); renderMain(); toast(`“${site.name}” silindi`);
        } }, 'Sil'))),
      h('div', { class: 'row-actions' }, h('button', { class: 'btn sm', type: 'button', onclick: async () => { const p = browser.reload(); renderMain(); await p; renderMain(); } }, icon('refresh'), 'Hepsini yeniden dene'))),
    foot('Her kaynağın son aramadaki sonuç sayısı ve yanıt süresi. Bir kaynak bozulursa diğerleri çalışmaya devam eder.'),

    group('Site ekle (WordPress)',
      h('form', { class: 'stack', onsubmit: (e) => {
        e.preventDefault();
        const f = e.target;
        const site = customSite(f.name.value, f.address.value, f.lang.value);
        const msg = !site ? 'Alan adı geçersiz görünüyor.' : getProviders().some((p) => p.id === site.id) ? 'Bu site zaten ekli.' : null;
        if (msg) { f.querySelector('.err').textContent = msg; return; }
        store.update({ customSites: store.settings.customSites.concat([site]) });
        renderMain();
        toast(`“${site.name}” eklendi`);
      } },
        h('input', { class: 'field', name: 'name', placeholder: 'Site adı (isteğe bağlı)', autocomplete: 'off', 'aria-label': 'Site adı' }),
        h('input', { class: 'field', name: 'address', placeholder: 'Alan adı — örn. ornek.com', autocomplete: 'off', autocapitalize: 'none', inputmode: 'url', 'aria-label': 'Alan adı' }),
        h('input', { type: 'hidden', name: 'lang', value: 'tr' }),
        h('div', { class: 'row bare' }, h('span', { class: 'text' }, h('span', {}, 'Arama dili')),
          segmented('Arama dili', [['tr', 'Türkçe'], ['en', 'İngilizce']], 'tr', (id, e) => {
            // Form gönderilene kadar yalnızca seçim gösterilir; değer gizli alanda tutulur.
            const seg = e.currentTarget.closest('.segmented');
            seg.closest('form').elements.lang.value = id;
            for (const b of seg.querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.id === id ? 'true' : 'false');
          })),
        h('button', { class: 'btn', type: 'submit' }, 'Siteyi ekle'),
        h('p', { class: 'err', role: 'alert' }))),
  ];

  const right = [
    group('Filtreler',
      h('div', { class: 'row column' }, h('span', { class: 'text' }, h('span', {}, 'Yinelenenleri gizle'), h('small', {}, DEDUPE_LEVELS[st.dedupeLevel].detail)),
        segmented('Yinelenenleri gizle', DEDUPE_LEVELS.map((l) => [l.id, l.title]), st.dedupeLevel, (id) => { store.update({ dedupeLevel: Number(id) }); renderMain(); })),
      toggle('İzlediklerimi gizle', st.hideWatched, (on) => store.update({ hideWatched: on }), 'Açtığın videolar sonuçlarda görünmez'),
      h('div', { class: 'row-actions' }, h('button', { class: 'btn sm danger', type: 'button', disabled: store.watchedCount === 0,
        onclick: clearHistoryWithUndo },
      `İzleme geçmişini temizle (${store.watchedCount} video)`))),
    foot('Gizlenen kopyalar kaybolmaz: kartta “+1” olarak görünür ve oynatıcıdan seçilebilir.'),

    group('Reklam engelleyici',
      h('div', { class: 'row' }, h('span', { class: 'text' }, h('span', {}, 'Reklam engelleyici DNS'), h('small', {}, 'Telefonun tamamında reklam ve izleyicileri engeller')),
        h('a', { class: 'btn sm', href: 'reklamsiz-dns.mobileconfig' }, 'Kur'))),
    h('ul', { class: 'foot list' },
      h('li', {}, 'XVideos, XNXX, RedTube, Doeda ve Doeda One videoları telefonun kendi oynatıcısında açılır — reklamsız.'),
      h('li', {}, 'Diğer sitelerin gömülü oynatıcıları korumalı çerçevede açılır: açılır pencereler ve siteye yönlendirme engellenir.'),
      h('li', {}, 'DNS profili ücretsiz AdGuard DNS\'i şifreli kullanır; yetişkin siteleri engellemez.')),

    group('Aracı (relay)',
      h('div', { class: 'row' }, h('span', { class: `status-dot ${ui.relayStatus === 'bağlı' ? '' : 'bad'}`, 'aria-hidden': 'true' }),
        h('span', { class: 'text' }, h('span', {}, 'Bağlantı'), h('small', {}, `Durum: ${ui.relayStatus}`))),
      h('form', { class: 'stack', onsubmit: async (e) => {
        e.preventDefault();
        store.update({ relayURL: e.target.relay.value.trim() });
        ui.relayStatus = 'aranıyor…'; renderMain();
        await detectRelay(); renderMain();
        toast(ui.relayStatus === 'bağlı' ? 'Aracıya bağlanıldı' : 'Aracıya ulaşılamadı', { kind: ui.relayStatus === 'bağlı' ? 'ok' : 'warn' });
      } },
        h('input', { class: 'field', name: 'relay', value: st.relayURL, placeholder: 'https://…workers.dev/r (isteğe bağlı)', autocomplete: 'off', autocapitalize: 'none', inputmode: 'url', 'aria-label': 'Aracı adresi' }),
        h('button', { class: 'btn', type: 'submit' }, 'Kaydet ve dene'))),
    foot('Tarayıcı, izin vermeyen sitelerin arama sonuçlarını doğrudan okuyamaz; bu istekler aracıdan geçer. Uygulama aracıyla aynı adreste kuruluysa adresi boş bırak.'),

    group('Uygulama',
      h('div', { class: 'row' }, h('span', { class: 'text' }, h('span', {}, 'iOS uygulaması (IPA)'), h('small', {}, 'Kendi oynatıcısı ve kalite menüsü olan sürüm')),
        h('a', { class: 'btn sm', href: 'ipa/' }, 'Kurulum')),
      h('div', { class: 'row' }, h('span', { class: 'text' }, h('span', {}, 'Ana ekran profili'), h('small', {}, 'Web sürümünü tam ekran uygulama olarak kurar')),
        h('a', { class: 'btn sm', href: 'vitrin.mobileconfig' }, 'Kur'))),

    group('Yedekleme',
      h('div', { class: 'row' }, h('span', { class: 'text' }, h('span', {}, 'Verilerini yedekle'), h('small', {}, 'Favoriler, koleksiyonlar, geçmiş, aramalar ve ayarlar tek dosyada (JSON)')),
        h('button', { class: 'btn sm', type: 'button', onclick: downloadBackup }, 'İndir')),
      h('label', { class: 'row' }, h('span', { class: 'text' }, h('span', {}, 'Yedekten geri yükle'), h('small', {}, 'Mevcut verilerle birleştirilir; hiçbir şey silinmez')),
        h('span', { class: 'btn sm', 'aria-hidden': 'true' }, 'Dosya seç'),
        h('input', { type: 'file', class: 'sr', accept: 'application/json,.json', 'aria-label': 'Yedek dosyası seç', onchange: (e) => restoreBackup(e.target) }))),
    foot('iOS, uzun süre açılmayan ana ekran uygulamalarının verilerini silebilir; ara sıra yedek almak iyi olur.'),

    group('Gizlilik ve güvenlik',
      h('div', { class: 'row' }, icon('shield'), h('span', { class: 'text' }, h('span', {}, 'Güvenlik filtresi'), h('small', {}, 'Reşit olmayanları çağrıştıran içerikler her zaman filtrelenir; kapatılamaz.'))),
      h('div', { class: 'row' }, icon('layers'), h('span', { class: 'text' }, h('span', {}, 'DNS ve VPN'), h('small', {}, 'Telefonun DNS ve VPN ayarları olduğu gibi kullanılır.'))),
      h('div', { class: 'row' }, icon('info'), h('span', { class: 'text' }, h('span', {}, 'Veriler'), h('small', {}, 'Geçmiş, favoriler, koleksiyonlar ve aramalar yalnızca bu cihazda saklanır.')))),
    group('Oturum',
      h('div', { class: 'row' }, h('span', { class: 'text' }, h('span', {}, 'Çıkış yap'), h('small', {}, 'Site şifreliyse yeniden şifre sorulur')),
        h('a', { class: 'btn sm', href: '/cikis' }, 'Çıkış'))),
  ];

  root.replaceChildren(h('div', { class: 'wrap settings-wrap', id: 'settings' },
    pageHead('Ayarlar'),
    h('div', { class: 'settings-grid' }, h('div', {}, left), h('div', {}, right))));
}

// ---------------------------------------------------------------- geri tuşu (History API)
// Alt sayfa, oynatıcı ve paneller birer geçmiş kaydı açar: telefonun geri hareketi ya da tarayıcının
// geri tuşu siteden çıkmak yerine en üstteki katmanı kapatır. Arayüzden kapatılan katmanın kaydı da
// geri alınır ki geçmiş tutarlı kalsın.
const layers = [];
let skipPops = 0;
function pushLayer(kind) { layers.push(kind); history.pushState({ vitrin: layers.length }, ''); }
function dropLayer(kind) {
  if (layers[layers.length - 1] !== kind) return;
  layers.pop(); skipPops++; history.back();
}
addEventListener('popstate', () => {
  if (skipPops > 0) { skipPops--; return; }
  const kind = layers.pop();
  if (kind === 'sheet') closeSheet(true);
  else if (kind === 'player') closePlayer(true);
  else if (kind === 'view') switchView('browse', true);
});

// ---------------------------------------------------------------- yedekleme

function downloadBackup() {
  const blob = new Blob([JSON.stringify(store.exportData(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: `vitrin-yedek-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('Yedek dosyası indirildi');
}

async function restoreBackup(input) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) { toast('Dosya çok büyük (en fazla 5 MB).', { kind: 'warn' }); return; }
  try {
    const added = store.importData(JSON.parse(await file.text()));
    renderMain();
    toast(`Yedek yüklendi: ${added.favorites} favori, ${added.collections} koleksiyon, ${added.history} izlenen video eklendi`);
  } catch (e) {
    toast(e instanceof SyntaxError ? 'Dosya okunamadı: geçerli bir yedek değil.' : e.message, { kind: 'warn' });
  }
}

// ---------------------------------------------------------------- görünümler

function switchView(view, fromHistory = false) {
  const leavingSettings = ui.view === 'settings' && view !== 'settings';
  if (view !== 'browse' && ui.view === 'browse') pushLayer('view');
  else if (view === 'browse' && ui.view !== 'browse' && fromHistory !== true) dropLayer('view');
  ui.view = view;
  window.scrollTo(0, 0);
  if (leavingSettings) browser.refresh();   // kaynak/filtre değişiklikleri uygulanır
  renderMain();
  $('main')?.focus({ preventScroll: true });
}

function renderMain() {
  const root = $('main');
  if (!root) return;
  if (ui.view !== 'browse') scrollWatcher.disconnect();
  if (ui.view === 'browse') renderBrowse(root);
  else if (ui.view === 'favorites') renderFavorites(root);
  else if (ui.view === 'history') renderHistory(root);
  else renderSettings(root);
  renderTop();
  document.title = ui.view === 'browse' ? 'Vitrin' : `${PAGES[ui.view]} · Vitrin`;
}

/** Favori / ilerleme gibi kart içi değişikliklerde ızgarayı baştan kurmak için. */
function redrawGrid() { rendered = { view: null, ids: [] }; renderMain(); }

/** Oynatıcı ya da panel açıkken arkadaki sayfa etkileşime ve ekran okuyucuya kapalıdır. */
function syncInert() {
  const blocked = !!ui.player || !!ui.sheet;
  for (const id of ['main', 'top']) { const el = $(id); if (el) el.inert = blocked; }
  if ($('player')) $('player').inert = !!ui.sheet;
  document.body.classList.toggle('locked', blocked);
}

// ---------------------------------------------------------------- alt paneller (filtre, sıralama, kaynak durumu)

function openSheet(kind, extra = {}) {
  if (ui.sheet) return;
  pushLayer('sheet');
  const returnFocus = document.activeElement;
  ui.sheet = { kind, returnFocus, ...extra,
    draft: kind === 'filters' ? { selected: new Set(S.selected), combine: S.combine, sort: S.sort } : null };
  renderSheet();
  syncInert();
  const panel = $('sheet');
  (kind === 'name' ? panel.querySelector('input[name=name]') : panel.querySelector('.panel button, .panel [tabindex]'))?.focus();
}

function closeSheet(fromHistory = false) {
  if (!ui.sheet) return;
  if (fromHistory !== true) dropLayer('sheet');
  const { returnFocus } = ui.sheet;
  ui.sheet = null;
  renderSheet();
  syncInert();
  if (ui.player) renderPlayer();   // koleksiyon düğmesinin sayısı güncellensin (çerçeve yeniden kurulmaz)
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
}

function renderSheet() {
  const host = $('sheet');
  if (!host) return;
  const sh = ui.sheet;
  if (!sh) { host.hidden = true; host.replaceChildren(); return; }
  let title = '', body = [], footer = null;

  if (sh.kind === 'filters') {
    const d = sh.draft;
    title = 'Filtreler';
    const redraw = () => renderSheet();
    body = [
      h('section', { class: 'panel-section' }, h('h3', {}, `Kategoriler${d.selected.size ? ` · ${d.selected.size} seçili` : ''}`),
        h('div', { class: 'wrap-chips', role: 'group', 'aria-label': 'Kategoriler' }, CATEGORIES.map((c) => chip(c.title, d.selected.has(c.id), () => {
          d.selected.has(c.id) ? d.selected.delete(c.id) : d.selected.add(c.id); redraw();
        })))),
      h('section', { class: 'panel-section' }, h('h3', {}, 'Eşleşme'),
        h('div', { class: 'segmented full', role: 'group', 'aria-label': 'Eşleşme' },
          [['all', 'Hepsi birlikte'], ['any', 'Herhangi biri']].map(([id, label]) => h('button', { type: 'button', 'aria-pressed': d.combine === id ? 'true' : 'false',
            onclick: () => { d.combine = id; redraw(); } }, label))),
        h('p', { class: 'hint' }, d.combine === 'all'
          ? 'VE: seçtiğin kategorilerin hepsine uyan videolar. Az ama isabetli sonuç.'
          : 'VEYA: kategorilerden herhangi birine uyan videolar. Daha çok sonuç.',
        d.selected.size < 2 ? ' (En az iki kategori seçince etkili olur.)' : '')),
      h('section', { class: 'panel-section' }, h('h3', {}, 'Sıralama'), sortList(d.sort, (id) => { d.sort = id; redraw(); })),
    ];
    footer = [
      h('button', { class: 'btn ghost', type: 'button', onclick: () => { d.selected.clear(); d.combine = 'all'; d.sort = 'relevance'; redraw(); } }, 'Sıfırla'),
      h('button', { class: 'btn primary', type: 'button', onclick: () => {
        S.selected = d.selected; S.combine = d.combine; S.sort = d.sort;
        closeSheet(); browser.refresh();
      } }, 'Sonuçları göster'),
    ];
  } else if (sh.kind === 'sort') {
    title = 'Sırala';
    body = [sortList(S.sort, (id) => { S.sort = id; closeSheet(); browser.refresh(); })];
  } else if (sh.kind === 'health') {
    title = 'Kaynak durumu';
    body = [h('div', { class: 'group', id: 'health' }, healthRows()),
      h('p', { class: 'foot tight' }, 'Yanıt vermeyen kaynak aramayı durdurmaz; 12 saniye sonra bırakılır. Sonuçlar 5 dakika önbellekte tutulur.')];
    footer = [h('button', { class: 'btn', type: 'button', onclick: () => browser.reload() }, icon('refresh'), 'Hepsini yeniden dene')];
  } else if (sh.kind === 'collect') {
    title = 'Koleksiyona ekle';
    const cols = store.collections;
    body = [
      cols.length
        ? h('div', { class: 'group' }, cols.map((c) => h('label', { class: 'row' }, icon('folder'),
          h('span', { class: 'text' }, h('span', {}, c.name), h('small', { 'data-count': c.id }, `${c.videos.length} video`)),
          h('span', { class: 'switch' }, h('input', { type: 'checkbox', role: 'switch', checked: store.inCollection(c.id, sh.video), 'aria-label': c.name,
            onchange: (e) => {
              store.toggleInCollection(c.id, sh.video);
              e.target.closest('.row').querySelector('small').textContent = `${store.collection(c.id).videos.length} video`;
              syncSavedCovers();
            } }), h('span')))))
        : h('p', { class: 'hint' }, 'Henüz koleksiyonun yok. Aşağıya bir ad yazıp ilkini oluştur; bu video içine eklenir.'),
    ];
    footer = [nameForm('Yeni koleksiyon adı', 'Oluştur ve ekle', (name) => {
      const col = store.createCollection(name);
      store.toggleInCollection(col.id, sh.video);
      renderSheet(); syncSavedCovers();   // yeni satır açık anahtarla görünür; bildirim formun üstüne binmesin
    })];
  } else if (sh.kind === 'name') {
    const col = sh.renameID ? store.collection(sh.renameID) : null;
    title = col ? 'Koleksiyonun adını değiştir' : 'Yeni koleksiyon';
    body = [nameForm('Koleksiyon adı', col ? 'Kaydet' : 'Oluştur', (name) => {
      if (col) { store.renameCollection(col.id, name); closeSheet(); renderMain(); toast('Ad değiştirildi'); return; }
      const created = store.createCollection(name);
      ui.collection = created.id;
      closeSheet(); renderMain();
      toast(`“${created.name}” oluşturuldu`);
    }, col?.name || '')];
  }

  // Aynı panel zaten açıksa yalnızca içerik değişir: açılış animasyonu tekrar oynamaz,
  // kaydırma konumu ve odaklanmış düğme korunur (kategori seçerken panel zıplamaz).
  const existing = host.querySelector('.panel');
  if (existing && existing.dataset.kind === sh.kind) {
    const bodyEl = existing.querySelector('.panel-body');
    const scroll = bodyEl.scrollTop;
    const focusIndex = [...existing.querySelectorAll('button')].indexOf(document.activeElement);
    existing.querySelector('#sheet-title').textContent = title;
    bodyEl.replaceChildren(...nodes(body));
    const oldFoot = existing.querySelector('.panel-foot');
    const newFoot = footer ? h('div', { class: 'panel-foot' }, footer) : null;
    if (oldFoot && newFoot) oldFoot.replaceWith(newFoot); else if (oldFoot) oldFoot.remove(); else if (newFoot) existing.append(newFoot);
    bodyEl.scrollTop = scroll;
    if (focusIndex >= 0) existing.querySelectorAll('button')[focusIndex]?.focus({ preventScroll: true });
    return;
  }
  host.hidden = false;
  host.replaceChildren(
    h('div', { class: 'scrim', onclick: () => closeSheet() }),
    h('div', { class: 'panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sheet-title', 'data-kind': sh.kind },
      h('div', { class: 'panel-grab', 'aria-hidden': 'true' }),
      h('div', { class: 'panel-head' }, h('h2', { id: 'sheet-title' }, title),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Paneli kapat', onclick: () => closeSheet() }, icon('x'))),
      h('div', { class: 'panel-body' }, body),
      footer && h('div', { class: 'panel-foot' }, footer)));
}

/** Koleksiyon adı formu: hata (boş ad, aynı ad) formun altında gösterilir, panel kapanmaz. */
function nameForm(placeholder, submitLabel, onsubmit, value = '') {
  return h('form', { class: 'name-form', onsubmit: (e) => {
    e.preventDefault();
    try { onsubmit(e.target.name.value); } catch (err) { e.target.querySelector('.err').textContent = err.message; }
  } },
  h('div', { class: 'name-row' },
    h('input', { class: 'field', name: 'name', value, placeholder, maxlength: '40', autocomplete: 'off', enterkeyhint: 'done', 'aria-label': placeholder }),
    h('button', { class: 'btn primary', type: 'submit' }, submitLabel)),
  h('p', { class: 'err', role: 'alert' }));
}

function sortList(value, onpick) {
  const home = S.selected.size === 0 && !S.freeText.trim();
  // Radyo grubu klavye düzeni: grubun içine tek Tab durağı; ok, Home ve End ile gezinme; Enter/Boşluk ile seçme.
  const list = h('div', { class: 'radio-list', role: 'radiogroup', 'aria-label': 'Sıralama', onkeydown: (e) => {
    const items = [...list.querySelectorAll('[role=radio]')];
    const i = items.indexOf(document.activeElement);
    const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault();
    const j = (to + items.length) % items.length;
    items.forEach((b, k) => { b.tabIndex = k === j ? 0 : -1; });
    items[j].focus();
  } },
  SORTS.map((s) => h('button', { type: 'button', role: 'radio', 'aria-checked': s.id === value ? 'true' : 'false', tabindex: s.id === value ? '0' : '-1',
    onclick: () => onpick(s.id) }, home && s.id === 'relevance' ? 'Önerilen' : s.title, s.id === value && icon('check'))));
  return list;
}

// ---------------------------------------------------------------- oynatıcı

let playerOpener = null;

async function openPlayer(video, opener = null) {
  if (!ui.player) pushLayer('player');
  playerOpener = opener;
  const sources = [video].concat(S.alternates.get(video.id) || []);
  ui.player = { video, sources, current: video, status: 'loading', source: null, error: null, guarded: true, variant: 0 };
  renderPlayer();
  syncInert();
  $('player').querySelector('[data-close]')?.focus();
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
    if (ui.offline) throw new Error('İnternet bağlantısı yok. Bağlantı gelince “Tekrar dene”ye dokun.');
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
  if (p.status === 'loading') {
    return h('div', { class: 'frame center', role: 'status' }, h('span', { class: 'spinner' }), h('p', {}, 'Video hazırlanıyor…'));
  }
  if (p.status === 'failed') {
    const others = p.sources.filter((s) => s !== p.current);
    return h('div', { class: 'frame center failed', role: 'alert' },
      icon('alert'), h('p', {}, `Oynatılamadı: ${p.error}`),
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn sm primary', type: 'button', onclick: () => loadPlayback() }, icon('refresh'), 'Tekrar dene'),
        others.map((s) => h('button', { class: 'btn sm', type: 'button', onclick: () => { p.current = s; loadPlayback(); } }, `${providerName(s.providerID)} kaynağını dene`))));
  }
  if (p.source.videos) {
    const variant = p.source.videos[p.variant];
    let lastSave = 0;
    const el = h('video', { src: variant.url, controls: true, playsinline: true, autoplay: true, preload: 'auto',
      referrerpolicy: 'no-referrer', onerror: () => onVideoError(p),
      ontimeupdate: () => { if (Date.now() - lastSave > 5000) { lastSave = Date.now(); saveProgressOf(p); } },
      onpause: () => saveProgressOf(p) });
    const start = p.seekTo || p.resumeAt;
    el.addEventListener('loadedmetadata', () => {
      if (start > 0) el.currentTime = start;
      el.playbackRate = el.defaultPlaybackRate = p.rate || 1;   // kalite değişse de hız korunur
    }, { once: true });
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
    out.push(videoControls(p));
    if (p.source.videos.length > 1) {
      out.push(h('div', { class: 'option-group' }, h('h3', {}, 'Kalite'),
        h('div', { class: 'wrap-chips', role: 'group', 'aria-label': 'Kalite' }, p.source.videos.map((v, i) => chip(v.label, i === p.variant, () => {
          if (i === p.variant) return;
          const video = $('player').querySelector('video');
          p.seekTo = video ? video.currentTime : 0;
          p.resumeAt = 0;
          p.variant = i;
          p.note = null;
          renderPlayer();
        }, 'quality-opt')))));
    }
    out.push(h('p', { class: 'info-line' }, icon('shield'), h('span', {}, 'Video telefonun kendi oynatıcısında açılıyor; site açılmaz, reklam yok.',
      p.source.fallback ? [' ', h('button', { class: 'link', type: 'button', onclick: () => { p.source = { embed: p.source.fallback }; p.note = null; renderPlayer(); } }, 'Açılmıyorsa sitenin oynatıcısıyla aç')] : null)));
  } else {
    out.push(h('p', { class: 'info-line' }, icon('shield'), h('span', {},
      p.guarded
        ? 'Kaliteyi oynatıcıdaki ⚙ menüsünden seç. Site açılmaz; çıkış linkleri ve açılır pencereler engelli. '
        : 'Gevşek mod (bu site için hatırlanır): oynatıcı açılır pencere açabilir, ama uygulamayı siteye götüremez. ',
      p.guarded
        ? h('button', { class: 'link', type: 'button', onclick: () => setGuarded(p, false) }, 'Video açılmadıysa gevşek modu dene')
        : h('button', { class: 'link', type: 'button', onclick: () => setGuarded(p, true) }, 'Korumalı moda dön'))));
  }
  return out;
}

const RATES = [1, 1.25, 1.5, 2];
const pipSupported = () => document.pictureInPictureEnabled === true || typeof HTMLVideoElement.prototype.webkitSetPresentationMode === 'function';

/** Doğrudan oynatma denetimleri: 10 saniye geri/ileri, oynatma hızı, resim içinde resim. */
function videoControls(p) {
  const video = () => $('player')?.querySelector('video');
  const seek = (d) => { const el = video(); if (el) el.currentTime = Math.max(0, Math.min(Number.isFinite(el.duration) ? el.duration : Infinity, el.currentTime + d)); };
  const rate = p.rate || 1;
  const rateText = `${String(rate).replace('.', ',')}×`;
  return h('div', { class: 'controls-row', role: 'group', 'aria-label': 'Oynatma denetimleri' },
    h('button', { class: 'btn sm', type: 'button', 'aria-label': '10 saniye geri', onclick: () => seek(-10) }, '−10 sn'),
    h('button', { class: 'btn sm', type: 'button', 'aria-label': '10 saniye ileri', onclick: () => seek(10) }, '+10 sn'),
    h('button', { class: 'btn sm', type: 'button', 'aria-label': `Oynatma hızı ${rateText}, değiştir`, onclick: () => {
      p.rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
      const el = video();
      if (el) el.playbackRate = el.defaultPlaybackRate = p.rate;
      renderPlayer();
    } }, rateText),
    pipSupported() && h('button', { class: 'btn sm', type: 'button', onclick: async () => {
      const el = video();
      if (!el) return;
      try {
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else if (el.requestPictureInPicture) await el.requestPictureInPicture();
        else el.webkitSetPresentationMode(el.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture');
      } catch { toast('Resim içinde resim şu an açılamadı.', { kind: 'warn' }); }
    } }, 'Resim içinde resim'));
}

function renderPlayer() {
  const host = $('player');
  const p = ui.player;
  if (!p) { host.hidden = true; host.replaceChildren(); return; }
  const v = p.current;
  const meta = [];
  if (v.views > 0) meta.push(h('span', {}, icon('eye'), `${compact(v.views)} izlenme`));
  if (v.rating > 0) meta.push(h('span', {}, icon('thumb'), `%${Math.round(v.rating)}`));
  if (v.durationSec > 0) meta.push(h('span', {}, icon('clock'), clock(v.durationSec)));
  if (v.addedAt) meta.push(h('span', {}, icon('calendar'), new Date(v.addedAt).toLocaleDateString('tr-TR')));
  const fav = store.isFavorite(p.video);

  host.hidden = false;
  // Oynatıcı çerçevesi yalnızca gerçekten değiştiğinde yeniden kurulur (favori vb. videoyu baştan başlatmaz).
  const key = [p.status, p.current.id, p.source?.embed || '', p.source?.videos ? p.variant : '', p.guarded, p.error || ''].join('|');
  const oldFrame = host.querySelector('.stage > .frame');
  const frame = oldFrame && oldFrame.dataset.key === key ? oldFrame : playerFrame(p);
  frame.dataset.key = key;
  const favBtn = h('button', { class: 'btn sm fav-btn', type: 'button', 'aria-label': 'Favori', 'aria-pressed': fav ? 'true' : 'false',
    onclick: (e) => {
      const btn = e.currentTarget;
      const added = toggleFavorite(p.video, null);
      btn.setAttribute('aria-pressed', added ? 'true' : 'false');
      btn.replaceChildren(...nodes([icon('heart', added ? 'fill' : ''), added ? 'Favorilerde' : 'Favorilere ekle']));
      btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
    } }, icon('heart', fav ? 'fill' : ''), fav ? 'Favorilerde' : 'Favorilere ekle');

  host.replaceChildren(...nodes([
    h('div', { class: 'player-top' },
      // Görünen ad ile erişilebilir ad aynı ("Geri"); testler data-close ile bulur.
      h('button', { class: 'back', type: 'button', 'data-close': '', title: 'Geri (Esc)', onclick: () => closePlayer() }, icon('back'), 'Geri')),
    h('div', { class: 'player-layout' },
      h('div', { class: 'stage' }, frame),
      h('div', { class: 'details' },
        // Site adı Türkçe büyük harf kuralına girmesin ("XVİDEOS" değil "XVIDEOS")
        h('span', { class: 'kicker' }, h('span', { lang: 'en' }, providerName(v.providerID)), p.sources.length > 1 ? ` · ${p.sources.length} kaynak` : ''),
        h('h1', {}, v.title),
        meta.length ? h('div', { class: 'meta-row' }, meta) : null,
        h('div', { class: 'actions-row' }, favBtn, collectButton(p.video)),
        playerOptions(p),
        p.sources.length > 1 && h('div', { class: 'option-group' }, h('h3', {}, `Kaynak · ${p.sources.length} sitede var`),
          h('div', { class: 'wrap-chips', role: 'group', 'aria-label': 'Kaynak' },
            p.sources.map((s) => chip(providerName(s.providerID), s === p.current, () => { if (s !== p.current) { saveProgressOf(p); p.current = s; loadPlayback(); } }, 'source-opt')))),
        (v.tags || []).length > 0 && h('div', { class: 'tags' }, v.tags.slice(0, 25).map((t) => h('span', {}, t)))))]));
}

function collectButton(v) {
  const n = store.collections.filter((c) => c.videos.some((x) => x.id === v.id)).length;
  return h('button', { class: `btn sm collect-btn ${n ? 'on' : ''}`, type: 'button', 'aria-haspopup': 'dialog',
    onclick: () => openSheet('collect', { video: v }) }, icon('folder', n ? 'fill' : ''), n ? `Koleksiyonda · ${n}` : 'Koleksiyona ekle');
}

function closePlayer(fromHistory = false) {
  const p = ui.player;
  if (!p) return;
  if (fromHistory !== true) dropLayer('player');
  saveProgressOf(p);
  ui.player = null;
  renderPlayer();
  syncInert();
  // Keşfet'te yalnızca açılan videonun kartı (ilerleme, favori) güncellenir; diğer kapaklar
  // yeniden yüklenmez. Favoriler ve Geçmiş'te liste değişmiş olabileceği için baştan kurulur.
  if (ui.view === 'browse' && p) {
    for (const el of document.querySelectorAll('.card[data-id]')) if (el.dataset.id === p.video.id) el.replaceWith(card(p.video));
    renderTop();
  } else redrawGrid();
  // Odağı videoyu açan karta geri ver.
  const target = p && [...document.querySelectorAll('.card[data-id]')].find((el) => el.dataset.id === p.video.id)?.querySelector('.card-open');
  target?.focus({ preventScroll: true });
  playerOpener = null;
}

addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (ui.sheet) closeSheet();
  else if (ui.player) closePlayer();
});

// ---------------------------------------------------------------- çevrimdışı mod
// Uygulama kabuğu service worker önbelleğinden açılır. Favorilerdeki ve koleksiyonlardaki videoların
// kapakları ayrıca önbelleğe alınır (sw.js, "kapaklar" iletisi): internet yokken de görünürler.

let coversKey = null, coversTimer = 0;
function syncSavedCovers() {
  clearTimeout(coversTimer);
  coversTimer = setTimeout(() => {
    const sw = navigator.serviceWorker?.controller;
    if (!sw || ui.offline || ui.relayStatus !== 'bağlı') return;
    const urls = store.savedVideos.map((v) => v.thumbnail && net.imageProxyURL(v.thumbnail))
      .filter((u) => u && new URL(u).origin === location.origin);
    const key = urls.join('\n');
    if (key === coversKey) return;
    coversKey = key;
    sw.postMessage({ type: 'kapaklar', urls });
  }, 1500);
}

async function setOffline(offline) {
  if (ui.offline === offline) return;
  ui.offline = offline;
  if (!$('main')) return;
  if (offline) {
    toast('İnternet bağlantısı yok. Kayıtlı videoların görünmeye devam eder.', { kind: 'warn', ms: 5000 });
    redrawGrid();
    return;
  }
  toast('Bağlantı geri geldi');
  redrawGrid();
  await detectRelay();
  // Çevrimdışıyken sonuç gelmediyse (ya da kaynaklar bağlantı hatası verdiyse) arama yenilenir.
  if (!S.videos.length || Object.keys(S.failures).length) browser.refresh();
  else renderMain();
}
addEventListener('online', () => setOffline(false));
addEventListener('offline', () => setOffline(true));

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
  $('app').replaceChildren(
    h('header', { id: 'top', class: 'topbar' }),
    h('main', { id: 'main', tabindex: '-1' }),
    h('section', { id: 'player', class: 'player', hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Oynatıcı' }),
    h('nav', { id: 'tabs', class: 'tabbar', 'aria-label': 'Sekmeler', hidden: true }),
    h('div', { id: 'sheet', hidden: true }),
    h('div', { id: 'toasts', class: 'toasts', 'aria-live': 'polite' }));
  renderMain();
  await detectRelay();
  if (ui.offline) renderMain(); else browser.refresh();
}

addEventListener('pagehide', () => saveProgressOf(ui.player));
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener?.('controllerchange', () => { coversKey = null; syncSavedCovers(); });
}
start();
