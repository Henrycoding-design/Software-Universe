import { get_package_intro, type PackageIntro } from "../services/gemini.ts";

const CACHE_PREFIX = "software-universe:package-intro:";

export async function loadAiOverview(packageName: string): Promise<PackageIntro> {
  const cacheKey = `${CACHE_PREFIX}${packageName}`;
  const cached = localStorage.getItem(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached) as PackageIntro;
    } catch {
      localStorage.removeItem(cacheKey);
    }
  }

  const result = await get_package_intro(packageName);
  localStorage.setItem(cacheKey, JSON.stringify(result));
  return result;
}
