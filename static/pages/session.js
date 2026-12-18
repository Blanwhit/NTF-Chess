// Keeps track of who the player is, in a session cookie: it is shared between tabs
// and dropped with the browser.
const NTFSession = (() => {
    const NAME = "ntfchess_session";
    const USERS = "ntfchess_users";
    const basePath = new URL("../../", document.currentScript.src).pathname;

    function save(session) {
        document.cookie = `${NAME}=${encodeURIComponent(JSON.stringify(session))}; path=${basePath}; SameSite=Lax`;
    }

    function clear() {
        document.cookie = `${NAME}=; path=${basePath}; max-age=0; SameSite=Lax`;
    }

    // Returns the current session, starting a guest one if there is none
    function get() {
        const cookie = document.cookie.split("; ").find((c) => c.startsWith(NAME + "="));
        if (cookie) {
            try { return JSON.parse(decodeURIComponent(cookie.slice(NAME.length + 1))); }
            catch { /* unreadable cookie: fall through to a new guest session */ }
        }
        const session = { user_id: crypto.randomUUID(), is_guest: true };
        save(session);
        return session;
    }

    // Accounts are kept in this browser's localStorage, so they exist on this device only
    const loadUsers = () => JSON.parse(localStorage.getItem(USERS) || "[]");
    const saveUsers = (users) => localStorage.setItem(USERS, JSON.stringify(users));

    return { basePath, get, save, clear, loadUsers, saveUsers };
})();
