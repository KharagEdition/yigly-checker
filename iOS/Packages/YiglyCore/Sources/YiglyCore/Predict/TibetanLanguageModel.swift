import Foundation

/// Reader for the `.ylm` syllable 3-gram built by tools/tibetan-lm (format
/// documented in ylm/format.py). The file is memory-mapped and read in place:
/// loading costs a few milliseconds and the pages stay clean, shared memory.
///
/// Probabilities are natural logs of an interpolated Kneser-Ney model in
/// backoff form: ln P(w | u v) = trigram if stored, else bo(u v) + ln P(w | v),
/// and ln P(w | v) = bigram if stored, else bo(v) + ln P(w).
public final class TibetanLanguageModel: @unchecked Sendable {
    public enum LoadError: Error { case badMagic, badVersion, truncated }

    public static let unk = 0
    public static let bos = 1
    static let checkpoint = 64

    public let vocabularySize: Int
    let bigramCount: Int
    let trigramCount: Int

    private let storage: NSData
    private let base: UnsafeRawPointer
    private let codebooks: [[Float]]   // uni_p, uni_bo, bi_p, bi_bo, tri_p
    private let vocabOffsets: Int, vocabBlob: Int
    private let unigram: Int
    private let bigramCtx: Int, bigramEntries: Int, checkpoints: Int
    private let trigram: Int
    private let wordOffsets: Int, wordBlob: Int
    /// ids with the best unigram probability, best first (empty-prefix candidates).
    private(set) var topUnigrams: [Int] = []
    private var index: [String: Int32] = [:]
    /// FNV-1a hashes of every syllable's scalars: a cheap first check before
    /// building a String for a lookup (the corrector tries thousands of spellings).
    private var scalarHashes: Set<UInt64> = []

    public convenience init(contentsOf url: URL) throws {
        try self.init(data: Data(contentsOf: url, options: .alwaysMapped))
    }

    public init(data: Data) throws {
        let storage = data as NSData
        let raw = storage.bytes
        self.storage = storage
        base = raw
        guard storage.length >= 68, String(decoding: Data(bytes: raw, count: 4), as: UTF8.self) == "YGLM" else {
            throw storage.length >= 68 ? LoadError.badMagic : LoadError.truncated
        }
        func header(_ offset: Int) -> Int {
            Int(UInt32(littleEndian: raw.loadUnaligned(fromByteOffset: offset, as: UInt32.self)))
        }
        guard header(4) == 1 else { throw LoadError.badVersion }
        // Header fields after magic + version, in ylm/format.py HEADER_FIELDS order.
        let h = (0..<15).map { header(8 + 4 * $0) }
        guard h[14] == storage.length else { throw LoadError.truncated }
        vocabularySize = h[0]; bigramCount = h[1]; trigramCount = h[2]
        vocabOffsets = h[5]; vocabBlob = h[6]; unigram = h[7]
        bigramCtx = h[8]; bigramEntries = h[9]; checkpoints = h[10]; trigram = h[11]
        wordOffsets = h[12]; wordBlob = h[13]
        let cbBase = h[4]
        let rawBase = raw
        codebooks = (0..<5).map { book in
            (0..<256).map { i in
                Float(bitPattern: UInt32(littleEndian: rawBase.loadUnaligned(fromByteOffset: cbBase + 4 * (256 * book + i), as: UInt32.self)))
            }
        }
        var best = Array(2..<vocabularySize)
        best.sort { uniCode($0) > uniCode($1) || (uniCode($0) == uniCode($1) && $0 < $1) }
        topUnigrams = Array(best.prefix(64))
        var map = [String: Int32](minimumCapacity: vocabularySize)
        var hashes = Set<UInt64>(minimumCapacity: vocabularySize)
        for id in 2..<vocabularySize {
            let s = syllable(id)
            map[s] = Int32(id)
            hashes.insert(Self.scalarHash(s.unicodeScalars))
        }
        index = map
        scalarHashes = hashes
    }

    // MARK: Raw field access

    @inline(__always) private func u8(_ offset: Int) -> Int { Int(base.load(fromByteOffset: offset, as: UInt8.self)) }
    @inline(__always) private func u16(_ offset: Int) -> Int {
        Int(UInt16(littleEndian: base.loadUnaligned(fromByteOffset: offset, as: UInt16.self)))
    }
    @inline(__always) private func u32(_ offset: Int) -> Int {
        Int(UInt32(littleEndian: base.loadUnaligned(fromByteOffset: offset, as: UInt32.self)))
    }

