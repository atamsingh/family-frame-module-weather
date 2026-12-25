// Run with: node --test
import assert from "node:assert/strict";
import { test } from "node:test";
import { example, reader, summarize } from "./views.js";

test("numbers in both kinds of units", () => {
  const [metric, us] = [reader("metric"), reader("us")];
  assert.deepEqual([metric.temp(-0.4), metric.temp(21.5), us.temp(0), us.temp(-40)], ["0°", "22°", "32°", "−40°"]);
  assert.deepEqual([metric.speed(41), us.speed(41)], ["41 km/h", "25 mph"]);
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
