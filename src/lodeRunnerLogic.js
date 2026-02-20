export const TILE = {
  EMPTY: " ",
  SOLID: "#",
  BRICK: "B",
  LADDER: "H",
  ROPE: "-"
};

export const ACTION = {
  NONE: "none",
  LEFT: "left",
  RIGHT: "right",
  UP: "up",
  DOWN: "down",
  DIG_LEFT: "dig-left",
  DIG_RIGHT: "dig-right"
};

const HOLE_TTL = 24;
const GUARD_TRAP_TTL = 10;
const CLOSE_CHASE_DISTANCE = 2;
const GUARD_PATH_DEPTH = 20;
const GUARD_GOLD_PICKUP_CHANCE = 0.45;
const GUARD_GOLD_DROP_MIN = 18;
const GUARD_GOLD_DROP_SPAN = 16;

const LEVEL_1 = [
  "############################",
  "#            H           X #",
  "#         BBBHBBB     HHHH #",
  "#   G  ----  H  ----   G   #",
  "#   BBBB     H      BBBB   #",
  "#       G    H   G         #",
  "#   HHHHHHHHHHHHHHHHHH     #",
  "#   H      BBBBBBB   H---G #",
  "# P H   G         G  HHHHH #",
  "#   H BBBBBB   BBBBBBH     #",
  "#   H   E  E          H    #",
  "#   H   G      G      H    #",
  "#   HBBBBBBBBBBBBBBBBBH    #",
  "#          G               #",
  "#BBBBBBBBBBBBBBBBBBBBBBBBBB#",
  "############################"
];

const LEVEL_2 = [
  "############################",
  "#            H           X #",
  "#         BBBHBBB     HHHH #",
  "#   G  ----  H  ----   G   #",
  "#   BBBB     H      BBBB   #",
  "#    E  G    H   G    E    #",
  "#   HHHHHHHHHHHHHHHHHH     #",
  "#   H      BBBBBBB   H---G #",
  "# P H   G         G  HHHHH #",
  "#   H BBBBBB   BBBBBBH     #",
  "#   H   E  E       E  H    #",
  "#   H   G      G   E  H    #",
  "#   HBBBBBBBBBBBBBBBBBH    #",
  "#          G               #",
  "#BBBBBBBBBBBBBBBBBBBBBBBBBB#",
  "############################"
];

const LEVEL_3 = [
  "############################",
  "#            H           X #",
  "#         BBBHBBB     HHHH #",
  "# E G  ----  H  ----   G E #",
  "#   BBBB     H      BBBB   #",
  "#   E   G    H   G    E    #",
  "#   HHHHHHHHHHHHHHHHHH     #",
  "#   H      BBBBBBB   H---G #",
  "# P H   G         G  HHHHH #",
  "#   H BBBBBB   BBBBBBH     #",
  "#   H   E  E   E      H    #",
  "#   H   G      G   E  H    #",
  "#   HBBBBBBBBBBBBBBBBBH    #",
  "#          G               #",
  "#BBBBBBBBBBBBBBBBBBBBBBBBBB#",
  "############################"
];

const LEVELS = [LEVEL_1, LEVEL_2, LEVEL_3];
const DEFAULT_LEVEL = LEVELS[0];

function key(x, y) {
  return `${x},${y}`;
}

function parseLevel(rows) {
  const height = rows.length;
  const width = rows[0].length;
  const tiles = [];
  const gold = new Set();
  const guardSpawns = [];
  let playerSpawn = { x: 1, y: 1 };
  let checkpoint = { ...playerSpawn };
  let exit = { x: width - 2, y: 1 };

  for (let y = 0; y < height; y += 1) {
    const row = rows[y];
    const tileRow = [];

    for (let x = 0; x < width; x += 1) {
      const c = row[x] ?? TILE.EMPTY;

      if (c === "P") {
        playerSpawn = { x, y };
        checkpoint = { ...playerSpawn };
        tileRow.push(TILE.EMPTY);
      } else if (c === "C") {
        checkpoint = { x, y };
        tileRow.push(TILE.EMPTY);
      } else if (c === "E") {
        guardSpawns.push({ x, y });
        tileRow.push(TILE.EMPTY);
      } else if (c === "G") {
        gold.add(key(x, y));
        tileRow.push(TILE.EMPTY);
      } else if (c === "X") {
        exit = { x, y };
        tileRow.push(TILE.EMPTY);
      } else {
        tileRow.push(c);
      }
    }

    tiles.push(tileRow);
  }

  return {
    width,
    height,
    tiles,
    gold,
    playerSpawn,
    checkpoint,
    guardSpawns,
    exit
  };
}

