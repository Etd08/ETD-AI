const API_BASE = "http://127.0.0.1:8000";

let activeChatId = null;
let chatHistory = [];
let isSending = false;

const views = {
    assistant: document.getElementById("view-assistant"),
    activity: document.getElementById("view-activity"),
    memory: document.getElementById("view-memory"),
    settings: document.getElementById("view-settings")
};

const navButtons = {
    assistant: document.getElementById("nav-assistant-btn"),
    activity: document.getElementById("nav-activity-btn"),
    memory: document.getElementById("nav-memory-btn"),
    settings: document.getElementById("nav-settings-btn")
};

const topbarEyebrow = document.getElementById("topbar-eyebrow");
const topbarHeading = document.getElementById("topbar-heading");

function switchView(viewName) {
    Object.entries(views).forEach(([name, el]) => {
        if (el) el.hidden = name !== viewName;
    });
    Object.entries(navButtons).forEach(([name, btn]) => {
        if (btn) btn.classList.toggle("active", name === viewName);
    });

    const titles = {
        assistant: ["WORKSPACE", "Assistant"],
        activity: ["TELEMETRY", "System Activity"],
        memory: ["NEURAL CORE", "Memory Dashboard"],
        settings: ["SYSTEM", "Settings & Status"]
    };
    const [eyebrow, heading] = titles[viewName] || ["WORKSPACE", "Assistant"];
    topbarEyebrow.textContent = eyebrow;
    topbarHeading.textContent = heading;

    document.getElementById("sidebar")?.classList.remove("open");

    if (viewName === "activity") loadActivity();
    if (viewName === "memory" && window.loadMemoryDashboard) window.loadMemoryDashboard();
    if (viewName === "settings") loadSettings();
}

Object.entries(navButtons).forEach(([name, btn]) => {
    btn?.addEventListener("click", () => switchView(name));
});

document.getElementById("profile-settings-trigger")?.addEventListener("click", () => switchView("settings"));
document.getElementById("mobile-menu")?.addEventListener("click", () => {
    document.getElementById("sidebar")?.classList.toggle("open");
});

// =========================================
// STATUS CHECK
// =========================================

async function checkSystemStatus() {
    const sDot = document.getElementById("sidebar-status-dot");
    const sText = document.getElementById("sidebar-status-text");
    const tDot = document.getElementById("top-status-dot");
    const tText = document.getElementById("top-status-text");
    const modelLabel = document.getElementById("sidebar-model-label");

    try {
        const res = await fetch(`${API_BASE}/api/status`);
        const data = await res.json();
        sDot.className = "status-dot online";
        tDot.className = "status-dot online";
        sText.textContent = "Backend Online";
        tText.textContent = "Connected";
        if (modelLabel && data.model) {
            modelLabel.textContent = `MODEL: ${data.model.toUpperCase()}`;
        }
    } catch {
        sDot.className = "status-dot offline";
        tDot.className = "status-dot offline";
        sText.textContent = "Backend Offline";
        tText.textContent = "Disconnected";
    }
}

// =========================================
// MULTI-CHAT MANAGEMENT
// =========================================

async function loadChatsList() {
    const listEl = document.getElementById("chat-history-list");
    const countEl = document.getElementById("sidebar-chat-count");
    try {
        const res = await fetch(`${API_BASE}/api/chats`);
        const data = await res.json();
        const chats = data.chats || [];
        countEl.textContent = chats.length;

        if (!chats.length) {
            listEl.innerHTML = `<div class="chat-history-empty">No conversations yet</div>`;
            return;
        }

        listEl.innerHTML = "";
        chats.forEach(chat => {
            const item = document.createElement("div");
            item.className = `chat-history-item ${chat.id === activeChatId ? "active" : ""}`;
            item.innerHTML = `
                <span class="chat-history-title">${escapeHtml(chat.title)}</span>
                <button class="chat-delete-btn" title="Delete chat" type="button">✕</button>
            `;
            item.querySelector(".chat-history-title").addEventListener("click", () => openChat(chat.id));
            item.querySelector(".chat-delete-btn").addEventListener("click", async (e) => {
                e.stopPropagation();
                await fetch(`${API_BASE}/api/chats/${chat.id}`, { method: "DELETE" });
                if (activeChatId === chat.id) startNewChat();
                loadChatsList();
            });
            listEl.appendChild(item);
        });
    } catch {
        listEl.innerHTML = `<div class="chat-history-empty">Failed to load chats</div>`;
    }
}

