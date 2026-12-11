/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 wsquarepa
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { RunningGame } from "@vencord/discord-types";
import { findStoreLazy } from "@webpack";

import { CatalogMatchGame } from "./catalogMatching";

export type DetectableGame = CatalogMatchGame;

interface GameStore {
    readonly games: DetectableGame[];
    getDetectableGame(id: string): DetectableGame | undefined;
}

const GameStore: GameStore = findStoreLazy("GameStore");

let unidentified: RunningGame[] = [];

export function exeNameOf(exePath: string): string {
    return exePath.replace(/[/\\]+$/, "").split(/[/\\]/).at(-1)!.toLowerCase();
}

export function getDetectableGame(id: string): DetectableGame | undefined {
    return GameStore.getDetectableGame(id);
}

export function getCatalog(): DetectableGame[] {
    return [...GameStore.games].sort((a, b) => a.name.localeCompare(b.name));
}

export function partitionDetected(
    games: RunningGame[],
    resolveMapping: (game: RunningGame) => { id: string; name: string; } | undefined,
    isUserAdded: (game: RunningGame) => boolean,
): { kept: RunningGame[]; unidentified: RunningGame[]; } {
    const kept: RunningGame[] = [];
    const rest: RunningGame[] = [];

    for (const game of games) {
        if (game.id != null) {
            kept.push(game);
            continue;
        }
        const mapping = resolveMapping(game);
        if (mapping) kept.push({ ...game, ...mapping });
        else if (isUserAdded(game)) {
            kept.push(game);
            rest.push(game);
        } else rest.push(game);
    }

    return { kept, unidentified: rest };
}

export function getUnidentified(): RunningGame[] {
    return unidentified;
}

export function setUnidentified(games: RunningGame[]): void {
    unidentified = games;
}
