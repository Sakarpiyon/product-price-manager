# Taslak ve karşılaştırma iş akışı

- Dosya analizi boyunca uygulama içi bekleme göstergesi görünür. Yüzdelik ilerleme bilinmiyorsa sahte yüzde gösterilmez.
- Varsayılan çoklu filtre, canlı ürün eşleşmelerini ve seçilen üreticinin dosyada bulunmayan yayınlanmış ürünlerini birlikte gösterir. Eşleşmeler önce sıralanır.
- Dosyada olup canlıda bulunmayan satırlar üçüncü etiketle açılır. Bu satırlar güncellenemez.
- Canlıda dosya karşılığı olmayan ürünler, `product_brand` içindeki üretici adıyla büyük/küçük harf duyarsız birebir marka eşleşmesiyle seçilir. Diğer markalar bu bölüme eklenmez.
- Kaynakta boş veya geçersiz fiyatı olan canlı ürünler de eşleşme grubunda kendi güvenlik uyarılarıyla gösterilir; uygun olmayan satırlar güncellenemez.
- Eski taslaklar korunur. Kaynak dosyayı yeniden yüklemeye gerek yoktur.
- Fiyat girdileri 350 ms duraklamada ve alan terk edildiğinde kaydedilir. Aynı satıra gelen yazmalar sıraya alınır.
- Uygulama içi bağlantıyla ayrılırken bekleyen kayıtlar tamamlanır; hata varsa çıkış durdurulur. Tarayıcı kapatma için keepalive kaydı kullanılır, native beforeunload yoktur. Ağ kesilirse sunucuya ulaşmamış veri için kalıcılık garantisi verilemez.
- Oturum listesinde son kayıt zamanı ve Taslağa Devam Et bağlantısı bulunur. Bir oturum seçilmeden karşılaştırma menüsü açılırsa bu liste gösterilir.
- Fiyat uygulaması taslağı otomatik kapatmaz. Oturumu Tamamla ayrı bir uygulama içi onay gerektirir ve hiçbir fiyatı uygulamaz.
- Tamamlanan oturumda satır verileri arşivlenir. Canlıda dosya karşılığı olmayan satırlar da o andaki listeye kaydedilir. Ürün ön izlemeleri canlı ürün bilgisini göstermeye devam eder.
- Tamamlanan oturumlar hem arayüzde hem taslak/fiyat yazma uç noktalarında salt okunurdur.

## Testler

`php tests/run.php`: çekirdek doğrulama testleri.

`wp eval-file tests/integration-workflow.php`: yerel test kataloğundaki EMAS B1 ürününü salt okunur referans alır; yalnızca eklenti tablolarında geçici oturum oluşturur. Taslak kaydı, yeniden açma, tamamlanma ve salt okunur korumalarını sınar. Fiyat metadatasının tüm katalog özetini önce/sonra karşılaştırır. Test sonunda işlem geri alınır.
