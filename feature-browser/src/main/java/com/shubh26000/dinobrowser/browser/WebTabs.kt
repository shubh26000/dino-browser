package com.shubh26000.dinobrowser.browser

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.content.Context
import android.graphics.Bitmap
import android.net.http.SslError
import android.os.Bundle
import android.os.Message
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.shubh26000.dinobrowser.data.MAX_SAVED_TABS
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.SavedSession
import com.shubh26000.dinobrowser.data.SavedTab
import com.shubh26000.dinobrowser.data.isWebAddress
import java.util.UUID
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

internal object WebStartup {
    private val mutex = Mutex()
    private var prepared = false

    fun providerVersion(context: Context): Int = WebViewCompat.getCurrentWebViewPackage(context)?.versionName?.substringBefore('.')?.toIntOrNull() ?: 0

    suspend fun prepare(preferences: Preferences) = mutex.withLock {
        if (!prepared && !preferences.keepSiteData) clearSiteData()
        prepared = true
    }

    suspend fun clearSiteData() {
        suspendCancellableCoroutine { continuation ->
            val cookies = CookieManager.getInstance()
            cookies.removeAllCookies {
                cookies.flush()
                continuation.resume(Unit)
            }
        }
        WebStorage.getInstance().deleteAllData()
    }
}

internal class WebTab(val id: String = UUID.randomUUID().toString()) {
    var url by mutableStateOf<String?>(null)
    var title by mutableStateOf("Start page")
    var error by mutableStateOf<String?>(null)
    var progress by mutableIntStateOf(100)
    var atHome by mutableStateOf(true)
    var favicon by mutableStateOf<Bitmap?>(null)
    var canGoBack by mutableStateOf(false)
    var canGoForward by mutableStateOf(false)
    var pinned by mutableStateOf(false)
    var desktop by mutableStateOf(false)
    var textZoom by mutableIntStateOf(100)
    var web by mutableStateOf<WebView?>(null)
    var lastUsed = System.currentTimeMillis()
    var saved: Bundle? = null
    var mobileAgent: String? = null
    var scroll = 0
}

