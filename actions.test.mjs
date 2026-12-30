// What assistants can do. Run with: node --test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, mock, test } from "node:test";
import start from "./server.js";

const MANIFEST = JSON.parse(readFileSync(new URL("./module.json", import.meta.url)));
const MIN = 60_000;
const real = globalThis.fetch;
let asked, down, saved, writes, server;

/** Pretend services. Cold in the north, and there it's Canada. */
const answer = (url) => {
  const { host, searchParams: q } = new URL(url);
  if (host === "api.open-meteo.com") {
    const time = Array.from({ length: 48 }, (_, i) => `2026-12-${25 + Math.floor(i / 24)}T${String(i % 24).padStart(2, "0")}:00`);
    const all = (v) => time.map(() => v);
    const four = (v) => [v, v, v, v];
    return {
      timezone: "America/New_York",
      current: { time: "2026-12-25T14:15", is_day: 1, temperature_2m: q.get("latitude") > 45 ? -10 : 20, apparent_temperature: -0.2, weather_code: 73, wind_speed_10m: 20, wind_direction_10m: 350, wind_gusts_10m: null, relative_humidity_2m: 80 },
      hourly: { time, temperature_2m: time.map((_, i) => i), apparent_temperature: all(1), precipitation_probability: all(null), rain: all(0.24), showers: all(null), snowfall: all(0), weather_code: all(0), is_day: all(0) },
      daily: {
        time: ["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28"], weather_code: four(73), temperature_2m_max: [1, 2, 3, 4], temperature_2m_min: four(-5), precipitation_probability_max: [90, null, 1, 1],
        rain_sum: four(25.4), showers_sum: four(0), snowfall_sum: four(5.08), sunrise: four("2026-12-25T07:50"), sunset: four("2026-12-25T16:45"), uv_index_max: four(1.2),
      },
    };
  }
  if (host.startsWith("air-quality")) return { current: { us_aqi: 30 } };
  if (host === "api.weather.gc.ca") return { features: [{ properties: { alert_code: "SNW", alert_type: "warning", alert_name_en: "snowfall warning", risk_colour_en: "orange", status_en: "continued", alert_text_en: "Snow. ".repeat(300), event_end_datetime: "2026-12-26T05:00:00Z" } }] };
  if (q.get("name")?.toLowerCase() !== "northtown") return {};
  return { results: [
    { name: "Northtown", admin1: "Ontario", country: "Canada", country_code: "CA", latitude: 50, longitude: -80 },
    { name: "Northtown", admin1: "Ohio", country: "United States", country_code: "US", latitude: 40, longitude: -83 },
    { name: "Northtown Park", admin1: "Ohio", country: "United States", country_code: "US", latitude: 40.1, longitude: -83 },
  ] };
};
const open = () => start({
  refresh() {},
  store: { get: async (key) => structuredClone(saved.get(key)), put: async (key, value) => { writes += key === "wall"; saved.set(key, structuredClone(value)); }, list: async () => [...saved].map(([key, value]) => ({ key, value })), delete: async (key) => void saved.delete(key) },
});

beforeEach(() => {
  [asked, down, saved, writes] = [[], new Set(), new Map(), 0];
  mock.timers.enable({ apis: ["setInterval", "Date"], now: Date.parse("2026-12-25T19:15:00Z") });
  for (const how of ["error", "log"]) mock.method(console, how, () => {});
  globalThis.fetch = async (url) => {
    const { host } = new URL(url);
    asked.push(host);
    return down.has(host) ? new Response("", { status: 503 }) : Response.json(answer(url));
  };
  server = open();
});
afterEach(() => {
  server.stop();
  mock.timers.reset();
  mock.restoreAll();
  globalThis.fetch = real;
});
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((ok) => setImmediate(ok)); };
const later = async (minutes) => { for (let i = 0; i < minutes; i += 10) { mock.timers.tick(10 * MIN); await settle(); } };
const restart = () => { server.stop(); server = open(); };
/** What a tile asks. */
const tile = (place, label, name = "", units = "metric") => server.fetch(new Request(`http://module/forecast?${new URLSearchParams({ place, label, name, units })}`));
const home = () => tile("50.00,-80.00", "Northtown, Ontario", "Home"), lake = () => tile("40.00,-83.00", "Lakeside, Ohio, United States", "", "us");
const ask = (input = {}) => server.actions.forecast(input);
const called = async (input) => (await ask(input)).forecasts.map((f) => f.called ?? f.place);
const forecasts = () => asked.filter((h) => h === "api.open-meteo.com").length;

test("there's a function for every action, and nothing else", () => {
  assert.deepEqual(Object.keys(server.actions), MANIFEST.actions.map((a) => a.id));
});

