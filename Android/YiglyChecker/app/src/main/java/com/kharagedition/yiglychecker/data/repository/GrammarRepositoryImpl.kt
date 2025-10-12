package com.kharagedition.yiglychecker.data.repository

import com.kharagedition.yiglychecker.domain.model.Suggestion
import com.kharagedition.yiglychecker.domain.repository.GrammarRepository
import jakarta.inject.Inject
import jakarta.inject.Singleton
import kotlinx.coroutines.delay

@Singleton
class GrammarRepositoryImpl @Inject constructor() : GrammarRepository {
    override suspend fun checkGrammar(text: String): List<Suggestion> {
        // Simulate API call to grammar checking service
        delay(800)

        // Dummy suggestions for demonstration
        return listOf(
            Suggestion(
                id = "1",
                type = "error",
                category = "Grammar",
                message = "Subject-verb agreement error",
                original = "The team are",
                replacement = "The team is",
                position = 0,
                length = 12
            ),
            Suggestion(
                id = "2",
                type = "warning",
                category = "Style",
                message = "Consider using active voice",
                original = "was written by",
                replacement = "wrote",
                position = 50,
                length = 14
            ),
            Suggestion(
                id = "3",
                type = "suggestion",
                category = "Clarity",
                message = "More concise alternative available",
                original = "in order to",
                replacement = "to",
                position = 100,
                length = 11
            ),
            Suggestion(
                id = "4",
                type = "error",
                category = "Spelling",
                message = "Possible spelling mistake",
                original = "recieve",
                replacement = "receive",
                position = 150,
                length = 7
            ),
            Suggestion(
                id = "5",
                type = "warning",
                category = "Punctuation",
                message = "Missing comma in compound sentence",
                original = "I went to the store and bought milk",
                replacement = "I went to the store, and bought milk",
                position = 200,
                length = 35
            )
        )
    }

    override suspend fun applySuggestion(documentId: String, suggestion: Suggestion): Result<Boolean> {
        delay(300)
        return Result.success(true)
    }
}
