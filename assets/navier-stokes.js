// SPDX-License-Identifier: GPL-3.0-only
// Incompressible 2D Navier–Stokes on a square grid. Velocities are in cells/s.
const N = 144;
const cells = N * N;
const dt = 1 / 30;
const plane = () => new Float32Array(cells);

function sample(a, i, x, y) {
  const top = a[i] + x * (a[i + 1] - a[i]);
  const bottom = a[i + N] + x * (a[i + N + 1] - a[i + N]);
  return top + y * (bottom - top);
}

function advect(u, v, inputs, outputs) {
  for (let y = 1; y < N - 1; y++) {
    for (let x = 1, i = y * N + 1; x < N - 1; x++, i++) {
      const px = Math.max(.5, Math.min(N - 1.5, x - u[i] * dt));
      const py = Math.max(.5, Math.min(N - 1.5, y - v[i] * dt));
      const ix = Math.floor(px), iy = Math.floor(py);
      for (let k = 0; k < inputs.length; k++) {
        outputs[k][i] = sample(inputs[k], ix + iy * N, px - ix, py - iy);
      }
    }
  }
}

// Localized torque keeps the eddies moving after viscous dissipation.
function stir(u, v, cx, cy, radius, strength) {
  const r = radius * N;
  for (let y = 1; y < N - 1; y++) {
    const dy = y - cy * N;
    for (let x = 1, i = y * N + 1; x < N - 1; x++, i++) {
      const dx = x - cx * N;
      const d = (dx * dx + dy * dy) / (r * r);
      if (d >= 1) continue;
      const spin = strength * (1 - d) ** 3;
      u[i] -= dy * spin;
      v[i] += dx * spin;
    }
  }
}

function drive(u, v, t, scale) {
  stir(u, v, .57 + .035 * Math.sin(t), .335, .291, 4.1 * scale);
  stir(u, v, .425, .671 + .031 * Math.sin(1.2 * t), .316, -3.55 * scale);
  stir(u, v, .33, .436 + .05 * Math.sin(t), .136, -4 * scale);
  stir(u, v, .629 + .04 * Math.cos(t), .58, .149, 4.8 * scale);
  stir(u, v, .39, .91, .16, 3.6 * scale);
}

function createSolver() {
  const u = plane(), v = plane(), a = plane(), b = plane();
  const pressure = plane(), div = plane();
  drive(u, v, 0, 1);

  let pointer;
  function step(t) {
    advect(u, v, [u, v], [a, b]);
    drive(a, b, t, dt * .85);
    if (pointer) {
      stir(a, b, pointer.x, pointer.y, .117, pointer.spin);
      pointer = null;
    }
    // Explicit viscosity and linear drag with stationary walls.
    const viscosity = 1.35 * dt;
    for (let y = 1; y < N - 1; y++) {
      for (let i = y * N + 1; i < (y + 1) * N - 1; i++) {
        u[i] = a[i] * (1 - .72 * dt) + viscosity * (a[i-1] + a[i+1] + a[i-N] + a[i+N] - 4*a[i]);
        v[i] = b[i] * (1 - .72 * dt) + viscosity * (b[i-1] + b[i+1] + b[i-N] + b[i+N] - 4*b[i]);
      }
    }

    // Project out divergence. Warm-start the Poisson solve from the last pressure.
    for (let i = N + 1; i < cells - N - 1; i++) {
      div[i] = .5 * (u[i+1] - u[i-1] + v[i+N] - v[i-N]);
    }
    const p = pressure;
    for (let pass = 0; pass < 12; pass++) {
      for (let y = 1; y < N - 1; y++) {
        for (let i = y * N + 1; i < (y + 1) * N - 1; i++) {
          p[i] = .25 * (p[i-1] + p[i+1] + p[i-N] + p[i+N] - div[i]);
        }
      }
    }
    for (let y = 1; y < N - 1; y++) {
      for (let i = y * N + 1; i < (y + 1) * N - 1; i++) {
        u[i] -= .5 * (p[i+1] - p[i-1]);
        v[i] -= .5 * (p[i+N] - p[i-N]);
      }
    }
  }

  return {
    u, v, step,
    disturb(x, y, dx, dy) {
      pointer = { x, y, spin: Math.max(-2, Math.min(2, .14 * (dx - dy))) };
    }
  };
}

