// The shaders of chapel-engine.js. uv starts at the bottom left; p is in CSS pixels from the top left.

const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

const LIT = `
vec3 lit(vec3 n, vec2 p, vec2 at, float z, float reach, vec3 tint) {
    vec3 d = vec3(at - p, z);
    float fall = 1. / (1. + dot(d, d) / (reach * reach));
    return tint * max(dot(n, normalize(d)), 0.) * fall * fall;
}
vec3 carried(vec3 n, vec2 p, vec2 size, vec3 lantern) {
    float reach = min(size.x, size.y);
    return lit(n, p, lantern.xy, reach * .1, reach * .2, vec3(1.5, .72, .26) * lantern.z);
}`;

const CLOUD = `
float cloud(vec2 p, float time) { return .72 + .5 * noise(p * .006 + vec2(time * .12, time * .05)); }`;

const HEAD = `#version 300 es
precision highp float;
in vec2 uv;`;

export const SCREEN = `#version 300 es
out vec2 uv;
void main() {
    uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(uv * 2. - 1., 0., 1.);
}`;

// ---- Once per window size ----

// The material of the walls: its colour, and the direction each point faces (alpha: candle wax)
export const MATERIAL = `${HEAD}${NOISE}
layout(location = 0) out vec4 base;
layout(location = 1) out vec4 facing;
uniform sampler2D stone, relief;
uniform vec2 size;
void main() {
    vec2 p = vec2(uv.x, 1. - uv.y) * size;
    vec2 e = 1.2 / size;
    vec4 r = texture(relief, uv);
    float dx = texture(relief, uv + vec2(e.x, 0)).r - texture(relief, uv - vec2(e.x, 0)).r;
    float dy = texture(relief, uv - vec2(0, e.y)).r - texture(relief, uv + vec2(0, e.y)).r;
    float rough = noise(p * .05) * .6 + noise(p * .17) * .3 + noise(p * .7) * .2;
    float bump = (noise(p * .35 + vec2(1.2, 0)) - noise(p * .35)) * .5 * (1. - r.g);
    facing = vec4(normalize(vec3(-dx * 2.6 + bump, -dy * 2.6 + bump * .6, 1.)), r.g);
    base = vec4(pow(texture(stone, uv).rgb, vec3(2.2)) * mix(.5 + rough * .8, 1., r.g), 1.);
}`;

// The walls by night, by candle light (alpha: how much of it comes from the left), and the glass
export const LIGHTING = `${HEAD}${NOISE}${LIT}
layout(location = 0) out vec4 night;
layout(location = 1) out vec4 warm;
layout(location = 2) out vec4 panes;
uniform sampler2D base, facing, glass;
uniform vec2 size, hearth[2];
void main() {
    vec2 p = vec2(uv.x, 1. - uv.y) * size;
    float reach = min(size.x, size.y);
    vec3 b = texture(base, uv).rgb, n = texture(facing, uv).xyz;
    night = vec4(b * (vec3(.035, .045, .085) * (1.2 - uv.y * .3)
        + lit(n, p, vec2(size.x * .5, -reach * .3), reach * .5, reach * .9, vec3(.16, .2, .4))), 0.);
    float l = lit(n, p, hearth[0], reach * .13, reach * .42, vec3(1)).x;
    float r = lit(n, p, hearth[1], reach * .13, reach * .42, vec3(1)).x;
    warm = vec4(b * vec3(3.6, 1.6, .5) * (l + r), l / max(l + r, 1e-6));
    panes = vec4(pow(texture(glass, uv).rgb, vec3(2.2)) * (.75 + .5 * noise(p * .12)), 0.);
}`;

// Colours drift apart towards the corners, as through an old lens. Marks where there is glass.
export const FRINGE = `${HEAD}
layout(location = 0) out vec4 night;
layout(location = 1) out vec4 warm;
layout(location = 2) out vec4 panes;
uniform sampler2D a, b, c;
vec4 split(sampler2D t, vec2 f) {
    vec4 middle = texture(t, uv);
    return vec4(texture(t, uv + f).r, middle.g, texture(t, uv - f).b, middle.a);
}
void main() {
    vec2 off = uv - .5;
    vec2 f = off * dot(off, off) * .008;
    // Stored with 8 bits, so scaled to use the whole range. finish() scales them back.
    night = split(a, f) * vec4(vec3(2), 1);
    warm = split(b, f) * vec4(vec3(.3125), 1);
    panes = split(c, f) * vec4(vec3(.8), 1);
    night.a = dot(panes.rgb, vec3(1)) > 0. ? 1. : 0.;
}`;

