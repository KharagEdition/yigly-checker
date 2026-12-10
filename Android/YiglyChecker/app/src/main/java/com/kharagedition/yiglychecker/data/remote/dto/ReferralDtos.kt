package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/** Answer of `GET /v1/referral` (docs/billing/REFERRAL.md). */
data class ReferralResponse(
    @SerializedName("code") val code: String? = null,
    @SerializedName("link") val link: String? = null,
    @SerializedName("days") val days: Int = 0,
    @SerializedName("rewarded") val rewarded: Int = 0,
    @SerializedName("daysEarned") val daysEarned: Int = 0,
    @SerializedName("maxRewards") val maxRewards: Int = 0,
    @SerializedName("limitReached") val limitReached: Boolean = false,
    @SerializedName("claimed") val claimed: Boolean = false,
    @SerializedName("canClaim") val canClaim: Boolean = false
)

/** Body of `POST /v1/referral/claim`: the code and the phone's one-way device hash (64 hex). */
data class ClaimInviteRequest(
    @SerializedName("code") val code: String,
    @SerializedName("device") val device: String
)

/** Answer of `POST /v1/referral/claim`. */
data class ClaimInviteResponse(
    @SerializedName("days") val days: Int = 0,
    @SerializedName("premiumUntil") val premiumUntil: String? = null,
    @SerializedName("plan") val plan: String? = null
)
