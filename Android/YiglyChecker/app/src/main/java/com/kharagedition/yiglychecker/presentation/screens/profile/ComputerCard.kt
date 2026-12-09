package com.kharagedition.yiglychecker.presentation.screens.profile

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.widget.Toast
import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.ui.theme.PrimaryButton
import com.kharagedition.yiglychecker.ui.theme.SecondaryButton
import com.kharagedition.yiglychecker.ui.theme.bw
import com.kharagedition.yiglychecker.utils.AppConstant

/**
 * "Get Yigly on your computer" (docs/design/KEYBOARD-FEATURE-PLAN.md, H4). Phone users copy or share
 * the website's desktop link to open it on their computer.
 *
 * Honesty rule: only the account, the plan and the personal dictionary are the same in every app.
 * Settings and history do not sync, so the card never says they do.
 */
object ComputerCard {
    /** Desktop apps that exist today. Add MAC only once the Mac app can be downloaded. */
    enum class Platform(@StringRes val label: Int) { WINDOWS(R.string.cc_windows) }

    val platforms: List<Platform> = listOf(Platform.WINDOWS)

    val link: String = AppConstant.DesktopDownloadUrl

    /** The text the Share sheet sends: one line and the link. */
    fun shareText(intro: String): String = "$intro\n$link"
}

@Composable
fun ComputerCardSection() {
    val context = LocalContext.current
    val platforms = ComputerCard.platforms.map { stringResource(it.label) }.joinToString(", ")
    val shareIntro = stringResource(R.string.cc_share_text)
    val shareTitle = stringResource(R.string.cc_share)
    val copied = stringResource(R.string.cc_copied)
    SectionCard(
        title = stringResource(R.string.cc_title),
        subtitle = stringResource(R.string.cc_available_on, platforms),
        modifier = Modifier.testTag("computer_card")
    ) {
        BodyText(stringResource(R.string.cc_same_everywhere))
        BodyText(ComputerCard.link, Modifier.padding(top = 8.dp), color = bw.ink3)
        Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PrimaryButton(stringResource(R.string.cc_copy), onClick = { copyLink(context, copied) })
            SecondaryButton(shareTitle, onClick = { shareLink(context, ComputerCard.shareText(shareIntro), shareTitle) })
        }
    }
}

private fun copyLink(context: Context, copiedMessage: String) {
    val clipboard = context.getSystemService(ClipboardManager::class.java) ?: return
    clipboard.setPrimaryClip(ClipData.newPlainText("Yigly", ComputerCard.link))
    // Android 13 and later show their own "Copied" confirmation.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
        Toast.makeText(context, copiedMessage, Toast.LENGTH_SHORT).show()
    }
}

private fun shareLink(context: Context, text: String, title: String) {
    val send = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, text)
    }
    try { context.startActivity(Intent.createChooser(send, title)) } catch (_: Exception) { /* nothing can share */ }
}
