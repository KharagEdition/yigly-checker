package com.kharagedition.yiglychecker.keyboard.core.predict

import java.io.File
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.channels.FileChannel

// Port of YiglyCore/Predict/TibetanLanguageModel.swift.

/**
 * Reader for the `.ylm` syllable 3-gram built by tools/tibetan-lm (format documented in
 * ylm/format.py). The file is memory-mapped and read in place.
 *
 * Probabilities are natural logs of an interpolated Kneser-Ney model in backoff form:
 * ln P(w | u v) = trigram if stored, else bo(u v) + ln P(w | v), and
 * ln P(w | v) = bigram if stored, else bo(v) + ln P(w).
 */
class TibetanLanguageModel(data: ByteBuffer) {
    class LoadError(message: String) : Exception(message)

    companion object {
        const val UNK = 0
        const val BOS = 1
        private const val CHECKPOINT = 64

        fun load(file: File): TibetanLanguageModel = FileInputStream(file).use { stream ->
            TibetanLanguageModel(stream.channel.map(FileChannel.MapMode.READ_ONLY, 0, file.length()))
        }

        fun scalarHash(cps: IntArray, from: Int = 0, to: Int = cps.size): Long {
            var h = -0x340d631b7bdddcdbL  // 0xcbf29ce484222325
            for (i in from until to) h = (h xor cps[i].toLong()) * 0x100000001b3L
            return h
        }

        fun scalarHash(text: String): Long = scalarHash(text.codePoints().toArray())
    }

    private val buf: ByteBuffer = data.duplicate().order(ByteOrder.LITTLE_ENDIAN)
    val vocabularySize: Int
    internal val bigramCount: Int
    internal val trigramCount: Int
    private val codebooks: Array<FloatArray>
    private val vocabOffsets: Int
    private val vocabBlob: Int
    private val unigram: Int
    private val bigramCtx: Int
    private val bigramEntries: Int
    private val checkpoints: Int
    private val trigram: Int
    private val wordOffsets: Int
    private val wordBlob: Int
    /** ids with the best unigram probability, best first (empty-prefix candidates). */
    internal val topUnigrams: List<Int>
    private val index: HashMap<String, Int>
    private val scalarHashes: HashSet<Long>

    init {
        val length = buf.limit()
        if (length < 68) throw LoadError("truncated")
        if (buf.get(0) != 'Y'.code.toByte() || buf.get(1) != 'G'.code.toByte() ||
            buf.get(2) != 'L'.code.toByte() || buf.get(3) != 'M'.code.toByte()) throw LoadError("badMagic")
        if (u32(4) != 1) throw LoadError("badVersion")
        val h = IntArray(15) { u32(8 + 4 * it) }
        if (h[14] != length) throw LoadError("truncated")
        vocabularySize = h[0]; bigramCount = h[1]; trigramCount = h[2]
        vocabOffsets = h[5]; vocabBlob = h[6]; unigram = h[7]
        bigramCtx = h[8]; bigramEntries = h[9]; checkpoints = h[10]; trigram = h[11]
        wordOffsets = h[12]; wordBlob = h[13]
        val cbBase = h[4]
        codebooks = Array(5) { book -> FloatArray(256) { i -> buf.getFloat(cbBase + 4 * (256 * book + i)) } }
        val best = (2 until vocabularySize).sortedWith { a, b ->
            val ca = uniCode(a); val cb = uniCode(b)
            if (ca != cb) cb - ca else a - b
        }
        topUnigrams = best.take(64)
        val map = HashMap<String, Int>(vocabularySize * 2)
        val hashes = HashSet<Long>(vocabularySize * 2)
        for (id in 2 until vocabularySize) {
            val s = syllable(id)
            map[s] = id
            hashes.add(scalarHash(s))
        }
        index = map
        scalarHashes = hashes
    }

    // MARK: Raw field access

