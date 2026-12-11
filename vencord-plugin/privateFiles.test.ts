/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 wsquarepa
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { writePrivateFile } from "./privateFiles";

test("writes private runtime directories and files", async () => {
    const root = await mkdtemp(join(tmpdir(), "game-presence-"));
    try {
        const file = join(root, "runtime", "sessions.json");
        await writePrivateFile(file, "{}");
        assert.equal((await stat(join(root, "runtime"))).mode & 0o777, 0o700);
        assert.equal((await stat(file)).mode & 0o777, 0o600);
        assert.equal(await readFile(file, "utf8"), "{}");
    } finally {
        await rm(root, { recursive: true, force: true });
    }
});
