import Foundation
#if canImport(Darwin)
import Darwin
#elseif canImport(Glibc)
import Glibc
#endif

/// A read-only word trie with unigram probabilities, whitelist shortcuts and
/// bigrams, read in place from a memory-mapped file (or an in-memory buffer
/// for the small user dictionary). Mapped pages are clean and file-backed, so
/// they don't count against the keyboard extension's memory limit the way
/// heap allocations do.
///
/// Built by `Tools/EnglishDictionary/build_english_dictionary.py` (main
/// dictionary) and `TrieBuilder` (user dictionary). Layout, little-endian:
///
///     header (64 bytes)
///       0  "YGLD"            4  u16 version (1)    6  u16 alphabet size
///       8  u32 node count   12  u32 nodes offset   16  u32 words offset
///      20  u32 words size   24  u32 bigrams offset 28  u32 bigram count
///      32  u32 sentence-start bigram index         36  u32 sentence-start bigram count
///      40  u32 alphabet offset                     44  u32 word count
///     alphabet: u32 code point per key character; character index 0 is the root
///     nodes, 12 bytes each, breadth-first so siblings are contiguous and sorted:
///       u8 character index, u8 highest probability in the subtree,
///       u8 child count, u8 word count, u32 first child node, u32 first word offset
///     words, variable length, grouped by key (a node's words are consecutive):
///       u8 probability (0-255, log scale), u8 flags (1 possibly offensive,
///       2 has shortcut, 4 not a word: only there for its shortcut, "alot" → "a lot"),
///       u8 bigram count, u8 UTF-8 length, u32 first bigram index, UTF-8 bytes,
///       then if flag 2: u8 length + UTF-8 bytes of the whitelist shortcut target
///     bigrams, 5 bytes each: u32 word offset of the next word,
///       u8 LatinIME-encoded bigram probability (0-15)
///
/// Keys are "base lowercase" (accents stripped, lowercased) like LatinIME's
/// `CharUtils::toBaseLowerCase`; the word entries keep the real spelling.
public final class Lexicon {

    struct Node {
        let index: Int32
        let codePoint: UInt32
        let maxProbability: UInt8
        let childCount: Int
        let wordCount: Int
        let firstChild: Int
        let firstWord: Int
    }

    struct Word {
        let offset: Int
        let probability: Int
        let isOffensive: Bool
        let isNotAWord: Bool
        let text: String
        let shortcut: String?
        let bigramCount: Int
        let bigramStart: Int
    }

    enum LoadError: Error { case unreadable, badFormat }

    static let headerSize = 64
    static let nodeSize = 12
    static let flagOffensive: UInt8 = 1
    static let flagShortcut: UInt8 = 2
    static let flagNotAWord: UInt8 = 4

    let byteCount: Int
    let nodeCount: Int
    let wordCount: Int
    private let base: UnsafeRawPointer
    private let deallocate: () -> Void
    private let alphabet: [UInt32]
    private let nodesOffset: Int
    private let wordsOffset: Int
    private let bigramsOffset: Int
    private let sentenceStartBigrams: (start: Int, count: Int)

    /// Maps `url` read-only into memory.
    public convenience init(contentsOf url: URL) throws {
        let fd = open(url.path, O_RDONLY)
        guard fd >= 0 else { throw LoadError.unreadable }
        defer { close(fd) }
        var info = stat()
        guard fstat(fd, &info) == 0, info.st_size >= Lexicon.headerSize else { throw LoadError.badFormat }
        let size = Int(info.st_size)
        guard let mapped = mmap(nil, size, PROT_READ, MAP_PRIVATE, fd, 0),
              mapped != UnsafeMutableRawPointer(bitPattern: -1) else { throw LoadError.unreadable }
        try self.init(base: UnsafeRawPointer(mapped), size: size) { munmap(mapped, size) }
    }

    /// Copies `bytes` (used for the user dictionary built at runtime).
    convenience init(bytes: [UInt8]) throws {
        let buffer = UnsafeMutableRawPointer.allocate(byteCount: max(bytes.count, 1), alignment: 8)
        bytes.withUnsafeBytes { buffer.copyMemory(from: $0.baseAddress!, byteCount: bytes.count) }
        try self.init(base: UnsafeRawPointer(buffer), size: bytes.count) { buffer.deallocate() }
    }

    private init(base: UnsafeRawPointer, size: Int, deallocate: @escaping () -> Void) throws {
        self.base = base
        self.byteCount = size
        self.deallocate = deallocate
        func u16(_ at: Int) -> Int { Int(UInt16(littleEndian: base.loadUnaligned(fromByteOffset: at, as: UInt16.self))) }
        func u32(_ at: Int) -> Int { Int(UInt32(littleEndian: base.loadUnaligned(fromByteOffset: at, as: UInt32.self))) }
        guard size >= Lexicon.headerSize,
              base.load(fromByteOffset: 0, as: UInt8.self) == UInt8(ascii: "Y"),
              base.load(fromByteOffset: 3, as: UInt8.self) == UInt8(ascii: "D"),
              u16(4) == 1 else {
            deallocate()
            throw LoadError.badFormat
        }
        nodeCount = u32(8)
        nodesOffset = u32(12)
        wordsOffset = u32(16)
        bigramsOffset = u32(24)
        sentenceStartBigrams = (u32(32), u32(36))
        wordCount = u32(44)
        let alphabetOffset = u32(40)
        alphabet = [0] + (0..<u16(6)).map { UInt32(u32(alphabetOffset + 4 * $0)) }
        guard nodeCount > 0, nodesOffset + nodeCount * Lexicon.nodeSize <= size,
              bigramsOffset + u32(28) * 5 <= size else {
            throw LoadError.badFormat  // fully initialized: deinit releases the buffer
        }
    }

