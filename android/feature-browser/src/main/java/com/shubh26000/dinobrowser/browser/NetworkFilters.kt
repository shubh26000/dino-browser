package com.shubh26000.dinobrowser.browser

import java.io.InputStream

internal data class ImportedRules(val hosts: Set<String>, val rules: List<String>)

internal fun readFilterList(stream: InputStream): ImportedRules {
    val bytes = readAtMost(stream, 1024 * 1024)
    val hosts = parseHosts(bytes.inputStream())
    val rules = bytes.decodeToString().lineSequence().map(String::trim)
        .filter { networkRule(it) != null }.distinct().take(5000).toList()
    return ImportedRules(hosts, rules)
}

private val domainLabel = Regex("[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")
private val resourceTypes = setOf("script", "image", "stylesheet", "font", "media", "subdocument", "xmlhttprequest")
private data class Rule(val host: String, val path: String, val types: Set<String>, val thirdParty: Boolean?, val exception: Boolean)

// Reject unknown modifiers instead of turning a narrow rule into a host-wide block.
private fun networkRule(line: String): Rule? {
    if (line.length !in 5..350 || line.any { it.isWhitespace() || it.isISOControl() }) return null
    val body = line.removePrefix("@@")
    if (!body.startsWith("||")) return null
    val pattern = body.drop(2).substringBefore('$')
    val host = pattern.substringBefore('/').removeSuffix("^").lowercase()
    if (host.length > 253 || '.' !in host || !host.any(Char::isLetter) || host.endsWith(".localhost") || !host.split('.').all(domainLabel::matches)) return null
    val path = if ('/' in pattern) {
        if ('^' in pattern || pattern.any { it in "*|?#" }) return null
        "/" + pattern.substringAfter('/')
    } else {
        if (!pattern.endsWith("^")) return null
        ""
    }
    val options = if ('$' in body) body.substringAfter('$').split(',').toSet() else emptySet()
    if (options.any { it !in resourceTypes && it != "third-party" && it != "~third-party" }) return null
    if ("third-party" in options && "~third-party" in options) return null
    val thirdParty = when {
        "third-party" in options -> true
        "~third-party" in options -> false
        else -> null
    }
    return Rule(host, path, options.intersect(resourceTypes), thirdParty, line.startsWith("@@"))
}

internal class NetworkFilters private constructor(private val lines: List<String>) {
    private val byHost = lines.mapNotNull(::networkRule).groupBy(Rule::host)

    fun blocks(host: String, path: String, destination: String?, policy: ShieldPolicy): Boolean {
        var deny = false
        val type = when (destination) {
            "iframe", "frame" -> "subdocument"
            "style" -> "stylesheet"
            "audio", "video" -> "media"
            "empty" -> "xmlhttprequest"
            else -> destination
        }
        val thirdParty = policy.topSite?.let { host != it && !host.endsWith(".$it") }
        for (domain in generateSequence(host) { it.substringAfter('.', "").ifEmpty { null } }) {
            if (domain in policy.custom) deny = true
            for (rule in byHost[domain].orEmpty()) {
                if (!path.startsWith(rule.path)) continue
                if (rule.thirdParty != null && thirdParty != rule.thirdParty) continue
                if (rule.types.isNotEmpty() && type !in rule.types) continue
                if (rule.exception) return false
                deny = true
            }
        }
        return deny
    }

    companion object {
        @Volatile private var cached = NetworkFilters(emptyList())
        fun compile(lines: List<String>): NetworkFilters {
            val last = cached
            if (lines === last.lines) return last
            return NetworkFilters(lines).also { cached = it }
        }
    }
}
