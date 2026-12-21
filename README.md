<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/savii-logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./public/savii-logo.svg" />
    <img src="./public/savii-logo.svg" alt="savii logo" width="210" />
  </picture>

  <br />

  <img src="./public/savii-icon.svg" alt="savii app icon" width="76" height="76" />

  <h3>Save every link cleanly — zero watermarks, zero sign-ins, zero clutter.</h3>

  <p>
    An editorial, privacy-first universal media downloader built with React, TypeScript, Vite, Tailwind CSS, and lightweight Express / serverless extraction routes.
  </p>

  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-0777F4?style=flat-square" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/React-19-1D1D1F?style=flat-square&logo=react&logoColor=white" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 8" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
  </p>

  <p>
    <a href="#features">Features</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#getting-started">Getting Started</a> ·
    <a href="#configuration">Configuration</a> ·
    <a href="#deployment">Deployment</a> ·
    <a href="./CONTRIBUTING.md">Contributing</a>
  </p>
</div>

---

## Overview

**savii** is a hybrid web media downloader designed around speed, clarity, and user privacy. Paste a direct file URL, a social post link, or an open webpage to preview available formats and download original-quality files directly to your device—without accounts, tracking, pop-ups, or watermarks.

## Features

- **Zero-watermark HD extraction** — Resolves original-quality video, audio streams, animated GIFs, and high-resolution images across major platforms.
- **Direct browser capture** — Probes direct media URLs (`JPG`, `PNG`, `WebP`, `AVIF`, `GIF`, `MP4`, `WebM`, `MOV`, `MP3`, `M4A`, `WAV`, `OGG`) and saves them directly via browser Blob with zero extra hops.
- **Hybrid extraction pipeline** — Combines lightweight serverless API routes (`/api/extract` and `/api/download`) with client-side fallbacks when needed.
- **Open webpage & gallery scanning** — Uncovers embedded HTML5 media and OpenGraph assets on public web pages, articles, and image galleries.
- **Multi-item & ZIP support** — Preview multi-media posts individually or bundle them client-side with `fflate`.
- **Optional self-hosted backends** — Connect your own Cobalt, Invidious, or Piped instance for extended extraction.
- **Private local archive** — Optionally records your recent downloads in `localStorage` (toggleable in the UI or Preferences modal) with instant filtering and one-click link reload.
- **Hardened server fetches** — Blocks private, loopback, link-local, and cloud metadata IP ranges against SSRF in `lib/security.ts`.

## Supported Sources

| Category | Examples | Output Formats |
| :--- | :--- | :--- |
| **Video Platforms** | YouTube (videos & Shorts), Vimeo | MP4, WebM, M4A/MP3 audio streams |
| **Social Feeds** | Instagram (Reels & posts), X (Twitter), Reddit | MP4, JPG, PNG, WebP, ZIP |
| **Visual & GIF Hosts** | Pinterest (MP4 + HLS), Giphy, Tenor, Imgur | MP4, HLS, GIF, JPG, PNG |
| **Direct Media URLs** | Any publicly reachable image, video, GIF, or audio link | Original file format |
| **Open Web Pages** | Public articles, portfolios, and galleries | Embedded HTML5 video & OpenGraph imagery |

## Architecture

```text
Browser (React 19 + Vite + Tailwind CSS 4)
  ├── Hero Pastebox & PreviewDesk
  │     ├── Direct media check / client fallback (src/lib/clientFallback.ts)
  │     ├── Multi-file ZIP bundling (fflate)
  │     └── Local archive persistence (localStorage)
  │
  └── Express (server.ts) / Vercel Serverless Functions (api/)
        ├── POST /api/extract  → lib/extractor.ts (platform + OpenGraph resolver)
        ├── GET  /api/download → streamed proxy download with safe headers
        └── lib/security.ts    → SSRF protection & response limits
```

## Getting Started

### Prerequisites

- **Node.js** `20+`
- **npm** `10+`

### Local Development

1. **Clone the repository**

   ```bash
   git clone https://github.com/<your-username>/<your-repo>.git
   cd <your-repo>
   ```

2. **Install dependencies**

   ```bash
   npm install
   ```

3. **Configure environment variables (optional)**

   ```bash
   cp .env.example .env
   ```

   All extraction backend variables are optional. Savii works out of the box for direct media, OpenGraph pages, and built-in platform resolvers.

4. **Start the development server**

   ```bash
   npm run dev
   ```

   The app runs on `http://localhost:3000`.

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Express + Vite development server on port `3000`. |
| `npm run build` | Builds the production client bundle into `dist/`. |
| `npm run start` | Runs `server.ts` serving the built production app and `/api/*` routes. |
| `npm run lint` | Runs TypeScript type checking (`tsc --noEmit`). |
| `npm run preview` | Previews the static Vite build without the Express API routes. |
| `npm run clean` | Removes generated `dist/` build artifacts. |

## Configuration

Optional environment variables defined in `.env.example`:

| Variable | Required | Description |
| :--- | :--- | :--- |
| `COBALT_API_URL` | No | Base URL of a self-hosted Cobalt-compatible extraction API. Users can also set one locally in **Preferences**. |
| `INVIDIOUS_API_URL` | No | Base URL of a self-hosted Invidious instance for YouTube extraction. |
| `PIPED_API_URL` | No | Base URL of a self-hosted Piped instance for YouTube extraction. |
| `APP_URL` | No | Public URL of the deployed instance (used for host-relative references). |
| `PORT` | No | Server port for `server.ts` (defaults to `3000`). |

> Never commit `.env` files or API keys to version control.

## Deployment

### Vercel

The repository includes a pre-configured `vercel.json` mapping `api/*.ts` to serverless functions (30s max duration) and serving `dist/`.

1. Import the repository in Vercel.
2. Add any optional environment variables (`COBALT_API_URL`, `INVIDIOUS_API_URL`, `PIPED_API_URL`).
3. Deploy.

### Node.js / Docker / PaaS

```bash
npm install
npm run build
NODE_ENV=production npm run start
```

The Express server binds to `0.0.0.0:3000` (or `process.env.PORT`) and serves both the static frontend and `/api/*` routes.

## Brand Assets

Official brand SVGs live in `public/`:

- `public/savii-icon.svg` — Rounded concentric Savii badge (also wired as favicon and Apple touch icon in `index.html`).
- `public/savii-logo.svg` — Light-mode horizontal logo lockup.
- `public/savii-logo-dark.svg` — Dark-mode horizontal logo lockup.

## Security & Responsible Use

- Please review [SECURITY.md](./SECURITY.md) before reporting vulnerabilities.
- Savii is intended for saving media you own or have permission to download. Please respect creators' copyrights and platform terms of service.

## Contributing

Contributions, bug reports, and extractor improvements are welcome! Please read [CONTRIBUTING.md](./CONTRIBUTING.md) and our [Code of Conduct](./CODE_OF_CONDUCT.md) before opening a pull request.

## License

Released under the [MIT License](./LICENSE).
