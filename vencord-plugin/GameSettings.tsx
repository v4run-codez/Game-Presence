/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 wsquarepa
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button } from "@components/Button";
import { Card } from "@components/Card";
import ErrorBoundary from "@components/ErrorBoundary";
import { Flex } from "@components/Flex";
import { Heading } from "@components/Heading";
import { Paragraph } from "@components/Paragraph";
import { Span } from "@components/Span";
import { SearchableSelect, TextInput, useEffect, useState } from "@webpack/common";

import { isDetectorFresh } from "./constants";
import { exeNameOf, getCatalog, getDetectableGame, getUnidentified } from "./detection";
import { settings } from "./index";

export interface CustomGame {
    name: string;
    executable: string;
    id: string;
}

export interface MappingOverride {
    exeName: string;
    gameId: string;
}

export const defaultGames: CustomGame[] = [];

interface DetectorStatusData {
    updatedAt?: number;
    games?: { executable?: string; bottle?: string; }[];
}

interface Candidate {
    exeName: string;
    name: string;
    exePath: string;
}

function plainGame(game: CustomGame): CustomGame {
    return { name: game.name, executable: game.executable, id: game.id };
}

function plainOverride(override: MappingOverride): MappingOverride {
    return { exeName: override.exeName, gameId: override.gameId };
}

function collectCandidates(): Candidate[] {
    const seen = new Set<string>();
    const candidates: Candidate[] = [];
    for (const game of getUnidentified()) {
        const exeName = exeNameOf(game.exePath);
        if (seen.has(exeName)) continue;
        seen.add(exeName);
        candidates.push({ exeName, name: game.name, exePath: game.exePath });
    }
    return candidates;
}

function DetectorStatus() {
    const [data, setData] = useState<DetectorStatusData | null>(null);

    useEffect(() => {
        let active = true;

        async function refresh() {
            try {
                const raw = await VencordNative.pluginHelpers.GamePresence.readActivity();
                if (active) setData(raw ? JSON.parse(raw) : null);
            } catch {
                if (active) setData(null);
            }
        }

        void refresh();
        const timer = setInterval(refresh, 5000);
        return () => {
            active = false;
            clearInterval(timer);
        };
    }, []);

    const online = isDetectorFresh(data?.updatedAt);
    const games = online && Array.isArray(data?.games) ? data.games : [];

    return (
        <Card>
            <Heading>Detector Status</Heading>
            <Paragraph style={{ color: online ? "#23a55a" : "#ed4245", fontWeight: 600 }}>
                {online ? "● Online" : "● Offline"}
            </Paragraph>
            <Paragraph>
                Last scan: {data?.updatedAt ? new Date(data.updatedAt).toLocaleTimeString() : "Unavailable"}
            </Paragraph>
            <Paragraph>Detected processes: {games.length}</Paragraph>
            {games.map((game, index) => (
                <Paragraph key={`${game.bottle}:${game.executable}:${index}`}>
                    {game.executable} · {game.bottle}
                </Paragraph>
            ))}
        </Card>
    );
}

function RemoveIcon() {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path
                fill="currentColor"
                d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"
            />
        </svg>
    );
}

function NativeMappings({ overrides }: { overrides: MappingOverride[]; }) {
    const [candidates, setCandidates] = useState(collectCandidates);
    const [options, setOptions] = useState(() =>
        getCatalog().map(game => ({ label: game.name, value: game.id }))
    );

    function refresh(): void {
        setCandidates(collectCandidates());
        setOptions(getCatalog().map(game => ({ label: game.name, value: game.id })));
    }

    function addOverride(exeName: string, gameId: string): void {
        if (overrides.some(override => override.exeName === exeName)) return;
        settings.store.overrides = [...overrides.map(plainOverride), { exeName, gameId }];
        setCandidates(current => current.filter(candidate => candidate.exeName !== exeName));
    }

    function removeOverride(exeName: string): void {
        settings.store.overrides = overrides
            .filter(override => override.exeName !== exeName)
            .map(plainOverride);
    }

    return (
        <section>
            <Heading tag="h3">Native Game Mappings</Heading>
            <Paragraph style={{ marginBottom: "0.5em" }}>
                Map an executable Discord's native scanner cannot identify. Unmapped native detections remain hidden.
            </Paragraph>

            <Flex flexDirection="column" style={{ gap: "0.5em" }}>
                {overrides.map(override => {
                    const game = getDetectableGame(override.gameId);
                    return (
                        <Flex key={override.exeName} justifyContent="space-between" alignItems="center" style={{ gap: "1em" }}>
                            <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                                <Span weight="medium" size="md">{game?.name ?? override.gameId}</Span>
                                <Paragraph size="sm" style={{ opacity: 0.6 }}>{override.exeName}</Paragraph>
                            </div>
                            <Button
                                variant="dangerPrimary"
                                size="iconOnly"
                                aria-label={`Remove mapping for ${override.exeName}`}
                                onClick={() => removeOverride(override.exeName)}
                            >
                                <RemoveIcon />
                            </Button>
                        </Flex>
                    );
                })}
            </Flex>

            <Flex justifyContent="space-between" alignItems="center" style={{ marginTop: "1em", marginBottom: "0.5em" }}>
                <Heading tag="h5" style={{ margin: 0 }}>Unidentified native executables</Heading>
                <Button size="small" variant="secondary" onClick={refresh}>Refresh</Button>
            </Flex>

            {candidates.length === 0 ? (
                <Paragraph style={{ opacity: 0.6 }}>Nothing unidentified is running right now.</Paragraph>
            ) : (
                <Flex flexDirection="column" style={{ gap: "0.5em" }}>
                    {candidates.map(candidate => (
                        <Flex key={candidate.exeName} justifyContent="space-between" alignItems="center" style={{ gap: "1em" }}>
                            <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                                <Span weight="medium" size="md">{candidate.name}</Span>
                                <Paragraph size="sm" style={{ opacity: 0.6 }}>{candidate.exePath}</Paragraph>
                            </div>
                            <div style={{ minWidth: 220 }}>
                                <SearchableSelect
                                    placeholder="Pick a game…"
                                    options={options}
                                    value={undefined}
                                    onChange={id => addOverride(candidate.exeName, id as string)}
                                    maxVisibleItems={10}
                                    closeOnSelect
                                />
                            </div>
                        </Flex>
                    ))}
                </Flex>
            )}
        </section>
    );
}

