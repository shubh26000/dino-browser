package com.shubh26000.dinobrowser.browser

import android.app.DownloadManager
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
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
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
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
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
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
import com.shubh26000.dinobrowser.glass.GlassSurface
import com.shubh26000.dinobrowser.glass.GlassTokens
import com.shubh26000.dinobrowser.glass.LocalGlassQuality
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.DinoIconButton
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.DinoMotion
import com.shubh26000.dinobrowser.ui.Glyph
import com.shubh26000.dinobrowser.ui.LocalDinoMotion
import kotlin.math.abs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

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
    ToolbarSlot.Search -> R.string.panel_search_web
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
    ToolbarSlot.Search -> Glyph.Search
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
    val focusSlot = if (menuOpen) ToolbarSlot.Menu else lastUsed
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
                slotWidth * lens + (slotWidth - 42.dp).coerceAtLeast(0.dp) / 2,
                if (LocalGlassQuality.current.motion) spring(.86f, 540f) else snap(),
                label = "browser dock highlight"
            )
            Box(
                Modifier.align(Alignment.CenterStart).graphicsLayer {
                    translationX = offset.toPx() * if (direction == LayoutDirection.Ltr) 1f else -1f
                }.width(slotWidth.coerceAtMost(42.dp)).height(36.dp)
                    .background(MaterialTheme.colorScheme.primary.copy(alpha = .12f), GlassTokens.capsule)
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
                                shape = RoundedCornerShape(5.dp),
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.onSurface.copy(alpha = .64f)),
                                color = Color.Transparent
                            ) {
                                Text(
                                    if (count > 99) "99+" else count.toString(),
                                    modifier = Modifier.padding(horizontal = 5.dp),
                                    style = MaterialTheme.typography.labelMedium
                                )
                            }
                        } else if (slot == ToolbarSlot.Menu) {
                            AnimatedDinoMenu(menuOpen)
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
    val scale by animateFloatAsState(
        if (pressed && LocalDinoMotion.current == MotionMode.System) .91f else 1f,
        if (LocalDinoMotion.current == MotionMode.System) spring(.82f, if (pressed) 1050f else 660f) else snap(),
        label = "press"
    )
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
    headerAction: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    val config = LocalConfiguration.current
    val side = config.screenWidthDp > config.screenHeightDp && config.smallestScreenWidthDp < 600
    val wide = config.screenWidthDp >= 600 && !side
    val motion = DinoMotion.effective(preferences.motion)
    val closeLabel = stringResource(R.string.panel_close)
    val currentDismiss by rememberUpdatedState(dismiss)
    var closing by remember { mutableStateOf(false) }
    var sheetSize by rememberSaveable(detent) { mutableStateOf(detent) }
    fun resize(size: Detent) {
        sheetSize = size
        onDetent(size)
    }
    val phase = remember { Animatable(if (motion == MotionMode.Off) 1f else 0f) }
    fun close() {
        if (motion == MotionMode.Off) currentDismiss() else closing = true
    }
    LaunchedEffect(closing, motion) {
        if (closing) {
            phase.animateTo(0f, tween(DinoMotion.duration(motion, 145, 75), easing = DinoMotion.exit))
            currentDismiss()
        } else {
            phase.animateTo(1f, tween(DinoMotion.duration(motion, 240), easing = DinoMotion.enter))
        }
    }
    Dialog(onDismissRequest = ::close, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        PreferBrowserRefreshRate()
        val dialogView = LocalView.current
        LaunchedEffect(dialogView) {
            withContext(Dispatchers.Main.immediate) {
                val window = (dialogView.parent as? DialogWindowProvider)?.window
                window?.setDimAmount(0f)
                window?.setWindowAnimations(0)
            }
        }
        var dragging by remember { mutableStateOf(false) }
        var pull by remember { mutableFloatStateOf(0f) }
        val dragOffset by animateFloatAsState(
            pull,
            if (dragging || motion != MotionMode.System) snap() else spring(.88f, 610f),
            label = "sheet drag"
        )
        Box(Modifier.fillMaxSize()) {
            Box(
                Modifier.fillMaxSize().graphicsLayer { alpha = phase.value }
                    .background(Color.Black.copy(alpha = if (docked) .22f else .4f)).clickable(enabled = !closing, onClick = ::close).semantics {
                        contentDescription = closeLabel
                    }
            )
            BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding().imePadding()) {
                val density = LocalDensity.current
                val dockedPhone = docked && !wide && !side
                val aboveDock = if (dockedPhone && WindowInsets.ime.getBottom(density) == 0) browserDockHeight + floatingDockGap + 4.dp else 8.dp
                val wanted = if (wide) {
                    maxHeight * .80f
                } else if (side) {
                    maxHeight
                } else {
                    val fraction = if (dockedPhone && sheetSize == Detent.Half) .78f else sheetSize.fraction
                    (maxHeight * fraction).coerceAtMost((maxHeight - aboveDock).coerceAtLeast(0.dp))
                }
                val height by animateDpAsState(
                    wanted,
                    if (motion == MotionMode.System && !dockedPhone) spring(dampingRatio = .95f, stiffness = 510f) else snap(),
                    label = "panel height"
                )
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
                    Modifier.width((maxWidth * if (density.fontScale >= 1.5f) .94f else .76f).coerceAtLeast(260.dp).coerceAtMost((maxWidth - 12.dp).coerceAtLeast(0.dp)))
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
                val detentName = stringResource(R.string.panel_detent, stringResource(sheetSize.label))
                val focus = remember { FocusRequester() }
                LaunchedEffect(Unit) { focus.requestFocus() }
                val anchorFraction = with(density) { anchor?.center?.x?.div(maxWidth.toPx().coerceAtLeast(1f))?.coerceIn(.05f, .95f) }
                GlassSurface(
                    layout.then(width).padding(horizontal = if (wide || side || dockedPhone) 0.dp else GlassTokens.margin)
                        .padding(bottom = if (wide || side) 0.dp else aboveDock).height(height).graphicsLayer {
                            val progress = phase.value
                            alpha = progress
                            if (motion == MotionMode.System) {
                                transformOrigin = TransformOrigin(if (dockedPhone) (if (rtl) .12f else .88f) else anchorFraction ?: .5f, if (wide) 0f else 1f)
                                val distance = 26.dp.toPx() * (1f - progress)
                                scaleX = .98f + .02f * progress
                                scaleY = .98f + .02f * progress
                                if (side) {
                                    translationX = if (rtl) -distance else distance
                                } else {
                                    translationY = (if (wide && anchored) -distance * .5f else distance) + dragOffset
                                }
                            }
                        }.semantics { paneTitle = title },
                    backdrop = backdrop,
                    rimStrength = if (docked) .58f else 1f,
                    shape = when {
                        side -> RoundedCornerShape(topStart = 22.dp, bottomStart = 22.dp)
                        dockedPhone -> RoundedCornerShape(24.dp)
                        else -> GlassTokens.sheet
                    }
                ) {
                    Column(
                        Modifier.fillMaxSize().pointerInput(closing) {
                            if (closing) {
                                awaitPointerEventScope {
                                    while (true) awaitPointerEvent(androidx.compose.ui.input.pointer.PointerEventPass.Initial).changes.forEach { it.consume() }
                                }
                            }
                        }
                    ) {
                        if (!wide && !side && !docked) {
                            val activeDetent by rememberUpdatedState(sheetSize)
                            val select by rememberUpdatedState(::resize)
                            val requestClose by rememberUpdatedState(::close)
                            Box(
                                Modifier.fillMaxWidth().height(if (dockedPhone) 20.dp else 28.dp).pointerInput(Unit) {
                                    var delta = 0f
                                    val threshold = 25.dp.toPx()
                                    detectVerticalDragGestures(
                                        onDragStart = {
                                            delta = 0f
                                            dragging = true
                                        },
                                        onDragCancel = {
                                            pull = 0f
                                            dragging = false
                                        },
                                        onDragEnd = {
                                            pull = 0f
                                            dragging = false
                                            if (delta < -threshold) select(Detent.entries[(activeDetent.ordinal + 1).coerceAtMost(2)])
                                            if (delta > threshold) {
                                                if (activeDetent == Detent.Peek) requestClose() else select(Detent.entries[activeDetent.ordinal - 1])
                                            }
                                        },
                                        onVerticalDrag = { change, dy ->
                                            change.consume()
                                            delta += dy
                                            pull = (delta * .42f).coerceIn(-44.dp.toPx(), 80.dp.toPx())
                                        }
                                    )
                                }.clickable { resize(Detent.entries[(sheetSize.ordinal + 1) % 3]) }.semantics {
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
                                style = if (docked) MaterialTheme.typography.titleMedium else MaterialTheme.typography.titleLarge
                            )
                            headerAction?.invoke()
                            if (docked) {
                                DinoIconButton(Glyph.Close, stringResource(R.string.panel_done), enabled = !closing, onClick = ::close)
                            } else {
                                TextButton(onClick = ::close, enabled = !closing) { Text(stringResource(R.string.panel_done)) }
                            }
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
    editTiles: () -> Unit,
    resolve: (String) -> Unit,
    offerDefault: (() -> Unit)?,
    dismiss: () -> Unit,
    anchor: Rect? = null,
    privateMode: Boolean = false,
    hasUpdates: Boolean = false,
    offerUpdate: (() -> Unit)? = null,
    backdrop: com.shubh26000.dinobrowser.glass.GlassBackdrop? = null
) {
    var query by rememberSaveable { mutableStateOf("") }
    var searchOpen by rememberSaveable { mutableStateOf(false) }
    var hideBanner by rememberSaveable { mutableStateOf(false) }
    var showControls by rememberSaveable { mutableStateOf(false) }
    var showMore by rememberSaveable { mutableStateOf(false) }
    val strings = androidx.compose.ui.platform.LocalResources.current
    val context = LocalContext.current
    val density = LocalDensity.current
    val config = LocalConfiguration.current
    val keyHints = config.screenWidthDp >= 600 &&
        config.keyboard == android.content.res.Configuration.KEYBOARD_QWERTY &&
        config.hardKeyboardHidden == android.content.res.Configuration.HARDKEYBOARDHIDDEN_NO
    val activeDownloads = downloads.filter { it.status in setOf(DownloadManager.STATUS_RUNNING, DownloadManager.STATUS_PENDING, DownloadManager.STATUS_PAUSED) }
    val debug = context.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE != 0
    val selected = remember(query, strings, hasUpdates, privateMode, debug) {
        if (query.isBlank()) {
            emptyList()
        } else {
            SettingsRegistry.search(query, strings::getString).filter { SettingsRegistry.visible(it, hasUpdates, privateMode, debug) }
        }
    }
    val allActions = groups.flatMap { it.actions }.distinctBy { it.menuId(context) }
    val pinned = if (p.smartMenuOrder && !privateMode) {
        (p.pinnedMenuActions + p.menuActionCounts.entries.filter { it.value > 0 }.sortedByDescending { it.value }.map { it.key }).distinct().take(6)
    } else {
        p.pinnedMenuActions
    }.mapNotNull { id -> allActions.firstOrNull { it.menuId(context) == id && id !in p.hiddenMenuActions } }
    val primary = listOf(
        R.string.panel_newtab,
        R.string.private_new,
        R.string.panel_group_current,
        R.string.panel_history,
        R.string.panel_downloads,
        R.string.panel_bookmarks,
        R.string.panel_recent,
        R.string.panel_settings
    ).mapNotNull { title -> allActions.firstOrNull { it.title == title && it.menuId(context) !in p.hiddenMenuActions } }
        .filterNot { it in pinned }
    val mainActionIds = (pinned + primary).mapTo(mutableSetOf()) { it.menuId(context) }
    val remaining = allActions.filter { it.menuId(context) !in mainActionIds && it.menuId(context) !in p.hiddenMenuActions }
    val siteActions = remaining.filter { it.title in setOf(R.string.panel_find, R.string.panel_desktop_site, R.string.panel_sound) && it.available }
    val extraActions = remaining.filterNot { it in siteActions }
    fun run(action: ControlAction): ControlAction = action.copy(action = {
        if (p.smartMenuOrder && !privateMode) {
            val id = action.menuId(context)
            change { it.copy(menuActionCounts = it.menuActionCounts + (id to (it.menuActionCounts.getOrDefault(id, 0) + 1).coerceAtMost(10_000))) }
        }
        action.action()
    })
    val matchingActions = allActions.filter {
        it.menuId(context) !in p.hiddenMenuActions &&
            SettingsRegistry.relevance(query, strings.getString(it.title), listOf(strings.getString(it.title))) > 0
    }
    val matchingSettings = selected.filter { setting -> matchingActions.none { it.title == setting.title } }
    val scroll = rememberLazyListState()
    LaunchedEffect(query) { scroll.requestScrollToItem(0) }
    OverlaySurface(
        stringResource(R.string.panel), p, detent, setDetent, dismiss, anchor = anchor, docked = true, backdrop = backdrop,
        headerAction = {
            DinoIconButton(if (searchOpen) Glyph.Back else Glyph.Search, stringResource(R.string.panel_search_commands)) {
                searchOpen = !searchOpen
                query = ""
                setDetent(if (searchOpen) Detent.Full else Detent.Half)
            }
        }
    ) {
        if (privateMode) SettingsHeading(stringResource(R.string.private_banner))
        if (searchOpen) {
            val focusSearch = remember { FocusRequester() }
            val keyboard = LocalSoftwareKeyboardController.current
            LaunchedEffect(Unit) {
                focusSearch.requestFocus()
                keyboard?.show()
            }
            OutlinedTextField(
                query,
                { query = it },
                singleLine = true,
                label = { Text(stringResource(R.string.panel_search)) },
                shape = GlassTokens.capsule,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp).focusRequester(focusSearch)
            )
        }
        LazyColumn(Modifier.weight(1f), state = scroll, contentPadding = PaddingValues(bottom = 6.dp)) {
            if (query.isNotBlank()) {
                items(matchingActions, key = { "action-" + it.title }) { PanelRow(run(it), keyHints) }
                items(matchingSettings, key = { it.path }) { setting ->
                    ListItem(modifier = Modifier.clickable { resolve(setting.path) }, supportingContent = {
                        Text(SettingsRegistry.breadcrumb(setting, strings::getString))
                    }, trailingContent = { Text("›") }) { Text(stringResource(setting.title)) }
                }
                if (matchingActions.isEmpty() && matchingSettings.isEmpty()) item { SettingsHeading(stringResource(R.string.panel_no_results)) }
            } else {
                if (url != null && zoom != 100) {
                    item(key = "reset-page-zoom") {
                        PanelRow(
                            ControlAction(R.string.panel_default_zoom, Glyph.Search, {
                                changeZoom(100)
                                dismiss()
                            }),
                            false
                        )
                    }
                }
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
                items(siteActions, key = { "site-" + it.title }) { PanelRow(run(it), keyHints) }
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
                        GlassIntensityControl(p, change, Modifier.padding(horizontal = DinoMetrics.gutter), showTitle = true)
                        if (tiles.size > 2) MenuTiles(tiles, p, density.fontScale)
                    }
                    if (url != null) {
                        item {
                            Row(
                                Modifier.fillMaxWidth().padding(horizontal = DinoMetrics.compact),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceEvenly
                            ) {
                                TextButton(onClick = { changeZoom(zoom - 10) }, modifier = Modifier.semantics { contentDescription = strings.getString(R.string.panel_smaller) }) { Text("−") }
                                TextButton(onClick = zoomDetails) { Text(zoom.toString() + "%") }
                                TextButton(onClick = { changeZoom(zoom + 10) }, modifier = Modifier.semantics { contentDescription = strings.getString(R.string.panel_larger) }) { Text("+") }
                                TextButton(onClick = { changeZoom(p.defaultZoom) }) { Text(stringResource(R.string.panel_confirm)) }
                            }
                        }
                    }
                }
                item {
                    PanelRow(
                        ControlAction(if (showMore) R.string.panel_fewer_actions else R.string.panel_more_actions, Glyph.Menu, { showMore = !showMore }),
                        false
                    )
                }
                if (showMore) {
                    items(extraActions, key = { "extra-" + it.title }) { PanelRow(run(it), keyHints) }
                    if (offerDefault != null) item { PanelRow(ControlAction(R.string.panel_role, Glyph.Globe, offerDefault), false) }
                    item { TextButton(onClick = editMenu, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.glass_custom_menu)) } }
                }
            }
        }
        if (!searchOpen) {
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
        Text(
            label,
            Modifier.weight(1f),
            color = MaterialTheme.colorScheme.onSurface.copy(alpha = if (action.available) 1f else .5f),
            style = MaterialTheme.typography.bodyMedium
        )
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
