package com.kharagedition.yiglychecker.service.utils

object ServiceConstants {
    const val TAG = "GrammarService"
    const val PREFS_NAME = "yigly_checker_prefs"
    const val KEYBOARD_CHECK_DELAY = 150L
    const val KEYBOARD_RECHECK_DELAY = 500L
    const val KEYBOARD_HEIGHT_THRESHOLD_DP = 150
    const val DRAG_THRESHOLD = 10
    const val SNAP_ANIMATION_STEPS = 20
    const val SNAP_ANIMATION_DELAY = 10L
    const val KEYBOARD_HIDE_CHECK_DELAY = 200L
}

object PreferenceKeys {
    const val SHOW_FLOATING_ASSISTANT = "show_floating_assistant"
    const val BUTTON_X = "button_x_position"
    const val BUTTON_Y = "button_y_position"
    const val BUTTON_SIDE = "button_side"
}

object ButtonDefaults {
    const val SIDE_RIGHT = "right"
    const val SIDE_LEFT = "left"
    const val MARGIN_PX = 20
    const val WIDTH_PX = 140  // ~48dp button size in pixels (density ~2.75)

    // Keyboard-aware positioning
    const val DEFAULT_KEYBOARD_HEIGHT_DP = 360 // Average soft keyboard height
    const val PADDING_FROM_KEYBOARD_DP = 16    // Space above keyboard
}