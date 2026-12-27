/* ===================================================
   EZlook - Frontend Logic
   aifashion.co.kr + Atlas Cloud AI 실API 연동
   =================================================== */

// 새로고침 시 브라우저가 이전 스크롤 위치를 복원하지 않도록 함
// (모바일에서 새로고침하면 페이지 중간으로 튀는 문제 방지) — 가능한 한 빨리(스크립트 최상단)
// 설정해야 브라우저의 자동 복원이 적용되기 전에 끼어들 수 있다.
if ('scrollRestoration' in history) {
  history.scrollRestoration = 'manual';
}

// ─────────────────────────────────────────────────────────
// GA4 이벤트 헬퍼 — GA4_MEASUREMENT_ID 미설정 시 gtag가 없어 조용히 무시됨
// ─────────────────────────────────────────────────────────
function gaEvent(name, params) {
  try {
    if (typeof gtag === 'function') gtag('event', name, params || {});
  } catch (e) {}
}

// ─────────────────────────────────────────────────────────
// 사용자 에러 자동 수집 — 사용자가 겪은 에러를 우리가 실시간으로 알 방법이 없어서
// "이상하다"는 리포트를 받고서야 뒤늦게 아는 문제를 줄이기 위함. 어드민 "에러 로그"
// 탭 + 30분 주기 유지보수 세션 자동 진단의 원천 데이터. 실패해도 절대 사용자 흐름을
// 막으면 안 되므로 fetch는 fire-and-forget(응답을 기다리지 않음).
function reportClientError(message, stack, extra) {
  try {
    fetch('/api/errors/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: String(message || '').slice(0, 2000),
        stack: stack ? String(stack).slice(0, 4000) : undefined,
        url: location.href,
        extra: extra,
      }),
    }).catch(() => {});
  } catch (e) {}
}
window.addEventListener('error', function (e) {
  reportClientError(e.message, e.error && e.error.stack);
});
window.addEventListener('unhandledrejection', function (e) {
  var reason = e.reason;
  reportClientError(
    (reason && reason.message) || String(reason),
    reason && reason.stack
  );
});

// ─────────────────────────────────────────────────────────
// UTM 파라미터 캡처 — 랜딩 시점에 저장해두었다가 가입 시점에 함께 전송(어트리뷰션)
// 30일 이내 첫 방문 UTM을 우선 유지(last-touch가 아닌 first-touch 방식)
// ─────────────────────────────────────────────────────────
(function captureUtm() {
  try {
    const params = new URLSearchParams(window.location.search);
    const utm = {};
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].forEach((k) => {
      if (params.get(k)) utm[k] = params.get(k);
    });
    if (Object.keys(utm).length === 0) return;
    const existing = JSON.parse(localStorage.getItem('lookbook_utm') || 'null');
    const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;
    if (existing && Date.now() - (existing.ts || 0) < THIRTY_DAYS) return; // 기존 어트리뷰션 유지
    utm.ts = Date.now();
    localStorage.setItem('lookbook_utm', JSON.stringify(utm));
  } catch (e) {}
})();

function getStoredUtm() {
  try {
    const raw = JSON.parse(localStorage.getItem('lookbook_utm') || 'null');
    if (!raw) return {};
    const { ts, ...utm } = raw;
    return utm;
  } catch (e) {
    return {};
  }
}

// ─────────────────────────────────────────────────────────
// 어필리에이트 링크 캡처 — "?ref=bfm" 같은 링크로 들어오면 UTM과 동일한 방식(first-touch,
// 30일 유지)으로 저장해두었다가 가입 시점에 서버로 전달한다. 코드 → 추천인 표시값
// 매핑은 서버(REFERRER_LINK_CODES, src/index.tsx)와 반드시 동일하게 유지할 것.
// ─────────────────────────────────────────────────────────
const AFFILIATE_LINK_CODES = { bfm: 'BFM회원' };

(function captureAffiliateRef() {
  try {
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (!ref || !AFFILIATE_LINK_CODES[ref]) return;
    const existing = JSON.parse(localStorage.getItem('lookbook_ref') || 'null');
    const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;
    if (existing && Date.now() - (existing.ts || 0) < THIRTY_DAYS) return; // 기존 어트리뷰션 유지
    localStorage.setItem('lookbook_ref', JSON.stringify({ ref, ts: Date.now() }));
  } catch (e) {}
})();

// 저장된 어필리에이트 코드를 그대로 돌려줌 (카카오/구글 OAuth URL에 ?ref=<code>로 그대로 실어보낼 용도)
function getStoredRefCode() {
  try {
    const raw = JSON.parse(localStorage.getItem('lookbook_ref') || 'null');
    return raw && AFFILIATE_LINK_CODES[raw.ref] ? raw.ref : null;
  } catch (e) {
    return null;
  }
}

// ─────────────────────────────────────────────────────────
// 유입경로(마케팅 채널) 최초 방문 캡처 — 어드민 "유입경로/유입횟수" 확인 기능용.
// 위 UTM 캡처(lookbook_utm, GA4 전송 전용)와는 별도로 유지한다 — 기존 GA4 연동을
// 건드리지 않기 위해서다. utm_source/medium/campaign + 리퍼러 도메인 + 최초 방문
// 경로를 first-touch(30일) 방식으로 저장해뒀다가 가입 시점에 서버로 전달한다.
// ─────────────────────────────────────────────────────────
(function captureFirstTouch() {
  try {
    const existing = JSON.parse(localStorage.getItem('lookbook_firsttouch') || 'null');
    const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;
    if (existing && Date.now() - (existing.ts || 0) < THIRTY_DAYS) return; // 기존 어트리뷰션 유지
    const params = new URLSearchParams(window.location.search);
    const data = { ts: Date.now() };
    ['utm_source', 'utm_medium', 'utm_campaign'].forEach((k) => {
      if (params.get(k)) data[k] = params.get(k);
    });
    try {
      data.referrerDomain = document.referrer ? new URL(document.referrer).hostname : 'direct';
    } catch (e) {
      data.referrerDomain = 'direct';
    }
    data.landingPath = window.location.pathname;
    localStorage.setItem('lookbook_firsttouch', JSON.stringify(data));
  } catch (e) {}
})();

// 가입 요청(이메일 body / OAuth state 쿼리스트링)에 실어보낼 유입경로 필드를 그대로 돌려줌
function getStoredFirstTouch() {
  try {
    const raw = JSON.parse(localStorage.getItem('lookbook_firsttouch') || 'null');
    if (!raw) return {};
    const { ts, ...rest } = raw;
    return rest;
  } catch (e) {
    return {};
  }
}

// ─────────────────────────────────────────────────────────
// 유입횟수(재방문) 카운트 — 브라우저 세션(탭)당 1회만 서버에 ping한다. 페이지 로드
// 시점에 비로그인이었다가 같은 세션에서 방금 로그인/가입한 경우를 위해, 로그인 성공
// 직후(handleSignup, oauthLogin 등)에도 다시 호출할 수 있도록 함수로 분리해둔다.
// 실패해도 조용히 무시(사용자 흐름에 영향 없음).
// ─────────────────────────────────────────────────────────
function pingVisitIfNeeded() {
  try {
    if (sessionStorage.getItem('ezlook_visit_pinged')) return;
    const token = localStorage.getItem('lookbook_token');
    if (!token) return;
    sessionStorage.setItem('ezlook_visit_pinged', '1');
    fetch('/api/visit/ping', { method: 'POST', headers: { 'X-Session-Token': token } }).catch(() => {});
  } catch (e) {}
}
pingVisitIfNeeded();

// 이메일 가입 폼에 채워 넣을 추천인 표시값(예: 'BFM회원')
function getStoredAffiliateReferrer() {
  const code = getStoredRefCode();
  return code ? AFFILIATE_LINK_CODES[code] : null;
}

// 어필리에이트 링크로 들어온 경우, 가입 모달의 추천인 드롭다운을 미리 선택해둔다(투명성 목적 —
// 실제 전송값은 handleSignup()에서 getStoredAffiliateReferrer()로 다시 강제 고정됨).
(function prefillAffiliateReferrerSelect() {
  try {
    const referrer = getStoredAffiliateReferrer();
    if (!referrer) return;
    const el = document.getElementById('signupReferrer');
    if (el) el.value = referrer;
  } catch (e) {}
})();

// ─────────────────────────────────────────────────────────
// i18n — 다국어 번역 테이블
// ─────────────────────────────────────────────────────────
const I18N = {
  ko: {
    // 공통
    loading: '불러오는 중...',
    error: '오류',
    close: '닫기',
    cancel: '취소',
    confirm: '확인',
    // 인증
    welcome: (name) => `환영합니다, ${name}님! 🎉`,
    loginRequired: '로그인이 필요합니다.',
    loginFailed: '소셜 로그인에 실패했습니다. 다시 시도해주세요.',
    loggingIn: '로그인 중...',
    loginBtn: '로그인',
    loggedOut: '로그아웃 되었습니다.',
    signingUp: '가입 중...',
    signupDone: '가입 완료! 무료 크레딧을 드렸어요 🎁',
    signupBtn: '가입하고 무료 시작 🎁',
    // 크레딧
    creditsLeft: (n) => `${n}크레딧 남음`,
    creditsUnit: (n) => `${n.toLocaleString()} 크레딧`,
    creditShort: (n) => `${n.toLocaleString()}`,
    creditInsufficient: (need, have) => `크레딧이 부족합니다. 필요: ${need}크레딧 / 보유: ${have}크레딧`,
    creditInsufficientDetail: (have) => `크레딧이 부족합니다. (보유: ${have}크레딧 / 필요: 1800크레딧) 대시보드에서 충전해 주세요.`,
    creditDeductDone: (remain) => `다운로드 완료! (1800크레딧 차감, 잔액: ${remain}크레딧)`,
    creditRedownloadDone: '재다운로드 완료! (크레딧 차감 없음)',
    creditError: '크레딧 처리 중 오류가 발생했습니다.',
    creditLackPartial: (n, have) => `크레딧 부족으로 ${n}장만 다운로드했습니다. (보유: ${have}크레딧 / 필요: 1800크레딧)`,
    creditErrNum: (n) => `${n}번 이미지 크레딧 처리 오류`,
    selectPackage: '패키지를 선택하세요',
    // 업로드
    uploadFormatErr: 'JPG, PNG, WEBP 형식만 지원합니다.',
    uploadSizeErr: '파일 크기는 10MB 이하여야 합니다.',
    uploadDone: (label) => `${label} 업로드 완료`,
    uploadHint: '상의·하의·전체(원피스/세트) 중 하나 이상 업로드해주세요.',
    notClothingErr: (cat) => {
      const label = { TOP: '상의', BOTTOM: '하의', DRESS: '전체' }[cat] || '의류';
      return `${label} 슬롯에는 ${label} 사진만 올려주세요.`;
    },
    slotLockedErr: (cat) => {
      return cat === 'DRESS'
        ? '상의/하의를 이미 업로드해서 전체는 사용할 수 없어요. 전체를 쓰려면 상의/하의를 먼저 삭제해주세요.'
        : '전체를 이미 업로드해서 상의/하의는 사용할 수 없어요. 상의/하의를 쓰려면 전체를 먼저 삭제해주세요.';
    },
    validatingClothing: '이미지 확인 중...',
    genAnalysisErr: '이미지 분석 오류입니다. 상품을 다시 업로드해주세요.',
    // 모델/배경
    noModels: '<div style="font-size:40px;margin-bottom:12px">👤</div><p style="font-weight:700">등록된 모델이 없습니다</p><p style="font-size:12px;margin-top:4px">관리자 페이지에서 모델을 등록해주세요</p>',
    modelLoadFail: '<div style="padding:40px;text-align:center;color:var(--text-muted)"><div style="font-size:48px;margin-bottom:16px">⚠️</div><p style="font-weight:700;font-size:16px;margin-bottom:6px">모델 목록 로딩 실패</p><p style="font-size:13px">잠시 후 다시 시도해주세요</p></div>',
    noBgs: '<div style="padding:40px;text-align:center;color:var(--text-muted)"><div style="font-size:48px;margin-bottom:16px">🖼️</div><p style="font-weight:700;font-size:16px;margin-bottom:6px">등록된 배경이 없습니다</p><p style="font-size:13px">관리자 페이지에서 배경을 먼저 등록해주세요</p></div>',
    bgLoadFail: '<div style="padding:40px;text-align:center;color:var(--text-muted)"><div style="font-size:48px;margin-bottom:16px">⚠️</div><p style="font-weight:700;font-size:16px;margin-bottom:6px">배경 목록 로딩 실패</p><p style="font-size:13px">잠시 후 다시 시도해주세요</p></div>',
    swipeNoModels: '조건에 맞는 모델이 없습니다',
    swipeNoBgs: '조건에 맞는 배경이 없습니다',
    randomModel: (name) => `랜덤 모델이 선택됐습니다: ${name}`,
    randomBg: (name) => `랜덤 배경이 선택됐습니다: ${name}`,
    randomAssigned: '랜덤 자동 배정',
    // 생성
    generating: '준비 중...',
    genStart: '<i class="fas fa-wand-magic-sparkles"></i> AI 생성 시작',
    genError: (msg) => `생성 중 오류: ${msg}`,
    genDoneDemo: '이미지 분석 오류, 상품 업로드를 다시해주세요.',
    genDone: (n) => `${n}장의 실사 AI 이미지가 생성되었습니다! 🎉`,
    genStyleHint: '스타일샷 세트를 추가 생성하려면 아래 버튼을 클릭하세요.',
    fitLabel: (n) => `피팅컷 (${n})`,
    regenBtn: '재생성',
    regenIng: '<span class="btn-spinner" style="width:14px;height:14px;border-width:2px;"></span> 재생성 중...',
    regenLimitErr: '재생성 한도가 초과하였습니다. 다른 옷으로 시도해주세요.',
    regenNoInfo: '재생성할 이미지 정보가 없습니다.',
    regenFail: (msg) => msg || '재생성 요청 실패',
    regenNoJobId: '재생성 요청 실패: Job ID 없음',
    regenStart: (n, max) => `재생성 시작! (${n}/${max})`,
    regenErr: (msg) => `재생성 오류: ${msg}`,
    // 다운로드
    downloadStart: (n) => `피팅컷 #${n} 다운로드를 시작합니다.`,
    downloadNoImg: '다운로드할 이미지가 없습니다.',
    downloadImgNotFound: '이미지를 찾을 수 없습니다.',
    downloadMultiStart: (n) => `${n}장 다운로드를 시작합니다. 이미지당 1800크레딧이 차감됩니다.`,
    downloadDone: (n) => `${n}장 다운로드 완료!`,
    downloadErr: '다운로드 중 오류가 발생했습니다.',
    downloadIng: '<i class="fas fa-spinner fa-spin"></i> 처리 중...',
    downloadBtn: '<i class="fas fa-download"></i> 다운로드',
    downloadSingle: '이미지를 다운로드합니다.',
    // 즐겨찾기
    favAdd: '즐겨찾기에 추가되었습니다.',
    favRemove: '즐겨찾기에서 제거되었습니다.',
    favIcon: (isFav) => isFav ? '❤️' : '🤍',
    // 결제
    payFail: (msg) => msg || '결제 중 오류가 발생했습니다.',
    paySelectPkg: '패키지를 선택해주세요.',
    payBtnSuffix: '결제',
    // 프로젝트
    projectDownload: '이미지를 다운로드합니다.',
    projectOpen: (name) => `"${name}" 프로젝트를 엽니다.`,
  },
  en: {
    loading: 'Loading...',
    error: 'Error',
    close: 'Close',
    cancel: 'Cancel',
    confirm: 'OK',
    welcome: (name) => `Welcome, ${name}! 🎉`,
    loginRequired: 'Login required.',
    loginFailed: 'Social login failed. Please try again.',
    loggingIn: 'Signing in...',
    loginBtn: 'Sign In',
    loggedOut: 'You have been logged out.',
    signingUp: 'Creating account...',
    signupDone: 'Account created! Free credits added 🎁',
    signupBtn: 'Start Free 🎁',
    creditsLeft: (n) => `${n} credits left`,
    creditsUnit: (n) => `${n.toLocaleString()} credits`,
    creditShort: (n) => `${n.toLocaleString()}`,
    creditInsufficient: (need, have) => `Insufficient credits. Need: ${need} / Have: ${have}`,
    creditInsufficientDetail: (have) => `Insufficient credits. (Have: ${have} / Need: 1800) Please top up on the dashboard.`,
    creditDeductDone: (remain) => `Download complete! (1800 credits used, balance: ${remain})`,
    creditRedownloadDone: 'Re-download complete! (no credits charged)',
    creditError: 'An error occurred while processing credits.',
    creditLackPartial: (n, have) => `Only ${n} image(s) downloaded due to insufficient credits. (Have: ${have} / Need: 1800)`,
    creditErrNum: (n) => `Credit processing error for image #${n}`,
    selectPackage: 'Select a package',
    uploadFormatErr: 'Only JPG, PNG, WEBP formats are supported.',
    uploadSizeErr: 'File size must be 10MB or less.',
    uploadDone: (label) => `${label} uploaded`,
    uploadHint: 'Please upload at least one of: top, bottom, or full outfit.',
    notClothingErr: (cat) => {
      const label = { TOP: 'top', BOTTOM: 'bottom', DRESS: 'full outfit' }[cat] || 'clothing';
      return `This slot is for ${label} photos only. Please upload a ${label} photo.`;
    },
    slotLockedErr: (cat) => {
      return cat === 'DRESS'
        ? "You've already uploaded a top/bottom, so full outfit is unavailable. Remove the top/bottom first to use this slot."
        : "You've already uploaded a full outfit, so top/bottom are unavailable. Remove the full outfit first to use this slot.";
    },
    validatingClothing: 'Checking image...',
    genAnalysisErr: 'Image analysis error. Please re-upload your product photo.',
    noModels: '<div style="font-size:40px;margin-bottom:12px">👤</div><p style="font-weight:700">No models registered</p><p style="font-size:12px;margin-top:4px">Please register models in the admin page</p>',
    modelLoadFail: '<div style="padding:40px;text-align:center;color:var(--text-muted)"><div style="font-size:48px;margin-bottom:16px">⚠️</div><p style="font-weight:700;font-size:16px;margin-bottom:6px">Failed to load models</p><p style="font-size:13px">Please try again later</p></div>',
    noBgs: '<div style="padding:40px;text-align:center;color:var(--text-muted)"><div style="font-size:48px;margin-bottom:16px">🖼️</div><p style="font-weight:700;font-size:16px;margin-bottom:6px">No backgrounds registered</p><p style="font-size:13px">Please add backgrounds in the admin page</p></div>',
    bgLoadFail: '<div style="padding:40px;text-align:center;color:var(--text-muted)"><div style="font-size:48px;margin-bottom:16px">⚠️</div><p style="font-weight:700;font-size:16px;margin-bottom:6px">Failed to load backgrounds</p><p style="font-size:13px">Please try again later</p></div>',
    swipeNoModels: 'No models match the filter',
    swipeNoBgs: 'No backgrounds match the filter',
    randomModel: (name) => `Random model selected: ${name}`,
    randomBg: (name) => `Random background selected: ${name}`,
    randomAssigned: 'Randomly assigned',
    generating: 'Preparing...',
    genStart: '<i class="fas fa-wand-magic-sparkles"></i> Start AI Generation',
    genError: (msg) => `Generation error: ${msg}`,
    genDoneDemo: 'Image analysis error. Please re-upload your product photo.',
    genDone: (n) => `${n} AI image(s) generated! 🎉`,
    genStyleHint: 'Click the button below to generate additional style shots.',
    fitLabel: (n) => `Fitting Shots (${n})`,
    regenBtn: 'Regenerate',
    regenIng: '<span class="btn-spinner" style="width:14px;height:14px;border-width:2px;"></span> Regenerating...',
    regenLimitErr: 'Regeneration limit reached. Please try different clothes.',
    regenNoInfo: 'No image info available for regeneration.',
    regenFail: (msg) => msg || 'Regeneration request failed',
    regenNoJobId: 'Regeneration failed: No Job ID',
    regenStart: (n, max) => `Regenerating! (${n}/${max})`,
    regenErr: (msg) => `Regeneration error: ${msg}`,
    downloadStart: (n) => `Starting download of fitting shot #${n}.`,
    downloadNoImg: 'No images to download.',
    downloadImgNotFound: 'Image not found.',
    downloadMultiStart: (n) => `Starting download of ${n} image(s). 1800 credits per image.`,
    downloadDone: (n) => `${n} image(s) downloaded!`,
    downloadErr: 'An error occurred while downloading.',
    downloadIng: '<i class="fas fa-spinner fa-spin"></i> Processing...',
    downloadBtn: '<i class="fas fa-download"></i> Download',
    downloadSingle: 'Downloading image.',
    favAdd: 'Added to favorites.',
    favRemove: 'Removed from favorites.',
    favIcon: (isFav) => isFav ? '❤️' : '🤍',
    payFail: (msg) => msg || 'An error occurred during payment.',
    paySelectPkg: 'Please select a package.',
    payBtnSuffix: 'Checkout',
    projectDownload: 'Downloading images.',
    projectOpen: (name) => `Opening project "${name}".`,
  },
  ja: {
    loading: '読み込み中...',
    error: 'エラー',
    close: '閉じる',
    cancel: 'キャンセル',
    confirm: '確認',
    welcome: (name) => `ようこそ、${name}さん！ 🎉`,
    loginRequired: 'ログインが必要です。',
    loginFailed: 'ソーシャルログインに失敗しました。再試行してください。',
    loggingIn: 'ログイン中...',
    loginBtn: 'ログイン',
    loggedOut: 'ログアウトしました。',
    signingUp: '登録中...',
    signupDone: '登録完了！無料クレジットをプレゼント 🎁',
    signupBtn: '無料で始める 🎁',
    creditsLeft: (n) => `${n}クレジット残り`,
    creditsUnit: (n) => `${n.toLocaleString()}クレジット`,
    creditShort: (n) => `${n.toLocaleString()}`,
    creditInsufficient: (need, have) => `クレジットが不足しています。必要: ${need} / 保有: ${have}`,
    creditInsufficientDetail: (have) => `クレジットが不足しています。(保有: ${have} / 必要: 1800) ダッシュボードでチャージしてください。`,
    creditDeductDone: (remain) => `ダウンロード完了！(1800クレジット消費、残高: ${remain})`,
    creditRedownloadDone: '再ダウンロード完了！(クレジット消費なし)',
    creditError: 'クレジット処理中にエラーが発生しました。',
    creditLackPartial: (n, have) => `クレジット不足のため${n}枚のみダウンロードしました。(保有: ${have} / 必要: 1800)`,
    creditErrNum: (n) => `画像${n}番のクレジット処理エラー`,
    selectPackage: 'パッケージを選択',
    uploadFormatErr: 'JPG、PNG、WEBP形式のみ対応しています。',
    uploadSizeErr: 'ファイルサイズは10MB以下にしてください。',
    uploadDone: (label) => `${label}をアップロードしました`,
    uploadHint: 'トップス・ボトムス・全身のいずれかをアップロードしてください。',
    notClothingErr: (cat) => {
      const label = { TOP: 'トップス', BOTTOM: 'ボトムス', DRESS: 'ワンピース/セット' }[cat] || '衣類';
      return `このスロットには${label}の写真のみアップロードできます。`;
    },
    slotLockedErr: (cat) => {
      return cat === 'DRESS'
        ? 'トップス/ボトムスを既にアップロードしているため、ワンピース/セットは使用できません。先にトップス/ボトムスを削除してください。'
        : 'ワンピース/セットを既にアップロードしているため、トップス/ボトムスは使用できません。先にワンピース/セットを削除してください。';
    },
    validatingClothing: '画像を確認中...',
    genAnalysisErr: '画像分析エラーです。商品画像を再アップロードしてください。',
    noModels: '<div style="font-size:40px;margin-bottom:12px">👤</div><p style="font-weight:700">モデルが登録されていません</p><p style="font-size:12px;margin-top:4px">管理ページでモデルを登録してください</p>',
    modelLoadFail: '<div style="padding:40px;text-align:center;color:var(--text-muted)"><div style="font-size:48px;margin-bottom:16px">⚠️</div><p style="font-weight:700;font-size:16px;margin-bottom:6px">モデルの読み込みに失敗しました</p><p style="font-size:13px">しばらくしてから再試行してください</p></div>',
    noBgs: '<div style="padding:40px;text-align:center;color:var(--text-muted)"><div style="font-size:48px;margin-bottom:16px">🖼️</div><p style="font-weight:700;font-size:16px;margin-bottom:6px">背景が登録されていません</p><p style="font-size:13px">管理ページで背景を登録してください</p></div>',
    bgLoadFail: '<div style="padding:40px;text-align:center;color:var(--text-muted)"><div style="font-size:48px;margin-bottom:16px">⚠️</div><p style="font-weight:700;font-size:16px;margin-bottom:6px">背景の読み込みに失敗しました</p><p style="font-size:13px">しばらくしてから再試行してください</p></div>',
    swipeNoModels: '条件に合うモデルがありません',
    swipeNoBgs: '条件に合う背景がありません',
    randomModel: (name) => `ランダムモデルが選択されました: ${name}`,
    randomBg: (name) => `ランダム背景が選択されました: ${name}`,
    randomAssigned: 'ランダム自動割り当て',
    generating: '準備中...',
    genStart: '<i class="fas fa-wand-magic-sparkles"></i> AI生成スタート',
    genError: (msg) => `生成エラー: ${msg}`,
    genDoneDemo: '画像解析エラー。商品画像を再アップロードしてください。',
    genDone: (n) => `${n}枚のAI画像が生成されました！ 🎉`,
    genStyleHint: '下のボタンをクリックして追加スタイルショットを生成してください。',
    fitLabel: (n) => `フィッティングショット (${n})`,
    regenBtn: '再生成',
    regenIng: '<span class="btn-spinner" style="width:14px;height:14px;border-width:2px;"></span> 再生成中...',
    regenLimitErr: '再生成の上限に達しました。別の服で試してください。',
    regenNoInfo: '再生成する画像情報がありません。',
    regenFail: (msg) => msg || '再生成リクエスト失敗',
    regenNoJobId: '再生成失敗: Job ID なし',
    regenStart: (n, max) => `再生成スタート！(${n}/${max})`,
    regenErr: (msg) => `再生成エラー: ${msg}`,
    downloadStart: (n) => `フィッティングショット #${n} のダウンロードを開始します。`,
    downloadNoImg: 'ダウンロードする画像がありません。',
    downloadImgNotFound: '画像が見つかりません。',
    downloadMultiStart: (n) => `${n}枚のダウンロードを開始します。1枚あたり1800クレジット消費。`,
    downloadDone: (n) => `${n}枚のダウンロード完了！`,
    downloadErr: 'ダウンロード中にエラーが発生しました。',
    downloadIng: '<i class="fas fa-spinner fa-spin"></i> 処理中...',
    downloadBtn: '<i class="fas fa-download"></i> ダウンロード',
    downloadSingle: '画像をダウンロードします。',
    favAdd: 'お気に入りに追加しました。',
    favRemove: 'お気に入りから削除しました。',
    favIcon: (isFav) => isFav ? '❤️' : '🤍',
    payFail: (msg) => msg || '決済中にエラーが発生しました。',
    paySelectPkg: 'パッケージを選択してください。',
    payBtnSuffix: '決済へ',
    projectDownload: '画像をダウンロードします。',
    projectOpen: (name) => `プロジェクト「${name}」を開きます。`,
  }
};

// t() — 현재 locale의 번역 키 반환
// 값이 함수면 인자 전달, 문자열이면 그대로 반환
let _locale = 'ko'; // 기본값, initLocale()에서 갱신
let _country = '';
let _currency = 'KRW';
let _pg = 'toss';
const LOCALE_OVERRIDE_KEY = 'lookbook_locale_override';
function t(key, ...args) {
  const dict = I18N[_locale] || I18N['en'];
  const val = dict[key] ?? I18N['en'][key] ?? key;
  return typeof val === 'function' ? val(...args) : val;
}

async function initLocale() {
  // 영어/일본어 비활성화, 한국어만 지원 — 자동감지/서버값/저장된 선호 언어를
  // 모두 무시하고 항상 한국어로 고정한다. (일단 비활성화, 필요 시 원복)
  _locale = 'ko';
  _country = 'KR';
  _currency = 'KRW';
  _pg = 'toss';
  document.documentElement.lang = _locale;
  updateLocaleSwitcherUI();
  // data-i18n 속성 정적 텍스트 교체
  applyStaticI18n();
}

// 언어별 기본 통화/PG — 서버의 resolveLocaleProfile()과 동일한 매핑.
// 수동으로 언어를 바꾸면 결제 통화/PG도 함께 바뀜(한국어→토스/KRW, 그 외→Stripe)
const LOCALE_MARKET_MAP = {
  ko: { currency: 'KRW', pg: 'toss' },
  ja: { currency: 'JPY', pg: 'stripe' },
  en: { currency: 'USD', pg: 'stripe' },
};

// 언어 스위처에서 수동으로 언어를 고른 경우
function setLocaleOverride(locale) {
  if (!I18N[locale]) return;
  localStorage.setItem(LOCALE_OVERRIDE_KEY, locale);
  _locale = locale;
  const market = LOCALE_MARKET_MAP[locale] || LOCALE_MARKET_MAP.en;
  _currency = market.currency;
  _pg = market.pg;
  document.documentElement.lang = _locale;
  updateLocaleSwitcherUI();
  applyStaticI18n();
  closeLocaleSwitcher();
  // 로그인 상태면 서버에도 선호 언어를 저장해 다른 기기에서도 유지되게 함
  const token = localStorage.getItem('lookbook_token');
  if (token) {
    fetch('/api/user/locale', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Session-Token': token },
      body: JSON.stringify({ locale, country: _country, currency: _currency }),
    }).catch(() => {});
  }
}

function updateLocaleSwitcherUI() {
  const label = document.getElementById('localeSwitcherLabel');
  const names = { ko: '한국어', en: 'English', ja: '日本語' };
  if (label) label.textContent = names[_locale] || _locale;
  document.querySelectorAll('#localeSwitcherMenu .locale-item').forEach(item => {
    item.classList.toggle('selected', item.getAttribute('data-locale') === _locale);
  });
}

function toggleLocaleSwitcher() {
  const wrap = document.getElementById('localeSwitcher');
  if (!wrap) return;
  const isOpen = wrap.classList.toggle('open');
  if (isOpen) {
    const closeOnOutsideClick = (e) => {
      if (!wrap.contains(e.target)) {
        wrap.classList.remove('open');
        document.removeEventListener('click', closeOnOutsideClick);
      }
    };
    setTimeout(() => document.addEventListener('click', closeOnOutsideClick), 10);
  }
}

function closeLocaleSwitcher() {
  const wrap = document.getElementById('localeSwitcher');
  if (wrap) wrap.classList.remove('open');
}

// data-i18n 속성 기반 정적 텍스트 교체
// index.tsx HTML에 data-i18n="key" 지정 시 자동 적용
const STATIC_I18N = {
  // 네비게이션
  'nav-home':        { ko: '홈', en: 'Home', ja: 'ホーム' },
  'nav-studio':      { ko: '스튜디오', en: 'Studio', ja: 'スタジオ' },
  'nav-dashboard':   { ko: '대시보드', en: 'Dashboard', ja: 'ダッシュボード' },
  'nav-login':       { ko: '로그인', en: 'Sign In', ja: 'ログイン' },
  'nav-signup':      { ko: '무료 시작', en: 'Get Started', ja: '無料で始める' },
  'nav-signup2':     { ko: '회원가입', en: 'Sign Up', ja: '会員登録' },
  'nav-logout':      { ko: '로그아웃', en: 'Sign Out', ja: 'ログアウト' },
  'nav-charge':      { ko: '충전', en: 'Top Up', ja: 'チャージ' },
  'nav-history':     { ko: '생성 내역', en: 'History', ja: '生成履歴' },
  // Step 네비게이션 (①상품 업로드 › ②모델 선택 › ③배경선택)
  'stepnav-1':       { ko: '상품 업로드', en: 'Upload Product', ja: '商品アップロード' },
  'stepnav-2':       { ko: '모델 선택', en: 'Select Model', ja: 'モデル選択' },
  'stepnav-3':       { ko: '배경선택', en: 'Select Background', ja: '背景選択' },
  'step1-title':     { ko: '의상 이미지를 업로드하세요', en: 'Upload your clothing images', ja: '服の画像をアップロード' },
  'step2-title':     { ko: 'AI 모델을 선택하세요', en: 'Select an AI model', ja: 'AIモデルを選択してください' },
  'step3-title':     { ko: '배경을 선택하세요', en: 'Select a background', ja: '背景を選択してください' },
  // 버튼
  'btn-prev':        { ko: '이전', en: 'Back', ja: '戻る' },
  'btn-next':        { ko: '다음 단계', en: 'Next', ja: '次へ' },
  'btn-gen':         { ko: 'AI 생성 시작', en: 'Start AI Generation', ja: 'AI生成スタート' },
  'btn-regen':       { ko: '재생성', en: 'Regenerate', ja: '再生成' },
  'btn-download':    { ko: '다운로드', en: 'Download', ja: 'ダウンロード' },
  'btn-download-all':{ ko: '전체 다운로드', en: 'Download All', ja: '全てダウンロード' },
  // 업로드 슬롯
  'slot-top':        { ko: '상의', en: 'Top', ja: 'トップス' },
  'slot-bottom':     { ko: '하의', en: 'Bottom', ja: 'ボトムス' },
  'slot-full':       { ko: '전체(원피스/세트)', en: 'Full Outfit', ja: '全身(ワンピース/セット)' },
  'slot-hint':       { ko: '이미지를 드래그하거나 클릭하여 업로드', en: 'Drag & drop or click to upload', ja: 'ドラッグ＆ドロップまたはクリックしてアップロード' },
  // 생성 화면
  'gen-loading':     { ko: '모델 불러오는 중...', en: 'Loading models...', ja: 'モデルを読み込み中...' },
  'bg-loading':      { ko: '배경 불러오는 중...', en: 'Loading backgrounds...', ja: '背景を読み込み中...' },
  'gen-status-init': { ko: '시작 중...', en: 'Starting...', ja: '開始中...' },
  // 결제 패널
  'charge-title':    { ko: '크레딧 충전', en: 'Top Up Credits', ja: 'クレジットチャージ' },
  'charge-current':  { ko: '현재 보유 크레딧', en: 'Current Credits', ja: '現在のクレジット' },
  'pkg-popular':     { ko: '인기', en: 'Popular', ja: '人気' },
  'pkg-btn':         { ko: '패키지를 선택하세요', en: 'Select a package', ja: 'パッケージを選択' },
  'pkg-11':          { ko: '이미지 <strong style="color:#3182F6;">11장</strong> 다운로드 가능', en: 'Download up to <strong style="color:#3182F6;">11 images</strong>', ja: '<strong style="color:#3182F6;">11枚</strong>ダウンロード可能' },
  'pkg-25':          { ko: '이미지 <strong style="color:#1B64DA;">25장</strong> 다운로드 가능', en: 'Download up to <strong style="color:#1B64DA;">25 images</strong>', ja: '<strong style="color:#1B64DA;">25枚</strong>ダウンロード可能' },
  'pkg-44':          { ko: '이미지 <strong style="color:#3182F6;">44장</strong> 다운로드 가능', en: 'Download up to <strong style="color:#3182F6;">44 images</strong>', ja: '<strong style="color:#3182F6;">44枚</strong>ダウンロード可能' },
  'pkg-bonus15':     { ko: '✨ 기본 대비 15% 더 받기', en: '✨ 15% more than basic', ja: '✨ 基本より15%お得' },
  'pkg-bonus33':     { ko: '🚀 기본 대비 33% 더 받기', en: '🚀 33% more than basic', ja: '🚀 基本より33%お得' },
  // 로그인/회원가입
  'login-title':     { ko: '로그인', en: 'Sign In', ja: 'ログイン' },
  'signup-title':    { ko: '회원가입', en: 'Create Account', ja: 'アカウント作成' },
  'signupBtn':       { ko: '가입하고 무료 시작 🎁', en: 'Sign Up Free 🎁', ja: '無料で登録 🎁' },
  'agree-all':       { ko: '전체 동의', en: 'Agree to All', ja: '全て同意' },
  'agree-privacy':   { ko: '개인정보처리방침 동의 (필수)', en: 'Privacy Policy (Required)', ja: 'プライバシーポリシーに同意 (必須)' },
  'agree-marketing': { ko: '프로모션 이메일 수신 동의 (선택)', en: 'Marketing Emails (Optional)', ja: 'プロモーションメール受信 (任意)' },
  // 대시보드
  'dash-title':      { ko: '대시보드', en: 'Dashboard', ja: 'ダッシュボード' },
  'dash-credits':    { ko: '보유 크레딧', en: 'Your Credits', ja: '保有クレジット' },
  'dash-history':    { ko: '생성 내역', en: 'Generation History', ja: '生成履歴' },
  'dash-no-history': { ko: '생성 내역이 없습니다', en: 'No generation history', ja: '生成履歴がありません' },
};

