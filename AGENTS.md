# Finding builds with cli.js

`cli.js` turns a wish like "I want a lockdown who can shoot" into finished Practical Basketball builds. All five positions work, each with its own anomalies; pick with `--position` (default SG). Run `node cli.js --help` for every flag; module shapes and the JSON query are in `CONTRACT.md`.

## From a wish to a query

1. Look up what things do before choosing them: `node cli.js badges defense` (or a badge name, a stat id such as `pd`, or a word from the effect such as `screens`), `node cli.js takeovers`, `node cli.js stats physicals`.
2. Turn hard requirements into must-haves: `--badge`, `--takeover`, `--stat`, and body ranges. Every must-have badge is unlocked and equipped.
3. Turn preferences into group priorities from 0 to 3. The score adds up equipped badge points times priority. Name the stats the player will feel with `--prefer`, such as `--prefer rb=3` for a big man: it scores the stat itself, where `--stat` is a hard minimum.
4. Start with few must-haves and add more after seeing what is possible.

"A lockdown who can shoot":

```
node cli.js optimize --defense 3 --shooting 2 --badge locks:3 --badge corner-spot-up:3 --count 5
```

A build can equip badges worth only part of what it unlocks (half for guards and Small Forward, 60% for Power Forward, 70% for Center). Unlocked badges in unwanted groups still raise that budget, so odd-looking stats can be deliberate: results list them under `Raised only for badge budget`. When the player will never use one, hold it down with `--max`, such as `--max pa=25` for someone who never passes.

The score knows badges, must-haves and what `--prefer` names. It does not value height, wingspan, or any stat you did not name, so ask about those and set ranges, minimum stats or preferences. When several bodies do equally well, the one shown is one of many.

## What the score cannot see

