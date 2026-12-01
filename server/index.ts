import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { ErrorRequestHandler, Request, Response } from 'express';
import type { DrawTiming, Lobby, Participant, Recipient, Session } from '../shared/lobby.js';

const dataDir = resolve(process.env.DATA_DIR ?? 'data');
mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(resolve(dataDir, 'santa.sqlite'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS lobbies (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    organizer_hash TEXT NOT NULL UNIQUE,
    starts_at INTEGER,
    countdown_ends_at INTEGER,
    reveal_at INTEGER
  ) STRICT;
  CREATE TABLE IF NOT EXISTS participants (
    id TEXT PRIMARY KEY,
    lobby_id TEXT NOT NULL REFERENCES lobbies(id),
    name TEXT NOT NULL,
    photo BLOB NOT NULL,
    photo_type TEXT NOT NULL,
    photo_version INTEGER NOT NULL DEFAULT 0,
    invite TEXT UNIQUE,
    token_hash TEXT UNIQUE,
    ready INTEGER NOT NULL DEFAULT 0,
    recipient_id TEXT UNIQUE REFERENCES participants(id) CHECK (recipient_id <> id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS participants_by_lobby ON participants(lobby_id);
`);
if (!db.prepare('PRAGMA table_info(participants)').all().some(({ name }) => name === 'photo_version')) {
  db.exec('ALTER TABLE participants ADD COLUMN photo_version INTEGER NOT NULL DEFAULT 0');
}

const statements = {
  createLobby: db.prepare('INSERT INTO lobbies (id, title, organizer_hash) VALUES (?, ?, ?)'),
  organizer: db.prepare('SELECT id FROM lobbies WHERE organizer_hash = ?'),
  participant: db.prepare('SELECT id, lobby_id FROM participants WHERE token_hash = ?'),
  lobby: db.prepare('SELECT title, starts_at, countdown_ends_at, reveal_at FROM lobbies WHERE id = ?'),
  members: db.prepare(`
    SELECT id, name, invite IS NULL AS joined, ready, photo_version
    FROM participants WHERE lobby_id = ? ORDER BY rowid
  `),
  invite: db.prepare('SELECT invite FROM participants WHERE lobby_id = ? AND id = ? AND invite IS NOT NULL'),
  add: db.prepare(`
    INSERT INTO participants (id, lobby_id, name, photo, photo_type, invite)
    VALUES (?, ?, ?, ?, ?, ?)
  `),
  edit: db.prepare(`
    UPDATE participants
    SET name = ?, photo = coalesce(?, photo), photo_type = coalesce(?, photo_type),
        photo_version = photo_version + ?
    WHERE lobby_id = ? AND id = ?
  `),
  remove: db.prepare('DELETE FROM participants WHERE lobby_id = ? AND id = ?'),
  claim: db.prepare(`
    UPDATE participants SET invite = NULL, token_hash = ? WHERE invite = ? RETURNING lobby_id
  `),
  ready: db.prepare('UPDATE participants SET ready = ? WHERE id = ?'),
  assign: db.prepare('UPDATE participants SET recipient_id = ? WHERE id = ?'),
  draw: db.prepare('UPDATE lobbies SET starts_at = ?, countdown_ends_at = ?, reveal_at = ? WHERE id = ?'),
  recipient: db.prepare(`
    SELECT recipient.id, recipient.name, recipient.photo_version FROM participants AS giver
    JOIN participants AS recipient ON recipient.id = giver.recipient_id
    WHERE giver.id = ?
  `),
  photo: db.prepare('SELECT photo, photo_type FROM participants WHERE lobby_id = ? AND id = ?'),
};

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const newToken = () => randomBytes(32).toString('hex');
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const isToken = (token: unknown): token is string =>
  typeof token === 'string' && /^[a-f0-9]{64}$/.test(token);

function access(req: Request) {
  const token = req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!isToken(token)) throw new HttpError(404, 'Ссылка недействительна.');
  const tokenHash = hash(token);
  const organizer = statements.organizer.get(tokenHash) as { id: string } | undefined;
  if (organizer) return { role: 'organizer' as const, lobbyId: organizer.id };
  const participant = statements.participant.get(tokenHash) as { id: string; lobby_id: string } | undefined;
  if (participant) {
    return { role: 'participant' as const, lobbyId: participant.lobby_id, participantId: participant.id };
  }
  throw new HttpError(404, 'Ссылка недействительна.');
}

function readName(value: unknown, label: string) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.trim().length > 80) {
    throw new HttpError(400, `${label} должно содержать от 1 до 80 символов.`);
  }
  return value.trim();
}

function readPhoto(value: unknown) {
  const maxBytes = 5 * 1024 * 1024;
  if (typeof value !== 'string' || !value || value.length > Math.ceil(maxBytes / 3) * 4
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length % 4 !== 0) {
    throw new HttpError(400, 'Выберите фотографию JPEG, PNG или WebP размером до 5 МБ.');
  }

  const photo = Buffer.from(value, 'base64');
  if (photo.length > maxBytes) throw new HttpError(413, 'Фотография больше 5 МБ.');
  if (photo.subarray(0, 3).toString('hex') === 'ffd8ff') {
    return { photo, type: 'image/jpeg' };
  }
  if (photo.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') {
    return { photo, type: 'image/png' };
  }
  if (photo.toString('ascii', 0, 4) === 'RIFF' && photo.toString('ascii', 8, 12) === 'WEBP') {
    return { photo, type: 'image/webp' };
  }
  throw new HttpError(400, 'Выберите фотографию JPEG, PNG или WebP.');
}

function photoUrl(lobbyId: string, participantId: string, version: number) {
  const url = `/api/live/${lobbyId}/photos/${participantId}`;
  return version ? `${url}?v=${version}` : url;
}

function readLobby(id: string): Lobby {
  const lobby = statements.lobby.get(id) as {
    title: string;
    starts_at: number | null;
    countdown_ends_at: number;
    reveal_at: number;
  } | undefined;
  if (!lobby) throw new HttpError(404, 'Лобби не найдено.');
  const members = statements.members.all(id) as {
    id: string; name: string; joined: number; ready: number; photo_version: number;
  }[];
  const { starts_at, countdown_ends_at, reveal_at } = lobby;
  return {
    id,
    title: lobby.title,
    participants: members.map((member): Participant => ({
      id: member.id,
      name: member.name,
      joined: Boolean(member.joined),
      ready: Boolean(member.ready),
      photo: photoUrl(id, member.id, member.photo_version),
    })),
    draw: starts_at !== null && countdown_ends_at !== null && reveal_at !== null
      ? { startsAt: starts_at, countdownEndsAt: countdown_ends_at, revealAt: reveal_at }
      : null,
  };
}

const streams = new Map<string, Set<Response>>();

function sendLobby(lobbyId: string) {
  const listeners = streams.get(lobbyId);
  if (!listeners?.size) return;
  const event = `data: ${JSON.stringify(readLobby(lobbyId))}\n\n`;
  for (const listener of listeners) listener.write(event);
}

function startDraw(lobbyId: string): DrawTiming {
  db.exec('BEGIN IMMEDIATE');
  try {
    const lobby = readLobby(lobbyId);
    if (lobby.draw) throw new HttpError(409, 'Розыгрыш уже запущен.');
    if (lobby.participants.length < 2 || !lobby.participants.every((participant) => participant.ready)) {
      throw new HttpError(409, 'Для розыгрыша нужны хотя бы два участника, и все должны быть готовы.');
    }

    const order = lobby.participants.map(({ id }) => id);
    for (let index = order.length - 1; index > 0; index--) {
      const other = randomInt(index + 1);
      [order[index], order[other]] = [order[other], order[index]];
    }
    order.forEach((id, index) => {
      statements.assign.run(order[(index + 1) % order.length], id);
    });

    const startsAt = Date.now() + 1000;
    const countdownEndsAt = startsAt + 3000;
    const revealAt = startsAt + 6800;
    statements.draw.run(startsAt, countdownEndsAt, revealAt, lobbyId);
    db.exec('COMMIT');
    return { startsAt, countdownEndsAt, revealAt };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set({ 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' });
  next();
});
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const json = express.json({ limit: '8kb' });
const photoJson = express.json({ limit: '7mb' });

app.post('/api/lobbies', json, (req, res) => {
  const token = newToken();
  statements.createLobby.run(randomUUID(), readName(req.body?.title, 'Название'), hash(token));
  res.status(201).json({ token });
});

app.get('/api/session', (req, res) => {
  const viewer = access(req);
  const lobby = readLobby(viewer.lobbyId);
  const serverTime = Date.now();
  const session: Session = viewer.role === 'organizer'
    ? { lobby, serverTime, role: viewer.role }
    : { lobby, serverTime, role: viewer.role, participantId: viewer.participantId };
  res.json(session);
});

app.use('/api/participants', (req, res, next) => {
  const viewer = access(req);
  if (viewer.role !== 'organizer') throw new HttpError(403, 'Управлять участниками может организатор.');
  res.locals.lobbyId = viewer.lobbyId;
  next();
});

app.post('/api/participants', photoJson, (req, res) => {
  const lobbyId: string = res.locals.lobbyId;
  if (readLobby(lobbyId).draw) throw new HttpError(409, 'Розыгрыш уже запущен.');
  const name = readName(req.body?.name, 'Имя');
  const { photo, type } = readPhoto(req.body?.photo);
  const id = randomUUID();
  const invite = newToken();
  statements.add.run(id, lobbyId, name, photo, type, invite);
  sendLobby(lobbyId);
  res.status(201).json({ id, invite });
});

app.patch('/api/participants/:id', photoJson, (req, res) => {
  const lobbyId: string = res.locals.lobbyId;
  if (readLobby(lobbyId).draw) throw new HttpError(409, 'Розыгрыш уже запущен.');
  const name = readName(req.body?.name, 'Имя');
  const image = req.body?.photo === undefined ? undefined : readPhoto(req.body.photo);
  const updated = statements.edit.run(name, image?.photo ?? null, image?.type ?? null,
    Number(Boolean(image)), lobbyId, req.params.id);
  if (!updated.changes) throw new HttpError(404, 'Участник не найден.');
  sendLobby(lobbyId);
  res.sendStatus(204);
});

app.delete('/api/participants/:id', (req, res) => {
  const lobbyId: string = res.locals.lobbyId;
  if (readLobby(lobbyId).draw) throw new HttpError(409, 'Розыгрыш уже запущен.');
  if (!statements.remove.run(lobbyId, req.params.id).changes) {
    throw new HttpError(404, 'Участник не найден.');
  }
  sendLobby(lobbyId);
  res.sendStatus(204);
});

app.get('/api/participants/:id/invite', (req, res) => {
  const row = statements.invite.get(res.locals.lobbyId, req.params.id);
  if (!row) throw new HttpError(404, 'Приглашение уже использовано или недействительно.');
  res.json(row);
});

app.post('/api/invites/accept', json, (req, res) => {
  const { invite, token } = req.body ?? {};
  if (!isToken(invite) || !isToken(token) || invite === token) {
    throw new HttpError(400, 'Некорректная ссылка-приглашение.');
  }
  const tokenHash = hash(token);
  if (statements.participant.get(tokenHash) || statements.organizer.get(tokenHash)) {
    throw new HttpError(409, 'Эта личная ссылка уже используется.');
  }
  const claimed = statements.claim.get(tokenHash, invite) as { lobby_id: string } | undefined;
  if (!claimed) throw new HttpError(404, 'Приглашение уже использовано или недействительно.');
  sendLobby(claimed.lobby_id);
  res.sendStatus(204);
});

app.post('/api/ready', json, (req, res) => {
  const viewer = access(req);
  if (viewer.role !== 'participant') throw new HttpError(403, 'Готовность отмечают участники.');
  if (readLobby(viewer.lobbyId).draw) throw new HttpError(409, 'Розыгрыш уже запущен.');
  if (typeof req.body?.ready !== 'boolean') throw new HttpError(400, 'Укажите готовность.');
  statements.ready.run(Number(req.body.ready), viewer.participantId);
  sendLobby(viewer.lobbyId);
  res.sendStatus(204);
});

app.post('/api/draw', (req, res) => {
  const viewer = access(req);
  if (viewer.role !== 'organizer') throw new HttpError(403, 'Розыгрыш запускает организатор.');
  const timing = startDraw(viewer.lobbyId);
  sendLobby(viewer.lobbyId);
  res.json(timing);
});

app.get('/api/result', (req, res) => {
  const viewer = access(req);
  if (viewer.role !== 'participant') throw new HttpError(403, 'Результат доступен по личной ссылке участника.');
  const { draw } = readLobby(viewer.lobbyId);
  if (!draw || draw.revealAt > Date.now()) throw new HttpError(409, 'Результат пока недоступен.');
  const { id, name, photo_version } = statements.recipient.get(viewer.participantId) as {
    id: string; name: string; photo_version: number;
  };
  res.json({ id, name, photo: photoUrl(viewer.lobbyId, id, photo_version) } satisfies Recipient);
});

// The shared lobby ID is only a capability for the roster and its photos.
app.get('/api/live/:lobbyId/events', (req, res) => {
  const lobby = readLobby(req.params.lobbyId);
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.write(`data: ${JSON.stringify(lobby)}\n\n`);

  const listeners = streams.get(lobby.id) ?? new Set<Response>();
  streams.set(lobby.id, listeners);
  listeners.add(res);
  const heartbeat = setInterval(() => res.write(': heartbeat\n\n'), 15_000);
  res.on('close', () => {
    clearInterval(heartbeat);
    listeners.delete(res);
    if (!listeners.size) streams.delete(lobby.id);
  });
});

app.get('/api/live/:lobbyId/photos/:id', (req, res) => {
  const row = statements.photo.get(req.params.lobbyId, req.params.id) as {
    photo: Uint8Array;
    photo_type: string;
  } | undefined;
  if (!row) throw new HttpError(404, 'Фотография не найдена.');
  res.type(row.photo_type).send(Buffer.from(row.photo));
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Адрес не найден.' }));
app.use(express.static(fileURLToPath(new URL('../../client/', import.meta.url))));

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
  } else if (error.status === 413) {
    res.status(413).json({ error: 'Файл слишком большой.' });
  } else if (error.status >= 400 && error.status < 500) {
    res.status(error.status).json({ error: 'Некорректный запрос.' });
  } else {
    console.error(error);
    res.status(500).json({ error: 'Ошибка сервера.' });
  }
};
app.use(handleError);

const port = Number(process.env.PORT ?? 3000);
app.listen(port, '0.0.0.0', () => console.log(`Тайный Санта запущен на порту ${port}`));
