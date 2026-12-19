//! Streaming LAZ encoder for Orbit. Build with cargo build --target wasm32-unknown-unknown --release.
//! Instantiate once per export. Use init, read the VLR, then encode blocks
//! and copy out their bytes before encoding the next block. Last, patch the
//! 8-byte absolute chunk table offset at the beginning of the point data.
use std::io::{Write, Seek, SeekFrom, Result, Error, ErrorKind};
use std::cell::RefCell;
use laz::{LazVlrBuilder, LasZipCompressor};

#[derive(Default)]
struct Sink {
    pos: u64, start: u64, end: u64,
    table: [u8; 8],
    bytes: Vec<u8>,
}
impl Write for Sink {
    fn write(&mut self, data: &[u8]) -> Result<usize> {
        let next = self.pos + data.len() as u64;
        if self.pos >= self.start && next <= self.start+8 {
            let i = (self.pos-self.start) as usize;
            self.table[i..i+data.len()].copy_from_slice(data);
        } else if self.pos == self.end {
            self.bytes.extend_from_slice(data);
        } else {
            return Err(Error::from(ErrorKind::InvalidInput));
        }
        self.pos = next;
        self.end = self.end.max(next);
        Ok(data.len())
    }
    fn flush(&mut self) -> Result<()> {Ok(())}
}
impl Seek for Sink {
    fn seek(&mut self, to: SeekFrom) -> Result<u64> {
        self.pos = match to {
            SeekFrom::Start(p) => p,
            SeekFrom::Current(n) => (self.pos as i64 + n) as u64,
            SeekFrom::End(n) => (self.end as i64 + n) as u64,
        };
        Ok(self.pos)
    }
}
struct State {
    input: Vec<u8>,
    vlr: Vec<u8>,
    enc: LasZipCompressor<'static, Sink>,
}
thread_local! {static STATE: RefCell<Option<State>> = const { RefCell::new(None) };}
fn with<T>(f: impl FnOnce(&mut State) -> T) -> T {
    STATE.with(|s| f(s.borrow_mut().as_mut().unwrap()))
}
#[no_mangle]
pub extern "C" fn init(fmt:u8, base:u32) -> usize {
    let v = LazVlrBuilder::default().with_point_format(fmt,0).unwrap().build();
    let mut vlr = vec![];
    v.write_to(&mut vlr).unwrap();
    let start = base as u64 + 54 + vlr.len() as u64;
    let sink = Sink {pos:start, start, end:start, ..Default::default()};
    let input=vec![0;50000*v.items_size() as usize];
    let enc=LasZipCompressor::new(sink,v).unwrap();
    STATE.with(|s| s.replace(Some(State{input,vlr,enc})));
    with(|s|s.vlr.len())
}
#[no_mangle]
pub extern "C" fn vlr() -> *const u8 { with(|s|s.vlr.as_ptr()) }
#[no_mangle]
pub extern "C" fn input() -> *mut u8 { with(|s|s.input.as_mut_ptr()) }
#[no_mangle]
pub extern "C" fn output() -> *const u8 { with(|s|s.enc.get().bytes.as_ptr()) }
#[no_mangle]
pub extern "C" fn table() -> *const u8 { with(|s|s.enc.get().table.as_ptr()) }
#[no_mangle]
pub extern "C" fn encode(len:usize, last:bool) -> usize {
    with(|s| {
        s.enc.get_mut().bytes.clear();
        if len>0 { s.enc.compress_many(&s.input[..len]).unwrap(); }
        if last { s.enc.done().unwrap(); }
        s.enc.get().bytes.len()
    })
}
