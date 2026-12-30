// Weather's views. The server half keeps the forecast fresh and says when there's a new one (frame.onRefresh).
//
// Each tile has its own place, name and units, in frame.settings. The full page gets those of the tile that opened it.
// Colours and fonts come from the frame's theme, except the alerts', which mean the same on every theme.

const css = `
  * { font-variant-numeric: tabular-nums; }
  svg { display: block; }
  .glyph { width: 1em; height: 1em; flex: none; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  .glyph .hot { stroke: var(--accent); }
  .show { font-family: var(--font-display); font-weight: 700; line-height: 1; }
  .dim { color: var(--dim); }
  .accent { color: var(--accent); }

  .tile { width: 100%; height: 100%; padding: 0; border: 0; background: none; font: inherit; color: inherit; text-align: left; cursor: pointer; display: grid; place-items: center; overflow: hidden; }
  .tile:focus-visible { outline: 3px solid var(--accent); outline-offset: -5px; }
  .fit { width: max-content; line-height: 1.2; white-space: nowrap; display: grid; gap: .35em; }
  .center { justify-items: center; text-align: center; }
  .row { display: flex; align-items: center; gap: .6em; }
  .now-main { font-size: 3em; gap: .25em; }
  .side { display: grid; gap: .1em; }
  .place { font-weight: 600; max-width: 14em; overflow: hidden; text-overflow: ellipsis; }

  .chip { display: inline-flex; align-items: center; gap: .4em; padding: .15em .6em; border-radius: 1em; font-weight: 600; background: #ffd23e; color: #1d1600; max-width: 17em; }
  .chip span { overflow: hidden; text-overflow: ellipsis; }
  .chip.orange { background: #f59331; color: #1d0f00; }
  .chip.red { background: #b3201e; color: #fff; }
  .chip.only { padding: .2em; }

  .days { display: flex; gap: 1.5em; }
  .day { display: grid; justify-items: center; gap: .15em; }
  .day .glyph { font-size: 1.9em; }
  .split { display: flex; align-items: center; gap: 2em; }
  .list { display: grid; grid-template-columns: auto auto auto auto; gap: .3em 1em; align-items: center; }
  .list > * { justify-self: end; }
  .list > :nth-child(4n + 1) { justify-self: start; }
  .list .glyph { font-size: 1.4em; }

  /* Lines one under another, a thin line, and three days: as close together as they can be and still be told apart. */
  .compact { display: grid; justify-items: center; gap: .3em; }
  .halves { display: flex; align-items: center; }
  .halves .sky { display: grid; justify-items: center; position: relative; margin-right: .55em; }
  .halves .sky > .glyph { font-size: 2.6em; stroke-width: 1.6; }
  .halves .sky > .show { font-size: 2.5em; }
  .halves .sky > .long { font-size: 2.05em; margin-top: .1em; }
  .halves .chip { position: absolute; top: -.1em; right: -.35em; font-size: .85em; }
  .lines { display: grid; color: var(--dim); line-height: 1.23; }
  .lines .row { gap: .18em; }
  .lines .ends { display: flex; gap: .2em; }
  .lines b { color: var(--ink); }
  .halves .rule { align-self: stretch; width: max(1px, .06em); margin: .3em .7em; background: var(--line); }
  .next { display: grid; grid-template-columns: auto auto auto auto; gap: .2em .3em; align-items: baseline; color: var(--dim); line-height: 1.23; }
  .next .glyph { font-size: 1.2em; align-self: center; margin-right: -.08em; color: var(--ink); }
  .next b { justify-self: end; color: var(--ink); }
  .next small { font-size: .92em; }
  .next .name { max-width: 5em; overflow: hidden; text-overflow: ellipsis; }
  .old .sky { color: var(--dim); }

  .chart-tile { width: 100%; height: 100%; padding: .5em .6em .35em; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: .2em; }
  .chart-tile .row { justify-content: space-between; }
  .chart { min-width: 0; min-height: 0; }
  .chart text { text-anchor: middle; fill: var(--ink); font-family: var(--font); }
  .chart .quiet { fill: var(--dim); }
  .chart .wet { fill: var(--accent); }

  .note { padding: 1em; text-align: center; display: grid; gap: .4em; justify-items: center; }
  .note .glyph { font-size: 2.2em; }

  /* Sized in cells, like the tiles: 1em is 0.3 of one, and the top row is one cell. Only fingers need more. */
  .page { --tap: 2.2em; padding: 0 .9em .8em; display: grid; gap: .8em; line-height: 1.3; }
  @media (pointer: coarse) { .page { --tap: max(2.2em, 44px); } }
  .page.half > .main { display: grid; grid-template-columns: minmax(0, 6fr) minmax(0, 7fr); column-gap: 1.2em; align-items: center; }
  .page.wide { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); column-gap: 1.8em; align-items: start; }
  .page.wide > .top, .page.wide > .foot { grid-column: 1 / -1; }
  .col, .main { display: grid; gap: .8em; min-width: 0; }
  .top { display: flex; align-items: center; gap: .8em; padding-top: .55em; }
  .top h1 { margin: 0; flex: 1; min-width: 0; font-size: 1.25em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.2; }
  .back { display: inline-flex; align-items: center; gap: .3em; min-height: var(--tap); padding: .3em .9em .3em .6em; font: inherit; font-weight: 600; color: inherit; background: var(--field); border: 0; border-radius: .6em; cursor: pointer; }
  .back .glyph { font-size: 1.2em; }
  .hero { display: flex; align-items: center; gap: 1.2em; }
  .hero > .glyph { font-size: 4.6em; stroke-width: 1.4; }
  .hero .temp { font-size: 3.6em; }
  .hero .words { font-size: 1.1em; margin-top: .3em; }
  .summary { margin: 0; font-size: 1.05em; }
  .facts { display: grid; gap: .6em 1em; }
  .facts > div { display: flex; align-items: center; gap: .6em; min-width: 0; line-height: 1.2; }
  .facts .glyph { font-size: 1.7em; color: var(--dim); }
  .facts small { display: block; color: var(--dim); font-size: .82em; }
  h2 { margin: 0 0 .3em; font-family: var(--font-display); font-size: 1.1em; }
  .key { display: flex; flex-wrap: wrap; gap: .2em 1.2em; font-size: .82em; color: var(--dim); margin-bottom: .3em; }
  .key span { display: inline-flex; align-items: center; gap: .4em; }
  .key i { width: 1.3em; border-top: .18em solid var(--ink); }
  .key .feels { border-top: .16em dashed var(--dim); }
  .key .wet { width: .6em; height: .8em; border: 0; border-radius: .15em; background: var(--accent); }
  .alert { border-radius: .7em; background: #ffd23e; color: #1d1600; }
  .alert.orange { background: #f59331; color: #1d0f00; }
  .alert.red { background: #b3201e; color: #fff; }
  .alert summary { display: flex; align-items: center; gap: .7em; padding: .3em .9em; min-height: var(--tap); cursor: pointer; list-style: none; }
  .alert summary::-webkit-details-marker { display: none; }
  .alert summary > div { flex: 1; }
  .alert .glyph { font-size: 1.5em; }
  .alert summary > :last-child { font-size: 1.1em; transition: rotate .15s; }
  .alert[open] summary > :last-child { rotate: 90deg; }
  .alert p { margin: 0; padding: 0 .9em .9em; white-space: pre-line; overflow-wrap: anywhere; }
  .week { display: grid; gap: .1em; }
  .week > div { display: grid; grid-template-columns: 4.6em 1.7em 6.2em 2.3em minmax(0, 1fr) 2.3em; align-items: center; gap: .5em; min-height: 1.7em; }
  .week .glyph { font-size: 1.4em; }
  .week .rough { opacity: .68; }
  .week .wet { color: var(--accent); font-size: .82em; white-space: nowrap; }
  .num { text-align: right; }
  .track { position: relative; height: .4em; border-radius: .4em; background: var(--line); }
  .range { position: absolute; inset: 0 auto 0 0; min-width: .4em; border-radius: .4em; background: var(--accent); }
  .here { position: absolute; top: 50%; width: .8em; height: .8em; margin: -.4em 0 0 -.4em; border-radius: 50%; background: var(--ink); border: .15em solid var(--bg); }
  .foot { color: var(--dim); font-size: .78em; }
`;

