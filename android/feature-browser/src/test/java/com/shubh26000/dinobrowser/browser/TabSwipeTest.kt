package com.shubh26000.dinobrowser.browser

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TabSwipeTest {
    @Test
    fun requiresTravelOrAnIntentionalFlingInTheSameDirection() {
        for (direction in listOf(-1f, 1f)) {
            assertFalse(shouldDismissTab(8f * direction, 200f, 2000f * direction, 850f))
            assertFalse(shouldDismissTab(72f * direction, 200f, 100f * direction, 850f))
            assertFalse(shouldDismissTab(65f * direction, 200f, -1300f * direction, 850f))
            assertTrue(shouldDismissTab(105f * direction, 200f, 0f, 850f))
            assertTrue(shouldDismissTab(40f * direction, 200f, 1200f * direction, 850f))
        }
    }
}
