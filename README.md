# MatrixHub v1.0 — PC Stability Matrix Web UI Linkage (PC & Mobile Easy-View Mode)

Web UI linkage connecting your local PC **Stability Matrix** (**ComfyUI** & **WebUI Forge / Automatic1111**) to an easy-to-watch, responsive dark-mode web interface usable from both PC browsers and mobile phones. Completely standalone—requires only Node.js (v20+) and Stability Matrix (no Antigravity needed).

## Key Features
- **PC & Mobile Easy-Watch Responsive UI**: Clean dark workspace designed for comfortable viewing and one-handed mobile control—desktop split-pane Studio (`30% controls / 70% prompt & live queue`), mobile stacked `Workspace / Tasks` Studio with bottom navigation and sticky `Generate` bar, portrait model cover cards, and fast masonry output gallery.
- **Zero Duplicate Models**: Directly scans Stability Matrix's shared `Data/Models/` folder (`StableDiffusion`, `Lora`, `VAE`, `ControlNet`, `Embeddings`, `ESRGAN`), reading `.cm-info.json` / `.civitai.info` tags, trigger words, base models, and `.preview.*` thumbnails.
- **Unified ComfyUI + WebUI Forge / A1111 Engine**:
  - **ComfyUI (`:8188`)**: Dynamic API graph compiler for Txt2Img, Img2Img, multi-LoRA chaining, Clip Skip, ControlNet, Hires.fix, plus **Custom ComfyUI Workflow JSON** runner with auto-extracted mobile forms and live WebSocket step previews.
  - **WebUI Forge / A1111 (`:7860`)**: Full REST integration (`/sdapi/v1/txt2img`, `/img2img`, Hires.fix, ADetailer, ControlNet) with live progress previews (enable `--api` in Stability Matrix package launch options).
  - **Built-in Demo Mode**: Test the entire app immediately even before launching a GPU backend.
- **QR Code + 6-Digit PIN Phone Pairing**: Connects instantly over home Wi-Fi LAN, installable as a fullscreen Android PWA (*Add to Home screen*), and works outside home via **Tailscale** or **Cloudflare Tunnel**.
- **PNG Metadata & One-Tap Remix**: Reads embedded A1111 `parameters` and ComfyUI `prompt` PNG chunks from local outputs so you can **Remix** or **Send to Img2Img** with one tap.
- **Bilingual UI**: Instant **English / 繁體中文** toggle.

## Quick Start (Windows)
1. Double-click **`start-matrixhub.bat`** (or run `npm install && npm run build && npm start`).
2. Open **`http://127.0.0.1:3188`** on your PC, or scan the terminal QR code with your Android phone camera.
3. In **Settings**, confirm your Stability Matrix `Data/` folder path (auto-detected on common paths) and make sure **ComfyUI** or **WebUI Forge (`--api`)** is running in Stability Matrix.

## Sharing with Other Stability Matrix Users
You can share this project via **GitHub** or a **ZIP file**—just make sure **not** to include your personal `matrixhub.config.json`, `.matrixhub-data/`, or `node_modules/` (already ignored in `.gitignore`). Recipients only need **Node.js LTS** installed, then double-click `start-matrixhub.bat` to auto-install, build, auto-detect their Stability Matrix `Data/` folder, open the browser, and display their own QR pairing code.
