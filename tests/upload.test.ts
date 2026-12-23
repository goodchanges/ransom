import { expect, it } from "vitest";
import { durationForChoice, photoSize, positionMouth } from "../src/upload";

it("limits either edge to 1280 pixels, keeps the aspect ratio and never upscales", () => {
  expect(photoSize(4032, 3024)).toEqual({ width: 1280, height: 960 });
  expect(photoSize(3024, 4032)).toEqual({ width: 960, height: 1280 });
  expect(photoSize(350, 120)).toEqual({ width: 350, height: 120 });
  expect(photoSize(9999, 1)).toEqual({ width: 1280, height: 1 });
});

it("scales browser proofs to a 768px long side without shrinking the tape or enlarging a small photo", () => {
  expect(photoSize(1280, 720, 768)).toEqual({ width: 768, height: 432 });
  expect(photoSize(720, 1280, 768)).toEqual({ width: 432, height: 768 });
  expect(photoSize(480, 720, 768)).toEqual({ width: 480, height: 720 });
  expect(photoSize(1280, 720)).toEqual({ width: 1280, height: 720 });
});

it("keeps the entire mouth on the image, including after widening it", () => {
  expect(positionMouth({ x: -0.1, y: 2, width: 0.08 })).toEqual({ x: 0.04, y: 1, width: 0.08 });
  expect(positionMouth({ x: 0.99, y: -1, width: 0.2 })).toEqual({ x: 0.9, y: 0, width: 0.2 });
});

it("offers a demo and a real hour without needing a device clock", () => {
  expect(durationForChoice("90-second try")).toBe(90_000);
  expect(durationForChoice("1 hour")).toBe(3_600_000);
  expect(durationForChoice("Tonight")).toBeUndefined();
  expect(durationForChoice("Tomorrow")).toBeUndefined();
});

it("uses the next local midnight or the following one from server time", () => {
  const now = new Date(2026, 11, 31, 19, 42, 33, 234).getTime();
  expect(durationForChoice("Tonight", now + 0.7)).toBe(new Date(2027, 0, 1).getTime() - now);
  expect(durationForChoice("Tomorrow", now)).toBe(new Date(2027, 0, 2).getTime() - now);
  expect(durationForChoice("Tonight", now + 2000)).toBe(new Date(2027, 0, 1).getTime() - now - 2000);
});

it("does not silently move a too-late tonight to tomorrow", () => {
  const cutoff = new Date(2026, 11, 24, 23, 45).getTime();
  expect(durationForChoice("Tonight", cutoff)).toBe(900_000);
  expect(durationForChoice("Tonight", cutoff + 1)).toBeUndefined();
  expect(durationForChoice("Tomorrow", cutoff + 1)).toBeGreaterThan(900_000);
});
