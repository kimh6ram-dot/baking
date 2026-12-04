// 케이크 전시장 설정. 프런트엔드에는 공개 가능한 값만 둔다(publishable key 는 읽기 전용 RLS 가 보호한다).
// secret / service_role 키는 절대 넣지 않는다. 사과 전시장과 같은 Supabase 프로젝트를 쓰되 테이블·버킷·함수·로그인 저장 키는 따로다.
export const GALLERY = {
  url: 'https://ymdwmhiyabzgtsdemuip.supabase.co',
  key: 'sb_publishable_oPvMAwL8T15IbVYEDyix5Q_p6yuPeD-',
  table: 'gallery_cakes',
  bucket: 'gallery-cakes',
  submitFn: 'submit-gallery-cake',
  likeFn: 'toggle-gallery-cake-like',
  sessionKey: 'ccojik_cake_anon_session',
  pageSize: 24,
  imageSize: 960,
};
