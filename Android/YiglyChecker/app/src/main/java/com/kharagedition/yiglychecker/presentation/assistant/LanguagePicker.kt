package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.repository.Language
import com.kharagedition.yiglychecker.data.repository.LanguageRepository
import com.kharagedition.yiglychecker.ui.theme.bw
import com.kharagedition.yiglychecker.utils.localizedNumber

/**
 * The "Translate from / to" list: a search box, a few suggested languages, then every language.
 * Replaces the Translate tab's content until one is picked or the back arrow is tapped.
 */
@Composable
fun LanguagePicker(
    title: String,
    selected: Language?,
    onSelect: (Language) -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier
) {
    var query by remember { mutableStateOf("") }
    val searching = query.isNotBlank()
    val results = remember(query) { LanguageRepository.search(query) }
    val suggested = remember { LanguageRepository.getSuggestedLanguages() }

    // Fill the sheet (it is at most 86% of the screen; the handle, tabs and padding take ~130dp) so the
    // whole list is visible and scrolls, instead of a short strip under "All languages".
    val screenHeight = LocalConfiguration.current.screenHeightDp
    val height = (screenHeight * 0.86f - 130f).coerceAtLeast(300f).dp

    Column(modifier.height(height)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack, modifier = Modifier.size(44.dp)) {
                Icon(
                    Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = stringResource(R.string.a_back),
                    tint = bw.ink
                )
            }
            Column {
                Text(title, style = MaterialTheme.typography.titleMedium, color = bw.ink)
                // "95 languages · Beta": translation is still being improved. The number is the
                // list's own size (Tibetan digits in Tibetan), so it cannot drift from the list.
                Text(
                    stringResource(R.string.a_translate_languages, localizedNumber(LanguageRepository.getSupportedLanguages().size)),
                    style = MaterialTheme.typography.bodySmall,
                    color = bw.ink3
                )
            }
        }

        Row(
            modifier = Modifier
                .padding(top = 6.dp, bottom = 4.dp)
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(bw.paper)
                .padding(horizontal = 12.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Icon(Icons.Filled.Search, null, tint = bw.ink2, modifier = Modifier.size(20.dp))
            BasicTextField(
                value = query,
                onValueChange = { query = it },
                singleLine = true,
                textStyle = MaterialTheme.typography.bodyLarge.copy(color = bw.ink),
                cursorBrush = SolidColor(bw.ink),
                decorationBox = { inner ->
                    Box {
                        if (query.isEmpty()) {
                            Text(
                                stringResource(R.string.a_search_languages),
                                style = MaterialTheme.typography.bodyLarge,
                                color = bw.ink2
                            )
                        }
                        inner()
                    }
                },
                modifier = Modifier.weight(1f)
            )
        }

        LazyColumn(modifier = Modifier.weight(1f)) {
            if (!searching) {
                item { GroupLabel(stringResource(R.string.a_suggested)) }
                items(suggested, key = { "s-" + it.code }) { LanguageRow(it, it.code == selected?.code, onSelect) }
                item { GroupLabel(stringResource(R.string.a_all_languages)) }
            }
            if (results.isEmpty()) {
                item {
                    Text(
                        stringResource(R.string.a_no_languages),
                        style = MaterialTheme.typography.bodyMedium,
                        color = bw.ink2,
                        modifier = Modifier.padding(vertical = 20.dp)
                    )
                }
            }
            items(results, key = { it.code }) { LanguageRow(it, it.code == selected?.code, onSelect) }
        }
    }
}

@Composable
private fun GroupLabel(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.labelMedium,
        color = bw.ink,
        modifier = Modifier.padding(top = 14.dp, bottom = 4.dp)
    )
}

@Composable
private fun LanguageRow(language: Language, selected: Boolean, onSelect: (Language) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clickable { onSelect(language) },
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(Modifier.size(32.dp), contentAlignment = Alignment.CenterStart) {
            if (selected) {
                Icon(Icons.Filled.Check, null, tint = bw.ink, modifier = Modifier.size(20.dp))
            }
        }
        val label = language.label()
        Text(
            text = label,
            style = MaterialTheme.typography.bodyLarge,
            color = if (selected) bw.ink else bw.ink,
            modifier = Modifier.weight(1f)
        )
        if (language.nativeName != label) {
            Text(
                text = language.nativeName,
                style = MaterialTheme.typography.bodyMedium,
                color = bw.ink2
            )
        }
    }
}
