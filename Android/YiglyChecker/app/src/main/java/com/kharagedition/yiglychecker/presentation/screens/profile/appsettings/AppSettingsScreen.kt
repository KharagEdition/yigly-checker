package com.kharagedition.yiglychecker.presentation.screens.profile.appsettings

import android.app.Activity
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.PhoneAndroid
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.local.AppLanguage
import com.kharagedition.yiglychecker.data.local.ThemeMode
import com.kharagedition.yiglychecker.presentation.screens.profile.GroupLabel
import com.kharagedition.yiglychecker.presentation.screens.profile.TopBar
import com.kharagedition.yiglychecker.ui.theme.BwTheme
import com.kharagedition.yiglychecker.ui.theme.CardShape
import com.kharagedition.yiglychecker.ui.theme.bw

/**
 * Language and theme. The dictionary that used to sit here has its own screen ([DictionaryScreen]),
 * opened from Settings › App, as on iOS.
 */
@Composable
fun AppSettingsScreen(
    onBackClick: () -> Unit,
    viewModel: AppSettingsViewModel = hiltViewModel()
) {
    val state by viewModel.state.collectAsState()
    val context = LocalContext.current

    // Restart activity to apply locale change
    LaunchedEffect(state.shouldRestartApp) {
        if (state.shouldRestartApp) {
            viewModel.onRestartHandled()

            // Get current locale info for debugging
            val currentLocale = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.N) {
                context.resources.configuration.locales[0]
            } else {
                @Suppress("DEPRECATION")
                context.resources.configuration.locale
            }
            android.util.Log.d("YiglyLocale", "Before restart - current locale: $currentLocale, language: ${state.appLanguage.code}")

            // Restart the activity properly
            val activity = context as? Activity
            activity?.recreate()
        }
    }

    BwTheme {
        Column(
            Modifier
                .fillMaxSize()
                .background(bw.paper)
        ) {
            // Same title as the Settings row that opens it.
            TopBar(title = stringResource(R.string.p_link_language_theme), onBack = onBackClick)
            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .navigationBarsPadding(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                item { GroupLabel(stringResource(R.string.theme_title)) }
                item {
                    OptionsCard {
                        ThemeOptionItem(
                            icon = Icons.Default.PhoneAndroid,
                            label = stringResource(R.string.theme_system),
                            selected = state.themeMode == ThemeMode.SYSTEM,
                            onClick = { viewModel.setThemeMode(ThemeMode.SYSTEM) }
                        )
                        HorizontalDivider(color = bw.line)
                        ThemeOptionItem(
                            icon = Icons.Default.LightMode,
                            label = stringResource(R.string.theme_light),
                            selected = state.themeMode == ThemeMode.LIGHT,
                            onClick = { viewModel.setThemeMode(ThemeMode.LIGHT) }
                        )
                        HorizontalDivider(color = bw.line)
                        ThemeOptionItem(
                            icon = Icons.Default.DarkMode,
                            label = stringResource(R.string.theme_dark),
                            selected = state.themeMode == ThemeMode.DARK,
                            onClick = { viewModel.setThemeMode(ThemeMode.DARK) }
                        )
                    }
                }

                item { GroupLabel(stringResource(R.string.language_title)) }
                item {
                    OptionsCard {
                        LanguageOptionItem(
                            label = stringResource(R.string.language_english),
                            nativeLabel = "English",
                            selected = state.appLanguage == AppLanguage.ENGLISH,
                            onClick = { viewModel.setLanguage(AppLanguage.ENGLISH) }
                        )
                        HorizontalDivider(color = bw.line)
                        LanguageOptionItem(
                            label = stringResource(R.string.language_tibetan),
                            nativeLabel = "བོད་སྐད།",
                            selected = state.appLanguage == AppLanguage.TIBETAN,
                            onClick = { viewModel.setLanguage(AppLanguage.TIBETAN) }
                        )
                        HorizontalDivider(color = bw.line)
                        LanguageOptionItem(
                            label = stringResource(R.string.language_hindi),
                            nativeLabel = "हिन्दी",
                            selected = state.appLanguage == AppLanguage.HINDI,
                            onClick = { viewModel.setLanguage(AppLanguage.HINDI) }
                        )
                    }
                }
                item {
                    Text(
                        text = stringResource(R.string.app_restart_notice),
                        fontSize = 13.sp,
                        color = bw.ink3,
                        modifier = Modifier.padding(horizontal = 4.dp)
                    )
                }
            }
        }
    }
}

/** A white card with a hairline border and no shadow, like the Settings screen's cards. */
@Composable
private fun OptionsCard(content: @Composable () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(bw.panel)
            .border(1.dp, bw.line, CardShape)
    ) { content() }
}

@Composable
private fun ThemeOptionItem(
    icon: ImageVector,
    label: String,
    selected: Boolean,
    onClick: () -> Unit
) {
    Surface(
        onClick = onClick,
        color = if (selected) MaterialTheme.colorScheme.primaryContainer else bw.panel
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = if (selected) MaterialTheme.colorScheme.primary
                       else bw.ink2,
                modifier = Modifier.size(22.dp)
            )
            Text(
                text = label,
                style = MaterialTheme.typography.bodyLarge.copy(
                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal
                ),
                color = if (selected) MaterialTheme.colorScheme.primary
                        else MaterialTheme.colorScheme.onSurface,
                modifier = Modifier
                    .weight(1f)
                    .padding(start = 16.dp)
            )
            if (selected) {
                Icon(
                    imageVector = Icons.Default.Check,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(20.dp)
                )
            }
        }
    }
}

@Composable
private fun LanguageOptionItem(
    label: String,
    nativeLabel: String,
    selected: Boolean,
    onClick: () -> Unit
) {
    Surface(
        onClick = onClick,
        color = if (selected) MaterialTheme.colorScheme.primaryContainer else bw.panel
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = nativeLabel,
                    style = MaterialTheme.typography.bodyLarge.copy(
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal
                    ),
                    color = if (selected) MaterialTheme.colorScheme.primary
                            else bw.ink
                )
                if (label != nativeLabel) {
                    Text(
                        text = label,
                        style = MaterialTheme.typography.bodySmall,
                        color = bw.ink3
                    )
                }
            }
            if (selected) {
                Icon(
                    imageVector = Icons.Default.Check,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(20.dp)
                )
            }
        }
    }
}
