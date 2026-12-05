import { decryptSecret, encryptSecret, ensureSecretCipherKey } from "../core/secret-crypto";
import { getUploadDir } from "../core/storage";

export const MODEL_SETTING_KEY = "ai.model";
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const BLOCKED_METADATA_HOSTS = new Set([
  "169.254.169.254",
  "100.100.100.200",
  "metadata.google.internal",
  "metadata",
  "0.0.0.0",
  "::",
  "fd00:ec2::254",
]);

/** Ensures a persistent 32-byte AES-256-GCM key exists under `<baseDir>/.system/ai-model.key`. */
export function ensureModelCipherKey(baseDir = getUploadDir()): Buffer {
  return ensureSecretCipherKey("ai-model.key", baseDir);
}

export function encryptApiKey(plain: string, key = ensureModelCipherKey()): string {
  return encryptSecret(plain, MODEL_SETTING_KEY, key);
}

export function decryptApiKey(cipherText: string, key = ensureModelCipherKey()): string {
  return decryptSecret(cipherText, MODEL_SETTING_KEY, key);
}

/** Validates model endpoint URL against SSRF metadata endpoints and production TLS policy. */
export function validateConsoleModelUrl(
  raw: string,
  options?: { nodeEnv?: string; allowHttpHosts?: string[] },
): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "API 地址需为不含账号、查询参数的 http(s) URL";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return "API 地址需为不含账号、查询参数的 http(s) URL";
  }
  if (url.username || url.password || url.search || url.hash || !url.hostname) {
    return "API 地址需为不含账号、查询参数的 http(s) URL";
  }

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    BLOCKED_METADATA_HOSTS.has(host) ||
    host.startsWith("169.254.") ||
    /^fe[89ab][0-9a-f]?:/i.test(host)
  ) {
    return "安全策略禁止访问该保留或元数据地址";
  }

  if (url.protocol === "https:") return null;

  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV;
  if (nodeEnv !== "production") return null;

  const allowed = (options?.allowHttpHosts ?? []).map((h) => h.trim().toLowerCase()).filter(Boolean);
  if (allowed.includes(host) || LOOPBACK_HOSTS.has(host)) return null;

  return "生产环境模型 API 地址必须使用 https://";
}
