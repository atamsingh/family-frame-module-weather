// Run with: node --test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { choose, example, fitting, hoursApart, outlook, reader, stepIn, summarize, sunOf, timesAsLarge, upcoming, whole } from "./views.js";

test("numbers in both kinds of units", () => {
  const [metric, us] = [reader("metric"), reader("us")];
  assert.deepEqual([metric.temp(-0.4), metric.temp(21.5), us.temp(0), us.temp(-40)], ["0°", "22°", "32°", "−40°"]);
  assert.deepEqual([metric.speed(41), us.speed(41)], ["41 km/h", "25 mph"]);
  assert.deepEqual([metric.speeds(18, 38), us.speeds(18, 38), metric.speeds(18, 18.4), metric.speeds(18, 12), metric.speeds(18, null), us.speeds(18, 18.6)], ["18\u201338 km/h", "11\u201324 mph", "18 km/h", "18 km/h", "18 km/h", "11\u201312 mph"]);
  assert.deepEqual([metric.amount({ snow: 4.2, rain: 3 }), us.amount({ snow: 4.2, rain: 0 }), metric.amount({ snow: 0, rain: 7.6 }), us.amount({ snow: 0, rain: 7.6 }), metric.amount({ snow: 0.4, rain: 0.9 })], ["4 cm", "2 in", "8 mm", "0.3 in", ""]);
});

test("the summary says when it starts, when it stops and how much, and agrees with the amounts", () => {
  const make = (now, chances, { temp = 5, icon = "rain", rain = 0, snow = 0 } = {}) => {
    const w = example(); // at 10:00
    Object.assign(w.now, now);
    w.hours = w.hours.map((h, i) => ({ ...h, temp, icon, chance: chances[i] ?? 0, rain, snow }));
    return summarize(w, reader("metric"));
  };
  const dry = { icon: "cloud", condition: "Cloudy" };
  const from = (hour, chance = 90) => Array.from({ length: 25 }, (_, i) => (i >= hour ? chance : 0));
  const snowy = { temp: -4, icon: "snow" };
  assert.equal(make(dry, []), "No rain or snow expected in the next 18 hours.");
  assert.equal(make(dry, [], { ...snowy, snow: 0.05 }), "A little snow is possible, about 1 cm.");
  assert.equal(make(dry, [0, 0, 0, 40]), "A 40% chance of rain around 1 PM.");
  assert.equal(make(dry, from(0)), "Rain likely any time now.");
  assert.equal(make(dry, from(2), { rain: 0.5 }), "Rain likely from noon, about 10 mm.");
  assert.equal(make(dry, from(14), snowy), "Snow likely from midnight.");
  assert.equal(make(dry, from(16), { ...snowy, snow: 0.2 }), "Snow likely from 2 AM tomorrow, about 4 cm.");
  assert.equal(make({ icon: "rain", condition: "Rain" }, [90, 90, 90, 10], { rain: 0.4 }), "Rain now, easing around 1 PM. About 8 mm still to come.");
  assert.equal(make({ ...dry, feels: -28, gust: 70 }, []), "No rain or snow expected in the next 18 hours. Very cold with the wind, so cover up. Strong gusts, up to 70 km/h.");
});

/** Made at 10:00, or at another hour of the same day, and looked at `later` hours after that. */
const HOUR = 60 * 60_000;
const lookAt = (later, { hour = 10, change = () => {} } = {}) => {
  const w = { ...example(), at: 1_000 * HOUR };
  const shift = (time) => new Date(Date.parse(`${time}:00Z`) + (hour - 10) * HOUR).toISOString().slice(0, 16);
  w.now.time = shift(w.now.time);
  w.hours = w.hours.map((h) => ({ ...h, time: shift(h.time) }));
  change(w);
  return outlook(w, w.at + later * HOUR);
};
const dates = (o) => o.next.map((d) => d.date.slice(8));

test("compact: today by day, and the three days after it", () => {
  const { next, ...today } = lookAt(0);
  assert.deepEqual(today, { old: false, high: 23, low: 9, chance: 10, snow: 0, rain: 0 });
  assert.deepEqual(next.map((d) => d.date), ["2027-05-15", "2027-05-16", "2027-05-17"]);
  assert.equal(outlook(example()).high, 23, "an example has no age");
  assert.equal(lookAt(-3).old, false, "a screen whose clock is behind");
  assert.equal(lookAt(0, { change: (w) => (w.days[0].chance = null) }).chance, null);
  assert.deepEqual(dates(lookAt(0, { change: (w) => (w.days.length = 2) })), ["15"]);
});

