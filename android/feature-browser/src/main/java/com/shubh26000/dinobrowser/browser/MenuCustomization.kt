package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.ListItem
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.glass.GlassToggle

@Composable
internal fun MenuCustomization(
    actions: List<ControlAction>,
    preferences: Preferences,
    change: ((Preferences) -> Preferences) -> Unit,
    close: () -> Unit
) {
    val context = LocalContext.current
    val labels = actions.distinctBy { it.menuId(context) }
    val pinned = preferences.pinnedMenuActions
    val ordered = labels.sortedBy { pinned.indexOf(it.menuId(context)).takeIf { index -> index >= 0 } ?: Int.MAX_VALUE }
    OverlaySurface(stringResource(R.string.glass_custom_menu), preferences, Detent.Full, {}, close) {
        LazyColumn(contentPadding = PaddingValues(bottom = 16.dp)) {
            item {
                ListItem(
                    headlineContent = { Text("Smart order") },
                    supportingContent = { Text("Show frequently used actions first using on-device counts.") },
                    trailingContent = { GlassToggle(preferences.smartMenuOrder, { value -> change { it.copy(smartMenuOrder = value) } }) }
                )
                TextButton(onClick = { change { it.copy(hiddenMenuActions = emptySet(), pinnedMenuActions = emptyList(), menuActionCounts = emptyMap(), smartMenuOrder = false) } }) {
                    Text("Reset menu")
                }
            }
            items(ordered, key = { it.menuId(context) }) { action ->
                val id = action.menuId(context)
                val index = pinned.indexOf(id)
                val shown = id !in preferences.hiddenMenuActions
                ListItem(
                    headlineContent = { Text(stringResource(action.title)) },
                    supportingContent = {
                        Row {
                            TextButton(
                                enabled = shown && (index >= 0 || pinned.size < 6),
                                onClick = {
                                    change { p ->
                                        val pins = p.pinnedMenuActions
                                        p.copy(pinnedMenuActions = if (id in pins) pins - id else (pins + id).take(6))
                                    }
                                }
                            ) { Text(if (index >= 0) "Unpin" else "Pin") }
                            if (index > 0) {
                                TextButton(onClick = { change { it.copy(pinnedMenuActions = move(it.pinnedMenuActions, id, -1)) } }) { Text("Move up") }
                            }
                        }
                    },
                    trailingContent = {
                        GlassToggle(shown, { show ->
                            change {
                                if (show) {
                                    it.copy(hiddenMenuActions = it.hiddenMenuActions - id)
                                } else {
                                    it.copy(hiddenMenuActions = it.hiddenMenuActions + id, pinnedMenuActions = it.pinnedMenuActions - id)
                                }
                            }
                        })
                    }
                )
            }
        }
    }
}
