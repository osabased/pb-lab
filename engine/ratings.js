// Opinions from people who play, because the game's descriptions never say how strong a badge is. Only add what a player actually said.
export const BADGE_RATINGS = {
  'hustler': { rating: 'weak', why: "One player says it isn't that good." },
  'fast-breaker': { rating: 'weak', why: "One player says it is never worth it." },
  'aerial-assault': { rating: 'strong', why: "One player says floaters are underrated, and give people who don't want to shoot a way to score." },
};
export const RATING_WEIGHT = { weak: .5, strong: 1.5 };
export const ratingWeight = id => RATING_WEIGHT[BADGE_RATINGS[id]?.rating] ?? 1;