async function openChat(chatId) {
    switchView("assistant");
    try {
        const res = await fetch(`${API_BASE}/api/chats/${chatId}`);
        const data = await res.json();
        activeChatId = chatId;
        chatHistory = (data.messages || []).map(m => ({ role: m.role, content: m.content }));
        document.getElementById("active-chat-indicator").textContent = data.chat?.title || "Conversation";
        renderMessages();
        loadChatsList();
    } catch (err) {
        console.error(err);
    }
}

function startNewChat() {
    activeChatId = null;
    chatHistory = [];
    document.getElementById("active-chat-indicator").textContent = "New Conversation";
    renderMessages();
    loadChatsList();
    switchView("assistant");
}

document.getElementById("new-chat-btn")?.addEventListener("click", startNewChat);

function renderMessages() {
    const welcome = document.getElementById("welcome-screen");
    const container = document.getElementById("messages-container");

    if (!chatHistory.length) {
        welcome.hidden = false;
        container.hidden = true;
        container.innerHTML = "";
        return;
    }

    welcome.hidden = true;
    container.hidden = false;
    container.innerHTML = "";

    chatHistory.forEach(msg => {
        const div = document.createElement("div");
        div.className = `message ${msg.role}`;
        div.textContent = msg.content;
        container.appendChild(div);
    });

    container.scrollTop = container.scrollHeight;
}

