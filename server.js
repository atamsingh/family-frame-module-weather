// Weather's server half: finds places, fetches forecasts, and keeps them fresh on its own schedule.
//
// Forecasts come from Open-Meteo, which needs no key but limits each internet address, and in the cloud many programs share one. With
// a key of the family's own, Pirate Weather is asked first, and Open-Meteo when that fails.
//
// What's saved:
// - `wall`: the places on the wall, as { place, label, name, units } each, and only when they change. Only the tiles know theirs, so
//   they send it along. It's for assistants, who also ask when no screen is on.
// - `forecast:<place>`: the last good forecast, for after a restart. Once an hour at most, because writing one every few minutes would
//   keep a free database from ever sleeping.
// - `requests`: how many the key was used for this month.

const EVERY = 10 * 60_000; // how often forecasts are fetched again
const FRESH = 15 * 60_000; // older than this, whoever asks waits for a new one
const WANTED = 60 * 60_000; // a place nobody asked about for this long is dropped
const PAUSE = 60_000; // after a failure
const MOST = 40; // places at once
const HOURS = 25; // how many the views get
const KNOWN_HOURS = 72; // and how many are kept, so an old forecast still has some
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const SAVED = HOUR; // how old the saved forecast gets before a newer one takes its place
const LONGEST = HOUR; // between tries after a service said no
const SHOWN = 15 * 60_000; // every tile asks at least once in this time, so one that didn't has gone from the wall
const OLD = 2 * 60 * 60_000; // a forecast nobody could renew for this long no longer says what it's like now

// A free key is good for 10,000 requests a month, 322 a day. Two places every 10 minutes are 288, and so are four every 20. The rest is for
// restarts and for places that assistants ask about.
const KEY_MONTH = 10_000;
const KEY_SPARE = 1000;
const KEY_EACH = 5 * 60_000; // how long each place takes up
const KEY_SLOWEST = 6 * HOUR; // when there's next to nothing left
const KEY_AHEAD = 20; // counted before they're made, so a crash forgets none, and it isn't saved each time

const OWN = "https://api.pirateweather.net/forecast";
const FORECAST = "https://api.open-meteo.com/v1/forecast";
const AIR = "https://air-quality-api.open-meteo.com/v1/air-quality";
const CITIES = "https://geocoding-api.open-meteo.com/v1/search";
const POSTAL = "https://api.zippopotam.us";
const ALERTS = "https://api.weather.gc.ca/collections/weather-alerts/items";

/** An error with words fit for the wall. */
class Sorry extends Error {}

/** Something that went wrong with a service, in words that are safe to log: an error from outside could have a key in it. */
class Trouble extends Error {}
/** A service that said no: "key" when it's the key, "used" when that has nothing left, or "busy". */
class Refused extends Trouble {
  constructor(message, why, wait) {
    super(message);
    this.why = why;
    this.wait = wait;
  }
}

/**
 * The answer as JSON, or null when there's none. With `key` it's a service of the family's own: the key is in the address when `inPath`,
 * and in a header otherwise. So an address is never told to anyone, only its host.
 */
async function get(url, params = {}, { key, inPath, seconds = 15, heard } = {}) {
  const host = new URL(url).host;
  let r;
  try {
    r = await fetch(`${url}?${new URLSearchParams(params)}`, {
      signal: AbortSignal.timeout(seconds * 1000), headers: { "user-agent": "family-frame-weather", ...(key && !inPath && { apikey: key }) },
      redirect: key ? "error" : "follow", // a key goes nowhere else
    });
  } catch (e) {
    throw new Trouble(`${host} ${e?.name === "TimeoutError" ? "took too long" : "couldn't be reached"}`);
  }
  heard?.(r);
  if (r.status === 404) return null;
  if ([401, 403, 429].includes(r.status)) {
    // Open-Meteo says which limit it was. That's for the log.
    const said = key ? "" : String((await readJson(r).catch(() => null))?.reason ?? "").replace(/[^\x20-\x7e]/g, " ").slice(0, 120);
    throw new Refused(`${host} answered ${r.status}${said && ` (${said})`}`, !key ? "busy" : r.status === 429 ? "used" : "key", Number(r.headers.get("retry-after")) * 1000 || 0);
  }
  if (!r.ok) throw new Trouble(`${host} answered ${r.status}`);
  return readJson(r).catch(() => { throw new Trouble(`${host} gave an odd answer`); });
}
async function readJson(r) {
  const parts = [];
  let size = 0;
  for await (const part of r.body) {
    if ((size += part.length) > 4_000_000) throw new Error("too long");
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString());
}

/** What the clock says at a place, like 2027-01-12T14:05. */
const clocks = new Map(); // making one takes long, and a forecast needs it hundreds of times
const there = (moment, zone) => {
  if (!clocks.has(zone)) clocks.set(zone, new Intl.DateTimeFormat("sv-SE", { timeZone: zone, dateStyle: "short", timeStyle: "short" }));
  return clocks.get(zone).format(moment).replace(" ", "T");
};

// ---- places

/** About a kilometre: close enough for weather, and an exact address never leaves the house. */
const spot = (lat, lon) => `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}`;

export function readSpot(text) {
  const m = /^(-?\d{1,2}(?:\.\d{1,4})?),(-?\d{1,3}(?:\.\d{1,4})?)$/.exec(text ?? "");
  if (!m || Math.abs(m[1]) > 90 || Math.abs(m[2]) > 180) return null;
  return { lat: Number(m[1]), lon: Number(m[2]) };
}

