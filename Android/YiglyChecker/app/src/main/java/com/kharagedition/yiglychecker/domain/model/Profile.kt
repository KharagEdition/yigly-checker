package com.kharagedition.yiglychecker.domain.model

import com.kharagedition.yiglychecker.data.remote.dto.ConsentDto
import com.kharagedition.yiglychecker.data.remote.dto.PreferencesDto
import com.kharagedition.yiglychecker.data.remote.dto.ProfileDto
import com.kharagedition.yiglychecker.data.remote.dto.ProfileUpdateRequest

/**
 * Writing preferences saved to the account (`profile.preferences`), shared by web, Android and iOS.
 * Null = the user never chose; the app uses its own default.
 */
data class WritingPreferences(
    /** "en" or "bo". */
    val interfaceLanguage: String? = null,
    /** simple, formal, standard, friendly, shorter, longer, academic or funny. */
    val rewriteStyle: String? = null,
    /** Lower-case English language name, e.g. "tibetan". */
    val translateTo: String? = null,
    val autoCheck: Boolean? = null,
    val voiceSample: String? = null
)

data class Consent(
    val analytics: Boolean = false,
    val research: Boolean = false,
    val marketing: Boolean = false
)

/** The user's profile (`GET /v1/user/profile`). Every field is optional. */
data class UserProfile(
    val ageGroup: String? = null,
    val gender: String? = null,
    /** ISO-3166 alpha-2, upper case. */
    val country: String? = null,
    val region: String? = null,
    val occupation: String? = null,
    val tibetanLevel: String? = null,
    val writesFor: List<String> = emptyList(),
    val heardFrom: String? = null,
    val preferences: WritingPreferences = WritingPreferences(),
    val consent: Consent = Consent()
) {
    /** Under-18s can never allow research use: the switch is shown off and cannot be changed. */
    val researchLocked: Boolean get() = ageGroup == "under_18"

    /** The research switch as shown: the saved choice, always off under 18. */
    val shownResearch: Boolean get() = consent.research && !researchLocked
}

/** Who is signed in (`GET /v1/user/me`). */
data class AccountInfo(
    val name: String? = null,
    val email: String? = null,
    val picture: String? = null,
    /** ISO time; null when unknown. */
    val memberSince: String? = null
)

/** Maps the API profile; a null profile (never saved) is an empty one. */
fun ProfileDto?.toUserProfile(): UserProfile {
    val dto = this ?: return UserProfile()
    val p = dto.preferences
    val c = dto.consent
    return UserProfile(
        ageGroup = dto.ageGroup,
        gender = dto.gender,
        country = dto.country?.uppercase(),
        region = dto.region,
        occupation = dto.occupation,
        tibetanLevel = dto.tibetanLevel,
        writesFor = dto.writesFor.orEmpty(),
        heardFrom = dto.heardFrom,
        preferences = WritingPreferences(
            interfaceLanguage = p?.interfaceLanguage,
            rewriteStyle = p?.rewriteStyle,
            translateTo = p?.translateTo?.lowercase(),
            autoCheck = p?.autoCheck,
            voiceSample = p?.voiceSample
        ),
        consent = Consent(
            analytics = c?.analytics ?: false,
            research = c?.research ?: false,
            marketing = c?.marketing ?: false
        )
    )
}

/** The part of the Profile screen whose header shows a change's save status. */
enum class ProfileSection { ABOUT, PREFERENCES, PRIVACY }

/** One change on the Profile screen. Each is saved on its own with [toRequest]. */
sealed class ProfileChange(val section: ProfileSection) {
    data class AgeGroup(val value: String) : ProfileChange(ProfileSection.ABOUT)
    data class Gender(val value: String) : ProfileChange(ProfileSection.ABOUT)
    data class Country(val value: String) : ProfileChange(ProfileSection.ABOUT)
    data class Region(val value: String) : ProfileChange(ProfileSection.ABOUT)
    data class Occupation(val value: String) : ProfileChange(ProfileSection.ABOUT)
    data class TibetanLevel(val value: String) : ProfileChange(ProfileSection.ABOUT)
    data class WritesFor(val values: List<String>) : ProfileChange(ProfileSection.ABOUT)
    data class HeardFrom(val value: String) : ProfileChange(ProfileSection.ABOUT)

    data class InterfaceLanguage(val value: String) : ProfileChange(ProfileSection.PREFERENCES)
    data class RewriteStyle(val value: String) : ProfileChange(ProfileSection.PREFERENCES)
    data class TranslateTo(val value: String) : ProfileChange(ProfileSection.PREFERENCES)
    data class AutoCheck(val value: Boolean) : ProfileChange(ProfileSection.PREFERENCES)
    data class VoiceSample(val value: String) : ProfileChange(ProfileSection.PREFERENCES)

    data class Analytics(val value: Boolean) : ProfileChange(ProfileSection.PRIVACY)
    data class Research(val value: Boolean) : ProfileChange(ProfileSection.PRIVACY)
    data class Marketing(val value: Boolean) : ProfileChange(ProfileSection.PRIVACY)

