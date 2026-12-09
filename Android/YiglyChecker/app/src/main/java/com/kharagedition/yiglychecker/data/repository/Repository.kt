package com.kharagedition.yiglychecker.data.repository

import com.google.firebase.auth.AuthCredential
import com.google.firebase.auth.FirebaseUser
import com.kharagedition.yiglychecker.data.remote.SseEvent
import com.kharagedition.yiglychecker.data.remote.dto.AiPreferences
import com.kharagedition.yiglychecker.data.remote.dto.AiPreferencesUpdate
import com.kharagedition.yiglychecker.data.remote.dto.AssistCapabilities
import com.kharagedition.yiglychecker.data.remote.dto.AssistPreset
import com.kharagedition.yiglychecker.data.remote.dto.CustomToneResponse
import com.kharagedition.yiglychecker.data.remote.dto.AssistResponse
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.HumanizeResponse
import com.kharagedition.yiglychecker.data.remote.dto.ReplyResponse
import com.kharagedition.yiglychecker.data.remote.dto.ToneAdjustmentResponse
import com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse
import com.kharagedition.yiglychecker.domain.model.ApiResult
import com.kharagedition.yiglychecker.domain.model.Document
import com.kharagedition.yiglychecker.domain.model.Suggestion
import com.kharagedition.yiglychecker.domain.model.User
import com.kharagedition.yiglychecker.domain.model.UserQuota
import com.kharagedition.yiglychecker.domain.model.UserStats
import kotlinx.coroutines.flow.Flow

interface AuthRepository {
    suspend fun signInWithGoogle(credential: AuthCredential): Result<FirebaseUser>
    suspend fun signOut(): Result<Unit>
    fun getCurrentUser(): FirebaseUser?
    fun isUserLoggedIn(): Boolean

    /** Email + password (docs/design/SIGN_IN.md). */
    suspend fun signInWithEmail(email: String, password: String): Result<FirebaseUser>

    /**
     * Creates the Firebase account, sets the display name, sends the verification email, then
     * exchanges the token with the backend sending [name] (the first token may not carry it yet).
     */
    suspend fun createAccount(name: String, email: String, password: String): Result<FirebaseUser>
    suspend fun sendPasswordReset(email: String): Result<Unit>
    suspend fun sendEmailVerification(): Result<Unit>

    /** Reloads the Firebase user and returns whether its email is verified. */
    suspend fun reloadEmailVerified(): Result<Boolean>

    // Backend auth methods
    /** [name] is sent with the token when given (email sign-up). */
    suspend fun authenticateWithBackend(name: String? = null): Result<Unit>
    fun hasValidBackendToken(): Boolean
    suspend fun signOutFromBackend(): Result<Unit>

    /** How the signed-in user signs in, for re-authentication before deleting the account. */
    fun signInProvider(): SignInProvider

    /**
     * Deletes the account (`DELETE /v1/user`). [reauth] is a credential from a sign-in made just
     * now (Google again, or the email and password); the server needs a token that fresh. On
     * success the device is signed out. Fails with [AccountDeletionException] when the server
     * refuses (`REAUTH_REQUIRED` and others).
     */
    suspend fun deleteAccount(reauth: AuthCredential): Result<Unit>
}

/** The sign-in method behind the Firebase account. */
enum class SignInProvider { GOOGLE, EMAIL, UNKNOWN;
    companion object {
        /** From Firebase `providerData` ids: `google.com`, `password`. Google wins when both are linked. */
        fun of(providerIds: List<String>): SignInProvider = when {
            "google.com" in providerIds -> GOOGLE
            "password" in providerIds -> EMAIL
            else -> UNKNOWN
        }
    }
}

/** The server refused to delete the account: HTTP [status] and its error [code] (for example REAUTH_REQUIRED). */
class AccountDeletionException(val status: Int, val code: String?) :
    Exception("Account deletion failed: HTTP $status${code?.let { " $it" } ?: ""}")

interface DocumentRepository {
    fun getDocumentsFlow(): Flow<List<Document>>
    suspend fun getDocuments(): List<Document>
    suspend fun getDocument(id: String): Document?
    /** Creates or updates; returns the document's id (new for a created one). */
    suspend fun saveDocument(document: Document): Result<String>
    suspend fun updateDocument(document: Document): Result<Boolean>
    suspend fun deleteDocument(id: String): Result<Boolean>
    suspend fun incrementCorrections(id: String, count: Int = 1): Result<Boolean>
    fun clearListeners()
}

