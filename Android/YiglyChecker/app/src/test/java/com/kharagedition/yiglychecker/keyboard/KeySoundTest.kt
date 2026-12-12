package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.InMemoryKeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.KeySound
import com.kharagedition.yiglychecker.keyboard.core.KeySoundKind
import com.kharagedition.yiglychecker.keyboard.core.KeySoundStyle
import com.kharagedition.yiglychecker.keyboard.core.KeyboardPage
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.layout.EnglishLayout
import com.kharagedition.yiglychecker.keyboard.layout.TibetanLayout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * "Key sound": the three sounds the user can choose, which sample each key plays, and when the
 * keyboard stays quiet. The sound itself cannot be unit-tested; these are its rules.
 */
class KeySoundTest {
    private val main = listOf(File("src/main"), File("app/src/main")).first { it.isDirectory }

    // The setting → the sound.

    @Test
    fun threeStylesAndSoftIsTheDefault() {
        assertEquals(listOf("soft", "typewriter", "pop"), KeySoundStyle.entries.map { it.raw })
        assertEquals(KeySoundStyle.SOFT, KeyboardSettings(InMemoryKeyValueStore()).keySoundStyle)
    }

    @Test
    fun theChosenStyleIsSavedAndReadBack() {
        val store = InMemoryKeyValueStore()
        for (style in KeySoundStyle.entries) {
            KeyboardSettings(store).keySoundStyle = style
            assertEquals(style.raw, store.getString(KeyboardSettings.Key.KEY_SOUND_STYLE))
            assertEquals(style, KeyboardSettings(store).keySoundStyle)
        }
    }

    @Test
    fun anUnknownSavedStyleFallsBackToSoft() {
        val store = InMemoryKeyValueStore()
        store.putString(KeyboardSettings.Key.KEY_SOUND_STYLE, "laser")
        assertEquals(KeySoundStyle.SOFT, KeyboardSettings(store).keySoundStyle)
        assertEquals(KeySoundStyle.SOFT, KeySoundStyle.fromRaw(null))
    }

    @Test
    fun everyStyleHasItsOwnTwoSamples() {
        val names = KeySoundStyle.entries.flatMap { style -> KeySound.Sample.entries.map { KeySound.resourceName(style, it) } }
        assertEquals(
            listOf("key_soft", "key_soft_mod", "key_typewriter", "key_typewriter_mod", "key_pop", "key_pop_mod"),
            names
        )
    }

    // The key → the sample.

    @Test
    fun spaceDeleteAndReturnHaveTheirOwnSound() {
        assertEquals(KeySoundKind.SPACE, KeySound.kind(KeyAction.Space))
        assertEquals(KeySoundKind.DELETE, KeySound.kind(KeyAction.Backspace))
        assertEquals(KeySoundKind.RETURN, KeySound.kind(KeyAction.Return))
        assertEquals(KeySoundKind.KEY, KeySound.kind(KeyAction.Text("a")))
        assertEquals(KeySoundKind.KEY, KeySound.kind(KeyAction.Text("ཀ")))
        assertEquals(KeySoundKind.KEY, KeySound.kind(KeyAction.Shift))
        assertEquals(KeySoundKind.KEY, KeySound.kind(KeyAction.Page(KeyboardPage.NUMBERS)))

        assertEquals(KeySound.Sample.KEY, KeySound.play(KeySoundKind.KEY).sample)
        val others = listOf(KeySoundKind.SPACE, KeySoundKind.DELETE, KeySoundKind.RETURN).map(KeySound::play)
        assertTrue(others.all { it.sample == KeySound.Sample.MODIFIER })
        // Told apart by pitch.
        assertEquals(3, others.map { it.rate }.toSet().size)
    }

    @Test
    fun playbackStaysInsideWhatSoundPoolAccepts() {
        for (kind in KeySoundKind.entries) {
            val play = KeySound.play(kind)
            assertTrue("rate ${play.rate}", play.rate in 0.5f..2f)
            assertTrue("volume ${play.volume}", play.volume > 0f && play.volume <= 1f)
        }
    }

    /** Every key of every page of both layouts makes a sound: none is left without a kind. */
    @Test
    fun everyKeyOfTheEnglishAndTibetanLayoutsHasASound() {
        val pages = KeyboardPage.entries.flatMap { page ->
            listOf(
                EnglishLayout.rows(page, showGlobe = false, returnLabel = "return"),
                TibetanLayout.rows(page, shifted = false, showGlobe = false, returnLabel = "return"),
                TibetanLayout.rows(page, shifted = true, showGlobe = false, returnLabel = "return")
            )
        } + listOf(TibetanLayout.wylieRows(showGlobe = false, returnLabel = "return"))
        val kinds = HashSet<KeySoundKind>()
        for (rows in pages) for (key in rows.flatten()) kinds.add(KeySound.kind(key.action))
        assertEquals(KeySoundKind.entries.toSet(), kinds)
    }

