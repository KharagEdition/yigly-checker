package com.kharagedition.yiglychecker.data.repository

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.kharagedition.yiglychecker.domain.model.User
import kotlinx.coroutines.tasks.await
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class UserRepositoryImpl @Inject constructor(
    private val firebaseAuth: FirebaseAuth,
    private val firestore: FirebaseFirestore
) : UserRepository {

    override suspend fun getUserProfile(): User {
        val currentUser = firebaseAuth.currentUser
            ?: throw Exception("User not authenticated")

        return try {
            // Fetch user stats from Firestore
            val document = firestore.collection("users")
                .document(currentUser.uid)
                .get()
                .await()

            if (document.exists()) {
                User(
                    id = currentUser.uid,
                    name = currentUser.displayName ?: "User",
                    email = currentUser.email ?: "",
                    photoUrl = currentUser.photoUrl?.toString(),
                    documentCount = document.getLong("documentCount")?.toInt() ?: 0,
                    wordsChecked = formatWordsChecked(document.getLong("wordsChecked")?.toInt() ?: 0),
                    accuracy = "${document.getLong("accuracy")?.toInt() ?: 0}%"
                )
            } else {
                // Create default user profile in Firestore
                val defaultUser = User(
                    id = currentUser.uid,
                    name = currentUser.displayName ?: "User",
                    email = currentUser.email ?: "",
                    photoUrl = currentUser.photoUrl?.toString(),
                    documentCount = 0,
                    wordsChecked = "0",
                    accuracy = "0%"
                )

                saveUserProfile(defaultUser)
                defaultUser
            }
        } catch (e: Exception) {
            // Return default values if fetch fails
            User(
                id = currentUser.uid,
                name = currentUser.displayName ?: "User",
                email = currentUser.email ?: "",
                photoUrl = currentUser.photoUrl?.toString(),
                documentCount = 0,
                wordsChecked = "0",
                accuracy = "0%"
            )
        }
    }

    override suspend fun updateProfile(user: User): Result<Boolean> {
        TODO("Not yet implemented")
    }

    override suspend fun saveUserProfile(user: User): Result<Boolean> {
        val currentUser = firebaseAuth.currentUser
            ?: throw Exception("User not authenticated")

        val userData = hashMapOf(
            "name" to user.name,
            "email" to user.email,
            "photoUrl" to user.photoUrl,
            "documentCount" to user.documentCount,
            "wordsChecked" to parseWordsChecked(user.wordsChecked),
            "accuracy" to parseAccuracy(user.accuracy),
            "updatedAt" to com.google.firebase.Timestamp.now()
        )

        firestore.collection("users")
            .document(currentUser.uid)
            .set(userData)
            .await()
        return Result.success(true)
    }

    override suspend fun updateUserStats(documentCount: Int, wordsChecked: Int, accuracy: Int): Result<Boolean> {
        val currentUser = firebaseAuth.currentUser
            ?: throw Exception("User not authenticated")

        val updates = hashMapOf<String, Any>(
            "documentCount" to documentCount,
            "wordsChecked" to wordsChecked,
            "accuracy" to accuracy,
            "updatedAt" to com.google.firebase.Timestamp.now()
        )

        firestore.collection("users")
            .document(currentUser.uid)
            .update(updates)
            .await()
        return Result.success(true)
    }

    private fun formatWordsChecked(words: Int): String {
        return when {
            words >= 1000000 -> "${words / 1000000}M"
            words >= 1000 -> "${words / 1000}K"
            else -> words.toString()
        }
    }

    private fun parseWordsChecked(formatted: String): Int {
        return when {
            formatted.endsWith("M") -> formatted.dropLast(1).toFloatOrNull()?.times(1000000)?.toInt() ?: 0
            formatted.endsWith("K") -> formatted.dropLast(1).toFloatOrNull()?.times(1000)?.toInt() ?: 0
            else -> formatted.toIntOrNull() ?: 0
        }
    }

    private fun parseAccuracy(formatted: String): Int {
        return formatted.dropLast(1).toIntOrNull() ?: 0
    }
}