    @inline(__always) private func uniCode(_ id: Int) -> Int { u8(unigram + id) }

    // MARK: Vocabulary

    /// The id of a (normalized) syllable, or nil when it is out of vocabulary.
    public func id(of syllable: String) -> Int? {
        index[syllable].map(Int.init)
    }

    static func scalarHash<S: Sequence>(_ scalars: S) -> UInt64 where S.Element == Unicode.Scalar {
        var h: UInt64 = 0xcbf29ce484222325
        for s in scalars { h = (h ^ UInt64(s.value)) &* 0x100000001b3 }
        return h
    }

    /// False means `scalars` is certainly not a vocabulary syllable.
    public func mightContain(_ scalars: [Unicode.Scalar]) -> Bool {
        scalarHashes.contains(Self.scalarHash(scalars))
    }

    public func syllable(_ id: Int) -> String {
        let start = u32(vocabOffsets + 4 * id), end = u32(vocabOffsets + 4 * (id + 1))
        return String(decoding: UnsafeRawBufferPointer(start: base + vocabBlob + start, count: end - start), as: UTF8.self)
    }

    /// Standard syllable per the eroux rules (precomputed at build time).
    public func isStandard(_ id: Int) -> Bool { u8(unigram + 2 * vocabularySize + id) & 1 == 1 }

    /// Ids whose syllable starts with `prefix`; ids are in UTF-8 order, so this is one range.
    public func idRange(prefix: String) -> Range<Int> {
        let key = Array(prefix.utf8)
        if key.isEmpty { return 2..<vocabularySize }
        func compare(_ id: Int) -> Int {  // <0: syllable sorts before every match; >0: after
            let start = u32(vocabOffsets + 4 * id), end = u32(vocabOffsets + 4 * (id + 1))
            let n = min(end - start, key.count)
            for i in 0..<n {
                let a = Int(base.load(fromByteOffset: vocabBlob + start + i, as: UInt8.self)), b = Int(key[i])
                if a != b { return a - b }
            }
            return end - start >= key.count ? 0 : -1
        }
        var lo = 2, hi = vocabularySize
        while lo < hi { let mid = (lo + hi) / 2; if compare(mid) < 0 { lo = mid + 1 } else { hi = mid } }
        let start = lo
        hi = vocabularySize
        while lo < hi { let mid = (lo + hi) / 2; if compare(mid) <= 0 { lo = mid + 1 } else { hi = mid } }
        return start..<lo
    }

    public func unigramLogProb(_ id: Int) -> Float { codebooks[0][uniCode(id)] }

    // MARK: Context scoring

    /// Everything needed to score any next syllable after a context.
    public struct Scorer {
        let model: TibetanLanguageModel
        let backoff2: Float          // bo(v)
        let bigrams: Range<Int>      // successors of v
        let backoff3: Float          // bo(u v), 0 when (u v) has no trigrams stored
        let trigrams: Range<Int>     // successors of (u v)

        /// ln P(w | context).
        public func logProb(_ w: Int) -> Float {
            if let p = model.trigramLogProb(trigrams, w) { return p }
            if let p = model.bigramLogProb(bigrams, w) { return backoff3 + p }
            return backoff3 + backoff2 + model.unigramLogProb(w)
        }

        /// Successor ids stored for this context that fall inside `range`.
        public func listed(in range: Range<Int>, into out: inout [Int]) {
            model.successors(bigrams, wordAt: { model.bigramWord($0) }, in: range, into: &out)
            model.successors(trigrams, wordAt: { model.trigramWord($0) }, in: range, into: &out)
        }
    }

    /// Scorer for the next syllable after `history` (ids, oldest first; only
    /// the last two matter). An empty history means the start of a run.
    public func scorer(history: [Int]) -> Scorer {
        let v = history.last ?? Self.bos
        let u: Int? = history.count >= 2 ? history[history.count - 2] : (history.isEmpty ? nil : Self.bos)
        var bo2: Float = 0
        var bigrams = 0..<0
        if v != Self.unk {
            bo2 = codebooks[1][u8(unigram + vocabularySize + v)]
            bigrams = u32(bigramCtx + 4 * v)..<u32(bigramCtx + 4 * (v + 1))
        }
        var bo3: Float = 0
        var trigrams = 0..<0
        if let u, u != Self.unk, v != Self.unk, let j = bigramIndex(u, v) {
            bo3 = codebooks[3][u8(bigramEntries + 3 * bigramCount + j)]
            trigrams = trigramRange(j)
        }
        return Scorer(model: self, backoff2: bo2, bigrams: bigrams, backoff3: bo3, trigrams: trigrams)
    }

