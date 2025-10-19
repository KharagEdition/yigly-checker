package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.animation.core.animateFloatAsState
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
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Error
import androidx.compose.material.icons.filled.Spellcheck
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.kharagedition.yiglychecker.data.repository.AssistantRepositoryImpl
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun FloatingAssistantButton() {
    Box(
        modifier = Modifier
            .size(42.dp)
            .shadow(8.dp, CircleShape)
            .background(
                brush = Brush.linearGradient(
                    colors = listOf(
                        Color(0xFF00C853),
                        Color(0xFF00E676)
                    )
                ),
                shape = CircleShape
            ),
        contentAlignment = Alignment.Center
    ) {
        Icon(
            Icons.Default.Edit,
            contentDescription = "Writing Assistant",
            tint = Color.White,
            modifier = Modifier.size(18.dp)
        )
    }
}

@Composable
fun AssistantBottomSheet(
    inputText: String,
    repository: AssistantRepositoryImpl,
    onClose: () -> Unit,
    onTextReplaced: (String) -> Unit
) {
    // Create ViewModel with factory
    val viewModel: AssistantViewModel = viewModel(
        factory = AssistantViewModelFactory(repository)
    )

    val uiState by viewModel.uiState.collectAsState()
    var sheetHeight by remember { mutableFloatStateOf(0.6f) }
    var dragOffset by remember { mutableFloatStateOf(0f) }
    var isVisible by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(Unit) {
        isVisible = true
        viewModel.setInputText(inputText)
    }

    val animatedHeight by animateFloatAsState(
        targetValue = if (isVisible) sheetHeight else 0f,
        animationSpec = tween(durationMillis = 300),
        label = "sheetHeight"
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.5f * animatedHeight))
            .clickable(enabled = false) { }
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight(animatedHeight)
                .align(Alignment.BottomCenter)
                .pointerInput(Unit) {
                    detectVerticalDragGestures(
                        onDragEnd = {
                            when {
                                dragOffset < -200 && sheetHeight < 0.9f -> sheetHeight = 0.95f
                                dragOffset > 200 && sheetHeight > 0.7f -> sheetHeight = 0.6f
                                dragOffset > 300 && sheetHeight <= 0.7f -> {
                                    isVisible = false
                                    scope.launch {
                                        delay(300)
                                        onClose()
                                    }
                                }
                            }
                            dragOffset = 0f
                        },
                        onVerticalDrag = { _, dragAmount ->
                            dragOffset += dragAmount
                            val newHeight = (sheetHeight - dragAmount / 2000f).coerceIn(0.4f, 0.95f)
                            sheetHeight = newHeight
                        }
                    )
                },
            color = Color(0xFFFAFAFA),
            shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)
        ) {
            Column(
                modifier = Modifier.fillMaxSize()
            ) {
                // Drag Handle
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 12.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Box(
                        modifier = Modifier
                            .width(40.dp)
                            .height(4.dp)
                            .background(
                                Color.Gray.copy(alpha = 0.3f),
                                RoundedCornerShape(2.dp)
                            )
                    )
                }

                // Header
                AssistantHeader(
                    onClose = {
                        isVisible = false
                        scope.launch {
                            delay(300)
                            onClose()
                        }
                    }
                )

                HorizontalDivider(color = Color.LightGray.copy(alpha = 0.3f))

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
                                selectedIssueIndex = uiState.selectedIssueIndex,
                                onIssueSelected = { viewModel.selectIssue(it) },
                                onApplyCorrection = { issueIndex, suggestionIndex ->
                                    viewModel.applyCorrection(issueIndex, suggestionIndex)
                                },
                                onUseCorrection = { correctedText ->
                                    onTextReplaced(correctedText)
                                    scope.launch {
                                        delay(300)
                                        onClose()
                                    }
                                },
                                onBack = { viewModel.clearSuggestions() }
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
                                    scope.launch {
                                        delay(300)
                                        onClose()
                                    }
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
                                scope.launch {
                                    delay(300)
                                    onClose()
                                }
                            },
                            onClose = { viewModel.clearSuggestions() }
                        )
                    }
                }

                // Error Snackbar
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

