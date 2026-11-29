// LIVE: print the current TOTP code for the live owner, using the TOTP secret
// from /home/hatch/workspace/secondboot-credentials.md (chmod 600).
// The secret is NEVER printed or logged — only the 6-digit code.
// Usage: node scripts/owner-totp-live.mjs
import { createRequire } from "node:module";
import fs from "node:fs";

const require = createRequire("/home/hatch/workspace/secondboot/backend/package.json");
const { generate } = require("otplib");

const creds = fs.readFileSync("/home/hatch/workspace/secondboot-credentials.md", "utf8");
const secret = (creds.match(/^TOTP_SECRET=(.*)$/m) ?? [])[1]?.trim();
if (!secret) { console.error("no TOTP_SECRET in credentials file"); process.exit(1); }
console.log(await generate({ secret }));
