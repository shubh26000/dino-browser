package com.shubh26000.dinobrowser.browser

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.util.AtomicFile
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.StartWallpaper
import java.io.File
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal val LocalPhotoRevision = compositionLocalOf { "" }
private fun photoFile(context: Context) = File(context.noBackupFilesDir, "start-photo.jpg")

internal suspend fun removeStartPhoto(context: Context) = withContext(Dispatchers.IO) { AtomicFile(photoFile(context)).delete() }

internal fun readWallpaper(context: Context, resource: Int, options: BitmapFactory.Options): Bitmap? = if (resource == 0) BitmapFactory.decodeFile(photoFile(context).path, options) else BitmapFactory.decodeResource(context.resources, resource, options)

internal fun sampledPhoto(bytes: ByteArray): Bitmap {
    val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
    val edge = maxOf(options.outWidth, options.outHeight)
    require(edge in 1..32768 && minOf(options.outWidth, options.outHeight) > 0) { "Choose a smaller, supported image." }
    options.inSampleSize = 1
    while (edge > 2400 * options.inSampleSize) options.inSampleSize *= 2
    options.inJustDecodeBounds = false
    val decoded = requireNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)) { "Could not decode this image." }
    val orientation = runCatching {
        ExifInterface(bytes.inputStream()).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)
    }.getOrDefault(1)
    val transform = Matrix().apply {
        if (orientation in listOf(2, 4, 5, 7)) setScale(-1f, 1f)
        when (orientation) {
            3, 4 -> postRotate(180f)
            6, 7 -> postRotate(90f)
            5, 8 -> postRotate(-90f)
        }
    }
    if (transform.isIdentity) return decoded
    return Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, transform, true).also {
        if (it !== decoded) decoded.recycle()
    }
}

private suspend fun importPhoto(context: Context, uri: Uri) = withContext(Dispatchers.IO) {
    require(uri.scheme == "content")
    val bytes = requireNotNull(context.contentResolver.openInputStream(uri)).use { readAtMost(it, 24 * 1024 * 1024) }
    val photo = sampledPhoto(bytes)
    val file = AtomicFile(photoFile(context))
    try {
        val output = file.startWrite()
        try {
            check(photo.compress(Bitmap.CompressFormat.JPEG, 92, output))
            file.finishWrite(output)
        } catch (error: Exception) {
            file.failWrite(output)
            throw error
        }
    } finally {
        photo.recycle()
    }
}

@Composable
internal fun PhotoPicker(prefs: Preferences, update: ((Preferences) -> Preferences) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var error by remember { mutableStateOf(false) }
    var working by remember { mutableStateOf(false) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            scope.launch {
                error = false
                working = true
                try {
                    importPhoto(context, uri)
                    val revision = UUID.randomUUID().toString()
                    update { it.copy(wallpaper = StartWallpaper.Custom, shufflePhotos = false, photoRevision = revision) }
                } catch (cancel: CancellationException) {
                    throw cancel
                } catch (_: Exception) {
                    error = true
                } finally {
                    working = false
                }
            }
        }
    }
    Row {
        TextButton({ picker.launch(arrayOf("image/*")) }, enabled = !working) {
            Text(
                if (working) {
                    "Importing…"
                } else if (prefs.photoRevision.isBlank()) {
                    "Choose photo"
                } else {
                    "Replace photo"
                }
            )
        }
        if (prefs.photoRevision.isNotBlank()) {
            TextButton({
                scope.launch {
                    withContext(Dispatchers.IO) { AtomicFile(photoFile(context)).delete() }
                    update { it.copy(photoRevision = "", wallpaper = if (it.wallpaper == StartWallpaper.Custom) StartWallpaper.RedwoodMist else it.wallpaper) }
                }
            }, enabled = !working) { Text("Remove photo") }
        }
    }
    if (error) Text("Choose a supported photo under 24 MB.")
}
