import Foundation
import Observation

struct SearchJob: Sendable {
    let provider: any ContentProvider
    let query: SearchQuery
}

/// Seçimlere göre hangi siteye hangi sorgunun gideceğini belirler (saf fonksiyonlar; test edilebilir).
enum SearchPlanner {
    static func jobs(providers: [any ContentProvider], selected: [AppCategory],
                     free: BilingualTerms, combine: CombineMode, sort: SortOption, page: Int) -> [SearchJob] {
        var jobs: [SearchJob] = []
        for provider in providers {
            let lang = provider.language
            let extra = free.terms(for: lang)
            let terms = selected.map { $0.term(for: lang) }

            let termSets: [[String]]
            if terms.isEmpty {
                termSets = [extra]
            } else if combine == .all {
                termSets = [terms + extra]          // VE: tek sorgu, tüm terimler
            } else {
                termSets = terms.map { [$0] + extra }  // VEYA: her kategori ayrı sorgu
            }
            for set in termSets {
                jobs.append(SearchJob(provider: provider, query: SearchQuery(terms: set, sort: sort, page: page)))
            }
        }
        return jobs
    }

    /// Her kaynaktan sırayla bir video alarak karıştırır (tek sitenin listeyi doldurmaması için).
    static func interleave(_ buckets: [[Video]]) -> [Video] {
        var merged: [Video] = []
        let longest = buckets.map(\.count).max() ?? 0
        for i in 0..<longest {
            for b in buckets where i < b.count { merged.append(b[i]) }
        }
        return merged
    }

    /// Kaynakların kendi sıralamaları farklı olduğu için birleşik listeyi yeniden sıralar.
    static func sort(_ list: inout [Video], by sort: SortOption) {
        switch sort {
        case .relevance: break
        case .newest: list.sort { ($0.addedAt ?? .distantPast) > ($1.addedAt ?? .distantPast) }
        case .mostViewed: list.sort { $0.views > $1.views }
        case .topRated: list.sort { $0.rating > $1.rating }
        case .longest: list.sort { $0.durationSec > $1.durationSec }
        case .shortest:
            // Süresi bilinmeyenler (0) sona
            list.sort { ($0.durationSec == 0 ? Int.max : $0.durationSec) < ($1.durationSec == 0 ? Int.max : $1.durationSec) }
        }
    }

    /// Aynı videonun iki kopyasından hangisi gösterilsin? Doğrudan akış veren (uygulama içi
    /// kalite seçimi olan) kaynak, sonra daha yüksek çözünürlük, sonra daha çok izlenen.
    static func prefer(_ a: Video, over b: Video) -> Bool {
        func score(_ v: Video) -> (Int, Int, Int) {
            (ProviderRegistry.provider(v.providerID)?.nativeQuality == true ? 1 : 0, v.maxHeight ?? 0, v.views)
        }
        return score(a) > score(b)
    }
}

enum FilterSettings {
    static let dedupeKey = "dedupeLevel"
    static let hideWatchedKey = "hideWatched"

    static var dedupeLevel: DedupeLevel {
        DedupeLevel(rawValue: UserDefaults.standard.object(forKey: dedupeKey) as? Int ?? DedupeLevel.normal.rawValue) ?? .normal
    }
    static var hideWatched: Bool { UserDefaults.standard.bool(forKey: hideWatchedKey) }
}

/// Tüm sağlayıcılarda arama yapar; sonuçları birleştirir, süzer ve sıralar.
/// Web sürümündeki createBrowser (browse.js) ile aynı kurallar:
/// - kaynak başına en fazla 2 eşzamanlı istek, kısa süreli önbellek (SearchRunner)
/// - yeni arama başlayınca eski aramanın görevi ve ağ istekleri iptal edilir
/// - yeni sonuç vermeyen ya da hata veren kaynak-sorgu çifti sonraki sayfalarda tekrar sorulmaz
/// - kaynak başına süre / sonuç / hata ölçülür
@MainActor
@Observable
final class BrowseModel {
    var selected: Set<String> = []
    var freeText = ""
    var combine: CombineMode = .all
    var sort: SortOption = .relevance

    private(set) var videos: [Video] = []
    private(set) var failures: [String: String] = [:]
    private(set) var isLoading = false
    /// Yinelenen olduğu için gizlenen video sayısı
    private(set) var hiddenDuplicates = 0
    /// Daha önce izlendiği için gizlenen video sayısı
    private(set) var hiddenWatched = 0
    /// Gösterilen video kimliği -> aynı videonun diğer sitelerdeki kopyaları
    private(set) var alternates: [String: [Video]] = [:]
    /// Yapay zekânın son çevirisi hakkında kısa not
    private(set) var aiNote: String?
    private(set) var aiBusy = false
    /// Kaynak adı -> bu aramadaki durumu (tüm sayfalar boyunca)
    private(set) var sourceStats: [String: SourceStat] = [:]

