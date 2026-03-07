package com.kharagedition.yiglychecker.data.remote

import com.google.gson.Gson
import com.google.gson.JsonObject
import com.kharagedition.yiglychecker.data.remote.dto.ContentMeta
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import okhttp3.ResponseBody
import java.io.BufferedReader
import java.io.InputStreamReader
import java.nio.charset.StandardCharsets

/**
 * Sealed class representing SSE (Server-Sent Events) events for content generation.
 */
sealed class SseEvent {
    /** Emitted when the generation session starts */
    data class Start(val sessionId: String) : SseEvent()

    /** Emitted for each chunk of generated content */
    data class Chunk(val text: String) : SseEvent()

    /** Emitted when generation is complete with full text and metadata */
    data class Done(val fullText: String, val meta: ContentMeta?) : SseEvent()

    /** Emitted when an error occurs during generation */
    data class Error(val message: String) : SseEvent()
}

/**
 * Extension function to convert a ResponseBody to a Flow of SseEvent.
 * Parses SSE format (event: and data: lines) and emits appropriate events.
 *
 * Backend SSE format:
 * event: start
 * data: {"sessionId":"..."}
 *
 * event: chunk
 * data: {"text":"..."}
 *
 * event: done
 * data: {"fullText":"...","meta":{...}}
 *
 * event: error
 * data: {"message":"..."}
 */
fun ResponseBody.toSseFlow(gson: Gson): Flow<SseEvent> = flow {
    val reader = BufferedReader(InputStreamReader(byteStream(), StandardCharsets.UTF_8))
    try {
        var currentEvent: String? = null
        var currentData: StringBuilder? = null

        var line: String?
        while (reader.readLine().also { line = it } != null) {
            when {
                line?.startsWith("event: ") == true -> {
                    currentEvent = line.substring(7).trim()
                }
                line?.startsWith("data: ") == true -> {
                    val dataContent = line.substring(6).trim()
                    if (currentData == null) {
                        currentData = StringBuilder()
                    }
                    currentData.append(dataContent)
                }
                line?.isEmpty() == true && currentData != null -> {
                    // Empty line signals end of an event - parse and emit
                    val eventData = currentData.toString()
                    parseSseEvent(eventData, currentEvent, gson)?.let { emit(it) }
                    currentEvent = null
                    currentData = null
                }
            }
        }
    } catch (e: Exception) {
        emit(SseEvent.Error(e.localizedMessage ?: "Stream parsing error"))
    } finally {
        try {
            reader.close()
        } catch (_: Exception) {
            // Ignore close errors
        }
    }
}

/**
 * Parses a single SSE event payload and returns the appropriate SseEvent.
 */
private fun parseSseEvent(data: String, eventType: String?, gson: Gson): SseEvent? {
    return try {
        val jsonElement = gson.fromJson(data, JsonObject::class.java)
        when (eventType) {
            "start" -> SseEvent.Start(
                sessionId = jsonElement.get("sessionId")?.asString ?: ""
            )
            "chunk" -> SseEvent.Chunk(
                text = jsonElement.get("text")?.asString ?: ""
            )
            "done" -> {
                val fullText = jsonElement.get("fullText")?.asString ?: ""
                val metaJson = jsonElement.get("meta")
                val meta = if (metaJson != null && metaJson.isJsonObject) {
                    gson.fromJson(metaJson, ContentMeta::class.java)
                } else null
                SseEvent.Done(fullText, meta)
            }
            "error" -> SseEvent.Error(
                message = jsonElement.get("message")?.asString ?: "Unknown error"
            )
            else -> null // Ignore unknown event types
        }
    } catch (e: Exception) {
        SseEvent.Error("Failed to parse event: ${e.message}")
    }
}
