/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 wsquarepa
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export interface CatalogExecutable {
    os: string;
    isLauncher?: boolean;
    name: string;
}

export interface CatalogMatchGame {
    id: string;
    name: string;
    executables?: CatalogExecutable[];
}

export interface CatalogMatchProcess {
    executable: string;
    path?: string;
}

export interface CandidateScore {
    id: string;
    name: string;
    score: 0 | 1 | 2;
    exactPaths: string[];
    basenameEntries: string[];
}

export type CatalogMatchDecision<Game extends CatalogMatchGame> =
    | { kind: "accepted"; reason: "exact-path" | "unique-basename"; game: Game; scores: CandidateScore[]; }
    | { kind: "rejected"; reason: "empty-executable" | "helper-process" | "generic-basename" | "no-candidate" | "ambiguous-exact-path" | "ambiguous-basename"; scores: CandidateScore[]; };

const GENERIC_EXECUTABLES = new Set([
    "app.exe",
    "client.exe",
    "game.exe",
    "main.exe",
    "play.exe",
    "start.exe",
]);

export function normalizeExecutable(name: string): string {
    return name.split(/[/\\]/).at(-1)!.toLowerCase();
}

export function normalizeExecutablePath(path: string): string {
    return path.replace(/\\/g, "/").replace(/\/+/g, "/").toLowerCase().trim();
}

export function isIgnoredExecutable(executable: string): boolean {
    return /^(unitycrashhandler.*|crashpad_handler|winewrapper|winedevice|services|explorer|tasklist|svchost|plugplay|rpcss|conhost|lsass|wmic)\.exe$/i.test(executable);
}

export function matchCatalogProcess<Game extends CatalogMatchGame>(
    process: CatalogMatchProcess,
    candidates: Game[],
): CatalogMatchDecision<Game> {
    const executable = normalizeExecutable(process.executable);
    if (!executable) return { kind: "rejected", reason: "empty-executable", scores: [] };
    if (isIgnoredExecutable(executable)) return { kind: "rejected", reason: "helper-process", scores: [] };

    const actualPath = normalizeExecutablePath(process.path ?? "");
    const distinctGames = [...new Map(candidates.map(game => [game.id, game])).values()];
    const evaluated = distinctGames.map(game => {
        const entries = (game.executables ?? []).filter(entry =>
            entry.os === "win32" &&
            !entry.isLauncher &&
            normalizeExecutable(entry.name) === executable
        );
        const exactPaths = entries
            .map(entry => normalizeExecutablePath(entry.name))
            .filter(expected => expected.includes("/") && (
                actualPath === expected || actualPath.endsWith("/" + expected)
            ));

        return {
            game,
            score: (exactPaths.length > 0 ? 2 : entries.length > 0 ? 1 : 0) as 0 | 1 | 2,
            exactPaths,
            basenameEntries: entries.map(entry => entry.name),
        };
    }).filter(candidate => candidate.score > 0);
    const scores = evaluated.map(({ game, score, exactPaths, basenameEntries }) => ({
        id: game.id,
        name: game.name,
        score,
        exactPaths,
        basenameEntries,
    }));

    const exactMatches = evaluated.filter(candidate => candidate.score === 2);
    if (exactMatches.length === 1) {
        return { kind: "accepted", reason: "exact-path", game: exactMatches[0].game, scores };
    }
    if (exactMatches.length > 1) {
        return { kind: "rejected", reason: "ambiguous-exact-path", scores };
    }
    if (evaluated.length === 1) {
        if (GENERIC_EXECUTABLES.has(executable)) {
            return { kind: "rejected", reason: "generic-basename", scores };
        }
        return { kind: "accepted", reason: "unique-basename", game: evaluated[0].game, scores };
    }
    if (evaluated.length > 1) {
        return { kind: "rejected", reason: "ambiguous-basename", scores };
    }
    return { kind: "rejected", reason: "no-candidate", scores };
}
