"""
ADITI 5.4 — Unified Voice Settings Manager (Female & Male Voices)
Manages voice preferences and fallback order across:
- Free Unlimited Neural Voices (edge-tts: 11 Indian Female + 10 Indian Male + 4 Global/Multilingual Male)
- ElevenLabs HD (14 Indian Female + 8 Official Active Premade Male voices that work on Free & Paid tiers)
- Google Gemini TTS (Female & Male voice catalogs)
- Instant Local Browser speech synthesis
"""

import json
import os
import re
import threading
from typing import Any, Dict, List, Optional

DATA_DIR = os.getenv("ADITI_DATA_DIR") or os.path.join(os.path.dirname(__file__), "data")
VOICE_SETTINGS_FILE = os.path.join(DATA_DIR, "aditi_voice_settings.json")

VALID_ENGINES = ("free_indian", "elevenlabs", "google", "local")
VALID_GENDER_MODES = ("auto", "female", "male")

# Verified Free Indian Female Neural Voices (unlimited, no API key required)
FREE_INDIAN_FEMALE_VOICES: List[Dict[str, str]] = [
    {"id": "en-IN-NeerjaExpressiveNeural", "name": "Neerja Expressive (Indian English • Friendly & Warm)", "locale": "en-IN", "gender": "female"},
    {"id": "en-IN-NeerjaNeural", "name": "Neerja Classic (Indian English • Clear & Natural)", "locale": "en-IN", "gender": "female"},
    {"id": "hi-IN-SwaraNeural", "name": "Swara (Hindi & Hinglish • Sweet & Clear)", "locale": "hi-IN", "gender": "female"},
    {"id": "gu-IN-DhwaniNeural", "name": "Dhwani (Gujarati / Indian • Pleasant)", "locale": "gu-IN", "gender": "female"},
    {"id": "mr-IN-AarohiNeural", "name": "Aarohi (Marathi / Indian • Natural)", "locale": "mr-IN", "gender": "female"},
    {"id": "bn-IN-TanishaaNeural", "name": "Tanishaa (Bengali / Indian • Warm)", "locale": "bn-IN", "gender": "female"},
    {"id": "ta-IN-PallaviNeural", "name": "Pallavi (Tamil / Indian • Clear)", "locale": "ta-IN", "gender": "female"},
    {"id": "te-IN-ShrutiNeural", "name": "Shruti (Telugu / Indian • Friendly)", "locale": "te-IN", "gender": "female"},
    {"id": "kn-IN-SapnaNeural", "name": "Sapna (Kannada / Indian • Natural)", "locale": "kn-IN", "gender": "female"},
    {"id": "ml-IN-SobhanaNeural", "name": "Sobhana (Malayalam / Indian • Calm)", "locale": "ml-IN", "gender": "female"},
    {"id": "ur-IN-GulNeural", "name": "Gul (Urdu / Indian • Soft & Clear)", "locale": "ur-IN", "gender": "female"},
]

# Verified Free Unlimited Male Neural Voices (10 Indian regional + 4 ultra-natural global/multilingual)
FREE_MALE_VOICES: List[Dict[str, str]] = [
    {"id": "en-IN-PrabhatNeural", "name": "Prabhat (Indian English • Natural Male)", "locale": "en-IN", "gender": "male"},
    {"id": "hi-IN-MadhurNeural", "name": "Madhur (Hindi & Hinglish • Warm Male)", "locale": "hi-IN", "gender": "male"},
    {"id": "en-US-AndrewMultilingualNeural", "name": "Andrew Multilingual (Warm & Confident Male)", "locale": "en-US", "gender": "male"},
    {"id": "en-US-BrianMultilingualNeural", "name": "Brian Multilingual (Casual & Sincere Male)", "locale": "en-US", "gender": "male"},
    {"id": "en-GB-RyanNeural", "name": "Ryan (British English • Friendly Male)", "locale": "en-GB", "gender": "male"},
    {"id": "en-US-GuyNeural", "name": "Guy (US English • Expressive Male)", "locale": "en-US", "gender": "male"},
    {"id": "mr-IN-ManoharNeural", "name": "Manohar (Marathi / Indian • Natural Male)", "locale": "mr-IN", "gender": "male"},
    {"id": "gu-IN-NiranjanNeural", "name": "Niranjan (Gujarati / Indian • Clear Male)", "locale": "gu-IN", "gender": "male"},
    {"id": "bn-IN-BashkarNeural", "name": "Bashkar (Bengali / Indian • Calm Male)", "locale": "bn-IN", "gender": "male"},
    {"id": "ta-IN-ValluvarNeural", "name": "Valluvar (Tamil / Indian • Clear Male)", "locale": "ta-IN", "gender": "male"},
    {"id": "te-IN-MohanNeural", "name": "Mohan (Telugu / Indian • Natural Male)", "locale": "te-IN", "gender": "male"},
    {"id": "kn-IN-GaganNeural", "name": "Gagan (Kannada / Indian • Friendly Male)", "locale": "kn-IN", "gender": "male"},
    {"id": "ml-IN-MidhunNeural", "name": "Midhun (Malayalam / Indian • Calm Male)", "locale": "ml-IN", "gender": "male"},
    {"id": "ur-IN-SalmanNeural", "name": "Salman (Urdu / Indian • Soft Male)", "locale": "ur-IN", "gender": "male"},
]

