package com.kharagedition.yiglychecker.presentation.assistant

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.annotation.StringRes
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.MAX_REPLY_INTENT
import com.kharagedition.yiglychecker.assistant.ReplyMood
import com.kharagedition.yiglychecker.assistant.ReplyState
import com.kharagedition.yiglychecker.assistant.TextEdit
import com.kharagedition.yiglychecker.assistant.assistantErrorText
import com.kharagedition.yiglychecker.presentation.feedback.FeedbackThumbs
import com.kharagedition.yiglychecker.ui.theme.BwSmallShape
import com.kharagedition.yiglychecker.ui.theme.PrimaryButton
import com.kharagedition.yiglychecker.ui.theme.SecondaryButton
import com.kharagedition.yiglychecker.ui.theme.bw
import com.kharagedition.yiglychecker.ui.theme.textStyleFor

@StringRes
internal fun ReplyMood.labelRes(): Int = when (this) {
    ReplyMood.POSITIVE -> R.string.a_reply_mood_positive
    ReplyMood.NEUTRAL -> R.string.a_reply_mood_neutral
    ReplyMood.DECLINE -> R.string.a_reply_mood_decline
    ReplyMood.RESPECTFUL -> R.string.a_reply_mood_respectful
}

/**
 * The Reply tab (A1, ASSISTANT.md "Reply tab"): the message the user received (from the selection,
 * Paste, or typed), a mood, an optional "What do you want to say?", then **Write replies**. Three
 * reply cards, "↻ 3 more" and **Use**. Nothing is sent before Write replies; the clipboard is read
 * only when Paste is tapped. Never another app's chat.
 *
 * @param canType false where the tab cannot have its own text boxes (the keyboard's ✨ panel types
 *   into the app's field): the message comes from the selection or Paste only, with no "What do you
 *   want to say?".
 */
