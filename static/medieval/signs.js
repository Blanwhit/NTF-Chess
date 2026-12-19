// The signs that hang from the medallions at the top right. They are opened from here instead of with :hover,
// so that the mouse can go straight from a medallion to its sign:
//
// Between the point where the mouse left the medallion and the sign lies a triangle. As long as the mouse
// moves towards the sign within it, the other medallions on the way stay inactive. They wake up when the
// mouse stops or turns away.
const PAUSE = 280; // ms without getting closer, after which the mouse is no longer on its way
const TURN = 12;   // px away from the sign that count as turning back
const GRACE = 160; // ms until a sign closes when the mouse is next to everything
const SLACK = 6;   // px around the triangle, for an unsteady hand
const MARGIN = 6;  // px between a sign and the edge of the window

const side = (p, a, b) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
function inTriangle(p, a, b, c) {
    const sides = [side(p, a, b), side(p, b, c), side(p, c, a)];
    return !(sides.some((s) => s < 0) && sides.some((s) => s > 0));
}
const inBox = (p, box) => p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom;
const distance = (p, box) => Math.hypot(Math.max(box.left - p.x, 0, p.x - box.right), Math.max(box.top - p.y, 0, p.y - box.bottom));

export function hangSigns(tools) {
    const cards = [...tools.querySelectorAll(".tool-card")];
    const holderOf = (target) => cards.find((card) => card.parentElement.contains(target))?.parentElement ?? null;
    let open = null;      // the medallion whose sign is out
    let box = null;       // where that sign hangs when it is still
    let start = null;     // where the mouse left the medallion, or null once it has been on the sign
    let closest = 0;      // how near the mouse has come to the sign
    let under = null;     // the medallion under the mouse
    let last = { x: 0, y: 0 }, timer = 0;

    // Keeps a sign inside the window. Its chains stay at the medallion.
    function place(card) {
        card.style.setProperty("--nudge", "0px");
        const { left, right } = card.getBoundingClientRect();
        const nudge = Math.max(MARGIN - left, 0) || Math.min(document.documentElement.clientWidth - MARGIN - right, 0);
        card.style.setProperty("--nudge", `${nudge}px`);
    }

    function show(holder) {
        clearTimeout(timer);
        timer = 0;
        aim(false);
        if (holder === open) return;
        open?.classList.remove("open");
        open = holder;
        start = null;
        if (!holder) return;
        const card = holder.querySelector(".tool-card");
        place(card);
        holder.classList.add("open");
        const { left, right, top, bottom } = card.getBoundingClientRect();
        box = { left, right, bottom, top: top + parseFloat(getComputedStyle(card).paddingTop) };
    }

    const aim = (on) => tools.classList.toggle("aiming", on);

    function later(delay) {
        clearTimeout(timer);
        timer = setTimeout(() => show(under), delay);
    }

    function onItsWay(p) {
        if (!start) return false;
        const { left, right, top, bottom } = box;
        const corners = [[left - SLACK, top], [right + SLACK, top], [right + SLACK, bottom + SLACK], [left - SLACK, bottom + SLACK]].map(([x, y]) => ({ x, y }));
        return corners.some((corner, i) => inTriangle(p, start, corner, corners[(i + 1) % 4]));
    }

    function follow(event) {
        const p = { x: event.clientX, y: event.clientY };
        if (event.pointerType === "touch") return;
        under = holderOf(event.target);
        if (!open) {
            if (!under) return;
            tools.style.setProperty("--swing", p.x < last.x ? -1 : 1); // pushed along by the mouse
            last = p;
            show(under);
            return;
        }
        last = p;
        if (event.buttons) return; // the slider is being dragged
        if (inBox(p, box)) {
            start = null;
            clearTimeout(timer);
            timer = 0;
            aim(false);
        }
        else if (under === open) {
            start = p;
            closest = distance(p, box);
            clearTimeout(timer);
            timer = 0;
            aim(false);
        }
        else if (onItsWay(p) && distance(p, box) < closest + TURN) {
            aim(true);
            if (distance(p, box) >= closest && timer) return;
            closest = Math.min(closest, distance(p, box));
            later(PAUSE);
        }
        else if (under) show(under);
        else if (!timer || tools.classList.contains("aiming")) { aim(false); start = null; later(GRACE); }
    }
    addEventListener("pointermove", follow, { passive: true });
    document.documentElement.addEventListener("pointerleave", ({ pointerType }) => {
        under = null;
        if (open && pointerType !== "touch") later(GRACE);
    });

    // Whoever presses another medallion on the way does mean that one
    addEventListener("pointerdown", ({ target, pointerType }) => {
        const holder = holderOf(target);
        if (pointerType !== "touch" && holder) show(holder);
        else if (!holder) show(null);
    });

    // With the keyboard
    tools.addEventListener("focusin", ({ target }) => { if (target.matches(":focus-visible")) show(holderOf(target)); });
    tools.addEventListener("focusout", ({ relatedTarget }) => { if (open && !open.contains(relatedTarget) && !open.matches(":hover")) show(null); });
    addEventListener("keydown", ({ key }) => { if (key === "Escape") show(null); });

    const placeAll = () => { show(null); cards.forEach(place); };
    addEventListener("resize", placeAll);
    document.fonts?.ready.then(() => cards.forEach(place));
    placeAll();

    // For a finger, which cannot hover
    return { toggle: (holder) => show(holder === open ? null : holder) };
}
