package com.kharagedition.yiglychecker.keyboard.core

/**
 * How strong the keys vibrate (setting "Vibration strength", shown while "Key vibration" is on).
 * Plain Kotlin so the rules are unit-tested; `KeyVibrator` plays them.
 *
 * [millis] and [amplitude] (1–255) are for motors whose strength can be set; a motor that only turns
 * on and off gets [plainMillis], so the three choices still feel different there.
 */
enum class KeyVibration(val raw: String, val millis: Long, val amplitude: Int, val plainMillis: Long) {
    LIGHT("light", millis = 12, amplitude = 70, plainMillis = 12),
    MEDIUM("medium", millis = 20, amplitude = 140, plainMillis = 22),
    STRONG("strong", millis = 30, amplitude = 255, plainMillis = 36);

    companion object {
        val DEFAULT = MEDIUM

        /** A saved value; anything unknown (or never set) is [DEFAULT]. */
        fun fromRaw(raw: String?): KeyVibration = entries.firstOrNull { it.raw == raw } ?: DEFAULT
    }
}
