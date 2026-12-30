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

const appContainerEl = document.querySelector(".app-container");

function setSidebarOpen(isOpen) {
    if (!appContainerEl) return;
    appContainerEl.classList.toggle("sidebar-open", Boolean(isOpen));
}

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

    // Always close sidebar & restore fullscreen main content together
    setSidebarOpen(false);

    if (viewName === "activity") loadActivity();
    if (viewName === "memory" && window.loadMemoryDashboard) window.loadMemoryDashboard();
    if (viewName === "settings") loadSettings();
}

Object.entries(navButtons).forEach(([name, btn]) => {
    btn?.addEventListener("click", () => switchView(name));
});

document.getElementById("profile-settings-trigger")?.addEventListener("click", () => switchView("settings"));
document.getElementById("mobile-menu")?.addEventListener("click", () => {
    setSidebarOpen(!appContainerEl?.classList.contains("sidebar-open"));
});

// DRAG TO RESIZE SIDEBAR
(() => {
    const resizer = document.getElementById("sidebar-resizer");
    const appContainer = document.querySelector(".app-container");
    if (!resizer || !appContainer) return;
    let isResizing = false;

    resizer.addEventListener("mousedown", (e) => {
        isResizing = true;
        document.body.style.cursor = "ew-resize";
        e.preventDefault();
    });

    window.addEventListener("mousemove", (e) => {
        if (!isResizing) return;
        const newWidth = Math.min(440, Math.max(220, e.clientX));
        appContainer.style.setProperty("--sidebar-width", `${newWidth}px`);
    });

    window.addEventListener("mouseup", () => {
        if (isResizing) {
            isResizing = false;
            document.body.style.cursor = "";
        }
    });
})();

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

function renderMessages(showLoading = false, revealLast = false) {
    const welcome = document.getElementById("welcome-screen");
    const container = document.getElementById("messages-container");

    if (!chatHistory.length && !showLoading) {
        welcome.classList.remove("evaporating");
        welcome.hidden = false;
        container.hidden = true;
        container.innerHTML = "";
        return;
    }

    if (!welcome.hidden && !welcome.classList.contains("evaporating")) {
        welcome.classList.add("evaporating");
        setTimeout(() => {
            welcome.hidden = true;
        }, 340);
    } else {
        welcome.hidden = true;
    }

    container.hidden = false;
    container.innerHTML = "";

    chatHistory.forEach((msg, idx) => {
        const div = document.createElement("div");
        const isReveal = revealLast && idx === chatHistory.length - 1 && msg.role === "assistant";
        div.className = `message ${msg.role}${isReveal ? " reveal-in" : ""}`;
        div.textContent = msg.content;
        container.appendChild(div);
    });

    if (showLoading) {
        const loader = document.createElement("div");
        loader.className = "message assistant loading-hud";
        loader.id = "active-loading-hud";
        loader.textContent = "ETD // PROCESSING RESPONSE...";
        container.appendChild(loader);
    }

    container.scrollTop = container.scrollHeight;
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function sendMessage(textOverride = null) {
    if (isSending) return;
    const input = document.getElementById("chat-input");
    const inputBar = input?.closest(".input-bar");
    const text = (textOverride !== null ? textOverride : input.value).trim();
    if (!text) return;

    isSending = true;
    const sendBtn = document.getElementById("send-btn");
    sendBtn.disabled = true;

    // Asphalt left-to-right wipe animation across the input bar before sending
    if (inputBar) {
        inputBar.classList.remove("sending-wipe");
        void inputBar.offsetWidth;
        inputBar.classList.add("sending-wipe");
        await sleep(340);
    }

    if (textOverride === null) {
        input.value = "";
        input.style.height = "auto";
        input.style.overflowY = "hidden";
    }

    if (inputBar) {
        setTimeout(() => inputBar.classList.remove("sending-wipe"), 120);
    }

    chatHistory.push({ role: "user", content: text });
    renderMessages(true);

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

        // Close processing box right-to-left before revealing the response left-to-right
        const loader = document.getElementById("active-loading-hud");
        if (loader) {
            loader.classList.add("closing");
            await sleep(310);
        }

        chatHistory.push({ role: "assistant", content: data.reply });
        renderMessages(false, true);
        loadChatsList();
    } catch (err) {
        const loader = document.getElementById("active-loading-hud");
        if (loader) {
            loader.classList.add("closing");
            await sleep(280);
        }
        chatHistory.push({ role: "assistant", content: `Error: ${err.message}` });
        renderMessages(false, true);
    } finally {
        isSending = false;
        sendBtn.disabled = false;
    }
}

