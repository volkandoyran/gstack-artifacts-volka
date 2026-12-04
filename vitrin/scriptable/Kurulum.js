// Vitrin kurulumu: Vitrin'i GitHub'dan indirip Scriptable'a "Vitrin" adıyla kaydeder.
const r = new Request('https://raw.githubusercontent.com/volkandoyran/gstack-artifacts-volka/refs/heads/claude/ios-content-aggregator-jq6lq9/vitrin/scriptable/Vitrin.js?t=' + Date.now());
let kod = '';
try { kod = await r.loadString(); } catch (e) { kod = ''; }
const tam = r.response && r.response.statusCode === 200 && kod.trim().endsWith('await calistir();') && kod.includes("const SURUM = '");
let fm = FileManager.local();
try { const ic = FileManager.iCloud(); if (ic.isFileStoredIniCloud(module.filename)) fm = ic; } catch (e) { /* iCloud kapalı */ }
if (tam) fm.writeString(fm.joinPath(fm.documentsDirectory(), 'Vitrin.js'), kod);
const a = new Alert();
a.title = tam ? 'Vitrin kuruldu' : 'İndirilemedi';
a.message = tam ? 'Script listesine dön ve "Vitrin"e dokun. Bu kurulum betiğini silebilirsin.' : 'İnternet bağlantını kontrol edip bu betiği tekrar çalıştır.';
a.addAction('Tamam');
await a.present();
Script.complete();
