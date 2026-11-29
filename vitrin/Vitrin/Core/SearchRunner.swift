import Foundation

/// Bir kaynağın son aramadaki durumu (Ayarlar > Kaynak durumu).
struct SourceStat: Equatable, Sendable {
    var ms: Int
    var count: Int
    var error: String?
    var cached: Bool
    var at: Date
}

/// Tek bir arama işinin sonucu.
struct JobResult: Sendable {
    var videos: [Video]
    var error: String?
    var ms: Int
    var cached: Bool
    var cancelled = false
}

/// Süreli, boyutu sınırlı arama önbelleği: aynı kaynağa aynı sorgu birkaç dakika içinde tekrar gitmez.
final class SearchCache: @unchecked Sendable {
    private let lock = NSLock()
    private var entries: [String: (at: Date, videos: [Video])] = [:]
    private var order: [String] = []
    let ttl: TimeInterval
    let maxEntries: Int
    private let now: @Sendable () -> Date

    init(ttl: TimeInterval = 5 * 60, maxEntries: Int = 150, now: @escaping @Sendable () -> Date = { Date() }) {
        self.ttl = ttl; self.maxEntries = maxEntries; self.now = now
    }

    func get(_ key: String) -> [Video]? {
        lock.lock(); defer { lock.unlock() }
        guard let hit = entries[key] else { return nil }
        if now().timeIntervalSince(hit.at) > ttl { entries[key] = nil; order.removeAll { $0 == key }; return nil }
        return hit.videos
    }

    func set(_ key: String, _ videos: [Video]) {
        lock.lock(); defer { lock.unlock() }
        order.removeAll { $0 == key }
        order.append(key)
        entries[key] = (now(), videos)
        while order.count > maxEntries { entries[order.removeFirst()] = nil }
    }

    func clear() {
        lock.lock(); defer { lock.unlock() }
        entries = [:]; order = []
    }
}

/// Arama işlerinin yürütülmesi (web: scheduler.js ile aynı kurallar):
/// kaynak başına en fazla `perProvider` eşzamanlı istek, önbellek, kaynak başına ölçüm.
/// Bir kaynağın hatası diğerlerini durdurmaz; görev iptal edilirse ağ istekleri de iptal edilir.
enum SearchRunner {
    static let perProvider = 2

    static func jobKey(_ job: SearchJob) -> String {
        "\(job.provider.id)|\(job.query.terms.joined(separator: " "))"
    }

    static func cacheKey(_ job: SearchJob) -> String {
        "\(jobKey(job))|\(job.query.sort.rawValue)|\(job.query.page)"
    }

    static func run(_ jobs: [SearchJob], cache: SearchCache?, perProvider: Int = perProvider) async -> [JobResult] {
        var results = [JobResult?](repeating: nil, count: jobs.count)
        var queues: [String: [Int]] = [:]
        var order: [String] = []
        for (i, job) in jobs.enumerated() {
            if let hit = cache?.get(cacheKey(job)) {
                results[i] = JobResult(videos: hit, error: nil, ms: 0, cached: true)
                continue
            }
            if queues[job.provider.id] == nil { order.append(job.provider.id) }
            queues[job.provider.id, default: []].append(i)
        }

        await withTaskGroup(of: [(Int, JobResult)].self) { group in
            for id in order {
                let indices = queues[id] ?? []
                let lanes = min(max(1, perProvider), indices.count)
                for lane in 0..<lanes {
                    let mine = stride(from: lane, to: indices.count, by: lanes).map { indices[$0] }
                    group.addTask {
                        var out: [(Int, JobResult)] = []
                        for i in mine {
                            if Task.isCancelled {
                                out.append((i, JobResult(videos: [], error: nil, ms: 0, cached: false, cancelled: true)))
                                continue
                            }
                            let start = Date()
                            let elapsed = { Int(Date().timeIntervalSince(start) * 1000) }
                            do {
                                let videos = try await jobs[i].provider.search(jobs[i].query)
                                out.append((i, JobResult(videos: videos, error: nil, ms: elapsed(), cached: false)))
                            } catch {
                                let cancelled = Task.isCancelled || error is CancellationError
                                out.append((i, JobResult(videos: [], error: cancelled ? nil : HTTP.describe(error),
                                                         ms: elapsed(), cached: false, cancelled: cancelled)))
                            }
                        }
                        return out
                    }
                }
            }
            for await chunk in group {
                for (i, r) in chunk { results[i] = r }
            }
        }

        for (i, r) in results.enumerated() {
            if let r, !r.cached, !r.cancelled, r.error == nil { cache?.set(cacheKey(jobs[i]), r.videos) }
        }
        return results.map { $0 ?? JobResult(videos: [], error: nil, ms: 0, cached: false, cancelled: true) }
    }
}
