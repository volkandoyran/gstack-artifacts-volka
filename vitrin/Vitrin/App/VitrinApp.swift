import SwiftUI
import AVFoundation

@main
struct VitrinApp: App {
    @AppStorage("ageConfirmed") private var ageConfirmed = false
    /// Son açık sekme hatırlanır (0 = Keşfet, 1 = Favoriler, 2 = Geçmiş, 3 = Ayarlar)
    @AppStorage("selectedTab.v2") private var selectedTab = 0

    init() {
        // Sessiz modda da ses gelsin.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if ageConfirmed {
                    TabView(selection: $selectedTab) {
                        BrowseView().tabItem { Label("Keşfet", systemImage: "square.grid.2x2") }.tag(0)
                        FavoritesView().tabItem { Label("Favoriler", systemImage: "heart") }.tag(1)
                        HistoryView().tabItem { Label("Geçmiş", systemImage: "clock") }.tag(2)
                        SettingsView().tabItem { Label("Ayarlar", systemImage: "gearshape") }.tag(3)
                    }
                } else {
                    AgeGateView { ageConfirmed = true }
                }
            }
            .tint(Theme.accent)
            .preferredColorScheme(.dark)
        }
    }
}

struct AgeGateView: View {
    let onConfirm: () -> Void

    var body: some View {
        VStack(spacing: 20) {
            Text("18+").font(.system(size: 30, weight: .heavy)).foregroundStyle(.white)
                .frame(width: 92, height: 92)
                .background(Theme.gradient, in: RoundedRectangle(cornerRadius: 28))
                .shadow(color: Theme.accent.opacity(0.35), radius: 20, y: 10)
            Text("Yetişkin içerik").font(.largeTitle.bold())
            Text("Bu uygulama 18 yaş ve üzeri içindir. Devam ederek 18 yaşından büyük olduğunu ve bulunduğun yerde bu içeriğe erişimin sorumluluğunun sana ait olduğunu onaylıyorsun.")
                .multilineTextAlignment(.center).foregroundStyle(.secondary)
            Button(action: onConfirm) {
                Text("18 yaşından büyüğüm").font(.headline).frame(maxWidth: 320).padding(.vertical, 6)
            }
            .buttonStyle(.borderedProminent).controlSize(.large)
        }
        .padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.background)
    }
}
