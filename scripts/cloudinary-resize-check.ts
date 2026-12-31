// pnpm tsx scripts/cloudinary-resize-check.ts
import assert from "node:assert/strict";
import { cloudinaryResize, isResizable } from "../src/lib/cloudinary-resize";

const base = "https://res.cloudinary.com/demo/image";
assert.equal(
  cloudinaryResize(`${base}/upload/v1/a/b.png`, 640),
  `${base}/upload/c_limit,w_640,q_auto,f_auto/v1/a/b.png`,
);
for (const src of [
  `${base}/upload/s--abc123--/w_600/v1/a.jpg`,
  `${base}/authenticated/s--abc123--/v1/a.jpg`,
  "https://i.ytimg.com/vi/x/hqdefault.jpg",
  "https://evil.example/https://res.cloudinary.com/demo/image/upload/a.png",
]) {
  assert.equal(isResizable(src), false, src);
  assert.equal(cloudinaryResize(src, 640), src);
}
console.log("cloudinary-resize: ok");
