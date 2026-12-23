import type { ProofObject, StoryEvent } from "./story";

type Details = { toyName: string; chore: string; proofObject: ProofObject };
type Words = { name: string; task: string; item: ProofObject };
type Six = [string, string, string, string, string, string];
export type Line = { speaker: "Boss" | "Kevin" | "Toy"; text: string };

// Each column across the three tapes tells one story. Use the same seed throughout a case.
const variants = {
  opening: ({ name, task, item }) => [
    `This is a game. We have ${name}. ${task}. Show a ${item} in the photo. Tell no one. Kevin told his mum.`,
    `This is a game. ${name} is with us. ${task}. Put a ${item} in the photo. We accept chores only.`,
    `This is a game. We have ${name}. ${task}. Send a photo with a ${item}. Ignore the shopping list on the back.`,
    `This is a game. We have ${name}. ${task}. Include a ${item} in the photo. This note took three supermarket flyers.`,
    `This is a game. We took ${name}. ${task}. Send a photo with a ${item}. This is our final draft. Of seven.`,
    `This is a game. We have ${name}. ${task}. Show a ${item} in the photo. Read this in a deeper voice.`,
  ],
  tape1: () => [
    "Please hurry. I told them I'd be home before breakfast.",
    "Come get me. Kevin's reading me the back of a cereal box.",
    "I miss my spot on your bed. Leave the dent.",
    "Please come soon. I'm staying in my bag until you get here.",
    "They've called a meeting. Please get me out of it.",
    "I can't sleep here. Nobody knows which side of the pillow I like.",
  ],
  tape2: () => [
    "They cut the toast into little triangles. Even on weekdays.",
    "There's a maze on the other side. Kevin's stuck. I've got a pencil.",
    "They cleared a shelf for me. I can see the trains.",
    "Kevin put a little rug outside my bag.",
    "I got to pick the biscuits. They wrote my choice in the minutes.",
    "Kevin found the cool side. He marked it with a little flag.",
  ],
  tape3: () => [
    "I've put my name down for breakfast tomorrow.",
    "We finished the maze. We're going shopping for the sequel.",
    "The 4:15 just went past. I think the driver waved.",
    "Would you mind taking your shoes off before you come in?",
    "I've called a meeting.",
    "Kevin turns my pillow over in the night. When did you last do that?",
  ],
  warning: ({ name }) => [
    `hurry. ${name} just asked what time we do breakfast`,
    `might want to hurry. ${name} knows the wifi password now`,
    `we're running out of time. i just put up a little hook for ${name}`,
    `quick. ${name} just called this place home and nobody corrected it`,
    `time's nearly up. ${name} has a usual order`,
    `hurry. the boss is practising spelling ${name} on a membership card`,
  ],
  choreIncomplete: ({ task, item }) => [
    `I see the ${item}. There's work left. ${task}.`,
    `The ${item} is present. The chore isn't finished. Finish up and send another photo.`,
    `That's a fine ${item}. The chore isn't finished. We need the whole job in the next photo.`,
    `Keep the ${item} there. Finish the chore. Take another photo.`,
    `The ${item} has done its bit. There's still work to do. ${task}.`,
    `I can tick off the ${item}. I can't tick off the chore yet. Finish it and try again.`,
  ],
  objectMissing: ({ item }) => [
    `The chore is done. Add a ${item} to the photo. Kevin drew one on his copy. That won't do.`,
    `Work approved. Missing one ${item}. Put it beside the finished work and try again.`,
    `The job's done. The ${item} missed the photo. Get both in the next one.`,
    `I see the finished work. I don't see a ${item}. One more photo, please.`,
    `Chore confirmed. Send another photo with a ${item} in it. I'll keep my pen out.`,
    `The work passes. We're a ${item} short. Put one in the shot.`,
  ],
  bothMissing: ({ task, item }) => [
    `There's work left and no ${item} in sight. ${task}. Include a ${item} in the next photo.`,
    `Two things missing. A finished chore and a ${item}. Send both in one photo.`,
    `The job's unfinished. The ${item} is missing. Finish up and put one in the shot.`,
    `${task}. There's still work left. Put a ${item} in the photo this time.`,
    `No ${item}. Work still to do. Send the finished job and a ${item} together.`,
    `Neither box ticked. Finish the chore and photograph it with a ${item}. I've underlined “with”.`,
  ],
  choreUnclear: ({ item }) => [
    `The ${item} is clear. I can't tell if the job's done. Try a wider shot.`,
    `I see the ${item}. Show more of the work so I can check it.`,
    `Excellent view of the ${item}. I'd like the same view of the chore, please.`,
    `I can confirm the ${item}. The rest is hard to judge. Step back a little.`,
    `The ${item} checks out. Is the job finished? Show the whole area in one photo.`,
    `Keep the ${item} in view. I need a clearer look at the finished work.`,
  ],
  objectUnclear: ({ item }) => [
    `Chore done. Is that a ${item}? Kevin says yes. Kevin waved at a coat this morning. Try a closer shot.`,
    `The work passes. I can't quite make out the ${item}. Move it into the light.`,
    `Job done. Give the ${item} a better spot in the next photo. Somewhere I can see it clearly.`,
    `Chore confirmed. Possible ${item}. I have no stamp for “possible”. Show it more clearly.`,
    `I can see the finished job. Can you turn the ${item} so I can tell what it is?`,
    `Work approved. I'm squinting at the ${item}. Bring it closer and take another photo.`,
  ],
  bothUnclear: ({ item }) => [
    `I can't make out the work or the ${item}. Try a brighter photo of both.`,
    `Two question marks. Show the whole job with a ${item} clearly in view.`,
    `Hard to tell on both counts. Hold still and get the finished chore and a ${item} in focus.`,
    `Kevin cleaned my glasses. Still can't tell. Show the work and a ${item} more clearly.`,
    `I can't check either detail yet. Try a well-lit photo of the finished job with a ${item}.`,
    `The chore and the ${item} are both a mystery. A clearer shot of both, please.`,
  ],
  incompleteAndUnclearObject: ({ item }) => [
    `The work isn't finished. That might be a ${item}. Finish up and show it clearly.`,
    `Still some work left. I can't tell if that's a ${item}. Give it more light next time.`,
    `Chore unfinished. Possible ${item}. Finish the job and move the ${item} closer.`,
    `There's more to do and the ${item} is hard to identify. Try again when you're done.`,
    `Finish the work. I also need a clearer look at the ${item}.`,
    `Work in progress. The ${item} has us guessing. Send the finished job with it in focus.`,
  ],
  unclearAndMissingObject: ({ item }) => [
    `I can't tell if the work is done. There's no ${item} either. Show both in the next shot.`,
    `Missing a ${item}. I'm unsure about the chore. Step back and get both in view.`,
    `I need a better look at the job. Add the missing ${item} before you take the photo.`,
    `No ${item} in sight. Chore hard to judge. Try a wider shot with a ${item}.`,
    `The work needs a clearer photo. The ${item} needs to be in it this time.`,
    `No ${item}. I can't judge the work from here. Take a clear photo of both together.`,
  ],
  accepted: ({ name, item }) => [
    `Chore done. The ${item} checks out. ${name} is free. Kevin is crying.`,
    `I see the ${item}. Work approved. ${name} is free to go. Kevin, put down the suitcase.`,
    `The job's done. I see the ${item}. ${name} is coming home with half our biscuits.`,
    `Chore confirmed. One ${item} accounted for. ${name} is free. I've cancelled the bunk bed.`,
    `Work complete. The ${item} is present. ${name} is free. Kevin wants visiting hours.`,
    `That settles it. Chore done, ${item} spotted. ${name} is free. We kept the receipt for the tiny chair.`,
  ],
  joined: ({ name }) => [
    `${name} joined the gang. Membership card issued. Kevin has asked for one too.`,
    `${name} joined the gang. We laminated the membership card at the library.`,
    `${name} joined the gang. Membership card number 001. I'm looking into this.`,
    `${name} joined the gang. The membership card has a tiny photo. Kevin ordered twelve copies.`,
    `${name} joined the gang. The membership card says “Management”. I didn't approve that.`,
    `${name} joined the gang. Kevin left room on the membership card for a middle name.`,
  ],
  wonBack: ({ name }) => [
    `You won ${name} back. Kevin packed a lunch for the journey across the room.`,
    `You won ${name} back. We punched a hole in the membership card. Kevin kept the little circle.`,
    `${name} is coming home. You won. Kevin would like the occasional postcard from the sofa.`,
    `You won ${name} back. The gang is down to two. One of us is taking a personal day.`,
    `You won ${name} back. Kevin has asked to be listed as an emergency contact.`,
    `${name} is coming home. You won. The farewell party ran over by one biscuit.`,
  ],
  refused: () => [
    "We need a photo of objects only. Keep people, pets and readable private papers out of frame.",
    "Try again with just the objects. Leave people, pets and private documents out of the photo.",
    "We can't use this photo. Objects only, please. No people, pets or private paperwork.",
    "Please retake the photo without people, pets or readable private documents.",
    "Objects only. Check the background for people, pets and private papers before trying again.",
    "Take a fresh photo with no people, pets or readable private papers in view.",
  ],
  failed: () => [
    "The photo check failed. Please try again.",
    "We couldn't check the photo. Give it another go.",
    "Our photo check didn't finish. Please send it again.",
    "Something went wrong on our end. Try the photo again.",
    "The photo check stopped working. Please retry.",
    "We couldn't finish checking. Send the photo once more.",
  ],
  honourOffered: () => [
    "Two tries. If the job's done, give us your word. Kevin trusts you.",
    "Two tries. We now accept your word that the chore is done.",
    "That's two tries. If you've finished, say so. We'll take your word for it.",
    "Two tries. The honour system is open. Done the job? Your word will do.",
    "After two tries you can give us your word. Only if you've finished. Kevin added that bit.",
    "Two tries recorded. If the chore is done, you can say so and skip the photo.",
  ],
  honourAccepted: ({ name }) => [
    `We take your word for it. ${name} is free. Kevin vouched for you.`,
    `Word accepted. ${name} is coming home. Kevin signed as a witness.`,
    `We believe you. ${name} is free. I'll put the clipboard away.`,
    `Your word is good here. ${name} is free to go. Kevin's packing snacks.`,
    `On your word, ${name} is free. Our handshake is on file.`,
    `We trust you. ${name} is coming home. Kevin has folded the blanket.`,
  ],
  honourWonBack: ({ name }) => [
    `We take your word for it. You won ${name} back. Kevin kept the card.`,
    `You won ${name} back on your word. Kevin is clearing out the tiny locker.`,
    `We believe you. ${name} is coming home. The gang photo needs retaking.`,
    `Word accepted. You won ${name} back. Kevin has cancelled the leaving speech. It's too long.`,
    `You won ${name} back. We trust you. The membership card is now a bookmark.`,
    `We trust you. ${name} is coming home. Kevin's waving with both hands.`,
  ],
} satisfies Record<StoryEvent, (words: Words) => Six>;

export function lineFor(event: StoryEvent, details: Details, seed: number): Line {
  if (!Number.isSafeInteger(seed)) throw new RangeError("Use an integer case seed.");
  const speaker = event === "warning" ? "Kevin" : event.startsWith("tape") ? "Toy" : "Boss";
  const chore = details.chore.trim().replace(/[.!?]+$/u, "");
  const words = {
    name: details.toyName.trim().replace(/[.!?]+$/u, ""),
    task: chore.charAt(0).toUpperCase() + chore.slice(1),
    item: details.proofObject,
  };
  const choices = variants[event](words);
  let text = choices[Math.abs(seed) % choices.length]!;
  if (event === "joined") text += " Send proof to win them back.";
  if (event === "failed" || event === "refused") text += " No try used.";
  return { speaker, text: speaker === "Kevin" ? text.toLowerCase() : text };
}
