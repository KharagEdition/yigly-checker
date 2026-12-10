package com.kharagedition.yiglychecker.data.local

import android.content.SharedPreferences
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** AND-7: unblocking a default sticks, and dropping the pill on the X blocks it again. */
class OverlayPreferencesBlocklistTest {

    private val prefs = OverlayPreferences(InMemoryPrefs())

    @Test
    fun unblockingADefaultIsRemembered() {
        assertTrue("com.phonepe.app" in prefs.read().allBlocked)
        prefs.unblock("com.phonepe.app")
        assertFalse("com.phonepe.app" in prefs.read().allBlocked)
    }

    @Test
    fun blockingAgainUndoesTheUnblock() {
        prefs.unblock("com.phonepe.app")
        prefs.block("com.phonepe.app")
        assertTrue("com.phonepe.app" in prefs.read().allBlocked)
        prefs.unblock("com.phonepe.app")
        assertFalse("com.phonepe.app" in prefs.read().allBlocked)
    }

    @Test
    fun unblockingAnOrdinaryAppDoesNotTouchTheDefaults() {
        prefs.block("com.whatsapp")
        prefs.unblock("com.whatsapp")
        val s = prefs.read()
        assertFalse("com.whatsapp" in s.allBlocked)
        assertTrue(s.unblockedDefaults.isEmpty())
    }
}

/** Just enough SharedPreferences for [OverlayPreferences]. */
internal class InMemoryPrefs : SharedPreferences {
    private val values = mutableMapOf<String, Any?>()

    override fun getAll(): MutableMap<String, *> = values
    override fun getString(key: String, defValue: String?) = values[key] as? String ?: defValue
    @Suppress("UNCHECKED_CAST")
    override fun getStringSet(key: String, defValues: MutableSet<String>?) = (values[key] as? Set<String>)?.toMutableSet() ?: defValues
    override fun getInt(key: String, defValue: Int) = values[key] as? Int ?: defValue
    override fun getLong(key: String, defValue: Long) = values[key] as? Long ?: defValue
    override fun getFloat(key: String, defValue: Float) = values[key] as? Float ?: defValue
    override fun getBoolean(key: String, defValue: Boolean) = values[key] as? Boolean ?: defValue
    override fun contains(key: String) = key in values
    override fun registerOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) = Unit
    override fun unregisterOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) = Unit

    override fun edit(): SharedPreferences.Editor = object : SharedPreferences.Editor {
        private val pending = mutableMapOf<String, Any?>()
        override fun putString(key: String, value: String?) = apply { pending[key] = value }
        override fun putStringSet(key: String, values: MutableSet<String>?) = apply { pending[key] = values?.toSet() }
        override fun putInt(key: String, value: Int) = apply { pending[key] = value }
        override fun putLong(key: String, value: Long) = apply { pending[key] = value }
        override fun putFloat(key: String, value: Float) = apply { pending[key] = value }
        override fun putBoolean(key: String, value: Boolean) = apply { pending[key] = value }
        override fun remove(key: String) = apply { pending[key] = null }
        override fun clear() = apply { values.clear() }
        override fun commit(): Boolean { apply(); return true }
        override fun apply() { pending.forEach { (k, v) -> if (v == null) values.remove(k) else values[k] = v } }
    }
}
