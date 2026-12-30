from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Literal, Optional, Dict, Any
from pathlib import Path
import urllib.request
import urllib.error
import sqlite3
import json
import re
import uuid


# =========================================
# ETD — PERSONAL INTELLIGENCE SYSTEM
# VERSION 1.0.0 — FULL WORKSPACE & MEMORY
# =========================================

DEFAULT_MODEL = "qwen2.5:3b"
OLLAMA_CHAT_URL = "http://127.0.0.1:11434/api/chat"
OLLAMA_TAGS_URL = "http://127.0.0.1:11434/api/tags"

app = FastAPI(
    title="ETD",
    description="Personal Intelligence System",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5500",
        "http://127.0.0.1:5500"
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type"],
)


# =========================================
# DATABASE
# =========================================

DB_PATH = Path(__file__).resolve().parent / "etd_memory.db"

DEFAULT_SETTINGS = {
    "model": DEFAULT_MODEL,
    "user_name": "Tanmay",
    "ai_name": "ETD",
    "temperature": "0.7",
    "memory_auto_extract": "true",
    "accent_theme": "nitro",
    "compact_mode": "false",
    "show_timestamps": "true",
    "system_prompt_extra": "",
    "particle_enabled": "true",
    "particle_count": "24",
    "particle_tail": "14",
    "custom_themes": "[]"
}


