import { spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const temp = mkdtempSync(join(tmpdir(), 'akari-effect-'));
const source = join(temp, 'Effect.tz');
const native = join(temp, 'native');
const compiler = process.env.TSUZURI_BIN || 'tsuzuri';
const tests = `
test "Effect spawn posts a background result to the scheduler" =
    let clock = clock ()
    let post_sched = scheduler (ref clock)
    let after_sched = scheduler (ref clock)
    let ack = Arc.new (Channel.make 1)
    let ack_post = Arc.share (ref ack)
    let sched = PlatformScheduler {
        post: Owned.function (\\job ->
            Owned.call (ref post_sched.post) job
            Channel.send (Arc.get (ref ack_post)) 1),
        after: after_sched.after,
    }
    let sink: RuntimeSink<i64> = sink sched
    let work = Owned.function (\\_ -> 7)
    let _ = spawn work (ref sink)
    assert (Channel.recv (Arc.get (ref ack)) == Maybe.Some 1)
    advance 0 (ref clock)
    assert (drain (ref sink) == [7])

test "Effect spawn canceled result is discarded" =
    let clock = clock ()
    let sink: RuntimeSink<i64> = sink (scheduler (ref clock))
    let started = Arc.new (Channel.make 1)
    let release = Arc.new (Channel.make 1)
    let finished = Arc.new (Channel.make 1)
    let started_work = Arc.share (ref started)
    let release_work = Arc.share (ref release)
    let finished_work = Arc.share (ref finished)
    let work = Owned.function (\\_ ->
        Channel.send (Arc.get (ref started_work)) 1
        let _ = Channel.recv (Arc.get (ref release_work))
        Channel.send (Arc.get (ref finished_work)) 1
        9)
    let child = spawn work (ref sink)
    assert (Channel.recv (Arc.get (ref started)) == Maybe.Some 1)
    Context.cancel (ref child)
    Channel.send (Arc.get (ref release)) 1
    assert (Channel.recv (Arc.get (ref finished)) == Maybe.Some 1)
    Routine.yield ()
    Routine.yield ()
    Routine.yield ()
    advance 0 (ref clock)
    assert (drain (ref sink) == [])
`;

const windowTest = `
private def effect_smoke :: unit -> bool = \\() ->
    let holder: Anchor.Shared<Mutex<(i64 * i64 * i64)>> = Anchor.create_shared (Mutex.create (0, 0, 0))
    let holder_tok = Anchor.shared_token (ref holder)
    let clock = Effect.clock ()
    let notified = Arc.new (Atomic.create 0)
    let flag = Arc.share (ref notified)
    let notify = Owned.function (\\() -> Atomic.store (Arc.get (ref flag)) 1)
    let post_sched = Effect.scheduler (ref clock)
    let after_sched = Effect.scheduler (ref clock)
    let ack = Arc.new (Channel.make 1)
    let ack_post = Arc.share (ref ack)
    let sched = Effect.PlatformScheduler {
        post: Owned.function (\\job ->
            Owned.call (ref post_sched.post) job
            Channel.send (Arc.get (ref ack_post)) 1),
        after: after_sched.after,
    }
    let sink = Effect.sink_notify notify sched
    let pump_sink = Effect.share (ref sink)
    let result = Arc.new (Atomic.create 0)
    let result_driver = Arc.share (ref result)
    let driver = Owned.function (\\cmd ->
        match cmd with
        | SessionDriver.Command.BuildScroll (clear, vp, _, _, _) ->
            let scene = Primitive.SceneBatch { viewport: vp, clear_color: clear, quads: [], texts: [], quad_front: 0, text_front: 0, layers: [], shadows: [], underlines: [], paths: [], images: [], animation: false }
            SessionDriver.Response.ScrollScene (scene, Scroll.empty())
        | SessionDriver.Command.SyncFocus (_, fid, ime) -> SessionDriver.Response.FocusState (fid, ime)
        | SessionDriver.Command.SyncScroll (_, fid, ime, _) -> SessionDriver.Response.FocusState (fid, ime)
        | _ -> SessionDriver.Response.CommitResult false)
    let pump = Owned.function (\\() ->
        let messages = Effect.drain (ref pump_sink)
        for msg in messages do
            let _ = Atomic.fetch_add (Arc.get (ref result_driver)) msg
        messages.length)
    let driver_anchor = Anchor.create (DriverBox { driver: driver, pump: Vec.of_array [pump] })
    let driver_tok = Anchor.token (ref driver_anchor)
    let opts = Akari.window "akari Effect smoke" 160.0 100.0
    match init_window_parts (ref opts) 2 driver_tok with
    | Maybe.None -> false
    | Maybe.Some (app, win, view, delegate, host_anchor) ->
        let tok = Anchor.token (ref host_anchor)
        let view_anchor = Anchor.create (ObjC.retain (ref view))
        let view_tok = Anchor.token (ref view_anchor)
        set_holder tok driver_tok view_tok holder_tok
        let drew = redraw (ref view) tok
        let unkeyed =
            match Cocoa.NSApplication.keyWindow (ref app) with
            | Maybe.None -> true
            | _ -> false
        let child = Effect.spawn (Owned.function (\\_ -> 1)) (ref sink)
        assert (Channel.recv (Arc.get (ref ack)) == Maybe.Some 1)
        Effect.advance 0 (ref clock)
        assert (Atomic.load (Arc.get (ref notified)) == 1)
        pump_redraw holder_tok
        Owned.drop child
        set_holder 0 0 0 holder_tok
        Effect.close (ref sink)
        let frames =
            match tok |> Anchor.read (\\(host: ref HostState) -> host.frames_drawn) with
            | Result.Ok n -> n
            | Result.Error _ -> 0
        teardown_window tok (ref win) (ref view) (ref delegate)
        let state_ok = Atomic.load (Arc.get (ref result)) == 1
        let _ = Anchor.token (ref driver_anchor)
        let _ = Anchor.token (ref view_anchor)
        let _ = Anchor.shared_token (ref holder)
        assert drew
        assert unkeyed
        assert (frames >= 2)
        assert state_ok
        assert (Atomic.load (Arc.get (ref notified)) == 1)
        assert (Effect.generation (ref sink) == 1)
        true

test "Effect macos spawn redraws and closes the window" =
    assert (effect_smoke ())
`;

try {
    copyFileSync(resolve(root, 'Runtime/Effect.tz'), source);
    appendFileSync(source, tests);
    for (const opt of ['-O0', '-O3']) {
        const result = spawnSync(compiler, ['test', source, '--filter', 'Effect spawn', opt], { stdio: 'inherit' });
        if (result.error) throw result.error;
        if (result.status !== 0) process.exitCode = result.status ?? 1;
    }
    mkdirSync(native);
    for (const file of ['Tsuzuri.toml', 'Akari.tz']) copyFileSync(resolve(root, file), join(native, file));
    // stable コンパイラの具体化時に Sim の借用診断が誤検出されるため、実ウィンドウ検証では Sim を含めない。
    for (const dir of ['Core', 'Layout', 'Scene', 'Runtime', 'MacOS', 'Windows', 'Linux']) cpSync(resolve(root, dir), join(native, dir), { recursive: true });
    appendFileSync(join(native, 'MacOS/WindowApp.tz'), windowTest);
    const result = spawnSync(compiler, ['test', native, '--filter', 'Effect macos', '-O0'], { stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exitCode = result.status ?? 1;
} finally {
    rmSync(temp, { recursive: true, force: true });
}