VALID_INDIAN_VOICE_IDS = {v["id"] for v in FREE_INDIAN_FEMALE_VOICES}
VALID_MALE_VOICE_IDS = {v["id"] for v in FREE_MALE_VOICES}
VALID_ALL_FREE_VOICE_IDS = VALID_INDIAN_VOICE_IDS | VALID_MALE_VOICE_IDS

# Curated Indian / Hindi Female ElevenLabs Voices (requires paid ElevenLabs key for library voices)
ELEVENLABS_INDIAN_FEMALE_VOICES: List[Dict[str, str]] = [
    {"id": "Ms9OTvWb99V6DwRHZn6q", "name": "Monika Sogam — Deep & Clear (Hindi/Indian)", "gender": "female"},
    {"id": "RDWdsTU6N02BFftbIEAp", "name": "Tara — Conversational Cute (Hindi/Indian)", "gender": "female"},
    {"id": "9SsFrOutdZkCkU5hIoQm", "name": "Akshita — Sweet Conversational (Hindi/Indian)", "gender": "female"},
    {"id": "IaWqJvI9YWSfioAadRXU", "name": "Seva — Upbeat Pleasant (Indian English)", "gender": "female"},
    {"id": "YHjZfnIurmXKnFGPvxkT", "name": "Anvi — Sweet & Warm (Indian English)", "gender": "female"},
    {"id": "zHEuBgqahbTF2wdkNebt", "name": "Gitanjali Rao — Empathetic & Calm (Indian English)", "gender": "female"},
    {"id": "7wlfJf72PCt9FjPj0Beg", "name": "Nishi — Confident Storytelling (Indian English)", "gender": "female"},
    {"id": "sMIXcB9JhRoIt3HjtHoq", "name": "Anika — Formal & Clear (Hindi/Indian)", "gender": "female"},
    {"id": "o6qTxWUeRyzRYZyUNDVJ", "name": "Irina — Energetic & Pleasant (Hindi/Indian)", "gender": "female"},
    {"id": "ePwGt0LoQwCKff7XLwbt", "name": "Muskaan — Sweet Gujarati/Indian", "gender": "female"},
    {"id": "k2intd1ORm0YUH8etnXg", "name": "Zara — Gentle & Approachable (Hindi/Indian)", "gender": "female"},
    {"id": "RAPmAZHXSuTrzY9pjpR3", "name": "Zara — Pleasant Creator (Hindi/Indian)", "gender": "female"},
    {"id": "CNKl99QEbWm8RQ4D8GfC", "name": "Chutki — Playful Storyteller (Hindi/Indian)", "gender": "female"},
    {"id": "ZthnDvLLxYzM9qeFVSJe", "name": "Kahani — Deep & Calm (Hindi/Indian)", "gender": "female"},
]

# Official Active ElevenLabs Premade / Default Male Voices (work on both Free & Paid tiers!)
ELEVENLABS_MALE_VOICES: List[Dict[str, str]] = [
    {"id": "pNInz6obpgDQGcFmaJgB", "name": "Adam — Deep & Clear (Premade Male)", "gender": "male"},
    {"id": "nPczCjzI2devNBz1zQrb", "name": "Brian — Deep Resonant & Warm (Premade Male)", "gender": "male"},
    {"id": "onwK4e9ZLuTAKqWW03F9", "name": "Daniel — Steady & Authoritative (Premade Male)", "gender": "male"},
    {"id": "JBFqnCBsd6RMkjVDRZzb", "name": "George — Warm British Storyteller (Premade Male)", "gender": "male"},
    {"id": "TX3LPaxmHKxFdv7VOQHJ", "name": "Liam — Energetic Young Creator (Premade Male)", "gender": "male"},
    {"id": "IKne3meq5aSn9XLyUdCD", "name": "Charlie — Natural & Casual (Premade Male)", "gender": "male"},
    {"id": "N2lVS1w4EtoT3dr4eOWO", "name": "Callum — Intense & Crisp (Premade Male)", "gender": "male"},
    {"id": "pqHfZKP75CvOlQylNhV4", "name": "Bill — Trustworthy & Friendly (Premade Male)", "gender": "male"},
]

