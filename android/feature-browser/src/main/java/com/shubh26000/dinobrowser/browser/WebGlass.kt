package com.shubh26000.dinobrowser.browser

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Rect
import android.os.SystemClock
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import com.shubh26000.dinobrowser.glass.GlassBackdrop
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest

@Composable
internal fun rememberWebGlass(
    tab: WebTab,
    enabled: Boolean,
    frozen: Boolean,
    dockSize: Int,
    dockGap: Int,
    rtl: Boolean
): GlassBackdrop? {
    val web = tab.web
    var sample by remember(tab.id, tab.url, web, enabled, frozen, dockSize, dockGap, rtl) { mutableStateOf<GlassBackdrop?>(null) }
    LaunchedEffect(tab, tab.url, web, enabled, frozen, dockSize, dockGap, rtl) {
        if (!enabled || web == null) return@LaunchedEffect
        if (frozen) {
            sample = readWebGlass(tab, web, true, dockSize, dockGap, rtl)
        } else {
            snapshotFlow { tab.lastToolbarScroll }.collectLatest { event ->
                delay((170 - (SystemClock.uptimeMillis() - event)).coerceAtLeast(0))
                sample = readWebGlass(tab, web, false, dockSize, dockGap, rtl)
            }
        }
    }
    return sample
}

private suspend fun readWebGlass(
    tab: WebTab,
    web: android.webkit.WebView,
    frozen: Boolean,
    dockSize: Int,
    dockGap: Int,
    rtl: Boolean
): GlassBackdrop? {
    // Let Compose apply the new viewport before sampling.
    withFrameNanos { }
    if (tab.web !== web || !web.isAttachedToWindow || web.width <= dockSize + dockGap || web.height <= dockSize + dockGap) {
        return null
    }
    val area = if (frozen) {
        Rect(0, 0, web.width, web.height)
    } else {
        val left = if (rtl) dockGap else web.width - dockGap - dockSize
        Rect(left, web.height - dockSize, left + dockSize, web.height)
    }
    // A tiny source throws away text and fine detail before it enters Compose.
    val width = if (frozen) 24 else 6
    val height = if (frozen) (width * area.height() / area.width()).coerceIn(8, 42) else 6
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val drawn = runCatching {
        Canvas(bitmap).apply {
            scale(width.toFloat() / area.width(), height.toFloat() / area.height())
            translate(-(area.left + web.scrollX).toFloat(), -(area.top + web.scrollY).toFloat())
            web.draw(this)
        }
    }.isSuccess
    val pixels = IntArray(width * height)
    bitmap.getPixels(pixels, 0, width, 0, 0, width, height)
    if (!drawn || pixels.count { it ushr 24 == 255 } < pixels.size * 9 / 10) {
        bitmap.recycle()
        return null
    }
    fun average(shift: Int) = pixels.sumOf { it ushr shift and 255 } / pixels.size
    return GlassBackdrop(bitmap.asImageBitmap(), Color(average(16), average(8), average(0)))
}
