package com.shubh26000.dinobrowser.browser

import com.shubh26000.dinobrowser.data.StartWallpaper
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class HomePhotosTest {
    @Test
    fun eachCycleUsesEachPhotoOnceAndTabsRetainTheirAssignment() {
        val photos = HomePhotos(StartWallpaper.RedwoodMist, true)
        val count = StartWallpaper.entries.size - 1
        val ids = (1..count * 3).map { it.toString() }
        val deck = photos.sync(ids)
        assertEquals(StartWallpaper.RedwoodMist, deck.values.first())
        assertFalse(StartWallpaper.Theme in deck.values)
        assertTrue(deck.values.zipWithNext().none { it.first == it.second })
        deck.values.chunked(count).forEach { assertEquals(count, it.distinct().size) }
        assertEquals(deck, photos.sync(ids.reversed()))
        assertEquals(deck.filterKeys { it == "1" }, photos.sync(listOf("1")))
    }

    @Test
    fun aPinnedPhotoDoesNotRotate() {
        val photos = HomePhotos(StartWallpaper.Aurora, false)
        assertTrue(photos.sync(listOf("1", "2")).values.all { it == StartWallpaper.Aurora })
    }
}
