package com.kharagedition.yiglychecker.presentation.navigation

import com.kharagedition.yiglychecker.BuildConfig
import com.kharagedition.yiglychecker.data.billing.PurchaseSync
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.referral.InviteAutoClaim
import com.kharagedition.yiglychecker.presentation.MainViewModel
import dagger.Lazy
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

/**
 * Play billing is merged dark (Tashi, 2026-12-09): with PLAY_BILLING_ENABLED off, Upgrade opens
 * Settings › Plan and nothing touches Google Play.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class PlayBillingFlagTest {

    @After
    fun tearDown() = Dispatchers.resetMain()

    @Test
    fun `the default build has Play billing and invites off`() {
        assertFalse(BuildConfig.PLAY_BILLING_ENABLED)
        assertFalse(BuildConfig.REFERRAL_ENABLED)
    }

    @Test
    fun `Upgrade opens Settings › Plan while billing is off, the price page when on`() {
        assertEquals("settings_page/plan", upgradeRoute(billingEnabled = false))
        assertEquals(Screen.Plans.route, upgradeRoute(billingEnabled = true))
    }

    @Test
    fun `with billing off the start-up purchase sync never creates anything that talks to Play`() = runTest {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        var created = 0
        val lazySync = Lazy<PurchaseSync> {
            created++
            error("PurchaseSync must not be created while Play billing is off")
        }
        val prefs = mockk<AppPreferences>(relaxed = true) { every { themeModeFlow } returns MutableStateFlow(mockk()) }
        var claimCreated = 0
        val lazyClaim = Lazy<InviteAutoClaim> {
            claimCreated++
            error("InviteAutoClaim must not be created while invites are off")
        }
        val vm = MainViewModel(prefs, lazySync, lazyClaim)
        vm.syncPurchases(billingEnabled = false, referralEnabled = false)
        // Referral on with billing off still claims nothing: the card lives on the price page.
        vm.syncPurchases(billingEnabled = false, referralEnabled = true)
        vm.syncPurchases()
        advanceUntilIdle()
        assertEquals(0, created)
        assertEquals(0, claimCreated)
    }
}
