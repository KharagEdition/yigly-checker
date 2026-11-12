import Foundation

/// Writes the `Lexicon` layout in memory, for the user dictionary (words the
/// user taught the keyboard). Unigrams only: no bigrams or shortcuts. The main
/// dictionary is built offline by `build_english_dictionary.py` in the same layout.
enum TrieBuilder {

    static func build(_ entries: [(word: String, probability: Int)]) -> [UInt8] {
        let words = entries
            .map { (word: $0.word, key: Lexicon.key($0.word), probability: min(max($0.probability, 0), 255)) }
            .filter { !$0.key.isEmpty && $0.key.count < 48 && $0.word.utf8.count < 256 }
            // Same key → consecutive, most probable first (a node points at its first word).
            .sorted { $0.key != $1.key ? $0.key.lexicographicallyPrecedes($1.key) : $0.probability > $1.probability }
        let alphabet = Array(Set(words.flatMap(\.key))).sorted()
        let charIndex = Dictionary(uniqueKeysWithValues: alphabet.enumerated().map { ($1, $0 + 1) })

        var wordBlob: [UInt8] = []
        var wordOffsets: [Int] = []
        for entry in words {
            wordOffsets.append(wordBlob.count)
            let utf8 = Array(entry.word.utf8)
            wordBlob += [UInt8(entry.probability), 0, 0, UInt8(utf8.count), 0, 0, 0, 0] + utf8
        }

        final class TrieNode {
            var children: [UInt32: TrieNode] = [:]
            var words: [Int] = []
            var maxProbability = 0
        }
        let root = TrieNode()
        for (i, entry) in words.enumerated() {
            var node = root
            node.maxProbability = max(node.maxProbability, entry.probability)
            for codePoint in entry.key {
                if node.children[codePoint] == nil { node.children[codePoint] = TrieNode() }
                node = node.children[codePoint]!
                node.maxProbability = max(node.maxProbability, entry.probability)
            }
            node.words.append(i)
        }

        // Breadth-first so siblings are contiguous.
        var order: [(node: TrieNode, char: Int)] = [(root, 0)]
        var firstChild: [Int] = []
        var index = 0
        while index < order.count {
            let node = order[index].node
            firstChild.append(order.count)
            for codePoint in node.children.keys.sorted() {
                order.append((node.children[codePoint]!, charIndex[codePoint]!))
            }
            index += 1
        }
        var nodeBlob: [UInt8] = []
        for (i, (node, char)) in order.enumerated() {
            nodeBlob += [UInt8(char), UInt8(node.maxProbability),
                         UInt8(min(node.children.count, 255)), UInt8(min(node.words.count, 255))]
            nodeBlob += le32(firstChild[i]) + le32(node.words.first.map { wordOffsets[$0] } ?? 0)
        }

        let alphabetBlob = alphabet.flatMap { le32(Int($0)) }
        let alphabetOffset = Lexicon.headerSize
        let nodesOffset = alphabetOffset + alphabetBlob.count
        let wordsOffset = nodesOffset + nodeBlob.count
        let bigramsOffset = wordsOffset + wordBlob.count
        var header: [UInt8] = Array("YGLD".utf8) + le16(1) + le16(alphabet.count)
        header += [order.count, nodesOffset, wordsOffset, wordBlob.count, bigramsOffset,
                   0, 0, 0, alphabetOffset, words.count].flatMap(le32)
        header += [UInt8](repeating: 0, count: Lexicon.headerSize - header.count)
        return header + alphabetBlob + nodeBlob + wordBlob
    }

    private static func le16(_ value: Int) -> [UInt8] {
        [UInt8(value & 0xFF), UInt8((value >> 8) & 0xFF)]
    }

    private static func le32(_ value: Int) -> [UInt8] {
        (0..<4).map { UInt8((value >> (8 * $0)) & 0xFF) }
    }
}
