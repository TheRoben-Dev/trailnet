import type { JSX } from "preact";
import { useEffect, useRef } from "preact/hooks";

const MOST = 150_000, FEWEST = 12_000, STILL = 40;

/**
 * Four veils of cloth in a slow current. Nothing follows a path: the current is smooth noise that bends itself, and where the cloth folds over, the points
 * gather into a bright edge. All of it is worked out on the graphics chip, so the page itself stays free.
 */
const POINT = `
attribute vec4 seed; uniform float time, wide, size, head, tall, quiet, glow; uniform vec3 hues[4]; varying vec4 ink;
vec3 way(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx)*2.-1.; }
// Smooth noise: two places across the cloth, and time.
float noise(vec3 x){ vec3 i=floor(x), f=x-i, u=f*f*f*(f*(f*6.-15.)+10.);
  vec2 o=vec2(1.,0.);
  return mix(mix(mix(dot(way(i),f),dot(way(i+o.xyy),f-o.xyy),u.x),mix(dot(way(i+o.yxy),f-o.yxy),dot(way(i+o.xxy),f-o.xxy),u.x),u.y),
  mix(mix(dot(way(i+o.yyx),f-o.yyx),dot(way(i+o.xyx),f-o.xyx),u.x),mix(dot(way(i+o.yxx),f-o.yxx),dot(way(i+o.xxx),f-o.xxx),u.x),u.y),u.z); }
void main(){
  float veil = seed.w < .42 ? 0. : seed.w < .68 ? 1. : seed.w < .84 ? 2. : 3., own = fract(seed.w*811.), t=time;
  float x=(fract(seed.x + t*.003*(1.+own))*2.6-1.3)*wide, v = seed.y*2.-1.;
  vec3 at = vec3(x*.62 + veil*9.3 - t*.02, v*.55, t*.06 + veil*5.7);
  // The cloth is pushed about by one slow current, and that current by another.
  float a = noise(at + 3.1), b = noise(at*1.2 + 7.7);
  vec3 bent = at*1.2 + vec3(a, b*1.2, 0.);
  float lift = noise(bent + 11.4), fold = noise(bent*vec3(1.7,2.2,1.4) + 23.8), push = noise(bent*vec3(1.1,1.5,1.) + 41.2);
  float y = lift*1.25 + fold*.34 + b*.35 + v*(.16+.3*a);
  vec2 pos = vec2(x/wide + push*.16, head + (y - (veil < 1.5 ? .05*veil : veil*1.6 - 1.5))*tall);
  gl_Position=vec4(pos,0.,1.);
  float depth=smoothstep(-.45,.5,push + fold*.6), edge = smoothstep(1.,.3,abs(v));
  gl_PointSize = glow > 0. ? glow : size*(1.+.9*depth*own);
  float c=fract(.1+pos.x*.2+lift*.45+veil*.27+t*.005)*4.;
  vec3 one=c<1.?hues[0]:c<2.?hues[1]:c<3.?hues[2]:hues[3], two=c<1.?hues[1]:c<2.?hues[2]:c<3.?hues[3]:hues[0];
  vec3 hue=mix(one,two,smoothstep(0.,1.,fract(c)));
  float light=(.13+.4*depth*depth)*edge;
  // Dimmer to the left, where the words are, but not in the margin beyond them.
  light *= mix(quiet, 1., min(1., smoothstep(-.55, .3, pos.x) + smoothstep(-.7, -.95, pos.x)*(wide-.75)));
  ink = glow > 0. ? vec4(hue, light*.018) : vec4(mix(hue,vec3(1.),.02+.14*depth*depth), light*(.6+.55*own));
}`;
const PIXEL = `
precision mediump float; varying vec4 ink;
void main() { float far = length(gl_PointCoord - .5) * 2., a = ink.a * smoothstep(1., .2, far); gl_FragColor = vec4(ink.rgb * a, a); }`;
/** Lays the glow, which is drawn small, over the whole picture. */
const SHEET = "attribute vec4 seed; varying vec2 at; void main() { at = seed.xy; gl_Position = vec4(seed.xy * 2. - 1., 0., 1.); }";
const SOFT = "precision mediump float; varying vec2 at; uniform sampler2D soft; void main() { vec4 g = texture2D(soft, at); gl_FragColor = g * .8; }";

/** The colours of the light behind the page, lighter and softer, so the waves follow the time of day with it. */
function hues(): Float32Array {
  const scene = document.querySelector(".scene"), pen = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  return new Float32Array(["--a", "--b", "--c", "--d"].flatMap((name) => {
    if (!scene || !pen) return [.6, .5, 1];
    pen.fillStyle = getComputedStyle(scene).getPropertyValue(name);
    pen.fillRect(0, 0, 1, 1);
    const rgb = [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3), top = Math.max(...rgb, 1);
    return rgb.map((c) => .16 + .84 * c / top);
  }));
}

