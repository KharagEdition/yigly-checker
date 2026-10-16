package com.kharagedition.yiglychecker

import android.content.Context
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.kharagedition.yiglychecker.presentation.navigation.AppNavigation
import com.kharagedition.yiglychecker.util.LocaleHelper
import dagger.hilt.android.AndroidEntryPoint

/**
 * Main activity for the Yigly Checker app.
 *
 * Applies locale context at activity level to ensure localized
 * resources are loaded correctly after language changes.
 */
@AndroidEntryPoint
class MainActivity : ComponentActivity() {

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(LocaleHelper.applyLocaleContext(newBase))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            AppNavigation()
        }
    }
}
