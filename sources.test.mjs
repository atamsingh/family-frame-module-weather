// Which service the forecast comes from, what happens when one says no, and the forecast that's kept. Run with: node --test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, mock, test } from "node:test";
import start, { shapeOwn, spells } from "./server.js";
import { summarize, reader, whole } from "./views.js";

const MIN = 60_000, HOUR = 60 * MIN;
const KEY = "made-up-key-1234567890";
const NOW = Date.parse("2026-12-25T14:15:00Z"); // London, in winter
const OWN = "api.pirateweather.net", OPEN = "api.open-meteo.com", AIR = "air-quality-api.open-meteo.com";
const real = globalThis.fetch;
let asked, act, saved, writes, key, server, logged, refreshed;

const sec = (iso) => Date.parse(iso) / 1000;
/** Pirate Weather's answer, with the fields of the example in its documentation, and those of version 2. */
const own = (now = Date.now()) => {
  const hour = Math.floor(now / HOUR) * 3600, day = Math.floor(now / (24 * HOUR)) * 86_400;
  return {
    latitude: 51.51, longitude: -0.13, timezone: "Europe/London", offset: 0, elevation: 12,
    currently: { time: Math.floor(now / 1000), summary: "Light Snow", icon: "light-snow", precipIntensity: 0.13, precipProbability: 0.72, precipType: "snow", temperature: 1.24, apparentTemperature: -3.1, humidity: 0.84, windSpeed: 16.71, windGust: 39.15, windBearing: 266, cloudCover: 1, uvIndex: 0.26, airQualityIndex: 41.6 },
    hourly: { data: Array.from({ length: 48 }, (_, i) => ({ time: hour + i * 3600, icon: i < 3 ? "snow" : i < 6 ? "possible-rain-day" : "clear-night", cloudCover: i < 6 ? 0.9 : 0.05, precipProbability: i < 3 ? 0.81 : 0.1, precipType: i < 3 ? "snow" : "none", precipAccumulation: i < 3 ? 0.44 : 0, liquidAccumulation: i < 3 ? 0.1 : 0, snowAccumulation: i < 3 ? 0.34 : 0, iceAccumulation: 0, temperature: 1.2 + i / 10, apparentTemperature: -999 })) },
    daily: { data: Array.from({ length: 8 }, (_, i) => ({ time: day + i * 86_400, icon: ["snow", "wind", "partly-cloudy-day", "sleet", "none", "heavy-rain", "thunderstorm", "fog"][i], cloudCover: 0.2, sunriseTime: day + i * 86_400 + 8 * 3600, sunsetTime: day + i * 86_400 + 16 * 3600, precipProbability: 0.86, liquidAccumulation: 0.25, snowAccumulation: 1.2472, iceAccumulation: 0, temperatureMin: -1.15, temperatureMax: 3.65, uvIndex: 0.27 })) },
  };
};
const open = (now = Date.now()) => {
  const start = Math.floor(now / (24 * HOUR)) * 24 * HOUR, iso = (t) => new Date(t).toISOString().slice(0, 16);
  const time = Array.from({ length: 96 }, (_, i) => iso(start + i * HOUR)), all = (v) => time.map(() => v), days = (v) => [v, v, v, v];
  return {
    timezone: "Europe/London",
    current: { time: iso(now), is_day: 1, temperature_2m: 7, apparent_temperature: 5, weather_code: 3, wind_speed_10m: 20, wind_direction_10m: 350, wind_gusts_10m: 41, relative_humidity_2m: 80 },
    hourly: { time, temperature_2m: all(6), apparent_temperature: all(4), precipitation_probability: all(5), rain: all(0), showers: all(0), snowfall: all(0), weather_code: all(3), is_day: all(1) },
    daily: { time: [0, 1, 2, 3].map((i) => iso(start + i * 24 * HOUR).slice(0, 10)), weather_code: days(3), temperature_2m_max: days(8), temperature_2m_min: days(2), precipitation_probability_max: days(5), rain_sum: days(0), showers_sum: days(0), snowfall_sum: days(0), sunrise: days("2026-12-25T08:05"), sunset: days("2026-12-25T15:56"), uv_index_max: days(1) },
  };
};
const no = (status, body = {}) => () => Response.json(body, { status });
const TOO_MANY = no(429, { error: true, reason: "Daily API request limit exceeded. Please try again tomorrow." });

