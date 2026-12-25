use crate::*;
use serde::Deserialize;
use std::cell::RefCell;

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
enum Request {
    New {
        seed: u32,
        mode: Mode,
        tape: Vec<Timed>,
        head: Tick,
        now: Tick,
    },
    Act {
        action: Action,
    },
    Seek {
        to: Tick,
    },
    Tape,
}

thread_local! {
    static ENGINE:RefCell<Option<Timeline>>=const{RefCell::new(None)};
    static INPUT:RefCell<Vec<u8>>=const{RefCell::new(Vec::new())};
    static OUTPUT:RefCell<Vec<u8>>=const{RefCell::new(Vec::new())};
}

// JS writes exactly len bytes, calls execute, then copies the output before re-entry.
#[no_mangle]
pub extern "C" fn reserve(len: usize) -> *mut u8 {
    INPUT.with_borrow_mut(|v| {
        v.resize(len, 0);
        v.as_mut_ptr()
    })
}
#[no_mangle]
pub extern "C" fn output() -> *const u8 {
    OUTPUT.with_borrow(|v| v.as_ptr())
}
#[no_mangle]
pub extern "C" fn execute() -> usize {
    let Ok(req) = INPUT.with_borrow(|v| serde_json::from_slice::<Request>(v)) else {
        return 0;
    };
    let tape_only = matches!(req, Request::Tape);
    ENGINE.with_borrow_mut(|cell| {
        if let Request::New {
            seed,
            mode,
            tape,
            head,
            now,
        } = req
        {
            if now > head
                || head > 72000
                || tape.len() > 256
                || tape.iter().any(|t| t.at > head)
                || !tape.windows(2).all(|p| p[0].at <= p[1].at)
            {
                return 0;
            }
            let mut tl = Timeline::new(seed, mode, tape, head);
            tl.seek(now);
            *cell = Some(tl);
        } else if let Some(tl) = cell.as_mut() {
            match req {
                Request::Seek { to } => tl.seek(to.min(72000)),
                Request::Act { action } => tl.act(action),
                _ => {}
            }
        }
        let Some(tl) = cell.as_ref() else { return 0 };
        OUTPUT.with_borrow_mut(|v| {
            v.clear();
            if tape_only {
                serde_json::to_writer(&mut *v, &tl.tape).unwrap();
            } else {
                serde_json::to_writer(&mut *v, &tl.world).unwrap();
            }
            v.len()
        })
    })
}
