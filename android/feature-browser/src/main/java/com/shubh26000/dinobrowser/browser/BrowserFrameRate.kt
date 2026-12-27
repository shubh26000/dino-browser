package com.shubh26000.dinobrowser.browser

import android.app.Activity
import android.os.Build
import android.view.View
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider
import kotlinx.coroutines.awaitCancellation

internal fun preferredBrowserRate(rates: Sequence<Float>): Float? = rates.filter { it in 89.5f..120.5f }.maxOrNull()

private fun View.highBrowserRate(): Float? {
    val screen = display ?: return null
    val current = screen.mode
    return preferredBrowserRate(
        screen.supportedModes.asSequence()
            .filter { it.physicalWidth == current.physicalWidth && it.physicalHeight == current.physicalHeight }
            .map { it.refreshRate }
    )
}

internal fun View.requestBrowserFrameRate() {
    if (Build.VERSION.SDK_INT >= 35) {
        setRequestedFrameRate(highBrowserRate() ?: View.REQUESTED_FRAME_RATE_CATEGORY_HIGH)
    }
}

@Composable
internal fun PreferBrowserRefreshRate(activity: Activity? = null) {
    val view = LocalView.current
    LaunchedEffect(activity, view) {
        val window = activity?.window ?: (view.parent as? DialogWindowProvider)?.window
        val rate = view.highBrowserRate()
        val original = window?.attributes?.preferredRefreshRate
        fun attached() = view.isAttachedToWindow &&
            window?.peekDecorView()?.isAttachedToWindow == true &&
            activity?.isFinishing != true &&
            activity?.isDestroyed != true
        // A view-level vote alone can leave the compositor at its 60 Hz default.
        if (window != null && rate != null && original != rate && attached()) {
            window.attributes = window.attributes.apply { preferredRefreshRate = rate }
        }
        try {
            view.requestBrowserFrameRate()
            awaitCancellation()
        } finally {
            if (Build.VERSION.SDK_INT >= 35) {
                view.setRequestedFrameRate(View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT)
            }
            // Compose can dispose after the activity has removed its decor view.
            if (window != null &&
                original != null &&
                original != rate &&
                attached() &&
                window.attributes.preferredRefreshRate == rate
            ) {
                window.attributes = window.attributes.apply { preferredRefreshRate = original }
            }
        }
    }
}
