import hashlib
from pathlib import Path
import re
import subprocess
import time
import xml.etree.ElementTree as ET

package = "com.shubh26000.dinobrowser.android.debug"
output = Path("evidence")
output.mkdir(exist_ok=True)

def adb(*args):
    return subprocess.check_output(["adb", *map(str, args)], timeout=50)

def shell(*args):
    return adb("shell", *args).decode().strip()

def screenshot(name):
    (output / (name + ".png")).write_bytes(adb("exec-out", "screencap", "-p"))

def version():
    state = shell("dumpsys", "package", package)
    return [line.strip() for line in state.splitlines() if "versionName=" in line or "versionCode=" in line]

def elements():
    try:
        shell("uiautomator", "dump", "/sdcard/ui.xml")
        root = ET.fromstring(adb("exec-out", "cat", "/sdcard/ui.xml"))
        return [(a.get("text") or a.get("content-desc") or "", a) for a in root.iter("node")]
    except (ET.ParseError, subprocess.CalledProcessError):
        return []

def wait(*labels, seconds=55):
    end = time.monotonic() + seconds
    last = None
    while time.monotonic() < end:
        nodes = elements()
        text = " | ".join(t[:100] for t,a in nodes if t)[:700]
        if text != last:
            print(text)
            last = text
        if any(t.startswith("Quickstep") and "responding" in t for t,a in nodes):
            # Android restarts the frozen system launcher on this disposable AVD.
            launcher_button = next(((t,a) for t,a in nodes if t.lower() == "close app"), None)
            if launcher_button:
                click(launcher_button)
                continue
        for label in labels:
            for t, a in nodes:
                if label.lower() == t.lower():
                    return t, a
        time.sleep(1)
    raise RuntimeError("Missing " + str(labels))

def click(node, hold=False):
    title, a = node
    x1, y1, x2, y2 = map(int, re.findall(r"\d+", a.get("bounds")))
    pos = [(x1+x2)//2, (y1+y2)//2]
    print("Long press" if hold else "Tap", title, pos)
    if hold:
        shell("input", "swipe", *pos, *pos, 760)
    else:
        shell("input", "tap", *pos)
    time.sleep(1)

def launch():
    print(shell("am", "start", "-W", "-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER", "-n", package + "/com.shubh26000.dinobrowser.android.MainActivity"))
    time.sleep(3)

def check():
    time.sleep(12)
    shell("wm", "size", "720x1600")
    shell("wm", "density", "280")
    time.sleep(3)
    print(adb("install", "/tmp/dino-old.apk"))
    print("Baseline", version())
    assert "versionName=0.6.19" in version()
    print(adb("push", "/tmp/dino-new.apk", "/sdcard/Download/Dino620.apk"))
    shell("am", "broadcast", "-a", "android.intent.action.MEDIA_SCANNER_SCAN_FILE", "-d", "file:///sdcard/Download/Dino620.apk")
    launch()
    try:
        wait("Browser menu", seconds=20)
    except RuntimeError:
        launch()
        wait("Browser menu")
    shell("am", "start", "-W", "-a", "android.intent.action.VIEW", "-d", "https://example.org/", "-p", package)
    time.sleep(4)
    click(wait("Bookmark page", "Bookmarks", "Bookmark"))
    wait("Remove bookmark")
    screenshot("01-before")
    for attempt in range(3):
        click(wait("Browser menu"), hold=True)
        try:
            tile = wait("Updates", seconds=12)
            break
        except RuntimeError:
            if attempt == 2:
                raise
    click(tile)
    time.sleep(3)
    option = wait("Download update", "Restart to update", "Retry update", "Check for updates")
    screenshot("02-updater")
    if option[0] == "Download update":
        print("Using the live feed")
        click(option)
    elif option[0] != "Restart to update":
        print("Feed unavailable on runner. Testing the app's signed-APK import with the same public release.")
        click(wait("Choose a signed APK"))
        time.sleep(2)
        for attempt in range(12):
            nodes = elements()
            print("Picker:", [t[:48] for t,a in nodes if t][:22])
            match = next(((t,a) for t,a in nodes if "Dino620" in t), None)
            if match:
                click(match)
                break
            if not nodes:
                continue
            folder = next(((t,a) for t,a in nodes if t == "Downloads"), None)
            drawer = next(((t,a) for t,a in nodes if "roots" in t.lower() or "navigation drawer" in t.lower()), None)
            if folder or drawer:
                click(folder or drawer)
            else:
                time.sleep(1)
        else:
            raise AssertionError("APK missing in picker")
    ready = wait("Restart to update", seconds=55)
    screenshot("03-verified")
    click(ready)
    step = wait("Allow from this source", "Update", "Settings")
    if step[0].lower() == "settings":
        click(step)
        step = wait("Allow from this source")
    if step[0].lower() == "allow from this source":
        assert any("Dino Preview" in t for t,a in elements())
        switches = [(t,a) for t,a in elements() if a.get("checkable") == "true" and a.get("class","").endswith("Switch")]
        if not switches:
            switches = [(t,a) for t,a in elements() if a.get("checkable") == "true"]
        assert len(switches) == 1
        if switches[0][1].get("checked") == "false":
            click(switches[0])
        shell("input", "keyevent", "BACK")
        time.sleep(3)
        step = wait("Update", "Restart to update")
        if step[0] == "Restart to update":
            click(step)
            step = wait("Update")
    assert step[0].lower() == "update"
    screenshot("04-confirm")
    click(step)
    for attempt in range(40):
        if "versionName=0.6.20" in version():
            break
        time.sleep(1)
    installed = version()
    print("After Android installer", installed)
    assert "versionName=0.6.20" in installed
    assert any(s.startswith("versionCode=27 ") for s in installed)
    path = shell("pm", "path", package).splitlines()[0].removeprefix("package:")
    apk = adb("exec-out", "cat", path)
    digest = hashlib.sha256(apk).hexdigest()
    print("Installed SHA-256", digest)
    assert digest == "2fc779cade97b3d3b9c200303d09592d80f19c22074d45af4893cfcebc8f9822"
    # Let the Package Installer finish dismissing its own task before launching.
    time.sleep(5)
    for attempt in range(2):
        launch()
        try:
            wait("Browser menu", seconds=15)
            break
        except RuntimeError:
            print("Activity did not become visible", shell("pidof", package))
            print(shell("logcat", "-b", "crash", "-d")[-2200:])
    wait("Remove bookmark", seconds=24)
    wait("example.org", seconds=12)
    screenshot("05-restored")
    print("In-app upgrade passed. Old bookmark and open tab restored.")
    (output / "result.txt").write_text("\n".join(installed + [digest]))
try:
    check()
except Exception:
    screenshot("failure")
    print("Current version", version())
    print(shell("logcat", "-b", "crash", "-d")[-2600:])
    print("Current UI", [t[:70] for t,a in elements() if t][:22])
    raise
