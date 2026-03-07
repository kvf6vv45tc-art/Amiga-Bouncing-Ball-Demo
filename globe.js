const canvas = document.getElementById("globe");
const context = canvas.getContext("2d");
const zoomControl = document.getElementById("zoom");
const spinControl = document.getElementById("spin");
const movementControl = document.getElementById("movement");
const colorControl = document.getElementById("color");

const state = {
  width: 0,
  height: 0,
  dpr: Math.min(window.devicePixelRatio || 1, 2),
  radius: 0,
  baseRadius: 0,
  yaw: 0,
  pitch: -0.22,
  spinVelocity: 0.0032,
  dragVelocity: 0,
  zoom: 1,
  colorHue: 0,
  pointerDown: false,
  lastX: 0,
  lastY: 0,
  stars: [],
  globeX: 0,
  globeY: 0,
  velocityX: 2.6,
  velocityY: 2.1,
  movementSpeed: 3.3,
  textureCanvas: document.createElement("canvas"),
  textureContext: null,
  audioContext: null,
  audioReady: false,
};

state.textureContext = state.textureCanvas.getContext("2d");

function createStars() {
  const count = 180;
  return Array.from({ length: count }, () => ({
    x: Math.random(),
    y: Math.random(),
    size: Math.random() * 1.8 + 0.4,
    alpha: Math.random() * 0.7 + 0.15,
  }));
}

function resize() {
  state.width = window.innerWidth;
  state.height = window.innerHeight;
  canvas.width = Math.floor(state.width * state.dpr);
  canvas.height = Math.floor(state.height * state.dpr);
  canvas.style.width = `${state.width}px`;
  canvas.style.height = `${state.height}px`;
  context.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  state.baseRadius = Math.min(state.width, state.height) * 0.24;
  state.radius = state.baseRadius * state.zoom;
  if (state.globeX === 0 && state.globeY === 0) {
    state.globeX = state.width * 0.66;
    state.globeY = state.height * 0.54;
  } else {
    state.globeX = clamp(state.globeX, state.radius, state.width - state.radius);
    state.globeY = clamp(state.globeY, state.radius, state.height - state.radius);
  }
}

function rotatePoint(point, yaw, pitch) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);

  const x1 = point.x * cy - point.z * sy;
  const z1 = point.x * sy + point.z * cy;
  const y1 = point.y;

  const y2 = y1 * cp - z1 * sp;
  const z2 = y1 * sp + z1 * cp;

  return { x: x1, y: y2, z: z2, phi: point.phi };
}

function inverseRotatePoint(point, yaw, pitch) {
  const cp = Math.cos(-pitch);
  const sp = Math.sin(-pitch);
  const cy = Math.cos(-yaw);
  const sy = Math.sin(-yaw);

  const y1 = point.y * cp - point.z * sp;
  const z1 = point.y * sp + point.z * cp;
  const x1 = point.x;

  return {
    x: x1 * cy - z1 * sy,
    y: y1,
    z: x1 * sy + z1 * cy,
  };
}

function sampleChecker(worldPoint) {
  const longitude = Math.atan2(worldPoint.z, worldPoint.x);
  const latitude = Math.asin(worldPoint.y);
  const lonBand = Math.floor((longitude + Math.PI) / (Math.PI / 6));
  const latBand = Math.floor((latitude + Math.PI / 2) / (Math.PI / 8));
  const isRed = (lonBand + latBand) % 2 === 0;
  const hue = state.colorHue;
  const tinted = hslToRgb(hue, 72, 46);

  return isRed
    ? { red: tinted.red, green: tinted.green, blue: tinted.blue }
    : { red: 245, green: 245, blue: 245 };
}

function hslToRgb(hue, saturation, lightness) {
  const s = saturation / 100;
  const l = lightness / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hh = hue / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;

  if (hh >= 0 && hh < 1) {
    r = c;
    g = x;
  } else if (hh < 2) {
    r = x;
    g = c;
  } else if (hh < 3) {
    g = c;
    b = x;
  } else if (hh < 4) {
    g = x;
    b = c;
  } else if (hh < 5) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  const m = l - c / 2;
  return {
    red: Math.round((r + m) * 255),
    green: Math.round((g + m) * 255),
    blue: Math.round((b + m) * 255),
  };
}

function drawBackground() {
  const gradient = context.createLinearGradient(0, 0, 0, state.height);
  gradient.addColorStop(0, "#07111f");
  gradient.addColorStop(1, "#02050b");

  context.fillStyle = gradient;
  context.fillRect(0, 0, state.width, state.height);

  for (const star of state.stars) {
    context.fillStyle = `rgba(255, 255, 255, ${star.alpha})`;
    context.beginPath();
    context.arc(
      star.x * state.width,
      star.y * state.height,
      star.size,
      0,
      Math.PI * 2,
    );
    context.fill();
  }
}

