// The layout of the chapel, shared by the page (which aims sparks at the candles) and the painter.

export const CANDLES_PER_SIDE = 7;

// Decides where everything goes, in CSS pixels. stageWidth is the width of the content in the middle.
export function layOut(width, height, stageWidth) {
    const gap = (width - stageWidth) / 2;
    const narrow = gap < 120;
    const unit = Math.min(width, height) / 100;
    const ledge = narrow ? height * 0.985 : height * 0.91;
    const windows = [];
    const candles = [];

    if (narrow) {
        windows.push({ type: "rose", cx: width / 2, cy: height * 0.3, r: Math.min(width * 0.62, height * 0.36) });
    }
    else {
        const w = Math.min(gap * 0.6, height * 0.26);
        const top = height * 0.07;
        const h = Math.min(height * 0.64, w * 3.1);
        windows.push({ type: "lancet", art: "pawn", cx: gap / 2, top, w, h });
        windows.push({ type: "lancet", art: "candles", cx: width - gap / 2, top, w, h });
    }

    // Lit from the middle of each group outwards
    const order = [3, 1, 5, 2, 4, 0, 6];
    const tall = [0.55, 0.85, 0.65, 1, 0.75, 0.9, 0.5];
    const spread = narrow ? width * 0.42 : Math.min(gap * 0.6, height * 0.36);
    for (const side of [0, 1]) {
        const cx = narrow ? width * (side ? 0.75 : 0.25) : side ? width - gap / 2 : gap / 2;
        for (const i of order) {
            const tallness = (narrow ? 6 : 11) * unit * tall[side ? 6 - i : i];
            candles.push({
                side,
                x: cx + ((i - 3) / 6) * spread,
                y: ledge - tallness,
                width: Math.max(6, unit * 2.2),
                height: tallness,
            });
        }
    }
    return { width, height, stageWidth, gap, narrow, unit, ledge, windows, candles };
}
