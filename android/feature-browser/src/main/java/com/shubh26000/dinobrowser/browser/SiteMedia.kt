package com.shubh26000.dinobrowser.browser

import android.Manifest
import android.app.Activity
import android.app.PictureInPictureParams
import android.content.Context
import android.content.pm.PackageManager
import android.webkit.PermissionRequest
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.core.app.PictureInPictureModeChangedInfo
import androidx.core.content.ContextCompat
import androidx.core.util.Consumer
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

internal data class SiteMediaRequest(val tab: WebTab, val request: PermissionRequest, val permissions: Map<String, String>)

internal fun mediaPermissions(resources: Array<String>): Map<String, String> = resources.mapNotNull { resource ->
    when (resource) {
        PermissionRequest.RESOURCE_VIDEO_CAPTURE -> resource to Manifest.permission.CAMERA
        PermissionRequest.RESOURCE_AUDIO_CAPTURE -> resource to Manifest.permission.RECORD_AUDIO
        else -> null
    }
}.toMap()

internal fun matchesSecureOrigin(origin: String, page: String?): Boolean {
    val source = origin.toHttpUrlOrNull() ?: return false
    val site = page?.toHttpUrlOrNull() ?: return false
    return source.isHttps && site.isHttps && source.host == site.host && source.port == site.port
}

@Composable
internal fun MediaLifecycle(tabs: WebTabs, activity: Activity?, background: Boolean) {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val keepPlaying by rememberUpdatedState(background)
    DisposableEffect(lifecycle, tabs) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_STOP) {
                tabs.denyMedia()
                if (!keepPlaying && activity?.isInPictureInPictureMode != true) {
                    tabs.tabs.forEach { tab ->
                        tab.web?.evaluateJavascript("document.querySelectorAll('video,audio').forEach(media=>media.pause())", null)
                    }
                }
            }
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
}

@Composable
internal fun MediaPermissionPrompt(context: Context, tabs: WebTabs) {
    var requested by remember { mutableStateOf<SiteMediaRequest?>(null) }
    fun has(permission: String): Boolean = ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        requested?.let { next -> tabs.answerMedia(next, ::has) }
        requested = null
    }
    val candidate = tabs.mediaRequest ?: return
    if (requested != null) return
    val origin = candidate.request.origin.host.orEmpty()
    val resources = candidate.permissions.values.map { if (it == Manifest.permission.CAMERA) "camera" else "microphone" }.joinToString(" and ")
    com.shubh26000.dinobrowser.glass.GlassDialog(
        dismiss = tabs::denyMedia,
        title = "Allow $resources access?",
        body = { Text("$origin is requesting access while this tab is active.") }
    ) {
        TextButton(onClick = tabs::denyMedia) { Text("Block") }
        TextButton(onClick = {
            val missing = candidate.permissions.values.filterNot(::has).toTypedArray()
            if (missing.isEmpty()) {
                tabs.answerMedia(candidate, ::has)
            } else {
                requested = candidate
                launcher.launch(missing)
            }
        }) { Text("Allow once") }
    }
}

@Composable
internal fun FullscreenVideo(activity: Activity?, pip: Boolean, exit: () -> Unit, content: @Composable () -> Unit) {
    val available = activity != null && pip && activity.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
    var inPip by remember(activity) { mutableStateOf(activity?.isInPictureInPictureMode == true) }
    val component = activity as? ComponentActivity
    var controls by remember { mutableStateOf(true) }
    androidx.compose.runtime.LaunchedEffect(controls) {
        if (controls) {
            kotlinx.coroutines.delay(3000)
            controls = false
        }
    }
    DisposableEffect(component, available) {
        val listener = Consumer<PictureInPictureModeChangedInfo> { inPip = it.isInPictureInPictureMode }
        component?.addOnPictureInPictureModeChangedListener(listener)
        if (android.os.Build.VERSION.SDK_INT >= 31 && available) {
            activity.setPictureInPictureParams(PictureInPictureParams.Builder().setAutoEnterEnabled(true).build())
        }
        onDispose {
            component?.removeOnPictureInPictureModeChangedListener(listener)
            if (android.os.Build.VERSION.SDK_INT >= 31 && available) {
                activity.setPictureInPictureParams(PictureInPictureParams.Builder().setAutoEnterEnabled(false).build())
            }
        }
    }
    Box(Modifier.fillMaxSize()) {
        content()
        if (!inPip) {
            val location = Modifier.align(Alignment.TopEnd).safeDrawingPadding().padding(10.dp)
            if (controls) {
                com.shubh26000.dinobrowser.glass.GlassSurface(location, variant = com.shubh26000.dinobrowser.glass.GlassVariant.Clear) {
                    androidx.compose.foundation.layout.Row(Modifier.padding(horizontal = 8.dp)) {
                        TextButton(onClick = exit) { Text("Exit fullscreen") }
                        if (available) {
                            TextButton(onClick = { activity.enterPictureInPictureMode(PictureInPictureParams.Builder().build()) }) { Text("Picture-in-picture") }
                        }
                    }
                }
            } else {
                TextButton(onClick = { controls = true }, modifier = location) { Text("Video controls", color = androidx.compose.ui.graphics.Color.White) }
            }
        }
    }
}
