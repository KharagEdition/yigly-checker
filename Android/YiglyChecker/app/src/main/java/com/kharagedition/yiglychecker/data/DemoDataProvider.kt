package com.kharagedition.yiglychecker.data

import com.kharagedition.yiglychecker.domain.model.Suggestion

object DemoDataProvider {

    /**
     * Demo test phrases that trigger suggestions
     */
    val testPhrases = listOf(
        "I could of went their yesterday" to "Grammar errors: could of → could have, their → there",
        "Your welcome to recieve the package" to "Grammar: your → you're, Spelling: recieve → receive",
        "Their is alot of work todo" to "Multiple errors detected",
        "The team are working good" to "Grammar: are → is, good → well",
        "I seen him last weak" to "Grammar: seen → saw, Spelling: weak → week"
    )

    /**
     * Generate demo suggestions based on text content
     */
    fun generateSuggestions(text: String): List<Suggestion> {
        val suggestions = mutableListOf<Suggestion>()
        val lowerText = text.lowercase()

        // Grammar: could of → could have
        if (lowerText.contains("could of")) {
            suggestions.add(
                Suggestion(
                    id = "grammar_could_of",
                    type = "error",
                    category = "Grammar",
                    message = "Did you mean 'could have'? 'Could of' is incorrect.",
                    original = findExact(text, "could of"),
                    replacement = "could have",
                    position = text.lowercase().indexOf("could of"),
                    length = 8
                )
            )
        }

        // Grammar: would of → would have
        if (lowerText.contains("would of")) {
            suggestions.add(
                Suggestion(
                    id = "grammar_would_of",
                    type = "error",
                    category = "Grammar",
                    message = "Did you mean 'would have'? 'Would of' is incorrect.",
                    original = findExact(text, "would of"),
                    replacement = "would have",
                    position = text.lowercase().indexOf("would of"),
                    length = 8
                )
            )
        }

        // Grammar: should of → should have
        if (lowerText.contains("should of")) {
            suggestions.add(
                Suggestion(
                    id = "grammar_should_of",
                    type = "error",
                    category = "Grammar",
                    message = "Did you mean 'should have'? 'Should of' is incorrect.",
                    original = findExact(text, "should of"),
                    replacement = "should have",
                    position = text.lowercase().indexOf("should of"),
                    length = 9
                )
            )
        }

        // Spelling: recieve → receive
        if (lowerText.contains("recieve")) {
            suggestions.add(
                Suggestion(
                    id = "spelling_recieve",
                    type = "error",
                    category = "Spelling",
                    message = "Possible spelling mistake. Did you mean 'receive'?",
                    original = findExact(text, "recieve"),
                    replacement = "receive",
                    position = text.lowercase().indexOf("recieve"),
                    length = 7
                )
            )
        }

        // Spelling: alot → a lot
        if (lowerText.contains("alot")) {
            suggestions.add(
                Suggestion(
                    id = "spelling_alot",
                    type = "error",
                    category = "Spelling",
                    message = "'Alot' should be two words: 'a lot'",
                    original = findExact(text, "alot"),
                    replacement = "a lot",
                    position = text.lowercase().indexOf("alot"),
                    length = 4
                )
            )
        }

        // Spelling: definately → definitely
        if (lowerText.contains("definately")) {
            suggestions.add(
                Suggestion(
                    id = "spelling_definately",
                    type = "error",
                    category = "Spelling",
                    message = "Misspelled word. Did you mean 'definitely'?",
                    original = findExact(text, "definately"),
                    replacement = "definitely",
                    position = text.lowercase().indexOf("definately"),
                    length = 10
                )
            )
        }

        // Grammar: your welcome → you're welcome
        if (lowerText.contains("your welcome")) {
            suggestions.add(
                Suggestion(
                    id = "grammar_your_welcome",
                    type = "error",
                    category = "Grammar",
                    message = "Did you mean 'you're' (you are) welcome?",
                    original = findExact(text, "your welcome"),
                    replacement = "you're welcome",
                    position = text.lowercase().indexOf("your welcome"),
                    length = 12
                )
            )
        }

        // Grammar: their is/are → there is/are
        if (lowerText.contains("their is") || lowerText.contains("their are")) {
            val phrase = if (lowerText.contains("their is")) "their is" else "their are"
            val replacement = if (phrase == "their is") "there is" else "there are"
            suggestions.add(
                Suggestion(
                    id = "grammar_their_there",
                    type = "error",
                    category = "Grammar",
                    message = "Wrong word. Use 'there' for existence, 'their' for possession.",
                    original = findExact(text, phrase),
                    replacement = replacement,
                    position = text.lowercase().indexOf(phrase),
                    length = phrase.length
                )
            )
        }

        // Grammar: I seen → I saw
        if (lowerText.contains("i seen")) {
            suggestions.add(
                Suggestion(
                    id = "grammar_seen",
                    type = "error",
                    category = "Grammar",
                    message = "Use 'saw' for past tense, not 'seen'.",
                    original = findExact(text, "i seen"),
                    replacement = "I saw",
                    position = text.lowercase().indexOf("i seen"),
                    length = 6
                )
            )
        }

        // Spelling: seperate → separate
        if (lowerText.contains("seperate")) {
            suggestions.add(
                Suggestion(
                    id = "spelling_seperate",
                    type = "error",
                    category = "Spelling",
                    message = "Common misspelling. The correct spelling is 'separate'.",
                    original = findExact(text, "seperate"),
                    replacement = "separate",
                    position = text.lowercase().indexOf("seperate"),
                    length = 8
                )
            )
        }

        // Style: very unique → unique
        if (lowerText.contains("very unique")) {
            suggestions.add(
                Suggestion(
                    id = "style_very_unique",
                    type = "warning",
                    category = "Style",
                    message = "'Unique' means one of a kind. 'Very' is redundant.",
                    original = findExact(text, "very unique"),
                    replacement = "unique",
                    position = text.lowercase().indexOf("very unique"),
                    length = 11
                )
            )
        }

        // Punctuation: Missing apostrophe in contractions
        if (lowerText.contains("dont") && !lowerText.contains("don't")) {
            suggestions.add(
                Suggestion(
                    id = "punctuation_dont",
                    type = "warning",
                    category = "Punctuation",
                    message = "Missing apostrophe in contraction.",
                    original = findExact(text, "dont"),
                    replacement = "don't",
                    position = text.lowercase().indexOf("dont"),
                    length = 4
                )
            )
        }

        if (lowerText.contains("cant") && !lowerText.contains("can't")) {
            suggestions.add(
                Suggestion(
                    id = "punctuation_cant",
                    type = "warning",
                    category = "Punctuation",
                    message = "Missing apostrophe in contraction.",
                    original = findExact(text, "cant"),
                    replacement = "can't",
                    position = text.lowercase().indexOf("cant"),
                    length = 4
                )
            )
        }

        // Add generic style suggestion for long sentences
        if (text.split(" ").size > 15 && suggestions.isEmpty()) {
            suggestions.add(
                Suggestion(
                    id = "style_long_sentence",
                    type = "suggestion",
                    category = "Style",
                    message = "Consider breaking this into shorter sentences for clarity.",
                    original = text.take(50) + "...",
                    replacement = "Split into multiple sentences",
                    position = 0,
                    length = text.length
                )
            )
        }

        return suggestions
    }

