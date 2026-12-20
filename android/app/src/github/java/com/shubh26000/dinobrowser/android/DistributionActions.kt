package com.shubh26000.dinobrowser.android

import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import com.shubh26000.dinobrowser.browser.BrowserAdvancedActions
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.ui.DinoMetrics
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
internal fun rememberDistributionActions(activity: MainActivity, preferences: Preferences): BrowserAdvancedActions {
    val updater = remember(activity) { DinoUpdater(activity.applicationContext) }
    val state by updater.state.collectAsStateWithLifecycle()
    val options by rememberUpdatedState(preferences)
    val scope = rememberCoroutineScope()
    val importer = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch { updater.import(uri) }
    }
    val confirmer = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { }

    fun suitableNetwork(): Boolean {
        if (!options.updatesWiFi) return true
        val manager = activity.getSystemService(ConnectivityManager::class.java)
        return manager.getNetworkCapabilities(manager.activeNetwork)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
    }
    LaunchedEffect(updater) {
        updater.restore()
        if (!BuildConfig.DEBUG) {
            activity.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
                delay(15_000)
                while (true) {
                    updater.check(options.autoUpdate && suitableNetwork())
                    delay(60 * 60 * 1000L)
                }
            }
        }
    }
    LaunchedEffect(updater) {
        activity.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            UpdateEvents.confirmation.collect { confirmation ->
                if (confirmation != null) {
                    UpdateEvents.confirmation.value = null
                    runCatching { confirmer.launch(confirmation) }
                        .onFailure { updater.failedInstall("Android could not open the update confirmation.") }
                }
            }
        }
    }
    LaunchedEffect(updater) {
        UpdateEvents.failure.collect { error ->
            if (error != null) {
                UpdateEvents.failure.value = null
                updater.installResult(error)
            }
        }
    }
    return BrowserAdvancedActions(
        updateReady = state is UpdateState.Ready,
        updateScreen = { prepare ->
            fun install(update: UpdateState.Ready) {
                scope.launch {
                    try {
                        prepare(update.code)
                        updater.install()
                    } catch (error: Exception) {
                        updater.failedInstall(error.message)
                    }
                }
            }
            val permissions = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) {
                if (activity.packageManager.canRequestPackageInstalls()) {
                    (updater.state.value as? UpdateState.Ready)?.let(::install)
                }
            }
            LaunchedEffect(updater) {
                updater.restore()
                updater.check()
            }
            Column(Modifier.verticalScroll(rememberScrollState()).padding(DinoMetrics.gutter)) {
                val shown = state
                Text(
                    when (shown) {
                        UpdateState.Idle -> stringResource(R.string.update_idle)
                        UpdateState.Checking -> stringResource(R.string.update_checking)
                        UpdateState.Current -> stringResource(R.string.update_current)
                        UpdateState.NoRelease -> stringResource(R.string.update_none)
                        UpdateState.Installing -> stringResource(R.string.update_installing)
                        UpdateState.Blocked -> stringResource(R.string.update_blocked)
                        is UpdateState.Available -> stringResource(R.string.update_available, shown.release.version)
                        is UpdateState.Progress -> stringResource(R.string.update_downloaded, shown.percent)
                        is UpdateState.Ready -> stringResource(R.string.update_staged, shown.version.removeSuffix("-debug"))
                        is UpdateState.Failed -> shown.message
                    }
                )
                if (shown is UpdateState.Progress) {
                    LinearProgressIndicator(progress = { shown.percent / 100f }, modifier = Modifier.fillMaxWidth())
                }
                val busy = shown is UpdateState.Progress || shown == UpdateState.Checking || shown == UpdateState.Installing
                if (shown is UpdateState.Available) {
                    Button(onClick = { scope.launch { updater.download() } }) {
                        Text(stringResource(R.string.update_download))
                    }
                }
                if (shown is UpdateState.Ready) {
                    shown.checkError?.let { Text(it) }
                    Button(onClick = {
                        if (!activity.packageManager.canRequestPackageInstalls()) {
                            permissions.launch(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, ("package:" + activity.packageName).toUri()))
                        } else {
                            install(shown)
                        }
                    }) { Text(stringResource(R.string.update_restart)) }
                }
                if (shown is UpdateState.Failed) {
                    TextButton(onClick = { scope.launch { updater.retry() } }) {
                        Text(stringResource(R.string.update_retry))
                    }
                }
                TextButton(enabled = !busy, onClick = { scope.launch { updater.check() } }) {
                    Text(stringResource(R.string.update_check))
                }
                TextButton(enabled = !busy, onClick = { importer.launch(arrayOf("application/vnd.android.package-archive", "application/octet-stream")) }) {
                    Text(stringResource(R.string.update_import))
                }
                Text(stringResource(R.string.update_explain))
            }
        }
    )
}
