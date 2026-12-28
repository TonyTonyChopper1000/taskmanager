// Writes .env.local for the local Supabase stack. The signing secret below is
// Supabase's public, documented default for local development. It is not a
// credential for any hosted project.
import { createHmac } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

if (existsSync(".env.local")) {
  console.log(".env.local already exists, so it was left alone.");
  process.exit(0);
}
const secret = "super-secret-jwt-token-with-at-least-32-characters-long";
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const key = (role) => {
  const body = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ iss: "supabase-demo", role, exp: 1983812996 })}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
};
writeFileSync(
  ".env.local",
  `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${key("anon")}
SUPABASE_SECRET_KEY=${key("service_role")}
`,
);
console.log("Wrote .env.local for the local Supabase stack.");
