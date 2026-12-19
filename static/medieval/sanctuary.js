// The page's side of the chapel. The chapel itself is drawn by chapel-engine.js, in a worker
// where the browser allows it.
//
// Candles are lit for altruistic acts, and each window glows with the altruism of its side
// (white on the left, black on the right).
import { layOut, CANDLES_PER_SIDE } from "./chapel-plan.js";

const CANDLES = CANDLES_PER_SIDE * 2;
const stillness = matchMedia("(prefers-reduced-motion: reduce)");
const lit = new Array(CANDLES).fill(0);

let plan = null, send = () => {}, altruism = 0, dimness = 1;

function createCanvas() {
    const canvas = document.createElement("canvas");
    canvas.className = "sanctuary";
    canvas.setAttribute("aria-hidden", "true");
    document.querySelector(".sanctuary")?.remove();
    document.body.prepend(canvas);
    return canvas;
}

async function openHere() {
    const { createEngine } = await import("./chapel-engine.js");
    send = createEngine(createCanvas(), { paintWithoutGL: true }).receive;
    update();
}

function open() {
    const canvas = createCanvas();
    if (!canvas.transferControlToOffscreen || !window.Worker) {
        openHere();
        return;
    }
    const worker = new Worker(new URL("./chapel-worker.js", import.meta.url), { type: "module" });
    const giveUp = () => {
        worker.onerror = worker.onmessage = null;
        worker.terminate();
        openHere();
    };
    worker.onerror = giveUp;
    worker.onmessage = giveUp; // it only ever reports that it failed
    const offscreen = canvas.transferControlToOffscreen();
    worker.postMessage({ type: "open", canvas: offscreen }, [offscreen]);
    send = (message) => worker.postMessage(message);
    update();
}

// The board and its frame, a little inside their edge: the chapel behind them need not be drawn
function findCover() {
    const frame = document.querySelector(".board_frame")?.getBoundingClientRect();
    if (!frame || frame.width < 20 || frame.top < 0 || frame.left < 0) return null;
    return { left: frame.left + 5, top: frame.top + 5, right: frame.right - 5, bottom: frame.bottom - 5 };
}

// Everything the engine has to know, for when it starts and when the window changes
function update() {
    const { innerWidth: width, innerHeight: height } = window;
    if (!width || !height) return;
    const stage = document.querySelector("[data-stage]");
    plan = layOut(width, height, stage ? stage.offsetWidth : width * 0.45);
    send({ type: "state", still: stillness.matches, altruism, dim: dimness, lit });
    send({ type: "build", plan, cover: findCover(), ratio: devicePixelRatio || 1 });
}

const first = Number(document.body.dataset.candles ?? 1);
for (let i = 0; i < CANDLES; i++) lit[i] = i % CANDLES_PER_SIDE < first ? 1 : 0;
open();

let timer;
addEventListener("resize", () => {
    send({ type: "state", cover: null }); // the board moves at once, the chapel a little later
    clearTimeout(timer);
    timer = setTimeout(update, 150);
});
stillness.addEventListener("change", () => send({ type: "state", still: stillness.matches }));

// The visitor carries a lantern
addEventListener("pointermove", ({ clientX: x, clientY: y, pointerType }) => {
    if (pointerType === "touch" || stillness.matches) return;
    send({ type: "lantern", x, y, goal: 1 });
}, { passive: true });
document.documentElement.addEventListener("pointerleave", () => send({ type: "lantern", goal: 0 }));

// Score from -10 (black) to 10 (white)
export function setAltruism(score) {
    altruism = Math.max(-1, Math.min(1, score / 10));
    send({ type: "state", altruism });
}

// The next unlit candle of a side (0: white, 1: black), or null when all of them burn
export function nextCandle(side) {
    const index = lit.findIndex((value, i) => !value && Math.floor(i / CANDLES_PER_SIDE) === side);
    if (index === -1 || !plan) return null;
    const { x, y } = plan.candles[index];
    lit[index] = 0.001; // reserved until the spark arrives
    return { x, y, light: () => {
        lit[index] = 1;
        send({ type: "state", lit });
        dispatchEvent(new CustomEvent("ntf:sound", { detail: "candle" }));
    } };
}

export function lightAll(side) {
    for (let i = 0; i < CANDLES; i++) if (Math.floor(i / CANDLES_PER_SIDE) === side) lit[i] = 1;
    send({ type: "state", lit });
}

export function flare(amount) {
    if (!stillness.matches) send({ type: "flare", amount });
}

export function dim(level) {
    dimness = level;
    send({ type: "state", dim: level });
}
