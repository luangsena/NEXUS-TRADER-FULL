// src/__dbg_pix__.ts
import fs from "node:fs";
import path from "node:path";
var manifest = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "test-charts/_rgba/manifest.json"), "utf8"));
var item = manifest.find((m) => m.file === "03_range_lateral.png");
var rgba = fs.readFileSync(item.rgbaPath);
var data = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength);
var W = item.width;
var map = {
  "34,197,94": "G",
  "239,68,68": "R",
  "74,222,128": "g",
  "248,113,113": "r",
  "56,189,248": "b",
  "245,158,11": "o",
  "167,139,250": "p",
  "232,121,249": "m",
  "100,116,139": "y",
  "51,65,85": ":",
  "31,42,58": ".",
  "17,24,39": ".",
  "15,23,42": ".",
  "11,18,32": " ",
  "13,20,35": " ",
  "219,228,240": "W",
  "148,163,184": "w",
  "80,120,200": "B",
  "60,100,180": "B",
  "120,100,180": "P"
};
for (let y = 328; y <= 404; y++) {
  let line = String(y).padStart(3) + " ";
  for (let x = 1306; x <= 1332; x++) {
    const o = (y * W + x) * 4;
    const k = `${data[o]},${data[o + 1]},${data[o + 2]}`;
    line += map[k] ?? "?";
  }
  console.log(line);
}
