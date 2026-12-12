package com.kharagedition.yiglychecker.keyboard

import android.text.InputType
import com.google.gson.GsonBuilder
import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.kharagedition.yiglychecker.keyboard.core.FieldPrivacy
import com.kharagedition.yiglychecker.keyboard.core.InMemoryKeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.core.AiAction
import com.kharagedition.yiglychecker.keyboard.core.AiBar
import com.kharagedition.yiglychecker.keyboard.core.NumberPad
import com.kharagedition.yiglychecker.keyboard.core.NumberPadKind
import com.kharagedition.yiglychecker.keyboard.core.PasteOffer
import com.kharagedition.yiglychecker.keyboard.core.Suggestion
import com.kharagedition.yiglychecker.keyboard.core.SuggestionEngine
import com.kharagedition.yiglychecker.keyboard.core.TextDocument
import com.kharagedition.yiglychecker.keyboard.core.TypingContext
import com.kharagedition.yiglychecker.keyboard.core.TypingEngine
import com.kharagedition.yiglychecker.keyboard.layout.KeyRows
import com.kharagedition.yiglychecker.keyboard.layout.KeyStyle
import com.kharagedition.yiglychecker.keyboard.layout.NumberPadLayout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * The number pad for number, PIN, phone and date fields: which fields get it (`inputType`), which
 * keys it has, when Tibetan digits are offered, and what stays off in a PIN field.
 */
class NumberPadTest {

    private fun texts(rows: KeyRows): List<List<String>> = rows.map { row ->
        row.map { key ->
            when (val a = key.action) {
                is KeyAction.Text -> if (key.style == KeyStyle.SPACER) "" else a.text
                KeyAction.Backspace -> "⌫"
                KeyAction.Return -> "⏎"
                KeyAction.ToggleDigits -> "toggle:${key.label}"
                else -> "?"
            }
        }
    }

    private fun pad(inputType: Int, tibetanKeyboard: Boolean = false, tibetanDigits: Boolean = false): List<List<String>> =
        texts(NumberPadLayout.rows(NumberPad.of(inputType)!!, tibetanKeyboard, tibetanDigits, "done"))

    // inputType → pad

    @Test
    fun constantsAreTheFrameworks() {
        assertEquals(InputType.TYPE_MASK_CLASS, NumberPad.TYPE_MASK_CLASS)
        assertEquals(InputType.TYPE_MASK_VARIATION, NumberPad.TYPE_MASK_VARIATION)
        assertEquals(InputType.TYPE_CLASS_NUMBER, NumberPad.TYPE_CLASS_NUMBER)
        assertEquals(InputType.TYPE_CLASS_PHONE, NumberPad.TYPE_CLASS_PHONE)
        assertEquals(InputType.TYPE_CLASS_DATETIME, NumberPad.TYPE_CLASS_DATETIME)
        assertEquals(InputType.TYPE_NUMBER_VARIATION_PASSWORD, NumberPad.TYPE_NUMBER_VARIATION_PASSWORD)
        assertEquals(InputType.TYPE_NUMBER_FLAG_SIGNED, NumberPad.TYPE_NUMBER_FLAG_SIGNED)
        assertEquals(InputType.TYPE_NUMBER_FLAG_DECIMAL, NumberPad.TYPE_NUMBER_FLAG_DECIMAL)
    }

    @Test
    fun numberFieldsGetTheNumberPadWithTheirFlags() {
        val n = InputType.TYPE_CLASS_NUMBER
        assertEquals(NumberPad(NumberPadKind.NUMBER), NumberPad.of(n))
        assertEquals(NumberPad(NumberPadKind.NUMBER, signed = true), NumberPad.of(n or InputType.TYPE_NUMBER_FLAG_SIGNED))
        assertEquals(NumberPad(NumberPadKind.NUMBER, decimal = true), NumberPad.of(n or InputType.TYPE_NUMBER_FLAG_DECIMAL))
        assertEquals(
            NumberPad(NumberPadKind.NUMBER, signed = true, decimal = true),
            NumberPad.of(n or InputType.TYPE_NUMBER_FLAG_SIGNED or InputType.TYPE_NUMBER_FLAG_DECIMAL)
        )
    }

