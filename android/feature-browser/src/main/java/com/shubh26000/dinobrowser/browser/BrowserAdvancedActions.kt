package com.shubh26000.dinobrowser.browser

import androidx.compose.runtime.Composable

class BrowserAdvancedActions(
    val updateScreen: (@Composable (suspend (Long) -> Unit) -> Unit)? = null,
    val updateReady: Boolean = false
)
