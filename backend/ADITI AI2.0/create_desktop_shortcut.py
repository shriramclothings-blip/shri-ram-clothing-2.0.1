"""
ADITI 5.0 — Creates branded Windows shortcuts using the new assets/icon.ico:
  1. Desktop: "ADITI 5.0.lnk"          -> Launch_Aditi_AI.bat (or compiled release exe if present)
  2. Desktop: "Compile ADITI 5.0.lnk"  -> Compile_ADITI_App.bat (one-click full rebuild)
  3. Project: "Compile ADITI 5.0.lnk"  -> Compile_ADITI_App.bat
"""

import os
import subprocess


def _write_lnk(shortcut_path: str, target_path: str, working_dir: str, description: str, icon_path: str):
    def _esc(s: str) -> str:
        return s.replace("'", "''")

    ps = (
        "$ws = New-Object -ComObject WScript.Shell; "
        f"$sc = $ws.CreateShortcut('{_esc(shortcut_path)}'); "
        f"$sc.TargetPath = '{_esc(target_path)}'; "
        f"$sc.WorkingDirectory = '{_esc(working_dir)}'; "
        f"$sc.Description = '{_esc(description)}'; "
        f"$sc.IconLocation = '{_esc(icon_path)},0'; "
        "$sc.Save()"
    )
    subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    print(f"[Shortcut] Created: {shortcut_path}")


def create_shortcuts():
    working_dir = os.path.dirname(os.path.abspath(__file__))
    icon_path = os.path.join(working_dir, "assets", "icon.ico")
    portable_exe = os.path.join(working_dir, "release", "ADITI-5.0-Portable.exe")
    unpacked_exe = os.path.join(working_dir, "release", "win-unpacked", "ADITI 5.0.exe")
    legacy_exe = os.path.join(working_dir, "release", "ADITI 5.0-win32-x64", "ADITI 5.0.exe")
    launch_bat = os.path.join(working_dir, "Launch_Aditi_AI.bat")
    compile_bat = os.path.join(working_dir, "Compile_ADITI_App.bat")
    desktop_dir = os.path.join(os.path.expanduser("~"), "Desktop")
    compiled_exe = next((p for p in (portable_exe, unpacked_exe, legacy_exe) if os.path.exists(p)), "")

    # Project-folder one-click compile shortcut
    try:
        _write_lnk(
            os.path.join(working_dir, "Compile ADITI 5.0.lnk"),
            compile_bat,
            working_dir,
            "One-Click Compile ADITI 5.0 Desktop App (bundles icons & pre-configured APIs)",
            icon_path,
        )
    except Exception as e:
        print(f"[Shortcut] Project shortcut warning: {e}")

    # Desktop shortcuts (best-effort if Desktop is writable)
    if os.path.isdir(desktop_dir):
        try:
            launch_target = compiled_exe if os.path.exists(compiled_exe) else launch_bat
            _write_lnk(
                os.path.join(desktop_dir, "ADITI 5.0.lnk"),
                launch_target,
                os.path.dirname(launch_target),
                "Launch ADITI 5.0 — Living AI Desktop Companion",
                icon_path,
            )
            _write_lnk(
                os.path.join(desktop_dir, "Compile ADITI 5.0.lnk"),
                compile_bat,
                working_dir,
                "One-Click Compile ADITI 5.0 Desktop App",
                icon_path,
            )
        except Exception as e:
            print(f"[Shortcut] Desktop shortcut warning: {e}")


if __name__ == "__main__":
    create_shortcuts()
