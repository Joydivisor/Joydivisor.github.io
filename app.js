// SPDX-License-Identifier: GPL-3.0-only
(() => {
  'use strict';

  const canvas = document.querySelector('#lorenz');
  const context = canvas.getContext('2d');
  if (!context) return;

  const frame = canvas.closest('.hero-visual');
  const toggle = document.querySelector('#motion-toggle');
  const label = toggle.querySelector('.motion-label');
  const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
  const frameInterval = 1000 / 22;
  const glyphs = ' .,:;+*ox#@';
  const palette = ['#1a334e', '#2a5276', '#40759c', '#5996bd', '#77b4d5', '#a0d5ef', '#cfedff', '#f2faff'];
  const dither = [0, .5, .13, .63, .75, .25, .88, .38, .19, .69, .06, .56, .94, .44, .81, .31];

  // Integrate the Lorenz system with sigma = 10, rho = 28, beta = 8/3.
  function derivative(x, y, z) {
    return [10 * (y - x), x * (28 - z) - y, x * y - 8 / 3 * z];
  }

  function solve() {
    const points = new Float32Array(27000 * 3);
    const step = .006;
    const burnIn = 1200;
    let x = 1, y = 1, z = 1;
    for (let index = -burnIn; index < points.length; index += 3) {
      const [ax, ay, az] = derivative(x, y, z);
      const [bx, by, bz] = derivative(x + ax * step / 2, y + ay * step / 2, z + az * step / 2);
      const [cx, cy, cz] = derivative(x + bx * step / 2, y + by * step / 2, z + bz * step / 2);
      const [dx, dy, dz] = derivative(x + cx * step, y + cy * step, z + cz * step);
      x += step * (ax + 2 * bx + 2 * cx + dx) / 6;
      y += step * (ay + 2 * by + 2 * cy + dy) / 6;
      z += step * (az + 2 * bz + 2 * cz + dz) / 6;
      if (index < 0) continue;
      points[index] = x;
      points[index + 1] = y;
      points[index + 2] = z - 25;
    }
    return points;
  }

  const points = solve();
  let width = 0, height = 0, columns = 0, rows = 0;
  let cellWidth = 0, cellHeight = 0, density;
  let playing = !motionPreference.matches;
  let visible = true;
  let animationFrame = 0, lastFrame = 0, time = 0;

  function draw() {
    if (!columns || !rows) return;

    const scale = Math.min(width / 53, (height - 44) / 48);
    const yaw = -.27 + .26 * Math.sin(time * .55);
    const roll = -.31 + .07 * Math.sin(time * .34);
    const orbitCos = Math.cos(yaw), orbitSin = Math.sin(yaw);
    const tiltCos = Math.cos(roll), tiltSin = Math.sin(roll);
    const centerX = columns * .515;
    const centerY = rows * .48;
    const lightPhase = time * 2.7;

    density.fill(0);
    for (let point = 0; point < points.length; point += 3) {
      const x = points[point], y = points[point + 1], z = points[point + 2];
      const depth = x * orbitSin + y * orbitCos;
      const u = (x * orbitCos - y * orbitSin) * 1.06;
      const v = -(z + .26 * depth);
      const gridX = centerX + (u * tiltCos - v * tiltSin) * scale / cellWidth;
      const gridY = centerY + (u * tiltSin + v * tiltCos) * scale / cellHeight;
      const col = Math.floor(gridX), row = Math.floor(gridY);
      if (col < 0 || row < 0 || col >= columns - 1 || row >= rows - 1) continue;

      // Deposit a point across adjacent glyphs to preserve thin curves between cells.
      const xWeight = gridX - col;
      const yWeight = gridY - row;
      const wave = .5 + .5 * Math.sin(point * .0042 - lightPhase);
      const light = (.4 + .85 * wave ** 5) * (.93 + depth * .018);
      const cell = row * columns + col;
      density[cell] += light * (1 - xWeight) * (1 - yWeight);
      density[cell + 1] += light * xWeight * (1 - yWeight);
      density[cell + columns] += light * (1 - xWeight) * yWeight;
      density[cell + columns + 1] += light * xWeight * yWeight;
    }

    context.clearRect(0, 0, width, height);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const amount = density[row * columns + col];
        const ink = amount / (amount + 2.15);
        const glyph = Math.min(glyphs.length - 1, Math.floor(ink * glyphs.length + dither[(row % 4) * 4 + col % 4] * .85));
        if (glyph < 1) continue;
        context.fillStyle = palette[Math.min(palette.length - 1, Math.floor(ink * palette.length))];
        context.fillText(glyphs[glyph], (col + .5) * cellWidth, (row + .53) * cellHeight);
      }
    }
    frame.dataset.rendered = '';
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    width = Math.round(bounds.width);
    height = Math.round(bounds.height);
    if (width < 1 || height < 1) return;

    const pixelRatio = Math.min(1.5, devicePixelRatio || 1);
    const typeSize = width < 500 ? 9 : 11.5;
    cellWidth = typeSize * .63;
    cellHeight = typeSize * .94;
    columns = Math.floor(width / cellWidth);
    rows = Math.floor(height / cellHeight);
    density = new Float32Array(columns * rows);

    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    const font = getComputedStyle(canvas).getPropertyValue('--font-mono').trim();
    context.font = `${typeSize}px ${font}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    draw();
  }

  function animate(now) {
    if (now - lastFrame >= frameInterval) {
      if (lastFrame) time += Math.min(now - lastFrame, 100) / 1000;
      lastFrame = now;
      draw();
    }
    animationFrame = requestAnimationFrame(animate);
  }

  function syncAnimation() {
    if (playing && visible && !document.hidden) {
      if (!animationFrame) animationFrame = requestAnimationFrame(animate);
    } else {
      cancelAnimationFrame(animationFrame);
      animationFrame = 0;
      lastFrame = 0;
    }
  }

  function setPlaying(next) {
    playing = next;
    toggle.toggleAttribute('data-paused', !playing);
    toggle.setAttribute('aria-label', playing ? 'Pause ASCII animation' : 'Play ASCII animation');
    label.textContent = playing ? 'Pause' : 'Play';
    syncAnimation();
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncAnimation();
  }).observe(canvas);

  document.addEventListener('visibilitychange', syncAnimation);
  motionPreference.addEventListener('change', event => setPlaying(!event.matches));
  toggle.addEventListener('click', () => setPlaying(!playing));

  resize();
  document.fonts.load('11px "IBM Plex Mono"').then(draw);
  setPlaying(playing);
  toggle.hidden = false;
})();
