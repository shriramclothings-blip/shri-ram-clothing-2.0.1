"""
ADITI AI 3.0 — Desktop Vision, Offline Windows OCR, Romeo Virtual Cursor & Window Manager.
Zero external mandatory dependencies: leverages built-in Windows WinRT OCR, user32.dll,
PIL ImageGrab, and pyautogui with graceful fallbacks.
"""

import base64
import ctypes
from ctypes import wintypes
import io
import json
import os
import subprocess
import tempfile
import threading
import time
from typing import Any, Callable, Dict, List, Optional

try:
    from PIL import ImageGrab
except Exception:
    ImageGrab = None

try:
    import pyautogui
    pyautogui.FAILSAFE = False
except Exception:
    pyautogui = None

try:
    import pyperclip
except Exception:
    pyperclip = None


# Event Emitter for Romeo Virtual Cursor & Skydive Overlay
_overlay_emitters: List[Callable[[Dict[str, Any]], None]] = []
_emitter_lock = threading.Lock()
_stop_event = threading.Event()
_virtual_cursor_state = {"x": 640, "y": 360, "visible": True, "label": "ADITI AI"}


def register_overlay_emitter(callback: Callable[[Dict[str, Any]], None]):
    with _emitter_lock:
        if callback not in _overlay_emitters:
            _overlay_emitters.append(callback)


def unregister_overlay_emitter(callback: Callable[[Dict[str, Any]], None]):
    with _emitter_lock:
        if callback in _overlay_emitters:
            _overlay_emitters.remove(callback)


def emit_overlay_event(event: Dict[str, Any]):
    """Broadcast overlay events (cursor move, click ripple, annotation, clear) to UI & Electron overlay."""
    with _emitter_lock:
        emitters = list(_overlay_emitters)
    for fn in emitters:
        try:
            fn(event)
        except Exception:
            pass


def trigger_emergency_stop():
    """Interrupt running cursor/automation tasks and clear overlays (Skydive mid-task control)."""
    _stop_event.set()
    emit_overlay_event({"type": "clear"})
    emit_overlay_event({"type": "cursor_hide", "label": "STOPPED"})
    threading.Timer(0.6, _stop_event.clear).start()


def is_stopped() -> bool:
    return _stop_event.is_set()


def get_screen_size() -> Dict[str, int]:
    try:
        user32 = ctypes.windll.user32
        return {"width": int(user32.GetSystemMetrics(0)), "height": int(user32.GetSystemMetrics(1))}
    except Exception:
        if pyautogui:
            w, h = pyautogui.size()
            return {"width": int(w), "height": int(h)}
        return {"width": 1920, "height": 1080}


def capture_screen_pil():
    if ImageGrab is None:
        return None
    try:
        return ImageGrab.grab(all_screens=False)
    except Exception:
        return None


def capture_screen_jpeg_b64(max_width: int = 1280, quality: int = 62) -> Optional[Dict[str, Any]]:
    """Capture desktop frame as compact base64 JPEG for Skydive live screen preview."""
    img = capture_screen_pil()
    if img is None:
        return None
    orig_w, orig_h = img.size
    if orig_w > max_width:
        scale = max_width / float(orig_w)
        img = img.resize((max_width, int(orig_h * scale)))
    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="JPEG", quality=quality, optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return {
        "image": b64,
        "width": orig_w,
        "height": orig_h,
        "preview_width": img.size[0],
        "preview_height": img.size[1],
        "cursor": dict(_virtual_cursor_state),
        "ts": time.time(),
    }


def save_latest_screenshot() -> Optional[str]:
    img = capture_screen_pil()
    if img is None:
        return None
    latest_path = os.path.join(os.path.dirname(__file__), "static", "latest_screenshot.png")
    os.makedirs(os.path.dirname(latest_path), exist_ok=True)
    img.save(latest_path, "PNG")
    return latest_path


