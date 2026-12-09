package com.kharagedition.yiglychecker.presentation.screens.profile.appsettings

import com.kharagedition.yiglychecker.data.local.AppLanguage
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.ThemeMode
import com.kharagedition.yiglychecker.data.repository.ProfileRepository
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.flow.MutableStateFlow
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class AppSettingsViewModelTest {

    private lateinit var viewModel: AppSettingsViewModel
    private val appPreferences: AppPreferences = mockk(relaxed = true)
    private val profileRepository: ProfileRepository = mockk(relaxed = true)

    @Before
    fun setup() {
        every { appPreferences.themeMode } returns ThemeMode.SYSTEM
        every { appPreferences.appLanguage } returns AppLanguage.ENGLISH
        every { appPreferences.themeModeFlow } returns MutableStateFlow(ThemeMode.SYSTEM)
        viewModel = AppSettingsViewModel(appPreferences, profileRepository)
    }

    @Test
    fun `initial state loads from preferences`() {
        val state = viewModel.state.value
        assertEquals(ThemeMode.SYSTEM, state.themeMode)
        assertEquals(AppLanguage.ENGLISH, state.appLanguage)
        assertFalse(state.shouldRestartApp)
    }

    @Test
    fun `setThemeMode updates state and persists to preferences`() {
        viewModel.setThemeMode(ThemeMode.DARK)
        assertEquals(ThemeMode.DARK, viewModel.state.value.themeMode)
        verify { appPreferences.themeMode = ThemeMode.DARK }
    }

    @Test
    fun `setThemeMode to LIGHT updates correctly`() {
        viewModel.setThemeMode(ThemeMode.LIGHT)
        assertEquals(ThemeMode.LIGHT, viewModel.state.value.themeMode)
    }

    @Test
    fun `setLanguage updates state and sets shouldRestartApp`() {
        viewModel.setLanguage(AppLanguage.TIBETAN)
        val state = viewModel.state.value
        assertEquals(AppLanguage.TIBETAN, state.appLanguage)
        assertTrue(state.shouldRestartApp)
        verify { appPreferences.appLanguage = AppLanguage.TIBETAN }
    }

    @Test
    fun `setLanguage to HINDI persists and triggers restart`() {
        viewModel.setLanguage(AppLanguage.HINDI)
        val state = viewModel.state.value
        assertEquals(AppLanguage.HINDI, state.appLanguage)
        assertTrue(state.shouldRestartApp)
    }

    @Test
    fun `onRestartHandled clears shouldRestartApp flag`() {
        viewModel.setLanguage(AppLanguage.TIBETAN)
        assertTrue(viewModel.state.value.shouldRestartApp)
        viewModel.onRestartHandled()
        assertFalse(viewModel.state.value.shouldRestartApp)
    }

    @Test
    fun `setThemeMode does not trigger shouldRestartApp`() {
        viewModel.setThemeMode(ThemeMode.DARK)
        assertFalse(viewModel.state.value.shouldRestartApp)
    }
}
