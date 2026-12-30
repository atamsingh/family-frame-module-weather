// What Pirate Weather knows and Open-Meteo doesn't: the next hour by the minute, lightning, freezing rain, smoke. And its monthly limit.
// Run with: node --test
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import start, { shapeOwn, soonOf, tell } from "./server.js";
import { coming, reader, summarize, whole } from "./views.js";

const MIN = 60_000, HOUR = 60 * MIN, NOW = Date.parse("2027-01-12T16:05:00Z"); // London, in winter
const metric = reader("metric"), us = reader("us");

/** An answer with the fields of the documentation's example, and nothing special in it. */
const answer = (now = Date.now(), more = {}) => {
  const hour = Math.floor(now / HOUR) * 3600, day = Math.floor(now / (24 * HOUR)) * 86_400;
  return {
    timezone: "Europe/London", flags: { sources: ["ETOPO1", "dwd_mosmix", "ecmwf_ifs", "librewxr"] },
    currently: { time: Math.floor(now / 1000), icon: "cloudy", temperature: 4, apparentTemperature: 1, humidity: 0.8, windSpeed: 10, windGust: 15, windBearing: 200, cloudCover: 1, airQualityIndex: 40, nearestStormDistance: 300, lightningCount: 0, smoke: 0.3, ...more.currently },
    minutely: "minutely" in more ? more.minutely : minutes(now, () => 0),
    hourly: { data: Array.from({ length: 48 }, (_, i) => ({ time: hour + i * 3600, icon: "cloudy", temperature: 4, precipProbability: 0.05, precipType: "none", liquidAccumulation: 0, snowAccumulation: 0, iceAccumulation: 0, ...more.hour?.(i) })) },
    daily: { data: Array.from({ length: 8 }, (_, i) => ({ time: day + i * 86_400, icon: "cloudy", sunriseTime: day + i * 86_400 + 8 * 3600, sunsetTime: day + i * 86_400 + 16 * 3600, precipProbability: 0.05, precipType: "none", temperatureMin: 1, temperatureMax: 6, ...more.day?.(i) })) },
  };
};
/** Its 61 minutes: `rate(i)` in mm an hour, the chance and the kind. */
const minutes = (now, rate, chance = 0.5, type = "rain") => ({ data: Array.from({ length: 61 }, (_, i) => ({ time: Math.floor(now / MIN) * 60 + i * 60, precipIntensity: rate(i), precipProbability: chance, precipIntensityError: 0.1, precipType: rate(i) ? type : "none" })) });
const from = (a, b = 99, rate = 1) => (i) => (i >= a && i < b ? rate : 0);
const soon = (rate, { chance, type, sources, last, now = NOW } = {}) => soonOf({ timezone: "Europe/London", flags: { sources: sources ?? ["librewxr"] }, minutely: minutes(now, rate, chance, type) }, last);
const times = (s) => s?.spells.map((x) => [x.what, (x.from - NOW) / MIN, x.to && (x.to - NOW) / MIN]) ?? null;
/** What a tile says, `after` minutes from now. */
const says = (s, after = 0, units = metric, more = {}) => coming({ at: NOW, soon: s, ...more }, units, NOW + after * MIN).map((c) => c.forms[0]);

beforeEach(() => mock.timers.enable({ apis: ["setInterval", "Date"], now: NOW }));
afterEach(() => { mock.timers.reset(); mock.restoreAll(); });

test("rain that starts counts down from the forecast's own time, and goes away when it's there", () => {
  const s = soon(from(12));
  assert.deepEqual(times(s), [["Rain", 12, null]]);
  assert.deepEqual([0, 0.5, 5, 11.9, 12, 40].map((m) => says(s, m)[0]), ["Rain starts in 12 min", "Rain starts in 12 min", "Rain starts in 7 min", "Rain starts in 1 min", undefined, undefined]);
  assert.deepEqual([s.spells[0].begins, s.rates.length], ["2027-01-12T16:17", 61]);
});

