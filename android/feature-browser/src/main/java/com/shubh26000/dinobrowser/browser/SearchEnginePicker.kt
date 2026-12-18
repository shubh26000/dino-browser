package com.shubh26000.dinobrowser.browser

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.SearchEngine
import com.shubh26000.dinobrowser.glass.GlassTokens

@Composable
internal fun AddressSearchEngine(engine: SearchEngine, edit: () -> Unit, select: (SearchEngine) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val label = stringResource(R.string.address_search_engine, engine.label)
    Box {
        Box(
            Modifier.size(48.dp).clip(GlassTokens.capsule).combinedClickable(
                role = Role.Button,
                onClick = edit,
                onLongClickLabel = stringResource(R.string.address_choose_engine),
                onLongClick = { open = true }
            ).semantics { contentDescription = label },
            contentAlignment = Alignment.Center
        ) {
            SearchEngineMark(engine)
        }
        DropdownMenu(
            expanded = open,
            onDismissRequest = { open = false },
            offset = DpOffset(0.dp, 5.dp),
            shape = GlassTokens.sheet,
            containerColor = MaterialTheme.colorScheme.surfaceContainerHigh
        ) {
            PreferBrowserRefreshRate()
            SearchEngine.entries.forEach { option ->
                DropdownMenuItem(
                    text = { Text(option.label) },
                    leadingIcon = { SearchEngineMark(option) },
                    trailingIcon = { RadioButton(selected = option == engine, onClick = null) },
                    modifier = Modifier.semantics { selected = option == engine },
                    onClick = {
                        open = false
                        select(option)
                    }
                )
            }
        }
    }
}

@Composable
internal fun SearchEngineMark(engine: SearchEngine) {
    if (engine == SearchEngine.Google) {
        Image(painterResource(R.drawable.google_search), null, Modifier.size(23.dp))
    } else {
        val colors = MaterialTheme.colorScheme
        Box(
            Modifier.size(25.dp).background(colors.secondaryContainer, GlassTokens.capsule),
            contentAlignment = Alignment.Center
        ) {
            Text(engine.label.take(1), color = colors.onSecondaryContainer, style = MaterialTheme.typography.labelLarge)
        }
    }
}
