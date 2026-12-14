package com.shubh26000.dinobrowser.browser

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.shubh26000.dinobrowser.data.BrowserData
import com.shubh26000.dinobrowser.data.MAX_SHORTCUTS
import com.shubh26000.dinobrowser.data.SearchEngine
import com.shubh26000.dinobrowser.data.Shortcut
import com.shubh26000.dinobrowser.data.StartWallpaper
import com.shubh26000.dinobrowser.data.defaultShortcuts
import com.shubh26000.dinobrowser.glass.GlassButton
import com.shubh26000.dinobrowser.glass.GlassEngine
import com.shubh26000.dinobrowser.glass.GlassSurface
import com.shubh26000.dinobrowser.glass.GlassTokens
import com.shubh26000.dinobrowser.glass.GlassVariant
import com.shubh26000.dinobrowser.glass.rememberGlassEngine
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.DinoMotion
import com.shubh26000.dinobrowser.ui.Glyph
import com.shubh26000.dinobrowser.ui.LocalDinoMotion
import com.shubh26000.dinobrowser.ui.LocalDinoPalette
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.UUID
import kotlinx.coroutines.delay

@Composable
internal fun BrowserStart(
    data: BrowserData,
    search: () -> Unit,
    open: (String) -> Unit,
    customize: () -> Unit,
    blocked: Int,
    editShortcuts: (((List<Shortcut>) -> List<Shortcut>) -> Unit)? = null,
    modifier: Modifier = Modifier,
    dock: (@Composable (GlassEngine?, GlassVariant) -> Unit)? = null
) {
    val palette = LocalDinoPalette.current
    val wallpaper = wallpaperImage(data.preferences.wallpaper)
    val wallpaperBitmap = rememberWallpaperBitmap(wallpaper, 1)
    val motionMode = LocalDinoMotion.current
    val foreground = if (wallpaper == null) Color(palette.text) else Color.White
    val engine = rememberGlassEngine()
    val variant = if (wallpaper == null) GlassVariant.Regular else GlassVariant.Clear
    val footerClearance = if (dock == null) 0.dp else browserDockHeight + browserDockGap * 2
    var newShortcut by remember { mutableStateOf<Shortcut?>(null) }
    val time by produceState(LocalDateTime.now(), data.preferences.showSeconds) {
        while (true) {
            value = LocalDateTime.now()
            delay(if (data.preferences.showSeconds) 1_000 else 15_000)
        }
    }
    Box(
        modifier.fillMaxSize().background(Color(palette.background)).background(
            Brush.radialGradient(
                listOf(Color(palette.raised), Color(palette.background)),
                center = Offset(120f, 160f),
                radius = 850f
            )
        ),
        contentAlignment = Alignment.TopCenter
    ) {
        Box(engine?.source(Modifier.matchParentSize()) ?: Modifier.matchParentSize()) {
            Crossfade(
                targetState = wallpaperBitmap,
                modifier = Modifier.matchParentSize(),
                animationSpec = tween(DinoMotion.duration(motionMode, 295, 105), easing = DinoMotion.standard),
                label = "start wallpaper"
            ) { photo ->
                Box(Modifier.fillMaxSize()) {
                    if (photo == null) {
                        Box(Modifier.matchParentSize().background(Brush.verticalGradient(listOf(Color(palette.raised), Color(palette.background)))))
                    } else {
                        Image(photo, contentDescription = null, modifier = Modifier.matchParentSize(), contentScale = ContentScale.Crop)
                        Box(
                            Modifier.matchParentSize().background(
                                Brush.verticalGradient(listOf(Color.Transparent, Color.Transparent, Color.Black.copy(alpha = .34f)))
                            )
                        )
                    }
                }
            }
        }
        Column(
            Modifier.fillMaxWidth().widthIn(max = 560.dp)
                .padding(bottom = footerClearance + 48.dp)
                .verticalScroll(rememberScrollState())
                .padding(DinoMetrics.screenMargin),
            verticalArrangement = Arrangement.spacedBy(DinoMetrics.gutter)
        ) {
            val sites = data.shortcuts ?: defaultShortcuts
            if (data.preferences.showShortcuts) {
                val add = if (editShortcuts != null && sites.size < MAX_SHORTCUTS) listOf(null) else emptyList()
                GlassSurface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), engine = engine, variant = variant) {
                    Column(Modifier.fillMaxWidth().padding(3.dp)) {
                        (sites + add).chunked(4).forEach { row ->
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                row.forEach { site ->
                                    GlassButton({
                                        if (site == null) newShortcut = Shortcut(UUID.randomUUID().toString(), "", "") else open(site.url)
                                    }, Modifier.weight(1f)) {
                                        Column(
                                            Modifier.padding(vertical = 7.dp),
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                            verticalArrangement = Arrangement.spacedBy(4.dp)
                                        ) {
                                            Box(
                                                Modifier.size(38.dp).background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(11.dp)),
                                                contentAlignment = Alignment.Center
                                            ) {
                                                if (site == null) {
                                                    DinoGlyph(Glyph.Add, MaterialTheme.colorScheme.primary)
                                                } else if (site.title.isNotBlank()) {
                                                    Text(site.title.substring(0, site.title.offsetByCodePoints(0, 1)).uppercase(), style = MaterialTheme.typography.titleMedium)
                                                } else {
                                                    DinoGlyph(Glyph.Globe, MaterialTheme.colorScheme.primary)
                                                }
                                            }
                                            Text(site?.title ?: "Add new", maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.labelMedium)
                                        }
                                    }
                                }
                                repeat(4 - row.size) { Box(Modifier.weight(1f)) }
                            }
                        }
                    }
                }
            }
            if (data.preferences.showClock) {
                GlassSurface(Modifier.fillMaxWidth(), shape = GlassTokens.sheet, engine = engine.takeIf { dock == null }, variant = variant) {
                    Column(Modifier.padding(horizontal = 18.dp, vertical = 6.dp)) {
                        val format = if (data.preferences.clock24) {
                            DateTimeFormatter.ofPattern(if (data.preferences.showSeconds) "HH:mm:ss" else "HH:mm")
                        } else {
                            DateTimeFormatter.ofPattern(if (data.preferences.showSeconds) "h:mm:ss a" else "h:mm a")
                        }
                        Text(time.format(format), fontSize = 48.sp, fontWeight = FontWeight.Light)
                        if (data.preferences.showDate) Text(time.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.FULL)))
                    }
                }
            }
            if (data.preferences.showSearchBox) {
                GlassSurface(Modifier.fillMaxWidth(), engine = engine, variant = variant) {
                    GlassButton(onClick = search, modifier = Modifier.fillMaxWidth()) {
                        Row(Modifier.fillMaxWidth().padding(vertical = DinoMetrics.compact), horizontalArrangement = Arrangement.spacedBy(DinoMetrics.compact)) {
                            if (data.preferences.engine == SearchEngine.Google) {
                                Image(painterResource(R.drawable.google_search), contentDescription = null, modifier = Modifier.size(24.dp))
                            } else {
                                DinoGlyph(Glyph.Search, MaterialTheme.colorScheme.onSurface)
                            }
                            Text("Search with " + data.preferences.engine.label)
                        }
                    }
                }
            }
            if (data.preferences.startWidgets) {
                GlassSurface {
                    Text("Shields · $blocked requests blocked this session", modifier = Modifier.padding(DinoMetrics.compact))
                }
                data.history.firstOrNull()?.let { visit ->
                    FilledTonalButton(onClick = { open(visit.url) }) { Text("Recent · " + visit.title, maxLines = 1) }
                }
            }
        }
        Row(
            Modifier.align(Alignment.BottomCenter).widthIn(max = 560.dp).fillMaxWidth()
                .padding(start = 16.dp, end = 12.dp, bottom = footerClearance + 4.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(Modifier.weight(1f)) {
                wallpaperCredit(data.preferences.wallpaper)?.let { credit ->
                    Text(
                        when (data.preferences.wallpaper) {
                            StartWallpaper.Aurora, StartWallpaper.Canyon -> credit
                            else -> "Photo by $credit"
                        },
                        Modifier.background(Color.Black.copy(alpha = .36f), GlassTokens.capsule).padding(horizontal = 8.dp, vertical = 4.dp),
                        color = Color.White,
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
            TextButton(
                onClick = customize,
                modifier = Modifier.background(
                    if (wallpaper == null) Color.Transparent else Color.Black.copy(alpha = .36f),
                    GlassTokens.capsule
                )
            ) { Text("Customize", color = foreground) }
        }
        if (dock != null) {
            Box(Modifier.align(Alignment.BottomCenter).padding(horizontal = browserDockInset, vertical = browserDockGap)) {
                dock(engine, variant)
            }
        }
    }
    newShortcut?.let { shortcut -> editShortcuts?.let { ShortcutEditor(shortcut, it) { newShortcut = null } } }
}
