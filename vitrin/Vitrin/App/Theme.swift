import SwiftUI

/// Vitrin tasarım sistemi — web sürümündeki style.css ile aynı renkler.
enum Theme {
    static let accent = Color(red: 1.0, green: 0.231, blue: 0.420)       // #ff3b6b
    static let accent2 = Color(red: 1.0, green: 0.478, blue: 0.271)      // #ff7a45
    static let background = Color(red: 0.039, green: 0.043, blue: 0.059) // #0a0b0f
    static let surface = Color(red: 0.075, green: 0.082, blue: 0.106)    // #13151b
    static let surface2 = Color(red: 0.106, green: 0.118, blue: 0.149)   // #1b1e26
    static let ok = Color(red: 0.204, green: 0.827, blue: 0.600)
    static let warn = Color(red: 0.984, green: 0.749, blue: 0.141)
    static let bad = Color(red: 0.973, green: 0.443, blue: 0.443)
    static let gradient = LinearGradient(colors: [accent, accent2], startPoint: .topLeading, endPoint: .bottomTrailing)
    static let radius: CGFloat = 12
}

/// Kapsül biçimli seçim düğmesi (kategori, kalite, kaynak).
struct ChipLabel: View {
    let text: String
    var on = false
    var small = false

    var body: some View {
        Text(verbatim: text)
            .font(small ? .footnote.weight(.medium) : .subheadline.weight(on ? .semibold : .medium))
            .padding(.horizontal, small ? 11 : 14)
            .frame(minHeight: small ? 30 : 36)
            .background(on ? Theme.accent.opacity(0.18) : Theme.surface, in: Capsule())
            .overlay(Capsule().strokeBorder(on ? Theme.accent.opacity(0.55) : Color.white.opacity(0.08)))
            .foregroundStyle(on ? Color(red: 1, green: 0.83, blue: 0.87) : Color.primary)
            .contentShape(Capsule())
    }
}

/// Bilgi / uyarı kutusu.
struct NoticeBox<Content: View>: View {
    var systemImage = "info.circle"
    var warning = false
    @ViewBuilder var content: Content

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: systemImage).foregroundStyle(warning ? Theme.warn : .secondary)
            VStack(alignment: .leading, spacing: 6) { content }
                .font(.footnote)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(12)
        .background(warning ? Theme.warn.opacity(0.08) : Theme.surface, in: RoundedRectangle(cornerRadius: Theme.radius))
        .overlay(RoundedRectangle(cornerRadius: Theme.radius).strokeBorder(warning ? Theme.warn.opacity(0.25) : Color.white.opacity(0.08)))
    }
}

/// Yüklenirken gösterilen kart iskeleti.
struct SkeletonCard: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            RoundedRectangle(cornerRadius: Theme.radius).fill(Theme.surface2).aspectRatio(16 / 9, contentMode: .fit)
            RoundedRectangle(cornerRadius: 6).fill(Theme.surface2).frame(height: 12)
            RoundedRectangle(cornerRadius: 6).fill(Theme.surface2).frame(width: 90, height: 12)
        }
        .accessibilityHidden(true)
    }
}
