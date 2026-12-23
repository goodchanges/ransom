import { expect, it } from "vitest";
import { cameraFrame } from "../src/components/tapeScene";
import { castVoices } from "../src/components/useSpeech";
import { teddyCrops } from "../src/labCrops";
import { samples } from "../src/samples";

const size = { width: 1280, height: 720 };
const tapes = [1, 2, 3] as const;
const times = [0, 750, 2180, 2510, 2580, 2720, 3100, 4090, 7530];

it("casts distinct English voices and falls back to the English default", () => {
  const french = { lang: "fr-FR", default: true };
  const british = { lang: "en-GB", default: false };
  const fallback = { lang: "EN_us", default: true };
  expect(castVoices([])).toBeUndefined();
  expect(castVoices([french, { lang: "eng", default: false }])).toBeUndefined();
  expect(castVoices([french, british])).toEqual({ Toy: british, Kevin: british, Boss: british });
  expect(castVoices([british, fallback])).toEqual({ Toy: british, Kevin: fallback, Boss: fallback });
  const third = { lang: "en-IN", default: false };
  expect(castVoices([french, british, fallback, third])).toEqual({ Toy: third, Kevin: british, Boss: fallback });
  const local = { ...british, localService: true };
  expect(castVoices([fallback, local, third])?.Toy).toBe(local);
  expect(castVoices([{ lang: "en", default: false }])?.Toy.lang).toBe("en");
});

it("lets Kevin bump a full photograph and a paper print without changing the zoom", () => {
  for (const { width, height, mouth } of teddyCrops) {
    const photo = { width, height };
    const before = cameraFrame(photo, mouth, undefined, 3, 2200);
    const jolted = cameraFrame(photo, mouth, undefined, 3, 2200, 1);
    expect(jolted.width).toBe(before.width);
    expect(jolted.print?.cy ?? jolted.y).not.toEqual(before.print?.cy ?? before.y);
  }
});

it("settles the camera progressively across the three recordings", () => {
  const { mouth, frameWidth } = samples[1];
  const motion = tapes.map(n => {
    const start = cameraFrame(size, mouth, frameWidth, n, 0);
    const drift = cameraFrame(size, mouth, frameWidth, n, 750);
    const zoom = cameraFrame(size, mouth, frameWidth, n, 2580);
    return { pan: Math.abs(drift.x - start.x) / start.width, zoom: start.width / zoom.width - 1 };
  });
  for (const key of ["pan", "zoom"] as const) {
    expect(motion[0]![key]).toBeGreaterThan(motion[1]![key]);
    expect(motion[1]![key]).toBeGreaterThan(motion[2]![key] * 3);
    expect(motion[2]![key]).toBeLessThan(0.02);
  }
});

it.each(samples)("keeps $name's open jaw above the caption even at peak zoom", sample => {
  const { mouth, frameWidth } = sample;
  for (const tape of tapes) for (const ms of times) {
    const shot = cameraFrame(size, mouth, frameWidth, tape, ms);
    const lip = (mouth.y * size.height - shot.y) / shot.height;
    const width = mouth.width * size.width / shot.width;
    expect(width * shot.drop * 316).toBeGreaterThanOrEqual(15);
    expect(lip + (shot.drop + 0.42) * width * 16 / 9).toBeLessThan(0.71);
  }
});

it("leaves room for the sign and pancakes beside each sample face throughout the zoom", () => {
  // Approximate outer edges of the heads in the 1280px source photos.
  const heads = [554, 449, 588];
  for (const [i, sample] of samples.entries()) {
    for (const tape of tapes) {
      for (let ms = 0; ms <= 10_000; ms += 10) {
        const shot = cameraFrame(size, sample.mouth, sample.frameWidth, tape, ms);
        if ((heads[i]! - shot.x) / shot.width <= 0.25) {
          throw new Error(`${sample.name}, tape ${tape}, ${ms}ms encroaches on the left margin`);
        }
      }
    }
  }
});

it("keeps Mr. Buttons' cut above the scarf and opens about as far as the robot", () => {
  const [robot, teddy] = samples;
  expect(teddy.mouth.width).toBeLessThan(0.081);
  const opening = [robot, teddy].map(({ mouth, frameWidth }) =>
    mouth.width / frameWidth * cameraFrame(size, mouth, frameWidth, 1, 0).drop);
  expect(opening[1]! / opening[0]!).toBeGreaterThan(0.9);
});

