# Vitrin — notlar

## Durum (05.12.2026)

- **iPhone'da sunucusuz sürüm: Scriptable** (`vitrin/scriptable/`, kurulum: `scriptable/YEREL-IPHONE.md`).
  Web çekirdeği (`web/site/core`) aynen paketlenir: `node vitrin/scriptable/paketle.mjs` → `Vitrin.js`.
  Çekirdek değişince paket yeniden üretilmeli (`web/tests/scriptable.test.mjs` bunu denetler).
  Betik kendini GitHub'dan günceller; yeni sürüm için `uygulama.js`'deki `SURUM` artırılır.

- **Cloudflare'den ayrıldı (05.12.2026):** `vitrin` worker silindi, web sitesi artık yok.
  Diğer Cloudflare projelerine (`ai-game`, `gundem-sitesi`, `ucfiyat`) dokunulmadı.
- **IPA kaldırıldı (05.12.2026):** `vitrin/dagitim/`, `vitrin-ipa.yml` ve IPA yayını silindi.
  Swift kaynağı depoda duruyor; iOS iş akışı yalnızca derleyip simülatörde dener, IPA üretmez.
  (Kullanıcının bilgisayarı yok, iOS 27.2: IPA zaten kurulamıyordu.)
- **Tek kullanılan sürüm: Scriptable** (yukarıda). Sunucu gerekmez.
- **Uygulama şifresi:** ilk açılışta kullanıcı kendisi belirler. Telefonda yalnızca tuzlanmış
  SHA-256 özeti (Keychain) saklanır. Şifre kodda ya da depoda yoktur. Face ID ile de açılabilir.
- **Her zaman süzülenler** (ayardan kapatılamaz): reşit olmayanları çağrıştıran içerik, hayvan,
  çizim/hentai, gay içerik.
