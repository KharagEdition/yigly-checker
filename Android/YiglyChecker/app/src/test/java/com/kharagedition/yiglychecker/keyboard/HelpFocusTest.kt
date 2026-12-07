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

    @Test
    fun keyDoesNotClashWithAKeyboardSetting() {
        val keys = KeyboardSettings.Key::class.java.declaredFields.mapNotNull { f ->
            f.isAccessible = true
            f.get(null) as? String
        }
        assertEquals(false, HelpFocus.KEY in keys)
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
