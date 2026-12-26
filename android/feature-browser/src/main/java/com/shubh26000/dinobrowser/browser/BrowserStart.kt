package com.shubh26000.dinobrowser.browser

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.shubh26000.dinobrowser.data.BrowserData
import com.shubh26000.dinobrowser.data.MAX_SHORTCUTS
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.SearchEngine
import com.shubh26000.dinobrowser.data.Shortcut
import com.shubh26000.dinobrowser.data.StartTask
import com.shubh26000.dinobrowser.data.StartWallpaper
import com.shubh26000.dinobrowser.data.defaultShortcuts
import com.shubh26000.dinobrowser.glass.GlassButton
import com.shubh26000.dinobrowser.glass.GlassEngine
import com.shubh26000.dinobrowser.glass.GlassSurface
import com.shubh26000.dinobrowser.glass.GlassTokens
import com.shubh26000.dinobrowser.glass.GlassVariant
import com.shubh26000.dinobrowser.glass.rememberGlassEngine
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.DinoMotion
import com.shubh26000.dinobrowser.ui.Glyph
import com.shubh26000.dinobrowser.ui.LocalDinoMotion
import com.shubh26000.dinobrowser.ui.LocalDinoPalette
import com.shubh26000.dinobrowser.ui.revealDinoContent
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

private val shortcutTones = listOf(Color(0xffbdf2d9), Color(0xffffd8c2), Color(0xffd6e2ff), Color(0xffdfd5f5))

