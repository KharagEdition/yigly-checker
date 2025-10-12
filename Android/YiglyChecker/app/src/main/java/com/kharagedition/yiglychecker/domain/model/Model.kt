package com.kharagedition.yiglychecker.domain.model

data class Document(
    val id: String,
    val title: String,
    val preview: String,
    val lastEdited: String,
    val corrections: Int,
    val content: String = ""
)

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