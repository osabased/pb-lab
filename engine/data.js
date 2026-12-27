export const ATTRS = [
  ['cs', 'Close Shot', 'Finishing'], ['dl', 'Driving Layup', 'Finishing'], ['dd', 'Driving Dunk', 'Finishing'], ['sd', 'Standing Dunk', 'Finishing'],
  ['mr', 'Mid-Range Shot', 'Shooting'], ['tp', 'Three-Point Shot', 'Shooting'], ['mv', 'Moving Shot', 'Shooting'], ['ft', 'Free Throw', 'Shooting'],
  ['pa', 'Pass Accuracy', 'Playmaking'], ['bh', 'Ball Handle', 'Playmaking'], ['pc', 'Post Control', 'Playmaking'],
  ['id', 'Interior Defense', 'Defense'], ['pd', 'Perimeter Defense', 'Defense'], ['ls', 'Lateral Speed', 'Defense'], ['st', 'Steal', 'Defense'], ['bl', 'Block', 'Defense'], ['rb', 'Rebound', 'Defense'],
  ['sp', 'Speed', 'Physicals'], ['ac', 'Acceleration', 'Physicals'], ['sr', 'Strength', 'Physicals'], ['vt', 'Vertical', 'Physicals'], ['sm', 'Stamina', 'Physicals'],
].map(([id, name, group]) => ({ id, name, group }));
export const IDX = Object.fromEntries(ATTRS.map((a, i) => [a.id, i]));

export const TIERS = ['None', 'Bronze', 'Silver', 'Gold', 'Diamond', 'Amethyst'];
export const TIER_POINTS = [0, 1, 3, 6, 10, 15];
export const BADGE_GROUPS = ['Finishing', 'Shooting', 'Playmaking', 'Defense'];

