package com.kharagedition.yiglychecker.keyboard.core.english

// Port of YiglyEnglish/TrieBuilder.swift.

/**
 * Writes the [Lexicon] layout in memory, for the user dictionary (words the user taught the
 * keyboard). Unigrams only: no bigrams or shortcuts.
 */
object TrieBuilder {
    private class Entry(val word: String, val key: IntArray, val probability: Int)

    private class TrieNode {
        val children = HashMap<Int, TrieNode>()
        val words = ArrayList<Int>()
        var maxProbability = 0
    }

    fun build(entries: List<Pair<String, Int>>): ByteArray {
        val words = entries
            .map { Entry(it.first, Lexicon.key(it.first), it.second.coerceIn(0, 255)) }
            .filter { it.key.isNotEmpty() && it.key.size < 48 && it.word.toByteArray(Charsets.UTF_8).size < 256 }
            // Same key → consecutive, most probable first (a node points at its first word).
            .sortedWith { a, b -> val c = compareKeys(a.key, b.key); if (c != 0) c else b.probability - a.probability }
        val alphabet = words.flatMap { it.key.toList() }.toSortedSet().toList()
        val charIndex = HashMap<Int, Int>().apply { alphabet.forEachIndexed { i, cp -> put(cp, i + 1) } }

        val wordBlob = ArrayList<Byte>()
        val wordOffsets = ArrayList<Int>()
        for (entry in words) {
            wordOffsets.add(wordBlob.size)
            val utf8 = entry.word.toByteArray(Charsets.UTF_8)
            wordBlob.addAll(listOf(entry.probability.toByte(), 0, 0, utf8.size.toByte(), 0, 0, 0, 0))
            wordBlob.addAll(utf8.toList())
        }

        val root = TrieNode()
        words.forEachIndexed { i, entry ->
            var node = root
            node.maxProbability = maxOf(node.maxProbability, entry.probability)
            for (cp in entry.key) {
                node = node.children.getOrPut(cp) { TrieNode() }
                node.maxProbability = maxOf(node.maxProbability, entry.probability)
            }
            node.words.add(i)
        }

        // Breadth-first so siblings are contiguous.
        val order = ArrayList<Pair<TrieNode, Int>>().apply { add(Pair(root, 0)) }
        val firstChild = ArrayList<Int>()
        var index = 0
        while (index < order.size) {
            val node = order[index].first
            firstChild.add(order.size)
            for (cp in node.children.keys.sorted()) order.add(Pair(node.children[cp]!!, charIndex[cp]!!))
            index++
        }
        val nodeBlob = ArrayList<Byte>()
        order.forEachIndexed { i, (node, char) ->
            nodeBlob.add(char.toByte()); nodeBlob.add(node.maxProbability.toByte())
            nodeBlob.add(minOf(node.children.size, 255).toByte()); nodeBlob.add(minOf(node.words.size, 255).toByte())
            nodeBlob.addAll(le32(firstChild[i])); nodeBlob.addAll(le32(node.words.firstOrNull()?.let { wordOffsets[it] } ?: 0))
        }

        val alphabetBlob = alphabet.flatMap { le32(it) }
        val alphabetOffset = Lexicon.HEADER_SIZE
        val nodesOffset = alphabetOffset + alphabetBlob.size
        val wordsOffset = nodesOffset + nodeBlob.size
        val bigramsOffset = wordsOffset + wordBlob.size
        val header = ArrayList<Byte>()
        header.addAll("YGLD".toByteArray(Charsets.US_ASCII).toList())
        header.addAll(le16(1)); header.addAll(le16(alphabet.size))
        for (v in listOf(order.size, nodesOffset, wordsOffset, wordBlob.size, bigramsOffset, 0, 0, 0, alphabetOffset, words.size)) header.addAll(le32(v))
        while (header.size < Lexicon.HEADER_SIZE) header.add(0)
        return (header + alphabetBlob + nodeBlob + wordBlob).toByteArray()
    }

    private fun compareKeys(a: IntArray, b: IntArray): Int {
        val n = minOf(a.size, b.size)
        for (i in 0 until n) if (a[i] != b[i]) return a[i] - b[i]
        return a.size - b.size
    }

    private fun le16(value: Int): List<Byte> = listOf((value and 0xFF).toByte(), ((value shr 8) and 0xFF).toByte())
    private fun le32(value: Int): List<Byte> = (0 until 4).map { ((value shr (8 * it)) and 0xFF).toByte() }
}
