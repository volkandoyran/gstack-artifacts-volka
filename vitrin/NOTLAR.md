# Vitrin — notlar

## Durum (04.12.2026)

- **iPhone'da sunucusuz sürüm: Scriptable** (`vitrin/scriptable/`, kurulum: `scriptable/YEREL-IPHONE.md`).
  Web çekirdeği (`web/site/core`) aynen paketlenir: `node vitrin/scriptable/paketle.mjs` → `Vitrin.js`.
  Çekirdek değişince paket yeniden üretilmeli (`web/tests/scriptable.test.mjs` bunu denetler).
  Betik kendini GitHub'dan günceller; yeni sürüm için `uygulama.js`'deki `SURUM` artırılır.

- **Asıl kullanılan: web sürümü** (Cloudflare, şifreli: `SITE_PASSWORD` gizli değeri). Kullanıcının
  bilgisayarı yok ve iOS 27.2 kullanıyor (TrollStore yok), bu yüzden IPA kurulamıyor; site açık kalıyor.
  Yayın elle yapılır (`npx wrangler deploy`, vitrin/web içinde).
- **iPhone uygulaması** (sunucusuz) hazır bekliyor: şifre, gay filtresi, tazelenen ana sayfa var.
  Bilgisayar ya da Apple geliştirici hesabı olursa aşağıdaki kaynaktan kurulabilir.

- **Kurulum ve güncelleme:** SideStore/AltStore'a şu kaynak eklenir:
  https://raw.githubusercontent.com/volkandoyran/gstack-artifacts-volka/refs/heads/claude/ios-content-aggregator-jq6lq9/vitrin/dagitim/kaynak.json
- **Doğrudan IPA:** aynı klasörde `Vitrin.ipa`.
- iOS kodunda yapılan her değişiklik GitHub Actions'ta derlenir; testler geçerse yeni IPA
  `vitrin/dagitim/` klasörüne otomatik işlenir. Yapı numarası her derlemede artar,
  SideStore/AltStore bunu güncelleme olarak görür.
- Yayını durdurmak için: GitHub > Settings > Secrets and variables > Actions > Variables >
  `IPA_YAYINLA` = `kapali`.
- **Uygulama şifresi:** ilk açılışta kullanıcı kendisi belirler. Telefonda yalnızca tuzlanmış
  SHA-256 özeti (Keychain) saklanır. Şifre kodda ya da depoda yoktur. Face ID ile de açılabilir.
- **Her zaman süzülenler** (ayardan kapatılamaz): reşit olmayanları çağrıştıran içerik, hayvan,
  çizim/hentai, gay içerik.
