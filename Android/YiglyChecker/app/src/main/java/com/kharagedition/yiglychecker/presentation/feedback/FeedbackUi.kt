package com.kharagedition.yiglychecker.presentation.feedback

import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.annotation.StringRes
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ThumbDown
import androidx.compose.material.icons.filled.ThumbUp
import androidx.compose.material.icons.outlined.ThumbDown
import androidx.compose.material.icons.outlined.ThumbUp
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.FeedbackDraft
import com.kharagedition.yiglychecker.assistant.FeedbackEntry
import com.kharagedition.yiglychecker.assistant.FeedbackSession
import com.kharagedition.yiglychecker.data.feedback.FeedbackFeature
import com.kharagedition.yiglychecker.data.feedback.FeedbackIssue
import com.kharagedition.yiglychecker.data.feedback.FeedbackRating
import com.kharagedition.yiglychecker.data.feedback.FeedbackTarget
import com.kharagedition.yiglychecker.presentation.screens.profile.ChipGroup
import com.kharagedition.yiglychecker.presentation.screens.profile.InkChip
import com.kharagedition.yiglychecker.presentation.screens.profile.InkTextField
import com.kharagedition.yiglychecker.ui.theme.PrimaryButton
import com.kharagedition.yiglychecker.ui.theme.SecondaryButton
import com.kharagedition.yiglychecker.ui.theme.bw

private val TitleStyle = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 18.sp, lineHeight = 24.sp)
private val LabelStyle = TextStyle(fontWeight = FontWeight.Medium, fontSize = 13.sp, lineHeight = 18.sp)
private val SmallStyle = TextStyle(fontSize = 12.5.sp, lineHeight = 17.sp)

@StringRes
fun FeedbackIssue.labelRes(): Int = when (this) {
    FeedbackIssue.WRONG_CORRECTION -> R.string.f_issue_wrong_correction
    FeedbackIssue.MISSED_ERROR -> R.string.f_issue_missed_error
    FeedbackIssue.WRONG_TRANSLATION -> R.string.f_issue_wrong_translation
    FeedbackIssue.CHANGED_MEANING -> R.string.f_issue_changed_meaning
    FeedbackIssue.UNNATURAL -> R.string.f_issue_unnatural
    FeedbackIssue.BAD_TIBETAN -> R.string.f_issue_bad_tibetan
    FeedbackIssue.WRONG_LANGUAGE -> R.string.f_issue_wrong_language
    FeedbackIssue.TOO_SLOW -> R.string.f_issue_too_slow
    FeedbackIssue.OFFENSIVE -> R.string.f_issue_offensive
    FeedbackIssue.APP_BUG -> R.string.f_issue_app_bug
    FeedbackIssue.OTHER -> R.string.f_issue_other
}

/** "What it's about" on Report a problem. */
@StringRes
fun FeedbackFeature.aboutRes(): Int = when (this) {
    FeedbackFeature.GRAMMAR -> R.string.f_about_grammar
    FeedbackFeature.TONE -> R.string.f_about_rewrite
    FeedbackFeature.HUMANIZE -> R.string.f_about_humanize
    FeedbackFeature.TRANSLATION -> R.string.f_about_translate
    FeedbackFeature.CONTENT -> R.string.f_about_write
    FeedbackFeature.REPLY -> R.string.a_tab_reply
    FeedbackFeature.ASSIST -> R.string.a_tab_more
    FeedbackFeature.KEYBOARD -> R.string.f_about_keyboard
    FeedbackFeature.GENERAL -> R.string.f_about_other
}

/**
 * The small outlined 👍 / 👎 pair under an AI result. 👍 sends at once and says "Thanks!" for 2 s;
 * 👎 opens "What went wrong?". Once rated, the chosen icon stays filled and the pair is disabled.
 * Shows nothing while there is no result ([target] null).
 */
@Composable
fun FeedbackThumbs(feedback: FeedbackSession, target: FeedbackTarget?, modifier: Modifier = Modifier) {
    if (target == null) return
    val ratings by feedback.ratings.collectAsState()
    val thanks by feedback.thanks.collectAsState()
    val rating = ratings[target.key]
    LaunchedEffect(target.key) { feedback.promptShown(target) }

    Row(modifier = modifier, verticalAlignment = Alignment.CenterVertically) {
        ThumbButton(
            filled = rating == FeedbackRating.UP,
            enabled = rating == null,
            up = true,
            label = stringResource(R.string.f_thumbs_up)
        ) { feedback.thumbsUp(target) }
        ThumbButton(
            filled = rating == FeedbackRating.DOWN,
            enabled = rating == null,
            up = false,
            label = stringResource(R.string.f_thumbs_down)
        ) { feedback.thumbsDown(target) }
        AnimatedVisibility(visible = thanks == target.key, enter = fadeIn(), exit = fadeOut()) {
            Text(stringResource(R.string.f_thanks), style = SmallStyle, color = bw.ink3, modifier = Modifier.padding(start = 4.dp))
        }
    }
}

