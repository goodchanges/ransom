# Telegram phone checks

## Three-minute demo

Use a private chat with no active case. The [live site](https://mild-civet-131.convex.site)
opens the production bot through the **Telegram** button. Use a separate
bot for a development test. Send each reply as its own message. Photon
retains message records after STOP. This test needs no uploads from the
player and makes no Groq requests. Start the timer at the opening picture.
The times below are targets. Allow for delivery delays.

| When | Action and expected result |
|---|---|
| Setup | Tap **Start** if prompted, or send **/start**. The last line offers the 90-second game. Send **DEMO**. If **DEMO** is the first message in a fresh chat, expect the introduction before the teddy photo. Check for the spoon request, tape link and three filenames. |
| 0–20 s | Send **demo!** once more. The case should keep its original clock. Reply **1** and wait for the recorded messy-desk verdict. Then reply **2** for the missing spoon. Leave HONOUR unused. |
| 22½–77 s | Stay quiet. Expect a line starting with **Kevin:** around 22½ s, tape 2 with a picture at 45 s, another Kevin line at 63 s and tape 3 with a picture at 76½ s. |
| 90–115 s | Wait for “joined the gang”. Check the picture and open the link to see membership card 003. Return to the chat and reply **3**. Expect a recorded win-back with the teddy picture. |
| 115–175 s | Start another **DEMO** and send **Stop.** as soon as the new picture arrives. Open that case link. It should say the case expired. Wait 30 seconds and check that Kevin stays quiet. |

To check for duplicate replies, send **STATUS** once after the opening
and expect one status reply. A scheduled Kevin message can arrive nearby.
Report missing pictures, unexpected order, duplicates and any reply that
failed. Do not share private links or identifiers.

## Ten-minute real game

This optional test uses live Groq photo checks. Start with no active case.
Have a toy and a small chore ready. A tidy desk works well. Leave people,
pets, personal papers and readable screens out of both photos. Send photos
as photos. Photon retains message records even after STOP.

Start the timer at the ransom note. Allow about a minute for setup first. If a reply is delayed, send STATUS once instead of resending a photo.

| When | What to do | What to check |
|---|---|---|
| Setup | On the home page, tap **Telegram** (**Play on Telegram** on desktop). Tap **Start** or send **/start**. Read the notice, then send a toy photo. | The bot explains the game and privacy first, checks the toy and suggests a name. |
| Setup | Use three separate messages. Reply **YES** or type a name. Send **Clean my desk**. Then send **15 minutes**. | You get one opening note with your toy, a random proof object and a link. No zone question for a duration. |
| 0–1 min | Open the case link and play tape 1. Return to Telegram and send STATUS. | The name, requested object and time agree. The link is view-only. |
| 1–7½ min | Leave the chat quiet and finish the chore. Get the requested object. | Kevin sends an aside near 3 min 45 s. A second tape should arrive near 7 min 30 s with a link. |
| 7½–9 min | Open tape 2. Send a fresh proof photo of the finished chore with the object visible. | Read the verdict. A rejection should explain what is missing. A failed check costs no try. |
| Before 10 min | Send STOP. Reopen the original link. | The case is gone. No further reminders should arrive. |

Report whether the picture and caption appeared, the approximate times of the silent messages, the verdict and what STOP did. Include the step where anything went wrong. Keep the photos, case links, codes and chat identifiers private.
