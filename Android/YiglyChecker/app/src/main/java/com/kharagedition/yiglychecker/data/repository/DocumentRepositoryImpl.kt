package com.kharagedition.yiglychecker.data.repository

import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.dto.CreateDocumentRequest
import com.kharagedition.yiglychecker.data.remote.dto.DocumentDto
import com.kharagedition.yiglychecker.data.remote.dto.IncrementCorrectionsRequest
import com.kharagedition.yiglychecker.data.remote.dto.UpdateDocumentRequest
import com.kharagedition.yiglychecker.domain.model.Document
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DocumentRepositoryImpl @Inject constructor(
    private val api: YiglyCheckerApi,
    private val prefs: AppPreferences
) : DocumentRepository {

    // ─── Flow backed by a single API fetch ────────────────────────────────────

    override fun getDocumentsFlow(): Flow<List<Document>> = flow {
        // Emit cached documents immediately for instant display
        prefs.cachedDocuments?.let { emit(it) }

        // Fetch fresh data from API and emit updated list
        val fresh = fetchDocumentsFromApi()
        if (fresh != null) {
            prefs.cachedDocuments = fresh
            emit(fresh)
        }
    }

    // ─── One-shot fetch ───────────────────────────────────────────────────────

    /**
     * The documents from the server, or the cached list when the server cannot be reached. Throws
     * when there is neither (for example a reload right after a save cleared the cache), so a caller
     * can keep what it shows instead of an empty list.
     */
    override suspend fun getDocuments(): List<Document> {
        val fresh = fetchDocumentsFromApi()
        if (fresh != null) {
            prefs.cachedDocuments = fresh
            return fresh
        }
        return prefs.cachedDocuments ?: throw java.io.IOException("Could not load documents")
    }

    override suspend fun getDocument(id: String): Document? {
        return try {
            val response = api.getDocument(id)
            if (response.isSuccessful && response.body()?.success == true) {
                response.body()?.data?.document?.toDomain()
            } else null
        } catch (e: Exception) {
            null
        }
    }

    // ─── Write operations ─────────────────────────────────────────────────────

    override suspend fun saveDocument(document: Document): Result<String> {
        return try {
            if (document.id.isEmpty()) {
                // Create new document
                val response = api.createDocument(CreateDocumentRequest.of(document.title, document.content))
                if (response.isSuccessful && response.body()?.success == true) {
                    prefs.cachedDocuments = null // Invalidate cache — list will refresh on next load
                    Result.success(response.body()?.data?.document?.id.orEmpty())
                } else {
                    Result.failure(Exception("Failed to create document: ${response.code()}"))
                }
            } else {
                // Update existing document
                val response = api.updateDocument(
                    id = document.id,
                    request = UpdateDocumentRequest.of(document.title, document.content)
                )
                if (response.isSuccessful) {
                    prefs.cachedDocuments = null // Invalidate cache
                    Result.success(document.id)
                } else {
                    Result.failure(Exception("Failed to update document: ${response.code()}"))
                }
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    override suspend fun updateDocument(document: Document): Result<Boolean> {
        return try {
            val response = api.updateDocument(
                id = document.id,
                request = UpdateDocumentRequest.of(document.title, document.content)
            )
            if (response.isSuccessful) {
                prefs.cachedDocuments = null // Invalidate cache
                Result.success(true)
            } else {
                Result.failure(Exception("Failed to update document: ${response.code()}"))
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    override suspend fun deleteDocument(id: String): Result<Boolean> {
        return try {
            val response = api.deleteDocument(id)
            if (response.isSuccessful) {
                // Remove from local cache immediately for optimistic UX
                prefs.cachedDocuments = prefs.cachedDocuments?.filter { it.id != id }
                Result.success(true)
            } else {
                Result.failure(Exception("Failed to delete document: ${response.code()}"))
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    override suspend fun incrementCorrections(id: String, count: Int): Result<Boolean> {
        return try {
            val response = api.incrementCorrections(id, IncrementCorrectionsRequest(count))
            if (response.isSuccessful) {
                prefs.cachedDocuments = null // Invalidate cache so corrections count refreshes
                Result.success(true)
            } else {
                Result.failure(Exception("Failed to increment corrections: ${response.code()}"))
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    // ─── No-op: no real-time listeners in REST-based implementation ───────────

    override fun clearListeners() = Unit

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private suspend fun fetchDocumentsFromApi(): List<Document>? {
        return try {
            val response = api.getDocuments()
            if (response.isSuccessful && response.body()?.success == true) {
                response.body()?.data?.documents?.map { it.toDomain() }
            } else null
        } catch (e: Exception) {
            null
        }
    }

    private fun DocumentDto.toDomain(): Document = Document(
        id = id,
        title = title,
        content = content,
        preview = preview,
        lastEdited = lastEdited,
        corrections = corrections
    )
}
