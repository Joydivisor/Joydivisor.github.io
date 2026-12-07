// SPDX-License-Identifier: GPL-3.0-only
import { createField } from './assets/lorenz-field.js?v=3';

const canvas = document.querySelector('#lorenz');
const frame = canvas.closest('.hero');
const toggle = document.querySelector('#motion-toggle');
const label = toggle.querySelector('.motion-label');
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');

const sectionLinks = document.querySelectorAll('.site-nav a');

function updateNavigation() {
  const anchor = document.getElementById(location.hash.slice(1));
  const section = anchor?.closest('section[id], footer[id]')?.id;
  const current = '#' + (section === 'other-videos' ? 'videos' : section ?? 'top');
  for (const link of sectionLinks) {
    if (link.hash === current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}

window.addEventListener('hashchange', updateNavigation);
updateNavigation();

async function mountField() {
  await document.fonts.load('30px "IBM Plex Mono"');

  let field;
  try {
    field = createField(canvas);
  } catch (error) {
    console.warn('ASCII field:', error.message);
  }
  if (!field) return;

  const interval = 1000 / 24;
  let playing = !motionPreference.matches;
  let visible = true;
  let active = true;
  let animationFrame = 0, lastFrame = 0, time = 0;

  function resize() {
    const { clientWidth: width, clientHeight: height } = frame;
    if (!active || !width || !height) return;
    field.resize(width, height);
    field.draw(time);
    frame.dataset.rendered = '';
  }

  function animate(now) {
    if (now - lastFrame >= interval) {
      if (lastFrame) time += Math.min(now - lastFrame, 120) / 1000;
      lastFrame = now;
      field.draw(time);
    }
    animationFrame = requestAnimationFrame(animate);
  }

  function syncAnimation() {
    if (active && playing && visible && !document.hidden) {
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

  new ResizeObserver(resize).observe(frame);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncAnimation();
  }).observe(frame);

  document.addEventListener('visibilitychange', syncAnimation);
  motionPreference.addEventListener('change', event => setPlaying(!event.matches));
  toggle.addEventListener('click', () => setPlaying(!playing));
  canvas.addEventListener('webglcontextlost', () => {
    active = false;
    delete frame.dataset.rendered;
    toggle.hidden = true;
    syncAnimation();
  });

  resize();
  setPlaying(playing);
  toggle.hidden = false;
}

mountField().catch(error => console.warn('ASCII field:', error.message));
