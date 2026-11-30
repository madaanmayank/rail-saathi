// Train search over the full network (about 2,100 long-distance trains, 4,800 stations; datameet 2016 snapshot, CC0).
// The browser only carries ~30 major stations; any other station is looked up here.
import fs from "node:fs";

let net;
function load() {
  if (net) return net;
  const raw = JSON.parse(fs.readFileSync(new URL("./_data/network.json", import.meta.url), "utf8"));
  const CLS = [["SL", 1], ["3A", 2], ["2A", 4], ["1A", 8], ["CC", 16]];
  const trains = raw.trains.map(([number, name, type, mask, flat]) => {
    const stops = [];
    for (let i = 0; i < flat.length; i += 5) {
      const [si, dep, arr, day, km] = flat.slice(i, i + 5);
      stops.push({ code: raw.stations[si][0], dep: dep < 0 ? null : dep, arr: arr < 0 ? null : arr, day, km });
    }
    const classes = CLS.filter(([, b]) => mask & b).map(([c]) => c);
    // Second Sitting is not in the 2016 data: ordinary Express, Mail and Superfast trains with a Sleeper (and Jan Shatabdi) carry it (simulated).
    if (/^(Exp|Mail|SF|JShtb)$/.test(type) && (classes.includes("SL") || type === "JShtb")) classes.push("2S");
    return { number, name, type, classes, stops };
  });
  net = { trains };
  return net;
}

export default function handler(req, res) {
  const { from = [], to = [] } = req.body || {};
  if (!from.length || !to.length) return res.status(400).json({ error: "from and to station codes required" });
  const F = new Set(from), T = new Set(to);
  const out = [];
  for (const t of load().trains) {
    const i = t.stops.findIndex((s) => F.has(s.code));
    if (i < 0) continue;
    if (t.stops.some((s, k) => k > i && T.has(s.code))) out.push(t);
    if (out.length >= 80) break;
  }
  res.status(200).json({ trains: out });
}
