package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * Request to exchange Firebase ID token for backend JWT tokens.
 */
data class LoginRequest(
    @SerializedName("firebaseToken")
    val firebaseToken: String = "",

    @SerializedName("fcmToken")
    val fcmToken: String? = null,

    /** Display name typed at email sign-up; the backend uses it when the token has none. */
    @SerializedName("name")
    val name: String? = null
)

/**
 * Response data from backend login endpoint.
 */
data class LoginResponseData(
    @SerializedName("accessToken")
    val accessToken: String = "",

    @SerializedName("refreshToken")
    val refreshToken: String = "",

    @SerializedName("user")
    val user: BackendUser? = null
)

/**
 * User information returned by backend.
 */
data class BackendUser(
    @SerializedName("uid")
    val uid: String = "",

    @SerializedName("email")
    val email: String = "",

    @SerializedName("name")
    val name: String = "",

    @SerializedName("picture")
    val picture: String = ""
)

/**
 * Request to refresh access token using refresh token.
 */
data class RefreshRequest(
    @SerializedName("refreshToken")
    val refreshToken: String = ""
)

/**
 * Response data from refresh endpoint.
 */
data class RefreshResponseData(
    @SerializedName("accessToken")
    val accessToken: String = ""
)

/** `DELETE /v1/user`: a Firebase ID token from a sign-in made in the last 5 minutes. */
data class DeleteAccountRequest(
    @SerializedName("firebaseToken")
    val firebaseToken: String
)

data class DeleteAccountData(
    @SerializedName("deleted")
    val deleted: Boolean = false
)
