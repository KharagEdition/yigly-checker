package com.kharagedition.yiglychecker.assistant.rules

import com.dokar.quickjs.QuickJs
import com.google.gson.JsonArray
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.junit.AfterClass
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.BeforeClass
import org.junit.Test

/**
 * The personal dictionary in the real rules bundle (shared/rules-bundle/yigly-rules.min.js), in real
 * QuickJS on the JVM: every case of the shared contract shared/rule-fixtures/dictionary.json, called the
 * way the app will call it (strings and JSON in, JSON out), and tibetanQuickCheck with and without words.
 */
class DictionaryBundleTest {

    companion object {
        private lateinit var js: QuickJs

        private fun resource(name: String): String =
            DictionaryBundleTest::class.java.classLoader!!.getResourceAsStream(name)!!.bufferedReader().use { it.readText() }

        @BeforeClass
        @JvmStatic
        fun load() {
            runBlocking {
                js = QuickJs.create(Dispatchers.Default)
                js.evaluate<Any?>(resource(TibetanRules.BUNDLE_NAME), TibetanRules.BUNDLE_NAME)
            }
        }

        @AfterClass
        @JvmStatic
        fun close() = js.close()
    }

    /** YiglyRules.[function] with string arguments (as ASCII-only literals, as TibetanRules passes text) and numbers. */
    private fun call(function: String, vararg args: Any): JsonElement = runBlocking {
        val literals = args.joinToString(",") { if (it is Number) it.toString() else TibetanRules.asciiLiteral(it.toString()) }
        JsonParser.parseString(js.evaluate<String>("YiglyRules.$function($literals)"))
    }

    private val fixtures: JsonObject by lazy { JsonParser.parseString(resource("dictionary.json")).asJsonObject }

    private fun cases(name: String): List<JsonObject> = fixtures[name].asJsonArray.map { it.asJsonObject }

    @Test
    fun `validateWord and wordFromSpan pass the contract`() {
        for (c in cases("validate")) {
            val want = JsonObject().apply {
                addProperty("ok", c["ok"].asBoolean)
                if (c["ok"].asBoolean) {
                    add("word", c["word"]); add("script", c["script"])
                } else {
                    add("problem", c["problem"])
                }
            }
            assertEquals(c["input"].asString, want, call("validateWord", c["input"].asString))
        }
        for (c in cases("wordFromSpan")) assertEquals(c["span"].asString, c["word"], call("wordFromSpan", c["span"].asString))
    }

    @Test
    fun `findWords and filterAnswer pass the contract`() {
        for (c in cases("find")) {
            val got = call("findWords", c["text"].asString, c["words"].toString()).asJsonArray.map { m ->
                JsonArray().apply { add(m.asJsonObject["start"]); add(m.asJsonObject["end"]); add(m.asJsonObject["word"]) }
            }
            assertEquals(c["name"].asString, c["matches"].asJsonArray.toList(), got)
        }
        for (c in cases("filter")) {
            val answer = JsonObject().apply { add("corrections", c["corrections"]); c["possibleIssues"]?.let { add("possibleIssues", it) } }
            val got = call("filterAnswer", c["text"].asString, answer.toString(), c["words"].toString()).asJsonObject
            val keep = JsonArray().apply { c["keepCorrections"].asJsonArray.forEach { add(c["corrections"].asJsonArray[it.asInt]) } }
            assertEquals(c["name"].asString, keep, got["corrections"])
            c["possibleIssues"]?.let { issues ->
                val keepPossible = JsonArray().apply { c["keepPossible"].asJsonArray.forEach { add(issues.asJsonArray[it.asInt]) } }
                assertEquals(c["name"].asString, keepPossible, got["possibleIssues"])
            }
        }
    }

    @Test
    fun `applyListOps and the dismissal counter pass the contract`() {
        for (c in cases("listOps")) {
            val ops = JsonObject().apply { add("add", c["add"]); add("remove", c["remove"]) }
            val got = call("applyListOps", c["words"].toString(), ops.toString(), c["max"].asInt).asJsonObject
            assertEquals(c["name"].asString, c["result"], got["words"])
            val rejected = got["rejected"].asJsonArray.map { r -> JsonArray().apply { add(r.asJsonObject["word"]); add(r.asJsonObject["problem"]) } }
            assertEquals(c["name"].asString, c["rejected"].asJsonArray.toList(), rejected)
        }
        for (c in cases("dismissals")) {
            var state = call("emptyDismissals").toString()
            for (step in c["steps"].asJsonArray.map { it.asJsonArray }) {
                val (op, word, textKey) = (0..2).map { step[it].asString }
                val now = step[3].asLong
                state = (if (op == "dismiss") call("noteDismissal", state, word, textKey, now) else call("answerOffer", state, word, op, now)).toString()
            }
            for ((word, want) in c["offer"].asJsonObject.entrySet()) {
                assertEquals("${c["name"].asString}: $word", want.asBoolean, call("shouldOffer", state, word).asBoolean)
            }
        }
    }

    @Test
    fun `wordsInText gives the words to send, in order, up to the cap`() {
        val words = """["Tenzin","Samye","momo","Lhasa"]"""
        assertEquals(JsonParser.parseString("""["momo","Samye"]"""), call("wordsInText", "momo and Samye, then Lhasa.", words, 2))
        assertEquals(JsonParser.parseString("""["momo","Samye","Lhasa"]"""), call("wordsInText", "momo and Samye, then Lhasa.", words))
    }

    @Test
    fun `tibetanQuickCheck takes the words as an optional second argument`() {
        val text = "དཔེ་མཛོད་གི་ནང་ལ་དཔེ་ཆ་མང་པོ་ཡོད།"
        val plain = call("tibetanQuickCheck", text).asJsonObject
        assertEquals("ཀྱི", plain["corrections"].asJsonArray.single().asJsonObject["replacement"].asString)
        assertEquals(plain, call("tibetanQuickCheck", text, "[]"))
        assertEquals(plain, call("tibetanQuickCheck", text, """["Samye","བསམ་ཡས"]"""))
        val withWord = call("tibetanQuickCheck", text, """["གི"]""").asJsonObject
        assertTrue(withWord["corrections"].asJsonArray.isEmpty)
        assertEquals(text, withWord["original"].asString)
    }
}