test("rain that stops says around when, and a shower says both, one after the other", () => {
  assert.match(says(soon(from(0, 33)))[0], /^Rain stops around (4:40\sPM|16:40)$/);
  assert.deepEqual(says(soon(from(0, 33)), 34), []);
  const shower = soon(from(10, 35), { type: "snow" });
  assert.deepEqual(times(shower), [["Snow", 10, 35]]);
  assert.equal(says(shower)[0], "Snow starts in 10 min");
  assert.match(says(shower, 20)[0], /^Snow stops around/);
  assert.deepEqual(says(shower, 36), []);
});

test("a stray wet minute, a short break and the very end say nothing", () => {
  assert.equal(soon((i) => ([4, 20, 21, 40].includes(i) ? 3 : 0)), null);
  assert.deepEqual(times(soon((i) => (i >= 10 && ![17, 25, 26, 27, 28, 29, 30].includes(i) ? 1 : 0))), [["Rain", 10, null]]);
  assert.equal(soon(from(58)), null); // too few minutes to be sure
  assert.deepEqual(times(soon(from(0, 55))), [["Rain", 0, null]]); // too few dry ones
  assert.deepEqual(says(soon(from(0, 55))), []);
  assert.deepEqual(says(soon(from(0))), []); // all hour long is no news
});

test("it takes enough rain and enough of a chance, and less of a chance where a radar sees it", () => {
  assert.equal(soon(from(10, 99, 0.2)), null);
  assert.equal(soon(from(10), { chance: 0.25 }), null);
  assert.ok(soon(from(10), { chance: 0.3 }));
  assert.equal(soon(from(10), { chance: 0.5, sources: ["hrrrsubh"] }), null);
  assert.ok(soon(from(10), { chance: 0.6, sources: ["hrrrsubh", "gfs"] }));
  // Without either, the minutes are only drawn between numbers that are hours apart.
  assert.equal(soon(from(10), { chance: 1, sources: ["ecmwf_ifs", "gfs"] }), null);
});

test("it doesn't flip between two answers", () => {
  const last = { soon: soon(from(20)) }, later = NOW + 10 * MIN;
  // Ten minutes on it's a bit less, just under what it takes to be said for the first time.
  for (const less of [{ rate: 0.15 }, { rate: 1, chance: 0.22 }]) {
    assert.equal(soon(from(9, 99, less.rate), { now: later, chance: less.chance }), null);
    assert.deepEqual(times(soon(from(9, 99, less.rate), { now: later, chance: less.chance, last })), [["Rain", 19, null]]);
  }
  assert.equal(soon(from(9, 99, 0.05), { now: later, last }), null); // but gone is gone
  // Something else than what was said has to be sure of itself again.
  assert.equal(soon(from(0, 8, 0.15), { now: later, last: { soon: soon(from(50)) } }), null);
});

test("each kind has its own word", () => {
  for (const [type, what] of [["rain", "Rain"], ["snow", "Snow"], ["ice", "Freezing rain"], ["sleet", "Sleet"], ["mixed", "Rain or snow"]]) assert.deepEqual(says(soon(from(5), { type })), [`${what} starts in 5 min`]);
});

