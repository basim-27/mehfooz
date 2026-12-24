# Mehfooz — Public Safety & Emergency Response

Mehfooz is a local-first public safety and emergency response web application designed for high-stress situations: unreliable internet, covert duress, delayed response, and duplicate hazard reporting.

## Quick Setup

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. All profiles, incidents, GPS pings, and audit logs persist in `localStorage` and sync live across tabs using `BroadcastChannel`.

### Optional Environment Variables (`.env.example`)
- `GEMINI_API_KEY`: Enables live server-side structured JSON Dispatch Brief generation via `/api/dispatch-brief` (`@google/genai`, `gemini-2.5-flash`). When omitted, the console transparently uses a deterministic local dispatch template.
- `VITE_GOOGLE_MAPS_API_KEY`: Optional browser-scoped key for Google Maps. When omitted, Mehfooz uses Leaflet + OpenStreetMap (CARTO Dark Matter matte tiles).

### Unit Tests

```bash
npx --yes tsx --test src/lib/geo.test.ts
npx --yes tsx --test src/lib/stateMachine.test.ts
npx --yes tsx --test src/lib/offlineQueue.test.ts
```

## Default PINs (SHA-256 Hashed)
- **Cancel PIN:** `1234` (stops GPS tracking, marks incident `RESOLVED`, exits decoy calculator)
- **Duress PIN:** `9999` (appears to cancel calmly on screen, silently continues GPS logging, flags `duressTriggered: true`, pins flashing crimson `DURESS ALERT` on `/console`)

---

## 2-Minute Live Hackathon Demo Script

1. **Open Two Tabs Side by Side**
   - Tab A: `/` (Citizen Protect view)
   - Tab B: `/console` (Responder Console)

2. **Safe Walk Dead-Man's Timer (20s)**
   - On Tab A, enter a destination label, select **10s Demo**, and click **Start Safe Walk Timer**.
   - Watch the live countdown hit `00:00` — Mehfooz automatically creates an active SOS incident, displays the persistent **ACTIVE TRACKING** banner, starts GPS tracking, and shows the incident live on Tab B via `BroadcastChannel`.

3. **Covert Duress PIN via Decoy Calculator (25s)**
   - Click **Safe Screen** to open the functional calculator.
   - Enter `9999` and press `=`.
   - Tab A exits calmly and displays a neutral cancellation message.
   - Look at Tab B (`/console`): the incident is immediately pinned at the top with a flashing crimson **DURESS ALERT** badge and covert approach warning.

4. **Offline Queue & Auto-Flush (25s)**
   - Go to **Settings**, toggle **Network Drop Simulator: ON**.
   - Trigger or record GPS pings on Tab A — notice **Queued Offline Pings: N** increments.
   - Toggle **Network Drop Simulator: OFF** — queued pings auto-flush chronologically with exponential backoff and are flagged `syncedFromOffline: true`.

5. **Haversine Hazard Deduplication (20s)**
   - Open **Hazard Map** (`/hazards`).
   - Click **Pre-fill Nearby (<150m) to Test Dedupe**, then click **Submit Hazard Report**.
   - No duplicate marker is created — the existing pin increments `reportCount`, appends the verifier, and upgrades from `UNVERIFIED` to `VERIFIED_CLUSTER`.

6. **Strict State Machine & Dispatch Brief (30s)**
   - On Tab B (`/console`), select the top duress incident.
   - Click **Generate Dispatch Brief** to produce a structured JSON brief (facts, checklist, SMS/WhatsApp message).
   - Advance through **CREATED → ACK_BY_CONTACT → DISPATCHED → RESOLVED** with responder notes and review the immutable **Audit Log**.
   - Click **Track View** to inspect the read-only `/track/:incidentId?token=...` breadcrumb map.
