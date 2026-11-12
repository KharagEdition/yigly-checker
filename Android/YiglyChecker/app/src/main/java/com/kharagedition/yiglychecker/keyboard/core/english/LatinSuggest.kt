package com.kharagedition.yiglychecker.keyboard.core.english

import java.text.Normalizer

// A Kotlin port of the typing path of the AOSP LatinIME suggestion core
// (native/jni/src/suggest: core/suggest.cpp, policyimpl/typing/typing_traversal.h,
// typing_weighting.h, typing_scoring.h, scoring_params.cpp), Apache-2.0,
// https://android.googlesource.com/platform/packages/inputmethods/LatinIME,
// via the Swift port in iOS/Packages/YiglyCore/Sources/YiglyEnglish/LatinSuggest.swift.
//
// The search walks the dictionary trie with a beam of "dic nodes", each a path through the trie
// aligned to the typed letters. Every step adds a spatial cost and, at word ends, a language cost.
// Lower total cost = better suggestion. See the Swift file for the list of deliberate differences
// from LatinIME; this port follows the Swift one step for step.

/** `ScoringParams` (scoring_params.cpp), unchanged. */
internal object ScoringParams {
    const val maxSpatialDistance = 1.0f
    const val autocorrectOutputThreshold = 1.0f
    const val exactMatchPromotion = 1.1f
    const val perfectMatchPromotion = 1.1f
    const val caseErrorPenaltyForExactMatch = 0.01f
    const val accentErrorPenaltyForExactMatch = 0.02f
    const val maxCacheDicNodeSize = 170
    const val maxCacheDicNodeSizeForSinglePoint = 310
    const val distanceWeightLength = 0.1524f
    const val proximityCost = 0.0694f
    const val firstCharProximityCost = 0.072f
    const val firstProximityCost = 0.07788f
    const val intentionalOmissionCost = 0.1f
    const val omissionCost = 0.467f
    const val omissionCostSameChar = 0.345f
    const val omissionCostFirstChar = 0.5256f
    const val insertionCost = 0.7248f
    const val terminalInsertionCost = 0.8128f
    const val insertionCostSameChar = 0.5508f
    const val insertionCostProximityChar = 0.674f
    const val insertionCostFirstChar = 0.639f
    const val transpositionCost = 0.5608f
    const val additionalProximityCost = 0.37972f
    const val substitutionCost = 0.3806f
    const val distanceWeightLanguage = 1.1214f
    const val costFirstCompletion = 0.4836f
    const val costCompletion = 0.00624f
    const val hasProximityTerminalCost = 0.0683f
    const val hasEditCorrectionTerminalCost = 0.0362f
    const val typingBaseOutputScore = 1.0f
    const val typingMaxOutputScorePerInput = 0.1f
    const val normalizedSpatialDistanceThresholdForEdit = 0.095f
}

/** `ErrorTypeUtils` bit set. */
internal object ErrorTypes {
    const val WRONG_CASE = 0x1
    const val MISSING_ACCENT = 0x2
    const val WRONG_ACCENT = 0x8
    const val INTENTIONAL_OMISSION = 0x20
    const val EDIT_CORRECTION = 0x40
    const val PROXIMITY_CORRECTION = 0x80
    const val COMPLETION = 0x100

    private const val TREATED_AS_EXACT_MATCH = WRONG_CASE or MISSING_ACCENT

    fun isExactMatch(e: Int): Boolean = e and TREATED_AS_EXACT_MATCH.inv() == 0
    fun isExactMatchWithIntentionalOmission(e: Int): Boolean = e and (TREATED_AS_EXACT_MATCH or INTENTIONAL_OMISSION).inv() == 0
    fun isPerfectMatch(e: Int): Boolean = e == 0
}

