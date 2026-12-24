# RoadPulse

A road hazard map with photo reporting and a municipal dashboard.

## Deploy on Vercel

[Import the existing repository](https://vercel.com/new) from GitHub. Choose `Faiz4201/roadpulse`, keep the root directory at `./`, use the Other preset and leave build overrides disabled. The root `vercel.json` builds the React frontend and routes API and image requests to FastAPI. Leave `VITE_API_BASE_URL` unset.

Run roadpulse/supabase/schema.sql followed by roadpulse/supabase/accounts.sql once for a new database. The account system requires Supabase. Set DEMO_MODE=false, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (server secret only), VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY. Use same-origin HTTPS for the website and API, including local integration testing.

Register at / and use /mine to track your reports. The /admin route requires a server-assigned admin account. Never commit credentials. Admins review pending submissions before publication and can export approved cases and draft an email for a verified authority. The map displays approved reports only. Photo URLs are public to anyone with the link, including pending photos.

Photo quality checks and exact normalized photo matching run on the server. The optional on-device CLIP check compares photo descriptions and can suggest review priorities. It is not calibrated for measuring depth, fraud or safety. A reviewer assigns low (25), medium (55) or high (85). Confirmations never change that decision.

Production deploys from main. Keep previews on a separate test database.

## Local Gemma worker

Run `roadpulse/supabase/worker.sql` after the account migration. On the live admin page, generate a worker key. Extract the `roadpulse/worker` folder on Windows, start Ollama with `gemma3:4b` installed and run `Start-Worker.cmd` (Node 18+). The narrowly scoped, revocable bearer key is encrypted locally using Windows DPAPI. No service-role key leaves the server. Pending live reports stay queued during downtime; leased jobs are retried after five minutes if a worker disconnects mid-check. A valid result publishes an AI-screened map pin via Supabase; rejected or uncertain photos require a new photo. No simulated reports are included. The model cannot verify location, depth, authenticity or date; AI-only pins are excluded from human-reviewed municipal exports.
