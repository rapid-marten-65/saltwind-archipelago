// Saltwind Archipelago — world data.
// 12 named islands / 5 biomes (jungle, volcano, ice, desert, crystal lighthouse) /
// 6 trade ports / 6 goods with real per-port price spreads / 9 delivery commissions /
// 4 upgrade lines x 3 tiers (sails, hull, cannons, hold) / 3 pirate kinds
// (chaser, orbiter, flagship) / day-night cycle + an eastern storm wall that
// pushes west every day / island discovery + minimap / win: buy the treasure
// map and reach the Sunken Crown Reef within 12 days; lose: hull 0 or storm.

export const WORLD = { w: 3200, h: 2400, days: 12, daySeconds: 90 };

// biome: jungle | volcano | ice | desert | crystal
// port: index into PORTS or -1.  shape: blob seed + radius.
export const ISLANDS = [
  { name: 'Emberpeak',        x: 1620, y: 820,  r: 210, biome: 'volcano', port: -1, seed: 11 },
  { name: 'Verdant Quay',     x: 1080, y: 1180, r: 190, biome: 'jungle',  port: 0,  seed: 23 },
  { name: 'Frostveil',        x: 1980, y: 1320, r: 175, biome: 'ice',     port: -1, seed: 37 },
  { name: 'Saffron Dunes',    x: 760,  y: 620,  r: 200, biome: 'desert',  port: 1,  seed: 41 },
  { name: 'Crystal Lantern',  x: 2480, y: 640,  r: 150, biome: 'crystal', port: 2,  seed: 53 },
  { name: 'Rumrunner Cay',    x: 560,  y: 1520, r: 170, biome: 'jungle',  port: 3,  seed: 67 },
  { name: 'Saltpan Atoll',    x: 1380, y: 1760, r: 185, biome: 'desert',  port: 4,  seed: 71 },
  { name: 'Glacier Teeth',    x: 2680, y: 1680, r: 195, biome: 'ice',     port: -1, seed: 83 },
  { name: 'Silkstrand',       x: 2180, y: 1960, r: 180, biome: 'jungle',  port: 5,  seed: 97 },
  { name: 'Cinder Shoals',    x: 2920, y: 1020, r: 140, biome: 'volcano', port: -1, seed: 103 },
  { name: 'Pale Beacon',      x: 420,  y: 980,  r: 135, biome: 'crystal', port: -1, seed: 109 },
  { name: 'Turtleback Isle',  x: 1720, y: 380,  r: 155, biome: 'jungle',  port: -1, seed: 127 },
];

export const REEF = { name: 'Sunken Crown Reef', x: 360, y: 2080, r: 120 };

export const GOODS = [
  { id: 'saffron', name: 'Saffron',   base: 96,  color: '#f2a03d' },
  { id: 'salt',    name: 'Sea Salt',  base: 22,  color: '#e8e4d8' },
  { id: 'rum',     name: 'Rum',       base: 54,  color: '#b5651d' },
  { id: 'silk',    name: 'Silk',      base: 78,  color: '#d96c9e' },
  { id: 'powder',  name: 'Gunpowder', base: 64,  color: '#5a5a66' },
  { id: 'starchart', name: 'Star Chart', base: 120, color: '#7fb2e5' },
];

// price[port][good] multiplier: every port is cheap for something and dear for
// something else, so a real low->high route always exists.
export const PORTS = [
  { name: 'Verdant Quay',   island: 1, price: [1.35, 0.9, 0.55, 1.5, 1.2, 1.1] },
  { name: 'Saffron Dunes',  island: 3, price: [0.45, 1.3, 1.4, 0.95, 1.1, 1.25] },
  { name: 'Crystal Lantern', island: 4, price: [1.2, 1.15, 1.3, 1.35, 0.9, 0.5] },
  { name: 'Rumrunner Cay',  island: 5, price: [1.45, 0.65, 0.5, 1.25, 1.35, 1.4] },
  { name: 'Saltpan Atoll',  island: 6, price: [1.1, 0.4, 1.25, 1.15, 0.75, 1.2] },
  { name: 'Silkstrand',     island: 8, price: [1.25, 1.2, 1.45, 0.45, 1.5, 0.95] },
];

// 9 delivery commissions: carry `qty` of a good to a port, paid on arrival.
export const QUESTS = [
  { good: 2, qty: 4, to: 2, reward: 260, text: 'Rum for the Lantern keepers' },
  { good: 0, qty: 3, to: 0, reward: 340, text: 'Saffron for the Quay kitchens' },
  { good: 1, qty: 8, to: 3, reward: 240, text: 'Salt to cure the Cay catch' },
  { good: 3, qty: 4, to: 4, reward: 360, text: 'Silk sails for Saltpan racers' },
  { good: 4, qty: 5, to: 5, reward: 380, text: 'Powder for Silkstrand watch' },
  { good: 5, qty: 2, to: 1, reward: 420, text: 'Star charts for dune navigators' },
  { good: 0, qty: 5, to: 5, reward: 520, text: 'A saffron feast at Silkstrand' },
  { good: 3, qty: 6, to: 2, reward: 560, text: 'Silk banners for Crystal Lantern' },
  { good: 4, qty: 8, to: 0, reward: 640, text: 'Arm Verdant Quay before the storm' },
];

// 4 upgrade lines, 3 tiers each. cost[tier], effect applied in main.js.
export const UPGRADES = [
  { id: 'sails',   name: 'Sails',   desc: '+18% speed',      cost: [150, 320, 600] },
  { id: 'hull',    name: 'Hull',    desc: '+40 max hull',    cost: [140, 300, 560] },
  { id: 'cannons', name: 'Cannons', desc: '+1 ball, +damage', cost: [170, 350, 640] },
  { id: 'hold',    name: 'Hold',    desc: '+12 cargo space', cost: [120, 260, 500] },
];

export const PIRATE_KINDS = [
  { id: 'chaser',   name: 'Chaser',   hp: 30,  speed: 118, dmg: 6,  range: 240, color: '#3a3f4a' },
  { id: 'orbiter',  name: 'Orbiter',  hp: 44,  speed: 132, dmg: 8,  range: 320, color: '#5b2a3a' },
  { id: 'flagship', name: 'Flagship', hp: 130, speed: 92,  dmg: 14, range: 380, color: '#1d1d26' },
];

export const MAP_COST = 800; // treasure map, sold at every port

// Deterministic price: port spread x slow daily drift. Buy = price, sell = 92%.
export function priceAt(port, good, dayFloat) {
  const drift = 1 + 0.16 * Math.sin(dayFloat * 1.7 + port * 2.3 + good * 4.1);
  return Math.max(4, Math.round(GOODS[good].base * PORTS[port].price[good] * drift));
}
export function trendAt(port, good, dayFloat) {
  const now = priceAt(port, good, dayFloat);
  const before = priceAt(port, good, dayFloat - 0.5);
  return now > before ? 1 : now < before ? -1 : 0;
}

// Storm wall x for a given day (1..12): starts off the east edge, eats ~230px/day.
export function stormX(dayFloat) {
  return WORLD.w + 260 - Math.max(0, dayFloat - 0.6) * 235;
}
