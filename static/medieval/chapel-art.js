// Paints the chapel behind every page: stone walls, stained glass and votive candles.
//
// Three canvases come out of it, which chapel-engine.js lights and animates:
//   stone  - the unlit colour of the masonry
//   height - red: how far the stone stands out, green: where there is candle wax
//   glass  - the light coming through the windows (black elsewhere)

const GLASS = {
    ruby: "#c4142c",
    lapis: "#1d42b8",
    sky: "#5f93e6",
    gold: "#ffb52e",
    amber: "#f07a12",
    emerald: "#1c8f58",
    violet: "#6c2c98",
    pearl: "#fff0cd",
    lead: "#000",
};

// Seeded, so that the same wall is built on every visit
function createRandom(seed) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function createCanvas(width, height) {
    return typeof OffscreenCanvas === "undefined"
        ? Object.assign(document.createElement("canvas"), { width, height })
        : new OffscreenCanvas(width, height);
}

// Draws only inside the traced shape, like clip(), which has jagged edges on an OffscreenCanvas
function within(c, trace, draw) {
    const sheet = createCanvas(c.canvas.width, c.canvas.height).getContext("2d");
    sheet.setTransform(c.getTransform());
    sheet.save();
    draw(sheet);
    sheet.restore();
    sheet.globalCompositeOperation = "destination-in";
    trace(sheet);
    sheet.fill();
    c.save();
    c.resetTransform();
    c.drawImage(sheet.canvas, 0, 0);
    c.restore();
}

function lancet(c, cx, top, w, h) {
    const left = cx - w / 2, right = cx + w / 2, spring = top + w * 0.866;
    c.beginPath();
    c.moveTo(left, top + h);
    c.lineTo(left, spring);
    c.arc(right, spring, w, Math.PI, (Math.PI * 4) / 3);
    c.arc(left, spring, w, (Math.PI * 5) / 3, Math.PI * 2);
    c.lineTo(right, top + h);
    c.closePath();
}

function circle(c, x, y, r) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
}

function pane(c, colour, lead = 1.6) {
    c.fillStyle = colour;
    c.fill();
    c.strokeStyle = GLASS.lead;
    c.lineWidth = lead;
    c.stroke();
}

function heart(c, x, y, s) {
    c.beginPath();
    c.moveTo(x, y + 9 * s);
    c.bezierCurveTo(x - 13 * s, y, x - 11 * s, y - 10 * s, x - 5 * s, y - 10 * s);
    c.bezierCurveTo(x - 2 * s, y - 10 * s, x, y - 8 * s, x, y - 5 * s);
    c.bezierCurveTo(x, y - 8 * s, x + 2 * s, y - 10 * s, x + 5 * s, y - 10 * s);
    c.bezierCurveTo(x + 11 * s, y - 10 * s, x + 13 * s, y, x, y + 9 * s);
    c.closePath();
}

function flame(c, x, y, s) {
    c.beginPath();
    c.moveTo(x, y);
    c.bezierCurveTo(x - 8 * s, y - 3 * s, x - 5 * s, y - 12 * s, x, y - 21 * s);
    c.bezierCurveTo(x + 5 * s, y - 12 * s, x + 8 * s, y - 3 * s, x, y);
    c.closePath();
}

function sunburst(c, r, colours, count = 24) {
    for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2, b = ((i + 1) / count) * Math.PI * 2;
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        c.lineTo(Math.cos(b) * r, Math.sin(b) * r);
        c.closePath();
        pane(c, colours[i % colours.length], 1);
    }
}

// The haloed pawn of the NTF Chess logo, holding out its heart
function pawnFigure(c) {
    c.lineJoin = "round";
    c.beginPath();
    c.moveTo(-27, 44);
    c.bezierCurveTo(-27, 20, -17, 11, -8, 7);
    c.bezierCurveTo(-19, -2, -18, -16, -9, -21);
    c.arc(0, -32, 14, 2.27, 0.87);
    c.bezierCurveTo(18, -16, 19, -2, 8, 7);
    c.bezierCurveTo(17, 11, 27, 20, 27, 44);
    c.closePath();
    pane(c, GLASS.pearl, 2.4);
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-8, 7); c.lineTo(8, 7);
    c.moveTo(-9, -21); c.lineTo(9, -21);
    c.moveTo(-24, 30); c.lineTo(24, 30);
    c.stroke();
    c.strokeStyle = GLASS.lead;
    c.lineWidth = 7;
    c.beginPath(); c.ellipse(0, -47, 21, 5, 0, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = GLASS.gold;
    c.lineWidth = 4;
    c.stroke();
    heart(c, 0, 20, 0.85);
    pane(c, GLASS.ruby, 2);
}

