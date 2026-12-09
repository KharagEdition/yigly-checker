package com.kharagedition.yiglychecker.assistant

import com.kharagedition.yiglychecker.assistant.dictionary.OfferAnswer
import com.kharagedition.yiglychecker.assistant.dictionary.SessionDictionary

/** An empty personal dictionary that changes nothing, for tests that are not about it. */
class FakeDictionary : SessionDictionary {
    override fun words(): List<String> = emptyList()
    override suspend fun wordsInText(text: String, words: List<String>): List<String> = emptyList()
    override suspend fun filter(text: String, issues: List<ReviewIssue>, words: List<String>): List<ReviewIssue> = issues
    override suspend fun wordFromSpan(span: String): String? = null
    override suspend fun add(word: String): Boolean = false
    override suspend fun remove(word: String) = Unit
    override suspend fun noteDismissal(word: String, textKey: String) = Unit
    override suspend fun shouldOffer(word: String): Boolean = false
    override suspend fun answerOffer(word: String, answer: OfferAnswer) = Unit
}
