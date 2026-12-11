/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 wsquarepa
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { CatalogMatchGame, normalizeExecutable } from "./catalogMatching";

function catalogSignature(games: CatalogMatchGame[]): string {
    return games.map(game => [
        game.id,
        ...(game.executables ?? []).map(entry => `${entry.os}:${entry.isLauncher ? 1 : 0}:${entry.name}`),
    ].join("\0")).join("\u0001");
}

export class CatalogIndex<Game extends CatalogMatchGame> {
    private signature = "";
    private index = new Map<string, Game[]>();

    get(games: Game[]): Map<string, Game[]> {
        const signature = catalogSignature(games);
        if (signature === this.signature) return this.index;

        const next = new Map<string, Game[]>();
        for (const game of games) {
            for (const entry of game.executables ?? []) {
                if (entry.os !== "win32" || entry.isLauncher) continue;
                const executable = normalizeExecutable(entry.name);
                const candidates = next.get(executable) ?? [];
                if (!candidates.some(candidate => candidate.id === game.id)) candidates.push(game);
                next.set(executable, candidates);
            }
        }

        this.signature = signature;
        this.index = next;
        return this.index;
    }
}
