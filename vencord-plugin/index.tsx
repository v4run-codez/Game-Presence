/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 wsquarepa
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings, PlainSettings, SettingsStore } from "@api/Settings";
import definePlugin, { OptionType } from "@utils/types";
import type { RunningGame } from "@vencord/discord-types";
import { findStoreLazy } from "@webpack";
import { ApplicationAssetUtils, FluxDispatcher, RunningGameStore } from "@webpack/common";

import { CatalogIndex } from "./catalogIndex";
import { isIgnoredExecutable, matchCatalogProcess, normalizeExecutable, normalizeExecutablePath } from "./catalogMatching";
import { DETECTOR_MAX_AGE, isDetectorFresh, RPC_SCAN_FAILURE_GRACE } from "./constants";
import {
    DetectableGame,
    exeNameOf,
    getDetectableGame,
    getUnidentified,
    partitionDetected,
    setUnidentified,
} from "./detection";
import { CustomGame, GameSettings, MappingOverride } from "./GameSettings";
import { findNativeMatch, NativeBundle, WindowsProcess } from "./nativeMatching";
import { shouldRetainRpcDuringScanFailure, startPolling } from "./polling";
import {
    parseSessions,
    reconcileSessions,
    serializeSessions,
    sessionForProcess,
    StoredGameSession,
} from "./sessionTracking";

const Native = VencordNative.pluginHelpers.GamePresence;

interface DetectorActivity {
    updatedAt: number;
    games: WindowsProcess[];
    nativeBundles: NativeBundle[];
    scanErrors: Record<string, unknown>;
}

interface MatchedProcess {
    process: WindowsProcess;
    game: DetectableGame | CustomGame;
    key: string;
    session?: StoredGameSession;
}

interface AutomaticMapping {
    id: string;
    name: string;
    updatedAt: number;
}

const GameStore = findStoreLazy("GameStore") as unknown as {
    games: DetectableGame[];
};

export const settings = definePluginSettings({
    gameManager: {
        type: OptionType.COMPONENT,
        component: GameSettings,
    },
    nativeIdentification: {
        type: OptionType.BOOLEAN,
        description: "Identify CrossOver games in Discord's native scanner (restart Discord to apply)",
        default: true,
        restartNeeded: true,
    },
    steamArtwork: {
        type: OptionType.BOOLEAN,
        description: "Retrieve Steam artwork for Rich Presence fallback",
        default: true,
    },
    debugLogging: {
        type: OptionType.BOOLEAN,
        description: "Log GamePresence matching decisions",
        default: false,
    },
    refreshInterval: {
        type: OptionType.SELECT,
        description: "Detector refresh interval (restart plugin to apply)",
        options: [
            { label: "3 seconds", value: 3000 },
            { label: "5 seconds", value: 5000, default: true },
            { label: "10 seconds", value: 10000 },
            { label: "15 seconds", value: 15000 },
        ],
    },
}).withPrivateSettings<{
    customGames?: CustomGame[];
    overrides?: MappingOverride[];
}>();

function migrateLegacyMappings(): void {
    const legacy = PlainSettings.plugins.WineGameDetection as { overrides?: unknown; } | undefined;
    if (!legacy || !Array.isArray(legacy.overrides)) return;

    const current = PlainSettings.plugins.GamePresence ??= { enabled: false };
    const existing = Array.isArray(current.overrides) ? current.overrides : [];
    const merged = new Map<string, MappingOverride>();

    for (const value of [...legacy.overrides, ...existing]) {
        if (!value || typeof value !== "object") continue;
        const { exeName, gameId } = value as Partial<MappingOverride>;
        if (typeof exeName !== "string" || typeof gameId !== "string") continue;
        merged.set(exeName.toLowerCase(), { exeName: exeName.toLowerCase(), gameId });
    }

    const overrides = [...merged.values()];
    if (JSON.stringify(existing) === JSON.stringify(overrides)) return;
    current.overrides = overrides;
    SettingsStore.markAsChanged();
}

