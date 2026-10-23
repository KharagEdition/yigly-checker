package com.kharagedition.yiglychecker

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.ViewGroup
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView

/** Debug builds only: a plain text field, so the floating assistant can be tried without another app. */
class DemoFieldActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.WHITE)
            setPadding(48, 160, 48, 48)
        }
        root.addView(TextView(this).apply {
            text = "Test field (debug build)"
            textSize = 18f
            setTextColor(Color.DKGRAY)
        })
        root.addView(EditText(this).apply {
            hint = "Type here"
            textSize = 20f
            minLines = 4
            gravity = Gravity.TOP
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        })
        setContentView(root)
    }
}
