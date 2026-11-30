package com.kharagedition.yiglychecker.utils

/**
 * The "About" line: version, build number and the date the build's commit was made. Same parts and
 * order as iOS (YiglyCore `AppVersionLine`): "Version 1.60 (60) · Updated 2026-11-30".
 *
 * The date comes from BuildConfig.BUILD_DATE (the commit date, set at build time), never the phone's
 * clock. Dates stay YYYY-MM-DD with Latin digits in every language: short, unambiguous, and the
 * same on both apps.
 */
object AppVersionLine {
    private val ISO_DATE = Regex("""\d{4}-\d{2}-\d{2}""")

    /** "1.60 (60)"; the -dev suffix of debug builds is kept, so testers can tell builds apart. */
    fun version(versionName: String, versionCode: Int): String = "$versionName ($versionCode)"

    /** The build date if it looks like YYYY-MM-DD, else null (the line then shows the version only). */
    fun date(buildDate: String?): String? = buildDate?.trim()?.takeIf { ISO_DATE.matches(it) }
}
