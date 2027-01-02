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
| Now | 2x2 | 12x12 | The temperature, and with more room the conditions, high and low, what it feels like, rain or snow, wind, the sun, air, UV and a sentence about the coming hours. Then the next hours, from about 4x4, and up to ten days, from about 12x6 |
| Days | 3x2 | 12x12 | Up to ten days after today: next to each other in a low, wide tile, otherwise below each other. Now goes with them when there's room, and from about 12x6 or 6x8 the next 24 hours and a line for today too |
| Hours | 3x2 | 12x12 | A chart of the next 24 hours, with a number every two hours where they fit. In a small or narrow tile the hours are below each other, and from about 12x8 the days come under the chart |
| Compact | 4x2 | 12x4 | The most in a low, wide tile: high and low, what it feels like, wind and gusts, the chance of rain or snow, the next hours, and up to ten days |
| Page | Full page | | Everything, opened by tapping any of the others |

Drag a tile's corner to any size from the smallest to the largest. A larger one tells more. Only when there's nothing more to tell do the
letters grow. On a frame from before that, you choose from a list of sizes. A tile's Text size makes them smaller, with more to see, or
larger, with less.

For the most in one tile, choose Days at 12x12: now, the next 24 hours and the days ahead.

An official warning is always there: written out in its own colour along the bottom of the tile. Only where the words would
take more than half of the tile, as in the smallest one on a phone, is it just a sign. Tap it to read it all.

The smallest tiles, and Compact, have no place name, but the full page does. From 6 in the evening until midnight, Compact
shows tonight's low in place of the day's high and low. When there has been no new forecast for two hours, what it was like
then turns quiet, and every tile says from when it is. On a grid of 24, choose 12x4: that's as big there as 6x2 is on a grid of 12.

The full page adds what it feels like, wind, humidity, UV, air quality, sunrise and sunset, the full text of alerts, and
up to 16 days. It shows the place you tapped. Go back with the Back button or the wall's icon. On a shared screen the frame
also goes back by itself when nobody touches it.

![The full page, by day and at night](docs/page.png)

The same on a phone:

![The full page on a phone, by day and at night](docs/phone.png)

## Settings

Each one on the wall has its own, so you can have home and the cottage side by side.

| Setting | What it takes |
|---|---|
| Place | A city, or a postal code. The first half is enough: `M5V` |
| Name | Shown in place of the city, like Home |
| Units | °C, km/h and mm, or °F, mph and inches |

Cities everywhere work. Postal codes work for Canada, and as a bonus for the US and India.

## A key of your own

You don't need one. But the free forecasts have a limit for each internet address, and in the cloud, such as on Render, your
frame shares its address with many other programs. [Open-Meteo says so itself](https://open-meteo.com/en/terms). When a tile says
**The forecast was refused**, a key helps, because its limit is yours alone. It also adds [a few things](#what-a-key-adds). It's from
[Pirate Weather](https://pirateweather.net) and free:

1. On [pirateweather.net](https://pirateweather.net), press **Get an API key** and make an account.
2. Under Weather Data, press **Subscribe** at the plan called **Free**, and copy your key. It can take 20 minutes until it works.
3. In your frame, open Settings, then Weather. Under **What it can use**, press **Add a key**. Press it again under
   **Other keys**, give it a name, paste your key and press **Save**.
4. You're back at Weather. Choose the key there.

| | |
|---|---|
| Its limit | 10,000 forecasts a month. One or two places get a new one every 10 minutes, three every 15, four every 20, and so on. 1,000 are kept for restarts and questions from assistants. When fewer are left than there should be, it's less often |
| What it knows | 8 days, not 16 |
| When it fails | Open-Meteo is asked, as without a key. If the key is wrong or used up, the full page says so |

The key is kept encrypted by your frame. Only `server.js` uses it, and only to ask Pirate Weather, over an encrypted connection. It
first sends the key in a header. If that's refused, it sends it in the address, which is what Pirate Weather's documentation
shows, and stays with what worked. The key never goes to a screen, an assistant or another service, and Weather writes neither the key
nor that address in the frame's log.

### What a key adds

A tile gets one line at most, and only when there's something to say. A warning for Canada comes before all of these, then they go in this order:

| Line | When |
|---|---|
| **Lightning within 10 km** | Satellites saw a strike within 15 km a short while ago |
| **Rain starts in 12 min**, or **Rain stops around 4:40 PM** | A radar, or a model that goes by 15 minutes, sees it coming within the hour. Also for snow, sleet and freezing rain. The full page then has a chart of the hour |
| **Heavy smoke outside** | 55.5 µg/m³ or more near the ground, which the [US air quality index](https://www.epa.gov/system/files/documents/2024-02/pm-naaqs-air-quality-index-fact-sheet.pdf) calls unhealthy for everyone |

Freezing rain is also in the days on the full page, and in the sentence about the coming hours.

No line doesn't mean there's nothing: not every place has a radar or a satellite above it. Satellites can be late too, and miss strikes. So
don't rely on this for your safety. When you hear thunder, go inside.

## Ask an assistant

You can also just ask Claude, or another assistant. Connect it first, in Settings, under Assistants. Then say things like:

- "Do we need umbrellas this afternoon?"
- "What will it be like at the cottage this weekend?"
- "How cold is it in London, England?"
- "When will the rain stop?"
- "Is there lightning near the cottage?"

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
| Forecast and air quality, with your key | [Pirate Weather](https://pirateweather.net) |
| Forecast and air quality otherwise, and city search | [Open-Meteo](https://open-meteo.com), free for non-commercial use (CC BY 4.0) |
| Alerts | [Environment and Climate Change Canada](https://api.weather.gc.ca) |
| Postal codes | [Zippopotam.us](https://zippopotam.us) |

They're told the place to about a kilometre, and what you type while you search. Nothing else about you.

`server.js` fetches again every 10 minutes for the places that are on a screen, or as often as the key allows, and tells the screens.
When a service refuses, it's asked again after 2 minutes, then 4, and so on up to an hour. The frame's log says which service
the forecast comes from, and what went wrong.

In your own frame's database are the places on your wall, with their names and units, so assistants also know them when no
screen is on. The last good forecast of each is there too, saved once an hour at most, and shown after a restart as long as it says
something about today. With a key, so is how many requests were made this month. It can take 20 minutes until a new place is saved, or an old one forgotten.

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

## Licence

[MIT](LICENSE).
