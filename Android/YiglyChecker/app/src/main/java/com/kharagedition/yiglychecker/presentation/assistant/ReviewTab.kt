package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.animation.AnimatedVisibility
import com.kharagedition.yiglychecker.assistant.assistantErrorText
import com.kharagedition.yiglychecker.assistant.AssistantErrors
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material3.Icon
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.CheckStatus
import com.kharagedition.yiglychecker.assistant.ReviewIssue
import com.kharagedition.yiglychecker.assistant.SessionState
import com.kharagedition.yiglychecker.assistant.TextEdit
import com.kharagedition.yiglychecker.assistant.dictionary.OfferAnswer
import com.kharagedition.yiglychecker.domain.model.formatFairUseResetAt
import com.kharagedition.yiglychecker.presentation.feedback.GrammarCheckFeedback
import com.kharagedition.yiglychecker.presentation.feedback.WrongSuggestionButton
import com.kharagedition.yiglychecker.ui.theme.BwSmallShape
import com.kharagedition.yiglychecker.ui.theme.PrimaryButton
import com.kharagedition.yiglychecker.ui.theme.SecondaryButton
import com.kharagedition.yiglychecker.ui.theme.bw
import com.kharagedition.yiglychecker.ui.theme.textStyleFor
import kotlinx.coroutines.delay

/**
 * Tab 1: what Yigly found, one suggestion card at a time.
 *
 * @param onWriteText writes one [TextEdit] into the field and says whether the field took it. A fix
 *   is marked accepted only when it did; otherwise the card stays and a note says so.
 * @param acceptAllOnly the text is a selection in another app (keyboard): once one fix is typed over
 *   the selection the selection is gone, so only Accept all is offered, as on iOS.
 */
@Composable
fun ReviewTab(
    controller: AssistantController,
    onWriteText: (TextEdit) -> Boolean,
    onUpgrade: () -> Unit,
    onDone: () -> Unit,
    acceptAllOnly: Boolean = false
) {
    val state by controller.session.state.collectAsState()
    val session = controller.session

    when {
        state.text.isBlank() -> StateMessage(
            icon = Icons.Filled.EditNote,
            title = stringResource(R.string.a_write_first),
            body = stringResource(R.string.a_write_first_desc)
        )

        state.status == CheckStatus.ERROR && !state.showsIssues -> ErrorState(
            state = state,
            onRetry = { session.check() },
            onUpgrade = onUpgrade
        )

        state.isAllGood -> AllDone(controller, onDone)

        state.showsIssues -> IssueList(
            state = state,
            controller = controller,
            acceptAllOnly = acceptAllOnly,
            // The AI check failed (or the AI was down and the server's rules answered) but the
            // grammar rules' fixes stay: the error above them.
            header = when {
                state.status == CheckStatus.ERROR -> {
                    {
                        ErrorState(state = state, onRetry = { session.check() }, onUpgrade = onUpgrade)
                        Spacer(Modifier.height(10.dp))
                    }
                }
                state.aiUnavailable -> {
                    {
                        AiUnavailable(aiBackAt = state.aiBackAt, onRetry = { session.check() })
                        Spacer(Modifier.height(10.dp))
                    }
                }
                else -> null
            },
            onAccept = { id ->
                controller.onReviewAction("accept")
                session.accept(id, onWriteText)
            },
            onPick = { id, option ->
                controller.onReviewAction("accept")
                session.acceptOption(id, option, onWriteText)
            },
            onDismiss = { id ->
                controller.onReviewAction("dismiss")
                session.dismiss(id)
            },
            onAcceptAll = {
                controller.onReviewAction("accept_all")
                session.acceptAll(onWriteText)
            },
            onAddWord = { id ->
                controller.onReviewAction("add_to_dictionary")
                session.addToDictionary(id)
            },
            onOffer = { id, answer -> session.answerOffer(id, answer) },
            onWrongNoted = session::noteWrong
        )

        // The server answered with its rules and they found nothing: finished, not "Checking…".
        state.aiUnavailable -> AiUnavailable(aiBackAt = state.aiBackAt, onRetry = { session.check() })

        else -> Column(Modifier.padding(top = 4.dp)) {
            AddedNote(controller)
            Text(
                text = stringResource(R.string.a_checking),
                style = SheetBodyStyle,
                color = bw.ink3,
                modifier = Modifier.padding(bottom = 14.dp)
            )
            LoadingBars()
        }
    }
}

