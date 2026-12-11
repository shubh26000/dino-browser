package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.shubh26000.dinobrowser.data.BrowserData
import com.shubh26000.dinobrowser.data.SearchEngine
import com.shubh26000.dinobrowser.data.defaultShortcuts
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.Glyph
import com.shubh26000.dinobrowser.ui.LocalDinoPalette
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import kotlinx.coroutines.delay

@Composable
internal fun BrowserStart(
    data: BrowserData,
    search: () -> Unit,
    open: (String) -> Unit,
    customize: () -> Unit,
    blocked: Int,
    modifier: Modifier = Modifier
) {
    val palette = LocalDinoPalette.current
    val wallpaper = wallpaperImage(data.preferences.wallpaper)
    val foreground = if (wallpaper == null) Color(palette.text) else Color.White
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
        contentAlignment = Alignment.Center
    ) {
        wallpaper?.let { photo ->
            Image(painterResource(photo), contentDescription = null, modifier = Modifier.matchParentSize(), contentScale = ContentScale.Crop)
            Box(Modifier.matchParentSize().background(Color.Black.copy(alpha = 0.53f)))
        }
        Column(
            Modifier.fillMaxWidth().widthIn(max = 560.dp).verticalScroll(rememberScrollState())
                .padding(DinoMetrics.screenMargin),
            verticalArrangement = Arrangement.spacedBy(DinoMetrics.gutter)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(DinoMetrics.compact)) {
                val icon = LocalContext.current.applicationInfo.icon
                if (icon != 0) Image(painterResource(icon), contentDescription = null, modifier = Modifier.size(36.dp))
                Text("Dino Browser", color = foreground, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                TextButton(onClick = customize) { Text("Customize", color = foreground) }
            }
            if (data.preferences.showClock) {
                Column {
                    val format = if (data.preferences.clock24) {
                        DateTimeFormatter.ofPattern(if (data.preferences.showSeconds) "HH:mm:ss" else "HH:mm")
                    } else {
                        DateTimeFormatter.ofPattern(if (data.preferences.showSeconds) "h:mm:ss a" else "h:mm a")
                    }
                    Text(time.format(format), color = foreground, fontSize = 48.sp, fontWeight = FontWeight.Light)
                    if (data.preferences.showDate) Text(time.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.FULL)), color = foreground)
                }
            }
            if (data.preferences.showSearchBox) {
                FilledTonalButton(onClick = search, modifier = Modifier.fillMaxWidth()) {
                    Row(Modifier.fillMaxWidth().padding(vertical = DinoMetrics.compact), horizontalArrangement = Arrangement.spacedBy(DinoMetrics.compact)) {
                        if (data.preferences.engine == SearchEngine.Google) {
                            Image(painterResource(R.drawable.google_search), contentDescription = null, modifier = Modifier.size(24.dp))
                        } else {
                            DinoGlyph(Glyph.Search, Color(palette.accent))
                        }
                        Text("Search with " + data.preferences.engine.label)
                    }
                }
            }
            val sites = data.shortcuts ?: defaultShortcuts
            if (data.preferences.showShortcuts) {
                sites.chunked(3).forEach { row ->
                    Row(horizontalArrangement = Arrangement.spacedBy(DinoMetrics.compact)) {
                        row.forEach { site ->
                            OutlinedButton(
                                onClick = { open(site.url) },
                                modifier = Modifier.weight(1f),
                                border = BorderStroke(DinoMetrics.hairline, Color(palette.outline))
                            ) {
                                Text(site.title, color = foreground, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                            }
                        }
                    }
                }
            }
            if (data.preferences.startWidgets) {
                Surface(color = MaterialTheme.colorScheme.surface.copy(alpha = 0.9f), shape = MaterialTheme.shapes.medium) {
                    Text("Shields · $blocked requests blocked this session", modifier = Modifier.padding(DinoMetrics.compact))
                }
                data.history.firstOrNull()?.let { visit ->
                    FilledTonalButton(onClick = { open(visit.url) }) { Text("Recent · " + visit.title, maxLines = 1) }
                }
            }
        }
    }
}