    @inline(__always) func bigramWord(_ j: Int) -> Int { u16(bigramEntries + 2 * j) }
    @inline(__always) func trigramWord(_ k: Int) -> Int { u16(trigram + 2 * k) }

    /// First index in `range` whose word is >= w (entries are sorted by word).
    private func lowerBound(_ range: Range<Int>, _ w: Int, wordAt: (Int) -> Int) -> Int {
        var lo = range.lowerBound, hi = range.upperBound
        while lo < hi { let mid = (lo + hi) / 2; if wordAt(mid) < w { lo = mid + 1 } else { hi = mid } }
        return lo
    }

    private func bigramIndex(_ u: Int, _ v: Int) -> Int? {
        let range = u32(bigramCtx + 4 * u)..<u32(bigramCtx + 4 * (u + 1))
        let j = lowerBound(range, v, wordAt: bigramWord)
        return j < range.upperBound && bigramWord(j) == v ? j : nil
    }

    private func trigramRange(_ j: Int) -> Range<Int> {
        let block = j / Self.checkpoint
        var start = u32(checkpoints + 4 * block)
        let countBase = bigramEntries + 4 * bigramCount
        for k in (block * Self.checkpoint)..<j { start += u8(countBase + k) }
        return start..<(start + u8(countBase + j))
    }

    fileprivate func bigramLogProb(_ range: Range<Int>, _ w: Int) -> Float? {
        let j = lowerBound(range, w, wordAt: bigramWord)
        guard j < range.upperBound, bigramWord(j) == w else { return nil }
        return codebooks[2][u8(bigramEntries + 2 * bigramCount + j)]
    }

    fileprivate func trigramLogProb(_ range: Range<Int>, _ w: Int) -> Float? {
        guard !range.isEmpty else { return nil }
        let k = lowerBound(range, w, wordAt: trigramWord)
        guard k < range.upperBound, trigramWord(k) == w else { return nil }
        return codebooks[4][u8(trigram + 2 * trigramCount + k)]
    }

    fileprivate func successors(_ entries: Range<Int>, wordAt: (Int) -> Int, in ids: Range<Int>, into out: inout [Int]) {
        guard !entries.isEmpty else { return }
        var k = lowerBound(entries, ids.lowerBound, wordAt: wordAt)
        while k < entries.upperBound {
            let w = wordAt(k)
            if w >= ids.upperBound { break }
            out.append(w)
            k += 1
        }
    }

    /// The `count` ids in `range` with the best unigram probability, best first.
    public func topByUnigram(in range: Range<Int>, count: Int) -> [Int] {
        if range == 2..<vocabularySize, count <= topUnigrams.count { return Array(topUnigrams.prefix(count)) }
        var best: [(code: Int, id: Int)] = []
        best.reserveCapacity(count + 1)
        for id in range {
            let code = uniCode(id)
            if best.count == count, let last = best.last, code <= last.code { continue }
            var i = best.count
            while i > 0 && best[i - 1].code < code { i -= 1 }
            best.insert((code, id), at: i)
            if best.count > count { best.removeLast() }
        }
        return best.map(\.id)
    }

    // MARK: Words

    /// Multi-syllable words starting with `first`: the remaining syllable ids
    /// and a frequency score (8 × ln count), most frequent first.
    public func words(startingWith first: Int, limit: Int = 16) -> [(rest: [Int], score: Int)] {
        var offset = wordBlob + u32(wordOffsets + 4 * first)
        let end = wordBlob + u32(wordOffsets + 4 * (first + 1))
        var out: [(rest: [Int], score: Int)] = []
        while offset < end, out.count < limit {
            let length = u8(offset), score = u8(offset + 1)
            let rest = (0..<(length - 1)).map { u16(offset + 2 + 2 * $0) }
            out.append((rest, score))
            offset += 2 + 2 * (length - 1)
        }
        return out
    }

    /// Bytes of the model file (all of it is mapped, little of it is touched per keystroke).
    public var byteCount: Int { storage.length }
}
