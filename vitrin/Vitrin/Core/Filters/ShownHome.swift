import Foundation

/// Ana sayfada (arama ve kategori yokken) üstte gösterilen videoların kimlikleri.
/// Bir sonraki açılışta bunlar arkaya alınır; böylece her açılışta en başta başka videolar olur.
/// Web sürümündeki store.shownHome ile aynı kural.
final class ShownHome: @unchecked Sendable {
    static let shared = ShownHome(defaults: .standard)
    /// Her açılışta üstteki bu kadar video "gösterildi" sayılır.
    static let top = 12

    private let defaults: UserDefaults
    private let storageKey = "shownHome.v1"
    private let limit = 300
    private let lock = NSLock()

    init(defaults: UserDefaults) { self.defaults = defaults }

    var ids: [String] {
        lock.lock(); defer { lock.unlock() }
        return defaults.stringArray(forKey: storageKey) ?? []
    }

    func mark(_ newIDs: [String]) {
        lock.lock(); defer { lock.unlock() }
        let fresh = Set(newIDs)
        var list = newIDs + (defaults.stringArray(forKey: storageKey) ?? []).filter { !fresh.contains($0) }
        if list.count > limit { list.removeLast(list.count - limit) }
        defaults.set(list, forKey: storageKey)
    }

    func clear() {
        lock.lock(); defer { lock.unlock() }
        defaults.removeObject(forKey: storageKey)
    }
}
