import SwiftUI

struct FavoritesView: View {
    private var store: FavoritesStore { FavoritesStore.shared }
    private let columns = [GridItem(.adaptive(minimum: 164), spacing: 12)]

    var body: some View {
        NavigationStack {
            ScrollView {
                if store.videos.isEmpty {
                    ContentUnavailableView("Henüz favori yok", systemImage: "heart",
                                           description: Text("Bir videoyu açıp kalp simgesine dokunarak buraya ekleyebilirsin."))
                        .padding(.top, 60)
                } else {
                    LazyVGrid(columns: columns, spacing: 20) {
                        ForEach(store.videos) { v in
                            NavigationLink(value: v) { VideoCard(video: v) }.buttonStyle(.plain)
                        }
                    }
                    .padding(.horizontal)
                }
            }
            .background(Theme.background)
            .navigationTitle("Favoriler")
            .navigationDestination(for: Video.self) { PlayerScreen(video: $0) }
        }
    }
}

/// Son izlenenler ve yarım kalanlar (yalnızca cihazda).
struct HistoryView: View {
    private var store: RecentStore { RecentStore.shared }
    @State private var confirmClear = false
    private let columns = [GridItem(.adaptive(minimum: 164), spacing: 12)]

    var body: some View {
        NavigationStack {
            ScrollView {
                if store.entries.isEmpty {
                    ContentUnavailableView("Henüz izlenen yok", systemImage: "clock",
                                           description: Text("Açtığın videolar burada görünür; yarım kalanlara kaldığın yerden devam edebilirsin."))
                        .padding(.top, 60)
                } else {
                    VStack(alignment: .leading, spacing: 12) {
                        let resumable = store.entries.filter { store.resumePosition(for: $0.video) > 0 }
                        if !resumable.isEmpty {
                            Text("Kaldığın yerden devam et").font(.title3.bold())
                            ScrollView(.horizontal, showsIndicators: false) {
                                LazyHStack(spacing: 12) {
                                    ForEach(resumable, id: \.video.id) { e in
                                        NavigationLink(value: e.video) { VideoCard(video: e.video).frame(width: 240) }
                                            .buttonStyle(.plain)
                                    }
                                }
                            }
                        }
                        Text("Son izlenenler").font(.title3.bold()).padding(.top, 8)
                        LazyVGrid(columns: columns, spacing: 20) {
                            ForEach(store.entries, id: \.video.id) { e in
                                NavigationLink(value: e.video) { VideoCard(video: e.video) }.buttonStyle(.plain)
                            }
                        }
                    }
                    .padding(.horizontal)
                }
            }
            .background(Theme.background)
            .navigationTitle("Geçmiş")
            .navigationDestination(for: Video.self) { PlayerScreen(video: $0) }
            .toolbar {
                if !store.entries.isEmpty {
                    Button("Temizle", role: .destructive) { confirmClear = true }
                }
            }
            .confirmationDialog("Geçmiş silinsin mi?", isPresented: $confirmClear, titleVisibility: .visible) {
                Button("Geçmişi temizle", role: .destructive) {
                    store.clear()
                    WatchHistory.shared.clear()
                }
            } message: {
                Text("Son izlenenler, kaldığın yerler ve “izlediklerimi gizle” kayıtları bu cihazdan silinir.")
            }
        }
    }
}
