# Kéo Co Chia Phe Live

Game kéo co hai phe cho TikTok LIVE, màn hình dọc 1080 × 1920, chạy trong OBS Studio hoặc TikTok LIVE Studio. Người xem comment để vào phe, thả tim và tặng quà để kéo. Không cần webcam hay micro.

## Chạy thử trong 1 phút

Cần Node.js 18 trở lên. Bấm đúp `start.bat`, hoặc:

```
npm install
npm start
```

| Trang | Địa chỉ |
|---|---|
| Bảng điều khiển và test | http://localhost:3100/?debug=true |
| Nguồn cho OBS | http://localhost:3100/ |
| Nguồn cho TikTok LIVE Studio | http://127.0.0.1:3100/#tiktok.studio |

Bảng điều khiển có nút giả lập comment, thả tim, quà nhỏ / vừa / lớn cho từng phe, đặt thời gian ván, tua tới 10 giây cuối, bật tắt bot mồi, nhạc, giọng AI, đổi chủ đề và test giọng. Mọi thao tác hiện trên tất cả màn hình đang mở. Phím **D** thu gọn bảng.

Khi OBS hoặc LIVE Studio đang mở game, tab điều khiển tự tắt tiếng để bạn không nghe hai lần.

## Kết nối TikTok LIVE

Dùng một trong hai cách. Bật cả hai cũng được, sự kiện trùng tự bị bỏ.

**TikFinity Desktop (nên dùng).** Mở TikFinity và kết nối tài khoản của bạn. Game tự nối vào Event API ở `ws://127.0.0.1:21213` và tự nối lại khi mất. Có thể chạy cùng lúc với game Nhà Thờ Noel vì hai game dùng cổng khác nhau (3100 và 3000).

**Theo username.** Nhập username trong bảng điều khiển, hoặc chạy `node server.js ten_tiktok`. Chưa LIVE thì game thử lại mỗi 15 giây.

## Thêm vào OBS

1. Settings → Video: Base và Output đều **1080x1920**, FPS **60**.
2. Sources → Browser: URL `http://localhost:3100/`, Width **1080**, Height **1920**, FPS **60**.
3. Bật **Control audio via OBS** để tiếng game đi vào OBS.

## Luật chơi

| Hành động | Lực | Hiệu ứng |
|---|---|---|
| Comment `1` / `2` hoặc tên phe | +5 | Avatar bay vào đội hình |
| Thả tim (đã chọn phe) | +2 mỗi đợt | Nhân vật gồng lên |
| Quà nhỏ, 1–9 xu | +30 mỗi món | Rung nhẹ, tia lửa dọc dây |
| Quà vừa, 10–99 xu | +120 mỗi món | Thẻ Chiêu Cuối 3 giây, sét, AI cảm ơn |
| Quà lớn, từ 100 xu | +350 mỗi món | Lật Kèo Thần Thánh, lóe sáng, AI đọc chen ngang |

Có hai cách thắng ván:

1. **Kéo tới ĐÍCH:** hơn phe kia **400 lực** thì nút thắt chạm vạch đích, thắng ngay. Đổi số này ở `game.winDiff`: phòng đông mà ván kết thúc quá nhanh thì tăng lên.
2. **Hết giờ:** mỗi ván **3 phút**, đồng hồ nằm giữa bảng tỷ số. Hết giờ thì phe đang dẫn (có 👑) thắng. Bằng lực thì kéo thêm 15 giây. Đổi ở `game.roundSec`, đặt `0` để bỏ giới hạn giờ.

Còn 30 giây, AI kêu gọi phe đang yếu. 10 giây cuối có đếm ngược lớn trên màn hình. Không có màn hình nào mở thì đồng hồ đứng.

- Quà riêng của phe (mặc định Rose cho Team trên, TikTok cho Team dưới) luôn kéo cho phe đó. Quà khác kéo cho phe người tặng đã chọn. Người chưa chọn phe thì kéo cho phe đang yếu.
- Combo tính lực cho từng món. Combo quà rẻ mà tổng xu lên hạng vừa hoặc lớn thì được diễn hiệu ứng hạng đó một lần.
- Quà và tim gửi lúc đang hiện bảng chiến thắng được để dành cho ván sau.
- Cả hai phe cùng nắm một sợi dây ở giữa, đứng so le trái phải. Đông người thì đứng sát và nhỏ lại, ảnh và tên nằm ở góc trên phía ngoài đầu mỗi người.
- Mỗi phe hiện tối đa 25 nhân vật. Người mới thay bot trước, rồi tới người im lặng lâu nhất.

