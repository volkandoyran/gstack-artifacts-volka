// IPA kurulum sayfası: kaynak adresini ve sürüm bilgisini doldurur (CSP: satır içi betik yok).
const kaynak = new URL('kaynak.json', location.href).href;
document.getElementById('kaynak').textContent = kaynak;
document.getElementById('sidestore').href = 'sidestore://source?url=' + encodeURIComponent(kaynak);
document.getElementById('altstore').href = 'altstore://source?url=' + encodeURIComponent(kaynak);
fetch('surum.json', { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : Promise.reject()))
  .then((s) => {
    const mb = (s.size / 1048576).toFixed(1);
    const tarih = new Date(s.date).toLocaleDateString('tr-TR');
    document.getElementById('surum').textContent = `Sürüm ${s.version} (${s.buildVersion}) · ${mb} MB · ${tarih} · iOS ${s.minOSVersion}+`;
  })
  .catch(() => {
    document.getElementById('surum').textContent = 'Henüz IPA yok';
    document.getElementById('yok').hidden = false;
  });
