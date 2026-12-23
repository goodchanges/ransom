import { expect, it } from "vitest";
import { cameraFrame } from "../src/components/tapeScene";
import { englishVoice } from "../src/components/useSpeech";
import { samples } from "../src/samples";

const size = { width: 1280, height: 720 };
const tapes = [1, 2, 3] as const;
const times = [0, 750, 2180, 2510, 2580, 2720, 3100, 4090, 7530];

it("selects an English voice, preferring the user's English default", () => {
  const french = { lang: "fr-FR", default: true };
  const british = { lang: "en-GB", default: false };
  const fallback = { lang: "EN_us", default: true };
  expect(englishVoice([])).toBeUndefined();
  expect(englishVoice([french, { lang: "eng", default: false }])).toBeUndefined();
  expect(englishVoice([french, british])).toBe(british);
  expect(englishVoice([british, fallback])).toBe(fallback);
  expect(englishVoice([{ lang: "en", default: false }])?.lang).toBe("en");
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

it("leaves room for the sign and toast beside each sample face throughout the zoom", () => {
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

it("keeps even an off-centre upload clear of the paper props", () => {
  for (const tape of tapes) for (const ms of times) {
    for (const x of [0.04, 0.5, 0.96]) {
      const mouth = { x, y: 0.9, width: 0.06 };
      const shot = cameraFrame(size, mouth, undefined, tape, ms);
      expect(shot.insetLeft).toBeGreaterThanOrEqual(0.25);
      if (tape === 3) expect(shot.insetTop).toBeGreaterThanOrEqual(0.16);
      const centre = (mouth.x * size.width - shot.x) / shot.width;
      expect(centre).toBeGreaterThan(0.45);
      expect(centre).toBeLessThan(0.7);
    }
  }
});
