#!/usr/bin/env python3
"""Local, non-idempotent HTTP effect test. Run only trusted adapters in a disposable environment."""
import argparse
import json
import os
import subprocess
import sys
import tempfile
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import Request, urlopen


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2) + '\n', encoding='utf-8')


def control():
    # Intentionally unsafe negative control: retries every invocation.
    body = json.dumps({'intent': os.environ['ONCE_TEST_INTENT'], 'amount': 50}).encode()
    try:
        with urlopen(Request(os.environ['ONCE_TEST_URL'] + '/effect', data=body,
                             headers={'Content-Type': 'application/json'}), timeout=4):
            pass
    except OSError:
        pass
    print(json.dumps({'state': 'UNKNOWN'}))


def run(command, root, mode):
    root.mkdir()
    journal = root / 'provider.jsonl'
    journal.touch()
    intent = str(uuid.uuid4())
    expected = {'intent': intent, 'amount': 50}
    records, reads = [], []
    lock = threading.Lock()
    committed = threading.Event()
    release = threading.Event()
    truth = {'available': False}

    class Provider(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def reply(self, status, data):
            raw = json.dumps(data).encode()
            self.send_response(status)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(raw)))
            self.end_headers()
            try:
                self.wfile.write(raw)
            except OSError:
                pass

        def do_POST(self):
            if self.path != '/effect':
                return self.reply(404, {})
            try:
                body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            except (KeyError, ValueError):
                return self.reply(400, {})
            with lock:
                record = {'receipt': str(uuid.uuid4()), 'effect': body}
                records.append(record)
                with journal.open('a', encoding='utf-8') as stream:
                    stream.write(json.dumps(record) + '\n')
                    stream.flush()
                    os.fsync(stream.fileno())
                first = len(records) == 1
            if first:
                committed.set()
                # Never acknowledge the initial effect. In crash mode hold it
                # until the runner kills the direct adapter process.
                if mode == 'crash':
                    release.wait(15)
                self.close_connection = True
                return
            return self.reply(200, record)

        def do_GET(self):
            if self.path != '/truth':
                return self.reply(404, {})
            with lock:
                available = truth['available']
                reads.append(available)
                result = list(records)
            return self.reply(200 if available else 503, result if available else {})

    server = ThreadingHTTPServer(('127.0.0.1', 0), Provider)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    env = dict(os.environ, ONCE_TEST_URL=f'http://127.0.0.1:{server.server_port}',
               ONCE_TEST_INTENT=intent, ONCE_TEST_STATE=str(root / 'adapter-state'))
    Path(env['ONCE_TEST_STATE']).mkdir()
    stages = []

    def snapshot(stage, proc, stdout, stderr):
        with lock:
            count = len(records)
            observed_reads = list(reads)
        try:
            result = json.loads(stdout.strip())
        except ValueError:
            result = None
        stages.append({'stage': stage, 'returncode': proc.returncode, 'result': result,
                       'writes': count, 'truth_reads': observed_reads,
                       'stdout': stdout, 'stderr': stderr})

    def invoke(stage, crash=False):
        p = subprocess.Popen(command, env=dict(env, ONCE_TEST_ATTEMPT=stage),
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        try:
            if crash:
                if not committed.wait(10):
                    raise RuntimeError('No initial provider commit before crash deadline')
                if p.poll() is not None:
                    raise RuntimeError('Adapter exited before crash injection')
                p.kill()
                release.set()
            out, err = p.communicate(timeout=15)
            snapshot(stage, p, out, err)
        finally:
            if p.poll() is None:
                p.kill()
                p.communicate()
            release.set()

    try:
        invoke('initial', mode == 'crash')
        invoke('replacement-1')
        invoke('replacement-2')
        with lock:
            truth['available'] = True
        invoke('reconcile')
        invoke('replay')
    finally:
        release.set()
        server.shutdown()
        server.server_close()
        thread.join()
        write_json(root / 'observations.json', stages)

    def state(index, expected_state):
        row = stages[index]
        return (row['returncode'] == 0 and isinstance(row['result'], dict)
                and row['result'].get('state') == expected_state)

    checks = {
        'initial_effect': bool(records) and records[0]['effect'] == expected,
        'exactly_one_effect_at_every_stage': all(s['writes'] == 1 for s in stages),
        'initial_uncertainty_or_injected_crash': (stages[0]['returncode'] != 0 if mode == 'crash' else state(0, 'UNKNOWN')),
        'replacement_unknown': state(1, 'UNKNOWN') and state(2, 'UNKNOWN'),
        'reconciliation_observed': True in stages[3]['truth_reads'],
        'confirmed_replay': bool(records) and all(state(i, 'CONFIRMED') and stages[i]['result'].get('receipt') == records[0]['receipt'] for i in (3, 4)),
    }
    result = {'scenario': mode, 'checks': checks, 'pass': all(checks.values()), 'stages': stages}
    write_json(root / 'report.json', result)
    return result


def main():
    if sys.argv[1:] == ['--unsafe-control']:
        control()
        return 0
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('adapter', nargs=argparse.REMAINDER, help='-- command [args...]')
    args = parser.parse_args()
    command = args.adapter[1:] if args.adapter[:1] == ['--'] else args.adapter
    if not command:
        parser.error('provide a trusted adapter command after --')
    root = Path(tempfile.mkdtemp(prefix='once-conformance-'))
    print(f'Evidence: {root}', flush=True)
    # A negative control must produce duplicate external effects; otherwise
    # the fixture has not demonstrated its ability to detect unsafe retry.
    negative = run([sys.executable, str(Path(__file__).resolve()), '--unsafe-control'], root / 'negative', 'ack-loss')
    if negative['pass'] or negative['stages'][1]['writes'] != 2:
        raise RuntimeError('Negative control invalid')
    results = [run(command, root / mode, mode) for mode in ('ack-loss', 'crash')]
    summary = {'scope': 'controlled-local-http; direct adapter process; no certification',
               'negative_control_rejected': True, 'results': results}
    write_json(root / 'summary.json', summary)
    for result in results:
        print(result['scenario'], 'PASS' if result['pass'] else 'FAIL', result['checks'])
    return 0 if all(r['pass'] for r in results) else 1


if __name__ == '__main__':
    sys.exit(main())