export const SHAFTS = `${HEAD}${NOISE}
out vec4 color;
uniform sampler2D glass;
uniform vec2 size;
uniform float narrow, side;
void main() {
    float ratio = size.y / size.x;
    vec2 way = narrow > .5 ? vec2((.5 - uv.x) * .5, .55) : vec2((side < .5 ? -.42 : .42) * ratio, .62);
    vec3 sum = vec3(0);
    float jitter = hash(uv * 731.);
    for (int i = 0; i < 30; i++) {
        float t = (float(i) + jitter) / 30.;
        vec2 s = uv + way * t;
        bool outside = s.x < 0. || s.x > 1. || s.y > 1. || (narrow < .5 && (s.x < .5 ? 0. : 1.) != side);
        vec3 g = textureLod(glass, s, 0.).rgb;
        sum += outside ? vec3(0) : g * g * (1. - t) * (1. - t);
    }
    color = vec4(sum / 30., 1.);
}`;

// ---- Every frame ----

// Averages 4 by 4 pixels
export const SHRINK = `${HEAD}
out vec4 color;
uniform sampler2D image;
uniform vec2 texel;
void main() {
    color = (texture(image, uv + texel * vec2(-1, -1)) + texture(image, uv + texel * vec2(1, -1))
           + texture(image, uv + texel * vec2(-1, 1)) + texture(image, uv + texel * vec2(1, 1))) * .25;
}`;

export const BLUR = `${HEAD}
out vec4 color;
uniform sampler2D image;
uniform vec2 way;
void main() {
    vec3 c = texture(image, uv).rgb * .1964826;
    c += (texture(image, uv + way * 1.4117647).rgb + texture(image, uv - way * 1.4117647).rgb) * .2969069;
    c += (texture(image, uv + way * 3.2941176).rgb + texture(image, uv - way * 3.2941176).rgb) * .0944704;
    c += (texture(image, uv + way * 5.1764706).rgb + texture(image, uv - way * 5.1764706).rgb) * .0103814;
    color = vec4(c, 1.);
}`;

// One quad per candle, in units of the size of a flame
export const FLAME_VERTEX = (count) => `#version 300 es
uniform vec2 size;
uniform float flame;
uniform vec4 candles[${count}];
out vec2 d;
flat out vec2 candle;
void main() {
    vec4 c = candles[gl_InstanceID];
    d = mix(vec2(-1.6, -3.6), vec2(1.6, 8.), vec2(gl_VertexID & 1, gl_VertexID >> 1));
    candle = c.zw;
    vec2 at = (c.xy + d * flame) / size;
    gl_Position = c.z < .01 ? vec4(2, 2, 0, 1) : vec4(at.x * 2. - 1., 1. - at.y * 2., 0., 1.);
}`;

export const FLAME = `#version 300 es
precision highp float;
in vec2 d;
flat in vec2 candle;
out vec4 color;
uniform sampler2D facing;
uniform float time;${NOISE}
void main() {
    float lit = candle.x, seed = candle.y;
    float wax = texelFetch(facing, ivec2(gl_FragCoord.xy), 0).a;
    vec3 c = wax * vec3(1.3, .5, .12) * exp(-max(d.y, 0.) * .55) * step(abs(d.x), 1.2) * lit;
    float t = (-d.y - .1) / (3.3 * lit * (.9 + .16 * noise(vec2(time * 7., seed * 31.))));
    if (t >= 0. && t <= 1.) {
        float x = abs(d.x - (noise(vec2(time * 2.4, seed * 17.)) - .5) * t * t * 1.3);
        float wide = 1.75 * sqrt(t) * (1. - t) * lit;
        float body = smoothstep(wide, wide * .35, x);
        float core = smoothstep(wide * .7, 0., x) * smoothstep(1., .25, t);
        c += body * mix(vec3(2.2, .62, .08), vec3(4.2, 3., 1.5), core) * smoothstep(0., .16, t);
        c += body * vec3(.05, .16, .7) * smoothstep(.2, 0., t);
    }
    color = vec4(c, 1.);
}`;

// What is bright enough to bloom, at a quarter of the size
export const BRIGHT = `${HEAD}${NOISE}${LIT}${CLOUD}
out vec4 color;
uniform sampler2D night, warm, panes, flames, base, facing;
uniform vec2 size, glow, fire, texel;
uniform vec3 lantern;
uniform float time;
void main() {
    vec2 p = vec2(uv.x, 1. - uv.y) * size;
    vec4 w = texture(warm, uv);
    vec3 c = texture(night, uv).rgb + w.rgb * mix(fire.y, fire.x, w.a);
    c += texture(panes, uv).rgb * mix(glow.x, glow.y, smoothstep(.49, .51, uv.x)) * cloud(p, time);
    c += (texture(flames, uv + texel * vec2(-1, -1)).rgb + texture(flames, uv + texel * vec2(1, -1)).rgb
        + texture(flames, uv + texel * vec2(-1, 1)).rgb + texture(flames, uv + texel * vec2(1, 1)).rgb) * .25;
    if (lantern.z > 0.) c += texture(base, uv).rgb * carried(texture(facing, uv).xyz, p, size, lantern);
    float peak = max(c.r, max(c.g, c.b));
    color = vec4(c * max(peak - .5, 0.) / max(peak, 1e-4), 1.);
}`;