    @Test
    fun aNumberPasswordIsAPinWhateverItsFlags() {
        val pin = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
        for (type in listOf(pin, pin or InputType.TYPE_NUMBER_FLAG_SIGNED, pin or InputType.TYPE_NUMBER_FLAG_DECIMAL)) {
            assertEquals("0x${type.toString(16)}", NumberPad(NumberPadKind.PIN), NumberPad.of(type))
        }
    }

    @Test
    fun phoneAndDateFieldsGetTheirPads() {
        assertEquals(NumberPad(NumberPadKind.PHONE), NumberPad.of(InputType.TYPE_CLASS_PHONE))
        for (type in listOf(
            InputType.TYPE_CLASS_DATETIME,
            InputType.TYPE_CLASS_DATETIME or InputType.TYPE_DATETIME_VARIATION_DATE,
            InputType.TYPE_CLASS_DATETIME or InputType.TYPE_DATETIME_VARIATION_TIME
        )) assertEquals(NumberPad(NumberPadKind.DATETIME), NumberPad.of(type))
    }

    @Test
    fun everyOtherFieldKeepsTheUsualKeyboard() {
        for (type in listOf(
            InputType.TYPE_NULL,
            InputType.TYPE_CLASS_TEXT,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE,
            // A text field whose flag bits happen to be the number flags' bits is still text.
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS or InputType.TYPE_TEXT_FLAG_CAP_WORDS
        )) assertNull("0x${type.toString(16)}", NumberPad.of(type))
    }

    // The keys

    @Test
    fun aPlainNumberFieldHasDigitsOnly() {
        assertEquals(
            listOf(
                listOf("1", "2", "3", "⌫"),
                listOf("4", "5", "6", ""),
                listOf("7", "8", "9", ""),
                listOf("", "0", "", "⏎")
            ),
            pad(InputType.TYPE_CLASS_NUMBER)
        )
    }

    @Test
    fun minusAndPointShowOnlyWhenTheFlagsAllow() {
        val n = InputType.TYPE_CLASS_NUMBER
        fun symbols(type: Int) = pad(type).flatten().filter { it == "-" || it == "." }
        assertEquals(emptyList<String>(), symbols(n))
        assertEquals(listOf("-"), symbols(n or InputType.TYPE_NUMBER_FLAG_SIGNED))
        assertEquals(listOf("."), symbols(n or InputType.TYPE_NUMBER_FLAG_DECIMAL))
        assertEquals(listOf("-", "."), symbols(n or InputType.TYPE_NUMBER_FLAG_SIGNED or InputType.TYPE_NUMBER_FLAG_DECIMAL))
        // A PIN never, even with the flags set.
        assertEquals(
            emptyList<String>(),
            symbols(n or InputType.TYPE_NUMBER_VARIATION_PASSWORD or InputType.TYPE_NUMBER_FLAG_SIGNED or InputType.TYPE_NUMBER_FLAG_DECIMAL)
        )
    }

    @Test
    fun aPinPadHasTenDigitsDeleteTheDigitKeyAndTheActionOnly() {
        for (tibetanKeyboard in listOf(false, true)) assertEquals(
            listOf(
                listOf("1", "2", "3", "⌫"),
                listOf("4", "5", "6", ""),
                listOf("7", "8", "9", ""),
                listOf("toggle:༡༢༣", "0", "", "⏎")
            ),
            pad(InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD, tibetanKeyboard)
        )
    }

