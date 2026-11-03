import Foundation

// A Swift port of the typing path of the AOSP LatinIME suggestion core
// (native/jni/src/suggest: core/suggest.cpp, policyimpl/typing/typing_traversal.h,
// typing_weighting.h, typing_scoring.h, scoring_params.cpp), Apache-2.0,
// https://android.googlesource.com/platform/packages/inputmethods/LatinIME.
//
// The search walks the dictionary trie with a beam of "dic nodes", each a
// path through the trie aligned to the typed letters. Every step adds a
// spatial cost (how far the typed key is from the letter, or what kind of
// edit was needed) and, at word ends, a language cost (how improbable the
// word is after the previous word). Lower total cost = better suggestion.
//
// Differences from LatinIME, all on purpose:
// - Typing only (no gesture input) and no multi-word results (space
//   omission/substitution), digraphs or touch-position-correction data.
// - The lookahead for transposition/insertion is done when a node is
//   expanded instead of re-queuing the node for the next round; same costs.
// - The beam ranks nodes by cost plus the language cost of the best word
//   still reachable below them (from the dictionary's per-node maximum
//   probability), so completions follow frequent words.
// - Case and accent errors are found per word at the word end, because our
//   trie is keyed by base-lowercase letters.

/// `ScoringParams` (scoring_params.cpp), unchanged.
enum ScoringParams {
    static let maxSpatialDistance: Float = 1.0
    static let autocorrectOutputThreshold: Float = 1.0
    static let exactMatchPromotion: Float = 1.1
    static let perfectMatchPromotion: Float = 1.1
    static let caseErrorPenaltyForExactMatch: Float = 0.01
    static let accentErrorPenaltyForExactMatch: Float = 0.02
    static let maxCacheDicNodeSize = 170
    static let maxCacheDicNodeSizeForSinglePoint = 310
    static let distanceWeightLength: Float = 0.1524
    static let proximityCost: Float = 0.0694
    static let firstCharProximityCost: Float = 0.072
    static let firstProximityCost: Float = 0.07788
    static let intentionalOmissionCost: Float = 0.1
    static let omissionCost: Float = 0.467
    static let omissionCostSameChar: Float = 0.345
    static let omissionCostFirstChar: Float = 0.5256
    static let insertionCost: Float = 0.7248
    static let terminalInsertionCost: Float = 0.8128
    static let insertionCostSameChar: Float = 0.5508
    static let insertionCostProximityChar: Float = 0.674
    static let insertionCostFirstChar: Float = 0.639
    static let transpositionCost: Float = 0.5608
    static let additionalProximityCost: Float = 0.37972
    static let substitutionCost: Float = 0.3806
    static let distanceWeightLanguage: Float = 1.1214
    static let costFirstCompletion: Float = 0.4836
    static let costCompletion: Float = 0.00624
    static let hasProximityTerminalCost: Float = 0.0683
    static let hasEditCorrectionTerminalCost: Float = 0.0362
    static let typingBaseOutputScore: Float = 1.0
    static let typingMaxOutputScorePerInput: Float = 0.1
    static let normalizedSpatialDistanceThresholdForEdit: Float = 0.095
}

/// `ErrorTypeUtils` bit set.
struct ErrorTypes: OptionSet, Hashable {
    let rawValue: UInt16
    static let wrongCase = ErrorTypes(rawValue: 0x1)
    static let missingAccent = ErrorTypes(rawValue: 0x2)
    static let wrongAccent = ErrorTypes(rawValue: 0x8)
    static let intentionalOmission = ErrorTypes(rawValue: 0x20)
    static let editCorrection = ErrorTypes(rawValue: 0x40)
    static let proximityCorrection = ErrorTypes(rawValue: 0x80)
    static let completion = ErrorTypes(rawValue: 0x100)

    private static let treatedAsExactMatch: ErrorTypes = [.wrongCase, .missingAccent]

    var isExactMatch: Bool { subtracting(Self.treatedAsExactMatch).isEmpty }
    var isExactMatchWithIntentionalOmission: Bool {
        subtracting(Self.treatedAsExactMatch.union(.intentionalOmission)).isEmpty
    }
    var isPerfectMatch: Bool { isEmpty }
}

/// One suggestion out of the search, scored like LatinIME (`score` is
/// `TypingScoring::calculateFinalScore`, scaled by 1,000,000).
struct ScoredWord {
    enum Kind { case word, shortcut, whitelist }

    let text: String
    let score: Int
    let kind: Kind
    let errors: ErrorTypes
    let probability: Int
    let isOffensive: Bool

