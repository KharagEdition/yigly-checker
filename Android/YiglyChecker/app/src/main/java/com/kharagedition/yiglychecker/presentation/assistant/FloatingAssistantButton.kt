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
import androidx.compose.foundation.interaction.MutableInteractionSource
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

// Corner radius values for the speech-bubble shaped FAB
private const val ROUND_CORNER_RADIUS = 23f
private const val SHARP_CORNER_RADIUS = 4f

// Animation duration constants
private const val ANIMATION_DURATION_MS = 350
private const val PULSE_ANIMATION_DURATION_MS = 2200

// Size constants
private const val FAB_SIZE_DP = 50
private const val FAB_INNER_SIZE_DP = 38
private const val DRAG_HANDLE_WIDTH_DP = 32
private const val DRAG_HANDLE_HEIGHT_DP = 4

// Drag threshold constants
private const val DRAG_UP_THRESHOLD = -150f
private const val DRAG_COLLAPSE_THRESHOLD = 150f
private const val DRAG_DISMISS_THRESHOLD = 200f

// Color constants
private val GRADIENT_START_COLOR = Color(0xFF258859)
private val GRADIENT_END_COLOR = Color(0xFF1E9351)

/** Bottom sheet height fractions (0.0–1.0 of screen height) */
object SheetHeight {
    const val DEFAULT = 0.50f
    const val GRAMMAR_ISSUES = 0.85f
    const val GRAMMAR_ALL_CLEAR = 0.45f
    const val TONE_SUGGESTIONS = 0.50f
    const val TRANSLATION_RESULT = 0.65f
    const val CONTENT_GENERATION = 0.95f
    const val FULL_EXPANDED = 0.92f
}

/**
 * A speech-bubble shaped floating action button with the Yigly branding.
 * The sharp corner flips to face the nearest screen edge.
 *
 * @param isOnLeftSide If true, the sharp corner is on the bottom-left; otherwise bottom-right.
 */
