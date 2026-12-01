// MYFIT STUDIO V3.0 - 스마트 옷장 & 스타일링 인텔리전스 모듈
(function initMyFitV3() {
  if (window.__MYFIT_V3_LOADED__) return;
  window.__MYFIT_V3_LOADED__ = true;

  // 1. 컬러 매칭 및 중복 감지 유틸리티
  function hexToHsl(hex) {
    let r = parseInt(hex.slice(1, 3), 16) / 255;
    let g = parseInt(hex.slice(3, 5), 16) / 255;
    let b = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        case b: h = (r - g) / d + 4; break;
      }
      h /= 6;
    }
    return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  function getColorNameKo(hex) {
    const { h, s, l } = hexToHsl(hex || '#52525b');
    if (l < 18) return '블랙';
    if (l > 88 && s < 20) return '화이트/아이보리';
    if (s < 16) return l > 55 ? '라이트 그레이' : '차콜 그레이';
    if (h < 18 || h >= 342) return l < 40 ? '버건디/와인' : '레드/코랄';
    if (h < 45) return l < 45 ? '브라운/카멜' : '베이지/오렌지';
    if (h < 70) return '버터/옐로우';
    if (h < 165) return l < 40 ? '카키/딥그린' : '민트/그린';
    if (h < 255) return l < 38 ? '네이비/인디고' : '소라/스카이블루';
    if (h < 300) return '퍼플/라벤더';
    return '핑크/로즈';
  }

  function recommendMatchingColors(hex) {
    const { h, s, l } = hexToHsl(hex || '#52525b');
    const name = getColorNameKo(hex);
    if (l < 20) return { baseName: name, tip: '모든 컬러와 무난한 블랙! 톤 대비로 세련되게', matches: [{ name: '크림 아이보리', hex: '#f8f5ec' }, { name: '중청 데님', hex: '#3b5978' }, { name: '버건디 포인트', hex: '#6b1d2f' }, { name: '실버 그레이', hex: '#cbd5e1' }] };
    if (l > 85 && s < 20) return { baseName: name, tip: '화사한 화이트/아이보리엔 차분한 뉴트럴·데님 추천', matches: [{ name: '네이비', hex: '#1e3a5f' }, { name: '카멜 베이지', hex: '#c29b70' }, { name: '차콜', hex: '#3f3f46' }, { name: '올리브 카키', hex: '#4a5d4e' }] };
    if (h >= 195 && h <= 255) return { baseName: name, tip: '네이비·블루 계열은 웜톤 베이지·화이트와 찰떡!', matches: [{ name: '화이트', hex: '#ffffff' }, { name: '오트밀 베이지', hex: '#dfd3c3' }, { name: '버터 옐로우', hex: '#f3e5ab' }, { name: '브라운', hex: '#4a3525' }] };
    if (h >= 20 && h <= 55) return { baseName: name, tip: '베이지·브라운 톤온톤 또는 데님 믹스매치 추천', matches: [{ name: '크림 화이트', hex: '#faf8f2' }, { name: '딥 데님', hex: '#1d3557' }, { name: '다크 브라운', hex: '#3b2f2f' }, { name: '블랙', hex: '#18181b' }] };
    return { baseName: name, tip: '포인트 컬러엔 무채색 밸런스로 안정감 있게', matches: [{ name: '블랙', hex: '#18181b' }, { name: '아이보리', hex: '#f8f6f0' }, { name: '라이트 데님', hex: '#779ecb' }, { name: '차콜', hex: '#333333' }] };
  }

  function colorDistance(hex1, hex2) {
    const r1 = parseInt(hex1.slice(1, 3), 16), g1 = parseInt(hex1.slice(3, 5), 16), b1 = parseInt(hex1.slice(5, 7), 16);
    const r2 = parseInt(hex2.slice(1, 3), 16), g2 = parseInt(hex2.slice(3, 5), 16), b2 = parseInt(hex2.slice(5, 7), 16);
    return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
  }

  // 2. UI 확장: 상단 조도 토글, 컬러 추천 배너, 스마트 기능 탭 추가
  function injectV3UI() {
    // (A) 스테이지 상단 도구바에 '가상 조도(낮/카페/밤)' 버튼 추가
    const headerRight = document.querySelector('header .flex.items-center.gap-1\\.5');
    if (headerRight && !document.getElementById('btnCycleLighting')) {
      const lightBtn = document.createElement('button');
      lightBtn.id = 'btnCycleLighting';
      lightBtn.className = 'px-2 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold';
      lightBtn.textContent = '☀️ 낮';
      headerRight.prepend(lightBtn);

      const modes = [
        { id: 'day', label: '☀️ 낮', filter: 'none' },
        { id: 'cafe', label: '🕯️ 카페', filter: 'sepia(0.18) brightness(0.95) contrast(1.03)' },
        { id: 'night', label: '🌙 밤', filter: 'brightness(0.76) contrast(1.12) saturate(0.88)' }
      ];
      let mIdx = 0;
      lightBtn.addEventListener('click', () => {
        mIdx = (mIdx + 1) % modes.length;
        lightBtn.textContent = modes[mIdx].label;
        const stage = document.getElementById('stageCanvas');
        if (stage) stage.style.filter = modes[mIdx].filter;
        if (typeof showToast === 'function') showToast(`조명 모드: ${modes[mIdx].label}`);
      });
    }

    // (B) 코디 패널에 'AI 컬러 추천 & 랜덤 룰렛 바' 삽입
    const outfitPanel = document.getElementById('tabPanelOutfit');
    if (outfitPanel && !document.getElementById('v3ColorCoachCard')) {
      const coach = document.createElement('div');
      coach.id = 'v3ColorCoachCard';
      coach.className = 'p-3 rounded-2xl bg-gradient-to-r from-stone-900 to-stone-800 text-white space-y-2 shadow-sm';
      coach.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-extrabold text-amber-300">✨ AI 컬러 매칭 & 코디 추천</span>
          <button id="btnDailyRoulette" class="px-2.5 py-1 rounded-lg bg-white text-ink text-[10px] font-extrabold">🎲 오늘 뭐 입지?</button>
        </div>
        <p id="v3ColorCoachText" class="text-[11px] text-stone-200 leading-snug">옷을 선택하거나 새로 올리면 어울리는 상·하의 컬러를 추천해 드려요.</p>
        <div id="v3ColorSwatches" class="flex items-center gap-1.5 flex-wrap"></div>
      `;
      outfitPanel.prepend(coach);
      document.getElementById('btnDailyRoulette').addEventListener('click', runDailyOutfitRoulette);
    }

    // (C) 우측 패널 상단 탭을 5개('스마트' 탭 추가)로 확장
    const tabBar = document.querySelector('.main-tab')?.parentElement;
    if (tabBar && !document.querySelector('[data-tab="smart"]')) {
      tabBar.classList.remove('grid-cols-4');
      tabBar.classList.add('grid-cols-5');
      const smartBtn = document.createElement('button');
      smartBtn.dataset.tab = 'smart';
      smartBtn.className = 'main-tab py-2.5 text-[11px] font-semibold text-indigo-600 border-b-2 border-transparent';
      smartBtn.textContent = '✨ 스마트';
      tabBar.appendChild(smartBtn);

      const smartPanel = document.createElement('div');
      smartPanel.id = 'tabPanelSmart';
      smartPanel.className = 'hidden p-3.5 space-y-3.5 max-h-[540px] overflow-y-auto';
      smartPanel.innerHTML = `
        <!-- 1. 오늘 날씨 연동 코디 -->
        <div class="p-3 rounded-2xl bg-sky-50/80 border border-sky-200/80 space-y-1.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-extrabold text-sky-950">🌤️ 오늘 날씨 맞춤 코디</span>
            <button id="btnRefreshWeather" class="text-[10px] font-bold text-sky-700 underline">새로고침</button>
          </div>
          <p id="v3WeatherSummary" class="text-[11px] text-sky-900">날씨 정보를 불러오는 중...</p>
        </div>

        <!-- 2. 오늘 착장 기록 & 세탁 알리미 -->
        <div class="p-3 rounded-2xl bg-paper border border-stone-200 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-extrabold text-ink">🧺 착용 횟수 & 세탁 알리미</span>
            <button id="btnLogWearToday" class="px-2.5 py-1 rounded-lg bg-ink text-white text-[10px] font-bold">오늘 이 코디 입음 (+1)</button>
          </div>
          <div id="v3LaundryAlerts" class="text-[11px] text-stone-600 space-y-1">현재 착용 중인 옷의 세탁 주기를 체크합니다.</div>
        </div>

        <!-- 3. 내 옷장 컬러 분포 차트 -->
        <div class="p-3 rounded-2xl bg-white border border-stone-200 space-y-2">
          <span class="text-xs font-extrabold text-ink">🎨 내 옷장 색상 분포 분석</span>
          <div id="v3ColorStatsBar" class="w-full h-3 rounded-full bg-stone-100 overflow-hidden flex"></div>
          <p id="v3ColorStatsText" class="text-[11px] text-stone-500">옷장에 옷을 담으면 색상 비율을 분석해 드려요.</p>
        </div>

        <!-- 4. 편리한 도구 모음 (스와이프 정리 · 여행 짐싸기 · 당근 판매카드 · 쇼핑몰 링크) -->
        <div class="grid grid-cols-2 gap-2">
          <button id="btnOpenSwipeClean" class="p-2.5 rounded-2xl border border-stone-200 bg-white hover:bg-stone-50 text-left space-y-0.5">
            <p class="text-[11px] font-extrabold text-ink">🃏 스와이프 옷장 정리</p>
            <p class="text-[10px] text-stone-400">입을 옷 vs 처분 옷 분류</p>
          </button>
          <button id="btnOpenPackingCalc" class="p-2.5 rounded-2xl border border-stone-200 bg-white hover:bg-stone-50 text-left space-y-0.5">
            <p class="text-[11px] font-extrabold text-ink">🧳 여행 캡슐 옷장</p>
            <p class="text-[10px] text-stone-400">돌려입기 조합 수 계산</p>
          </button>
          <button id="btnMakeKarrotCard" class="p-2.5 rounded-2xl border border-stone-200 bg-white hover:bg-stone-50 text-left space-y-0.5">
            <p class="text-[11px] font-extrabold text-ink">🥕 중고거래 판매 카드</p>
            <p class="text-[10px] text-stone-400">누끼+실측 요약 이미지</p>
          </button>
          <button id="btnMakeVoteCard" class="p-2.5 rounded-2xl border border-stone-200 bg-white hover:bg-stone-50 text-left space-y-0.5">
            <p class="text-[11px] font-extrabold text-ink">🗳️ 친구 코디 투표 카드</p>
            <p class="text-[10px] text-stone-400">저장 코디 2개 비교 공유</p>
          </button>
        </div>
      `;
      tabBar.parentElement.appendChild(smartPanel);

      // 탭 전환 이벤트 연결
      tabBar.querySelectorAll('.main-tab').forEach(btn => {
        btn.addEventListener('click', () => {
          const t = btn.dataset.tab;
          smartPanel.classList.toggle('hidden', t !== 'smart');
          if (t === 'smart') refreshSmartDashboard();
          tabBar.querySelectorAll('.main-tab').forEach(b => {
            const act = b.dataset.tab === t;
            b.className = `main-tab py-2.5 text-[11px] border-b-2 flex items-center justify-center gap-1 ${act ? 'font-extrabold text-ink border-ink' : 'font-semibold text-stone-400 border-transparent'}`;
          });
        });
      });

      document.getElementById('btnRefreshWeather').addEventListener('click', fetchLocalWeatherTip);
      document.getElementById('btnLogWearToday').addEventListener('click', logTodayWearCount);
      document.getElementById('btnOpenSwipeClean').addEventListener('click', openSwipeDeclutterModal);
      document.getElementById('btnOpenPackingCalc').addEventListener('click', showPackingSimulation);
      document.getElementById('btnMakeKarrotCard').addEventListener('click', generateResaleCard);
      document.getElementById('btnMakeVoteCard').addEventListener('click', generateCompareVoteCard);
    }
  }

  // 3. 컬러 추천 업데이트 & 중복 옷 경고 후킹
  function updateColorRecommendationForSlot(slot) {
    if (typeof state === 'undefined' || !state.garments[slot]) return;
    const g = state.garments[slot];
    const hex = g.fillMode === 'photo' ? g.extractedColor : (g.fillMode === 'illustration' ? g.color : null);
    const txtEl = document.getElementById('v3ColorCoachText');
    const swEl = document.getElementById('v3ColorSwatches');
    if (!txtEl || !swEl) return;

    if (!hex) {
      txtEl.textContent = '옷을 선택하거나 새로 올리면 어울리는 상·하의 컬러를 추천해 드려요.';
      swEl.innerHTML = '';
      return;
    }
    const rec = recommendMatchingColors(hex);
    const targetName = (slot === 'bottom' || slot === 'shoes') ? '상의' : '하의';
    txtEl.innerHTML = `<strong>${rec.baseName}</strong> 아이템엔 이런 <strong>${targetName}</strong> 컬러가 잘 어울려요: ${rec.tip}`;
    swEl.innerHTML = rec.matches.map(m => `
      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 text-[10px] font-semibold">
        <span class="w-2.5 h-2.5 rounded-full border border-white/40" style="background:${m.hex}"></span>${m.name}
      </span>
    `).join('');
  }

  // 4. 랜덤 데일리 룰렛 ("오늘 뭐 입지?")
  function runDailyOutfitRoulette() {
    if (typeof state === 'undefined' || !state.wardrobe.length) {
      if (typeof showToast === 'function') showToast('내 옷장에 옷을 2벌 이상 먼저 담아주세요!');
      return;
    }
    const pick = (slot) => {
      const list = state.wardrobe.filter(w => w.slot === slot);
      return list.length ? list[Math.floor(Math.random() * list.length)] : null;
    };
    const picked = ['top2', 'bottom', 'outer', 'shoes'].map(pick).filter(Boolean);
    if (!picked.length) {
      if (typeof showToast === 'function') showToast('상의·하의 카테고리에 옷을 먼저 등록해 주세요!');
      return;
    }
    picked.forEach(item => { if (typeof wearWardrobeItem === 'function') wearWardrobeItem(item); });
    if (typeof showToast === 'function') showToast(`🎲 오늘의 추천 코디 ${picked.length}벌을 자동으로 입혔어요!`);
  }

  // 5. 실시간 기온 연동 추천 (Open-Meteo 무료 API, 키 불필요)
  async function fetchLocalWeatherTip() {
    const el = document.getElementById('v3WeatherSummary');
    if (!el) return;
    try {
      const res = await fetch('https://api.open-meteo.com/v1/forecast?latitude=37.5665&longitude=126.9780&current_weather=true');
      const data = await res.json();
      const temp = Math.round(data.current_weather.temperature);
      let advice = '';
      if (temp <= 4) advice = '영하권 추위예요! 히트텍(상의1) + 니트/후드(상의2) + 롱패딩/코트(아우터) 3단 레이어드를 추천합니다.';
      else if (temp <= 11) advice = '쌀쌀한 날씨예요. 셔츠나 긴팔 위에 자켓·트렌치코트를 걸쳐 일교차에 대비하세요.';
      else if (temp <= 19) advice = '활동하기 좋은 선선한 날씨! 셔츠+니트 레이어드 또는 가벼운 가디건 코디가 딱 좋아요.';
      else if (temp <= 25) advice = '포근한 날씨예요. 반팔이나 얇은 셔츠 단품에 슬랙스·데님을 매치해 보세요.';
      else advice = '무더운 여름 날씨! 밝은 화이트·스카이블루 톤의 린넨/반팔 코디를 추천해요.';
      el.innerHTML = `현재 기온 <strong>${temp}°C</strong> · ${advice}`;
    } catch (_) {
      el.textContent = '기온 정보를 불러오지 못했습니다. (오프라인 상태)';
    }
  }

  // 6. 착용 횟수 기록 & 세탁 알리미
  async function logTodayWearCount() {
    if (typeof state === 'undefined' || typeof MyFitDB === 'undefined') return;
    let updated = 0;
    for (const s of Object.keys(state.garments)) {
      const wid = state.garments[s].wardrobeId;
      if (!wid) continue;
      const item = state.wardrobe.find(w => w.id === wid);
      if (item) {
        item.wearCount = (item.wearCount || 0) + 1;
        await MyFitDB.put('wardrobe', item);
        updated++;
      }
    }
    refreshSmartDashboard();
    if (typeof showToast === 'function') showToast(updated ? `착용 중인 옷 ${updated}벌의 착용 횟수를 +1 기록했어요!` : '내 옷장에서 입힌 옷이 있어야 기록됩니다.');
  }

  function refreshSmartDashboard() {
    if (typeof state === 'undefined') return;
    // 세탁 알림 & 착용 TOP
    const laundryEl = document.getElementById('v3LaundryAlerts');
    if (laundryEl) {
      const worn = state.wardrobe.filter(w => (w.wearCount || 0) > 0).sort((a, b) => b.wearCount - a.wearCount);
      if (!worn.length) {
        laundryEl.innerHTML = '<p class="text-stone-400">아직 착용 기록이 없어요. 위 버튼을 눌러 오늘 입은 코디를 기록해 보세요!</p>';
      } else {
        laundryEl.innerHTML = worn.slice(0, 4).map(w => {
          const needWash = w.wearCount >= 3;
          return `<div class="flex items-center justify-between py-0.5">
            <span>${(typeof SLOT_NAMES !== 'undefined' && SLOT_NAMES[w.slot]) || w.slot} (${getColorNameKo(w.color)})</span>
            <span class="font-bold ${needWash ? 'text-rose-600' : 'text-stone-700'}">${w.wearCount}회 착용 ${needWash ? '· 🫧 세탁 권장' : ''}</span>
          </div>`;
        }).join('');
      }
    }

    // 색상 분포 차트
    const barEl = document.getElementById('v3ColorStatsBar');
    const txtEl = document.getElementById('v3ColorStatsText');
    if (barEl && txtEl) {
      if (!state.wardrobe.length) {
        barEl.innerHTML = '';
        txtEl.textContent = '옷장에 옷을 담으면 색상 비율을 분석해 드려요.';
      } else {
        const counts = {};
        state.wardrobe.forEach(w => {
          const nm = getColorNameKo(w.color);
          counts[nm] = (counts[nm] || { count: 0, hex: w.color || '#52525b' });
          counts[nm].count++;
        });
        const sorted = Object.entries(counts).sort((a, b) => b[1].count - a[1].count);
        barEl.innerHTML = sorted.map(([, v]) => `<div style="width:${(v.count / state.wardrobe.length) * 100}%;background:${v.hex};"></div>`).join('');
        const topPct = Math.round((sorted[0][1].count / state.wardrobe.length) * 100);
        txtEl.innerHTML = `내 옷장 1위 컬러는 <strong>${sorted[0][0]} (${topPct}%)</strong>입니다. ${topPct >= 50 ? '포인트 컬러 아이템을 1~2개 추가하면 코디 폭이 넓어져요!' : '컬러 밸런스가 아주 좋아요!'}`;
      }
    }
  }

  // 7. 여행 짐 싸기(캡슐 옷장 조합 수) 계산기
  function showPackingSimulation() {
    if (typeof state === 'undefined') return;
    const tops = state.wardrobe.filter(w => w.slot === 'top1' || w.slot === 'top2').length;
    const bottoms = state.wardrobe.filter(w => w.slot === 'bottom').length;
    const outers = state.wardrobe.filter(w => w.slot === 'outer').length;
    const combos = Math.max(1, tops) * Math.max(1, bottoms) * (outers + 1);
    alert(`🧳 내 옷장 캡슐 조합 분석\n\n• 보유 상의: ${tops}벌\n• 보유 하의: ${bottoms}벌\n• 보유 아우터: ${outers}벌\n\n👉 총 ${combos}가지의 서로 다른 코디 돌려입기가 가능합니다!`);
  }

  // 8. 당근마켓/중고거래 원클릭 판매 카드 생성
  async function generateResaleCard() {
    if (typeof state === 'undefined') return;
    const g = state.garments[state.activeSlot];
    if (!g || g.fillMode !== 'photo' || !g.processedImage) {
      if (typeof showToast === 'function') showToast('판매 카드를 만들 옷을 먼저 선택해 주세요!');
      return;
    }
    const c = document.createElement('canvas');
    c.width = 720; c.height = 900;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fbfaf7'; ctx.fillRect(0, 0, 720, 900);
    ctx.fillStyle = '#18181b'; ctx.font = '900 28px sans-serif'; ctx.fillText('MYFIT ITEM CARD', 44, 64);
    ctx.fillStyle = '#78716c'; ctx.font = '600 18px sans-serif';
    ctx.fillText(`카테고리: ${SLOT_NAMES[state.activeSlot]} · 실측 총장 ${g.lengthCm}cm / 품 ${g.widthCm}cm`, 44, 98);

    const img = await loadImage(g.processedImage);
    const s = Math.min(540 / img.naturalWidth, 560 / img.naturalHeight);
    const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
    ctx.drawImage(img, (720 - dw) / 2, 145 + (560 - dh) / 2, dw, dh);

    ctx.fillStyle = '#f4f3ee'; ctx.fillRect(44, 740, 632, 110);
    ctx.fillStyle = '#18181b'; ctx.font = '800 20px sans-serif';
    ctx.fillText(`컬러 톤: ${getColorNameKo(g.extractedColor)}  |  상태: 깔끔 보관`, 68, 785);
    ctx.fillStyle = '#52525b'; ctx.font = '500 16px sans-serif';
    ctx.fillText('실측 사이즈 기준 핏 확인 완료 · 직거래/택배 가능', 68, 820);

    if (typeof downloadCanvasBlob === 'function') await downloadCanvasBlob(c, `myfit_sale_${Date.now()}.png`);
    if (typeof showToast === 'function') showToast('🥕 중고거래용 상품 요약 카드가 저장되었습니다!');
  }

  // 9. 친구 투표용 코디 2종 비교 카드 생성
  async function generateCompareVoteCard() {
    if (typeof state === 'undefined' || state.savedLooks.length < 2) {
      if (typeof showToast === 'function') showToast('저장된 코디가 2개 이상 있어야 비교 카드를 만들 수 있어요!');
      return;
    }
    const [lk1, lk2] = state.savedLooks;
    const c = document.createElement('canvas');
    c.width = 900; c.height = 680;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#18181b'; ctx.fillRect(0, 0, 900, 680);
    ctx.fillStyle = '#ffffff'; ctx.font = '900 26px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('WHICH OUTFIT IS BETTER? (1 vs 2)', 450, 52);

    const img1 = await loadImage(lk1.thumbnailDataUrl);
    const img2 = await loadImage(lk2.thumbnailDataUrl);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(45, 80, 385, 510); ctx.fillRect(470, 80, 385, 510);
    ctx.drawImage(img1, 45, 80, 385, 510);
    ctx.drawImage(img2, 470, 80, 385, 510);
    ctx.fillStyle = '#fbbf24'; ctx.font = '800 20px sans-serif';
    ctx.fillText(`1번. ${lk1.name}`, 237, 632);
    ctx.fillText(`2번. ${lk2.name}`, 662, 632);

    if (typeof downloadCanvasBlob === 'function') await downloadCanvasBlob(c, `myfit_vote_${Date.now()}.png`);
    if (typeof showToast === 'function') showToast('🗳️ 카톡 투표용 비교 카드가 저장되었습니다!');
  }

  // 10. 틴더식 스와이프 옷장 정리 모달
  function openSwipeDeclutterModal() {
    if (typeof state === 'undefined' || !state.wardrobe.length) {
      if (typeof showToast === 'function') showToast('정리할 옷이 내 옷장에 없습니다.');
      return;
    }
    let idx = 0;
    const modal = document.createElement('div');
    modal.className = 'fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-4';
    const renderCard = () => {
      if (idx >= state.wardrobe.length) {
        modal.remove();
        if (typeof renderWardrobeTab === 'function') renderWardrobeTab();
        if (typeof syncControlsUI === 'function') syncControlsUI();
        if (typeof showToast === 'function') showToast('옷장 정리를 마쳤습니다!');
        return;
      }
      const it = state.wardrobe[idx];
      modal.innerHTML = `
        <div class="bg-white rounded-3xl max-w-xs w-full p-5 text-center space-y-4 shadow-2xl">
          <p class="text-xs font-extrabold text-stone-400">옷장 정리 (${idx + 1} / ${state.wardrobe.length})</p>
          <div class="aspect-square w-full rounded-2xl bg-paper p-4 flex items-center justify-center">
            <img src="${it.processedImage}" class="max-h-full max-w-full object-contain garment-shadow"/>
          </div>
          <p class="text-sm font-extrabold text-ink">${SLOT_NAMES[it.slot]} · ${getColorNameKo(it.color)}</p>
          <div class="grid grid-cols-2 gap-2.5">
            <button id="btnSwipeDrop" class="py-3 rounded-2xl bg-rose-50 text-rose-600 font-extrabold text-xs">👈 처분/삭제</button>
            <button id="btnSwipeKeep" class="py-3 rounded-2xl bg-ink text-white font-extrabold text-xs">👉 계속 입기</button>
          </div>
          <button id="btnSwipeClose" class="text-[11px] text-stone-400 underline">닫기</button>
        </div>
      `;
      modal.querySelector('#btnSwipeDrop').onclick = async () => {
        await MyFitDB.remove('wardrobe', it.id);
        state.wardrobe = state.wardrobe.filter(x => x.id !== it.id);
        renderCard();
      };
      modal.querySelector('#btnSwipeKeep').onclick = () => { idx++; renderCard(); };
      modal.querySelector('#btnSwipeClose').onclick = () => modal.remove();
    };
    document.body.appendChild(modal);
    renderCard();
  }

  // 기존 함수 후킹 (슬롯 선택 시 컬러 추천 자동 갱신 + 중복 옷 감지)
  function hookExistingFunctions() {
    if (typeof window.selectSlot === 'function') {
      const origSelect = window.selectSlot;
      window.selectSlot = function (slot, sel) {
        origSelect(slot, sel);
        updateColorRecommendationForSlot(slot);
      };
    }
    if (typeof window.saveSlotToWardrobe === 'function') {
      const origSaveW = window.saveSlotToWardrobe;
      window.saveSlotToWardrobe = async function (slot, silent) {
        const g = state.garments[slot];
        if (g && g.extractedColor) {
          const dup = state.wardrobe.find(w => w.slot === slot && w.id !== g.wardrobeId && colorDistance(w.color || '#000000', g.extractedColor) < 36);
          if (dup && typeof showToast === 'function') {
            setTimeout(() => showToast(`💡 알림: 옷장에 비슷한 ${getColorNameKo(g.extractedColor)} ${SLOT_NAMES[slot]}이(가) 이미 있어요!`), 900);
          }
        }
        return origSaveW(slot, silent);
      };
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
      injectV3UI();
      hookExistingFunctions();
      fetchLocalWeatherTip();
      if (typeof state !== 'undefined') updateColorRecommendationForSlot(state.activeSlot);
    }, 300);
  });
})();