async function sendMessage(textOverride = null) {
    if (isSending) return;
    const input = document.getElementById("chat-input");
    const text = (textOverride !== null ? textOverride : input.value).trim();
    if (!text) return;

    if (textOverride === null) {
        input.value = "";
        input.style.height = "auto";
    }

    chatHistory.push({ role: "user", content: text });
    renderMessages();

    isSending = true;
    const sendBtn = document.getElementById("send-btn");
    sendBtn.disabled = true;

    try {
        const res = await fetch(`${API_BASE}/api/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                message: text,
                history: chatHistory.slice(0, -1),
                chat_id: activeChatId
            })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Chat error");

        activeChatId = data.chat_id;
        chatHistory.push({ role: "assistant", content: data.reply });
        renderMessages();
        loadChatsList();
    } catch (err) {
        chatHistory.push({ role: "assistant", content: `Error: ${err.message}` });
        renderMessages();
    } finally {
        isSending = false;
        sendBtn.disabled = false;
    }
}

document.getElementById("send-btn")?.addEventListener("click", () => sendMessage());
document.getElementById("chat-input")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
});

document.querySelectorAll(".quick-card").forEach(card => {
    card.addEventListener("click", () => {
        const prompt = card.getAttribute("data-prompt");
        if (prompt) sendMessage(prompt);
    });
});

// =========================================
// ACTIVITY VIEW
// =========================================

async function loadActivity() {
    const listEl = document.getElementById("activity-list");
    try {
        const res = await fetch(`${API_BASE}/api/activity`);
        const data = await res.json();
        document.getElementById("stat-chats").textContent = data.stats?.chats ?? 0;
        document.getElementById("stat-messages").textContent = data.stats?.messages ?? 0;
        document.getElementById("stat-memories").textContent = data.stats?.memories ?? 0;

        const logs = data.logs || [];
        if (!logs.length) {
            listEl.innerHTML = `<div class="empty-state">No activity recorded yet.</div>`;
            return;
        }

        listEl.innerHTML = logs.map(l => `
            <div class="activity-item">
                <span class="activity-badge">${escapeHtml(l.event_type)}</span>
                <div class="activity-main">
                    <strong>${escapeHtml(l.title)}</strong>
                    <small>${escapeHtml(l.detail || "")}</small>
                </div>
                <span class="activity-time">${escapeHtml(l.created_at || "")}</span>
            </div>
        `).join("");
    } catch {
        listEl.innerHTML = `<div class="empty-state">Failed to load activity.</div>`;
    }
}

document.getElementById("clear-activity-btn")?.addEventListener("click", async () => {
    await fetch(`${API_BASE}/api/activity`, { method: "DELETE" });
    loadActivity();
});

// =========================================
// SETTINGS VIEW
// =========================================

async function loadSettings() {
    try {
        const res = await fetch(`${API_BASE}/api/settings`);
        const data = await res.json();
        const s = data.settings || {};
        const sys = data.system || {};

        document.getElementById("status-backend").textContent = `Online (v${sys.backend_version || "1.0.0"})`;
        document.getElementById("status-ollama").textContent = sys.ollama_online ? "Online" : "Offline";
        document.getElementById("status-active-model").textContent = s.model || "—";
        const badge = document.getElementById("settings-status-badge");
        badge.innerHTML = sys.ollama_online ? "<i></i> ONLINE" : "<i></i> OFFLINE";

        const modelSelect = document.getElementById("setting-model");
        const models = sys.available_models?.length ? sys.available_models : [s.model || "qwen2.5:3b"];
        modelSelect.innerHTML = models.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join("");
        modelSelect.value = s.model || models[0];

        const tempInput = document.getElementById("setting-temperature");
        tempInput.value = s.temperature || "0.7";
        document.getElementById("temp-value").textContent = tempInput.value;

        document.getElementById("setting-auto-memory").checked = (s.memory_auto_extract ?? "true") === "true";
        document.getElementById("setting-user-name").value = s.user_name || "Tanmay";
        document.getElementById("setting-ai-name").value = s.ai_name || "ETD";
        document.getElementById("setting-accent-theme").value = s.accent_theme || "violet-cyan";
        document.getElementById("setting-system-prompt").value = s.system_prompt_extra || "";

        applyPersonalization(s);
    } catch (err) {
        console.error("Failed to load settings:", err);
    }
}

function applyPersonalization(s) {
    const userName = s.user_name || "Tanmay";
    const aiName = s.ai_name || "ETD";
    const theme = s.accent_theme || "violet-cyan";

    document.body.setAttribute("data-theme", theme);
    document.getElementById("welcome-user-name").textContent = `${userName}?`;
    document.getElementById("profile-user-name").textContent = userName;
    document.getElementById("profile-avatar").textContent = userName.charAt(0).toUpperCase();
    document.getElementById("brand-ai-name").textContent = aiName;
}

document.getElementById("setting-temperature")?.addEventListener("input", (e) => {
    document.getElementById("temp-value").textContent = e.target.value;
});

document.getElementById("save-settings-btn")?.addEventListener("click", async () => {
    const statusEl = document.getElementById("settings-save-status");
    const payload = {
        model: document.getElementById("setting-model").value,
        temperature: document.getElementById("setting-temperature").value,
        memory_auto_extract: document.getElementById("setting-auto-memory").checked ? "true" : "false",
        user_name: document.getElementById("setting-user-name").value.trim() || "Tanmay",
        ai_name: document.getElementById("setting-ai-name").value.trim() || "ETD",
        accent_theme: document.getElementById("setting-accent-theme").value,
        system_prompt_extra: document.getElementById("setting-system-prompt").value
    };

    try {
        const res = await fetch(`${API_BASE}/api/settings`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ settings: payload })
        });
        const data = await res.json();
        applyPersonalization(data.settings);
        checkSystemStatus();
        statusEl.textContent = "Settings saved and applied!";
        setTimeout(() => { statusEl.textContent = ""; }, 3000);
    } catch {
        statusEl.textContent = "Failed to save settings.";
    }
});

function escapeHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

document.getElementById("chat-search-input")?.addEventListener("input", async (e) => {
    const q = e.target.value.trim();
    if (!q) {
        loadChatsList();
        return;
    }

    const listEl = document.getElementById("chat-history-list");
    try {
        const res = await fetch(`${API_BASE}/api/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        const results = data.results || [];

        if (!results.length) {
            listEl.innerHTML = `<div class="chat-history-empty">No matching chats or messages</div>`;
            return;
        }

        listEl.innerHTML = "";
        results.forEach(item => {
            const row = document.createElement("div");
            row.className = `chat-history-item ${item.id === activeChatId ? "active" : ""}`;
            row.innerHTML = `
                <div style="flex:1; min-width:0;">
                    <span class="chat-history-title">${escapeHtml(item.title)}</span>
                    ${item.matched_message ? `<span class="chat-search-snippet">${escapeHtml(item.matched_message)}</span>` : ""}
                </div>
            `;
            row.addEventListener("click", () => openChat(item.id));
            listEl.appendChild(row);
        });
    } catch {
        listEl.innerHTML = `<div class="chat-history-empty">Search failed</div>`;
    }
});

// INIT
checkSystemStatus();
loadChatsList();
loadSettings();
setInterval(checkSystemStatus, 15000);