    /** ༡༢༣ in a PIN field is only what the keys show: a PIN in Tibetan digits would be a wrong PIN. */
    @Test
    fun aPinPadShowsTibetanDigitsAndStillTypesAsciiOnes() {
        for (tibetanKeyboard in listOf(false, true)) {
            val keys = NumberPadLayout.rows(NumberPad(NumberPadKind.PIN), tibetanKeyboard, true, "done").flatten()
                .filter { it.action is KeyAction.Text && it.style != KeyStyle.SPACER }
            assertEquals(listOf("༡", "༢", "༣", "༤", "༥", "༦", "༧", "༨", "༩", "༠"), keys.map { it.label })
            assertEquals("1234567890", keys.joinToString("") { (it.action as KeyAction.Text).text })
        }
    }

    @Test
    fun thePhonePadIsADialPad() {
        assertEquals(
            listOf(
                listOf("1", "2", "3", "⌫"),
                listOf("4", "5", "6", "+", "-"),
                listOf("7", "8", "9", ",", ";"),
                listOf("*", "0", "#", "⏎")
            ),
            pad(InputType.TYPE_CLASS_PHONE)
        )
    }

    @Test
    fun theDatePadHasTheDateAndTimeSeparators() {
        assertEquals(
            listOf(
                listOf("1", "2", "3", "⌫"),
                listOf("4", "5", "6", "/", "-"),
                listOf("7", "8", "9", ":", "."),
                listOf("", "0", "", "⏎")
            ),
            pad(InputType.TYPE_CLASS_DATETIME)
        )
    }

    /** Every row is the full width, so digits sit in the same three columns on every pad. */
    @Test
    fun everyRowFillsTheWidthAndDigitsKeepTheirColumns() {
        for (type in listOf(
            InputType.TYPE_CLASS_NUMBER,
            InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_SIGNED or InputType.TYPE_NUMBER_FLAG_DECIMAL,
            InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD,
            InputType.TYPE_CLASS_PHONE,
            InputType.TYPE_CLASS_DATETIME
        )) for (tibetan in listOf(false, true)) {
            val rows = NumberPadLayout.rows(NumberPad.of(type)!!, tibetan, tibetan, "next")
            assertEquals(4, rows.size)
            for (row in rows) assertEquals(10.0, row.sumOf { it.width }, 1e-9)
            for (row in rows.take(3)) for (key in row.take(3)) assertEquals(NumberPadLayout.COLUMN, key.width, 1e-9)
            assertEquals(NumberPadLayout.COLUMN, rows[3][1].width, 1e-9)
            // Unique ids: Compose keys the gesture on them.
            val ids = rows.flatten().map { it.id }
            assertEquals(ids.size, ids.toSet().size)
            // The action key carries the field's label and is the accent key.
            val action = rows[3].last()
            assertEquals("next", action.label)
            assertEquals(KeyAction.Return, action.action)
            assertEquals(KeyStyle.PRIMARY, action.style)
        }
    }

    // Tibetan digits

    @Test
    fun theDigitKeyShowsInPinFieldsAndOnATibetanKeyboardInNumberAndDateFields() {
        for (kind in NumberPadKind.entries) {
            val pad = NumberPad(kind)
            val pin = kind == NumberPadKind.PIN
            val allowed = pin || kind == NumberPadKind.NUMBER || kind == NumberPadKind.DATETIME
            assertEquals(kind.name, allowed, pad.showsDigitToggle(keyboardIsTibetan = true))
            assertEquals(kind.name, pin, pad.showsDigitToggle(keyboardIsTibetan = false))
            val toggles = NumberPadLayout.rows(pad, true, false, "done").flatten().count { it.action == KeyAction.ToggleDigits }
            assertEquals(kind.name, if (allowed) 1 else 0, toggles)
            assertEquals(kind.name, if (pin) 1 else 0, NumberPadLayout.rows(pad, false, false, "done").flatten().count { it.action == KeyAction.ToggleDigits })
        }
    }