/** Which country's postal codes it looks like, and the part that's enough to find it. */
export function postalOf(text) {
  const t = text.toUpperCase().replace(/[\s-]/g, "");
  if (/^[ABCEGHJ-NPRSTVXY]\d[A-Z](\d([A-Z]\d?)?)?$/.test(t)) return { country: "ca", code: t.slice(0, 3) };
  if (/^\d{5}$/.test(t)) return { country: "us", code: t };
  if (/^\d{6}$/.test(t)) return { country: "in", code: t };
  return null;
}

async function places(query) {
  const q = query.trim().slice(0, 80);
  if (q.length < 2) return [];
  const postal = postalOf(q);
  if (postal) {
    const found = await get(`${POSTAL}/${postal.country}/${postal.code}`);
    const p = found?.places?.[0];
    if (!p) return [];
    // "Downtown Toronto (CN Tower / King and Spadina / …)"
    const name = p["place name"].replace(/\s*\(.*$/, "");
    const label = [name, p.state, postal.country === "ca" ? "" : found.country].filter(Boolean).join(", ");
    return [{ value: spot(p.latitude, p.longitude), label: `${label} (${postal.code})` }];
  }
  const found = (await get(CITIES, { name: q, count: "10", language: "en", format: "json" }))?.results ?? [];
  // Canada first, otherwise in the order they came: biggest first.
  found.sort((a, b) => (b.country_code === "CA") - (a.country_code === "CA"));
  const seen = new Set();
  return found.flatMap((r) => {
    const label = [r.name, r.admin1 === r.name ? "" : r.admin1, r.country_code === "CA" ? "" : r.country].filter(Boolean).join(", ");
    if (seen.has(label)) return [];
    seen.add(label);
    return [{ value: spot(r.latitude, r.longitude), label }];
  });
}

/** The places for what an assistant wrote, which can be "London, England": the city search mostly goes by the name alone. */
async function search(text) {
  const [city, ...rest] = text.toLowerCase().split(",").map((t) => t.trim()).filter(Boolean);
  const found = await places(text);
  if (!rest.length) return found;
  const exact = (list) => list.filter(({ label }) => {
    const [name, ...region] = label.toLowerCase().split(", ");
    return name === city && rest.every((part) => region.join(", ").includes(part));
  });
  const first = exact(found);
  if (first.length) return first;
  const second = exact(await places(city));
  return second.length ? second : found;
}

// ---- forecasts

/** WMO weather codes, as Open-Meteo gives them: a picture and plain words. */
export function describe(code, day = true) {
  const sky = (sun, moon) => (day ? sun : moon);
  if (code === 0) return [sky("sun", "moon"), day ? "Sunny" : "Clear"];
  if (code === 1) return [sky("sun", "moon"), day ? "Mostly sunny" : "Mostly clear"];
  if (code === 2) return [sky("cloud-sun", "cloud-moon"), "Partly cloudy"];
  if (code === 45 || code === 48) return ["fog", "Fog"];
  if (code >= 51 && code <= 55) return ["rain", "Drizzle"];
  if (code === 56 || code === 57) return ["rain", "Freezing drizzle"];
  if (code >= 61 && code <= 65) return ["rain", ["Light rain", "", "Rain", "", "Heavy rain"][code - 61] || "Rain"];
  if (code === 66 || code === 67) return ["rain", "Freezing rain"];
  if (code >= 71 && code <= 77) return ["snow", code === 71 ? "Light snow" : code === 75 ? "Heavy snow" : "Snow"];
  if (code >= 80 && code <= 82) return ["rain", "Showers"];
  if (code === 85 || code === 86) return ["snow", "Snow showers"];
  if (code >= 95) return ["storm", "Thunderstorms"];
  return ["cloud", "Cloudy"];
}

const compass = (degrees) => ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(degrees / 45) % 8] ?? null;

/** Open-Meteo's answer, in the shape the views draw. Times are the place's own, without an offset. */
export function shape(d) {
  const { current: c, hourly: h, daily: y } = d;
  const [icon, condition] = describe(c.weather_code, !!c.is_day);
  const from = Math.max(0, h.time.findIndex((t) => t.slice(0, 13) === c.time.slice(0, 13)));
  return {
    zone: d.timezone,
    now: {
      time: c.time, icon, condition, temp: c.temperature_2m, feels: c.apparent_temperature, humidity: c.relative_humidity_2m,
      wind: c.wind_speed_10m, from: compass(c.wind_direction_10m), gust: c.wind_gusts_10m,
    },
    hours: h.time.slice(from, from + KNOWN_HOURS).map((time, k) => {
      const i = from + k;
      return { time, temp: h.temperature_2m[i], feels: h.apparent_temperature[i], chance: h.precipitation_probability[i] ?? null, rain: (h.rain[i] ?? 0) + (h.showers[i] ?? 0), snow: h.snowfall[i] ?? 0, icon: describe(h.weather_code[i], !!h.is_day[i])[0] };
    }).filter((x) => x.temp !== null),
    days: y.time.map((date, i) => {
      const [picture, words] = describe(y.weather_code[i]);
      return {
        date, icon: picture, condition: words, low: y.temperature_2m_min[i], high: y.temperature_2m_max[i], chance: y.precipitation_probability_max[i] ?? null,
        rain: (y.rain_sum[i] ?? 0) + (y.showers_sum[i] ?? 0), snow: y.snowfall_sum[i] ?? 0, sunrise: y.sunrise[i], sunset: y.sunset[i], uv: y.uv_index_max[i],
      };
    }).filter((x, i) => x.low !== null && x.high !== null && y.weather_code[i] !== null), // far-off days can be incomplete
  };
}

