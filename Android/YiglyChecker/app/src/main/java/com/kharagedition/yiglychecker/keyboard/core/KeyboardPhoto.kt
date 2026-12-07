package com.kharagedition.yiglychecker.keyboard.core

/**
 * "Use my photo" (Premium, plan item L2): a photo from the phone as the ground behind the keys,
 * under a dimming layer of the theme's `ground` colour. The keys keep the colour theme's values,
 * so they stay readable on any photo. The photo is copied into the app's private storage and never
 * leaves the phone. Pure rules here; the Android file work is in `KeyboardPhotoStore`.
 */
object KeyboardPhoto {
    /** In `filesDir/keyboard/`: private to the app, not in the gallery, not backed up. */
    const val DIRECTORY = "keyboard"
    const val FILE_NAME = "background.jpg"

    /** Strength of the dimming layer, in percent of the theme's ground colour. */
    const val MIN_DIM = 0
    const val MAX_DIM = 80
    const val DEFAULT_DIM = 35

    /** The copy is scaled down so its longer edge is about this many pixels (a keyboard is never wider). */
    const val MAX_EDGE = 1600

    fun clampDim(percent: Int): Int = percent.coerceIn(MIN_DIM, MAX_DIM)

    /** 0–0.8: the alpha of the dimming layer. */
    fun dimAlpha(percent: Int): Float = clampDim(percent) / 100f

    /**
     * The photo shows only when it is switched on, a copy exists, and the plan is Premium. When
     * Premium ends the keyboard falls back to the colour theme; the copy stays until removed, so
     * renewing brings it back.
     */
    fun shows(enabled: Boolean, premium: Boolean, hasFile: Boolean): Boolean = enabled && premium && hasFile

    /**
     * `BitmapFactory` sample size: the largest power of two that keeps the longer edge at least
     * [maxEdge] (1 for small photos, and for sizes that could not be read).
     */
    fun sampleSize(width: Int, height: Int, maxEdge: Int = MAX_EDGE): Int {
        val longer = maxOf(width, height)
        if (longer <= 0 || maxEdge <= 0) return 1
        var size = 1
        while (longer / (size * 2) >= maxEdge) size *= 2
        return size
    }

    /** Degrees to turn the decoded photo upright, from its EXIF orientation (flips are ignored). */
    fun rotationFor(exifOrientation: Int): Int = when (exifOrientation) {
        ORIENTATION_ROTATE_90, ORIENTATION_TRANSPOSE -> 90
        ORIENTATION_ROTATE_180 -> 180
        ORIENTATION_ROTATE_270, ORIENTATION_TRANSVERSE -> 270
        else -> 0
    }

    // android.media.ExifInterface values, repeated so this stays pure Kotlin.
    private const val ORIENTATION_ROTATE_180 = 3
    private const val ORIENTATION_TRANSPOSE = 5
    private const val ORIENTATION_ROTATE_90 = 6
    private const val ORIENTATION_TRANSVERSE = 7
    private const val ORIENTATION_ROTATE_270 = 8
}
