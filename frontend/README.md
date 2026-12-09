# Aristella frontend

React 19 + TypeScript + Vite console for [Aristella](../README.md). It talks to the FastAPI backend over
REST and a WebSocket, or to in-browser mock services when `VITE_USE_MOCK=true`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on http://localhost:5173 |
| `npm run build` | Type-check with `tsc -b`, then build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Lint with oxlint |

## Environment

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | `http://127.0.0.1:8000` | Backend the console connects to |
| `VITE_USE_MOCK` | `false` | `true` uses `MockQKDService` / `MockSocket` with no backend |

`.env`, `.env.development` and `.env.production` are committed on purpose: they hold no secrets. Put
machine-specific overrides in `.env.local`, which is ignored.

## Layout

```
src/
  app/          router and error boundary
  features/     one folder per screen or panel (lab, eve, observer, comms, reports, ...)
  services/     IQKDService / ILabService interfaces with API and mock implementations
  store/        simulation store (outside React), auth, settings and socket contexts
  protocol/     client-side BB84 types, stages and photon helpers
  components/   UI primitives, layout and background effects
  lib/          API client, socket, config and utilities
```

Deployed to Vercel with `frontend/` as the root directory; `vercel.json` rewrites every route to
`index.html` for client-side routing.