    /**
     * Find exact case match in original text
     */
    private fun findExact(text: String, search: String): String {
        val index = text.lowercase().indexOf(search.lowercase())
        return if (index >= 0) {
            text.substring(index, index + search.length)
        } else {
            search
        }
    }

    /**
     * Get demo suggestions for testing (always returns some suggestions)
     */
    fun getDemoSuggestions(): List<Suggestion> {
        return listOf(
            Suggestion(
                id = "demo_1",
                type = "error",
                category = "Grammar",
                message = "Subject-verb agreement error",
                original = "The team are",
                replacement = "The team is",
                position = 0,
                length = 12
            ),
            Suggestion(
                id = "demo_2",
                type = "warning",
                category = "Style",
                message = "Consider using active voice",
                original = "was written by",
                replacement = "wrote",
                position = 50,
                length = 14
            ),
            Suggestion(
                id = "demo_3",
                type = "suggestion",
                category = "Clarity",
                message = "More concise alternative available",
                original = "in order to",
                replacement = "to",
                position = 100,
                length = 11
            )
        )
    }

    /**
     * Demo phrases for in-app display
     */
    fun getTestPhrasesWithExplanations(): List<Pair<String, String>> {
        return listOf(
            "I could of went there" to "Grammar: 'could of' → 'could have', 'went' → 'gone'",
            "Your welcome to recieve it" to "Grammar: 'your' → 'you're', Spelling: 'recieve' → 'receive'",
            "Their is alot of work" to "Grammar: 'their' → 'there', Spelling: 'alot' → 'a lot'",
            "I seen him yesterday" to "Grammar: 'seen' → 'saw'",
            "The data is very unique" to "Style: Remove 'very' (unique can't be qualified)"
        )
    }
}