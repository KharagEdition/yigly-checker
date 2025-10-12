package com.kharagedition.yiglychecker.data.repository

import com.kharagedition.yiglychecker.domain.model.User
import com.kharagedition.yiglychecker.domain.repository.UserRepository
import jakarta.inject.Inject
import jakarta.inject.Singleton
import kotlinx.coroutines.delay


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