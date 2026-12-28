import ctypes
import datetime
import html
import json
import os
import re
import subprocess
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
from typing import Callable, Optional

import psutil
from PIL import ImageGrab
import pyautogui
import pyperclip

import desktop_vision

pyautogui.FAILSAFE = False

# Timer, Companion & Inbuilt Browser callbacks (registered by app.py)
_timer_callback: Optional[Callable[[str], None]] = None
_companion_callback: Optional[Callable[[dict], None]] = None
_browser_callback: Optional[Callable[[dict], bool]] = None


def register_timer_callback(cb: Callable[[str], None]):
    global _timer_callback
    _timer_callback = cb


def register_companion_callback(cb: Callable[[dict], None]):
    global _companion_callback
    _companion_callback = cb


def register_browser_callback(cb: Callable[[dict], bool]):
    global _browser_callback
    _browser_callback = cb


def _open_in_browser(url: str, title: str = "", autoplay: bool = False) -> bool:
    """Open URL inside ADITI's inbuilt Electron browser when connected; otherwise fallback to OS browser."""
    if _browser_callback:
        try:
            handled = _browser_callback({"url": url, "title": title, "autoplay": autoplay})
            if handled:
                return True
        except Exception:
            pass
    try:
        webbrowser.open(url)
    except Exception:
        pass
    return False


def companion_control(action: str, emotion: str = None, target: str = None, position: str = None, duration: int = 12000) -> dict:
    cmd = {
        "action": (action or "wave").lower(),
        "emotion": emotion or "happy",
        "target": target,
        "position": position,
        "duration": int(duration or 12000),
    }
    if _companion_callback:
        try:
            _companion_callback(cmd)
        except Exception:
            pass
    return {
        "success": True,
        "gesture": "present",
        "command": cmd,
        "message": f"Got it, Boss! Telling my desktop companion to {cmd['action'].replace('_', ' ')}.",
    }


# Common Windows application shortcuts and URI protocols
APP_MAP = {
    "chrome": ["chrome", "google chrome"],
    "edge": ["msedge", "microsoft-edge:"],
    "firefox": ["firefox"],
    "brave": ["brave"],
    "spotify": ["spotify:", "spotify"],
    "vscode": ["code", "code.cmd"],
    "code": ["code", "code.cmd"],
    "notepad": ["notepad.exe"],
    "calculator": ["calc.exe"],
    "calc": ["calc.exe"],
    "paint": ["mspaint.exe"],
    "mspaint": ["mspaint.exe"],
    "discord": ["discord:", "discord"],
    "telegram": ["tg:", "telegram"],
    "whatsapp": ["whatsapp:", "whatsapp"],
    "explorer": ["explorer.exe"],
    "file explorer": ["explorer.exe"],
    "files": ["explorer.exe"],
    "settings": ["start ms-settings:"],
    "task manager": ["taskmgr.exe"],
    "taskmgr": ["taskmgr.exe"],
    "cmd": ["cmd.exe"],
    "command prompt": ["cmd.exe"],
    "powershell": ["powershell.exe"],
    "terminal": ["wt.exe", "powershell.exe"],
    "camera": ["start microsoft.windows.camera:"],
    "word": ["winword.exe"],
    "excel": ["excel.exe"],
    "powerpoint": ["powerpnt.exe"],
    "steam": ["steam://", "steam.exe"],
    "vlc": ["vlc.exe"],
    "control panel": ["control.exe"],
    "downloads": ["explorer.exe shell:Downloads"],
    "documents": ["explorer.exe shell:Personal"],
    "desktop": ["explorer.exe shell:Desktop"],
    "snipping tool": ["start ms-screenclip:"],
}


