package com.shubh26000.dinobrowser.browser

import android.app.Activity
import android.app.DownloadManager
import android.app.role.RoleManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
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
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isAltPressed
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.shubh26000.dinobrowser.data.BrowserData
import com.shubh26000.dinobrowser.data.BrowserRepository
import com.shubh26000.dinobrowser.data.MotionMode
import com.shubh26000.dinobrowser.data.PanelTile
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.SitePreferences
import com.shubh26000.dinobrowser.data.SoundOutput
import com.shubh26000.dinobrowser.data.ToolbarSlot
import com.shubh26000.dinobrowser.data.withSite
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.DinoIconButton
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.Glyph
import com.shubh26000.dinobrowser.ui.LocalDinoPalette
import kotlin.coroutines.resume
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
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
    val actions = remember { PageActions(context) }
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    val latestData by rememberUpdatedState(data)
    val keyboard = LocalSoftwareKeyboardController.current
    val focus = remember { FocusRequester() }
    var page by rememberSaveable { mutableStateOf(BrowserPage.Browser) }
    var editing by remember { mutableStateOf(false) }
    var address by remember { mutableStateOf(TextFieldValue("")) }
    var overlay by rememberSaveable { mutableStateOf<BrowserOverlay?>(null) }
    var detent by rememberSaveable { mutableStateOf(Detent.Half) }
    var targetSetting by rememberSaveable { mutableStateOf<String?>(null) }
    var confirmCloseOthers by remember { mutableStateOf(false) }
    var confirmReset by remember { mutableStateOf(false) }
    var pendingDownload by remember { mutableStateOf<BrowserDownload?>(null) }
    var authenticatedDownload by remember { mutableStateOf<BrowserDownload?>(null) }
    val menuFocus = remember { FocusRequester() }
    var menuAnchor by remember { mutableStateOf<Rect?>(null) }
    var restoreMenuFocus by remember { mutableStateOf(false) }
    var findQuery by remember { mutableStateOf<String?>(null) }
    var zoom by remember { mutableStateOf(false) }
    var folder by remember { mutableStateOf<String?>(null) }
    var showHistoryOffsets by remember { mutableStateOf<List<Pair<Int, String>>?>(null) }
    var source by remember { mutableStateOf<String?>(null) }
    var archiveTab by remember { mutableStateOf<String?>(null) }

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
            temporaryPrefs = change(temporaryPrefs)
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
                    notice(context.getString(R.string.private_downloads))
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
                    if (latestData.preferences.askDownloads) pendingDownload = transfer else beginDownload(transfer)
                }
            },
            onPopupBlocked = { notice("Dino blocked an unrequested popup") },
            privateProfile = privateProfile
        )
    }
    val tab = tabs.active
    val detectedOutput = currentSoundOutput()
    MediaLifecycle(tabs, activity, data.preferences.soundBackground && !privateMode)
    if (!privateMode) AndroidMediaControls(activity, tab, data.preferences.mediaNotification)
    if (!privateMode) MediaPermissionPrompt(context, tabs)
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
    fun open(url: String) {
        doneEditing()
        page = BrowserPage.Browser
        tabs.open(url)
    }
    fun settings(path: String? = null) {
        doneEditing()
        overlay = null
        targetSetting = path
        page = BrowserPage.Settings
    }
    fun openPanel() {
        if (!editing) overlay = BrowserOverlay.Panel
    }
    fun closePanel() {
        overlay = null
        restoreMenuFocus = page == BrowserPage.Browser && !editing
    }
    fun edit() {
        page = BrowserPage.Browser
        val url = pageUrl.orEmpty()
        address = TextFieldValue(url, TextRange(0, url.length))
        editing = true
    }
    fun submit(input: String) {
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
    fun newTab() {
        doneEditing()
        if (tabs.newTab() == null) notice("Close a tab before opening another") else page = BrowserPage.Browser
    }
    fun closeTab(target: WebTab) {
        if (privateMode && tabs.tabs.size == 1) {
            quit()
            return
        }
        val undoable = !target.atHome && target.url != null
        tabs.close(target)
        if (undoable) {
            scope.launch {
                if (snackbar.showSnackbar("Tab closed", actionLabel = "Undo") == SnackbarResult.ActionPerformed) {
                    tabs.undoClose()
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

    BackHandler(
        enabled = editing ||
            findQuery != null ||
            page != BrowserPage.Browser ||
            !tab.atHome ||
            tabs.fullscreen != null ||
            tabs.tabs.size > 1 ||
            source != null
    ) {
        if (!dismissBack() && tabs.tabs.size > 1) closeTab(tab)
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
                if (tabs.newTab(it) != null) page = BrowserPage.Browser else open(it)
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
        FullscreenVideo(activity, !privateMode && data.preferences.pictureInPicture) {
            HostedView(fullscreen, Modifier.fillMaxSize().background(Color.Black))
        }
        return
    }
    val palette = LocalDinoPalette.current
    val uiConfiguration = LocalConfiguration.current
    val inlineToolbar = uiConfiguration.screenWidthDp >= 600 || uiConfiguration.screenWidthDp > uiConfiguration.screenHeightDp
    val chromeVisible = !data.preferences.hideToolbars || !tab.chromeHidden || tab.atHome || editing || overlay != null
    val showChrome = if (data.preferences.motion == MotionMode.System) expandVertically() else EnterTransition.None
    val hideChrome = if (data.preferences.motion == MotionMode.System) shrinkVertically() else ExitTransition.None
    val themeTarget = tab.siteColor?.takeIf { data.preferences.matchSiteColors && pageUrl != null }
    val chrome by animateColorAsState(
        themeTarget?.let { lerp(Color(palette.surface), Color(it), .15f) } ?: Color(palette.surface),
        tween(if (data.preferences.motion == MotionMode.System) DinoMetrics.CHROME_MILLIS else 0),
        label = "site chrome"
    )
    val suggestions = if (data.preferences.suggestions && editing && address.text.isNotBlank()) {
        val query = address.text.trim()
        (
            tabs.tabs.mapNotNull { other ->
                other.url?.takeIf { !other.atHome && (other.title.contains(query, true) || it.contains(query, true)) }
                    ?.let { Triple(other.title, it, other) }
            }.take(3) + (data.bookmarks.map { it.title to it.url } + data.history.take(60).map { it.title to it.url })
                .filter { (title, url) -> title.contains(query, true) || url.contains(query, true) }
                .map { (title, url) -> Triple(title, url, null) }
            ).distinctBy { it.second }.take(5)
    } else {
        emptyList()
    }

    val toolbar: @Composable () -> Unit = {
        AddressBar(
            pageUrl, tab.title, tab.progress, editing, address, { address = it }, focus, ::edit,
            { submit(address.text) }, ::doneEditing, tabs::reload, data.preferences.fullAddress
        )
        if (editing) {
            Column(Modifier.fillMaxWidth().heightIn(max = 240.dp).verticalScroll(rememberScrollState())) {
                if (address.text.isNotBlank()) {
                    TextButton(onClick = { submit(address.text) }) {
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

    val preferences = data.preferences
    val rememberMenu = { overlay = BrowserOverlay.Panel }
    val host = siteHost(pageUrl)
    val site = preferences.sites[host] ?: SitePreferences()
    val transientSound = remember { androidx.compose.runtime.mutableStateMapOf<String, SitePreferences>() }
    val siteSound = if (preferences.rememberEqualizer) {
        site
    } else {
        transientSound[host]?.let { site.copy(equalizer = it.equalizer, bands = it.bands) } ?: site.copy(equalizer = false)
    }
    val selectedOutput = preferences.soundOutput.takeUnless { it == SoundOutput.Auto } ?: detectedOutput
    var compare by remember(tab.id, host) { mutableStateOf(false) }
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
    LaunchedEffect(
        tab.web,
        pageUrl,
        readyForSound,
        sound,
        compare,
        preferences.soundEnabled,
        preferences.soundLimiter,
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
            compare = false
            previewBands = null
        }
    }
    val policy = ShieldPolicy.resolve(preferences, site)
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
    val useDefault: (() -> Unit)? = if (!privateMode &&
        Build.VERSION.SDK_INT >= 29 &&
        roleManager?.isRoleAvailable(RoleManager.ROLE_BROWSER) == true &&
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
        if (privateMode && target in setOf(BrowserPage.History, BrowserPage.Bookmarks, BrowserPage.Downloads)) return
        overlay = null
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
        pageUrl?.let { launchAction { actions.share(it) } }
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
            SettingCommand.Filters -> if (!privateMode) overlay = BrowserOverlay.Filters else Unit
            SettingCommand.Diagnostics -> if (!privateMode) overlay = BrowserOverlay.Diagnostics else Unit
            SettingCommand.Presets -> if (!privateMode) overlay = BrowserOverlay.Presets else Unit
            SettingCommand.GestureSetup -> overlay = BrowserOverlay.GestureSetup
            SettingCommand.Permissions -> if (!privateMode) {
                launchAction {
                    context.startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.packageName)))
                }
            } else {
                Unit
            }
            SettingCommand.Session -> Unit
        }
    }

    val groups = (
        listOf(
            ActionGroup(
                R.string.panel_navigate,
                listOf(
                    ControlAction(R.string.panel_newtab, Glyph.Add, closeThen(::newTab), shortcut = "Ctrl+T"),
                    ControlAction(R.string.panel_recent, Glyph.Tabs, { navigatePage(BrowserPage.Tabs) }),
                    ControlAction(R.string.panel_reopen, Glyph.Reload, closeThen { if (!tabs.undoClose()) notice(context.getString(R.string.panel_no_reopen)) }, tabs.canReopen),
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
                R.string.panel_library -> null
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
        ToolbarSlot.Home to ControlAction(R.string.panel_start, Glyph.Home, tabs::home, detail = { overlay = BrowserOverlay.Toolbar }),
        ToolbarSlot.Bookmark to ControlAction(if (bookmark) R.string.panel_remove_bookmark else R.string.panel_add_bookmark, Glyph.Bookmark, ::setBookmark, hasSite && !privateMode),
        ToolbarSlot.Share to ControlAction(R.string.panel_share, Glyph.Share, ::pageShare, hasSite),
        ToolbarSlot.Shields to ControlAction(R.string.panel_shields, Glyph.Shield, { overlay = BrowserOverlay.Shields }, hasSite),
        ToolbarSlot.Sound to ControlAction(R.string.panel_sound, Glyph.Speaker, { overlay = BrowserOverlay.Sound }, hasSite && soundAvailable),
        ToolbarSlot.Downloads to ControlAction(R.string.panel_downloads, Glyph.Download, { navigatePage(BrowserPage.Downloads) }, !privateMode),
        ToolbarSlot.Tabs to ControlAction(R.string.panel_tabs, Glyph.Tabs, { navigatePage(BrowserPage.Tabs) }, detail = { overlay = BrowserOverlay.Tabs }),
        ToolbarSlot.Menu to ControlAction(R.string.browser_menu, Glyph.Menu, rememberMenu, detail = { settings() })
    )
    val controls: @Composable (Modifier) -> Unit = { modifier ->
        ControlToolbar(
            preferences, tabs.tabs.size, activeDownload || advanced.updateReady, toolbarActions, menuFocus, { menuAnchor = it }, ::openPanel, tabs::adjacent,
            { overlay = BrowserOverlay.Toolbar }, modifier
        )
    }

    fun flag(value: Boolean) = context.getString(if (value) R.string.panel_on else R.string.panel_off)
    val tileControls = preferences.tiles.map { tile ->
        fun tile(icon: Glyph, enabled: Boolean = true, state: String? = null, detail: (() -> Unit)? = null, action: () -> Unit) = TileControl(tile, ControlAction(tile.title(), icon, action, enabled, detail = detail), state)
        when (tile) {
            PanelTile.Sound -> tile(
                Glyph.Speaker,
                hasSite && tabs.canMute,
                context.getString(if (tab.muted) R.string.panel_muted_state else R.string.panel_unmuted_state)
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
                context.getString(if (tab.desktop) R.string.panel_desktop else R.string.panel_mobile),
                { settings("site-settings/desktop-default") },
                ::requestDesktop
            )
            PanelTile.Mute -> tile(Glyph.Speaker, hasSite && tabs.canMute, flag(tab.muted), { overlay = BrowserOverlay.Sound }) {
                changeSite { it.copy(muted = !tab.muted) }
            }.copy(reason = if (tabs.canMute) R.string.panel_unavailable else R.string.panel_sound_unsupported)
            PanelTile.Find -> tile(Glyph.Search, hasSite, action = closeThen { findQuery = "" })
            PanelTile.Bookmark -> tile(Glyph.Bookmark, hasSite && !privateMode, flag(bookmark), { navigatePage(BrowserPage.Bookmarks) }, ::setBookmark)
            PanelTile.Zoom -> tile(Glyph.Search, hasSite, tab.textZoom.toString() + "%", action = closeThen { zoom = true })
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

    Scaffold(
        modifier = Modifier.fillMaxSize().background(if (preferences.tintSystemBars) chrome else Color(palette.background))
            .windowInsetsPadding(WindowInsets.systemBars.union(WindowInsets.displayCutout))
            .then(if (overlay == null) Modifier.imePadding() else Modifier)
            .onPreviewKeyEvent { event ->
                if (event.type != KeyEventType.KeyDown || !preferences.keyboardShortcuts) return@onPreviewKeyEvent false
                when {
                    event.key == Key.Escape -> dismissBack()
                    event.isAltPressed && event.key == Key.DirectionLeft -> tabs.back()
                    event.isAltPressed && event.key == Key.DirectionRight -> {
                        tabs.forward()
                        true
                    }
                    event.isCtrlPressed && event.key == Key.L -> {
                        edit()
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
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            if (page != BrowserPage.Browser) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    DinoIconButton(Glyph.Back, "Return to browser") { page = BrowserPage.Browser }
                    Text(page.title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                    if (page == BrowserPage.Tabs) DinoIconButton(Glyph.Add, "New tab", onClick = ::newTab)
                }
            } else if (inlineToolbar) {
                AnimatedVisibility(chromeVisible, enter = showChrome, exit = hideChrome) {
                    Surface(color = chrome) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) { toolbar() }
                            if (!editing) controls(Modifier.width(248.dp))
                        }
                    }
                }
            } else if (!preferences.bottomAddressBar) {
                AnimatedVisibility(chromeVisible, enter = showChrome, exit = hideChrome) { Surface(color = chrome) { Column { toolbar() } } }
            }
        },
        bottomBar = {
            if (page == BrowserPage.Browser && !inlineToolbar) {
                AnimatedVisibility(chromeVisible, enter = showChrome, exit = hideChrome) {
                    Surface(color = chrome) {
                        Column {
                            if (preferences.bottomAddressBar) toolbar()
                            if (!editing) controls(Modifier.fillMaxWidth())
                        }
                    }
                }
            }
        }
    ) { insets ->
        val body = Modifier.fillMaxSize().padding(insets)
        when (page) {
            BrowserPage.Browser -> Column(body) {
                if (uiConfiguration.screenWidthDp >= 600 && !editing) {
                    TabStrip(tabs, { tabs.select(it) }, ::newTab)
                }
                if (findQuery != null) {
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
                if (tab.progress < 100 && !tab.atHome) {
                    LinearProgressIndicator(progress = { tab.progress / 100f }, modifier = Modifier.fillMaxWidth())
                }
                when {
                    tab.atHome -> if (privateMode) {
                        PageMessage(context.getString(R.string.private_title), context.getString(R.string.private_summary), context.getString(R.string.private_search), ::edit)
                    } else {
                        val blocked by tabs.blockedRequests.collectAsState()
                        BrowserStart(data, ::edit, ::open, { overlay = BrowserOverlay.Start }, blocked)
                    }
                    tab.error != null -> PageMessage("This page couldn’t load", tab.error.orEmpty(), "Reload page", tabs::reload)
                    else -> HostedView(tab.web, Modifier.fillMaxSize())
                }
            }
            BrowserPage.Tabs -> TabBoard(tabs, {
                tabs.select(it)
                page = BrowserPage.Browser
            }, ::closeTab, body, preferences.tabList)
            BrowserPage.Settings -> SettingsScreen(
                preferences,
                targetSetting,
                { targetSetting = it },
                ::updatePreferences,
                ::settingCommand,
                body,
                showUpdates = advanced.updateScreen != null,
                privateMode = privateMode
            )
            else -> LibraryScreen(
                page, data, downloads, ::open,
                { launchAction { library?.deleteBookmark(it.id) } },
                { launchAction { library?.deleteVisit(it) } },
                { from, until -> launchAction { library?.deleteVisits(from, until) } },
                { action, id ->
                    launchAction {
                        when (action) {
                            0 -> actions.openDownload(id)
                            1 -> actions.shareDownload(id)
                            2 -> actions.deleteDownload(id)
                        }
                    }
                },
                body
            )
        }
    }

    when (overlay) {
        BrowserOverlay.Start -> if (library != null) {
            StartCustomization(
                data,
                ::updatePreferences,
                { edit -> launchAction { library.changeShortcuts(edit) } },
                { launchAction { library.restoreShortcuts() } },
                ::closePanel
            )
        }
        BrowserOverlay.GestureSetup -> GestureSetup(preferences, { distance ->
            updatePreferences { it.copy(gestureDistance = distance, pageGestures = true) }
            closePanel()
        }, ::closePanel)
        BrowserOverlay.Filters -> if (!privateMode) FilterPanel(preferences, ::updatePreferences, ::closePanel)
        BrowserOverlay.Diagnostics -> if (!privateMode) {
            val stats by tab.visit.collectAsState()
            DiagnosticsPanel(preferences, "Tabs: ${tabs.tabs.size}\nBlocked on current page: ${stats.blocked}\nAudio output: ${selectedOutput.name}\nGesture distance: ${preferences.gestureDistance} dp", tab.console, ::closePanel)
        }
        BrowserOverlay.Presets -> if (!privateMode) PresetPanel(preferences, detectedOutput, siteSound.bands.takeIf { hasSite }, ::updatePreferences, ::closePanel)
        BrowserOverlay.Panel -> {
            val stats by tab.visit.collectAsState()
            BrowserControlPanel(
                preferences, pageUrl, tab.favicon, policy, stats, tab.muted, soundAvailable,
                downloads, detent, { detent = it }, tileControls, groups, tab.textZoom, ::changeZoom, closeThen { zoom = true },
                { overlay = BrowserOverlay.Shields }, { overlay = BrowserOverlay.Sound }, { overlay = BrowserOverlay.Tiles },
                { path -> settings(path) }, useDefault, ::closePanel, anchor = menuAnchor,
                secure = pageUrl?.startsWith("https:") == true && tab.error == null && tab.progress == 100,
                privateMode = privateMode, hasUpdates = advanced.updateScreen != null, offerUpdate = if (advanced.updateReady) ({ overlay = BrowserOverlay.Updates }) else null
            )
        }
        BrowserOverlay.Toolbar, BrowserOverlay.Tiles -> PanelEditor(overlay == BrowserOverlay.Toolbar, preferences, ::updatePreferences, ::closePanel)
        BrowserOverlay.Shields -> if (host != null) {
            val stats by tab.visit.collectAsState()
            ShieldsSheet(preferences, host, stats, ::closePanel, { settings("shields/enabled") }, ::changeSite, tabs::reload)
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
                compare, { compare = it }, if (!privateMode) ({ overlay = BrowserOverlay.Presets }) else null,
                { settings("sound/enabled") }, ::closePanel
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
                    library.resetLibrary()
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
        ConfirmChange(R.string.panel_download_confirm, null, { pendingDownload = null }, R.string.panel_download_start) {
            pendingDownload = null
            beginDownload(transfer)
        }
    }

    if (zoom) {
        AlertDialog(onDismissRequest = { zoom = false }, title = { Text("Page text size") }, text = {
            Column {
                Text(tab.textZoom.toString() + "%")
                Slider(value = tab.textZoom.toFloat(), onValueChange = { tabs.zoom(it.toInt()) }, valueRange = 50f..300f, onValueChangeFinished = { changeZoom(tab.textZoom) })
            }
        }, confirmButton = { TextButton(onClick = { zoom = false }) { Text("Done") } })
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
}

@Composable
private fun AddressBar(
    url: String?,
    title: String,
    progress: Int,
    editing: Boolean,
    address: TextFieldValue,
    change: (TextFieldValue) -> Unit,
    focus: FocusRequester,
    edit: () -> Unit,
    go: () -> Unit,
    close: () -> Unit,
    reload: () -> Unit,
    fullAddress: Boolean
) {
    val palette = LocalDinoPalette.current
    Row(
        Modifier.fillMaxWidth().padding(horizontal = DinoMetrics.gutter, vertical = DinoMetrics.compact),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(DinoMetrics.compact)
    ) {
        if (editing) {
            OutlinedTextField(
                address,
                change,
                singleLine = true,
                modifier = Modifier.weight(1f).focusRequester(focus),
                placeholder = { Text("Search or enter address") },
                keyboardOptions = KeyboardOptions(
                    imeAction = ImeAction.Go,
                    keyboardType = KeyboardType.Uri
                ),
                keyboardActions = KeyboardActions(onGo = { go() })
            )
            DinoIconButton(Glyph.Forward, "Go", onClick = go)
            DinoIconButton(Glyph.Close, "Close address editing", onClick = close)
        } else {
            Row(
                Modifier.weight(1f).heightIn(min = DinoMetrics.addressHeight).clip(RoundedCornerShape(DinoMetrics.pillRadius))
                    .background(Color(palette.raised)).clickable(onClickLabel = "Edit address", onClick = edit)
                    .padding(horizontal = DinoMetrics.gutter),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(DinoMetrics.compact)
            ) {
                DinoGlyph(if (url == null) Glyph.Search else Glyph.Globe, Color(palette.accent))
                Text(url?.let { if (fullAddress) it else Uri.parse(it).host } ?: "Search or enter address", maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (url != null) {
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