migrateLegacyMappings();

let timer: ReturnType<typeof setInterval> | undefined;
let enabled = false;
let busy = false;
let lifecycleGeneration = 0;
let presenceGeneration = 0;
let currentRpcKey = "";
let currentRpcBottle = "";
let currentRpcLastConfirmedAt = 0;
let nativeActivityAvailable = false;
let automaticMappings = new Map<string, AutomaticMapping>();
let updateSequence = 0;
let sessions = new Map<string, StoredGameSession>();
let sessionLoadPromise: Promise<void> | undefined;
let sessionsLoaded = false;
let sessionWritePromise = Promise.resolve();
let lastSessionPersistAt = 0;
let lastPersistedSessionKeys = "";

const catalogIndex = new CatalogIndex<DetectableGame>();

function debug(message: string, details?: unknown): void {
    if (!settings.store.debugLogging) return;
    if (details === undefined) console.log(`[GamePresence] ${message}`);
    else console.log(`[GamePresence] ${message}`, details);
}

function sessionKeys(value: ReadonlyMap<string, StoredGameSession>): string {
    return [...value.keys()].sort().join("\0");
}

function ensureSessionsLoaded(): Promise<void> {
    return sessionLoadPromise ??= (async () => {
        try {
            sessions = parseSessions(await Native.readSessions(), Date.now());
            lastPersistedSessionKeys = sessionKeys(sessions);
            debug("Persisted sessions loaded", { count: sessions.size });
        } catch (error) {
            sessions = new Map();
            console.error("[GamePresence] Session load failed", error);
        } finally {
            sessionsLoaded = true;
        }
    })();
}

function persistSessions(now: number, force = false): void {
    if (!sessionsLoaded) return;
    const keys = sessionKeys(sessions);
    if (!force && keys === lastPersistedSessionKeys && now - lastSessionPersistAt < 60_000) return;

    const serialized = serializeSessions(sessions);
    lastSessionPersistAt = now;
    lastPersistedSessionKeys = keys;
    sessionWritePromise = sessionWritePromise.then(async () => {
        if (!await Native.writeSessions(serialized)) {
            debug("Persisted session write failed");
            lastSessionPersistAt = 0;
        }
    }).catch(error => {
        lastSessionPersistAt = 0;
        console.error("[GamePresence] Session write failed", error);
    });
}

function nativeKey(game: RunningGame): string {
    return `${game.pid ?? ""}\0${normalizeExecutablePath(game.exePath)}`;
}

function getGameIndex(): Map<string, DetectableGame[]> {
    return catalogIndex.get(GameStore.games ?? []);
}

function plainCustomGames(): CustomGame[] {
    return (settings.plain.customGames ?? []).map(game => ({
        name: game.name,
        executable: game.executable,
        id: game.id,
    }));
}

function findProcessGame(process: WindowsProcess): DetectableGame | CustomGame | undefined {
    const exe = normalizeExecutable(process.executable);
    if (!exe) {
        debug("Process rejected: empty executable", process);
        return undefined;
    }
    if (isIgnoredExecutable(exe)) {
        debug("Process rejected: ignored helper executable", { executable: process.executable, bottle: process.bottle });
        return undefined;
    }

    const indexedCandidates = getGameIndex().get(exe) ?? [];
    const decision = matchCatalogProcess(process, indexedCandidates);

    debug("Catalog match decision", {
        executable: process.executable,
        path: process.path,
        bottle: process.bottle,
        indexedCandidates: indexedCandidates.map(game => ({ id: game.id, name: game.name })),
        scores: decision.scores,
        result: decision.kind,
        reason: decision.reason,
    });

    if (decision.kind === "accepted") {
        debug("Catalog match accepted", {
            executable: process.executable,
            reason: decision.reason,
            game: decision.game,
        });
        return decision.game;
    }
    if (decision.reason === "ambiguous-exact-path" || decision.reason === "ambiguous-basename") {
        debug("Catalog match rejected: ambiguous distinct games", {
            executable: process.executable,
            reason: decision.reason,
            scores: decision.scores,
        });
        return undefined;
    }

    const custom = plainCustomGames().find(game => normalizeExecutable(game.executable) === exe);
    debug(custom ? "Fallback mapping accepted" : "Process rejected: no catalog or fallback mapping", {
        executable: process.executable,
        fallback: custom,
    });
    return custom;
}