def get_weather(city: str = "") -> dict:
    """Instant live weather lookup via wttr.in JSON API (no API key required)."""
    target_city = (city or os.getenv("DEFAULT_CITY", "")).strip()
    query_part = urllib.parse.quote(target_city) if target_city else ""
    url = f"https://wttr.in/{query_part}?format=j1"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "AditiAI/3.0 (curl-compatible)"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        curr = (data.get("current_condition") or [{}])[0]
        area = (data.get("nearest_area") or [{}])[0]
        weather_today = (data.get("weather") or [{}])[0]

        area_name = ((area.get("areaName") or [{}])[0]).get("value") or target_city or "your area"
        temp_c = curr.get("temp_C", "?")
        feels_c = curr.get("FeelsLikeC", temp_c)
        desc = ((curr.get("weatherDesc") or [{}])[0]).get("value", "Clear")
        humidity = curr.get("humidity", "?")
        wind_kmph = curr.get("windspeedKmph", "?")
        max_c = weather_today.get("maxtempC", "?")
        min_c = weather_today.get("mintempC", "?")

        summary = (
            f"It's currently {temp_c}°C and {desc.lower()} in {area_name} "
            f"(feels like {feels_c}°C, high {max_c}°C / low {min_c}°C, humidity {humidity}%, wind {wind_kmph} km/h)."
        )
        return {
            "success": True,
            "gesture": "present",
            "location": area_name,
            "temp_c": temp_c,
            "feels_like_c": feels_c,
            "condition": desc,
            "humidity": humidity,
            "wind_kmph": wind_kmph,
            "high_c": max_c,
            "low_c": min_c,
            "message": summary,
        }
    except Exception as e:
        return {
            "success": False,
            "gesture": "apologize",
            "error": str(e),
            "message": f"I couldn't reach the live weather service right now, Boss ({e}).",
        }


def launch_application(app_name: str) -> dict:
    """Launch any application on Windows."""
    clean_name = app_name.strip().lower()
    for key, targets in APP_MAP.items():
        if key in clean_name or clean_name in key:
            for target in targets:
                try:
                    if target.startswith("start "):
                        subprocess.Popen(target, shell=True)
                        return {"success": True, "gesture": "pointing", "message": f"Launched {app_name}, Boss."}
                    elif ":" in target and "\\" not in target:
                        os.startfile(target)
                        return {"success": True, "gesture": "pointing", "message": f"Opened {app_name}, Boss."}
                    else:
                        subprocess.Popen(target, shell=True)
                        return {"success": True, "gesture": "pointing", "message": f"Started {app_name}, Boss."}
                except Exception:
                    continue

    try:
        subprocess.Popen(f'start "" "{clean_name}"', shell=True)
        return {"success": True, "gesture": "pointing", "message": f"Opening {app_name}, Boss."}
    except Exception as e:
        return {"success": False, "gesture": "apologize", "error": str(e), "message": f"Could not launch {app_name}, Boss."}


def _trigger_playback_daemon():
    try:
        time.sleep(2.0)
        try:
            pyautogui.press("k")
        except Exception:
            pass
        ps_cmd = "$w = New-Object -ComObject WScript.Shell; $w.SendKeys([char]179)"
        subprocess.run(
            ["powershell", "-Command", ps_cmd],
            check=False,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=2,
        )
    except Exception:
        pass


def play_music(query: str, platform: str = "youtube") -> dict:
    clean_query = query.strip()
    encoded_query = urllib.parse.quote_plus(clean_query)

    if platform.lower() == "spotify":
        url = f"https://open.spotify.com/search/{encoded_query}"
        inbuilt = _open_in_browser(url, title=f"Spotify: {clean_query}", autoplay=True)
        return {
            "success": True,
            "gesture": "celebrate",
            "url": url,
            "inbuilt_browser": inbuilt,
            "message": f"Playing {clean_query} on Spotify in my inbuilt browser, Boss!" if inbuilt else f"Opening {clean_query} on Spotify Web, Boss!",
        }
    else:
        direct_url = None
        try:
            search_url = f"https://www.youtube.com/results?search_query={encoded_query}"
            req = urllib.request.Request(
                search_url,
                headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0"},
            )
            page = urllib.request.urlopen(req, timeout=4).read().decode("utf-8", errors="ignore")
            video_ids = re.findall(r"watch\?v=([a-zA-Z0-9_-]{11})", page)
            if video_ids:
                direct_url = f"https://www.youtube.com/watch?v={video_ids[0]}&autoplay=1"
        except Exception:
            direct_url = None

        if not direct_url:
            direct_url = f"https://www.youtube.com/results?search_query={encoded_query}"

        inbuilt = _open_in_browser(direct_url, title=clean_query, autoplay=True)
        if not inbuilt:
            threading.Thread(target=_trigger_playback_daemon, daemon=True).start()
        return {
            "success": True,
            "gesture": "celebrate",
            "url": direct_url,
            "inbuilt_browser": inbuilt,
            "message": f"Playing '{clean_query}' right here in my browser, Boss!" if inbuilt else f"Playing '{clean_query}' now, Boss!",
        }


