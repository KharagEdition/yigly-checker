package com.kharagedition.yiglychecker.presentation.screens.plans

import android.app.Activity
import com.kharagedition.yiglychecker.data.billing.BillingGateway
import com.kharagedition.yiglychecker.data.billing.BillingUnavailable
import com.kharagedition.yiglychecker.data.billing.LaunchOutcome
import com.kharagedition.yiglychecker.data.billing.OwnedPurchase
import com.kharagedition.yiglychecker.data.billing.PurchaseEvent
import com.kharagedition.yiglychecker.data.billing.PurchaseSync
import com.kharagedition.yiglychecker.data.billing.PurchaseVerifier
import com.kharagedition.yiglychecker.data.billing.VerifyOutcome
import com.kharagedition.yiglychecker.domain.model.BillingCycle
import com.kharagedition.yiglychecker.domain.model.Plan
import com.kharagedition.yiglychecker.domain.model.PlayOffer
import com.kharagedition.yiglychecker.domain.model.PricePhase
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The price page's flow with a fake Google Play and a fake server: buy, pending, cancel, restore, errors. */
@OptIn(ExperimentalCoroutinesApi::class)
class PlansViewModelTest {

    private class FakePlay : BillingGateway {
        var offers: Result<List<PlayOffer>> = Result.success(
            listOf(
                PlayOffer("monthly", null, "tok-m", listOf(PricePhase("₹199.00", 199_000_000, "INR", "P1M", 0, true))),
                PlayOffer("yearly", null, "tok-y", listOf(PricePhase("₹1,999.00", 1_999_000_000, "INR", "P1Y", 0, true)))
            )
        )
        var owned: Result<List<OwnedPurchase>> = Result.success(emptyList())
        var launch = LaunchOutcome.OPENED
        val launched = mutableListOf<Pair<String, String>>()
        val events = MutableSharedFlow<PurchaseEvent>(extraBufferCapacity = 8)
        override val purchaseEvents = events
        override suspend fun loadOffers() = offers
        override suspend fun launchPurchase(activity: Activity, offerToken: String, obfuscatedAccountId: String): LaunchOutcome {
            launched += offerToken to obfuscatedAccountId
            return launch
        }
        override suspend fun ownedPurchases() = owned
    }

    private class FakeServer : PurchaseVerifier {
        var plan = Plan.FREE
        var accountId: String? = "hash-of-uid"
        val answers = mutableMapOf<String, VerifyOutcome>()
        val verified = mutableListOf<String>()
        var refreshed = 0
        override suspend fun verify(purchaseToken: String): VerifyOutcome {
            verified += purchaseToken
            return answers[purchaseToken] ?: VerifyOutcome.Invalid
        }
        override fun obfuscatedAccountId() = accountId
        override suspend fun refreshPlan() { refreshed++ }
        override suspend fun currentPlan() = plan
    }

    private val activity: Activity = mockk(relaxed = true)
    private val play = FakePlay()
    private val server = FakeServer()

    private fun TestScope.vm(): PlansViewModel {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        return PlansViewModel(play, server, PurchaseSync(play, server)).also { advanceUntilIdle() }
    }

    @After
    fun tearDown() = Dispatchers.resetMain()

    @Test
    fun `loads Play's plans, yearly selected first`() = runTest {
        val vm = vm()
        val s = vm.state.value
        assertFalse(s.loading)
        assertEquals(listOf(BillingCycle.YEARLY, BillingCycle.MONTHLY), s.choices.map { it.cycle })
        assertEquals(BillingCycle.YEARLY, s.selectedChoice?.cycle)
        assertFalse(s.unavailable)
    }

    @Test
    fun `buying sends the selected offer with the account id, and the server's yes turns Premium on`() = runTest {
        val vm = vm()
        vm.select(BillingCycle.MONTHLY)
        vm.buy(activity)
        advanceUntilIdle()
        assertEquals(listOf("tok-m" to "hash-of-uid"), play.launched)
        assertTrue(vm.state.value.busy)

        server.answers["p1"] = VerifyOutcome.Premium("2027-01-07T00:00:00Z")
        play.events.emit(PurchaseEvent.Updated(listOf(OwnedPurchase("p1", purchased = true, acknowledged = false))))
        advanceUntilIdle()
        val s = vm.state.value
        assertEquals(Plan.PREMIUM, s.plan)
        assertEquals(PlansMessage.PREMIUM_ON, s.message)
        assertFalse(s.busy)
        assertEquals(1, server.refreshed)
    }

