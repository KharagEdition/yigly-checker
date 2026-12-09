package com.kharagedition.yiglychecker.data.local

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The document editor checks while typing unless the user turned it off (2026-12-09). The floating
 * assistant's own setting stays off until chosen, because it reads text in other apps.
 */
class OverlayPreferencesCheckWhileTypingTest {

    private val prefs = OverlayPreferences(InMemoryPrefs())

    @Test
    fun `the editor checks while typing by default, the floating assistant does not`() {
        assertTrue(prefs.editorChecksWhileTyping())
        assertFalse(prefs.read().checkWhileTyping)
        assertFalse(prefs.checkWhileTypingChosen)
    }

    @Test
    fun `changing another setting is not a choice (update writes every key)`() {
        prefs.block("com.example.chat")
        prefs.update { it.copy(pillSize = 5) }
        assertTrue(prefs.editorChecksWhileTyping())
    }

    @Test
    fun `the user's choice wins, both ways`() {
        prefs.setCheckWhileTyping(false)
        assertTrue(prefs.checkWhileTypingChosen)
        assertFalse(prefs.editorChecksWhileTyping())
        assertFalse(prefs.read().checkWhileTyping)

        prefs.setCheckWhileTyping(true)
        assertTrue(prefs.editorChecksWhileTyping())
        assertTrue(prefs.read().checkWhileTyping)
    }

    @Test
    fun `the switches show what the editor does (on until chosen), not the assistant's default`() {
        assertTrue(prefs.read().editorCheckWhileTyping)
        prefs.update { it.copy(compactPill = true) }
        assertTrue(prefs.read().editorCheckWhileTyping)
        prefs.setCheckWhileTyping(false)
        assertFalse(prefs.read().editorCheckWhileTyping)
    }
}
