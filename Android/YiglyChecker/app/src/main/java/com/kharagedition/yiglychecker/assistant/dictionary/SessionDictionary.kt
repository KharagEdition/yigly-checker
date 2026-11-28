package com.kharagedition.yiglychecker.assistant.dictionary

import com.kharagedition.yiglychecker.assistant.ReviewIssue

/**
 * What a [com.kharagedition.yiglychecker.assistant.CheckSession] needs from the personal dictionary:
 * the words, the filter, the card's word, adding one, and the device-only dismissal counter.
 * [com.kharagedition.yiglychecker.data.dictionary.PersonalDictionary] is the real one; tests use fakes.
 */
interface SessionDictionary {
    /** The words on this device now (the synced copy plus edits not sent yet). */
    fun words(): List<String>

    /** A check is about to run: refresh the copy in the background when it is old. Never blocks. */
    fun beforeCheck() {}

    /** The words of [words] in [text] to send with an AI check (at most [MAX_WORDS_PER_CHECK]). */
    suspend fun wordsInText(text: String, words: List<String>): List<String>

    /** [issues] without those that change or remove a dictionary word. */
    suspend fun filter(text: String, issues: List<ReviewIssue>, words: List<String>): List<ReviewIssue>

    /** The word a card on [span] would add, or null when the span is not one valid entry. */
    suspend fun wordFromSpan(span: String): String?

    /** Adds [word]. True when it is in the dictionary afterwards (added, or already there). */
    suspend fun add(word: String): Boolean

    suspend fun remove(word: String)

    /** A card on [word] was dismissed (or reported wrong) in the field [textKey]. Device only. */
    suspend fun noteDismissal(word: String, textKey: String)

    suspend fun shouldOffer(word: String): Boolean

    /** Records the answer in the counter only; adding the word is [add]'s job. */
    suspend fun answerOffer(word: String, answer: OfferAnswer)

    companion object {
        /** Dictionary words sent with one check (plan §3.5). */
        const val MAX_WORDS_PER_CHECK = 200
    }
}
