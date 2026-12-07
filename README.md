# 학교 행사 안내 전광판 (배포용 원본)

복도 TV·모니터에 띄우는 **행사 안내 전광판**입니다. 학교마다 이 저장소를 복사해 **자기 GitHub + 자기 Vercel + 자기 저장소(Upstash Redis)** 로 무료 운영합니다.

- 화면에서 **Alt+A** (맥 Option+A, 태블릿은 주소 끝 `#admin`) → **회원가입 / 로그인** → 행사 입력
- 처음 가입한 사람이 **관리자**, 다른 선생님은 관리자가 정한 **가입 코드**로 가입(편집자)
- 로그인하지 않은 화면은 보기 전용(사이니지)

자세한 그림 설명은 배포한 사이트의 **`/guide`** 페이지(이 저장소의 `guide.html`)에 있습니다.

## 빠른 설치 (약 10분)

1. **원본 복사**: 이 페이지 오른쪽 위 **Use this template → Create a new repository** → 이름(예: `woori-banner`) → Create repository
2. **Vercel 배포**: [vercel.com/new](https://vercel.com/new) (GitHub 로 가입, Hobby 무료) → 내 저장소 **Import** → Framework Preset **Other** → **Deploy**
3. **저장소 연결**: Vercel 프로젝트 → **Storage** → **Create Database** → **Upstash for Redis** (Free) → 내 프로젝트에 **Connect** (Custom Environment Variable Prefix 칸에 `KV`) → **Deployments → ⋯ → Redeploy**
   - 선택: **Settings → Environment Variables** 에 `SIGNUP_CODE` 를 넣으면 첫 관리자 가입에도 코드가 필요합니다.
4. **첫 관리자 가입**: 내 사이트에서 **Alt+A → 회원가입** → 입력 화면의 **회원 관리**에서 **학교 가입 코드** 저장 → 다른 선생님께 주소와 코드 안내

## 게시판 내용 수정

Alt+A → 로그인 후 오른쪽 입력 화면에서

- **학교 이름·안내 문구**: 입력 즉시 반영
- **행사 추가**: 제목·카테고리·중요도·행사 일시·게시 종료(필수)·배경 이미지/색·글자색 → **추가**
- **수정/삭제**: 아래 등록된 행사 목록의 **수정** / **삭제**(두 번 눌러 확인)
- **급식**: 학교 검색 → 우리 학교 선택 / **미세먼지**: 현재 위치로
- 게시 종료가 지난 행사는 자동으로 사라지고, 다른 화면에는 30초 안팎으로 반영됩니다.

## 파일 구성

| 파일 | 역할 |
|---|---|
| `index.html` | 전광판 화면 + 입력 화면(회원가입·로그인 포함) |
| `guide.html` | 설치·사용 안내 페이지 (`/guide`) |
| `api/auth.js` | 회원가입·로그인·회원 관리 |
| `api/banner/data.js` | 행사·설정 읽기(누구나) / 저장(로그인 회원) |
| `api/banner/image.js` | 배경 이미지 업로드·제공 |
| `api/_lib.js` | Redis 연결, 비밀번호 해시(scrypt), 로그인 토큰 |
| `vercel.json` | `/banner` 주소 연결, 캐시 설정 |

환경변수: `KV_REST_API_URL`, `KV_REST_API_TOKEN` (Upstash 연결 시 자동) · 선택 `SIGNUP_CODE`, `AUTH_SECRET`

## 주의

전광판 주소는 공개 페이지입니다. 학생 얼굴 사진·이름 등 개인정보는 올리지 마세요.
