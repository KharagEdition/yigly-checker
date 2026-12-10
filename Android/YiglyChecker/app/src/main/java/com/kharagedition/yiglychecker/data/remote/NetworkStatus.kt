package com.kharagedition.yiglychecker.data.remote

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities

/**
 * Whether this device currently has a working internet connection. Used only to word an error
 * correctly: a failed connect on a phone that IS online is the server's (or the app's address)
 * problem, not the user's connection.
 */
fun interface NetworkStatus {
    fun isOnline(): Boolean
}

/** Reads the system's own verdict; says "online" when it can't tell, so we never blame a healthy connection. */
class ConnectivityNetworkStatus(context: Context) : NetworkStatus {
    private val manager = context.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager

    override fun isOnline(): Boolean = try {
        val manager = manager ?: return true
        val caps = manager.getNetworkCapabilities(manager.activeNetwork) ?: return false
        caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    } catch (e: SecurityException) {
        true
    }
}
