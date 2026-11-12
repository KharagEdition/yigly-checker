import Foundation
import YiglyCore

// yigly-bench predict <model.ylm> <queries.tsv> <answers.tsv> <stats.json>
//   query:  history syllables (space separated) TAB typed prefix
//   answer: suggestion texts, TAB separated
// yigly-bench correct <model.ylm> <queries.tsv> <answers.tsv> <stats.json>
//   query:  history TAB typed syllable
//   answer: autocorrection ("" for none) TAB suggestion texts ...
// Stats: per-call latency percentiles and resident memory.

func residentKB(_ field: String) -> Int {
    guard let status = try? String(contentsOfFile: "/proc/self/status", encoding: .utf8) else { return -1 }
    for line in status.split(separator: "\n") where line.hasPrefix(field) {
        return Int(line.split(separator: " ", omittingEmptySubsequences: true)[1]) ?? -1
    }
    return -1
}

func nanos() -> UInt64 { DispatchTime.now().uptimeNanoseconds }

let args = CommandLine.arguments
guard args.count == 6, ["predict", "correct"].contains(args[1]) else {
    FileHandle.standardError.write("usage: yigly-bench predict|correct model queries answers stats\n".data(using: .utf8)!)
    exit(2)
}
let mode = args[1]
let rssBefore = residentKB("VmRSS:")
let loadStart = nanos()
let model = try TibetanLanguageModel(contentsOf: URL(fileURLWithPath: args[2]))
let engine = TibetanSuggestionEngine(model: model)
// YIGLY_TUNING="autocorrectMargin=3,standardPenalty=2" overrides engine tuning (dev sweeps).
for item in (ProcessInfo.processInfo.environment["YIGLY_TUNING"] ?? "").split(separator: ",") {
    let kv = item.split(separator: "=")
    guard kv.count == 2, let v = Float(kv[1]) else { continue }
    switch kv[0] {
    case "autocorrectMargin": engine.tuning.autocorrectMargin = v
    case "runnerUpMargin": engine.tuning.runnerUpMargin = v
    case "standardPenalty": engine.tuning.standardPenalty = v
    case "unknownPlausible": engine.tuning.unknownPlausible = v
    case "unknownImplausible": engine.tuning.unknownImplausible = v
    case "wordContinuation": engine.tuning.wordContinuation = v
    default: FileHandle.standardError.write("unknown tuning key \(kv[0])\n".data(using: .utf8)!)
    }
}
let loadMs = Double(nanos() - loadStart) / 1e6
let rssLoaded = residentKB("VmRSS:")

// Split on scalars: as Characters, "\r\n" is one grapheme and never equals "\n".
let lines = try String(contentsOfFile: args[3], encoding: .utf8).unicodeScalars
    .split(separator: "\n", omittingEmptySubsequences: false)
    .map { String(String.UnicodeScalarView($0.filter { $0 != "\r" })) }
var out: [String] = []
out.reserveCapacity(lines.count)
var times: [UInt64] = []
times.reserveCapacity(lines.count)
for line in lines where !line.isEmpty {
    let parts = line.split(separator: "\t", omittingEmptySubsequences: false)
    let history = parts[0].split(separator: " ").map(String.init)
    let typed = parts.count > 1 ? String(parts[1]) : ""
    let context = TypingContext(currentWord: typed, previousWords: history)
    let t0 = nanos()
    if mode == "predict" {
        let s = engine.suggestions(for: context)
        times.append(nanos() - t0)
        out.append(s.map(\.text).joined(separator: "\t"))
    } else {
        // Timed: the autocorrect decision made when the syllable is committed.
        let fix = engine.autocorrection(for: typed, context: context)
        times.append(nanos() - t0)
        let s = engine.suggestions(for: context)
        out.append(([fix ?? ""] + s.map(\.text)).joined(separator: "\t"))
    }
}
try (out.joined(separator: "\n") + "\n").write(toFile: args[4], atomically: true, encoding: .utf8)

times.sort()
func pct(_ p: Double) -> Double { times.isEmpty ? 0 : Double(times[min(times.count - 1, Int(Double(times.count) * p))]) / 1e6 }
let stats: [String: Any] = [
    "calls": times.count,
    "p50_ms": pct(0.50), "p95_ms": pct(0.95), "p99_ms": pct(0.99),
    "max_ms": Double(times.last ?? 0) / 1e6,
    "mean_ms": times.isEmpty ? 0 : Double(times.reduce(0, +)) / Double(times.count) / 1e6,
    "load_ms": loadMs,
    "model_bytes": model.byteCount,
    "rss_kb_before_load": rssBefore, "rss_kb_after_load": rssLoaded,
    "rss_kb_after_run": residentKB("VmRSS:"), "peak_rss_kb": residentKB("VmHWM:"),
]
let json = try JSONSerialization.data(withJSONObject: stats, options: [.prettyPrinted, .sortedKeys])
try json.write(to: URL(fileURLWithPath: args[5]))
print(String(decoding: json, as: UTF8.self))
