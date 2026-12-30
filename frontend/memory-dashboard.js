const MEMORY_API = "http://127.0.0.1:8000";

async function loadMemoryDashboard() {
    const countEl = document.getElementById("memory-count");
    const labelEl = document.getElementById("memory-record-label");
    const summaryEl = document.getElementById("memory-summary-content");
    const listEl = document.getElementById("memory-list");

    try {
        const res = await fetch(`${MEMORY_API}/api/memories`);
        const data = await res.json();
        const memories = data.memories || [];

        countEl.textContent = memories.length;
        labelEl.textContent = `${memories.length} RECORDS`;
        summaryEl.textContent = data.summary || "Your memory profile is currently empty.";

        if (!memories.length) {
            listEl.innerHTML = `<div class="empty-state">No memories stored yet. Use the command box above to add some!</div>`;
            return;
        }

        listEl.innerHTML = "";
        memories.forEach(mem => {
            const card = document.createElement("div");
            card.className = "memory-item-card";
            card.innerHTML = `
                <div>
                    <strong>${escapeMemHtml(mem.memory_key.replace(/_/g, " "))}</strong>
                    <p>${escapeMemHtml(mem.memory_value)}</p>
                </div>
                <button class="memory-delete-btn" title="Delete memory" type="button">✕</button>
            `;
            card.querySelector(".memory-delete-btn").addEventListener("click", async () => {
                await fetch(`${MEMORY_API}/api/memories/${mem.id}`, { method: "DELETE" });
                loadMemoryDashboard();
            });
            listEl.appendChild(card);
        });
    } catch {
        summaryEl.textContent = "Failed to load memory profile.";
        listEl.innerHTML = `<div class="empty-state">Error connecting to backend.</div>`;
    }
}

async function runMemoryCommand() {
    const input = document.getElementById("memory-command-input");
    const statusEl = document.getElementById("memory-command-status");
    const cmd = input.value.trim();
    if (!cmd) return;

    statusEl.textContent = "Processing command...";
    try {
        const res = await fetch(`${MEMORY_API}/api/memory/command`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ command: cmd })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Command failed");

        input.value = "";
        statusEl.textContent = data.message || "Memory updated.";
        loadMemoryDashboard();
    } catch (err) {
        statusEl.textContent = `Error: ${err.message}`;
    }
}

document.getElementById("memory-command-btn")?.addEventListener("click", runMemoryCommand);
document.getElementById("memory-command-input")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        e.preventDefault();
        runMemoryCommand();
    }
});

document.getElementById("clear-all-memories-btn")?.addEventListener("click", async () => {
    await fetch(`${MEMORY_API}/api/memories`, { method: "DELETE" });
    document.getElementById("memory-command-status").textContent = "All memories cleared.";
    loadMemoryDashboard();
});

function escapeMemHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

window.loadMemoryDashboard = loadMemoryDashboard;
