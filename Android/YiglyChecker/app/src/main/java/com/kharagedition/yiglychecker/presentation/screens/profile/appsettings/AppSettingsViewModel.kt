package com.kharagedition.yiglychecker.presentation.screens.profile.appsettings

import com.kharagedition.yiglychecker.data.analytics.Analytics
import androidx.lifecycle.ViewModel
import com.kharagedition.yiglychecker.data.local.AppLanguage
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.ThemeMode
import com.kharagedition.yiglychecker.data.repository.ProfileRepository
import com.kharagedition.yiglychecker.data.repository.ProfileRepositoryImpl
import com.kharagedition.yiglychecker.domain.model.ProfileChange
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import javax.inject.Inject

data class AppSettingsState(
    val themeMode: ThemeMode = ThemeMode.SYSTEM,
    val appLanguage: AppLanguage = AppLanguage.ENGLISH,
    val shouldRestartApp: Boolean = false
)

@HiltViewModel
class AppSettingsViewModel @Inject constructor(
    private val appPreferences: AppPreferences,
    private val profileRepository: ProfileRepository
) : ViewModel() {

    private val _state = MutableStateFlow(
        AppSettingsState(
            themeMode = appPreferences.themeMode,
            appLanguage = appPreferences.appLanguage
        )
    )
    val state: StateFlow<AppSettingsState> = _state.asStateFlow()

    fun setThemeMode(mode: ThemeMode) {
        appPreferences.themeMode = mode
        _state.update { it.copy(themeMode = mode) }
    }

    fun setLanguage(language: AppLanguage) {
        val from = appPreferences.appLanguage
        if (from != language) Analytics.track("ui_language_changed", mapOf("from" to from.code, "to" to language.code))
        appPreferences.appLanguage = language
        // English and Tibetan are also saved to the account (`preferences.interfaceLanguage`).
        ProfileRepositoryImpl.interfaceLanguageFor(language)?.let {
            profileRepository.saveInBackground(ProfileChange.InterfaceLanguage(it))
        }
        _state.update { it.copy(appLanguage = language, shouldRestartApp = true) }
    }

    fun onRestartHandled() {
        _state.update { it.copy(shouldRestartApp = false) }
    }
}
