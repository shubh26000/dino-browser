package com.shubh26000.dinobrowser.glassprobe

import android.annotation.SuppressLint
import android.app.Dialog
import android.graphics.Bitmap
import android.graphics.Canvas as NativeCanvas
import android.graphics.Color as NativeColor
import android.graphics.Rect
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.os.Bundle
import android.os.Debug
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.FrameMetrics
import android.view.PixelCopy
import android.view.View
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.kyant.backdrop.backdrops.layerBackdrop
import com.kyant.backdrop.backdrops.rememberLayerBackdrop
import com.kyant.backdrop.drawBackdrop
import com.kyant.backdrop.effects.blur
import com.kyant.backdrop.effects.lens
import com.kyant.backdrop.effects.vibrancy
import dev.chrisbanes.haze.ExperimentalHazeApi
import dev.chrisbanes.haze.HazeFeatureFlags
import dev.chrisbanes.haze.HazeInput
import dev.chrisbanes.haze.HazeSourceRetention
import dev.chrisbanes.haze.blur.hazeBlur
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import org.json.JSONObject
import kotlin.coroutines.resume
import kotlin.math.ceil
import kotlin.math.roundToInt

private const val Tag = "DinoGlassProbe"
private const val FixtureOrigin = "https://appassets.androidplatform.net"
private val BarShape = RoundedCornerShape(28.dp)
private val MarkerColor = Color(0xFFFF00FF)
private val Regions = listOf(Color(0xFFADF7D4), Color(0xFFFFCA75), Color(0xFF2546A1), Color(0xFF983350))

private enum class Method {
    Baseline, Backdrop, HazeSources, HazeBackdrop, DrawStrip, CopyStrip, Frozen, WindowBlur
}

private enum class Layout {
    Edge, Spacer, Settled, TopReserved
}

@OptIn(ExperimentalHazeApi::class)
class ProbeActivity : ComponentActivity() {
    private val callbacks = Handler(Looper.getMainLooper())
    private val scrollSignal = Channel<Unit>(Channel.CONFLATED)
    private val metrics = FrameLog()
    private var lastScrollMs = 0L
    private var stripBounds = Rect()
    private var web by mutableStateOf<WebView?>(null)
    private var pageReady by mutableStateOf(false)
    private var fullscreen by mutableStateOf<View?>(null)
    private var fullscreenCallback: WebChromeClient.CustomViewCallback? = null
    private var frozen by mutableStateOf<Bitmap?>(null)
    private var activeDialog: Dialog? = null
    private lateinit var method: Method
    private lateinit var layout: Layout
    private lateinit var fixture: String
    private lateinit var source: String
    private lateinit var run: String

