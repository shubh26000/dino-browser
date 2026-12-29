package com.shubh26000.dinobrowser.browser

import android.content.Context
import java.net.IDN
import java.text.Normalizer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

internal object LocalSafety {
    private val brands = setOf(
        "google.com", "gmail.com", "microsoft.com", "live.com", "outlook.com",
        "apple.com", "icloud.com", "paypal.com", "github.com", "amazon.com", "facebook.com",
        "instagram.com", "whatsapp.com", "netflix.com", "youtube.com", "linkedin.com"
    )
    private val confusables = "аеорсухіјѕӏαορι".zip("aeopcyxijslaopi").toMap()

    @Volatile private var threats = emptyArray<String>()

    @Volatile var pageScript = ""
        private set
    val count get() = threats.size

    suspend fun prepare(context: Context) = withContext(Dispatchers.IO) {
        synchronized(this@LocalSafety) {
            if (threats.isEmpty()) {
                val assets = context.applicationContext.assets
                pageScript = assets.open("page-safety.js").bufferedReader().use { it.readText() }
                threats = assets.open("tif.txt").bufferedReader().useLines { lines ->
                    lines.filter { '.' in it && !it.startsWith("#") && !it.startsWith("!") }
                        .toList().toTypedArray().apply { sort() }
                }
            }
        }
    }

    fun listed(host: String): Boolean {
        val index = threats
        var cursor = host.lowercase().trimEnd('.')
        while ('.' in cursor) {
            if (index.binarySearch(cursor) >= 0) return true
            cursor = cursor.substringAfter('.')
        }
        return false
    }

    fun misleading(input: String): Boolean {
        val url = input.toHttpUrlOrNull() ?: return false
        if (url.username.isNotEmpty() || url.password.isNotEmpty()) return true
        val host = url.host.trimEnd('.')
        val base = url.topPrivateDomain()?.trimEnd('.') ?: host
        if (base in brands) return false
        val plain = Normalizer.normalize(IDN.toUnicode(base), Normalizer.Form.NFKD)
        val shape = buildString {
            for (letter in plain) {
                if (letter.category != CharCategory.NON_SPACING_MARK) append(confusables[letter] ?: letter)
            }
        }
        return shape in brands ||
            shape.replace('0', 'o').replace('1', 'l') in brands ||
            brands.any { ".$it." in ".$host" }
    }
}

// Limit high-entropy APIs in protected pages. This is not a network firewall.
internal const val PROTECTED_API_LIMITS = """
(() => {
    const hide = (owner, key) => {
        try { Object.defineProperty(owner, key, {value: undefined, configurable: false}); } catch (_) {}
    };
    for (const name of ['RTCPeerConnection','webkitRTCPeerConnection','RTCDataChannel','RTCIceCandidate']) hide(window, name);
    for (const name of ['deviceMemory', 'hardwareConcurrency', 'userAgentData', 'clipboard']) hide(Navigator.prototype, name);
    for (const type of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
        if (type) hide(type.prototype, 'getSupportedExtensions');
    }
})();
"""
