# Photon Beta and Telegram experiment

Tested on 23 December 2026 in one private Telegram chat on the Convex
development deployment. The checks used `@photon-ai/convex` 0.3.1 with
webhook API version `2026-07-01`. The tester reported the visible replies.
Read-only checks of the component's inbound and outbox rows confirmed the
test markers, types, send status and timing without printing private values.

## Initial echo experiment

| Test | Observation |
| --- | --- |
| Text | A plain-text `ping` produced the game notice and the echoed word. |
| Photo | A single attachment downloaded as `image/jpeg`, 132,223 bytes. |
| Photo with caption | A single attachment downloaded as `image/jpeg`, 148,947 bytes. The caption matched the test phrase at `content.metadata.caption.text`, with format `plain`. |
| Start link | A test invitation produced plain text `/start` followed by the test code in `content.text`. Two matching inputs were recorded. Both were echoed with the code intact. |
| Scheduled message | The outbox marked one follow-up sent without a turn ID. The tester received it between the photo replies. |
| Web link | The follow-up contained `https://buildbreak.sh` on its own line in plain text. The tester could tap it and saw no preview in this chat. |

The follow-up was queued 60.290 seconds after the incoming ping was stored
and marked sent at 60.871 seconds. The echo was marked sent at 0.967 seconds,
so the two sends were **59.904 seconds apart**. The tester described the
follow-up as appearing instantly. These timestamps measure server sends.
We have no device display timestamps to reconcile that difference.

## Observed photo shape

These are the field names and types seen in the two incoming messages
(`args.messages[0]`). Actual values are omitted. Empty objects were empty
in these samples. This describes the two observations, not a general schema.

```ts
type PhotoMessage = {
  content: {
    attachmentId: string
    type: string
    metadata?: { caption: { format: string, text: string } }
  }
  createdAt: string
  deletedAt: null
  id: string
  metadata: {}
  platform: string
  projectId: string
  receivedBy: {
    details: { resourceId: string }
    handle: string
    id: string
    kind: string
    metadata: {}
    platform: string
    projectId: string
  }
  sentBy: {
    details: {}
    handle: string
    id: string
    kind: string
    metadata: { displayName: string }
    platform: string
    projectId: string
  }
  space: {
    details: {}
    id: string
    kind: string
    metadata: {}
    participantIds: string[]
    platform: string
    projectId: string
  }
  status: string
  timestamps: { receivedAt: string }
  updatedAt: string
}
```

Both messages had `content.type` equal to `attachment`. Only the captioned
photo had `content.metadata`. Neither message had a `parts` array. A grouped
message is covered separately by a synthetic test.

## Notes against AGENTS.md

- The tested route, event, webhook version, attachment endpoint and scheduled
  sends matched the project notes. The current game parses invitation codes
  from plain text and ignores commands inside photo captions. The bot
  username lives in `convex/lib/telegramLines.ts`.