document.getElementById("send-btn")?.addEventListener("click", () => sendMessage());
const chatInputEl = document.getElementById("chat-input");
chatInputEl?.addEventListener("input", () => {
    chatInputEl.style.height = "auto";
    const maxH = 168; // 8 lines
    if (chatInputEl.scrollHeight > maxH) {
        chatInputEl.style.height = `${maxH}px`;
        chatInputEl.style.overflowY = "auto";
    } else {
        chatInputEl.style.height = `${chatInputEl.scrollHeight}px`;
        chatInputEl.style.overflowY = "hidden";
    }
});
chatInputEl?.addEventListener("keydown", (e) => {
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
        document.getElementById("setting-accent-theme").value = s.accent_theme || "nitro";
        document.getElementById("setting-system-prompt").value = s.system_prompt_extra || "";
        const pEnabled = (s.particle_enabled ?? "true") === "true";
        const pCount = parseInt(s.particle_count || "24", 10);
        const pTail = parseInt(s.particle_tail || "14", 10);
        document.getElementById("setting-particles-enabled").checked = pEnabled;
        document.getElementById("setting-particle-count").value = pCount;
        document.getElementById("particle-count-value").textContent = pCount;
        document.getElementById("setting-particle-tail").value = pTail;
        document.getElementById("particle-tail-value").textContent = pTail;

        try {
            customThemes = JSON.parse(s.custom_themes || "[]");
        } catch {
            customThemes = [];
        }
        renderCustomThemes(s.accent_theme);

        applyPersonalization(s);
    } catch (err) {
        console.error("Failed to load settings:", err);
    }
}

let customThemes = [];

function applyPersonalization(s) {
    const userName = s.user_name || "Tanmay";
    const aiName = s.ai_name || "ETD";
    const theme = s.accent_theme || "nitro";

    const custom = customThemes.find(t => t.id === theme);
    if (custom) {
        document.body.removeAttribute("data-theme");
        document.body.style.setProperty("--accent-primary", custom.c1);
        document.body.style.setProperty("--accent-secondary", custom.c2);
        document.body.style.setProperty("--accent-gradient", `linear-gradient(135deg, ${custom.c1}, ${custom.c2})`);
        document.body.style.setProperty("--border-glow", `${custom.c1}77`);
    } else {
        document.body.style.removeProperty("--accent-primary");
        document.body.style.removeProperty("--accent-secondary");
        document.body.style.removeProperty("--accent-gradient");
        document.body.style.removeProperty("--border-glow");
        document.body.setAttribute("data-theme", theme);
    }

    const welcomeModel = document.getElementById("welcome-model-name");
    if (welcomeModel && s.model) welcomeModel.textContent = s.model;
    document.getElementById("profile-user-name").textContent = userName;
    document.getElementById("profile-avatar").textContent = userName.charAt(0).toUpperCase();

    if (window.ETDParticles) {
        window.ETDParticles.configure({
            enabled: (s.particle_enabled ?? "true") === "true",
            count: parseInt(s.particle_count || "24", 10),
            tail: parseInt(s.particle_tail || "14", 10)
        });
    }
}

