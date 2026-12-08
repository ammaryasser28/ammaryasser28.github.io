# Builds data/interview.json from the question banks in this folder.
# Run from the site root: python3 tools/interview/build.py
import json, sys, os, hashlib, collections
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import bank1, bank2, bank3, bank4, bank5
from diagrams import D as DG
import answers as AN
STRUCT, NEW, DROP = AN.parse()
Q = [q for q in bank1.Q if hashlib.sha1(q['q'].encode()).hexdigest()[:8] not in DROP]
FIX = {
 "What is NAT and how does it affect investigations?": "pre-security:IP Addressing & Routing",
 "What is the cloud shared responsibility model?": "intro:Cloud Computing & Cloud-based Cybersecurity",
 "How would you map a phishing-led ransomware attack to MITRE ATT&CK?": "essentials:MITRE ATT&CK Framework",
 "What is a buffer overflow and how is it prevented?": "essentials:Buffer Overflow",
}
m = json.load(open(os.path.join(ROOT, 'data/manifest.json')))
byTitle = {}
for t in m['tracks']:
    for s in t['sections']:
        for n in s['notes']: byTitle[f"{t['slug']}|{n['title']}"] = n['path']
TOPICS = [
 ('net','Networking Fundamentals','أساسيات الشبكات'), ('proto','Protocols & Services','البروتوكولات والخدمات'),
 ('sec','Security Fundamentals','أساسيات الأمن'), ('crypto','Cryptography & PKI','التشفير والـ PKI'),
 ('netsec','Network Security Controls','أدوات حماية الشبكة'), ('attacks','Network Attacks','هجمات الشبكات'),
 ('web','Web Application Security','أمان تطبيقات الويب'), ('win','Windows, AD & Authentication','Windows والـ AD والـ Authentication'),
 ('linux','Linux','Linux'), ('soc','SOC Operations, SIEM & Logs','شغل الـ SOC والـ SIEM والـ Logs'),
 ('fw','Frameworks & Threat Models','الـ Frameworks ونماذج التهديد'), ('vuln','Vulnerability Management & Cloud','إدارة الثغرات والـ Cloud'),
 ('ir','Incident Response & Scenarios','الـ Incident Response والسيناريوهات'), ('beh','Behavioral & HR','الأسئلة السلوكية والـ HR')]
out = []; bad = []; seen = set()
for q in Q:
    spec = FIX.get(q['q'], q['link'])
    slug, title = spec.split(':', 1)
    path = byTitle.get(f'{slug}|{title}')
    if not path: bad.append(spec)
    qid = hashlib.sha1(q['q'].encode()).hexdigest()[:8]
    assert qid not in seen, q['q']; seen.add(qid)
    out.append({'id': qid, 'topic': q['topic'], 'level': q['level'], 'src': q['src'],
                'link': {'t': slug, 'n': path, 'title': title} if path else None,
                'en': {'q': q['q'], 'a': q['a'], 'tip': q['tip']},
                'ar': {'q': q['q_ar'], 'a': q['a_ar'], 'tip': q['tip_ar']}})
    if qid in DG: out[-1]['dg'] = DG[qid]
    if qid in STRUCT:
        st = STRUCT[qid]
        for lg in ('en', 'ar'):
            out[-1][lg]['x'] = AN.pack(st[lg])
            if st[lg]['TIP']: out[-1][lg]['tip'] = st[lg]['TIP']
for e in NEW:
    qid = e['id']; assert qid not in seen, e['en']['Q']; seen.add(qid)
    path = None
    if e['link']:
        slug, title = e['link'].split(':', 1); path = byTitle.get(f'{slug}|{title}')
        if not path: bad.append(e['link'])
    o = {'id': qid, 'topic': e['topic'], 'level': e['level'], 'src': 'market',
         'link': {'t': slug, 'n': path, 'title': title} if path else None,
         'en': {'q': e['en']['Q'], 'a': '', 'tip': e['en']['TIP'], 'x': AN.pack(e['en'])},
         'ar': {'q': e['ar']['Q'], 'a': '', 'tip': e['ar']['TIP'], 'x': AN.pack(e['ar'])}}
    if e.get('dg'): o['dg'] = e['dg']
    elif qid in DG: o['dg'] = DG[qid]
    out.append(o)
missing = [x['id'] for x in out if 'x' not in x['en']]
print('structured', len(out) - len(missing), 'still prose', len(missing))
assert not (set(STRUCT) - seen), set(STRUCT) - seen
print('total', len(out), 'bad links', bad, 'diagrams', sum('dg' in x for x in out))
print('unused diagrams', set(DG) - seen - DROP)
print(collections.Counter(x['topic'] for x in out)); print(collections.Counter(x['level'] for x in out)); print(collections.Counter(x['src'] for x in out))
data = {'updated': '2026-12-06', 'topics': [{'id': a, 'en': b, 'ar': c} for a, b, c in TOPICS], 'questions': out}
assert {x['topic'] for x in out} <= {t[0] for t in TOPICS}
# Three files, so a visitor downloads one language, not both: data/interview.json (topics, and each question
# without its text), data/interview.en.json and data/interview.ar.json (each question's text, by id).
# assets/app.js loads the core and the language on screen, and the other language only for a search.
core = {**data, 'questions': [{k: v for k, v in q.items() if k not in ('en', 'ar')} for q in out]}
json.dump(core, open(os.path.join(ROOT, 'data/interview.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
for lang in ('en', 'ar'):
    json.dump({q['id']: q[lang] for q in out}, open(os.path.join(ROOT, f'data/interview.{lang}.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
for f in ('interview.json', 'interview.en.json', 'interview.ar.json'):
    print(f, os.path.getsize(os.path.join(ROOT, 'data', f)))
