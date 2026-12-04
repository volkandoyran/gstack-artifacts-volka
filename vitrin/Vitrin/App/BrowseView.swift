import SwiftUI

struct BrowseView: View {
    @State private var model = BrowseModel()
    @State private var showHealth = false
    private var searches: SearchHistory { SearchHistory.shared }

    private let columns = [GridItem(.adaptive(minimum: 164), spacing: 12)]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    categoryChips
                    controls

                    if let note = model.aiNote {
                        Label(note, systemImage: "sparkles").font(.footnote).foregroundStyle(.secondary)
                    }
                    if !model.failures.isEmpty { failureBanner }
                    if let summary = hiddenSummary {
                        Label(summary, systemImage: "line.3.horizontal.decrease.circle")
                            .font(.caption).foregroundStyle(.secondary)
                    }

                    LazyVGrid(columns: columns, spacing: 20) {
                        ForEach(model.videos) { v in
                            NavigationLink(value: v) {
                                VideoCard(video: v, extraSources: model.alternates[v.id]?.count ?? 0)
                            }
                            .buttonStyle(.plain)
                            .onAppear { model.loadMoreIfNeeded(current: v) }
                        }
                        if model.isLoading && model.videos.isEmpty {
                            ForEach(0..<6, id: \.self) { _ in SkeletonCard() }
                        }
                    }

                    footer
                }
                .padding(.horizontal)
            }
            .background(Theme.background)
            .navigationTitle("Vitrin")
            .navigationDestination(for: Video.self) { v in
                PlayerScreen(video: v, alternates: model.alternates[v.id] ?? [])
            }
            .searchable(text: $model.freeText, prompt: "Ara — Türkçe ya da İngilizce")
            .searchSuggestions {
                if model.freeText.isEmpty && !searches.items.isEmpty {
                    Section("Son aramalar") {
                        ForEach(searches.items, id: \.self) { t in
                            Label(t, systemImage: "clock.arrow.circlepath").searchCompletion(t)
                        }
                    }
                }
            }
            .onSubmit(of: .search) {
                searches.add(model.freeText)
                model.refresh()
            }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { showHealth = true } label: {
                        Label("Kaynak durumu", systemImage: "circle.fill")
                            .labelStyle(.iconOnly)
                            .foregroundStyle(model.failures.isEmpty ? Theme.ok : Theme.bad)
                            .font(.caption2)
                    }
                    .accessibilityLabel(model.failures.isEmpty ? "Kaynak durumu" : "Kaynak durumu: \(model.failures.count) kaynak sorunlu")
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        Task { await model.expandWithAI() }
                    } label: {
                        if model.aiBusy { ProgressView() } else { Image(systemName: "sparkles") }
                    }
                    .disabled(model.aiBusy || model.freeText.trimmingCharacters(in: .whitespaces).isEmpty)
                    .accessibilityLabel("Yapay zekâ ile etiketlere çevir")
                }
            }
            .sheet(isPresented: $showHealth) {
                SourceHealthView(model: model).presentationDetents([.medium, .large])
            }
            .refreshable { model.refresh() }
            .onChange(of: model.selected) { model.refresh() }
            .onChange(of: model.combine) { if model.selected.count > 1 { model.refresh() } }
            .onChange(of: model.sort) { model.refresh() }
            .task { if model.videos.isEmpty { model.refresh() } }
        }
    }

    @ViewBuilder
    private var footer: some View {
        if model.isLoading && !model.videos.isEmpty {
            ProgressView().frame(maxWidth: .infinity).padding()
        } else if !model.isLoading && model.videos.isEmpty {
            ContentUnavailableView {
                Label("Sonuç yok", systemImage: "magnifyingglass")
            } description: {
                Text(model.selected.count > 1 && model.combine == .all
                     ? "Seçtiğin kategorilerin hepsine uyan video bulunamadı. “Herhangi biri (VEYA)” seçeneğini ya da daha az kategoriyi dene."
                     : "Farklı bir kategori, arama ya da kaynak dene.")
            } actions: {
                if !model.selected.isEmpty { Button("Kategorileri temizle") { model.selected = [] }.buttonStyle(.bordered) }
                if !model.freeText.isEmpty { Button("Aramayı temizle") { model.freeText = ""; model.refresh() }.buttonStyle(.bordered) }
                Button("Kaynak durumu") { showHealth = true }
            }
            .padding(.top, 40)
        } else if !model.videos.isEmpty && !model.canLoadMore {
            Text("Hepsi bu kadar").font(.footnote).foregroundStyle(.secondary)
                .frame(maxWidth: .infinity).padding(.vertical, 24)
        }
    }

    private var hiddenSummary: String? {
        var parts: [String] = []
        if model.hiddenDuplicates > 0 { parts.append("\(model.hiddenDuplicates) yinelenen") }
        if model.hiddenWatched > 0 { parts.append("\(model.hiddenWatched) izlenmiş") }
        return parts.isEmpty ? nil : parts.joined(separator: " · ") + " video gizlendi"
    }

    private var categoryChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                if !model.selected.isEmpty {
                    Button { model.selected = [] } label: { ChipLabel(text: "✕ Temizle (\(model.selected.count))") }
                        .buttonStyle(.plain)
                }
                ForEach(model.visibleCategories) { c in
                    let on = model.selected.contains(c.id)
                    Button { model.toggle(c) } label: { ChipLabel(text: c.title, on: on) }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .padding(.vertical, 4)
        }
    }

    private var controls: some View {
        HStack {
            if model.selected.count > 1 {
                Picker("Birleştir", selection: $model.combine) {
                    ForEach(CombineMode.allCases) { Text($0.title).tag($0) }
                }
                .pickerStyle(.segmented)
                .fixedSize()
            }
            Spacer()
            Menu {
                Picker("Sırala", selection: $model.sort) {
                    ForEach(SortOption.allCases) { Label($0.title, systemImage: $0.systemImage).tag($0) }
                }
            } label: {
                Label(model.isHome && model.sort == .relevance ? "Önerilen" : model.sort.title, systemImage: "arrow.up.arrow.down")
                    .font(.subheadline.weight(.semibold))
                    .padding(.horizontal, 12).frame(minHeight: 36)
                    .background(Theme.surface, in: RoundedRectangle(cornerRadius: 10))
            }
        }
    }

    private var failureBanner: some View {
        NoticeBox(systemImage: "exclamationmark.triangle.fill", warning: true) {
            ForEach(model.failures.sorted(by: { $0.key < $1.key }), id: \.key) { item in
                Text(verbatim: "\(item.key): \(item.value)")
            }
            HStack {
                Button { model.reload() } label: { Label("Yeniden dene", systemImage: "arrow.clockwise") }
                    .buttonStyle(.bordered).controlSize(.small)
                Button("Kaynak durumu") { showHealth = true }.controlSize(.small)
            }
        }
    }
}

