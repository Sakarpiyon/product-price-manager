# Marka seçimi ve otomatik şablon tanıma

Yükleme ekranında her marka yalnızca bir kez listelenir. Kullanıcı marka ve dosya seçer; dahili kaynak profili seçmez.

Tarayıcı dosyayı bir kez okur. `assets/dist/profile-detector.js`, yalnızca seçilen markaya ait profiller için tüm çalışma sayfalarının ilk 80 satırında başlık arar. Profilde tanımlanan SKU, fiyat, ürün adı ve varsa para birimi sütunlarının tamamı benzersiz olarak bulunmalıdır. Dosya veya çalışma sayfası adı tek başına şablon kanıtı sayılmaz.

Tek bir profil/tablo uyumu bulunursa aynı tablo ve doğrulanmış sütun indeksleri ayrıştırmaya aktarılır. Birden fazla uyum varsa veya hiçbiri uymazsa oturum oluşturmadan analiz durdurulur. Sistem varsayılan ilk profili seçmez. Yinelenen tablo başlıkları ürün satırı olarak içe alınmaz.

Sunucu seçilen marka ile dahili profilin markasının aynı olduğunu kontrol eder. Oturumda profil kimliği, dosya adı ve özeti eskisi gibi saklanır; mevcut taslaklar etkilenmez.

Excel şablonlarının aynı sütun düzenindeki CSV sürümleri de tanınır. Mevcut PDF ayrıştırma eksikliği bu değişiklikle giderilmemiştir; PDF dosyaları uygun Türkçe açıklamayla durdurulur.

Test: `node tests/profile-detection.cjs <php-executable> [source_files-directory]`

Anonim testler altı Excel/CSV profili, yeniden adlandırılan sayfa, yanlış marka, boş dosya, birden fazla tablo, eksik para birimi sütunu ve yinelenen SKU başlığını kapsar. İsteğe bağlı yerel örnek testi altı özgün Excel'i salt okunur olarak kontrol eder; özgün dosyalar Git'e alınmaz.
