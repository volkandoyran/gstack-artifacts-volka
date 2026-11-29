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
