package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DataUsage
import androidx.compose.material.icons.filled.Memory
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material.icons.filled.Timer
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse
import com.kharagedition.yiglychecker.data.repository.Language
import com.kharagedition.yiglychecker.data.repository.LanguageRepository

@Composable
fun TranslationView(
    originalText: String,
    translatedText: String?,
    sourceLanguage: Language?,
    targetLanguage: Language?,
    translateResponse: TranslateResponse?,
    onLanguageSelected: (source: Language, target: Language) -> Unit,
    onSwapLanguages: () -> Unit,
    onUseTranslation: (String) -> Unit,
    onBack: () -> Unit
) {
    val languages = remember { LanguageRepository.getSupportedLanguages() }
    var selectedSource by remember { mutableStateOf(sourceLanguage ?: languages[0]) }
    var selectedTarget by remember { mutableStateOf(targetLanguage ?: languages[1]) }
    var showSourcePicker by remember { mutableStateOf(false) }
    var showTargetPicker by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFFFAFAFA))
    ) {
        // Header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.Default.ArrowBack,
                    contentDescription = "Back",
                    tint = Color(0xFF333333)
                )
            }
            Text(
                text = "Translate",
                fontSize = 18.sp,
                fontWeight = FontWeight.SemiBold,
                color = Color(0xFF1A1A1A),
                modifier = Modifier.weight(1f)
            )
        }

        HorizontalDivider(color = Color.LightGray.copy(alpha = 0.3f))

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
        ) {
            // Compact Language Selector (Google Translate style)
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                shape = RoundedCornerShape(16.dp),
                color = Color.White,
                shadowElevation = 2.dp
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    // Source Language
                    LanguageButton(
                        language = selectedSource,
                        onClick = { showSourcePicker = true },
                        modifier = Modifier.weight(1f)
                    )

                    // Swap Button
                    IconButton(
                        onClick = {
                            val temp = selectedSource
                            selectedSource = selectedTarget
                            selectedTarget = temp
                            if (translatedText != null) {
                                onSwapLanguages()
                            }
                        },
                        modifier = Modifier
                            .padding(horizontal = 8.dp)
                            .size(40.dp)
                            .background(Color(0xFFFF9800).copy(alpha = 0.1f), CircleShape)
                    ) {
                        Icon(
                            Icons.Default.SwapHoriz,
                            contentDescription = "Swap",
                            tint = Color(0xFFFF9800),
                            modifier = Modifier.size(20.dp)
                        )
                    }

                    // Target Language
                    LanguageButton(
                        language = selectedTarget,
                        onClick = { showTargetPicker = true },
                        modifier = Modifier.weight(1f)
                    )
                }
            }

            // Translate Button
            if (sourceLanguage == null || targetLanguage == null) {
                Button(
                    onClick = {
                        onLanguageSelected(selectedSource, selectedTarget)
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                        .height(52.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFFFF9800)
                    ),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Icon(
                        Icons.Default.Translate,
                        contentDescription = null,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Translate", fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                }
            }

            // Translation Result
            translatedText?.let {
                TranslationResultView(
                    originalText = originalText,
                    translatedText = it,
                    sourceLanguage = selectedSource,
                    targetLanguage = selectedTarget,
                    onUseTranslation = onUseTranslation
                )

                // Stats
                translateResponse?.let { response ->
                    TranslationStatsCompact(response)
                }
            }
        }

        // Language Picker Dialogs
        if (showSourcePicker) {/*
            LanguagePickerDialog(
                title = "Translate from",
                languages = languages.filter { it != selectedTarget },
                selectedLanguage = selectedSource,
                onLanguageSelected = {
                    selectedSource = it
                    showSourcePicker = false
                },
                onDismiss = { showSourcePicker = false }
            )*/
        }

        if (showTargetPicker) {
            /*  LanguagePickerDialog(
                  title = "Translate to",
                  languages = languages.filter { it != selectedSource },
                  selectedLanguage = selectedTarget,
                  onLanguageSelected = {
                      selectedTarget = it
                      showTargetPicker = false
                  },
                  onDismiss = { showTargetPicker = false }
              )*/
        }
    }
}

@Composable
private fun LanguageButton(
    language: Language,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier.clickable(onClick = onClick),
        shape = RoundedCornerShape(12.dp),
        color = Color(0xFFF5F5F5)
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = language.flag,
                fontSize = 20.sp
            )
            Spacer(modifier = Modifier.width(6.dp))
            Column(
                horizontalAlignment = Alignment.Start
            ) {
                Text(
                    text = language.name,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = Color(0xFF1A1A1A)
                )
                Text(
                    text = language.nativeName,
                    fontSize = 10.sp,
                    color = Color(0xFF666666)
                )
            }
            Spacer(modifier = Modifier.width(4.dp))
            Icon(
                Icons.Default.ArrowDropDown,
                contentDescription = null,
                tint = Color(0xFF666666),
                modifier = Modifier.size(20.dp)
            )
        }
    }
}

