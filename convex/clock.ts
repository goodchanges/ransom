import { v } from "convex/values";
import { action } from "./_generated/server";

// Each call needs a fresh timestamp. A subscribed query could reuse its first result.
export const now = action({
  args: {},
  returns: v.number(),
  handler: async () => Date.now(),
});