function GameSettingsInner() {
    const { customGames = defaultGames, overrides = [] } = settings.use(["customGames", "overrides"]);
    const [name, setName] = useState("");
    const [exe, setExe] = useState("");
    const [id, setId] = useState("");
    const [editing, setEditing] = useState(-1);
    const [error, setError] = useState("");
    const [detected, setDetected] = useState<string[]>([]);
    const [scanning, setScanning] = useState(false);

    async function scanGames() {
        setScanning(true);
        setError("");
        try {
            const raw = await VencordNative.pluginHelpers.GamePresence.readActivity();
            const data: DetectorStatusData | null = raw ? JSON.parse(raw) : null;
            if (!isDetectorFresh(data?.updatedAt)) {
                setDetected([]);
                setError("Detector is unavailable or outdated.");
                return;
            }

            const names = (data?.games ?? [])
                .map(game => game.executable)
                .filter((value): value is string => typeof value === "string" && value.toLowerCase().endsWith(".exe"));
            const unique = [...new Set(names)];
            setDetected(unique);
            if (!unique.length) setError("No running games detected.");
        } catch {
            setError("Could not read running games.");
        } finally {
            setScanning(false);
        }
    }

    function reset() {
        setName("");
        setExe("");
        setId("");
        setEditing(-1);
        setError("");
    }

    function save() {
        const executable = exe.trim();
        const appId = id.trim();
        if (!name.trim()) return setError("Enter a game name.");
        if (!/^[^/\\]+\.exe$/i.test(executable)) return setError("Enter a valid executable name.");
        if (!/^\d{16,21}$/.test(appId)) return setError("Enter a valid Discord Application ID.");
        if (customGames.some((game, index) => index !== editing && game.executable.toLowerCase() === executable.toLowerCase())) {
            return setError("This executable is already registered.");
        }

        const game = { name: name.trim(), executable, id: appId };
        settings.store.customGames = editing < 0
            ? [...customGames.map(plainGame), game]
            : customGames.map((current, index) => index === editing ? game : plainGame(current));
        reset();
    }

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <DetectorStatus />
            <NativeMappings overrides={overrides} />

            <Heading>Rich Presence Fallback Mappings</Heading>
            <Paragraph>Manage executables that are not uniquely registered in Discord's catalog.</Paragraph>

            {customGames.map((game, index) => (
                <Card key={game.executable}>
                    <Heading>{game.name}</Heading>
                    <Paragraph>{game.executable}</Paragraph>
                    <Paragraph>Application ID: {game.id}</Paragraph>
                    <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                        <Button onClick={() => {
                            setName(game.name);
                            setExe(game.executable);
                            setId(game.id);
                            setEditing(index);
                            setError("");
                        }}>Edit</Button>
                        <Button onClick={() => {
                            settings.store.customGames = customGames
                                .filter((_, current) => current !== index)
                                .map(plainGame);
                            reset();
                        }}>Delete</Button>
                    </div>
                </Card>
            ))}

            <Heading>{editing < 0 ? "Add Fallback Mapping" : "Edit Fallback Mapping"}</Heading>
            <Paragraph>Game Name</Paragraph>
            <TextInput value={name} onChange={setName} placeholder="Game name" />
            <Button onClick={scanGames} disabled={scanning}>
                {scanning ? "Scanning..." : "Detect Running Games"}
            </Button>

            {detected.map(executable => (
                <Card key={executable}>
                    <Paragraph>{executable}</Paragraph>
                    <Button onClick={() => {
                        setExe(executable);
                        if (!name.trim()) setName(executable.replace(/\.exe$/i, ""));
                        setDetected([]);
                        setError("");
                    }}>Select</Button>
                </Card>
            ))}

            <Paragraph>Executable</Paragraph>
            <TextInput value={exe} onChange={setExe} placeholder="Game.exe" />
            <Paragraph>Discord Application ID</Paragraph>
            <TextInput value={id} onChange={setId} placeholder="Application ID" />
            {error && <Paragraph style={{ color: "#ed4245" }}>{error}</Paragraph>}
            <div style={{ display: "flex", gap: 8 }}>
                <Button onClick={save}>{editing < 0 ? "Add Game" : "Save Changes"}</Button>
                <Button onClick={reset}>Cancel</Button>
            </div>
        </div>
    );
}

export const GameSettings = ErrorBoundary.wrap(GameSettingsInner, { noop: false });
