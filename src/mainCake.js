// 메인 화면 대표 케이크 = 플레이어가 실제로 꾸민 케이크의 3D 상태(assets/main_cake.json)를 그대로 복원한다.
//   파일이 없으면 기존 대표 케이크(showcase.js)를 쓴다. 파일은 결과 화면의 개발자 전용 '3D 데이터 저장' 버튼(src/devExport.js)이 만든다.
import { DoughBody } from './render/doughBody.js';
import { newDecorId } from './render/decor.js';

// 타입드 배열은 { __ta: 'Float32Array', d: [...] } 로 저장한다
export const encodeReplacer = (k, v) => ArrayBuffer.isView(v) ? { __ta: v.constructor.name, d: Array.from(v, x => (v instanceof Float32Array || v instanceof Float64Array) ? +x.toFixed(5) : x) } : v;
export function decode(v) {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === 'object') { if (v.__ta) return new globalThis[v.__ta](v.d); const o = {}; for (const k in v) o[k] = decode(v[k]); return o; }
  return v;
}

const files = import.meta.glob('/assets/main_cake.json', { eager: true, import: 'default' });
export const MAIN_CAKE = files['/assets/main_cake.json'] || null;

// 저장된 상태로 본체·크림·장식을 복원한다. 성공하면 true
export function restoreMainCake(ctx, raw = MAIN_CAKE) {
  if (!raw || raw.format !== 'ccojik-main-cake') return false;
  try {
    const s = decode(raw), d = ctx.state.dough, w = ctx.world, B = s.body;
    const keep = { creationId: d.creationId, fate: d.fate }; Object.assign(d, s.dough, keep);
    const b = new DoughBody(B.P, B.topo); b.X0 = B.X0; b.sCur = B.sCur; b.sT = B.sT; b.computeBase(); b.Href = B.Href; b.V0 = B.V0; b.dirty = true; b.rimTopo = null; d.body = b; b.ensureRim(); b.measure();
    const ic = w.decor.icing; w.dough.update(d, 0, 0); ic.setBase(w.dough, s.icing.plate ? w.paper : null); ic.reset();
    if (s.icing.C.length !== ic.C.length) throw new Error('크림 표면 크기 불일치 ' + s.icing.C.length + ' / ' + ic.C.length);
    ic.restore({ ...s.icing, version: ic.version });
    let max = 0; for (const e of d.decor) max = Math.max(max, e.id); while (newDecorId() < max);
    return true;
  } catch (e) { console.warn('main_cake.json 복원 실패 — 기본 대표 케이크를 사용합니다', e); return false; }
}
