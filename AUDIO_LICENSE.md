# 음원 라이선스 기록

공개 GitHub 저장소와 게임 배포에 쓰는 음원의 출처와 조건을 기록합니다.

## assets/bgm_cooking.mp3 (배경음악)

| 항목 | 내용 |
|---|---|
| 곡 제목 | NPC Theme |
| 제작자 | HoliznaCC0 |
| 앨범 | ChipTunes |
| 발표일 | 2022-06-17 |
| 출처 | https://freemusicarchive.org/music/holiznacc0/chiptunes/npc-theme/ |
| 라이선스 | CC0 1.0 Universal, https://creativecommons.org/publicdomain/zero/1.0/ |
| 저작자 표시 의무 | 없음 |
| 상업적 이용 · 수정 · 원본 재배포 | 가능 |
| 페이지의 AI 생성 표시 | "AI generated? No" |
| 확인일 | 2026-12-04, 곡 페이지에서 라이선스 문구 직접 확인 |

원문: "NPC Theme by HoliznaCC0 is licensed under a CC0 1.0 Universal License."

변경 사항: 원본(320kbps, `12 HoliznaCC0 - NPC Theme.mp3`)을 128kbps MP3로 다시 압축했습니다.

## 게임에서 쓰지 않는 파일 (배포 · 커밋 금지)

- `assets/bgm_cooking(Bob Hart - Black Cat Soiree).mp3`: Artlist 음원. 웹 게임 사용 조건을 확인하지 못해 제외했습니다.

## 효과음

- 효과음은 음원 파일이 아니라 `src/audio/sfx.js` 에서 Web Audio(발진기·노이즈·필터)로 실시간 합성한다
- 자르기 · 조각 분리 · 포크 · 먹기 · 전시 성공음도 같은 방식으로 직접 만들었다
- 이 게임을 위해 직접 만든 코드이며 외부 샘플을 쓰지 않으므로 별도 라이선스·출처 표시가 필요 없다
- 음량 기준과 보정값은 `LEVEL` · `CAL` 에 있고 `tools/qa_sfx_levels.cjs` 로 검사한다