    var isExactMatch: Bool { kind == .word && errors.isExactMatch }
    var isCompletion: Bool { errors.contains(.completion) }
}

/// The typing search over one `Lexicon`.
struct LatinSuggest {
    static let outputScale: Float = 1_000_000  // SUGGEST_INTERFACE_OUTPUT_SCALE
    static let maxResults = 18                 // MAX_RESULTS
    static let maxWordLength = 48              // MAX_WORD_LENGTH

    private enum Correction {
        case match, completion, omission, additionalProximity, substitution
        case insertion, transposition, terminalInsertion
    }

    private struct DicNode {
        var trieIndex: Int
        var codePoint: UInt32
        var childCount: Int
        var firstChild: Int
        var wordCount: Int
        var maxProbability: UInt8
        var depth: Int = 0
        var inputIndex: Int = 0
        var spatial: Float = 0
        var language: Float = 0
        var errors: ErrorTypes = []
        var proximityCount = 0
        var editCount = 0
        var completionCount = 0

        var compound: Float { spatial + language }

        init(_ node: Lexicon.Node) {
            trieIndex = Int(node.index)
            codePoint = node.codePoint
            childCount = node.childCount
            firstChild = node.firstChild
            wordCount = node.wordCount
            maxProbability = node.maxProbability
        }

        func child(_ node: Lexicon.Node) -> DicNode {
            var child = self
            child.trieIndex = Int(node.index)
            child.codePoint = node.codePoint
            child.childCount = node.childCount
            child.firstChild = node.firstChild
            child.wordCount = node.wordCount
            child.maxProbability = node.maxProbability
            child.depth += 1
            return child
        }

        func isCompletion(_ inputSize: Int) -> Bool { inputIndex >= inputSize }
        func canDoLookAheadCorrection(_ inputSize: Int) -> Bool { inputIndex < inputSize - 1 }
        var normalizedSpatialDistance: Float { spatial / Float(inputIndex + 1) }
        var canBeIntentionalOmission: Bool { ProximityState.isIntentionalOmission(codePoint) }
        /// `DicNode::isZeroCostOmission`: skipping an apostrophe is free.
        var isZeroCostOmission: Bool { codePoint == 0x27 }
        var hasMatchedOrProximityCodePoints: Bool { editCount + completionCount < depth }
    }

    let lexicon: Lexicon
    let input: ProximityState
    /// Probability of each word in this context (bigram after the previous
    /// word); words not in here use their unigram probability.
    let contextProbability: [Int: Int]

    private var inputSize: Int { input.size }

    // MARK: - Search (Suggest::getSuggestions)

    func run() -> [ScoredWord] {
        guard inputSize > 0, inputSize < Self.maxWordLength else { return [] }
        let capacity = inputSize <= 1 ? ScoringParams.maxCacheDicNodeSizeForSinglePoint
                                      : ScoringParams.maxCacheDicNodeSize
        var results: [String: ScoredWord] = [:]
        var active = [DicNode(lexicon.root)]
        while !active.isEmpty {
            var next = Beam(capacity: capacity)
            for node in active {
                expand(node, into: &next, results: &results)
            }
            active = next.nodes
        }
        return results.values
            .sorted { ($0.score, $1.text) > ($1.score, $0.text) }
            .prefix(Self.maxResults)
            .map { $0 }
    }

    /// `Suggest::expandCurrentDicNodes` for one node.
    private func expand(_ node: DicNode, into next: inout Beam, results: inout [String: ScoredWord]) {
        guard node.depth <= Self.maxWordLength - 3 else { return }
        let isCompletion = node.isCompletion(inputSize)
        let allowsErrorCorrections = node.normalizedSpatialDistance
            < ScoringParams.normalizedSpatialDistanceThresholdForEdit
        for trieChild in children(of: node) {
            var child = node.child(trieChild)
            if isCompletion {
                weightChild(&child)
                processExpanded(child, into: &next, results: &results)
                continue
            }
            if isOmission(node, child, allowsErrorCorrections: allowsErrorCorrections) {
                processOmission(child, into: &next, results: &results)
            }
            switch input.proximityType(at: node.inputIndex, child.codePoint) {
            case .match, .proximity:
                weightChild(&child)
                processExpanded(child, into: &next, results: &results)
            case .additionalProximity where allowsErrorCorrections:
                addCost(.additionalProximity, parent: node, to: &child)
                processExpanded(child, into: &next, results: &results)
            case .substitution where allowsErrorCorrections:
                addCost(.substitution, parent: node, to: &child)
                processExpanded(child, into: &next, results: &results)
            default:
                break
            }
        }
        if allowsErrorCorrections && node.canDoLookAheadCorrection(inputSize) {
            processTransposition(node, into: &next, results: &results)
            processInsertion(node, into: &next, results: &results)
        }
    }