- In addition to bearer authentication, the experiment sent
  `Photon-Version: 2026-07-01` on downloads. Both real photos succeeded on
  the first attempt. Only local tests exercised the [not-ready response](https://photon.codes/docs/beta/api-reference/attachments/download-attachment),
  the numeric `Retry-After` delay and the three-attempt limit.
- Both files were stored, read back and deleted. A check of Convex file
  storage found zero files left from the test window. The original experiment
  checked image type, signature and size. The game now re-encodes incoming
  photos and sends them to Groq for visual checks.
- The temporary structure logger was removed and the development deployment
  updated. The [Photon component](https://photon.codes/docs/beta/integrations/convex)
  retains message records separately and stores send credentials in its
  configuration table. Restrict access to deployment data.

## Step 7 development checks on 24 December 2026

The game replaces the echo handler. The component can queue an attachment
but has no file upload method. The [Photon upload endpoint](https://photon.codes/docs/beta/api-reference/attachments/upload-attachment)
accepts a multipart/related request with JSON metadata followed by JPEG
bytes. The caption goes in the attachment's metadata. The component
does not need a turn ID for these scheduled sends.

Convex development uploaded the bundled teddy and queued one captioned
picture to the original private test chat. The Photon outbox marked it
sent on the first attempt, 731 ms after enqueue. That interval excludes
upload time. The outbox cannot confirm what was visible on the phone.

[Photon's Telegram guide](https://photon.codes/docs/beta/messaging/telegram)
limits outgoing messages to existing private chats outside topics.
The bot records a group refusal once and attempts one polite reply.
Group delivery is unsupported. No group can create a case or submit a photo.

A development query before rollout found no existing real cases to backfill.
Real cases now schedule removal 30 days after the deadline. The development
site served both the home page and a deep case route at 360×740 and
1366×768 in Chrome. The browser test intercepted the Telegram navigation
after checking its destination and single-use code format.

### Private phone game

The tester confirmed the bundled Mr. Buttons picture and caption, then
received one opening picture with a caption and link for their toy. The
case asked for a banana. The tester sent the bundled sample files as
Telegram photos, so these were fresh checks of sample images. The bot
rejected `proof-clean.jpg` for the missing banana. It rejected
`proof-messy.jpg` for both the unfinished chore and the missing banana.
HONOUR freed the toy. STOP was acknowledged and the old link showed an
expired case. The tester saw no duplicate messages.

The development outbox marked all 15 game messages sent. These elapsed
times use the opening send as zero and measure server sends only.

| Event | Seconds after opening |
|---|---:|
| Kevin's aside | 224.764 |
| Tape 2 attachment | 450.495 |
| HONOUR release attachment | 538.926 |
| STOP acknowledgement | 557.605 |

After STOP, development had no linked Telegram cases, channel rows,
staged toys or proof photo rows. The shared Groq counter showed three
reservations for the day. The temporary picture sender was removed.

A combined confirmation, chore and time became the toy name in this run.
The bot now quotes the proposed name and asks again when a reply starts
with a standalone YES or OK followed by more text. Tests cover the
reported sentence, mixed case, punctuation, newlines, Yesenia and Okapi.

This run lacked confirmation of tape 1 playback and phone receipt times for
Kevin and tape 2. Later demo runs confirmed playback. The release here was
via HONOUR. Automated tests cover photo acceptance, tape 3, late win-back
and the revised name prompt.

## Step 7 review follow-up

The [three-minute phone test](telegram-test.md) uses the site's bundled
Mr. Buttons and recorded desk choices. A Convex action uploads the fixed teddy
JPEG to Photon once per demo before the story clock starts. The same
attachment ID is used for the opening, tapes, membership and release.
No sample reply downloads a proof or reserves a Groq check. Sending an
actual photo still uses Groq.

Scheduled messages have no turn ID. The bot checks earlier event sequences
and the previous Photon outbox status before enqueueing the next demo
message. The current game stops waiting after ten seconds and skips stale
events if a newer message has overtaken them. It rechecks the chat, case
and ending on every retry. These guards control handoff to Photon. Network
and device lag can still affect when someone sees a message.

With simulated time, a nine-second upload left all 90 seconds available.
An out-of-order tape job waited for Kevin’s earlier event and a delayed
outbox entry. A missing upload fell back to text, and a late upload after
STOP could not start a game. Tests also covered a joined toy won back by
reply 3, punctuated commands, daily check exhaustion and automatic
24-hour deletion.

### Demo phone check

The tester reported tape playback, ordered messages with no duplicates,
pictures, a successful reply 3 and an expired link after `Stop.`. The
shared Groq counter stayed at three. After STOP there were no Telegram
case or channel rows.

In the first run, Photon marked Kevin's notes sent at 22.3 and 62.8
seconds after the opening. Tape 2 went out at 44.8 seconds. A repeated
DEMO kept the original clock. The first two recorded verdicts were sent
at 35.7 and 46.6 seconds. The recorded release was sent at 66.9 seconds.
A second demo opened at 79.6 seconds and its STOP was acknowledged at
92.1 seconds. These are server send times relative to the first opening.

The first phone report also mentioned tape 3, joining and a win-back.
The outbox for that run shows an on-time release before either later
milestone, with no matching tape 3 or membership send.

### Quiet demo follow-up

The tester waited for membership before replying 3 and confirmed the
tape 3 and membership pictures, win-back and STOP. No missing, late or
duplicate messages were reported. Photon marked one send for each of
the eight events below, in the same order. All five pictures used the
same teddy attachment. Times start at the opening outbox send. The
game clock starts a little earlier, at case creation.

| Event | Seconds after opening | Format |
|---|---:|---|
| Opening | 0 | Picture |
| Kevin's aside | 22.187 | Text |
| Tape 2 | 44.711 | Picture |
| Kevin's warning | 62.669 | Text |
| Tape 3 | 76.217 | Picture |
| Joined the gang | 89.749 | Picture |
| Recorded win-back | 101.247 | Picture |
| STOP acknowledgement | 114.512 | Text |

The daily Groq count was still three. No Telegram cases or channels
remained after STOP. This win-back used a recorded proof. Acceptance
of a fresh camera photo in Telegram remains untested.

## Production demo, 2026-12-24

The tester confirmed that only the production destination was enabled.
The introduction and pictures arrived in order without duplicates.
Tape 1 played on the phone. The link showed an expired case after STOP.
The outbox showed no further sends for at least 71 seconds.

The production deployment received four inputs. One STATUS produced one
reply on its turn. The scheduled Kevin message followed 0.3 seconds later.
During the same window development had zero incoming messages and zero
outgoing messages. All six links in the production outbox pointed to
`mild-civet-131.convex.site`.

Photon marked all ten sends successful on their first attempt. Times are
seconds from the opening outbox send, rounded to tenths. Phone delivery
can take longer. The player chose when to reply after membership.

| Event | Seconds | Format |
|---|---:|---|
| Game, privacy and STOP introduction | −0.8 | Text |
| Opening note, tape link and three choices | 0 | Picture |
| STATUS reply | 22.1 | Text |
| Kevin’s aside | 22.4 | Text |
| Tape 2 | 44.9 | Picture |
| Kevin’s warning | 62.9 | Text |
| Tape 3 | 76.4 | Picture |
| Joined the gang | 90.0 | Picture |
| Recorded win-back after reply 3 | 249.8 | Picture |
| STOP acknowledgement | 284.4 | Text |

After STOP the app held no cases, channels, events, checked toys or
proof photos. Photon keeps its own message records. Production used
zero Groq checks. Accepting a fresh Telegram photo remains untested.
