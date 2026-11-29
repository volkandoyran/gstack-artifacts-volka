import Foundation

/// Gömülü oynatıcı yerine videonun kendisini (reklamsız) oynatmak için oynatıcı sayfalarından
/// video adreslerini çıkaran yardımcılar.
///
/// Not: Pornhub ve Eporner'ın video adresleri isteği yapan cihazın IP adresine bağlıdır. Bu yüzden
/// bu adresler uygulamanın kendisi tarafından (telefondan) alınmalı; aracı üzerinden alınan adresler
/// telefonda oynamaz. iOS uygulaması tüm istekleri telefondan yaptığı için burada sorun yoktur.
enum DirectPlayback {

    // MARK: Pornhub / RedTube: "mediaDefinitions"

    /// Sayfadaki `"key": [ … ]` dizisini (iç içe köşeli parantezleri ve tırnakları hesaba katarak) çıkarır.
    static func jsonArray(after key: String, in html: String) -> String? {
        guard let keyRange = html.range(of: key),
              let start = html[keyRange.upperBound...].firstIndex(of: "[") else { return nil }
        var depth = 0, inString = false, escaped = false
        var i = start
        while i < html.endIndex {
            let c = html[i]
            if inString {
                if escaped { escaped = false }
                else if c == "\\" { escaped = true }
                else if c == "\"" { inString = false }
            } else if c == "\"" {
                inString = true
            } else if c == "[" {
                depth += 1
            } else if c == "]" {
                depth -= 1
                if depth == 0 { return String(html[start...i]) }
            }
            i = html.index(after: i)
        }
        return nil
    }

    struct MediaDefinition: Decodable {
        let format: String?
        let videoUrl: String?
        let quality: Int?
        let remote: Bool?