function drawGlobe() {
  const centerX = state.globeX;
  const centerY = state.globeY;

  const atmosphere = context.createRadialGradient(
    centerX,
    centerY,
    state.radius * 0.8,
    centerX,
    centerY,
    state.radius * 1.45,
  );
  atmosphere.addColorStop(0, "rgba(224, 132, 83, 0.18)");
  atmosphere.addColorStop(0.55, "rgba(193, 99, 57, 0.1)");
  atmosphere.addColorStop(1, "rgba(193, 99, 57, 0)");

  context.fillStyle = atmosphere;
  context.beginPath();
  context.arc(centerX, centerY, state.radius * 1.45, 0, Math.PI * 2);
  context.fill();

  context.save();
  context.beginPath();
  context.arc(centerX, centerY, state.radius, 0, Math.PI * 2);
  context.clip();
  const diameter = Math.max(1, Math.floor(state.radius * 2));
  state.textureCanvas.width = diameter;
  state.textureCanvas.height = diameter;
  const imageData = state.textureContext.createImageData(diameter, diameter);
  const pixels = imageData.data;
  const light = { x: -0.65, y: -0.35, z: 0.68 };

  for (let py = 0; py < diameter; py += 1) {
    const ny = (py + 0.5 - state.radius) / state.radius;

    for (let px = 0; px < diameter; px += 1) {
      const nx = (px + 0.5 - state.radius) / state.radius;
      const radiusSquared = nx * nx + ny * ny;

      if (radiusSquared > 1) {
        continue;
      }

      const nz = Math.sqrt(1 - radiusSquared);
      const worldPoint = inverseRotatePoint({ x: nx, y: ny, z: nz }, state.yaw, state.pitch);
      const surface = sampleChecker(worldPoint);
      const diffuse = Math.max(
        0,
        nx * light.x + ny * light.y + nz * light.z,
      );
      const rim = Math.pow(1 - nz, 2.2);
      const ambient = 0.34;
      const highlight = Math.pow(diffuse, 6) * 0.18;
      const brightness = ambient + diffuse * 0.92 + highlight;

      const index = (py * diameter + px) * 4;
      pixels[index] = Math.max(0, Math.min(255, surface.red * brightness + rim * 28));
      pixels[index + 1] = Math.max(0, Math.min(255, surface.green * brightness + rim * 12));
      pixels[index + 2] = Math.max(0, Math.min(255, surface.blue * brightness + rim * 10));
      pixels[index + 3] = 255;
    }
  }

  state.textureContext.putImageData(imageData, 0, 0);
  context.drawImage(
    state.textureCanvas,
    Math.round(centerX - state.radius),
    Math.round(centerY - state.radius),
  );

  const shadow = context.createLinearGradient(
    centerX - state.radius,
    centerY,
    centerX + state.radius,
    centerY,
  );
  shadow.addColorStop(0, "rgba(0, 0, 0, 0.42)");
  shadow.addColorStop(0.35, "rgba(0, 0, 0, 0.1)");
  shadow.addColorStop(1, "rgba(255, 221, 195, 0.08)");
  context.fillStyle = shadow;
  context.fillRect(
    centerX - state.radius,
    centerY - state.radius,
    state.radius * 2,
    state.radius * 2,
  );
  context.restore();

  context.strokeStyle = "rgba(238, 176, 140, 0.3)";
  context.lineWidth = 1;
  context.beginPath();
  context.arc(centerX, centerY, state.radius, 0, Math.PI * 2);
  context.stroke();
}

function ensureAudio() {
  if (!state.audioContext) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      return;
    }
    state.audioContext = new AudioContextClass();
  }

  if (state.audioContext.state === "suspended") {
    state.audioContext.resume();
  }

  state.audioReady = state.audioContext.state === "running";
}