test("compact: in the evening it's about the night, not a high that has been", () => {
  const evening = (change) => lookAt(0, { hour: 18, change: (w) => {
    Object.assign(w.now, { temp: 8 });
    // 18:00 to 18:00. The night's coldest hour is 5:00; the next evening is colder, and wetter, than all of it.
    w.hours = w.hours.map((h, i) => ({ ...h, temp: i === 11 ? 3 : i > 20 ? -5 : 10, chance: i === 6 ? 40 : i > 20 ? 90 : 0, rain: i === 6 ? 2 : i > 20 ? 5 : 0, snow: 0 }));
    change?.(w);
  } });
  assert.deepEqual({ ...evening(), next: 0 }, { old: false, high: null, low: 3, chance: 40, snow: 0, rain: 2, next: 0 });
  assert.equal(evening((w) => (w.now.temp = 1)).low, 1, "never above what it is now");
  assert.equal(evening((w) => w.hours.forEach((h) => (h.chance = null))).chance, null);
  assert.equal(evening((w) => (w.hours = [])).high, 23, "without hours, the day is all there is");
  assert.equal(lookAt(0, { hour: 17 }).high, 23);
  assert.equal(lookAt(1.5, { hour: 17 }).high, null, "it goes by the time now");
});

test("compact: a forecast from yesterday doesn't call today tomorrow", () => {
  assert.equal(lookAt(1.9).old, false);
  const next = lookAt(23);
  assert.deepEqual([next.old, next.high, next.low, dates(next)], [true, 22, 10, ["16", "17", "18"]]);
  assert.deepEqual(dates(lookAt(24 * 9)), ["24"]);
  assert.deepEqual(dates(lookAt(24 * 10)), []);
  assert.equal(lookAt(24 * 11), null);
});

/** Ways are only names here, and `sizes` says how large the text of each would be. */
const chosen = (sizes, ...choices) => choose(choices.map(([least, ...ways]) => ({ least, ways })), (way) => sizes[way]).way;

test("what fits: the fullest that can still be read", () => {
  const sizes = { all: 18, some: 26, few: 40 };
  assert.equal(chosen(sizes, [24, "all"], [24, "some"], [0, "few"]), "some");
  assert.equal(chosen(sizes, [16, "all"], [16, "some"], [0, "few"]), "all");
  assert.equal(chosen(sizes, [50, "all"], [50, "some"], [0, "few"]), "few");
});

test("what fits: the first way, unless another makes the text a good deal larger", () => {
  assert.equal(chosen({ row: 30, column: 32 }, [20, "row", "column"]), "row");
  assert.equal(chosen({ row: 20, column: 32 }, [20, "row", "column"]), "column");
  assert.equal(chosen({ row: 30, column: 32, less: 60 }, [31, "row", "column"], [0, "less"]), "column", "one that's too small doesn't win by coming first");
});

test("what fits: nothing is left out when that doesn't make the text larger", () => {
  // As in a low tile with a warning in it, where the height decides and not how many days there are.
  assert.equal(chosen({ seven: 18, three: 18, one: 19 }, [25, "seven"], [25, "three"], [0, "one"]), "seven");
  assert.equal(chosen({ seven: 12, three: 18, one: 19 }, [25, "seven"], [25, "three"], [0, "one"]), "three");
});

test("what fits: hours are further apart when there are fewer", () => {
  assert.deepEqual([3, 5, 8, 9, 12, 24].map((n) => hoursApart(n)), [3, 3, 3, 2, 2, 1]);
  assert.equal(hoursApart(3, 4), 1, "with only a few hours known, all of them");
  assert.equal(hoursApart(12, 3), 1);
});

test("what fits: a number every two hours wherever there's room, and never fewer in a wider chart", () => {
  const points = (width, f) => 24 / stepIn(width, f) + 1;
  // Widths and letters as in tiles of 12, 8, 6 and 4 cells of 90 pixels.
  assert.deepEqual([[1040, 29], [690, 21], [500, 21], [320, 21]].map(([width, f]) => points(width, f)), [13, 13, 9, 5]);
  const all = Array.from({ length: 100 }, (_, i) => points(200 + i * 10, 21));
  assert.deepEqual(all, [...all].sort((a, b) => a - b));
  assert.equal(stepIn(1040, 29, 3.1), 3, "the full page leaves more room between them");
});

test("what fits: the most there's room for, and fewer only for larger letters", () => {
  assert.deepEqual(fitting([13, 9, 7], 33, 2.5), [13]);
  assert.deepEqual(fitting([13, 9, 7], 32, 2.5), [9]);
  assert.deepEqual(fitting([13, 9, 7], 17, 2.5), [], "then there's another way to show them");
  assert.deepEqual(fitting([13, 9, 7], 24, 2.5, true), [9, 7]);
  assert.deepEqual(fitting([10, 9, 8], 27, 2.7), [10], "exactly enough is enough");
});

