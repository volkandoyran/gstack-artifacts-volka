# Vitrin — Geliştirme ve Bağımsız Denetim Raporu

Dal: `claude/ios-content-aggregator-jq6lq9` (ana dala commit/merge yapılmadı).
Satır numaraları bu raporun yazıldığı commit'teki dosyalara göredir.

## 1. Düzeltilen sorunlar

| Dosya:satır | Eski sorun | Yeni çözüm |
|---|---|---|
| `web/relay/worker.js:87` (`guardedFetch`) | `redirect: 'follow'` — ilk adres denetleniyor, yönlendirme hedefi hiç denetlenmiyordu (izinli bir site herhangi bir adrese yönlendirebilirdi) | Yönlendirmeler `redirect: 'manual'` ile tek tek izleniyor; her adımda `checkTarget` yeniden çalışıyor; en fazla 5 yönlendirme; döngü tespiti (508); https→http yalnızca http-only sitelere |
| `web/relay/worker.js:69` (`checkTarget`) | Yalnızca alan adı listesi | Protokol, kullanıcı adı/parola, standart dışı port, IP/yerel ağ/metadata (`isPrivateHost`, satır 56), izin listesi, sitenin https zorunluluğu |
| `web/relay/worker.js:148` (`readLimited`) | POST gövdesi sınırsız okunuyordu | 64 KB sınırı (413) |
| `web/relay/worker.js:128` (`limitedBody`) | Yanıt boyutu sınırsız | /r 8 MB, /img 10 MB; Content-Length ile hemen, akış sırasında sayarak kesilir |
| `web/relay/worker.js:35` (`LIMITS`) | Zaman aşımı yoktu | /r ve /img toplam 15 sn; /v yalnızca başlıklar için 20 sn (video akışı kesilmez); 504 döner, dış istek iptal edilir |
| `web/relay/worker.js:33` (`PROXIED`) | Aracıdan geçen HTML/SVG bu sitenin adresinde betik çalıştırabiliyordu | `Content-Security-Policy: default-src 'none'; sandbox` |
| `web/relay/worker.js:258` (`RASTER`) | `image/*` → SVG (betik taşıyabilir) geçiyordu | Yalnızca raster türler |
| `web/relay/worker.js` /img ve /v | Hata sayfalarının (HTML) gövdesi bu sitenin adresinden sunuluyordu | Hata durumunda gövdesiz yanıt; CORP ile başka siteler gömemez |
| `web/relay/worker.js:185` (`corsHeaders`) | Origin göndermeyen yabancı tarayıcı istekleri geçiyordu | `Sec-Fetch-Site: cross-site/same-site` reddedilir; `Vary: Origin` |
| `web/relay/worker.js:26` (`APP_CSP`) | Uygulama sayfalarında CSP / çerçeveleme koruması yoktu | Sıkı CSP (`script-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`…), `X-Frame-Options: DENY`; IPA sayfasındaki satır içi betik `ipa/ipa.js` dosyasına taşındı |
| `web/relay/worker.js:322` | Range başlığı denetimsiz iletiliyordu | Yalnızca geçerli `bytes=` biçimi |
| `web/tests/relay.test.mjs:10` | Görsel aracısı testi gerçek internete çıkıyordu (`worker.fetch` + gerçek fetch, 200 ya da 502 kabul) | Tüm dış istekler sahte; gerçek `fetch` çağrılırsa test düşer |
| `project.yml:28` | `NSAllowsArbitraryLoadsInWebContent` ve `NSAllowsArbitraryLoadsForMedia` (genel http izni) | Kaldırıldı; canlı tanıyla tüm oynatıcı ve video adreslerinin https olduğu doğrulandı; http adresler `HTTP.secure` (HTTP.swift:49) ve `secureURL` (providers.js:227) ile https'e yükseltiliyor; Doeda istisnası korunuyor |
| `Vitrin/Core/HTTP.swift:82` (`TaskBox`) | Ağ istekleri iptal edilemiyordu (eski arama sürüyordu) | Görev iptali `URLSessionTask.cancel()`'a bağlandı |
| `web/site/core/browse.js:115`, `BrowseModel.swift:130` | Yeni arama eski isteklerin bitmesini bekliyordu | Eski aramanın istekleri iptal ediliyor (AbortController / Task) |
| `web/site/core/scheduler.js:41`, `SearchRunner.swift` | Tüm işler aynı anda (VEYA + 5 kategori = 35 istek) | Kaynak başına en fazla 2 eşzamanlı istek |
| `browse.js:80`, `BrowseModel.swift:219` | Boş dönen kaynak her sayfada yeniden soruluyordu | Boş sayfa / hata → bırakılır; yalnızca bilinen videolar 2 sayfa üst üste gelirse bırakılır |
| `web/site/core/planner.js:41` | Yinelenenlerde tercih iOS'ta (doğrudan oynatılabilir, çözünürlük, izlenme) ve web'de (çözünürlük, izlenme) farklıydı | İki platformda aynı sıra; WordPress kaynakları iki platformda da doğrudan oynatılabilir sayılıyor |
| `web/site/core/catalog.js:59`, `TagTranslator.swift` | "sarışınlar", "masajda", "blondes" sözlükte bulunmuyordu | Türkçe ek ve İngilizce çoğul temizleme (kök en az 3 harf) |
| `web/site/core/text.js:67`, `Models.swift:200` | "90.0B" gibi belirsiz sayılar | Türkçe: 90 B, 1,2 Mn, 3 Mr |
| `web/site/app.js:591` | Favoriye eklemek oynatıcıyı yeniden kurup videoyu baştan başlatıyordu (eski hata) | Çerçeve yalnızca gerçekten değişince yeniden kuruluyor |
| `web/site/app.js:276` | Kaydırma gözcüsü her çizimde yeni öğe izliyordu (bellek) | Önce bırakılıyor |
| `web/site/core/store.js:7` | Her kart çiziminde favoriler/geçmiş localStorage'dan yeniden ayrıştırılıyordu | Bellekte tutuluyor; başka sekmede değişirse boşaltılıyor |
| `web/site/sw.js` | Yeni dosya önbellek listesinde yoktu (çevrimdışı açılış bozulurdu) | Eklendi; `/img` ve `/v` hiç önbelleğe girmez |

