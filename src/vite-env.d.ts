declare module "*.css" {
  const content: Record<string, string>;
  export default content;
}

interface ImportMetaEnv {
  readonly VITE_GEMINI_API_KEYS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
