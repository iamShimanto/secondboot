// Print the current TOTP code for the owner's VERIFIED MFA factor, decrypting
// it from the DB with the backend's own lib (dev-only helper for the manual
// crawl — the key lives in backend/.env and never leaves this machine).
// Usage: node scripts/owner-totp.mjs [email]
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import fs from "node:fs";

const require = createRequire("/home/hatch/workspace/secondboot/backend/package.json");
// The backend reads MFA_ENCRYPTION_KEY from backend/.env via dotenv; this
// standalone helper must load it first or decryptSecret throws.
for (const line of fs.readFileSync("/home/hatch/workspace/secondboot/backend/.env", "utf8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const { decryptSecret } = require("/home/hatch/workspace/secondboot/backend/dist/lib/mfa.js");
const { generate } = require("otplib");

const email = process.argv[2] ?? "owner@secondboot.test";
const sql = `SELECT f."secretEncrypted" FROM "MFAFactor" f JOIN "User" u ON u.id = f."userId" WHERE u.email='${email}' AND f.verified=true ORDER BY f."createdAt" DESC LIMIT 1;`;
fs.writeFileSync("/tmp/sb-owner-totp.sql", sql);
execSync("chmod 644 /tmp/sb-owner-totp.sql");
const enc = execSync(`su postgres -c "psql -d secondboot -At -f /tmp/sb-owner-totp.sql"`, { encoding: "utf8" }).trim();
if (!enc) { console.error("no verified MFA factor for", email); process.exit(1); }
const secret = decryptSecret(enc);
console.log(await generate({ secret }));
