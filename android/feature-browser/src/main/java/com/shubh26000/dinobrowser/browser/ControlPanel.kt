package com.shubh26000.dinobrowser.browser

import android.app.DownloadManager
import android.graphics.Bitmap
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AssistChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import com.shubh26000.dinobrowser.data.MotionMode
import com.shubh26000.dinobrowser.data.PanelTile
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.ToolbarSlot
import com.shubh26000.dinobrowser.glass.GlassButton
import com.shubh26000.dinobrowser.glass.GlassSlider
import com.shubh26000.dinobrowser.glass.GlassSurface
import com.shubh26000.dinobrowser.glass.GlassTokens
import com.shubh26000.dinobrowser.glass.LocalGlassQuality
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.Glyph
import kotlin.math.abs

internal enum class Detent(val fraction: Float, val label: Int) {
    Peek(.45f, R.string.panel_peek),
    Half(.70f, R.string.panel_half),
    Full(.95f, R.string.panel_full)
}

internal data class ControlAction(
    val title: Int,
    val icon: Glyph,
    val action: () -> Unit,
    val available: Boolean = true,
    val shortcut: String? = null,
    val detail: (() -> Unit)? = null
)

internal fun ControlAction.menuId(context: android.content.Context): String = when (title) {
    R.string.panel_remove_bookmark -> "panel_add_bookmark"
    R.string.browser_update_ready -> "extra_updates_check_title"
    R.string.panel_stop -> "panel_reload"
    else -> context.resources.getResourceEntryName(title)
}

internal data class TileControl(val tile: PanelTile, val action: ControlAction, val state: String? = null, val reason: Int = R.string.panel_unavailable)
internal data class ActionGroup(val title: Int, val actions: List<ControlAction>)

internal fun ToolbarSlot.title() = when (this) {
    ToolbarSlot.Back -> R.string.panel_back
    ToolbarSlot.Forward -> R.string.panel_forward
    ToolbarSlot.Reload -> R.string.panel_reload
    ToolbarSlot.NewTab -> R.string.panel_newtab
    ToolbarSlot.Home -> R.string.panel_start
    ToolbarSlot.Bookmark -> R.string.panel_add_bookmark
    ToolbarSlot.Share -> R.string.panel_share
    ToolbarSlot.Shields -> R.string.panel_shields
    ToolbarSlot.Sound -> R.string.panel_sound
    ToolbarSlot.Downloads -> R.string.panel_downloads
    ToolbarSlot.Tabs -> R.string.panel_tabs
    ToolbarSlot.Menu -> R.string.browser_menu
}

internal fun ToolbarSlot.glyph() = when (this) {
    ToolbarSlot.Back -> Glyph.Back
    ToolbarSlot.Forward -> Glyph.Forward
    ToolbarSlot.Reload -> Glyph.Reload
    ToolbarSlot.NewTab -> Glyph.Add
    ToolbarSlot.Home -> Glyph.Home
    ToolbarSlot.Bookmark -> Glyph.Bookmark
    ToolbarSlot.Share -> Glyph.Share
    ToolbarSlot.Shields -> Glyph.Shield
    ToolbarSlot.Sound -> Glyph.Speaker
    ToolbarSlot.Downloads -> Glyph.Download
    ToolbarSlot.Tabs -> Glyph.Tabs
    ToolbarSlot.Menu -> Glyph.Menu
}

internal fun PanelTile.title() = when (this) {
    PanelTile.Shields -> R.string.panel_shields
    PanelTile.Sound -> R.string.panel_sound
    PanelTile.Https -> R.string.pref_shields_https_first_title
    PanelTile.Desktop -> R.string.panel_desktop_site
    PanelTile.Mute -> R.string.panel_muted
    PanelTile.Find -> R.string.panel_find
    PanelTile.Bookmark -> R.string.panel_add_bookmark
    PanelTile.Zoom -> R.string.panel_text_size
    PanelTile.Save -> R.string.panel_save
    PanelTile.Print -> R.string.panel_print
    PanelTile.SiteData -> R.string.pref_shields_keep_site_data_title
    PanelTile.Share -> R.string.panel_share
    PanelTile.HomeShortcut -> R.string.panel_home_shortcut
    PanelTile.Tracking -> R.string.pref_shields_tracking_parameters_title
    PanelTile.History -> R.string.panel_history
    PanelTile.Theme -> R.string.pref_appearance_site_colors_title
}

