(() => {
  "use strict";

  const W = 1280;
  const H = 720;
  const FLOOR = 548;
  const canvas = document.querySelector("#game");
  const ctx = canvas.getContext("2d");
  const yujiSpriteSheet = new Image();
  yujiSpriteSheet.src = "assets/yuji-spritesheet.png?v=anime-56";
  const spriteFrameSize = { width: 128, height: 192, columns: 6 };
  const spriteFrameNames = [
    "idle", "walk-a", "walk-b", "walk-c", "walk-d", "dash-a",
    "dash-b", "dash-c", "jump-start", "jump", "fall", "land",
    "crouch-block", "block", "block-hit", "jab-right-windup", "jab-right", "jab-left-windup",
    "jab-left", "kick-left-windup", "kick-left", "kick-left-recover", "kick-right-windup", "kick-right",
    "kick-right-recover", "uppercut", "crouch-kick", "crouch-sweep", "crouch-uppercut", "hit-a",
    "hit-b", "knockback", "knockdown", "recovery", "triple-windup", "triple-kick-1",
    "triple-kick-2", "triple-kick-3", "pounce-charge", "pounce-grab", "pounce-slam", "pounce-crouch",
    "pounce-air", "divergent-windup", "divergent-strike", "divergent-blast", "divergent-air", "divergent-uppercut",
    "aerial-kick", "aerial-grab", "aerial-knee", "aerial-downkick", "axe-windup", "axe-slam",
    "zone", "black-flash",
  ];
  const spriteFrameIndex = Object.fromEntries(spriteFrameNames.map((name, index) => [name, index]));
  const sceneNames = ["Jujutsu High", "Tree Path", "The Woods"];
  const config = {
    tigerPounceDamage: null,
    rctHealAmount: null,
    rctActivationMode: null,
    perfectBlockWindow: 240,
    zoneDurationMs: null,
    destructibleStagesReset: true,
  };
  const controlDefaults = {
    left: "a",
    right: "d",
    jump: "w",
    crouch: "s",
    attack: "j",
    skill1: "k",
    skill2: "l",
    skill3: "u",
    block: "i",
    dash: "Shift",
    zone: "e",
    rct: "h",
    pause: "Escape",
  };
  const controls = { ...controlDefaults };
  const gamepadButtons = {
    attack: 0,
    jump: 1,
    skill1: 2,
    skill2: 3,
    block: 4,
    dash: 5,
    skill3: 6,
    zone: 7,
  };
  const areaColors = [
    { sky: "#8bb8d1", far: "#4c7585", near: "#31584f", ground: "#303a36" },
    { sky: "#9bc5d4", far: "#557a79", near: "#446747", ground: "#313c35" },
    { sky: "#6f8790", far: "#405a53", near: "#273f37", ground: "#252f2b" },
  ];
  const input = {
    held: new Set(),
    pressed: new Set(),
    touchHeld: new Set(),
    pointerStart: 0,
    remapAction: null,
  };
  const touchPointers = new Map();
  const gamepadHeld = new Set();
  const buttons = [];
  let view = "title";
  let settingsPage = 0;
  let lastTime = performance.now();
  let time = 0;
  let gamepadPrevious = new Set();
  let notice = "";
  let noticeUntil = 0;
  let cameraShake = 0;
  let particles = [];
  let menuFocusIndex = 0;

  const player = makeFighter(330, false);
  const dummy = makeFighter(850, true);

  function makeFighter(x, isDummy) {
    return {
      x,
      y: FLOOR,
      vx: 0,
      vy: 0,
      health: 100,
      maxHealth: 100,
      facing: isDummy ? -1 : 1,
      grounded: true,
      crouching: false,
      blocking: false,
      dashTime: 0,
      action: "idle",
      actionTime: 0,
      actionDuration: 0,
      actionHit: false,
      actionHitIndex: 0,
      combo: 0,
      comboTimer: 0,
      aerialCombo: 0,
      uppercutFollowup: false,
      hitstun: 0,
      knockdown: 0,
      invulnerable: 0,
      isDummy,
      breakMeter: 0,
      positiveEnergy: 0,
      cursedEnergy: 0,
      damageRemainder: 0,
      focus: 0,
      zoneActive: false,
      zoneEndsAt: null,
      blackFlashes: 0,
      firstBlackFlash: false,
      qte: null,
      perfectBlockAt: 0,
      blockHitUntil: 0,
      skillVariant: "",
      renderFrame: null,
      previousRenderFrame: null,
      renderFrameAt: 0,
    };
  }

  function getSquashStretch(fighter) {
    const progress = fighter.actionDuration ? Math.max(0, Math.min(1, fighter.actionTime / fighter.actionDuration)) : 0;
    const pulse = Math.sin(progress * Math.PI);
    const movementPhase = Math.sin(fighter.actionTime / 92 * Math.PI * 2);
    if (fighter.action === "walk") {
      return { x: 1 + movementPhase * 0.018, y: 1 - movementPhase * 0.012 };
    }
    if (fighter.action === "dash") {
      return { x: 1.035 + movementPhase * 0.012, y: 0.975 - movementPhase * 0.008 };
    }
    if (fighter.action === "land") return { x: 1 + 0.11 * pulse, y: 1 - 0.13 * pulse };
    if (fighter.action === "jump" || fighter.action === "uppercut") {
      return { x: 1 - 0.07 * pulse, y: 1 + 0.09 * pulse };
    }
    if (fighter.action === "blackflash" || fighter.action === "aerial-finisher") {
      return { x: 1 + 0.08 * pulse, y: 1 - 0.07 * pulse };
    }
    if (fighter.action === "damage" || fighter.hitstun > 0) {
      return { x: 1 + 0.06 * pulse, y: 1 - 0.06 * pulse };
    }
    if (fighter.action.startsWith("jab-") || fighter.action.startsWith("divergent")) {
      return { x: 1 + 0.035 * pulse, y: 1 - 0.025 * pulse };
    }
    return { x: 1, y: 1 };
  }

  function drawMotionTrail(fighter, frame) {
    const progress = fighter.actionDuration ? fighter.actionTime / fighter.actionDuration : 0;
    const fastAction = fighter.action === "dash" || fighter.action.startsWith("jab-") ||
      fighter.action === "uppercut" || fighter.action === "blackflash" ||
      fighter.action === "aerial-finisher" || fighter.action.startsWith("divergent") ||
      fighter.action.startsWith("pounce");
    if (!fastAction || (progress > 0.76 && fighter.action !== "dash")) return;
    const alpha = fighter.action === "dash" ? 0.16 : 0.11;
    const direction = fighter.action === "dash" ? -1 : -0.65;
    const previousAlpha = ctx.globalAlpha;
    for (let i = 2; i >= 1; i--) {
      ctx.globalAlpha = previousAlpha * alpha / i;
      ctx.drawImage(
        yujiSpriteSheet,
        (frame % spriteFrameSize.columns) * spriteFrameSize.width,
        Math.floor(frame / spriteFrameSize.columns) * spriteFrameSize.height,
        spriteFrameSize.width,
        spriteFrameSize.height,
        direction * i * (fighter.action === "dash" ? 12 : 7) - spriteFrameSize.width / 2,
        -spriteFrameSize.height + (fighter.action === "dash" ? i * 2 : 0),
        spriteFrameSize.width,
        spriteFrameSize.height,
      );
    }
    ctx.globalAlpha = previousAlpha;
  }

  function drawClothFollowThrough(fighter) {
    const progress = fighter.actionDuration ? fighter.actionTime / fighter.actionDuration : fighter.actionTime / 280;
    const flutter = Math.round(Math.sin(progress * Math.PI * 4) * 4);
    ctx.fillStyle = "#a93242";
    ctx.fillRect(-21, -117 + flutter, 8, 3);
    ctx.fillStyle = "#db5260";
    ctx.fillRect(-27, -114 + flutter, 7, 3);
    ctx.fillStyle = "#792b38";
    ctx.fillRect(-32, -111 + flutter, 5, 2);
  }

  function drawActionArc(fighter) {
    const progress = fighter.actionDuration ? fighter.actionTime / fighter.actionDuration : 0;
    const isStrike = fighter.action.startsWith("jab-") || fighter.action === "uppercut" ||
      fighter.action === "blackflash" || fighter.action === "aerial-finisher" ||
      fighter.action.startsWith("divergent");
    if (!isStrike || progress < 0.24 || progress > 0.78) return;
    const strength = Math.sin(((progress - 0.24) / 0.54) * Math.PI);
    const previousAlpha = ctx.globalAlpha;
    ctx.globalAlpha = 0.12 + strength * 0.27;
    ctx.strokeStyle = fighter.zoneActive || fighter.action.startsWith("divergent") || fighter.action === "blackflash"
      ? "#63d4ff"
      : "#edf5ff";
    ctx.lineWidth = fighter.action === "blackflash" ? 5 : 3;
    ctx.beginPath();
    ctx.moveTo(20, -75);
    ctx.quadraticCurveTo(51, -119 - strength * 13, 69, -92);
    ctx.stroke();
    ctx.globalAlpha = previousAlpha;
  }

  function drawImpactFrame() {
    const impact = state.impactFrame;
    if (!impact) return;
    const age = time - impact.startedAt;
    if (age >= impact.duration) {
      state.impactFrame = null;
      return;
    }
    const progress = age / impact.duration;
    const scale = 0.68 + 0.48 * Math.min(1, age / 45);
    const alpha = progress < 0.58 ? 0.94 : (1 - progress) / 0.42;
    const blue = impact.kind === "blue" || impact.kind === "blackflash";
    const radius = impact.kind === "heavy" || impact.kind === "blackflash" ? 29 : 21;
    ctx.save();
    ctx.translate(impact.x, impact.y);
    ctx.scale(scale, scale);
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = impact.kind === "blackflash" ? "#10151d" : blue ? "#b9edff" : "#f6f1e7";
    ctx.strokeStyle = impact.kind === "blackflash" ? "#55caff" : "#18202b";
    ctx.lineWidth = impact.kind === "blackflash" ? 4 : 3;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + i * Math.PI / 5;
      const reach = i % 2 === 0 ? radius : radius * 0.48;
      const px = Math.cos(angle) * reach;
      const py = Math.sin(angle) * reach;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (blue) {
      ctx.strokeStyle = "#57cfff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-radius - 7, 1);
      ctx.lineTo(-5, -2);
      ctx.lineTo(radius + 8, 3);
      ctx.stroke();
    }
    ctx.restore();
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }
  window.addEventListener("resize", resize);
  resize();
  canvas.tabIndex = 0;

  function setNotice(text, duration = 1800) {
    notice = text;
    noticeUntil = time + duration;
  }

  function consumePress(action) {
    if (input.pressed.has(action)) {
      input.pressed.delete(action);
      return true;
    }
    return false;
  }

  function isHeld(action) {
    return input.held.has(action) || input.touchHeld.has(action) || gamepadHeld.has(action);
  }

  function keyAction(key) {
    const normalized = key.length === 1 ? key.toLowerCase() : key;
    if (view !== "game") {
      if (normalized === "ArrowUp") return "menuUp";
      if (normalized === "ArrowDown") return "menuDown";
      if (normalized === "Enter") return "menuSelect";
      if (normalized === "Escape") return "menuBack";
    }
    const mapped = Object.keys(controls).find((action) => controls[action] === normalized);
    if (mapped) return mapped;
    return {
      ArrowLeft: "left",
      ArrowRight: "right",
      ArrowUp: "jump",
      ArrowDown: "crouch",
    }[normalized] || null;
  }

  window.addEventListener("keydown", (event) => {
    if (input.remapAction) {
      if (event.key === "Escape") {
        input.remapAction = null;
        setNotice("Binding unchanged");
      } else {
        const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
        controls[input.remapAction] = key;
        input.remapAction = null;
        setNotice("Control updated");
      }
      event.preventDefault();
      return;
    }
    const action = keyAction(event.key);
    if (action) {
      if (!input.held.has(action)) input.pressed.add(action);
      input.held.add(action);
      event.preventDefault();
    }
  });
  window.addEventListener("keyup", (event) => {
    const action = keyAction(event.key);
    if (action) input.held.delete(action);
  });
  window.addEventListener("blur", () => {
    input.held.clear();
    input.touchHeld.clear();
    touchPointers.clear();
    gamepadHeld.clear();
  });

  function roundRect(x, y, w, h, r, fill, stroke = null) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function text(value, x, y, size = 20, color = "#f3f6ff", align = "left", weight = 600) {
    ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }

  function addButton(label, x, y, w, h, action, options = {}) {
    buttons.push({ label, x, y, w, h, action, ...options });
    const hovered = options.hovered || (view !== "game" && buttons.length - 1 === menuFocusIndex);
    roundRect(
      x,
      y,
      w,
      h,
      8,
      options.disabled ? "#303642" : hovered ? "#344560" : "#202a3b",
      options.disabled ? "#586170" : hovered ? "#93c4e8" : "#60728b",
    );
    text(label, x + w / 2, y + h / 2, options.size || 19, options.disabled ? "#9ba4b2" : "#f4f6fc", "center", 700);
  }

  function drawBackground() {
    const palette = areaColors[state.area];
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, palette.sky);
    grad.addColorStop(0.65, "#b8c5bd");
    grad.addColorStop(1, palette.ground);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.globalAlpha = 0.24;
    ctx.fillStyle = "#fff2c9";
    ctx.beginPath();
    ctx.arc(1020, 115, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    if (state.area === 0) drawSchool();
    if (state.area === 1) drawTreePath();
    if (state.area === 2) drawWoods();
    drawGround(palette);
    drawStageEdges();
    drawSceneryParticles();
  }

  function drawSchool() {
    ctx.fillStyle = "#78949a";
    ctx.fillRect(0, 310, W, 155);
    ctx.fillStyle = "#3d565b";
    ctx.beginPath();
    ctx.moveTo(80, 310);
    ctx.lineTo(120, 250);
    ctx.lineTo(490, 250);
    ctx.lineTo(545, 310);
    ctx.fill();
    ctx.fillStyle = "#b7b2a1";
    ctx.fillRect(110, 310, 400, 148);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = "#536a70";
      ctx.fillRect(137 + i * 70, 337, 40, 88);
      ctx.fillStyle = "#98afb2";
      ctx.fillRect(143 + i * 70, 343, 28, 72);
    }
    ctx.fillStyle = "#4b5c5b";
    ctx.fillRect(0, 445, W, 22);
    ctx.fillStyle = "#c8c0aa";
    ctx.fillRect(0, 467, W, 15);
  }

  function drawTreePath() {
    ctx.fillStyle = "#6b877e";
    ctx.fillRect(0, 390, W, 75);
    ctx.fillStyle = "#bcc2ad";
    ctx.beginPath();
    ctx.moveTo(290, 500);
    ctx.lineTo(450, 385);
    ctx.lineTo(780, 385);
    ctx.lineTo(970, 500);
    ctx.fill();
    ctx.fillStyle = "#513e31";
    ctx.fillRect(875, 280, 50, 180);
    ctx.fillStyle = "#355746";
    for (const [x, y, r] of [[900, 260, 100], [835, 300, 75], [966, 305, 80], [890, 200, 74]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#d7d1b3";
    ctx.fillRect(0, 460, W, 18);
  }

  function drawWoods() {
    for (let i = 0; i < 9; i++) {
      const x = i * 165 - 28;
      const height = 235 + (i % 3) * 55;
      ctx.fillStyle = i % 2 ? "#354f43" : "#2d493e";
      ctx.fillRect(x + 54, 465 - height * 0.42, 44, height * 0.58);
      ctx.beginPath();
      ctx.moveTo(x - 15, 465 - height * 0.28);
      ctx.lineTo(x + 75, 465 - height);
      ctx.lineTo(x + 152, 465 - height * 0.28);
      ctx.fill();
      ctx.fillStyle = "#688071";
      ctx.fillRect(x + 68, 465 - height * 0.24, 5, 23);
    }
    ctx.fillStyle = "#182c27";
    ctx.fillRect(0, 440, W, 35);
  }

  function drawGround(palette) {
    ctx.fillStyle = palette.ground;
    ctx.fillRect(0, FLOOR, W, H - FLOOR);
    ctx.fillStyle = "#667267";
    ctx.fillRect(0, FLOOR, W, 4);
    ctx.globalAlpha = 0.25;
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = i % 2 ? "#1b2524" : "#b2a98f";
      ctx.fillRect((i * 107 + 31) % W, FLOOR + 34 + (i % 3) * 32, 44 + (i % 4) * 13, 3);
    }
    ctx.globalAlpha = 1;
    if (state.stageDamage > 0) {
      ctx.strokeStyle = "#1c2125";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(state.stageDamage > 1 ? 185 : 280, FLOOR);
      ctx.lineTo(240, FLOOR + 30);
      ctx.lineTo(205, FLOOR + 76);
      ctx.stroke();
    }
  }

  function drawStageEdges() {
    const glow = state.transitionFlash > 0 ? Math.min(0.6, state.transitionFlash / 450) : 0;
    ctx.fillStyle = `rgba(87, 190, 235, ${glow})`;
    ctx.fillRect(0, 0, 8, H);
    ctx.fillRect(W - 8, 0, 8, H);
    text("←", 28, FLOOR - 48, 28, "#ffffffaa", "center");
    text("→", W - 28, FLOOR - 48, 28, "#ffffffaa", "center");
  }

  function drawSceneryParticles() {
    for (const particle of particles) {
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawFighter(fighter) {
    const x = fighter.x;
    const y = fighter.y;
    const facing = fighter.facing;
    const localTime = fighter.actionDuration ? fighter.actionTime / fighter.actionDuration : 0;
    const pose = getPose(fighter, localTime);
    const movementBob = fighter.action === "walk"
      ? Math.sin(fighter.actionTime / 92 * Math.PI * 2) * 2.4
      : fighter.action === "dash"
        ? Math.sin(fighter.actionTime / 82 * Math.PI * 2) * 1.4
        : 0;
    const bob = fighter.action === "idle"
      ? Math.sin(time / 160 + (fighter.isDummy ? 1 : 0)) * 2
      : movementBob;
    const hurtFlash = fighter.invulnerable > 0 && Math.floor(time / 50) % 2 === 0;
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.scale(facing, 1);
    const stretch = getSquashStretch(fighter);
    ctx.scale(stretch.x, stretch.y);
    if (fighter.knockdown > 0 && !(yujiSpriteSheet.complete && yujiSpriteSheet.naturalWidth > 0)) ctx.rotate(-0.88);
    if (hurtFlash) ctx.globalAlpha = 0.58;

    if (fighter.zoneActive && !fighter.isDummy) drawEnergyAura();
    const baseAlpha = ctx.globalAlpha;
    const shadowScale = fighter.grounded ? 1 : Math.max(0.55, 1 - (FLOOR - fighter.y) / 240);
    ctx.globalAlpha = baseAlpha * (fighter.grounded ? 0.54 : 0.34);
    ctx.fillStyle = "#000";
    ctx.beginPath();
    ctx.ellipse(0, 2, (fighter.knockdown > 0 ? 56 : 36) * shadowScale, 9 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = baseAlpha;

    const px = pose;
    if (yujiSpriteSheet.complete && yujiSpriteSheet.naturalWidth > 0) {
      const frame = spriteFrameFor(fighter);
      if (fighter.renderFrame !== frame) {
        fighter.previousRenderFrame = fighter.renderFrame ?? frame;
        fighter.renderFrame = frame;
        fighter.renderFrameAt = time;
      }
      const frameTransition = fighter.renderFrameAt === undefined
        ? 1
        : Math.min(1, (time - fighter.renderFrameAt) / 58);
      drawMotionTrail(fighter, frame);
      const baseAlpha = ctx.globalAlpha;
      if (fighter.previousRenderFrame !== frame && frameTransition < 1) {
        const blend = frameTransition * frameTransition * (3 - 2 * frameTransition);
        ctx.globalAlpha = baseAlpha * (1 - blend);
        drawSpriteFrame(fighter.previousRenderFrame);
        ctx.globalAlpha = baseAlpha * blend;
        drawSpriteFrame(frame);
      } else {
        drawSpriteFrame(frame);
      }
      ctx.globalAlpha = baseAlpha;
    } else {
      drawCharacterLegs(fighter, px);
      drawCharacterBody(fighter, px);
      drawCharacterArms(fighter, px);
      drawCharacterHead(fighter, px);
    }
    if (fighter.action.includes("blackflash")) drawBlackFlashEffect(px);
    if (fighter.action.includes("divergent") && fighter.actionTime > fighter.actionDuration * 0.46) drawBlueImpact(30, -85);
    if (fighter.action === "uppercut" || fighter.action === "aerial-finisher") drawBlueImpact(34, -85);
    drawActionArc(fighter);
    if (fighter.action === "dash" || fighter.action.startsWith("pounce")) drawClothFollowThrough(fighter);
    ctx.restore();

    if (fighter.hitstun > 0 && !fighter.isDummy) {
      text("!", x, y - 146, 22, "#f7e6bf", "center", 900);
    }

    function drawSpriteFrame(frame) {
      ctx.drawImage(
        yujiSpriteSheet,
        (frame % spriteFrameSize.columns) * spriteFrameSize.width,
        Math.floor(frame / spriteFrameSize.columns) * spriteFrameSize.height,
        spriteFrameSize.width,
        spriteFrameSize.height,
        -spriteFrameSize.width / 2,
        -spriteFrameSize.height,
        spriteFrameSize.width,
        spriteFrameSize.height,
      );
    }
  }

  function spriteFrameFor(fighter) {
    const action = fighter.action;
    const progress = fighter.actionDuration ? fighter.actionTime / fighter.actionDuration : 0;
    const phase = easeInOut(progress);
    let name = "idle";
    if (fighter.knockdown > 0) name = "knockdown";
    else if (fighter.hitstun > 0 || action === "damage") {
      name = Math.abs(fighter.vx) > 180 ? "knockback" : Math.floor(time / 95) % 2 ? "hit-a" : "hit-b";
    }
    else if (fighter.blocking) name = time < fighter.blockHitUntil ? "block-hit" : fighter.crouching ? "crouch-block" : "block";
    else if (fighter.crouching && (action === "idle" || action === "walk")) name = "crouch-block";
    else if (action === "walk") name = ["walk-a", "walk-b", "walk-c", "walk-d"][Math.floor(fighter.actionTime / 92) % 4];
    else if (action === "dash") name = ["dash-a", "dash-b", "dash-c"][Math.floor(fighter.actionTime / 82) % 3];
    else if (action === "jump") name = fighter.vy >= 0 ? "fall" : fighter.actionTime < 85 ? "jump-start" : "jump";
    else if (action === "fall") name = "fall";
    else if (action === "land") name = "land";
    else if (action.startsWith("crouch-")) {
      const combo = Number(action.slice(7));
      name = combo === 0 ? "crouch-kick" : combo === 1 ? "crouch-sweep" : "crouch-uppercut";
    } else if (action.startsWith("jab-")) {
      const index = Number(action.slice(4));
      const phases = [
        ["jab-right-windup", "jab-right", "idle"],
        ["jab-left-windup", "jab-left", "idle"],
        ["kick-left-windup", "kick-left", "kick-left-recover"],
        ["kick-right-windup", "kick-right", "kick-right-recover"],
      ][index] || ["jab-right-windup", "jab-right", "idle"];
      name = phase < 0.3 ? phases[0] : phase < 0.7 ? phases[1] : phases[2];
    } else if (action === "uppercut") name = "uppercut";
    else if (action === "aerial") {
      name = ["aerial-kick", "aerial-grab", "aerial-knee", "aerial-downkick"][fighter.actionHitIndex] || "aerial-kick";
    } else if (action === "aerial-finisher") name = progress < 0.55 ? "axe-windup" : "axe-slam";
    else if (action === "triple-impact") {
      name = phase < 0.16 ? "triple-windup" : phase < 0.42 ? "triple-kick-1" : phase < 0.7 ? "triple-kick-2" : "triple-kick-3";
    } else if (action === "pounce") name = phase < 0.32 ? "pounce-charge" : phase < 0.58 ? "pounce-grab" : "pounce-slam";
    else if (action === "pounce-crouch") name = phase < 0.32 ? "pounce-crouch" : phase < 0.58 ? "pounce-grab" : "pounce-slam";
    else if (action === "pounce-air") name = "pounce-air";
    else if (action.startsWith("divergent")) {
      if (fighter.skillVariant === "crouching") name = "divergent-uppercut";
      else if (fighter.skillVariant === "aerial") name = phase < 0.52 ? "divergent-air" : "divergent-blast";
      else name = phase < 0.3 ? "divergent-windup" : phase < 0.62 ? "divergent-strike" : "divergent-blast";
    } else if (action === "blackflash") name = "black-flash";
    else if (player.zoneActive && fighter === player) name = "zone";
    else if (action === "recovery") name = "recovery";
    return spriteFrameIndex[name] ?? 0;
  }

  function easeInOut(value) {
    const t = Math.max(0, Math.min(1, value));
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function getPose(fighter, t) {
    const action = fighter.action;
    const pose = { bodyLean: 0, crouch: fighter.crouching ? 12 : 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0, headTilt: 0, airborne: 0 };
    if (fighter.blocking) {
      pose.crouch = 5;
      pose.leftArm = -0.85;
      pose.rightArm = -1.15;
    } else if (action.startsWith("jab-")) {
      const index = Number(action.slice(4));
      pose.bodyLean = t < 0.35 ? -0.1 : 0.15;
      if (index < 2) {
        pose.rightArm = index === 0 ? -1.4 + Math.sin(t * Math.PI) * 0.7 : -0.45;
        pose.leftArm = index === 1 ? -1.4 + Math.sin(t * Math.PI) * 0.7 : -0.45;
      } else {
        pose.leftLeg = index === 2 ? -0.15 - Math.sin(t * Math.PI) * 1.05 : 0;
        pose.rightLeg = index === 3 ? -0.15 - Math.sin(t * Math.PI) * 1.05 : 0;
        pose.leftArm = -0.7;
        pose.rightArm = -0.5;
      }
    } else if (action.startsWith("crouch-")) {
      const index = Number(action.slice(7));
      pose.crouch = 17;
      pose.bodyLean = 0.12;
      pose.leftLeg = index === 1 ? -0.8 - Math.sin(t * Math.PI) * 0.6 : 0;
      pose.rightLeg = index !== 1 ? -0.7 - Math.sin(t * Math.PI) * 0.7 : 0;
      pose.leftArm = -0.55;
      pose.rightArm = -0.4;
    } else if (action.includes("kick") || action === "triple-impact") {
      pose.bodyLean = -0.14;
      pose.rightLeg = -0.15 - Math.sin(t * Math.PI) * 1.05;
      pose.leftArm = -0.7;
      pose.rightArm = -0.5;
    } else if (action === "uppercut") {
      pose.bodyLean = -0.3;
      pose.rightArm = -2.35;
      pose.crouch = -4;
      pose.airborne = -35 * Math.sin(t * Math.PI);
    } else if (action === "aerial" || action === "aerial-finisher") {
      pose.airborne = -75;
      if (action === "aerial-finisher") {
        pose.leftLeg = Math.sin(t * Math.PI * 2) * 1.2;
        pose.rightLeg = -1.1 + Math.sin(t * Math.PI) * 0.4;
        pose.bodyLean = Math.sin(t * Math.PI * 2) * 0.4;
        pose.leftArm = -2.2;
        pose.rightArm = -1.4;
      } else if (fighter.actionHitIndex === 1) {
        pose.leftArm = -0.1;
        pose.rightArm = -0.1;
        pose.bodyLean = -0.3;
      } else if (fighter.actionHitIndex === 2) {
        pose.leftLeg = -0.25;
        pose.rightLeg = -1.2;
        pose.leftArm = -1.8;
        pose.rightArm = -0.6;
      } else {
        pose.leftLeg = fighter.actionHitIndex === 3 ? 0.8 : 0;
        pose.rightLeg = -0.85;
        pose.leftArm = -2.2;
        pose.rightArm = -1.4;
      }
    } else if (action === "divergent" || action === "divergent-backstep") {
      pose.bodyLean = t < 0.3 ? 0.38 : -0.28;
      pose.rightArm = t < 0.3 ? 0.25 : -1.3;
      pose.leftArm = -0.95;
      pose.crouch = 8;
      if (fighter.skillVariant === "aerial") {
        pose.airborne = -65;
        pose.bodyLean = 0.15;
        pose.rightArm = -0.8;
      } else if (fighter.skillVariant === "crouching") {
        pose.crouch = 24;
        pose.bodyLean = -0.28;
        pose.rightArm = -2.2;
      }
    } else if (action === "pounce" || action === "pounce-crouch") {
      pose.bodyLean = -0.42;
      pose.leftArm = -0.95;
      pose.rightArm = -1.1;
      pose.airborne = action === "pounce" ? -18 * Math.sin(t * Math.PI) : 0;
    } else if (action === "pounce-air") {
      pose.airborne = -60 * (1 - t);
      pose.leftLeg = -1.35;
      pose.rightLeg = -0.2;
    } else if (action === "damage") {
      pose.bodyLean = 0.7;
      pose.headTilt = 0.3;
      pose.leftArm = 0.6;
      pose.rightArm = 0.4;
    } else if (action === "dash") {
      pose.bodyLean = -0.5;
      pose.leftArm = -0.25;
      pose.rightArm = 0.2;
    } else if (action === "land") {
      pose.crouch = 18 * (1 - t);
    } else if (action === "jump") {
      pose.leftLeg = 0.55;
      pose.rightLeg = -0.5;
      pose.leftArm = -1.35;
      pose.rightArm = -1.6;
    } else if (action === "fall") {
      pose.leftLeg = 0.75;
      pose.rightLeg = -0.75;
      pose.leftArm = -1.1;
      pose.rightArm = -1.2;
    }
    return pose;
  }

  function drawEnergyAura() {
    ctx.globalAlpha = 0.22 + 0.08 * Math.sin(time / 45);
    ctx.fillStyle = "#48bfff";
    ctx.beginPath();
    ctx.ellipse(0, -75, 49 + Math.sin(time / 70) * 4, 82, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    for (let i = 0; i < 3; i++) {
      const yy = -34 - ((time / 8 + i * 43) % 112);
      ctx.fillStyle = "#73d9ff";
      ctx.fillRect(-39 + Math.sin(time / 72 + i) * 25, yy, 3, 10);
    }
  }

  function drawCharacterLegs(fighter, pose) {
    const crouch = pose.crouch;
    const lift = pose.airborne;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111926";
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(-8, -42 + crouch + lift);
    ctx.lineTo(-14 + Math.cos(pose.leftLeg) * 19, -20 + crouch + lift);
    ctx.lineTo(-18 + Math.sin(pose.leftLeg) * 25, -5 + lift);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(9, -42 + crouch + lift);
    ctx.lineTo(15 + Math.cos(pose.rightLeg) * 20, -20 + crouch + lift);
    ctx.lineTo(24 + Math.sin(pose.rightLeg) * 45, -5 + lift);
    ctx.stroke();
    ctx.fillStyle = "#b93643";
    ctx.fillRect(-32 + Math.sin(pose.leftLeg) * 20, -12 + lift, 22, 8);
    ctx.fillRect(13 + Math.sin(pose.rightLeg) * 45, -12 + lift, 25, 8);
    ctx.fillStyle = "#e7d9c4";
    ctx.fillRect(-29 + Math.sin(pose.leftLeg) * 20, -14 + lift, 12, 3);
    ctx.fillRect(16 + Math.sin(pose.rightLeg) * 45, -14 + lift, 12, 3);
  }

  function drawCharacterBody(fighter, pose) {
    const lift = pose.airborne;
    ctx.save();
    ctx.translate(pose.bodyLean * 14, lift);
    ctx.rotate(pose.bodyLean * 0.22);
    ctx.fillStyle = "#151d2b";
    ctx.beginPath();
    ctx.moveTo(-19, -116 + pose.crouch);
    ctx.lineTo(18, -116 + pose.crouch);
    ctx.lineTo(24, -45 + pose.crouch);
    ctx.lineTo(-24, -45 + pose.crouch);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#a83b46";
    ctx.beginPath();
    ctx.moveTo(-18, -119 + pose.crouch);
    ctx.lineTo(17, -119 + pose.crouch);
    ctx.lineTo(24, -108 + pose.crouch);
    ctx.lineTo(-24, -108 + pose.crouch);
    ctx.fill();
    ctx.fillStyle = "#2b3445";
    ctx.fillRect(-23, -83 + pose.crouch, 46, 7);
    ctx.fillStyle = "#c4cbd0";
    ctx.fillRect(6, -83 + pose.crouch, 5, 7);
    ctx.restore();
  }

  function drawCharacterArms(fighter, pose) {
    const lift = pose.airborne;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#151d2b";
    ctx.lineWidth = 15;
    const leftShoulder = [-16 + pose.bodyLean * 13, -105 + pose.crouch + lift];
    const rightShoulder = [16 + pose.bodyLean * 13, -105 + pose.crouch + lift];
    ctx.beginPath();
    ctx.moveTo(...leftShoulder);
    ctx.lineTo(leftShoulder[0] + Math.cos(pose.leftArm) * 25, leftShoulder[1] + Math.sin(pose.leftArm) * 28);
    ctx.lineTo(leftShoulder[0] + Math.cos(pose.leftArm) * 43, leftShoulder[1] + Math.sin(pose.leftArm) * 43);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(...rightShoulder);
    ctx.lineTo(rightShoulder[0] + Math.cos(pose.rightArm) * 25, rightShoulder[1] + Math.sin(pose.rightArm) * 28);
    ctx.lineTo(rightShoulder[0] + Math.cos(pose.rightArm) * 43, rightShoulder[1] + Math.sin(pose.rightArm) * 43);
    ctx.stroke();
    ctx.fillStyle = "#d8a783";
    ctx.beginPath();
    ctx.arc(leftShoulder[0] + Math.cos(pose.leftArm) * 43, leftShoulder[1] + Math.sin(pose.leftArm) * 43, 7, 0, Math.PI * 2);
    ctx.arc(rightShoulder[0] + Math.cos(pose.rightArm) * 43, rightShoulder[1] + Math.sin(pose.rightArm) * 43, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCharacterHead(fighter, pose) {
    const y = -132 + pose.crouch + pose.airborne;
    ctx.save();
    ctx.translate(0, y);
    ctx.rotate(pose.headTilt);
    ctx.fillStyle = "#d8a783";
    ctx.beginPath();
    ctx.ellipse(0, 0, 18, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ed8eab";
    const spikes = [
      [-17, -14, -30, -24, -13, -25],
      [-11, -18, -13, -34, -4, -26],
      [-2, -20, 2, -38, 6, -24],
      [5, -19, 17, -33, 14, -17],
      [13, -14, 28, -22, 17, -8],
      [-15, -8, -27, -10, -15, 0],
    ];
    for (const p of spikes) {
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(p[2], p[3]);
      ctx.lineTo(p[4], p[5]);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "#bd5d80";
    ctx.fillRect(-15, -12, 29, 8);
    ctx.fillStyle = "#293141";
    ctx.fillRect(-2, -5, 14, 3);
    ctx.fillStyle = "#f1d2b5";
    ctx.fillRect(5, 7, 8, 2);
    ctx.restore();
  }

  function drawBlueImpact(x, y) {
    ctx.globalAlpha = 0.86;
    ctx.strokeStyle = "#72dcff";
    ctx.lineWidth = 4;
    for (let i = 0; i < 3; i++) {
      const angle = time / 70 + i * Math.PI * 2 / 3;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(angle) * 14, y + Math.sin(angle) * 12);
      ctx.lineTo(x + Math.cos(angle) * (31 + i * 4), y + Math.sin(angle) * (25 + i * 4));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawBlackFlashEffect(pose) {
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = "#62d5ff";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(43, -94 + pose.airborne, 22 + Math.sin(time / 20) * 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.fillRect(39, -98 + pose.airborne, 8, 8);
    ctx.globalAlpha = 1;
  }

  function drawHealthBar(x, y, w, h, fighter, label, reverse = false) {
    roundRect(x, y, w, h, 5, "#101622dd", "#d9e3f055");
    const amount = Math.max(0, fighter.health / fighter.maxHealth);
    const fillWidth = (w - 6) * amount;
    ctx.fillStyle = fighter.health > 30 ? "#d44856" : "#f07c43";
    if (reverse) ctx.fillRect(x + w - 3 - fillWidth, y + 3, fillWidth, h - 6);
    else ctx.fillRect(x + 3, y + 3, fillWidth, h - 6);
    text(label, x, y - 13, 14, "#dce6f6");
    text(`${Math.max(0, Math.ceil(fighter.health))}`, reverse ? x : x + w, y + h + 13, 14, "#e9edf6", reverse ? "left" : "right");
  }

  function drawMeter(x, y, w, label, value, max, color, right = false) {
    text(label, right ? x + w : x, y - 12, 13, "#ced8e7", right ? "right" : "left");
    roundRect(x, y, w, 9, 4, "#111722dd", "#ffffff3b");
    ctx.fillStyle = color;
    const amount = Math.max(0, Math.min(1, value / max));
    ctx.fillRect(right ? x + w * (1 - amount) : x, y, w * amount, 9);
  }

  function drawHud() {
    roundRect(22, 20, 438, 129, 10, "#101723dd", "#a9bed044");
    roundRect(820, 20, 438, 93, 10, "#101723dd", "#a9bed044");
    text("EARLY YUJI", 42, 42, 14, "#ffb8cb", "left", 800);
    text("TRAINING DUMMY", 1236, 42, 14, "#c2ccd9", "right", 800);
    drawHealthBar(42, 57, 392, 19, player, "HEALTH");
    drawHealthBar(846, 57, 392, 19, dummy, "HEALTH", true);
    drawMeter(42, 99, 155, "CURSED ENERGY", player.cursedEnergy, 3, "#58c9ff");
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < player.cursedEnergy ? "#54cfff" : "#3c4958";
      ctx.fillRect(205 + i * 15, 98, 11, 11);
    }
    drawMeter(260, 99, 170, "FOCUS", player.focus, 100, "#92d9ff");
    drawMeter(42, 130, 176, "BREAK", player.breakMeter, 50, "#e59d4e");
    drawMeter(260, 130, 170, "POSITIVE ENERGY", player.positiveEnergy, 50, "#83f1c2");
    text(player.zoneActive ? "ZONE ACTIVE" : "ZONE —", 846, 94, 13, player.zoneActive ? "#7edcff" : "#abb5c4");
    text(`BLACK FLASH ${player.blackFlashes}/4`, 1238, 94, 13, "#d2eaff", "right");
    text(`AREA ${state.area + 1}  /  ${sceneNames[state.area]}`, 640, 27, 15, "#fff", "center", 700);
    if (player.positiveEnergy >= 50) {
      roundRect(1023, 126, 223, 28, 6, "#133b35", "#80e3bb");
      text("RCT READY · H", 1134, 140, 14, "#a5f8d3", "center", 800);
    }
    text("M1 COMBO", 639, 67, 12, "#dce6f5", "center");
    text(`${player.combo}`, 639, 88, 22, "#fff", "center", 900);
    if (player.zoneActive && player.qte === null && player.blackFlashes === 0) {
      text("PRESS M1 WHEN THE RINGS MEET", 640, 174, 16, "#d9efff", "center", 800);
    }
    if (notice && time < noticeUntil) {
      roundRect(430, 188, 420, 42, 8, "#101722e8", "#93bed4aa");
      text(notice, 640, 209, 16, "#f1f5fb", "center", 700);
    }
  }

  function drawQte() {
    if (!player.qte) return;
    const qte = player.qte;
    const progress = Math.max(0, Math.min(1, 1 - (qte.endsAt - time) / qte.duration));
    const radius = 70 * (1 - progress);
    ctx.fillStyle = "#07101bb8";
    ctx.fillRect(0, 0, W, H);
    text("BLACK FLASH · TIMING", 640, 235, 21, "#eff7ff", "center", 900);
    ctx.beginPath();
    ctx.arc(640, 366, 61, 0, Math.PI * 2);
    ctx.fillStyle = "#05080d";
    ctx.fill();
    ctx.strokeStyle = "#e44c5a";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(640, 366, Math.max(2, radius), 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#e8edf7";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(640, 366, 10, 0, Math.PI * 2);
    ctx.stroke();
    text("Press M1 as the red ring reaches the black center", 640, 462, 16, "#d0deec", "center");
  }

  function drawTouchControls() {
    const controlsList = [
      ["←", "left", 44, 582, 58],
      ["→", "right", 110, 582, 58],
      ["JUMP", "jump", 176, 582, 74],
      ["CROUCH", "crouch", 258, 582, 76],
      ["ZONE", "zone", 176, 642, 74],
      ["RCT", "rct", 258, 642, 76],
      ["M1", "attack", 1066, 588, 66],
      ["S1", "skill1", 1138, 588, 48],
      ["S2", "skill2", 1192, 588, 48],
      ["S3", "skill3", 1138, 642, 48],
      ["BLOCK", "block", 1066, 642, 66],
      ["DASH", "dash", 1192, 642, 48],
    ];
    for (const [label, action, x, y, w] of controlsList) {
      const disabled = action === "skill1" && player.cursedEnergy < 1 ||
        action === "skill2" && player.cursedEnergy < 2 ||
        action === "skill3" && player.cursedEnergy < 3;
      const held = input.touchHeld.has(action);
      roundRect(x, y, w, 43, 8, disabled ? "#222a35b8" : held ? "#34607ebd" : "#111a27cc", "#a6c8df99");
      text(label, x + w / 2, y + 22, label.length > 4 ? 11 : 15, disabled ? "#8291a2" : "#f3f8ff", "center", 800);
    }
  }

  function drawTitle() {
    drawBackground();
    ctx.fillStyle = "#090e18a8";
    ctx.fillRect(0, 0, W, H);
    text("JUJUTSU", 640, 147, 30, "#f4f7ff", "center", 800);
    text("BATTLEGROUNDS", 640, 194, 58, "#ffffff", "center", 900);
    text("EARLY YUJI · VERSION 1", 640, 238, 17, "#ffb2c8", "center", 800);
    drawFighter({ ...player, x: 470, y: 565, action: "idle", actionTime: 0, actionDuration: 1, facing: 1, isDummy: false });
    drawFighter({ ...dummy, x: 810, y: 565, action: "idle", actionTime: 0, actionDuration: 1, facing: -1, isDummy: true });
    addButton("TRAINING", 510, 355, 260, 53, "play");
    addButton("HOW TO PLAY", 510, 420, 260, 48, "how");
    addButton("SETTINGS", 510, 480, 260, 48, "settings");
    text("A pixel-art inspired 2D combat prototype", 640, 651, 14, "#c1cada", "center");
  }

  function drawCharacterSelect() {
    drawBackground();
    ctx.fillStyle = "#090e18c9";
    ctx.fillRect(0, 0, W, H);
    text("CHARACTER SELECT", 640, 99, 35, "#f6f7fb", "center", 900);
    roundRect(445, 150, 390, 385, 14, "#172234e8", "#8faac7");
    drawFighter({ ...player, x: 640, y: 438, action: "idle", actionTime: 0, actionDuration: 1, facing: 1 });
    text("EARLY YUJI ITADORI", 640, 475, 23, "#ffb9cc", "center", 900);
    text("Close-range fighter · M1 combos · Blue cursed energy", 640, 507, 14, "#d2dbe9", "center");
    addButton("SELECT", 530, 565, 220, 48, "start");
    addButton("BACK", 36, 30, 120, 42, "title");
  }

  function drawHowTo() {
    drawMenuBackdrop("HOW TO PLAY");
    const left = 152;
    const lines = [
      ["MOVE", "A / D or ← / →"],
      ["JUMP / CROUCH", "W / S"],
      ["M1 COMBO", "J · four standing hits, three crouching hits"],
      ["AERIAL COMBO", "Jump + J · four attacks; uppercut follow-up is separate"],
      ["SKILLS", "K: Triple Impact  ·  L: Tiger Pounce  ·  U: Divergent Fist"],
      ["DEFENSE", "Hold I to block · Test Hit button checks defensive timing"],
      ["ZONE / RCT", "E activates Zone at 100 Focus · H when RCT READY"],
      ["DASH / AREA", "Shift to dash · walk through an edge to change area"],
      ["GAMEPAD", "Standard mapping indices: 0 M1 · 1 jump · 2/3/6 skills · 4 block · 5 dash · 7 Zone"],
    ];
    lines.forEach(([heading, description], index) => {
      const y = 170 + index * 42;
      text(heading, left, y, 14, "#90d8fa", "left", 900);
      text(description, 335, y, 15, "#e5eaf2", "left", 500);
    });
    text("Black Flash: once The Zone starts, press M1 inside the timing window.", 640, 572, 14, "#d9e9f8", "center");
    addButton("BACK", 36, 30, 120, 42, "title");
  }

  function drawSettings() {
    drawMenuBackdrop("SETTINGS");
    addButton(settingsPage === 0 ? "GAMEPAD" : "KEYBOARD", 965, 126, 160, 38, "settings-page", { size: 13 });
    if (settingsPage === 0) {
      text("KEYBOARD BINDINGS", 270, 147, 17, "#91d9f9", "left", 800);
      text("Click a binding, then press a key. Esc cancels.", 270, 174, 13, "#c1cad8");
      const actions = Object.keys(controlDefaults);
      const leftCol = actions.slice(0, 7);
      const rightCol = actions.slice(7);
      leftCol.forEach((action, index) => drawBinding(action, 270, 222 + index * 42));
      rightCol.forEach((action, index) => drawBinding(action, 680, 222 + index * 42));
    } else {
      text("GAMEPAD BUTTON INDICES", 270, 147, 17, "#91d9f9", "left", 800);
      text("Change button numbers to match your controller. Axis movement is automatic.", 270, 174, 13, "#c1cad8");
      const entries = [
        ["M1", "attack"], ["Jump", "jump"], ["Skill 1", "skill1"], ["Skill 2", "skill2"],
        ["Block", "block"], ["Dash", "dash"], ["Skill 3", "skill3"], ["Zone", "zone"],
      ];
      entries.forEach(([label, action], index) => {
        const x = index < 4 ? 270 : 680;
        const y = 228 + (index % 4) * 55;
        text(label, x, y + 16, 15, "#e5ebf5", "left", 700);
        addButton("−", x + 150, y, 42, 34, `pad-down:${action}`, { size: 22 });
        roundRect(x + 198, y, 54, 34, 8, "#111a27", "#60728b");
        text(String(gamepadButtons[action]), x + 225, y + 17, 14, "#f4f6fc", "center", 700);
        addButton("+", x + 258, y, 42, 34, `pad-up:${action}`, { size: 22 });
      });
    }
    text(`Tiger Pounce damage: ${config.tigerPounceDamage ?? "UNSET"}`, 270, 533, 14, "#ebeff6");
    addButton("−", 500, 515, 42, 36, "tiger-down", { size: 23 });
    addButton("+", 548, 515, 42, 36, "tiger-up", { size: 23 });
    text(`RCT heal amount: ${config.rctHealAmount ?? "UNSET"}`, 680, 533, 14, "#ebeff6");
    addButton("−", 937, 515, 42, 36, "rct-down", { size: 23 });
    addButton("+", 985, 515, 42, 36, "rct-up", { size: 23 });
    text(`RCT activation: ${config.rctActivationMode ?? "UNSET"}`, 680, 576, 14, "#ebeff6");
    addButton("CONFIGURE", 937, 558, 110, 34, "rct-mode", { size: 12 });
    text("Values and activation start unset; configure them here.", 640, 607, 13, "#aebacb", "center");
    addButton("RESET KEYS", 270, 615, 155, 40, "reset-keys");
    addButton("BACK", 36, 30, 120, 42, "title");
  }

  function drawBinding(action, x, y) {
    const label = action.replace(/([A-Z])/g, " $1").toUpperCase();
    text(label, x, y + 17, 13, "#d9e2ef", "left", 700);
    const waiting = input.remapAction === action;
    addButton(waiting ? "PRESS KEY…" : controls[action].toUpperCase(), x + 157, y, 102, 34, `bind:${action}`, { size: 13, hovered: waiting });
  }

  function drawMenuBackdrop(title) {
    drawBackground();
    ctx.fillStyle = "#090e18d9";
    ctx.fillRect(0, 0, W, H);
    text(title, 640, 92, 33, "#f4f7ff", "center", 900);
  }

  function drawGame() {
    drawBackground();
    ctx.save();
    if (cameraShake > 0) {
      ctx.translate((Math.random() - 0.5) * cameraShake, (Math.random() - 0.5) * cameraShake);
    }
    drawFighter(player);
    drawFighter(dummy);
    ctx.restore();
    drawImpactFrame();
    drawHud();
    drawTouchControls();
    drawQte();
    addButton("TEST HIT", 545, 665, 100, 34, "test-hit", { size: 13 });
    addButton("RESET", 653, 665, 80, 34, "reset", { size: 13 });
    addButton("MENU", 22, 665, 78, 34, "title", { size: 13 });
    if (state.paused) {
      ctx.fillStyle = "#070b12c9";
      ctx.fillRect(0, 0, W, H);
      text("PAUSED", 640, 295, 44, "#fff", "center", 900);
      addButton("RESUME", 530, 350, 220, 48, "resume");
      addButton("BACK TO MENU", 530, 410, 220, 48, "title");
    }
  }

  const state = {
    area: 0,
    stageDamage: 0,
    transitionFlash: 0,
    paused: false,
    slowMotion: 1,
    hitstop: 0,
    impactFrame: null,
    lastM1At: 0,
    lastDamagedByPlayer: 0,
  };

  function render() {
    buttons.length = 0;
    if (view === "title") drawTitle();
    else if (view === "select") drawCharacterSelect();
    else if (view === "how") drawHowTo();
    else if (view === "settings") drawSettings();
    else drawGame();
  }

  function beginTraining() {
    resetTraining();
    view = "game";
    state.paused = false;
    canvas.focus();
  }

  function resetTraining() {
    Object.assign(player, makeFighter(330, false));
    Object.assign(dummy, makeFighter(850, true));
    state.area = 0;
    state.stageDamage = 0;
    state.transitionFlash = 0;
    state.slowMotion = 1;
    state.hitstop = 0;
    state.impactFrame = null;
    particles = [];
    setNotice("Training ready");
  }

  function handleButton(action) {
    if (action.startsWith("bind:")) {
      input.remapAction = action.slice(5);
      setNotice("Press a key to assign this control");
      return;
    }
    if (action === "play") {
      view = "select";
      menuFocusIndex = 0;
    }
    else if (action === "start") beginTraining();
    else if (action === "title") {
      view = "title";
      state.paused = false;
      input.remapAction = null;
      menuFocusIndex = 0;
    } else if (action === "how") {
      view = "how";
      menuFocusIndex = 0;
    }
    else if (action === "settings") {
      settingsPage = 0;
      view = "settings";
      menuFocusIndex = 0;
    } else if (action === "settings-page") {
      settingsPage = settingsPage === 0 ? 1 : 0;
      menuFocusIndex = 0;
    }
    else if (action === "resume") state.paused = false;
    else if (action === "test-hit") testHit();
    else if (action === "reset") resetTraining();
    else if (action === "reset-keys") Object.assign(controls, controlDefaults);
    else if (action === "tiger-down") configureTiger(-1);
    else if (action === "tiger-up") configureTiger(1);
    else if (action === "rct-down") configureRct(-1);
    else if (action === "rct-up") configureRct(1);
    else if (action === "rct-mode") config.rctActivationMode = config.rctActivationMode === null ? "manual" : null;
    else if (action.startsWith("pad-up:")) adjustGamepad(action.slice(7), 1);
    else if (action.startsWith("pad-down:")) adjustGamepad(action.slice(9), -1);
  }

  function adjustGamepad(action, delta) {
    gamepadButtons[action] = Math.max(0, Math.min(15, gamepadButtons[action] + delta));
  }

  function configureTiger(delta) {
    config.tigerPounceDamage = Math.max(0, (config.tigerPounceDamage ?? 0) + delta);
  }

  function configureRct(delta) {
    config.rctHealAmount = Math.max(0, (config.rctHealAmount ?? 0) + delta);
  }

  function pointFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * W / rect.width,
      y: (event.clientY - rect.top) * H / rect.height,
    };
  }

  function activateButtonAt(x, y) {
    const button = [...buttons].reverse().find((item) =>
      x >= item.x && x <= item.x + item.w && y >= item.y && y <= item.y + item.h,
    );
    if (button && !button.disabled) {
      menuFocusIndex = buttons.indexOf(button);
      handleButton(button.action);
    }
  }

  function touchActionAt(x, y) {
    const regions = [
      { x: 44, y: 582, w: 58, h: 43, action: "left" },
      { x: 110, y: 582, w: 58, h: 43, action: "right" },
      { x: 176, y: 582, w: 74, h: 43, action: "jump" },
      { x: 258, y: 582, w: 76, h: 43, action: "crouch" },
      { x: 176, y: 642, w: 74, h: 43, action: "zone" },
      { x: 258, y: 642, w: 76, h: 43, action: "rct" },
      { x: 1066, y: 588, w: 66, h: 43, action: "attack" },
      { x: 1138, y: 588, w: 48, h: 43, action: "skill1" },
      { x: 1192, y: 588, w: 48, h: 43, action: "skill2" },
      { x: 1138, y: 642, w: 48, h: 43, action: "skill3" },
      { x: 1066, y: 642, w: 66, h: 43, action: "block" },
      { x: 1192, y: 642, w: 48, h: 43, action: "dash" },
    ];
    return regions.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)?.action || null;
  }

  canvas.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    const point = pointFromEvent(event);
    if (view === "game" && !state.paused) {
      const touchAction = touchActionAt(point.x, point.y);
      if (touchAction) {
        touchPointers.set(event.pointerId, touchAction);
        input.touchHeld.add(touchAction);
        input.pressed.add(touchAction);
        return;
      }
    }
    activateButtonAt(point.x, point.y);
    if (view === "game" && player.qte && point.y > 270 && point.y < 460) input.pressed.add("attack");
  });
  canvas.addEventListener("pointerup", (event) => {
    const action = touchPointers.get(event.pointerId);
    touchPointers.delete(event.pointerId);
    if (action && ![...touchPointers.values()].includes(action)) input.touchHeld.delete(action);
  });
  canvas.addEventListener("pointercancel", (event) => {
    const action = touchPointers.get(event.pointerId);
    touchPointers.delete(event.pointerId);
    if (action && ![...touchPointers.values()].includes(action)) input.touchHeld.delete(action);
  });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  function pollGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = Array.from(pads).find(Boolean);
    const current = new Set();
    if (pad) {
      if (pad.axes[0] < -0.3) current.add("left");
      if (pad.axes[0] > 0.3) current.add("right");
      if (pad.axes[1] < -0.55 || pad.buttons[gamepadButtons.jump]?.pressed) current.add("jump");
      if (pad.axes[1] > 0.55 || pad.buttons[13]?.pressed) current.add("crouch");
      for (const [action, index] of Object.entries(gamepadButtons)) {
        if (pad.buttons[index]?.pressed) current.add(action);
      }
      if (pad.buttons[9]?.pressed) current.add("pause");
      if (view !== "game") {
        if (pad.buttons[12]?.pressed) current.add("menuUp");
        if (pad.buttons[13]?.pressed) current.add("menuDown");
        if (pad.buttons[0]?.pressed) current.add("menuSelect");
        if (pad.buttons[1]?.pressed) current.add("menuBack");
      }
    }
    for (const action of current) if (!gamepadPrevious.has(action)) input.pressed.add(action);
    gamepadHeld.clear();
    for (const action of current) gamepadHeld.add(action);
    gamepadPrevious = current;
  }

  function startAttack(kind, options = {}) {
    if (player.hitstun > 0 || player.knockdown > 0 || player.actionTime < player.actionDuration * 0.68 && player.actionDuration > 0) return false;
    player.crouching = isHeld("crouch");
    player.actionHit = false;
    player.actionHitIndex = 0;
    player.skillVariant = options.variant || "";
    player.actionTime = 0;
    player.actionDuration = options.duration || 400;
    player.action = kind;
    if (kind === "m1") {
      if (!player.grounded) {
        startAerialM1();
        return true;
      }
      if (player.crouching) {
        player.action = player.combo >= 3 ? "uppercut" : `crouch-${player.combo % 3}`;
        if (player.combo >= 3) {
          player.actionDuration = 670;
          player.combo = 0;
          player.uppercutFollowup = true;
          player.vy = -530;
          player.grounded = false;
        } else player.actionDuration = 430;
      } else {
        player.action = `jab-${player.combo % 4}`;
        player.actionDuration = 390;
      }
      player.actionHitIndex = player.combo;
      player.combo = player.crouching ? player.combo + 1 : (player.combo + 1) % 4;
      player.comboTimer = 920;
      state.lastM1At = time;
      if (player.zoneActive) handleZoneM1();
    } else if (kind === "triple-impact") {
      player.actionDuration = 950;
      player.actionHitIndex = -1;
    } else if (kind === "pounce" || kind === "pounce-crouch" || kind === "pounce-air") {
      player.actionDuration = kind === "pounce-air" ? 600 : 760;
    } else if (kind.startsWith("divergent")) {
      player.actionDuration = 740;
      player.actionHitIndex = -1;
    }
    return true;
  }

  function startAerialM1() {
    const useFinisher = player.uppercutFollowup && player.aerialCombo >= 4;
    player.action = useFinisher ? "aerial-finisher" : "aerial";
    player.actionDuration = useFinisher ? 850 : 500;
    player.actionTime = 0;
    player.actionHit = false;
    player.actionHitIndex = useFinisher ? 3 : player.aerialCombo;
    if (useFinisher) {
      player.aerialCombo = 0;
      player.uppercutFollowup = false;
    } else {
      player.aerialCombo += 1;
      if (player.aerialCombo >= 4 && !player.uppercutFollowup) player.aerialCombo = 0;
    }
    if (player.zoneActive) handleZoneM1();
  }

  function handleZoneM1() {
    if (player.blackFlashes >= 4) {
      player.zoneActive = false;
      player.focus = Math.max(0, player.focus);
      setNotice("Zone ended · four Black Flashes landed");
      return;
    }
    if (!player.firstBlackFlash) {
      player.qte = { startedAt: time, duration: 950, endsAt: time + 950 };
      state.slowMotion = 0.28;
      setNotice("Time slows · press M1 at the right moment", 1100);
    } else {
      activateBlackFlash();
    }
  }

  function activateBlackFlash() {
    player.qte = null;
    state.slowMotion = 1;
    player.firstBlackFlash = true;
    player.blackFlashes += 1;
    player.focus = Math.max(0, player.focus - 10);
    player.action = "blackflash";
    player.actionDuration = 420;
    player.actionTime = 0;
    player.actionHit = false;
    setNotice(`BLACK FLASH! ${player.blackFlashes}/4`, 1200);
    cameraShake = 8;
  }

  function attemptSkill(skill) {
    const costs = { skill1: 1, skill2: 2, skill3: 3 };
    const cost = costs[skill];
    if (player.cursedEnergy < cost) {
      setNotice(`Need ${cost} Cursed Energy bar${cost === 1 ? "" : "s"}`);
      return;
    }
    if (player.hitstun > 0 || player.actionTime < player.actionDuration * 0.68) return;
    player.cursedEnergy -= cost;
    player.crouching = isHeld("crouch");
    if (skill === "skill1") startAttack("triple-impact");
    if (skill === "skill2") {
      if (!player.grounded) startAttack("pounce-air", { variant: "aerial" });
      else if (player.crouching) startAttack("pounce-crouch", { variant: "crouching" });
      else startAttack("pounce", { variant: "normal" });
    }
    if (skill === "skill3") {
      const variant = !player.grounded ? "aerial" : player.crouching ? "crouching" : player.vx < -0.5 ? "back-step" : "normal";
      startAttack(variant === "back-step" ? "divergent-backstep" : "divergent", { variant });
    }
    setNotice(skill === "skill1" ? "TRIPLE IMPACT" : skill === "skill2" ? `TIGER POUNCE · ${player.skillVariant || "variant"}` : "DIVERGENT FIST");
  }

  function processInput() {
    pollGamepad();
    if (view !== "game") {
      if (consumePress("menuUp")) menuFocusIndex = Math.max(0, menuFocusIndex - 1);
      if (consumePress("menuDown")) menuFocusIndex = Math.min(buttons.length - 1, menuFocusIndex + 1);
      if (consumePress("menuSelect") && buttons[menuFocusIndex]) handleButton(buttons[menuFocusIndex].action);
      if (consumePress("menuBack")) handleButton("title");
    } else {
      if (consumePress("pause")) state.paused = !state.paused;
      if (state.paused) return;
      if (consumePress("test-hit")) testHit();
      if (consumePress("reset")) resetTraining();
      if (consumePress("attack")) {
        if (player.qte) {
          const progress = (time - player.qte.startedAt) / player.qte.duration;
          if (progress >= 0.42 && progress <= 0.62) activateBlackFlash();
          else {
            player.qte = null;
            player.zoneActive = false;
            state.slowMotion = 1;
            setNotice("Timing missed · The Zone ended");
          }
        } else startAttack("m1");
      }
      if (consumePress("skill1")) attemptSkill("skill1");
      if (consumePress("skill2")) attemptSkill("skill2");
      if (consumePress("skill3")) attemptSkill("skill3");
      if (consumePress("jump") && player.grounded && player.knockdown <= 0) {
        player.vy = -640;
        player.grounded = false;
        player.action = "jump";
        player.actionTime = 0;
        player.actionDuration = 260;
      }
      if (consumePress("zone") && player.focus >= 100 && !player.zoneActive) {
        player.focus = 100;
        player.zoneActive = true;
        player.zoneEndsAt = config.zoneDurationMs ? time + config.zoneDurationMs : null;
        player.firstBlackFlash = false;
        player.blackFlashes = 0;
        setNotice("THE ZONE");
      }
      if (consumePress("rct")) activateRct();
      player.crouching = isHeld("crouch") && player.grounded;
      player.blocking = isHeld("block") && player.hitstun <= 0 && player.knockdown <= 0;
      if (player.blocking && !player.wasBlocking) player.perfectBlockAt = time;
      player.wasBlocking = player.blocking;
      if (player.hitstun <= 0 && player.knockdown <= 0 && !player.blocking) {
        const direction = (isHeld("right") ? 1 : 0) - (isHeld("left") ? 1 : 0);
        if (direction) {
          player.vx = direction * (isHeld("dash") ? 530 : player.crouching ? 150 : 260);
          player.facing = direction;
          const desiredAction = isHeld("dash") ? "dash" : "walk";
          if (player.grounded && player.action !== desiredAction) {
            player.action = desiredAction;
            player.actionTime = 0;
            player.actionDuration = 0;
          }
        } else if (player.grounded && (player.action === "walk" || player.action === "dash")) {
          player.action = "idle";
          player.actionTime = 0;
          player.actionDuration = 0;
          player.vx *= 0.76;
          if (Math.abs(player.vx) < 6) player.vx = 0;
        } else if (player.grounded && player.actionTime >= player.actionDuration * 0.68) {
          player.vx *= 0.76;
          if (Math.abs(player.vx) < 6) player.vx = 0;
          if (player.action !== "idle" && player.actionTime >= player.actionDuration) {
            player.action = "idle";
            player.actionTime = 0;
            player.actionDuration = 0;
          }
        }
      }
    }
    input.pressed.clear();
  }

  function activateRct() {
    if (player.positiveEnergy < 50) {
      setNotice("Need 50 Positive Energy for RCT");
      return;
    }
    if (config.rctHealAmount === null) {
      setNotice("RCT READY · set heal amount in Settings");
      return;
    }
    if (config.rctActivationMode === null) {
      setNotice("RCT READY · configure activation in Settings");
      return;
    }
    player.health = Math.min(player.maxHealth, player.health + config.rctHealAmount);
    player.positiveEnergy -= 50;
    setNotice(`RCT · restored ${config.rctHealAmount} health`);
  }

  function update(dt) {
    time += dt;
    processInput();
    if (view !== "game") return;
    if (state.paused) return;
    const inHitstop = state.hitstop > 0;
    state.hitstop = Math.max(0, state.hitstop - dt);
    const scaledDt = inHitstop ? 0 : dt * state.slowMotion;
    if (state.slowMotion < 1) state.slowMotion = Math.min(1, state.slowMotion + dt / 350);
    state.transitionFlash = Math.max(0, state.transitionFlash - dt);
    cameraShake = Math.max(0, cameraShake - dt * 0.035);
    if (player.qte && time >= player.qte.endsAt) {
      player.qte = null;
      player.zoneActive = false;
      state.slowMotion = 1;
      setNotice("Timing missed · The Zone ended");
    }
    if (player.zoneActive && player.zoneEndsAt && time >= player.zoneEndsAt) {
      player.zoneActive = false;
      setNotice("The Zone ended");
    }
    updateFighter(player, scaledDt, true);
    updateFighter(dummy, scaledDt, false);
    updateParticles(scaledDt);
    updateStageTransitions();
  }

  function updateFighter(fighter, dt, isPlayer) {
    const seconds = dt / 1000;
    fighter.actionTime += dt;
    fighter.hitstun = Math.max(0, fighter.hitstun - dt);
    const wasKnockedDown = fighter.knockdown > 0;
    fighter.knockdown = Math.max(0, fighter.knockdown - dt);
    if (wasKnockedDown && fighter.knockdown === 0) {
      fighter.action = "recovery";
      fighter.actionTime = 0;
      fighter.actionDuration = 360;
      fighter.vx *= 0.25;
    }
    fighter.invulnerable = Math.max(0, fighter.invulnerable - dt);
    fighter.comboTimer = Math.max(0, fighter.comboTimer - dt);
    if (fighter.comboTimer === 0 && isPlayer && !fighter.crouching) fighter.combo = 0;
    if (fighter.dashTime > 0) fighter.dashTime -= dt;
    if (!fighter.grounded) {
      fighter.vy += 1480 * seconds;
      fighter.y += fighter.vy * seconds;
      if (fighter.y >= FLOOR) {
        fighter.y = FLOOR;
        fighter.vy = 0;
        fighter.grounded = true;
        fighter.action = "land";
        fighter.actionTime = 0;
        fighter.actionDuration = 220;
        fighter.aerialCombo = 0;
      }
    }
    fighter.x += fighter.vx * seconds;
    fighter.x = Math.max(25, Math.min(W - 25, fighter.x));
    if (fighter.grounded && Math.abs(fighter.vx) > 10 && fighter.action === "walk") fighter.vx *= 0.88;
    if (!fighter.isDummy && fighter.action.startsWith("pounce") && fighter.actionTime < fighter.actionDuration * 0.62) {
      fighter.vx = fighter.facing * (fighter.action === "pounce-air" ? 500 : 370);
    }
    if (fighter.isDummy) {
      fighter.vx *= 0.84;
      fighter.facing = fighter.x > player.x ? -1 : 1;
    }
    if (fighter.actionTime >= fighter.actionDuration && fighter.actionDuration > 0 && fighter.hitstun <= 0 && fighter.knockdown <= 0) {
      fighter.action = fighter.grounded ? "idle" : "fall";
      fighter.actionTime = 0;
      fighter.actionDuration = 0;
      fighter.crouching = false;
      if (isPlayer && fighter.action === "idle" && fighter.uppercutFollowup && fighter.grounded) fighter.uppercutFollowup = false;
    }
    if (isPlayer) updateAttackHit(fighter);
  }

  function attackWindow(action, t) {
    if (action.startsWith("jab-") || action.startsWith("crouch-")) return t >= 0.3 && t <= 0.58;
    if (action === "uppercut") return t >= 0.32 && t <= 0.67;
    if (action === "aerial") return t >= 0.28 && t <= 0.64;
    if (action === "aerial-finisher") return t >= 0.38 && t <= 0.75;
    if (action === "triple-impact") return t >= 0.15 && t <= 0.86;
    if (action.startsWith("pounce")) return t >= 0.46 && t <= 0.74;
    if (action.startsWith("divergent")) return t >= 0.36 && t <= 0.82;
    if (action === "blackflash") return t >= 0.25 && t <= 0.8;
    return false;
  }

  function updateAttackHit(attacker) {
    const action = attacker.action;
    if (!(action.startsWith("jab-") || action.startsWith("crouch-") || action === "uppercut" || action === "aerial" || action === "aerial-finisher" || action === "triple-impact" || action.startsWith("pounce") || action.startsWith("divergent") || action === "blackflash")) return;
    const t = attacker.actionTime / attacker.actionDuration;
    if (!attackWindow(action, t)) return;
    if (action === "triple-impact") {
      const strikeIndex = Math.min(2, Math.floor(t * 3.4));
      if (strikeIndex !== attacker.actionHitIndex) {
        attacker.actionHitIndex = strikeIndex;
        if (inRange(attacker, dummy, 116)) dealDamage(dummy, 3, attacker, { knockback: 100, impact: "normal" });
      }
      return;
    }
    if (action.startsWith("divergent")) {
      const strikeIndex = t < 0.6 ? 0 : 1;
      if (strikeIndex !== attacker.actionHitIndex) {
        attacker.actionHitIndex = strikeIndex;
        if (inRange(attacker, dummy, 140)) {
          const damage = 2;
          dealDamage(dummy, damage, attacker, {
            knockback: strikeIndex === 1 ? 410 : 70,
            knockdown: strikeIndex === 1,
            impact: strikeIndex === 1 ? "blue" : "normal",
          });
          if (strikeIndex === 1) spawnImpact(dummy.x - attacker.facing * 26, dummy.y - 85, "#56c9ff");
        }
      }
      return;
    }
    if (attacker.actionHit) return;
    if (inRange(attacker, dummy, action === "pounce-air" ? 100 : action === "aerial-finisher" ? 140 : 112)) {
      attacker.actionHit = true;
      if (action.startsWith("jab-")) {
        const index = Number(action.slice(4));
        const damage = index === 0 || index === 1 ? 2 : 3;
        const launch = index === 3;
        dealDamage(dummy, damage, attacker, { knockback: launch ? 420 : 125, launch, impact: launch ? "heavy" : "normal" });
      } else if (action.startsWith("crouch-")) {
        const index = Number(action.slice(7));
        dealDamage(dummy, index === 0 ? 3 : 2, attacker, {
          knockback: index === 2 ? 300 : 110,
          launch: index === 2,
          impact: index === 2 ? "heavy" : "normal",
        });
      } else if (action === "uppercut") {
        dealDamage(dummy, 3, attacker, { knockback: 250, launch: true, impact: "heavy" });
      } else if (action === "aerial") {
        const aerialDamage = [3, 2, 2, 3][attacker.actionHitIndex] ?? 3;
        dealDamage(dummy, aerialDamage, attacker, {
          knockback: attacker.actionHitIndex === 3 ? 340 : 90,
          knockdown: attacker.actionHitIndex === 3,
          impact: attacker.actionHitIndex === 3 ? "heavy" : "normal",
        });
      } else if (action === "aerial-finisher") {
        dealDamage(dummy, 5, attacker, { knockback: 420, launch: true, impact: "heavy" });
      } else if (action === "blackflash") {
        dealDamage(dummy, 6, attacker, { knockback: 420, launch: true, impact: "blackflash" });
      } else if (action.startsWith("pounce")) {
        if (config.tigerPounceDamage !== null) {
          dealDamage(dummy, config.tigerPounceDamage, attacker, { knockback: 320, knockdown: true, impact: "heavy" });
        } else setNotice("Tiger Pounce damage is unset · configure it in Settings");
      }
    }
  }

  function inRange(attacker, target, distance) {
    return attacker.facing * (target.x - attacker.x) > -15 &&
      Math.abs(target.x - attacker.x) <= distance &&
      Math.abs(target.y - attacker.y) < 155 &&
      target.invulnerable <= 0 &&
      target.knockdown <= 0;
  }

  function dealDamage(target, amount, attacker, options = {}) {
    if (target.blocking && target === player) {
      target.blockHitUntil = time + 160;
      triggerImpactFrame(target.x + attacker.facing * 10, target.y - 86, "block");
      const perfect = time - target.perfectBlockAt <= config.perfectBlockWindow;
      if (perfect) {
        target.breakMeter = Math.max(0, target.breakMeter - 10);
        target.positiveEnergy = Math.min(100, target.positiveEnergy + 5);
        setNotice("PERFECT BLOCK · Break −10 · Positive +5");
        spawnImpact(target.x, target.y - 85, "#a8ffe1");
      } else {
        target.breakMeter = Math.min(50, target.breakMeter + 10);
        setNotice(`BLOCKED · Break ${target.breakMeter}/50`);
        if (target.breakMeter >= 50) {
          target.blocking = false;
          target.hitstun = 900;
          target.action = "damage";
          setNotice("GUARD BREAK");
          cameraShake = 7;
        }
      }
      return;
    }
    target.health = Math.max(0, target.health - amount);
    target.action = options.launch ? "damage" : "damage";
    target.actionTime = 0;
    target.actionDuration = 300;
    target.hitstun = options.launch ? 650 : 330;
    target.invulnerable = 120;
    target.vx = attacker.facing * (options.knockback || 120);
    target.facing = -attacker.facing;
    if (options.launch) {
      target.vy = -470;
      target.grounded = false;
    }
    if (options.knockdown) {
      target.knockdown = 720;
      target.vx = attacker.facing * (options.knockback || 200);
    }
    cameraShake = Math.max(cameraShake, amount >= 5 ? 7 : 3);
    triggerImpactFrame(target.x - attacker.facing * 17, target.y - 84, options.impact || "normal");
    spawnImpact(target.x - attacker.facing * 18, target.y - 82, options.color || "#fff0d6");
    if (attacker === player) {
      attacker.damageRemainder += amount;
      while (attacker.damageRemainder >= 10) {
        attacker.damageRemainder -= 10;
        attacker.cursedEnergy = Math.min(3, attacker.cursedEnergy + 1);
      }
      attacker.focus = Math.min(100, attacker.focus + (attacker.zoneActive ? 0 : 20));
      if (attacker.zoneActive && attacker.firstBlackFlash) {
        // Focus is consumed by each Black Flash, not by ordinary hit damage.
      }
      state.lastDamagedByPlayer = time;
      state.stageDamage += amount >= 5 ? 1 : 0;
    }
    if (target.health <= 0) {
      target.health = 0;
      setNotice(target.isDummy ? "Dummy down · press RESET to restart" : "Training complete");
    }
  }

  function testHit() {
    if (view !== "game" || state.paused) return;
    if (player.invulnerable > 0) {
      setNotice("Wait for the previous test hit to recover");
      return;
    }
    const mockAttacker = { facing: -1 };
    dealDamage(player, 8, mockAttacker, { knockback: 180 });
    setNotice(player.blocking ? notice : "TEST HIT · hold Block to defend");
  }

  function transitionArea(direction) {
    state.area = (state.area + direction + 3) % 3;
    player.x = direction > 0 ? 130 : W - 130;
    dummy.x = direction > 0 ? W - 180 : 180;
    player.vx = 0;
    dummy.vx = 0;
    state.transitionFlash = 550;
    setNotice(`AREA ${state.area + 1} · ${sceneNames[state.area]}`);
  }

  function updateStageTransitions() {
    if (player.x <= 27) transitionArea(-1);
    else if (player.x >= W - 27) transitionArea(1);
    if (dummy.x <= 18) transitionArea(-1);
    else if (dummy.x >= W - 18) transitionArea(1);
  }

  function spawnImpact(x, y, color) {
    for (let i = 0; i < 9; i++) {
      const angle = Math.PI * 2 * i / 9;
      const speed = 80 + (i % 3) * 35;
      particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 3 + i % 3,
        color,
        life: 220 + i % 4 * 45,
        maxLife: 400,
      });
    }
  }

  function triggerImpactFrame(x, y, kind) {
    const duration = kind === "blackflash" ? 132 : kind === "heavy" ? 96 : kind === "blue" ? 88 : 66;
    state.impactFrame = { x, y, kind, startedAt: time, duration };
    state.hitstop = Math.max(state.hitstop, kind === "blackflash" ? 72 : kind === "heavy" ? 55 : 36);
  }

  function updateParticles(dt) {
    particles = particles.filter((particle) => particle.life > 0);
    for (const particle of particles) {
      particle.x += particle.vx * dt / 1000;
      particle.y += particle.vy * dt / 1000;
      particle.vy += 180 * dt / 1000;
      particle.life -= dt;
    }
  }

  function frame(now) {
    const dt = Math.min(45, now - lastTime);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
