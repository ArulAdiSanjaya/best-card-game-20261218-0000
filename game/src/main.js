// Ember & Ash — The Nine-Lantern Duel.
// An original duelling card game: climb a ladder of five lantern-keepers.
// Their hand is face-up and their next turn is telegraphed as an INTENT, so
// every hand you hold is a counter-puzzle: block the hammer, race the poison,
// or chain suits together for a Kindling burst. Static files, no network,
// keyboard + mouse, seeded decks (?seed=word), screenshot poses (?shot=).

import { CARDS, SUITS, STARTING_DECK, OPPONENTS, BOONS, cardValue } from './cards.js';
import { makeRng } from './rng.js';
import { sfx, setMuted, isMuted } from './audio.js';

const W = 1280, H = 720;
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const SEED = params.get('seed') || 'nine-lanterns';
const SHOT = params.get('shot') || '';
let rng = makeRng(SEED);

let uidCounter = 1;
const inst = (id) => ({ id, uid: uidCounter++ });
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const FONT = '"Trebuchet MS","Segoe UI",Verdana,sans-serif';

// ---------------------------------------------------------------- state ----
const G = {
  screen: 'title',          // title | duel | boon | victory | loss
  help: false, paused: false,
  duelIndex: 0, turn: 'player', busy: false,
  player: null, opp: null, oppDef: null,
  deckList: STARTING_DECK.slice(),
  baseStrength: 0, bonusEnergy: 0,
  chain: { lastSuit: null, count: 0, suits: new Set(), kindled: false },
  score: 0, log: [], banner: null, floaters: [], particles: [],
  flying: null, lastPlayed: null, hover: -1, selected: 0,
  boonChoices: [], events: [], shake: 0, time: 0,
  stats: { dealt: 0, taken: 0, cards: 0, bestChain: 0, kindlings: 0, turns: 0, duelsWon: 0 },
  buttons: [], cardHits: [],
};

function newFighter(hp, energy) {
  return { hp, maxHp: hp, shield: 0, poison: 0, weak: 0, strength: 0,
           energy, maxEnergy: energy, deck: [], hand: [], discard: [] };
}

function logLine(text, color = '#e8dcc0') {
  G.log.push({ text, color });
  if (G.log.length > 7) G.log.shift();
}

function banner(text, sub = '', color = '#ffd166') {
  G.banner = { text, sub, color, until: G.time + 1.6 };
}

function floater(x, y, text, color, size = 30) {
  G.floaters.push({ x, y, text, color, size, born: G.time, life: 1.25 });
}

function burst(x, y, color, n = 22, speed = 190) {
  for (let i = 0; i < n; i++) {
    const a = rng.next() * Math.PI * 2, v = speed * (0.3 + rng.next() * 0.9);
    G.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
      r: 2 + rng.next() * 4, color, born: G.time, life: 0.7 + rng.next() * 0.6 });
  }
}

function schedule(delay, fn) { G.events.push({ at: G.time + delay, fn }); }

// ------------------------------------------------------------- deck flow ---
function drawCards(fighter, n, who) {
  for (let i = 0; i < n; i++) {
    if (fighter.hand.length >= 7) return;
    if (fighter.deck.length === 0) {
      if (fighter.discard.length === 0) return;
      fighter.deck = rng.shuffle(fighter.discard);
      fighter.discard = [];
      logLine(`${who} reshuffles the ash pile.`, '#b8a888');
    }
    fighter.hand.push(fighter.deck.pop());
  }
}

function startRun() {
  rng = makeRng(SEED);
  G.deckList = STARTING_DECK.slice();
  G.baseStrength = 0; G.bonusEnergy = 0;
  G.score = 0; G.duelIndex = 0;
  G.stats = { dealt: 0, taken: 0, cards: 0, bestChain: 0, kindlings: 0, turns: 0, duelsWon: 0 };
  G.player = newFighter(42, 3);
  startDuel(0, true);
}

function startDuel(index, freshRun = false) {
  G.duelIndex = index;
  G.oppDef = OPPONENTS[index];
  const p = G.player;
  p.shield = 0; p.poison = 0; p.weak = 0;
  p.strength = G.baseStrength;
  p.maxEnergy = 3 + G.bonusEnergy; p.energy = p.maxEnergy;
  p.deck = rng.shuffle(G.deckList.map(inst));
  p.hand = []; p.discard = [];
  G.opp = newFighter(G.oppDef.hp, G.oppDef.energy);
  G.opp.deck = rng.shuffle(G.oppDef.deck.map(inst));
  drawCards(p, 5, 'You');
  drawCards(G.opp, 5, G.oppDef.name);
  G.turn = 'player'; G.busy = false; G.events = [];
  G.chain = { lastSuit: null, count: 0, suits: new Set(), kindled: false };
  G.lastPlayed = null; G.selected = 0; G.hover = -1;
  G.screen = 'duel';
  G.log = [];
  logLine(`${G.oppDef.title}`, '#ffd166');
  logLine(G.oppDef.taunt, '#cbb8e8');
  logLine('Their hand is face-up. Read the INTENT, then counter it.');
  planOpponent();
  if (!freshRun) banner(G.oppDef.name, G.oppDef.title, G.oppDef.hue);
  sfx.turn();
}

// ------------------------------------------------------- opponent intent ---
// The opponent plans greedily from its face-up hand at the start of your
// turn; planned cards glow and the INTENT panel totals what is coming.
function planOpponent() {
  const opp = G.opp;
  let energy = opp.maxEnergy;
  const order = opp.hand.slice().sort((a, b) => {
    const ca = CARDS[a.id], cb = CARDS[b.id];
    const lethalA = (ca.dmg || 0) * (ca.hits || 1) >= G.player.hp + G.player.shield ? 100 : 0;
    const lethalB = (cb.dmg || 0) * (cb.hits || 1) >= G.player.hp + G.player.shield ? 100 : 0;
    return (cardValue(b.id) / (cb.cost + 0.6) + lethalB) -
           (cardValue(a.id) / (ca.cost + 0.6) + lethalA);
  });
  const planned = [];
  for (const card of order) {
    const def = CARDS[card.id];
    if (def.cost <= energy) {
      planned.push(card.uid);
      energy -= def.cost;
      energy += def.energy || 0;
    }
  }
  opp.planned = planned;
  refreshIntent();
}

function refreshIntent() {
  const opp = G.opp; if (!opp) return;
  const total = { dmg: 0, shield: 0, poison: 0, heal: 0, weak: 0, strength: 0, count: 0 };
  for (const card of opp.hand) {
    if (!opp.planned.includes(card.uid)) continue;
    const def = CARDS[card.id];
    total.count++;
    if (def.dmg) total.dmg += attackDamage(opp, def) * (def.hits || 1);
    total.shield += def.shield || 0;
    total.poison += def.poison || 0;
    total.heal += def.heal || 0;
    total.weak += def.weak || 0;
    total.strength += def.strength || 0;
  }
  opp.intent = total;
}

function attackDamage(source, def) {
  let dmg = (def.dmg || 0) + source.strength;
  if (source.weak > 0) dmg = Math.floor(dmg * 0.75);
  return Math.max(0, dmg);
}