/** Pirate Weather's icons as WMO codes, and those there's no code for. The rest, like "wind" and "possible-rain", go by the clouds. */
const CODES = {
  clear: 0, "mostly-clear": 1, "partly-cloudy": 2, "mostly-cloudy": 3, cloudy: 3, fog: 45, mist: 45, drizzle: 51, "light-rain": 61, rain: 63, "heavy-rain": 65,
  flurries: 71, "light-snow": 71, snow: 73, "heavy-snow": 75, thunderstorm: 95, hail: 95,
};
const SLEET = ["rain", "Sleet"];
const FREEZING = ["rain", "Freezing rain"];
const OTHERS = {
  "freezing-drizzle": ["rain", "Freezing drizzle"], "light-freezing-rain": FREEZING, "freezing-rain": FREEZING, "heavy-freezing-rain": FREEZING, sleet: SLEET, "very-light-sleet": SLEET, "light-sleet": SLEET, "heavy-sleet": SLEET, mixed: ["snow", "Rain and snow"], haze: ["fog", "Haze"], smoke: ["fog", "Smoke"],
};

function picture({ icon = "", cloudCover, precipType }, day) {
  const [, name, when] = /^(.*?)(?:-(day|night))?$/.exec(icon);
  if (OTHERS[name]) return OTHERS[name];
  const clouds = cloudCover <= 0.125 ? 0 : cloudCover <= 0.375 ? 1 : cloudCover <= 0.625 ? 2 : 3;
  return describe(name === "precipitation" ? (precipType === "snow" ? 73 : 63) : CODES[name] ?? clouds, when ? when === "day" : day);
}

/** A number, or null for what Pirate Weather doesn't know: that's -999, or not there. */
const num = (v) => (typeof v === "number" && v > -900 ? v : null);

const FALLS = { rain: "Rain", snow: "Snow", ice: "Freezing rain", sleet: "Sleet", mixed: "Rain or snow" };
const DRIZZLE = 0.25; // mm an hour, as water: less isn't worth a word. Pirate Weather itself calls everything under 0.4 very light.
const STILL = 0.1; // but what was said already stays until there's less than this, so an answer doesn't come and go

/**
 * The next hour, when something falls in it: `spells` of { what, from, to, begins, ends }, with `to` null for one that's still going when the
 * minutes end, and `rates` in mm an hour for each minute since `from`. Only from a radar, or a model with an answer for every 15 minutes: any other
 * one has hours or more between its numbers, and says nothing about minutes. `last` is the forecast before this.
 */
export function soonOf(d, last) {
  const sources = d.flags?.sources, minutes = d.minutely?.data;
  if (!Array.isArray(sources) || !Array.isArray(minutes)) return null;
  // The chance comes from slower models, also where a radar sees what falls. So with a radar, it's enough that they think it possible.
  const least = sources.includes("librewxr") ? 0.3 : sources.includes("hrrrsubh") ? 0.6 : null;
  if (least === null) return null;
  const rows = [];
  for (const m of minutes) {
    const [time, rate, chance] = [m?.time, m?.precipIntensity, m?.precipProbability].map(num), what = m?.precipType;
    if (time === null || rate === null || chance === null || (what !== "none" && !FALLS[what]) || (rows.length && time !== rows.at(-1).time + 60)) break;
    rows.push({ time, rate: what === "none" ? 0 : rate, chance, what });
  }
  if (rows.length < 30) return null;

  const said = (t) => (last?.soon?.spells ?? []).some((s) => t >= s.from - 5 * MINUTE && t < (s.to ?? last.soon.to + 15 * MINUTE) + 5 * MINUTE);
  const wet = rows.map(({ time, rate, chance }) => (said(time * 1000) ? rate >= STILL && chance >= least - 0.1 : rate >= DRIZZLE && chance >= least));
  /** Stretches of one or the other: [wet, first, after the last]. */
  const runs = () => wet.reduce((all, w, i) => (all.at(-1)?.[0] === w ? (all.at(-1)[2] = i + 1) : all.push([w, i, i + 1]), all), []);
  const change = (which) => { for (const [w, a, b] of runs()) if (which(w, b - a, a, b)) wet.fill(!w, a, b); };
  const going = (a) => a === 0 && said(rows[0].time * 1000);
  change((w, long, a, b) => !w && long <= 2 && a > 0 && b < rows.length);
  change((w, long, a) => w && long < 5 && !going(a)); // a stray minute or two
  change((w, long, a, b) => !w && long < 10 && b < rows.length && (a > 0 || going(a))); // a short break
  // Whether it really stops is only clear after a while without.
  change((w, long, a, b) => !w && long < 10 && a > 0 && b === rows.length);

  const at = (i) => rows[i].time * 1000, clock = (t) => there(t, d.timezone);
  const spells = runs().filter(([w]) => w).map(([, a, b]) => {
    const sums = {};
    for (const r of rows.slice(a, b)) if (r.what !== "none") sums[r.what] = (sums[r.what] ?? 0) + r.rate;
    const [what] = Object.entries(sums).sort((x, y) => y[1] - x[1])[0] ?? ["rain"], to = b < rows.length ? at(b) : null;
    return { what: FALLS[what], from: at(a), to, begins: clock(at(a)), ends: to && clock(to) };
  });
  return spells.length ? { from: at(0), to: at(rows.length - 1) + MINUTE, spells, rates: rows.map((r) => Math.round(r.rate * 100) / 100) } : null;
}

/**
 * Lightning close by, seen from satellites: { within, at }, in kilometres. `lightningCount` counts strikes within 15 km, and nothing else.
 * `nearestStormDistance` is from those strikes too when there are any that close, and otherwise often from a model's rain. So it only counts
 * with the first. It goes by squares of about 4 km, so it's told in steps, rounded up.
 */
