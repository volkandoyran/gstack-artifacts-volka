import XCTest
@testable import VitrinCore
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

private actor Gauge {
    var running: [String: Int] = [:]
    var peak: [String: Int] = [:]
    var calls: [String: Int] = [:]
    func enter(_ id: String) {
        running[id, default: 0] += 1
        calls[id, default: 0] += 1
        peak[id] = max(peak[id] ?? 0, running[id]!)
    }
    func leave(_ id: String) { running[id, default: 0] -= 1 }
}

private struct FakeProvider: ContentProvider {
    let id: String
    var displayName: String { id.uppercased() }
    let gauge: Gauge
    var fails = false

    func search(_ query: SearchQuery) async throws -> [Video] {
        await gauge.enter(id)
        try? await Task.sleep(nanoseconds: 5_000_000)
        await gauge.leave(id)
        if fails { throw URLError(.cannotConnectToHost) }
        return [Video(providerID: id, remoteID: query.terms.joined(), title: "x", durationSec: 0, views: 0, tags: [], maxHeight: nil)]
    }
}

final class SearchRunnerTests: XCTestCase {

    private func jobs(_ provider: any ContentProvider, count: Int, page: Int = 1) -> [SearchJob] {
        (0..<count).map { SearchJob(provider: provider, query: SearchQuery(terms: ["t\($0)"], sort: .relevance, page: page)) }
    }

    func testPerProviderConcurrencyIsLimitedAndFailuresAreIsolated() async {
        let gauge = Gauge()
        let all = jobs(FakeProvider(id: "a", gauge: gauge), count: 5) + jobs(FakeProvider(id: "b", gauge: gauge), count: 5)
            + jobs(FakeProvider(id: "bozuk", gauge: gauge, fails: true), count: 1)
        let results = await SearchRunner.run(all, cache: nil)
        let peak = await gauge.peak
        XCTAssertEqual(peak["a"], 2)
        XCTAssertEqual(peak["b"], 2)
        XCTAssertEqual(results.filter { $0.videos.count == 1 }.count, 10)
        XCTAssertNotNil(results[10].error, "bozuk kaynağın hatası ayrı raporlanır")
        XCTAssertFalse(results[10].cancelled)
    }

    func testCacheAvoidsRepeatQueriesUntilExpiry() async {
        let gauge = Gauge()
        let clock = MutableClock()
        let cache = SearchCache(ttl: 60, maxEntries: 10, now: { clock.now })
        let job = jobs(FakeProvider(id: "a", gauge: gauge), count: 1)
        _ = await SearchRunner.run(job, cache: cache)
        let again = await SearchRunner.run(job, cache: cache)
        var calls = await gauge.calls["a"]
        XCTAssertEqual(calls, 1)
        XCTAssertTrue(again[0].cached)
        clock.advance(61)
        _ = await SearchRunner.run(job, cache: cache)
        calls = await gauge.calls["a"]
        XCTAssertEqual(calls, 2)

        let failing = jobs(FakeProvider(id: "f", gauge: gauge, fails: true), count: 1)
        _ = await SearchRunner.run(failing, cache: cache)
        XCTAssertNil(cache.get(SearchRunner.cacheKey(failing[0])), "hatalar önbelleğe girmez")
        XCTAssertNotEqual(SearchRunner.cacheKey(job[0]), SearchRunner.cacheKey(jobs(FakeProvider(id: "a", gauge: gauge), count: 1, page: 2)[0]))
    }

    func testCancelledRunDoesNotStartRemainingJobs() async {
        let gauge = Gauge()
        let task = Task { () -> [JobResult] in
            withUnsafeCurrentTask { $0?.cancel() }
            return await SearchRunner.run(jobs(FakeProvider(id: "a", gauge: gauge), count: 4), cache: nil)
        }
        let results = await task.value
        XCTAssertTrue(results.allSatisfy(\.cancelled))
        let calls = await gauge.calls["a"]
        XCTAssertNil(calls, "iptal edilen aramada hiçbir istek başlamamalı")
    }

    func testHTTPRequestIsCancelledWithTask() async {
        let task = Task { () -> Error? in
            withUnsafeCurrentTask { $0?.cancel() }
            do { _ = try await HTTP.data(URL(string: "https://example.invalid/")!); return nil } catch { return error }
        }
        let error = await task.value
        XCTAssertTrue(error is CancellationError, "beklenen CancellationError, gelen: \(String(describing: error))")
    }

    func testInsecureURLsAreUpgradedExceptHTTPOnlySites() {
        XCTAssertEqual(HTTP.secure(URL(string: "http://player.example/e/1")!).absoluteString, "https://player.example/e/1")
        XCTAssertEqual(HTTP.secure(URL(string: "http://www.doeda.com/x")!).absoluteString, "http://www.doeda.com/x")
        XCTAssertEqual(HTTP.secure(URL(string: "http://img.customcdn.org/a.jpg")!).absoluteString, "http://img.customcdn.org/a.jpg")
        XCTAssertEqual(HTTP.secure(URL(string: "https://a.example/")!).absoluteString, "https://a.example/")

        let page = URL(string: "https://site.example/p")!
        guard case let .iframe(u)? = WordPressProvider.findPlayer(html: #"<iframe src="http://cdn.player.example/e/9"></iframe>"#, pageURL: page) else {
            return XCTFail("çerçeve bulunamadı")
        }
        XCTAssertEqual(u.absoluteString, "https://cdn.player.example/e/9")
    }

