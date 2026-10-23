package com.kharagedition.yiglychecker.data.repository

/**
 * Languages offered for translation. The server passes the language name to the model, so [Language.code]
 * is the lower-case English name ("nepali"); any language the model understands works.
 */
object LanguageRepository {

    /** Shown first in the language picker. */
    private val suggestedCodes = listOf("english", "tibetan", "hindi", "nepali", "chinese", "french", "spanish")

    private val all: List<Language> = listOf(
        lang("Afrikaans", "Afrikaans"),
        lang("Albanian", "Shqip"),
        lang("Amharic", "አማርኛ"),
        lang("Arabic", "العربية", rtl = true),
        lang("Armenian", "Հայերեն"),
        lang("Assamese", "অসমীয়া"),
        lang("Azerbaijani", "Azərbaycanca"),
        lang("Basque", "Euskara"),
        lang("Belarusian", "Беларуская"),
        lang("Bengali", "বাংলা"),
        lang("Bosnian", "Bosanski"),
        lang("Bulgarian", "Български"),
        lang("Burmese", "မြန်မာ"),
        lang("Catalan", "Català"),
        lang("Cebuano", "Cebuano"),
        lang("Chinese", "中文"),
        lang("Chinese (Traditional)", "繁體中文"),
        lang("Croatian", "Hrvatski"),
        lang("Czech", "Čeština"),
        lang("Danish", "Dansk"),
        lang("Dutch", "Nederlands"),
        lang("Dzongkha", "རྫོང་ཁ"),
        lang("English", "English"),
        lang("Estonian", "Eesti"),
        lang("Filipino", "Filipino"),
        lang("Finnish", "Suomi"),
        lang("French", "Français"),
        lang("Galician", "Galego"),
        lang("Georgian", "ქართული"),
        lang("German", "Deutsch"),
        lang("Greek", "Ελληνικά"),
        lang("Gujarati", "ગુજરાતી"),
        lang("Hausa", "Hausa"),
        lang("Hebrew", "עברית", rtl = true),
        lang("Hindi", "हिन्दी"),
        lang("Hungarian", "Magyar"),
        lang("Icelandic", "Íslenska"),
        lang("Igbo", "Igbo"),
        lang("Indonesian", "Bahasa Indonesia"),
        lang("Irish", "Gaeilge"),
        lang("Italian", "Italiano"),
        lang("Japanese", "日本語"),
        lang("Javanese", "Basa Jawa"),
        lang("Kannada", "ಕನ್ನಡ"),
        lang("Kazakh", "Қазақша"),
        lang("Khmer", "ខ្មែរ"),
        lang("Korean", "한국어"),
        lang("Kurdish", "Kurdî"),
        lang("Kyrgyz", "Кыргызча"),
        lang("Lao", "ລາວ"),
        lang("Latin", "Latina"),
        lang("Latvian", "Latviešu"),
        lang("Lithuanian", "Lietuvių"),
        lang("Macedonian", "Македонски"),
        lang("Malay", "Bahasa Melayu"),
        lang("Malayalam", "മലയാളം"),
        lang("Maltese", "Malti"),
        lang("Marathi", "मराठी"),
        lang("Mongolian", "Монгол"),
        lang("Nepali", "नेपाली"),
        lang("Norwegian", "Norsk"),
        lang("Odia", "ଓଡ଼ିଆ"),
        lang("Pashto", "پښتو", rtl = true),
        lang("Persian", "فارسی", rtl = true),
        lang("Polish", "Polski"),
        lang("Portuguese", "Português"),
        lang("Punjabi", "ਪੰਜਾਬੀ"),
        lang("Romanian", "Română"),
        lang("Russian", "Русский"),
        lang("Sanskrit", "संस्कृतम्"),
        lang("Serbian", "Српски"),
        lang("Sindhi", "سنڌي", rtl = true),
        lang("Sinhala", "සිංහල"),
        lang("Slovak", "Slovenčina"),
        lang("Slovenian", "Slovenščina"),
        lang("Somali", "Soomaali"),
        lang("Spanish", "Español"),
        lang("Swahili", "Kiswahili"),
        lang("Swedish", "Svenska"),
        lang("Tajik", "Тоҷикӣ"),
        lang("Tamil", "தமிழ்"),
        lang("Telugu", "తెలుగు"),
        lang("Thai", "ไทย"),
        lang("Tibetan", "བོད་སྐད་"),
        lang("Turkish", "Türkçe"),
        lang("Turkmen", "Türkmençe"),
        lang("Ukrainian", "Українська"),
        lang("Urdu", "اردو", rtl = true),
        lang("Uyghur", "ئۇيغۇرچە", rtl = true),
        lang("Uzbek", "Oʻzbekcha"),
        lang("Vietnamese", "Tiếng Việt"),
        lang("Welsh", "Cymraeg"),
        lang("Xhosa", "isiXhosa"),
        lang("Yoruba", "Yorùbá"),
        lang("Zulu", "isiZulu")
    )

    /** Every language, A to Z by English name. */
    fun getSupportedLanguages(): List<Language> = all

    /** The few most used languages, in a fixed order, for the top of the picker. */
    fun getSuggestedLanguages(): List<Language> = suggestedCodes.mapNotNull { getLanguageByCode(it) }

    /** Languages whose English or own-script name contains [query] (ignoring case). */
    fun search(query: String): List<Language> {
        val q = query.trim()
        if (q.isEmpty()) return all
        return all.filter { it.name.contains(q, ignoreCase = true) || it.nativeName.contains(q, ignoreCase = true) }
    }

    fun getLanguageByCode(code: String): Language? {
        return all.find { it.code.equals(code, ignoreCase = true) }
    }

    fun getLanguageByName(name: String): Language? {
        return all.find {
            it.name.equals(name, ignoreCase = true) ||
                    it.nativeName.equals(name, ignoreCase = true)
        }
    }

    private fun lang(name: String, nativeName: String, rtl: Boolean = false) = Language(
        code = name.lowercase(),
        name = name,
        nativeName = nativeName,
        flag = "",
        direction = if (rtl) TextDirection.RTL else TextDirection.LTR
    )
}

data class Language(
    val code: String,
    val name: String,
    val nativeName: String,
    val flag: String,
    val direction: TextDirection = TextDirection.LTR
)

enum class TextDirection {
    LTR,  // Left to Right (English, French, etc.)
    RTL   // Right to Left (Arabic, Hebrew, etc.)
}
