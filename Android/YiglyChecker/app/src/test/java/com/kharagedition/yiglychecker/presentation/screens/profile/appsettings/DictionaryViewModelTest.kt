package com.kharagedition.yiglychecker.presentation.screens.profile.appsettings

import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.dictionary.BundleDictionaryEngine
import com.kharagedition.yiglychecker.assistant.rules.TibetanRules
import com.kharagedition.yiglychecker.data.dictionary.FakeDictionaryServer
import com.kharagedition.yiglychecker.data.dictionary.MemoryDictionaryStore
import com.kharagedition.yiglychecker.data.dictionary.PersonalDictionary
import com.kharagedition.yiglychecker.data.local.TokenManager
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** "Your dictionary" in App settings: add by typing (with the reason when refused), search, remove. */
@OptIn(ExperimentalCoroutinesApi::class)
class DictionaryViewModelTest {

    @After
    fun tearDown() = Dispatchers.resetMain()

    @Test
    fun `add, refuse with the reason, search and remove`() = runTest {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        val rules = TibetanRules(
            { javaClass.classLoader!!.getResourceAsStream(TibetanRules.BUNDLE_NAME)!!.bufferedReader().use { it.readText() } },
            dispatcher = StandardTestDispatcher(testScheduler)
        )
        val dictionary = PersonalDictionary(MemoryDictionaryStore(), BundleDictionaryEngine(rules), FakeDictionaryServer(), { false }, backgroundScope)
        val tokens: TokenManager = mockk { every { hasValidToken() } returns false }
        val vm = DictionaryViewModel(dictionary, tokens)
        assertFalse("signed out is said", vm.state.value.signedIn)

        vm.onInput("Samye")
        vm.add()
        advanceUntilIdle()
        assertEquals(listOf("Samye"), vm.words.value)
        assertEquals(DictionaryNote(R.string.dict_added_settings, "Samye"), vm.state.value.note)
        assertEquals("the box is cleared", "", vm.state.value.input)

        vm.onInput("Dalai Lama")
        vm.add()
        advanceUntilIdle()
        assertEquals(DictionaryNote(R.string.dict_problem_has_space, isError = true), vm.state.value.note)
        assertEquals("kept to fix", "Dalai Lama", vm.state.value.input)

        vm.onInput("བསམ་ཡས")
        vm.add()
        advanceUntilIdle()
        assertEquals(listOf("Samye"), DictionaryViewModel.filtered(vm.words.value, "sam"))
        assertEquals(listOf("Samye", "བསམ་ཡས"), DictionaryViewModel.filtered(vm.words.value, " "))

        vm.remove("Samye")
        advanceUntilIdle()
        assertEquals(listOf("བསམ་ཡས"), vm.words.value)
        rules.release()
    }

    @Test
    fun `the count and the full message use the account's limit`() = runTest {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        val rules = TibetanRules(
            { javaClass.classLoader!!.getResourceAsStream(TibetanRules.BUNDLE_NAME)!!.bufferedReader().use { it.readText() } },
            dispatcher = StandardTestDispatcher(testScheduler)
        )
        // A Starter account whose list was synced at its limit.
        val store = MemoryDictionaryStore().apply { words = (1..5000).map { "w$it" }; limit = 5000 }
        val dictionary = PersonalDictionary(store, BundleDictionaryEngine(rules), FakeDictionaryServer(), { false }, backgroundScope)
        val tokens: TokenManager = mockk { every { hasValidToken() } returns false }
        val vm = DictionaryViewModel(dictionary, tokens)
        assertEquals(5000, vm.limit.value)

        vm.onInput("Samye")
        vm.add()
        advanceUntilIdle()
        assertEquals(DictionaryNote(R.string.dict_problem_list_full, isError = true, limit = 5000), vm.state.value.note)
        assertEquals(5000, vm.words.value.size)
        rules.release()
    }

    @Test
    fun `every refusal has its own text`() {
        val problems = listOf("empty", "too_long", "has_space", "mixed_script", "no_letter", "too_many_syllables", "list_full", "unsupported_character")
        val texts = problems.map(DictionaryViewModel::problemText)
        assertEquals(problems.size, texts.toSet().size)
        assertTrue(DictionaryViewModel.problemText("something new") == R.string.dict_problem_unsupported_character)
    }
}
