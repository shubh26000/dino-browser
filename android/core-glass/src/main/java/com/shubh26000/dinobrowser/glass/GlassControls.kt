package com.shubh26000.dinobrowser.glass

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarData
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import com.shubh26000.dinobrowser.data.MotionMode
import com.shubh26000.dinobrowser.ui.DinoMotion
import com.shubh26000.dinobrowser.ui.LocalDinoMotion
import com.shubh26000.dinobrowser.ui.revealDinoContent

@Composable
fun GlassSegmented(labels: List<String>, selectedIndex: Int, select: (Int) -> Unit, modifier: Modifier = Modifier, engine: GlassEngine? = null) {
    require(labels.isNotEmpty())
    GlassSurface(modifier, engine = engine) {
        BoxWithConstraints(Modifier.fillMaxWidth().selectableGroup().padding(3.dp)) {
            val width = maxWidth / labels.size
            val direction = LocalLayoutDirection.current
            val motion = LocalDinoMotion.current
            val offset by animateDpAsState(
                width * selectedIndex.coerceIn(labels.indices),
                if (motion == MotionMode.System) tween(225, easing = DinoMotion.standard) else snap(),
                label = "selection lens"
            )
            val contentColor = MaterialTheme.colorScheme.onSurface
            Box(Modifier.matchParentSize()) {
                Box(
                    Modifier.graphicsLayer { translationX = offset.toPx() * if (direction == LayoutDirection.Ltr) 1f else -1f }
                        .width(width).fillMaxHeight().background(contentColor.copy(alpha = .13f), GlassTokens.capsule)
                )
            }
            Row(Modifier.fillMaxWidth()) {
                labels.forEachIndexed { index, label ->
                    GlassButton({ select(index) }, Modifier.weight(1f).semantics { selected = selectedIndex == index }) {
                        Text(label, style = MaterialTheme.typography.labelLarge, textAlign = TextAlign.Center)
                    }
                }
            }
        }
    }
}

@Composable
fun GlassSearch(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    engine: GlassEngine? = null,
    variant: GlassVariant = GlassVariant.Regular,
    leading: (@Composable () -> Unit)? = null
) {
    GlassSurface(modifier, engine = engine, variant = variant) {
        GlassButton(onClick, Modifier.fillMaxWidth()) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                leading?.invoke()
                Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge)
            }
        }
    }
}

@Composable
fun GlassDialog(
    dismiss: () -> Unit,
    title: String,
    body: (@Composable () -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit
) {
    Dialog(onDismissRequest = dismiss) {
        GlassSurface(Modifier.fillMaxWidth().revealDinoContent(title, distance = 10.dp), GlassTokens.sheet) {
            Column(Modifier.fillMaxWidth().padding(20.dp)) {
                Text(title, style = MaterialTheme.typography.headlineSmall)
                body?.let { Box(Modifier.padding(top = 14.dp)) { it() } }
                Row(Modifier.align(Alignment.End).padding(top = 8.dp), content = actions)
            }
        }
    }
}

@Composable
fun GlassSnackbar(data: SnackbarData) {
    GlassSurface(Modifier.fillMaxWidth().padding(GlassTokens.margin).revealDinoContent(data, distance = 14.dp)) {
        Row(Modifier.fillMaxWidth().padding(start = 18.dp, end = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(data.visuals.message, Modifier.weight(1f).padding(vertical = 12.dp))
            data.visuals.actionLabel?.let { label -> TextButton(onClick = data::performAction) { Text(label) } }
            if (data.visuals.withDismissAction) TextButton(onClick = data::dismiss) { Text("Dismiss") }
        }
    }
}

@Composable
fun ScrollEdgeEffect(top: Boolean, modifier: Modifier = Modifier, tint: Color = MaterialTheme.colorScheme.background) {
    val colors = listOf(tint.copy(alpha = .68f), tint.copy(alpha = .18f), Color.Transparent)
    Box(modifier.fillMaxWidth().height(12.dp).background(Brush.verticalGradient(if (top) colors else colors.reversed())))
}