// Advect texture coordinates instead of low-resolution color. Two staggered
// maps let fine dye filaments stretch, then renew before they blur away.
const halfCycle = 78;
function dyeMap() {
  let source = [plane(), plane()];
  let target = [plane(), plane()];
  const data = new Uint8Array(cells * 4);

  function reset() {
    for (let i = 0; i < cells; i++) {
      source[0][i] = target[0][i] = (i % N) / (N - 1);
      source[1][i] = target[1][i] = Math.floor(i / N) / (N - 1);
    }
  }
  reset();
  return {
    reset,
    step({ u, v }) {
      advect(u, v, source, target);
      [source, target] = [target, source];
    },
    pack() {
      // Two 16-bit coordinates, linearly filterable even on WebGL 1.
      for (let i = 0; i < cells; i++) {
        const x = Math.round(source[0][i] * 65535);
        const y = Math.round(source[1][i] * 65535);
        data[4*i] = x >> 8;
        data[4*i+1] = x & 255;
        data[4*i+2] = y >> 8;
        data[4*i+3] = y & 255;
      }
      return data;
    }
  };
}

const GLYPHS = ' .:+*x=201#@';
function glyphTexture() {
  const tile = 36;
  const atlas = document.createElement('canvas');
  atlas.width = tile * GLYPHS.length;
  atlas.height = tile;
  const context = atlas.getContext('2d');
  context.font = '34px "IBM Plex Mono", monospace';
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  context.fillStyle = '#fff';
  [...GLYPHS].forEach((glyph, index) => context.fillText(glyph, (index + .5) * tile, 29));
  return atlas;
}

const vertex = `
attribute vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

const fragment = `
precision highp float;

uniform vec2 bufferSize;
uniform vec2 viewSize;
uniform vec4 domain;
uniform sampler2D mapA;
uniform sampler2D mapB;
uniform sampler2D grain;
uniform sampler2D alphabet;
uniform float blend;
uniform float time;

float noise(vec2 p) {
  return texture2D(grain, p / 256.0).r;
}

vec2 decode(vec4 data) {
  return (data.rb * 256.0 + data.ga) / 257.0;
}

float distanceToSheet(vec2 p) {
  float y = p.y - .28 * p.x;
  float offset = .07 * sin(y * 10.0 + time * .43) + .021 * sin(y * 26.0 - time * .61);
  return p.x + .28 * p.y - .642 + offset;
}

float dye(vec2 p) {
  // Narrow strands within a broader, diagonally injected sheet of dye.
  float d = distanceToSheet(p) + .034 * (noise(p * 16.0) - .5);
  float sheet = exp(-d*d * 94.0);
  vec2 s = vec2(d * 88.0 + time * .61, (p.y - .28 * p.x) * 3.3);
  float silk = .48 * noise(s) + .28 * noise(2.15*s) + .16 * noise(s*4.4) + .08 * noise(s*9.0);
  float line = exp(-abs(silk - .59) * 39.0);
  return sheet * (.18 + silk*silk*1.42 + .35*line) + .16 * silk;
}

float mask(vec2 p, vec2 uv) {
  float portrait = domain.w;
  vec2 delta = p - vec2(.5, .5);
  float envelope = exp(-dot(delta * vec2(17.0, 3.3), delta));
  envelope *= 1.0 - smoothstep(.36, .495, max(abs(delta.x), abs(delta.y)));
  envelope *= smoothstep(.28, .425, uv.x + portrait) * (1.0 - smoothstep(.652, .795, uv.x - portrait - (viewSize.x <= 1000.0 ? .18 : 0.0)));
  envelope *= mix(1.0, smoothstep(.4, .58, uv.y), portrait);
  float y = uv.y * viewSize.y;
  return envelope * smoothstep(40.0, 105.0, y) * smoothstep(24.0 + portrait * 40.0, 96.0 + portrait * 16.0, viewSize.y - y);
}

