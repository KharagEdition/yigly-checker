package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.ui.unit.sp
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.AssistantController
import com.kharagedition.yiglychecker.assistant.CheckStatus
import com.kharagedition.yiglychecker.assistant.ReviewIssue
import com.kharagedition.yiglychecker.assistant.SessionState
import com.kharagedition.yiglychecker.ui.theme.extra
import com.kharagedition.yiglychecker.ui.theme.tibetanAware

/** Tab 1: what Yigly found, one fix at a time. */
@Composable
fun ReviewTab(
    controller: AssistantController,
    onWriteText: (String) -> Unit,
    onUpgrade: () -> Unit,
    onDone: () -> Unit
) {
    val state by controller.session.state.collectAsState()
    val session = controller.session

    when {
        state.text.isBlank() -> StateMessage(
            icon = Icons.Filled.EditNote,
            title = stringResource(R.string.a_write_first),
            body = stringResource(R.string.a_write_first_desc)
        )

        state.status == CheckStatus.ERROR -> ErrorState(
            state = state,
            onRetry = { session.check() },
            onUpgrade = onUpgrade
        )

        state.isAllGood -> AllDone(onDone)

        state.status == CheckStatus.READY -> IssueList(
            state = state,
            onAccept = { id -> session.accept(id)?.let(onWriteText) },
            onDismiss = session::dismiss,
            onAcceptAll = { session.acceptAll()?.let(onWriteText) }
        )

        else -> Column(Modifier.padding(top = 8.dp)) {
            Text(
                text = stringResource(R.string.a_checking),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(bottom = 16.dp)
            )
            LoadingBars()
        }
    }
}

@Composable
private fun IssueList(
    state: SessionState,
    onAccept: (Int) -> Unit,
    onDismiss: (Int) -> Unit,
    onAcceptAll: () -> Unit
) {
    val issues = state.issues
    var expandedId by remember { mutableStateOf(issues.firstOrNull()?.id) }
    // Keep one row open: when the open one is accepted or dismissed, open the next.
    LaunchedEffect(issues.map { it.id }) {
        if (issues.none { it.id == expandedId }) expandedId = issues.firstOrNull()?.id
    }

    Column {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = stringResource(R.string.a_review_title),
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurface
            )
            Text(
                text = pluralStringResource(R.plurals.a_issue_count, issues.size, issues.size),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        state.honorific?.takeIf { it.isNotBlank() && it != "unknown" }?.let {
            Text(
                text = stringResource(R.string.a_register, it),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 2.dp)
            )
        }
        Spacer(Modifier.height(10.dp))

        LazyColumn(modifier = Modifier.weight(1f, fill = false)) {
            items(issues, key = { it.id }) { issue ->
                IssueRow(
                    issue = issue,
                    text = state.text,
                    expanded = issue.id == expandedId,
                    onToggle = { expandedId = if (expandedId == issue.id) null else issue.id },
                    onAccept = { onAccept(issue.id) },
                    onDismiss = { onDismiss(issue.id) },
                    modifier = Modifier.animateItem()
                )
            }
        }

        Spacer(Modifier.height(8.dp))
        OutlinedButton(
            onClick = onAcceptAll,
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp),
            shape = RoundedCornerShape(14.dp)
        ) {
            Text(
                text = stringResource(R.string.a_accept_all, issues.size),
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onSurface
            )
        }
    }
}

