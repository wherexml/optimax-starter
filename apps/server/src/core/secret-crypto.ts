import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
  chmodSync,
  closeSync,
  constants,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { getUploadDir } from "./storage";

const HEX_64_RE = /^[0-9a-fA-F]{64}$/;
const keyCache = new Map<string, Buffer>();

function readExistingHexKey(keyPath: string): Buffer | null {
  let fd: number;
  try {
    fd = openSync(keyPath, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size <= 0 || stat.size > 4096 || (stat.mode & 0o002) !== 0) {
      throw new Error("系统密钥文件权限或类型无效");
    }
    const raw = readFileSync(fd, "utf8").trim();
    if (!HEX_64_RE.test(raw)) {
      throw new Error("系统密钥文件格式无效");
    }
    return Buffer.from(raw, "hex");
  } finally {
    closeSync(fd);
  }
}

/**
 * Ensures a persistent 32-byte AES-256-GCM key exists under `<baseDir>/.system/<fileName>`.
 * Safe for concurrent startup via O_CREAT | O_EXCL and mode 0o600.
 */
export function ensureSecretCipherKey(fileName: string, baseDir = getUploadDir()): Buffer {
  const systemDir = path.resolve(baseDir, ".system");
  const keyPath = path.join(systemDir, fileName);
  const cached = keyCache.get(keyPath);
  if (cached) return cached;

  mkdirSync(systemDir, { recursive: true, mode: 0o700 });
  const existing = readExistingHexKey(keyPath);
  if (existing) {
    keyCache.set(keyPath, existing);
    return existing;
  }

  const generated = randomBytes(32);
  const hex = `${generated.toString("hex")}\n`;
  try {
    const fd = openSync(keyPath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
    try {
      writeFileSync(fd, hex, "utf8");
    } finally {
      closeSync(fd);
    }
    chmodSync(keyPath, 0o600);
    keyCache.set(keyPath, generated);
    return generated;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      const concurrent = readExistingHexKey(keyPath);
      if (concurrent) {
        keyCache.set(keyPath, concurrent);
        return concurrent;
      }
    }
    throw error;
  }
}

export function encryptSecret(plain: string, aad: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  return Buffer.concat([
    iv,
    cipher.update(plain, "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64");
}

export function decryptSecret(cipherText: string, aad: string, key: Buffer): string {
  const bytes = Buffer.from(cipherText, "base64");
  if (bytes.length < 28) {
    throw new Error("密文长度无效");
  }
  const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]).toString(
    "utf8",
  );
}
