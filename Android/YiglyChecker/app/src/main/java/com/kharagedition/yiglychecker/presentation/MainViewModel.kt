package com.kharagedition.yiglychecker.presentation

import androidx.lifecycle.ViewModel
import com.kharagedition.yiglychecker.data.local.AppPreferences
import com.kharagedition.yiglychecker.data.local.ThemeMode
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.StateFlow
import javax.inject.Inject

@HiltViewModel
class MainViewModel @Inject constructor(
    private val appPreferences: AppPreferences
) : ViewModel() {
    val themeModeFlow: StateFlow<ThemeMode> = appPreferences.themeModeFlow
}