// One candle lighting another, and losing nothing by it
function candlesFigure(c) {
    c.save();
    c.translate(-17, 44);
    c.rotate(0.3);
    c.beginPath(); c.rect(-6, -50, 12, 52); pane(c, GLASS.pearl, 2.2);
    c.beginPath(); c.moveTo(-6, -18); c.lineTo(6, -24); c.moveTo(-6, -36); c.lineTo(6, -38); c.stroke();
    c.restore();
    c.beginPath(); c.rect(10, 4, 13, 41); pane(c, GLASS.sky, 2.2);
    c.beginPath(); c.moveTo(10, 24); c.lineTo(23, 20); c.stroke();
    flame(c, 8, 1, 1.9); pane(c, GLASS.amber, 2.2);
    flame(c, 8, -3, 1.1); pane(c, GLASS.pearl, 1.2);
    heart(c, 8, -44, 0.5); pane(c, GLASS.ruby, 1.4);
}

// Drawn in a space where the window is 100 units wide
function paintLancetGlass(c, { cx, top, w, h, art }, random) {
    const s = w / 100, tall = h / s;
    c.save();
    c.translate(cx, top);
    c.scale(s, s);
    within(c, (c) => lancet(c, 0, 0, 100, tall), (c) => paintBorder(c, tall, art, random));
    c.restore();
}

function paintBorder(c, tall, art, random) {
    lancet(c, 0, 0, 100, tall);
    c.fillStyle = GLASS.lead;
    c.fill();

    // Border of small panes
    c.lineWidth = 18;
    c.strokeStyle = GLASS.ruby;
    c.stroke();
    c.setLineDash([11, 11]);
    c.strokeStyle = GLASS.gold;
    c.stroke();
    c.setLineDash([1.6, 9.4]);
    c.strokeStyle = GLASS.lead;
    c.stroke();
    c.setLineDash([]);

    lancet(c, 0, 11, 82, tall - 20);
    c.strokeStyle = GLASS.lead;
    c.lineWidth = 3;
    c.stroke();
    within(c, (c) => lancet(c, 0, 11, 82, tall - 20), (c) => paintQuarries(c, tall, art, random));
}

function paintQuarries(c, tall, art, random) {
    // Diamond quarries
    const blues = [GLASS.lapis, "#173596", "#2852cc", GLASS.lapis, GLASS.violet, "#1b6f8f"];
    for (let row = -1; row < tall / 9 + 1; row++) {
        for (let col = -5; col <= 5; col++) {
            const x = col * 15 + (row % 2 ? 7.5 : 0), y = row * 10;
            c.beginPath();
            c.moveTo(x, y - 10); c.lineTo(x + 7.5, y); c.lineTo(x, y + 10); c.lineTo(x - 7.5, y);
            c.closePath();
            pane(c, blues[Math.floor(random() * blues.length)], 1);
        }
    }

    // Heart in the point of the arch
    const roundel = (y, r, ring) => {
        circle(c, 0, y, r + 4); pane(c, ring, 2);
        circle(c, 0, y, r); pane(c, GLASS.lapis, 2);
    };
    roundel(60, 15, GLASS.emerald);
    for (let i = 0; i < 4; i++) {
        circle(c, Math.cos((i * Math.PI) / 2) * 7, 60 + Math.sin((i * Math.PI) / 2) * 7, 7);
        pane(c, GLASS.gold, 1.4);
    }
    heart(c, 0, 60, 0.75); pane(c, GLASS.ruby, 1.6);

    // Main medallion
    const middle = Math.min(tall * 0.56, 60 + 19 + 58);
    c.save();
    c.translate(0, middle);
    const medallion = (c) => { c.beginPath(); c.ellipse(0, 0, 40, 56, 0, 0, Math.PI * 2); };
    medallion(c);
    pane(c, GLASS.gold, 3);
    within(c, medallion, (c) => {
        sunburst(c, 80, art === "pawn" ? ["#e8860f", "#a3123a", "#ffc23f", "#7d1030"] : ["#1c7f7a", "#2a55d2", "#4fa07d", "#203c9d"]);
        circle(c, 0, -14, 30); pane(c, art === "pawn" ? "#ffd45c" : "#f6a623", 1.6);
    });
    medallion(c);
    c.strokeStyle = GLASS.lead; c.lineWidth = 7; c.stroke();
    c.strokeStyle = GLASS.ruby; c.lineWidth = 3.4; c.stroke();
    c.translate(0, 4);
    (art === "pawn" ? pawnFigure : candlesFigure)(c);
    c.restore();

    // Chequered panel at the foot
    const foot = middle + 66;
    if (tall - foot > 30) {
        const size = 82 / 6;
        for (let y = foot, row = 0; y < tall; y += size, row++) {
            for (let col = 0; col < 6; col++) {
                c.beginPath(); c.rect(-41 + col * size, y, size, size);
                const light = (row + col) % 2;
                pane(c, light ? (random() > 0.5 ? GLASS.gold : "#ffd98a") : (random() > 0.5 ? GLASS.ruby : "#8e1634"), 1.4);
            }
        }
    }

    // Iron saddle bars
    c.fillStyle = GLASS.lead;
    for (let y = 92; y < tall; y += 46) c.fillRect(-50, y, 100, 1.8);
}