// ------------------------------------------------------------ card play ----
function applyDamage(target, amount, x, y, isPlayerTarget) {
  const blocked = Math.min(target.shield, amount);
  target.shield -= blocked;
  const through = amount - blocked;
  target.hp -= through;
  if (blocked > 0) floater(x, y - 34, `🛡 ${blocked}`, '#9fd8ef', 24);
  if (through > 0) {
    floater(x, y, `-${through}`, isPlayerTarget ? '#ff8a7a' : '#ffd166', 36);
    burst(x, y, isPlayerTarget ? '#ff8a7a' : '#ffb35c', 18);
    G.shake = Math.max(G.shake, through >= 10 ? 7 : 3.5);
    sfx.hit(through >= 10);
  } else if (amount > 0) {
    sfx.shield();
  }
  return through;
}

function resolveCard(source, target, card, bonus, sourceIsPlayer) {
  const def = CARDS[card.id];
  const tx = sourceIsPlayer ? 175 : 175, ty = sourceIsPlayer ? 130 : 505;
  const sx = sourceIsPlayer ? 175 : 175, sy = sourceIsPlayer ? 505 : 130;
  if (def.dmg) {
    const per = attackDamage(source, def) + bonus;
    for (let h = 0; h < (def.hits || 1); h++) {
      const through = applyDamage(target, per, tx, ty, !sourceIsPlayer);
      if (sourceIsPlayer) { G.stats.dealt += through; G.score += through * 10; }
      else G.stats.taken += through;
      if (target.hp <= 0) break;
    }
  }
  if (def.shield) {
    source.shield += def.shield + bonus;
    floater(sx, sy - 40, `+${def.shield + bonus} Shield`, '#9fd8ef', 25);
    sfx.shield();
  }
  if (def.poison) {
    target.poison += def.poison;
    floater(tx, ty + 42, `+${def.poison} Ash`, '#a7e8b0', 25);
    sfx.poison();
  }
  if (def.heal) {
    const healed = Math.min(source.maxHp - source.hp, def.heal + bonus);
    source.hp += healed;
    if (healed > 0) floater(sx, sy + 42, `+${healed} ♥`, '#ffb3c8', 27);
    sfx.heal();
  }
  if (def.weak) { target.weak += def.weak; floater(tx, ty + 70, `Weak ${def.weak}`, '#cbb8e8', 23); }
  if (def.strength) {
    source.strength += def.strength;
    floater(sx, sy - 68, `+${def.strength} Strength`, '#ffd166', 24);
    sfx.energy();
  }
  if (def.energy) { source.energy += def.energy; if (sourceIsPlayer) sfx.energy(); }
  if (def.draw) { drawCards(source, def.draw, sourceIsPlayer ? 'You' : G.oppDef.name); sfx.draw(); }
  G.lastPlayed = { id: card.id, byPlayer: sourceIsPlayer };
}

function checkEnd() {
  if (G.opp.hp <= 0) {
    G.stats.duelsWon++;
    const bonus = 400 + G.player.hp * 5;
    G.score += bonus;
    G.busy = true; G.events = [];
    burst(640, 300, '#ffd166', 60, 320);
    burst(175, 130, G.oppDef.hue, 40, 260);
    if (G.duelIndex >= OPPONENTS.length - 1) {
      G.score += 1000;
      schedule(1.1, () => { G.screen = 'victory'; sfx.win(); });
      banner('THE NINTH LANTERN IS YOURS!', `+${bonus + 1000} score`, '#ffd166');
    } else {
      schedule(1.1, offerBoons);
      banner(`${G.oppDef.name} is snuffed out!`, `Duel won · +${bonus} score`, '#ffd166');
    }
    sfx.win();
    return true;
  }
  if (G.player.hp <= 0) {
    G.busy = true; G.events = [];
    banner('YOUR LANTERN GOES DARK…', G.oppDef.taunt, '#ff8a7a');
    schedule(1.2, () => { G.screen = 'loss'; sfx.lose(); });
    return true;
  }
  return false;
}

function playPlayerCard(index) {
  if (G.screen !== 'duel' || G.turn !== 'player' || G.busy || G.help || G.paused) return false;
  const p = G.player;
  const card = p.hand[index];
  if (!card) return false;
  const def = CARDS[card.id];
  if (def.cost > p.energy) {
    sfx.denied();
    floater(640, 448, 'Not enough Lanterns!', '#ff8a7a', 26);
    return false;
  }
  p.energy -= def.cost;
  p.hand.splice(index, 1);
  p.discard.push(card);
  G.stats.cards++;

  // Chain: repeating a suit builds Resonance (+1 effect per link, max +3).
  // Kindling: three different suits in one turn draws a card + a Lantern.
  if (G.chain.lastSuit === def.suit) G.chain.count++;
  else { G.chain.lastSuit = def.suit; G.chain.count = 1; }
  G.chain.suits.add(def.suit);
  const bonus = clamp(G.chain.count - 1, 0, 3);
  G.stats.bestChain = Math.max(G.stats.bestChain, G.chain.count);
  if (bonus > 0) {
    G.score += bonus * 40;
    floater(640, 392, `RESONANCE ×${G.chain.count}  +${bonus}`, SUITS[def.suit].color, 28);
    sfx.chain(G.chain.count);
  }
  logLine(`You play ${def.name}${bonus ? ` (Resonance +${bonus})` : ''}.`, SUITS[def.suit].pale);
  G.flying = { id: card.id, x: handCardX(index, p.hand.length + 1), y: 590,
               tx: 640, ty: 318, born: G.time, life: 0.42 };
  sfx.play();
  resolveCard(p, G.opp, card, bonus, true);

  if (!G.chain.kindled && G.chain.suits.size >= 3) {
    G.chain.kindled = true;
    G.stats.kindlings++;
    G.score += 150;
    p.energy += 1;
    drawCards(p, 1, 'You');
    banner('KINDLING!', 'Three suits in one turn: +1 Lantern, draw 1, +150', '#ffb35c');
    burst(640, 318, '#ffb35c', 36, 260);
    sfx.chain(3);
    logLine('KINDLING! Three suits catch light together.', '#ffb35c');
  }
  G.selected = clamp(G.selected, 0, Math.max(0, p.hand.length - 1));
  refreshIntent();
  checkEnd();
  return true;
}

function endPlayerTurn() {
  if (G.screen !== 'duel' || G.turn !== 'player' || G.busy) return;
  const p = G.player, opp = G.opp;
  p.discard.push(...p.hand); p.hand = [];
  if (p.weak > 0) p.weak--;
  G.turn = 'opp'; G.busy = true;
  G.chain = { lastSuit: null, count: 0, suits: new Set(), kindled: false };
  banner(`${G.oppDef.name.split(' ').slice(-1)[0]}'s turn`, 'Watch the telegraphed hand…', G.oppDef.hue);
  logLine(`— ${G.oppDef.name} acts —`, G.oppDef.hue);
  sfx.flip();

  // Start of opponent turn: shield fades, Ash ticks, lanterns refill.
  schedule(0.85, () => {
    opp.shield = 0;
    if (opp.poison > 0) {
      opp.hp -= opp.poison;
      floater(175, 96, `Ash -${opp.poison}`, '#a7e8b0', 30);
      logLine(`Ash burns ${G.oppDef.name} for ${opp.poison}.`, '#a7e8b0');
      G.score += opp.poison * 10; G.stats.dealt += opp.poison;
      opp.poison = Math.max(0, opp.poison - 1);
      sfx.poison();
      if (checkEnd()) return;
    }
    opp.energy = opp.maxEnergy;
    playOpponentCards(0);
  });
}

