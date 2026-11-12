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
) {
    companion object {
        /** What the website calls a document without a title. */
        const val UNTITLED = "Untitled document"
        const val MAX_TITLE = 200

        /**
         * The server needs a title (1..200 characters after trimming) and answers 422 without one,
         * so a new draft with no title is saved as "Untitled document", like on the website.
         */
        fun of(title: String, content: String) =
            CreateDocumentRequest(title = title.trim().take(MAX_TITLE).ifEmpty { UNTITLED }, content = content)
    }
}

data class UpdateDocumentRequest(
    @SerializedName("title")   val title: String? = null,
    @SerializedName("content") val content: String? = null
) {
    companion object {
        /** A blank title is left out (the server refuses an empty one), so the saved title is kept. */
        fun of(title: String, content: String) =
            UpdateDocumentRequest(title = title.trim().take(CreateDocumentRequest.MAX_TITLE).ifEmpty { null }, content = content)
    }
}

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
