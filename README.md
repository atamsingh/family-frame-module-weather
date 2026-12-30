# Weather

The weather for [Family Frame](https://github.com/atamsingh/family-frame): now, the coming hours, the days ahead, or a
bit of each in a compact tile.
Tap it for the full forecast. Made for Canada first, with Environment Canada's alerts.

## Install

In your frame, open Settings and paste this under Modules:

```
atamsingh/family-frame-module-weather
```

You get the newest version, pinned: it won't change until you choose to. Then press Arrange the wall, press the weather,
and choose a place.

## Views

![Every view at every size](docs/views.png)

| View | Smallest | Largest | What it shows |
|---|---|---|---|
| Now | 2x2 | 12x8 | The temperature, and with more room the conditions, high and low, what it feels like, rain or snow, wind, the sun, air, UV and a sentence about the coming hours |
| Days | 3x2 | 12x12 | Three to ten days: next to each other in a low, wide tile, otherwise below each other. Now goes with them when there's room |
| Hours | 3x2 | 12x8 | A chart of the next 24 hours, or in a small or narrow tile the coming hours by themselves |
| Compact | 4x2 | 12x4 | The most in a low, wide tile: high and low, what it feels like, wind and gusts, the chance of rain or snow, and up to seven days |
| Page | Full page | | Everything, opened by tapping any of the others |

Drag a tile's corner to any size from the smallest to the largest. Letters get larger first, and then there's more to see. On
a frame from before that, you choose from a list of sizes. A tile's Text size makes them smaller, with more to see, or larger, with less.

An official warning is always there: written out in its own colour along the bottom of the tile. Only where the words would
take more than half of the tile, as in the smallest one on a phone, is it just a sign. Tap it to read it all.

The smallest tiles, and Compact, have no place name, but the full page does. From 6 in the evening until midnight, Compact
shows tonight's low in place of the day's high and low. When there has been no new forecast for two hours, what it was like
then turns quiet, and it says when that was. On a grid of 24, choose 12x4: that's as big there as 6x2 is on a grid of 12.

The full page adds what it feels like, wind, humidity, UV, air quality, sunrise and sunset, the full text of alerts, and
up to 16 days. It shows the place you tapped. Go back with the Back button or the wall's icon; it also goes back by
itself after two minutes without a touch.

![The full page, by day and at night](docs/page.png)

## Settings

Each one on the wall has its own, so you can have home and the cottage side by side.

| Setting | What it takes |
|---|---|
| Place | A city, or a postal code. The first half is enough: `M5V` |
| Name | Shown in place of the city, like Home |
| Units | °C, km/h and mm, or °F, mph and inches |

Cities everywhere work. Postal codes work for Canada, and as a bonus for the US and India.

## Ask an assistant

You can also just ask Claude, or another assistant. Connect it first, in Settings, under Assistants. Then say things like:

- "Do we need umbrellas this afternoon?"
- "What will it be like at the cottage this weekend?"
- "How cold is it in London, England?"

When you don't name a place, it gives the weather for the places on your wall, under the names you gave them and in the
same units. It can only look.

## Alerts

For places in Canada, alerts come from Environment and Climate Change Canada for the exact spot, not the whole
province. Everything they list for it is shown until it has ended. If they can't be reached, the last ones stay, and the
full page says it couldn't check. Other countries have no alerts.

Don't rely on this alone for your safety.

## Where it comes from

| What | From |
|---|---|
| Forecast, air quality and city search | [Open-Meteo](https://open-meteo.com), free for non-commercial use (CC BY 4.0) |
| Alerts | [Environment and Climate Change Canada](https://api.weather.gc.ca) |
| Postal codes | [Zippopotam.us](https://zippopotam.us) |

None of them need a key. They're told the place to about a kilometre, and the postal code while you search.

`server.js` fetches again every 10 minutes for the places that are on a screen, and tells the screens. Forecasts aren't
saved: after a restart, the first screen to ask gets a new one. Only the places on your wall are, with their names and
units, so assistants also know them when no screen is on. That's in your own frame's database. It can take 20 minutes
until a new place is saved or an old one forgotten.

## Themes

Colours and fonts come from the frame's theme. Only the alerts keep their own yellow, orange and red.

![The same views in every theme](docs/themes.png)

## Change it

There's no build step: `views.js` draws, `server.js` fetches. `node --test` checks both without touching the internet.
To redo the pictures, run this in a copy of the Family Frame repo:

```bash
npm run pictures -- ../family-frame-module-weather
```

To release a version, change `version` in `module.json`, commit, and tag the commit with the same number, like
`v1.2.0`.