# Built-in Windows 10/11 Offline OCR (Windows.Media.Ocr.OcrEngine)
_WIN_OCR_PS = r"""
param([string]$ImagePath)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

Function Await($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    $netTask.Result
}

$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($ImagePath)) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (-not $engine) {
    $lang = New-Object Windows.Globalization.Language('en-US')
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
}
$result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
$lines = @()
foreach ($line in $result.Lines) {
    $minX = 999999; $minY = 999999; $maxX = 0; $maxY = 0
    $words = @()
    foreach ($w in $line.Words) {
        $r = $w.BoundingRect
        if ($r.X -lt $minX) { $minX = $r.X }
        if ($r.Y -lt $minY) { $minY = $r.Y }
        if (($r.X + $r.Width) -gt $maxX) { $maxX = $r.X + $r.Width }
        if (($r.Y + $r.Height) -gt $maxY) { $maxY = $r.Y + $r.Height }
        $words += @{
            text = $w.Text
            x = [int]$r.X
            y = [int]$r.Y
            w = [int]$r.Width
            h = [int]$r.Height
            cx = [int]($r.X + $r.Width / 2)
            cy = [int]($r.Y + $r.Height / 2)
        }
    }
    $lines += @{
        text = $line.Text
        x = [int]$minX
        y = [int]$minY
        w = [int]($maxX - $minX)
        h = [int]($maxY - $minY)
        cx = [int](($minX + $maxX) / 2)
        cy = [int](($minY + $maxY) / 2)
        words = $words
    }
}
$stream.Dispose()
@{ text = $result.Text; lines = $lines } | ConvertTo-Json -Depth 5 -Compress
"""


def run_screen_ocr(query: Optional[str] = None, highlight: bool = True) -> Dict[str, Any]:
    """Capture desktop and extract text + bounding boxes offline using Windows WinRT OCR."""
    if os.name != "nt":
        return {"success": False, "error": "Offline WinRT OCR is only available on Windows."}

    img = capture_screen_pil()
    if img is None:
        return {"success": False, "error": "Could not capture screen image (Pillow required)."}

    tmp_img = None
    tmp_ps1 = None
    try:
        screen_w, screen_h = img.size
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as f:
            tmp_img = f.name
        img.save(tmp_img, "PNG")

        with tempfile.NamedTemporaryFile(suffix=".ps1", mode="w", encoding="utf-8", delete=False) as pf:
            pf.write(_WIN_OCR_PS)
            tmp_ps1 = pf.name

        proc = subprocess.run(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", tmp_ps1, "-ImagePath", tmp_img],
            capture_output=True,
            text=True,
            timeout=15,
        )
        if proc.returncode != 0 or not proc.stdout.strip():
            return {
                "success": False,
                "error": (proc.stderr or "OCR returned no output").strip()[:300],
            }

        data = json.loads(proc.stdout.strip())
        lines = data.get("lines", []) or []
        full_text = data.get("text", "") or ""

        matches = []
        if query:
            q_low = query.strip().lower()
            # Search lines first, then individual words
            for line in lines:
                if q_low in (line.get("text") or "").lower():
                    matches.append({
                        "text": line["text"],
                        "x": line["x"], "y": line["y"],
                        "w": line["w"], "h": line["h"],
                        "cx": line["cx"], "cy": line["cy"],
                        "kind": "line",
                    })
            if not matches:
                for line in lines:
                    for word in line.get("words", []):
                        if q_low in (word.get("text") or "").lower():
                            matches.append({
                                "text": word["text"],
                                "x": word["x"], "y": word["y"],
                                "w": word["w"], "h": word["h"],
                                "cx": word["cx"], "cy": word["cy"],
                                "kind": "word",
                            })

            if highlight and matches:
                emit_overlay_event({"type": "clear"})
                for m in matches[:6]:
                    emit_overlay_event({
                        "type": "annotate",
                        "style": "box",
                        "x": m["x"] - 4,
                        "y": m["y"] - 4,
                        "width": m["w"] + 8,
                        "height": m["h"] + 8,
                        "label": m["text"][:32],
                        "color": "#00e5ff",
                    })
                top = matches[0]
                _virtual_cursor_state.update({"x": top["cx"], "y": top["cy"], "label": f"Found: {query[:18]}"})
                emit_overlay_event({
                    "type": "cursor_move",
                    "x": top["cx"],
                    "y": top["cy"],
                    "label": f"Found: {query[:20]}",
                    "screenWidth": screen_w,
                    "screenHeight": screen_h,
                })

        return {
            "success": True,
            "gesture": "scanning",
            "screen_width": screen_w,
            "screen_height": screen_h,
            "text_preview": full_text[:1500],
            "line_count": len(lines),
            "matches": matches[:10],
            "message": (
                f"Found {len(matches)} match(es) for '{query}' on your screen, Boss."
                if query
                else f"Scanned your screen and read {len(lines)} text lines, Boss."
            ),
        }
    except subprocess.TimeoutExpired:
        return {"success": False, "error": "OCR scan timed out."}
    except Exception as e:
        return {"success": False, "error": str(e)}
    finally:
        for p in (tmp_img, tmp_ps1):
            if p and os.path.exists(p):
                try:
                    os.remove(p)
                except Exception:
                    pass


