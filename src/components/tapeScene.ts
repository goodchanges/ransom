export type TapeNumber = 1 | 2 | 3;
export type Mouth = { x: number; y: number; width: number };

type Size = { width: number; height: number };
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));

// Crop a head-and-shoulders print from real pixels. Its destination uses the
// same 800 × 450 coordinates as the signs. The whole print moves as one.
function paperFrame(photo: Size, mx: number, my: number, lip: number,
  zoom: number, dx: number, dy: number, focus: number) {
  const width = Math.min(photo.width, lip * 6.35);
  const height = Math.min(photo.height, lip * 5);
  const x = clamp(mx - width / 2, 0, photo.width - width);
  const y = clamp(my - height * 0.56, 0, photo.height - height);
  // Allow space for the tilt, mounting tape, and the camcorder indicators.
  const scale = Math.min(400 / width, 316 / height, 194 / Math.max(1, my - y), 220 / Math.max(1, y + height - my))
    * (1 + (zoom - 1) * 0.36);
  const w = width * scale;
  const h = height * scale;
  // Keep the tilted white border to the right of the left quarter.
  const cx = clamp(476 - (mx - x - width / 2) * scale, 238 + w / 2, 666 - w / 2);
  const cy = clamp(225 - (my - y - height / 2) * scale, 40 + h / 2, 382 - h / 2);
  return {
    x, y, width, height, focus, drop: 0.56,
    print: { cx: cx + dx * 600, cy: cy + dy * 400, width: w, height: h,
      angle: width < height ? -0.053 : 0.044 },
  };
}

// All source rectangles are in photo pixels. Pick the layout from the room
// available before zoom so the print can't appear or vanish mid-sentence.
export function cameraFrame(
  photo: Size, mouth: Mouth, frameWidth: number | undefined, tape: TapeNumber, ms: number, bump = 0,
) {
  const s = ms / 1000;
  const ramp = (start: number, length: number) => Math.max(0, Math.min(1, (s - start) / length));
  const shake = { 1: 1, 2: 0.46, 3: 0.08 }[tape];
  const zoom = 1 + shake * (0.16 * ramp(2.13, 0.38) - 0.08 * ramp(2.72, 0.19));
  const dx = 0.014 * bump + shake * (Math.sin(2.9 * s) * 0.013 + Math.sin(8 * s) * 0.003);
  const dy = -0.021 * bump + shake * (Math.sin(4.5 * s) * 0.011 + Math.sin(12.8 * s) * 0.003);

  const focus = shake * (ramp(1.05, 0.16) - ramp(1.22, 0.25));
  const mx = mouth.x * photo.width;
  const my = mouth.y * photo.height;
  const lip = mouth.width * photo.width;
  const pullback = tape === 3 ? 1.16 : 1;
  const calibrated = frameWidth !== undefined;
  let base: number;
  let width: number;
  if (calibrated) {
    base = Math.max(frameWidth, mouth.width * 6) * pullback;
    width = Math.min(photo.width * base / zoom, photo.width, photo.height * 16 / 9);
  } else {
    // Allow the lip to sit at 58–64% across and 46–50% down. Even at
    // maximum zoom, leave 2.2 lip widths clear of the prop area on the left.
    const room = Math.min(photo.width, photo.height * 16 / 9,
      mx / 0.58, (photo.width - mx) / 0.36,
      my / 0.46 * 16 / 9, (photo.height - my) / 0.5 * 16 / 9);
    const minimum = 2.2 * lip / (0.58 - 0.25);
    if (room < minimum) return paperFrame(photo, mx, my, lip, zoom, dx, dy, focus);
    const start = Math.min(room, Math.max(photo.width * 0.18, lip * 8) * pullback);
    base = start / photo.width;
    width = Math.max(minimum, start / zoom);
  }
  const height = width * 9 / 16;
  const drop = Math.min(0.58, 0.054 * base / mouth.width);
  const chin = lip / height * (drop + 0.42);
  const anchor = Math.min(0.55, 0.69 - chin);
  const x = clamp(mx - width * ((calibrated ? 0.55 : 0.6) + dx), 0, photo.width - width);
  const y = clamp(my - height * (anchor + dy), 0, photo.height - height);
  return { x, y, width, height, drop, focus, print: null };
}
