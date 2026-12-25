// Weather's server half: finds places, fetches forecasts, and keeps them fresh on its own schedule.
//
// Nothing is saved. A forecast is worthless an hour later, and writing one every few minutes would keep a free database
// from ever sleeping. After a restart, or after the computer slept, the first screen to ask gets a new one.

const EVERY = 10 * 60_000; // how often forecasts are fetched again
const FRESH = 15 * 60_000; // older than this, whoever asks waits for a new one
const WANTED = 60 * 60_000; // a place nobody asked about for this long is dropped
const PAUSE = 60_000; // after a failure
const MOST = 40; // places at once
const HOURS = 25;

const FORECAST = "https://api.open-meteo.com/v1/forecast";
const AIR = "https://air-quality-api.open-meteo.com/v1/air-quality";
const CITIES = "https://geocoding-api.open-meteo.com/v1/search";
const POSTAL = "https://api.zippopotam.us";
const ALERTS = "https://api.weather.gc.ca/collections/weather-alerts/items";

/** An error with words fit for the wall. */
class Sorry extends Error {}

async function get(url, params = {}) {
  const r = await fetch(`${url}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": "family-frame-weather" } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json();
}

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

/** Open-Meteo's answer, in the shape the views draw. Times are the place's own, without an offset. */
export function shape(d) {
  const { current: c, hourly: h, daily: y } = d;
  const [icon, condition] = describe(c.weather_code, !!c.is_day);
  const from = Math.max(0, h.time.findIndex((t) => t.slice(0, 13) === c.time.slice(0, 13)));
  return {
    now: {
      time: c.time, icon, condition, temp: c.temperature_2m, feels: c.apparent_temperature, humidity: c.relative_humidity_2m,
      wind: c.wind_speed_10m, from: ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(c.wind_direction_10m / 45) % 8], gust: c.wind_gusts_10m,
    },
    hours: h.time.slice(from, from + HOURS).map((time, k) => {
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

async function forecast(at, last) {
  const where = { latitude: at.lat, longitude: at.lon, timezone: "auto" };
  const box = [at.lon - 0.01, at.lat - 0.01, at.lon + 0.01, at.lat + 0.01].map((n) => n.toFixed(3)).join();
  const [main, air, alerts] = await Promise.allSettled([
    get(FORECAST, {
      ...where, forecast_days: 16,
      current: "is_day,temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,relative_humidity_2m",
      hourly: "temperature_2m,apparent_temperature,precipitation_probability,weather_code,is_day,rain,showers,snowfall",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,rain_sum,showers_sum,snowfall_sum,sunrise,sunset,uv_index_max",
    }).then(shape),
    get(AIR, { ...where, current: "us_aqi" }).then((d) => d.current.us_aqi),
    mayBeCanada(at) ? get(ALERTS, { f: "json", lang: "en", limit: 50, skipGeometry: true, bbox: box }).then((d) => readAlerts(d.features)) : null,
  ]);
  if (main.status === "rejected") throw main.reason;
  for (const [name, r] of [["air quality", air], ["alerts", alerts]]) if (r.status === "rejected") console.error(`weather, ${name}: ${r.reason.message}`);
  return {
    ...main.value, at: Date.now(),
    air: air.status === "fulfilled" ? air.value : last?.air ?? null,
    // A service that's down must not make a warning disappear, so the last ones stay, and the page says it couldn't check.
    alerts: alerts.status === "fulfilled" ? alerts.value ?? [] : (last?.alerts ?? []).filter((a) => !a.ends || Date.parse(a.ends) > Date.now()),
    alertsChecked: alerts.status === "fulfilled",
  };
}

export default function start(rails) {
  /** By place: { data, asked, failed, loading } */
  const known = new Map();

  const load = (key) => {
    const k = known.get(key);
    k.loading ??= forecast(readSpot(key), k.data)
      .then((data) => Object.assign(k, { data, failed: 0 }), (e) => {
        k.failed = Date.now();
        console.error(`weather: ${e.message}`);
      })
      .finally(() => (k.loading = null));
    return k.loading;
  };

  const read = async (key) => {
    if (!readSpot(key)) throw new Sorry("That isn't a place.");
    if (!known.has(key)) {
      if (known.size >= MOST) known.delete([...known].sort(([, a], [, b]) => a.asked - b.asked)[0][0]);
      known.set(key, { data: null, asked: 0, failed: 0, loading: null });
    }
    const k = known.get(key);
    k.asked = Date.now();
    const old = !k.data || Date.now() - k.data.at > FRESH;
    if (old && Date.now() - k.failed > PAUSE) await load(key);
    if (!k.data) throw new Sorry("Couldn't get the weather. Trying again soon.");
    return k.data;
  };

  // The schedule. Views ask again after each refresh, so a place stays wanted for as long as a screen shows it.
  const timer = setInterval(async () => {
    for (const [key, k] of known) if (Date.now() - k.asked > WANTED) known.delete(key);
    if (!known.size) return;
    await Promise.all([...known.keys()].map(load));
    rails.refresh();
  }, EVERY);
  timer.unref?.();

  return {
    stop: () => clearInterval(timer),
    async fetch(request) {
      const { pathname, searchParams } = new URL(request.url);
      try {
        if (pathname === "/places") return Response.json(await places(searchParams.get("q") ?? ""));
        if (pathname === "/forecast") return Response.json(await read(searchParams.get("place")));
      } catch (e) {
        if (!(e instanceof Sorry)) console.error(`weather: ${e.message}`);
        return Response.json({ error: e instanceof Sorry ? e.message : "Couldn't reach the place search. Try again." }, { status: 502 });
      }
      return Response.json({ error: "Not found" }, { status: 404 });
    },
  };
}