function playOpponentCards(step) {
  const opp = G.opp;
  const nextUid = opp.planned[step];
  const index = opp.hand.findIndex((c) => c.uid === nextUid);
  if (index === -1) { schedule(0.55, startPlayerTurn); return; }
  const card = opp.hand[index];
  const def = CARDS[card.id];
  if (def.cost > opp.energy) { playOpponentCards(step + 1); return; }
  opp.energy -= def.cost;
  opp.hand.splice(index, 1);
  opp.discard.push(card);
  G.flying = { id: card.id, x: oppCardX(index), y: 128, tx: 640, ty: 318,
               born: G.time, life: 0.45 };
  logLine(`${G.oppDef.name} plays ${def.name}.`, SUITS[def.suit].pale);
  sfx.play();
  resolveCard(opp, G.player, card, 0, false);
  if (checkEnd()) return;
  schedule(0.85, () => playOpponentCards(step + 1));
}

function startPlayerTurn() {
  const p = G.player, opp = G.opp;
  opp.discard.push(...opp.hand); opp.hand = [];
  if (opp.weak > 0) opp.weak--;
  p.shield = 0;
  if (p.poison > 0) {
    p.hp -= p.poison;
    floater(175, 472, `Ash -${p.poison}`, '#a7e8b0', 30);
    logLine(`Ash burns you for ${p.poison}.`, '#a7e8b0');
    G.stats.taken += p.poison;
    p.poison = Math.max(0, p.poison - 1);
    sfx.poison();
    if (checkEnd()) return;
  }
  p.energy = p.maxEnergy;
  G.stats.turns++;
  drawCards(p, 5, 'You');
  drawCards(opp, 5, G.oppDef.name);
  G.turn = 'player'; G.busy = false;
  G.chain = { lastSuit: null, count: 0, suits: new Set(), kindled: false };
  G.selected = 0;
  planOpponent();
  banner('Your turn', 'Read the INTENT. Chain suits. Counter.', '#ffd166');
  sfx.turn();
}

// ----------------------------------------------------------------- boons ---
function offerBoons() {
  G.boonChoices = rng.shuffle(BOONS).slice(0, 3);
  G.screen = 'boon';
  sfx.boon();
}

function takeBoon(index) {
  const boon = G.boonChoices[index];
  if (!boon || G.screen !== 'boon') return;
  const p = G.player;
  if (boon.id === 'heal') p.hp = Math.min(p.maxHp, p.hp + 14);
  if (boon.id === 'vitality') { p.maxHp += 8; p.hp += 8; }
  if (boon.id === 'strength') G.baseStrength += 1;
  if (boon.id === 'lantern') G.bonusEnergy += 1;
  if (boon.card) G.deckList.push(boon.card);
  logLine(`Boon taken: ${boon.name}.`, '#ffd166');
  sfx.boon();
  startDuel(G.duelIndex + 1);
}

// -------------------------------------------------------------- geometry ---
function handCardX(index, count) {
  const spacing = count > 5 ? 118 : 124;
  const total = spacing * (count - 1);
  return 690 - total / 2 + index * spacing;
}
function oppCardX(index) { return 392 + index * 108; }

// ------------------------------------------------------------ draw tools ---
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size, color, align = 'center', weight = 'bold') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function wrap(str, x, y, maxW, size, color, lineH = size + 4) {
  ctx.font = `bold ${size}px ${FONT}`;
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(line, x, yy, size, color); yy += lineH; line = word;
    } else line = trial;
  }
  if (line) text(line, x, yy, size, color);
  return yy;
}
function button(x, y, w, h, label, action, fill = '#8a4b1f', size = 21) {
  G.buttons.push({ x, y, w, h, action });
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, fill); grad.addColorStop(1, '#4a2a12');
  rr(x, y, w, h, 14); ctx.fillStyle = grad; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = '#ffd166'; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, size, '#fff3d6');
}

