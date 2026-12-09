package com.shubh26000.dinobrowser.android

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.shubh26000.dinobrowser.browser.BrowserScreen
import com.shubh26000.dinobrowser.data.BrowserRepository
import com.shubh26000.dinobrowser.data.BrowserTheme
import com.shubh26000.dinobrowser.data.LibraryState
import com.shubh26000.dinobrowser.data.isWebAddress
import com.shubh26000.dinobrowser.ui.DinoTheme
import com.shubh26000.dinobrowser.ui.LocalDinoPalette
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    @Inject lateinit var library: BrowserRepository
    private val incoming = MutableStateFlow<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        incoming.value = intent.browserAddress()
        lifecycleScope.launch { library.open() }
        setContent {
            val state = library.state.collectAsStateWithLifecycle().value
            val externalUrl = incoming.collectAsStateWithLifecycle().value
            val saved = (state as? LibraryState.Ready)?.data
            DinoTheme(theme = saved?.preferences?.theme ?: BrowserTheme.Dino) {
                val light = LocalDinoPalette.current.light
                LaunchedEffect(light) {
                    val clear = android.graphics.Color.TRANSPARENT
                    val bars = if (light) SystemBarStyle.light(clear, clear) else SystemBarStyle.dark(clear)
                    enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
                }
                when (state) {
                    is LibraryState.Ready -> BrowserScreen(
                        data = state.data,
                        library = library,
                        externalUrl = externalUrl,
                        consumeExternal = { incoming.value = null },
                        quit = ::finish
                    )
                    LibraryState.Loading -> Surface {
                        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator()
                        }
                    }
                    LibraryState.Unavailable -> Surface {
                        Box(Modifier.fillMaxSize().safeDrawingPadding(), contentAlignment = Alignment.Center) {
                            Button(onClick = { lifecycleScope.launch { library.open() } }) {
                                Text("Retry opening the encrypted library")
                            }
                        }
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        incoming.value = intent.browserAddress()
    }

    private fun Intent.browserAddress(): String? = dataString?.takeIf { action == Intent.ACTION_VIEW && isWebAddress(it) }
}
