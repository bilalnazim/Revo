import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // A self-contained build under .next/standalone, which is what the
  // container runs. See Dockerfile and docs/DEPLOYMENT.md.
  output: 'standalone',
  // An unrelated lockfile sits higher up in the user's Downloads folder, and
  // both Turbopack and file tracing would otherwise infer that as the root.
  outputFileTracingRoot: path.resolve(import.meta.dirname),

  // Packages required at runtime on the server rather than bundled. Canvas and
  // heic-decode are native and WASM-backed and cannot be inlined; mysql2 is
  // kept out so the standalone build carries the real package, which the
  // migration script the container runs on start also needs.
  serverExternalPackages: ['@napi-rs/canvas', 'heic-decode', 'mysql2'],

  // Set by the app itself, so a deployment that is not behind deploy/Caddyfile
  // still gets them. HSTS is left to whatever terminates HTTPS, which is the
  // only thing that knows it is doing so.
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          // The reader holds personal documents: never framed by another site.
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // The camera and microphone are for photographing pages, on this
          // origin only. Nothing here needs location.
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
        ],
      },
    ];
  },

  experimental: {
    // Two root layouts (Revo and the ARC survey) leave no single layout to
    // build a 404 from; src/app/global-not-found.tsx is the page for URLs
    // that match nothing.
    globalNotFound: true,
    serverActions: {
      // Uploads and papers arrive through server actions, which Next caps at
      // 1 MB by default -- a limit that turned a 1.2 MB PDF into a silent 500.
      // The forms promise 25 MB; the extra megabyte is multipart overhead.
      bodySizeLimit: '26mb',
    },
  },
  turbopack: {
    root: path.resolve(import.meta.dirname),
  },
};

export default nextConfig;
