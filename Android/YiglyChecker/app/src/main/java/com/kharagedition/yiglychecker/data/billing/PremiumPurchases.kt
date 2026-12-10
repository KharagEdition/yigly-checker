package com.kharagedition.yiglychecker.data.billing

import com.google.firebase.auth.FirebaseAuth
import com.google.gson.Gson
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.dto.ApiErrorBody
import com.kharagedition.yiglychecker.data.remote.dto.VerifyPurchaseRequest
import com.kharagedition.yiglychecker.data.repository.UserRepository
import com.kharagedition.yiglychecker.domain.model.Plan
import java.security.MessageDigest
import javax.inject.Inject
import javax.inject.Singleton

/** What the server said about one purchase. */
sealed interface VerifyOutcome {
    /** Premium is on (until [until], ISO; null when the server did not say). */
    data class Premium(val until: String?) : VerifyOutcome
    /** Google knows the purchase but it gives no Premium now (expired, on hold, refunded). */
    data object NotActive : VerifyOutcome
    /** The purchase belongs to another Yigly account. */
    data object OtherAccount : VerifyOutcome
    /** Google does not know the token. */
    data object Invalid : VerifyOutcome
    /** No connection, or the server or Google could not be reached: try again later. */
    data object TryLater : VerifyOutcome
}

/** Sends Play purchase tokens to the server, which checks them with Google and sets the plan. */
interface PurchaseVerifier {
    suspend fun verify(purchaseToken: String): VerifyOutcome

    /** sha256 of the signed-in uid (hex), passed to Play so the purchase is tied to this account; null when signed out. */
    fun obfuscatedAccountId(): String?

    /** Reads the plan again after a change and caches it, so the rest of the app shows it. */
    suspend fun refreshPlan()

    /** The account's plan now (the cached one when offline). */
    suspend fun currentPlan(): Plan
}

@Singleton
class PremiumPurchases @Inject constructor(
    private val api: YiglyCheckerApi,
    private val firebaseAuth: FirebaseAuth,
    private val userRepository: UserRepository,
    private val prefs: AppPreferences
) : PurchaseVerifier {

    override suspend fun verify(purchaseToken: String): VerifyOutcome = try {
        val response = api.verifyPlayPurchase(VerifyPurchaseRequest(purchaseToken))
        val body = response.body()
        if (response.isSuccessful && body?.success == true) {
            val data = body.data
            if (data?.entitled == true) VerifyOutcome.Premium(data.premiumUntil) else VerifyOutcome.NotActive
        } else {
            val code = runCatching {
                Gson().fromJson(response.errorBody()?.string().orEmpty(), ApiErrorBody::class.java)?.error?.code
            }.getOrNull()
            outcomeForError(response.code(), code)
        }
    } catch (e: Exception) {
        VerifyOutcome.TryLater
    }

    override fun obfuscatedAccountId(): String? = firebaseAuth.currentUser?.uid?.let(::sha256Hex)

    override suspend fun refreshPlan() {
        runCatching { prefs.cachedQuota = userRepository.getUserQuota() }
    }

    override suspend fun currentPlan(): Plan = runCatching { userRepository.getUserQuota().plan }.getOrDefault(prefs.cachedQuota?.plan ?: Plan.FREE)
}

/** Maps the server's error answer to an outcome. */
internal fun outcomeForError(status: Int, code: String?): VerifyOutcome = when {
    code == "PURCHASE_OTHER_ACCOUNT" || status == 409 -> VerifyOutcome.OtherAccount
    code == "INVALID_PURCHASE" || status == 400 -> VerifyOutcome.Invalid
    else -> VerifyOutcome.TryLater
}

/** Lower-case hex sha256, the same as the server's `obfuscatedAccountIdFor` (64 characters, Play's limit). */
internal fun sha256Hex(value: String): String =
    MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