const begin = () => start({
  refresh: () => refreshed++, key: async (id) => (id === "forecast" ? key : null),
  store: {
    get: async (k) => structuredClone(saved.get(k)), put: async (k, v) => { writes.push(k); saved.set(k, structuredClone(v)); },
    list: async () => [...saved].map(([key, value]) => ({ key, value })), delete: async (k) => void saved.delete(k),
  },
});
const restart = () => { server.stop(); server = begin(); };

beforeEach(() => {
  [asked, saved, writes, key, logged, refreshed] = [[], new Map(), [], null, [], 0];
  act = { [OWN]: () => Response.json(own()), [OPEN]: () => Response.json(open()), [AIR]: () => Response.json({ current: { us_aqi: 30 } }) };
  mock.timers.enable({ apis: ["setInterval", "Date"], now: NOW });
  for (const how of ["error", "log"]) mock.method(console, how, (...words) => logged.push(words.join(" ")));
  globalThis.fetch = async (url, options) => {
    const { host } = new URL(url);
    asked.push({ host, url: String(url), headers: options.headers, redirect: options.redirect });
    return (act[host] ?? no(404))();
  };
  server = begin();
});
afterEach(() => {
  server.stop();
  mock.timers.reset();
  mock.restoreAll();
  globalThis.fetch = real;
});
const LONDON = "51.51,-0.13";
const tile = async (place = LONDON, label = "London, England, United Kingdom") => {
  const r = await server.fetch(new Request(`http://module/forecast?${new URLSearchParams({ place, label })}`));
  return { status: r.status, ...(await r.json()) };
};
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((ok) => setImmediate(ok)); };
const later = async (minutes) => { for (let i = 0; i < minutes; i += 10) { mock.timers.tick(10 * MIN); await settle(); } };
const jump = (minutes) => mock.timers.setTime(Date.now() + minutes * MIN); // as if the computer slept
const count = (host) => asked.filter((a) => a.host === host).length;

test("Pirate Weather's answer becomes what the views draw", () => {
  const w = shapeOwn(own(NOW));
  assert.deepEqual(w.now, { time: "2026-12-25T14:15", icon: "snow", condition: "Light snow", temp: 1.24, feels: -3.1, humidity: 84, wind: 16.71, from: "W", gust: 39.15 });
  assert.deepEqual([w.zone, w.air, w.hours.length, w.days.length], ["Europe/London", 42, 48, 8]);
  assert.deepEqual(w.hours[0], { time: "2026-12-25T14:00", temp: 1.2, feels: 1.2, chance: 81, rain: 1, snow: 0.34, icon: "snow" });
  // What's only possible, or about wind, goes by the clouds.
  assert.deepEqual([w.hours[4].icon, w.hours[10].icon], ["cloud", "moon"]);
  assert.deepEqual(w.days.map((d) => d.condition), ["Snow", "Mostly sunny", "Partly cloudy", "Sleet", "Mostly sunny", "Heavy rain", "Thunderstorms", "Fog"]);
  const { icon, condition, ...first } = w.days[0];
  assert.deepEqual(first, { date: "2026-12-25", low: -1.15, high: 3.65, chance: 86, rain: 2.5, snow: 1.25, sunrise: "2026-12-25T08:00", sunset: "2026-12-25T16:00", uv: 0.27 });
});

test("what Pirate Weather doesn't know is left out, and times are the place's own", () => {
  const d = own(NOW);
  Object.assign(d.currently, { apparentTemperature: -999, windGust: -999, windBearing: undefined, humidity: undefined, airQualityIndex: -999, icon: "none" });
  Object.assign(d.daily.data[0], { sunriseTime: -999, sunsetTime: undefined, uvIndex: -999, precipProbability: -999, liquidAccumulation: undefined, snowAccumulation: undefined, precipAccumulation: 0.3, precipType: "rain" });
  const w = shapeOwn(d), today = w.days[0];
  assert.deepEqual([w.now.feels, w.now.gust, w.now.from, w.now.humidity, w.air, w.now.condition], [1.24, null, null, null, null, "Cloudy"]);
  assert.deepEqual([today.uv, today.chance, today.rain, today.snow, today.sunrise, today.sunset], [null, null, 3, 0, "2026-12-25T00:00", "2026-12-25T00:00"]);
  const there = shapeOwn({ ...own(NOW), timezone: "Asia/Kolkata" });
  assert.deepEqual([there.now.time, there.hours[0].time], ["2026-12-25T19:45", "2026-12-25T19:30"]);
});