interface GrammarRepository {
    suspend fun checkGrammar(text: String): List<Suggestion>
    suspend fun applySuggestion(documentId: String, suggestion: Suggestion): Result<Boolean>
}

interface UserRepository {
    suspend fun getUserProfile(): User
    suspend fun getUserStats(): UserStats
    suspend fun getUserQuota(): UserQuota
}

interface AssistantRepository {
    /** [fresh]: ask for new versions, skipping the server's cache ("3 more versions"). */
    suspend fun adjustTone(text: String, tone: String, fresh: Boolean = false): ApiResult<ToneAdjustmentResponse>
    suspend fun checkGrammar(text: String): ApiResult<GrammarCheckResponse>

    /**
     * The same check, sending the personal [dictionary] words that occur in [text] (the server keeps
     * them as written). A repository that cannot send them checks without them.
     */
    suspend fun checkGrammar(text: String, dictionary: List<String>): ApiResult<GrammarCheckResponse> = checkGrammar(text)

    /**
     * The server's quick check (`POST /v1/grammar/quick`): grammar rules only, no AI, no words charged.
     * Used for English only while the rules cannot run on this phone (assistant/rules/WithServerEnglish).
     * A repository without it answers with an error (no quick check).
     */
    suspend fun quickCheck(text: String, dictionary: List<String>): ApiResult<GrammarCheckResponse> =
        ApiResult.Error("quick check not available")

    /** Premium. [voice] is natural, scholar, storyteller, concise or custom ([voiceSample], 50+ characters). */
    suspend fun humanize(text: String, voice: String, voiceSample: String? = null): ApiResult<HumanizeResponse>

    suspend fun translate(
        text: String,
        targetLanguage: String,
        sourceLanguage: String
    ): ApiResult<TranslateResponse>
    suspend fun generateContent(
        prompt: String,
        context: String?,
        maxLength: Int
    ): Flow<SseEvent>

    /**
     * Replies to [text], a message the user received (`POST /v1/reply`): three replies in [mood]
     * (positive, neutral, decline, respectful), saying [intent] when given. [fresh]: "↻ 3 more".
     * A repository without it answers with an error.
     */
    suspend fun reply(text: String, mood: String, intent: String?, fresh: Boolean = false): ApiResult<ReplyResponse> =
        ApiResult.Error("reply not available")

    /**
     * `POST /v1/assist/{action}` (A2): [action] = summary, continue, explain or honorific.
     * [direction]: honorific only; [explainIn]: explain only. A repository without it answers with an error.
     */
    suspend fun assist(
        action: String,
        text: String,
        fresh: Boolean = false,
        direction: String? = null,
        explainIn: String? = null
    ): ApiResult<AssistResponse> = ApiResult.Error("assist not available")

    /** `GET /v1/assist/capabilities`. A repository without it answers with an error (Honorific hidden). */
    suspend fun capabilities(): ApiResult<AssistCapabilities> = ApiResult.Error("capabilities not available")

    /** `GET /v1/user/ai-preferences` (A4, A5): the account's tones, grammar notes and assistants. */
    suspend fun aiPreferences(): ApiResult<AiPreferences> = ApiResult.Error("not available")

    /** `PUT /v1/user/ai-preferences` (Premium): each list given replaces the stored one. */
    suspend fun saveAiPreferences(update: AiPreferencesUpdate): ApiResult<AiPreferences> = ApiResult.Error("not available")

    /** `DELETE /v1/user/ai-preferences` (any plan): deletes all of it. */
    suspend fun deleteAiPreferences(): ApiResult<AiPreferences> = ApiResult.Error("not available")

    /** `GET /v1/assist/presets`: the ready-made assistants. */
    suspend fun assistPresets(): ApiResult<List<AssistPreset>> = ApiResult.Error("not available")

    /** `POST /v1/tone/custom` (Premium): Rewrite in the account's tone [toneId]. */
    suspend fun customTone(text: String, toneId: String, fresh: Boolean = false): ApiResult<CustomToneResponse> =
        ApiResult.Error("not available")

    /** `POST /v1/assist/run` (Premium): exactly one of [assistantId] and [presetId]. */
    suspend fun runAssistant(text: String, assistantId: String?, presetId: String?): ApiResult<AssistResponse> =
        ApiResult.Error("not available")


}