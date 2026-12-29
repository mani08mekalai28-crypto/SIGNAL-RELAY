(() => {
  "use strict";

  // Virtual coordinate space (1000 x 620) scaled responsively to fit any screen
  const VW = 1000;
  const VH = 620;
  const MAX_BOUNCES = 14;
  const STEP_ANGLE = Math.PI / 4; // 45° snap rotation for crisp desktop & mobile play

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const hudLevel = document.getElementById("hud-level");
  const hudScore = document.getElementById("hud-score");
  const hudMoves = document.getElementById("hud-moves");
  const integrityFill = document.getElementById("integrity-fill");
  const objectiveText = document.getElementById("objective-text");
  const rxChargeText = document.getElementById("rx-charge-text");

  const overlayStart = document.getElementById("overlay-start");
  const overlayInstructions = document.getElementById("overlay-instructions");
  const overlayLevels = document.getElementById("overlay-levels");
  const overlayClear = document.getElementById("overlay-clear");
  const overlayEnd = document.getElementById("overlay-end");
  const levelGrid = document.getElementById("level-grid");

  const clearTitle = document.getElementById("clear-title");
  const clearTime = document.getElementById("clear-time");
  const clearMoves = document.getElementById("clear-moves");
  const clearScore = document.getElementById("clear-score");

  const endEyebrow = document.getElementById("end-eyebrow");
  const endTitle = document.getElementById("end-title");
  const endSubtitle = document.getElementById("end-subtitle");
  const endSectors = document.getElementById("end-sectors");
  const endScore = document.getElementById("end-score");

  const btnStart = document.getElementById("btn-start");
  const btnLevels = document.getElementById("btn-levels");
  const btnInstructions = document.getElementById("btn-instructions");
  const btnMenuSound = document.getElementById("btn-menu-sound");
  const btnInstBack = document.getElementById("btn-inst-back");
  const btnLevelsBack = document.getElementById("btn-levels-back");
  const btnNext = document.getElementById("btn-next");
  const btnRetry = document.getElementById("btn-retry");
  const btnReset = document.getElementById("btn-reset");
  const btnMute = document.getElementById("btn-mute");
  const btnInteract = document.getElementById("btn-interact");
  const interactLabel = document.getElementById("interact-label");
  const feedbackToast = document.getElementById("feedback-toast");
  let nearbyRelay = -1;
  let toastTimer = null;
  const INTERACT_RANGE = 95;

  // Simple Web Audio synth
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    unlock() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    }

    tone(freq, dur, type = "sine", vol = 0.08, slideTo = null) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur);
    }

    rotate() {
      this.tone(420, 0.065, "triangle", 0.07, 560);
    }

    ring() {
      this.tone(660, 0.14, "sine", 0.09, 990);
    }

    hitJammer() {
      this.tone(130, 0.16, "sawtooth", 0.06, 80);
    }

    clear() {
      this.tone(523.25, 0.14, "triangle", 0.09);
      setTimeout(() => this.tone(659.25, 0.16, "triangle", 0.09), 90);
      setTimeout(() => this.tone(783.99, 0.28, "triangle", 0.1), 180);
    }

    fail() {
      this.tone(240, 0.2, "sawtooth", 0.07, 120);
      setTimeout(() => this.tone(170, 0.32, "sawtooth", 0.06, 90), 140);
    }
  }

  const sfx = new SoundFX();

  // Handcrafted sectors for G0646: Signal Relay
  // Relays emit the signal in the direction of their facing `angle` (in multiples of 45°).
  const LEVELS = [
    {
      name: "UPLINK",
      timeLimit: 0, // Untimed training bay — no countdown pressure
      tx: { x: 140, y: 310, angle: 0 },
      rx: { x: 860, y: 310, radius: 34 },
      relays: [
        { x: 500, y: 310, angle: Math.PI / 2 }
      ],
      rings: [],
      walls: [],
      jammers: []
    },
    {
      name: "CIRCUIT LAB",
      timeLimit: 38,
      tx: { x: 120, y: 150, angle: 0 },
      rx: { x: 880, y: 470, radius: 34 },
      relays: [
        { x: 420, y: 150, angle: Math.PI },
        { x: 420, y: 470, angle: -Math.PI / 2 },
        { x: 700, y: 470, angle: Math.PI / 4 }
      ],
      rings: [
        { x: 420, y: 310, radius: 28 }
      ],
      walls: [
        { x: 560, y: 100, w: 28, h: 250 },
        { x: 180, y: 270, w: 140, h: 26 }
      ],
      jammers: [
        { x: 560, y: 410, r: 21, ax: 490, ay: 390, bx: 640, by: 390, speed: 0.75 }
      ]
    },
    {
      name: "DATA RING",
      timeLimit: 55,
      tx: { x: 130, y: 470, angle: 0 },
      rx: { x: 870, y: 150, radius: 34 },
      relays: [
        { x: 340, y: 470, angle: Math.PI / 2 },
        { x: 340, y: 150, angle: -Math.PI / 4 }
      ],
      rings: [
        { x: 610, y: 150, radius: 30 }
      ],
      walls: [
        { x: 520, y: 280, w: 28, h: 260 }
      ],
      jammers: []
    },
    {
      name: "CROSSWIND",
      timeLimit: 60,
      tx: { x: 120, y: 140, angle: 0 },
      rx: { x: 880, y: 480, radius: 34 },
      relays: [
        { x: 400, y: 140, angle: Math.PI },
        { x: 400, y: 480, angle: -Math.PI / 2 },
        { x: 680, y: 480, angle: Math.PI / 4 }
      ],
      rings: [
        { x: 400, y: 310, radius: 28 }
      ],
      walls: [
        { x: 560, y: 100, w: 26, h: 260 }
      ],
      jammers: [
        { x: 260, y: 310, r: 24, ax: 180, ay: 310, bx: 310, by: 310, speed: 0.7 }
      ]
    },
    {
      name: "PRISM SPLIT",
      timeLimit: 70,
      tx: { x: 120, y: 310, angle: 0 },
      rx: { x: 880, y: 310, radius: 34 },
      relays: [
        { x: 280, y: 310, angle: Math.PI },
        { x: 280, y: 130, angle: Math.PI / 2 },
        { x: 720, y: 130, angle: 0 },
        { x: 720, y: 310, angle: -Math.PI / 2 }
      ],
      rings: [
        { x: 500, y: 130, radius: 28 },
        { x: 720, y: 220, radius: 28 }
      ],
      walls: [
        { x: 410, y: 250, w: 180, h: 120 }
      ],
      jammers: [
        { x: 500, y: 480, r: 22, ax: 320, ay: 480, bx: 680, by: 480, speed: 1.0 }
      ]
    },
    {
      name: "CORE G0646",
      timeLimit: 80,
      tx: { x: 110, y: 500, angle: 0 },
      rx: { x: 890, y: 120, radius: 34 },
      relays: [
        { x: 260, y: 500, angle: Math.PI },
        { x: 260, y: 260, angle: Math.PI / 4 },
        { x: 500, y: 260, angle: -Math.PI / 2 },
        { x: 500, y: 500, angle: 0 },
        { x: 890, y: 500, angle: Math.PI / 4 }
      ],
      rings: [
        { x: 380, y: 260, radius: 27 },
        { x: 695, y: 500, radius: 27 }
      ],
      walls: [
        { x: 630, y: 140, w: 28, h: 250 },
        { x: 360, y: 360, w: 28, h: 220 }
      ],
      jammers: [
        { x: 760, y: 290, r: 22, ax: 710, ay: 290, bx: 840, by: 290, speed: 0.9 },
        { x: 260, y: 140, r: 20, ax: 160, ay: 140, bx: 420, by: 140, speed: 0.75 }
      ]
    }
  ];

  // Runtime state
  let state = "start"; // start | playing | clear | gameover | victory
  let levelIndex = 0;
  let score = 0;
  let moves = 0;
  let timeLeft = 40;
  let timeLimit = 40;
  let rxCharge = 0; // 0..1
  let jammerCooldown = 0;
  let elapsed = 0;
  let hoveredRelay = -1;

  let tx = null;
  let rx = null;
  let relays = [];
  let rings = [];
  let walls = [];
  let jammers = [];
  let beamSegments = [];
  let particles = [];
  let lastRingState = [];
  let player = { x: 140, y: 310, tx: 140, ty: 310, vx: 0, vy: 0, angle: 0, bob: 0, manual: false };
  const input = { up: false, down: false, left: false, right: false };
  const PLAYER_SPEED = 290;

  // Canvas scaling transform
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let dpr = 1;

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));

    scale = Math.min(rect.width / VW, rect.height / VH);
    offsetX = (rect.width - VW * scale) * 0.5;
    offsetY = (rect.height - VH * scale) * 0.5;
  }

  function screenToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - offsetX) / scale,
      y: (clientY - rect.top - offsetY) / scale
    };
  }

  function showToast(msg) {
    if (!feedbackToast) return;
    feedbackToast.textContent = msg;
    feedbackToast.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => feedbackToast.classList.remove("show"), 1100);
  }

  function findNearbyRelay() {
    let best = -1;
    let bestDist = INTERACT_RANGE;
    for (let i = 0; i < relays.length; i++) {
      const d = Math.hypot(player.x - relays[i].x, player.y - relays[i].y);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  function interactWithRelay(idx, dir = 1) {
    if (idx < 0 || idx >= relays.length) return;
    const r = relays[idx];
    r.targetAngle += dir * STEP_ANGLE;
    r.activateAnim = 0.85;
    moves += 1;
    sfx.rotate();
    spawnParticles(r.x, r.y, "#38e8ff", 8, 95);
    showToast(`${r.id} ROTATED`);
    // Update proximity interaction button
    nearbyRelay = findNearbyRelay();
    if (btnInteract) {
      if (nearbyRelay !== -1) {
        interactLabel.textContent = relays[nearbyRelay].id;
        btnInteract.classList.add("visible");
      } else {
        btnInteract.classList.remove("visible");
      }
    }

    updateHUD();
  }

  function showOverlay(which) {
    overlayStart.classList.toggle("active", which === "start");
    overlayInstructions.classList.toggle("active", which === "instructions");
    overlayLevels.classList.toggle("active", which === "levels");
    overlayClear.classList.toggle("active", which === "clear");
    overlayEnd.classList.toggle("active", which === "end");
  }

  function syncMuteUI() {
    btnMute.textContent = sfx.muted ? "🔇" : "🔊";
    if (btnMenuSound) {
      btnMenuSound.textContent = sfx.muted ? "SOUND: OFF" : "SOUND: ON";
    }
  }

  function buildLevelGrid() {
    levelGrid.innerHTML = "";
    LEVELS.forEach((lvl, idx) => {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "level-tile";
      tile.innerHTML = `<span class="lvl-num">SECTOR ${String(idx + 1).padStart(2, "0")}</span><span class="lvl-name">${lvl.name}</span>`;
      tile.addEventListener("click", () => {
        sfx.unlock();
        score = 0;
        loadLevel(idx);
        state = "playing";
        showOverlay(null);
      });
      levelGrid.appendChild(tile);
    });
  }

  function loadLevel(idx) {
    levelIndex = idx;
    const lvl = LEVELS[idx];
    timeLimit = lvl.timeLimit;
    timeLeft = lvl.timeLimit;
    moves = 0;
    rxCharge = 0;
    jammerCooldown = 0;
    hoveredRelay = -1;
    particles = [];

    tx = { ...lvl.tx };
    rx = { ...lvl.rx };
    if (idx === 0) {
      // Place player near R-01 in Level 1 training bay so controls are immediately clear
      player.x = lvl.relays[0].x - 75;
      player.y = lvl.relays[0].y;
    } else {
      player.x = tx.x;
      player.y = tx.y - 54;
    }
    player.tx = player.x;
    player.ty = player.y;
    player.angle = 0;
    relays = lvl.relays.map((r, i) => ({
      id: `R-${String(i + 1).padStart(2, "0")}`,
      order: i,
      x: r.x,
      y: r.y,
      angle: r.angle,
      targetAngle: r.angle,
      radius: 30,
      lit: false,
      wasLit: false,
      wrongHit: false,
      pulse: 0,
      activateAnim: 0
    }));
    rings = lvl.rings.map((rg) => ({ ...rg, hit: false }));
    lastRingState = rings.map(() => false);
    walls = lvl.walls.map((w) => ({ ...w }));
    jammers = lvl.jammers.map((j, i) => ({
      ...j,
      phase: i * 1.4,
      x: j.x,
      y: j.y
    }));

    // Update proximity interaction button
    nearbyRelay = findNearbyRelay();
    if (btnInteract) {
      if (nearbyRelay !== -1) {
        interactLabel.textContent = relays[nearbyRelay].id;
        btnInteract.classList.add("visible");
      } else {
        btnInteract.classList.remove("visible");
      }
    }

    updateHUD();
  }

  function updateHUD() {
    hudLevel.textContent = `${String(levelIndex + 1).padStart(2, "0")}/${String(LEVELS.length).padStart(2, "0")}`;
    hudScore.textContent = Math.round(score);
    hudMoves.textContent = moves;

    const pct =
      timeLimit > 0 ? Math.max(0, Math.min(100, (timeLeft / timeLimit) * 100)) : 100;
    integrityFill.style.width = `${pct}%`;
    integrityFill.classList.toggle("low", timeLimit > 0 && pct < 30);

    const activeCount = relays.filter((r) => r.lit).length;
    const totalRelays = relays.length;
    const nextRelay = activeCount < totalRelays ? relays[activeCount].id : "RX";
    const ringCount = rings.length;
    const ringHit = rings.filter((r) => r.hit).length;
    const timeLabel = timeLimit > 0 ? `TIME ${Math.ceil(timeLeft)}s • ` : "";
    objectiveText.textContent =
      ringCount > 0
        ? `${timeLabel}SEQ ${activeCount}/${totalRelays} • NEXT: ${nextRelay} • RINGS ${ringHit}/${ringCount}`
        : `${timeLabel}SEQ ${activeCount}/${totalRelays} • NEXT: ${nextRelay}`;

    rxChargeText.textContent = `RX LOCK: ${Math.round(rxCharge * 100)}%`;
  }

  // Geometry helpers for ray casting
  function rayCircleIntersect(ox, oy, dx, dy, cx, cy, r) {
    const fx = ox - cx;
    const fy = oy - cy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    let disc = b * b - 4 * c;
    if (disc < 0) return null;
    disc = Math.sqrt(disc);
    const t1 = (-b - disc) / 2;
    const t2 = (-b + disc) / 2;
    if (t1 > 2) return t1;
    if (t2 > 2) return t2;
    return null;
  }

  function rayRectIntersect(ox, oy, dx, dy, rect) {
    let tmin = -Infinity;
    let tmax = Infinity;

    if (Math.abs(dx) > 1e-8) {
      const tx1 = (rect.x - ox) / dx;
      const tx2 = (rect.x + rect.w - ox) / dx;
      tmin = Math.max(tmin, Math.min(tx1, tx2));
      tmax = Math.min(tmax, Math.max(tx1, tx2));
    } else if (ox < rect.x || ox > rect.x + rect.w) {
      return null;
    }

    if (Math.abs(dy) > 1e-8) {
      const ty1 = (rect.y - oy) / dy;
      const ty2 = (rect.y + rect.h - oy) / dy;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));
    } else if (oy < rect.y || oy > rect.y + rect.h) {
      return null;
    }

    if (tmax >= Math.max(tmin, 2)) {
      return tmin > 2 ? tmin : tmax;
    }
    return null;
  }

  function spawnParticles(x, y, color, count = 8, speed = 90) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.85);
      particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        size: 1.8 + Math.random() * 2.4,
        color
      });
    }
  }

  function traceBeam() {
    beamSegments = [];
    for (const r of relays) {
      r.lit = false;
      r.wrongHit = false;
    }
    for (const rg of rings) rg.hit = false;

    let ox = tx.x;
    let oy = tx.y;
    let dx = Math.cos(tx.angle);
    let dy = Math.sin(tx.angle);

    let hitRx = false;
    let hitJammer = false;
    let expectedOrder = 0;
    let currentRelay = -1;
    const visited = new Set();

    for (let bounce = 0; bounce < MAX_BOUNCES; bounce++) {
      let bestT = 1600;
      let hitType = "bounds";
      let hitIdx = -1;

      // Bounds check
      if (dx > 1e-6) bestT = Math.min(bestT, (VW - ox) / dx);
      else if (dx < -1e-6) bestT = Math.min(bestT, -ox / dx);
      if (dy > 1e-6) bestT = Math.min(bestT, (VH - oy) / dy);
      else if (dy < -1e-6) bestT = Math.min(bestT, -oy / dy);

      // Walls
      for (let i = 0; i < walls.length; i++) {
        const t = rayRectIntersect(ox, oy, dx, dy, walls[i]);
        if (t !== null && t < bestT) {
          bestT = t;
          hitType = "wall";
          hitIdx = i;
        }
      }

      // Jammers
      for (let i = 0; i < jammers.length; i++) {
        const j = jammers[i];
        const t = rayCircleIntersect(ox, oy, dx, dy, j.x, j.y, j.r);
        if (t !== null && t < bestT) {
          bestT = t;
          hitType = "jammer";
          hitIdx = i;
        }
      }

      // RX node
      const tRx = rayCircleIntersect(ox, oy, dx, dy, rx.x, rx.y, rx.radius);
      if (tRx !== null && tRx < bestT) {
        bestT = tRx;
        hitType = "rx";
      }

      // Relays
      for (let i = 0; i < relays.length; i++) {
        if (i === currentRelay) continue;
        const r = relays[i];
        const t = rayCircleIntersect(ox, oy, dx, dy, r.x, r.y, r.radius);
        if (t !== null && t < bestT) {
          bestT = t;
          hitType = "relay";
          hitIdx = i;
        }
      }

      const ex = ox + dx * bestT;
      const ey = oy + dy * bestT;

      // Check pass-through Data Rings along this segment
      for (let i = 0; i < rings.length; i++) {
        const rg = rings[i];
        const t = rayCircleIntersect(ox, oy, dx, dy, rg.x, rg.y, rg.radius);
        if (t !== null && t <= bestT) {
          rg.hit = true;
        }
      }

      beamSegments.push({ x1: ox, y1: oy, x2: ex, y2: ey, hitType });

      if (hitType === "rx") {
        // RX only charges once all relay stations have been activated in order
        if (expectedOrder === relays.length) {
          hitRx = true;
        }
        break;
      } else if (hitType === "jammer") {
        hitJammer = true;
        break;
      } else if (hitType === "relay") {
        if (visited.has(hitIdx)) break;
        const r = relays[hitIdx];
        // Enforce strict predefined sequence (R-01 -> R-02 -> ... -> RX)
        if (r.order !== expectedOrder) {
          r.wrongHit = true;
          beamSegments[beamSegments.length - 1].hitType = "jammer";
          break;
        }
        visited.add(hitIdx);
        r.lit = true;
        expectedOrder += 1;
        currentRelay = hitIdx;
        ox = r.x;
        oy = r.y;
        dx = Math.cos(r.angle);
        dy = Math.sin(r.angle);
      } else {
        break;
      }
    }

    // Ring capture sound feedback
    for (let i = 0; i < rings.length; i++) {
      if (rings[i].hit && !lastRingState[i]) {
        sfx.ring();
        spawnParticles(rings[i].x, rings[i].y, "#4effa1", 12, 110);
      }
      lastRingState[i] = rings[i].hit;
    }

    // Relay station activation transition animation
    for (const r of relays) {
      if (r.lit && !r.wasLit) {
        r.activateAnim = 1;
        spawnParticles(r.x, r.y, "#38e8ff", 10, 120);
        sfx.tone(540, 0.08, "sine", 0.05, 720);
      }
      r.wasLit = r.lit;
    }

    return { hitRx, hitJammer, allRingsHit: rings.every((r) => r.hit) };
  }

  function update(dt) {
    elapsed += dt;

    // Smoothly animate relay rotation
    for (const r of relays) {
      const diff = r.targetAngle - r.angle;
      if (Math.abs(diff) > 0.001) {
        r.angle += diff * Math.min(1, dt * 18);
      } else {
        r.angle = r.targetAngle;
      }
      if (r.lit) {
        r.pulse = Math.min(1, r.pulse + dt * 5);
      } else {
        r.pulse = Math.max(0, r.pulse - dt * 5);
      }
      if (r.activateAnim > 0) {
        r.activateAnim = Math.max(0, r.activateAnim - dt * 2.2);
      }
    }

    // Patrol moving blockers / jammer drones & check player collision
    const PLAYER_RADIUS = 14;
    for (const j of jammers) {
      const t = (Math.sin(elapsed * j.speed + j.phase) + 1) * 0.5;
      j.x = j.ax + (j.bx - j.ax) * t;
      j.y = j.ay + (j.by - j.ay) * t;

      if (state === "playing") {
        const dx = player.x - j.x;
        const dy = player.y - j.y;
        const dist = Math.hypot(dx, dy);
        const minDist = j.r + PLAYER_RADIUS;
        if (dist < minDist) {
          // Push player cleanly outside the blocker to prevent sticking
          const nx = dist > 0.001 ? dx / dist : 1;
          const ny = dist > 0.001 ? dy / dist : 0;
          player.x = Math.max(28, Math.min(VW - 28, j.x + nx * (minDist + 6)));
          player.y = Math.max(28, Math.min(VH - 28, j.y + ny * (minDist + 6)));
          player.tx = player.x;
          player.ty = player.y;
          player.vx = nx * 160;
          player.vy = ny * 160;

          if (jammerCooldown <= 0) {
            jammerCooldown = 0.65;
            if (timeLimit > 0) timeLeft = Math.max(0, timeLeft - 3.5);
            sfx.hitJammer();
            spawnParticles(player.x, player.y, "#ff5c7c", 14, 150);
            showToast("BLOCKER HIT!");
          }
        }
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
      }
    }

    // Smooth player operator drone movement (WASD / Arrow keys / Touch D-Pad + click-to-glide)
    const ix = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const iy = (input.down ? 1 : 0) - (input.up ? 1 : 0);

    if (state === "playing" && (ix !== 0 || iy !== 0)) {
      const len = Math.hypot(ix, iy);
      const targetVx = (ix / len) * PLAYER_SPEED;
      const targetVy = (iy / len) * PLAYER_SPEED;
      player.vx += (targetVx - player.vx) * Math.min(1, dt * 14);
      player.vy += (targetVy - player.vy) * Math.min(1, dt * 14);
      player.x = Math.max(28, Math.min(VW - 28, player.x + player.vx * dt));
      player.y = Math.max(28, Math.min(VH - 28, player.y + player.vy * dt));
      player.tx = player.x;
      player.ty = player.y;
      player.angle = Math.atan2(player.vy, player.vx);
      player.manual = true;
    } else {
      player.vx *= Math.pow(0.05, dt);
      player.vy *= Math.pow(0.05, dt);
      const pdx = player.tx - player.x;
      const pdy = player.ty - player.y;
      player.x += pdx * Math.min(1, dt * 8);
      player.y += pdy * Math.min(1, dt * 8);
      if (Math.hypot(pdx, pdy) > 3) {
        player.angle = Math.atan2(pdy, pdx);
      }
    }
    player.bob = Math.sin(elapsed * 4.2) * 3.5;

    if (state !== "playing") {
      traceBeam();
      return;
    }

    // Integrity timer (disabled in untimed training levels where timeLimit === 0)
    if (timeLimit > 0) {
      timeLeft = Math.max(0, timeLeft - dt);
    }
    if (jammerCooldown > 0) jammerCooldown -= dt;

    const result = traceBeam();

    if (result.hitJammer && jammerCooldown <= 0) {
      timeLeft = Math.max(0, timeLeft - 3.5);
      jammerCooldown = 0.65;
      sfx.hitJammer();
      const lastSeg = beamSegments[beamSegments.length - 1];
      if (lastSeg) spawnParticles(lastSeg.x2, lastSeg.y2, "#ff5c7c", 14, 140);
    }

    if (result.hitRx && result.allRingsHit) {
      rxCharge = Math.min(1, rxCharge + dt * 1.45);
      if (Math.random() < 0.45) {
        spawnParticles(rx.x, rx.y, "#4effa1", 2, 120);
      }
      if (rxCharge >= 1) {
        const timeBonus = Math.round(timeLeft * 15);
        const moveBonus = Math.max(0, 250 - moves * 15);
        score += 500 + timeBonus + moveBonus;
        sfx.clear();
        spawnParticles(rx.x, rx.y, "#38e8ff", 28, 220);

        if (levelIndex + 1 >= LEVELS.length) {
          state = "victory";
          endEyebrow.textContent = "MISSION COMPLETE";
          endEyebrow.className = "eyebrow accent-ok";
          endTitle.textContent = "NETWORK G0646 ONLINE";
          endSubtitle.textContent = "All orbital relay sectors have been successfully linked.";
          endSectors.textContent = `${LEVELS.length}/${LEVELS.length}`;
          endScore.textContent = Math.round(score);
          showOverlay("end");
        } else {
          state = "clear";
          clearTitle.textContent = `SECTOR ${String(levelIndex + 1).padStart(2, "0")} CLEAR`;
          clearTime.textContent = `+${timeBonus + moveBonus}`;
          clearMoves.textContent = moves;
          clearScore.textContent = Math.round(score);
          showOverlay("clear");
        }
      }
    } else {
      rxCharge = Math.max(0, rxCharge - dt * 0.9);
    }

    if (timeLimit > 0 && timeLeft <= 0 && state === "playing") {
      state = "gameover";
      sfx.fail();
      endEyebrow.textContent = "SIGNAL LOST";
      endEyebrow.className = "eyebrow accent-bad";
      endTitle.textContent = "INTEGRITY DEPLETED";
      endSubtitle.textContent = "The relay packet degraded before reaching RX.";
      endSectors.textContent = `${levelIndex}/${LEVELS.length}`;
      endScore.textContent = Math.round(score);
      showOverlay("end");
    }

    // Update proximity interaction button
    nearbyRelay = findNearbyRelay();
    if (btnInteract) {
      if (nearbyRelay !== -1) {
        interactLabel.textContent = relays[nearbyRelay].id;
        btnInteract.classList.add("visible");
      } else {
        btnInteract.classList.remove("visible");
      }
    }

    updateHUD();
  }

  function drawGrid() {
    ctx.save();
    // Subtle blueprint grid
    ctx.strokeStyle = "rgba(56, 189, 248, 0.07)";
    ctx.lineWidth = 1;
    const step = 40;
    for (let x = 0; x <= VW; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, VH);
      ctx.stroke();
    }
    for (let y = 0; y <= VH; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(VW, y);
      ctx.stroke();
    }

    // Animated ambient sci-fi signal circuits
    const traces = [
      [[12, 92], [180, 92], [220, 52], [440, 52]],
      [[VW - 12, 110], [820, 110], [780, 70], [600, 70]],
      [[12, 528], [160, 528], [200, 568], [420, 568]],
      [[VW - 12, 510], [810, 510], [760, 560], [560, 560]]
    ];
    for (let i = 0; i < traces.length; i++) {
      const pts = traces[i];
      ctx.strokeStyle = "rgba(37, 99, 235, 0.28)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.stroke();

      // Traveling neon pulse along each circuit trace
      ctx.strokeStyle = "rgba(56, 232, 255, 0.72)";
      ctx.lineWidth = 2.5;
      ctx.shadowColor = "#38e8ff";
      ctx.shadowBlur = 10;
      ctx.setLineDash([28, 320]);
      ctx.lineDashOffset = -(elapsed * (70 + i * 16) + i * 95);
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;

      // Circuit terminal node dot
      const end = pts[pts.length - 1];
      ctx.fillStyle = "rgba(56, 232, 255, 0.55)";
      ctx.beginPath();
      ctx.arc(end[0], end[1], 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle floating data dust particles
    for (let i = 0; i < 18; i++) {
      const px = ((i * 173 + elapsed * (8 + (i % 4) * 4)) % (VW - 40)) + 20;
      const py = ((i * 97 + Math.sin(elapsed * 0.7 + i) * 18) % (VH - 40)) + 20;
      ctx.fillStyle = i % 2 === 0 ? "rgba(56, 232, 255, 0.25)" : "rgba(59, 130, 246, 0.28)";
      ctx.beginPath();
      ctx.arc(px, py, (i % 3) + 1.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Outer neon border frame
    ctx.strokeStyle = "rgba(56, 189, 248, 0.34)";
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, VW - 24, VH - 24);

    // Watermark label
    ctx.fillStyle = "rgba(56, 232, 255, 0.065)";
    ctx.font = "900 56px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("G0646", VW - 28, VH - 26);
    ctx.restore();
  }

  function drawWalls() {
    for (const w of walls) {
      ctx.save();
      ctx.fillStyle = "rgba(255, 92, 124, 0.14)";
      ctx.strokeStyle = "rgba(255, 92, 124, 0.65)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(w.x, w.y, w.w, w.h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawRings() {
    for (const rg of rings) {
      ctx.save();
      const color = rg.hit ? "#4effa1" : "#ffb84d";
      ctx.strokeStyle = color;
      ctx.lineWidth = rg.hit ? 4 : 3;
      ctx.shadowColor = color;
      ctx.shadowBlur = rg.hit ? 18 : 10;

      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.radius - 8, elapsed * 1.4, elapsed * 1.4 + Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawJammers() {
    for (const j of jammers) {
      ctx.save();
      // Patrol path line
      ctx.strokeStyle = "rgba(255, 92, 124, 0.25)";
      ctx.setLineDash([5, 7]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(j.ax, j.ay);
      ctx.lineTo(j.bx, j.by);
      ctx.stroke();
      ctx.setLineDash([]);

      // Drone body
      ctx.fillStyle = "rgba(255, 92, 124, 0.22)";
      ctx.strokeStyle = "#ff5c7c";
      ctx.lineWidth = 2.5;
      ctx.shadowColor = "#ff5c7c";
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(j.x, j.y, j.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Core X
      ctx.beginPath();
      ctx.moveTo(j.x - 7, j.y - 7);
      ctx.lineTo(j.x + 7, j.y + 7);
      ctx.moveTo(j.x + 7, j.y - 7);
      ctx.lineTo(j.x - 7, j.y + 7);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawBeam() {
    if (!beamSegments.length) return;
    ctx.save();
    ctx.lineCap = "round";
    for (const seg of beamSegments) {
      // Outer glow
      ctx.strokeStyle = seg.hitType === "jammer" ? "rgba(255, 92, 124, 0.35)" : "rgba(56, 232, 255, 0.28)";
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();

      // Core beam
      ctx.strokeStyle = seg.hitType === "jammer" ? "#ff5c7c" : "#38e8ff";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();

      // Bright center
      ctx.strokeStyle = "#eafcff";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([12, 18]);
      ctx.lineDashOffset = -elapsed * 140;
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Impact glow
    const last = beamSegments[beamSegments.length - 1];
    ctx.fillStyle = last.hitType === "rx" ? "#4effa1" : last.hitType === "jammer" ? "#ff5c7c" : "#38e8ff";
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(last.x2, last.y2, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawTX() {
    ctx.save();
    ctx.translate(tx.x, tx.y);
    ctx.fillStyle = "rgba(255, 184, 77, 0.16)";
    ctx.strokeStyle = "#ffb84d";
    ctx.lineWidth = 3;
    ctx.shadowColor = "#ffb84d";
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Emitter nozzle
    ctx.rotate(tx.angle);
    ctx.fillStyle = "#ffb84d";
    ctx.beginPath();
    ctx.moveTo(22, -7);
    ctx.lineTo(36, 0);
    ctx.lineTo(22, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = "#ffb84d";
    ctx.font = "800 13px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("TX", tx.x, tx.y);
    ctx.restore();
  }

  function drawRX() {
    ctx.save();
    ctx.translate(rx.x, rx.y);

    // Charge arc
    if (rxCharge > 0) {
      ctx.strokeStyle = "#4effa1";
      ctx.lineWidth = 5;
      ctx.shadowColor = "#4effa1";
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(0, 0, rx.radius + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rxCharge);
      ctx.stroke();
    }

    ctx.fillStyle = rxCharge > 0 ? "rgba(78, 255, 161, 0.25)" : "rgba(78, 255, 161, 0.12)";
    ctx.strokeStyle = "#4effa1";
    ctx.lineWidth = 3;
    ctx.shadowColor = "#4effa1";
    ctx.shadowBlur = rxCharge > 0 ? 22 : 12;
    ctx.beginPath();
    ctx.arc(0, 0, rx.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = "#4effa1";
    ctx.font = "800 13px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("RX", rx.x, rx.y);
    ctx.restore();
  }

  function drawRelays() {
    for (let i = 0; i < relays.length; i++) {
      const r = relays[i];
      const isHover = i === hoveredRelay;
      ctx.save();
      ctx.translate(r.x, r.y);

      // Expanding activation shockwave ring
      if (r.activateAnim > 0) {
        const progress = 1 - r.activateAnim;
        ctx.strokeStyle = `rgba(56, 232, 255, ${r.activateAnim * 0.9})`;
        ctx.lineWidth = 3 * r.activateAnim + 1;
        ctx.beginPath();
        ctx.arc(0, 0, r.radius + progress * 34, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Outer pulsing aura (active vs inactive)
      const auraAlpha = r.lit ? 0.35 + Math.sin(elapsed * 6 + i) * 0.12 : 0.1;
      ctx.strokeStyle = r.lit
        ? `rgba(56, 232, 255, ${auraAlpha})`
        : `rgba(100, 140, 190, ${auraAlpha})`;
      ctx.lineWidth = 2;
      ctx.setLineDash(r.lit ? [6, 4] : [4, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, r.radius + 7, r.lit ? elapsed * 1.6 : 0, (r.lit ? elapsed * 1.6 : 0) + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Base ring
      ctx.fillStyle = r.wrongHit
        ? "rgba(255, 92, 124, 0.24)"
        : r.lit
          ? "rgba(56, 232, 255, 0.24)"
          : isHover
            ? "rgba(56, 232, 255, 0.14)"
            : "rgba(12, 24, 46, 0.92)";
      ctx.strokeStyle = r.wrongHit
        ? "#ff5c7c"
        : r.lit
          ? "#38e8ff"
          : isHover
            ? "#9aefff"
            : "rgba(125, 162, 200, 0.58)";
      ctx.lineWidth = r.lit || r.wrongHit ? 3.5 : 2.5;
      if (r.lit || r.wrongHit || isHover) {
        ctx.shadowColor = r.wrongHit ? "#ff5c7c" : "#38e8ff";
        ctx.shadowBlur = r.lit || r.wrongHit ? 22 : 12;
      }

      ctx.beginPath();
      ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Rotating direction pointer
      ctx.rotate(r.angle);
      ctx.fillStyle = r.lit ? "#eafcff" : "#38e8ff";
      ctx.beginPath();
      ctx.moveTo(10, -8);
      ctx.lineTo(31, 0);
      ctx.lineTo(10, 8);
      ctx.lineTo(15, 0);
      ctx.closePath();
      ctx.fill();

      // Center core dot
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Unique identifier badge below each station
      ctx.save();
      ctx.font = "800 11px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = r.lit ? "#38e8ff" : "#7da2c8";
      if (r.lit) {
        ctx.shadowColor = "#38e8ff";
        ctx.shadowBlur = 8;
      }
      ctx.fillText(r.id, r.x, r.y + r.radius + 11);
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawControlRoomBg() {
    if (levelIndex !== 0) return;
    ctx.save();

    // Control room metallic floor panels
    ctx.fillStyle = "rgba(10, 26, 52, 0.36)";
    ctx.strokeStyle = "rgba(56, 189, 248, 0.14)";
    ctx.lineWidth = 1.5;
    for (let x = 60; x < VW - 60; x += 120) {
      ctx.beginPath();
      ctx.roundRect(x, 150, 104, VH - 230, 10);
      ctx.fill();
      ctx.stroke();
    }

    // Server racks / wall consoles along top edge
    for (let x = 80; x < VW - 120; x += 180) {
      ctx.fillStyle = "rgba(6, 18, 38, 0.85)";
      ctx.strokeStyle = "rgba(56, 232, 255, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x, 28, 130, 52, 6);
      ctx.fill();
      ctx.stroke();

      // Blinking status LEDs
      for (let i = 0; i < 4; i++) {
        const blink = Math.sin(elapsed * 3.5 + x * 0.05 + i * 1.3) > 0;
        ctx.fillStyle = blink ? "#38e8ff" : "rgba(56, 232, 255, 0.2)";
        ctx.beginPath();
        ctx.arc(x + 22 + i * 24, 54, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Training bay floor stencil
    ctx.fillStyle = "rgba(56, 232, 255, 0.14)";
    ctx.font = "800 18px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("TRAINING BAY 01 // SIGNAL CONTROL ROOM", VW * 0.5, VH - 48);

    ctx.restore();
  }

  function drawPathways() {
    ctx.save();
    // Subtle orbital background rings
    ctx.strokeStyle = "rgba(56, 189, 248, 0.06)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(VW * 0.5, VH * 0.5, 220, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([8, 12]);
    ctx.beginPath();
    ctx.arc(VW * 0.5, VH * 0.5, 310, elapsed * 0.04, elapsed * 0.04 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Floating background micro-satellites
    for (let i = 0; i < 4; i++) {
      const a = elapsed * 0.14 + i * (Math.PI / 2);
      const sx = VW * 0.5 + Math.cos(a) * 310;
      const sy = VH * 0.5 + Math.sin(a) * 310;
      ctx.fillStyle = "rgba(56, 232, 255, 0.25)";
      ctx.beginPath();
      ctx.arc(sx, sy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Guide pathways connecting TX -> Relays -> RX
    ctx.strokeStyle = "rgba(56, 189, 248, 0.14)";
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(tx.x, tx.y);
    for (const r of relays) {
      ctx.lineTo(r.x, r.y);
    }
    ctx.lineTo(rx.x, rx.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawPlayer() {
    ctx.save();
    ctx.translate(player.x, player.y + player.bob);
    ctx.rotate(player.angle);

    // Thruster glow
    ctx.fillStyle = "rgba(56, 232, 255, 0.55)";
    ctx.shadowColor = "#38e8ff";
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(-13, 0, 4 + Math.sin(elapsed * 20) * 1.2, 0, Math.PI * 2);
    ctx.fill();

    // Sleek operator drone hull
    ctx.fillStyle = "#eaf6ff";
    ctx.strokeStyle = "#38e8ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-9, -8);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-9, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cockpit visor
    ctx.fillStyle = "#2563eb";
    ctx.beginPath();
    ctx.arc(2, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawActivatedLinks() {
    const chain = [{ x: tx.x, y: tx.y }];
    for (const r of relays) {
      if (r.lit) {
        chain.push({ x: r.x, y: r.y });
      } else {
        break;
      }
    }
    if (chain.length < 2) return;
    if (rxCharge > 0 && chain.length - 1 === relays.length) {
      chain.push({ x: rx.x, y: rx.y });
    }

    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < chain.length - 1; i++) {
      const a = chain[i];
      const b = chain[i + 1];

      // Outer blue neon aura
      ctx.strokeStyle = "rgba(37, 99, 235, 0.32)";
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      // Core glowing cyan conduit
      ctx.strokeStyle = "rgba(56, 232, 255, 0.85)";
      ctx.lineWidth = 3.5;
      ctx.shadowColor = "#38e8ff";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Animated traveling energy packet orb along the link
      const t = (elapsed * 1.15 + i * 0.25) % 1;
      const px = a.x + (b.x - a.x) * t;
      const py = a.y + (b.y - a.y) * t;
      ctx.fillStyle = "#eafcff";
      ctx.shadowColor = "#38e8ff";
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  function drawSequenceGuide() {
    if (state !== "playing") return;
    const activeCount = relays.filter((r) => r.lit).length;

    ctx.save();
    // Highlight the next required relay station in sequence with a pulsing ring
    if (activeCount < relays.length) {
      const target = relays[activeCount];
      const pulse = 1 + Math.sin(elapsed * 5.5) * 0.14;
      ctx.strokeStyle = "rgba(56, 232, 255, 0.72)";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(target.x, target.y, (target.radius + 14) * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "#38e8ff";
      ctx.font = "800 10px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("NEXT", target.x, target.y - target.radius - 16);
    }

    // Simple guided training banner for Level 1
    if (levelIndex === 0) {
      const msg =
        activeCount === 0
          ? "STEP 1: ALIGN TX BEAM INTO R-01"
          : rxCharge > 0
            ? "HOLDING LINK — RX CHARGING TO 100%"
            : "STEP 2: TAP R-01 (OR PRESS E) TO AIM RIGHT AT RX →";

      ctx.fillStyle = "rgba(5, 18, 38, 0.86)";
      ctx.strokeStyle = "rgba(56, 232, 255, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(VW * 0.5 - 220, 102, 440, 34, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#eaf6ff";
      ctx.font = "700 13px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(msg, VW * 0.5, 119);
    }
    ctx.restore();
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rect = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    drawGrid();
    drawControlRoomBg();
    drawPathways();
    drawActivatedLinks();
    drawWalls();
    drawRings();
    drawBeam();
    drawJammers();
    drawTX();
    drawRX();
    drawRelays();
    drawSequenceGuide();
    drawPlayer();
    drawParticles();

    ctx.restore();
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // Input handling (pointer works seamlessly on desktop mouse & mobile touch)
  function findRelayAt(x, y) {
    for (let i = 0; i < relays.length; i++) {
      const r = relays[i];
      const dist = Math.hypot(x - r.x, y - r.y);
      if (dist <= r.radius + 14) return i;
    }
    return -1;
  }

  canvas.addEventListener("pointerdown", (e) => {
    sfx.unlock();
    if (state !== "playing") return;
    const pt = screenToWorld(e.clientX, e.clientY);
    const idx = findRelayAt(pt.x, pt.y);
    if (idx !== -1) {
      player.tx = relays[idx].x;
      player.ty = relays[idx].y - relays[idx].radius - 26;
      const dir = e.button === 2 || e.shiftKey ? -1 : 1;
      relays[idx].targetAngle += dir * STEP_ANGLE;
      moves += 1;
      sfx.rotate();
      spawnParticles(relays[idx].x, relays[idx].y, "#38e8ff", 6, 80);
      // Update proximity interaction button
    nearbyRelay = findNearbyRelay();
    if (btnInteract) {
      if (nearbyRelay !== -1) {
        interactLabel.textContent = relays[nearbyRelay].id;
        btnInteract.classList.add("visible");
      } else {
        btnInteract.classList.remove("visible");
      }
    }

    updateHUD();
    } else {
      player.tx = Math.max(30, Math.min(VW - 30, pt.x));
      player.ty = Math.max(30, Math.min(VH - 30, pt.y));
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const pt = screenToWorld(e.clientX, e.clientY);
    hoveredRelay = findRelayAt(pt.x, pt.y);
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  // Buttons
  btnStart.addEventListener("click", () => {
    sfx.unlock();
    score = 0;
    loadLevel(0);
    state = "playing";
    showOverlay(null);
  });

  btnLevels.addEventListener("click", () => {
    sfx.unlock();
    showOverlay("levels");
  });

  btnInstructions.addEventListener("click", () => {
    sfx.unlock();
    showOverlay("instructions");
  });

  btnInstBack.addEventListener("click", () => {
    sfx.unlock();
    showOverlay("start");
  });

  btnLevelsBack.addEventListener("click", () => {
    sfx.unlock();
    showOverlay("start");
  });

  btnMenuSound.addEventListener("click", () => {
    sfx.unlock();
    sfx.muted = !sfx.muted;
    syncMuteUI();
  });

  btnNext.addEventListener("click", () => {
    sfx.unlock();
    loadLevel(levelIndex + 1);
    state = "playing";
    showOverlay(null);
  });

  btnRetry.addEventListener("click", () => {
    sfx.unlock();
    score = 0;
    loadLevel(0);
    state = "playing";
    showOverlay(null);
  });

  btnReset.addEventListener("click", () => {
    sfx.unlock();
    if (state === "playing" || state === "gameover") {
      loadLevel(levelIndex);
      state = "playing";
      showOverlay(null);
    }
  });

  btnMute.addEventListener("click", () => {
    sfx.unlock();
    sfx.muted = !sfx.muted;
    syncMuteUI();
  });

  if (btnInteract) {
    btnInteract.addEventListener("click", () => {
      sfx.unlock();
      if (state === "playing" && nearbyRelay !== -1) {
        interactWithRelay(nearbyRelay, 1);
      }
    });
  }

  function setDirectionKey(e, isDown) {
    const k = e.key.toLowerCase();
    if (k === "arrowup" || k === "w") { input.up = isDown; return true; }
    if (k === "arrowdown" || k === "s") { input.down = isDown; return true; }
    if (k === "arrowleft" || k === "a") { input.left = isDown; return true; }
    if (k === "arrowright" || k === "d") { input.right = isDown; return true; }
    return false;
  }

  window.addEventListener("keydown", (e) => {
    if (setDirectionKey(e, true)) {
      if (state === "playing") e.preventDefault();
      return;
    }
    const key = e.key.toLowerCase();
    if ((key === "e" || key === "f") && state === "playing" && nearbyRelay !== -1) {
      interactWithRelay(nearbyRelay, 1);
    } else if (key === "r" && state === "playing") {
      loadLevel(levelIndex);
    } else if (key === "m") {
      sfx.muted = !sfx.muted;
      syncMuteUI();
    } else if (key === "enter" || key === " ") {
      if (state === "start") btnStart.click();
      else if (state === "clear") btnNext.click();
      else if (state === "gameover" || state === "victory") btnRetry.click();
    }
  });

  window.addEventListener("keyup", (e) => {
    setDirectionKey(e, false);
  });

  // Mobile D-pad touch/pointer controls
  document.querySelectorAll(".dpad-btn").forEach((btn) => {
    const dir = btn.dataset.dir;
    const press = (e) => {
      e.preventDefault();
      e.stopPropagation();
      sfx.unlock();
      input[dir] = true;
      btn.classList.add("pressed");
    };
    const release = (e) => {
      e.preventDefault();
      input[dir] = false;
      btn.classList.remove("pressed");
    };
    btn.addEventListener("pointerdown", press);
    btn.addEventListener("pointerup", release);
    btn.addEventListener("pointercancel", release);
    btn.addEventListener("pointerleave", release);
  });

  window.addEventListener("resize", resize);

  // Init
  buildLevelGrid();
  syncMuteUI();
  resize();
  loadLevel(0);
  showOverlay("start");
  requestAnimationFrame(loop);
})();
