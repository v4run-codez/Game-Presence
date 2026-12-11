/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 wsquarepa
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import assert from "node:assert/strict";
import test from "node:test";

import {
    parseSessions,
    reconcileSessions,
    serializeSessions,
    sessionForProcess,
    SessionProcess,
    validateSerializedSessions,
} from "./sessionTracking";

const START = 1_796_986_000_000;

function process(pid: number, createdAt: number): SessionProcess {
    return {
        bottle: "OMORI",
        executable: "Game.exe",
        path: "Y:\\Games\\Game.exe",
        pid,
        session: { processCreatedAt: createdAt },
    };
}

test("restores the original timestamp after a Discord restart", () => {
    const running = process(100, START);
    const beforeRestart = reconcileSessions(new Map(), [running], START + 10_000);
    const restored = parseSessions(serializeSessions(beforeRestart), START + 20_000);
    const session = sessionForProcess(restored, running);

    assert.equal(session?.startedAt, START);
});

test("detector restart resolves the same authoritative process session", () => {
    const firstPayload = process(100, START);
    const sessions = reconcileSessions(new Map(), [firstPayload], START + 10_000);
    const afterDetectorRestart = process(100, START);
    const reconciled = reconcileSessions(sessions, [afterDetectorRestart], START + 20_000);

    assert.equal(sessionForProcess(reconciled, afterDetectorRestart)?.startedAt, START);
    assert.equal(reconciled.size, 1);
});

test("a newly created game process starts a new session", () => {
    const oldProcess = process(100, START);
    const oldSessions = reconcileSessions(new Map(), [oldProcess], START + 10_000);
    const restartedProcess = process(101, START + 60_000);
    const sessions = reconcileSessions(oldSessions, [restartedProcess], START + 70_000);

    assert.equal(sessionForProcess(sessions, restartedProcess)?.startedAt, START + 60_000);
    assert.notEqual(sessionForProcess(sessions, restartedProcess)?.key, sessionForProcess(sessions, oldProcess)?.key);
});

test("PID reuse cannot inherit an older process timestamp", () => {
    const oldProcess = process(100, START);
    const oldSessions = reconcileSessions(new Map(), [oldProcess], START + 10_000);
    const reusedPid = process(100, START + 120_000);
    const sessions = reconcileSessions(oldSessions, [reusedPid], START + 130_000);

    assert.equal(sessionForProcess(sessions, reusedPid)?.startedAt, START + 120_000);
    assert.notEqual(sessionForProcess(sessions, reusedPid)?.key, sessionForProcess(sessions, oldProcess)?.key);
});

test("temporary detection failures retain sessions until the process returns", () => {
    const running = process(100, START);
    const observed = reconcileSessions(new Map(), [running], START + 10_000);
    const missing = reconcileSessions(observed, [], START + 70_000);
    const recovered = reconcileSessions(missing, [running], START + 80_000);

    assert.equal(sessionForProcess(recovered, running)?.startedAt, START);
});

test("multiple running games maintain independent sessions", () => {
    const first = process(100, START);
    const second = { ...process(200, START + 5_000), bottle: "Steam" };
    const sessions = reconcileSessions(new Map(), [first, second], START + 10_000);

    assert.equal(sessionForProcess(sessions, first)?.startedAt, START);
    assert.equal(sessionForProcess(sessions, second)?.startedAt, START + 5_000);
    assert.equal(sessions.size, 2);
});

test("legacy detector payloads do not receive fabricated timestamps", () => {
    const legacy = { ...process(100, START), session: undefined };
    const sessions = reconcileSessions(new Map(), [legacy], START + 10_000);

    assert.equal(sessionForProcess(sessions, legacy), undefined);
    assert.equal(sessions.size, 0);
});

test("rejects a persisted session whose key does not match its fields", () => {
    const running = process(100, START);
    const sessions = reconcileSessions(new Map(), [running], START + 10_000);
    const file = JSON.parse(serializeSessions(sessions));
    file.sessions[0].key = "tampered";

    assert.equal(parseSessions(JSON.stringify(file), START + 20_000).size, 0);
    assert.equal(validateSerializedSessions(JSON.stringify(file), START + 20_000), false);
});
