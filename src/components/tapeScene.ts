export type TapeNumber = 1 | 2 | 3;
export type Mouth = { x: number; y: number; width: number };

// The camera moves behind the stationery. Coordinates of the crop are in
// source pixels. The inset and the jaw drop are fractions of frame and lip.
export function cameraFrame(
  photo: { width: number; height: number }, mouth: Mouth,
  frameWidth: number | undefined, tape: TapeNumber, ms: number,
) {
  const s = ms / 1000;
  const ramp = (start: number, length: number) => Math.max(0, Math.min(1, (s - start) / length));
  const shake = { 1: 1, 2: 0.46, 3: 0.08 }[tape];
  const zoom = 1 + shake * (0.16 * ramp(2.13, 0.38) - 0.08 * ramp(2.72, 0.19));
  const dx = shake * (Math.sin(2.9 * s) * 0.013 + Math.sin(8 * s) * 0.003);
  const dy = shake * (Math.sin(4.5 * s) * 0.011 + Math.sin(12.8 * s) * 0.003);

  // Pull back on the last tape to make room for the bunting.
  const crop = frameWidth ?? Math.max(0.18, mouth.width * 8);
  const base = Math.max(crop, mouth.width * 6) * (tape === 3 ? 1.16 : 1);
  const width = photo.width * base / zoom;
  const height = width * 9 / 16;
  // A narrower strip can drop further without cutting deeper into the toy.
  const drop = Math.min(0.58, 0.054 * base / mouth.width);
  const chin = mouth.width * photo.width / height * (drop + 0.42);
  const anchor = Math.min(0.55, 0.69 - chin);
  const calibrated = frameWidth !== undefined;
  const x = mouth.x * photo.width - width * ((calibrated ? 0.55 : 0.6) + dx);
  const y = mouth.y * photo.height - height * (anchor + dy);
  // Only the three pre-framed samples have known clear space at the edges.
  // For uploads reserve the prop area outside the sharp photo entirely.
  return {
    x, y, width, height, drop,
    insetLeft: calibrated ? 0 : 0.25,
    insetTop: !calibrated && tape === 3 ? 0.16 : 0,
    focus: shake * (ramp(3.93, 0.16) - ramp(4.1, 0.25)),
  };
}
