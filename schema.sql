CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, plate TEXT NOT NULL, kind TEXT NOT NULL, text TEXT, media TEXT, mime TEXT, created_at INTEGER NOT NULL, device TEXT, ip TEXT, reports INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0, area TEXT, lat REAL, lon REAL, nick TEXT);
CREATE INDEX IF NOT EXISTS idx_plate ON messages(plate, id);
CREATE INDEX IF NOT EXISTS idx_device ON messages(device, created_at);
CREATE INDEX IF NOT EXISTS idx_recent ON messages(created_at);
CREATE TABLE IF NOT EXISTS reports (msg_id INTEGER NOT NULL, device TEXT NOT NULL, PRIMARY KEY(msg_id, device));
CREATE TABLE IF NOT EXISTS subs (plate TEXT NOT NULL, device TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(plate, device));
CREATE TABLE IF NOT EXISTS push_subs (device TEXT PRIMARY KEY, endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, lang TEXT, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS nicks (device TEXT PRIMARY KEY, nick TEXT, nick_key TEXT, changed_at INTEGER NOT NULL, pub TEXT);
CREATE TABLE IF NOT EXISTS cars (plate TEXT PRIMARY KEY, make TEXT, model TEXT, year INTEGER, color TEXT, device TEXT, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS votes (plate TEXT NOT NULL, device TEXT NOT NULL, v INTEGER NOT NULL, ip TEXT, created_at INTEGER NOT NULL, PRIMARY KEY(plate, device));
CREATE TABLE IF NOT EXISTS agent_subs (token TEXT NOT NULL, plate TEXT NOT NULL, webhook TEXT, created_at INTEGER NOT NULL, last_status INTEGER, last_at INTEGER, PRIMARY KEY(token, plate));
CREATE TABLE IF NOT EXISTS agent_tokens (token TEXT PRIMARY KEY, cursor INTEGER NOT NULL DEFAULT 0, ip TEXT, created_at INTEGER NOT NULL);
-- The plate column in every table holds the key '<CC>:<PLATE>', e.g. 'AE:CC89576'.