test("without a key it's all Open-Meteo, as before", async () => {
  const w = await tile();
  assert.deepEqual([w.by, w.now.temp, w.air, w.notice, count(OWN), count(OPEN)], ["open", 7, 30, undefined, 0, 1]);
  await later(10);
  assert.equal(count(OPEN), 2);
});

test("with a key Pirate Weather is asked, and nobody else, in time for the month", async () => {
  key = `  ${KEY}\n`;
  const w = await tile();
  assert.deepEqual([w.by, w.now.temp, w.air, w.hours.length, w.days.length, count(OPEN), count(AIR)], ["own", 1.24, 42, 25, 8, 0, 0]);
  for (let i = 0; i < 144; i++) { await later(10); await tile(); }
  assert.ok(count(OWN) <= 73, `${count(OWN)} in a day`);
  // More places than the key is good for every 20 minutes.
  asked = [];
  const places = Array.from({ length: 8 }, (_, i) => `5${i}.5,0.1`);
  for (let i = 0; i < 144; i++) { await later(10); await Promise.all(places.map((p) => tile(p, `Town ${p}`))); }
  assert.ok(count(OWN) <= 322, `${count(OWN)} in a day`);
});

/** Pirate Weather, that takes the key in only one of the ways: "header", "path" or neither. The rest of the answer is up to `then`. */
const takes = (how, then = () => Response.json(own())) => () => {
  const a = asked.at(-1), inPath = new URL(a.url).pathname.split("/")[2] === encodeURIComponent(key);
  return (how === "path" ? inPath : how === "header" && a.headers.apikey === key) ? then() : no(401, { message: `${key} at ${a.url}` })();
};
const ways = () => asked.filter((a) => a.host === OWN).map((a) => (a.headers.apikey ? "header" : "path"));
const ODD = "made/up?key#1%&"; // one that needs encoding

for (const how of ["header", "path", "neither"]) for (const k of [KEY, ODD]) test(`a key that works by ${how} (${k === KEY ? "plain" : "with signs in it"}): asked right, and it shows up nowhere`, async () => {
  key = k;
  const seen = [], hidden = [k, encodeURIComponent(k)];
  act[OWN] = takes(how);
  const w = await tile();
  seen.push(JSON.stringify(w), JSON.stringify(await server.actions.forecast({ hours: true })));
  assert.deepEqual([w.by, w.notice], how === "neither" ? ["open", "The weather key doesn't work. Check it in Settings, Weather."] : ["own", undefined]);
  assert.deepEqual(ways(), how === "header" ? ["header"] : ["header", "path"]);
  // From then on it's one request, also for another place.
  if (how !== "neither") {
    await later(20);
    await tile("1,1", "Elsewhere");
    assert.deepEqual(ways().slice(how === "header" ? 1 : 2), [how, how]);
  }
  // Whatever goes wrong, with the key taken or not.
  const boom = (error) => () => { throw Object.assign(error, { cause: new Error(asked.at(-1).url) }); };
  for (const then of [no(429, { message: k }), no(500, { message: k }), no(404, { message: k }), () => new Response(`<b>${asked.at(-1).url}</b>`), () => Response.json({ ...own(), timezone: asked.at(-1).url }), boom(new TypeError(`unexpected redirect ${hidden}`)), boom(new DOMException(`${hidden}`, "TimeoutError"))])
    for (const answer of [then, takes(how, then)]) for (const other of [() => Response.json(open()), TOO_MANY]) {
      [act[OWN], act[OPEN]] = [answer, other];
      saved.clear();
      restart();
      seen.push(JSON.stringify(await tile()), JSON.stringify(await server.actions.forecast({ hours: true }).catch((e) => `${e.stack} ${e.cause}`)));
    }
  await later(20);
  const all = `${seen.join()}${logged.join()}${JSON.stringify([...saved])}`;
  for (const h of hidden) assert.ok(!all.includes(h));
  assert.ok(!all.includes("/forecast/"));
  for (const a of asked) {
    const has = hidden.some((h) => a.url.includes(h) || JSON.stringify(a.headers).includes(h));
    assert.deepEqual([has, a.redirect], a.host === OWN ? [true, "error"] : [false, "follow"], a.host);
    if (a.host === OWN) assert.match(new URL(a.url).pathname, /^\/forecast\/[^/]+\/51\.51,-0\.13$|\/1,1$/);
  }
});

