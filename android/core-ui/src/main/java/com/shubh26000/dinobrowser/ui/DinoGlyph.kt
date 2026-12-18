package com.shubh26000.dinobrowser.ui

import androidx.annotation.DrawableRes
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.MotionMode

enum class Glyph(@DrawableRes val image: Int) {
    Shield(R.drawable.dino_symbol_verified_user),
    Share(R.drawable.dino_symbol_share),
    Download(R.drawable.dino_symbol_download),
    Speaker(R.drawable.dino_symbol_volume_up),
    Back(R.drawable.dino_symbol_arrow_back),
    Forward(R.drawable.dino_symbol_arrow_forward),
    Reload(R.drawable.dino_symbol_refresh),
    Stop(R.drawable.dino_symbol_stop),
    Close(R.drawable.dino_symbol_close),
    Add(R.drawable.dino_symbol_add),
    Home(R.drawable.dino_symbol_home),
    Search(R.drawable.dino_symbol_search),
    Bookmark(R.drawable.dino_symbol_bookmark),
    Tabs(R.drawable.dino_symbol_tab),
    Menu(R.drawable.dino_symbol_menu),
    Globe(R.drawable.dino_symbol_language)
}

@Composable
fun DinoIconButton(glyph: Glyph, label: String, enabled: Boolean = true, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val motion = LocalDinoMotion.current == MotionMode.System
    val scale by animateFloatAsState(
        if (enabled && pressed && motion) .91f else 1f,
        if (motion) spring(.83f, if (pressed) 1050f else 690f) else snap(),
        label = "icon press"
    )
    IconButton(
        onClick = onClick,
        enabled = enabled,
        interactionSource = interaction,
        modifier = Modifier.semantics { contentDescription = label }.graphicsLayer {
            scaleX = scale
            scaleY = scale
        }
    ) {
        DinoGlyph(glyph, MaterialTheme.colorScheme.onSurface.copy(alpha = if (enabled) 1f else 0.46f))
    }
}

@Composable
fun DinoGlyph(glyph: Glyph, color: Color) {
    Icon(painterResource(glyph.image), contentDescription = null, modifier = Modifier.size(24.dp), tint = color)
}
