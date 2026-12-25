use crate::*;
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Action {
    Power {
        node: Id,
    },
    Cut {
        a: Id,
        b: Id,
    },
    Isolate {
        node: Id,
    },
    Heal,
    Destroy,
    Network {
        latency: u32,
        loss: u32,
    },
    Write {
        node: Id,
        key: String,
        value: String,
    },
    Local {
        node: Id,
    },
    Send {
        node: Id,
        to: Id,
    },
    Spread,
    Begin {
        reject: Option<Id>,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Timed {
    pub at: Tick,
    pub action: Action,
}

#[derive(Clone, Debug, Serialize)]
pub struct Event {
    pub at: Tick,
    pub kind: String,
    pub text: String,
    pub why: String,
}

#[derive(Clone, Debug, Serialize)]
pub struct Packet {
    pub id: u32,
    pub start: Tick,
    pub end: Tick,
    #[serde(flatten)]
    pub message: Message,
    pub status: &'static str,
}

#[derive(Clone, Debug, Serialize)]
pub struct World {
    pub now: Tick,
    pub mode: Mode,
    pub nodes: [Node; N],
    pub cut: [[bool; N]; N],
    pub latency: u32,
    pub loss: u32,
    pub events: VecDeque<Event>,
    pub packets: Vec<Packet>,
    pub recent: VecDeque<Packet>,
    pub sent: u32,
    pub dropped: u32,
    pub recovery: Option<Tick>,
    random: u32,
}

/// A transition is either an in-memory call or a round trip to a replica process.
pub trait Host {
    fn transition(&mut self, node: &mut Node, mode: Mode, now: Tick, input: Input) -> Effects;
    fn stop(&mut self, _id: Id) {}
}
pub struct Memory;
impl Host for Memory {
    fn transition(&mut self, node: &mut Node, mode: Mode, now: Tick, input: Input) -> Effects {
        node.handle(mode, now, input)
    }
}

impl World {
    pub fn new(seed: u32, mode: Mode) -> Self {
        Self {
            now: 0,
            mode,
            nodes: std::array::from_fn(|i| Node::new(i, seed)),
            cut: [[false; N]; N],
            latency: 150,
            loss: 0,
            events: VecDeque::new(),
            packets: vec![],
            recent: VecDeque::new(),
            sent: 0,
            dropped: 0,
            recovery: None,
            random: seed,
        }
    }

    fn note(&mut self, kind: &str, text: impl Into<String>, why: impl Into<String>) {
        self.events.push_front(Event {
            at: self.now,
            kind: kind.into(),
            text: text.into(),
            why: why.into(),
        });
        self.events.truncate(90);
    }
    fn finish(&mut self, mut p: Packet, status: &'static str) {
        p.status = status;
        if status != "delivered" {
            self.dropped += 1;
        }
        self.recent.push_front(p);
        self.recent.truncate(20);
    }
    fn run(&mut self, host: &mut impl Host, id: Id, input: Input) {
        let effects = host.transition(&mut self.nodes[id], self.mode, self.now, input);
        for (kind, text, why) in effects.notes {
            self.note(&kind, text, why);
        }
        for message in effects.messages {
            let from = message.from;
            let to = message.to;
            self.sent += 1;
            let duration = (self.latency / 25 + random(&mut self.random) % 3)
                .saturating_sub(1)
                .max(1);
            let p = Packet {
                id: self.sent,
                start: self.now,
                end: self.now + duration,
                message,
                status: "flying",
            };
            if self.cut[from][to] || !self.nodes[to].up {
                self.finish(p, "blocked");
            } else if random(&mut self.random) % 100 < self.loss {
                self.finish(p, "lost");
            } else {
                self.packets.push(p);
            }
        }
    }

    fn power(&mut self, host: &mut impl Host, id: Id) {
        if self.nodes[id].up {
            host.stop(id);
            self.nodes[id].up = false;
            self.nodes[id].role = Role::Follower;
            self.note(
                "fault",
                format!("N{} stopped", id + 1),
                "The node is offline. Its term, vote, log and applied state survive the crash.",
            );
        } else {
            self.run(host, id, Input::Restart);
            self.note(
                "heal",
                format!("N{} restarted", id + 1),
                "Stable state is restored. The node can receive messages again.",
            );
        }
    }

    fn blocked(&self, p: &Packet) -> bool {
        let m = &p.message;
        self.cut[m.from][m.to] || !self.nodes[m.from].up || !self.nodes[m.to].up
    }

    pub fn act(&mut self, host: &mut impl Host, action: Action) {
        use Action::*;
        let live = |id: Id| id < N && self.nodes[id].up;
        match action {
            Power { node } if node < N => self.power(host, node),
            Cut { a, b } if a < N && b < N && a != b => {
                let cut = !self.cut[a][b];
                self.cut[a][b] = cut;
                self.cut[b][a] = cut;
                self.note(
                    if cut { "fault" } else { "heal" },
                    format!(
                        "N{} ↔ N{} {}",
                        a + 1,
                        b + 1,
                        if cut { "cut" } else { "restored" }
                    ),
                    "The link changed in both directions. Packets crossing a cut are discarded.",
                );
            }
            Isolate { node } if node < N => {
                for i in 0..N {
                    if i != node {
                        self.cut[i][node] = true;
                        self.cut[node][i] = true;
                    }
                }
                self.note("fault",format!("N{} isolated",node+1),if self.mode==Mode::Raft {"All four links were cut. A lone leader may still accept writes, but cannot commit new entries. Watch the majority elect a successor."}else{"No incoming or outgoing messages can pass until the links are restored."});
            }
            Heal => {
                self.cut = [[false; N]; N];
                self.recovery = None;
                self.loss = 0;
                self.latency = 150;
                for i in 0..N {
                    if !self.nodes[i].up {
                        self.power(host, i);
                    }
                }
                self.note("heal","Network healed","All nodes are online. Links, loss and latency have returned to their defaults. Protocol messages drive convergence.");
            }
            Destroy => {
                self.recovery = Some(self.now + 104);
                for i in 0..N {
                    if self.nodes[i].up {
                        self.power(host, i);
                    }
                }
                self.note("fault","Cluster offline","All five nodes crashed. Automatic recovery begins in 2.6 seconds with staggered restarts.");
            }
            Network { latency, loss } => {
                self.latency = latency.clamp(25, 1500);
                self.loss = loss.min(100);
                self.note(
                    "network",
                    format!("{} ms · {}% loss", self.latency, self.loss),
                    "New packets use these settings. Latency includes up to one tick of jitter.",
                );
            }
            Write { node, key, value }
                if self.mode == Mode::Raft
                    && live(node)
                    && self.nodes[node].role == Role::Leader
                    && !key.trim().is_empty()
                    && key.len() <= 96
                    && value.len() <= 192 =>
            {
                self.run(host, node, Input::Write(key, value))
            }
            Local { node } if self.mode == Mode::Clocks && live(node) => {
                self.run(host, node, Input::Internal)
            }
            Send { node, to }
                if self.mode == Mode::Clocks && live(node) && to < N && node != to =>
            {
                self.run(host, node, Input::Send(to))
            }
            Spread if self.mode == Mode::Gossip && live(0) => self.run(host, 0, Input::Spread),
            Begin { reject }
                if self.mode == Mode::Atomic
                    && live(0)
                    && reject.is_none_or(|i| i > 0 && i < N) =>
            {
                self.run(host, 0, Input::Begin(reject))
            }
            _ => self.note(
                "fault",
                "Command rejected",
                "Check the target role, availability and input length.",
            ),
        }
        let mut inflight = std::mem::take(&mut self.packets);
        for p in inflight.drain(..) {
            if self.blocked(&p) {
                self.finish(p, "blocked");
            } else {
                self.packets.push(p);
            }
        }
    }

    pub fn tick(&mut self, host: &mut impl Host) {
        self.now += 1;
        if let Some(start) = self.recovery {
            if self.now == start {
                self.cut = [[false; N]; N];
                self.loss = 0;
                self.latency = 150;
            }
            if self.now >= start && (self.now - start).is_multiple_of(22) {
                let id = ((self.now - start) / 22) as usize;
                if !self.nodes[id].up {
                    self.power(host, id);
                }
                if id == N - 1 {
                    self.recovery = None;
                }
            }
        }
        // Insertion order breaks ties. Newly emitted packets always arrive on a later tick.
        let mut pending = std::mem::take(&mut self.packets);
        for p in pending.drain(..) {
            if p.end > self.now {
                self.packets.push(p);
                continue;
            }
            self.run(host, p.message.to, Input::Receive(p.message.clone()));
            self.finish(p, "delivered");
        }
        for i in 0..N {
            if self.nodes[i].up && self.nodes[i].deadline <= self.now {
                self.run(host, i, Input::Tick);
            }
        }
    }

    pub fn leader(&self) -> Option<Id> {
        self.nodes
            .iter()
            .filter(|n| n.up && n.role == Role::Leader)
            .max_by_key(|n| n.term)
            .map(|n| n.id)
    }
}

/// Checkpoints accelerate scrubbing. The authoritative recording contains only inputs.
pub struct Timeline {
    pub world: World,
    pub tape: Vec<Timed>,
    pub head: Tick,
    cursor: usize,
    frames: std::collections::BTreeMap<Tick, (World, usize)>,
}

impl Timeline {
    pub fn new(seed: u32, mode: Mode, tape: Vec<Timed>, head: Tick) -> Self {
        let world = World::new(seed, mode);
        let mut tl = Self {
            frames: std::collections::BTreeMap::from([(0, (world.clone(), 0))]),
            world,
            tape,
            head,
            cursor: 0,
        };
        tl.seek(0);
        tl
    }
    pub fn seek(&mut self, to: Tick) {
        if to < self.world.now || to > self.world.now + 200 {
            let (_, frame) = self.frames.range(..=to).next_back().unwrap();
            if to < self.world.now || frame.0.now > self.world.now {
                (self.world, self.cursor) = frame.clone();
            }
        }
        loop {
            while let Some(t) = self.tape.get(self.cursor) {
                if t.at > self.world.now {
                    break;
                }
                self.world.act(&mut Memory, t.action.clone());
                self.cursor += 1;
            }
            if self.world.now == to {
                break;
            }
            if self.world.now.is_multiple_of(200) {
                self.frames
                    .insert(self.world.now, (self.world.clone(), self.cursor));
                if self.frames.len() > 60 {
                    let k = *self.frames.keys().nth(1).unwrap();
                    self.frames.remove(&k);
                }
            }
            self.world.tick(&mut Memory);
        }
        self.head = self.head.max(to);
    }
    pub fn act(&mut self, action: Action) {
        self.head = self.world.now;
        self.frames.retain(|t, _| *t < self.head || *t == 0);
        self.tape.truncate(self.cursor);
        self.tape.push(Timed {
            at: self.head,
            action,
        });
        self.seek(self.head);
    }
}