function paintRoseGlass(c, { cx, cy, r }, random) {
    const s = r / 100;
    c.save();
    c.translate(cx, cy);
    c.scale(s, s);
    circle(c, 0, 0, 100);
    c.fillStyle = GLASS.lead;
    c.fill();
    // Rings of small panes behind the petals
    const blues = ["#12296f", "#1b3a9c", "#152f80", "#2c1c66", "#174f74"];
    for (let ring = 7; ring > 1; ring--) {
        const count = ring * 8;
        for (let i = 0; i < count; i++) {
            const a = ((i + (ring % 2) / 2) / count) * Math.PI * 2, b = a + (Math.PI * 2) / count;
            c.beginPath();
            c.arc(0, 0, ring * 14, a, b);
            c.arc(0, 0, ring * 14 - 14, b, a, true);
            c.closePath();
            pane(c, blues[Math.floor(random() * blues.length)], 1.2);
        }
    }
    const petals = 12;
    for (let i = 0; i < petals; i++) {
        c.save();
        c.rotate((i / petals) * Math.PI * 2);
        c.beginPath(); c.ellipse(0, -62, 14.5, 32, 0, 0, Math.PI * 2);
        pane(c, i % 2 ? GLASS.lapis : GLASS.ruby, 2);
        c.beginPath(); c.ellipse(0, -60, 8, 22, 0, 0, Math.PI * 2);
        pane(c, i % 2 ? GLASS.sky : GLASS.amber, 1.6);
        circle(c, 0, -78, 5); pane(c, GLASS.gold, 1.4);
        c.rotate(Math.PI / petals);
        circle(c, 0, -90, 7); pane(c, i % 2 ? GLASS.emerald : GLASS.gold, 1.6);
        circle(c, 0, -42, 4.5); pane(c, GLASS.violet, 1.4);
        c.restore();
    }
    circle(c, 0, 0, 32); pane(c, GLASS.gold, 3);
    within(c, (c) => circle(c, 0, 0, 28), (c) => sunburst(c, 30, ["#e8860f", "#a3123a", "#ffc23f", "#7d1030"]));
    c.scale(0.5, 0.5);
    pawnFigure(c);
    c.restore();
}

function paintMasonry(stone, height, plan, random) {
    const { width, height: tall, unit } = plan;
    stone.fillStyle = "#2c2a33";
    stone.fillRect(0, 0, width, tall);
    height.fillStyle = "rgb(40,0,0)";
    height.fillRect(0, 0, width, tall);

    const course = Math.max(34, unit * 8.2);
    for (let y = -course * 0.4, row = 0; y < tall; y += course, row++) {
        let x = -random() * course * 2;
        while (x < width) {
            const w = course * (1.3 + random() * 1.3), tone = 104 + random() * 46;
            const warm = random() * 12;
            stone.fillStyle = `rgb(${tone + warm},${tone + 2},${tone + 10 - warm})`;
            stone.fillRect(x + 1.5, y + 1.5, w - 3, course - 3);
            height.fillStyle = `rgb(${95 + random() * 40},0,0)`;
            height.beginPath();
            height.roundRect(x + 2, y + 2, w - 4, course - 4, 5);
            height.fill();
            x += w;
        }
    }
}

// A carved rib: strokes of decreasing width read as a rounded moulding once lit
function carve(stone, height, trace, size) {
    const profile = [[1, 60], [0.86, 175], [0.62, 90], [0.5, 235], [0.2, 150], [0.1, 110]];
    trace(stone);
    stone.lineWidth = size;
    stone.strokeStyle = "#9b958f";
    stone.stroke();
    stone.setLineDash([1.6, size * 1.25]);
    stone.strokeStyle = "#3d3a40";
    stone.stroke();
    stone.setLineDash([]);
    for (const [scale, level] of profile) {
        trace(height);
        height.lineWidth = size * scale;
        height.strokeStyle = `rgb(${level},0,0)`;
        height.stroke();
    }
}

