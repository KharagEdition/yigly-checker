package com.kharagedition.yiglychecker.presentation.assistant

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Create
import androidx.compose.material.icons.filled.FormatListBulleted
import androidx.compose.material.icons.filled.HelpOutline
import androidx.compose.material.icons.filled.Mail
import androidx.compose.material.icons.filled.Notes
import androidx.compose.material.icons.filled.ShortText
import androidx.compose.material.icons.filled.Subtitles
import androidx.compose.material.icons.filled.Summarize
import androidx.compose.ui.graphics.vector.ImageVector

/** The icon for an assistant's `icon` name (`ASSISTANT_ICONS`); unknown names get the sparkle. */
fun assistantIcon(name: String?): ImageVector = when (name) {
    "caption" -> Icons.Filled.Subtitles
    "letter" -> Icons.Filled.Create
    "notes" -> Icons.Filled.Notes
    "mail" -> Icons.Filled.Mail
    "summary" -> Icons.Filled.Summarize
    "explain" -> Icons.Filled.HelpOutline
    "pen" -> Icons.Filled.ShortText
    "list" -> Icons.Filled.FormatListBulleted
    "chat" -> Icons.Filled.Chat
    else -> Icons.Filled.AutoAwesome
}
