package com.kharagedition.yiglychecker.keyboard

import com.kharagedition.yiglychecker.keyboard.core.HelpFocus
import com.kharagedition.yiglychecker.keyboard.core.InMemoryKeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The setup answer the keyboard's AI buttons read (H1 → K1). The key and values are a contract. */
class HelpFocusTest {

    @Test
    fun keyAndValuesAreTheDocumentedOnes() {
        assertEquals("aiHelpFocus", HelpFocus.KEY)
        assertEquals(listOf("spelling", "tone", "translate"), HelpFocus.entries.map { it.raw })
    }

    /**
     * The keyboard reads the setup answer through `KeyboardSettings.Key.HELP_FOCUS` (K1 AI buttons), so
     * that one keyboard key must be the same store key. No other keyboard setting may reuse it.
     */
    @Test
    fun onlyTheHelpFocusKeyboardKeySharesTheStoreKey() {
        assertEquals(HelpFocus.KEY, KeyboardSettings.Key.HELP_FOCUS)
        val sharing = KeyboardSettings.Key::class.java.declaredFields.filter { f ->
            f.isAccessible = true
            f.get(null) == HelpFocus.KEY
        }.map { it.name }
        assertEquals(listOf("HELP_FOCUS"), sharing)
    }

    @Test
    fun readsWhatWasWrittenAndNullWhenUnsetOrUnknown() {
        val store = InMemoryKeyValueStore()
        assertNull(HelpFocus.read(store))
        HelpFocus.write(store, HelpFocus.TONE)
        assertEquals("tone", store.getString(HelpFocus.KEY))
        assertEquals(HelpFocus.TONE, HelpFocus.read(store))
        store.putString(HelpFocus.KEY, "nonsense")
        assertNull(HelpFocus.read(store))
        HelpFocus.write(store, null)
        assertNull(store.getString(HelpFocus.KEY))
    }
}
