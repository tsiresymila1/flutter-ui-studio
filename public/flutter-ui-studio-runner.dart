// Flutter UI Studio runner: lets the online studio build and hot-restart your project with the Flutter SDK on this computer.
//
//   dart flutter-ui-studio-runner.dart
//
// It listens on 127.0.0.1 only and asks for the pairing code it prints. Needs nothing but the Dart that comes with Flutter.
// Environment: RUNNER_PORT (default 4455), RUNNER_TOKEN (fixed pairing code), FLUTTER_BIN (path of the flutter executable).
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

const int maxBody = 45 * 1024 * 1024;
const int maxFiles = 400;
const int logLines = 200;

final String flutterBin = (Platform.environment['FLUTTER_BIN'] ?? '').trim().isEmpty ? 'flutter' : Platform.environment['FLUTTER_BIN']!.trim();
final bool windows = Platform.isWindows;

String status = 'idle';
String? url;
String? error;
String? flutterVersion;
final List<String> log = [];
Process? proc;
String? currentDir;
String pubspecHash = '';
Future<void> queue = Future.value();

void push(String line) {
  final clean = line.replaceAll(RegExp(r'\x1B\[[0-9;]*[A-Za-z]'), '').trimRight();
  if (clean.isEmpty) return;
  log.add(clean);
  if (log.length > logLines) log.removeRange(0, log.length - logLines);
}

Map<String, Object?> stateJson() => {'status': status, 'url': url, 'log': List<String>.from(log), 'error': error, 'flutter': flutterVersion};

/// A safe relative path below the project folder, or null.
String? safeRelative(String p) {
  final normal = Uri(path: p.replaceAll('\\', '/')).normalizePath().path;
  if (normal.isEmpty || normal.startsWith('/') || normal.startsWith('..') || normal.contains('\u0000')) return null;
  if (normal != 'pubspec.yaml' && !normal.startsWith('lib/') && !normal.startsWith('assets/') && !normal.startsWith('test/')) return null;
  return normal;
}

Future<Process> spawn(List<String> args, String dir) => Process.start(flutterBin, args, workingDirectory: dir, runInShell: windows);

void pipeLines(Process p, void Function(String) onLine) {
  for (final stream in [p.stdout, p.stderr]) {
    stream.transform(utf8.decoder).transform(const LineSplitter()).listen(onLine, onError: (_) {});
  }
}

Future<int> exec(List<String> args, String dir) async {
  try {
    final p = await spawn(args, dir);
    pipeLines(p, push);
    return await p.exitCode.timeout(const Duration(minutes: 5), onTimeout: () {
      p.kill();
      return -1;
    });
  } catch (e) {
    push('Cannot run flutter: $e');
    return -1;
  }
}

Future<String?> detectFlutter() async {
  try {
    final r = await Process.run(flutterBin, ['--version'], runInShell: windows);
    if (r.exitCode != 0) return flutterVersion = null;
    final first = (r.stdout as String).split('\n').firstWhere((l) => l.startsWith('Flutter'), orElse: () => 'Flutter');
    return flutterVersion = first.trim();
  } catch (_) {
    return flutterVersion = null;
  }
}

Future<void> stopApp() async {
  final p = proc;
  proc = null;
  if (p != null) {
    try {
      p.stdin.writeln('q');
    } catch (_) {}
    Timer(const Duration(milliseconds: 1500), () => p.kill());
  }
  status = 'idle';
  url = null;
}

/// Files whose change a hot *reload* shows (the widgets' `build` methods run again; state and route are kept). Anything else
/// (router, state, `main`, actions) is built once at startup, so it needs a hot *restart*.
bool isReloadSafe(String rel) =>
    RegExp(r'^lib/features/[^/]+/presentation/').hasMatch(rel) ||
    rel.startsWith('lib/shared/widgets/') ||
    rel == 'lib/core/theme/app_theme.dart' ||
    rel == 'lib/core/theme/app_tokens.dart' ||
    rel == 'lib/app.dart';

bool sameBytes(List<int> a, List<int> b) {
  if (a.length != b.length) return false;
  for (var i = 0; i < a.length; i++) {
    if (a[i] != b[i]) return false;
  }
  return true;
}

