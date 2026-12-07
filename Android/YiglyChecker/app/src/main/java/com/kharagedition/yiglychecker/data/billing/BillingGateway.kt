package com.kharagedition.yiglychecker.data.billing

import android.app.Activity
import com.kharagedition.yiglychecker.domain.model.PlayOffer
import kotlinx.coroutines.flow.Flow

/**
 * What the price page needs from Google Play, without Play's types, so the view model is tested
 * with a fake. The real one is [PlayBillingGateway] (Play Billing Library, Apache-2.0).
 */
interface BillingGateway {
    /** Premium's offers this user may buy (Play leaves out intro offers they are not eligible for). */
    suspend fun loadOffers(): Result<List<PlayOffer>>

    /**
     * Opens Play's purchase sheet. [obfuscatedAccountId] ties the purchase to this Yigly account (the server
     * refuses the token for any other account). The outcome arrives on [purchaseEvents].
     */
    suspend fun launchPurchase(activity: Activity, offerToken: String, obfuscatedAccountId: String): LaunchOutcome

    /** Results of purchase sheets, in order. */
    val purchaseEvents: Flow<PurchaseEvent>

    /** Premium subscriptions this Google account owns on this device (Restore purchase, and the check on start). */
    suspend fun ownedPurchases(): Result<List<OwnedPurchase>>
}

enum class LaunchOutcome { OPENED, UNAVAILABLE, FAILED }

data class OwnedPurchase(
    val purchaseToken: String,
    /** True when Play says it is paid (not pending). */
    val purchased: Boolean,
    val acknowledged: Boolean
)

sealed interface PurchaseEvent {
    /** Paid, or waiting for a slow payment (pending) when [purchases] contain unpaid ones. */
    data class Updated(val purchases: List<OwnedPurchase>) : PurchaseEvent
    data object Cancelled : PurchaseEvent
    /** Play already has an active Premium subscription for this Google account. */
    data object AlreadyOwned : PurchaseEvent
    data class Failed(val code: Int) : PurchaseEvent
}