@Composable
private fun AssistantHeader(onClose: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 16.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .background(
                        brush = Brush.linearGradient(
                            colors = listOf(Color(0xFF00C853), Color(0xFF00E676))
                        ),
                        shape = CircleShape
                    ),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    Icons.Default.AutoAwesome,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier.size(20.dp)
                )
            }

            Column {
                Text(
                    text = "Writing Assistant",
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color(0xFF1A1A1A)
                )
                Text(
                    text = "Powered by AI",
                    fontSize = 12.sp,
                    color = Color.Gray,
                    fontWeight = FontWeight.Normal
                )
            }
        }

        IconButton(
            onClick = onClose,
            modifier = Modifier.size(40.dp)
        ) {
            Icon(
                Icons.Default.Close,
                contentDescription = "Close",
                tint = Color(0xFF666666)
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
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text(
            text = "How can I help you?",
            fontSize = 16.sp,
            fontWeight = FontWeight.SemiBold,
            color = Color(0xFF333333),
            modifier = Modifier.padding(bottom = 8.dp)
        )

        OptionCard(
            icon = Icons.Default.Spellcheck,
            title = "Grammar Check",
            description = "Fix grammar, spelling, and punctuation",
            color = Color(0xFF4CAF50),
            onClick = { onOptionSelected(AssistantOption.GRAMMAR) }
        )

        OptionCard(
            icon = Icons.Default.Tune,
            title = "Adjust Tone",
            description = "Make it formal, simple, academic, or funny",
            color = Color(0xFF2196F3),
            onClick = { onOptionSelected(AssistantOption.TONE) }
        )

        OptionCard(
            icon = Icons.Default.Translate,
            title = "Translate",
            description = "Translate to another language",
            color = Color(0xFFFF9800),
            onClick = { onOptionSelected(AssistantOption.TRANSLATE) }
        )
    }
}

@Composable
private fun OptionCard(
    icon: ImageVector,
    title: String,
    description: String,
    color: Color,
    onClick: () -> Unit
) {
    var isPressed by remember { mutableStateOf(false) }

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clickable {
                isPressed = true
                onClick()
            },
        shape = RoundedCornerShape(16.dp),
        color = Color.White,
        shadowElevation = 2.dp
    ) {
        Row(
            modifier = Modifier
                .padding(18.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .background(color.copy(alpha = 0.1f), CircleShape),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    icon,
                    contentDescription = null,
                    tint = color,
                    modifier = Modifier.size(24.dp)
                )
            }

            Column(
                modifier = Modifier.weight(1f)
            ) {
                Text(
                    text = title,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = Color(0xFF1A1A1A)
                )
                Text(
                    text = description,
                    fontSize = 13.sp,
                    color = Color(0xFF666666),
                    modifier = Modifier.padding(top = 4.dp)
                )
            }

            Icon(
                Icons.Default.ChevronRight,
                contentDescription = null,
                tint = Color(0xFFBBBBBB),
                modifier = Modifier.size(24.dp)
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
        shape = RoundedCornerShape(12.dp),
        color = Color(0xFFFFEBEE),
        shadowElevation = 2.dp
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                modifier = Modifier.weight(1f),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    Icons.Default.Error,
                    contentDescription = null,
                    tint = Color(0xFFD32F2F),
                    modifier = Modifier.size(24.dp)
                )
                Text(
                    text = message,
                    fontSize = 14.sp,
                    color = Color(0xFFD32F2F)
                )
            }
            IconButton(onClick = onDismiss) {
                Icon(
                    Icons.Default.Close,
                    contentDescription = "Dismiss",
                    tint = Color(0xFFD32F2F),
                    modifier = Modifier.size(20.dp)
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
                color = Color(0xFF00C853),
                modifier = Modifier.size(40.dp),
                strokeWidth = 4.dp
            )
            Text(
                text = "Processing your text...",
                fontSize = 14.sp,
                color = Color(0xFF666666),
                fontWeight = FontWeight.Medium
            )
        }
    }
}