@Composable
private fun LanguagePickerDialog(
    title: String,
    languages: List<Language>,
    selectedLanguage: Language,
    onLanguageSelected: (Language) -> Unit,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = title,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold
            )
        },
        text = {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                languages.forEach { language ->
                    LanguagePickerItem(
                        language = language,
                        isSelected = language == selectedLanguage,
                        onClick = { onLanguageSelected(language) }
                    )
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel")
            }
        },
        shape = RoundedCornerShape(20.dp)
    )
}

@Composable
private fun LanguagePickerItem(
    language: Language,
    isSelected: Boolean,
    onClick: () -> Unit
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(12.dp),
        color = if (isSelected) Color(0xFFFF9800).copy(alpha = 0.1f) else Color.White,
        border = if (isSelected) ButtonDefaults.outlinedButtonBorder else null
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = language.flag,
                    fontSize = 24.sp
                )
                Column {
                    Text(
                        text = language.name,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Medium,
                        color = Color(0xFF1A1A1A)
                    )
                    Text(
                        text = language.nativeName,
                        fontSize = 12.sp,
                        color = Color(0xFF666666)
                    )
                }
            }

            if (isSelected) {
                Icon(
                    Icons.Default.CheckCircle,
                    contentDescription = null,
                    tint = Color(0xFFFF9800),
                    modifier = Modifier.size(24.dp)
                )
            }
        }
    }
}

@Composable
private fun TranslationResultView(
    originalText: String,
    translatedText: String,
    sourceLanguage: Language,
    targetLanguage: Language,
    onUseTranslation: (String) -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Original Text
        TranslationTextBox(
            label = sourceLanguage.name,
            text = originalText,
            flag = sourceLanguage.flag,
            backgroundColor = Color(0xFFE3F2FD),
            labelColor = Color(0xFF2196F3)
        )

        // Arrow
        Box(
            modifier = Modifier.fillMaxWidth(),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                Icons.Default.ArrowDownward,
                contentDescription = null,
                tint = Color(0xFFFF9800),
                modifier = Modifier.size(24.dp)
            )
        }

        // Translated Text
        TranslationTextBox(
            label = targetLanguage.name,
            text = translatedText,
            flag = targetLanguage.flag,
            backgroundColor = Color(0xFFFFF3E0),
            labelColor = Color(0xFFFF9800)
        )

        // Use Button
        Button(
            onClick = { onUseTranslation(translatedText) },
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = Color(0xFF4CAF50)
            ),
            shape = RoundedCornerShape(12.dp)
        ) {
            Icon(
                Icons.Default.CheckCircle,
                contentDescription = null,
                modifier = Modifier.size(20.dp)
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = "Use Translation",
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold
            )
        }
    }
}

@Composable
private fun TranslationTextBox(
    label: String,
    text: String,
    flag: String,
    backgroundColor: Color,
    labelColor: Color
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = backgroundColor,
        shadowElevation = 1.dp
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            // Label
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = flag,
                    fontSize = 16.sp
                )
                Text(
                    text = label,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = labelColor
                )
            }

            // Text
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = Color.White
            ) {
                Text(
                    text = text,
                    fontSize = 15.sp,
                    lineHeight = 22.sp,
                    color = Color(0xFF1A1A1A),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp)
                )
            }

            // Character count
            Text(
                text = "${text.length} characters",
                fontSize = 11.sp,
                color = Color(0xFF666666)
            )
        }
    }
}

@Composable
private fun TranslationStatsCompact(response: TranslateResponse) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp),
        shape = RoundedCornerShape(12.dp),
        color = Color.White,
        shadowElevation = 1.dp
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            horizontalArrangement = Arrangement.SpaceEvenly,
            verticalAlignment = Alignment.CenterVertically
        ) {
            StatItem(
                icon = Icons.Default.Timer,
                value = "${(response.processingTimeMs / 1000).format(1)}s",
                label = "Time"
            )
            VerticalDivider(
                modifier = Modifier
                    .height(30.dp)
                    .width(1.dp),
                color = Color.LightGray
            )
            StatItem(
                icon = Icons.Default.Memory,
                value = "${response.metadata.totalTokens}",
                label = "Tokens"
            )
            VerticalDivider(
                modifier = Modifier
                    .height(30.dp)
                    .width(1.dp),
                color = Color.LightGray
            )
            StatItem(
                icon = Icons.Default.DataUsage,
                value = "${response.chunksCount}",
                label = "Chunks"
            )
        }
    }
}

@Composable
private fun StatItem(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    value: String,
    label: String
) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            icon,
            contentDescription = null,
            tint = Color(0xFF666666),
            modifier = Modifier.size(16.dp)
        )
        Column(
            horizontalAlignment = Alignment.Start
        ) {
            Text(
                text = value,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                color = Color(0xFF1A1A1A)
            )
            Text(
                text = label,
                fontSize = 10.sp,
                color = Color(0xFF666666)
            )
        }
    }
}

private fun Double.format(decimals: Int): String {
    return "%.${decimals}f".format(this)
}