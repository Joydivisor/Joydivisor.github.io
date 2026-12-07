// SPDX-License-Identifier: GPL-3.0-only
const GLYPHS = ' .:;+*x=201#';
const TRACE_SIZE = 128;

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
uniform float time;
uniform sampler2D alphabet;
uniform sampler2D trace;

float hash(vec2 point) {
  vec3 p = fract(vec3(point.xyx) * .1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise(vec2 point) {
  vec2 i = floor(point);
  vec2 f = fract(point);
  vec2 w = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), w.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), w.x), w.y);
}

float cloud(vec2 p, vec2 center, vec2 radius, float angle) {
  vec2 v = p - center;
  float c = cos(angle), s = sin(angle);
  v = vec2(dot(v, vec2(c, s)), dot(v, vec2(-s, c))) / radius;
  return exp(-dot(v, v));
}

vec2 flow(vec2 uv) {
  float portrait = 1.0 - smoothstep(590.0, 890.0, viewSize.x);
  vec2 p = mix(uv, uv * vec2(.88, 1.46) + vec2(-.09, -.385), portrait);
  float t = time * .214;
  vec2 ripples = vec2(noise(p * 3.25 + vec2(2.13 + t, 5.8)),
                      noise(p * 3.05 + vec2(8.6, 4.34 - t))) - .5;
  p += ripples * vec2(.137, .16);
  p += vec2(.038 * sin(p.y * 8.1 - t * 2.0), .029 * sin(p.x * 9.4 + t * 2.1));
  return p;
}

