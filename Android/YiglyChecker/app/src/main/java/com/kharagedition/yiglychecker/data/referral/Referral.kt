package com.kharagedition.yiglychecker.data.referral

import android.annotation.SuppressLint
import android.content.Context
import android.provider.Settings
import com.google.gson.Gson
import com.kharagedition.yiglychecker.data.billing.sha256Hex
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.dto.ApiErrorBody
import com.kharagedition.yiglychecker.data.remote.dto.ClaimInviteRequest
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton

/** This account's invite code and counts (docs/billing/REFERRAL.md). */
data class ReferralInfo(
    val code: String,
    val link: String,
    val days: Int,
    val rewarded: Int,
    val daysEarned: Int,
    val maxRewards: Int,
    val limitReached: Boolean,
    val claimed: Boolean,
    val canClaim: Boolean
)

/** What the server said about an invite code. */
enum class ClaimOutcome { CLAIMED, NOT_FOUND, OWN_CODE, ALREADY_CLAIMED, TOO_OLD, DEVICE_USED, INVITER_LIMIT, NOT_VERIFIED, REFUSED, TRY_LATER }

interface ReferralSource {
    /** Null when invites are off, signed out or offline. */
    suspend fun info(): ReferralInfo?
    suspend fun claim(code: String): ClaimOutcome
}

@Singleton
class ReferralRepository @Inject constructor(
    private val api: YiglyCheckerApi,
    private val device: DeviceId
) : ReferralSource {

    override suspend fun info(): ReferralInfo? = runCatching {
        val response = api.getReferral()
        val d = response.body()?.data
        if (!response.isSuccessful || d == null || d.code.isNullOrBlank() || d.link.isNullOrBlank()) null
        else ReferralInfo(d.code, d.link, d.days, d.rewarded, d.daysEarned, d.maxRewards, d.limitReached, d.claimed, d.canClaim)
    }.getOrNull()

    override suspend fun claim(code: String): ClaimOutcome = try {
        val response = api.claimInvite(ClaimInviteRequest(code.trim(), device.hash()))
        if (response.isSuccessful && response.body()?.success == true) {
            ClaimOutcome.CLAIMED
        } else {
            val errorCode = runCatching {
                Gson().fromJson(response.errorBody()?.string().orEmpty(), ApiErrorBody::class.java)?.error?.code
            }.getOrNull()
            claimOutcomeFor(response.code(), errorCode)
        }
    } catch (e: Exception) {
        ClaimOutcome.TRY_LATER
    }
}

/** Maps the server's error code (REFERRAL_…) to an outcome; unknown 4xx is a refusal, 5xx and 429 try later. */
internal fun claimOutcomeFor(status: Int, code: String?): ClaimOutcome = when (code) {
    "REFERRAL_CODE_NOT_FOUND" -> ClaimOutcome.NOT_FOUND
    "REFERRAL_OWN_CODE" -> ClaimOutcome.OWN_CODE
    "REFERRAL_ALREADY_CLAIMED" -> ClaimOutcome.ALREADY_CLAIMED
    "REFERRAL_ACCOUNT_TOO_OLD" -> ClaimOutcome.TOO_OLD
    "REFERRAL_DEVICE_USED" -> ClaimOutcome.DEVICE_USED
    "REFERRAL_INVITER_LIMIT" -> ClaimOutcome.INVITER_LIMIT
    "REFERRAL_NOT_VERIFIED" -> ClaimOutcome.NOT_VERIFIED
    else -> if (status in 400..499 && status != 429 && status != 401) ClaimOutcome.REFUSED else ClaimOutcome.TRY_LATER
}

/**
 * The phone's id for the one-invite-per-phone rule: sha256 of a fixed label and the Android ID. The
 * raw Android ID never leaves the phone; the server hashes this again with its own key.
 */
interface DeviceId {
    fun hash(): String
}

@Singleton
class AndroidDeviceId @Inject constructor(@ApplicationContext private val context: Context) : DeviceId {
    @SuppressLint("HardwareIds") // Used only as a salted one-way hash for an abuse cap, as Play's policy allows.
    override fun hash(): String {
        val id = Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID).orEmpty()
        return deviceHashOf(id)
    }
}

internal fun deviceHashOf(androidId: String): String = sha256Hex("yigly-referral-device:$androidId")

/** Reads an invite code from Play's install referrer string, e.g. "ref=ABCD2345&utm_source=…". */
fun inviteCodeFromReferrer(referrer: String?): String? {
    if (referrer.isNullOrBlank()) return null
    val value = referrer.split('&')
        .map { it.split('=', limit = 2) }
        .firstOrNull { it.size == 2 && it[0] == "ref" }
        ?.get(1)
        ?.let { runCatching { java.net.URLDecoder.decode(it, "UTF-8") }.getOrNull() }
        ?: return null
    return normalizeInviteCode(value)
}

/** Same rule as the server: 8 characters from 2–9 and A–Z without I and O; spaces and dashes are dropped. */
fun normalizeInviteCode(input: String): String? {
    val code = input.replace(Regex("[\\s-]"), "").uppercase(java.util.Locale.ROOT)
    return if (Regex("^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$").matches(code)) code else null
}