@Composable
fun FloatingAssistantButton(isOnLeftSide: Boolean = false) {
    val animSpec =
        tween<Float>(durationMillis = ANIMATION_DURATION_MS, easing = FastOutSlowInEasing)

    val bottomStartRadius by animateFloatAsState(
        targetValue = if (isOnLeftSide) SHARP_CORNER_RADIUS else ROUND_CORNER_RADIUS,
        animationSpec = animSpec,
        label = "bottomStartRadius"
    )
    val bottomEndRadius by animateFloatAsState(
        targetValue = if (isOnLeftSide) ROUND_CORNER_RADIUS else SHARP_CORNER_RADIUS,
        animationSpec = animSpec,
        label = "bottomEndRadius"
    )

    val animatedShape = RoundedCornerShape(
        topStart = ROUND_CORNER_RADIUS.dp,
        topEnd = ROUND_CORNER_RADIUS.dp,
        bottomStart = bottomStartRadius.dp,
        bottomEnd = bottomEndRadius.dp
    )

    val infiniteTransition = rememberInfiniteTransition(label = "pulseTransition")
    val pulseAlpha by infiniteTransition.animateFloat(
        initialValue = 0.12f,
        targetValue = 0.35f,
        animationSpec = infiniteRepeatable(
            animation = tween(PULSE_ANIMATION_DURATION_MS, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "pulseAlpha"
    )

    Box(
        modifier = Modifier.size(FAB_SIZE_DP.dp),
        contentAlignment = Alignment.Center
    ) {
        Box(
            modifier = Modifier
                .size(FAB_INNER_SIZE_DP.dp)
                .background(
                    color = Color(0xFF00C853).copy(alpha = pulseAlpha * 0.25f),
                    shape = animatedShape
                )
        )

        Box(
            modifier = Modifier
                .size(FAB_INNER_SIZE_DP.dp)
                .shadow(8.dp, animatedShape)
                .background(
                    brush = Brush.linearGradient(
                        colors = listOf(GRADIENT_START_COLOR, GRADIENT_END_COLOR)
                    ),
                    shape = animatedShape
                ),
            contentAlignment = Alignment.Center
        ) {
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
                    lineHeight = 18.sp
                )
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

/**
 * The main assistant bottom sheet that provides grammar checking, tone adjustment,
 * and translation features.
 *
 * @param inputText The text from the editor to analyze
 * @param repository Repository for API calls
 * @param onClose Callback when the sheet is dismissed
 * @param onTextReplaced Callback with the corrected/translated text
 * @param onRequestFocus Callback to make window focusable for keyboard input
 * @param onReleaseFocus Callback to make window non-focusable again
 * @param onSetKeepOpen Callback to set keep-open flag when keyboard hides
 */
@Composable
fun AssistantBottomSheet(
    inputText: String,
    repository: AssistantRepositoryImpl,
    onClose: () -> Unit,
    onTextReplaced: (String) -> Unit,
    onRequestFocus: () -> Unit = {},
    onReleaseFocus: () -> Unit = {},
    onSetKeepOpen: (Boolean) -> Unit = {}
) {
    val viewModel: AssistantViewModel = viewModel(
        factory = AssistantViewModelFactory(repository)
    )

    val uiState by viewModel.uiState.collectAsState()
    var isVisible by remember { mutableStateOf(false) }
    var dragOffset by remember { mutableFloatStateOf(0f) }
    var isExpandedByDrag by remember { mutableStateOf(false) }

    val contentTargetHeight = when {
        isExpandedByDrag -> SheetHeight.FULL_EXPANDED
        uiState.selectedOption == AssistantOption.GRAMMAR &&
                uiState.grammarIssues.isNotEmpty() -> SheetHeight.GRAMMAR_ISSUES

        uiState.selectedOption == AssistantOption.GRAMMAR &&
                uiState.correctedText != null && uiState.grammarIssues.isEmpty() -> SheetHeight.GRAMMAR_ALL_CLEAR

        uiState.suggestions.isNotEmpty() -> SheetHeight.TONE_SUGGESTIONS
        uiState.selectedOption == AssistantOption.TRANSLATE &&
                uiState.translatedText != null -> SheetHeight.TRANSLATION_RESULT

        uiState.selectedOption == AssistantOption.GENERATE -> SheetHeight.CONTENT_GENERATION
        else -> SheetHeight.DEFAULT
    }

    LaunchedEffect(inputText) { viewModel.setInputText(inputText) }
    LaunchedEffect(uiState.selectedOption) { isExpandedByDrag = false }
    LaunchedEffect(Unit) { isVisible = true }

    fun animateClose() {
        if (isVisible) isVisible = false
    }

    val animatedHeight by animateFloatAsState(
        targetValue = if (isVisible) contentTargetHeight else 0f,
        animationSpec = tween(durationMillis = ANIMATION_DURATION_MS, easing = FastOutSlowInEasing),
        finishedListener = { finalVal ->
            if (finalVal == 0f && !isVisible) onClose()
        },
        label = "sheetHeight"
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                MaterialTheme.colorScheme.scrim.copy(
                    alpha = 0.5f * animatedHeight / contentTargetHeight.coerceAtLeast(0.01f)
                )
            )
            .clickable(
                indication = null,
                interactionSource = remember { MutableInteractionSource() }
            ) { animateClose() }
    ) {
        if (animatedHeight > 0.01f) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .fillMaxHeight(animatedHeight)
                    .align(Alignment.BottomCenter)
                    .clickable(
                        indication = null,
                        interactionSource = remember { MutableInteractionSource() }
                    ) { }
                    .pointerInput(Unit) {
                        detectVerticalDragGestures(
                            onDragEnd = {
                                when {
                                    dragOffset < DRAG_UP_THRESHOLD -> isExpandedByDrag = true
                                    dragOffset > DRAG_COLLAPSE_THRESHOLD && isExpandedByDrag -> isExpandedByDrag =
                                        false

                                    dragOffset > DRAG_DISMISS_THRESHOLD && !isExpandedByDrag -> animateClose()
                                }
                                dragOffset = 0f
                            },
                            onVerticalDrag = { _, dragAmount ->
                                dragOffset += dragAmount
                            }
                        )
                    },
                color = MaterialTheme.colorScheme.surface,
                tonalElevation = 8.dp,
                shadowElevation = 8.dp,
                shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp)
            ) {
                Column(modifier = Modifier.fillMaxSize()) {
                    DragHandle()
                    AssistantHeader(onClose = { animateClose() })
                    Divider(
                        color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f),
                        thickness = 1.dp
                    )

                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth()
                    ) {
                        when {
                            uiState.selectedOption == null -> {
                                MainOptionsView(
                                    inputText = uiState.inputText,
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
                                    onUseCorrection = { newText -> onTextReplaced(newText) },
                                    onCloseSheet = { animateClose() },
                                    onAcceptAll = { viewModel.acceptAllCorrections() },
                                    onBack = { viewModel.clearSuggestions() },
                                    onReload = { viewModel.retryGrammarCheck() },
                                    hasError = uiState.hasGrammarError,
                                    errorMessage = uiState.error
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
                                    onBack = { viewModel.clearSuggestions() }
                                )
                            }

                            uiState.selectedOption == AssistantOption.GENERATE -> {
                                ContentGenerationView(
                                    state = uiState.contentGenerationState,
                                    onContextChanged = { viewModel.updateContextText(it) },
                                    onInstructionChanged = { viewModel.updateInstruction(it) },
                                    onGenerate = { viewModel.startGeneration() },
                                    onRegenerate = { viewModel.regenerateContent() },
                                    onInsert = { newText ->
                                        onTextReplaced(newText)
                                        animateClose()
                                    },
                                    onBack = {
                                        viewModel.resetContentGeneration()
                                        onSetKeepOpen(false) // Reset flag when going back
                                    },
                                    onClearError = { viewModel.clearContentGenerationError() },
                                    onRequestFocus = onRequestFocus,
                                    onReleaseFocus = onReleaseFocus,
                                    onSetKeepOpen = onSetKeepOpen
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

                    uiState.error?.let { error ->
                        ErrorBanner(message = error, onDismiss = { viewModel.clearError() })
                    }

                    if (uiState.isLoading && uiState.suggestions.isEmpty()) {
                        LoadingIndicator()
                    }
                }
            }
        }
    }
}

/** Drag handle at the top of the bottom sheet */
@Composable
private fun DragHandle() {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp),
        contentAlignment = Alignment.Center
    ) {
        Surface(
            modifier = Modifier
                .width(DRAG_HANDLE_WIDTH_DP.dp)
                .height(DRAG_HANDLE_HEIGHT_DP.dp),
            shape = RoundedCornerShape(2.dp),
            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.4f)
        ) {}
    }
}

