package com.shubh26000.dinobrowser.browser

import android.app.Activity
import android.app.DownloadManager
import android.app.role.RoleManager
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.activity.compose.PredictiveBackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEvent
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isAltPressed
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.shubh26000.dinobrowser.data.BrowserData
import com.shubh26000.dinobrowser.data.BrowserLayout
import com.shubh26000.dinobrowser.data.BrowserRepository
import com.shubh26000.dinobrowser.data.BrowserTheme
import com.shubh26000.dinobrowser.data.MotionMode
import com.shubh26000.dinobrowser.data.PanelTile
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.SearchEngine
import com.shubh26000.dinobrowser.data.SitePreferences
import com.shubh26000.dinobrowser.data.SoundOutput
import com.shubh26000.dinobrowser.data.ToolbarSlot
import com.shubh26000.dinobrowser.data.withSite
import com.shubh26000.dinobrowser.glass.GlassButton
import com.shubh26000.dinobrowser.glass.GlassDialog
import com.shubh26000.dinobrowser.glass.GlassEngine
import com.shubh26000.dinobrowser.glass.GlassSlider
import com.shubh26000.dinobrowser.glass.GlassSnackbar
import com.shubh26000.dinobrowser.glass.GlassSurface
import com.shubh26000.dinobrowser.glass.GlassTier
import com.shubh26000.dinobrowser.glass.GlassTokens
import com.shubh26000.dinobrowser.glass.GlassVariant
import com.shubh26000.dinobrowser.glass.LocalGlassQuality
import com.shubh26000.dinobrowser.glass.ScrollEdgeEffect
import com.shubh26000.dinobrowser.glass.rememberGlassQuality
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.DinoIconButton
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.DinoMotion
import com.shubh26000.dinobrowser.ui.Glyph
import com.shubh26000.dinobrowser.ui.LocalDinoMotion
import com.shubh26000.dinobrowser.ui.LocalDinoPalette
import com.shubh26000.dinobrowser.ui.revealDinoContent
import kotlin.coroutines.resume
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine

@Composable
fun BrowserScreen(data: BrowserData, library: BrowserRepository?, externalUrl: String?, consumeExternal: () -> Unit, quit: () -> Unit, openPrivate: (() -> Unit)? = null, privateProfile: String? = null, advanced: BrowserAdvancedActions = BrowserAdvancedActions()) {
    val context = LocalContext.current
    val providerVersion = remember { WebStartup.providerVersion(context) }
    if (providerVersion < 110) {
        var missingStore by remember { mutableStateOf(false) }
        PageMessage("Update Android System WebView", "Dino requires WebView 110 or newer.", "Open Play Store") {
            val uri = Uri.parse("market://details?id=com.google.android.webview")
            missingStore = runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, uri)) }.isFailure
        }
        if (missingStore) {
            AlertDialog(
                onDismissRequest = { missingStore = false },
                title = { Text("Play Store unavailable") },
                text = { Text("Update Android System WebView or Chrome using your device’s app store.") },
                confirmButton = { TextButton(onClick = { missingStore = false }) { Text("Done") } }
            )
        }
        return
    }
    var prepared by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        LocalSafety.prepare(context)
        if (privateProfile == null) WebStartup.prepare(data.preferences)
        prepared = true
    }
    if (prepared) {
        RunningBrowser(data, library, externalUrl, consumeExternal, quit, openPrivate, privateProfile, advanced)
    } else {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
    }
}

@Composable
private fun RunningBrowser(
    initialData: BrowserData,
    library: BrowserRepository?,
    externalUrl: String?,
    consumeExternal: () -> Unit,
    quit: () -> Unit,
    openPrivate: (() -> Unit)?,
    privateProfile: String?,
    advanced: BrowserAdvancedActions
) {
    val privateMode = privateProfile != null
    var temporaryPrefs by remember { mutableStateOf(initialData.preferences) }
    val data = if (privateMode) initialData.copy(preferences = temporaryPrefs) else initialData
    val context = LocalContext.current
    val activity = context as? Activity
    val preferences = data.preferences
    val glassQuality = rememberGlassQuality(activity, preferences.glassIntensity, preferences.reduceGlass, privateMode, preferences.motion == MotionMode.System)
    PreferBrowserRefreshRate(activity)
    if (!privateMode && library != null) {
        LaunchedEffect(library) {
            try {
                library.runSync()
            } finally {
                library.stopSync()
            }
        }
    }

    CompositionLocalProvider(LocalGlassQuality provides glassQuality, LocalDinoMotion provides DinoMotion.effective(preferences.motion)) {
        BrowserWindow(data, library, externalUrl, consumeExternal, quit, openPrivate, privateProfile, advanced) { change ->
            temporaryPrefs = change(temporaryPrefs)
        }
    }
}