// Suit glyphs: shape + colour, never text alone.
function drawSuit(shape, x, y, s, color) {
  ctx.save(); ctx.translate(x, y); ctx.fillStyle = color; ctx.strokeStyle = color;
  ctx.beginPath();
  if (shape === 'flame') {
    ctx.moveTo(0, -s);
    ctx.bezierCurveTo(s * 0.9, -s * 0.2, s * 0.7, s * 0.5, 0, s);
    ctx.bezierCurveTo(-s * 0.7, s * 0.5, -s * 0.9, -s * 0.2, 0, -s);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.arc(0, s * 0.35, s * 0.34, 0, Math.PI * 2); ctx.fill();
  } else if (shape === 'drop') {
    ctx.moveTo(0, -s);
    ctx.bezierCurveTo(s * 0.85, s * 0.1, s * 0.65, s, 0, s);
    ctx.bezierCurveTo(-s * 0.65, s, -s * 0.85, s * 0.1, 0, -s);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.beginPath(); ctx.arc(-s * 0.25, s * 0.3, s * 0.2, 0, Math.PI * 2); ctx.fill();
  } else if (shape === 'leaf') {
    ctx.moveTo(0, -s);
    ctx.bezierCurveTo(s, -s * 0.4, s * 0.6, s * 0.8, 0, s);
    ctx.bezierCurveTo(-s * 0.6, s * 0.8, -s, -s * 0.4, 0, -s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = Math.max(1.5, s * 0.12);
    ctx.beginPath(); ctx.moveTo(0, -s * 0.8); ctx.lineTo(0, s * 0.85); ctx.stroke();
  } else { // crescent
    ctx.arc(0, 0, s, Math.PI * 0.32, Math.PI * 1.68);
    ctx.bezierCurveTo(-s * 0.15, -s * 0.45, -s * 0.15, s * 0.45, Math.cos(Math.PI * 0.32) * s, Math.sin(Math.PI * 0.32) * s);
    ctx.fill();
    ctx.beginPath(); ctx.arc(s * 0.55, -s * 0.55, s * 0.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawLantern(x, y, s, lit, hue = '#ffb35c') {
  ctx.save(); ctx.translate(x, y);
  if (lit) {
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, s * 3.2);
    glow.addColorStop(0, 'rgba(255,190,90,.5)'); glow.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, s * 3.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#2b1c10'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -s * 1.5); ctx.lineTo(0, -s * 0.95); ctx.stroke();
  rr(-s * 0.62, -s * 0.95, s * 1.24, s * 1.9, s * 0.3);
  ctx.fillStyle = lit ? hue : '#3a3348'; ctx.fill();
  ctx.strokeStyle = '#17102a'; ctx.lineWidth = 2; ctx.stroke();
  if (lit) drawSuit('flame', 0, 0, s * 0.55, '#c1441e');
  ctx.restore();
}

// ----------------------------------------------------------------- cards ---
function cardMainValue(def) {
  if (def.dmg) return def.hits ? `${def.dmg}×${def.hits}` : `${def.dmg}`;
  if (def.shield) return `${def.shield}`;
  if (def.poison) return `${def.poison}`;
  if (def.heal) return `${def.heal}`;
  if (def.draw) return `+${def.draw}`;
  if (def.energy) return `+${def.energy}`;
  if (def.strength) return `+${def.strength}`;
  return '·';
}

function drawCard(cx, cy, w, h, id, opts = {}) {
  const def = CARDS[id], suit = SUITS[def.suit];
  const x = cx - w / 2, y = cy - h / 2;
  ctx.save();
  if (opts.rot) { ctx.translate(cx, cy); ctx.rotate(opts.rot); ctx.translate(-cx, -cy); }
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = opts.lift ? 22 : 10;
  ctx.shadowOffsetY = opts.lift ? 12 : 5;
  rr(x, y, w, h, 13);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, suit.pale); grad.addColorStop(0.42, '#fffaf0'); grad.addColorStop(1, '#f3e6cf');
  ctx.fillStyle = grad; ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.lineWidth = opts.planned ? 5 : 3;
  ctx.strokeStyle = opts.planned ? '#ffd166' : suit.dark; ctx.stroke();
  // suit banner
  ctx.save(); rr(x, y, w, h, 13); ctx.clip();
  ctx.fillStyle = suit.color; ctx.fillRect(x, y, w, h * 0.30);
  ctx.fillStyle = 'rgba(255,255,255,.18)';
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(x + w * (0.2 + i * 0.22), y + h * 0.3, w * 0.13, 0, Math.PI); ctx.fill(); }
  ctx.restore();
  drawSuit(suit.shape, cx, y + h * 0.155, h * 0.105, '#ffffff');
  // cost gem (lanterns)
  ctx.beginPath(); ctx.arc(x + 17, y + 17, 15, 0, Math.PI * 2);
  ctx.fillStyle = opts.affordable === false ? '#6b6478' : '#f2b544'; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = '#6b4a10'; ctx.stroke();
  text(`${def.cost}`, x + 17, y + 18, 19, '#3a2703');
  text('☾', x + 30, y + 8, 13, '#6b4a10');
  // big readable value
  text(cardMainValue(def), x + w - 24, y + 20, w > 115 ? 27 : 22, '#ffffff');
  // name + rules text
  const nameSize = w > 115 ? 15.5 : 13.5;
  wrap(def.name, cx, y + h * 0.40, w - 14, nameSize, '#2b1c10', nameSize + 3);
  wrap(def.text, cx, y + h * 0.60, w - 16, w > 115 ? 14.5 : 12, '#4a3826', (w > 115 ? 14.5 : 12) + 4);
  text(`${suit.name.toUpperCase()}${def.rare ? ' · RARE' : ''}`, cx, y + h - 13, 10.5, suit.dark);
  if (opts.keyLabel) {
    ctx.beginPath(); ctx.arc(x + w - 15, y + h - 15, 11, 0, Math.PI * 2);
    ctx.fillStyle = '#241a3d'; ctx.fill();
    text(opts.keyLabel, x + w - 15, y + h - 14, 13, '#ffd166');
  }
  if (opts.dim) { rr(x, y, w, h, 13); ctx.fillStyle = 'rgba(24,16,40,.45)'; ctx.fill(); }
  if (opts.planned) text('▼ INTENT', cx, y - 13, 13, '#ffd166');
  ctx.restore();
}

function drawCardBack(cx, cy, w, h, hue) {
  const x = cx - w / 2, y = cy - h / 2;
  rr(x, y, w, h, 12); ctx.fillStyle = '#2b2145'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = hue; ctx.stroke();
  rr(x + 8, y + 8, w - 16, h - 16, 9);
  ctx.strokeStyle = 'rgba(255,209,102,.55)'; ctx.lineWidth = 1.6; ctx.stroke();
  drawLantern(cx, cy, Math.min(w, h) * 0.26, true, hue);
}

// -------------------------------------------------------------- portraits --
function drawPortrait(cx, cy, r, def, isPlayer) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
  ctx.fillStyle = '#17102a'; ctx.fill();
  ctx.lineWidth = 3.5; ctx.strokeStyle = isPlayer ? '#ffd166' : def.hue; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  const bg = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  bg.addColorStop(0, isPlayer ? '#3d2c63' : def.hue);
  bg.addColorStop(1, '#17102a');
  ctx.fillStyle = bg; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  const skin = isPlayer ? '#f2c29b' : def.skin;
  const hair = isPlayer ? '#2b1c10' : def.hair;
  // shoulders / coat
  ctx.fillStyle = isPlayer ? '#274156' : '#241a3d';
  ctx.beginPath(); ctx.ellipse(cx, cy + r * 1.05, r * 0.85, r * 0.62, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = isPlayer ? '#ffd166' : def.hue;
  ctx.beginPath(); ctx.moveTo(cx - r * 0.28, cy + r * 0.55); ctx.lineTo(cx, cy + r * 1.1);
  ctx.lineTo(cx + r * 0.28, cy + r * 0.55); ctx.closePath(); ctx.fill();
  // face
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.ellipse(cx, cy - r * 0.05, r * 0.46, r * 0.56, 0, 0, Math.PI * 2); ctx.fill();
  // hair / hood
  ctx.fillStyle = hair;
  ctx.beginPath(); ctx.ellipse(cx, cy - r * 0.48, r * 0.52, r * 0.34, 0, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillRect(cx - r * 0.52, cy - r * 0.5, r * 0.18, r * 0.75);
  ctx.fillRect(cx + r * 0.34, cy - r * 0.5, r * 0.18, r * 0.75);
  // eyes + brows + mouth
  ctx.fillStyle = '#241a1a';
  ctx.beginPath(); ctx.arc(cx - r * 0.18, cy - r * 0.08, r * 0.055, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + r * 0.18, cy - r * 0.08, r * 0.055, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = hair; ctx.lineWidth = Math.max(2, r * 0.05); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx - r * 0.28, cy - r * 0.22); ctx.lineTo(cx - r * 0.08, cy - r * 0.17); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx + r * 0.28, cy - r * 0.22); ctx.lineTo(cx + r * 0.08, cy - r * 0.17); ctx.stroke();
  ctx.strokeStyle = '#8a4b3a';
  ctx.beginPath(); ctx.arc(cx, cy + r * 0.22, r * 0.16, isPlayer ? 0.25 : 3.4, isPlayer ? Math.PI - 0.25 : 5.9); ctx.stroke();
  if (!isPlayer && G.duelIndex === 4) { // Odo's white beard
    ctx.fillStyle = '#e8e3d5';
    ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.52, r * 0.34, r * 0.42, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  drawLantern(cx + r * 0.92, cy + r * 0.55, r * 0.34, true, isPlayer ? '#ffb35c' : def.hue);
}

function statusChips(fighter, x, y) {
  const chips = [];
  if (fighter.shield > 0) chips.push([`🛡 ${fighter.shield}`, '#2e86ab']);
  if (fighter.poison > 0) chips.push([`☣ Ash ${fighter.poison}`, '#4c956c']);
  if (fighter.weak > 0) chips.push([`Weak ${fighter.weak}`, '#7a5fa8']);
  if (fighter.strength > 0) chips.push([`⚔ +${fighter.strength}`, '#b23a48']);
  let cx = x;
  for (const [label, color] of chips) {
    ctx.font = `bold 14px ${FONT}`;
    const w = ctx.measureText(label).width + 18;
    rr(cx, y - 12, w, 24, 12); ctx.fillStyle = color; ctx.fill();
    text(label, cx + w / 2, y + 1, 14, '#ffffff');
    cx += w + 7;
  }
  if (chips.length === 0) text('no effects', x + 34, y + 1, 13, 'rgba(232,220,192,.45)');
}

function hpBar(x, y, w, fighter, color) {
  rr(x, y, w, 20, 10); ctx.fillStyle = 'rgba(10,6,20,.75)'; ctx.fill();
  const frac = clamp(fighter.hp / fighter.maxHp, 0, 1);
  if (frac > 0) {
    rr(x + 2, y + 2, (w - 4) * frac, 16, 8);
    const grad = ctx.createLinearGradient(x, y, x + w, y);
    grad.addColorStop(0, color); grad.addColorStop(1, frac < 0.3 ? '#ff5a4a' : '#ffd166');
    ctx.fillStyle = grad; ctx.fill();
  }
  text(`♥ ${Math.max(0, fighter.hp)} / ${fighter.maxHp}`, x + w / 2, y + 11, 15, '#ffffff');
}

// --------------------------------------------------------------- scenery ---
function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#17102a'); sky.addColorStop(0.55, '#241a3d'); sky.addColorStop(1, '#120e1e');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  // stars (fixed pattern, gentle twinkle)
  for (let i = 0; i < 90; i++) {
    const sx = (i * 173) % W, sy = (i * 97) % 300;
    ctx.globalAlpha = 0.25 + 0.35 * Math.abs(Math.sin(G.time * 0.7 + i));
    ctx.fillStyle = '#f6ead2';
    ctx.beginPath(); ctx.arc(sx, sy, i % 5 === 0 ? 2 : 1.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  drawSuit('crescent', 1215, 42, 26, '#f2d492');
  // the great table: wood rim, teal felt, stitched ring
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
  rr(14, 50, W - 28, H - 64, 34);
  const wood = ctx.createLinearGradient(0, 50, 0, H);
  wood.addColorStop(0, '#5b3a22'); wood.addColorStop(1, '#38220f');
  ctx.fillStyle = wood; ctx.fill();
  ctx.restore();
  rr(30, 64, W - 60, H - 92, 26);
  const felt = ctx.createRadialGradient(640, 360, 80, 640, 360, 760);
  felt.addColorStop(0, '#1f5c55'); felt.addColorStop(0.6, '#17463f'); felt.addColorStop(1, '#0f332e');
  ctx.fillStyle = felt; ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,.35)'; ctx.lineWidth = 2; ctx.setLineDash([8, 7]);
  ctx.beginPath(); ctx.ellipse(640, 360, 470, 252, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  // hanging lanterns along the top rim
  for (let i = 0; i < 9; i++) {
    const lx = 90 + i * 137;
    const sway = Math.sin(G.time * 0.9 + i * 1.3) * 3;
    drawLantern(lx + sway, 78, 13, i <= G.duelIndex + 3, i % 2 ? '#ffb35c' : '#f2d492');
  }
}

function drawTopBar() {
  text('EMBER & ASH', 96, 26, 21, '#ffd166', 'left');
  text('The Nine-Lantern Duel', 250, 27, 15, '#cbb8e8', 'left', 'normal');
  // ladder lanterns
  for (let i = 0; i < OPPONENTS.length; i++) {
    const lit = i < G.stats.duelsWon || i === G.duelIndex || G.screen === 'victory';
    drawLantern(560 + i * 42, 26, 11, lit, OPPONENTS[i].hue);
    if (i === G.duelIndex && G.screen === 'duel') {
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(560 + i * 42, 26, 17, 0, Math.PI * 2); ctx.stroke();
    }
  }
  text(`SCORE ${G.score}`, 1010, 26, 21, '#ffffff', 'right');
  button(1030, 8, 104, 36, isMuted() ? '♪ OFF (M)' : '♪ ON (M)', () => { setMuted(!isMuted()); }, '#3d2c63', 15);
  button(1146, 8, 104, 36, '? HELP (H)', () => { G.help = !G.help; }, '#3d2c63', 15);
}

function drawFighterPanel(x, y, w, fighter, name, sub, def, isPlayer) {
  rr(x, y, w, 126, 16);
  ctx.fillStyle = 'rgba(18,12,34,.82)'; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = isPlayer ? '#ffd166' : def.hue; ctx.stroke();
  drawPortrait(x + 52, y + 56, 40, def, isPlayer);
  text(name, x + 104, y + 26, w > 280 ? 19 : 17, '#fff3d6', 'left');
  text(sub, x + 104, y + 48, 13.5, '#cbb8e8', 'left', 'normal');
  hpBar(x + 104, y + 60, w - 120, fighter, isPlayer ? '#e4572e' : def.hue);
  statusChips(fighter, x + 104, y + 102);
  if (isPlayer) {
    for (let i = 0; i < Math.max(fighter.maxEnergy, fighter.energy); i++) {
      drawLantern(x + 26 + i * 30, y + 108, 10, i < fighter.energy, '#ffb35c');
    }
  }
}

function drawIntentPanel() {
  const opp = G.opp, it = opp.intent;
  const x = 922, y = 96, w = 328, h = 126;
  rr(x, y, w, h, 16);
  ctx.fillStyle = 'rgba(64,18,24,.88)'; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = '#ff8a7a'; ctx.stroke();
  text('⚠ INTENT — their next turn', x + w / 2, y + 24, 18, '#ffb3a0');
  const parts = [];
  if (it.dmg) parts.push(`⚔ ${it.dmg} damage`);
  if (it.poison) parts.push(`☣ ${it.poison} Ash`);
  if (it.shield) parts.push(`🛡 ${it.shield} shield`);
  if (it.heal) parts.push(`♥ heal ${it.heal}`);
  if (it.weak) parts.push(`Weak ${it.weak}`);
  if (it.strength) parts.push(`⚔ +${it.strength} Str`);
  wrap(parts.length ? parts.join('   ·   ') : 'They hesitate… nothing planned.',
       x + w / 2, y + 56, w - 30, 19, '#ffffff', 25);
  const lethal = it.dmg >= G.player.hp + G.player.shield;
  text(lethal ? '☠ LETHAL unless you shield or heal!'
              : `${it.count} glowing card${it.count === 1 ? '' : 's'} will be played`,
       x + w / 2, y + h - 20, 15, lethal ? '#ff5a4a' : '#e8dcc0');
}

function drawChainMeter() {
  const x = 498, y = 448;
  rr(x, y, 384, 44, 22);
  ctx.fillStyle = 'rgba(18,12,34,.82)'; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = G.chain.kindled ? '#ffb35c' : 'rgba(255,209,102,.5)'; ctx.stroke();
  text(G.chain.count > 1 ? `RESONANCE ×${G.chain.count}` : 'CHAIN', x + 82, y + 23, 16, '#ffd166');
  const suits = ['ember', 'tide', 'thorn', 'moon'];
  suits.forEach((s, i) => {
    const lit = G.chain.suits.has(s);
    ctx.globalAlpha = lit ? 1 : 0.28;
    drawSuit(SUITS[s].shape, x + 176 + i * 32, y + 22, 13, SUITS[s].color);
    ctx.globalAlpha = 1;
  });
  text(G.chain.kindled ? 'KINDLED ✓' : '3 suits = KINDLING', x + 326, y + 23, 13.5,
       G.chain.kindled ? '#ffb35c' : '#e8dcc0');
}

function drawDuel() {
  const p = G.player, opp = G.opp;
  // opponent row
  drawFighterPanel(24, 96, 330, opp, G.oppDef.name, G.oppDef.title, G.oppDef, false);
  opp.hand.forEach((card, i) => {
    const planned = opp.planned.includes(card.uid);
    drawCard(oppCardX(i), 166, 100, 140, card.id,
      { planned, dim: !planned && G.turn === 'player' });
  });
  drawIntentPanel();

  // centre: log, last played / emblem, piles
  rr(24, 238, 330, 196, 16);
  ctx.fillStyle = 'rgba(18,12,34,.72)'; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,209,102,.4)'; ctx.stroke();
  text('DUEL LOG', 44, 258, 14, '#ffd166', 'left');
  G.log.slice(-6).forEach((line, i) => {
    ctx.font = `14px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = line.color;
    const str = line.text.length > 44 ? `${line.text.slice(0, 43)}…` : line.text;
    ctx.fillText(str, 44, 284 + i * 25);
  });

  // centre emblem / last played card
  ctx.beginPath(); ctx.arc(640, 336, 104, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(18,12,34,.55)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,.45)'; ctx.lineWidth = 2; ctx.stroke();
  if (G.lastPlayed) {
    drawCard(640, 348, 108, 152, G.lastPlayed.id, {});
  } else {
    drawLantern(640, 322, 34, true);
    text('VS', 640, 392, 30, '#ffd166');
  }

  // piles + turn state (right)
  drawCardBack(968, 320, 84, 118, '#ffd166');
  text(`your deck ${p.deck.length}`, 968, 396, 14, '#e8dcc0');
  drawCardBack(1078, 320, 84, 118, G.oppDef.hue);
  text(`their deck ${opp.deck.length}`, 1078, 396, 14, '#e8dcc0');
  rr(1152, 262, 100, 116, 14);
  ctx.fillStyle = 'rgba(18,12,34,.72)'; ctx.fill();
  text('ASH PILE', 1202, 286, 13, '#cbb8e8');
  text(`${p.discard.length + opp.discard.length}`, 1202, 320, 30, '#ffffff');
  text('cards spent', 1202, 352, 12.5, '#e8dcc0');

  rr(448, 240, 384, 34, 17);
  ctx.fillStyle = 'rgba(18,12,34,.85)'; ctx.fill();
  ctx.lineWidth = 1.8; ctx.strokeStyle = 'rgba(255,209,102,.55)'; ctx.stroke();
  text(G.turn === 'player' ? '✦ YOUR TURN — click a card, or keys 1–7' : '…their turn…',
       640, 258, 16.5, G.turn === 'player' ? '#ffd166' : '#cbb8e8');

  drawChainMeter();

  // player row
  drawFighterPanel(24, 500, 300, p, 'You — Keeper',
    `Deck ${G.deckList.length} cards · Duel ${G.duelIndex + 1} of 5`, G.oppDef, true);
  G.cardHits = [];
  const n = p.hand.length;
  const drawOrder = p.hand.map((_, i) => i)
    .sort((a, b) => (a === G.hover || a === G.selected ? 1 : 0) -
                    (b === G.hover || b === G.selected ? 1 : 0));
  for (const i of drawOrder) {
    const card = p.hand[i];
    const def = CARDS[card.id];
    const hovered = G.hover === i || G.selected === i;
    const cx = handCardX(i, n);
    const cy = hovered && G.turn === 'player' ? 572 : 598;
    const rot = (i - (n - 1) / 2) * 0.028;
    drawCard(cx, cy, 132, 186, card.id, {
      rot: hovered ? 0 : rot, lift: hovered,
      affordable: def.cost <= p.energy,
      dim: def.cost > p.energy || G.turn !== 'player',
      keyLabel: `${i + 1}`,
    });
    G.cardHits.push({ x: cx - 66, y: cy - 93, w: 132, h: 186, index: i });
  }
  if (n === 0 && G.turn === 'player') {
    text('Hand empty — end your turn (E).', 640, 600, 20, '#e8dcc0');
  }
  const canEnd = G.turn === 'player' && !G.busy;
  button(1052, 500, 204, 66, canEnd ? 'END TURN ▸ (E)' : 'WAIT…',
    () => endPlayerTurn(), canEnd ? '#b23a48' : '#4a4458', 21);
  text(`Lanterns ${p.energy}/${p.maxEnergy}`, 1154, 592, 17, '#ffd166');
  text('Arrows + Enter also play', 1154, 618, 13, 'rgba(232,220,192,.7)');
  text(`Turn ${G.stats.turns + 1}`, 1154, 642, 13, 'rgba(232,220,192,.7)');
}

// ----------------------------------------------------------- other screens -
function drawTitle() {
  // fanned showcase cards
  const showcase = ['wildfireWaltz', 'tidalWall', 'venomGarden', 'cometWish', 'kilnHammer'];
  showcase.forEach((id, i) => {
    drawCard(300 + i * 170, 492 + Math.abs(i - 2) * 12, 140, 196, id,
      { rot: (i - 2) * 0.09, lift: i === 2 });
  });
  text('EMBER & ASH', 640, 128, 84, '#ffd166');
  text('T H E   N I N E - L A N T E R N   D U E L', 640, 182, 24, '#f6ead2');
  wrap('Five lantern-keepers guard the ninth flame. Their hands lie face-up and ' +
       'their next turn glows as INTENT — read it, counter it, and chain Ember, ' +
       'Tide, Thorn and Moon into a Kindling.',
       640, 228, 880, 20, '#e8dcc0', 27);
  // ladder list
  OPPONENTS.forEach((opp, i) => {
    const x = 180 + i * 230;
    drawPortrait(x, 314, 28, opp, false);
    wrap(opp.name, x, 356, 210, 15, '#fff3d6', 18);
    text(`♥ ${opp.hp}`, x, 380, 14, opp.hue);
  });
  button(450, 616, 380, 60, '▶  LIGHT THE FIRST LANTERN', () => { sfx.unlock(); startRun(); }, '#b23a48', 20);
  text('Enter to start · H help · M mute · ?seed=word for repeatable decks', 640, 700, 15, 'rgba(232,220,192,.75)');
}

function drawBoon() {
  text('DUEL WON!', 640, 128, 56, '#ffd166');
  text(`${G.oppDef.name} is snuffed out. Choose one boon before the next lantern:`,
       640, 176, 21, '#f6ead2');
  text(`Your life ♥ ${G.player.hp}/${G.player.maxHp} carries on — mend it or grow stronger.`,
       640, 208, 17, '#cbb8e8');
  G.boonChoices.forEach((boon, i) => {
    const cx = 340 + i * 300, cy = 420;
    G.buttons.push({ x: cx - 128, y: cy - 150, w: 256, h: 300, action: () => takeBoon(i) });
    rr(cx - 128, cy - 150, 256, 300, 20);
    const grad = ctx.createLinearGradient(cx, cy - 150, cx, cy + 150);
    grad.addColorStop(0, '#3d2c63'); grad.addColorStop(1, '#241a3d');
    ctx.fillStyle = grad; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#ffd166'; ctx.stroke();
    drawLantern(cx, cy - 92, 30, true);
    text(boon.icon, cx, cy - 92, 34, '#3a2703');
    wrap(boon.name, cx, cy - 18, 226, 23, '#fff3d6', 27);
    wrap(boon.text, cx, cy + 52, 216, 18, '#e8dcc0', 24);
    if (boon.card) drawCard(cx, cy + 118, 74, 104, boon.card, {});
    text(`press ${i + 1}`, cx, cy + 132, 14, '#cbb8e8');
  });
}

function statRows() {
  const s = G.stats;
  return [
    ['Final score', `${G.score}`],
    ['Duels won', `${s.duelsWon} of 5`],
    ['Damage dealt', `${s.dealt}`],
    ['Damage taken', `${s.taken}`],
    ['Cards played', `${s.cards}`],
    ['Best Resonance chain', `×${Math.max(1, s.bestChain)}`],
    ['Kindlings lit', `${s.kindlings}`],
    ['Life remaining', `♥ ${Math.max(0, G.player.hp)}/${G.player.maxHp}`],
  ];
}

function drawVictoryScreen() {
  for (let i = 0; i < 9; i++) drawLantern(190 + i * 112, 150 + (i % 2) * 26, 26, true,
    ['#ffb35c', '#f2d492', '#ff8a7a'][i % 3]);
  text('🏆  THE NINTH LANTERN IS YOURS!', 640, 258, 50, '#ffd166');
  text('All five keepers snuffed. The night market glows because of you.',
       640, 304, 21, '#f6ead2');
  rr(440, 336, 400, 252, 18);
  ctx.fillStyle = 'rgba(18,12,34,.85)'; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = '#ffd166'; ctx.stroke();
  statRows().forEach(([label, value], i) => {
    text(label, 478, 368 + i * 27, 17, '#e8dcc0', 'left');
    text(value, 802, 368 + i * 27, 17, '#ffd166', 'right');
  });
  button(490, 614, 300, 60, '↻  DUEL AGAIN (R)', () => startRun(), '#b23a48', 21);
}

function drawLossScreen() {
  ctx.fillStyle = 'rgba(10,6,18,.45)'; ctx.fillRect(0, 0, W, H);
  drawLantern(640, 168, 40, false);
  text('YOUR LANTERN GOES DARK', 640, 268, 52, '#ff8a7a');
  wrap(`${G.oppDef.name} keeps the flame this time. ${G.oppDef.taunt}`,
       640, 322, 820, 21, '#f6ead2', 28);
  text('Tip: their INTENT glows before they act — shield the big number, ' +
       'weaken the hammer, race the Ash.', 640, 384, 17, '#cbb8e8');
  rr(440, 416, 400, 168, 18);
  ctx.fillStyle = 'rgba(18,12,34,.85)'; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = '#ff8a7a'; ctx.stroke();
  statRows().slice(0, 6).forEach(([label, value], i) => {
    text(label, 478, 444 + i * 24, 16, '#e8dcc0', 'left');
    text(value, 802, 444 + i * 24, 16, '#ffb3a0', 'right');
  });
  button(490, 614, 300, 60, '↻  RELIGHT & RETRY (R)', () => startRun(), '#b23a48', 21);
}

function drawHelp() {
  ctx.fillStyle = 'rgba(10,6,18,.78)'; ctx.fillRect(0, 0, W, H);
  rr(240, 84, 800, 552, 22);
  ctx.fillStyle = '#241a3d'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = '#ffd166'; ctx.stroke();
  text('HOW TO DUEL', 640, 128, 36, '#ffd166');
  const lines = [
    ['Goal', 'Snuff all five lantern-keepers. Your life carries between duels; pick a boon after each win.'],
    ['Your turn', '3 Lanterns (☾) to spend, draw 5. Click a card or press 1–7. E ends the turn; your hand is discarded.'],
    ['Read them', 'The opponent hand is face-up. Glowing cards + the red INTENT panel show exactly what hits you next.'],
    ['Shield', 'Blocks damage, then fades at the start of your next turn. Time it against the INTENT number.'],
    ['Ash ☣', 'Poison: ticks at the start of the victim\'s turn, then drops by 1. Shield does not stop it.'],
    ['Weak / Strength', 'Weak cuts attacks by a quarter. Strength adds to every hit, even Twin Sparks.'],
    ['Resonance', 'Repeat a suit in one turn: each link adds +1 to damage, shield and healing (max +3).'],
    ['Kindling', 'Play 3 different suits in one turn: +1 Lantern, draw 1, +150 score. Once per turn.'],
    ['Suits', 'Ember ♨ heat · Tide 💧 shield & flow · Thorn ❀ Ash · Moon ☾ lanterns & mending.'],
    ['Keys', '1–7 play · Arrows+Enter play · E end turn · H help · P pause · M mute · R restart.'],
  ];
  lines.forEach(([head, body], i) => {
    text(head, 292, 176 + i * 43, 17, '#ffd166', 'left');
    ctx.font = `16px ${FONT}`; ctx.textAlign = 'left'; ctx.fillStyle = '#f6ead2';
    const words = body.split(' '); let line = '', yy = 176 + i * 43;
    for (const word of words) {
      if (ctx.measureText(`${line} ${word}`).width > 560 && line) {
        ctx.fillText(line, 452, yy); yy += 20; line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    ctx.fillText(line, 452, yy);
  });
  button(540, 578, 200, 44, 'CLOSE (H)', () => { G.help = false; }, '#3d2c63', 17);
}

function drawFx() {
  // flying card
  if (G.flying) {
    const f = G.flying;
    const t = clamp((G.time - f.born) / f.life, 0, 1);
    const ease = 1 - Math.pow(1 - t, 3);
    const x = f.x + (f.tx - f.x) * ease;
    const y = f.y + (f.ty - f.y) * ease - Math.sin(t * Math.PI) * 70;
    const scale = 1 - t * 0.25;
    drawCard(x, y, 120 * scale, 168 * scale, f.id, { rot: (1 - t) * 0.35, lift: true });
    if (t >= 1) G.flying = null;
  }
  for (const pt of G.particles) {
    const age = G.time - pt.born;
    if (age > pt.life) continue;
    ctx.globalAlpha = 1 - age / pt.life;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x + pt.vx * age, pt.y + pt.vy * age + 160 * age * age, pt.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  G.particles = G.particles.filter((pt) => G.time - pt.born <= pt.life);
  for (const fl of G.floaters) {
    const age = G.time - fl.born;
    if (age > fl.life) continue;
    ctx.globalAlpha = 1 - Math.max(0, age - fl.life * 0.55) / (fl.life * 0.45);
    ctx.font = `bold ${fl.size}px ${FONT}`; ctx.textAlign = 'center';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(18,12,34,.85)';
    const yy = fl.y - age * 46;
    ctx.strokeText(fl.text, fl.x, yy);
    ctx.fillStyle = fl.color; ctx.fillText(fl.text, fl.x, yy);
  }
  ctx.globalAlpha = 1;
  G.floaters = G.floaters.filter((fl) => G.time - fl.born <= fl.life);
  if (G.banner && G.time < G.banner.until) {
    const left = G.banner.until - G.time;
    ctx.globalAlpha = clamp(left / 0.35, 0, 1);
    rr(370, 372, 540, G.banner.sub ? 62 : 48, 18);
    ctx.fillStyle = 'rgba(18,12,34,.88)'; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = G.banner.color; ctx.stroke();
    text(G.banner.text, 640, G.banner.sub ? 394 : 397, 28, G.banner.color);
    if (G.banner.sub) text(G.banner.sub, 640, 420, 15, '#f6ead2');
    ctx.globalAlpha = 1;
  }
}

function render() {
  G.buttons = [];
  ctx.save();
  if (G.shake > 0.2) {
    ctx.translate((rng.next() - 0.5) * G.shake, (rng.next() - 0.5) * G.shake);
    G.shake *= 0.82;
  }
  drawBackground();
  if (G.screen === 'title') drawTitle();
  else if (G.screen === 'duel') drawDuel();
  else if (G.screen === 'boon') { drawDuel(); ctx.fillStyle = 'rgba(10,6,18,.72)'; ctx.fillRect(0, 0, W, H); drawBoon(); }
  else if (G.screen === 'victory') drawVictoryScreen();
  else if (G.screen === 'loss') { drawDuel(); drawLossScreen(); }
  drawFx();
  drawTopBar();
  if (G.paused && G.screen === 'duel') {
    ctx.fillStyle = 'rgba(10,6,18,.7)'; ctx.fillRect(0, 0, W, H);
    text('⏸ PAUSED', 640, 330, 54, '#ffd166');
    text('Press P to resume', 640, 386, 20, '#f6ead2');
  }
  if (G.help) drawHelp();
  ctx.restore();
}

// ----------------------------------------------------------------- input ---
function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: (event.clientX - rect.left) * (W / rect.width),
           y: (event.clientY - rect.top) * (H / rect.height) };
}
canvas.addEventListener('pointermove', (event) => {
  const { x, y } = canvasPos(event);
  G.hover = -1;
  for (let i = G.cardHits.length - 1; i >= 0; i--) {
    const hit = G.cardHits[i];
    if (x >= hit.x && x <= hit.x + hit.w && y >= hit.y && y <= hit.y + hit.h) {
      G.hover = hit.index; G.selected = hit.index; break;
    }
  }
});
canvas.addEventListener('pointerdown', (event) => {
  sfx.unlock();
  const { x, y } = canvasPos(event);
  for (let i = G.buttons.length - 1; i >= 0; i--) {
    const b = G.buttons[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { b.action(); return; }
  }
  if (G.screen === 'duel' && !G.help && !G.paused) {
    for (let i = G.cardHits.length - 1; i >= 0; i--) {
      const hit = G.cardHits[i];
      if (x >= hit.x && x <= hit.x + hit.w && y >= hit.y && y <= hit.y + hit.h) {
        playPlayerCard(hit.index); return;
      }
    }
  }
});
window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'm') { setMuted(!isMuted()); return; }
  if (key === 'h' || key === '?') { G.help = !G.help; return; }
  if (G.help) { if (key === 'escape') G.help = false; return; }
  if (key === 'p' || key === 'escape') {
    if (G.screen === 'duel') G.paused = !G.paused;
    return;
  }
  if (G.paused) return;
  sfx.unlock();
  if (G.screen === 'title' && (key === 'enter' || key === ' ')) { startRun(); return; }
  if ((G.screen === 'victory' || G.screen === 'loss') && (key === 'r' || key === 'enter')) { startRun(); return; }
  if (G.screen === 'boon' && ['1', '2', '3'].includes(key)) { takeBoon(Number(key) - 1); return; }
  if (G.screen !== 'duel') return;
  if (key === 'r') { startRun(); return; }
  if (key === 'e') { endPlayerTurn(); return; }
  if (/^[1-7]$/.test(key)) { playPlayerCard(Number(key) - 1); return; }
  if (key === 'arrowleft' || key === 'a') {
    G.selected = clamp(G.selected - 1, 0, Math.max(0, G.player.hand.length - 1));
  }
  if (key === 'arrowright' || key === 'd') {
    G.selected = clamp(G.selected + 1, 0, Math.max(0, G.player.hand.length - 1));
  }
  if (key === 'enter' || key === ' ') { playPlayerCard(G.selected); event.preventDefault(); }
});

function fitCanvas() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// --------------------------------------------------------- screenshot poses -
function setHand(fighter, ids) { fighter.hand = ids.map(inst); }
function setupShot(name) {
  if (name === 'title') { G.screen = 'title'; G.duelIndex = 0; return; }
  startRun();
  if (name === 'cover') {
    // Mid-duel vs Captain Sabletide: both hands readable, INTENT glowing,
    // shield + Ash on the table, a Resonance chain already lit.
    startDuel(2);
    G.player.hp = 31; G.player.shield = 8; G.player.energy = 2;
    G.opp.hp = 29; G.opp.poison = 3; G.opp.shield = 6;
    setHand(G.player, ['kilnHammer', 'lanternGuard', 'creepingIvy', 'starChart', 'twinSparks', 'silverTea']);
    setHand(G.opp, ['coldCurrent', 'tidalWall', 'kilnHammer', 'deepBreath', 'rootSnare']);
    G.chain = { lastSuit: 'ember', count: 2, suits: new Set(['ember', 'thorn']), kindled: false };
    G.lastPlayed = { id: 'ashenBrand', byPlayer: true };
    G.score = 2840; G.stats.duelsWon = 2; G.stats.turns = 4;
    G.log = [
      { text: 'Duel III · the drowned bell', color: '#ffd166' },
      { text: '"The tide always collects. So do I."', color: '#cbb8e8' },
      { text: 'You play Ashen Brand (Resonance +1).', color: '#ffe3d3' },
      { text: 'Ash burns Captain Sabletide for 3.', color: '#a7e8b0' },
      { text: 'Captain Sabletide plays Tidal Wall.', color: '#d8f0fa' },
      { text: 'Read the INTENT: shield, race, or weaken?', color: '#e8dcc0' },
    ];
    planOpponent(); refreshIntent();
    G.selected = 0; G.hover = 0;
    banner('RESONANCE ×2', 'Repeat Ember again for +2 — or Kindling with a third suit', '#ffb35c');
    G.banner.until = G.time + 999;
  } else if (name === 'combo') {
    startDuel(3);
    G.player.hp = 24; G.player.shield = 5; G.player.poison = 2; G.player.energy = 3;
    G.player.strength = 2;
    G.opp.hp = 21; G.opp.poison = 5; G.opp.weak = 1;
    setHand(G.player, ['twinSparks', 'cinderJab', 'emberWard', 'moonmoth', 'thornBloom', 'borrowedDawn']);
    setHand(G.opp, ['kilnHammer', 'wildfireWaltz', 'eclipseSigil', 'emberWard', 'silverTea']);
    G.chain = { lastSuit: 'ember', count: 3, suits: new Set(['ember', 'tide', 'moon']), kindled: true };
    G.lastPlayed = { id: 'cinderJab', byPlayer: true };
    G.score = 5175; G.stats.duelsWon = 3; G.stats.turns = 6;
    G.log = [
      { text: 'Duel IV · she fires the night', color: '#ffd166' },
      { text: 'KINDLING! Three suits catch light.', color: '#ffb35c' },
      { text: 'You play Cinder Jab (Resonance +2).', color: '#ffe3d3' },
      { text: 'Ash burns The Kiln Widow for 5.', color: '#a7e8b0' },
      { text: 'Her INTENT is huge — weaken or finish her?', color: '#e8dcc0' },
    ];
    planOpponent(); refreshIntent();
    G.selected = 0; G.hover = 0;
    banner('KINDLING!', 'Three suits in one turn: +1 Lantern, draw 1, +150', '#ffb35c');
    G.banner.until = G.time + 999;
  } else if (name === 'win') {
    G.screen = 'victory';
    G.duelIndex = 4; G.score = 8940;
    G.player.hp = 19; G.player.maxHp = 50;
    G.stats = { dealt: 212, taken: 63, cards: 58, bestChain: 4, kindlings: 6, turns: 21, duelsWon: 5 };
  } else if (name === 'loss') {
    startDuel(1);
    G.player.hp = 0; G.score = 1730; G.stats.duelsWon = 1;
    G.stats.dealt = 64; G.stats.taken = 42; G.stats.cards = 19;
    G.stats.bestChain = 3; G.stats.kindlings = 2;
    G.screen = 'loss';
  } else if (name === 'boon') {
    startDuel(0);
    G.opp.hp = 0; G.score = 1240; G.stats.duelsWon = 1;
    G.boonChoices = [BOONS[3], BOONS[5], BOONS[0]];
    G.screen = 'boon';
  }
  G.busy = false; G.turn = 'player'; G.events = [];
}
if (SHOT) setupShot(SHOT);

// ------------------------------------------------------------------- loop --
let lastStamp = performance.now();
function frame(stamp) {
  const dt = Math.min(0.05, (stamp - lastStamp) / 1000);
  lastStamp = stamp;
  if (!G.paused && !G.help) {
    G.time += SHOT ? dt * 0.25 : dt;
    const due = G.events.filter((e) => e.at <= G.time);
    G.events = G.events.filter((e) => e.at > G.time);
    for (const e of due) e.fn();
  }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Test / debugging surface (also handy for curious players in the console).
window.__ember = { G, startRun, startDuel, playPlayerCard, endPlayerTurn,
                   takeBoon, setupShot, CARDS, OPPONENTS };