ELEVENLABS_MALE_FALLBACK_ID = "nPczCjzI2devNBz1zQrb"  # Brian (active premade)

# Google Gemini TTS voices
GOOGLE_FEMALE_VOICES: List[Dict[str, str]] = [
    {"id": "Kore", "name": "Kore (Firm & Warm Female)", "gender": "female"},
    {"id": "Aoede", "name": "Aoede (Breezy & Natural Female)", "gender": "female"},
    {"id": "Leda", "name": "Leda (Youthful & Clear Female)", "gender": "female"},
    {"id": "Zephyr", "name": "Zephyr (Bright & Friendly Female)", "gender": "female"},
]
GOOGLE_MALE_VOICES: List[Dict[str, str]] = [
    {"id": "Puck", "name": "Puck (Upbeat & Friendly Male)", "gender": "male"},
    {"id": "Charon", "name": "Charon (Calm & Deep Male)", "gender": "male"},
    {"id": "Fenrir", "name": "Fenrir (Excitable & Bold Male)", "gender": "male"},
    {"id": "Orus", "name": "Orus (Firm & Confident Male)", "gender": "male"},
]

DEFAULT_VOICE_SETTINGS: Dict[str, Any] = {
    "engine": "free_indian",         # free_indian | elevenlabs | google | local
    "autoFallback": True,
    "speed": 1.0,
    "language": "auto",              # auto | en | hi | ja | es | fr | de | ar | zh
    "voiceGenderMode": "auto",       # auto | female | male
    "indianVoice": "en-IN-NeerjaExpressiveNeural",
    "indianVoiceMale": "en-IN-PrabhatNeural",
    "elevenlabsVoiceId": "Ms9OTvWb99V6DwRHZn6q",
    "elevenlabsVoiceIdMale": "pNInz6obpgDQGcFmaJgB",
    "fallbackOrder": ["free_indian", "elevenlabs", "google", "local"],
}


def extract_elevenlabs_voice_id(raw: str) -> str:
    s = (raw or "").strip()
    if not s:
        return ""
    m = re.search(r"elevenlabs\.io/(?:app/)?voices?/([A-Za-z0-9_-]{10,40})", s)
    if m:
        return m.group(1)
    if re.fullmatch(r"[A-Za-z0-9_-]{10,40}", s):
        return s
    return ""


