package com.kharagedition.yiglychecker.service.utils

import android.content.Context
import com.google.gson.Gson
import com.kharagedition.yiglychecker.BuildConfig
import com.kharagedition.yiglychecker.data.local.TokenManager
import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.interceptor.AuthInterceptor
import com.kharagedition.yiglychecker.data.remote.interceptor.HttpLogging
import com.kharagedition.yiglychecker.data.remote.interceptor.RequestIdInterceptor
import com.kharagedition.yiglychecker.data.remote.interceptor.TokenAuthenticator
import com.kharagedition.yiglychecker.data.repository.AssistantRepositoryImpl
import com.kharagedition.yiglychecker.data.repository.toUserQuota
import okhttp3.OkHttpClient
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.util.concurrent.TimeUnit

object RepositoryFactory {

    private const val TIMEOUT_SECONDS = 30L

    @Volatile
    private var sharedInstance: AssistantRepositoryImpl? = null

    @Volatile
    private var sharedApi: YiglyCheckerApi? = null

    /** The signed-in API client the keyboard and the floating assistant share. */
    fun api(context: Context): YiglyCheckerApi {
        create(context)
        return sharedApi!!
    }

    /** `GET /v1/user/quota`, or null when it fails (the caller keeps its cached plan). */
    suspend fun fetchQuota(context: Context): com.kharagedition.yiglychecker.domain.model.UserQuota? = try {
        val response = api(context).getUserQuota()
        val dto = response.body()?.data?.quota
        if (response.isSuccessful && response.body()?.success == true && dto != null) dto.toUserQuota() else null
    } catch (e: kotlinx.coroutines.CancellationException) {
        throw e
    } catch (_: Exception) {
        null
    }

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
        sharedApi = api
        return AssistantRepositoryImpl(api, gson)
    }
}
