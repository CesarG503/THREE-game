import { injectVpSystemStyles } from "@viper/ui-components";

export class ChatManager {
    networkManager: any;
    isChatOpen: boolean;
    canOpenChat?: () => boolean;

    constructor(networkManager: any, canOpenChat?: () => boolean) {
        this.networkManager = networkManager;
        this.isChatOpen = false;
        this.canOpenChat = canOpenChat;
        this.setupChatUI();
        this.setupEventListeners();
    }

    setupChatUI() {
        injectVpSystemStyles();

        const chatContainer = document.createElement("div");
        chatContainer.id = "chat-container";

        const messages = document.createElement("div");
        messages.id = "chat-messages";

        const inputContainer = document.createElement("div");
        inputContainer.id = "chat-input-container";
        inputContainer.hidden = true;

        const input = document.createElement("input");
        input.type = "text";
        input.id = "chat-input";
        input.className = "vp-input";
        input.placeholder = "Escribe un mensaje…";
        input.maxLength = 150;
        input.setAttribute("aria-label", "Mensaje de chat");
        inputContainer.appendChild(input);

        const hint = document.createElement("div");
        hint.id = "chat-hint";
        const desktopHint = document.createElement("span");
        desktopHint.className = "vp-chat-hint-desktop";
        const kbd = document.createElement("kbd");
        kbd.className = "vp-chat-kbd";
        kbd.textContent = "T";
        desktopHint.append("Presiona ", kbd, " para chatear");
        hint.appendChild(desktopHint);

        chatContainer.append(messages, inputContainer, hint);
        document.body.appendChild(chatContainer);
    }

    setupEventListeners() {
        const chatInput = document.getElementById("chat-input") as HTMLInputElement | null;
        if (!chatInput) return;

        document.addEventListener("keydown", (e) => {
            // Typing a "t" in any other text field (editors, forms) must not open the chat and steal focus.
            const target = e.target as HTMLElement | null;
            const typingElsewhere = Boolean(
                target && target !== chatInput &&
                (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable),
            );
            if ((e.key === "t" || e.key === "T") && !typingElsewhere) {
                if (!this.isChatOpen && document.activeElement !== chatInput) {
                    if (this.canOpenChat && !this.canOpenChat()) return;
                    e.preventDefault();
                    this.openChat();
                }
            }
            if (e.key === "Escape" && this.isChatOpen) {
                this.closeChat();
            }
            if (e.key === "Enter" && this.isChatOpen) {
                this.sendChatMessage();
            }
        });

        chatInput.addEventListener("focus", () => {
            document.dispatchEvent(new CustomEvent("chatFocus"));
        });
        chatInput.addEventListener("blur", () => {
            document.dispatchEvent(new CustomEvent("chatBlur"));
        });
    }

    openChat() {
        this.isChatOpen = true;
        const chatInputContainer = document.getElementById("chat-input-container") as HTMLElement | null;
        const chatInput = document.getElementById("chat-input") as HTMLInputElement | null;
        const chatHint = document.getElementById("chat-hint") as HTMLElement | null;

        if (!chatInputContainer || !chatInput || !chatHint) return;

        chatInputContainer.hidden = false;
        chatHint.classList.add("hidden");
        chatInput.focus();
    }

    closeChat() {
        this.isChatOpen = false;
        const chatInputContainer = document.getElementById("chat-input-container") as HTMLElement | null;
        const chatInput = document.getElementById("chat-input") as HTMLInputElement | null;
        const chatHint = document.getElementById("chat-hint") as HTMLElement | null;

        if (!chatInputContainer || !chatInput || !chatHint) return;

        chatInputContainer.hidden = true;
        chatHint.classList.remove("hidden");
        chatInput.value = "";
        chatInput.blur();
    }

    sendChatMessage() {
        const chatInput = document.getElementById("chat-input") as HTMLInputElement | null;
        if (!chatInput) return;

        const message = chatInput.value.trim();

        if (message && this.networkManager.isConnected) {
            this.networkManager.sendChatMessage(message);
        }
        const chatHint = document.getElementById("chat-hint") as HTMLElement | null;
        if (message && chatHint) {
            chatHint.classList.add("is-quiet");
        }
        this.closeChat();
    }

    addChatMessage(playerId: any, playerName: any, message: string) {
        const chatMessages = document.getElementById("chat-messages") as HTMLElement | null;
        if (!chatMessages) return;

        const isOwnMessage = playerId === this.networkManager.playerId;

        const msgEl = document.createElement("div");
        msgEl.className = isOwnMessage ? "chat-message is-own" : "chat-message";

        const safeId = String(playerId ?? "");
        const displayName = playerName || safeId.slice(-4);
        const color = this.getPlayerColor(safeId);

        const senderEl = document.createElement("span");
        senderEl.className = "sender";
        senderEl.style.color = color;
        senderEl.textContent = `${isOwnMessage ? "Tu" : displayName}:`;

        const textEl = document.createElement("span");
        textEl.textContent = message;

        msgEl.append(senderEl, textEl);

        chatMessages.appendChild(msgEl);
        chatMessages.scrollTop = chatMessages.scrollHeight;

        setTimeout(() => {
            if (msgEl.parentNode) {
                msgEl.classList.add("is-leaving");
                setTimeout(() => msgEl.remove(), 500);
            }
        }, 30000);
    }

    getPlayerColor(playerId: any) {
        const colors = [
            "var(--vp-indigo)",
            "var(--vp-red)",
            "var(--vp-green)",
            "var(--vp-amber)",
            "var(--vp-magenta)",
            "var(--vp-cyan)",
            "var(--vp-purple)",
            "var(--vp-accent-hover)",
        ];
        const safeId = String(playerId ?? "");
        const hash = safeId.split("").reduce((acc: number, char: string) => acc + char.charCodeAt(0), 0);
        return colors[hash % colors.length];
    }

    escapeHtml(text: string) {
        const div = document.createElement("div");
        div.textContent = text;
        return div.innerHTML;
    }
}
