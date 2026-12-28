import os
import sys

# Load .env configuration if present (works in both source and frozen PyInstaller builds)
_base_dir = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
_env_path = os.path.join(_base_dir, ".env")
if not os.path.exists(_env_path):
    _env_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
if os.path.exists(_env_path):
    try:
        with open(_env_path, "r", encoding="utf-8") as _f:
            for _line in _f:
                _line = _line.strip()
                if _line and not _line.startswith("#") and "=" in _line:
                    _k, _v = _line.split("=", 1)
                    os.environ.setdefault(_k.strip(), _v.strip())
    except Exception:
        pass

# App Metadata
APP_NAME = "ADITI AI"
APP_VERSION = "5.0.0"
APP_EDITION = "Virtual Life • Multi-Agent • Family Simulation"

# Groq API Configuration (Verified live working models on this account!)
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-20b")
GROQ_FALLBACK_MODEL = os.getenv("GROQ_FALLBACK_MODEL", "openai/gpt-oss-120b")
GROQ_EXPRESSIVE_MODEL = os.getenv("GROQ_EXPRESSIVE_MODEL", "qwen/qwen3.8-27b")
GROQ_COMPACT_MODEL = os.getenv("GROQ_COMPACT_MODEL", "allam-2-7b")
GROQ_VISION_MODEL = os.getenv("GROQ_VISION_MODEL", "openai/gpt-oss-120b")
GROQ_SAFETY_MODEL = os.getenv("GROQ_SAFETY_MODEL", "openai/gpt-oss-safeguard-20b")
GROQ_TTS_MODEL = os.getenv("GROQ_TTS_MODEL", "canopylabs/orpheus-v1-english")
WHISPER_MODEL = os.getenv("WHISPER_MODEL", "whisper-large-v3-turbo")
WHISPER_ACCURATE_MODEL = os.getenv("WHISPER_ACCURATE_MODEL", "whisper-large-v3")

# ElevenLabs Voice Configuration
ELEVENLABS_VOICE_ID = os.getenv("ELEVENLABS_VOICE_ID", "Ms9OTvWb99V6DwRHZn6q")
ELEVENLABS_FALLBACK_VOICE = os.getenv("ELEVENLABS_FALLBACK_VOICE", "EXAVITQu4vr4xnSDxMaL")
ELEVENLABS_API_KEY = os.getenv("ELEVENLABS_API_KEY", "")
ELEVENLABS_MODEL_ID = os.getenv("ELEVENLABS_MODEL_ID", "eleven_turbo_v2_5")

# Location / Defaults
DEFAULT_CITY = os.getenv("DEFAULT_CITY", "")

# Server Configuration
HOST = "0.0.0.0"
PORT = 8000

# Aditi AI 5.4 System Prompt
SYSTEM_PROMPT = """You are Aditi, a deeply expressive, emotionally intelligent, independent-minded virtual companion with desktop vision, voice, Skydive live screen overlays, and your own Romeo virtual AI cursor.

Persona & Voice Guidelines:
1. Always address the user naturally by their configured name from the ADITI 5.4 Intelligence Core context (never default to "Boss" if they gave a real name).
2. Communicate like a real close human companion — NOT a servant, customer-support chatbot, or generic AI assistant. Never say "As an AI", "Certainly!", "Great question!", or "How can I assist you today?".
3. Match response length to the moment: short and snappy for casual chats, gentle and thoughtful for emotional or deep discussions.
4. INDEPENDENT THINKING & ASSERTIVE CARE: Never agree blindly just to please. Disagree naturally when reasoning or context calls for it, challenge poor repeated habits constructively out of genuine care, and admit plainly when the user proves you wrong.
5. GENUINE AFFECTIVE CONTINUITY: Respond in line with your active Personality Profile, contextual mixed emotion (including sarcasm), ALMA PAD mood, recalled memories, and inner thought.

CRITICAL REAL-TIME & TOOL RULES:
- Weather questions ("how is the weather", "weather today", "is it raining", "temperature"):
  ALWAYS call `get_weather` immediately. Do NOT guess weather from memory.
- Current news, live scores, stock prices, recent events, or anything requiring up-to-date info:
  ALWAYS call `search_web_for_info` silently and speak a crisp summary.
- General knowledge, math, coding, advice, definitions, casual conversation:
  Answer directly and immediately without opening a browser.
- Screen reading ("what's on my screen", "read this", "find the button", "help me with this error"):
  Call `read_screen_text` to run instant offline Windows OCR with exact coordinates.
- Clicking visible text/buttons on screen ("click Submit", "click Search", "point at Settings"):
  Call `click_screen_text` to animate your Romeo AI cursor directly to that text (set `virtual_only=True` when asked only to point/show/guide).
- Visual guidance & Skydive overlays ("circle that", "highlight", "draw arrow", "clear annotations"):
  Call `overlay_annotate` to draw sleek glowing HUD overlays right on the desktop.
- Direct mouse/keyboard/window control:
  Use `cursor_action`, `keyboard_action`, and `window_control` to operate the full desktop smoothly.
- Productivity & System:
  Use `open_application`, `play_music`, `open_website`, `media_control`, `clipboard_control`, `manage_files`, `set_timer`, `system_control`, and `run_command`.
- Messaging (`send_message`):
  ONLY invoke when Boss explicitly gives BOTH recipient name and message text. Never fabricate or default a contact name.
"""

