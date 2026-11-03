package com.kharagedition.yiglychecker.keyboard

import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.kharagedition.yiglychecker.keyboard.core.EditDistance
import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.core.Suggestion
import com.kharagedition.yiglychecker.keyboard.core.SuggestionEngine
import com.kharagedition.yiglychecker.keyboard.core.TypingContext
import com.kharagedition.yiglychecker.keyboard.core.TypingEngine
import com.kharagedition.yiglychecker.keyboard.core.WordCase
import com.kharagedition.yiglychecker.keyboard.core.predict.TibetanSuggestionEngine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test

/** typing.json: the keyboard's typing rules, key press by key press, the same script the Swift tests run. */
class TypingFixtureTest {
    private val fixture = SharedFixtures.json("typing.json")

    private class Run(val engine: TypingEngine, val doc: FakeDocument, val english: FakeEnglish, val store: com.kharagedition.yiglychecker.keyboard.core.KeyValueStore) {
        var clock = 0.0
        var chosen: String? = null
    }

    private fun start(case: JsonObject): Run {
        val store = freshStore()
        store.putString(KeyboardSettings.Key.SCRIPT, case.str("script"))
        store.putBoolean(KeyboardSettings.Key.WYLIE, case.bool("wylie") ?: false)
        case.bool("autocorrect")?.let { store.putBoolean(KeyboardSettings.Key.AUTOCORRECT, it) }
        val english = FakeEnglish()
        val tibetan: SuggestionEngine? = if (case.bool("tibetanModel") == true) TibetanSuggestionEngine(SharedFixtures.fixtureModel) else null
        lateinit var run: Run
        val engine = TypingEngine(if (tibetan != null) NoEnglish() else english, tibetan, store) { run.clock }
        val doc = FakeDocument(case.strOrNull("text") ?: "")
        engine.document = doc
        engine.refresh()
        run = Run(engine, doc, english, store)
        return run
    }

    private fun action(name: String): KeyAction = when (name) {
        "space" -> KeyAction.Space
        "backspace" -> KeyAction.Backspace
        "shift" -> KeyAction.Shift
        "subjoin" -> KeyAction.Subjoin
        "switchScript" -> KeyAction.SwitchScript
        "toggleWylie" -> KeyAction.ToggleWylie
        "return" -> KeyAction.Return
        else -> KeyAction.Text(name)
    }

    private fun press(run: Run, key: JsonElement) {
        var after = 1.0
        if (key.isJsonPrimitive) {
            run.engine.handle(action(key.asString))
        } else {
            val o = key.asJsonObject
            o.double("after")?.let { after = it }
            when {
                o.has("text") -> run.engine.handle(KeyAction.Text(o.str("text")))
                o.has("key") -> run.engine.handle(action(o.str("key")))
                o.has("choose") -> run.engine.choose(Suggestion(o.str("choose"), Suggestion.Kind.valueOf(o.str("kind").uppercase())))
                o.has("chooseFirstSuggestion") -> {
                    val pick = run.engine.suggestions.firstOrNull()
                    assertNotNull("no suggestions to choose from", pick)
                    run.chosen = pick!!.text
                    run.engine.choose(pick)
                }
                else -> throw AssertionError("unknown key $o")
            }
        }
        run.clock += after
    }

    @Test
    fun cases() {
        for (case in fixture.objects("cases")) {
            val name = case.str("name")
            val run = start(case)
            for (key in case.getAsJsonArray("keys")) press(run, key)
            val expect = case.getAsJsonObject("expect")
            expect.strOrNull("text")?.let { assertEquals("$name: text", it, run.doc.text) }
            expect.strOrNull("textIs")?.let { assertEquals("$name: text", it.replace("{chosen}", run.chosen ?: "?"), run.doc.text) }
            expect.strOrNull("shift")?.let { assertEquals("$name: shift", it, run.engine.shift.name.lowercase()) }
            expect.strOrNull("script")?.let { assertEquals("$name: script", it, run.engine.script.raw) }
            expect.bool("wylie")?.let { assertEquals("$name: wylie", it, run.engine.wylie) }
            expect.bool("subjoinArmed")?.let { assertEquals("$name: subjoinArmed", it, run.engine.subjoinArmed) }
            expect.strOrNull("wylieBuffer")?.let { assertEquals("$name: wylieBuffer", it, run.engine.wylieBuffer) }
            expect.strOrNull("wyliePreview")?.let { assertEquals("$name: wyliePreview", it, run.engine.wyliePreview) }
            expect.strings("learned")?.let { assertEquals("$name: learned", it, run.english.learned) }
            expect.strOrNull("settingScript")?.let { assertEquals("$name: saved script", it, run.store.getString(KeyboardSettings.Key.SCRIPT)) }
            expect.bool("settingWylie")?.let { assertEquals("$name: saved wylie", it, run.store.getBoolean(KeyboardSettings.Key.WYLIE)) }
            expect.strOrNull("firstSuggestion")?.let { assertEquals("$name: first suggestion", it, run.engine.suggestions.firstOrNull()?.text) }
            expect.bool("firstIsAutocorrect")?.let { assertEquals("$name: first is autocorrect", it, run.engine.suggestions.firstOrNull()?.isAutocorrect) }
        }
    }

    @Test
    fun context() {
        for (case in fixture.objects("context")) {
            val ctx = TypingContext.of(case.str("before"))
            val label = "context(${case.str("before").replace("\n", "\\n")})"
            assertEquals("$label.currentWord", case.str("currentWord"), ctx.currentWord)
            assertEquals("$label.previousWords", case.strings("previousWords"), ctx.previousWords)
            assertEquals("$label.startsSentence", case.bool("startsSentence"), ctx.startsSentence)
        }
    }

    @Test
    fun wordCase() {
        for (case in fixture.objects("wordCase")) {
            assertEquals(case.str("expect"), WordCase.match(case.str("suggestion"), case.str("typed")))
        }
    }

    @Test
    fun editDistance() {
        for (case in fixture.objects("editDistance")) {
            assertEquals("${case.str("a")} vs ${case.str("b")}", case.int("expect"), EditDistance.between(case.str("a"), case.str("b")))
        }
    }
}