function lightningOf(c) {
  if (!(num(c.lightningCount) > 0)) return null;
  const far = num(c.nearestStormDistance);
  return { within: far === null || far < 0 ? 15 : Math.min(15, Math.ceil((far + 3) / 5) * 5), at: c.time * 1000 };
}

/**
 * Smoke near the ground, in micrograms in a cubic metre, when there's a lot: from 55.5 fine particles are "unhealthy" for everyone in the US
 * air quality index. Outside North America it's a rough estimate, so the air has to be poor as well.
 */
function smokeOf(c, air, last) {
  const smoke = num(c.smoke);
  return smoke >= (last?.smoke ? 45 : 55.5) && (air === null || air > (last?.smoke ? 90 : 100)) ? Math.round(smoke) : null;
}

/** Pirate Weather's answer (version 2, in "ca" units) in the same shape. `last` is the forecast before it. */
export function shapeOwn(d, last) {
  const { currently: c, timezone: zone } = d;
  const round = (v) => Math.round(v * 100) / 100;
  const percent = (v) => (num(v) === null ? null : Math.round(v * 100));
  const at = (seconds) => there(seconds * 1000, zone);
  /** Millimetres of rain and centimetres of snow. Both come in centimetres. */
  const falls = (x) => {
    const all = num(x.precipAccumulation) ?? 0, snowy = x.precipType === "snow";
    const rain = num(x.liquidAccumulation) ?? (snowy ? 0 : all);
    return { rain: round((rain + (num(x.iceAccumulation) ?? 0)) * 10), snow: round(num(x.snowAccumulation) ?? (snowy ? all : 0)) };
  };
  /** { ice }: freezing rain, in millimetres, if there's any. It's in the rain too. Sleet is counted with it, so only the kind of what falls tells them apart. */
  const freezing = (x) => (x.precipType === "ice" && x.precipProbability >= 0.3 && x.iceAccumulation >= 0.01 ? { ice: round(x.iceAccumulation * 10) } : {});
  const time = at(c.time), sun = new Map();
  const days = d.daily.data.map((x) => {
    const date = at(x.time).slice(0, 10), [up, down] = [num(x.sunriseTime), num(x.sunsetTime)];
    if (up && down) sun.set(date, [up, down]);
    const [icon, condition] = picture(x, true);
    return {
      date, icon, condition, low: num(x.temperatureMin), high: num(x.temperatureMax), chance: percent(x.precipProbability), ...falls(x), ...freezing(x),
      sunrise: up && down ? at(up) : `${date}T00:00`, sunset: up && down ? at(down) : `${date}T00:00`, uv: num(x.uvIndex), // midnight twice when it doesn't rise or set, as Open-Meteo does
    };
  }).filter((x) => x.low !== null && x.high !== null && x.date >= time.slice(0, 10));
  const light = (seconds) => {
    const [up, down] = sun.get(at(seconds).slice(0, 10)) ?? [];
    const hour = Number(at(seconds).slice(11, 13));
    return up ? seconds >= up && seconds < down : hour >= 7 && hour < 19;
  };
  const hours = d.hourly.data.slice(0, KNOWN_HOURS).map((x) => {
    const temp = num(x.temperature);
    return { time: at(x.time), temp, feels: num(x.apparentTemperature) ?? temp, chance: percent(x.precipProbability), ...falls(x), ...freezing(x), icon: picture(x, light(x.time))[0] };
  }).filter((x) => x.temp !== null && x.time.slice(0, 13) >= time.slice(0, 13));
  // What's special is only there when there's something of it.
  for (const day of days) {
    const most = Math.max(day.ice ?? 0, hours.reduce((n, h) => n + (h.time.startsWith(day.date) ? h.ice ?? 0 : 0), 0));
    if (most) day.ice = round(most);
  }
  const air = num(c.airQualityIndex) === null ? null : Math.round(c.airQualityIndex);
  const more = Object.entries({ soon: soonOf(d, last), lightning: lightningOf(c), smoke: smokeOf(c, air, last) }).filter(([, v]) => v !== null);
  const [icon, condition] = picture(c, light(c.time)), temp = num(c.temperature) ?? hours[0].temp;
  return {
    zone, hours, days, air, ...Object.fromEntries(more),
    now: { time, icon, condition, temp, feels: num(c.apparentTemperature) ?? temp, humidity: percent(c.humidity), wind: num(c.windSpeed), from: num(c.windBearing) === null ? null : compass(c.windBearing), gust: num(c.windGust) },
  };
}

const KIND = ["warning", "watch", "advisory", "statement"];
const COLOUR = ["red", "orange", "yellow"];

/** Environment Canada's alerts, worst first. Everything counts except what has ended: its other statuses vary. */
export function readAlerts(features, now = Date.now()) {
  const seen = new Set();
  return features.flatMap(({ properties: p }) => {
    const ends = p.event_end_datetime ?? p.expiration_datetime;
    if (p.status_en === "ended" || (ends && Date.parse(ends) <= now) || seen.has(p.alert_code)) return [];
    seen.add(p.alert_code);
    const name = p.alert_name_en || "weather alert";
    return [{
      kind: KIND.includes(p.alert_type) ? p.alert_type : "statement", colour: COLOUR.includes(p.risk_colour_en) ? p.risk_colour_en : "yellow",
      title: name[0].toUpperCase() + name.slice(1), text: String(p.alert_text_en ?? "").trim(), ends: ends ?? null,
    }];
  }).sort((a, b) => COLOUR.indexOf(a.colour) - COLOUR.indexOf(b.colour) || KIND.indexOf(a.kind) - KIND.indexOf(b.kind));
}

const mayBeCanada = ({ lat, lon }) => lat > 41.6 && lat < 84 && lon > -141.1 && lon < -52.5;

