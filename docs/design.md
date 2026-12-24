# Ransom supermarket flyer

The toys are the offers. A chore pays for the toy. The headline is the only cut-out lettering on the page. Keep the rest of the flyer straight, flat and legible.

## Artwork and type

Use `public/note.svg` unchanged in the home heading. Its accessible text is “We have your teddy”. The masthead uses the bandit and the word Ransom. The toy cutouts in `src/Art.tsx` follow hand-picked polygon points in the original 1280×720 photos. A white bevel gives each cut a rough edge. A visitor’s own toy stays in its rectangular photo with a white border.

Archivo is self-hosted from `@fontsource-variable/archivo`. The preload and the font face point to one Latin WOFF2 with both width and weight axes. Its license ships with the site. Wait for the file’s metrics before positioning the controls. Set names, prices, chores and time at weight 900 and 62% width. Use normal width for reading. Keep the lettering in the supplied headline and the camcorder overlay.

## Palette and contrast

| Foreground | Background | Contrast |
| --- | --- | ---: |
| Ink #17150f | White #ffffff | 18.25∶1 |
| Ink | Lino #d3e5d9 | 13.89∶1 |
| Ink | Lino #e4efe7 | 15.47∶1 |
| Ink | Yellow #ffd800 | 13.10∶1 |
| Ink | Cyan #19b5d8 | 7.51∶1 |
| White | Red #d3180c | 5.38∶1 |
| Yellow, large type only | Red | 3.86∶1 |

The two green squares repeat on a 144px grid. The ink and white focus ring works over the light squares, dark controls and coloured offers. Keep actions at least 44px high. Hover strengthens the underline or outline, pressing adds an inset outline and unavailable actions have a visible disabled state. Avoid shadows, taped edges, tilted labels, divider dashes, extra icons and decorative motion.

## Pages

- **Home.** Set the headline and offer beside the real teddy tape. Four offers run across the bottom, with “Was yours. Now only” above the first price. Keep their buttons and the small print inside 1366×768. On a phone stack the pitch and tape above a two-column flyer. Keep the sample disclosure and the link back to an existing case.
- **Upload.** Use a yellow invitation and white privacy panel. In setup, let the visitor check the mouth in the tape preview and edit the name, chore and deadline. Keep the photo disclosures before the pickers.
- **Case.** Show a percentage and ten stamps from the live loyalty reading. Place “Offer ends in” in the red timer. Attach the yellow chore label to the tape. The Boss sends square ink messages and Kevin sends rounded cyan messages. Keep the recorded filenames and the accessible photo descriptions. A verdict sits above chat on desktop and above the proof choices on phones. Telegram readers get instructions for replying in the chat.
- **Endings.** Use one full-width yellow offer for a release. Keep the actual name and chore and distinguish an on-time release from a win-back. The red membership card keeps the proportions of an 85.6 × 53.98 mm card with a portrait, number 003 and barcode. Long names wrap inside it.
- **Papers.** A narrow white receipt uses solid rules and black barcode strokes. Printing removes the background, masthead and controls. The shared receipt uses only the fields its read-only query provides.
- **Sharing.** The 1200×630 JPEG combines the headline, teddy tape and price. Each deployment points its preview at its own artwork.

## Motion and checks

A lost stamp drops for 220 ms. A new chat message lands in 190 ms. The membership card arrives once in 220 ms. Keep existing history still. Disable these effects for reduced motion and retain the player’s still frame and timed captions.

Check 1366×768, 1920×1080, 768×1024 and 360×740. At the first and last sizes the verdict and all three proof photos must fit together. Exercise the name with two and 48 characters and the chore with 160. Check focus, closing dialogs with Escape, font loading, print and a read-only case. Review the link image without JavaScript.
