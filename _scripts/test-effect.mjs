import { spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveCompiler } from './check-api-style.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const compiler = resolveCompiler(root);
if (!compiler) {
    console.error('error: tsuzuri compiler binary not found');
    process.exit(1);
}

const temp = mkdtempSync(join(tmpdir(), 'akari-effect-'));
const source = join(temp, 'Effect.tz');
const native = join(temp, 'native');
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

const macosWindowTest = `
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

const windowsWindowTest = `
private const EFFECT_TIMEOUT_TIMER_ID: i64u = 0x7fff0002

private def effect_smoke_win :: unit -> bool = \\() ->
    Win32.enable_dpi ()
    let opts = Akari.window "akari Effect smoke" 160.0 100.0
    match open_hwnd opts Win32.WS_POPUP with
    | Maybe.None -> false
    | Maybe.Some (hwnd, vp, scale, style) ->
        let sched = Win32.scheduler hwnd
        let notified = Arc.new (Atomic.create 0)
        let flag = Arc.share notified
        let notify = Owned.function (\\() ->
            Atomic.store (Arc.get flag) 1
            let _ = Win32.post_msg hwnd Win32.WM_POST 0 0
            ())
        let sink = Effect.sink_notify notify (Win32.platform sched)
        let pump_sink = Effect.share sink
        let result = Arc.new (Atomic.create 0)
        let result_driver = Arc.share result
        let driver = Owned.function (\\cmd ->
            match cmd with
            | SessionDriver.Command.BuildScroll (clear, v, _, _, _) ->
                let scene = Primitive.SceneBatch { viewport: v, clear_color: clear, quads: [], texts: [], quad_front: 0, text_front: 0, layers: [], shadows: [], underlines: [], paths: [], images: [], animation: false }
                SessionDriver.Response.ScrollScene (scene, Scroll.empty())
            | SessionDriver.Command.SyncFocus (_, fid, ime) -> SessionDriver.Response.FocusState (fid, ime)
            | SessionDriver.Command.SyncScroll (_, fid, ime, _) -> SessionDriver.Response.FocusState (fid, ime)
            | _ -> SessionDriver.Response.CommitResult false)
        let pump = Owned.function (\\() ->
            let messages = Effect.drain pump_sink
            for msg in messages do
                let _ = Atomic.fetch_add (Arc.get result_driver) msg
            messages.length)
        let driver_anchor = Anchor.create (DriverBox { driver: driver, pump: Vec.of_array [pump] })
        let driver_tok = Anchor.token driver_anchor
        match attach_host hwnd vp scale opts.background style opts.min_size driver_tok sched false with
        | Maybe.None ->
            Effect.close sink
            let _ = Anchor.token driver_anchor
            false
        | Maybe.Some host_anchor ->
            let tok = Anchor.token host_anchor
            let drew0 = redraw_host tok
            let child = Effect.spawn (Owned.function (\\_ -> 1)) sink
            Effect.after 10 10 sink
            Win32.set_timer hwnd EFFECT_TIMEOUT_TIMER_ID 5000
            let mut msg = Win32.empty_msg()
            let mut timed_out = false
            let mut waited = 0
            while waited < 200 && not timed_out && Atomic.load (Arc.get result) != 11 do
                while Win32.peek_msg msg do
                    if msg.message == Win32.WM_TIMER && msg.w_param == EFFECT_TIMEOUT_TIMER_ID then
                        timed_out = true
                    else
                        Win32.translate_msg msg
                        Win32.dispatch_msg msg
                waited += 1
                if not timed_out && Atomic.load (Arc.get result) != 11 && Win32.get_msg msg > 0 then
                    if msg.message == Win32.WM_TIMER && msg.w_param == EFFECT_TIMEOUT_TIMER_ID then
                        timed_out = true
                    else
                        Win32.translate_msg msg
                        Win32.dispatch_msg msg
                else
                    ()
            Win32.kill_timer hwnd EFFECT_TIMEOUT_TIMER_ID
            let frames =
                match tok |> Anchor.read (\\(host: ref HostState) -> host.frames_drawn) with
                | Result.Ok n -> n
                | Result.Error _ -> 0
            let total = Atomic.load (Arc.get result)
            let saw_notify = Atomic.load (Arc.get notified) == 1
            Owned.drop child
            Effect.close sink
            teardown_host hwnd tok
            let _ = Anchor.token driver_anchor
            assert drew0
            assert (not timed_out)
            assert (total == 11)
            assert (frames >= 2)
            assert saw_notify
            assert (Effect.generation sink == 1)
            true

test "Effect windows spawn redraws and closes the window" =
    assert (effect_smoke_win ())
`;

try {
    copyFileSync(resolve(root, 'Runtime/Effect.tz'), source);
    appendFileSync(source, tests);
    for (const opt of ['-O0', '-O3']) {
        const result = spawnSync(compiler, ['test', source, '--filter', 'Effect spawn', opt], { stdio: 'inherit' });
        if (result.error) throw result.error;
        if (result.status !== 0) process.exitCode = result.status ?? 1;
    }
    if (process.platform === 'darwin' || process.platform === 'win32') {
        mkdirSync(native);
        for (const file of ['Tsuzuri.toml', 'Akari.tz']) copyFileSync(resolve(root, file), join(native, file));
        // 単独の一時コピーを tsuzuri test で検証すると、Sim や WindowApp.tz の単体テストが
        // SessionDriver.create を具体化する際に借用診断の誤検出（E1013/E1014）が発生する。
        // それらの単体テストは tsuzuri test .（-O0/-O3）で実行済みのため、一時コピーでは除外する。
        for (const dir of ['Core', 'Layout', 'Scene', 'Runtime', 'MacOS', 'Windows', 'Linux']) {
            cpSync(resolve(root, dir), join(native, dir), { recursive: true });
        }
        const isWin = process.platform === 'win32';
        const sessionFile = join(native, 'Runtime/SessionDriver.tz');
        const sessionBody = readFileSync(sessionFile, 'utf8');
        const sessionCut = sessionBody.indexOf('\ntest "');
        if (sessionCut >= 0) writeFileSync(sessionFile, `${sessionBody.slice(0, sessionCut)}\n`);
        const targetFile = join(native, isWin ? 'Windows/WindowApp.tz' : 'MacOS/WindowApp.tz');
        if (isWin) {
            const body = readFileSync(targetFile, 'utf8');
            const cut = body.indexOf('\ntest "');
            if (cut >= 0) writeFileSync(targetFile, `${body.slice(0, cut)}\n`);
        }
        appendFileSync(targetFile, isWin ? windowsWindowTest : macosWindowTest);
        const filter = isWin ? 'Effect windows spawn' : 'Effect macos';
        const result = spawnSync(compiler, ['test', native, '--filter', filter, '-O0'], { stdio: 'inherit' });
        if (result.error) throw result.error;
        if (result.status !== 0) process.exitCode = result.status ?? 1;
    }
} finally {
    rmSync(temp, { recursive: true, force: true });
}
