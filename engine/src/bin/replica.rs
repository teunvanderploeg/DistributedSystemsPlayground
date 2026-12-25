//! A line-framed supervisor and five stateful workers. Only the worker executes Node::handle.
use quorum::*;
use std::io::{self, BufRead, BufReader, Write};
use std::process::{Child, ChildStdout, Command, Stdio};

fn worker() {
    let mut lines = io::stdin().lock().lines();
    let mut node: Node = serde_json::from_str(&lines.next().unwrap().unwrap()).unwrap();
    for line in lines.map_while(Result::ok) {
        let (now, input): (Tick, Input) = serde_json::from_str(&line).unwrap();
        let effects = node.handle(Mode::Raft, now, input);
        println!("{}", serde_json::to_string(&(&node, effects)).unwrap());
    }
}

struct Worker {
    child: Child,
    output: BufReader<ChildStdout>,
}
impl Worker {
    fn new(snapshot: &Node) -> Self {
        let mut child = Command::new(std::env::current_exe().unwrap())
            .arg("worker")
            .arg(snapshot.id.to_string())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        writeln!(
            child.stdin.as_mut().unwrap(),
            "{}",
            serde_json::to_string(snapshot).unwrap()
        )
        .unwrap();
        let output = BufReader::new(child.stdout.take().unwrap());
        Self { child, output }
    }
}
impl Drop for Worker {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}
struct Pool([Option<Worker>; N]);
impl Host for Pool {
    fn stop(&mut self, id: Id) {
        self.0[id] = None;
    }
    fn transition(&mut self, node: &mut Node, _: Mode, now: Tick, input: Input) -> Effects {
        let worker = self.0[node.id].get_or_insert_with(|| Worker::new(node));
        writeln!(
            worker.child.stdin.as_mut().unwrap(),
            "{}",
            serde_json::to_string(&(now, input)).unwrap()
        )
        .unwrap();
        let mut line = String::new();
        worker.output.read_line(&mut line).unwrap();
        let (snapshot, effects) = serde_json::from_str(&line).expect("worker stopped unexpectedly");
        *node = snapshot;
        effects
    }
}
fn main() {
    if std::env::args().nth(1).as_deref() == Some("worker") {
        return worker();
    }
    let mut world = World::new(2, Mode::Raft);
    let mut pool = Pool(std::array::from_fn(|i| Some(Worker::new(&world.nodes[i]))));
    for line in io::stdin().lock().lines().map_while(Result::ok) {
        if line == "tick" {
            world.tick(&mut pool);
        } else if let Ok(action) = serde_json::from_str::<Action>(&line) {
            world.act(&mut pool, action);
        }
        let pids: Vec<_> = pool
            .0
            .iter()
            .map(|w| w.as_ref().map(|worker| worker.child.id()))
            .collect();
        println!("{}", serde_json::json!({"state":world,"pids":pids}));
    }
}