test("minutes that aren't there say nothing, and nothing says there's no rain", () => {
  const odd = (change) => { const d = answer(NOW, { minutely: minutes(NOW, from(12)) }); change(d); return shapeOwn(d).soon; };
  assert.ok(odd(() => {}));
  for (const change of [
    (d) => delete d.minutely, (d) => (d.minutely = {}), (d) => (d.minutely.data = []), (d) => delete d.flags, (d) => (d.flags = {}),
    (d) => (d.minutely = minutes(NOW, () => 0)), (d) => d.minutely.data.forEach((m) => (m.precipIntensity = -999)), (d) => d.minutely.data.forEach((m) => (m.precipProbability = -999)),
    (d) => d.minutely.data.forEach((m) => (m.precipType = -999)), (d) => d.minutely.data.forEach((m) => delete m.time), (d) => (d.minutely.data = d.minutely.data.filter((_, i) => i % 2)), (d) => (d.minutely.data[3] = null),
  ]) assert.equal(odd(change), undefined, String(change));
  // Up to a gap it still counts, but not as an end.
  assert.deepEqual(times(odd((d) => (d.minutely.data[45].precipIntensity = -999))), [["Rain", 12, null]]);
  const dry = shapeOwn(answer(NOW));
  assert.deepEqual(["soon", "lightning", "smoke"].filter((k) => k in dry), []);
  assert.ok([...dry.hours, ...dry.days].every((x) => !("ice" in x)));
});

test("lightning is only what satellites saw close by, never a storm in a model", () => {
  const seen = (currently) => shapeOwn(answer(NOW, { currently })).lightning;
  assert.deepEqual(seen({ lightningCount: 3, nearestStormDistance: 4.2 }), { within: 10, at: NOW });
  assert.deepEqual([1.5, 6.9, 7.1, 14.9].map((far) => seen({ lightningCount: 1, nearestStormDistance: far }).within), [5, 10, 15, 15]);
  // Close, but nothing says it's lightning.
  for (const count of [0, -999, undefined, null, "3"]) assert.equal(seen({ lightningCount: count, nearestStormDistance: 0 }), undefined);
  for (const far of [-999, undefined]) assert.equal(seen({ lightningCount: 2, nearestStormDistance: far }).within, 15); // never 0 km
});

test("a tile says so for half an hour, in the family's units", () => {
  const more = { lightning: { within: 10, at: NOW } };
  assert.deepEqual([says(null, 0, metric, more), says(null, 29, us, more), says(null, 30, metric, more)], [["Lightning within 10 km"], ["Lightning within 7 mi"], []]);
});

test("smoke only when there's a lot, the air is poor too, and it doesn't flip", () => {
  const smoke = (currently, last) => shapeOwn(answer(NOW, { currently }), last).smoke;
  assert.deepEqual([smoke({ smoke: 55, airQualityIndex: 160 }), smoke({ smoke: 84.4, airQualityIndex: 160 }), smoke({ smoke: 84.4, airQualityIndex: -999 }), smoke({ smoke: 84.4, airQualityIndex: 60 }), smoke({ smoke: -999, airQualityIndex: 160 }), smoke({ smoke: undefined })], [undefined, 84, 84, undefined, undefined, undefined]);
  assert.deepEqual([smoke({ smoke: 50, airQualityIndex: 140 }, { smoke: 60 }), smoke({ smoke: 40, airQualityIndex: 140 }, { smoke: 60 })], [50, undefined]);
  assert.deepEqual(says(null, 0, metric, { smoke: 84 }), ["Heavy smoke outside"]);
});

test("the order is lightning, the next hour, smoke, and an old forecast says none of it", () => {
  const w = { lightning: { within: 5, at: NOW }, smoke: 90 }, s = soon(from(12));
  assert.deepEqual(says(s, 0, metric, w), ["Lightning within 5 km", "Rain starts in 12 min", "Heavy smoke outside"]);
  assert.deepEqual(coming({ ...w, soon: s, at: NOW - 121 * MIN }, metric, NOW), []);
});

