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
  .tile { grid-template: minmax(0, 1fr) auto / minmax(0, 1fr); }
  .room { width: 100%; height: 100%; min-width: 0; min-height: 0; display: grid; place-items: center; }

  /* What's in a tile is a row or a column of parts. It's measured as small as it can be, and then spread over the room there is. */
  .fit { width: max-content; line-height: 1.2; white-space: nowrap; }
  .fit.spread { width: 100%; height: 100%; justify-content: space-evenly; }
  .across, .down { display: flex; align-items: center; gap: .3em 1.1em; }
  .down { flex-direction: column; text-align: center; }
  .across { text-align: left; }
  .beside { display: grid; gap: .45em; justify-items: start; }
  .row { display: flex; align-items: center; gap: .6em; }
  .hero { font-size: calc(var(--big, 3) * 1em); display: flex; align-items: center; gap: .22em; }
  .down > .hero.tall, .hero.tall { flex-direction: column; gap: .05em; }
  .words, .said { display: grid; gap: .1em; min-width: 0; }
  .down > .words { align-self: stretch; }
  /* A long name is cut short before it makes everything else smaller. */
  .place { font-weight: 600; min-width: 100%; width: 0; overflow: hidden; text-overflow: ellipsis; }
  .across > .words > .place { min-width: min(100%, 9em); width: auto; max-width: 12em; }
  .facts { display: grid; gap: .25em 1.2em; text-align: left; }
  .facts .row { gap: .35em; }
  .facts .glyph { font-size: 1.15em; color: var(--dim); }
  .first.summary { color: inherit; font-weight: 600; }
  .summary { white-space: normal; text-wrap: balance; color: var(--dim); }
  /* Small letters leave room to the right, so there the lines go on to the edge. */
  .smaller :is(.head, .beside, .across) > .summary { text-wrap: pretty; }

  /* A warning gets a bar of its own under everything, so it can't be squeezed out. */
  .bar { justify-self: stretch; margin: 0 .4em .4em; padding: .2em .6em; border-radius: min(.6em, var(--radius)); text-align: center; font-weight: 600; line-height: 1.15; overflow-wrap: anywhere; text-wrap: balance; background: #ffd23e; color: #1d1600; }
  .bar .glyph { display: inline-block; vertical-align: -.12em; margin-right: .35em; stroke-width: 2.2; }
  .bar.orange { background: #f59331; color: #1d0f00; }
  .bar.red { background: #b3201e; color: #fff; }

  /* When there's been no new forecast for hours, a line under everything says from when it is, and what it was like then turns quiet. */
  .since { justify-self: stretch; padding: 0 .5em .45em; text-align: center; color: var(--dim); line-height: 1.15; white-space: nowrap; overflow: hidden; }
  .tile.old .hero { color: var(--dim); }

  /* What's about to happen, or close by: one line under everything. */
  .soon { max-width: 100%; padding-bottom: .5em; display: flex; align-items: center; gap: .35em; font-weight: 600; line-height: 1.15; white-space: nowrap; }
  .soon .glyph { font-size: 1.2em; }

  /* Days or hours, next to each other or one under another. */
  .strip { display: flex; gap: 1em; }
  .spread .strip { flex: 1; justify-content: space-around; }
  .spread.down .strip { flex: none; align-self: stretch; }
  .strip > div { display: grid; justify-items: center; gap: .15em; }
  .strip .glyph { font-size: 1.9em; }
  .list { display: grid; gap: .2em .7em; align-items: center; text-align: right; }
  .spread > .list { flex: 1; align-self: stretch; align-content: space-evenly; }
  .spread > .list:not(.barred) { justify-content: space-evenly; }
  .list > .name { text-align: left; }
  .list .glyph { font-size: 1.4em; }
  .list .track { min-width: 4em; }
  .wet { color: var(--accent); }

  /* Lines one under another, a thin line, and the days: as close together as they can be and still be told apart. */
  .halves { display: flex; align-items: center; }
  .sky { display: grid; justify-items: center; margin-right: .55em; }
  .sky.flat { grid-auto-flow: column; align-items: center; gap: .3em; }
  .sky > .glyph { font-size: 2.6em; stroke-width: 1.6; }
  .sky > .show { font-size: 2.5em; }
  .sky > .long { font-size: 2.05em; margin-top: .1em; }
  .lines { display: grid; color: var(--dim); line-height: 1.23; text-align: left; }
  .lines .row { gap: .18em; }
  .lines .ends { display: flex; gap: .2em; }
  .lines b { color: var(--ink); }
  .rule { align-self: stretch; flex: none; width: max(1px, .06em); margin: .3em 0; background: var(--line); }
  .compact.across { gap: .7em; }
  .compact .strip .glyph { font-size: 1.5em; }
  .next { display: grid; grid-template-columns: auto auto auto auto; gap: .2em .3em; align-items: baseline; color: var(--dim); line-height: 1.23; }
  .next .glyph { font-size: 1.2em; align-self: center; margin-right: -.08em; color: var(--ink); }
  .next b { justify-self: end; color: var(--ink); }
  .next small { font-size: .92em; }
  .larger .next small { font-size: 1em; }
  .next .wet { font-size: .92em; }
  .next .name { max-width: 5em; overflow: hidden; text-overflow: ellipsis; }
  .old .sky { color: var(--dim); }

  /* Several parts in one tile: now, the hours and the days, under each other or in two halves. What can grow takes the room that's left. */
  .board { display: flex; flex-direction: column; gap: .5em; text-align: left; min-width: 0; min-height: 0; }
  .fit.board.spread { justify-content: space-between; }
  .pair { display: flex; align-items: stretch; gap: 1.1em; min-height: 0; }
  .pair > * { flex: 1 1 auto; }
  .pair > .board { justify-content: space-evenly; }
  .pair > .rule, .board > .rule { flex: none; }
  .pair > .down { justify-content: space-evenly; }
  .board > .pair { flex: 1 1 auto; }
  .board > .rule { width: auto; height: max(1px, .06em); margin: 0; }
  .lead { display: flex; align-items: center; gap: .3em 1em; }
  .lead > .facts { margin-left: auto; }
  /* A long name has a little more room in a wide one. */
  .roomy > .lead > .words > .place { min-width: min(100%, 9em); width: auto; max-width: 9em; }
  .lead > .col { display: grid; gap: .2em; }
  .board .words { gap: 0; }
  .board .facts { gap: .12em 1.1em; }
  .board > .facts { justify-content: space-between; }
  .facts.odd > :last-child { grid-column: 1 / -1; }
  .list > .amount { justify-self: start; }
  .board > .summary { width: 0; min-width: 100%; text-wrap: pretty; font-weight: 600; color: inherit; }
  .pair > .strip:not(.tall), .board > :only-child:not(.list):not(.tall) { margin-block: auto; }
  .pair > .halves { justify-content: center; }
  /* The picture small above the temperature, so that stays large where there's little width. */
  .hero.over { flex-direction: column; gap: 0; }
  .hero.over > .glyph { font-size: .62em; }
  .down.brief { gap: .15em; }
  .brief .facts { gap: .1em .9em; }
  /* In a narrow one it's as light as it's always been, so that it mostly stays one line. */
  .board:not(.roomy) > .summary { font-weight: inherit; font-size: .9em; }
  .spot { flex: 2 1 auto; position: relative; }
  .spot > svg { position: absolute; inset: 0; }
  .list.close { gap: .06em .6em; }
  .list.close .glyph { font-size: 1.3em; margin-block: -.05em; }
  .board .list { flex: 1 1 auto; align-content: space-evenly; }
  .list .less, .strip .less { font-size: .88em; }
  /* All as wide as the widest, so hours and days stand in even columns. */
  .strip.even { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(max-content, 1fr); gap: 0 .3em; flex: none; }
  .strip.even > div { display: flex; flex-direction: column; align-items: center; gap: .08em; line-height: 1.15; }
  .strip.even .glyph { font-size: 1.5em; }
  .strip.tall { flex: 1 1 auto; align-self: stretch; }
  .upright { position: relative; flex: 1 1 auto; width: .4em; min-height: 2em; margin: .15em 0; border-radius: .4em; background: var(--line); }
  .upright > .range { inset: auto 0; min-width: 0; min-height: .4em; }
  .range.dot { inset: 50% auto auto 0; width: .7em; height: .7em; margin-top: -.35em; }
  .lot { display: flex; flex-direction: column; justify-content: space-evenly; gap: .4em; }

  .chart-tile { width: 100%; height: 100%; padding: .5em .6em .35em; display: grid; grid-template: auto minmax(0, 1fr) auto / minmax(0, 1fr); gap: .3em; line-height: 1.2; }
  .after { display: grid; gap: .5em; }
  .after .upright { min-height: 3.5em; }
  .chart-tile .head { display: grid; grid-template-columns: minmax(0, 1fr); gap: .3em; }
  .chart-tile .head > .row { justify-content: space-between; white-space: nowrap; }
  .chart-tile .place { flex: none; min-width: 0; width: auto; max-width: 9em; }
  .chart-tile .hero { --big: 1.35; }
  .chart-tile .key { margin: 0; }
  .chart { min-width: 0; min-height: 0; }
  .chart text { text-anchor: middle; fill: var(--ink); font-family: var(--font); }
  .chart .quiet { fill: var(--dim); }
  .chart .wet { fill: var(--accent); }
  .chart .mini { fill: none; stroke: var(--ink); stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  .chart .mini .hot { stroke: var(--accent); }

  .note { padding: 1em; text-align: center; display: grid; gap: .4em; justify-items: center; }
  .note .glyph { font-size: 2.2em; }

  /* Sized in cells, like the tiles: 1em is 0.3 of one, and the top row is one cell. Only fingers need more. */
  .page { --tap: 2.2em; padding: 0 .9em .8em; display: grid; gap: .8em; line-height: 1.3; }
  .page.narrow { grid-template-columns: minmax(0, 1fr); }
  @media (pointer: coarse) { .page { --tap: max(2.2em, 44px); } }
  .page.half > .main { display: grid; grid-template-columns: minmax(0, 6fr) minmax(0, 7fr); column-gap: 1.2em; align-items: center; }
  .page.wide { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); column-gap: 1.8em; align-items: start; }
  .page.wide > .top, .page.wide > .foot { grid-column: 1 / -1; }
  .col, .main { display: grid; gap: .8em; min-width: 0; }
  .top { display: flex; align-items: center; gap: .8em; padding-top: .55em; }
  .top h1 { margin: 0; flex: 1; min-width: 0; font-size: 1.25em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.2; }
  .back { display: inline-flex; align-items: center; gap: .3em; min-height: var(--tap); padding: .3em .9em .3em .6em; font: inherit; font-weight: 600; color: inherit; background: var(--field); border: 0; border-radius: .6em; cursor: pointer; }
  .back .glyph { font-size: 1.2em; }
  .page .hero { font-size: 1em; display: flex; align-items: center; gap: 1.2em; }
  .page .hero > .glyph { font-size: 4.6em; stroke-width: 1.4; }
  .page .hero .temp { font-size: 3.6em; }
  .page .hero .words { font-size: 1.1em; margin-top: .3em; }
  .page .notice { margin: 0; padding: .5em .9em; border-radius: .6em; background: var(--field); }
  .page .coming { display: flex; align-items: center; gap: .6em; font-size: 1.05em; font-weight: 600; line-height: 1.2; }
  .page .coming .glyph { font-size: 1.5em; }
  .page .coming small { display: block; font-weight: 400; color: var(--dim); font-size: .8em; }
  .page .summary { margin: 0; font-size: 1.05em; color: inherit; text-wrap: wrap; }
  .page .facts { display: grid; gap: .6em 1em; }
  .page .facts > div { display: flex; align-items: center; gap: .6em; min-width: 0; line-height: 1.2; }
  .page .facts .glyph { font-size: 1.7em; color: var(--dim); }
  .page .facts small { display: block; color: var(--dim); font-size: .82em; }
  .narrow .facts { column-gap: .5em; } .narrow .facts > div { gap: .45em; }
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
  /* On a phone the columns are only as wide as what's in them, and the bar gets the rest. */
  .narrow .week { grid-template-columns: auto auto auto auto minmax(0, 1fr) auto; column-gap: .5em; }
  .narrow .week > div { grid-column: 1 / -1; grid-template-columns: subgrid; }
  .week .rough { opacity: .68; }
  .week .ice { grid-column: 3 / -1; margin-top: -.35em; font-size: .82em; color: var(--accent); }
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
  sunset: '<path d="M3 18h18M6.500 18a5.500 5.500 0 0 1 11 0M12 4v5M9.500 6.700L12 9l2.500-2.300M4 11.500l1.300 1.100M20 11.500l-1.300 1.100"/>',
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
 * How large the text of `inner` can be in `box`, in pixels. Measuring is the only way that works in every theme, since each
 * has its own font, and conditions run from "Fog" to "Freezing drizzle".
 */
function sizeIn(box, inner) {
  inner.style.fontSize = "20px";
  return sizeFor(box, inner.offsetWidth, inner.offsetHeight);
}
/** The same for something that's `wide` and `high` with text of 20 pixels. */
function sizeFor(box, wide, high) {
  const size = Math.min((box.clientWidth * 0.9) / wide, (box.clientHeight * 0.88) / high) * 20;
  return Number.isFinite(size) ? size : 0;
}

/**
 * Which of `choices` to show, from the fullest to the barest: the first that can be at least as large as it asks for, or
 * else the last. Each has `ways` to arrange the same things, best looking first: a later one has to make the text a good
 * deal larger. `measure` says how large that is. In a tile so low that even the barest stays small, leaving things out is no
 * use, so then less is asked of the others too.
 */
export function choose(choices, measure) {
  const possible = Math.max(...choices.at(-1).ways.map(measure)) * 0.85;
  let best;
  for (const { least: wanted = 0, ways } of choices) {
    const least = Math.min(wanted, possible);
    const sizes = ways.map((way) => ({ way, size: measure(way) }));
    const largest = Math.max(...sizes.map((s) => s.size));
    best = sizes.find((s) => s.size >= Math.max(largest * 0.87, Math.min(largest, least)));
    if (largest >= least) break;
  }
  return best;
}

/**
 * How many times as large as usual a tile's letters are, on a frame where people choose that. This is the only place that decides it, for
 * everything in the tile at once. Smaller is always as small as they ask. Larger is as near to it as something fits: `fullest(n)` gives which
 * one, 0 for the one that shows the most, or -1 for nothing. One that shows more may be a little smaller. `usual` is the size without all
 * this, in pixels, and `least` is one that never gets smaller, for a phone.
 */
export function timesAsLarge(scale, fullest, usual = 0, least = 0) {
  if (scale <= 1) return Math.max(scale, Math.min(1, least / usual || 0));
  const seen = new Map(), at = (n) => (seen.has(n) || seen.set(n, fullest(n / 20)), seen.get(n) < 0 ? Infinity : seen.get(n));
  let n = Math.floor(scale * 20 + 0.01); // in steps of 0.05
  while (n > 20 && at(n) === Infinity) n--;
  const enough = Math.max(20, Math.ceil(n * 0.93));
  while (n > enough && at(n) > at(enough)) n--;
  return n / 20;
}
const onPhone = () => (matchMedia("(pointer: coarse)").matches ? 13 : 0);

/**
 * Fills `box` with one of the choices that `choicesFor` gives. Text gets no larger than `most`; the picture and the temperature then grow
 * into what's left. When people want other letters, that's what it goes by: the fullest choice that fits with everything that many times
 * as large, or else only the words, next to a picture and temperature that already are as large as they can be. `usual` is for when
 * something else was there at the usual size. Gives how many times as large it became.
 */
function settle(box, choicesFor, most, letters, biggest = 7, usual) {
  const show = (way) => {
    const inner = way();
    inner.classList.add("fit");
    box.replaceChildren(inner);
    return inner;
  };
  const big = (inner, n) => inner.style.setProperty("--big", n);
  let { size, hero } = usual ?? {}, way, times = 1, heroTimes = 1;
  if (!usual) {
    ({ way, size } = choose(choicesFor(1), (w) => Math.min(w.most ?? most, sizeIn(box, show(w)))));
    const inner = show(way);
    if (inner.querySelector(".hero")) {
      hero = Number(inner.style.getPropertyValue("--big")) || 3;
      while (hero < biggest && (big(inner, hero + 0.25), sizeIn(box, inner) >= size)) hero += 0.25;
    }
  }
  if (letters.scale !== 1) {
    const ways = choicesFor(letters.scale).flatMap((c) => c.ways), before = way;
    const known = ways.map(() => ({})); // how large each is with the smallest picture so far, because drawing takes long
    const fullest = (n, heroToo = n) => {
      letters.bar(n);
      const share = hero ? hero * (heroToo / n) : 0;
      return ways.findIndex((w, i) => {
        const it = known[i], fits = (wide, high) => sizeFor(box, wide, high) >= size * n;
        // What doesn't fit with a smaller picture doesn't with this one.
        if (it.share <= share && (it.share === share || !fits(it.wide, it.high))) return fits(it.wide, it.high);
        const inner = show(w);
        if (hero) big(inner, share);
        inner.style.fontSize = "20px";
        const { offsetWidth: wide, offsetHeight: high } = inner;
        if (!(it.share <= share)) known[i] = { share, wide, high };
        return fits(wide, high);
      });
    };
    // The largest that the picture and the temperature can be, and then what goes with them.
    const most = hero && letters.scale > 1 ? timesAsLarge(letters.scale, (n) => Math.min(0, fullest(n))) : Infinity;
    times = timesAsLarge(letters.scale, (n) => fullest(n, Math.min(n, most)), size, onPhone());
    heroTimes = Math.min(times, most);
    way = (times === 1 ? null : ways[fullest(times, heroTimes)]) ?? before;
    letters.bar(times);
  }
  if (!way) return 0;
  const inner = show(way);
  if (hero) big(inner, (hero * heroTimes) / times);
  inner.style.fontSize = `${size * times}px`;
  inner.style.padding = `${box.clientHeight * 0.045}px ${box.clientWidth * 0.04}px`;
  inner.classList.add("spread");
  for (const spot of inner.querySelectorAll(".spot")) spot.fill(size * times);
  return times;
}

/** The smallest text that's still easy to read from a few steps away. On a phone cells are tiny, but text shouldn't be. */
const readable = (cell) => Math.max(cell * 0.25, 13);
/** The smallest in a tile that tells a lot: what's read first is still 20 pixels in a cell of 90, and what's smaller than that 16. */
const close = (cell) => Math.max(cell * 0.228, 13);

/** The same, but in a `low` tile with a line or a warning under it no larger than four lines leave room for. */
const lowest = (box, size, low) => (low ? Math.min(size, (box.clientHeight * 0.88) / 5.1) : size);

/** How wide an hour in the chart is, and an hour or a day in a row of them, in letters. */
const SLOT = 2.5, COLUMN = 2.7;
/** Every how many hours the chart has a number: every two wherever those fit. */
export const stepIn = (width, f, slot = SLOT) => [2, 3, 4, 6].find((s) => width / (24 / s + 1) >= f * slot - 0.01) ?? 6;
/**
 * Which of `counts`, from the most to the fewest, have room when each takes `slot` of `room`: the most that do, or with `all`, also every
 * smaller one, for when people want larger letters.
 */
export function fitting(counts, room, slot, all = false) {
  const fit = counts.filter((n) => n * slot <= room + 0.01);
  return all ? fit : fit.slice(0, 1);
}
/** The hours that are still to come at the place, also in a forecast that's been waiting for a new one. */
export const upcoming = (w, now = Date.now()) => w.hours.filter((h) => h.time > clockThere(w, now));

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
    /** Freezing rain, where a little counts. */
    ice: (mm) => (us ? `${Math.max(0.01, Math.round((mm / 25.4) * 100) / 100)} in` : `${mm < 2 ? Math.max(0.1, Math.round(mm * 10) / 10) : round(mm)} mm`),
    /** How close something is, rounded up. */
    within: (km) => (us ? `${Math.ceil(km / 1.609)} mi` : `${km} km`),
    /** What's expected in a day: "4 cm" of snow, or "8 mm" of rain; empty when it's next to nothing. */
    amount: ({ snow, rain }) => (snow >= 0.5 ? (us ? inches(snow / 2.54) : `${round(snow)} cm`) : rain >= 1 ? (us ? inches(rain / 25.4) : `${round(rain)} mm`) : ""),
  };
}

/** The place's own times come without an offset; reading them as UTC, and writing them as UTC, keeps them as they are. */
const write = (time, options) => new Intl.DateTimeFormat([], { timeZone: "UTC", ...options }).format(new Date(`${time.length === 10 ? `${time}T12:00` : time}:00Z`));
const hourOf = (time) => write(time, { hour: "numeric" });
/** As short as it goes, like "4p". */
const shortHour = (time) => hourOf(time).replace(/\s?([AP])M$/i, (_, a) => a.toLowerCase());
const clockOf = (time) => write(time, { hour: "numeric", minute: "2-digit" });
const weekday = (date) => write(date, { weekday: "short" });

export function airWords(aqi) {
  return aqi <= 50 ? "Good" : aqi <= 100 ? "Moderate" : aqi <= 150 ? "Poor for some" : aqi <= 200 ? "Unhealthy" : aqi <= 300 ? "Very unhealthy" : "Hazardous";
}

/** What the server gave, with room for what a service didn't know, or a forecast from another version doesn't have. */
export function whole(w) {
  const { temp, feels } = w.now;
  return { ...w, now: { ...w.now, feels: feels ?? temp }, hours: w.hours ?? [], alerts: w.alerts ?? [], air: w.air ?? null };
}
const wind = (now, read) => now.wind != null && read.speeds(now.wind, now.gust);

const isWet = (icon) => icon === "rain" || icon === "snow" || icon === "storm";
const kindOf = (h) => (h.ice ? "Freezing rain" : h.icon === "snow" ? "Snow" : h.icon === "storm" ? "Storms" : h.icon === "rain" ? "Rain" : h.temp <= 0 ? "Snow" : "Rain");

/** Whether what falls is snow, from what's expected and how cold it is now. */
const isSnowy = ({ snow, rain }, temp) => snow >= 0.5 || (temp <= 0 && rain < 1);

const OLD = 2 * 60 * 60_000; // a forecast nobody could renew for this long no longer says what it's like now
const isOld = (w, now = Date.now()) => !!w.at && now - w.at > OLD;
const madeAt = (w) => write(w.now.time, { weekday: "short", hour: "numeric", minute: "2-digit" });
/** What time it is there. That's when the forecast was made, except when it's an old one. */
const clockThere = (w, now = Date.now()) => (isOld(w, now) ? new Date(Date.parse(`${w.now.time}:00Z`) + now - w.at).toISOString().slice(0, 16) : w.now.time);
const EVENING = 18;

const MINUTE = 60_000;
/**
 * What's about to happen or close by, the most urgent first: { kind, icon, forms }, with `forms` the words for it from long to short. `kind` stays
 * the same while only the time in the words changes. It all counts from when the forecast was made, and ends by itself. An official warning comes
 * before all of these, so with one the tiles have no room for them.
 */
export function coming(w, read, now = Date.now()) {
  if (isOld(w, now)) return [];
  const all = [], { lightning, soon, smoke } = w;
  // People are told to stay inside for 30 minutes after the last thunder, so for as long it's worth a word.
  if (lightning && now < lightning.at + 30 * MINUTE) all.push({ kind: "lightning", icon: "storm", forms: [`Lightning within ${read.within(lightning.within)}`, "Lightning nearby", "Lightning"] });
  const spell = soon && now < soon.to && soon.spells.find((s) => now < s.from || (s.to && now < s.to));
  if (spell) {
    const { what, from, to } = spell, icon = what === "Snow" ? "flake" : "drop";
    if (now < from) {
      const minutes = Math.ceil((from - now) / MINUTE);
      all.push({ kind: `starts ${what}`, icon, forms: [`${what} starts in ${minutes} min`, `${what} in ${minutes} min`, `In ${minutes} min`] });
    } else {
      // Nobody can say it to the minute.
      const near = 5 * MINUTE, clock = clockOf(new Date(Math.round((Date.parse(`${spell.ends}:00Z`)) / near) * near).toISOString().slice(0, 16));
      all.push({ kind: `stops ${what}`, icon, forms: [`${what} stops around ${clock}`, `${what} until ${clock}`, `Until ${clock}`] });
    }
  }
  if (smoke) all.push({ kind: "smoke", icon: "fog", forms: ["Heavy smoke outside", "Heavy smoke", "Smoke"] });
  return all;
}
/** Whether it's about rain or snow in the next hour. */
const isNext = ({ kind }) => /^st(arts|ops) /.test(kind);

/**
 * What the compact view says about today, and `count` days after it. It goes by what time it is at the place, not by
 * when the forecast was made, so one from yesterday doesn't call today tomorrow. In the evening, the high has been and
 * the day's chance may be this morning's, so it's about the night instead: `high` is null then. Null when the forecast
 * is so old that it says nothing about today.
 */
export function outlook(w, now = Date.now(), count = 3) {
  const age = w.at ? Math.max(0, now - w.at) : 0;
  const here = new Date(Date.parse(`${w.now.time}:00Z`) + age).toISOString();
  const i = w.days.findIndex((d) => d.date === here.slice(0, 10));
  if (i < 0) return null;
  const today = w.days[i];
  const old = age > OLD;
  const about = { old, next: w.days.slice(i + 1, i + 1 + count) };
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
  const today = clockThere(w).slice(0, 10), old = isOld(w); // then what it was like says nothing about now
  const at = ({ time }) => {
    const hour = Number(time.slice(11, 13));
    if (hour === 0) return "midnight";
    return `${hour === 12 ? "noon" : hourOf(time)}${time.slice(0, 10) === today ? "" : " tomorrow"}`;
  };
  const sum = (key) => next.reduce((n, h) => n + h[key], 0);
  const ahead = { rain: sum("rain"), snow: sum("snow") };
  const freezes = read.ice(next.reduce((n, h) => n + (h.ice ?? 0), 0));
  const near = coming(w, read).some(isNext); // the minutes know better than the hours
  const amount = read.amount(ahead);
  const about = amount ? `, about ${amount}` : "";
  const start = next.findIndex((h) => h.chance >= 60);
  const best = next.reduce((a, b) => (b.chance > a.chance ? b : a), { chance: 0 });

  if (isWet(w.now.icon) && !old) {
    const dry = next.findIndex((h, i) => i > 0 && h.chance < 30);
    parts.push(`${w.now.condition} now${dry > 0 && !near ? `, easing around ${at(next[dry])}` : ""}.`);
    if (amount) parts.push(`About ${amount} still to come.`);
  } else if (start >= 0) parts.push(`${kindOf(next[start])} likely ${start === 0 ? "any time now" : `from ${at(next[start])}`}${next[start].ice ? `, about ${freezes}` : about}.`);
  else if (best.chance >= 30) parts.push(`A ${Math.round(best.chance)}% chance of ${kindOf(best).toLowerCase()} around ${at(best)}${about}.`);
  else if (near) ; // that's said already
  else if (amount) parts.push(`A little ${ahead.snow >= 0.5 ? "snow" : "rain"} is possible${about}.`);
  else parts.push(`No rain or snow expected in the next ${HOURS_AHEAD} hours.`);

  // Ice on its own, also when it's a part of a long spell of rain.
  const icy = next.find((h) => h.ice), told = isWet(w.now.icon) && !old ? /freezing/i.test(w.now.condition) : start >= 0 && next[start].ice;
  if (icy && !told) parts.push(`Freezing rain ${icy === next[0] ? "likely any time now" : `from ${at(icy)}`}, about ${freezes}.`);
  else if (icy && isWet(w.now.icon) && ahead.rain >= next.reduce((n, h) => n + (h.ice ?? 0), 0) + 1) parts.push(`About ${freezes} of it freezing.`);
  if (old) return parts.join(" ");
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

const across = (...parts) => make("div", "across", ...parts);
const down = (...parts) => make("div", "down", ...parts);
const hero = (w, read, tall) => make("div", `hero show${tall ? " tall" : ""}`, glyph(w.now.icon), make("span", "", read.temp(w.now.temp)));
const highLow = (d, read) => make("span", "", `H ${read.temp(d.high)}`, make("span", "dim", `\u2002L ${read.temp(d.low)}`));
/** When the sun comes up or goes down next. */
export function sunOf(w) {
  const { days: [today, tomorrow] } = w, time = clockThere(w);
  if (!today.sunrise || !today.sunset) return "";
  if (time < today.sunrise) return `Sunrise ${clockOf(today.sunrise)}`;
  return time < today.sunset || !tomorrow?.sunrise ? `Sunset ${clockOf(today.sunset)}` : `Sunrise ${clockOf(tomorrow.sunrise)}`;
}
const sunIcon = (w) => (sunOf(w).startsWith("Sunset") ? "sunset" : "sunrise");
const chanceOf = ({ chance }) => (chance >= 20 ? `${Math.round(chance)}%` : "");
/** From the most to the least, one at a time. */
const downTo = (most, least) => Array.from({ length: Math.max(0, most - least + 1) }, (_, i) => most - i);

/**
 * The worst warning, written out along the bottom of the tile. Smaller letters before it takes too much of a small one. Gives what makes
 * them `n` times as large, or as near to that as there's room for.
 */
function warn(tile, w, { cell, rows }) {
  if (!w.alerts.length) return () => {};
  const more = w.alerts.length - 1;
  const bar = make("div", `bar ${w.alerts[0].colour}`, glyph("alert"), w.alerts[0].title + (more ? `, and ${more} more` : ""));
  tile.append(bar);
  const most = cell * (rows <= 2 ? 0.45 : rows * 0.2);
  let usual;
  for (const size of [0.36, 0.32, 0.28, 0.25, 0.22, 0.19, 0.17]) {
    usual = Math.max(cell * size, 11);
    bar.style.fontSize = `${usual}px`;
    if (bar.offsetHeight <= most) break;
  }
  // The smallest tile on a phone has no room for words: a sign in the warning's colour, and the full page tells the rest.
  if (bar.offsetHeight > tile.clientHeight / 2) bar.lastChild.remove();
  const high = Math.max(most, bar.offsetHeight);
  return (n) => {
    do bar.style.fontSize = `${Math.max(usual * n, 11)}px`;
    while (bar.offsetHeight > high && (n -= 0.05) > 0.99);
  };
}

/** A line under everything that says from when an old forecast is: the longest one that fits. */
function since(tile, w, { cell }, scale) {
  const line = make("div", "since");
  tile.classList.add("old");
  tile.append(line);
  const when = madeAt(w), most = Math.max(cell * 0.24 * scale, 10), least = Math.min(most, Math.max(cell * 0.15, 9));
  for (const words of [`Forecast from ${when}`, `From ${when}`, when]) {
    line.textContent = words;
    for (let size = most; size >= least; size *= 0.93) {
      line.style.fontSize = `${size}px`;
      if (line.scrollWidth <= line.clientWidth) return;
    }
  }
}

/**
 * One line under everything with the most urgent of what's coming, in the longest words that fit. Nothing where none do. Gives what keeps its
 * words right as time goes by, and says whether it still could.
 */
function soonLine(tile, first, { rows, cell }, scale) {
  const words = make("span"), line = make("div", "soon", glyph(first.icon), words);
  tile.append(line);
  const most = Math.max(10, Math.min(cell * Math.max(0.28, Math.min(0.4, rows * 0.06)) * scale, cell * rows * 0.16)), least = Math.min(most, Math.max(cell * 0.2 * Math.min(1, scale), 9));
  let form = -1;
  for (const [i, text] of first.forms.entries()) {
    words.textContent = text;
    for (let size = most; form < 0 && size > least * 0.94; size *= 0.94) {
      line.style.fontSize = `${Math.max(size, least)}px`;
      if (line.scrollWidth <= tile.clientWidth * 0.9) form = i;
    }
    if (form >= 0) break;
  }
  if (form < 0) line.remove();
  return (again) => {
    if (again?.kind !== first.kind) return false;
    words.textContent = again.forms[form] ?? "";
    return true;
  };
}

/** Days or hours next to each other: a name, a picture, and a few lines. */
const strip = (items) => make("div", "strip", ...items.map(({ name, icon, lines }) => make("div", "", make("span", "", name), glyph(icon), ...lines.filter(Boolean))));
/** The same below each other, in columns. `columns` is how many lines each has, and "bar" is one that takes the room that's left. */
function list(items) {
  const box = make("div", "list", ...items.flatMap(({ name, icon, lines }) => [make("span", "name", name), glyph(icon), ...lines]));
  const barred = items[0].lines.some((l) => l.className === "track");
  box.classList.toggle("barred", barred);
  box.style.gridTemplateColumns = `auto auto ${items[0].lines.map((l) => (l.className === "track" ? "minmax(4em, 1fr)" : "auto")).join(" ")}`;
  return box;
}

/** Hours or days next to each other in even columns. `tall` ones have a part that takes the height that's left. */
const even = (items, tall) => {
  const box = strip(items);
  box.classList.add("even");
  box.classList.toggle("tall", !!tall);
  return box;
};
const board = (...parts) => make("div", "board", ...parts);
/** A picture and a few words for each of `all`, in columns. */
function factGrid(all, columns) {
  const grid = make("div", "facts", ...all.map(([icon, words]) => make("div", "row", glyph(icon), make("span", "", words))));
  grid.style.gridTemplateColumns = `repeat(${columns}, auto)`;
  return grid;
}
const pair = (...parts) => make("div", "pair", ...parts);
const rule = () => make("div", "rule");
/** Marks a way as one that tells a lot, so its letters needn't get large: the room is for the picture, the temperature and the chart. */
const upTo = (most, way) => Object.assign(way, { most });

/** Every `apart` hours from the next one on, `count` of them, next to each other. */
function hourStrip(w, count, read) {
  const left = upcoming(w), apart = hoursApart(count, left.length), some = left.filter((_, i) => i % apart === 0).slice(0, count), wet = some.some(chanceOf);
  return even(some.map((h) => ({ name: shortHour(h.time), icon: h.icon, lines: [make("b", "", read.temp(h.temp)), wet && make("span", "wet less", chanceOf(h) || "\u00a0")] })));
}
/** The chart of the next 24 hours, in a part of a tile: at least `points` numbers wide. It's drawn when its size is known. */
function spot(w, points, read, options = {}) {
  const el = make("div", "chart spot");
  el.style.minWidth = `${points * SLOT}em`;
  el.style.minHeight = `${options.icons ? LOWEST + 1.8 : LOWEST}em`;
  el.fill = (f) => el.replaceChildren(chart(w, el.clientWidth, el.clientHeight, f, read, { each: SLOT, ...options, icons: el.clientHeight >= f * (LOWEST + 1.75) }));
  return el;
}
/** Where a day is between the coldest and the warmest of all: two shares, from either end. */
const spanOf = (all) => {
  const low = Math.min(...all.map((d) => d.low)), high = Math.max(...all.map((d) => d.high)), share = (n) => `${(n / Math.max(1, high - low)) * 100}%`;
  return (d) => [share(d.low - low), share(high - d.high)];
};
/** Days next to each other. With `bar`, each has its range between the high and the low. */
function dayStrip(all, read, { bar = false, wet = true } = {}) {
  const span = spanOf(all), some = wet && all.some(chanceOf);
  const upright = (d) => {
    const range = make("div", "range");
    [range.style.bottom, range.style.top] = span(d);
    return make("div", "upright", range);
  };
  return even(all.map((d) => ({ name: d.name ?? weekday(d.date), icon: d.icon, lines: [make("b", "", read.temp(d.high)), bar && upright(d), make("span", "dim", read.temp(d.low)), some && make("span", "wet less", chanceOf(d) || "\u00a0")] })), bar);
}

function now(box, w, { cols, rows, cell }, name, read, letters) {
  const today = w.days[0];
  const fact = (icon, words) => words && [icon, words];
  const facts = [
    fact("thermometer", Math.round(w.now.feels) !== Math.round(w.now.temp) && `Feels ${read.temp(w.now.feels)}`),
    fact(isSnowy(today, w.now.temp) ? "flake" : "drop", [chanceOf(today), read.amount(today)].filter(Boolean).join(", ")),
    fact("wind", wind(w.now, read)),
    fact(sunIcon(w), sunOf(w)),
    fact("leaf", w.air != null && `Air ${airWords(w.air).toLowerCase()}`),
    fact("uv", today.uv >= 1 && `UV ${Math.round(today.uv)}`),
  ].filter(Boolean);
  const least = readable(cell);

  /** Everything there's to say, `count` facts of it, in every way it could go. */
  const ways = ({ count = 0, brief = false, words = ["name", "condition", "ends"], summary = false, big = 3 }) => {
    const said = () => words.length > 0 && make("div", "words", words.includes("name") && make("span", "place", name), words.includes("condition") && make("span", "", w.now.condition), words.includes("ends") && highLow(today, read));
    const known = (columns) => {
      if (!count) return null;
      // In a small tile the chance of rain says enough, and if there's room for only one thing, it's that.
      const short = brief && chanceOf(today) ? facts.map((f) => (f[0] === "drop" || f[0] === "flake" ? [f[0], chanceOf(today)] : f)) : facts;
      const some = brief && count === 1 && chanceOf(today) ? [short.find((f) => f[1] === chanceOf(today))] : short.slice(0, count);
      const grid = factGrid(some, columns);
      grid.classList.toggle("odd", columns === 2 && some.length % 2 === 1);
      return grid;
    };
    const sentence = (wide) => {
      if (!summary) return null;
      const text = summarize(w, read);
      if (!text) return null;
      const p = make("div", "summary", text);
      p.style.maxWidth = `${wide}em`;
      return p;
    };
    const top = () => across(hero(w, read), said());
    const above = [
      () => down(top(), known(2), sentence(22)),
      () => down(top(), known(3), sentence(30)),
      () => down(hero(w, read), said(), known(count > 3 ? 2 : 1), sentence(16)),
      () => down(hero(w, read, true), said(), known(1), sentence(12)),
    ];
    const next = [
      () => across(hero(w, read), make("div", "beside", said(), known(2), sentence(20))),
      () => across(hero(w, read), make("div", "beside", said(), known(3), sentence(28))),
      () => across(hero(w, read), said(), known(1), sentence(12)),
    ];
    const all = cols / rows >= 1.8 ? [...next, ...above] : cols / rows >= 1.15 ? [...above, ...next] : [...above.slice(2), ...above.slice(0, 2)];
    return all.map((make) => () => {
      const inner = make();
      inner.classList.toggle("brief", brief);
      inner.style.setProperty("--big", big);
      return inner;
    });
  };
  const em = close(cell), known = w.days.length - 1, ahead = upcoming(w).length, tall = rows >= cols * 1.4;
  const pieces = (scale) => {
    const wide = (box.clientWidth * 0.9) / (em * Math.min(scale, 1)), larger = scale > 1;
    // From across the room it's still the temperature that's seen first, so a larger tile starts with a larger one.
    const low = cols / rows >= 2.2, big = Math.max(3.4, Math.min(8, Math.min(cols, rows * 1.5) * (low ? 0.8 : 0.9)));
    // The arrow in the picture tells whether the sun goes up or down, so when it's `short` the word can go.
    const factsIn = (count, columns, short) => factGrid(facts.slice(0, count).map(([icon, t]) => [icon, short && icon.startsWith("sun") ? t.replace(/^\S+ /, "") : t]), columns);
    const over = () => {
      const el = hero(w, read);
      el.classList.add("over");
      return el;
    };
    const words = () => make("div", "words", make("span", "place", name), make("span", "", w.now.condition), highLow(today, read));
    const sentence = () => !letters.next && make("div", "summary", summarize(w, read));
    /** The ways to put now on top: the facts beside it, or under it, or everything beside a picture that stands on the temperature. */
    const tops = (count) => [
      ...[1, 2].map((columns) => () => [make("div", "lead", hero(w, read), words(), factsIn(count, columns))]),
      ...[3, 2].map((columns) => () => [make("div", "lead", hero(w, read), words()), factsIn(count, columns)]),
      () => [make("div", "lead", over(), words(), factsIn(count, 1, true))],
      () => [make("div", "lead", over(), make("div", "col", words(), factsIn(count, 1, true)))],
      () => [make("div", "lead", over(), words(), factsIn(count, 2, true))],
      () => [make("div", "lead", hero(w, read), words()), factsIn(count, 3, true)],
    ];
    const way = (make, large = big) => upTo(cell * 0.3, () => {
      const inner = make();
      inner.classList.toggle("roomy", wide >= 30);
      inner.style.setProperty("--big", inner.querySelector(".over") ? Math.min(large, rows < 3 ? 3.9 : 4.2) : large);
      return inner;
    });
    const chartWide = (room) => (w.hours.length >= 13 ? fitting([13, 9, 7], room, SLOT, larger) : []);
    const stripWide = (room) => fitting(downTo(Math.min(12, ahead), 3), room, COLUMN).slice(0, 1);
    const daysIn = () => {
      if (rows < 6 || known < 2) return [];
      if (tall) return downTo(Math.min(10, known), 3).map((n) => () => dayList(w, w.days.slice(1, n + 1), read, ["wet", "low", "bar", "high"]));
      return fitting(downTo(Math.min(10, known), 3), wide, COLUMN).map((n) => () => dayStrip(w.days.slice(1, n + 1), read, { bar: rows >= 8 }));
    };
    const half = wide * 0.51;
    /** Now, then what's given, from top to bottom, or with the hours beside it. */
    const all = (count, said, hourly, days, large) => tops(count).slice(0, days ? 4 : 8).map((top) => way(() => board(...top(), said && sentence(), hourly(), days && rule(), days?.()), large));
    const halves = (count, said, hourly) => tops(count).slice(2).map((top) => way(() => pair(board(...top(), said && sentence()), rule(), hourly())));
    const chartsIn = (room) => chartWide(room).map((n) => () => spot(w, n, read, { icons: true })), stripsIn = (room) => (ahead < 3 ? [] : stripWide(room).map((n) => () => hourStrip(w, n, read)));
    const full = rows < 3 ? [] : [...chartsIn(wide), ...stripsIn(wide)], strips = low ? stripsIn(half) : stripsIn(wide), put = low ? halves : all;
    return {
      most: [
        ...full.flatMap((c) => daysIn().map((d) => ({ least: em, ways: all(6, true, c, d) }))),
        // In a low one a row of hours leaves more room for the temperature than the chart does.
        ...(low && rows <= 4 ? [6.5, 5.5].flatMap((large) => stripsIn(wide).map((c) => ({ least: em, ways: all(6, true, c, undefined, large) }))) : []),
        ...full.map((c) => ({ least: em, ways: all(6, true, c) })),
        // On a day with more to tell, a temperature that's less large is still the largest by far.
        ...(rows === 3 || rows === 4 ? [4.2, 3.7].flatMap((large) => stripsIn(wide).map((c) => ({ least: em, ways: all(6, true, c, undefined, large) }))) : []),
        // Too low for that: the hours beside it.
        ...(low && rows > 2 ? [...chartsIn(half), ...strips].map((c) => ({ least: em, ways: halves(6, true, c) })) : []),
      ],
      inRow: (count) => [{ least: em, ways: tops(count).slice(4, 5).map((top) => way(() => board(...top()))) }],
      // In a small one the hours go before the rest of the facts, but after what it has always told.
      some: (count) => strips.map((c) => ({ least: em, ways: [...put(count, false, c), ...(low && cols >= 6 ? beside(count) : [])] })),
    };
    /** All in one row: now, the facts and the hours. */
    function beside(count) {
      return fitting([8, 7, 6, 5, 4, 3], wide - 24, COLUMN).map((n) => way(() => pair(make("div", "lead", hero(w, read), words(), factsIn(count, 1)), rule(), hourStrip(w, n, read))));
    }
  };
  settle(box, (scale) => {
    const { most, some, inRow } = pieces(scale);
    return [
      ...most,
      ...(rows < 3 ? some(3) : []), // so low that the hours fit beside it better than a sentence does
      ...(letters.next ? [] : [{ least: em, ways: ways({ count: 6, summary: true, big: 4 }) }]),
      ...some(6),
      ...(cols < 6 ? some(3) : []),
      { least: em, ways: ways({ count: 6, big: 4 }) },
      ...some(3),
      ...(rows < 3 ? inRow(3) : []),
      { least: em, ways: ways({ count: 3, big: 3.2 }) },
      { least: em, ways: ways({ count: 3, brief: true, big: 3 }) },
      { least: em, ways: ways({ count: 3, words: ["condition", "ends"], big: 3.2 }) },
      { least: em, ways: ways({ count: 1 }) },
      { least, ways: ways({}) },
      { least, ways: ways({ words: ["condition", "ends"], big: 2.4 }) },
      { least: em, ways: ways({ count: 1, brief: true, words: ["ends"], big: 2.2 }) },
      { least: least * 0.7, ways: ways({ words: ["ends"], big: 2.2 }) },
      // Someone who wants larger letters wants to read something.
      ...(scale > 1 ? [] : [{ ways: ways({ words: [], big: 2.2 }) }]),
    ];
  }, cell * Math.max(0.42, Math.min(cols, rows * 1.5) * 0.05), letters, 9);
}

/** Days under each other: a name, a picture and the `lines` that are asked for. */
function dayList(w, all, read, lines) {
  const span = spanOf(w.days), today = w.days[0];
  const cells = {
    wet: (d) => make("span", "wet less", chanceOf(d) || "\u00a0"),
    amount: (d) => make("span", "wet less amount", [chanceOf(d), read.amount(d)].filter(Boolean).join(", ") || "\u00a0"),
    low: (d) => make("span", "dim", read.temp(d.low)),
    high: (d) => make("b", "", read.temp(d.high)),
    bar: (d) => {
      const range = make("div", "range");
      [range.style.left, range.style.right] = span(d);
      return make("div", "track", range);
    },
  };
  const box = list(all.map((d) => ({ name: d === today ? "Today" : weekday(d.date), icon: d.icon, lines: lines.map((key) => cells[key](d)) })));
  box.classList.add("close");
  return box;
}

/**
 * Days under each other, or next to each other in a low, wide tile. Now goes with them where there's room, then the day it is gets a row of its
 * own too, and then come the next 24 hours.
 */
function days(box, w, { cols, rows, cell }, name, read, letters) {
  const wide = rows <= 4 && cols / rows >= [1.8, 1.8, 1.8, 2.3, 2.5][rows];
  const withNow = w.days.length > 1 && (rows >= 4 || cols >= 8 || (cols >= 6 && rows >= 3));
  const from = withNow ? 1 : 0, today = w.days[0], em = close(cell);
  const words = (ends) => make("div", "words", make("span", "place", name), make("span", "", w.now.condition), ends ? highLow(today, read) : make("span", "", `Feels ${read.temp(w.now.feels)}`));
  const facts = (columns) => {
    const all = [["wind", wind(w.now, read)], [sunIcon(w), sunOf(w)], ["leaf", w.air != null && `Air ${airWords(w.air).toLowerCase()}`], ["uv", today.uv >= 1 && `UV ${Math.round(today.uv)}`]].filter(([, t]) => t);
    return all.length > 0 && factGrid(all, columns);
  };
  const sentence = () => !letters.next && make("div", "summary", summarize(w, read));

  const choicesFor = (scale) => {
    const size = lowest(box, em, rows < 3) * Math.min(scale, 1), larger = scale > 1, known = Math.min(10, w.days.length - from);
    const [across_, down_] = [(box.clientWidth * 0.9) / size, (box.clientHeight * 0.88) / size];
    // With only a few days known there's nothing more to tell, so then the letters grow.
    const way = (big, make) => upTo(cell * (known > 4 ? 0.32 : Math.max(0.42, Math.min(0.7, rows * 0.07))), () => {
      const inner = make();
      inner.classList.toggle("roomy", across_ >= 30);
      inner.style.setProperty("--big", big);
      return inner;
    });
    if (wide) {
      const count = Math.min(known, Math.max(1, Math.floor((across_ - (withNow ? 9 : 0)) / 2.2)));
      return downTo(count, Math.min(count, larger ? 1 : 2)).flatMap((n) => {
        const some = () => w.days.slice(from, from + n).map((d, i) => (i + from ? d : { ...d, name: "Today" }));
        const ways = (options) => (withNow ? (rows < 3 ? [across, down] : [down, across]) : [null]).map((put) => way(3, () => (put ? pair(put(hero(w, read), words(true)), dayStrip(some(), read, options)) : board(dayStrip(some(), read, options)))));
        return [...(rows >= 4 ? [{ bar: true }] : []), {}, { wet: false }].map((options) => ({ least: em, ways: ways(options) }));
      });
    }
    const big = Math.max(3.2, Math.min(4.5, Math.min(cols, rows) * 0.55));
    const lines = [["amount", "low", "bar", "high"], ["wet", "low", "bar", "high"], ["wet", "low", "high"], ["low", "high"], ...(larger ? [["high"]] : [])];
    /** Now with what there's to say about it, the hours if there's a place for them, and every day. */
    const everything = (points, { told, icons }) => lines.slice(0, 3).flatMap((keys) => {
      const list = () => dayList(w, w.days.slice(0, known + 1), read, keys);
      const hours = (n) => (n ? spot(w, n, read, { icons }) : null);
      const lead = (columns) => make("div", "lead", hero(w, read), words(false), columns ? facts(columns) : null);
      const halves = [() => pair(board(lead(0), told && facts(2), told && sentence(), hours(points.half)), rule(), list())];
      const stacked = told ? [1, 2].map((columns) => () => board(lead(columns), sentence(), hours(points.full), points.full ? rule() : null, list())).concat(() => board(lead(0), facts(2), sentence(), hours(points.full), points.full ? rule() : null, list())) : [() => board(lead(0), hours(points.full), points.full ? rule() : null, list())];
      // Lines under each other need some air, and a wide tile that's too low for that has room for two halves.
      return [points.full === undefined || (cols / rows >= 1.3 && down_ < 33) ? [] : stacked, points.half === undefined || cols / rows < 1.3 ? [] : halves].filter((ways) => ways.length).map((ways) => ({ least: em, ways: ways.map((make) => way(big, make)) }));
    });
    const points = w.hours.length >= 13 && rows >= 6 ? { half: fitting([13, 9, 7], across_ * 0.52, SLOT)[0], full: fitting([13, 9, 7], across_, SLOT)[0] } : {};
    const all = withNow && down_ >= (known + 1) * 1.3 ? [
      ...[{ told: true, icons: true }, { told: false, icons: true }, { told: false }].flatMap((options) => everything(points, options)),
      ...[{ told: true }, { told: false }].flatMap((options) => everything(options.told ? { half: 0 } : { half: 0, full: 0 }, options)),
    ] : [];
    const count = Math.min(known, Math.max(1, Math.floor(down_ / 1.3)));
    const some = (n, keys) => {
      const list = () => dayList(w, w.days.slice(from, from + n), read, keys);
      const lead = () => make("div", "lead", hero(w, read), words(true));
      const ways = withNow ? [() => board(lead(), list()), () => pair(down(hero(w, read, true), words(true)), list()), () => board(down(hero(w, read), words(true)), list())] : [() => board(list())];
      return { least: em, ways: (cols / rows >= 1.3 && withNow ? [ways[1], ways[0]] : ways).map((make) => way(3, make)) };
    };
    // Rather one or two days fewer than none of their chances of rain.
    const rainy = w.days.slice(from, from + count).some(chanceOf) ? downTo(count, Math.min(count, 5)).flatMap((n) => lines.slice(0, 3).map((keys) => some(n, keys))) : [];
    return [...all, ...rainy, ...downTo(count, Math.min(count, larger ? 1 : 2)).flatMap((n) => lines.map((keys) => some(n, keys)))];
  };
  settle(box, choicesFor, cell * 0.42, letters, 5);
}

function compact(box, w, { cols, rows, cell }, name, read, letters) {
  const about = outlook(w, Date.now(), 10);
  if (!about) return void say(box, { cols, rows, cell }, letters, "cloud", "The forecast is out of date");
  const { old, high, low, chance, next } = about;
  const strong = (t) => make("b", "", read.temp(t));
  const line = (icon, ...words) => words[0] && make("div", "row", glyph(icon), make("span", "", ...words));
  const falls = chance == null ? read.amount(about) : `${Math.round(chance)}%`;
  const temp = read.temp(w.now.temp);
  // Someone who wants larger letters gets fewer lines: `brief` is how many can go. With `flat`, the picture beside the temperature, it's lower still.
  const today = (more, brief = 0, flat) => make("div", "halves",
    make("div", `sky${flat ? " flat" : ""}`, glyph(w.now.icon), make("div", `show${temp.length > 3 ? " long" : ""}`, temp)),
    make("div", "lines",
      high === null ? make("div", "ends", "L", strong(low), "tonight") : make("div", "ends", "H", strong(high), "L", strong(low)),
      // What it was like hours ago isn't what it's like now, so say how old it is in place of it.
      ...(old ? [make("div", "", "Last update"), make("div", "", madeAt(w))]
        : [brief < 2 && line("thermometer", `Feels ${read.temp(w.now.feels)}`), brief < 1 && line("wind", wind(w.now, read))]),
      falls && line(isSnowy(about, w.now.temp) ? "flake" : "drop", falls), more && !old && line(sunIcon(w), sunOf(w))));
  const lined = (n, wet) => {
    const box = make("div", "next", ...next.slice(0, n).flatMap((d) => [make("span", "name", weekday(d.date)), glyph(d.icon), strong(d.high), make("small", "", read.temp(d.low)), ...(wet ? [make("span", "wet", chanceOf(d))] : [])]));
    if (wet) box.style.gridTemplateColumns = "repeat(5, auto)";
    return box;
  };
  const stood = (n) => strip(next.slice(0, n).map((d) => ({ name: weekday(d.date), icon: d.icon, lines: [strong(d.high), make("span", "dim", read.temp(d.low))] })));
  const beside = (days, more, ...brief) => () => across(today(more, ...brief), make("div", "rule"), days());
  const under = (n) => () => down(today(), stood(n));

  // The same size of text from day to day; only numbers that are really wide make it smaller.
  const most = cell * 0.28 * Math.max(1, Math.min(cols / 6, rows / 2)), em = close(cell);
  const few = Math.min(3, next.length);
  const shorter = (scale, way) => (scale > 1 ? [[1], [1, true], [2, true]].map(way) : []);
  /** Today, the hours and the days: in a row, in two rows beside today, or under each other. What tells the most goes first, with the chance of rain if it fits. */
  const everything = (scale) => {
    const low = rows < 3, wide = (box.clientWidth * 0.9) / (lowest(box, em, low) * Math.min(scale, 1)), left = Math.min(12, upcoming(w).length);
    const large = !low && wide - 17 >= next.length * COLUMN ? 1.3 : 1, beside = wide - 12.5 * large - 1;
    const row = (count, room) => fitting(downTo(count, 3), room, COLUMN)[0] ?? 0;
    const first = (more) => {
      const el = today(more);
      el.style.fontSize = `${large}em`;
      return el;
    };
    return [true, false].flatMap((wet) => {
      const choices = [];
      // The hours are extra: not in place of the first days.
      const add = (hours, days, ...ways) => days >= (hours ? Math.min(5, next.length) : 1) && choices.push({ tells: hours + days, least: em, ways: ways.map((make) => upTo(cell * 0.3, make)) });
      const hoursOf = (n) => hourStrip(w, n, read), daysOf = (n) => dayStrip(next.slice(0, n), read, { wet });
      const d = row(next.length, beside), all = row(next.length, wide), week = Math.min(7, next.length), h = row(left, beside), h2 = row(left, wide), h3 = row(left, beside - week * COLUMN - 2);
      if (low) {
        if (h3 && d >= week) add(h3, week, () => pair(first(), rule(), hoursOf(h3), rule(), daysOf(week)));
      } else {
        if (h) add(h, d, () => pair(first(true), rule(), make("div", "lot", hoursOf(h), rule(), daysOf(d))));
        if (h) add(h, all, () => board(pair(today(true), rule(), hoursOf(h)), rule(), daysOf(all)));
        if (h2) add(h2, all, () => board(today(true), rule(), hoursOf(h2), rule(), daysOf(all)));
        add(0, all, () => board(today(true), rule(), daysOf(all)), () => board(today(), rule(), daysOf(all)));
      }
      // What's said about today isn't always as wide as it can be, so one more day is worth a try.
      if (low || d >= 5) for (const n of [Math.max(3, d + 1), d].filter((n) => n <= next.length)) add(0, n, () => pair(first(!low), rule(), daysOf(n)));
      return choices.sort((a, b) => b.tells - a.tells);
    });
  };
  settle(box, (scale) => [
    ...everything(scale),
    ...(rows >= 3 ? downTo(Math.min(rows >= 4 ? 7 : 5, next.length), 3).flatMap((n) => [[true, true], [true, false], [false, false]].map(([more, wet]) => ({ least: em, ways: [beside(() => lined(n, wet), more)] }))) : []),
    ...downTo(next.length, 4).map((n) => ({ least: em, ways: [beside(() => stood(n)), under(n)] })),
    ...downTo(few, scale > 1 ? 1 : Math.max(few, 1)).map((n) => ({ least: cell * 0.21, ways: cols / rows < 1.8 ? [under(n)] : [beside(() => lined(n)), under(n), ...shorter(scale, (brief) => beside(() => lined(n), false, ...brief))] })),
    { ways: [() => today(), ...shorter(scale, (brief) => () => today(false, ...brief))] },
  ].map(({ least, ways }) => ({ least, ways: ways.map((way) => () => {
    const inner = way();
    inner.classList.add("compact");
    inner.classList.toggle("old", old);
    inner.classList.toggle("larger", scale > 1);
    return inner;
  }) })), most, letters);
}

/**
 * The next 24 hours: temperature as a line with its numbers above, what it feels like as a dashed line, and the chance
 * of rain or snow as bars. `f` is the size of the text in pixels. `icons` adds the sky, above the hours.
 */
function chart(w, width, height, f, read, { feels = false, icons = false, each = 3.1 } = {}) {
  const step = stepIn(width, f, each);
  const at = w.hours.filter((_, i) => i % step === 0);
  const slot = width / at.length;
  const x = (i) => slot * (i + 0.5);
  const all = at.flatMap((h) => (feels ? [h.temp, h.feels] : [h.temp]));
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const hoursY = height - f * 0.3;
  const barsBottom = hoursY - f * (icons ? 3 : 1.25);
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
    ${at.map((h, i) => text(i, above(i), read.temp(h.temp)) + text(i, hoursY, shortHour(h.time), "quiet", f * 0.9)).join("")}
    ${icons ? at.map((h, i) => `<svg class="mini" x="${(x(i) - f * 0.8).toFixed(1)}" y="${(barsBottom + f * 0.2).toFixed(1)}" width="${f * 1.6}" height="${f * 1.6}" viewBox="0 0 24 24">${PATHS[h.icon] ?? PATHS.cloud}</svg>`).join("") : ""}
  </svg>`;
  return box.content.firstChild;
}

/** Every how many hours, so that `count` of them say something about the day ahead and not only the next hour or two. */
export const hoursApart = (count, known = 24) => Math.max(1, Math.min(3, Math.floor(known / count)));

/** The lowest chart in which nothing touches, in lines of its text. */
const LOWEST = 5.9;

/** A chart, or where that would be too small or too narrow to read, the hours themselves with a picture each. */
function hours(box, w, shape, name, read, letters) {
  const { cols, rows, cell } = shape;
  if (!w.hours.length) return void say(box, shape, letters, "cloud", "No hours in this forecast");
  if (cols < 6 || rows < 3 || rows > cols * 1.2 || w.hours.length < 13) return void hourly(box, w, shape, name, read, letters);
  const words = cell * (cols < 8 ? 0.28 : rows >= 5 ? 0.38 : 0.34); // the size of the text above it, in pixels
  let usual = 0; // and in it
  /** Draws it with letters `n` times as large as usual, if that fits. */
  const draw = (n) => {
    letters.bar(n);
    const room = rows / Math.min(n, 1);
    const area = make("div", "chart");
    const top = make("div", "row", hero(w, read), make("span", "place", name), make("span", "", w.now.condition), highLow(w.days[0], read));
    const count = fitting(downTo(Math.min(10, w.days.length - 1), 4), (box.clientWidth * 0.95) / (close(cell) * n), COLUMN)[0];
    const next = room >= 8 && count && make("div", "after", rule(), dayStrip(w.days.slice(1, count + 1), read, { bar: room >= 10 }));
    if (next) next.style.fontSize = `${close(cell) * 1.1 * n}px`;
    const more = [room >= 5 && !letters.next && make("div", "summary", summarize(w, read)), room >= 6 && chartKey()].filter(Boolean);
    const tile = make("div", "chart-tile", make("div", "head", top, ...more), area, next);
    tile.style.fontSize = `${words * n}px`;
    box.replaceChildren(tile);
    while (top.scrollWidth > top.clientWidth && top.children.length > 2) top.lastChild.remove();
    // An hour in two wherever those can be read, or else one in three or four, and then as large as leaves room for them.
    const width = area.clientWidth, points = [13, 9, 7].find((p) => width / (p * SLOT) >= close(cell)) ?? 7;
    const wanted = usual * n || Math.min(cell * (rows >= 6 ? 0.42 : rows > 3 ? 0.36 : 0.32), Math.max(close(cell), width / (points * SLOT * 1.1)));
    // A long warning or a lot to say about the coming hours leaves less for the chart. The days go first.
    const tight = () => area.clientHeight < wanted * (LOWEST + 1.8);
    if (next && tight()) next.remove();
    while (more.length && tight()) more.shift().remove();
    let f = Math.min(wanted, area.clientHeight / LOWEST);
    if (!usual && tight()) f = Math.min(f, Math.max(close(cell), area.clientHeight / (LOWEST + 1.8))); // a little smaller leaves room for the sky
    if (usual ? n > 1 && (f < wanted || top.scrollWidth > top.clientWidth || width < f * SLOT * 5) : f < close(cell)) return false;
    usual ||= f;
    area.append(chart(w, width, area.clientHeight, f, read, { feels: room >= 6 && more.length > 0, icons: area.clientHeight >= f * (LOWEST + 1.79), each: SLOT }));
    return true;
  };
  const low = { cols, rows: 2, cell };
  if (!draw(1)) return void hourly(box, w, low, name, read, letters);
  if (letters.scale === 1) return;
  const times = timesAsLarge(letters.scale, (n) => (draw(n) ? 0 : -1), usual, onPhone());
  // The hours themselves can be larger, but only much larger letters are worth the chart.
  if (times >= 1 && times < letters.scale * 0.85 && hourly(box, w, low, name, read, letters, { size: Math.max(usual, words), hero: 3 }) > times) return;
  draw(times);
}

function hourly(box, w, { cols, rows, cell }, name, read, letters, usual) {
  const wide = rows < 3, withNow = wide ? cols >= 10 : rows >= 5, em = close(cell), all = w.hours;
  const [low, high] = [Math.min(...all.map((h) => h.temp)), Math.max(...all.map((h) => h.temp))];
  // Where its temperature is between the coldest and the warmest hour: the chart, on its side.
  const dot = (h) => {
    const range = make("div", "range dot");
    range.style.left = `calc((100% - .7em) * ${(h.temp - low) / Math.max(1, high - low)})`;
    return make("div", "track", range);
  };
  const some = (n) => all.filter((_, i) => i % hoursApart(n, all.length) === 0).slice(0, n);
  const items = (n, { wet, bar }) => some(n).map((h, i) => ({
    name: i ? (wide ? shortHour : hourOf)(h.time) : "Now", icon: h.icon,
    lines: wide ? [make("b", "", read.temp(h.temp)), wet && make("span", "wet less", chanceOf(h) || "\u00a0")] : [wet && make("span", "wet less", chanceOf(h) || "\u00a0"), bar && dot(h), make("b", "", read.temp(h.temp))].filter(Boolean),
  }));
  const rowsOf = (n, options) => {
    const box = list(items(n, options));
    box.classList.add("close");
    return box;
  };
  const lead = () => make("div", "lead", hero(w, read), make("div", "words", make("span", "place", name), make("span", "", w.now.condition), highLow(w.days[0], read)));
  const sentence = () => make("div", "summary", summarize(w, read));
  return settle(box, (scale) => {
    const size = em * Math.min(scale, 1), room = wide ? (box.clientWidth * 0.9) / size / COLUMN - (withNow ? 5 : 0) : (box.clientHeight * 0.88) / size / 1.3;
    // Every hour of the next day, or else no more than one in two: then it's still about the whole day.
    const fit = fitting([24, ...downTo(12, scale > 1 ? 2 : 3)].filter((n) => n <= all.length), room, 1, true);
    const way = (make) => upTo(cell * (withNow && !wide ? 0.3 : 0.42), make);
    const choice = (...ways) => ({ least: em, ways: ways.map(way) });
    const put = (n, kind) => {
      if (wide) return [choice(() => (withNow ? pair(lead(), even(items(n, kind))) : board(even(items(n, kind)))))];
      if (!withNow) return [choice(() => board(rowsOf(n, kind)))];
      const told = rows >= 8 && n > 5 && !letters.next && choice(() => board(lead(), sentence(), rowsOf(n, kind)));
      return [told, choice(() => board(lead(), rowsOf(n, kind)), () => board(down(hero(w, read)), rowsOf(n, kind)))].filter(Boolean);
    };
    const counts = fit.length ? fit : [Math.min(3, all.length)], wet = (n) => some(n).some(chanceOf);
    // Under each other, rather a few hours fewer than none of their chances of rain.
    const rainy = wide ? [] : counts.filter((n) => n >= Math.min(4, counts[0]) && wet(n)).flatMap((n) => [{ wet: true, bar: true }, { wet: true }].flatMap((kind) => put(n, kind)));
    return [...rainy, ...counts.flatMap((n) => [wet(n) && { wet: true }, !wide && { bar: true }, {}].filter(Boolean).flatMap((kind) => put(n, kind)))];
  }, cell * 0.42, letters, 5, usual);
}

/** How hard it falls, in mm of water an hour, for the lines in the chart of the next hour. */
const HARD = [["Light", 2.5], ["Medium", 10], ["Heavy", 50]];

/**
 * The next hour, from now on: how hard it falls, minute by minute. Each third is one step harder, so a drizzle can be seen next to a downpour.
 * `f` is the size of the text in pixels.
 */
function hourChart(w, width, height, f, label, now = Date.now()) {
  const { from, to, spells, rates } = w.soon, [left, bottom, top] = [f * 4.2, height - f * 1.5, f * 0.2];
  const x = (t) => left + ((t - now) / (to - now)) * (width - left);
  const y = (rate) => {
    const i = HARD.findIndex(([, most]) => rate <= most), step = i < 0 ? HARD.length - 1 : i, low = step ? HARD[step - 1][1] : 0;
    return bottom - ((step + Math.min(1, (rate - low) / (HARD[step][1] - low))) / HARD.length) * (bottom - top);
  };
  const points = rates.map((rate, i) => [from + i * MINUTE, rate]).filter(([t]) => t >= now - MINUTE).map(([t, rate]) => `${Math.max(left, x(t)).toFixed(1)},${y(rate).toFixed(1)}`);
  const text = (tx, ty, words, anchor) => `<text class="quiet" x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" font-size="${(f * 0.85).toFixed(1)}" style="text-anchor:${anchor}">${words}</text>`;
  // The place's own clock, at every quarter of an hour, or at every half where those would touch.
  const local = Date.parse(`${spells[0].begins}:00Z`) - spells[0].from, quarter = 15 * MINUTE, ticks = [];
  const step = (quarter / (to - now)) * (width - left) < f * 4 ? quarter * 2 : quarter;
  for (let t = Math.ceil((now + local) / step) * step - local; t <= to; t += step) if (x(t) > left + f * 3.6 && x(t) < width - f * 1.6) ticks.push([x(t), clockOf(new Date(t + local).toISOString().slice(0, 16))]);
  const box = document.createElement("template");
  box.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
    ${HARD.map(([name, most], i) => `<line x1="${left}" x2="${width}" y1="${y(most).toFixed(1)}" y2="${y(most).toFixed(1)}" stroke="var(--line)" stroke-width="1"/>${text(0, bottom - ((i + 0.5) / HARD.length) * (bottom - top) + f * 0.3, name, "start")}`).join("")}
    <polygon points="${left},${bottom} ${points.join(" ")} ${width},${bottom}" fill="var(--accent)"/>
    <line x1="${left}" x2="${width}" y1="${bottom}" y2="${bottom}" stroke="var(--dim)" stroke-width="1"/>
    ${text(left, height - f * 0.3, "Now", "start")}${ticks.map(([tx, words]) => text(tx, height - f * 0.3, words, "middle")).join("")}
  </svg>`;
  box.content.firstChild.setAttribute("aria-label", `Next hour. ${label}`);
  return box.content.firstChild;
}

const chartKey = () => make("div", "key", make("span", "", make("i"), "Temperature"), make("span", "", make("i", "feels"), "Feels like"), make("span", "", make("i", "wet"), "Chance of rain or snow"));

/** How large a page's letters are, in pixels: the same as in the tiles, and bigger on a small touch screen. And how many of them fit `across`, which is `narrow` on a phone. */
function pageSize({ cols, cell }) {
  const size = matchMedia("(pointer: coarse)").matches ? Math.max(cell * 0.3, 15) : cell * 0.3, across = (cols * cell) / size;
  return { size, across, narrow: across < 24 };
}

function page(el, w, frame, name, read, opened) {
  const { cols, rows, cell } = frame;
  const { size, across, narrow } = pageSize(frame);
  const wide = cols > rows && !narrow, half = !wide && across > 32;
  const today = w.days[0];
  const snowy = isSnowy(today, w.now.temp);
  const fact = (icon, value, words) => make("div", "", glyph(icon), make("div", "", value, make("small", "", words)));

  const back = make("button", "back", glyph("back"), "Back");
  back.onclick = () => frame.close();
  const main = make("div", "hero", glyph(w.now.icon), make("div", "", make("div", "temp show", read.temp(w.now.temp)), make("div", "words", `${w.now.condition}, feels like ${read.temp(w.now.feels)}`), make("div", "dim", `High ${read.temp(today.high)}, low ${read.temp(today.low)}`)));
  const alerts = w.alerts.map((a) => {
    const ends = a.ends && new Date(a.ends).toLocaleString([], { weekday: "short", hour: "numeric" });
    const box = make("details", `alert ${a.colour}`, make("summary", "", glyph("alert"), make("div", "", make("b", "", a.title), ends ? ` until ${ends}` : ""), glyph("more")), make("p", "", a.text));
    box.open = opened.has(a.title);
    box.ontoggle = () => (box.open ? opened.add(a.title) : opened.delete(a.title));
    return box;
  });
  const facts = make("div", "facts",
    w.now.wind != null ? fact("wind", read.speed(w.now.wind), w.now.gust >= w.now.wind + 10 ? `${w.now.from ? `${w.now.from}, gusts` : "Gusts"} ${read.speed(w.now.gust)}` : w.now.from ? `Wind from ${w.now.from}` : "Wind") : null,
    fact(snowy ? "flake" : "drop", read.amount(today) || (today.chance >= 10 ? `${Math.round(today.chance)}%` : "None"), snowy ? "Snow today" : "Rain today"),
    w.now.humidity != null ? fact("drop", `${Math.round(w.now.humidity)}%`, "Humidity") : null,
    today.uv >= 1 ? fact("uv", String(Math.round(today.uv)), "UV index") : null,
    w.air !== null ? fact("leaf", String(Math.round(w.air)), `Air: ${airWords(w.air).toLowerCase()}`) : null,
    coming(w, read).some((c) => c.kind === "smoke") ? fact("fog", `${w.smoke} \u00b5g/m\u00b3`, "Heavy smoke") : null,
    today.sunrise && today.sunset ? fact("sunrise", clockOf(today.sunrise), `Sunset ${clockOf(today.sunset)}`) : null);

  const area = make("div", "chart");
  const next = w.hours.length > 1 && make("section", "", make("h2", "", "Next 24 hours"),
    chartKey(), area);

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
    return make("div", i > 7 ? "rough" : "", day, glyph(d.icon), make("span", "wet", [d.chance >= 20 ? `${Math.round(d.chance)}%` : "", amount].filter(Boolean).join(", ")), make("span", "num dim", read.temp(d.low)), track, make("span", "num", read.temp(d.high)), d.ice ? make("span", "ice", `Freezing rain, about ${read.ice(d.ice)}`) : null);
  })));

  const old = isOld(w);
  const notice = (old || w.notice) && make("p", "notice", [old && `This forecast is from ${madeAt(w)}.`, w.notice].filter(Boolean).join(" "));
  const updated = w.at && !old ? `Updated ${new Date(w.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. ` : "";
  const top = make("div", "top", back, make("h1", "show", name));
  const foot = make("div", "foot", `${updated}${w.alertsChecked ? "" : "Couldn't check for alerts just now. "}Days past a week are a rough guide. Forecast from ${w.by === "own" ? "Pirate Weather" : "Open-Meteo.com"}, alerts from Environment and Climate Change Canada.`);
  // What's coming has its words kept right as time goes by. When something else is coming, the page is drawn again.
  const lines = coming(w, read).filter((c) => c.kind !== "smoke").map((c) => {
    const words = make("span", "", c.forms[0]), falling = isNext(c) && make("div", "chart");
    const line = make("div", "coming", glyph(c.icon), make("div", "", words, c.kind === "lightning" && make("small", "", "Seen from satellites. They can be late or miss some, so go by the sky and official warnings.")));
    return { ...c, words, falling, el: falling ? make("section", "", make("h2", "", "Next hour"), line, falling) : line };
  });
  const sentence = summarize(w, read);
  const first = [notice, make("div", "main", main, facts), ...alerts, ...lines.map((l) => l.el), sentence && make("p", "summary", sentence), next].filter(Boolean);
  const box = make("div", `page${wide ? " wide" : half ? " half" : narrow ? " narrow" : ""}`, top, ...(wide ? [make("div", "col", ...first), make("div", "col", week)] : [...first, week]), foot);
  box.style.fontSize = `${size}px`;
  el.append(box);
  facts.style.gridTemplateColumns = `repeat(${Math.max(2, Math.min(3, Math.floor(facts.clientWidth / (size * 9))))}, minmax(0, 1fr))`;
  // The chart takes what room is left, so the page fills the screen.
  const spare = Math.min(3 * cell, Math.max(0, (rows - 0.2) * cell - box.offsetHeight - size * 8));
  if (next) area.append(chart(w, area.clientWidth, size * 8 + (wide ? 0 : spare), size * 0.95, read, { feels: true }));
  const drawHour = () => { for (const l of lines) if (l.falling) l.falling.replaceChildren(hourChart(w, l.falling.clientWidth, size * 5.5, size * 0.95, l.words.textContent)); };
  drawHour();
  return () => {
    const again = coming(w, read).filter((c) => c.kind !== "smoke");
    if (again.map((c) => c.kind).join() !== lines.map((c) => c.kind).join()) return false;
    const changed = lines.filter((l, i) => l.words.textContent !== again[i].forms[0]);
    lines.forEach((l, i) => { if (changed.includes(l)) l.words.textContent = again[i].forms[0]; });
    if (changed.length) drawHour();
    return true;
  };
}

function note(el, icon, ...words) {
  const box = make("div", "note", glyph(icon), ...words.map((t, i) => make("div", i ? "dim" : "", t)));
  el.append(box);
  return box;
}

/** A few words that fill a tile, with their lines as long as suits it. */
function say(box, { cols, rows, cell }, letters, icon, ...words) {
  const said = (wide) => {
    const lines = make("div", "said", ...words.filter(Boolean).map((t, i) => make("div", i ? "summary" : "summary first", t)));
    lines.style.maxWidth = `${wide}em`;
    return lines;
  };
  const picture = () => make("div", "hero", glyph(icon));
  // Short lines next to the picture leave room for a large one, and long ones do under it.
  const beside = [9, 13, 18, 26, 6].map((wide) => () => across(picture(), said(wide))), under = [26, 18, 13, 9, 6].map((wide) => () => down(picture(), said(wide)));
  const plain = [26, 18, 13, 9, 6].map((wide) => () => down(said(wide)));
  settle(box, (scale) => [{ ways: cols / rows >= 2.4 ? [...beside, ...under] : [...under, ...beside] }, ...(scale > 1 ? [{ ways: plain }] : [])], cell * Math.max(0.42, Math.min(cols, rows * 1.5) * 0.06), letters, 8);
}

export function mount(el, frame) {
  const { settings, view } = frame;
  const scale = frame.text ?? 1; // a frame from before this doesn't have it
  const full = view === "page";
  const place = settings.place;
  const read = reader(settings.units);
  const name = settings.name.trim() || (place ? place.label.split(",")[0] : "Your town");
  const opened = new Set();
  let data = place ? null : frame.example ? example() : null;
  let error = null;
  let retry;
  let gone = false;
  let still; // keeps what's about to happen right, and says no when it's something else by now

  /** What's wrong, and what to do about it, each on its own. */
  const problem = () => (error ?? "Getting the weather…").split(/(?<=\.) /).map((t) => t.replace(/\.$/, ""));

  const draw = () => {
    if (gone) return;
    const root = make("div");
    root.style.height = full ? "auto" : "100%";
    el.replaceChildren(make("style", "", css), root);
    still = undefined;
    if (full) {
      if (data) return void (still = page(root, data, frame, name, read, opened));
      const { size, narrow } = pageSize(frame), box = make("div", narrow ? "page narrow" : "page");
      box.style.fontSize = `${size}px`;
      const back = make("button", "back", glyph("back"), "Back");
      back.onclick = () => frame.close();
      box.append(make("div", "top", back, make("h1", "show", place ? name : "Weather")));
      root.append(box);
      return void (place ? note(box, "cloud", ...problem()) : note(box, "cloud-sun", "No place yet", "In Settings, press the weather while arranging to choose one."));
    }
    const tile = make("button", "tile");
    tile.type = "button";
    tile.classList.toggle("smaller", scale < 1);
    tile.onclick = () => frame.openFull();
    const room = make("div", "room");
    tile.append(room);
    root.append(tile);
    if (data) {
      const first = data.alerts.length ? undefined : coming(data, read)[0];
      tile.setAttribute("aria-label", `${name}: ${read.temp(data.now.temp)}, ${data.now.condition}${data.alerts.length ? `, ${data.alerts[0].title}` : first ? `, ${first.forms[0]}` : ""}. Open the forecast`);
      if (view !== "compact" && isOld(data)) since(tile, data, frame, scale); // compact says so itself
      const line = first && soonLine(tile, first, frame, scale);
      still = () => {
        const again = data.alerts.length ? undefined : coming(data, read)[0];
        return line ? line(again) : !again;
      };
      const bar = warn(tile, data, frame);
      return { now, days, hours, compact }[view](room, data, frame, name, read, { scale, bar, next: !!first && isNext(first) });
    }
    const letters = { scale, bar: () => {} };
    if (place) say(room, frame, letters, "cloud", ...problem());
    else say(room, frame, letters, "cloud-sun", "Choose a place", frame.cols * frame.rows > 6 ? "Press this tile while arranging" : "");
  };

  const load = async () => {
    clearTimeout(retry);
    try {
      // The rest is only for assistants, so they know the places on the wall by the same names. Examples aren't on it.
      const more = frame.example ? {} : { label: place.label, name: settings.name.trim(), units: settings.units };
      data = whole(await frame.call(`forecast?${new URLSearchParams({ place: place.value, ...more })}`));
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

  const minutes = setInterval(() => { if (still && !still()) draw(); }, 15_000);

  return () => {
    gone = true;
    clearTimeout(retry);
    clearInterval(minutes);
    clearInterval(clock);
  };
}
