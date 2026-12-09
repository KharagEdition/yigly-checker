package com.kharagedition.yiglychecker.presentation.screens.profile.appsettings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.presentation.screens.profile.TopBar
import com.kharagedition.yiglychecker.ui.theme.BwTheme
import com.kharagedition.yiglychecker.ui.theme.bw

/**
 * Settings › App › Your dictionary: its own screen, as on iOS (DictionaryView). The list is the
 * [dictionarySection] that used to sit under Language and theme.
 */
@Composable
fun DictionaryScreen(
    onBackClick: () -> Unit,
    viewModel: DictionaryViewModel = hiltViewModel()
) {
    val words by viewModel.words.collectAsState()
    val state by viewModel.state.collectAsState()
    val limit by viewModel.limit.collectAsState()

    BwTheme {
        Column(
            Modifier
                .fillMaxSize()
                .background(bw.paper)
        ) {
            TopBar(title = stringResource(R.string.dict_title), onBack = onBackClick)
            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .navigationBarsPadding()
                    .imePadding(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                dictionarySection(
                    words = words,
                    limit = limit,
                    state = state,
                    onQuery = viewModel::onQuery,
                    onInput = viewModel::onInput,
                    onAdd = viewModel::add,
                    onRemove = viewModel::remove
                )
            }
        }
    }
}