// The shafts of light, rippling as if clouds went by. Blurred afterwards.
export const BEAMS = `${HEAD}${NOISE}
out vec4 color;
uniform sampler2D left, right;
uniform vec2 size, glow;
uniform float time, narrow;
void main() {
    vec3 c = narrow > .5
        ? texture(left, uv).rgb * mix(glow.x, glow.y, uv.x)
        : texture(left, uv).rgb * glow.x + texture(right, uv).rgb * glow.y;
    float across = uv.x + (uv.x < .5 ? -1. : 1.) * (1. - uv.y) * .4 * size.y / size.x;
    c *= .55 + .9 * noise(vec2(across * 26., time * .16)) * noise(vec2(across * 9. + 4., time * .07)) * 1.6;
    color = vec4(c, 1.);
}`;

// Everything soft that lies over the picture: the shafts of light and the bloom
export const VEIL = `${HEAD}
out vec4 color;
uniform sampler2D beams, near, far;
uniform float flare;
void main() {
    color = vec4(texture(beams, uv).rgb * (1.15 + flare)
        + texture(near, uv).rgb * .55 + texture(far, uv).rgb * (.8 + flare * .8), 1.);
}`;

// Dust in the air: points just large enough for a grain and its fringes
export const SPECK_VERTEX = `#version 300 es
uniform vec2 size, pixels;
uniform float time;
flat out vec2 grainAt, fringe;
flat out float grainSize, glimmer;
float h(float n) { return fract(sin(n * 91.345) * 47453.5453); }
void main() {
    float i = float(gl_VertexID), life = h(i + .7);
    float rise = fract(h(i) + time * (.004 + .012 * life));
    vec2 place = vec2(h(i + .3) + sin(time * (.1 + life * .25) + i) * .025, rise * 1.1 - .05), off = place - .5;
    grainAt = place * pixels;
    grainSize = (1.2 + 3.4 * h(i + .5) * h(i + .9)) * pixels.x / size.x * 1.4;
    fringe = off * dot(off, off) * .008 * pixels;
    glimmer = (.25 + .75 * pow(.5 + .5 * sin(time * (.5 + life) + i * 3.), 2.)) * sin(rise * 3.14159);
    gl_Position = vec4(place * 2. - 1., 0., 1.);
    gl_PointSize = max(grainSize, 1.) + 2. * max(abs(fringe.x), abs(fringe.y)) + 1.;
}`;

// The finished picture. FIRE is for the areas around the candles, LANTERN for when there is a
// pointer on the page, and SPECK for the grains of dust, which replace the few pixels they cover.
export const finish = (...features) => `#version 300 es
${features.map((name) => `#define ${name}`).join("\n")}
precision highp float;
out vec4 color;${NOISE}${LIT}${CLOUD}
uniform sampler2D night, warm, panes, veil, flames, base, facing;
uniform vec2 size, pixels, glow, fire;
uniform vec3 lantern;
uniform float time, flare, dim;
#ifdef SPECK
flat in vec2 grainAt, fringe;
flat in float grainSize, glimmer;
float grain(vec2 away) {
    return pow(max(1. - length(gl_FragCoord.xy + away - grainAt) * 2. / grainSize, 0.), 1.6);
}
#endif
vec3 film(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main() {
    ivec2 here = ivec2(gl_FragCoord.xy);
    vec2 uv = gl_FragCoord.xy / pixels, off = uv - .5, p = vec2(uv.x, 1. - uv.y) * size;
    float edge = dot(off, off);

    vec4 n = texelFetch(night, here, 0), w = texelFetch(warm, here, 0);
    vec3 c = n.rgb * .5 + w.rgb * 3.2 * mix(fire.y, fire.x, w.a);
    if (n.a > 0.) c += texelFetch(panes, here, 0).rgb * 1.25 * mix(glow.x, glow.y, smoothstep(.49, .51, uv.x)) * cloud(p, time);
#ifdef LANTERN
    c += texelFetch(base, here, 0).rgb * carried(texelFetch(facing, here, 0).xyz, p, size, lantern);
#endif
#ifdef FIRE
    vec2 f = off * edge * .008;
    c += vec3(textureLod(flames, uv + f, 0.).r, texelFetch(flames, here, 0).g, textureLod(flames, uv - f, 0.).b);
#endif
#ifdef SPECK
    c += vec3(1., .66, .28) * vec3(grain(fringe), grain(vec2(0)), grain(-fringe)) * glimmer * .85;
#endif
    c += textureLod(veil, uv, 0.).rgb;
    if (flare > 0.) c += vec3(1., .62, .22) * flare * .16 * exp(-edge * 5.);

    c = film(c * dim * 1.15);
    float luma = dot(c, vec3(.3, .59, .11));
    c = mix(c, c * mix(vec3(.82, .9, 1.22), vec3(1.1, 1., .84), smoothstep(.02, .5, luma)), .8);
    c *= 1. - smoothstep(.12, .62, edge) * .72;
    c = pow(c, vec3(1. / 2.2));
    c += (hash(uv * size + fract(time) * 61.) - .5) * .035;
    color = vec4(c, 1.);
}`;
