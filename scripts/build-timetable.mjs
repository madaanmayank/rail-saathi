// Builds src/data/timetable.json from the datameet/railways dataset (CC0, 2016 snapshot).
// Run: node scripts/build-timetable.mjs  (expects raw/*.json downloaded from github.com/datameet/railways)
import fs from "node:fs";

const OUR = [
  "NDLS", "ANVT", "DLI", "NZM", "PNBE", "RJPB", "DNR", "PNC", "LKO", "LJN", "BSB", "GKP", "CNB", "ALD",
  "MGS", "HWH", "SDAH", "CSTM", "LTT", "MAS", "SBC", "SC", "ADI", "GHY", "ASR", "BPL", "JP", "DBG", "MFP", "BJU",
];
const set = new Set(OUR);
const stations = JSON.parse(fs.readFileSync("raw/stations.json", "utf8")).features;
const coord = new Map();
for (const f of stations) if (f.geometry?.coordinates) coord.set(f.properties.code, f.geometry.coordinates);

const trains = JSON.parse(fs.readFileSync("raw/trains.json", "utf8")).features.map((f) => f.properties);
const okTypes = new Set(["Exp", "SF", "Raj", "Drnt", "Shtb", "JShtb", "GR", "Mail", "Hyd", "SKr", "Klkt", "Dbl", "AC", "Hmsfr"]);
const trainMeta = new Map();
for (const t of trains) if (okTypes.has(t.type) && (t.sleeper || t.third_ac || t.chair_car)) trainMeta.set(t.number, t);

const sched = JSON.parse(fs.readFileSync("raw/schedules.json", "utf8"));
const byTrain = new Map();
for (const s of sched) {
  if (!trainMeta.has(s.train_number)) continue;
  if (!byTrain.has(s.train_number)) byTrain.set(s.train_number, []);
  byTrain.get(s.train_number).push(s);
}
const toMin = (t) => (t && t !== "None" ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null);
const hav = (a, b) => {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};

const out = [];
for (const [num, stops] of byTrain) {
  stops.sort((a, b) => a.day - b.day || (toMin(a.departure) ?? toMin(a.arrival) ?? 0) - (toMin(b.departure) ?? toMin(b.arrival) ?? 0));
  let km = 0, prev = null;
  const kept = [];
  for (const s of stops) {
    const c = coord.get(s.station_code);
    if (c && prev) km += hav(prev, c) * 1.18;
    if (c) prev = c;
    if (set.has(s.station_code) && !kept.some((k) => k.code === s.station_code)) {
      kept.push({ code: s.station_code, arr: toMin(s.arrival), dep: toMin(s.departure), day: s.day, km: Math.round(km) });
    }
  }
  if (kept.length < 2) continue;
  const m = trainMeta.get(num);
  const classes = [];
  if (m.sleeper) classes.push("SL");
  if (m.third_ac) classes.push("3A");
  if (m.second_ac) classes.push("2A");
  if (m.first_ac) classes.push("1A");
  if (m.chair_car) classes.push("CC");
  out.push({ number: num, name: m.name, type: m.type, classes, stops: kept });
}
out.sort((a, b) => a.number.localeCompare(b.number));
const stationOut = OUR.filter((c) => coord.has(c)).map((c) => {
  const f = stations.find((x) => x.properties.code === c);
  return { code: c, name: f.properties.name, lon: coord.get(c)[0], lat: coord.get(c)[1] };
});
fs.mkdirSync("src/data", { recursive: true });
fs.writeFileSync("src/data/timetable.json", JSON.stringify({ source: "datameet/railways (CC0), 2016 snapshot", stations: stationOut, trains: out }));
console.log("trains", out.length, "stations", stationOut.length, "bytes", fs.statSync("src/data/timetable.json").size);