    /**
     * The owner's rule: a number or date pad opens on ༡༢༣ when the keyboard is Tibetan ("Open with:
     * Tibetan"), on 123 when it is English; a PIN or phone pad opens on 123 whatever the keyboard.
     */
    @Test
    fun numberAndDatePadsOpenOnTibetanDigitsOnATibetanKeyboardOnly() {
        for (kind in NumberPadKind.entries) {
            val pad = NumberPad(kind)
            val tibetanField = kind == NumberPadKind.NUMBER || kind == NumberPadKind.DATETIME
            assertEquals(kind.name, tibetanField, pad.opensOnTibetanDigits(keyboardIsTibetan = true))
            assertFalse(kind.name, pad.opensOnTibetanDigits(keyboardIsTibetan = false))
        }
        // As the pad opens on a Tibetan keyboard: Tibetan digits, and the key offers 123.
        val number = NumberPad(NumberPadKind.NUMBER)
        val opened = texts(NumberPadLayout.rows(number, true, number.opensOnTibetanDigits(true), "done"))
        assertEquals(listOf("༡", "༢", "༣", "⌫"), opened[0])
        assertEquals(listOf("toggle:123", "༠", "", "⏎"), opened[3])
        // On an English keyboard: ASCII digits and no key.
        val english = texts(NumberPadLayout.rows(number, false, number.opensOnTibetanDigits(false), "done"))
        assertEquals(listOf("1", "2", "3", "⌫"), english[0])
        assertEquals(listOf("", "0", "", "⏎"), english[3])
        // A PIN on a Tibetan keyboard: ASCII digits, and the key offers ༡༢༣.
        val pin = NumberPad(NumberPadKind.PIN)
        val pinRows = texts(NumberPadLayout.rows(pin, true, pin.opensOnTibetanDigits(true), "done"))
        assertEquals(listOf("1", "2", "3", "⌫"), pinRows[0])
        assertEquals(listOf("toggle:༡༢༣", "0", "", "⏎"), pinRows[3])
    }

    @Test
    fun theDigitKeySwitchesBetweenAsciiAndTibetanDigits() {
        val ascii = pad(InputType.TYPE_CLASS_NUMBER, tibetanKeyboard = true, tibetanDigits = false)
        assertEquals(listOf("1", "2", "3", "⌫"), ascii[0])
        assertEquals(listOf("toggle:༡༢༣", "0", "", "⏎"), ascii[3])
        val tibetan = pad(InputType.TYPE_CLASS_NUMBER, tibetanKeyboard = true, tibetanDigits = true)
        assertEquals(
            listOf(
                listOf("༡", "༢", "༣", "⌫"),
                listOf("༤", "༥", "༦", ""),
                listOf("༧", "༨", "༩", ""),
                listOf("toggle:123", "༠", "", "⏎")
            ),
            tibetan
        )
        // Symbols stay ASCII.
        val date = pad(InputType.TYPE_CLASS_DATETIME, tibetanKeyboard = true, tibetanDigits = true)
        assertEquals(listOf("༤", "༥", "༦", "/", "-"), date[1])
    }

    @Test
    fun aPhoneFieldAlwaysTypesAsciiDigits() {
        // Even on a Tibetan keyboard with ༡༢༣ chosen in an earlier field.
        val typed = pad(InputType.TYPE_CLASS_PHONE, tibetanKeyboard = true, tibetanDigits = true).flatten()
        assertTrue(typed.containsAll("1234567890".map { it.toString() }))
        assertTrue(typed.none { it.any { c -> c in '༠'..'༳' } })
        assertTrue(typed.none { it.startsWith("toggle") })
    }

    @Test
    fun anEnglishKeyboardNeverTypesTibetanDigits() {
        val typed = pad(InputType.TYPE_CLASS_NUMBER, tibetanKeyboard = false, tibetanDigits = true).flatten()
        assertTrue(typed.none { it.any { c -> c in '༠'..'༳' } })
    }

    // Typing: the pad's keys are typed as they are, outside the layouts' rules.