const SERVICES = {
  own: {
    name: "Pirate Weather",
    // Its documentation has the key in the address, and in one place in a header, with something else in the address. A header is more
    // private, so that's tried first. Only a key that's refused both ways is wrong. `way.inPath` remembers which one it is, and
    // `way.sent` and `way.heard` count.
    ask: async (at, key, way, last) => {
      const by = async (inPath) => {
        way.sent?.();
        try {
          const answer = await get(`${OWN}/${inPath ? encodeURIComponent(key) : "key-in-header"}/${at.lat},${at.lon}`, { units: "ca", version: 2, icon: "pirate", aqiunits: "us", exclude: "alerts" }, { key, inPath, seconds: 10, heard: way.heard });
          way.inPath = inPath;
          return answer;
        } catch (e) {
          if (e.why === "used") way.inPath = inPath; // it knows the key
          throw e;
        }
      };
      const first = way.inPath ?? false;
      return shapeOwn(await by(first).catch((e) => {
        if (e.why === "key") return by(!first);
        throw e;
      }), last);
    },
  },
  open: {
    name: "Open-Meteo",
    ask: async (at) => shape(await get(FORECAST, {
      latitude: at.lat, longitude: at.lon, timezone: "auto", forecast_days: 16,
      current: "is_day,temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,relative_humidity_2m",
      hourly: "temperature_2m,apparent_temperature,precipitation_probability,weather_code,is_day,rain,showers,snowfall",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,rain_sum,showers_sum,snowfall_sum,sunrise,sunset,uv_index_max",
    })),
  },
  air: {
    name: "Open-Meteo's air quality",
    ask: async (at) => (await get(AIR, { latitude: at.lat, longitude: at.lon, timezone: "auto", current: "us_aqi" })).current.us_aqi,
  },
};

const alertsAt = async (at) => {
  if (!mayBeCanada(at)) return [];
  const box = [at.lon - 0.01, at.lat - 0.01, at.lon + 0.01, at.lat + 0.01].map((n) => n.toFixed(3)).join();
  return readAlerts((await get(ALERTS, { f: "json", lang: "en", limit: 50, skipGeometry: true, bbox: box })).features);
};
const going = (alerts) => alerts.filter((a) => !a.ends || Date.parse(a.ends) > Date.now());

/** Whether it's a forecast that says something about today. What was saved can be days old, or from another version. */
const useful = (d) => !!d?.now?.time && Array.isArray(d.hours) && Array.isArray(d.days) && d.days.some((x) => x.date === there(Date.now(), d.zone).slice(0, 10));

// ---- for assistants

/**
 * When it rains or snows, from the hours. By the same numbers as the sentence in the tiles: it starts when 60% is reached, and stops
 * below 30%. What never gets to 60% is there too, with its chance. `wet` is whether it does so already.
 */
export function spells(hours, wet = false) {
  const falls = (h) => h.rain >= 0.1 || h.snow >= 0.1;
  const likely = (h) => (h.chance == null ? falls(h) : h.chance >= 60), dry = (h) => (h.chance == null ? !falls(h) : h.chance < 30);
  const found = [];
  let spell = null;
  hours.forEach((h, i) => {
    if (dry(h) && !(wet && i === 0)) {
      if (spell) spell.until = h.time;
      return void (spell = null);
    }
    if (!spell) found.push((spell = { now: wet && i === 0, hours: [] }));
    spell.hours.push(h);
  });
  return found.map(({ now, hours: all, until }) => {
    const first = now ? 0 : Math.max(0, all.findIndex(likely)), those = all.slice(first), chances = those.map((h) => h.chance).filter((c) => c != null);
    const kinds = those.map((h) => (h.icon === "storm" ? "thunderstorms" : h.icon === "snow" || (h.icon !== "rain" && h.temp <= 0) ? "snow" : "rain"));
    const sum = (key) => those.reduce((n, h) => n + (h[key] ?? 0), 0);
    return { what: [...new Set(kinds)].join(" and "), now, from: those[0].time, until, chance: chances.length ? Math.max(...chances) : undefined, rain: sum("rain"), snow: sum("snow") };
  });
}

// ---- for assistants

