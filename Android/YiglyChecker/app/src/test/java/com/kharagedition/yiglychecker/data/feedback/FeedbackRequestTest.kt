package com.kharagedition.yiglychecker.data.feedback

import com.google.gson.Gson
import com.google.gson.JsonParser
import com.kharagedition.yiglychecker.data.remote.interceptor.RequestIdInterceptor
import okhttp3.Request
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FeedbackRequestTest {

    private val translation = FeedbackTarget(
        feature = FeedbackFeature.TRANSLATION,
        screen = "assistant_sheet",
        requestId = "3f1c0e7a-1111-4222-8333-444455556666",
        inputText = "Hello, how are you?",
        outputText = "ཁྱེད་རང་སྐུ་གཟུགས་བདེ་པོ་ཡིན་པས།",
        model = "gemini-2.5-flash",
        provider = "google",
        sourceLanguage = "en",
        targetLanguage = "bo"
    )

    @Test
    fun `a thumbs down with issues and a comment carries everything on one request`() {
        val r = FeedbackRequest.build(
            translation,
            FeedbackRating.DOWN,
            issues = listOf(FeedbackIssue.UNNATURAL, FeedbackIssue.WRONG_TRANSLATION),
            comment = "  Too formal for a text message  ",
            anonId = "anon-1",
            appVersion = "1.30"
        )
        assertEquals("translation", r.feature)
        assertEquals("down", r.rating)
        assertEquals(translation.requestId, r.requestId)
        // In the table's order, whatever order they were ticked in.
        assertEquals(listOf("wrong_translation", "unnatural"), r.issues)
        assertEquals("Too formal for a text message", r.comment)
        assertEquals("Hello, how are you?", r.inputText)
        assertEquals(translation.outputText, r.outputText)
        assertEquals("gemini-2.5-flash", r.model)
        assertEquals("google", r.provider)
        assertEquals("en", r.sourceLanguage)
        assertEquals("bo", r.targetLanguage)
        assertEquals("android", r.platform)
        assertEquals("anon-1", r.anonId)
        assertEquals("1.30", r.appVersion)
        assertEquals("assistant_sheet", r.screen)
        assertTrue(r.isSendable)
    }

    @Test
    fun `long text is trimmed to what the server takes`() {
        val r = FeedbackRequest.build(
            translation.copy(inputText = "a".repeat(12_000), outputText = "b".repeat(25_000)),
            FeedbackRating.UP,
            comment = "c".repeat(3_000)
        )
        assertEquals(FeedbackRequest.MAX_INPUT, r.inputText!!.length)
        assertEquals(FeedbackRequest.MAX_OUTPUT, r.outputText!!.length)
        assertEquals(FeedbackRequest.MAX_COMMENT, r.comment!!.length)
    }

    @Test
    fun `blank values are left out, so the strict schema never sees empty strings`() {
        val r = FeedbackRequest.build(
            translation.copy(model = "", provider = " ", requestId = null),
            FeedbackRating.DOWN,
            comment = "   "
        )
        assertNull(r.comment)
        assertNull(r.model)
        assertNull(r.provider)
        assertNull(r.requestId)
        assertNull(r.issues)

        val json = JsonParser.parseString(Gson().toJson(r)).asJsonObject
        assertFalse(json.has("comment"))
        assertFalse(json.has("model"))
        assertFalse(json.has("suggestion"))
        assertEquals("down", json["rating"].asString)
        assertEquals("android", json["platform"].asString)
    }

    @Test
    fun `report a problem without the tick box sends no text`() {
        val target = FeedbackTarget(FeedbackFeature.GENERAL, screen = "profile", inputText = "my draft")
        val without = FeedbackRequest.build(target, rating = null, issues = listOf(FeedbackIssue.APP_BUG), comment = "Crashed", includeText = false)
        assertNull(without.inputText)
        assertNull(without.rating)
        assertEquals("general", without.feature)
        assertTrue(without.isSendable)

        val with = FeedbackRequest.build(target, rating = null, comment = "Crashed", includeText = true)
        assertEquals("my draft", with.inputText)
    }

    @Test
    fun `nothing to send is caught before the server refuses it`() {
        val r = FeedbackRequest.build(FeedbackTarget(FeedbackFeature.GENERAL, "profile"), rating = null)
        assertFalse(r.isSendable)
    }

    @Test
    fun `a wrong suggestion carries the suggestion`() {
        val target = FeedbackTarget(
            FeedbackFeature.GRAMMAR,
            "editor",
            inputText = "She dont like it",
            suggestion = SuggestionRef("dont", "don't", "spelling")
        )
        val json = JsonParser.parseString(Gson().toJson(FeedbackRequest.build(target, FeedbackRating.DOWN))).asJsonObject
        val s = json["suggestion"].asJsonObject
        assertEquals("dont", s["original"].asString)
        assertEquals("don't", s["replacement"].asString)
        assertEquals("spelling", s["type"].asString)
    }

    @Test
    fun `each feature offers the chips of the design table`() {
        fun FeedbackFeature.apis() = issues.map { it.api }
        assertEquals(
            listOf("wrong_correction", "missed_error", "changed_meaning", "bad_tibetan", "too_slow", "other"),
            FeedbackFeature.GRAMMAR.apis()
        )
        assertEquals(
            listOf("changed_meaning", "unnatural", "bad_tibetan", "wrong_language", "too_slow", "offensive", "other"),
            FeedbackFeature.TONE.apis()
        )
        assertEquals(FeedbackFeature.TONE.apis(), FeedbackFeature.HUMANIZE.apis())
        assertEquals(
            listOf("wrong_translation", "changed_meaning", "unnatural", "bad_tibetan", "wrong_language", "too_slow", "offensive", "other"),
            FeedbackFeature.TRANSLATION.apis()
        )
        assertEquals(
            listOf("unnatural", "bad_tibetan", "wrong_language", "too_slow", "offensive", "other"),
            FeedbackFeature.CONTENT.apis()
        )
        assertEquals(listOf("too_slow", "app_bug", "other"), FeedbackFeature.GENERAL.apis())
        assertEquals(FeedbackFeature.GENERAL.apis(), FeedbackFeature.KEYBOARD.apis())
    }

    @Test
    fun `results of one call are told apart, suggestions too`() {
        val v0 = translation.copy(variant = "v0")
        val v1 = translation.copy(variant = "v1")
        assertFalse(v0.key == v1.key)
        val s = translation.copy(suggestion = SuggestionRef("a", "b", "spelling"))
        assertFalse(s.key == translation.key)
    }

    @Test
    fun `languages use bo and en for Tibetan and English`() {
        assertEquals("bo", languageCode("tibetan"))
        assertEquals("en", languageCode("English"))
        assertEquals("nepali", languageCode("nepali"))
        assertNull(languageCode(null))
        assertEquals("bo", writingLanguage("བོད་ཡིག"))
        assertEquals("en", writingLanguage("Hello"))
    }

    @Test
    fun `a 21-character language name is sent whole`() {
        // "chinese (traditional)" is 21 characters; a cap of 20 sent "chinese (traditiona".
        val name = "chinese (traditional)"
        val r = FeedbackRequest.build(
            translation.copy(language = name, sourceLanguage = name, targetLanguage = name),
            FeedbackRating.DOWN
        )
        assertEquals(name, r.language)
        assertEquals(name, r.sourceLanguage)
        assertEquals(name, r.targetLanguage)
        // Same as the backend's MAX_LANGUAGE_LENGTH.
        assertEquals(40, FeedbackRequest.MAX_LANGUAGE_LENGTH)
    }

    @Test
    fun `only AI calls get a request id`() {
        fun call(path: String) = RequestIdInterceptor.isAiCall(Request.Builder().url("https://api.example.com/v1/$path").build())
        assertTrue(call("grammar/check-v2"))
        assertTrue(call("tone/adjust"))
        assertTrue(call("humanize"))
        assertTrue(call("translation/translate"))
        assertTrue(call("content/generate"))
        assertFalse(call("events"))
        assertFalse(call("feedback"))
        assertFalse(call("user/quota"))
    }
}