    private val frames = WindowFrameListener()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        method = Method.entries.firstOrNull { it.name.equals(intent.getStringExtra("method"), true) } ?: Method.Backdrop
        layout = Layout.entries.firstOrNull { it.name.equals(intent.getStringExtra("layout"), true) } ?: Layout.Edge
        fixture = intent.getStringExtra("fixture")?.takeIf { it in listOf("light", "dark", "checker", "video") } ?: "light"
        source = if (intent.getStringExtra("source") == "compose") "compose" else "web"
        run = intent.getStringExtra("run")?.takeIf { it in listOf("scroll", "layout", "cycles", "static") } ?: "manual"
        HazeFeatureFlags.isPlatformBackdropEnabled = true
        window.addOnFrameMetricsAvailableListener(frames, callbacks)
        setContent { MaterialTheme { Screen() } }
    }

    override fun onDestroy() {
        dismissDialog()
        window.removeOnFrameMetricsAvailableListener(frames)
        scrollSignal.close()
        super.onDestroy()
    }

    private inner class WindowFrameListener : android.view.Window.OnFrameMetricsAvailableListener {
        override fun onFrameMetricsAvailable(
            window: android.view.Window,
            data: FrameMetrics,
            dropped: Int,
        ) {
            metrics.offer(data, dropped)
        }
    }

    @Composable
    private fun Screen() {
        val backdrop = rememberLayerBackdrop()
        val haze = rememberHazeState()
        val captureModifier =
            when (method) {
                Method.Backdrop -> Modifier.layerBackdrop(backdrop)
                Method.HazeSources, Method.HazeBackdrop -> Modifier.hazeSource(haze)
                else -> Modifier
            }
        val hazeSource = HazeInput.Sources(haze, retention = HazeSourceRetention.ClearWhenUnavailable)
        val optics =
            when (method) {
                Method.Backdrop -> Modifier.drawBackdrop(
                    backdrop = backdrop,
                    shape = { BarShape },
                    effects = {
                        vibrancy()
                        blur(20.dp.toPx())
                        lens(16.dp.toPx(), 24.dp.toPx())
                    },
                )
                Method.HazeSources -> Modifier.hazeBlur(input = hazeSource)
                Method.HazeBackdrop -> Modifier.hazeBlur(input = HazeInput.Backdrop(hazeSource))
                else -> Modifier
            }
        var strip by remember { mutableStateOf<Bitmap?>(null) }
        var headerMotion by remember { mutableStateOf(0f) }
        var settled by remember { mutableStateOf(layout == Layout.Settled && run != "layout") }
        val activeWeb = web
        BackHandler(fullscreen != null || frozen != null) {
            if (fullscreen != null) hideFullScreen() else frozen = null
        }
        LaunchedEffect(activeWeb) {
            if (activeWeb == null || method !in listOf(Method.DrawStrip, Method.CopyStrip)) return@LaunchedEffect
            for (event in scrollSignal) {
                do {
                    strip = if (method == Method.DrawStrip) drawStrip(activeWeb) else copyStrip()
                    delay(40)
                } while (SystemClock.uptimeMillis() - lastScrollMs <= 150)
                scrollSignal.tryReceive()
            }
        }
        LaunchedEffect(pageReady, activeWeb) {
            if (run == "manual" || (source == "web" && (!pageReady || activeWeb == null))) return@LaunchedEffect
            delay(700)
            Log.i(Tag, "READY method=$method fixture=$fixture layout=$layout source=$source run=$run")
            when (run) {
                "scroll" -> {
                    metrics.start()
                    val start = withFrameNanos { it }
                    do {
                        val elapsed = withFrameNanos { it - start }
                        val position = ((elapsed / 1_000_000L) % 6000L).toInt()
                        activeWeb?.scrollTo(0, position * 2)
                        if (source == "compose") headerMotion = position.toFloat()
                    } while (elapsed < 4_500_000_000L)
                    Log.i(Tag, "RESULT method=$method source=$source fixture=$fixture " + metrics.finish())
                }
                "layout" -> {
                    reportEnd(activeWeb, "initial")
                    if (layout == Layout.Settled) {
                        settled = true
                        delay(300)
                        reportEnd(activeWeb, "settled")
                    }
                    Log.i(Tag, "RESULT layout=$layout")
                }
                "cycles" -> {
                    val before = Debug.getPss()
                    repeat(100) {
                        frozen = activeWeb?.let(::drawFrozen)
                        withFrameNanos { }
                        frozen = null
                        withFrameNanos { }
                    }
                    System.gc()
                    delay(500)
                    Log.i(Tag, "RESULT cycles=100 pssBeforeKiB=$before pssAfterKiB=" + Debug.getPss())
                }
                "static" -> {
                    if (method in listOf(Method.DrawStrip, Method.CopyStrip) && activeWeb != null) {
                        strip = if (method == Method.DrawStrip) drawStrip(activeWeb) else copyStrip()
                        Log.i(Tag, "STATIC_CAPTURE method=$method " + describeBitmap(strip))
                    }
                    if (method == Method.Frozen) {
                        frozen = activeWeb?.let(::drawFrozen)
                        Log.i(Tag, "STATIC_CAPTURE method=$method " + describeBitmap(frozen))
                    }
                    if (method == Method.WindowBlur) showBlurDialog()
                    Log.i(Tag, "RESULT method=$method source=$source fixture=$fixture")
                }
            }
        }

        Box(Modifier.fillMaxSize().background(Color(0xFF121221)).safeDrawingPadding()) {
            if (source == "compose") {
                Canvas(Modifier.fillMaxSize().then(captureModifier)) {
                    val band = 104.dp.toPx()
                    val shift = headerMotion % band
                    for (index in 0..ceil(size.height / band).toInt()) {
                        drawRect(Regions[index % Regions.size], Offset(0f, index * band - shift), Size(size.width, band))
                    }
                }
            } else {
                val top = if (layout == Layout.TopReserved) 56.dp else 0.dp
                val bottom = if (settled) 78.dp else 0.dp
                AndroidView(
                    factory = { context -> createWebView(context).also { web = it } },
                    modifier = Modifier.fillMaxSize().padding(top = top, bottom = bottom).then(captureModifier),
                    onRelease = { it.destroy() },
                )
            }

            val custom = fullscreen
            if (custom != null) {
                AndroidView(factory = { custom }, modifier = Modifier.fillMaxSize())
            }
            if (frozen != null) {
                Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = .45f))) {
                    Image(
                        bitmap = frozen!!.asImageBitmap(),
                        contentDescription = null,
                        contentScale = ContentScale.FillBounds,
                        modifier = Modifier.fillMaxSize().blur(15.dp),
                    )
                    Text(
                        "Frozen WebView preview",
                        color = Color.White,
                        modifier = Modifier.align(Alignment.Center).background(Color(0xE6172537)).padding(20.dp),
                    )
                }
            }

            Row(
                Modifier.fillMaxWidth().height(52.dp).background(Color(0xEF141E2D)).padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("Dino Glass · " + method.name, color = Color.White)
                TextButton(
                    onClick = {
                        when {
                            fullscreen != null -> hideFullScreen()
                            method == Method.WindowBlur -> showBlurDialog()
                            frozen != null -> frozen = null
                            else -> frozen = web?.let(::drawFrozen)
                        }
                    },
                ) {
                    Text(if (fullscreen != null) "Exit video" else if (frozen == null) "Sheet" else "Close")
                }
            }

            val tint = when (method) {
                Method.Baseline, Method.Frozen, Method.WindowBlur -> Color(0xF01B283C)
                else -> Color(0x75152135)
            }
            Box(
                Modifier.align(Alignment.BottomCenter).padding(horizontal = 12.dp, vertical = 8.dp)
                    .fillMaxWidth().height(62.dp)
                    .onGloballyPositioned {
                        val bounds = it.boundsInWindow()
                        stripBounds = Rect(bounds.left.roundToInt(), bounds.top.roundToInt(),
                            bounds.right.roundToInt(), bounds.bottom.roundToInt())
                    }
                    .clip(BarShape).then(optics).border(1.dp, Color.White.copy(alpha = .60f), BarShape),
                contentAlignment = Alignment.Center,
            ) {
                strip?.let {
                    Image(it.asImageBitmap(), null, Modifier.fillMaxSize().blur(3.dp), contentScale = ContentScale.FillBounds)
                }
                Box(Modifier.fillMaxSize().background(tint))
                if (method == Method.CopyStrip) {
                    Box(Modifier.align(Alignment.CenterStart).padding(start = 28.dp).size(25.dp).background(MarkerColor))
                }
                Text("Toolbar sampling area", color = Color.White)
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView(context: android.content.Context): WebView {
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context))
            .build()
        return WebView(context).apply {
            settings.javaScriptEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mediaPlaybackRequiresUserGesture = false
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                    loader.shouldInterceptRequest(request.url)

                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                    request.url.host != "appassets.androidplatform.net"

                override fun onPageFinished(view: WebView, url: String) {
                    pageReady = true
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                    fullscreen = view
                    fullscreenCallback = callback
                    Log.i(Tag, "FULLSCREEN action=show view=" + view.javaClass.simpleName)
                }

                override fun onHideCustomView() {
                    hideFullScreen()
                }
            }
            setOnScrollChangeListener { _, _, _, _, _ ->
                lastScrollMs = SystemClock.uptimeMillis()
                scrollSignal.trySend(Unit)
            }
            if (layout == Layout.Spacer && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
                WebViewCompat.addDocumentStartJavaScript(
                    this,
                    "document.addEventListener('DOMContentLoaded', () => {" +
                        "document.body.style.paddingBottom = '86px';}, {once: true});",
                    setOf(FixtureOrigin),
                )
            }
            loadUrl("$FixtureOrigin/assets/fixture.html?fixture=$fixture")
        }
    }

    private fun hideFullScreen() {
        fullscreen = null
        val callback = fullscreenCallback
        fullscreenCallback = null
        callback?.onCustomViewHidden()
        if (callback != null) Log.i(Tag, "FULLSCREEN action=hide")
    }

    private fun drawStrip(view: WebView): Bitmap? {
        val position = IntArray(2)
        view.getLocationInWindow(position)
        val area = Rect(stripBounds)
        area.offset(-position[0], -position[1])
        if (!area.intersect(0, 0, view.width, view.height)) return null
        return drawRegion(view, area)
    }

    private fun drawFrozen(view: WebView): Bitmap? {
        if (view.width < 1 || view.height < 1) return null
        return drawRegion(view, Rect(0, 0, view.width, view.height))
    }

    private fun drawRegion(view: WebView, area: Rect): Bitmap {
        val bitmap = Bitmap.createBitmap(maxOf(1, area.width() / 4), maxOf(1, area.height() / 4), Bitmap.Config.ARGB_8888)
        NativeCanvas(bitmap).apply {
            scale(bitmap.width.toFloat() / area.width(), bitmap.height.toFloat() / area.height())
            translate(-(area.left + view.scrollX).toFloat(), -(area.top + view.scrollY).toFloat())
            view.draw(this)
        }
        return bitmap
    }

    private suspend fun copyStrip(): Bitmap? {
        val area = Rect(stripBounds)
        if (area.width() < 1 || area.height() < 1) return null
        val bitmap = Bitmap.createBitmap(maxOf(1, area.width() / 4), maxOf(1, area.height() / 4), Bitmap.Config.ARGB_8888)
        return suspendCancellableCoroutine { waiting ->
            PixelCopy.request(window, area, bitmap, { code ->
                if (waiting.isActive) waiting.resume(if (code == PixelCopy.SUCCESS) bitmap else null)
            }, callbacks)
        }
    }

    private fun reportEnd(view: WebView?, stage: String) {
        view?.evaluateJavascript(
            "window.scrollTo(0,document.documentElement.scrollHeight);" +
                "JSON.stringify({end:document.querySelector('#end').getBoundingClientRect().bottom,viewport:innerHeight})",
        ) { result ->
            val viewportY = IntArray(2).also { view.getLocationInWindow(it) }[1]
            Log.i(Tag, "LAYOUT name=$layout stage=$stage webTopPx=$viewportY webHeightPx=" +
                view.height + " barTopPx=" + stripBounds.top + " javascript=" + result)
        }
    }

    private fun showBlurDialog() {
        val dialog = Dialog(this)
        val text = TextView(this).apply {
            this.text = "Window blur probe\nTap to dismiss"
            textSize = 20f
            setTextColor(NativeColor.WHITE)
            setPadding(48, 36, 48, 36)
            setOnClickListener { dialog.dismiss() }
        }
        dialog.setContentView(text)
        dialog.setOnDismissListener { if (activeDialog == dialog) activeDialog = null }
        val windowManager = getSystemService(WindowManager::class.java)
        val canBlur = Build.VERSION.SDK_INT >= 31 && windowManager.isCrossWindowBlurEnabled
        dialog.window?.apply {
            setBackgroundDrawable(ColorDrawable(if (canBlur) 0xCC182338.toInt() else 0xF2182338.toInt()))
            if (canBlur && Build.VERSION.SDK_INT >= 31) {
                addFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
                attributes = attributes.apply { blurBehindRadius = 30 }
            }
        }
        activeDialog = dialog
        dialog.show()
        Log.i(Tag, "WINDOW_BLUR enabled=$canBlur")
    }

    private fun dismissDialog() {
        activeDialog?.dismiss()
        activeDialog = null
    }
}

