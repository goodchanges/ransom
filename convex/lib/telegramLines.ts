import { asleep } from "./lines";

export const TELEGRAM_BOT_USERNAME = "vitinisin_bot";

export const telegramAsleep = "The gang is asleep. Try again tomorrow, or reply DEMO to play with Mr. Buttons.";

// Keep the shared event intact for the website. A player with a case can
// return with proof tomorrow, even if the deadline passes in the meantime.
export function telegramVerdict(text: string): string {
  if (text !== `${asleep} No try used.`) return text;
  return "The gang is asleep. No try used. Try again tomorrow. You can still win your toy back after they join the gang.";
}