// '|' separates alternative routes to the same tier; every stat within a route is required.
const B = {
  Finishing: {
    'Aerial Assault': ['cs59 dl67', 'cs64 dl74', 'cs72 dl80', 'cs77 dl86', 'cs83 dl94'],
    'Perfect Lays': ['dl70|dl60 cs70', 'dl76|dl66 cs76', 'dl81|dl72 cs81', 'dl86|dl79 cs87', 'cs96 dl85|cs66 dl96'],
    'Relentless Finisher': ['dl65 sm74', 'dl72 sm78', 'dl79 sm85', 'dl84 sm91', 'dl93 sm95'],
    'Gymnast': ['dl75 vt62', 'dl81 vt68', 'dl86 vt74', 'dl91 vt79', 'dl95 vt85'],
    'High Flyer': ['dd65 vt60', 'dd74 vt71', 'dd83 vt82', 'dd89 vt88', 'dd95 vt95'],
    'Traffic Finisher': [[70, 66, 62], [76, 73, 68], [81, 85, 76], [87, 89, 83], [95, 94, 94]].map(([d, v, s]) => `dd${d} vt${v}|sd${d} sr${s}|sd${d} vt${v}|dd${d} sr${s}`),
    'Putback Finisher': ['dd70 vt70|sd68 vt70', 'dd78 vt75|sd73 vt75', 'dd84 vt80|sd77 vt80', 'dd89 vt88|sd85 vt85', 'dd96 vt92'],
    'Alley-Oop Finisher': ['dd64 vt60|sd61 vt60', 'dd67 vt67|sd67 vt67', 'dd76 vt75|sd76 vt75', 'dd84 vt82|sd84 vt82', 'dd97 vt88'],
  },
  Shooting: {
    'Quick Draw': ['mr68', 'mr75', 'mr84', 'mr91', 'mr96'],
    'Fade Artist': ['mr75 mv65', 'mr80 mv70', 'mr85 mv75', 'mr91 mv81', 'mr97 mv86'],
    'Corner Spot-Up': ['tp68', 'tp75', 'tp83', 'tp88', 'tp93'],
    'Limitless Shooter': ['tp76', 'tp82', 'tp88', 'tp93', 'tp96'],
    'Midrange Maestro': ['mr67', 'mr74', 'mr81', 'mr87', 'mr95'],
    'Tunnel Vision': ['tp66 mr59', 'tp72 mr65', 'tp83 mr72', 'tp90 mr80', 'tp97 mr86'],
    'Catch & Pop': ['tp63|mr68 tp38', 'tp71 mr65|mr76 tp46', 'tp83 mr53|mr80 tp50', 'tp91 mr86', 'tp96 mr90'],
    'Formless Shooter': ['mr66 sm63', 'mr74 sm69', 'mr85 sm75', 'mr93 sm87', 'mr98 sm94'],
    'Relentless Shooter': ['tp64 sm65', 'tp73 sm70', 'tp81 sm78', 'tp90 sm86', 'tp96 sm92'],
  },
  Playmaking: {
    'Whistle Wizard': ['ft70', 'ft80', 'ft85', 'ft90', 'ft97'],
    'Quick Pass': ['pa63', 'pa71', 'pa81', 'pa88', 'pa96'],
    'Dimer': ['pa63', 'pa71', 'pa81', 'pa88', 'pa96'],
    'Dish Out': ['pa68', 'pa77', 'pa86', 'pa91', 'pa98'],
    'Deep Post Bag': ['pc67', 'pc77', 'pc83', 'pc87', 'pc94'],
    'Soul Snatcher': ['bh67', 'bh74', 'bh81', 'bh89', 'bh96'],
    'Glove': ['bh65|pc65 sr64', 'bh73|pc72 sr71', 'bh82|pc82 sr81', 'bh90|pc90 sr90', 'bh96'],
    'Tireless Handles': ['bh64 sm59', 'bh70 sm67', 'bh79 sm75', 'bh88 sm82', 'bh96 sm90'],
    'Fast Breaker': ['sp65', 'sp77', 'sp84', 'sp91', 'sp95'],
    'Quick Handles': ['bh67 sp59', 'bh73 sp65', 'bh81 sp70', 'bh88 sp83', 'bh96 sp88'],
    'Space Maker': ['sp66 bh58', 'sp73 bh64', 'sp80 bh70', 'sp87 bh81', 'sp96 bh88'],
    'Paint King': ['pc65 sr70', 'pc75 sr80', 'pc85 sr86', 'pc90 sr91', 'pc95 sr95'],
    'Post Footwork': ['pc68 sp46', 'pc78 sp50', 'pc83 sp53', 'pc88 sp56', 'pc94 sp65'],
  },
  Defense: {
    'Iron Screens': ['sr63', 'sr71', 'sr80', 'sr88', 'sr95'],
    'Hustler': ['sp65 sm70', 'sp72 sm75', 'sp80 sm82', 'sp88 sm87', 'sp94 sm92'],
    'Navigator': ['ls63 sr32', 'ls72 sr43', 'ls83 sr55', 'ls87 sr66', 'ls91 sr70'],
    'Intimidator': ['pd62 sp40', 'pd73 sp48', 'pd80 sp57', 'pd90 sp63', 'pd97 sp67'],
    'Relentless Lockdown': ['pd61 sm54', 'pd69 sm66', 'pd76 sm75', 'pd87 sm80', 'pd96 sm89'],
    'Tough Ankles': ['pd64 sm62', 'pd69 sm67', 'pd76 sm74', 'pd81 sm78', 'pd93 sm84'],
    'Lurker': ['bl65 vt60 sp57', 'bl75 vt73 sp67', 'bl83 vt79 sp73', 'bl89 vt85 sp78', 'bl94 vt92 sp82'],
    'Trampoline': ['bl58 vt61', 'bl64 vt68', 'bl79 vt76', 'bl85 vt81', 'bl95 vt91'],
    'Post Lockdown': ['sr62 id65', 'sr69 id70', 'sr76 id75', 'sr88 id81', 'sr95 id88'],
    'Rim Saver': ['bl60 id64', 'bl70 id72', 'bl81 id78', 'bl89 id84', 'bl96 id88'],
    'Rebound Chaser': ['rb59', 'rb71', 'rb82', 'rb90', 'rb97'],
    'Thief': ['st61', 'st72', 'st84', 'st90', 'st97'],
    'Locks': ['pd64 ls62', 'pd72 ls68', 'pd81 ls74', 'pd89 ls81', 'pd95 ls85'],
  },
};
const parse = r => r.split(' ').map(t => [IDX[t.slice(0, 2)], +t.slice(2)]);
// Build codes store equipped tiers in this order, so reordering or adding badges breaks shared links.
export const BADGES = Object.entries(B).flatMap(([group, set]) => Object.entries(set).map(([name, tiers]) => ({
  id: name.toLowerCase().replace('&', 'and').replace(/[^a-z]+/g, '-'), name, group, tiers: tiers.map(t => t.split('|').map(parse)),
})));

