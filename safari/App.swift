// The app that brings the extension to Safari. Its window says how to turn the extension on.
import SwiftUI

@main
struct TwitchStallRescue: App {
    init() {
        if CommandLine.arguments.contains("--version") {
            print(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") ?? "")
            exit(0)
        }
    }

    var body: some Scene {
        Window("Twitch Stall Rescue", id: "main") { // the app quits when it closes
            Instructions()
        }
        .windowStyle(.hiddenTitleBar)
        .windowResizability(.contentSize)
    }
}

struct Instructions: View {
    private let steps: [LocalizedStringKey] = [
        "In Safari’s settings, open **Advanced** and turn on **Show features for web developers**.",
        "Open **Developer** and turn on **Allow unsigned extensions**.",
        "Open **Extensions** and turn on **Twitch Stall Rescue**.",
        "Open twitch.tv, click the extension’s button next to the address bar and choose **Always Allow on This Website**. Then reload the page.",
    ]

    var body: some View {
        VStack(spacing: 20) {
            VStack(spacing: 8) {
                Image(nsImage: NSApp.applicationIconImage)
                    .resizable()
                    .frame(width: 96, height: 96)
                    .accessibilityHidden(true)
                Text("Twitch Stall Rescue").font(.title2.bold())
            }
            VStack(spacing: 10) {
                ForEach(steps.indices, id: \.self) { index in
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text("\(index + 1).").monospacedDigit().foregroundStyle(.secondary)
                        Text(steps[index])
                            .fixedSize(horizontal: false, vertical: true)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
            Text("Safari turns the extension off when it quits. Repeat steps 2 and 3 the next time you open Safari, and step 4 if the button asks again.")
                .font(.callout)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button("Open Safari") {
                guard let safari = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.Safari") else { return }
                NSWorkspace.shared.openApplication(at: safari, configuration: .init())
            }
            .controlSize(.large)
            .keyboardShortcut(.defaultAction)
        }
        .padding(.horizontal, 32)
        .padding(.bottom, 28)
        .frame(width: 420)
    }
}