    private class Doc : TextDocument {
        var text = ""
        override val textBeforeCursor: String get() = text
        override val textAfterCursor: String get() = ""
        override fun insertText(text: String) { this.text += text }
        override fun deleteBackward() { if (text.isNotEmpty()) text = text.dropLast(1) }
        override fun moveCursor(offset: Int) {}
    }

    private object Words : SuggestionEngine {
        override fun suggestions(context: TypingContext) = listOf(Suggestion("the", Suggestion.Kind.PREDICTION))
        override fun autocorrection(word: String, context: TypingContext): String? = "fixed"
        override fun learn(word: String) { error("nothing is learned from a number pad") }
    }

    private fun engine(script: TypingEngine.Script, wylie: Boolean, privacy: FieldPrivacy): Pair<TypingEngine, Doc> {
        val store = InMemoryKeyValueStore()
        store.putString(KeyboardSettings.Key.SCRIPT, script.raw)
        store.putBoolean(KeyboardSettings.Key.WYLIE, wylie)
        val doc = Doc()
        val engine = TypingEngine(Words, Words, store)
        engine.document = doc
        engine.privacy = privacy
        return engine to doc
    }

    /** In Wylie mode a letter-page "1" becomes ༡; a PIN must get the ASCII digit. */
    @Test
    fun aPinTypedOnAWylieKeyboardIsAsciiDigits() {
        val pin = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD
        for ((script, wylie) in listOf(
            TypingEngine.Script.TIBETAN to true, TypingEngine.Script.TIBETAN to false, TypingEngine.Script.ENGLISH to false
        )) {
            val (engine, doc) = engine(script, wylie, FieldPrivacy.of(pin))
            val rows = NumberPadLayout.rows(NumberPad.of(pin)!!, script == TypingEngine.Script.TIBETAN, true, "done")
            for (key in rows.flatten()) (key.action as? KeyAction.Text)?.let { if (it.text.isNotEmpty()) engine.insertLiteral(it.text) }
            assertEquals("$script wylie=$wylie", "1234567890", doc.text)
            assertEquals("", engine.wylieBuffer)
            assertEquals(emptyList<Suggestion>(), engine.suggestions)
        }
    }

    // PIN privacy: at least as strict as any password field.

    @Test
    fun aPinFieldLearnsSuggestsSendsAndOffersNothing() {
        val p = FieldPrivacy.of(InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD)
        assertTrue(p.isPassword)
        assertFalse(p.mayLearn)
        assertFalse(p.maySuggest)
        assertFalse(p.mayAutocorrect)
        assertFalse(p.maySend)
        assertFalse(p.mayOfferPaste)
        assertFalse(p.mayRecordClipboard)
        // No one-tap AI buttons in the bar.
        assertEquals(emptyList<AiAction>(), AiBar.shown(AiBar.DEFAULT, p, typingWylie = false))
        // No paste chip, even for a copy made a moment ago.
        val offer = PasteOffer()
        offer.copied("4821", sensitive = false, copiedAt = null, seenAsItHappened = true)
        assertNull(offer.chip(p))
    }

    @Test
    fun everyPasswordFieldKeepsCopiesOutOfTheClipboardPage() {
        for (type in listOf(
            InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD
        )) assertFalse("0x${type.toString(16)}", FieldPrivacy.of(type).mayRecordClipboard)
        // Other fields, number and phone fields included, keep today's rule.
        for (type in listOf(InputType.TYPE_CLASS_TEXT, InputType.TYPE_CLASS_NUMBER, InputType.TYPE_CLASS_PHONE, InputType.TYPE_CLASS_DATETIME)) {
            assertTrue("0x${type.toString(16)}", FieldPrivacy.of(type).mayRecordClipboard)
        }
    }

