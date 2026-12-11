/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 wsquarepa
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { DETECTOR_FUTURE_TOLERANCE } from "./constants";

const SESSION_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

export interface SessionProcess {
    bottle: string;
    executable: string;
    path?: string;
    pid: string | number;
    session?: {
        processCreatedAt?: number;
    };
}

export interface StoredGameSession {
    key: string;
    bottle: string;
    executablePath: string;
    processId: string;
    processCreatedAt: number;
    startedAt: number;
    lastSeenAt: number;
}

export interface SessionFile {
    version: 1;
    sessions: StoredGameSession[];
}

export function normalizeSessionPath(path: string): string {
    return path.replace(/\\/g, "/").replace(/\/+/g, "/").toLowerCase().trim();
}

function storedSessionKey(
    bottle: string,
    executablePath: string,
    processId: string,
    processCreatedAt: number,
): string {
    return JSON.stringify([bottle, normalizeSessionPath(executablePath), processId, processCreatedAt]);
}

export function sessionKeyOf(process: SessionProcess): string | undefined {
    const createdAt = process.session?.processCreatedAt;
    if (!Number.isFinite(createdAt) || createdAt! <= 0) return undefined;

    const path = normalizeSessionPath(process.path ?? process.executable);
    const pid = String(process.pid);
    if (!process.bottle || !path || !pid) return undefined;
    return storedSessionKey(process.bottle, path, pid, createdAt!);
}

export function reconcileSessions(
    current: ReadonlyMap<string, StoredGameSession>,
    processes: SessionProcess[],
    now: number,
): Map<string, StoredGameSession> {
    const next = new Map<string, StoredGameSession>();

    for (const session of current.values()) {
        if (now - session.lastSeenAt <= SESSION_MAX_AGE) next.set(session.key, { ...session });
    }

    for (const process of processes) {
        const key = sessionKeyOf(process);
        if (!key) continue;
        const processCreatedAt = process.session!.processCreatedAt!;
        if (processCreatedAt > now + DETECTOR_FUTURE_TOLERANCE) continue;

        const existing = next.get(key);
        next.set(key, existing
            ? { ...existing, lastSeenAt: now }
            : {
                key,
                bottle: process.bottle,
                executablePath: normalizeSessionPath(process.path ?? process.executable),
                processId: String(process.pid),
                processCreatedAt,
                startedAt: processCreatedAt,
                lastSeenAt: now,
            }
        );
    }

    return next;
}

export function sessionForProcess(
    sessions: ReadonlyMap<string, StoredGameSession>,
    process: SessionProcess,
): StoredGameSession | undefined {
    const key = sessionKeyOf(process);
    return key ? sessions.get(key) : undefined;
}

export function serializeSessions(sessions: ReadonlyMap<string, StoredGameSession>): string {
    const file: SessionFile = {
        version: 1,
        sessions: [...sessions.values()].map(session => ({ ...session })),
    };
    return JSON.stringify(file, null, 2);
}

export function parseSessions(raw: string | null, now: number): Map<string, StoredGameSession> {
    if (!raw) return new Map();

    try {
        const value: unknown = JSON.parse(raw);
        if (!value || typeof value !== "object") return new Map();
        const file = value as Partial<SessionFile>;
        if (file.version !== 1 || !Array.isArray(file.sessions)) return new Map();

        const sessions = new Map<string, StoredGameSession>();
        for (const candidate of file.sessions) {
            if (!candidate || typeof candidate !== "object") continue;
            const session = candidate as Partial<StoredGameSession>;
            if (
                typeof session.key !== "string" ||
                typeof session.bottle !== "string" ||
                typeof session.executablePath !== "string" ||
                typeof session.processId !== "string" ||
                !Number.isFinite(session.processCreatedAt) ||
                !Number.isFinite(session.startedAt) ||
                !Number.isFinite(session.lastSeenAt) ||
                now - session.lastSeenAt! > SESSION_MAX_AGE ||
                session.processCreatedAt! > now + DETECTOR_FUTURE_TOLERANCE ||
                session.startedAt !== session.processCreatedAt ||
                session.key !== storedSessionKey(
                    session.bottle,
                    session.executablePath,
                    session.processId,
                    session.processCreatedAt!,
                )
            ) continue;

            const parsed = session as StoredGameSession;
            sessions.set(parsed.key, { ...parsed });
        }
        return sessions;
    } catch {
        return new Map();
    }
}

export function validateSerializedSessions(raw: string, now: number): boolean {
    try {
        const value: unknown = JSON.parse(raw);
        if (!value || typeof value !== "object") return false;
        const file = value as Partial<SessionFile>;
        return file.version === 1 &&
            Array.isArray(file.sessions) &&
            parseSessions(raw, now).size === file.sessions.length;
    } catch {
        return false;
    }
}
