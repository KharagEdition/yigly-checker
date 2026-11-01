package com.kharagedition.yiglychecker.presentation.screens.profile

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import coil.compose.AsyncImage
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.presentation.components.RowDivider
import com.kharagedition.yiglychecker.presentation.components.SettingLinkRow
import com.kharagedition.yiglychecker.presentation.components.UsageBar
import com.kharagedition.yiglychecker.presentation.components.YiglyButton
import com.kharagedition.yiglychecker.presentation.components.YiglyTopBar
import com.kharagedition.yiglychecker.presentation.components.planLabel
import com.kharagedition.yiglychecker.presentation.components.wordExtrasText
import com.kharagedition.yiglychecker.presentation.components.wordResetText
import com.kharagedition.yiglychecker.presentation.components.wordUsageText
import com.kharagedition.yiglychecker.domain.model.Plan
import com.kharagedition.yiglychecker.domain.model.formatCount
import com.kharagedition.yiglychecker.ui.theme.extra

/**
 * Account: who is signed in, the plan and today's usage, the way to Premium, and the links to the
 * other settings screens.
 */
@Composable
fun ProfileScreen(
    onBackClick: () -> Unit,
    onLogout: () -> Unit,
    onSettingsClick: () -> Unit,
    onAppSettingsClick: () -> Unit,
    onNotificationsClick: () -> Unit,
    onHelpSupportClick: () -> Unit,
    onUpgradeClick: () -> Unit,
    viewModel: ProfileViewModel = hiltViewModel()
) {
    val state by viewModel.state.collectAsState()
    var confirmLogout by remember { mutableStateOf(false) }

    LaunchedEffect(state.logoutSuccess) {
        if (state.logoutSuccess) onLogout()
    }

    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxSize()) {
            YiglyTopBar(title = stringResource(R.string.s_account), onBack = onBackClick)

            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp)
                    .navigationBarsPadding()
            ) {
                // Who
                Row(
                    modifier = Modifier.padding(vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .size(64.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.primaryContainer),
                        contentAlignment = Alignment.Center
                    ) {
                        if (state.userPhotoUrl != null) {
                            AsyncImage(
                                model = state.userPhotoUrl,
                                contentDescription = null,
                                modifier = Modifier.fillMaxSize()
                            )
                        } else {
                            Text(
                                text = state.userName.take(1).uppercase().ifBlank { "Y" },
                                style = MaterialTheme.typography.titleLarge,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }
                    }
                    Column {
                        Text(state.userName, style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onBackground)
                        Text(state.userEmail, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }

                // Plan and usage
                val quota = state.quota
                val isPremium = quota?.isPremium() == true
                val unlimited = quota?.isUnlimited() == true
                Column(
                    modifier = Modifier
                        .padding(top = 8.dp)
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(18.dp))
                        .background(MaterialTheme.extra.card)
                        .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(18.dp))
                        .padding(18.dp)
                ) {
                    Text(
                        text = planLabel(quota?.plan ?: Plan.FREE),
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    if (quota != null && (unlimited || quota.hasWordLimit())) {
                        Text(
                            text = wordUsageText(quota),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 4.dp, bottom = 12.dp)
                        )
                        if (!unlimited) {
                            UsageBar(fraction = quota.getUsagePercentage() / 100f)
                            wordResetText(quota)?.let { reset ->
                                Text(
                                    text = reset,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(top = 8.dp)
                                )
                            }
                        }
                        wordExtrasText(quota)?.let { extras ->
                            Text(
                                text = extras,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(top = 4.dp)
                            )
                        }
                        quota.maxChars?.let { maxChars ->
                            Text(
                                text = stringResource(R.string.s_plan_max_chars, formatCount(maxChars)),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(top = 4.dp)
                            )
                        }
                    }
                }

                if (!isPremium) {
                    Column(
                        modifier = Modifier
                            .padding(top = 16.dp)
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(18.dp))
                            .background(MaterialTheme.colorScheme.primaryContainer)
                            .padding(18.dp)
                    ) {
                        Text(stringResource(R.string.s_go_premium), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onBackground)
                        Text(
                            stringResource(R.string.s_go_premium_desc),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 4.dp, bottom = 14.dp)
                        )
                        YiglyButton(
                            text = stringResource(R.string.s_see_plans),
                            onClick = onUpgradeClick,
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }

                // Links
                Column(Modifier.padding(top = 20.dp)) {
                    SettingLinkRow(stringResource(R.string.s_settings), onSettingsClick)
                    RowDivider()
                    SettingLinkRow(stringResource(R.string.s_app_language) + " · " + stringResource(R.string.s_theme), onAppSettingsClick)
                    RowDivider()
                    SettingLinkRow(stringResource(R.string.s_notifications), onNotificationsClick)
                    RowDivider()
                    SettingLinkRow(stringResource(R.string.s_help), onHelpSupportClick)
                }

                TextButton(
                    onClick = { confirmLogout = true },
                    modifier = Modifier.padding(top = 12.dp, bottom = 24.dp)
                ) {
                    Text(stringResource(R.string.s_log_out), color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.labelLarge)
                }
            }
        }
    }

    if (confirmLogout) {
        AlertDialog(
            onDismissRequest = { confirmLogout = false },
            title = { Text(stringResource(R.string.s_log_out_confirm)) },
            confirmButton = {
                TextButton(onClick = {
                    confirmLogout = false
                    viewModel.logout()
                }) { Text(stringResource(R.string.s_log_out), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = {
                TextButton(onClick = { confirmLogout = false }) { Text(stringResource(R.string.s_cancel)) }
            }
        )
    }
}
