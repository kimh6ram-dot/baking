// QA 전용: 파일 감시/HMR 끔(다른 작업자의 저장으로 페이지가 새로고침되지 않게). 서버를 다시 띄워야 최신 파일 반영.
import { fileURLToPath } from 'node:url';
export default { base: './', root: fileURLToPath(new URL('..', import.meta.url)), server: { watch: null, hmr: false } };
