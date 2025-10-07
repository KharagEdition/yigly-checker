package com.kharagedition.yiglychecker.data.repository

import com.kharagedition.yiglychecker.domain.model.Document
import com.kharagedition.yiglychecker.domain.model.Suggestion
import com.kharagedition.yiglychecker.domain.model.User
import com.kharagedition.yiglychecker.domain.repository.AuthRepository
import com.kharagedition.yiglychecker.domain.repository.DocumentRepository
import com.kharagedition.yiglychecker.domain.repository.GrammarRepository
import com.kharagedition.yiglychecker.domain.repository.UserRepository
import kotlinx.coroutines.delay
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class AuthRepositoryImpl @Inject constructor() : AuthRepository {
    override suspend fun login(email: String, password: String): Result<Boolean> {
        // Simulate API call
        delay(1000)
        return if (email.isNotEmpty() && password.isNotEmpty()) {
            Result.success(true)
        } else {
            Result.failure(Exception("Invalid credentials"))
        }
    }

    override suspend fun logout() {
        // Clear user session
        delay(500)
    }

    override suspend fun isLoggedIn(): Boolean {
        return true
    }
}

@Singleton
class DocumentRepositoryImpl @Inject constructor() : DocumentRepository {
    override suspend fun getDocuments(): List<Document> {
        // Dummy data for demonstration
        delay(500)
        return listOf(
            Document(
                id = "1",
                title = "Business Proposal",
                preview = "This comprehensive business proposal outlines our strategic approach...",
                lastEdited = "2 hours ago",
                corrections = 5
            ),
            Document(
                id = "2",
                title = "Research Paper",
                preview = "The impact of artificial intelligence on modern education systems...",
                lastEdited = "1 day ago",
                corrections = 12
            ),
            Document(
                id = "3",
                title = "Email Draft",
                preview = "Dear Team, I am writing to inform you about the upcoming changes...",
                lastEdited = "3 days ago",
                corrections = 2
            ),
            Document(
                id = "4",
                title = "Novel Chapter 5",
                preview = "The rain poured heavily as Sarah walked through the empty streets...",
                lastEdited = "1 week ago",
                corrections = 0
            ),
            Document(
                id = "5",
                title = "Meeting Notes",
                preview = "Key points discussed: Q4 targets, team expansion, budget allocation...",
                lastEdited = "2 weeks ago",
                corrections = 3
            )
        )
    }

    override suspend fun getDocument(id: String): Document? {
        delay(300)
        return getDocuments().find { it.id == id }
    }

    override suspend fun saveDocument(document: Document): Result<Boolean> {
        delay(500)
        return Result.success(true)
    }

    override suspend fun deleteDocument(id: String): Result<Boolean> {
        delay(300)
        return Result.success(true)
    }
}

@Singleton
class GrammarRepositoryImpl @Inject constructor() : GrammarRepository {
    override suspend fun checkGrammar(text: String): List<Suggestion> {
        // Simulate API call to grammar checking service
        delay(800)
        
        // Dummy suggestions for demonstration
        return listOf(
            Suggestion(
                id = "1",
                type = "error",
                category = "Grammar",
                message = "Subject-verb agreement error",
                original = "The team are",
                replacement = "The team is",
                position = 0,
                length = 12
            ),
            Suggestion(
                id = "2",
                type = "warning",
                category = "Style",
                message = "Consider using active voice",
                original = "was written by",
                replacement = "wrote",
                position = 50,
                length = 14
            ),
            Suggestion(
                id = "3",
                type = "suggestion",
                category = "Clarity",
                message = "More concise alternative available",
                original = "in order to",
                replacement = "to",
                position = 100,
                length = 11
            ),
            Suggestion(
                id = "4",
                type = "error",
                category = "Spelling",
                message = "Possible spelling mistake",
                original = "recieve",
                replacement = "receive",
                position = 150,
                length = 7
            ),
            Suggestion(
                id = "5",
                type = "warning",
                category = "Punctuation",
                message = "Missing comma in compound sentence",
                original = "I went to the store and bought milk",
                replacement = "I went to the store, and bought milk",
                position = 200,
                length = 35
            )
        )
    }

    override suspend fun applySuggestion(documentId: String, suggestion: Suggestion): Result<Boolean> {
        delay(300)
        return Result.success(true)
    }
}

@Singleton
class UserRepositoryImpl @Inject constructor() : UserRepository {
    override suspend fun getUserProfile(): User {
        delay(500)
        return User(
            id = "user123",
            name = "John Doe",
            email = "john.doe@example.com",
            documentCount = 15,
            wordsChecked = "12.5K",
            accuracy = "98%"
        )
    }

    override suspend fun updateProfile(user: User): Result<Boolean> {
        delay(500)
        return Result.success(true)
    }
}