    private func children(of node: DicNode) -> [Lexicon.Node] {
        (0..<node.childCount).map { lexicon.node(at: node.firstChild + $0) }
    }

    /// `TypingTraversal::isOmission`.
    private func isOmission(_ node: DicNode, _ child: DicNode, allowsErrorCorrections: Bool) -> Bool {
        guard allowsErrorCorrections || child.canBeIntentionalOmission else { return false }
        if node.isCompletion(inputSize) { return false }
        if node.canBeIntentionalOmission { return true }
        return child.codePoint != input.primary[node.inputIndex]
    }

    /// `Suggest::weightChildNode`.
    private func weightChild(_ node: inout DicNode) {
        addCost(node.isCompletion(inputSize) ? .completion : .match, parent: nil, to: &node)
    }

    /// `Suggest::processExpandedDicNode`.
    private func processExpanded(_ node: DicNode, into next: inout Beam, results: inout [String: ScoredWord]) {
        processTerminal(node, results: &results)
        if node.childCount > 0 { next.push(node, priority: priority(of: node)) }
    }

    /// `Suggest::processDicNodeAsOmission`: the dictionary letter at `omitted`
    /// was not typed ("ths" → "this"); match its children against the input instead.
    private func processOmission(_ omitted: DicNode, into next: inout Beam, results: inout [String: ScoredWord]) {
        for trieChild in children(of: omitted) {
            var child = omitted.child(trieChild)
            addCost(.omission, parent: omitted, to: &child)
            weightChild(&child)
            guard input.isMatchOrProximity(at: omitted.inputIndex, child.codePoint) else { continue }
            processExpanded(child, into: &next, results: &results)
        }
    }

    /// `Suggest::processDicNodeAsInsertion`: an extra letter was typed ("thiis" → "this").
    private func processInsertion(_ node: DicNode, into next: inout Beam, results: inout [String: ScoredWord]) {
        let nextTyped = input.primary[node.inputIndex + 1]
        for trieChild in children(of: node) where trieChild.codePoint == nextTyped {
            var child = node.child(trieChild)
            addCost(.insertion, parent: node, to: &child)
            processExpanded(child, into: &next, results: &results)
        }
    }

    /// `Suggest::processDicNodeAsTransposition`: two letters swapped ("thsi" → "this").
    private func processTransposition(_ node: DicNode, into next: inout Beam, results: inout [String: ScoredWord]) {
        for trieChild1 in children(of: node)
        where trieChild1.childCount > 0 && input.isMatchOrProximity(at: node.inputIndex + 1, trieChild1.codePoint) {
            let child1 = node.child(trieChild1)
            for trieChild2 in children(of: child1)
            where input.isMatchOrProximity(at: node.inputIndex, trieChild2.codePoint) {
                var child2 = child1.child(trieChild2)
                addCost(.transposition, parent: child1, to: &child2)
                processExpanded(child2, into: &next, results: &results)
            }
        }
    }

    /// `Suggest::processTerminalDicNode` + `SuggestionsOutputUtils::outputSuggestionsOfDicNode`.
    private func processTerminal(_ node: DicNode, results: inout [String: ScoredWord]) {
        guard node.wordCount > 0, node.hasMatchedOrProximityCodePoints,
              node.compound < ProximityState.notOnKeyboard else { return }
        var terminal = node
        if terminal.inputIndex < inputSize {
            addCost(.terminalInsertion, parent: nil, to: &terminal)
        }
        // CT_TERMINAL spatial part (TypingWeighting::getTerminalSpatialCost).
        if terminal.proximityCount > 0 { terminal.spatial += ScoringParams.hasProximityTerminalCost }
        if terminal.editCount > 0 { terminal.spatial += ScoringParams.hasEditCorrectionTerminalCost }

        let sameKeyAsTyped = terminal.errors.isExactMatch && node.depth == inputSize
        for word in lexicon.words(at: lexicon.node(at: node.trieIndex)) {
            let probability = contextProbability[word.offset] ?? word.probability
            let improbability = Float(Probability.max - probability) / Float(Probability.max)
            var errors = terminal.errors
            if sameKeyAsTyped { errors.formUnion(caseAndAccentErrors(word.text)) }
            let compound = terminal.compound + improbability * ScoringParams.distanceWeightLanguage
            let score = finalScore(compound: compound, errors: errors, hasProbabilityZero: probability == 0)

            // SuggestionsOutputUtils::shouldBlockWord: offensive words only when typed exactly.
            if !word.isNotAWord && (!word.isOffensive || errors.isExactMatch) {
                add(ScoredWord(text: word.text, score: score, kind: .word, errors: errors,
                               probability: probability, isOffensive: word.isOffensive), to: &results)
            }
            // SuggestionsOutputUtils::outputShortcuts.
            if let shortcut = word.shortcut {
                let whitelisted = sameKeyAsTyped && word.text.lowercased() == String(input.typed).lowercased()
                add(ScoredWord(text: shortcut, score: whitelisted ? Int(Int32.max) : score - 1,
                               kind: whitelisted ? .whitelist : .shortcut, errors: errors,
                               probability: probability, isOffensive: false), to: &results)
            }
        }
    }