def cursor_action(
    action: str,
    x: Optional[int] = None,
    y: Optional[int] = None,
    end_x: Optional[int] = None,
    end_y: Optional[int] = None,
    scroll_amount: int = -300,
    label: str = "ADITI",
    virtual_only: bool = False,
) -> Dict[str, Any]:
    """Execute Romeo virtual AI cursor motion and optional real OS mouse input."""
    if is_stopped():
        return {"success": False, "message": "Action halted by emergency stop, Boss."}

    screen = get_screen_size()
    act = (action or "move").lower()

    if act == "get_position":
        if pyautogui:
            px, py = pyautogui.position()
            return {"success": True, "x": int(px), "y": int(py), "virtual": dict(_virtual_cursor_state), "message": f"Cursor is at ({px}, {py}), Boss."}
        return {"success": True, "virtual": dict(_virtual_cursor_state)}

    tx = int(x) if x is not None else _virtual_cursor_state["x"]
    ty = int(y) if y is not None else _virtual_cursor_state["y"]
    tx = max(0, min(screen["width"] - 1, tx))
    ty = max(0, min(screen["height"] - 1, ty))

    _virtual_cursor_state.update({"x": tx, "y": ty, "visible": True, "label": label or "ADITI"})
    emit_overlay_event({
        "type": "cursor_move",
        "x": tx,
        "y": ty,
        "label": label or "ADITI",
        "action": act,
        "virtualOnly": bool(virtual_only),
        "screenWidth": screen["width"],
        "screenHeight": screen["height"],
    })

    if act == "move":
        if not virtual_only and pyautogui:
            pyautogui.moveTo(tx, ty, duration=0.28)
        return {"success": True, "gesture": "pointing", "x": tx, "y": ty, "message": f"Moved cursor to ({tx}, {ty}), Boss."}

    if act in ("click", "double_click", "right_click"):
        emit_overlay_event({
            "type": "cursor_click",
            "x": tx,
            "y": ty,
            "button": "right" if act == "right_click" else "left",
            "double": act == "double_click",
            "screenWidth": screen["width"],
            "screenHeight": screen["height"],
        })
        if not virtual_only and pyautogui:
            pyautogui.moveTo(tx, ty, duration=0.22)
            time.sleep(0.05)
            if act == "click":
                pyautogui.click(tx, ty)
            elif act == "double_click":
                pyautogui.doubleClick(tx, ty)
            elif act == "right_click":
                pyautogui.rightClick(tx, ty)
        return {"success": True, "gesture": "pointing", "x": tx, "y": ty, "message": f"{act.replace('_', ' ').title()} at ({tx}, {ty}), Boss."}

    if act == "drag":
        ex = int(end_x) if end_x is not None else tx
        ey = int(end_y) if end_y is not None else ty
        emit_overlay_event({"type": "annotate", "style": "arrow", "x": tx, "y": ty, "width": ex - tx, "height": ey - ty, "label": label or "Drag", "color": "#a855f7"})
        if not virtual_only and pyautogui:
            pyautogui.moveTo(tx, ty, duration=0.2)
            pyautogui.dragTo(ex, ey, duration=0.45, button="left")
        _virtual_cursor_state.update({"x": ex, "y": ey})
        return {"success": True, "gesture": "pointing", "message": f"Dragged from ({tx}, {ty}) to ({ex}, {ey}), Boss."}

    if act == "scroll":
        if not virtual_only and pyautogui:
            pyautogui.scroll(int(scroll_amount))
        direction = "up" if scroll_amount > 0 else "down"
        return {"success": True, "gesture": "pointing", "message": f"Scrolled {direction}, Boss."}

    return {"success": False, "error": f"Unknown cursor action: {act}"}


