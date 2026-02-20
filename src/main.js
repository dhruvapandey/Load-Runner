import {
  ACTION,
  createInitialState,
  getActorSurface,
  getLevels,
  getTileForRender,
  update
} from "./lodeRunnerLogic.js";
import { createAudio } from "./audio.js";

const TICK_MS = 180;
const TILE_SIZE = 30;
const STARTING_LIVES = 3;
const LEVEL_CLEAR_BONUS = 250;

const campaignLevels = getLevels();
const audio = createAudio();

let levelIndex = 0;
let lives = STARTING_LIVES;
let totalScore = 0;
let campaignStatus = "running";

let state = createInitialState(campaignLevels[levelIndex]);
let previousState = state;
let pressed = ACTION.NONE;
let pendingDig = ACTION.NONE;
let playerFacing = ACTION.RIGHT;
let audioEnabled = true;

const scoreEl = document.querySelector("[data-score]");
const goldEl = document.querySelector("[data-gold]");
const statusEl = document.querySelector("[data-status]");
const livesEl = document.querySelector("[data-lives]");
const levelEl = document.querySelector("[data-level]");
const enemiesEl = document.querySelector("[data-enemies]");
const canvas = document.querySelector("[data-canvas]");
const restartButton = document.querySelector("[data-action='restart']");
const audioButton = document.querySelector("[data-action='audio']");

const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = true;
ctx.lineCap = "round";
ctx.lineJoin = "round";

const keyToAction = {
  ArrowLeft: ACTION.LEFT,
  a: ACTION.LEFT,
  ArrowRight: ACTION.RIGHT,
  d: ACTION.RIGHT,
  ArrowUp: ACTION.UP,
  w: ACTION.UP,
  ArrowDown: ACTION.DOWN,
  s: ACTION.DOWN
};

function resizeCanvasForLevel() {
  canvas.width = state.width * TILE_SIZE;
  canvas.height = state.height * TILE_SIZE;
}

function getDisplayScore() {
  if (campaignStatus === "running") {
    return totalScore + state.score;
  }
  return totalScore;
}

function getRemainingGold() {
  const guardGold = state.guards.reduce((count, guard) => count + (guard.carryingGold ? 1 : 0), 0);
  return state.gold.size + guardGold;
}

function updateAudioButton() {
  if (!audioButton) {
    return;
  }

  audioButton.textContent = audioEnabled ? "Music: On (M)" : "Music: Off (M)";
  audioButton.dataset.state = audioEnabled ? "on" : "off";
}

function unlockAudioFromInteraction() {
  if (!audioEnabled) {
    return;
  }

  audio.unlock();
}

function toggleAudio() {
  audioEnabled = audio.toggle();
  updateAudioButton();

  if (audioEnabled) {
    audio.playSfx("level");
  }
}

function initializeLevel(nextIndex, playCue = true) {
  levelIndex = nextIndex;
  state = createInitialState(campaignLevels[levelIndex]);
  previousState = state;
  pressed = ACTION.NONE;
  pendingDig = ACTION.NONE;
  playerFacing = ACTION.RIGHT;
  campaignStatus = "running";
  resizeCanvasForLevel();

  if (playCue) {
    audio.playSfx("level");
  }
}

