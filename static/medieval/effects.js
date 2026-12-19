// Effects drawn over the page. The game announces what happened with two events on window:
//
//   ntf:move      { to, colour, captured, score, delta }
//   ntf:gameover  { result, winner }
//
// A captured piece was a sacrifice, so it gains a halo and ascends to its own king on the
// altruism bar. Whichever side a move was altruistic for is given light, and a votive candle.
import "./parchment.js";
import * as sanctuary from "./sanctuary.js";

const stillness = matchMedia("(prefers-reduced-motion: reduce)");
const imageRoot = new URL("../img/", import.meta.url).href;
// How many times faster than first drawn the effects play: they must not lag behind the game
const PACE = 1.9;
const TAU = Math.PI * 2;
const random = (low, high) => low + Math.random() * (high - low);
const centre = (element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2, width };
};

const canvas = document.createElement("canvas");
canvas.className = "graces";
canvas.setAttribute("aria-hidden", "true");
canvas.hidden = true;
document.body.append(canvas);
const context = canvas.getContext("2d");
let things = [], running = false, last = 0, ratio = 1, view = null;

// The canvas is only shown while there is something on it, and covers only the part of the window
// where that is: everything under it is put together again on every refresh of the screen.
function show(left, top, right, bottom) {
    ratio = Math.min(devicePixelRatio || 1, 2);
    view = { left, top, right, bottom };
    const width = right - left, height = bottom - top;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    Object.assign(canvas.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
}
addEventListener("resize", () => { view = null; });

// Changes the size only now and then, as that takes some time too
function fit() {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const { x, y, size, area = [x - size, y - size, x + size, y + size] } of things) {
        left = Math.min(left, area[0]); top = Math.min(top, area[1]);
        right = Math.max(right, area[2]); bottom = Math.max(bottom, area[3]);
    }
    const within = (low, value, high) => Math.max(low, Math.min(high, value));
    left = within(0, left, innerWidth - 1); right = within(left + 1, right, innerWidth);
    top = within(0, top, innerHeight - 1); bottom = within(top + 1, bottom, innerHeight);
    const fits = view && left >= view.left && top >= view.top && right <= view.right && bottom <= view.bottom;
    if (fits && (right - left + 160) * (bottom - top + 160) * 2.5 > (view.right - view.left) * (view.bottom - view.top)) return;
    show(Math.max(0, Math.floor(left - 80)), Math.max(0, Math.floor(top - 80)),
        Math.min(innerWidth, Math.ceil(right + 80)), Math.min(innerHeight, Math.ceil(bottom + 80)));
}

// The part of the window around some points
const around = (margin, ...points) => [
    Math.min(...points.map(({ x }) => x)) - margin, Math.min(...points.map(({ y }) => y)) - margin,
    Math.max(...points.map(({ x }) => x)) + margin, Math.max(...points.map(({ y }) => y)) + margin,
];

// Glowing marks are painted once and then stamped
function sprite(paint) {
    const image = document.createElement("canvas");
    image.width = image.height = 64;
    const c = image.getContext("2d");
    c.translate(32, 32);
    paint(c);
    return image;
}
function glow(c, inner, outer) {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 32);
    g.addColorStop(0, inner); g.addColorStop(0.18, inner);
    g.addColorStop(0.35, outer); g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g;
    c.fillRect(-32, -32, 64, 64);
}
const MOTE = sprite((c) => glow(c, "rgba(255,244,205,1)", "rgba(255,164,48,.38)"));
const HEART = sprite((c) => {
    glow(c, "rgba(255,150,60,.35)", "rgba(255,90,40,.22)");
    c.scale(1.35, 1.35);
    c.fill(new Path2D("M0 9C-13 0-11-10-5-10-2-10 0-8 0-5 0-8 2-10 5-10 11-10 13 0 0 9Z"));
    c.fillStyle = "#ffcf6b";
    c.fill(new Path2D("M0 9C-13 0-11-10-5-10-2-10 0-8 0-5 0-8 2-10 5-10 11-10 13 0 0 9Z"));
});

function add(thing) {
    things.push({ age: 0, ...thing });
    if (!running) {
        running = true;
        canvas.hidden = false;
        last = performance.now();
        requestAnimationFrame(frame);
    }
}

function frame(now) {
    const passed = Math.min(0.1, (now - last) / 1000);
    last = now;
    fit();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.setTransform(ratio, 0, 0, ratio, -view.left * ratio, -view.top * ratio);
    const current = things;
    things = [];
    for (const thing of current) {
        const seconds = passed * (thing.pace ?? PACE);
        thing.age += seconds;
        if (thing.age < 0) { things.push(thing); continue; }
        const t = Math.min(1, thing.age / thing.life);
        thing.draw(thing, t, seconds);
        if (t < 1) things.push(thing);
        else thing.done?.();
    }
    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
    if (things.length) requestAnimationFrame(frame);
    else {
        running = false;
        canvas.hidden = true;
        view = null;
    }
}