    private var page = 1
    private(set) var canLoadMore = true
    private var seen = Set<String>()
    private var generation = 0
    private var dedupe = DuplicateFilter()
    private var aiTerms: (text: String, terms: BilingualTerms)?
    private var emptyStreak = 0
    private var exhausted = Set<String>()
    /// İş -> art arda yeni video getirmeyen sayfa sayısı
    private var strikes: [String: Int] = [:]
    private var loadTask: Task<Void, Never>?
    private let cache = SearchCache()
    private static let maxEmptyPages = 3
    // Ana sayfa (arama ve kategori yokken) her açılışta tazelenir:
    // - kaynaklardan "ilgili/popüler" yerine en yeni videolar istenir (popüler listeler günlerce aynı kalır)
    // - karışık sıra her yenilemede farklı bir kaynakla başlar
    // - önceki açılışlarda üstte gösterilen ve izlenen videolar arkaya alınır (silinmez)
    private var rotation = 0
    private var shownBefore = Set<String>()
    private let shown: ShownHome
    private let random: () -> Int

    init(shown: ShownHome = .shared, random: @escaping () -> Int = { Int.random(in: 0..<1_000_000) }) {
        self.shown = shown
        self.random = random
    }

    /// Arama ve kategori yok: önerilen (her açılışta tazelenen) akış.
    var isHome: Bool { selected.isEmpty && freeText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    var visibleCategories: [AppCategory] {
        CategoryCatalog.all
    }

    func toggle(_ c: AppCategory) {
        if selected.contains(c.id) { selected.remove(c.id) } else { selected.insert(c.id) }
    }

    func refresh() {
        loadTask?.cancel()                       // eski aramanın istekleri de iptal edilir
        generation += 1
        page = 1
        videos = []
        seen = []
        failures = [:]
        sourceStats = [:]
        alternates = [:]
        hiddenDuplicates = 0
        hiddenWatched = 0
        canLoadMore = true
        emptyStreak = 0
        exhausted = []
        strikes = [:]
        dedupe = DuplicateFilter(level: FilterSettings.dedupeLevel)
        if aiTerms?.text != freeText { aiNote = nil }
        rotation = random()
        shownBefore = Set(shown.ids)
        let gen = generation
        loadTask = Task { await load(generation: gen) }
    }

    /// Önbelleği boşaltıp baştan arar (Kaynak durumu > Yeniden dene).
    func reload() {
        cache.clear()
        refresh()
    }

    func loadMoreIfNeeded(current v: Video) {
        guard canLoadMore, !isLoading,
              let idx = videos.firstIndex(where: { $0.id == v.id }),
              idx >= videos.count - 6 else { return }
        page += 1
        let gen = generation
        loadTask = Task { await load(generation: gen) }
    }

    /// Arama kutusundaki metni Gemini/GPT (yoksa sözlük) ile etiketlere çevirip arar.
    func expandWithAI() async {
        let text = freeText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, !aiBusy else { return }
        aiBusy = true
        let result = await AITagAssistant().tags(for: text)
        aiBusy = false
        guard text == freeText.trimmingCharacters(in: .whitespacesAndNewlines) else { return }
        aiTerms = (freeText, result.terms)
        let en = result.terms.en.joined(separator: ", "), tr = result.terms.tr.joined(separator: ", ")
        aiNote = "\(result.source): \(en)" + (tr != en && !tr.isEmpty ? " · \(tr)" : "")
        refresh()
    }

    // MARK: - Yükleme

    private func freeTerms() -> BilingualTerms {
        let text = freeText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return BilingualTerms(en: [], tr: []) }
        if let ai = aiTerms, ai.text == freeText { return ai.terms }
        let t = TagTranslator.bilingual(text)
        return BilingualTerms(en: GayFilter.sanitize(AnimatedFilter.sanitize(SafetyFilter.sanitize(t.en))),
                              tr: GayFilter.sanitize(AnimatedFilter.sanitize(SafetyFilter.sanitize(t.tr))))
    }

