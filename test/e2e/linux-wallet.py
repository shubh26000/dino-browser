"""Start KWallet with a fresh, random login key for the isolated CI desktop."""
import os
from pathlib import Path
import socket
import subprocess
import time

home = Path.home()
assert os.environ.get("GITHUB_ACTIONS") == "true" and home.is_relative_to("/tmp")
(home / ".config").mkdir(exist_ok=True)
(home / ".config/kwalletrc").write_text(
    "[Wallet]\nEnabled=true\nFirst Use=false\nPrompt on Open=false\nClose When Idle=false\n"
)
# Supply KWallet's login descriptors without using a real account or password.
with socket.socket(socket.AF_UNIX) as listener, socket.socket(socket.AF_UNIX) as client:
    address = str(home / "session.sock")
    listener.bind(address)
    listener.listen(1)
    client.connect(address)
    client.sendall(b"XDG_CURRENT_DESKTOP=KDE\n")
    client.shutdown(socket.SHUT_WR)
    read_fd, write_fd = os.pipe()
    os.write(write_fd, os.urandom(64))
    os.close(write_fd)
    daemon = subprocess.Popen(
        ["kwalletd5", "--pam-login", str(read_fd), str(listener.fileno())],
        env=dict(os.environ, PAM_KWALLET5_LOGIN="1"),
        pass_fds=(read_fd, listener.fileno()),
    )
    os.close(read_fd)

# Avoid D-Bus starting a second daemon while the login instance initializes.
time.sleep(1)
for _ in range(100):
    if daemon.poll() is not None:
        raise RuntimeError("KWallet exited")
    result = subprocess.run(
        ["gdbus", "call", "--session", "--dest", "org.kde.kwalletd5",
         "--object-path", "/modules/kwalletd5", "--method", "org.kde.KWallet.isOpen", "kdewallet"],
        capture_output=True, text=True,
    )
    if "true" in result.stdout:
        print("Disposable KDE Wallet is open")
        break
    time.sleep(.15)
else:
    raise RuntimeError("Wallet unavailable: " + result.stderr + result.stdout)
