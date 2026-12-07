package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.InMemoryKeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.KeyboardLookSettings
import com.kharagedition.yiglychecker.keyboard.core.KeyboardPhoto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** "Use my photo" (Premium): when it shows, its saved settings, and how the copy is scaled and turned. */
class KeyboardPhotoTest {

    @Test
    fun showsOnlyForPremiumWithTheSwitchOnAndACopy() {
        assertTrue(KeyboardPhoto.shows(enabled = true, premium = true, hasFile = true))
        // Free plan (or Premium ended): back to the colour theme, the copy is kept.
        assertFalse(KeyboardPhoto.shows(enabled = true, premium = false, hasFile = true))
        assertFalse(KeyboardPhoto.shows(enabled = false, premium = true, hasFile = true))
        assertFalse(KeyboardPhoto.shows(enabled = true, premium = true, hasFile = false))
    }

    @Test
    fun photoIsOffAndDimmedByDefault() {
        val look = KeyboardLookSettings(InMemoryKeyValueStore())
        assertFalse(look.photo)
        assertEquals(KeyboardPhoto.DEFAULT_DIM, look.photoDim)
    }

    @Test
    fun photoSettingsAreRemembered() {
        val store = InMemoryKeyValueStore()
        KeyboardLookSettings(store).apply { photo = true; photoDim = 60 }
        val reread = KeyboardLookSettings(store)
        assertTrue(reread.photo)
        assertEquals(60, reread.photoDim)
    }

    @Test
    fun dimmingStaysInRange() {
        val store = InMemoryKeyValueStore()
        val look = KeyboardLookSettings(store)
        look.photoDim = 200
        assertEquals(KeyboardPhoto.MAX_DIM, look.photoDim)
        look.photoDim = -5
        assertEquals(KeyboardPhoto.MIN_DIM, look.photoDim)
        // A bad stored value (hand-edited, another version) falls back to the default.
        store.putString(KeyboardLookSettings.Key.PHOTO_DIM, "lots")
        assertEquals(KeyboardPhoto.DEFAULT_DIM, look.photoDim)
        store.putString(KeyboardLookSettings.Key.PHOTO_DIM, "95")
        assertEquals(KeyboardPhoto.MAX_DIM, look.photoDim)
        assertEquals(0.8f, KeyboardPhoto.dimAlpha(95), 0.0001f)
        assertEquals(0f, KeyboardPhoto.dimAlpha(0), 0.0001f)
    }

    @Test
    fun sampleSizeKeepsTheLongerEdgeAtLeastTheLimit() {
        assertEquals(1, KeyboardPhoto.sampleSize(1080, 1920))
        assertEquals(2, KeyboardPhoto.sampleSize(3200, 2400))
        assertEquals(2, KeyboardPhoto.sampleSize(4000, 3000))
        assertEquals(4, KeyboardPhoto.sampleSize(6400, 4800))
        assertEquals(8, KeyboardPhoto.sampleSize(9000, 16000))
        assertEquals(1, KeyboardPhoto.sampleSize(0, 0))
        assertEquals(1, KeyboardPhoto.sampleSize(-1, 500))
        // Never below the limit after sampling.
        listOf(1600 to 900, 3199 to 10, 12000 to 9000).forEach { (w, h) ->
            assertTrue(maxOf(w, h) / KeyboardPhoto.sampleSize(w, h) >= KeyboardPhoto.MAX_EDGE)
        }
    }

    @Test
    fun exifOrientationTurnsThePhotoUpright() {
        assertEquals(0, KeyboardPhoto.rotationFor(1))  // normal
        assertEquals(0, KeyboardPhoto.rotationFor(0))  // undefined
        assertEquals(180, KeyboardPhoto.rotationFor(3))
        assertEquals(90, KeyboardPhoto.rotationFor(6))
        assertEquals(270, KeyboardPhoto.rotationFor(8))
        assertEquals(90, KeyboardPhoto.rotationFor(5))
        assertEquals(270, KeyboardPhoto.rotationFor(7))
        assertEquals(0, KeyboardPhoto.rotationFor(2))  // mirrored only
    }

    @Test
    fun theCopyLivesInPrivateStorage() {
        // filesDir/keyboard/background.jpg: no external path, no gallery.
        assertEquals("keyboard", KeyboardPhoto.DIRECTORY)
        assertEquals("background.jpg", KeyboardPhoto.FILE_NAME)
    }
}
