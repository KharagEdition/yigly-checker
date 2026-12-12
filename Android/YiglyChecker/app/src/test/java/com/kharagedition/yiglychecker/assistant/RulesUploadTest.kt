package com.kharagedition.yiglychecker.assistant

import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import com.kharagedition.yiglychecker.assistant.rules.InstantCheck
import com.kharagedition.yiglychecker.assistant.rules.InstantRun
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCorrection
import com.kharagedition.yiglychecker.data.remote.dto.QuickCheckAnswer
import com.kharagedition.yiglychecker.data.remote.dto.QuickPossibleIssue
import com.kharagedition.yiglychecker.keyboard.SharedFixtures
import com.kharagedition.yiglychecker.keyboard.core.FieldPrivacy
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * The rules-results upload ([RulesUpload], [RulesUploader], and its wiring in [CheckSession]): the
 * shared contract shared/rule-fixtures/rules-upload.json (the web, extension, desktop and iOS run the
 * same cases), then the "final text only" behaviour: one send per settled text, never one per typing
 * pause; offline or signed out nothing is sent, then or later; unchanged paragraphs are not sent
 * again; private fields never upload.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class RulesUploadTest {

    // ── Shared fixture ───────────────────────────────────────────────────

    private val fixture: JsonObject by lazy {
        JsonParser.parseString(File(SharedFixtures.repoRoot, "shared/rule-fixtures/rules-upload.json").readText(Charsets.UTF_8)).asJsonObject
    }

    private fun fixOf(o: JsonObject) = UploadFix(
        start = o["start"].asInt,
        end = o["end"].asInt,
        original = o["original"].asString,
        replacement = o["replacement"].asString,
        ruleId = o["ruleId"]?.takeUnless { it.isJsonNull }?.asString,
        errorType = o["errorType"].asString,
        kind = o["kind"].asString,
        options = o["options"]?.asJsonArray?.map { it.asString }
    )

    @Test
    fun `every case of the shared fixture gives exactly its items`() {
        val cases = fixture["cases"].asJsonArray
        assertTrue("fixture has cases", cases.size() >= 7)
        for (c in cases.map { it.asJsonObject }) {
            val id = c["id"].asString
            val items = RulesUpload.itemsToSend(
                text = c["text"].asString,
                fixes = c["fixes"].asJsonArray.map { fixOf(it.asJsonObject) },
                sent = c["sent"].asJsonArray.map { it.asString }.toSet(),
                trigger = UploadTrigger.IDLE
            )
            val actual = JsonArray().apply { items.forEach { add(RulesUpload.itemJson(it)) } }
            assertEquals(id, c["items"].asJsonArray, actual)
        }
    }

    @Test
    fun `paragraphs split on every line break and keep UTF-16 offsets`() {
        val text = "a\u2028b\u2029c\r\nd\re\nf"
        assertEquals(listOf("a", "b", "c", "d", "e", "f"), RulesUpload.paragraphsOf(text).map { it.text })
        val p = RulesUpload.paragraphsOf("😀 x\ny").first()
        assertEquals(0 to 4, p.start to p.end) // the emoji is two UTF-16 units, as in the TS module
    }

    @Test
    fun `blank means JavaScript's trim, so a BOM-only line is never sent (the server would refuse the batch)`() {
        assertEquals(listOf("Hi", "there"), RulesUpload.paragraphsOf("Hi\n\uFEFF\nthere\n\u3000\u00A0").map { it.text })
        // U+001C to U+001F are not white space in JavaScript (they are in Kotlin): kept, as the server keeps them.
        assertEquals(listOf("a", "\u001F"), RulesUpload.paragraphsOf("a\n\u001F").map { it.text })
        assertEquals("x", RulesUpload.jsTrim("\uFEFF\u2000x\u205F"))
        // The 5000 limit counts the JS-trimmed length.
        val padded = "\uFEFF".repeat(10) + "a".repeat(5000)
        assertEquals(1, RulesUpload.itemsToSend(padded, emptyList(), emptySet(), UploadTrigger.IDLE).size)
    }

    @Test
    fun `a BOM-only text is never sent`() = runTest {
        val net = Net()
        val up = uploader(net)
        up.update("f1", englishRun("\uFEFF"))
        assertEquals(0, up.settle("f1", UploadTrigger.BLUR))
        after(RulesUpload.IDLE_MILLIS * 2)
        assertTrue(net.batches.isEmpty())
    }

    @Test
    fun `a paragraph over 5000 characters and a language without an engine are not sent`() {
        val long = "a".repeat(5001)
        assertEquals(listOf("ok"), RulesUpload.itemsToSend("$long\nok", emptyList(), emptySet(), UploadTrigger.IDLE).map { it.text })
        val tibetanOnly = RulesUpload.itemsToSend(
            "ང་ལྷ་སར་འགྲོ།\nHello world", emptyList(), emptySet(), UploadTrigger.IDLE,
            engineFor = mapOf("bo" to RulesUpload.ENGINE_TIBETAN)::get
        )
        assertEquals(listOf("bo"), tibetanOnly.map { it.language })
        val withEnglish = RulesUpload.itemsToSend(
            "ང་ལྷ་སར་འགྲོ།\nHello world", emptyList(), emptySet(), UploadTrigger.IDLE,
            engineFor = mapOf("bo" to RulesUpload.ENGINE_TIBETAN, "en" to "android-english")::get
        )
        assertEquals(listOf("tibetan-rules", "android-english"), withEnglish.map { it.engine })
    }

    @Test
    fun `the request body has an explicit null ruleId and leaves out unset optional fields`() {
        val batch = RulesUploadBatch(
            "android", "1.60",
            listOf(UploadItem("i wnat", "en", "android-english", trigger = UploadTrigger.AI_CHECK, fixes = listOf(UploadFix(2, 6, "wnat", "want", null, "spelling", "fix"))))
        )
        val json = RulesUpload.toJson(batch).toString()
        assertEquals(
            """{"platform":"android","appVersion":"1.60","items":[{"text":"i wnat","language":"en","engine":"android-english","trigger":"ai_check","fixes":[{"start":2,"end":6,"original":"wnat","replacement":"want","ruleId":null,"errorType":"spelling","kind":"fix"}]}]}""",
            json
        )
    }

    @Test
    fun `the Tibetan rules answer becomes fixes and flags with rule ids`() {
        val text = "ང་ལྷ་སར་འགྲོ་གི་ཡོད།"
        val answer = QuickCheckAnswer(
            original = text,
            corrections = listOf(GrammarCorrection(errorType = "spelling", original = "ལྷ", replacement = "ལྷ", startIndex = 2, endIndex = 4)),
            possibleIssues = listOf(QuickPossibleIssue(ruleId = "CASE-15", errorType = "grammar", original = "གི", options = listOf("གིས"), startIndex = 13, endIndex = 15)),
        )
        val fixes = RulesUpload.fixesFromAnswer(answer)
        assertEquals(listOf("fix", "flag"), fixes.map { it.kind })
        assertEquals(listOf(null, "CASE-15"), fixes.map { it.ruleId })
        assertEquals("གིས", fixes[1].replacement)
        assertEquals(listOf("གིས"), fixes[1].options)
        // Offsets outside the text are dropped, not sent.
        assertTrue(RulesUpload.fixesFromAnswer(answer.copy(possibleIssues = listOf(QuickPossibleIssue(startIndex = 3, endIndex = 99)))).none { it.kind == "flag" })
    }

    // ── Uploader ─────────────────────────────────────────────────────────

    private class Net(var online: Boolean = true, var signedIn: Boolean = true, var account: String = "A") {
        val batches = mutableListOf<RulesUploadBatch>()
        val items get() = batches.flatMap { it.items }
    }

    private fun TestScope.uploader(net: Net) = RulesUploader(
        scope = backgroundScope,
        send = { net.batches += it },
        isOnline = { net.online },
        isSignedIn = { net.signedIn },
        appVersion = "1.60",
        account = { net.account }
    )

    private fun TestScope.after(ms: Long) {
        advanceTimeBy(ms)
        runCurrent()
    }

    private fun tibetanRun(text: String, fixes: List<UploadFix> = emptyList()) =
        RulesRun(text, fixes, mapOf("bo" to RulesUpload.ENGINE_TIBETAN))

    private fun englishRun(text: String) = RulesRun(text, emptyList(), mapOf("en" to "android-english"))

    @Test
    fun `typing a sentence sends only the final text, once, after 12 s of quiet`() = runTest {
        val net = Net()
        val up = uploader(net)
        val typed = listOf("i", "i wnat", "i wnat to", "i wnat to go", "i wnat to go to delhi", "i wnat to go to delhi and visit india gate.")
        for (t in typed) {
            up.update("f1", englishRun(t))
            after(2_000)
        }
        assertTrue("nothing while typing", net.batches.isEmpty())
        after(RulesUpload.IDLE_MILLIS)
        assertEquals(listOf(typed.last()), net.items.map { it.text })
        assertEquals("idle", net.items.single().trigger.wire)
        assertEquals("android", net.batches.single().platform)
        assertEquals("f1", net.items.single().fieldId)
        // And nothing more later.
        after(60_000)
        assertEquals(1, net.batches.size)
    }

    @Test
    fun `typing Tibetan syllable by syllable sends one final paragraph`() = runTest {
        val net = Net()
        val up = uploader(net)
        val typed = listOf("ང", "ང་", "ང་ལྷ", "ང་ལྷ་སར", "ང་ལྷ་སར་འགྲོ", "ང་ལྷ་སར་འགྲོ་གི་ཡོད།")
        val flag = UploadFix(13, 15, "གི", "གིས", "CASE-15", "grammar", "flag", listOf("གིས"))
        typed.forEachIndexed { i, t ->
            up.update("f1", tibetanRun(t, if (i == typed.lastIndex) listOf(flag) else emptyList()))
            after(500)
        }
        after(RulesUpload.IDLE_MILLIS)
        val item = net.items.single()
        assertEquals(typed.last(), item.text)
        assertEquals("bo", item.language)
        assertEquals("tibetan-rules", item.engine)
        assertEquals(listOf(flag), item.fixes)
    }

    @Test
    fun `an AI check of the same text sends at once, and the idle timer then has nothing left`() = runTest {
        val net = Net()
        val up = uploader(net)
        up.update("f1", englishRun("Hello wrld."))
        assertEquals(0, up.settle("f1", UploadTrigger.AI_CHECK, onlyText = "Hello world."))
        assertEquals(1, up.settle("f1", UploadTrigger.AI_CHECK, onlyText = "Hello wrld."))
        runCurrent()
        assertEquals("ai_check", net.items.single().trigger.wire)
        after(RulesUpload.IDLE_MILLIS * 2)
        assertEquals(1, net.batches.size)
    }

    @Test
    fun `offline the text is dropped, and nothing is sent when the network comes back`() = runTest {
        val net = Net(online = false)
        val up = uploader(net)
        up.update("f1", englishRun("Written on a plane."))
        after(RulesUpload.IDLE_MILLIS)
        assertEquals(0, up.settle("f1", UploadTrigger.BLUR))
        net.online = true
        after(RulesUpload.IDLE_MILLIS * 5)
        assertEquals(0, up.settle("f1", UploadTrigger.BLUR))
        assertTrue(net.batches.isEmpty())
        assertEquals("", up.pending("f1"))
    }

    @Test
    fun `signed out nothing is sent`() = runTest {
        val net = Net(signedIn = false)
        val up = uploader(net)
        up.update("f1", englishRun("Nobody is signed in."))
        assertEquals(0, up.settle("f1", UploadTrigger.CLOSE))
        up.update("f1", englishRun("Still nobody."))
        after(RulesUpload.IDLE_MILLIS)
        assertTrue(net.batches.isEmpty())
    }

    @Test
    fun `update then sign-out then 12 s sends nothing`() = runTest {
        val net = Net()
        val up = uploader(net)
        up.update("f1", englishRun("Typed by account A."))
        // Sign-out: the token is gone, the generation changes and RulesUploads forgets every field.
        net.signedIn = false
        net.account = "signed-out"
        up.forget()
        after(RulesUpload.IDLE_MILLIS)
        assertTrue(net.batches.isEmpty())
    }

    @Test
    fun `text read under account A is never sent with account B's token`() = runTest {
        val net = Net()
        val up = uploader(net)
        up.update("f1", englishRun("Typed by account A."))
        net.account = "B" // B signed in within the 12 s (even without the forget subscription)
        after(RulesUpload.IDLE_MILLIS)
        up.update("f2", englishRun("Typed by account A too."))
        net.account = "C"
        assertEquals(0, up.settle("f2", UploadTrigger.BLUR))
        assertTrue(net.batches.isEmpty())
    }

    @Test
    fun `text typed while signed out is not sent after a sign-in`() = runTest {
        val net = Net(signedIn = false, account = "none")
        val up = uploader(net)
        up.update("f1", englishRun("Typed while signed out."))
        net.signedIn = true
        assertEquals(0, up.settle("f1", UploadTrigger.BLUR))
        after(RulesUpload.IDLE_MILLIS * 2)
        assertTrue(net.batches.isEmpty())
    }

    @Test
    fun `a failed request is dropped without retry`() = runTest {
        var calls = 0
        val up = RulesUploader(backgroundScope, send = { calls++; error("500") }, isOnline = { true }, isSignedIn = { true })
        up.update("f1", englishRun("Fails once."))
        up.settle("f1", UploadTrigger.BLUR)
        after(RulesUpload.IDLE_MILLIS * 5)
        assertEquals(1, calls)
    }

    @Test
    fun `unchanged paragraphs are not sent again`() = runTest {
        val net = Net()
        val up = uploader(net)
        up.update("f1", englishRun("First paragraph.\nSecond one."))
        up.settle("f1", UploadTrigger.BLUR)
        up.update("f1", englishRun("First paragraph.\nSecond one, edited."))
        up.settle("f1", UploadTrigger.BLUR)
        up.update("f1", englishRun("First paragraph.\nSecond one, edited."))
        assertEquals(0, up.settle("f1", UploadTrigger.BLUR))
        runCurrent()
        assertEquals(listOf("First paragraph.", "Second one.", "Second one, edited."), net.items.map { it.text })
    }

    @Test
    fun `at most 20 items per request`() = runTest {
        val net = Net()
        val up = uploader(net)
        up.update("f1", englishRun((1..45).joinToString("\n") { "Line $it." }))
        assertEquals(45, up.settle("f1", UploadTrigger.CLOSE))
        runCurrent()
        assertEquals(listOf(20, 20, 5), net.batches.map { it.items.size })
    }

    @Test
    fun `forget drops the pending text unsent`() = runTest {
        val net = Net()
        val up = uploader(net)
        up.update("f1", englishRun("Signed out before it settled."))
        up.forget()
        after(RulesUpload.IDLE_MILLIS * 2)
        assertTrue(net.batches.isEmpty())
    }

    // ── CheckSession wiring ──────────────────────────────────────────────

    /** Rules that read every text and flag nothing, with the upload's engines. */
    private class Rules : InstantCheck {
        override suspend fun check(text: String): GrammarCheckResponse? = GrammarCheckResponse(original = text)
        override suspend fun run(text: String, words: List<String>): InstantRun =
            InstantRun(GrammarCheckResponse(original = text), RulesRun(text, emptyList(), mapOf("bo" to "tibetan-rules", "en" to "android-english")))
    }

    private fun TestScope.session(sink: RulesUploadSink, repo: FakeAssistantRepository = FakeAssistantRepository()) =
        CheckSession(repo, backgroundScope, minChars = 1, instant = Rules(), instantDelayMillis = 300, rulesUpload = sink).also {
            it.instantRules = true
        }

    @Test
    fun `the session sends the field's final text on blur, not per keystroke`() = runTest {
        val net = Net()
        val s = session(uploader(net))
        for (t in listOf("i", "i wnat", "i wnat to go")) {
            s.setText(t)
            after(400)
        }
        assertTrue(net.batches.isEmpty())
        s.reset()
        runCurrent()
        assertEquals(listOf("i wnat to go"), net.items.map { it.text })
        assertEquals("blur", net.items.single().trigger.wire)
    }

    @Test
    fun `the session settles on an AI check of the same text and on accept`() = runTest {
        val net = Net()
        val repo = FakeAssistantRepository().apply { grammar = { FakeAssistantRepository.response(it, FakeAssistantRepository.fix(2, "wnat", "want", "spelling")) } }
        val s = session(uploader(net), repo)
        s.setText("i wnat to go")
        after(400)
        s.check()
        runCurrent()
        assertEquals(listOf("ai_check"), net.items.map { it.trigger.wire })
        val id = s.state.value.issues.first().id
        s.accept(id)
        s.setText("i want to go home") // the user types on; the rules read it
        after(400)
        s.reset(UploadTrigger.CLOSE)
        runCurrent()
        assertEquals(listOf("ai_check", "close"), net.items.map { it.trigger.wire })
        assertEquals("i want to go home", net.items.last().text)
    }

    @Test
    fun `a new keyboard field settles the last one and gets a new upload id`() = runTest {
        val net = Net()
        val s = session(uploader(net))
        s.setText("first field text")
        after(400)
        s.newUploadField(UploadTrigger.BLUR)
        runCurrent()
        s.setText("second field text")
        after(400)
        s.newUploadField(UploadTrigger.BLUR)
        runCurrent()
        assertEquals(listOf("first field text", "second field text"), net.items.map { it.text })
        assertEquals(listOf("blur", "blur"), net.items.map { it.trigger.wire })
        assertEquals(2, net.items.map { it.fieldId }.distinct().size)
        // Nothing left for the idle timer.
        after(RulesUpload.IDLE_MILLIS * 2)
        assertEquals(2, net.items.size)
    }

    @Test
    fun `private keyboard fields never upload`() = runTest {
        val net = Net()
        val s = session(uploader(net))
        for (privacy in listOf(
            FieldPrivacy.of(FieldPrivacy.TYPE_CLASS_TEXT or FieldPrivacy.TYPE_TEXT_VARIATION_PASSWORD),
            FieldPrivacy.of(FieldPrivacy.TYPE_CLASS_TEXT, FieldPrivacy.IME_FLAG_NO_PERSONALIZED_LEARNING),
            FieldPrivacy.of(FieldPrivacy.TYPE_CLASS_TEXT or FieldPrivacy.TYPE_TEXT_FLAG_NO_SUGGESTIONS),
            FieldPrivacy.of(FieldPrivacy.TYPE_CLASS_NUMBER),
        )) {
            assertFalse(privacy.maySend)
            s.rulesUploadAllowed = privacy.maySend
            s.fieldChanged("secret text here")
            after(RulesUpload.IDLE_MILLIS * 2)
            s.check()
            runCurrent()
            s.reset(UploadTrigger.CLOSE)
            runCurrent()
        }
        assertTrue(net.batches.isEmpty())
    }

    /** Chrome restarts the input when focus moves to another field, so the session is not reset. */
    @Test
    fun `an answer that comes after the move to a normal field does not upload the private field's text`() = runTest {
        // Moving on during the typing pause (100 ms) and while the rules run (400 ms).
        for (moved in listOf(100L, 400L)) {
        val net = Net()
        val slow = object : InstantCheck by Rules() {
            override suspend fun run(text: String, words: List<String>): InstantRun? {
                delay(1_000)
                return Rules().run(text, words)
            }
        }
        val s = CheckSession(FakeAssistantRepository(), backgroundScope, minChars = 1, instant = slow,
            instantDelayMillis = 300, rulesUpload = uploader(net)).also { it.instantRules = true }
        s.rulesUploadAllowed = false
        s.setText("typed in a no-suggestion field")
        after(moved)
        s.rulesUploadAllowed = true
        after(RulesUpload.IDLE_MILLIS * 2)
        s.reset()
        runCurrent()
        assertTrue("moved after $moved ms", net.batches.isEmpty())
        }
    }

    @Test
    fun `turning uploads off drops what was pending, and sign-out resets send nothing`() = runTest {
        val net = Net()
        val s = session(uploader(net))
        s.setText("typed in a normal field")
        after(400)
        s.rulesUploadAllowed = false
        s.rulesUploadAllowed = true
        after(RulesUpload.IDLE_MILLIS * 2)
        s.setText("then signed out")
        after(400)
        s.reset(upload = null)
        after(RulesUpload.IDLE_MILLIS * 2)
        assertTrue(net.batches.isEmpty())
    }
}
