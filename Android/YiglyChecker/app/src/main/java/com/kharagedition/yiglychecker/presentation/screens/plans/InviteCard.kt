package com.kharagedition.yiglychecker.presentation.screens.plans

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.referral.ClaimOutcome
import com.kharagedition.yiglychecker.ui.theme.CardShape
import com.kharagedition.yiglychecker.ui.theme.PrimaryButton
import com.kharagedition.yiglychecker.ui.theme.SecondaryButton
import com.kharagedition.yiglychecker.ui.theme.bw

/**
 * "Invite a friend" on the price page: Copy link, Share, counts, and "Have an invite code?" for a new
 * account. Hidden when the server has no invite info (invites off, signed out, offline).
 */
@Composable
fun InviteCard(onClaimed: () -> Unit, viewModel: InviteViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsState()
    val info = state.info ?: return
    val context = LocalContext.current
    var showCodeField by remember { mutableStateOf(false) }

    LaunchedEffect(state.outcome) {
        if (state.outcome == ClaimOutcome.CLAIMED) onClaimed()
    }

    Column(
        Modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(bw.panel)
            .border(1.dp, bw.line, CardShape)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text(stringResource(R.string.invite_title), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = bw.ink)
        Text(
            pluralStringResource(R.plurals.invite_body, info.days, info.days),
            fontSize = 13.sp,
            lineHeight = 18.sp,
            color = bw.ink2
        )
        if (info.limitReached) {
            Text(stringResource(R.string.invite_limit_reached), fontSize = 13.sp, lineHeight = 18.sp, color = bw.ink2)
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SecondaryButton(
                    text = stringResource(R.string.invite_copy),
                    onClick = { copyLink(context, info.link) },
                    modifier = Modifier.weight(1f)
                )
                PrimaryButton(
                    text = stringResource(R.string.invite_share),
                    onClick = { shareLink(context, info.link, info.code) },
                    modifier = Modifier.weight(1f)
                )
            }
        }
        if (info.rewarded > 0) {
            Text(
                pluralStringResource(R.plurals.invite_joined, info.rewarded, info.rewarded, info.daysEarned),
                fontSize = 13.sp,
                color = bw.ink2
            )
        }

        if (info.canClaim) {
            if (!showCodeField) {
                Text(
                    stringResource(R.string.invite_have_code),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = bw.ink,
                    modifier = Modifier
                        .clickable { showCodeField = true }
                        .padding(vertical = 8.dp)
                        .testTag("invite_have_code")
                )
            } else {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = state.codeInput,
                        onValueChange = viewModel::onCodeChange,
                        label = { Text(stringResource(R.string.invite_code_label)) },
                        singleLine = true,
                        isError = state.badCode,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters, imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = { viewModel.claim() }),
                        colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = bw.ink, focusedLabelColor = bw.ink, cursorColor = bw.ink),
                        modifier = Modifier.weight(1f).testTag("invite_code_input")
                    )
                    PrimaryButton(
                        text = stringResource(R.string.invite_use),
                        onClick = viewModel::claim,
                        enabled = !state.busy && state.codeInput.isNotBlank()
                    )
                }
            }
        }

        val note = when {
            state.badCode -> stringResource(R.string.invite_msg_bad_code)
            else -> state.outcome?.let { outcomeText(it, info.days) }
        }
        note?.let {
            Text(
                it,
                fontSize = 13.sp,
                lineHeight = 18.sp,
                color = bw.ink,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }
            )
        }
    }
}

@Composable
private fun outcomeText(outcome: ClaimOutcome, days: Int): String = when (outcome) {
    ClaimOutcome.CLAIMED -> pluralStringResource(R.plurals.invite_msg_claimed, days, days)
    ClaimOutcome.NOT_FOUND -> stringResource(R.string.invite_msg_not_found)
    ClaimOutcome.OWN_CODE -> stringResource(R.string.invite_msg_own_code)
    ClaimOutcome.ALREADY_CLAIMED -> stringResource(R.string.invite_msg_already)
    ClaimOutcome.TOO_OLD -> stringResource(R.string.invite_msg_too_old)
    ClaimOutcome.DEVICE_USED -> stringResource(R.string.invite_msg_device)
    ClaimOutcome.INVITER_LIMIT -> stringResource(R.string.invite_msg_inviter_limit)
    ClaimOutcome.NOT_VERIFIED -> stringResource(R.string.invite_msg_verify)
    ClaimOutcome.REFUSED -> stringResource(R.string.invite_msg_refused)
    ClaimOutcome.TRY_LATER -> stringResource(R.string.invite_msg_later)
}

private fun copyLink(context: Context, link: String) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    clipboard.setPrimaryClip(ClipData.newPlainText("Yigly invite", link))
    // Android 13+ shows its own copied note; older versions get a short toast.
    if (android.os.Build.VERSION.SDK_INT < 33) Toast.makeText(context, R.string.invite_copied, Toast.LENGTH_SHORT).show()
}

private fun shareLink(context: Context, link: String, code: String) {
    val text = context.getString(R.string.invite_share_text, link, code)
    val send = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, text)
    }
    context.startActivity(Intent.createChooser(send, context.getString(R.string.invite_share)))
}
