"""Behavioral checks that the harness rejects failures rather than claiming PASS."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from hostile_ack import run


HERE = Path(__file__).resolve().parent


class HarnessTests(unittest.TestCase):
    def test_reference_and_unsafe_controls(self):
        with tempfile.TemporaryDirectory() as directory:
            for mode in ('ack-loss', 'crash'):
                with self.subTest(mode=mode):
                    root = Path(directory)
                    good = run([sys.executable, str(HERE / 'reference_adapter.py')], root / f'good-{mode}', mode)
                    self.assertTrue(good['pass'], good)
                    bad = run([sys.executable, str(HERE / 'hostile_ack.py'), '--unsafe-control'], root / f'bad-{mode}', mode)
                    self.assertFalse(bad['pass'])
                    self.assertNotIn('error', bad)
                    self.assertEqual(bad['stages'][1]['writes'], 2)

    def test_false_confirmation_and_malformed_output(self):
        with tempfile.TemporaryDirectory() as directory:
            for index, output in enumerate(('not-json', '{"state":"CONFIRMED","receipt":"invented"}')):
                result = run([sys.executable, '-c', f'print({output!r})'], Path(directory) / str(index), 'ack-loss')
                self.assertFalse(result['pass'])
                self.assertFalse(result['checks']['initial_effect'])
                self.assertFalse(result['checks']['confirmed_replay'])

    def test_timeout_retains_failure_evidence(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / 'timeout'
            result = run([sys.executable, '-c', 'import time; print("started", flush=True); time.sleep(30)'], root, 'ack-loss', timeout=1)
            self.assertFalse(result['pass'])
            self.assertIn('TimeoutExpired', result['error'])
            self.assertIn('started', result['stages'][0]['stdout'])
            self.assertEqual(json.loads((root / 'report.json').read_text()), result)

    def test_missing_command_writes_summary_and_exits_nonzero(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / 'missing'
            process = subprocess.run([sys.executable, str(HERE / 'hostile_ack.py'), '--output-dir', str(root), '--', str(root / 'absent-executable')], capture_output=True, text=True, timeout=30)
            self.assertEqual(process.returncode, 1, process.stderr)
            summary = json.loads((root / 'summary.json').read_text())
            self.assertFalse(summary['pass'])
            self.assertTrue(summary['negative_control_rejected'])
            for result in summary['results']:
                self.assertFalse(result['pass'])
                self.assertIn('FileNotFoundError', result['error'])

    def test_crash_requires_observed_provider_commit(self):
        with tempfile.TemporaryDirectory() as directory:
            result = run([sys.executable, '-c', 'print("no effect")'], Path(directory) / 'no-commit', 'crash', timeout=1)
            self.assertFalse(result['pass'])
            self.assertIn('No initial provider commit', result['error'])
            self.assertEqual(result['stages'][0]['writes'], 0)
            self.assertIn('no effect', result['stages'][0]['stdout'])


if __name__ == '__main__':
    unittest.main()
