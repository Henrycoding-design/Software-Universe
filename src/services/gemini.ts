export interface GeminiAnnotation {
  type: string;
  url?: string;
  title?: string;
  start_index?: number;
  end_index?: number;
}

export interface GeminiModelOutput {
  text: string;
  annotations: GeminiAnnotation[];
}

export interface PackageIntro {
  model: string;
  model_output: GeminiModelOutput;
}

const MODEL = "gemini-2.5-flash-lite";
const INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const ATTEMPT_TIMEOUT_MS = 60_000;

function apiKey(): string[] {
  let keyString = import.meta.env.VITE_GEMINI_API_KEYS;
  if (!keyString) {
    throw new Error("Missing VITE_GEMINI_API_KEYS. Add it to the root .env file and restart Vite.");
  }
  const keys : string[] = keyString.split(",").map((s : string) => s.trim()).filter(Boolean);

  if (keys.length === 0) throw new Error("Empty VITE_GEMINI_API_KEYS");
  return keys;
}
const API_TURN = "software-universe:API_TURN:";

function getApiKeyTurn(keys: string[]) : string {
  if (!keys || keys.length === 0) throw new Error("API Keys list empty.");

  const raw = localStorage.getItem(API_TURN);
  const parsed = raw !== null ? Number(raw) : NaN;

  // Validate that parsed is an actual finite, non-negative integer
  const next = Number.isInteger(parsed) && parsed >= 0 
    ? (parsed + 1) % keys.length 
    : 0;

  localStorage.setItem(API_TURN, String(next));
  return keys[next]!;
}

export async function get_package_intro(packageName: string): Promise<PackageIntro> {
  const keys = apiKey();
  let key : string = "";
  const prompt = `Write a concise, well-written overview of the software package "${packageName}". Explain what it does, its main use cases, and why developers use it. Use current, verifiable information from authoritative sources. You MUST include at least one list with at least two items, using Markdown bullet syntax (- item, * item, or + item) or numbered syntax (1. item). You MUST also use all three of these Markdown options at least once: *italic*, **bold**, and \`inline code\`. Use them naturally—for example, italicize a qualifying phrase, bold an important concept, and format a real package, API, or command name as inline code. You may use only lists and these three inline Markdown options. Do not use headings, links, tables, or any other Markdown syntax. Do not fabricate details.`;
  const failures: string[] = [];

  for (let i = 0; i < keys.length; i++) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);

    console.info("[gemini] Loading package intro", { packageName, MODEL });
    try {
      key = getApiKeyTurn(keys);
      const response = await fetch(INTERACTIONS_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          body: JSON.stringify({
            model: MODEL,
            input: prompt,
            tools: [{ type: "google_search" }],
          }),
          signal: controller.signal,
      });

      console.info("[gemini] Package intro response", {
        packageName,
        MODEL,
        status: response.status,
      });
      if (!response.ok) {
        throw new Error(`${response.status} ${await response.text()}`);
      }
      const interaction = await response.json() as GeminiInteraction;
      const output = extractModelOutput(interaction);
      if (!output.text.trim()) throw new Error("The model returned no overview text.");
      console.info("[gemini] Package intro loaded", {
        packageName,
        MODEL,
        characters: output.text.length,
        annotations: output.annotations.length,
      });
      return { model: MODEL, model_output: output };
    } catch (error) {
      const message = error instanceof DOMException && error.name === "AbortError"
        ? "timed out"
        : error instanceof Error ? error.message : String(error);
      console.warn("[gemini] Package intro attempt failed", { packageName, MODEL, error: message });
      failures.push(`${MODEL}: ${message}`);
    } finally {
      window.clearTimeout(timeout);
    }
  }

  throw new Error(`Could not load the package overview. ${failures.join("; ")}`);
}

interface GeminiInteraction {
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      text?: string;
      annotations?: GeminiAnnotation[];
    }>;
  }>;
}

function extractModelOutput(interaction: GeminiInteraction): GeminiModelOutput {
  const outputStep = interaction.steps?.find((step) => step.type === "model_output");
  const textBlocks = outputStep?.content?.filter((block) => block.type === "text") ?? [];
  return {
    text: textBlocks.map((block) => block.text?.trim()).filter(Boolean).join("\n\n"),
    annotations: textBlocks.flatMap((block) => block.annotations ?? []),
  };
}