def get_db():
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def init_db():
    with get_db() as db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS memories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                memory_key TEXT NOT NULL UNIQUE,
                memory_value TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        db.execute("""
            CREATE TABLE IF NOT EXISTS chats (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        db.execute("""
            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                chat_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE
            )
        """)
        db.execute("""
            CREATE TABLE IF NOT EXISTS activity_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                event_type TEXT NOT NULL,
                title TEXT NOT NULL,
                detail TEXT DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        db.execute("""
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        for k, v in DEFAULT_SETTINGS.items():
            db.execute("""
                INSERT OR IGNORE INTO settings (key, value)
                VALUES (?, ?)
            """, (k, v))
        db.commit()


init_db()


# =========================================
# ACTIVITY LOGGING
# =========================================

def log_activity(event_type: str, title: str, detail: str = ""):
    try:
        with get_db() as db:
            db.execute("""
                INSERT INTO activity_logs (event_type, title, detail)
                VALUES (?, ?, ?)
            """, (event_type, title[:120], detail[:300]))
            db.commit()
    except Exception:
        pass


# =========================================
# SETTINGS HELPERS
# =========================================

def get_all_settings() -> Dict[str, str]:
    with get_db() as db:
        rows = db.execute("SELECT key, value FROM settings").fetchall()
    result = dict(DEFAULT_SETTINGS)
    for row in rows:
        result[row["key"]] = row["value"]
    return result


def update_settings_map(updates: Dict[str, Any]) -> Dict[str, str]:
    with get_db() as db:
        for k, v in updates.items():
            if k in DEFAULT_SETTINGS:
                db.execute("""
                    INSERT INTO settings (key, value, updated_at)
                    VALUES (?, ?, CURRENT_TIMESTAMP)
                    ON CONFLICT(key) DO UPDATE SET
                        value = excluded.value,
                        updated_at = CURRENT_TIMESTAMP
                """, (k, str(v)))
        db.commit()
    return get_all_settings()


# =========================================
# MEMORY STORAGE
# =========================================

def normalize_key(key: str) -> str:
    key = key.strip().lower()
    key = re.sub(r"[^a-z0-9_ ]", "", key)
    key = re.sub(r"\s+", "_", key)
    return key[:50].strip("_")


def save_memory(key: str, value: str) -> bool:
    key = normalize_key(key)
    value = str(value).strip()

    if not key or not value or len(value) > 300:
        return False

    with get_db() as db:
        db.execute("""
            INSERT INTO memories (memory_key, memory_value)
            VALUES (?, ?)
            ON CONFLICT(memory_key)
            DO UPDATE SET
                memory_value = excluded.memory_value,
                updated_at = CURRENT_TIMESTAMP
        """, (key, value))
        db.commit()

    return True


def get_memories():
    with get_db() as db:
        rows = db.execute("""
            SELECT id, memory_key, memory_value,
                   created_at, updated_at
            FROM memories
            ORDER BY memory_key COLLATE NOCASE
        """).fetchall()

    return [dict(row) for row in rows]


def delete_memory_by_key(key: str) -> bool:
    key = normalize_key(key)
    with get_db() as db:
        cursor = db.execute(
            "DELETE FROM memories WHERE memory_key = ?",
            (key,)
        )
        db.commit()
    return cursor.rowcount > 0


def delete_memory_by_id(memory_id: int) -> bool:
    with get_db() as db:
        cursor = db.execute(
            "DELETE FROM memories WHERE id = ?",
            (memory_id,)
        )
        db.commit()
    return cursor.rowcount > 0


# =========================================
# MEMORY SUMMARY
# =========================================

def build_memory_summary() -> str:
    memories = get_memories()

    if not memories:
        return "Your memory profile is currently empty."

    sections = {
        "IDENTITY": [],
        "PROJECTS": [],
        "PREFERENCES": [],
        "OTHER INFORMATION": []
    }

    for item in memories:
        key = item["memory_key"]
        value = item["memory_value"]
        line = f"{key.replace('_', ' ').title()}: {value}"

        if key in ("name", "age", "location", "occupation", "role"):
            sections["IDENTITY"].append(line)
        elif any(word in key for word in ("project", "codename", "goal", "work", "stack")):
            sections["PROJECTS"].append(line)
        elif any(word in key for word in ("favorite", "favourite", "prefer", "interest", "theme", "language")):
            sections["PREFERENCES"].append(line)
        else:
            sections["OTHER INFORMATION"].append(line)

    output = ["ETD MEMORY PROFILE"]
    for section, items in sections.items():
        if items:
            output.append("")
            output.append(section)
            for item in items:
                output.append(f"- {item}")

    return "\n".join(output)


def format_memories() -> str:
    return build_memory_summary()


# =========================================
# AUTOMATIC MEMORY EXTRACTION
# =========================================

def extract_memory(text: str):
    clean = text.strip()
    lower = clean.lower()

    patterns = [
        (r"\bmy name is ([a-zA-Z0-9 ._-]{2,40})", "name"),
        (r"\bi am (\d{1,3}) years old", "age"),
        (r"\bi live in ([a-zA-Z0-9 ,._-]{2,60})", "location"),
        (r"\bi work as (?:a |an )?([a-zA-Z0-9 ,._-]{2,60})", "occupation"),
        (r"\bmy favorite ([a-zA-Z0-9 _-]{2,30}) is ([^.!?\n]{1,100})", None),
        (r"\bmy favourite ([a-zA-Z0-9 _-]{2,30}) is ([^.!?\n]{1,100})", None),
        (r"\bi am working on ([^.!?\n]{2,100})", "current_project"),
        (r"\bmy project is ([^.!?\n]{2,100})", "current_project"),
    ]

    for pattern, fixed_key in patterns:
        match = re.search(pattern, lower)
        if match:
            if fixed_key:
                val = clean[match.start(1):match.end(1)].strip()
                return fixed_key, val
            else:
                k = f"favorite_{match.group(1).strip()}"
                val = clean[match.start(2):match.end(2)].strip()
                return k, val
    return None


# =========================================
# OLLAMA COMMUNICATION
# =========================================

def get_ollama_models():
    try:
        req = urllib.request.Request(OLLAMA_TAGS_URL, method="GET")
        with urllib.request.urlopen(req, timeout=3) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return [m.get("name") for m in data.get("models", []) if m.get("name")]
    except Exception:
        return []


def ask_ollama(messages, model: Optional[str] = None, temperature: float = 0.7) -> str:
    settings = get_all_settings()
    chosen_model = model or settings.get("model") or DEFAULT_MODEL

    payload = {
        "model": chosen_model,
        "messages": messages,
        "stream": False,
        "options": {
            "temperature": temperature
        }
    }

    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        OLLAMA_CHAT_URL,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST"
    )

    with urllib.request.urlopen(req, timeout=120) as response:
        result = json.loads(response.read().decode("utf-8"))
        return result.get("message", {}).get("content", "").strip()


# =========================================
# REQUEST MODELS
# =========================================

class HistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=8000)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=8000)
    history: list[HistoryMessage] = Field(default_factory=list)
    chat_id: Optional[str] = None


class MemoryCommandRequest(BaseModel):
    command: str = Field(..., min_length=1, max_length=500)


class MemoryUpdateRequest(BaseModel):
    key: str = Field(..., min_length=1, max_length=50)
    value: str = Field(..., min_length=1, max_length=300)


class ChatCreateRequest(BaseModel):
    title: Optional[str] = "New Conversation"


class ChatRenameRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=100)


class SettingsUpdateRequest(BaseModel):
    settings: Dict[str, Any]


# =========================================
# SYSTEM & STATUS ENDPOINTS
# =========================================

@app.get("/api/status")
async def status():
    settings = get_all_settings()
    models = get_ollama_models()
    return {
        "status": "online",
        "system": settings.get("ai_name", "ETD"),
        "version": "1.0.0",
        "model": settings.get("model", DEFAULT_MODEL),
        "ollama_online": len(models) > 0,
        "available_models": models,
        "memory_count": len(get_memories())
    }


# =========================================
# MEMORY COMMANDS (DETERMINISTIC + AI FALLBACK)
# =========================================

def parse_memory_command_deterministic(cmd: str):
    text = cmd.strip()
    lower = text.lower()

    if lower in ("clear all", "clear memory", "clear memories", "forget everything", "reset memory"):
        return {"action": "clear_all"}

    if lower in ("show", "show memory", "list", "list memories", "summary"):
        return {"action": "summary"}

    # Forget / delete patterns
    forget_match = re.match(r"^(?:forget|delete|remove|erase)\s+(?:my\s+)?(.+)$", text, re.IGNORECASE)
    if forget_match:
        key = normalize_key(forget_match.group(1))
        if key:
            return {"action": "delete", "key": key}

    # Remember / set / update patterns: "remember X is Y", "set X to Y", "update X as Y", "save X: Y"
    kv_patterns = [
        r"^(?:remember|save|store|note)\s+(?:that\s+)?(?:my\s+)?([a-zA-Z0-9 _-]{2,40}?)\s+(?:is|are|=|:)\s+(.+)$",
        r"^(?:update|change|set)\s+(?:my\s+)?([a-zA-Z0-9 _-]{2,40}?)\s+(?:to|as|is|=|:)\s+(.+)$",
        r"^([a-zA-Z0-9 _-]{2,40}?)\s*[:=]\s*(.+)$",
    ]
    for pat in kv_patterns:
        m = re.match(pat, text, re.IGNORECASE)
        if m:
            key = normalize_key(m.group(1))
            val = m.group(2).strip().rstrip(".")
            if key and val:
                return {"action": "save", "key": key, "value": val}

    return None


@app.post("/api/memory/command")
def memory_command(request: MemoryCommandRequest):
    cmd = request.command.strip()
    parsed = parse_memory_command_deterministic(cmd)

    if not parsed:
        # AI fallback for natural language memory commands
        prompt = (
            "You are a strict JSON parser for a personal memory database. "
            "Convert the user's command into ONE JSON object with no extra text.\n"
            "Valid actions:\n"
            '1) {"action": "save", "key": "snake_case_key", "value": "short value"}\n'
            '2) {"action": "delete", "key": "snake_case_key"}\n'
            '3) {"action": "clear_all"}\n'
            '4) {"action": "unknown"}\n'
            f"Current keys: {[m['memory_key'] for m in get_memories()]}\n"
            f"User command: {cmd}"
        )
        try:
            raw = ask_ollama([{"role": "user", "content": prompt}], temperature=0.1)
            match = re.search(r"\{.*\}", raw, re.DOTALL)
            if match:
                parsed = json.loads(match.group(0))
        except Exception:
            parsed = {"action": "unknown"}

    action = (parsed or {}).get("action", "unknown")

    if action == "save":
        key = parsed.get("key", "")
        value = parsed.get("value", "")
        if save_memory(key, value):
            log_activity("memory", f"Saved memory: {key}", value)
            return {
                "status": "success",
                "action": "save",
                "message": f"Saved '{key.replace('_', ' ')}' → {value}",
                "summary": build_memory_summary(),
                "memories": get_memories()
            }
        raise HTTPException(status_code=400, detail="Could not save memory. Provide a valid key and value.")

    if action == "delete":
        key = parsed.get("key", "")
        if delete_memory_by_key(key):
            log_activity("memory", f"Forgot memory: {key}", "Deleted via command")
            return {
                "status": "success",
                "action": "delete",
                "message": f"Forgot '{key.replace('_', ' ')}'.",
                "summary": build_memory_summary(),
                "memories": get_memories()
            }
        raise HTTPException(status_code=404, detail=f"No memory found for '{key.replace('_', ' ')}'.")

    if action == "clear_all":
        with get_db() as db:
            db.execute("DELETE FROM memories")
            db.commit()
        log_activity("memory", "Cleared all memories", "Memory reset via command")
        return {
            "status": "success",
            "action": "clear_all",
            "message": "All memories cleared.",
            "summary": build_memory_summary(),
            "memories": []
        }

    if action == "summary":
        return {
            "status": "success",
            "action": "summary",
            "message": "Memory summary refreshed.",
            "summary": build_memory_summary(),
            "memories": get_memories()
        }

    raise HTTPException(
        status_code=400,
        detail="Could not understand memory command. Try: 'remember my favorite color is blue' or 'forget favorite_color'."
    )


@app.post("/api/memory/update")
async def update_memory(request: MemoryUpdateRequest):
    key = normalize_key(request.key)
    if not save_memory(key, request.value):
        raise HTTPException(status_code=400, detail="Invalid memory information")

    log_activity("memory", f"Updated memory: {key}", request.value)
    return {
        "status": "success",
        "message": "Memory updated",
        "summary": build_memory_summary(),
        "memories": get_memories()
    }


@app.get("/api/memories")
async def read_memories():
    memories = get_memories()
    return {
        "status": "success",
        "count": len(memories),
        "summary": build_memory_summary(),
        "memories": memories
    }


@app.delete("/api/memories/{memory_id}")
async def delete_memory(memory_id: int):
    if not delete_memory_by_id(memory_id):
        raise HTTPException(status_code=404, detail="Memory not found")

    log_activity("memory", f"Deleted memory #{memory_id}", "Removed from dashboard")
    return {
        "status": "success",
        "message": "Memory deleted",
        "summary": build_memory_summary()
    }


@app.delete("/api/memories")
async def clear_memories():
    with get_db() as db:
        db.execute("DELETE FROM memories")
        db.commit()

    log_activity("memory", "Cleared all memories", "Cleared from dashboard")
    return {
        "status": "success",
        "message": "All memories cleared",
        "summary": build_memory_summary()
    }


# =========================================
# CHATS & CONVERSATIONS
# =========================================

@app.get("/api/chats")
async def list_chats():
    with get_db() as db:
        rows = db.execute("""
            SELECT c.id, c.title, c.created_at, c.updated_at,
                   COUNT(m.id) AS message_count
            FROM chats c
            LEFT JOIN messages m ON c.id = m.chat_id
            GROUP BY c.id
            ORDER BY c.updated_at DESC
        """).fetchall()
    return {"status": "success", "chats": [dict(r) for r in rows]}


@app.post("/api/chats")
async def create_chat(request: ChatCreateRequest):
    chat_id = str(uuid.uuid4())[:8]
    title = (request.title or "New Conversation").strip()[:100] or "New Conversation"
    with get_db() as db:
        db.execute("INSERT INTO chats (id, title) VALUES (?, ?)", (chat_id, title))
        db.commit()
    log_activity("chat", f"Started new chat", title)
    return {"status": "success", "chat": {"id": chat_id, "title": title, "message_count": 0}}


@app.get("/api/chats/{chat_id}")
async def get_chat(chat_id: str):
    with get_db() as db:
        chat = db.execute("SELECT * FROM chats WHERE id = ?", (chat_id,)).fetchone()
        if not chat:
            raise HTTPException(status_code=404, detail="Chat not found")
        msgs = db.execute("""
            SELECT id, role, content, created_at
            FROM messages
            WHERE chat_id = ?
            ORDER BY id ASC
        """, (chat_id,)).fetchall()
    return {
        "status": "success",
        "chat": dict(chat),
        "messages": [dict(m) for m in msgs]
    }


@app.put("/api/chats/{chat_id}")
async def rename_chat(chat_id: str, request: ChatRenameRequest):
    with get_db() as db:
        cursor = db.execute(
            "UPDATE chats SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (request.title.strip()[:100], chat_id)
        )
        db.commit()
    if cursor.rowcount == 0:
        raise HTTPException(status_code=404, detail="Chat not found")
    return {"status": "success", "message": "Chat renamed"}


@app.delete("/api/chats/{chat_id}")
async def delete_chat(chat_id: str):
    with get_db() as db:
        cursor = db.execute("DELETE FROM chats WHERE id = ?", (chat_id,))
        db.commit()
    if cursor.rowcount == 0:
        raise HTTPException(status_code=404, detail="Chat not found")
    log_activity("chat", f"Deleted chat {chat_id}", "Removed conversation")
    return {"status": "success", "message": "Chat deleted"}


@app.get("/api/search")
async def search_chats_and_messages(q: str = ""):
    query = q.strip()
    if not query:
        return {"status": "success", "results": []}

    pattern = f"%{query}%"
    with get_db() as db:
        rows = db.execute("""
            SELECT DISTINCT
                c.id,
                c.title,
                c.updated_at,
                (
                    SELECT m2.content
                    FROM messages m2
                    WHERE m2.chat_id = c.id AND m2.content LIKE ?
                    ORDER BY m2.id DESC
                    LIMIT 1
                ) AS matched_message
            FROM chats c
            LEFT JOIN messages m ON c.id = m.chat_id
            WHERE c.title LIKE ? OR m.content LIKE ?
            ORDER BY c.updated_at DESC
            LIMIT 25
        """, (pattern, pattern, pattern)).fetchall()

    return {"status": "success", "results": [dict(r) for r in rows]}


# =========================================
# ACTIVITY LOGS
# =========================================

@app.get("/api/activity")
async def get_activity(limit: int = 50):
    with get_db() as db:
        logs = db.execute("""
            SELECT id, event_type, title, detail, created_at
            FROM activity_logs
            ORDER BY id DESC
            LIMIT ?
        """, (min(limit, 200),)).fetchall()
        chat_count = db.execute("SELECT COUNT(*) FROM chats").fetchone()[0]
        msg_count = db.execute("SELECT COUNT(*) FROM messages").fetchone()[0]
        mem_count = db.execute("SELECT COUNT(*) FROM memories").fetchone()[0]

    return {
        "status": "success",
        "stats": {
            "chats": chat_count,
            "messages": msg_count,
            "memories": mem_count
        },
        "logs": [dict(l) for l in logs]
    }


@app.delete("/api/activity")
async def clear_activity():
    with get_db() as db:
        db.execute("DELETE FROM activity_logs")
        db.commit()
    return {"status": "success", "message": "Activity logs cleared"}


# =========================================
# SETTINGS
# =========================================

@app.get("/api/settings")
async def read_settings():
    settings = get_all_settings()
    models = get_ollama_models()
    return {
        "status": "success",
        "settings": settings,
        "system": {
            "ollama_online": len(models) > 0,
            "available_models": models,
            "backend_version": "1.0.0",
            "db_path": str(DB_PATH)
        }
    }


@app.put("/api/settings")
async def write_settings(request: SettingsUpdateRequest):
    updated = update_settings_map(request.settings)
    log_activity("system", "Updated system settings", ", ".join(request.settings.keys()))
    return {"status": "success", "settings": updated}


# =========================================
# AI CHAT + PERSISTENT MEMORY
# =========================================

def get_recent_chats_context(exclude_chat_id: Optional[str], limit: int = 10) -> str:
    with get_db() as db:
        if exclude_chat_id:
            rows = db.execute("""
                SELECT c.title, m.role, m.content
                FROM messages m
                JOIN chats c ON c.id = m.chat_id
                WHERE m.chat_id != ?
                ORDER BY m.id DESC
                LIMIT ?
            """, (exclude_chat_id, limit)).fetchall()
        else:
            rows = db.execute("""
                SELECT c.title, m.role, m.content
                FROM messages m
                JOIN chats c ON c.id = m.chat_id
                ORDER BY m.id DESC
                LIMIT ?
            """, (limit,)).fetchall()

    if not rows:
        return "No previous conversations."

    lines = []
    for r in reversed(rows):
        snippet = r["content"].replace("\n", " ")[:180]
        lines.append(f"[{r['title']}] {r['role']}: {snippet}")
    return "\n".join(lines)


@app.post("/api/chat")
def chat(request: ChatRequest):
    if not request.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    settings = get_all_settings()
    user_name = settings.get("user_name", "Tanmay")
    ai_name = settings.get("ai_name", "ETD")
    extra_prompt = settings.get("system_prompt_extra", "").strip()
    temp = float(settings.get("temperature", "0.7") or 0.7)
    auto_extract = settings.get("memory_auto_extract", "true").lower() == "true"

    # Check if user issued a direct memory command in chat
    memory_action_note = ""
    saved_mem = False
    cmd_parsed = parse_memory_command_deterministic(request.message)
    if cmd_parsed:
        act = cmd_parsed.get("action")
        if act == "save" and save_memory(cmd_parsed.get("key", ""), cmd_parsed.get("value", "")):
            saved_mem = True
            memory_action_note = f"Memory updated: saved '{cmd_parsed['key']}' = '{cmd_parsed['value']}'."
            log_activity("memory", f"Chat memory save: {cmd_parsed['key']}", cmd_parsed["value"])
        elif act == "delete" and delete_memory_by_key(cmd_parsed.get("key", "")):
            saved_mem = True
            memory_action_note = f"Memory updated: forgot '{cmd_parsed['key']}'."
            log_activity("memory", f"Chat memory delete: {cmd_parsed['key']}", "Removed via chat")
        elif act == "clear_all":
            with get_db() as db:
                db.execute("DELETE FROM memories")
                db.commit()
            saved_mem = True
            memory_action_note = "Memory updated: cleared all memories."
            log_activity("memory", "Chat memory clear", "Cleared all via chat")

    if not saved_mem and auto_extract:
        extracted = extract_memory(request.message)
        if extracted and save_memory(*extracted):
            saved_mem = True
            memory_action_note = f"Auto-saved memory: '{extracted[0]}' = '{extracted[1]}'."
            log_activity("memory", f"Auto-saved memory: {extracted[0]}", extracted[1])

    system_prompt = (
        f"You are {ai_name}, a futuristic, intelligent, concise personal AI assistant for {user_name}. "
        "You run locally on their desktop. Be helpful, sharp, and natural.\n"
        "IMPORTANT: You DO have persistent memory. Always check SAVED USER MEMORY PROFILE and RECENT PREVIOUS CHATS CONTEXT below and use those facts to give a personalized answer. Never say you have no memory if facts are listed below.\n"
        + (f"\nCUSTOM INSTRUCTIONS:\n{extra_prompt}\n" if extra_prompt else "")
        + (f"\nJUST EXECUTED MEMORY ACTION:\n{memory_action_note}\n" if memory_action_note else "")
        + "\nSAVED USER MEMORY PROFILE:\n"
        + format_memories()
        + "\n\nRECENT PREVIOUS CHATS CONTEXT:\n"
        + get_recent_chats_context(request.chat_id)
    )

    messages = [{"role": "system", "content": system_prompt}]
    for item in request.history[-12:]:
        messages.append(item.model_dump())
    messages.append({"role": "user", "content": request.message})

    chat_id = request.chat_id
    if not chat_id:
        chat_id = str(uuid.uuid4())[:8]
        title = request.message.strip()[:42] + ("..." if len(request.message.strip()) > 42 else "")
        with get_db() as db:
            db.execute("INSERT INTO chats (id, title) VALUES (?, ?)", (chat_id, title))
            db.commit()
    else:
        with get_db() as db:
            existing = db.execute("SELECT title FROM chats WHERE id = ?", (chat_id,)).fetchone()
            if not existing:
                title = request.message.strip()[:42] + ("..." if len(request.message.strip()) > 42 else "")
                db.execute("INSERT INTO chats (id, title) VALUES (?, ?)", (chat_id, title))
                db.commit()
            elif existing["title"] == "New Conversation":
                title = request.message.strip()[:42] + ("..." if len(request.message.strip()) > 42 else "")
                db.execute("UPDATE chats SET title = ? WHERE id = ?", (title, chat_id))
                db.commit()

    try:
        reply = ask_ollama(messages, model=settings.get("model"), temperature=temp)
        if not reply:
            raise HTTPException(status_code=502, detail="Empty response from local AI")

        with get_db() as db:
            db.execute(
                "INSERT INTO messages (chat_id, role, content) VALUES (?, 'user', ?)",
                (chat_id, request.message)
            )
            db.execute(
                "INSERT INTO messages (chat_id, role, content) VALUES (?, 'assistant', ?)",
                (chat_id, reply)
            )
            db.execute(
                "UPDATE chats SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                (chat_id,)
            )
            db.commit()

        saved_mem = False
        if auto_extract:
            extracted = extract_memory(request.message)
            if extracted and save_memory(*extracted):
                saved_mem = True
                log_activity("memory", f"Auto-saved memory: {extracted[0]}", extracted[1])

        log_activity("chat", "AI response generated", request.message[:80])

        return {
            "reply": reply,
            "chat_id": chat_id,
            "model": settings.get("model", DEFAULT_MODEL),
            "status": "success",
            "memory": "active",
            "saved_memory": saved_mem
        }

    except urllib.error.URLError as error:
        raise HTTPException(status_code=503, detail=f"Local AI connection failed: {error}")
    except TimeoutError:
        raise HTTPException(status_code=504, detail="Local AI request timed out")
