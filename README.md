# MatrixHub v1.2.0 — PC Stability Matrix Web UI Linkage (PC & Mobile Easy-View Mode)

Web UI linkage connecting your local PC **Stability Matrix** (**ComfyUI** & **WebUI Forge / Automatic1111**) to an easy-to-watch, responsive dark-mode web interface usable from both PC browsers and mobile phones. Completely standalone—requires only Node.js (v20+) and Stability Matrix (no extra Python setup required).

## Key Features
- **PC & Mobile Easy-Watch Responsive UI**: Clean dark workspace designed for comfortable viewing and one-handed mobile control—desktop split-pane Studio (`30% controls / 70% prompt & live queue`), mobile stacked `Workspace / Tasks` Studio with bottom navigation and sticky `Generate` bar, portrait model cover cards, and fast masonry output gallery.
- **Easy-Watch Gallery (up to 30,000 images)**:
  - 1 / 2 / 3-column density switcher, instant search across prompts/checkpoints/seeds/filenames, and 5 sort modes (`Newest`, `Oldest`, `Largest File`, `Name A–Z`, `Shuffle`).
  - Multi-select batch **Favorite** and **Delete**, fast WebP thumbnail cache, **Clean View** fullscreen pure-artwork mode, double-tap zoom, swipe navigation, and **4s Auto-Slideshow**.
- **Multi-Platform Model Browser (aligned with Stability Matrix)**:
  - **CivitAI** — Browse, filter, pick versions, and stream weights directly into Stability Matrix `Models/`.
  - **CivArchive** — Multi-platform search with a **Platform** selector (`All`, `TensorArt`, `CivitAI`, `SeaArt`, `PixAI`, `Shakker`, `Yodayo`, `Moescape`, `HuggingFace`, `ModelScope`, `Civision`, `Tungsten`), `Deleted`/`Available` status filter, URL lookup, and **Mirrors** downloader.
  - **Hugging Face Hub** — Search safetensors/LoRA/UNET/VAE/Text Encoder repositories (including Anima, Flux, Qwen, Illustrious), inspect repo weights, override destination folders (`TextEncoders`, `DiffusionModels`, etc.), and support optional HF Token for gated models.
  - **OpenModelDB** — Filter upscalers by scale (`4x`/`2x`/`1x`/`8x`) and architecture, downloading directly into `Models/ESRGAN/`.
  - **Direct URL Importer** — Paste any direct `.safetensors` / `.pth` URL (automatically converts Hugging Face `/blob/` links to `/resolve/`).
  - Streams to `.part` with live WebSocket progress, atomically renames on completion, saves `.cm-info.json` + preview sidecars, and auto-refreshes local model lists.
- **Local LLM / Dynamic Prompt Revise Machine**:
  - Auto-detects local **Ollama** (`:11434`) or **LM Studio** (`:1234`), with a built-in dynamic **85k Danbooru/e621 tag engine** fallback.
  - Architecture-aware tuning (Illustrious / Pony / Anima / SDXL), preserves LoRA trigger words, supports Chinese-to-English translation, deduplication, and creative variations.
- **Mobile Studio Ergonomics**:
  - Explicit **Seed Lock / Unlock**, per-LoRA **enable / pause** toggles, auto-growing prompt boxes, **Full-Screen Prompt Editor** with removable tag chips, Negative Prompt 85k tag autocomplete, and touch `−`/`+` parameter steppers.
- **Zero Duplicate Models & Auto-Detection**: Directly scans Stability Matrix's shared `Data/Models/` folder (`StableDiffusion`, `DiffusionModels`, `Lora`, `VAE`, `ControlNet`, `Embeddings`, `ESRGAN`), watching for newly added files in real time.
- **Unified ComfyUI + WebUI Forge / A1111 Engine**:
  - **ComfyUI (`:8188`)**: Dynamic API graph compiler for Txt2Img, Img2Img, UNET/Anima (`UNETLoader` + `CLIPLoader` + `VAELoader`), multi-LoRA chaining, Clip Skip, ControlNet, Hires.fix, plus **Custom ComfyUI Workflow JSON** runner with live WebSocket step previews.
  - **WebUI Forge / A1111 (`:7860`)**: Full REST integration (`/sdapi/v1/txt2img`, `/img2img`, Hires.fix, ADetailer, ControlNet) with live progress previews (enable `--api` in Stability Matrix package launch options).
  - **Built-in Demo Mode**: Test the entire app immediately even before launching a GPU backend.
- **QR Code + 6-Digit PIN Phone Pairing**: Connects instantly over home Wi-Fi LAN, installable as a fullscreen Android PWA (*Add to Home screen*), and works outside home via **Tailscale** or **Cloudflare Tunnel**.
- **PNG Metadata & One-Tap Remix**: Reads embedded A1111 `parameters` and ComfyUI `prompt` PNG chunks from local outputs so you can **Remix** or **Send to Img2Img** with one tap.
- **Bilingual UI**: Instant **English / 繁體中文** toggle.

## Quick Start (Windows)
1. Double-click **`start-matrixhub.bat`** (or run `npm install && npm run build && npm start`).
2. Open **`http://127.0.0.1:3188`** on your PC, or scan the terminal QR code with your Android phone camera.
3. In **Settings**, confirm your Stability Matrix `Data/` folder path (auto-detected on common paths), make sure **ComfyUI** or **WebUI Forge (`--api`)** is running in Stability Matrix, and optionally add a **Civitai API Key**, **Hugging Face Token**, or local **Ollama / LM Studio** endpoint.

## Sharing with Other Stability Matrix Users
You can share this project via **GitHub** or a **ZIP file**—just make sure **not** to include your personal `matrixhub.config.json`, `.matrixhub-data/`, or `node_modules/` (already ignored in `.gitignore`). Recipients only need **Node.js LTS** installed, then double-click `start-matrixhub.bat` to auto-install, build, auto-detect their Stability Matrix `Data/` folder, open the browser, and display their own QR pairing code.
