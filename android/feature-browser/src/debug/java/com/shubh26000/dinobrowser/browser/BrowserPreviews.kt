package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import com.shubh26000.dinobrowser.data.BrowserTheme
import com.shubh26000.dinobrowser.data.PanelTile
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.ui.DinoTheme
import com.shubh26000.dinobrowser.ui.Glyph

@Preview(name = "Phone portrait", widthDp = 393, heightDp = 830)
@Preview(name = "Phone landscape", widthDp = 780, heightDp = 380)
@Preview(name = "Tablet", widthDp = 864, heightDp = 1000)
@Preview(name = "Large font", widthDp = 393, heightDp = 830, fontScale = 2f)
@Preview(name = "RTL", widthDp = 393, heightDp = 830, locale = "ar")
@Composable
private fun ControlPanelDark() = PreviewControlPanel(BrowserTheme.Dino)

@Preview(name = "Dino Light", widthDp = 393, heightDp = 830)
@Composable
private fun ControlPanelLight() = PreviewControlPanel(BrowserTheme.Light)

@Preview(name = "Private palette", widthDp = 393, heightDp = 830)
@Composable
private fun ControlPanelPrivatePalette() = PreviewControlPanel(BrowserTheme.Night, true)

@Preview(name = "Phone Settings", widthDp = 393, heightDp = 830)
@Preview(name = "Two-pane Settings", widthDp = 864, heightDp = 1000)
@Preview(name = "Large font Settings", widthDp = 393, heightDp = 830, fontScale = 2f)
@Preview(name = "RTL Settings", widthDp = 393, heightDp = 830, locale = "ar")
@Composable
private fun SettingsLayouts() {
    DinoTheme(BrowserTheme.Dino) {
        Surface(Modifier.fillMaxSize()) {
            SettingsScreen(Preferences(), null, {}, {}, {}, Modifier.fillMaxSize())
        }
    }
}

@Composable
private fun PreviewControlPanel(theme: BrowserTheme, private: Boolean = false) {
    val p = Preferences(theme = theme)
    val mockActions = listOf(
        ControlAction(R.string.panel_settings, Glyph.Menu, {}),
        ControlAction(R.string.panel_downloads, Glyph.Download, {})
    )
    val tiles = PanelTile.default.map { tile ->
        TileControl(tile, ControlAction(tile.title(), if (tile == PanelTile.Shields) Glyph.Shield else Glyph.Globe, {}))
    }
    DinoTheme(theme, private) {
        BrowserControlPanel(
            p, "https://example.com/", null, ShieldPolicy.resolve(p), ShieldStats(blocked = 4),
            false, true, emptyList(), Detent.Half, {}, tiles,
            listOf(ActionGroup(R.string.panel_browser, mockActions)), mockActions, {}, {}, 100,
            {}, {}, {}, {}, {}, {}, null, {}
        )
    }
}
