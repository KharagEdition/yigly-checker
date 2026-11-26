package com.kharagedition.yiglychecker.data.dictionary

import com.kharagedition.yiglychecker.data.remote.YiglyCheckerApi
import com.kharagedition.yiglychecker.data.remote.dto.ApiResponse
import com.kharagedition.yiglychecker.data.remote.dto.DictionaryResponse
import com.kharagedition.yiglychecker.data.remote.dto.DictionaryUpdateRequest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import retrofit2.Response

sealed interface RemoteResult {
    data class Ok(val data: DictionaryResponse) : RemoteResult

    /**
     * The call failed. [retry]: worth sending again later (offline, server error, signed out); false
     * when the server refused the request itself (400), which sending again would not change.
     */
    data class Failed(val retry: Boolean) : RemoteResult
}

/** `GET` / `POST /v1/user/dictionary`. */
interface DictionaryRemote {
    suspend fun get(): RemoteResult
    suspend fun update(add: List<String>, remove: List<String>): RemoteResult
}

/** [DictionaryRemote] through the app's signed-in Retrofit client. Nothing is logged. */
class ApiDictionaryRemote(private val api: () -> YiglyCheckerApi) : DictionaryRemote {
    override suspend fun get(): RemoteResult = call { api().getDictionary() }

    override suspend fun update(add: List<String>, remove: List<String>): RemoteResult = call {
        api().updateDictionary(DictionaryUpdateRequest(add = add.takeIf { it.isNotEmpty() }, remove = remove.takeIf { it.isNotEmpty() }))
    }

    private suspend fun call(request: suspend () -> Response<ApiResponse<DictionaryResponse>>): RemoteResult =
        withContext(Dispatchers.IO) {
            try {
                val response = request()
                val data = response.body()?.data
                when {
                    response.isSuccessful && response.body()?.success == true && data != null -> RemoteResult.Ok(data)
                    response.code() == 400 -> RemoteResult.Failed(retry = false)
                    else -> RemoteResult.Failed(retry = true)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                RemoteResult.Failed(retry = true)
            }
        }
}
