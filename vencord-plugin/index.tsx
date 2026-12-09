import { GameSettings, CustomGame, defaultGames } from "./GameSettings";
import definePlugin, { OptionType } from "@utils/types";
import { definePluginSettings } from "@api/Settings";
import { ApplicationAssetUtils, FluxDispatcher } from "@webpack/common";
import { findStoreLazy } from "@webpack";


export const settings = definePluginSettings({
    gameManager: {
        type: OptionType.COMPONENT,
        component: GameSettings
    },
    steamArtwork: {
        type: OptionType.BOOLEAN,
        description: "Automatically retrieve game artwork from Steam",
        default: true
    },
    debugLogging: {
        type: OptionType.BOOLEAN,
        description: "Enable AutoRPC activity debug logs",
        default: false
    },
    refreshInterval: {
        type: OptionType.SELECT,
        description: "Activity refresh interval (restart plugin to apply)",
        options: [
            { label: "3 seconds", value: 3000 },
            { label: "5 seconds", value: 5000, default: true },
            { label: "10 seconds", value: 10000 },
            { label: "15 seconds", value: 15000 }
        ]
    }
}).withPrivateSettings<{ customGames?: CustomGame[] }>();

const Native = VencordNative.pluginHelpers.GamePresence;

interface DetectableGame {
    id: string;
    name: string;
    executables?: {
        os: string;
        isLauncher?: boolean;
        name: string;
    }[];
}

const GameStore = findStoreLazy("GameStore") as unknown as {
    games: DetectableGame[];
};

let timer: ReturnType<typeof setInterval>;



let currentGame = "";
let presenceGeneration = 0;
let busy = false;
let enabled = false;

function normalizeExe(name: string) {
    return name.split(/[/\\]/).pop()!.toLowerCase();
}


function normalizePath(path: string) {
    return path.replace(/\\/g, "/")
        .replace(/\/+/g, "/")
        .toLowerCase()
        .trim();
}

function matchExecutable(
    entry: { os: string; name: string; isLauncher?: boolean },
    process: { executable: string; path?: string }
): number {
    if (entry.os !== "win32" || entry.isLauncher) return 0;

    const exe = normalizeExe(process.executable);
    const expected = normalizePath(entry.name);
    const actual = normalizePath(process.path ?? "");

    if (/^(unitycrashhandler.*|crashpad_handler|winewrapper|winedevice|services|explorer|tasklist|svchost|plugplay|rpcss|conhost|lsass|wmic)\.exe$/i.test(exe))
        return 0;

    if (expected.includes("/")) {
        return actual === expected ||
            actual.endsWith("/" + expected) ? 2 : 0;
    }

    return expected === exe ? 1 : 0;
}

let gameIndex = new Map<string, DetectableGame[]>();
let indexedCatalog: DetectableGame[] | undefined;
let indexUpdatedAt = 0;

function getGameIndex() {
    const catalog = GameStore.games ?? [];

    if (catalog === indexedCatalog &&
        Date.now() - indexUpdatedAt < 60000) {
        return gameIndex;
    }

    const nextIndex = new Map<string, DetectableGame[]>();

    for (const game of catalog) {
        for (const entry of game.executables ?? []) {
            if (entry.os !== "win32" || entry.isLauncher)
                continue;

            const exe = normalizeExe(entry.name);
            const games = nextIndex.get(exe) ?? [];

            if (!games.includes(game))
                games.push(game);

            nextIndex.set(exe, games);
        }
    }

    gameIndex = nextIndex;
    indexedCatalog = catalog;
    indexUpdatedAt = Date.now();

    if (settings.store.debugLogging)
        console.log("[AutoRPC] Indexed executables:", gameIndex.size);

    return gameIndex;
}

function clearPresence() {
    presenceGeneration++;
    currentGame = "";

    FluxDispatcher.dispatch({
        type: "LOCAL_ACTIVITY_UPDATE",
        socketId: "GamePresence",
        activity: null
    });
}

async function updatePresence() {
    if (busy || !enabled) return;
    busy = true;

    try {
        const raw = await Native.readActivity();
        if (!enabled) return;

        const data = raw ? JSON.parse(raw) : null;

        if (!data ||
            Date.now() - data.updatedAt > 90000 ||
            !data.games?.length) {
            if (currentGame) clearPresence();
            return;
        }

        const index = getGameIndex();
        const matches = [];

        for (const process of data.games) {
            const exe = normalizeExe(process.executable);

            const ranked = (index.get(exe) ?? []).map(game => ({
                game,
                score: Math.max(
                    0,
                    ...(game.executables ?? []).map(
                        entry => matchExecutable(entry, process)
                    )
                )
            })).filter(item => item.score > 0);

            const bestScore = Math.max(
                0,
                ...ranked.map(item => item.score)
            );

            const candidates = ranked
                .filter(item => item.score === bestScore)
                .map(item => item.game);

            const game = candidates.length === 1
                ? candidates[0]
                : candidates.length === 0
                    ? (settings.store.customGames ?? defaultGames)
                        .find(g => normalizeExe(g.executable) === exe)
                    : undefined;

            if (game) {

                matches.push({
                    process,
                    game,
                    key: `${process.bottle}:${process.pid}:${exe}:${game.id}`
                });
            }
        }

        const selected =
            matches.find(m => m.key === currentGame) ??
            matches[0];

        if (!selected) {
            if (currentGame) clearPresence();
            return;
        }

        const { process, game, key } = selected;

        if (key === currentGame) return;

        const generation = ++presenceGeneration;
        const startedAt = Date.now();

        const activity = {
            name: game.name,
            application_id: game.id,
            type: 0 as const,
            details: "Playing via CrossOver",
            timestamps: {
                start: startedAt
            }
        };

        FluxDispatcher.dispatch({
            type: "LOCAL_ACTIVITY_UPDATE",
            socketId: "GamePresence",
            activity
        });

        currentGame = key;

        if (settings.store.steamArtwork) {
            void (async () => {
                try {
                    const result = await Native.searchSteamArtwork(game.name);

                    if (!result?.url ||
                        !enabled ||
                        generation !== presenceGeneration ||
                        currentGame !== key) return;

                    const [artwork] =
                        await ApplicationAssetUtils.fetchAssetIds(
                            game.id,
                            [result.url]
                        );

                    if (!artwork ||
                        !enabled ||
                        generation !== presenceGeneration ||
                        currentGame !== key ||
                        !settings.store.steamArtwork) return;

                    FluxDispatcher.dispatch({
                        type: "LOCAL_ACTIVITY_UPDATE",
                        socketId: "GamePresence",
                        activity: {
                            ...activity,
                            assets: {
                                large_image: artwork,
                                large_text: game.name
                            }
                        }
                    });

                    if (settings.store.debugLogging)
                        console.log("[AutoRPC] Artwork loaded:", game.name);

                } catch (error) {
                    console.error("[AutoRPC] Artwork error:", error);
                }
            })();
        }

        if (settings.store.debugLogging)
            console.log("[AutoRPC]", process.executable, game.name);

    } catch (error) {
        console.error("[AutoRPC]", error);
    } finally {
        busy = false;
    }
}

export default definePlugin({
    name: "GamePresence",
    settings,
    description: "Universal CrossOver game detection.",
    authors: [{ name: "GamePresence", id: 0n }],

    start() {
        enabled = true;
        void updatePresence();
        timer = setInterval(updatePresence, settings.store.refreshInterval);
    },

    stop() {
        enabled = false;
        clearInterval(timer);
        clearPresence();
    }
});