function applyStaticI18n() {
  const lang = _locale;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    const map = STATIC_I18N[key];
    if (!map) return;
    const text = map[lang] || map['en'] || '';
    // placeholder 속성인지 체크
    if (el.hasAttribute('placeholder')) {
      el.setAttribute('placeholder', text);
    } else {
      el.innerHTML = text;
    }
  });
}

// ─────────────────────────────────────────────────────────
// GLOBAL STATE
// ─────────────────────────────────────────────────────────
const AppState = {
  currentStep: 1,

  // ── 다중 의류 업로드 (신규) ──
  // clothingItems: [{ file, dataUrl, category, label, classifying }]
  clothingItems: [],

  // 레거시 단일 필드 (하위 호환 — generation 요청 시 clothingItems로 대체됨)
  uploadedFile: null,
  uploadedImageUrl: null,

  selectedModel: null,     // { id, name, description, gender, ... }
  selectedBg: null,        // { id, name, category, mood, bgDesc }
  genOptions: {
    ratio: '9:16',
    resolution: 'HD',
    pose_type: '전신',
    pose: '정면',
  },
  generatedImages: [],
  isGenerating: false,
  currentJobId: null,
  lastJobId: null,        // 이미지 URL 저장용 (save-images API)
  pollInterval: null,
  user: null,

  // 재생성 관련
  regenCount: 0,          // 현재 재생성 횟수 (최대 3회)
  lastGenParams: null,    // 마지막 생성에 사용된 파라미터 (재생성용)

  // API 로드된 데이터
  allModels: [],
  filteredModels: [],
  allBackgrounds: [],
  filteredBackgrounds: [],
};

const SAMPLE_PROJECTS = [
  { id: 'p1', name: '2024 S/S 룩북', status: 'done', images: 8, created: '2024-03-15', color: '#FF6B9D', icon: '👗' },
  { id: 'p2', name: '캐주얼 티셔츠 컷', status: 'done', images: 4, created: '2024-03-12', color: '#3182F6', icon: '👕' },
  { id: 'p3', name: '데님 라인 촬영', status: 'processing', images: 0, created: '2024-03-10', color: '#3B82F6', icon: '👖' },
  { id: 'p4', name: '원피스 봄 컬렉션', status: 'draft', images: 0, created: '2024-03-08', color: '#00D4AA', icon: '👘' },
];

// ─────────────────────────────────────────────────────────
// INITIALIZATION
// ─────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // /ghostcut 화면 깜빡임 방지: initLocale()/verifySession()의 네트워크 왕복을
  // 기다리면 그 사이 서버가 내려준 원본(모델컷 step-1) 화면이 잠깐 보였다 사라진다.
  // DOM이 준비되자마자(네트워크 대기 없이) 즉시 UI를 바꿔 깜빡임을 없앤다.
  if (window.location.pathname === '/ghostcut') initGhostCutUI();
  initLocale().then(() => initPage());
});

function initPage() {
  const path = window.location.pathname;
  initNavbar();
  // 모바일 OAuth 리다이렉트 콜백 결과 먼저 처리
  checkOAuthRedirectResult();
  // /ghostcut의 UI 교체는 DOMContentLoaded 시점에 이미 실행됨(위 참고) — 여기서는 생략
  // 모든 페이지에서 세션 복원 (자동 로그인)
  verifySession().then(() => {
    // ezlook-techpack이 로그인 전용 팝업으로 이 페이지(/)를 열었을 때 —
    // 이미 로그인되어 있으면 바로 핸드오프하고 창을 닫고, 아니면 로그인 모달만 띄운다.
    // 생성기 초기화(initGenerator) 등 나머지 작업은 이 팝업 창에서는 불필요하다.
    if (_isTechpackPopup()) {
      const existingToken = localStorage.getItem('lookbook_token');
      if (existingToken) {
        _completeTechpackPopupLogin(existingToken).then((ok) => { if (!ok) openModal('loginModal'); });
      } else {
        openModal('loginModal');
      }
      return;
    }
    if (path === '/' || path === '') {
      // 2026-09-02: 생성기 앱이 새 홈(/)이 됨 — 기존 마케팅 랜딩은 /about으로 이동
      initGenerator();
      // /about의 "데스크톱에 추가" 버튼이 여기로 리다이렉트시킨 뒤 설치를 이어감 —
      // 설치(또는 브라우저의 "바로가기 만들기" 폴백) 시점의 현재 문서가 항상 /(생성기)가
      // 되도록 보장해, 설치된 앱이 /about이 아닌 /로 열리게 한다.
      if (new URLSearchParams(location.search).get('install') === '1') {
        history.replaceState(null, '', '/');
        setTimeout(() => installPWA(), 600);
      }
    } else if (path === '/dashboard') {
      initDashboard();
    } else if (path === '/about') {
      // Landing — 새로고침 시 항상 최상단에서 시작 (모바일 스크롤 위치 복원 방지)
      window.scrollTo(0, 0);
      // Landing — verifySession 후 UI만 업데이트됨
      initHomeShowcase();
      initHomeFeatureBgs();
      initHowtoVideos();
    } else if (path === '/ghostcut') {
      // UI 교체는 위에서 이미 완료됨 — 로그인 상태 확인 후 필요한 이전 작업만 재개
      resumePendingGeneration();
      resumePendingVideoJob();
    }
  });
}

// ─────────────────────────────────────────────────────────
// PWA 설치 (데스크톱/홈 화면에 추가)
// beforeinstallprompt는 Chrome/Edge(Windows·Mac)에서만 발생 — Safari/Firefox는
// 자체 브라우저 메뉴로만 설치 가능해 installPWA()가 안내 토스트로 대체된다.
// ─────────────────────────────────────────────────────────
let deferredInstallPrompt = null;

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/static/sw.js').catch(() => {});
  });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  showToast('데스크톱에 추가되었습니다', 'success');
});

async function installPWA() {
  if (window.matchMedia('(display-mode: standalone)').matches) {
    showToast('이미 앱으로 실행 중이에요', 'info');
    return;
  }
  if (!deferredInstallPrompt) {
    showToast('Chrome 브라우저 메뉴(⋮) → "EZlook 설치"에서 추가할 수 있어요', 'info', 6000);
    return;
  }
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
}

// 데스크톱 앱(standalone)으로 실행될 때 창 너비를 앱 레이아웃(#gapp-panel 최대
// 480px)에 정확히 맞춰 고정 — 기본 설치 창 크기가 마케팅 페이지 기준이라 좁은 앱
// 내용 옆에 빈 여백(회색 거터)이 남던 문제를 보정한다. 세션당 1회만 적용(내부
// 페이지 이동 때마다 창이 계속 리사이즈되는 것을 방지).
if (window.matchMedia('(display-mode: standalone)').matches && !sessionStorage.getItem('ezlook_win_sized')) {
  try {
    window.resizeTo(480, 860);
    sessionStorage.setItem('ezlook_win_sized', '1');
  } catch (e) {}
}

// ─────────────────────────────────────────────────────────
// NAVBAR
// ─────────────────────────────────────────────────────────
function initNavbar() {
  const navbar = document.getElementById('navbar');
  if (!navbar) return;
  window.addEventListener('scroll', () => {
    navbar.classList.toggle('scrolled', window.scrollY > 20);
  });
}

// ─────────────────────────────────────────────────────────
// 홈페이지 히어로 쇼케이스 캐러셀 (관리자 업로드 이미지 자동 롤링)
// ─────────────────────────────────────────────────────────
async function initHomeShowcase() {
  const wrap = document.getElementById('heroShowcase');
  const img = document.getElementById('heroShowcaseImg');
  const placeholder = document.getElementById('heroShowcasePlaceholder');
  if (!wrap || !img) return;
  try {
    const res = await fetch('/api/home/showcase');
    const data = await res.json();
    const images = (data.images || []).map(i => i.imageBase64);
    if (!images.length) return; // 등록된 이미지 없으면 플레이스홀더 유지
    let idx = 0;
    const show = (i) => {
      img.style.opacity = '0';
      setTimeout(() => {
        img.src = images[i];
        img.style.opacity = '1';
      }, 300);
    };
    img.style.display = 'block';
    if (placeholder) placeholder.style.display = 'none';
    img.src = images[0];
    if (images.length > 1) {
      setInterval(() => {
        idx = (idx + 1) % images.length;
        show(idx);
      }, 4000);
    }
  } catch (e) {
    console.warn('히어로 쇼케이스 로딩 실패:', e);
  }
}

// ─────────────────────────────────────────────────────────
// 홈페이지 기능 소개 박스 배경 이미지 (관리자 업로드, 슬롯별 1장)
// ─────────────────────────────────────────────────────────
async function initHomeFeatureBgs() {
  const cards = document.querySelectorAll('#features .feature-card[data-feature-slot]');
  if (!cards.length) return;
  try {
    const res = await fetch('/api/home/feature-bgs');
    const data = await res.json();
    const bgs = data.backgrounds || {};
    cards.forEach(card => {
      const slot = card.getAttribute('data-feature-slot');
      const bg = bgs[slot];
      if (bg) {
        card.style.backgroundImage = `linear-gradient(rgba(0,0,0,0.55),rgba(0,0,0,0.55)), url(${bg})`;
        card.style.backgroundSize = 'cover';
        card.style.backgroundPosition = 'center 20%';
        card.classList.add('feature-card--has-bg');
      }
    });
  } catch (e) {
    console.warn('기능 박스 배경 로딩 실패:', e);
  }
}

// ─────────────────────────────────────────────────────────
// 이용방법 섹션 9:16 소개 영상 (관리자 업로드, 슬롯별 1개)
// ─────────────────────────────────────────────────────────
async function initHowtoVideos() {
  const boxes = document.querySelectorAll('.howto-video-box[data-howto-video-slot]');
  if (!boxes.length) return;
  try {
    const res = await fetch('/api/home/howto-videos');
    const data = await res.json();
    const videos = data.videos || {};
    boxes.forEach(box => {
      const slot = box.getAttribute('data-howto-video-slot');
      const src = videos[slot];
      const video = box.querySelector('video');
      if (src && video) {
        video.src = src;
        box.classList.add('howto-video-box--has-video');
      }
    });
  } catch (e) {
    console.warn('이용방법 영상 로딩 실패:', e);
  }
}

// ─────────────────────────────────────────────────────────
// 생성 대기 중 패션 뉴스 로테이터 (지루함 방지)
// ─────────────────────────────────────────────────────────
let _fashionNewsList = null;
let _fashionNewsFetching = null;
let _newsRotateTimer = null;
let _newsRotateIdx = 0;
let _newsRotateContainerId = null;

async function _loadFashionNews() {
  if (_fashionNewsList) return _fashionNewsList;
  if (_fashionNewsFetching) return _fashionNewsFetching;
  _fashionNewsFetching = fetch('/api/fashion-news')
    .then(res => res.json())
    .then(data => { _fashionNewsList = data.news || []; return _fashionNewsList; })
    .catch(e => { console.warn('패션 뉴스 로딩 실패:', e); _fashionNewsList = []; return _fashionNewsList; })
    .finally(() => { _fashionNewsFetching = null; });
  return _fashionNewsFetching;
}

function _renderNewsItem(containerId) {
  const container = document.getElementById(containerId);
  if (!container || !_fashionNewsList || !_fashionNewsList.length) return;
  const item = _fashionNewsList[_newsRotateIdx % _fashionNewsList.length];
  _newsRotateIdx++;
  container.innerHTML =
    '<a class="gen-news-headline" href="' + item.link + '" target="_blank" rel="noopener noreferrer">' +
      item.title.replace(/</g, '&lt;') +
    '</a>' +
    (item.source ? '<div class="gen-news-source">' + item.source.replace(/</g, '&lt;') + '</div>' : '');
}

async function startNewsRotator(containerId) {
  stopNewsRotator();
  _newsRotateContainerId = containerId;
  _newsRotateIdx = 0;
  const list = await _loadFashionNews();
  // 로테이터 시작 사이 다른 컨테이너로 전환됐으면 무시
  if (_newsRotateContainerId !== containerId || !list.length) return;
  const container = document.getElementById(containerId);
  if (!container) return;
  container.style.display = '';
  const heading = document.getElementById(containerId + 'Heading');
  if (heading) heading.style.display = '';
  _renderNewsItem(containerId);
  _newsRotateTimer = setInterval(() => _renderNewsItem(containerId), 6000);
}

function stopNewsRotator() {
  if (_newsRotateTimer) { clearInterval(_newsRotateTimer); _newsRotateTimer = null; }
  if (_newsRotateContainerId) {
    const container = document.getElementById(_newsRotateContainerId);
    if (container) { container.style.display = 'none'; container.innerHTML = ''; }
    const heading = document.getElementById(_newsRotateContainerId + 'Heading');
    if (heading) heading.style.display = 'none';
  }
  _newsRotateContainerId = null;
}

// ─────────────────────────────────────────────────────────
// 이미지 생성 로딩화면 하단 영상 슬롯 — 관리자 등록 영상을 순서대로 반복재생
// ─────────────────────────────────────────────────────────
let _genLoadingVideoList = null;
let _genLoadingVideoEls = [];
let _genLoadingVideoIdx = 0;

async function _loadGenLoadingVideoList() {
  if (_genLoadingVideoList) return _genLoadingVideoList;
  try {
    const res = await fetch('/api/gen-loading-videos');
    const data = await res.json();
    const videos = data.videos || {};
    _genLoadingVideoList = [1, 2, 3, 4, 5].map(s => videos[s]).filter(Boolean);
  } catch (e) {
    console.warn('생성 로딩화면 영상 로딩 실패:', e);
    _genLoadingVideoList = [];
  }
  return _genLoadingVideoList;
}

// 영상마다 별도 <video> 엘리먼트를 미리 만들어 동시에 로딩해두고, 전환 시에는
// src를 바꾸는 대신 opacity 크로스페이드로 겹쳐 보여준다 — src 교체 시 발생하던
// 블랙 프레임(깜빡임) 없이 전환된다.
async function startGenLoadingVideoPlaylist() {
  const player = document.getElementById('genLoadingVideoPlayer');
  if (!player) return;
  const list = await _loadGenLoadingVideoList();
  if (!list.length) { player.style.display = 'none'; player.innerHTML = ''; return; }

  player.style.display = '';
  // 이미지 생성 로딩화면의 영상생성 홍보 미리보기는 실제 영상(세로 9:16)이 아니라
  // 박스 폭 공백을 줄이기 위해 4:3 세로형으로 재생한다 — 실제 영상 생성 결과물의
  // 비율과는 무관(결과물은 그대로 세로형 유지).
  player.classList.add('gc-4x3');
  player.innerHTML = '';
  _genLoadingVideoIdx = 0;
  _genLoadingVideoEls = list.map((src, i) => {
    const v = document.createElement('video');
    v.src = src;
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.loop = list.length === 1; // 영상이 1개뿐이면 네이티브 반복재생 사용
    if (i === 0) v.classList.add('active');
    player.appendChild(v);
    return v;
  });
  if (list.length > 1) _genLoadingVideoEls[0].onended = _advanceGenLoadingVideo;
  _genLoadingVideoEls[0].play().catch(() => {});
}

function _advanceGenLoadingVideo() {
  const els = _genLoadingVideoEls;
  if (!els || els.length <= 1) return;
  const current = els[_genLoadingVideoIdx];
  const nextIdx = (_genLoadingVideoIdx + 1) % els.length;
  const next = els[nextIdx];
  current.onended = null;
  current.classList.remove('active');
  next.currentTime = 0;
  next.classList.add('active');
  next.onended = _advanceGenLoadingVideo;
  next.play().catch(() => {});
  _genLoadingVideoIdx = nextIdx;
  setTimeout(() => { current.pause(); }, 450); // 크로스페이드가 끝난 뒤 이전 영상 정지(리소스 절약)
}

function stopGenLoadingVideoPlaylist() {
  const player = document.getElementById('genLoadingVideoPlayer');
  if (player) { player.style.display = 'none'; player.innerHTML = ''; }
  _genLoadingVideoEls.forEach(v => { v.onended = null; v.pause(); });
  _genLoadingVideoEls = [];
  _genLoadingVideoIdx = 0;
}

// ─────────────────────────────────────────────────────────
// 누끼컷 로딩화면 하단 이미지 슬롯 — 모델컷과 완전히 별도 관리되는 이미지 풀
// (같은 #genLoadingVideoPlayer DOM을 재사용하되, /api/gc-loading-images에서
//  받아온 이미지 목록으로 슬라이드 전환한다 — 위 모델컷 영상 함수들은 건드리지 않음)
// ⚠️ 2026-08-23: 기존 영상 재생 방식에서 이미지 슬라이드쇼로 전환됨
// ─────────────────────────────────────────────────────────
let _gcLoadingImageList = null;
let _gcLoadingImageEls = [];
let _gcLoadingImageIdx = 0;
let _gcLoadingImageTimer = null;
const GC_LOADING_IMAGE_INTERVAL_MS = 4000;

async function _loadGcLoadingImageList() {
  if (_gcLoadingImageList) return _gcLoadingImageList;
  try {
    const res = await fetch('/api/gc-loading-images');
    const data = await res.json();
    const images = data.images || {};
    _gcLoadingImageList = [1, 2, 3, 4, 5].map(s => images[s]).filter(Boolean);
  } catch (e) {
    console.warn('누끼컷 로딩화면 이미지 로딩 실패:', e);
    _gcLoadingImageList = [];
  }
  return _gcLoadingImageList;
}

async function startGcLoadingImageSlideshow() {
  const player = document.getElementById('genLoadingVideoPlayer');
  if (!player) return;
  const list = await _loadGcLoadingImageList();
  if (!list.length) { player.style.display = 'none'; player.innerHTML = ''; return; }

  player.style.display = '';
  player.classList.add('gc-4x3'); // 누끼컷 샘플은 세로(9:16) 대신 4:3 세로형으로 표시
  player.innerHTML = '';
  _gcLoadingImageIdx = 0;
  _gcLoadingImageEls = list.map((src, i) => {
    const img = document.createElement('img');
    img.src = src;
    img.alt = '';
    if (i === 0) img.classList.add('active');
    player.appendChild(img);
    return img;
  });
  if (list.length > 1) {
    if (_gcLoadingImageTimer) clearInterval(_gcLoadingImageTimer);
    _gcLoadingImageTimer = setInterval(_advanceGcLoadingImage, GC_LOADING_IMAGE_INTERVAL_MS);
  }
}

function _advanceGcLoadingImage() {
  const els = _gcLoadingImageEls;
  if (!els || els.length <= 1) return;
  const current = els[_gcLoadingImageIdx];
  const nextIdx = (_gcLoadingImageIdx + 1) % els.length;
  const next = els[nextIdx];
  current.classList.remove('active');
  next.classList.add('active');
  _gcLoadingImageIdx = nextIdx;
}

function stopGcLoadingImageSlideshow() {
  const player = document.getElementById('genLoadingVideoPlayer');
  if (player) { player.style.display = 'none'; player.innerHTML = ''; }
  if (_gcLoadingImageTimer) { clearInterval(_gcLoadingImageTimer); _gcLoadingImageTimer = null; }
  _gcLoadingImageEls = [];
  _gcLoadingImageIdx = 0;
}

