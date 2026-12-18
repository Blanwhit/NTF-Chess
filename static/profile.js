// Fills in the profile page for the logged in user
(() => {
    const users = NTFSession.loadUsers();
    const user = users.find((user) => user.id === NTFSession.get().user_id);

    // Guests have no profile
    if (!user) {
        window.location.replace(NTFSession.basePath + "auth/login");
        return;
    }

    const nicknameInput = document.getElementById("nickname-input");
    nicknameInput.value = user.nickname ?? "";
    document.getElementById("username").textContent = user.username;
    document.getElementById("member-since").textContent =
        user.memberSince ? new Date(user.memberSince).toLocaleDateString() : "Unknown";
    document.getElementById("elo").textContent = user.elo ?? "Unrated";

    document.getElementById("nickname-save-btn").onclick = ({ target }) => {
        user.nickname = nicknameInput.value;
        NTFSession.saveUsers(users);
        target.textContent = "Saved";
        setTimeout(() => { target.textContent = "Save"; }, 1500);
    };
})();
