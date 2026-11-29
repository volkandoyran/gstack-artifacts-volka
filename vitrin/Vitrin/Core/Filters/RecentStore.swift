import Foundation
import Observation

/// Son izlenen videolar ve kaldıkları yer (yalnızca cihazda). Web: store.js recent ile aynı kurallar.
struct RecentEntry: Codable, Equatable, Sendable {
    var video: Video
    /// saniye
    var position: Int
    /// saniye (0 = bilinmiyor)
    var duration: Int
    var at: Date

    /// 0...1 (süre bilinmiyorsa 0)
    var progress: Double { duration > 0 ? min(1, Double(position) / Double(duration)) : 0 }
}

@MainActor
@Observable
final class RecentStore {
    static let shared = RecentStore(defaults: .standard)
    static let limit = 60

    private(set) var entries: [RecentEntry] = []
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private let storageKey = "recent.v1"

    init(defaults: UserDefaults) {
        self.defaults = defaults
        if let data = defaults.data(forKey: storageKey),
           let list = try? JSONDecoder().decode([RecentEntry].self, from: data) {
            entries = list
        }
    }

    /// Oynatma konumunu kaydeder; video listenin başına geçer.
    func save(_ v: Video, position: Double, duration: Double) {
        let pos = position.isFinite ? max(0, Int(position)) : 0
        let dur = duration.isFinite && duration > 0 ? Int(duration) : v.durationSec
        entries.removeAll { $0.video.id == v.id }
        entries.insert(RecentEntry(video: v, position: pos, duration: max(0, dur), at: Date()), at: 0)
        if entries.count > Self.limit { entries.removeLast(entries.count - Self.limit) }
        persist()
    }

    /// Kaldığı yer (saniye): yalnızca anlamlıysa (10 sn'den sonra, bitmeden 30 sn önce), yoksa 0.
    func resumePosition(for v: Video) -> Int {
        guard let e = entries.first(where: { $0.video.id == v.id }), e.position >= 10 else { return 0 }
        if e.duration > 0, e.position > e.duration - 30 { return 0 }
        return e.position
    }

    func progress(for v: Video) -> Double {
        entries.first { $0.video.id == v.id }?.progress ?? 0
    }

    func clear() {
        entries = []
        persist()
    }

    private func persist() {
        defaults.set(try? JSONEncoder().encode(entries), forKey: storageKey)
    }
}

/// Son aramalar (en yeni başta, büyük/küçük harf duyarsız tekil, en fazla 8). Web: store.js searches.
@MainActor
@Observable
final class SearchHistory {
    static let shared = SearchHistory(defaults: .standard)
    static let limit = 8

    private(set) var items: [String]
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private let storageKey = "searches.v1"

    init(defaults: UserDefaults) {
        self.defaults = defaults
        items = defaults.stringArray(forKey: storageKey) ?? []
    }

    func add(_ text: String) {
        let t = String(text.trimmingCharacters(in: .whitespacesAndNewlines).prefix(80))
        guard !t.isEmpty else { return }
        let tr = Locale(identifier: "tr_TR")
        items.removeAll { $0.lowercased(with: tr) == t.lowercased(with: tr) }
        items.insert(t, at: 0)
        if items.count > Self.limit { items.removeLast(items.count - Self.limit) }
        defaults.set(items, forKey: storageKey)
    }

    func clear() {
        items = []
        defaults.removeObject(forKey: storageKey)
    }
}