    @Test
    fun numberAndPhoneFieldsStillLearnAndSendNothing() {
        for (type in listOf(InputType.TYPE_CLASS_NUMBER, InputType.TYPE_CLASS_PHONE)) {
            val p = FieldPrivacy.of(type)
            assertFalse(p.mayLearn)
            assertFalse(p.maySend)
            assertFalse(p.mayOfferPaste)
        }
    }

    // The shared fixture

    private fun describe(rows: KeyRows): JsonArray = JsonArray().also { out ->
        for (row in rows) {
            val r = JsonArray()
            for (key in row) {
                val o = JsonObject()
                o.addProperty("label", key.label)
                when (val a = key.action) {
                    is KeyAction.Text -> if (key.style == KeyStyle.SPACER) o.addProperty("action", "none") else {
                        o.addProperty("action", "text"); o.addProperty("text", a.text)
                    }
                    KeyAction.Backspace -> o.addProperty("action", "backspace")
                    KeyAction.Return -> o.addProperty("action", "return")
                    KeyAction.ToggleDigits -> o.addProperty("action", "toggleDigits")
                    else -> error("a number pad has no ${a::class.simpleName} key")
                }
                o.addProperty("width", key.width)
                o.addProperty("style", key.style.name.lowercase())
                r.add(o)
            }
            out.add(r)
        }
    }

    private fun current(): JsonObject {
        val root = JsonObject()
        root.addProperty(
            "_comment",
            "The number pad for number, PIN, phone and date fields. 'pads': one entry per case, with the field " +
                "(kind: number | pin | phone | datetime; signed and decimal only matter for number), whether the keyboard's " +
                "language is Tibetan (keyboardTibetan) and whether Tibetan digits are the ones chosen now " +
                "(tibetanDigitsChosen), then what must follow: defaultTibetan (the value tibetanDigitsChosen starts " +
                "with when such a field opens: true only for number and datetime on a Tibetan keyboard; the 123 / ༡༢༣ " +
                "key flips it for that field), showsDigitToggle, typesTibetanDigits (a PIN shows ༡ and types 1) and the key rows, " +
                "in layout.json's key format (label, action, text, width in tenths of the row, style) plus action " +
                "'toggleDigits' (the 123 / ༡༢༣ key; its label names the digits it switches to) and action 'none' with " +
                "style 'spacer' (an empty slot: nothing drawn, nothing pressed). Return label 'return'. " +
                "'androidInputTypes' is Android only: EditorInfo.inputType → the pad (null = the usual keyboard)."
        )
        val pads = JsonArray()
        val fields = listOf(
            NumberPad(NumberPadKind.NUMBER),
            NumberPad(NumberPadKind.NUMBER, signed = true),
            NumberPad(NumberPadKind.NUMBER, decimal = true),
            NumberPad(NumberPadKind.NUMBER, signed = true, decimal = true),
            NumberPad(NumberPadKind.PIN),
            NumberPad(NumberPadKind.PHONE),
            NumberPad(NumberPadKind.DATETIME)
        )
        for (pad in fields) for ((tibetanKeyboard, chosen) in listOf(false to false, false to true, true to false, true to true)) {
            val o = JsonObject()
            o.addProperty("kind", pad.kind.raw)
            o.addProperty("signed", pad.signed)
            o.addProperty("decimal", pad.decimal)
            o.addProperty("keyboardTibetan", tibetanKeyboard)
            o.addProperty("tibetanDigitsChosen", chosen)
            o.addProperty("defaultTibetan", pad.opensOnTibetanDigits(tibetanKeyboard))
            o.addProperty("showsDigitToggle", pad.showsDigitToggle(tibetanKeyboard))
            o.addProperty("typesTibetanDigits", pad.typesTibetanDigits(tibetanKeyboard, chosen))
            o.add("rows", describe(NumberPadLayout.rows(pad, tibetanKeyboard, chosen, "return")))
            pads.add(o)
        }
        root.add("pads", pads)
        val types = JsonArray()
        for ((name, type) in listOf(
            "TYPE_NULL" to InputType.TYPE_NULL,
            "TYPE_CLASS_TEXT" to InputType.TYPE_CLASS_TEXT,
            "TYPE_CLASS_TEXT|TYPE_TEXT_VARIATION_PASSWORD" to (InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD),
            "TYPE_CLASS_NUMBER" to InputType.TYPE_CLASS_NUMBER,
            "TYPE_CLASS_NUMBER|TYPE_NUMBER_FLAG_SIGNED" to (InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_SIGNED),
            "TYPE_CLASS_NUMBER|TYPE_NUMBER_FLAG_DECIMAL" to (InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL),
            "TYPE_CLASS_NUMBER|TYPE_NUMBER_FLAG_SIGNED|TYPE_NUMBER_FLAG_DECIMAL" to
                (InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_SIGNED or InputType.TYPE_NUMBER_FLAG_DECIMAL),
            "TYPE_CLASS_NUMBER|TYPE_NUMBER_VARIATION_PASSWORD" to (InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD),
            "TYPE_CLASS_NUMBER|TYPE_NUMBER_VARIATION_PASSWORD|TYPE_NUMBER_FLAG_DECIMAL" to
                (InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD or InputType.TYPE_NUMBER_FLAG_DECIMAL),
            "TYPE_CLASS_PHONE" to InputType.TYPE_CLASS_PHONE,
            "TYPE_CLASS_DATETIME" to InputType.TYPE_CLASS_DATETIME,
            "TYPE_CLASS_DATETIME|TYPE_DATETIME_VARIATION_DATE" to (InputType.TYPE_CLASS_DATETIME or InputType.TYPE_DATETIME_VARIATION_DATE),
            "TYPE_CLASS_DATETIME|TYPE_DATETIME_VARIATION_TIME" to (InputType.TYPE_CLASS_DATETIME or InputType.TYPE_DATETIME_VARIATION_TIME)
        )) {
            val o = JsonObject()
            o.addProperty("name", name)
            o.addProperty("inputType", type)
            val pad = NumberPad.of(type)
            if (pad == null) o.add("pad", com.google.gson.JsonNull.INSTANCE) else o.add("pad", JsonObject().also {
                it.addProperty("kind", pad.kind.raw)
                it.addProperty("signed", pad.signed)
                it.addProperty("decimal", pad.decimal)
            })
            types.add(o)
        }
        root.add("androidInputTypes", types)
        return root
    }

