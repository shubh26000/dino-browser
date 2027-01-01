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
import androidx.core.view.doOnAttach
import androidx.webkit.ScriptHandler
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebStorageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.shubh26000.dinobrowser.data.MAX_SAVED_TABS
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.SavedSession
import com.shubh26000.dinobrowser.data.SavedTab
import com.shubh26000.dinobrowser.data.SitePreferences
import com.shubh26000.dinobrowser.data.isWebAddress
import java.util.UUID
import kotlin.coroutines.resume
import kotlin.math.roundToInt
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

internal object WebStartup {
    private val mutex = Mutex()
    private var prepared = false

    fun providerVersion(context: Context): Int = WebViewCompat.getCurrentWebViewPackage(context)?.versionName?.substringBefore('.')?.toIntOrNull() ?: 0

    suspend fun prepare(preferences: Preferences) = mutex.withLock {
        if (!prepared) {
            PrivateProfiles.purgePreviousSessions()
            if (!preferences.keepSiteData) clearSiteData()
        }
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

internal data class ThumbnailViewport(val width: Int, val height: Int, val scrollX: Int, val scrollY: Int)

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
    var group by mutableStateOf<String?>(null)
    var thumbnail by mutableStateOf<Bitmap?>(null)
    var thumbnailViewport: ThumbnailViewport? = null
    val visibleThumbnail: Bitmap?
        get() = thumbnail.takeUnless { atHome || error != null || progress < 100 }
    var pull by androidx.compose.runtime.mutableFloatStateOf(0f)
    var refreshing by mutableStateOf(false)
    var reloadAddress: String? = null

    fun clearPreview() {
        thumbnail = null
        thumbnailViewport = null
    }
    val console = mutableStateListOf<String>()
    var desktop by mutableStateOf(false)
    var pageZoom by mutableIntStateOf(100)
    var web by mutableStateOf<WebView?>(null)
    var lastUsed = System.currentTimeMillis()
    var saved: Bundle? = null
    var mobileAgent: String? = null
    var scroll = 0
    var siteColor by mutableStateOf<Int?>(null)
    var siteColorRequest = 0L
    var chromeHidden by mutableStateOf(false)
    var toolbarScrollDelta = 0
    var lastToolbarScroll by androidx.compose.runtime.mutableLongStateOf(0L)
    var muted by mutableStateOf(false)

    @Volatile var policy = ShieldPolicy.resolve(Preferences())

    @Volatile var shieldStats = MutableStateFlow(ShieldStats())
    var visit by mutableStateOf(shieldStats)
    var preparedAddress: String? = null
    var youtubeAdHost: String? = null
    var youtubeAdScript: ScriptHandler? = null
    var siteExtensions = emptyList<com.shubh26000.dinobrowser.data.SiteExtension>()
    var handlers = emptyList<ScriptHandler>()
}

internal class WebTabs(
    private val context: Context,
    session: SavedSession?,
    private val getPreferences: () -> Preferences,
    private val onVisit: (String, String) -> Unit,
    private val onDownload: (WebTab, String, String?, String?) -> Unit,
    private val onPopupBlocked: () -> Unit,
    private val privateProfile: String? = null
) {
    val tabs = mutableStateListOf<WebTab>()
    val blockedRequests = MutableStateFlow(0)
    val permissionEvents = mutableStateListOf<String>()
    private val protected = PrivateProfiles.isProtected(privateProfile)
    private val report = if (privateProfile == null) context.getSharedPreferences("shield-counts", Context.MODE_PRIVATE) else null
    private var recorded = 0

    fun saveReport() {
        val store = report ?: return
        val total = blockedRequests.value
        val delta = total - recorded
        if (delta <= 0) return
        recorded = total
        val today = java.time.LocalDate.now()
        val key = today.toString()
        val edit = store.edit().putInt(key, store.getInt(key, 0) + delta)
        val oldest = today.minusDays(6).toString()
        for (entry in store.all.keys) if (entry < oldest || entry > key) edit.remove(entry)
        edit.apply()
    }

    fun week(): List<Int> {
        val today = java.time.LocalDate.now()
        return (6L downTo 0L).map { report?.getInt(today.minusDays(it).toString(), 0) ?: 0 }
    }

    fun clearReport() {
        recorded = blockedRequests.value
        report?.edit()?.clear()?.apply()
    }

    private fun recordMedia(request: PermissionRequest, granted: Boolean) {
        if (privateProfile != null) return
        val outcome = if (granted) "Allowed once" else "Blocked"
        permissionEvents.add(0, "${request.origin.host} · Media · $outcome")
        if (permissionEvents.size > 20) permissionEvents.removeAt(20)
    }

    private val closed = mutableStateListOf<SavedTab>()
    private val closedAt = mutableMapOf<String, Long>()
    val recentlyClosed: List<SavedTab> get() = closed

    fun clearClosed(from: Long, until: Long) {
        closed.removeAll { (closedAt[it.id] ?: 0L) in from..until }
        closedAt.keys.retainAll(closed.map { it.id }.toSet())
        canReopen = closed.isNotEmpty()
    }

    var canReopen by mutableStateOf(false)
        private set
    val canMute = WebViewFeature.isFeatureSupported(WebViewFeature.MUTE_AUDIO)
    var active by mutableStateOf(WebTab())
        private set
    var findMatches by mutableStateOf<Pair<Int, Int>?>(null)
        private set
    var fullscreen by mutableStateOf<View?>(null)
        private set
    var mediaRequest by mutableStateOf<SiteMediaRequest?>(null)
        private set
    private var disposed = false
    private val recentTabs = ArrayDeque<Long>()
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
        session?.tabs?.distinctBy { it.id }?.take(40)?.mapTo(tabs, ::fromSaved)
        if (tabs.isEmpty()) tabs.add(active)
        active = tabs.firstOrNull { it.id == session?.active } ?: tabs.first()
    }

