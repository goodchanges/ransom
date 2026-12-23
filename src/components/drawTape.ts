import { cameraFrame, type Mouth, type TapeNumber } from "./tapeScene";

// Offset a little of the red channel. Composite once at load time so we
// never have to read pixels from a cross-origin photo or filter every frame.
export function filmStock(image: HTMLImageElement, tape: TapeNumber) {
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
  if (tape !== 2) {
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = tape === 1 ? "#a0c6e5" : "#ffe9be";
    ctx.fillRect(0, 0, photo.width, photo.height);
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = tape === 1 ? "#031229" : "#421800";
    ctx.fillRect(0, 0, photo.width, photo.height);
  }

  // Out-of-focus backing for the margins of an uncalibrated upload.
  const backing = document.createElement("canvas");
  backing.width = 12;
  backing.height = 7;
  backing.getContext("2d")!.drawImage(photo, 0, 0, 12, 7);
  return { photo, backing };
}

// Work in units of one mouth width, centred on the cut. The lower jaw
// really is the strip of photo that used to be directly below the lip.
function flap(ctx: CanvasRenderingContext2D, photo: HTMLCanvasElement, mouth: Mouth, drop: number) {
  const width = mouth.width * photo.width;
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
  ctx.rotate(-0.085 * drop);
  ctx.beginPath();
  ctx.moveTo(-0.5, 0);
  ctx.lineTo(0.11, -0.01);
  ctx.lineTo(0.5, 0.01);
  ctx.lineTo(0.475, 0.27);
  ctx.lineTo(0.36, 0.35);
  ctx.lineTo(-0.34, 0.34);
  ctx.lineTo(-0.47, 0.28);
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
  canvas: HTMLCanvasElement, stock: ReturnType<typeof filmStock>, mouth: Mouth,
  frameWidth: number | undefined, tape: TapeNumber, ms: number, open: number,
) {
  const { photo, backing } = stock;
  const { x, y, width, height, drop, focus, insetLeft, insetTop } =
    cameraFrame(photo, mouth, frameWidth, tape, ms);
  const ctx = canvas.getContext("2d")!;
  ctx.save();
  if (insetLeft || x < 0 || y < 0 || x + width > photo.width || y + height > photo.height) {
    ctx.drawImage(backing, 0, 0, canvas.width, canvas.height);
    ctx.beginPath();
    ctx.rect(canvas.width * insetLeft, canvas.height * insetTop, canvas.width, canvas.height);
    ctx.clip();
  }
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.translate(-x, -y);
  ctx.drawImage(photo, 0, 0);
  if (open > 0.025) flap(ctx, photo, mouth, open * drop);
  ctx.restore();
  canvas.style.filter = focus > 0 ? `blur(${focus * 0.52}cqw)` : "";
}