test("the next hours are about what's still to come, also in an old forecast", () => {
  const w = { ...example(), at: 1_000 * HOUR }; // made at 10:00
  assert.equal(upcoming(w, w.at)[0].time, "2027-05-14T11:00");
  assert.equal(upcoming(w, w.at).length, 24);
  assert.equal(upcoming(w, w.at + 5 * HOUR)[0].time, "2027-05-14T16:00");
  assert.deepEqual(upcoming(w, w.at + 30 * HOUR), []);
});

test("text size: smaller is as small as asked, larger is as near to it as something fits", () => {
  /** How many times as large each could be, from the one that shows the most to the one that shows the least. */
  const among = (...most) => (n) => most.findIndex((m) => m >= n);
  const steps = Array.from({ length: 11 }, (_, i) => (60 + i * 10) / 100);
  assert.deepEqual(steps.map((s) => timesAsLarge(s, () => -1)), [0.6, 0.7, 0.8, 0.9, 1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual([1.1, 1.3, 1.6].map((s) => timesAsLarge(s, among(1, 1.25, 1.5))), [1.1, 1.25, 1.5]);
  assert.equal(timesAsLarge(1.6, among(1.5, 1.6)), 1.5, "a little smaller, with more in it");
  assert.equal(timesAsLarge(1.6, among(1, 1.05)), 1, "nothing goes for next to nothing");
  for (const most of [[1, 1.03, 1.3], [1.02, 1.18, 1.22, 1.6], [1.12], [1, 1.44, 1.52]]) {
    const sizes = steps.map((s) => timesAsLarge(s, among(...most)));
    assert.deepEqual(sizes, [...sizes].sort((a, b) => a - b), "never smaller when larger is asked");
  }
  assert.equal(timesAsLarge(0.6, () => 0, 20, 13), 0.65, "on a phone, no smaller than can be read");
  assert.equal(timesAsLarge(0.6, () => 0, 12, 13), 1);
});

test("the sun: whichever comes next", () => {
  const at = (hour, change = () => {}) => {
    const w = example(); // up at 5:52, down at 20:35
    w.now.time = `2027-05-14T${hour}`;
    change(w);
    return sunOf(w).split(" ")[0];
  };
  assert.deepEqual(["04:00", "05:52", "20:00", "20:35", "23:00"].map((hour) => at(hour)), ["Sunrise", "Sunset", "Sunset", "Sunrise", "Sunrise"]);
  assert.equal(at("23:00", (w) => (w.days.length = 1)), "Sunset");
});

test("compact: as many days as asked for", () => {
  const w = example();
  assert.equal(outlook(w, 0, 7).next.length, 7);
  w.days.length = 3;
  assert.equal(outlook(w, 0, 7).next.length, 2);
});

test("every tile can be all of its listed sizes and what's between its smallest and largest", async () => {
  const { views } = JSON.parse(await readFile(new URL("module.json", import.meta.url), "utf8"));
  const read = (size) => size.split("x").map(Number);
  for (const { id, sizes, min, max } of views.filter((v) => v.id !== "page")) {
    for (const size of sizes) assert.ok(read(size).every((n, i) => n >= read(min)[i] && n <= read(max)[i]), `${id} ${size}`);
  }
});

test("an old forecast is about today, not about the day it's from", () => {
  const w = { ...example(), at: Date.now() - 15 * HOUR }; // made at 10:00 on the 14th, so it's 1:00 on the 15th
  Object.assign(w.now, { icon: "rain", condition: "Rain", gust: 90 });
  w.days = w.days.slice(1);
  w.hours = w.hours.slice(15).map((h, i) => ({ ...h, chance: i > 2 ? 80 : 0, rain: 0 }));
  assert.equal(summarize(w, reader("metric")), "Rain likely from 4 AM.");
  assert.match(sunOf(w), /^Sunrise 5:52/);
});

test("what a service doesn't know breaks nothing", () => {
  const w = whole({ at: Date.now(), now: { time: "2027-05-14T10:00", icon: "sun", condition: "Sunny", temp: 3 }, days: [{ date: "2027-05-14", icon: "sun", low: 1, high: 5 }] });
  assert.deepEqual([w.now.feels, w.hours, w.alerts, w.air, sunOf(w)], [3, [], [], null, ""]);
  assert.equal(summarize(w, reader("metric")), "No rain or snow expected in the next 18 hours.");
});
