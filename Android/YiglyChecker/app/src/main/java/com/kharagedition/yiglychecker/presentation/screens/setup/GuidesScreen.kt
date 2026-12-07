package com.kharagedition.yiglychecker.presentation.screens.setup

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.TouchApp
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.presentation.screens.profile.GroupLabel
import com.kharagedition.yiglychecker.presentation.screens.profile.TopBar
import com.kharagedition.yiglychecker.ui.theme.BwSmallShape
import com.kharagedition.yiglychecker.ui.theme.BwTheme
import com.kharagedition.yiglychecker.ui.theme.CardShape
import com.kharagedition.yiglychecker.ui.theme.bw
import com.kharagedition.yiglychecker.ui.theme.textStyleFor

/**
 * Settings › Guides (docs/design/KEYBOARD-FEATURE-PLAN.md, H2). First the hands-on "Try it here" demo
 * (the [TutorialScreen]), then the guide videos from [Guides]: a card with a still, the title and the
 * length, opening the video in the browser. Guides without a recording are hidden.
 */
@Composable
fun GuidesScreen(onBackClick: () -> Unit, onTryItClick: () -> Unit) {
    val uriHandler = LocalUriHandler.current
    val language = LocalConfiguration.current.locales[0].language
    val videos = Guides.visible(language)

    BwTheme {
        Column(
            Modifier
                .fillMaxSize()
                .background(bw.paper)
        ) {
            TopBar(title = stringResource(R.string.g_title), onBack = onBackClick)
            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp)
                    .navigationBarsPadding(),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                TryItCard(onTryItClick)

                GroupLabel(stringResource(R.string.g_videos))
                if (videos.isEmpty()) {
                    Text(
                        stringResource(R.string.g_videos_soon),
                        style = styled(stringResource(R.string.g_videos_soon), 13, 18),
                        color = bw.ink3,
                        modifier = Modifier.padding(start = 4.dp)
                    )
                } else {
                    videos.forEachIndexed { i, (guide, link) ->
                        GuideCard(guide, big = i == 0) {
                            try { uriHandler.openUri(link) } catch (_: Exception) { /* no browser */ }
                        }
                    }
                }
                Spacer(Modifier.height(8.dp))
            }
        }
    }
}

private fun styled(text: String, size: Int, line: Int, weight: FontWeight? = null) =
    textStyleFor(text, TextStyle(fontSize = size.sp, lineHeight = line.sp, fontWeight = weight))

@Composable
private fun TryItCard(onClick: () -> Unit) {
    val title = stringResource(R.string.g_try_title)
    val desc = stringResource(R.string.g_try_desc)
    Row(
        Modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(bw.panel)
            .border(1.dp, bw.line, CardShape)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Box(
            Modifier
                .size(44.dp)
                .clip(BwSmallShape)
                .background(bw.ink),
            contentAlignment = Alignment.Center
        ) { Icon(Icons.Filled.TouchApp, null, tint = bw.paper) }
        Column(Modifier.weight(1f)) {
            Text(title, style = styled(title, 15, 21, FontWeight.SemiBold), color = bw.ink)
            Text(desc, style = styled(desc, 13, 18), color = bw.ink2)
        }
    }
}

/** A video: still image (or a plain tile), title and length. The first one is shown large. */
@Composable
private fun GuideCard(guide: Guide, big: Boolean, onClick: () -> Unit) {
    val title = stringResource(guide.title)
    val length = Guides.length(guide.seconds)
    @Composable
    fun Still(modifier: Modifier) {
        Box(modifier.clip(BwSmallShape).background(bw.line), contentAlignment = Alignment.Center) {
            if (Guides.isHttps(guide.imageUrl)) {
                AsyncImage(model = guide.imageUrl, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            }
            Box(
                Modifier.size(36.dp).clip(BwSmallShape).background(bw.ink.copy(alpha = 0.75f)),
                contentAlignment = Alignment.Center
            ) { Icon(Icons.Filled.PlayArrow, null, tint = bw.paper) }
        }
    }
    val card = Modifier
        .fillMaxWidth()
        .clip(CardShape)
        .background(bw.panel)
        .border(1.dp, bw.line, CardShape)
        .clickable(role = Role.Button, onClick = onClick)
        .padding(12.dp)
    if (big) {
        Column(card) {
            Still(Modifier.fillMaxWidth().aspectRatio(16f / 9f))
            Text(title, style = styled(title, 15, 21, FontWeight.SemiBold), color = bw.ink, modifier = Modifier.padding(top = 10.dp))
            Text(length, fontSize = 13.sp, color = bw.ink3)
        }
    } else {
        Row(card, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Still(Modifier.width(112.dp).aspectRatio(16f / 9f))
            Column(Modifier.weight(1f)) {
                Text(title, style = styled(title, 15, 21, FontWeight.Medium), color = bw.ink)
                Text(length, fontSize = 13.sp, color = bw.ink3)
            }
        }
    }
}
