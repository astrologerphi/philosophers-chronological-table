import fs from 'node:fs';
import path from 'node:path';
import type { ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function readLocalGeminiKey(rootDir: string): string | null {
  const candidates = [
    path.join(rootDir, 'secrets.txt'),
    path.join(rootDir, '.env.local'),
    path.join(rootDir, '.env'),
  ];

  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      // Supports "gemini: KEY" or "GEMINI_API_KEY=KEY" or "VITE_GEMINI_API_KEY=KEY"
      const match = trimmed.match(/^(?:gemini|GEMINI_API_KEY|VITE_GEMINI_API_KEY)\s*[:=]\s*(.+)$/i);
      if (match) {
        const value = match[1].trim().replace(/^["']|["']$/g, '');
        if (value) return value;
      }
    }
  }
  return null;
}

function sendJson(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

/**
 * Dev-only plugin: exposes local secrets.txt Gemini key to the local dev browser
 * so requests use the browser's own network/proxy settings while never bundling secrets into dist/.
 */
function localSecretsPlugin(): Plugin {
  return {
    name: 'local-secrets-dev-only',
    configureServer(server) {
      const rootDir = server.config.root;

      server.middlewares.use('/api/gemini/local-key', (req, res, next) => {
        if (req.method !== 'GET') {
          next();
          return;
        }
        const key = readLocalGeminiKey(rootDir);
        sendJson(res, 200, { hasLocalKey: Boolean(key), apiKey: key ?? '' });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localSecretsPlugin()],
});