// ---- drawing helpers

const make = (tag, className = "", ...children) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.append(...children.filter((c) => c !== null && c !== undefined && c !== "" && c !== false));
  return el;
};

const CLOUD = '<path d="M7 19h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 12.6 3.3 3.3 0 0 0 7 19z"/>';
const HIGH = '<path d="M7 15h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 8.6 3.3 3.3 0 0 0 7 15z"/>';
const PATHS = {
  sun: '<g class="hot"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></g>',
  moon: '<path class="hot" d="M19.5 14.2A8 8 0 1 1 9.8 4.5a6.4 6.4 0 0 0 9.7 9.7z"/>',
  cloud: CLOUD,
  "cloud-sun": '<path class="hot" d="M8.5 2.5V4M3.4 4.6l1 1M2 9.5h1.5M13.6 4.6l-1 1M5.3 10.3a3.4 3.4 0 0 1 6.2-2.7"/><path d="M9 20h8.2a3.6 3.6 0 0 0 .5-7.2A5 5 0 0 0 8 13.8 3.1 3.1 0 0 0 9 20z"/>',
  "cloud-moon": '<path class="hot" d="M12.4 7.9A5 5 0 0 1 9.2 3a5 5 0 1 0-3.6 8.6"/><path d="M9 20h8.2a3.6 3.6 0 0 0 .5-7.2A5 5 0 0 0 8 13.8 3.1 3.1 0 0 0 9 20z"/>',
  rain: `${HIGH}<path class="hot" d="M8.5 18l-1 2.6M12.5 18l-1 2.6M16.5 18l-1 2.6"/>`,
  snow: `${HIGH}<path class="hot" d="M8 18.2v.01M8 21.2v.01M12 19.4v.01M12 22.3v.01M16 18.2v.01M16 21.2v.01" stroke-width="2.4"/>`,
  storm: `${HIGH}<path class="hot" d="M13 13.5l-3 4h3.6l-2.4 4"/>`,
  fog: '<path d="M7 12h10a3.6 3.6 0 0 0 .5-7.1A5.6 5.6 0 0 0 6.6 6.4 2.9 2.9 0 0 0 7 12z"/><path class="hot" d="M4 15.5h16M6 18.5h12M9 21.5h6"/>',
  alert: '<path d="M12 4L2.8 19.5h18.4zM12 10v4M12 16.9v.01"/>',
  wind: '<path d="M3 9h10a2.6 2.6 0 1 0-2.5-3.3M3 13h14.5a2.6 2.6 0 1 1-2.5 3.4M3 17h7"/>',
  drop: '<path d="M12 3.5s6 6.4 6 10.6a6 6 0 0 1-12 0C6 9.900 12 3.500 12 3.500z"/>',
  flake: '<path d="M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500L12 6.500l2.500-2M9.500 19.500l2.500-2 2.500 2"/>',
  thermometer: '<path d="M14.8 13.8V5.300a2.800 2.800 0 0 0-5.600 0v8.500a4.600 4.600 0 1 0 5.600 0zM12 9v8.500"/>',
  leaf: '<path d="M5 19c0-9 5-13.500 14.500-14C20 14 16 19 9 18.500M5 20.500c1.500-4 4-7 8-9"/>',
  sunrise: '<path d="M3 18h18M6.500 18a5.500 5.500 0 0 1 11 0M12 4v5M9.500 6.300L12 4l2.500 2.300M4 11.500l1.300 1.100M20 11.500l-1.300 1.100"/>',
  uv: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600L7 7M17 17l1.400 1.400M5.600 18.400L7 17M17 7l1.400-1.400"/>',
  back: '<path d="M14.500 5.500L8 12l6.500 6.500"/>',
  more: '<path d="M9.500 5.500L16 12l-6.500 6.500"/>',
};
function glyph(name) {
  const box = document.createElement("template");
  box.innerHTML = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name] ?? PATHS.cloud}</svg>`;
  return box.content.firstChild;
}

/**
 * Makes `inner` as big as `box` allows. Measuring is the only way that works in every theme, since each has its own
 * font, and conditions run from "Fog" to "Freezing drizzle". `most` is the biggest its text may get, in pixels.
 */
function fit(box, inner, wide = 0.88, tall = 0.84, most = Infinity) {
  inner.style.fontSize = "20px";
  const size = Math.min((box.clientWidth * wide) / inner.offsetWidth, (box.clientHeight * tall) / inner.offsetHeight) * 20;
  if (Number.isFinite(size) && size > 0) inner.style.fontSize = `${Math.min(size, most)}px`;
}

// ---- words and numbers

/** Everything from the server is metric; this is what people read. */
export function reader(units) {
  const us = units === "us";
  const round = (n) => Math.round(n) + 0; // never "-0"
  const inches = (n) => `${n < 1 ? Math.max(0.1, Math.round(n * 10) / 10) : round(n)} in`;
  const speedOf = (kmh) => round(us ? kmh / 1.609 : kmh);
  const perHour = us ? "mph" : "km/h";
  return {
    temp: (c) => `${round(us ? c * 1.8 + 32 : c)}°`.replace("-", "\u2212"),
    speed: (kmh) => `${speedOf(kmh)} ${perHour}`,
    /** Wind to gusts, like "18–38 km/h", or one number when there are no gusts to speak of. */
    speeds: (wind, gust) => `${speedOf(wind)}${speedOf(gust ?? 0) > speedOf(wind) ? `\u2013${speedOf(gust)}` : ""} ${perHour}`,
    /** What's expected in a day: "4 cm" of snow, or "8 mm" of rain; empty when it's next to nothing. */
    amount: ({ snow, rain }) => (snow >= 0.5 ? (us ? inches(snow / 2.54) : `${round(snow)} cm`) : rain >= 1 ? (us ? inches(rain / 25.4) : `${round(rain)} mm`) : ""),
  };
}

/** The place's own times come without an offset; reading them as UTC, and writing them as UTC, keeps them as they are. */
const write = (time, options) => new Intl.DateTimeFormat([], { timeZone: "UTC", ...options }).format(new Date(`${time.length === 10 ? `${time}T12:00` : time}:00Z`));
const hourOf = (time) => write(time, { hour: "numeric" });
const clockOf = (time) => write(time, { hour: "numeric", minute: "2-digit" });
const weekday = (date) => write(date, { weekday: "short" });

export function airWords(aqi) {
  return aqi <= 50 ? "Good" : aqi <= 100 ? "Moderate" : aqi <= 150 ? "Poor for some" : aqi <= 200 ? "Unhealthy" : aqi <= 300 ? "Very unhealthy" : "Hazardous";
}

const isWet = (icon) => icon === "rain" || icon === "snow" || icon === "storm";
const kindOf = (h) => (h.icon === "snow" ? "Snow" : h.icon === "storm" ? "Storms" : h.icon === "rain" ? "Rain" : h.temp <= 0 ? "Snow" : "Rain");

/** Whether what falls is snow, from what's expected and how cold it is now. */
const isSnowy = ({ snow, rain }, temp) => snow >= 0.5 || (temp <= 0 && rain < 1);

const OLD = 2 * 60 * 60_000; // a forecast nobody could renew for this long no longer says what it's like now
const EVENING = 18;

/**
 * What the compact view says about today, and the three days after it. It goes by what time it is at the place, not by
 * when the forecast was made, so one from yesterday doesn't call today tomorrow. In the evening, the high has been and
 * the day's chance may be this morning's, so it's about the night instead: `high` is null then. Null when the forecast
 * is so old that it says nothing about today.
 */
export function outlook(w, now = Date.now()) {
  const age = w.at ? Math.max(0, now - w.at) : 0;
  const here = new Date(Date.parse(`${w.now.time}:00Z`) + age).toISOString();
  const i = w.days.findIndex((d) => d.date === here.slice(0, 10));
  if (i < 0) return null;
  const today = w.days[i];
  const old = age > OLD;
  const about = { old, next: w.days.slice(i + 1, i + 4) };
  const night = Number(here.slice(11, 13)) < EVENING ? [] : w.hours.filter((h) => h.time.slice(0, 13) >= here.slice(0, 13) && (h.time.slice(0, 10) === today.date || Number(h.time.slice(11, 13)) <= 8));
  if (!night.length) return { ...about, high: today.high, low: today.low, chance: today.chance, snow: today.snow, rain: today.rain };
  const sum = (key) => night.reduce((n, h) => n + h[key], 0);
  const chances = night.map((h) => h.chance).filter((c) => c !== null);
  return { ...about, high: null, low: Math.min(...night.map((h) => h.temp), ...(old ? [] : [w.now.temp])), chance: chances.length ? Math.max(...chances) : null, snow: sum("snow"), rain: sum("rain") };
}

const HOURS_AHEAD = 18;

/** A sentence or two about the coming hours. */
export function summarize(w, read) {
  const parts = [];
  const next = w.hours.slice(0, HOURS_AHEAD + 1);
  const today = w.now.time.slice(0, 10);
  const at = ({ time }) => {
    const hour = Number(time.slice(11, 13));
    if (hour === 0) return "midnight";
    return `${hour === 12 ? "noon" : hourOf(time)}${time.slice(0, 10) === today ? "" : " tomorrow"}`;
  };
  const sum = (key) => next.reduce((n, h) => n + h[key], 0);
  const ahead = { rain: sum("rain"), snow: sum("snow") };
  const amount = read.amount(ahead);
  const about = amount ? `, about ${amount}` : "";
  const start = next.findIndex((h) => h.chance >= 60);
  const best = next.reduce((a, b) => (b.chance > a.chance ? b : a));

  if (isWet(w.now.icon)) {
    const dry = next.findIndex((h, i) => i > 0 && h.chance < 30);
    parts.push(`${w.now.condition} now${dry > 0 ? `, easing around ${at(next[dry])}` : ""}.`);
    if (amount) parts.push(`About ${amount} still to come.`);
  } else if (start >= 0) parts.push(`${kindOf(next[start])} likely ${start === 0 ? "any time now" : `from ${at(next[start])}`}${about}.`);
  else if (best.chance >= 30) parts.push(`A ${Math.round(best.chance)}% chance of ${kindOf(best).toLowerCase()} around ${at(best)}${about}.`);
  else if (amount) parts.push(`A little ${ahead.snow >= 0.5 ? "snow" : "rain"} is possible${about}.`);
  else parts.push(`No rain or snow expected in the next ${HOURS_AHEAD} hours.`);

  if (w.now.feels <= -20) parts.push("Very cold with the wind, so cover up.");
  else if (w.now.feels >= 35) parts.push("Very hot and humid, so keep cool.");
  if (w.now.gust >= 60) parts.push(`Strong gusts, up to ${read.speed(w.now.gust)}.`);
  if (w.air > 100) parts.push("The air is poor, so go easy outdoors.");
  return parts.join(" ");
}

/** Shown while people choose between views, before there's a place. */
export function example() {
  const hour = (i) => `2027-05-${String(14 + Math.floor((10 + i) / 24)).padStart(2, "0")}T${String((10 + i) % 24).padStart(2, "0")}:00`;
  const icons = ["cloud-sun", "sun", "rain", "rain", "cloud", "sun", "sun", "cloud-sun", "storm", "cloud", "sun"];
  return {
    at: 0, air: 32, alerts: [], alertsChecked: true,
    now: { time: hour(0), icon: "cloud-sun", condition: "Partly cloudy", temp: 18, feels: 17, humidity: 54, wind: 14, from: "SW", gust: 24 },
    hours: Array.from({ length: 25 }, (_, i) => ({ time: hour(i), temp: 17.5 + 5 * Math.sin((i - 0.5) / 4), feels: 15.5 + 5 * Math.sin((i - 0.5) / 4), chance: Math.max(0, Math.round(70 - (i - 20) ** 2 * 3)), icon: i > 15 ? "rain" : "sun", rain: i > 15 ? 0.8 : 0, snow: 0 })),
    days: icons.map((icon, i) => ({ date: `2027-05-${14 + i}`, icon, condition: "", low: 9 + (i % 4), high: i ? 19 + ((i * 3) % 7) : 23, chance: isWet(icon) ? 70 : 10, rain: icon === "rain" ? 8 : 0, snow: 0, sunrise: `2027-05-${14 + i}T05:52`, sunset: `2027-05-${14 + i}T20:35`, uv: 6 })),
  };
}

// ---- the views

const alertChip = (w, words = true) => (w.alerts.length ? make("span", `chip ${w.alerts[0].colour}${words ? "" : " only"}`, glyph("alert"), words && make("span", "", w.alerts[0].title)) : null);
const highLow = (d, read) => make("span", "", `H ${read.temp(d.high)}`, make("span", "dim", `  L ${read.temp(d.low)}`));

function now(tile, w, { cols, rows }, name, read) {
  const main = make("div", "row now-main show", glyph(w.now.icon), read.temp(w.now.temp));
  const today = w.days[0];
  const feels = Math.round(w.now.feels) !== Math.round(w.now.temp) ? `Feels ${read.temp(w.now.feels)}` : null;
  const wet = today.chance >= 20 ? `${Math.round(today.chance)}% ${today.snow >= 0.5 ? "snow" : "rain"}` : null;
  let inner;
  if (cols <= 2) inner = make("div", "fit center", main, alertChip(w, false));
  else if (rows <= 2) {
    inner = make("div", "fit row", main, make("div", "side", make("span", "place", name), cols >= 6 ? w.now.condition : null, highLow(today, read)), alertChip(w, false));
  } else if (cols / rows >= 2) {
    inner = make("div", "fit", make("div", "place", name), make("div", "row", main, make("div", "side", make("span", "", w.now.condition), highLow(today, read), rows >= 4 && feels, rows >= 4 && wet)), alertChip(w));
  } else {
    inner = make("div", "fit center", make("div", "place", name), main, make("div", "", w.now.condition), rows >= 4 ? make("div", "row", highLow(today, read), ...(cols >= 6 ? [feels, wet] : []).filter(Boolean).map((t) => make("span", "", t))) : null, rows >= 4 ? alertChip(w) : alertChip(w, false));
  }
  tile.append(inner);
  fit(tile, inner, cols <= 4 ? 0.82 : 0.88);
}

function days(tile, w, { cols, rows }, name, read) {
  const head = make("div", "side", make("div", "place", name), make("div", "row now-main show", glyph(w.now.icon), read.temp(w.now.temp)), make("div", "", w.now.condition), rows >= 4 ? highLow(w.days[0], read) : null, alertChip(w));
  let inner;
  if (cols / rows >= 2) {
    const next = w.days.slice(1, cols >= 12 ? 6 : 4);
    inner = make("div", "fit split", head, make("div", "days", ...next.map((d) => make("div", "day", make("span", "", weekday(d.date)), glyph(d.icon), make("b", "", read.temp(d.high)), make("span", "dim", read.temp(d.low))))));
  } else {
    const list = make("div", "list", ...w.days.slice(1, 6).flatMap((d) => [make("span", "", weekday(d.date)), glyph(d.icon), make("span", "dim", read.temp(d.low)), make("b", "", read.temp(d.high))]));
    head.classList.add("center");
    inner = make("div", "fit center", head, list);
  }
  tile.append(inner);
  fit(tile, inner);
}

function compact(tile, w, { cols, rows, cell }, name, read) {
  const about = outlook(w);
  if (!about) return void say(tile, "cloud", "The forecast is out of date");
  const { old, high, low, chance, next } = about;
  const strong = (t) => make("b", "", read.temp(t));
  const line = (icon, ...words) => make("div", "row", glyph(icon), make("span", "", ...words));
  const falls = chance === null ? read.amount(about) : `${Math.round(chance)}%`;
  const roomy = rows >= 3;
  const temp = read.temp(w.now.temp);
  const lines = make("div", "lines",
    high === null ? make("div", "ends", "L", strong(low), "tonight") : make("div", "ends", "H", strong(high), "L", strong(low)),
    // What it was like hours ago isn't what it's like now, so say how old it is in place of it.
    ...(old ? [make("div", "", "Last update"), make("div", "", write(w.now.time, { weekday: "short", hour: "numeric", minute: "2-digit" }))]
      : [line("thermometer", `Feels ${read.temp(w.now.feels)}`), line("wind", read.speeds(w.now.wind, w.now.gust))]),
    falls && line(isSnowy(about, w.now.temp) ? "flake" : "drop", falls));
  const halves = make("div", "halves",
    make("div", "sky", glyph(w.now.icon), make("div", `show${temp.length > 3 ? " long" : ""}`, temp), roomy ? null : alertChip(w, false)), lines,
    next.length > 0 && make("div", "rule"),
    next.length > 0 && make("div", "next", ...next.flatMap((d) => [make("span", "name", weekday(d.date)), glyph(d.icon), strong(d.high), make("small", "", read.temp(d.low))])));
  const inner = make("div", `fit compact${old ? " old" : ""}`, halves, roomy ? alertChip(w) : null);
  tile.append(inner);
  // The same size of text from day to day; only numbers that are really wide make it smaller.
  fit(tile, inner, 0.91, 0.88, cell * 0.28 * Math.min(cols / 6, rows / 2));
}

/**
 * The next 24 hours: temperature as a line with its numbers above, what it feels like as a dashed line, and the chance
 * of rain or snow as bars. `f` is the size of the text in pixels.
 */
function chart(w, width, height, f, read, { feels = false } = {}) {
  const step = [2, 3, 4, 6].find((s) => (width / (24 / s + 1)) >= f * 3.1) ?? 6;
  const at = w.hours.filter((_, i) => i % step === 0);
  const slot = width / at.length;
  const x = (i) => slot * (i + 0.5);
  const all = at.flatMap((h) => (feels ? [h.temp, h.feels] : [h.temp]));
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const hoursY = height - f * 0.3;
  const barsBottom = hoursY - f * 1.25;
  const chanceRoom = f * 1.1;
  const top = f * 1.45;
  const barsTall = Math.max(f * 0.9, (barsBottom - top) * 0.3);
  const lineBottom = Math.max(top + f * 0.5, barsBottom - barsTall - chanceRoom - f * 0.3);
  const y = (t) => top + (1 - (t - low) / Math.max(4, high - low)) * (lineBottom - top);
  const line = (key) => at.map((h, i) => `${x(i).toFixed(1)},${y(h[key]).toFixed(1)}`).join(" ");
  // Numbers sit above the line, also where it climbs steeply beside them.
  const above = (i) => {
    const key = feels ? ["temp", "feels"] : ["temp"];
    const reach = Math.min(1, (f * 0.95) / slot);
    return Math.min(...key.flatMap((k) => [i - 1, i, i + 1].filter((j) => at[j]).map((j) => y(at[i][k] + (at[j][k] - at[i][k]) * reach)))) - f * 0.4;
  };
  const text = (i, ty, words, className = "", size = f) => `<text class="${className}" x="${x(i).toFixed(1)}" y="${ty.toFixed(1)}" font-size="${size.toFixed(1)}">${words}</text>`;
  const apart = feels && at.some((h) => Math.abs(h.temp - h.feels) >= 2);
  const box = document.createElement("template");
  box.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Next 24 hours: ${at.map((h) => `${hourOf(h.time)} ${read.temp(h.temp)}, ${Math.round(h.chance)}%`).join("; ")}">
    ${at.map((h, i) => {
      const tall = Math.max(f * 0.12, (h.chance / 100) * barsTall);
      const wide = Math.min(slot * 0.5, f * 2);
      return `<rect x="${(x(i) - wide / 2).toFixed(1)}" y="${(barsBottom - tall).toFixed(1)}" width="${wide.toFixed(1)}" height="${tall.toFixed(1)}" rx="${(f * 0.15).toFixed(1)}" fill="var(${h.chance >= 10 ? "--accent" : "--line"})"/>${h.chance >= 20 ? text(i, barsBottom - tall - f * 0.25, `${Math.round(h.chance)}%`, "wet", f * 0.85) : ""}`;
    }).join("")}
    ${apart ? `<polyline points="${line("feels")}" fill="none" stroke="var(--dim)" stroke-width="${f * 0.13}" stroke-dasharray="${f * 0.4} ${f * 0.35}" stroke-linejoin="round"/>` : ""}
    <polyline points="${line("temp")}" fill="none" stroke="var(--ink)" stroke-width="${f * 0.16}" stroke-linejoin="round" stroke-linecap="round"/>
    ${at.map((h, i) => text(i, above(i), read.temp(h.temp)) + text(i, hoursY, hourOf(h.time).replace(/\s?([AP])M$/i, (_, a) => a.toLowerCase()), "quiet", f * 0.9)).join("")}
  </svg>`;
  return box.content.firstChild;
}