function createGuard(spawn, index = 0) {
  const direction = index % 2 === 0 ? ACTION.LEFT : ACTION.RIGHT;
  return {
    x: spawn.x,
    y: spawn.y,
    spawn: { ...spawn },
    trapTicks: 0,
    patrolDir: direction,
    facing: direction,
    carryingGold: false,
    goldDropTicks: 0
  };
}

function inBounds(state, x, y) {
  return x >= 0 && y >= 0 && x < state.width && y < state.height;
}

function tileAt(state, x, y) {
  if (!inBounds(state, x, y)) {
    return TILE.SOLID;
  }

  if (state.holes.has(key(x, y))) {
    return TILE.EMPTY;
  }

  return state.tiles[y][x];
}

function isSolidAt(state, x, y) {
  const tile = tileAt(state, x, y);
  return tile === TILE.SOLID || tile === TILE.BRICK;
}

function isLadderAt(state, x, y) {
  return tileAt(state, x, y) === TILE.LADDER;
}

function isRopeAt(state, x, y) {
  return tileAt(state, x, y) === TILE.ROPE;
}

function isHoleAt(state, x, y) {
  return state.holes.has(key(x, y));
}

function actorTypeFor(actorType, actor) {
  if (actorType) {
    return actorType;
  }

  if (actor && Object.prototype.hasOwnProperty.call(actor, "spawn")) {
    return "guard";
  }

  return "player";
}

function hasTrappedGuardAt(state, x, y) {
  return state.guards.some((guard) => guard.x === x && guard.y === y && guard.trapTicks > 0);
}

function hasSupportBelow(state, x, y, actorType) {
  if (isSolidAt(state, x, y + 1) || isLadderAt(state, x, y + 1)) {
    return true;
  }

  if (actorType === "player" && hasTrappedGuardAt(state, x, y + 1)) {
    return true;
  }

  return false;
}

function canFall(state, x, y, actorType = "player") {
  if (isLadderAt(state, x, y) || isRopeAt(state, x, y)) {
    return false;
  }

  return !hasSupportBelow(state, x, y, actorType);
}

function canEnter(state, x, y) {
  if (!inBounds(state, x, y)) {
    return false;
  }

  return !isSolidAt(state, x, y);
}

function moveOnGrid(state, actor, action, actorType) {
  const resolvedActorType = actorTypeFor(actorType, actor);

  if (canFall(state, actor.x, actor.y, resolvedActorType)) {
    return { ...actor, y: actor.y + 1 };
  }

  if (action === ACTION.LEFT || action === ACTION.RIGHT) {
    const delta = action === ACTION.LEFT ? -1 : 1;
    const nextX = actor.x + delta;
    if (canEnter(state, nextX, actor.y)) {
      return { ...actor, x: nextX };
    }
  }

  if (action === ACTION.UP) {
    if (isLadderAt(state, actor.x, actor.y) || isLadderAt(state, actor.x, actor.y - 1)) {
      const nextY = actor.y - 1;
      if (canEnter(state, actor.x, nextY)) {
        return { ...actor, y: nextY };
      }
    }
  }

  if (action === ACTION.DOWN) {
    if (isRopeAt(state, actor.x, actor.y)) {
      const nextY = actor.y + 1;
      if (canEnter(state, actor.x, nextY)) {
        return { ...actor, y: nextY };
      }
    }

    if (isLadderAt(state, actor.x, actor.y + 1) || isLadderAt(state, actor.x, actor.y)) {
      const nextY = actor.y + 1;
      if (canEnter(state, actor.x, nextY)) {
        return { ...actor, y: nextY };
      }
    }
  }

  return actor;
}