function resetCampaign() {
  lives = STARTING_LIVES;
  totalScore = 0;
  initializeLevel(0, true);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function distance(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function interpolatePosition(previous, next, alpha) {
  if (!previous || distance(previous, next) > 1) {
    return { x: next.x, y: next.y };
  }

  return {
    x: lerp(previous.x, next.x, alpha),
    y: lerp(previous.y, next.y, alpha)
  };
}

function tileNoise(x, y, seed = 0) {
  const value = Math.sin((x + seed) * 127.1 + (y + seed) * 311.7) * 43758.5453123;
  return value - Math.floor(value);
}

function drawBackdrop(time) {
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, "#2a2721");
  sky.addColorStop(0.45, "#1a1816");
  sky.addColorStop(1, "#0d0e10");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let layer = 0; layer < 3; layer += 1) {
    const baseY = canvas.height * (0.18 + layer * 0.15);
    const wave = 8 + layer * 5;
    ctx.fillStyle = `rgba(0, 0, 0, ${0.2 + layer * 0.1})`;
    ctx.beginPath();
    ctx.moveTo(0, canvas.height);
    for (let x = 0; x <= canvas.width; x += 20) {
      const y = baseY + Math.sin(x * 0.018 + time * (0.24 + layer * 0.08) + layer) * wave;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(canvas.width, canvas.height);
    ctx.closePath();
    ctx.fill();
  }
}

function drawRockTile(x, y, px, py) {
  const shade = 42 + Math.floor(tileNoise(x, y, 0.12) * 18);
  ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade + 2})`;
  ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

  for (let i = 0; i < 5; i += 1) {
    const grain = tileNoise(x + i * 0.21, y + i * 0.37, 0.4);
    const grainX = px + 3 + Math.floor(grain * (TILE_SIZE - 8));
    const grainY = py + 2 + Math.floor(tileNoise(x + i * 0.44, y + i * 0.16, 0.8) * (TILE_SIZE - 6));
    ctx.fillStyle = grain > 0.5 ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.14)";
    ctx.fillRect(grainX, grainY, 2, 2);
  }
}

function drawBrickTile(x, y, px, py) {
  const base = 88 + Math.floor(tileNoise(x, y, 0.3) * 22);
  ctx.fillStyle = `rgb(${base + 34}, ${base - 12}, ${base - 34})`;
  ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

  ctx.strokeStyle = "rgba(32, 20, 13, 0.7)";
  ctx.lineWidth = 1;
  for (let row = 1; row < 3; row += 1) {
    const yLine = py + row * (TILE_SIZE / 3);
    ctx.beginPath();
    ctx.moveTo(px, yLine);
    ctx.lineTo(px + TILE_SIZE, yLine);
    ctx.stroke();
  }

  for (let row = 0; row < 3; row += 1) {
    const yStart = py + row * (TILE_SIZE / 3);
    const offset = row % 2 === 0 ? 0 : TILE_SIZE / 6;
    for (let col = 0; col < 3; col += 1) {
      const xLine = px + offset + col * (TILE_SIZE / 3);
      ctx.beginPath();
      ctx.moveTo(xLine, yStart);
      ctx.lineTo(xLine, yStart + TILE_SIZE / 3);
      ctx.stroke();
    }
  }

  ctx.fillStyle = "rgba(255, 220, 180, 0.09)";
  ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, 3);
}

function drawLadderTile(px, py) {
  ctx.fillStyle = "rgba(133, 113, 89, 0.28)";
  ctx.fillRect(px + 6, py, TILE_SIZE - 12, TILE_SIZE);

  ctx.fillStyle = "#c9b08b";
  ctx.fillRect(px + 7, py, 4, TILE_SIZE);
  ctx.fillRect(px + TILE_SIZE - 11, py, 4, TILE_SIZE);

  ctx.fillStyle = "#9e8762";
  for (let rung = 6; rung < TILE_SIZE - 2; rung += 7) {
    ctx.fillRect(px + 7, py + rung, TILE_SIZE - 14, 2);
  }
}

function drawRopeTile(px, py) {
  const y = py + Math.floor(TILE_SIZE / 2);
  ctx.strokeStyle = "#9a805d";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(px, y);
  ctx.lineTo(px + TILE_SIZE, y);
  ctx.stroke();

  ctx.strokeStyle = "rgba(255, 240, 200, 0.5)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px, y - 1);
  ctx.lineTo(px + TILE_SIZE, y - 1);
  ctx.stroke();
}

function drawGoldTile(px, py, time) {
  const cx = px + TILE_SIZE / 2;
  const cy = py + TILE_SIZE / 2;
  const flicker = 0.82 + Math.sin(time * 2.8 + px * 0.01 + py * 0.015) * 0.18;

  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, TILE_SIZE / 2);
  glow.addColorStop(0, `rgba(255, 235, 110, ${0.45 * flicker})`);
  glow.addColorStop(1, "rgba(255, 190, 40, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

  ctx.fillStyle = "#e5bb2f";
  ctx.beginPath();
  ctx.arc(cx, cy, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
  ctx.fillRect(cx - 2, cy - 3, 2, 2);
}

function drawExitTile(px, py, time) {
  const pulse = 0.82 + Math.sin(time * 3.2) * 0.18;
  const glow = ctx.createRadialGradient(
    px + TILE_SIZE / 2,
    py + TILE_SIZE / 2,
    2,
    px + TILE_SIZE / 2,
    py + TILE_SIZE / 2,
    TILE_SIZE / 1.1
  );
  glow.addColorStop(0, `rgba(94, 210, 112, ${0.4 * pulse})`);
  glow.addColorStop(1, "rgba(30, 80, 38, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

  ctx.fillStyle = "#365b3d";
  ctx.fillRect(px + 6, py + 3, TILE_SIZE - 12, TILE_SIZE - 6);
  ctx.fillStyle = "#66b77b";
  ctx.fillRect(px + 9, py + 6, TILE_SIZE - 18, TILE_SIZE - 12);
}

function drawHoleTile(px, py) {
  ctx.fillStyle = "#08090b";
  ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
  ctx.strokeStyle = "rgba(74, 52, 32, 0.65)";
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
}

function drawTile(x, y, type, time) {
  const px = x * TILE_SIZE;
  const py = y * TILE_SIZE;

  ctx.fillStyle = "rgba(15, 15, 17, 0.22)";
  ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

  if (type === "solid") {
    drawRockTile(x, y, px, py);
  } else if (type === "brick") {
    drawBrickTile(x, y, px, py);
  } else if (type === "ladder") {
    drawLadderTile(px, py);
  } else if (type === "rope") {
    drawRopeTile(px, py);
  } else if (type === "gold") {
    drawGoldTile(px, py, time);
  } else if (type === "exit") {
    drawExitTile(px, py, time);
  } else if (type === "hole") {
    drawHoleTile(px, py);
  }

  ctx.strokeStyle = "rgba(0, 0, 0, 0.22)";
  ctx.lineWidth = 1;
  ctx.strokeRect(px, py, TILE_SIZE, TILE_SIZE);
}

function drawLimb(x1, y1, x2, y2, color, width = 3) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawHead(x, y, facing, skinColor, helmetColor) {
  ctx.fillStyle = skinColor;
  ctx.beginPath();
  ctx.arc(x, y, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#191919";
  ctx.fillRect(x + facing - 1, y - 1, 2, 2);

  if (helmetColor) {
    ctx.fillStyle = helmetColor;
    ctx.fillRect(x - 5, y - 4, 10, 3);
  }
}

function drawGoldPouch(x, y) {
  ctx.fillStyle = "#d8b246";
  ctx.fillRect(x - 2, y - 2, 4, 4);
  ctx.fillStyle = "#7c5f1d";
  ctx.fillRect(x - 2, y - 2, 4, 1);
}

function drawPerson(position, options) {
  const px = position.x * TILE_SIZE;
  const py = position.y * TILE_SIZE;
  const centerX = px + TILE_SIZE / 2;
  const phase = options.phase;
  const moving = options.moving && !options.trapped;
  const pose = options.pose ?? (moving ? "run" : "idle");
  const facing = options.facing === ACTION.LEFT ? -1 : 1;

  ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
  ctx.beginPath();
  ctx.ellipse(centerX, py + TILE_SIZE - 1, pose === "rope" ? 5 : 7, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  if (pose === "rope") {
    const ropeY = py + TILE_SIZE / 2;
    const handShift = moving ? Math.sin(phase) * 3.6 : 0;
    const bodyShift = moving ? Math.sin(phase * 0.5) * 1.2 : 0;
    const shoulderY = ropeY + 5;
    const hipY = ropeY + 14;
    const leftHandX = centerX - 6 + handShift * facing;
    const rightHandX = centerX + 6 - handShift * facing;
    const legShift = moving ? Math.sin(phase + Math.PI / 2) * 2.4 : 0;

    drawLimb(
      centerX - 3 + bodyShift,
      shoulderY,
      leftHandX,
      ropeY - 1,
      options.shirtColor,
      2
    );
    drawLimb(
      centerX + 3 + bodyShift,
      shoulderY,
      rightHandX,
      ropeY - 1,
      options.shirtColor,
      2
    );

    ctx.fillStyle = options.shirtColor;
    ctx.fillRect(centerX - 5 + bodyShift, shoulderY - 1, 10, 10);

    drawLimb(
      centerX - 2 + bodyShift,
      hipY,
      centerX - 5 + legShift * facing,
      hipY + 6,
      options.pantsColor,
      3
    );
    drawLimb(
      centerX + 2 + bodyShift,
      hipY,
      centerX + 5 - legShift * facing,
      hipY + 6,
      options.pantsColor,
      3
    );
    drawLimb(
      centerX - 5 + legShift * facing,
      hipY + 6,
      centerX - 2 + legShift * 0.4 * facing,
      hipY + 10,
      options.pantsColor,
      2
    );
    drawLimb(
      centerX + 5 - legShift * facing,
      hipY + 6,
      centerX + 2 - legShift * 0.4 * facing,
      hipY + 10,
      options.pantsColor,
      2
    );

    drawHead(centerX + bodyShift, shoulderY - 6, facing, options.skinColor, options.helmetColor);

    if (options.carryingGold) {
      drawGoldPouch(centerX + bodyShift + facing * 6, hipY + 4);
    }
    return;
  }

  if (pose === "ladder") {
    const climb = moving ? Math.sin(phase) * 3 : 0;
    const shoulderY = py + 10;
    const hipY = shoulderY + 10;
    const leftHandY = shoulderY - 4 + climb;
    const rightHandY = shoulderY + 2 - climb;
    const leftFootY = hipY + 9 - climb;
    const rightFootY = hipY + 6 + climb;

    drawLimb(centerX - 3, shoulderY, centerX - 6, leftHandY, options.shirtColor, 2);
    drawLimb(centerX + 3, shoulderY, centerX + 6, rightHandY, options.shirtColor, 2);

    ctx.fillStyle = options.shirtColor;
    ctx.fillRect(centerX - 5, shoulderY - 1, 10, 10);

    drawLimb(centerX - 2, hipY, centerX - 4, leftFootY, options.pantsColor, 3);
    drawLimb(centerX + 2, hipY, centerX + 4, rightFootY, options.pantsColor, 3);

    drawHead(centerX, shoulderY - 6, facing, options.skinColor, options.helmetColor);

    if (options.carryingGold) {
      drawGoldPouch(centerX + facing * 6, hipY + 4);
    }
    return;
  }

  if (pose === "fall") {
    const spread = moving ? Math.sin(phase) * 1.6 : 0;
    const shoulderY = py + 10;
    const hipY = shoulderY + 10;

    drawLimb(centerX - 3, shoulderY, centerX - 7 - spread, shoulderY - 5, options.shirtColor, 2);
    drawLimb(centerX + 3, shoulderY, centerX + 7 + spread, shoulderY - 5, options.shirtColor, 2);

    ctx.fillStyle = options.shirtColor;
    ctx.fillRect(centerX - 5, shoulderY - 1, 10, 10);

    drawLimb(centerX - 2, hipY, centerX - 6, hipY + 8, options.pantsColor, 3);
    drawLimb(centerX + 2, hipY, centerX + 6, hipY + 8, options.pantsColor, 3);

    drawHead(centerX, shoulderY - 6, facing, options.skinColor, options.helmetColor);

    if (options.carryingGold) {
      drawGoldPouch(centerX + facing * 5, hipY + 5);
    }
    return;
  }

  const stride = moving ? Math.sin(phase) * 3.4 : 0;
  const armSwing = moving ? Math.sin(phase + Math.PI / 2) * 2.5 : 0;
  const bob = moving ? Math.abs(Math.sin(phase)) * 1.2 : 0;
  const groundY = py + TILE_SIZE - 1;
  const hipY = groundY - 8 - bob;
  const shoulderY = groundY - 16 - bob;

  drawLimb(centerX - 2, hipY, centerX - 4 + stride, groundY, options.pantsColor, 3);
  drawLimb(centerX + 2, hipY, centerX + 4 - stride, groundY, options.pantsColor, 3);

  drawLimb(
    centerX - 4,
    shoulderY,
    centerX - 7 + armSwing * facing,
    shoulderY + 6,
    options.shirtColor,
    2
  );
  drawLimb(
    centerX + 4,
    shoulderY,
    centerX + 7 - armSwing * facing,
    shoulderY + 6,
    options.shirtColor,
    2
  );

  ctx.fillStyle = options.shirtColor;
  ctx.fillRect(centerX - 5, shoulderY - 1, 10, 10);
  drawHead(centerX, shoulderY - 6, facing, options.skinColor, options.helmetColor);

  if (options.carryingGold) {
    drawGoldPouch(centerX + facing * 6, hipY + 3);
  }
}

function renderHud() {
  scoreEl.textContent = String(getDisplayScore());
  goldEl.textContent = String(getRemainingGold());
  livesEl.textContent = String(lives);
  levelEl.textContent = `${levelIndex + 1}/${campaignLevels.length}`;
  enemiesEl.textContent = String(state.guards.length);

  const danger = state.guards.some(
    (guard) => Math.abs(guard.x - state.player.x) + Math.abs(guard.y - state.player.y) <= 2
  );

  if (campaignStatus === "game-over") {
    statusEl.textContent = "Game Over - Press R";
    statusEl.dataset.state = "lost";
    return;
  }

  if (campaignStatus === "campaign-cleared") {
    statusEl.textContent = "Campaign Cleared";
    statusEl.dataset.state = "won";
    return;
  }

  if (danger) {
    statusEl.textContent = "Danger Close";
    statusEl.dataset.state = "danger";
    return;
  }

  if (state.exitUnlocked) {
    statusEl.textContent = "Exit Unlocked";
    statusEl.dataset.state = "open";
    return;
  }

  statusEl.textContent = "Collect Gold";
  statusEl.dataset.state = "running";
}

function render(alpha, time) {
  drawBackdrop(time);

  for (let y = 0; y < state.height; y += 1) {
    for (let x = 0; x < state.width; x += 1) {
      drawTile(x, y, getTileForRender(state, x, y), time);
    }
  }

  const playerPosition = interpolatePosition(previousState.player, state.player, alpha);
  const playerMoving = distance(previousState.player, state.player) > 0;
  const playerSurface = getActorSurface(state, state.player);
  const playerPose = playerSurface.onRope
    ? "rope"
    : playerSurface.onLadder
      ? "ladder"
      : playerSurface.falling
        ? "fall"
        : playerMoving
          ? "run"
          : "idle";

  drawPerson(playerPosition, {
    moving: playerMoving,
    phase: (state.tick + alpha) * 0.9,
    facing: playerFacing,
    trapped: false,
    pose: playerPose,
    carryingGold: false,
    shirtColor: "#4f84f6",
    pantsColor: "#22395f",
    skinColor: "#f0cdac",
    helmetColor: "#d6e3ff"
  });

  for (let i = 0; i < state.guards.length; i += 1) {
    const guard = state.guards[i];
    const previousGuard = previousState.guards[i] ?? guard;
    const guardPosition = interpolatePosition(previousGuard, guard, alpha);
    const guardMoving = distance(previousGuard, guard) > 0;
    const guardSurface = getActorSurface(state, guard);
    const guardPose = guard.trapTicks > 0
      ? "idle"
      : guardSurface.onRope
        ? "rope"
        : guardSurface.onLadder
          ? "ladder"
          : guardSurface.falling
            ? "fall"
            : guardMoving
              ? "run"
              : "idle";

    drawPerson(guardPosition, {
      moving: guardMoving,
      phase: (state.tick + alpha + i * 0.7) * 0.88,
      facing: guard.facing ?? ACTION.LEFT,
      trapped: guard.trapTicks > 0,
      pose: guardPose,
      carryingGold: guard.carryingGold,
      shirtColor: "#cf4e4a",
      pantsColor: "#4a1818",
      skinColor: "#d8b18c",
      helmetColor: "#f1b3ae"
    });
  }

  renderHud();
}

function applyAction(action) {
  if (campaignStatus !== "running") {
    return;
  }

  if (action === ACTION.DIG_LEFT || action === ACTION.DIG_RIGHT) {
    pendingDig = action;
    return;
  }

  pressed = action;
  if (action === ACTION.LEFT || action === ACTION.RIGHT) {
    playerFacing = action;
  }
}

function releaseAction(action) {
  if (pressed === action) {
    pressed = ACTION.NONE;
  }
}

function processTickEvents(previousTickState) {
  if (state.score > previousTickState.score) {
    audio.playSfx("gold");
  }

  if (state.holes.size > previousTickState.holes.size) {
    audio.playSfx("dig");
  }

  const trapTriggered = state.guards.some((guard, index) => {
    const previousGuard = previousTickState.guards[index];
    const previousTrapTicks = previousGuard ? previousGuard.trapTicks : 0;
    return guard.trapTicks > 0 && previousTrapTicks === 0;
  });

  if (trapTriggered) {
    audio.playSfx("trap");
  }
}

function processStateTransitions() {
  if (state.status === "lost") {
    audio.playSfx("hit");
    lives -= 1;

    if (lives > 0) {
      initializeLevel(levelIndex, false);
      audio.playSfx("respawn");
    } else {
      campaignStatus = "game-over";
      pressed = ACTION.NONE;
      pendingDig = ACTION.NONE;
    }
    return;
  }

  if (state.status === "won") {
    totalScore += state.score + LEVEL_CLEAR_BONUS + levelIndex * 50;
    audio.playSfx("win");

    if (levelIndex < campaignLevels.length - 1) {
      initializeLevel(levelIndex + 1, true);
    } else {
      campaignStatus = "campaign-cleared";
      pressed = ACTION.NONE;
      pendingDig = ACTION.NONE;
    }
  }
}

document.addEventListener("keydown", (event) => {
  unlockAudioFromInteraction();

  const normalized = event.key.length === 1 ? event.key.toLowerCase() : event.key;

  if (normalized === "z") {
    event.preventDefault();
    applyAction(ACTION.DIG_LEFT);
    return;
  }

  if (normalized === "x") {
    event.preventDefault();
    applyAction(ACTION.DIG_RIGHT);
    return;
  }

  if (normalized === "r") {
    resetCampaign();
    return;
  }

  if (normalized === "m") {
    toggleAudio();
    return;
  }

  const action = keyToAction[normalized];
  if (action) {
    event.preventDefault();
    applyAction(action);
  }
});

document.addEventListener("keyup", (event) => {
  const normalized = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const action = keyToAction[normalized];
  if (action) {
    releaseAction(action);
  }
});

document.querySelectorAll("[data-input]").forEach((button) => {
  const action = button.getAttribute("data-input");

  if (action === ACTION.DIG_LEFT || action === ACTION.DIG_RIGHT) {
    button.addEventListener("click", () => {
      unlockAudioFromInteraction();
      applyAction(action);
    });
    return;
  }

  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    unlockAudioFromInteraction();
    applyAction(action);
  });

  button.addEventListener("pointerup", () => releaseAction(action));
  button.addEventListener("pointerleave", () => releaseAction(action));
  button.addEventListener("pointercancel", () => releaseAction(action));
  button.addEventListener("click", () => {
    unlockAudioFromInteraction();
    applyAction(action);
    setTimeout(() => releaseAction(action), TICK_MS + 20);
  });
});

restartButton.addEventListener("click", () => {
  unlockAudioFromInteraction();
  resetCampaign();
});

if (audioButton) {
  audioButton.addEventListener("click", () => {
    unlockAudioFromInteraction();
    toggleAudio();
  });
}

audio.setEnabled(audioEnabled);
updateAudioButton();
resizeCanvasForLevel();
audio.playSfx("level");

let last = performance.now();
let accumulator = 0;

function frame(now) {
  const delta = Math.min(80, now - last);
  accumulator += delta;
  last = now;

  while (accumulator >= TICK_MS) {
    if (campaignStatus === "running") {
      const action = pendingDig !== ACTION.NONE ? pendingDig : pressed;
      const previousTickState = state;
      previousState = state;
      state = update(state, action);
      pendingDig = ACTION.NONE;

      processTickEvents(previousTickState);
      processStateTransitions();
    }

    accumulator -= TICK_MS;
  }

  render(accumulator / TICK_MS, now / 1000);
  requestAnimationFrame(frame);
}

render(1, performance.now() / 1000);
requestAnimationFrame(frame);