private fun describeBitmap(bitmap: Bitmap?): String {
    if (bitmap == null) return "missing"
    val pixels = IntArray(bitmap.width * bitmap.height)
    bitmap.getPixels(pixels, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
    return "size=" + bitmap.width + "x" + bitmap.height +
        " transparent=" + pixels.count { NativeColor.alpha(it) == 0 } +
        " magenta=" + pixels.count { it == NativeColor.MAGENTA } +
        " distinct=" + pixels.toSet().size
}

private class FrameLog {
    private val total = mutableListOf<Long>()
    private val gpu = mutableListOf<Long>()
    private var dropped = 0
    private var counting = false

    fun start() {
        total.clear()
        gpu.clear()
        dropped = 0
        counting = true
    }

    fun offer(data: FrameMetrics, missed: Int) {
        if (!counting) return
        dropped += missed
        data.getMetric(FrameMetrics.TOTAL_DURATION).takeIf { it > 0 }?.let(total::add)
        if (Build.VERSION.SDK_INT >= 31) {
            data.getMetric(FrameMetrics.GPU_DURATION).takeIf { it > 0 }?.let(gpu::add)
        }
    }

    fun finish(): JSONObject {
        counting = false
        val frames = JSONObject()
        frames.put("samples", total.size)
        frames.put("gpuSamples", gpu.size)
        frames.put("callbackDrops", dropped)
        frames.put("over16_67ms", total.count { it > 16_670_000 })
        percentile(total, .95)?.let { frames.put("frameP95ms", it) }
        percentile(gpu, .95)?.let { frames.put("gpuP95ms", it) }
        return frames
    }

    private fun percentile(values: List<Long>, fraction: Double): Double? {
        if (values.isEmpty()) return null
        return values.sorted()[ceil(values.size * fraction).toInt() - 1] / 1_000_000.0
    }
}
