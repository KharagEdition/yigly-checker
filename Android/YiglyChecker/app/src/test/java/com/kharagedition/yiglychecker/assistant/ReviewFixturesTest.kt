package com.kharagedition.yiglychecker.assistant

import com.google.gson.JsonArray
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCorrection
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.kharagedition.yiglychecker.keyboard.SharedFixtures
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/**
 * AND-IOS-9: every case in `shared/review-fixtures` (the rules that put a server's fixes onto the
 * user's text) run against Android's code, as the extension does. The expected values come from
 * Desktop's Rust code; a failure here is an Android difference to fix, not a fixture to edit.
 *
 * `windows.json` is not run: Android sends the whole field (the keyboard, the bubble and the
 * editor have no long-text window), so it has no window rule to compare.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ReviewFixturesTest {

    private val dir = File(SharedFixtures.repoRoot, "shared/review-fixtures")

    private fun cases(file: String): List<JsonObject> =
        JsonParser.parseString(File(dir, file).readText(Charsets.UTF_8)).asJsonArray.map { it.asJsonObject }

    /** A fixture text: a string, or parts joined, where `{repeat, times}` is `repeat` repeated. */
    private fun textOf(spec: JsonElement): String =
        if (spec.isJsonArray) spec.asJsonArray.joinToString("") { p ->
            if (p.isJsonPrimitive) p.asString else p.asJsonObject.let { it["repeat"].asString.repeat(it["times"].asInt) }
        } else spec.asString

    private fun shown(issues: List<ReviewIssue>): List<Map<String, Any>> = issues.map {
        mapOf("id" to it.id, "type" to it.type.name.lowercase(), "start" to it.start, "end" to it.end,
            "original" to it.original, "replacement" to it.replacement)
    }

    private fun expectedIssues(expected: JsonObject): List<Map<String, Any>> = expected["issues"].asJsonArray.map { e ->
        val o = e.asJsonObject
        mapOf("id" to o["id"].asInt, "type" to (o["type"]?.asString ?: "grammar"), "start" to o["start"].asInt,
            "end" to o["end"].asInt, "original" to o["original"].asString, "replacement" to o["replacement"].asString)
    }

    /** An index that does not fit an Int: Gson could not read it from the API, so the fix never arrives. */
    private fun JsonObject.int(name: String): Int? = this[name]?.asLong?.takeIf { it in Int.MIN_VALUE..Int.MAX_VALUE }?.toInt()

    @Test
    fun everyFixtureFileHasARunner() {
        val files = dir.listFiles { f -> f.name.endsWith(".json") }!!.map { it.name }.sorted()
        assertEquals(listOf("follow-edits.json", "offsets.json", "safety-filters.json", "windows.json"), files)
    }

    @Test
    fun safetyFilters() {
        for (c in cases("safety-filters.json")) {
            val input = c["input"].asJsonObject
            val original = input["original"].asString
            val replacement = input["replacement"].asString
            val actual = mapOf(
                "acceptableReplacement" to ReviewIssue.acceptableReplacement(original, replacement),
                "keepsListMarkers" to ReviewIssue.keepsListMarkers(original, replacement),
                "kept" to ReviewIssue.isSafeFix(original, replacement)
            )
            val e = c["expected"].asJsonObject
            val expected = mapOf(
                "acceptableReplacement" to e["acceptableReplacement"].asBoolean,
                "keepsListMarkers" to e["keepsListMarkers"].asBoolean,
                "kept" to e["kept"].asBoolean
            )
            assertEquals(c["name"].asString, expected, actual)
        }
    }

    /** The server's answer through CheckSession, exactly as the keyboard, bubble and editor get it. */
    @Test
    fun offsets() = runTest {
        for (c in cases("offsets.json")) {
            val input = c["input"].asJsonObject
            val text = textOf(input["text"])
            val windowStart = input["windowStart"]?.asInt ?: 0
            val part = text.substring(windowStart)
            val corrections = (input["corrections"] as JsonArray).mapNotNull { e ->
                val o = e.asJsonObject
                val start = o.int("start_index") ?: return@mapNotNull null
                val end = o.int("end_index") ?: return@mapNotNull null
                GrammarCorrection(
                    errorType = o["error_type"]?.asString ?: "",
                    original = o["original"]?.asString ?: "",
                    replacement = o["replacement"]?.asString ?: "",
                    startIndex = start,
                    endIndex = end
                )
            }
            val response = GrammarCheckResponse(original = input["serverText"].asString, corrected = part, corrections = corrections)
            val actual = if (windowStart == 0) {
                val repo = FakeAssistantRepository().apply { grammar = { ApiResult.Success(response) } }
                val session = CheckSession(repo, backgroundScope)
                session.setText(text)
                session.check()
                settle()
                session.state.value.issues
            } else {
                // Android never sends a window; the offset rule itself is still checked.
                val issues = corrections.filter { ReviewIssue.isSafeFix(it.original, it.replacement) }.mapIndexed { i, cr ->
                    ReviewIssue(i, com.kharagedition.yiglychecker.domain.model.IssueType.fromErrorType(cr.errorType),
                        cr.startIndex, cr.endIndex, cr.original, cr.replacement, "")
                }
                ReviewIssue.anchor(ServerOffsets.toFieldOffsets(issues, part, response.original, windowStart), text)
            }
            assertEquals(c["name"].asString, expectedIssues(c["expected"].asJsonObject), shown(actual))
        }
    }

    @Test
    fun followEdits() {
        for (c in cases("follow-edits.json")) {
            val input = c["input"].asJsonObject
            val issues = input["issues"].asJsonArray.map { e ->
                val o = e.asJsonObject
                ReviewIssue(o["id"].asInt, com.kharagedition.yiglychecker.domain.model.IssueType.GRAMMAR,
                    o["start"].asInt, o["end"].asInt, o["original"].asString, o["replacement"].asString, "", 0.9)
            }
            assertEquals(c["name"].asString, expectedIssues(c["expected"].asJsonObject), shown(ReviewIssue.anchor(issues, textOf(input["text"]))))
        }
    }
}
