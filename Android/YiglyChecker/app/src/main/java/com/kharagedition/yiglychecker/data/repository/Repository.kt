package com.kharagedition.yiglychecker.data.repository

import com.google.firebase.auth.AuthCredential
import com.google.firebase.auth.FirebaseUser
import com.kharagedition.yiglychecker.data.remote.SseEvent
import com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse
import com.kharagedition.yiglychecker.data.remote.dto.HumanizeResponse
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
}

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


}