@Composable
internal fun ControlToolbar(
    preferences: Preferences,
    count: Int,
    notification: Boolean,
    actions: Map<ToolbarSlot, ControlAction>,
    menuFocus: FocusRequester,
    menuAnchor: (Rect) -> Unit,
    openPanel: () -> Unit,
    switchTab: (Int) -> Unit,
    customize: () -> Unit,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
    dock: Boolean = false,
    menuOpen: Boolean = false,
    tabAnchor: ((ToolbarSlot, Rect) -> Unit)? = null
) {
    val currentOpen by rememberUpdatedState(openPanel)
    val currentSwitch by rememberUpdatedState(switchTab)
    val currentCustomize by rememberUpdatedState(customize)
    val haptic = LocalHapticFeedback.current
    val direction = LocalLayoutDirection.current
    val slots = if (compact) listOf(ToolbarSlot.Back, ToolbarSlot.Tabs, ToolbarSlot.Menu) else preferences.toolbar
    var lastUsed by rememberSaveable { mutableStateOf<ToolbarSlot?>(null) }
    val focusSlot = if (menuOpen) ToolbarSlot.Menu else lastUsed ?: ToolbarSlot.NewTab
    BoxWithConstraints(
        modifier.height(if (dock) browserDockHeight else GlassTokens.toolbar).pointerInput(preferences.haptic) {
            detectTapGestures(onLongPress = {
                if (preferences.haptic) haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                currentCustomize()
            })
        }.pointerInput(preferences.swipePanel, preferences.swipeTabs, direction) {
            var x = 0f
            var y = 0f
            val minimum = 44.dp.toPx()
            detectDragGestures(
                onDragStart = {
                    x = 0f
                    y = 0f
                },
                onDragEnd = {
                    if (preferences.swipePanel && -y > minimum && -y > abs(x)) currentOpen()
                    if (preferences.swipeTabs && abs(x) > minimum && abs(x) > abs(y)) {
                        val delta = if (x < 0f) 1 else -1
                        currentSwitch(if (direction == LayoutDirection.Ltr) delta else -delta)
                    }
                },
                onDrag = { change, amount ->
                    change.consume()
                    x += amount.x
                    y += amount.y
                }
            )
        }
    ) {
        val lens = slots.indexOf(focusSlot)
        if (dock && lens >= 0) {
            val slotWidth = maxWidth / slots.size
            val offset by animateDpAsState(
                slotWidth * lens + 3.dp,
                if (LocalGlassQuality.current.motion) spring(.86f, 540f) else snap(),
                label = "browser dock highlight"
            )
            Box(
                Modifier.align(Alignment.CenterStart).offset(x = offset).width((slotWidth - 6.dp).coerceAtLeast(0.dp)).height(44.dp)
                    .background(MaterialTheme.colorScheme.primary.copy(alpha = .16f), GlassTokens.capsule)
                    .border(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = .18f), GlassTokens.capsule)
            )
        }
        Row(Modifier.fillMaxWidth().align(Alignment.Center), verticalAlignment = Alignment.CenterVertically) {
            slots.forEach { slot ->
                val action = actions.getValue(slot)
                val label = if (slot == ToolbarSlot.Tabs) pluralStringResource(R.plurals.open_tab_count, count, count) else stringResource(action.title)
                val modifierForSlot = when (slot) {
                    ToolbarSlot.Menu -> Modifier.focusRequester(menuFocus).onGloballyPositioned { menuAnchor(it.boundsInWindow()) }
                    ToolbarSlot.Tabs, ToolbarSlot.NewTab -> Modifier.onGloballyPositioned { tabAnchor?.invoke(slot, it.boundsInWindow()) }
                    else -> Modifier
                }
                Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                    PressControl(
                        action.copy(action = {
                            lastUsed = slot
                            action.action()
                        }),
                        label,
                        preferences,
                        modifierForSlot
                    ) {
                        if (slot == ToolbarSlot.Tabs) {
                            Surface(
                                shape = RoundedCornerShape(6.dp),
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary),
                                color = MaterialTheme.colorScheme.surfaceVariant
                            ) {
                                Text(
                                    if (count > 99) "99+" else count.toString(),
                                    modifier = Modifier.padding(horizontal = 5.dp),
                                    style = MaterialTheme.typography.labelMedium
                                )
                            }
                        } else {
                            DinoGlyph(action.icon, MaterialTheme.colorScheme.onSurface.copy(alpha = if (action.available) 1f else .4f))
                        }
                        if (slot == ToolbarSlot.Menu && notification) {
                            Box(Modifier.align(Alignment.TopEnd).padding(8.dp).size(7.dp).background(MaterialTheme.colorScheme.primary, CircleShape))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PressControl(action: ControlAction, label: String, p: Preferences, modifier: Modifier, content: @Composable BoxScope.() -> Unit) {
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed && LocalGlassQuality.current.motion) 1.035f else 1f, spring(.6f, 550f), label = "press")
    val haptic = LocalHapticFeedback.current
    Box(
        modifier.size(48.dp).graphicsLayer {
            scaleX = scale
            scaleY = scale
        }.clip(CircleShape)
            .combinedClickable(
                interactionSource = source,
                indication = LocalIndication.current,
                enabled = action.available,
                role = Role.Button,
                onClick = action.action,
                onLongClick = action.detail?.let { detail ->
                    {
                        if (p.haptic) haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        detail()
                    }
                }
            )
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
        content = content
    )
}

@Composable
internal fun OverlaySurface(
    title: String,
    preferences: Preferences,
    detent: Detent,
    onDetent: (Detent) -> Unit,
    dismiss: () -> Unit,
    anchored: Boolean = true,
    anchor: Rect? = null,
    docked: Boolean = false,
    backdrop: com.shubh26000.dinobrowser.glass.GlassBackdrop? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    val config = LocalConfiguration.current
    val side = config.screenWidthDp > config.screenHeightDp && config.smallestScreenWidthDp < 600
    val wide = config.screenWidthDp >= 600 && !side
    val motion = preferences.motion.takeIf { android.animation.ValueAnimator.areAnimatorsEnabled() } ?: MotionMode.Off
    val closeLabel = stringResource(R.string.panel_close)
    Dialog(onDismissRequest = dismiss, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        val parent = LocalView.current.parent as? DialogWindowProvider
        SideEffect { parent?.window?.setDimAmount(0f) }
        var ready by remember { mutableStateOf(false) }
        LaunchedEffect(Unit) { ready = true }
        val entrance by animateFloatAsState(
            if (ready || motion == MotionMode.Off) 1f else 0f,
            if (motion == MotionMode.System) spring(.82f, 420f) else tween(if (motion == MotionMode.Off) 0 else 100),
            label = "panel entrance"
        )
        Box(Modifier.fillMaxSize()) {
            Box(
                Modifier.fillMaxSize().background(Color.Black.copy(alpha = (if (docked) .22f else .4f) * entrance.coerceIn(0f, 1f))).clickable(onClick = dismiss).semantics {
                    contentDescription = closeLabel
                }
            )
            BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding().imePadding()) {
                val density = LocalDensity.current
                val dockedPhone = docked && !wide && !side
                val aboveDock = if (dockedPhone && WindowInsets.ime.getBottom(density) == 0) browserDockHeight + browserDockGap + 4.dp else 8.dp
                val wanted = if (wide) {
                    maxHeight * .80f
                } else if (side) {
                    maxHeight
                } else {
                    val fraction = if (dockedPhone && detent == Detent.Half) .82f else detent.fraction
                    (maxHeight * fraction).coerceAtMost((maxHeight - aboveDock).coerceAtLeast(0.dp))
                }
                val height by animateDpAsState(wanted, if (motion == MotionMode.System) spring(stiffness = 370f) else tween(0), label = "panel height")
                val placement = if (wide && anchored) {
                    Alignment.TopEnd
                } else if (side) {
                    Alignment.CenterEnd
                } else if (dockedPhone) {
                    Alignment.BottomEnd
                } else {
                    Alignment.BottomCenter
                }
                val width = if (wide) {
                    Modifier.width(380.dp)
                } else if (side) {
                    Modifier.width(360.dp)
                } else if (dockedPhone) {
                    Modifier.width((maxWidth * if (density.fontScale >= 1.5f) .94f else .82f).coerceAtLeast(252.dp).coerceAtMost((maxWidth - 12.dp).coerceAtLeast(0.dp)))
                } else {
                    Modifier.fillMaxWidth()
                }
                val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
                val topInset = WindowInsets.statusBars.getTop(density)
                val top = with(density) { anchor?.let { (it.bottom - topInset).toDp() } }
                    ?.coerceIn(8.dp, (maxHeight * .17f).coerceAtLeast(8.dp)) ?: 60.dp
                val end = with(density) { anchor?.let { if (rtl) it.left.toDp() else maxWidth - it.right.toDp() } }
                    ?.coerceIn(8.dp, (maxWidth - 388.dp).coerceAtLeast(8.dp)) ?: 8.dp
                val layout = Modifier.align(placement).then(
                    when {
                        wide && anchored -> Modifier.padding(top = top, end = end)
                        dockedPhone -> Modifier.padding(end = GlassTokens.margin)
                        else -> Modifier
                    }
                )
                val detentName = stringResource(R.string.panel_detent, stringResource(detent.label))
                val focus = remember { FocusRequester() }
                LaunchedEffect(Unit) { focus.requestFocus() }
                val anchorFraction = with(density) { anchor?.center?.x?.div(maxWidth.toPx().coerceAtLeast(1f))?.coerceIn(.05f, .95f) }
                GlassSurface(
                    layout.then(width).padding(horizontal = if (wide || side || dockedPhone) 0.dp else GlassTokens.margin)
                        .padding(bottom = if (wide || side) 0.dp else aboveDock).height(height).graphicsLayer {
                            val progress = entrance.coerceIn(0f, 1f)
                            alpha = progress
                            if (motion == MotionMode.System) {
                                transformOrigin = TransformOrigin(if (dockedPhone) (if (rtl) .12f else .88f) else anchorFraction ?: .5f, if (wide) 0f else 1f)
                                scaleX = .85f + .15f * progress
                                scaleY = .78f + .22f * progress
                                if (!wide && !side) translationY = 34.dp.toPx() * (1f - progress)
                            }
                        }.semantics { paneTitle = title },
                    backdrop = backdrop,
                    shape = when {
                        side -> RoundedCornerShape(topStart = 22.dp, bottomStart = 22.dp)
                        dockedPhone -> RoundedCornerShape(24.dp)
                        else -> GlassTokens.sheet
                    }
                ) {
                    Column(Modifier.fillMaxSize()) {
                        if (!wide && !side) {
                            val activeDetent by rememberUpdatedState(detent)
                            val select by rememberUpdatedState(onDetent)
                            val close by rememberUpdatedState(dismiss)
                            Box(
                                Modifier.fillMaxWidth().height(if (dockedPhone) 20.dp else 28.dp).pointerInput(Unit) {
                                    var delta = 0f
                                    val threshold = 25.dp.toPx()
                                    detectVerticalDragGestures(
                                        onDragStart = { delta = 0f },
                                        onDragEnd = {
                                            if (delta < -threshold) select(Detent.entries[(activeDetent.ordinal + 1).coerceAtMost(2)])
                                            if (delta > threshold) {
                                                if (activeDetent == Detent.Peek) close() else select(Detent.entries[activeDetent.ordinal - 1])
                                            }
                                        },
                                        onVerticalDrag = { change, dy ->
                                            change.consume()
                                            delta += dy
                                        }
                                    )
                                }.clickable { onDetent(Detent.entries[(detent.ordinal + 1) % 3]) }.semantics {
                                    contentDescription = detentName
                                    liveRegion = LiveRegionMode.Polite
                                },
                                contentAlignment = Alignment.Center
                            ) {
                                Box(Modifier.size(36.dp, 4.dp).background(MaterialTheme.colorScheme.outline, CircleShape))
                            }
                        }
                        Row(Modifier.fillMaxWidth().padding(start = DinoMetrics.gutter), verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                title,
                                Modifier.weight(1f).focusRequester(focus).focusable().semantics { heading() },
                                style = MaterialTheme.typography.titleLarge
                            )
                            TextButton(onClick = dismiss) { Text(stringResource(R.string.panel_done)) }
                        }
                        content()
                    }
                }
            }
        }
    }
}