    private func add(_ word: ScoredWord, to results: inout [String: ScoredWord]) {
        if let existing = results[word.text], existing.score >= word.score { return }
        results[word.text] = word
    }

    /// `TypingWeighting::getErrorType` for CT_MATCH, applied to the whole word.
    private func caseAndAccentErrors(_ word: String) -> ErrorTypes {
        let typed = String(input.typed)
        if word == typed { return [] }
        if word.lowercased() == typed.lowercased() { return .wrongCase }
        // Same base letters, so the accents differ (and maybe the case too).
        func stripAccents(_ s: String) -> String {
            String(String.UnicodeScalarView(s.decomposedStringWithCanonicalMapping.unicodeScalars
                .filter { $0.properties.generalCategory != .nonspacingMark }))
        }
        var errors: ErrorTypes = stripAccents(typed) == typed ? .missingAccent : .wrongAccent
        if stripAccents(word) != stripAccents(typed) { errors.insert(.wrongCase) }
        return errors
    }

    /// `TypingScoring::calculateFinalScore` (boostExactMatches on, no forced commit).
    private func finalScore(compound: Float, errors: ErrorTypes, hasProbabilityZero: Bool) -> Int {
        let maxDistance = ScoringParams.distanceWeightLanguage
            + Float(inputSize) * ScoringParams.typingMaxOutputScorePerInput
        var score = ScoringParams.typingBaseOutputScore - compound / maxDistance
        if hasProbabilityZero {
            if errors.isPerfectMatch { score += ScoringParams.perfectMatchPromotion }
        } else if errors.isExactMatch {
            score += ScoringParams.exactMatchPromotion
            if errors.contains(.wrongCase) { score -= ScoringParams.caseErrorPenaltyForExactMatch }
            if errors.contains(.missingAccent) { score -= ScoringParams.accentErrorPenaltyForExactMatch }
        }
        return Int(score * Self.outputScale)
    }

    /// Beam order: exact matches first (`DicNode::compare`), then cost plus
    /// the language cost of the most probable word below the node.
    private func priority(of node: DicNode) -> Float {
        let lookahead = Float(Probability.max - Int(node.maxProbability)) / Float(Probability.max)
            * ScoringParams.distanceWeightLanguage
        return node.compound + lookahead + (node.errors.isExactMatch ? 0 : 1000)
    }

    // MARK: - Costs (Weighting::addCostAndForwardInputIndex, TypingWeighting)

    private func addCost(_ correction: Correction, parent: DicNode?, to node: inout DicNode) {
        var spatial: Float = 0
        var errors: ErrorTypes = []
        var forward = 0
        switch correction {
        case .match:
            spatial = matchedCost(node)
            if input.primary[node.inputIndex] != node.codePoint { errors = .proximityCorrection }
            forward = 1
        case .completion:
            spatial = node.inputIndex == inputSize ? ScoringParams.costFirstCompletion
                                                   : ScoringParams.costCompletion
            errors = .completion
            forward = 1
        case .omission:
            spatial = omissionCost(parent: parent!, node)
            errors = parent!.canBeIntentionalOmission ? .intentionalOmission : .editCorrection
        case .additionalProximity:
            spatial = ScoringParams.additionalProximityCost + matchedCost(node)
            errors = .proximityCorrection
            forward = 1
        case .substitution:
            spatial = ScoringParams.substitutionCost + matchedCost(node)
            errors = [.editCorrection, .proximityCorrection]
            forward = 1
        case .insertion:
            spatial = insertionCost(parent: parent!, node)
            errors = .editCorrection
            forward = 2
        case .transposition:
            spatial = transpositionCost(parent: parent!, node)
            errors = .editCorrection
            forward = 2
        case .terminalInsertion:
            spatial = ScoringParams.terminalInsertionCost * Float(inputSize - node.inputIndex)
            errors = .editCorrection
            forward = 1
        }
        node.inputIndex += forward
        node.spatial += spatial
        node.errors.formUnion(errors)
        if errors.contains(.editCorrection) { node.editCount += 1 }
        if errors.contains(.proximityCorrection) { node.proximityCount += 1 }
        if errors.contains(.completion) { node.completionCount += 1 }
    }

