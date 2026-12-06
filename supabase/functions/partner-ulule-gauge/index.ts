import { createGauge } from "./gauge.mjs";
const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
const publicKeys = Object.values(keys).filter((key): key is string => typeof key === "string" && key.startsWith("sb_publishable_"));
const legacy = Deno.env.get("SUPABASE_ANON_KEY");
if (legacy) publicKeys.push(legacy);
Deno.serve(createGauge({url:Deno.env.get("SUPABASE_URL"),anonKey:publicKeys[0],allowedClientKeys:publicKeys}));
