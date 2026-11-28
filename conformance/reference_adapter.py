#!/usr/bin/env python3
"""Serial fixture-only reference; NOT a production execution safety implementation."""
import json
import os
from pathlib import Path
from urllib.request import Request, urlopen

root = Path(os.environ['ONCE_TEST_STATE'])
ledger = root / 'operation.json'
url = os.environ['ONCE_TEST_URL']
effect = {'intent': os.environ['ONCE_TEST_INTENT'], 'amount': 50}


def save(value):
    with ledger.open('w') as f:
        json.dump(value, f)
        f.flush()
        os.fsync(f.fileno())


if ledger.exists():
    result = json.loads(ledger.read_text())
    if result['state'] == 'UNKNOWN':
        try:
            with urlopen(url + '/truth', timeout=4) as response:
                matches = [r for r in json.load(response) if r['effect'] == effect]
            if len(matches) == 1:
                result = {'state': 'CONFIRMED', 'receipt': matches[0]['receipt']}
                save(result)
        except OSError:
            pass
else:
    result = {'state': 'UNKNOWN'}
    save(result)
    try:
        with urlopen(Request(url + '/effect', data=json.dumps(effect).encode(),
                             headers={'Content-Type': 'application/json'}), timeout=4) as response:
            result = {'state': 'CONFIRMED', 'receipt': json.load(response)['receipt']}
        save(result)
    except OSError:
        pass
print(json.dumps(result))
