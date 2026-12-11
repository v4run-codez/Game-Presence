/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 wsquarepa
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export const DETECTOR_MAX_AGE = 90_000;
export const DETECTOR_FUTURE_TOLERANCE = 60_000;
export const RPC_SCAN_FAILURE_GRACE = 60_000;

export function isDetectorFresh(updatedAt: unknown, now = Date.now()): updatedAt is number {
    return Number.isFinite(updatedAt) &&
        now - (updatedAt as number) <= DETECTOR_MAX_AGE &&
        (updatedAt as number) <= now + DETECTOR_FUTURE_TOLERANCE;
}
