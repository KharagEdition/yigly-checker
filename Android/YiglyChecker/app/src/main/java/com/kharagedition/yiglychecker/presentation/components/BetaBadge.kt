package com.kharagedition.yiglychecker.presentation.components

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kharagedition.yiglychecker.R
import com.kharagedition.yiglychecker.assistant.AssistantTab
import com.kharagedition.yiglychecker.keyboard.core.AiAction
import com.kharagedition.yiglychecker.presentation.screens.home.QuickTool
import com.kharagedition.yiglychecker.ui.theme.TibetanFontFamily
import com.kharagedition.yiglychecker.ui.theme.hasTibetan

/*
 * "Beta" marks the AI features that are still being improved: Rewrite / tone (with Honorific),
 * Reply, Humanize, Translate and the More actions (Summary, Continue, Explain, My tones,
 * My assistants). Grammar and spelling checking (Review / Check) is not beta and gets no badge.
 */

/** Every assistant tab is beta except Review (the grammar and spelling check). */
val AssistantTab.isBeta: Boolean get() = this != AssistantTab.REVIEW

/** The keyboard's AI buttons: Check is not beta, the others are (same rule as their panel tabs). */
val AiAction.isBeta: Boolean get() = this != AiAction.CHECK

/** The Home quick tiles: Check is not beta. */
val QuickTool.isBeta: Boolean get() = this != QuickTool.CHECK

/**
 * The small, quiet "Beta" pill drawn after a feature's name. [color] is used for the text and the
 * hairline border; pass the surrounding text's muted token (`bw.ink3`, the keyboard's secondary
 * colour, `onSurfaceVariant`), so the pill adds no colour of its own.
 *
 * Hidden from screen readers: the feature's own description says it instead ([betaDescription]),
 * so TalkBack reads "Translate, beta" once.
 *
 * The pill never shrinks or wraps: where room is short the name beside it gives way instead
 * (callers put `weight(1f, fill = false)` on the name, or let the pill drop to its own line).
 *
 * Tibetan: one step larger with a line twice the font size (docs/design/MOBILE-DESIGN.md), or the
 * vowel signs and stacked letters of "ཚོད་ལྟའི་པར་གཞི།" cross the pill's border.
 */
@Composable
fun BetaBadge(color: Color, modifier: Modifier = Modifier) {
    val label = stringResource(R.string.beta_label)
    val tibetan = label.hasTibetan()
    Text(
        text = label,
        fontSize = if (tibetan) 11.sp else 10.sp,
        lineHeight = if (tibetan) 22.sp else 12.sp,
        fontFamily = if (tibetan) TibetanFontFamily else null,
        fontWeight = FontWeight.Medium,
        color = color,
        maxLines = 1,
        softWrap = false,
        modifier = modifier
            .clearAndSetSemantics { }
            .border(1.dp, color, RoundedCornerShape(50))
            .padding(horizontal = 5.dp, vertical = 1.dp)
    )
}

/** What a screen reader says for a beta feature: "Translate, beta". */
@Composable
fun betaDescription(label: String): String = stringResource(R.string.beta_cd, label)