@Composable
private fun BrowserWindow(
    data: BrowserData,
    library: BrowserRepository?,
    externalUrl: String?,
    consumeExternal: () -> Unit,
    quit: () -> Unit,
    openPrivate: (() -> Unit)?,
    privateProfile: String?,
    advanced: BrowserAdvancedActions,
    changeTemporaryPreferences: ((Preferences) -> Preferences) -> Unit
) {
    val privateMode = privateProfile != null
    val strings = androidx.compose.ui.platform.LocalResources.current
    val context = LocalContext.current
    val activity = context as? Activity
    val preferences = data.preferences
    val glassQuality = LocalGlassQuality.current
    val actions = remember { PageActions(context) }
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    var closePrompt by remember { mutableStateOf<Job?>(null) }
    val latestData by rememberUpdatedState(data)
    val keyboard = LocalSoftwareKeyboardController.current
    val focus = remember { FocusRequester() }
    var page by rememberSaveable { mutableStateOf(BrowserPage.Browser) }
    // WebTabs always has an active tab. While the board is empty its Home tab is a spare.
    var spareHomeId by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(page) { if (page != BrowserPage.Tabs) spareHomeId = null }
    var editing by remember { mutableStateOf(false) }
    val address = rememberTextFieldState()
    var overlay by rememberSaveable { mutableStateOf<BrowserOverlay?>(null) }
    var groupFromMenu by rememberSaveable { mutableStateOf<String?>(null) }
    var detent by rememberSaveable { mutableStateOf(Detent.Half) }
    var targetSetting by rememberSaveable { mutableStateOf<String?>(null) }
    var confirmCloseOthers by remember { mutableStateOf(false) }
    var confirmReset by remember { mutableStateOf(false) }
    var pendingDownload by remember { mutableStateOf<BrowserDownload?>(null) }
    var authenticatedDownload by remember { mutableStateOf<BrowserDownload?>(null) }
    val menuFocus = remember { FocusRequester() }
    var menuAnchor by remember { mutableStateOf<Rect?>(null) }
    var tabsAnchor by remember { mutableStateOf<Rect?>(null) }
    var newTabAnchor by remember { mutableStateOf<Rect?>(null) }
    var browserBounds by remember { mutableStateOf<Rect?>(null) }
    var boardBounds by remember { mutableStateOf<Rect?>(null) }
    var cardBounds by remember { mutableStateOf<Rect?>(null) }
    var morph by remember { mutableStateOf<TabMorph?>(null) }
    var rootPosition by remember { mutableStateOf(Offset.Zero) }
    var restoreMenuFocus by remember { mutableStateOf(false) }
    var findQuery by remember { mutableStateOf<String?>(null) }
    var zoom by remember { mutableStateOf(false) }
    var folder by remember { mutableStateOf<String?>(null) }
    var showHistoryOffsets by remember { mutableStateOf<List<Pair<Int, String>>?>(null) }
    var source by remember { mutableStateOf<String?>(null) }
    var archiveTab by remember { mutableStateOf<String?>(null) }
    var forgetDomains by remember { mutableStateOf<List<String>>(emptyList()) }

    fun notice(message: String) {
        scope.launch { snackbar.showSnackbar(message) }
    }
    fun launchAction(block: suspend () -> Unit) {
        scope.launch {
            try {
                block()
            } catch (canceled: CancellationException) {
                throw canceled
            } catch (error: Exception) {
                snackbar.showSnackbar(error.message ?: "Dino couldn’t finish that action.")
            }
        }
    }
    fun updatePreferences(change: (Preferences) -> Preferences) {
        if (library == null) {
            changeTemporaryPreferences(change)
        } else {
            launchAction { library.changePreferences(change) }
        }
    }
    val downloadPicker = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val target = result.data?.data.takeIf { result.resultCode == Activity.RESULT_OK }
        val transfer = authenticatedDownload
        authenticatedDownload = null
        if (target != null && transfer != null) {
            launchAction {
                actions.saveAuthenticated(transfer, target)
                notice("Download saved")
            }
        }
    }
    fun beginDownload(transfer: BrowserDownload) {
        if (transfer.privateHeaders != null) {
            if (authenticatedDownload != null) return
            authenticatedDownload = transfer
            val name = transfer.name
            val inferredMime = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase())
            val type = transfer.mime?.substringBefore(';')?.takeIf { it.contains('/') && it != "application/octet-stream" }
                ?: inferredMime ?: "application/octet-stream"
            downloadPicker.launch(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name))
        } else if (latestData.preferences.managedDownloads && library != null && !privateMode) {
            launchAction {
                ManagedDownloads.enqueue(context, library, transfer.url, transfer.name)
                notice("Download started. Manage it in Downloads.")
            }
        } else {
            launchAction {
                actions.startDownload(transfer.url, transfer.disposition, transfer.mime, latestData.preferences.showDownloadNotifications)
                notice("Download started")
            }
        }
    }

    val tabs = remember {
        WebTabs(
            context,
            data.session,
            { latestData.preferences },
            onVisit = { url, title -> launchAction { library?.addVisit(url, title) } },
            onDownload = { source, url, disposition, mime ->
                if (privateMode) {
                    notice(strings.getString(R.string.private_downloads))
                } else {
                    val web = source.web
                    val signedIn = if (sameDownloadOrigin(web?.url, url)) {
                        android.webkit.CookieManager.getInstance().getCookie(url)?.takeIf(String::isNotBlank)?.let {
                            DownloadHeaders(it, web?.settings?.userAgentString)
                        }
                    } else {
                        null
                    }
                    val transfer = BrowserDownload(url, disposition, mime, signedIn)
                    if (pendingDownload == null) {
                        if (latestData.preferences.askDownloads || riskyFile(transfer.name, mime)) {
                            pendingDownload = transfer
                        } else {
                            beginDownload(transfer)
                        }
                    }
                }
            },
            onPopupBlocked = { notice("Dino blocked an unrequested popup") },
            privateProfile = privateProfile
        )
    }
    LaunchedEffect(tabs) {
        tabs.blockedRequests.collect {
            delay(1500)
            tabs.saveReport()
        }
    }
    val tab = tabs.active
    val deckStorage = remember(tabs) {
        if (privateMode) null else context.getSharedPreferences("landscape-order", android.content.Context.MODE_PRIVATE)
    }
    val photos = remember(tabs) {
        val order = deckStorage?.getString("queue", null)?.split(",")?.mapNotNull { it.toIntOrNull() }.orEmpty()
        HomePhotos(landscapeCredits.keys.toList(), order)
    }
    val tabIds = remember(tabs) { androidx.compose.runtime.derivedStateOf { tabs.tabs.map { it.id } } }
    val tabPhotos = remember(photos, tabIds.value) { photos.sync(tabIds.value) }
    LaunchedEffect(tabPhotos, deckStorage) {
        deckStorage?.edit()?.putString("queue", photos.order().joinToString(","))?.apply()
    }
    val homePhoto = tabPhotos.getValue(tab.id)
    if (!privateMode && tab.atHome && page == BrowserPage.Browser && !editing && overlay == null) {
        LaunchedEffect(homePhoto) {
            // Decode only the current card after the Home animation has settled.
            delay(500)
            prepareTabPhoto(context, homePhoto)
        }
    }
    val detectedOutput = currentSoundOutput()
    MediaLifecycle(tabs, activity, data.preferences.soundBackground && !privateMode)
    if (!privateMode) AndroidMediaControls(activity, tab, data.preferences.mediaNotification && !tab.atHome)
    val pageUrl = tab.url.takeUnless { tab.atHome }
    val bookmark = pageUrl?.let { url -> data.bookmarks.any { it.url == url } } == true
    val downloads by produceState(emptyList<Download>()) {
        while (!privateMode) {
            value = try {
                actions.downloads()
            } catch (canceled: CancellationException) {
                throw canceled
            } catch (_: Exception) {
                emptyList()
            }
            delay(1500)
        }
    }
    val archivePicker = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("multipart/related")) { uri ->
        val tabId = archiveTab
        archiveTab = null
        if (uri != null) {
            launchAction {
                val web = tabs.tabs.firstOrNull { it.id == tabId }?.web ?: error("Reopen the page and try saving again.")
                actions.saveArchive(web, uri)
                notice("Page saved")
            }
        }
    }

    fun doneEditing() {
        editing = false
        keyboard?.hide()
    }
    fun showBrowser() {
        doneEditing()
        overlay = null
        morph = null
        page = BrowserPage.Browser
    }
    fun open(url: String) {
        showBrowser()
        tabs.open(url)
    }
    fun settings(path: String? = null) {
        if (page == BrowserPage.Settings && path == null && overlay == null) return
        morph = null
        doneEditing()
        overlay = null
        targetSetting = path
        page = BrowserPage.Settings
    }
    fun openPanel() {
        if (!editing) {
            detent = Detent.Half
            overlay = BrowserOverlay.Panel
        }
    }
    fun closePanel() {
        overlay = null
        restoreMenuFocus = page == BrowserPage.Browser && !editing
    }
    fun edit() {
        page = BrowserPage.Browser
        val url = pageUrl.orEmpty()
        address.edit {
            replace(0, length, url)
            selection = TextRange(0, url.length)
        }
        editing = true
    }
    fun submit(input: String) {
        if (localScope(input) != null) {
            notice("Choose a result from this device")
            return
        }
        when (val target = Navigation.resolve(input, data.preferences.engine)) {
            is Destination.Web -> open(target.url)
            is Destination.Internal -> {
                doneEditing()
                if (!privateMode || target.page !in setOf(BrowserPage.History, BrowserPage.Bookmarks, BrowserPage.Downloads)) page = target.page
            }
            is Destination.SettingLink -> settings(target.path)
            Destination.Home -> {
                doneEditing()
                page = BrowserPage.Browser
                tabs.home()
            }
            Destination.Blocked -> notice("Dino can open web addresses and supported dino:// pages.")
        }
    }
    fun setBookmark() {
        if (library != null) pageUrl?.let { url -> launchAction { library.toggleBookmark(url, tab.title) } }
    }
    fun newTabFrom(origin: Rect?) {
        doneEditing()
        val reuse = page == BrowserPage.Tabs && spareHomeId == tabs.active.id && tabs.tabs.size == 1
        if (!reuse && tabs.newTab() == null) {
            notice("Close a tab before opening another")
        } else {
            morph = if (glassQuality.motion) origin?.let { TabMorph(it) } else null
            page = BrowserPage.Browser
        }
    }
    fun newTab() = newTabFrom(newTabAnchor.takeUnless { page == BrowserPage.Tabs })
    fun viewTabs() {
        if (page == BrowserPage.Tabs) return
        doneEditing()
        val origin = browserBounds?.takeUnless { tab.atHome || tab.error != null || privateMode } ?: tabsAnchor
        cardBounds = null
        boardBounds = null
        morph = if (glassQuality.motion) origin?.let { TabMorph(it, tab.visibleThumbnail, opensBoard = true) } else null
        page = BrowserPage.Tabs
    }
    fun returnFromTabs(target: WebTab, origin: Rect?) {
        if (target !in tabs.tabs || page != BrowserPage.Tabs) return
        val bounds = origin ?: cardBounds ?: boardBounds
        morph = if (glassQuality.motion) bounds?.let { TabMorph(it, target.visibleThumbnail) } else null
        tabs.select(target)
        page = BrowserPage.Browser
    }
    fun closeTab(target: WebTab) {
        if (target !in tabs.tabs) return
        if (privateMode && tabs.tabs.size == 1) {
            quit()
            return
        }
        morph = null
        val lastOnBoard = page == BrowserPage.Tabs && tabs.tabs.size == 1
        val home = target.atHome
        val undoable = if (home) page == BrowserPage.Tabs else target.url != null
        val title = if (home) "New tab" else target.title.trim().take(40).ifBlank { "tab" }
        val pinned = target.pinned
        val group = target.group
        tabs.close(target)
        if (lastOnBoard) {
            spareHomeId = tabs.active.id
            cardBounds = null
        }
        if (undoable) {
            val closedId = target.id
            // Undo always applies to the newest entry. Don't queue one suspended job per tab.
            closePrompt?.cancel()
            closePrompt = scope.launch {
                if (snackbar.showSnackbar("Closed $title", actionLabel = "Undo", duration = SnackbarDuration.Long) == SnackbarResult.ActionPerformed) {
                    val spare = tabs.active.takeIf { it.id == spareHomeId && it.atHome && tabs.tabs.size == 1 && page == BrowserPage.Tabs }
                    if (home) {
                        // A Home card has no saved URL and must never consume a previous page's Undo.
                        (spare ?: tabs.newTab())?.let {
                            it.group = group
                            it.pinned = pinned
                            spareHomeId = null
                        }
                    } else if (tabs.undoClose(closedId) && spare != null) {
                        tabs.close(spare)
                        spareHomeId = null
                    }
                }
            }
        }
    }
    fun dismissBack(): Boolean = when {
        source != null -> {
            source = null
            true
        }
        editing -> {
            doneEditing()
            true
        }
        findQuery != null -> {
            findQuery = null
            tabs.clearFind()
            true
        }
        page == BrowserPage.Tabs -> {
            returnFromTabs(tab, cardBounds)
            true
        }
        page != BrowserPage.Browser -> {
            page = BrowserPage.Browser
            true
        }
        else -> tabs.back()
    }
    fun exitBrowser() {
        launchAction {
            if (!privateMode && !latestData.preferences.keepSiteData) WebStartup.clearSiteData()
            quit()
        }
    }
    fun historyOffsets(back: Boolean) {
        val list = tab.web?.copyBackForwardList() ?: return
        val current = list.currentIndex
        val indices = if (back) current - 1 downTo 0 else (current + 1) until list.size
        showHistoryOffsets = indices.take(30).map { index ->
            val entry = list.getItemAtIndex(index)
            (index - current) to (entry.title ?: entry.url)
        }
    }

    val sweep = remember(tab.id) { PageSweep() }
    PredictiveBackHandler(
        enabled = editing ||
            findQuery != null ||
            page != BrowserPage.Browser ||
            !tab.atHome ||
            tabs.fullscreen != null ||
            tabs.tabs.size > 1 ||
            source != null
    ) { events ->
        val animate = glassQuality.motion &&
            !editing &&
            page == BrowserPage.Browser &&
            !tab.atHome &&
            overlay == null &&
            tabs.fullscreen == null &&
            findQuery == null &&
            source == null
        val initialUrl = tab.url
        try {
            events.collect { event ->
                if (animate) sweep.follow(event.progress, event.touchY, event.swipeEdge == 0)
            }
            if (tabs.active === tab && tab.url == initialUrl && !dismissBack() && tabs.tabs.size > 1) closeTab(tab)
        } finally {
            if (animate) sweep.settle(scope) else sweep.release()
        }
    }
    DisposableEffect(tabs) { onDispose { tabs.dispose() } }
    LaunchedEffect(tab, tab.atHome) { if (!tab.atHome && tab.error == null) tabs.ensureWeb(tab) }
    LaunchedEffect(editing) {
        if (editing) {
            focus.requestFocus()
            keyboard?.show()
        }
    }
    LaunchedEffect(externalUrl) {
        externalUrl?.let {
            if (latestData.preferences.externalNewTab && !tabs.active.atHome) {
                if (tabs.newTab(it) != null) showBrowser() else notice("Close a tab before opening another")
            } else {
                open(it)
            }
            consumeExternal()
        }
    }
    LaunchedEffect(data.preferences) { tabs.refreshPreferences(data.preferences) }
    LaunchedEffect(restoreMenuFocus) {
        if (restoreMenuFocus) {
            runCatching { menuFocus.requestFocus() }
            restoreMenuFocus = false
        }
    }
    LaunchedEffect(tabs, data.preferences.restoreTabs) {
        try {
            snapshotFlow(tabs::session).collect { session -> library?.saveSession(session) }
        } catch (canceled: CancellationException) {
            throw canceled
        } catch (_: Exception) {
            notice("Dino couldn’t save the tab session")
        }
    }

    val fullscreen = tabs.fullscreen
    if (fullscreen != null) {
        DisposableEffect(activity) {
            val window = activity?.window
            val controller = window?.let { WindowCompat.getInsetsController(it, it.decorView) }
            controller?.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller?.hide(WindowInsetsCompat.Type.systemBars())
            onDispose { controller?.show(WindowInsetsCompat.Type.systemBars()) }
        }
        CompositionLocalProvider(LocalGlassQuality provides glassQuality) {
            FullscreenVideo(activity, !privateMode && data.preferences.pictureInPicture, tabs::exitFullscreen) {
                HostedView(fullscreen, Modifier.fillMaxSize().background(Color.Black))
            }
        }
        return
    }
    val palette = LocalDinoPalette.current
    val readyToCapture = !privateMode &&
        page == BrowserPage.Browser &&
        overlay == null &&
        !editing &&
        morph == null &&
        !tab.atHome &&
        tab.progress == 100 &&
        tabs.fullscreen == null &&
        tab.error == null
    LaunchedEffect(tab, tab.web, tab.url, readyToCapture) {
        if (!readyToCapture) return@LaunchedEffect
        snapshotFlow { tab.lastToolbarScroll }.collectLatest {
            // Refresh the cached tab card while the page is idle instead of drawing during a tab animation.
            delay(550)
            if (tabs.active === tab) tabs.captureThumbnail(tab)
        }
    }
    val uiConfiguration = LocalConfiguration.current
    val inlineToolbar = uiConfiguration.usesInlineBrowserToolbar
    val shouldCollapse = preferences.hideToolbars && tab.chromeHidden && !tab.atHome && !editing && overlay == null
    val collapsed = shouldCollapse
    val compactLayout = !inlineToolbar && preferences.layout == BrowserLayout.Compact
    val wallpaperDock = tab.atHome && !privateMode && !inlineToolbar && preferences.layout == BrowserLayout.Classic
    val classicFloatingDock = !inlineToolbar && !wallpaperDock && preferences.layout == BrowserLayout.Classic && !editing
    val floatingBottomControls = !inlineToolbar && preferences.layout != BrowserLayout.Classic && pageUrl != null && tab.error == null
    val density = LocalDensity.current
    val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    val dockArea = with(density) {
        WebDockArea(
            browserDockHeight.roundToPx(),
            browserDockInset.roundToPx(),
            floatingDockGap.roundToPx(),
            rtl
        )
    }
    val canSampleWeb = !privateMode &&
        glassQuality.tier != GlassTier.Solid &&
        page == BrowserPage.Browser &&
        !editing &&
        pageUrl != null &&
        tab.progress == 100 &&
        tabs.fullscreen == null &&
        tab.error == null
    // A full-width dock can follow the page's tint without forcing a WebView software draw after each load.
    val sampleDock = shouldCollapse && !compactLayout && (classicFloatingDock || floatingBottomControls)
    val dockBackdrop = rememberWebGlass(tab, canSampleWeb && sampleDock, dockArea)
    val modalBackdrop = rememberWebGlass(
        tab,
        canSampleWeb && (overlay == BrowserOverlay.Panel || overlay == BrowserOverlay.Shields || overlay == BrowserOverlay.Sound)
    )
    val matchColors = !privateMode && preferences.matchSiteColors && preferences.theme != BrowserTheme.HighContrast
    // Keep the tiny tint sample across a round trip to the tab tray.
    val wallpaper = homePhoto.takeIf { (page == BrowserPage.Browser || page == BrowserPage.Tabs) && tab.atHome && !privateMode }
    val wallpaperBackdrop = rememberWallpaperGlass(
        wallpaper.takeIf {
            matchColors || (overlay == BrowserOverlay.Panel || overlay == BrowserOverlay.Start) && glassQuality.tier != GlassTier.Solid
        }
    )
    val snackbarClearance = when {
        floatingBottomControls && !compactLayout && !editing -> browserDockHeight + DinoMetrics.addressHeight + floatingDockGap * 2
        floatingBottomControls || classicFloatingDock -> browserDockHeight + floatingDockGap * 2
        wallpaperDock -> browserDockHeight + browserDockGap * 2
        else -> 0.dp
    }
    val motionMode = LocalDinoMotion.current
    val fadeDuration = DinoMotion.duration(motionMode, 135)
    val showChrome = if (fadeDuration > 0) fadeIn(tween(fadeDuration, easing = DinoMotion.enter)) else EnterTransition.None
    val hideChrome = if (fadeDuration > 0) fadeOut(tween(fadeDuration, easing = DinoMotion.exit)) else ExitTransition.None
    val host = siteHost(pageUrl)
    val site = preferences.sites[host] ?: SitePreferences()
    val policy = ShieldPolicy.resolve(preferences, site)
    val themeTarget = when {
        !matchColors || (page != BrowserPage.Browser && page != BrowserPage.Tabs) -> null
        tab.atHome -> wallpaperBackdrop?.tone
        tab.error == null && !policy.blockScripts -> tab.siteColor?.let { Color(it) }
        else -> null
    }
    val chrome by animateColorAsState(
        browserChromeTint(palette, themeTarget),
        tween(DinoMotion.duration(motionMode, 420, 120), easing = DinoMotion.standard),
        label = "browser surface tint"
    )

    fun expandControls() {
        tab.chromeHidden = false
        tab.toolbarScrollDelta = 0
    }
    val toolbar: @Composable (Boolean) -> Unit = { compact ->
        Column {
            Box(Modifier.testTag("browser-address-surface")) {
                AddressBar(
                    pageUrl, tab.title, tab.progress, editing, address, focus, ::edit,
                    { submit(address.text.toString()) }, ::doneEditing, tabs::reload, preferences.fullAddress,
                    searchEngine = preferences.engine,
                    selectSearchEngine = { engine -> updatePreferences { it.copy(engine = engine) } },
                    favicon = tab.favicon.takeIf { !privateMode && !tab.atHome && tab.error == null },
                    switchPosition = {
                        updatePreferences { it.withLayout(if (it.layout == BrowserLayout.Classic) BrowserLayout.Bottom else BrowserLayout.Classic) }
                    },
                    shields = if (pageUrl != null) ({ overlay = BrowserOverlay.Shields }) else null,
                    condensed = compact || (collapsed && preferences.layout != BrowserLayout.Classic),
                    collapsed = collapsed && preferences.layout != BrowserLayout.Classic,
                    count = if (compact && !editing) tabs.tabs.size else null,
                    viewTabs = ::viewTabs,
                    expand = ::expandControls
                )
                PageLoadLine(
                    tab.id,
                    tab.progress,
                    !editing && !tab.atHome && tab.progress < 100,
                    Modifier.align(Alignment.BottomCenter).padding(bottom = 2.dp)
                )
            }
            if (editing) {
                val raw = address.text.toString().trim()
                val local = localScope(raw)
                val query = local?.second ?: raw
                val kind = local?.first
                val suggestions = if (local == null && (!preferences.suggestions || query.isEmpty())) {
                    emptyList()
                } else {
                    val matches = sequence {
                        if (kind == null || kind == "tabs") {
                            for (other in tabs.tabs) {
                                val url = other.url ?: continue
                                if (!other.atHome && (other.title.contains(query, true) || url.contains(query, true))) {
                                    yield(Triple(other.title, url, other))
                                }
                            }
                        }
                        if (!privateMode && (kind == null || kind == "bookmarks")) {
                            for (entry in data.bookmarks) {
                                if (entry.title.contains(query, true) || entry.url.contains(query, true)) yield(Triple(entry.title, entry.url, null))
                            }
                        }
                        if (!privateMode && (kind == null || kind == "history")) {
                            for (entry in data.history.asSequence().take(if (kind == null) 60 else data.history.size)) {
                                if (entry.title.contains(query, true) || entry.url.contains(query, true)) yield(Triple(entry.title, entry.url, null))
                            }
                        }
                    }
                    matches.distinctBy { it.second }.take(if (kind == null) 5 else 30).toList()
                }
                Column(Modifier.fillMaxWidth().heightIn(max = 240.dp).verticalScroll(rememberScrollState())) {
                    if (local != null) {
                        Text(if (suggestions.isEmpty()) "No matching $kind" else "Search $kind on this device", Modifier.padding(12.dp))
                    } else if (address.text.isNotBlank()) {
                        TextButton(onClick = { submit(address.text.toString()) }) {
                            Text("Go or search with " + data.preferences.engine.label)
                        }
                    }
                    suggestions.forEach { (title, url, existing) ->
                        DropdownMenuItem(
                            text = { Text(title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                            onClick = {
                                if (existing == null) {
                                    open(url)
                                } else {
                                    doneEditing()
                                    tabs.select(existing)
                                }
                            }
                        )
                    }
                }
            }
        }
    }

    val transientSound = remember { androidx.compose.runtime.mutableStateMapOf<String, SitePreferences>() }
    val siteSound = if (preferences.rememberEqualizer) {
        site
    } else {
        transientSound[host]?.let { site.copy(equalizer = it.equalizer, bands = it.bands) } ?: site.copy(equalizer = false)
    }
    val selectedOutput = preferences.soundOutput.takeUnless { it == SoundOutput.Auto } ?: detectedOutput
    val comparison = remember(tab.id, host) { mutableStateOf(false) }
    val compare by comparison
    var previewBands by remember(tab.id, host) { mutableStateOf<List<Int>?>(null) }
    val selectedBands = previewBands ?: siteSound.bands
    val effectiveBands = if (preferences.soundUseRoute) {
        val profile = outputCurve(selectedOutput)
        selectedBands.zip(profile) { band, adjustment -> (band + adjustment).coerceIn(-12, 12) }
    } else {
        selectedBands
    }
    val sound = siteSound.copy(bands = effectiveBands)
    val soundAvailable = tabs.canMute || EqualizerEngine.supported
    val readyForSound = tab.progress == 100 && tab.error == null
    fun changeComparison(enabled: Boolean) {
        if (compare == enabled) return
        comparison.value = enabled
        // The Sound dialog can receive input before the host gets another frame.
        if (pageUrl != null && tab.error == null) {
            tab.web?.let { EqualizerEngine.configure(it, sound, preferences, enabled) }
        }
    }
    LaunchedEffect(
        tab.web,
        pageUrl,
        readyForSound,
        sound,
        preferences.soundEnabled,
        preferences.soundLimiter,
        preferences.soundCrossfeed,
        preferences.stereoWidth,
        preferences.soundPreamp
    ) {
        if (pageUrl != null && readyForSound) {
            tab.web?.let {
                EqualizerEngine.configure(it, sound, preferences, compare)
            }
        }
    }
    LaunchedEffect(overlay) {
        if (overlay != BrowserOverlay.Sound) {
            changeComparison(false)
            previewBands = null
        }
    }
    val hasSite = host != null
    val canUsePage = pageUrl != null && tab.web != null
    val activeDownload = downloads.any { item ->
        item.status == DownloadManager.STATUS_RUNNING || item.status == DownloadManager.STATUS_PENDING
    }
    val roleManager = if (Build.VERSION.SDK_INT >= 29) context.getSystemService(RoleManager::class.java) else null
    var alreadyDefault by remember { mutableStateOf(Build.VERSION.SDK_INT >= 29 && roleManager?.isRoleHeld(RoleManager.ROLE_BROWSER) == true) }
    val roleRequest = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        if (Build.VERSION.SDK_INT >= 29) alreadyDefault = roleManager?.isRoleHeld(RoleManager.ROLE_BROWSER) == true
    }
    val roleAvailable = remember(roleManager, privateMode) {
        !privateMode && Build.VERSION.SDK_INT >= 29 && roleManager?.isRoleAvailable(RoleManager.ROLE_BROWSER) == true
    }
    val useDefault: (() -> Unit)? = if (roleAvailable &&
        Build.VERSION.SDK_INT >= 29 &&
        roleManager != null &&
        !alreadyDefault
    ) {
        { roleRequest.launch(roleManager.createRequestRoleIntent(RoleManager.ROLE_BROWSER)) }
    } else {
        null
    }
    fun changeSite(editSite: (SitePreferences) -> SitePreferences) {
        host?.let { current -> updatePreferences { it.withSite(current, editSite) } }
    }
    fun changeSound(change: (SitePreferences) -> SitePreferences) {
        val name = host ?: return
        if (preferences.rememberEqualizer) {
            changeSite(change)
        } else {
            val next = change(sound)
            transientSound[name] = next
            if (next.muted != site.muted) changeSite { it.copy(muted = next.muted) }
        }
        previewBands = null
    }
    fun closeThen(action: () -> Unit) = {
        overlay = null
        action()
    }
    fun navigatePage(target: BrowserPage) {
        if (privateMode && target in setOf(BrowserPage.Bookmarks, BrowserPage.Downloads)) return
        overlay = null
        if (target == BrowserPage.Tabs) {
            viewTabs()
            return
        }
        morph = null
        page = target
    }
    fun requestDesktop() {
        if (hasSite) {
            changeSite { it.copy(desktop = !tab.desktop) }
        }
    }
    fun changeZoom(next: Int) {
        if (hasSite) {
            val value = next.coerceIn(50, 300)
            tabs.zoom(value)
            changeSite { it.copy(zoom = value.takeUnless { it == preferences.defaultZoom }) }
        }
    }
    fun pageShare() {
        pageUrl?.let { url ->
            val shared = ShieldRules.navigate(url, policy.copy(https = false)).url
            launchAction { actions.share(shared) }
        }
    }
    fun pagePrint() {
        if (privateMode) return
        tab.web?.let { web -> launchAction { actions.print(web, tab.title) } }
    }
    fun pageSource() {
        if (!privateMode) pageUrl?.let { url -> launchAction { source = actions.source(url, tab.web?.settings?.userAgentString) } }
    }
    fun pageArchive() {
        if (canUsePage && !privateMode) {
            archiveTab = tab.id
            archivePicker.launch("Dino-page.mht")
        }
    }
    fun pageShortcut() {
        if (!privateMode && activity != null && pageUrl != null) launchAction { actions.pinShortcut(activity, pageUrl, tab.title) }
    }
    fun settingCommand(command: SettingCommand) {
        when (command) {
            SettingCommand.Toolbar -> overlay = BrowserOverlay.Toolbar
            SettingCommand.Tiles -> overlay = BrowserOverlay.Tiles
            SettingCommand.Menu -> overlay = BrowserOverlay.MenuEditor
            SettingCommand.GlassCatalog -> overlay = BrowserOverlay.Catalog
            SettingCommand.DefaultBrowser -> useDefault?.invoke() ?: notice(if (alreadyDefault) "Dino is already the default browser" else "Default browser selection is unavailable")
            SettingCommand.Downloads -> navigatePage(BrowserPage.Downloads)
            SettingCommand.History -> navigatePage(BrowserPage.History)
            SettingCommand.About -> navigatePage(BrowserPage.About)
            SettingCommand.Reset -> confirmReset = true
            SettingCommand.Updates -> if (advanced.updateScreen != null) overlay = BrowserOverlay.Updates else Unit
            SettingCommand.Storage -> if (library != null) overlay = BrowserOverlay.Storage else Unit
            SettingCommand.Sites -> overlay = BrowserOverlay.Sites
            SettingCommand.ClearCurves -> if (library != null) overlay = BrowserOverlay.SoundReset else Unit
            SettingCommand.AndroidNotifications -> launchAction {
                context.startActivity(
                    Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, context.packageName)
                )
            }
            SettingCommand.Start -> if (library != null) overlay = BrowserOverlay.Start else Unit
            SettingCommand.Security -> if (!privateMode) {
                tabs.saveReport()
                overlay = BrowserOverlay.Security
            }
            SettingCommand.Extensions -> if (!privateMode) overlay = BrowserOverlay.Extensions else Unit
            SettingCommand.Filters -> if (!privateMode) overlay = BrowserOverlay.Filters else Unit
            SettingCommand.Diagnostics -> if (!privateMode) overlay = BrowserOverlay.Diagnostics else Unit
            SettingCommand.Presets -> if (!privateMode) overlay = BrowserOverlay.Presets else Unit
            SettingCommand.GestureSetup -> overlay = BrowserOverlay.GestureSetup
            SettingCommand.Permissions -> if (!privateMode) {
                launchAction {
                    context.startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.packageName)))
                }
            }
        }
    }

    val groups = (
        listOf(
            ActionGroup(
                R.string.panel_navigate,
                listOf(
                    ControlAction(R.string.panel_newtab, Glyph.Add, closeThen { newTabFrom(menuAnchor) }, shortcut = "Ctrl+T"),
                    ControlAction(R.string.panel_group_current, Glyph.Tabs, {
                        groupFromMenu = tab.id
                        navigatePage(BrowserPage.Tabs)
                    }),
                    ControlAction(R.string.panel_recent, Glyph.Tabs, { navigatePage(BrowserPage.Tabs) }),
                    ControlAction(R.string.panel_reopen, Glyph.Reload, closeThen { if (!tabs.undoClose()) notice(strings.getString(R.string.panel_no_reopen)) }, tabs.canReopen),
                    ControlAction(R.string.panel_desktop_site, Glyph.Globe, ::requestDesktop, hasSite)
                ) + listOfNotNull(openPrivate?.let { ControlAction(R.string.private_new, Glyph.Tabs, closeThen(it)) })
            ),
            ActionGroup(
                R.string.panel_library,
                listOf(
                    ControlAction(R.string.panel_bookmarks, Glyph.Bookmark, { navigatePage(BrowserPage.Bookmarks) }),
                    ControlAction(R.string.panel_history, Glyph.Back, { navigatePage(BrowserPage.History) }, shortcut = "Ctrl+H"),
                    ControlAction(R.string.panel_downloads, Glyph.Download, { navigatePage(BrowserPage.Downloads) }, shortcut = "Ctrl+J")
                )
            )
        ) + (
            if (hasSite) {
                listOf(
                    ActionGroup(
                        R.string.panel_this_page,
                        listOf(
                            ControlAction(R.string.panel_share, Glyph.Share, closeThen(::pageShare)),
                            ControlAction(R.string.panel_find, Glyph.Search, closeThen { findQuery = "" }, shortcut = "Ctrl+F"),
                            ControlAction(R.string.panel_print, Glyph.Download, closeThen(::pagePrint), canUsePage),
                            ControlAction(R.string.panel_save, Glyph.Download, closeThen(::pageArchive), canUsePage),
                            ControlAction(R.string.panel_source, Glyph.Globe, closeThen(::pageSource)),
                            ControlAction(R.string.panel_home_shortcut, Glyph.Home, closeThen(::pageShortcut), activity != null),
                            ControlAction(R.string.panel_info, Glyph.Shield, { overlay = BrowserOverlay.Shields }),
                            ControlAction(R.string.panel_sound, Glyph.Speaker, { overlay = BrowserOverlay.Sound }, soundAvailable),
                            ControlAction(if (bookmark) R.string.panel_remove_bookmark else R.string.panel_add_bookmark, Glyph.Bookmark, closeThen(::setBookmark), shortcut = "Ctrl+D"),
                            ControlAction(R.string.panel_bookmark_folder, Glyph.Bookmark, closeThen { folder = "" }, !bookmark)
                        )
                    )
                )
            } else {
                emptyList()
            }
            ) + ActionGroup(
            R.string.panel_browser,
            listOf(
                ControlAction(R.string.panel_settings, Glyph.Menu, { settings() }),
                ControlAction(R.string.panel_gestures, Glyph.Forward, { settings("gestures/swipe-panel") }),
                ControlAction(R.string.panel_shields_settings, Glyph.Shield, { settings("shields/enabled") }),
                ControlAction(R.string.panel_about, Glyph.Globe, { navigatePage(BrowserPage.About) }),
                ControlAction(if (privateMode) R.string.private_close_all else R.string.panel_exit, Glyph.Close, closeThen(::exitBrowser))
            ) + listOfNotNull(
                advanced.updateScreen?.let {
                    ControlAction(
                        if (advanced.updateReady) R.string.browser_update_ready else R.string.extra_updates_check_title,
                        Glyph.Download,
                        { overlay = BrowserOverlay.Updates }
                    )
                }
            )
        )
        ).mapNotNull { group ->
        if (!privateMode) {
            group
        } else {
            when (group.title) {
                R.string.panel_library -> group.copy(actions = group.actions.filter { it.title == R.string.panel_history })
                R.string.panel_this_page -> group.copy(
                    actions = group.actions.filter {
                        it.title in setOf(R.string.panel_share, R.string.panel_find, R.string.panel_info)
                    }
                )
                else -> group
            }
        }
    }

    val toolbarActions = mapOf(
        ToolbarSlot.Back to ControlAction(R.string.panel_back, Glyph.Back, { tabs.back() }, !tab.atHome, detail = { historyOffsets(true) }),
        ToolbarSlot.Forward to ControlAction(
            R.string.panel_forward,
            Glyph.Forward,
            tabs::forward,
            if (tab.atHome) tab.url != null else tab.canGoForward,
            detail = { historyOffsets(false) }
        ),
        ToolbarSlot.Reload to ControlAction(
            if (tab.progress < 100) R.string.panel_stop else R.string.panel_reload,
            if (tab.progress < 100) Glyph.Stop else Glyph.Reload,
            tabs::reload,
            hasSite
        ),
        ToolbarSlot.NewTab to ControlAction(R.string.panel_newtab, Glyph.Add, ::newTab, detail = { overlay = BrowserOverlay.NewTab }),
        ToolbarSlot.Search to ControlAction(R.string.panel_search_web, Glyph.Search, ::edit, detail = ::newTab),
        ToolbarSlot.Home to ControlAction(R.string.panel_start, Glyph.Home, tabs::home, detail = { overlay = BrowserOverlay.Toolbar }),
        ToolbarSlot.Bookmark to if (hasSite) {
            ControlAction(
                if (bookmark) R.string.panel_remove_bookmark else R.string.panel_add_bookmark,
                Glyph.Bookmark,
                ::setBookmark,
                !privateMode,
                detail = { navigatePage(BrowserPage.Bookmarks) }
            )
        } else {
            ControlAction(R.string.panel_bookmarks, Glyph.Bookmark, { navigatePage(BrowserPage.Bookmarks) }, !privateMode)
        },
        ToolbarSlot.Share to ControlAction(R.string.panel_share, Glyph.Share, ::pageShare, hasSite),
        ToolbarSlot.Shields to ControlAction(R.string.panel_shields, Glyph.Shield, { overlay = BrowserOverlay.Shields }, hasSite),
        ToolbarSlot.Sound to ControlAction(R.string.panel_sound, Glyph.Speaker, { overlay = BrowserOverlay.Sound }, hasSite && soundAvailable),
        ToolbarSlot.Downloads to ControlAction(R.string.panel_downloads, Glyph.Download, { navigatePage(BrowserPage.Downloads) }, !privateMode),
        ToolbarSlot.Tabs to ControlAction(R.string.panel_tabs, Glyph.Tabs, { navigatePage(BrowserPage.Tabs) }, detail = { overlay = BrowserOverlay.Tabs }),
        ToolbarSlot.Menu to ControlAction(R.string.browser_menu, Glyph.Menu, ::openPanel, detail = { settings() })
    )
    val menuActions = groups.flatMap { it.actions }
    val quickMenuActions = listOf(ToolbarSlot.Back, ToolbarSlot.Forward, ToolbarSlot.Share, ToolbarSlot.Reload).map(toolbarActions::getValue)
    val editorActions = menuActions + listOf(
        ControlAction(R.string.panel_share, Glyph.Share, {}),
        ControlAction(R.string.panel_find, Glyph.Search, {}),
        ControlAction(R.string.panel_info, Glyph.Shield, {})
    ) + if (privateMode) {
        emptyList()
    } else {
        listOf(
            ControlAction(R.string.panel_print, Glyph.Download, {}),
            ControlAction(R.string.panel_save, Glyph.Download, {}),
            ControlAction(R.string.panel_source, Glyph.Globe, {}),
            ControlAction(R.string.panel_home_shortcut, Glyph.Home, {}),
            ControlAction(R.string.panel_add_bookmark, Glyph.Bookmark, {}),
            ControlAction(R.string.panel_bookmark_folder, Glyph.Bookmark, {})
        )
    }
    val controls: @Composable (Modifier, Boolean) -> Unit = { modifier, dock ->
        ControlToolbar(
            preferences, tabs.tabs.size, activeDownload || advanced.updateReady, toolbarActions, menuFocus, { menuAnchor = it }, ::openPanel, tabs::adjacent,
            { overlay = BrowserOverlay.Toolbar }, modifier, compact = collapsed && !dock, dock = dock,
            menuOpen = overlay == BrowserOverlay.Panel,
            tabAnchor = { slot, bounds ->
                if (slot == ToolbarSlot.Tabs) tabsAnchor = bounds else newTabAnchor = bounds
            }
        )
    }
    val dockContent: @Composable (GlassEngine?, GlassVariant) -> Unit = { engine, variant ->
        BrowserDock(shouldCollapse, ::expandControls, if (engine != null) Color.Unspecified else chrome, engine, variant) {
            controls(it, true)
        }
    }
    val floatingDock: @Composable () -> Unit = {
        BrowserDock(shouldCollapse, ::expandControls, chrome, null, GlassVariant.Regular, dockBackdrop) { controls(it, true) }
    }
    val bottomControls: @Composable (Modifier) -> Unit = { modifier ->
        Column(
            modifier.padding(
                start = if (floatingBottomControls) browserDockInset else GlassTokens.margin,
                end = if (floatingBottomControls) browserDockInset else GlassTokens.margin,
                top = browserDockGap,
                bottom = if (floatingBottomControls) floatingDockGap else browserDockGap
            ),
            verticalArrangement = Arrangement.spacedBy(5.dp)
        ) {
            if (compactLayout && !editing) {
                GlassSurface(Modifier.height(browserDockHeight), tint = chrome) {
                    Row(
                        Modifier.fillMaxWidth().pointerInput(preferences.swipePanel) {
                            var drag = 0f
                            detectVerticalDragGestures(
                                onDragStart = { drag = 0f },
                                onDragEnd = {
                                    if (preferences.swipePanel && drag < -44.dp.toPx()) viewTabs()
                                }
                            ) { change, delta ->
                                change.consume()
                                drag += delta
                            }
                        },
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        DinoIconButton(Glyph.Back, "Back", enabled = !tab.atHome) { tabs.back() }
                        Box(Modifier.weight(1f)) { toolbar(true) }
                        DinoIconButton(Glyph.Menu, "Browser menu", onClick = ::openPanel)
                    }
                }
            } else {
                GlassSurface(tint = chrome) { toolbar(false) }
                AnimatedVisibility(!editing, enter = showChrome, exit = hideChrome) {
                    if (floatingBottomControls) floatingDock() else dockContent(null, GlassVariant.Regular)
                }
            }
        }
    }

    fun flag(value: Boolean) = strings.getString(if (value) R.string.panel_on else R.string.panel_off)
    val tileControls = preferences.tiles.map { tile ->
        fun tile(icon: Glyph, enabled: Boolean = true, state: String? = null, detail: (() -> Unit)? = null, action: () -> Unit) = TileControl(tile, ControlAction(tile.title(), icon, action, enabled, detail = detail), state)
        when (tile) {
            PanelTile.Sound -> tile(
                Glyph.Speaker,
                hasSite && tabs.canMute,
                strings.getString(if (tab.muted) R.string.panel_muted_state else R.string.panel_unmuted_state)
            ) {
                overlay = BrowserOverlay.Sound
            }.copy(reason = if (tabs.canMute) R.string.panel_unavailable else R.string.panel_sound_unsupported)
            PanelTile.Shields -> tile(Glyph.Shield, hasSite, flag(policy.enabled), { overlay = BrowserOverlay.Shields }) {
                changeSite { it.copy(shields = !policy.enabled) }
            }
            PanelTile.Https -> tile(Glyph.Shield, hasSite && policy.enabled, flag(policy.https), { settings("shields/https-first") }) {
                changeSite { it.copy(https = !policy.https) }
            }
            PanelTile.Desktop -> tile(
                Glyph.Globe,
                hasSite,
                strings.getString(if (tab.desktop) R.string.panel_desktop else R.string.panel_mobile),
                { settings("site-settings/desktop-default") },
                ::requestDesktop
            )
            PanelTile.Mute -> tile(Glyph.Speaker, hasSite && tabs.canMute, flag(tab.muted), { overlay = BrowserOverlay.Sound }) {
                changeSite { it.copy(muted = !tab.muted) }
            }.copy(reason = if (tabs.canMute) R.string.panel_unavailable else R.string.panel_sound_unsupported)
            PanelTile.Find -> tile(Glyph.Search, hasSite, action = closeThen { findQuery = "" })
            PanelTile.Bookmark -> tile(Glyph.Bookmark, hasSite && !privateMode, flag(bookmark), { navigatePage(BrowserPage.Bookmarks) }, ::setBookmark)
            PanelTile.Zoom -> tile(Glyph.Search, hasSite, tab.pageZoom.toString() + "%", action = closeThen { zoom = true })
            PanelTile.Save -> tile(Glyph.Download, canUsePage && !privateMode, action = closeThen(::pageArchive))
            PanelTile.Print -> tile(Glyph.Download, canUsePage && !privateMode, action = closeThen(::pagePrint))
            PanelTile.SiteData -> tile(Glyph.Globe, state = flag(preferences.keepSiteData), detail = { settings("shields/keep-site-data") }) {
                updatePreferences { it.copy(keepSiteData = !it.keepSiteData) }
            }
            PanelTile.Share -> tile(Glyph.Share, hasSite, action = closeThen(::pageShare))
            PanelTile.HomeShortcut -> tile(Glyph.Home, hasSite && !privateMode && activity != null, action = closeThen(::pageShortcut))
            PanelTile.Tracking -> tile(Glyph.Shield, hasSite && policy.enabled, flag(policy.tracking), { settings("shields/tracking-parameters") }) {
                changeSite { it.copy(trackingParameters = !policy.tracking) }
            }
            PanelTile.History -> tile(Glyph.Back, !privateMode, action = { navigatePage(BrowserPage.History) })
            PanelTile.Theme -> tile(Glyph.Globe, state = flag(preferences.matchSiteColors), detail = { settings("appearance/site-colors") }) {
                updatePreferences { it.copy(matchSiteColors = !it.matchSiteColors) }
            }
        }
    }

    if (!privateMode) MediaPermissionPrompt(context, tabs)
    Box(Modifier.fillMaxSize().onGloballyPositioned { rootPosition = it.positionInWindow() }) {
        Scaffold(
            // Read the animated tint in the draw phase. A composition read here rebuilds
            // the entire browser window on every frame of a wallpaper or site change.
            modifier = Modifier.fillMaxSize().drawBehind {
                drawRect(if (preferences.tintSystemBars) chrome else Color(palette.background))
            }
                .windowInsetsPadding(WindowInsets.systemBars.union(WindowInsets.displayCutout))
                .then(if (overlay == null) Modifier.imePadding() else Modifier)
                .browserShortcuts { event ->
                    if (event.type != KeyEventType.KeyDown || !preferences.keyboardShortcuts) return@browserShortcuts false
                    if (event.nativeKeyEvent.repeatCount > 0 &&
                        (
                            event.key == Key.F5 ||
                                event.isCtrlPressed &&
                                event.key in listOf(Key.T, Key.W, Key.R, Key.Tab, Key.Comma)
                            )
                    ) {
                        return@browserShortcuts true
                    }
                    when {
                        event.key == Key.Escape -> dismissBack()
                        event.isAltPressed && event.key == Key.DirectionLeft -> tabs.back()
                        event.isAltPressed && event.key == Key.DirectionRight -> {
                            tabs.forward()
                            true
                        }
                        event.isCtrlPressed && event.key == Key.Comma -> {
                            settings()
                            true
                        }
                        event.isCtrlPressed && event.key == Key.L -> {
                            edit()
                            true
                        }
                        event.isCtrlPressed && event.isShiftPressed && event.key == Key.A -> {
                            navigatePage(BrowserPage.Tabs)
                            true
                        }
                        event.isCtrlPressed && event.isShiftPressed && event.key == Key.T -> {
                            val spare = tab.takeIf { it.id == spareHomeId && it.atHome && tabs.tabs.size == 1 }
                            if (tabs.undoClose()) {
                                if (spare != null) tabs.close(spare)
                                showBrowser()
                            } else {
                                notice(if (tabs.canReopen) "Close a tab to make room" else strings.getString(R.string.panel_no_reopen))
                            }
                            true
                        }
                        event.isCtrlPressed && event.key == Key.Tab -> {
                            val step = if (event.isShiftPressed) -1 else 1
                            tabs.select(tabs.tabs[(tabs.tabs.indexOf(tab) + step + tabs.tabs.size) % tabs.tabs.size])
                            showBrowser()
                            true
                        }
                        event.isCtrlPressed && event.key == Key.T -> {
                            newTab()
                            true
                        }
                        event.isCtrlPressed && event.key == Key.W -> {
                            closeTab(tab)
                            true
                        }
                        event.isCtrlPressed && event.key == Key.D && pageUrl != null -> {
                            setBookmark()
                            true
                        }
                        !privateMode && event.isCtrlPressed && event.key == Key.H -> {
                            page = BrowserPage.History
                            true
                        }
                        !privateMode && event.isCtrlPressed && event.key == Key.J -> {
                            page = BrowserPage.Downloads
                            true
                        }
                        event.isCtrlPressed && event.key == Key.F && pageUrl != null -> {
                            findQuery = ""
                            true
                        }
                        event.key == Key.F5 || (event.isCtrlPressed && event.key == Key.R) -> {
                            tabs.reload()
                            true
                        }
                        else -> false
                    }
                },
            snackbarHost = {
                val bottomSpace = when (page) {
                    BrowserPage.Browser -> snackbarClearance
                    BrowserPage.Tabs -> 68.dp
                    else -> 0.dp
                }
                SnackbarHost(snackbar, Modifier.padding(bottom = bottomSpace)) {
                    GlassSnackbar(it)
                }
            },
            topBar = toolbarSlot@{
                if (page == BrowserPage.Settings || page == BrowserPage.Tabs || page == BrowserPage.Bookmarks) return@toolbarSlot
                if (page != BrowserPage.Browser) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        DinoIconButton(Glyph.Back, "Return to browser") { dismissBack() }
                        Text(page.title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                    }
                } else if (inlineToolbar) {
                    Column {
                        if (uiConfiguration.screenWidthDp >= 600 && !editing) {
                            TabStrip(tabs, { tabs.select(it) }, ::newTabFrom)
                        }
                        GlassSurface(Modifier.padding(horizontal = GlassTokens.margin, vertical = 4.dp), tint = chrome) {
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) { toolbar(false) }
                                if (!editing) controls(Modifier.width(if (collapsed) 152.dp else 248.dp), false)
                            }
                        }
                    }
                } else if (preferences.layout == BrowserLayout.Classic) {
                    GlassSurface(
                        Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                        shape = RoundedCornerShape(16.dp),
                        tint = chrome,
                        rimStrength = .50f
                    ) { toolbar(false) }
                }
            },
            bottomBar = {
                if (page == BrowserPage.Browser && !inlineToolbar && preferences.layout != BrowserLayout.Classic && !floatingBottomControls) {
                    bottomControls(Modifier)
                }
            }
        ) { insets ->
            val body = Modifier.fillMaxSize().padding(insets)
            // The tab morph already supplies the transition. Avoid fading a second
            // display-sized buffer and all its contents underneath it.
            val internalPage = if (page == BrowserPage.Browser || (page == BrowserPage.Tabs && motionMode == MotionMode.System)) {
                body
            } else {
                body.revealDinoContent(page, distance = if (page == BrowserPage.Tabs) 0.dp else 12.dp, initialAlpha = .76f)
            }
            when (page) {
                BrowserPage.Browser -> Box(body) {
                    // Floating controls are siblings of the page so their motion never reflows the WebView.
                    Column(Modifier.fillMaxSize().onGloballyPositioned { browserBounds = it.boundsInWindow() }) {
                        if (findQuery != null) {
                            GlassSurface(Modifier.padding(horizontal = GlassTokens.margin, vertical = 4.dp)) {
                                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                    OutlinedTextField(findQuery.orEmpty(), {
                                        findQuery = it
                                        tabs.find(it)
                                    }, label = { Text("Find in page") }, singleLine = true, modifier = Modifier.weight(1f))
                                    tabs.findMatches?.let { Text(it.first.toString() + "/" + it.second) }
                                    DinoIconButton(Glyph.Back, "Previous match") { tabs.nextMatch(false) }
                                    DinoIconButton(Glyph.Forward, "Next match") { tabs.nextMatch(true) }
                                    DinoIconButton(Glyph.Close, "Close find") {
                                        findQuery = null
                                        tabs.clearFind()
                                    }
                                }
                            }
                        }
                        when {
                            tab.atHome -> if (privateMode) {
                                PageMessage(strings.getString(R.string.private_title), strings.getString(R.string.private_summary), strings.getString(R.string.private_search), ::edit)
                            } else {
                                val blocked by tabs.blockedRequests.collectAsState()
                                BrowserStart(
                                    data,
                                    ::edit,
                                    ::open,
                                    {
                                        doneEditing()
                                        overlay = BrowserOverlay.Start
                                    },
                                    blocked,
                                    library?.let { repo ->
                                        { change -> launchAction { repo.changeShortcuts(change) } }
                                    },
                                    photo = homePhoto,
                                    tabId = tab.id,
                                    saveNotebook = { notes, tasks, saved ->
                                        launchAction {
                                            library?.saveNotebook(notes, tasks)
                                            saved()
                                        }
                                    },
                                    dock = dockContent.takeIf { wallpaperDock && !editing }
                                )
                            }
                            tab.error != null -> PageMessage("This page couldn’t load", tab.error.orEmpty(), "Reload page", tabs::reload)
                            else -> Box(Modifier.fillMaxSize()) {
                                HostedView(
                                    tab.web,
                                    Modifier.fillMaxSize().graphicsLayer {
                                        val drag = sweep.progress
                                        translationX = size.width * .095f * drag * (if (sweep.left) 1 else -1)
                                        scaleX = 1f - drag * .065f
                                        scaleY = scaleX
                                        clip = drag > 0f
                                        shape = sweep.shape
                                    }
                                )
                                BackEdge(sweep)
                                PullRefreshIndicator(tab, Modifier.align(Alignment.TopCenter))
                                val topEdge = preferences.layout == BrowserLayout.Classic
                                androidx.compose.animation.AnimatedVisibility(
                                    visible = collapsed,
                                    modifier = Modifier.align(if (topEdge) Alignment.TopCenter else Alignment.BottomCenter),
                                    enter = showChrome,
                                    exit = hideChrome
                                ) {
                                    ScrollEdgeEffect(
                                        top = topEdge,
                                        tint = chrome
                                    )
                                }
                                if (policy.blockScripts) {
                                    GlassSurface(Modifier.align(Alignment.TopCenter).padding(8.dp), shape = GlassTokens.sheet) {
                                        Text("Scripts blocked · Sound, gestures and cosmetic filtering may be limited", Modifier.padding(10.dp))
                                    }
                                }
                            }
                        }
                    }
                    if (classicFloatingDock) {
                        Box(Modifier.align(Alignment.BottomCenter).padding(horizontal = browserDockInset).padding(bottom = floatingDockGap)) {
                            floatingDock()
                        }
                    } else if (floatingBottomControls) {
                        bottomControls(Modifier.align(Alignment.BottomCenter))
                    }
                }
                BrowserPage.Bookmarks -> BookmarksScreen(
                    bookmarks = data.bookmarks,
                    tabs = tabs.tabs,
                    open = ::open,
                    openNew = { url ->
                        if (tabs.newTab(url) == null) {
                            notice("Close a tab before opening another")
                        } else {
                            doneEditing()
                            page = BrowserPage.Browser
                        }
                    },
                    delete = { entry -> launchAction { library?.deleteBookmark(entry.id) } },
                    done = { dismissBack() },
                    highContrast = preferences.theme == BrowserTheme.HighContrast,
                    modifier = internalPage
                )
                BrowserPage.Tabs -> TabBoard(
                    tabs, ::returnFromTabs, ::closeTab,
                    internalPage.onGloballyPositioned { boardBounds = it.boundsInWindow() },
                    emptyBoard = tabs.tabs.size == 1 && spareHomeId == tab.id && tab.atHome,
                    list = preferences.tabList,
                    highContrast = preferences.theme == BrowserTheme.HighContrast,
                    changeView = { updatePreferences { it.copy(tabList = !it.tabList) } },
                    wallpaper = { tabPhotos[it.id] ?: homePhoto },
                    confirmCloseMany = preferences.confirmCloseMany,
                    privateMode = privateMode,
                    matchSiteColors = matchColors,
                    switchMode = if (privateMode && activity != null) {
                        (
                            {
                                activity.moveTaskToBack(true)
                                Unit
                            }
                            )
                    } else {
                        openPrivate
                    },
                    newTab = ::newTabFrom,
                    done = { returnFromTabs(tab, cardBounds) },
                    bookmark = library?.let { repo ->
                        { selected -> launchAction { repo.bookmarkPages(selected.mapNotNull { item -> item.url?.takeUnless { item.atHome }?.let { it to item.title } }) } }
                    },
                    forget = if (library != null && tabs.canForgetSite) {
                        (
                            { selected ->
                                forgetDomains = selected.mapNotNull { siteDomain(it.url.takeUnless { _ -> it.atHome }) }.distinct()
                            }
                            )
                    } else {
                        null
                    },
                    history = { historyOffsets(true) },
                    activeCard = { cardBounds = it },
                    groupTab = groupFromMenu,
                    consumeGroupTab = { groupFromMenu = null }
                )
                BrowserPage.Settings -> SettingsScreen(
                    preferences,
                    targetSetting,
                    { targetSetting = it },
                    ::updatePreferences,
                    ::settingCommand,
                    internalPage,
                    showUpdates = advanced.updateScreen != null,
                    privateMode = privateMode,
                    defaultBrowser = alreadyDefault,
                    updateAvailable = advanced.updateReady,
                    webViewVersion = WebStartup.providerVersion(context),
                    close = { page = BrowserPage.Browser }
                )
                else -> if (privateMode && page == BrowserPage.History) {
                    Box(internalPage, contentAlignment = Alignment.Center) {
                        Column(
                            Modifier.padding(DinoMetrics.gutter),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            DinoGlyph(Glyph.Shield, MaterialTheme.colorScheme.primary)
                            Text(stringResource(R.string.private_history_empty), style = MaterialTheme.typography.titleMedium)
                        }
                    }
                } else {
                    LibraryScreen(
                        page,
                        data,
                        downloads,
                        ::open,
                        { launchAction { library?.deleteVisit(it) } },
                        { from, until ->
                            tabs.clearClosed(from, until)
                            launchAction { library?.deleteVisits(from, until) }
                        },
                        { action, id ->
                            launchAction {
                                when (action) {
                                    0 -> actions.openDownload(id)
                                    1 -> actions.shareDownload(id)
                                    2 -> actions.deleteDownload(id)
                                }
                            }
                        },
                        internalPage,
                        library
                    )
                }
            }
        }
        val transition = morph
        val destination = when (page) {
            BrowserPage.Tabs -> if (transition?.opensBoard == true) cardBounds?.takeIf { it.width > 1f && it.height > 1f } else null
            BrowserPage.Browser -> if (transition?.opensBoard == false) browserBounds else null
            else -> null
        }
        if (transition != null && destination != null && glassQuality.motion && overlay == null) {
            TabMorphLayer(transition, destination, rootPosition, MaterialTheme.colorScheme.surface, MaterialTheme.colorScheme.primary) {
                if (morph === transition) morph = null
            }
        }
        LaunchedEffect(transition, page, glassQuality.motion, overlay) {
            if (transition != null) {
                // Discard work if navigation interrupts it or the destination never lays out.
                if (overlay == null && glassQuality.motion) delay(440)
                if (morph === transition) morph = null
            }
        }
    }

    when (overlay) {
        BrowserOverlay.Start -> if (library != null) {
            StartCustomization(
                data,
                ::updatePreferences,
                { edit -> launchAction { library.changeShortcuts(edit) } },
                { launchAction { library.restoreShortcuts() } },
                ::closePanel,
                backdrop = wallpaperBackdrop
            )
        }
        BrowserOverlay.GestureSetup -> GestureSetup(preferences, { distance ->
            updatePreferences { it.copy(gestureDistance = distance, pageGestures = true) }
            closePanel()
        }, ::closePanel)
        BrowserOverlay.Extensions -> if (!privateMode) ExtensionsPanel(preferences, ::updatePreferences, ::closePanel)
        BrowserOverlay.Filters -> if (!privateMode) FilterPanel(preferences, ::updatePreferences, ::closePanel)
        BrowserOverlay.Security -> if (!privateMode) SecurityPanel(preferences, tabs, ::closePanel)
        BrowserOverlay.Diagnostics -> if (!privateMode) {
            val stats by tab.visit.collectAsState()
            DiagnosticsPanel(preferences, "Tabs: ${tabs.tabs.size}\nBlocked on current page: ${stats.blocked}\nAudio output: ${selectedOutput.name}\nGesture distance: ${preferences.gestureDistance} dp", tab.console, ::closePanel)
        }
        BrowserOverlay.Presets -> if (!privateMode) PresetPanel(preferences, detectedOutput, siteSound.bands.takeIf { hasSite }, ::updatePreferences, ::closePanel)
        BrowserOverlay.Panel -> {
            BrowserControlPanel(
                preferences, pageUrl,
                downloads, detent, { detent = it }, tileControls, groups, quickMenuActions, ::updatePreferences,
                { overlay = BrowserOverlay.MenuEditor }, tab.pageZoom, ::changeZoom, closeThen { zoom = true },
                { overlay = BrowserOverlay.Tiles },
                { path -> settings(path) }, useDefault, ::closePanel, anchor = menuAnchor,
                privateMode = privateMode, hasUpdates = advanced.updateScreen != null, offerUpdate = if (advanced.updateReady) ({ overlay = BrowserOverlay.Updates }) else null,
                backdrop = modalBackdrop ?: wallpaperBackdrop
            )
        }
        BrowserOverlay.Toolbar, BrowserOverlay.Tiles -> PanelEditor(overlay == BrowserOverlay.Toolbar, preferences, ::updatePreferences, ::closePanel)
        BrowserOverlay.MenuEditor -> MenuCustomization(editorActions, preferences, ::updatePreferences, ::closePanel)
        BrowserOverlay.Catalog -> GlassCatalog(preferences, ::closePanel)
        BrowserOverlay.Shields -> if (host != null) {
            val stats by tab.visit.collectAsState()
            ShieldsSheet(
                preferences,
                host,
                stats,
                ::closePanel,
                { settings("shields/enabled") },
                ::changeSite,
                tabs::reload,
                if (library != null && tabs.canForgetSite) ({ forgetDomains = listOf(siteDomain(pageUrl) ?: host) }) else null,
                backdrop = modalBackdrop
            )
        }
        BrowserOverlay.Sound -> if (hasSite) {
            val status by produceState(SoundStatus(), tab.web) {
                val web = tab.web
                if (web != null && EqualizerEngine.supported) {
                    while (tab.web === web) {
                        value = suspendCancellableCoroutine { pending ->
                            EqualizerEngine.read(web) { if (pending.isActive) pending.resume(it) }
                        }
                        delay(320)
                    }
                }
            }
            SoundPanel(
                preferences, siteSound, tabs.canMute, status, ::changeSound, { previewBands = it },
                comparison, ::changeComparison,
                if (!privateMode) {
                    (
                        {
                            changeComparison(false)
                            overlay = BrowserOverlay.Presets
                        }
                        )
                } else {
                    null
                },
                {
                    changeComparison(false)
                    settings("sound/enabled")
                },
                {
                    changeComparison(false)
                    closePanel()
                },
                backdrop = modalBackdrop
            )
        }
        BrowserOverlay.Updates -> advanced.updateScreen?.let { content ->
            OverlaySurface(stringResource(R.string.extra_section_updates), preferences, Detent.Full, {}, ::closePanel) {
                content { version -> library?.stageUpdateSession(version, tabs.session()) }
            }
        }
        BrowserOverlay.Storage -> if (library != null) {
            StoragePanel(
                preferences,
                library,
                ::closePanel,
                ::launchAction,
                clear = { selection, period ->
                    if (ClearCategory.History in selection) {
                        val from = if (period == ClearRange.All) 0L else System.currentTimeMillis() - period.duration
                        tabs.permissionEvents.clear()
                        tabs.clearReport()
                        tabs.clearClosed(from, Long.MAX_VALUE)
                        library.deleteVisits(from, Long.MAX_VALUE)
                    }
                    if (ClearCategory.Cookies in selection) WebStartup.clearSiteData()
                    if (ClearCategory.Cache in selection) tabs.clearCache()
                    if (ClearCategory.Sites in selection) {
                        library.clearSiteOverrides()
                        transientSound.clear()
                    }
                    if (ClearCategory.Audio in selection) {
                        library.clearSoundCurves()
                        transientSound.clear()
                    }
                },
                reset = {
                    tabs.dispose()
                    WebStartup.clearSiteData()
                    tabs.clearCache()
                    val transferIds = latestData.transfers.map { it.id }.toSet()
                    library.resetLibrary()
                    ManagedDownloads.discard(context, transferIds)
                    deckStorage?.edit()?.clear()?.apply()
                    removeStartPhoto(context)
                },
                restart = {
                    tabs.dispose()
                    quit()
                },
                notify = ::notice
            )
        }
        BrowserOverlay.Sites -> SiteSettingsPanel(preferences, { name, change ->
            updatePreferences { it.withSite(name, change) }
        }, {
            updatePreferences { it.copy(sites = emptyMap()) }
            transientSound.clear()
        }, ::closePanel)
        BrowserOverlay.SoundReset -> ConfirmChange(R.string.storage_reset_curves, null, ::closePanel) {
            closePanel()
            launchAction {
                library?.clearSoundCurves()
                transientSound.clear()
            }
        }
        BrowserOverlay.NewTab, BrowserOverlay.Tabs -> {
            val tabMenu = overlay == BrowserOverlay.Tabs
            OverlaySurface(
                stringResource(if (tabMenu) R.string.panel_tabs else R.string.panel_newtab),
                preferences,
                Detent.Peek,
                {},
                ::closePanel
            ) {
                TextButton(onClick = closeThen(::newTab)) { Text(stringResource(R.string.panel_newtab)) }
                openPrivate?.let { launch -> TextButton(onClick = closeThen(launch)) { Text(stringResource(R.string.private_new)) } }
                if (tabMenu) {
                    TextButton(onClick = closeThen { closeTab(tab) }) { Text(stringResource(R.string.panel_close_tab)) }
                    TextButton(enabled = tabs.tabs.size > 1, onClick = {
                        overlay = null
                        if (preferences.confirmCloseMany) confirmCloseOthers = true else tabs.closeOthers()
                    }) { Text(stringResource(R.string.panel_close_others)) }
                }
                TextButton(enabled = tabs.canReopen, onClick = closeThen { tabs.undoClose() }) { Text(stringResource(R.string.panel_reopen)) }
                TextButton(onClick = { overlay = BrowserOverlay.Toolbar }) { Text(stringResource(R.string.panel_toolbar)) }
            }
        }
        null -> Unit
    }
    if (confirmCloseOthers) {
        ConfirmChange(
            R.string.panel_close_others_question,
            R.string.panel_close_others_summary,
            { confirmCloseOthers = false },
            R.string.panel_close_confirm
        ) {
            tabs.closeOthers()
            confirmCloseOthers = false
        }
    }
    if (confirmReset) {
        ConfirmChange(R.string.panel_reset_all, R.string.panel_reset_summary, { confirmReset = false }) {
            updatePreferences { p ->
                SettingsRegistry.entries.fold(p) { current, row -> row.reset(current) }
                    .copy(toolbar = ToolbarSlot.default, tiles = PanelTile.default, sites = emptyMap())
            }
            confirmReset = false
        }
    }
    pendingDownload?.let { transfer ->
        if (riskyFile(transfer.name, transfer.mime)) {
            AlertDialog(
                onDismissRequest = { pendingDownload = null },
                title = { Text("Check this download") },
                text = {
                    Text(
                        "This file may install software or disguise its type. Only save it if you trust the source.\n\n" +
                            android.net.Uri.parse(transfer.url).host.orEmpty() + "\n" + transfer.name.filterNot { Character.getType(it) == Character.FORMAT.toInt() }
                    )
                },
                confirmButton = {
                    TextButton(onClick = {
                        pendingDownload = null
                        beginDownload(transfer)
                    }) { Text("Save anyway") }
                },
                dismissButton = { TextButton(onClick = { pendingDownload = null }) { Text("Cancel") } }
            )
        } else {
            ConfirmChange(R.string.panel_download_confirm, null, { pendingDownload = null }, R.string.panel_download_start) {
                pendingDownload = null
                beginDownload(transfer)
            }
        }
    }

    if (zoom) {
        var selectedZoom by remember(tab.id, tab.url) { mutableStateOf(tab.pageZoom.toFloat()) }
        AlertDialog(
            onDismissRequest = { zoom = false },
            title = { Text(stringResource(R.string.panel_text_size)) },
            text = {
                Column {
                    Text(selectedZoom.toInt().toString() + "%")
                    GlassSlider(selectedZoom, { selectedZoom = it }, range = 50f..300f)
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    changeZoom(selectedZoom.toInt())
                    zoom = false
                }) { Text("Done") }
            },
            dismissButton = {
                TextButton(onClick = {
                    changeZoom(100)
                    zoom = false
                }) { Text(stringResource(R.string.panel_default_zoom)) }
            }
        )
    }

    if (folder != null) {
        AlertDialog(onDismissRequest = { folder = null }, title = { Text("Bookmark in folder") }, text = {
            OutlinedTextField(folder.orEmpty(), { folder = it }, singleLine = true, label = { Text("Folder name") })
        }, confirmButton = {
            TextButton(onClick = {
                val name = folder.orEmpty()
                folder = null
                pageUrl?.let { launchAction { library?.toggleBookmark(it, tab.title, name) } }
            }) { Text("Save") }
        }, dismissButton = { TextButton(onClick = { folder = null }) { Text("Cancel") } })
    }

    showHistoryOffsets?.let { options ->
        OverlaySurface(stringResource(R.string.panel_tab_history), preferences, Detent.Half, {}, { showHistoryOffsets = null }) {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                if (options.isEmpty()) SettingsHeading(stringResource(R.string.panel_no_history))
                options.forEach { (offset, title) ->
                    TextButton(onClick = {
                        showHistoryOffsets = null
                        tabs.goTo(offset)
                    }) { Text(title) }
                }
            }
        }
    }
    source?.let { html -> SourceDialog(html) { source = null } }
    if (forgetDomains.isNotEmpty() && library != null) {
        GlassDialog({ forgetDomains = emptyList() }, "Forget site data?", {
            Text("Clear cookies, storage, cache, and history for ${forgetDomains.joinToString()}. Tabs for these sites will close.")
        }) {
            TextButton(onClick = { forgetDomains = emptyList() }) { Text("Cancel") }
            TextButton(onClick = {
                val domains = forgetDomains
                forgetDomains = emptyList()
                closePanel()
                launchAction {
                    domains.forEach { domain ->
                        tabs.forgetSite(domain)
                        transientSound.keys.filter { it == domain || it.endsWith(".$domain") }.forEach(transientSound::remove)
                        library.forgetSite(domain)
                    }
                    notice("Site data cleared")
                }
            }) { Text("Forget") }
        }
    }
}

