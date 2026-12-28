package com.shubh26000.dinobrowser.browser

import com.shubh26000.dinobrowser.data.Preferences
import com.shubh26000.dinobrowser.data.ShieldsLevel
import com.shubh26000.dinobrowser.data.SitePreferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

internal data class ShieldStats(val blocked: Int = 0, val removed: Int = 0, val upgraded: Int = 0, val domains: Map<String, Int> = emptyMap())

internal data class ShieldPolicy(
    val enabled: Boolean,
    val trackers: Boolean,
    val tracking: Boolean,
    val https: Boolean,
    val thirdParty: Boolean,
    val allowed: Set<String>,
    val custom: Set<String>,
    val aggressive: Boolean = false,
    val blockScripts: Boolean = false,
    val topSite: String? = null,
    val filters: NetworkFilters = NetworkFilters.compile(emptyList())
) {
    val level: ShieldsLevel
        get() = when {
            !enabled -> ShieldsLevel.Off
            aggressive -> ShieldsLevel.Aggressive
            else -> ShieldsLevel.Standard
        }

    companion object {
        fun resolve(p: Preferences, site: SitePreferences = SitePreferences()) = ShieldPolicy(
            site.shields ?: p.shieldsEnabled,
            site.trackers ?: p.blockTrackers,
            site.trackingParameters ?: p.stripTracking,
            site.https ?: p.httpsFirst,
            site.thirdPartyCookies ?: p.blockThirdParty,
            site.allowedDomains,
            p.customHosts.takeIf { p.customHostsEnabled }.orEmpty(),
            site.aggressive ?: p.aggressiveShields,
            site.blockScripts,
            filters = NetworkFilters.compile(p.networkFilters.takeIf { p.customHostsEnabled }.orEmpty())
        )
    }
}

internal data class ShieldNavigation(val url: String, val removed: Int = 0, val upgraded: Boolean = false)

internal object ShieldRules {
    private val denied = setOf(
        "doubleclick.net",
        "googlesyndication.com",
        "google-analytics.com",
        "adnxs.com",
        "adsrvr.org",
        "scorecardresearch.com",
        "quantserve.com"
    )
    private val removedKeys = setOf("fbclid", "gclid", "dclid", "msclkid", "mc_eid", "mc_cid", "igshid", "yclid", "gbraid", "wbraid", "twclid", "ttclid", "li_fat_id", "irclickid", "ref_src", "mkt_tok", "s_cid", "rb_clickid", "vero_id")
    private val signedKeys = setOf("signature", "sig", "x-amz-signature", "x-goog-signature")

    fun block(host: String, policy: ShieldPolicy) = policy.enabled &&
        policy.trackers &&
        host !in policy.allowed &&
        generateSequence(host) { it.substringAfter('.', "").ifBlank { null } }.any { it in denied || it in policy.custom }

    fun blockResource(host: String, path: String, destination: String?, policy: ShieldPolicy): Boolean {
        if (!policy.enabled || host in policy.allowed) return false
        if (policy.trackers && generateSequence(host) { it.substringAfter('.', "").ifBlank { null } }.any { it in denied }) return true
        if (policy.trackers && policy.filters.blocks(host, path, destination, policy)) return true
        if (youtubeAdHost(host, policy) != null &&
            (host == "ads.youtube.com" || path.startsWith("/pagead/") || path == "/api/stats/ads" || path == "/get_midroll_info")
        ) {
            return true
        }
        val root = policy.topSite ?: return false
        if (!policy.trackers || !policy.aggressive || host == root || host.endsWith(".$root")) return false
        return destination in setOf("script", "iframe", "frame") ||
            path.substringAfterLast('.').lowercase() in setOf("js", "mjs")
    }

    fun youtubeAdHost(host: String?, policy: ShieldPolicy): String? = host?.takeIf {
        policy.enabled &&
            policy.trackers &&
            policy.topSite == "youtube.com" &&
            it !in policy.allowed &&
            (it == "youtube.com" || it.endsWith(".youtube.com"))
    }

    fun navigate(address: String, policy: ShieldPolicy): ShieldNavigation {
        val url = address.toHttpUrlOrNull() ?: return ShieldNavigation(address)
        if (!policy.enabled) return ShieldNavigation(address)
        val builder = url.newBuilder()
        val names = url.queryParameterNames
        var removed = 0
        if (policy.tracking && names.none { it.lowercase() in signedKeys }) {
            names.forEach { key ->
                val lower = key.lowercase()
                if (lower.startsWith("utm_") || lower in removedKeys) {
                    removed += url.queryParameterValues(key).size
                    builder.removeAllQueryParameters(key)
                }
            }
        }
        val loopback = url.host == "localhost" ||
            url.host.endsWith(".localhost") ||
            (url.host.startsWith("127.") && url.host.all { it.isDigit() || it == '.' }) ||
            url.host == "::1" ||
            url.host == "10.0.2.2"
        val upgraded = policy.https && !url.isHttps && !loopback
        if (upgraded) {
            builder.scheme("https")
            if (url.port == 80) builder.port(443)
        }
        return ShieldNavigation(if (removed == 0 && !upgraded) address else builder.build().toString(), removed, upgraded)
    }

    fun blocked(host: String, stats: MutableStateFlow<ShieldStats>) = stats.update {
        val record = host in it.domains || it.domains.size < 30
        it.copy(blocked = it.blocked + 1, domains = if (record) it.domains + (host to (it.domains.getOrDefault(host, 0) + 1)) else it.domains)
    }
}

internal fun siteHost(url: String?) = url?.toHttpUrlOrNull()?.host
internal fun siteDomain(url: String?): String? = url?.toHttpUrlOrNull()?.let { it.topPrivateDomain() ?: it.host }