test("a key is only wrong when it's refused both ways, not when the second try goes wrong some other way", async () => {
  key = KEY;
  for (const then of [no(500), () => { throw new DOMException("", "TimeoutError"); }]) {
    act[OWN] = () => (asked.at(-1).headers.apikey ? no(401) : then)();
    [asked, saved] = [[], new Map()];
    restart();
    assert.deepEqual([(await tile()).notice, ways()], [undefined, ["header", "path"]]);
  }
  act[OWN] = takes("path", no(429));
  restart();
  saved.clear();
  assert.match((await tile("1,1", "Elsewhere")).notice, /used up/);
});

test("a service that starts taking the key the other way is followed, and a new key starts afresh", async () => {
  key = KEY;
  act[OWN] = takes("path");
  await tile();
  [asked, act[OWN]] = [[], takes("header")];
  await later(20);
  assert.deepEqual([ways(), (await tile()).by], [["path", "header"], "own"]);
  act[OWN] = takes("path");
  await later(20);
  [asked, key] = [[], "another-made-up-key"];
  restart(); // as the frame does
  await tile("1,1", "Elsewhere");
  assert.deepEqual(ways(), ["header", "path"]);
});

test("a wrong key: Open-Meteo helps out and the page says so. When that fails too, the tile does", async () => {
  key = KEY;
  act[OWN] = no(401);
  const w = await tile();
  assert.deepEqual([w.by, w.notice], ["open", "The weather key doesn't work. Check it in Settings, Weather."]);
  act[OPEN] = no(503);
  assert.deepEqual(await tile("1,1", "Elsewhere"), { status: 502, error: "The weather key doesn't work. Check it in Settings, Weather." });
  await assert.rejects(server.actions.forecast({ place: "elsewhere" }), /key doesn't work/);
  // One with a stray character isn't even sent.
  [key, asked, act[OPEN]] = ["made up\u200b key", [], () => Response.json(open())];
  saved.clear();
  restart();
  assert.deepEqual([(await tile()).notice, count(OWN)], ["The weather key doesn't work. Check it in Settings, Weather.", 0]);
});

test("a key that's used up says that", async () => {
  key = KEY;
  act[OWN] = no(429);
  assert.match((await tile()).notice, /used up/);
  act[OPEN] = TOO_MANY;
  assert.match((await tile("1,1", "Elsewhere")).error, /used up/);
});

test("Pirate Weather being slow, down or odd is no reason for no forecast", async () => {
  key = KEY;
  for (const answer of [() => { throw new DOMException("The operation was aborted", "TimeoutError"); }, no(500), no(404), () => new Response("<html>"), () => new Response("null"), () => Response.json({ timezone: "Europe/London" }), () => Response.json({ ...own(), timezone: "Nowhere/Land" }), () => Response.json({ ...own(), hourly: { data: [] } }), () => Response.json({ ...own(), daily: { data: [{ time: "soon" }] } })]) {
    act[OWN] = answer;
    saved.clear();
    restart();
    const w = await tile();
    assert.deepEqual([w.status, w.by, w.notice], [200, "open", undefined], String(answer));
  }
  assert.ok(logged.some((l) => l === `weather: ${OWN} took too long`) && logged.some((l) => l === "weather: Pirate Weather gave an odd answer"), logged.join("\n"));
});

test("air quality that fails never hides the forecast", async () => {
  for (const answer of [no(429), no(500), () => Response.json({})]) {
    act[AIR] = answer;
    restart();
    saved.clear();
    assert.deepEqual([(await tile()).status, (await tile()).air], [200, null]);
  }
});

test("refused without a key: the tile says what to do, and it waits longer each time", async () => {
  act[OPEN] = TOO_MANY;
  assert.deepEqual(await tile(), { status: 502, error: "The forecast was refused. Add a key in Settings, Weather." });
  await assert.rejects(server.actions.forecast({}), /Add a key in Settings, Weather/);
  const at = [];
  for (let i = 1; i < 300; i++) { // a tile asks every minute
    jump(1);
    const before = count(OPEN);
    await tile();
    if (count(OPEN) > before) at.push(i);
  }
  const gaps = at.map((t, i) => t - (at[i - 1] ?? 0));
  assert.ok(gaps[0] <= 3 && gaps.every((g, i) => !i || g >= gaps[i - 1]) && Math.max(...gaps) <= 62 && Math.max(...gaps) >= 55, gaps.join());
  assert.ok(logged.some((l) => l.includes('answered 429 (Daily API request limit exceeded. Please try again tomorrow.). Open-Meteo is asked again in 2 minutes')), logged[0]);
  // And as soon as it works again, everything's as before.
  act[OPEN] = () => Response.json(open());
  jump(61);
  assert.equal((await tile()).status, 200);
});

test("several places refused at once count as one, and a longer wait is respected up to an hour", async () => {
  act[OPEN] = TOO_MANY;
  await Promise.all(["1,1", "2,2", "3,3"].map((p) => tile(p, p)));
  jump(2);
  const before = count(OPEN);
  await tile("4,4", "4,4");
  assert.equal(count(OPEN), before + 1);
  restart();
  act[OPEN] = () => Response.json({}, { status: 429, headers: { "retry-after": "86400" } });
  await tile();
  assert.match(logged.at(-1), /asked again in 60 minutes/);
});

test("a new key goes straight on, whatever was refused", async () => {
  act[OPEN] = TOO_MANY;
  await tile();
  key = KEY; // the frame starts the server half again then
  restart();
  assert.equal((await tile()).by, "own");
  // Also when the last forecast is still fresh.
  [key, act[OPEN]] = [null, () => Response.json(open())];
  saved.clear();
  restart();
  await tile();
  key = KEY;
  restart();
  assert.equal((await tile()).by, "own");
});

test("the last good forecast is there after a restart, also when it's refused, and says from when", async () => {
  await tile();
  act[OPEN] = TOO_MANY;
  restart();
  const soon = await tile();
  assert.deepEqual([soon.now.temp, soon.notice, count(OPEN)], [7, undefined, 1]); // new enough not to ask
  jump(20 * 60); // the next morning
  restart();
  const w = await tile();
  assert.deepEqual([w.status, w.now.time, w.days[0].date, w.hours[0].time, w.hours.length, w.notice], [200, "2026-12-25T14:15", "2026-12-26", "2026-12-26T10:00", 25, "The forecast was refused. Add a key in Settings, Weather."]);
  const [told] = (await server.actions.forecast({})).forecasts;
  assert.deepEqual([told.note, told.days[0].date], ["There's been no newer forecast since then.", "2026-12-26"]);
  // Once it says nothing about today any more, it's gone.
  jump(5 * 24 * 60);
  assert.deepEqual([(await tile()).status, saved.has(`forecast:${LONDON}`)], [502, true]);
  await later(10);
  assert.ok(!saved.has(`forecast:${LONDON}`));
});

test("a saved forecast from another version, or something else altogether, breaks nothing", async () => {
  act[OPEN] = no(503);
  for (const odd of [null, 1, {}, { now: {} }, { at: NOW, zone: "Nowhere/Land", now: { time: "2026-12-25T14:00" }, hours: [], days: [{ date: "2026-12-25" }] }]) {
    saved.set(`forecast:${LONDON}`, odd);
    restart();
    assert.equal((await tile()).status, 502);
  }
  // One without what came later still counts.
  saved.set(`forecast:${LONDON}`, { at: NOW - 3 * HOUR, zone: "Europe/London", now: { time: "2026-12-25T11:15", icon: "sun", condition: "Sunny", temp: 4 }, hours: [], days: [{ date: "2026-12-25", icon: "sun", low: 1, high: 5 }] });
  restart();
  const w = await tile();
  assert.deepEqual([w.status, w.alerts, w.now.temp], [200, [], 4]);
  assert.ok(summarize(whole(w), reader("metric")));
  await server.actions.forecast({ hours: true });
});

test("it's saved once an hour at most, only for places on the wall, and dropped with them", async () => {
  for (let i = 0; i < 12; i++) { await tile(); await later(10); }
  assert.deepEqual([writes.filter((k) => k.startsWith("forecast:")).length, count(OPEN)], [3, 13]); // at once, after an hour, and after two
  act["geocoding-api.open-meteo.com"] = () => Response.json({ results: [{ name: "Elsewhere", country: "Nowhere", latitude: 5, longitude: 5 }] });
  await server.actions.forecast({ place: "Elsewhere" });
  assert.deepEqual([...saved.keys()].filter((k) => k.startsWith("forecast:")), [`forecast:${LONDON}`]);
  for (let i = 0; i < 9; i++) { await tile("55.95,-3.19", "Edinburgh, Scotland, United Kingdom"); await later(10); }
  assert.deepEqual([...saved.keys()].filter((k) => k.startsWith("forecast:")), ["forecast:55.95,-3.19"]);
  // With every screen off, a restart forgets nothing.
  restart();
  await later(30);
  assert.ok(saved.has("forecast:55.95,-3.19"));
});

test("alerts go on while the forecast is refused", async () => {
  const at = "43.65,-79.38", alert = (name) => () => Response.json({ features: name ? [{ properties: { alert_code: name, alert_type: "warning", alert_name_en: name, risk_colour_en: "red", status_en: "issued", alert_text_en: "", event_end_datetime: "2027-01-01T00:00:00Z" } }] : [] });
  act["api.weather.gc.ca"] = alert("");
  await tile(at, "Somewhere, Ontario");
  act[OPEN] = TOO_MANY;
  act["api.weather.gc.ca"] = alert("wind warning");
  await later(10);
  assert.deepEqual((await tile(at, "Somewhere, Ontario")).alerts.map((a) => a.title), ["Wind warning"]);
  assert.ok(refreshed);
});

test("an alert that has ended isn't told, to a view or an assistant", async () => {
  const at = "43.65,-79.38", ended = { title: "Wind warning", kind: "warning", colour: "red", text: "", ends: "2026-12-25T13:00:00Z" };
  act["api.weather.gc.ca"] = no(503);
  await tile(at, "Somewhere, Ontario");
  saved.set(`forecast:${at}`, { ...saved.get(`forecast:${at}`), alerts: [ended, { ...ended, title: "Snow warning", ends: null }] });
  restart();
  assert.deepEqual((await tile(at, "Somewhere, Ontario")).alerts.map((a) => a.title), ["Snow warning"]);
  assert.deepEqual((await server.actions.forecast({ place: "somewhere" })).forecasts[0].alerts.map((a) => a.title), ["Snow warning"]);
});

const hour = (i, chance, more = {}) => ({ time: `2026-12-25T${String(i).padStart(2, "0")}:00`, temp: 5, chance, rain: 0, snow: 0, icon: "rain", ...more });
test("assistants hear when it starts and stops, by the same numbers as the tile's sentence", () => {
  const all = [0, 40, 70, 90, 50, 10, 0, 35, 45, 20, 80, 90].map((c, i) => hour(i, c, { rain: c > 60 ? 1.5 : 0 }));
  assert.deepEqual(spells(all).map((s) => [s.what, s.from.slice(11), s.until?.slice(11), s.chance, s.rain]), [["rain", "02:00", "05:00", 90, 3], ["rain", "07:00", "09:00", 45, 0], ["rain", "10:00", undefined, 90, 3]]);
  const [first] = spells([10, 80, 5].map((c, i) => hour(i, c)), true);
  assert.deepEqual([first.now, first.until], [true, "2026-12-25T02:00"]);
  assert.deepEqual(spells([hour(0, null), hour(1, null, { snow: 1, icon: "snow" }), hour(2, null)]).map((s) => [s.what, s.from.slice(11), s.until.slice(11), s.chance]), [["snow", "01:00", "02:00", undefined]]);
  assert.deepEqual([spells([]), spells([hour(0, 5)])], [[], []]);
});

test("an assistant's answer has them, without asking for hours", async () => {
  key = KEY;
  await tile();
  const [w] = (await server.actions.forecast({})).forecasts;
  assert.deepEqual(w.rain_and_snow, [{ what: "snow", now: true, from: undefined, until: "2026-12-25T17:00", chance_percent: 81, rain: 3, snow: 1 }]);
  assert.equal(w.hours, undefined);
});

test("the key is optional, and has the name the server half asks for", () => {
  const { keys } = JSON.parse(readFileSync(new URL("./module.json", import.meta.url)));
  assert.deepEqual(keys.map((k) => [k.id, k.optional]), [["forecast", true]]);
});
