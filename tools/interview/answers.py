# Parses the structured answers in answers/*.txt (see answers/README.md).
import os, re, hashlib
HERE = os.path.dirname(os.path.abspath(__file__))
KEYS = {'Q', 'TIP', 'S', 'P', 'T', 'M'}

def _blank():
    return {'Q': None, 'TIP': None, 'S': None, 'P': [], 'T': [], 'M': None}

def parse():
    """Returns (structured, new, drop): structured[id] = {'en': {...}, 'ar': {...}}."""
    structured, new, drop = {}, [], set()
    files = sorted(f for f in os.listdir(os.path.join(HERE, 'answers')) if f.endswith('.txt'))
    for fn in files:
        cur = None; lang = 'en'; dg = None
        for ln, raw in enumerate(open(os.path.join(HERE, 'answers', fn), encoding='utf-8'), 1):
            line = raw.rstrip('\n')
            where = f'{fn}:{ln}'
            if dg is not None:
                if line.strip() == '>>': cur['dg'] = '\n'.join(dg); dg = None
                else: dg.append(line)
                continue
            if not line.strip() or line.startswith('#'): continue
            if line.startswith('@@ '):
                h = line[3:].split()
                lang = 'en'
                if h[0] == 'drop':
                    drop.add(h[1]); cur = None; continue
                if h[0] == 'new':
                    assert len(h) == 4, where
                    cur = {'new': True, 'topic': h[1], 'level': h[2], 'link': None if h[3] == '-' else h[3].replace('_', ' '), 'en': _blank(), 'ar': _blank(), 'where': where}
                    new.append(cur); continue
                assert h[0] not in structured, f'duplicate {h[0]} {where}'
                cur = {'id': h[0], 'en': _blank(), 'ar': _blank(), 'where': where}
                structured[h[0]] = cur; continue
            if line.strip() == '-- ar': lang = 'ar'; continue
            if line.strip() == 'DG<<': dg = []; continue
            m = re.match(r'([A-Z]+):(?: (.*))?$', line)
            assert m and m.group(1) in KEYS and cur is not None, f'bad line {where}: {line[:60]}'
            k, v = m.group(1), (m.group(2) or '').strip()
            L = cur[lang]
            if k == 'P':
                a, sep, b = v.partition(' :: ')
                assert sep and a and b, f'P needs "label :: text" {where}'
                L['P'].append([a.strip(), b.strip()])
            elif k == 'T':
                L['T'].append([''] + [c.strip() for c in v[3:].split(' :: ')] if v.startswith(':: ') else [c.strip() for c in v.split(' :: ')])
            else:
                assert L[k] is None, f'{k} twice {where}'
                L[k] = v
    # validation
    for e in list(structured.values()) + new:
        en, ar, w = e['en'], e['ar'], e['where']
        for L, nm in ((en, 'en'), (ar, 'ar')):
            assert L['S'] and L['M'], f'{w} {nm}: S and M are required'
            assert L['P'] or L['T'], f'{w} {nm}: needs points or a table'
            if L['T']:
                n = len(L['T'][0]); assert n >= 2 and all(len(r) == n for r in L['T']), f'{w} {nm}: table rows differ'
        assert len(en['P']) == len(ar['P']), f'{w}: points differ en {len(en["P"])} ar {len(ar["P"])}'
        assert len(en['T']) == len(ar['T']) and (not en['T'] or len(en['T'][0]) == len(ar['T'][0])), f'{w}: tables differ'
        if e.get('new'):
            for L in (en, ar): assert L['Q'] and L['TIP'], f'{w}: new question needs Q and TIP'
            e['id'] = hashlib.sha1(en['Q'].encode()).hexdigest()[:8]
    return structured, new, drop

def pack(L):
    o = {'s': L['S'], 'p': L['P'], 'm': L['M']}
    if L['T']: o['t'] = L['T']
    return o
