package com.kharagedition.yiglychecker.data.local

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** DATA-7: only the old Firestore SDK's cache databases are deleted, nothing else of the app's. */
class LegacyFirestoreCacheTest {
    @Test
    fun matchesFirestoreCacheDatabasesOnly() {
        assertTrue(LegacyFirestoreCache.isFirestoreDatabase("firestore.%5BDEFAULT%5D.yigly-checker.%28default%29"))
        assertTrue(LegacyFirestoreCache.isFirestoreDatabase("firestore.%5BDEFAULT%5D.yigly-checker.%28default%29-journal"))
        assertFalse(LegacyFirestoreCache.isFirestoreDatabase("com.google.android.datatransport.events"))
        assertFalse(LegacyFirestoreCache.isFirestoreDatabase("documents.db"))
    }
}
