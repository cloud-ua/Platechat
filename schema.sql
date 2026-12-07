CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, plate TEXT NOT NULL, kind TEXT NOT NULL, text TEXT, media TEXT, mime TEXT, created_at INTEGER NOT NULL, device TEXT, ip TEXT, reports INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0, area TEXT, lat REAL, lon REAL);
CREATE INDEX IF NOT EXISTS idx_plate ON messages(plate, id);
CREATE INDEX IF NOT EXISTS idx_device ON messages(device, created_at);
CREATE INDEX IF NOT EXISTS idx_recent ON messages(created_at);
CREATE TABLE IF NOT EXISTS reports (msg_id INTEGER NOT NULL, device TEXT NOT NULL, PRIMARY KEY(msg_id, device));
CREATE TABLE IF NOT EXISTS subs (plate TEXT NOT NULL, device TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(plate, device));