        private enum Keys: String, CodingKey { case format, videoUrl, quality, remote }
        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: Keys.self)
            format = try? c.decode(String.self, forKey: .format)
            videoUrl = try? c.decode(String.self, forKey: .videoUrl)
            remote = try? c.decode(Bool.self, forKey: .remote)
            // "quality" bazen "720", bazen 720, bazen [] olarak gelir
            if let s = try? c.decode(String.self, forKey: .quality) { quality = Int(s) }
            else { quality = try? c.decode(Int.self, forKey: .quality) }
        }
    }

    /// Oynatıcı sayfasından: doğrudan oynatılabilecek adresler ve ayrıca istenmesi gereken kalite listeleri.
    static func mediaDefinitions(html: String, base: URL) -> (direct: [StreamVariant], remote: [URL]) {
        guard let raw = jsonArray(after: "\"mediaDefinitions\"", in: html),
              let defs = try? JSONDecoder().decode([MediaDefinition].self, from: Data(raw.utf8)) else { return ([], []) }
        var direct: [StreamVariant] = [], remote: [URL] = []
        for d in defs {
            guard let s = d.videoUrl, !s.isEmpty, let url = URL(string: s, relativeTo: base)?.absoluteURL else { continue }
            let isRemote = d.remote == true || url.path.contains("get_media") || url.path.hasPrefix("/media/")
            if isRemote {
                if d.format == "mp4" { remote.append(url) }
            } else if d.format == "hls" || d.format == "mp4" {
                direct.append(StreamVariant(height: d.quality ?? 0, url: url))
            }
        }
        return (direct, remote)
    }

    /// Kalite listesi yanıtı: `[{"format":"mp4","quality":"720","videoUrl":"…"}, …]`
    static func remoteVariants(_ data: Data) -> [StreamVariant] {
        guard let defs = try? JSONDecoder().decode([MediaDefinition].self, from: data) else { return [] }
        return defs.compactMap { d in
            guard let s = d.videoUrl, let url = URL(string: s), url.scheme == "https" else { return nil }
            return StreamVariant(height: d.quality ?? 0, url: url)
        }
    }

    /// Aynı yükseklikten bir tane bırakır, yüksekten düşüğe sıralar ("Otomatik" en başta).
    static func normalized(_ variants: [StreamVariant]) -> [StreamVariant] {
        var seen = Set<Int>(), out: [StreamVariant] = []
        for v in variants where seen.insert(v.height).inserted { out.append(v) }
        return out.sorted { a, b in
            if a.height == 0 { return true }
            if b.height == 0 { return false }
            return a.height > b.height
        }
    }

    /// Pornhub / RedTube oynatıcı sayfasından oynatılabilir akışlar.
    static func pornhubFamily(embed: URL, referer: String) async -> [StreamVariant] {
        let headers = ["Referer": referer]
        guard let html = try? await HTTP.text(embed, headers: headers) else { return [] }
        let defs = mediaDefinitions(html: html, base: embed)
        var variants: [StreamVariant] = []
        for url in defs.remote {
            if let data = try? await HTTP.data(url, headers: headers) { variants += remoteVariants(data) }
        }
        // Kalite listesi (mp4) varsa onu kullan; yoksa sayfadaki HLS adresleri.
        if variants.isEmpty { variants = defs.direct }
        return normalized(variants)
    }

    // MARK: Eporner

    /// Oynatıcının kaynak isteği için anahtar: 32 haneli hash 4 parçada 36'lık tabana çevrilir.
    static func epornerKey(_ hash: String) -> String? {
        guard hash.count == 32, hash.allSatisfy(\.isHexDigit) else { return nil }
        var out = ""
        var i = hash.startIndex
        while i < hash.endIndex {
            let j = hash.index(i, offsetBy: 8)
            guard let n = UInt64(hash[i..<j], radix: 16) else { return nil }
            out += String(n, radix: 36)
            i = j
        }
        return out
    }

    static func epornerSourcesURL(embedHTML html: String) -> URL? {
        guard let vid = Rx.first(#"EP\.video\.player\.vid\s*=\s*'([0-9A-Za-z]+)'"#, in: html)?[1],
              let hash = Rx.first(#"EP\.video\.player\.hash\s*=\s*'([0-9a-f]{32})'"#, in: html)?[1],
              let key = epornerKey(hash) else { return nil }
        var c = URLComponents(string: "https://www.eporner.com/xhr/video/\(vid)")!
        c.queryItems = [
            .init(name: "hash", value: key), .init(name: "domain", value: "www.eporner.com"),
            .init(name: "fallback", value: "false"), .init(name: "embed", value: "true"),
            .init(name: "supportedFormats", value: "mp4"),
        ]
        return c.url
    }

    /// `{"sources": {"mp4": {"720p HD": {"src": "…", "labelShort": "720p"}, …}}}`
    static func epornerVariants(_ data: Data) -> [StreamVariant] {
        struct Source: Decodable { let src: String?; let labelShort: String? }
        struct Sources: Decodable { let mp4: [String: Source]? }
        struct Response: Decodable { let sources: Sources? }
        guard let r = try? JSONDecoder().decode(Response.self, from: data), let mp4 = r.sources?.mp4 else { return [] }
        let list = mp4.compactMap { label, s -> StreamVariant? in
            guard let src = s.src, let url = URL(string: src), url.scheme == "https" else { return nil }
            let height = Int(Rx.first(#"(\d{3,4})"#, in: s.labelShort ?? label)?[1] ?? "") ?? 0
            return StreamVariant(height: height, url: url)
        }
        return normalized(list)
    }

    static func eporner(embed: URL) async -> [StreamVariant] {
        let headers = ["Referer": "https://www.eporner.com/"]
        guard let html = try? await HTTP.text(embed, headers: headers),
              let api = epornerSourcesURL(embedHTML: html),
              let data = try? await HTTP.data(api, headers: ["Referer": embed.absoluteString, "X-Requested-With": "XMLHttpRequest"])
        else { return [] }
        return epornerVariants(data)
    }
}