test("freezing rain is told on its own, and only what's really that", () => {
  const w = shapeOwn(answer(NOW, {
    hour: (i) => (i >= 3 && i < 6 ? { precipType: "ice", icon: "freezing-rain", precipProbability: 0.8, liquidAccumulation: 0.1, iceAccumulation: 0.12 } : i === 8 ? { precipType: "sleet", precipProbability: 0.8, iceAccumulation: 0.3 } : i === 9 ? { precipType: "ice", precipProbability: 0.1, iceAccumulation: 0.3 } : {}),
    day: (i) => (i === 5 ? { precipType: "ice", precipProbability: 0.7, iceAccumulation: 0.4, icon: "light-freezing-rain" } : {}),
  }));
  assert.deepEqual(w.hours.map((h) => h.ice).slice(2, 11), [undefined, 1.2, 1.2, 1.2, undefined, undefined, undefined, undefined, undefined]);
  assert.deepEqual([w.hours[3].rain, w.hours[3].icon, w.days[0].ice, w.days[1].ice, w.days[5].ice, w.days[5].condition], [2.2, "rain", 3.6, undefined, 4, "Freezing rain"]);
  assert.match(summarize(whole({ ...w, at: NOW }), metric), /^Freezing rain likely from (7\sPM|19), about 4 mm\.$/);
  // In the middle of a long spell of ordinary rain it gets a sentence of its own.
  const long = whole({ ...w, at: NOW, hours: w.hours.map((h, i) => ({ ...h, chance: i > 0 && i < 9 ? 80 : 5, rain: i > 0 && i < 9 ? 2 : 0, icon: "rain", ice: i === 4 ? 0.4 : undefined })) });
  assert.match(summarize(long, metric), /^Rain likely from .*, about 16 mm\. Freezing rain from (8\sPM|20), about 0\.4 mm\.$/);
  assert.match(summarize(long, us), /about 0\.02 in\.$/);
});

test("the sentence doesn't contradict the minutes", () => {
  const w = whole({ ...shapeOwn(answer(NOW, { minutely: minutes(NOW, from(12)) })), at: NOW });
  assert.equal(summarize(w, metric), "");
  const falling = whole({ ...shapeOwn(answer(NOW, { currently: { icon: "rain" }, minutely: minutes(NOW, from(0, 30)) })), at: NOW });
  assert.equal(summarize(falling, metric), "Rain now.");
});

test("assistants get what there is, with units, and nothing of what there isn't", () => {
  const w = { ...shapeOwn(answer(NOW, {
    currently: { lightningCount: 2, nearestStormDistance: 3, smoke: 70, airQualityIndex: 155 }, minutely: minutes(NOW, from(12, 40)),
    hour: (i) => (i === 3 || i === 4 ? { precipType: "ice", precipProbability: 0.8, iceAccumulation: 0.127 } : {}),
  })), at: NOW };
  const told = tell({ label: "London", name: "", units: "us" }, w, { days: 1 });
  assert.deepEqual([told.next_hour, told.lightning, told.smoke_micrograms_per_m3, told.freezing_rain, told.days[0].freezing_rain], [
    [{ what: "rain", starts: "2027-01-12T16:17", stops: "2027-01-12T16:45" }], { within_miles: 7, seen: "2027-01-12T16:05" }, 70, [{ from: "2027-01-12T19:00", until: "2027-01-12T21:00", amount: 0.1 }], 0.1]);
  mock.timers.setTime(NOW + 20 * MIN);
  assert.deepEqual(tell({ label: "London" }, w).next_hour, [{ what: "rain", starts: undefined, stops: "2027-01-12T16:45" }]);
  assert.deepEqual(tell({ label: "London" }, w).lightning, { within_km: 10, seen: "2027-01-12T16:05" });
  mock.timers.setTime(NOW + 50 * MIN);
  assert.deepEqual([tell({ label: "London" }, w).next_hour, tell({ label: "London" }, w).lightning], [undefined, undefined]);
  mock.timers.setTime(NOW);
  const plain = JSON.parse(JSON.stringify(tell({ label: "London" }, { ...shapeOwn(answer(NOW)), at: NOW }, { hours: true })));
  assert.ok(!/next_hour|lightning|smoke|freezing/.test(JSON.stringify(plain)));
});

// ---- the monthly limit

