package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Error
import androidx.compose.material.icons.filled.Spellcheck
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.data.repository.AssistantRepositoryImpl

/**
 * Speech-bubble / dialog-popup shaped FAB.
 * The sharp corner flips to always face the nearest screen edge:
 *   • On the RIGHT side → sharp bottom-RIGHT corner
 *   • On the LEFT side  → sharp bottom-LEFT corner
 * The corner radii animate smoothly when the side changes.
 */
private const val ROUND_CORNER = 23f   // fully round
private const val SHARP_CORNER = 4f    // the "tail" corner

@Composable
fun FloatingAssistantButton(isOnLeftSide: Boolean = false) {
    // ── Animate corner radii when side changes ──────────────────────
    val animSpec = tween<Float>(durationMillis = 350, easing = FastOutSlowInEasing)

    val bottomStartRadius by animateFloatAsState(
        targetValue = if (isOnLeftSide) SHARP_CORNER else ROUND_CORNER,
        animationSpec = animSpec,
        label = "bottomStart"
    )
    val bottomEndRadius by animateFloatAsState(
        targetValue = if (isOnLeftSide) ROUND_CORNER else SHARP_CORNER,
        animationSpec = animSpec,
        label = "bottomEnd"
    )

    val animatedShape = RoundedCornerShape(
        topStart = ROUND_CORNER.dp,
        topEnd = ROUND_CORNER.dp,
        bottomStart = bottomStartRadius.dp,
        bottomEnd = bottomEndRadius.dp
    )

    // ── Pulse glow ──────────────────────────────────────────────────
    val infiniteTransition = rememberInfiniteTransition(label = "pulse")
    val pulseAlpha by infiniteTransition.animateFloat(
        initialValue = 0.12f,
        targetValue = 0.35f,
        animationSpec = infiniteRepeatable(
            animation = tween(2200, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "pulseAlpha"
    )

    // ── Layout ──────────────────────────────────────────────────────
    Box(
        modifier = Modifier.size(50.dp),
        contentAlignment = Alignment.Center
    ) {
        // Subtle outer glow pulse
        Box(
            modifier = Modifier
                .size(38.dp)
                .background(
                    color = Color(0xFF00C853).copy(alpha = pulseAlpha * 0.25f),
                    shape = animatedShape
                )
        )

        // Main button body
        Box(
            modifier = Modifier
                .size(38.dp)
                .shadow(8.dp, animatedShape)
                .background(
                    brush = Brush.linearGradient(
                        colors = listOf(
                            Color(0xFF258859),
                            Color(0xFF1E9351)
                        )
                    ),
                    shape = animatedShape
                ),
            contentAlignment = Alignment.Center
        ) {
            // Branded "Y" with underline accent
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                Text(
                    text = "Y",
                    color = Color.White,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.ExtraBold,
                    letterSpacing = 0.sp,
                    lineHeight = 18.sp,
                )
                // Accent underline bar
                Box(
                    modifier = Modifier
                        .width(12.dp)
                        .height(2.dp)
                        .background(
                            color = Color.White.copy(alpha = 0.85f),
                            shape = RoundedCornerShape(1.dp)
                        )
                )
            }
        }
    }
}

@Composable
fun AssistantBottomSheet(
    inputText: String,
    repository: AssistantRepositoryImpl,
    onClose: () -> Unit,
    onTextReplaced: (String) -> Unit
) {
    val viewModel: AssistantViewModel = viewModel(
        factory = AssistantViewModelFactory(repository)
    )

    val uiState by viewModel.uiState.collectAsState()
    var sheetHeight by remember { mutableFloatStateOf(0.6f) }
    var dragOffset by remember { mutableFloatStateOf(0f) }
    var isVisible by remember { mutableStateOf(false) }

    // Update input text whenever it changes (e.g., when FAB is clicked again)
    LaunchedEffect(inputText) {
        viewModel.setInputText(inputText)
    }

    // Handle sheet visibility
    LaunchedEffect(Unit) {
        isVisible = true
    }

    // Helper: animate close then call onClose after animation finishes
    fun animateClose() {
        if (isVisible) {
            isVisible = false
            // onClose will be called by finishedListener below
        }
    }

    val animatedHeight by animateFloatAsState(
        targetValue = if (isVisible) sheetHeight else 0f,
        animationSpec = tween(durationMillis = 300, easing = FastOutSlowInEasing),
        finishedListener = { finalVal ->
            // Only call onClose after the slide-down animation completes
            if (finalVal == 0f && !isVisible) {
                onClose()
            }
        },
        label = "sheetHeight"
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.scrim.copy(alpha = 0.5f * animatedHeight))
            .clickable(
                indication = null,
                interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
            ) {
                // Clicking outside the sheet → smooth close
                animateClose()
            }
    ) {
        if (animatedHeight > 0.01f) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .fillMaxHeight(animatedHeight)
                    .align(Alignment.BottomCenter)
                    // Consume clicks on the sheet so they don't close it
                    .clickable(
                        indication = null,
                        interactionSource = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                    ) { /* consume */ }
                    .pointerInput(Unit) {
                        detectVerticalDragGestures(
                            onDragEnd = {
                                when {
                                    dragOffset < -200 && sheetHeight < 0.9f -> sheetHeight = 0.95f
                                    dragOffset > 200 && sheetHeight > 0.7f -> sheetHeight = 0.6f
                                    dragOffset > 300 && sheetHeight <= 0.7f -> animateClose()
                                }
                                dragOffset = 0f
                            },
                            onVerticalDrag = { _, dragAmount ->
                                dragOffset += dragAmount
                                val newHeight =
                                    (sheetHeight - dragAmount / 2000f).coerceIn(0.4f, 0.95f)
                                sheetHeight = newHeight
                            }
                        )
                    },
                color = MaterialTheme.colorScheme.surface,
                tonalElevation = 8.dp,
                shadowElevation = 8.dp,
                shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp)
            ) {
                Column(
                    modifier = Modifier.fillMaxSize()
                ) {
                    // Drag Handle
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 8.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Surface(
                            modifier = Modifier
                                .width(32.dp)
                                .height(4.dp),
                            shape = RoundedCornerShape(2.dp),
                            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.4f)
                        ) {}
                    }

                    // Header
                    AssistantHeader(
                        onClose = { animateClose() }
                    )

                    Divider(
                        color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f),
                        thickness = 1.dp
                    )

                    // Main Content
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth()
                    ) {
                        when {
                            uiState.selectedOption == null -> {
                                MainOptionsView(
                                    onOptionSelected = { viewModel.selectMainOption(it) }
                                )
                            }

                            uiState.selectedOption == AssistantOption.GRAMMAR -> {
                                GrammarCheckView(
                                    originalText = uiState.inputText,
                                    correctedText = uiState.correctedText,
                                    issues = uiState.grammarIssues,
                                    groupedCorrections = uiState.groupedCorrections,
                                    selectedIssueIndex = uiState.selectedIssueIndex,
                                    onIssueSelected = { viewModel.selectIssue(it) },
                                    onApplyCorrection = { issueIndex, suggestion ->
                                        viewModel.applyCorrection(issueIndex, suggestion)
                                    },
                                    onReplaceAllInGroup = { groupId, suggestion ->
                                        viewModel.replaceAllInGroup(groupId, suggestion)
                                    },
                                    onDismissIssueCard = { viewModel.dismissIssueCard() },
                                    onUseCorrection = { newText ->
                                        onTextReplaced(newText)
                                    },
                                    onCloseSheet = { animateClose() },
                                    onAcceptAll = { viewModel.acceptAllCorrections() },
                                    onBack = { viewModel.clearSuggestions() },
                                    onReload = { viewModel.retryGrammarCheck() }
                                )
                            }

                            uiState.selectedOption == AssistantOption.TRANSLATE -> {
                                TranslationView(
                                    originalText = uiState.inputText,
                                    translatedText = uiState.translatedText,
                                    sourceLanguage = uiState.sourceLanguage,
                                    targetLanguage = uiState.targetLanguage,
                                    translateResponse = uiState.translateResponse,
                                    onLanguageSelected = { source, target ->
                                        viewModel.selectLanguages(source, target)
                                    },
                                    onSwapLanguages = { viewModel.swapLanguages() },
                                    onUseTranslation = { translatedText ->
                                        onTextReplaced(translatedText)
                                        animateClose()
                                    },
                                    onBack = { viewModel.clearSuggestions() },
                                )
                            }

                            uiState.showToneOptions -> {
                                ToneOptionsView(
                                    toneOptions = viewModel.getToneOptions(),
                                    selectedTone = uiState.selectedTone,
                                    onToneSelected = { viewModel.selectToneOption(it) },
                                    onBack = { viewModel.clearSuggestions() }
                                )
                            }
                        }

                        // Suggestions Overlay
                        androidx.compose.animation.AnimatedVisibility(
                            visible = uiState.suggestions.isNotEmpty(),
                            enter = slideInVertically(initialOffsetY = { it }) + fadeIn(),
                            exit = slideOutVertically(targetOffsetY = { it }) + fadeOut()
                        ) {
                            SuggestionsView(
                                suggestions = uiState.suggestions,
                                isLoading = uiState.isLoading,
                                onSuggestionSelected = { suggestion ->
                                    onTextReplaced(suggestion)
                                    viewModel.clearSuggestions()
                                    animateClose()
                                },
                                onClose = { viewModel.clearSuggestions() }
                            )
                        }
                    }

                    // Error Banner
                    uiState.error?.let { error ->
                        ErrorBanner(
                            message = error,
                            onDismiss = { viewModel.clearError() }
                        )
                    }

                    // Loading Indicator
                    if (uiState.isLoading && uiState.suggestions.isEmpty()) {
                        LoadingIndicator()
                    }
                }
            }
        }
    }
}

