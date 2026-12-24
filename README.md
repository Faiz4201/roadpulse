# RoadPulse

A road hazard map with photo reporting and a municipal dashboard.

## Deploy on Vercel

[Import the existing repository](https://vercel.com/new) from GitHub. Choose `Faiz4201/roadpulse`, keep the root directory at `./`, use the Other preset and leave build overrides disabled. The root `vercel.json` builds the React frontend and routes API and image requests to FastAPI. Leave `VITE_API_BASE_URL` unset.

After deployment, visit `/api/health`, `/report` and `/municipal`. Enable Git previews for branches and use `main` as the production branch. Merge tested fixes into `main` to publish them.

This is a public demo. Anyone can submit or resolve reports. Use test photos up to 4 MB and sample locations only. Demo reports and images are temporary and can differ between server instances. Set up persistent storage and access controls before collecting real reports.

See the [development guide](roadpulse/README.md) for local setup.