function parseDetectorActivity(raw: string | null): DetectorActivity | undefined {
    if (!raw) {
        debug("Detector data rejected: activity file unavailable");
        return undefined;
    }
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") {
        debug("Detector data rejected: root is not an object");
        return undefined;
    }

    const data = value as Partial<DetectorActivity>;
    if (!Number.isFinite(data.updatedAt) || !Array.isArray(data.games)) {
        debug("Detector data rejected: missing timestamp or games array", {
            updatedAt: data.updatedAt,
            gamesIsArray: Array.isArray(data.games),
        });
        return undefined;
    }
    const age = Date.now() - data.updatedAt!;
    if (!isDetectorFresh(data.updatedAt)) {
        debug("Detector data rejected: stale or future timestamp", { updatedAt: data.updatedAt, age });
        return undefined;
    }

    return {
        updatedAt: data.updatedAt!,
        games: data.games.filter((game): game is WindowsProcess =>
            !!game &&
            typeof game.executable === "string" &&
            typeof game.bottle === "string" &&
            (typeof game.pid === "string" || typeof game.pid === "number")
        ),
        nativeBundles: Array.isArray(data.nativeBundles) ? data.nativeBundles : [],
        scanErrors: data.scanErrors && typeof data.scanErrors === "object" ? data.scanErrors : {},
    };
}

function collectNativeCandidates(): RunningGame[] {
    const candidates = [...RunningGameStore.getRunningGames(), ...getUnidentified()];
    return [...new Map(candidates.map(game => [nativeKey(game), game])).values()];
}

function refreshAutomaticMappings(data: DetectorActivity, matches: MatchedProcess[]): void {
    const next = new Map<string, AutomaticMapping>();
    if (!settings.store.nativeIdentification) {
        automaticMappings = next;
        debug("Automatic native mapping skipped: setting disabled");
        return;
    }

    const nativeGames = collectNativeCandidates();
    debug("Automatic native mapping inputs", {
        processes: matches.length,
        nativeCandidates: nativeGames.map(game => ({ name: game.name, id: game.id, pid: game.pid, exePath: game.exePath })),
    });
    for (const { process, game } of matches) {
        if (!GameStore.games.some(catalogGame => catalogGame.id === game.id)) {
            debug("Automatic native mapping skipped: fallback game is not in catalog", { process, game });
            continue;
        }
        if (Object.hasOwn(data.scanErrors, process.bottle)) {
            debug("Automatic native mapping skipped: process bottle scan failed", {
                bottle: process.bottle,
                error: data.scanErrors[process.bottle],
            });
            continue;
        }

        const nativeMatch = findNativeMatch(
            process,
            game,
            data.nativeBundles,
            nativeGames,
            (decision, details) => debug(`Native match: ${decision}`, details),
        );
        if (!nativeMatch) {
            debug("Automatic native mapping rejected", { process: process.executable, game: game.name });
            continue;
        }
        next.set(nativeKey(nativeMatch), { id: game.id, name: game.name, updatedAt: data.updatedAt });
        debug("Automatic native mapping accepted", {
            process: process.executable,
            game: game.name,
            nativePid: nativeMatch.pid,
            nativePath: nativeMatch.exePath,
        });
    }
    automaticMappings = next;
    debug("Automatic native mapping refresh complete", { count: automaticMappings.size });
}

function clearRpcPresence(): void {
    if (!currentRpcKey) {
        debug("RPC clear skipped: no GamePresence activity is active");
        return;
    }
    debug("Clearing RPC activity", { key: currentRpcKey });
    currentRpcKey = "";
    currentRpcBottle = "";
    currentRpcLastConfirmedAt = 0;
    presenceGeneration++;
    FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: "GamePresence", activity: null });
}

