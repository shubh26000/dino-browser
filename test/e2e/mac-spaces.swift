import AppKit
import Foundation

// Watch the OS while the packaged app runs. A single NSWindow can change
// desktops without changing Electron's window count. No screen recording.
let center = NSWorkspace.shared.notificationCenter
var switches = 0
let observer = center.addObserver(
    forName: NSWorkspace.activeSpaceDidChangeNotification,
    object: nil, queue: .main
) { _ in
    switches += 1
    print("macOS switched Spaces during the test")
}
defer { center.removeObserver(observer) }

let test = Process()
test.executableURL = URL(fileURLWithPath: "/usr/bin/env")
test.arguments = ["node"] + Array(CommandLine.arguments.dropFirst())
try test.run()
while test.isRunning {
    RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.1))
}
RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.5))
print("macOS active Space changes:", switches)
if test.terminationStatus != 0 { exit(test.terminationStatus) }
if switches != 0 && ProcessInfo.processInfo.environment["DINO_BASELINE"] == nil { exit(1) }
