package com.kharagedition.yiglychecker.assistant.rules

import com.kharagedition.yiglychecker.assistant.RulesUpload
import com.kharagedition.yiglychecker.assistant.UploadFix
import com.kharagedition.yiglychecker.assistant.UploadTrigger
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCorrection
import com.kharagedition.yiglychecker.data.remote.dto.QuickPossibleIssue
import com.kharagedition.yiglychecker.domain.model.ApiResult
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import org.junit.AfterClass
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.BeforeClass
import org.junit.Test

/**
 * The server's quick check for English while Harper cannot run on the phone ([WithServerEnglish]):
 * a 2-second pause or 8 new words, only changed sentences, a cache per sentence, a back-off after a
 * failure, and never when Harper is there. The device's rules are the real bundle in QuickJS.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class WithServerEnglishTest {

    companion object {
        private lateinit var rules: TibetanRules

        @BeforeClass
        @JvmStatic
        fun load() {
            rules = TibetanRules({
                WithServerEnglishTest::class.java.classLoader!!.getResourceAsStream(TibetanRules.BUNDLE_NAME)!!.bufferedReader().use { it.readText() }
            })
        }

        @AfterClass
        @JvmStatic
        fun close() = runBlocking { rules.release() }
    }

    /**
     * A server that fixes "go" → "goes" and flags "freind" as a misspelt word (as the backend's quick
     * check, possibleIssues with rule_id harper:spelling) wherever they are, and records what it was sent.
     */
    private class FakeServer {
        val sent = mutableListOf<String>()
        var fail = false
        suspend fun quick(text: String, @Suppress("UNUSED_PARAMETER") words: List<String>): ApiResult<GrammarCheckResponse> {
            sent += text
            if (fail) return ApiResult.Error("offline")
            val fixes = Regex("""\bgo\b""").findAll(text).map {
                GrammarCorrection(errorType = "grammar", original = "go", replacement = "goes", startIndex = it.range.first, endIndex = it.range.last + 1, confidence = 0.8)
            }.toList()
            val spelling = Regex("""\bfreind\b""").findAll(text).map {
                QuickPossibleIssue(ruleId = DeviceRules.SPELLING_RULE, errorType = "spelling", original = "freind", options = listOf("friend", "fiend"), startIndex = it.range.first, endIndex = it.range.last + 1)
            }.toList() + QuickPossibleIssue(ruleId = "CASE-1", original = "x", startIndex = 0, endIndex = 1)
            return ApiResult.Success(GrammarCheckResponse(original = text, corrections = fixes, possibleIssues = spelling))
        }
    }

    /** No Harper on this phone. */
    private fun TestScope.check(server: FakeServer, harper: EnglishLinter? = null) =
        WithServerEnglish(DeviceRules(rules, harper), server::quick, now = { currentTime })

    @Test
    fun `waits for a 2-second pause, then sends the English sentences once and maps the fixes`() = runTest {
        val server = FakeServer()
        val c = check(server)
        val text = "She go home. He go too."
        val answer = c.check(text)!!
        assertEquals("waited for the pause (after the session's 300 ms)", 1_700L, currentTime)
        assertEquals(listOf("She go home.\n\nHe go too."), server.sent)
        assertEquals(listOf(4, 16), answer.corrections.map { it.startIndex })
        assertTrue(answer.corrections.all { text.substring(it.startIndex, it.endIndex) == "go" })

        // Unchanged text: answered from the cache, no request, no wait.
        val before = currentTime
        assertEquals(answer.corrections, c.check(text)!!.corrections)
        assertEquals(1, server.sent.size)
        assertEquals(before, currentTime)
    }

    @Test
    fun `only the changed sentence is sent`() = runTest {
        val server = FakeServer()
        val c = check(server)
        c.check("She go home. He go too.")
        val answer = c.check("She go home. They go too.")!!
        assertEquals(listOf("She go home.\n\nHe go too.", "They go too."), server.sent)
        assertEquals(2, answer.corrections.size)
    }

    @Test
    fun `eight new words or more go at once, without waiting for the pause`() = runTest {
        val server = FakeServer()
        val c = check(server)
        c.check("one two three four five six seven eight nine ten")
        val before = currentTime
        assertEquals(1, server.sent.size)
        c.check("one two three four five six seven eight nine ten. eleven twelve")
        assertEquals("two new words wait", before + 1_700, currentTime)
        val waited = currentTime
        c.check("one two three four five six seven eight nine ten. eleven twelve. a b c d e f g h")
        assertEquals("eight new words since the last call go at once", waited, currentTime)
        assertEquals(3, server.sent.size)
    }

    @Test
    fun `after a failure no request for a minute`() = runTest {
        val server = FakeServer().apply { fail = true }
        val c = check(server)
        c.check("She go home.")
        server.fail = false
        c.check("She go home now.")
        assertEquals(1, server.sent.size)
        testScheduler.advanceTimeBy(WithServerEnglish.BACKOFF_MILLIS)
        c.check("She go home now.")
        assertEquals(2, server.sent.size)
    }

    @Test
    fun `Tibetan comes from the device and is never sent`() = runTest {
        val server = FakeServer()
        val c = check(server)
        val text = "I go there every day. ཁོང་གི་བོད་སཀད་ཡག་པོ་འདུག"
        val answer = c.check(text)!!
        assertEquals(listOf("I go there every day."), server.sent)
        assertTrue(answer.corrections.any { it.original == "go" && text.substring(it.startIndex, it.endIndex) == "go" })
        assertTrue("the device's Tibetan fix stays", answer.corrections.any { it.original.any { ch -> ch in 'ༀ'..'࿿' } })
    }

    @Test
    fun `with Harper on the phone the server is never asked`() = runTest {
        val server = FakeServer()
        val harper = object : EnglishLinter {
            override suspend fun lint(inputs: List<String>, words: suspend () -> WordLists) = inputs.map { "[]" }
        }
        val answer = check(server, harper).check("She go home.")!!
        assertTrue(server.sent.isEmpty())
        assertTrue(answer.corrections.isEmpty())
    }

    @Test
    fun `the server's misspelt words become spelling options, mapped and cached per sentence`() = runTest {
        val server = FakeServer()
        val c = check(server)
        val text = "She go home. My freind is here."
        val answer = c.check(text)!!
        assertEquals("only harper:spelling issues are kept", 1, answer.spelling.size)
        val issue = answer.spelling.single()
        assertEquals("freind", text.substring(issue.startIndex, issue.endIndex))
        assertEquals(listOf("friend", "fiend"), issue.options)
        assertEquals(answer.spelling, c.check(text)!!.spelling)
        assertEquals("from the cache", 1, server.sent.size)
    }

    @Test
    fun `the upload has what this device read, and English from the server is shown, never uploaded`() = runTest {
        val server = FakeServer()
        val text = "She go home.\nཁོང་གི་བོད་སཀད་ཡག་པོ་འདུག"
        val run = check(server).run(text, emptyList())!!
        assertTrue("the server's English fix is shown", run.response.corrections.any { it.original == "go" })
        val upload = run.upload!!
        assertEquals(text, upload.text)
        assertEquals("English was not read on this device", mapOf("bo" to RulesUpload.ENGINE_TIBETAN), upload.engines)
        assertTrue("no server fix in the upload", upload.fixes.none { it.original == "go" })
        assertTrue("the device's Tibetan fix is", upload.fixes.any { it.original.any { ch -> ch in 'ༀ'..'࿿' } })
        val items = RulesUpload.itemsToSend(upload.text, upload.fixes, emptySet(), UploadTrigger.ACCEPT, engineFor = { upload.engines[it] })
        assertEquals("only the Tibetan paragraph is sent", listOf("bo"), items.map { it.language })
    }

    @Test
    fun `with Harper on the phone the English results are uploaded as harper`() = runTest {
        val server = FakeServer()
        // "go" → "goes" as Harper would lint it (the bundle's filter keeps an agreement fix).
        val harper = object : EnglishLinter {
            override suspend fun lint(inputs: List<String>, words: suspend () -> WordLists) = inputs.map { input ->
                Regex("""\bgo\b""").findAll(input).joinToString(",", "[", "]") {
                    """{"kind":"Agreement","start":${it.range.first},"end":${it.range.last + 1},"message":"m","suggestions":[{"kind":0,"text":"goes"}]}"""
                }
            }
        }
        val text = "She go to school every day."
        val run = check(server, harper).run(text, emptyList())!!
        assertTrue(server.sent.isEmpty())
        assertTrue("Harper's fix is shown", run.response.corrections.any { it.replacement == "goes" })
        val upload = run.upload!!
        assertEquals(mapOf("bo" to RulesUpload.ENGINE_TIBETAN, "en" to RulesUpload.ENGINE_HARPER), upload.engines)
        assertEquals(run.response.corrections.map { it.startIndex to it.replacement }, upload.fixes.filter { it.kind == UploadFix.KIND_FIX }.map { it.start to it.replacement })
        val items = RulesUpload.itemsToSend(upload.text, upload.fixes, emptySet(), UploadTrigger.ACCEPT, engineFor = { upload.engines[it] })
        assertEquals(listOf("en" to "harper"), items.map { it.language to it.engine })
    }

    @Test
    fun `sentences are cut at their end punctuation and lines`() {
        val s = WithServerEnglish.sentencesOf("Hello there!  How are you?\nfine thanks 42", 10)
        assertEquals(listOf("Hello there!", "How are you?", "fine thanks 42"), s.map { it.text })
        assertEquals(listOf(10, 24, 37), s.map { it.start })
    }
}
