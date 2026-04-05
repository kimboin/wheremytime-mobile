# Mobile Scaffold

이 폴더는 React Native 전환용 Expo 앱 스캐폴드입니다.

현재 상태:

- Expo 의존성 설치 완료
- 로그인, 홈, 내 정보, 일정 화면 추가
- Bearer token 저장과 자동 로그인 흐름 추가
- 루트 workspace에 연결됨
- 기본 API 서버 기준은 `apps/server` (`http://localhost:4000`)

다음 단계:

1. `apps/mobile/.env` 생성
2. `EXPO_PUBLIC_API_BASE_URL` 설정
3. 루트에서 `npm run dev:server` 실행
4. 루트에서 `npm run dev:mobile` 실행
5. Node.js를 20 이상으로 맞춘 뒤 확인
6. 일정 생성/수정 화면 구현
7. 대상/활동 관리 화면 이식
