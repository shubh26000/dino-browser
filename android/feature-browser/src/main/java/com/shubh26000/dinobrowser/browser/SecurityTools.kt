package com.shubh26000.dinobrowser.browser

import android.annotation.SuppressLint
import android.app.KeyguardManager
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.WindowManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.shubh26000.dinobrowser.data.BrowserData
import com.shubh26000.dinobrowser.data.MotionMode
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.ui.DinoMetrics
import com.shubh26000.dinobrowser.ui.DinoTheme

@Composable
internal fun SecurityPanel(prefs: Preferences, tabs: WebTabs, close: () -> Unit) {
    val context = LocalContext.current
    val blocked by tabs.blockedRequests.collectAsState()
    var history by remember { mutableStateOf(tabs.week()) }
    LaunchedEffect(blocked) {
        tabs.saveReport()
        history = tabs.week()
    }
    val supported = remember { PrivateProfiles.supported() }
    OverlaySurface("Security checkup", prefs, Detent.Full, {}, close) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(DinoMetrics.gutter), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("WebView ${WebStartup.providerVersion(context)} · ${LocalSafety.count} offline threat domains")
            if (!prefs.shieldsEnabled) Text("Turn on Shields for local threat checks.")
            if (!prefs.httpsFirst) Text("Turn on HTTPS first to prefer encrypted connections.")
            if (!prefs.blockThirdParty) Text("Third-party cookies are allowed.")
            if (!supported) Text("Update Android System WebView for isolated security tools.")
            Button(enabled = supported, onClick = { context.startActivity(Intent(context, VaultActivity::class.java).putExtra("review", true)) }) { Text("Review QR or link") }
            Button(enabled = supported, onClick = { context.startActivity(Intent(context, VaultActivity::class.java)) }) { Text("Open Vault") }
            Text("Keep notes and links encrypted on this device. Save an encrypted backup before clearing app data.")
            Button(enabled = supported && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT), onClick = { context.startActivity(Intent(context, ProtectedActivity::class.java)) }) { Text("Protected browsing") }
            Text("Isolated HTTPS session. No downloads or media permissions. Leaving closes the session.")
            SettingsHeading("Last seven days")
            Text("${history.sum()} requests blocked")
            WeeklyBlocks(history, prefs.motion == MotionMode.System)
            SettingsHeading("Recent media permissions")
            if (tabs.permissionEvents.isEmpty()) Text("No requests in this session")
            tabs.permissionEvents.forEach { Text(it) }
            TextButton(onClick = {
                tabs.clearReport()
                tabs.permissionEvents.clear()
                history = tabs.week()
            }) { Text("Clear activity") }
        }
    }
}

