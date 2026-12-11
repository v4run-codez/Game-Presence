/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 wsquarepa
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import assert from "node:assert/strict";
import test from "node:test";

import { CatalogIndex } from "./catalogIndex";
import { CatalogMatchGame, matchCatalogProcess } from "./catalogMatching";
import { shouldRetainRpcDuringScanFailure, startPolling } from "./polling";

function game(id: string, name: string, executable: string): CatalogMatchGame {
    return { id, name, executables: [{ os: "win32", name: executable }] };
}

test("accepts one distinct basename candidate when the install directory differs", () => {
    const ddlc = game("1", "Doki Doki Literature Club Plus!", "DDLC Plus/DDLC Plus.exe");
    const result = matchCatalogProcess(
        { executable: "ddlc plus.EXE", path: "Y:\\Games\\Different Folder\\DDLC Plus.exe" },
        [ddlc],
    );

    assert.equal(result.kind, "accepted");
    if (result.kind === "accepted") {
        assert.equal(result.reason, "unique-basename");
        assert.equal(result.game.id, ddlc.id);
    }
});

test("prefers an exact normalized path when games share an executable basename", () => {
    const first = game("1", "First Game", "First/Game.exe");
    const second = game("2", "Second Game", "Second/Game.exe");
    const result = matchCatalogProcess(
        { executable: "GAME.EXE", path: "C:\\Library\\Second\\Game.exe" },
        [first, second],
    );

    assert.equal(result.kind, "accepted");
    if (result.kind === "accepted") {
        assert.equal(result.reason, "exact-path");
        assert.equal(result.game.id, second.id);
    }
});

test("rejects ambiguous basename matches across distinct catalog games", () => {
    const result = matchCatalogProcess(
        { executable: "Game.exe", path: "C:\\Unknown\\Game.exe" },
        [game("1", "First Game", "First/Game.exe"), game("2", "Second Game", "Second/Game.exe")],
    );

    assert.deepEqual({ kind: result.kind, reason: result.reason }, {
        kind: "rejected",
        reason: "ambiguous-basename",
    });
});

test("does not treat duplicate catalog records for one game as ambiguous", () => {
    const duplicateA = game("1", "Same Game", "One/SpecialGame.exe");
    const duplicateB = game("1", "Same Game", "Two/SpecialGame.exe");
    const result = matchCatalogProcess(
        { executable: "SpecialGame.exe", path: "C:\\Unknown\\SpecialGame.exe" },
        [duplicateA, duplicateB],
    );

    assert.equal(result.kind, "accepted");
    if (result.kind === "accepted") assert.equal(result.reason, "unique-basename");
});

test("preserves helper-process exclusions", () => {
    const result = matchCatalogProcess(
        { executable: "wMiC.ExE", path: "C:\\Windows\\System32\\wbem\\WMIC.exe" },
        [game("1", "Wrong Game", "WMIC.exe")],
    );

    assert.deepEqual({ kind: result.kind, reason: result.reason }, {
        kind: "rejected",
        reason: "helper-process",
    });
});

test("rejects a generic executable basename without an exact path", () => {
    const result = matchCatalogProcess(
        { executable: "game.exe", path: "C:\\Unrelated\\game.exe" },
        [game("1", "Catalog Game", "Expected/game.exe")],
    );

    assert.deepEqual({ kind: result.kind, reason: result.reason }, {
        kind: "rejected",
        reason: "generic-basename",
    });
});

test("rebuilds the catalog index when Discord populates the same array", () => {
    const games: CatalogMatchGame[] = [];
    const index = new CatalogIndex<CatalogMatchGame>();
    assert.equal(index.get(games).size, 0);

    games.push(game("1", "Loaded Later", "Loaded.exe"));
    assert.equal(index.get(games).get("loaded.exe")?.[0].name, "Loaded Later");
});

test("bounds RPC retention during a persistent bottle scan failure", () => {
    assert.equal(shouldRetainRpcDuringScanFailure(true, 1_000, 30_000, 60_000), true);
    assert.equal(shouldRetainRpcDuringScanFailure(true, 1_000, 70_001, 60_000), false);
    assert.equal(shouldRetainRpcDuringScanFailure(false, 1_000, 30_000, 60_000), false);
});

test("performs an immediate update and retries after the catalog loads during startup", () => {
    let updates = 0;
    let scheduled: (() => void) | undefined;
    let scheduledInterval = 0;
    let candidates: CatalogMatchGame[] = [];
    const decisions: string[] = [];
    const fakeTimer = 1 as unknown as ReturnType<typeof setInterval>;

    const timer = startPolling(
        () => {
            updates++;
            decisions.push(matchCatalogProcess(
                { executable: "Running.exe", path: "C:\\Games\\Running.exe" },
                candidates,
            ).kind);
        },
        3000,
        (callback, interval) => {
            scheduled = callback;
            scheduledInterval = interval;
            return fakeTimer;
        },
    );

    assert.equal(updates, 1);
    assert.deepEqual(decisions, ["rejected"]);
    assert.equal(scheduledInterval, 3000);
    candidates = [game("1", "Already Running", "Running.exe")];
    scheduled?.();
    assert.equal(updates, 2);
    assert.deepEqual(decisions, ["rejected", "accepted"]);
    assert.equal(timer, fakeTimer);
});
