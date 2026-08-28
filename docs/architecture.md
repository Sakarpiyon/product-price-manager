# Mimari

Product Price Manager, üretim ortamında yalnızca WordPress, WooCommerce, PHP ve yönetici tarayıcısıyla çalışır.

Akış:

1. Tarayıcı, yerel olarak paketlenmiş SheetJS ile XLSX/XLS/CSV içeriğini yapılandırılmış satırlara dönüştürür.
2. Seçilen kaynak profili başlığı ve sütunları belirler. Profiller merkezi kayıt defterinde birbirinden bağımsızdır.
3. Yapılandırılmış satırlar nonce korumalı aynı-site REST uç noktasına gönderilir.
4. Sunucu tüm değerleri yeniden doğrular; ürünleri WooCommerce SKU API ile kesin eşleştirir ve eklenti tablolarında taslak oluşturur.
5. Hücre değişiklikleri fiyat yazmadan taslağa kaydedilir.
6. Yalnızca uygulama içi onay penceresi sonrası seçili ve uygun satırlar WooCommerce CRUD ile güncellenir.
7. Her deneme parti ve ürün düzeyinde eklemeli denetim kaydı üretir.

Özgün yükleme dosyası kalıcı olarak saklanmaz. Dosya adı, SHA-256 özeti, profil ve varsa liste tarihi kaydedilir.

## Genişletme noktaları

- Yeni üretici düzenleri `SourceProfiles/Registry.php` içindeki bağımsız profil tanımlarıyla eklenir.
- Metin-PDF koordinat ayrıştırması tarayıcı ayrıştırıcı katmanına eklenecektir.
- OCR, aynı yapılandırılmış satır sözleşmesini üretir; eşleştirme ve güncelleme katmanlarını değiştirmez.

