package com.kharagedition.yiglychecker.domain.model

data class Document(
    val id: String = "",
    val title: String = "",
    val content: String = "",
    val preview: String = "",
    val lastEdited: Long = System.currentTimeMillis(),
    val corrections: Int = 0
) {
    fun getFormattedLastEdited(): String {
        val now = System.currentTimeMillis()
        val diff = now - lastEdited

        return when {
            diff < 60_000 -> "Just now"
            diff < 3600_000 -> "${diff / 60_000}m ago"
            diff < 86400_000 -> "${diff / 3600_000}h ago"
            diff < 604800_000 -> "${diff / 86400_000}d ago"
            diff < 2592000_000 -> "${diff / 604800_000}w ago"
            else -> "${diff / 2592000_000}mo ago"
        }
    }
}

data class Suggestion(
    val id: String,
    val type: String, // "error", "warning", "suggestion"
    val category: String, // "Grammar", "Spelling", "Style", etc.
    val message: String,
    val original: String,
    val replacement: String,
    val position: Int,
    val length: Int
)

data class User(
    val id: String,
    val name: String,
    val email: String,
    val documentCount: Int,
    val wordsChecked: String,
    val accuracy: String,
    val photoUrl: String? = null
)

data class GrammarCheckRequest(
    val text: String,
    val language: String = "en-US"
)

data class GrammarCheckResponse(
    val suggestions: List<Suggestion>,
    val score: Int,
    val wordCount: Int
)

data class ToneOption(
    val id: String,
    val title: String,
    val description: String,
    val icon: String // Can be used for icon identification
)

sealed class ApiResult<out T> {
    data class Success<T>(val data: T) : ApiResult<T>()
    data class Error(val message: String, val code: Int? = null) : ApiResult<Nothing>()
    data object Loading : ApiResult<Nothing>()
}


data class GrammarIssue(
    val position: Int,
    val incorrectWord: String,
    val suggestions: List<String>,
    val reason: String,
    val issueType: IssueType
)

enum class IssueType {
    SPELLING,
    GRAMMAR,
    CAPITALIZATION,
    PUNCTUATION,
    WORD_CHOICE;

    companion object {
        fun fromReason(reason: String): IssueType {
            return when {
                reason.contains("uppercase", ignoreCase = true) ||
                        reason.contains("capitalize", ignoreCase = true) -> CAPITALIZATION

                reason.contains("spelling", ignoreCase = true) -> SPELLING
                reason.contains("punctuation", ignoreCase = true) -> PUNCTUATION
                reason.contains("grammar", ignoreCase = true) -> GRAMMAR
                reason.contains("word choice", ignoreCase = true) -> WORD_CHOICE
                else -> GRAMMAR
            }
        }
    }
}