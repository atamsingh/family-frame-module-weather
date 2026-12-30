// Run with: node --test
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import start, { describe, postalOf, readAlerts, readSpot } from "./server.js";

const MIN = 60_000;
const storeIn = (saved) => ({
  get: async (key) => structuredClone(saved().get(key)), put: async (key, value) => void saved().set(key, structuredClone(value)),
  list: async () => [...saved()].map(([key, value]) => ({ key, value })), delete: async (key) => void saved().delete(key),
});
const real = globalThis.fetch;
let asked, down, refreshed, saved, server;
const open = () => start({ refresh: () => refreshed++, store: storeIn(() => saved) });

/** Pretend services: answers by host, and any of them can be down. */
const answer = (url) => {
  const { host, pathname, searchParams: q } = new URL(url);
  if (host === "api.open-meteo.com") {
    const time = Array.from({ length: 48 }, (_, i) => `2026-12-${25 + Math.floor(i / 24)}T${String(i % 24).padStart(2, "0")}:00`);
    const all = (v) => time.map(() => v);
    const two = (a, b) => [a, b, null];
    return {
      current: { time: "2026-12-25T14:15", is_day: 1, temperature_2m: -3.4, apparent_temperature: -9, weather_code: 73, wind_speed_10m: 20, wind_direction_10m: 350, wind_gusts_10m: 41, relative_humidity_2m: 80 },
      hourly: { time, temperature_2m: time.map((_, i) => i), apparent_temperature: all(1), precipitation_probability: all(null), rain: all(0.2), showers: all(null), snowfall: all(0), weather_code: all(0), is_day: all(0) },
      daily: {
        time: ["2026-12-25", "2026-12-26", "2026-12-27"], weather_code: two(73, 0), temperature_2m_max: two(1, 2), temperature_2m_min: two(-5, -6), precipitation_probability_max: two(90, null),
        rain_sum: two(1, 0), showers_sum: two(0.5, 0), snowfall_sum: two(4, 0), sunrise: two("2026-12-25T07:50", ""), sunset: two("2026-12-25T16:45", ""), uv_index_max: two(1, 1),
      },
    };
  }
  if (host.startsWith("air-quality")) return { current: { us_aqi: 30 } };
  if (host === "api.weather.gc.ca") return { features: [{ properties: { alert_code: "SNW", alert_type: "warning", alert_name_en: "snowfall warning", risk_colour_en: "orange", status_en: "continued", alert_text_en: "Snow.", event_end_datetime: "2099-01-01T00:00:00Z" } }] };
  if (host === "api.zippopotam.us") return pathname === "/ca/M5V" ? { country: "Canada", places: [{ "place name": "Downtown Toronto (CN Tower / King)", state: "Ontario", latitude: "43.6525", longitude: "-79.3686" }] } : null;
  if (q.get("name") !== "London") return {};
  return { results: [
    { name: "London", admin1: "England", country: "United Kingdom", country_code: "GB", latitude: 51.5, longitude: -0.12 },
    { name: "London", admin1: "Ontario", country: "Canada", country_code: "CA", latitude: 42.98, longitude: -81.23 },
    { name: "London", admin1: "Ontario", country: "Canada", country_code: "CA", latitude: 42.99, longitude: -81.24 },
  ] };
};

beforeEach(() => {
  [asked, down, refreshed] = [[], new Set(), 0];
  mock.timers.enable({ apis: ["setInterval", "Date"], now: Date.parse("2026-12-25T19:15:00Z") });
  for (const how of ["error", "log"]) mock.method(console, how, () => {});
  globalThis.fetch = async (url) => {
    const { host } = new URL(url);
    asked.push(host);
    if (down.has(host)) return new Response("", { status: 503 });
    const body = answer(url);
    return body ? Response.json(body) : new Response("", { status: 404 });
  };
  saved = new Map();
  server = open();
});
afterEach(() => {
  server.stop();
  mock.timers.reset();
  mock.restoreAll();
  globalThis.fetch = real;
});
const call = async (path) => {
  const r = await server.fetch(new Request(`http://module/${path}`));
  return { status: r.status, body: await r.json() };
};
const forecasts = () => asked.filter((h) => h === "api.open-meteo.com").length;
const settle = () => new Promise((ok) => setImmediate(() => setImmediate(() => setImmediate(ok))));
const HERE = "forecast?place=43.65,-79.37";

test("finds a postal code, however it's typed, and cities with Canada first", async () => {
  for (const q of ["M5V", "m5v 3l9", "M5V-3L9"]) assert.deepEqual((await call(`places?q=${encodeURIComponent(q)}`)).body, [{ value: "43.65,-79.37", label: "Downtown Toronto, Ontario (M5V)" }]);
  assert.deepEqual((await call("places?q=London")).body.map((p) => p.label), ["London, Ontario", "London, England, United Kingdom"]);
  for (const q of ["", "L", "K9Z", "Nowhere"]) assert.deepEqual((await call(`places?q=${q}`)).body, [], q);
  assert.deepEqual([postalOf("90210").country, postalOf("110001").country, postalOf("Oro"), postalOf("D1A")], ["us", "in", null, null]);
});

