// Handles the login and register forms.
(() => {
    const FLASH = "ntfchess_flash";

    const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    const fromHex = (hex) => Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));

    async function hashPassword(password, salt) {
        const key = await crypto.subtle.importKey(
            "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
        const bits = await crypto.subtle.deriveBits(
            { name: "PBKDF2", hash: "SHA-256", salt: fromHex(salt), iterations: 600000 }, key, 256);
        return toHex(new Uint8Array(bits));
    }

    // Both handlers return an error message, or null on success
    async function register({ username, password, confirmation }) {
        if (!username) return "Username is required";
        if (!password) return "Password is required";
        if (password !== confirmation) return "Passwords don't match";

        const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
        const hash = await hashPassword(password, salt);
        const users = NTFSession.loadUsers();
        if (users.some((user) => user.username === username)) {
            return `User ${username} is already registered, please login`;
        }
        users.push({ id: crypto.randomUUID(), username, salt, hash, memberSince: Date.now() });
        NTFSession.saveUsers(users);
        return null;
    }

    async function login({ username, password }) {
        const user = NTFSession.loadUsers().find((user) => user.username === username);
        if (!user) return "Username not found";
        if (await hashPassword(password, user.salt) !== user.hash) return "Incorrect password.";

        NTFSession.save({ user_id: user.id, username: user.username });
        return null;
    }

    function handle(selector, handler, successUrl) {
        const form = document.querySelector(selector);
        form.addEventListener("submit", async (event) => {
            event.preventDefault();
            const error = await handler(Object.fromEntries(new FormData(form)));
            if (error) sessionStorage.setItem(FLASH, error);
            window.location.href = error ? form.action : successUrl ?? form.action;
        });
    }

    handle(".register-form", register);
    handle(".login-form", login, NTFSession.basePath);

    // Show the message left by the previous page
    const message = sessionStorage.getItem(FLASH);
    if (message) {
        sessionStorage.removeItem(FLASH);
        const header = document.createElement("header");
        header.innerHTML = '<div class="mb-3"><div class="alert alert-primary mb-0 text-center" role="alert"></div></div>';
        header.querySelector(".alert").textContent = message;
        document.querySelector("main").before(header);
    }
})();
