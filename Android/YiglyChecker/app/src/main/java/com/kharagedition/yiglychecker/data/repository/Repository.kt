package com.kharagedition.yiglychecker.domain.repository

import com.kharagedition.yiglychecker.domain.model.Document
import com.kharagedition.yiglychecker.domain.model.Suggestion
import com.kharagedition.yiglychecker.domain.model.User

interface AuthRepository {
    suspend fun login(email: String, password: String): Result<Boolean>
    suspend fun logout()
    suspend fun isLoggedIn(): Boolean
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
}