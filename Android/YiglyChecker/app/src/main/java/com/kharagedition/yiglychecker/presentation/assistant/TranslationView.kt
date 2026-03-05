package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material3.Button
import androidx.compose.material3.Divider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse
import com.kharagedition.yiglychecker.data.repository.Language
import com.kharagedition.yiglychecker.data.repository.LanguageRepository
import com.kharagedition.yiglychecker.utils.localized

private const val SWAP_BUTTON_SIZE_DP = 40
private const val SWAP_ICON_SIZE_DP = 20
private const val BUTTON_HEIGHT_DP = 48
private const val BUTTON_ICON_SIZE_DP = 18
private const val ARROW_ICON_SIZE_DP = 24
private const val LINE_HEIGHT_SP = 22

/**
 * Translation view allowing language selection and translation result display.
 *
 * @param originalText The text to translate
 * @param translatedText The translated text (null if not yet translated)
 * @param sourceLanguage The source language (null if not yet selected)
 * @param targetLanguage The target language (null if not yet selected)
 * @param translateResponse Full translation response from API (unused but kept for interface compatibility)
 * @param onLanguageSelected Callback when source and target languages are selected
 * @param onSwapLanguages Callback to swap source and target languages
 * @param onUseTranslation Callback to apply the translated text
 * @param onBack Callback to navigate back
 */
@Composable
fun TranslationView(
    originalText: String,
    translatedText: String?,
    sourceLanguage: Language?,
    targetLanguage: Language?,
    translateResponse: TranslateResponse?,
    onLanguageSelected: (source: Language, target: Language) -> Unit,
    onSwapLanguages: () -> Unit,
    onUseTranslation: (String) -> Unit,
    onBack: () -> Unit
) {
    val languages = remember { LanguageRepository.getSupportedLanguages() }
    var selectedSource by remember { mutableStateOf(sourceLanguage ?: languages[0]) }
    var selectedTarget by remember { mutableStateOf(targetLanguage ?: languages[1]) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.surface)
    ) {
        // Header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.Default.ArrowBack,
                    contentDescription = stringResource(R.string.back),
                    tint = MaterialTheme.colorScheme.onSurface
                )
            }
            Text(
                text = stringResource(R.string.translate_option),
                style = MaterialTheme.typography.titleMedium.copy(
                    fontWeight = FontWeight.SemiBold
                ),
                color = MaterialTheme.colorScheme.onSurface,
                modifier = Modifier.weight(1f)
            )
        }

        Divider(
            color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f),
            thickness = 1.dp
        )

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
        ) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.surfaceVariant,
                tonalElevation = 0.dp
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    LanguageButton(
                        language = selectedSource,
                        onClick = { },
                        modifier = Modifier.weight(1f)
                    )

                    IconButton(
                        onClick = {
                            val temp = selectedSource
                            selectedSource = selectedTarget
                            selectedTarget = temp
                            if (translatedText != null) {
                                onSwapLanguages()
                            }
                        },
                        modifier = Modifier
                            .padding(horizontal = 8.dp)
                            .size(SWAP_BUTTON_SIZE_DP.dp)
                    ) {
                        Icon(
                            Icons.Default.SwapHoriz,
                            contentDescription = stringResource(R.string.swap),
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(SWAP_ICON_SIZE_DP.dp)
                        )
                    }

                    LanguageButton(
                        language = selectedTarget,
                        onClick = { },
                        modifier = Modifier.weight(1f)
                    )
                }
            }

            // Always show the Translate button when languages are selected
            if (sourceLanguage == null || targetLanguage == null || translatedText == null) {
                Button(
                    onClick = { onLanguageSelected(selectedSource, selectedTarget) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                        .height(BUTTON_HEIGHT_DP.dp),
                    shape = RoundedCornerShape(8.dp)
                ) {
                    Icon(
                        Icons.Default.Translate,
                        contentDescription = null,
                        modifier = Modifier.size(BUTTON_ICON_SIZE_DP.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        stringResource(R.string.translate_option),
                        style = MaterialTheme.typography.labelLarge.copy(
                            fontWeight = FontWeight.SemiBold
                        )
                    )
                }
            }

            translatedText?.let {
                TranslationResultView(
                    originalText = originalText,
                    translatedText = it,
                    sourceLanguage = selectedSource,
                    targetLanguage = selectedTarget,
                    onUseTranslation = onUseTranslation
                )
            }
        }
    }
}

/** Button displaying a language with flag and name */
@Composable
private fun LanguageButton(
    language: Language,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier.clickable(onClick = onClick),
        shape = RoundedCornerShape(8.dp),
        color = MaterialTheme.colorScheme.surface
    ) {
        Row(
            modifier = Modifier.padding(8.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = language.flag,
                style = MaterialTheme.typography.titleMedium
            )
            Column(horizontalAlignment = Alignment.Start) {
                Text(
                    text = language.name,
                    style = MaterialTheme.typography.labelMedium.copy(
                        fontWeight = FontWeight.SemiBold
                    ),
                    color = MaterialTheme.colorScheme.onSurface
                )
                Text(
                    text = language.nativeName,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}

/**
 * Display showing original and translated texts side by side.
 */
@Composable
private fun TranslationResultView(
    originalText: String,
    translatedText: String,
    sourceLanguage: Language,
    targetLanguage: Language,
    onUseTranslation: (String) -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        TranslationTextBox(
            label = sourceLanguage.name,
            text = originalText,
            flag = sourceLanguage.flag
        )

        Box(
            modifier = Modifier.fillMaxWidth(),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                Icons.Default.ArrowDownward,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(ARROW_ICON_SIZE_DP.dp)
            )
        }

        TranslationTextBox(
            label = targetLanguage.name,
            text = translatedText,
            flag = targetLanguage.flag
        )

        Button(
            onClick = { onUseTranslation(translatedText) },
            modifier = Modifier
                .fillMaxWidth()
                .height(BUTTON_HEIGHT_DP.dp),
            shape = RoundedCornerShape(8.dp)
        ) {
            Icon(
                Icons.Default.CheckCircle,
                contentDescription = null,
                modifier = Modifier.size(BUTTON_ICON_SIZE_DP.dp)
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = stringResource(R.string.use_translation),
                style = MaterialTheme.typography.labelLarge.copy(
                    fontWeight = FontWeight.SemiBold
                )
            )
        }
    }
}

/** Box displaying text with language flag and character count */
@Composable
private fun TranslationTextBox(
    label: String,
    text: String,
    flag: String
) {
    val context = LocalContext.current
    val localizedCharCount = remember(text.length) { text.length.localized(context) }

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surfaceVariant,
        tonalElevation = 0.dp
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = flag,
                    style = MaterialTheme.typography.titleMedium
                )
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelMedium.copy(
                        fontWeight = FontWeight.SemiBold
                    ),
                    color = MaterialTheme.colorScheme.primary
                )
            }

            Surface(
                shape = RoundedCornerShape(8.dp),
                color = MaterialTheme.colorScheme.surface
            ) {
                Text(
                    text = text,
                    style = MaterialTheme.typography.bodyMedium,
                    lineHeight = LINE_HEIGHT_SP.sp,
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp)
                )
            }

            Text(
                text = stringResource(R.string.characters).format(localizedCharCount),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}