const real = globalThis.fetch;
let saved, asked, server, headers;
const begin = (at = 0) => {
  if (!at) [saved, asked, headers] = [new Map(), 0, () => ({})];
  for (const how of ["log", "error"]) mock.method(console, how, () => {});
  globalThis.fetch = async (url) => {
    if (!String(url).includes("pirateweather")) return new Response("{}", { status: 503 });
    asked++;
    return Response.json(answer(), { headers: headers() });
  };
  server = start({
    refresh() {}, key: async () => "made-up-key",
    store: { get: async (k) => structuredClone(saved.get(k)), put: async (k, v) => void saved.set(k, structuredClone(v)), list: async () => [...saved].map(([key, value]) => ({ key, value })), delete: async (k) => void saved.delete(k) },
  });
};
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((ok) => setImmediate(ok)); };
/** A wall with so many places, for so many hours. */
const run = async (places, hours) => {
  const all = Array.from({ length: places }, (_, i) => new URLSearchParams({ place: `5${i}.5,0.1`, label: `Town ${i}` }));
  const look = () => Promise.all(all.map((q) => server.fetch(new Request(`http://m/forecast?${q}`))));
  await look();
  for (let i = 0; i < hours * 12; i++) { mock.timers.tick(5 * MIN); await settle(); if (i % 2) await look(); }
};
const done = () => { server.stop(); globalThis.fetch = real; };

test("one or two places every 10 minutes, three every 15, four every 20, eight every 40", async () => {
  for (const [places, minutes] of [[1, 10], [2, 10], [3, 15], [4, 20], [8, 40]]) {
    mock.timers.setTime(NOW - 11 * 24 * HOUR); // the first of the month
    begin();
    await run(places, 24);
    const each = (asked / places - 1);
    assert.ok(Math.abs(each - (24 * 60) / minutes) <= 2, `${places}: ${each} a day`);
    assert.ok(asked <= 322, `${asked} a day for ${places}`);
    done();
  }
});

test("ten restarts a day, every day, still leave enough for the month", async () => {
  mock.timers.setTime(Date.parse("2027-01-01T00:00:00Z"));
  begin();
  for (let i = 0; i < 31 * 10; i++) {
    if (i) { if (i % 2) server.stop(); begin(i); } // every other time it crashes, and has no chance to save
    await run(4, 2.4);
  }
  assert.ok(asked <= 9900 && asked > 7500, `${asked} in a month`);
  done();
});

test("what Pirate Weather says is left counts more than our own count", async () => {
  mock.timers.setTime(Date.parse("2027-01-10T00:00:00Z"));
  const over = async (left, days) => {
    begin();
    headers = () => ({ "ratelimit-limit": "10000", "ratelimit-remaining": String(left - asked), "ratelimit-reset": String(days * 86_400) });
    await run(2, 24);
    done();
    return asked;
  };
  assert.ok(await over(9000, 28) >= 280); // plenty
  const little = await over(2000, 10);
  assert.ok(little <= 125 && little > 80, `${little}`); // 1000 to spend in ten days
  assert.ok(await over(100, 10) <= 24); // the last ones have to last too
  // A limit that isn't about the month is left alone.
  begin();
  headers = () => ({ "ratelimit-limit": "10", "ratelimit-remaining": "1", "ratelimit-reset": "1" });
  await run(2, 24);
  assert.ok(asked >= 280);
  done();
});

test("the count isn't saved with every request, and starts again with the month", async () => {
  mock.timers.setTime(Date.parse("2027-01-31T12:00:00Z"));
  begin();
  let puts = 0;
  const set = saved.set.bind(saved);
  saved.set = (k, v) => { puts += k === "requests"; return set(k, v); };
  await run(2, 11);
  assert.ok(puts <= Math.ceil(asked / 20) + 1, `${puts} for ${asked}`);
  assert.equal(saved.get("requests").month, "2027-01");
  await run(2, 2);
  server.stop();
  assert.equal(saved.get("requests").month, "2027-02");
  assert.ok(saved.get("requests").times <= 30);
  done();
});
