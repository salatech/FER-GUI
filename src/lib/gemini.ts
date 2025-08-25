import { GoogleGenerativeAI } from "@google/generative-ai";

export type EmotionLabel =
  | "happiness"
  | "sadness"
  | "anger"
  | "fear"
  | "surprise"
  | "disgust"
  | "neutral";

export type EmotionPrediction = {
  label: EmotionLabel | "none";
  confidence: number; // 0..1
  isFace: boolean;
  rawText?: string;
};

const MODEL_NAME = "gemini-2.0-flash";
export const TARGET_LABELS: EmotionLabel[] = [
  "happiness",
  "sadness",
  "anger",
  "fear",
  "surprise",
  "disgust",
  "neutral",
];

function getApiKey(): string {
  const key = import.meta.env.VITE_GEMINI_API_KEY as string | undefined;
  if (!key) {
    throw new Error(
      "Missing VITE_GEMINI_API_KEY. Add it to your .env.local or environment."
    );
  }
  return key;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function blobToInlineData(blob: Blob): Promise<{ data: string; mimeType: string }>{
  const mimeType = blob.type || "image/jpeg";
  const buffer = await blob.arrayBuffer();
  const data = arrayBufferToBase64(buffer);
  return { data, mimeType };
}

function normalizeLabel(label: string): EmotionLabel | "none" {
  const lower = label.trim().toLowerCase();
  const match = TARGET_LABELS.find((l) => lower.includes(l));
  if (!match) {
    if (lower.includes("none") || lower.includes("not") || lower.includes("no emotion")) {
      return "none";
    }
    // Fallback: assume the model returned a close variant; default to "happiness"
    return "happiness";
  }
  return match as EmotionLabel;
}

export async function classifyEmotion(
  image: File | Blob
): Promise<EmotionPrediction> {
  const genAI = new GoogleGenerativeAI(getApiKey());
  const model = genAI.getGenerativeModel({ model: MODEL_NAME });

  const inlineData = await blobToInlineData(image);

  const systemPrompt = `You are a precise emotion classifier and validator. First, determine if the image contains a clear human face suitable for emotion analysis. If not, return {"isFace":false,"label":"none","confidence":0}. If yes, classify the dominant emotion into exactly one of: ${TARGET_LABELS.join(
    ", "
  )} and return strict minified JSON only: {"isFace":true,"label":"<one>","confidence":<0..1>}.`;

  const result = await model.generateContent([
    { text: systemPrompt },
    { inlineData },
  ]);

  const text = result.response.text();
  try {
    const parsed = JSON.parse(text);
    return {
      label: normalizeLabel(String(parsed.label ?? "")),
      confidence: Number(parsed.confidence ?? 0),
      isFace: Boolean(parsed.isFace ?? true),
      rawText: text,
    };
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      return {
        label: normalizeLabel(String(parsed.label ?? "")),
        confidence: Number(parsed.confidence ?? 0),
        isFace: Boolean(parsed.isFace ?? true),
        rawText: text,
      };
    }
    return { label: "none", confidence: 0, isFace: false, rawText: text };
  }
}


