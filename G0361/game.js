(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const startBtn = document.getElementById("start-btn");
  const overlay = document.getElementById("overlay");
  const doorEl = document.getElementById("door-value");
  const scoreEl = document.getElementById("score-value");
  const comboEl = document.getElementById("combo-value");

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

  const state = {
    running: false,
    door: 1,
    score: 0,
    combo: 0,
    bpm: 108,
    beatTimer: 0,
    beatPulse: 0,
    sequence: [],
    stepIndex: 0,
    doorOpenProgress: 0,
    doorOpening: false,
    shakeTime: 0,
    feedback: "",
    feedbackColor: "#38f2ff",
    feedbackAlpha: 0,
    dancerPose: "idle",
    poseTimer: 0,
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

  function generateSequence(doorNumber) {
    const length = Math.min(4 + Math.floor((doorNumber - 1) / 2), 8);
    const seq = [];
    for (let i = 0; i < length; i++) {
      seq.push(DIRS[Math.floor(Math.random() * DIRS.length)]);
    }
    return seq;
  }

  function updateHud() {
    doorEl.textContent = String(state.door);
    scoreEl.textContent = String(state.score);
    comboEl.textContent = String(state.combo);
  }

  function showFeedback(text, color) {
    state.feedback = text;
    state.feedbackColor = color;
    state.feedbackAlpha = 1;
  }

  function startGame() {
    ensureAudio();
    state.running = true;
    state.door = 1;
    state.score = 0;
    state.combo = 0;
    state.bpm = 108;
    state.beatTimer = 0;
    state.beatPulse = 0;
    state.sequence = generateSequence(1);
    state.stepIndex = 0;
    state.doorOpenProgress = 0;
    state.doorOpening = false;
    state.shakeTime = 0;
    state.dancerPose = "idle";
    state.poseTimer = 0;
    showFeedback("DOOR 1", "#38f2ff");
    updateHud();
    overlay.classList.add("hidden");
  }

  function nextDoor() {
    state.door += 1;
    state.bpm = Math.min(108 + (state.door - 1) * 4, 152);
    state.sequence = generateSequence(state.door);
    state.stepIndex = 0;
    state.doorOpening = false;
    state.doorOpenProgress = 0;
    showFeedback(`DOOR ${state.door}`, "#ffd166");
    updateHud();
  }

  function handleMove(dir) {
    if (!state.running || state.doorOpening) return;

    state.dancerPose = dir;
    state.poseTimer = 0.22;

    const expected = state.sequence[state.stepIndex];
    if (dir === expected) {
      const beatInterval = 60 / state.bpm;
      const beatPhase = state.beatTimer / beatInterval;
      const onBeat = beatPhase < 0.22 || beatPhase > 0.78;
      state.combo += 1;
      const points = (onBeat ? 150 : 100) + state.combo * 10;
      state.score += points;
      state.stepIndex += 1;
      playTone(onBeat ? 520 + state.stepIndex * 60 : 400 + state.stepIndex * 45, 0.14, "triangle", 0.09);
      showFeedback(onBeat ? "ON BEAT!" : "GOOD", onBeat ? "#ffd166" : "#7dff8b");

      if (state.stepIndex >= state.sequence.length) {
        state.doorOpening = true;
        state.score += 250;
        playTone(660, 0.2, "triangle", 0.1);
        playTone(880, 0.28, "sine", 0.09);
        showFeedback("UNLOCKED!", "#38f2ff");
      }
      updateHud();
    } else {
      state.combo = 0;
      state.stepIndex = 0;
      state.shakeTime = 0.25;
      playTone(150, 0.2, "sawtooth", 0.07);
      showFeedback("MISS!", "#ff4f7a");
      updateHud();
    }
  }

  window.addEventListener("keydown", (event) => {
    const dir = KEY_MAP[event.code];
    if (!dir) return;
    event.preventDefault();
    if (!event.repeat) {
      handleMove(dir);
    }
  });

  startBtn.addEventListener("click", startGame);

  function update(dt) {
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
        nextDoor();
      }
    }
  }

  function drawBackground(w, h) {
    ctx.fillStyle = "#090714";
    ctx.fillRect(0, 0, w, h);

    // Pulsing floor grid
    const gridAlpha = 0.12 + state.beatPulse * 0.12;
    ctx.strokeStyle = `rgba(56, 242, 255, ${gridAlpha.toFixed(3)})`;
    ctx.lineWidth = 1;
    const cell = 48;
    for (let x = 0; x <= w; x += cell) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += cell) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Center spotlight
    const grad = ctx.createRadialGradient(w / 2, h * 0.62, 18, w / 2, h * 0.62, 220);
    grad.addColorStop(0, `rgba(255, 79, 216, ${0.18 + state.beatPulse * 0.1})`);
    grad.addColorStop(1, "rgba(9, 7, 20, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  function drawDoor(w) {
    const doorW = 240;
    const doorH = 148;
    const doorX = (w - doorW) / 2;
    const doorY = 34;

    // Exit glow behind door
    ctx.fillStyle = state.doorOpening ? "rgba(56, 242, 255, 0.35)" : "rgba(46, 37, 84, 0.35)";
    ctx.fillRect(doorX, doorY, doorW, doorH);

    // Sliding door panels
    const slide = (doorW / 2) * state.doorOpenProgress;
    ctx.fillStyle = "#1c1636";
    ctx.strokeStyle = state.doorOpening ? "#38f2ff" : "#5e4ea8";
    ctx.lineWidth = 3;

    // Left panel
    ctx.fillRect(doorX - slide, doorY, doorW / 2, doorH);
    ctx.strokeRect(doorX - slide, doorY, doorW / 2, doorH);
    // Right panel
    ctx.fillRect(doorX + doorW / 2 + slide, doorY, doorW / 2, doorH);
    ctx.strokeRect(doorX + doorW / 2 + slide, doorY, doorW / 2, doorH);

    // Door frame
    ctx.strokeStyle = "#38f2ff";
    ctx.lineWidth = 4;
    ctx.strokeRect(doorX - 4, doorY - 4, doorW + 8, doorH + 8);

    // Lock nodes
    const count = state.sequence.length || 4;
    const gap = 12;
    const nodeR = 9;
    const totalW = count * (nodeR * 2) + (count - 1) * gap;
    const startX = w / 2 - totalW / 2 + nodeR;
    const nodeY = doorY + doorH + 22;

    for (let i = 0; i < count; i++) {
      const unlocked = i < state.stepIndex || state.doorOpening;
      ctx.beginPath();
      ctx.arc(startX + i * (nodeR * 2 + gap), nodeY, nodeR, 0, Math.PI * 2);
      ctx.fillStyle = unlocked ? "#38f2ff" : "#1c1636";
      ctx.fill();
      ctx.strokeStyle = unlocked ? "#ffffff" : "#5e4ea8";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawDancer(w, h) {
    const cx = w / 2;
    const cy = h * 0.62;
    let dx = 0;
    let dy = -state.beatPulse * 6;
    if (state.dancerPose === "left") dx = -22;
    if (state.dancerPose === "right") dx = 22;
    if (state.dancerPose === "up") dy -= 18;
    if (state.dancerPose === "down") dy += 16;

    // Beat ring on floor
    ctx.beginPath();
    ctx.ellipse(cx, cy + 44, 48 + state.beatPulse * 14, 14 + state.beatPulse * 4, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(56, 242, 255, ${0.45 + state.beatPulse * 0.45})`;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Dancer silhouette
    ctx.save();
    ctx.translate(cx + dx, cy + dy);

    // Body
    ctx.fillStyle = state.dancerPose === "idle" ? "#ff4fd8" : DIR_COLORS[state.dancerPose];
    ctx.beginPath();
    ctx.roundRect(-14, -12, 28, 36, 10);
    ctx.fill();

    // Head
    ctx.fillStyle = "#f3f1ff";
    ctx.beginPath();
    ctx.arc(0, -28, 13, 0, Math.PI * 2);
    ctx.fill();

    // Arms
    ctx.strokeStyle = "#f3f1ff";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-14, -4);
    ctx.lineTo(state.dancerPose === "left" ? -34 : -26, state.dancerPose === "up" ? -28 : 10);
    ctx.moveTo(14, -4);
    ctx.lineTo(state.dancerPose === "right" ? 34 : 26, state.dancerPose === "up" ? -28 : 10);
    ctx.stroke();

    // Legs
    ctx.beginPath();
    ctx.moveTo(-7, 24);
    ctx.lineTo(-14, 44);
    ctx.moveTo(7, 24);
    ctx.lineTo(14, 44);
    ctx.stroke();

    ctx.restore();
  }

  function drawSequence(w, h) {
    const seq = state.sequence;
    if (!seq.length) return;

    const tile = 54;
    const gap = 12;
    const totalW = seq.length * tile + (seq.length - 1) * gap;
    const startX = (w - totalW) / 2;
    const y = h - 86;

    ctx.font = "bold 28px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let i = 0; i < seq.length; i++) {
      const dir = seq[i];
      const x = startX + i * (tile + gap);
      const done = i < state.stepIndex || state.doorOpening;
      const active = i === state.stepIndex && !state.doorOpening;

      ctx.fillStyle = done
        ? "rgba(56, 242, 255, 0.22)"
        : active
        ? "rgba(255, 255, 255, 0.14)"
        : "rgba(22, 18, 41, 0.85)";
      ctx.strokeStyle = active
        ? DIR_COLORS[dir]
        : done
        ? "#38f2ff"
        : "#3b306b";
      ctx.lineWidth = active ? 3.5 : 2;

      ctx.beginPath();
      ctx.roundRect(x, y, tile, tile, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = done ? "#38f2ff" : active ? DIR_COLORS[dir] : "#9e96c7";
      ctx.fillText(ARROWS[dir], x + tile / 2, y + tile / 2 + 1);
    }

    // Beat bar under sequence
    const beatInterval = 60 / state.bpm;
    const progress = state.beatTimer / beatInterval;
    const barW = 220;
    const barX = (w - barW) / 2;
    const barY = h - 18;
    ctx.fillStyle = "rgba(46, 37, 84, 0.8)";
    ctx.fillRect(barX, barY, barW, 6);
    ctx.fillStyle = "#38f2ff";
    ctx.fillRect(barX, barY, barW * progress, 6);
  }

  function drawFeedback(w, h) {
    if (state.feedbackAlpha <= 0 || !state.feedback) return;
    ctx.save();
    ctx.globalAlpha = state.feedbackAlpha;
    ctx.font = "800 24px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = state.feedbackColor;
    ctx.fillText(state.feedback, w / 2, h * 0.44 - (1 - state.feedbackAlpha) * 18);
    ctx.restore();
  }

  function render() {
    const w = canvas.width;
    const h = canvas.height;
    ctx.save();
    if (state.shakeTime > 0) {
      const mag = 6 * (state.shakeTime / 0.25);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }
    drawBackground(w, h);
    drawDoor(w);
    drawDancer(w, h);
    drawSequence(w, h);
    drawFeedback(w, h);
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
  state.sequence = generateSequence(1);
  updateHud();
  state.rafId = window.requestAnimationFrame(loop);
})();
