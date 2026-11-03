package com.kharagedition.yiglychecker.keyboard.core.english

import com.kharagedition.yiglychecker.keyboard.core.KeyValueStore

// Port of YiglyEnglish/LearnedWords.swift.

/**
 * Words the user insisted on (undid an autocorrection, or tapped what they typed). Stored in the
 * keyboard's preferences; never leaves the device.
 */
class LearnedWords(private val store: KeyValueStore) {
    private val key = "learnedWords.v1"
    private val limit = 5000
    private val counts = HashMap<String, Int>()

    init {
        store.getString(key)?.lineSequence()?.forEach { line ->
            val tab = line.lastIndexOf('\t')
            if (tab > 0) line.substring(tab + 1).toIntOrNull()?.let { counts[line.substring(0, tab)] = it }
        }
    }

    fun contains(word: String): Boolean = counts.containsKey(word.lowercase())

    fun count(word: String): Int = counts[word.lowercase()] ?: 0

    /** Every learned word (lowercased) with how many times it was learned. */
    val all: Map<String, Int> get() = counts

    fun learn(word: String) {
        val k = word.lowercase()
        if (k.codePointCount(0, k.length) <= 1) return
        counts[k] = (counts[k] ?: 0) + 1
        if (counts.size > limit) counts.minByOrNull { it.value }?.key?.let { counts.remove(it) }
        store.putString(key, counts.entries.joinToString("\n") { it.key + "\t" + it.value })
    }
}