@Composable
internal fun BrowserStart(
    data: BrowserData,
    search: () -> Unit,
    open: (String) -> Unit,
    customize: () -> Unit,
    blocked: Int,
    editShortcuts: (((List<Shortcut>) -> List<Shortcut>) -> Unit)? = null,
    photo: StartWallpaper = data.preferences.wallpaper,
    tabId: String = "",
    saveNotebook: ((String, List<StartTask>, () -> Unit) -> Unit)? = null,
    modifier: Modifier = Modifier,
    dock: (@Composable (GlassEngine?, GlassVariant) -> Unit)? = null
) {
    val prefs = data.preferences
    val palette = LocalDinoPalette.current
    val wallpaper = wallpaperImage(photo)
    val wallpaperBitmap = rememberWallpaperBitmap(wallpaper, 1)
    val hasPhoto = wallpaper != null
    val credit = wallpaperCredit(photo)
    val foreground = if (hasPhoto) Color(0xfff4fbf8) else Color(palette.text)
    val engine = rememberGlassEngine()
    val variant = if (hasPhoto) GlassVariant.Clear else GlassVariant.Regular
    val dockClearance = if (dock == null) 0.dp else browserDockHeight + browserDockGap * 2
    val footerClearance = dockClearance + if (credit == null) 8.dp else 40.dp
    val motion = LocalDinoMotion.current
    var newShortcut by remember { mutableStateOf<Shortcut?>(null) }

    BoxWithConstraints(
        modifier.fillMaxSize().background(Color(palette.background)),
        contentAlignment = Alignment.TopCenter
    ) {
        val shortScreen = maxHeight < 485.dp
        Box(engine?.source(Modifier.matchParentSize()) ?: Modifier.matchParentSize()) {
            Crossfade(
                targetState = wallpaperBitmap,
                modifier = Modifier.matchParentSize(),
                animationSpec = tween(DinoMotion.duration(motion, 360, 110), easing = DinoMotion.standard),
                label = "start wallpaper"
            ) { photo ->
                Box(Modifier.fillMaxSize()) {
                    if (photo == null) {
                        Box(
                            Modifier.matchParentSize().background(
                                Brush.verticalGradient(listOf(Color(palette.raised), Color(palette.background)))
                            )
                        )
                    } else {
                        Image(photo, contentDescription = null, modifier = Modifier.matchParentSize(), contentScale = ContentScale.Crop)
                    }
                }
            }
            if (hasPhoto) {
                Box(
                    Modifier.matchParentSize().background(
                        Brush.verticalGradient(
                            0f to Color.Black.copy(alpha = .59f),
                            .38f to Color.Black.copy(alpha = .45f),
                            .66f to Color.Black.copy(alpha = .04f),
                            1f to Color.Black.copy(alpha = .48f)
                        )
                    )
                )
            }
        }
        HomeSweep(tabId, Modifier.matchParentSize())
        Column(
            Modifier.widthIn(max = 520.dp).fillMaxWidth()
                .padding(bottom = footerClearance)
                .verticalScroll(rememberScrollState())
                .padding(start = 22.dp, top = if (shortScreen) 8.dp else 16.dp, end = 22.dp, bottom = 12.dp)
                .revealDinoContent("start page", distance = 8.dp, initialAlpha = .82f),
            verticalArrangement = Arrangement.spacedBy(if (shortScreen) 12.dp else 18.dp)
        ) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)) {
                if (saveNotebook != null) {
                    GlassSurface(engine = engine, variant = variant, rimStrength = .56f) {
                        NotebookButton(data, saveNotebook)
                    }
                }
                GlassSurface(engine = engine, variant = variant, rimStrength = .56f) {
                    GlassButton(customize) {
                        Text("Customize", style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
            if (prefs.showClock) {
                StartClock(prefs, foreground, shortScreen)
            }
            if (prefs.showSearchBox) {
                StartSearch(prefs.engine, search, engine, variant)
            }
            if (prefs.showShortcuts) {
                val sites = data.shortcuts ?: defaultShortcuts
                val entries = if (editShortcuts != null && sites.size < MAX_SHORTCUTS) sites + listOf(null) else sites
                entries.chunked(4).forEach { row ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        row.forEach { site ->
                            StartShortcut(site, hasPhoto, foreground, Modifier.weight(1f)) {
                                if (site == null) newShortcut = Shortcut(UUID.randomUUID().toString(), "", "") else open(site.url)
                            }
                        }
                        repeat(4 - row.size) { Box(Modifier.weight(1f)) }
                    }
                }
            }
            if (prefs.startWidgets) {
                GlassSurface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), engine = engine, variant = variant) {
                    Column(Modifier.fillMaxWidth().padding(6.dp)) {
                        Row(
                            Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            DinoGlyph(Glyph.Shield, MaterialTheme.colorScheme.onSurface)
                            Text("Shields · $blocked requests blocked this session", style = MaterialTheme.typography.bodyMedium)
                        }
                        data.history.firstOrNull()?.let { visit ->
                            GlassButton({ open(visit.url) }, Modifier.fillMaxWidth()) {
                                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    DinoGlyph(Glyph.Globe, MaterialTheme.colorScheme.onSurface)
                                    Text("Recent · " + visit.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        }
                    }
                }
            }
        }
        if (credit != null) {
            Row(
                Modifier.align(Alignment.BottomCenter).widthIn(max = 520.dp).fillMaxWidth()
                    .padding(start = 22.dp, end = 22.dp, bottom = dockClearance + 8.dp)
            ) {
                Text(
                    "Photo by $credit",
                    Modifier.background(Color.Black.copy(alpha = .53f), GlassTokens.capsule).padding(horizontal = 9.dp, vertical = 5.dp),
                    color = Color.White,
                    style = MaterialTheme.typography.labelSmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
        if (dock != null) {
            Box(Modifier.align(Alignment.BottomCenter).padding(horizontal = browserDockInset, vertical = browserDockGap)) {
                dock(engine, variant)
            }
        }
    }
    newShortcut?.let { shortcut -> editShortcuts?.let { ShortcutEditor(shortcut, it) { newShortcut = null } } }
}

@Composable
private fun StartClock(prefs: Preferences, foreground: Color, shortScreen: Boolean) {
    val time by produceState(LocalDateTime.now(), prefs.showSeconds) {
        val period = if (prefs.showSeconds) 1_000L else 60_000L
        while (true) {
            value = LocalDateTime.now()
            // The clock follows wall time even when Compose advances animation time.
            withContext(Dispatchers.Default) {
                delay(period - System.currentTimeMillis() % period)
            }
        }
    }
    val clock = remember(prefs.clock24, prefs.showSeconds) {
        DateTimeFormatter.ofPattern((if (prefs.clock24) "HH:mm" else "h:mm") + if (prefs.showSeconds) ":ss" else "")
    }
    val date = remember { DateTimeFormatter.ofLocalizedDate(FormatStyle.FULL) }
    val period = remember { DateTimeFormatter.ofPattern("a") }
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val textScale = LocalDensity.current.fontScale
        val largeDigits = !shortScreen && maxWidth >= 305.dp && textScale <= 1.25f
        val digits = when {
            prefs.showSeconds -> if (largeDigits) 60.sp else 46.sp
            largeDigits -> 76.sp
            else -> 58.sp
        }
        Column {
            Text(
                buildAnnotatedString {
                    append(time.format(clock))
                    if (!prefs.clock24) {
                        withStyle(SpanStyle(fontSize = (digits.value * .27f).sp, fontWeight = FontWeight.SemiBold, letterSpacing = .7.sp)) {
                            append(" " + time.format(period))
                        }
                    }
                },
                color = foreground,
                style = MaterialTheme.typography.displayLarge.copy(
                    fontSize = digits,
                    lineHeight = (digits.value * 1.03f).sp,
                    fontWeight = FontWeight.Light,
                    letterSpacing = (-2).sp,
                    fontFeatureSettings = "tnum"
                ),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            if (prefs.showDate) {
                Text(
                    time.format(date),
                    Modifier.padding(start = 2.dp, top = 3.dp),
                    color = foreground,
                    style = MaterialTheme.typography.titleSmall
                )
            }
        }
    }
}

@Composable
private fun StartSearch(engine: SearchEngine, search: () -> Unit, glass: GlassEngine?, variant: GlassVariant) {
    GlassSurface(Modifier.fillMaxWidth(), engine = glass, variant = variant, rimStrength = .72f) {
        GlassButton(search, Modifier.fillMaxWidth().heightIn(min = 54.dp)) {
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (engine == SearchEngine.Google) {
                    Image(painterResource(R.drawable.google_search), contentDescription = null, modifier = Modifier.size(22.dp))
                } else {
                    DinoGlyph(Glyph.Search, MaterialTheme.colorScheme.onSurface)
                }
                Text("Search with " + engine.label, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                DinoGlyph(Glyph.Forward, MaterialTheme.colorScheme.onSurface)
            }
        }
    }
}

@Composable
private fun StartShortcut(site: Shortcut?, hasPhoto: Boolean, foreground: Color, modifier: Modifier, onClick: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    val tile = RoundedCornerShape(17.dp)
    val tone = if (hasPhoto && site != null) shortcutTones[Math.floorMod(site.url.hashCode(), shortcutTones.size)] else foreground
    val base = if (hasPhoto) lerp(Color(0xff13241f), tone, .19f) else colors.surfaceVariant
    val rim = if (hasPhoto) Color.White.copy(alpha = .21f) else colors.outlineVariant
    val glyph = site?.title?.takeIf(String::isNotBlank)?.let { it.substring(0, it.offsetByCodePoints(0, 1)).uppercase() }
    Column(
        modifier.clip(tile).clickable(role = Role.Button, onClick = onClick).padding(top = 4.dp, bottom = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(7.dp)
    ) {
        Box(
            Modifier.size(52.dp).clip(tile).background(
                Brush.verticalGradient(listOf(lerp(base, tone, .09f), base))
            ).border(1.dp, rim, tile),
            contentAlignment = Alignment.Center
        ) {
            when {
                site == null -> DinoGlyph(Glyph.Add, tone)
                glyph == null -> DinoGlyph(Glyph.Globe, tone)
                else -> Text(glyph, color = tone, style = MaterialTheme.typography.titleMedium)
            }
        }
        Text(
            site?.title ?: "Add new",
            Modifier.fillMaxWidth().padding(horizontal = 2.dp),
            color = foreground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
            style = MaterialTheme.typography.labelMedium.copy(
                shadow = if (hasPhoto) Shadow(Color.Black, Offset(0f, 1f), 6f) else null
            )
        )
    }
}
