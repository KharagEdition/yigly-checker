package com.kharagedition.yiglychecker.data.repository

import com.kharagedition.yiglychecker.domain.model.Document
import com.kharagedition.yiglychecker.domain.repository.DocumentRepository
import jakarta.inject.Inject
import jakarta.inject.Singleton
import kotlinx.coroutines.delay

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