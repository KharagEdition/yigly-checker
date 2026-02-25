package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.domain.model.GrammarIssue
import com.kharagedition.yiglychecker.utils.localized

/**
 * Clean, minimalist Grammar Check view.
 * Carousel of issue cards - Replace button fixes only that word.
 */
@Composable
fun GrammarCheckView(
    originalText: String,
    correctedText: String?,
    issues: List<GrammarIssue>,
    groupedCorrections: Map<String, List<GrammarIssue>>,
    selectedIssueIndex: Int?,
    onIssueSelected: (Int) -> Unit,
    onApplyCorrection: (issueIndex: Int, suggestion: String) -> Unit,
    onReplaceAllInGroup: (groupId: String, suggestion: String) -> Unit,
    onDismissIssueCard: () -> Unit,
    onUseCorrection: (String) -> Unit,
    onCloseSheet: () -> Unit,
    onAcceptAll: () -> Unit,
    onBack: () -> Unit,
    onReload: () -> Unit
) {
    // Track remaining issues and the current working text
    val remainingIssues = remember { mutableStateListOf<GrammarIssue>() }
    var currentWorkingText by rememberSaveable { mutableStateOf(originalText) }
    var allFixed by rememberSaveable { mutableStateOf(false) }

    LaunchedEffect(issues) {
        remainingIssues.clear()
        remainingIssues.addAll(issues)
        // Always start with original text - incremental fixes will build from here
        currentWorkingText = originalText
        allFixed = false
    }

    // Pager state
    val pagerState = rememberPagerState(
        initialPage = 0,
        pageCount = { remainingIssues.size }
    )

    // Auto-close when all issues are fixed
    LaunchedEffect(remainingIssues.size) {
        if (remainingIssues.isEmpty() && issues.isNotEmpty() && !allFixed) {
            allFixed = true
            // Update text one final time
            onUseCorrection(currentWorkingText)
            // Close after brief delay to show "All clear"
            kotlinx.coroutines.delay(800)
            onCloseSheet()
        }
    }

    val hasIssues by remember { derivedStateOf { remainingIssues.isNotEmpty() } }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.surface)
    ) {
        // Header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.Default.ArrowBack,
                    contentDescription = stringResource(R.string.back),
                    tint = MaterialTheme.colorScheme.onSurface
                )
            }
            Column(modifier = Modifier.weight(1f)) {
                val context = LocalContext.current
                Text(
                    text = stringResource(R.string.grammar_check_title),
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.SemiBold
                    ),
                    color = MaterialTheme.colorScheme.onSurface
                )
                Text(
                    text = if (remainingIssues.size == 1) {
                        stringResource(R.string.issue_found)
                    } else {
                        stringResource(R.string.issues_found)
                            .format(remainingIssues.size.localized(context))
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = if (remainingIssues.isEmpty())
                        MaterialTheme.colorScheme.primary
                    else
                        MaterialTheme.colorScheme.error
                )
            }
            IconButton(onClick = onReload) {
                Icon(
                    Icons.Default.Refresh,
                    contentDescription = stringResource(R.string.refresh),
                    tint = MaterialTheme.colorScheme.onSurface
                )
            }
        }

        Divider(
            color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f),
            thickness = 1.dp
        )

        when {
            // Loading state
            correctedText == null && issues.isEmpty() -> {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        CircularProgressIndicator(
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(40.dp)
                        )
                        Text(
                            text = stringResource(R.string.checking_text),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }

            // All clear or all fixed
            remainingIssues.isEmpty() -> {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(32.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        Surface(
                            modifier = Modifier.size(64.dp),
                            shape = RoundedCornerShape(32.dp),
                            color = MaterialTheme.colorScheme.primaryContainer
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    Icons.Default.CheckCircle,
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.onPrimaryContainer,
                                    modifier = Modifier.size(36.dp)
                                )
                            }
                        }
                        Text(
                            text = stringResource(R.string.all_clear),
                            style = MaterialTheme.typography.headlineSmall.copy(
                                fontWeight = FontWeight.Bold
                            ),
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Text(
                            text = stringResource(R.string.no_grammar_issues),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }

            // Show issues carousel
            hasIssues -> {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .weight(1f)
                ) {
                    // Carousel
                    HorizontalPager(
                        state = pagerState,
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f)
                    ) { pageIndex ->
                        val issue = remainingIssues[pageIndex]
                        IssueCard(
                            issue = issue,
                            issueNumber = pageIndex + 1,
                            totalIssues = remainingIssues.size,
                            currentText = currentWorkingText,
                            onReplace = {
                                // Apply single word replacement
                                val suggestion = issue.suggestions.firstOrNull() ?: return@IssueCard
                                val newText = replaceSingleWord(
                                    currentWorkingText,
                                    issue.incorrectWord,
                                    suggestion
                                )
                                currentWorkingText = newText

                                // Update the actual text field WITHOUT closing
                                onUseCorrection(newText)

                                // Remove this card - handle index carefully
                                val currentPage = pagerState.currentPage
                                remainingIssues.removeAt(pageIndex)

                                // If we removed the last card, go to previous
                                if (currentPage >= remainingIssues.size && remainingIssues.isNotEmpty()) {
                                    // Pager will auto-adjust, but we ensure we don't go out of bounds
                                }
                            }
                        )
                    }

                    // Page indicator
                    if (remainingIssues.size > 1) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 16.dp),
                            horizontalArrangement = Arrangement.Center
                        ) {
                            repeat(remainingIssues.size) { index ->
                                val isSelected = pagerState.currentPage == index
                                Box(
                                    modifier = Modifier
                                        .padding(horizontal = 4.dp)
                                        .size(
                                            width = if (isSelected) 24.dp else 8.dp,
                                            height = 8.dp
                                        )
                                        .background(
                                            color = if (isSelected)
                                                MaterialTheme.colorScheme.primary
                                            else
                                                MaterialTheme.colorScheme.outlineVariant,
                                            shape = RoundedCornerShape(4.dp)
                                        )
                                )
                            }
                        }
                    }

                    // Bottom section: Current text preview
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth(),
                        shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant,
                        tonalElevation = 2.dp
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(16.dp)
                        ) {
                            // Current text preview
                            Column(modifier = Modifier.fillMaxWidth()) {
                                Text(
                                    text = stringResource(R.string.current_text),
                                    style = MaterialTheme.typography.labelMedium.copy(
                                        fontWeight = FontWeight.SemiBold
                                    ),
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                                Spacer(modifier = Modifier.height(8.dp))
                                Surface(
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(8.dp),
                                    color = MaterialTheme.colorScheme.surface
                                ) {
                                    Text(
                                        text = currentWorkingText,
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurface,
                                        modifier = Modifier.padding(16.dp)
                                    )
                                }
                            }

                            // Fix All button
                            Button(
                                onClick = {
                                    // Use backend's fully corrected text for Fix All
                                    val finalText = correctedText ?: currentWorkingText
                                    currentWorkingText = finalText
                                    onUseCorrection(finalText)
                                    remainingIssues.clear()
                                    allFixed = true
                                    // Close the sheet
                                    onCloseSheet()
                                },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(50.dp),
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = MaterialTheme.colorScheme.primary
                                )
                            ) {
                                Icon(
                                    Icons.Default.DoneAll,
                                    contentDescription = null,
                                    modifier = Modifier.size(20.dp)
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    stringResource(R.string.fix_all)
                                        .format(remainingIssues.size.localized(LocalContext.current)),
                                    style = MaterialTheme.typography.labelLarge.copy(
                                        fontWeight = FontWeight.SemiBold
                                    )
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

/**
 * Replace a single word/phrase in text with the correction.
 * Uses word boundaries to avoid replacing partial matches.
 */
private fun replaceSingleWord(
    text: String,
    incorrectWord: String,
    suggestion: String
): String {
    // Try to find the incorrect word as a whole word first
    val pattern = "\\b${regexEscape(incorrectWord)}\\b".toRegex(RegexOption.IGNORE_CASE)
    return pattern.replace(text, suggestion)
}

/**
 * Escape special regex characters in the word.
 */
private fun regexEscape(word: String): String {
    val specialChars = setOf('.', '$', '^', '*', '+', '-', '?', '(', ')', '[', ']', '{', '}', '|', '\\')
    return word.map { if (it in specialChars) "\\$it" else it.toString() }.joinToString("")
}

@Composable
private fun IssueCard(
    issue: GrammarIssue,
    issueNumber: Int,
    totalIssues: Int,
    currentText: String,
    onReplace: () -> Unit
) {
    val context = LocalContext.current
    val localizedIssueNumber = remember(issueNumber) { issueNumber.localized(context) }
    val localizedTotalIssues = remember(totalIssues) { totalIssues.localized(context) }
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        contentAlignment = Alignment.Center
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .widthIn(max = 400.dp),
            shape = RoundedCornerShape(16.dp),
            color = MaterialTheme.colorScheme.surface,
            tonalElevation = 2.dp,
            shadowElevation = 2.dp
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(20.dp)
            ) {
                // Issue counter
                Text(
                    text = stringResource(R.string.issue_of)
                        .format(localizedIssueNumber, localizedTotalIssues),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                Divider()

                // Inline comparison: Found → Should be
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(IntrinsicSize.Min),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    // Found (wrong)
                    Column(
                        modifier = Modifier.weight(1f),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = stringResource(R.string.found_label),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center
                        )
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.5f),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = issue.incorrectWord,
                                style = MaterialTheme.typography.titleMedium.copy(
                                    fontWeight = FontWeight.Bold
                                ),
                                color = MaterialTheme.colorScheme.error,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                            )
                        }
                    }

                    // Arrow
                    Icon(
                        Icons.Default.ArrowBack,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier
                            .size(20.dp)
                            .padding(2.dp)
                    )

                    // Should be (correct)
                    Column(
                        modifier = Modifier.weight(1f),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = stringResource(R.string.should_be),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center
                        )
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.5f),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = issue.suggestions.firstOrNull() ?: "",
                                style = MaterialTheme.typography.titleMedium.copy(
                                    fontWeight = FontWeight.Bold
                                ),
                                color = MaterialTheme.colorScheme.primary,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                            )
                        }
                    }
                }

                // Explanation
                if (issue.reason.isNotBlank()) {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = stringResource(R.string.why_label),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            text = issue.reason,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                    }
                }

                Spacer(modifier = Modifier.height(8.dp))

                // Replace button
                Button(
                    onClick = onReplace,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(50.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.primary
                    )
                ) {
                    Icon(
                        Icons.Default.CheckCircle,
                        contentDescription = null,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        stringResource(R.string.replace),
                        style = MaterialTheme.typography.labelLarge.copy(
                            fontWeight = FontWeight.SemiBold
                        )
                    )
                }
            }
        }
    }
}
