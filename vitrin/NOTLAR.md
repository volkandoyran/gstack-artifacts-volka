# Vitrin — notlar

## IPA güncellemeleri şimdilik durduruldu (29.11.2026)

Kullanıcı isteğiyle yeni IPA yayınlanmıyor.

- Sitede kalan son IPA: **1.3 (yapı 15)** — https://vitrin.vitrin-web.workers.dev/ipa/
- iOS kodundaki değişiklikler GitHub Actions'ta **derlenmeye ve test edilmeye devam ediyor**
  (Xcode derlemesi + simülatör). Yalnızca yeni IPA siteye konmuyor ve depoya yazılmıyor.
- Bu süre boyunca iOS'taki değişiklikler telefondaki uygulamaya **gelmez**; web sürümü
  (profil ile kurulan) her yayında güncellenir.

**Yeniden açmak için** (ikisinden biri):
1. GitHub > depo > Settings > Secrets and variables > Actions > Variables >
   `IPA_YAYINLA` adında değişken oluştur, değeri `acik`.
2. Ya da Claude'a "IPA güncellemeyi aç" de.

Açıldıktan sonraki ilk iOS derlemesi yeni IPA'yı otomatik yayınlar; yapı numarası
iş akışı numarasıyla artar, SideStore/AltStore güncelleme olarak görür.
