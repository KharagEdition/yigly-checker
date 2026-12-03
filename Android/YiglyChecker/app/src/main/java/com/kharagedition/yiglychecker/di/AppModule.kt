package com.kharagedition.yiglychecker.di

import android.content.Context
import com.kharagedition.yiglychecker.assistant.dictionary.SessionDictionary
import com.kharagedition.yiglychecker.assistant.RulesUploadSink
import com.kharagedition.yiglychecker.assistant.rules.InstantCheck
import com.kharagedition.yiglychecker.service.utils.RulesUploads
import com.kharagedition.yiglychecker.data.dictionary.PersonalDictionary
import com.kharagedition.yiglychecker.assistant.rules.DeviceRules
import com.kharagedition.yiglychecker.data.repository.AssistantRepository
import com.google.firebase.auth.FirebaseAuth
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.OverlayPreferences
import com.kharagedition.yiglychecker.data.local.TokenManager
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.interceptor.AuthInterceptor
import com.kharagedition.yiglychecker.data.remote.interceptor.TokenAuthenticator
import com.kharagedition.yiglychecker.data.repository.AuthRepository
import com.kharagedition.yiglychecker.data.repository.AuthRepositoryImpl
import com.kharagedition.yiglychecker.data.repository.DocumentRepository
import com.kharagedition.yiglychecker.data.repository.DocumentRepositoryImpl
import com.kharagedition.yiglychecker.data.repository.ProfileRepository
import com.kharagedition.yiglychecker.data.repository.ProfileRepositoryImpl
import com.kharagedition.yiglychecker.data.repository.UserRepository
import com.kharagedition.yiglychecker.data.repository.UserRepositoryImpl
import com.google.gson.Gson
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object AppModule {

    @Provides
    @Singleton
    fun provideFirebaseAuth(): FirebaseAuth {
        return FirebaseAuth.getInstance()
    }

    @Provides
    @Singleton
    fun provideTokenManager(
        @ApplicationContext context: Context
    ): TokenManager {
        return TokenManager(context)
    }

    @Provides
    @Singleton
    fun provideAppPreferences(
        @ApplicationContext context: Context,
        gson: Gson
    ): AppPreferences {
        return AppPreferences(context, gson)
    }

    /**
     * The grammar rules on this device, English (Harper) and Tibetan (QuickJS), shared by the whole
     * process; the server's quick check for English while Harper cannot run on this phone.
     */
    @Provides
    @Singleton
    fun provideInstantCheck(
        @ApplicationContext context: Context,
        repository: AssistantRepository
    ): InstantCheck {
        return DeviceRules.forSession(context, repository)
    }

    /** The rules-results upload, the same instance the keyboard and the floating assistant use. */
    @Provides
    @Singleton
    fun provideRulesUploadSink(
        @ApplicationContext context: Context
    ): RulesUploadSink {
        return RulesUploads.shared(context)
    }

    /** The personal dictionary, the same instance the keyboard and the floating assistant use. */
    @Provides
    @Singleton
    fun providePersonalDictionary(
        @ApplicationContext context: Context
    ): PersonalDictionary {
        return PersonalDictionary.shared(context)
    }

    @Provides
    @Singleton
    fun provideSessionDictionary(dictionary: PersonalDictionary): SessionDictionary = dictionary

    @Provides
    @Singleton
    fun provideOverlayPreferences(
        @ApplicationContext context: Context
    ): OverlayPreferences {
        return OverlayPreferences(context)
    }

    @Provides
    @Singleton
    fun provideAuthInterceptor(
        tokenManager: TokenManager
    ): AuthInterceptor {
        return AuthInterceptor(tokenManager)
    }

    @Provides
    @Singleton
    fun provideTokenAuthenticator(
        tokenManager: TokenManager,
        gson: Gson
    ): TokenAuthenticator {
        return TokenAuthenticator(tokenManager, gson)
    }

    @Provides
    @Singleton
    fun provideAuthRepository(
        firebaseAuth: FirebaseAuth,
        api: YiglyCheckerApi,
        tokenManager: TokenManager
    ): AuthRepository {
        return AuthRepositoryImpl(firebaseAuth, api, tokenManager)
    }

    @Provides
    @Singleton
    fun provideUserRepository(
        firebaseAuth: FirebaseAuth,
        api: YiglyCheckerApi,
        prefs: AppPreferences
    ): UserRepository {
        return UserRepositoryImpl(firebaseAuth, api, prefs)
    }

    @Provides
    @Singleton
    fun provideDocumentRepository(
        api: YiglyCheckerApi,
        prefs: AppPreferences
    ): DocumentRepository {
        return DocumentRepositoryImpl(api, prefs)
    }

    @Provides
    @Singleton
    fun provideProfileRepository(
        api: YiglyCheckerApi,
        prefs: AppPreferences,
        overlayPreferences: OverlayPreferences
    ): ProfileRepository {
        return ProfileRepositoryImpl(api, prefs, overlayPreferences)
    }
}