const T = {
  'Artist': ['bh88 sp90 ac85', 'PG SG'], 'Board Hunter': ['rb90 vt70 sr85', 'PG SG PF C'], 'Control Tower': ['pc88 pa88 sp70', 'SG PF C'],
  'Crafty Finisher': ['dl80 vt80', 'PG SG SF'], 'Diesel': ['sd87 pc83 sr88', 'PG SG PF C'], 'Downhill': ['bh81 sp85 ac80', 'PG SG SF'],
  'Fadeaway King': ['mv84 mr88', 'PG SG SF'], 'Glue Guy': ['pd81 rb59 sm90 sp80', 'PG SG SF PF'], 'Highlight Reel': ['dd81 vt80 sr65', 'SG SF PF'],
  'Hound': ['st87 pd81 ls90', 'PG SG SF PF C'], 'Knockdown Shooter': ['tp80 mr80', 'PG SG SF PF C'], 'Paint Controller': ['id89 bl90 sp70 vt71', 'PG SG PF C'],
  'Post General': ['mr80 pc83 sr80', 'SF PF C'], 'Rim Rocker': ['dd87|sd87 vt65', 'SF PF C'], 'Smooth Operator': ['tp85 mr90', 'PG SG SF'],
  'Team Riser': ['pa90', 'PG'], 'Resolve': ['', 'PG SG SF PF C'], 'Unleash': ['', 'PG SG SF PF C'],
};
export const TAKEOVERS = Object.entries(T).map(([name, [req, pos]]) => ({ id: name.toLowerCase().replace(/[^a-z]+/g, '-'), name, positions: pos.split(' '), routes: req ? req.split('|').map(parse) : [[]] }));

// [raised, follower, gap]: follower may never sit more than gap below raised.
export const LINKS = [['dl', 'cs', 30], ['dd', 'vt', 20], ['mr', 'tp', 30], ['tp', 'mr', 30], ['mr', 'mv', 30], ['mv', 'mr', 30], ['mr', 'ft', 45], ['tp', 'mv', 60], ['mv', 'tp', 60], ['bh', 'sm', 23], ['sp', 'ac', 30], ['ac', 'sp', 30], ['sp', 'ls', 30], ['ls', 'sp', 30]].map(([a, b, g]) => [IDX[a], IDX[b], g]);

export const POINT_SHARE = { PG: .5, SG: .5, SF: .5, PF: .6, C: .7 };
export const POSITIONS = {
  PG: { name: 'Point Guard', height: [69, 78], weight: [160, 205], wingspanMax: 5, weightStep: 5, anomalies: ['None', 'Post-Scoring', 'Defense', 'Finishing'], default: { height: 73, wingspan: 75, weight: 180, body: 'Normal', anomaly: 'None' } },
  SG: { name: 'Shooting Guard', height: [75, 80], weight: [180, 225], wingspanMax: 5, weightStep: 5, anomalies: ['None', 'Post-Scoring', 'Defense', 'Finishing'], default: { height: 77, wingspan: 79, weight: 200, body: 'Normal', anomaly: 'None' } },
  SF: { name: 'Small Forward', height: [77, 82], weight: [200, 260], wingspanMax: 5, weightStep: 5, anomalies: ['None', 'Shooting', 'Playmaking'], default: { height: 79, wingspan: 81, weight: 230, body: 'Normal', anomaly: 'None' } },
  PF: { name: 'Power Forward', height: [79, 84], weight: [230, 290], wingspanMax: 5, weightStep: 5, anomalies: ['None', 'Shooting', 'Playmaking'], default: { height: 81, wingspan: 83, weight: 260, body: 'Normal', anomaly: 'None' } },
  C: { name: 'Center', height: [81, 87], weight: [245, 310], wingspanMax: 5, weightStep: 5, anomalies: ['None', 'Shooting', 'Playmaking', 'Agility'], default: { height: 84, wingspan: 86, weight: 275, body: 'Normal', anomaly: 'None' } },
};
// Some anomalies stop a badge below what the attributes would unlock. Patch notes list more, but the caps already rule those out.
const BADGE_LIMITS = { SG: { Defense: { 'navigator': 4, 'trampoline': 3 } } };
export const badgeLimits = body => BADGE_LIMITS[body?.position]?.[body?.anomaly] ?? null;
export const BODIES = ['Slim', 'Narrow', 'Normal', 'Built', 'Bulky'];
