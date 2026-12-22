# Glimpse 웹 (C&C 2027 Gather.town 전시용)

흰 바닥 위 AxiDraw V3/A3 모형이 A3 종이에 쓴다. 관객이 첫 문장을 쓰면 플로터가 그 문장을 먼저 쓰고, 이어서 기록된 대화를 쓴다. 실시간 AI 호출은 없다.

- 배포할 것: `public/` 폴더 전체(정적 파일). Gather에 넣으려면 https 주소이고 iframe을 막지 않는 곳에 올린다.
- 로컬에서 보기: `python3 -m http.server 8123 -d public` → http://localhost:8123 (코드를 고칠 때는 `npm install && npm run dev`)
- 고친 뒤 빌드: `npm run build`

| 파일 | 내용 |
|---|---|
| `src/writing.js` | 글자 놓기, 종이 배치, 펜 시간. 작품 코드(PairedFont, Canvas)를 옮긴 것 |
| `src/ink.js` | 잉크 선 |
| `src/axidraw.js` | 플로터 3D 모형 |
| `src/log.js` | 오른쪽 대화 로그(펜 획 그대로) |
| `src/main.js` | 장면, 마우스, 시간 막대, 입력 |
| `tools/build_data.py` | 글꼴 획과 대화 기록을 `public/data.json`, `public/opening.json`으로 뽑기 |

UI 글자는 모두 ABC Areal(Dinamo) 14px 한 크기다(`public/style.css`의 body). 종이와 로그의 대화만 펜 획으로 쓴다.
서체 파일 `public/fonts/ABCAreal-Regular.woff2`는 유료라 `.gitignore`로 Git에서 뺐다. 파일이 없으면 Arial로 보인다. 웹 라이선스는 도메인 하나에만 쓸 수 있고 공개 저장소에는 둘 수 없다(Dinamo EULA 2.55, 8.5와 9항).

## 대화 바꾸기

`tools/build_data.py`의 `RUNS`에 `data/runs` 기록 이름을 넣고 빼고, `../code/.venv/bin/python tools/build_data.py`를 실행한다. 첫 화면에 보이는 문장은 `src/main.js`의 `SUGGESTED`(순서 번호).

## 작품 코드와 다른 점

- 대답은 처음부터 이미 쓴 글과 상관없이 무작위 자리에 쓴다(작품 코드는 2026-12-08부터 빈자리를 먼저 찾는다).
- 한 대화가 끝나면 다른 기록이 같은 종이에 이어진다.
- 11월 17일 영어 대화 두 개의 첫 문장은 원래 한국어였고, 영어로 옮겨 보인다.
- B 글꼴에 없는 줄표(–)는 하이픈으로 쓴다.
- 펜 속도는 12월 3일 드라이런 기록의 글자당 시간에 맞춘 근삿값이다.

글꼴 사용권은 `public/licenses/`에 있다.
