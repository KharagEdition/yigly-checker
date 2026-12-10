package com.kharagedition.yiglychecker

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.kharagedition.yiglychecker.presentation.navigation.AppNavigation
import com.kharagedition.yiglychecker.service.GrammarAccessibilityService
import com.kharagedition.yiglychecker.util.LocaleHelper
import dagger.hilt.android.AndroidEntryPoint

/**
 * Main activity for Yigly Checker.
 *
 * Applies locale context at activity level to ensure localized
 * resources are loaded correctly after language changes.
 */
@AndroidEntryPoint
class MainActivity : ComponentActivity() {

    /** "Upgrade" in the floating assistant or the keyboard asks to land on the price page. */
    private var openAccount by mutableStateOf(false)

    /** The keyboard's ⚙ asks to land on the keyboard settings. */
    private var openKeyboard by mutableStateOf(false)

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(LocaleHelper.applyLocaleContext(newBase))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        openAccount = wantsAccount(intent)
        openKeyboard = wantsKeyboard(intent)
        setContent {
            AppNavigation(
                openAccount = openAccount,
                onAccountOpened = { openAccount = false },
                openKeyboard = openKeyboard,
                onKeyboardOpened = { openKeyboard = false },
                // Debug builds only: `--es debug_route settings` starts on that screen (for screenshots).
                debugRoute = if (BuildConfig.DEBUG) intent?.getStringExtra("debug_route") else null
            )
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        openAccount = wantsAccount(intent)
        openKeyboard = wantsKeyboard(intent)
    }

    private fun wantsKeyboard(intent: Intent?) =
        intent?.getStringExtra(GrammarAccessibilityService.EXTRA_DESTINATION) == DESTINATION_KEYBOARD

    companion object {
        /** EXTRA_DESTINATION value: the keyboard settings screen. */
        const val DESTINATION_KEYBOARD = "keyboard"
    }

    private fun wantsAccount(intent: Intent?) =
        intent?.getStringExtra(GrammarAccessibilityService.EXTRA_DESTINATION) == GrammarAccessibilityService.DESTINATION_ACCOUNT
}
