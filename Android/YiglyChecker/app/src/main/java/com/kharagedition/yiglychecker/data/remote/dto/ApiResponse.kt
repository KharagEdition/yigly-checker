package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/**
 * Generic wrapper for all backend responses.
 * All backend responses are wrapped in { success, data }.
 */
data class ApiResponse<T>(
    @SerializedName("success")
    val success: Boolean,

    @SerializedName("data")
    val data: T?
)

data class ApiErrorBody(
    @SerializedName("success")
    val success: Boolean,

    @SerializedName("error")
    val error: ApiError
)

data class ApiError(
    @SerializedName("code")
    val code: String,

    @SerializedName("message")
    val message: String,

    @SerializedName("statusCode")
    val statusCode: Int
)
