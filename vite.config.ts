import { readFileSync, readdirSync } from "node:fs";
import { defineConfig } from "vite";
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

export default defineConfig({
  plugins: [react()],
  define: { __DESK_PREVIEWS__: JSON.stringify(deskPreviews) },
});