## 2. Güvenlik

- **SSRF / açık yönlendirme:** Her yönlendirme adımı yeniden denetleniyor (yukarıda). Canlı tanı da metadata adresi, port, kimlik bilgili adres ve izinsiz alan adlarının 403 döndüğünü doğruluyor (`vitrin-tani.yml`).
- **Aracıdan XSS:** Aracı yanıtları CSP sandbox ile, SVG'ler ve hata gövdeleri hiç sunulmuyor.
- **Uygulamanın kendisi:** CSP ve çerçeveleme koruması. Sitelerden gelen metinler yalnızca `textContent` ile yazılıyor. `innerHTML` yalnızca uygulamanın sabit SVG simgeleri için kullanılıyor.
- **CORS:** Yalnızca uygulamanın kendi adresi ve `ALLOWED_ORIGINS`. Güvenlik CORS'a dayanmıyor: CORS izni olan bir istek bile izin listesi dışına çıkamıyor (testte doğrulandı).
- **Kaynak tüketimi:** İstek/yanıt boyutu, zaman aşımı, yönlendirme sayısı sınırlı. Reddedilen yanıtların gövdeleri iptal ediliyor.
- **Hata mesajları:** İç ayrıntı (IP, sistem hatası) sızdırmıyor (testte doğrulandı).
- **iOS:** Genel http izni kaldırıldı. Yanıt boyutu sınırı var. İstekler iptal edilebiliyor.

## 3. Performans

- Kaynak başına en fazla 2 eşzamanlı istek; gereksiz tekrar istekler kaldırıldı.
- 5 dakikalık arama önbelleği: kategori açıp kapatınca aynı istek tekrar gitmez. "Yeniden dene" önbelleği boşaltır.
- Eski aramalar iptal ediliyor. Tükenen kaynaklar sonraki sayfalarda sorulmuyor.
- Kaynak başına süre / sonuç / hata ölçümü (web: Kaynaklar düğmesi ve Ayarlar; iOS: Kaynak durumu sayfası).
- Web: localStorage ayrıştırması bellekte tutuluyor. Izgara yalnızca yeni kartları ekliyor. Oynatıcı gereksiz yere yeniden kurulmuyor.

## 4. Tasarım