@Composable
private fun IssueList(
    state: SessionState,
    controller: AssistantController,
    acceptAllOnly: Boolean,
    onAccept: (Int) -> Unit,
    onPick: (Int, String) -> Unit,
    onDismiss: (Int) -> Unit,
    onAcceptAll: () -> Unit,
    onAddWord: (Int) -> Unit,
    onOffer: (Int, OfferAnswer) -> Unit,
    onWrongNoted: (Int) -> Unit,
    header: (@Composable () -> Unit)? = null
) {
    val issues = state.issues
    var expandedId by remember { mutableStateOf(issues.firstOrNull()?.id) }
    // Keep one card open: when the open one is accepted or dismissed, open the next.
    LaunchedEffect(issues.map { it.id }) {
        if (issues.none { it.id == expandedId }) expandedId = issues.firstOrNull()?.id
    }

    val compact = LocalAssistantCompact.current
    // Title, counts and thumbs: above the cards, or (compact) scrolling with them so the cards get the room.
    val summary: @Composable () -> Unit = { Column {
        header?.invoke()
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(text = stringResource(R.string.a_review_title), style = SheetTitleStyle, color = bw.ink)
            Text(
                text = pluralStringResource(R.plurals.a_issue_count, issues.size, issues.size),
                style = SheetSmallStyle,
                color = bw.ink3
            )
        }
        RegisterLine(state)
        // Thumbs for the check as a whole, under the "N suggestions" summary, and the full report.
        CheckFeedbackRow(controller, state)
        AddedNote(controller)
        Spacer(Modifier.height(6.dp))
    } }

    Column {
        if (!compact) summary()
        LazyColumn(
            modifier = Modifier.weight(1f, fill = false),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            // Compact (landscape): no title; the count and thumbs go in the bottom row with Accept
            // all, and notices scroll with the cards, so the first card is whole on screen.
            val notices = header != null || AssistantErrors.registerLabel(state.honorific) != null || state.addedWord != null
            if (compact && notices) item(key = "notices") {
                Column {
                    header?.invoke()
                    RegisterLine(state)
                    AddedNote(controller)
                }
            }
            items(issues, key = { it.id }) { issue ->
                IssueCard(
                    issue = issue,
                    text = state.text,
                    expanded = issue.id == expandedId,
                    onToggle = { expandedId = if (expandedId == issue.id) null else issue.id },
                    onAccept = if (acceptAllOnly || issue.unsure) null else { { onAccept(issue.id) } },
                    onPick = if (acceptAllOnly || issue.options.isEmpty()) null else { option -> onPick(issue.id, option) },
                    onDismiss = { onDismiss(issue.id) },
                    onWrong = controller.feedback?.takeIf { it.canType }?.let { feedback ->
                        {
                            // Counts like a dismissal towards offering the word (the card stays).
                            onWrongNoted(issue.id)
                            feedback.wrongSuggestion(controller.suggestionTarget(issue))
                        }
                    },
                    onAddWord = if (issue.dictionaryWord != null) { { onAddWord(issue.id) } } else null,
                    onOffer = { answer -> onOffer(issue.id, answer) },
                    modifier = Modifier.animateItem()
                )
            }
        }

        WriteFailedNote(state)
        // Unsure places (a misspelt word with options) wait for the user's pick: not in Accept all.
        val sure = issues.count { !it.unsure }
        if (compact) {
            Spacer(Modifier.height(6.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    text = pluralStringResource(R.plurals.a_issue_count, issues.size, issues.size),
                    style = SheetSmallStyle,
                    color = bw.ink3
                )
                CheckFeedbackRow(controller, state)
                Spacer(Modifier.weight(1f))
                if (sure > 0) SecondaryButton(text = stringResource(R.string.a_accept_all, sure), onClick = onAcceptAll)
            }
        } else if (sure > 0) {
            Spacer(Modifier.height(10.dp))
            SecondaryButton(
                text = stringResource(R.string.a_accept_all, sure),
                onClick = onAcceptAll,
                modifier = Modifier.fillMaxWidth()
            )
        }
    }
}

