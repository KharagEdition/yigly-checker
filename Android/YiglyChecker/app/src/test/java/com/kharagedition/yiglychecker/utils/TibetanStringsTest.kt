package com.kharagedition.yiglychecker.utils

import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.w3c.dom.Element

/**
 * Every user-visible string must have a Tibetan value: when the app language is བོད་ཡིག nothing
 * may fall back to English (audit docs/engineering/i18n-audit-2026-11-30-mobile.md).
 *
 * Fails when a key in values/strings*.xml is missing from values-bo/, or when values-bo still holds
 * the English text. Brand and plan names that stay the same in Tibetan are listed in [SAME_IN_TIBETAN].
 */
class TibetanStringsTest {

    private val res = listOf(File("src/main/res"), File("app/src/main/res")).first { it.isDirectory }

    /** Values that are the same in both languages on purpose (names, numbers, the typed DELETE word). */
    private val SAME_IN_TIBETAN = setOf(
        "app_name", "app_title", "default_web_client_id", "kb_ime_label",
        "language_english", "s_language_en", "s_language_bo", "p_lang_bo", "p_lang_en",
        "s_plan_free", "s_plan_starter", "s_plan_premium", "a_premium",
        "cc_windows",
        "p_badge_free", "p_badge_starter", "p_badge_premium", "p_delete_word",
        "p_age_18_24", "p_age_25_34", "p_age_35_44", "p_age_45_54",
        "p_heard_facebook_instagram", "p_heard_youtube", "p_heard_play_store", "p_heard_app_store",
        "su_layout_wylie",
        "p_device_android", "p_device_iphone", "p_device_unknown", "p_next_plan_chars", "s_char_count",
        "kb_cd_emoji",
    )

    private data class Entry(val file: String, val text: String)

    private fun read(dir: String): Map<String, Entry> {
        val out = mutableMapOf<String, Entry>()
        val files = File(res, dir).listFiles { f -> f.name.startsWith("strings") && f.name.endsWith(".xml") }
            ?: return out
        val factory = DocumentBuilderFactory.newInstance()
        for (file in files.sortedBy { it.name }) {
            val root = factory.newDocumentBuilder().parse(file).documentElement
            for (tag in listOf("string", "plurals", "string-array")) {
                val nodes = root.getElementsByTagName(tag)
                for (i in 0 until nodes.length) {
                    val el = nodes.item(i) as Element
                    if (el.getAttribute("translatable") == "false") continue
                    out[el.getAttribute("name")] = Entry(file.name, el.textContent.trim().replace(Regex("\\s+"), " "))
                }
            }
        }
        return out
    }

    @Test
    fun everyStringHasATibetanValue() {
        val en = read("values")
        val bo = read("values-bo")
        assertTrue("no strings found under ${res.absolutePath}", en.size > 100)

        val missing = en.filterKeys { it !in bo }.map { (k, e) -> "${e.file}: $k = \"${e.text.take(60)}\"" }
        assertTrue(
            "${missing.size} strings have no Tibetan value in values-bo/ (add them, same file name):\n" +
                missing.joinToString("\n"),
            missing.isEmpty(),
        )
    }

    @Test
    fun tibetanValuesAreNotStillEnglish() {
        val en = read("values")
        val bo = read("values-bo")
        val english = bo.filter { (k, e) ->
            k !in SAME_IN_TIBETAN && en[k]?.text == e.text && Regex("[A-Za-z]{3}").containsMatchIn(e.text)
        }.map { (k, e) -> "${e.file}: $k = \"${e.text.take(60)}\"" }
        assertTrue(
            "${english.size} values-bo strings are still the English text:\n" + english.joinToString("\n"),
            english.isEmpty(),
        )
    }

    @Test
    fun tibetanKeepsThePlaceholders() {
        val en = read("values")
        val bo = read("values-bo")
        val placeholder = Regex("%(\\d+\\$)?[sd]")
        val wrong = bo.mapNotNull { (k, e) ->
            val want = en[k]?.text ?: return@mapNotNull null
            val a = placeholder.findAll(want).map { it.value }.toSortedSet()
            val b = placeholder.findAll(e.text).map { it.value }.toSortedSet()
            if (a != b) "${e.file}: $k English $a, Tibetan $b" else null
        }
        assertTrue("Placeholders differ:\n" + wrong.joinToString("\n"), wrong.isEmpty())
    }
}