    fun select(tab: WebTab) {
        if (disposed || tab !in tabs) return
        if (active != tab) {
            exitFullscreen()
            denyMedia()
            active.pull = 0f
        }
        clearFind()
        active = tab
        tab.lastUsed = System.currentTimeMillis()
        if (!tab.atHome && tab.error == null) ensureWeb(tab)
    }

    fun move(tab: WebTab, target: WebTab) {
        if (tab == target || tab.group != target.group || tab.pinned != target.pinned) return
        val index = tabs.indexOf(target)
        if (index < 0 || !tabs.remove(tab)) return
        tabs.add(index, tab)
    }

    fun captureThumbnail(tab: WebTab) {
        if (disposed || tab !== active || privateProfile != null || fullscreen != null) return
        val web = tab.web ?: return
        if (tab.atHome || tab.error != null || tab.progress != 100 || !web.isAttachedToWindow || web.width < 1 || web.height < 1) return
        val viewport = ThumbnailViewport(web.width, web.height, web.scrollX, web.scrollY)
        if (tab.thumbnail != null && tab.thumbnailViewport == viewport) return
        val scale = minOf(220f / web.width, 260f / web.height, 1f)
        val bitmap = Bitmap.createBitmap((web.width * scale).toInt().coerceAtLeast(1), (web.height * scale).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
        val canvas = android.graphics.Canvas(bitmap)
        canvas.scale(scale, scale)
        canvas.translate(-web.scrollX.toFloat(), -web.scrollY.toFloat())
        if (runCatching { web.draw(canvas) }.isSuccess) {
            tab.thumbnailViewport = viewport
            tab.thumbnail = bitmap
        } else {
            bitmap.recycle()
        }
    }

    fun newTab(url: String? = null): WebTab? {
        if (disposed || tabs.size >= 40) return null
        val now = android.os.SystemClock.uptimeMillis()
        while (recentTabs.isNotEmpty() && now - recentTabs.first() >= 3000) recentTabs.removeFirst()
        if (recentTabs.size >= 12) return null
        recentTabs.addLast(now)
        val tab = WebTab()
        if (getPreferences().openNextToCurrent) tabs.add(tabs.indexOf(active) + 1, tab) else tabs.add(tab)
        select(tab)
        url?.let(::open)
        return tab
    }

    fun close(tab: WebTab) {
        val index = tabs.indexOf(tab)
        if (index < 0 || disposed) return
        if (!tab.atHome && tab.url != null) {
            closed.add(0, toSaved(tab))
            closedAt[tab.id] = System.currentTimeMillis()
            canReopen = true
            if (closed.size > 10) closedAt.remove(closed.removeAt(closed.lastIndex).id)
        }
        tabs.removeAt(index)
        if (active == tab) select(tabs.getOrNull(index) ?: tabs.lastOrNull() ?: WebTab().also { tabs.add(it) })
        destroy(tab)
    }

    fun undoClose(expectedId: String? = null): Boolean {
        if (disposed || tabs.size >= 40) return false
        if (expectedId != null && closed.firstOrNull()?.id != expectedId) return false
        val first = closed.firstOrNull() ?: return false
        return restoreClosed(first.id)
    }

    fun restoreClosed(id: String): Boolean {
        if (disposed || tabs.size >= 40) return false
        val index = closed.indexOfFirst { it.id == id }
        if (index < 0) return false
        if (tabs.any { it.id == id }) return false
        val previous = closed.removeAt(index)
        closedAt.remove(id)
        canReopen = closed.isNotEmpty()
        fromSaved(previous).let {
            tabs.add(it)
            select(it)
        }
        return true
    }

    fun open(url: String) {
        if (disposed || !isWebAddress(url)) return
        val tab = active
        clearFind()
        if (tab.atHome) {
            destroy(tab)
            tab.saved = null
            tab.scroll = 0
        }
        tab.atHome = false
        val next = beginNavigation(tab, url)
        tab.url = next
        tab.error = null
        tab.progress = 0
        val web = tab.web ?: create(tab)
        web.loadUrl(next)
    }

    fun adjacent(offset: Int) {
        tabs.getOrNull(tabs.indexOf(active) + offset)?.let(::select)
    }

    fun closeOthers() {
        tabs.filter { it != active }.forEach(::close)
    }

    val canForgetSite: Boolean
        get() = privateProfile == null && WebViewFeature.isFeatureSupported(WebViewFeature.DELETE_BROWSING_DATA)

    @SuppressLint("RequiresFeature")
    suspend fun forgetSite(domain: String) {
        check(canForgetSite)
        fun matches(url: String?) = siteHost(url)?.let { it == domain || it.endsWith(".$domain") } == true
        // Don't wake a suspended page that is about to be forgotten.
        tabs.filter { matches(it.url) }.sortedBy { it == active }.forEach(::close)
        closed.removeAll { matches(it.url) }
        closedAt.keys.retainAll(closed.map { it.id }.toSet())
        canReopen = closed.isNotEmpty()
        suspendCancellableCoroutine { pending ->
            WebStorageCompat.deleteBrowsingDataForSite(WebStorage.getInstance(), domain) {
                if (pending.isActive) pending.resume(Unit)
            }
        }
    }

    fun home() {
        if (active.atHome || disposed) return
        exitFullscreen()
        denyMedia()
        clearFind()
        active.apply {
            atHome = true
            clearPreview()
            pull = 0f
            refreshing = false
            reloadAddress = null
            chromeHidden = false
            siteColorRequest++
            web?.evaluateJavascript("document.querySelectorAll('video,audio').forEach(media=>media.pause())", null)
            web?.onPause()
        }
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
            tab.web?.onResume()
            if (tab.error == null) ensureWeb(tab)
        } else {
            tab.web?.goForward()
        }
    }