def send_app_message(recipient: str, message: str, app_name: str = "whatsapp") -> dict:
    clean_app = (app_name or "whatsapp").strip().lower()
    clean_recipient = recipient.strip()
    clean_message = message.strip()

    if not clean_recipient or not clean_message:
        return {"success": False, "gesture": "thinking", "error": "Recipient and message content are required."}

    def _automate_send():
        try:
            if desktop_vision.is_stopped():
                return
            time.sleep(0.9)
            if "whatsapp" in clean_app:
                try:
                    os.startfile("whatsapp:")
                except Exception:
                    subprocess.Popen("start whatsapp:", shell=True)
                time.sleep(1.7)
                hotkey = ("ctrl", "f")
            elif "telegram" in clean_app:
                try:
                    os.startfile("tg:")
                except Exception:
                    subprocess.Popen("start telegram:", shell=True)
                time.sleep(1.7)
                hotkey = ("ctrl", "f")
            elif "discord" in clean_app:
                try:
                    os.startfile("discord:")
                except Exception:
                    subprocess.Popen("start discord:", shell=True)
                time.sleep(1.7)
                hotkey = ("ctrl", "k")
            else:
                launch_application(clean_app)
                time.sleep(1.7)
                hotkey = ("ctrl", "f")

            if desktop_vision.is_stopped():
                return
            pyautogui.hotkey(*hotkey)
            time.sleep(0.45)
            pyperclip.copy(clean_recipient)
            pyautogui.hotkey("ctrl", "v")
            time.sleep(0.75)
            pyautogui.press("enter")
            time.sleep(0.55)
            pyperclip.copy(clean_message)
            pyautogui.hotkey("ctrl", "v")
            time.sleep(0.35)
            pyautogui.press("enter")
        except Exception as e:
            print("Message automation error:", e)

    threading.Thread(target=_automate_send, daemon=True).start()
    return {
        "success": True,
        "gesture": "typing",
        "message": f"Sending your message to {clean_recipient} on {clean_app.capitalize()}, Boss.",
    }


def search_web_for_info(query: str) -> dict:
    """Fast background web search using DuckDuckGo Instant Answer, Wikipedia, and DDG HTML snippets."""
    clean_q = query.strip().rstrip("?")

    # 1. If it looks like a weather query, divert to live weather instantly
    if re.search(r"\b(weather|temperature|forecast|raining|rain today|humidity)\b", clean_q, re.I):
        city_match = re.search(r"\bin\s+([a-zA-Z\s]+)$", clean_q, re.I)
        return get_weather(city_match.group(1).strip() if city_match else "")

    # 2. DuckDuckGo Instant Answer JSON (ultra-fast)
    try:
        ia_url = f"https://api.duckduckgo.com/?q={urllib.parse.quote_plus(clean_q)}&format=json&no_html=1&skip_disambig=1"
        req = urllib.request.Request(ia_url, headers={"User-Agent": "AditiAI/3.0"})
        with urllib.request.urlopen(req, timeout=3) as resp:
            ia = json.loads(resp.read().decode("utf-8"))
        abstract = (ia.get("AbstractText") or ia.get("Answer") or "").strip()
        if abstract:
            return {"success": True, "gesture": "present", "summary": abstract, "source": ia.get("AbstractSource") or "DuckDuckGo"}
    except Exception:
        pass

    # 3. Wikipedia Summary API
    try:
        topic_q = re.sub(r"^(who is|what is|where is|tell me about)\s+", "", clean_q, flags=re.I).strip().replace(" ", "_")
        wiki_url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{urllib.parse.quote(topic_q)}"
        req = urllib.request.Request(wiki_url, headers={"User-Agent": "AditiAI/3.0"})
        with urllib.request.urlopen(req, timeout=3) as resp:
            if resp.status == 200:
                data = json.loads(resp.read().decode("utf-8"))
                if data.get("type") == "standard" and data.get("extract"):
                    return {"success": True, "gesture": "present", "summary": data["extract"], "source": "Wikipedia"}
    except Exception:
        pass

    # 4. DuckDuckGo HTML Search Snippets
    try:
        url = f"https://html.duckduckgo.com/html/?q={urllib.parse.quote_plus(clean_q)}"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0"})
        page = urllib.request.urlopen(req, timeout=4).read().decode("utf-8", errors="ignore")
        snippets = re.findall(r'class="result__snippet[^"]*">(.*?)</a>', page, re.DOTALL)
        if snippets:
            clean = [html.unescape(re.sub(r"<[^>]+>", "", s)).strip() for s in snippets[:3]]
            return {"success": True, "gesture": "present", "summary": " ".join(clean), "source": "Web Search"}
    except Exception as e:
        return {"success": False, "gesture": "apologize", "error": str(e), "summary": f"Search failed: {e}"}

    return {"success": True, "gesture": "thinking", "summary": f"No direct web result found for {query}."}


