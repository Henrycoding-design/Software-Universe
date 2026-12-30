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

const MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash-lite",
] as const;
const INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const ATTEMPT_TIMEOUT_MS = 60_000;

function apiKey(): string {
  const key = import.meta.env.VITE_GEMINI_API_KEY;
  if (!key) {
    throw new Error("Missing VITE_GEMINI_API_KEY. Add it to the root .env file and restart Vite.");
  }
  return key;
}

export async function get_package_intro(packageName: string): Promise<PackageIntro> {
  const key = apiKey();
  const prompt = `Write a concise, well-written overview of the software package "${packageName}". Explain what it does, its main use cases, and why developers use it. Use current, verifiable information from authoritative sources. You MUST include at least one list with at least two items, using Markdown bullet syntax (- item, * item, or + item) or numbered syntax (1. item). You MUST also use all three of these Markdown options at least once: *italic*, **bold**, and \`inline code\`. Use them naturally—for example, italicize a qualifying phrase, bold an important concept, and format a real package, API, or command name as inline code. You may use only lists and these three inline Markdown options. Do not use headings, links, tables, or any other Markdown syntax. Do not fabricate details.`;
  const failures: string[] = [];

  for (const model of MODELS) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
    try {
      const response = await fetch(INTERACTIONS_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": key,
          // "Api-Revision": "2026-05-20", this would cause CORS
        },
        body: JSON.stringify({
          model,
          input: prompt,
          tools: [{ type: "google_search" }],
        }),
        signal: controller.signal,
      });
      // console.log(response);
      if (!response.ok) {
        throw new Error(`${response.status} ${await response.text()}`);
      }
      const interaction = await response.json() as GeminiInteraction;
      const output = extractModelOutput(interaction);
      console.log(output);
      if (!output.text.trim()) throw new Error("The model returned no overview text.");
      return { model, model_output: output };
    } catch (error) {
      failures.push(`${model}: ${error instanceof DOMException && error.name === "AbortError" ? "timed out" : error instanceof Error ? error.message : String(error)}`);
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