    func testStemmingFindsInflectedTurkishAndEnglishPlurals() {
        XCTAssertEqual(TagTranslator.bilingual("sarışınlar"), BilingualTerms(en: ["blonde"], tr: ["sarışın"]))
        XCTAssertEqual(TagTranslator.bilingual("olgun kadınlar masajda"),
                       BilingualTerms(en: ["milf", "kadınlar", "massage"], tr: ["olgun", "kadınlar", "masaj"]))
        XCTAssertEqual(TagTranslator.bilingual("Türkler"), BilingualTerms(en: ["turkish"], tr: ["türk"]))
        XCTAssertEqual(TagTranslator.bilingual("blondes beaches"), BilingualTerms(en: ["blondes", "beaches"], tr: ["sarışın", "plaj"]))
        XCTAssertEqual(TagTranslator.bilingual("ana dana"), BilingualTerms(en: ["ana", "dana"], tr: ["ana", "dana"]))
    }

    func testPreferOrderMatchesWeb() {
        // iOS'ta tüm yerleşik kaynaklar doğrudan oynatılabilir; o durumda çözünürlük, sonra izlenme belirler.
        let a = Video(providerID: "pornhub", remoteID: "1", title: "x", durationSec: 0, views: 9, tags: [], maxHeight: 1080)
        let b = Video(providerID: "xvideos", remoteID: "1", title: "x", durationSec: 0, views: 1, tags: [], maxHeight: 720)
        XCTAssertTrue(SearchPlanner.prefer(a, over: b))
        XCTAssertTrue(ProviderRegistry.builtIn.allSatisfy(\.nativeQuality))
    }
}

private final class MutableClock: @unchecked Sendable {
    private let lock = NSLock()
    private var value = Date(timeIntervalSince1970: 0)
    var now: Date { lock.lock(); defer { lock.unlock() }; return value }
    func advance(_ s: TimeInterval) { lock.lock(); value += s; lock.unlock() }
}

final class RecentAndSearchHistoryTests: XCTestCase {
    func testCompactNumbersAreTurkish() {
        XCTAssertEqual(Fmt.compact(800), "800")
        XCTAssertEqual(Fmt.compact(1_500), "1,5 B")
        XCTAssertEqual(Fmt.compact(90_000), "90 B")
        XCTAssertEqual(Fmt.compact(123_456), "123 B")
        XCTAssertEqual(Fmt.compact(1_200_000), "1,2 Mn")
        XCTAssertEqual(Fmt.compact(3_000_000_000), "3 Mr")
    }

    func testResumePositionAndHistory() async {
        let suite = "vitrin.tests.\(UUID().uuidString)"
        await MainActor.run {
            guard let defaults = UserDefaults(suiteName: suite) else { return XCTFail("UserDefaults açılamadı") }
            defer { defaults.removePersistentDomain(forName: suite) }
            let a = Video(providerID: "xvideos", remoteID: "1", title: "A", durationSec: 600)
            let b = Video(providerID: "xnxx", remoteID: "2", title: "B", durationSec: 0)
            let store = RecentStore(defaults: defaults)
            store.save(a, position: 5, duration: 600)
            XCTAssertEqual(store.resumePosition(for: a), 0, "ilk 10 sn kaldığı yer sayılmaz")
            store.save(a, position: 125.7, duration: 600)
            XCTAssertEqual(store.resumePosition(for: a), 125)
            XCTAssertEqual(store.progress(for: a), 125.0 / 600, accuracy: 0.001)
            store.save(b, position: 40, duration: .nan)
            XCTAssertEqual(store.entries.map(\.video.id), ["xnxx:2", "xvideos:1"], "en son izlenen başta, tekil")
            XCTAssertEqual(store.resumePosition(for: b), 40, "süre bilinmese de kaldığı yer")
            store.save(a, position: 590, duration: 600)
            XCTAssertEqual(store.resumePosition(for: a), 0, "bitmek üzereyse baştan")
            XCTAssertEqual(RecentStore(defaults: defaults).entries.count, 2, "kalıcı")
            for i in 0..<70 { store.save(Video(providerID: "x", remoteID: "\(i)", title: "t"), position: 0, duration: 0) }
            XCTAssertEqual(store.entries.count, RecentStore.limit)
            store.clear()
            XCTAssertTrue(RecentStore(defaults: defaults).entries.isEmpty)

            let searches = SearchHistory(defaults: defaults)
            for t in ["ofis", "  ", "Masaj", "OFİS", "a", "b", "c", "d", "e", "f", "g"] { searches.add(t) }
            XCTAssertEqual(searches.items.count, SearchHistory.limit)
            XCTAssertEqual(searches.items.first, "g")
            XCTAssertEqual(searches.items.filter { $0.lowercased(with: Locale(identifier: "tr_TR")) == "ofis" }.count, 1)
            searches.clear()
            XCTAssertTrue(SearchHistory(defaults: defaults).items.isEmpty)
        }
    }
}