@Composable
private fun AddressBar(
    url: String?,
    title: String,
    progress: Int,
    editing: Boolean,
    address: TextFieldState,
    focus: FocusRequester,
    edit: () -> Unit,
    go: () -> Unit,
    close: () -> Unit,
    reload: () -> Unit,
    fullAddress: Boolean,
    searchEngine: SearchEngine,
    selectSearchEngine: (SearchEngine) -> Unit,
    favicon: Bitmap?,
    switchPosition: () -> Unit,
    shields: (() -> Unit)?,
    condensed: Boolean,
    collapsed: Boolean,
    count: Int?,
    viewTabs: () -> Unit,
    expand: () -> Unit
) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = if (condensed) 1.dp else 6.dp, vertical = if (editing) 6.dp else 0.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(if (condensed) 0.dp else 3.dp)
    ) {
        if (editing) {
            val colors = MaterialTheme.colorScheme
            BasicTextField(
                state = address,
                lineLimits = TextFieldLineLimits.SingleLine,
                modifier = Modifier.weight(1f).focusRequester(focus)
                    .revealDinoContent("address", distance = 0.dp, initialAlpha = .7f)
                    .semantics { contentDescription = "Search or enter address" },
                textStyle = MaterialTheme.typography.bodyLarge.copy(color = colors.onSurface),
                cursorBrush = SolidColor(colors.primary),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go, keyboardType = KeyboardType.Uri),
                onKeyboardAction = { go() },
                decorator = { field ->
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 48.dp)
                            .background(colors.onSurface.copy(alpha = .08f), GlassTokens.capsule).padding(horizontal = 14.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        DinoGlyph(Glyph.Search, colors.primary)
                        Box(Modifier.weight(1f)) {
                            if (address.text.isEmpty()) Text("Search or enter address", color = colors.onSurfaceVariant, maxLines = 1)
                            field()
                        }
                    }
                }
            )
            DinoIconButton(Glyph.Forward, "Go", onClick = go)
            DinoIconButton(Glyph.Close, "Close address editing", onClick = close)
        } else {
            val ink = MaterialTheme.colorScheme.onSurface
            val showEngine = url == null && !collapsed
            val leadingInset = when {
                showEngine -> 2.dp
                condensed -> 6.dp
                else -> 10.dp
            }
            val addressPlate = if (condensed) {
                Modifier
            } else {
                Modifier.padding(vertical = 3.dp)
                    .background(ink.copy(alpha = .055f), GlassTokens.capsule)
                    .border(.5.dp, ink.copy(alpha = .11f), GlassTokens.capsule)
            }
            Row(
                Modifier.weight(1f).heightIn(min = 48.dp).clip(GlassTokens.capsule)
                    .combinedClickable(
                        onClickLabel = if (collapsed) "Expand browser controls" else "Edit address",
                        onLongClickLabel = "Move address bar",
                        onClick = if (collapsed) expand else edit,
                        onLongClick = switchPosition
                    )
                    .then(addressPlate)
                    .padding(start = leadingInset, end = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(if (showEngine) 4.dp else DinoMetrics.compact)
            ) {
                if (showEngine) {
                    AddressSearchEngine(searchEngine, edit, selectSearchEngine)
                } else if (!condensed) {
                    Box(Modifier.size(24.dp), contentAlignment = Alignment.Center) {
                        if (favicon == null) {
                            DinoGlyph(Glyph.Globe, ink)
                        } else {
                            Image(remember(favicon) { favicon.asImageBitmap() }, contentDescription = null, modifier = Modifier.size(19.dp))
                        }
                    }
                }
                Text(
                    url?.let { if (fullAddress) it else Uri.parse(it).host } ?: stringResource(R.string.address_search_hint, searchEngine.label),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    style = MaterialTheme.typography.bodyMedium
                )
            }
            if (shields != null && count == null) DinoIconButton(Glyph.Shield, "Site information and Shields", onClick = shields)
            if (count != null) {
                GlassButton(viewTabs, Modifier.semantics { contentDescription = "$count open tabs" }) { Text(count.toString()) }
            }
            if (url != null && !condensed) {
                DinoIconButton(
                    if (progress < 100) Glyph.Stop else Glyph.Reload,
                    if (progress < 100) "Stop loading" else "Reload " + title,
                    onClick = reload
                )
            }
        }
    }
}

