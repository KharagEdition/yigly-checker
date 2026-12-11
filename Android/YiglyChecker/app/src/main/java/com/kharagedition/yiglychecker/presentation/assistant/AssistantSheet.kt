package com.kharagedition.yiglychecker.presentation.assistant

import androidx.annotation.StringRes
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.WorkspacePremium
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.TextEdit
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.AssistantTab
import com.kharagedition.yiglychecker.presentation.components.BetaBadge
import com.kharagedition.yiglychecker.presentation.components.betaDescription
import com.kharagedition.yiglychecker.presentation.components.isBeta
import com.kharagedition.yiglychecker.presentation.feedback.FeedbackSheetHost
import com.kharagedition.yiglychecker.ui.theme.BwTheme
import com.kharagedition.yiglychecker.ui.theme.bw
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@StringRes
internal fun AssistantTab.labelRes(): Int = when (this) {
    AssistantTab.REVIEW -> R.string.a_tab_review
    AssistantTab.REWRITE -> R.string.a_tab_rewrite
    AssistantTab.REPLY -> R.string.a_tab_reply
    AssistantTab.HUMANIZE -> R.string.a_tab_humanize
    AssistantTab.TRANSLATE -> R.string.a_tab_translate
    AssistantTab.MORE -> R.string.a_tab_more
}

/**
 * The bottom sheet opened from the floating pill (and the in-app editor): one sheet, five tabs
 * (Review · Rewrite · Reply · Humanize · Translate), in the black-and-white look of docs/design/ASSISTANT.md.
 * Works the same inside the accessibility overlay and inside the app (editor, tutorial).
 *
 * @param onWriteText writes one [TextEdit] into the field being edited; false when it could not.
 * @param onUpgrade opens the plan screen (Premium features).
 * @param onOpenProfile opens the Profile ("My voice" for Humanize); null where the host can't.
 * @param onClose called after the closing animation has finished.
 * @param onFeedbackOpen the "What went wrong?" sheet opened (true) or closed: the floating
 *   assistant's window takes keyboard focus meanwhile, for the comment box.
 */
@Composable
fun AssistantSheet(
    controller: AssistantController,
    onWriteText: (TextEdit) -> Boolean,
    onUpgrade: () -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    onOpenProfile: (() -> Unit)? = null,
    onFeedbackOpen: (Boolean) -> Unit = {}
) {
    val tab by controller.tab.collectAsState()
    var visible by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    var dragTotal by remember { mutableFloatStateOf(0f) }
    // The window needs focus while the feedback comment box or a tab's text box (Reply) is in use.
    var feedbackFocus by remember { mutableStateOf(false) }
    var typingFocus by remember { mutableStateOf(false) }
    val askKeyboard: (Boolean) -> Unit = remember(onFeedbackOpen) {
        { want ->
            if (typingFocus != want) {
                typingFocus = want
                onFeedbackOpen(feedbackFocus || typingFocus)
            }
        }
    }

    LaunchedEffect(Unit) { visible = true }

    fun close() {
        if (!visible) return
        // An open 👎 sheet still sends the bare 👎.
        controller.feedback?.dismiss()
        scope.launch {
            visible = false
            delay(260)
            onClose()
        }
    }

    val scrimAlpha by animateFloatAsState(
        targetValue = if (visible) 0.4f else 0f,
        animationSpec = tween(250),
        label = "scrim"
    )

    BwTheme {
        BoxWithConstraints(
            modifier = modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = scrimAlpha))
                .clickable(indication = null, interactionSource = remember { MutableInteractionSource() }) { close() }
        ) {
            val maxSheetHeight = maxHeight * 0.86f

            AnimatedVisibility(
                visible = visible,
                modifier = Modifier.align(Alignment.BottomCenter),
                enter = slideInVertically(spring(dampingRatio = 0.82f, stiffness = Spring.StiffnessMediumLow)) { it },
                exit = slideOutVertically(tween(220)) { it }
            ) {
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 360.dp, max = maxSheetHeight)
                        .clickable(indication = null, interactionSource = remember { MutableInteractionSource() }) { }
                        .pointerInput(Unit) {
                            detectVerticalDragGestures(
                                onDragStart = { dragTotal = 0f },
                                onDragEnd = { if (dragTotal > 140f) close() },
                                onVerticalDrag = { _, amount -> dragTotal += amount }
                            )
                        }
                        .animateContentSize(spring(dampingRatio = 0.9f, stiffness = Spring.StiffnessMedium)),
                    shape = RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp),
                    color = bw.panel,
                    contentColor = bw.ink,
                    shadowElevation = 16.dp
                ) {
                    Column(
                        modifier = Modifier
                            .navigationBarsPadding()
                            .padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 16.dp)
                    ) {
                        // The grip.
                        Box(
                            modifier = Modifier
                                .align(Alignment.CenterHorizontally)
                                .size(width = 36.dp, height = 4.dp)
                                .clip(RoundedCornerShape(2.dp))
                                .background(bw.line)
                        )
                        Spacer(Modifier.height(6.dp))
                        Tabs(
                            tab = tab,
                            showCrown = !controller.isPaidUser(),
                            onTab = controller::openTab,
                            onClose = ::close
                        )
                        Spacer(Modifier.height(12.dp))

                        AnimatedContent(
                            targetState = tab,
                            transitionSpec = { fadeIn(tween(180)) togetherWith fadeOut(tween(120)) },
                            label = "tabContent",
                            modifier = Modifier.weight(1f, fill = false)
                        ) { current ->
                            CompositionLocalProvider(LocalSheetKeyboard provides askKeyboard) {
                                when (current) {
                                    AssistantTab.REVIEW -> ReviewTab(controller, onWriteText, onUpgrade, onDone = ::close)
                                    AssistantTab.REWRITE -> RewriteTab(controller, onWriteText, onUpgrade, onDone = ::close)
                                    AssistantTab.REPLY -> ReplyTab(controller, onWriteText, onUpgrade, onDone = ::close)
                                    AssistantTab.HUMANIZE -> HumanizeTab(controller, onWriteText, onUpgrade, onOpenProfile, onDone = ::close)
                                    AssistantTab.TRANSLATE -> TranslateTab(controller, onWriteText, onUpgrade, onDone = ::close)
                                    AssistantTab.MORE -> MoreTab(controller, onWriteText, onUpgrade, onDone = ::close)
                                }
                            }
                        }
                    }
                }
            }

            // "What went wrong?" slides up over the sheet.
            controller.feedback?.let { feedback ->
                FeedbackSheetHost(feedback, onOpenChange = { open ->
                    feedbackFocus = open
                    onFeedbackOpen(feedbackFocus || typingFocus)
                })
            }
        }
    }
}

