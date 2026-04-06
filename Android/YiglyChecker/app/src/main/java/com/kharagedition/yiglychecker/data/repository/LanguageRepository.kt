package com.kharagedition.yiglychecker.data.repository

object LanguageRepository {
    fun getSupportedLanguages(): List<Language> = listOf(
        Language(
            code = "english",
            name = "English",
            nativeName = "English",
            flag = "",
            direction = TextDirection.LTR
        ),
        Language(
            code = "tibetan",
            name = "Tibetan",
            nativeName = "བོད་སྐད་",
            flag = "🇨",
            direction = TextDirection.LTR
        ),
        Language(
            code = "french",
            name = "French",
            nativeName = "Français",
            flag = "",
            direction = TextDirection.LTR
        ),
        Language(
            code = "hindi",
            name = "Hindi",
            nativeName = "हिन्दी",
            flag = "🇮🇳",
            direction = TextDirection.LTR
        ),
        Language(
            code = "spanish",
            name = "Spanish",
            nativeName = "Español",
            flag = "🇪🇸",
            direction = TextDirection.LTR
        ),
        Language(
            code = "chinese",
            name = "Chinese",
            nativeName = "中文",
            flag = "🇨🇳",
            direction = TextDirection.LTR
        )
    )

    fun getLanguageByCode(code: String): Language? {
        return getSupportedLanguages().find {
            it.code.equals(code, ignoreCase = true)
        }
    }

    fun getLanguageByName(name: String): Language? {
        return getSupportedLanguages().find {
            it.name.equals(name, ignoreCase = true) ||
                    it.nativeName.equals(name, ignoreCase = true)
        }
    }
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