function hours(tile, w, { cols, rows, cell }, name, read) {
  const f = cell * (rows >= 4 ? 0.36 : 0.32);
  const area = make("div", "chart");
  const box = make("div", "chart-tile", make("div", "row", make("span", "row", glyph(w.now.icon), make("b", "", read.temp(w.now.temp)), make("span", "place", name)), alertChip(w, cols >= 12)), area);
  box.style.fontSize = `${cell * 0.4}px`;
  tile.append(box);
  area.append(chart(w, area.clientWidth, area.clientHeight, f, read));
}

function page(el, w, frame, name, read, opened) {
  const { cols, rows, cell } = frame;
  const wide = cols > rows;
  // The same size as in the tiles. A small touch screen, like a phone, needs it bigger.
  const size = matchMedia("(pointer: coarse)").matches ? Math.max(cell * 0.3, 15) : cell * 0.3;
  const half = !wide && (cols * cell) / size > 32;
  const today = w.days[0];
  const snowy = isSnowy(today, w.now.temp);
  const fact = (icon, value, words) => make("div", "", glyph(icon), make("div", "", value, make("small", "", words)));

  const back = make("button", "back", glyph("back"), "Back");
  back.onclick = () => frame.close();
  const hero = make("div", "hero", glyph(w.now.icon), make("div", "", make("div", "temp show", read.temp(w.now.temp)), make("div", "words", `${w.now.condition}, feels like ${read.temp(w.now.feels)}`), make("div", "dim", `High ${read.temp(today.high)}, low ${read.temp(today.low)}`)));
  const alerts = w.alerts.map((a) => {
    const ends = a.ends && new Date(a.ends).toLocaleString([], { weekday: "short", hour: "numeric" });
    const box = make("details", `alert ${a.colour}`, make("summary", "", glyph("alert"), make("div", "", make("b", "", a.title), ends ? ` until ${ends}` : ""), glyph("more")), make("p", "", a.text));
    box.open = opened.has(a.title);
    box.ontoggle = () => (box.open ? opened.add(a.title) : opened.delete(a.title));
    return box;
  });
  const facts = make("div", "facts",
    fact("wind", read.speed(w.now.wind), w.now.gust >= w.now.wind + 10 ? `${w.now.from}, gusts ${read.speed(w.now.gust)}` : `Wind from ${w.now.from}`),
    fact(snowy ? "flake" : "drop", read.amount(today) || (today.chance >= 10 ? `${Math.round(today.chance)}%` : "None"), snowy ? "Snow today" : "Rain today"),
    fact("drop", `${Math.round(w.now.humidity)}%`, "Humidity"),
    today.uv >= 1 ? fact("uv", String(Math.round(today.uv)), "UV index") : null,
    w.air !== null ? fact("leaf", String(Math.round(w.air)), `Air: ${airWords(w.air).toLowerCase()}`) : null,
    fact("sunrise", clockOf(today.sunrise), `Sunset ${clockOf(today.sunset)}`));

  const area = make("div", "chart");
  const next = make("section", "", make("h2", "", "Next 24 hours"),
    make("div", "key", make("span", "", make("i"), "Temperature"), make("span", "", make("i", "feels"), "Feels like"), make("span", "", make("i", "wet"), "Chance of rain or snow")), area);

  const [low, high] = [Math.min(...w.days.map((d) => d.low)), Math.max(...w.days.map((d) => d.high))];
  const share = (t) => `${((t - low) / Math.max(1, high - low)) * 100}%`;
  const week = make("section", "", make("h2", "", `Next ${w.days.length} days`), make("div", "week", ...w.days.map((d, i) => {
    const range = make("div", "range");
    range.style.left = share(d.low);
    range.style.right = `calc(100% - ${share(d.high)})`;
    const track = make("div", "track", range);
    if (i === 0) {
      const here = make("div", "here");
      here.style.left = share(Math.min(high, Math.max(low, w.now.temp)));
      track.append(here);
    }
    const day = make("span", "", i === 0 ? "Today" : weekday(d.date), i ? make("span", "dim", ` ${Number(d.date.slice(8))}`) : "");
    const amount = read.amount(d);
    return make("div", i > 7 ? "rough" : "", day, glyph(d.icon), make("span", "wet", [d.chance >= 20 ? `${Math.round(d.chance)}%` : "", amount].filter(Boolean).join(", ")), make("span", "num dim", read.temp(d.low)), track, make("span", "num", read.temp(d.high)));
  })));

  const updated = w.at ? `Updated ${new Date(w.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. ` : "";
  const top = make("div", "top", back, make("h1", "show", name));
  const foot = make("div", "foot", `${updated}${w.alertsChecked ? "" : "Couldn't check for alerts just now. "}Days past a week are a rough guide. Forecast from Open-Meteo.com, alerts from Environment and Climate Change Canada.`);
  const first = [make("div", "main", hero, facts), ...alerts, make("p", "summary", summarize(w, read)), next];
  const box = make("div", `page${wide ? " wide" : half ? " half" : ""}`, top, ...(wide ? [make("div", "col", ...first), make("div", "col", week)] : [...first, week]), foot);
  box.style.fontSize = `${size}px`;
  el.append(box);
  facts.style.gridTemplateColumns = `repeat(${Math.max(2, Math.min(3, Math.floor(facts.clientWidth / (size * 9))))}, minmax(0, 1fr))`;
  // The chart takes what room is left, so the page fills the screen.
  const spare = Math.min(3 * cell, Math.max(0, (rows - 0.2) * cell - box.offsetHeight - size * 8));
  area.append(chart(w, area.clientWidth, size * 8 + (wide ? 0 : spare), size * 0.95, read, { feels: true }));
}