function suppressRpcForNativeActivity(): void {
    if (!currentRpcKey) return;
    const lifecycle = lifecycleGeneration;
    setTimeout(() => {
        if (enabled && lifecycle === lifecycleGeneration && nativeActivityAvailable) clearRpcPresence();
    }, 0);
}

function resolveNativeMapping(game: RunningGame): { id: string; name: string; } | undefined {
    const exeName = exeNameOf(game.exePath);
    const overrides = settings.plain.overrides ?? [];
    const exactManual = overrides.find(override => override.exeName === exeName);
    const normalizedName = normalizeBundleExecutable(exeName);
    const compatibleManual = exactManual ? [] : overrides.filter(override =>
        normalizeBundleExecutable(override.exeName) === normalizedName
    );
    const manual = exactManual ?? (compatibleManual.length === 1 ? compatibleManual[0] : undefined);
    if (manual) {
        const detectable = getDetectableGame(manual.gameId);
        if (detectable) {
            debug(exactManual ? "Exact manual native mapping accepted" : "Renamed bundle manual mapping accepted", {
                exeName,
                mappedExeName: manual.exeName,
                game: detectable.name,
                gameId: detectable.id,
            });
            return { id: detectable.id, name: detectable.name };
        }
        debug("Manual native mapping rejected: catalog game missing", { exeName, mapping: manual });
    } else if (compatibleManual.length > 1) {
        debug("Manual native mapping rejected: renamed bundle match is ambiguous", {
            exeName,
            candidates: compatibleManual,
        });
    }

    const automatic = automaticMappings.get(nativeKey(game));
    if (!automatic) {
        debug("Native entry remains unidentified: no manual or automatic mapping", {
            name: game.name,
            pid: game.pid,
            exePath: game.exePath,
        });
        return undefined;
    }
    if (Date.now() - automatic.updatedAt > DETECTOR_MAX_AGE) {
        debug("Automatic native mapping rejected: stale", { game, updatedAt: automatic.updatedAt });
        return undefined;
    }
    debug("Automatic native mapping applied", { game, mapping: automatic });
    return { id: automatic.id, name: automatic.name };
}

function normalizeBundleExecutable(exeName: string): string {
    const withoutExtension = exeName.replace(/\.app$/i, "");
    return withoutExtension
        .replace(/\s+\([^)]+\)$/, "")
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, "");
}

function isGenuineNativeGame(game: RunningGame): boolean {
    return typeof game.id === "string" && getDetectableGame(game.id) != null;
}

function isUserAdded(game: RunningGame): boolean {
    return (RunningGameStore.getOverrideForGame(game) as { add?: boolean; } | null)?.add === true;
}

async function publishArtwork(game: DetectableGame | CustomGame, key: string, generation: number, activity: object): Promise<void> {
    try {
        const result = await Native.searchSteamArtwork(game.name, settings.store.debugLogging);
        if (!result?.url || !enabled || generation !== presenceGeneration || currentRpcKey !== key) return;

        const [artwork] = await ApplicationAssetUtils.fetchAssetIds(game.id, [result.url]);
        if (!artwork || !enabled || generation !== presenceGeneration || currentRpcKey !== key || !settings.store.steamArtwork) return;

        FluxDispatcher.dispatch({
            type: "LOCAL_ACTIVITY_UPDATE",
            socketId: "GamePresence",
            activity: { ...activity, assets: { large_image: artwork, large_text: game.name } },
        });
    } catch (error) {
        console.error("[GamePresence] Artwork lookup failed", error);
    }
}