internal class WebTabs(
    private val context: Context,
    session: SavedSession?,
    private val getPreferences: () -> Preferences,
    private val onVisit: (String, String) -> Unit,
    private val onDownload: (WebTab, String, String?, String?) -> Unit,
    private val onPopupBlocked: () -> Unit
) {
    val tabs = mutableStateListOf<WebTab>()
    private val closed = ArrayDeque<SavedTab>()
    var active by mutableStateOf(WebTab())
        private set
    var findMatches by mutableStateOf<Pair<Int, Int>?>(null)
        private set
    var fullscreen by mutableStateOf<View?>(null)
        private set
    private var hideFullscreen: WebChromeClient.CustomViewCallback? = null
    private val liveLimit: Int = context.getSystemService(ActivityManager::class.java).let {
        if (it.isLowRamDevice) {
            2
        } else if (it.memoryClass < 256) {
            3
        } else {
            5
        }
    }

    init {
        session?.tabs?.mapTo(tabs, ::fromSaved)
        if (tabs.isEmpty()) tabs.add(active)
        active = tabs.firstOrNull { it.id == session?.active } ?: tabs.first()
    }

    fun select(tab: WebTab) {
        clearFind()
        active = tab
        tab.lastUsed = System.currentTimeMillis()
        if (!tab.atHome && tab.error == null) ensureWeb(tab)
    }

    fun newTab(url: String? = null): WebTab? {
        if (tabs.size >= 40) return null
        val tab = WebTab()
        tabs.add(tab)
        select(tab)
        url?.let(::open)
        return tab
    }

    fun close(tab: WebTab) {
        val index = tabs.indexOf(tab)
        if (index < 0) return
        if (tab.url != null) {
            closed.addFirst(toSaved(tab))
            if (closed.size > 10) closed.removeLast()
        }
        tabs.removeAt(index)
        if (active == tab) select(tabs.getOrNull(index) ?: tabs.lastOrNull() ?: WebTab().also { tabs.add(it) })
        destroy(tab)
    }

    fun undoClose(): Boolean {
        val previous = closed.removeFirstOrNull() ?: return false
        fromSaved(previous).let {
            tabs.add(it)
            select(it)
        }
        return true
    }

    fun open(url: String) {
        if (!isWebAddress(url)) return
        val tab = active
        clearFind()
        if (tab.atHome) {
            destroy(tab)
            tab.saved = null
            tab.scroll = 0
        }
        tab.atHome = false
        tab.url = url
        tab.error = null
        tab.progress = 0
        val web = tab.web ?: create(tab)
        web.loadUrl(url)
    }

    fun home() {
        active.atHome = true
        clearFind()
    }

    fun back(): Boolean {
        if (fullscreen != null) {
            exitFullscreen()
            return true
        }
        val tab = active
        if (tab.atHome) return false
        clearFind()
        if (tab.web?.canGoBack() == true) tab.web?.goBack() else home()
        return true
    }

    fun forward() {
        val tab = active
        if (tab.atHome && tab.url != null) {
            tab.atHome = false
            if (tab.error == null) ensureWeb(tab)
        } else {
            tab.web?.goForward()
        }
    }

    fun goTo(offset: Int) {
        active.atHome = false
        active.web?.goBackOrForward(offset)
    }

    fun reload() {
        val tab = active
        val url = tab.url ?: return
        if (tab.atHome) return
        when {
            tab.error != null || tab.web == null -> open(url)
            tab.progress < 100 -> {
                tab.web?.stopLoading()
                tab.progress = 100
            }
            else -> tab.web?.reload()
        }
    }

    fun desktopMode(enabled: Boolean) {
        val tab = active
        tab.desktop = enabled
        tab.web?.let {
            applyAgent(tab, it)
            it.reload()
        }
    }

    fun zoom(percent: Int) {
        active.textZoom = percent.coerceIn(70, 200)
        active.web?.settings?.textZoom = active.textZoom
    }

    fun find(query: String) {
        val web = active.web ?: return
        if (query.isEmpty()) clearFind() else web.findAllAsync(query)
    }

    fun nextMatch(forward: Boolean) {
        active.web?.findNext(forward)
    }

    fun clearFind() {
        active.web?.clearMatches()
        findMatches = null
    }

    fun exitFullscreen() {
        fullscreen = null
        hideFullscreen?.onCustomViewHidden()
        hideFullscreen = null
    }

    fun session(): SavedSession = SavedSession(
        active.id,
        tabs.sortedWith(compareByDescending<WebTab> { it == active }.thenByDescending { it.pinned }.thenByDescending { it.lastUsed })
            .take(MAX_SAVED_TABS).map { toSaved(it) }
    )

    fun ensureWeb(tab: WebTab) {
        if (tab.web != null || tab.atHome) return
        val web = create(tab)
        val restored = tab.saved?.let(web::restoreState) != null
        tab.saved = null
        if (!restored) tab.url?.let(web::loadUrl)
    }

    fun dispose() {
        exitFullscreen()
        tabs.forEach(::destroy)
    }

    private fun toSaved(tab: WebTab): SavedTab = SavedTab(tab.id, tab.url.takeUnless { tab.atHome }, tab.title, tab.pinned, tab.lastUsed)

    private fun fromSaved(tab: SavedTab): WebTab = WebTab(tab.id).apply {
        url = tab.url
        title = tab.title
        atHome = tab.url == null
        pinned = tab.pinned
        lastUsed = tab.lastUsed
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun create(tab: WebTab): WebView {
        while (tabs.count { it.web != null } >= liveLimit) {
            val oldest = tabs.filter { it != tab && it.web != null }.minByOrNull { it.lastUsed } ?: break
            oldest.web?.let { web ->
                oldest.saved = Bundle().also { web.saveState(it) }
                oldest.scroll = web.scrollY
            }
            destroy(oldest)
        }
        val web = WebView(context)
        tab.web = web
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            safeBrowsingEnabled = false
            mediaPlaybackRequiresUserGesture = true
            builtInZoomControls = true
            displayZoomControls = false
            cacheMode = if (getPreferences().persistCache) WebSettings.LOAD_DEFAULT else WebSettings.LOAD_NO_CACHE
            setSupportMultipleWindows(true)
            textZoom = tab.textZoom
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(web.settings, false)
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false)
        applyAgent(tab, web)
        web.webViewClient = createClient(tab)
        web.webChromeClient = createChrome(tab)
        web.setFindListener { ordinal, total, finished ->
            if (tab == active && tab.web == web && finished) {
                findMatches = (if (total > 0) ordinal + 1 else 0) to total
            }
        }
        web.setDownloadListener { url, _, disposition, mime, _ ->
            if (tab.web == web) onDownload(tab, url, disposition, mime)
        }
        return web
    }

    private fun createClient(tab: WebTab) = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = request.isForMainFrame && !isWebAddress(request.url.toString())

        override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
            if (tab.web != view || !isWebAddress(url)) return
            tab.url = url
            tab.error = null
            tab.progress = 0
            tab.favicon = favicon
            refreshHistory(tab, view)
        }

        override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
            if (tab.web != view || !isWebAddress(url)) return
            tab.url = url
            refreshHistory(tab, view)
        }

        override fun onPageFinished(view: WebView, url: String) {
            if (tab.web != view || tab.url != url) return
            tab.progress = 100
            refreshHistory(tab, view)
            if (tab.error == null) {
                tab.title = view.title?.takeIf(String::isNotBlank) ?: url
                onVisit(url, tab.title)
            }
            if (tab.scroll > 0) {
                view.scrollTo(0, tab.scroll)
                tab.scroll = 0
            }
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (tab.web != view || !request.isForMainFrame || tab.url != request.url.toString() || tab.error != null) return
            fail(tab, if ("CLEARTEXT" in error.description) "This address requires HTTPS." else "Check the address and your connection, then try again.")
        }

        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
            handler.cancel()
            if (tab.web == view && tab.url == error.url) fail(tab, "Dino blocked an untrusted connection.")
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            if (tab.web == view) {
                destroy(tab)
                fail(tab, "The page stopped responding. Reload it to continue.")
            }
            return true
        }
    }

    private fun createChrome(tab: WebTab) = object : WebChromeClient() {
        override fun onProgressChanged(view: WebView, progress: Int) {
            if (tab.web == view && tab.error == null) tab.progress = progress
        }

        override fun onReceivedTitle(view: WebView, title: String) {
            if (tab.web == view && tab.error == null && title.isNotBlank()) tab.title = title
        }

        override fun onReceivedIcon(view: WebView, icon: Bitmap) {
            if (tab.web == view) tab.favicon = icon
        }

        override fun onPermissionRequest(request: PermissionRequest) = request.deny()

        override fun onCreateWindow(view: WebView, dialog: Boolean, userGesture: Boolean, message: Message): Boolean {
            if (tab.web != view || tab != active || !userGesture) {
                if (tab.web == view && tab == active) onPopupBlocked()
                return false
            }
            val transport = message.obj as? WebView.WebViewTransport ?: return false
            val next = newTab() ?: return false
            next.atHome = false
            transport.webView = create(next)
            message.sendToTarget()
            return true
        }

        override fun onShowCustomView(view: View, callback: CustomViewCallback) {
            if (tab == active && tab.web != null && fullscreen == null) {
                fullscreen = view
                hideFullscreen = callback
            } else {
                callback.onCustomViewHidden()
            }
        }

        override fun onHideCustomView() {
            if (tab == active) exitFullscreen()
        }
    }

    private fun fail(tab: WebTab, error: String) {
        tab.error = error
        tab.progress = 100
    }

    private fun refreshHistory(tab: WebTab, view: WebView) {
        tab.canGoBack = view.canGoBack()
        tab.canGoForward = view.canGoForward()
    }

    private fun applyAgent(tab: WebTab, web: WebView) {
        val settings = web.settings
        val original = tab.mobileAgent ?: settings.userAgentString.also { tab.mobileAgent = it }
        settings.userAgentString = if (tab.desktop) {
            val version = Regex("Chrome/([0-9.]+)").find(original)?.groupValues?.get(1)
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" +
                (version ?: "110.0.0.0") + " Safari/537.36"
        } else {
            original
        }
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = tab.desktop
    }

    private fun destroy(tab: WebTab) {
        val web = tab.web ?: return
        tab.web = null
        (web.parent as? ViewGroup)?.removeView(web)
        web.destroy()
    }
}
