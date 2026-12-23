import photon from "@photon-ai/convex/convex.config";
import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  env: {
    PHOTON_PROJECT_ID: v.string(),
    PHOTON_API_KEY: v.string(),
    PHOTON_WEBHOOK_SECRET: v.string(),
  },
});
app.use(photon);
export default app;
