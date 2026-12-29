package com.shubh26000.dinobrowser.android

import android.Manifest
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import com.shubh26000.dinobrowser.browser.BrowserScreen
import com.shubh26000.dinobrowser.browser.PrivateProfiles
import com.shubh26000.dinobrowser.data.BrowserData
import com.shubh26000.dinobrowser.data.BrowserRepository
import com.shubh26000.dinobrowser.data.LibraryState
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.ui.DinoTheme
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject

@AndroidEntryPoint
class PrivateActivity : ComponentActivity() {
    @Inject lateinit var library: BrowserRepository
    private var profile: String? = null
    private var closeOnLeave = false
    private var lockOnLeave = false
    private var locked = false
    private var verifying = false
    private val verifyOwner = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        verifying = false
        if (result.resultCode == RESULT_OK && !isFinishing) {
            locked = false
            findViewById<View>(android.R.id.content).visibility = View.VISIBLE
        } else {
            finishAndRemoveTask()
        }
    }
    private var showNotification = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val current = (library.state.value as? LibraryState.Ready)?.data?.preferences ?: Preferences()
        closeOnLeave = current.closePrivateOnLeave
        lockOnLeave = current.lockPrivateOnLeave
        showNotification = current.privateNotification
        enableEdgeToEdge()
        if (current.securePrivate || lockOnLeave) {
            window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
            if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false)
        }
        if (intent.action == CLOSE_PRIVATE || !PrivateProfiles.supported()) {
            finishAndRemoveTask()
            return
        }
        val name = PrivateProfiles.create()
        profile = name
        postNotification()
        val options = current.copy(
            restoreTabs = false,
            keepSiteData = false,
            persistCache = false,
            suggestions = false,
            sites = emptyMap()
        )
        setContent {
            DinoTheme(theme = options.theme, private = true) {
                BrowserScreen(BrowserData(preferences = options), null, null, {}, ::finishAndRemoveTask, privateProfile = name)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.action == CLOSE_PRIVATE) finishAndRemoveTask()
    }

    override fun onStop() {
        super.onStop()
        if (isChangingConfigurations || isFinishing || verifying) return
        if (closeOnLeave) {
            finishAndRemoveTask()
        } else if (lockOnLeave) {
            locked = true
            findViewById<View>(android.R.id.content).visibility = View.INVISIBLE
        }
    }

    @Suppress("DEPRECATION")
    override fun onResume() {
        super.onResume()
        if (!locked || verifying || isFinishing) return
        val manager = getSystemService(KeyguardManager::class.java)
        val challenge = manager.createConfirmDeviceCredentialIntent("Dino private tabs", "Verify your screen lock to resume")
        if (challenge == null) {
            finishAndRemoveTask()
            return
        }
        verifying = true
        runCatching { verifyOwner.launch(challenge) }.onFailure { finishAndRemoveTask() }
    }

    override fun onDestroy() {
        super.onDestroy()
        getSystemService(NotificationManager::class.java).cancel(PRIVATE_NOTICE)
        profile?.let(PrivateProfiles::retire)
    }

    private fun postNotification() {
        val manager = getSystemService(NotificationManager::class.java)
        if (!showNotification || !manager.areNotificationsEnabled()) return
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val label = getString(R.string.private_window_notification)
        manager.createNotificationChannel(NotificationChannel(PRIVATE_CHANNEL, label, NotificationManager.IMPORTANCE_LOW))
        val exit = PendingIntent.getActivity(
            this,
            PRIVATE_NOTICE,
            Intent(this, PrivateActivity::class.java).setAction(CLOSE_PRIVATE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        manager.notify(
            PRIVATE_NOTICE,
            Notification.Builder(this, PRIVATE_CHANNEL)
                .setSmallIcon(android.R.drawable.ic_menu_close_clear_cancel)
                .setContentTitle(label)
                .setContentText(getString(R.string.private_notification_close))
                .setContentIntent(exit)
                .addAction(Notification.Action.Builder(null, getString(R.string.private_notification_close), exit).build())
                .setVisibility(Notification.VISIBILITY_SECRET)
                .setOngoing(true).build()
        )
    }

    companion object {
        const val CLOSE_PRIVATE = "com.shubh26000.dinobrowser.CLOSE_PRIVATE"
        private const val PRIVATE_NOTICE = 3017
        private const val PRIVATE_CHANNEL = "dino-private-window"
    }
}
