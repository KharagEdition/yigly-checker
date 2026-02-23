package com.kharagedition.yiglychecker.data.local

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test

class AppPreferencesEnumTest {

    @Test
    fun `ThemeMode has SYSTEM LIGHT and DARK variants`() {
        assertEquals(3, ThemeMode.values().size)
        assertNotNull(ThemeMode.SYSTEM)
        assertNotNull(ThemeMode.LIGHT)
        assertNotNull(ThemeMode.DARK)
    }

    @Test
    fun `ThemeMode valueOf works correctly`() {
        assertEquals(ThemeMode.SYSTEM, ThemeMode.valueOf("SYSTEM"))
        assertEquals(ThemeMode.LIGHT, ThemeMode.valueOf("LIGHT"))
        assertEquals(ThemeMode.DARK, ThemeMode.valueOf("DARK"))
    }

    @Test
    fun `AppLanguage has correct locale codes`() {
        assertEquals("en", AppLanguage.ENGLISH.code)
        assertEquals("bo", AppLanguage.TIBETAN.code)
        assertEquals("hi", AppLanguage.HINDI.code)
    }

    @Test
    fun `AppLanguage lookup by code finds correct language`() {
        val result = AppLanguage.values().firstOrNull { it.code == "bo" }
        assertEquals(AppLanguage.TIBETAN, result)
    }

    @Test
    fun `AppLanguage lookup for unknown code returns null`() {
        val result = AppLanguage.values().firstOrNull { it.code == "fr" }
        assertEquals(null, result)
    }

    @Test
    fun `AppLanguage has ENGLISH TIBETAN and HINDI`() {
        assertEquals(3, AppLanguage.values().size)
        assertNotNull(AppLanguage.ENGLISH)
        assertNotNull(AppLanguage.TIBETAN)
        assertNotNull(AppLanguage.HINDI)
    }
}