@Composable
internal fun BrowserControlPanel(
    p: Preferences,
    url: String?,
    favicon: Bitmap?,
    shield: ShieldPolicy,
    stats: ShieldStats,
    muted: Boolean,
    muteSupported: Boolean,
    downloads: List<Download>,
    detent: Detent,
    setDetent: (Detent) -> Unit,
    tiles: List<TileControl>,
    groups: List<ActionGroup>,
    topActions: List<ControlAction>,
    change: ((Preferences) -> Preferences) -> Unit,
    editMenu: () -> Unit,
    zoom: Int,
    changeZoom: (Int) -> Unit,
    zoomDetails: () -> Unit,
    shields: () -> Unit,
    sound: () -> Unit,
    editTiles: () -> Unit,
    resolve: (String) -> Unit,
    offerDefault: (() -> Unit)?,
    dismiss: () -> Unit,
    anchor: Rect? = null,
    secure: Boolean = false,
    privateMode: Boolean = false,
    hasUpdates: Boolean = false,
    offerUpdate: (() -> Unit)? = null,
    backdrop: com.shubh26000.dinobrowser.glass.GlassBackdrop? = null
) {
    var query by rememberSaveable { mutableStateOf("") }
    var hidden by rememberSaveable { mutableStateOf(arrayListOf<Int>()) }
    var hideBanner by rememberSaveable { mutableStateOf(false) }
    var showControls by rememberSaveable { mutableStateOf(false) }
    val context = LocalContext.current
    val density = LocalDensity.current
    val wide = LocalConfiguration.current.screenWidthDp >= 600 || LocalConfiguration.current.screenWidthDp > LocalConfiguration.current.screenHeightDp
    val keyHints = LocalConfiguration.current.keyboard != android.content.res.Configuration.KEYBOARD_NOKEYS
    val activeDownloads = downloads.filter { it.status in setOf(DownloadManager.STATUS_RUNNING, DownloadManager.STATUS_PENDING, DownloadManager.STATUS_PAUSED) }
    val debug = context.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE != 0
    val selected = remember(query, context, hasUpdates, privateMode, debug) {
        if (query.isBlank()) {
            emptyList()
        } else {
            SettingsRegistry.search(query, context::getString).filter { SettingsRegistry.visible(it, hasUpdates, privateMode, debug) }
        }
    }
    val allActions = groups.flatMap { it.actions }.distinctBy { it.menuId(context) }
    val shownGroups = groups.map { group -> group.copy(actions = group.actions.filterNot { it.menuId(context) in p.hiddenMenuActions }) }
    val pinned = if (p.smartMenuOrder && !privateMode) {
        (p.pinnedMenuActions + p.menuActionCounts.entries.filter { it.value > 0 }.sortedByDescending { it.value }.map { it.key }).distinct().take(6)
    } else {
        p.pinnedMenuActions
    }.mapNotNull { id -> allActions.firstOrNull { it.menuId(context) == id && id !in p.hiddenMenuActions } }
    val primary = listOf(
        R.string.panel_newtab,
        R.string.private_new,
        R.string.panel_history,
        R.string.panel_downloads,
        R.string.panel_bookmarks,
        R.string.panel_recent,
        R.string.panel_settings
    ).mapNotNull { title -> allActions.firstOrNull { it.title == title && it.menuId(context) !in p.hiddenMenuActions } }
        .filterNot { it in pinned }
    val mainActionIds = (pinned + primary).mapTo(mutableSetOf()) { it.menuId(context) }
    fun run(action: ControlAction): ControlAction = action.copy(action = {
        if (p.smartMenuOrder && !privateMode) {
            val id = action.menuId(context)
            change { it.copy(menuActionCounts = it.menuActionCounts + (id to (it.menuActionCounts.getOrDefault(id, 0) + 1).coerceAtMost(10_000))) }
        }
        action.action()
    })
    val matchingActions = allActions.filter {
        it.menuId(context) !in p.hiddenMenuActions &&
            SettingsRegistry.relevance(query, context.getString(it.title), listOf(context.getString(it.title))) > 0
    }
    val scroll = rememberLazyListState()
    LaunchedEffect(query) { scroll.scrollToItem(0) }
    OverlaySurface(stringResource(R.string.panel), p, detent, setDetent, dismiss, anchor = anchor, docked = true, backdrop = backdrop) {
        if (privateMode) SettingsHeading(stringResource(R.string.private_banner))
        val siteHeader: @Composable () -> Unit = {
            Row(Modifier.fillMaxWidth().padding(horizontal = DinoMetrics.gutter), verticalAlignment = Alignment.CenterVertically) {
                favicon?.let { Image(it.asImageBitmap(), null, Modifier.padding(end = 8.dp).size(20.dp)) }
                Column(Modifier.weight(1f)) {
                    Text(siteHost(url) ?: stringResource(R.string.panel_newtab), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(
                        stringResource(
                            if (url == null) {
                                R.string.panel_dino
                            } else if (secure) {
                                R.string.panel_secure
                            } else {
                                R.string.panel_insecure
                            }
                        ),
                        style = MaterialTheme.typography.labelMedium
                    )
                }
                if (url != null) {
                    AssistChip(onClick = shields, label = {
                        Text(stringResource(if (shield.enabled) R.string.panel_blocked else R.string.panel_off, stats.blocked))
                    }, leadingIcon = { DinoGlyph(Glyph.Shield, MaterialTheme.colorScheme.primary) })
                    if (muteSupported) {
                        TextButton(onClick = sound) {
                            Text(stringResource(if (muted) R.string.panel_muted_state else R.string.panel_sound))
                        }
                    }
                }
            }
        }
        OutlinedTextField(
            query,
            { query = it },
            singleLine = true,
            label = { Text(stringResource(R.string.panel_search)) },
            shape = GlassTokens.capsule,
            leadingIcon = { DinoGlyph(Glyph.Search, MaterialTheme.colorScheme.primary) },
            modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp).onFocusChanged {
                if (it.isFocused && !wide) setDetent(Detent.Full)
            }
        )
        LazyColumn(Modifier.weight(1f), state = scroll, contentPadding = PaddingValues(bottom = 6.dp)) {
            if (query.isNotBlank()) {
                items(matchingActions, key = { "action-" + it.title }) { PanelRow(run(it), keyHints) }
                items(selected, key = { it.path }) { setting ->
                    ListItem(modifier = Modifier.clickable { resolve(setting.path) }, supportingContent = {
                        Text(SettingsRegistry.breadcrumb(setting, context::getString))
                    }, trailingContent = { Text("›") }) { Text(stringResource(setting.title)) }
                }
                if (matchingActions.isEmpty() && selected.isEmpty()) item { SettingsHeading(stringResource(R.string.panel_no_results)) }
            } else {
                if (tiles.size in 1..2) item { MenuTiles(tiles, p, density.fontScale) }
                if (pinned.isNotEmpty()) {
                    item { SettingsHeading("Pinned to top") }
                    items(pinned, key = { "pin-" + it.title }) { PanelRow(run(it), keyHints) }
                }
                items(primary, key = { "primary-" + it.title }) {
                    if (it.title == R.string.panel_history || it.title == R.string.panel_settings) {
                        HorizontalDivider(Modifier.padding(horizontal = 14.dp, vertical = 4.dp))
                    }
                    PanelRow(run(it), keyHints)
                }
                if (url != null) item { siteHeader() }
                if (offerUpdate != null && !hideBanner) {
                    item {
                        ListItem(
                            modifier = Modifier.clickable(onClick = offerUpdate),
                            leadingContent = { DinoGlyph(Glyph.Download, MaterialTheme.colorScheme.primary) },
                            trailingContent = { TextButton(onClick = { hideBanner = true }) { Text(stringResource(R.string.panel_hide)) } }
                        ) { Text(stringResource(R.string.browser_update_ready)) }
                    }
                } else if (activeDownloads.isNotEmpty() && !hideBanner) {
                    item {
                        val download = activeDownloads.first()
                        ListItem(
                            modifier = Modifier.clickable { groups.flatMap { it.actions }.firstOrNull { it.title == R.string.panel_downloads }?.action?.invoke() },
                            supportingContent = {
                                if (download.total > 0) {
                                    LinearProgressIndicator(progress = { (download.bytes.toFloat() / download.total).coerceIn(0f, 1f) })
                                }
                            },
                            trailingContent = { TextButton(onClick = { hideBanner = true }) { Text(stringResource(R.string.panel_hide)) } }
                        ) { Text(stringResource(R.string.panel_download_progress) + " · " + download.title) }
                    }
                } else if (offerDefault != null && !hideBanner) {
                    item {
                        ListItem(
                            modifier = Modifier.clickable(onClick = offerDefault),
                            supportingContent = { Text(stringResource(R.string.panel_role_tip)) },
                            trailingContent = { TextButton(onClick = { hideBanner = true }) { Text(stringResource(R.string.panel_hide)) } }
                        ) { Text(stringResource(R.string.panel_role)) }
                    }
                }
                item {
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 48.dp)
                            .clickable(role = Role.Button) { showControls = !showControls }
                            .padding(horizontal = 14.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        DinoGlyph(Glyph.Shield, MaterialTheme.colorScheme.primary)
                        Text(stringResource(R.string.panel_tiles), Modifier.weight(1f))
                        Text(if (showControls) "−" else "+")
                    }
                }
                if (showControls) {
                    item {
                        Row(Modifier.fillMaxWidth().padding(horizontal = DinoMetrics.gutter), verticalAlignment = Alignment.CenterVertically) {
                            Text(stringResource(R.string.panel_tiles), Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                            TextButton(onClick = editTiles) { Text(stringResource(R.string.panel_edit)) }
                        }
                        TextButton(onClick = { change { it.copy(reduceGlass = !it.reduceGlass) } }) {
                            Text(stringResource(R.string.glass_reduce) + " · " + stringResource(if (p.reduceGlass) R.string.panel_on else R.string.panel_off))
                        }
                        var intensity by remember(p.glassIntensity) { mutableStateOf(p.glassIntensity.toFloat()) }
                        Text(stringResource(R.string.glass_intensity), Modifier.padding(horizontal = DinoMetrics.gutter))
                        GlassSlider(intensity, { intensity = it }, Modifier.padding(horizontal = DinoMetrics.gutter), finish = {
                            change { it.copy(glassIntensity = intensity.toInt()) }
                        })
                        if (tiles.size > 2) MenuTiles(tiles, p, density.fontScale)
                    }
                    if (url != null && (detent != Detent.Peek || wide)) {
                        item {
                            Row(
                                Modifier.fillMaxWidth().padding(horizontal = DinoMetrics.compact),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceEvenly
                            ) {
                                TextButton(onClick = { changeZoom(zoom - 10) }, modifier = Modifier.semantics { contentDescription = context.getString(R.string.panel_smaller) }) { Text("−") }
                                TextButton(onClick = zoomDetails) { Text(zoom.toString() + "%") }
                                TextButton(onClick = { changeZoom(zoom + 10) }, modifier = Modifier.semantics { contentDescription = context.getString(R.string.panel_larger) }) { Text("+") }
                                TextButton(onClick = { changeZoom(p.defaultZoom) }) { Text(stringResource(R.string.panel_confirm)) }
                            }
                        }
                    }
                }
                shownGroups.map { group -> group.copy(actions = group.actions.filterNot { it.menuId(context) in mainActionIds }) }
                    .filter { it.actions.isNotEmpty() }.forEach { group ->
                        item {
                            ListItem(
                                modifier = Modifier.clickable {
                                    hidden = ArrayList(if (group.title in hidden) hidden - group.title else hidden + group.title)
                                },
                                trailingContent = { Text(if (group.title in hidden) "+" else "⌄") }
                            ) {
                                Text(stringResource(group.title), Modifier.semantics { heading() })
                            }
                        }
                        if (group.title !in hidden) items(group.actions) { PanelRow(run(it), keyHints) }
                    }
                item { TextButton(onClick = editMenu, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.glass_custom_menu)) } }
            }
        }
        if (query.isBlank()) {
            HorizontalDivider(Modifier.padding(horizontal = 12.dp), color = MaterialTheme.colorScheme.outline.copy(alpha = .36f))
            Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 4.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
                topActions.forEach { action ->
                    val label = stringResource(action.title)
                    GlassButton(
                        {
                            dismiss()
                            run(action).action()
                        },
                        Modifier.size(48.dp).background(MaterialTheme.colorScheme.surfaceVariant, GlassTokens.capsule)
                            .semantics { contentDescription = label },
                        enabled = action.available
                    ) {
                        DinoGlyph(action.icon, MaterialTheme.colorScheme.onSurface.copy(alpha = if (action.available) 1f else .38f))
                    }
                }
            }
        }
    }
}

