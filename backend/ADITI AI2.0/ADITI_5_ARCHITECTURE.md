# ADITI 5.0 — Architecture & Compatibility Report

## 1. Existing System Reuse & Compatibility
- **Runtime**: Electron `^33.4.11` (`main.js` + `preload.js`) with FastAPI Python backend (`app.py`, port `8000`).
- **3D Rendering**: Three.js `0.188.0` + `@pixiv/three-vrm` `3.7.0` (100% vendored offline under `static/vendor/`).
- **Character Library**: Dynamically inspects all 15 VRM 1.0 models in `companion/assets/characters/` (plus future `.glb`, `.gltf`, `.fbx` drops) using lightweight GLB JSON-chunk header parsing (zero mesh loading into RAM until previewed/selected).
- **API Keys & Providers**: Reuses `.env` server-side (`GROQ_API_KEY`, optional `GROQ_API_KEY_2`, `OPENAI_API_KEY`, `OLLAMA_BASE_URL`, `ELEVENLABS_API_KEY`). Zero API keys are ever sent to Electron renderers, frontend JS, or logs.
- **Preserved Features**: Existing `Avatar`, `Core`, `Skydive`, `Romeo`, `VoiceEngine` (16 kHz PCM WAV hands-free), `Companion` settings/desktop pet, and inbuilt `<webview>` `Browser` tabs remain intact.

## 2. Modular ADITI 5.0 Architecture
### Backend (`virtual_life/`)
- `provider_manager.py` — **AIProviderManager**: independent provider profiles, token budgets, per-minute rate throttling, usage telemetry, and zero-cost `local_sim` fallback.
- `memory_engine.py` — **MemoryEngine**: 3 strictly isolated memory layers (`individual` private, `shared`, `session`), relevance ranking, retention pruning, summarization, and user deletion.
- `personality_emotion.py` — **PersonalityEngine** (17 traits), **EmotionState** (26 emotions + mixed primary/secondary states), **ConsentEngine** (12 body regions with friendly/neutral/protected tiers & violation escalation), and **RelationshipEngine** (8 gradual metrics + presets including `husband_wife`).
- `companion_brain.py` — **CompanionBrain**, **VirtualLifeCore**, **ConversationOrchestrator**, **FamilySimulationEngine**, **ActivityScheduler**, and **SafetyController** (strictly tool-free sandbox: zero OS/shell/file/external-message permissions).
- `routes.py` — FastAPI `/api/v5/*` REST API + `vl_event` WebSocket broadcasts.

### Frontend (`static/v5/`)
- `CompanionLibraryManager.js` — cached metadata fetch & lazy asset paths.
- `VoiceController.js` — per-companion ElevenLabs proxy or distinct gender/pitch/rate local Web Speech voices + lip-sync amplitude events.
- `DualVRMStage.js` — dual full-body 3D WebGL stage with collision avoidance, eye-contact/listening nods, 26-emotion blendshape mixing, contextual gestures, 12-region raycast body touch, step-back withdrawal physics, and auto-pause when hidden.
- `VirtualLifeStudio.js` — unified controller for **Studio (Mode B)**, **Family (Mode C)**, and **Library** (Personality & Consent Editors + 3D preview).
- `v5Styles.css` — matches the Obsidian Glass design system.

### Desktop Multi-Companion (`companion/main/`)
- `SecondaryCompanionWindow.js` — optional floating transparent Companion B window (`taskbar_left`) separate from Companion A (`taskbar_right`). Enabled via **Dual Desktop Pets** toggle in Family Mode; zero overhead when off.

## 3. Verification Note
- Live WebGL rendering, ElevenLabs network playback, Groq live multi-turn calls, and dual floating Windows overlays should be exercised on your Windows desktop via `Launch_Aditi_AI.bat`.
