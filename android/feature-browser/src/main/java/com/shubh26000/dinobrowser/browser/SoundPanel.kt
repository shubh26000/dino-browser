package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.SitePreferences
import com.shubh26000.dinobrowser.glass.GlassSlider
import com.shubh26000.dinobrowser.ui.DinoMetrics
import kotlin.math.roundToInt

internal val soundPresets = linkedMapOf(
    R.string.eq_flat to List(10) { 0 },
    R.string.eq_bass to listOf(8, 7, 5, 3, 1, 0, 0, 0, 0, 0),
    R.string.eq_treble to listOf(0, 0, 0, 0, 0, 0, 1, 3, 5, 7),
    R.string.eq_night_listening to listOf(-5, -4, -3, -2, 0, 1, 2, 1, -1, -2),
    R.string.eq_podcast to listOf(-6, -5, -3, -2, 0, 2, 3, 2, -1, -3),
    R.string.eq_voice to listOf(-5, -4, -2, 0, 3, 5, 4, 2, 0, -2),
    R.string.eq_rock to listOf(5, 4, 2, -1, -2, 0, 2, 4, 4, 2),
    R.string.eq_pop to listOf(1, 2, 3, 3, 1, 0, 2, 3, 2, 0),
    R.string.eq_classical to listOf(3, 2, 1, 0, -1, -1, 0, 2, 3, 4)
)

@Composable
internal fun SoundPanel(
    p: Preferences,
    sound: SitePreferences,
    canMute: Boolean,
    status: SoundStatus,
    update: ((SitePreferences) -> SitePreferences) -> Unit,
    preview: (List<Int>?) -> Unit,
    compare: State<Boolean>,
    onCompare: (Boolean) -> Unit,
    managePresets: (() -> Unit)?,
    settings: () -> Unit,
    dismiss: () -> Unit,
    backdrop: com.shubh26000.dinobrowser.glass.GlassBackdrop? = null
) {
    val latestCompare by rememberUpdatedState(onCompare)
    var presets by remember { mutableStateOf(false) }
    OverlaySurface(stringResource(R.string.panel_sound), p, Detent.Full, {}, dismiss, backdrop = backdrop) {
        LazyColumn {
            item {
                val supported = EqualizerEngine.supported
                val statusLabel = when {
                    !p.soundEnabled -> R.string.eq_globally_off
                    !supported -> R.string.eq_unavailable
                    status.mode == "active" -> R.string.eq_active
                    status.mode == "compare" -> R.string.eq_compare_active
                    status.mode == "gesture" -> R.string.eq_gesture
                    status.mode == "checking" -> R.string.eq_checking
                    status.mode in setOf("unsupported", "direct") -> R.string.eq_direct
                    sound.equalizer -> R.string.eq_play
                    else -> R.string.eq_off
                }
                ListItem(
                    supportingContent = { Text(stringResource(statusLabel)) },
                    trailingContent = {
                        Switch(
                            sound.equalizer,
                            { enabled -> update { it.copy(equalizer = enabled) } },
                            enabled = supported && p.soundEnabled && !sound.muted
                        )
                    }
                ) { Text(stringResource(R.string.eq_enabled)) }
                if (status.mode in setOf("checking", "active", "compare")) {
                    Column(Modifier.padding(horizontal = DinoMetrics.gutter)) {
                        Text(stringResource(R.string.eq_meter))
                        LinearProgressIndicator(progress = { (status.output * 2.5f).coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth())
                    }
                }
                PreferenceToggle(R.string.panel_muted, sound.muted, sound.muted, canMute) { muted -> update { it.copy(muted = muted) } }
                Row(Modifier.fillMaxWidth().padding(horizontal = DinoMetrics.compact), horizontalArrangement = Arrangement.SpaceBetween) {
                    Column {
                        TextButton(onClick = { presets = true }) { Text(stringResource(R.string.eq_presets)) }
                        DropdownMenu(presets, { presets = false }) {
                            soundPresets.forEach { (label, curve) ->
                                DropdownMenuItem(text = { Text(stringResource(label)) }, onClick = {
                                    preview(null)
                                    update { it.copy(bands = curve) }
                                    presets = false
                                })
                            }
                            p.customPresets.forEach { (name, curve) ->
                                DropdownMenuItem(text = { Text(name) }, onClick = {
                                    preview(null)
                                    update { it.copy(bands = curve) }
                                    presets = false
                                })
                            }
                            if (managePresets != null) {
                                DropdownMenuItem(text = { Text("Manage custom presets") }, onClick = {
                                    presets = false
                                    managePresets()
                                })
                            }
                        }
                    }
                    if (p.soundCompareToggle) {
                        TextButton(onClick = { onCompare(!compare.value) }) {
                            Text(stringResource(if (compare.value) R.string.eq_compare_active else R.string.eq_compare))
                        }
                    } else {
                        val label = stringResource(R.string.eq_hold)
                        Button(
                            onClick = {},
                            modifier = Modifier.pointerInput(Unit) {
                                detectTapGestures(onPress = {
                                    latestCompare(true)
                                    try {
                                        tryAwaitRelease()
                                    } finally {
                                        latestCompare(false)
                                    }
                                })
                            }.semantics { contentDescription = label }
                        ) { Text(label) }
                    }
                    TextButton(onClick = settings) { Text(stringResource(R.string.panel_settings)) }
                }
            }
            itemsIndexed(EqualizerEngine.frequencies) { index, hz ->
                val band = sound.bands.getOrElse(index) { 0 }
                var drag by remember(band) { mutableStateOf(band.toFloat()) }
                Column(Modifier.padding(horizontal = DinoMetrics.gutter)) {
                    Text(stringResource(R.string.eq_band, hz, drag.roundToInt()))
                    val label = stringResource(R.string.eq_band, hz, drag.roundToInt())
                    GlassSlider(
                        value = drag,
                        change = { value ->
                            drag = value
                            preview(sound.bands.toMutableList().apply { this[index] = value.roundToInt() })
                        },
                        finish = {
                            update { rules -> rules.copy(bands = rules.bands.toMutableList().apply { this[index] = drag.roundToInt() }) }
                        },
                        modifier = Modifier.semantics { contentDescription = label },
                        range = -12f..12f,
                        steps = 23
                    )
                }
            }
            item { Text(stringResource(R.string.eq_scope), Modifier.padding(DinoMetrics.gutter), style = MaterialTheme.typography.bodySmall) }
        }
    }
}