float ink(vec2 p) {
  float d = distanceToSheet(p);
  return exp(-d*d * 99.0);
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x / bufferSize.x, 1.0 - gl_FragCoord.y / bufferSize.y);
  vec2 p = (uv * viewSize - domain.xy) / domain.z + .5;
  vec2 coord = (p * ${N-1}.0 + .5) / ${N}.0;
  vec2 a = decode(texture2D(mapA, coord));
  vec2 b = decode(texture2D(mapB, coord));
  float pigment = mix(dye(a), dye(b), blend);
  float envelope = mask(p, uv);
  float value = pigment * envelope;
  vec3 color = vec3(.011, .022, .067);
  vec2 haze = (uv - vec2(.357,.41)) * vec2(2.65, 1.37);
  color += vec3(.024,.102,.222) * exp(-dot(haze,haze));
  color += vec3(.016,.067,.137) * envelope;
  float gold = exp(-dot((p - vec2(.57,.31)) * vec2(57.0, 46.0), p - vec2(.57,.31)));
  vec3 tint = mix(vec3(.165,.555,.88), vec3(1.19,.81,.36), gold);
  color += tint * (.32 * value + .24 * value * value);
  color += tint * .29 * mix(ink(a), ink(b), blend) * envelope;
  float dust = noise(gl_FragCoord.xy);
  color += (dust - .5) * (.019 + .046 * envelope);
  color += vec3(.19,.33,.42) * smoothstep(.972,1.0,dust) * envelope;

  // Drift the lattice with the fluid, keeping a regular baseline for each glyph.
  vec2 pitch = vec2(17.0, 20.0) * clamp(viewSize.x / 1100.0, .72, 1.15);
  vec2 slide = time * vec2(-.69, .46);
  vec2 drift = slide + (mix(a, b, blend) - p) * .36;
  vec2 grid = uv * viewSize / pitch + drift;
  vec2 cell = floor(grid);
  vec2 center = (cell + .5 - slide) * pitch;
  vec2 cellP = (center - domain.xy) / domain.z + .5;
  vec2 tex = (cellP * ${N-1}.0 + .5) / ${N}.0;
  vec2 flowA = decode(texture2D(mapA, tex));
  vec2 flowB = decode(texture2D(mapB, tex));
  float density = mix(ink(flowA), ink(flowB), blend) * mask(cellP, center / viewSize);
  float seed = noise(cell + .5);
  float tile = clamp(floor(density * 8.4 + seed * 4.2), 0.0, ${GLYPHS.length-1}.0);
  vec2 glyphUV = fract(grid);
  float glyph = texture2D(alphabet, vec2((tile + glyphUV.x) / ${GLYPHS.length}.0, glyphUV.y)).a;
  float opacity = smoothstep(.055, .57, density) * (.87 + seed * .13);
  vec3 light = mix(vec3(.81,.96,1.0), vec3(1.0,.957,.72), gold);
  color = mix(color, light, glyph * opacity);
  gl_FragColor = vec4(color, 1.0);
}
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}

function texture(gl, unit) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

export function createField(canvas) {
  const gl = canvas.getContext('webgl', {
    alpha: false, antialias: false, depth: false, stencil: false,
    powerPreference: 'low-power', preserveDrawingBuffer: true
  });
  if (!gl) return null;

  const program = gl.createProgram();
  const vs = compile(gl, gl.VERTEX_SHADER, vertex);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));

  gl.useProgram(program);
  const positions = gl.getAttribLocation(program, 'position');
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.vertexAttribPointer(positions, 2, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(positions);

  const fluid = createSolver();
  const maps = [dyeMap(), dyeMap()];
  for (const [i, name] of ['mapA', 'mapB'].entries()) {
    texture(gl, i);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.uniform1i(gl.getUniformLocation(program, name), i);
  }

  texture(gl, 2);
  const grain = new Uint8Array(256 * 256);
  let seed = 23;
  for (let i = 0; i < grain.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    grain[i] = seed >>> 24;
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 256, 256, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, grain);
  gl.uniform1i(gl.getUniformLocation(program, 'grain'), 2);
  texture(gl, 3);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, glyphTexture());
  gl.uniform1i(gl.getUniformLocation(program, 'alphabet'), 3);
  const blend = gl.getUniformLocation(program, 'blend');

  const domain = gl.getUniformLocation(program, 'domain');
  let cx, cy, size;

  // Start with a developed vortex, including on reduced-motion devices.
  for (let i = 0; i < halfCycle; i++) {
    maps[0].step(fluid);
  }
  let tick = 0;
  const resolution = gl.getUniformLocation(program, 'bufferSize');
  const viewport = gl.getUniformLocation(program, 'viewSize');
  const clock = gl.getUniformLocation(program, 'time');

  return {
    resize(width, height) {
      const scale = Math.min(devicePixelRatio || 1, 1.15, Math.sqrt(1180000 / (width * height)));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(resolution, canvas.width, canvas.height);
      gl.uniform2f(viewport, width, height);
      const portrait = width <= 700 ? 1 : 0;
      const tablet = width > 700 && width <= 1000;
      cx = width * (tablet ? .647 : portrait ? .563 : .523);
      cy = height * (portrait ? .702 : .52);
      size = Math.min(height * 1.14, width * (tablet ? .98 : portrait ? 1.32 : .78));
      gl.uniform4f(domain, cx, cy, size, portrait);
    },
    disturb(x, y, dx, dy) {
      fluid.disturb((x - cx) / size + .5, (y - cy) / size + .5, dx, dy);
    },
    draw(time) {
      while ((tick + 1) * dt <= time) {
        tick++;
        fluid.step(tick * dt);
        for (const map of maps) map.step(fluid);
        if (tick % halfCycle === 0) maps[(tick / halfCycle + 1) % 2].reset();
      }
      for (let i = 0; i < maps.length; i++) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, maps[i].pack());
      }
      gl.uniform1f(blend, .5 - .5 * Math.cos(Math.PI * tick / halfCycle));
      gl.uniform1f(clock, time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  };
}
