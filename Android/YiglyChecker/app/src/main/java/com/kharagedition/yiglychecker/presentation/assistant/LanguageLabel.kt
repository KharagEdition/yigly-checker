package com.kharagedition.yiglychecker.presentation.assistant

import androidx.annotation.StringRes
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.repository.Language

/**
 * The suggested languages have a name in the app's language (Tibetan: བོད་ཡིག, དབྱིན་ཡིག …); the
 * rest of the ~95 show their English name, with the native name next to it in the picker.
 */
@StringRes
fun languageNameRes(code: String?): Int? = when (code) {
    "english" -> R.string.lang_english
    "tibetan" -> R.string.lang_tibetan
    "hindi" -> R.string.lang_hindi
    "nepali" -> R.string.lang_nepali
    "chinese" -> R.string.lang_chinese
    "french" -> R.string.lang_french
    "spanish" -> R.string.lang_spanish
    else -> null
}

/** This language's name as the app shows it. */
@Composable
fun Language.label(): String = languageNameRes(code)?.let { stringResource(it) } ?: name
