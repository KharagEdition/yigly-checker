package com.kharagedition.yiglychecker.data.referral

import com.kharagedition.yiglychecker.data.billing.PurchaseVerifier
import com.kharagedition.yiglychecker.domain.model.Plan
import com.kharagedition.yiglychecker.presentation.screens.plans.InviteViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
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

/** Invites (docs/billing/REFERRAL.md): codes, the install link, the server's answers and the card's state. */
@OptIn(ExperimentalCoroutinesApi::class)
class ReferralTest {

    private class FakeServer : ReferralSource {
        var info: ReferralInfo? = ReferralInfo("FRNDS234", "https://play.google.com/x", 7, 0, 0, 10, false, false, true)
        val answers = mutableMapOf<String, ClaimOutcome>()
        val claimed = mutableListOf<String>()
        override suspend fun info() = info
        override suspend fun claim(code: String): ClaimOutcome {
            claimed += code
            return answers[code] ?: ClaimOutcome.NOT_FOUND
        }
    }

    private class FakeVerifier : PurchaseVerifier {
        var refreshed = 0
        override suspend fun verify(purchaseToken: String) = throw UnsupportedOperationException()
        override fun obfuscatedAccountId(): String? = "x"
        override suspend fun refreshPlan() { refreshed++ }
        override suspend fun currentPlan() = Plan.FREE
    }

    private class MemoryStore : PendingInviteStore {
        override var installChecked = false
        override var pendingCode: String? = null
    }

    private val server = FakeServer()
    private val verifier = FakeVerifier()

    @After
    fun tearDown() = Dispatchers.resetMain()

    private fun TestScope.vm(): InviteViewModel {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        return InviteViewModel(server, verifier).also { advanceUntilIdle() }
    }

    @Test
    fun `codes are read the way the server reads them`() {
        assertEquals("ABCD2345", normalizeInviteCode(" abcd-2345 "))
        assertNull(normalizeInviteCode("ABCD0345"))
        assertNull(normalizeInviteCode("ABC"))
        assertEquals("ABCD2345", inviteCodeFromReferrer("utm_source=x&ref=abcd2345"))
        assertEquals("ABCD2345", inviteCodeFromReferrer("ref%3DABCD2345".replace("%3D", "=")))
        assertNull(inviteCodeFromReferrer("utm_source=google-play&utm_medium=organic"))
        assertNull(inviteCodeFromReferrer(null))
    }

    @Test
    fun `the device id is a hash, never the Android ID itself`() {
        val h = deviceHashOf("9774d56d682e549c")
        assertEquals(64, h.length)
        assertTrue(h.matches(Regex("[0-9a-f]{64}")))
        assertFalse(h.contains("9774d56d682e549c"))
        assertEquals(h, deviceHashOf("9774d56d682e549c"))
    }

    @Test
    fun `server answers map to outcomes`() {
        assertEquals(ClaimOutcome.DEVICE_USED, claimOutcomeFor(409, "REFERRAL_DEVICE_USED"))
        assertEquals(ClaimOutcome.NOT_VERIFIED, claimOutcomeFor(403, "REFERRAL_NOT_VERIFIED"))
        assertEquals(ClaimOutcome.REFUSED, claimOutcomeFor(400, "VALIDATION_ERROR"))
        assertEquals(ClaimOutcome.TRY_LATER, claimOutcomeFor(503, "REFERRAL_OFF"))
        assertEquals(ClaimOutcome.TRY_LATER, claimOutcomeFor(429, null))
        assertEquals(ClaimOutcome.TRY_LATER, claimOutcomeFor(401, null))
    }

    @Test
    fun `a code from the install link is sent once, kept while waiting for verification`() = runTest {
        val store = MemoryStore()
        var referrerAsked = 0
        val referrer = object : InstallReferrerSource {
            override suspend fun referrer(): String? { referrerAsked++; return "ref=FRNDS234" }
        }
        server.answers["FRNDS234"] = ClaimOutcome.NOT_VERIFIED
        val auto = InviteAutoClaim(referrer, server, store)
        assertEquals(ClaimOutcome.NOT_VERIFIED, auto.run())
        assertEquals("FRNDS234", store.pendingCode)

        server.answers["FRNDS234"] = ClaimOutcome.CLAIMED
        assertEquals(ClaimOutcome.CLAIMED, auto.run())
        assertNull(store.pendingCode)
        assertNull(auto.run())
        assertEquals(1, referrerAsked)
        assertEquals(listOf("FRNDS234", "FRNDS234"), server.claimed)
    }

    @Test
    fun `a code that can never work is dropped, and no install link sends nothing`() = runTest {
        val store = MemoryStore()
        val auto = InviteAutoClaim(object : InstallReferrerSource { override suspend fun referrer() = "ref=FRNDS234" }, server, store)
        server.answers["FRNDS234"] = ClaimOutcome.TOO_OLD
        assertEquals(ClaimOutcome.TOO_OLD, auto.run())
        assertNull(store.pendingCode)

        val none = InviteAutoClaim(object : InstallReferrerSource { override suspend fun referrer(): String? = null }, server, MemoryStore())
        assertNull(none.run())
        assertEquals(listOf("FRNDS234"), server.claimed)
    }

    @Test
    fun `the card hides without invite info`() = runTest {
        server.info = null
        assertNull(vm().state.value.info)
    }

    @Test
    fun `a typed code is checked on the phone first, then sent`() = runTest {
        val vm = vm()
        vm.onCodeChange("abc")
        vm.claim()
        advanceUntilIdle()
        assertTrue(vm.state.value.badCode)
        assertEquals(emptyList<String>(), server.claimed)

        server.answers["FRNDS345"] = ClaimOutcome.CLAIMED
        vm.onCodeChange("frnds-345")
        vm.claim()
        advanceUntilIdle()
        assertEquals(listOf("FRNDS345"), server.claimed)
        assertEquals(ClaimOutcome.CLAIMED, vm.state.value.outcome)
        assertEquals("", vm.state.value.codeInput)
        assertEquals(1, verifier.refreshed)
    }

    @Test
    fun `a refusal says why and keeps the typed code`() = runTest {
        val vm = vm()
        server.answers["FRNDS345"] = ClaimOutcome.DEVICE_USED
        vm.onCodeChange("FRNDS345")
        vm.claim()
        advanceUntilIdle()
        assertEquals(ClaimOutcome.DEVICE_USED, vm.state.value.outcome)
        assertEquals("FRNDS345", vm.state.value.codeInput)
        assertEquals(0, verifier.refreshed)
        assertFalse(vm.state.value.busy)
    }
}