İki platform aynı renk sistemini (koyu tema, #ff3b6b → #ff7a45 vurgu) ve aynı ekran düzenini kullanıyor:

- **Sekmeler:** Keşfet / Favoriler / **Geçmiş (yeni)** / Ayarlar. Web'de alt sekme çubuğu.
- **Keşfet:** Yapışkan üst çubuk, simgeli arama ve son aramalar, kategori çipleri (seçili sayısıyla), VE/VEYA bölümlü seçici, sıralama.
- **Kartlar:** Kaynak etiketi, HD rozeti, süre, favori, izleme ilerleme çubuğu, Türkçe sayılar.
- **Yükleme:** İskelet kartlar, sayfa sonunda gösterge, "Hepsi bu kadar".
- **Boş ve hata ekranları:** Ne yapılabileceğini söyleyen eylem düğmeleri (kategorileri temizle, aramayı temizle, kaynak durumu, yeniden dene).
- **Oynatıcı:** Kaldığın yerden devam (+ baştan başla), kalite ve kaynak çipleri, bilgi kutuları.
- **Ayarlar (web):** Gruplanmış listeler; ilk bölüm kaynak durumu.
- **Erişilebilirlik:** En az 44 pt dokunma alanları, `aria-pressed` / `aria-current` / `role`, odak çerçevesi, `prefers-reduced-motion`.

## 5. Ek özellikler — değerlendirme

| Özellik | Karar |
|---|---|
| Kaynak sağlık kontrolü | **Eklendi** (arama sırasında ölçülen gerçek veriler; ayrı yoklama isteği yok) |
| Video devam ettirme | **Eklendi** (doğrudan oynatmada; gömülü oynatıcıların konumu okunamaz) |
| Gelişmiş arama geçmişi | **Eklendi** (son 8 arama, yalnızca cihazda) |
| Favori yönetimi | Mevcut favoriler korundu, kalp simgesine geçildi; toplu düzenleme gereksiz görüldü |
| Kaynak bazlı kalite karşılaştırması | **Eklenmedi**: her kart zaten çözünürlüğü gösteriyor; yinelenenlerde en iyi kopya seçiliyor |
| Gelişmiş filtreler (süre vb.) | **Eklenmedi**: sıralama ölçütleri bunu büyük ölçüde karşılıyor; iki platformda ek karmaşıklık |
| Kişiselleştirilebilir arayüz | **Eklenmedi**: gereksiz karmaşıklık |
| Hata ve performans raporlama | Cihaz içinde (kaynak durumu). Dışarıya veri gönderilmiyor (gizlilik) |

## 6. Bağımsız denetim (ikinci geçiş) bulguları

1. **Ayarlar'da kaynak durumu "[object HTMLDivElement]" yazıyordu.** İç içe diziler düzleştirilmiyordu. `nodes()` ile düzeltildi; smoke testi artık ekranda "[object", "false", "undefined", "NaN" arıyor.
2. **Geçmiş ekranı "falsefalsefalse" yazıyordu.** Koşullu parçalar süzülmüyordu. Düzeltildi.
3. **Kaynak durumu yalnızca son sayfayı gösteriyordu** ("0 sonuç · önbellekten"). Artık arama boyunca toplanıyor (iki platform).
4. **Kalite değişince yanlışlıkla "kaldığın yerden devam" notu çıkıyordu.** Ayrı `seekTo` ile düzeltildi.
5. **Favoriye eklemek videoyu baştan başlatıyordu** (önceden de vardı). Düzeltildi; smoke testi çerçevenin korunduğunu denetliyor.
6. **Jet Player `iframe` ve video adresleri https'e yükseltilmiyordu.** ATS sıkılaşınca iOS'ta kırılabilirdi. İki platformda düzeltildi.
7. **Tükenen kaynak kuralı fazla sertti.** Başka sorgunun getirdiği videolar yüzünden geçerli bir sorgu hemen bırakılıyordu. 2 sayfa kuralıyla düzeltildi ve test edildi.
8. **localStorage her kartta yeniden ayrıştırılıyordu** (performans). Bellekte tutuluyor.
9. **Uygulama sayfalarında CSP yoktu.** Eklendi; smoke testi CSP ihlali olmadığını (konsol hatası yok) doğruluyor.
10. **Smoke testi görsel aracısından SVG bekliyordu** (yeni güvenlik kuralı yüzünden düştü). Test PNG'ye çevrildi; kural gevşetilmedi.

## 7. Test sonuçları (bu ortamda, son commit'ten önce)

| Test | Sonuç |
|---|---|
| Web birim + aracı testleri (`node --test`) | **45 başarılı, 0 başarısız** (gerçek ağ yok) |
| Web uçtan uca (Playwright, iPhone boyutu) | **Başarılı** (18+, filtre, yinelenen, iki dilli arama, oynatıcılar, favori, geçmiş, kaynak durumu, CSP ihlali yok, ekranda bozuk metin yok) |
| JavaScript sözdizimi (`node --check`, tüm dosyalar) | **Başarılı** |
| Swift çekirdek testleri (Linux, Docker swift:6.0) | **64 test, 0 hata** (9 canlı test atlandı: `VITRIN_LIVE=1` ister) |
| iOS Xcode derlemesi (GitHub Actions, macOS) | Tasarım commit'inde **simülatör derlemesi başarılı**; simülatör çalıştırma + IPA sonucu Actions'ta |
| Canlı kaynak denemesi (Actions) | **Başarılı** |
| Yayındaki aracı denetimi (Actions, `vitrin-tani.yml`) | Güvenlik denetimleri canlıda **geçti** (izinsiz alan, metadata, port, kimlik bilgisi, yabancı site: 403; CSP var). Türk siteleri zinciri **geçti** (oynatıcı 200, kaynak listesi, video 206). Pornhub/RedTube/Doeda/Doeda One aramaları **geçti**; XVideos/XNXX/Eporner site engeli (bkz. kalan sorunlar) |
| iOS iş akışı (#14, macOS) | **Başarılı**: Xcode derlemesi, simülatör, imzasız IPA → 1.3 (14) yayında |

## 8. Kalan sorunlar (dürüst liste)

- **Canlı denetimde bulunan ve değişikliklerimden önce de var olan sorun:** XVideos, XNXX, Eporner ve
  zaman zaman Pornhub, Cloudflare Worker'lardan gelen istekleri engel sayfasıyla yanıtlıyor
  ("Please visit …", JavaScript yönlendirmesi). Aynı adresler doğrudan istenince çalışıyor.
  Eski aracı geçici bir Worker olarak yüklenip A/B denendi: aynı engel sayfası geliyor; yani bu bir
  gerileme değil (geçici Worker silindi). Etkisi: **yalnızca web sürümünde** XVideos/XNXX araması
  (iOS uygulaması siteleri telefondan doğrudan okur; web'de Eporner da tarayıcıdan doğrudan okunur).
  Uygulama artık bu durumda sessizce "0 sonuç" ya da yanıltıcı "biçim değişmiş" yerine anlaşılır bir
  hata gösteriyor. Kalıcı çözüm (Worker dışı bir aracı ya da tarayıcının doğrudan okuması) sitelerin
  CORS ve engel kurallarına bağlı; bu görevde yapılmadı.
- **iOS bellek sınırı tam değil:** `HTTP.data` yanıt boyutunu indirme bittikten sonra denetliyor. İndirme sırasında kesmek için URLSession delegesi gerekir (Linux testleriyle uyumsuz).
- **DNS rebinding:** İzinli bir alan adı özel bir IP'ye çözülürse Worker bunu kendisi denetleyemez. Cloudflare Workers özel ağlara zaten erişemediği için pratikte risk düşük.
- **Görsel aracısı kötüye kullanımı:** Origin göndermeyen istemciler (curl) `/r` ve `/img`'yi izinli siteler için kullanabilir. İzin listesi bunu yalnızca o sitelerle sınırlıyor; hız sınırı yok (Cloudflare panelinden eklenebilir).
- **Eporner ve Pornhub web'de reklamsız oynamıyor:** Video adresleri isteyen cihaza bağlı. Web'de gömülü oynatıcı kullanılıyor (iOS'ta doğrudan oynuyor).
- **Gömülü oynatıcılarda devam ettirme yok:** Konum okunamıyor.
- **Bu ortamda yapılamayanlar:** iOS arayüzünün gerçek cihazda görsel denetimi (ekran görüntüsü yok). Derleme ve simülatör GitHub Actions'ta (macOS) yapılıyor.
- **Cloudflare otomatik yayını:** `CLOUDFLARE_API_TOKEN` ve `CLOUDFLARE_ACCOUNT_ID` GitHub gizli anahtarları eklenmedikçe yayın elle yapılıyor.

## Not: IPA güncellemeleri

Kullanıcı isteğiyle yeni IPA yayınlanması şimdilik durduruldu (son yayınlanan: 1.3, yapı 15).
iOS derlemesi ve testleri sürüyor. Ayrıntı ve yeniden açma yolu: `NOTLAR.md`.

