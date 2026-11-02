package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/** `GET /v1/user/me`: who the signed-in user is. */
data class MeResponse(
    @SerializedName("uid") val uid: String? = null,
    @SerializedName("email") val email: String? = null,
    @SerializedName("name") val name: String? = null,
    @SerializedName("picture") val picture: String? = null,
    @SerializedName("plan") val plan: String? = null,
    @SerializedName("unlimited") val unlimited: Boolean? = null,
    /** ISO time the account was created. */
    @SerializedName("memberSince") val memberSince: String? = null,
    @SerializedName("needsOnboarding") val needsOnboarding: Boolean? = null,
    @SerializedName("emailVerified") val emailVerified: Boolean? = null,
    /** Firebase provider id, e.g. "password" or "google.com". */
    @SerializedName("signInProvider") val signInProvider: String? = null
)

/** `GET` / `PUT /v1/user/profile`: `profile` is null when the user never saved one. */
data class ProfileResponse(
    @SerializedName("profile") val profile: ProfileDto? = null
)

data class ProfileDto(
    @SerializedName("ageGroup") val ageGroup: String? = null,
    @SerializedName("gender") val gender: String? = null,
    @SerializedName("country") val country: String? = null,
    @SerializedName("region") val region: String? = null,
    @SerializedName("occupation") val occupation: String? = null,
    @SerializedName("tibetanLevel") val tibetanLevel: String? = null,
    @SerializedName("writesFor") val writesFor: List<String>? = null,
    @SerializedName("heardFrom") val heardFrom: String? = null,
    @SerializedName("preferences") val preferences: PreferencesDto? = null,
    @SerializedName("consent") val consent: ConsentDto? = null
)

/** `preferences` in the profile. Also the shape sent to save one preference (unset fields are left out). */
data class PreferencesDto(
    @SerializedName("interfaceLanguage") val interfaceLanguage: String? = null,
    @SerializedName("rewriteStyle") val rewriteStyle: String? = null,
    @SerializedName("translateTo") val translateTo: String? = null,
    @SerializedName("autoCheck") val autoCheck: Boolean? = null,
    @SerializedName("voiceSample") val voiceSample: String? = null
)

/** `consent` in the profile. Also the shape sent to save one switch (unset fields are left out). */
data class ConsentDto(
    @SerializedName("analytics") val analytics: Boolean? = null,
    @SerializedName("marketing") val marketing: Boolean? = null,
    @SerializedName("research") val research: Boolean? = null
)

/**
 * Body of `PUT /v1/user/profile`. Gson leaves null fields out, so a body built for one change
 * carries only that field, e.g. `{"preferences":{"autoCheck":false}}`. The server merges
 * `preferences` and `consent` field by field.
 */
data class ProfileUpdateRequest(
    @SerializedName("ageGroup") val ageGroup: String? = null,
    @SerializedName("gender") val gender: String? = null,
    @SerializedName("country") val country: String? = null,
    @SerializedName("region") val region: String? = null,
    @SerializedName("occupation") val occupation: String? = null,
    @SerializedName("tibetanLevel") val tibetanLevel: String? = null,
    @SerializedName("writesFor") val writesFor: List<String>? = null,
    @SerializedName("heardFrom") val heardFrom: String? = null,
    @SerializedName("preferences") val preferences: PreferencesDto? = null,
    @SerializedName("consent") val consent: ConsentDto? = null
)
