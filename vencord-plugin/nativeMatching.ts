/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 wsquarepa
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { RunningGame } from "@vencord/discord-types";

import { SessionProcess } from "./sessionTracking";

export interface NativeBundle {
    name: string;
    menuName: string;
    bottle: string;
    bundlePath: string;
}

export type WindowsProcess = SessionProcess;

export interface CatalogGame {
    id: string;
    name: string;
}

export type NativeMatchLogger = (decision: string, details: Record<string, unknown>) => void;

function normalizeName(name: string): string {
    return name
        .replace(/\.(exe|app)$/i, "")
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, "");
}

function normalizeBundlePath(path: string): string {
    try {
        path = decodeURIComponent(path);
    } catch {}

    return path
        .replace(/^file:\/\//i, "")
        .replace(/\/+$/, "")
        .toLowerCase();
}

export function findNativeMatch(
    process: WindowsProcess,
    game: CatalogGame,
    bundles: NativeBundle[],
    nativeGames: RunningGame[],
    log?: NativeMatchLogger,
): RunningGame | undefined {

    const executable = normalizeName(process.executable);

    if (!executable) {
        log?.("executable normalization failed", { executable: process.executable });
        return undefined;
    }

    const matchingBundles = bundles.filter(bundle =>
        bundle.bottle === process.bottle &&
        (
            normalizeName(bundle.name) === executable ||
            normalizeName(bundle.menuName) === executable
        )
    );

    log?.("bundle candidates", {
        bottle: process.bottle,
        executable: process.executable,
        matches: matchingBundles.map(bundle => ({
            name: bundle.name,
            menuName: bundle.menuName,
            bundlePath: bundle.bundlePath,
        })),
    });

    if (matchingBundles.length !== 1) {
        log?.("bundle match rejected", { count: matchingBundles.length });
        return undefined;
    }

    const bundle = matchingBundles[0];

    const matches = nativeGames.filter(native =>
        normalizeBundlePath(native.exePath) ===
        normalizeBundlePath(bundle.bundlePath) &&
        (!native.id || native.id === game.id)
    );

    log?.("native bundle candidates", {
        bundlePath: bundle.bundlePath,
        matches: matches.map(native => ({
            name: native.name,
            id: native.id,
            pid: native.pid,
            exePath: native.exePath,
        })),
    });

    if (matches.length !== 1) {
        log?.("native bundle match rejected", { count: matches.length });
        return undefined;
    }

    log?.("native bundle matched", {
        name: matches[0].name,
        id: matches[0].id,
        pid: matches[0].pid,
        exePath: matches[0].exePath,
    });
    return matches[0];
}