    private fun u8(offset: Int): Int = buf.get(offset).toInt() and 0xFF
    private fun u16(offset: Int): Int = buf.getShort(offset).toInt() and 0xFFFF
    private fun u32(offset: Int): Int = buf.getInt(offset)
    private fun uniCode(id: Int): Int = u8(unigram + id)

    // MARK: Vocabulary

    /** The id of a (normalized) syllable, or null when it is out of vocabulary. */
    fun id(syllable: String): Int? = index[syllable]

    /** False means [cps] is certainly not a vocabulary syllable. */
    fun mightContain(cps: IntArray): Boolean = scalarHashes.contains(scalarHash(cps))

    fun syllable(id: Int): String {
        val start = u32(vocabOffsets + 4 * id)
        val end = u32(vocabOffsets + 4 * (id + 1))
        val bytes = ByteArray(end - start)
        for (i in bytes.indices) bytes[i] = buf.get(vocabBlob + start + i)
        return String(bytes, Charsets.UTF_8)
    }

    /** Standard syllable per the eroux rules (precomputed at build time). */
    fun isStandard(id: Int): Boolean = u8(unigram + 2 * vocabularySize + id) and 1 == 1

    /** Ids whose syllable starts with [prefix]; ids are in UTF-8 order, so this is one range. */
    fun idRange(prefix: String): IntRange {
        val key = prefix.toByteArray(Charsets.UTF_8)
        if (key.isEmpty()) return 2 until vocabularySize
        fun compare(id: Int): Int {
            val start = u32(vocabOffsets + 4 * id)
            val end = u32(vocabOffsets + 4 * (id + 1))
            val n = minOf(end - start, key.size)
            for (i in 0 until n) {
                val a = buf.get(vocabBlob + start + i).toInt() and 0xFF
                val b = key[i].toInt() and 0xFF
                if (a != b) return a - b
            }
            return if (end - start >= key.size) 0 else -1
        }
        var lo = 2
        var hi = vocabularySize
        while (lo < hi) { val mid = (lo + hi) / 2; if (compare(mid) < 0) lo = mid + 1 else hi = mid }
        val start = lo
        hi = vocabularySize
        while (lo < hi) { val mid = (lo + hi) / 2; if (compare(mid) <= 0) lo = mid + 1 else hi = mid }
        return start until lo
    }

    fun unigramLogProb(id: Int): Float = codebooks[0][uniCode(id)]

    // MARK: Context scoring

    /** Everything needed to score any next syllable after a context. */
    inner class Scorer internal constructor(
        private val backoff2: Float,
        private val bigrams: IntRange,
        private val backoff3: Float,
        private val trigrams: IntRange
    ) {
        /** ln P(w | context). */
        fun logProb(w: Int): Float {
            trigramLogProb(trigrams, w)?.let { return it }
            bigramLogProb(bigrams, w)?.let { return backoff3 + it }
            return backoff3 + backoff2 + unigramLogProb(w)
        }

        /** Successor ids stored for this context that fall inside [range]. */
        fun listed(range: IntRange, out: MutableList<Int>) {
            successors(bigrams, ::bigramWord, range, out)
            successors(trigrams, ::trigramWord, range, out)
        }
    }

    /** Scorer for the next syllable after [history] (ids, oldest first; only the last two matter). */
    fun scorer(history: List<Int>): Scorer {
        val v = history.lastOrNull() ?: BOS
        val u: Int? = if (history.size >= 2) history[history.size - 2] else if (history.isEmpty()) null else BOS
        var bo2 = 0f
        var bigrams = IntRange.EMPTY
        if (v != UNK) {
            bo2 = codebooks[1][u8(unigram + vocabularySize + v)]
            bigrams = u32(bigramCtx + 4 * v) until u32(bigramCtx + 4 * (v + 1))
        }
        var bo3 = 0f
        var trigrams = IntRange.EMPTY
        if (u != null && u != UNK && v != UNK) {
            val j = bigramIndex(u, v)
            if (j != null) {
                bo3 = codebooks[3][u8(bigramEntries + 3 * bigramCount + j)]
                trigrams = trigramRange(j)
            }
        }
        return Scorer(bo2, bigrams, bo3, trigrams)
    }

