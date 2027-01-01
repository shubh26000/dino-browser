package com.shubh26000.dinobrowser.browser

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

class HomePhotosTest {
    @Test fun refreshThresholdIsContinuousAndBounded() {
        assertEquals(0f, refreshFraction(-2f))
        assertEquals(0f, refreshFraction(12f))
        assertEquals(.5f, refreshFraction(66f))
        assertEquals(1f, refreshFraction(120f))
        assertEquals(1.2f, refreshFraction(4000f))
    }

    @Test fun noRepeatsAcrossCloseAndRestart() {
        val choices = (1..40).toList()
        var deck = HomePhotos(choices)
        val draws = (1..80).map {
            if (it == 20) deck = HomePhotos(choices, deck.order())
            deck.sync(listOf("tab$it")).values.single()
        }
        draws.windowed(40).forEach { assertEquals(40, it.distinct().size) }
    }

    @Test fun existingTabsKeepTheirPhotosAndNewOnesSkipOpenPhotos() {
        val deck = HomePhotos(listOf(1, 2, 3))
        val first = deck.sync(listOf("a", "b"))
        assertEquals(first, deck.sync(listOf("b", "a")))
        var prior = first.getValue("b")
        repeat(10) {
            val next = deck.sync(listOf("a", "new$it"))
            assertEquals(first["a"], next["a"])
            val value = next.getValue("new$it")
            assertNotEquals(prior, value)
            assertNotEquals(first["a"], value)
            prior = value
        }
    }
}