test("a forecast starts at this hour, in the place's own time, skips days that aren't known and doesn't call an unknown chance 0%", async () => {
  const { body } = await call(HERE);
  assert.deepEqual([body.now.icon, body.now.condition, body.now.from], ["snow", "Snow", "N"]);
  assert.deepEqual([body.hours.length, body.hours[0].time, body.hours[0].temp, body.hours[0].chance, body.hours[0].rain], [25, "2026-12-25T14:00", 14, null, 0.2]);
  assert.deepEqual(body.days.map((d) => [d.date, d.rain, d.snow, d.chance]), [["2026-12-25", 1.5, 4, 90], ["2026-12-26", 0, 0, null]]);
  assert.deepEqual([body.air, body.alerts[0].title, body.alertsChecked], [30, "Snowfall warning", true]);
});

test("screens share one fetch, and the schedule renews it and tells them", async () => {
  await Promise.all([call(HERE), call(HERE), call(HERE)]);
  assert.equal(forecasts(), 1);
  mock.timers.tick(10 * MIN);
  await settle();
  assert.deepEqual([forecasts(), refreshed], [2, 1]);
  await call(HERE); // what a view does when it's told
  assert.equal(forecasts(), 2);
});

test("a place no screen shows any more is dropped, and asking again brings it back", async () => {
  await call(HERE);
  for (let i = 0; i < 8; i++) { mock.timers.tick(10 * MIN); await settle(); }
  const before = forecasts();
  for (let i = 0; i < 6; i++) { mock.timers.tick(10 * MIN); await settle(); }
  assert.equal(forecasts(), before);
  assert.equal((await call(HERE)).status, 200);
  assert.equal(forecasts(), before + 1);
});

test("after the computer slept, whoever asks first waits for a new forecast", async () => {
  await call(HERE);
  mock.timers.setTime(Date.now() + 8 * 60 * MIN); // no timer ran meanwhile
  await settle();
  const { body } = await call(HERE);
  assert.ok(Date.now() - body.at < MIN);
});

test("when the forecast is down the last one stays, and it isn't asked for again and again", async () => {
  await call(HERE);
  down.add("api.open-meteo.com");
  mock.timers.setTime(Date.now() + 20 * MIN);
  await settle();
  const before = forecasts();
  const all = [await call(HERE), await call(HERE), await call(HERE)];
  assert.deepEqual(all.map((r) => r.status), [200, 200, 200]);
  assert.ok(forecasts() - before <= 1);
  const other = await call("forecast?place=1,1");
  assert.deepEqual([other.status, other.body.error], [502, "Couldn't get the weather. Trying again soon."]);
});

test("a warning doesn't disappear because the alerts service is down", async () => {
  await call(HERE);
  down.add("api.weather.gc.ca").add("air-quality-api.open-meteo.com");
  mock.timers.tick(10 * MIN);
  await settle();
  const { body } = await call(HERE);
  assert.deepEqual([body.alerts.length, body.alertsChecked, body.air], [1, false, 30]);
});

test("alerts: worst first, ended ones out, and any other status counts", () => {
  const make = (alert_code, status_en, risk_colour_en, alert_type, event_end_datetime = "2026-12-26T00:00:00Z") => ({ properties: { alert_code, status_en, risk_colour_en, alert_type, event_end_datetime, alert_name_en: alert_code } });
  const list = [make("a", "issued", null, "statement"), make("b", "continued", "yellow", "warning"), make("c", "ended", "red", "warning"), make("d", "something new", "orange", "warning"), make("d", "issued", "orange", "warning"), make("e", "issued", "red", "warning", "2026-12-25T00:00:00Z")];
  assert.deepEqual(readAlerts(list, Date.parse("2026-12-25T12:00:00Z")).map((a) => a.title), ["D", "B", "A"]);
});

test("only real places are asked about, and outside Canada nobody asks Environment Canada", async () => {
  for (const bad of ["", "91,0", "0,181", "43.65", "1,1&x=2", "43.65,-79.37;"]) assert.equal(readSpot(bad), null, bad);
  assert.equal((await call("forecast?place=http://evil")).status, 502);
  await call("forecast?place=28.63,77.22");
  assert.ok(!asked.includes("api.weather.gc.ca"));
});

test("every weather code has words and a picture", () => {
  for (let c = 0; c < 100; c++) for (const day of [true, false]) for (const part of describe(c, day)) assert.ok(part);
  assert.deepEqual([describe(0, false), describe(61), describe(63), describe(65)], [["moon", "Clear"], ["rain", "Light rain"], ["rain", "Rain"], ["rain", "Heavy rain"]]);
});
