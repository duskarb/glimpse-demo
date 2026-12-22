"""웹판 데이터 만들기: 실제 작품 코드의 글꼴(PairedFont)과 실행 기록에서 public/data.json, public/opening.json을 뽑는다.

    ../code/.venv/bin/python tools/build_data.py        # glimpse/web에서 실행

- 글자 획은 플로터가 쓰는 것과 같은 중심선·필순이다. 단위 0.01mm, 원점은 기준선 왼쪽, y는 아래쪽.
- 대화는 data/runs의 기록 그대로다. 앞에 붙은 화자 표기(A:, B:)만 지운다.
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[2]).resolve()
OUT = Path(__file__).resolve().parent.parent / 'public'
sys.path.insert(0, str(ROOT / 'code'))
sys.path.insert(0, str(ROOT))
import Glimpse  # noqa: E402
from handwriting import PairedFont  # noqa: E402

FONT_SIZE = 7.0          # data/admin-configs/settings.json과 같은 글씨 크기(mm)
RUNS = [                 # (기록 파일, 언어, 첫 문장을 바꿔 보일 때의 문장)
    ('glimpse-admin-20261117-172420-035378', 'en', 'Whose is a text written in human words when there is no one to read it?'),
    ('glimpse-run-20261017-121214', 'en', None),
    ('glimpse-run-20261021-163448', 'en', None),
    ('glimpse-run-20261017-121348', 'en', None),
    ('glimpse-run-20261021-163613', 'en', None),
    ('glimpse-axidraw-20261117-133945-006077', 'en', 'Whose is a text written in human words when there is no one to read it?'),
    ('glimpse-run-20261021-163531', 'en', None),
    ('glimpse-run-20261017-121311', 'en', None),
    ('dryrun-20261203/glimpse-axidraw-20261203-205551-403419', 'ko', None),
    ('dryrun-20261203/glimpse-axidraw-20261203-205551-342387', 'ko', None),
    ('glimpse-admin-20261118-164450-093615', 'ko', None),
    ('glimpse-admin-20261130-173007-606759', 'ko', None),
    ('glimpse-admin-20261118-175627-671564', 'ko', None),
    ('glimpse-admin-20261208-181930-967217', 'ko', None),
]


def q(v):
    return round(v * 100)


def pack(font, chars):
    out = {}
    for c in chars:
        paths = font.character_paths(c, 0.0, 0.0)
        out[c] = [q(font._advance(c, None)), *[[n for x, y in s for n in (q(x), q(y))] for s in paths]]
    return out


_opening = None


def opening_part(chars):
    global _opening
    if _opening is None:
        _opening = PairedFont(*Glimpse.OPENING_FONT, em=FONT_SIZE * Glimpse.OPENING_SIZE_RATIO)
    return pack(_opening, [c for c in chars if ord(c) in _opening.characters])


_speakers = {}


def speaker_part(job):
    who, chars = job
    if who not in _speakers:
        _speakers[who] = PairedFont(*Glimpse.SPEAKER_FONTS[who], em=FONT_SIZE)
    return pack(_speakers[who], [c for c in chars if ord(c) in _speakers[who].characters])


def meta(font):
    return dict(hangulSpace=q(font.hangul_space), latinSpace=q(font.latin_space))


def main():
    fonts = {k: PairedFont(*pair, em=FONT_SIZE) for k, pair in Glimpse.SPEAKER_FONTS.items()}
    chars, sessions = {'A': set(), 'B': set()}, []
    for name, lang, shown in RUNS:
        files = [p for p in (ROOT / 'data' / 'runs' / f'{name}.json', ROOT / f'{name}.json') if p.exists()]
        log = json.loads(files[0].read_text(encoding='utf-8'))
        turns = []
        for t in log['turns']:
            font, reply = fonts[t['speaker']], Glimpse.strip_speaker(t['reply'].strip())
            if ord('–') not in font.characters:      # B 글꼴에는 줄표가 없다: 빠져서 두 말이 붙지 않게 하이픈으로
                reply = reply.replace('–', '-')
            text, missing = font.clean(reply)
            if missing:
                print(name, t['speaker'], '글꼴에 없어 뺀 글자:', missing)
            chars[t['speaker']] |= set(text) - {' '}
            turns.append([t['speaker'], text, round(t.get('generation_seconds') or 3, 1)])
        d = ''.join(c for c in name.split('/')[-1] if c.isdigit())[:8]
        models = [log['models'][k].split(':', 1)[1] if log['models'][k].startswith('openrouter:') else log['models'][k] for k in 'AB']
        sessions.append(dict(lang=lang, opening=shown or log['opening'], date=f'{d[:4]}-{d[4:6]}-{d[6:]}',
                             models=models, turns=turns))
    data = dict(fontSize=FONT_SIZE, sessions=sessions,
                fonts={k: dict(meta(f), glyphs=pack(f, sorted(chars[k]))) for k, f in fonts.items()})
    dump(OUT / 'data.json', data)

    wanted = [chr(c) for r in ((33, 127), (0xa1, 0x180), (0x2010, 0x2027), (0x3001, 0x3002), (0x300c, 0x3010),
                               (0x3041, 0x30ff), (0x3131, 0x3164), (0xac00, 0xd7a4)) for c in range(*r)]
    with ProcessPoolExecutor() as pool:
        parts = pool.map(opening_part, [wanted[i:i + 200] for i in range(0, len(wanted), 200)])
        glyphs = {k: v for p in parts for k, v in p.items()}
        # 실시간 답변에는 어떤 글자든 나올 수 있어 화자 글꼴도 통째로 뽑는다(실시간일 때만 불러온다)
        for who in fonts:
            parts = pool.map(speaker_part, [(who, wanted[i:i + 200]) for i in range(0, len(wanted), 200)])
            every = {k: v for p in parts for k, v in p.items()}
            dump(OUT / f'font-{who}.json', dict(meta(fonts[who]), glyphs=every))
            print(who, len(every), '글자')
    base = PairedFont(*Glimpse.OPENING_FONT, em=FONT_SIZE * Glimpse.OPENING_SIZE_RATIO)
    dump(OUT / 'opening.json', dict(meta(base), glyphs=glyphs))
    print(sum(len(s['turns']) for s in sessions), '문장', len(glyphs), '첫 문장용 글자')


def dump(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')


if __name__ == '__main__':
    main()