    fun goTo(offset: Int) {
        if (active.atHome) active.web?.onResume()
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
                tab.refreshing = false
                tab.reloadAddress = null
                tab.progress = 100
            }
            else -> {
                // Keep the same document surface, tint and scroll anchor during a native reload.
                clearFind()
                val icon = tab.favicon
                val next = beginNavigation(tab, url)
                tab.progress = 0
                if (next == url && tab.web?.url == url) {
                    tab.favicon = icon
                    tab.refreshing = true
                    tab.reloadAddress = url
                    tab.web?.reload()
                } else {
                    tab.url = next
                    tab.web?.loadUrl(next)
                }
            }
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
        val tab = active
        tab.pageZoom = percent.coerceIn(50, 300)
        tab.web?.let { applyPageZoom(it, tab.pageZoom) }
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
        val callback = hideFullscreen
        hideFullscreen = null
        callback?.onCustomViewHidden()
    }

    fun denyMedia() {
        val request = mediaRequest ?: return
        mediaRequest = null
        recordMedia(request.request, false)
        request.request.deny()
    }

    fun answerMedia(candidate: SiteMediaRequest, permissions: (String) -> Boolean) {
        if (mediaRequest != candidate) return
        if (active != candidate.tab ||
            !getPreferences().askForMedia ||
            !matchesSecureOrigin(candidate.request.origin.toString(), active.web?.url)
        ) {
            denyMedia()
            return
        }
        val granted = candidate.permissions.filterValues(permissions).keys.toTypedArray()
        if (granted.isEmpty()) {
            denyMedia()
        } else {
            mediaRequest = null
            recordMedia(candidate.request, true)
            candidate.request.grant(granted)
        }
    }

    fun session(): SavedSession {
        val included = tabs.sortedWith(compareByDescending<WebTab> { it == active }.thenByDescending { it.pinned }.thenByDescending { it.lastUsed })
            .take(MAX_SAVED_TABS).toSet()
        return SavedSession(active.id, tabs.filter { it in included }.map(::toSaved))
    }

    fun ensureWeb(tab: WebTab) {
        if (disposed || tab !in tabs || tab.web != null || tab.atHome) return
        tab.url?.let { tab.url = beginNavigation(tab, it) }
        val web = create(tab)
        val restored = tab.saved?.let(web::restoreState) != null
        tab.saved = null
        if (!restored) tab.url?.let(web::loadUrl)
    }

    fun dispose() {
        if (disposed) return
        disposed = true
        saveReport()
        denyMedia()
        exitFullscreen()
        tabs.forEach(::destroy)
    }

    fun clearCache() {
        val existing = tabs.firstNotNullOfOrNull { it.web }
        if (existing != null) {
            existing.clearCache(true)
        } else {
            val temporary = WebView(context)
            try {
                temporary.clearCache(true)
            } finally {
                temporary.destroy()
            }
        }
    }

    fun refreshPreferences(p: Preferences) {
        tabs.forEach { tab ->
            updateSite(tab, tab.url, p)
            if (!p.recordConsole) tab.console.clear()
            tab.web?.let { updateCosmetics(tab, it, p) }
        }
    }

    private fun updateSite(tab: WebTab, url: String?, p: Preferences) {
        val rule = p.sites[siteHost(url)] ?: SitePreferences()
        tab.policy = ShieldPolicy.resolve(p, rule).copy(topSite = siteDomain(url))
        if (protected) tab.policy = tab.policy.copy(enabled = true, trackers = true, tracking = true, https = true, thirdParty = true, aggressive = true, allowed = emptySet())
        tab.pageZoom = rule.zoom ?: p.defaultZoom
        tab.desktop = rule.desktop ?: p.desktopByDefault
        tab.muted = rule.muted
        tab.web?.let { applySite(tab, it, p, url) }
    }

    private fun beginNavigation(tab: WebTab, url: String): String {
        if (tab == active) denyMedia()
        updateSite(tab, url, getPreferences())
        tab.siteColorRequest++
        tab.favicon = null
        tab.clearPreview()
        tab.refreshing = false
        tab.reloadAddress = null
        tab.console.clear()
        tab.chromeHidden = false
        tab.toolbarScrollDelta = 0
        val next = ShieldRules.navigate(url, tab.policy)
        val stats = MutableStateFlow(ShieldStats(removed = next.removed, upgraded = if (next.upgraded) 1 else 0))
        tab.shieldStats = stats
        tab.visit = stats
        tab.preparedAddress = next.url
        return next.url
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun applySite(tab: WebTab, web: WebView, p: Preferences, url: String?) {
        val extensions = if (privateProfile != null || tab.policy.blockScripts) emptyList() else p.extensions
        if (extensions != tab.siteExtensions) {
            tab.handlers.forEach { it.remove() }
            tab.handlers = extensions.mapNotNull { installExtension(web, it) }
            tab.siteExtensions = extensions
        }
        val adHost = ShieldRules.youtubeAdHost(siteHost(url), tab.policy).takeUnless { tab.policy.blockScripts }
        val filterChanged = adHost != tab.youtubeAdHost
        if (filterChanged) {
            if (tab.youtubeAdHost != null && siteHost(web.url) == tab.youtubeAdHost) {
                web.evaluateJavascript("window.__dinoYouTubeAdFilter?.()", null)
            }
            tab.youtubeAdScript?.remove()
            tab.youtubeAdScript = if (adHost != null && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
                WebViewCompat.addDocumentStartJavaScript(web, youtubeAdFilter, setOf("https://$adHost"))
            } else {
                null
            }
            tab.youtubeAdHost = adHost
        }
        web.settings.javaScriptEnabled = !tab.policy.blockScripts
        if (filterChanged && adHost != null && siteHost(web.url) == adHost) web.evaluateJavascript(youtubeAdFilter, null)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, !tab.policy.enabled || !tab.policy.thirdParty)
        web.settings.setSupportZoom(p.zoomEnabled)
        web.settings.safeBrowsingEnabled = p.safeBrowsing && privateProfile == null
        web.settings.cacheMode = if (p.persistCache) WebSettings.LOAD_DEFAULT else WebSettings.LOAD_NO_CACHE
        if (canMute) WebViewCompat.setAudioMuted(web, tab.muted)
        applyAgent(tab, web)
        applyPageZoom(web, tab.pageZoom)
    }

    private val youtubeAdFilter by lazy {
        context.assets.open("dino-youtube-ads.js").bufferedReader().use { it.readText() }
    }

    private fun applyYouTubeAdFilter(tab: WebTab, view: WebView, url: String) {
        if (tab.web === view && tab.url == url && view.url == url && tab.youtubeAdHost != null && siteHost(url) == tab.youtubeAdHost) {
            view.evaluateJavascript(youtubeAdFilter, null)
        }
    }

    private fun applyPageZoom(web: WebView, percent: Int) {
        // Keep the page's layout intact by scaling the viewport instead of individual fonts.
        // WebView's initial scale is in physical pixels, so compensate for display density.
        val scale = if (percent == 100) 0 else (web.resources.displayMetrics.density * percent).roundToInt()
        web.setInitialScale(scale)
    }

    private fun updateCosmetics(tab: WebTab, view: WebView, p: Preferences) {
        if (tab.policy.blockScripts) return
        view.evaluateJavascript(
            "(function(){let s=document.getElementById('dino-cosmetic-filters');" +
                if (p.cosmeticFiltering && tab.policy.enabled && tab.policy.trackers) {
                    "if(!s&&document.head){s=document.createElement('style');s.id='dino-cosmetic-filters';" +
                        "s.textContent='ins.adsbygoogle,[id^=google_ads_iframe_],[data-ad-client][data-ad-slot]{display:none!important}';document.head.append(s);}})()"
                } else {
                    "s?.remove();})()"
                },
            null
        )
    }

    private fun readSiteColor(tab: WebTab, view: WebView, url: String) {
        if (privateProfile != null || tab.web !== view || tab.url != url || tab.error != null) return
        if (tab.policy.blockScripts) {
            tab.siteColor = null
            return
        }
        val request = ++tab.siteColorRequest
        view.evaluateJavascript(readPageColorScript) { value ->
            if (tab.siteColorRequest == request &&
                tab.web === view &&
                tab.url == url &&
                view.url == url &&
                tab.error == null &&
                !tab.policy.blockScripts
            ) {
                val rgb = value?.takeIf { it.length == 9 && it.startsWith("\"#") && it.endsWith('"') }
                    ?.substring(2, 8)?.toIntOrNull(16)
                tab.siteColor = rgb?.or(0xff000000.toInt())
            }
        }
    }

    private fun toSaved(tab: WebTab): SavedTab = SavedTab(tab.id, tab.url.takeUnless { tab.atHome }, if (tab.atHome) "" else tab.title, tab.pinned, tab.lastUsed, tab.group)

    private fun fromSaved(tab: SavedTab): WebTab = WebTab(tab.id).apply {
        url = tab.url
        atHome = tab.url == null
        if (!atHome) title = tab.title
        pinned = tab.pinned
        group = tab.group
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
        privateProfile?.let { WebViewCompat.setProfile(web, it) }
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
            textZoom = 100
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(web.settings, false)
        }
        applySite(tab, web, getPreferences(), tab.url)
        if (LocalSafety.pageScript.isNotEmpty() && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(web, LocalSafety.pageScript, setOf("*"))
        }
        if (protected && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(web, PROTECTED_API_LIMITS, setOf("*"))
        }
        web.webViewClient = createClient(tab)
        web.webChromeClient = createChrome(tab, web)
        EqualizerEngine.install(context, web)
        installPageGestures(
            web,
            getPreferences,
            { tab == active && tab.web == web && !tab.atHome && tab.error == null && fullscreen == null },
            ::back,
            ::forward,
            { if (tab.progress == 100) reload() },
            { tab.pull = it }
        )
        val threshold = (context.resources.displayMetrics.density * 40).toInt().coerceAtLeast(1)
        web.setOnScrollChangeListener { _, _, y, _, previous ->
            val delta = y - previous
            if (tab.web == web && !tab.atHome && delta != 0) {
                tab.lastToolbarScroll = android.os.SystemClock.uptimeMillis()
                val accumulated = tab.toolbarScrollDelta
                tab.toolbarScrollDelta = if ((accumulated > 0) == (delta > 0)) accumulated + delta else delta
                val revealInlineToolbar = context.resources.configuration.usesInlineBrowserToolbar && !web.canScrollVertically(1)
                if (y < threshold || tab.toolbarScrollDelta < -threshold || revealInlineToolbar) {
                    tab.chromeHidden = false
                    tab.toolbarScrollDelta = 0
                } else if (tab.toolbarScrollDelta > threshold) {
                    tab.chromeHidden = true
                    tab.toolbarScrollDelta = 0
                }
            }
        }
        web.setFindListener { ordinal, total, finished ->
            if (tab == active && tab.web == web && finished) {
                findMatches = (if (total > 0) ordinal + 1 else 0) to total
            }
        }
        web.setDownloadListener { url, _, disposition, mime, _ ->
            if (!protected && tab.web == web) onDownload(tab, url, disposition, mime)
        }
        web.doOnAttach { it.requestBrowserFrameRate() }
        return web
    }

    private fun createClient(tab: WebTab) = object : WebViewClient() {
        private var redirects = 0
        private fun unsafe(url: String): Boolean {
            val host = siteHost(url) ?: return false
            if (protected && !url.startsWith("https://", ignoreCase = true)) return true
            return tab.policy.enabled && (LocalSafety.listed(host) || LocalSafety.misleading(url))
        }

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (!request.isForMainFrame) {
                val host = request.url.host?.lowercase() ?: return false
                val blocked = ShieldRules.blockResource(host, request.url.path.orEmpty(), "iframe", tab.policy)
                if (blocked) countBlocked(host)
                return blocked
            }
            val url = request.url.toString()
            if (!isWebAddress(url)) return true
            if (tab.web != view) return true
            val target = beginNavigation(tab, url)
            redirects = if (request.isRedirect) redirects + 1 else 0
            if (unsafe(target) || redirects > 12) {
                countBlocked(request.url.host.orEmpty())
                fail(tab, if (redirects > 12) "Dino stopped a redirect loop." else "Dino Shields stopped a potentially unsafe address. Check the domain.")
                return true
            }
            if (target == url) return false
            view.loadUrl(target)
            return true
        }

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): android.webkit.WebResourceResponse? {
            val host = request.url.host?.lowercase() ?: return null
            if (request.isForMainFrame &&
                unsafe(request.url.toString()) ||
                !request.isForMainFrame &&
                tab.policy.enabled &&
                LocalSafety.listed(host)
            ) {
                countBlocked(host)
                val body = "Dino Shields stopped a potentially unsafe address. Check the domain."
                return android.webkit.WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", mapOf("Cache-Control" to "no-store"), body.byteInputStream())
            }
            if (request.isForMainFrame) return null
            val destination = request.requestHeaders.entries.firstOrNull { it.key.equals("Sec-Fetch-Dest", true) }?.value
            if (!ShieldRules.blockResource(host, request.url.path.orEmpty(), destination, tab.policy)) return null
            countBlocked(host)
            return android.webkit.WebResourceResponse("text/plain", "UTF-8", java.io.ByteArrayInputStream(byteArrayOf()))
        }

        private fun countBlocked(host: String) {
            ShieldRules.blocked(host, tab.shieldStats)
            blockedRequests.update { it + 1 }
        }

        override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
            if (tab.web != view || !isWebAddress(url)) return
            if (tab.preparedAddress != url) beginNavigation(tab, url)
            if (unsafe(url)) {
                view.stopLoading()
                tab.url = url
                tab.preparedAddress = null
                fail(tab, "Dino Shields stopped a potentially unsafe address. Check the domain.")
                return
            }
            tab.preparedAddress = null
            tab.url = url
            tab.error = null
            tab.progress = 0
            if (tab.reloadAddress != url || favicon != null) tab.favicon = favicon
            refreshHistory(tab, view)
        }

        override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
            if (tab.web != view || !isWebAddress(url)) return
            if (tab.url != url) tab.clearPreview()
            val changed = tab.url != url && tab.progress == 100 && !isReload && privateProfile == null
            tab.url = url
            refreshHistory(tab, view)
            if (changed) {
                // Client-side routes can update their styles after changing the URL.
                val request = tab.siteColorRequest
                view.postDelayed({
                    if (request == tab.siteColorRequest) readSiteColor(tab, view, url)
                }, 180)
            }
        }

        override fun onPageCommitVisible(view: WebView, url: String) {
            if (tab.web !== view || tab.url != url) return
            applyYouTubeAdFilter(tab, view, url)
            readSiteColor(tab, view, url)
        }

        override fun onPageFinished(view: WebView, url: String) {
            redirects = 0
            if (tab.web != view || tab.url != url) return
            tab.refreshing = false
            tab.reloadAddress = null
            updateCosmetics(tab, view, getPreferences())
            applyYouTubeAdFilter(tab, view, url)
            tab.progress = 100
            refreshHistory(tab, view)
            if (tab.error == null) {
                tab.title = view.title?.takeIf(String::isNotBlank) ?: url
                onVisit(url, tab.title)
                readSiteColor(tab, view, url)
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

    private fun createChrome(tab: WebTab, owner: WebView) = object : WebChromeClient() {
        override fun onConsoleMessage(message: android.webkit.ConsoleMessage): Boolean {
            if (tab.web === owner && !tab.atHome && privateProfile == null && getPreferences().recordConsole) {
                if (tab.console.size == 30) tab.console.removeAt(0)
                tab.console.add(message.messageLevel().name + " · " + message.message().take(400))
            }
            return true
        }
        override fun onProgressChanged(view: WebView, progress: Int) {
            if (tab.web == view && tab.error == null) {
                tab.progress = progress
                if (progress == 100) tab.refreshing = false
            }
        }

        override fun onReceivedTitle(view: WebView, title: String) {
            if (tab.web == view && tab.error == null && title.isNotBlank()) tab.title = title
        }

        override fun onReceivedIcon(view: WebView, icon: Bitmap) {
            if (tab.web == view) tab.favicon = icon
        }

        override fun onPermissionRequest(request: PermissionRequest) {
            val allowed = mediaPermissions(request.resources)
            if (tab != active ||
                tab.atHome ||
                tab.web !== owner ||
                privateProfile != null ||
                !getPreferences().askForMedia ||
                allowed.isEmpty() ||
                !matchesSecureOrigin(request.origin.toString(), tab.web?.url) ||
                mediaRequest != null
            ) {
                recordMedia(request, false)
                request.deny()
                return
            }
            mediaRequest = SiteMediaRequest(tab, request, allowed)
        }

        override fun onPermissionRequestCanceled(request: PermissionRequest) {
            if (mediaRequest?.request == request) mediaRequest = null
        }

        override fun onCreateWindow(view: WebView, dialog: Boolean, userGesture: Boolean, message: Message): Boolean {
            if (tab.web != view || tab != active || tab.atHome || tab.error != null || !view.isShown || (!userGesture && getPreferences().blockPopups)) {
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
            if (tab == active && !tab.atHome && tab.web === owner && owner.isShown && fullscreen == null) {
                fullscreen = view
                hideFullscreen = callback
            } else {
                callback.onCustomViewHidden()
            }
        }

        override fun onHideCustomView() {
            if (tab == active && tab.web === owner) exitFullscreen()
        }
    }

    private fun fail(tab: WebTab, error: String) {
        tab.siteColorRequest++
        tab.siteColor = null
        tab.clearPreview()
        tab.refreshing = false
        tab.reloadAddress = null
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
        val userAgent = if (tab.desktop) {
            val version = Regex("Chrome/([0-9.]+)").find(original)?.groupValues?.get(1)
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" +
                (version ?: "110.0.0.0") + " Safari/537.36"
        } else {
            original
        }
        if (settings.userAgentString != userAgent) settings.userAgentString = userAgent
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = tab.desktop
    }

    private fun destroy(tab: WebTab) {
        if (mediaRequest?.tab == tab) denyMedia()
        tab.clearPreview()
        tab.pull = 0f
        tab.refreshing = false
        tab.reloadAddress = null
        tab.siteColorRequest++
        val web = tab.web ?: return
        tab.web = null
        if (active == tab) exitFullscreen()
        tab.youtubeAdScript?.remove()
        tab.youtubeAdScript = null
        tab.handlers.forEach { it.remove() }
        tab.handlers = emptyList()
        tab.siteExtensions = emptyList()
        tab.youtubeAdHost = null
        web.setOnScrollChangeListener(null)
        web.setOnTouchListener(null)
        web.setOnGenericMotionListener(null)
        web.setDownloadListener(null)
        web.setFindListener(null)
        web.webChromeClient = null
        (web.parent as? ViewGroup)?.removeView(web)
        web.destroy()
    }
}