/** A forecast in few words, in the units people chose. Times are the place's own. */
export function tell({ label, name, units }, data, { days = 3, hours = false } = {}) {
  const us = units === "us";
  const round = (n, to = 1) => Math.round(n * to) / to + 0; // never -0
  const temp = (c) => round(us ? c * 1.8 + 32 : c);
  const wind = (kmh) => (kmh == null ? undefined : round(us ? kmh / 1.609 : kmh));
  const rain = (mm) => (us ? round(mm / 25.4, 100) : round(mm, 10));
  const snow = (cm) => round(us ? cm / 2.54 : cm, 10);
  const { now } = data, time = there(Date.now(), data.zone), old = Date.now() - data.at > OLD;
  const ahead = data.hours.filter((h) => h.time.slice(0, 13) >= time.slice(0, 13)).slice(0, HOURS);
  const coming = data.soon?.to > Date.now() ? data.soon.spells.filter((s) => (s.to ?? data.soon.to) > Date.now()).map((s) => ({
    what: s.what.toLowerCase(), starts: s.from > Date.now() ? s.begins : undefined, stops: s.ends ?? undefined,
  })).filter((s) => s.starts || s.stops) : [];
  const freezing = ahead.reduce((all, h, i) => {
    if (!h.ice) return all;
    if (ahead[i - 1]?.ice) all.at(-1).amount += h.ice;
    else all.push({ from: h.time, until: undefined, amount: h.ice });
    all.at(-1).until = ahead[i + 1]?.time;
    return all;
  }, []).map((f) => ({ ...f, amount: rain(f.amount) || undefined }));
  return {
    place: label, called: name || undefined,
    units: us ? "°F, mph, inches" : "°C, km/h, rain in mm, snow in cm",
    now: {
      time: now.time, condition: now.condition, temperature: temp(now.temp), feels_like: temp(now.feels ?? now.temp), wind: wind(now.wind), gusts: wind(now.gust), wind_from: now.from ?? undefined,
      humidity_percent: now.humidity ?? undefined, us_air_quality_index: data.air ?? undefined,
    },
    note: old ? "There's been no newer forecast since then." : undefined,
    days: data.days.filter((d) => d.date >= time.slice(0, 10)).slice(0, days).map((d) => ({
      date: d.date, condition: d.condition, low: temp(d.low), high: temp(d.high), chance_percent: d.chance ?? undefined, rain: rain(d.rain), snow: snow(d.snow), ...(d.ice && { freezing_rain: rain(d.ice) }),
      uv: d.uv == null ? undefined : round(d.uv), sunrise: d.sunrise?.slice(11), sunset: d.sunset?.slice(11),
    })),
    // These are only there when there's something to say.
    next_hour: coming.length ? coming : undefined,
    lightning: !old && data.lightning && Date.now() < data.lightning.at + 30 * MINUTE ? {
      [us ? "within_miles" : "within_km"]: us ? Math.ceil(data.lightning.within / 1.609) : data.lightning.within, seen: there(data.lightning.at, data.zone),
    } : undefined,
    smoke_micrograms_per_m3: (!old && data.smoke) || undefined,
    freezing_rain: freezing.length ? freezing : undefined,
    rain_and_snow: ahead.length ? spells(ahead, !old && ["rain", "snow", "storm"].includes(now.icon)).map((x) => ({
      what: x.what, now: x.now || undefined, from: x.now ? undefined : x.from, until: x.until, chance_percent: x.chance, rain: rain(x.rain) || undefined, snow: snow(x.snow) || undefined,
    })) : undefined,
    hours: hours ? ahead.map((h) => ({
      time: h.time, temperature: temp(h.temp), feels_like: temp(h.feels ?? h.temp), chance_percent: h.chance ?? undefined, rain: rain(h.rain), snow: snow(h.snow), ...(h.ice && { freezing_rain: rain(h.ice) }),
    })) : undefined,
    alerts: data.canada ? going(data.alerts).map((a) => ({
      title: a.title, kind: a.kind, colour: a.colour, until: a.ends ? there(Date.parse(a.ends), data.zone) : undefined, text: a.text.length > 600 ? `${a.text.slice(0, 600)}…` : a.text,
    })) : undefined,
    alerts_note: data.canada && !data.alertsChecked ? "Alerts couldn't be checked just now, so there may be others." : undefined,
  };
}

const SOON = "Couldn't get the weather. Trying again soon.";
const WHY = {
  key: "The weather key doesn't work. Check it in Settings, Weather.",
  used: "The weather key is used up. It works again when its month is over.",
  busy: "The forecast was refused. Add a key in Settings, Weather.",
};

