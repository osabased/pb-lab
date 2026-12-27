# Module contract

Values are arrays of 22 in the order of `ATTRS` (`engine/data.js`). A body is `{position,height,wingspan,weight,body,anomaly}` (inches, lb); a build is a body plus `values` and optionally `equipped` (tiers in the order of `BADGES`), shared as `encode(build)` / `decode(code)`.

- `engine/data.js`: attributes, badges, takeovers, linked stats, position ranges
- `engine/build.js`: `badgeTiers(values, body)` (pass the body, because some anomalies stop a badge early: `badgeLimits` in `engine/data.js`), `badgePoints`, `takeovers`, `applyLinks`, `encode`, `decode`
- `engine/caps.js`: `caps(body)`, `safeCaps(body)` (a point below caps that are only predicted), `isMeasured(body)`, `legalBodies(position, {weightStep, anomalies})` (weights come in 5 lb steps; anomalies default to `['None']`; options in `POSITIONS`)
- `engine/cost.js`: `spend(values)`, `budget(body)`, `barFill(body, values)`, `fits(body, values)`. A point costs 1, or 3 above 89; the budget depends on the body. The game only creates a build when the bar reads 99.
- `engine/optimize.js`: `optimize(query, {onProgress, effort, seed})`; `onProgress(fraction, bestSoFar)`, fraction 0-1
- `engine/loadout.js`: `loadout(build)` returns the points used and free, what is wrong with the equipped badges, and `buys`, the best tier of each badge the free points cover
- `engine/plays.js`: turns what a player does (`does`, up to two `star` specialties, `gaps` answers, `more`, `drop`, `keep`) into a query, at `position` or else the best of all five, with `anomalies` or else any that beat a plain body clearly; `findBuild(wish, {effort})` returns the same shape as `optimize`, and `candidates` returns every answer it chose from. Every play is promised Diamond on its first badge and every specialty Amethyst; only a wish that cannot be kept, or one marked `loose`, falls back to the best mix. `playFits` and `starFits` say whether one more play or specialty keeps the promise, and `swapsFor` what to drop when it does not. `neverStats` and `unserved` say what the player's answers hold down and which plays got no Diamond badge
- `engine/profile.js`: `profile(build, wish)` radar parts, `buildName(build, wish)` and `rankTakeovers(build, wish)`. The wish is optional and makes the player's own specialties count more.
- `engine/ratings.js`: `BADGE_RATINGS`, player opinions that scale a badge's group priority by `RATING_WEIGHT`
- `engine/effects.js`: `BADGE_EFFECTS`, `TAKEOVER_EFFECTS`, `STAT_ROLES`, each id -> a plain sentence (`null` where no description was found)

Query:
```js
{ position: 'SG', anomalies: ['None'], height: [75, 80], wingspan: null, weight: null, bodies: null,  // null = any; bodies is a list of body type names; ranges are [min, max]
  badges: { 'limitless-shooter': 5 },   // badge id -> minimum tier, must be unlocked and equipped
  takeovers: ['smooth-operator'],       // every one must be unlocked
  stats: { pd: 85 },                    // attribute id -> minimum
  max: { pa: 25 },                      // attribute id -> maximum, 25-99; the bar must still fill
  priorities: { Finishing: 0, Shooting: 3, Playmaking: 2, Defense: 1 },  // 0-3, scaled by player ratings
  prefer: { hustler: 3, 'corner-spot-up': 0, rb: 2 },  // badge id -> 0-3, replaces its group's priority; 0 is never equipped unless it is a must-have
                                        // attribute id -> 0-3, scores the stat itself; at 99 it is worth an Amethyst badge with the same number
  noBronze: false,                      // true leaves points unspent rather than equip a Bronze badge nobody asked for
  count: 10 }
```
A badge whose `BADGE_EFFECTS` entry is `null` scores 0 unless `prefer` names it, but its points still raise the badge budget.

Result:
```js
{ results: [{ build, code, score, points, total, tiers, equipped, takeovers, bar, spent, budget, slack, atCap, leftLow,
              budgetOnly: [{id, enough, points, takeovers}], benched: [{id, tier, drop: [{id, from, to}]}],
              versusBest: { gained: [{id, from, to}], lost: [...] }, nextUp: [{id, tier, needs: {attrId: value}}] }],
  reason: null }  // or a plain sentence saying which must-have cannot be met, with results: []
```
`atCap` lists stats that only fit if a predicted cap is exactly right. The optimizer stays a point below predicted caps, so it is empty unless a must-have needs that point.

`leftLow` lists stats below 60 that only score through badges: Physicals, and stats of a group given a priority, unless the query names them.

`budgetOnly` lists stats well above `enough`, the value the equipped badges, must-haves and linked stats need. Lowering all of them to `enough` loses `points` badge points and the `takeovers` named, so some equipped badges would have to go too. Physicals and preferred stats are never listed.

`benched` lists Diamond and Amethyst badges that are unlocked but not equipped, even ones `prefer` sets to 0. `drop` is a cheapest set of equipped badges to lower for it, by the query's priorities (ties are arbitrary), and never touches a must-have.

`describe(build, {badges, priorities, prefer})` returns the same entry for any build, or `null` when it cannot equip all of `badges`. With no options it keeps the build's own `equipped`.

`tiers`/`equipped` are arrays aligned with `BADGES`. A finished build can only afford `points` (a share of its unlocked total that depends on position), so `equipped` is the loadout those points buy.
