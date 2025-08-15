// ALBOHAMEDH - Authoritative multiplayer server
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

server.listen(PORT, () => {
  console.log('ALBOHAMEDH server listening on :' + PORT);
});

// --- Game constants ---
const TICK_RATE = 20; // server ticks per second
const WORLD_LEN = 2000; // battlefield length in px (virtual units)
const CASTLE_HP_MAX = 2000;
const GOLD_START = 150;
const GOLD_PER_SEC = 20;
const UNITS = {
  swordsman: { cost: 50, hp: 120, dmg: 10, range: 15, speed: 55, cooldown: 1.0 },
  archer:    { cost: 80, hp: 70,  dmg: 18, range: 120, speed: 50, cooldown: 1.2 }
};

// Rooms management
const rooms = new Map(); // roomId -> roomState

function makeRoom(roomId){
  const state = {
    id: roomId,
    players: {}, // socketId -> {side, gold, upgrades:{atk, hp, income}, cooldowns:{}, level:1}
    sides: { left: null, right: null }, // socketIds
    castles: { left: CASTLE_HP_MAX, right: CASTLE_HP_MAX },
    units: [], // {id, side, type, x, hp, atkCd}
    nextUnitId: 1,
    lastTick: Date.now(),
    winner: null,
    createdAt: Date.now()
  };
  rooms.set(roomId, state);
  return state;
}

function getOrCreateJoinableRoom(){
  // find a room with <2 players or create a new one
  for (const state of rooms.values()){
    const count = Object.keys(state.players).length;
    if (!state.winner && count < 2) return state;
  }
  return makeRoom('room_' + Math.random().toString(36).slice(2,8));
}

function assignSide(state, socketId){
  if (!state.sides.left) { state.sides.left = socketId; return 'left'; }
  if (!state.sides.right){ state.sides.right = socketId; return 'right'; }
  return null;
}

io.on('connection', (socket) => {
  // Join a room
  const state = getOrCreateJoinableRoom();
  const side = assignSide(state, socket.id);
  state.players[socket.id] = {
    side,
    gold: GOLD_START,
    upgrades: { atk:0, hp:0, income:0 },
    cooldowns: { swordsman:0, archer:0 },
    level: 1,
    name: 'Player ' + (side === 'left' ? 'Blue' : 'Red')
  };
  socket.join(state.id);
  socket.emit('joined', { roomId: state.id, side, worldLen: WORLD_LEN });
  io.to(state.id).emit('state', serializeState(state));

  socket.on('spawn', (data) => {
    if (state.winner) return;
    const p = state.players[socket.id];
    if (!p) return;
    const type = (data && data.type) || 'swordsman';
    const def = UNITS[type];
    if (!def) return;
    if (p.cooldowns[type] > 0) return;
    if (p.gold < def.cost) return;

    // Spend gold
    p.gold -= def.cost;
    // Create unit
    const x = p.side === 'left' ? 60 : WORLD_LEN - 60;
    const hpBonus = 1 + p.upgrades.hp * 0.15;
    const unit = {
      id: state.nextUnitId++,
      side: p.side,
      type,
      x,
      hp: Math.round(def.hp * hpBonus),
      atkCd: 0
    };
    state.units.push(unit);
    p.cooldowns[type] = def.cooldown;
  });

  socket.on('upgrade', (kind) => {
    const p = state.players[socket.id];
    if (!p) return;
    const costs = { atk: 120, hp: 120, income: 150 };
    const cap = 5;
    if (!(kind in costs)) return;
    if (p.upgrades[kind] >= cap) return;
    const cost = Math.floor(costs[kind] * Math.pow(1.5, p.upgrades[kind]));
    if (p.gold < cost) return;
    p.gold -= cost;
    p.upgrades[kind] += 1;
    // Increase level when any upgrade bought
    p.level = Math.min(9, p.level + 1);
  });

  socket.on('disconnect', () => {
    // remove player and end room if empty
    delete state.players[socket.id];
    if (state.sides.left === socket.id) state.sides.left = null;
    if (state.sides.right === socket.id) state.sides.right = null;
  });
});