/** Underlined tabs: the selected one in `ink` with a 2 dp underline, the others `ink-3`; a 1 dp rule below. */
@Composable
private fun Tabs(tab: AssistantTab, showCrown: Boolean, onTab: (AssistantTab) -> Unit, onClose: () -> Unit) {
    Column {
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
            Row(
                modifier = Modifier
                    .weight(1f)
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(18.dp),
                verticalAlignment = Alignment.Bottom
            ) {
                AssistantTab.entries.forEach { t ->
                    TabButton(
                        label = stringResource(t.labelRes()),
                        selected = t == tab,
                        crown = showCrown && t == AssistantTab.HUMANIZE,
                        beta = t.isBeta
                    ) { onTab(t) }
                }
            }
            IconButton(onClick = onClose, modifier = Modifier.size(40.dp)) {
                Icon(Icons.Filled.Close, contentDescription = stringResource(R.string.a_close), tint = bw.ink3)
            }
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(bw.line))
    }
}

@Composable
private fun TabButton(label: String, selected: Boolean, crown: Boolean, beta: Boolean, onClick: () -> Unit) {
    val premium = stringResource(R.string.a_premium)
    // "Translate, beta" (and ", Premium" after it when locked).
    val spoken = if (beta) betaDescription(label) else label
    // The tab row scrolls: a tab the sheet opened on (Translate, Humanize) may start off screen
    // now that the tabs carry Beta pills, so bring the chosen one into view.
    val intoView = remember { BringIntoViewRequester() }
    LaunchedEffect(selected) { if (selected) intoView.bringIntoView() }
    Column(
        modifier = Modifier
            .bringIntoViewRequester(intoView)
            // The underline spans the tab's own width.
            .width(IntrinsicSize.Max)
            .clickable(onClick = onClick)
            .semantics {
                role = Role.Tab
                this.selected = selected
                if (crown) contentDescription = "$spoken, $premium"
                else if (beta) contentDescription = spoken
            }
            .heightIn(min = 40.dp),
        verticalArrangement = Arrangement.Bottom
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(horizontal = 2.dp, vertical = 9.dp)
        ) {
            Text(
                text = label,
                fontSize = 14.sp,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                color = if (selected) bw.ink else bw.ink3,
                maxLines = 1
            )
            if (beta) {
                Spacer(Modifier.width(4.dp))
                BetaBadge(color = bw.ink3)
            }
            if (crown) {
                Spacer(Modifier.width(3.dp))
                Icon(Icons.Filled.WorkspacePremium, contentDescription = null, tint = bw.ink3, modifier = Modifier.size(13.dp))
            }
        }
        Box(
            Modifier
                .fillMaxWidth()
                .height(2.dp)
                .background(if (selected) bw.ink else Color.Transparent)
        )
    }
}
