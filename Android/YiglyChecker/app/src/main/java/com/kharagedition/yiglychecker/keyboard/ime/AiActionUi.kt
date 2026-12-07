package com.kharagedition.yiglychecker.keyboard.ime

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoFixHigh
import androidx.compose.material.icons.filled.Face
import androidx.compose.material.icons.filled.Spellcheck
import androidx.compose.material.icons.filled.Translate
import androidx.compose.ui.graphics.vector.ImageVector
import com.kharagedition.yiglychecker.assistant.AssistantTab
import com.kharagedition.yiglychecker.keyboard.core.AiAction
import com.kharagedition.yiglychecker.presentation.assistant.labelRes

/** The ✨ panel tab an AI button opens. */
internal val AiAction.tab: AssistantTab
    get() = when (this) {
        AiAction.CHECK -> AssistantTab.REVIEW
        AiAction.REWRITE -> AssistantTab.REWRITE
        AiAction.HUMANIZE -> AssistantTab.HUMANIZE
        AiAction.TRANSLATE -> AssistantTab.TRANSLATE
    }

/** The button's name: the same as its panel tab. */
internal fun AiAction.labelRes(): Int = tab.labelRes()

/** The button's icon, in the bar and in the chooser. */
internal val AiAction.icon: ImageVector
    get() = when (this) {
        AiAction.CHECK -> Icons.Filled.Spellcheck
        AiAction.REWRITE -> Icons.Filled.AutoFixHigh
        AiAction.HUMANIZE -> Icons.Filled.Face
        AiAction.TRANSLATE -> Icons.Filled.Translate
    }
