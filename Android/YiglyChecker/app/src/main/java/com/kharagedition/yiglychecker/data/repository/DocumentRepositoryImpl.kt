package com.kharagedition.yiglychecker.data.repository

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.Query
import com.kharagedition.yiglychecker.domain.model.Document
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class DocumentRepositoryImpl @Inject constructor(
    private val firebaseAuth: FirebaseAuth,
    private val firestore: FirebaseFirestore
) : DocumentRepository {

    private val activeListeners = mutableListOf<ListenerRegistration>()

    private fun getUserDocumentsCollection() =
        firestore.collection("users")
            .document(firebaseAuth.currentUser?.uid ?: "")
            .collection("documents")

    override fun getDocumentsFlow(): Flow<List<Document>> = callbackFlow {
        val currentUser = firebaseAuth.currentUser
        if (currentUser == null) {
            trySend(emptyList())
            close()
            return@callbackFlow
        }

        val listener = getUserDocumentsCollection()
            .orderBy("lastEdited", Query.Direction.DESCENDING)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    // Handle permission errors gracefully
                    if (error.code == FirebaseFirestoreException.Code.PERMISSION_DENIED) {
                        trySend(emptyList())
                        return@addSnapshotListener
                    }
                    close(error)
                    return@addSnapshotListener
                }

                val documents = snapshot?.documents?.mapNotNull { doc ->
                    try {
                        Document(
                            id = doc.id,
                            title = doc.getString("title") ?: "Untitled",
                            content = doc.getString("content") ?: "",
                            preview = doc.getString("preview") ?: "",
                            lastEdited = doc.getLong("lastEdited") ?: System.currentTimeMillis(),
                            corrections = doc.getLong("corrections")?.toInt() ?: 0
                        )
                    } catch (e: Exception) {
                        null
                    }
                } ?: emptyList()

                trySend(documents)
            }

        // Store the listener so we can remove it later
        activeListeners.add(listener)

        awaitClose {
            listener.remove()
            activeListeners.remove(listener)
        }
    }

    override suspend fun getDocuments(): List<Document> {
        val currentUser = firebaseAuth.currentUser ?: return emptyList()

        return try {
            val snapshot = getUserDocumentsCollection()
                .orderBy("lastEdited", Query.Direction.DESCENDING)
                .get()
                .await()

            snapshot.documents.mapNotNull { doc ->
                try {
                    Document(
                        id = doc.id,
                        title = doc.getString("title") ?: "Untitled",
                        content = doc.getString("content") ?: "",
                        preview = doc.getString("preview") ?: "",
                        lastEdited = doc.getLong("lastEdited") ?: System.currentTimeMillis(),
                        corrections = doc.getLong("corrections")?.toInt() ?: 0
                    )
                } catch (e: Exception) {
                    null
                }
            }
        } catch (e: Exception) {
            emptyList()
        }
    }

    override suspend fun getDocument(id: String): Document? {
        val currentUser = firebaseAuth.currentUser ?: return null

        return try {
            val doc = getUserDocumentsCollection()
                .document(id)
                .get()
                .await()

            if (doc.exists()) {
                Document(
                    id = doc.id,
                    title = doc.getString("title") ?: "Untitled",
                    content = doc.getString("content") ?: "",
                    preview = doc.getString("preview") ?: "",
                    lastEdited = doc.getLong("lastEdited") ?: System.currentTimeMillis(),
                    corrections = doc.getLong("corrections")?.toInt() ?: 0
                )
            } else {
                null
            }
        } catch (e: Exception) {
            null
        }
    }

    override suspend fun saveDocument(document: Document): Result<Boolean> {
        val currentUser = firebaseAuth.currentUser
            ?: return Result.failure(Exception("User not authenticated"))

        return try {
            val preview = document.content.take(100).trim()
            val documentData = hashMapOf(
                "title" to document.title,
                "content" to document.content,
                "preview" to preview,
                "lastEdited" to System.currentTimeMillis(),
                "corrections" to document.corrections,
                "userId" to currentUser.uid
            )

            if (document.id.isEmpty()) {
                // Create new document
                getUserDocumentsCollection()
                    .add(documentData)
                    .await()
            } else {
                // Update existing document
                getUserDocumentsCollection()
                    .document(document.id)
                    .set(documentData)
                    .await()
            }

            Result.success(true)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    override suspend fun deleteDocument(id: String): Result<Boolean> {
        val currentUser = firebaseAuth.currentUser
            ?: return Result.failure(Exception("User not authenticated"))

        return try {
            getUserDocumentsCollection()
                .document(id)
                .delete()
                .await()

            Result.success(true)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    override suspend fun updateDocument(document: Document): Result<Boolean> {
        return saveDocument(document)
    }

    override fun clearListeners() {
        // Remove all active listeners
        activeListeners.forEach { it.remove() }
        activeListeners.clear()
    }
}