// 전시장 데이터 계층(화면을 모른다). 두 구현이 같은 모양이다:
//   remote: Supabase REST(읽기) + Edge Function(등록·좋아요). 쓰기 권한은 서버에만 있다.
//   test  : 주소에 ?gallery=test 를 붙였을 때만. 이 브라우저 안(메모리)에서만 동작하는 시험용이며 화면에 "시험 모드"를 표시한다.
//           ?gallery=fail 은 등록·좋아요가 항상 실패하는 시험 모드.
import { GALLERY } from './config.js';

export const SORTS = { new: 'created_at.desc,id.desc', popular: 'likes_count.desc,created_at.desc,id.desc' };
const COLUMNS = 'id,cake_name,flavor,shape,image_path,likes_count,created_at';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class GalleryError extends Error { constructor(kind, message) { super(message); this.kind = kind; } }
const MSG = {
  network: '네트워크에 연결되지 않았어요',
  closed: '전시장이 아직 준비 중이에요',
  rate: '요청이 많아요. 잠시 후 다시 시도해 주세요',
  not_found: '이미 사라진 케이크예요',
  server: '지금은 처리하지 못했어요. 다시 시도해 주세요',
};
const err = kind => new GalleryError(kind, MSG[kind] || MSG.server);

async function request(url, init, timeout = 20000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal });
    return { status: res.status, range: res.headers.get('content-range'), body: await res.json().catch(() => null) };
  } catch (_) { throw err('network'); } finally { clearTimeout(t); }
}

