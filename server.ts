import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

import {
  DEFAULT_GEMINI_MODEL,
  DISPATCH_BRIEF_SCHEMA,
  SAFETY_ASSISTANT_SYSTEM_INSTRUCTION,
  extractHttpStatusFromError,
} from './src/lib/geminiPrompts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const GEMINI_MODEL = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || process.env.VITE_GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: 7000,
    },
  });
}

function withTimeout<T>(promise: Promise<T>, ms = 8500): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(Object.assign(new Error(`Gemini request timed out after ${ms}ms`), { status: 504 }));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Read-only configuration status (never returns private server secrets)
  app.get('/api/status', (_req, res) => {
    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY?.trim() || process.env.VITE_GEMINI_API_KEY?.trim()
    );
    const mapsKey = process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '';
    res.json({
      geminiConfigured,
      mapsConfigured: Boolean(mapsKey),
      mapsKey: mapsKey || undefined,
      mode: geminiConfigured || Boolean(mapsKey) ? 'LIVE_GOOGLE_APIS' : 'DEMO_LOCAL_MODE',
    });
  });

  // Server-side multilingual Safety Assistant via @google/genai Interactions API
  app.post('/api/safety-assistant', async (req, res) => {
    const { message, languagePreference, history, routeContext } = req.body ?? {};
    const cleanMessage = typeof message === 'string' ? message.trim().slice(0, 1200) : '';
    if (!cleanMessage) {
      res.status(400).json({ configured: true, httpStatus: 400, message: 'Message cannot be empty.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.json({
        configured: false,
        fallbackReason: 'missing_key',
        message: 'Gemini API key is not configured on the server.',
      });
      return;
    }

    try {
      const safeHistory = Array.isArray(history)
        ? history
            .slice(-6)
            .filter(
              (item): item is { role: 'user' | 'assistant'; text: string } =>
                Boolean(item) &&
                (item.role === 'user' || item.role === 'assistant') &&
                typeof item.text === 'string'
            )
            .map((item) => `${item.role === 'user' ? 'User' : 'Guide'}: ${item.text.slice(0, 600)}`)
            .join('\n')
        : '';

      const langLabel =
        typeof languagePreference === 'string' && languagePreference.trim()
          ? languagePreference.trim()
          : 'auto';

      const promptInput = [
        `languagePreference: ${langLabel}`,
        routeContext ? `currentView: ${String(routeContext).slice(0, 40)}` : '',
        safeHistory ? `Recent conversation:\n${safeHistory}` : '',
        `Latest user message:\n${cleanMessage}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const interaction = await withTimeout(
        ai.interactions.create({
          model: GEMINI_MODEL,
          system_instruction: SAFETY_ASSISTANT_SYSTEM_INSTRUCTION,
          input: promptInput,
          generation_config: {
            thinking_level: 'low',
          },
          store: false,
        }),
        8500
      );

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({
          configured: true,
          httpStatus: 502,
          fallbackReason: 'empty_response',
          message: 'Assistant returned an empty response.',
        });
        return;
      }

      res.json({
        configured: true,
        model: GEMINI_MODEL,
        reply,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Upstream Gemini request failed.';
      const upstreamStatus = extractHttpStatusFromError(err) ?? 502;
      const isRateLimited =
        upstreamStatus === 429 || errMsg.toUpperCase().includes('RESOURCE_EXHAUSTED');
      res.status(upstreamStatus).json({
        configured: true,
        httpStatus: upstreamStatus,
        rateLimited: isRateLimited,
        fallbackReason: isRateLimited ? 'rate_limited' : 'upstream_error',
        message: errMsg,
      });
    }
  });

  // Server-side structured JSON Responder Dispatch Brief via @google/genai Interactions API
  app.post('/api/dispatch-brief', async (req, res) => {
    const { incident, nearbyHazards } = req.body ?? {};
    if (!incident || typeof incident !== 'object' || !incident.id) {
      res.status(400).json({ configured: false, httpStatus: 400, message: 'Missing valid incident payload.' });
      return;
    }

    const ai = getAiClient();
    if (!ai) {
      res.json({
        configured: false,
        message: 'Server Gemini key not configured; falling back to deterministic dispatch template.',
      });
      return;
    }

    try {
      const pings = Array.isArray(incident.pings) ? incident.pings : [];
      const latestPing = pings[pings.length - 1];
      const sanitizedPayload = {
        id: String(incident.id),
        reporterName: String(incident.reporterName || 'Unknown citizen'),
        trigger: String(incident.trigger || 'MANUAL_SOS'),
        status: String(incident.status || 'CREATED'),
        duressTriggered: Boolean(incident.duressTriggered),
        note: String(incident.note || ''),
        destinationLabel: incident.destinationLabel ? String(incident.destinationLabel) : undefined,
        createdAt: String(incident.createdAt || ''),
        pingCount: pings.length,
        offlineSyncedCount: pings.filter((p: { syncedFromOffline?: boolean }) => Boolean(p?.syncedFromOffline)).length,
        latestCoordinates: latestPing
          ? {
              lat: Number(latestPing.lat),
              lng: Number(latestPing.lng),
              accuracy: Number(latestPing.accuracy || 0),
              timestamp: String(latestPing.timestamp || ''),
            }
          : null,
        nearbyHazards: Array.isArray(nearbyHazards)
          ? nearbyHazards.slice(0, 6).map((h: { category?: string; title?: string; reportCount?: number; status?: string }) => ({
              category: String(h.category || ''),
              title: String(h.title || ''),
              reportCount: Number(h.reportCount || 1),
              status: String(h.status || 'UNVERIFIED'),
            }))
          : [],
      };

      const interaction = await withTimeout(
        ai.interactions.create({
          model: GEMINI_MODEL,
          system_instruction:
            'You are an emergency dispatch triage formatter for Mehfooz. Output strictly factual JSON summarizing ONLY the provided telemetry. Never invent facts, threat scores, or casualties. If duressTriggered is true, explicitly advise covert silent dispatch and warn responders not to call back openly.',
          input: `Generate a structured responder dispatch brief for this incident telemetry:\n${JSON.stringify(sanitizedPayload)}`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: DISPATCH_BRIEF_SCHEMA,
          },
          generation_config: {
            thinking_level: 'low',
          },
          store: false,
        }),
        8500
      );

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          configured: true,
          httpStatus: 502,
          message: 'Model returned an empty dispatch brief response.',
        });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({
        configured: true,
        model: GEMINI_MODEL,
        brief: {
          headline: String(parsed.headline || 'SOS Dispatch Brief'),
          severityLevel:
            parsed.severityLevel === 'CRITICAL' || parsed.severityLevel === 'MODERATE'
              ? parsed.severityLevel
              : 'HIGH',
          verifiedFacts: Array.isArray(parsed.verifiedFacts) ? parsed.verifiedFacts.map(String) : [],
          recommendedChecklist: Array.isArray(parsed.recommendedChecklist)
            ? parsed.recommendedChecklist.map(String)
            : [],
          dispatchMessage: String(parsed.dispatchMessage || ''),
          generatedAt: new Date().toISOString(),
          source: 'gemini',
          model: GEMINI_MODEL,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upstream Gemini request failed.';
      const upstreamStatus = extractHttpStatusFromError(err) ?? 502;
      res.status(upstreamStatus).json({
        configured: true,
        httpStatus: upstreamStatus,
        message: `HTTP ${upstreamStatus}: ${message}`,
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distPath = path.resolve(__dirname);
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Mehfooz server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Mehfooz server:', err);
  process.exit(1);
});