// Server tick
setInterval(() => {
  const now = Date.now();
  for (const state of rooms.values()){
    const dt = Math.min(250, now - state.lastTick) / 1000;
    state.lastTick = now;
    if (state.winner) continue;

    // Gold income & cooldowns
    for (const [sid, p] of Object.entries(state.players)){
      const incomeMult = 1 + p.upgrades.income * 0.25;
      p.gold += GOLD_PER_SEC * incomeMult * dt;
      for (const t of Object.keys(UNITS)){
        if (p.cooldowns[t] > 0){
          p.cooldowns[t] = Math.max(0, p.cooldowns[t] - dt);
        }
      }
    }

    // Update units
    updateUnits(state, dt);

    // Victory check
    if (state.castles.left <= 0) state.winner = 'right';
    if (state.castles.right <= 0) state.winner = 'left';

    // Broadcast
    io.to(state.id).emit('state', serializeState(state));
  }
}, 1000 / TICK_RATE);

function updateUnits(state, dt){
  const leftCastleX = 0;
  const rightCastleX = WORLD_LEN;
  for (const u of state.units){
    const def = UNITS[u.type];
    // find nearest target: enemy unit within range, else castle in front
    let target = null;
    let minDist = 1e9;
    for (const v of state.units){
      if (v.side !== u.side){
        const d = Math.abs(v.x - u.x);
        if (d < minDist){ minDist = d; target = v; }
      }
    }
    const castleX = (u.side === 'left') ? rightCastleX : leftCastleX;
    const toCastle = Math.abs(castleX - u.x);

    // Movement
    if (!target || minDist > def.range){
      const dir = (u.side === 'left') ? +1 : -1;
      u.x += dir * def.speed * dt;
      // clamp to world
      u.x = Math.max(20, Math.min(WORLD_LEN - 20, u.x));
    }

    // Attack
    u.atkCd -= dt;
    if (u.atkCd <= 0){
      // Attack enemy unit in range if exists
      if (target && minDist <= def.range){
        const atkMult = 1 + (state.playersBySide?.[u.side]?.upgrades?.atk || 0) * 0.15;
        target.hp -= Math.round(def.dmg * atkMult);
        u.atkCd = 0.6;
      } else if (toCastle <= def.range + 20){
        // Hit castle
        const atkMult = 1 + (state.playersBySide?.[u.side]?.upgrades?.atk || 0) * 0.15;
        if (u.side === 'left') state.castles.right -= Math.round(def.dmg * atkMult);
        else state.castles.left -= Math.round(def.dmg * atkMult);
        u.atkCd = 0.8;
      }
    }
  }
  // Remove dead units
  state.units = state.units.filter(u => u.hp > 0);
  // Build helper map for atk multiplier lookups
  const playersBySide = {};
  for (const [sid, p] of Object.entries(state.players)){
    playersBySide[p.side] = p;
  }
  state.playersBySide = playersBySide;
}

function serializeState(state){
  // Round some numbers for bandwidth
  return {
    castles: {
      left: Math.max(0, Math.round(state.castles.left)),
      right: Math.max(0, Math.round(state.castles.right))
    },
    units: state.units.map(u => ({
      id: u.id, s: u.side[0], t: u.type[0], x: Math.round(u.x), hp: Math.round(u.hp)
    })),
    players: Object.fromEntries(Object.entries(state.players).map(([sid,p]) => [sid, {
      side: p.side, gold: Math.round(p.gold), upgrades: p.upgrades, cooldowns: p.cooldowns, level: p.level, name: p.name
    }])),
    winner: state.winner,
    worldLen: WORLD_LEN,
    serverTime: Date.now()
  };
}