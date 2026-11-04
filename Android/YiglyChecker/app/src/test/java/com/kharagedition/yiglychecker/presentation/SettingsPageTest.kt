package com.kharagedition.yiglychecker.presentation

import com.kharagedition.yiglychecker.presentation.navigation.Screen
import com.kharagedition.yiglychecker.presentation.screens.profile.SettingsPage
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The Settings list opens each page through the `settings_page/{page}` route and back again. */
class SettingsPageTest {

    @Test
    fun everyPageSurvivesTheRoute() {
        for (page in SettingsPage.entries) {
            val route = Screen.SettingsPage.createRoute(page)
            assertEquals("settings_page/${page.key}", route)
            assertEquals(page, SettingsPage.of(route.substringAfter("settings_page/")))
        }
    }

    @Test
    fun unknownOrMissingKeyIsTheSettingsList() {
        assertNull(SettingsPage.of(null))
        assertNull(SettingsPage.of(""))
        assertNull(SettingsPage.of("delete"))
    }

    @Test
    fun keysAreStable() {
        // Saved back stacks and deep links use these strings.
        assertEquals(listOf("prefs", "plan", "about", "privacy"), SettingsPage.entries.map { it.key })
    }
}
