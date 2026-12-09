package com.kharagedition.yiglychecker.assistant

import com.google.common.truth.Truth.assertThat
import com.kharagedition.yiglychecker.data.repository.LanguageRepository
import org.junit.Test

class LanguageRepositoryTest {

    @Test
    fun `offers nepali and many more`() {
        assertThat(LanguageRepository.getLanguageByCode("nepali")?.nativeName).isEqualTo("नेपाली")
        assertThat(LanguageRepository.getSupportedLanguages().size).isAtLeast(80)
    }

    @Test
    fun `codes are unique`() {
        val codes = LanguageRepository.getSupportedLanguages().map { it.code }
        assertThat(codes).containsNoDuplicates()
    }

    @Test
    fun `search matches english and native names`() {
        assertThat(LanguageRepository.search("nep").map { it.code }).contains("nepali")
        assertThat(LanguageRepository.search("བོད").map { it.code }).contains("tibetan")
        assertThat(LanguageRepository.search("zzzz")).isEmpty()
    }

    @Test
    fun `suggested languages come first and all exist`() {
        val suggested = LanguageRepository.getSuggestedLanguages()
        assertThat(suggested.first().code).isEqualTo("english")
        assertThat(suggested.map { it.code }).contains("nepali")
    }
}