/** Header section with app icon, title, and close button */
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

        IconButton(onClick = onClose, modifier = Modifier.size(40.dp)) {
            Icon(
                Icons.Default.Close,
                contentDescription = stringResource(R.string.close),
                tint = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

/** Main menu showing the three assistant options */
@Composable
private fun MainOptionsView(
    inputText: String,
    onOptionSelected: (AssistantOption) -> Unit
) {
    val isTextEmpty = inputText.isBlank()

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

        // Show error banner at top if text is empty
        if (isTextEmpty) {
            EmptyTextErrorBanner()
        }

        // Generate with AI - First (always enabled)
        /* OptionCard(
             icon = Icons.Default.AutoAwesome,
             title = stringResource(R.string.generate_content),
             description = stringResource(R.string.generate_content_desc),
             isEnabled = true,
             onClick = { onOptionSelected(AssistantOption.GENERATE) }
         )*/

        // Grammar Check
        OptionCard(
            icon = Icons.Default.Spellcheck,
            title = stringResource(R.string.grammar_check_title),
            description = stringResource(R.string.grammar_check_desc),
            isEnabled = !isTextEmpty,
            onClick = { onOptionSelected(AssistantOption.GRAMMAR) }
        )

        // Adjust Tone
        OptionCard(
            icon = Icons.Default.Tune,
            title = stringResource(R.string.adjust_tone),
            description = stringResource(R.string.adjust_tone_desc),
            isEnabled = !isTextEmpty,
            onClick = { onOptionSelected(AssistantOption.TONE) }
        )

        // Translate
        OptionCard(
            icon = Icons.Default.Translate,
            title = stringResource(R.string.translate_option),
            description = stringResource(R.string.translate_option_desc),
            isEnabled = !isTextEmpty,
            onClick = { onOptionSelected(AssistantOption.TRANSLATE) }
        )
    }
}

/** Error banner shown when text field is empty */
@Composable
private fun EmptyTextErrorBanner() {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(8.dp),
        color = MaterialTheme.colorScheme.errorContainer,
        tonalElevation = 0.dp
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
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
                text = "Please add some text to process",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onErrorContainer
            )
        }
    }
}

/** A clickable option card for the main menu */
@Composable
private fun OptionCard(
    icon: ImageVector,
    title: String,
    description: String,
    isEnabled: Boolean = true,
    onClick: () -> Unit
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(
                enabled = isEnabled,
                onClick = onClick
            ),
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = if (isEnabled) 1.dp else 0.dp,
        shadowElevation = if (isEnabled) 1.dp else 0.dp
    ) {
        Row(
            modifier = Modifier.padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Icon(
                icon,
                contentDescription = null,
                tint = if (isEnabled) {
                    MaterialTheme.colorScheme.primary
                } else {
                    MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.3f)
                },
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
                    color = if (isEnabled) {
                        MaterialTheme.colorScheme.onSurface
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f)
                    }
                )
                Text(
                    text = description,
                    style = MaterialTheme.typography.bodySmall,
                    color = if (isEnabled) {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.3f)
                    }
                )
            }

            Icon(
                Icons.Default.ChevronRight,
                contentDescription = null,
                tint = if (isEnabled) {
                    MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f)
                } else {
                    MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.2f)
                },
                modifier = Modifier.size(20.dp)
            )
        }
    }
}

/** Error banner displayed at the bottom of the sheet */
@Composable
fun ErrorBanner(message: String, onDismiss: () -> Unit) {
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
            IconButton(onClick = onDismiss, modifier = Modifier.size(24.dp)) {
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

/** Loading indicator with processing text */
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
