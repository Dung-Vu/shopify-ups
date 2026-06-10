# Hướng dẫn vận hành
## Hệ thống tự động tạo tem vận chuyển Shopify ↔ UPS

---

## Mục lục

1. [Hệ thống này làm gì?](#1-hệ-thống-này-làm-gì)
2. [Khi khách trả tiền, chuyện gì xảy ra?](#2-khi-khách-trả-tiền-chuyện-gì-xảy-ra)
3. [Khi khách xem giá ship ở trang thanh toán](#3-khi-khách-xem-giá-ship-ở-trang-thanh-toán)
4. [Cài đặt lần đầu](#4-cài-đặt-lần-đầu)
5. [Hỗ trợ nhiều cửa hàng cùng lúc](#5-hỗ-trợ-nhiều-cửa-hàng-cùng-lúc)
6. [Một số tình huống hay gặp](#6-một-số-tình-huống-hay-gặp)
7. [Quản lý vận hành cần làm gì?](#7-quản-lý-vận-hành-cần-làm-gì)

---

## 1. Hệ thống này làm gì?

Khi khách trả tiền xong một đơn hàng trên Shopify, hệ thống sẽ **tự động** làm ba việc:

1. Xin hãng vận chuyển (UPS) tạo cho một cái tem dán lên kiện hàng (file PDF).
2. Lưu tem đó vào một thư mục trên máy tính để nhân viên kho in ra dán lên hàng.
3. Gửi mã theo dõi ngược lên Shopify để khách vào xem được đơn hàng đang đi đến đâu.

Ngoài ra, khi khách đang ở trang thanh toán muốn xem giá ship, hệ thống cũng **tự tính giá và trả về** ngay (không phải lo UPS chậm hay lỗi).

---

## 2. Khi khách trả tiền, chuyện gì xảy ra?

Đây là quy trình chính của hệ thống, diễn ra tự động không cần nhân viên làm gì:

**Bước 1.** Khách bấm thanh toán trên Shopify. Đơn được ghi nhận là "đã trả tiền".

**Bước 2.** Shopify tự động gửi một "tin báo" có chữ ký bảo mật đến hệ thống, kèm thông tin đơn hàng (tên, địa chỉ, cân nặng, dịch vụ ship khách chọn…).

**Bước 3.** Hệ thống kiểm tra chữ ký. Nếu đúng thì mở tin báo, nếu sai thì bỏ qua. Đây là lớp bảo mật để chỉ có Shopify thật gửi tin mới được xử lý.

**Bước 4.** Hệ thống báo lại với Shopify ngay "tôi đã nhận" (để Shopify không gửi lại nhiều lần). Phần xử lý chính chạy phía sau, không làm chậm.

**Bước 5.** Hệ thống xin hãng UPS một "chìa khóa tạm" để gọi được dịch vụ của họ. Chìa khóa này dùng được vài tiếng nên hệ thống giữ lại để dùng tiếp cho các đơn sau, không phải xin lại từng đơn.

**Bước 6.** Hệ thống gửi thông tin đơn hàng sang UPS, yêu cầu "tạo cho tôi một tem vận chuyển". Kèm theo chỉ dẫn loại dịch vụ (Standard, Express, Saver…) dựa theo dịch vụ ship mà khách đã chọn.

**Bước 7.** UPS trả về hai thứ: một file PDF là cái tem sẽ dán lên kiện hàng, và một mã theo dõi (dạng `1Z…`).

**Bước 8.** Hệ thống lưu file PDF vào thư mục **labels** trên máy tính. Tên file là mã đơn hàng, ví dụ `#1001_label.pdf`. Nhân viên kho mở thư mục này, in file ra, dán lên kiện hàng rồi gửi.

**Bước 9.** Hệ thống quay lại Shopify, gắn mã theo dõi và link tra cứu vào đơn hàng, đánh dấu đơn đã được xử lý và bật thông báo cho khách.

**Bước 10.** Khách nhận được email "đơn hàng đang được vận chuyển" kèm mã để tra cứu trên website UPS.

> **Mẹo vận hành:** Quy trình trên thường chạy hết trong khoảng 2-3 giây. Nếu Shopify gửi lại tin báo (do mạng chậm), hệ thống vẫn xử lý an toàn vì đã trả lời ngay từ bước 4.

---

## 3. Khi khách xem giá ship ở trang thanh toán

Khi khách sắp thanh toán, Shopify hỏi hệ thống: "Tính giúp tôi phí ship cho đơn này đi, đi đến [địa chỉ], nặng [X] kg".

Hệ thống **không gọi sang UPS thật** mà tự tính dựa trên bảng giá nội bộ:

- **Trong nước (Việt Nam):** 2 lựa chọn, thường và nhanh.
- **Quốc tế:** 2 lựa chọn, tiêu chuẩn và hỏa tốc.
- **Giá cộng thêm theo cân nặng tổng.**

Trả về Shopify 2 lựa chọn kèm giá và mô tả thời gian giao. Khách thấy ngay để chọn.

> **Vì sao không gọi UPS thật?** Vì UPS có lúc chậm hoặc lỗi. Nếu trông cậy vào UPS, trang thanh toán sẽ bị treo. Dùng bảng giá nội bộ thì lúc nào cũng có giá trả về, khách không phải chờ.

---

## 4. Cài đặt lần đầu

Có hai việc phải đăng ký một lần với Shopify:

### Việc 1 — Đăng ký nhận tin báo đơn hàng

Đăng ký để Shopify gửi tin báo về khi có đơn paid. Sau khi đăng ký, Shopify cấp cho một "mật khẩu chung" dùng để xác minh các tin báo sau này. Mật khẩu này phải cập nhật vào file cấu hình và khởi động lại hệ thống.

### Việc 2 — Đăng ký dịch vụ tính giá ship

Đăng ký để Shopify hỏi giá ship khi khách thanh toán. Sau bước này, mỗi lần khách vào trang thanh toán, Shopify tự gọi hệ thống xin giá.

Cả hai việc này chạy bằng một câu lệnh, **chỉ làm một lần lúc cài đặt**. Sau đó mọi thứ tự động.

---

## 5. Hỗ trợ nhiều cửa hàng cùng lúc

Hệ thống phục vụ được **2 cửa hàng Shopify** song song. Mỗi cửa hàng có:

- Mã truy cập riêng.
- Mật khẩu chung riêng.

Khi Shopify gửi tin báo, nó kèm theo tên miền cửa hàng gửi. Hệ thống nhìn tên miền đó và biết dùng mật khẩu nào để xác minh, dùng mã truy cập nào để ghi ngược lại. Cửa hàng chính là mặc định, cửa hàng phụ phải khai báo đầy đủ thì mới hoạt động.

---

## 6. Một số tình huống hay gặp

### Tem tạo xong nhưng Shopify không nhận được mã theo dõi

Tem PDF vẫn nằm trong thư mục, nhân viên có thể in ra xử lý thủ công. Phần mã theo dõi không đẩy lên được thì đơn bị treo, cần xem lại kết nối hoặc mã truy cập Shopify.

### Hãng UPS chậm hoặc không phản hồi

Hệ thống ghi nhận lỗi, không có tem, đơn bị treo. Cần thử lại sau.

### Cửa hàng phụ chưa cấu hình mật khẩu chung

Tin báo từ cửa hàng phụ bị bỏ qua vì không xác minh được.

### Cân nặng đơn bằng 0

Hệ thống tự động lấy 1kg mặc định để không bị UPS từ chối. Tốt nhất nên cài trên Shopify để luôn có cân nặng thật.

### Khách không nhập số điện thoại

Hệ thống tự điền số mặc định để không bị lỗi, nhưng nên nhắc khách nhập số thật vì hãng ship cần để liên lạc giao hàng.

---

## 7. Quản lý vận hành cần làm gì?

### Hàng ngày

- Mở thư mục **labels** trên máy tính.
- In các file PDF ra.
- Dán lên kiện hàng tương ứng trong đơn hàng.
- Gửi hàng bình thường.

### Khi cần kiểm tra

- Xem trạng thái hai chương trình đang chạy (Node app và Cloudflare tunnel) đều xanh.
- Xem nhật ký để biết đơn nào xử lý lỗi.

### Khi cần dừng hoặc khởi động lại

Một lệnh duy nhất qua Docker. Hệ thống sẽ tự chạy lại khi máy tính bật.

---

> **Tóm lại một câu:** Khách trả tiền xong là hệ thống tự làm hết: xin hãng ship tạo tem, lưu tem vào máy để in, gửi mã theo dõi cho khách — nhân viên kho chỉ việc mở thư mục in tem ra dán lên hàng rồi gửi.

---

*Tài liệu này dành cho vận hành — không yêu cầu kiến thức kỹ thuật.*
*Hệ thống Shopify ↔ UPS Integration · Phiên bản 1.0*
