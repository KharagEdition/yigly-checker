package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

/** One of the account's own tones (A4): shown in Rewrite under "My tones". */
data class CustomTone(
    @SerializedName("id") val id: String? = null,
    @SerializedName("name") val name: String = "",
    @SerializedName("instruction") val instruction: String = ""
)

/**
 * One of the account's own assistants (A5): a name, an icon from [ASSISTANT_ICONS] and an
 * instruction, or a ready-made preset ([presetId], then [instruction] is empty).
 */
data class MyAssistant(
    @SerializedName("id") val id: String? = null,
    @SerializedName("name") val name: String = "",
    @SerializedName("icon") val icon: String = "sparkle",
    @SerializedName("instruction") val instruction: String = "",
    @SerializedName("presetId") val presetId: String? = null
)

/** The icons an assistant may have (the server refuses others). */
val ASSISTANT_ICONS = listOf("sparkle", "caption", "letter", "notes", "mail", "summary", "explain", "pen", "list", "chat")

/** The server's limits for the lists and texts (`limits`). */
data class AiPreferenceLimits(
    @SerializedName("tones") val tones: Int = 10,
    @SerializedName("toneName") val toneName: Int = 30,
    @SerializedName("instruction") val instruction: Int = 300,
    @SerializedName("grammarNotes") val grammarNotes: Int = 300,
    @SerializedName("assistants") val assistants: Int = 20,
    @SerializedName("assistantName") val assistantName: Int = 30,
    @SerializedName("assistantInstruction") val assistantInstruction: Int = 500
)

/**
 * `GET/PUT/DELETE /v1/user/ai-preferences`. Gson leaves a field the server did not send as null
 * whatever its Kotlin default, so read it through [normalized].
 */
data class AiPreferences(
    @SerializedName("tones") val tones: List<CustomTone>? = emptyList(),
    @SerializedName("grammarNotes") val grammarNotes: String? = "",
    @SerializedName("assistants") val assistants: List<MyAssistant>? = emptyList(),
    @SerializedName("limits") val limits: AiPreferenceLimits? = AiPreferenceLimits(),
    @SerializedName("premium") val premium: Boolean = false
) {
    /** Every field set: missing lists empty, missing limits the contract's. */
    fun normalized(): AiPreferences = AiPreferences(
        tones = tones.orEmpty().filter { !it.id.isNullOrBlank() || it.name.isNotBlank() },
        grammarNotes = grammarNotes.orEmpty(),
        assistants = assistants.orEmpty(),
        limits = limits ?: AiPreferenceLimits(),
        premium = premium
    )

    val toneList: List<CustomTone> get() = tones.orEmpty()
    val assistantList: List<MyAssistant> get() = assistants.orEmpty()
    val notes: String get() = grammarNotes.orEmpty()
    val limitsOrDefault: AiPreferenceLimits get() = limits ?: AiPreferenceLimits()
    val isEmpty: Boolean get() = toneList.isEmpty() && assistantList.isEmpty() && notes.isBlank()
}

/** `PUT /v1/user/ai-preferences`: each field given replaces the stored one; nulls are left out. */
data class AiPreferencesUpdate(
    @SerializedName("tones") val tones: List<CustomTone>? = null,
    @SerializedName("grammarNotes") val grammarNotes: String? = null,
    @SerializedName("assistants") val assistants: List<MyAssistant>? = null
)

/** `GET /v1/assist/presets`: the ready-made assistants. */
data class AssistPreset(
    @SerializedName("id") val id: String = "",
    @SerializedName("name") val name: String = "",
    @SerializedName("icon") val icon: String = "sparkle",
    @SerializedName("description") val description: String = "",
    @SerializedName("languages") val languages: List<String>? = emptyList()
)

/** `POST /v1/tone/custom` (Premium): rewrite in one of the account's tones. */
data class CustomToneRequest(
    @SerializedName("text") val text: String,
    @SerializedName("toneId") val toneId: String,
    @SerializedName("variations") val variations: Int = 3,
    @SerializedName("fresh") val fresh: Boolean? = null
)

/** `data` of `POST /v1/tone/custom`: like `/v1/tone/adjust`, with [tone] = the tone's name. */
data class CustomToneResponse(
    @SerializedName("original") val original: String = "",
    @SerializedName("tone") val tone: String = "",
    @SerializedName("toneId") val toneId: String = "",
    @SerializedName("language") val language: String = "",
    @SerializedName("variations") val variations: List<String>? = emptyList(),
    @SerializedName("meta") val meta: AiMeta? = null
)

/** `POST /v1/assist/run` (Premium): exactly one of [assistantId] and [presetId]. */
data class AssistRunRequest(
    @SerializedName("text") val text: String,
    @SerializedName("assistantId") val assistantId: String? = null,
    @SerializedName("presetId") val presetId: String? = null,
    @SerializedName("language") val language: String = "auto"
)
