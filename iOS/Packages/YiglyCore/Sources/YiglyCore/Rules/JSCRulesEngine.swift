import Foundation

#if canImport(JavaScriptCore)
import JavaScriptCore

/// The rules bundle in one JavaScriptCore context (a system framework: nothing to ship or license).
///
/// The bundle sets `globalThis.YiglyRules`; every function takes one string and returns one JSON
/// string, so only strings cross the bridge. The text is passed as an argument to
/// `invokeMethod`, never pasted into code. JSC strings are UTF-16 like `NSString`, so offsets line up
/// with the text exactly (emoji included). Not thread-safe: `TibetanRules` uses it from one queue.
///
/// Inside an iOS app or keyboard JSC runs without JIT (interpreter only): about 2–3 times slower than
/// with JIT, measured at 20–100 ms per check (docs/ai-models/MOBILE-RULES-SPIKE.md). No time limit:
/// JSC's execution limit is not public API on iOS; the input cap and the rules' bounded passes
/// stand in for it, as on Android.
public final class JSCRulesEngine: RulesEngine {
    private let context: JSContext
    private let rules: JSValue
    private var threw = false

    /// Runs `source` (the bundle) in a fresh context. Throws when it throws or sets no `YiglyRules`.
    public init(source: String, name: String = "yigly-rules.min.js") throws {
        guard let context = JSContext() else { throw RulesEngineError.loadFailed("no JSContext") }
        self.context = context
        var loadError: String?
        context.exceptionHandler = { _, exception in loadError = exception?.toString() ?? "exception" }
        context.evaluateScript(source, withSourceURL: URL(string: "yigly://\(name)"))
        guard loadError == nil, let rules = context.objectForKeyedSubscript("YiglyRules"),
              rules.isObject else {
            throw RulesEngineError.loadFailed(loadError ?? "YiglyRules is not set")
        }
        self.rules = rules
        // After loading: a script error from here on marks the call as failed.
        context.exceptionHandler = { [weak self] _, _ in self?.threw = true }
    }

    /// Loads the bundle from `bundle` (the app's or the keyboard's own resources).
    public convenience init(bundle: Bundle) throws {
        guard let url = bundle.url(forResource: TibetanRules.bundleResource, withExtension: "js") else {
            throw RulesEngineError.bundleMissing
        }
        try self.init(source: try String(contentsOf: url, encoding: .utf8))
    }

    public func call(_ function: String, _ text: String) -> String? {
        threw = false
        guard let result = rules.invokeMethod(function, withArguments: [text]),
              !threw, result.isString else { return nil }
        return result.toString()
    }
}

public extension TibetanRules {
    /// The rules with the bundle from `bundle` (the keyboard passes `.main`, its own bundle).
    convenience init(bundle: Bundle) {
        self.init { try JSCRulesEngine(bundle: bundle) }
    }
}
#endif