/** One suggestion out of the search, scored like LatinIME (`score` is `calculateFinalScore` scaled by 1,000,000). */
class ScoredWord(
    val text: String,
    val score: Int,
    val kind: Kind,
    internal val errors: Int,
    val probability: Int,
    val isOffensive: Boolean
) {
    enum class Kind { WORD, SHORTCUT, WHITELIST }

    val isExactMatch: Boolean get() = kind == Kind.WORD && ErrorTypes.isExactMatch(errors)
    val isCompletion: Boolean get() = errors and ErrorTypes.COMPLETION != 0
}

/** The typing search over one [Lexicon]. */
internal class LatinSuggest(
    private val lexicon: Lexicon,
    private val input: ProximityState,
    /** Probability of each word in this context (bigram after the previous word); words not in here use their unigram probability. */
    private val contextProbability: Map<Int, Int>
) {
    companion object {
        const val OUTPUT_SCALE = 1_000_000f  // SUGGEST_INTERFACE_OUTPUT_SCALE
        const val MAX_RESULTS = 18
        const val MAX_WORD_LENGTH = 48
    }

    private enum class Correction {
        MATCH, COMPLETION, OMISSION, ADDITIONAL_PROXIMITY, SUBSTITUTION, INSERTION, TRANSPOSITION, TERMINAL_INSERTION
    }

    private class DicNode(
        var trieIndex: Int,
        var codePoint: Int,
        var childCount: Int,
        var firstChild: Int,
        var wordCount: Int,
        var maxProbability: Int
    ) {
        var depth = 0
        var inputIndex = 0
        var spatial = 0f
        var language = 0f
        var errors = 0
        var proximityCount = 0
        var editCount = 0
        var completionCount = 0

        val compound: Float get() = spatial + language

        fun child(lexicon: Lexicon, index: Int): DicNode {
            val c = DicNode(index, lexicon.nodeCodePoint(index), lexicon.nodeChildCount(index),
                lexicon.nodeFirstChild(index), lexicon.nodeWordCount(index), lexicon.nodeMaxProbability(index))
            c.depth = depth + 1
            c.inputIndex = inputIndex
            c.spatial = spatial
            c.language = language
            c.errors = errors
            c.proximityCount = proximityCount
            c.editCount = editCount
            c.completionCount = completionCount
            return c
        }

        fun copy(): DicNode {
            val c = DicNode(trieIndex, codePoint, childCount, firstChild, wordCount, maxProbability)
            c.depth = depth; c.inputIndex = inputIndex; c.spatial = spatial; c.language = language
            c.errors = errors; c.proximityCount = proximityCount; c.editCount = editCount; c.completionCount = completionCount
            return c
        }

        fun isCompletion(inputSize: Int) = inputIndex >= inputSize
        fun canDoLookAheadCorrection(inputSize: Int) = inputIndex < inputSize - 1
        val normalizedSpatialDistance: Float get() = spatial / (inputIndex + 1)
        val canBeIntentionalOmission: Boolean get() = ProximityState.isIntentionalOmission(codePoint)
        /** `DicNode::isZeroCostOmission`: skipping an apostrophe is free. */
        val isZeroCostOmission: Boolean get() = codePoint == 0x27
        val hasMatchedOrProximityCodePoints: Boolean get() = editCount + completionCount < depth
    }

    private val inputSize: Int get() = input.size

    private fun root(): DicNode = DicNode(0, lexicon.nodeCodePoint(0), lexicon.nodeChildCount(0),
        lexicon.nodeFirstChild(0), lexicon.nodeWordCount(0), lexicon.nodeMaxProbability(0))

    // MARK: - Search (Suggest::getSuggestions)

    fun run(): List<ScoredWord> {
        if (inputSize <= 0 || inputSize >= MAX_WORD_LENGTH) return emptyList()
        val capacity = if (inputSize <= 1) ScoringParams.maxCacheDicNodeSizeForSinglePoint else ScoringParams.maxCacheDicNodeSize
        val results = HashMap<String, ScoredWord>()
        var active: List<DicNode> = listOf(root())
        while (active.isNotEmpty()) {
            val next = Beam(capacity)
            for (node in active) expand(node, next, results)
            active = next.nodes()
        }
        return results.values
            .sortedWith { a, b -> if (a.score != b.score) b.score.compareTo(a.score) else a.text.compareTo(b.text) }
            .take(MAX_RESULTS)
    }

    /** `Suggest::expandCurrentDicNodes` for one node. */
    private fun expand(node: DicNode, next: Beam, results: HashMap<String, ScoredWord>) {
        if (node.depth > MAX_WORD_LENGTH - 3) return
        val isCompletion = node.isCompletion(inputSize)
        val allowsErrorCorrections = node.normalizedSpatialDistance < ScoringParams.normalizedSpatialDistanceThresholdForEdit
        for (i in 0 until node.childCount) {
            val child = node.child(lexicon, node.firstChild + i)
            if (isCompletion) {
                weightChild(child)
                processExpanded(child, next, results)
                continue
            }
            if (isOmission(node, child, allowsErrorCorrections)) processOmission(child, next, results)
            when (input.proximityType(node.inputIndex, child.codePoint)) {
                ProximityType.MATCH, ProximityType.PROXIMITY -> {
                    weightChild(child)
                    processExpanded(child, next, results)
                }
                ProximityType.ADDITIONAL_PROXIMITY -> if (allowsErrorCorrections) {
                    addCost(Correction.ADDITIONAL_PROXIMITY, node, child)
                    processExpanded(child, next, results)
                }
                ProximityType.SUBSTITUTION -> if (allowsErrorCorrections) {
                    addCost(Correction.SUBSTITUTION, node, child)
                    processExpanded(child, next, results)
                }
            }
        }
        if (allowsErrorCorrections && node.canDoLookAheadCorrection(inputSize)) {
            processTransposition(node, next, results)
            processInsertion(node, next, results)
        }
    }

    /** `TypingTraversal::isOmission`. */
    private fun isOmission(node: DicNode, child: DicNode, allowsErrorCorrections: Boolean): Boolean {
        if (!(allowsErrorCorrections || child.canBeIntentionalOmission)) return false
        if (node.isCompletion(inputSize)) return false
        if (node.canBeIntentionalOmission) return true
        return child.codePoint != input.primary[node.inputIndex]
    }

    /** `Suggest::weightChildNode`. */
    private fun weightChild(node: DicNode) {
        addCost(if (node.isCompletion(inputSize)) Correction.COMPLETION else Correction.MATCH, null, node)
    }

    /** `Suggest::processExpandedDicNode`. */
    private fun processExpanded(node: DicNode, next: Beam, results: HashMap<String, ScoredWord>) {
        processTerminal(node, results)
        if (node.childCount > 0) next.push(node, priority(node))
    }

    /** `Suggest::processDicNodeAsOmission`: the dictionary letter at [omitted] was not typed ("ths" → "this"). */
    private fun processOmission(omitted: DicNode, next: Beam, results: HashMap<String, ScoredWord>) {
        for (i in 0 until omitted.childCount) {
            val child = omitted.child(lexicon, omitted.firstChild + i)
            addCost(Correction.OMISSION, omitted, child)
            weightChild(child)
            if (!input.isMatchOrProximity(omitted.inputIndex, child.codePoint)) continue
            processExpanded(child, next, results)
        }
    }

    /** `Suggest::processDicNodeAsInsertion`: an extra letter was typed ("thiis" → "this"). */
    private fun processInsertion(node: DicNode, next: Beam, results: HashMap<String, ScoredWord>) {
        val nextTyped = input.primary[node.inputIndex + 1]
        for (i in 0 until node.childCount) {
            val index = node.firstChild + i
            if (lexicon.nodeCodePoint(index) != nextTyped) continue
            val child = node.child(lexicon, index)
            addCost(Correction.INSERTION, node, child)
            processExpanded(child, next, results)
        }
    }

    /** `Suggest::processDicNodeAsTransposition`: two letters swapped ("thsi" → "this"). */
    private fun processTransposition(node: DicNode, next: Beam, results: HashMap<String, ScoredWord>) {
        for (i in 0 until node.childCount) {
            val index1 = node.firstChild + i
            if (lexicon.nodeChildCount(index1) <= 0 || !input.isMatchOrProximity(node.inputIndex + 1, lexicon.nodeCodePoint(index1))) continue
            val child1 = node.child(lexicon, index1)
            for (j in 0 until child1.childCount) {
                val index2 = child1.firstChild + j
                if (!input.isMatchOrProximity(node.inputIndex, lexicon.nodeCodePoint(index2))) continue
                val child2 = child1.child(lexicon, index2)
                addCost(Correction.TRANSPOSITION, child1, child2)
                processExpanded(child2, next, results)
            }
        }
    }

    /** `Suggest::processTerminalDicNode` + `SuggestionsOutputUtils::outputSuggestionsOfDicNode`. */
    private fun processTerminal(node: DicNode, results: HashMap<String, ScoredWord>) {
        if (node.wordCount <= 0 || !node.hasMatchedOrProximityCodePoints || node.compound >= ProximityState.NOT_ON_KEYBOARD) return
        val terminal = node.copy()
        if (terminal.inputIndex < inputSize) addCost(Correction.TERMINAL_INSERTION, null, terminal)
        // CT_TERMINAL spatial part (TypingWeighting::getTerminalSpatialCost).
        if (terminal.proximityCount > 0) terminal.spatial += ScoringParams.hasProximityTerminalCost
        if (terminal.editCount > 0) terminal.spatial += ScoringParams.hasEditCorrectionTerminalCost

        val sameKeyAsTyped = ErrorTypes.isExactMatch(terminal.errors) && node.depth == inputSize
        for (word in lexicon.words(node.trieIndex)) {
            val probability = contextProbability[word.offset] ?: word.probability
            val improbability = (Probability.MAX - probability).toFloat() / Probability.MAX.toFloat()
            var errors = terminal.errors
            if (sameKeyAsTyped) errors = errors or caseAndAccentErrors(word.text)
            val compound = terminal.compound + improbability * ScoringParams.distanceWeightLanguage
            val score = finalScore(compound, errors, probability == 0)

            // SuggestionsOutputUtils::shouldBlockWord: offensive words only when typed exactly.
            if (!word.isNotAWord && (!word.isOffensive || ErrorTypes.isExactMatch(errors))) {
                add(ScoredWord(word.text, score, ScoredWord.Kind.WORD, errors, probability, word.isOffensive), results)
            }
            // SuggestionsOutputUtils::outputShortcuts.
            val shortcut = word.shortcut
            if (shortcut != null) {
                val whitelisted = sameKeyAsTyped && word.text.lowercase() == input.typed.lowercase()
                add(ScoredWord(shortcut, if (whitelisted) Int.MAX_VALUE else score - 1,
                    if (whitelisted) ScoredWord.Kind.WHITELIST else ScoredWord.Kind.SHORTCUT, errors, probability, false), results)
            }
        }
    }

    private fun add(word: ScoredWord, results: HashMap<String, ScoredWord>) {
        val existing = results[word.text]
        if (existing != null && existing.score >= word.score) return
        results[word.text] = word
    }

    private fun stripAccents(s: String): String {
        val cps = Normalizer.normalize(s, Normalizer.Form.NFD).codePoints()
            .filter { Character.getType(it) != Character.NON_SPACING_MARK.toInt() }.toArray()
        return String(cps, 0, cps.size)
    }

    /** `TypingWeighting::getErrorType` for CT_MATCH, applied to the whole word. */
    private fun caseAndAccentErrors(word: String): Int {
        val typed = input.typed
        if (word == typed) return 0
        if (word.lowercase() == typed.lowercase()) return ErrorTypes.WRONG_CASE
        // Same base letters, so the accents differ (and maybe the case too).
        var errors = if (stripAccents(typed) == typed) ErrorTypes.MISSING_ACCENT else ErrorTypes.WRONG_ACCENT
        if (stripAccents(word) != stripAccents(typed)) errors = errors or ErrorTypes.WRONG_CASE
        return errors
    }

    /** `TypingScoring::calculateFinalScore` (boostExactMatches on, no forced commit). */
    private fun finalScore(compound: Float, errors: Int, hasProbabilityZero: Boolean): Int {
        val maxDistance = ScoringParams.distanceWeightLanguage + inputSize * ScoringParams.typingMaxOutputScorePerInput
        var score = ScoringParams.typingBaseOutputScore - compound / maxDistance
        if (hasProbabilityZero) {
            if (ErrorTypes.isPerfectMatch(errors)) score += ScoringParams.perfectMatchPromotion
        } else if (ErrorTypes.isExactMatch(errors)) {
            score += ScoringParams.exactMatchPromotion
            if (errors and ErrorTypes.WRONG_CASE != 0) score -= ScoringParams.caseErrorPenaltyForExactMatch
            if (errors and ErrorTypes.MISSING_ACCENT != 0) score -= ScoringParams.accentErrorPenaltyForExactMatch
        }
        return (score * OUTPUT_SCALE).toInt()
    }

    /** Beam order: exact matches first (`DicNode::compare`), then cost plus the language cost of the most probable word below the node. */
    private fun priority(node: DicNode): Float {
        val lookahead = (Probability.MAX - node.maxProbability).toFloat() / Probability.MAX.toFloat() * ScoringParams.distanceWeightLanguage
        return node.compound + lookahead + (if (ErrorTypes.isExactMatch(node.errors)) 0f else 1000f)
    }

    // MARK: - Costs (Weighting::addCostAndForwardInputIndex, TypingWeighting)

    private fun addCost(correction: Correction, parent: DicNode?, node: DicNode) {
        var spatial = 0f
        var errors = 0
        var forward = 0
        when (correction) {
            Correction.MATCH -> {
                spatial = matchedCost(node)
                if (input.primary[node.inputIndex] != node.codePoint) errors = ErrorTypes.PROXIMITY_CORRECTION
                forward = 1
            }
            Correction.COMPLETION -> {
                spatial = if (node.inputIndex == inputSize) ScoringParams.costFirstCompletion else ScoringParams.costCompletion
                errors = ErrorTypes.COMPLETION
                forward = 1
            }
            Correction.OMISSION -> {
                spatial = omissionCost(parent!!, node)
                errors = if (parent.canBeIntentionalOmission) ErrorTypes.INTENTIONAL_OMISSION else ErrorTypes.EDIT_CORRECTION
            }
            Correction.ADDITIONAL_PROXIMITY -> {
                spatial = ScoringParams.additionalProximityCost + matchedCost(node)
                errors = ErrorTypes.PROXIMITY_CORRECTION
                forward = 1
            }
            Correction.SUBSTITUTION -> {
                spatial = ScoringParams.substitutionCost + matchedCost(node)
                errors = ErrorTypes.EDIT_CORRECTION or ErrorTypes.PROXIMITY_CORRECTION
                forward = 1
            }
            Correction.INSERTION -> {
                spatial = insertionCost(parent!!, node)
                errors = ErrorTypes.EDIT_CORRECTION
                forward = 2
            }
            Correction.TRANSPOSITION -> {
                spatial = transpositionCost(parent!!, node)
                errors = ErrorTypes.EDIT_CORRECTION
                forward = 2
            }
            Correction.TERMINAL_INSERTION -> {
                spatial = ScoringParams.terminalInsertionCost * (inputSize - node.inputIndex)
                errors = ErrorTypes.EDIT_CORRECTION
                forward = 1
            }
        }
        node.inputIndex += forward
        node.spatial += spatial
        node.errors = node.errors or errors
        if (errors and ErrorTypes.EDIT_CORRECTION != 0) node.editCount++
        if (errors and ErrorTypes.PROXIMITY_CORRECTION != 0) node.proximityCount++
        if (errors and ErrorTypes.COMPLETION != 0) node.completionCount++
    }

    /** `TypingWeighting::getMatchedCost` (touch position correction off: sweet-spot factor = min(1.2, distance)). */
    private fun matchedCost(node: DicNode): Float {
        val pointIndex = node.inputIndex
        val distance = minOf(1.2f, input.pointToKeyLength(pointIndex, node.codePoint))
        var cost = ScoringParams.distanceWeightLength * distance
        val isProximity = input.primary[pointIndex] != node.codePoint
        if (isProximity) {
            cost += if (pointIndex == 0) ScoringParams.firstCharProximityCost else ScoringParams.proximityCost
            if (node.proximityCount == 0) cost += ScoringParams.firstProximityCost
        }
        return cost
    }

    /** `TypingWeighting::getOmissionCost`; [parent] is the skipped letter. */
    private fun omissionCost(parent: DicNode, node: DicNode): Float {
        if (parent.isZeroCostOmission) return 0f
        if (parent.canBeIntentionalOmission) return ScoringParams.intentionalOmissionCost
        if (node.depth == 2) return ScoringParams.omissionCostFirstChar
        return if (node.codePoint == parent.codePoint) ScoringParams.omissionCostSameChar else ScoringParams.omissionCost
    }

    /** `TypingWeighting::getInsertionCost`. */
    private fun insertionCost(parent: DicNode, node: DicNode): Float {
        val insertedIndex = parent.inputIndex
        val distance = input.pointToKeyLength(insertedIndex + 1, node.codePoint)
        var cost = if (node.depth == 1) ScoringParams.insertionCostFirstChar else 0f
        cost += when {
            input.primary[insertedIndex] == node.codePoint -> ScoringParams.insertionCostSameChar
            input.existsAdjacentProximityChars(insertedIndex) -> ScoringParams.insertionCostProximityChar
            else -> ScoringParams.insertionCost
        }
        return cost + distance * ScoringParams.distanceWeightLength
    }

    /** `TypingWeighting::getTranspositionCost`; [parent] is the first swapped letter. */
    private fun transpositionCost(parent: DicNode, node: DicNode): Float {
        val index = parent.inputIndex
        val distance = input.pointToKeyLength(index + 1, parent.codePoint) + input.pointToKeyLength(index, node.codePoint)
        return ScoringParams.transpositionCost + distance * ScoringParams.distanceWeightLength
    }

    // MARK: - Beam (DicNodePriorityQueue)

    /** Keeps the [capacity] best nodes: a max-heap on priority, worst on top. */
    private class Beam(private val capacity: Int) {
        private val priorities = ArrayList<Float>()
        private val items = ArrayList<DicNode>()

        fun nodes(): List<DicNode> = items.indices.sortedBy { priorities[it] }.map { items[it] }

        fun push(node: DicNode, priority: Float) {
            if (items.size < capacity) {
                priorities.add(priority); items.add(node)
                siftUp(items.size - 1)
            } else if (items.isNotEmpty() && priority < priorities[0]) {
                priorities[0] = priority; items[0] = node
                siftDown(0)
            }
        }

        private fun swap(a: Int, b: Int) {
            val p = priorities[a]; priorities[a] = priorities[b]; priorities[b] = p
            val n = items[a]; items[a] = items[b]; items[b] = n
        }

        private fun siftUp(index: Int) {
            var child = index
            while (child > 0) {
                val parent = (child - 1) / 2
                if (priorities[child] <= priorities[parent]) return
                swap(child, parent)
                child = parent
            }
        }

        private fun siftDown(index: Int) {
            var parent = index
            while (true) {
                val left = 2 * parent + 1
                val right = left + 1
                var largest = parent
                if (left < items.size && priorities[left] > priorities[largest]) largest = left
                if (right < items.size && priorities[right] > priorities[largest]) largest = right
                if (largest == parent) return
                swap(parent, largest)
                parent = largest
            }
        }
    }
}
