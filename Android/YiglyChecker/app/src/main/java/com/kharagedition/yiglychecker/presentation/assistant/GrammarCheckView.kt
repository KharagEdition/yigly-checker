package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.CompareArrows
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.FormatSize
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Spellcheck
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.Divider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import com.kharagedition.yiglychecker.domain.model.GrammarIssue
import com.kharagedition.yiglychecker.domain.model.IssueType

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
    onAcceptAll: () -> Unit,
    onBack: () -> Unit,
    onReload: () -> Unit
) {
    Box(modifier = Modifier.fillMaxSize()) {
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
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onBack) {
                    Icon(
                        Icons.Default.ArrowBack,
                        contentDescription = "Back",
                        tint = MaterialTheme.colorScheme.onSurface
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Grammar Check",
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontWeight = FontWeight.SemiBold
                        ),
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Text(
                        text = "${issues.size} ${if (issues.size == 1) "issue" else "issues"} found",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (issues.isEmpty())
                            MaterialTheme.colorScheme.primary
                        else
                            MaterialTheme.colorScheme.error
                    )
                }
                // Fix All button (shown when there are issues)
                if (issues.isNotEmpty()) {
                    IconButton(onClick = onAcceptAll) {
                        Icon(
                            Icons.Default.DoneAll,
                            contentDescription = "Fix All",
                            tint = MaterialTheme.colorScheme.primary
                        )
                    }
                }
                // Refresh button
                IconButton(onClick = onReload) {
                    Icon(
                        Icons.Default.Refresh,
                        contentDescription = "Refresh",
                        tint = MaterialTheme.colorScheme.onSurface
                    )
                }
            }

            Divider(
                color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f),
                thickness = 1.dp
            )

            // Perfect text - No issues
            if (issues.isEmpty()) {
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
                            shape = CircleShape,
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
                            text = "All clear!",
                            style = MaterialTheme.typography.headlineSmall.copy(
                                fontWeight = FontWeight.Bold
                            ),
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Text(
                            text = "No grammar issues found in your text.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center
                        )
                    }
                }
                return
            }

            // Content with issues
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .weight(1f)
            ) {
                // Statistics Card
                GrammarStatsCard(issues = issues)

                // Interactive Text View with highlights
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 8.dp),
                    shape = RoundedCornerShape(12.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    tonalElevation = 1.dp
                ) {
                    Column(modifier = Modifier.padding(16.dp)) {
                        Text(
                            text = "Tap highlighted issues to see details",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontWeight = FontWeight.Medium
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        InteractiveTextViewClickable(
                            text = correctedText ?: originalText,
                            issues = issues,
                            onIssueClick = onIssueSelected
                        )
                    }
                }

                // Corrected Text Preview (collapsible)
                correctedText?.let {
                    TextComparisonCard(
                        originalText = originalText,
                        correctedText = it,
                        onUseCorrection = onUseCorrection
                    )
                }

                // Issues Header
                Text(
                    text = "Issues List",
                    style = MaterialTheme.typography.titleSmall.copy(
                        fontWeight = FontWeight.SemiBold
                    ),
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)
                )

                // Issues List (simplified - tap to see details)
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    itemsIndexed(issues) { index, issue ->
                        CompactIssueCard(
                            issue = issue,
                            groupCount = groupedCorrections[issue.groupId]?.size ?: 1,
                            index = index,
                            isSelected = selectedIssueIndex == index,
                            onTap = { onIssueSelected(index) }
                        )
                    }
                }
            }
        }

        // Issue Detail Bottom Sheet (shown when issue is selected)
        AnimatedVisibility(
            visible = selectedIssueIndex != null,
            enter = expandVertically(expandFrom = Alignment.Bottom),
            exit = shrinkVertically(shrinkTowards = Alignment.Bottom),
            modifier = Modifier.align(Alignment.BottomCenter)
        ) {
            selectedIssueIndex?.let { index ->
                issues.getOrNull(index)?.let { issue ->
                    IssueDetailCard(
                        issue = issue,
                        groupCount = groupedCorrections[issue.groupId]?.size ?: 1,
                        onReplace = {
                            onApplyCorrection(index, issue.suggestions.firstOrNull() ?: "")
                            onDismissIssueCard()
                        },
                        onReplaceAll = {
                            issue.groupId?.let { groupId ->
                                onReplaceAllInGroup(groupId, issue.suggestions.firstOrNull() ?: "")
                            }
                            onDismissIssueCard()
                        },
                        onDismiss = onDismissIssueCard,
                        modifier = Modifier
                            .fillMaxWidth()
                            .zIndex(10f)
                    )
                }
            }
        }
    }
}