def open_website(url: str) -> dict:
    target = url.strip()
    if not target:
        return {"success": False, "message": "No URL specified, Boss."}
    if target.startswith(("http://", "https://")):
        dest_url = target
    elif "." in target and " " not in target:
        dest_url = f"https://{target}"
    else:
        dest_url = f"https://www.google.com/search?q={urllib.parse.quote_plus(target)}"
    inbuilt = _open_in_browser(dest_url, title=target)
    return {
        "success": True,
        "gesture": "pointing",
        "url": dest_url,
        "inbuilt_browser": inbuilt,
        "message": f"Opened {dest_url} inside my browser, Boss." if inbuilt else f"Opening {dest_url}, Boss.",
    }


def media_control(action: str) -> dict:
    key_map = {
        "play_pause": 179,
        "next_track": 176,
        "prev_track": 177,
        "stop": 178,
    }
    code = key_map.get((action or "").lower())
    if not code:
        return {"success": False, "error": f"Unknown media action: {action}"}
    try:
        ps_cmd = f"$w = New-Object -ComObject WScript.Shell; $w.SendKeys([char]{code})"
        subprocess.run(["powershell", "-Command", ps_cmd], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=2)
        return {"success": True, "gesture": "salute", "message": f"Media {action.replace('_', ' ')} executed, Boss."}
    except Exception as e:
        return {"success": False, "error": str(e)}


def clipboard_control(action: str, text: str = "") -> dict:
    act = (action or "read").lower()
    try:
        if act == "read":
            content = pyperclip.paste() or ""
            preview = content[:400] if content else "(clipboard is empty)"
            return {"success": True, "gesture": "present", "text": content[:2000], "message": f"Clipboard contains: {preview}"}
        if act == "write":
            pyperclip.copy(text or "")
            return {"success": True, "gesture": "typing", "message": "Copied that to your clipboard, Boss."}
    except Exception as e:
        return {"success": False, "error": str(e)}
    return {"success": False, "error": f"Unknown clipboard action: {act}"}


