package com.kharagedition.yiglychecker.data.billing

import javax.inject.Inject
import javax.inject.Singleton

/**
 * Finishes paid Premium purchases the server has not confirmed yet (no connection after buying, the
 * app closed). Google refunds a purchase that is not acknowledged within 3 days, and only the server
 * acknowledges, so the app runs this on start and when the price page opens.
 */
@Singleton
class PurchaseSync @Inject constructor(
    private val billing: BillingGateway,
    private val verifier: PurchaseVerifier
) {
    /** True when a purchase turned Premium on. Never throws; does nothing when signed out or Play is missing. */
    suspend fun run(): Boolean {
        if (verifier.obfuscatedAccountId() == null) return false
        val unconfirmed = billing.ownedPurchases().getOrNull().orEmpty().filter { it.purchased && !it.acknowledged }
        if (unconfirmed.isEmpty()) return false
        val premium = unconfirmed.map { verifier.verify(it.purchaseToken) }.any { it is VerifyOutcome.Premium }
        if (premium) verifier.refreshPlan()
        return premium
    }
}
