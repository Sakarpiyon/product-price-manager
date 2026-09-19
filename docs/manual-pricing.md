# Manuel Fiyat Güncelleme

Fiyat Yöneticisi → Manuel Fiyat Güncelleme, seçilen markanın ürünlerini 50 satırlık sayfalarda gösterir. SKU ve ad araması marka içinde çalışır. Fiyat durum filtresi mevcut sayfadaki ürünleri süzer. Değişiklikler sayfa geçişlerinde bellekte korunur; marka değiştirirken ve sayfadan çıkarken uyarı verilir.

Boş yeni fiyat mevcut tutarı korur. İndirimli fiyat 0 veya “İndirimi kaldır” seçimi indirimi kaldırır. Normal ve indirimli fiyatlara ayrı ayrı veya birlikte yüzde uygulanabilir. Her hesaplama mevcut site fiyatından başlar; yinelenen tıklamalar bileşik artış oluşturmaz. İndirimli fiyatı olmayan ürünlerde toplu yüzde indirim oluşturmaz.

Yuvarlama: yok (6 ondalığa kadar), en yakın 1 TL (yarım yukarı), kuruş varsa üst tam liraya (125→125, 125.01→126), en yakın 10 TL (125→130). Hesaplanan sonuçlar önce düzenleme alanlarında görünür. Onayda yalnızca seçili ve değişmiş ürünler 20'lik gruplarla uygulanır. İlerleme, sunucunun tamamladığı ürün sayısını gösterir. Hata halinde kalan değişiklikler korunur.

Sunucu marka, ürün kimliği, yetki, fiyat değerleri ve liste yüklenirken alınmış fiyatları tekrar doğrular. Normalden büyük/eşit pozitif indirimli fiyat engellenir. Basit ürünler desteklenir; varyasyonlu ürünler ve zamanlanmış indirimler ürün sayfasından düzenlenir. SKU'suz ürünler de ürün kimliğiyle güncellenebilir. Her grup tamamlanmış manuel oturum ve mevcut denetim geçmişine kaydedilir. Kaydetme işlemi WooCommerce CRUD kullanır.

Testler: `node tests/manual-math.cjs`, `php tests/integration-manual-screen.php <yerel wp-load.php>` (yalnızca oluşturduğu test ürünlerini kullanır ve temizler).
# Otomatik taslaklar (0.2.6)

İlk elle/yüzdesel değişiklikten sonra yaklaşık 700 ms beklenerek sunucuya otomatik kayıt yapılır. Marka, düzenlemeler, ürünlerin başlangıç fiyatları, seçimler ve ekran kontrolleri korunur. `Taslağı kaydet ve çık` kayıt bitmeden çıkmaz. Taslaklar ve Oturumlar listesinden manuel ekrana dönülür. Marka seçiminde mevcut en son kişisel taslağa devam etme veya yeni taslak oluşturma sorulur; diğer taslaklar oturum listesinde kalır.

Manuel taslaklar oluşturana aittir. İki sekmenin aynı revizyon üzerine yazması engellenir. Kayıt hatasında sayfa açık tutulmalı; kaydedilmemiş değişiklikle çıkış uyarısı gösterilir. Otomatik taslak kaydı ürün fiyatını değiştirmez. Uygulama öncesinde taslak kaydı beklenir; mevcut fiyat snapshot kontrolü geçerlidir. Uygulanan satırlar çalışma taslağından çıkarılır, fiyat uygulamaları ayrı güncelleme geçmişinde tutulur. Boşalan çalışma taslağı otomatik silinmez; oturum listesinden silinebilir.

Çalışma verisi mevcut ppm_sessions tablosunda `profile_id=manual-draft`, `exchange_rates` alanında sürümlü JSON olarak saklanır; fiyat dosyası oturumlarının yapısı değiştirilmez. Taslak başına en fazla 5000 düzenleme / 8 MB çalışma verisi kabul edilir.

# İndirim oranları ve ürün penceresi (0.2.7)

Ekranın adı “Fiyatları Elle Güncelle”dir. SKU veya ürün adına tıklanınca ürün penceresi açılır; hover açmaz. Sağ üstteki ×, Escape veya modal arka planı pencereyi kapatır.

Üst “İndirimli fiyat yüzdesi” boşsa önceki davranış korunur: seçilen normal/indirimli fiyatlara yüzde artırma veya azaltma uygulanır ve indirimli fiyatı olmayan üründe yeni indirim oluşturulmaz. Bu alan doluysa önce yeni normal fiyat hesaplanır, sonra indirimli fiyat `yeni normal × (1 − oran/100)` olarak üretilir. Örneğin 100 TL, +%10 ve %30 indirim → 110 TL normal / 77 TL indirimli. Seçilen yuvarlama iki hesaba da uygulanır.

Üst oran bütün görüntülenen satırlarda varsayılan görünür. Bir satır oranı değiştirilince yalnız o satır seçilir ve o ürünün yeni normal fiyatı üzerinden indirimli fiyatı tekrar hesaplanır. Satır oranı üst oran değişse de korunur. Oranlar 0–100 aralığındadır ve otomatik taslakta fiyatlarla birlikte saklanır; oran yardımcı çalışma alanıdır, WooCommerce ürün metası olarak kaydedilmez.
