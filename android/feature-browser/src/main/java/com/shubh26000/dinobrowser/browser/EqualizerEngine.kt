package com.shubh26000.dinobrowser.browser

import android.content.Context
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.SitePreferences
import org.json.JSONArray
import org.json.JSONObject

internal object EqualizerEngine {
    val frequencies = listOf(31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000)
    val supported get() = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)

    private var script: String? = null

    fun install(context: Context, web: WebView) {
        if (!supported) return
        val code = script ?: context.assets.open("dino-audio.js").bufferedReader().use { it.readText() }.also { script = it }
        WebViewCompat.addDocumentStartJavaScript(web, code, setOf("*"))
    }

    fun configure(web: WebView, rules: SitePreferences, p: Preferences, compare: Boolean) {
        if (!supported) return
        val configuration = JSONObject().put("enabled", p.soundEnabled && rules.equalizer && !rules.muted)
            .put("crossfeed", p.soundCrossfeed).put("width", p.stereoWidth)
            .put("gain", p.soundPreamp).put("limiter", p.soundLimiter).put("compare", compare)
            .put("bands", JSONArray(rules.bands.map { it.coerceIn(-12, 12) }))
        web.evaluateJavascript("window.__dinoAudio?.configure(" + configuration + ")", null)
    }

    fun read(web: WebView, report: (SoundStatus) -> Unit) {
        web.evaluateJavascript("window.__dinoAudio?.status()") { value ->
            val body = runCatching { JSONObject(value ?: "") }.getOrNull()
            report(
                SoundStatus(
                    body?.optString("mode")?.ifBlank { "off" } ?: "off",
                    (body?.optDouble("input", 0.0) ?: 0.0).coerceIn(0.0, 1.0).toFloat(),
                    (body?.optDouble("output", 0.0) ?: 0.0).coerceIn(0.0, 1.0).toFloat()
                )
            )
        }
    }
}

internal data class SoundStatus(val mode: String = "off", val input: Float = 0f, val output: Float = 0f)
