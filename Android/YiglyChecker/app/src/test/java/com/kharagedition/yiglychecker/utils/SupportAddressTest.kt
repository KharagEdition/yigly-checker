package com.kharagedition.yiglychecker.utils

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * yiglychecker.com is not a registered domain: mail to support@yiglychecker.com bounced (and whoever
 * registered the domain would get it). The website, extension, desktop app and iOS use
 * support@kharagedition.com. This fails if any app string or source mentions an address at
 * yiglychecker.com again, in English or Tibetan.
 */
class SupportAddressTest {

    private val main = listOf(File("src/main"), File("app/src/main")).first { it.isDirectory }

    @Test
    fun `the support constant is the routed kharagedition address`() {
        assertEquals("support@kharagedition.com", AppConstant.SUPPORT_EMAIL)
    }

    @Test
    fun `no string or source file mails the unregistered yiglychecker domain`() {
        val bad = Regex("""@yiglychecker\.com""", RegexOption.IGNORE_CASE)
        val offenders = main.walkTopDown()
            .filter { it.isFile && it.extension in setOf("xml", "kt", "java") }
            .filter { bad.containsMatchIn(it.readText()) }
            .map { it.relativeTo(main).path }
            .toList()
        assertTrue("Files still using @yiglychecker.com: $offenders", offenders.isEmpty())
    }
}
