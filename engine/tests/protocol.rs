use quorum::*;
use std::collections::BTreeMap;

fn advance(w: &mut World, ticks: Tick) {
    for _ in 0..ticks {
        w.tick(&mut Memory);
    }
}
fn act(w: &mut World, a: Action) {
    w.act(&mut Memory, a);
}
fn write(w: &mut World, node: usize, value: &str) {
    act(
        w,
        Action::Write {
            node,
            key: "color".into(),
            value: value.into(),
        },
    );
}
fn converge(w: &mut World) {
    act(w, Action::Heal);
    advance(w, 900);
    let l = w.leader().unwrap();
    write(w, l, "final");
    advance(w, 300);
    for n in &w.nodes {
        assert_eq!(n.log, w.nodes[l].log);
        assert_eq!(n.store["color"], "final");
        assert_eq!(n.commit, n.log.len());
    }
}
#[test]
fn minority_cannot_commit_and_conflicting_suffix_is_replaced() {
    let mut w = World::new(2, Mode::Raft);
    advance(&mut w, 240);
    let initial = w.leader().unwrap();
    assert_eq!(initial, 0);
    write(&mut w, initial, "blue");
    advance(&mut w, 80);
    for a in 0..2 {
        for b in 2..5 {
            act(&mut w, Action::Cut { a, b });
        }
    }
    let safe = w.nodes[initial].commit;
    write(&mut w, initial, "red");
    advance(&mut w, 450);
    assert_eq!(w.nodes[initial].commit, safe);
    assert_eq!(w.nodes[1].store["color"], "blue");
    let other = w.leader().unwrap();
    assert!(other >= 2);
    write(&mut w, other, "green");
    advance(&mut w, 100);
    assert_eq!(w.nodes[other].store["color"], "green");
    act(&mut w, Action::Heal);
    advance(&mut w, 300);
    for n in &w.nodes {
        assert_eq!(n.store["color"], "green");
        assert!(!n.log.iter().any(|e| e.value == "red"));
    }
}

#[test]
fn safety_under_randomized_loss_churn_and_reordering() {
    for seed in 1..=64 {
        let mut w = World::new(seed, Mode::Raft);
        let mut rnd = seed;
        let mut leaders = BTreeMap::new();
        let mut prefix: Vec<Entry> = vec![];
        let mut old = [0; N];
        let mut votes = BTreeMap::new();
        for tick in 0..2800 {
            if tick % 101 == 0 {
                let node = (random(&mut rnd) % 5) as usize;
                match random(&mut rnd) % 8 {
                    0 => act(&mut w, Action::Power { node }),
                    1 => act(&mut w, Action::Isolate { node }),
                    2 => act(
                        &mut w,
                        Action::Network {
                            latency: 25 + 25 * (random(&mut rnd) % 39),
                            loss: random(&mut rnd) % 65,
                        },
                    ),
                    3 | 4 => act(&mut w, Action::Heal),
                    _ => {
                        if let Some(l) = w.leader() {
                            write(&mut w, l, &tick.to_string());
                        }
                    }
                }
            }
            w.tick(&mut Memory);
            for n in &w.nodes {
                if n.role == Role::Leader {
                    assert_eq!(*leaders.entry(n.term).or_insert(n.id), n.id);
                }
                if let Some(v) = n.voted {
                    assert_eq!(*votes.entry((n.id, n.term)).or_insert(v), v);
                }
                assert!(old[n.id] <= n.commit && n.commit <= n.log.len());
                old[n.id] = n.commit;
                if n.commit > prefix.len() {
                    prefix.extend_from_slice(&n.log[prefix.len()..n.commit]);
                }
                assert_eq!(
                    &prefix[..n.commit],
                    &n.log[..n.commit],
                    "seed {seed} tick {tick}"
                );
                for peer in &w.nodes[..n.id] {
                    let end = peer.log.len().min(n.log.len());
                    if let Some(i) = (0..end).rfind(|i| peer.log[*i].term == n.log[*i].term) {
                        assert_eq!(peer.log[..=i], n.log[..=i]);
                    }
                }
            }
        }
        converge(&mut w);
    }
}
#[test]
fn replay_snapshots_and_branching() {
    for seed in 1..=32 {
        let mut tl = Timeline::new(seed, Mode::Raft, vec![], 0);
        tl.seek(250);
        tl.act(Action::Isolate { node: 0 });
        tl.seek(400);
        tl.act(Action::Network {
            latency: 250,
            loss: 20,
        });
        tl.seek(710);
        tl.act(Action::Destroy);
        tl.seek(1100);
        let bytes = |t: &Timeline| serde_json::to_vec(&t.world).unwrap();
        let expected = bytes(&tl);
        tl.seek(61);
        tl.seek(1100);
        assert_eq!(bytes(&tl), expected);
        let mut fresh = Timeline::new(seed, Mode::Raft, tl.tape.clone(), tl.head);
        fresh.seek(1100);
        assert_eq!(bytes(&fresh), expected);
        tl.seek(275);
        tl.act(Action::Heal);
        tl.seek(1100);
        assert_ne!(bytes(&tl), expected);
        assert_eq!(tl.tape.len(), 2);
    }
}
#[test]
fn full_crash_keeps_applied_state() {
    let mut w = World::new(2, Mode::Raft);
    advance(&mut w, 250);
    write(&mut w, 0, "blue");
    advance(&mut w, 60);
    act(&mut w, Action::Destroy);
    assert!(w.nodes.iter().all(|n| !n.up));
    advance(&mut w, 600);
    assert!(w.leader().is_some());
    assert!(w.nodes.iter().all(|n| n.up && n.store["color"] == "blue"));
}
#[test]
fn logical_time_and_gossip() {
    let mut w = World::new(9, Mode::Clocks);
    act(&mut w, Action::Local { node: 0 });
    act(&mut w, Action::Local { node: 1 });
    act(&mut w, Action::Send { node: 0, to: 1 });
    advance(&mut w, 20);
    assert_eq!(w.nodes[1].vector, [2, 2, 0, 0, 0]);
    assert_eq!(w.nodes[1].lamport, 3);
    let mut g = World::new(12, Mode::Gossip);
    act(&mut g, Action::Isolate { node: 2 });
    act(&mut g, Action::Spread);
    advance(&mut g, 1000);
    assert_eq!(g.nodes[2].version, 0);
    act(&mut g, Action::Heal);
    advance(&mut g, 1000);
    assert!(g.nodes.iter().all(|n| n.version == 1));
}
#[test]
fn two_phase_commit_blocks_then_recovers_and_honors_no() {
    let mut w = World::new(2, Mode::Atomic);
    act(&mut w, Action::Isolate { node: 4 });
    act(&mut w, Action::Begin { reject: None });
    advance(&mut w, 300);
    assert_eq!(w.nodes[0].tx.phase, Phase::Voting);
    assert_eq!(w.nodes[2].tx.phase, Phase::Prepared);
    act(&mut w, Action::Power { node: 0 });
    advance(&mut w, 80);
    act(&mut w, Action::Heal);
    advance(&mut w, 200);
    assert!(w.nodes.iter().all(|n| n.tx.phase == Phase::Committed));
    act(&mut w, Action::Begin { reject: Some(3) });
    advance(&mut w, 120);
    assert!(w.nodes.iter().all(|n| n.tx.phase == Phase::Aborted));
}
