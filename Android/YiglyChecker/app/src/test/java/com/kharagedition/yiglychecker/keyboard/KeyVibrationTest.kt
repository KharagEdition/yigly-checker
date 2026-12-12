package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.KeyVibration
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** "Key vibration" and "Vibration strength". */
class KeyVibrationTest {
    private val main = File("src/main")

    @Test
    fun mediumUntilTheUserChooses() {
        val settings = KeyboardSettings(freshStore())
        assertTrue(settings.haptics)
        assertEquals(KeyVibration.MEDIUM, settings.hapticStrength)
        settings.hapticStrength = KeyVibration.STRONG
        assertEquals(KeyVibration.STRONG, KeyboardSettings(settings.store).hapticStrength)
        assertEquals(KeyVibration.DEFAULT, KeyVibration.fromRaw("unknown"))
    }

    @Test
    fun eachStepIsStrongerOnEveryKindOfMotor() {
        for ((weaker, stronger) in KeyVibration.entries.zipWithNext()) {
            assertTrue(stronger.millis > weaker.millis && stronger.amplitude > weaker.amplitude)
            assertTrue(stronger.plainMillis > weaker.plainMillis)
        }
        // What VibrationEffect.createOneShot accepts, and short enough for fast typing.
        for (v in KeyVibration.entries) {
            assertTrue(v.amplitude in 1..255)
            assertTrue(v.millis in 10..40 && v.plainMillis in 10..40)
        }
    }

    /**
     * Regression: with "Key vibration" on nothing was felt, because the keyboard asked the view for
     * haptic feedback, which the system drops while the phone's own touch or keyboard
     * vibration setting is off. The keyboard vibrates by itself now, which needs the VIBRATE permission.
     */
    @Test
    fun theKeyboardVibratesByItself() {
        val offenders = File(main, "java/com/kharagedition/yiglychecker/keyboard").walkTopDown()
            .filter { it.isFile && it.extension == "kt" && "performHapticFeedback(" in it.readText() }
            .map { it.name }.toList()
        assertEquals(emptyList<String>(), offenders)
        assertTrue("android.permission.VIBRATE" in File(main, "AndroidManifest.xml").readText())
    }
}
