package com.kharagedition.yiglychecker.data.repository

import com.google.firebase.auth.FirebaseAuth
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.domain.model.User
import com.kharagedition.yiglychecker.domain.model.UserQuota
import com.kharagedition.yiglychecker.domain.model.UserStats
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class UserRepositoryImpl @Inject constructor(
    private val firebaseAuth: FirebaseAuth,
    private val api: YiglyCheckerApi,
    private val prefs: AppPreferences
) : UserRepository {

    override suspend fun getUserProfile(): User {
        val currentUser = firebaseAuth.currentUser
            ?: throw Exception("User not authenticated")

        val stats = getUserStats()

        return User(
            id = currentUser.uid,
            name = currentUser.displayName ?: "User",
            email = currentUser.email ?: "",
            photoUrl = currentUser.photoUrl?.toString(),
            documentCount = stats.documentCount,
            wordsChecked = stats.formattedWords,
            accuracy = if (stats.totalCorrections > 0) "${minOf(100, stats.totalCorrections)}+" else "0"
        )
    }

    override suspend fun getUserStats(): UserStats {
        return try {
            val response = api.getUserStats()
            if (response.isSuccessful && response.body()?.success == true) {
                val dto = response.body()!!.data.stats
                val stats = UserStats(
                    documentCount = dto.documentCount,
                    totalWords = dto.totalWords,
                    totalCorrections = dto.totalCorrections
                )
                prefs.cachedUserStats = stats
                stats
            } else {
                prefs.cachedUserStats ?: UserStats()
            }
        } catch (e: Exception) {
            prefs.cachedUserStats ?: UserStats()
        }
    }

    /** The plan and word usage. On failure, the last known quota, so a network blip does not reset the plan. */
    override suspend fun getUserQuota(): UserQuota {
        return try {
            val response = api.getUserQuota()
            val dto = response.body()?.data?.quota
            if (response.isSuccessful && response.body()?.success == true && dto != null) {
                dto.toUserQuota()
            } else {
                prefs.cachedQuota ?: UserQuota()
            }
        } catch (e: Exception) {
            prefs.cachedQuota ?: UserQuota()
        }
    }
}
