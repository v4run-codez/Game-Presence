import { Button } from "@components/Button";
import { Card } from "@components/Card";
import { Heading } from "@components/Heading";
import { Paragraph } from "@components/Paragraph";
import { TextInput, useState, useEffect } from "@webpack/common";
import { settings } from "./index";

export interface CustomGame {
    name: string;
    executable: string;
    id: string;
}

export const defaultGames: CustomGame[] = [];

function DetectorStatus() {
    const [data, setData] = useState<any>(null);

    useEffect(() => {
        let active = true;

        async function refresh() {
            try {
                const raw = await VencordNative.pluginHelpers
                    .GamePresence.readActivity();

                if (active)
                    setData(raw ? JSON.parse(raw) : null);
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

    const online = data &&
        Date.now() - data.updatedAt < 90000;

    return (
        <Card>
            <Heading>Detector Status</Heading>

            <Paragraph style={{
                color: online ? "#23a55a" : "#ed4245",
                fontWeight: 600
            }}>
                {online ? "● Online" : "● Offline"}
            </Paragraph>

            <Paragraph>
                Last scan: {data?.updatedAt
                    ? new Date(data.updatedAt).toLocaleTimeString()
                    : "Unavailable"}
            </Paragraph>

            <Paragraph>
                Detected processes: {online
                    ? data.games?.length ?? 0
                    : 0}
            </Paragraph>

            {online && data.games?.map((game: any, i: number) => (
                <Paragraph key={i}>
                    {game.executable} · {game.bottle}
                </Paragraph>
            ))}
        </Card>
    );
}

export function GameSettings() {
    const { customGames = defaultGames } =
        settings.use(["customGames"]);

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
            const raw = await VencordNative.pluginHelpers
                .GamePresence.readActivity();

            const data = raw ? JSON.parse(raw) : null;

            if (!data || Date.now() - data.updatedAt > 90000) {
                setDetected([]);
                setError("Detector is unavailable or outdated.");
                return;
            }

            const names = (data.games ?? [])
                .map((g: any) => g.executable)
                .filter((e: any) =>
                    typeof e === "string" &&
                    e.toLowerCase().endsWith(".exe")
                );

            const unique = [...new Set<string>(names)];

            setDetected(unique);

            if (!unique.length)
                setError("No running games detected.");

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

        if (!name.trim()) {
            setError("Enter a game name.");
            return;
        }

        if (!/^[^/\\]+\.exe$/i.test(executable)) {
            setError("Enter a valid executable name.");
            return;
        }

        if (!/^\d{16,21}$/.test(appId)) {
            setError("Enter a valid Discord Application ID.");
            return;
        }

        if (customGames.some((g, i) =>
            i !== editing &&
            g.executable.toLowerCase() ===
            executable.toLowerCase()
        )) {
            setError("This executable is already registered.");
            return;
        }

        const game = {
            name: name.trim(),
            executable,
            id: appId
        };

        settings.store.customGames = editing < 0
            ? [...customGames, game]
            : customGames.map((g, i) =>
                i === editing ? game : g
            );

        reset();
    }

    return (
        <div style={{
            display: "flex",
            flexDirection: "column",
            gap: 12
        }}>
            <DetectorStatus />
            <Heading>Custom Games</Heading>

            <Paragraph>
                Manage games not registered in Discord.
            </Paragraph>

            {customGames.map((game, i) => (
                <Card key={game.executable}>
                    <Heading>{game.name}</Heading>
                    <Paragraph>{game.executable}</Paragraph>
                    <Paragraph>Application ID: {game.id}</Paragraph>

                    <div style={{
                        display: "flex",
                        gap: 8,
                        marginTop: 10
                    }}>
                        <Button onClick={() => {
                            setName(game.name);
                            setExe(game.executable);
                            setId(game.id);
                            setEditing(i);
                            setError("");
                        }}>
                            Edit
                        </Button>

                        <Button onClick={() => {
                            settings.store.customGames =
                                customGames.filter(
                                    (_, j) => j !== i
                                );
                            reset();
                        }}>
                            Delete
                        </Button>
                    </div>
                </Card>
            ))}

            <Heading>
                {editing < 0 ? "Add Game" : "Edit Game"}
            </Heading>

            <Paragraph>Game Name</Paragraph>
            <TextInput
                value={name}
                onChange={setName}
                placeholder="Game name"
            />

            <Button onClick={scanGames} disabled={scanning}>
                {scanning ? "Scanning..." : "Detect Running Games"}
            </Button>

            {detected.map(executable => (
                <Card key={executable}>
                    <Paragraph>{executable}</Paragraph>
                    <Button onClick={() => {
                        setExe(executable);
                        if (!name.trim())
                            setName(executable.replace(/\\.exe$/i, ""));
                        setDetected([]);
                        setError("");
                    }}>
                        Select
                    </Button>
                </Card>
            ))}

            <Paragraph>Executable</Paragraph>
            <TextInput
                value={exe}
                onChange={setExe}
                placeholder="Game.exe"
            />

            <Paragraph>Discord Application ID</Paragraph>
            <TextInput
                value={id}
                onChange={setId}
                placeholder="Application ID"
            />

            {error && (
                <Paragraph style={{ color: "#ed4245" }}>
                    {error}
                </Paragraph>
            )}

            <div style={{ display: "flex", gap: 8 }}>
                <Button onClick={save}>
                    {editing < 0 ? "Add Game" : "Save Changes"}
                </Button>

                <Button onClick={reset}>
                    Cancel
                </Button>
            </div>
        </div>
    );
}