function createRemote(cfg) {
  const base = cfg.url.replace(/\/+$/, ''), image = base + '/storage/v1/object/public/' + cfg.bucket + '/';
  let memory = null, signing = null;
  const store = v => { memory = v; try { v ? localStorage.setItem(cfg.sessionKey, JSON.stringify(v)) : localStorage.removeItem(cfg.sessionKey); } catch (_) { /* 저장소 없음 */ } };
  const stored = () => { try { const v = JSON.parse(localStorage.getItem(cfg.sessionKey)); if (v && v.access_token) return v; } catch (_) { /* 손상 */ } return memory; };
  const auth = async (path, body) => {
    const r = await request(base + path, { method: 'POST', headers: { apikey: cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = r.body;
    if (r.status >= 200 && r.status < 300 && j && j.access_token) { const s = { access_token: j.access_token, refresh_token: j.refresh_token || '', expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600) }; store(s); return s; }
    if (r.status === 429) throw err('rate');
    return null;
  };
  // 익명 세션: 저장된 것 → 갱신 → (create 일 때만) 새로 만든다
  async function session(create) {
    let s = stored();
    if (s && s.expires_at - Date.now() / 1000 > 60) return s;
    if (s && s.refresh_token) { s = await auth('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh_token }); if (s) return s; }
    store(null);
    if (!create) return null;
    signing = signing || auth('/auth/v1/signup', { data: {} }).finally(() => { signing = null; });
    const made = await signing; if (!made) throw err('server'); return made;
  }
  async function authed(path, body, create, timeout) {
    let s = await session(create); if (!s) return null;
    const call = () => request(base + path, { method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, timeout);
    let r = await call();
    if (r.status === 401) { store(null); s = await session(create); if (!s) return null; r = await call(); }
    return r;
  }
  const row = v => v && UUID.test(v.id) && /^[A-Za-z0-9-]+\.(webp|jpg)$/.test(v.image_path) ? { id: v.id, name: String(v.cake_name), flavor: v.flavor, shape: v.shape, image: image + v.image_path, likes: Math.max(0, v.likes_count | 0), createdAt: Date.parse(v.created_at) } : null;
  // count=true 면 공개 상태 전체 개수를 count 쿼리(Prefer: count=exact → Content-Range)로 함께 받는다. 데이터는 이 페이지 분량만 내려받는다.
  const fetchRows = async (query, count) => {
    const r = await request(`${base}/rest/v1/${cfg.table}?select=${COLUMNS}&${query}`, { headers: { apikey: cfg.key, Accept: 'application/json', ...(count ? { Prefer: 'count=exact' } : {}) } }, 12000);
    if (r.status === 404) throw err('closed');                       // 테이블이 아직 없음(마이그레이션 전)
    const m = /\/(\d+)$/.exec(r.range || ''), total = m ? Number(m[1]) : null;
    if (r.status === 416 && total != null) return { rows: [], total };   // 마지막 페이지를 넘어선 요청
    if ((r.status !== 200 && r.status !== 206) || !Array.isArray(r.body)) throw err('server');
    return { rows: r.body, total };
  };
  const rows = async query => (await fetchRows(query, false)).rows;
  return {
    mode: 'remote',
    async list(sort = 'new', page = 0) {
      const n = cfg.pageSize, got = await fetchRows(`order=${SORTS[sort] || SORTS.new}&limit=${n}&offset=${page * n}`, true);
      if (got.total == null) throw err('server');
      return { items: got.rows.map(row).filter(Boolean), total: got.total, pageSize: n };
    },
    async get(id) { if (!UUID.test(id)) return null; const got = await rows(`id=eq.${id}&limit=1`); return got.length ? row(got[0]) : null; },
    async submit({ creationId, name, flavor, shape, imageBase64 }) {
      await rows('limit=1');                                          // 전시장이 열려 있는지 먼저 확인(마이그레이션 전이면 로그인·업로드를 시도하지 않는다)
      const r = await authed('/functions/v1/' + cfg.submitFn, { creation_id: creationId, cake_name: name, flavor, shape, image_base64: imageBase64 }, true, 45000);
      if (r && (r.status === 200 || r.status === 201) && r.body && r.body.ok && UUID.test(r.body.id)) return { id: r.body.id };
      throw err(r && r.status === 404 ? 'closed' : r && r.status === 429 ? 'rate' : 'server');
    },
    async myLikes(ids) {
      if (!ids.length || !stored()) return [];
      const r = await authed('/rest/v1/rpc/gallery_cake_my_likes', { p_ids: ids.filter(v => UUID.test(v)).slice(0, 100) }, false);
      return r && r.status === 200 && Array.isArray(r.body) ? r.body : [];
    },
    async setLike(id, liked) {
      const r = await authed('/functions/v1/' + cfg.likeFn, { cake_id: id, liked }, true);
      if (r && r.status === 200 && r.body && r.body.ok) return { liked: r.body.liked, likes: r.body.likes_count };
      throw err(r && r.status === 404 ? 'not_found' : r && r.status === 429 ? 'rate' : 'server');
    },
  };
}

// 시험용: 이 탭의 메모리에만 저장된다(다른 브라우저에서는 보이지 않는다)
function createTest(fail) {
  const cakes = [], liked = new Set(), byCreation = new Map();
  const wait = (v, ms = 120) => new Promise((res, rej) => setTimeout(() => (v instanceof Error ? rej(v) : res(v)), ms));
  const copy = c => ({ ...c });
  return {
    mode: fail ? 'fail' : 'test',
    cakes,
    list(sort = 'new', page = 0) {
      const n = GALLERY.pageSize, all = cakes.map(copy).sort((a, b) => (sort === 'popular' && b.likes - a.likes) || b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
      return wait({ items: all.slice(page * n, page * n + n), total: all.length, pageSize: n });
    },
    get(id) { const c = cakes.find(v => v.id === id); return wait(c ? copy(c) : null); },
    submit({ creationId, name, flavor, shape, imageBase64, imageType = 'image/webp' }) {
      if (fail) return wait(err('network'), 400);
      let id = byCreation.get(creationId);
      if (!id) { id = crypto.randomUUID(); byCreation.set(creationId, id); cakes.push({ id, name, flavor, shape, image: `data:${imageType};base64,${imageBase64}`, likes: 0, createdAt: Date.now() }); }
      return wait({ id }, 400);
    },
    myLikes(ids) { return wait(ids.filter(v => liked.has(v)), 40); },
    setLike(id, on) {
      if (fail) return wait(err('network'));
      const c = cakes.find(v => v.id === id); if (!c) return wait(err('not_found'));
      if (on !== liked.has(id)) { on ? liked.add(id) : liked.delete(id); c.likes += on ? 1 : -1; }
      return wait({ liked: on, likes: c.likes });
    },
  };
}

const mode = new URLSearchParams(location.search).get('gallery');
export const galleryApi = mode === 'test' || mode === 'fail' ? createTest(mode === 'fail') : createRemote(GALLERY);