## Bot mồi

Không có người thật tương tác trong 3 giây thì bot vào kéo cả hai phe, giữ dây quanh 35–65%. Bot không bao giờ tự kéo qua vạch đích, nên phòng vắng thì ván kết thúc khi hết giờ. Khi có người thật chơi, lực và nhịp của bot còn 20%; 20 giây cuối, bot ngả theo phe được người thật kéo nhiều hơn, để người thật quyết định thắng thua. Mỗi 20–30 giây không có quà thật, AI đọc một câu khuấy động.

Bot trông giống người xem thật. TikTok có quy định về tương tác giả, nên bạn cân nhắc khi dùng. Tắt trong bảng điều khiển hoặc đặt `bots.enabled: false`.

## Giọng đọc AI

- Giọng chính là Hoài My hoặc Nam Minh của Microsoft Edge TTS, miễn phí, không cần khóa. Câu đọc, gồm tên người tặng, được gửi tới Microsoft để tạo tiếng.
- Máy chủ của Microsoft có lúc ngắt giọng Việt. Khi đó game tự dùng giọng đa ngôn ngữ (Emma hoặc Brian): đọc đúng chữ, hơi lơ lớ, và chậm khoảng 4–6 giây.
- Câu cố định được tạo sẵn và lưu trong `data/tts`, nên lần sau phát ngay.
- Cả hai đều lỗi thì trình duyệt tự đọc bằng Web Speech API. OBS thường không có giọng này, nên nếu cần chắc chắn có tiếng thì đặt `tts.googleFallback: true` (câu đọc sẽ gửi tới Google).
- Mỗi lúc chỉ một câu được đọc, chờ tối đa 5 câu. Quà lớn ngắt câu đang đọc.

## Tùy chỉnh trong `config.js`

| Muốn đổi | Mục |
|---|---|
| Chủ đề khi mở game: `noel`, `tet`, `traigai`, `bacnam`, `bactrung`, `trungnam` | `theme` |
| Tên phe, màu, từ khóa comment, ảnh nền, mũ | `themes` |
| Quà riêng của từng phe | `gifts.team1`, `gifts.team2` |
| Thời gian mỗi ván, lực để thắng | `game.roundSec`, `game.winDiff` |
| Lực của comment, tim, quà | `force`, `gifts` |
| Câu thoại AI | `voices` |
| Bot, tên bot | `bots` |

Mỗi khi có quà, cửa sổ server in tên và mã quà để bạn chép vào `gifts`. Sửa xong thì khởi động lại server.

Nhạc nền: bỏ `bgm_action.mp3` vào `public/assets/audio/`. Không có file thì game tự tạo nhạc theo chủ đề.

## Cấu trúc

```
server.js            Express, WebSocket, vòng lặp game
config.js            Toàn bộ cấu hình
ttsService.js        Giọng đọc AI
lib/game.js          Luật chơi, vật lý dây, quà, tỷ số
lib/bots.js          Bot mồi, câu khuấy động
lib/lines.js         Ghép câu thoại
lib/tikfinity-bridge.js, tiktok-connector.js, normalize.js   Kết nối TikTok (từ church_xmus)
public/game.js       Màn hình game (Canvas)
public/formation.js  Cách xếp hàng của mọi người trên sợi dây
public/audio.js, voice-queue.js   Nhạc, hiệu ứng, hàng đợi giọng nói
public/debug.js      Bảng điều khiển
public/assets/img/   Nhân vật, nền, avatar, mũ
tools/build_sprites.py   Đóng gói lại ảnh khi thay nhân vật
test/                Kiểm thử: npm test
```

## Gặp sự cố

- **Không có tiếng trong tab trình duyệt:** bấm vào trang một lần, trình duyệt chặn tiếng cho tới khi có cú bấm.
- **Không có tiếng trong OBS:** bật *Control audio via OBS* rồi xem mixer.
- **TikFinity báo chưa kết nối:** mở TikFinity Desktop, rồi bấm *↻ TikFinity* trong bảng điều khiển.
- **Cổng 3100 đang được dùng:** đóng cửa sổ server cũ, hoặc đặt biến môi trường `PORT`.
