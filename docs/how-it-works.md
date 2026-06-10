# Cách hệ thống hoạt động

Tài liệu này mô tả bằng hình ảnh, không dùng thuật ngữ chuyên ngành và không chèn câu lệnh.

---

## 1. Tổng quan — Ai nói chuyện với ai?

```
┌──────────────────────────────────────────────────────────────┐
│                      Khách hàng (trình duyệt)                 │
└──────────────────────────────────────────────────────────────┘
              │                                  │
              │ xem giá ship                    │ bấm "trả tiền"
              ▼                                  ▼
┌──────────────────────────┐         ┌──────────────────────────┐
│  Sàn bán hàng            │         │  Sàn bán hàng            │
│  (Example Store)         │         │  (Example Store)         │
│                          │         │                          │
│  - Cửa hàng chính        │         │  - Cửa hàng chính        │
│  - Cửa hàng phụ          │         │  - Cửa hàng phụ          │
└──────────────────────────┘         └──────────────────────────┘
              │                                  │
              │ hỏi giá ship                    │ báo "có đơn mới"
              ▼                                  ▼
                          ┌──────────────────┐
                          │  Đường hầm bảo   │
                          │  mật ra internet  │
                          │  (Cloudflare)     │
                          └──────────────────┘
                                       │
                                       ▼
              ┌──────────────────────────────────────────┐
              │  Bộ xử lý trung tâm                     │
              │  (chạy trong một hộp đóng gói riêng)    │
              │                                          │
              │  Có ba việc chính:                       │
              │  • Lắng nghe tin báo                     │
              │  • Nhờ hãng ship tạo tem                 │
              │  • Báo lại cho sàn bán hàng              │
              └──────────────────────────────────────────┘
                    │                          │
                    │ xin tạo tem             │ lưu tem PDF
                    ▼                          ▼
            ┌──────────────────┐      ┌──────────────────┐
            │  Hãng vận chuyển  │      │  Thư mục trên    │
            │  (UPS)            │      │  máy tính        │
            │                  │      │  (./labels/)     │
            │  - Trả về tem    │      │                  │
            │  - Kèm mã tra    │      │  - Mỗi đơn = 1   │
            │    cứu           │      │    file tem       │
            └──────────────────┘      └──────────────────┘
```

---

## 2. Câu chuyện A — Khách trả tiền xong, hệ thống tự tạo tem gửi hàng

```
   Khách         Sàn bán hàng       Bộ xử lý          Hãng ship       Thư mục
    │                │                 │                  │              │
    │  ① Bấm         │                 │                  │              │
    │  "Thanh toán"  │                 │                  │              │
    ├───────────────▶│                 │                  │              │
    │                │                 │                  │              │
    │                │  ② Gửi tin báo  │                  │              │
    │                │  "Đơn #1001     │                  │              │
    │                │   vừa thanh     │                  │              │
    │                │   toán"         │                  │              │
    │                ├────────────────▶│                  │              │
    │                │                 │                  │              │
    │                │                 │  ③ Kiểm tra chữ  │              │
    │                │                 │  ký trên tin báo  │              │
    │                │                 │  (đúng mật khẩu │              │
    │                │                 │   chung thì mở)  │              │
    │                │                 │                  │              │
    │                │                 │  ④ Xin chìa khóa │              │
    │                │                 │  tạm thời        │              │
    │                │                 ├─────────────────▶│              │
    │                │                 │                  │              │
    │                │                 │  ⑤ Nhận chìa     │              │
    │                │                 │  khóa (dùng được  │              │
    │                │                 │  vài tiếng)       │              │
    │                │                 │◀─────────────────┤              │
    │                │                 │                  │              │
    │                │                 │  ⑥ Gửi thông tin  │              │
    │                │                 │  đơn hàng + yêu   │              │
    │                │                 │  cầu "tạo tem"    │              │
    │                │                 │  (kèm chìa khóa)  │              │
    │                │                 ├─────────────────▶│              │
    │                │                 │                  │              │
    │                │                 │  ⑦ Nhận về:      │              │
    │                │                 │  • File tem PDF  │              │
    │                │                 │  • Mã theo dõi    │              │
    │                │                 │◀─────────────────┤              │
    │                │                 │                  │              │
    │                │                 │  ⑧ Lưu tem vào   │              │
    │                │                 │  thư mục          │              │
    │                │                 ├────────────────────────────────▶│
    │                │                 │                  │              │
    │                │                 │  ⑨ Báo cho sàn   │              │
    │                │                 │  "Đã tạo tem,    │              │
    │                │                 │  mã: 1Z…XYZ"     │              │
    │                │◀────────────────┤                  │              │
    │                │                 │                  │              │
    │  ⑩ Nhận email  │                 │                  │              │
    │  "Đơn hàng    │                 │                  │              │
    │  đang được    │                 │                  │              │
    │  giao, mã …" │                 │                  │              │
    │◀───────────────┤                 │                  │              │
    │                │                 │                  │              │
    ▼                ▼                 ▼                  ▼              ▼
```

