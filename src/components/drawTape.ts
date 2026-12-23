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

  return photo;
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

// Draw in the print's coordinate system so the cut and the photo cannot
// drift apart. The border, picture and corner tape share this transform.
function mountPrint(ctx: CanvasRenderingContext2D,
  print: NonNullable<ReturnType<typeof cameraFrame>["print"]>, tape: TapeNumber) {
  ctx.scale(ctx.canvas.width / 800, ctx.canvas.height / 450);
  ctx.fillStyle = { 1: "#89acb6", 2: "#f7d161", 3: "#f2b55b" }[tape];
  ctx.fillRect(0, 0, 800, 450);
  const { cx, cy, angle, width, height } = print;
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.translate(-width / 2, -height / 2);

  ctx.save();
  ctx.fillStyle = "#fffdf5";
  ctx.shadowColor = "#321e1266";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetX = 4;
  ctx.shadowOffsetY = 7;
  ctx.fillRect(-10, -10, width + 20, height + 24);
  ctx.restore();
}

function tapeCorners(ctx: CanvasRenderingContext2D, width: number, tape: TapeNumber) {
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side === -1 ? 16 : width - 16, 6);
    ctx.rotate(side * 0.5);
    ctx.scale(0.84, 0.86);
    ctx.fillStyle = tape === 1 ? "#ffdc39d9" : "#62dcdedb";
    ctx.beginPath();
    ctx.moveTo(-51, -14);
    ctx.lineTo(50, -15);
    ctx.lineTo(46, -5);
    ctx.lineTo(51, 4);
    ctx.lineTo(49, 15);
    ctx.lineTo(-52, 14);
    ctx.lineTo(-48, 7);
    ctx.lineTo(-52, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ffffff60";
    ctx.fillRect(-47, -10, 93, 2);
    ctx.restore();
  }
}

export function drawTape(
  canvas: HTMLCanvasElement, photo: HTMLCanvasElement, mouth: Mouth,
  frameWidth: number | undefined, tape: TapeNumber, ms: number, open: number, bump: number,
) {
  const { x, y, width, height, drop, focus, print } =
    cameraFrame(photo, mouth, frameWidth, tape, ms, bump);
  const ctx = canvas.getContext("2d")!;
  ctx.save();
  if (print) mountPrint(ctx, print, tape);
  ctx.save();
  if (print) {
    ctx.beginPath();
    ctx.rect(0, 0, print.width, print.height);
    ctx.clip();
  }
  const target = print ?? canvas;
  ctx.scale(target.width / width, target.height / height);
  ctx.translate(-x, -y);
  ctx.drawImage(photo, 0, 0);
  if (open > 0.025) flap(ctx, photo, mouth, open * drop);
  ctx.restore();
  if (print) tapeCorners(ctx, print.width, tape);
  ctx.restore();
  canvas.style.filter = focus > 0 ? `blur(${focus * 0.52}cqw)` : "";
}
