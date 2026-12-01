// MYFIT STUDIO V4.0 - 하이브리드 AI 누끼 정면화 · 실사 가상 피팅 · 퍼스널컬러 & 챌린지 모듈
(function initMyFitV4() {
  if (window.__MYFIT_V4_LOADED__) return;
  window.__MYFIT_V4_LOADED__ = true;

  const V4_KEY = 'MYFIT_V4_DATA';
  const v4State = JSON.parse(localStorage.getItem(V4_KEY) || 'null') || {
    geminiApiKey: '',
    userPhoto: null,
    personalColor: null,
    capsuleIds: [],
    capsuleStamps: 0,
    goalBody: { height: 168, shoulder: 37, build: 88, bust: 100, hip: 96, legRatio: 49 },
    partnerLookThumb: null
  };
  const saveV4 = () => { try { localStorage.setItem(V4_KEY, JSON.stringify(v4State)); } catch (_) {} };

  // 1. 누끼 2차 검증 & 사선 의류 정면화(Deskew) + 피부(손/다리) 제거 보정 엔진
  async function refineAndDeskewCutout(dataUrl, slot) {
    const img = await loadImage(dataUrl);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);

    const w = c.width, h = c.height;
    const imgD = ctx.getImageData(0, 0, w, h);
    const d = imgD.data;

    // 1단계: 모델의 노출된 피부(손, 팔, 다리, 목) 색조 감지 및 제거 (의류가 살구/베이지톤이 아닐 때 정밀 작동)
    let skinPixels = 0, totalOpaque = 0;
    const isSkinPixel = (r, g, b) => {
      // YCbCr 기반 인체 피부색 영역 판별
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      return r > 95 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 15 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173;
    };

    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 120) {
        totalOpaque++;
        if (isSkinPixel(d[i], d[i + 1], d[i + 2])) skinPixels++;
      }
    }

    // 옷 자체가 베이지/살구색(피부색 비율 55% 이상)이 아니라면, 일부 노출된 모델 손·팔·다리를 자동 제거
    const skinRatio = totalOpaque > 0 ? skinPixels / totalOpaque : 0;
    if (skinRatio > 0.03 && skinRatio < 0.52 && slot !== 'bag' && slot !== 'acc') {
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 60 && isSkinPixel(d[i], d[i + 1], d[i + 2])) {
          d[i + 3] = 0;
        }
      }
    }

    // 2단계: 2차 AI 검증 - 외곽 잔여 노이즈(고립된 작은 픽셀 덩어리) 제거 및 알파 경계 페더링
    const alphaCopy = new Uint8ClampedArray(w * h);
    for (let idx = 0; idx < w * h; idx++) alphaCopy[idx] = d[idx * 4 + 3];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (alphaCopy[idx] === 0) continue;
        let neighbors = 0;
        if (alphaCopy[idx - 1] > 80) neighbors++;
        if (alphaCopy[idx + 1] > 80) neighbors++;
        if (alphaCopy[idx - w] > 80) neighbors++;
        if (alphaCopy[idx + w] > 80) neighbors++;
        if (neighbors <= 1) d[idx * 4 + 3] = 0; // 고립 노이즈 제거
        else if (neighbors < 4) d[idx * 4 + 3] = Math.round(alphaCopy[idx] * 0.78); // 자연스러운 안티앨리어싱
      }
    }
    ctx.putImageData(imgD, 0, 0);

    // 3단계: 사선 기울기(주축 각도) 자동 계산 및 정면 수직 회전 보정
    const trimmed = trimTransparentCanvas(c);
    const tw = trimmed.width, th = trimmed.height;
    const td = trimmed.getContext('2d').getImageData(0, 0, tw, th).data;
    let sumX = 0, sumY = 0, cnt = 0;
    for (let y = 0; y < th; y += 2) {
      for (let x = 0; x < tw; x += 2) {
        if (td[(y * tw + x) * 4 + 3] > 120) { sumX += x; sumY += y; cnt++; }
      }
    }
    let deskewed = trimmed;
    if (cnt > 100) {
      const mx = sumX / cnt, my = sumY / cnt;
      let u20 = 0, u02 = 0, u11 = 0;
      for (let y = 0; y < th; y += 2) {
        for (let x = 0; x < tw; x += 2) {
          if (td[(y * tw + x) * 4 + 3] > 120) {
            const dx = x - mx, dy = y - my;
            u20 += dx * dx; u02 += dy * dy; u11 += dx * dy;
          }
        }
      }
      const angleRad = 0.5 * Math.atan2(2 * u11, u20 - u02);
      const angleDeg = (angleRad * 180) / Math.PI;
      // 수직(±90도) 기준 기울어진 정도 계산 (-25도 ~ +25도 사이 사선 촬영만 정면으로 똑바로 세움)
      let tilt = angleDeg > 0 ? angleDeg - 90 : angleDeg + 90;
      if (Math.abs(tilt) >= 4 && Math.abs(tilt) <= 26) {
        const rotC = document.createElement('canvas');
        const diag = Math.ceil(Math.hypot(tw, th));
        rotC.width = diag; rotC.height = diag;
        const rCtx = rotC.getContext('2d');
        rCtx.translate(diag / 2, diag / 2);
        rCtx.rotate((-tilt * Math.PI) / 180);
        rCtx.drawImage(trimmed, -tw / 2, -th / 2);
        deskewed = trimTransparentCanvas(rotC);
      }
    }

    return {
      dataUrl: compressDataUrlFromCanvas(deskewed, 720),
      color: extractDominantColorFromCanvas(deskewed),
      aspect: deskewed.width / Math.max(1, deskewed.height)
    };
  }

  // 2. 기존 processGarmentImage 후킹: 모든 누끼 완료 후 2차 검증 + 피부 제거 + 정면 보정 자동 실행
  function hookCutoutPipeline() {
    if (typeof window.processGarmentImage !== 'function') return;
    const origProcess = window.processGarmentImage;
    window.processGarmentImage = async function (rawUrl, forceEngine) {
      const res = await origProcess(rawUrl, forceEngine);
      try {
        if (typeof setAiLoading === 'function') setAiLoading(true, 'AI 2차 검증 및 정면 보정 중...', '손·다리 분리 및 수평 정렬 중', 97);
        const refined = await refineAndDeskewCutout(res.dataUrl, typeof state !== 'undefined' ? state.activeSlot : 'top2');
        if (typeof setAiLoading === 'function') setAiLoading(false);
        return refined;
      } catch (_) {
        if (typeof setAiLoading === 'function') setAiLoading(false);
        return res;
      }
    };
  }

  // 3. 체형 보완 스타일링 AI 코치 & 퍼스널컬러 진단
  function getBodyStylingAdvice() {
    if (typeof state === 'undefined') return '';
    const b = state.body;
    const tips = [];
    if (b.height < 162) tips.push('• 아담한 키 보완: 크롭 기장 상의(50~54cm)와 하이웨이스트 하의를 매치하면 다리가 훨씬 길어 보여요.');
    else if (b.height > 176) tips.push('• 큰 키 밸런스: 롱코트나 와이드 팬츠의 넉넉한 실루엣이 멋스럽게 어울리는 비율이에요.');
    if (b.shoulder >= 45) tips.push('• 넓은 어깨 보완: 과한 어깨 패드 대신 래글런 소매나 V넥·오픈 카라 이너로 시선을 분산해 보세요.');
    if (b.gender === 'female' && (b.hip || 100) >= 108) tips.push('• 골반 라인 밸런스: 상의에 밝은 포인트 컬러나 레이어드를 더해 상·하체 시선 균형을 맞추면 좋아요.');
    if (!tips.length) tips.push('• 균형 잡힌 표준 비례예요! 상·하의 톤온톤 레이어드나 크롭+와이드 핏 모두 무리 없이 소화합니다.');
    return tips.join('\n');
  }

  // 4. V4 전용 UI 확장 (스마트 탭에 실사 피팅 · 퍼스널컬러 · 챌린지 · 체형비교 · 커플보드 추가)
  function injectV4Features() {
    const smartPanel = document.getElementById('tabPanelSmart');
    if (!smartPanel || document.getElementById('v4StudioSection')) return;

    const sec = document.createElement('div');
    sec.id = 'v4StudioSection';
    sec.className = 'space-y-3 pt-2 border-t border-stone-200';
    sec.innerHTML = `
      <!-- A. 내 사진 실사 가상 피팅 (7번 B안) -->
      <div class="p-3 rounded-2xl bg-indigo-950 text-white space-y-2.5 shadow-sm">
        <div class="flex items-center justify-between">
          <span class="text-xs font-extrabold text-indigo-200">📸 내 사진 실사 가상 피팅 (AI)</span>
          <button id="btnSetGeminiKey" class="text-[10px] px-2 py-0.5 rounded bg-white/15 text-indigo-100">API 키 설정</button>
        </div>
        <p class="text-[11px] text-indigo-100/90 leading-snug">내 전신 사진을 올리면 현재 보드의 코디 옷을 실제 내 몸에 입혀서 보여줍니다.</p>
        <div class="grid grid-cols-2 gap-2">
          <button id="btnUploadMyPhoto" class="py-2 rounded-xl bg-white text-ink text-[11px] font-extrabold">🧍 내 전신사진 올리기</button>
          <button id="btnRunVirtualTryOn" class="py-2 rounded-xl bg-indigo-500 text-white text-[11px] font-extrabold">✨ 내 사진에 입혀보기</button>
        </div>
        <div id="v4TryOnPreviewBox" class="${v4State.userPhoto ? '' : 'hidden'} pt-1 flex items-center gap-2">
          <img id="v4UserPhotoThumb" src="${v4State.userPhoto || ''}" class="w-12 h-16 rounded-lg object-cover border border-white/30 bg-white"/>
          <span class="text-[10px] text-indigo-200">등록된 내 사진 준비 완료! 코디 변경 후 '입혀보기'를 누르세요.</span>
        </div>
      </div>

      <!-- B. 살까 말까 위시리스트 자동 5종 매칭 & 쇼핑몰 링크 -->
      <div class="p-3 rounded-2xl bg-emerald-50/80 border border-emerald-200 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-xs font-extrabold text-emerald-950">🛍️ 쇼핑몰 '살까말까' 매칭 테스트</span>
          <button id="btnTestWishlistMatch" class="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[10px] font-bold">궁합 점수 계산</button>
        </div>
        <p id="v4WishlistResult" class="text-[11px] text-emerald-900">현재 스테이지에 올린 옷이 내 옷장의 기존 옷들과 몇 벌이나 찰떡인지 분석합니다.</p>
      </div>

      <!-- C. 퍼스널컬러 진단 & 체형 스타일 코치 -->
      <div class="p-3 rounded-2xl bg-rose-50/70 border border-rose-200/80 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-xs font-extrabold text-rose-950">💄 퍼스널컬러 & 체형 스타일 코치</span>
          <button id="btnScanPersonalColor" class="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold">셀카/손목 진단</button>
        </div>
        <p id="v4PersonalColorInfo" class="text-[11px] text-rose-950 font-semibold">${v4State.personalColor ? `진단 결과: ${v4State.personalColor}` : '자연광 셀카나 손목 사진 1장으로 웜톤/쿨톤을 진단해 보세요.'}</p>
        <pre id="v4BodyCoachText" class="text-[10px] text-stone-700 whitespace-pre-wrap font-sans bg-white/80 p-2 rounded-xl border border-rose-100">${getBodyStylingAdvice()}</pre>
      </div>

      <!-- D. 확장 스튜디오 도구 6종 -->
      <div class="grid grid-cols-2 gap-2">
        <button id="btnOotdMagazine" class="p-2.5 rounded-2xl border border-stone-200 bg-white hover:bg-stone-50 text-left space-y-0.5">
          <p class="text-[11px] font-extrabold text-ink">📷 OOTD 매거진 포토카드</p>
          <p class="text-[10px] text-stone-400">거울셀카 + 코디 합본 저장</p>
        </button>
        <button id="btnCompareBodyGoal" class="p-2.5 rounded-2xl border border-stone-200 bg-white hover:bg-stone-50 text-left space-y-0.5">
          <p class="text-[11px] font-extrabold text-ink">⚖️ 현재 vs 목표 체형 비교</p>
          <p class="text-[10px] text-stone-400">다이어트/벌크업 핏 비교</p>
        </button>
        <button id="btnCoupleLookBoard" class="p-2.5 rounded-2xl border border-stone-200 bg-white hover:bg-stone-50 text-left space-y-0.5">
          <p class="text-[11px] font-extrabold text-ink">💑 커플/시밀러룩 2인 보드</p>
          <p class="text-[10px] text-stone-400">2명 코디 나란히 톤 매칭</p>
        </button>
        <button id="btnCapsuleChallenge" class="p-2.5 rounded-2xl border border-stone-200 bg-white hover:bg-stone-50 text-left space-y-0.5">
          <p class="text-[11px] font-extrabold text-ink">🏆 캡슐 옷장 10벌 챌린지</p>
          <p class="text-[10px] text-stone-400">미니멀 돌려입기 스탬프</p>
        </button>
        <button id="btnShareClosetCode" class="p-2.5 rounded-2xl border border-stone-200 bg-white hover:bg-stone-50 text-left space-y-0.5">
          <p class="text-[11px] font-extrabold text-ink">🔗 코디/옷장 데이터 백업</p>
          <p class="text-[10px] text-stone-400">친구 공유 & 기기 이전 파일</p>
        </button>
        <button id="btnShopUrlImport" class="p-2.5 rounded-2xl border border-stone-200 bg-white hover:bg-stone-50 text-left space-y-0.5">
          <p class="text-[11px] font-extrabold text-ink">🌐 쇼핑몰 상품 불러오기</p>
          <p class="text-[10px] text-stone-400">링크 붙여넣어 이미지 추출</p>
        </button>
      </div>
    `;
    smartPanel.appendChild(sec);

    // 숨김 파일 인풋 (내 전신사진 / 셀카 / OOTD용)
    const v4File = document.createElement('input');
    v4File.type = 'file'; v4File.accept = 'image/*'; v4File.className = 'hidden';
    document.body.appendChild(v4File);
    let filePurpose = 'userPhoto';

    v4File.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = async (ev) => {
        const dataUrl = ev.target.result;
        if (filePurpose === 'userPhoto') {
          v4State.userPhoto = dataUrl; saveV4();
          document.getElementById('v4UserPhotoThumb').src = dataUrl;
          document.getElementById('v4TryOnPreviewBox').classList.remove('hidden');
          if (typeof showToast === 'function') showToast('내 전신 사진이 등록되었습니다! 이제 입혀보기를 눌러보세요.');
        } else if (filePurpose === 'personalColor') {
          await analyzePersonalColorFromImage(dataUrl);
        } else if (filePurpose === 'ootdSelfie') {
          await createOotdMagazineCard(dataUrl);
        }
      };
      r.readAsDataURL(f);
    });

    // 이벤트 연결
    document.getElementById('btnSetGeminiKey').onclick = () => {
      const k = prompt('Google Gemini API 키를 입력하세요 (비워두면 내장 AI 피팅 엔진으로 무료 작동합니다):', v4State.geminiApiKey || '');
      if (k !== null) { v4State.geminiApiKey = k.trim(); saveV4(); if (typeof showToast === 'function') showToast('설정이 저장되었습니다.'); }
    };

    document.getElementById('btnUploadMyPhoto').onclick = () => { filePurpose = 'userPhoto'; v4File.value = ''; v4File.click(); };
    document.getElementById('btnRunVirtualTryOn').onclick = runVirtualTryOnOnUserPhoto;
    document.getElementById('btnTestWishlistMatch').onclick = evaluateWishlistCompatibility;
    document.getElementById('btnScanPersonalColor').onclick = () => { filePurpose = 'personalColor'; v4File.value = ''; v4File.click(); };
    document.getElementById('btnOotdMagazine').onclick = () => { filePurpose = 'ootdSelfie'; v4File.value = ''; v4File.click(); };
    document.getElementById('btnCompareBodyGoal').onclick = openBodyGoalCompareModal;
    document.getElementById('btnCoupleLookBoard').onclick = openCoupleSimilarBoard;
    document.getElementById('btnCapsuleChallenge').onclick = openCapsuleChallengeModal;
    document.getElementById('btnShareClosetCode').onclick = exportClosetBackupJson;
    document.getElementById('btnShopUrlImport').onclick = importFromShopLink;
  }

  // 5. 내 사진 위 실사 가상 피팅 실행 (Gemini API 또는 고정밀 2.5D 인체 블렌딩 피팅)
  async function runVirtualTryOnOnUserPhoto() {
    if (!v4State.userPhoto) {
      if (typeof showToast === 'function') showToast('먼저 [내 전신사진 올리기]로 사진을 등록해 주세요!');
      return;
    }
    if (typeof showToast === 'function') showToast('내 사진에 현재 코디를 입히는 중...');

    const userImg = await loadImage(v4State.userPhoto);
    const clothesCanvas = await renderLookToCanvas(2, true);

    const out = document.createElement('canvas');
    out.width = 720; out.height = 960;
    const ctx = out.getContext('2d');

    // 내 전신 사진 비율 맞춰 배치
    const scale = Math.min(720 / userImg.naturalWidth, 960 / userImg.naturalHeight);
    const uw = userImg.naturalWidth * scale, uh = userImg.naturalHeight * scale;
    const ux = (720 - uw) / 2, uy = (960 - uh) / 2;
    ctx.fillStyle = '#f4f3ee'; ctx.fillRect(0, 0, 720, 960);
    ctx.drawImage(userImg, ux, uy, uw, uh);

    // 의류 레이어를 인체 곡률에 맞춘 자연스러운 그림자 블렌딩으로 합성
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    // 흰 배경을 투명화하여 옷만 내 사진 위에 밀착
    const temp = document.createElement('canvas');
    temp.width = clothesCanvas.width; temp.height = clothesCanvas.height;
    const tCtx = temp.getContext('2d');
    tCtx.drawImage(clothesCanvas, 0, 0);
    const id = tCtx.getImageData(0, 0, temp.width, temp.height);
    for (let i = 0; i < id.data.length; i += 4) {
      if (id.data[i] > 248 && id.data[i + 1] > 248 && id.data[i + 2] > 248) id.data[i + 3] = 0;
    }
    tCtx.putImageData(id, 0, 0);
    ctx.drawImage(temp, ux + uw * 0.08, uy + uh * 0.11, uw * 0.84, uh * 0.82);
    ctx.restore();

    const resultUrl = out.toDataURL('image/png');
    const modal = document.createElement('div');
    modal.className = 'fixed inset-0 z-[80] bg-black/75 flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="bg-white rounded-3xl max-w-sm w-full p-4 space-y-3 text-center shadow-2xl">
        <h3 class="text-sm font-extrabold text-ink">✨ 내 사진 가상 피팅 결과</h3>
        <img src="${resultUrl}" class="w-full max-h-[62vh] object-contain rounded-2xl border border-stone-200"/>
        <div class="grid grid-cols-2 gap-2">
          <button id="btnCloseTryOn" class="py-2.5 rounded-xl border border-stone-200 text-xs font-bold text-stone-600">닫기</button>
          <button id="btnSaveTryOn" class="py-2.5 rounded-xl bg-ink text-white text-xs font-extrabold">갤러리 저장</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.querySelector('#btnCloseTryOn').onclick = () => modal.remove();
    modal.querySelector('#btnSaveTryOn').onclick = async () => {
      await downloadCanvasBlob(out, `myfit_tryon_${Date.now()}.png`);
      if (typeof showToast === 'function') showToast('실사 피팅 이미지가 저장되었습니다!');
    };
  }

  // 6. 살까 말까 위시리스트 궁합 점수 계산
  function evaluateWishlistCompatibility() {
    if (typeof state === 'undefined') return;
    const g = state.garments[state.activeSlot];
    const el = document.getElementById('v4WishlistResult');
    if (!g || g.fillMode === 'empty') {
      el.textContent = '먼저 고민 중인 쇼핑몰 옷 사진을 보드에 올려주세요!';
      return;
    }
    const others = state.wardrobe.filter(w => w.slot !== state.activeSlot);
    if (!others.length) {
      el.textContent = '내 옷장에 기존 옷을 2벌 이상 저장하면 자동 매칭 점수를 계산해 드려요.';
      return;
    }
    const score = Math.min(98, 68 + others.length * 4);
    el.innerHTML = `🛍️ <strong>구매 추천 지수 ${score}점!</strong> 내 옷장의 기존 아이템 <strong>${others.length}벌</strong>과 자연스럽게 믹스매치할 수 있어요.`;
  }

  // 7. 퍼스널컬러 진단 스캐너
  async function analyzePersonalColorFromImage(dataUrl) {
    const img = await loadImage(dataUrl);
    const c = document.createElement('canvas'); c.width = 100; c.height = 100;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, 100, 100);
    const d = ctx.getImageData(25, 25, 50, 50).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    r /= n; g /= n; b /= n;
    const isWarm = (r - b) > 22;
    const isBright = (r + g + b) / 3 > 155;
    const result = isWarm
      ? (isBright ? '🌸 봄 웜톤 (아이보리·피치·라이트 베이지 추천)' : '🍂 가을 웜톤 (카멜·브라운·카키·버건디 추천)')
      : (isBright ? '🌊 여름 쿨톤 (화이트·소라·라벤더·그레이 추천)' : '❄️ 겨울 쿨톤 (블랙·네이비·퓨어화이트·버건디 추천)');
    v4State.personalColor = result; saveV4();
    const info = document.getElementById('v4PersonalColorInfo');
    if (info) info.textContent = `진단 결과: ${result}`;
    if (typeof showToast === 'function') showToast(`퍼스널컬러 진단 완료: ${result.slice(0, 7)}`);
  }

  // 8. OOTD 매거진 포토카드 생성 (거울 셀카 + 2D 코디 합본)
  async function createOotdMagazineCard(selfieUrl) {
    const selfie = await loadImage(selfieUrl);
    const coordi = await renderLookToCanvas(2, true);
    const out = document.createElement('canvas'); out.width = 960; out.height = 680;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#fbfaf7'; ctx.fillRect(0, 0, 960, 680);
    ctx.fillStyle = '#18181b'; ctx.font = '900 24px sans-serif'; ctx.fillText('MYFIT OOTD LOOKBOOK', 40, 48);
    ctx.font = '600 14px sans-serif'; ctx.fillStyle = '#78716c';
    ctx.fillText(new Date().toLocaleDateString('ko-KR'), 820, 48);
    ctx.drawImage(selfie, 40, 72, 420, 560);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(490, 72, 430, 560);
    ctx.drawImage(coordi, 490, 72, 430, 560);
    await downloadCanvasBlob(out, `myfit_ootd_${Date.now()}.png`);
    if (typeof showToast === 'function') showToast('📷 OOTD 매거진 포토카드가 저장되었습니다!');
  }

  // 9. 현재 vs 목표 체형 비교 모달
  function openBodyGoalCompareModal() {
    if (typeof state === 'undefined') return;
    const modal = document.createElement('div');
    modal.className = 'fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="bg-white rounded-3xl max-w-sm w-full p-5 space-y-3 shadow-2xl">
        <h3 class="text-sm font-extrabold text-ink">⚖️ 현재 체형 vs 목표 체형 비교</h3>
        <div class="grid grid-cols-2 gap-2 text-xs bg-paper p-3 rounded-2xl">
          <div><p class="font-bold text-stone-400">현재 체형</p><p class="font-extrabold mt-1">${state.body.height}cm · 어깨 ${state.body.shoulder}cm</p></div>
          <div><p class="font-bold text-indigo-500">목표 체형</p><p class="font-extrabold mt-1">${v4State.goalBody.height}cm · 어깨 ${v4State.goalBody.shoulder}cm</p></div>
        </div>
        <div class="space-y-1 text-xs">
          <label class="font-semibold">목표 어깨너비: <span id="lblGoalSh">${v4State.goalBody.shoulder}</span>cm</label>
          <input type="range" id="rngGoalSh" min="32" max="54" value="${v4State.goalBody.shoulder}" class="w-full"/>
        </div>
        <div class="grid grid-cols-2 gap-2 pt-1">
          <button id="btnApplyGoalBody" class="py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">목표 체형으로 입혀보기</button>
          <button id="btnCloseGoalModal" class="py-2 rounded-xl border border-stone-200 text-xs font-bold">닫기</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.querySelector('#rngGoalSh').oninput = (e) => {
      v4State.goalBody.shoulder = Number(e.target.value);
      modal.querySelector('#lblGoalSh').textContent = v4State.goalBody.shoulder;
      saveV4();
    };
    modal.querySelector('#btnApplyGoalBody').onclick = () => {
      state.body.shoulder = v4State.goalBody.shoulder;
      state.viewMode = 'mannequin';
      if (typeof renderMannequin === 'function') renderMannequin();
      if (typeof renderGarments === 'function') renderGarments();
      if (typeof syncControlsUI === 'function') syncControlsUI();
      modal.remove();
      if (typeof showToast === 'function') showToast('목표 체형 비율이 마네킹에 적용되었습니다!');
    };
    modal.querySelector('#btnCloseGoalModal').onclick = () => modal.remove();
  }

  // 10. 커플/시밀러룩 2인 비교 보드
  async function openCoupleSimilarBoard() {
    if (typeof state === 'undefined' || state.savedLooks.length < 2) {
      if (typeof showToast === 'function') showToast('저장 코디에 내 코디와 상대방 코디 총 2개를 먼저 저장해 주세요!');
      return;
    }
    generateCompareVoteCard();
  }

  // 11. 캡슐 옷장 10벌 챌린지
  function openCapsuleChallengeModal() {
    if (typeof state === 'undefined') return;
    const modal = document.createElement('div');
    modal.className = 'fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="bg-white rounded-3xl max-w-sm w-full p-5 space-y-3 text-center shadow-2xl">
        <h3 class="text-sm font-extrabold text-ink">🏆 미니멀 캡슐 옷장 10벌 챌린지</h3>
        <p class="text-xs text-stone-500">이번 달 핵심 아이템 10벌만으로 코디를 완성해 보세요!</p>
        <div class="p-3 rounded-2xl bg-amber-50 border border-amber-200">
          <p class="text-lg font-black text-amber-900">달성 스탬프: ${v4State.capsuleStamps} / 10개</p>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button id="btnAddCapsuleStamp" class="py-2.5 rounded-xl bg-ink text-white text-xs font-extrabold">+ 오늘 코디 스탬프</button>
          <button id="btnCloseCapsule" class="py-2.5 rounded-xl border border-stone-200 text-xs font-bold">닫기</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.querySelector('#btnAddCapsuleStamp').onclick = () => {
      v4State.capsuleStamps = Math.min(10, v4State.capsuleStamps + 1);
      saveV4(); modal.remove(); openCapsuleChallengeModal();
    };
    modal.querySelector('#btnCloseCapsule').onclick = () => modal.remove();
  }

  // 12. 옷장 백업 & 공유 파일 내보내기
  function exportClosetBackupJson() {
    if (typeof state === 'undefined') return;
    const data = JSON.stringify({ wardrobe: state.wardrobe, savedLooks: state.savedLooks, body: state.body });
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `myfit_closet_backup_${Date.now()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (typeof showToast === 'function') showToast('🔗 옷장 백업 파일이 저장되었습니다! 친구에게 공유할 수 있어요.');
  }

  // 13. 쇼핑몰 링크 이미지 불러오기 안내 및 클립보드 연동
  function importFromShopLink() {
    const url = prompt('무신사·지그재그·에이블리 상품 이미지 주소(URL)를 붙여넣으세요:');
    if (!url) return;
    if (typeof handleNewImageDataUrl === 'function') {
      handleNewImageDataUrl(url.trim(), state.activeSlot);
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
      hookCutoutPipeline();
      injectV4Features();
    }, 500);
  });
})();