    deinit { deallocate() }

    // MARK: - Trie

    var root: Node { node(at: 0) }

    func node(at index: Int) -> Node {
        let at = nodesOffset + index * Lexicon.nodeSize
        let char = Int(base.load(fromByteOffset: at, as: UInt8.self))
        return Node(
            index: Int32(index),
            codePoint: char < alphabet.count ? alphabet[char] : 0,
            maxProbability: base.load(fromByteOffset: at + 1, as: UInt8.self),
            childCount: Int(base.load(fromByteOffset: at + 2, as: UInt8.self)),
            wordCount: Int(base.load(fromByteOffset: at + 3, as: UInt8.self)),
            firstChild: Int(UInt32(littleEndian: base.loadUnaligned(fromByteOffset: at + 4, as: UInt32.self))),
            firstWord: Int(UInt32(littleEndian: base.loadUnaligned(fromByteOffset: at + 8, as: UInt32.self))))
    }

    func children(of node: Node) -> [Node] {
        (0..<node.childCount).map { self.node(at: node.firstChild + $0) }
    }

    /// The node reached by `key` (base-lowercase code points), if any.
    func node(forKey key: [UInt32]) -> Node? {
        var current = root
        for codePoint in key {
            guard let next = children(of: current).first(where: { $0.codePoint == codePoint }) else { return nil }
            current = next
        }
        return current
    }

    /// The words stored at `node` (all spellings sharing its key), most frequent first.
    func words(at node: Node) -> [Word] {
        var result: [Word] = []
        var offset = node.firstWord
        for _ in 0..<node.wordCount {
            let word = self.word(at: offset)
            result.append(word)
            offset = nextWordOffset(after: offset)
        }
        return result
    }

    func words(forKey key: [UInt32]) -> [Word] {
        guard let node = node(forKey: key) else { return [] }
        return words(at: node)
    }

    // MARK: - Words and bigrams

    func word(at offset: Int) -> Word {
        let at = wordsOffset + offset
        let flags = base.load(fromByteOffset: at + 1, as: UInt8.self)
        let length = Int(base.load(fromByteOffset: at + 3, as: UInt8.self))
        var shortcut: String?
        if flags & Lexicon.flagShortcut != 0 {
            let shortcutLength = Int(base.load(fromByteOffset: at + 8 + length, as: UInt8.self))
            shortcut = string(at: at + 9 + length, length: shortcutLength)
        }
        return Word(
            offset: offset,
            probability: Int(base.load(fromByteOffset: at, as: UInt8.self)),
            isOffensive: flags & Lexicon.flagOffensive != 0,
            isNotAWord: flags & Lexicon.flagNotAWord != 0,
            text: string(at: at + 8, length: length),
            shortcut: shortcut,
            bigramCount: Int(base.load(fromByteOffset: at + 2, as: UInt8.self)),
            bigramStart: Int(UInt32(littleEndian: base.loadUnaligned(fromByteOffset: at + 4, as: UInt32.self))))
    }

    private func nextWordOffset(after offset: Int) -> Int {
        let at = wordsOffset + offset
        let flags = base.load(fromByteOffset: at + 1, as: UInt8.self)
        let length = Int(base.load(fromByteOffset: at + 3, as: UInt8.self))
        var next = offset + 8 + length
        if flags & Lexicon.flagShortcut != 0 {
            next += 1 + Int(base.load(fromByteOffset: at + 8 + length, as: UInt8.self))
        }
        return next
    }

    private func string(at: Int, length: Int) -> String {
        String(decoding: UnsafeRawBufferPointer(start: base + at, count: length), as: UTF8.self)
    }

    /// Next words after `word` (or after the start of a sentence when nil),
    /// as (word offset, encoded bigram probability 0-15).
    func bigrams(after word: Word?) -> [(offset: Int, encoded: Int)] {
        let (start, count) = word.map { ($0.bigramStart, $0.bigramCount) } ?? sentenceStartBigrams
        return (0..<count).map { i in
            let at = bigramsOffset + (start + i) * 5
            return (Int(UInt32(littleEndian: base.loadUnaligned(fromByteOffset: at, as: UInt32.self))),
                    Int(base.load(fromByteOffset: at + 4, as: UInt8.self)))
        }
    }

    // MARK: - Keys

    /// LatinIME's `toBaseLowerCase` for a whole word: strips accents, lowercases.
    static func key(_ word: String) -> [UInt32] {
        word.decomposedStringWithCanonicalMapping.lowercased().unicodeScalars
            .filter { $0.properties.generalCategory != .nonspacingMark }
            .map(\.value)
    }
}

/// LatinIME `ProbabilityUtils`.
enum Probability {
    static let max = 255
    static let maxBigramEncoded = 15

    static func forBigram(unigram: Int, encodedBigram: Int) -> Int {
        let step = Float(max - unigram) / (1.5 + Float(maxBigramEncoded))
        return unigram + Int(Float(encodedBigram + 1) * step)
    }
}
