// Builds public/network.json: every long-distance train and every station it serves (datameet/railways, CC0, 2016).
// Compact format so the whole country fits in about 1 MB gzipped:
//   stations: [code, name, lon, lat, state][]
//   trains:   [number, name, type, classMask, stops[]] where stops = flat [stationIndex, depMin|-1, arrMin|-1, day, km, ...]
import fs from "node:fs";

const stationsGeo = JSON.parse(fs.readFileSync("raw/stations.json", "utf8")).features;
const meta = new Map();
for (const f of stationsGeo) meta.set(f.properties.code, { name: f.properties.name, state: f.properties.state ?? "", c: f.geometry?.coordinates ?? null });

const okTypes = new Set(["Exp", "SF", "Raj", "Drnt", "Shtb", "JShtb", "GR", "Mail", "Hyd", "SKr", "Klkt", "Dbl", "AC", "Hmsfr"]);
const trains = JSON.parse(fs.readFileSync("raw/trains.json", "utf8")).features.map((f) => f.properties).filter((t) => okTypes.has(t.type) && (t.sleeper || t.third_ac || t.chair_car));
const tmeta = new Map(trains.map((t) => [t.number, t]));

const sched = JSON.parse(fs.readFileSync("raw/schedules.json", "utf8"));
const byTrain = new Map();
for (const s of sched) {
  if (!tmeta.has(s.train_number)) continue;
  if (!byTrain.has(s.train_number)) byTrain.set(s.train_number, []);
  byTrain.get(s.train_number).push(s);
}
const toMin = (t) => (t && t !== "None" ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : -1);
const hav = (a, b) => { const R = 6371, r = Math.PI / 180, dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r; const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };

// Keep stations that at least 15 long-distance trains stop at (towns like Rohtak have ~38).
const served = new Map();
for (const [, stops] of byTrain) for (const s of stops) served.set(s.station_code, (served.get(s.station_code) ?? 0) + 1);
const keep = (code) => (served.get(code) ?? 0) >= 15;

const stIndex = new Map();
const stations = [];
const idx = (code) => {
  if (!stIndex.has(code)) {
    const m = meta.get(code) ?? { name: code, state: "", c: null };
    stIndex.set(code, stations.length);
    stations.push([code, m.name, m.c ? +m.c[0].toFixed(4) : 0, m.c ? +m.c[1].toFixed(4) : 0, m.state]);
  }
  return stIndex.get(code);
};

const out = [];
for (const [num, stops] of byTrain) {
  stops.sort((a, b) => a.day - b.day || (toMin(a.departure) >= 0 ? toMin(a.departure) : toMin(a.arrival)) - (toMin(b.departure) >= 0 ? toMin(b.departure) : toMin(b.arrival)));
  const flat = [];
  let km = 0, prev = null;
  const seen = new Set();
  for (const s of stops) {
    if (seen.has(s.station_code)) continue;
    seen.add(s.station_code);
    const c = meta.get(s.station_code)?.c;
    if (c && prev) km += hav(prev, c) * 1.18;
    if (c) prev = c;
    if (!keep(s.station_code)) continue;
    flat.push(idx(s.station_code), toMin(s.departure), toMin(s.arrival), s.day, Math.round(km));
  }
  if (flat.length < 10) continue;
  const m = tmeta.get(num);
  const mask = (m.sleeper ? 1 : 0) | (m.third_ac ? 2 : 0) | (m.second_ac ? 4 : 0) | (m.first_ac ? 8 : 0) | (m.chair_car ? 16 : 0);
  out.push([num, m.name, m.type, mask, flat]);
}
fs.mkdirSync("api/_data", { recursive: true });
fs.writeFileSync("api/_data/network.json", JSON.stringify({ source: "datameet/railways (CC0), 2016 snapshot", stations, trains: out }));
console.log("stations", stations.length, "trains", out.length, "bytes", fs.statSync("api/_data/network.json").size);