@Composable
private fun HistoryControl(glyph: Glyph, label: String, enabled: Boolean, click: () -> Unit, longClick: () -> Unit) {
    val palette = LocalDinoPalette.current
    Box(
        Modifier.size(DinoMetrics.touch).clip(RoundedCornerShape(DinoMetrics.pillRadius)).combinedClickable(
            enabled = enabled,
            onClickLabel = label,
            onLongClickLabel = label + " history",
            onClick = click,
            onLongClick = longClick
        ).semantics { contentDescription = label },
        contentAlignment = Alignment.Center
    ) {
        DinoGlyph(glyph, Color(if (enabled) palette.text else palette.muted).copy(alpha = if (enabled) 1f else 0.45f))
    }
}

@Composable
private fun HostedView(view: View?, modifier: Modifier) {
    AndroidView(factory = { FrameLayout(it) }, modifier = modifier, update = { frame ->
        if (frame.getChildAt(0) != view) {
            frame.removeAllViews()
            if (view != null) {
                (view.parent as? ViewGroup)?.removeView(view)
                frame.addView(view, FrameLayout.LayoutParams(-1, -1))
            }
        }
    }, onRelease = { it.removeAllViews() })
}

@Composable
private fun PageMessage(title: String, message: String, button: String, retry: () -> Unit) {
    Surface(modifier = Modifier.fillMaxSize().safeDrawingPadding()) {
        Column(
            Modifier.fillMaxSize().padding(DinoMetrics.screenMargin),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(title, style = MaterialTheme.typography.headlineSmall)
            Text(message, modifier = Modifier.padding(vertical = DinoMetrics.gutter))
            Button(onClick = retry) { Text(button) }
        }
    }
}