/** "Formal register" and the like, under the summary. */
@Composable
private fun RegisterLine(state: SessionState) {
    AssistantErrors.registerLabel(state.honorific)?.let { label ->
        Text(
            text = stringResource(R.string.a_register, stringResource(label)),
            style = SheetSmallStyle,
            color = bw.ink3,
            modifier = Modifier.padding(top = 2.dp)
        )
    }
}

/** A suggestion card: category, `word → fix` in context, a one-line reason, Accept / Dismiss. */
@Composable
private fun IssueCard(
    issue: ReviewIssue,
    text: String,
    expanded: Boolean,
    onToggle: () -> Unit,
    onAccept: (() -> Unit)?,
    onDismiss: () -> Unit,
    onWrong: (() -> Unit)?,
    /** An unsure place: write the option the user taps (one button per option). */
    onPick: ((String) -> Unit)? = null,
    onAddWord: (() -> Unit)? = null,
    onOffer: (OfferAnswer) -> Unit = {},
    modifier: Modifier = Modifier
) {
    val compact = LocalAssistantCompact.current
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(BwSmallShape)
            .background(bw.panel)
            .border(if (expanded) 1.5.dp else 1.dp, if (expanded) bw.ink else bw.line, BwSmallShape)
            .clickable(onClick = onToggle)
            .animateContentSize(spring(Spring.DampingRatioNoBouncy, Spring.StiffnessMedium))
            .padding(horizontal = 14.dp, vertical = if (compact) 8.dp else 12.dp)
    ) {
        if (compact) {
            // Landscape: category and reason beside the buttons, then the fix: the whole card is
            // about three lines high, so it fits above the pinned Accept all.
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Column(Modifier.weight(1f)) {
                    Text(text = stringResource(issue.type.labelRes()), style = SheetSmallStyle, color = bw.ink3)
                    if (expanded && issue.explanation.isNotBlank()) {
                        Text(
                            text = issue.explanation,
                            style = SheetSmallStyle.copy(fontSize = 13.sp),
                            color = bw.ink2,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                if (expanded) {
                    if (issue.dictionaryWord != null && onAddWord != null && !issue.offerAdd) AddWordLink(onAddWord)
                    if (onWrong != null) WrongSuggestionButton(onWrong)
                    SecondaryButton(stringResource(R.string.a_dismiss), onClick = onDismiss)
                    if (onAccept != null) PrimaryButton(stringResource(R.string.a_accept), onClick = onAccept)
                }
            }
        } else {
            Text(
                text = stringResource(issue.type.labelRes()),
                style = SheetSmallStyle,
                color = bw.ink3
            )
        }
        Spacer(Modifier.height(4.dp))

        val snippet = issueSnippet(
            text = text,
            word = issue.wordChange(text),
            oldColor = bw.ink3,
            fixColor = bw.ink
        )
        Text(
            text = snippet,
            color = bw.ink2,
            style = textStyleFor(snippet.text, SheetBodyStyle.copy(fontSize = 16.sp, lineHeight = 23.sp))
        )

        AnimatedVisibility(
            visible = expanded,
            enter = expandVertically() + fadeIn(),
            exit = shrinkVertically() + fadeOut()
        ) {
            Column {
                if (!compact && issue.explanation.isNotBlank()) {
                    Text(
                        text = issue.explanation,
                        style = SheetSmallStyle.copy(fontSize = 13.sp),
                        color = bw.ink2,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(top = 6.dp)
                    )
                }
                val word = issue.dictionaryWord
                if (word != null && onAddWord != null) {
                    if (issue.offerAdd) DictionaryOffer(word, onAdd = onAddWord, onAnswer = onOffer)
                    else if (!compact) AddWordLink(onAddWord, Modifier.padding(top = 6.dp))
                }
                if (onPick != null) {
                    // A misspelt word: the user picks one of up to three spellings, best first.
                    FlowRow(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 10.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        issue.options.forEachIndexed { i, option ->
                            if (i == 0) PrimaryButton(option, onClick = { onPick(option) })
                            else SecondaryButton(option, onClick = { onPick(option) })
                        }
                    }
                }
                if (!compact) Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (onWrong != null) {
                        WrongSuggestionButton(onWrong)
                        Spacer(Modifier.weight(1f))
                    }
                    SecondaryButton(stringResource(R.string.a_dismiss), onClick = onDismiss)
                    if (onAccept != null) PrimaryButton(stringResource(R.string.a_accept), onClick = onAccept)
                }
            }
        }
    }
}