async function updatePresence(): Promise<void> {
    const sequence = ++updateSequence;
    if (!enabled) {
        debug("Update skipped: plugin disabled", { sequence });
        return;
    }
    if (busy) {
        debug("Update skipped: previous detector read still running", { sequence });
        return;
    }
    busy = true;
    const lifecycle = lifecycleGeneration;
    debug("Update started", { sequence, lifecycle });

    try {
        const data = parseDetectorActivity(await Native.readActivity());
        if (!enabled || lifecycle !== lifecycleGeneration) {
            debug("Update abandoned: plugin lifecycle changed", { sequence, lifecycle, currentLifecycle: lifecycleGeneration });
            return;
        }
        if (!data) {
            automaticMappings.clear();
            debug("Update stopped: detector data unavailable", { sequence });
            clearRpcPresence();
            return;
        }

        debug("Detector data accepted", {
            sequence,
            age: Date.now() - data.updatedAt,
            processes: data.games.length,
            bundles: data.nativeBundles.length,
            scanErrors: data.scanErrors,
        });

        await ensureSessionsLoaded();
        if (!enabled || lifecycle !== lifecycleGeneration) {
            debug("Update abandoned after session load: plugin lifecycle changed", { sequence });
            return;
        }
        const sessionNow = Date.now();
        sessions = reconcileSessions(sessions, data.games, sessionNow);
        persistSessions(sessionNow);
        debug("Process sessions reconciled", {
            tracked: sessions.size,
            active: data.games.map(process => ({
                bottle: process.bottle,
                executable: process.executable,
                pid: process.pid,
                processCreatedAt: process.session?.processCreatedAt,
                sessionKey: sessionForProcess(sessions, process)?.key,
            })),
        });

        const matches: MatchedProcess[] = [];
        for (const process of data.games) {
            if (Object.hasOwn(data.scanErrors, process.bottle)) {
                debug("Process skipped: its bottle has a scan error", {
                    executable: process.executable,
                    bottle: process.bottle,
                    error: data.scanErrors[process.bottle],
                });
                continue;
            }
            debug("Process scan errors do not block this bottle", {
                executable: process.executable,
                bottle: process.bottle,
                otherBottleErrors: Object.keys(data.scanErrors),
            });
            const game = findProcessGame(process);
            if (!game) {
                debug("Process produced no activity candidate", { process });
                continue;
            }
            const session = sessionForProcess(sessions, process);
            matches.push({
                process,
                game,
                key: `${session?.key ?? JSON.stringify([
                    process.bottle,
                    normalizeExecutablePath(process.path ?? process.executable),
                    String(process.pid),
                ])}:${game.id}`,
                session,
            });
            debug("Process activity candidate accepted", {
                executable: process.executable,
                bottle: process.bottle,
                game,
                session: session ? { key: session.key, startedAt: session.startedAt } : undefined,
            });
        }

        refreshAutomaticMappings(data, matches);

        const storedNativeGames = RunningGameStore.getRunningGames();
        const genuineNativeGames = storedNativeGames.filter(isGenuineNativeGame);
        if (nativeActivityAvailable || genuineNativeGames.length > 0) {
            debug("RPC suppressed: genuine native game activity is available", {
                hookReportedNativeGame: nativeActivityAvailable,
                genuineNativeGames: genuineNativeGames.map(game => ({ name: game.name, id: game.id, pid: game.pid, exePath: game.exePath })),
                ignoredStoreEntries: storedNativeGames.filter(game => !isGenuineNativeGame(game)).map(game => ({
                    name: game.name,
                    id: game.id,
                    pid: game.pid,
                    exePath: game.exePath,
                })),
            });
            clearRpcPresence();
            return;
        }

        debug("RPC fallback allowed: no genuine native game activity", {
            storeEntries: storedNativeGames.map(game => ({ name: game.name, id: game.id, pid: game.pid, exePath: game.exePath })),
        });

        const selected = matches.find(match => match.key === currentRpcKey) ?? matches[0];
        if (!selected) {
            const currentBottleFailed = !!currentRpcBottle && Object.hasOwn(data.scanErrors, currentRpcBottle);
            if (shouldRetainRpcDuringScanFailure(
                currentBottleFailed,
                currentRpcLastConfirmedAt,
                Date.now(),
                RPC_SCAN_FAILURE_GRACE,
            )) {
                debug("RPC retained during temporary bottle scan failure", {
                    bottle: currentRpcBottle,
                    error: data.scanErrors[currentRpcBottle],
                    lastConfirmedAt: currentRpcLastConfirmedAt,
                });
                return;
            }
            if (currentBottleFailed) {
                debug("RPC scan-failure grace expired", {
                    bottle: currentRpcBottle,
                    lastConfirmedAt: currentRpcLastConfirmedAt,
                });
            }
            debug("RPC not dispatched: no matched detector process", { sequence });
            clearRpcPresence();
            return;
        }
        if (selected.key === currentRpcKey) {
            currentRpcLastConfirmedAt = Date.now();
            debug("RPC dispatch skipped: activity is unchanged", { key: currentRpcKey, game: selected.game.name });
            return;
        }

        const { game, key, session } = selected;
        const generation = ++presenceGeneration;
        const activity = {
            name: game.name,
            application_id: game.id,
            type: 0 as const,
            details: "Playing via CrossOver",
            ...(session ? { timestamps: { start: session.startedAt } } : {}),
        };

        debug("Dispatching RPC fallback", { key, process: selected.process, activity });
        currentRpcKey = key;
        currentRpcBottle = selected.process.bottle;
        currentRpcLastConfirmedAt = Date.now();
        FluxDispatcher.dispatch({ type: "LOCAL_ACTIVITY_UPDATE", socketId: "GamePresence", activity });
        debug("RPC fallback dispatched", { key, game: game.name });
        if (settings.store.steamArtwork) void publishArtwork(game, key, generation, activity);
    } catch (error) {
        if (enabled && lifecycle === lifecycleGeneration) {
            automaticMappings.clear();
            clearRpcPresence();
            console.error("[GamePresence] Detector update failed", error);
        }
    } finally {
        busy = false;
        debug("Update finished", { sequence });
    }
}

