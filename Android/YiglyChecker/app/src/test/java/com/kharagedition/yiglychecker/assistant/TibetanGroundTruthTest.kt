package com.kharagedition.yiglychecker.assistant

import com.google.gson.Gson
import com.google.gson.annotations.SerializedName
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.domain.model.ApiResult
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.InputStreamReader
import java.util.zip.GZIPInputStream

/**
 * The app's own fix logic on real backend answers for the 734 reviewed Tibetan grammar cases.
 *
 * `tibetan-ground-truth.json.gz` holds, per case, the input, the reviewer's ground-truth fix and the
 * backend's response when the model answers with that fix (written by
 * backend/tests/eval/tibetan-ground-truth.test.ts with GT_DUMP). Whatever way the user accepts the
 * suggestions, the field must end up holding exactly the ground truth.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class TibetanGroundTruthTest {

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

    private fun TestScope.checked(case: Case): CheckSession {
        val repo = FakeAssistantRepository().apply { grammar = { ApiResult.Success(case.response) } }
        val session = CheckSession(repo, backgroundScope, debounceMillis = 1_000, minChars = 1)
        session.setText(case.input)
        session.check()
        settle()
        return session
    }

    @Test
    fun `the fixture holds every reviewed case`() {
        assertEquals(734, cases.size)
    }

    @Test
    fun `accept all gives the ground truth`() = runTest {
        val wrong = cases.filterNot { case ->
            val session = checked(case)
            val result = if (session.state.value.issues.isEmpty()) case.input else session.acceptAll()
            result == case.expected
        }
        assertTrue("Accept all differs from the ground truth for: ${wrong.map { it.id }}", wrong.isEmpty())
    }

    @Test
    fun `accepting the fixes one by one gives the ground truth`() = runTest {
        val wrong = cases.filterNot { case ->
            val session = checked(case)
            var text = case.input
            while (session.state.value.issues.isNotEmpty()) {
                text = session.accept(session.state.value.issues.first().id) ?: break
            }
            text == case.expected
        }
        assertTrue("One-by-one differs from the ground truth for: ${wrong.map { it.id }}", wrong.isEmpty())
    }

    @Test
    fun `accepting the fixes from the last one up gives the ground truth`() = runTest {
        val wrong = cases.filterNot { case ->
            val session = checked(case)
            var text = case.input
            while (session.state.value.issues.isNotEmpty()) {
                text = session.accept(session.state.value.issues.last().id) ?: break
            }
            text == case.expected
        }
        assertTrue("Last-first differs from the ground truth for: ${wrong.map { it.id }}", wrong.isEmpty())
    }

    @Test
    fun `the preview of all fixes is the ground truth`() = runTest {
        val wrong = cases.filterNot { case ->
            val session = checked(case)
            (session.previewAllApplied() ?: case.input) == case.expected
        }
        assertTrue("Preview differs from the ground truth for: ${wrong.map { it.id }}", wrong.isEmpty())
    }

    @Test
    fun `every fix points at the text the user sees`() = runTest {
        cases.forEach { case ->
            checked(case).state.value.issues.forEach { issue ->
                assertEquals("${case.id}: offsets", issue.original, case.input.substring(issue.start, issue.end))
            }
        }
    }
}
