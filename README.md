# Glimpse 웹 (C&C 2027 Gather.town 전시용)

흰 바닥 위 AxiDraw V3/A3 모형이 A3 종이에 쓴다. 종이 한 장에는 첫 문장 하나와 그에 대한 답변만 쓰고, 정한 횟수(지금 60)에 닿으면 멈춘다. 답변은 실시간으로 받거나, 저장된 기록에서 가져온다.

- 배포할 것: 실시간 답변까지 쓰려면 이 폴더 전체를 Vercel에, 저장된 대화만 쓰려면 `public/` 폴더만 아무 정적 호스팅에. Gather에 넣으려면 https 주소이고 iframe을 막지 않는 곳에 올린다.
- 로컬에서 보기: `python3 -m http.server 8123 -d public` → http://localhost:8123 (코드를 고칠 때는 `npm install && npm run dev`)
- 고친 뒤 빌드: `npm run build`

| 파일 | 내용 |
|---|---|
| `src/writing.js` | 글자 놓기, 종이 배치, 펜 시간. 작품 코드(PairedFont, Canvas)를 옮긴 것 |
| `src/ink.js` | 잉크 선 |
| `src/axidraw.js` | 플로터 3D 모형 |
| `src/log.js` | 오른쪽 대화 로그(펜 획 그대로) |
| `src/main.js` | 장면, 마우스, 시간 막대, 입력 |
| `src/live.js` | 브라우저에서 실시간 답변 부탁하기 |
| `api/reply.js` | 실시간 답변 서버 함수(Vercel). OpenRouter 키는 여기서만 읽는다 |
| `public/config.json` | 답변 횟수, 함수 주소, 첫 화면의 문장 |
| `tools/serve.mjs` | 로컬에서 함수까지 함께 돌리기 |
| `tools/record.mjs` | 한 프롬프트의 긴 대화를 미리 만들어 `public/long.json`에 저장 |
| `tools/build_data.py` | 글꼴 획과 대화 기록을 `public/data.json`, `opening.json`, `font-A.json`, `font-B.json`으로 뽑기 |

UI 글자는 모두 ABC Areal(Dinamo) 14px 한 크기다(`public/style.css`의 body). 종이와 로그의 대화만 펜 획으로 쓴다.
서체 파일 `public/fonts/ABCAreal-Regular.woff2`는 유료라 `.gitignore`로 Git에서 뺐다. 파일이 없으면 Arial로 보인다. 웹 라이선스는 도메인 하나에만 쓸 수 있고 공개 저장소에는 둘 수 없다(Dinamo EULA 2.55, 8.5와 9항).

## 답변 횟수

`public/config.json`의 `replies`. 다시 빌드할 필요는 없다. 실시간 답변의 상한은 서버 환경 변수 `REPLIES`(기본 60)이니, 60보다 늘릴 때는 둘 다 바꾼다.

## 실시간 답변 켜기

모델(A `anthropic/claude-sonnet-5.5`, B `openai/gpt-6.2-sol`), 시스템 문장, 대화 전달 방식은 `../code/Glimpse.py`와 같다.

1. OpenRouter에서 이 웹에만 쓸 키를 만들고 사용 한도(credit limit)를 건다. 함수의 호출 제한(방문자당 시간당 120번, 전체 400번)은 서버 인스턴스마다 따로 세는 어림값이라, 비용의 확실한 상한은 키 한도뿐이다.
2. Vercel 프로젝트의 Settings → Environment Variables에 `OPENROUTER_API_KEY`를 넣고 다시 배포한다. 키는 코드, `public/`, Git에 넣지 않는다.
3. `public/config.json`의 `api`에 함수 주소를 적는다. 웹도 Vercel에 있으면 `/api/reply`, 웹이 GitHub Pages에 있으면 `https://<프로젝트>.vercel.app/api/reply`.
4. 웹과 함수의 주소가 다르면 Vercel 환경 변수 `ALLOWED_ORIGINS`에 웹 주소(예: `https://duskarb.github.io`, 경로 없이)를 넣는다.

환경 변수로 `MODEL_A`, `MODEL_B`도 바꿀 수 있다. `api`가 비었거나, 키가 없거나, 답이 오지 않으면 저장된 답변으로 이어진다. 막대로 아직 오지 않은 시각으로 가면 실시간 답변은 거기서 끝나고 나머지는 저장된 답변으로 채운다. 첫 화면에 제안된 문장은 늘 저장된 대화다.

로컬에서 보기: `OPENROUTER_API_KEY="$(cat ../code/.openrouter-key)" npm start`

## 긴 대화 미리 만들기

`OPENROUTER_API_KEY="$(cat ../code/.openrouter-key)" npm run record`

첫 화면의 문장마다 `replies`번씩 부른다(6문장 × 60 = 360번). 받을 때마다 저장하므로 멈춰도 이어서 할 수 있다. 로그에는 만든 날짜와 모델 이름이 나온다.

## 대화 바꾸기

`tools/build_data.py`의 `RUNS`에 `data/runs` 기록 이름을 넣고 빼고, `../code/.venv/bin/python tools/build_data.py`를 실행한다. 첫 화면에 보이는 문장은 `public/config.json`의 `suggested`(기록의 순서 번호, 0부터).

## 작품 코드와 다른 점

- 대답을 쓰는 자리는 작품 코드와 같이 무작위다(2026-12-22부터). 다만 작품 코드는 첫 문장 자리 위에서 본문을 끝내고, 웹은 첫 문장 위에도 겹쳐 쓸 수 있다.
- 저장된 답변이 횟수보다 모자라면 다른 기록의 답변을 첫 문장 없이 잇는다. 로그에 `From another conversation`이라고 적는다.
- 11월 17일 영어 대화 두 개의 첫 문장은 원래 한국어였고, 영어로 옮겨 보인다.
- B 글꼴에 없는 줄표(–)는 하이픈으로 쓴다.
- 펜 속도는 12월 3일 드라이런 기록의 글자당 시간에 맞춘 근삿값이다.

글꼴 사용권은 `public/licenses/`에 있다.
