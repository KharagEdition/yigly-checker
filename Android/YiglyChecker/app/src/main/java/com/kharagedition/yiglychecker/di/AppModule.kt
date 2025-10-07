package com.kharagedition.yiglychecker.di

import com.kharagedition.yiglychecker.data.repository.AuthRepositoryImpl
import com.kharagedition.yiglychecker.data.repository.DocumentRepositoryImpl
import com.kharagedition.yiglychecker.data.repository.GrammarRepositoryImpl
import com.kharagedition.yiglychecker.data.repository.UserRepositoryImpl
import com.kharagedition.yiglychecker.domain.repository.AuthRepository
import com.kharagedition.yiglychecker.domain.repository.DocumentRepository
import com.kharagedition.yiglychecker.domain.repository.GrammarRepository
import com.kharagedition.yiglychecker.domain.repository.UserRepository
import dagger.Binds
import dagger.Module
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
abstract class AppModule {

    @Binds
    @Singleton
    abstract fun bindAuthRepository(
        authRepositoryImpl: AuthRepositoryImpl
    ): AuthRepository

    @Binds
    @Singleton
    abstract fun bindDocumentRepository(
        documentRepositoryImpl: DocumentRepositoryImpl
    ): DocumentRepository

    @Binds
    @Singleton
    abstract fun bindGrammarRepository(
        grammarRepositoryImpl: GrammarRepositoryImpl
    ): GrammarRepository

    @Binds
    @Singleton
    abstract fun bindUserRepository(
        userRepositoryImpl: UserRepositoryImpl
    ): UserRepository
}