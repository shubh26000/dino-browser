package com.shubh26000.dinobrowser.benchmarks

import androidx.benchmark.macro.CompilationMode
import androidx.benchmark.macro.FrameTimingMetric
import androidx.benchmark.macro.StartupMode
import androidx.benchmark.macro.StartupTimingMetric
import androidx.benchmark.macro.junit4.MacrobenchmarkRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiScrollable
import androidx.test.uiautomator.UiSelector
import androidx.test.uiautomator.Until
import java.util.regex.Pattern
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class DinoGlassBenchmark {
    @get:Rule val benchmark = MacrobenchmarkRule()

    @Test
    fun coldStart() = benchmark.measureRepeated(
        packageName = TARGET_APP,
        metrics = listOf(StartupTimingMetric()),
        compilationMode = CompilationMode.None(),
        startupMode = StartupMode.COLD,
        iterations = 5,
        setupBlock = { pressHome() }
    ) {
        startActivityAndWait()
    }

    @Test
    fun openMenu() = benchmark.measureRepeated(
        packageName = TARGET_APP,
        metrics = listOf(FrameTimingMetric()),
        compilationMode = CompilationMode.None(),
        iterations = 5,
        setupBlock = {
            pressHome()
            startActivityAndWait()
            check(device.wait(Until.hasObject(By.desc("Browser menu")), 5_000L))
        }
    ) {
        device.findObject(By.desc("Browser menu")).click()
        check(device.wait(Until.hasObject(By.text("Dino Menu")), 5_000L))
        device.pressBack()
    }

    @Test
    fun openAndScrollSettings() = benchmark.measureRepeated(
        packageName = TARGET_APP,
        metrics = listOf(FrameTimingMetric()),
        compilationMode = CompilationMode.None(),
        iterations = 5,
        setupBlock = {
            pressHome()
            startActivityAndWait()
            check(device.wait(Until.hasObject(By.desc("Browser menu")), 5_000L))
        }
    ) {
        device.findObject(By.desc("Browser menu")).click()
        check(device.wait(Until.hasObject(By.text("Dino Menu")), 5_000L))
        if (!device.hasObject(By.text("Settings"))) {
            UiScrollable(UiSelector().scrollable(true)).scrollTextIntoView("Settings")
        }
        device.findObject(By.text("Settings")).click()
        check(device.wait(Until.hasObject(By.text("Search settings")), 5_000L))
        device.swipe(device.displayWidth / 2, device.displayHeight * 3 / 4, device.displayWidth / 2, device.displayHeight / 3, 18)
        device.waitForIdle()
        device.pressBack()
    }

    @Test
    fun openAndCloseTabTray() = benchmark.measureRepeated(
        packageName = TARGET_APP,
        metrics = listOf(FrameTimingMetric()),
        compilationMode = CompilationMode.None(),
        iterations = 5,
        setupBlock = {
            pressHome()
            startActivityAndWait()
            check(device.wait(Until.hasObject(By.desc(TAB_COUNT)), 5_000L))
        }
    ) {
        device.findObject(By.desc(TAB_COUNT)).click()
        check(device.wait(Until.hasObject(By.text("Search tabs")), 5_000L))
        device.waitForIdle()
        device.pressBack()
        check(device.wait(Until.hasObject(By.desc(TAB_COUNT)), 5_000L))
        device.waitForIdle()
    }

    private companion object {
        const val TARGET_APP = "com.shubh26000.dinobrowser.android.benchmark"
        val TAB_COUNT: Pattern = Pattern.compile("[0-9]+ tabs?")
    }
}
