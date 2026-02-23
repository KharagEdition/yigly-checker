package com.kharagedition.yiglychecker.presentation.screens.profile.notifications

import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.AppLanguage
import com.kharagedition.yiglychecker.data.local.ThemeMode
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class NotificationSettingsViewModelTest {

    private lateinit var viewModel: NotificationSettingsViewModel
    private val appPreferences: AppPreferences = mockk(relaxed = true)

    @Before
    fun setup() {
        every { appPreferences.notificationsEnabled } returns true
        every { appPreferences.promotionalNotificationsEnabled } returns true
        every { appPreferences.announcementNotificationsEnabled } returns true
        viewModel = NotificationSettingsViewModel(appPreferences)
    }

    @Test
    fun `initial state reads from preferences`() {
        val state = viewModel.state.value
        assertTrue(state.notificationsEnabled)
        assertTrue(state.promotionalEnabled)
        assertTrue(state.announcementsEnabled)
    }

    @Test
    fun `initial state with all disabled reads correctly`() {
        every { appPreferences.notificationsEnabled } returns false
        every { appPreferences.promotionalNotificationsEnabled } returns false
        every { appPreferences.announcementNotificationsEnabled } returns false
        val vm = NotificationSettingsViewModel(appPreferences)
        val state = vm.state.value
        assertFalse(state.notificationsEnabled)
        assertFalse(state.promotionalEnabled)
        assertFalse(state.announcementsEnabled)
    }

    @Test
    fun `setNotificationsEnabled updates state and persists preference`() {
        viewModel.setNotificationsEnabled(false)
        assertFalse(viewModel.state.value.notificationsEnabled)
        verify { appPreferences.notificationsEnabled = false }
    }

    @Test
    fun `setPromotionalEnabled updates state and persists preference`() {
        viewModel.setPromotionalEnabled(false)
        assertFalse(viewModel.state.value.promotionalEnabled)
        verify { appPreferences.promotionalNotificationsEnabled = false }
    }

    @Test
    fun `setAnnouncementsEnabled updates state and persists preference`() {
        viewModel.setAnnouncementsEnabled(false)
        assertFalse(viewModel.state.value.announcementsEnabled)
        verify { appPreferences.announcementNotificationsEnabled = false }
    }

    @Test
    fun `toggling notifications on then off updates state correctly`() {
        viewModel.setNotificationsEnabled(false)
        assertFalse(viewModel.state.value.notificationsEnabled)
        viewModel.setNotificationsEnabled(true)
        assertTrue(viewModel.state.value.notificationsEnabled)
    }
}