def click_screen_text(
    text: str,
    button: str = "left",
    double_click: bool = False,
    virtual_only: bool = False,
) -> Dict[str, Any]:
    """Locate visible text on screen using offline OCR and move Romeo cursor / click it."""
    ocr = run_screen_ocr(query=text, highlight=True)
    if not ocr.get("success"):
        return ocr
    matches = ocr.get("matches", [])
    if not matches:
        return {"success": False, "gesture": "scanning", "message": f"I couldn't find '{text}' on your screen, Boss."}

    target = matches[0]
    cx, cy = target["cx"], target["cy"]
    act = "double_click" if double_click else ("right_click" if button == "right" else "click")
    res = cursor_action(
        action=act,
        x=cx,
        y=cy,
        label=f"{'Pointing' if virtual_only else 'Clicking'}: {target['text'][:18]}",
        virtual_only=virtual_only,
    )
    res["matched_text"] = target["text"]
    res["message"] = (
        f"Highlighted '{target['text']}' with my cursor, Boss."
        if virtual_only
        else f"Clicked '{target['text']}' on your screen, Boss."
    )
    return res


def keyboard_action(action: str, text: str = "", keys: str = "") -> Dict[str, Any]:
    if is_stopped():
        return {"success": False, "message": "Action halted, Boss."}
    if pyautogui is None:
        return {"success": False, "error": "pyautogui not installed."}

    act = (action or "").lower()
    try:
        if act == "type":
            if not text:
                return {"success": False, "error": "No text provided."}
            if pyperclip is not None:
                pyperclip.copy(text)
                pyautogui.hotkey("ctrl", "v")
            else:
                pyautogui.write(text, interval=0.015)
            return {"success": True, "gesture": "typing", "message": f"Typed '{text[:60]}', Boss."}

        if act == "press":
            key = (text or keys or "").strip().lower()
            if not key:
                return {"success": False, "error": "No key specified."}
            pyautogui.press(key)
            return {"success": True, "gesture": "typing", "message": f"Pressed {key}, Boss."}

        if act == "hotkey":
            combo = (keys or text or "").strip().lower()
            parts = [p.strip() for p in combo.replace(" ", "").split("+") if p.strip()]
            if not parts:
                return {"success": False, "error": "No hotkey combination specified."}
            pyautogui.hotkey(*parts)
            return {"success": True, "gesture": "typing", "message": f"Triggered hotkey {'+'.join(parts).upper()}, Boss."}
    except Exception as e:
        return {"success": False, "error": str(e)}
    return {"success": False, "error": f"Unknown keyboard action: {act}"}


