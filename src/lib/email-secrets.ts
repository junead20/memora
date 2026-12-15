import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";

function encryptionKey() {
  const configured = process.env.EMAIL_CREDENTIALS_ENCRYPTION_KEY;
  if (!configured) throw new Error("EMAIL_CREDENTIALS_ENCRYPTION_KEY is not configured");

  const key = Buffer.from(configured, "base64");
  if (key.length !== 32) throw new Error("EMAIL_CREDENTIALS_ENCRYPTION_KEY must be a base64-encoded 32-byte key");
  return key;
}

export function encryptEmailSecret(value: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, ciphertext].map((part) => part.toString("base64url")).join(".");
}

export function decryptEmailSecret(value: string) {
  const [encodedIv, encodedTag, encodedCiphertext] = value.split(".");
  if (!encodedIv || !encodedTag || !encodedCiphertext) throw new Error("Stored email credential is invalid");

  const decipher = crypto.createDecipheriv(ALGORITHM, encryptionKey(), Buffer.from(encodedIv, "base64url"));
  decipher.setAuthTag(Buffer.from(encodedTag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
