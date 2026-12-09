package com.kharagedition.yiglychecker.presentation.screens.setup

import androidx.annotation.StringRes
import com.kharagedition.yiglychecker.R

/**
 * One video on the Guides page (docs/design/KEYBOARD-FEATURE-PLAN.md, H2).
 *
 * [urlEn] / [urlBo]: https links to the English and Tibetan recordings; "" until recorded. A guide with
 * no link in either language is hidden. [imageUrl]: an https still for the card ("" draws a plain tile).
 * [seconds]: the video's length.
 */
data class Guide(
    val id: String,
    @StringRes val title: Int,
    val seconds: Int,
    val urlEn: String = "",
    val urlBo: String = "",
    val imageUrl: String = "",
)

/**
 * The one list of guide videos. To publish a video, paste its link (and a still) here; nothing else
 * changes. Order: the main video first, then the short ones.
 */
object Guides {
    val all: List<Guide> = listOf(
        Guide("intro", R.string.g_intro, seconds = 120),
        Guide("keyboard_setup", R.string.g_keyboard_setup, seconds = 60),
        Guide("fix_sentence", R.string.g_fix_sentence, seconds = 45),
        Guide("change_tone", R.string.g_change_tone, seconds = 45),
        Guide("translate", R.string.g_translate, seconds = 45),
        Guide("wylie", R.string.g_wylie, seconds = 90),
        Guide("desktop", R.string.g_desktop, seconds = 60),
    )

    /** The guides that have a recording, each with the link for [language] ("bo" or another code). */
    fun visible(language: String, guides: List<Guide> = all): List<Pair<Guide, String>> =
        guides.mapNotNull { g -> linkFor(g, language)?.let { g to it } }

    /** Tibetan readers get the Tibetan recording, others the English; either falls back to the other. */
    fun linkFor(guide: Guide, language: String): String? {
        val preferred = if (language == "bo") listOf(guide.urlBo, guide.urlEn) else listOf(guide.urlEn, guide.urlBo)
        return preferred.firstOrNull { isHttps(it) }
    }

    /** "2:00", "0:45": the length on a card (digits stay Latin, as everywhere in the app). */
    fun length(seconds: Int): String = "%d:%02d".format(seconds / 60, seconds % 60)

    fun isHttps(url: String): Boolean = url.startsWith("https://") && url.length > "https://".length
}