def overlay_annotate(
    action: str,
    x: int = 0,
    y: int = 0,
    width: int = 180,
    height: int = 64,
    label: str = "",
    color: str = "#00e5ff",
) -> Dict[str, Any]:
    """Send live Skydive annotation directly to the transparent desktop overlay window."""
    act = (action or "clear").lower()
    if act == "clear":
        emit_overlay_event({"type": "clear"})
        return {"success": True, "gesture": "present", "message": "Cleared all screen annotations, Boss."}

    emit_overlay_event({
        "type": "annotate",
        "style": act,
        "x": int(x),
        "y": int(y),
        "width": int(width),
        "height": int(height),
        "label": label[:80] if label else "",
        "color": color or "#00e5ff",
    })
    return {"success": True, "gesture": "pointing", "message": f"Drew {act} overlay on screen, Boss."}


# Native Windows Window Manager
def _enum_visible_windows() -> List[Dict[str, Any]]:
    if os.name != "nt":
        return []
    user32 = ctypes.windll.user32
    windows = []

    EnumWindowsProc = ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)

    def foreach_window(hwnd, lParam):
        if user32.IsWindowVisible(hwnd):
            length = user32.GetWindowTextLengthW(hwnd)
            if length > 0:
                buf = ctypes.create_unicode_buffer(length + 1)
                user32.GetWindowTextW(hwnd, buf, length + 1)
                title = buf.value.strip()
                if title and title not in ("Program Manager",):
                    windows.append({"hwnd": int(hwnd), "title": title})
        return True

    user32.EnumWindows(EnumWindowsProc(foreach_window), 0)
    return windows


def window_control(action: str, title: Optional[str] = None) -> Dict[str, Any]:
    act = (action or "list").lower()
    wins = _enum_visible_windows()

    if act == "list":
        titles = [w["title"] for w in wins[:15]]
        return {
            "success": True,
            "gesture": "present",
            "windows": titles,
            "message": f"You have {len(wins)} windows open, Boss: {', '.join(titles[:5])}.",
        }

    if not title:
        return {"success": False, "message": "Please tell me which window title to target, Boss."}

    t_low = title.strip().lower()
    target = next((w for w in wins if t_low in w["title"].lower()), None)
    if not target:
        return {"success": False, "message": f"I couldn't find an open window matching '{title}', Boss."}

    hwnd = target["hwnd"]
    user32 = ctypes.windll.user32
    screen = get_screen_size()

    try:
        if act == "focus":
            user32.ShowWindow(hwnd, 9)  # SW_RESTORE
            user32.SetForegroundWindow(hwnd)
            return {"success": True, "gesture": "pointing", "message": f"Focused '{target['title']}', Boss."}
        if act == "minimize":
            user32.ShowWindow(hwnd, 6)  # SW_MINIMIZE
            return {"success": True, "gesture": "present", "message": f"Minimized '{target['title']}', Boss."}
        if act == "maximize":
            user32.ShowWindow(hwnd, 3)  # SW_MAXIMIZE
            return {"success": True, "gesture": "present", "message": f"Maximized '{target['title']}', Boss."}
        if act == "snap_left":
            user32.ShowWindow(hwnd, 9)
            user32.MoveWindow(hwnd, 0, 0, screen["width"] // 2, screen["height"] - 40, True)
            user32.SetForegroundWindow(hwnd)
            return {"success": True, "gesture": "pointing", "message": f"Snapped '{target['title']}' to the left half, Boss."}
        if act == "snap_right":
            user32.ShowWindow(hwnd, 9)
            user32.MoveWindow(hwnd, screen["width"] // 2, 0, screen["width"] // 2, screen["height"] - 40, True)
            user32.SetForegroundWindow(hwnd)
            return {"success": True, "gesture": "pointing", "message": f"Snapped '{target['title']}' to the right half, Boss."}
        if act == "close":
            user32.PostMessageW(hwnd, 0x0010, 0, 0)  # WM_CLOSE
            return {"success": True, "gesture": "present", "message": f"Closed '{target['title']}', Boss."}
    except Exception as e:
        return {"success": False, "error": str(e)}

    return {"success": False, "error": f"Unknown window action: {act}"}
