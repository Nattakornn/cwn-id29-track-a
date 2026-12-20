"""Print changed test cases as TSV. Read both original Playwright JSON files."""
from collections import Counter
import csv
import json
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent


def specs(suite):
    yield from suite.get('specs', [])
    for child in suite.get('suites', []):
        yield from specs(child)


def read(path):
    report = json.loads(path.read_text())
    assert not report.get('errors'), report.get('errors')
    cases = {}
    for spec in specs(report):
        tc = spec['title'].split()[0]
        assert tc.startswith('TC-') and tc not in cases, tc
        test, = spec['tests']
        result, = test['results']
        assert test['projectName'] == 'chromium' and test['expectedStatus'] == 'passed', tc
        assert result['retry'] == 0 and result['status'] in ('passed', 'failed', 'timedOut'), tc
        cases[tc] = (spec['title'], spec['tags'], spec['file'], result)
    stats = report['stats']
    assert len(cases) == 65 and stats['flaky'] == stats['skipped'] == 0
    assert sum(v[-1]['status'] == 'passed' for v in cases.values()) == stats['expected']
    assert stats['expected'] + stats['unexpected'] == len(cases)
    print(path.name, path.parent.name, stats, file=sys.stderr)
    return cases


if __name__ == '__main__':
    baseline = read(HERE.parent / 'run' / 'results.json')
    hunt = read(HERE / 'results.json')
    assert baseline.keys() == hunt.keys()
    counts = Counter()
    out = csv.writer(sys.stdout, delimiter='\t', lineterminator='\n')
    out.writerow(['TC', 'group', 'BUG_MODE=0', 'BUG_MODE=1', 'spec', 'first_error_mode_1'])
    for tc, entry in baseline.items():
        assert entry[:-1] == hunt[tc][:-1], tc
        before, after = entry[-1], hunt[tc][-1]
        group, = entry[1]
        pair = before['status'], after['status']
        counts[group, *pair] += 1
        if pair[0] != pair[1]:
            error = re.sub(r'\x1b\[[0-9;]*m', '', after.get('error', {}).get('message', ''))
            out.writerow([tc, group, *pair, entry[2], ' '.join(error.split('Call log:')[0].split())])
    for key, n in sorted(counts.items()):
        print(*key, n, file=sys.stderr)