/// Writes the project; returns the paths whose content changed (new, edited or removed).
Future<List<String>> writeProject(Directory dir, List<dynamic> files) async {
  final wanted = <String>{};
  final changed = <String>[];
  for (final f in files) {
    if (f is! Map) continue;
    final rel = safeRelative('${f['path']}');
    if (rel == null) continue;
    wanted.add(rel);
    final target = File('${dir.path}/$rel');
    await target.parent.create(recursive: true);
    final data = f['base64'] is String ? base64Decode(f['base64'] as String) : utf8.encode('${f['content'] ?? ''}');
    if (!await target.exists() || !sameBytes(await target.readAsBytes(), data)) {
      changed.add(rel);
      await target.writeAsBytes(data);
    }
  }
  // The pubspec lists `assets/images/`: Flutter refuses to start when the folder is missing (an image whose bytes are gone).
  await Directory('${dir.path}/assets/images').create(recursive: true);
  // Files of the previous run that are gone now must go too (a deleted screen would otherwise still compile).
  for (final sub in ['lib', 'assets']) {
    final root = Directory('${dir.path}/$sub');
    if (!await root.exists()) continue;
    await for (final e in root.list(recursive: true)) {
      if (e is! File) continue;
      final rel = e.path.substring(dir.path.length + 1).replaceAll('\\', '/');
      if (!wanted.contains(rel)) {
        await e.delete();
        changed.add(rel);
      }
    }
  }
  return changed;
}

Future<int> freePort() async {
  final s = await ServerSocket.bind(InternetAddress.loopbackIPv4, 0);
  final port = s.port;
  await s.close();
  return port;
}

Future<void> startApp(String dir) async {
  final port = await freePort();
  status = 'starting';
  url = null;
  error = null;
  final p = await spawn(['run', '-d', 'web-server', '--web-hostname', 'localhost', '--web-port', '$port', '--no-pub'], dir);
  proc = p;
  pipeLines(p, (line) {
    push(line);
    if (RegExp(r'is being served at|lib/main\.dart is being served', caseSensitive: false).hasMatch(line) && status != 'ready') {
      url = 'http://localhost:$port';
      status = 'ready';
    }
    if (RegExp(r'Performing hot (restart|reload)\.\.\.\s+\d+ms|Hot restart (was )?performed|Restarted application|Reloaded application|Reloaded \d+ of', caseSensitive: false).hasMatch(line) && status == 'restarting') {
      status = 'ready';
    }
    // The reload was refused (a changed class kind, a new field…): restart instead.
    if (RegExp(r'hot reload (was )?rejected|reload rejected|Try performing a hot restart', caseSensitive: false).hasMatch(line) && identical(proc, p)) {
      push('Hot reload was not possible; restarting the app…');
      p.stdin.writeln('R');
    }
  });
  unawaited(p.exitCode.then((code) {
    if (identical(proc, p)) {
      proc = null;
      if (status != 'idle') {
        status = 'error';
        error ??= 'Flutter stopped (exit $code). See the log.';
      }
    }
  }));
}

String sha(String text) => base64Url.encode(utf8.encode(text)).hashCode.toString() + text.length.toString();

Future<void> runExclusive(List<dynamic> files, String projectKey) async {
  if (files.length > maxFiles) throw 'Too many files';
  final dir = Directory('${Directory.systemTemp.path}/flutter-ui-studio-run/${projectKey.hashCode.toUnsigned(32).toRadixString(16)}');
  final same = currentDir == dir.path;
  if (!same) await stopApp();
  currentDir = dir.path;
  await dir.create(recursive: true);
  final changed = await writeProject(dir, files);
  final pubspec = files.whereType<Map>().firstWhere((f) => f['path'] == 'pubspec.yaml', orElse: () => const {})['content'] as String? ?? '';
  final hash = sha(pubspec);
  if (proc != null && same && hash == pubspecHash) {
    // Same dependencies: reload the widgets when only their `build` code changed (keeps the screen and state), else restart.
    if (changed.isEmpty) return; // identical project: nothing to apply
    status = 'restarting';
    error = null;
    proc!.stdin.writeln(changed.every(isReloadSafe) ? 'r' : 'R');
    return;
  }
  await stopApp();
  log.clear();
  status = 'setting-up';
  url = null;
  error = null;
  final name = (RegExp(r'^name:\s*(\S+)', multiLine: true).firstMatch(pubspec)?.group(1) ?? 'studio_app').replaceAll(RegExp(r'[^a-z0-9_]'), '_');
  if (!await Directory('${dir.path}/web').exists()) {
    final created = await exec(['create', '.', '--platforms=web', '--project-name', name, '--no-pub', '--overwrite'], dir.path);
    await writeProject(dir, files); // `flutter create` rewrites pubspec/lib/main: put ours back on top
    if (created != 0) {
      status = 'error';
      error = created == -1 ? 'Cannot run Flutter. Install it, or set FLUTTER_BIN to the flutter executable.' : 'flutter create failed. See the log.';
      return;
    }
  }
  if (await exec(['pub', 'get'], dir.path) != 0) {
    status = 'error';
    error = 'flutter pub get failed. See the log.';
    return;
  }
  pubspecHash = hash;
  await startApp(dir.path);
}