// ─────────────────────────────────────────────────────────
// TOAST NOTIFICATIONS
// ─────────────────────────────────────────────────────────
function showToast(message, type = 'info', duration = 4000) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <span class="toast-dot"></span>
    <span style="flex:1;">${message}</span>
    <button onclick="this.parentElement.remove()" style="background:none;border:none;cursor:pointer;font-size:20px;padding:0;margin-left:4px;line-height:1;">×</button>
  `;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(100%)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// ─────────────────────────────────────────────────────────
// MODALS
// ─────────────────────────────────────────────────────────
function openModal(id) {
  const modal = document.getElementById(id);
  if (modal) {
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
  }
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) {
    modal.classList.remove('active');
    document.body.style.overflow = '';
  }
}

// ─────────────────────────────────────────────────────────
// 가입 축하 크레딧 안내 팝업 — 2026-12-16 사용자 지시. 신규 가입 직후에만 호출
// (handleSignup/handleOAuthSuccess/checkOAuthRedirectResult의 isNewUser 분기).
// 모든 페이지 템플릿에 중복으로 넣지 않도록, 모달 DOM 자체를 여기서 동적으로
// 만들어 body에 붙인다 — 기존 .modal-overlay/.modal-box 스타일을 그대로 재사용.
// ─────────────────────────────────────────────────────────
// 선물상자 터지는 연출 — 1회만 <style>을 주입해두고(이미 있으면 재사용), 'bursting'
// 클래스 토글만으로 애니메이션을 재생한다. 컨페티는 매번 새로 생성 후 재생이 끝나면 제거.
function _ensureSignupGiftStyle() {
  if (document.getElementById('signupGiftStyle')) return;
  const style = document.createElement('style');
  style.id = 'signupGiftStyle';
  style.textContent =
    '@keyframes signupGiftBoxBurst { 0%{transform:scale(1) rotate(0deg);opacity:1;} 35%{transform:scale(1.35) rotate(-12deg);opacity:1;} 100%{transform:scale(.2) rotate(14deg);opacity:0;} }' +
    '@keyframes signupGiftResultPop { 0%{transform:scale(.3);opacity:0;} 60%{transform:scale(1.18);opacity:1;} 100%{transform:scale(1);opacity:1;} }' +
    '@keyframes signupGiftConfettiBurst { 0%{transform:translate(-50%,-50%) translate(0,0) scale(1) rotate(0deg);opacity:1;} 100%{transform:translate(-50%,-50%) translate(var(--tx),var(--ty)) scale(.5) rotate(var(--rot));opacity:0;} }' +
    '.signup-gift-emoji-wrap{position:relative;display:inline-block;width:60px;height:50px;margin-bottom:12px;}' +
    '.signup-gift-emoji-wrap span{position:absolute;top:0;left:0;width:100%;font-size:44px;line-height:50px;}' +
    '#signupGiftResult{opacity:0;}' +
    '.signup-gift-emoji-wrap.bursting #signupGiftEmoji{animation:signupGiftBoxBurst .45s ease forwards;}' +
    '.signup-gift-emoji-wrap.bursting #signupGiftResult{animation:signupGiftResultPop .4s ease .28s forwards;}' +
    '.signup-gift-confetti{position:absolute;top:50%;left:50%;font-size:18px;pointer-events:none;animation:signupGiftConfettiBurst .7s ease-out forwards;}';
  document.head.appendChild(style);
}

// 2026-12-16 사용자 지시 — 가입 선물 팝업 폰트를 HG굴림꼬딕씨(웹폰트 임베드 불가,
// 배포 제한 폰트)와 비슷한 둥근고딕 느낌의 Jua(주아체, Google Fonts 무료 웹폰트)로
// 교체. 1회만 <link> 주입 — 이미 있으면 재사용.
function _ensureSignupGiftFont() {
  if (document.getElementById('signupGiftFontLink')) return;
  const link = document.createElement('link');
  link.id = 'signupGiftFontLink';
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Jua&display=swap';
  document.head.appendChild(link);
}

function _burstSignupGiftBox() {
  const wrap = document.getElementById('signupGiftEmojiWrap');
  if (!wrap) return;
  _ensureSignupGiftStyle();
  wrap.querySelectorAll('.signup-gift-confetti').forEach((el) => el.remove());
  wrap.classList.add('bursting');
  const particles = ['✨', '🎉', '💙', '⭐'];
  const count = 10;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = 'signup-gift-confetti';
    p.textContent = particles[i % particles.length];
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const dist = 46 + Math.random() * 34;
    p.style.setProperty('--tx', Math.cos(angle) * dist + 'px');
    p.style.setProperty('--ty', Math.sin(angle) * dist + 'px');
    p.style.setProperty('--rot', (Math.random() * 360 - 180) + 'deg');
    wrap.appendChild(p);
    setTimeout(() => p.remove(), 750);
  }
}

function claimSignupGiftModal() {
  _burstSignupGiftBox();
  const btn = document.getElementById('signupGiftClaimBtn');
  const expiryEl = document.getElementById('signupGiftExpiry');
  if (expiryEl) {
    expiryEl.textContent = '크레딧 지급이 완료되었습니다.';
    expiryEl.style.fontWeight = '700';
    expiryEl.style.color = 'var(--text-primary)';
  }
  if (btn) {
    btn.textContent = '확인';
    btn.setAttribute('onclick', "closeModal('signupGiftModal')");
  }
}

function showSignupGiftModal(user) {
  try {
    if (!user) return;
    const isBfm = user.referrer === 'BFM회원';
    const credits = Number(user.credits || 0);

    _ensureSignupGiftFont();
    let modal = document.getElementById('signupGiftModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'signupGiftModal';
      modal.className = 'modal-overlay';
      modal.style.zIndex = '10200';
      modal.innerHTML =
        '<div class="modal-box" style="max-width:360px;text-align:center;padding:40px 28px 28px;font-family:\'Jua\',\'Pretendard\',-apple-system,sans-serif;">' +
          '<button class="modal-close" onclick="closeModal(\'signupGiftModal\')"><i class="fas fa-times"></i></button>' +
          '<div class="signup-gift-emoji-wrap" id="signupGiftEmojiWrap">' +
            '<span id="signupGiftEmoji">🎁</span>' +
            '<span id="signupGiftResult">🎉</span>' +
          '</div>' +
          '<div class="modal-title" id="signupGiftTitle" style="margin-bottom:14px;font-weight:700;"></div>' +
          '<div style="font-size:34px;font-weight:700;color:#3182F6;margin:4px 0 10px;" id="signupGiftAmount"></div>' +
          '<div class="modal-subtitle" style="margin-bottom:28px;font-weight:400;" id="signupGiftExpiry"></div>' +
          '<button type="button" class="btn btn-primary btn-full btn-lg" id="signupGiftClaimBtn" onclick="claimSignupGiftModal()">선물받기</button>' +
        '</div>';
      document.body.appendChild(modal);
    }

    // 재사용 시(이론상 한 세션에 한 번만 뜨지만 방어적으로) 버튼/문구/터짐 연출을 초기 상태로 되돌린다.
    const btn = document.getElementById('signupGiftClaimBtn');
    const emojiWrap = document.getElementById('signupGiftEmojiWrap');
    if (emojiWrap) {
      emojiWrap.classList.remove('bursting');
      emojiWrap.querySelectorAll('.signup-gift-confetti').forEach((el) => el.remove());
    }
    const amountEl = document.getElementById('signupGiftAmount');
    const expiryEl = document.getElementById('signupGiftExpiry');
    const titleEl = document.getElementById('signupGiftTitle');
    const emojiEl = document.getElementById('signupGiftEmoji');
    const resultEl = document.getElementById('signupGiftResult');

    if (user.noSignupBonus) {
      // 삭제 후 재가입한 이메일 — 2026-12-16 사용자 지시로 크레딧 미지급 설명 문구는
      // 삭제하고 환영 메시지만 노출. 선물받기/터짐 연출은 건너뛴다(줄 게 없으므로).
      emojiEl.textContent = '👋';
      resultEl.textContent = '👋';
      titleEl.textContent = '다시 오셔서 반가워요';
      amountEl.style.display = 'none';
      expiryEl.style.display = 'none';
      btn.textContent = '확인';
      btn.setAttribute('onclick', "closeModal('signupGiftModal')");
      openModal('signupGiftModal');
      return;
    }

    emojiEl.textContent = '🎁';
    resultEl.textContent = '🎉';
    amountEl.style.display = '';
    btn.textContent = '선물받기';
    btn.setAttribute('onclick', 'claimSignupGiftModal()');

    titleEl.textContent = isBfm ? 'BFM회원 특별 가입 선물' : '가입을 환영해요!';
    amountEl.textContent = credits.toLocaleString() + ' 크레딧 지급';

    const expiresAt = user.signupBonusExpiresAt ? new Date(user.signupBonusExpiresAt) : null;
    expiryEl.style.display = '';
    expiryEl.style.fontWeight = '400';
    expiryEl.style.color = '';
    if (expiresAt && !isNaN(expiresAt.getTime())) {
      const y = expiresAt.getFullYear();
      const m = String(expiresAt.getMonth() + 1).padStart(2, '0');
      const d = String(expiresAt.getDate()).padStart(2, '0');
      expiryEl.textContent = y + '.' + m + '.' + d + '까지 사용 가능 (가입일로부터 14일, 미사용분은 이후 소멸돼요)';
    } else {
      expiryEl.textContent = '가입을 축하하는 크레딧이에요';
    }

    openModal('signupGiftModal');
  } catch (e) {}
}

function switchModal(from, to) {
  closeModal(from);
  setTimeout(() => openModal(to), 150);
}

// ─────────────────────────────────────────────────────────
// 리뷰 작성 후 20% 크레딧 환급 — 2026-12-23 사용자 지시. 사이트 전체 결제(payment_logs
// status='paid') 중 아직 리뷰 보상을 받지 않은 가장 최근 결제가 있으면, 상단 유저
// 아바타(#navUserAvatar) 앞에 현금 아이콘을 띄운다. 모든 페이지 헤더에 #navUserArea/
// #navUserAvatar가 공통 id로 중복돼 있어(admin 링크 주입과 동일한 패턴), 페이지마다
// 손대지 않고 verifySession() 이후 한 번만 호출하면 어디서든 동작한다.
// ─────────────────────────────────────────────────────────
let _reviewRewardState = null; // { orderId, amount, rewardCredits, daysLeft }

function _ensureReviewRewardStyle() {
  if (document.getElementById('reviewRewardStyle')) return;
  const style = document.createElement('style');
  style.id = 'reviewRewardStyle';
  style.textContent =
    '@keyframes reviewRewardPop { 0%{transform:scale(0);opacity:0;} 60%{transform:scale(1.2);opacity:1;} 100%{transform:scale(1);opacity:1;} }' +
    '@keyframes reviewRewardPulse { 0%{box-shadow:0 0 0 0 rgba(255,167,38,.55);} 70%{box-shadow:0 0 0 9px rgba(255,167,38,0);} 100%{box-shadow:0 0 0 0 rgba(255,167,38,0);} }' +
    '#reviewRewardIcon{position:relative;width:30px;height:30px;border-radius:50%;background:linear-gradient(135deg,#FFD66B,#FFA726);display:flex;align-items:center;justify-content:center;font-size:15px;cursor:pointer;margin-right:6px;flex-shrink:0;user-select:none;' +
      'animation:reviewRewardPop .4s cubic-bezier(.34,1.56,.64,1) both, reviewRewardPulse 1.4s ease-out .4s 2;}' +
    '#reviewRewardIcon:hover{filter:brightness(1.06);}' +
    '#reviewRewardBadge{position:absolute;top:-5px;right:-6px;min-width:17px;height:15px;padding:0 3px;border-radius:999px;background:#FF4D4F;border:2px solid #fff;color:#fff;font-size:9px;font-weight:800;line-height:11px;text-align:center;box-sizing:border-box;}';
  document.head.appendChild(style);
}

async function checkReviewReward() {
  try {
    const token = localStorage.getItem('lookbook_token');
    if (!token) { _removeReviewRewardIcon(); return; }
    const res = await fetch('/api/review-reward/pending', { headers: { 'X-Session-Token': token } });
    const data = await res.json();
    if (data && data.success && data.pending) {
      _reviewRewardState = { orderId: data.orderId, amount: data.amount, rewardCredits: data.rewardCredits, daysLeft: data.daysLeft };
      _showReviewRewardIcon();
      showToast('💰 20% 적립 가능 기간이 ' + data.daysLeft + '일 남았어요', 'info', 4000);
    } else {
      _reviewRewardState = null;
      _removeReviewRewardIcon();
    }
  } catch (e) { /* ignore */ }
}

function _removeReviewRewardIcon() {
  const el = document.getElementById('reviewRewardIcon');
  if (el) el.remove();
}

function _showReviewRewardIcon() {
  const area = document.getElementById('navUserArea');
  const avatar = document.getElementById('navUserAvatar');
  if (!area || !avatar) return;
  const existing = document.getElementById('reviewRewardIcon');
  if (existing) existing.remove(); // 다시 만들어서 등장 애니메이션을 재생
  _ensureReviewRewardStyle();
  const daysLeft = _reviewRewardState ? _reviewRewardState.daysLeft : null;
  const icon = document.createElement('div');
  icon.id = 'reviewRewardIcon';
  icon.title = (daysLeft != null ? '20% 적립 가능 기간이 ' + daysLeft + '일 남았어요 · ' : '') + '리뷰 작성하고 20% 크레딧 받기';
  icon.textContent = '💰';
  icon.onclick = openReviewRewardModal;
  if (daysLeft != null) {
    const badge = document.createElement('span');
    badge.id = 'reviewRewardBadge';
    badge.textContent = 'D-' + daysLeft;
    icon.appendChild(badge);
  }
  area.insertBefore(icon, avatar);
}

function _ensureReviewRewardModal() {
  if (document.getElementById('reviewRewardModal')) return;
  const modal = document.createElement('div');
  modal.id = 'reviewRewardModal';
  modal.className = 'modal-overlay';
  modal.style.zIndex = '10200';
  modal.innerHTML =
    '<div class="modal-box" style="max-width:420px;">' +
      '<button class="modal-close" onclick="closeModal(\'reviewRewardModal\')"><i class="fas fa-times"></i></button>' +
      '<div id="reviewRewardFormWrap">' +
        '<div style="font-size:32px;text-align:center;margin-bottom:6px;">💰</div>' +
        '<div class="modal-title" style="text-align:center;margin-bottom:6px;">리뷰 작성하고 크레딧 받기</div>' +
        '<div style="text-align:center;font-size:13px;color:var(--text-muted);margin-bottom:18px;line-height:1.6;">' +
          'EZlook을 사용한 후기를 블로그·SNS에 작성하고 URL을 남겨주시면,<br/>AI 확인 후 이번 결제 금액의 20%를 크레딧으로 바로 적립해드려요.' +
        '</div>' +
        '<div style="background:var(--primary-bg,#E8F3FF);border-radius:12px;padding:12px 16px;margin-bottom:16px;text-align:center;">' +
          '<span style="font-size:12px;color:var(--text-muted);">적립 예정 크레딧</span><br/>' +
          '<span id="reviewRewardAmount" style="font-size:20px;font-weight:800;color:#3182F6;"></span>' +
        '</div>' +
        '<div class="form-group">' +
          '<input type="url" class="form-input" id="reviewRewardUrl" placeholder="리뷰가 작성된 글 URL (https://...)" />' +
        '</div>' +
        '<div id="reviewRewardError" class="auth-message error" role="alert" style="display:none;"><span class="auth-msg-icon">❌</span><span id="reviewRewardErrorText"></span></div>' +
        '<button type="button" class="btn btn-primary btn-full btn-lg" id="reviewRewardSubmitBtn" onclick="submitReviewReward()" style="margin-top:4px;">확인</button>' +
      '</div>' +
      '<div id="reviewRewardDoneWrap" style="display:none;text-align:center;padding:20px 0 4px;">' +
        '<div style="font-size:40px;margin-bottom:10px;">🎉</div>' +
        '<div class="modal-title" style="margin-bottom:8px;">리뷰 감사합니다!</div>' +
        '<div id="reviewRewardDoneText" style="font-size:14px;color:var(--text-secondary);margin-bottom:22px;"></div>' +
        '<button type="button" class="btn btn-primary btn-full btn-lg" onclick="closeModal(\'reviewRewardModal\')">확인</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(modal);
}

function openReviewRewardModal() {
  if (!_reviewRewardState) return;
  _ensureReviewRewardModal();
  const reward = _reviewRewardState.rewardCredits || 0;
  document.getElementById('reviewRewardAmount').textContent = reward.toLocaleString() + ' 크레딧';
  document.getElementById('reviewRewardUrl').value = '';
  clearAuthError('reviewRewardError');
  document.getElementById('reviewRewardFormWrap').style.display = '';
  document.getElementById('reviewRewardDoneWrap').style.display = 'none';
  const btn = document.getElementById('reviewRewardSubmitBtn');
  btn.disabled = false;
  btn.textContent = '확인';
  openModal('reviewRewardModal');
}

async function submitReviewReward() {
  if (!_reviewRewardState) { closeModal('reviewRewardModal'); return; }
  const urlInput = document.getElementById('reviewRewardUrl');
  const btn = document.getElementById('reviewRewardSubmitBtn');
  const url = (urlInput.value || '').trim();
  clearAuthError('reviewRewardError');
  if (!url) {
    showAuthError('reviewRewardError', 'reviewRewardErrorText', '리뷰 URL을 입력해주세요.');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'AI가 확인 중이에요...';
  try {
    const token = localStorage.getItem('lookbook_token');
    const res = await fetch('/api/review-reward/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Token': token || '' },
      body: JSON.stringify({ orderId: _reviewRewardState.orderId, reviewUrl: url }),
    });
    const data = await res.json();
    if (data.success) {
      document.getElementById('reviewRewardFormWrap').style.display = 'none';
      document.getElementById('reviewRewardDoneWrap').style.display = '';
      document.getElementById('reviewRewardDoneText').textContent =
        '최근 결제금액의 20%(' + Number(data.rewardCredits).toLocaleString() + '크레딧)이 적립되었습니다.';
      _reviewRewardState = null;
      _removeReviewRewardIcon();
      updateUserUI({ credits: data.newBalance });
    } else {
      showAuthError('reviewRewardError', 'reviewRewardErrorText', data.message || '확인 중 문제가 발생했어요. 다시 시도해주세요.');
      btn.disabled = false;
      btn.textContent = '확인';
    }
  } catch (e) {
    showAuthError('reviewRewardError', 'reviewRewardErrorText', '네트워크 오류가 발생했어요. 다시 시도해주세요.');
    btn.disabled = false;
    btn.textContent = '확인';
  }
}

// ─────────────────────────────────────────────────────────
// ACTION PROGRESS MODAL (다운로드 / 재생성 진행 + 완료 팝업)
// ─────────────────────────────────────────────────────────
let _shareCtx = { jobId: null, idx: null, imageUrl: null };
let _kakaoJsKey = null;

function openActionProgress(text) {
  const spinner = document.getElementById('actionProgressSpinner');
  const check = document.getElementById('actionProgressCheck');
  const textEl = document.getElementById('actionProgressText');
  const share = document.getElementById('actionProgressShare');
  const closeBtn = document.getElementById('actionProgressCloseBtn');
  if (spinner) spinner.style.display = '';
  if (check) check.style.display = 'none';
  if (textEl) textEl.textContent = text;
  if (share) share.style.display = 'none';
  if (closeBtn) closeBtn.style.display = 'none';
  openModal('actionProgressModal');
}

function setActionComplete(text, opts) {
  opts = opts || {};
  const spinner = document.getElementById('actionProgressSpinner');
  const check = document.getElementById('actionProgressCheck');
  const textEl = document.getElementById('actionProgressText');
  const share = document.getElementById('actionProgressShare');
  const closeBtn = document.getElementById('actionProgressCloseBtn');
  const kakaoBtn = document.getElementById('actionProgressKakaoBtn');
  const detailCutBtn = document.getElementById('actionProgressDetailCutBtn');
  if (spinner) spinner.style.display = 'none';
  if (check) check.style.display = 'flex';
  if (textEl) textEl.textContent = text;
  if (closeBtn) closeBtn.style.display = '';
  if (opts.showShare && opts.jobId && opts.idx != null && opts.idx >= 0) {
    _shareCtx = { jobId: opts.jobId, idx: opts.idx, imageUrl: opts.imageUrl || '' };
    if (share) share.style.display = 'flex';
    if (kakaoBtn) kakaoBtn.style.display = _kakaoJsKey ? '' : 'none';
    // 누끼컷 원본 이미지 다운로드 완료 화면에서만 "디테일컷 생성하기" 바로가기 노출
    if (detailCutBtn) detailCutBtn.style.display = window.__EZLOOK_MODE__ === 'ghostcut' ? '' : 'none';
  } else if (share) {
    share.style.display = 'none';
    if (detailCutBtn) detailCutBtn.style.display = 'none';
  }
}

function goToDetailCutFromShare() {
  closeActionProgress();
  openDetailCutMenu();
}

function closeActionProgress() {
  stopNewsRotator();
  closeModal('actionProgressModal');
}

function _shareUrlFor(jobId, idx) {
  return `${location.origin}/share/${jobId}/${idx}`;
}

// 생성 이미지 배열 내 idx → 실제 저장된 image_urls 배열 내 인덱스로 변환
function getShareIndex(idx) {
  const img = AppState.generatedImages[idx];
  if (!img || !img.originalUrl) return -1;
  const realOnly = AppState.generatedImages.filter(im => im.originalUrl);
  return realOnly.indexOf(img);
}

function copyShareLink() {
  if (!_shareCtx.jobId || _shareCtx.idx == null || _shareCtx.idx < 0) {
    showToast('공유 가능한 이미지가 없습니다.', 'error');
    return;
  }
  const url = _shareUrlFor(_shareCtx.jobId, _shareCtx.idx);
  const done = () => showToast('공유 링크가 복사되었습니다. (14일간 유효)', 'success');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(done).catch(() => _fallbackCopy(url, done));
  } else {
    _fallbackCopy(url, done);
  }
}

function _fallbackCopy(text, onDone) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    onDone();
  } catch (e) {
    showToast('링크 복사에 실패했습니다.', 'error');
  }
  document.body.removeChild(ta);
}

// ─── 카카오톡 공유 SDK 로드 (JS 키가 설정된 경우에만) ───
(function loadKakaoConfig() {
  fetch('/api/config/kakao-js-key').then(r => r.json()).then(d => {
    if (d && d.key) {
      _kakaoJsKey = d.key;
      const s = document.createElement('script');
      s.src = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.2/kakao.min.js';
      s.onload = () => {
        if (window.Kakao && !Kakao.isInitialized()) Kakao.init(_kakaoJsKey);
      };
      document.head.appendChild(s);
    }
  }).catch(() => {});
})();

function shareToKakao() {
  if (!window.Kakao || !Kakao.isInitialized()) {
    showToast('카카오톡 공유 기능을 사용할 수 없습니다.', 'error');
    return;
  }
  if (!_shareCtx.jobId || _shareCtx.idx == null || _shareCtx.idx < 0) {
    showToast('공유 가능한 이미지가 없습니다.', 'error');
    return;
  }
  const shareUrl = _shareUrlFor(_shareCtx.jobId, _shareCtx.idx);
  const isGc = window.__EZLOOK_MODE__ === 'ghostcut';
  try { if (typeof gtag === 'function') gtag('event', 'share', { method: 'kakao', content_type: 'lookbook_image' }); } catch (e) {}
  Kakao.Share.sendDefault({
    objectType: 'feed',
    content: {
      title: isGc ? '상품 이미지로 누끼컷 만들기' : '상품 이미지로 모델컷 만들기',
      description: isGc ? '클릭1번으로 AI누끼컷이 무료로 만들어 진다고?' : '클릭4번으로 AI모델컷이 무료로 만들어 진다고?',
      imageUrl: _shareCtx.imageUrl,
      link: { mobileWebUrl: shareUrl, webUrl: shareUrl },
    },
    buttons: [
      { title: '나도 해보기', link: { mobileWebUrl: shareUrl, webUrl: shareUrl } },
    ],
  });
}

document.addEventListener('click', (e) => {
  if (e.target.classList.contains('modal-overlay')) {
    e.target.classList.remove('active');
    document.body.style.overflow = '';
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-overlay.active').forEach(m => {
      m.classList.remove('active');
    });
    document.body.style.overflow = '';
  }
});

// ── 생성된 이미지/영상 무단 저장 방지 — 우클릭 저장 차단 (다운로드는 크레딧 버튼으로만) ──
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('.result-thumb, #modalImage, .hist-thumb, #histModalImg, #histModalVideo, .no-save-media')) {
    e.preventDefault();
  }
});

// ─────────────────────────────────────────────────────────
// AUTH — 탭 전환 / 소셜 로그인 / 이메일 로그인·가입
// ─────────────────────────────────────────────────────────

/** 로그인/회원가입 탭 전환 */
function switchAuthTab(tab) {
  const loginForm   = document.getElementById('authFormLogin');
  const signupForm  = document.getElementById('authFormSignup');
  const referrerWrap= document.getElementById('signupReferrerWrap');
  const tabLoginBtn = document.getElementById('tabLogin');
  const tabSignupBtn= document.getElementById('tabSignup');

  // 탭 전환 시 에러 메시지 초기화
  clearAuthError('loginError');
  clearAuthError('signupError');

  if (tab === 'login') {
    if (loginForm)    loginForm.style.display    = '';
    if (signupForm)   signupForm.style.display   = 'none';
    if (referrerWrap) referrerWrap.style.display = 'none';
    if (tabLoginBtn) {
      tabLoginBtn.style.color  = 'var(--primary)';
      tabLoginBtn.style.borderBottom = '2px solid var(--primary)';
      tabLoginBtn.style.fontWeight = '700';
    }
    if (tabSignupBtn) {
      tabSignupBtn.style.color = 'var(--text-muted)';
      tabSignupBtn.style.borderBottom = '2px solid transparent';
      tabSignupBtn.style.fontWeight = '600';
    }
  } else {
    if (loginForm)    loginForm.style.display    = 'none';
    if (signupForm)   signupForm.style.display   = '';
    if (referrerWrap) referrerWrap.style.display = '';
    if (tabSignupBtn) {
      tabSignupBtn.style.color = 'var(--primary)';
      tabSignupBtn.style.borderBottom = '2px solid var(--primary)';
      tabSignupBtn.style.fontWeight = '700';
    }
    if (tabLoginBtn) {
      tabLoginBtn.style.color = 'var(--text-muted)';
      tabLoginBtn.style.borderBottom = '2px solid transparent';
      tabLoginBtn.style.fontWeight = '600';
    }
  }
}

/** 모바일 여부 감지 */
function isMobileDevice() {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (typeof window.orientation !== 'undefined');
}

/** OAuth 소셜 로그인 — 모바일: 리다이렉트 / PC: 팝업 */
// 진행 중인 위저드 상태(의류/모델/배경/옵션)를 직렬화 — 로그인 후 생성 재개용
function _captureGenState() {
  return {
    clothingItems: (AppState.clothingItems || []).map(ci => ({
      dataUrl: ci.dataUrl, category: ci.category, label: ci.label || '',
    })),
    uploadedImageUrl: AppState.uploadedImageUrl || null,
    selectedModel: AppState.selectedModel || null,
    selectedBg: AppState.selectedBg || null,
    genOptions: AppState.genOptions || null,
  };
}

function _restoreGenState(genState) {
  if (!genState) return;
  if (genState.clothingItems) AppState.clothingItems = genState.clothingItems;
  if (genState.uploadedImageUrl) AppState.uploadedImageUrl = genState.uploadedImageUrl;
  if (genState.selectedModel) AppState.selectedModel = genState.selectedModel;
  if (genState.selectedBg) AppState.selectedBg = genState.selectedBg;
  if (genState.genOptions) AppState.genOptions = genState.genOptions;
  changeStep(3);
  updateGenSummary();
}

// 로그인 모달의 카카오/구글 버튼 전체 — 클릭 즉시 로딩 상태로 전환
function _setAuthButtonsBusy(busy, activeBtn) {
  const buttons = document.querySelectorAll('#loginModal button[onclick^="oauthLogin"]');
  buttons.forEach(b => {
    if (busy) {
      if (!b.dataset.originalHtml) b.dataset.originalHtml = b.innerHTML;
      b.disabled = true;
      if (b === activeBtn) {
        b.innerHTML = '<span class="btn-spinner" style="width:16px;height:16px;border-width:2px;"></span> 이동 중...';
      } else {
        b.style.opacity = '0.5';
      }
    } else {
      b.disabled = false;
      b.style.opacity = '';
      if (b.dataset.originalHtml) {
        b.innerHTML = b.dataset.originalHtml;
        delete b.dataset.originalHtml;
      }
    }
  });
}

// ── ezlook-techpack(별도 서비스)이 이 홈페이지를 로그인 전용 팝업으로 띄웠을 때(?techpack_popup=1)
// 로그인이 끝나면 핸드오프 토큰을 opener(ezlook-techpack)에게 postMessage로 전달하고 창을 닫는다.
// 모델컷(/)·누끼컷(/ghostcut)의 기존 로그인 모달/OAuth 팝업 로직은 그대로 두고, 이 분기만 얹는다.
function _isTechpackPopup() {
  try { return new URLSearchParams(window.location.search).get('techpack_popup') === '1'; } catch (e) { return false; }
}

async function _completeTechpackPopupLogin(lookbookToken) {
  try {
    const res = await fetch('/api/techpack/handoff-token', { headers: { 'X-Session-Token': lookbookToken } });
    const data = await res.json();
    if (res.ok && data.success && data.token) {
      const targetOrigin = window.__TECHPACK_APP_ORIGIN__ || '*';
      if (window.opener) window.opener.postMessage({ type: 'techpack_login_success', token: data.token }, targetOrigin);
      setTimeout(() => { try { window.close(); } catch (e) {} }, 200);
      return true;
    }
  } catch (e) {}
  return false;
}

function oauthLogin(provider, btn) {
  // 이전 oauth_result 잔여 데이터 제거
  localStorage.removeItem('oauth_result');
  // 클릭 즉시 반응 피드백 (버튼 로딩 상태)
  _setAuthButtonsBusy(true, btn);

  if (isMobileDevice()) {
    // ── 모바일: 현재 탭에서 OAuth 제공자로 이동 (팝업 차단 우회) ──
    // 콜백 복귀 후 처리할 정보 저장
    const pending = {
      provider,
      returnPath: window.location.pathname,
      pendingGeneration: AppState.pendingGeneration || false,
      ts: Date.now(),
    };
    if (AppState.pendingGeneration) {
      pending.genState = _captureGenState();
    }
    try {
      localStorage.setItem('oauth_redirect_pending', JSON.stringify(pending));
    } catch (e) {
      // 저장 용량 초과 등 — genState 없이라도 기본 정보는 저장 시도
      console.warn('oauth_redirect_pending 저장 실패, genState 제외 후 재시도:', e);
      delete pending.genState;
      try { localStorage.setItem('oauth_redirect_pending', JSON.stringify(pending)); } catch (e2) {}
    }
    const refCode = getStoredRefCode();
    const qs1 = new URLSearchParams({ mode: 'redirect' });
    if (refCode) qs1.set('ref', refCode);
    Object.entries(getStoredFirstTouch()).forEach(([k, v]) => qs1.set(k, v));
    window.location.href = `/api/auth/${provider}?${qs1.toString()}`;
    return;
  }

  // ── PC: 팝업 방식 유지 ──
  const refCode = getStoredRefCode();
  const qs2 = new URLSearchParams();
  if (refCode) qs2.set('ref', refCode);
  Object.entries(getStoredFirstTouch()).forEach(([k, v]) => qs2.set(k, v));
  const popup = window.open(
    `/api/auth/${provider}` + (qs2.toString() ? `?${qs2.toString()}` : ''),
    'oauth_popup',
    'width=364,height=640,left=' + Math.round((screen.width - 364) / 2) + ',top=' + Math.round((screen.height - 640) / 2)
  );

  function handleOAuthSuccess(data) {
    const { token, user } = data;
    // techpack 팝업이어도 lookbook-ai 자체 로그인 상태는 항상 먼저 저장해야 한다 —
    // 팝업 핸드오프만 하고 바로 return해버리면, 나중에 lookbook-ai를 직접 열었을 때
    // (예: 도식화 화면의 "모델컷 만들기" 링크) 로그인 흔적이 없어 다시 로그인
    // 화면이 뜨는 버그가 있었다.
    AppState.user = user;
    localStorage.setItem('lookbook_token', token);
    localStorage.setItem('lookbook_user', JSON.stringify(user));
    if (_isTechpackPopup()) { _completeTechpackPopupLogin(token); return; }
    localStorage.removeItem('oauth_result');
    _setAuthButtonsBusy(false);
    updateUserUI();
    closeModal('loginModal');
    showToast(t('welcome', user.name), 'success');
    if (data.isNewUser) {
      gaEvent('sign_up', Object.assign({ method: data.provider || 'oauth' }, getStoredUtm()));
      showSignupGiftModal(user);
    }
    if (AppState.pendingGeneration) {
      AppState.pendingGeneration = false;
      setTimeout(() => startGeneration(), 300);
    }
  }

  const onMessage = (e) => {
    if (e.data?.type === 'oauth_success') {
      clearInterval(checkClosed);
      window.removeEventListener('message', onMessage);
      handleOAuthSuccess(e.data);
    } else if (e.data?.type === 'oauth_error') {
      clearInterval(checkClosed);
      window.removeEventListener('message', onMessage);
      _setAuthButtonsBusy(false);
      // 서버가 실제 실패 사유를 함께 보내주는데 화면엔 일반 문구만 나와서 디버그가 안 됐음 —
      // 실제 사유가 있으면 같이 보여준다.
      showToast(e.data?.error ? (t('loginFailed') + ' (' + e.data.error + ')') : t('loginFailed'), 'error');
    }
  };

  window.addEventListener('message', onMessage);

  // 팝업이 닫힌 경우 — localStorage 폴백 체크 (postMessage 실패 대비)
  const checkClosed = setInterval(() => {
    if (popup && popup.closed) {
      clearInterval(checkClosed);
      window.removeEventListener('message', onMessage);
      try {
        const stored = localStorage.getItem('oauth_result');
        if (stored) {
          const data = JSON.parse(stored);
          if (data?.type === 'oauth_success') {
            handleOAuthSuccess(data);
            return;
          }
        }
      } catch(e) {}
      // 성공 데이터 없이 팝업만 닫힘 — 사용자가 취소한 것으로 간주하고 버튼 복원
      _setAuthButtonsBusy(false);
    }
  }, 500);
}

/** 모바일 OAuth 리다이렉트 콜백 복귀 처리 */
function checkOAuthRedirectResult() {
  // URL에 oauth_error 파라미터가 있으면 오류 토스트 표시
  const urlParams = new URLSearchParams(window.location.search);
  const oauthError = urlParams.get('oauth_error');
  if (oauthError) {
    // URL에서 파라미터 제거 (히스토리 정리)
    const cleanUrl = window.location.pathname;
    window.history.replaceState({}, document.title, cleanUrl);
    localStorage.removeItem('oauth_redirect_pending');
    showToast(oauthError !== 'cancelled' ? (t('loginFailed') + ' (' + oauthError + ')') : t('loginFailed'), 'error');
    return;
  }

  try {
    const pendingStr = localStorage.getItem('oauth_redirect_pending');
    const resultStr  = localStorage.getItem('oauth_result');
    if (!pendingStr || !resultStr) return;

    const pending = JSON.parse(pendingStr);
    const data    = JSON.parse(resultStr);

    // 5분 이상 지난 데이터는 무효
    if (Date.now() - (pending.ts || 0) > 5 * 60 * 1000) {
      localStorage.removeItem('oauth_redirect_pending');
      localStorage.removeItem('oauth_result');
      return;
    }

    localStorage.removeItem('oauth_redirect_pending');
    localStorage.removeItem('oauth_result');

    if (data?.type === 'oauth_success') {
      const { token, user } = data;
      AppState.user = user;
      localStorage.setItem('lookbook_token', token);
      localStorage.setItem('lookbook_user', JSON.stringify(user));
      updateUserUI();
      showToast(t('welcome', user.name), 'success');
      if (data.isNewUser) {
        gaEvent('sign_up', Object.assign({ method: data.provider || 'oauth' }, getStoredUtm()));
        showSignupGiftModal(user);
      }
      if (pending.pendingGeneration) {
        AppState.pendingGeneration = false;
        // 전체 페이지 리다이렉트로 날아간 의류/모델/배경 선택 상태 복원 후 생성 재개
        _restoreGenState(pending.genState);
        setTimeout(() => startGeneration(), 300);
      }
    } else if (data?.type === 'oauth_error') {
      showToast(t('loginFailed'), 'error');
    }
  } catch(e) {
    localStorage.removeItem('oauth_redirect_pending');
    localStorage.removeItem('oauth_result');
  }
}

/** 이메일 로그인 */
/** 모달 내 에러 박스 표시/숨김 헬퍼 */
function showAuthError(boxId, textId, msg) {
  const box  = document.getElementById(boxId);
  const text = document.getElementById(textId);
  if (!box || !text) {
    // fallback: 에러 박스를 찾지 못하면 alert으로 표시
    alert(msg);
    return;
  }
  text.textContent = msg;
  // className 방식 대신 style.display로 직접 제어 (모바일 호환성 향상)
  box.style.display = 'flex';
  box.style.opacity = '1';
  // 스크롤로 에러 박스가 보이도록
  try { box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch(e) {}
}
function clearAuthError(boxId) {
  const box = document.getElementById(boxId);
  if (box) box.style.display = 'none';
}

async function handleLogin(e) {
  e.preventDefault();
  const emailEl    = document.getElementById('loginEmail');
  const passwordEl = document.getElementById('loginPassword');
  const email      = emailEl ? emailEl.value.trim() : '';
  const password   = passwordEl ? passwordEl.value : '';
  const btn        = document.getElementById('loginBtn');

  // 클라이언트 유효성 검사
  if (!email) {
    showAuthError('loginError', 'loginErrorText', '이메일을 입력해주세요.');
    if (emailEl) emailEl.focus();
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showAuthError('loginError', 'loginErrorText', '올바른 이메일 주소를 입력해주세요.');
    if (emailEl) emailEl.focus();
    return;
  }
  if (!password) {
    showAuthError('loginError', 'loginErrorText', '비밀번호를 입력해주세요.');
    if (passwordEl) passwordEl.focus();
    return;
  }

  clearAuthError('loginError');
  btn.innerHTML = '<span class="btn-spinner"></span> ' + t('loggingIn');
  btn.disabled = true;

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();

    if (data.success) {
      // techpack 팝업이어도 lookbook-ai 자체 로그인 상태는 항상 먼저 저장한다 —
      // handleOAuthSuccess와 같은 이유(팝업 핸드오프만 하고 return하면 lookbook-ai
      // 자체 로그인 흔적이 안 남는 버그).
      AppState.user = data.user;
      localStorage.setItem('lookbook_token', data.token);
      localStorage.setItem('lookbook_user', JSON.stringify(data.user));
      if (_isTechpackPopup()) { _completeTechpackPopupLogin(data.token); return; }
      updateUserUI();
      closeModal('loginModal');
      showToast(t('welcome', data.user.name), 'success');
      // 로그인 후 생성 재개
      if (AppState.pendingGeneration) {
        AppState.pendingGeneration = false;
        setTimeout(() => startGeneration(), 300);
      }
    } else {
      // 서버 오류 메시지를 모달 안에 표시
      const msg = data.message || '이메일 또는 비밀번호가 올바르지 않습니다.';
      showAuthError('loginError', 'loginErrorText', msg);
      // 비밀번호 오류면 비밀번호 필드 포커스
      if (res.status === 401 && passwordEl) {
        passwordEl.select();
        passwordEl.focus();
      }
    }
  } catch (err) {
    showAuthError('loginError', 'loginErrorText', '네트워크 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
  } finally {
    btn.innerHTML = t('loginBtn');
    btn.disabled = false;
  }
}

/** 전체 동의 토글 */
function toggleAgreeAll(e) {
  // label 클릭 → checkbox 자동 toggle 이후 syncAgreeAll 호출
  // label 내부의 checkbox 직접 클릭 시 중복 toggle 방지
  const allChk = document.getElementById('agreeAll');
  if (!allChk) return;
  // setTimeout으로 checkbox 상태가 바뀐 뒤에 처리
  setTimeout(() => {
    const checked = allChk.checked;
    const privacy   = document.getElementById('agreePrivacy');
    const marketing = document.getElementById('agreeMarketing');
    if (privacy)   privacy.checked   = checked;
    if (marketing) marketing.checked = checked;
  }, 0);
}

/** 개별 체크박스 변경 시 전체 동의 체크 상태 동기화 */
function syncAgreeAll() {
  const privacy   = document.getElementById('agreePrivacy');
  const marketing = document.getElementById('agreeMarketing');
  const allChk    = document.getElementById('agreeAll');
  if (!allChk) return;
  const allChecked = (!privacy || privacy.checked) && (!marketing || marketing.checked);
  allChk.checked = allChecked;
}

/** 이메일 회원가입 */
async function handleSignup(e) {
  e.preventDefault();
  const nameEl          = document.getElementById('signupName');
  const emailEl         = document.getElementById('signupEmail');
  const passwordEl      = document.getElementById('signupPassword');
  const referrerEl      = document.getElementById('signupReferrer');
  const agreePrivacyEl  = document.getElementById('agreePrivacy');
  const agreeMarketingEl= document.getElementById('agreeMarketing');
  const name            = nameEl     ? nameEl.value.trim()     : '';
  const email           = emailEl    ? emailEl.value.trim()    : '';
  const password        = passwordEl ? passwordEl.value        : '';
  // 어필리에이트 링크(?ref=bfm)로 들어온 경우 드롭다운 선택과 무관하게 자동으로 고정
  const referrer         = getStoredAffiliateReferrer() || (referrerEl ? referrerEl.value : '');
  const agreePrivacy    = agreePrivacyEl  ? agreePrivacyEl.checked  : false;
  const agreeMarketing  = agreeMarketingEl? agreeMarketingEl.checked : false;
  const btn             = document.getElementById('signupBtn');

  // 클라이언트 유효성 검사
  if (!name) {
    showAuthError('signupError', 'signupErrorText', '이름을 입력해주세요.');
    if (nameEl) nameEl.focus();
    return;
  }
  if (!email) {
    showAuthError('signupError', 'signupErrorText', '이메일을 입력해주세요.');
    if (emailEl) emailEl.focus();
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showAuthError('signupError', 'signupErrorText', '올바른 이메일 주소 형식이 아닙니다. (예: example@email.com)');
    if (emailEl) emailEl.focus();
    return;
  }
  if (password.length < 8) {
    showAuthError('signupError', 'signupErrorText', '비밀번호는 8자 이상이어야 합니다.');
    if (passwordEl) passwordEl.focus();
    return;
  }
  // 개인정보 동의는 필수
  if (!agreePrivacy) {
    showAuthError('signupError', 'signupErrorText', '개인정보 수집 및 이용에 동의해주세요. (필수)');
    if (agreePrivacyEl) agreePrivacyEl.focus();
    return;
  }

  clearAuthError('signupError');
  btn.innerHTML = '<span class="btn-spinner"></span> ' + t('signingUp');
  btn.disabled = true;

  try {
    const res = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ name, email, password, agreeMarketing, referrer }, getStoredFirstTouch()))
    });
    const data = await res.json();

    if (data.success) {
      AppState.user = data.user;
      localStorage.setItem('lookbook_token', data.token);
      localStorage.setItem('lookbook_user', JSON.stringify(data.user));
      // 이메일 로그인/OAuth와 같은 이유로, techpack 팝업에서 회원가입한 경우도
      // 핸드오프를 완료해야 한다(안 그러면 팝업이 안 닫히고 계속 남아있게 된다).
      if (_isTechpackPopup()) { _completeTechpackPopupLogin(data.token); return; }
      updateUserUI();
      closeModal('loginModal');
      showToast(t('signupDone'), 'success');
      gaEvent('sign_up', Object.assign({ method: 'email' }, getStoredUtm()));
      showSignupGiftModal(data.user);
      // 가입 후 생성 재개
      if (AppState.pendingGeneration) {
        AppState.pendingGeneration = false;
        setTimeout(() => startGeneration(), 300);
      }
    } else {
      // 서버 오류 메시지를 모달 안에 표시
      const msg = data.message || '가입에 실패했습니다. 다시 시도해주세요.';
      showAuthError('signupError', 'signupErrorText', msg);
      // 중복 이메일이면 이메일 필드 포커스
      if (res.status === 409 && emailEl) {
        emailEl.select();
        emailEl.focus();
      }
    }
  } catch (err) {
    showAuthError('signupError', 'signupErrorText', '네트워크 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
  } finally {
    btn.innerHTML = t('signupBtn');
    btn.disabled = false;
  }
}

// loginModal처럼 openModal/closeModal이 DOM을 재사용(재생성 안 함)하므로, 이전에
// "보냈어요" 성공 화면이 떠 있던 채로 다시 열리지 않도록 매번 입력폼 상태로 리셋.
function openForgotPasswordModal() {
  const formBox = document.getElementById('forgotPasswordFormBox');
  const successBox = document.getElementById('forgotPasswordSuccessBox');
  const emailEl = document.getElementById('forgotPasswordEmail');
  if (formBox) formBox.style.display = '';
  if (successBox) successBox.style.display = 'none';
  if (emailEl) emailEl.value = '';
  clearAuthError('forgotPasswordError');
  openModal('forgotPasswordModal');
}

// forgotPasswordModal의 "재설정 링크 보내기" 버튼 — 로그인 폼의 handleLogin과
// 달리 <form> submit이 아니라 버튼 onclick으로 직접 호출됨(모달 자체가 폼 하나뿐).
async function handleForgotPassword() {
  const emailEl = document.getElementById('forgotPasswordEmail');
  const email   = emailEl ? emailEl.value.trim() : '';
  const btn     = document.getElementById('forgotPasswordBtn');

  if (!email) {
    showAuthError('forgotPasswordError', 'forgotPasswordErrorText', '이메일을 입력해주세요.');
    if (emailEl) emailEl.focus();
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showAuthError('forgotPasswordError', 'forgotPasswordErrorText', '올바른 이메일 주소를 입력해주세요.');
    if (emailEl) emailEl.focus();
    return;
  }

  clearAuthError('forgotPasswordError');
  const originalHtml = btn.innerHTML;
  btn.innerHTML = '<span class="btn-spinner"></span> 전송 중...';
  btn.disabled = true;

  try {
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = await res.json();
    if (data.success) {
      document.getElementById('forgotPasswordFormBox').style.display = 'none';
      document.getElementById('forgotPasswordSuccessBox').style.display = '';
    } else {
      showAuthError('forgotPasswordError', 'forgotPasswordErrorText', data.message || '요청에 실패했습니다. 잠시 후 다시 시도해주세요.');
      btn.innerHTML = originalHtml;
      btn.disabled = false;
    }
  } catch (err) {
    showAuthError('forgotPasswordError', 'forgotPasswordErrorText', '네트워크 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
    btn.innerHTML = originalHtml;
    btn.disabled = false;
  }
}

/** 로그아웃 */
async function handleLogout() {
  // 드롭다운 먼저 닫기
  const menu = document.getElementById('userDropdownMenu');
  if (menu) menu.style.display = 'none';

  try {
    const token = localStorage.getItem('lookbook_token');
    if (token) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'X-Session-Token': token }
      });
    }
  } catch (e) { /* ignore */ }

  AppState.user = null;
  localStorage.removeItem('lookbook_token');
  localStorage.removeItem('lookbook_user');
  updateUserUI();
  showToast(t('loggedOut'), 'info');
}

/** 헤더/네비바 사용자 UI 업데이트 */
function updateUserUI(partial) {
  // partial: { credits } 전달 시 크레딧만 부분 업데이트
  if (partial && partial.credits !== undefined && AppState.user) {
    AppState.user.credits = partial.credits;
  }

  // 로그인/가입 직후를 포함해 호출되는 지점이라, 페이지 로드 시점엔 비로그인이었다가
  // 같은 세션에서 로그인한 경우의 유입횟수 ping을 여기서 한 번 더 시도한다(이미
  // ping됐으면 내부 가드로 아무 일도 하지 않음).
  pingVisitIfNeeded();

  const user = AppState.user;

  const loginBtn   = document.getElementById('navLoginBtn');
  const signupBtn  = document.getElementById('navSignupBtn');
  const userArea   = document.getElementById('navUserArea');
  const userName   = document.getElementById('navUserName');
  const userCredits= document.getElementById('navUserCredits');
  const userAvatar = document.getElementById('navUserAvatar');

  if (user) {
    if (loginBtn)  loginBtn.style.display  = 'none';
    if (signupBtn) signupBtn.style.display = 'none';
    if (userArea)  userArea.style.display  = 'flex';
    // 아이콘 영역에는 이름/크레딧 표시 안 함 (드롭다운에서만 보임)
    if (userName)  userName.textContent    = '';
    if (userCredits) userCredits.textContent = '';
    // 아바타 이니셜 업데이트
    if (userAvatar) {
      const initial = (user.name || user.email || '?')[0].toUpperCase();
      userAvatar.textContent = initial;
    }
    // 드롭다운 내 정보 업데이트
    const ddName    = document.getElementById('ddUserName');
    const ddEmail   = document.getElementById('ddUserEmail');
    const ddCredits = document.getElementById('ddUserCredits');
    if (ddName)    ddName.textContent    = user.name || user.email;
    if (ddEmail)   ddEmail.textContent   = user.email || '';
    if (ddCredits) ddCredits.textContent = t('creditsLeft', user.credits ?? 0);

    // 사이드바 크레딧 표시 업데이트 (dashboard / generator 공통)
    const sidebarAmt = document.getElementById('sidebarCreditAmount');
    const dashStat   = document.getElementById('dashCreditStat');
    const dashDetail = document.getElementById('dashCreditDetail');
    const credits = user.credits ?? 0;
    if (sidebarAmt) sidebarAmt.textContent = credits.toLocaleString();
    if (dashStat)   dashStat.textContent   = credits.toLocaleString();
    if (dashDetail) dashDetail.textContent = credits.toLocaleString();

    // 어드민 계정 전용: 드롭다운에 "관리자 페이지" 바로가기 추가
    // (페이지별로 userDropdownMenu 마크업이 4곳에 중복돼 있어, 여기서 한 번만 주입)
    const dropdownMenu = document.getElementById('userDropdownMenu');
    const existingAdminLink = document.getElementById('ddAdminLink');
    if (dropdownMenu && user.email === 'kim4honey@gmail.com') {
      if (!existingAdminLink) {
        const links = dropdownMenu.querySelectorAll('a');
        const lastLink = links[links.length - 1];
        if (lastLink) {
          const adminLink = lastLink.cloneNode(true);
          adminLink.id = 'ddAdminLink';
          adminLink.href = '/admin02';
          adminLink.textContent = '관리자 페이지';
          lastLink.insertAdjacentElement('afterend', adminLink);
        }
      }
    } else if (existingAdminLink) {
      existingAdminLink.remove();
    }

    // "워크스페이스"/"생산 문의·발주 현황" 드롭다운 링크는 더 이상 노출하지 않음 —
    // 혹시 이전 방문에서 남아있는 DOM 엘리먼트가 있으면 제거.
    const existingWorkspaceLink = document.getElementById('ddWorkspaceLink');
    if (existingWorkspaceLink) existingWorkspaceLink.remove();
    const existingProductionLink = document.getElementById('ddProductionLink');
    if (existingProductionLink) existingProductionLink.remove();
  } else {
    if (loginBtn)  loginBtn.style.display  = '';
    if (signupBtn) signupBtn.style.display = '';
    if (userArea)  userArea.style.display  = 'none';

    const existingAdminLink = document.getElementById('ddAdminLink');
    if (existingAdminLink) existingAdminLink.remove();
    const existingWorkspaceLinkOut = document.getElementById('ddWorkspaceLink');
    if (existingWorkspaceLinkOut) existingWorkspaceLinkOut.remove();
    const existingProductionLinkOut = document.getElementById('ddProductionLink');
    if (existingProductionLinkOut) existingProductionLinkOut.remove();
  }
}

// ─────────────────────────────────────────────────────────
// 크레딧 상세 내역 (/credits 페이지 전용)
// ─────────────────────────────────────────────────────────

// 크레딧 내역 사유 코드 → 화면 표시 라벨
const CREDIT_REASON_LABEL = {
  payment:                 '크레딧 충전',
  signup_bonus:            '가입 축하 크레딧',
  admin_grant:             '관리자 지급',
  admin_set:               '관리자 조정',
  image_download:          '이미지 다운로드',
  video_generation:        '2K 영상 생성',
  video_generation_failed: '영상 생성 실패 환불',
  payment_refund:          '결제 환불',
  payment_cancel:          '결제 취소 회수',
  payment_cancel_manual:   '결제 취소 회수',
};

async function loadCreditHistory() {
  const listEl = document.getElementById('creditsList');
  if (!listEl) return;
  try {
    const token = localStorage.getItem('lookbook_token') || '';
    const res = await fetch('/api/credits/history', { headers: { 'X-Session-Token': token } });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || data.message || '조회 실패');

    const balanceEl = document.getElementById('creditsPanelBalance');
    if (balanceEl) balanceEl.textContent = (data.credits ?? 0).toLocaleString() + ' 크레딧';

    const logs = data.logs || [];
    if (logs.length === 0) {
      listEl.innerHTML = '<div style="text-align:center;padding:60px 20px;color:#8B95A1;font-size:14px;">크레딧 내역이 없습니다.</div>';
      return;
    }

    listEl.innerHTML = logs.map(row => {
      const isPositive = row.amount > 0;
      const dateStr = (row.created_at || '').replace('T', ' ').slice(0, 16);
      const label = CREDIT_REASON_LABEL[row.reason] || row.reason || '크레딧 변동';
      const krwLine = row.reason === 'payment' && row.krw_amount
        ? `<div style="font-size:11px;color:#8B95A1;margin-top:2px;">${Number(row.krw_amount).toLocaleString()}${row.pg_currency === 'KRW' || !row.pg_currency ? '원' : ' ' + row.pg_currency} 결제</div>`
        : '';
      return `
        <div style="background:#F2F4F6;border-radius:14px;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <div style="min-width:0;">
            <div style="font-size:14px;font-weight:600;color:#191F28;">${label}</div>
            <div style="font-size:11px;color:#8B95A1;margin-top:2px;">${dateStr}</div>
            ${krwLine}
          </div>
          <div style="text-align:right;flex-shrink:0;">
            <div style="font-size:15px;font-weight:800;color:${isPositive ? '#16A34A' : '#EF4444'};">${isPositive ? '+' : ''}${row.amount.toLocaleString()}</div>
            <div style="font-size:11px;color:#8B95A1;margin-top:2px;">잔여 ${row.balance.toLocaleString()}</div>
          </div>
        </div>`;
    }).join('');
  } catch (err) {
    console.error('크레딧 내역 조회 실패:', err);
    listEl.innerHTML = '<div style="text-align:center;padding:60px 20px;color:#8B95A1;font-size:14px;">크레딧 내역을 불러오지 못했습니다.</div>';
  }
}

async function loadOrdersHistory() {
  const listEl = document.getElementById('ordersList');
  if (!listEl) return;
  try {
    const token = localStorage.getItem('lookbook_token') || '';
    const res = await fetch('/api/my/orders', { headers: { 'X-Session-Token': token } });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || '조회 실패');

    const orders = data.orders || [];
    if (orders.length === 0) {
      listEl.innerHTML = '<div style="text-align:center;padding:60px 20px;color:#8B95A1;font-size:14px;">구매내역이 없습니다.</div>';
      return;
    }

    listEl.innerHTML = orders.map(row => {
      const dateStr = (row.paidAt || '').replace('T', ' ').slice(0, 16);
      const creditLine = row.creditsApplied > 0
        ? '<div style="font-size:11px;color:#8B95A1;margin-top:2px;">크레딧 ' + row.creditsApplied.toLocaleString() + ' 사용</div>'
        : '';
      return (
        '<div style="background:#F2F4F6;border-radius:14px;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;gap:10px;">' +
          '<div style="min-width:0;">' +
            '<div style="font-size:14px;font-weight:600;color:#191F28;">' + row.name + '</div>' +
            '<div style="font-size:11px;color:#8B95A1;margin-top:2px;">' + dateStr + ' · 결제완료</div>' +
            creditLine +
          '</div>' +
          '<div style="text-align:right;flex-shrink:0;">' +
            '<div style="font-size:15px;font-weight:800;color:#191F28;">' + Number(row.amount || 0).toLocaleString() + '원</div>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  } catch (err) {
    console.error('구매내역 조회 실패:', err);
    listEl.innerHTML = '<div style="text-align:center;padding:60px 20px;color:#8B95A1;font-size:14px;">구매내역을 불러오지 못했습니다.</div>';
  }
}

async function loadCartItems() {
  const listEl = document.getElementById('cartList');
  const summaryEl = document.getElementById('cartSummary');
  if (!listEl) return;
  try {
    const token = localStorage.getItem('lookbook_token') || '';
    const res = await fetch('/api/my/cart', { headers: { 'X-Session-Token': token } });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || '조회 실패');

    const items = data.items || [];
    if (items.length === 0) {
      listEl.innerHTML = '<div style="text-align:center;padding:60px 20px;color:#8B95A1;font-size:14px;">장바구니가 비어있습니다.<br/>사업계획서를 만들면 여기서 바로 주문할 수 있어요.</div>' +
        '<a href="/gov-support" style="display:block;text-align:center;margin-top:16px;padding:13px;background:#3182F6;color:#fff;border-radius:12px;font-size:14px;font-weight:700;text-decoration:none;">지원사업 도우미 시작하기</a>';
      if (summaryEl) summaryEl.style.display = 'none';
      return;
    }

    listEl.innerHTML = items.map(item => {
      const dateStr = (item.createdAt || '').replace('T', ' ').slice(0, 10);
      return (
        '<div style="background:#F2F4F6;border-radius:14px;padding:14px 16px;display:flex;align-items:center;gap:12px;">' +
          '<input type="checkbox" checked disabled style="width:18px;height:18px;accent-color:#3182F6;flex-shrink:0;" />' +
          '<div style="width:40px;height:40px;border-radius:10px;background:#E8F3FF;display:flex;align-items:center;justify-content:center;font-size:18px;flex-shrink:0;">📄</div>' +
          '<div style="flex:1;min-width:0;">' +
            '<div style="font-size:14px;font-weight:600;color:#191F28;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + (item.programName || '사업계획서') + '</div>' +
            '<div style="font-size:11px;color:#8B95A1;margin-top:2px;">생성일 ' + dateStr + '</div>' +
            '<div style="font-size:14px;font-weight:800;color:#191F28;margin-top:4px;">' + Number(item.price || 0).toLocaleString() + '원</div>' +
          '</div>' +
          '<a href="/gov-support/result/' + item.id + '?cart=1" style="flex-shrink:0;padding:9px 14px;background:#333D4B;color:#fff;border-radius:10px;font-size:13px;font-weight:700;text-decoration:none;">주문하기</a>' +
        '</div>'
      );
    }).join('');

    if (summaryEl) {
      summaryEl.style.display = 'flex';
      const total = items.reduce((sum, it) => sum + Number(it.price || 0), 0);
      document.getElementById('cartSummaryCount').textContent = items.length;
      document.getElementById('cartSummaryTotal').textContent = total.toLocaleString() + '원';
    }
  } catch (err) {
    console.error('장바구니 조회 실패:', err);
    listEl.innerHTML = '<div style="text-align:center;padding:60px 20px;color:#8B95A1;font-size:14px;">장바구니를 불러오지 못했습니다.</div>';
  }
}

/** 모바일 사파리는 다른 앱(카톡 등)에서 링크로 들어온 사이트의 localStorage를
 *  ITP 정책으로 7일 뒤 비운다 — 로그인했는데도 자꾸 로그아웃되는 원인.
 *  서버가 로그인 시 함께 내려준 쿠키(ezlook_session)는 이 제약을 받지 않으므로,
 *  localStorage가 비어있으면 쿠키에서 토큰을 복구한다. */
function recoverSessionFromCookie() {
  if (localStorage.getItem('lookbook_token')) return;
  try {
    const m = document.cookie.match(/(?:^|; )ezlook_session=([^;]*)/);
    if (m) localStorage.setItem('lookbook_token', decodeURIComponent(m[1]));
  } catch (e) {}
}

/** 세션 서버 검증 (페이지 로드 시) — 항상 Promise 반환 */
async function verifySession() {
  recoverSessionFromCookie();
  const token = localStorage.getItem('lookbook_token');
  if (!token) {
    // 토큰 없으면 localStorage 캐시도 확인 (최초 로드 flash 방지)
    const stored = localStorage.getItem('lookbook_user');
    if (stored) {
      try { AppState.user = JSON.parse(stored); } catch(e) {}
    } else {
      AppState.user = null;
    }
    updateUserUI();
    return;
  }

  // 먼저 로컬 캐시로 즉시 UI 표시 (Flash 방지)
  const stored = localStorage.getItem('lookbook_user');
  if (stored) {
    try {
      AppState.user = JSON.parse(stored);
      updateUserUI(); // 즉시 표시
    } catch(e) {}
  }

  // 백그라운드에서 서버 검증
  try {
    const res = await fetch('/api/auth/me', {
      headers: { 'X-Session-Token': token }
    });
    const data = await res.json();
    if (data.success && data.user) {
      AppState.user = data.user;
      localStorage.setItem('lookbook_user', JSON.stringify(data.user));
    } else if (res.status === 401) {
      // 서버가 "토큰이 무효/만료됐다"고 명시적으로 확인한 경우에만 로그아웃 처리.
      // 그 외(500 등 서버 쪽 일시적 오류)는 네트워크 오류와 동일하게 캐시를
      // 유지한다 — 폰 잠금 해제 직후처럼 네트워크가 막 재연결된 순간 D1
      // 타임아웃 같은 일시적 오류가 나도 로그인이 풀리지 않도록 한다.
      AppState.user = null;
      localStorage.removeItem('lookbook_token');
      localStorage.removeItem('lookbook_user');
    }
  } catch (e) {
    // 네트워크 오류 시 로컬 캐시 유지 (이미 위에서 설정됨)
    console.log('Session verify network error, using cached user');
  }
  updateUserUI();
  if (AppState.user) checkReviewReward();
}

/** 유저 메뉴 드롭다운 토글 */
function toggleUserMenu() {
  const menu = document.getElementById('userDropdownMenu');
  if (!menu) return;
  const isVisible = menu.style.display !== 'none';
  menu.style.display = isVisible ? 'none' : 'block';
  if (!isVisible) {
    const closeMenu = (e) => {
      const userArea = document.getElementById('navUserArea');
      if (!menu.contains(e.target) && !(userArea && userArea.contains(e.target))) {
        menu.style.display = 'none';
        document.removeEventListener('click', closeMenu);
      }
    };
    setTimeout(() => document.addEventListener('click', closeMenu), 10);
  }
}

// 모바일 네비게이션(햄버거 메뉴) 토글
function toggleMobileNav() {
  const nav = document.getElementById('navbarNav');
  const btn = document.getElementById('navbarToggle');
  if (!nav || !btn) return;
  const isOpen = nav.classList.toggle('open');
  btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  const icon = btn.querySelector('i');
  if (icon) icon.className = isOpen ? 'fas fa-xmark' : 'fas fa-bars';
}

function closeMobileNav() {
  const nav = document.getElementById('navbarNav');
  const btn = document.getElementById('navbarToggle');
  if (nav) nav.classList.remove('open');
  if (btn) {
    btn.setAttribute('aria-expanded', 'false');
    const icon = btn.querySelector('i');
    if (icon) icon.className = 'fas fa-bars';
  }
}

// ─────────────────────────────────────────────────────────
// 홈페이지 요금제 카드 — 충전 금액 드롭다운 선택
// ─────────────────────────────────────────────────────────
function togglePricingSelect() {
  const wrap = document.getElementById('pricingSelect');
  if (!wrap) return;
  const isOpen = wrap.classList.toggle('open');
  const trigger = document.getElementById('pricingSelectTrigger');
  if (trigger) trigger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  if (isOpen) {
    const closeOnOutsideClick = (e) => {
      if (!wrap.contains(e.target)) {
        wrap.classList.remove('open');
        if (trigger) trigger.setAttribute('aria-expanded', 'false');
        document.removeEventListener('click', closeOnOutsideClick);
      }
    };
    setTimeout(() => document.addEventListener('click', closeOnOutsideClick), 10);
  }
}

function selectPricingTier(el) {
  document.querySelectorAll('#pricingSelectMenu .pricing-select-item').forEach(item => {
    item.classList.remove('selected');
    const check = item.querySelector('i.fa-check');
    if (check) check.style.visibility = 'hidden';
  });
  el.classList.add('selected');
  const check = el.querySelector('i.fa-check');
  if (check) check.style.visibility = 'visible';

  const amount = Number(el.getAttribute('data-amount'));
  const credits = el.getAttribute('data-credits');
  const images = el.getAttribute('data-images');
  const bonus = el.getAttribute('data-bonus');

  const amountEl = document.getElementById('pricingAmount');
  if (amountEl) amountEl.textContent = '₩' + amount.toLocaleString();

  const descEl = document.getElementById('pricingDesc');
  if (descEl) {
    const creditsFmt = Number(credits).toLocaleString();
    descEl.innerHTML = `${creditsFmt} 크레딧 · 이미지 최대 ${images}장` + (bonus ? `<br />${bonus}` : '');
  }

  const triggerLabel = document.getElementById('pricingSelectTriggerLabel');
  if (triggerLabel) triggerLabel.textContent = `${amount.toLocaleString()}원 · ${Number(credits).toLocaleString()} 크레딧`;

  const wrap = document.getElementById('pricingSelect');
  const trigger = document.getElementById('pricingSelectTrigger');
  if (wrap) wrap.classList.remove('open');
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
}

// ─────────────────────────────────────────────────────────
// DASHBOARD
// ─────────────────────────────────────────────────────────
function initDashboard() {
  renderProjects(SAMPLE_PROJECTS);
}

function switchTab(tabId) {
  document.querySelectorAll('.tab-content').forEach(t => t.classList.add('hidden'));
  const target = document.getElementById(`tab-${tabId}`);
  if (target) target.classList.remove('hidden');

  document.querySelectorAll('.sidebar-item').forEach(item => {
    item.classList.remove('active');
    if (item.getAttribute('onclick') && item.getAttribute('onclick').includes(tabId)) {
      item.classList.add('active');
    }
  });
}

function renderProjects(projects) {
  const grid = document.getElementById('projectsGrid');
  if (!grid) return;

  grid.querySelectorAll('.project-card').forEach(c => c.remove());

  const statusLabel = { done: '완료', processing: '생성중', draft: '초안' };

  projects.forEach(p => {
    const card = document.createElement('div');
    card.className = 'project-card';
    card.dataset.status = p.status;
    card.dataset.name = p.name.toLowerCase();
    card.innerHTML = `
      <div class="project-thumb">
        <div class="project-thumb-placeholder" style="background:linear-gradient(135deg, ${p.color}33, ${p.color}66);">
          <span class="icon" style="font-size:48px;">${p.icon}</span>
          <span style="font-size:13px;color:var(--text-muted);">${p.name}</span>
        </div>
        <div class="project-status ${p.status}">${statusLabel[p.status]}</div>
      </div>
      <div class="project-info">
        <div class="project-name">${p.name}</div>
        <div class="project-meta">
          <span>📷 ${p.images}장 생성</span>
          <span>·</span>
          <span>${p.created}</span>
        </div>
      </div>
      <div class="project-actions">
        ${p.status === 'done' ?
          `<button class="project-action-btn" onclick="showToast(t('downloadSingle'), 'success'); event.stopPropagation();">다운로드</button>
           <button class="project-action-btn primary" onclick="window.location.href='/'; event.stopPropagation();">재생성</button>` :
          p.status === 'processing' ?
          `<button class="project-action-btn" disabled>생성중...</button>
           <button class="project-action-btn primary" onclick="event.stopPropagation();">결과 보기</button>` :
          `<button class="project-action-btn primary" onclick="window.location.href='/'; event.stopPropagation();">계속 작업</button>`
        }
      </div>
    `;
    card.addEventListener('click', () => showToast(t('projectOpen', p.name), 'info'));
    grid.appendChild(card);
  });
}

function filterProjects() {
  const query = document.getElementById('projectSearch').value.toLowerCase();
  document.querySelectorAll('.project-card').forEach(card => {
    card.style.display = (card.dataset.name || '').includes(query) ? '' : 'none';
  });
}

function filterByStatus(status, btn) {
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.querySelectorAll('.project-card').forEach(card => {
    card.style.display = (status === 'all' || card.dataset.status === status) ? '' : 'none';
  });
}

// toggleUserMenu 는 위에서 정의됨 (중복 제거)

// ─────────────────────────────────────────────────────────
// GENERATOR INIT
// ─────────────────────────────────────────────────────────
function initGenerator() {
  // verifySession은 initPage에서 이미 호출됨
  // 모델/배경 미리 로드
  loadModelsFromAPI();
  loadBackgroundsFromAPI();
  // 이전에 시작된 생성/영상 작업이 있으면 이어서 확인
  resumePendingGeneration();
  resumePendingVideoJob();
}

// ─────────────────────────────────────────────────────────
// 누끼컷 모드 (window.__EZLOOK_MODE__ === 'ghostcut', /ghostcut 라우트)
// /ghostcut은 홈(/, 구 /generator)과 완전히 동일한 셸(모달·step-3·step-4·로딩화면 등)을
// 그대로 서빙하고, 여기서 step-1의 내용만 교체해 재사용한다. 생성은
// /api/generation/start가 아니라 /api/ghostcut/generate를 호출하지만, 완료 후
// 폴링/결과화면/다운로드/공유는 기존 pollGenerationStatus()/completeGeneration()/
// renderResults()/downloadWithCreditCheck()를 그대로 재사용한다 — 모델컷과 동일한
// 크레딧 차감/공유 로직을 별도로 다시 구현하지 않는다.
// ─────────────────────────────────────────────────────────
let ghostCutUpload_ = { dataUrl: null, category: null, categoryLabel: null };

function initGhostCutUI() {
  const body = document.querySelector('#step-1 .gslide-body');
  if (!body) return;

  // 결과화면 하단 4버튼(.result-nav-btn)에 모델컷 "다음 단계" 버튼과 동일한
  // 오로라 그라데이션을 입히기 위한 CSS 훅 — style.css의 body.mode-ghostcut 규칙 참고
  document.body.classList.add('mode-ghostcut');

  // 원래 step-1의 이전/다음 단계 nav(.gslide-body와 형제 요소)는 모델컷 전용이라 숨김
  const originalNav = document.querySelector('#step-1 > .gslide-nav');
  if (originalNav) originalNav.style.display = 'none';

  body.innerHTML = `
    <h2 class="gstep-title">누끼컷을 만들 상품 이미지 1장을 업로드하세요</h2>
    <p class="gstep-sub">상품(옷) 사진 한 장만 올리면 AI가 종류를 자동으로 인식해요</p>
    <input type="file" id="gcUploadInput" accept="image/*" style="display:none;" onchange="ghostCutHandleFile(this.files[0])" />
    <label for="gcUploadInput" id="gcUploadDrop" class="gc-upload-drop"
      ondragover="event.preventDefault(); event.currentTarget.classList.add('drag')"
      ondragleave="event.currentTarget.classList.remove('drag')"
      ondrop="ghostCutHandleDrop(event)"
      style="position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;border:2px solid transparent;border-radius:16px;cursor:pointer;min-height:260px;margin-top:16px;">
      <div id="gcUploadPreviewWrap" style="display:none;position:absolute;inset:0;">
        <img id="gcUploadPreview" style="width:100%;height:100%;object-fit:cover;display:block;" />
        <button type="button" id="gcUploadRemoveBtn" onclick="event.preventDefault();event.stopPropagation();ghostCutRemoveImage();" style="position:absolute;top:10px;right:10px;width:28px;height:28px;border-radius:50%;background:rgba(0,0,0,0.75);border:1px solid rgba(255,255,255,0.3);color:#fff;font-size:17.55px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
          <i class="fas fa-times"></i>
        </button>
      </div>
      <div id="gcUploadEmpty" style="text-align:center;color:var(--gapp-text-muted,#8B95A1);padding:36px 20px;">
        <div style="font-size:14px;font-weight:600;color:var(--gapp-text-secondary,#333D4B);">탭하여 사진 선택</div>
        <div style="font-size:12px;margin-top:4px;">또는 파일을 여기로 드래그하세요</div>
      </div>
    </label>
    <div id="gcStatusBox" style="display:none;margin-top:16px;padding:14px 16px;border-radius:12px;background:var(--gapp-surface-2,#F2F4F6);font-size:13px;line-height:1.6;"></div>
  `;

  if (!document.getElementById('gcStep1Nav')) {
    const nav = document.createElement('div');
    nav.className = 'gslide-nav';
    nav.id = 'gcStep1Nav';
    nav.innerHTML = `
      <div class="gslide-nav-inner">
        <button class="step-nav-next" id="gcGenBtn" onclick="startGhostCutGeneration()" disabled style="flex:1;"><i class="fas fa-wand-magic-sparkles"></i> AI 생성 시작</button>
      </div>
    `;
    document.getElementById('step-1').appendChild(nav);
  }

  // 재생성 버튼은 모델컷 전용(/api/generation/start 재호출) — 누끼컷에선 숨기고,
  // "새 프로젝트" 버튼은 /ghostcut으로 돌아가도록 재배선.
  // "2K 영상 생성" 버튼도 누끼컷에서는 완전히 숨김(사업성이 약해 기능 자체를 삭제, 2026-08-24).
  const regenBtn = document.getElementById('regenBtn');
  if (regenBtn) regenBtn.style.display = 'none';
  document.querySelectorAll('#step-4 .result-nav-grid .result-nav-btn').forEach(btn => {
    const onclickAttr = btn.getAttribute('onclick');
    if (onclickAttr === 'regenFromCard(0)') btn.style.display = 'none';
    if (onclickAttr === 'startVideoGeneration()') btn.style.display = 'none';
    if (onclickAttr === "window.location.href='/'") btn.setAttribute('onclick', "window.location.href='/ghostcut'");
  });

  // 다운로드 버튼 부제(요금)를 누끼컷 요금(140→70)으로 즉시 맞춤
  const downloadSub = document.getElementById('downloadActionSub');
  if (downloadSub) downloadSub.innerHTML = _downloadSubHtml();

  // 디테일컷 추가 / 재생성 버튼은 누끼컷 전용
  const detailBtn = document.getElementById('detailCutBtn');
  if (detailBtn) detailBtn.style.display = '';
  _gcImageDownloaded = false;
  const gcRegenBtn = document.getElementById('gcRegenBtn');
  if (gcRegenBtn) gcRegenBtn.style.display = '';

  // 이미지 생성 로딩화면 하단 홍보 문구 — 모델컷은 영상 생성을, 누끼컷은 디테일컷 생성을 안내
  const promoText = document.getElementById('genVideoPromoText');
  if (promoText) promoText.innerHTML = '<i class="fas fa-magnifying-glass"></i> 이미지가 생성되면 클릭한번으로 디테일컷 이미지 생성이 가능합니다.';
}

function ghostCutHandleDrop(e) {
  e.preventDefault();
  e.currentTarget.classList.remove('drag');
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (file) ghostCutHandleFile(file);
}

// 업로드 슬롯 우측 상단 × 버튼 — 업로드한 이미지를 지우고 빈 업로드 상태로 되돌림
function ghostCutRemoveImage() {
  ghostCutUpload_ = { dataUrl: null, category: null, categoryLabel: null };
  const previewWrap = document.getElementById('gcUploadPreviewWrap');
  const previewImg  = document.getElementById('gcUploadPreview');
  const emptyBox    = document.getElementById('gcUploadEmpty');
  const statusBox   = document.getElementById('gcStatusBox');
  const genBtn      = document.getElementById('gcGenBtn');
  const input       = document.getElementById('gcUploadInput');
  if (previewWrap) previewWrap.style.display = 'none';
  if (previewImg) previewImg.src = '';
  if (emptyBox) emptyBox.style.display = '';
  if (statusBox) { statusBox.style.display = 'none'; statusBox.textContent = ''; }
  if (genBtn) genBtn.disabled = true;
  if (input) input.value = '';
}

function ghostCutHandleFile(file) {
  if (!file) return;
  const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!validTypes.includes(file.type)) { showToast(t('uploadFormatErr'), 'error'); return; }
  if (file.size > 10 * 1024 * 1024) { showToast(t('uploadSizeErr'), 'error'); return; }

  const statusBox = document.getElementById('gcStatusBox');
  const genBtn = document.getElementById('gcGenBtn');
  ghostCutUpload_ = { dataUrl: null, category: null, categoryLabel: null };
  if (genBtn) genBtn.disabled = true;

  _resizeImageFile(file, 1600, 0.85).then(async (dataUrl) => {
    const previewWrap = document.getElementById('gcUploadPreviewWrap');
    const previewImg  = document.getElementById('gcUploadPreview');
    const emptyBox    = document.getElementById('gcUploadEmpty');
    if (previewImg) previewImg.src = dataUrl;
    if (previewWrap) previewWrap.style.display = '';
    if (emptyBox) emptyBox.style.display = 'none';

    if (statusBox) { statusBox.style.display = ''; statusBox.style.color = 'var(--gapp-text-secondary,#6B7684)'; statusBox.textContent = '🔍 상품 종류를 분석하는 중...'; }

    try {
      const res = await fetch('/api/ghostcut/classify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: dataUrl }),
      });
      const data = await res.json();

      if (!data.success) {
        if (statusBox) { statusBox.style.color = '#ef4444'; statusBox.textContent = '❌ ' + (data.message || '분석에 실패했습니다. 다시 시도해주세요.'); }
        return;
      }
      if (!data.isClothing) {
        if (statusBox) { statusBox.style.color = '#ef4444'; statusBox.textContent = '❌ 옷(의류) 사진이 아닌 것 같아요. 상품 사진을 다시 업로드해주세요.'; }
        return;
      }
      if (!data.sampleReady) {
        if (statusBox) { statusBox.style.color = '#f59e0b'; statusBox.textContent = '⚠️ 이 상품은 아직 준비 중이에요. 다른 상품으로 시도해주세요.'; }
        return;
      }

      ghostCutUpload_ = { dataUrl, category: data.category, categoryLabel: data.label };
      if (statusBox) { statusBox.style.color = 'var(--gapp-accent,#3182F6)'; statusBox.innerHTML = '<i class="fas fa-check-circle"></i> 상품 이미지 분석이 완료되었습니다. 아래 버튼을 눌러 생성을 시작하세요.'; }
      if (genBtn) genBtn.disabled = false;
    } catch (err) {
      console.error('ghostcut classify error:', err);
      if (statusBox) { statusBox.style.color = '#ef4444'; statusBox.textContent = '❌ 네트워크 오류가 발생했습니다. 다시 시도해주세요.'; }
    }
  });
}

async function startGhostCutGeneration() {
  if (AppState.isGenerating) return;
  if (!ghostCutUpload_.dataUrl || !ghostCutUpload_.category) {
    showToast('상품 이미지를 먼저 업로드해주세요.', 'warning');
    return;
  }

  const genBtn = document.getElementById('gcGenBtn');
  if (genBtn) { genBtn.innerHTML = '<span class="btn-spinner"></span> 생성 중...'; genBtn.disabled = true; }

  if (!AppState.user) {
    AppState.pendingGeneration = true;
    if (genBtn) { genBtn.innerHTML = '<i class="fas fa-wand-magic-sparkles"></i> AI 생성 시작'; genBtn.disabled = false; }
    openModal('loginModal');
    return;
  }

  AppState.isGenerating = true;
  changeStep(3);
  const step3Nav = document.getElementById('step3Nav');
  if (step3Nav) step3Nav.style.display = 'none';
  const genView = document.getElementById('generatingView');
  if (genView) { genView.style.display = ''; genView.classList.add('active'); }

  updateProgress(0, '시작 중...');
  setMsgState('msg1', 'current');
  startGcLoadingImageSlideshow();

  const sessionToken = localStorage.getItem('lookbook_token') || '';
  const count = 1;

  try {
    updateProgress(10, '상품 이미지 분석 중...');
    const startRes = await fetch('/api/ghostcut/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
      body: JSON.stringify({ productImageUrl: ghostCutUpload_.dataUrl, category: ghostCutUpload_.category }),
    });

    if (startRes.status === 401) {
      showToast(t('loginRequired'), 'error');
      _ghostCutResetToStep1();
      return;
    }
    if (!startRes.ok) {
      const errData = await startRes.json().catch(() => ({}));
      showToast(errData.error || '생성 요청이 실패했습니다.', 'error');
      _ghostCutResetToStep1();
      return;
    }

    const startData = await startRes.json();
    if (!startData.jobId) throw new Error('생성 요청 실패: Job ID 없음');

    AppState.currentJobId = startData.jobId;
    AppState.lastJobId = startData.jobId;
    AppState.lastGenParams = null; // 누끼컷 결과는 모델컷 재생성(regenImage) 대상이 아님

    if (startData.isFallback) {
      console.warn('[GhostCut] Atlas Cloud 요청 실패 — 데모 이미지로 대체:', startData.error);
      updateProgress(50, '이미지 합성 중...');
      setMsgState('msg1', 'done'); setMsgState('msg2', 'current');
      await sleep(1200);
      updateProgress(100, '완료!');
      setMsgState('msg2', 'done'); setMsgState('msg5', 'current');
      completeGeneration(generateFallbackImages(count), true);
      return;
    }

    updateProgress(20, '고스트 마네킹 스타일로 합성 중...');
    setMsgState('msg1', 'done');
    setMsgState('msg2', 'current');

    try {
      localStorage.setItem('lookbook_pending_gen', JSON.stringify({
        jobId: startData.jobId, count, lastGenParams: null, startedAt: Date.now(),
      }));
    } catch (e) { /* 저장 공간 부족 등은 무시 */ }

    await pollGenerationStatus(startData.jobId, count);

  } catch (err) {
    console.error('GhostCut generation error:', err);
    showToast('생성 중 오류가 발생했습니다: ' + err.message, 'error');
    AppState.isGenerating = false;
    stopNewsRotator();
    stopGcLoadingImageSlideshow();
    localStorage.removeItem('lookbook_pending_gen');
    _ghostCutResetToStep1();
  }
}

function _ghostCutResetToStep1() {
  changeStep(1);
  const step3Nav = document.getElementById('step3Nav');
  if (step3Nav) step3Nav.style.display = '';
  const genView = document.getElementById('generatingView');
  if (genView) genView.classList.remove('active');
  const genBtn = document.getElementById('gcGenBtn');
  if (genBtn) { genBtn.innerHTML = '<i class="fas fa-wand-magic-sparkles"></i> AI 생성 시작'; genBtn.disabled = false; }
}

function shuffleArray(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 앞 FRONT_RESERVE자리는 남성 모델 제외(여성 선호 사용자가 다수라 초반 이탈 방지),
// 그 다음 자리부터는 (남은 여성 + 전체 남성)을 완전 랜덤으로 섞음 — 남성도 너무
// 뒤로 밀리지 않고 5번째 자리부터는 자연스럽게 랜덤 등장.
function shuffleModelsGenderFrontReserve(models) {
  const FRONT_RESERVE = 4
  const male = models.filter(m => m.gender === '남성')
  const rest = shuffleArray(models.filter(m => m.gender !== '남성'))
  const front = rest.slice(0, FRONT_RESERVE)
  const remaining = shuffleArray([...rest.slice(FRONT_RESERVE), ...male])
  return [...front, ...remaining]
}

// ─────────────────────────────────────────────────────────
// API: 모델 로드 (aifashion.co.kr)
// ─────────────────────────────────────────────────────────
async function loadModelsFromAPI() {
  try {
    const res = await fetch('/api/presets/models');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    AppState.allModels = data.models || [];
    // 모델 노출 순서 랜덤화 — 앞 4자리는 남성 제외(여성 선호 사용자 다수), 5번째 자리부터는 랜덤 혼합
    AppState.allModels = shuffleModelsGenderFrontReserve(AppState.allModels);
    AppState.filteredModels = [...AppState.allModels];

    const wrap = document.getElementById('modelGridWrap');
    const loading = document.getElementById('modelsLoading');
    if (AppState.allModels.length === 0) {
      if (loading) {
        loading.style.display = '';
        loading.innerHTML = t('noModels');
      }
    } else {
      showGrid('modelsLoading', 'modelSwipeWrap', () => renderModelGrid(AppState.allModels));
    }
  } catch (err) {
    console.error('Models load error:', err);
    const loading = document.getElementById('modelsLoading');
    if (loading) {
      loading.style.display = '';
      loading.innerHTML = t('modelLoadFail');
    }
  }
}

// 1단계 신발/가방 슬롯에 업로드된 이미지의 AI 분류 결과(accessoryItem.type)에 따라
// 3단계 배경 그리드에 적용할 필터('bag'|'shoe'|'all')를 결정한다. 가방이면 가방 배경
// 전용 풀로, 신발이면 신발 배경 전용 풀로만 보여줘 촬영 소품과 무관한 배경을 고르지
// 않도록 한다 — loadBackgroundsFromAPI/goToStep 양쪽에서 동일하게 사용.
function accessoryBgFilter() {
  const type = AppState.accessoryItem && AppState.accessoryItem.type;
  if (type === 'BAG') return 'bag';
  if (type === 'SHOE') return 'shoe';
  return 'all';
}

// ─────────────────────────────────────────────────────────
// API: 배경 로드 (aifashion.co.kr)
// ─────────────────────────────────────────────────────────
async function loadBackgroundsFromAPI() {
  try {
    const bgFilter = accessoryBgFilter();
    AppState.backgroundsFilterTag = bgFilter;
    const bgUrl = bgFilter === 'all' ? '/api/presets/backgrounds' : ('/api/presets/backgrounds?filter=' + bgFilter);
    const res = await fetch(bgUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    const allBgs = data.backgrounds || [];
    // 관리자가 지정한 기본 슬롯(관리자페이지 "그리드 1번에 고정")은 셔플 대상에서 제외하고
    // 항상 맨 앞에 고정 노출한다. 사용자에게는 일반 배경 카드와 동일하게 표시됨(별도 표기 없음).
    const defaultBg = allBgs.find(b => b.isDefault);
    const shuffled = allBgs.filter(b => !b.isDefault);

    // 나머지 배경 노출 순서 랜덤화
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    AppState.allBackgrounds = defaultBg ? [defaultBg, ...shuffled] : shuffled;
    AppState.filteredBackgrounds = [...AppState.allBackgrounds];

    const wrap = document.getElementById('bgGridWrap');
    const loading = document.getElementById('bgsLoading');
    if (AppState.allBackgrounds.length === 0) {
      if (loading) {
        loading.style.display = '';
        loading.innerHTML = t('noBgs');
      }
    } else {
      showGrid('bgsLoading', 'bgSwipeWrap', () => renderBgGrid(AppState.allBackgrounds));
    }
  } catch (err) {
    console.error('Backgrounds load error:', err);
    const loading = document.getElementById('bgsLoading');
    if (loading) {
      loading.style.display = '';
      loading.innerHTML = t('bgLoadFail');
    }
  }
}

// ─────────────────────────────────────────────────────────
// FALLBACK DATA (API 실패 시)
// ─────────────────────────────────────────────────────────
function getFallbackModels() {
  // 관리자 업로드 커스텀 모델만 사용 — 기본 폴백 없음
  return [];
}

function getFallbackBackgrounds() {
  // 관리자 업로드 커스텀 배경만 사용 — 기본 폴백 없음
  return [];
}

// ─────────────────────────────────────────────────────────
// STEP NAVIGATION
// ─────────────────────────────────────────────────────────
function goToStep(step) {
  if (step >= AppState.currentStep) return;
  changeStep(step);
}

function nextStep(currentStep) {
  if (currentStep === 1) {
    const hasAny = SLOT_CATS.some(cat => slotData[cat] !== null) || accessoryData !== null;
    if (!hasAny) {
      showToast(t('uploadHint'), 'warning');
      return;
    }
  }
  // Step 2: 모델 미선택 시 랜덤 자동 선택
  if (currentStep === 2 && !AppState.selectedModel) {
    const pool = AppState.allModels.length > 0 ? AppState.allModels : getFallbackModels();
    if (pool.length > 0) {
      const random = pool[Math.floor(Math.random() * pool.length)];
      AppState.selectedModel = random;
      showToast(t('randomModel', random.name || '#' + random.id), 'info');
    }
  }
  // Step 3: 배경 미선택 시 랜덤 자동 선택
  if (currentStep === 3 && !AppState.selectedBg) {
    const pool = AppState.allBackgrounds.length > 0 ? AppState.allBackgrounds : getFallbackBackgrounds();
    if (pool.length > 0) {
      const random = pool[Math.floor(Math.random() * pool.length)];
      AppState.selectedBg = random;
      showToast(t('randomBg', random.name), 'info');
    }
  }

  changeStep(currentStep + 1);
}

function prevStep(currentStep) {
  if (currentStep <= 1) {
    window.location.href = '/dashboard';
    return;
  }
  changeStep(currentStep - 1);
}


function changeStep(newStep) {
  const prev = AppState.currentStep;

  // 동일 step 전환은 무시 (prev 클래스 오염 방지)
  if (newStep === prev) return;

  // gslide 전환 (새 구조)
  const allSlides = document.querySelectorAll('.gslide');
  allSlides.forEach(s => { s.classList.remove('active','prev'); s.style.transform = ''; });

  const newSlide = document.getElementById(`step-${newStep}`);
  const oldSlide = document.getElementById(`step-${prev}`);

  if (oldSlide) oldSlide.classList.add('prev');
  if (newSlide) newSlide.classList.add('active');

  // 뒤로 가면 방향 반전
  if (newStep < prev) {
    if (oldSlide) { oldSlide.classList.remove('prev'); oldSlide.style.transform='translateX(100%)'; }
    if (newSlide) { newSlide.style.transform='translateX(0)'; }
    // 트랜지션 후 인라인 스타일 정리
    setTimeout(() => {
      if (oldSlide) oldSlide.style.transform = '';
      if (newSlide) newSlide.style.transform = '';
    }, 300);
  }

  // gstep 인디케이터 업데이트 (3단계)
  for (let i = 1; i <= 3; i++) {
    const dot  = document.getElementById(`gs${i}`);
    const line = document.getElementById(`gl${i}`);
    if (dot) {
      dot.classList.remove('active','done');
      if (i < newStep)        dot.classList.add('done');
      else if (i === newStep) dot.classList.add('active');
    }
    if (line) line.classList.toggle('done', i < newStep);
  }

  AppState.currentStep = newStep;

  // Step 2: 모델 그리드
  if (newStep === 2) {
    if (AppState.allModels.length > 0) {
      showGrid('modelsLoading', 'modelSwipeWrap', () => renderModelGrid(AppState.allModels));
    } else {
      loadModelsFromAPI();
    }
  }

  // Step 3: 배경 그리드
  if (newStep === 3) {
    // 신발/가방 업로드 여부 및 종류에 따라 필터(전체/가방 전용/신발 전용)가 달라지므로,
    // 캐시된 목록이 현재 필요한 필터와 다르면(1단계를 다시 오가며 소품을 추가/교체/제거한
    // 경우 등) 재조회한다.
    const desiredBgFilter = accessoryBgFilter();
    if (AppState.allBackgrounds.length > 0 && AppState.backgroundsFilterTag === desiredBgFilter) {
      showGrid('bgsLoading', 'bgSwipeWrap', () => renderBgGrid(AppState.allBackgrounds));
    } else {
      loadBackgroundsFromAPI();
    }
  }
}

// 로딩 숨기고 그리드 표시 헬퍼
function showGrid(loadingId, gridId, renderFn) {
  const loading = document.getElementById(loadingId);
  const grid    = document.getElementById(gridId);
  if (loading) loading.style.display = 'none';
  if (grid)    grid.style.display    = '';
  if (renderFn) renderFn();
}

// ─────────────────────────────────────────────────────────
// STEP 1: 슬롯 기반 의류 업로드 (상의 / 하의 / 전체)
// 사용자가 직접 카테고리를 선택해 업로드 → 분류 오류 없음
// ─────────────────────────────────────────────────────────

// AppState.clothingItems 는 슬롯별로 최대 1장씩, 카테고리가 key
// { TOP: {dataUrl, file} | null, BOTTOM: ..., DRESS: ... }
// 기존 clothingItems 배열도 generation 요청 시 슬롯 데이터로 채워서 유지

const SLOT_CATS = ['TOP', 'BOTTOM', 'DRESS'];
const SLOT_LABEL = { TOP: '상의', BOTTOM: '하의', DRESS: '전체' };

// 슬롯별 데이터 저장 (null = 비어 있음)
const slotData = { TOP: null, BOTTOM: null, DRESS: null };
// 슬롯별 AI 의류 검증 진행 중 여부
const slotValidating = { TOP: false, BOTTOM: false, DRESS: false };

// ── 상의/하의 ↔ 전체 상호 배타 ──
// 상의 또는 하의를 먼저 올리면 전체는 잠기고, 전체를 먼저 올리면 상의/하의가 잠김.
// (부분 조합과 전체를 동시에 올리면 생성 시 뒤섞여 오류 이미지가 나오는 문제 방지)
function getDisabledSlotCats() {
  if (slotData.DRESS !== null) return ['TOP', 'BOTTOM'];
  if (slotData.TOP !== null || slotData.BOTTOM !== null) return ['DRESS'];
  return [];
}
function isSlotDisabled(cat) {
  return getDisabledSlotCats().includes(cat);
}

// ── label for= 방식: 이미 채워진 슬롯이면 파일선택창 열기 차단 ──
// label 클릭 시 호출. 이미 이미지가 있으면 false 반환 → label의 for= 동작 억제
function handleSlotLabelClick(e, cat) {
  // ✕ 버튼 클릭은 removeSlot()에서 처리 → label 기본동작 억제
  if (e.target.closest('.cslot-remove')) return false;
  // 이미 채워진 슬롯 또는 검증 중인 슬롯: 파일 선택창 열지 않음
  if (slotData[cat] || slotValidating[cat]) return false;
  // 상의/하의 ↔ 전체 상호 배타로 잠긴 슬롯: 이유 안내 후 차단
  if (isSlotDisabled(cat)) {
    showToast(t('slotLockedErr', cat), 'error');
    return false;
  }
  // 비어 있으면 label for= 연결로 파일 선택창 열림 (브라우저 네이티브 동작)
  return true;
}

// ── 레거시 호환 (혹시 남은 onclick 에서 호출될 경우 대비) ──
function triggerSlotInput(cat) {
  if (slotData[cat]) return;
  const input = document.getElementById(`fileInput-${cat}`);
  if (input) input.click();
}

// ── 드래그 이벤트 ──
function handleSlotDragOver(e, cat) {
  e.preventDefault();
  e.stopPropagation();
  if (slotData[cat] || slotValidating[cat] || isSlotDisabled(cat)) return; // 이미 채워졌거나 검증 중이거나 잠긴 슬롯은 무시
  document.getElementById(`slot-${cat}`)?.classList.add('drag-over');
}
function handleSlotDragLeave(e, cat) {
  const slot = document.getElementById(`slot-${cat}`);
  if (slot && !slot.contains(e.relatedTarget)) {
    slot.classList.remove('drag-over');
  }
}
function handleSlotDrop(e, cat) {
  e.preventDefault();
  e.stopPropagation();
  document.getElementById(`slot-${cat}`)?.classList.remove('drag-over');
  if (slotData[cat] || slotValidating[cat]) return; // 이미 채워졌거나 검증 중인 슬롯 무시
  if (isSlotDisabled(cat)) { showToast(t('slotLockedErr', cat), 'error'); return; }
  const file = e.dataTransfer.files?.[0];
  if (file) processSlotFile(file, cat);
}

// ── 파일 input change ──
function handleSlotFileSelect(e, cat) {
  const file = e.target.files?.[0];
  if (file) processSlotFile(file, cat);
  e.target.value = ''; // 같은 파일 재선택 허용
}

// ── 공통: 파일 유효성 검사 + 슬롯에 저장 ──
function processSlotFile(file, cat) {
  if (isSlotDisabled(cat)) { showToast(t('slotLockedErr', cat), 'error'); return; }
  const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!validTypes.includes(file.type)) {
    showToast(t('uploadFormatErr'), 'error');
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    showToast(t('uploadSizeErr'), 'error');
    return;
  }

  const onReady = async (dataUrl) => {
    // 옷이 아닌 이미지(강아지, 풍경 등)를 올려 이상한 결과가 나오는 것을 사전 차단
    slotValidating[cat] = true;
    renderSlots();
    updateNextBtn1();
    let isClothing = true;
    try {
      const vr = await fetch('/api/validate/clothing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: dataUrl, cat }),
      });
      const vd = await vr.json();
      if (vd && vd.isClothing === false) isClothing = false;
    } catch (err) {
      console.warn('의류 이미지 검증 실패, 통과 처리:', err); // 검증 자체가 실패하면 업로드는 막지 않음
    }
    slotValidating[cat] = false;
    if (!isClothing) {
      showToast(t('notClothingErr', cat), 'error');
      renderSlots();
      updateNextBtn1();
      return;
    }
    slotData[cat] = { file, dataUrl };
    syncClothingItems();
    renderSlots();
    updateNextBtn1();
  };

  // 원본 해상도가 크면(특히 "전체" 등 풀샷) base64 payload가 너무 커져
  // AI 생성 요청이 간헐적으로 실패하는 원인이 됨 — 업로드 시 다운스케일 압축
  _resizeImageFile(file, 1600, 0.85).then(onReady).catch((err) => {
    console.warn('이미지 리사이즈 실패, 원본으로 대체:', err);
    const reader = new FileReader();
    reader.onload = (ev) => onReady(ev.target.result);
    reader.readAsDataURL(file);
  });
}

// 업로드 이미지를 캔버스로 다운스케일 + JPEG 재압축 (Atlas Cloud 전송 payload 절감)
function _resizeImageFile(file, maxDim, quality) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        let { width, height } = img;
        if (width <= maxDim && height <= maxDim) {
          // 이미 충분히 작으면 원본 화질 유지
          resolve(ev.target.result);
          return;
        }
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        // 투명 PNG 대비 흰 배경 채우기
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

// ── 슬롯 삭제 ──
function removeSlot(e, cat) {
  e.stopPropagation(); // 슬롯 클릭 전파 방지
  slotData[cat] = null;
  syncClothingItems();
  renderSlots();
  updateNextBtn1();
}

// ── slotData → AppState.clothingItems 동기화 (generation 요청에서 사용) ──
function syncClothingItems() {
  AppState.clothingItems = SLOT_CATS
    .filter(cat => slotData[cat] !== null)
    .map(cat => ({
      id:       `slot-${cat}`,
      file:     slotData[cat].file,
      dataUrl:  slotData[cat].dataUrl,
      category: cat,
      label:    SLOT_LABEL[cat],
      classifying: false,
    }));

  // 레거시 호환
  AppState.uploadedFile     = AppState.clothingItems[0]?.file     || null;
  AppState.uploadedImageUrl = AppState.clothingItems[0]?.dataUrl  || null;
}

// ── 슬롯 UI 렌더링 ──
function renderSlots() {
  SLOT_CATS.forEach(cat => {
    const slot       = document.getElementById(`slot-${cat}`);
    const body       = document.getElementById(`slot-body-${cat}`);
    const removeBtn  = document.getElementById(`slot-remove-${cat}`);
    if (!slot || !body) return;

    const data = slotData[cat];

    if (slotValidating[cat]) {
      // AI 의류 검증 중 → 스피너 표시
      slot.classList.remove('cslot--filled');
      body.innerHTML = `
        <span class="cslot-empty">
          <span class="btn-spinner dark"></span>
          <span class="cslot-hint">${t('validatingClothing')}</span>
        </span>`;
      if (removeBtn) removeBtn.classList.add('hidden');
    } else if (data) {
      // 이미지 있음 → 썸네일 표시 + label for= 비활성화 (pointer-events:none 로 파일창 방지)
      slot.classList.add('cslot--filled');
      body.innerHTML = `<img src="${data.dataUrl}" alt="${SLOT_LABEL[cat]}" class="cslot-img" />`;
      if (removeBtn) removeBtn.classList.remove('hidden');
    } else if (isSlotDisabled(cat)) {
      // 상의/하의 ↔ 전체 상호 배타로 잠김 → 비활성 플레이스홀더
      slot.classList.remove('cslot--filled');
      slot.classList.add('cslot--disabled');
      body.innerHTML = `
        <span class="cslot-empty">
          <span class="cslot-plus cslot-lock-icon"><i class="fas fa-lock"></i></span>
        </span>`;
      if (removeBtn) removeBtn.classList.add('hidden');
      return;
    } else {
      // 비어 있음 → 플레이스홀더 (span 태그 — label 내부에서도 block처럼 동작)
      slot.classList.remove('cslot--filled');
      body.innerHTML = `
        <span class="cslot-empty">
          <span class="cslot-plus">＋</span>
          <span class="cslot-hint">탭하여 사진 선택</span>
        </span>`;
      if (removeBtn) removeBtn.classList.add('hidden');
    }
    slot.classList.remove('cslot--disabled');
  });
}

// ── 다음 버튼: 슬롯 1개 이상(의류 또는 신발/가방) 채워지면 활성화 ──
function updateNextBtn1() {
  const btn = document.getElementById('nextBtn1');
  if (!btn) return;
  const hasAny = SLOT_CATS.some(cat => slotData[cat] !== null) || accessoryData !== null;
  const validating = SLOT_CATS.some(cat => slotValidating[cat]) || accessoryValidating;
  btn.disabled = !hasAny || validating;
}

// ── 전체 초기화 (레거시 resetUpload 호환) ──
function resetUpload() {
  SLOT_CATS.forEach(cat => { slotData[cat] = null; });
  syncClothingItems();
  renderSlots();
  accessoryData = null;
  AppState.accessoryItem = null;
  renderAccessorySlot();
  updateNextBtn1();
}

// ─────────────────────────────────────────────────────────
// STEP 1 (계속): 신발/가방 슬롯 — 의류와 별개로 다룬다(AppState.clothingItems에
// 섞지 않음). 업로드 시 AI가 신발/가방/주얼리 및 클래식/캐주얼 스타일을 분류해
// AppState.accessoryItem에 저장한다 — 이 분류 결과는 다음 단계(의상 자동생성)에서
// 사용될 예정이며, 아직 생성 요청 자체에는 반영되지 않는다.
// ─────────────────────────────────────────────────────────

const ACCESSORY_TYPE_LABEL = { SHOE: '신발', BAG: '가방', JEWELRY: '주얼리', UNKNOWN: '액세서리' };
const ACCESSORY_SUBCAT_LABEL = { CLASSIC: '클래식', CASUAL: '캐주얼' };

let accessoryData = null;       // { file, dataUrl, type, subCategory } | null
let accessoryValidating = false;

function handleAccessoryLabelClick(e) {
  if (e.target.closest('.cslot-remove')) return false;
  if (accessoryData || accessoryValidating) return false;
  return true;
}

function handleAccessoryDragOver(e) {
  e.preventDefault();
  e.stopPropagation();
  if (accessoryData || accessoryValidating) return;
  document.getElementById('slot-ACCESSORY')?.classList.add('drag-over');
}
function handleAccessoryDragLeave(e) {
  const slot = document.getElementById('slot-ACCESSORY');
  if (slot && !slot.contains(e.relatedTarget)) slot.classList.remove('drag-over');
}
function handleAccessoryDrop(e) {
  e.preventDefault();
  e.stopPropagation();
  document.getElementById('slot-ACCESSORY')?.classList.remove('drag-over');
  if (accessoryData || accessoryValidating) return;
  const file = e.dataTransfer.files?.[0];
  if (file) processAccessoryFile(file);
}
function handleAccessoryFileSelect(e) {
  const file = e.target.files?.[0];
  if (file) processAccessoryFile(file);
  e.target.value = '';
}

function processAccessoryFile(file) {
  const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!validTypes.includes(file.type)) { showToast(t('uploadFormatErr'), 'error'); return; }
  if (file.size > 10 * 1024 * 1024) { showToast(t('uploadSizeErr'), 'error'); return; }

  const onReady = async (dataUrl) => {
    accessoryValidating = true;
    renderAccessorySlot();
    updateNextBtn1();
    let result = { isAccessory: true, type: 'UNKNOWN', subCategory: null };
    try {
      const vr = await fetch('/api/validate/accessory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: dataUrl }),
      });
      const vd = await vr.json();
      if (vd) result = vd;
    } catch (err) {
      console.warn('신발/가방 분류 실패, 통과 처리:', err);
    }
    accessoryValidating = false;
    if (result.isAccessory === false) {
      showToast('신발, 가방, 또는 주얼리 사진을 올려주세요.', 'error');
      renderAccessorySlot();
      updateNextBtn1();
      return;
    }
    accessoryData = { file, dataUrl, type: result.type || 'UNKNOWN', subCategory: result.subCategory || null };
    AppState.accessoryItem = { file, dataUrl, type: accessoryData.type, subCategory: accessoryData.subCategory };
    renderAccessorySlot();
    updateNextBtn1();
  };

  _resizeImageFile(file, 1600, 0.85).then(onReady).catch((err) => {
    console.warn('이미지 리사이즈 실패, 원본으로 대체:', err);
    const reader = new FileReader();
    reader.onload = (ev) => onReady(ev.target.result);
    reader.readAsDataURL(file);
  });
}

function removeAccessorySlot(e) {
  e.stopPropagation();
  accessoryData = null;
  AppState.accessoryItem = null;
  renderAccessorySlot();
  updateNextBtn1();
}

function renderAccessorySlot() {
  const slot = document.getElementById('slot-ACCESSORY');
  const body = document.getElementById('slot-body-ACCESSORY');
  const removeBtn = document.getElementById('slot-remove-ACCESSORY');
  if (!slot || !body) return;

  if (accessoryValidating) {
    slot.classList.remove('cslot--filled');
    body.innerHTML = `
      <span class="cslot-empty">
        <span class="btn-spinner dark"></span>
        <span class="cslot-hint">분석 중...</span>
      </span>`;
    if (removeBtn) removeBtn.classList.add('hidden');
  } else if (accessoryData) {
    slot.classList.add('cslot--filled');
    const typeLabel = ACCESSORY_TYPE_LABEL[accessoryData.type] || '액세서리';
    const subLabel = ACCESSORY_SUBCAT_LABEL[accessoryData.subCategory] || '';
    const badgeText = subLabel ? `${typeLabel} · ${subLabel}` : typeLabel;
    body.innerHTML = `
      <img src="${accessoryData.dataUrl}" alt="신발/가방" class="cslot-img" />
      <span class="cslot-accessory-badge">${badgeText}</span>`;
    if (removeBtn) removeBtn.classList.remove('hidden');
  } else {
    slot.classList.remove('cslot--filled');
    body.innerHTML = `
      <span class="cslot-empty">
        <span class="cslot-plus">＋</span>
        <span class="cslot-hint">탭하여 사진 선택</span>
      </span>`;
    if (removeBtn) removeBtn.classList.add('hidden');
  }
}

// ─────────────────────────────────────────────────────────
// STEP 2/3: PC 스크롤 화살표
// ─────────────────────────────────────────────────────────

function gridScroll(wrapId, direction) {
  const wrap = document.getElementById(wrapId);
  if (!wrap) return;
  const scrollAmt = wrap.clientHeight * 0.7;
  wrap.scrollBy({ top: direction === 'left' ? -scrollAmt : scrollAmt, behavior: 'smooth' });
}

// 스크롤 화살표 표시/숨김 업데이트
function updateGridScrollBtns(wrapId) {
  const wrap = document.getElementById(wrapId);
  if (!wrap) return;
  const prefix = wrapId === 'modelGridWrap' ? 'model' : 'bg';
  const leftBtn = document.getElementById(`${prefix}ScrollLeft`);
  const rightBtn = document.getElementById(`${prefix}ScrollRight`);
  if (leftBtn) leftBtn.style.opacity = wrap.scrollTop > 10 ? '1' : '0.3';
  if (rightBtn) {
    const atBottom = wrap.scrollTop + wrap.clientHeight >= wrap.scrollHeight - 10;
    rightBtn.style.opacity = atBottom ? '0.3' : '1';
  }
}

// ─────────────────────────────────────────────────────────
// STEP 2: Model Selection — 그리드 UI
// ─────────────────────────────────────────────────────────

// fixGridHeight — 새 구조에서는 CSS flex:1 로 자동처리, 빈 함수 유지
function fixGridHeight(wrapId) { /* no-op: CSS .gslide-grid { flex:1 } 으로 처리 */ }

// ─────────────────────────────────────────────────────────
// 공용 스와이프 카드 스택 컴포넌트 (모델/배경 선택에서 재사용)
// 좌우 스와이프(또는 화살표 버튼) = 이전/다음 카드, 위로 스와이프(또는 하단 버튼) = 선택
// ─────────────────────────────────────────────────────────
function initSwipeStack(opts) {
  const stackEl = document.getElementById(opts.stackId);
  if (!stackEl) return null;
  const stackArea = stackEl.parentElement; // .swipe-stack-area

  const state = { index: 0, items: opts.items || [] };
  const drag = { active: false, card: null, startX: 0, startY: 0, dx: 0, dy: 0, lastX: 0, lastTime: 0, velocity: 0 };
  const SWIPE_THRESHOLD = 60;
  const EXIT_MS = 460; // 카드 넘어가는 속도를 한 번 더 늦춰달라는 요청 반영 (기존 380ms)
  const EASE = 'cubic-bezier(.22,1,.36,1)'; // 참고 영상과 같은 부드러운 ease-out 곡선
  let navigating = false; // 넘김 애니메이션 도중 중복 트리거 방지
  let hasRenderedOnce = false; // 첫 렌더(페이지 로드)에는 mount 애니메이션을 주지 않기 위한 플래그
  let skipMountAnim = false; // exitAndAdvance가 FLIP으로 이미 가운데까지 이동시킨 직후의 render()에서는
                              // 별도의 페이드인 mount 애니메이션을 다시 걸지 않기 위한 1회성 플래그

  // 끝까지 가면 처음으로 이어지는 순환 인덱스
  function wrapIndex(i) {
    const n = state.items.length;
    if (n === 0) return 0;
    return ((i % n) + n) % n;
  }
  function currentItem() { return state.items[state.index]; }

  function cardEl(item, role) {
    const card = document.createElement('div');
    card.className = `swipe-card role-${role}`;
    card.innerHTML = opts.renderCard(item) +
      '<div class="swipe-card-tap-badge"><i class="fas fa-check"></i></div>';
    return card;
  }

  // 화면 전체 배경(.gslide-bg-blur)을 현재 카드 사진으로 갱신한다 — 카드에
  // 이미 렌더링된 <img>의 src를 그대로 재사용해 URL 생성 로직 중복을 피한다.
  const bgBlurEl = opts.bgBlurId && document.getElementById(opts.bgBlurId);
  function syncBgBlur(card) {
    if (!bgBlurEl) return;
    const img = card && card.querySelector('img');
    if (img && img.src) bgBlurEl.style.backgroundImage = `url("${img.src}")`;
  }

  // 이전/다음 카드는 더 이상 가운데 카드(.swipe-stack)의 축소 복사본이 아니라,
  // .swipe-stack-area의 좌우 가장자리에 독립적으로 도킹되는 별도 크기의
  // 카드다(CSS의 .swipe-card.role-prev/next 참고) — 가운데 카드 크기에 따라
  // 여백/가시성이 달라지던 문제(뷰포트 비율에 따라 min(vw,dvh) 중 어느 쪽이
  // 적용되느냐에 좌우됨)를 완전히 없애기 위함. .swipe-stack이 아니라
  // stackArea에 직접 붙이므로, render() 시작 시 이전에 붙여둔 peek 카드를
  // 먼저 지워줘야 한다(stackEl.innerHTML='' 로는 안 지워짐).
  function clearPeekCards() {
    stackArea.querySelectorAll(':scope > .swipe-card.role-prev, :scope > .swipe-card.role-next')
      .forEach((el) => el.remove());
  }

  // 스와이프할 때마다 카드가 통째로(이미지 포함) 새로 만들어지다 보니, 이미지가
  // 아직 네트워크에서 안 온 상태로 카드가 나타나 잠깐 깜빡이거나 빈 카드처럼
  // 보이는 문제가 있었다 — 전체 목록의 이미지를 미리 Image()로 받아 브라우저
  // 캐시에 데워두면, 실제 카드에 <img>가 새로 만들어질 때도 이미 캐시에 있는
  // 리소스라 네트워크 왕복 없이 즉시 그려진다.
  // new Image(); img.src = url 만으로는 "네트워크에 요청을 보내 바이트를
  // 캐시에 받아두는 것"까지만 보장하고, 실제 화면에 그리기 전 필요한 "디코딩"은
  // 새 <img> 엘리먼트가 DOM에 붙는 시점에 처음 시작된다 — 이 디코딩 자체가
  // 한 프레임 이상 걸리면(특히 저사양 모바일) 여전히 깜빡임/빈 카드로 보일 수
  // 있다. HTMLImageElement.decode()를 함께 호출해 디코딩까지 미리 끝내두면
  // 나중에 같은 src로 새 <img>가 만들어져도 브라우저의 디코드 캐시를 그대로
  // 재사용해 추가 디코딩 없이 바로 그려진다.
  const preloadedSrcs = new Set();
  function preloadAllImages() {
    if (!opts.getImageSrc) return;
    state.items.forEach((item) => {
      const src = opts.getImageSrc(item);
      if (!src || preloadedSrcs.has(src)) return;
      preloadedSrcs.add(src);
      const img = new Image();
      img.src = src;
      if (img.decode) img.decode().catch(() => {});
    });
  }

  function render() {
    preloadAllImages();
    stackEl.innerHTML = '';
    clearPeekCards();
    const total = state.items.length;
    if (total === 0) {
      stackEl.innerHTML = `<div class="swipe-stack-empty">${opts.emptyText || '표시할 항목이 없습니다.'}</div>`;
      updateFooter();
      return;
    }
    // 카드가 1~2장뿐이어도 이전/다음이 같은 카드를 가리킬 수 있음(순환) — 그래도 그대로 보여준다
    if (total > 1) {
      const prevCard = cardEl(state.items[wrapIndex(state.index - 1)], 'prev');
      stackArea.insertBefore(prevCard, stackEl);
    }
    const curItem = state.items[state.index];
    const curCard = cardEl(curItem, 'current');
    curCard.addEventListener('touchstart', onDragStart, { passive: true });
    curCard.addEventListener('mousedown', onDragStart);
    // 첫 렌더(페이지 로드) 이후부터는 새 가운데 카드가 살짝 작아진 채 옅게
    // 나타났다가 자라나도록 해서, exitAndAdvance의 페이드/확대와 이어지는
    // 하나의 연속된 움직임처럼 보이게 한다 — 단, exitAndAdvance가 FLIP으로
    // peek 카드를 이미 가운데 위치/크기까지 이동시켜 둔 직후의 render()에서는
    // (skipMountAnim) 다시 스케일다운→페이드인을 걸면 방금 끝난 이동 애니메이션
    // 위에 또 다른 애니메이션이 겹쳐 보여 부자연스럽다 — 그 경우는 건너뛴다.
    const doMountAnim = hasRenderedOnce && !skipMountAnim;
    if (doMountAnim) {
      curCard.style.transform = 'scale(0.94)';
      curCard.style.opacity = '0';
    }
    stackEl.appendChild(curCard);
    syncBgBlur(curCard);
    if (doMountAnim) {
      void curCard.offsetWidth; // 강제 리플로우 — 위에서 준 초기 상태가 실제로 적용된 뒤 트랜지션이 걸리도록
      curCard.style.transition = `transform ${EXIT_MS}ms ${EASE}, opacity ${EXIT_MS}ms ${EASE}`;
      curCard.style.transform = 'translateX(0) scale(1)';
      curCard.style.opacity = '1';
    }
    hasRenderedOnce = true;
    skipMountAnim = false;
    // 별도의 "선택" 버튼 없이, 화면 중앙에 있는(현재) 카드가 곧 선택된 항목이다 —
    // 다음 단계/생성 버튼을 누르는 시점에 바로 이 카드가 적용된다.
    opts.onConfirm(curItem);
    if (total > 1) {
      const nextCard = cardEl(state.items[wrapIndex(state.index + 1)], 'next');
      stackArea.appendChild(nextCard);
    }
    updateFooter();
  }

  function onDragStart(e) {
    if (navigating) return;
    const p = e.touches ? e.touches[0] : e;
    drag.active = true;
    drag.card = e.currentTarget;
    drag.card.classList.add('dragging');
    drag.startX = p.clientX; drag.startY = p.clientY; drag.dx = 0; drag.dy = 0;
    drag.lastX = p.clientX;
    drag.lastTime = performance.now();
    drag.velocity = 0;
  }
  function onDragMove(e) {
    if (!drag.active) return;
    const p = e.touches ? e.touches[0] : e;
    drag.dx = p.clientX - drag.startX;
    drag.dy = p.clientY - drag.startY; // 탭/스와이프 구분용으로만 추적 — 카드는 좌우로만 움직임
    // 순간 속도(px/ms) 추적 — 손을 떼는 순간 "얼마나 세게 튕겼는지"를 판단해
    // 플링(fling) 제스처를 인식하는 데 쓴다. 프레임마다의 좌표 흔들림(노이즈)이
    // 그대로 반영되지 않도록 지수이동평균으로 부드럽게 다듬는다.
    const now = performance.now();
    const dt = now - drag.lastTime;
    if (dt > 0) {
      const instVelocity = (p.clientX - drag.lastX) / dt;
      drag.velocity = drag.velocity * 0.7 + instVelocity * 0.3;
    }
    drag.lastX = p.clientX;
    drag.lastTime = now;
    drag.card.style.transform = `translateX(${drag.dx}px) rotate(${drag.dx / 20}deg)`;
  }
  // 모바일 터치는 손가락이 화면에 닿는 순간 접촉면이 바뀌면서 마우스보다 훨씬
  // 큰 좌표 흔들림(보통 10px 이상)이 자연스럽게 발생한다 — 기존 10px는 마우스
  // 기준으로는 적당했지만 실제 터치에서는 "탭"인데도 스와이프 문턱(threshold)에
  // 못 미쳐 아무 반응도 없는 것처럼 보이는 경우가 많았다(=체크 표시가 잘 안
  // 먹히는 문제의 원인). 스와이프로 오인되지 않을 만큼은 여전히 작은 값으로
  // 넉넉하게 올림.
  const TAP_MOVE_TOLERANCE = 22;
  // 손을 뗄 때 순간 속도가 이 값(px/ms)을 넘으면, 이동 거리가 SWIPE_THRESHOLD에
  // 못 미쳐도 "빠르게 튕긴" 플링 제스처로 보고 카드를 넘긴다. 0.5px/ms ≈ 500px/s로,
  // 카드 폭을 반 초 안에 훑고 지나가는 정도의 확실한 손목 스냅에 해당한다.
  const FLING_VELOCITY = 0.5;

  function onDragEnd() {
    if (!drag.active) return;
    drag.active = false;
    const card = drag.card;
    card.classList.remove('dragging');
    const { dx, dy, velocity } = drag;
    const crossedDistance = Math.abs(dx) > SWIPE_THRESHOLD;
    // 탭할 때의 미세한 흔들림까지 플링으로 오인하지 않도록, 최소한
    // TAP_MOVE_TOLERANCE는 넘어간 "방향이 있는" 움직임일 때만 플링으로 인정한다.
    const isFling = !crossedDistance && Math.abs(velocity) > FLING_VELOCITY && Math.abs(dx) > TAP_MOVE_TOLERANCE;
    if ((crossedDistance || isFling) && state.items.length > 1) {
      const direction = (crossedDistance ? dx : velocity) < 0 ? 1 : -1;
      // 세게 튕길수록(플링) 카드가 더 빠르게 반응하도록 전환 시간을 속도에 비례해
      // 단축한다 — 문턱 속도의 1배~2배 사이를 180ms~EXIT_MS 사이로 매핑, 그 이상은
      // 더 줄이지 않도록 clamp.
      const speedFactor = Math.min(Math.abs(velocity) / FLING_VELOCITY, 2);
      const durationMs = isFling ? Math.max(180, EXIT_MS - speedFactor * 90) : EXIT_MS;
      exitAndAdvance(direction, card, durationMs);
    } else {
      // 문턱을 못 넘긴 드래그 — 손을 놓으면 자석에 끌리듯 살짝 튕기며(오버슈트)
      // 가운데로 되돌아오는 스프링 느낌의 바운스로 되돌린다.
      card.style.transition = 'transform 0.38s cubic-bezier(0.34, 1.56, 0.64, 1)';
      card.style.transform = '';
      // 스와이프로 이어지지 않은 순수 탭/클릭 — 이미 선택된(가운데) 카드를
      // 사용자가 직접 짚었다는 반응으로 우측 상단에 파란 체크 아이콘을 보여준다.
      // toggle이었을 때는 두 번째 탭에서 배지가 다시 사라져 "선택이 안 먹힌다"는
      // 오해를 샀다 — 탭할 때마다 항상 보이도록 add로 변경(다음 렌더/스와이프에서
      // 새 카드 엘리먼트가 만들어지며 자연히 초기화됨).
      if (Math.abs(dx) <= TAP_MOVE_TOLERANCE && Math.abs(dy) <= TAP_MOVE_TOLERANCE) {
        card.classList.add('is-tapped');
      }
    }
  }
  document.addEventListener('touchmove', onDragMove, { passive: true });
  document.addEventListener('touchend', onDragEnd);
  document.addEventListener('mousemove', onDragMove);
  document.addEventListener('mouseup', onDragEnd);

  // 특정 role(prev/next)의 CSS가 정하는 "쉬고 있을 때의" 진짜(회전 없는)
  // 위치/크기(rect)를 재는 헬퍼 — 실제로 그 슬롯에 카드가 있든 없든, 보이지
  // 않는 프로브 엘리먼트를 잠깐 붙였다 떼서 값을 읽는다(절대위치라 다른
  // 형제 레이아웃에 영향 없고, 같은 동기 실행 안에서 삽입→측정→제거가 끝나
  // 화면엔 전혀 비치지 않는다).
  // 회전까지 포함한 채로 재면 바운딩 박스가 회전된 사각형 기준으로 부풀어
  // 있어(피타고라스 확장) 실제 크기보다 커 보인다(실측으로 확인됨) — 게다가
  // peek 슬롯은 가운데 슬롯과 레이아웃 폭 자체가 다르므로(55% vs 68%) 단순히
  // transform의 scale 값만 비교해서도 안 되고, 반드시 "회전을 뺀 채로 실제
  // 렌더링된 크기"를 직접 재야 한다. 나가는 카드가 도착해야 할 반대편 peek
  // 슬롯의 정확한 좌표를 구할 때 쓴다.
  function measureRoleRect(role) {
    const probe = document.createElement('div');
    probe.className = `swipe-card role-${role}`;
    probe.style.visibility = 'hidden';
    probe.style.pointerEvents = 'none';
    probe.style.transform = 'translateY(-50%) scale(0.94)'; // .role-prev/next의 resting transform에서 rotate만 뺀 값
    stackArea.appendChild(probe);
    const rect = probe.getBoundingClientRect();
    probe.remove();
    return rect;
  }

  // direction: 1(다음) 또는 -1(이전).
  // "가운데로 이동해야 하는 카드가 중간에서 그냥 나타나는" 것처럼 보이던 문제 —
  // 기존에는 peek 카드가 제자리에서 옅어지며 사라지고, 그와 별개로 완전히 새로운
  // 카드가 가운데서 0->1 페이드인으로 "나타났다." 실제로 peek 위치에 있던
  // 카드가 가운데까지 이동해 오는 것처럼 보이게 하기 위해, FLIP(First-Last-
  // Invert-Play) 기법으로 peek 카드의 현재 화면 좌표(rect)와 가운데 슬롯의
  // 목표 좌표(rect) 차이를 실제 transform(translate+scale+역회전)으로 만들어
  // 그 카드 자신을 가운데까지 이동·확대시킨다. 애니메이션이 끝나면 render()가
  // DOM을 정리하며 진짜 role-current 엘리먼트로 교체하는데, 그때는 이미 시각적
  // 위치/크기가 목표와 동일하므로 교체가 눈에 띄지 않는다.
  function exitAndAdvance(direction, fromCard, durationMs) {
    if (navigating || state.items.length <= 1) return;
    navigating = true;
    // 플링(빠르게 튕기는 스와이프)일수록 durationMs가 더 짧게 넘어온다 — 버튼
    // 클릭 등 속도 정보가 없는 호출은 기본 EXIT_MS를 그대로 쓴다.
    const ms = durationMs || EXIT_MS;
    const card = fromCard || stackEl.querySelector('.swipe-card.role-current');
    if (card) {
      // "가운데서 나가는 카드도 화면 밖으로 사라지는 게 아니라 반대편 peek
      // 자리로 가야 하는 거 아니냐"는 피드백 — 실제로 이 카드(인덱스 i)는
      // 전환이 끝나면 새로운 prev/next 카드로 다시 등장할 항목이다. incoming과
      // 똑같은 FLIP 방식으로, 지금 가운데 위치에서 도착해야 할 반대편 peek
      // 슬롯(role-prev 또는 role-next)의 실제 좌표까지 이동·축소·회전시킨다.
      const targetRole = direction > 0 ? 'prev' : 'next';
      const targetTiltDeg = direction > 0 ? -6 : 6; // .swipe-card.role-prev/next의 resting rotate 값
      const startRect = card.getBoundingClientRect(); // 지금 위치(드래그로 이미 움직여진 상태 포함, 회전 없음)
      const endRect = measureRoleRect(targetRole); // 도착해야 할 반대편 peek 슬롯의 회전 없는 진짜 크기/위치

      const scaleX = endRect.width / startRect.width;
      const scaleY = endRect.height / startRect.height;
      const dx = (endRect.left + endRect.width / 2) - (startRect.left + startRect.width / 2);
      const dy = (endRect.top + endRect.height / 2) - (startRect.top + startRect.height / 2);

      card.style.transition = `transform ${ms}ms ${EASE}, opacity ${ms}ms ${EASE}`;
      // 반대편 peek 슬롯에 도착하면 그 자리의 기존 카드(z-index:1)에 자연스럽게
      // 가려지도록 z-index를 더 낮춰 "가라앉듯" 보이게 한다 — 그 슬롯은 잠시 뒤
      // render()가 바로 이 카드와 같은 항목으로 다시 채우므로 교체가 눈에 안 띈다.
      card.style.zIndex = '0';
      card.style.transform = `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY}) rotate(${targetTiltDeg}deg)`;
      card.style.opacity = '0.78'; // peek 카드의 기본 불투명도와 맞춤 — 도착 후 자연스럽게 "peek 카드처럼" 보이게
    }
    const incoming = stackArea.querySelector(direction > 0 ? '.swipe-card.role-next' : '.swipe-card.role-prev');
    if (incoming) {
      // top:50%+translateY(-50%)(퍼센트 기반 중앙정렬)과 scale/rotate가 섞인 transform
      // 위에 또 scale(scaleX,scaleY)를 덧씌우면, transform-origin 기준 매트릭스 합성
      // 과정에서 안쪽의 translateY(-50%)까지 함께 스케일되어 버려 목표 Y좌표에서
      // 계속 어긋나는 문제가 있었다(실측 확인됨). 이를 피하기 위해 애니메이션
      // 시작 직전에 현재 화면상 실제 위치/크기(rect)를 그대로 px 절대값(left/top/
      // width/height)으로 고정해 퍼센트·중첩 transform을 모두 제거한 뒤, 순수
      // translate+scale 하나만으로 목표 위치까지 이동시킨다.
      //
      // 주의: getBoundingClientRect()는 회전(rotate)까지 반영된 바운딩 박스라
      // 실제 카드보다 부풀어 있다(피타고라스 확장) — 이 부풀려진 크기를 그대로
      // "진짜 크기"로 써서 회전을 제거해버리면, 회전이 사라지는 순간 카드가
      // 실제보다 커 보이며 비율이 어긋난 것처럼 한 프레임 깜빡였다(실측/영상
      // 확인됨). rotate는 자기 중심을 기준으로 돌아가므로 중심 좌표는 회전과
      // 무관하게 그대로다 — 그 중심점에, transform 영향을 받지 않는 실제
      // 레이아웃 크기(offsetWidth/Height)에 현재 화면에 보이는 배율(0.94)을
      // 곱한 "진짜 크기"를 결합해 정확한 시작 박스를 구한다.
      const areaRect = stackArea.getBoundingClientRect();
      const rotatedRect = incoming.getBoundingClientRect(); // 중심점 계산에만 사용(회전 포함 AABB)
      const centerX = rotatedRect.left + rotatedRect.width / 2;
      const centerY = rotatedRect.top + rotatedRect.height / 2;
      const trueWidth = incoming.offsetWidth * 0.94;   // .role-prev/next 기본 scale(0.94)과 동일한 시각 배율
      const trueHeight = incoming.offsetHeight * 0.94;

      incoming.style.zIndex = '3'; // 나가는 카드(0)와 반대편 peek(1)보다 위에서 이동
      incoming.style.transition = 'none';
      incoming.style.transform = 'none';
      incoming.style.top = (centerY - trueHeight / 2 - areaRect.top) + 'px';
      incoming.style.left = (centerX - trueWidth / 2 - areaRect.left) + 'px';
      incoming.style.right = 'auto';
      incoming.style.width = trueWidth + 'px';
      incoming.style.height = trueHeight + 'px';
      void incoming.offsetWidth; // 강제 리플로우 — 위 px 고정 상태를 확정한 뒤 트랜지션이 걸리도록

      const startRect = incoming.getBoundingClientRect(); // px로 고정된 실제(회전 없는 진짜 크기) 시작 rect
      const endRect = stackEl.getBoundingClientRect();     // 도착해야 할 가운데 슬롯의 위치/크기
      const scaleX = endRect.width / startRect.width;
      const scaleY = endRect.height / startRect.height;
      const dx = (endRect.left + endRect.width / 2) - (startRect.left + startRect.width / 2);
      const dy = (endRect.top + endRect.height / 2) - (startRect.top + startRect.height / 2);

      incoming.style.transition = `transform ${ms}ms ${EASE}, opacity ${ms}ms ${EASE}`;
      incoming.style.transform = `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`;
      incoming.style.opacity = '1';
      syncBgBlur(incoming);
    }
    // incoming이 peek 슬롯(prev/next 중 하나)을 비우고 중앙으로 빠져나가는 동안,
    // 그 자리가 render()로 새 카드가 채워지기 전까지 잠깐 비어 보이는 문제 —
    // 한 칸 더 바깥에 있던 카드를 화면 밖에서 미리 만들어 같은 시간(ms) 동안
    // 그 peek 슬롯 자리까지 미끄러져 들어오게 한다. render()가 끝나고 진짜
    // role-prev/next 카드로 교체될 때는 이미 같은 위치에 도착해 있어 교체가
    // 눈에 띄지 않는다(incoming과 동일한 FLIP 원리).
    if (state.items.length > 2) {
      const farRole = direction > 0 ? 'next' : 'prev';
      const farTiltDeg = direction > 0 ? 6 : -6; // .role-next/.role-prev의 resting rotate 값과 동일
      const farItem = state.items[wrapIndex(state.index + direction * 2)];
      const farCard = cardEl(farItem, farRole);
      // CSS의 .role-prev/.role-next가 top/left(또는 right)·width·aspect-ratio로
      // 이미 정확한 최종 위치/크기를 잡아준다 — 여기서는 그 rest 상태의 transform
      // (translateY(-50%) scale(0.94) rotate(deg)) 그대로에 "화면 밖으로 더 나간"
      // 만큼의 translateX(px)만 앞에 끼워 넣고, 그 값만 0으로 줄이며 슬라이드
      // 시킨다. 배율/회전각이 처음부터 끝까지 그대로 유지되므로(깜빡임·비율변화
      // 없이) 이미 기울어진 채로 미끄러져 들어오는 것처럼 보인다.
      const areaRect = stackArea.getBoundingClientRect();
      const farOutsideX = direction > 0 ? areaRect.width * 0.35 : -areaRect.width * 0.35;

      farCard.style.transition = 'none';
      farCard.style.opacity = '0';
      farCard.style.transform = `translateY(-50%) translateX(${farOutsideX}px) scale(0.94) rotate(${farTiltDeg}deg)`;
      stackArea.appendChild(farCard);
      void farCard.offsetWidth; // 강제 리플로우 — 오프셋 시작 상태를 확정한 뒤 트랜지션이 걸리도록

      farCard.style.transition = `transform ${ms}ms ${EASE}, opacity ${ms}ms ${EASE}`;
      farCard.style.transform = `translateY(-50%) scale(0.94) rotate(${farTiltDeg}deg)`;
      farCard.style.opacity = '0.78'; // role-prev/next 기본 불투명도와 동일
    }
    setTimeout(() => {
      state.index = wrapIndex(state.index + direction);
      navigating = false;
      skipMountAnim = true; // 방금 FLIP으로 가운데까지 이동시켰으므로 다시 페이드인하지 않음
      render();
    }, ms);
  }

  function goPrev() { exitAndAdvance(-1); }
  function goNext() { exitAndAdvance(1); }

  function updateFooter() {
    const prevBtn = document.getElementById(opts.prevBtnId);
    const nextBtn = document.getElementById(opts.nextBtnId);
    const total = state.items.length;
    if (prevBtn) prevBtn.disabled = total <= 1;
    if (nextBtn) nextBtn.disabled = total <= 1;
  }

  const prevBtnEl = opts.prevBtnId && document.getElementById(opts.prevBtnId);
  const nextBtnEl = opts.nextBtnId && document.getElementById(opts.nextBtnId);
  if (prevBtnEl) prevBtnEl.onclick = goPrev;
  if (nextBtnEl) nextBtnEl.onclick = goNext;

  render();

  return {
    render,
    setItems(newItems) { state.items = newItems || []; state.index = 0; navigating = false; render(); },
  };
}

let modelSwipeStack = null;
let bgSwipeStack = null;

function modelImageSrc(model) {
  return model.isCustom
    ? `/api/proxy/custom-model/${model.customId}`
    : `/api/proxy/model-image/${model.id}`;
}

function renderModelCardHTML(model) {
  const displayName = model.name && !model.name.match(/^\d+$/)
    ? model.name : `모델 ${model.name || model.id}`;
  const imgSrc = modelImageSrc(model);
  return `<img src="${imgSrc}" alt="${displayName}"
      onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
    <div class="swipe-card-fallback" style="display:none;">${model.gender === '남성' ? '🧍‍♂️' : '🧍‍♀️'}</div>`;
}

function renderModelGrid(models) {
  const onConfirm = (item) => { AppState.selectedModel = item; };

  if (!modelSwipeStack) {
    modelSwipeStack = initSwipeStack({
      stackId: 'modelGrid',
      items: models,
      prevBtnId: 'modelPrevBtn',
      nextBtnId: 'modelNextBtn',
      emptyText: t('swipeNoModels'),
      renderCard: renderModelCardHTML,
      getImageSrc: modelImageSrc,
      bgBlurId: 'modelStepBgBlur',
      onConfirm,
    });
  } else {
    modelSwipeStack.setItems(models);
  }
}

let modelFilterState = { gender: null, age: null, mood: null };

function filterModels(type, value, btn) {
  // 해당 필터 행의 active 해제
  const barId = type === 'gender' ? '#modelFilters' : type === 'age' ? '#modelAgeFilters' : '#modelMoodFilters';
  document.querySelectorAll(barId + ' .filter-tag').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  modelFilterState[type] = (value === 'all') ? null : value;

  // 3가지 필터 동시 적용
  const filtered = AppState.allModels.filter(m => {
    const g = m.gender || '미분류';
    const a = m.age    || '미분류';
    const mo = m.mood  || '미분류';
    if (modelFilterState.gender && g !== modelFilterState.gender) return false;
    if (modelFilterState.age    && a !== modelFilterState.age)    return false;
    if (modelFilterState.mood   && mo !== modelFilterState.mood)  return false;
    return true;
  });
  renderModelGrid(filtered.length > 0 ? filtered : (value === 'all' ? AppState.allModels : []));
}

// ─────────────────────────────────────────────────────────
// STEP 3: Background Selection — 그리드 UI
// ─────────────────────────────────────────────────────────

function bgImageSrc(bg) {
  return bg.isCustom
    ? `/api/proxy/custom-bg/${bg.customId}`
    : `/api/proxy/bg-image/${bg.id}`;
}

function renderBgCardHTML(bg) {
  const imgSrc = bgImageSrc(bg);
  return `${bg.isDefault ? `<span class="swipe-card-badge">기본(${bg.category || '스튜디오'})</span>` : ''}
    <img src="${imgSrc}" alt="${bg.name || ''}"
      onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
    <div class="swipe-card-fallback" style="display:none;">🖼️</div>`;
}

function renderBgGrid(bgs) {
  const onConfirm = (item) => { AppState.selectedBg = item; };

  if (!bgSwipeStack) {
    bgSwipeStack = initSwipeStack({
      stackId: 'bgGrid',
      items: bgs,
      prevBtnId: 'bgPrevBtn',
      nextBtnId: 'bgNextBtn',
      emptyText: t('swipeNoBgs'),
      renderCard: renderBgCardHTML,
      getImageSrc: bgImageSrc,
      bgBlurId: 'bgStepBgBlur',
      onConfirm,
    });
  } else {
    bgSwipeStack.setItems(bgs);
  }
}

function filterBg(category, btn) {
  document.querySelectorAll('.bg-cat').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  if (category === '전체') {
    renderBgGrid(AppState.allBackgrounds);
  } else {
    const filtered = AppState.allBackgrounds.filter(b => b.category === category);
    renderBgGrid(filtered.length > 0 ? filtered : AppState.allBackgrounds);
  }
}

// STEP 5: Generation Options
// ─────────────────────────────────────────────────────────
function selectOption(chip, type) {
  const group = chip.closest('.option-chips');
  if (group) group.querySelectorAll('.option-chip').forEach(c => c.classList.remove('selected'));
  chip.classList.add('selected');
  AppState.genOptions[type] = chip.textContent.trim();
  updateCostDisplay();
}

function updateCostDisplay() {
  // 수량 고정 — 크레딧 표시 불필요 (공란 처리)
}

function updateGenSummary() {
  const modelEl = document.getElementById('sumModel');
  const bgEl = document.getElementById('sumBg');

  if (modelEl) {
    if (AppState.selectedModel) {
      const displayName = AppState.selectedModel.name && !AppState.selectedModel.name.match(/^\d+$/)
        ? AppState.selectedModel.name
        : `모델 ${AppState.selectedModel.name || AppState.selectedModel.id}`;
      const imageUrl = `/api/proxy/model-image/${AppState.selectedModel.id}`;
      modelEl.innerHTML = `<img src="${imageUrl}" alt="${displayName}" style="width:32px;height:40px;object-fit:cover;border-radius:4px;vertical-align:middle;margin-right:6px;" onerror="this.style.display='none'"> ${displayName}`;
    } else {
      modelEl.innerHTML = t('randomAssigned');
    }
  }

  if (bgEl) {
    if (AppState.selectedBg) {
      const imageUrl = `/api/proxy/bg-image/${AppState.selectedBg.id}`;
      bgEl.innerHTML = `<img src="${imageUrl}" alt="${AppState.selectedBg.name}" style="width:48px;height:32px;object-fit:cover;border-radius:4px;vertical-align:middle;margin-right:6px;" onerror="this.style.display='none'"> ${AppState.selectedBg.name}`;
    } else {
      bgEl.innerHTML = t('randomAssigned');
    }
  }
}

// ─────────────────────────────────────────────────────────
// GENERATION - Atlas Cloud API 실제 연동
// ─────────────────────────────────────────────────────────
async function startGeneration() {
  if (AppState.isGenerating) return;

  // 생성 버튼 즉각 눌림 피드백
  const nextBtn3 = document.getElementById('nextBtn3');
  if (nextBtn3) {
    nextBtn3.innerHTML = '<span class="btn-spinner"></span> ' + t('generating');
    nextBtn3.disabled = true;
  }

  // ── 로그인 체크: 미로그인 시 모달 표시 후 리턴 ──
  if (!AppState.user) {
    AppState.pendingGeneration = true;
    if (nextBtn3) { nextBtn3.innerHTML = t('genStart'); nextBtn3.disabled = false; }
    openModal('loginModal');
    return;
  }

  // 배경 미선택 시 랜덤 자동 선택
  if (!AppState.selectedBg) {
    const pool = AppState.allBackgrounds.length > 0 ? AppState.allBackgrounds : getFallbackBackgrounds();
    if (pool.length > 0) {
      const random = pool[Math.floor(Math.random() * pool.length)];
      AppState.selectedBg = random;
      showToast(t('randomBg', random.name), 'info');
    }
  }

  AppState.isGenerating = true;

  // UI: step-3 nav 숨기기, 생성 뷰 표시 (step-3 내부 오버레이)
  const step3Nav = document.getElementById('step3Nav');
  if (step3Nav) step3Nav.style.display = 'none';

  const genView = document.getElementById('generatingView');
  if (genView) genView.classList.add('active');

  // 진행 상태 초기화
  updateProgress(0, '시작 중...');
  setMsgState('msg1', 'current');
  startGenLoadingVideoPlaylist();

  try {
    // 선택된 모델의 description 생성
    const model = AppState.selectedModel;
    const modelDesc = buildModelDescription(model);
    const bg = AppState.selectedBg;

    const count = 1; // 생성 수량 고정 (1장)

    // 의류 이미지 배열 구성 (신규 다중 업로드)
    const clothingImages = AppState.clothingItems.map(ci => ({
      dataUrl:  ci.dataUrl,
      category: ci.category,
      label:    ci.label || '',
    }));

    // 신발/가방 참고 이미지(선택) — 의류와 별개로 전달. 의류가 없으면 서버가
    // 이 분류 결과(클래식/캐주얼)를 참고해 어울리는 의상을 자동 생성한다.
    const accessoryImage = AppState.accessoryItem ? {
      dataUrl:     AppState.accessoryItem.dataUrl,
      type:        AppState.accessoryItem.type || 'UNKNOWN',
      subCategory: AppState.accessoryItem.subCategory || null,
    } : null;

    // 레거시 단일 필드 (서버에서도 하위 호환 처리)
    const clothingImageUrl = AppState.uploadedImageUrl;

    // 생성 요청 시작 — fetch 대기 중 진행 바 애니메이션
    updateProgress(10, '의류 이미지 분석 중...');

    let fakeProgress = 10;
    const fakeProgressMessages = [
      '의류 이미지 분석 중...',
      'AI 이미지 합성 준비 중...',
      '의상·신원 통합 처리 중...',
    ];
    let fakeMsgIdx = 0;
    const fakeTimer = setInterval(() => {
      if (fakeProgress < 30) {
        fakeProgress += 3;
        fakeMsgIdx = Math.min(Math.floor((fakeProgress - 10) / 7), fakeProgressMessages.length - 1);
        updateProgress(fakeProgress, fakeProgressMessages[fakeMsgIdx]);
      }
    }, 2000);

    // 세션 토큰 (로그인 인증용)
    const sessionToken = localStorage.getItem('lookbook_token') || '';

    // 재생성을 위해 파라미터 저장 + 재생성 카운터 초기화
    AppState.lastGenParams = {
      modelId: model?.id,
      modelName: model?.name || '패션 모델',
      modelDesc,
      bgId: bg?.id,
      bgName: bg?.name || '스튜디오',
      bgDesc: bg?.bgDesc || 'clean studio background with professional lighting',
      poseType: AppState.genOptions.pose_type,
      pose: AppState.genOptions.pose,
      ratio: AppState.genOptions.ratio || '9:16',
      resolution: AppState.genOptions.resolution || 'HD',
      count,
      clothingImages,
      clothingImageUrl,
      accessoryImage,
    };
    AppState.regenCount = 0;

    let startRes;
    try {
      startRes = await fetch('/api/generation/start', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Session-Token': sessionToken,
        },
        body: JSON.stringify(AppState.lastGenParams)
      });
    } finally {
      // Step1 완료 (또는 단일단계 요청 완료) → 가짜 진행 타이머 중지
      clearInterval(fakeTimer);
    }

    // 로그인/크레딧 오류 처리
    if (startRes.status === 401) {
      showToast(t('loginRequired'), 'error');
      showStep(1);
      return;
    }
    if (startRes.status === 402) {
      const errData = await startRes.json();
      const need = errData.required ?? 1800;
      const have = errData.available ?? 0;
      showToast(t('creditInsufficient', need, have), 'error');
      // 드롭다운 열어서 충전 버튼 유도
      const userArea = document.getElementById('navUserArea');
      if (userArea) userArea.click();
      showStep(1);
      return;
    }

    const startData = await startRes.json();
    console.log('Generation start response:', startData);

    if (!startData.jobId) {
      throw new Error('생성 요청 실패: Job ID 없음');
    }

    // 크레딧 차감은 다운로드 시점에 수행
    AppState.currentJobId = startData.jobId;
    AppState.lastJobId = startData.jobId; // 이미지 URL 저장용

    // Fallback 처리 (즉시 완료)
    if (startData.isFallback) {
      console.warn('[Generation] Atlas Cloud 요청 실패 — 데모 이미지로 대체:', startData.error);
      updateProgress(30, 'AI 모델 피팅 적용 중...');
      setMsgState('msg1', 'done');
      setMsgState('msg2', 'current');

      await sleep(1500);
      updateProgress(60, '배경 합성 중...');
      setMsgState('msg2', 'done');
      setMsgState('msg3', 'current');

      await sleep(1500);
      updateProgress(85, '이미지 품질 향상 중...');
      setMsgState('msg3', 'done');
      setMsgState('msg4', 'current');

      await sleep(1000);
      updateProgress(100, '완료!');
      setMsgState('msg4', 'done');
      setMsgState('msg5', 'current');

      // 폴백 결과 표시 — Atlas Cloud가 이미지를 받지 못했거나 요청 실패 시 (isFallback: true 필수 전달)
      const fallbackImages = generateFallbackImages(count);
      completeGeneration(fallbackImages, true);
      return;
    }

    // 실제 Atlas Cloud 폴링
    updateProgress(20, 'AI 모델 피팅 적용 중...');
    setMsgState('msg1', 'done');
    setMsgState('msg2', 'current');

    // 페이지 재진입 시 이어서 폴링할 수 있도록 진행 중인 작업 저장
    try {
      localStorage.setItem('lookbook_pending_gen', JSON.stringify({
        jobId: startData.jobId, count, lastGenParams: AppState.lastGenParams, startedAt: Date.now(),
      }));
    } catch (e) { /* 저장 공간 부족 등은 무시 */ }

    await pollGenerationStatus(startData.jobId, count);

  } catch (err) {
    console.error('Generation error:', err);
    showToast(t('genError', err.message), 'error');
    AppState.isGenerating = false;
    stopNewsRotator();
    stopGenLoadingVideoPlaylist();
    localStorage.removeItem('lookbook_pending_gen');

    // UI 복원
    const step3Nav = document.getElementById('step3Nav');
    if (step3Nav) step3Nav.style.display = '';
    const nb3err = document.getElementById('nextBtn3');
    if (nb3err) { nb3err.innerHTML = t('genStart'); nb3err.disabled = false; }
    const genView = document.getElementById('generatingView');
    if (genView) genView.classList.remove('active');
  }
}

// 페이지 재진입 시 진행 중이던 이미지 생성 작업을 이어서 확인
async function resumePendingGeneration() {
  let pending;
  try { pending = JSON.parse(localStorage.getItem('lookbook_pending_gen') || 'null'); } catch (e) { pending = null; }
  if (!pending || !pending.jobId) return;

  // 최대 폴링 시간(3분)을 훌쩍 넘긴 오래된 항목은 폐기
  if (Date.now() - (pending.startedAt || 0) > 20 * 60 * 1000) {
    localStorage.removeItem('lookbook_pending_gen');
    return;
  }

  AppState.lastGenParams = pending.lastGenParams || AppState.lastGenParams;
  AppState.currentJobId = pending.jobId;
  AppState.lastJobId = pending.jobId;
  AppState.isGenerating = true;

  changeStep(3);
  const step3Nav = document.getElementById('step3Nav');
  if (step3Nav) step3Nav.style.display = 'none';
  const genView = document.getElementById('generatingView');
  if (genView) { genView.style.display = ''; genView.classList.add('active'); }

  updateProgress(30, '이전 생성 작업을 이어서 확인하는 중...');
  setMsgState('msg1', 'done');
  setMsgState('msg2', 'current');
  startGenLoadingVideoPlaylist();
  showToast('이전에 시작한 생성 작업을 이어서 진행합니다.', 'info');

  try {
    await pollGenerationStatus(pending.jobId, pending.count || 1);
  } catch (err) {
    console.error('Resume generation error:', err);
    AppState.isGenerating = false;
    stopNewsRotator();
    stopGenLoadingVideoPlaylist();
    localStorage.removeItem('lookbook_pending_gen');
    if (step3Nav) step3Nav.style.display = '';
    if (genView) genView.classList.remove('active');
  }
}

// Atlas Cloud 결과 폴링
async function pollGenerationStatus(jobId, count) {
  let attempts = 0;
  const maxAttempts = 60; // 60회×3초=3분
  const pollDelay = 3000;

  const progressMessages = [
    'AI 모델 피팅 적용 중...',
    '의상·얼굴 통합 합성 중...',
    '씬 조명 적용 중...',
    '이미지 품질 향상 중...',
    '최종 렌더링 중...',
  ];

  while (attempts < maxAttempts) {
    await sleep(pollDelay);
    attempts++;

    try {
      const res = await fetch(`/api/generation/${jobId}/status`);
      const data = await res.json();

      console.log(`Poll attempt ${attempts}:`, data.status, data.progress);

      if (data.status === 'completed') {
        // 완료 처리
        updateProgress(95, '최종 렌더링 중...');
        setMsgState('msg3', 'done');
        setMsgState('msg4', 'done');
        setMsgState('msg5', 'current');

        await sleep(800);
        updateProgress(100, '생성 완료!');
        setMsgState('msg5', 'done');

        completeGeneration(data.images || [], data.isFallback);
        return;

      } else if (data.status === 'failed') {
        throw new Error(data.error || '생성 실패');

      } else {
        // processing
        const progress = Math.min(data.progress || 30, 85);
        const msgIdx = Math.min(
          Math.floor((attempts / maxAttempts) * progressMessages.length),
          progressMessages.length - 1
        );
        updateProgress(20 + progress * 0.65, progressMessages[msgIdx] || '처리 중...');

        // 메시지 상태 업데이트
        if (attempts > 5)  { setMsgState('msg2', 'done'); setMsgState('msg3', 'current'); }
        if (attempts > 15) { setMsgState('msg3', 'done'); setMsgState('msg4', 'current'); }
        if (attempts > 30) { setMsgState('msg4', 'done'); setMsgState('msg5', 'current'); }
      }

    } catch (pollErr) {
      console.error('Poll error:', pollErr);
      if (attempts >= maxAttempts - 5) {
        throw pollErr;
      }
    }
  }

  // 타임아웃 - 폴백으로 처리
  console.warn('Generation timeout, using fallback');
  const fallbackImages = generateFallbackImages(count);
  completeGeneration(fallbackImages, true);
}

// 생성 완료 처리
function completeGeneration(images, isFallback = false) {
  AppState.isGenerating = false;
  stopNewsRotator();
  stopGenLoadingVideoPlaylist();
  localStorage.removeItem('lookbook_pending_gen');

  console.log('completeGeneration called — isFallback:', isFallback, '| images count:', images.length, '| images:', JSON.stringify(images.map(i => ({id:i.id, url: i.url ? i.url.substring(0,80) : null, placeholder: i.placeholder}))));

  // 실제 생성이 실패해서 임시 이미지로 대체된 경우, 사용자에게 명확히 알림
  if (isFallback) {
    showToast(t('genAnalysisErr'), 'error');
  }
  gaEvent('generate_lookbook', { image_count: images.length, is_fallback: !!isFallback });

  // Atlas Cloud 이미지 URL을 서버사이드 프록시로 변환 (CORS 우회)
  const proxiedImages = images.map(img => {
    if (img.url && img.url.startsWith('http')) {
      return { ...img, url: `/api/proxy/gen-image?url=${encodeURIComponent(img.url)}`, originalUrl: img.url };
    }
    return img;
  });

  AppState.generatedImages = proxiedImages;

  // 생성된 이미지 URL을 서버에 저장 (썸네일 미리보기용, 14일 보관)
  // fallback 포함 — 실제 URL이 있으면 무조건 저장 시도
  if (AppState.lastJobId) {
    const realUrls = images
      .filter(img => img.url && img.url.startsWith('http'))
      .map(img => img.url);
    if (realUrls.length > 0) {
      const token = localStorage.getItem('lookbook_token') || '';
      fetch('/api/generation/save-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-Token': token },
        body: JSON.stringify({ job_id: AppState.lastJobId, image_urls: realUrls }),
      }).catch(e => console.warn('[SaveImages] 저장 실패(무시):', e));
    }
    // 실제 URL 없음(placeholder 전용) → 히스토리 썸네일 없이 저장됨 (정상)
  }

  renderResults(proxiedImages);

  // step3Nav 복원 + 생성 버튼 상태 복원
  const step3NavEl = document.getElementById('step3Nav');
  if (step3NavEl) step3NavEl.style.display = '';
  const nb3 = document.getElementById('nextBtn3');
  if (nb3) { nb3.innerHTML = t('genStart'); nb3.disabled = false; }
  // generatingView 숨김
  const genViewEl = document.getElementById('generatingView');
  if (genViewEl) genViewEl.style.display = 'none';

  changeStep(4);

  const count = images.length;
  if (isFallback) {
    showToast(t('genDoneDemo'), 'error');
  } else {
    showToast(t('genDone', count), 'success');
  }
}

// 폴백 이미지 생성 헬퍼
function generateFallbackImages(count) {
  const gradients = [
    ['#FF6B9D', '#FF8C42'],
    ['#3182F6', '#00D4AA'],
    ['#FF6B9D', '#3182F6'],
    ['#F59E0B', '#EF4444'],
    ['#3B82F6', '#4C8DF5'],
    ['#00D4AA', '#3182F6'],
    ['#EC4899', '#F97316'],
    ['#4C8DF5', '#EC4899'],
  ];
  return Array.from({ length: count }, (_, i) => ({
    id: `placeholder_${i + 1}`,
    url: null,
    placeholder: true,
    gradient: `linear-gradient(135deg, ${gradients[i % gradients.length][0]}, ${gradients[i % gradients.length][1]})`,
    title: `AI 피팅컷 #${i + 1}`,
    width: 832,
    height: 1216,
  }));
}

