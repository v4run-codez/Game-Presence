import { IpcMainInvokeEvent } from "electron";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export async function readActivity(_event: IpcMainInvokeEvent) {
    try {
        return await readFile(
            join(homedir(), "Library/Application Support/AutoRPC/activity.json"),
            "utf8"
        );
    } catch {
        return null;
    }
}

interface SteamArtwork {
    appId: number;
    name: string;
    url: string;
}

interface CacheEntry {
    updatedAt: number;
    artwork: SteamArtwork | null;
}

const cachePath = join(
    homedir(),
    "Library/Application Support/AutoRPC/artwork-cache.json"
);

function normalizeTitle(name: string) {
    return name.normalize("NFKC")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, "");
}

export async function searchSteamArtwork(
    _event: IpcMainInvokeEvent,
    gameName: string
): Promise<SteamArtwork | null> {

    const { writeFile } = await import("node:fs/promises");

    if (typeof gameName !== "string" ||
        !gameName.trim() ||
        gameName.length > 200) return null;

    console.log("[AutoRPC] Searching Steam:", gameName);
    const key = normalizeTitle(gameName);
    if (!key) return null;

    let cache: Record<string, CacheEntry> =
        Object.create(null);

    try {
        Object.assign(cache, JSON.parse(
            await readFile(cachePath, "utf8")
        ));
    } catch {}

    const cached = cache[key];

    if (cached) {
        const ttl = cached.artwork
            ? 30 * 24 * 60 * 60 * 1000
            : 24 * 60 * 60 * 1000;

        if (Date.now() - cached.updatedAt < ttl)
            return cached.artwork;
    }

    try {
        const params = new URLSearchParams({
            term: gameName,
            l: "english",
            cc: "us"
        });

        const response = await fetch(
            "https://store.steampowered.com/api/storesearch/?" +
            params.toString(),
            { signal: AbortSignal.timeout(8000) }
        );

        console.log("[AutoRPC] Steam HTTP status:", response.status);
        if (!response.ok) return null;

        const data = await response.json();

        const matches = (data.items ?? []).filter(
            (item: any) =>
                item.type === "app" &&
                typeof item.name === "string" &&
                normalizeTitle(item.name) === key
        );

        console.log("[AutoRPC] Exact matches:", matches.length);
        let artwork: SteamArtwork | null = null;

        if (matches.length === 1) {
            const game = matches[0];

            if (Number.isSafeInteger(game.id) &&
                typeof game.tiny_image === "string" &&
                game.tiny_image.startsWith("https://")) {

                artwork = {
                    appId: game.id,
                    name: game.name,
                    url: game.tiny_image
                };
            }
        }

        cache[key] = {
            updatedAt: Date.now(),
            artwork
        };

        await writeFile(
            cachePath,
            JSON.stringify(cache, null, 2),
            "utf8"
        ).catch(error => console.error("[AutoRPC] Cache write failed:", error));

        return artwork;

    } catch (error) {
        console.error("[AutoRPC] Steam lookup failed:", error);
        return null;
    }
}
