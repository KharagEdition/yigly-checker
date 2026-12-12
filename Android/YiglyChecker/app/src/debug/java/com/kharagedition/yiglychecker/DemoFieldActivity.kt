package com.kharagedition.yiglychecker

import android.app.Activity
import android.content.Context
import android.graphics.Color
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * Debug builds only: text fields to try the keyboard and the floating assistant on without another
 * app. Besides the plain field, fields that behave like ones in other apps:
 * - a multi-line search box that asks for the Search action (the Play Store's; a plain multi-line
 *   EditText would add IME_FLAG_NO_ENTER_ACTION itself, so this one takes it off again);
 * - a chat box with TYPE_TEXT_FLAG_NO_SUGGESTIONS and the Send action (a game's, Gemini's);
 * - number fields for the keyboard's number pad: a PIN (number password, Done), an amount (signed
 *   decimal, Next), a phone number and a date.
 * The line under them names the last editor action the keyboard performed.
 */
class DemoFieldActivity : Activity() {

    /** Keeps the editor action of a multi-line field, as a Compose `TextField` with `ImeAction.Search` does. */
    private class MultiLineActionField(context: Context) : EditText(context) {
        override fun onCreateInputConnection(outAttrs: EditorInfo): InputConnection? {
            val connection = super.onCreateInputConnection(outAttrs)
            outAttrs.imeOptions = outAttrs.imeOptions and EditorInfo.IME_FLAG_NO_ENTER_ACTION.inv()
            return connection
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.WHITE)
            setPadding(48, 96, 48, 48)
        }
        val status = TextView(this).apply {
            text = "Last action: none"
            textSize = 14f
            setTextColor(Color.DKGRAY)
        }
        fun label(text: String) = TextView(this).apply {
            this.text = text
            textSize = 14f
            setTextColor(Color.DKGRAY)
            setPadding(0, 24, 0, 0)
        }
        fun actionListener(name: String) = TextView.OnEditorActionListener { view, actionId, _ ->
            status.text = "Last action: $name ($actionId) \"${view.text}\""
            true
        }
        val wide = { LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT) }

        root.addView(TextView(this).apply {
            text = "Test field (debug build)"
            textSize = 18f
            setTextColor(Color.DKGRAY)
        })
        root.addView(EditText(this).apply {
            hint = "Type here"
            textSize = 20f
            minLines = 3
            gravity = Gravity.TOP
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            layoutParams = wide()
        })
        root.addView(label("Search box (multi-line, Search action)"))
        root.addView(MultiLineActionField(this).apply {
            hint = "Search apps & games"
            textSize = 18f
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            imeOptions = EditorInfo.IME_ACTION_SEARCH
            setOnEditorActionListener(actionListener("search"))
            layoutParams = wide()
        })
        root.addView(label("Chat box (no-suggestions flag, Send action)"))
        root.addView(EditText(this).apply {
            hint = "Say something"
            textSize = 18f
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            imeOptions = EditorInfo.IME_ACTION_SEND
            setOnEditorActionListener(actionListener("send"))
            layoutParams = wide()
        })
        for ((name, type, action) in listOf(
            Triple("PIN (number password, Done action)", InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD, EditorInfo.IME_ACTION_DONE),
            Triple("Amount (signed decimal number, Next action)",
                InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_SIGNED or InputType.TYPE_NUMBER_FLAG_DECIMAL, EditorInfo.IME_ACTION_NEXT),
            Triple("Phone number", InputType.TYPE_CLASS_PHONE, EditorInfo.IME_ACTION_DONE),
            Triple("Date", InputType.TYPE_CLASS_DATETIME or InputType.TYPE_DATETIME_VARIATION_DATE, EditorInfo.IME_ACTION_DONE)
        )) {
            root.addView(label(name))
            root.addView(EditText(this).apply {
                textSize = 18f
                inputType = type
                imeOptions = action
                layoutParams = wide()
            })
        }
        root.addView(status)
        setContentView(ScrollView(this).apply { addView(root) })
    }
}