/** The quiet "Add to dictionary" text button on a card. */
@Composable
private fun AddWordLink(onAddWord: () -> Unit, modifier: Modifier = Modifier) {
    Text(
        text = stringResource(R.string.dict_add_to_dictionary),
        style = SheetSmallStyle,
        color = bw.ink2,
        modifier = modifier
            .clip(BwSmallShape)
            .clickable(role = Role.Button, onClick = onAddWord)
            .heightIn(min = 32.dp)
            .padding(vertical = 8.dp)
    )
}

/**
 * "You often keep X. Add it to your dictionary?" on a card whose word the user kept dismissing
 * (plan §3.4): Add / Not now / Never for this word.
 */
@Composable
private fun DictionaryOffer(word: String, onAdd: () -> Unit, onAnswer: (OfferAnswer) -> Unit) {
    Column(
        modifier = Modifier
            .padding(top = 8.dp)
            .fillMaxWidth()
            .clip(BwSmallShape)
            .background(bw.paper)
            .border(1.dp, bw.line, BwSmallShape)
            .padding(10.dp)
    ) {
        val question = stringResource(R.string.dict_offer, word)
        Text(text = question, style = textStyleFor(question, SheetSmallStyle.copy(fontSize = 13.sp)), color = bw.ink)
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = stringResource(R.string.dict_offer_never),
                style = SheetSmallStyle,
                color = bw.ink3,
                modifier = Modifier
                    .clip(BwSmallShape)
                    .clickable(role = Role.Button) { onAnswer(OfferAnswer.NEVER) }
                    .heightIn(min = 32.dp)
                    .padding(horizontal = 4.dp, vertical = 8.dp)
            )
            Spacer(Modifier.weight(1f))
            SecondaryButton(stringResource(R.string.dict_offer_not_now), onClick = { onAnswer(OfferAnswer.NOT_NOW) })
            PrimaryButton(stringResource(R.string.dict_offer_add), onClick = onAdd)
        }
    }
}

/** "Added X · Undo" after a word was added from a card; goes away by itself after a few seconds. */
@Composable
private fun AddedNote(controller: AssistantController) {
    val state by controller.session.state.collectAsState()
    val word = state.addedWord ?: return
    LaunchedEffect(word) {
        delay(ADDED_NOTE_MILLIS)
        controller.session.clearAdded()
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 6.dp)
            .clip(BwSmallShape)
            .background(bw.ink)
            .padding(start = 12.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        val added = stringResource(R.string.dict_added, word)
        Text(
            text = added,
            style = textStyleFor(added, SheetSmallStyle),
            color = bw.paper,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f)
        )
        Text(
            text = stringResource(R.string.dict_undo),
            style = SheetSmallStyle.copy(fontWeight = FontWeight.SemiBold),
            color = bw.paper,
            modifier = Modifier
                .clickable(role = Role.Button) { controller.session.undoAdd() }
                .heightIn(min = 40.dp)
                .padding(horizontal = 10.dp, vertical = 10.dp)
        )
    }
}

private const val ADDED_NOTE_MILLIS = 5_000L