@Composable
private fun AssistantHeader(onClose: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Surface(
                modifier = Modifier.size(40.dp),
                shape = CircleShape,
                color = MaterialTheme.colorScheme.primaryContainer
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        Icons.Default.AutoAwesome,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onPrimaryContainer,
                        modifier = Modifier.size(20.dp)
                    )
                }
            }

            Column {
                Text(
                    text = stringResource(R.string.writing_assistant),
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.SemiBold
                    ),
                    color = MaterialTheme.colorScheme.onSurface
                )
                Text(
                    text = stringResource(R.string.ai_powered),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }

        IconButton(
            onClick = onClose,
            modifier = Modifier.size(40.dp)
        ) {
            Icon(
                Icons.Default.Close,
                contentDescription = stringResource(R.string.close),
                tint = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun MainOptionsView(onOptionSelected: (AssistantOption) -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            text = stringResource(R.string.how_can_i_help),
            style = MaterialTheme.typography.titleSmall.copy(
                fontWeight = FontWeight.SemiBold
            ),
            color = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.padding(bottom = 4.dp)
        )

        OptionCard(
            icon = Icons.Default.Spellcheck,
            title = stringResource(R.string.grammar_check_title),
            description = stringResource(R.string.grammar_check_desc),
            onClick = { onOptionSelected(AssistantOption.GRAMMAR) }
        )

        OptionCard(
            icon = Icons.Default.Tune,
            title = stringResource(R.string.adjust_tone),
            description = stringResource(R.string.adjust_tone_desc),
            onClick = { onOptionSelected(AssistantOption.TONE) }
        )

        OptionCard(
            icon = Icons.Default.Translate,
            title = stringResource(R.string.translate_option),
            description = stringResource(R.string.translate_option_desc),
            onClick = { onOptionSelected(AssistantOption.TRANSLATE) }
        )
    }
}

