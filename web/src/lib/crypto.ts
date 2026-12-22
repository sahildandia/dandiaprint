import { createHash, randomBytes, timingSafeEqual, createHmac } from "crypto";

export const sha256 = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");

export function safeEqualHex(a: string, b: string) {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export const hmacSha256Hex = (secret: string, data: string) =>
  createHmac("sha256", secret).update(data).digest("hex");