**Chú thích nhanh:**

- Bước ② đến ③: tin báo có chữ ký bảo mật, nếu sai chữ ký thì bộ xử lý từ chối.
- Bước ④ → ⑤: lấy "chìa khóa tạm" một lần, dùng lại cho mọi đơn trong vài tiếng tiếp theo (không phải xin lại từng đơn).
- Bước ⑦ → ⑧: tem PDF được lưu ngay vào máy, nhân viên có thể mở in ra dán lên kiện hàng.
- Bước ⑨: thông tin mã theo dõi được đẩy ngược lên sàn bán hàng để khách tra cứu.

---

## 3. Câu chuyện B — Khách xem giá ship khi thanh toán

```
   Khách         Sàn bán hàng       Bộ xử lý
    │                │                 │
    │  ① Đang ở     │                 │
    │  trang thanh   │                 │
    │  toán, muốn   │                 │
    │  xem giá ship │                 │
    ├───────────────▶│                 │
    │                │                 │
    │                │  ② Hỏi bộ xử   │
    │                │  lý: "Tính giúp │
    │                │  giá ship cho:  │
    │                │  - Đi: Mỹ       │
    │                │  - Nặng: 2,5kg  │
    │                │  - 3 món"       │
    │                ├────────────────▶│
    │                │                 │
    │                │                 │  ③ Tra bảng nội bộ
    │                │                 │  ┌──────────────────┐
    │                │                 │  │ Trong nước:      │
    │                │                 │  │  • Thường: 35k+  │
    │                │                 │  │  • Nhanh:  75k+  │
    │                │                 │  ├──────────────────┤
    │                │                 │  │ Quốc tế:         │
    │                │                 │  │  • Thường: 600k+ │
    │                │                 │  │  • Hỏa tốc: 1,1tr│
    │                │                 │  └──────────────────┘
    │                │                 │
    │                │  ④ Trả về 2 lựa │
    │                │  chọn (kèm giá  │
    │                │  và thời gian)  │
    │                │◀────────────────┤
    │                │                 │
    │  ⑤ Thấy 2 lựa │
    │  chọn hiện ra  │
    │◀───────────────┤                 │
    │                │                 │
    ▼                ▼                 ▼
```

**Chú thích nhanh:**

- Bảng giá nội bộ giúp hệ thống **luôn có giá để trả về**, kể cả khi hãng ship đang lỗi hay chậm.
- Giá dựa theo cân nặng tổng cộng + nơi đến (trong nước hay quốc tế).
- Bộ xử lý **không gọi sang hãng ship thật** ở bước này — chỉ tự tính.

---

## 4. Câu chuyện C — Cài đặt lần đầu (một lần duy nhất)

```
  Người            Bộ xử lý          Sàn bán hàng      Đường hầm
  quản lý          (trong hộp)                          (Cloudflare)
   │                  │                   │                 │
   │  ① Bật hệ       │                   │                 │
   │  thống           │                   │                 │
   ├─────────────────▶│                   │                 │
   │                  │                   │                 │
   │                  │  ② "Tôi muốn     │                 │
   │                  │  đăng ký một     │                 │
   │                  │  đường dây liên  │                 │
   │                  │  lạc: mỗi khi    │                 │
   │                  │  có đơn thanh    │                 │
   │                  │  toán, hãy gọi   │                 │
   │                  │  cho tôi qua     │                 │
   │                  │  đường hầm"      │                 │
   │                  ├──────────────────▶│                 │
   │                  │                   │                 │
   │                  │  ③ "OK. Mỗi khi │
   │                  │  có đơn tôi sẽ │
   │                  │  gọi. Đây là mật│
   │                  │  khẩu chung để  │
   │                  │  nhận diện —     │
   │                  │  nhớ cập nhật    │
   │                  │  vào máy mình"   │
   │                  │◀──────────────────┤                 │
   │                  │                   │                 │
   │  ④ Cập nhật mật │                   │                 │
   │  khẩu chung vào │                   │                 │
   │  bộ xử lý       │                   │                 │
   ├─────────────────▶│                   │                 │
   │                  │                   │                 │
   │                  │  ⑤ "Giờ đăng ký  │                 │
   │                  │  dịch vụ tính    │                 │
   │                  │  giá ship: mỗi   │                 │
   │                  │  khi khách sắp   │                 │
   │                  │  thanh toán, hãy │                 │
   │                  │  gọi cho tôi để  │                 │
   │                  │  hỏi giá"        │                 │
   │                  ├──────────────────▶│                 │
   │                  │                   │                 │
   │                  │  ⑥ "Đã bật. Cứ  │
   │                  │  hỏi giá khi cần"│
   │                  │◀──────────────────┤                 │
   │                  │                   │                 │
   │                  │  ⑦ Nối với đường  │                 │
   │                  │  hầm bảo mật     │                 │
   │                  ├─────────────────────────────────────▶│
   │                  │                   │                 │
   │                  │  ⑧ Sẵn sàng      │                 │
   │                  │  nhận đơn +      │                 │
   │                  │  sẵn sàng tính   │                 │
   │                  │  giá ship!       │                 │
   │                  │                   │                 │
   ▼                  ▼                   ▼                 ▼
```

