# Eşleştirme yöntemleri ve marka güvenliği

Yeni analizlerin varsayılanı `brand`: önce seçilen üreticinin WooCommerce `product_brand` terimleri bulunur, yalnızca bu terimlere bağlı ürünlerin SKU indeksi oluşturulur. Diğer markalar ve markası boş ürünler bu aramaya girmez. Daha dar bir kapsam genellikle daha hızlıdır; dosya okuma süresi ise değişmez.

`sku` yöntemi tüm katalogda kesin SKU arar. Bulunan ürünler `matched` (yeşil), `different` (sarı), `empty` (kırmızı) marka etiketleriyle gösterilir. Renk yanında metin de vardır. Ürün bulunmayan kaynak satırları gri etiket alır. Marka filtreleri mevcut dosya/canlı ürün filtreleriyle birlikte çalışır.

Marka karşılaştırması tam ad eşitliğidir. Yerelde doğrulanan iki eşdeğer ad da açıkça kayıtlıdır: Schneider Electric ↔ SCHNEIDER, Telemecanique Sensors ↔ TELEMECANİQUE. Kısmi ad araması veya tahmin yoktur. Aynı politika dar arama, eksik canlı ürün listesi ve fiyat uygulama doğrulamasında kullanılır.

Dar aramada hiç ürün bulunmazsa kullanıcıya uygulama içi genişletme onayı sunulur. Kabul edilince aynı dosyanın kayıtlı satırlarıyla yeni bir geniş-kapsam taslağı oluşturulur. Eski taslak korunur, tekrar dosya yüklenmez, fiyat uygulanmaz.

Toplu güvenli seçim yalnızca görünür, uygun ve markası eşleşen satırları seçer. Marka farklı/boş satırlar manuel seçilebilir; son onay bunların sayılarını gösterir ve ayrı kabul kutusu gerektirir. Sunucu seçilmiş satırları, arama kapsamını ve canlı marka durumunu yazmadan önce tekrar kontrol eder. Her riskli satırın kimliği ve marka durumu açık onayla eşleşmezse uygulama engellenir. İnceleme sırasında marka değişmişse eski onay geçerli sayılmaz.

Veritabanı şeması 1.1.0: oturumlara `matching_mode`, satırlara `brand_status` eklendi. Eski oturumlar eski katalog-geneli arama yöntemiyle etiketlenir; kaydedilmiş eşleştirme ve fiyat taslakları yeniden yazılmaz. Yeni marka-kapsamlı sonuç için yeni analiz başlatılmalıdır.

Test: `wp eval-file tests/integration-matching-modes.php`. Geçici eklenti tabloları işlemi geri alınır; kullanıcı ürünlerine başarılı fiyat yazma çağrısı yapılmaz. Tüm katalog fiyat metadatasının önce/sonra özeti karşılaştırılır.
