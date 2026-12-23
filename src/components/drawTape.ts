export type Mouth = { x: number; y: number; width: number };

const clamp = (n: number, max: number) => Math.max(0, Math.min(n, max));

// Offset a little of the red channel. Composite once at load time so we
// never have to read pixels from a cross-origin photo or filter every frame.
export function filmStock(image: HTMLImageElement) {
  const photo = document.createElement("canvas");
  photo.width = image.naturalWidth;
  photo.height = image.naturalHeight;
  const ctx = photo.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = "#00ffff";
  ctx.fillRect(0, 0, photo.width, photo.height);
  const red = photo.cloneNode() as HTMLCanvasElement;
  const tint = red.getContext("2d")!;
  tint.drawImage(image, 0, 0);
  tint.globalCompositeOperation = "multiply";
  tint.fillStyle = "#f00";
  tint.fillRect(0, 0, red.width, red.height);
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(red, 1, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 0.68;
  ctx.drawImage(image, 0, 0);
  return photo;
}

// Work in units of one mouth width, centred on the cut. The lower jaw
// really is the strip of photo that used to be directly below the lip.
function flap(ctx: CanvasRenderingContext2D, photo: HTMLCanvasElement, mouth: Mouth, open: number) {
  const width = mouth.width * photo.width;
  const drop = open * 0.33;
  ctx.save();
  ctx.translate(photo.width * mouth.x, photo.height * mouth.y);
  ctx.scale(width, width);

  ctx.beginPath();
  ctx.moveTo(-0.5, -0.012);
  ctx.lineTo(0.13, -0.025);
  ctx.lineTo(0.5, 0.005);
  ctx.lineTo(0.48, drop + 0.03);
  ctx.lineTo(-0.48, drop + 0.035);
  ctx.fillStyle = "#1d0c11";
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(0.065, drop, 0.30, drop * 0.34, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = "#a3373c";
  ctx.fill();

  ctx.translate(0, drop);
  ctx.rotate(-0.038 * open);
  ctx.beginPath();
  ctx.moveTo(-0.5, 0);
  ctx.lineTo(0.11, -0.01);
  ctx.lineTo(0.5, 0.01);
  ctx.lineTo(0.475, 0.31);
  ctx.lineTo(0.36, 0.41);
  ctx.lineTo(-0.34, 0.395);
  ctx.lineTo(-0.47, 0.325);
  ctx.closePath();
  ctx.strokeStyle = "rgba(20, 6, 0, 0.48)";
  ctx.lineWidth = 0.028;
  ctx.stroke();
  ctx.clip();
  ctx.drawImage(photo, -mouth.x / mouth.width, -mouth.y * photo.height / width,
    photo.width / width, photo.height / width);
  ctx.strokeStyle = "rgba(255, 247, 204, 0.8)";
  ctx.lineWidth = 0.018;
  ctx.stroke();
  ctx.restore();
}

export function drawTape(
  canvas: HTMLCanvasElement, photo: HTMLCanvasElement, mouth: Mouth,
  frameWidth: number, ms: number, open: number,
) {
  const ctx = canvas.getContext("2d")!;
  const s = ms / 1000;
  const ramp = (start: number, length: number) => clamp((s - start) / length, 1);
  // Kevin goes too far with the zoom rocker, then backs off.
  const zoom = 1 + 0.16 * ramp(2.13, 0.38) - 0.08 * ramp(2.72, 0.19);
  const width = Math.min(photo.width * frameWidth, photo.height * 16 / 9) / zoom;
  const height = width * 9 / 16;
  const dx = Math.sin(2.9 * s) * 0.009 + Math.sin(8 * s) * 0.0022;
  const dy = Math.sin(4.5 * s) * 0.011 + Math.sin(12.8 * s) * 0.003;
  const left = clamp(mouth.x * photo.width - width * (0.50 + dx), photo.width - width);
  // Keep the entire flap above the captions, including at peak zoom.
  const anchor = Math.max(0.42, Math.min(0.55, 0.65 - 1.16 * mouth.width * photo.width / width));
  const top = clamp(mouth.y * photo.height - height * (anchor + dy), photo.height - height);
  ctx.save();
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.translate(-left, -top);
  ctx.drawImage(photo, 0, 0);
  if (open > 0.025) flap(ctx, photo, mouth, open);
  ctx.restore();

  const focus = ramp(3.93, 0.16) - ramp(4.1, 0.25);
  canvas.style.filter = focus > 0 ? `blur(${focus * 0.52}cqw)` : "";
}
