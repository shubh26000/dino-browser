package com.shubh26000.dinobrowser.browser

import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.SoundOutput
import com.shubh26000.dinobrowser.ui.DinoMetrics
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

@Composable
internal fun currentSoundOutput(): SoundOutput {
    val context = LocalContext.current
    val manager = remember(context) { context.getSystemService(AudioManager::class.java) }
    fun read() = if (manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any { it.type in headphoneTypes }) SoundOutput.Headphones else SoundOutput.Speakers
    var route by remember(manager) { mutableStateOf(read()) }
    DisposableEffect(manager) {
        val listener = object : AudioDeviceCallback() {
            override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>) {
                route = read()
            }
            override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>) {
                route = read()
            }
        }
        manager.registerAudioDeviceCallback(listener, Handler(Looper.getMainLooper()))
        onDispose { manager.unregisterAudioDeviceCallback(listener) }
    }
    return route
}

private val headphoneTypes = setOf(
    AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
    AudioDeviceInfo.TYPE_WIRED_HEADSET,
    AudioDeviceInfo.TYPE_USB_HEADSET,
    AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,
    AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
    AudioDeviceInfo.TYPE_BLE_HEADSET
)

internal fun outputCurve(route: SoundOutput): List<Int> = when (route) {
    SoundOutput.Headphones -> listOf(1, 2, 2, 1, 0, 0, -1, -1, 0, 1)
    else -> listOf(3, 3, 2, 0, -1, 0, 1, 2, 1, 0)
}

internal fun validatePresetImport(saved: Map<String, List<Int>>, incoming: Map<String, List<Int>>) {
    require((saved.keys + incoming.keys).size <= 24) { "Import exceeds 24 presets. Remove a preset first." }
    require(incoming.none { (name, bands) -> name in saved && saved[name] != bands }) { "Rename conflicting presets before importing." }
}

internal fun decodePresets(text: String): Map<String, List<Int>> {
    val root = JSONObject(text)
    require(root.optInt("version") == 1) { "Unsupported preset file version." }
    val values = root.getJSONObject("presets")
    require(values.length() in 1..24) { "A preset file must include 1 to 24 curves." }
    return values.keys().asSequence().associateWith { name ->
        require(name.isNotBlank() && name == name.trim() && name.length <= 40 && name.none(Char::isISOControl)) { "Invalid preset name." }
        val bands = values.getJSONArray(name)
        require(bands.length() == 10) { "A preset must have ten bands." }
        List(10) { index ->
            val value = bands[index] as? Int ?: error("Each band must be a whole number.")
            require(value in -12..12) { "Band values must be between -12 and 12 dB." }
            value
        }
    }
}

@Composable
internal fun PresetPanel(p: Preferences, route: SoundOutput, current: List<Int>?, update: ((Preferences) -> Preferences) -> Unit, close: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var label by remember { mutableStateOf("") }
    var operation by remember { mutableStateOf<Pair<String?, List<Int>>?>(null) }
    var notice by remember { mutableStateOf("") }
    val export = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { target ->
        if (target != null) {
            scope.launch {
                notice = runCatching {
                    withContext(Dispatchers.IO) {
                        val presets = JSONObject().apply { p.customPresets.forEach { (name, bands) -> put(name, JSONArray(bands)) } }
                        val text = JSONObject().put("version", 1).put("presets", presets).toString()
                        context.contentResolver.openOutputStream(target, "wt")?.bufferedWriter()?.use { it.write(text) }
                            ?: error("Could not open the export file.")
                    }
                }.fold({ "Presets exported" }, { it.message.orEmpty() })
            }
        }
    }
    val import = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { source ->
        if (source != null) {
            scope.launch {
                notice = runCatching {
                    val presets = withContext(Dispatchers.IO) {
                        context.contentResolver.openInputStream(source)?.use { decodePresets(readAtMost(it, 32 * 1024).toString(Charsets.UTF_8)) }
                            ?: error("Could not open the preset file.")
                    }
                    validatePresetImport(p.customPresets, presets)
                    update { before ->
                        validatePresetImport(before.customPresets, presets)
                        before.copy(customPresets = before.customPresets + presets)
                    }
                }.fold({ "Presets imported" }, { it.message.orEmpty() })
            }
        }
    }
    OverlaySurface("Sound profiles and presets", p, Detent.Full, {}, close) {
        LazyColumn(Modifier.padding(horizontal = DinoMetrics.gutter)) {
            item {
                SettingsHeading("Output profile")
                Text("Detected output · ${route.name}")
                Row {
                    SoundOutput.entries.forEach { output ->
                        FilterChip(p.soundOutput == output, { update { it.copy(soundOutput = output, soundUseRoute = true) } }, { Text(output.name) })
                    }
                }
                FilterChip(p.soundUseRoute, { update { it.copy(soundUseRoute = !it.soundUseRoute) } }, { Text("Apply output curve to enabled EQ") })
                SettingsHeading("Custom presets")
                Button(enabled = current != null && p.customPresets.size < 24, onClick = {
                    label = ""
                    current?.let { operation = null to it }
                }) { Text("Save current curve") }
                Row {
                    TextButton(onClick = { import.launch(arrayOf("application/json", "text/plain", "application/octet-stream")) }) { Text("Import JSON") }
                    TextButton(enabled = p.customPresets.isNotEmpty(), onClick = { export.launch("Dino-sound-presets.json") }) { Text("Export JSON") }
                }
                if (notice.isNotBlank()) Text(notice)
            }
            items(p.customPresets.entries.toList(), key = { it.key }) { (name, curve) ->
                Row {
                    Text(name, Modifier.weight(1f))
                    TextButton(onClick = {
                        label = name
                        operation = name to curve
                    }) { Text("Rename") }
                    TextButton(onClick = { update { it.copy(customPresets = it.customPresets - name) } }) { Text("Delete") }
                }
            }
        }
    }
    operation?.let { (old, bands) ->
        val name = label.trim()
        AlertDialog(
            onDismissRequest = { operation = null },
            title = { Text(if (old == null) "Save current curve" else "Rename preset") },
            text = { Column { OutlinedTextField(label, { label = it.take(40) }, label = { Text("Preset name") }, singleLine = true) } },
            confirmButton = {
                Button(enabled = name.isNotEmpty() && (name == old || name !in p.customPresets), onClick = {
                    update { it.copy(customPresets = (it.customPresets - old.orEmpty()) + (name to bands)) }
                    operation = null
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { operation = null }) { Text("Cancel") } }
        )
    }
}
