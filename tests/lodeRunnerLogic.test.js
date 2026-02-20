import test from "node:test";
import assert from "node:assert/strict";
import { ACTION, createInitialState, getLevels, update } from "../src/lodeRunnerLogic.js";

const SMALL_LEVEL = [
  "########",
  "# P GX #",
  "#BBBBBB#",
  "########"
];

test("player collects gold and unlocks exit", () => {
  let state = createInitialState(SMALL_LEVEL);
  state = update(state, ACTION.RIGHT);
  state = update(state, ACTION.RIGHT);
  assert.equal(state.gold.size, 0);
  assert.equal(state.exitUnlocked, true);
  assert.equal(state.score, 100);
});

test("player wins after exit unlocked and reaching exit", () => {
  let state = createInitialState(SMALL_LEVEL);
  state = update(state, ACTION.RIGHT);
  state = update(state, ACTION.RIGHT);
  state = update(state, ACTION.RIGHT);
  assert.equal(state.status, "won");
});

test("digging removes brick temporarily", () => {
  const level = [
    "########",
    "#      #",
    "# P    #",
    "#  B   #",
    "########"
  ];
  let state = createInitialState(level);
  state = update(state, ACTION.DIG_RIGHT);
  assert.equal(state.holes.size, 1);

  for (let i = 0; i < 24; i += 1) {
    state = update(state, ACTION.NONE);
  }

  assert.equal(state.holes.size, 0);
});

test("guard collision causes loss", () => {
  const level = [
    "########",
    "# PE   #",
    "#BBBBBB#",
    "########"
  ];
  const state = createInitialState(level);
  const next = update(state, ACTION.NONE);
  assert.equal(next.status, "lost");
});

test("player loses when moving onto a guard tile", () => {
  const level = [
    "########",
    "# PE   #",
    "#BBBBBB#",
    "########"
  ];
  const state = createInitialState(level, { randomFn: () => 0.95 });
  const next = update(state, ACTION.RIGHT);
  assert.equal(next.status, "lost");
});

test("guards pick a pathfinding detour when direct chase is blocked", () => {
  const level = [
    "##########",
    "#     P  #",
    "# HBBBBB #",
    "# H   E  #",
    "##########"
  ];
  const state = createInitialState(level, { randomFn: () => 0.95 });
  const next = update(state, ACTION.NONE);
  assert.equal(next.guards[0].x, 5);
  assert.equal(next.guards[0].y, 3);
});

test("player can walk over a trapped guard in a dug hole", () => {
  const level = [
    "#########",
    "#       #",
    "#  P    #",
    "#  B    #",
    "#       #",
    "#########"
  ];
  let state = createInitialState(level);
  state = {
    ...state,
    player: { x: 3, y: 2 },
    holes: new Map([["3,3", { x: 3, y: 3, ttl: 10 }]]),
    guards: [
      {
        x: 3,
        y: 3,
        spawn: { x: 3, y: 3 },
        trapTicks: 8,
        patrolDir: ACTION.LEFT,
        facing: ACTION.LEFT,
        carryingGold: false,
        goldDropTicks: 0
      }
    ]
  };

  const next = update(state, ACTION.NONE);
  assert.equal(next.player.x, 3);
  assert.equal(next.player.y, 2);
  assert.equal(next.status, "running");
});

test("pressing down on rope drops player from the rope", () => {
  const level = [
    "#########",
    "#   -   #",
    "#   P   #",
    "#       #",
    "#########"
  ];
  let state = createInitialState(level);
  state = {
    ...state,
    player: { x: 4, y: 1 }
  };

  const next = update(state, ACTION.DOWN);
  assert.equal(next.player.x, 4);
  assert.equal(next.player.y, 2);
});

test("campaign levels include at least two enemy spawns each", () => {
  const levels = getLevels();
  assert.ok(levels.length >= 3);

  for (const level of levels) {
    const enemyCount = level.join("").split("").filter((cell) => cell === "E").length;
    assert.ok(enemyCount >= 2);
  }
});

test("guard can carry and later drop gold", () => {
  const level = [
    "#########",
    "# ##### #",
    "# #E#   #",
    "# #B#   #",
    "# P  X  #",
    "#########"
  ];

  let state = createInitialState(level, { randomFn: () => 0 });
  state = {
    ...state,
    gold: new Set(["3,2"]),
    guards: [
      {
        ...state.guards[0],
        x: 3,
        y: 2,
        carryingGold: false,
        goldDropTicks: 0,
        trapTicks: 0
      }
    ]
  };

  state = update(state, ACTION.NONE);
  assert.equal(state.guards[0].carryingGold, true);
  assert.equal(state.gold.has("3,2"), false);
  assert.equal(state.exitUnlocked, false);

  let droppedAtLeastOnce = false;
  for (let i = 0; i < 25; i += 1) {
    state = update(state, ACTION.NONE);
    if (state.gold.has("3,2")) {
      droppedAtLeastOnce = true;
    }
  }

  assert.equal(droppedAtLeastOnce, true);
});
