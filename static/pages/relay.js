// A way around for two browsers that cannot connect directly, as an add-on or a network may prevent it.
// They both connect to a public MQTT broker and send each other messages through it.
//
// Anyone can listen there, so everything is encrypted with a key that only the two browsers know (see
// socket.js). When one of them leaves in any way, the broker tells the other with its "will".
window.NTFRelay = (() => {
    // All are tried at once, and the first that works is used
    const BROKERS = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt"];
    const HELLO_EVERY = 1000;
    const PACE = 150; // ms between packets, as brokers drop those that come too fast
    const PING_EVERY = 45000, KEEP_ALIVE = 150; // ms and s: browsers slow down the timers of hidden tabs
    const CONNECTED = 2, MESSAGE = 3, SUBSCRIBED = 9;

    const encoder = new TextEncoder(), decoder = new TextDecoder();
    const sized = (value) => {
        const bytes = typeof value === "string" ? encoder.encode(value) : value;
        return [bytes.length >> 8, bytes.length & 255, ...bytes];
    };

    function packet(type, body) {
        const length = [];
        let rest = body.length;
        do {
            length.push((rest & 127) | (rest > 127 ? 128 : 0));
            rest >>= 7;
        } while (rest);
        return new Uint8Array([type, ...length, ...body]);
    }

    // Has the parts of a PeerJS connection that socket.js uses
    class Link {
        constructor(broker, key, isHost) {
            this.isHost = isHost;
            this.handlers = {};
            this.open = this.closed = false;
            this.sent = this.received = this.last = 0;
            this.pending = [];
            this.buffer = new Uint8Array();
            this.sending = this.receiving = Promise.resolve();
            this.timers = [];
            this.connect(broker, key).catch(() => this.close());
        }

        on(event, handler) {
            (this.handlers[event] ??= []).push(handler);
        }

        emit(event, data) {
            (this.handlers[event] ?? []).forEach((handler) => handler(data));
        }

        async connect(broker, key) {
            const hash = (text) => crypto.subtle.digest("SHA-256", encoder.encode(text));
            this.key = await crypto.subtle.importKey("raw", await hash(`key ${key}`), "AES-GCM", false, ["encrypt", "decrypt"]);
            const topic = "ntfchess/" + Array.from(new Uint8Array(await hash(`topic ${key}`)), (b) => b.toString(16).padStart(2, "0")).join("");
            this.from = topic + (this.isHost ? "/guest" : "/host");
            this.to = topic + (this.isHost ? "/host" : "/guest");
            const will = await this.encrypt({ messages: [{ kind: "bye" }] });
            if (this.closed) return;

            this.socket = new WebSocket(broker, "mqtt");
            this.socket.binaryType = "arraybuffer";
            this.socket.onopen = () => this.socket.send(packet(0x10, [
                ...sized("MQTT"), 4, 0x06, KEEP_ALIVE >> 8, KEEP_ALIVE & 255,
                ...sized(crypto.randomUUID().slice(0, 23)), ...sized(this.to), ...sized(will),
            ]));
            this.socket.onmessage = ({ data }) => this.read(new Uint8Array(data));
            this.socket.onclose = () => this.close();
        }

        async encrypt(message) {
            const iv = crypto.getRandomValues(new Uint8Array(12));
            const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, this.key, encoder.encode(JSON.stringify(message)));
            return new Uint8Array([...iv, ...new Uint8Array(data)]);
        }

        // Splits what arrives into packets
        read(bytes) {
            this.buffer = new Uint8Array([...this.buffer, ...bytes]);
            while (this.buffer.length > 1) {
                let length = 0, start = 1, more = true;
                for (let shift = 0; more; shift += 7) {
                    if (start >= this.buffer.length) return;
                    length |= (this.buffer[start] & 127) << shift;
                    more = this.buffer[start++] > 127;
                }
                if (this.buffer.length < start + length) return;
                const type = this.buffer[0] >> 4, body = this.buffer.slice(start, start + length);
                this.buffer = this.buffer.slice(start + length);
                this.handle(type, body);
            }
        }

        handle(type, body) {
            if (type === CONNECTED) {
                if (body[1]) return this.close(); // refused
                this.socket.send(packet(0x82, [0, 1, ...sized(this.from), 0]));
                this.timers.push(setInterval(() => this.socket.send(packet(0xC0, [])), PING_EVERY));
            }
            if (type === SUBSCRIBED && !this.isHost) {
                this.post("hello");
                this.timers.push(setInterval(() => { if (!this.open) this.post("hello"); }, HELLO_EVERY));
            }
            if (type === MESSAGE) {
                const data = body.slice(2 + (body[0] << 8) + body[1]);
                this.receiving = this.receiving.then(() => this.receive(data));
            }
        }

        async receive(data) {
            let number, messages;
            try {
                const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: data.slice(0, 12) }, this.key, data.slice(12));
                ({ number, messages } = JSON.parse(decoder.decode(plain)));
            }
            catch { return; } // from someone else
            if (number <= this.received) return;
            // Players connect again if a packet was lost
            if (this.open && number && number !== this.received + 1) return this.close();
            this.received = number;

            for (const { kind, data } of messages) {
                if (this.closed) return;
                if (kind === "bye") return this.close();
                if (kind === (this.isHost ? "hello" : "ready") && !this.open) {
                    this.open = true;
                    // First, so that it goes ahead of what is sent on opening
                    if (this.isHost) this.post("ready");
                    this.emit("open");
                }
                else if (kind === "hello") this.post("ready");
                if (kind === "data" && this.open) this.emit("data", data);
            }
        }

        // What comes up while waiting goes into the same packet, so that it arrives together
        post(kind, data) {
            this.pending.push({ kind, data });
            this.sending = this.sending.then(async () => {
                if (!this.pending.length) return;
                const wait = this.last + PACE - Date.now();
                if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
                this.last = Date.now();
                const bytes = await this.encrypt({ number: ++this.sent, messages: this.pending.splice(0) });
                if (this.socket.readyState === WebSocket.OPEN) this.socket.send(packet(0x30, [...sized(this.to), ...bytes]));
            });
        }

        send(data) {
            if (this.open) this.post("data", data);
        }

        // Without a goodbye to the broker, so that it sends the will
        close() {
            if (this.closed) return;
            this.closed = true;
            this.open = false;
            this.timers.forEach(clearInterval);
            // What was sent last should still arrive, unless the page is being left
            this.sending.finally(() => this.socket?.close());
            this.emit("close");
        }
    }

    return { connect: (key, isHost) => BROKERS.map((broker) => new Link(broker, key, isHost)) };
})();
