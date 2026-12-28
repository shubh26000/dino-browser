package com.shubh26000.dinobrowser.browser

import android.os.Handler
import android.os.Looper
import androidx.webkit.ProfileStore
import androidx.webkit.WebStorageCompat
import androidx.webkit.WebViewFeature
import java.util.UUID

object PrivateProfiles {
    private const val PREFIX = "dino-private-"
    private val active = mutableSetOf<String>()
    private val retiring = mutableSetOf<String>()
    private val handler = Handler(Looper.getMainLooper())

    fun supported(): Boolean = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE) &&
        WebViewFeature.isFeatureSupported(WebViewFeature.DELETE_BROWSING_DATA)

    fun create(protected: Boolean = false): String {
        check(supported())
        purgePreviousSessions()
        return (PREFIX + (if (protected) "protected-" else "") + UUID.randomUUID()).also { active.add(it) }
    }

    fun isProtected(profile: String?) = profile?.startsWith(PREFIX + "protected-") == true

    fun purgePreviousSessions() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) return
        val store = ProfileStore.getInstance()
        store.allProfileNames.filter { it.startsWith(PREFIX) && it !in active && it !in retiring }
            .forEach { name -> runCatching { store.deleteProfile(name) } }
    }

    fun retire(name: String) {
        active.remove(name)
        if (!retiring.add(name)) return
        handler.post {
            val store = ProfileStore.getInstance()
            try {
                store.deleteProfile(name)
                retiring.remove(name)
            } catch (_: IllegalStateException) {
                // A loaded profile can stay registered until WebView next starts.
                val profile = store.getProfile(name)
                if (profile == null) {
                    retiring.remove(name)
                    return@post
                }
                profile.geolocationPermissions.clearAll()
                if (WebViewFeature.isFeatureSupported(WebViewFeature.DELETE_BROWSING_DATA)) {
                    WebStorageCompat.deleteBrowsingData(profile.webStorage) { retiring.remove(name) }
                }
            }
        }
    }
}
