package com.shubh26000.dinobrowser.browser

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.os.SystemClock
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import com.shubh26000.dinobrowser.glass.GlassBackdrop
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.withContext

internal data class WebDockArea(
    val height: Int,
    val sideInset: Int,
    val bottomInset: Int,
    val rtl: Boolean
)

@Composable
internal fun rememberWallpaperGlass(resource: Int?): GlassBackdrop? {
    if (resource == null) return null
    val context = LocalContext.current
    val revision = if (resource == 0) LocalPhotoRevision.current else ""
    val state by produceState<GlassBackdrop?>(null, context, resource, revision) {
        value = withContext(Dispatchers.IO) {
            val sampleOptions = BitmapFactory.Options().apply {
                inScaled = false
                inSampleSize = 16
            }
            val image = readWallpaper(context, resource, sampleOptions) ?: return@withContext null
            val cropWidth = (image.height * 3 / 4).coerceIn(1, image.width)
            val crop = Rect((image.width - cropWidth) / 2, 0, (image.width + cropWidth) / 2, image.height)
            val sampled = Bitmap.createBitmap(24, 32, Bitmap.Config.ARGB_8888)
            Canvas(sampled).drawBitmap(image, crop, Rect(0, 0, 24, 32), Paint(Paint.FILTER_BITMAP_FLAG))
            image.recycle()
            sampled.toGlassBackdrop()
        }
    }
    return state
}

@Composable
internal fun rememberWebGlass(
    tab: WebTab,
    enabled: Boolean,
    dock: WebDockArea? = null
): GlassBackdrop? {
    val web = tab.web
    var sample by remember(tab.id, tab.url, web, enabled) { mutableStateOf<GlassBackdrop?>(null) }
    LaunchedEffect(tab, tab.url, web, enabled, dock) {
        if (!enabled || web == null) return@LaunchedEffect
        if (dock == null) {
            // Keep the opening animation clear of WebView's synchronous software draw.
            delay(280)
            sample = readWebGlass(tab, web, null)
        } else {
            snapshotFlow { tab.lastToolbarScroll }.collectLatest { event ->
                delay((170 - (SystemClock.uptimeMillis() - event)).coerceAtLeast(0))
                sample = readWebGlass(tab, web, dock)
            }
        }
    }
    return sample
}

private suspend fun readWebGlass(
    tab: WebTab,
    web: android.webkit.WebView,
    dock: WebDockArea?
): GlassBackdrop? {
    // Allow the hosted view to finish layout before reading the glass backdrop.
    withFrameNanos { }
    if (tab.web !== web || !web.isAttachedToWindow || web.width <= 0 || web.height <= 0) {
        return null
    }
    val area = if (dock == null) {
        Rect(0, 0, web.width, web.height)
    } else {
        val width = web.width - dock.sideInset * 2
        val bottom = web.height - dock.bottomInset
        if (width <= 0 || bottom < dock.height) return null
        val lensWidth = dock.height.coerceAtMost(width)
        val left = if (dock.rtl) dock.sideInset else web.width - dock.sideInset - lensWidth
        Rect(left, bottom - dock.height, left + lensWidth, bottom)
    }
    // A tiny source throws away text and fine detail before it enters Compose.
    val width = if (dock == null) 24 else 6
    val height = (width * area.height() / area.width()).coerceIn(if (dock == null) 8 else 3, 42)
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val drawn = runCatching {
        Canvas(bitmap).apply {
            scale(width.toFloat() / area.width(), height.toFloat() / area.height())
            translate(-(area.left + web.scrollX).toFloat(), -(area.top + web.scrollY).toFloat())
            web.draw(this)
        }
    }.isSuccess
    val sample = if (drawn) bitmap.toGlassBackdrop() else null
    if (sample == null) bitmap.recycle()
    return sample
}

private fun Bitmap.toGlassBackdrop(): GlassBackdrop? {
    val pixels = IntArray(width * height)
    getPixels(pixels, 0, width, 0, 0, width, height)
    if (pixels.count { it ushr 24 == 255 } < pixels.size * 9 / 10) {
        return null
    }
    fun average(shift: Int) = pixels.sumOf { it ushr shift and 255 } / pixels.size
    return GlassBackdrop(asImageBitmap(), Color(average(16), average(8), average(0)))
}