- **Badges:** a tier is worth the same points whatever the badge does, but a badge only helps in its own situation. Corner Spot-Up is wasted on someone who never stands in the corner. Match effects to what the player does: make the two or three that matter most must-haves, set `--prefer <badge>=0` on ones they will never use, and `--prefer <badge>=3` on useful ones in a group you scored low (Hustler makes a player faster but sits in Defense). Explain a build by what its badges do, not by its points.
- **Loadout:** `equipped` is one way to spend the badge points, at 1, 3, 6, 10 and 15 for Bronze to Amethyst. The code ends with the equipped badges, but the game does not read it, so still give the player the badge list. Codes without that last part are older or were made without a loadout, and `evaluate` then only suggests one. `Unlocked but not equipped` lists the strong badges left out: tell the player about any that suit them. To trade badges, run `node cli.js swap <code> hustler:0`: it shows the points freed and what they buy, and prints the new code. Do not work out swaps by hand.
- **Player ratings:** `engine/ratings.js` holds what players say about a badge, and it scales that badge's group priority. When a player calls a badge good or bad, offer to add it, with only what they said as the reason. `--prefer` overrides a rating.
- **Takeovers:** a player uses one at a time, and the build only decides which are on offer. Recommend one by its effect. Resolve and Unleash are open to every build.
- **Physicals:** they should matter on every play, but the search raises them only as far as a badge, takeover or linked stat needs. No badge needs Acceleration, so it ends up low unless you ask for it. For a player who wants to feel quick, prefer or set a minimum for `sp` and `ac`; for one who plays through contact, `sr`; for one who dribbles or defends all game, `sm`. Read the Physicals line of every result, and say what a minimum costs by running the search with and without it.
- **Body:** it sets the caps, and `node cli.js caps <body> --position <position>` shows the trade for any two bodies. Taller raises blocks, rebounds and standing dunks and lowers steal and quickness. Longer arms raise steal, dunks and defense and lower ball handling and shooting. Heavier raises strength and post play and lowers quickness and jumping. Some jumpshot, dribble and layup animations also have [height limits](https://maxedmeta.com/practical-basketball/guides/animations-explained/).
- **How sure this is:** badge and takeover effects are the game's descriptions as listed on MaxedMeta, reworded in `engine/effects.js`, except Trampoline, which a player reported. They say what helps, not how much, and not whether similar badges add up; only Limitless Shooter's effect has been measured there. [One group's tests](https://www.practicalbasketballlabs.com/badge-testing) cover more badges, without sample sizes. Stat roles are read from stat names and badge descriptions, because nobody has measured them. Say so when a choice rests on them, never fill gaps from NBA 2K, warn the player about a stat left near 25 whose effect is unknown to you, and use no effect for a badge marked "No description found". Such a badge scores nothing unless `--prefer` names it, though leftover points can still land on it.
- **Stats left low:** many badges accept either of two stats, such as Driving Dunk or Standing Dunk, so the search feeds one and leaves the other at 25. Read `Left low` on every result and set a minimum for any stat the player will use.

## Iterate and compare

- Exit code 2 means the request is impossible. The message names the must-have and whether caps or the bar is the limit; offer the user the smallest change that fixes it.
- `Next up` lists the nearest badge tiers. The bar is already full, so reaching one means taking points from elsewhere: raise it with `--stat` or `--badge` and run again.
- `node cli.js compare <code> <code>` shows what moving from one build to the other gains and loses. `node cli.js evaluate <code>` checks any build, including one the user typed in, and lists rule problems.
- Use `--json` when reading results from code. `--query file.json` or `--query -` takes a whole query, which avoids quoting trouble with heights such as `6'5` (`6ft5` and `77` also work).
- The search is a heuristic, and the same query always gives the same answer. Use `--effort 5` for a final pick. Say "best found", not "best possible".

## Report estimates honestly

- The budget comes from the body's caps. It matches every maxed-out build and game preset checked so far. Where caps are predicted, the bar can be up to about 3 points off, so tell the user to check that it reads 99 in the game.
- The Defense anomaly does not simply add to body type and size, most of all for Perimeter Defense and mobility caps. Bodies left out of the fit still came within 3 points, so check those caps in game on Defense bodies far from the default size.
- `capsMeasured: false` means that body's caps come from a formula. The optimizer stays a point below predicted caps. `atCap` ("Check in game first") lists stats that go past that because a must-have needs them: have the user check those caps before spending anything.
- Pass these on with the build instead of leaving them in the tool output.

## The website

`index.html` asks only how someone plays; position, body and anomaly are results, never questions. Every play tapped is promised Diamond and every specialty Amethyst, so plays that no longer fit go dim and tapping one offers a swap; nothing is dropped unless the player agrees. Every badge a build unlocks is listed, with the equipped ones marked, because the owner does not want to see only the site's picks. A build opened from a link never replaces the player's own draft until they change it, and then the old draft goes to My builds. `finetune.html` is the full slider editor. A link is `index.html#<code>`, with `~<name>` added when the name is not the automatic one. The owner wants it dark, casual and personal, with no drawings of players or hoops.

Name prefixes such as Egoist are the first matching rule in `PREFIXES` (`engine/profile.js`). Radar parts and names are this site's own idea, not the game's.

## Saving a build

The Fine-tune page shows the builds in `data/curated.json`, a list of `{ "title", "note", "code" }`. Show the user the exact entry and get their approval before adding, changing or removing anything there.

## Adding measured bodies

Add the caps to `data/<position>-caps.json` (a new position also needs an entry in `POS` in `tools/fit_caps.py` and in `POSITIONS`), run `uv run --with scipy --with numpy python tools/fit_caps.py`, then `npm test`. `unreproduced []` in its output means one formula explains every body.

To read caps from a Player Profile recording, make a folder outside the project with an empty `v4/` inside, then run `uv run --with rapidocr-onnxruntime --with opencv-python-headless --with numpy python tools/video/read.py <folder> <video>` (needs ffmpeg) and `python tools/video/clean.py <folder>`. `clean.py` so far only knows the Small Forward anomalies and the Normal body type, so extend it before reading another position. The bodies land in `<folder>/sf_rows.json`; check the reported conflicts before copying them into `data/`.