@Composable
private fun OptionCard(
    icon: ImageVector,
    title: String,
    description: String,
    onClick: () -> Unit
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 1.dp,
        shadowElevation = 1.dp
    ) {
        Row(
            modifier = Modifier.padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Icon(
                icon,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(24.dp)
            )

            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp)
            ) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.bodyLarge.copy(
                        fontWeight = FontWeight.Medium
                    ),
                    color = MaterialTheme.colorScheme.onSurface
                )
                Text(
                    text = description,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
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

@Composable
fun ErrorBanner(
    message: String,
    onDismiss: () -> Unit
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(16.dp),
        shape = RoundedCornerShape(8.dp),
        color = MaterialTheme.colorScheme.errorContainer,
        tonalElevation = 0.dp
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Top
        ) {
            Row(
                modifier = Modifier.weight(1f),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    Icons.Default.Error,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onErrorContainer,
                    modifier = Modifier.size(20.dp)
                )
                Text(
                    text = message,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onErrorContainer
                )
            }
            IconButton(
                onClick = onDismiss,
                modifier = Modifier.size(24.dp)
            ) {
                Icon(
                    Icons.Default.Close,
                    contentDescription = stringResource(R.string.dismiss),
                    tint = MaterialTheme.colorScheme.onErrorContainer,
                    modifier = Modifier.size(16.dp)
                )
            }
        }
    }
}

@Composable
fun LoadingIndicator() {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            CircularProgressIndicator(
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(32.dp),
                strokeWidth = 3.dp
            )
            Text(
                text = stringResource(R.string.processing),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}
