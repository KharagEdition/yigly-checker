package com.kharagedition.yiglychecker.keyboard

import com.google.gson.JsonArray
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import com.kharagedition.yiglychecker.keyboard.core.KeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.Suggestion
import com.kharagedition.yiglychecker.keyboard.core.SuggestionEngine
import com.kharagedition.yiglychecker.keyboard.core.TextDocument
import com.kharagedition.yiglychecker.keyboard.core.TypingContext
import com.kharagedition.yiglychecker.keyboard.core.WordCase
import com.kharagedition.yiglychecker.keyboard.core.english.Lexicon
import com.kharagedition.yiglychecker.keyboard.core.predict.TibetanLanguageModel
import java.io.File
import java.nio.ByteBuffer

/**
 * The language-neutral keyboard fixtures in `shared/keyboard-fixtures`, which the Swift tests
 * (`SharedFixtures.swift`) run too. A case that fails here and passes there (or the reverse) is a
 * platform difference to fix, not a fixture to edit.
 */
object SharedFixtures {
    /** The repository root: walk up from the working directory until `shared/keyboard-fixtures` is found. */
    val repoRoot: File by lazy {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null) {
            if (File(dir, "shared/keyboard-fixtures").isDirectory) return@lazy dir
            dir = dir.parentFile
        }
        error("shared/keyboard-fixtures not found above ${System.getProperty("user.dir")}")
    }

    val dir: File get() = File(repoRoot, "shared/keyboard-fixtures")

    fun text(name: String): String = File(dir, name).readText(Charsets.UTF_8)

    fun json(name: String): JsonObject = JsonParser.parseString(text(name)).asJsonObject

    /** The small test model (tools/tibetan-lm, --max-vocab 2500). */
    val fixtureModel: TibetanLanguageModel by lazy {
        TibetanLanguageModel(ByteBuffer.wrap(File(dir, "tibetan-fixture.ylm").readBytes()))
    }

    /** The English dictionary the keyboard ships (the iOS package resource; Gradle copies it into the APK's assets). */
    val englishDictionary: File
        get() = File(repoRoot, "iOS/Packages/YiglyCore/Sources/YiglyEnglish/Resources/en_US.ygld")

    val englishLexicon: Lexicon by lazy { Lexicon.load(englishDictionary) }
}

fun JsonObject.str(key: String): String = get(key).asString
fun JsonObject.strOrNull(key: String): String? = get(key)?.takeUnless { it.isJsonNull }?.asString
fun JsonObject.bool(key: String): Boolean? = get(key)?.takeUnless { it.isJsonNull }?.asBoolean
fun JsonObject.int(key: String): Int? = get(key)?.takeUnless { it.isJsonNull }?.asInt
fun JsonObject.double(key: String): Double? = get(key)?.takeUnless { it.isJsonNull }?.asDouble
fun JsonObject.strings(key: String): List<String>? = get(key)?.takeUnless { it.isJsonNull }?.asJsonArray?.map { it.asString }
fun JsonObject.objects(key: String): List<JsonObject> = get(key)?.asJsonArray?.map { it.asJsonObject } ?: emptyList()
fun JsonArray.objects(): List<JsonObject> = map { it.asJsonObject }
fun JsonElement.stringsOrNull(): List<String>? = if (isJsonNull) null else asJsonArray.map { it.asString }

/** Hex dump for assertion messages, so U+0F73 and U+0F71 U+0F72 can be told apart. */
fun String.hex(): String = codePoints().toArray().joinToString(" ") { "U+%04X".format(it) }

/** A document that behaves like a well-behaved host app: the cursor moves in UTF-16 units and backspace removes one code point. */
class FakeDocument(initial: String = "") : TextDocument {
    var text: String = initial
    var cursor: Int = initial.length

    override val textBeforeCursor: String get() = text.substring(0, cursor)
    override val textAfterCursor: String get() = text.substring(cursor)

    override fun moveCursor(offset: Int) {
        cursor = (cursor + offset).coerceIn(0, text.length)
    }

    override fun deleteBackward() {
        if (cursor == 0) return
        val cp = text.codePointBefore(cursor)
        val removed = Character.charCount(cp)
        text = text.substring(0, cursor - removed) + text.substring(cursor)
        cursor -= removed
    }

    override fun insertText(text: String) {
        this.text = textBeforeCursor + text + textAfterCursor
        cursor += text.length
    }
}

/** English engine stand-in of typing.json: fixes "teh" -> "the", suggests nothing else, records learned words. */
class FakeEnglish : SuggestionEngine {
    val learned = ArrayList<String>()

    override fun suggestions(context: TypingContext): List<Suggestion> =
        if (context.currentWord.isEmpty()) emptyList() else listOf(Suggestion(context.currentWord, Suggestion.Kind.VERBATIM))

    override fun autocorrection(word: String, context: TypingContext): String? {
        if (learned.contains(word)) return null
        return if (word.lowercase() == "teh") WordCase.match("the", word) else null
    }

    override fun learn(word: String) { learned.add(word) }
}

class NoEnglish : SuggestionEngine {
    override fun suggestions(context: TypingContext): List<Suggestion> = emptyList()
    override fun autocorrection(word: String, context: TypingContext): String? = null
    override fun learn(word: String) {}
}

fun freshStore(): KeyValueStore = com.kharagedition.yiglychecker.keyboard.core.InMemoryKeyValueStore()
