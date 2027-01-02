(() => {
  "use strict";

  const LOGICAL_W = 960;
  const LOGICAL_H = 540;

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const startBtn = document.getElementById("start-btn");
  const nextDoorBtn = document.getElementById("next-door-btn");
  const retryBtn = document.getElementById("retry-btn");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlaySubtitle = document.getElementById("overlay-subtitle");
  const overlayStats = document.getElementById("overlay-stats");
  const doorEl = document.getElementById("door-value");
  const stepsEl = document.getElementById("steps-value");
  const scoreEl = document.getElementById("score-value");
  const timeEl = document.getElementById("time-value");
  const comboEl = document.getElementById("combo-value");
  const pointerEl = document.getElementById("pointer-readout");

  // Keep logical canvas resolution fixed at 960 x 540
  canvas.width = LOGICAL_W;
  canvas.height = LOGICAL_H;

  const DIRS = ["up", "down", "left", "right"];
  const ARROWS = {
    up: "↑",
    down: "↓",
    left: "←",
    right: "→",
  };
  const DIR_COLORS = {
    up: "#38f2ff",
    down: "#ff4fd8",
    left: "#ffd166",
    right: "#7dff8b",
  };
  const KEY_MAP = {
    ArrowUp: "up",
    KeyW: "up",
    ArrowDown: "down",
    KeyS: "down",
    ArrowLeft: "left",
    KeyA: "left",
    ArrowRight: "right",
    KeyD: "right",
  };

  const LEVEL_CONFIGS = {
    1: {
      id: 1,
      label: "TRAINING ROOM  •  NO TIME PRESSURE",
      bpm: 108,
      sequenceLength: 4,
      timeLimit: null,
      onBeatWindow: 0.22,
      blockersEnabled: false,
      blockerSpeed: 0,
      accentColor: "#38f2ff",
    },
    2: {
      id: 2,
      label: "LEVEL 2  •  MOVING BLOCKERS & TIGHT TIMING",
      bpm: 132,
      sequenceLength: 6,
      timeLimit: 20,
      onBeatWindow: 0.14,
      blockersEnabled: true,
      blockerSpeed: 135,
      blockerCycleDuration: 3.2,
      blockerOpenWindow: 1.6,
      blockerTelegraphWindow: 0.6,
      accentColor: "#ff4fd8",
    },
  };

  function getLevelConfig(levelNumber) {
    if (LEVEL_CONFIGS[levelNumber]) return LEVEL_CONFIGS[levelNumber];
    return {
      id: levelNumber,
      label: `LEVEL ${levelNumber}  •  MOVING BLOCKERS & TIGHT TIMING`,
      bpm: Math.min(132 + (levelNumber - 2) * 6, 160),
      sequenceLength: Math.min(6 + Math.floor((levelNumber - 2) / 2), 8),
      timeLimit: Math.max(14, 20 - (levelNumber - 2) * 2),
      onBeatWindow: 0.14,
      blockersEnabled: true,
      blockerSpeed: 135 + (levelNumber - 2) * 25,
      blockerCycleDuration: Math.max(2.4, 3.2 - (levelNumber - 2) * 0.2),
      blockerOpenWindow: Math.max(1.1, 1.6 - (levelNumber - 2) * 0.15),
      blockerTelegraphWindow: 0.6,
      accentColor: "#ff4fd8",
    };
  }

  const state = {
    running: false,
    door: 1,
    levelConfig: LEVEL_CONFIGS[1],
    score: 0,
    combo: 0,
    elapsedTime: 0,
    hudFrozen: false,
    bpm: 108,
    beatTimer: 0,
    beatPulse: 0,
    blockerPhase: 0,
    level2Constraint: {
      active: false,
      timeLimit: null,
      blockerDangerZone: false,
      blockerState: "open",
      blockerProgress: 0,
    },
    expectedSequence: [],
    playerAttempt: [],
    pendingActions: [],
    stepIndex: 0,
    heldKeys: new Set(),
    doorOpenProgress: 0,
    doorOpening: false,
    doorObject: null,
    lockNodes: [],
    sequencePads: [],
    shakeTime: 0,
    feedback: "",
    feedbackColor: "#38f2ff",
    feedbackAlpha: 0,
    dancerPose: "idle",
    poseTimer: 0,
    firstSuccessDone: false,
    pointer: { x: 0, y: 0, inside: false },
    lastTime: 0,
    rafId: null,
  };

  let audioCtx = null;

  function ensureAudio() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function playTone(freq, duration, type = "sine", gainValue = 0.08) {
    if (!audioCtx || audioCtx.state !== "running") return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function getPointerPos(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? LOGICAL_W / rect.width : 1;
    const scaleY = rect.height > 0 ? LOGICAL_H / rect.height : 1;
    return {
      x: Math.max(0, Math.min(LOGICAL_W, (event.clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(LOGICAL_H, (event.clientY - rect.top) * scaleY)),
    };
  }

  function updatePointerReadout() {
    if (!pointerEl) return;
    if (!state.pointer.inside) {
      pointerEl.textContent = "PTR: --, --";
      return;
    }
    pointerEl.textContent = `PTR: ${Math.round(state.pointer.x)}, ${Math.round(state.pointer.y)}`;
  }

  canvas.addEventListener("pointermove", (event) => {
    const pos = getPointerPos(event);
    state.pointer.x = pos.x;
    state.pointer.y = pos.y;
    state.pointer.inside = true;
    updatePointerReadout();
  });

  canvas.addEventListener("pointerleave", () => {
    state.pointer.inside = false;
    updatePointerReadout();
  });

  function isPointInPad(px, py, pad) {
    return (
      px >= pad.x &&
      px <= pad.x + pad.w &&
      py >= pad.y &&
      py <= pad.y + pad.h
    );
  }

  canvas.addEventListener("pointerdown", (event) => {
    const pos = getPointerPos(event);
    state.pointer.x = pos.x;
    state.pointer.y = pos.y;
    state.pointer.inside = true;
    updatePointerReadout();

    if (!state.running || state.doorOpening) return;
    for (const pad of state.sequencePads) {
      if (pad.state !== "completed" && isPointInPad(pos.x, pos.y, pad)) {
        dispatchAction(pad.dir);
        break;
      }
    }
  });

  function generateSequence(levelConfig) {
    const length = levelConfig.sequenceLength;
    const seq = [];
    for (let i = 0; i < length; i++) {
      seq.push(DIRS[Math.floor(Math.random() * DIRS.length)]);
    }
    return seq;
  }

  function updateHud() {
    doorEl.textContent = String(state.door);
    stepsEl.textContent = `${state.stepIndex}/${state.expectedSequence.length || state.levelConfig.sequenceLength}`;
    scoreEl.textContent = String(state.score);
    if (state.levelConfig.timeLimit !== null) {
      const remaining = Math.max(0, state.levelConfig.timeLimit - state.elapsedTime);
      timeEl.textContent = `${remaining.toFixed(1)}s`;
    } else {
      timeEl.textContent = `${state.elapsedTime.toFixed(1)}s`;
    }
    comboEl.textContent = String(state.combo);
  }

  function showFeedback(text, color) {
    state.feedback = text;
    state.feedbackColor = color;
    state.feedbackAlpha = 1;
  }

  function createInteractiveObjects(seq) {
    const doorW = 280;
    const doorH = 160;
    const doorX = (LOGICAL_W - doorW) / 2;
    const doorY = 36;

    const doorObject = {
      id: "exit-door",
      shape: "rect",
      x: doorX,
      y: doorY,
      w: doorW,
      h: doorH,
      state: "idle",
      openProgress: 0,
      resetValue: { x: doorX, y: doorY, w: doorW, h: doorH, state: "idle", openProgress: 0 },
    };

    const count = seq.length;
    const nodeGap = 14;
    const nodeR = 10;
    const totalNodeW = count * (nodeR * 2) + (count - 1) * nodeGap;
    const nodeStartX = LOGICAL_W / 2 - totalNodeW / 2 + nodeR;
    const nodeY = doorY + doorH + 24;

    const lockNodes = seq.map((dir, index) => {
      const x = nodeStartX + index * (nodeR * 2 + nodeGap);
      const initialState = index === 0 ? "selected" : "idle";
      return {
        id: `lock-${index}`,
        index,
        dir,
        shape: "circle",
        x,
        y: nodeY,
        r: nodeR,
        state: initialState,
        resetValue: { x, y: nodeY, r: nodeR, state: initialState },
      };
    });

    const tile = 58;
    const gap = 14;
    const totalW = count * tile + (count - 1) * gap;
    const startX = (LOGICAL_W - totalW) / 2;
    const padY = LOGICAL_H - 96;

    const sequencePads = seq.map((dir, index) => {
      const x = startX + index * (tile + gap);
      const initialState = index === 0 ? "selected" : "idle";
      return {
        id: `pad-${index}`,
        index,
        dir,
        shape: "rect",
        x,
        y: padY,
        w: tile,
        h: tile,
        state: initialState,
        resetValue: { x, y: padY, w: tile, h: tile, state: initialState },
      };
    });

    state.doorObject = doorObject;
    state.lockNodes = lockNodes;
    state.sequencePads = sequencePads;
  }

  function syncInteractiveStates() {
    if (!state.doorObject) return;
    if (state.doorOpening || state.stepIndex >= state.expectedSequence.length) {
      state.doorObject.state = "completed";
    } else if (state.stepIndex > 0) {
      state.doorObject.state = "selected";
    } else {
      state.doorObject.state = "idle";
    }
    state.doorObject.openProgress = state.doorOpenProgress;

    for (let i = 0; i < state.lockNodes.length; i++) {
      const node = state.lockNodes[i];
      if (state.doorOpening || i < state.stepIndex) {
        node.state = "completed";
      } else if (i === state.stepIndex) {
        node.state = "selected";
      } else {
        node.state = "idle";
      }
    }

    for (let i = 0; i < state.sequencePads.length; i++) {
      const pad = state.sequencePads[i];
      if (state.doorOpening || i < state.stepIndex) {
        pad.state = "completed";
      } else if (i === state.stepIndex) {
        pad.state = "selected";
      } else {
        pad.state = "idle";
      }
    }
  }

  function resetInteractiveObjects() {
    if (state.doorObject) {
      Object.assign(state.doorObject, state.doorObject.resetValue);
    }
    for (const node of state.lockNodes) {
      Object.assign(node, node.resetValue);
    }
    for (const pad of state.sequencePads) {
      Object.assign(pad, pad.resetValue);
    }
  }

  function clearHeldInput() {
    state.heldKeys.clear();
  }

  function dispatchAction(dir) {
    if (!state.running || state.doorOpening) return;
    state.pendingActions.push(dir);
  }

  function loadLevel(levelNumber, resetScore) {
    clearHeldInput();
    const config = getLevelConfig(levelNumber);
    state.running = true;
    state.levelWon = false;
    state.door = levelNumber;
    state.levelConfig = config;
    if (resetScore) {
      state.score = 0;
    }
    state.combo = 0;
    state.elapsedTime = 0;
    state.hudFrozen = false;
    state.bpm = config.bpm;
    state.beatTimer = 0;
    state.beatPulse = 0;
    state.blockerPhase = 0;
    state.level2Constraint = {
      active: config.blockersEnabled,
      timeLimit: config.timeLimit,
      blockerDangerZone: false,
      blockerState: "open",
      blockerProgress: 0,
    };
    state.expectedSequence = generateSequence(config);
    state.playerAttempt = [];
    state.pendingActions = [];
    createInteractiveObjects(state.expectedSequence);
    resetInteractiveObjects();
    state.stepIndex = 0;
    state.doorOpenProgress = 0;
    state.doorOpening = false;
    state.shakeTime = 0;
    state.dancerPose = "idle";
    state.poseTimer = 0;
    state.feedbackAlpha = 0;
    if (levelNumber === 1) {
      state.firstSuccessDone = false;
    }
    overlayTitle.textContent = "DANCE ESCAPE";
    overlaySubtitle.textContent = "Perform the movement sequence to unlock each door and escape on the beat.";
    overlayStats.classList.add("hidden");
    nextDoorBtn.classList.add("hidden");
    startBtn.textContent = "START";
    overlay.classList.add("hidden");
    showFeedback(levelNumber === 1 ? "TRAINING — NO TIMER" : `LEVEL ${levelNumber}`, config.accentColor);
    updateHud();
  }

  function startGame() {
    ensureAudio();
    loadLevel(1, true);
  }

  function showFailOverlay(reason) {
    state.running = false;
    state.levelWon = false;
    state.hudFrozen = true;
    overlayTitle.textContent = "LOCKED OUT!";
    overlaySubtitle.textContent = reason;
    overlayStats.textContent = `LEVEL ${state.door}  •  SCORE ${state.score}  •  STEPS ${state.stepIndex}/${state.expectedSequence.length}  •  COMBO ${state.combo}`;
    overlayStats.classList.remove("hidden");
    startBtn.textContent = "RETRY";
    nextDoorBtn.classList.add("hidden");
    overlay.classList.remove("hidden");
  }

  function showWinOverlay() {
    state.running = false;
    state.levelWon = true;
    state.hudFrozen = true;
    overlayTitle.textContent = `DOOR ${state.door} UNLOCKED!`;
    overlaySubtitle.textContent = `Success: all ${state.expectedSequence.length} movement steps matched in sequence.`;
    const timeLabel = state.levelConfig.timeLimit !== null
      ? `LEFT ${Math.max(0, state.levelConfig.timeLimit - state.elapsedTime).toFixed(1)}s`
      : `TIME ${state.elapsedTime.toFixed(1)}s`;
    overlayStats.textContent = `SCORE ${state.score}  •  ${timeLabel}  •  STEPS ${state.stepIndex}/${state.expectedSequence.length}  •  COMBO ${state.combo}`;
    overlayStats.classList.remove("hidden");
    startBtn.textContent = "RETRY";
    nextDoorBtn.classList.remove("hidden");
    overlay.classList.remove("hidden");
  }

  function nextDoor() {
    ensureAudio();
    loadLevel(state.door + 1, false);
  }

  function processActionInUpdate(dir) {
    if (!state.running || state.doorOpening) return;

    state.dancerPose = dir;
    state.poseTimer = 0.22;

    // Compare input strictly against its required position in expectedSequence
    const requiredIndex = state.playerAttempt.length;
    if (requiredIndex >= state.expectedSequence.length) return; // Prevent double credit
    const requiredDir = state.expectedSequence[requiredIndex];
    const activePad = state.sequencePads[requiredIndex];
    if (activePad && activePad.state === "completed") return; // Already credited

    // Level 2+ only rule: moving blockers block moves while inside the danger zone
    if (state.level2Constraint.active && state.level2Constraint.blockerDangerZone) {
      state.combo = 0;
      state.shakeTime = 0.2;
      playTone(130, 0.16, "sawtooth", 0.08);
      showFeedback("BLOCKED! WAIT FOR GAP", "#ff4f7a");
      updateHud();
      return;
    }

    if (dir === requiredDir) {
      state.playerAttempt.push(dir);
      const beatInterval = 60 / state.bpm;
      const beatPhase = state.beatTimer / beatInterval;
      const win = state.levelConfig.onBeatWindow;
      const onBeat = beatPhase < win || beatPhase > 1 - win;
      state.combo += 1;
      const points = (onBeat ? 150 : 100) + state.combo * 10;
      state.score += points;
      state.stepIndex = state.playerAttempt.length;
      if (!state.firstSuccessDone) {
        state.firstSuccessDone = true;
      }
      playTone(onBeat ? 520 + state.stepIndex * 60 : 400 + state.stepIndex * 45, 0.14, "triangle", 0.09);
      showFeedback(onBeat ? "ON BEAT!" : "GOOD", onBeat ? "#ffd166" : "#7dff8b");

      if (state.stepIndex >= state.expectedSequence.length) {
        state.doorOpening = true;
        state.hudFrozen = true;
        state.score += 250;
        playTone(660, 0.2, "triangle", 0.1);
        playTone(880, 0.28, "sine", 0.09);
        showFeedback("UNLOCKED!", "#38f2ff");
      }
      syncInteractiveStates();
      updateHud();
    } else {
      // Single wrong entry resets only the player attempt (tutorial: no timer, no penalty death)
      state.combo = 0;
      state.playerAttempt = [];
      state.pendingActions = [];
      state.stepIndex = 0;
      state.shakeTime = 0.25;
      resetInteractiveObjects();
      playTone(150, 0.2, "sawtooth", 0.07);
      showFeedback("WRONG ENTRY!", "#ff4f7a");
      updateHud();
    }
  }

  window.addEventListener("keydown", (event) => {
    if (event.code === "KeyR" && !event.repeat) {
      event.preventDefault();
      startGame();
      return;
    }
    const dir = KEY_MAP[event.code];
    if (!dir) return;
    event.preventDefault();
    if (!state.heldKeys.has(event.code) && !event.repeat) {
      state.heldKeys.add(event.code);
      dispatchAction(dir);
    }
  });

  window.addEventListener("keyup", (event) => {
    state.heldKeys.delete(event.code);
  });

  window.addEventListener("blur", clearHeldInput);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearHeldInput();
  });

  startBtn.addEventListener("click", startGame);
  nextDoorBtn.addEventListener("click", nextDoor);
  retryBtn.addEventListener("click", startGame);

  function update(dt) {
    // Process queued level-1 movement inputs inside the existing update loop
    while (state.pendingActions.length > 0 && state.running && !state.doorOpening) {
      const nextDir = state.pendingActions.shift();
      processActionInUpdate(nextDir);
    }

    if (state.running && !state.doorOpening && !state.hudFrozen) {
      state.elapsedTime += dt;
      if (state.levelConfig.timeLimit !== null) {
        const remaining = Math.max(0, state.levelConfig.timeLimit - state.elapsedTime);
        timeEl.textContent = `${remaining.toFixed(1)}s`;
      } else {
        timeEl.textContent = `${state.elapsedTime.toFixed(1)}s`;
      }
      if (state.levelConfig.blockersEnabled) {
        const cycleDuration = state.levelConfig.blockerCycleDuration || 3.2;
        const openEnd = state.levelConfig.blockerOpenWindow || 1.6;
        const telegraphEnd = openEnd + (state.levelConfig.blockerTelegraphWindow || 0.6);
        const sweepDuration = Math.max(0.4, cycleDuration - telegraphEnd);
        state.blockerPhase = (state.blockerPhase + dt) % cycleDuration;
        const t = state.blockerPhase;
        if (t < openEnd) {
          state.level2Constraint.blockerState = "open";
          state.level2Constraint.blockerProgress = 0;
          state.level2Constraint.blockerDangerZone = false;
        } else if (t < telegraphEnd) {
          state.level2Constraint.blockerState = "telegraph";
          state.level2Constraint.blockerProgress = 0;
          state.level2Constraint.blockerDangerZone = false;
        } else {
          state.level2Constraint.blockerState = "sweep";
          const sweepNorm = (t - telegraphEnd) / sweepDuration;
          state.level2Constraint.blockerProgress = Math.sin(sweepNorm * Math.PI);
          state.level2Constraint.blockerDangerZone = true;
        }
      } else {
        state.level2Constraint.blockerState = "open";
        state.level2Constraint.blockerProgress = 0;
        state.level2Constraint.blockerDangerZone = false;
      }
      if (
        state.level2Constraint.active &&
        state.level2Constraint.timeLimit !== null &&
        state.elapsedTime >= state.level2Constraint.timeLimit
      ) {
        showFailOverlay("Time expired before the door sequence was completed.");
        return;
      }
    }

    const beatInterval = 60 / state.bpm;
    state.beatTimer += dt;
    if (state.beatTimer >= beatInterval) {
      state.beatTimer -= beatInterval;
      state.beatPulse = 1;
      if (state.running) {
        playTone(120, 0.05, "sine", 0.04);
      }
    }

    state.beatPulse = Math.max(0, state.beatPulse - dt * 3.2);
    state.shakeTime = Math.max(0, state.shakeTime - dt);
    state.feedbackAlpha = Math.max(0, state.feedbackAlpha - dt * 1.4);

    if (state.poseTimer > 0) {
      state.poseTimer -= dt;
      if (state.poseTimer <= 0) {
        state.dancerPose = "idle";
      }
    }

    if (state.doorOpening) {
      state.doorOpenProgress = Math.min(1, state.doorOpenProgress + dt * 1.15);
      if (state.doorOpenProgress >= 1) {
        state.doorOpening = false;
        showWinOverlay();
      }
    }
  }

  function drawBackground() {
    // Low-contrast studio wall backdrop
    const wallGrad = ctx.createLinearGradient(0, 0, 0, 260);
    wallGrad.addColorStop(0, "#0b091a");
    wallGrad.addColorStop(1, "#16122e");
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, LOGICAL_W, 260);

    // Subtle acoustic wall panels
    ctx.fillStyle = "rgba(255, 255, 255, 0.025)";
    ctx.strokeStyle = "rgba(120, 108, 175, 0.14)";
    ctx.lineWidth = 1;
    for (let x = 28; x < LOGICAL_W - 28; x += 92) {
      if (x > 290 && x < 640) continue; // Keep clear behind door
      ctx.fillRect(x, 42, 68, 168);
      ctx.strokeRect(x, 42, 68, 168);
    }

    // Distant ceiling light truss
    ctx.strokeStyle = "rgba(110, 98, 160, 0.25)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 20);
    ctx.lineTo(LOGICAL_W, 20);
    ctx.stroke();

    // Subtle speaker stacks (background silhouette)
    ctx.fillStyle = "#120f26";
    ctx.strokeStyle = "rgba(110, 98, 160, 0.2)";
    ctx.lineWidth = 2;
    [48, LOGICAL_W - 118].forEach((sx) => {
      ctx.fillRect(sx, 118, 70, 142);
      ctx.strokeRect(sx, 118, 70, 142);
      ctx.beginPath();
      ctx.arc(sx + 35, 162, 18 + state.beatPulse * 1.5, 0, Math.PI * 2);
      ctx.arc(sx + 35, 214, 22 + state.beatPulse * 2, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Low-contrast dance floor perspective
    const floorGrad = ctx.createLinearGradient(0, 240, 0, LOGICAL_H);
    floorGrad.addColorStop(0, "#110d24");
    floorGrad.addColorStop(1, "#090714");
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, 240, LOGICAL_W, LOGICAL_H - 240);

    // Subtle perspective grid on floor
    const gridAlpha = 0.08 + state.beatPulse * 0.06;
    ctx.strokeStyle = `rgba(90, 120, 190, ${gridAlpha.toFixed(3)})`;
    ctx.lineWidth = 1;
    const vanishX = LOGICAL_W / 2;
    const vanishY = 120;
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(vanishX + i * 52, 240);
      ctx.lineTo(vanishX + i * 115, LOGICAL_H);
      ctx.stroke();
    }
    for (let y = 264; y < LOGICAL_H; y += 44) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(LOGICAL_W, y);
      ctx.stroke();
    }

    // Soft center spotlight pool (separates usable dancer area)
    const grad = ctx.createRadialGradient(
      LOGICAL_W / 2,
      LOGICAL_H * 0.62,
      20,
      LOGICAL_W / 2,
      LOGICAL_H * 0.62,
      250
    );
    grad.addColorStop(0, `rgba(255, 79, 216, ${0.16 + state.beatPulse * 0.08})`);
    grad.addColorStop(0.6, "rgba(56, 242, 255, 0.05)");
    grad.addColorStop(1, "rgba(9, 7, 20, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Level badge (Level 1 untimed training vs Level 2+ escalated)
    ctx.save();
    ctx.font = "700 12px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = state.levelConfig.blockersEnabled ? "rgba(255, 79, 216, 0.9)" : "rgba(158, 150, 199, 0.85)";
    ctx.fillText(state.levelConfig.label, 38, 36);
    ctx.restore();
  }

  function drawInactiveHazards() {
    ctx.save();
    const y = 322;
    const active = state.levelConfig.blockersEnabled;

    // Beam rail
    ctx.setLineDash([8, 10]);
    ctx.strokeStyle = active ? "rgba(255, 79, 216, 0.55)" : "rgba(120, 82, 130, 0.25)";
    ctx.lineWidth = active ? 2.5 : 2;
    ctx.beginPath();
    ctx.moveTo(76, y);
    ctx.lineTo(310, y);
    ctx.moveTo(650, y);
    ctx.lineTo(LOGICAL_W - 76, y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Moving blockers (Level 2+ only): Open Gap -> Telegraph Lane -> Sweep
    if (active) {
      const bState = state.level2Constraint.blockerState;
      const bProg = state.level2Constraint.blockerProgress;
      const offset = bProg * 160;
      const leftX = 96 + offset;
      const rightX = LOGICAL_W - 146 - offset;
      const danger = state.level2Constraint.blockerDangerZone;

      // Mark the blocker's lane clearly before it moves (telegraph) and during sweep
      if (bState === "telegraph" || bState === "sweep") {
        ctx.fillStyle = bState === "telegraph"
          ? "rgba(255, 209, 102, 0.2)"
          : "rgba(255, 79, 122, 0.22)";
        ctx.fillRect(76, y - 10, 234, 20);
        ctx.fillRect(650, y - 10, LOGICAL_W - 726, 20);
      }

      [leftX, rightX].forEach((bx) => {
        ctx.fillStyle = danger ? "#ff2255" : bState === "telegraph" ? "#ffd166" : "#ff4f7a";
        ctx.strokeStyle = danger ? "#ffffff" : "#ffd166";
        ctx.lineWidth = danger ? 3 : 2;
        ctx.beginPath();
        ctx.roundRect(bx, y - 14, 50, 28, 7);
        ctx.fill();
        ctx.stroke();
      });

      ctx.font = "800 12px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      if (bState === "open") {
        ctx.fillStyle = "#7dff8b";
        ctx.fillText("GAP OPEN — MOVE!", LOGICAL_W / 2, y - 24);
      } else if (bState === "telegraph") {
        ctx.fillStyle = "#ffd166";
        ctx.fillText("LANE MARKED — GET READY", LOGICAL_W / 2, y - 24);
      } else {
        ctx.fillStyle = "#ff4f7a";
        ctx.fillText("BLOCKED — WAIT!", LOGICAL_W / 2, y - 24);
      }
    }

    // Emitter housings
    [52, LOGICAL_W - 76].forEach((ex) => {
      ctx.fillStyle = active ? "#2b1236" : "#18132d";
      ctx.strokeStyle = active ? "#ff4fd8" : "#3f3264";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(ex, y - 16, 24, 32, 6);
      ctx.fill();
      ctx.stroke();

      // Standby or active lens
      ctx.fillStyle = active ? "#ff4f7a" : "#3a2a4d";
      ctx.beginPath();
      ctx.arc(ex + 12, y, 5, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = active ? "rgba(255, 79, 122, 0.9)" : "rgba(158, 150, 199, 0.45)";
    ctx.fillText(active ? "LIVE" : "OFF", 64, y + 28);
    ctx.fillText(active ? "LIVE" : "OFF", LOGICAL_W - 64, y + 28);
    ctx.restore();
  }

  function drawCornerMarkers() {
    const pad = 12;
    const len = 18;
    ctx.save();
    ctx.strokeStyle = "rgba(56, 242, 255, 0.55)";
    ctx.lineWidth = 2;

    // Top-left
    ctx.beginPath();
    ctx.moveTo(pad, pad + len);
    ctx.lineTo(pad, pad);
    ctx.lineTo(pad + len, pad);
    // Top-right
    ctx.moveTo(LOGICAL_W - pad - len, pad);
    ctx.lineTo(LOGICAL_W - pad, pad);
    ctx.lineTo(LOGICAL_W - pad, pad + len);
    // Bottom-left
    ctx.moveTo(pad, LOGICAL_H - pad - len);
    ctx.lineTo(pad, LOGICAL_H - pad);
    ctx.lineTo(pad + len, LOGICAL_H - pad);
    // Bottom-right
    ctx.moveTo(LOGICAL_W - pad - len, LOGICAL_H - pad);
    ctx.lineTo(LOGICAL_W - pad, LOGICAL_H - pad);
    ctx.lineTo(LOGICAL_W - pad, LOGICAL_H - pad - len);
    ctx.stroke();

    ctx.restore();
  }

  function drawDoor() {
    const door = state.doorObject;
    if (!door) return;
    const { x: doorX, y: doorY, w: doorW, h: doorH } = door;

    // Exit glow behind door
    ctx.fillStyle =
      door.state === "completed"
        ? "rgba(56, 242, 255, 0.35)"
        : door.state === "selected"
        ? "rgba(255, 209, 102, 0.14)"
        : "rgba(46, 37, 84, 0.35)";
    ctx.fillRect(doorX, doorY, doorW, doorH);

    // Sliding door panels
    const slide = (doorW / 2) * state.doorOpenProgress;
    ctx.fillStyle = door.state === "selected" ? "#241b45" : "#1c1636";
    ctx.strokeStyle =
      door.state === "completed"
        ? "#38f2ff"
        : door.state === "selected"
        ? "#ffd166"
        : "#5e4ea8";
    ctx.lineWidth = 3;

    ctx.fillRect(doorX - slide, doorY, doorW / 2, doorH);
    ctx.strokeRect(doorX - slide, doorY, doorW / 2, doorH);
    ctx.fillRect(doorX + doorW / 2 + slide, doorY, doorW / 2, doorH);
    ctx.strokeRect(doorX + doorW / 2 + slide, doorY, doorW / 2, doorH);

    // Door frame
    ctx.strokeStyle =
      door.state === "completed"
        ? "#38f2ff"
        : door.state === "selected"
        ? "#ffd166"
        : "#4d7c9b";
    ctx.lineWidth = 4;
    ctx.strokeRect(doorX - 4, doorY - 4, doorW + 8, doorH + 8);

    // Lock nodes (idle / selected / completed)
    for (const node of state.lockNodes) {
      ctx.beginPath();
      const pulseR = node.state === "selected" ? node.r + state.beatPulse * 2.5 : node.r;
      ctx.arc(node.x, node.y, pulseR, 0, Math.PI * 2);
      if (node.state === "completed") {
        ctx.fillStyle = "#38f2ff";
        ctx.strokeStyle = "#ffffff";
      } else if (node.state === "selected") {
        ctx.fillStyle = "#2b2048";
        ctx.strokeStyle = "#ffd166";
      } else {
        ctx.fillStyle = "#16112a";
        ctx.strokeStyle = "#5e4ea8";
      }
      ctx.fill();
      ctx.lineWidth = node.state === "selected" ? 3 : 2;
      ctx.stroke();
    }
  }

  function drawDancer() {
    const cx = LOGICAL_W / 2;
    const cy = LOGICAL_H * 0.62;
    let dx = 0;
    let dy = -state.beatPulse * 6;
    if (state.dancerPose === "left") dx = -28;
    if (state.dancerPose === "right") dx = 28;
    if (state.dancerPose === "up") dy -= 20;
    if (state.dancerPose === "down") dy += 18;

    // Beat ring on floor
    ctx.beginPath();
    ctx.ellipse(cx, cy + 48, 56 + state.beatPulse * 16, 16 + state.beatPulse * 4, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(56, 242, 255, ${0.45 + state.beatPulse * 0.45})`;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Dancer silhouette
    ctx.save();
    ctx.translate(cx + dx, cy + dy);

    // Body
    ctx.fillStyle = state.dancerPose === "idle" ? "#ff4fd8" : DIR_COLORS[state.dancerPose];
    ctx.beginPath();
    ctx.roundRect(-15, -12, 30, 38, 10);
    ctx.fill();

    // Head
    ctx.fillStyle = "#f3f1ff";
    ctx.beginPath();
    ctx.arc(0, -30, 14, 0, Math.PI * 2);
    ctx.fill();

    // Arms
    ctx.strokeStyle = "#f3f1ff";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-15, -4);
    ctx.lineTo(state.dancerPose === "left" ? -38 : -28, state.dancerPose === "up" ? -30 : 12);
    ctx.moveTo(15, -4);
    ctx.lineTo(state.dancerPose === "right" ? 38 : 28, state.dancerPose === "up" ? -30 : 12);
    ctx.stroke();

    // Legs
    ctx.beginPath();
    ctx.moveTo(-8, 26);
    ctx.lineTo(-16, 48);
    ctx.moveTo(8, 26);
    ctx.lineTo(16, 48);
    ctx.stroke();

    ctx.restore();
  }

  function drawSequence() {
    const pads = state.sequencePads;
    if (!pads.length) return;

    ctx.font = "bold 30px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      const { dir, x, w: tile, h } = pad;
      const isSelected = pad.state === "selected";
      const isCompleted = pad.state === "completed";
      const y = isSelected ? pad.y - 3 : pad.y;

      ctx.fillStyle = isCompleted
        ? "rgba(56, 242, 255, 0.24)"
        : isSelected
        ? "rgba(255, 255, 255, 0.16)"
        : "rgba(22, 18, 41, 0.85)";
      ctx.strokeStyle = isSelected
        ? DIR_COLORS[dir]
        : isCompleted
        ? "#38f2ff"
        : "#3b306b";
      ctx.lineWidth = isSelected ? 3.5 : 2;

      ctx.beginPath();
      ctx.roundRect(x, y, tile, h, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isCompleted ? "#38f2ff" : isSelected ? DIR_COLORS[dir] : "#9e96c7";
      ctx.fillText(ARROWS[dir], x + tile / 2, y + h / 2 + 1);

      // Completed corner indicator dot
      if (isCompleted) {
        ctx.fillStyle = "#38f2ff";
        ctx.beginPath();
        ctx.arc(x + tile - 10, y + 10, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Short first-interaction hint (removed automatically after first success)
      if (!state.firstSuccessDone && isSelected && i === 0 && !state.doorOpening) {
        const bob = Math.sin(performance.now() * 0.006) * 4;
        ctx.save();
        ctx.font = "800 13px 'Segoe UI', system-ui, sans-serif";
        const hintText = `PRESS ${ARROWS[dir]}`;
        const pillW = 86;
        const pillH = 24;
        const px = x + tile / 2 - pillW / 2;
        const py = y - 34 + bob;
        ctx.fillStyle = "#ffd166";
        ctx.beginPath();
        ctx.roundRect(px, py, pillW, pillH, 12);
        ctx.fill();
        ctx.fillStyle = "#090714";
        ctx.fillText(hintText, x + tile / 2, py + pillH / 2 + 1);
        ctx.restore();
      }
    }

    // Beat bar under sequence
    if (state.running && !state.doorOpening && !state.hudFrozen) {
      state.elapsedTime += dt;
      if (state.levelConfig.timeLimit !== null) {
        const remaining = Math.max(0, state.levelConfig.timeLimit - state.elapsedTime);
        timeEl.textContent = `${remaining.toFixed(1)}s`;
      } else {
        timeEl.textContent = `${state.elapsedTime.toFixed(1)}s`;
      }
      if (state.levelConfig.blockersEnabled) {
        const cycleDuration = state.levelConfig.blockerCycleDuration || 3.2;
        const openEnd = state.levelConfig.blockerOpenWindow || 1.6;
        const telegraphEnd = openEnd + (state.levelConfig.blockerTelegraphWindow || 0.6);
        const sweepDuration = Math.max(0.4, cycleDuration - telegraphEnd);
        state.blockerPhase = (state.blockerPhase + dt) % cycleDuration;
        const t = state.blockerPhase;
        if (t < openEnd) {
          state.level2Constraint.blockerState = "open";
          state.level2Constraint.blockerProgress = 0;
          state.level2Constraint.blockerDangerZone = false;
        } else if (t < telegraphEnd) {
          state.level2Constraint.blockerState = "telegraph";
          state.level2Constraint.blockerProgress = 0;
          state.level2Constraint.blockerDangerZone = false;
        } else {
          state.level2Constraint.blockerState = "sweep";
          const sweepNorm = (t - telegraphEnd) / sweepDuration;
          state.level2Constraint.blockerProgress = Math.sin(sweepNorm * Math.PI);
          state.level2Constraint.blockerDangerZone = true;
        }
      } else {
        state.level2Constraint.blockerState = "open";
        state.level2Constraint.blockerProgress = 0;
        state.level2Constraint.blockerDangerZone = false;
      }
      if (
        state.level2Constraint.active &&
        state.level2Constraint.timeLimit !== null &&
        state.elapsedTime >= state.level2Constraint.timeLimit
      ) {
        showFailOverlay("Time expired before the door sequence was completed.");
        return;
      }
    }

    const beatInterval = 60 / state.bpm;
    const progress = state.beatTimer / beatInterval;
    const barW = 280;
    const barX = (LOGICAL_W - barW) / 2;
    const barY = LOGICAL_H - 22;
    ctx.fillStyle = "rgba(46, 37, 84, 0.8)";
    ctx.fillRect(barX, barY, barW, 6);
    ctx.fillStyle = "#38f2ff";
    ctx.fillRect(barX, barY, barW * progress, 6);
  }

  function drawFeedback() {
    if (state.feedbackAlpha <= 0 || !state.feedback) return;
    ctx.save();
    ctx.globalAlpha = state.feedbackAlpha;
    ctx.font = "800 26px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = state.feedbackColor;
    ctx.fillText(state.feedback, LOGICAL_W / 2, LOGICAL_H * 0.45 - (1 - state.feedbackAlpha) * 18);
    ctx.restore();
  }

  function drawPointerReticle() {
    if (!state.pointer.inside) return;
    const { x, y } = state.pointer;
    ctx.save();
    ctx.strokeStyle = "rgba(255, 209, 102, 0.85)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.moveTo(x - 12, y);
    ctx.lineTo(x + 12, y);
    ctx.moveTo(x, y - 12);
    ctx.lineTo(x, y + 12);
    ctx.stroke();
    ctx.restore();
  }

  function render() {
    ctx.save();
    if (state.shakeTime > 0) {
      const mag = 6 * (state.shakeTime / 0.25);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }
    drawBackground();
    drawInactiveHazards();
    drawCornerMarkers();
    drawDoor();
    drawDancer();
    drawSequence();
    drawFeedback();
    drawPointerReticle();
    ctx.restore();
  }

  function loop(timestamp) {
    if (!state.lastTime) state.lastTime = timestamp;
    const dt = Math.min((timestamp - state.lastTime) / 1000, 0.05);
    state.lastTime = timestamp;

    update(dt);
    render();
    state.rafId = window.requestAnimationFrame(loop);
  }

  // Initial sequence preview and single animation loop
  state.levelConfig = LEVEL_CONFIGS[1];
  state.expectedSequence = generateSequence(state.levelConfig);
  state.playerAttempt = [];
  createInteractiveObjects(state.expectedSequence);
  resetInteractiveObjects();
  updateHud();
  updatePointerReadout();
  state.rafId = window.requestAnimationFrame(loop);
})();
