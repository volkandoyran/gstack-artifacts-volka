import SwiftUI
import CryptoKit
import LocalAuthentication

/// Uygulama şifresi. Şifrenin kendisi hiçbir yerde saklanmaz: Keychain'de yalnızca rastgele tuz +
/// SHA-256 özeti durur. Şifre ilk açılışta kullanıcı tarafından belirlenir (kodda ya da depoda yok).
enum AppLock {
    private static let hashKey = "appLock.hash"
    private static let saltKey = "appLock.salt"
    /// Keychain uygulama silinse de kalır: yeniden kurulumda eski şifre geri gelmesin diye
    /// UserDefaults'taki (uygulamayla silinen) işaret yoksa Keychain'deki şifre de silinir.
    private static let installedKey = "appLock.installed"
    static let faceIDKey = "appLock.faceID"
    static let minLength = 4

    static func prepare() {
        if !UserDefaults.standard.bool(forKey: installedKey) {
            Keychain.set("", for: hashKey)
            Keychain.set("", for: saltKey)
            UserDefaults.standard.set(true, forKey: installedKey)
        }
    }

    static var isSet: Bool { Keychain.get(hashKey) != nil }

    private static func digest(_ password: String, salt: String) -> String {
        SHA256.hash(data: Data((salt + ":" + password).utf8)).map { String(format: "%02x", $0) }.joined()
    }

    static func set(_ password: String) {
        let salt = (0..<16).map { _ in String(format: "%02x", UInt8.random(in: 0...255)) }.joined()
        Keychain.set(salt, for: saltKey)
        Keychain.set(digest(password, salt: salt), for: hashKey)
    }

    static func check(_ password: String) -> Bool {
        guard let stored = Keychain.get(hashKey), let salt = Keychain.get(saltKey) else { return false }
        let given = digest(password, salt: salt)
        guard given.count == stored.count else { return false }
        // sabit süreli karşılaştırma
        return zip(given.utf8, stored.utf8).reduce(UInt8(0)) { $0 | ($1.0 ^ $1.1) } == 0
    }

    static var biometryName: String? {
        let ctx = LAContext()
        guard ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) else { return nil }
        switch ctx.biometryType {
        case .faceID: return "Face ID"
        case .touchID: return "Touch ID"
        case .opticID: return "Optic ID"
        default: return nil
        }
    }

    static func unlockWithBiometrics() async -> Bool {
        let ctx = LAContext()
        ctx.localizedFallbackTitle = "Şifreyi gir"
        return (try? await ctx.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics,
                                               localizedReason: "Vitrin'i açmak için")) ?? false
    }
}

/// Şifre ekranı: ilk açılışta şifre belirleme, sonraki açılışlarda kilit açma.
struct LockView: View {
    enum Mode { case setup, unlock }
    let mode: Mode
    var onDone: () -> Void
    var onCancel: (() -> Void)? = nil

    @AppStorage(AppLock.faceIDKey) private var useBiometrics = true
    @State private var password = ""
    @State private var repeatPassword = ""
    @State private var error: String?
    @State private var busy = false
    @FocusState private var focused: Bool

    var body: some View {
        VStack(spacing: 18) {
            Image(systemName: mode == .setup ? "lock.badge.plus" : "lock.fill")
                .font(.system(size: 34, weight: .semibold)).foregroundStyle(.white)
                .frame(width: 88, height: 88)
                .background(Theme.surface, in: RoundedRectangle(cornerRadius: 26))
            Text(mode == .setup ? "Şifre belirle" : "Vitrin").font(.largeTitle.bold())
            Text(mode == .setup
                 ? "Uygulama her açıldığında bu şifre sorulur. Şifre yalnızca bu telefonda, şifrelenmiş olarak saklanır."
                 : "Devam etmek için şifreni gir.")
                .multilineTextAlignment(.center).foregroundStyle(.secondary)

            VStack(spacing: 10) {
                SecureField("Şifre", text: $password)
                    .textContentType(mode == .setup ? .newPassword : .password)
                    .focused($focused)
                    .submitLabel(mode == .setup ? .next : .go)
                    .onSubmit { if mode == .unlock { submit() } }
                if mode == .setup {
                    SecureField("Şifre (tekrar)", text: $repeatPassword)
                        .textContentType(.newPassword)
                        .submitLabel(.done)
                        .onSubmit(submit)
                }
            }
            .padding(14)
            .background(Theme.surface, in: RoundedRectangle(cornerRadius: 14))
            .frame(maxWidth: 360)

            if let error {
                Text(error).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.accent)
            }

            Button(action: submit) {
                Text(mode == .setup ? "Şifreyi kaydet" : "Giriş yap").font(.headline)
                    .frame(maxWidth: 328).padding(.vertical, 6)
            }
            .buttonStyle(.borderedProminent).controlSize(.large)
            .disabled(busy || password.isEmpty)

            if mode == .unlock, useBiometrics, let name = AppLock.biometryName {
                Button { Task { await biometrics() } } label: {
                    Label("\(name) ile aç", systemImage: name == "Touch ID" ? "touchid" : "faceid")
                }
            }
            if let onCancel { Button("Vazgeç", role: .cancel, action: onCancel) }
        }
        .padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.background)
        .task {
            if mode == .unlock, useBiometrics, AppLock.biometryName != nil { await biometrics() }
            if !Task.isCancelled { focused = true }
        }
    }

    private func biometrics() async {
        if await AppLock.unlockWithBiometrics() { onDone() }
    }

    private func submit() {
        guard !busy else { return }
        switch mode {
        case .setup:
            if password.count < AppLock.minLength { error = "Şifre en az \(AppLock.minLength) karakter olmalı."; return }
            if password != repeatPassword { error = "Şifreler aynı değil."; return }
            AppLock.set(password)
            password = ""; repeatPassword = ""
            onDone()
        case .unlock:
            if AppLock.check(password) { password = ""; onDone(); return }
            // Yanlış şifrede kısa bekleme (tahmin denemelerini yavaşlatır)
            busy = true
            Task {
                try? await Task.sleep(for: .seconds(1))
                busy = false
                password = ""
                error = "Şifre yanlış."
                focused = true
            }
        }
    }
}
