package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.foundation.text.ClickableText
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.kharagedition.yiglychecker.domain.model.GrammarIssue
import com.kharagedition.yiglychecker.domain.model.IssueType

/**
 * Clickable text view that displays text with tappable highlights for grammar issues.
 *
 * @param text The text to display
 * @param issues List of grammar issues to highlight
 * @param onIssueClick Callback when a highlighted issue is tapped
 * @param modifier Modifier for the composable
 */
@Composable
fun InteractiveTextViewClickable(
    text: String,
    issues: List<GrammarIssue>,
    onIssueClick: (Int) -> Unit,
    modifier: Modifier = Modifier,
    textStyle: TextStyle = TextStyle.Default
) {
    val sortedIssues = issues.sortedBy { it.startIndex }

    ClickableText(
        text = buildAnnotatedStringWithHighlights(text, issues),
        style = textStyle.copy(
            fontFamily = FontFamily.Default,
            color = Color.Black
        ),
        modifier = modifier,
        onClick = { offset ->
            // Find which issue was clicked based on offset
            val clickedIssue = sortedIssues.find { issue ->
                offset in issue.startIndex..issue.endIndex
            }
            if (clickedIssue != null) {
                val issueIndex = issues.indexOf(clickedIssue)
                if (issueIndex >= 0) {
                    onIssueClick(issueIndex)
                }
            }
        }
    )
}

/**
 * Builds an AnnotatedString with highlights for grammar issues.
 */
private fun buildAnnotatedStringWithHighlights(
    text: String,
    issues: List<GrammarIssue>
) = buildAnnotatedString {
    append(text)

    val sortedIssues = issues.sortedBy { it.startIndex }
    sortedIssues.forEach { issue ->
        if (issue.startIndex >= 0 && issue.endIndex <= text.length) {
            val backgroundColor = when (issue.issueType) {
                IssueType.SPELLING -> Color(0x80FF6B6B) // Red with alpha
                IssueType.GRAMMAR -> Color(0x80FFD93D) // Yellow with alpha
                IssueType.PUNCTUATION -> Color(0x806BCB77) // Green with alpha
                IssueType.HONORIFIC -> Color(0x809B59B6) // Purple with alpha
                IssueType.WORD_CHOICE -> Color(0x803498DB) // Blue with alpha
                IssueType.CAPITALIZATION -> Color(0x80E67E22) // Orange with alpha
            }

            addStyle(
                style = SpanStyle(
                    background = backgroundColor,
                    color = Color.Black,
                    fontWeight = FontWeight.Medium
                ),
                start = issue.startIndex,
                end = issue.endIndex
            )
        }
    }
}
