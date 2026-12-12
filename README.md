# 🌆 Hack City: AI-Powered NPC System

> **A neon Vice City-inspired interactive AI NPC simulation powered by Gemini 2.5 Flash — featuring live world state, persistent character memories, voice I/O, and heist investigation.**

Built for the hackathon to showcase how generative AI can transform static game characters into living, reactive citizens with memory, agency, and real-time voice interaction.

---

## 🎯 The Problem
Traditional game NPCs rely on rigid, pre-written dialogue trees. They forget what you did five minutes ago, ignore changes in the world around them, and break immersion the moment you go off-script.

## 💡 Our Solution
**Hack City** puts **Gemini 2.5 Flash** at the heart of a neon-lit 3D city. Every NPC is an autonomous agent backed by:
- **Persistent Character Memories** — NPCs remember past conversations, player actions, and evolving relationships.
- **Live World State** — Real-time WebSocket synchronization keeps characters aware of city events, time, and investigation progress.
- **Voice I/O** — Speak directly to NPCs using your microphone and hear dynamic responses.
- **Heist Investigation** — Interrogate suspects, uncover clues, and piece together the heist in an open-ended narrative.

---

## ✨ Key Features

- 🤖 **Gemini 2.5 Flash Powered**: Server-side `@google/genai` integration for fast, context-aware NPC reasoning and dialogue.
- 🧠 **Persistent Memory System**: Characters retain context across interactions, adapting their trust, tone, and hints based on your history.
- 🌐 **Real-Time World State**: Express + WebSocket (`ws`) backend broadcasts live state updates between the city and clients.
- 🎙️ **Voice Input & Audio**: Built-in microphone support for natural, hands-free interrogation and roleplay.
- 🏙️ **3D Neon Vice City**: Interactive 3D environment built with **Three.js**, **React 19**, **Tailwind CSS**, and **Motion**.
- 🔍 **Heist Investigation Loop**: Gather intel, cross-reference alibis, and solve the mystery without scripted rails.

---

## 3D Graphics & Performance

- Original low-poly Sculta-Pipe sculpts for car bodywork, tapered cabins, clothing, boots and architecture, baked into reusable Three.js geometry. No extra runtime modeling dependency.
- Tileable asphalt, pavement, timber and water materials, instanced lane markings/crosswalks, wet-weather shading and neon light falloff.
- Distinct 3D building architecture, recessed windows, roof crowns, industrial roller doors and tailored storefronts; sculpted vehicle and character details.
- Detailed feather-leaf palms, flowering roadside shrubs, tree wells and slatted benches. Landscape instances are spatially batched, with deterministic road- and spawn-safe placement.
- Adaptive render resolution, player-centred shadow coverage on GPU devices, throttled shadow and radar updates, and disposal of scene resources.

- Smooth movement-aware chase and aerial cameras on foot and in vehicles, including reverse tracking, manual orbit and building occlusion protection.
- Shared collision world with solid scenery hitboxes, rotated car chassis, substep movement, safe car entry/exit, traffic yielding and collision-aware pedestrian pathfinding.

See [offline mesh authoring](tools/sculta/README.md) to regenerate these original assets. Run `node --import tsx tools/tests/landscaping.mjs` to check landscape placement and geometry. Run `node --import tsx tools/tests/collision.mjs` for scenery, vehicle, traffic, and pedestrian collision regressions. Run `node --import tsx tools/tests/camera.mjs` to check auto-follow, manual orbit, movement stability, driving and occlusion.

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite, Three.js, Tailwind CSS v4, Motion, Lucide React |
| **Backend** | Node.js, Express, WebSockets (`ws`), `tsx` |
| **AI** | Google Gemini 2.5 Flash (`@google/genai`) |

---

## 📁 Project Structure

```text
Hack-City/
├── server.ts           # Express + WebSocket server & Gemini API orchestration
├── index.html          # App entry HTML
├── metadata.json       # App metadata & permissions (microphone, server-side Gemini)
├── .env.example        # Environment variable template
└── src/
    ├── App.tsx         # Main application shell & UI
    ├── game/           # 3D world, NPCs, and game loop logic
    ├── components/     # UI panels, HUD, and dialogue interfaces
    ├── hooks/          # Custom React hooks (voice, WebSocket, state)
    ├── data/           # City lore, NPC profiles, and heist clues
    ├── types/          # TypeScript definitions
    └── utils/          # Helper utilities
```

---

## 🚀 Quick Start

### 1. Clone the repository
```bash
git clone https://github.com/1227akash/Hack-City.git
cd Hack-City
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and add your Gemini API key:
```bash
cp .env.example .env
```
```env
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
APP_URL="http://localhost:3000"
```

### 3. Install dependencies & run
```bash
npm install
npm run dev
```
*(Or using Bun: `bun install && bun run dev`)*

### 4. Build for production
```bash
npm run build
npm start
```

---

## 📜 Scripts

- `npm run dev` — Start the development server (`tsx server.ts`)
- `npm run build` — Build the Vite frontend
- `npm start` — Run the production server (`node server.ts`)
- `npm run lint` — Type-check with TypeScript (`tsc --noEmit`)

---

## 👥 Contributors

- **Akash** ([@1227akash](https://github.com/1227akash))
- **Krishna** ([@Krishna1998](https://github.com/Krishna1998))