@Composable
private fun AllDone(controller: AssistantController, onDone: () -> Unit) {
    val state by controller.session.state.collectAsState()
    StateMessage(
        icon = Icons.Filled.Check,
        title = stringResource(R.string.a_all_done),
        body = stringResource(R.string.a_all_done_desc)
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            // The last card went because its word was added: Undo stays on offer here too.
            AddedNote(controller)
            // Nothing found is a result too ("Missed a mistake"), and so is the end of Accept all.
            CheckFeedbackRow(controller, state, modifier = Modifier.padding(bottom = 8.dp))
            PrimaryButton(stringResource(R.string.a_close), onClick = onDone)
        }
    }
}

/**
 * Thumbs for the finished check and "Report a problem with this check". Shown whenever a check has
 * finished, whatever it found; the report is built when tapped so it has the latest statuses.
 */
@Composable
private fun CheckFeedbackRow(controller: AssistantController, state: SessionState, modifier: Modifier = Modifier) {
    val feedback = controller.feedback ?: return
    GrammarCheckFeedback(
        feedback = feedback,
        target = remember(state.requestId, state.checkedText) { controller.grammarTarget() },
        onReport = if (feedback.canType) { { controller.checkReportTarget()?.let(feedback::reportCheck) } } else null,
        modifier = modifier
    )
}

@Composable
private fun ErrorState(state: SessionState, onRetry: () -> Unit, onUpgrade: () -> Unit) {
    // Too long for the plan (413 TEXT_TOO_LONG_FOR_PLAN) or out of words (429 WORD_LIMIT_REACHED,
    // or TOKEN_QUOTA_EXCEEDED from older servers): retrying won't help, upgrading might.
    val planError = state.planError
    if (planError != null) {
        PlanLimitNotice(planError, onUpgrade)
        return
    }
    NoticeCard(
        icon = Icons.Filled.ErrorOutline,
        title = stringResource(R.string.a_error_title),
        body = assistantErrorText(state.error),
        actionLabel = stringResource(R.string.a_retry),
        onAction = onRetry
    )
}

/** The AI was down and only the grammar rules answered: Retry asks the AI again (never by itself). */
@Composable
internal fun AiUnavailable(aiBackAt: String?, onRetry: () -> Unit) {
    if (aiBackAt != null) {
        // Premium's fair-use limit (owner's request 2026-11-26): when AI is back, in the device's
        // clock. No Retry: asking again before then gets the same rules answer.
        NoticeCard(
            icon = Icons.Filled.ErrorOutline,
            title = stringResource(R.string.a_fair_use_title),
            body = formatFairUseResetAt(aiBackAt, LocalConfiguration.current.locales[0])
                ?.let { stringResource(R.string.a_fair_use_paused_until, it) }
                ?: stringResource(R.string.a_fair_use_paused_no_time)
        )
        return
    }
    NoticeCard(
        icon = Icons.Filled.ErrorOutline,
        title = stringResource(R.string.a_ai_unavailable_title),
        body = stringResource(R.string.a_ai_unavailable_desc),
        actionLabel = stringResource(R.string.a_retry),
        onAction = onRetry
    )
}

/** A centred icon (in an outlined circle), title and line of text, with optional actions below. */
@Composable
fun StateMessage(
    icon: ImageVector,
    title: String,
    body: String,
    actions: @Composable (() -> Unit)? = null
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 20.dp, horizontal = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(
            modifier = Modifier
                .size(52.dp)
                .clip(CircleShape)
                .background(bw.paper)
                .border(1.dp, bw.line, CircleShape),
            contentAlignment = Alignment.Center
        ) {
            Icon(icon, null, tint = bw.ink, modifier = Modifier.size(26.dp))
        }
        Spacer(Modifier.height(12.dp))
        Text(text = title, style = SheetTitleStyle, color = bw.ink, textAlign = TextAlign.Center)
        if (body.isNotBlank()) {
            Text(
                text = body,
                style = SheetBodyStyle,
                color = bw.ink2,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 6.dp)
            )
        }
        if (actions != null) {
            Spacer(Modifier.height(16.dp))
            actions()
        }
    }
}