    private func load(generation gen: Int) async {
        isLoading = true
        defer { if gen == generation { isLoading = false } }

        let home = isHome
        let jobs = SearchPlanner.jobs(
            providers: ProviderRegistry.enabled(),
            selected: CategoryCatalog.all.filter { selected.contains($0.id) },
            // "İlgili" sıralaması aramasız bir anlam taşımaz: ana sayfa en yenilerden beslenir.
            free: freeTerms(), combine: combine, sort: home && sort == .relevance ? .newest : sort, page: page)
            .filter { !exhausted.contains(SearchRunner.jobKey($0)) }

        let results = await SearchRunner.run(jobs, cache: cache)
        guard gen == generation, !Task.isCancelled else { return }   // bu arada yeni arama başlamış

        var errors: [String: String] = [:]
        var stats = sourceStats
        var buckets: [[Video]] = []
        for (job, r) in zip(jobs, results) {
            let name = job.provider.displayName
            var s = stats[name] ?? SourceStat(ms: 0, count: 0, error: nil, cached: true, at: Date())
            s.at = Date()
            // Sayılar arama boyunca toplanır; süre, ağdan gelen en yavaş yanıttır (önbellek süreyi değiştirmez).
            if !r.cached { s.ms = max(s.ms, r.ms); s.cached = false }
            s.count += r.videos.count
            if let e = r.error { s.error = e; errors[name] = e }
            stats[name] = s
            // Tükenen iş bir daha sorulmaz (yenilemede tekrar denenir): boş sayfa ya da hata hemen,
            // yalnızca başka sorguların zaten getirdiği videolar 2 sayfa üst üste gelirse tükenmiş sayılır.
            let key = SearchRunner.jobKey(job)
            let hasNew = r.videos.contains { !seen.contains($0.id) }
            strikes[key] = hasNew ? 0 : (strikes[key] ?? 0) + 1
            if r.error != nil || r.videos.isEmpty || (strikes[key] ?? 0) >= 2 { exhausted.insert(key) }
            buckets.append(r.videos)
        }
        sourceStats = stats

        // 1) aynı kimlik  2) güvenlik  3) izlenenler  4) yinelenenler  5) sıralama
        // Daha önce görülmemiş kimlikler. Hiç yenisi yoksa (site aynı sayfayı tekrar veriyorsa) liste bitmiştir.
        // Ana sayfada karışık sıra her yenilemede farklı bir kaynakla başlar.
        var turned = buckets
        if home, !buckets.isEmpty {
            let k = rotation % buckets.count
            turned = Array(buckets[k...] + buckets[..<k])
        }
        let fresh = SearchPlanner.interleave(turned).filter { seen.insert($0.id).inserted }
        var batch = fresh.filter { SafetyFilter.isAllowed($0) && !AnimatedFilter.isAnimated($0) && !GayFilter.isGay($0) }
        if FilterSettings.hideWatched {
            let before = batch.count
            batch.removeAll { WatchHistory.shared.isWatched($0) }
            hiddenWatched += before - batch.count
        }
        batch = dedupe.admit(batch) { SearchPlanner.prefer($0, over: $1) }
        SearchPlanner.sort(&batch, by: sort)
        if home, sort == .relevance {
            // Daha önce üstte gösterilen ya da izlenen videolar arkaya (sıra korunarak); yeniler öne.
            let old: (Video) -> Bool = { self.shownBefore.contains($0.id) || WatchHistory.shared.isWatched($0) }
            batch = batch.filter { !old($0) } + batch.filter(old)
        }

        videos.append(contentsOf: batch)
        alternates = dedupe.alternates
        hiddenDuplicates = dedupe.hiddenCount
        failures.merge(errors) { _, new in new }
        canLoadMore = !fresh.isEmpty && jobs.contains { !exhausted.contains(SearchRunner.jobKey($0)) }

        // Otomatik denemeler için (uygulama "-diagnostics" ile başlatılırsa): yalnızca sayılar, başlık yok.
        if ProcessInfo.processInfo.arguments.contains("-diagnostics") {
            let perSource = Dictionary(grouping: videos, by: \.providerID).mapValues(\.count)
                .sorted { $0.key < $1.key }.map { "\($0.key)=\($0.value)" }.joined(separator: ",")
            print("VITRIN-DIAG sayfa=\(page) gosterilen=\(videos.count) yinelenen=\(hiddenDuplicates) kaynaklar=[\(perSource)] hatalar=\(failures.keys.sorted())")
        }

        // Sayfanın tamamı süzüldüyse (hepsi yinelenen/izlenmiş) kullanıcı kaydırmadan sonrakini getir.
        if batch.isEmpty, canLoadMore, emptyStreak < Self.maxEmptyPages {
            emptyStreak += 1
            page += 1
            await load(generation: gen)
        } else {
            emptyStreak = 0
            // İlk sayfa geldiğinde üstteki videolar "gösterildi" olarak kaydedilir (bir sonraki açılış için).
            if home, page == 1, !videos.isEmpty { shown.mark(videos.prefix(ShownHome.top).map(\.id)) }
        }
    }
}