function note(el, icon, ...words) {
  const box = make("div", "note", glyph(icon), ...words.map((t, i) => make("div", i ? "dim" : "", t)));
  el.append(box);
  return box;
}

/** A note that fills a tile. */
function say(tile, icon, ...words) {
  const box = note(tile, icon, ...words);
  box.classList.add("fit");
  fit(tile, box, 0.8, 0.8);
}

const IDLE = 2 * 60_000;

export function mount(el, frame) {
  const { settings, view } = frame;
  const full = view === "page";
  const place = settings.place;
  const read = reader(settings.units);
  const name = settings.name.trim() || (place ? place.label.split(",")[0] : "Your town");
  const opened = new Set();
  let data = place ? null : frame.example ? example() : null;
  let error = null;
  let retry;
  let gone = false;

  const draw = () => {
    if (gone) return;
    const root = make("div");
    root.style.height = full ? "auto" : "100%";
    el.replaceChildren(make("style", "", css), root);
    if (full) {
      if (data) return page(root, data, frame, name, read, opened);
      const box = make("div", "page");
      box.style.fontSize = matchMedia("(pointer: coarse)").matches ? `${Math.max(frame.cell * 0.3, 15)}px` : `${frame.cell * 0.3}px`;
      const back = make("button", "back", glyph("back"), "Back");
      back.onclick = () => frame.close();
      box.append(make("div", "top", back, make("h1", "show", place ? name : "Weather")));
      root.append(box);
      return void (place ? note(box, "cloud", error ?? "Getting the weather…") : note(box, "cloud-sun", "No place yet", "In Settings, press Arrange the wall, then press the weather to choose one."));
    }
    const tile = make("button", "tile");
    tile.type = "button";
    tile.onclick = () => frame.openFull();
    root.append(tile);
    if (data) {
      tile.setAttribute("aria-label", `${name}: ${read.temp(data.now.temp)}, ${data.now.condition}${data.alerts.length ? `, ${data.alerts[0].title}` : ""}. Open the forecast`);
      return { now, days, hours, compact }[view](tile, data, frame, name, read);
    }
    if (place) say(tile, "cloud", error ?? "…");
    else say(tile, "cloud-sun", "Choose a place", frame.rows > 2 ? "In Arrange the wall" : "");
  };

  const load = async () => {
    clearTimeout(retry);
    try {
      // The rest is only for assistants, so they know the places on the wall by the same names. Examples aren't on it.
      const more = frame.example ? {} : { label: place.label, name: settings.name.trim(), units: settings.units };
      data = await frame.call(`forecast?${new URLSearchParams({ place: place.value, ...more })}`);
      error = null;
    } catch (e) {
      error = e.message;
      if (!gone) retry = setTimeout(load, 60_000);
    }
    draw();
  };

  draw();
  // Sizes were measured with whatever font was there; the theme's own may still have been on its way.
  document.fonts.ready.then(draw);
  if (place) {
    void load();
    frame.onRefresh(load);
  }
  // The compact view goes by the time: evening and midnight also come when there's no new forecast.
  const clock = view === "compact" ? setInterval(draw, 10 * 60_000) : undefined;

  // The full page goes back to the wall by itself, so the wall is never left on it.
  let idle;
  const wake = () => {
    clearTimeout(idle);
    idle = setTimeout(() => frame.close(), IDLE);
  };
  const signs = ["pointerdown", "pointermove", "wheel", "touchmove", "keydown"];
  if (full) {
    wake();
    for (const s of signs) addEventListener(s, wake, { passive: true });
  }
  return () => {
    gone = true;
    clearTimeout(retry);
    clearTimeout(idle);
    clearInterval(clock);
    for (const s of signs) removeEventListener(s, wake);
  };
}