@Composable
fun ReplyTab(
    controller: AssistantController,
    onWriteText: (TextEdit) -> Boolean,
    onUpgrade: () -> Unit,
    onDone: () -> Unit,
    canType: Boolean = true
) {
    val reply by controller.reply.collectAsState()
    val session by controller.session.state.collectAsState()
    val extrasLock = remember(reply) { controller.extrasLock() }
    val compact = LocalAssistantCompact.current
    val context = LocalContext.current
    val askKeyboard = LocalSheetKeyboard.current
    val windowFocused = LocalWindowInfo.current.isWindowFocused

    // The overlay gives the keyboard back when the tab goes away.
    DisposableEffect(Unit) { onDispose { askKeyboard(false) } }

    // Android lets only the focused window (or the keyboard) read the clipboard: Paste asks for
    // focus first when the read came back empty, then reads once the window has it.
    var pastePending by remember { mutableStateOf(false) }
    LaunchedEffect(pastePending, windowFocused) {
        if (pastePending && windowFocused) {
            pastePending = false
            controller.pasteReplyMessage(readClipboard(context))
        }
    }
    val paste = {
        val clip = readClipboard(context)
        when {
            !clip.isNullOrBlank() -> controller.pasteReplyMessage(clip)
            !windowFocused -> {
                askKeyboard(true)
                pastePending = true
            }
        }
    }

    Column {
        MessageBox(
            message = reply.message,
            canType = canType,
            compact = compact,
            onChange = controller::setReplyMessage,
            onPaste = paste,
            onTouch = { askKeyboard(true) }
        )
        Spacer(Modifier.height(if (compact) 6.dp else 8.dp))
        MoodChips(selected = reply.mood, onSelect = controller::selectReplyMood)
        if (canType && !compact) {
            Spacer(Modifier.height(8.dp))
            IntentBox(intent = reply.intent, onChange = controller::setReplyIntent, onTouch = { askKeyboard(true) })
        }
        Spacer(Modifier.height(if (compact) 6.dp else 10.dp))

        Box(
            modifier = Modifier
                .weight(1f, fill = false)
                .heightIn(min = if (compact) 0.dp else 72.dp)
                .verticalScroll(rememberScrollState())
        ) {
            ReplyResults(reply, extrasLock != null, controller, onUpgrade)
        }

        WriteFailedNote(session)
        Spacer(Modifier.height(if (compact) 6.dp else 10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            val hasResult = reply.current != null && !reply.loading
            if (hasResult) {
                if (extrasLock == null) {
                    SecondaryButton(
                        text = stringResource(R.string.a_reply_more),
                        onClick = controller::moreReplies,
                        modifier = Modifier.weight(1f, fill = false)
                    )
                }
                Spacer(Modifier.weight(1f))
                PrimaryButton(
                    text = stringResource(R.string.a_use),
                    onClick = { if (controller.useReply(onWriteText) != null) onDone() },
                    modifier = Modifier.testTag("reply_use")
                )
            } else {
                Spacer(Modifier.weight(1f))
                PrimaryButton(
                    text = stringResource(R.string.a_reply_write),
                    onClick = {
                        askKeyboard(false)
                        controller.writeReplies()
                    },
                    enabled = reply.canWrite && extrasLock == null && !reply.notAvailable,
                    modifier = Modifier.testTag("reply_write")
                )
            }
        }
    }
}

/** The clipboard's text, or null. Called only from a Paste tap. */
private fun readClipboard(context: Context): String? = try {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    clipboard.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(context)?.toString()
} catch (e: SecurityException) {
    null
}

/** Asks for the keyboard on the first touch, before the text box itself handles it. */
private fun Modifier.onFirstTouch(onTouch: () -> Unit): Modifier = pointerInput(onTouch) {
    awaitEachGesture {
        awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        onTouch()
    }
}

@Composable
private fun MessageBox(
    message: String,
    canType: Boolean,
    compact: Boolean,
    onChange: (String) -> Unit,
    onPaste: () -> Unit,
    onTouch: () -> Unit
) {
    Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(
            Modifier
                .weight(1f)
                .heightIn(min = 44.dp)
                .clip(BwSmallShape)
                .background(bw.paper)
                .border(1.dp, bw.line, BwSmallShape)
                .padding(horizontal = 12.dp, vertical = 10.dp)
        ) {
            val style = textStyleFor(message, SheetBodyStyle).copy(color = bw.ink)
            if (canType) {
                val label = stringResource(R.string.a_reply_message_hint)
                BasicTextField(
                    value = message,
                    onValueChange = onChange,
                    textStyle = style,
                    cursorBrush = SolidColor(bw.ink),
                    maxLines = if (compact) 2 else 4,
                    modifier = Modifier
                        .fillMaxWidth()
                        .onFirstTouch(onTouch)
                        .semantics { contentDescription = label }
                        .testTag("reply_message"),
                    decorationBox = { inner ->
                        if (message.isEmpty()) Text(label, style = SheetBodyStyle, color = bw.ink3)
                        inner()
                    }
                )
            } else {
                Text(
                    text = message.ifEmpty { stringResource(R.string.a_reply_paste_hint) },
                    style = if (message.isEmpty()) SheetBodyStyle else style,
                    color = if (message.isEmpty()) bw.ink3 else bw.ink2,
                    maxLines = if (compact) 2 else 3,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
        SecondaryButton(text = stringResource(R.string.a_reply_paste), onClick = onPaste, modifier = Modifier.testTag("reply_paste"))
    }
    Text(
        text = stringResource(R.string.a_reply_privacy),
        style = SheetSmallStyle,
        color = bw.ink3,
        modifier = Modifier.padding(top = 4.dp)
    )
}

/** Puts [text] on the clipboard (long-press on a reply). */
private fun copyText(context: Context, text: String) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    clipboard.setPrimaryClip(ClipData.newPlainText("Yigly", text))
}

@Composable
private fun IntentBox(intent: String, onChange: (String) -> Unit, onTouch: () -> Unit) {
    val label = stringResource(R.string.a_reply_intent_hint)
    Column {
        Box(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 40.dp)
                .clip(BwSmallShape)
                .background(bw.paper)
                .border(1.dp, bw.line, BwSmallShape)
                .padding(horizontal = 12.dp, vertical = 9.dp)
        ) {
            BasicTextField(
                value = intent,
                onValueChange = { onChange(it.take(MAX_REPLY_INTENT)) },
                textStyle = textStyleFor(intent, SheetBodyStyle).copy(color = bw.ink),
                cursorBrush = SolidColor(bw.ink),
                maxLines = 2,
                modifier = Modifier
                    .fillMaxWidth()
                    .onFirstTouch(onTouch)
                    .semantics { contentDescription = label }
                    .testTag("reply_intent"),
                decorationBox = { inner ->
                    if (intent.isEmpty()) Text(label, style = SheetBodyStyle, color = bw.ink3)
                    inner()
                }
            )
        }
        if (intent.length > MAX_REPLY_INTENT - 50) {
            Text(
                "${intent.length}/$MAX_REPLY_INTENT",
                style = SheetSmallStyle,
                color = bw.ink3,
                modifier = Modifier.align(Alignment.End).padding(top = 2.dp)
            )
        }
    }
}

/** Positive, Neutral, Decline politely, Respectful: one row that scrolls sideways. */
@Composable
private fun MoodChips(selected: ReplyMood, onSelect: (ReplyMood) -> Unit) {
    Row(
        modifier = Modifier.horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        ReplyMood.entries.forEach { mood ->
            val isSelected = mood == selected
            Row(
                modifier = Modifier
                    .height(34.dp)
                    .clip(CircleShape)
                    .background(if (isSelected) bw.ink else bw.panel)
                    .border(1.dp, if (isSelected) bw.ink else bw.line, CircleShape)
                    .selectable(selected = isSelected, role = Role.RadioButton, onClick = { onSelect(mood) })
                    .padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = stringResource(mood.labelRes()),
                    color = if (isSelected) bw.paper else bw.ink2,
                    fontSize = 13.sp,
                    fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 1
                )
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun ReplyResults(reply: ReplyState, locked: Boolean, controller: AssistantController, onUpgrade: () -> Unit) {
    val context = LocalContext.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        when {
            // Words used up: the lock notice, no request.
            locked && reply.planError != null -> PlanLimitNotice(reply.planError, onUpgrade)
            reply.notAvailable -> NoticeCard(
                icon = Icons.Filled.Translate,
                title = stringResource(R.string.a_tibetan_soon_title, stringResource(R.string.a_tab_reply)),
                body = stringResource(R.string.a_tibetan_soon_desc)
            )
            reply.error != null && reply.planError != null -> PlanLimitNotice(reply.planError, onUpgrade)
            reply.error != null -> NoticeCard(
                icon = Icons.Filled.ErrorOutline,
                title = stringResource(R.string.a_reply_error),
                body = assistantErrorText(reply.error),
                actionLabel = stringResource(R.string.a_retry),
                onAction = controller::retryReply
            )
            reply.loading -> SkeletonCards(3)
            reply.replies.isEmpty() -> SheetHint(
                stringResource(if (reply.message.isBlank()) R.string.a_reply_start_hint else R.string.a_reply_ready_hint)
            )
            else -> reply.replies.forEachIndexed { i, text ->
                val label = stringResource(R.string.a_version_of, i + 1, reply.replies.size)
                // Tap chooses the card; long-press copies it (ASSISTANT.md, Reply tab).
                ResultCard(
                    selected = i == reply.index,
                    modifier = Modifier
                        .semantics { contentDescription = "$label. $text" }
                        .combinedClickable(
                            role = Role.RadioButton,
                            onClick = { controller.selectReply(i) },
                            onLongClick = {
                                copyText(context, text)
                                controller.onReplyCopied()
                            }
                        )
                ) {
                    ResultBody(
                        text = { m -> Text(text, style = resultStyle(text), color = bw.ink, modifier = m) },
                        thumbs = { m ->
                            controller.feedback?.let { feedback ->
                                FeedbackThumbs(feedback, remember(reply.origin, reply.replies, i) { controller.replyTarget(i) }, modifier = m)
                            }
                        }
                    )
                }
            }
        }
    }
}