    /**
     * number-pad.json is generated from the Kotlin pad (run this class with YIGLY_WRITE_FIXTURES=1
     * after an intended change, then review the diff); the iOS pad must produce the same rows.
     */
    @Test
    fun thePadsMatchTheSharedFixture() {
        val file = File(SharedFixtures.dir, "number-pad.json")
        val gson = GsonBuilder().setPrettyPrinting().disableHtmlEscaping().serializeNulls().create()
        val now = current()
        if (System.getenv("YIGLY_WRITE_FIXTURES") == "1" || !file.exists()) {
            file.writeText(gson.toJson(now) + "\n", Charsets.UTF_8)
        }
        assertEquals(gson.toJson(SharedFixtures.json("number-pad.json")), gson.toJson(now))
    }

    /** The view keeps a key's press while its id stays the same, so one id may never type two things. */
    @Test
    fun keysWithTheSameIdTypeTheSame() {
        val typed = HashMap<String, KeyAction>()
        val pads = listOf(InputType.TYPE_CLASS_NUMBER, InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD,
            InputType.TYPE_CLASS_PHONE, InputType.TYPE_CLASS_DATETIME).mapNotNull { NumberPad.of(it) }
        assertEquals(4, pads.size)
        for (pad in pads) for (tibetan in listOf(true, false)) for (chosen in listOf(true, false)) {
            for (key in NumberPadLayout.rows(pad, tibetan, chosen, "return").flatten()) {
                assertEquals(key.id, typed.getOrPut(key.id) { key.action }, key.action)
            }
        }
    }
}
