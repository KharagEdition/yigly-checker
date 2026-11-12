package com.kharagedition.yiglychecker.keyboard.core.english

import java.io.File
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.channels.FileChannel
import java.text.Normalizer

// Port of YiglyEnglish/Lexicon.swift.

/**
 * A read-only word trie with unigram probabilities, whitelist shortcuts and bigrams, read in place
 * from a memory-mapped file (or an in-memory buffer for the small user dictionary).
 *
 * Built by `iOS/Tools/EnglishDictionary/build_english_dictionary.py` (main dictionary) and
 * [TrieBuilder] (user dictionary). Layout, little-endian:
 *
 *     header (64 bytes)
 *       0  "YGLD"            4  u16 version (1)    6  u16 alphabet size
 *       8  u32 node count   12  u32 nodes offset   16  u32 words offset
 *      20  u32 words size   24  u32 bigrams offset 28  u32 bigram count
 *      32  u32 sentence-start bigram index         36  u32 sentence-start bigram count
 *      40  u32 alphabet offset                     44  u32 word count
 *     alphabet: u32 code point per key character; character index 0 is the root
 *     nodes, 12 bytes each, breadth-first so siblings are contiguous and sorted:
 *       u8 character index, u8 highest probability in the subtree,
 *       u8 child count, u8 word count, u32 first child node, u32 first word offset
 *     words, variable length, grouped by key (a node's words are consecutive):
 *       u8 probability (0-255, log scale), u8 flags (1 possibly offensive,
 *       2 has shortcut, 4 not a word: only there for its shortcut, "alot" → "a lot"),
 *       u8 bigram count, u8 UTF-8 length, u32 first bigram index, UTF-8 bytes,
 *       then if flag 2: u8 length + UTF-8 bytes of the whitelist shortcut target
 *     bigrams, 5 bytes each: u32 word offset of the next word,
 *       u8 LatinIME-encoded bigram probability (0-15)
 *
 * Keys are "base lowercase" (accents stripped, lowercased) like LatinIME's `CharUtils::toBaseLowerCase`.
 */
class Lexicon(data: ByteBuffer) {
    class LoadError(message: String) : Exception(message)

    class Word(
        val offset: Int,
        val probability: Int,
        val isOffensive: Boolean,
        val isNotAWord: Boolean,
        val text: String,
        val shortcut: String?,
        val bigramCount: Int,
        val bigramStart: Int
    )

    class Bigram(val offset: Int, val encoded: Int)

    companion object {
        const val HEADER_SIZE = 64
        const val NODE_SIZE = 12
        const val FLAG_OFFENSIVE = 1
        const val FLAG_SHORTCUT = 2
        const val FLAG_NOT_A_WORD = 4

        /** Maps [file] read-only into memory. */
        fun load(file: File): Lexicon = FileInputStream(file).use { stream ->
            Lexicon(stream.channel.map(FileChannel.MapMode.READ_ONLY, 0, file.length()))
        }

        fun fromBytes(bytes: ByteArray): Lexicon = Lexicon(ByteBuffer.wrap(bytes))

        /** LatinIME's `toBaseLowerCase` for a whole word: strips accents, lowercases. */
        fun key(word: String): IntArray =
            Normalizer.normalize(word, Normalizer.Form.NFD).lowercase().codePoints()
                .filter { Character.getType(it) != Character.NON_SPACING_MARK.toInt() }.toArray()
    }

    private val buf: ByteBuffer = data.duplicate().order(ByteOrder.LITTLE_ENDIAN)
    val byteCount: Int = buf.limit()
    val nodeCount: Int
    val wordCount: Int
    private val alphabet: IntArray
    private val nodesOffset: Int
    private val wordsOffset: Int
    private val bigramsOffset: Int
    private val sentenceStartBigrams: Int
    private val sentenceStartBigramCount: Int

    init {
        if (byteCount < HEADER_SIZE || buf.get(0) != 'Y'.code.toByte() || buf.get(3) != 'D'.code.toByte() || u16(4) != 1) {
            throw LoadError("badFormat")
        }
        nodeCount = u32(8)
        nodesOffset = u32(12)
        wordsOffset = u32(16)
        bigramsOffset = u32(24)
        sentenceStartBigrams = u32(32)
        sentenceStartBigramCount = u32(36)
        wordCount = u32(44)
        val alphabetOffset = u32(40)
        val alphabetSize = u16(6)
        alphabet = IntArray(alphabetSize + 1) { if (it == 0) 0 else u32(alphabetOffset + 4 * (it - 1)) }
        if (nodeCount <= 0 || nodesOffset + nodeCount * NODE_SIZE > byteCount || bigramsOffset + u32(28) * 5 > byteCount) {
            throw LoadError("badFormat")
        }
    }

