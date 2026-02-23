package com.kharagedition.yiglychecker.data.remote.dto

import com.google.gson.annotations.SerializedName

// ─── Document DTOs ─────────────────────────────────────────────────────────────

data class DocumentDto(
    @SerializedName("id")          val id: String = "",
    @SerializedName("title")       val title: String = "",
    @SerializedName("content")     val content: String = "",
    @SerializedName("preview")     val preview: String = "",
    @SerializedName("lastEdited")  val lastEdited: Long = 0L,
    @SerializedName("corrections") val corrections: Int = 0,
    @SerializedName("userId")      val userId: String = ""
)

data class CreateDocumentRequest(
    @SerializedName("title")   val title: String,
    @SerializedName("content") val content: String
)

data class UpdateDocumentRequest(
    @SerializedName("title")   val title: String? = null,
    @SerializedName("content") val content: String? = null
)

data class IncrementCorrectionsRequest(
    @SerializedName("count") val count: Int = 1
)

// ─── Response wrappers ────────────────────────────────────────────────────────

data class DocumentListData(
    @SerializedName("documents") val documents: List<DocumentDto> = emptyList()
)

data class DocumentData(
    @SerializedName("document") val document: DocumentDto = DocumentDto()
)

data class DocumentListResponse(
    @SerializedName("success") val success: Boolean = false,
    @SerializedName("data")    val data: DocumentListData = DocumentListData()
)

data class DocumentResponse(
    @SerializedName("success") val success: Boolean = false,
    @SerializedName("data")    val data: DocumentData = DocumentData()
)

// ─── User Stats DTOs ──────────────────────────────────────────────────────────

data class UserStatsDto(
    @SerializedName("documentCount")    val documentCount: Int = 0,
    @SerializedName("totalWords")       val totalWords: Int = 0,
    @SerializedName("totalCorrections") val totalCorrections: Int = 0
)

data class UserStatsData(
    @SerializedName("stats") val stats: UserStatsDto = UserStatsDto()
)

data class UserStatsResponse(
    @SerializedName("success") val success: Boolean = false,
    @SerializedName("data")    val data: UserStatsData = UserStatsData()
)