@Composable
private fun SourceDialog(html: String, close: () -> Unit) {
    var query by remember { mutableStateOf("") }
    val lines = remember(html, query) { html.lineSequence().filter { it.contains(query, ignoreCase = true) }.take(4000).toList() }
    AlertDialog(onDismissRequest = close, title = { Text("Page source") }, text = {
        Column {
            OutlinedTextField(query, { query = it }, singleLine = true, label = { Text("Search source") })
            SelectionContainer {
                Column(
                    Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState())
                        .horizontalScroll(rememberScrollState())
                ) {
                    Text(lines.joinToString("\n"), fontFamily = FontFamily.Monospace)
                }
            }
        }
    }, confirmButton = { TextButton(onClick = close) { Text("Done") } })
}

// Home can have no focused Compose child after a touch or tab switch. Dispatch
// shortcuts missed by the focus path only after Android has declined them.
@Composable
private fun Modifier.browserShortcuts(handle: (KeyEvent) -> Boolean): Modifier {
    val view = LocalView.current
    val current by rememberUpdatedState(handle)
    DisposableEffect(view) {
        val fallback = ViewCompat.OnUnhandledKeyEventListenerCompat { _, key ->
            (key.isCtrlPressed || key.isAltPressed || key.keyCode == android.view.KeyEvent.KEYCODE_F5) &&
                current(KeyEvent(key))
        }
        ViewCompat.addOnUnhandledKeyEventListener(view, fallback)
        onDispose { ViewCompat.removeOnUnhandledKeyEventListener(view, fallback) }
    }
    return onPreviewKeyEvent(handle)
}