test("without a place it's for those on the wall, in their own units, with alerts in Canada", async () => {
  await lake();
  await home();
  await home(); // two tiles for one place
  const { forecasts: [north, south], ...more } = await ask({ days: 1 });
  assert.deepEqual([north.place, north.called, north.now.temperature, north.now.feels_like, north.now.gusts, north.now.wind], ["Northtown, Ontario", "Home", -10, 0, undefined, 20]);
  assert.deepEqual([south.place, south.called, south.now.temperature, south.now.wind], ["Lakeside, Ohio, United States", undefined, 68, 12]);
  assert.deepEqual(north.days, [{ date: "2026-12-25", condition: "Snow", low: -5, high: 1, chance_percent: 90, rain: 25.4, snow: 5.1, uv: 1, sunrise: "07:50", sunset: "16:45" }]);
  assert.deepEqual([south.days[0].rain, south.days[0].snow, south.days[0].high], [1, 2, 34]);
  assert.deepEqual([north.alerts[0].title, north.alerts[0].until, north.alerts[0].text.length, south.alerts, more], ["Snowfall warning", "2026-12-26T00:00", 601, undefined, {}]);
  assert.equal(forecasts(), 2); // the same ones the tiles have
});

test("days and hours", async () => {
  await home();
  const [{ days, hours }] = (await ask()).forecasts;
  assert.deepEqual([days.length, hours], [3, undefined]);
  const [more] = (await ask({ days: 16, hours: true })).forecasts;
  assert.deepEqual([more.days.length, more.hours.length, more.hours[0]], [4, 25, { time: "2026-12-25T14:00", temperature: 14, feels_like: 1, chance_percent: undefined, rain: 0.2, snow: 0 }]);
});

test("a place by the wall's name, by its city, or any other", async () => {
  await home();
  await lake();
  assert.deepEqual([await called({ place: " home " }), await called({ place: "lakeside" })], [["Home"], ["Lakeside, Ohio, United States"]]);
  // The one on the wall is the one they mean.
  assert.deepEqual(await called({ place: "Northtown" }), ["Home"]);
  assert.deepEqual(await called({ place: "Northtown, Ohio" }), ["Northtown, Ohio, United States"]);
  assert.deepEqual([await called({ place: "  " }), await called()], [["Home", "Lakeside, Ohio, United States"], ["Home", "Lakeside, Ohio, United States"]]);
});

test("says which others there are, and when there's none", async () => {
  await assert.rejects(ask(), /No place has been on the wall yet/);
  const { forecasts: [first], other_places } = await ask({ place: "Northtown" });
  assert.deepEqual([first.place, other_places], ["Northtown, Ontario", ["Northtown, Ohio, United States", "Northtown Park, Ohio, United States"]]);
  await assert.rejects(ask({ place: "Nowhere" }), /Couldn't find "Nowhere"/);
  assert.equal(saved.size, 0); // asking isn't putting it on the wall
});

test("a place only an assistant asked about isn't fetched again and again", async () => {
  await ask({ place: "Northtown" });
  await ask({ place: "Northtown" });
  assert.equal(forecasts(), 1);
  await later(30);
  assert.equal(forecasts(), 1);
});

test("after a restart, with every screen off, it still knows the places", async () => {
  await home();
  await lake();
  await later(10);
  restart();
  assert.deepEqual(await called(), ["Home", "Lakeside, Ohio, United States"]);
  await later(300);
  assert.deepEqual(await called(), ["Home", "Lakeside, Ohio, United States"]);
  assert.equal(writes, 1);
});

test("the places are only saved when they change, and one that left the wall is forgotten", async () => {
  for (let i = 0; i < 6; i++) { await home(); await lake(); await later(10); }
  assert.equal(writes, 1);
  for (let i = 0; i < 3; i++) { await home(); await later(10); }
  assert.deepEqual([writes, await called(), saved.get("wall").length], [2, ["Home"], 1]);
  // A new name for the same tile.
  for (let i = 0; i < 3; i++) { await tile("50.00,-80.00", "Northtown, Ontario", "Cabin"); await later(10); }
  assert.deepEqual([await called(), writes, saved.get("wall").map((w) => w.name)], [["Cabin"], 4, ["Cabin"]]);
});

test("a view from before this, or an example, leaves no place", async () => {
  await server.fetch(new Request("http://module/forecast?place=50.00,-80.00"));
  await tile("nonsense", "Nonsense");
  await later(10);
  assert.ok(!saved.has("wall"));
});

test("when a service is down it says so, and one place doesn't take the other with it", async () => {
  await home();
  down.add("api.open-meteo.com");
  await lake();
  const { forecasts: both } = await ask();
  assert.deepEqual(both.map((f) => [!!f.now, f.problem]), [[true, undefined], [false, "Couldn't get the weather. Try again in a minute."]]);
  await assert.rejects(ask({ place: "lakeside" }), /Try again in a minute/);
  down.add("geocoding-api.open-meteo.com");
  await assert.rejects(ask({ place: "Northtown, Ohio" }), /place search/);
  // An old forecast says that it's old, and leaves out what has been.
  mock.timers.setTime(Date.now() + 26 * 60 * MIN);
  const [old] = (await ask({ place: "home", hours: true })).forecasts;
  assert.deepEqual([old.note, old.days[0].date, old.hours[0].time, old.now.time], ["There's been no newer forecast since then.", "2026-12-26", "2026-12-26T16:00", "2026-12-25T14:15"]);
});

test("a check for alerts that failed isn't the same as no alerts", async () => {
  down.add("api.weather.gc.ca");
  await home();
  const [north] = (await ask()).forecasts;
  assert.deepEqual([north.alerts, /couldn't be checked/.test(north.alerts_note)], [[], true]);
});