/// Her kaynağın bu aramadaki durumu: sonuç sayısı, yanıt süresi, hata.
struct SourceHealthView: View {
    let model: BrowseModel
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(ProviderRegistry.all, id: \.id) { p in
                        row(p)
                    }
                } footer: {
                    Text("Bir kaynak bozulursa diğerleri çalışmaya devam eder; bozuk kaynak o arama boyunca tekrar sorulmaz. Sonuçlar 5 dakika önbellekte tutulur.")
                }
                Section {
                    Button { model.reload(); dismiss() } label: { Label("Hepsini yeniden dene", systemImage: "arrow.clockwise") }
                }
            }
            .navigationTitle("Kaynak durumu")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Tamam") { dismiss() } } }
        }
    }

    private func row(_ p: any ContentProvider) -> some View {
        let disabled = ProviderRegistry.disabledIDs.contains(p.id)
        let stat = model.sourceStats[p.displayName]
        let (color, detail): (Color, String) = {
            if disabled { return (.secondary, "Kapalı") }
            guard let s = stat else { return (.secondary, "Henüz aranmadı") }
            if let e = s.error { return (Theme.bad, e) }
            if s.cached { return (Theme.ok, "\(s.count) sonuç · önbellekten") }
            let sec = String(format: "%.1f", Double(s.ms) / 1000).replacingOccurrences(of: ".", with: ",")
            return s.ms > 4000 ? (Theme.warn, "\(s.count) sonuç · \(sec) sn · yavaş") : (Theme.ok, "\(s.count) sonuç · \(sec) sn")
        }()
        return HStack(spacing: 12) {
            Circle().fill(color).frame(width: 9, height: 9)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: p.displayName)
                Text(verbatim: detail).font(.caption).foregroundStyle(.secondary)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

struct VideoCard: View {
    let video: Video
    var extraSources = 0
    private var progress: Double { RecentStore.shared.progress(for: video) }
    private var isFavorite: Bool { FavoritesStore.shared.isFavorite(video) }

    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            Theme.surface2
                .aspectRatio(16 / 9, contentMode: .fit)
                .overlay {
                    AsyncImage(url: video.thumbnail.map(HTTP.secure)) { phase in
                        switch phase {
                        case .success(let img): img.resizable().scaledToFill().transition(.opacity)
                        case .failure: Image(systemName: "film").foregroundStyle(.secondary)
                        default: Color.clear
                        }
                    }
                }
                .overlay {
                    LinearGradient(colors: [.clear, .black.opacity(0.55)], startPoint: .center, endPoint: .bottom)
                        .allowsHitTesting(false)
                }
                .clipped()
                .overlay(alignment: .topLeading) { sourceBadge }
                .overlay(alignment: .topTrailing) {
                    if let h = video.maxHeight { badge("\(h)p", light: h >= 720) }
                }
                .overlay(alignment: .bottomTrailing) {
                    if video.durationSec > 0 { badge(Fmt.clock(video.durationSec)) }
                }
                .overlay(alignment: .bottomLeading) {
                    if isFavorite {
                        Image(systemName: "heart.fill").font(.caption2).foregroundStyle(Theme.accent)
                            .padding(5).background(.black.opacity(0.6), in: RoundedRectangle(cornerRadius: 6)).padding(6)
                            .accessibilityLabel("Favori")
                    }
                }
                .overlay(alignment: .bottom) {
                    if progress > 0.01 {
                        GeometryReader { g in
                            ZStack(alignment: .leading) {
                                Rectangle().fill(.white.opacity(0.25))
                                Rectangle().fill(Theme.accent).frame(width: g.size.width * progress)
                            }
                        }
                        .frame(height: 3)
                        .accessibilityLabel("İzlenme: %\(Int(progress * 100))")
                    }
                }
                .clipShape(RoundedRectangle(cornerRadius: Theme.radius))

            Text(video.title).font(.subheadline.weight(.semibold)).lineLimit(2).multilineTextAlignment(.leading)
            if !meta.isEmpty {
                Text(verbatim: meta).font(.caption).foregroundStyle(.secondary)
            }
        }
        .contentShape(Rectangle())
    }

    private var meta: String {
        var parts: [String] = []
        if video.views > 0 { parts.append("\(Fmt.compact(video.views)) izlenme") }
        if video.rating > 0 { parts.append("%\(Int(video.rating))") }
        return parts.joined(separator: " · ")
    }

    private var sourceBadge: some View {
        let name = ProviderRegistry.provider(video.providerID)?.displayName ?? video.providerID
        return HStack(spacing: 4) {
            Circle().fill(Theme.accent).frame(width: 6, height: 6)
            Text(verbatim: extraSources > 0 ? "\(name) +\(extraSources)" : name)
        }
        .font(.caption2.weight(.bold))
        .padding(.horizontal, 6).padding(.vertical, 3)
        .background(.black.opacity(0.6), in: RoundedRectangle(cornerRadius: 6))
        .foregroundStyle(.white)
        .padding(6)
    }

    private func badge(_ text: String, light: Bool = false) -> some View {
        Text(verbatim: text)
            .font(.caption2.weight(.bold).monospacedDigit())
            .padding(.horizontal, 6).padding(.vertical, 3)
            .background(light ? AnyShapeStyle(Color.white.opacity(0.9)) : AnyShapeStyle(Color.black.opacity(0.6)),
                        in: RoundedRectangle(cornerRadius: 6))
            .foregroundStyle(light ? Color.black : Color.white)
            .padding(6)
    }
}
