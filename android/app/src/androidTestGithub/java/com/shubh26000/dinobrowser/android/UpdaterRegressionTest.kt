package com.shubh26000.dinobrowser.android

import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdaterRegressionTest {
    @Test
    fun newerReleaseSupersedesStagedApkWithoutDowngrading() {
        val ready = UpdateState.Ready("0.6.14", 20)
        assertNull(retainedUpdate(ready, 19, 22, 21))
        assertEquals(ready, retainedUpdate(ready, 19, 20, -1))
        assertEquals(ready, retainedUpdate(ready, 19, 21, 21))
        assertEquals(UpdateState.Blocked, retainedUpdate(null, 19, 21, 21))
        assertEquals(UpdateState.Current, retainedUpdate(null, 19, 19, -1))
        assertEquals(UpdateState.Blocked, retainedUpdate(null, 22, 22, 23))
        assertNull(retainedUpdate(null, 22, 24, 23))
        assertEquals(UpdateState.Current, retainedUpdate(null, 24, 24, 23))
    }

    @Test
    fun retryWithoutApkRechecksTheFeed() = runBlocking {
        var attempts = 0
        val updater = DinoUpdater(InstrumentationRegistry.getInstrumentation().targetContext) {
            attempts++
            if (attempts == 1) error("Offline")
            null
        }
        updater.check()
        assertTrue(updater.state.value is UpdateState.Failed)
        updater.retry()
        assertEquals(2, attempts)
        assertEquals(UpdateState.NoRelease, updater.state.value)
    }
}