    private fun bigramWord(j: Int): Int = u16(bigramEntries + 2 * j)
    private fun trigramWord(k: Int): Int = u16(trigram + 2 * k)

    /** First index in [range] whose word is >= w (entries are sorted by word). */
    private inline fun lowerBound(range: IntRange, w: Int, wordAt: (Int) -> Int): Int {
        var lo = range.first
        var hi = range.last + 1
        while (lo < hi) { val mid = (lo + hi) / 2; if (wordAt(mid) < w) lo = mid + 1 else hi = mid }
        return lo
    }

    private fun bigramIndex(u: Int, v: Int): Int? {
        val range = u32(bigramCtx + 4 * u) until u32(bigramCtx + 4 * (u + 1))
        if (range.isEmpty()) return null
        val j = lowerBound(range, v, ::bigramWord)
        return if (j <= range.last && bigramWord(j) == v) j else null
    }

    private fun trigramRange(j: Int): IntRange {
        val block = j / CHECKPOINT
        var start = u32(checkpoints + 4 * block)
        val countBase = bigramEntries + 4 * bigramCount
        for (k in (block * CHECKPOINT) until j) start += u8(countBase + k)
        return start until (start + u8(countBase + j))
    }

    private fun bigramLogProb(range: IntRange, w: Int): Float? {
        if (range.isEmpty()) return null
        val j = lowerBound(range, w, ::bigramWord)
        if (j > range.last || bigramWord(j) != w) return null
        return codebooks[2][u8(bigramEntries + 2 * bigramCount + j)]
    }

    private fun trigramLogProb(range: IntRange, w: Int): Float? {
        if (range.isEmpty()) return null
        val k = lowerBound(range, w, ::trigramWord)
        if (k > range.last || trigramWord(k) != w) return null
        return codebooks[4][u8(trigram + 2 * trigramCount + k)]
    }

    private inline fun successors(entries: IntRange, wordAt: (Int) -> Int, ids: IntRange, out: MutableList<Int>) {
        if (entries.isEmpty()) return
        var k = lowerBound(entries, ids.first, wordAt)
        while (k <= entries.last) {
            val w = wordAt(k)
            if (w > ids.last) break
            out.add(w)
            k++
        }
    }

    /** The [count] ids in [range] with the best unigram probability, best first. */
    fun topByUnigram(range: IntRange, count: Int): List<Int> {
        if (range.first == 2 && range.last == vocabularySize - 1 && count <= topUnigrams.size) return topUnigrams.take(count)
        val best = ArrayList<IntArray>(count + 1)  // [code, id]
        for (id in range) {
            val code = uniCode(id)
            if (best.size == count && best.isNotEmpty() && code <= best.last()[0]) continue
            var i = best.size
            while (i > 0 && best[i - 1][0] < code) i--
            best.add(i, intArrayOf(code, id))
            if (best.size > count) best.removeAt(best.size - 1)
        }
        return best.map { it[1] }
    }

    // MARK: Words

    data class WordEntry(val rest: List<Int>, val score: Int)

    /** Multi-syllable words starting with [first]: the remaining syllable ids and a frequency score, most frequent first. */
    fun words(startingWith: Int, limit: Int = 16): List<WordEntry> {
        var offset = wordBlob + u32(wordOffsets + 4 * startingWith)
        val end = wordBlob + u32(wordOffsets + 4 * (startingWith + 1))
        val out = ArrayList<WordEntry>()
        while (offset < end && out.size < limit) {
            val length = u8(offset)
            val score = u8(offset + 1)
            val rest = (0 until (length - 1)).map { u16(offset + 2 + 2 * it) }
            out.add(WordEntry(rest, score))
            offset += 2 + 2 * (length - 1)
        }
        return out
    }

    /** Bytes of the model file. */
    val byteCount: Int get() = buf.limit()
}
