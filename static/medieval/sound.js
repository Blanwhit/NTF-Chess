// Music and sound effects, and the two controls for their volume at the top right of the page. The page
// announces what there is to hear with events on window:
//
//   ntf:move      { captured }       a piece was moved
//   ntf:gameover  { won }            true, false, or null for a draw
//   ntf:sound     "candle", ...      any other sound, by the name of its file
//
// Most browsers only allow sound after the visitor has clicked or pressed something.
import { hangSigns } from "./signs.js";

const VERSION = new URL(import.meta.url).search; // see tools/stamp.mjs
const FOLDER = new URL("../sound/", import.meta.url).href;
const ART = new URL("../img/medieval/", import.meta.url).href;
const STORE = "ntfchess_loudness", PLACE = "ntfchess_music_place";
const NAMES = ["move1", "move2", "move3", "capture", "candle", "bless", "click", "win", "lose", "draw"];

function recall(storage, key) {
    try { return JSON.parse(storage.getItem(key)); }
    catch { return null; }
}
function remember(storage, key, value) {
    try { storage.setItem(key, JSON.stringify(value)); }
    catch { /* not allowed: forgotten when the page is left */ }
}

// The notch of each slider, from 0 to 10. The ear hears equal steps when every notch changes the loudness by
// the same number of decibels, so the scale is logarithmic. The lowest notch is silent.
const NOTCHES = 10, DECIBELS = 3;
const volume = { music: 6, effects: 8, musicOff: false, effectsOff: false, ...(recall(localStorage, STORE) ?? earlier()) };
// The sliders used to go to 100, by the square. Whoever had set them keeps the nearest notch.
function earlier() {
    const old = recall(localStorage, "ntfchess_volume");
    const notch = (value) => (value > 0 ? Math.max(1, Math.round(NOTCHES + 40 * Math.log10(value / 100) / DECIBELS)) : 0);
    return old && { ...old, music: notch(old.music ?? 50), effects: notch(old.effects ?? 70) };
}
const loudness = (kind) => (volume[kind + "Off"] || !volume[kind] ? 0 : 10 ** ((volume[kind] - NOTCHES) * DECIBELS / 20));

let context = null, music = null, musicGain, effectsGain, quietGain;

function open() {
    context = new AudioContext({ latencyHint: "interactive" });
    effectsGain = new GainNode(context, { gain: loudness("effects") });
    musicGain = new GainNode(context, { gain: 0 });
    quietGain = new GainNode(context);
    effectsGain.connect(context.destination);
    quietGain.connect(musicGain).connect(context.destination);
    context.onstatechange = update;
}

const glide = (node, value, seconds) => {
    node.gain.cancelScheduledValues(context.currentTime);
    node.gain.setTargetAtTime(value, context.currentTime, seconds / 3);
};

// Makes what is heard agree with the settings and with what the browser allows
function update() {
    if (!context) return;
    glide(effectsGain, loudness("effects"), 0.05);
    const wanted = loudness("music") > 0 && !document.hidden;
    if (!wanted) { music?.pause(); return; }
    if (context.state !== "running") return;
    if (!music) {
        // Not loaded at all by those who keep it off
        music = new Audio(FOLDER + "music.mp3" + VERSION);
        music.loop = true;
        // Goes on from the previous page
        music.currentTime = recall(sessionStorage, PLACE) ?? 0;
        context.createMediaElementSource(music).connect(quietGain);
    }
    glide(musicGain, loudness("music"), music.paused ? 0.8 : 0.1);
    if (music.paused) music.play().catch(() => { /* after the next click */ });
}

function wake() {
    if (!context) open();
    if (context.state !== "running") context.resume();
    else if (music?.paused) update();
}
for (const type of ["pointerdown", "pointerup", "touchend", "click", "keydown"]) addEventListener(type, wake, { capture: true, passive: true });
document.addEventListener("visibilitychange", update);
// The music starts with the page wherever the browser allows that: on the way from another page of the site,
// for visitors who often listen here, or if sound is set to be allowed for this site. Otherwise it waits for the first
// click, tap or key.
open();
addEventListener("pagehide", () => { if (music) remember(sessionStorage, PLACE, music.currentTime); });

// ---- Effects ----

