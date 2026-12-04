#!/usr/bin/env python3
"""Derlenmiş IPA'yı dağıtım klasörüne koyar; sürüm bilgisini (surum.json) ve SideStore/AltStore
kaynağını (kaynak.json) yazar. Dosyalar GitHub'daki (herkese açık) depodan doğrudan indirilir;
sunucu gerekmez.

Kullanım:  python3 -I dagitim/ipa-surum.py <Vitrin.ipa> <dagitim klasörü> [değişiklik notu]
           python3 -I dagitim/ipa-surum.py --kaynak <dagitim klasörü>   (yalnızca kaynak.json'u yeniden yaz)

Çıkış kodu: 0 = IPA değişti ve yazıldı, 3 = aynı IPA zaten yerinde (yazılmadı).
"""
import hashlib
import json
import os
import plistlib
import shutil
import sys
import zipfile
from datetime import datetime, timezone


def info_plist(ipa_path):
    with zipfile.ZipFile(ipa_path) as z:
        names = [n for n in z.namelist() if n.startswith('Payload/') and n.count('/') == 2 and n.endswith('.app/Info.plist')]
        if not names:
            raise SystemExit('IPA içinde Payload/*.app/Info.plist bulunamadı')
        return plistlib.loads(z.read(names[0]))


# Dosyaların indirileceği adres (depo herkese açık; dal adı eğik çizgi içerdiği için refs/heads/ biçimi)
ADRES = os.environ.get('VITRIN_DAGITIM_ADRESI',
                       'https://raw.githubusercontent.com/volkandoyran/gstack-artifacts-volka/refs/heads/'
                       'claude/ios-content-aggregator-jq6lq9/vitrin/dagitim')

ACIKLAMA = ('Yetişkinlere yönelik (18+) video sitelerinin arama sonuçlarını tek listede toplayan kişisel uygulama. '
            'Kategoriler, birlikte arama, sıralama, yinelenen video filtresi ve siteyi açmadan oynatma.')


def kaynak(surum, adres=ADRES):
    """SideStore / AltStore kaynağı (eski ve yeni istemcilerin okuduğu alanlarla)."""
    icon = f'{adres}/icon.png'
    version = {
        'version': surum['version'],
        'buildVersion': surum['buildVersion'],
        'date': surum['date'],
        'size': surum['size'],
        'downloadURL': f"{adres}/Vitrin.ipa?b={surum['buildVersion']}",
        'minOSVersion': surum['minOSVersion'],
        'localizedDescription': surum.get('note') or f"Sürüm {surum['version']} ({surum['buildVersion']})",
    }
    return {
        'name': 'Vitrin',
        'identifier': 'app.vitrin.kaynak',
        'subtitle': 'Kişisel uygulama kaynağı',
        'iconURL': icon,
        'tintColor': 'f05a67',
        'apps': [{
            'name': surum.get('name') or 'Vitrin',
            'bundleIdentifier': surum['bundleIdentifier'],
            'developerName': 'Kişisel',
            'subtitle': 'Video toplayıcı (18+)',
            'localizedDescription': ACIKLAMA,
            'iconURL': icon,
            'tintColor': 'f05a67',
            'category': 'entertainment',
            'versions': [version],
            'version': version['version'],
            'versionDate': version['date'],
            'versionDescription': version['localizedDescription'],
            'downloadURL': version['downloadURL'],
            'size': version['size'],
            'appPermissions': {'entitlements': [], 'privacy': {}},
        }],
        'news': [],
    }


def yaz_kaynak(out_dir):
    surum = json.load(open(os.path.join(out_dir, 'surum.json'), encoding='utf-8'))
    with open(os.path.join(out_dir, 'kaynak.json'), 'w', encoding='utf-8') as f:
        json.dump(kaynak(surum), f, ensure_ascii=False, indent=2)
        f.write('\n')


def main():
    if len(sys.argv) == 3 and sys.argv[1] == '--kaynak':
        yaz_kaynak(sys.argv[2])
        return
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    ipa, out_dir = sys.argv[1], sys.argv[2]
    note = sys.argv[3] if len(sys.argv) > 3 else ''
    data = open(ipa, 'rb').read()
    sha = hashlib.sha256(data).hexdigest()

    old_path = os.path.join(out_dir, 'surum.json')
    if os.path.exists(old_path):
        try:
            if json.load(open(old_path, encoding='utf-8')).get('sha256') == sha:
                print('IPA değişmemiş:', sha)
                sys.exit(3)
        except ValueError:
            pass

    info = info_plist(ipa)
    surum = {
        'name': info.get('CFBundleDisplayName') or info.get('CFBundleName') or 'Vitrin',
        'bundleIdentifier': info['CFBundleIdentifier'],
        'version': info.get('CFBundleShortVersionString', '1.0'),
        'buildVersion': str(info.get('CFBundleVersion', '1')),
        'minOSVersion': info.get('MinimumOSVersion', '17.0'),
        'size': len(data),
        'sha256': sha,
        'date': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'note': note,
    }
    os.makedirs(out_dir, exist_ok=True)
    shutil.copyfile(ipa, os.path.join(out_dir, 'Vitrin.ipa'))
    with open(old_path, 'w', encoding='utf-8') as f:
        json.dump(surum, f, ensure_ascii=False, indent=2)
        f.write('\n')
    yaz_kaynak(out_dir)
    print(json.dumps(surum, ensure_ascii=False))


if __name__ == '__main__':
    main()
