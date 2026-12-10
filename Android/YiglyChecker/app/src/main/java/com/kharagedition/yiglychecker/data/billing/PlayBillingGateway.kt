package com.kharagedition.yiglychecker.data.billing

import android.app.Activity
import android.content.Context
import android.util.Log
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import com.kharagedition.yiglychecker.domain.model.PREMIUM_PRODUCT_ID
import com.kharagedition.yiglychecker.domain.model.PlayOffer
import com.kharagedition.yiglychecker.domain.model.PricePhase
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.coroutines.resume

/**
 * Google Play Billing for the Premium subscription. Keeps one [BillingClient] for the app; Play
 * reconnects it on its own when the service drops. Purchases are never trusted here: every token is
 * sent to the server, which checks it with Google (PremiumPurchases).
 */
@Singleton
class PlayBillingGateway @Inject constructor(
    @ApplicationContext private val context: Context
) : BillingGateway {

    private val events = MutableSharedFlow<PurchaseEvent>(extraBufferCapacity = 8, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    override val purchaseEvents: Flow<PurchaseEvent> = events.asSharedFlow()

    /** Product details from the last [loadOffers], needed to open the purchase sheet. */
    @Volatile private var details: ProductDetails? = null
    private val connectLock = Mutex()

    private val client: BillingClient by lazy {
        BillingClient.newBuilder(context)
            .setListener { result, purchases -> events.tryEmit(eventOf(result, purchases)) }
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build()
    }

    private suspend fun connected(): Boolean = connectLock.withLock {
        if (client.isReady) return@withLock true
        suspendCancellableCoroutine { cont ->
            client.startConnection(object : BillingClientStateListener {
                override fun onBillingSetupFinished(result: BillingResult) {
                    if (cont.isActive) cont.resume(result.responseCode == BillingClient.BillingResponseCode.OK)
                }

                override fun onBillingServiceDisconnected() {
                    if (cont.isActive) cont.resume(false)
                }
            })
        }
    }

    override suspend fun loadOffers(): Result<List<PlayOffer>> {
        if (!connected()) return Result.failure(BillingUnavailable())
        val params = QueryProductDetailsParams.newBuilder()
            .setProductList(
                listOf(
                    QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(PREMIUM_PRODUCT_ID)
                        .setProductType(BillingClient.ProductType.SUBS)
                        .build()
                )
            )
            .build()
        return suspendCancellableCoroutine { cont ->
            client.queryProductDetailsAsync(params) { result, productDetails ->
                if (!cont.isActive) return@queryProductDetailsAsync
                if (result.responseCode != BillingClient.BillingResponseCode.OK) {
                    Log.w(TAG, "Product details failed: ${result.responseCode}")
                    cont.resume(Result.failure(BillingUnavailable()))
                    return@queryProductDetailsAsync
                }
                val product = productDetails.productDetailsList.firstOrNull { it.productId == PREMIUM_PRODUCT_ID }
                details = product
                cont.resume(Result.success(product?.let(::offersOf).orEmpty()))
            }
        }
    }

    override suspend fun launchPurchase(activity: Activity, offerToken: String, obfuscatedAccountId: String): LaunchOutcome {
        val product = details ?: return LaunchOutcome.UNAVAILABLE
        if (!connected()) return LaunchOutcome.UNAVAILABLE
        val params = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(
                listOf(
                    BillingFlowParams.ProductDetailsParams.newBuilder()
                        .setProductDetails(product)
                        .setOfferToken(offerToken)
                        .build()
                )
            )
            .setObfuscatedAccountId(obfuscatedAccountId)
            .build()
        val result = client.launchBillingFlow(activity, params)
        return when (result.responseCode) {
            BillingClient.BillingResponseCode.OK -> LaunchOutcome.OPENED
            BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED -> {
                events.tryEmit(PurchaseEvent.AlreadyOwned)
                LaunchOutcome.OPENED
            }
            BillingClient.BillingResponseCode.BILLING_UNAVAILABLE,
            BillingClient.BillingResponseCode.SERVICE_UNAVAILABLE,
            BillingClient.BillingResponseCode.FEATURE_NOT_SUPPORTED -> LaunchOutcome.UNAVAILABLE
            else -> LaunchOutcome.FAILED
        }
    }

    override suspend fun ownedPurchases(): Result<List<OwnedPurchase>> {
        if (!connected()) return Result.failure(BillingUnavailable())
        val params = QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build()
        return suspendCancellableCoroutine { cont ->
            client.queryPurchasesAsync(params) { result, purchases ->
                if (!cont.isActive) return@queryPurchasesAsync
                if (result.responseCode != BillingClient.BillingResponseCode.OK) {
                    cont.resume(Result.failure(BillingUnavailable()))
                } else {
                    cont.resume(Result.success(purchases.filter { PREMIUM_PRODUCT_ID in it.products }.map(::owned)))
                }
            }
        }
    }

    private fun eventOf(result: BillingResult, purchases: List<Purchase>?): PurchaseEvent = when (result.responseCode) {
        BillingClient.BillingResponseCode.OK ->
            PurchaseEvent.Updated(purchases.orEmpty().filter { PREMIUM_PRODUCT_ID in it.products }.map(::owned))
        BillingClient.BillingResponseCode.USER_CANCELED -> PurchaseEvent.Cancelled
        BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED -> PurchaseEvent.AlreadyOwned
        else -> PurchaseEvent.Failed(result.responseCode)
    }

    private fun owned(p: Purchase) = OwnedPurchase(
        purchaseToken = p.purchaseToken,
        purchased = p.purchaseState == Purchase.PurchaseState.PURCHASED,
        acknowledged = p.isAcknowledged
    )

    private fun offersOf(product: ProductDetails): List<PlayOffer> =
        product.subscriptionOfferDetails.orEmpty().map { offer ->
            PlayOffer(
                basePlanId = offer.basePlanId,
                offerId = offer.offerId,
                offerToken = offer.offerToken,
                phases = offer.pricingPhases.pricingPhaseList.map { phase ->
                    PricePhase(
                        formattedPrice = phase.formattedPrice,
                        priceMicros = phase.priceAmountMicros,
                        currencyCode = phase.priceCurrencyCode,
                        billingPeriod = phase.billingPeriod,
                        cycles = phase.billingCycleCount,
                        infinite = phase.recurrenceMode == ProductDetails.RecurrenceMode.INFINITE_RECURRING
                    )
                }
            )
        }

    private companion object {
        const val TAG = "PlayBilling"
    }
}

/** Play is missing, signed out, or cannot be reached. */
class BillingUnavailable : Exception("Google Play billing is not available")
