package com.kharagedition.yiglychecker.presentation.screens.profile.help

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.BuildConfig
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.presentation.screens.profile.GroupLabel
import com.kharagedition.yiglychecker.presentation.screens.profile.LinkRow
import com.kharagedition.yiglychecker.presentation.screens.profile.LinksCard
import com.kharagedition.yiglychecker.presentation.screens.profile.TopBar
import com.kharagedition.yiglychecker.ui.theme.BwTheme
import com.kharagedition.yiglychecker.ui.theme.bw
import com.kharagedition.yiglychecker.ui.theme.textStyleFor
import com.kharagedition.yiglychecker.utils.AppConstant
import com.kharagedition.yiglychecker.utils.AppVersionLine

/**
 * Help and feedback: contact, legal links, FAQ and the version line. Drawn like the Settings screen
 * (docs/design/MOBILE-DESIGN.md): uppercase group labels, white cards of rows, ink text. iOS keeps the
 * same items in Settings › About.
 */
@Composable
fun HelpSupportScreen(onBackClick: () -> Unit) {
    val context = LocalContext.current
    val uriHandler = LocalUriHandler.current
    fun open(url: String) = try { uriHandler.openUri(url) } catch (_: Exception) { /* no browser */ }

    BwTheme {
        Column(
            Modifier
                .fillMaxSize()
                .background(bw.paper)
        ) {
            // Same title as the Settings row that opens this screen.
            TopBar(title = stringResource(R.string.s_help), onBack = onBackClick)
            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp)
                    .navigationBarsPadding(),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                GroupLabel(stringResource(R.string.contact_us))
                LinksCard {
                    LinkRow(stringResource(R.string.send_email), AppConstant.SUPPORT_EMAIL, chevron = false) {
                        emailSupport(context)
                    }
                    HorizontalDivider(color = bw.line)
                    LinkRow(stringResource(R.string.visit_website), null) { open(AppConstant.YiglyWebsite) }
                }

                GroupLabel(stringResource(R.string.legal_section_title))
                LinksCard {
                    LinkRow(stringResource(R.string.privacy_policy), null) { open(AppConstant.YiglyPrivacyPolicy) }
                    HorizontalDivider(color = bw.line)
                    LinkRow(stringResource(R.string.terms_of_service), null) { open(AppConstant.YiglyTOSURL) }
                }

                GroupLabel(stringResource(R.string.faq_title))
                FaqCard(HelpFaq.general)

                GroupLabel(stringResource(R.string.h_faq_premium_title))
                FaqCard(HelpFaq.premium)

                // Under the questions, for whoever did not find their answer.
                LinksCard {
                    LinkRow(
                        stringResource(R.string.h_contact_support),
                        stringResource(R.string.h_contact_support_desc)
                    ) { emailSupport(context) }
                }

                // Version, build and commit date: the same line as iOS Settings › About.
                val version = AppVersionLine.version(BuildConfig.VERSION_NAME, BuildConfig.VERSION_CODE)
                val date = AppVersionLine.date(BuildConfig.BUILD_DATE)
                val line = if (date != null) stringResource(R.string.version_updated_format, version, date)
                else stringResource(R.string.version_format, version)
                Text(
                    text = line,
                    style = textStyleFor(line, TextStyle(fontSize = 13.sp, lineHeight = 18.sp)),
                    color = bw.ink3,
                    modifier = Modifier
                        .padding(start = 4.dp, top = 4.dp)
                        .testTag("app_version_line")
                )
                Spacer(Modifier.height(8.dp))
            }
        }
    }
}

/** Opens the user's email app to the support address; nothing happens if there is none. */
private fun emailSupport(context: Context) {
    val intent = Intent(Intent.ACTION_SENDTO).apply {
        data = Uri.parse("mailto:${AppConstant.SUPPORT_EMAIL}")
        // Same subject pattern as iOS ("Yigly Checker for iOS"), so support can tell them apart.
        putExtra(Intent.EXTRA_SUBJECT, HelpFaq.SUPPORT_SUBJECT)
    }
    try { context.startActivity(intent) } catch (_: Exception) { /* no email app */ }
}

@Composable
private fun FaqCard(entries: List<FaqEntry>) {
    LinksCard {
        entries.forEachIndexed { i, e ->
            if (i > 0) HorizontalDivider(color = bw.line)
            key(e.question) { FaqItem(stringResource(e.question), stringResource(e.answer)) }
        }
    }
}

@Composable
private fun FaqItem(question: String, answer: String) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    Column(
        Modifier
            .fillMaxWidth()
            .clickable { expanded = !expanded }
            .heightIn(min = 52.dp)
            .padding(vertical = 10.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                question,
                style = textStyleFor(question, TextStyle(fontSize = 15.sp, lineHeight = 21.sp)),
                color = bw.ink,
                modifier = Modifier.weight(1f)
            )
            Icon(
                if (expanded) Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                contentDescription = null,
                tint = bw.ink3
            )
        }
        AnimatedVisibility(visible = expanded, enter = expandVertically(), exit = shrinkVertically()) {
            Text(
                answer,
                style = textStyleFor(answer, TextStyle(fontSize = 13.sp, lineHeight = 19.sp)),
                color = bw.ink2,
                modifier = Modifier.padding(top = 6.dp)
            )
        }
    }
}
