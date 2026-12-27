package com.shubh26000.dinobrowser.browser

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.BrowserData
import com.shubh26000.dinobrowser.data.MotionMode
import com.shubh26000.dinobrowser.data.SavedTab
import com.shubh26000.dinobrowser.data.StartTask
import com.shubh26000.dinobrowser.data.StartWallpaper
import com.shubh26000.dinobrowser.glass.GlassButton
import com.shubh26000.dinobrowser.ui.DinoGlyph
import com.shubh26000.dinobrowser.ui.Glyph
import com.shubh26000.dinobrowser.ui.LocalDinoMotion

internal class HomePhotos(private val pinned: StartWallpaper, private val shuffle: Boolean) {
    private val photos = mutableMapOf<String, StartWallpaper>()
    private val choices = StartWallpaper.entries.filterNot { it == StartWallpaper.Theme || it == StartWallpaper.Custom }
    private val deck = ArrayDeque(listOf(pinned) + (choices - pinned).shuffled())
    private var last = pinned

    private fun next(): StartWallpaper {
        if (!shuffle || pinned == StartWallpaper.Theme) return pinned
        if (deck.isEmpty()) {
            deck.addAll(choices.shuffled())
            if (deck.first() == last) deck.addLast(deck.removeFirst())
        }
        return deck.removeFirst().also { last = it }
    }

    fun sync(ids: List<String>): Map<String, StartWallpaper> {
        photos.keys.retainAll(ids.toSet())
        ids.forEach { photos.getOrPut(it, ::next) }
        return photos.toMap()
    }
}

@Composable
internal fun HomeSweep(tabId: String, modifier: Modifier) {
    if (LocalDinoMotion.current != MotionMode.System) return
    val phase = remember(tabId) { Animatable(0f) }
    LaunchedEffect(phase) { phase.animateTo(1f, tween(420)) }
    Canvas(modifier) {
        if (phase.value < 1f) {
            val x = size.width * (phase.value * 2.6f - 1.25f)
            drawRect(
                Brush.linearGradient(
                    listOf(Color.Transparent, Color.White.copy(alpha = .14f), Color.Transparent),
                    Offset(x, 0f),
                    Offset(x + size.width, size.width * .12f)
                )
            )
        }
    }
}

@Composable
internal fun AnimatedDinoMenu(open: Boolean) {
    val fraction by animateFloatAsState(
        if (open) 1f else 0f,
        if (LocalDinoMotion.current == MotionMode.System) tween(225) else snap(),
        label = "Menu mark"
    )
    Box(Modifier.size(28.dp), contentAlignment = Alignment.Center) {
        Box(
            Modifier.graphicsLayer {
                alpha = 1f - fraction
                rotationZ = fraction * 30f
            }
        ) {
            DinoGlyph(Glyph.Menu, MaterialTheme.colorScheme.onSurface)
        }
        Image(
            painterResource(R.drawable.dino_menu_mark),
            null,
            Modifier.size(28.dp).graphicsLayer {
                alpha = fraction
                rotationZ = (fraction - 1f) * 24f
                scaleX = .7f + .3f * fraction
                scaleY = scaleX
            }.background(Color(0xff9de5d2), CircleShape).padding(3.dp)
        )
    }
}

private val checklistSaver = listSaver<List<StartTask>, String>(
    save = { tasks -> tasks.map { (if (it.done) "1" else "0") + it.text } },
    restore = { tasks -> tasks.map { StartTask(it.drop(1), it.startsWith("1")) } }
)

@Composable
internal fun NotebookButton(data: BrowserData, save: (String, List<StartTask>, () -> Unit) -> Unit) {
    var open by rememberSaveable { mutableStateOf(false) }
    GlassButton({ open = true }) { Text("Notes", style = MaterialTheme.typography.labelLarge) }
    if (!open) return
    var notes by rememberSaveable { mutableStateOf(data.notes) }
    var tasks by rememberSaveable(stateSaver = checklistSaver) { mutableStateOf(data.tasks) }
    var pending by rememberSaveable { mutableStateOf("") }
    fun updated() = if (pending.isBlank()) tasks else tasks + StartTask(pending.trim())
    AlertDialog(
        onDismissRequest = { open = false },
        title = { Text("Notes & tasks") },
        text = {
            LazyColumn(Modifier.heightIn(max = 380.dp)) {
                item {
                    OutlinedTextField(notes, { notes = it.take(8000) }, Modifier.fillMaxWidth(), label = { Text("Notes on this device") }, minLines = 3, maxLines = 6)
                }
                itemsIndexed(tasks) { index, task ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(task.done, { done -> tasks = tasks.toMutableList().apply { set(index, task.copy(done = done)) } })
                        Text(task.text, Modifier.weight(1f))
                        TextButton({ tasks = tasks.toMutableList().apply { removeAt(index) } }) { Text("Remove") }
                    }
                }
                if (tasks.size < 50) {
                    item {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(pending, { pending = it.take(200) }, Modifier.weight(1f), singleLine = true, label = { Text("New task") })
                            TextButton({
                                tasks = updated()
                                pending = ""
                            }, enabled = pending.isNotBlank()) { Text("Add") }
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton({ save(notes, updated()) { open = false } }) { Text("Save") } },
        dismissButton = { TextButton({ open = false }) { Text("Cancel") } }
    )
}

@Composable
internal fun ClosedTabsDialog(entries: List<SavedTab>, hasRoom: Boolean, dismiss: () -> Unit, restore: (String) -> Unit) {
    AlertDialog(
        onDismissRequest = dismiss,
        title = { Text("Recently closed") },
        text = {
            if (!hasRoom) {
                Text("Close a tab first to make room.")
            } else {
                LazyColumn(Modifier.heightIn(max = 380.dp)) {
                    items(entries, key = { it.id }) { entry ->
                        Column(Modifier.fillMaxWidth().clickable { restore(entry.id) }.padding(vertical = 14.dp)) {
                            Text(entry.title.ifBlank { entry.url ?: "New tab" }, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            entry.url?.let { Text(it, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton(dismiss) { Text("Done") } }
    )
}