function slab(stone, height, x, y, w, h) {
    stone.fillStyle = "#a39c93";
    stone.fillRect(x, y, w, h);
    for (const [inset, level] of [[0, 70], [2, 150], [5, 210]]) {
        height.fillStyle = `rgb(${level},0,0)`;
        height.fillRect(x + inset, y + inset, w - inset * 2, h - inset * 2);
    }
}

export function paintChapel(plan, scale) {
    const make = () => {
        const canvas = createCanvas(Math.round(plan.width * scale), Math.round(plan.height * scale));
        const context = canvas.getContext("2d");
        context.scale(scale, scale);
        return context;
    };
    const stone = make(), height = make(), glass = make();
    const random = createRandom(1347);
    const { width, height: tall, unit, gap, ledge, narrow } = plan;

    glass.fillStyle = "#000";
    glass.fillRect(0, 0, width, tall);
    paintMasonry(stone, height, plan, random);

    // The recess in which the game or the page stands
    if (!narrow) {
        const left = gap - unit * 1.5, right = width - left, spring = tall * 0.3, span = (right - left) * 1.15;
        const recess = (c) => {
            c.beginPath();
            c.moveTo(left, tall + 60);
            c.lineTo(left, spring);
            c.arc(left + span, spring, span, Math.PI, Math.PI * 1.25);
            c.moveTo(right, tall + 60);
            c.lineTo(right, spring);
            c.arc(right - span, spring, span, 0, -Math.PI * 0.25, true);
        };
        stone.fillStyle = "rgba(14,14,26,.5)";
        stone.fillRect(left, 0, right - left, tall);
        carve(stone, height, recess, unit * 5.2);
        for (const x of [left, right]) {
            slab(stone, height, x - unit * 3.6, spring - unit * 2.4, unit * 7.2, unit * 2);
            slab(stone, height, x - unit * 3, spring - unit * 0.4, unit * 6, unit * 1.3);
            slab(stone, height, x - unit * 3.8, ledge - unit * 0.2, unit * 7.6, unit * 3);
        }
    }

    for (const opening of plan.windows) {
        const trace = opening.type === "rose"
            ? (c) => circle(c, opening.cx, opening.cy, opening.r * 1.04)
            : (c) => lancet(c, opening.cx, opening.top, opening.w, opening.h);
        carve(stone, height, trace, unit * 4.4);
        trace(stone);
        stone.fillStyle = "#050509";
        stone.fill();
        trace(height);
        height.fillStyle = "rgb(30,0,0)";
        height.fill();
        if (opening.type === "rose") paintRoseGlass(glass, opening, random);
        else {
            paintLancetGlass(glass, opening, random);
            slab(stone, height, opening.cx - opening.w * 0.64, opening.top + opening.h, opening.w * 1.28, unit * 2.2);
        }
    }

    // Ledge with the votive candles
    const ledges = narrow ? [[-10, width + 20]] : [[-10, gap - unit * 4], [width - gap + unit * 4, gap + 10]];
    for (const [x, w] of ledges) {
        slab(stone, height, x, ledge, w, unit * 2.2);
        slab(stone, height, x, ledge + unit * 2.2, w, tall);
    }
    for (const { x, y, width: w, height: h } of plan.candles) {
        const wax = stone.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
        wax.addColorStop(0, "#8d7a5c"); wax.addColorStop(0.35, "#f6e7c4"); wax.addColorStop(1, "#7c6746");
        stone.fillStyle = wax;
        stone.beginPath(); stone.roundRect(x - w / 2, y, w, h + 1, [w * 0.25, w * 0.25, 0, 0]); stone.fill();
        stone.beginPath(); stone.roundRect(x - w * 0.5, y, w * 0.28, h * 0.4, w * 0.14); stone.fill();
        stone.fillStyle = "#6b4a1d";
        stone.fillRect(x - w * 0.85, y + h - w * 0.3, w * 1.7, w * 0.3);
        stone.fillStyle = "#15100c";
        stone.fillRect(x - 0.8, y - w * 0.3, 1.6, w * 0.35);
        height.fillStyle = "rgb(190,255,0)";
        height.fillRect(x - w / 2, y, w, h);
    }

    // Soften the relief so that edges catch the light
    const soft = make();
    soft.filter = "blur(1.1px)";
    soft.drawImage(height.canvas, 0, 0, width, tall);
    return { stone: stone.canvas, height: soft.canvas, glass: glass.canvas };
}
