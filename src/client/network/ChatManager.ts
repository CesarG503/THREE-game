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
        const chatContainer = document.createElement("div");
        chatContainer.id = "chat-container";
        chatContainer.innerHTML = `
      <div id="chat-messages"></div>
      <div id="chat-input-container" style="display: none;">
        <input type="text" id="chat-input" placeholder="Escribe un mensaje..." maxlength="150">
      </div>
      <div id="chat-hint">Presiona T para chatear</div>
    `;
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

        chatInputContainer.style.display = "block";
        chatHint.classList.add("hidden");
        chatInput.focus();
    }

    closeChat() {
        this.isChatOpen = false;
        const chatInputContainer = document.getElementById("chat-input-container") as HTMLElement | null;
        const chatInput = document.getElementById("chat-input") as HTMLInputElement | null;
        const chatHint = document.getElementById("chat-hint") as HTMLElement | null;

        if (!chatInputContainer || !chatInput || !chatHint) return;

        chatInputContainer.style.display = "none";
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
        this.closeChat();
    }

    addChatMessage(playerId: any, playerName: any, message: string) {
        const chatMessages = document.getElementById("chat-messages") as HTMLElement | null;
        if (!chatMessages) return;

        const isOwnMessage = playerId === this.networkManager.playerId;

        const msgEl = document.createElement("div");
        msgEl.className = "chat-message";

        const displayName = playerName || playerId.slice(-4);
        const color = this.getPlayerColor(playerId);

        msgEl.innerHTML = `<span class="sender" style="color: ${color}">${isOwnMessage ? "Tu" : this.escapeHtml(displayName)}:</span> ${this.escapeHtml(message)}`;

        chatMessages.appendChild(msgEl);
        chatMessages.scrollTop = chatMessages.scrollHeight;

        setTimeout(() => {
            if (msgEl.parentNode) {
                msgEl.style.opacity = "0";
                msgEl.style.transition = "opacity 0.5s";
                setTimeout(() => msgEl.remove(), 500);
            }
        }, 30000);
    }

    getPlayerColor(playerId: any) {
        const colors = ["#4488ff", "#ff4444", "#44ff44", "#ffff44", "#ff44ff", "#44ffff", "#ff8844", "#8844ff"];
        const hash = playerId.split("").reduce((acc: any, char: any) => acc + char.charCodeAt(0), 0);
        return colors[hash % colors.length];
    }

    escapeHtml(text: string) {
        const div = document.createElement("div");
        div.textContent = text;
        return div.innerHTML;
    }
}
