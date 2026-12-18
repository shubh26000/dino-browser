package com.shubh26000.dinobrowser.android

import androidx.compose.runtime.Composable
import com.shubh26000.dinobrowser.browser.BrowserAdvancedActions
import com.shubh26000.dinobrowser.data.Preferences

@Suppress("UNUSED_PARAMETER")
@Composable
internal fun rememberDistributionActions(activity: MainActivity, preferences: Preferences) = BrowserAdvancedActions()