export default definePlugin({
    name: "GamePresence",
    description: "Identifies Wine and CrossOver games through native detection, with Rich Presence fallback.",
    authors: [{ name: "wsquarepa", id: 509874745567870987n }],
    settings,

    patches: [{
        find: '"Running Non-Games Changed"',
        replacement: {
            match: /(totalFromNative:\i,entries:\i\.debugEntries\},\i=)(\i\.games);/,
            replace: "$1$self.filterDetected($2);",
        },
    }],

    filterDetected(games: RunningGame[]): RunningGame[] {
        try {
            const { kept, unidentified } = partitionDetected(games, resolveNativeMapping, isUserAdded);
            setUnidentified(unidentified);
            nativeActivityAvailable = kept.some(isGenuineNativeGame);
            if (nativeActivityAvailable) suppressRpcForNativeActivity();

            debug("Native scanner hook completed", {
                genuineNativeActivity: nativeActivityAvailable,
                kept: kept.map(game => ({ name: game.name, id: game.id, pid: game.pid, exePath: game.exePath })),
                unidentified: unidentified.map(game => ({ name: game.name, id: game.id, pid: game.pid, exePath: game.exePath })),
            });
            return kept;
        } catch (error) {
            console.error("[GamePresence] Native detection hook failed", error);
            return games;
        }
    },

    start() {
        if (timer) clearInterval(timer);
        lifecycleGeneration++;
        enabled = true;
        const refreshInterval = Number.isFinite(settings.store.refreshInterval)
            ? settings.store.refreshInterval
            : 5000;
        debug("Plugin started", { lifecycle: lifecycleGeneration, refreshInterval });
        timer = startPolling(updatePresence, refreshInterval);
        debug("Periodic update scheduled", { refreshInterval });
    },

    stop() {
        debug("Plugin stopping", { lifecycle: lifecycleGeneration });
        lifecycleGeneration++;
        enabled = false;
        if (timer) clearInterval(timer);
        timer = undefined;
        automaticMappings.clear();
        setUnidentified([]);
        nativeActivityAvailable = false;
        persistSessions(Date.now(), true);
        clearRpcPresence();
    },
});
