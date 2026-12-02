package com.kharagedition.yiglychecker.presentation.screens.profile.appsettings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.ui.theme.BwSmallShape
import com.kharagedition.yiglychecker.ui.theme.CardShape
import com.kharagedition.yiglychecker.ui.theme.bw
import com.kharagedition.yiglychecker.ui.theme.textStyleFor
import com.kharagedition.yiglychecker.utils.NumberLocalization
import java.text.NumberFormat

/**
 * "Your dictionary" ([DictionaryScreen], Settings › App; plan §3.4): a short note, add a word by typing (with the reason
 * when it is refused), search, the words with a remove button each, and the count `n / limit`
 * ([limit]: the account's plan's; after a downgrade the count may be over it, e.g. `120 / 100`).
 * Items of the settings screen's LazyColumn, so a long list scrolls with the page.
 */
fun LazyListScope.dictionarySection(
    words: List<String>,
    limit: Int,
    state: DictionaryUiState,
    onQuery: (String) -> Unit,
    onInput: (String) -> Unit,
    onAdd: () -> Unit,
    onRemove: (String) -> Unit
) {
    // The screen's top bar shows the title; the count sits on the right, like iOS's list header.
    item(key = "dict_header") {
        Row(modifier = Modifier.fillMaxWidth().padding(top = 4.dp, start = 4.dp)) {
            Spacer(Modifier.weight(1f))
            Text(
                text = stringResource(R.string.dict_count, words.size, limit),
                style = MaterialTheme.typography.bodySmall,
                color = bw.ink3,
                modifier = Modifier.testTag("dict_count")
            )
        }
    }

    item(key = "dict_controls") {
        Column(
            Modifier
                .fillMaxWidth()
                .clip(CardShape)
                .background(bw.panel)
                .border(1.dp, bw.line, CardShape)
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = stringResource(R.string.dict_desc),
                    style = MaterialTheme.typography.bodySmall,
                    color = bw.ink2
                )
                if (!state.signedIn) {
                    Text(
                        text = stringResource(R.string.dict_signed_out),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = state.input,
                        onValueChange = onInput,
                        label = { Text(stringResource(R.string.dict_add_label)) },
                        singleLine = true,
                        isError = state.note?.isError == true,
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = { onAdd() }),
                        modifier = Modifier.weight(1f).testTag("dict_input")
                    )
                    // Primary buttons are ink (docs/design/COLORS.md).
                    Button(
                        onClick = onAdd,
                        enabled = state.input.isNotBlank(),
                        shape = BwSmallShape,
                        colors = ButtonDefaults.buttonColors(containerColor = bw.ink, contentColor = bw.panel),
                        modifier = Modifier.testTag("dict_add")
                    ) {
                        Text(stringResource(R.string.dict_add_button))
                    }
                }
                state.note?.let { note ->
                    Text(
                        text = when {
                            note.limit != null -> stringResource(note.text, wordCount(note.limit))
                            note.word != null -> stringResource(note.text, note.word)
                            else -> stringResource(note.text)
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = if (note.isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.testTag("dict_note")
                    )
                }
                if (words.isNotEmpty()) {
                    OutlinedTextField(
                        value = state.query,
                        onValueChange = onQuery,
                        label = { Text(stringResource(R.string.dict_search_label)) },
                        leadingIcon = { Icon(Icons.Default.Search, null) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
        }
    }

    val shown = DictionaryViewModel.filtered(words, state.query)
    if (shown.isEmpty()) {
        item(key = "dict_empty") {
            Text(
                text = stringResource(if (words.isEmpty()) R.string.dict_empty else R.string.dict_no_match),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 4.dp)
            )
        }
    }
    items(shown, key = { "dict_word_$it" }) { word ->
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(text = word, style = textStyleFor(word, MaterialTheme.typography.bodyLarge), color = bw.ink, modifier = Modifier.weight(1f))
            IconButton(onClick = { onRemove(word) }) {
                Icon(Icons.Default.Close, contentDescription = stringResource(R.string.dict_remove, word), tint = bw.ink3)
            }
        }
    }
    item(key = "dict_end") { Spacer(Modifier.height(8.dp)) }
}

/** [n] for a message: Tibetan (and Hindi) digits in those languages, grouped (`5,000`) otherwise. */
@Composable
private fun wordCount(n: Int): String {
    val locale = NumberLocalization.getAppLocale(LocalContext.current)
    return if (locale.language == "bo" || locale.language == "hi") NumberLocalization.localizeNumber(n, locale)
    else NumberFormat.getIntegerInstance(locale).format(n)
}
