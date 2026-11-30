// After a recording pass: shrink the saved demo voice (speech needs far less than 128 kbps). Needs ffmpeg.
//   node scripts/pack-demo-audio.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const dir = "public/audio/demo";
let before = 0, after = 0, n = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".mp3"))) {
  const p = path.join(dir, f);
  const size = fs.statSync(p).size;
  before += size;
  // Already packed clips are small: leave them.
  if (size < 45_000) { after += size; continue; }
  const tmp = p + ".tmp.mp3";
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", p, "-ac", "1", "-ar", "24000", "-b:a", "32k", tmp]);
  fs.renameSync(tmp, p);
  after += fs.statSync(p).size; n++;
}
console.log(`packed ${n} clips: ${(before / 1048576).toFixed(1)} MB -> ${(after / 1048576).toFixed(1)} MB`);