// Loaded and decoded before they are needed, so that they are heard at once
const sounds = {};
(window.requestIdleCallback ?? setTimeout)(() => {
    for (const name of NAMES) {
        fetch(`${FOLDER}${name}.mp3${VERSION}`)
            .then((response) => response.arrayBuffer())
            .then((data) => new OfflineAudioContext(1, 1, 44100).decodeAudioData(data))
            .then((sound) => { sounds[name] = sound; })
            .catch(() => { /* then without it */ });
    }
});

const last = {};
function play(name, delay = 0) {
    if (!sounds[name] || !loudness("effects") || !context) return;
    // Nothing is saved up for when sound becomes allowed
    if (context.state !== "running" && !navigator.userActivation?.isActive) return;
    const now = performance.now();
    if (now - last[name] < 60) return;
    last[name] = now;
    const source = new AudioBufferSourceNode(context, { buffer: sounds[name] });
    source.connect(effectsGain);
    source.start(delay && context.currentTime + delay);
}

let moves = 0;
const playMove = () => play(`move${moves++ % 3 + 1}`);
const playEnd = (name) => {
    play(name, 0.35); // after the piece
    if (!context || !loudness("effects")) return;
    // The music falls silent before it, and comes back as it fades
    const now = context.currentTime;
    quietGain.gain.setTargetAtTime(0, now, 0.08);
    quietGain.gain.setTargetAtTime(1, now + 0.35 + (sounds[name]?.duration ?? 0) * 0.9, 0.9);
};

addEventListener("ntf:move", ({ detail }) => (detail.captured ? play("capture") : playMove()));
addEventListener("ntf:sound", ({ detail }) => {
    if (detail === "move") playMove();
    else if (detail === "win") playEnd(detail);
    else play(detail);
});
// Online, the player who ended the game hears of it twice
addEventListener("ntf:gameover", ({ detail: { won } }) => playEnd(won === null ? "draw" : won === false ? "lose" : "win"), { once: true });

// A mouse button clicks as it goes down, before the page may be left. With a finger, that may be
// the start of scrolling.
const CLICKABLE = "button, summary, a, .close";
let clicked = false;
addEventListener("pointerdown", ({ target, pointerType, button }) => {
    clicked = pointerType === "mouse" && button === 0 && Boolean(target.closest?.(CLICKABLE));
    if (clicked) play("click");
});
addEventListener("click", ({ target }) => {
    if (!clicked && target.closest?.(CLICKABLE)) play("click");
    clicked = false;
}, true);

// ---- Controls ----

let tools = document.querySelector(".tools");
if (!tools) {
    tools = document.createElement("div");
    tools.className = "tools";
    document.body.append(tools);
}

function createControl(kind, label, picture) {
    const control = document.createElement("div");
    control.className = "tool-volume";
    control.innerHTML = `<button type="button" class="tool" id="${kind}_btn" aria-label="${label}"><img src="${ART}${picture}.svg" alt=""></button>
        <div class="tool-card"><div class="sign"><label><span>${label} <output></output></span>
        <input type="range" min="0" max="${NOTCHES}" step="1" id="${kind}_volume"></label></div></div>`;
    const button = control.querySelector("button"), slider = control.querySelector("input"), output = control.querySelector("output");

    function show() {
        const value = volume[kind + "Off"] ? 0 : volume[kind];
        slider.value = output.textContent = value;
        button.classList.toggle("off", !value);
        button.setAttribute("aria-pressed", String(!value));
    }
    function change(values) {
        Object.assign(volume, values);
        remember(localStorage, STORE, volume);
        show();
        update();
    }
    slider.addEventListener("input", () => change({ [kind]: Number(slider.value), [kind + "Off"]: slider.value === "0" }));
    // The handle knocks into every notch, which also tells how loud the sounds are now
    slider.addEventListener("input", () => play("click"));

    // A click turns it off and on. There is no hovering with a finger, which opens the slider instead.
    let touch = false;
    button.addEventListener("pointerdown", ({ pointerType }) => { touch = pointerType === "touch"; });
    button.addEventListener("click", () => {
        if (touch) signs.toggle(control);
        else change({ [kind + "Off"]: !volume[kind + "Off"], [kind]: volume[kind] || 6 });
        touch = false;
    });
    // Another tab may have changed it
    addEventListener("storage", ({ key }) => {
        if (key !== STORE) return;
        Object.assign(volume, recall(localStorage, STORE));
        show();
        update();
    });
    show();
    return control;
}

tools.prepend(createControl("music", "Music", "lute"), createControl("effects", "Sounds", "horn"));
const signs = hangSigns(tools);
