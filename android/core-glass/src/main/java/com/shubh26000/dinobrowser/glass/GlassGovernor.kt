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
    var reason by remember(activity) { mutableStateOf<String?>(null) }
    DisposableEffect(activity, reduced) {
        if (activity == null) return@DisposableEffect onDispose {}
        val power = activity.getSystemService(PowerManager::class.java)
        fun lower(to: GlassTier, why: String) {
            if (to > ceiling) {
                ceiling = to
                reason = why
            }
        }
        fun readSystem() {
            if (power.isPowerSaveMode) lower(GlassTier.Solid, "Battery Saver is on")
            if (Settings.Secure.getInt(activity.contentResolver, "high_text_contrast_enabled", 0) != 0) {
                lower(GlassTier.Solid, "High contrast text is on")
            }
        }
        fun thermal(status: Int) {
            if (Build.VERSION.SDK_INT >= 29 && status >= PowerManager.THERMAL_STATUS_MODERATE) {
                lower(GlassTier.Solid, "the device is warm")
            }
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
        val active = AtomicBoolean(true)
        val metrics = if (reduced) {
            null
        } else {
            JankStats.createAndTrack(activity.window) { frame ->
                val time = frame.frameStartNanos
                if (time - windowStart >= 2_000_000_000L) {
                    windowStart = time
                    janks = 0
                }
                if (frame.isJank && ++janks == 8) {
                    activity.runOnUiThread {
                        if (active.get()) GlassTier.entries.getOrNull(ceiling.ordinal + 1)?.let { lower(it, "frame timing dropped") }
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
    return GlassQuality(
        tier = if (reduced) GlassTier.Solid else ceiling,
        intensity = intensity.coerceIn(0, 100),
        privateMode = privateMode,
        motion = motion && android.animation.ValueAnimator.areAnimatorsEnabled(),
        reason = reason.takeUnless { reduced }
    )
}
