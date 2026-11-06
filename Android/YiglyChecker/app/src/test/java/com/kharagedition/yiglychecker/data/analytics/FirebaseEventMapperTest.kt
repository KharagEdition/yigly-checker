package com.kharagedition.yiglychecker.data.analytics

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class FirebaseEventMapperTest {

    @Test
    fun `event names keep only letters digits and underscores and start with a letter`() {
        assertThat(FirebaseEventMapper.eventName("screen_viewed")).isEqualTo("screen_viewed")
        assertThat(FirebaseEventMapper.eventName("check-requested now")).isEqualTo("check_requested_now")
        assertThat(FirebaseEventMapper.eventName("1st_event")).startsWith("e_")
        assertThat(FirebaseEventMapper.eventName("x".repeat(80))).hasLength(40)
        assertThat(FirebaseEventMapper.eventName("")).isEqualTo("event")
    }

    @Test
    fun `params map booleans to strings and numbers to long or double`() {
        val params = FirebaseEventMapper.params(
            mapOf("cold_start" to true, "count" to 3, "ratio" to 0.5, "language" to "bo"), screen = null
        )
        assertThat(params).containsExactly(
            "cold_start", "true", "count", 3L, "ratio", 0.5, "language", "bo"
        )
    }

    @Test
    fun `screen is added as a param and nulls are dropped`() {
        val params = FirebaseEventMapper.params(mapOf("from" to null, "a" to "b"), screen = "home")
        assertThat(params).containsExactly("a", "b", "screen", "home")
    }

    @Test
    fun `params stay under Firebase's limit of 25 and values are cut to 100 chars`() {
        val many = (1..40).associate { "k$it" to "v" }
        assertThat(FirebaseEventMapper.params(many, null)).hasSize(20)
        val long = FirebaseEventMapper.params(mapOf("k" to "x".repeat(300)), null)
        assertThat((long["k"] as String)).hasLength(100)
    }
}
