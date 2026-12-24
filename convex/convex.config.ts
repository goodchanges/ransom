import staticHosting from "@convex-dev/static-hosting/convex.config";
import photon from "@photon-ai/convex/convex.config";
import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  env: {
    GROQ_API_KEY: v.optional(v.string()),
    GROQ_DAILY_LIMIT: v.optional(v.string()),
    GROQ_MINUTE_LIMIT: v.optional(v.string()),
    GROQ_VISITOR_DAILY_LIMIT: v.optional(v.string()),
    PHOTON_PROJECT_ID: v.string(),
    PHOTON_API_KEY: v.string(),
    PHOTON_WEBHOOK_SECRET: v.string(),
  },
});
app.use(photon);
app.use(staticHosting);
export default app;