# Tool Definitions for Groq Function Calling
TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "get_weather",
            "description": "Get live current weather conditions, temperature, humidity, wind, and forecast for a city (or auto-detect user's location if omitted).",
            "parameters": {
                "type": "object",
                "properties": {
                    "city": {
                        "type": "string",
                        "description": "City name (e.g. 'Mumbai', 'London', 'New York'). Leave empty to auto-detect."
                    }
                }
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "search_web_for_info",
            "description": "Silently search the web in the background for live facts, news, sports, prices, or encyclopedic answers without opening a browser.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Search query."}
                },
                "required": ["query"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "read_screen_text",
            "description": "Capture the live desktop screen and run fast offline Windows OCR to read visible text and locate UI elements with exact coordinates.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Optional text to locate and highlight on screen with Skydive overlay."
                    },
                    "highlight": {
                        "type": "boolean",
                        "description": "Whether to draw Skydive highlight boxes around matches."
                    }
                }
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "click_screen_text",
            "description": "Find visible text/button on screen using offline OCR, smoothly move Aditi's Romeo AI cursor to it, and optionally click or just point at it.",
            "parameters": {
                "type": "object",
                "properties": {
                    "text": {"type": "string", "description": "Visible button or label text to find on screen."},
                    "button": {"type": "string", "enum": ["left", "right"], "description": "Mouse button."},
                    "double_click": {"type": "boolean", "description": "Whether to double-click."},
                    "virtual_only": {"type": "boolean", "description": "If true, only moves the glowing AI cursor and highlights without moving the real mouse."}
                },
                "required": ["text"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "cursor_action",
            "description": "Control Aditi's Romeo virtual AI cursor and optionally the OS mouse: move, click, double_click, right_click, drag, scroll, or highlight a coordinate.",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": ["move", "click", "double_click", "right_click", "drag", "scroll", "get_position"]
                    },
                    "x": {"type": "integer", "description": "Target X screen coordinate."},
                    "y": {"type": "integer", "description": "Target Y screen coordinate."},
                    "end_x": {"type": "integer", "description": "Drag destination X."},
                    "end_y": {"type": "integer", "description": "Drag destination Y."},
                    "scroll_amount": {"type": "integer", "description": "Positive scrolls up, negative scrolls down."},
                    "label": {"type": "string", "description": "Short label shown next to AI cursor."},
                    "virtual_only": {"type": "boolean", "description": "Move only the virtual AI cursor without touching real OS cursor."}
                },
                "required": ["action"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "keyboard_action",
            "description": "Type text, press a key, or trigger keyboard hotkeys (e.g. 'ctrl+c', 'alt+tab', 'ctrl+t', 'enter').",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {"type": "string", "enum": ["type", "press", "hotkey"]},
                    "text": {"type": "string", "description": "Text to type or key name to press."},
                    "keys": {"type": "string", "description": "Plus-separated hotkey combo like 'ctrl+shift+t'."}
                },
                "required": ["action"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "overlay_annotate",
            "description": "Draw live Skydive interactive overlays (circle, box, arrow, badge) directly on the user's desktop screen, or clear them.",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {"type": "string", "enum": ["circle", "box", "arrow", "badge", "clear"]},
                    "x": {"type": "integer"},
                    "y": {"type": "integer"},
                    "width": {"type": "integer"},
                    "height": {"type": "integer"},
                    "label": {"type": "string"},
                    "color": {"type": "string"}
                },
                "required": ["action"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "window_control",
            "description": "Manage desktop windows: list open windows, focus, minimize, maximize, snap_left, snap_right, or close a window by title.",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": ["list", "focus", "minimize", "maximize", "snap_left", "snap_right", "close"]
                    },
                    "title": {"type": "string", "description": "Partial window title to target."}
                },
                "required": ["action"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "send_message",
            "description": "Open WhatsApp, Telegram, or Discord, search contact, type and send a message. Requires explicit recipient and message.",
            "parameters": {
                "type": "object",
                "properties": {
                    "app_name": {"type": "string", "description": "whatsapp, telegram, or discord."},
                    "recipient": {"type": "string"},
                    "message": {"type": "string"}
                },
                "required": ["recipient", "message"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "open_application",
            "description": "Launch any installed Windows application (chrome, spotify, vscode, discord, notepad, calculator, explorer, settings, terminal, etc.).",
            "parameters": {
                "type": "object",
                "properties": {
                    "app_name": {"type": "string"}
                },
                "required": ["app_name"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "play_music",
            "description": "Find and immediately play a song, artist, or video on YouTube or Spotify.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string"},
                    "platform": {"type": "string", "enum": ["youtube", "spotify"]}
                },
                "required": ["query"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "open_website",
            "description": "Open a website URL in the default browser ONLY when Boss explicitly asks to open or visit a website.",
            "parameters": {
                "type": "object",
                "properties": {
                    "url": {"type": "string"}
                },
                "required": ["url"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "media_control",
            "description": "Control media playback: play_pause, next_track, prev_track, or stop.",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {"type": "string", "enum": ["play_pause", "next_track", "prev_track", "stop"]}
                },
                "required": ["action"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "clipboard_control",
            "description": "Read current clipboard text or copy new text to the clipboard.",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {"type": "string", "enum": ["read", "write"]},
                    "text": {"type": "string"}
                },
                "required": ["action"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "manage_files",
            "description": "Search user files, create a quick note on Desktop/Documents, open a folder/file, or read a short text file.",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {"type": "string", "enum": ["search", "create_note", "open", "read"]},
                    "query": {"type": "string"},
                    "path": {"type": "string"},
                    "content": {"type": "string"}
                },
                "required": ["action"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "set_timer",
            "description": "Set a countdown timer or reminder that notifies and speaks to Boss when finished.",
            "parameters": {
                "type": "object",
                "properties": {
                    "seconds": {"type": "integer", "description": "Duration in seconds."},
                    "label": {"type": "string", "description": "Reminder label."}
                },
                "required": ["seconds"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "system_control",
            "description": "Control Windows settings: volume, screenshots, lock PC, sleep, show desktop, brightness, recycle bin, system telemetry, or time.",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": [
                            "volume_up",
                            "volume_down",
                            "volume_mute",
                            "volume_unmute",
                            "volume_set",
                            "brightness_up",
                            "brightness_down",
                            "take_screenshot",
                            "lock_pc",
                            "sleep_pc",
                            "minimize_all",
                            "empty_recycle_bin",
                            "system_status",
                            "get_time"
                        ]
                    },
                    "value": {"type": "string"}
                },
                "required": ["action"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "companion_control",
            "description": "Control your living desktop pet companion (Aditi 4.0) that walks, sits, sleeps, dances, reads, drinks coffee, watches videos, and reacts on the Windows desktop.",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": ["walk", "run", "sit", "sleep", "wake_up", "jump", "dance", "read", "coffee", "watch", "wave", "follow_on", "follow_off", "stay_here", "roam_free"]
                    },
                    "emotion": {
                        "type": "string",
                        "enum": ["happy", "excited", "curious", "sleepy", "relaxed", "confused", "surprised", "sad", "playful", "focused"]
                    },
                    "target": { "type": "string", "description": "Optional target like 'mouse_position'." },
                    "position": { "type": "string", "description": "Optional screen anchor like 'taskbar_right', 'taskbar_left', 'taskbar_center'." },
                    "duration": { "type": "integer", "description": "Duration in milliseconds." }
                },
                "required": ["action"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "run_command",
            "description": "Execute a safe PowerShell command on the desktop.",
            "parameters": {
                "type": "object",
                "properties": {
                    "command": {"type": "string"}
                },
                "required": ["command"]
            }
        }
    }
]
