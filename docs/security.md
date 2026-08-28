# Güvenlik

- Tüm yönetim sayfaları ve REST işlemleri WooCommerce yönetim yetkisi gerektirir.
- REST istekleri WordPress REST nonce ile CSRF'ye karşı korunur.
- Dosya uzantısı, boyutu, profil uyumu, satır sayısı, SHA-256 biçimi, SKU, fiyat ve para birimi hem istemci hem sunucuda doğrulanır.
- Eşleşme yalnızca kırpılmış, birebir SKU üzerinden yapılır. Bulanık eşleşme yoktur.
- Kaynakta yinelenen veya boş SKU, geçersiz fiyat, bilinmeyen para birimi ve desteklenmeyen ürün türü güncellemeye uygun değildir.
- Döviz kuru harici servisten alınmaz. Eksik EUR/USD kuru ilgili satırı bloke eder.
- Taslak kaydı, seçim ve hücre düzenleme WooCommerce fiyatlarını değiştirmez.
- Fiyat yazma yalnızca uygulama içi onaydan sonra, WooCommerce ürün nesnesinin setter ve `save()` metotlarıyla yapılır.
- Ürün adı, açıklaması, stok, görsel, kategori ve yayın durumu üzerinde yazma işlemi yoktur.
- Özgün dosya harici servise gönderilmez ve kalıcı tutulmaz.