@Composable
private fun IssueRow(
    issue: ReviewIssue,
    text: String,
    expanded: Boolean,
    onToggle: () -> Unit,
    onAccept: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier
) {
    val outline = MaterialTheme.colorScheme.outline
    Column(
        modifier = modifier
            .fillMaxWidth()
            .animateContentSize(spring(Spring.DampingRatioNoBouncy, Spring.StiffnessMedium))
    ) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(outline))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onToggle)
                .padding(vertical = 14.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(Modifier.size(8.dp).background(issue.type.dotColor(), CircleShape))
                Text(
                    text = stringResource(issue.type.labelRes()),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Spacer(Modifier.height(6.dp))

            val snippet = issueSnippet(
                text = text,
                word = issue.wordChange(text),
                oldColor = MaterialTheme.colorScheme.onSurfaceVariant,
                fixBackground = MaterialTheme.extra.insert
            )
            Text(
                text = snippet,
                color = MaterialTheme.colorScheme.onSurface,
                style = tibetanAware(snippet.text, MaterialTheme.typography.bodyLarge.copy(fontSize = 19.sp))
            )

            AnimatedVisibility(
                visible = expanded,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut()
            ) {
                Column {
                    if (issue.explanation.isNotBlank()) {
                        Text(
                            text = issue.explanation,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 8.dp)
                        )
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        TextButton(onClick = onDismiss, modifier = Modifier.height(44.dp)) {
                            Text(stringResource(R.string.a_dismiss), style = MaterialTheme.typography.labelLarge)
                        }
                        Button(
                            onClick = onAccept,
                            modifier = Modifier.height(44.dp),
                            shape = RoundedCornerShape(12.dp),
                            contentPadding = PaddingValues(horizontal = 26.dp)
                        ) {
                            Text(stringResource(R.string.a_accept), style = MaterialTheme.typography.labelLarge)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AllDone(onDone: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(
            modifier = Modifier
                .size(64.dp)
                .clip(CircleShape)
                .background(MaterialTheme.extra.successContainer),
            contentAlignment = Alignment.Center
        ) {
            Icon(Icons.Filled.Check, null, tint = MaterialTheme.extra.success, modifier = Modifier.size(32.dp))
        }
        Spacer(Modifier.height(16.dp))
        Text(stringResource(R.string.a_all_done), style = MaterialTheme.typography.titleLarge)
        Text(
            text = stringResource(R.string.a_all_done_desc),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(top = 4.dp, bottom = 20.dp)
        )
        Button(
            onClick = onDone,
            modifier = Modifier.height(48.dp),
            shape = RoundedCornerShape(12.dp),
            contentPadding = PaddingValues(horizontal = 28.dp)
        ) { Text(stringResource(R.string.a_close), style = MaterialTheme.typography.labelLarge) }
    }
}

@Composable
private fun ErrorState(state: SessionState, onRetry: () -> Unit, onUpgrade: () -> Unit) {
    // Too long for the plan (413 TEXT_TOO_LONG_FOR_PLAN) or out of words (429 WORD_LIMIT_REACHED,
    // or TOKEN_QUOTA_EXCEEDED from older servers): retrying won't help, upgrading might.
    val planError = state.planError
    StateMessage(
        icon = Icons.Filled.ErrorOutline,
        title = if (planError != null) planLimitTitle(planError) else stringResource(R.string.a_error_title),
        body = if (planError != null) planLimitBody(planError) else state.error.orEmpty()
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (planError != null) {
                if (planError.canUpgrade()) {
                    Button(onClick = onUpgrade, shape = RoundedCornerShape(12.dp), modifier = Modifier.height(48.dp)) {
                        Text(stringResource(R.string.a_upgrade), style = MaterialTheme.typography.labelLarge)
                    }
                }
            } else {
                Button(onClick = onRetry, shape = RoundedCornerShape(12.dp), modifier = Modifier.height(48.dp)) {
                    Text(stringResource(R.string.a_retry), style = MaterialTheme.typography.labelLarge)
                }
            }
        }
    }
}

/** A centered icon, title and line of text, with optional actions below. */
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
            .padding(vertical = 24.dp, horizontal = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(
            modifier = Modifier
                .size(56.dp)
                .clip(CircleShape)
                .background(MaterialTheme.colorScheme.primaryContainer),
            contentAlignment = Alignment.Center
        ) {
            Icon(icon, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(28.dp))
        }
        Spacer(Modifier.height(14.dp))
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.Center
        )
        if (body.isNotBlank()) {
            Text(
                text = body,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 6.dp)
            )
        }
        if (actions != null) {
            Spacer(Modifier.height(18.dp))
            actions()
        }
    }
}