vec3 channels(vec2 p) {
  float crown = cloud(p, vec2(.502, .353), vec2(.180, .122), -.58);
  float tail = cloud(p, vec2(.380, .889), vec2(.082, .270), .34);
  float fold = cloud(p, vec2(.620, .748), vec2(.113, .335), -.21);
  return vec3(crown, tail, fold);
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x / bufferSize.x, 1.0 - gl_FragCoord.y / bufferSize.y);
  vec2 p = flow(uv);
  vec3 lobes = channels(p);
  float crown = lobes.x, tail = lobes.y, fold = lobes.z;

  float broad = cloud(p, vec2(.258, .29), vec2(.481, .77), -.14);
  float shoulder = cloud(p, vec2(.712, .412), vec2(.172, .546), .19);
  float rising = cloud(p, vec2(.303, .710), vec2(.160, .475), .31);
  float ripple = noise(p * 5.4 + vec2(.4, 2.3 - time * .047));
  float cloudGrain = .69 + ripple * .47;
  float crownShadow = cloud(p, vec2(.515, .157), vec2(.160, .105), -.31);

  vec3 color = vec3(.013, .021, .061);
  color += vec3(.027, .102, .202) * broad;
  color += vec3(.015, .075, .160) * shoulder;
  color += vec3(.166, .244, .251) * rising * cloudGrain;
  color *= 1.0 - .92 * max(pow(fold, .72), crownShadow);

  float amber = cloud(p, vec2(.533, .290), vec2(.142, .074), -.53);
  float lime = cloud(p, vec2(.500, .367), vec2(.119, .076), -.48);
  float coldBend = cloud(p, vec2(.581, .437), vec2(.099, .090), -.25);
  float edgeLight = cloud(p, vec2(.394, .828), vec2(.067, .191), .39);
  color += vec3(.42, .184, .105) * amber * cloudGrain;
  color += vec3(.38, .437, .183) * lime * cloudGrain;
  color += vec3(.073, .154, .225) * coldBend;
  color += vec3(.084, .158, .191) * tail * cloudGrain;
  color += vec3(.284, .399, .321) * edgeLight;
  color += vec3(.016, .038, .078) * crown;

  // A sparse optical grain follows the light as the field moves beneath it.
  float particulate = max(rising * .72, max(broad * .41, max(crown, tail * .95))) * (1.0 - fold * .76);
  float grit = hash(floor(gl_FragCoord.xy) + vec2(223, 541));
  float spark = smoothstep(.958, .999, grit) * pow(particulate, 1.32);
  color += vec3(.45, .58, .72) * spark * .72;
  color += (grit - .5) * (.014 + .05 * particulate);

  vec2 cellSize = vec2(17.6, 21.0) * clamp(viewSize.x / 1130.0, .72, 1.12);
  // Move the character grid along the ribbon, then sample the glow at each moving cell.
  vec2 drift = time * vec2(-.76, .49);
  vec2 cellCoord = uv * viewSize / cellSize + drift;
  vec2 cell = floor(cellCoord);
  vec2 samplePoint = flow((cell + .5 - drift) * cellSize / viewSize);
  vec3 sampleLobes = channels(samplePoint);
  float upperInk = pow(sampleLobes.x, 1.40);
  float lowerInk = pow(sampleLobes.y, 1.94) * smoothstep(.52, .86, samplePoint.y);

  // Sample the computed Lorenz density inside the bright folds.
  vec2 upperTrace = (samplePoint - vec2(.323, .204)) * vec2(2.9, 3.35);
  vec2 lowerTrace = (samplePoint - vec2(.280, .658)) * vec2(5.1, 2.9);
  float orbit = texture2D(trace, mix(lowerTrace, upperTrace, step(lowerInk, upperInk))).r;
  float seed = hash(cell + vec2(41, 73));
  float wave = .5 + .5 * sin(dot(samplePoint, vec2(-17.0, 13.0)) + time * 2.65);
  float pulse = .78 + .28 * wave;
  float ink = max(upperInk, lowerInk) * (.66 + .34 * orbit) * pulse;
  float tile = clamp(floor(ink * 10.5 + seed * 3.25 - .50), 0.0, ${GLYPHS.length - 1}.0);
  vec2 glyphUV = fract(cellCoord);
  float glyph = texture2D(alphabet, vec2((tile + glyphUV.x) / ${GLYPHS.length}.0, glyphUV.y)).a;
  float amount = smoothstep(.083, .60, ink) * (.81 + seed * .18);
  vec3 traceInk = mix(vec3(.822, .950, 1.0), vec3(1.0, .982, .832), smoothstep(.07, .90, upperInk));
  color += traceInk * amount * wave * .073;
  color = mix(color, traceInk, glyph * amount);

  float edge = cloud(uv, vec2(.49, .50), vec2(.71, .93), 0.0);
  gl_FragColor = vec4(max(vec3(0), color * (.72 + .28 * edge)), 1.0);
}
`;

function derivative(x, y, z) {
  return [10 * (y - x), x * (28 - z) - y, x * y - 8 / 3 * z];
}

function lorenzTexture() {
  const size = TRACE_SIZE;
  const density = new Float32Array(size * size);
  const dt = .006;
  let x = 1, y = 1, z = 1;

  for (let point = -400; point < 25000; point++) {
    const [ax, ay, az] = derivative(x, y, z);
    const [bx, by, bz] = derivative(x + ax * dt / 2, y + ay * dt / 2, z + az * dt / 2);
    const [cx, cy, cz] = derivative(x + bx * dt / 2, y + by * dt / 2, z + bz * dt / 2);
    const [dx, dy, dz] = derivative(x + cx * dt, y + cy * dt, z + cz * dt);
    x += dt * (ax + 2 * bx + 2 * cx + dx) / 6;
    y += dt * (ay + 2 * by + 2 * cy + dy) / 6;
    z += dt * (az + 2 * bz + 2 * cz + dz) / 6;
    if (point < 0) continue;

    const u = (.50 + (x + y * .28) / 61) * (size - 1);
    const v = (.53 - (z - 25 + y * .17) / 58) * (size - 1);
    const col = Math.floor(u), row = Math.floor(v);
    if (col < 0 || row < 0 || col >= size - 1 || row >= size - 1) continue;
    const horizontal = u - col, vertical = v - row;
    const cell = row * size + col;
    density[cell] += (1 - horizontal) * (1 - vertical);
    density[cell + 1] += horizontal * (1 - vertical);
    density[cell + size] += (1 - horizontal) * vertical;
    density[cell + size + 1] += horizontal * vertical;
  }

  return Uint8Array.from(density, value => Math.round(255 * (1 - Math.exp(-value * .37))));
}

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

  texture(gl, 0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, glyphTexture());
  gl.uniform1i(gl.getUniformLocation(program, 'alphabet'), 0);
  texture(gl, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, TRACE_SIZE, TRACE_SIZE, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, lorenzTexture());
  gl.uniform1i(gl.getUniformLocation(program, 'trace'), 1);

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
    },
    draw(time) {
      gl.uniform1f(clock, time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  };
}
