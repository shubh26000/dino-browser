package com.shubh26000.dinobrowser.android

import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.pm.PackageInstaller
import androidx.core.content.edit
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdaterRegressionTest {
    @Test
    fun installerResultReachesEveryBrowserWindow() {
        val app = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext
        val first = appUpdater(ContextWrapper(app))
        val second = appUpdater(ContextWrapper(app))
        val before = first.state.value
        val prefs = app.getSharedPreferences("android-updater", Context.MODE_PRIVATE)
        check(!prefs.contains("session"))
        try {
            first.installResult(UpdateState.Installing)
            assertEquals(UpdateState.Installing, second.state.value)
            prefs.edit { putInt("session", 1234) }
            val result = Intent(DinoUpdater.UPDATE_RESULT)
                .putExtra(PackageInstaller.EXTRA_SESSION_ID, 1234)
                .putExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE_ABORTED)
                .putExtra(PackageInstaller.EXTRA_STATUS_MESSAGE, "Cancelled")
            UpdateReceiver().onReceive(app, result)
            assertEquals(UpdateState.Failed("Cancelled"), second.state.value)
            assertEquals(second.state.value, first.state.value)
        } finally {
            prefs.edit { remove("session") }
            first.installResult(before)
        }
    }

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
