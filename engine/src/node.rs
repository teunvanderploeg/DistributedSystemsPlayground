use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const N: usize = 5;
pub const MAJORITY: usize = N / 2 + 1;
pub const HEARTBEAT: u32 = 14;
pub type Id = usize;
pub type Tick = u32;
pub type Vector = [u32; N];

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Raft,
    Clocks,
    Gossip,
    Atomic,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub enum Role {
    Follower,
    Candidate,
    Leader,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Entry {
    pub term: u32,
    pub key: String,
    pub value: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "kind")]
pub enum Rpc {
    RequestVote {
        term: u32,
        last: usize,
        last_term: u32,
    },
    Vote {
        term: u32,
        granted: bool,
    },
    AppendEntries {
        term: u32,
        prev: usize,
        prev_term: u32,
        entries: Vec<Entry>,
        commit: usize,
    },
    Ack {
        term: u32,
        index: usize,
        success: bool,
    },
    Ping,
    Rumor {
        version: u32,
    },
    Prepare {
        tx: u32,
        reject: Option<Id>,
    },
    Ballot {
        tx: u32,
        yes: bool,
    },
    Decision {
        tx: u32,
        commit: bool,
    },
    Receipt {
        tx: u32,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Message {
    pub from: Id,
    pub to: Id,
    pub rpc: Rpc,
    pub lamport: u32,
    pub vector: Vector,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub enum Input {
    Tick,
    Restart,
    Receive(Message),
    Write(String, String),
    Internal,
    Send(Id),
    Spread,
    Begin(Option<Id>),
}

#[derive(Default, Debug, Serialize, Deserialize)]
pub struct Effects {
    pub messages: Vec<Message>,
    pub notes: Vec<(String, String, String)>,
}
impl Effects {
    fn note(&mut self, kind: &str, text: impl Into<String>, why: impl Into<String>) {
        self.notes.push((kind.to_string(), text.into(), why.into()));
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
pub enum Phase {
    #[default]
    Idle,
    Voting,
    Prepared,
    Rejected,
    Committed,
    Aborted,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Transaction {
    pub id: u32,
    pub phase: Phase,
    pub yes: [bool; N],
    pub seen: [bool; N],
    pub reject: Option<Id>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Node {
    pub id: Id,
    pub up: bool,
    pub role: Role,
    pub term: u32,
    pub voted: Option<Id>,
    pub log: Vec<Entry>,
    pub commit: usize,
    pub store: BTreeMap<String, String>,
    pub deadline: Tick,
    pub votes: [bool; N],
    pub next: [usize; N],
    pub matched: [usize; N],
    pub lamport: u32,
    pub vector: Vector,
    pub version: u32,
    pub tx: Transaction,
    random: u32,
}

// Xorshift32 streams are independent per node and separate from the network.
pub fn random(state: &mut u32) -> u32 {
    if *state == 0 {
        *state = 0xa51ce55;
    }
    *state ^= *state << 13;
    *state ^= *state >> 17;
    *state ^= *state << 5;
    *state
}

impl Node {
    pub fn new(id: Id, seed: u32) -> Self {
        let mut n = Self {
            id,
            up: true,
            role: Role::Follower,
            term: 0,
            voted: None,
            log: vec![],
            commit: 0,
            store: BTreeMap::new(),
            deadline: 0,
            votes: [false; N],
            next: [1; N],
            matched: [0; N],
            lamport: 0,
            vector: [0; N],
            version: 0,
            tx: Transaction::default(),
            random: seed ^ (id as u32 + 1).wrapping_mul(0x9e3779b9),
        };
        n.reset(0);
        n
    }

    fn reset(&mut self, now: Tick) {
        self.deadline = now + 68 + random(&mut self.random) % 65;
    }
    fn peers(&self) -> impl Iterator<Item = Id> {
        let me = self.id;
        (0..N).filter(move |i| *i != me)
    }
    fn count(&mut self) {
        self.lamport += 1;
        self.vector[self.id] += 1;
    }
    fn send(&mut self, out: &mut Effects, to: Id, rpc: Rpc) {
        self.count();
        out.messages.push(Message {
            from: self.id,
            to,
            rpc,
            lamport: self.lamport,
            vector: self.vector,
        });
    }
    fn term_at(&self, index: usize) -> u32 {
        if index == 0 {
            0
        } else {
            self.log[index - 1].term
        }
    }

    fn follow(&mut self, now: Tick, term: u32, out: &mut Effects) {
        if self.role != Role::Follower {
            out.note("term",format!("N{} stepped down",self.id+1),format!("Recognized leadership or a newer term ({term}). Uncommitted entries can still be replaced."));
        }
        if term > self.term {
            self.term = term;
            self.voted = None;
        }
        self.role = Role::Follower;
        self.votes = [false; N];
        self.reset(now);
    }

    fn campaign(&mut self, now: Tick, out: &mut Effects) {
        self.term += 1;
        self.role = Role::Candidate;
        self.voted = Some(self.id);
        self.votes = [false; N];
        self.votes[self.id] = true;
        self.reset(now);
        out.note("term",format!("N{} started an election",self.id+1),format!("Election timeout expired. N{} voted for itself in term {} and needs two more votes.",self.id+1,self.term));
        for to in self.peers() {
            self.send(
                out,
                to,
                Rpc::RequestVote {
                    term: self.term,
                    last: self.log.len(),
                    last_term: self.term_at(self.log.len()),
                },
            );
        }
    }

    fn append(&mut self, to: Id, out: &mut Effects) {
        let prev = self.next[to] - 1;
        self.send(
            out,
            to,
            Rpc::AppendEntries {
                term: self.term,
                prev,
                prev_term: self.term_at(prev),
                entries: self.log[prev..].to_vec(),
                commit: self.commit,
            },
        );
    }

    fn broadcast(&mut self, now: Tick, out: &mut Effects) {
        for to in self.peers() {
            self.append(to, out);
        }
        self.deadline = now + HEARTBEAT;
    }

    fn apply(&mut self, index: usize, out: &mut Effects) {
        if index <= self.commit {
            return;
        }
        for e in &self.log[self.commit..index] {
            if !e.key.is_empty() {
                self.store.insert(e.key.clone(), e.value.clone());
            }
        }
        self.commit = index;
        if self.role == Role::Leader {
            let e = &self.log[index - 1];
            let label = if e.key.is_empty() {
                "no-op".to_string()
            } else {
                format!("{} = {}", e.key, e.value)
            };
            out.note("commit",format!("#{index} committed · {label}"),format!("N{} counted a majority including itself for index {index} in its current term. The prefix is now safe to apply. Followers learn the commit index on AppendEntries.",self.id+1));
        }
    }

    fn receive(&mut self, now: Tick, m: Message, out: &mut Effects) {
        let from = m.from;
        self.lamport = self.lamport.max(m.lamport);
        for (v, w) in self.vector.iter_mut().zip(m.vector) {
            *v = (*v).max(w);
        }
        self.count();
        match &m.rpc {
            Rpc::RequestVote { term, .. }
            | Rpc::Vote { term, .. }
            | Rpc::AppendEntries { term, .. }
            | Rpc::Ack { term, .. }
                if *term > self.term =>
            {
                self.follow(now, *term, out)
            }
            _ => {}
        }
        match m.rpc {
            Rpc::RequestVote {
                term,
                last,
                last_term,
            } => {
                let fresh = (last_term, last) >= (self.term_at(self.log.len()), self.log.len());
                let granted = term == self.term && fresh && self.voted.is_none_or(|v| v == from);
                if granted {
                    self.voted = Some(from);
                    self.reset(now);
                }
                self.send(
                    out,
                    from,
                    Rpc::Vote {
                        term: self.term,
                        granted,
                    },
                );
            }
            Rpc::Vote {
                term,
                granted: true,
            } if term == self.term && self.role == Role::Candidate => {
                self.votes[from] = true;
                if self.votes.iter().filter(|v| **v).count() >= MAJORITY {
                    self.role = Role::Leader;
                    self.next = [self.log.len() + 1; N];
                    self.matched = [0; N];
                    self.log.push(Entry {
                        term,
                        key: String::new(),
                        value: String::new(),
                    });
                    self.matched[self.id] = self.log.len();
                    let voters: Vec<_> = (0..N)
                        .filter(|i| self.votes[*i])
                        .map(|i| format!("N{}", i + 1))
                        .collect();
                    out.note("leader",format!("N{} elected leader",self.id+1),format!("{} formed a majority in term {}. The leader appends a no-op to establish a commit in its term.",voters.join(", "),term));
                    self.broadcast(now, out);
                }
            }
            Rpc::AppendEntries {
                term,
                prev,
                prev_term,
                entries,
                commit,
            } => {
                if term == self.term {
                    self.follow(now, term, out);
                }
                let success =
                    term == self.term && prev <= self.log.len() && self.term_at(prev) == prev_term;
                let index = prev + entries.len();
                if success {
                    for (i, e) in (prev..).zip(entries) {
                        if i < self.log.len() && self.log[i].term != e.term {
                            assert!(i >= self.commit);
                            self.log.truncate(i);
                            out.note("term",format!("N{} repaired its log",self.id+1),format!("The leader supplied a conflicting term at index {}. Only the uncommitted suffix was discarded.",i+1));
                        }
                        if i == self.log.len() {
                            self.log.push(e);
                        }
                    }
                    // A delayed short heartbeat cannot commit an unmatched local suffix.
                    self.apply(commit.min(index), out);
                }
                self.send(
                    out,
                    from,
                    Rpc::Ack {
                        term: self.term,
                        index: if success { index } else { prev },
                        success,
                    },
                );
            }
            Rpc::Ack {
                term,
                index,
                success,
            } if term == self.term && self.role == Role::Leader => {
                if success {
                    self.matched[from] = self.matched[from].max(index);
                    self.next[from] = self.matched[from] + 1;
                    let mut replicated = self.matched;
                    replicated.sort_unstable();
                    let quorum = replicated[N - MAJORITY];
                    if quorum > self.commit && self.term_at(quorum) == self.term {
                        self.apply(quorum, out);
                        self.broadcast(now, out);
                    }
                } else if index + 1 == self.next[from] && index > self.matched[from] {
                    self.next[from] -= 1;
                    self.append(from, out);
                }
            }
            Rpc::Ping => {
                out.note("commit",format!("N{} received from N{}",self.id+1,from+1),format!("Merged the sender’s vector component by component, then incremented the receiver’s own slot. Lamport time is now {}.",self.lamport));
            }
            Rpc::Rumor { version } if version > self.version => {
                self.version = version;
                out.note(
                    "commit",
                    format!("N{} learned v{version}", self.id + 1),
                    format!(
                        "N{} forwarded a newer version. Older rumors and duplicates are ignored.",
                        from + 1
                    ),
                );
            }
            Rpc::Prepare { tx, reject } if tx >= self.tx.id => {
                if tx > self.tx.id {
                    let yes = reject != Some(self.id);
                    self.tx = Transaction {
                        id: tx,
                        phase: if yes {
                            Phase::Prepared
                        } else {
                            Phase::Rejected
                        },
                        ..Default::default()
                    };
                    out.note(
                        if yes { "write" } else { "fault" },
                        format!("N{} voted {}", self.id + 1, if yes { "yes" } else { "no" }),
                        "A yes vote reserves resources until the coordinator announces a decision.",
                    );
                }
                if matches!(self.tx.phase, Phase::Prepared | Phase::Rejected) {
                    self.send(
                        out,
                        0,
                        Rpc::Ballot {
                            tx,
                            yes: self.tx.phase == Phase::Prepared,
                        },
                    );
                }
            }
            Rpc::Ballot { tx, yes }
                if self.id == 0 && tx == self.tx.id && self.tx.phase == Phase::Voting =>
            {
                self.tx.yes[from] = yes;
                if !yes || self.tx.yes.iter().all(|v| *v) {
                    self.tx.phase = if yes {
                        Phase::Committed
                    } else {
                        Phase::Aborted
                    };
                    out.note(if yes{"commit"}else{"fault"},format!("Transaction {tx} {:?}",self.tx.phase),if yes{"All four participants voted yes. N1 records the commit before broadcasting it."}else{"One no vote forces a global abort. Every participant must release its reservation."});
                    self.coordinate(now, out);
                }
            }
            Rpc::Decision { tx, commit } if tx >= self.tx.id => {
                self.tx.id = tx;
                self.tx.phase = if commit {
                    Phase::Committed
                } else {
                    Phase::Aborted
                };
                self.send(out, 0, Rpc::Receipt { tx });
            }
            Rpc::Receipt { tx } if self.id == 0 && self.tx.id == tx => self.tx.seen[from] = true,
            _ => {}
        }
    }

    fn coordinate(&mut self, now: Tick, out: &mut Effects) {
        self.deadline = now + HEARTBEAT * 2;
        let tx = self.tx.id;
        for to in self.peers() {
            if self.tx.phase == Phase::Voting {
                if !self.tx.yes[to] {
                    self.send(
                        out,
                        to,
                        Rpc::Prepare {
                            tx,
                            reject: self.tx.reject,
                        },
                    );
                }
            } else if !self.tx.seen[to] {
                self.send(
                    out,
                    to,
                    Rpc::Decision {
                        tx,
                        commit: self.tx.phase == Phase::Committed,
                    },
                );
            }
        }
    }

    pub fn handle(&mut self, mode: Mode, now: Tick, input: Input) -> Effects {
        let mut out = Effects::default();
        match input {
            Input::Restart => {
                self.up = true;
                self.follow(now, self.term, &mut out);
            }
            Input::Tick if now >= self.deadline => match mode {
                Mode::Raft if self.role == Role::Leader => self.broadcast(now, &mut out),
                Mode::Raft => self.campaign(now, &mut out),
                Mode::Gossip if self.version > 0 => {
                    self.deadline = now + HEARTBEAT;
                    let to = (self.id + 1 + random(&mut self.random) as usize % (N - 1)) % N;
                    self.send(
                        &mut out,
                        to,
                        Rpc::Rumor {
                            version: self.version,
                        },
                    );
                }
                Mode::Atomic if self.id == 0 && self.tx.id > 0 => self.coordinate(now, &mut out),
                _ => {}
            },
            Input::Receive(m) => self.receive(now, m, &mut out),
            Input::Write(key, value) if self.role == Role::Leader && !key.is_empty() => {
                self.count();
                self.log.push(Entry {
                    term: self.term,
                    key: key.clone(),
                    value: value.clone(),
                });
                self.matched[self.id] = self.log.len();
                out.note("write",format!("N{} appended {key} = {value}",self.id+1),"The entry exists locally. It cannot change the store until a majority replicates it.");
                self.broadcast(now, &mut out);
            }
            Input::Internal => {
                self.count();
                out.note("write",format!("N{} local event",self.id+1),"Only the local clock advances. Other nodes cannot observe this event until a message arrives.");
            }
            Input::Send(to) => {
                self.send(&mut out, to, Rpc::Ping);
                out.note(
                    "write",
                    format!("N{} sent to N{}", self.id + 1, to + 1),
                    "The sender increments both clocks and includes them with this message.",
                );
            }
            Input::Spread => {
                self.version += 1;
                self.deadline = now;
                out.note("leader",format!("N{} published v{}",self.id+1,self.version),"Infected nodes push their latest rumor to one randomly selected peer each round.");
            }
            Input::Begin(reject)
                if self.id == 0 && (self.tx.id == 0 || self.tx.seen.iter().all(|v| *v)) =>
            {
                self.tx = Transaction {
                    id: self.tx.id + 1,
                    phase: Phase::Voting,
                    reject,
                    ..Default::default()
                };
                self.tx.yes[0] = true;
                self.tx.seen[0] = true;
                out.note("write",format!("Preparing transaction {}",self.tx.id),"N1 asks four participants to reserve resources. Missing replies keep the vote open.");
                self.coordinate(now, &mut out);
            }
            _ => {}
        }
        out
    }
}
