import { samples } from "./samples";

// Pixel rectangles in the original 1280 × 720 teddy. Convert the original
// marker into each cropped image's coordinate system, without a frameWidth.
const teddy = samples[1].mouth;
export const teddyCrops = [
  { name: "Landscape", x: 88, y: 18, width: 1104, height: 621 },
  { name: "Portrait", x: 435, y: 0, width: 410, height: 720 },
  { name: "Left edge", x: 424, y: 0, width: 848, height: 477 },
].map(crop => ({
  ...crop,
  mouth: {
    x: (teddy.x * 1280 - crop.x) / crop.width,
    y: (teddy.y * 720 - crop.y) / crop.height,
    width: teddy.width * 1280 / crop.width,
  },
}));
