// ============================================================
// Korean Reels narration
// ============================================================
// Prefer free Edge TTS (ko-KR-SunHiNeural, +10% rate). If the Edge
// websocket is blocked or fails in serverless, fall back to the existing
// OpenAI TTS then Google Translate TTS path. Silent MP4 is never emitted.
// ============================================================

import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { EDGE_TTS_GEC_VERSION, generateSecMsGecV2 } from "./reel-edge-gec";

const EDGE_VOICE = "ko-KR-SunHiNeural";
const EDGE_RATE = "+10%";
const EDGE_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const OPENAI_TTS_MODEL = "tts-1-hd";
const OPENAI_TTS_VOICE = "nova";

export type NarrationResult = {
  provider: "edge" | "openai" | "google";
  bytes: Buffer;
};

function xmlEscape(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}


type EdgeSocket = {
  send: (data: string) => void;
  close: () => void;
  addEventListener: (type: string, listener: (event: { data?: unknown }) => void) => void;
};

async function connectEdgeSocket(): Promise<EdgeSocket> {
  const requestId = randomBytes(16).toString("hex");
  const url = new URL("wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1");
  url.searchParams.set("TrustedClientToken", EDGE_TOKEN);
  url.searchParams.set("ConnectionId", requestId);
  url.searchParams.set("Sec-MS-GEC", generateSecMsGecV2());
  url.searchParams.set("Sec-MS-GEC-Version", EDGE_TTS_GEC_VERSION);

  const headers = {
    Pragma: "no-cache",
    "Cache-Control": "no-cache",
    Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
  };

  // Node 24 on Vercel exposes a global WebSocket. Fall back to the `ws`
  // package already present in the tree when the runtime needs custom headers.
  const WsImpl = (globalThis as { WebSocket?: typeof WebSocket }).WebSocket;
  if (WsImpl && process.env.INSTAGRAM_REELS_EDGE_NATIVE_WS === "1") {
    return await new Promise((resolve, reject) => {
      const socket = new WsImpl(url);
      const timer = setTimeout(() => {
        socket.close();
        reject(new Error("Edge TTS websocket timeout"));
      }, 12_000);
      socket.addEventListener("open", () => {
        clearTimeout(timer);
        resolve(socket as unknown as EdgeSocket);
      });
      socket.addEventListener("error", () => {
        clearTimeout(timer);
        reject(new Error("Edge TTS websocket error"));
      });
    });
  }

  const { default: NodeWebSocket } = await import("ws");
  return await new Promise((resolve, reject) => {
    const socket = new NodeWebSocket(url, { headers });
    const timer = setTimeout(() => {
      socket.terminate();
      reject(new Error("Edge TTS websocket timeout"));
    }, 12_000);
    socket.once("open", () => {
      clearTimeout(timer);
      resolve({
        send: (data) => socket.send(data),
        close: () => socket.close(),
        addEventListener: (type, listener) => {
          if (type === "message") {
            socket.on("message", (data, isBinary) => listener({ data: isBinary ? data : String(data) }));
          } else {
            socket.on(type, () => listener({}));
          }
        },
      });
    });
    socket.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function edgeTts(text: string): Promise<Buffer> {
  const socket = await connectEdgeSocket();
  const requestId = randomBytes(16).toString("hex");
  const chunks: Buffer[] = [];
  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn();
      };
      const timer = setTimeout(() => finish(() => reject(new Error("Edge TTS synth timeout"))), 25_000);
      socket.addEventListener("message", (event) => {
        const data = event.data;
        if (typeof data === "string") {
          if (data.includes("Path:turn.end")) finish(() => resolve());
          return;
        }
        const buffer = Buffer.isBuffer(data)
          ? data
          : data instanceof ArrayBuffer
            ? Buffer.from(data)
            : Buffer.from(data as Uint8Array);
        if (buffer.length < 2) return;
        const headerLength = buffer.readUInt16BE(0);
        if (buffer.length >= headerLength + 2) chunks.push(buffer.subarray(headerLength + 2));
      });
      socket.addEventListener("error", () => {
        finish(() => reject(new Error("Edge TTS websocket error")));
      });
      socket.addEventListener("close", () => {
        finish(() => reject(new Error(
          chunks.length === 0 ? "Edge TTS closed without audio" : "Edge TTS closed before turn.end",
        )));
      });
      const timestamp = new Date().toISOString();
      socket.send(
        `X-Timestamp:${timestamp}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
          JSON.stringify({
            context: {
              synthesis: {
                audio: {
                  metadataoptions: { sentenceBoundaryEnabled: false, wordBoundaryEnabled: false },
                  outputFormat: "audio-24khz-48kbitrate-mono-mp3",
                },
              },
            },
          }),
      );
      const ssml =
        `<speak version='1.0' xml:lang='ko-KR'><voice name='${EDGE_VOICE}'>` +
        `<prosody rate='${EDGE_RATE}' pitch='+0Hz'>${xmlEscape(text)}</prosody></voice></speak>`;
      socket.send(
        `X-RequestId:${requestId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${timestamp}\r\nPath:ssml\r\n\r\n${ssml}`,
      );
    });
  } finally {
    socket.close();
  }
  const audio = Buffer.concat(chunks);
  if (audio.length < 1000) throw new Error("Edge TTS returned empty audio");
  return audio;
}

function splitTtsChunks(input: string): string[] {
  const chunks: string[] = [];
  let remaining = input;
  while (remaining.length > 0) {
    const chunk = remaining.slice(0, 180);
    const cut = chunk.length === 180 ? Math.max(chunk.lastIndexOf(". "), chunk.lastIndexOf(" ")) : chunk.length;
    const take = cut > 60 ? cut + 1 : chunk.length;
    chunks.push(remaining.slice(0, take).trim());
    remaining = remaining.slice(take).trim();
  }
  return chunks;
}

async function googleTranslateTts(text: string): Promise<Buffer> {
  const chunks = splitTtsChunks(text);
  const audio: Buffer[] = [];
  for (const chunk of chunks) {
    const url = new URL("https://translate.google.com/translate_tts");
    url.searchParams.set("ie", "UTF-8");
    url.searchParams.set("client", "tw-ob");
    url.searchParams.set("tl", "ko");
    url.searchParams.set("q", chunk);
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!res.ok) throw new Error(`Google TTS HTTP ${res.status}`);
    audio.push(Buffer.from(await res.arrayBuffer()));
  }
  return Buffer.concat(audio);
}

async function openaiTts(text: string): Promise<Buffer> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY missing");
  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: OPENAI_TTS_MODEL,
      voice: OPENAI_TTS_VOICE,
      response_format: "mp3",
      speed: 1.05,
      input: text,
    }),
  });
  if (!res.ok) throw new Error(`OpenAI TTS HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

export async function synthesizeReelNarration(text: string): Promise<NarrationResult> {
  try {
    return { provider: "edge", bytes: await edgeTts(text) };
  } catch (err) {
    console.warn(`[instagram-reel-render] Edge TTS failed, fallback: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (process.env.OPENAI_API_KEY) {
    try {
      return { provider: "openai", bytes: await openaiTts(text) };
    } catch (err) {
      console.warn(`[instagram-reel-render] OpenAI TTS failed, fallback to Google TTS: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { provider: "google", bytes: await googleTranslateTts(text) };
}

export async function writeNarrationMp3(text: string, outPath: string): Promise<NarrationResult> {
  const result = await synthesizeReelNarration(text);
  await writeFile(outPath, result.bytes);
  return result;
}
