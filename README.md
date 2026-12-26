[![Quorum — watch the 31-second distributed systems demo](docs/media/poster.webp)](https://teunvanderploeg.github.io/DistributedSystemsPlayground/watch.html)

<div align="center">

**[Open the playground](https://teunvanderploeg.github.io/DistributedSystemsPlayground/)** · **[Replay a split cluster](https://teunvanderploeg.github.io/DistributedSystemsPlayground/#two-crowns)** · [Video & transcript](https://teunvanderploeg.github.io/DistributedSystemsPlayground/watch.html) · [Download MP4](https://raw.githubusercontent.com/teunvanderploeg/DistributedSystemsPlayground/main/docs/media/quorum.mp4) · [Engineering notes](docs/engineering.md)

[![Verify and publish](https://github.com/teunvanderploeg/DistributedSystemsPlayground/actions/workflows/verify.yml/badge.svg)](https://github.com/teunvanderploeg/DistributedSystemsPlayground/actions/workflows/verify.yml)

</div>

# Quorum

**Can two leaders exist at once?** Cut four cables, wait for a second crown and send a different value to each leader. Only one side can replicate its entry to a majority of three. Reconnect them and watch the losing log entry disappear.

Quorum is a distributed systems playground with five Rust replicas. The browser runs the engine in WebAssembly and draws the packets it actually sends. The local runtime gives each Raft replica its own operating-system process. Both use the same Rust state machine.

[![Five live servers sending messages, the replicated log and the playback timeline](docs/media/cluster.webp)](https://teunvanderploeg.github.io/DistributedSystemsPlayground/)

## Try a failure in one minute

1. **Isolate leader** and immediately send the prefilled `city = Tokyo` to N1. A gold log cell means the entry is pending. Select N1 to see why its store still says Oslo.
2. Wait for another crown. Select **Cluster overview**, target the higher-term leader and send `city = Lima`. The majority's cells turn green.
3. **Heal network**. Select the repair event for the reason N1 discarded Tokyo. Inspect N1's store again.
4. Drag the timeline back before the split. Play repeats the recorded inputs. Sending a different command here replaces the future.
5. Press **Destroy cluster**. All five nodes stop and restart in sequence. Check which values survived.

[![A partition with N1 isolated, its index 5 pending and N2 leading the four connected replicas](docs/media/partition.webp)](https://teunvanderploeg.github.io/DistributedSystemsPlayground/#two-crowns)

*This [saved run](https://teunvanderploeg.github.io/DistributedSystemsPlayground/#two-crowns) opens paused at 14 seconds. N1 still believes it leads term 1. N2 has already committed a no-op in term 2 at the same index as N1's pending write. Press Play to see the repair.*

## Four labs

| Lab | What to try | What to inspect |
| --- | --- | --- |
| Raft consensus | Kill a leader, partition a minority or increase packet loss | Terms, votes, commit indices, matching prefixes and applied key-value pairs |
| Logical clocks | Make independent local events, then send a message | Lamport counters and the vector comparison before and after delivery |
| Gossip | Isolate one peer and publish two versions | Random push rounds, duplicates and eventual catch-up |
| Two-phase commit | Hold back one vote or force N4 to reject | Prepared participants, unanimous commit, abort and retried decisions |

The protocol menu switches labs. **Guide** explains the current one. **Challenges** checks four exercises against live state. **Share** puts a seed and an ordered input history into a URL fragment. Anyone with that link can read the values and replay the experiment.

Drag through cables to toggle them or use a server's **Direct links** controls. Tab to a server and press Enter to inspect it. With focus off controls, Space toggles playback and the arrow keys move one 25 ms tick. Reduced-motion sessions start paused.

## Run locally

Use Node.js 24, npm and Rust 1.91.0 with rustup. The checked-in lockfiles pin Rust and JavaScript dependencies.

```sh
git clone https://github.com/teunvanderploeg/DistributedSystemsPlayground.git
cd DistributedSystemsPlayground
rustup target add wasm32-unknown-unknown
npm ci
npm run dev
```

Open the URL Vite prints. The development command compiles Rust once at startup. Rerun `npm run wasm` after changing the engine.

| | Browser simulation | Local processes |
| --- | --- | --- |
| Start | [Hosted](https://teunvanderploeg.github.io/DistributedSystemsPlayground/) or `npm run dev` | `npm run local` then [127.0.0.1:4174/?local](http://127.0.0.1:4174/?local) |
| Execution | Five state machines inside one WASM instance | Five Rust workers, a Rust supervisor and a loopback bridge |
| Network | Seeded packet scheduling | Same link model, wall-clock tick source, process pipes |
| Controls | All labs, faults, time travel, sharing and challenges | Raft, writes, faults, process IDs and live inspection |
| Restart | Restores simulated stable state | Kills and replaces the worker from the supervisor's last in-memory snapshot |

Local tabs share one cluster. Stop the local command before running the browser tests, which reserve ports 4173 and 4174.

## Inside the engine

![TypeScript workbench connected to WebAssembly and to a local Rust supervisor, both running Node::handle](docs/media/architecture.svg)

[Node transitions](engine/src/node.rs) implement elections, log matching, current-term majority commits and ordered state machine application. The [world and timeline](engine/src/world.rs) own packet scheduling, fault injection and checkpoints. The [process host](engine/src/bin/replica.rs) runs those transitions over line-framed pipes. The [engineering notes](docs/engineering.md) trace a conflict tick by tick, explain the replay contract and cover failure boundaries.

The [editable Blender scene](art/Quorum.blend) contains the rack, switch, drive trays and patch cables. Blender renders four lighting and trim variants. The browser selects one for each replica and draws live traffic along the cables you can cut. [See how the hardware and poster are made.](art/README.md)

## Verify and measure

```sh
npx playwright install chromium
npm test          # Rust tests, release WASM, type check, Vite build and browser tests
npm run parity    # standalone comparison of WASM and five native workers
npm run check     # formatting
npm run bench     # native scheduling and the WASM snapshot path
npm run build     # static app in dist/
npm run preview   # serve the production build
```

The [Rust suite](engine/tests/protocol.rs) checks safety under churn across 64 seeds and byte-for-byte replay across 32 seeds. [Browser tests](tests/lab.spec.ts) exercise the production UI and verify that a recovered local worker gets a new PID and retains committed data. The [cross-runtime test](scripts/parity.mjs) compares all 1,911 snapshots of a failure trace between WASM and five native workers. [CI](.github/workflows/verify.yml) runs all three checks before publishing to GitHub Pages.

On an Apple M1 Pro, the native workload took **31.90 ms** for 256,000 simulated ticks. The WASM workload took **116.71 ms** for 2,400 complete JSON snapshots in Node. These are medians of 11 trials with different workloads. [Measurement setup and ranges](docs/engineering.md#performance) explain what each includes.

## Boundaries

This is a fixed five-member teaching implementation. It models persistence across node failures in memory. Ending the supervisor or reloading an unshared browser session loses that run. Local traffic uses a central router on one machine. There is no disk log, membership change, snapshot installation, client deduplication or linearizable read API. The store inspector shows a replica's local view.

Recordings cover up to 30 simulated minutes and 256 actions. Replay assumes the same engine rules. See the [limitations](docs/engineering.md#limits) and [third-party notices](public/third-party.txt).
