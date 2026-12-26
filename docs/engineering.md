# How Quorum makes a failure replayable

[Open the recorded split](https://teunvanderploeg.github.io/DistributedSystemsPlayground/#two-crowns) · [Read the seven inputs](../src/two-crowns.json) · [Back to the playground](../README.md)

The interesting part of the screenshot is a single square. In column 5, N1 has a gold entry and four other replicas show green. All five logs have length five. Counting cells alone would miss the conflict.

![Two leaders in different terms, with a pending entry on the isolated node](media/partition.webp)

## Reconstruct the conflict

A tick represents 25 ms. The times below come from running the saved inputs through the WASM engine. The UI numbers replicas from N1. The input file numbers them from zero.

| Tick | Observation | Reason |
| ---: | --- | --- |
| 85 | N1 starts an election | Its seeded election timer is the first to expire. |
| 97 | N1 wins term 1 | N1 has its own vote and two distinct peer votes. |
| 108 | Index 1 commits | An empty command establishes a committed entry in the new term. |
| 124–203 | Three client writes commit | The store now contains Oslo, 18 and clear. |
| 423 | N1 loses all four links, then appends Tokyo | Both actions share a tick. Their order in the recording matters. N1 can only account for one copy. |
| 502–514 | N2 and N4 campaign. N2 wins term 2. | Votes are scoped to a term. N1 cannot see this election. |
| 525 | N2 commits index 5 | The entry is N2's term-2 no-op. N1 has Tokyo in term 1 at that index. |
| 560 | The shared example opens here | Both crowns are valid descriptions of local state. Their terms differ. |
| 608–620 | N2 accepts and commits Lima | Three or more replicas now have the term-2 entry at index 6. |
| 667 | All links return | The network starts passing messages again. Healing never edits logs. |
| 682 | N1 steps down and repairs its suffix | N1 sees a newer term and an entry that conflicts at index 5. The common prefix through 4 survives. |
| 721 | All stores contain Lima | Every replica has applied through index 6. Tokyo never reached the replicated state machine. |

In the [trailer](https://teunvanderploeg.github.io/DistributedSystemsPlayground/watch.html), the partition also begins at tick 423. The Tokyo write comes 33 ticks later, and the links stay down until tick 735. N2 wins term 2 in both runs. The video continues through a full cluster restart and shows N1 leading term 3 with Lima still in its store.

## The boundary that makes replay possible

![The browser and process hosts share a node transition](media/architecture.svg)

[Node::handle](../engine/src/node.rs) receives a mode, a tick and one input. It mutates one replica and returns messages and explanations. Only the [world](../engine/src/world.rs) knows which links are cut, which messages are due or what other replicas currently believe. A leader cannot inspect another replica's log to decide whether to commit.

The scheduler advances integer time in this order.

1. Apply any automatic restart due on this tick.
2. Deliver packets due now in insertion order. Each newly emitted packet has at least one tick of delay.
3. Process expired timers in replica ID order. A valid heartbeat delivered on a deadline can prevent a campaign.
4. Apply recorded user actions at that tick in their original order.

Every node has its own xorshift32 stream. The network has a separate stream for jitter and loss. A link cuts both ways and discards packets already in flight across it. Changing latency affects newly sent packets. The default one-way delay is six ticks with one tick of jitter. Leaders send a heartbeat every 14 ticks unless a write or commit triggers an earlier broadcast. Election timeouts range from 68 to 132 ticks.

### Replay and forks

The authoritative data is the seed, mode, action tape, playback position and furthest recorded tick. The browser stores a checkpoint every 200 ticks, keeping at most 60 including the initial state. A checkpoint includes the timer deadlines, packet queue, random streams and action cursor. Earlier positions remain reachable by replaying from zero.

A seek restores the nearest usable checkpoint and advances forward. Playing a recording consumes the same future actions. Entering a new command while rewound drops future actions and invalidates their checkpoints. Multiple actions at the same tick retain their insertion order. The smallest scrub interval is one tick.

The [WASM interface](../engine/src/wasm.rs) exposes a small input buffer and an output slice. [TypeScript](../src/engine.ts) encodes a command, calls the engine and copies the JSON response before the next request. The URL fragment uses URL-safe base64. It contains every submitted value and carries no confidentiality guarantee.

## Raft rules worth breaking in a test

**Election safety.** A vote survives restart. Each candidate counts a given voter once. A candidate's last term and index are compared lexicographically with the voter's last term and index. Even ten old entries cannot outrank one entry from a newer term. A higher term clears the previous vote and forces a leader or candidate to step down.

**Matching and repair.** AppendEntries names the index and term just before its suffix. A mismatch causes rejection. The leader moves that follower's next index back and retries. A successful response advances the known match monotonically. An obsolete rejection cannot erase later evidence. Followers truncate only at an actual term conflict. A short delayed heartbeat can commit at most the prefix it proves matches.

**Commitment.** The leader keeps one matched index per replica, including itself. The third-largest index is the largest prefix held by a majority of five. It advances the commit index directly only when that entry belongs to its current term. This is why a new leader appends a no-op. Committing it covers older entries in its prefix. [A focused test](../engine/tests/protocol.rs) supplies acknowledgements for an older entry, duplicates an acknowledgement and delays a rejection until after success.

**Application.** Committed commands execute in index order against a sorted map. No-op entries leave the map unchanged. The client form shows local acceptance as a pending cell. A green cell means that replica has learned of commitment and applied the entry. A disconnected replica may display older values.

## The other protocols

**Logical clocks.** A local event increments the node's Lamport counter and its own vector slot. Transmission carries those updated values. On receipt the node merges by maximum, then increments. Try one independent event each on N1 and N2. Their vectors begin with `[1, 0]` and `[0, 1]`. Neither dominates. Send from N1 to N2. The receive event has Lamport time 3 and vector prefix `[2, 2]`. N2 now includes N1's history.

**Gossip.** N1 is the only publisher. Each informed replica pushes its latest version to a random peer every 14 ticks. Version numbers suppress duplicate and stale updates. Propagation can skip intermediate versions. The lab offers no delivery deadline.

**Two-phase commit.** N1 is a fixed coordinator. Four participants vote on one transaction at a time. A yes vote reserves resources until a recorded decision arrives. A single no forces abort. While waiting, the coordinator retries missing prepares. It retransmits decisions until each participant acknowledges receipt. A coordinator outage can leave prepared participants blocked. Transaction IDs keep delayed messages from replacing a newer decision. This lab models the decision protocol with simulated reservations.

## Local execution

`npm run local` starts the [loopback bridge](../scripts/cluster.mjs), which launches the [Rust supervisor](../engine/src/bin/replica.rs). The supervisor spawns five copies of the replica binary in worker mode. Each worker owns a stateful node and receives line-delimited JSON inputs over standard input. It returns an updated snapshot and outgoing effects. The supervisor waits for a response before dispatching the next transition.

A kill command terminates the child and waits for it to exit. Recovery starts a new process from the last completed snapshot. The browser test checks both the PID change and the retained store. The supervisor fronts every delivery, so process isolation is real while network delay, jitter and packet loss are controlled by the same scheduler as in the browser. The bridge drives ticks from a 25 ms timer and can fall behind under load. Open tabs receive state over server-sent events.

## Performance

Run `npm run bench` after the [initial setup](../README.md#run-locally). Both programs run one warm-up followed by 11 measured trials and report the minimum, median and maximum. The setup here was an Apple M1 Pro on macOS 27.2.1, Rust 1.91.0 release with LTO and Node 26.13.1. Results depend on CPU load and toolchain.

| Workload | Minimum | Median | Maximum |
| --- | ---: | ---: | ---: |
| 256,000 native simulated ticks | 31.15 ms | 31.90 ms | 36.50 ms |
| 2,400 WASM commands with JSON snapshots | 114.96 ms | 116.71 ms | 176.13 ms |

The [native workload](../engine/src/bin/measure.rs) runs seeds 1 through 64 for 4,000 ticks each. It attempts a write every 100 ticks, isolates the leader at 1,000, heals at 1,800 and crashes the cluster at 2,700. This run emitted 161,607 packets. The sum of the 64 final maximum commit indices was 2,434. The benchmark checks these counters against its warm-up. It excludes process IPC, JSON and the UI.

The [WASM workload](../scripts/measure.mjs) advances the saved split from tick 0 through 2,400. Each iteration encodes a seek request, enters WASM, advances the scheduler and parses the full state. The median trial averaged 48.63 microseconds per snapshot. The program verifies all five stores and commit indices at the end. Module loading, initial scene construction, React and SVG rendering are outside the timer. The measured module was 301,231 bytes raw and 101,037 bytes with gzip level 9.

These workloads answer separate questions. Neither measures production consensus throughput, disk latency or network performance.

## Limits

- Five voting members and a single cluster. No membership changes, pre-vote, leadership leases, log compaction or snapshot transfer.
- Stable state survives the modeled node crashes in RAM. Supervisor termination ends the local run. There is no disk durability or recovery from a torn write.
- Worker messages pass through one supervisor on one host. The router serializes transitions. A worker failure outside the provided fault controls can terminate the supervisor.
- Store inspection is local. No linearizable client read path, deduplication, authentication or external network service.
- Simulation keeps 90 explanations and 20 completed packets for inspection at each point. Rewind to recover earlier ones. Large histories can make fresh playback or URL transport expensive.
- Tests check sampled executions and hand-built edge cases. They do not prove safety for every possible execution.
