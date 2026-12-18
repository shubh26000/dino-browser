package com.shubh26000.dinobrowser.browser

import android.app.Activity
import android.os.Build
import android.view.View
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.withContext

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
internal fun PreferBrowserRefreshRate(activity: Activity? = null) {
    val view = LocalView.current
    LaunchedEffect(activity, view) {
        withContext(Dispatchers.Main.immediate) {
            if (Build.VERSION.SDK_INT >= 35) {
                view.requestBrowserFrameRate()
                try {
                    awaitCancellation()
                } finally {
                    view.setRequestedFrameRate(View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT)
                }
            } else {
                val window = activity?.window ?: (view.parent as? DialogWindowProvider)?.window
                val rate = view.highBrowserRate()
                if (window != null && rate != null) {
                    val preferred = window.attributes.preferredRefreshRate
                    window.attributes = window.attributes.apply { preferredRefreshRate = rate }
                    try {
                        awaitCancellation()
                    } finally {
                        window.attributes = window.attributes.apply { preferredRefreshRate = preferred }
                    }
                }
            }
        }
    }
}
