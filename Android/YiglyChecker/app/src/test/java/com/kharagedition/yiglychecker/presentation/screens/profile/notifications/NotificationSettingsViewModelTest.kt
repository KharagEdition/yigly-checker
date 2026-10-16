package com.kharagedition.yiglychecker.presentation.screens.profile.notifications

import com.google.firebase.messaging.FirebaseMessaging
import com.kharagedition.yiglychecker.data.local.AppPreferences
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkStatic
import io.mockk.unmockkStatic
import io.mockk.verify
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class NotificationSettingsViewModelTest {

    private lateinit var viewModel: NotificationSettingsViewModel
    private val appPreferences: AppPreferences = mockk(relaxed = true)
    // FirebaseMessaging.getInstance() needs an initialised FirebaseApp, which does not exist in a JVM
    // unit test, so the static accessor is replaced with a relaxed mock for the duration of each test.
    private val firebaseMessaging: FirebaseMessaging = mockk(relaxed = true)

    @Before
    fun setup() {
        mockkStatic(FirebaseMessaging::class)
        every { FirebaseMessaging.getInstance() } returns firebaseMessaging
        every { appPreferences.notificationsEnabled } returns true
        every { appPreferences.promotionalNotificationsEnabled } returns true
        every { appPreferences.announcementNotificationsEnabled } returns true
        viewModel = NotificationSettingsViewModel(appPreferences)
    }

    @After
    fun tearDown() {
        unmockkStatic(FirebaseMessaging::class)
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
        // Master toggle off unsubscribes every sub-topic that is individually enabled.
        verify { firebaseMessaging.unsubscribeFromTopic("promotions") }
        verify { firebaseMessaging.unsubscribeFromTopic("announcements") }
    }

    @Test
    fun `setPromotionalEnabled updates state and persists preference`() {
        viewModel.setPromotionalEnabled(false)
        assertFalse(viewModel.state.value.promotionalEnabled)
        verify { appPreferences.promotionalNotificationsEnabled = false }
        verify { firebaseMessaging.unsubscribeFromTopic("promotions") }
    }

    @Test
    fun `setAnnouncementsEnabled updates state and persists preference`() {
        viewModel.setAnnouncementsEnabled(false)
        assertFalse(viewModel.state.value.announcementsEnabled)
        verify { appPreferences.announcementNotificationsEnabled = false }
        verify { firebaseMessaging.unsubscribeFromTopic("announcements") }
    }

    @Test
    fun `toggling notifications on then off updates state correctly`() {
        viewModel.setNotificationsEnabled(false)
        assertFalse(viewModel.state.value.notificationsEnabled)
        viewModel.setNotificationsEnabled(true)
        assertTrue(viewModel.state.value.notificationsEnabled)
        verify { firebaseMessaging.subscribeToTopic("promotions") }
        verify { firebaseMessaging.subscribeToTopic("announcements") }
    }
}
