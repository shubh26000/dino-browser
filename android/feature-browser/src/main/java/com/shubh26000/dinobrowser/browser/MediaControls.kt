package com.shubh26000.dinobrowser.browser

import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.webkit.WebView
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.platform.LocalContext
import kotlin.coroutines.resume
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine

@Composable
internal fun AndroidMediaControls(activity: Activity?, tab: WebTab, enabled: Boolean) {
    val context = LocalContext.current
    LaunchedEffect(enabled, tab.web, activity) {
        val web = tab.web ?: return@LaunchedEffect
        if (!enabled || activity == null) return@LaunchedEffect
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(MEDIA_CHANNEL, "Dino playback", NotificationManager.IMPORTANCE_LOW))
        val session = MediaSession(context, "DinoPlayback")
        val reopen = PendingIntent.getActivity(
            context,
            MEDIA_ID,
            Intent(activity, activity.javaClass).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        session.setSessionActivity(reopen)
        session.setCallback(object : MediaSession.Callback() {
            override fun onPlay() = command("const media = document.querySelector('video,audio'); media?.play().catch(()=>{});")
            override fun onPause() = command("document.querySelectorAll('video,audio').forEach(media=>media.pause());")
            override fun onStop() = onPause()
            private fun command(script: String) {
                if (tab.web == web) web.evaluateJavascript(script, null)
            }
        })
        var last: String? = null
        var presented = false
        try {
            while (tab.web == web) {
                val state = mediaState(web)
                if (state != last && (state == "playing" || (presented && state == "paused"))) {
                    val playing = state == "playing"
                    presented = true
                    session.isActive = true
                    session.setMetadata(MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, "Dino playback").build())
                    session.setPlaybackState(
                        PlaybackState.Builder()
                            .setActions(PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE)
                            .setState(if (playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, if (playing) 1f else 0f)
                            .build()
                    )
                    val notification = Notification.Builder(context, MEDIA_CHANNEL).setSmallIcon(android.R.drawable.ic_media_play)
                        .setContentTitle("Dino playback").setContentIntent(reopen)
                        .setStyle(Notification.MediaStyle().setMediaSession(session.sessionToken))
                        .setVisibility(Notification.VISIBILITY_PRIVATE).setOngoing(playing)
                    manager.notify(MEDIA_ID, notification.build())
                } else if (state == "empty" && presented) {
                    manager.cancel(MEDIA_ID)
                    session.isActive = false
                    presented = false
                }
                last = state
                delay(1500)
            }
        } finally {
            session.release()
            manager.cancel(MEDIA_ID)
        }
    }
}

private const val MEDIA_CHANNEL = "dino-playback"
private const val MEDIA_ID = 3018

private suspend fun mediaState(web: WebView): String = suspendCancellableCoroutine { callback ->
    web.evaluateJavascript(
        "(()=>{const media=[...document.querySelectorAll('video,audio')].filter(m=>!m.ended);return media.some(m=>!m.paused)?'playing':media.length?'paused':'empty'})()"
    ) { if (callback.isActive) callback.resume(it.orEmpty().removeSurrounding("\"")) }
}