    @Test
    fun `a pending payment is not sent to the server and says it is waiting`() = runTest {
        val vm = vm()
        vm.buy(activity)
        play.events.emit(PurchaseEvent.Updated(listOf(OwnedPurchase("p1", purchased = false, acknowledged = false))))
        advanceUntilIdle()
        assertEquals(PlansMessage.PENDING, vm.state.value.message)
        assertEquals(emptyList<String>(), server.verified)
        assertEquals(Plan.FREE, vm.state.value.plan)
    }

    @Test
    fun `cancelling the sheet says nothing, a Play error says it failed`() = runTest {
        val vm = vm()
        vm.buy(activity)
        play.events.emit(PurchaseEvent.Cancelled)
        advanceUntilIdle()
        assertNull(vm.state.value.message)
        assertFalse(vm.state.value.busy)

        vm.buy(activity)
        play.events.emit(PurchaseEvent.Failed(6))
        advanceUntilIdle()
        assertEquals(PlansMessage.FAILED, vm.state.value.message)
    }

    @Test
    fun `the server cannot confirm yet, or the purchase is another account's`() = runTest {
        val vm = vm()
        server.answers["p1"] = VerifyOutcome.TryLater
        play.events.emit(PurchaseEvent.Updated(listOf(OwnedPurchase("p1", true, false))))
        advanceUntilIdle()
        assertEquals(PlansMessage.TRY_LATER, vm.state.value.message)

        server.answers["p1"] = VerifyOutcome.OtherAccount
        play.events.emit(PurchaseEvent.Updated(listOf(OwnedPurchase("p1", true, false))))
        advanceUntilIdle()
        assertEquals(PlansMessage.OTHER_ACCOUNT, vm.state.value.message)
        assertEquals(Plan.FREE, vm.state.value.plan)
    }

    @Test
    fun `restore finds nothing, then finds a purchase`() = runTest {
        val vm = vm()
        vm.restore()
        advanceUntilIdle()
        assertEquals(PlansMessage.NOTHING_TO_RESTORE, vm.state.value.message)

        play.owned = Result.success(listOf(OwnedPurchase("p9", true, true)))
        server.answers["p9"] = VerifyOutcome.Premium(null)
        vm.restore()
        advanceUntilIdle()
        assertEquals(PlansMessage.RESTORED, vm.state.value.message)
        assertEquals(Plan.PREMIUM, vm.state.value.plan)
    }

    @Test
    fun `Play already owning Premium attaches it to this account`() = runTest {
        val vm = vm()
        play.owned = Result.success(listOf(OwnedPurchase("p2", true, true)))
        server.answers["p2"] = VerifyOutcome.Premium(null)
        vm.buy(activity)
        play.events.emit(PurchaseEvent.AlreadyOwned)
        advanceUntilIdle()
        assertEquals(PlansMessage.RESTORED, vm.state.value.message)
    }

    @Test
    fun `on open, a paid purchase never confirmed is sent to the server quietly`() = runTest {
        play.owned = Result.success(listOf(OwnedPurchase("old", true, acknowledged = false), OwnedPurchase("done", true, acknowledged = true)))
        server.answers["old"] = VerifyOutcome.Premium(null)
        val vm = vm()
        assertEquals(listOf("old"), server.verified)
        assertEquals(Plan.PREMIUM, vm.state.value.plan)
        assertNull(vm.state.value.message)
    }

    @Test
    fun `the start-up sync does nothing when signed out or when every purchase is confirmed`() = runTest {
        play.owned = Result.success(listOf(OwnedPurchase("done", true, acknowledged = true), OwnedPurchase("pending", false, false)))
        assertFalse(PurchaseSync(play, server).run())
        server.accountId = null
        play.owned = Result.success(listOf(OwnedPurchase("old", true, acknowledged = false)))
        assertFalse(PurchaseSync(play, server).run())
        assertEquals(emptyList<String>(), server.verified)
    }

    @Test
    fun `Play missing or nothing set up shows the unavailable card, Premium users see no cards`() = runTest {
        play.offers = Result.failure(BillingUnavailable())
        assertTrue(vm().state.value.unavailable)

        server.plan = Plan.PREMIUM
        val premium = vm()
        assertFalse(premium.state.value.unavailable)
    }

    @Test
    fun `signed out cannot buy`() = runTest {
        server.accountId = null
        val vm = vm()
        vm.buy(activity)
        advanceUntilIdle()
        assertEquals(PlansMessage.SIGN_IN, vm.state.value.message)
        assertEquals(emptyList<Pair<String, String>>(), play.launched)
    }

    @Test
    fun `the purchase sheet failing to open says so`() = runTest {
        val vm = vm()
        play.launch = LaunchOutcome.UNAVAILABLE
        vm.buy(activity)
        advanceUntilIdle()
        assertEquals(PlansMessage.UNAVAILABLE, vm.state.value.message)
        assertFalse(vm.state.value.busy)
    }
}
