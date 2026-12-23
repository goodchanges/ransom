import { PhotonComponent } from "@photon-ai/convex";
import { components, internal } from "./_generated/api";

export const TELEGRAM_BOT_USERNAME = "vitinisin_bot";

export const photon: PhotonComponent = new PhotonComponent(components.photon, {
  onTurn: internal.agent.respond,
});
