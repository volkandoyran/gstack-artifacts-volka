#!/usr/bin/env node
// iPhone (Scriptable) için tek dosya üretir: vitrin/scriptable/Vitrin.js
// Web çekirdeği (vitrin/web/site/core) DEĞİŞTİRİLMEDEN eklenir; her modül kendi kapsamında çalışır
// (adlar çakışmasın diye), dışarıya yalnızca export ettiği adlar çıkar. Böylece telefondaki kaynaklar,
// güvenlik filtreleri ve arama kuralları web sürümüyle birebir aynıdır.
// web/tests/scriptable.test.mjs paketin güncel olduğunu da denetler.
//   node vitrin/scriptable/paketle.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const oku = (y) => readFile(new URL(y, import.meta.url), 'utf8');
// Bağımlılık sırasıyla (her modül yalnızca öncekileri kullanır)
const MODULLER = ['text', 'safety', 'dedupe', 'catalog', 'net', 'providers', 'planner', 'scheduler', 'store', 'browse'];

function modul(ad, kaynak) {
  // net.js'in hata metinleri "aracı (Cloudflare)" der; telefonda aracı yok, metinler aşağıda uyarlanır.
  if (ad === 'net') kaynak = kaynak.replace('export function describeError(', 'export function describeErrorWeb(');
  const adlar = [];
  const govde = kaynak
    .replace(/^import[\s\S]*?from\s+'[^']+';\s*$/gm, '')
    .replace(/^export (const|let|function|async function|class) ([A-Za-z_$][\w$]*)/gm, (_, tur, isim) => { adlar.push(isim); return `${tur} ${isim}`; });
  if (/^\s*export\s/m.test(govde)) throw new Error(`${ad}.js: tanınmayan export biçimi`);
  return { adlar, kod: `// ════ web/site/core/${ad}.js ════\nconst { ${adlar.join(', ')} } = (() => {\n${govde}\nreturn { ${adlar.join(', ')} };\n})();\n` };
}

export async function paketle() {
  const [yardimci, uygulama, ...cekirdek] = await Promise.all([
    oku('./yardimci.js'), oku('./uygulama.js'), ...MODULLER.map((m) => oku(`../web/site/core/${m}.js`)),
  ]);
  const gorulen = new Set();
  const parcalar = MODULLER.map((ad, i) => {
    const m = modul(ad, cekirdek[i]);
    for (const isim of m.adlar) {
      if (gorulen.has(isim)) throw new Error(`Ad çakışması: ${isim} (${ad}.js)`);
      gorulen.add(isim);
    }
    return m.kod;
  });
  return `// Vitrin · iPhone (Scriptable). OTOMATİK ÜRETİLDİ: elle düzenleme, \`node vitrin/scriptable/paketle.mjs\` ile üret.
// Kurulum: vitrin/scriptable/YEREL-IPHONE.md
// icon-color: red; icon-glyph: play-circle;
${yardimci}
${parcalar.join('\n')}
// Hata metinleri: telefonda aracı yok, istekler doğrudan gider.
function describeError(e) {
  if (e instanceof BlockedError) return \`\${e.host} arama sonucu yerine engel sayfası döndürdü. VPN/DNS açıkken ⟳ ile yenile.\`;
  if (e instanceof RelayNeededError) return 'Bu kaynak şu an okunamıyor.';
  if (e instanceof HttpError || e instanceof TimeoutError || e instanceof SyntaxError || (e && e.name === 'AbortError')) return describeErrorWeb(e);
  const mesaj = String((e && e.message) || e || '');
  if (/[çğıöşüÇĞİÖŞÜ]/.test(mesaj)) return mesaj;   // kaynaklardan gelen Türkçe açıklama
  return \`Bağlantı kurulamadı — site engelli olabilir. VPN/DNS açıkken tekrar dene.\${mesaj ? \` (\${mesaj})\` : ''}\`;
}
if (globalThis.__VITRIN_TEST) {
  globalThis.__VITRIN_CEKIRDEK = { URL, URLSearchParams, AbortController, sha256Hex, isGay, isAllowed, describeError, BlockedError };
}

${uygulama}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeFile(new URL('./Vitrin.js', import.meta.url), await paketle());
  console.log('✓ vitrin/scriptable/Vitrin.js üretildi');
}