export default function start(rails) {
  /** By place: { data, asked, failed, loading, saved, ready, before }. `before` is true while its forecast is one from before a restart. */
  const known = new Map();

  // ---- which service, and when

  /** By service, since it last said no: { times, until, why }. A new key starts this file again, so it isn't kept waiting. */
  const refused = {};
  let source;

  /**
   * How much of the key's month is used. Pirate Weather says so with its answers, and that's what counts. Our own count is for when it doesn't: it
   * goes by the calendar, since only they know when a month of theirs begins.
   */
  const used = { month: "", times: 0, saved: 0 };
  let quota;
  const thisMonth = () => new Date().toISOString().slice(0, 7);
  const keepCount = (times) => {
    used.saved = times;
    rails.store.put("requests", { month: used.month, times }).catch((e) => console.error(`weather: saving the count: ${e.message}`));
  };
  let counted;
  const readCount = () => (counted ??= rails.store.get("requests").then((before) => {
    if (before?.month !== used.month || !Number.isFinite(before?.times)) return;
    used.times += before.times;
    used.saved = before.times;
  }).catch((e) => console.error(`weather: ${e.message}`)));
  const newMonth = () => { if (used.month !== thisMonth()) Object.assign(used, { month: thisMonth(), times: 0, saved: 0 }); };
  newMonth();
  const way = { // how Pirate Weather takes the key
    sent: () => {
      newMonth();
      if (++used.times > used.saved) keepCount(used.times + KEY_AHEAD);
    },
    heard: (r) => {
      if (r.status === 401 || r.status === 403) return void used.times--;
      const [limit, left, seconds] = ["limit", "remaining", "reset"].map((k) => Number(r.headers.get(`ratelimit-${k}`) ?? NaN));
      if (limit >= 1000 && left >= 0 && seconds > 0 && seconds <= 32 * 86_400) quota = { left, until: Date.now() + seconds * 1000 };
    },
  };
  /** The family's key. Someone who changes it has all of this start again. */
  let found;
  const ownKey = () => (found ??= Promise.resolve().then(() => rails.key?.("forecast")).then((k) => {
    const key = k?.trim();
    if (!key) return null;
    if (/^[\x21-\x7e]+$/.test(key)) return key;
    console.error("weather: the key has characters in it that no key has");
    refused.own = { times: 1, until: Infinity, why: "key" };
    return key;
  }, () => void console.error("weather: the key couldn't be read")));

  /** Asks a service, unless it said no a short while ago. Each time it does, it's left alone for twice as long. */
  const ask = async (id, at, key, last) => {
    const { name, ask } = SERVICES[id], no = refused[id];
    if (!canAsk(id)) throw new Error(`${name} isn't asked yet`);
    try {
      const answer = await ask(at, key, way, last);
      if (id !== "air" && !(Number.isFinite(answer.now.temp) && answer.hours.length && answer.days.length)) throw new Error("incomplete");
      if (refused[id] === no) delete refused[id];
      return answer;
    } catch (e) {
      const now = Date.now();
      if (!(e instanceof Refused)) console.error(`weather: ${e instanceof Trouble ? e.message : `${name} gave an odd answer`}`);
      else if (refused[id] === no) { // several places at once count as one
        const times = (no?.times ?? 0) + 1, wait = Math.min(LONGEST, Math.max(e.wait, 2 ** times * 60_000));
        refused[id] = { times, until: now + wait, why: e.why };
        console.error(`weather: ${e.message}. ${name} is asked again in ${Math.round(wait / 60_000)} minutes`);
      }
      throw e;
    }
  };

  /** A new forecast, from the first service that has one. What only one of them knows never stands in the way of it. */
  const weather = async (at, last) => {
    const key = await ownKey(), air = () => ask("air", at).catch(() => null);
    for (const id of key ? ["own", "open"] : ["open"]) {
      try {
        const [main, aside] = await Promise.all([ask(id, at, key, last), id === "open" ? air() : null]);
        if (source !== id) console.log(`weather: the forecast comes from ${SERVICES[id].name}`);
        source = id;
        return { ...main, air: main.air ?? aside ?? (id === "own" ? await air() : null), by: id };
      } catch {
        // It's in the log. On to the next.
      }
    }
    throw new Error("no service had a forecast");
  };

  let hasKey = false;
  const ready = async () => { if ((hasKey = !!(await ownKey()))) await readCount(); };
  /** Why there's nothing new, when it's something people can do or should know about. */
  const why = () => (refused.own ? WHY[refused.own.why] : refused.open && !hasKey ? WHY.busy : undefined);
  const canAsk = (id) => !(refused[id]?.until > Date.now());

  /** How often a place gets a new forecast. A key has only so many requests a month, so what's left of them has to last. */
  const often = () => {
    if (!hasKey) return EVERY;
    newMonth();
    const now = new Date(), places = Math.max(1, [...known.values()].filter((k) => k.asked).length);
    const { left, until } = quota?.until > now ? quota : { left: KEY_MONTH - used.times, until: Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1) };
    const each = left > 0 ? (until - now) / (left > KEY_SPARE ? left - KEY_SPARE : left) : Infinity;
    return Math.min(KEY_SLOWEST, Math.max(EVERY, places * Math.max(KEY_EACH, each)));
  };
  const isDue = (k) => !k.data || Date.now() - k.data.at > often() - 60_000 || (k.before && hasKey && k.data.by !== "own");

  // ---- the forecasts

  /** `always` is without looking at how old it is. Alerts are checked every time. */
  const renew = async (key, always) => {
    const k = known.get(key), at = readSpot(key);
    await Promise.all([k.ready, ready()]);
    const due = always || isDue(k);
    k.before = false;
    const [main, alerts] = await Promise.allSettled([due ? weather(at, k.data) : null, alertsAt(at)]);
    const last = k.data;
    if (main.status === "rejected") k.failed = Date.now();
    else if (due) [k.data, k.failed] = [{ ...main.value, at: Date.now() }, 0];
    if (alerts.status === "rejected") console.error(`weather, alerts: ${alerts.reason.message}`);
    if (!k.data) return;
    k.data = {
      ...k.data, air: k.data.air ?? last?.air ?? null, canada: mayBeCanada(at),
      // A service that's down must not make a warning disappear, so the last ones stay, and the page says it couldn't check.
      alerts: alerts.status === "fulfilled" ? alerts.value : last?.alerts ?? [], alertsChecked: alerts.status === "fulfilled",
    };
    if (k.asked && k.data.at - k.saved >= SAVED) {
      k.saved = k.data.at;
      rails.store.put(`forecast:${key}`, k.data).catch((e) => console.error(`weather: saving the forecast: ${e.message}`));
    }
  };
  const load = (key, always) => {
    const k = known.get(key);
    return (k.loading ??= renew(key, always).finally(() => (k.loading = null)));
  };

  /** What the views get. From an old one, only what's still to come. */
  const serve = ({ hours, days, ...rest }) => {
    const old = Date.now() - rest.at > OLD, time = there(Date.now(), rest.zone);
    return {
      ...rest, alerts: going(rest.alerts ?? []),
      hours: (old ? hours.filter((h) => h.time.slice(0, 13) >= time.slice(0, 13)) : hours).slice(0, HOURS),
      days: old ? days.filter((d) => d.date >= time.slice(0, 10)) : days,
      notice: old ? why() ?? "Couldn't get a newer forecast. Trying again soon." : refused.own ? why() : undefined,
    };
  };

  /** `wanted` is whether a screen shows it. Otherwise it's kept for a few minutes, and not renewed. */
  const read = async (key, wanted = true) => {
    if (!readSpot(key)) throw new Sorry("That isn't a place.");
    if (!known.has(key)) {
      if (known.size >= MOST) known.delete([...known].sort(([, a], [, b]) => a.asked - b.asked)[0][0]);
      const k = { data: null, asked: 0, failed: 0, loading: null, saved: 0, before: false };
      k.ready = rails.store.get(`forecast:${key}`).then((d) => {
        if (useful(d) && Number.isFinite(d.at)) Object.assign(k, { data: d, saved: d.at, before: true });
      }).catch((e) => console.error(`weather: ${e.message}`));
      known.set(key, k);
    }
    const k = known.get(key);
    if (wanted) k.asked = Date.now();
    await Promise.all([k.ready, ready()]);
    const old = !k.data || Date.now() - k.data.at > Math.max(FRESH, hasKey ? often() + 5 * 60_000 : 0) || (k.before && isDue(k) && hasKey);
    if (old && Date.now() - k.failed > PAUSE && (canAsk("open") || (hasKey && canAsk("own")))) await load(key, true);
    if (!useful(k.data)) throw new Sorry(why() ?? SOON);
    return k.data;
  };

  /** What's on the wall: { place, label, name, units, asked } for each kind of tile. */
  const wall = new Map();
  let written = "";
  const idOf = (w) => [w.place, w.name, w.units].join("\n");
  const remember = (w) => wall.set(idOf(w), { ...w, asked: Date.now() });
  let loaded;
  const saved = () => (loaded ??= rails.store.get("wall").then((before) => {
    for (const w of before ?? []) if (!wall.has(idOf(w))) wall.set(idOf(w), { ...w, asked: 0 });
    written = (before ?? []).map(idOf).sort().join("\n\n");
  }));
  /** Compared with the last one that asked, not with the time now: with every screen off, the wall is still the same. */
  const onWall = async () => {
    await saved();
    const last = Math.max(...[...wall.values()].map((w) => w.asked));
    return [...wall.values()].filter((w) => last - w.asked <= SHOWN);
  };
  const keepWall = async () => {
    if (!wall.size) return;
    const now = await onWall(), ids = now.map(idOf);
    for (const id of wall.keys()) if (!ids.includes(id)) wall.delete(id);
    if (ids.sort().join("\n\n") === written) return;
    await rails.store.put("wall", now.map(({ place, label, name, units }) => ({ place, label, name, units })));
    written = ids.join("\n\n");
  };

  /** Saved forecasts of places that nobody has any more, or that say nothing about today. */
  const tidy = async () => {
    await saved();
    const places = new Set([...wall.values()].map((w) => w.place));
    for (const { key, value } of await rails.store.list()) {
      const place = key.startsWith("forecast:") && key.slice(9);
      if (place && ((!known.has(place) && !places.has(place)) || !useful(value))) await rails.store.delete(key);
    }
  };

  // The schedule. Views ask again after each refresh, so a place stays wanted for as long as a screen shows it.
  // With a key there's a look in between, because its forecasts don't all come every 10 minutes.
  let half = false;
  const timer = setInterval(async () => {
    if ((half = !half)) {
      if (!hasKey) return;
      const due = [...known].filter(([, k]) => k.asked && isDue(k)).map(([key]) => key);
      if (!due.length) return;
      await Promise.all(due.map((key) => load(key)));
      return void rails.refresh();
    }
    for (const [key, k] of known) if (Date.now() - k.asked > WANTED) known.delete(key);
    keepWall().then(tidy).catch((e) => console.error(`weather: ${e.message}`));
    if (!known.size) return;
    await ready();
    await Promise.all([...known.keys()].map((key) => load(key, !hasKey)));
    rails.refresh();
  }, EVERY / 2);
  timer.unref?.();

  const actions = {
    async forecast({ place, days, hours }) {
      // One with a name of its own first: that's more likely home.
      const wall = (await onWall()).sort((a, b) => !!b.name - !!a.name), text = place?.trim() ?? "", same = (t) => t.toLowerCase() === text.toLowerCase();
      let where, others = [];
      if (!text) {
        where = wall.filter((w, i) => wall.findIndex((o) => o.place === w.place) === i).slice(0, 5);
        if (!where.length) throw new Error("No place has been on the wall yet. Say which one, like a city or a postal code.");
      } else {
        where = wall.filter((w) => same(w.name)).concat(wall.filter((w) => same(w.label) || same(w.label.split(",")[0]))).slice(0, 1);
        if (!where.length) {
          const found = await search(text).catch((e) => {
            console.error(`weather: ${e.message}`);
            throw new Error("Couldn't reach the place search. Try again in a minute.");
          });
          if (!found.length) throw new Error(`Couldn't find "${text}". Try only the name of a city, or a postal code in Canada, the US or India.`);
          where = [{ place: found[0].value, label: found[0].label, units: wall[0]?.units }];
          others = found.slice(1, 5).map((p) => p.label);
        }
      }
      const forecasts = await Promise.all(where.map(async (w) => {
        try {
          return tell(w, await read(w.place, false), { days, hours });
        } catch (e) {
          if (!(e instanceof Sorry)) console.error(`weather: ${e.message}`);
          return { place: w.label, called: w.name || undefined, problem: e instanceof Sorry && e.message !== SOON ? e.message : "Couldn't get the weather. Try again in a minute." };
        }
      }));
      if (forecasts.every((f) => f.problem)) throw new Error(forecasts[0].problem);
      return { forecasts, ...(others.length && { other_places: others }) };
    },
  };

  return {
    actions,
    stop: () => {
      clearInterval(timer);
      if (used.times < used.saved) keepCount(used.times);
    },
    async fetch(request) {
      const { pathname, searchParams } = new URL(request.url);
      try {
        if (pathname === "/places") return Response.json(await places(searchParams.get("q") ?? ""));
        if (pathname === "/forecast") {
          const [place, label, name, units] = ["place", "label", "name", "units"].map((k) => (searchParams.get(k) ?? "").slice(0, 200));
          if (label && readSpot(place)) remember({ place, label, name: name.trim(), units });
          return Response.json(serve(await read(place)));
        }
      } catch (e) {
        if (!(e instanceof Sorry)) console.error(`weather: ${e.message}`);
        return Response.json({ error: e instanceof Sorry ? e.message : "Couldn't reach the place search. Try again." }, { status: 502 });
      }
      return Response.json({ error: "Not found" }, { status: 404 });
    },
  };
}
