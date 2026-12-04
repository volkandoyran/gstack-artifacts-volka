// Görsel denetim: uygulamayı 6 ekran boyutunda açar, ekran görüntüsü alır ve ölçer.
//   node tests/gorsel.mjs <klasör>            -> ekran görüntüleri + rapor.json
//   node tests/gorsel.mjs <klasör> --sıkı     -> sorun varsa hata koduyla çıkar (CI için)
// Ölçülenler: yatay taşma, 40 px'ten küçük dokunma alanları, ekranda bozuk metin, konsol hataları,
// sayfa dışına taşan öğeler. Sahte veriler kullanılır (tests/fixtures.mjs); gerçek siteye istek gitmez.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, startServer, openApp } from './fixtures.mjs';

const out = process.argv[2] || 'gorsel-cikti';
const strict = process.argv.includes('--sıkı');
const SIZES = [
  { name: '375', width: 375, height: 812, mobile: true },
  { name: '390', width: 390, height: 844, mobile: true },
  { name: '430', width: 430, height: 932, mobile: true },
  { name: '768', width: 768, height: 1024, mobile: true },
  { name: '1024', width: 1024, height: 768, mobile: false },
  { name: '1440', width: 1440, height: 900, mobile: false },
];

/** Sayfada ölçüm: taşma, küçük dokunma alanları, bozuk metin. */
async function measure(page) {
  return page.evaluate(() => {
    const doc = document.scrollingElement;
    const vw = window.innerWidth;
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' && !el.closest('[hidden]') && !el.closest('[inert]') && !el.classList.contains('sr');
    };
    const label = (el) => (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
    // Görünür ekrandaki dokunma hedefleri (kaydırılan şeritlerin dışındakiler hariç)
    const small = [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, [role=button]')]
      .filter(visible)
      .map((el) => {
        // Etiket satırının içindeki anahtar: dokunma alanı satırın tamamıdır
        const target = el.matches('input[type=checkbox]') && el.closest('label') ? el.closest('label') : el;
        const r = target.getBoundingClientRect();
        return { el, r, name: label(el) };
      })
      .filter(({ r }) => r.right > 0 && r.left < vw && (r.width < 40 || r.height < 40))
      .map(({ r, name }) => `${name} (${Math.round(r.width)}×${Math.round(r.height)})`);
    const overflowing = [...document.querySelectorAll('body *')].filter(visible).filter((el) => {
      const r = el.getBoundingClientRect();
      // kaydırma şeritlerinin (overflow-x) içindekiler sayılmaz
      for (let p = el.parentElement; p; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowX)) return false;
      return r.right > vw + 1 || r.left < -1;
    }).slice(0, 5).map((el) => `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 60));
    const text = document.getElementById('app')?.textContent || '';
    return {
      horizontalOverflow: doc.scrollWidth > doc.clientWidth + 1,
      overflowing,
      smallTargets: [...new Set(small)].slice(0, 12),
      junk: /\[object |\bundefined\b|\bNaN\b/.test(text),
    };
  });
}

const browser = await chromium.launch();
const server = await startServer({ withRelay: true });
const base = `http://127.0.0.1:${server.address().port}`;
const report = {};
let problems = 0;
await mkdir(out, { recursive: true });

try {
  for (const size of SIZES) {
    const { context, page, problems: consoleProblems } = await openApp(browser, base, size);
    const r = report[size.name] = { screens: {} };
    const snap = async (screen) => {
      await page.waitForTimeout(500);   // giriş animasyonları bitsin
      await page.screenshot({ path: path.join(out, `${size.name}-${screen}.png`) });
      r.screens[screen] = await measure(page);
    };
    await page.click('.gate .btn.primary');
    await page.waitForFunction(() => document.querySelectorAll('#grid .card').length >= 6 && !document.querySelector('.loading'));
    await snap('1-ana');

    // Filtre paneli (yeni tasarımda var; eskisinde yoksa atlanır)
    const filterBtn = await page.$('[aria-label^="Filtreler"]');
    if (filterBtn) {
      await filterBtn.click();
      await page.waitForSelector('#sheet .panel');
      await snap('2-filtreler');
      await page.keyboard.press('Escape');
      await page.waitForSelector('#sheet .panel', { state: 'detached' });
    }

    await page.click('#grid .card:has-text("Sahil Boyunca")');
    await page.waitForSelector('#player iframe');
    await snap('3-oynatici');
    await page.click('#player [data-close]');

    // Favoriler dolu görünsün: iki karta kalp ile ekle (bildirim ve düğme durumu da denetlenir)
    for (const t of ['Dağ evinde', 'Havuz Başında']) await page.click(`#grid .card:has-text("${t}") .fav-toggle`);   // zorla değil: bildirim kapanınca tıklanır
    await page.click('[aria-label="Favoriler"]');
    await page.waitForFunction(() => document.querySelectorAll('#grid .card').length >= 2);
    await snap('4-favoriler');
    await page.click('[aria-label="Ayarlar"]');
    await page.waitForSelector('#settings');
    await snap('5-ayarlar');
    await page.screenshot({ path: path.join(out, `${size.name}-5-ayarlar-tam.png`), fullPage: true });

    r.console = consoleProblems;
    for (const [screen, m] of Object.entries(r.screens)) {
      const bad = m.horizontalOverflow || m.overflowing.length || m.junk || m.smallTargets.length;
      if (bad) problems++;
      console.log(`${size.name.padStart(4)} ${screen.padEnd(12)} taşma:${m.horizontalOverflow ? 'VAR' : 'yok'} dışarı:${m.overflowing.length} küçük-hedef:${m.smallTargets.length} bozuk-metin:${m.junk ? 'VAR' : 'yok'}`
        + (m.smallTargets.length ? `\n       küçük: ${m.smallTargets.join(' | ')}` : '')
        + (m.overflowing.length ? `\n       dışarı: ${m.overflowing.join(' | ')}` : ''));
    }
    if (consoleProblems.length) { problems++; console.log(`${size.name} konsol: ${consoleProblems.join(' | ')}`); }
    await context.close();
  }
} finally {
  await writeFile(path.join(out, 'rapor.json'), JSON.stringify(report, null, 2));
  await browser.close();
  server.close();
}
console.log(problems ? `\n${problems} ekranda sorun var.` : '\nGörsel denetim: sorun yok.');
process.exit(strict && problems ? 1 : 0);