function stamp(image, x, y, size, alpha) {
    context.globalCompositeOperation = "lighter";
    context.globalAlpha = Math.max(0, Math.min(1, alpha));
    context.drawImage(image, x - size / 2, y - size / 2, size, size);
}

function drift(thing, t, seconds) {
    thing.vx *= 1 - seconds * 1.6;
    thing.vy = thing.vy * (1 - seconds * 1.6) - 26 * seconds;
    thing.x += (thing.vx + Math.sin(thing.age * 4 + thing.phase) * 9) * seconds;
    thing.y += thing.vy * seconds;
    stamp(thing.image, thing.x, thing.y, thing.size * (1 - t * 0.5), (1 - t) * (0.75 + 0.25 * Math.sin(thing.age * 17 + thing.phase)));
}

function mote(x, y, speed, options) {
    const angle = random(0, TAU), v = speed * Math.sqrt(Math.random());
    add({
        x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, phase: random(0, TAU),
        image: MOTE, size: random(6, 18), life: random(0.7, 1.7), draw: drift, ...options,
    });
}

// How many motes to shed, so that a trail is as dense on any screen
const shed = (rate, seconds) => Math.floor(rate * seconds + Math.random());

function burst({ x, y }, count, speed = 130) {
    if (stillness.matches) return;
    for (let i = 0; i < count; i++) {
        mote(x, y, speed, i % 6 ? {} : { image: HEART, size: random(16, 26), life: random(1.2, 2) });
    }
}

