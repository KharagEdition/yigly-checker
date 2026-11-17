package com.kharagedition.yiglychecker.presentation

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * DES-5 guard (docs/design/COLORS.md): primary buttons are Ink, not blue, and the Android Studio
 * template's purple and teal are gone ("No purple, orange or yellow"). Compose colours can't be
 * read in a JVM test, so this checks the sources.
 */
class DesignColoursTest {

    private val main: File = listOf("src/main", "app/src/main").map(::File).first { it.isDirectory }

    @Test
    fun primaryButtonDefaultsToInk() {
        val src = File(main, "java/com/kharagedition/yiglychecker/presentation/components/YiglyComponents.kt").readText()
        assertTrue(src.contains("container: Color = PrimaryButtonColors.container()"))
        assertTrue(src.contains("fun container(): Color = MaterialTheme.colorScheme.onBackground"))
        assertFalse(src.contains("container: Color = MaterialTheme.colorScheme.primary"))
    }

    @Test
    fun noTemplatePurpleOrTeal() {
        val purple = Regex("(?i)#?(FFBB86FC|FF6200EE|FF3700B3|FF03DAC5|FF018786|6650a4|D0BCFF|CCC2DC|EFB8C8|625b71|7D5260)\\b|purple_|teal_|Purple40|Purple80")
        val offenders = main.walkTopDown()
            .filter { it.isFile && (it.extension == "kt" || it.extension == "xml") }
            .filter { purple.containsMatchIn(it.readText()) }
            .map { it.path }
            .toList()
        assertTrue("purple/teal left in: $offenders", offenders.isEmpty())
    }
}