@Composable
private fun WeeklyBlocks(days: List<Int>, animate: Boolean) {
    val today = java.time.LocalDate.now()
    val peak = days.maxOrNull()?.coerceAtLeast(1) ?: 1
    val progress = remember { Animatable(if (animate) 0f else 1f) }
    LaunchedEffect(animate) {
        if (animate) progress.animateTo(1f, tween(260)) else progress.snapTo(1f)
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Bottom) {
        days.forEachIndexed { index, count ->
            val date = today.minusDays(6L - index)
            val label = date.dayOfWeek.getDisplayName(java.time.format.TextStyle.NARROW, java.util.Locale.getDefault())
            Column(Modifier.weight(1f).semantics(mergeDescendants = true) { contentDescription = "$date, $count requests blocked" }, horizontalAlignment = Alignment.CenterHorizontally) {
                val height = 5f + 64f * count.toFloat() / peak * progress.value
                val tint = MaterialTheme.colorScheme.primary.copy(
                    alpha = if (count == 0) {
                        0.2f
                    } else if (index == 6) {
                        1f
                    } else {
                        0.65f
                    }
                )
                Box(Modifier.fillMaxWidth().height(height.dp).background(tint, RoundedCornerShape(12.dp)))
                Text(label, style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}

class ProtectedActivity : ComponentActivity() {
    private var profile: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        if (!PrivateProfiles.supported() || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            finish()
            return
        }
        val name = PrivateProfiles.create(protected = true)
        profile = name
        val options = Preferences(restoreTabs = false, keepSiteData = false, persistCache = false, suggestions = false, aggressiveShields = true)
        setContent {
            DinoTheme(theme = options.theme, private = true) {
                BrowserScreen(BrowserData(preferences = options), null, null, {}, ::finish, privateProfile = name)
            }
        }
    }

    override fun onStop() {
        super.onStop()
        if (!isChangingConfigurations) finish()
    }

    override fun onDestroy() {
        super.onDestroy()
        profile?.let(PrivateProfiles::retire)
    }
}

class VaultActivity : ComponentActivity() {
    private val review by lazy { intent.getBooleanExtra("review", false) }
    private var imageCallback: ValueCallback<Array<Uri>>? = null
    private val pickImage = registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        val selected = uri?.takeIf { it.scheme == "content" && it.authority?.startsWith(packageName) == false }
        imageCallback?.onReceiveValue(selected?.let { arrayOf(it) })
        imageCallback = null
    }

    private var vault: WebView? = null
    private val unlock = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if (result.resultCode == RESULT_OK) showVault() else finish()
    }

    @Suppress("DEPRECATION")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        if (!PrivateProfiles.supported()) {
            finish()
            return
        }
        if (savedInstanceState != null) {
            finish()
            return
        }
        val manager = getSystemService(KeyguardManager::class.java)
        if (!review && manager.isDeviceSecure) {
            val prompt = manager.createConfirmDeviceCredentialIntent("Dino Vault", "Verify your screen lock")
            if (prompt != null) unlock.launch(prompt) else finish()
        } else {
            showVault()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun showVault() {
        if (isFinishing || vault != null) return
        val web = WebView(this)
        val reviewMode = review
        val origin = if (reviewMode) "https://review.dino.invalid/" else "https://vault.dino.invalid/"
        WebViewCompat.setProfile(web, if (reviewMode) "dino-review-v1" else "dino-vault-v1")
        vault = web
        web.importantForAutofill = WebView.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        with(web.settings) {
            allowFileAccess = false
            allowContentAccess = false
            javaScriptEnabled = true
            domStorageEnabled = !reviewMode
            cacheMode = WebSettings.LOAD_NO_CACHE
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            blockNetworkLoads = true
        }
        if (reviewMode) {
            web.webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                    if (view.url != origin + "review.html" || imageCallback != null) return false
                    imageCallback = callback
                    runCatching { pickImage.launch("image/*") }.onFailure {
                        imageCallback = null
                        callback.onReceiveValue(null)
                    }
                    return true
                }
            }
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                val name = request.url.toString().removePrefix(origin)
                val files = if (reviewMode) setOf("review.html", "review.js", "jsqr.vendor", "vault.css") else setOf("vault.html", "vault.js", "vault.css")
                if (name !in files) return WebResourceResponse("text/plain", "UTF-8", null)
                val mime = when (name) {
                    "vault.html", "review.html" -> "text/html"
                    "vault.js", "review.js", "jsqr.vendor" -> "text/javascript"
                    "vault.css" -> "text/css"
                    else -> return WebResourceResponse("text/plain", "UTF-8", null)
                }
                return WebResourceResponse(mime, "UTF-8", assets.open(name))
            }
        }
        setContentView(web)
        web.loadUrl(origin + if (reviewMode) "review.html" else "vault.html")
    }

    override fun onStop() {
        super.onStop()
        if (vault != null && imageCallback == null) finish()
    }

    override fun onDestroy() {
        imageCallback?.onReceiveValue(null)
        imageCallback = null
        vault?.let {
            (it.parent as? android.view.ViewGroup)?.removeView(it)
            it.destroy()
        }
        vault = null
        super.onDestroy()
    }
}
