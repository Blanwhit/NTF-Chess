// Provides the Socket.IO style io() that index.js expects, without a server.
//
// Each room is hosted by the browser of one of its players, which keeps the game state
// and checks whose turn it is. Browsers connect directly to each other (WebRTC). The public PeerJS
// service is only used to find each other: a room is reachable at a peer ID derived from its name.
//
// Joining with a blank name needs a list of open rooms. One browser at a time holds that
// list (the "lobby") at a fixed peer ID. If it leaves, another one takes over.
(() => {
    const PREFIX = "ntfchess-v1-";
    const LOBBY_ID = PREFIX + "lobby";
    const TIMEOUT = 10000;
    const RESERVE_TIME = 20000;

    const clone = (value) => JSON.parse(JSON.stringify(value));
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    // Waits longer after each failure, since the PeerJS service refuses browsers that reconnect too often
    function createBackoff() {
        let delay = 1000;
        return async () => {
            await sleep(delay * (0.5 + Math.random()));
            delay = Math.min(delay * 2, 30000);
        };
    }

    const peers = new Set();
    let leaving = false;

    // Frees our peer IDs and tells the other players straight away
    window.addEventListener("pagehide", () => {
        leaving = true;
        peers.forEach((peer) => peer.destroy());
    });
    window.addEventListener("pageshow", (event) => { if (event.persisted) window.location.reload(); });

    // Peer IDs only allow some characters, so hash the room name
    async function roomPeerId(room) {
        const bytes = new TextEncoder().encode(JSON.stringify(room));
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
        return PREFIX + "room-" + Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
    }

    function randomRoomName() {
        return Array.from({ length: 10 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join("");
    }

    // Rejects with type "unavailable-id" if another browser already holds the ID
    function openPeer(id) {
        return new Promise((resolve, reject) => {
            const peer = id ? new Peer(id) : new Peer();
            let opened = false;
            const timer = setTimeout(() => fail(new Error("Timed out reaching the PeerJS service")), TIMEOUT);

            function fail(error) {
                clearTimeout(timer);
                peers.delete(peer);
                peer.destroy();
                reject(error);
            }

            peers.add(peer);
            peer.on("open", () => { opened = true; clearTimeout(timer); resolve(peer); });
            peer.on("error", (error) => { if (!opened) fail(error); });
            peer.on("close", () => peers.delete(peer));
            // Existing connections survive this, but new players could not find us
            peer.on("disconnected", async () => {
                if (!opened) return;
                await sleep(3000);
                if (!peer.destroyed && peer.disconnected) peer.reconnect();
            });
        });
    }

    function connect(peer, id) {
        return new Promise((resolve, reject) => {
            const conn = peer.connect(id, { reliable: true, serialization: "json" });
            if (!conn) return reject(new Error("Not connected to the PeerJS service"));

            const timer = setTimeout(() => fail(new Error("Timed out connecting to peer")), TIMEOUT);
            const onPeerError = (error) => {
                if (error.type === "peer-unavailable" && error.message.includes(id)) fail(error);
            };
            function settle() {
                clearTimeout(timer);
                peer.off("error", onPeerError);
            }
            function fail(error) {
                settle();
                conn.close();
                reject(error);
            }

            peer.on("error", onPeerError);
            conn.on("open", () => { settle(); resolve(conn); });
            conn.on("error", fail);
        });
    }

    // ---- Lobby: the list of rooms, used to join with a blank room name ----

    class Lobby {
        constructor(peer) {
            this.rooms = [];
            this.closed = new Promise((resolve) => peer.on("close", resolve));
            // Lost our ID to another lobby while offline
            peer.on("error", (error) => { if (error.type === "unavailable-id") peer.destroy(); });
            peer.on("connection", (conn) => {
                conn.on("data", (message) => {
                    if (message.type === "find") conn.send(this.find(conn, message.user_id));
                    if (message.type === "register") this.register(conn, message.room, message.players);
                });
                conn.on("close", () => {
                    this.rooms = this.rooms.filter((entry) => entry.owner !== conn);
                });
            });
        }

        // Holds a place for someone who was sent to a room but has not joined it yet
        reserve(entry, userId) {
            entry.reserved.push(userId);
            setTimeout(() => entry.reserved.splice(entry.reserved.indexOf(userId), 1), RESERVE_TIME);
        }

        find(owner, userId) {
            let entry = this.rooms.find(({ players, reserved }) => {
                const users = new Set([...players, ...reserved]);
                return users.size < 2 || users.has(userId);
            });
            if (!entry) {
                entry = { room: randomRoomName(), players: [], reserved: [], owner };
                this.rooms.push(entry);
            }
            this.reserve(entry, userId);
            return entry.room;
        }

        register(owner, room, players) {
            const entry = this.rooms.find((entry) => entry.room === room);
            if (entry) Object.assign(entry, { owner, players });
            else this.rooms.push({ room, players, reserved: [], owner });
        }
    }

    let lobby = null;

    async function openLobby() {
        const opened = new Lobby(await openPeer(LOBBY_ID));
        lobby = opened;
        opened.closed.then(() => { if (lobby === opened) lobby = null; });
    }

    async function findRoom(userId) {
        const backoff = createBackoff();
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                await openLobby();
                return lobby.find("self", userId);
            }
            catch { /* someone else holds the lobby, so ask them */ }

            let peer;
            try {
                peer = await openPeer();
                const conn = await connect(peer, LOBBY_ID);
                const room = await new Promise((resolve, reject) => {
                    conn.on("data", resolve);
                    conn.on("close", () => reject(new Error("The lobby closed")));
                    setTimeout(() => reject(new Error("The lobby did not answer")), TIMEOUT);
                    conn.send({ type: "find", user_id: userId });
                });
                // The lobby forgets a new room if we disconnect before its host has registered it
                setTimeout(() => peer.destroy(), RESERVE_TIME);
                return room;
            }
            catch {
                peer?.destroy();
                await backoff();
            }
        }
        return randomRoomName();
    }

    // Keeps a hosted room listed in whichever lobby is currently up
    async function advertise(host) {
        let backoff = createBackoff();
        while (!leaving) {
            try {
                if (!lobby) await openLobby();
            }
            catch { /* someone else holds the lobby */ }

            const { room } = host.game;
            try {
                if (lobby) {
                    host.onPlayersChanged = () => lobby?.register("self", room, [...host.game.players]);
                    host.onPlayersChanged();
                    backoff = createBackoff();
                    await lobby.closed;
                }
                else {
                    const conn = await connect(host.peer, LOBBY_ID);
                    host.onPlayersChanged = () => {
                        if (conn.open) conn.send({ type: "register", room, players: host.game.players });
                    };
                    host.onPlayersChanged();
                    backoff = createBackoff();
                    await new Promise((resolve) => conn.on("close", resolve));
                }
            }
            catch { /* the lobby is changing hands */ }
            host.onPlayersChanged = () => {};
            await backoff();
        }
    }

    // ---- Room host: what a game server would do ----

    class RoomHost {
        constructor(peer, game) {
            this.peer = peer;
            this.game = game;
            this.members = new Set();
            this.onPlayersChanged = () => {};
            peer.on("connection", (conn) => {
                const client = {
                    userId: null,
                    emit: (event, data) => { if (conn.open) conn.send({ event, data }); },
                };
                conn.on("data", (message) => {
                    client.userId ??= message.user_id;
                    this.handle(client, message.event, message.args);
                });
                conn.on("close", () => this.members.delete(client));
            });
        }

        handle(client, event, args) {
            if (!client.userId) return;
            if (event === "join_game") this.joinGame(client, ...args);
            if (event === "make_move") this.makeMove(client, ...args);
            if (event === "resume") this.resume(client, ...args);
        }

        emitToRoom(event, data) {
            this.members.forEach((client) => client.emit(event, data));
        }

        // Returns whether the name is a new one
        setName({ userId }, name) {
            name = String(name ?? "").trim().slice(0, 20);
            this.game.names ??= {};
            if (!name || this.game.names[userId] === name) return false;
            this.game.names[userId] = name;
            return true;
        }

        joinGame(client, name) {
            const { game } = this;
            const alreadyIn = game.players.includes(client.userId);

            if (!alreadyIn && game.players.length === 2) {
                client.emit("player_joined", "Game is already full, please try join another room");
                return;
            }

            this.members.add(client);
            this.setName(client, name);
            if (alreadyIn) {
                client.emit("player_joined", `You are already in the game '${game.room}'`);
            }
            else {
                game.players.push(client.userId);
                client.emit("player_joined", `You joined the game '${game.room}'`);

                // If game now full, start the game and assign players
                if (game.players.length === 2) {
                    game.gameStarted = true;
                    game.white = game.players[Math.floor(Math.random() * 2)];
                    this.emitToRoom("game_started");
                }
                this.onPlayersChanged();
            }

            client.emit("joined_match", { game, user_id: client.userId });
            this.emitToRoom("player_joined", game);
        }

        makeMove(client, data, room) {
            const { game } = this;
            if (room !== game.room || !game.players.includes(client.userId) || !game.gameStarted) return;

            // Ensures the right player is moving
            const isWhite = client.userId === game.white;
            if ((game.game.status.includes("White to move") && isWhite) ||
                (game.game.status.includes("Black to move") && !isWhite)) {
                game.game = { status: String(data.status), board: String(data.board) };
                this.emitToRoom("game_update", game.game);
            }
        }

        // Reattaches a player after the previous host left, without restarting their board
        resume(client, lastGame, name) {
            const { players, gameStarted } = this.game;
            if (players.includes(client.userId)) {
                this.members.add(client);
                if (this.setName(client, name)) this.emitToRoom("player_joined", this.game);
            }
            else if (!gameStarted && lastGame.players.includes(client.userId) &&
                players.every((player) => lastGame.players.includes(player))) {
                // The old host reloaded and reopened the room empty, so give them the game back
                this.game = { ...lastGame, names: { ...lastGame.names, ...this.game.names } };
                this.emitToRoom("player_joined", this.game);
                this.members.add(client);
                this.onPlayersChanged();
            }
            else {
                this.joinGame(client, name);
            }
        }
    }

    // ---- Client: the part of the Socket.IO API that index.js uses ----

    class Socket {
        constructor() {
            this.userId = NTFSession.get().user_id;
            this.handlers = {};
            this.send = null;   // set while connected to a room
            this.queue = [];    // events emitted while not connected
            this.lastGame = null;
            this.name = "";
            setTimeout(() => this.receive("connect"));
        }

        on(event, handler) {
            (this.handlers[event] ??= []).push(handler);
        }

        emit(event, ...args) {
            args = clone(args);
            if (event === "join_game") {
                this.name = args[0].name;
                this.join(args[0].room);
            }
            else if (event === "make_move") {
                if (this.send) this.send(event, args);
                else this.queue.push([event, args]);
            }
        }

        // Cloned and deferred, as if it had come over the network
        receive(event, data) {
            const json = data === undefined ? undefined : JSON.stringify(data);
            const parse = () => (json === undefined ? undefined : JSON.parse(json));

            // Remember the game so that we can take over hosting it
            if (event === "joined_match") this.lastGame = parse().game;
            if (event === "player_joined" && typeof data === "object") this.lastGame = parse();
            if (event === "game_update" && this.lastGame) this.lastGame.game = parse();

            queueMicrotask(() => (this.handlers[event] ?? []).forEach((handler) => handler(parse())));
        }

        async join(room) {
            if (room === "") room = await findRoom(this.userId);
            await this.enter(room, "join_game");
        }

        attach(send, firstEvent) {
            this.send = send;
            send(firstEvent, firstEvent === "resume" ? [clone(this.lastGame), this.name] : [this.name]);
            this.queue.splice(0).forEach(([event, args]) => send(event, args));
        }

        // Host the room if nobody does, otherwise connect to its host
        async enter(room, firstEvent) {
            const id = await roomPeerId(room);
            const backoff = createBackoff();
            while (!leaving) {
                try {
                    this.host(await openPeer(id), room, firstEvent);
                    return;
                }
                catch (error) {
                    if (error.type !== "unavailable-id") {
                        console.log("Could not reach the PeerJS service, retrying:", error.message);
                        await backoff();
                        continue;
                    }
                }

                // The room already has a host
                let peer;
                try {
                    peer = await openPeer();
                    this.follow(peer, await connect(peer, id), room, firstEvent);
                    return;
                }
                catch (error) {
                    console.log("Could not reach the room, retrying:", error.message);
                    peer?.destroy();
                    await backoff();
                }
            }
        }

        host(peer, room, firstEvent) {
            const host = new RoomHost(peer, this.lastGame ? clone(this.lastGame) : {
                room,
                players: [],
                game: { status: "White to move", board: "start" },
                gameStarted: false,
            });
            const self = { userId: this.userId, emit: (event, data) => this.receive(event, data) };
            this.attach((event, args) => host.handle(self, event, args), firstEvent);
            advertise(host);
        }

        follow(peer, conn, room, firstEvent) {
            conn.on("data", ({ event, data }) => this.receive(event, data));
            conn.on("close", () => {
                this.send = null;
                peer.destroy();
                // The host left, so carry the game on from here
                if (!leaving && this.lastGame) this.enter(room, "resume");
            });
            this.attach((event, args) => conn.send({ event, args, user_id: this.userId }), firstEvent);
        }
    }

    window.io = () => new Socket();
})();
