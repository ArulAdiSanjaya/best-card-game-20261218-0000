// The card catalogue: four suits told apart by colour AND shape, twenty-four
// original cards, five ladder opponents and the boons offered between duels.
// Card fields: cost (lanterns), and any of dmg / hits / shield / poison /
// heal / draw / energy / weak / strength. `text` is the readable card face.

export const SUITS = {
  ember: { name: 'Ember', shape: 'flame',   color: '#e4572e', dark: '#7c2d12', pale: '#ffe3d3' },
  tide:  { name: 'Tide',  shape: 'drop',    color: '#2e86ab', dark: '#123c52', pale: '#d8f0fa' },
  thorn: { name: 'Thorn', shape: 'leaf',    color: '#4c956c', dark: '#1d4630', pale: '#dcf2e3' },
  moon:  { name: 'Moon',  shape: 'crescent', color: '#d9a441', dark: '#6b4a10', pale: '#fdf0d0' },
};

export const CARDS = {
  // ---- Ember: direct heat ----
  cinderJab:    { suit: 'ember', name: 'Cinder Jab',    cost: 1, dmg: 6,  text: 'Deal 6 damage.' },
  twinSparks:   { suit: 'ember', name: 'Twin Sparks',   cost: 1, dmg: 3, hits: 2, text: 'Deal 3 damage twice.' },
  ashenBrand:   { suit: 'ember', name: 'Ashen Brand',   cost: 1, dmg: 4, poison: 2, text: 'Deal 4. Apply 2 Ash.' },
  kilnHammer:   { suit: 'ember', name: 'Kiln Hammer',   cost: 2, dmg: 12, text: 'Deal 12 damage.' },
  wildfireWaltz:{ suit: 'ember', name: 'Wildfire Waltz',cost: 3, dmg: 10, poison: 3, text: 'Deal 10. Apply 3 Ash.', rare: true },
  emberWard:    { suit: 'ember', name: 'Ember Ward',    cost: 1, shield: 5, dmg: 3, text: 'Gain 5 Shield. Deal 3.' },
  // ---- Tide: shield, flow, blunting ----
  lanternGuard: { suit: 'tide', name: 'Lantern Guard',  cost: 1, shield: 8, text: 'Gain 8 Shield.' },
  slipstream:   { suit: 'tide', name: 'Slipstream',     cost: 0, draw: 1, text: 'Draw 1 card.' },
  coldCurrent:  { suit: 'tide', name: 'Cold Current',   cost: 1, dmg: 4, weak: 1, text: 'Deal 4. Weaken 1.' },
  deepBreath:   { suit: 'tide', name: 'Deep Breath',    cost: 1, heal: 4, draw: 1, text: 'Heal 4. Draw 1.' },
  tidalWall:    { suit: 'tide', name: 'Tidal Wall',     cost: 2, shield: 14, text: 'Gain 14 Shield.' },
  stillPool:    { suit: 'tide', name: 'Still Pool',     cost: 2, shield: 8, strength: 1, text: 'Gain 8 Shield, +1 Strength.', rare: true },
  // ---- Thorn: ash-poison that ticks every turn ----
  briarNeedle:  { suit: 'thorn', name: 'Briar Needle',  cost: 0, dmg: 3, poison: 1, text: 'Deal 3. Apply 1 Ash.' },
  creepingIvy:  { suit: 'thorn', name: 'Creeping Ivy',  cost: 1, poison: 3, text: 'Apply 3 Ash.' },
  thornBloom:   { suit: 'thorn', name: 'Thorn Bloom',   cost: 1, shield: 6, poison: 2, text: 'Gain 6 Shield. Apply 2 Ash.' },
  rootSnare:    { suit: 'thorn', name: 'Root Snare',    cost: 2, dmg: 6, weak: 2, text: 'Deal 6. Weaken 2.' },
  venomGarden:  { suit: 'thorn', name: 'Venom Garden',  cost: 2, poison: 4, heal: 3, text: 'Apply 4 Ash. Heal 3.', rare: true },
  hedgeKnight:  { suit: 'thorn', name: 'Hedge Knight',  cost: 2, dmg: 7, shield: 6, text: 'Deal 7. Gain 6 Shield.' },
  // ---- Moon: lanterns, cards, mending ----
  moonmoth:     { suit: 'moon', name: 'Moonmoth',       cost: 0, energy: 1, text: 'Gain 1 Lantern.' },
  silverTea:    { suit: 'moon', name: 'Silver Tea',     cost: 1, heal: 7, text: 'Heal 7.' },
  starChart:    { suit: 'moon', name: 'Star Chart',     cost: 1, draw: 2, text: 'Draw 2 cards.' },
  eclipseSigil: { suit: 'moon', name: 'Eclipse Sigil',  cost: 2, strength: 2, text: 'Gain 2 Strength.' },
  borrowedDawn: { suit: 'moon', name: 'Borrowed Dawn',  cost: 2, heal: 5, draw: 2, text: 'Heal 5. Draw 2.' },
  cometWish:    { suit: 'moon', name: 'Comet Wish',     cost: 3, dmg: 14, heal: 4, text: 'Deal 14. Heal 4.', rare: true },
};

