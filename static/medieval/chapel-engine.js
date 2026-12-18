// Lights the chapel painted by chapel-art.js and runs it through a postprocessing chain.
//
// Almost nothing in the chapel moves, so everything that stays the same is worked out once, when
// the window changes size ("baking"): the relief of the stone under each light, the glass, the
// light shafts and the fringing of the lens. A frame then only mixes the finished layers:
//
//   flames (a few small quads) -> quarter size: bloom and light shafts ("veil")
//   -> full size, one pass: layers + veil, filmic tone curve, colour grade, vignette, grain
import { paintChapel } from "./chapel-art.js";
import { CANDLES_PER_SIDE } from "./chapel-plan.js";
import * as shaders from "./chapel-shaders.js";

const FRAME_TIME = 1000 / 30;
const MAX_PIXELS = 1600 * 900;
const CANDLES = CANDLES_PER_SIDE * 2;
const DUST = 110;

// The same noise as in the shaders, rounded to the same 32 bits: it would flicker differently otherwise
const { fround } = Math;
const fract = (x) => fround(x - Math.floor(x));
const scale = [fround(123.34), fround(456.21)], shift = fround(45.32);
function hash(x, y) {
    x = fract(fround(x * scale[0]));
    y = fract(fround(y * scale[1]));
    const d = fround(fround(x * fround(x + shift)) + fround(y * fround(y + shift)));
    return fract(fround(fround(x + d) * fround(y + d)));
}
function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y);
    let u = x - i, v = y - j;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const low = hash(i, j) * (1 - u) + hash(i + 1, j) * u;
    return low * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}

const flameSize = (plan) => Math.max(6, plan.unit * 1.55);

