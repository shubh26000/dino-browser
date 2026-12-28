package com.shubh26000.dinobrowser.android

import android.app.KeyguardManager
import android.content.Intent
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import com.shubh26000.dinobrowser.browser.PrivateProfiles
import com.shubh26000.dinobrowser.browser.VaultActivity
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeFalse
import org.junit.Assume.assumeTrue
import org.junit.Test

class VaultDeviceTest {
    private fun web(view: View): WebView? {
        if (view is WebView) return view
        if (view is ViewGroup) for (i in 0 until view.childCount) web(view.getChildAt(i))?.let { return it }
        return null
    }

    @Test fun reviewShowsRealHostWithoutOpeningTheLink() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        assumeTrue(PrivateProfiles.supported())
        val intent = Intent(context, VaultActivity::class.java).putExtra("review", true)
        ActivityScenario.launch<VaultActivity>(intent).use { scenario ->
            val result = ArrayBlockingQueue<String>(1)
            repeat(100) {
                scenario.onActivity { activity ->
                    val script = """(() => {
                        if (typeof jsQR !== 'function' || !document.getElementById('check')?.onclick) return false;
                        document.getElementById('link').value = 'https://google.com@other.example/test';
                        document.getElementById('check').click();
                        return document.getElementById('host').textContent === 'other.example' && location.hostname === 'review.dino.invalid';
                    })()
                    """.trimIndent()
                    checkNotNull(web(activity.window.decorView)).evaluateJavascript(script) { result.offer(it) }
                }
                if (result.poll(1, TimeUnit.SECONDS) == "true") return
                SystemClock.sleep(100)
            }
            error("Offline QR reviewer did not show the destination")
        }
    }

    @Test fun offlineVaultLocksAndPersistsOnlyCiphertext() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        assumeFalse(context.getSystemService(KeyguardManager::class.java).isDeviceSecure)
        assumeTrue(PrivateProfiles.supported())
        ActivityScenario.launch(VaultActivity::class.java).use { scenario ->
            fun js(script: String): String {
                val output = ArrayBlockingQueue<String>(1)
                scenario.onActivity { activity ->
                    assertTrue(activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE != 0)
                    checkNotNull(web(activity.window.decorView)).evaluateJavascript(script) { output.offer(it) }
                }
                return output.poll(3, TimeUnit.SECONDS) ?: "timeout"
            }
            fun waitUntil(script: String) {
                repeat(100) {
                    if (js(script) == "true") return
                    SystemClock.sleep(100)
                }
                error("Vault did not reach expected state. " + js("document.title + ' ' + document.getElementById('message')?.textContent"))
            }
            waitUntil("document.getElementById('unlock')?.onclick != null || document.getElementById('gate')?.onsubmit != null")
            val open = "document.getElementById('secret').value='sample passphrase';document.getElementById('confirm').value='sample passphrase';document.getElementById('unlock').click()"
            js(open)
            waitUntil("!document.getElementById('desk').hidden")
            js("document.getElementById('notes').value='test phrase';document.getElementById('save').click()")
            waitUntil("document.getElementById('message').textContent.startsWith('Saved')")
            assertEquals("true", js("localStorage.getItem('dino.vault.v1').startsWith('DINO1.') && !JSON.stringify(localStorage).includes('test phrase')"))
            js("document.getElementById('lock').click()")
            assertEquals("true", js("document.getElementById('notes').value === ''"))
            js(open)
            waitUntil("document.getElementById('notes').value === 'test phrase'")
        }
    }
}
