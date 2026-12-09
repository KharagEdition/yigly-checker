package com.kharagedition.yiglychecker.data.remote.interceptor

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** AND-9: the ngrok header goes only to ngrok tunnels, never to the production API. */
class AuthInterceptorTest {

    @Test
    fun ngrokTunnelsGetTheHeader() {
        assertTrue(AuthInterceptor.isNgrokHost("abc123.ngrok-free.app"))
        assertTrue(AuthInterceptor.isNgrokHost("abc123.ngrok.io"))
        assertTrue(AuthInterceptor.isNgrokHost("abc123.ngrok.app"))
    }

    @Test
    fun otherHostsDoNot() {
        assertFalse(AuthInterceptor.isNgrokHost("yiglychecker-api-db06ea020fe1.herokuapp.com"))
        assertFalse(AuthInterceptor.isNgrokHost("10.0.2.2"))
        assertFalse(AuthInterceptor.isNgrokHost("notngrok.io"))
        assertFalse(AuthInterceptor.isNgrokHost("ngrok.io.example.com"))
    }
}