function createRenderer(gl, state) {
    const { canvas } = gl;
    const deep = gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float");
    gl.bindVertexArray(gl.createVertexArray());

    // Compiled all at once and checked afterwards, so that the driver can work on them side by side
    const compiling = [];
    function program(vertex, fragment) {
        const p = gl.createProgram(), places = {};
        for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            gl.attachShader(p, shader);
        }
        gl.linkProgram(p);
        compiling.push(p);
        return { p, place: (name) => (name in places ? places[name] : (places[name] = gl.getUniformLocation(p, name))) };
    }

    const { SCREEN, finish } = shaders;
    const programs = {
        material: program(SCREEN, shaders.MATERIAL),
        lighting: program(SCREEN, shaders.LIGHTING),
        fringe: program(SCREEN, shaders.FRINGE),
        shrink: program(SCREEN, shaders.SHRINK),
        shafts: program(SCREEN, shaders.SHAFTS),
        blur: program(SCREEN, shaders.BLUR),
        flame: program(shaders.FLAME_VERTEX(CANDLES), shaders.FLAME),
        bright: program(SCREEN, shaders.BRIGHT),
        beams: program(SCREEN, shaders.BEAMS),
        veil: program(SCREEN, shaders.VEIL),
        plain: program(SCREEN, finish()),
        plainFire: program(SCREEN, finish("FIRE")),
        lantern: program(SCREEN, finish("LANTERN")),
        lanternFire: program(SCREEN, finish("LANTERN", "FIRE")),
        speck: program(shaders.SPECK_VERTEX, finish("LANTERN", "FIRE", "SPECK")),
    };
    for (const p of compiling) {
        if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
            throw new Error(gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join("\n") || gl.getProgramInfoLog(p));
        }
    }

    function texture(width, height, source) {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        else if (deep) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
    }

    // For the finished layers: 8 bits on the sRGB curve, half the size of half floats
    function compact(width, height) {
        const t = texture(0, 0, new ImageData(1, 1));
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        return t;
    }

    function target(width, height, count = 1, create = texture) {
        width = Math.max(1, Math.round(width));
        height = Math.max(1, Math.round(height));
        const images = Array.from({ length: count }, () => create(width, height)), buffer = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
        images.forEach((image, i) => {
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, image, 0);
        });
        gl.drawBuffers(images.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
        return { image: images[0], images, buffer, width, height };
    }

    function free(...targets) {
        for (const { images, buffer } of targets) {
            images.forEach((image) => gl.deleteTexture(image));
            gl.deleteFramebuffer(buffer);
        }
    }

    // Uniforms are textures, numbers or flat arrays
    function use({ p, place }, into, uniforms) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, into ? into.buffer : null);
        gl.viewport(0, 0, into ? into.width : canvas.width, into ? into.height : canvas.height);
        gl.useProgram(p);
        let unit = 0;
        for (const name in uniforms) {
            const value = uniforms[name], at = place(name);
            if (at === null) continue;
            if (value instanceof WebGLTexture) {
                gl.activeTexture(gl.TEXTURE0 + unit);
                gl.bindTexture(gl.TEXTURE_2D, value);
                gl.uniform1i(at, unit++);
            }
            else if (typeof value === "number") gl.uniform1f(at, value);
            else if (name === "candles") gl.uniform4fv(at, value);
            else if (value.length === 3) gl.uniform3fv(at, value);
            else gl.uniform2fv(at, value);
        }
    }

    function pass(what, into, uniforms) {
        use(what, into, uniforms);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function blur(from, spare) {
        pass(programs.blur, spare, { image: from.image, way: [1 / from.width, 0] });
        pass(programs.blur, from, { image: spare.image, way: [0, 1 / from.height] });
    }

    const candles = new Float32Array(CANDLES * 4);
    let baked = null, live = null, fires = [];

    function bake(paintings, plan) {
        if (baked) free(...Object.values(baked), ...Object.values(live));
        const { width: w, height: h } = canvas, size = [plan.width, plan.height];
        const texel = [1 / w, 1 / h], narrow = plan.narrow ? 1 : 0;
        gl.disable(gl.BLEND);
        gl.disable(gl.SCISSOR_TEST);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        const stone = texture(0, 0, paintings.stone);
        const relief = texture(0, 0, paintings.height);
        const glass = texture(0, 0, paintings.glass);

        const hearth = [0, 1].flatMap((side) => {
            const { x, y } = plan.candles[side * CANDLES_PER_SIDE];
            return [x, y - plan.unit * 2];
        });
        const material = target(w, h, 2), lights = target(w, h, 3), layers = target(w, h, 3, compact);
        pass(programs.material, material, { stone, relief, size });
        pass(programs.lighting, lights, { base: material.images[0], facing: material.images[1], glass, size, hearth });
        pass(programs.fringe, layers, { a: lights.images[0], b: lights.images[1], c: lights.images[2] });

        const quarter = () => target(w / 4, h / 4);
        const [night, warm, panes] = lights.images.map((image) => {
            const small = quarter();
            pass(programs.shrink, small, { image, texel });
            return small;
        });
        const [left, right] = [0, 1].map((side) => {
            const shaft = quarter();
            if (narrow && side) return shaft; // the rose window has a single shaft
            pass(programs.shafts, shaft, { glass, size, narrow, side });
            return shaft;
        });
        free(lights);
        [stone, relief, glass].forEach((t) => gl.deleteTexture(t));
        baked = { material, layers, night, warm, panes, left, right };
        live = {
            flames: target(w, h), spare: quarter(), near: quarter(), beams: quarter(), veil: quarter(),
            far: target(w / 12, h / 12), farSpare: target(w / 12, h / 12),
        };

        // Where the flames can reach, with room for the fringing
        const scale = w / plan.width, flame = flameSize(plan);
        fires = [0, 1].map((side) => {
            const group = plan.candles.slice(side * CANDLES_PER_SIDE, (side + 1) * CANDLES_PER_SIDE);
            const xs = group.map(({ x }) => x), ys = group.map(({ y }) => plan.height - y);
            const x0 = Math.max(0, Math.floor((Math.min(...xs) - flame * 1.6 - 6) * scale));
            const x1 = Math.min(w, Math.ceil((Math.max(...xs) + flame * 1.6 + 6) * scale));
            const y0 = Math.max(0, Math.floor((Math.min(...ys) - flame * 8 - 6) * scale));
            const y1 = Math.min(h, Math.ceil((Math.max(...ys) + flame * 4 + 6) * scale));
            return [x0, y0, x1 - x0, y1 - y0];
        });
    }

    // The picture without the part behind the board, which nobody can see
    function uncovered() {
        const { width: w, height: h } = canvas, { cover, plan } = state;
        if (!cover) return [[0, 0, w, h]];
        const scale = w / plan.width;
        const x0 = Math.ceil(cover.left * scale), x1 = Math.floor(cover.right * scale);
        const y0 = h - Math.floor(cover.bottom * scale), y1 = h - Math.ceil(cover.top * scale);
        return [[0, 0, w, y0], [0, y1, w, h - y1], [0, y0, x0, y1 - y0], [x1, y0, w - x1, y1 - y0]];
    }

    function render(time) {
        const { plan, altruism } = state, size = [plan.width, plan.height], pixels = [canvas.width, canvas.height];
        const burning = [0, 0];
        plan.candles.forEach(({ side, x, y, width }, i) => {
            candles.set([x, y - width * 0.15, state.lit[i], (i * 0.618) % 1], i * 4);
            burning[side] += state.lit[i];
        });
        const fire = burning.map((count, i) => (0.5 * Math.min(1, count) + count * 0.1)
            * (0.88 + 0.12 * noise(time * 5, i * 9) + 0.06 * Math.sin(time * 11 + i)));
        const bright = 0.85 + state.flare * 1.6;
        const glow = [
            bright * (1 + 0.9 * Math.max(0, altruism) - 0.45 * Math.max(0, -altruism)),
            bright * (1 + 0.9 * Math.max(0, -altruism) - 0.45 * Math.max(0, altruism)),
        ];
        const lantern = [state.lantern.x, state.lantern.y, state.lantern.power];
        const [night, warm, panes] = baked.layers.images, [base, facing] = baked.material.images;

        gl.bindFramebuffer(gl.FRAMEBUFFER, live.flames.buffer);
        gl.enable(gl.SCISSOR_TEST);
        gl.clearColor(0, 0, 0, 0);
        for (const area of fires) {
            gl.scissor(...area);
            gl.clear(gl.COLOR_BUFFER_BIT);
        }
        gl.disable(gl.SCISSOR_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        use(programs.flame, live.flames, { facing, size, time, candles, flame: flameSize(plan) });
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, CANDLES);
        gl.disable(gl.BLEND);

        pass(programs.bright, live.near, {
            night: baked.night.image, warm: baked.warm.image, panes: baked.panes.image, flames: live.flames.image,
            base, facing, size, glow, fire, lantern, time, texel: [1 / canvas.width, 1 / canvas.height],
        });
        blur(live.near, live.spare);
        pass(programs.shrink, live.far, { image: live.near.image, texel: [1 / live.near.width, 1 / live.near.height] });
        blur(live.far, live.farSpare);
        blur(live.far, live.farSpare);
        pass(programs.beams, live.beams, {
            left: baked.left.image, right: baked.right.image, size, glow, time, narrow: plan.narrow ? 1 : 0,
        });
        blur(live.beams, live.spare);
        pass(programs.veil, live.veil, {
            beams: live.beams.image, near: live.near.image, far: live.far.image, flare: state.flare,
        });

        const picture = {
            night, warm, panes, veil: live.veil.image, flames: live.flames.image, base, facing,
            size, pixels, glow, fire, lantern, time, flare: state.flare, dim: state.dim,
        };
        const carried = state.lantern.power > 0;
        use(carried ? programs.lantern : programs.plain, null, picture);
        gl.enable(gl.SCISSOR_TEST);
        for (const area of uncovered()) {
            gl.scissor(...area);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        use(carried ? programs.lanternFire : programs.plainFire, null, picture);
        for (const area of fires) {
            gl.scissor(...area);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        gl.disable(gl.SCISSOR_TEST);
        use(programs.speck, null, picture);
        gl.drawArrays(gl.POINTS, 0, DUST);
    }

    return { bake, render };
}

const approach = (value, goal, rate) => (Math.abs(goal - value) < 0.002 ? goal : value + (goal - value) * rate);
const soon = globalThis.requestAnimationFrame?.bind(globalThis) ?? ((f) => setTimeout(() => f(performance.now()), 4));

// Draws on the canvas what the page tells it through receive(). Without WebGL it shows the
// painting as it is, or returns null when it may not.
export function createEngine(canvas, { paintWithoutGL }) {
    const state = {
        plan: null, cover: null, still: false,
        altruism: 0, altruismGoal: 0,
        flare: 0,
        dim: 1, dimGoal: 1,
        lit: new Float32Array(CANDLES),
        litGoal: new Float32Array(CANDLES),
        lantern: { x: 0, y: 0, power: 0, goal: 0 },
    };
    let gl, draw, ratio = 1, lastFrame = 0, scheduled = false, quality = 1, slowness = 0;

    function open() {
        try {
            gl = canvas.getContext("webgl2", {
                alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power",
            });
            draw = gl ? createRenderer(gl, state) : null;
        }
        catch (error) {
            console.warn("The chapel is shown without effects:", error);
            draw = null;
            if (!paintWithoutGL) return;
            const plain = canvas.cloneNode();
            canvas.replaceWith(plain);
            canvas = plain;
        }
    }
    open();
    if (!draw && !paintWithoutGL) return null;
    canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); draw = null; });
    canvas.addEventListener("webglcontextrestored", () => { open(); build(); });

    function build() {
        const { plan } = state;
        if (!plan) return;
        const { width, height } = plan;
        const scale = quality * Math.min(ratio, 1.5, Math.sqrt(MAX_PIXELS / (width * height)));
        const paintings = paintChapel(plan, scale);
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        if (draw) draw.bake(paintings, plan);
        else {
            // No WebGL: show the painting itself, dimmed
            const c = canvas.getContext("2d");
            c.drawImage(paintings.stone, 0, 0);
            c.fillStyle = "rgba(8,9,20,.72)";
            c.fillRect(0, 0, canvas.width, canvas.height);
            c.globalCompositeOperation = "lighter";
            c.drawImage(paintings.glass, 0, 0);
        }
        request();
    }

    function step(seconds) {
        const ease = (speed) => (state.still ? 1 : 1 - Math.exp(-seconds * speed));
        state.altruism = approach(state.altruism, state.altruismGoal, ease(1.6));
        state.dim = approach(state.dim, state.dimGoal, ease(1.2));
        state.flare = approach(state.flare, 0, ease(0.8));
        for (let i = 0; i < CANDLES; i++) state.lit[i] = approach(state.lit[i], state.litGoal[i], ease(3));
        state.lantern.power = approach(state.lantern.power, state.lantern.goal, ease(4));
    }

    // Paints fewer pixels when the computer keeps missing frames. Long pauses are not slowness.
    function adapt(interval) {
        if (interval > 1000) return;
        slowness = Math.max(0, slowness + (interval > FRAME_TIME * 1.8 ? 1 : -2));
        if (slowness < 45 || quality < 0.5) return;
        slowness = 0;
        quality *= 0.75;
        build();
    }

    function frame(now) {
        scheduled = false;
        if (!draw || !state.plan) return;
        if (state.still) {
            step(0);
            draw.render(4);
            return;
        }
        if (now - lastFrame < FRAME_TIME - 2) {
            request();
            return;
        }
        adapt(now - lastFrame);
        step(Math.min(0.25, (now - lastFrame) / 1000));
        lastFrame = now;
        draw.render((now / 1000) % 3600);
        // Sleep until shortly before the next frame is due, rather than waking for every refresh
        scheduled = true;
        setTimeout(() => soon(frame), FRAME_TIME * 0.7);
    }

    function request() {
        if (scheduled || !draw) return;
        scheduled = true;
        soon(frame);
    }

    function receive(message) {
        if (message.type === "build") {
            state.plan = message.plan;
            state.cover = message.cover;
            ratio = message.ratio;
            build();
        }
        else if (message.type === "state") {
            if ("cover" in message) state.cover = message.cover;
            if ("still" in message) state.still = message.still;
            if ("altruism" in message) state.altruismGoal = message.altruism;
            if ("dim" in message) state.dimGoal = message.dim;
            if (message.lit) state.litGoal.set(message.lit);
        }
        else if (message.type === "flare") state.flare = Math.max(state.flare, message.amount);
        else if (message.type === "lantern") {
            const { x = state.lantern.x, y = state.lantern.y, goal } = message;
            Object.assign(state.lantern, { x, y, goal });
        }
        request();
    }

    return { receive };
}
