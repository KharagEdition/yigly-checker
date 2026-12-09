package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/** Body of `POST /v1/billing/play/verify`: the token Play gave for a Premium purchase. */
data class VerifyPurchaseRequest(
    @SerializedName("purchaseToken") val purchaseToken: String
)

/** Answer of `POST /v1/billing/play/verify`, after the server checked the token with Google. */
data class VerifyPurchaseResponse(
    /** True when this purchase gives Premium now. */
    @SerializedName("entitled") val entitled: Boolean = false,
    /** Google's subscription state, e.g. SUBSCRIPTION_STATE_ACTIVE. */
    @SerializedName("state") val state: String? = null,
    /** ISO end of Premium from purchases and rewards together; null when none is running. */
    @SerializedName("premiumUntil") val premiumUntil: String? = null,
    /** The account's plan after the check: free | starter | premium. */
    @SerializedName("plan") val plan: String? = null
)