function renderCustomThemes(activeThemeId) {
    const list = document.getElementById("custom-themes-list");
    if (!list) return;
    list.innerHTML = "";
    customThemes.forEach(t => {
        const chip = document.createElement("div");
        chip.className = `custom-theme-chip ${activeThemeId === t.id ? "active" : ""}`;
        chip.innerHTML = `
            <span class="custom-theme-dot" style="background: linear-gradient(135deg, ${t.c1}, ${t.c2});"></span>
            <span>${escapeHtml(t.name)}</span>
            <button type="button" style="background:none;border:none;color:var(--text-muted);cursor:pointer;">✕</button>
        `;
        chip.addEventListener("click", (e) => {
            if (e.target.tagName === "BUTTON") {
                customThemes = customThemes.filter(x => x.id !== t.id);
                autoSaveSettings({ custom_themes: JSON.stringify(customThemes) });
                renderCustomThemes(document.getElementById("setting-accent-theme").value);
                return;
            }
            autoSaveSettings({ accent_theme: t.id });
            renderCustomThemes(t.id);
        });
        list.appendChild(chip);
    });
}

document.getElementById("save-custom-theme-btn")?.addEventListener("click", () => {
    if (customThemes.length >= 10) {
        document.getElementById("settings-save-status").textContent = "Max 10 custom themes allowed.";
        return;
    }
    const name = document.getElementById("custom-theme-name").value.trim() || `Custom ${customThemes.length + 1}`;
    const c1 = document.getElementById("custom-color-1").value;
    const c2 = document.getElementById("custom-color-2").value;
    const id = `custom-${Date.now()}`;
    customThemes.push({ id, name, c1, c2 });
    document.getElementById("custom-theme-name").value = "";
    autoSaveSettings({ custom_themes: JSON.stringify(customThemes), accent_theme: id });
    renderCustomThemes(id);
});

let autoSaveTimer = null;
async function autoSaveSettings(override = null) {
    const statusEl = document.getElementById("settings-save-status");
    const payload = override || {
        model: document.getElementById("setting-model").value,
        temperature: document.getElementById("setting-temperature").value,
        memory_auto_extract: document.getElementById("setting-auto-memory").checked ? "true" : "false",
        user_name: document.getElementById("setting-user-name").value.trim() || "Tanmay",
        ai_name: document.getElementById("setting-ai-name").value.trim() || "ETD",
        accent_theme: document.getElementById("setting-accent-theme").value,
        system_prompt_extra: document.getElementById("setting-system-prompt").value,
        particle_enabled: document.getElementById("setting-particles-enabled").checked ? "true" : "false",
        particle_count: document.getElementById("setting-particle-count").value,
        particle_tail: document.getElementById("setting-particle-tail").value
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
        if (statusEl) {
            statusEl.textContent = "Auto-saved!";
            setTimeout(() => { statusEl.textContent = ""; }, 1800);
        }
    } catch {
        if (statusEl) statusEl.textContent = "Auto-save failed.";
    }
}

function scheduleAutoSave() {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => autoSaveSettings(), 400);
}

["setting-model", "setting-auto-memory", "setting-accent-theme", "setting-particles-enabled"].forEach(id => {
    document.getElementById(id)?.addEventListener("change", () => autoSaveSettings());
});

["setting-temperature", "setting-particle-count", "setting-particle-tail"].forEach(id => {
    document.getElementById(id)?.addEventListener("input", (e) => {
        if (id === "setting-temperature") document.getElementById("temp-value").textContent = e.target.value;
        if (id === "setting-particle-count") document.getElementById("particle-count-value").textContent = e.target.value;
        if (id === "setting-particle-tail") document.getElementById("particle-tail-value").textContent = e.target.value;
        scheduleAutoSave();
    });
});

["setting-user-name", "setting-ai-name", "setting-system-prompt"].forEach(id => {
    document.getElementById(id)?.addEventListener("input", scheduleAutoSave);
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
