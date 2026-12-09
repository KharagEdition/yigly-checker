package com.kharagedition.yiglychecker.service.utils

import android.content.Context
import com.google.gson.Gson
import com.kharagedition.yiglychecker.BuildConfig
import com.kharagedition.yiglychecker.data.local.TokenManager
import com.kharagedition.yiglychecker.data.remote.ConnectivityNetworkStatus
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.interceptor.AuthInterceptor
import com.kharagedition.yiglychecker.data.remote.interceptor.HttpLogging
import com.kharagedition.yiglychecker.data.remote.interceptor.RequestIdInterceptor
import com.kharagedition.yiglychecker.data.remote.interceptor.TokenAuthenticator
import com.kharagedition.yiglychecker.data.repository.AssistantRepositoryImpl
import okhttp3.OkHttpClient
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.util.concurrent.TimeUnit

object RepositoryFactory {

    private const val TIMEOUT_SECONDS = 30L

    @Volatile
    private var sharedInstance: AssistantRepositoryImpl? = null

    fun create(context: Context): AssistantRepositoryImpl =
        sharedInstance ?: synchronized(this) {
            sharedInstance ?: createInstance(context).also { sharedInstance = it }
        }

    private fun createInstance(context: Context): AssistantRepositoryImpl {
        val gson = Gson()
        val tokenManager = TokenManager(context)

        val authInterceptor = AuthInterceptor(tokenManager)
        val tokenAuthenticator = TokenAuthenticator(tokenManager, gson)

        val okHttpClient = OkHttpClient.Builder()
            .addInterceptor(authInterceptor)
            .addInterceptor(RequestIdInterceptor())
            .apply { HttpLogging.interceptor(BuildConfig.DEBUG)?.let(::addInterceptor) }
            .authenticator(tokenAuthenticator)
            .connectTimeout(TIMEOUT_SECONDS, TimeUnit.SECONDS)
            .readTimeout(TIMEOUT_SECONDS, TimeUnit.SECONDS)
            .writeTimeout(TIMEOUT_SECONDS, TimeUnit.SECONDS)
            .build()

        val retrofit = Retrofit.Builder()
            .baseUrl(YiglyCheckerApi.BASE_URL)
            .client(okHttpClient)
            .addConverterFactory(GsonConverterFactory.create(gson))
            .build()

        val api = retrofit.create(YiglyCheckerApi::class.java)
        return AssistantRepositoryImpl(api, gson, ConnectivityNetworkStatus(context))
    }
}
