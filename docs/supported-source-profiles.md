# Desteklenen kaynak profilleri

## Excel - çalışan profil tanımları

- Schneider Electric - Alçak Gerilim: `FL`, Ref / Liste Fiyatı / Para Birimi.
- Schneider Electric - Endüstriyel Otomasyon: `EO Fiyat Listesi…`, Referans / tarihli Liste Fiyatı / Birim.
- Schneider Electric - Ana Liste: tarih adlı sayfa, Referans / tarihli Liste Fiyatı / Para Birimi.
- EMAS: Stok/Hizmet Kodu / Birim Fiyat, TRY.
- ENTES: GENEL LİSTE, ÜRÜN KODU / Fiyat / Birim.
- Siemens: TL Fiyatlı Ürünler, Ürün Kodu / tarihli fiyat sütunu, TRY.

XLSX, XLS ve CSV tarayıcıda paketlenmiş SheetJS ile okunur. Profil başlıkları bulunamazsa işlem güvenli biçimde durdurulur.

## PDF - analiz durumu

- Telemecanique Sensors, Mutlusan ve ENTES örneklerinde metin katmanı bulunmuştur; koordinat güvenli satır adaptörü tamamlanmadan güncellemeye açılmaz.
- Famel ve Metop örneklerinde metin katmanı bulunmamıştır; OCR gerekir.
- Kondaş metni parçalı/döndürülmüş sütunlar üretmektedir; güvenli koordinat adaptörü gerekir.
- EMAS ve Siemens PDF'lerinin örnek sayfalarında ürün tablosu metni tutarlı değildir; mevcut Excel eşleri kullanılmalıdır.

PDF profilleri eksik veya belirsiz satırları başarı saymaz. OCR sürüm 2 kapsamındadır.