function playImpactSound(strength = 5) {
  if (!state.audioReady || !state.audioContext) {
    return;
  }

  const now = state.audioContext.currentTime;
  const duration = 0.18;
  const gain = state.audioContext.createGain();
  const filter = state.audioContext.createBiquadFilter();
  const oscillator = state.audioContext.createOscillator();

  oscillator.type = "triangle";
  oscillator.frequency.setValueAtTime(160, now);
  oscillator.frequency.exponentialRampToValueAtTime(55, now + duration);

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(720, now);
  filter.Q.value = 2;

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.18 * strength, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  oscillator.connect(filter);
  filter.connect(gain);
  gain.connect(state.audioContext.destination);

  oscillator.start(now);
  oscillator.stop(now + duration);

  const bufferSize = state.audioContext.sampleRate * duration;
  const buffer = state.audioContext.createBuffer(1, bufferSize, state.audioContext.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let index = 0; index < bufferSize; index += 1) {
    channel[index] = (Math.random() * 2 - 1) * (1 - index / bufferSize);
  }

  const noise = state.audioContext.createBufferSource();
  const noiseFilter = state.audioContext.createBiquadFilter();
  const noiseGain = state.audioContext.createGain();
  noise.buffer = buffer;
  noiseFilter.type = "bandpass";
  noiseFilter.frequency.setValueAtTime(280, now);
  noiseFilter.Q.value = 0.8;
  noiseGain.gain.setValueAtTime(0.0001, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.22 * strength, now + 0.01);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  noise.connect(noiseFilter);
  noiseFilter.connect(noiseGain);
  noiseGain.connect(state.audioContext.destination);
  noise.start(now);
  noise.stop(now + duration);
}

function frame() {
  drawBackground();
  drawGlobe();

  state.globeX += state.velocityX;
  state.globeY += state.velocityY;

  let collided = false;
  if (state.globeX + state.radius >= state.width || state.globeX - state.radius <= 0) {
    state.velocityX *= -1;
    state.globeX = clamp(state.globeX, state.radius, state.width - state.radius);
    collided = true;
  }

  if (state.globeY + state.radius >= state.height || state.globeY - state.radius <= 0) {
    state.velocityY *= -1;
    state.globeY = clamp(state.globeY, state.radius, state.height - state.radius);
    collided = true;
  }

  if (collided) {
    const impact = Math.min(
      1.35,
      Math.hypot(state.velocityX, state.velocityY) / 4,
    );
    playImpactSound(impact);
  }

  if (!state.pointerDown) {
    state.yaw += state.spinVelocity + state.dragVelocity;
    state.dragVelocity *= 0.97;
  }

  requestAnimationFrame(frame);
}

function onPointerDown(event) {
  ensureAudio();
  state.pointerDown = true;
  state.lastX = event.clientX;
  state.lastY = event.clientY;
}

function onPointerMove(event) {
  if (!state.pointerDown) {
    return;
  }

  const deltaX = event.clientX - state.lastX;
  const deltaY = event.clientY - state.lastY;
  state.lastX = event.clientX;
  state.lastY = event.clientY;

  state.yaw += deltaX * 0.005;
  state.pitch += deltaY * 0.003;
  state.pitch = Math.max(-1.1, Math.min(1.1, state.pitch));
  state.dragVelocity = deltaX * 0.00008;
}

function onPointerUp() {
  state.pointerDown = false;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function setZoom(value) {
  state.zoom = clamp(value, 0.65, 1.75);
  state.radius = state.baseRadius * state.zoom;
  state.globeX = clamp(state.globeX, state.radius, state.width - state.radius);
  state.globeY = clamp(state.globeY, state.radius, state.height - state.radius);
  zoomControl.value = String(state.zoom);
}

function setSpin(value) {
  state.spinVelocity = clamp(value, -0.015, 0.015);
  spinControl.value = String(state.spinVelocity);
}

function setMovementSpeed(value) {
  const nextSpeed = clamp(value, 0.5, 6);
  const currentMagnitude = Math.hypot(state.velocityX, state.velocityY) || 1;
  const scale = nextSpeed / currentMagnitude;

  state.velocityX *= scale;
  state.velocityY *= scale;
  state.movementSpeed = nextSpeed;
  movementControl.value = String(state.movementSpeed);
}

function setColorHue(value) {
  state.colorHue = ((value % 360) + 360) % 360;
  colorControl.value = String(state.colorHue);
}

function onWheel(event) {
  event.preventDefault();
  const nextZoom = state.zoom - event.deltaY * 0.0009;
  setZoom(nextZoom);
}

state.stars = createStars();
resize();
setZoom(1);
setSpin(0.0032);
setMovementSpeed(3.3);
setColorHue(0);
frame();

window.addEventListener("resize", resize);
canvas.addEventListener("pointerdown", onPointerDown);
canvas.addEventListener("wheel", onWheel, { passive: false });
window.addEventListener("pointermove", onPointerMove);
window.addEventListener("pointerup", onPointerUp);
window.addEventListener("pointercancel", onPointerUp);
window.addEventListener("keydown", ensureAudio, { once: true });
zoomControl.addEventListener("input", (event) => {
  setZoom(Number(event.target.value));
});
spinControl.addEventListener("input", (event) => {
  setSpin(Number(event.target.value));
});
movementControl.addEventListener("input", (event) => {
  setMovementSpeed(Number(event.target.value));
});
colorControl.addEventListener("input", (event) => {
  setColorHue(Number(event.target.value));
});
