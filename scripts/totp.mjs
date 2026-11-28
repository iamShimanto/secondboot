// Print the current TOTP code for a secret (or otpauth:// URL) — test/manual-verification helper only.
// Usage: node scripts/totp.mjs "otpauth://totp/...?secret=XXXX"  OR  node scripts/totp.mjs "XXXX"
import { createRequire } from "node:module";
const require = createRequire("/home/hatch/workspace/secondboot/backend/package.json");
const { generate } = require("otplib");
let input = process.argv[2] || "";
let secret = input;
try {
  const u = new URL(input);
  secret = u.searchParams.get("secret") || secret;
} catch { /* plain secret */ }
if (!secret) { console.error("usage: totp.mjs <secret|otpauth-url>"); process.exit(1); }
console.log(await generate({ secret: secret.replace(/\s+/g, "") }));
