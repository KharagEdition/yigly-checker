package com.kharagedition.yiglychecker.presentation.screens.profile

import com.kharagedition.yiglychecker.data.feedback.WorkingText
import com.kharagedition.yiglychecker.data.local.AccountData
import com.kharagedition.yiglychecker.data.local.AppLanguage
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.OverlayPreferences
import com.kharagedition.yiglychecker.data.local.OverlaySettings
import com.kharagedition.yiglychecker.data.repository.AuthRepository
import com.kharagedition.yiglychecker.data.repository.DocumentRepository
import com.kharagedition.yiglychecker.data.repository.ProfileRepository
import com.kharagedition.yiglychecker.data.repository.UserRepository
import io.mockk.coEvery
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * AND-IOS-7 regression: "Sign out" used to clear only the cached profile, so the next account on
 * the phone saw the last one's document list, stats and plan, and the editor's text stayed in memory.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ProfileLogoutTest {

    private val prefs: AppPreferences = mockk(relaxed = true)
    private val auth: AuthRepository = mockk(relaxed = true)
    private val overlay: OverlayPreferences = mockk(relaxed = true)
    private val profileRepo: ProfileRepository = mockk(relaxed = true)

    @Before
    fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        every { prefs.appLanguage } returns AppLanguage.ENGLISH
        every { prefs.cachedQuota } returns null
        every { overlay.read() } returns OverlaySettings()
        every { auth.getCurrentUser() } returns null
        every { profileRepo.cachedProfile() } returns null
        coEvery { profileRepo.getAccount() } returns null
        coEvery { profileRepo.refreshProfile() } returns Result.failure(java.io.IOException("offline"))
    }

    @After
    fun tearDown() = Dispatchers.resetMain()

    @Test
    fun `sign out clears every per-account cache`() {
        val vm = ProfileViewModel(auth, mockk<UserRepository>(relaxed = true), mockk<DocumentRepository>(relaxed = true), profileRepo, prefs, overlay)
        WorkingText.current = "the last account's draft"
        val signOuts = AccountData.signOuts.value

        vm.logout()

        assertTrue(vm.state.value.logoutSuccess)
        verify { prefs.cachedDocuments = null }
        verify { prefs.cachedUserStats = null }
        verify { prefs.cachedQuota = null }
        verify { prefs.cachedProfile = null }
        assertNull(WorkingText.current)
        assertEquals(signOuts + 1, AccountData.signOuts.value)
    }

    /**
     * Deleting the account used to clear only the caches it named, without telling the keyboard, the
     * floating assistant or the personal dictionary (they watch signOuts), so the deleted account's
     * dictionary words and dismissal counts stayed on the phone.
     */
    @Test
    fun `deleting the account forgets everything a sign-out does`() {
        coEvery { auth.deleteAccount(any()) } returns Result.success(Unit)
        val vm = ProfileViewModel(auth, mockk<UserRepository>(relaxed = true), mockk<DocumentRepository>(relaxed = true), profileRepo, prefs, overlay)
        WorkingText.current = "the deleted account's draft"
        val signOuts = AccountData.signOuts.value

        vm.deleteAccount(mockk(relaxed = true))

        assertTrue(vm.state.value.logoutSuccess)
        verify { prefs.cachedDocuments = null }
        verify { prefs.cachedProfile = null }
        assertNull(WorkingText.current)
        assertEquals(signOuts + 1, AccountData.signOuts.value)
    }
}
