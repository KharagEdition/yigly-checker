package com.kharagedition.yiglychecker.assistant

import com.google.gson.Gson
import com.google.gson.annotations.SerializedName
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCorrection
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.kharagedition.yiglychecker.domain.model.IssueType
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.InputStreamReader
import java.text.Normalizer
import java.util.zip.GZIPInputStream

/**
 * Where Tibetan fixes land, on the 734 reviewed cases (`tibetan-ground-truth.json.gz`, the current
 * backend's answers; see [TibetanGroundTruthTest]). Checks that placing each fix on its word never
 * drops or moves a correct Tibetan fix, that each card shows the right change, that Undo / Redo walk
 * back and forth through Tibetan fixes, and that text typed with precomposed letters (which the
 * server splits when it normalises to NFC) still gets every fix in the right place.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class TibetanFixPlacementTest {

    private data class Case(
        val id: String,
        val input: String,
        val expected: String,
        @SerializedName("response") val response: GrammarCheckResponse
    )

    private val cases: List<Case> by lazy {
        val stream = javaClass.classLoader!!.getResourceAsStream("tibetan-ground-truth.json.gz")
        InputStreamReader(GZIPInputStream(stream), Charsets.UTF_8).use { reader ->
            Gson().fromJson(reader, Array<Case>::class.java).toList()
        }
    }

    /** The fixes the server sent that are real changes (what the app should show). */
    private fun Case.sentFixes() = response.corrections.filter { it.replacement != it.original }

    private fun TestScope.checked(text: String, response: GrammarCheckResponse): CheckSession {
        val repo = FakeAssistantRepository().apply { grammar = { ApiResult.Success(response) } }
        val session = CheckSession(repo, backgroundScope, debounceMillis = 1_000, minChars = 1)
        session.setText(text)
        session.check()
        settle()
        return session
    }

    private fun nfc(s: String) = Normalizer.normalize(s, Normalizer.Form.NFC)

    @Test
    fun `the fixture covers every reviewed case and its fixes`() {
        assertEquals(734, cases.size)
        assertTrue(cases.sumOf { it.sentFixes().size } > 1_900)
    }

    @Test
    fun `no tibetan fix is dropped and none is moved`() = runTest {
        val wrong = cases.filter { case ->
            val shown = checked(case.input, case.response).state.value.issues
            val sent = case.sentFixes()
            shown.size != sent.size ||
                shown.zip(sent).any { (i, c) ->
                    i.start != c.startIndex || i.end != c.endIndex || i.original != c.original || i.replacement != c.replacement
                }
        }
        assertTrue("Fixes dropped or moved for: ${wrong.map { it.id }}", wrong.isEmpty())
    }

    @Test
    fun `each card shows its fix on the right syllables`() = runTest {
        val wrong = mutableListOf<String>()
        cases.forEach { case ->
            checked(case.input, case.response).state.value.issues.forEach { issue ->
                val w = issue.wordChange(case.input)
                val shownWord = case.input.substring(w.start, w.end)
                val viaCard = case.input.replaceRange(w.start, w.end, w.after)
                val viaFix = case.input.replaceRange(issue.start, issue.end, issue.replacement)
                if (w.before != shownWord || viaCard != viaFix || w.before == w.after) {
                    wrong += "${case.id} '${issue.original}'→'${issue.replacement}' card '${w.before}'→'${w.after}'"
                }
            }
        }
        assertTrue("Cards that do not match their fix:\n${wrong.take(20).joinToString("\n")}", wrong.isEmpty())
    }

    @Test
    fun `undo walks back to the input and redo forward to the ground truth`() = runTest {
        val wrong = cases.filter { it.sentFixes().isNotEmpty() }.filterNot { case ->
            val session = checked(case.input, case.response)
            var steps = 0
            while (session.state.value.issues.isNotEmpty()) {
                session.accept(session.state.value.issues.first().id) ?: break
                steps++
            }
            val fixed = session.state.value.text
            repeat(steps) { session.undo() }
            val back = session.state.value.text
            repeat(steps) { session.redo() }
            fixed == case.expected && back == case.input && session.state.value.text == case.expected
        }
        assertTrue("Undo / Redo did not round-trip for: ${wrong.map { it.id }}", wrong.isEmpty())
    }

    // ── Precomposed letters (the server splits them when it normalises) ──

    /** Two precomposed letters NFC splits: ཀཱི (U+0F73) and གྷ (U+0F43). */
    private val precomposedPrefix = "ཀཱི་གྷ་"

    /** What the server answers for [userText] whose NFC form is [prefix] + the case input. */
    private fun Case.answerFor(userText: String, prefixNfc: String): GrammarCheckResponse {
        val shift = prefixNfc.length
        return response.copy(
            original = nfc(userText),
            corrected = prefixNfc + response.corrected,
            corrections = response.corrections.map { c: GrammarCorrection ->
                c.copy(startIndex = c.startIndex + shift, endIndex = c.endIndex + shift)
            }
        )
    }

    @Test
    fun `precomposed letters before the fixes do not move them`() = runTest {
        val prefixNfc = nfc(precomposedPrefix)
        assertEquals(precomposedPrefix.length + 2, prefixNfc.length) // two letters split in two
        val wrong = cases.filter { it.sentFixes().isNotEmpty() }.filterNot { case ->
            val user = precomposedPrefix + case.input
            val session = checked(user, case.answerFor(user, prefixNfc))
            val kept = session.state.value.issues.size == case.sentFixes().size
            val result = session.acceptAll()
            kept && result == precomposedPrefix + case.expected
        }
        assertTrue("Precomposed text lost or moved fixes for: ${wrong.map { it.id }}", wrong.isEmpty())
    }

    @Test
    fun `a fix inside a precomposed letter replaces the whole letter`() = runTest {
        // The field holds ཨཱི (U+0F68 U+0F73); the server sees ཨ U+0F71 U+0F72 and changes the vowel ི to ུ.
        val user = "ཨཱི་ཀ།"
        val server = nfc(user)
        assertEquals("ཨཱི་ཀ།", server)
        val response = GrammarCheckResponse(
            original = server,
            corrected = "ཨཱུ་ཀ།",
            corrections = listOf(
                GrammarCorrection(errorType = "spelling", original = "ི", replacement = "ུ", startIndex = 2, endIndex = 3)
            )
        )
        val session = checked(user, response)
        val issue = session.state.value.issues.single()
        assertEquals(0, issue.start)
        assertEquals(2, issue.end)
        assertEquals("ཨཱི", issue.original)
        assertEquals(nfc(response.corrected), nfc(session.acceptAll()!!))
    }

    @Test
    fun `the one reviewed case written with precomposed letters keeps all its fixes`() = runTest {
        val case = cases.single { it.id == "grammar-bo-234" }
        // Type it the way a keyboard with precomposed letters would.
        val user = PRECOMPOSED.fold(case.input) { text, p -> text.replace(nfc(p), p) }
        assertTrue(user != case.input && nfc(user) == case.input)
        val answer = case.response.copy(original = case.input)
        val session = checked(user, answer)
        assertEquals(case.sentFixes().size, session.state.value.issues.size)
        assertEquals(case.expected, nfc(session.acceptAll()!!))
    }

    /** The Tibetan letters NFC splits in two (Unicode composition exclusions). */
    private val PRECOMPOSED = listOf(
        0x0F43, 0x0F4D, 0x0F52, 0x0F57, 0x0F5C, 0x0F69, 0x0F73, 0x0F75, 0x0F76, 0x0F78, 0x0F81,
        0x0F93, 0x0F9D, 0x0FA2, 0x0FA7, 0x0FAC, 0x0FB9
    ).map { String(Character.toChars(it)) }

    @Test
    fun `precomposed letters inside the fixed words keep every fix`() = runTest {
        // Every case, typed with precomposed letters wherever the text allows (only a few have any).
        val typed = cases.filter { it.sentFixes().isNotEmpty() }.map { case ->
            case to PRECOMPOSED.fold(case.input) { text, p -> text.replace(nfc(p), p) }
        }
        val wrong = typed.filterNot { (case, user) ->
            val session = checked(user, case.response.copy(original = case.input))
            session.state.value.issues.size == case.sentFixes().size && nfc(session.acceptAll()!!) == case.expected
        }
        assertTrue("Precomposed text lost fixes for: ${wrong.map { it.first.id }}", wrong.isEmpty())
    }

    @Test
    fun `a tsheg fix next to another tsheg stays on its own syllable`() {
        // Only exact offsets are trusted for one-character Tibetan fixes; nothing nearby steals them.
        val text = "བཀོད་པ་འདི་"
        val issue = ReviewIssue(0, IssueType.SPELLING, 6, 7, "་", "།", "")
        assertEquals(6, ReviewIssue.anchor(listOf(issue), text).single().start)
    }
}
