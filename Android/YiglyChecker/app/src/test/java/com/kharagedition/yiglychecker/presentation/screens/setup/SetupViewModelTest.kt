package com.kharagedition.yiglychecker.presentation.screens.setup

import com.kharagedition.yiglychecker.data.repository.ProfileRepository
import com.kharagedition.yiglychecker.domain.model.ProfileChange
import com.kharagedition.yiglychecker.domain.model.UserProfile
import com.kharagedition.yiglychecker.domain.model.WritingPreferences
import com.kharagedition.yiglychecker.keyboard.core.HelpFocus
import com.kharagedition.yiglychecker.keyboard.core.InMemoryKeyValueStore
import com.kharagedition.yiglychecker.keyboard.core.KeyboardSettings
import com.kharagedition.yiglychecker.keyboard.core.TypingEngine
import io.mockk.coEvery
import io.mockk.coVerify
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

/** Every setup answer changes a real setting (docs/design/KEYBOARD-FEATURE-PLAN.md, H1). */
@OptIn(ExperimentalCoroutinesApi::class)
class SetupViewModelTest {

    private val store = InMemoryKeyValueStore()
    private val keyboard = KeyboardSettings(store)
    private val profiles: ProfileRepository = mockk(relaxed = true)

    @After
    fun tearDown() = Dispatchers.resetMain()

    private fun vm(style: String? = null): SetupViewModel {
        every { profiles.cachedProfile() } returns UserProfile(preferences = WritingPreferences(rewriteStyle = style))
        return SetupViewModel(store, profiles)
    }

    @Test
    fun languagesSetTheScriptTheKeyboardOpensIn() = runTest {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        val vm = vm()
        vm.chooseLanguages(WritingLanguages.ENGLISH)
        assertEquals(TypingEngine.Script.ENGLISH, keyboard.script)
        assertEquals(TypingEngine.Script.ENGLISH, vm.state.value.settings.script)
        vm.chooseLanguages(WritingLanguages.BOTH)
        assertEquals(TypingEngine.Script.TIBETAN, keyboard.script)
        vm.chooseLanguages(WritingLanguages.TIBETAN)
        assertEquals(TypingEngine.Script.TIBETAN, keyboard.script)
        assertEquals(WritingLanguages.TIBETAN, vm.state.value.flow.languages)
    }

    @Test
    fun layoutSetsWylie() = runTest {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        val vm = vm()
        vm.chooseWylie(true)
        assertTrue(keyboard.wylie)
        vm.chooseWylie(false)
        assertFalse(keyboard.wylie)
        assertFalse(vm.state.value.settings.wylie)
    }

    @Test
    fun helpIsSavedForTheKeyboardOnly() = runTest {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        val vm = vm()
        vm.chooseHelp(HelpFocus.TRANSLATE)
        assertEquals("translate", store.getString("aiHelpFocus"))
        assertEquals(HelpFocus.TRANSLATE, vm.state.value.settings.help)
        advanceUntilIdle()
        // Stays on the phone: no account save for it.
        coVerify(exactly = 0) { profiles.save(any()) }
    }

    @Test
    fun rewriteStyleSavesTheAccountPreference() = runTest {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        coEvery { profiles.save(any()) } returns Result.success(UserProfile())
        val vm = vm()
        assertEquals("simple", vm.state.value.settings.rewriteStyle)
        vm.chooseRewriteStyle("formal")
        advanceUntilIdle()
        coVerify(exactly = 1) { profiles.save(ProfileChange.RewriteStyle("formal")) }
        assertEquals("formal", vm.state.value.settings.rewriteStyle)
        assertFalse(vm.state.value.styleSaveFailed)
    }

    @Test
    fun aFailedStyleSaveIsShownNotHidden() = runTest {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        coEvery { profiles.save(any()) } returns Result.failure(RuntimeException("offline"))
        val vm = vm()
        vm.chooseRewriteStyle("academic")
        advanceUntilIdle()
        assertTrue(vm.state.value.styleSaveFailed)
        assertEquals("academic", vm.state.value.settings.rewriteStyle)
    }

    @Test
    fun unknownStyleIsIgnored() = runTest {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        val vm = vm("formal")
        vm.chooseRewriteStyle("pirate")
        advanceUntilIdle()
        coVerify(exactly = 0) { profiles.save(any()) }
        assertEquals("formal", vm.state.value.settings.rewriteStyle)
    }

    @Test
    fun skippingChangesNothing() = runTest {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        val vm = vm()
        repeat(6) { vm.next() }
        assertEquals(SetupStep.READY, vm.state.value.flow.step)
        assertEquals(null, store.getString(KeyboardSettings.Key.SCRIPT))
        assertEquals(null, store.getBoolean(KeyboardSettings.Key.WYLIE))
        assertEquals(null, store.getString(HelpFocus.KEY))
        advanceUntilIdle()
        coVerify(exactly = 0) { profiles.save(any()) }
    }

    @Test
    fun readyCardShowsTheSavedSettingsOnARepeatVisit() = runTest {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        keyboard.script = TypingEngine.Script.ENGLISH
        keyboard.wylie = true
        HelpFocus.write(store, HelpFocus.SPELLING)
        val s = vm("friendly").state.value.settings
        assertEquals(SetupSettings(TypingEngine.Script.ENGLISH, true, HelpFocus.SPELLING, "friendly"), s)
    }
}