Future<void> run(List<dynamic> files, String projectKey) {
  queue = queue.then((_) => runExclusive(files, projectKey)).catchError((Object e) {
    status = 'error';
    error = '$e';
  });
  return queue;
}

Map<String, String> cors(HttpRequest req) => {
      'Access-Control-Allow-Origin': req.headers.value('origin') ?? '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      // Chrome asks before a public https page may reach a private (localhost) address.
      'Access-Control-Allow-Private-Network': 'true',
      'Access-Control-Max-Age': '600',
      'Vary': 'Origin',
    };

Future<void> send(HttpRequest req, int code, Object body) async {
  final res = req.response..statusCode = code;
  cors(req).forEach(res.headers.set);
  res.headers.contentType = ContentType.json;
  res.headers.set('Cache-Control', 'no-store');
  res.write(jsonEncode(body));
  await res.close();
}

Future<void> main() async {
  final port = int.tryParse(Platform.environment['RUNNER_PORT'] ?? '') ?? 4455;
  final random = Random.secure();
  String hex(int n) => List.generate(n, (_) => random.nextInt(16).toRadixString(16)).join();
  final token = (Platform.environment['RUNNER_TOKEN'] ?? '').isNotEmpty ? Platform.environment['RUNNER_TOKEN']! : '${hex(4)}-${hex(4)}';

  final server = await HttpServer.bind(InternetAddress.loopbackIPv4, port); // loopback only: nothing else on the network can reach it
  final version = await detectFlutter();
  stdout.writeln('\nFlutter UI Studio runner listening on http://127.0.0.1:$port');
  stdout.writeln(version != null ? 'Using $version' : 'Flutter not found: install it or set FLUTTER_BIN.');
  stdout.writeln('\n  Pairing code:  $token\n\nIn the studio, press Run, then paste this code. Ctrl+C stops the runner.\n');

  Future<void> quit(ProcessSignal _) async {
    await stopApp();
    exit(0);
  }

  ProcessSignal.sigint.watch().listen(quit);
  if (!windows) ProcessSignal.sigterm.watch().listen(quit);

  await for (final req in server) {
    unawaited(() async {
      try {
        if (req.method == 'OPTIONS') {
          req.response.statusCode = 204;
          cors(req).forEach(req.response.headers.set);
          await req.response.close();
          return;
        }
        final path = req.uri.path;
        if (path == '/ping') return await send(req, 200, {'runner': 'flutter-ui-studio', 'version': 1});
        if (path != '/run') return await send(req, 404, {'error': 'Not found'});
        if (req.headers.value('authorization') != 'Bearer $token') {
          return await send(req, 401, {'error': 'Wrong pairing code. Copy the code the runner printed.'});
        }
        if (req.method == 'GET') {
          if (flutterVersion == null) await detectFlutter();
          return await send(req, 200, stateJson());
        }
        if (req.method == 'DELETE') {
          await stopApp();
          return await send(req, 200, stateJson());
        }
        if (req.method == 'POST' && req.uri.queryParameters.containsKey('action')) {
          final kind = req.uri.queryParameters['action'];
          if (kind != 'reload' && kind != 'restart') return await send(req, 400, {'error': 'Unknown action'});
          final p = proc;
          if (p == null || status == 'starting' || status == 'setting-up') return await send(req, 409, {'error': 'The app is not running yet.'});
          status = 'restarting';
          error = null;
          p.stdin.writeln(kind == 'reload' ? 'r' : 'R');
          return await send(req, 200, {'started': true});
        }
        if (req.method == 'POST') {
          if (req.contentLength > maxBody) return await send(req, 413, {'error': 'Project too large'});
          final body = jsonDecode(await utf8.decoder.bind(req).join());
          if (body is! Map || body['projectId'] is! String || body['files'] is! List) return await send(req, 400, {'error': 'Bad request'});
          if (await detectFlutter() == null) {
            return await send(req, 424, {'error': 'Flutter was not found on this machine. Install it (flutter.dev) or set FLUTTER_BIN, then restart the runner.'});
          }
          unawaited(run(body['files'] as List, body['projectId'] as String));
          return await send(req, 200, {'started': true});
        }
        await send(req, 405, {'error': 'Method not allowed'});
      } catch (e) {
        try {
          await send(req, 400, {'error': '$e'});
        } catch (_) {}
      }
    }());
  }
}