function randomValue(state) {
  const randomFn = typeof state.randomFn === "function" ? state.randomFn : Math.random;
  const value = randomFn();

  if (!Number.isFinite(value)) {
    return Math.random();
  }

  const normalized = value - Math.floor(value);
  return normalized < 0 ? normalized + 1 : normalized;
}

function pickRandomAction(state, actions) {
  if (actions.length === 0) {
    return ACTION.NONE;
  }

  const index = Math.floor(randomValue(state) * actions.length);
  return actions[index] ?? actions[0];
}

function manhattanDistance(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function hasLineOfSight(state, from, to) {
  if (from.y === to.y) {
    const step = from.x < to.x ? 1 : -1;
    for (let x = from.x + step; x !== to.x; x += step) {
      if (isSolidAt(state, x, from.y)) {
        return false;
      }
    }
    return true;
  }

  if (from.x === to.x) {
    const step = from.y < to.y ? 1 : -1;
    for (let y = from.y + step; y !== to.y; y += step) {
      if (isSolidAt(state, from.x, y)) {
        return false;
      }
    }
    return true;
  }

  return false;
}

function actionMovesActor(state, actor, action, actorType = actorTypeFor(null, actor)) {
  if (action === ACTION.NONE) {
    return false;
  }

  const moved = moveOnGrid(state, actor, action, actorType);
  return moved.x !== actor.x || moved.y !== actor.y;
}

function getDirectChaseAction(state, guard, player) {
  const dx = player.x - guard.x;
  const dy = player.y - guard.y;
  const horizontalAction = dx < 0 ? ACTION.LEFT : dx > 0 ? ACTION.RIGHT : ACTION.NONE;
  const verticalAction = dy < 0 ? ACTION.UP : dy > 0 ? ACTION.DOWN : ACTION.NONE;

  const candidates = [];
  if (Math.abs(dy) > Math.abs(dx)) {
    candidates.push(verticalAction, horizontalAction);
  } else {
    candidates.push(horizontalAction, verticalAction);
  }

  return (
    candidates.find(
      (candidate) => candidate !== ACTION.NONE && actionMovesActor(state, guard, candidate, "guard")
    ) ?? ACTION.NONE
  );
}

function getPathChaseAction(state, guard, player, maxDepth = GUARD_PATH_DEPTH) {
  const start = { x: guard.x, y: guard.y };
  const queue = [{ x: start.x, y: start.y, depth: 0, firstAction: ACTION.NONE }];
  const visited = new Set([key(start.x, start.y)]);
  const baseActions = [ACTION.LEFT, ACTION.RIGHT, ACTION.UP, ACTION.DOWN];

  for (let index = 0; index < queue.length; index += 1) {
    const node = queue[index];
    if (node.x === player.x && node.y === player.y) {
      return node.firstAction;
    }

    if (node.depth >= maxDepth) {
      continue;
    }

    const actor = { x: node.x, y: node.y };
    const orderedActions = [...baseActions].sort((a, b) => {
      const nextA = moveOnGrid(state, actor, a, "guard");
      const nextB = moveOnGrid(state, actor, b, "guard");
      return manhattanDistance(nextA, player) - manhattanDistance(nextB, player);
    });

    for (const action of orderedActions) {
      const next = moveOnGrid(state, actor, action, "guard");
      if (next.x === node.x && next.y === node.y) {
        continue;
      }

      const nextKey = key(next.x, next.y);
      if (visited.has(nextKey)) {
        continue;
      }

      visited.add(nextKey);
      queue.push({
        x: next.x,
        y: next.y,
        depth: node.depth + 1,
        firstAction: node.firstAction === ACTION.NONE ? action : node.firstAction
      });
    }
  }

  return ACTION.NONE;
}

function chooseGuardAction(state, guard) {
  if (guard.trapTicks > 0 || canFall(state, guard.x, guard.y, "guard")) {
    return {
      action: ACTION.NONE,
      patrolDir: guard.patrolDir ?? ACTION.LEFT,
      facing: guard.facing ?? ACTION.LEFT
    };
  }

  const player = state.player;
  const distance = manhattanDistance(guard, player);
  const pathChaseAction = getPathChaseAction(state, guard, player);
  const directChaseAction = getDirectChaseAction(state, guard, player);
  const chaseAction = pathChaseAction !== ACTION.NONE ? pathChaseAction : directChaseAction;

  let patrolDir = guard.patrolDir === ACTION.RIGHT ? ACTION.RIGHT : ACTION.LEFT;
  let patrolAction = actionMovesActor(state, guard, patrolDir, "guard") ? patrolDir : ACTION.NONE;

  if (patrolAction === ACTION.NONE) {
    const flipped = patrolDir === ACTION.LEFT ? ACTION.RIGHT : ACTION.LEFT;
    if (actionMovesActor(state, guard, flipped, "guard")) {
      patrolDir = flipped;
      patrolAction = flipped;
    }
  }

  const randomAction = pickRandomAction(
    state,
    [ACTION.LEFT, ACTION.RIGHT, ACTION.UP, ACTION.DOWN].filter(
      (candidate) =>
        candidate !== chaseAction &&
        candidate !== patrolAction &&
        actionMovesActor(state, guard, candidate, "guard")
    )
  );

  const lineOfSight = hasLineOfSight(state, guard, player);
  let chaseBias = 0.62;
  if (distance <= CLOSE_CHASE_DISTANCE) {
    chaseBias = 1;
  } else if (lineOfSight) {
    chaseBias = 0.9;
  } else if (distance <= 8) {
    chaseBias = 0.78;
  }

  const roll = randomValue(state);
  let action = ACTION.NONE;
  if (chaseAction !== ACTION.NONE && roll < chaseBias) {
    action = chaseAction;
  } else if (randomAction !== ACTION.NONE && roll < chaseBias + 0.12) {
    action = randomAction;
  } else if (patrolAction !== ACTION.NONE) {
    action = patrolAction;
  } else if (chaseAction !== ACTION.NONE) {
    action = chaseAction;
  } else if (randomAction !== ACTION.NONE) {
    action = randomAction;
  }

  let facing = guard.facing ?? patrolDir;
  if (action === ACTION.LEFT || action === ACTION.RIGHT) {
    facing = action;
    patrolDir = action;
  }

  return {
    action,
    patrolDir,
    facing
  };
}

function dig(state, direction) {
  const offset = direction === ACTION.DIG_LEFT ? -1 : 1;
  const targetX = state.player.x + offset;
  const targetY = state.player.y + 1;

  if (!inBounds(state, targetX, targetY)) {
    return state;
  }

  if (tileAt(state, targetX, targetY) !== TILE.BRICK) {
    return state;
  }

  const sideTile = tileAt(state, targetX, state.player.y);
  if (sideTile === TILE.SOLID || sideTile === TILE.BRICK) {
    return state;
  }

  const nextHoles = new Map(state.holes);
  nextHoles.set(key(targetX, targetY), { x: targetX, y: targetY, ttl: HOLE_TTL });

  return {
    ...state,
    holes: nextHoles
  };
}

function collectPlayerGold(state) {
  const nextGold = new Set(state.gold);
  const picked = nextGold.delete(key(state.player.x, state.player.y));

  if (!picked) {
    return state;
  }

  return {
    ...state,
    gold: nextGold,
    score: state.score + 100
  };
}

function canGuardDropGold(state, guard, nextGold) {
  const guardKey = key(guard.x, guard.y);
  if (nextGold.has(guardKey)) {
    return false;
  }

  if (guard.x === state.player.x && guard.y === state.player.y) {
    return false;
  }

  if (guard.x === state.exit.x && guard.y === state.exit.y) {
    return false;
  }

  if (isHoleAt(state, guard.x, guard.y)) {
    return false;
  }

  return hasSupportBelow(state, guard.x, guard.y, "guard");
}

function maybeGuardPickupGold(state, guard, nextGold) {
  if (guard.carryingGold) {
    return guard;
  }

  const guardKey = key(guard.x, guard.y);
  if (!nextGold.has(guardKey)) {
    return guard;
  }

  if (randomValue(state) > GUARD_GOLD_PICKUP_CHANCE) {
    return guard;
  }

  nextGold.delete(guardKey);
  const dropTicks = GUARD_GOLD_DROP_MIN + Math.floor(randomValue(state) * GUARD_GOLD_DROP_SPAN);

  return {
    ...guard,
    carryingGold: true,
    goldDropTicks: dropTicks
  };
}

function maybeGuardDropGold(state, guard, nextGold) {
  if (!guard.carryingGold) {
    return guard;
  }

  const nextDropTicks = (guard.goldDropTicks ?? GUARD_GOLD_DROP_MIN) - 1;
  let nextGuard = {
    ...guard,
    goldDropTicks: nextDropTicks
  };

  if (nextDropTicks > 0) {
    return nextGuard;
  }

  if (!canGuardDropGold(state, nextGuard, nextGold)) {
    return {
      ...nextGuard,
      goldDropTicks: 2 + Math.floor(randomValue(state) * 4)
    };
  }

  nextGold.add(key(nextGuard.x, nextGuard.y));
  nextGuard = {
    ...nextGuard,
    carryingGold: false,
    goldDropTicks: 0
  };

  return nextGuard;
}

function updateGuards(state) {
  const nextGold = new Set(state.gold);

  const guards = state.guards.map((guard) => {
    let nextGuard = { ...guard };

    if (isHoleAt(state, nextGuard.x, nextGuard.y)) {
      const countdown = nextGuard.trapTicks > 0 ? nextGuard.trapTicks - 1 : GUARD_TRAP_TTL - 1;
      nextGuard = {
        ...nextGuard,
        trapTicks: Math.max(0, countdown)
      };

      if (nextGuard.trapTicks <= 0) {
        const escapeY = nextGuard.y - 1;
        if (canEnter(state, nextGuard.x, escapeY)) {
          nextGuard = {
            ...nextGuard,
            y: escapeY,
            trapTicks: 0
          };
        } else {
          nextGuard = {
            ...nextGuard,
            trapTicks: 1
          };
        }
      }

      nextGuard = maybeGuardPickupGold(state, nextGuard, nextGold);
      nextGuard = maybeGuardDropGold(state, nextGuard, nextGold);
      return nextGuard;
    }

    if (nextGuard.trapTicks > 0) {
      nextGuard = {
        ...nextGuard,
        trapTicks: 0
      };
    }

    const decision = chooseGuardAction(state, nextGuard);
    const moved = moveOnGrid(state, nextGuard, decision.action, "guard");

    let facing = decision.facing;
    if (moved.x < nextGuard.x) {
      facing = ACTION.LEFT;
    } else if (moved.x > nextGuard.x) {
      facing = ACTION.RIGHT;
    }

    nextGuard = {
      ...nextGuard,
      ...moved,
      trapTicks: isHoleAt(state, moved.x, moved.y) ? GUARD_TRAP_TTL : 0,
      patrolDir: decision.patrolDir,
      facing
    };

    nextGuard = maybeGuardPickupGold(state, nextGuard, nextGold);
    nextGuard = maybeGuardDropGold(state, nextGuard, nextGold);

    return nextGuard;
  });

  return {
    ...state,
    guards,
    gold: nextGold
  };
}

function tickHoles(state) {
  const nextHoles = new Map();
  let status = state.status;
  const nextGold = new Set(state.gold);

  let nextGuards = state.guards.map((guard) => ({ ...guard }));

  for (const hole of state.holes.values()) {
    const ttl = hole.ttl - 1;
    const willClose = ttl <= 0;

    if (!willClose) {
      nextHoles.set(key(hole.x, hole.y), { ...hole, ttl });
      continue;
    }

    if (state.player.x === hole.x && state.player.y === hole.y) {
      status = "lost";
    }

    nextGuards = nextGuards.map((guard, index) => {
      if (guard.x !== hole.x || guard.y !== hole.y) {
        return guard;
      }

      if (guard.carryingGold) {
        const spawnDrop = key(guard.spawn.x, guard.spawn.y);
        nextGold.add(spawnDrop);
      }

      return createGuard(guard.spawn, index);
    });
  }

  return {
    ...state,
    holes: nextHoles,
    guards: nextGuards,
    gold: nextGold,
    status
  };
}

function refreshExitAndWin(state) {
  const hasGuardGold = state.guards.some((guard) => guard.carryingGold);
  const exitUnlocked = state.gold.size === 0 && !hasGuardGold;

  let status = state.status;
  if (
    status === "running" &&
    exitUnlocked &&
    state.player.x === state.exit.x &&
    state.player.y === state.exit.y
  ) {
    status = "won";
  }

  return {
    ...state,
    exitUnlocked,
    status
  };
}

function checkGuardCollision(state) {
  const hit = state.guards.some((guard) => guard.x === state.player.x && guard.y === state.player.y);
  if (!hit) {
    return state;
  }

  return {
    ...state,
    status: "lost"
  };
}

export function createInitialState(levelRows = DEFAULT_LEVEL, options = {}) {
  const parsed = parseLevel(levelRows);
  const randomFn = options.randomFn ?? Math.random;

  const guards = parsed.guardSpawns.map((spawn, index) => createGuard(spawn, index));

  return {
    ...parsed,
    player: { ...parsed.playerSpawn },
    checkpoint: { ...parsed.checkpoint },
    guards,
    holes: new Map(),
    score: 0,
    exitUnlocked: parsed.gold.size === 0,
    status: "running",
    tick: 0,
    levelRows: [...levelRows],
    randomFn
  };
}

export function restart(state) {
  return createInitialState(state.levelRows, { randomFn: state.randomFn });
}

export function update(state, action = ACTION.NONE) {
  if (state.status !== "running") {
    return state;
  }

  let next = {
    ...state,
    tick: state.tick + 1
  };

  if (action === ACTION.DIG_LEFT || action === ACTION.DIG_RIGHT) {
    next = dig(next, action);
  } else {
    next = {
      ...next,
      player: moveOnGrid(next, next.player, action, "player")
    };
  }

  next = collectPlayerGold(next);
  next = checkGuardCollision(next);
  if (next.status !== "running") {
    return next;
  }

  next = updateGuards(next);
  next = refreshExitAndWin(next);
  next = checkGuardCollision(next);
  if (next.status !== "running") {
    return next;
  }

  next = tickHoles(next);
  next = refreshExitAndWin(next);
  next = checkGuardCollision(next);

  return next;
}

export function getLevels() {
  return LEVELS.map((levelRows) => [...levelRows]);
}

export function getDefaultLevel() {
  return [...DEFAULT_LEVEL];
}

export function getActorSurface(state, actor) {
  const x = Math.round(actor.x);
  const y = Math.round(actor.y);
  const actorType = actorTypeFor(null, actor);

  return {
    onRope: isRopeAt(state, x, y),
    onLadder: isLadderAt(state, x, y),
    falling: canFall(state, x, y, actorType)
  };
}

export function getTileForRender(state, x, y) {
  if (state.exitUnlocked && x === state.exit.x && y === state.exit.y) {
    return "exit";
  }

  if (state.gold.has(key(x, y))) {
    return "gold";
  }

  if (state.holes.has(key(x, y))) {
    return "hole";
  }

  const tile = tileAt(state, x, y);
  if (tile === TILE.SOLID) return "solid";
  if (tile === TILE.BRICK) return "brick";
  if (tile === TILE.LADDER) return "ladder";
  if (tile === TILE.ROPE) return "rope";
  return "empty";
}