@Composable
private fun GrammarStatsCard(issues: List<GrammarIssue>) {
    val issuesByType = issues.groupBy { it.issueType }

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(16.dp),
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surfaceVariant,
        tonalElevation = 0.dp
    ) {
        Column(
            modifier = Modifier.padding(16.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Analysis",
                    style = MaterialTheme.typography.titleSmall.copy(
                        fontWeight = FontWeight.SemiBold
                    ),
                    color = MaterialTheme.colorScheme.onSurface
                )
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = MaterialTheme.colorScheme.errorContainer
                ) {
                    Text(
                        text = "${issues.size} total",
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontWeight = FontWeight.Medium
                        ),
                        color = MaterialTheme.colorScheme.onErrorContainer,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }
            }

            Spacer(modifier = Modifier.height(12.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                issuesByType.forEach { (type, typeIssues) ->
                    IssueTypeChip(
                        type = type,
                        count = typeIssues.size,
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }
    }
}

@Composable
private fun IssueTypeChip(
    type: IssueType,
    count: Int,
    modifier: Modifier = Modifier
) {
    val icon = when (type) {
        IssueType.SPELLING -> Icons.Default.Spellcheck
        IssueType.GRAMMAR -> Icons.Default.Warning
        IssueType.CAPITALIZATION -> Icons.Default.FormatSize
        IssueType.PUNCTUATION -> Icons.Default.Edit
        IssueType.WORD_CHOICE -> Icons.Default.Lightbulb
        IssueType.HONORIFIC -> Icons.Default.CheckCircle
    }

    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(8.dp),
        color = MaterialTheme.colorScheme.surface
    ) {
        Column(
            modifier = Modifier.padding(8.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Icon(
                icon,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(18.dp)
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = count.toString(),
                style = MaterialTheme.typography.labelLarge.copy(
                    fontWeight = FontWeight.Bold
                ),
                color = MaterialTheme.colorScheme.onSurface
            )
            Text(
                text = type.name.lowercase().replace("_", " "),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                maxLines = 1
            )
        }
    }
}

@Composable
private fun TextComparisonCard(
    originalText: String,
    correctedText: String,
    onUseCorrection: (String) -> Unit
) {
    var showOriginal by remember { mutableStateOf(false) }

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp),
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 1.dp,
        shadowElevation = 1.dp
    ) {
        Column(
            modifier = Modifier.padding(16.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = if (showOriginal) "Original" else "Corrected",
                    style = MaterialTheme.typography.labelMedium.copy(
                        fontWeight = FontWeight.SemiBold
                    ),
                    color = MaterialTheme.colorScheme.onSurface
                )
                IconButton(
                    onClick = { showOriginal = !showOriginal },
                    modifier = Modifier.size(32.dp)
                ) {
                    Icon(
                        Icons.Default.CompareArrows,
                        contentDescription = "Compare",
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }

            Spacer(modifier = Modifier.height(12.dp))

            Surface(
                shape = RoundedCornerShape(8.dp),
                color = if (showOriginal)
                    MaterialTheme.colorScheme.errorContainer
                else
                    MaterialTheme.colorScheme.primaryContainer
            ) {
                Text(
                    text = if (showOriginal) originalText else correctedText,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                    lineHeight = 22.sp,
                    modifier = Modifier.padding(12.dp)
                )
            }

            Spacer(modifier = Modifier.height(12.dp))

            Button(
                onClick = { onUseCorrection(correctedText) },
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(8.dp)
            ) {
                Icon(
                    Icons.Default.CheckCircle,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text("Use Corrected Text")
            }
        }
    }
}

/**
 * Compact issue card for the list view.
 * Tapping it shows the detailed IssueDetailCard.
 */
@Composable
private fun CompactIssueCard(
    issue: GrammarIssue,
    groupCount: Int,
    index: Int,
    isSelected: Boolean,
    onTap: () -> Unit
) {
    val icon = when (issue.issueType) {
        IssueType.SPELLING -> Icons.Default.Spellcheck
        IssueType.GRAMMAR -> Icons.Default.Warning
        IssueType.CAPITALIZATION -> Icons.Default.FormatSize
        IssueType.PUNCTUATION -> Icons.Default.Edit
        IssueType.WORD_CHOICE -> Icons.Default.Lightbulb
        IssueType.HONORIFIC -> Icons.Default.CheckCircle
    }

    val borderColor by animateColorAsState(
        targetValue = if (isSelected)
            MaterialTheme.colorScheme.primary
        else
            Color.Transparent,
        label = "borderColor"
    )

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onTap() }
            .border(
                width = 2.dp,
                color = borderColor,
                shape = RoundedCornerShape(12.dp)
            ),
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = if (isSelected) 2.dp else 1.dp,
        shadowElevation = if (isSelected) 2.dp else 1.dp
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                icon,
                contentDescription = null,
                tint = getIssueTypeColor(issue.issueType),
                modifier = Modifier.size(24.dp)
            )

            Column(modifier = Modifier.weight(1f)) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = issue.issueType.name.lowercase().replace("_", " ")
                            .replaceFirstChar { it.uppercase() },
                        style = MaterialTheme.typography.labelMedium.copy(
                            fontWeight = FontWeight.SemiBold
                        ),
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    if (groupCount > 1) {
                        Surface(
                            shape = RoundedCornerShape(4.dp),
                            color = MaterialTheme.colorScheme.secondaryContainer
                        ) {
                            Text(
                                text = "$groupCount×",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSecondaryContainer,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                            )
                        }
                    }
                }
                Text(
                    text = issue.incorrectWord,
                    style = MaterialTheme.typography.bodyMedium.copy(
                        fontWeight = FontWeight.Medium
                    ),
                    color = MaterialTheme.colorScheme.error
                )
            }

            Icon(
                Icons.Default.ChevronRight,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f),
                modifier = Modifier.size(20.dp)
            )
        }
    }
}

private fun getIssueTypeColor(issueType: IssueType): Color {
    return when (issueType) {
        IssueType.SPELLING -> Color(0xFFF44336)
        IssueType.GRAMMAR -> Color(0xFFFF9800)
        IssueType.PUNCTUATION -> Color(0xFF4CAF50)
        IssueType.HONORIFIC -> Color(0xFF9C27B0)
        IssueType.WORD_CHOICE -> Color(0xFF2196F3)
        IssueType.CAPITALIZATION -> Color(0xFF795548)
    }
}
