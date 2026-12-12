package com.kharagedition.yiglychecker.keyboard.ime

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardReturn
import androidx.compose.material.icons.automirrored.outlined.Backspace
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.SpaceBar
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp
import com.kharagedition.yiglychecker.keyboard.core.KeyAction
import com.kharagedition.yiglychecker.keyboard.core.TypingEngine
import com.kharagedition.yiglychecker.keyboard.layout.KeySpec
import com.kharagedition.yiglychecker.keyboard.layout.TibetanLayout

/**
 * The drawings on the function keys. ⇧ and ⌫ were text before, so they came out as thin as the
 * phone's font draws them (Shift was barely visible). Space and return are drawn on the Tibetan
 * pages only; elsewhere they show their words.
 */
internal object KeyIcons {
    fun of(key: KeySpec, shift: TypingEngine.Shift, tibetanPage: Boolean): ImageVector? = when (key.action) {
        KeyAction.Shift -> when (shift) {
            TypingEngine.Shift.OFF -> shiftOff
            TypingEngine.Shift.ONCE -> shiftOn
            TypingEngine.Shift.LOCKED -> shiftLocked
        }
        KeyAction.Backspace -> Icons.AutoMirrored.Outlined.Backspace
        KeyAction.Space -> if (tibetanPage) Icons.Filled.SpaceBar else null
        KeyAction.Return -> if (tibetanPage) Icons.AutoMirrored.Filled.KeyboardReturn else null
        KeyAction.NextKeyboard -> Icons.Filled.Public
        KeyAction.SwitchScript -> if (key.label == TibetanLayout.SWITCH_LABEL) Icons.Filled.Public else null
        else -> null
    }

    /** An arrow up: outlined (off), filled (on for one letter), filled over a line (locked). */
    private fun shift(name: String, filled: Boolean, line: Boolean): ImageVector =
        ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).apply {
            path(
                fill = if (filled) SolidColor(Color.Black) else null,
                stroke = SolidColor(Color.Black), strokeLineWidth = 1.9f, strokeLineJoin = StrokeJoin.Round
            ) {
                moveTo(12f, 3.6f)
                lineTo(20f, 12f)
                lineTo(15.6f, 12f)
                lineTo(15.6f, if (line) 17f else 19.6f)
                lineTo(8.4f, if (line) 17f else 19.6f)
                lineTo(8.4f, 12f)
                lineTo(4f, 12f)
                close()
            }
            if (line) path(stroke = SolidColor(Color.Black), strokeLineWidth = 1.9f) {
                moveTo(7.4f, 20.6f)
                lineTo(16.6f, 20.6f)
            }
        }.build()

    private val shiftOff = shift("ShiftOff", filled = false, line = false)
    private val shiftOn = shift("ShiftOn", filled = true, line = false)
    private val shiftLocked = shift("ShiftLocked", filled = true, line = true)
}