@Composable
private fun MenuTiles(tiles: List<TileControl>, preferences: Preferences, fontScale: Float) {
    val columns = if (fontScale >= 1.5f) 2 else 3
    val pages = tiles.chunked(columns * 2)
    val pager = rememberPagerState { pages.size }
    HorizontalPager(pager, Modifier.fillMaxWidth().padding(horizontal = 8.dp)) { index ->
        Column {
            pages[index].chunked(columns).forEach { row ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    row.forEach { tile -> PanelTileCell(tile, preferences, Modifier.weight(1f)) }
                    repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
}

@Composable
private fun PanelRow(action: ControlAction, keyHints: Boolean) {
    val label = stringResource(action.title)
    Row(
        Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(enabled = action.available, role = Role.Button, onClick = action.action)
            .padding(horizontal = 14.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        DinoGlyph(action.icon, MaterialTheme.colorScheme.primary.copy(alpha = if (action.available) 1f else .5f))
        Text(label, Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurface.copy(alpha = if (action.available) 1f else .5f))
        if (keyHints && action.shortcut != null) Text(action.shortcut, style = MaterialTheme.typography.labelSmall)
    }
}

@Composable
private fun PanelTileCell(tile: TileControl, p: Preferences, modifier: Modifier) {
    val action = tile.action
    val text = stringResource(action.title)
    val detail = action.detail
    val haptic = LocalHapticFeedback.current
    Surface(modifier.padding(vertical = 3.dp), shape = MaterialTheme.shapes.medium, color = MaterialTheme.colorScheme.surfaceVariant) {
        Column(
            Modifier.fillMaxWidth().heightIn(min = 78.dp).combinedClickable(
                enabled = action.available,
                role = Role.Button,
                onClick = action.action,
                onLongClick = detail?.let {
                    {
                        if (p.haptic) haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        it()
                    }
                }
            ).semantics { tile.state?.let { stateDescription = it } }.padding(8.dp)
        ) {
            DinoGlyph(action.icon, if (action.available) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
            Text(text, style = MaterialTheme.typography.labelMedium, maxLines = 3, overflow = TextOverflow.Ellipsis)
            if (!action.available) {
                Text(stringResource(tile.reason), style = MaterialTheme.typography.labelSmall, maxLines = 2)
            } else {
                tile.state?.let { Text(it, style = MaterialTheme.typography.labelSmall) }
            }
        }
    }
}