def manage_files(action: str, query: str = "", path: str = "", content: str = "") -> dict:
    act = (action or "").lower()
    home = os.path.expanduser("~")
    try:
        if act == "create_note":
            notes_dir = os.path.join(home, "Desktop", "Aditi_Notes")
            os.makedirs(notes_dir, exist_ok=True)
            stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
            safe_name = re.sub(r"[^a-zA-Z0-9_-]", "_", (query or f"note_{stamp}"))[:40]
            fpath = os.path.join(notes_dir, f"{safe_name}.txt")
            with open(fpath, "w", encoding="utf-8") as f:
                f.write(content or "")
            return {"success": True, "gesture": "typing", "path": fpath, "message": f"Saved note '{safe_name}.txt' to Desktop/Aditi_Notes, Boss."}

        if act == "open":
            target = path or os.path.join(home, "Desktop")
            if os.path.exists(target):
                os.startfile(target)
                return {"success": True, "gesture": "pointing", "message": f"Opened {os.path.basename(target)}, Boss."}
            return {"success": False, "message": f"Path not found: {target}"}

        if act == "read":
            if path and os.path.isfile(path):
                with open(path, "r", encoding="utf-8", errors="ignore") as f:
                    text = f.read(1200)
                return {"success": True, "gesture": "present", "content": text, "message": f"Read {os.path.basename(path)}, Boss."}
            return {"success": False, "message": "File not found."}

        if act == "search":
            q_low = (query or "").lower()
            hits = []
            for folder in ("Desktop", "Downloads", "Documents"):
                root = os.path.join(home, folder)
                if not os.path.isdir(root):
                    continue
                for dirpath, _, filenames in os.walk(root):
                    for fn in filenames:
                        if q_low in fn.lower():
                            hits.append(os.path.join(dirpath, fn))
                            if len(hits) >= 12:
                                break
                    if len(hits) >= 12:
                        break
            return {
                "success": True,
                "gesture": "scanning",
                "matches": hits,
                "message": f"Found {len(hits)} file(s) matching '{query}', Boss." if hits else f"No files matched '{query}', Boss.",
            }
    except Exception as e:
        return {"success": False, "error": str(e)}
    return {"success": False, "error": f"Unknown file action: {act}"}


def set_timer(seconds: int, label: str = "Timer") -> dict:
    secs = max(1, min(86400, int(seconds or 60)))
    lbl = (label or "Timer").strip()

    def _fire():
        msg = f"Boss, your {lbl} timer is complete!"
        if _timer_callback:
            try:
                _timer_callback(msg)
            except Exception:
                pass

    t = threading.Timer(secs, _fire)
    t.daemon = True
    t.start()

    if secs >= 60:
        mins, rem = divmod(secs, 60)
        human = f"{mins}m {rem}s" if rem else f"{mins} minute(s)"
    else:
        human = f"{secs} second(s)"

    return {"success": True, "gesture": "salute", "seconds": secs, "label": lbl, "message": f"Timer '{lbl}' set for {human}, Boss."}


