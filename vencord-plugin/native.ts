/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 wsquarepa
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import type { IpcMainInvokeEvent } from "electron";

import { writePrivateFile } from "./privateFiles";
import { validateSerializedSessions } from "./sessionTracking";

const runtimeDirectory = join(homedir(), "Library/Application Support/AutoRPC");
const activityPath = join(runtimeDirectory, "activity.json");
const sessionsPath = join(runtimeDirectory, "sessions.json");
const cachePath = join(runtimeDirectory, "artwork-cache.json");

export async function readActivity(_event: IpcMainInvokeEvent): Promise<string | null> {
    try {
        return await readFile(activityPath, "utf8");
    } catch {
        return null;
    }
}

export async function readSessions(_event: IpcMainInvokeEvent): Promise<string | null> {
    try {
        return await readFile(sessionsPath, "utf8");
    } catch {
        return null;
    }
}

let sessionWrite = Promise.resolve(true);

export async function writeSessions(_event: IpcMainInvokeEvent, serialized: string): Promise<boolean> {
    if (
        typeof serialized !== "string" ||
        serialized.length > 1024 * 1024 ||
        !validateSerializedSessions(serialized, Date.now())
    ) return false;

    sessionWrite = sessionWrite.then(async () => {
        try {
            await writePrivateFile(sessionsPath, serialized);
            return true;
        } catch (error) {
            console.error("[GamePresence] Session persistence failed", error);
            return false;
        }
    });
    return sessionWrite;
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

interface SteamSearchItem {
    id?: unknown;
    name?: unknown;
    tiny_image?: unknown;
    type?: unknown;
}

function normalizeTitle(name: string): string {
    return name.normalize("NFKC")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]/gu, "");
}

let artworkCachePromise: Promise<Record<string, CacheEntry>> | undefined;
let artworkCacheWrite = Promise.resolve();

function loadArtworkCache(): Promise<Record<string, CacheEntry>> {
    return artworkCachePromise ??= (async () => {
        const cache: Record<string, CacheEntry> = Object.create(null);
        try {
            const parsed: unknown = JSON.parse(await readFile(cachePath, "utf8"));
            if (parsed && typeof parsed === "object") Object.assign(cache, parsed);
        } catch {}
        return cache;
    })();
}

function persistArtworkCache(cache: Record<string, CacheEntry>): Promise<void> {
    const serialized = JSON.stringify(cache, null, 2);
    artworkCacheWrite = artworkCacheWrite
        .catch(() => {})
        .then(() => writePrivateFile(cachePath, serialized));
    return artworkCacheWrite;
}

export async function searchSteamArtwork(
    _event: IpcMainInvokeEvent,
    gameName: string,
    debugLogging = false,
): Promise<SteamArtwork | null> {
    if (typeof gameName !== "string" || !gameName.trim() || gameName.length > 200) return null;

    const log = (...values: unknown[]) => {
        if (debugLogging) console.log("[GamePresence Steam]", ...values);
    };
    log("Searching", gameName);

    const key = normalizeTitle(gameName);
    if (!key) return null;
    const cache = await loadArtworkCache();
    const cached = cache[key];
    if (cached) {
        const ttl = cached.artwork ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
        if (Date.now() - cached.updatedAt < ttl) return cached.artwork;
    }

    try {
        const params = new URLSearchParams({ term: gameName, l: "english", cc: "us" });
        const response = await fetch(
            "https://store.steampowered.com/api/storesearch/?" + params.toString(),
            { signal: AbortSignal.timeout(8000) },
        );
        log("HTTP status", response.status);
        if (!response.ok) return null;

        const data: unknown = await response.json();
        const items = data && typeof data === "object" && Array.isArray((data as { items?: unknown; }).items)
            ? (data as { items: SteamSearchItem[]; }).items
            : [];
        const matches = items.filter(item =>
            item.type === "app" &&
            typeof item.name === "string" &&
            normalizeTitle(item.name) === key
        );
        log("Exact matches", matches.length);

        let artwork: SteamArtwork | null = null;
        if (matches.length === 1) {
            const game = matches[0];
            if (
                Number.isSafeInteger(game.id) &&
                typeof game.name === "string" &&
                typeof game.tiny_image === "string" &&
                game.tiny_image.startsWith("https://")
            ) {
                artwork = { appId: game.id as number, name: game.name, url: game.tiny_image };
            }
        }

        cache[key] = { updatedAt: Date.now(), artwork };
        await persistArtworkCache(cache);
        return artwork;
    } catch (error) {
        console.error("[GamePresence] Steam lookup failed", error);
        return null;
    }
}
