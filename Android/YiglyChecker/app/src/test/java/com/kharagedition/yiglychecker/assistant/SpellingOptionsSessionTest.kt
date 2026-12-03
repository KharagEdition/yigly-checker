package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.assistant.FakeAssistantRepository.Companion.fix
import com.kharagedition.yiglychecker.assistant.rules.InstantCheck
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.QuickPossibleIssue
import com.kharagedition.yiglychecker.domain.model.IssueType
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Misspelt English words from the device's rules (Harper's spelling issues, harper-lints.ts
 * spellingIssues) in [CheckSession]: unsure cards where the user picks one of up to three options,
 * never part of Accept all, and advice only when Harper has no option.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class SpellingOptionsSessionTest {

    private val text = "i recieve the qwzxv tomorow"

    private fun spelling(word: String, vararg options: String) = QuickPossibleIssue(
        ruleId = "harper:spelling", errorType = "spelling", original = word, options = options.toList(),
        startIndex = text.indexOf(word), endIndex = text.indexOf(word) + word.length, explanation = "Did you mean to spell “$word” this way?"
    )

    private val rules = InstantCheck {
        GrammarCheckResponse(
            original = it,
            corrections = listOf(fix(0, "i", "I", "grammar")),
            spellingIssues = listOf(
                spelling("recieve", "receive", "relieve", "recipe", "recede"),
                spelling("qwzxv"),
                spelling("tomorow", "tomorrow", "tomorow", "‮tomorrow")
            )
        )
    }

    private fun TestScope.session() =
        CheckSession(FakeAssistantRepository(), backgroundScope, minChars = 4, instant = rules, instantDelayMillis = 300).also {
            it.instantRules = true
            it.setText(text)
            advanceTimeBy(300)
            runCurrent()
        }

    @Test
    fun `spelling issues are unsure cards with at most three safe options`() = runTest {
        val issues = session().state.value.issues
        assertEquals(listOf("i", "recieve", "qwzxv", "tomorow"), issues.map { it.original })
        val (fix, recieve, advice, tomorow) = issues
        assertTrue(!fix.unsure)
        assertTrue(recieve.unsure && recieve.type == IssueType.SPELLING && recieve.instant)
        assertEquals(listOf("receive", "relieve", "recipe"), recieve.options)
        assertEquals("receive", recieve.replacement)
        assertTrue(advice.adviceOnly)
        assertEquals("qwzxv", advice.replacement)
        // The word itself and an option with a hidden direction mark are not offered.
        assertEquals(listOf("tomorrow"), tomorow.options)
    }

    @Test
    fun `the user's pick is written, and only an option of the card`() = runTest {
        val s = session()
        val recieve = s.state.value.issues.first { it.original == "recieve" }
        assertEquals("i relieve the qwzxv tomorow", s.acceptOption(recieve.id, "relieve"))
        val tomorow = s.state.value.issues.first { it.original == "tomorow" }
        // Not one of its options: the first option is written instead.
        assertEquals("i relieve the qwzxv tomorrow", s.acceptOption(tomorow.id, "tomorrows"))
    }

    @Test
    fun `advice only has nothing to accept`() = runTest {
        val s = session()
        val advice = s.state.value.issues.first { it.adviceOnly }
        assertNull(s.accept(advice.id))
        assertEquals(text, s.state.value.text)
    }

    @Test
    fun `accept all writes the sure fixes and leaves the misspelt words for the user, moved with the text`() = runTest {
        val s = session()
        assertEquals("I recieve the qwzxv tomorow", s.acceptAll())
        val left = s.state.value.issues
        assertEquals(listOf("recieve", "qwzxv", "tomorow"), left.map { it.original })
        assertTrue(left.all { it.unsure })
        val after = s.state.value.text
        assertTrue(left.all { after.substring(it.start, it.end) == it.original })
        assertEquals("I receive the qwzxv tomorow", s.accept(left.first().id))
    }
}
