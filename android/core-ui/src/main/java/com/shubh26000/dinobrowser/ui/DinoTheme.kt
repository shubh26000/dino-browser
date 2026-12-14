package com.shubh26000.dinobrowser.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.unit.dp
import com.shubh26000.dinobrowser.data.BrowserTheme
import kotlin.math.pow

data class DinoPalette(
    val background: Long,
    val surface: Long,
    val raised: Long,
    val text: Long,
    val muted: Long,
    val accent: Long,
    val onAccent: Long,
    val outline: Long,
    val light: Boolean = false
)

object DinoMetrics {
    val gutter = 18.dp
    val screenMargin = 24.dp
    val compact = 8.dp
    val hairline = 1.dp
    val touch = 48.dp
    val addressHeight = 54.dp
    val cardRadius = 18.dp
    val pillRadius = 28.dp
    const val CHROME_MILLIS = 250
}

object DinoPalettes {
    private val dino = DinoPalette(0xff111a19, 0xff182522, 0xff263a35, 0xfff1fbf5, 0xffb4c8be, 0xff97efcc, 0xff122c24, 0xff77988b)
    private val light = DinoPalette(0xfff6faf6, 0xfffcfefb, 0xffe6efe9, 0xff182820, 0xff485d50, 0xff24694e, 0xfff0fff6, 0xff60786b, true)
    private val dark = DinoPalette(0xff17181c, 0xff202127, 0xff2c2e36, 0xfff7f7fa, 0xffbcbdc9, 0xffbfc9fc, 0xff202141, 0xff8c90a5)
    val privateMode = DinoPalette(0xff21172a, 0xff2e203b, 0xff3d2e4d, 0xfff9f3ff, 0xffcbb9da, 0xffdebafd, 0xff312241, 0xffa58aba)

    fun resolve(theme: BrowserTheme, darkSystem: Boolean = true, private: Boolean = false): DinoPalette = if (private) {
        privateMode
    } else {
        when (theme) {
            BrowserTheme.Dino -> dino
            BrowserTheme.System -> if (darkSystem) dark else light
            BrowserTheme.Light -> light
            BrowserTheme.Dark -> dark
            BrowserTheme.Daylight -> DinoPalette(0xfffff9ed, 0xfffffcf5, 0xfff3e7d5, 0xff312618, 0xff5f5143, 0xff805017, 0xfffffaec, 0xff866f55, true)
            BrowserTheme.Night -> DinoPalette(0xff0d131c, 0xff141d2a, 0xff202c3d, 0xfff2f6ff, 0xffb0bed1, 0xff89dfc8, 0xff10342b, 0xff778ca6)
            BrowserTheme.Aurora -> DinoPalette(0xff17172a, 0xff211f36, 0xff302c49, 0xfffaf5ff, 0xffc7bddd, 0xffc8bbfc, 0xff282044, 0xff9a88b6)
            BrowserTheme.Ember -> DinoPalette(0xff241815, 0xff31211e, 0xff41302b, 0xfffff5ee, 0xffdebbac, 0xffffae8a, 0xff402319, 0xffb78d7c)
            BrowserTheme.Green -> DinoPalette(0xff172319, 0xff1e2e23, 0xff293f30, 0xfff2faf0, 0xffbbd0bb, 0xffaee5a0, 0xff223a21, 0xff88a98e)
            BrowserTheme.HighContrast -> DinoPalette(0xff000000, 0xff101010, 0xff202020, 0xffffffff, 0xffeeeeee, 0xfff4ed5d, 0xff161616, 0xffdedede)
        }
    }
}

fun contrastRatio(first: Long, second: Long): Double {
    fun luminance(color: Long): Double {
        fun linear(shift: Int): Double {
            val component = ((color shr shift) and 255) / 255.0
            return if (component <= 0.04045) component / 12.92 else ((component + 0.055) / 1.055).pow(2.4)
        }
        return 0.2126 * linear(16) + 0.7152 * linear(8) + 0.0722 * linear(0)
    }
    val a = luminance(first)
    val b = luminance(second)
    return (maxOf(a, b) + 0.05) / (minOf(a, b) + 0.05)
}

val LocalDinoPalette = staticCompositionLocalOf { DinoPalettes.resolve(BrowserTheme.Dino) }

@Composable
fun DinoTheme(theme: BrowserTheme, private: Boolean = false, content: @Composable () -> Unit) {
    val palette = DinoPalettes.resolve(theme, isSystemInDarkTheme(), private)
    val scheme = if (palette.light) {
        lightColorScheme(
            primary = Color(palette.accent),
            onPrimary = Color(palette.onAccent),
            primaryContainer = Color(palette.raised),
            onPrimaryContainer = Color(palette.text),
            secondary = Color(palette.accent),
            onSecondary = Color(palette.onAccent),
            secondaryContainer = Color(palette.raised),
            onSecondaryContainer = Color(palette.text),
            background = Color(palette.background),
            onBackground = Color(palette.text),
            surface = Color(palette.surface),
            onSurface = Color(palette.text),
            surfaceVariant = Color(palette.raised),
            onSurfaceVariant = Color(palette.muted),
            outline = Color(palette.outline),
            outlineVariant = lerp(Color(palette.surface), Color(palette.outline), .42f),
            surfaceContainerLowest = Color(palette.background),
            surfaceContainerLow = Color(palette.surface),
            surfaceContainer = lerp(Color(palette.surface), Color(palette.raised), .35f),
            surfaceContainerHigh = lerp(Color(palette.surface), Color(palette.raised), .66f),
            surfaceContainerHighest = Color(palette.raised)
        )
    } else {
        darkColorScheme(
            primary = Color(palette.accent),
            onPrimary = Color(palette.onAccent),
            primaryContainer = Color(palette.raised),
            onPrimaryContainer = Color(palette.text),
            secondary = Color(palette.accent),
            onSecondary = Color(palette.onAccent),
            secondaryContainer = Color(palette.raised),
            onSecondaryContainer = Color(palette.text),
            background = Color(palette.background),
            onBackground = Color(palette.text),
            surface = Color(palette.surface),
            onSurface = Color(palette.text),
            surfaceVariant = Color(palette.raised),
            onSurfaceVariant = Color(palette.muted),
            outline = Color(palette.outline),
            outlineVariant = lerp(Color(palette.surface), Color(palette.outline), .42f),
            surfaceContainerLowest = Color(palette.background),
            surfaceContainerLow = Color(palette.surface),
            surfaceContainer = lerp(Color(palette.surface), Color(palette.raised), .35f),
            surfaceContainerHigh = lerp(Color(palette.surface), Color(palette.raised), .66f),
            surfaceContainerHighest = Color(palette.raised)
        )
    }
    CompositionLocalProvider(LocalDinoPalette provides palette) {
        MaterialTheme(
            colorScheme = scheme,
            typography = Typography(),
            shapes = Shapes(
                small = RoundedCornerShape(DinoMetrics.compact),
                medium = RoundedCornerShape(DinoMetrics.cardRadius),
                large = RoundedCornerShape(DinoMetrics.pillRadius)
            ),
            content = content
        )
    }
}