    /// `TypingWeighting::getMatchedCost` (touch position correction off:
    /// sweet-spot factor = min(1.2, distance)).
    private func matchedCost(_ node: DicNode) -> Float {
        let pointIndex = node.inputIndex
        let distance = min(1.2, input.pointToKeyLength(at: pointIndex, node.codePoint))
        var cost = ScoringParams.distanceWeightLength * distance
        let isProximity = input.primary[pointIndex] != node.codePoint
        if isProximity {
            cost += pointIndex == 0 ? ScoringParams.firstCharProximityCost : ScoringParams.proximityCost
            if node.proximityCount == 0 { cost += ScoringParams.firstProximityCost }
        }
        return cost
    }

    /// `TypingWeighting::getOmissionCost`; `parent` is the skipped letter.
    private func omissionCost(parent: DicNode, _ node: DicNode) -> Float {
        if parent.isZeroCostOmission { return 0 }
        if parent.canBeIntentionalOmission { return ScoringParams.intentionalOmissionCost }
        if node.depth == 2 { return ScoringParams.omissionCostFirstChar }
        return node.codePoint == parent.codePoint ? ScoringParams.omissionCostSameChar
                                                  : ScoringParams.omissionCost
    }

    /// `TypingWeighting::getInsertionCost`.
    private func insertionCost(parent: DicNode, _ node: DicNode) -> Float {
        let insertedIndex = parent.inputIndex
        let distance = input.pointToKeyLength(at: insertedIndex + 1, node.codePoint)
        var cost = node.depth == 1 ? ScoringParams.insertionCostFirstChar : 0
        if input.primary[insertedIndex] == node.codePoint {
            cost += ScoringParams.insertionCostSameChar
        } else if input.existsAdjacentProximityChars(at: insertedIndex) {
            cost += ScoringParams.insertionCostProximityChar
        } else {
            cost += ScoringParams.insertionCost
        }
        return cost + distance * ScoringParams.distanceWeightLength
    }

    /// `TypingWeighting::getTranspositionCost`; `parent` is the first swapped letter.
    private func transpositionCost(parent: DicNode, _ node: DicNode) -> Float {
        let index = parent.inputIndex
        let distance = input.pointToKeyLength(at: index + 1, parent.codePoint)
            + input.pointToKeyLength(at: index, node.codePoint)
        return ScoringParams.transpositionCost + distance * ScoringParams.distanceWeightLength
    }

    // MARK: - Beam (DicNodePriorityQueue)

    /// Keeps the `capacity` best nodes: a max-heap on priority, worst on top.
    private struct Beam {
        let capacity: Int
        private var heap: [(priority: Float, node: DicNode)] = []

        init(capacity: Int) { self.capacity = capacity }

        var nodes: [DicNode] { heap.sorted { $0.priority < $1.priority }.map(\.node) }

        mutating func push(_ node: DicNode, priority: Float) {
            if heap.count < capacity {
                heap.append((priority, node))
                siftUp(heap.count - 1)
            } else if let worst = heap.first, priority < worst.priority {
                heap[0] = (priority, node)
                siftDown(0)
            }
        }

        private mutating func siftUp(_ index: Int) {
            var child = index
            while child > 0 {
                let parent = (child - 1) / 2
                guard heap[child].priority > heap[parent].priority else { return }
                heap.swapAt(child, parent)
                child = parent
            }
        }

        private mutating func siftDown(_ index: Int) {
            var parent = index
            while true {
                let left = 2 * parent + 1, right = left + 1
                var largest = parent
                if left < heap.count && heap[left].priority > heap[largest].priority { largest = left }
                if right < heap.count && heap[right].priority > heap[largest].priority { largest = right }
                if largest == parent { return }
                heap.swapAt(parent, largest)
                parent = largest
            }
        }
    }
}