it.each(samples)("fills the frame from the $name photo with only a mouth marker", ({ mouth }) => {
  for (const tape of tapes) for (const ms of times) {
    const shot = cameraFrame(size, mouth, undefined, tape, ms);
    expect(shot.print).toBeNull();
    expect(shot.x).toBeGreaterThanOrEqual(0);
    expect(shot.y).toBeGreaterThanOrEqual(0);
    expect(shot.x + shot.width).toBeLessThanOrEqual(size.width);
    expect(shot.y + shot.height).toBeLessThanOrEqual(size.height);
    expect(shot.width / shot.height).toBeCloseTo(16 / 9);
    const centre = (mouth.x * size.width - shot.x) / shot.width;
    const lip = (mouth.y * size.height - shot.y) / shot.height;
    const gap = mouth.width * size.width / shot.width;
    expect(centre).toBeCloseTo(0.6, 1);
    expect(centre - 2.2 * gap).toBeGreaterThanOrEqual(0.25);
    expect(centre + 2.2 * gap).toBeLessThan(1);
    expect(lip - gap * 16 / 9).toBeGreaterThan(0.16);
    expect(lip + (shot.drop + 0.42) * gap * 16 / 9).toBeLessThan(0.71);
  }
});

it("uses the available field of view instead of forcing a print at the zoom boundary", () => {
  const mouth = { x: 0.42, y: 0.5, width: 0.1 };
  for (const tape of tapes) for (const ms of times) {
    const shot = cameraFrame(size, mouth, undefined, tape, ms);
    expect(shot.print).toBeNull();
    expect(shot.x).toBeGreaterThanOrEqual(0);
    expect((mouth.x * size.width - shot.x - 2.2 * mouth.width * size.width) / shot.width)
      .toBeGreaterThanOrEqual(0.25 - 1e-9);
  }
});

it.each([
  { name: "portrait", width: 410, height: 720, x: 205, y: 277 },
  { name: "left", width: 848, height: 477, x: 216, y: 277 },
  { name: "right", width: 848, height: 477, x: 680, y: 277 },
  { name: "tight", width: 1000, height: 600, x: 320, y: 260 },
])("keeps the $name print clear of props and captions throughout the tape", photo => {
  const mouth = { x: photo.x / photo.width, y: photo.y / photo.height, width: 87 / photo.width };
  for (const tape of tapes) for (const ms of times) {
    const shot = cameraFrame(photo, mouth, undefined, tape, ms);
    expect(shot.print).not.toBeNull();
    const print = shot.print!;
    expect(shot.x).toBeGreaterThanOrEqual(0);
    expect(shot.y).toBeGreaterThanOrEqual(0);
    expect(shot.x + shot.width).toBeLessThanOrEqual(photo.width);
    expect(shot.y + shot.height).toBeLessThanOrEqual(photo.height);
    expect(print.width / print.height).toBeCloseTo(shot.width / shot.height);
    const tilt = Math.abs(Math.sin(print.angle));
    expect(tilt).toBeGreaterThan(0);
    expect(print.cy - print.height / 2 - tilt * print.width / 2 - 10).toBeGreaterThan(0);
    expect(print.cx + print.width / 2 + tilt * print.height / 2 + 10).toBeLessThan(700);
    expect(print.cx - print.width / 2 - tilt * print.height / 2 - 10).toBeGreaterThan(200);
    const scale = print.width / shot.width;
    const offsetX = photo.x - shot.x - shot.width / 2;
    const offsetY = photo.y - shot.y - shot.height / 2;
    const lip = print.cy + scale * (offsetY * Math.cos(print.angle) + offsetX * Math.sin(print.angle));
    expect(lip + (shot.drop + 0.42) * 87 * scale).toBeLessThan(0.71 * 450);
    expect(lip - 87 * scale).toBeGreaterThan(0.16 * 450);
  }
});

it.each(teddyCrops)("maps the $name lab crop back to the same lip and keeps a stable layout", crop => {
  const teddy = samples[1].mouth;
  expect(crop.mouth.x * crop.width + crop.x).toBeCloseTo(teddy.x * size.width);
  expect(crop.mouth.y * crop.height + crop.y).toBeCloseTo(teddy.y * size.height);
  expect(crop.mouth.width * crop.width).toBeCloseTo(teddy.width * size.width);
  for (const tape of tapes) for (const ms of times) {
    const shot = cameraFrame(crop, crop.mouth, undefined, tape, ms);
    expect(shot.print === null).toBe(crop.name === "Landscape");
  }
});

it("limits the crop to the whole photo even when both placement ranges have spare room", () => {
  const mouth = { x: 0.6, y: 0.48, width: 0.14 };
  for (const tape of tapes) {
    const shot = cameraFrame(size, mouth, undefined, tape, 0);
    expect(shot.print).toBeNull();
    expect(shot.width).toBeLessThanOrEqual(size.width);
    expect(shot.height).toBeLessThanOrEqual(size.height);
    expect(cameraFrame(size, { ...mouth, width: 0.153 }, undefined, tape, 0).print).not.toBeNull();
  }
});