/** Points spread evenly without a pattern, so that drawing only the first thousand still fills the whole picture. */
function seeds(): Float32Array {
  let s = 7;
  const chance = (): number => (s = (s * 16_807) % 2_147_483_647) / 2_147_483_647, all = new Float32Array(MOST * 4);
  for (let i = 0; i < MOST; i++) all.set([(i * .8191725134 + chance() * .004) % 1, (i * .6710436067 + chance() * .012) % 1, chance(), (i * .5497004779) % 1], i * 4);
  return all;
}

function start(canvas: HTMLCanvasElement, calm: MediaQueryList): (() => void) | undefined {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return;
  const link = (point: string, pixel: string): WebGLProgram | undefined => {
    const program = gl.createProgram()!;
    for (const [kind, source] of [[gl.VERTEX_SHADER, point], [gl.FRAGMENT_SHADER, pixel]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, "seed");
    gl.linkProgram(program);
    return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : undefined;
  };
  const cloth = link(POINT, PIXEL), sheet = link(SHEET, SOFT);
  if (!cloth || !sheet) return;
  const fill = (data: Float32Array): WebGLBuffer => {
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return buffer;
  };
  const dots = fill(seeds()), corners = fill(new Float32Array([0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0]));
  const use = (program: WebGLProgram, buffer: WebGLBuffer): void => { gl.useProgram(program); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); };
  gl.enableVertexAttribArray(0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  // The glow is drawn at an eighth of the size, which costs next to nothing and comes out soft by itself.
  const small = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [key, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]] as const) gl.texParameteri(gl.TEXTURE_2D, key, value);
  const at = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(cloth, name);
  const time = at("time"), glow = at("glow");
  gl.useProgram(cloth);
  gl.uniform3fv(at("hues"), hues());

  let share = 1, room = MOST, clock = STILL, last = 0, slow = 0, seen = 0, frame = 0, density = 1;
  const draw = (): void => {
    const { width, height } = canvas, count = Math.max(FEWEST, Math.floor(room * share));
    use(cloth, dots);
    gl.uniform1f(time, clock);
    gl.bindFramebuffer(gl.FRAMEBUFFER, small); gl.viewport(0, 0, width >> 3, height >> 3); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(glow, 6.5 * density); gl.drawArrays(gl.POINTS, 0, Math.min(count, width * height / density / density / 34));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, width, height); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(glow, 0); gl.drawArrays(gl.POINTS, 0, count);
    use(sheet, corners); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const fit = (): void => {
    const { clientWidth: w, clientHeight: h } = canvas, phone = w < 768;
    if (!w || !h) return;
    density = Math.min(devicePixelRatio, 2);
    canvas.width = w * density; canvas.height = h * density;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, canvas.width >> 3, canvas.height >> 3, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, small);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture, 0);
    gl.useProgram(cloth);
    gl.uniform1f(at("wide"), Math.min(2.2, Math.max(.8, w / h * 1.15)));
    gl.uniform1f(at("size"), density * 1.15);
    // The middle of the greeting, from the top of the page, and how far the cloth may reach from there.
    gl.uniform1f(at("head"), 1 - 2 * (phone ? 165 : 150) / h);
    gl.uniform1f(at("tall"), 2 * (phone ? 210 : 230) / h);
    gl.uniform1f(at("quiet"), phone ? .45 : .5);
    room = Math.min(MOST, Math.max(80_000, w * h / 9));
    draw();
  };
  const step = (now: number): void => {
    frame = requestAnimationFrame(step);
    const gone = now - last;
    if (gone < 14) return;
    last = now;
    // On a phone the cards cover it further down the page, so it rests there.
    if (innerWidth < 768 && scrollY > innerHeight * .8) { seen = 0; return; }
    clock += Math.min(gone, 50) / 1800;
    draw();
    // Fewer points for a device that can't keep up, and a still picture for one that can't do that either.
    if (gone > 1000) { seen = 0; return; }
    if (seen === 0) slow = 0;
    if (gone > 45) slow++;
    if (++seen < 45) return;
    if (slow > 25) { if (room * share <= FEWEST) { cancelAnimationFrame(frame); return; } share /= 2; }
    seen = 0;
  };
  const move = (): void => { cancelAnimationFrame(frame); if (!calm.matches) { last = performance.now(); frame = requestAnimationFrame(step); } };
  const watch = new ResizeObserver(fit);
  watch.observe(canvas);
  calm.addEventListener("change", move);
  move();
  return () => { cancelAnimationFrame(frame); watch.disconnect(); calm.removeEventListener("change", move); };
}

/** Waves of drifting particles behind the start page. Decoration only: it stands still with reduced motion, and without WebGL the light behind it is enough. */
export function Waves(): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!, calm = matchMedia("(prefers-reduced-motion: reduce)");
    let stop = start(canvas, calm);
    // Phones take the graphics away from apps in the background, and give them back later.
    const lost = (e: Event): void => { e.preventDefault(); stop?.(); stop = undefined; }, back = (): void => { stop = start(canvas, calm); };
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", back);
    return () => {
      canvas.removeEventListener("webglcontextlost", lost); canvas.removeEventListener("webglcontextrestored", back);
      stop?.(); canvas.getContext("webgl")?.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, []);
  return <canvas class="waves" ref={ref} aria-hidden="true" />;
}
