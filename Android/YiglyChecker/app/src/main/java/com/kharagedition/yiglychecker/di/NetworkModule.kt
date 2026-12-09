package com.kharagedition.yiglychecker.di

import android.content.Context
import com.google.gson.Gson
import com.kharagedition.yiglychecker.BuildConfig
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.TokenManager
import com.kharagedition.yiglychecker.data.remote.ConnectivityNetworkStatus
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.interceptor.AuthInterceptor
import com.kharagedition.yiglychecker.data.remote.interceptor.HttpLogging
import com.kharagedition.yiglychecker.data.remote.interceptor.RequestIdInterceptor
import com.kharagedition.yiglychecker.data.remote.interceptor.TokenAuthenticator
import com.kharagedition.yiglychecker.data.repository.AssistantRepository
import com.kharagedition.yiglychecker.data.repository.AssistantRepositoryImpl
import com.kharagedition.yiglychecker.data.repository.PlanLimitedAssistantRepository
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import okhttp3.OkHttpClient
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.util.concurrent.TimeUnit
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object NetworkModule {

    @Provides
    @Singleton
    fun provideGson(): Gson {
        return Gson()
    }

    @Provides
    @Singleton
    fun provideOkHttpClient(
        authInterceptor: AuthInterceptor,
        tokenAuthenticator: TokenAuthenticator
    ): OkHttpClient {
        return OkHttpClient.Builder()
            .addInterceptor(authInterceptor)
            .addInterceptor(RequestIdInterceptor())
            .apply { HttpLogging.interceptor(BuildConfig.DEBUG)?.let(::addInterceptor) }
            .authenticator(tokenAuthenticator)
            .connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build()
    }

    @Provides
    @Singleton
    fun provideRetrofit(okHttpClient: OkHttpClient): Retrofit {
        return Retrofit.Builder()
            .baseUrl(YiglyCheckerApi.BASE_URL)
            .client(okHttpClient)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
    }

    @Provides
    @Singleton
    fun provideYiglyCheckerApi(retrofit: Retrofit): YiglyCheckerApi {
        return retrofit.create(YiglyCheckerApi::class.java)
    }

    @Provides
    @Singleton
    fun provideAssistantRepository(
        api: YiglyCheckerApi,
        gson: Gson,
        appPreferences: AppPreferences,
        @ApplicationContext context: Context
    ): AssistantRepository {
        // Text longer than the plan's characters-per-request is refused before it is sent, and so are
        // Rewrite/Tone, Translate and Write once their daily words are used up.
        return PlanLimitedAssistantRepository(
            AssistantRepositoryImpl(api, gson, ConnectivityNetworkStatus(context)),
            onExtrasUsedUp = { refusal -> appPreferences.cachedQuota?.let { appPreferences.cachedQuota = it.withExtrasUsedUp(refusal) } }
        ) { appPreferences.cachedQuota }
    }
}
