// Runs the chapel away from the page, so that painting and lighting it never hold up the game
import { createEngine } from "./chapel-engine.js";

let engine = null;

addEventListener("message", ({ data }) => {
    if (data.type === "open") {
        engine = createEngine(data.canvas, { paintWithoutGL: false });
        if (!engine) postMessage("failed");
    }
    else if (data.type) engine?.receive(data);
});
