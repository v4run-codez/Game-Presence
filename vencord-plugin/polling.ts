/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 wsquarepa
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

type Update = () => void | Promise<void>;
type Schedule = (callback: () => void, interval: number) => ReturnType<typeof setInterval>;

export function shouldRetainRpcDuringScanFailure(
    hasBottleError: boolean,
    lastConfirmedAt: number,
    now: number,
    gracePeriod: number,
): boolean {
    return hasBottleError && lastConfirmedAt > 0 && now - lastConfirmedAt <= gracePeriod;
}

export function startPolling(update: Update, interval: number, schedule: Schedule = setInterval): ReturnType<typeof setInterval> {
    void update();
    return schedule(() => void update(), interval);
}
