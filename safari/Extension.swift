// Safari only loads an extension that has a class for messages, but this one never sends any.
import Foundation

@objc(ExtensionHandler)
final class ExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        context.completeRequest(returningItems: nil)
    }
}
