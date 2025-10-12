package com.kharagedition.yiglychecker.data.repository

import com.google.firebase.auth.AuthCredential
import com.google.firebase.auth.FirebaseUser
import com.kharagedition.yiglychecker.domain.model.Document
import com.kharagedition.yiglychecker.domain.model.Suggestion
import com.kharagedition.yiglychecker.domain.model.User
interface AuthRepository {
    suspend fun signInWithGoogle(credential: AuthCredential): Result<FirebaseUser>
    suspend fun signOut(): Result<Unit>
    fun getCurrentUser(): FirebaseUser?
    fun isUserLoggedIn(): Boolean
}

interface DocumentRepository {
    suspend fun getDocuments(): List<Document>
    suspend fun getDocument(id: String): Document?
    suspend fun saveDocument(document: Document): Result<Boolean>
    suspend fun deleteDocument(id: String): Result<Boolean>
}

interface GrammarRepository {
    suspend fun checkGrammar(text: String): List<Suggestion>
    suspend fun applySuggestion(documentId: String, suggestion: Suggestion): Result<Boolean>
}

interface UserRepository {
    suspend fun getUserProfile(): User
    suspend fun updateProfile(user: User): Result<Boolean>
    suspend fun updateUserStats(documentCount: Int, wordsChecked: Int, accuracy: Int): Result<Boolean>

    suspend fun saveUserProfile(user: User): Result<Boolean>
}