const curve = (a, b, c, t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;
const ease = (t) => t * t * (3 - 2 * t);

// A spark that flies along a curve, shedding light
function spark(from, to, options) {
    const bend = { x: (from.x + to.x) / 2 + random(-90, 90), y: Math.min(from.y, to.y) - random(10, 90) };
    add({
        life: random(0.8, 1.2), size: random(14, 24), area: around(40, from, bend, to),
        draw(thing, t, seconds) {
            const k = ease(t);
            const x = curve(from.x, bend.x, to.x, k), y = curve(from.y, bend.y, to.y, k);
            stamp(MOTE, x, y, thing.size * (1.1 - t * 0.4), Math.min(1, t * 6));
            for (let i = shed(30, seconds); i > 0; i--) mote(x, y, 14, { size: random(4, 10), life: random(0.3, 0.7) });
        },
        ...options,
    });
}

function ring({ x, y }, reach) {
    add({
        life: 0.9, area: around(reach + 4, { x, y }),
        draw(_, t) {
            context.globalCompositeOperation = "lighter";
            context.globalAlpha = (1 - t) * 0.8;
            context.strokeStyle = "#ffca62";
            context.lineWidth = 3 * (1 - t) + 0.5;
            context.beginPath();
            context.arc(x, y, reach * (0.2 + 0.8 * (1 - (1 - t) ** 3)), 0, TAU);
            context.stroke();
        },
    });
}

(window.requestIdleCallback ?? setTimeout)(() => {
    // Made ready beforehand, as the first drawing takes the longest
    show(0, 0, 400, 400);
    for (const image of [MOTE, HEART]) stamp(image, 0, 0, 20, 1);
    context.clearRect(0, 0, canvas.width, canvas.height);
    view = null;
});

// The captured piece, haloed, on its way up
function ascend(piece, from, to, size, done) {
    const image = new Image();
    image.src = `${imageRoot}chesspieces/wikipedia/${piece}.png`;
    const rise = { x: from.x + (to.x - from.x) * 0.15, y: from.y - size * 2.4 };
    add({
        life: 1.7, done, area: around(size * 1.6, from, rise, to),
        draw(_, t, seconds) {
            const k = ease(t);
            const x = curve(from.x, rise.x, to.x, k), y = curve(from.y, rise.y, to.y, k);
            const s = size * (1 - 0.55 * k), shown = Math.min(1, (1 - t) * 5);
            stamp(MOTE, x, y, s * 3, 0.5 * shown);
            context.globalCompositeOperation = "source-over";
            context.globalAlpha = 0.85 * shown;
            if (image.complete && image.naturalWidth) context.drawImage(image, x - s / 2, y - s / 2, s, s);
            context.globalCompositeOperation = "lighter";
            context.globalAlpha = Math.min(1, t * 5) * shown;
            for (const [width, tint] of [[s * 0.16, "rgba(255,150,30,.35)"], [s * 0.06, "#ffdc7c"]]) {
                context.strokeStyle = tint;
                context.lineWidth = width;
                context.beginPath();
                context.ellipse(x, y - s * 0.52, s * 0.3, s * 0.09, 0, 0, TAU);
                context.stroke();
            }
            for (let i = shed(60, seconds); i > 0; i--) mote(x + random(-s, s) * 0.3, y + s * 0.3, 16, { size: random(4, 12), life: random(0.5, 1.1) });
        },
    });
}

// White first, as on the bar
const kings = document.querySelectorAll(".bar-king");

const chime = () => dispatchEvent(new CustomEvent("ntf:sound", { detail: "bless" }));

// The king receives the gift, then passes it on to a candle
function bless(side) {
    const king = kings[side];
    king.classList.remove("blessed");
    void king.offsetWidth; // restart the animation
    king.classList.add("blessed");
    chime();
    const place = centre(king);
    const candle = sanctuary.nextCandle(side);
    if (stillness.matches) { candle?.light(); return; }
    ring(place, place.width * 1.1);
    burst(place, 12, 80);
    if (candle) {
        spark(place, candle, {
            life: 1.3, size: 30,
            done: () => { candle.light(); burst(candle, 8, 50); },
        });
    }
}

// Online, after a move of the other player or on returning to a game
addEventListener("ntf:score", ({ detail }) => sanctuary.setAltruism(detail));

addEventListener("ntf:move", ({ detail }) => {
    const { to, colour, captured, score, delta } = detail;
    sanctuary.setAltruism(score);
    if (!kings.length) return;

    const square = document.querySelector(`#myBoard .square-${to}`);
    const from = square ? centre(square) : { x: innerWidth / 2, y: innerHeight / 2, width: 60 };
    const favoured = delta > 0 ? 0 : 1;
    const gift = Math.abs(delta) >= 0.15; // more than a check
    if (gift) sanctuary.flare(Math.min(0.55, 0.12 + Math.abs(delta) * 0.1));

    const owner = colour === "w" ? 1 : 0; // of the captured piece
    if (captured) {
        if (stillness.matches) { if (gift) bless(favoured); return; }
        burst(from, 16, 100);
        ascend((owner ? "b" : "w") + captured.toUpperCase(), from, centre(kings[owner]), from.width, () => {
            if (gift && favoured === owner) bless(owner);
            else chime();
        });
    }
    // Also if a pawn is taken en passant, or promotes by taking a piece
    if (gift && !(captured && favoured === owner)) {
        if (stillness.matches) { bless(favoured); return; }
        ring(from, from.width * 1.3);
        burst(from, 24, 140);
        const king = centre(kings[favoured]);
        for (let i = 0; i < 7; i++) spark(from, king, { age: -i * 0.07, done: i === 6 ? () => bless(favoured) : undefined });
    }
});

addEventListener("ntf:gameover", ({ detail: { result, winner } }) => {
    if (result !== "a") {
        sanctuary.dim(0.6);
        return;
    }
    // Won by altruism: the chapel fills with light
    sanctuary.lightAll(winner === "White" ? 0 : 1);
    sanctuary.flare(1.6);
    if (stillness.matches) return;
    const { x, y } = { x: innerWidth / 2, y: innerHeight * 0.45 };
    ring({ x, y }, Math.max(innerWidth, innerHeight) * 0.6);
    burst({ x, y }, 70, 520);
    for (let i = 0; i < 130; i++) {
        add({
            pace: 1.2, age: -random(0.2, 5), x: random(0, innerWidth), y: -20, vx: 0, vy: random(50, 130), phase: random(0, TAU),
            image: i % 3 ? MOTE : HEART, size: random(10, 26), life: random(3.5, 6),
            draw(thing, t, seconds) {
                thing.x += Math.sin(thing.age * 1.6 + thing.phase) * 26 * seconds;
                thing.y += thing.vy * seconds;
                stamp(thing.image, thing.x, thing.y, thing.size, Math.min(1, t * 8) * (1 - t));
            },
        });
    }
}, { once: true }); // online, the player who ended the game hears of it twice

// Buttons give off a little light
for (const button of document.querySelectorAll(".btn")) {
    button.addEventListener("pointerenter", ({ pointerType }) => {
        if (pointerType === "touch" || stillness.matches) return;
        const { left, right, top, bottom } = button.getBoundingClientRect();
        for (let i = 0; i < 9; i++) {
            mote(random(left, right), Math.random() < 0.5 ? top : bottom, 18, { size: random(5, 11), life: random(0.6, 1.2) });
        }
    });
    button.addEventListener("click", () => {
        burst(centre(button), 18, 170);
        sanctuary.flare(0.3);
    });
}