export function cardValue(id) {
  const c = CARDS[id];
  return (c.dmg || 0) * (c.hits || 1) + (c.shield || 0) + (c.poison || 0) * 2.2 +
    (c.heal || 0) + (c.draw || 0) * 3 + (c.energy || 0) * 3 +
    (c.weak || 0) * 3 + (c.strength || 0) * 4;
}

// The player's starting deck: eighteen cards, every suit represented so the
// Kindling chain (a new suit each card) is always a real decision.
export const STARTING_DECK = [
  'cinderJab', 'cinderJab', 'cinderJab', 'twinSparks', 'ashenBrand',
  'lanternGuard', 'lanternGuard', 'slipstream', 'coldCurrent',
  'briarNeedle', 'briarNeedle', 'creepingIvy', 'thornBloom',
  'moonmoth', 'silverTea', 'starChart',
  'kilnHammer', 'tidalWall',
];

// Five duellists on the lantern ladder. Each has a readable deck flavour,
// a portrait palette and taunts; their hand is face-up, so you counter it.
export const OPPONENTS = [
  {
    name: 'Pippa the Candle-Thief', title: 'Duel I · the pilfered wick',
    hp: 27, energy: 3, hue: '#e4572e', skin: '#f2c29b', hair: '#5b2a1a',
    taunt: '"Nice lantern. Mind if I borrow the flame?"',
    deck: ['cinderJab', 'cinderJab', 'twinSparks', 'briarNeedle', 'lanternGuard',
      'slipstream', 'ashenBrand', 'cinderJab', 'thornBloom', 'moonmoth',
      'twinSparks', 'coldCurrent', 'lanternGuard', 'briarNeedle'],
  },
  {
    name: 'Bramblewick', title: 'Duel II · gardener of ashes',
    hp: 36, energy: 3, hue: '#4c956c', skin: '#cfe3c0', hair: '#23402e',
    taunt: '"Everything I plant comes up grey."',
    deck: ['creepingIvy', 'briarNeedle', 'thornBloom', 'creepingIvy', 'rootSnare',
      'lanternGuard', 'briarNeedle', 'venomGarden', 'hedgeKnight', 'slipstream',
      'thornBloom', 'cinderJab', 'deepBreath', 'creepingIvy'],
  },
  {
    name: 'Captain Sabletide', title: 'Duel III · the drowned bell',
    hp: 44, energy: 3, hue: '#2e86ab', skin: '#b8d4e3', hair: '#102a3a',
    taunt: '"The tide always collects. So do I."',
    deck: ['coldCurrent', 'tidalWall', 'lanternGuard', 'coldCurrent', 'stillPool',
      'cinderJab', 'deepBreath', 'rootSnare', 'tidalWall', 'starChart',
      'hedgeKnight', 'coldCurrent', 'lanternGuard', 'kilnHammer'],
  },
  {
    name: 'The Kiln Widow', title: 'Duel IV · she fires the night',
    hp: 52, energy: 3, hue: '#b23a48', skin: '#e8b4a0', hair: '#2b0f14',
    taunt: '"Step closer, dear. The kiln is hungry."',
    deck: ['ashenBrand', 'kilnHammer', 'emberWard', 'wildfireWaltz', 'cinderJab',
      'eclipseSigil', 'twinSparks', 'ashenBrand', 'lanternGuard', 'moonmoth',
      'kilnHammer', 'creepingIvy', 'emberWard', 'silverTea'],
  },
  {
    name: 'Grand Lanternist Odo', title: 'Duel V · keeper of the ninth flame',
    hp: 64, energy: 4, hue: '#d9a441', skin: '#f0d9a8', hair: '#e8e3d5',
    taunt: '"Nine lanterns lit. Yours is the tenth — or the last."',
    deck: ['cometWish', 'eclipseSigil', 'wildfireWaltz', 'tidalWall', 'borrowedDawn',
      'kilnHammer', 'venomGarden', 'stillPool', 'starChart', 'ashenBrand',
      'rootSnare', 'moonmoth', 'hedgeKnight', 'coldCurrent'],
  },
];

// Boons: pick one of three after every duel you win.
export const BOONS = [
  { id: 'heal',    name: 'Warm Hearth',   icon: '♥', text: 'Heal 14 life now.' },
  { id: 'vitality',name: 'Thick Wick',    icon: '✦', text: '+8 max life, heal 8.' },
  { id: 'strength',name: 'Iron Filament', icon: '⚔', text: '+1 Strength, every duel.' },
  { id: 'lantern', name: 'Second Lantern',icon: '☾', text: '+1 Lantern each turn.' },
  { id: 'wildfire',name: 'Learn: Wildfire Waltz', icon: '♨', text: 'Add the rare card to your deck.', card: 'wildfireWaltz' },
  { id: 'comet',   name: 'Learn: Comet Wish',     icon: '☄', text: 'Add the rare card to your deck.', card: 'cometWish' },
  { id: 'garden',  name: 'Learn: Venom Garden',   icon: '❀', text: 'Add the rare card to your deck.', card: 'venomGarden' },
  { id: 'pool',    name: 'Learn: Still Pool',     icon: '◎', text: 'Add the rare card to your deck.', card: 'stillPool' },
];
