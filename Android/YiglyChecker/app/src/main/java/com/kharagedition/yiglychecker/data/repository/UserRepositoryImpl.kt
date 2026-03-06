package com.kharagedition.yiglychecker.data.repository

import com.google.firebase.auth.FirebaseAuth
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.dto.Quota as QuotaDto
import com.kharagedition.yiglychecker.domain.model.QuotaTier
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

    override suspend fun getUserQuota(): UserQuota {
        return try {
            val response = api.getUserQuota()
            if (response.isSuccessful && response.body()?.success == true) {
                val quotaDto = response.body()?.data?.quota
                mapToUserQuota(quotaDto)
            } else {
                UserQuota()
            }
        } catch (e: Exception) {
            UserQuota()
        }
    }

    /**
     * Maps the QuotaDto to UserQuota domain model.
     * Handles both new token-based format and provides defaults for missing fields.
     */
    private fun mapToUserQuota(dto: QuotaDto?): UserQuota {
        if (dto == null) return UserQuota()

        val tier = QuotaTier.fromString(dto.tier)
        val dailyLimit = dto.limits?.dailyTokens ?: 0
        val usedTotal = dto.used?.totalTokens ?: 0
        val remainingDaily = dto.remaining?.dailyTokens
            ?: (dailyLimit - usedTotal).coerceAtLeast(0)

        return UserQuota(
            tier = tier,
            usedTokens = usedTotal,
            limitTokens = dailyLimit,
            remainingTokens = remainingDaily,
            resetAt = dto.resetAt,
            isExceeded = dto.isExceeded,
            // Legacy fields - set default values
            used = 0,
            limit = 0,
            remaining = 0,
            period = "daily"
        )
    }
}
