# Mimari

## Ayrıştırıcı modülleri

Her fiyat listesi düzeni, marka ve dosya türü birlikte ele alınarak bağımsız bir kaynak profili/modülü olarak uygulanır. Aynı markanın Excel ve PDF listeleri iki ayrı profildir. Ortak okuyucular yalnızca Excel hücrelerini, PDF metin koordinatlarını veya OCR kelimelerini çıkarır ve kayıtlı modüle yönlendirir.

- `includes/SourceProfiles/Manufacturers/`: Her Excel/PDF/OCR formatının bağımsız sunucu tarafı profil tanımı.
- `assets/dist/parsers/pdf/`: Metin tabanlı PDF'ler için format başına bağımsız ayrıştırıcı.
- `assets/dist/parsers/ocr/`: Görüntü PDF'leri için marka/format başına bağımsız OCR ayrıştırıcısı.
- `Registry.php`: Yalnızca profil modüllerini kaydeder; sütun, SKU veya marka ayrıştırma kuralı içermez.
- `pdf-parser.js` ve `ocr-parser.js`: Yalnızca ortak okuma, yardımcı işlevler ve modül yönlendirmesi içerir.

Yeni bir fiyat listesi desteği mevcut modüller değiştirilmeden yeni profil ve ayrıştırıcı dosyası eklenerek, ardından o formata özel test yazılarak geliştirilir. Paylaşılan altyapıya marka adıyla çalışan `if/else` veya `switch` eklenmez.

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