class VoiceSettingsManager:
    """Thread-safe persistent voice configuration across Free Unlimited, ElevenLabs & Google TTS."""

    def __init__(self, settings_file: str = VOICE_SETTINGS_FILE):
        self._lock = threading.Lock()
        self.settings_file = settings_file
        self.settings: Dict[str, Any] = dict(DEFAULT_VOICE_SETTINGS)
        self._load()

    def _load(self):
        changed = False
        try:
            if os.path.exists(self.settings_file):
                with open(self.settings_file, "r", encoding="utf-8") as f:
                    data = json.load(f)
                if isinstance(data, dict):
                    if data.get("engine") not in VALID_ENGINES:
                        data["engine"] = "free_indian"
                        changed = True
                    if data.get("voiceGenderMode") not in VALID_GENDER_MODES:
                        data["voiceGenderMode"] = "auto"
                        changed = True
                    if data.get("indianVoice") not in VALID_ALL_FREE_VOICE_IDS:
                        data["indianVoice"] = DEFAULT_VOICE_SETTINGS["indianVoice"]
                        changed = True
                    if data.get("indianVoiceMale") not in VALID_ALL_FREE_VOICE_IDS:
                        data["indianVoiceMale"] = DEFAULT_VOICE_SETTINGS["indianVoiceMale"]
                        changed = True
                    if not data.get("elevenlabsVoiceIdMale"):
                        data["elevenlabsVoiceIdMale"] = DEFAULT_VOICE_SETTINGS["elevenlabsVoiceIdMale"]
                        changed = True
                    clean_order = [
                        e for e in (data.get("fallbackOrder") or [])
                        if e in VALID_ENGINES
                    ]
                    for e in DEFAULT_VOICE_SETTINGS["fallbackOrder"]:
                        if e not in clean_order:
                            clean_order.append(e)
                    if clean_order != data.get("fallbackOrder"):
                        data["fallbackOrder"] = clean_order
                        changed = True
                    for legacy_key in (
                        "serverUrl", "voiceDesignFemale", "voiceDesignMale",
                        "refAudioFemale", "refTextFemale", "refAudioMale", "refTextMale",
                    ):
                        if legacy_key in data:
                            data.pop(legacy_key, None)
                            changed = True
                    self.settings.update(data)
        except Exception as e:
            print(f"[VoiceSettings] Load warning: {e}")
        if changed:
            self._save()

    def _save(self):
        try:
            os.makedirs(os.path.dirname(self.settings_file), exist_ok=True)
            with open(self.settings_file, "w", encoding="utf-8") as f:
                json.dump(self.settings, f, indent=2)
        except Exception as e:
            print(f"[VoiceSettings] Save warning: {e}")

    def resolve_gender(self, companion_gender: str = "female") -> str:
        mode = str(self.settings.get("voiceGenderMode") or "auto").lower().strip()
        if mode in ("male", "female"):
            return mode
        return "male" if str(companion_gender or "").lower().strip() == "male" else "female"

    def update_settings(self, patch: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            if "engine" in patch and patch["engine"] in VALID_ENGINES:
                self.settings["engine"] = patch["engine"]
            if "autoFallback" in patch:
                self.settings["autoFallback"] = bool(patch["autoFallback"])
            if "speed" in patch:
                try:
                    self.settings["speed"] = round(max(0.65, min(1.5, float(patch["speed"]))), 2)
                except Exception:
                    pass
            if "language" in patch and isinstance(patch["language"], str):
                self.settings["language"] = patch["language"].strip()[:12] or "auto"
            if "voiceGenderMode" in patch and str(patch["voiceGenderMode"]).lower().strip() in VALID_GENDER_MODES:
                self.settings["voiceGenderMode"] = str(patch["voiceGenderMode"]).lower().strip()
            if "indianVoice" in patch and isinstance(patch["indianVoice"], str):
                iv = patch["indianVoice"].strip()
                if iv in VALID_ALL_FREE_VOICE_IDS:
                    self.settings["indianVoice"] = iv
            if "indianVoiceMale" in patch and isinstance(patch["indianVoiceMale"], str):
                ivm = patch["indianVoiceMale"].strip()
                if ivm in VALID_ALL_FREE_VOICE_IDS:
                    self.settings["indianVoiceMale"] = ivm
            if "elevenlabsVoiceId" in patch and isinstance(patch["elevenlabsVoiceId"], str):
                vid = extract_elevenlabs_voice_id(patch["elevenlabsVoiceId"])
                if vid:
                    self.settings["elevenlabsVoiceId"] = vid
            if "elevenlabsVoiceIdMale" in patch and isinstance(patch["elevenlabsVoiceIdMale"], str):
                vidm = extract_elevenlabs_voice_id(patch["elevenlabsVoiceIdMale"])
                if vidm:
                    self.settings["elevenlabsVoiceIdMale"] = vidm
            self._save()
        return self.get_public_settings()

    def build_fallback_chain(self, requested: Optional[str] = None) -> List[str]:
        primary = (requested or self.settings.get("engine") or "free_indian").lower()
        if primary not in VALID_ENGINES:
            primary = "free_indian"
        if not self.settings.get("autoFallback", True):
            return [primary]
        chain = [primary]
        for eng in self.settings.get("fallbackOrder", ["free_indian", "elevenlabs", "google", "local"]):
            if eng in VALID_ENGINES and eng not in chain:
                chain.append(eng)
        if "local" not in chain:
            chain.append("local")
        return chain

    def get_public_settings(self) -> Dict[str, Any]:
        return {
            "engine": self.settings.get("engine", "free_indian"),
            "autoFallback": bool(self.settings.get("autoFallback", True)),
            "speed": self.settings.get("speed", 1.0),
            "language": self.settings.get("language", "auto"),
            "voiceGenderMode": self.settings.get("voiceGenderMode", "auto"),
            "indianVoice": self.settings.get("indianVoice", "en-IN-NeerjaExpressiveNeural"),
            "indianVoiceMale": self.settings.get("indianVoiceMale", "en-IN-PrabhatNeural"),
            "elevenlabsVoiceId": self.settings.get("elevenlabsVoiceId", "Ms9OTvWb99V6DwRHZn6q"),
            "elevenlabsVoiceIdMale": self.settings.get("elevenlabsVoiceIdMale", "pNInz6obpgDQGcFmaJgB"),
            "fallbackOrder": list(self.settings.get("fallbackOrder", ["free_indian", "elevenlabs", "google", "local"])),
            "compatibleAIProviders": ["Google Gemini", "Groq", "OpenAI Compatible", "Offline Local Sim"],
        }
