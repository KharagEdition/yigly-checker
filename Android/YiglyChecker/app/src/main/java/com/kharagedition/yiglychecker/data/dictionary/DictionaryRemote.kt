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
     * when the server refused the request itself (400, or 422 for a body it does not accept), which
     * sending again would not change. Anything else (404 from a server without the dictionary yet,
     * 429, 5xx) is tried again, so queued words are never lost.
     */
    data class Failed(val retry: Boolean) : RemoteResult
}

/**
 * `GET` / `POST /v1/user/dictionary`. [since]: the version of the device's copy, so the answer may
 * carry only the changes since then; null asks for the whole list.
 */
interface DictionaryRemote {
    suspend fun get(since: Long?): RemoteResult
    suspend fun update(add: List<String>, remove: List<String>, since: Long?): RemoteResult
}

/** [DictionaryRemote] through the app's signed-in Retrofit client. Nothing is logged. */
class ApiDictionaryRemote(private val api: () -> YiglyCheckerApi) : DictionaryRemote {
    override suspend fun get(since: Long?): RemoteResult = call { api().getDictionary(since) }

    override suspend fun update(add: List<String>, remove: List<String>, since: Long?): RemoteResult = call {
        api().updateDictionary(
            DictionaryUpdateRequest(add = add.takeIf { it.isNotEmpty() }, remove = remove.takeIf { it.isNotEmpty() }, since = since)
        )
    }

    private suspend fun call(request: suspend () -> Response<ApiResponse<DictionaryResponse>>): RemoteResult =
        withContext(Dispatchers.IO) {
            try {
                val response = request()
                val data = response.body()?.data
                when {
                    response.isSuccessful && response.body()?.success == true && data != null -> RemoteResult.Ok(data)
                    response.code() == 400 || response.code() == 422 -> RemoteResult.Failed(retry = false)
                    else -> RemoteResult.Failed(retry = true)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                RemoteResult.Failed(retry = true)
            }
        }
}