    private fun u8(at: Int): Int = buf.get(at).toInt() and 0xFF
    private fun u16(at: Int): Int = buf.getShort(at).toInt() and 0xFFFF
    private fun u32(at: Int): Int = buf.getInt(at)

    // MARK: - Trie (fields read by node index, no allocation)

    fun nodeCodePoint(index: Int): Int {
        val c = u8(nodesOffset + index * NODE_SIZE)
        return if (c < alphabet.size) alphabet[c] else 0
    }
    fun nodeMaxProbability(index: Int): Int = u8(nodesOffset + index * NODE_SIZE + 1)
    fun nodeChildCount(index: Int): Int = u8(nodesOffset + index * NODE_SIZE + 2)
    fun nodeWordCount(index: Int): Int = u8(nodesOffset + index * NODE_SIZE + 3)
    fun nodeFirstChild(index: Int): Int = u32(nodesOffset + index * NODE_SIZE + 4)
    fun nodeFirstWord(index: Int): Int = u32(nodesOffset + index * NODE_SIZE + 8)

    /** The node reached by [key] (base-lowercase code points), or -1. */
    fun node(key: IntArray): Int {
        var current = 0
        for (cp in key) {
            val first = nodeFirstChild(current)
            val count = nodeChildCount(current)
            var next = -1
            for (i in 0 until count) if (nodeCodePoint(first + i) == cp) { next = first + i; break }
            if (next < 0) return -1
            current = next
        }
        return current
    }

    /** The words stored at [node] (all spellings sharing its key), most frequent first. */
    fun words(node: Int): List<Word> {
        val result = ArrayList<Word>()
        var offset = nodeFirstWord(node)
        repeat(nodeWordCount(node)) {
            val w = word(offset)
            result.add(w)
            offset = nextWordOffset(offset)
        }
        return result
    }

    fun words(key: IntArray): List<Word> {
        val node = node(key)
        return if (node < 0) emptyList() else words(node)
    }

    // MARK: - Words and bigrams

    fun word(offset: Int): Word {
        val at = wordsOffset + offset
        val flags = u8(at + 1)
        val length = u8(at + 3)
        var shortcut: String? = null
        if (flags and FLAG_SHORTCUT != 0) {
            val shortcutLength = u8(at + 8 + length)
            shortcut = string(at + 9 + length, shortcutLength)
        }
        return Word(
            offset = offset,
            probability = u8(at),
            isOffensive = flags and FLAG_OFFENSIVE != 0,
            isNotAWord = flags and FLAG_NOT_A_WORD != 0,
            text = string(at + 8, length),
            shortcut = shortcut,
            bigramCount = u8(at + 2),
            bigramStart = u32(at + 4)
        )
    }

    private fun nextWordOffset(offset: Int): Int {
        val at = wordsOffset + offset
        val flags = u8(at + 1)
        val length = u8(at + 3)
        var next = offset + 8 + length
        if (flags and FLAG_SHORTCUT != 0) next += 1 + u8(at + 8 + length)
        return next
    }

    private fun string(at: Int, length: Int): String {
        val bytes = ByteArray(length)
        for (i in 0 until length) bytes[i] = buf.get(at + i)
        return String(bytes, Charsets.UTF_8)
    }

    /** Next words after [word] (or after the start of a sentence when null), as (word offset, encoded bigram probability 0-15). */
    fun bigrams(word: Word?): List<Bigram> {
        val start = word?.bigramStart ?: sentenceStartBigrams
        val count = word?.bigramCount ?: sentenceStartBigramCount
        return (0 until count).map { i ->
            val at = bigramsOffset + (start + i) * 5
            Bigram(u32(at), u8(at + 4))
        }
    }
}

/** LatinIME `ProbabilityUtils`. */
object Probability {
    const val MAX = 255
    const val MAX_BIGRAM_ENCODED = 15

    fun forBigram(unigram: Int, encodedBigram: Int): Int {
        val step = (MAX - unigram).toFloat() / (1.5f + MAX_BIGRAM_ENCODED)
        return unigram + ((encodedBigram + 1).toFloat() * step).toInt()
    }
}
