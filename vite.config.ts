import { readFileSync, readdirSync } from "node:fs";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import jpeg from "jpeg-js";
import { reencodePhoto } from "./convex/lib/checkImage.ts";

// A sample case starts on a countdown. Put the three small, immediately
// clickable previews in the bundle, keeping the original evidence intact.
const photos = readdirSync("public/samples").filter(file => /^proof-.*\.jpg$/.test(file));
const deskPreviews = Object.fromEntries(photos.map(file => {
  const id = file.slice(0, -4);
  const image = jpeg.decode(readFileSync("public/samples/" + file), { useTArray: true });
  const bytes = Buffer.from(reencodePhoto(image, 256));
  return [id, "data:image/jpeg;base64," + bytes.toString("base64")];
}));

export default defineConfig(({ mode }) => {
  // A development link should preview the artwork on that same deployment.
  const { VITE_CONVEX_URL = "" } = loadEnv(mode, process.cwd(), "VITE_CONVEX_URL");
  return {
    plugins: [react(), {
      name: "ransom-preview-url",
      transformIndexHtml(html) {
        if (!/^https:\/\/[a-z0-9-]+\.convex\.cloud$/.test(VITE_CONVEX_URL)) return html;
        const site = VITE_CONVEX_URL.replace(/\.cloud$/, ".site");
        return html.replaceAll("https://mild-civet-131.convex.site", site);
      },
    }],
    define: { __DESK_PREVIEWS__: JSON.stringify(deskPreviews) },
  };
});
