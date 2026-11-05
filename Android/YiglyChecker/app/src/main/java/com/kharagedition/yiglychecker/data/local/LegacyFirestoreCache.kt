package com.kharagedition.yiglychecker.data.local

import android.content.Context

/**
 * Early versions read and wrote Firestore from the app, and the Firestore SDK keeps an offline copy
 * of what it read in SQLite databases named `firestore.<app>.<project>.<database>`. The app no longer
 * ships the SDK (everything goes through the API), so nothing would ever clear that copy: delete it.
 */
object LegacyFirestoreCache {
    fun isFirestoreDatabase(name: String): Boolean = name.startsWith("firestore.")

    fun delete(context: Context) {
        try {
            context.databaseList().filter(::isFirestoreDatabase).forEach { context.deleteDatabase(it) }
        } catch (_: Exception) {
            // Best effort: never stop the app from starting.
        }
    }
}
