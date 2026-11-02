import SwiftUI
import UIKit
import YiglyCore

/// Entry point of the keyboard extension (NSExtensionPrincipalClass).
/// Hosts the SwiftUI keyboard and bridges `textDocumentProxy` to the model.
final class KeyboardViewController: UIInputViewController, KeyboardHost {

    private lazy var model = KeyboardModel()
    private lazy var proxyDocument = ProxyDocument(controller: self)

    override func viewDidLoad() {
        super.viewDidLoad()
        model.host = self

        let hosting = UIHostingController(rootView: KeyboardRootView(model: model, assistant: model.assistant))
        hosting.view.backgroundColor = .clear
        hosting.view.translatesAutoresizingMaskIntoConstraints = false
        addChild(hosting)
        view.addSubview(hosting.view)
        hosting.didMove(toParent: self)

        NSLayoutConstraint.activate([
            hosting.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            hosting.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            hosting.view.topAnchor.constraint(equalTo: view.topAnchor),
            hosting.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        // Just below required, so iOS can still shrink us (e.g. on rotation) without a conflict.
        let height = view.heightAnchor.constraint(equalToConstant: KeyboardMetrics.totalHeight)
        height.priority = UILayoutPriority(999)
        height.isActive = true
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        // Default Rewrite style / Translate to may have changed in the app.
        model.assistant.loadPreferences()
        model.refresh()
    }

    override func textDidChange(_ textInput: UITextInput?) {
        super.textDidChange(textInput)
        model.refresh()
    }

    // MARK: - KeyboardHost
    // `hasFullAccess`, `needsInputModeSwitchKey` and `advanceToNextInputMode()`
    // come from UIInputViewController.

    var document: TextDocument { proxyDocument }

    var selectedText: String? { textDocumentProxy.selectedText }

    var returnKeyLabel: String {
        switch textDocumentProxy.returnKeyType ?? .default {
        case .go: return "go"
        case .search, .google, .yahoo: return "search"
        case .send: return "send"
        case .done: return "done"
        case .next: return "next"
        case .join: return "join"
        case .route: return "route"
        default: return "return"
        }
    }
}

/// `UITextDocumentProxy` seen through YiglyCore's `TextDocument`.
@MainActor
final class ProxyDocument: TextDocument {
    private unowned let controller: UIInputViewController

    init(controller: UIInputViewController) {
        self.controller = controller
    }

    private var proxy: UITextDocumentProxy { controller.textDocumentProxy }

    var textBeforeCursor: String { proxy.documentContextBeforeInput ?? "" }
    var textAfterCursor: String { proxy.documentContextAfterInput ?? "" }

    func moveCursor(by offset: Int) { proxy.adjustTextPosition(byCharacterOffset: offset) }
    func deleteBackward() { proxy.deleteBackward() }
    func insertText(_ text: String) { proxy.insertText(text) }
}