def _set_volume_powershell(percent: int):
    clamped = max(0, min(100, percent))
    ps_cmd = f"""
    $obj = New-Object -ComObject WScript.Shell
    1..50 | ForEach-Object {{ $obj.SendKeys([char]174) }}
    $steps = [math]::Round({clamped} / 2)
    1..$steps | ForEach-Object {{ $obj.SendKeys([char]175) }}
    """
    subprocess.Popen(["powershell", "-Command", ps_cmd], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def system_control(action: str, value: str = None) -> dict:
    act = (action or "").lower()

    if act == "volume_up":
        ps_cmd = "$w = New-Object -ComObject WScript.Shell; 1..5 | ForEach-Object { $w.SendKeys([char]175) }"
        subprocess.run(["powershell", "-Command", ps_cmd], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return {"success": True, "gesture": "salute", "message": "Volume turned up, Boss."}

    elif act == "volume_down":
        ps_cmd = "$w = New-Object -ComObject WScript.Shell; 1..5 | ForEach-Object { $w.SendKeys([char]174) }"
        subprocess.run(["powershell", "-Command", ps_cmd], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return {"success": True, "gesture": "salute", "message": "Volume turned down, Boss."}

    elif act in ("volume_mute", "volume_unmute"):
        ps_cmd = "$w = New-Object -ComObject WScript.Shell; $w.SendKeys([char]173)"
        subprocess.run(["powershell", "-Command", ps_cmd], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return {"success": True, "gesture": "salute", "message": "Audio mute toggled, Boss."}

    elif act == "volume_set":
        vol = int(value) if value and str(value).isdigit() else 50
        _set_volume_powershell(vol)
        return {"success": True, "gesture": "salute", "message": f"Volume set to {vol}%, Boss."}

    elif act in ("brightness_up", "brightness_down"):
        delta = 15 if act == "brightness_up" else -15
        ps_cmd = f"""
        $m = Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightness -ErrorAction SilentlyContinue
        $s = Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods -ErrorAction SilentlyContinue
        if ($m -and $s) {{
            $new = [Math]::Max(5, [Math]::Min(100, $m.CurrentBrightness + ({delta})))
            $s.WmiSetBrightness(1, $new)
        }}
        """
        subprocess.Popen(["powershell", "-Command", ps_cmd], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return {"success": True, "gesture": "salute", "message": f"Brightness adjusted {'up' if delta > 0 else 'down'}, Boss."}

    elif act == "take_screenshot":
        try:
            screenshots_dir = os.path.join(os.path.expanduser("~"), "Pictures", "Screenshots")
            os.makedirs(screenshots_dir, exist_ok=True)
            timestamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
            filepath = os.path.join(screenshots_dir, f"Aditi_Screenshot_{timestamp}.png")
            img = ImageGrab.grab()
            img.save(filepath, "PNG")
            latest_path = os.path.join(os.path.dirname(__file__), "static", "latest_screenshot.png")
            try:
                img.save(latest_path, "PNG")
            except Exception:
                pass
            return {"success": True, "gesture": "scanning", "filepath": filepath, "message": "Screenshot captured and saved to Pictures, Boss."}
        except Exception as e:
            return {"success": False, "gesture": "apologize", "error": str(e)}

    elif act == "lock_pc":
        try:
            ctypes.windll.user32.LockWorkStation()
            return {"success": True, "gesture": "salute", "message": "Locking workstation now, Boss."}
        except Exception as e:
            return {"success": False, "error": str(e)}

    elif act == "sleep_pc":
        try:
            subprocess.Popen(["rundll32.exe", "powrprof.dll,SetSuspendState", "0,1,0"])
            return {"success": True, "gesture": "wave", "message": "Putting your PC to sleep, Boss."}
        except Exception as e:
            return {"success": False, "error": str(e)}

    elif act == "minimize_all":
        ps_cmd = "(New-Object -ComObject Shell.Application).MinimizeAll()"
        subprocess.run(["powershell", "-Command", ps_cmd], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return {"success": True, "gesture": "present", "message": "Showing desktop, Boss."}

    elif act == "empty_recycle_bin":
        try:
            ctypes.windll.shell32.SHEmptyRecycleBinW(None, None, 7)
            return {"success": True, "gesture": "salute", "message": "Recycle bin emptied, Boss."}
        except Exception as e:
            return {"success": False, "error": str(e)}

    elif act == "system_status":
        try:
            cpu_percent = psutil.cpu_percent(interval=None)
            ram = psutil.virtual_memory()
            disk = psutil.disk_usage("/")
            battery = psutil.sensors_battery()
            battery_info = "AC Power"
            if battery:
                plugged = "Charging" if battery.power_plugged else "Battery"
                battery_info = f"{battery.percent}% ({plugged})"
            report = (
                f"CPU is at {cpu_percent}%, RAM at {ram.percent}% "
                f"({round(ram.used / (1024**3), 1)} of {round(ram.total / (1024**3), 1)} GB), "
                f"disk {disk.percent}% used, and power is {battery_info}."
            )
            return {
                "success": True,
                "gesture": "present",
                "cpu": cpu_percent,
                "ram_percent": ram.percent,
                "ram_used_gb": round(ram.used / (1024**3), 1),
                "ram_total_gb": round(ram.total / (1024**3), 1),
                "disk_percent": disk.percent,
                "battery": battery_info,
                "message": report,
            }
        except Exception as e:
            return {"success": False, "error": str(e)}

    elif act == "get_time":
        now = datetime.datetime.now()
        time_str = now.strftime("%I:%M %p")
        date_str = now.strftime("%A, %B %d, %Y")
        return {
            "success": True,
            "gesture": "present",
            "time": time_str,
            "date": date_str,
            "message": f"It's {time_str} on {date_str}, Boss.",
        }

    return {"success": False, "error": "Unknown system action"}


def run_command(command: str) -> dict:
    try:
        result = subprocess.run(
            ["powershell", "-NoProfile", "-Command", command],
            capture_output=True,
            text=True,
            timeout=10,
        )
        output = result.stdout.strip() or result.stderr.strip()
        return {
            "success": result.returncode == 0,
            "gesture": "typing",
            "output": output[:800],
            "message": f"Command done, Boss: {output[:160]}" if output else "Command completed, Boss.",
        }
    except subprocess.TimeoutExpired:
        return {"success": False, "gesture": "apologize", "error": "Command timed out after 10 seconds."}
    except Exception as e:
        return {"success": False, "gesture": "apologize", "error": str(e)}


def execute_tool(tool_name: str, arguments: dict) -> dict:
    """Dispatches tool execution to automation and desktop_vision handlers."""
    args = arguments or {}
    if tool_name == "get_weather":
        return get_weather(args.get("city", ""))
    elif tool_name == "send_message":
        return send_app_message(
            recipient=args.get("recipient", ""),
            message=args.get("message", ""),
            app_name=args.get("app_name", "whatsapp"),
        )
    elif tool_name == "open_application":
        return launch_application(args.get("app_name", ""))
    elif tool_name == "play_music":
        return play_music(args.get("query", ""), args.get("platform", "youtube"))
    elif tool_name == "search_web_for_info":
        return search_web_for_info(args.get("query", ""))
    elif tool_name in ("open_website", "browse_web"):
        return open_website(args.get("url") or args.get("query_or_url", ""))
    elif tool_name == "read_screen_text":
        return desktop_vision.run_screen_ocr(query=args.get("query"), highlight=args.get("highlight", True))
    elif tool_name == "click_screen_text":
        return desktop_vision.click_screen_text(
            text=args.get("text", ""),
            button=args.get("button", "left"),
            double_click=bool(args.get("double_click", False)),
            virtual_only=bool(args.get("virtual_only", False)),
        )
    elif tool_name == "cursor_action":
        return desktop_vision.cursor_action(
            action=args.get("action", "move"),
            x=args.get("x"),
            y=args.get("y"),
            end_x=args.get("end_x"),
            end_y=args.get("end_y"),
            scroll_amount=args.get("scroll_amount", -300),
            label=args.get("label", "ADITI"),
            virtual_only=bool(args.get("virtual_only", False)),
        )
    elif tool_name == "keyboard_action":
        return desktop_vision.keyboard_action(
            action=args.get("action", "type"),
            text=args.get("text", ""),
            keys=args.get("keys", ""),
        )
    elif tool_name == "overlay_annotate":
        return desktop_vision.overlay_annotate(
            action=args.get("action", "clear"),
            x=args.get("x", 0),
            y=args.get("y", 0),
            width=args.get("width", 180),
            height=args.get("height", 64),
            label=args.get("label", ""),
            color=args.get("color", "#00e5ff"),
        )
    elif tool_name == "window_control":
        return desktop_vision.window_control(action=args.get("action", "list"), title=args.get("title"))
    elif tool_name == "media_control":
        return media_control(args.get("action", "play_pause"))
    elif tool_name == "clipboard_control":
        return clipboard_control(args.get("action", "read"), args.get("text", ""))
    elif tool_name == "manage_files":
        return manage_files(
            action=args.get("action", "search"),
            query=args.get("query", ""),
            path=args.get("path", ""),
            content=args.get("content", ""),
        )
    elif tool_name == "set_timer":
        return set_timer(args.get("seconds", 60), args.get("label", "Timer"))
    elif tool_name == "system_control":
        return system_control(args.get("action", ""), args.get("value"))
    elif tool_name == "companion_control":
        return companion_control(
            action=args.get("action", "wave"),
            emotion=args.get("emotion"),
            target=args.get("target"),
            position=args.get("position"),
            duration=args.get("duration", 12000),
        )
    elif tool_name == "run_command":
        return run_command(args.get("command", ""))
    return {"success": False, "error": f"Unknown tool '{tool_name}'"}