@Composable
private fun ThumbButton(filled: Boolean, enabled: Boolean, up: Boolean, label: String, onClick: () -> Unit) {
    val icon = when {
        up && filled -> Icons.Filled.ThumbUp
        up -> Icons.Outlined.ThumbUp
        filled -> Icons.Filled.ThumbDown
        else -> Icons.Outlined.ThumbDown
    }
    IconButton(onClick = onClick, enabled = enabled, modifier = Modifier.size(36.dp)) {
        Icon(icon, contentDescription = label, tint = if (filled) bw.ink else bw.ink3, modifier = Modifier.size(17.dp))
    }
}

/** The quiet "Wrong suggestion?" text button on a grammar suggestion card. */
@Composable
fun WrongSuggestionButton(onClick: () -> Unit, modifier: Modifier = Modifier) {
    QuietTextButton(stringResource(R.string.f_wrong_suggestion), onClick, modifier)
}

/**
 * Thumbs for a finished grammar check plus the quiet "Report a problem with this check" button that
 * opens the full report (docs/design/FEEDBACK-AND-TRACKING.md, 1.5). [target] is the check the thumbs
 * rate; [onReport] opens the report. Shows nothing while there is no finished check ([target] null).
 */
@Composable
fun GrammarCheckFeedback(
    feedback: FeedbackSession,
    target: FeedbackTarget?,
    onReport: (() -> Unit)?,
    modifier: Modifier = Modifier
) {
    if (target == null) return
    Row(modifier = modifier, verticalAlignment = Alignment.CenterVertically) {
        FeedbackThumbs(feedback, target)
        if (onReport != null) {
            Spacer(Modifier.width(2.dp))
            QuietTextButton(stringResource(R.string.f_report_check), onReport)
        }
    }
}

/** A quiet text button: small `ink-3` text, no outline. */
@Composable
private fun QuietTextButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Text(
        text = text,
        style = SmallStyle,
        color = bw.ink3,
        modifier = modifier
            .clip(RoundedCornerShape(6.dp))
            .clickable(role = Role.Button, onClick = onClick)
            .heightIn(min = 32.dp)
            .padding(horizontal = 4.dp, vertical = 8.dp)
    )
}

/**
 * The "What went wrong?" / "Report a problem" bottom sheet, drawn on top of whatever is behind it
 * (it works inside the floating assistant's overlay window, where dialogs can't open).
 * [onOpenChange] says when it opens and closes, so an overlay can take keyboard focus for the comment.
 */
@Composable
fun FeedbackSheetHost(
    feedback: FeedbackSession,
    modifier: Modifier = Modifier,
    onOpenChange: (Boolean) -> Unit = {}
) {
    val draft by feedback.draft.collectAsState()
    val open = draft != null
    LaunchedEffect(open) { onOpenChange(open) }
    // The overlay window of the floating assistant has no back dispatcher.
    if (open && LocalOnBackPressedDispatcherOwner.current != null) BackHandler { feedback.dismiss() }

    Box(modifier.fillMaxSize()) {
        AnimatedVisibility(visible = open, enter = fadeIn(tween(200)), exit = fadeOut(tween(150))) {
            Box(
                Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.35f))
                    .clickable(indication = null, interactionSource = remember { MutableInteractionSource() }) { feedback.dismiss() }
            )
        }
        AnimatedVisibility(
            visible = open,
            modifier = Modifier.align(Alignment.BottomCenter),
            enter = slideInVertically(tween(240)) { it },
            exit = slideOutVertically(tween(200)) { it }
        ) {
            // Keep showing the last draft while it slides away.
            val shown = remember { mutableLast<FeedbackDraft>() }
            val d = draft?.also { shown.value = it } ?: shown.value ?: return@AnimatedVisibility
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .imePadding()
                    .clickable(indication = null, interactionSource = remember { MutableInteractionSource() }) { },
                shape = RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp),
                color = bw.panel,
                contentColor = bw.ink,
                shadowElevation = 16.dp
            ) {
                SheetContent(d, feedback)
            }
        }
    }
}

private class Last<T>(var value: T? = null)