// 모델 설명 생성 (photorealistic 프롬프트용)
function buildModelDescription(model) {
  if (!model) return 'young Asian female fashion model, slim figure, natural look';

  const genderMap = { '여성': 'female', '남성': 'male' };
  const ageMap = {
    '10대': 'teenage', '20대': 'young adult in their 20s',
    '30대': 'adult in their 30s', '40대': 'mature adult in their 40s',
  };
  const bodyMap = {
    '슬림': 'slim', '표준': 'average build', '커브': 'curvy',
    '근육': 'athletic muscular', '플러스': 'plus size',
  };
  const moodMap = {
    '시크': 'chic and sophisticated', '내추럴': 'natural and casual',
    '럭셔리': 'luxurious and elegant', '큐트': 'cute and fresh',
    '캐주얼': 'casual and relaxed', '스트릿': 'street style edgy',
    '청순': 'pure and innocent',
  };
  const skinMap = {
    '밝은': 'light skin tone', '중간': 'medium skin tone', '어두운': 'dark skin tone',
  };

  const parts = [
    ageMap[model.age] || 'young adult',
    genderMap[model.gender] || 'female',
    'Asian',
    bodyMap[model.body] || 'average build',
    'fashion model',
    moodMap[model.mood] ? `with ${moodMap[model.mood]} style` : '',
    skinMap[model.skin] || 'medium skin tone',
  ].filter(Boolean);

  return parts.join(', ');
}

