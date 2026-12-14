package com.shubh26000.dinobrowser.browser

import android.app.Activity
import android.os.Build
import android.view.View
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.platform.LocalView

private fun View.highBrowserRate(): Float? {
    val screen = display ?: return null
    val current = screen.mode
    return screen.supportedModes.asSequence()
        .filter { it.physicalWidth == current.physicalWidth && it.physicalHeight == current.physicalHeight }
        .map { it.refreshRate }
        .filter { it in 89.5f..120.5f }
        .maxOrNull()
}

internal fun View.requestBrowserFrameRate() {
    if (Build.VERSION.SDK_INT >= 35) {
        setRequestedFrameRate(highBrowserRate() ?: View.REQUESTED_FRAME_RATE_CATEGORY_HIGH)
    }
}

@Composable
internal fun PreferBrowserRefreshRate(activity: Activity?) {
    val view = LocalView.current
    DisposableEffect(activity, view) {
        if (Build.VERSION.SDK_INT >= 35) {
            view.requestBrowserFrameRate()
            onDispose { view.setRequestedFrameRate(View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT) }
        } else {
            val window = activity?.window
            val preferred = window?.attributes?.preferredRefreshRate ?: 0f
            val rate = view.highBrowserRate()
            if (window != null && rate != null && rate != preferred) {
                window.attributes = window.attributes.apply { preferredRefreshRate = rate }
                onDispose { window.attributes = window.attributes.apply { preferredRefreshRate = preferred } }
            } else {
                onDispose {}
            }
        }
    }
}