private fun <T> mutableLast() = Last<T>()

@Composable
private fun SheetContent(draft: FeedbackDraft, feedback: FeedbackSession) {
    val report = draft.entry == FeedbackEntry.REPORT
    val check = draft.entry == FeedbackEntry.CHECK
    Column(
        Modifier
            .navigationBarsPadding()
            .heightIn(max = 620.dp)
            .verticalScroll(rememberScrollState())
            .padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 16.dp)
    ) {
        Box(
            Modifier
                .align(Alignment.CenterHorizontally)
                .size(width = 36.dp, height = 4.dp)
                .clip(RoundedCornerShape(2.dp))
                .background(bw.line)
        )
        Spacer(Modifier.height(12.dp))
        Text(
            stringResource(
                when {
                    report -> R.string.f_report_title
                    check -> R.string.f_check_report_title
                    else -> R.string.f_sheet_title
                }
            ),
            style = TitleStyle,
            color = bw.ink,
            modifier = Modifier.semantics { heading() }
        )

        if (report) {
            Spacer(Modifier.height(14.dp))
            Text(stringResource(R.string.f_report_about), style = LabelStyle, color = bw.ink2)
            Spacer(Modifier.height(8.dp))
            ChipGroup {
                REPORT_FEATURES.forEach { feature ->
                    InkChip(stringResource(feature.aboutRes()), selected = draft.target.feature == feature, single = true) {
                        feedback.setFeature(feature)
                    }
                }
            }
        }

        Spacer(Modifier.height(14.dp))
        ChipGroup {
            draft.issueChoices.forEach { issue ->
                InkChip(stringResource(issue.labelRes()), selected = issue in draft.issues, single = false) {
                    feedback.toggleIssue(issue)
                }
            }
        }

        Spacer(Modifier.height(14.dp))
        val commentHint = stringResource(if (draft.commentRequired) R.string.f_report_comment_hint else R.string.f_comment_hint)
        InkTextField(
            value = draft.comment,
            onValueChange = feedback::setComment,
            placeholder = commentHint,
            minLines = 3,
            label = commentHint
        )

        // "What should it be?" — what the result should have been. Pre-filled with the text on the check
        // report so it can be corrected in place; empty under a 👎.
        if (draft.offersExpectedText) {
            Spacer(Modifier.height(10.dp))
            InkTextField(
                value = draft.expectedText,
                onValueChange = feedback::setExpectedText,
                placeholder = stringResource(R.string.f_expected_hint),
                minLines = if (check) 3 else 2,
                label = stringResource(R.string.f_expected_label)
            )
        }

        if (report && draft.target.inputText != null) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .padding(top = 8.dp)
                    .fillMaxWidth()
                    .toggleable(value = draft.includeText, role = Role.Checkbox, onValueChange = feedback::setIncludeText)
            ) {
                Checkbox(
                    checked = draft.includeText,
                    onCheckedChange = null,
                    colors = CheckboxDefaults.colors(checkedColor = bw.ink, uncheckedColor = bw.ink3, checkmarkColor = bw.paper)
                )
                Spacer(Modifier.width(8.dp))
                Text(stringResource(R.string.f_include_text), style = LabelStyle, color = bw.ink)
            }
        }

        Text(
            stringResource(
                when {
                    report -> R.string.f_report_notice
                    check -> R.string.f_check_report_notice
                    else -> R.string.f_notice
                }
            ),
            style = SmallStyle,
            color = bw.ink3,
            modifier = Modifier.padding(top = 10.dp)
        )
        if (draft.failed) {
            Text(
                stringResource(R.string.f_send_failed),
                style = SmallStyle.copy(fontWeight = FontWeight.SemiBold),
                color = bw.ink,
                modifier = Modifier.padding(top = 8.dp)
            )
        }

        Spacer(Modifier.height(14.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)
        ) {
            SecondaryButton(stringResource(R.string.f_cancel), onClick = feedback::dismiss, enabled = !draft.sending)
            PrimaryButton(stringResource(R.string.f_send), onClick = feedback::submit, enabled = draft.canSend)
        }
    }
}

/** Report a problem: Grammar · Rewrite · Humanize · Translate · Write · Keyboard · Something else. */
private val REPORT_FEATURES = listOf(
    FeedbackFeature.GRAMMAR,
    FeedbackFeature.TONE,
    FeedbackFeature.HUMANIZE,
    FeedbackFeature.TRANSLATION,
    FeedbackFeature.CONTENT,
    FeedbackFeature.KEYBOARD,
    FeedbackFeature.GENERAL
)
