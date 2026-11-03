import Foundation
import XCTest

/// The language-neutral keyboard fixtures in `shared/keyboard-fixtures`, which the Android unit
/// tests (`SharedFixtures.kt`) run too. A case that fails here and passes there (or the reverse)
/// is a platform difference to fix, not a fixture to edit.
///
/// The folder is found from this file's path, so `swift test` (from the repository, or in the
/// Docker image) and Xcode both see the one copy.
enum SharedFixtures {
    static var directory: URL {
        var url = URL(fileURLWithPath: #filePath)
        // SharedFixtures.swift → YiglyCoreTests → Tests → YiglyCore → Packages → iOS → repository root
        for _ in 0..<6 { url.deleteLastPathComponent() }
        return url.appendingPathComponent("shared/keyboard-fixtures")
    }

    static func url(_ name: String) -> URL { directory.appendingPathComponent(name) }

    static func data(_ name: String) throws -> Data { try Data(contentsOf: url(name)) }

    static func text(_ name: String) throws -> String {
        try XCTUnwrap(String(data: data(name), encoding: .utf8), "\(name) is not UTF-8")
    }

    static func json(_ name: String) throws -> JSON {
        JSON(try JSONSerialization.jsonObject(with: data(name)))
    }
}

/// A thin, loosely typed view of a JSON value (so the fixtures can stay free-form).
struct JSON {
    let value: Any

    init(_ value: Any) { self.value = value }

    subscript(key: String) -> JSON? {
        guard let dict = value as? [String: Any], let v = dict[key], !(v is NSNull) else { return nil }
        return JSON(v)
    }

    var dictionary: [String: JSON] {
        (value as? [String: Any] ?? [:]).mapValues(JSON.init)
    }

    /// Keys in file order are not kept by JSONSerialization; callers that care sort them.
    var array: [JSON] { (value as? [Any] ?? []).map(JSON.init) }
    var string: String? { value as? String }
    var bool: Bool? { value as? Bool }
    var int: Int? { (value as? NSNumber)?.intValue }
    var double: Double? { (value as? NSNumber)?.doubleValue }
    var float: Float? { (value as? NSNumber)?.floatValue }
    var strings: [String]? { value as? [String] }
    var isNull: Bool { value is NSNull }
}

/// Code points, for assertion messages that must tell U+0F73 from U+0F71 U+0F72.
func hex(_ s: String) -> String {
    s.unicodeScalars.map { String(format: "U+%04X", $0.value) }.joined(separator: " ")
}

/// Compare code point by code point: Swift's `==` uses canonical equivalence, which hides real differences.
func assertScalarsEqual(_ got: String, _ expected: String, _ message: String, file: StaticString = #filePath, line: UInt = #line) {
    XCTAssertEqual(Array(got.unicodeScalars.map(\.value)), Array(expected.unicodeScalars.map(\.value)),
                   "\(message): expected \(expected) [\(hex(expected))], got \(got) [\(hex(got))]", file: file, line: line)
}
