//! Reproducible CPU workload. Timings exclude compilation, IPC, JSON and rendering.
use quorum::*;
use std::hint::black_box;
use std::time::{Duration, Instant};

fn run() -> (Duration, u32, u32) {
    let mut packets = 0;
    let mut commits = 0;
    let start = Instant::now();
    for seed in 1..=64 {
        let mut w = World::new(seed, Mode::Raft);
        for tick in 1..=4000 {
            if tick == 1000 {
                if let Some(node) = w.leader() {
                    w.act(&mut Memory, Action::Isolate { node });
                }
            }
            if tick == 1800 {
                w.act(&mut Memory, Action::Heal);
            }
            if tick == 2700 {
                w.act(&mut Memory, Action::Destroy);
            }
            if tick % 100 == 0 {
                if let Some(node) = w.leader() {
                    w.act(
                        &mut Memory,
                        Action::Write {
                            node,
                            key: "clock".into(),
                            value: tick.to_string(),
                        },
                    );
                }
            }
            w.tick(&mut Memory);
        }
        packets += w.sent;
        commits += w.nodes.iter().map(|n| n.commit).max().unwrap() as u32;
        black_box(w);
    }
    (start.elapsed(), packets, commits)
}
fn main() {
    let (_, packets, commits) = run();
    let mut sample = Vec::new();
    for _ in 0..11 {
        let (elapsed, sent, count) = run();
        assert_eq!((sent, count), (packets, commits));
        sample.push(elapsed);
    }
    sample.sort();
    println!("64 seeds x 4000 ticks, {packets} packets, sum of final max commit indices {commits}");
    println!(
        "11 trials. min {:?}, median {:?}, max {:?}",
        sample[0], sample[5], sample[10]
    );
    println!("Median {:.0} ticks/s", 256000.0 / sample[5].as_secs_f64());
}
