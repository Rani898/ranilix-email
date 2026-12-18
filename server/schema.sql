-- Ranilix Email database (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt          TEXT NOT NULL,
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- Device/IP/location info per session, shown in Settings so a user can see and log out their devices.
-- Replaces the earlier session_info table (dropped below) with added geo columns from Cloudflare.
DROP TABLE IF EXISTS session_info;
CREATE TABLE IF NOT EXISTS device_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL,
  ip         TEXT,
  user_agent TEXT,
  country    TEXT,
  city       TEXT,
  region     TEXT,
  timezone   TEXT,
  network    TEXT,
  created_at INTEGER NOT NULL,
  last_seen  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_device_sessions_user ON device_sessions(user_id);

CREATE TABLE IF NOT EXISTS messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  folder     TEXT NOT NULL DEFAULT 'inbox',   -- inbox | sent | trash
  from_name  TEXT NOT NULL DEFAULT '',
  from_addr  TEXT NOT NULL DEFAULT '',
  to_addr    TEXT NOT NULL DEFAULT '',
  subject    TEXT NOT NULL DEFAULT '',
  body       TEXT NOT NULL DEFAULT '',        -- plain text only (never raw HTML)
  date       INTEGER NOT NULL,
  is_read    INTEGER NOT NULL DEFAULT 0,
  starred    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_messages_user_folder ON messages(user_id, folder, date);

-- Simple fixed-window rate limiting (signups, logins, sends)
CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT PRIMARY KEY,
  count        INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

-- File attachments. The file bytes live in Workers KV (binding FILES) under kv_key;
-- several rows can share one kv_key (e.g. an internal message copied to each recipient).
CREATE TABLE IF NOT EXISTS attachments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  filename   TEXT NOT NULL,
  mime       TEXT NOT NULL DEFAULT 'application/octet-stream',
  size       INTEGER NOT NULL,
  kv_key     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_attachments_message ON attachments(message_id);
CREATE INDEX IF NOT EXISTS idx_attachments_user ON attachments(user_id);
CREATE INDEX IF NOT EXISTS idx_attachments_kv ON attachments(kv_key);

-- Per-user status kept outside the users table so this file can be re-run safely.
CREATE TABLE IF NOT EXISTS user_meta (
  user_id       INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  suspended     INTEGER NOT NULL DEFAULT 0,
  last_login_at INTEGER
);

-- Announcements the admin sent to every inbox.
CREATE TABLE IF NOT EXISTS broadcasts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  subject    TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  sent_by    TEXT NOT NULL,
  recipients INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS broadcast_messages (
  broadcast_id INTEGER NOT NULL REFERENCES broadcasts(id) ON DELETE CASCADE,
  message_id   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_broadcast_messages ON broadcast_messages(broadcast_id);

-- Site-wide settings (announcement banner, open/closed sign-ups).
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Fast "latest message" lookup for the inbox's frequent new-mail check.
CREATE INDEX IF NOT EXISTS idx_messages_user_id ON messages(user_id, id);

-- "Connect Google": one linked Gmail account per user. Tokens are encrypted by the Worker.
CREATE TABLE IF NOT EXISTS google_accounts (
  user_id        INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  google_email   TEXT NOT NULL DEFAULT '',
  refresh_enc    TEXT NOT NULL,
  access_enc     TEXT,
  access_expires INTEGER NOT NULL DEFAULT 0,
  connected_at   INTEGER NOT NULL
);
-- One-time codes that tie Google's redirect back to the user who started it.
CREATE TABLE IF NOT EXISTS oauth_states (
  state      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL,
  return_to  TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Addresses created from a signed-in browser belong to the same person (owner).
-- A user with no row here is their own owner.
CREATE TABLE IF NOT EXISTS account_owners (
  user_id  INTEGER PRIMARY KEY,
  owner_id INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_owners_owner ON account_owners(owner_id);
-- Per-person address limit set by an admin (default is 5 in the Worker).
CREATE TABLE IF NOT EXISTS account_limits (
  owner_id     INTEGER PRIMARY KEY,
  max_accounts INTEGER NOT NULL
);

-- Account settings: display name, email signature and profile photo (small data URL).
CREATE TABLE IF NOT EXISTS profiles (
  user_id      INTEGER PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  signature    TEXT NOT NULL DEFAULT '',
  avatar       TEXT,
  updated_at   INTEGER NOT NULL DEFAULT 0
);
-- "Report a problem" messages from users, shown in the admin panel.
CREATE TABLE IF NOT EXISTS reports (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER,
  email      TEXT NOT NULL,
  category   TEXT NOT NULL,
  message    TEXT NOT NULL,
  page       TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  status     TEXT NOT NULL DEFAULT 'open'
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at);
-- Screenshots attached to a report (up to 3, stored as small JPEG/PNG data URLs).
CREATE TABLE IF NOT EXISTS report_images (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id  INTEGER NOT NULL,
  data       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_report_images ON report_images(report_id);
-- Devices that turned on push notifications (one row per device + account).
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint   TEXT NOT NULL,
  user_id    INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (endpoint, user_id)
);

-- Discord accounts linked to Ranilix addresses with /verify (code_hash is set while a code is pending).
CREATE TABLE IF NOT EXISTS discord_links (
  discord_id   TEXT PRIMARY KEY,
  user_id      INTEGER NOT NULL,
  code_hash    TEXT,
  code_expires INTEGER NOT NULL DEFAULT 0,
  attempts     INTEGER NOT NULL DEFAULT 0,
  verified_at  INTEGER
);

-- Live support chat (the help window on the site). Visitors who aren't logged in are known by the hash of a random key.
CREATE TABLE IF NOT EXISTS support_threads (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER,
  guest_hash   TEXT,
  name         TEXT,
  email        TEXT,
  topic        TEXT,
  status       TEXT NOT NULL DEFAULT 'open',
  rating       INTEGER,
  lang         TEXT,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  last_from    TEXT,
  last_preview TEXT,
  user_unread  INTEGER NOT NULL DEFAULT 0,
  admin_unread INTEGER NOT NULL DEFAULT 0,
  page         TEXT,
  user_agent   TEXT
);
CREATE INDEX IF NOT EXISTS idx_support_user ON support_threads(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_support_guest ON support_threads(guest_hash, updated_at);
CREATE INDEX IF NOT EXISTS idx_support_status ON support_threads(status, updated_at);
CREATE TABLE IF NOT EXISTS support_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id  INTEGER NOT NULL,
  sender     TEXT NOT NULL,
  author     TEXT,
  body       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_support_msgs ON support_messages(thread_id, id);

-- Conversations handed from the AI desk to a human (Rani); the AI stops answering these.
CREATE TABLE IF NOT EXISTS support_human (
  thread_id INTEGER PRIMARY KEY,
  at        INTEGER NOT NULL
);

-- Auto-reply ("out of office"). One reply per sender every few days (auto_reply_log).
CREATE TABLE IF NOT EXISTS auto_replies (
  user_id    INTEGER PRIMARY KEY,
  enabled    INTEGER NOT NULL DEFAULT 0,
  subject    TEXT,
  body       TEXT,
  starts_at  INTEGER,
  ends_at    INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auto_reply_log (
  user_id INTEGER NOT NULL,
  sender  TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, sender)
);
-- Temporary addresses (tmp-xxxxxxxx@domain) that deliver to their owner's inbox until they expire.
CREATE TABLE IF NOT EXISTS temp_addresses (
  local      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL,
  label      TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  received   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_temp_user ON temp_addresses(user_id, expires_at);
-- Who may create temporary addresses when the admin picked "chosen people".
CREATE TABLE IF NOT EXISTS temp_access (
  user_id    INTEGER PRIMARY KEY,
  granted_by TEXT,
  granted_at INTEGER NOT NULL
);
-- Support team: people who can answer support chats and reports without being full admins.
CREATE TABLE IF NOT EXISTS staff_roles (
  user_id    INTEGER PRIMARY KEY,
  role       TEXT NOT NULL,
  granted_by TEXT,
  granted_at INTEGER NOT NULL
);

-- Drive: personal files and folders. Bytes live in R2 (binding DRIVE) or KV (FILES); storage_key points there.
CREATE TABLE IF NOT EXISTS drive_files (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL,
  parent_id   INTEGER,
  name        TEXT NOT NULL,
  is_folder   INTEGER NOT NULL DEFAULT 0,
  size        INTEGER NOT NULL DEFAULT 0,
  mime        TEXT,
  storage_key TEXT,
  share_token TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_drive_parent ON drive_files(user_id, parent_id);
CREATE INDEX IF NOT EXISTS idx_drive_share ON drive_files(share_token);
CREATE INDEX IF NOT EXISTS idx_drive_key ON drive_files(storage_key);
-- A cover image/GIF a user can set on a folder (bytes live in the same R2/KV store; token serves it).
CREATE TABLE IF NOT EXISTS drive_folder_covers (
  folder_id   INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL,
  storage_key TEXT NOT NULL,
  mime        TEXT,
  token       TEXT NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_folder_covers_token ON drive_folder_covers(token);
-- Per-person drive size set by an admin (otherwise the default from settings).
CREATE TABLE IF NOT EXISTS drive_quota (
  user_id     INTEGER PRIMARY KEY,
  quota_bytes INTEGER NOT NULL,
  set_by      TEXT,
  set_at      INTEGER NOT NULL
);
-- How many times a shared drive file was downloaded through its link.
CREATE TABLE IF NOT EXISTS drive_share_stats (
  file_id   INTEGER PRIMARY KEY,
  downloads INTEGER NOT NULL DEFAULT 0
);
-- Big drive uploads in progress (R2 multipart): the browser sends the file in parts.
CREATE TABLE IF NOT EXISTS drive_uploads (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL,
  r2_upload_id TEXT NOT NULL,
  storage_key  TEXT NOT NULL,
  name         TEXT NOT NULL,
  size         INTEGER NOT NULL,
  mime         TEXT,
  parent_id    INTEGER,
  created_at   INTEGER NOT NULL
);
-- Short-lived links to stream or download a drive file (a video player can't send a login header).
CREATE TABLE IF NOT EXISTS drive_links (
  token      TEXT PRIMARY KEY,
  file_id    INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Who opened a shared drive link: time, kind of device and rough place (no IP address is kept).
CREATE TABLE IF NOT EXISTS drive_share_visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  share_id INTEGER NOT NULL,
  item_id INTEGER,
  item_name TEXT,
  kind TEXT NOT NULL,
  visitor TEXT,
  device TEXT,
  os TEXT,
  browser TEXT,
  country TEXT,
  city TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_share_visits ON drive_share_visits (share_id, at);

-- Share link options: view_only = people with the link can watch but must ask to download.
CREATE TABLE IF NOT EXISTS drive_share_opts (
  file_id INTEGER PRIMARY KEY,
  view_only INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

-- "May I download this?" requests from people with a view-only link.
CREATE TABLE IF NOT EXISTS drive_share_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  share_id INTEGER NOT NULL,
  key_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  device TEXT,
  os TEXT,
  browser TEXT,
  country TEXT,
  city TEXT,
  created_at INTEGER NOT NULL,
  decided_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_share_requests ON drive_share_requests (share_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_share_requests_key ON drive_share_requests (key_hash);

-- People the owner blocked from a share link. `visitor` is the 12-char code from the visit log;
-- `ip_hash` also catches the same network (so incognito or another browser there stays blocked).
CREATE TABLE IF NOT EXISTS drive_share_blocks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  share_id    INTEGER NOT NULL,
  visitor     TEXT NOT NULL,
  ip_hash     TEXT,
  label       TEXT,
  status      TEXT NOT NULL DEFAULT 'blocked',  -- blocked | appealed
  appeal_name TEXT,
  appeal_note TEXT,
  appeal_at   INTEGER,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_share_blocks ON drive_share_blocks (share_id, visitor);

-- Maps a visitor code to their network, so a block can also cover the same network.
CREATE TABLE IF NOT EXISTS drive_share_ids (
  share_id INTEGER NOT NULL,
  visitor  TEXT NOT NULL,
  ip_hash  TEXT,
  at       INTEGER NOT NULL,
  PRIMARY KEY (share_id, visitor)
);

-- A personal look for the site (only for the person who picked it): colour set, nickname, background picture.
CREATE TABLE IF NOT EXISTS user_skins (
  user_id INTEGER PRIMARY KEY,
  skin TEXT NOT NULL DEFAULT 'default',
  nickname TEXT,
  bg_key TEXT,
  bg_token TEXT,
  sticker_key TEXT,
  sticker_token TEXT,
  updated_at INTEGER NOT NULL
);

-- The private room: a chat with Mochi (Gemini), kept per person.
CREATE TABLE IF NOT EXISTS ai_chat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_chat_user ON ai_chat (user_id, id);
-- The admin's private "advisor room": a business advisor / critic chat, separate from Mochi.
CREATE TABLE IF NOT EXISTS advisor_chat (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  role    TEXT NOT NULL,
  text    TEXT NOT NULL,
  at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_advisor_chat_user ON advisor_chat (user_id, id);

-- Receipts found in mail (Ranilix inbox and connected Gmail), for the spending summary.
CREATE TABLE IF NOT EXISTS receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  source TEXT NOT NULL,
  ext_id TEXT NOT NULL,
  store TEXT NOT NULL,
  what TEXT,
  category TEXT NOT NULL DEFAULT 'other',
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'ILS',
  date INTEGER NOT NULL,
  message_id INTEGER,
  gmail_id TEXT,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_receipts_ext ON receipts (user_id, source, ext_id);
CREATE INDEX IF NOT EXISTS idx_receipts_user_date ON receipts (user_id, date);

CREATE TABLE IF NOT EXISTS money_prefs (
  user_id INTEGER PRIMARY KEY,
  monthly_summary INTEGER NOT NULL DEFAULT 1,
  last_summary TEXT,
  last_scan INTEGER
);

-- A designed card shown instead of the plain text of a message (e.g. the monthly summary).
CREATE TABLE IF NOT EXISTS message_cards (
  message_id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_message_cards_user ON message_cards (user_id);

-- The small calendar.
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  all_day INTEGER NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT 'blue',
  location TEXT,
  notes TEXT,
  rsvp TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  message_id INTEGER,
  uid TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_user_time ON events (user_id, starts_at);

-- The shop's web address for each receipt (for its logo and to group receipts by shop).
CREATE TABLE IF NOT EXISTS receipt_domains (
  receipt_id INTEGER PRIMARY KEY,
  domain TEXT NOT NULL
);
-- A category the person chose for a shop: used for all its receipts, now and later.
CREATE TABLE IF NOT EXISTS store_categories (
  user_id INTEGER NOT NULL,
  store_key TEXT NOT NULL,
  category TEXT NOT NULL,
  PRIMARY KEY (user_id, store_key)
);

-- Discord names of people who linked their address (for the admin panel: who is who).
CREATE TABLE IF NOT EXISTS discord_names (
  discord_id TEXT PRIMARY KEY,
  username TEXT,
  global_name TEXT,
  avatar TEXT,
  updated_at INTEGER NOT NULL
);

-- One permanent address per website, made from the browser extension (e.g. netflix--k3x9qa).
CREATE TABLE IF NOT EXISTS site_addresses (
  local      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL,
  site       TEXT NOT NULL,
  host       TEXT,
  created_at INTEGER NOT NULL,
  received   INTEGER NOT NULL DEFAULT 0,
  last_at    INTEGER,
  off        INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_site_user ON site_addresses(user_id, created_at);
-- When a site address stops working (no row = forever).
CREATE TABLE IF NOT EXISTS site_expiry (
  local      TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
-- Invite-a-friend: who brought whom (one row per new user, written at sign-up).
CREATE TABLE IF NOT EXISTS referrals (
  referred_id  INTEGER PRIMARY KEY,
  referrer_id  INTEGER NOT NULL,
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ref_referrer ON referrals(referrer_id);
-- Users who turned off the "Sent with Ranilix" line at the bottom of outgoing mail.
CREATE TABLE IF NOT EXISTS promo_footer_off (
  user_id      INTEGER PRIMARY KEY,
  at           INTEGER NOT NULL
);

-- Discord server tag: people who wear the Ranilix tag on their Discord profile get extra addresses.
-- Last time we saw the person wearing the tag. The bonus stays for 12 hours after they take it off.
CREATE TABLE IF NOT EXISTS discord_tag_seen (
  discord_id TEXT PRIMARY KEY,
  seen_at    INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS discord_tags (
  discord_id TEXT PRIMARY KEY,
  wearing    INTEGER NOT NULL DEFAULT 0,
  checked_at INTEGER NOT NULL
);
-- Where each new account was created from (for spotting mass sign-ups). One row per user, written at sign-up.
CREATE TABLE IF NOT EXISTS signup_meta (
  user_id     INTEGER PRIMARY KEY,
  ip          TEXT,
  country     TEXT,
  network     TEXT,
  device_id   TEXT,
  user_agent  TEXT,
  flagged     TEXT,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_signup_meta_time ON signup_meta(created_at);
-- Drive folders locked with their own password (PBKDF2 hash). Opening one gives a short unlock token.
CREATE TABLE IF NOT EXISTS drive_folder_locks (
  folder_id   INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL,
  salt        TEXT NOT NULL,
  hash        TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS drive_unlocks (
  token       TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL,
  folder_id   INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);

-- Full bans: IPs (IPv6 by /64), browser ids and computer fingerprints of a banned person.
CREATE TABLE IF NOT EXISTS bans (
  kind       TEXT NOT NULL,
  value      TEXT NOT NULL,
  user_id    INTEGER,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (kind, value)
);
CREATE INDEX IF NOT EXISTS idx_bans_user ON bans(user_id);
-- Browser ids / fingerprints each signed-in user has used (so a ban can cover all of them).
CREATE TABLE IF NOT EXISTS device_marks (
  user_id   INTEGER NOT NULL,
  kind      TEXT NOT NULL,
  value     TEXT NOT NULL,
  last_seen INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind, value)
);
-- Passkeys (Face ID / fingerprint / Windows Hello): sign in without a password (WebAuthn).
CREATE TABLE IF NOT EXISTS passkeys (
  id          TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL,
  public_key  TEXT NOT NULL,
  alg         INTEGER NOT NULL,
  counter     INTEGER NOT NULL DEFAULT 0,
  name        TEXT,
  created_at  INTEGER NOT NULL,
  last_used   INTEGER
);
CREATE INDEX IF NOT EXISTS idx_passkeys_user ON passkeys(user_id);
CREATE TABLE IF NOT EXISTS passkey_challenges (
  challenge   TEXT PRIMARY KEY,
  user_id     INTEGER,
  kind        TEXT NOT NULL,
  expires_at  INTEGER NOT NULL
);
-- Drive video/audio subtitles made with Workers AI (Whisper), plus translations. One row per file + language.
CREATE TABLE IF NOT EXISTS drive_captions (
  file_id     INTEGER NOT NULL,
  lang        TEXT NOT NULL,
  source      TEXT,
  cues        TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (file_id, lang)
);

-- Drive items that are a video on another site (a link, nothing stored). The token opens its player page.
CREATE TABLE IF NOT EXISTS drive_video_links (
  file_id    INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL,
  token      TEXT NOT NULL UNIQUE,
  page_url   TEXT NOT NULL,
  site       TEXT NOT NULL DEFAULT '',
  kind       TEXT NOT NULL,
  src        TEXT NOT NULL,
  thumb      TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