**Chú thích nhanh:**

- Hai bước đăng ký (② và ⑤) chỉ chạy **một lần duy nhất** lúc cài đặt. Sau đó mọi thứ tự động.
- Mật khẩu chung ở bước ④ rất quan trọng — đổi máy là phải cập nhật lại.
- Hệ thống hỗ trợ **nhiều cửa hàng cùng lúc** (cửa hàng chính + cửa hàng phụ) — mỗi cửa hàng có một mật khẩu chung riêng.

---

## 5. Đường đi của một tem gửi hàng

```
┌───────────────────────────────────────────────────────────────┐
│   Thư mục:  C:\...\shopify-ups\labels\                        │
│                                                               │
│   ┌──────────────┐   ┌──────────────┐   ┌──────────────┐    │
│   │ #1001_       │   │ #1002_       │   │ #1003_       │    │
│   │ label.pdf    │   │ label.pdf    │   │ label.pdf    │    │
│   │              │   │              │   │              │    │
│   │ ┌──────────┐ │   │ ┌──────────┐ │   │ ┌──────────┐ │    │
│   │ │  UPS     │ │   │ │  UPS     │ │   │ │  UPS     │ │    │
│   │ │          │ │   │ │          │ │   │ │          │ │    │
│   │ │ 1Z...XYZ │ │   │ │ 1Z...ABC │ │   │ │ 1Z...DEF │ │    │
│   │ │          │ │   │ │          │ │   │ │          │ │    │
│   │ │  ☐ ☐ ☐   │ │   │ │  ☐ ☐ ☐   │ │   │ │  ☐ ☐ ☐   │ │    │
│   │ │          │ │   │ │          │ │   │ │          │ │    │
│   │ │ Đến: Anna│ │   │ │ Đến: Tom │ │   │ │ Đến: Mai │ │    │
│   │ └──────────┘ │   │ └──────────┘ │   │ └──────────┘ │    │
│   └──────────────┘   └──────────────┘   └──────────────┘    │
│                                                               │
│   Mỗi đơn hàng = 1 file PDF                                  │
│   Nhân viên kho: mở file → in → dán lên kiện hàng            │
│                                                               │
│   Thư mục này tồn tại cả trong hộp chạy phần mềm            │
│   VÀ trên máy tính thật (cùng một chỗ, không bị mất)         │
└───────────────────────────────────────────────────────────────┘
```

---

## 6. Một số tình huống hay gặp

### Tem tạo xong nhưng sàn bán hàng không nhận được mã theo dõi

```
   Bộ xử lý           Sàn bán hàng
      │                    │
      │  Tem PDF ổn ──→  (lưu thành công vào thư mục)
      │                    │
      │  Đẩy mã theo dõi  │
      ├───────────────────▶│
      │                    │
      │              ✗ Không nhận được
      │                    │
      ▼
   Lỗi ghi vào nhật ký,
   tem vẫn còn trong thư mục,
   nhân viên xử lý thủ công phần còn lại
```

### Hãng ship chậm / không phản hồi

```
   Bộ xử lý            Hãng ship
      │                    │
      │  Xin tạo tem       │
      ├───────────────────▶│
      │                    │
      │              (quá thời gian, không trả lời)
      │                    │
      │  Ghi nhận lỗi,    │
      │  không có tem,    │
      │  đơn bị treo      │
      ▼
```

### Cửa hàng phụ chưa có mật khẩu chung

```
   Sàn bán hàng phụ    Bộ xử lý
        │                  │
        │  Gửi tin báo     │
        ├─────────────────▶│
        │                  │
        │           Không có mật khẩu
        │           → bỏ qua, không xử lý
        ▼
```

---

## 7. Tóm tắt một dòng

> Khi khách trả tiền, hệ thống **tự động** xin hãng vận chuyển tạo tem, lưu tem vào máy, và báo mã theo dõi lại cho sàn bán hàng — không cần nhân viên làm gì cả.
