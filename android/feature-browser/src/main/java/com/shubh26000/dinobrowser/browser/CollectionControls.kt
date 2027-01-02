package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.glass.GlassTier
import com.shubh26000.dinobrowser.glass.GlassTokens
import com.shubh26000.dinobrowser.glass.LocalGlassQuality
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.DinoIconButton
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.Glyph

@Composable
internal fun CollectionHeader(title: String, count: Int, done: () -> Unit, actions: @Composable RowScope.() -> Unit) {
    val colors = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().padding(horizontal = 6.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        DinoIconButton(Glyph.Back, "Return to browser", onClick = done)
        Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                title,
                Modifier.weight(1f, fill = false).semantics { heading() },
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                count.toString(),
                Modifier.background(colors.primary.copy(alpha = .13f), GlassTokens.capsule).padding(horizontal = 10.dp, vertical = 3.dp),
                color = colors.primary,
                style = MaterialTheme.typography.labelLarge
            )
        }
        actions()
    }
}

@Composable
internal fun CollectionSearch(state: TextFieldState, label: String, clearLabel: String, modifier: Modifier = Modifier, onGlass: Boolean = false) {
    val colors = MaterialTheme.colorScheme
    val focus = LocalFocusManager.current
    val solid = LocalGlassQuality.current.tier == GlassTier.Solid
    val surface = if (onGlass) {
        Modifier
    } else {
        Modifier.background(colors.surface.copy(alpha = if (solid) 1f else .72f), GlassTokens.capsule)
            .border(1.dp, colors.outline.copy(alpha = if (solid) .7f else .28f), GlassTokens.capsule)
    }
    BasicTextField(
        state = state,
        lineLimits = TextFieldLineLimits.SingleLine,
        modifier = modifier.semantics { contentDescription = label },
        textStyle = MaterialTheme.typography.bodyLarge.copy(color = colors.onSurface),
        cursorBrush = SolidColor(colors.primary),
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
        onKeyboardAction = { focus.clearFocus() },
        decorator = { input ->
            Row(
                Modifier.fillMaxWidth().heightIn(min = 50.dp)
                    .then(surface)
                    .padding(start = 16.dp, end = if (state.text.isEmpty()) 16.dp else 2.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                DinoGlyph(Glyph.Search, colors.primary)
                Box(Modifier.weight(1f)) {
                    if (state.text.isEmpty()) Text(label, color = colors.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    input()
                }
                if (state.text.isNotEmpty()) DinoIconButton(Glyph.Close, clearLabel, onClick = state::clearText)
            }
        }
    )
}

@Composable
internal fun CollectionOptions(label: String, color: Color = MaterialTheme.colorScheme.onSurface, onClick: () -> Unit) {
    IconButton(onClick, Modifier.semantics { contentDescription = label }) {
        Canvas(Modifier.size(22.dp)) {
            for (i in -1..1) drawCircle(color, 1.9.dp.toPx(), center + Offset(0f, i * 6.5.dp.toPx()))
        }
    }
}

@Composable
internal fun CollectionEmpty(title: String, detail: String, glyph: Glyph, modifier: Modifier = Modifier) {
    val colors = MaterialTheme.colorScheme
    Column(
        modifier.fillMaxWidth().padding(horizontal = DinoMetrics.screenMargin, vertical = 26.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Box(Modifier.size(106.dp), contentAlignment = Alignment.Center) {
            val shape = RoundedCornerShape(19.dp)
            Box(Modifier.size(62.dp, 76.dp).rotate(-19f).background(colors.primary.copy(alpha = .2f), shape))
            Box(
                Modifier.size(62.dp, 76.dp).rotate(10f).background(colors.primary, shape),
                contentAlignment = Alignment.Center
            ) {
                Icon(painterResource(glyph.image), null, Modifier.size(34.dp), tint = colors.onPrimary)
            }
        }
        Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
        Text(detail, Modifier.widthIn(max = 280.dp), style = MaterialTheme.typography.bodyMedium, color = colors.onSurfaceVariant, textAlign = TextAlign.Center)
    }
}