// ─────────────────────────────────────────────────────────
// STEP 6: Results
// ─────────────────────────────────────────────────────────
function renderResults(images) {
  const grid = document.getElementById('resultsGrid');
  if (!grid) return;

  // 새 결과가 렌더링되면 이전 영상 생성 상태/버튼을 초기화 — 영상 생성은 모델컷 전용
  // 기능이라 누끼컷에서는 버튼 자체를 계속 숨김 상태로 유지(2026-08-24 기능 삭제)
  _videoState = { jobId: null, videoUrl: null, polling: false };
  const videoBtn = document.getElementById('videoActionBtn');
  if (videoBtn) {
    if (window.__EZLOOK_MODE__ === 'ghostcut') {
      videoBtn.style.display = 'none';
    } else {
      videoBtn.disabled = false;
      const main = videoBtn.querySelector('.rnb-main');
      if (main) main.innerHTML = '<i class="fas fa-film"></i> 2K 영상 생성';
      const videoSub = document.getElementById('videoActionSub');
      if (videoSub) videoSub.innerHTML = _videoSubHtml(true);
    }
  }
  const downloadSub = document.getElementById('downloadActionSub');
  if (downloadSub) downloadSub.innerHTML = _downloadSubHtml();

  // 새 결과가 렌더링되면 이전 상품의 디테일컷 결과/다운로드 상태도 초기화(누끼컷 전용)
  const detailBtn = document.getElementById('detailCutBtn');
  if (detailBtn) detailBtn.style.display = window.__EZLOOK_MODE__ === 'ghostcut' ? '' : 'none';
  if (window.__EZLOOK_MODE__ === 'ghostcut') _gcImageDownloaded = false;
  const gcRegenBtn = document.getElementById('gcRegenBtn');
  if (gcRegenBtn) gcRegenBtn.style.display = window.__EZLOOK_MODE__ === 'ghostcut' ? '' : 'none';
  const detailSection = document.getElementById('detailCutResultsSection');
  const detailGrid = document.getElementById('detailCutResultsGrid');
  if (detailSection) detailSection.style.display = 'none';
  if (detailGrid) detailGrid.innerHTML = '';
  const infoMsg = document.getElementById('resultInfoMsg');
  if (infoMsg) infoMsg.style.display = '';

  grid.innerHTML = '';

  // 결과 탭 텍스트 업데이트
  const firstTab = document.querySelector('.results-tab');
  if (firstTab) firstTab.textContent = t('fitLabel', images.length);

  images.forEach((img, idx) => {
    const card = document.createElement('div');
    card.className = 'result-card';

    const thumbContent = img.url
      ? `<img
            src="${img.url}"
            alt="${img.title || `피팅컷 #${idx + 1}`}"
            style="width:100%;height:auto;display:block;"
            draggable="false"
            oncontextmenu="return false"
            onerror="console.error('Image load failed:', this.src); this.parentElement.style.background='${img.gradient || 'linear-gradient(135deg,#3182F6,#00D4AA)'}'; this.style.display='none'; this.insertAdjacentHTML('afterend','<div style=\\'width:100%;aspect-ratio:3/4;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;\\'><span style=\\'font-size:32px;\\'>⚠️</span><span style=\\'color:rgba(255,255,255,0.8);font-size:12px;text-align:center;padding:0 8px;\\'>이미지 로드 실패</span></div>');"
          />`
      : `<div style="width:100%;aspect-ratio:3/4;background:${img.gradient};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;">
           <span style="font-size:48px;">✨</span>
           <span style="color:rgba(255,255,255,0.9);font-size:13px;font-weight:700;">AI 생성 #${idx + 1}</span>
           <span style="color:rgba(255,255,255,0.6);font-size:11px;">데모 이미지</span>
         </div>`;

    card.innerHTML = `
      <div class="result-thumb" id="resultThumb-${idx}">${thumbContent}</div>
    `;

    grid.appendChild(card);
  });
}

function openImageModal(idx) {
  const img = AppState.generatedImages[idx];
  if (!img) return;

  const modal = document.getElementById('imageModal');
  const modalImg = document.getElementById('modalImage');

  // 이미지 설정
  if (modalImg) {
    if (img.url) {
      modalImg.src = img.url;
      modalImg.style.display = 'block';
    } else {
      modalImg.src = '';
      modalImg.style.display = 'none';
    }
  }

  // 현재 이미지 인덱스 저장 (다운로드 / 재생성용)
  modal.dataset.currentIdx = idx;

  // 재생성 버튼 상태 업데이트
  updateRegenUI();

  openModal('imageModal');
}

// 재생성 버튼 UI 업데이트
function updateRegenUI() {
  const regenBtn = document.getElementById('regenBtn');
  const regenBtnText = document.getElementById('regenBtnText');
  const regenCounter = document.getElementById('regenCounter');
  const regenLimitMsg = document.getElementById('regenLimitMsg');
  const MAX_REGEN = 3;

  if (!regenBtn) return;

  if (AppState.regenCount >= MAX_REGEN) {
    // 한도 초과
    regenBtn.disabled = true;
    regenBtn.style.opacity = '0.4';
    regenBtn.style.cursor = 'not-allowed';
    if (regenBtnText) regenBtnText.textContent = t('regenBtn');
    if (regenCounter) regenCounter.textContent = `${MAX_REGEN}/${MAX_REGEN}`;
    if (regenLimitMsg) regenLimitMsg.style.display = 'block';
  } else {
    // 정상 상태
    regenBtn.disabled = false;
    regenBtn.style.opacity = '1';
    regenBtn.style.cursor = 'pointer';
    if (regenBtnText) regenBtnText.textContent = t('regenBtn');
    if (regenCounter) regenCounter.textContent = AppState.regenCount > 0 ? `${AppState.regenCount}/${MAX_REGEN}` : '';
    if (regenLimitMsg) regenLimitMsg.style.display = 'none';
  }
}

function switchResultsTab(tab, btn) {
  document.querySelectorAll('.results-tab').forEach(t => t.classList.remove('active'));
  btn.classList.add('active');
  if (tab === 'styleset') {
    showToast(t('genStyleHint'), 'info');
  }
}

function toggleResultFav(btn, e) {
  if (e) e.stopPropagation();
  const isFav = btn.classList.toggle('active');
  btn.textContent = t('favIcon', isFav);
  showToast(isFav ? t('favAdd') : t('favRemove'), isFav ? 'success' : 'info');
}

// ─── 실제 파일 다운로드 (크레딧 차감 없이 파일만 저장) ───
function _doFileDownload(url, num) {
  if (!url) {
    showToast(t('downloadStart', num), 'success');
    return;
  }
  const dlUrl = url.includes('/api/proxy/gen-image')
    ? url + (url.includes('?') ? '&' : '?') + 'download=1'
    : url;
  const a = document.createElement('a');
  a.href = dlUrl;
  a.download = `lookbook_ai_fitting_${num}.jpg`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

// ─── 크레딧 차감 후 다운로드 (모든 다운로드 경로의 공통 진입점) ───
async function downloadWithCreditCheck(idx) {
  const img = AppState.generatedImages[idx];
  if (!img) { showToast(t('downloadImgNotFound'), 'error'); return; }

  const sessionToken = localStorage.getItem('lookbook_token') || '';
  if (!sessionToken) {
    showToast(t('loginRequired'), 'error');
    return;
  }

  openActionProgress(t('downloadIng').replace(/<[^>]*>/g, '').trim() || '다운로드 중...');

  try {
    const deductRes = await fetch('/api/credits/deduct', {
      method: 'POST',
      headers: { 'X-Session-Token': sessionToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ job_id: AppState.lastJobId, idx: getShareIndex(idx) }),
    });

    if (deductRes.status === 401) {
      closeActionProgress();
      showToast(t('loginRequired'), 'error');
      return;
    }
    if (deductRes.status === 402) {
      closeActionProgress();
      const errData = await deductRes.json();
      const have = errData.available ?? 0;
      showToast(t('creditInsufficientDetail', have), 'error');
      setTimeout(() => {
        const userArea = document.getElementById('navUserArea');
        if (userArea) userArea.click();
      }, 1500);
      return;
    }
    if (!deductRes.ok) {
      closeActionProgress();
      showToast(t('creditError'), 'error');
      return;
    }

    const deductData = await deductRes.json();
    // 크레딧 잔액 UI 갱신
    if (deductData.creditsRemaining !== undefined) {
      const cachedUser = JSON.parse(localStorage.getItem('lookbook_user') || 'null');
      if (cachedUser) { cachedUser.credits = deductData.creditsRemaining; localStorage.setItem('lookbook_user', JSON.stringify(cachedUser)); }
      if (AppState.user) AppState.user.credits = deductData.creditsRemaining;
      updateUserUI({ credits: deductData.creditsRemaining });
    }
    // 파일 다운로드
    _doFileDownload(img.url, idx + 1);
    _gcImageDownloaded = true; // 누끼컷 원본 이미지를 1회 이상 다운로드하면 디테일컷 생성이 가능해짐
    const completeMsg = deductData.alreadyDownloaded ? t('creditRedownloadDone') : t('creditDeductDone', deductData.creditsRemaining);
    setActionComplete(completeMsg, {
      showShare: true,
      jobId: AppState.lastJobId,
      idx: getShareIndex(idx),
      imageUrl: img.originalUrl || img.url,
    });
  } catch (err) {
    console.error('Download error:', err);
    closeActionProgress();
    showToast(t('downloadErr'), 'error');
  }
}

// ─────────────────────────────────────────────────────────
// 디테일컷 추가 생성 (누끼컷 전용) — 생성 요청 시점에 크레딧 차감, 다운로드는 무료
// ─────────────────────────────────────────────────────────
// 디테일컷은 누끼컷 원본 이미지를 1회 이상 다운로드(=결제)하기 전까지 실제로는
// 생성할 수 없다(서버에서 403으로 거부, 크레딧 차감 없이 생성 요청만 무한정 쌓이는
// 것을 방지). 다만 "디테일컷 추가" 버튼 자체는 항상 눌러볼 수 있게 열어두고, 아직
// 다운로드 전이면 장수 선택 모달 상단에 "이미지 다운로드 후 디테일컷 생성하기"
// CTA를 보여줘서 자연스럽게 다운로드로 유도한다.
let _gcImageDownloaded = false;

function _updateDetailCutModalCta() {
  const cta = document.getElementById('detailCutDownloadFirstCta');
  if (cta) cta.style.display = _gcImageDownloaded ? 'none' : '';
  _setDetailCutModalError('');
  // 모달은 openModal/closeModal이 DOM을 재생성하지 않고 그대로 재사용하므로, 이전에
  // 생성 요청 중이었던 버튼의 스피너/비활성 상태가 남아있지 않도록 매번 열 때 리셋
  _setDetailCutCountButtonsLoading(false);
}

// 다운로드 전에 1~4장 버튼을 눌러 서버가 403을 반환했을 때 모달을 닫지 않고 보여주는 안내 메시지.
// CTA 다운로드 버튼 바로 위에 위치해, 메시지 확인 후 바로 아래 버튼을 누를 수 있게 한다.
function _setDetailCutModalError(msg) {
  const el = document.getElementById('detailCutModalError');
  if (!el) return;
  if (msg) {
    el.textContent = msg;
    el.style.display = '';
  } else {
    el.style.display = 'none';
  }
}

// "이미지 다운로드 후 디테일컷 생성하기" CTA — 클릭 시 다운로드를 먼저 진행하고,
// 완료되면(_gcImageDownloaded=true) "디테일컷 생성하기" 바로가기로 이어서 열 수 있다.
function downloadThenPromptDetailCut() {
  closeModal('detailCutModal');
  downloadWithCreditCheck(0);
}

function openDetailCutMenu() {
  const img = AppState.generatedImages[0];
  if (!img || !img.originalUrl) {
    showToast('디테일컷을 생성할 이미지가 없습니다.', 'error');
    return;
  }
  const sessionToken = localStorage.getItem('lookbook_token') || '';
  if (!sessionToken) {
    showToast(t('loginRequired'), 'error');
    return;
  }
  _updateDetailCutModalCta();
  openModal('detailCutModal');
}

// 1~4장 버튼 클릭 직후 서버가 응답할 때까지(장당 Atlas 제출 호출을 Promise.all로
// 기다리므로 수 초 걸릴 수 있음) 모달 안에서는 아무 것도 바뀌지 않아 "눌러도 반응
// 없다"는 리포트가 있었다 — _showDetailCutGeneratingView()가 띄우는 로딩화면은
// z-index가 모달보다 낮아 모달에 가려 보이지 않기 때문. 요청이 나가는 즉시 클릭한
// 버튼을 스피너로, 나머지는 비활성화로 바꿔 클릭이 실제로 접수됐음을 보여준다.
function _setDetailCutCountButtonsLoading(loading, activeCount) {
  const grid = document.getElementById('detailCutCountGrid');
  if (!grid) return;
  grid.querySelectorAll('button').forEach((btn, i) => {
    btn.disabled = loading;
    if (loading && (i + 1) === activeCount) {
      btn.dataset.origHtml = btn.innerHTML;
      btn.innerHTML = '<span class="rnb-main"><i class="fas fa-spinner fa-spin"></i> 요청 중...</span>';
    } else if (!loading && btn.dataset.origHtml) {
      btn.innerHTML = btn.dataset.origHtml;
      delete btn.dataset.origHtml;
    }
  });
}

async function startDetailCutGeneration(count) {
  const img = AppState.generatedImages[0];
  if (!img || !img.originalUrl) {
    showToast('디테일컷을 생성할 이미지가 없습니다.', 'error');
    return;
  }
  const sessionToken = localStorage.getItem('lookbook_token') || '';
  if (!sessionToken) {
    showToast(t('loginRequired'), 'error');
    return;
  }

  // 모달은 아직 닫지 않는다 — 403(다운로드 필요) 응답이면 모달을 그대로 둔 채 안내 메시지만
  // 보여줘서, 사용자가 바로 위에 있는 "이미지 다운로드" CTA를 이어서 누를 수 있게 한다.
  _setDetailCutModalError('');
  _showDetailCutGeneratingView();
  _setDetailCutCountButtonsLoading(true, count);

  try {
    const res = await fetch('/api/ghostcut/detail/start', {
      method: 'POST',
      headers: { 'X-Session-Token': sessionToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageUrl: img.originalUrl, count, categoryLabel: ghostCutUpload_.categoryLabel, jobId: AppState.lastJobId }),
    });

    if (res.status === 401) {
      _hideDetailCutGeneratingView();
      _setDetailCutCountButtonsLoading(false);
      showToast(t('loginRequired'), 'error');
      return;
    }
    if (res.status === 403) {
      _hideDetailCutGeneratingView();
      _setDetailCutCountButtonsLoading(false);
      _gcImageDownloaded = false; // 서버가 다운로드 이력을 못 찾음 — 클라이언트 상태를 동기화
      _updateDetailCutModalCta();
      const errData = await res.json().catch(() => ({}));
      _setDetailCutModalError(errData.error || '먼저 누끼컷 이미지를 다운로드한 후 이용할 수 있어요.');
      return;
    }
    if (!res.ok) {
      _hideDetailCutGeneratingView();
      _setDetailCutCountButtonsLoading(false);
      const errData = await res.json().catch(() => ({}));
      showToast(errData.message || '디테일컷 생성 요청에 실패했습니다.', 'error');
      return;
    }

    // 성공했을 때만 모달을 닫고 생성 로딩 화면으로 넘어간다 (버튼 상태는 모달이
    // 닫히므로 되돌릴 필요 없음 — 다음에 모달을 다시 열 때는 서버 렌더 마크업 그대로)
    closeModal('detailCutModal');
    const data = await res.json();
    _startDetailCutFakeProgress();
    _pollDetailCutStatus(data.jobId);
  } catch (err) {
    console.error('Detail cut start error:', err);
    _hideDetailCutGeneratingView();
    _setDetailCutCountButtonsLoading(false);
    showToast('디테일컷 생성 요청 중 네트워크 오류가 발생했습니다.', 'error');
  }
}

// 디테일컷 생성 로딩 화면 — 영상 생성 로딩 화면(.generating-view)과 동일한 구조를 재사용, 패션 뉴스도 함께 재생
function _showDetailCutGeneratingView() {
  const view = document.getElementById('detailCutGeneratingView');
  if (view) view.classList.add('active');
  const nav = document.getElementById('step4Nav');
  if (nav) nav.style.display = 'none';
  updateDetailCutProgress(0, '시작 중...');
  setDetailCutMsgState('dmsg1', 'current');
  startNewsRotator('detailCutGenViewNews');
}

function _hideDetailCutGeneratingView() {
  const view = document.getElementById('detailCutGeneratingView');
  if (view) view.classList.remove('active');
  const nav = document.getElementById('step4Nav');
  if (nav) nav.style.display = '';
  stopNewsRotator();
  _stopDetailCutFakeProgress();
}

function updateDetailCutProgress(percent, text) {
  const fill = document.getElementById('detailCutGenProgressFill');
  if (fill) fill.style.width = Math.min(percent, 100) + '%';
  const statusText = document.getElementById('detailCutGenStatusText');
  if (statusText) statusText.textContent = text;
}

function setDetailCutMsgState(msgId, state) {
  const msg = document.getElementById(msgId);
  if (!msg) return;
  msg.classList.remove('current', 'done');
  if (state === 'current') {
    msg.classList.add('current');
    const dot = msg.querySelector('.dot');
    if (dot) dot.style.background = 'var(--primary)';
  } else if (state === 'done') {
    msg.classList.add('done');
    const dot = msg.querySelector('.dot');
    if (dot) dot.style.background = 'var(--success)';
  }
}

let _detailCutFakeProgressTimer = null;
function _startDetailCutFakeProgress() {
  _stopDetailCutFakeProgress();
  let percent = 15;
  const stageMsgs = ['dmsg2', 'dmsg3', 'dmsg4'];
  let stageIdx = 0;
  setDetailCutMsgState('dmsg1', 'done');
  setDetailCutMsgState('dmsg2', 'current');
  updateDetailCutProgress(percent, 'AI가 디테일컷을 생성 중입니다... (최대 1~2분 소요)');
  _detailCutFakeProgressTimer = setInterval(() => {
    if (percent >= 90) return;
    percent += 3;
    const nextStage = Math.min(Math.floor((percent - 15) / 25), stageMsgs.length - 1);
    if (nextStage > stageIdx) {
      setDetailCutMsgState(stageMsgs[stageIdx], 'done');
      setDetailCutMsgState(stageMsgs[nextStage], 'current');
      stageIdx = nextStage;
    }
    updateDetailCutProgress(percent, 'AI가 디테일컷을 생성 중입니다... (최대 1~2분 소요)');
  }, 2500);
}
function _stopDetailCutFakeProgress() {
  if (_detailCutFakeProgressTimer) { clearInterval(_detailCutFakeProgressTimer); _detailCutFakeProgressTimer = null; }
}

async function _pollDetailCutStatus(jobId) {
  let attempts = 0;
  const maxAttempts = 60; // 60회×3초=3분

  while (attempts < maxAttempts) {
    await sleep(3000);
    attempts++;
    try {
      const res = await fetch(`/api/generation/${jobId}/status`);
      const data = await res.json();

      if (data.status === 'completed') {
        updateDetailCutProgress(100, '생성 완료!');
        setDetailCutMsgState('dmsg4', 'done');
        await sleep(500);
        _hideDetailCutGeneratingView();
        const images = data.images || [];
        _renderDetailCutResults(jobId, images);

        // 생성된 이미지 URL을 서버에 저장 (범용 엔드포인트 재사용 — 히스토리 썸네일용)
        const realUrls = images.filter(i => i.url && i.url.startsWith('http')).map(i => i.url);
        if (realUrls.length > 0) {
          const token = localStorage.getItem('lookbook_token') || '';
          fetch('/api/generation/save-images', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Session-Token': token },
            body: JSON.stringify({ job_id: jobId, image_urls: realUrls }),
          }).catch(() => {});
        }

        showToast(`디테일컷 ${images.length}장 생성이 완료됐어요.`, 'success');
        return;
      } else if (data.status === 'failed') {
        throw new Error(data.error || '생성 실패');
      }
    } catch (err) {
      console.error('Detail cut poll error:', err);
      if (attempts >= maxAttempts - 3) {
        _hideDetailCutGeneratingView();
        showToast('디테일컷 생성 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.', 'error');
        return;
      }
    }
  }
  _hideDetailCutGeneratingView();
  showToast('디테일컷 생성이 지연되고 있어요. 잠시 후 다시 확인해주세요.', 'error');
}

function _renderDetailCutResults(jobId, images) {
  const section = document.getElementById('detailCutResultsSection');
  const grid = document.getElementById('detailCutResultsGrid');
  if (!grid) return;

  images.forEach((img, i) => {
    if (!img.url) return;
    const proxied = img.url.startsWith('http') ? `/api/proxy/gen-image?url=${encodeURIComponent(img.url)}` : img.url;
    const idx = grid.children.length; // 기존 디테일컷 결과 뒤에 이어서 추가(여러 번 생성 가능)

    const card = document.createElement('div');
    card.style.cssText = 'border-radius:12px;overflow:hidden;background:rgba(255,255,255,0.04);';
    card.innerHTML = `
      <img src="${proxied}" class="no-save-media" alt="디테일컷" style="width:100%;aspect-ratio:1/1;object-fit:cover;display:block;" draggable="false" oncontextmenu="return false" />
      <button class="result-nav-btn primary" style="width:100%;border-radius:0;" onclick="downloadDetailCutImage('${jobId}', ${idx}, '${proxied}')">
        <span class="rnb-badge">50%↓</span>
        <span class="rnb-main"><i class="fas fa-download"></i> 저장</span>
        <span class="rnb-sub"><s class="rnb-strike">2400</s> <i class="fas fa-coins"></i> 1200</span>
      </button>
    `;
    grid.appendChild(card);
  });

  if (section) section.style.display = '';
  // 디테일컷이 생성되면 재생성 안내 메시지는 숨김(원본 이미지 기준 안내라 혼동 방지)
  const infoMsg = document.getElementById('resultInfoMsg');
  if (infoMsg) infoMsg.style.display = 'none';
}

async function downloadDetailCutImage(jobId, idx, url) {
  const sessionToken = localStorage.getItem('lookbook_token') || '';
  if (!sessionToken) {
    showToast(t('loginRequired'), 'error');
    return;
  }
  try {
    const res = await fetch('/api/credits/deduct', {
      method: 'POST',
      headers: { 'X-Session-Token': sessionToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ job_id: jobId, idx }),
    });
    if (res.status === 401) {
      showToast(t('loginRequired'), 'error');
      return;
    }
    if (res.status === 402) {
      const errData = await res.json();
      showToast(t('creditInsufficientDetail', errData.available ?? 0), 'error');
      setTimeout(() => {
        const userArea = document.getElementById('navUserArea');
        if (userArea) userArea.click();
      }, 1500);
      return;
    }
    if (!res.ok) {
      showToast(t('creditError'), 'error');
      return;
    }
    const data = await res.json();
    if (data.creditsRemaining !== undefined) {
      const cachedUser = JSON.parse(localStorage.getItem('lookbook_user') || 'null');
      if (cachedUser) { cachedUser.credits = data.creditsRemaining; localStorage.setItem('lookbook_user', JSON.stringify(cachedUser)); }
      if (AppState.user) AppState.user.credits = data.creditsRemaining;
      updateUserUI({ credits: data.creditsRemaining });
    }
    _doFileDownload(url, `detail_${idx + 1}`);
    showToast(data.alreadyDownloaded ? t('creditRedownloadDone') : t('creditDeductDone', data.creditsRemaining), 'success');
  } catch (err) {
    console.error('Detail cut download error:', err);
    showToast(t('downloadErr'), 'error');
  }
}

// ─────────────────────────────────────────────────────────
// 영상 생성 (AtlasCloud seedance-2.5/reference-to-video)
// ─────────────────────────────────────────────────────────
let _videoState = { jobId: null, videoUrl: null, polling: false };

// 모델컷(7초·1200→600)과 누끼컷(5초·500→250)은 영상 길이/요금이 다르다
function _videoSubHtml(withStrike) {
  if (window.__EZLOOK_MODE__ === 'ghostcut') {
    return withStrike
      ? '5초 · <s class="rnb-strike">500</s> <i class="fas fa-coins"></i> 250'
      : '5초 · <i class="fas fa-coins"></i> 250';
  }
  return withStrike
    ? '7초 · <s class="rnb-strike">24000</s> <i class="fas fa-coins"></i> 12000'
    : '7초 · <i class="fas fa-coins"></i> 12000';
}

// 모델컷(3600→1800)과 누끼컷(2800→1400) 이미지 다운로드 요금 표기
function _downloadSubHtml() {
  if (window.__EZLOOK_MODE__ === 'ghostcut') {
    return '<s class="rnb-strike">2800</s> <i class="fas fa-coins"></i> 1400';
  }
  return '<s class="rnb-strike">3600</s> <i class="fas fa-coins"></i> 1800';
}

function _resetVideoBtn() {
  _videoState.polling = false;
  const btn = document.getElementById('videoActionBtn');
  const sub = document.getElementById('videoActionSub');
  if (btn) btn.disabled = false;
  if (sub) sub.innerHTML = _videoSubHtml(false);
}

// 페이지 재진입 시 진행 중이던 영상 생성 작업을 백그라운드로 이어서 확인
// (결과 카드 컨텍스트가 새로고침으로 사라지므로 모달을 다시 열지 않고,
//  완료되면 생성내역에 자동 저장된 뒤 토스트로만 안내)
async function resumePendingVideoJob() {
  let pending;
  try { pending = JSON.parse(localStorage.getItem('lookbook_pending_video') || 'null'); } catch (e) { pending = null; }
  if (!pending || !pending.jobId) return;
  if (Date.now() - (pending.startedAt || 0) > 20 * 60 * 1000) {
    localStorage.removeItem('lookbook_pending_video');
    return;
  }
  showToast('진행 중인 영상 생성을 계속 확인하고 있어요. 완료되면 자동으로 저장돼요.', 'info');
  _pollVideoStatusBackground(pending.jobId);
}

async function _pollVideoStatusBackground(jobId) {
  try {
    const res = await fetch(`/api/video/${jobId}/status`);
    const data = await res.json();
    if (data.status === 'completed' && data.videoUrl) {
      localStorage.removeItem('lookbook_pending_video');
      showToast('영상 생성이 완료되었습니다! 생성내역에서 확인하세요.', 'success');
      return;
    }
    if (data.status === 'failed') {
      localStorage.removeItem('lookbook_pending_video');
      return;
    }
    setTimeout(() => _pollVideoStatusBackground(jobId), 5000);
  } catch (err) {
    console.error('Background video poll error:', err);
    setTimeout(() => _pollVideoStatusBackground(jobId), 6000);
  }
}

// 영상 생성 로딩 화면 — 이미지 생성 로딩 화면(.generating-view)과 동일한 구조를 재사용
function _showVideoGeneratingView() {
  const view = document.getElementById('videoGeneratingView');
  if (view) view.classList.add('active');
  const nav = document.getElementById('step4Nav');
  if (nav) nav.style.display = 'none';
  updateVideoProgress(0, '시작 중...');
  setVideoMsgState('vmsg1', 'current');
  startNewsRotator('videoGenViewNews');
}

function _hideVideoGeneratingView() {
  const view = document.getElementById('videoGeneratingView');
  if (view) view.classList.remove('active');
  const nav = document.getElementById('step4Nav');
  if (nav) nav.style.display = '';
  stopNewsRotator();
  _stopVideoFakeProgress();
}

let _videoFakeProgressTimer = null;
function _startVideoFakeProgress() {
  _stopVideoFakeProgress();
  let percent = 15;
  const stageMsgs = ['vmsg2', 'vmsg3', 'vmsg4', 'vmsg5'];
  let stageIdx = 0;
  setVideoMsgState('vmsg1', 'done');
  setVideoMsgState('vmsg2', 'current');
  updateVideoProgress(percent, 'AI가 영상을 생성 중입니다... (최대 2~3분 소요)');
  _videoFakeProgressTimer = setInterval(() => {
    if (percent >= 90) return;
    percent += 2;
    const nextStage = Math.min(Math.floor((percent - 15) / 18), stageMsgs.length - 1);
    if (nextStage > stageIdx) {
      setVideoMsgState(stageMsgs[stageIdx], 'done');
      setVideoMsgState(stageMsgs[nextStage], 'current');
      stageIdx = nextStage;
    }
    updateVideoProgress(percent, 'AI가 영상을 생성 중입니다... (최대 2~3분 소요)');
  }, 2500);
}
function _stopVideoFakeProgress() {
  if (_videoFakeProgressTimer) { clearInterval(_videoFakeProgressTimer); _videoFakeProgressTimer = null; }
}

async function startVideoGeneration() {
  if (_videoState.videoUrl) { downloadVideo(); return; }
  if (_videoState.polling) return;

  const img = AppState.generatedImages[0];
  if (!img || !img.originalUrl) {
    showToast('영상을 생성할 이미지가 없습니다.', 'error');
    return;
  }

  const sessionToken = localStorage.getItem('lookbook_token') || '';
  if (!sessionToken) {
    showToast(t('loginRequired'), 'error');
    return;
  }

  const btn = document.getElementById('videoActionBtn');
  const sub = document.getElementById('videoActionSub');
  if (btn) btn.disabled = true;
  if (sub) sub.textContent = '요청 중...';
  _videoState.polling = true;

  _showVideoGeneratingView();

  // 영상 생성은 모델컷 전용 기능 — 누끼컷은 "2K 영상 생성" 버튼 자체가 숨겨져 있어
  // 이 함수가 호출되지 않는다(사업성이 약해 누끼컷 영상 생성 기능은 삭제됨, 2026-08-24).
  try {
    const startRes = await fetch('/api/video/start', {
      method: 'POST',
      headers: { 'X-Session-Token': sessionToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageUrl: img.originalUrl, modelName: AppState.lastGenParams?.modelName, bgName: AppState.lastGenParams?.bgName }),
    });

    if (startRes.status === 401) {
      _hideVideoGeneratingView();
      showToast(t('loginRequired'), 'error');
      _resetVideoBtn();
      return;
    }
    if (startRes.status === 402) {
      _hideVideoGeneratingView();
      const errData = await startRes.json();
      showToast(t('creditInsufficientDetail', errData.available ?? 0), 'error');
      _resetVideoBtn();
      setTimeout(() => {
        const userArea = document.getElementById('navUserArea');
        if (userArea) userArea.click();
      }, 1500);
      return;
    }
    if (!startRes.ok) {
      _hideVideoGeneratingView();
      const errData = await startRes.json().catch(() => ({}));
      showToast(errData.message || '영상 생성 요청에 실패했습니다.', 'error');
      _resetVideoBtn();
      return;
    }

    const startData = await startRes.json();
    _videoState.jobId = startData.jobId;

    // 페이지 재진입 시 이어서 폴링할 수 있도록 진행 중인 작업 저장
    try {
      localStorage.setItem('lookbook_pending_video', JSON.stringify({ jobId: startData.jobId, startedAt: Date.now() }));
    } catch (e) { /* 저장 공간 부족 등은 무시 */ }

    if (startData.creditsRemaining !== undefined) {
      const cachedUser = JSON.parse(localStorage.getItem('lookbook_user') || 'null');
      if (cachedUser) { cachedUser.credits = startData.creditsRemaining; localStorage.setItem('lookbook_user', JSON.stringify(cachedUser)); }
      if (AppState.user) AppState.user.credits = startData.creditsRemaining;
      updateUserUI({ credits: startData.creditsRemaining });
    }

    _startVideoFakeProgress();
    if (sub) sub.textContent = '생성 중...';
    _pollVideoStatus();
  } catch (err) {
    // 네트워크 오류로 요청/응답이 유실된 경우, 서버에는 이미 요청이 접수되어 정상
    // 진행 중일 수 있다 — "실패"로 단정하지 않고 생성내역에서 확인하도록 안내한다.
    console.error('Video start error:', err);
    _hideVideoGeneratingView();
    showToast('영상 생성 요청 중 네트워크 오류가 발생했습니다. 잠시 후 생성내역에서 확인해주세요.', 'error');
    _resetVideoBtn();
  }
}

async function _pollVideoStatus() {
  if (!_videoState.jobId) return;
  try {
    const res = await fetch(`/api/video/${_videoState.jobId}/status`);
    const data = await res.json();
    if (data.status === 'completed' && data.videoUrl) {
      _videoState.videoUrl = data.videoUrl;
      _videoState.polling = false;
      localStorage.removeItem('lookbook_pending_video');
      _onVideoReady(data.videoUrl);
      return;
    }
    if (data.status === 'failed') {
      _videoState.polling = false;
      localStorage.removeItem('lookbook_pending_video');
      _hideVideoGeneratingView();
      if (data.creditsRemaining !== undefined) {
        const cachedUser = JSON.parse(localStorage.getItem('lookbook_user') || 'null');
        if (cachedUser) { cachedUser.credits = data.creditsRemaining; localStorage.setItem('lookbook_user', JSON.stringify(cachedUser)); }
        if (AppState.user) AppState.user.credits = data.creditsRemaining;
        updateUserUI({ credits: data.creditsRemaining });
      }
      showToast(data.error || '영상 생성에 실패했습니다.', 'error');
      _resetVideoBtn();
      return;
    }
    setTimeout(_pollVideoStatus, 4000);
  } catch (err) {
    console.error('Video poll error:', err);
    setTimeout(_pollVideoStatus, 5000);
  }
}

function _onVideoReady(videoUrl) {
  const btn = document.getElementById('videoActionBtn');
  const sub = document.getElementById('videoActionSub');
  if (btn) {
    btn.disabled = false;
    const main = btn.querySelector('.rnb-main');
    if (main) main.innerHTML = '<i class="fas fa-download"></i> 영상 다운로드';
  }
  if (sub) sub.textContent = '다운로드 준비 완료';

  updateVideoProgress(100, '완료!');
  setVideoMsgState('vmsg5', 'done');
  _hideVideoGeneratingView();

  // 결과 화면(첫 번째 카드)을 영상 재생 화면으로 교체
  // AtlasCloud 원본 저장소가 Content-Disposition: attachment로 강제 다운로드
  // 설정돼 있어 원본 URL을 그대로 쓰면 브라우저가 재생 대신 다운로드로 튐 —
  // 프록시를 거쳐야 이 헤더가 제거되어 인라인 재생이 됨
  const thumb = document.getElementById('resultThumb-0');
  if (thumb) {
    const proxiedVideoUrl = `/api/proxy/gen-image?url=${encodeURIComponent(videoUrl)}`;
    thumb.innerHTML = `<video src="${proxiedVideoUrl}" autoplay loop muted playsinline controls controlsList="nodownload" disablePictureInPicture style="width:100%;height:auto;display:block;"></video>`;
  }
}

function downloadVideo() {
  if (!_videoState.videoUrl) {
    showToast('다운로드할 영상이 없습니다.', 'error');
    return;
  }
  const dlUrl = `/api/proxy/gen-image?url=${encodeURIComponent(_videoState.videoUrl)}&download=1`;
  const a = document.createElement('a');
  a.href = dlUrl;
  a.download = 'lookbook_ai_video.mp4';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  showToast('영상 다운로드를 시작합니다.', 'success');

  // 다운로드 후 이미지와 동일하게 공유(링크복사/카카오톡) 옵션 노출
  // (setActionComplete는 모달을 열지 않고 상태만 바꾸므로 먼저 열어줘야 함)
  // 카카오톡 카드는 영상을 미리보기로 못 그리므로 소스 정지 이미지를 사용
  const sourceImg = AppState.generatedImages[0];
  openModal('actionProgressModal');
  setActionComplete('영상 다운로드가 시작되었습니다.', {
    showShare: true,
    jobId: _videoState.jobId,
    idx: 0,
    imageUrl: (sourceImg && (sourceImg.originalUrl || sourceImg.url)) || _videoState.videoUrl,
  });
}

// 레거시 — 내부에서만 사용 (크레딧 차감 없이 파일 저장만)
function downloadSingleImage(url, num) { _doFileDownload(url, num); }
function downloadSingle(num) { showToast(t('downloadStart', num), 'success'); }

// ─── 전체 다운로드: 이미지 1장씩 크레딧 차감 후 순차 다운로드 ───
async function downloadAll() {
  const realImages = AppState.generatedImages.filter(img => img.url);
  if (!realImages.length) {
    showToast(t('downloadNoImg'), 'error');
    return;
  }

  const sessionToken = localStorage.getItem('lookbook_token') || '';
  if (!sessionToken) {
    showToast(t('loginRequired'), 'error');
    return;
  }

  showToast(t('downloadMultiStart', realImages.length), 'info');

  let successCount = 0;
  for (let i = 0; i < realImages.length; i++) {
    const img = realImages[i];
    try {
      const deductRes = await fetch('/api/credits/deduct', {
        method: 'POST',
        headers: { 'X-Session-Token': sessionToken },
      });

      if (deductRes.status === 401) {
        showToast(t('loginRequired'), 'error');
        return;
      }
      if (deductRes.status === 402) {
        const errData = await deductRes.json();
        const have = errData.available ?? 0;
        showToast(t('creditLackPartial', i, have), 'error');
        return;
      }
      if (!deductRes.ok) {
        showToast(t('creditErrNum', i + 1), 'error');
        continue;
      }

      const deductData = await deductRes.json();
      // 크레딧 UI 갱신
      if (deductData.creditsRemaining !== undefined) {
        const cachedUser = JSON.parse(localStorage.getItem('lookbook_user') || 'null');
        if (cachedUser) { cachedUser.credits = deductData.creditsRemaining; localStorage.setItem('lookbook_user', JSON.stringify(cachedUser)); }
        if (AppState.user) AppState.user.credits = deductData.creditsRemaining;
        updateUserUI({ credits: deductData.creditsRemaining });
      }

      // 파일 다운로드
      await new Promise(resolve => setTimeout(resolve, i * 600));
      _doFileDownload(img.url, i + 1);
      successCount++;
    } catch (err) {
      console.error(`downloadAll error at index ${i}:`, err);
    }
  }

  if (successCount > 0) {
    showToast(t('downloadDone', successCount), 'success');
  }
}

async function downloadImage() {
  const modal = document.getElementById('imageModal');
  const idx = parseInt(modal?.dataset.currentIdx || '0');
  const img = AppState.generatedImages[idx];
  const downloadBtn = document.getElementById('downloadBtn');

  // 버튼 비활성화 (중복 클릭 방지)
  if (downloadBtn) {
    downloadBtn.disabled = true;
    downloadBtn.innerHTML = t('downloadIng');
  }

  closeModal('imageModal');
  openActionProgress(t('downloadIng').replace(/<[^>]*>/g, '').trim() || '다운로드 중...');

  try {
    // 크레딧 차감 API 호출
    const sessionToken = localStorage.getItem('lookbook_token') || '';
    const deductRes = await fetch('/api/credits/deduct', {
      method: 'POST',
      headers: { 'X-Session-Token': sessionToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ job_id: AppState.lastJobId, idx: getShareIndex(idx) }),
    });

    if (deductRes.status === 401) {
      closeActionProgress();
      showToast(t('loginRequired'), 'error');
      return;
    }

    if (deductRes.status === 402) {
      closeActionProgress();
      const errData = await deductRes.json();
      const have = errData.available || 0;
      showToast(t('creditInsufficientDetail', have), 'error');
      setTimeout(() => {
        const userArea = document.getElementById('navUserArea');
        if (userArea) userArea.click();
      }, 1500);
      return;
    }

    if (!deductRes.ok) {
      closeActionProgress();
      showToast(t('creditError'), 'error');
      return;
    }

    const deductData = await deductRes.json();
    console.log('[Credits] 다운로드 차감:', deductData);

    // 크레딧 잔액 UI 갱신
    if (deductData.creditsRemaining !== undefined) {
      const cachedUser = JSON.parse(localStorage.getItem('lookbook_user') || 'null');
      if (cachedUser) {
        cachedUser.credits = deductData.creditsRemaining;
        localStorage.setItem('lookbook_user', JSON.stringify(cachedUser));
      }
      if (AppState.user) AppState.user.credits = deductData.creditsRemaining;
      updateUserUI({ credits: deductData.creditsRemaining });
    }

    // 실제 다운로드 실행
    if (img?.url) {
      downloadSingleImage(img.url, idx + 1);
      const completeMsg = deductData.alreadyDownloaded ? t('creditRedownloadDone') : t('creditDeductDone', deductData.creditsRemaining);
      setActionComplete(completeMsg, {
        showShare: true,
        jobId: AppState.lastJobId,
        idx: getShareIndex(idx),
        imageUrl: img.originalUrl || img.url,
      });
    } else {
      setActionComplete(t('downloadSingle'), { showShare: false });
    }

  } catch (err) {
    console.error('Download error:', err);
    closeActionProgress();
    showToast(t('downloadErr'), 'error');
  } finally {
    if (downloadBtn) {
      downloadBtn.disabled = false;
      downloadBtn.innerHTML = t('downloadBtn');
    }
  }
}

// 카드에서 재생성 버튼 클릭 시 (모달 없이 바로 재생성 시작)
function regenFromCard(idx) {
  const MAX_REGEN = 3;
  if (AppState.regenCount >= MAX_REGEN) {
    showToast(t('regenLimitErr'), 'error');
    return;
  }
  if (!AppState.lastGenParams) {
    showToast(t('regenNoInfo'), 'error');
    return;
  }
  // regenImage와 동일한 로직 사용
  regenImage();
}

// 재생성 함수 (최대 3회)
async function regenImage() {
  const MAX_REGEN = 3;

  if (AppState.regenCount >= MAX_REGEN) {
    updateRegenUI();
    return;
  }

  if (!AppState.lastGenParams) {
    showToast(t('regenNoInfo'), 'error');
    return;
  }

  const regenBtn = document.getElementById('regenBtn');
  const regenBtnText = document.getElementById('regenBtnText');
  const regenCounter = document.getElementById('regenCounter');

  // 버튼 로딩 상태
  if (regenBtn) {
    regenBtn.disabled = true;
    regenBtn.style.opacity = '0.6';
  }
  if (regenBtnText) {
    regenBtnText.innerHTML = t('regenIng');
  }
  if (regenCounter) regenCounter.textContent = '';

  openActionProgress(t('regenIng').replace(/<[^>]*>/g, '').trim() || '재생성 중...');

  const sessionToken = localStorage.getItem('lookbook_token') || '';

  try {
    // 현재 모달의 이미지 인덱스 기억
    const modal = document.getElementById('imageModal');
    const currentIdx = parseInt(modal?.dataset.currentIdx || '0');

    // 생성 API 재호출
    const res = await fetch('/api/generation/start', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Session-Token': sessionToken,
      },
      body: JSON.stringify(AppState.lastGenParams),
    });

    if (res.status === 401) {
      closeActionProgress();
      showToast(t('loginRequired'), 'error');
      return;
    }
    if (!res.ok) {
      closeActionProgress();
      const errData = await res.json().catch(() => ({}));
      showToast(t('regenFail', errData.error), 'error');
      return;
    }

    const startData = await res.json();
    if (!startData.jobId) {
      closeActionProgress();
      showToast(t('regenNoJobId'), 'error');
      return;
    }

    // 재생성 카운트 증가
    AppState.regenCount++;

    // ── 재생성 시에도 lastJobId 업데이트 (save-images가 올바른 job에 저장되도록)
    AppState.lastJobId = startData.jobId;

    // 모달 닫고 step-3 (생성 진행 화면)으로 전환
    closeActionProgress();
    closeModal('imageModal');

    // step-3으로 되돌아가서 generatingView 표시 (step-4 → step-3 → step-4 흐름)
    changeStep(3);
    const generatingView = document.getElementById('generatingView');
    const step3Nav = document.getElementById('step3Nav');
    if (generatingView) generatingView.style.display = '';
    if (step3Nav) step3Nav.style.display = 'none';

    updateProgress(10, '재생성 중...');
    AppState.isGenerating = true;
    AppState.currentJobId = startData.jobId;

    // 폴링
    await pollGenerationStatus(startData.jobId, AppState.lastGenParams.count || 1);

  } catch (err) {
    console.error('Regen error:', err);
    closeActionProgress();
    showToast(t('regenErr', err.message), 'error');
  } finally {
    // 버튼 상태 복원은 updateRegenUI에서 처리
    updateRegenUI();
  }
}

function toggleFavorite() {
  const icon = document.getElementById('modalFavIcon');
  if (!icon) return;
  const isFav = icon.classList.toggle('fa-solid');
  if (!isFav) icon.classList.add('fa-regular');
  showToast(isFav ? '즐겨찾기에 추가되었습니다.' : '즐겨찾기에서 제거되었습니다.', 'success');
}

// ─────────────────────────────────────────────────────────
// PROGRESS HELPERS
// ─────────────────────────────────────────────────────────
function updateProgress(percent, text) {
  const fill = document.getElementById('genProgressFill');
  if (fill) fill.style.width = Math.min(percent, 100) + '%';
  const statusText = document.getElementById('genStatusText');
  if (statusText) statusText.textContent = text;
}

function setMsgState(msgId, state) {
  const msg = document.getElementById(msgId);
  if (!msg) return;
  msg.classList.remove('current', 'done');
  if (state === 'current') {
    msg.classList.add('current');
    const dot = msg.querySelector('.dot');
    if (dot) dot.style.background = 'var(--primary)';
  } else if (state === 'done') {
    msg.classList.add('done');
    const dot = msg.querySelector('.dot');
    if (dot) dot.style.background = 'var(--success)';
  }
}

// 영상 생성용 진행률/상태 헬퍼 — updateProgress/setMsgState와 동일한 로직, 대상 id만 다름
function updateVideoProgress(percent, text) {
  const fill = document.getElementById('videoGenProgressFill');
  if (fill) fill.style.width = Math.min(percent, 100) + '%';
  const statusText = document.getElementById('videoGenStatusText');
  if (statusText) statusText.textContent = text;
}

function setVideoMsgState(msgId, state) {
  const msg = document.getElementById(msgId);
  if (!msg) return;
  msg.classList.remove('current', 'done');
  if (state === 'current') {
    msg.classList.add('current');
    const dot = msg.querySelector('.dot');
    if (dot) dot.style.background = 'var(--primary)';
  } else if (state === 'done') {
    msg.classList.add('done');
    const dot = msg.querySelector('.dot');
    if (dot) dot.style.background = 'var(--success)';
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ─────────────────────────────────────────────────────────
// SMOOTH SCROLL
// ─────────────────────────────────────────────────────────
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="#"]');
  if (link) {
    e.preventDefault();
    const targetId = link.getAttribute('href').slice(1);
    const target = document.getElementById(targetId);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
});

// ─────────────────────────────────────────────────────────
// LOAD USER — 로컬 캐시 먼저 적용, 서버 세션 검증
// ─────────────────────────────────────────────────────────
(function loadUser() {
  try {
    const stored = localStorage.getItem('lookbook_user');
    if (stored) {
      AppState.user = JSON.parse(stored);
      updateUserUI(); // 즉시 UI 반영 (서버 검증 전)
    }
  } catch (e) {}
  // 랜딩 페이지에서도 세션 검증 실행
  const path = window.location.pathname;
  if (path === '/' || path === '' || path === '/about') {
    verifySession();
  }
})();

// ─────────────────────────────────────────────────────────
// SCROLL ANIMATION
// ─────────────────────────────────────────────────────────
window.addEventListener('load', () => {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.style.opacity = '1';
        entry.target.style.transform = 'translateY(0)';
      }
    });
  }, { threshold: 0.1 });

  document.querySelectorAll('.feature-card, .step-card, .pricing-card').forEach(el => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(20px)';
    el.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
    observer.observe(el);
  });
});

// ─────────────────────────────────────────────────────────
// 크레딧 충전 패널 (모든 페이지 공통)
// ─────────────────────────────────────────────────────────
let _selectedPkg = null;

function openChargePanel() {
  const user = AppState.user;
  const credits = user ? (user.credits ?? 0) : 0;
  const el = document.getElementById('chargePanelCredits');
  if (el) el.textContent = t('creditsUnit', credits);
  const isBFM = !!(user && user.referrer === 'BFM회원');
  const badge = document.getElementById('bfmDiscountBadge');
  if (badge) badge.style.display = isBFM ? 'flex' : 'none';
  renderPkgPrices(isBFM);
  const panel = document.getElementById('chargePanel');
  if (!panel) return;
  panel.style.display = 'block';
  document.body.style.overflow = 'hidden';
  _selectedPkg = null;
  // 기본 선택: 4만원 패키지
  const defaultCard = document.querySelector('[data-pkg="pkg_40000"]');
  if (defaultCard) selectPackage('pkg_40000', defaultCard);
}

function closeChargePanel() {
  const panel = document.getElementById('chargePanel');
  if (panel) panel.style.display = 'none';
  document.body.style.overflow = '';
  _selectedPkg = null;
}

// 패키지별 원가 (크레딧 티어는 공통, 가격만 시장별 별도 책정 — 서버 CREDIT_PACKAGES와 동일하게 유지)
const PKG_PRICE_RAW = {
  pkg_20000: { KRW: 20000, usdCents: 1999, JPY: 2980 },
  pkg_40000: { KRW: 40000, usdCents: 3499, JPY: 4980 },
  pkg_60000: { KRW: 60000, usdCents: 4999, JPY: 7980 },
};
const BFM_DISCOUNT_RATE = 0.2; // 서버 REFERRER_DISCOUNT_RATE.BFM 과 동일하게 유지

function formatPkgPrice(pkgId, currency, discounted) {
  const raw = PKG_PRICE_RAW[pkgId];
  if (currency === 'USD') {
    const cents = discounted ? Math.round(raw.usdCents * (1 - BFM_DISCOUNT_RATE)) : raw.usdCents;
    return '$' + (cents / 100).toFixed(2);
  }
  if (currency === 'JPY') {
    const amt = discounted ? Math.round(raw.JPY * (1 - BFM_DISCOUNT_RATE)) : raw.JPY;
    return '¥' + amt.toLocaleString('ja-JP');
  }
  const amt = discounted ? Math.round(raw.KRW * (1 - BFM_DISCOUNT_RATE)) : raw.KRW;
  return amt.toLocaleString('ko-KR') + '원';
}

function renderPkgPrices(isBFM) {
  Object.keys(PKG_PRICE_RAW).forEach(pkgId => {
    const mainEl = document.getElementById('pkgPrice_' + pkgId);
    const origEl = document.getElementById('pkgPriceOriginal_' + pkgId);
    if (!mainEl) return;
    if (isBFM) {
      if (origEl) { origEl.textContent = formatPkgPrice(pkgId, _currency, false); origEl.style.display = 'block'; }
      mainEl.textContent = formatPkgPrice(pkgId, _currency, true);
    } else {
      if (origEl) origEl.style.display = 'none';
      mainEl.textContent = formatPkgPrice(pkgId, _currency, false);
    }
  });
}

function selectPackage(pkgId, el) {
  _selectedPkg = pkgId;
  document.querySelectorAll('.pkg-card').forEach(c => {
    c.style.border = '2px solid #E5E8EB';
    c.style.transform = 'scale(1)';
  });
  el.style.border = '2px solid #3182F6';
  el.style.transform = 'scale(1.01)';
  const cta = document.getElementById('chargeCta');
  const lbl = document.getElementById('ctaLabel');
  if (cta) { cta.style.opacity = '1'; cta.style.pointerEvents = 'auto'; }
  const isBFM = !!(AppState.user && AppState.user.referrer === 'BFM회원');
  const price = formatPkgPrice(pkgId, _currency, isBFM);
  if (lbl) lbl.textContent = `${price} ${t('payBtnSuffix')}`;
}

async function startPayment() {
  if (!_selectedPkg) { showToast(t('paySelectPkg'), 'error'); return; }
  const sessionToken = localStorage.getItem('lookbook_token') || '';
  if (!sessionToken) { showToast(t('loginRequired'), 'error'); return; }

  // 한국 외 시장은 Stripe Checkout으로 분기
  if (_pg === 'stripe') { return startStripePayment(); }

  const cta = document.getElementById('chargeCta');
  try {
    if (cta) { cta.style.opacity = '0.6'; cta.style.pointerEvents = 'none'; }

    const res = await fetch('/api/payments/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
      body: JSON.stringify({ packageId: _selectedPkg }),
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || '결제 준비 실패');

    // 국내 결제는 서버가 활성화한 PG(토스/나이스페이)로 분기 — 토스 심사 중 서버
    // ACTIVE_KR_PG 환경변수로 나이스페이에 임시로 되돌릴 수 있게 양쪽 다 남겨둠
    if (data.pg === 'nicepay') {
      await startNicepayPayment(data, cta);
    } else {
      await startTossPayment(data, cta);
    }
  } catch (e) {
    if (cta) { cta.style.opacity = '1'; cta.style.pointerEvents = 'auto'; }
    // 사용자가 결제창을 직접 닫은 경우(USER_CANCEL)는 에러 토스트를 띄우지 않는다
    if (e && e.code !== 'USER_CANCEL') {
      showToast(t('payFail', (e && e.message) || ''), 'error');
    }
  }
}

async function startTossPayment(data, cta) {
  if (!data.clientKey) throw new Error('결제 설정 오류 (TOSS_CLIENT_KEY 미설정)');

  if (!window.TossPayments) await loadTossSDK();

  // 토스페이먼츠 서버 승인 모델: 결제창 인증 완료 후 브라우저가 successUrl로 리다이렉트되고,
  // 그 라우트(/payment/toss/success)에서 서버가 승인(confirm) API를 호출해 결제를 확정한다.
  const tossPayments = TossPayments(data.clientKey);
  const payment = tossPayments.payment({ customerKey: data.userId || 'ANONYMOUS' });

  const paymentParams = {
    method: 'CARD',
    amount: { currency: 'KRW', value: data.amount },
    orderId: data.orderId,
    orderName: data.orderName,
    customerName: data.customerName,
    successUrl: location.origin + '/payment/toss/success',
    failUrl: location.origin + '/payment/toss/fail',
  };
  // 카카오 로그인 등 이메일 미동의 계정은 내부용 가짜 이메일(@kakao.local)이 저장되어
  // 있는데, 이걸 그대로 보내면 인증 단계에서 거부될 수 있어 실제 이메일일 때만 전달
  if (data.customerEmail && !data.customerEmail.endsWith('@kakao.local')) {
    paymentParams.customerEmail = data.customerEmail;
  }
  await payment.requestPayment(paymentParams);
}

function loadTossSDK() {
  return new Promise((resolve, reject) => {
    if (window.TossPayments) { resolve(); return; }
    const s = document.createElement('script');
    s.src = 'https://js.tosspayments.com/v2/standard';
    s.onload = resolve;
    s.onerror = () => reject(new Error('토스페이먼츠 SDK 로드 실패'));
    document.head.appendChild(s);
  });
}

// 나이스페이먼츠 결제 — 2026-09-09 토스(v2) 전환 시 제거했다가, 토스 심사 완료 전까지
// 서버가 ACTIVE_KR_PG='nicepay'일 때만 타는 경로로 2026-10-18 복원
async function startNicepayPayment(data, cta) {
  if (!data.clientId) throw new Error('결제 설정 오류 (NICEPAY_CLIENT_ID 미설정)');

  if (!window.AUTHNICE) await loadNicepaySDK();

  // 나이스페이먼츠 서버 승인 모델: 결제창 인증 완료 후 우리 서버(/payment/return)로
  // 결제창이 직접 POST → 서버에서 승인 API 호출까지 끝난 뒤 결과 페이지로 리다이렉트됨
  const payReq = {
    clientId: data.clientId,
    method: 'card',
    orderId: data.orderId,
    amount: data.amount,
    goodsName: data.orderName,
    buyerName: data.customerName,
    returnUrl: location.origin + '/payment/return',
    fnError: function (result) {
      if (cta) { cta.style.opacity = '1'; cta.style.pointerEvents = 'auto'; }
      showToast(t('payFail', (result && result.errorMsg) || ''), 'error');
    },
  };
  // 카카오 로그인 등 이메일 미동의 계정은 내부용 가짜 이메일(@kakao.local)이 저장되어
  // 있는데, 이걸 그대로 보내면 나이스페이 인증 단계에서 거부됨(U116) — 실제 이메일일 때만 전달
  if (data.customerEmail && !data.customerEmail.endsWith('@kakao.local')) {
    payReq.buyerEmail = data.customerEmail;
  }
  AUTHNICE.requestPay(payReq);
}

function loadNicepaySDK() {
  return new Promise((resolve, reject) => {
    if (window.AUTHNICE) { resolve(); return; }
    const s = document.createElement('script');
    s.src = 'https://pay.nicepay.co.kr/v1/js/';
    s.onload = resolve;
    s.onerror = () => reject(new Error('나이스페이먼츠 SDK 로드 실패'));
    document.head.appendChild(s);
  });
}

// 해외(한국 제외) 시장 결제 — Stripe Checkout(호스팅 결제 페이지)으로 이동
async function startStripePayment() {
  const sessionToken = localStorage.getItem('lookbook_token') || '';
  const cta = document.getElementById('chargeCta');
  try {
    if (cta) { cta.style.opacity = '0.6'; cta.style.pointerEvents = 'none'; }
    const res = await fetch('/api/stripe/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
      body: JSON.stringify({ packageId: _selectedPkg, currency: _currency }),
    });
    if (res.status === 401) { showToast(t('loginRequired'), 'error'); return; }
    const data = await res.json();
    if (!data.success || !data.url) throw new Error(data.message || 'Stripe 결제 준비 실패');
    // Stripe 호스팅 결제 페이지로 이동 — 결제 완료 후 success_url로 자동 복귀
    location.href = data.url;
  } catch (e) {
    if (cta) { cta.style.opacity = '1'; cta.style.pointerEvents = 'auto'; }
    showToast(t('payFail', e.message), 'error');
  }
}

// 결제 완료 후 creditsRefresh 신호 처리 (탭 복귀 시)
window.addEventListener('focus', () => {
  if (sessionStorage.getItem('creditsRefresh')) {
    sessionStorage.removeItem('creditsRefresh');
    verifySession().then(() => {
      const user = AppState.user;
      if (!user) return;
      ['dbCredits'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = (user.credits ?? 0).toLocaleString();
      });
      const dd = document.getElementById('ddUserCredits');
      if (dd) dd.textContent = (user.credits ?? 0).toLocaleString() + ' 크레딧';
    });
  }
});
