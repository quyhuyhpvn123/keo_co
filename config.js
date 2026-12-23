// ============================================================================
//  CẤU HÌNH GAME "KÉO CO CHIA PHE LIVE"
//  Sửa file này rồi khởi động lại server (node server.js).
// ============================================================================

export default {
  // --- Máy chủ ----------------------------------------------------------------
  port: Number(process.env.PORT) || 3100,
  // Chỉ mở trên máy này (OBS / TikTok LIVE Studio cùng máy). HOST=0.0.0.0 nếu cần máy khác truy cập.
  host: process.env.HOST || '127.0.0.1',

  // --- Nguồn sự kiện TikTok (dùng 1 trong 2, bật cả 2 thì gói trùng tự bị bỏ) ---
  // A) TikFinity Desktop: Event API WebSocket cục bộ cổng 21213 (khuyên dùng).
  tikfinity: {
    enabled: process.env.TIKFINITY !== '0',
    url: process.env.TIKFINITY_WS_URL || 'ws://127.0.0.1:21213/?service=KEO_CO_LIVE&version=1',
  },
  // B) tiktok-live-connector theo username. Để trống = không tự kết nối khi mở server
  //    (nhập trong bảng ?debug=true, hoặc: node server.js ten_tiktok).
  tiktok: {
    username: process.env.TIKTOK_USERNAME || '',
    apiKey: process.env.EULER_API_KEY || '',      // khóa Euler Stream, không bắt buộc
  },

  // --- Chủ đề đang dùng: noel | tet | traigai | bacnam | bactrung | trungnam ----
  theme: process.env.THEME || 'noel',

  // --- Luật chơi ----------------------------------------------------------------
  game: {
    startPos: 50,            // vị trí nút thắt lúc bắt đầu (% chiều cao màn hình)
    winTop: 15,              // vạch đích Team 1 (trên)
    winBottom: 85,           // vạch đích Team 2 (dưới)
    dangerZone: 12,          // còn cách vạch đích N% thì nhấp nháy đỏ
    // Chênh lệch lực (Team này trừ Team kia) để thắng từ giữa sân.
    // 400: khoảng 80 comment, hoặc 14 quà nhỏ, hoặc 4 quà vừa. Tăng lên nếu phòng đông và ván kết thúc quá nhanh.
    winDiff: 400,
    // Đồng hồ mỗi ván (giây). Hết giờ thì phe nhiều lực hơn thắng. 0 = không giới hạn, chỉ thắng khi chạm vạch đích.
    roundSec: 180,
    extraSec: 15,            // hết giờ mà hai phe bằng lực: thêm hiệp phụ N giây
    maxPerTeam: 25,          // số nhân vật tối đa mỗi phe
    celebrateSec: 5,         // thời gian hiện bảng PHE CHIẾN THẮNG
    commentCooldownMs: 400,  // 1 người comment liên tục: mỗi N ms tính 1 lần
    idleLeaveSec: 600,       // không tương tác N giây thì rời sân
    // Lò xo của sợi dây: tần số càng cao càng nhanh, damping càng thấp càng nảy.
    spring: { hz: 0.55, damping: 0.6, kick: 0.09, kickMax: 6 },
  },

  // --- Lực kéo --------------------------------------------------------------------
  force: { comment: 5, like: 2 },

  // --- Quà tặng ---------------------------------------------------------------------
  gifts: {
    // Phân hạng theo số xu của MỘT món quà. Combo (bấm liên tục) được cộng lực cho từng món.
    small: { maxCoins: 9, force: 30 },       // 1–5 xu (tính cả 6–9 xu)
    medium: { maxCoins: 99, force: 120 },    // 10–50 xu (tính cả 51–99 xu)
    big: { force: 350 },                     // từ 100 xu
    // Combo quà rẻ mà tổng xu lên tới hạng cao hơn thì được diễn hiệu ứng của hạng đó (không cộng thêm lực).
    comboUpgrade: true,

    // Quà riêng của từng phe: ai tặng món này là kéo cho phe đó, kể cả khi chưa chọn phe.
    // Ghi tên quà (không phân biệt hoa/thường, dấu) hoặc mã quà. Server in tên + mã mỗi khi có quà.
    team1: { icon: '🌹', label: 'Rose', names: ['Rose', 'Hoa hồng', 'Heart Me', '5655'] },
    team2: { icon: '🎵', label: 'TikTok', names: ['TikTok', 'GG', 'Ice Cream Cone', '5269'] },

    // Quà không có trong 2 danh sách trên: kéo cho phe người tặng đã chọn.
    // Nếu chưa chọn phe: 'losing' = cứu phe đang yếu, 'random' = ngẫu nhiên.
    noTeam: 'losing',
  },

  // --- Bot mồi ------------------------------------------------------------------------
  bots: {
    enabled: process.env.BOTS !== '0',
    idleSec: 3,              // không có người thật tương tác N giây thì bot vào kéo
    band: [35, 65],          // bot chỉ kéo dây trong khoảng này, nên bot không bao giờ tự kéo qua vạch đích
    perTeam: 8,              // số bot tối đa mỗi phe (người thật vào thì bot nhường chỗ)
    force: [5, 12],          // lực mỗi lần bot kéo
    everyMs: [260, 480],     // khoảng cách giữa 2 lần kéo
    whenReal: 0.2,           // có người thật đang chơi: lực và nhịp của bot còn 20%
    // Phe có cast 'male' / 'female' (chủ đề Trai – Gái) chỉ dùng tên và avatar cùng nhóm.
    names: {
      male: ['Tuấn Kiệt', 'Hoàng Long', 'Đức Huy', 'Quốc Bảo', 'Gia Bảo', 'Anh Tú', 'Văn Toàn', 'Trung Kiên', 'Nhật Nam', 'Hữu Phước',
        'Tiến Đạt', 'Công Thành', 'Cu Tí', 'Mạnh Hùng', 'Đình Phong', 'Duy Khang', 'Út Mập', 'Xuân Bắc 98', 'Thành Vinh', 'Quang Hải 01'],
      female: ['Minh Anh', 'Bảo Ngọc', 'Thu Trang', 'Khánh Linh', 'Ngọc Hân', 'Phương Thảo', 'Hải Yến', 'Mai Chi', 'Thanh Tâm', 'Yến Nhi',
        'Bích Ngọc', 'Lan Hương', 'Bé Na', 'Tú Uyên', 'Thảo Vy', 'Kim Ngân', 'Hà My', 'Linh Đan', 'Sơn Ca', 'Cẩm Tú'],
    },
  },

  // --- Giọng đọc AI ---------------------------------------------------------------------
  tts: {
    enabled: true,
    voice: 'vi-VN-HoaiMyNeural',             // nữ. Giọng nam: vi-VN-NamMinhNeural
    rate: '+10%', pitch: '+0Hz', volume: '+0%',
    // Máy chủ Edge TTS có lúc ngắt giọng Việt. Sau hedgeMs chưa có tiếng thì gọi thêm giọng dự phòng đa ngôn ngữ;
    // hết timeoutMs vẫn không có thì gửi chữ xuống để trình duyệt tự đọc (Web Speech API).
    backup: { 'vi-VN-HoaiMyNeural': 'en-US-EmmaMultilingualNeural', 'vi-VN-NamMinhNeural': 'en-US-BrianMultilingualNeural' },
    hedgeMs: 1200, timeoutMs: 8000,
    // OBS không có sẵn giọng Web Speech. Bật dòng này để dùng Google Translate khi Edge TTS lỗi
    // (câu đọc, gồm tên người xem, sẽ được gửi tới Google).
    googleFallback: false,
    hypeEverySec: [20, 30],                  // không có quà thật trong khoảng này thì đọc câu khuấy động
  },

  // --- Câu thoại. {name} người tặng · {team} phe · {losing}/{leading} phe yếu/mạnh · {n} số cần comment
  voices: {
    medium: 'Cảm ơn {name} đã tung chiêu cuối tiếp sức cho {team}!',
    big: 'Trời ơi! Đại gia {name} vừa ra tay lật kèo cực gắt cho {team}!',
    win: '{team} đã giành chiến thắng thuyết phục! Chuẩn bị bước vào ván mới!',
    winTime: 'Hết giờ! {team} đã giành chiến thắng! Chuẩn bị bước vào ván mới!',
    hurry: 'Chỉ còn ba mươi giây! {losing} đang yếu thế, comment số {n} cứu ngay!',   // đọc khi ván còn 30 giây
    test: 'Xin chào cả nhà! Giọng đọc của game Kéo Co Chia Phe đã sẵn sàng!',
    // Dùng khi có phe đang yếu thế
    hypeLosing: [
      '{losing} đang bị áp đảo rồi, anh em comment số {n} cứu ngay!',
      '{leading} kéo khỏe quá! {losing} đâu hết rồi, comment số {n} đi nào!',
      'Dây đang nghiêng về {leading}! Ai cứu được {losing} đây?',
      'Cố lên {losing}! Một món quà thôi là lật kèo ngay!',
    ],
    // Dùng lúc nào cũng được
    hypeAny: [
      'Chỉ còn một chút nữa thôi, ai sẽ là người lật kèo?',
      'Hai bên đang giằng co cực căng! Comment số một hoặc số hai để vào kéo!',
      'Bạn thuộc {team1} hay {team2}? Vào kéo ngay kẻo lỡ!',
      'Thả tim thật mạnh để tiếp sức cho phe của mình nào cả nhà ơi!',
      'Cả nhà ơi, chọn phe đi! Số một kéo lên, số hai kéo xuống!',
    ],
  },

  // --- Âm thanh ----------------------------------------------------------------------------
  // Có public/assets/audio/bgm_action.mp3 thì phát file đó, không có thì game tự tạo nhạc nhịp nhanh.
  audio: { music: true, musicVolume: 0.32, sfxVolume: 0.7, voiceVolume: 1, duck: 0.3 },

  // --- Chủ đề ------------------------------------------------------------------------------
  // name: tên đầy đủ · short: tên trên bảng tỷ số · say: cách AI đọc · keywords: comment có từ này là vào phe
  // color: màu phe (áo nhân vật tự đổi theo) · cast: mix | male | female
  // bg: ảnh nền public/assets/img/bg_<bg>.jpg · hat: none | santa | nonla · snow: tuyết/hoa rơi
  themes: {
    noel: {
      label: '🎄 Noel', bg: 'noel', hat: 'santa', fall: 'snow', tune: 'noel',
      teams: [
        { name: 'TEAM CÓ NGƯỜI YÊU ❤️', short: 'CÓ NGƯỜI YÊU ❤️', say: 'Team Có Người Yêu', color: '#ff2f5e', cast: 'mix',
          keywords: ['co nguoi yeu', 'co ny', 'co bo', 'co gau', 'team ny'] },
        { name: 'TEAM FA BỀN VỮNG ❄️', short: 'TEAM FA ❄️', say: 'Team FA', color: '#12a8ff', cast: 'mix',
          keywords: ['fa', 'doc than', 'ben vung', 'team fa'] },
      ],
    },
    tet: {
      label: '🧧 Tết', bg: 'tet', hat: 'nonla', fall: 'petal', tune: 'tet',
      teams: [
        { name: 'TEAM BÁNH CHƯNG 🟩', short: 'BÁNH CHƯNG 🟩', say: 'Team Bánh Chưng', color: '#ff3b30', cast: 'mix', keywords: ['banh chung', 'chung'] },
        { name: 'TEAM BÁNH TÉT 🎋', short: 'BÁNH TÉT 🎋', say: 'Team Bánh Tét', color: '#0fb5e8', cast: 'mix', keywords: ['banh tet', 'tet'] },
      ],
    },
    // Phe Con Trai mang màu xanh 🔵, phe Con Gái màu hồng 🔴 cho khớp biểu tượng.
    traigai: {
      label: '⚔️ Trai – Gái', bg: 'stadium', hat: 'none', fall: 'none', tune: 'action',
      teams: [
        { name: 'TEAM CON TRAI 🔵', short: 'CON TRAI 🔵', say: 'Team Con Trai', color: '#1e8bff', cast: 'male', keywords: ['con trai', 'trai', 'nam', 'boy'] },
        { name: 'TEAM CON GÁI 🔴', short: 'CON GÁI 🔴', say: 'Team Con Gái', color: '#ff3d7f', cast: 'female', keywords: ['con gai', 'gai', 'nu', 'girl'] },
      ],
    },
    bacnam: {
      label: '🏯 Bắc – Nam', bg: 'bacnam', hat: 'none', fall: 'none', tune: 'action',
      teams: [
        { name: 'TEAM MIỀN BẮC 🏯', short: 'MIỀN BẮC 🏯', say: 'Team Miền Bắc', color: '#ff3b30', cast: 'mix', keywords: ['mien bac', 'bac', 'ha noi', 'hn'] },
        { name: 'TEAM MIỀN NAM 🌴', short: 'MIỀN NAM 🌴', say: 'Team Miền Nam', color: '#0aa5ff', cast: 'mix', keywords: ['mien nam', 'nam', 'sai gon', 'sg', 'mien tay'] },
      ],
    },
    bactrung: {
      label: '🏯 Bắc – Trung', bg: 'bactrung', hat: 'none', fall: 'none', tune: 'action',
      teams: [
        { name: 'TEAM MIỀN BẮC 🏯', short: 'MIỀN BẮC 🏯', say: 'Team Miền Bắc', color: '#ff3b30', cast: 'mix', keywords: ['mien bac', 'bac', 'ha noi', 'hn'] },
        { name: 'TEAM MIỀN TRUNG 🌊', short: 'MIỀN TRUNG 🌊', say: 'Team Miền Trung', color: '#0aa5ff', cast: 'mix', keywords: ['mien trung', 'trung', 'hue', 'da nang', 'nghe an'] },
      ],
    },
    trungnam: {
      label: '🌊 Trung – Nam', bg: 'trungnam', hat: 'none', fall: 'none', tune: 'action',
      teams: [
        { name: 'TEAM MIỀN TRUNG 🌊', short: 'MIỀN TRUNG 🌊', say: 'Team Miền Trung', color: '#ff3b30', cast: 'mix', keywords: ['mien trung', 'trung', 'hue', 'da nang', 'nghe an'] },
        { name: 'TEAM MIỀN NAM 🌴', short: 'MIỀN NAM 🌴', say: 'Team Miền Nam', color: '#0aa5ff', cast: 'mix', keywords: ['mien nam', 'nam', 'sai gon', 'sg', 'mien tay'] },
      ],
    },
  },
};
