package com.kharagedition.yiglychecker.keyboard.ime

import android.content.Context
import android.media.AudioAttributes
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import com.kharagedition.yiglychecker.keyboard.core.KeyVibration

/**
 * The keyboard's own key vibration ([KeyVibration] holds the strengths). Used by the keyboard and by
 * the settings screen's preview.
 *
 * It replaces the view's haptic feedback call, which plays nothing while the phone's own touch or
 * keyboard vibration setting is off, whatever our "Key vibration" switch says (the same trap as the
 * system key click, see [KeySoundPlayer]). For the same reason the vibration is not marked as touch
 * feedback: our switch is the one that decides. KeyVibrationTest keeps the old call out.
 */
class KeyVibrator(context: Context) {
    private val vibrator: Vibrator? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) context.getSystemService(VibratorManager::class.java)?.defaultVibrator
        else @Suppress("DEPRECATION") (context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator)

    fun vibrate(strength: KeyVibration) {
        val motor = vibrator?.takeIf { it.hasVibrator() } ?: return
        val effect =
            if (motor.hasAmplitudeControl()) VibrationEffect.createOneShot(strength.millis, strength.amplitude)
            else VibrationEffect.createOneShot(strength.plainMillis, VibrationEffect.DEFAULT_AMPLITUDE)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            motor.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_MEDIA))
        } else {
            @Suppress("DEPRECATION")
            motor.vibrate(effect, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).build())
        }
    }
}
