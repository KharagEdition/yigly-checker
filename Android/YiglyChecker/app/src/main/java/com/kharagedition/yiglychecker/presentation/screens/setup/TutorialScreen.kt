package com.kharagedition.yiglychecker.presentation.screens.setup

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.CheckSession
import com.kharagedition.yiglychecker.assistant.PillState
import com.kharagedition.yiglychecker.data.local.OverlaySettings
import com.kharagedition.yiglychecker.data.repository.DemoAssistantRepository
import com.kharagedition.yiglychecker.presentation.assistant.AssistantPill
import com.kharagedition.yiglychecker.presentation.assistant.AssistantSheet
import com.kharagedition.yiglychecker.presentation.components.YiglyButton
import com.kharagedition.yiglychecker.ui.theme.TibetanFontFamily
import com.kharagedition.yiglychecker.ui.theme.extra
import kotlinx.coroutines.delay

private const val DEMO_TEXT = "ཁྱེད་རངསྐུ་གཟགས་བདེ་པོ་ཡིན་ནམ། ང་ཡིག་ཆ་ཞིག་བྲིས་སོང་།"

/**
 * "Try it here": a demo message with mistakes in it, the real floating pill and the real assistant
 * sheet, running on canned answers (no account or internet needed). People learn the gesture before
 * they meet it in another app.
 */
@Composable
fun TutorialScreen(onFinish: () -> Unit) {
    val scope = rememberCoroutineScope()
    val explanations = mapOf(
        "རངསྐུ" to stringResource(R.string.s_demo_tsheg),
        "གཟགས" to stringResource(R.string.s_demo_zhabkyu),
        "ང་ཡིག་ཆ" to stringResource(R.string.s_demo_agent),
    )
    val demo = remember { DemoAssistantRepository(latencyMillis = 500, explanations = explanations) }
    val session = remember { CheckSession(demo, scope, debounceMillis = 700).also { it.autoCheck = true } }
    val controller = remember { AssistantController(demo, session, scope, isPaid = { false }) }
    val pillState = remember { PillState(session, scope) }
    DisposableEffect(Unit) { onDispose { pillState.stop() } }

    LaunchedEffect(Unit) { session.setText(DEMO_TEXT) }

    val state by session.state.collectAsState()
    val pill by pillState.content.collectAsState()
    var showSheet by remember { mutableStateOf(false) }
    var showTip by remember { mutableStateOf(false) }
    LaunchedEffect(state.issues.isNotEmpty()) {
        if (state.issues.isNotEmpty()) {
            delay(500)
            showTip = true
        }
    }

    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Box(Modifier.fillMaxSize()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .statusBarsPadding()
                    .navigationBarsPadding()
                    .padding(horizontal = 24.dp, vertical = 12.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().height(44.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = stringResource(R.string.s_setup_step, 2, 2),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    TextButton(onClick = onFinish) {
                        Text(stringResource(R.string.s_skip), color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }

                Text(
                    stringResource(R.string.s_try_title),
                    style = MaterialTheme.typography.headlineMedium,
                    modifier = Modifier.padding(top = 12.dp)
                )
                Text(
                    stringResource(R.string.s_try_sub),
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 8.dp, bottom = 24.dp)
                )

                Text(
                    stringResource(R.string.s_demo_label),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(bottom = 6.dp)
                )
                DemoField(text = state.text, issues = state.issues.map { it.start to it.end })

                // The pill rests on the right edge, like it does in a real app.
                Box(modifier = Modifier.fillMaxWidth().padding(top = 20.dp), contentAlignment = Alignment.CenterEnd) {
                    AssistantPill(
                        content = pill,
                        settings = OverlaySettings(),
                        flatSideIsRight = true,
                        modifier = Modifier
                            .clip(RoundedCornerShape(topStart = 50.dp, bottomStart = 50.dp))
                            .clickable { showSheet = true; showTip = false; controller.onSheetOpened() }
                    )
                }

                AnimatedVisibility(
                    visible = showTip && !showSheet,
                    enter = fadeIn(tween(300)) + slideInVertically(tween(300)) { it / 3 },
                    exit = fadeOut(tween(150)),
                    modifier = Modifier.align(Alignment.End).padding(top = 12.dp)
                ) {
                    Column(
                        modifier = Modifier
                            .widthIn(max = 250.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(MaterialTheme.colorScheme.onBackground)
                            .padding(14.dp)
                    ) {
                        Text(stringResource(R.string.s_tip_title), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.background)
                        Text(
                            stringResource(R.string.s_tip_body),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.background.copy(alpha = 0.8f),
                            modifier = Modifier.padding(top = 4.dp)
                        )
                    }
                }

                Spacer(Modifier.weight(1f))
                Text(
                    stringResource(R.string.s_demo_note),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(bottom = 12.dp)
                )
                YiglyButton(
                    text = stringResource(R.string.s_finish),
                    onClick = onFinish,
                    modifier = Modifier.fillMaxWidth()
                )
            }

            if (showSheet) {
                AssistantSheet(
                    controller = controller,
                    onWriteText = { true }, // the session holds the new text; the field below follows it
                    onUpgrade = { showSheet = false },
                    onClose = { showSheet = false }
                )
            }
        }
    }
}

/** The demo text with each mistake highlighted. */
@Composable
private fun DemoField(text: String, issues: List<Pair<Int, Int>>) {
    val bg = MaterialTheme.colorScheme.errorContainer
    val annotated = remember(text, issues, bg) {
        buildAnnotatedString {
            var pos = 0
            for ((start, end) in issues.sortedBy { it.first }) {
                val s = start.coerceIn(pos, text.length)
                val e = end.coerceIn(s, text.length)
                append(text.substring(pos, s))
                // An insertion has no characters of its own, so mark the syllable it belongs to.
                val markEnd = if (e == s) (text.indexOf('་', s).let { if (it < 0) text.length else it + 1 }) else e
                withStyle(SpanStyle(background = bg, textDecoration = TextDecoration.Underline)) {
                    append(text.substring(s, markEnd.coerceAtMost(text.length)))
                }
                pos = markEnd.coerceAtMost(text.length)
            }
            if (pos < text.length) append(text.substring(pos))
        }
    }
    Text(
        text = annotated,
        style = MaterialTheme.typography.titleLarge.copy(fontFamily = TibetanFontFamily, fontSize = 22.sp, lineHeight = 44.sp),
        color = MaterialTheme.colorScheme.onSurface,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 120.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.extra.card)
            .border(2.dp, MaterialTheme.colorScheme.primary, RoundedCornerShape(16.dp))
            .padding(horizontal = 16.dp, vertical = 14.dp)
    )
}
