// The grain of the parchment is made of noise, which is slow to work out. The browser would do so
// again each time it paints a piece of the page, so this paints it once and shares the picture.
const image = new Image();
image.onload = () => {
    const ratio = devicePixelRatio || 1, canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.round(512 * ratio);
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
        if (blob) document.documentElement.style.setProperty("--parchment", `url("${URL.createObjectURL(blob)}")`);
    });
};
image.src = new URL("../img/medieval/parchment.svg", import.meta.url).href;