    /** `PUT /v1/user/profile` body carrying just this field. */
    fun toRequest(): ProfileUpdateRequest = when (this) {
        is AgeGroup -> ProfileUpdateRequest(ageGroup = value)
        is Gender -> ProfileUpdateRequest(gender = value)
        is Country -> ProfileUpdateRequest(country = value.uppercase())
        is Region -> ProfileUpdateRequest(region = value.trim().take(MAX_SHORT_TEXT))
        is Occupation -> ProfileUpdateRequest(occupation = value)
        is TibetanLevel -> ProfileUpdateRequest(tibetanLevel = value)
        is WritesFor -> ProfileUpdateRequest(writesFor = values.distinct())
        is HeardFrom -> ProfileUpdateRequest(heardFrom = value.trim().take(MAX_SHORT_TEXT))
        is InterfaceLanguage -> ProfileUpdateRequest(preferences = PreferencesDto(interfaceLanguage = value))
        is RewriteStyle -> ProfileUpdateRequest(preferences = PreferencesDto(rewriteStyle = value))
        is TranslateTo -> ProfileUpdateRequest(preferences = PreferencesDto(translateTo = value.lowercase()))
        is AutoCheck -> ProfileUpdateRequest(preferences = PreferencesDto(autoCheck = value))
        is VoiceSample -> ProfileUpdateRequest(preferences = PreferencesDto(voiceSample = value.take(MAX_VOICE_SAMPLE)))
        is Analytics -> ProfileUpdateRequest(consent = ConsentDto(analytics = value))
        is Research -> ProfileUpdateRequest(consent = ConsentDto(research = value))
        is Marketing -> ProfileUpdateRequest(consent = ConsentDto(marketing = value))
    }

    /** The field's name in the API (`fields` of the `profile_updated` event; never its value). */
    val fieldName: String
        get() = when (this) {
            is AgeGroup -> "ageGroup"
            is Gender -> "gender"
            is Country -> "country"
            is Region -> "region"
            is Occupation -> "occupation"
            is TibetanLevel -> "tibetanLevel"
            is WritesFor -> "writesFor"
            is HeardFrom -> "heardFrom"
            is InterfaceLanguage -> "preferences.interfaceLanguage"
            is RewriteStyle -> "preferences.rewriteStyle"
            is TranslateTo -> "preferences.translateTo"
            is AutoCheck -> "preferences.autoCheck"
            is VoiceSample -> "preferences.voiceSample"
            is Analytics -> "consent.analytics"
            is Research -> "consent.research"
            is Marketing -> "consent.marketing"
        }

    /** [profile] with this change made (what the screen shows straight away). */
    fun applyTo(profile: UserProfile): UserProfile = when (this) {
        // Moving into under-18 switches research off, as the server does.
        is AgeGroup -> profile.copy(
            ageGroup = value,
            consent = if (value == "under_18") profile.consent.copy(research = false) else profile.consent
        )
        is Gender -> profile.copy(gender = value)
        is Country -> profile.copy(country = value.uppercase())
        is Region -> profile.copy(region = value)
        is Occupation -> profile.copy(occupation = value)
        is TibetanLevel -> profile.copy(tibetanLevel = value)
        is WritesFor -> profile.copy(writesFor = values.distinct())
        is HeardFrom -> profile.copy(heardFrom = value)
        is InterfaceLanguage -> profile.copy(preferences = profile.preferences.copy(interfaceLanguage = value))
        is RewriteStyle -> profile.copy(preferences = profile.preferences.copy(rewriteStyle = value))
        is TranslateTo -> profile.copy(preferences = profile.preferences.copy(translateTo = value.lowercase()))
        is AutoCheck -> profile.copy(preferences = profile.preferences.copy(autoCheck = value))
        is VoiceSample -> profile.copy(preferences = profile.preferences.copy(voiceSample = value))
        is Analytics -> profile.copy(consent = profile.consent.copy(analytics = value))
        is Research -> profile.copy(consent = profile.consent.copy(research = value))
        is Marketing -> profile.copy(consent = profile.consent.copy(marketing = value))
    }

    companion object {
        const val MAX_SHORT_TEXT = 80
        const val MAX_VOICE_SAMPLE = 1500
        const val MIN_VOICE_SAMPLE = 50
    }
}

/** API values offered on the Profile screen (labels live in strings_profile.xml). */
object ProfileOptions {
    val AGE_GROUPS = listOf("under_18", "18_24", "25_34", "35_44", "45_54", "55_plus", "undisclosed")
    val GENDERS = listOf("female", "male", "non_binary", "undisclosed")
    val OCCUPATIONS = listOf("student", "teacher", "monastic", "writer", "translator", "office", "other")
    val TIBETAN_LEVELS = listOf("beginner", "learning", "fluent", "native")
    val WRITES_FOR = listOf("school", "work", "social", "religious", "publishing", "personal")
    val HEARD_FROM = listOf("friend", "school", "facebook_instagram", "youtube", "google", "play_store", "app_store", "other")
    val REWRITE_STYLES = listOf("simple", "formal", "standard", "friendly", "shorter", "longer", "academic", "funny")
    /** Shown first in the country list. */
    val SUGGESTED_COUNTRIES = listOf("IN", "NP", "BT", "CN", "US", "CA", "CH")
    const val DEFAULT_REWRITE_STYLE = "simple"
    const val DEFAULT_TRANSLATE_TO = "tibetan"
}
