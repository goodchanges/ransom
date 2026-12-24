import { PhotonComponent } from "@photon-ai/convex";
import { components, internal } from "./_generated/api";

export { TELEGRAM_BOT_USERNAME } from "./lib/telegramLines";

export const photon: PhotonComponent = new PhotonComponent(components.photon, {
  onTurn: internal.agent.respond,
});