    // When it is quiet.

    @Test
    fun silentAndVibrateMakeNoSound() {
        val all = KeySound.INTERRUPTION_FILTER_ALL
        assertTrue(KeySound.audible(true, KeySound.RINGER_MODE_NORMAL, all))
        assertFalse(KeySound.audible(true, KeySound.RINGER_MODE_SILENT, all))
        assertFalse(KeySound.audible(true, KeySound.RINGER_MODE_VIBRATE, all))
    }

    @Test
    fun doNotDisturbMakesNoSound() {
        // android.app.NotificationManager: PRIORITY = 2, NONE = 3, ALARMS = 4.
        for (filter in listOf(2, 3, 4)) assertFalse("filter $filter", KeySound.audible(true, KeySound.RINGER_MODE_NORMAL, filter))
        // The phone could not say: the ringer alone decides.
        assertTrue(KeySound.audible(true, KeySound.RINGER_MODE_NORMAL, KeySound.INTERRUPTION_FILTER_UNKNOWN))
    }

    @Test
    fun theSwitchOffMakesNoSound() {
        assertFalse(KeySound.audible(false, KeySound.RINGER_MODE_NORMAL, KeySound.INTERRUPTION_FILTER_ALL))
    }

    @Test
    fun theConstantsAreTheFrameworks() {
        // android.media.AudioManager.RINGER_MODE_* and NotificationManager.INTERRUPTION_FILTER_*.
        assertEquals(0, KeySound.RINGER_MODE_SILENT)
        assertEquals(1, KeySound.RINGER_MODE_VIBRATE)
        assertEquals(2, KeySound.RINGER_MODE_NORMAL)
        assertEquals(0, KeySound.INTERRUPTION_FILTER_UNKNOWN)
        assertEquals(1, KeySound.INTERRUPTION_FILTER_ALL)
    }

    // The samples.

    /** Each sample ships in res/raw as a short mono 16-bit WAV (tools/key-sounds/generate.py). */
    @Test
    fun everySampleShipsAndIsAtMostSixtyMilliseconds() {
        for (style in KeySoundStyle.entries) for (sample in KeySound.Sample.entries) {
            val file = File(main, "res/raw/${KeySound.resourceName(style, sample)}.wav")
            assertTrue("missing ${file.path}", file.isFile)
            val bytes = file.readBytes()
            assertEquals("RIFF", String(bytes, 0, 4, Charsets.US_ASCII))
            assertEquals("WAVE", String(bytes, 8, 4, Charsets.US_ASCII))
            val header = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
            val channels = header.getShort(22).toInt()
            val rate = header.getInt(24)
            val bits = header.getShort(34).toInt()
            assertEquals(1, channels)
            assertEquals(16, bits)
            val millis = (bytes.size - 44) * 1000.0 / (rate * channels * bits / 8)
            assertTrue("${file.name} is $millis ms", millis > 10 && millis <= 60)
            assertTrue("${file.name} is ${bytes.size} bytes", bytes.size < 8 * 1024)
        }
    }

    /**
     * Regression: with "Key sound" on the keyboard was silent, because it asked the system for its
     * key click effect (`AudioManager.playSoundEffect(effect)`), which plays nothing while the
     * phone's own "Touch sounds" setting is off. The keyboard plays its own samples now; that call
     * must not come back anywhere in the keyboard.
     */
    @Test
    fun theKeyboardNeverUsesTheSystemClickThatFollowsTouchSounds() {
        val keyboard = File(main, "java/com/kharagedition/yiglychecker/keyboard")
        val offenders = keyboard.walkTopDown()
            .filter { it.isFile && it.extension == "kt" }
            .filter { file -> file.readLines().any { "playSoundEffect(" in it && !it.trimStart().startsWith("*") && !it.trimStart().startsWith("//") } }
            .map { it.name }
            .toList()
        assertEquals(emptyList<String>(), offenders)
        val service = File(keyboard, "ime/YiglyInputMethodService.kt").readText()
        assertTrue("the service plays through KeySoundPlayer", "keySounds?.play(feedback.style, kind)" in service)
    }
}
