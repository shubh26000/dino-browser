package com.shubh26000.dinobrowser.glass

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.metrics.performance.JankStats
import java.util.concurrent.atomic.AtomicBoolean

@Composable
fun rememberGlassQuality(activity: Activity?, intensity: Int, reduced: Boolean, privateMode: Boolean, motion: Boolean): GlassQuality {
    val hardware = when {
        Build.VERSION.SDK_INT >= 33 -> GlassTier.Refraction
        Build.VERSION.SDK_INT >= 31 -> GlassTier.Blur
        else -> GlassTier.Cached
    }
    var ceiling by remember(activity) { mutableStateOf(hardware) }
    var batterySaving by remember(activity) { mutableStateOf(false) }
    var highContrast by remember(activity) { mutableStateOf(false) }
    var warmDevice by remember(activity) { mutableStateOf(false) }
    DisposableEffect(activity, reduced) {
        if (activity == null) return@DisposableEffect onDispose {}
        val power = activity.getSystemService(PowerManager::class.java)
        fun readSystem() {
            batterySaving = power.isPowerSaveMode
            highContrast = Settings.Secure.getInt(activity.contentResolver, "high_text_contrast_enabled", 0) != 0
        }
        fun thermal(status: Int) {
            warmDevice = Build.VERSION.SDK_INT >= 29 && status >= PowerManager.THERMAL_STATUS_MODERATE
        }
        readSystem()
        val battery = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) = readSystem()
        }
        ContextCompat.registerReceiver(activity, battery, IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED)
        val removeThermal = if (Build.VERSION.SDK_INT >= 29) {
            thermal(power.currentThermalStatus)
            val listener = PowerManager.OnThermalStatusChangedListener(::thermal)
            power.addThermalStatusListener(activity.mainExecutor, listener)
            ({ power.removeThermalStatusListener(listener) })
        } else {
            {}
        }
        var windowStart = 0L
        var janks = 0
        var frames = 0
        var cleanWindows = 0
        val active = AtomicBoolean(true)
        val metrics = if (reduced) {
            null
        } else {
            JankStats.createAndTrack(activity.window) { frame ->
                val time = frame.frameStartNanos
                if (time - windowStart >= 2_000_000_000L) {
                    cleanWindows = if (frames >= 30 && janks <= 1) cleanWindows + 1 else 0
                    if (cleanWindows >= 5) {
                        cleanWindows = 0
                        activity.runOnUiThread {
                            if (active.get() && ceiling > hardware) ceiling = GlassTier.entries[ceiling.ordinal - 1]
                        }
                    }
                    windowStart = time
                    frames = 0
                    janks = 0
                }
                frames++
                if (frame.isJank && ++janks == 8) {
                    activity.runOnUiThread {
                        if (active.get() && ceiling < GlassTier.Solid) ceiling = GlassTier.entries[ceiling.ordinal + 1]
                    }
                }
            }
        }
        onDispose {
            active.set(false)
            metrics?.isTrackingEnabled = false
            activity.unregisterReceiver(battery)
            removeThermal()
        }
    }
    val systemReason = when {
        batterySaving -> "Battery Saver is on"
        highContrast -> "High contrast text is on"
        warmDevice -> "the device is warm"
        else -> null
    }
    return GlassQuality(
        tier = if (reduced || systemReason != null) GlassTier.Solid else ceiling,
        intensity = intensity.coerceIn(0, 100),
        privateMode = privateMode,
        motion = motion && android.animation.ValueAnimator.areAnimatorsEnabled(),
        reason = (systemReason ?: "frame timing dropped".takeIf { ceiling > hardware }).takeUnless { reduced }
    )
}
