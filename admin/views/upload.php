<?php defined( 'ABSPATH' ) || exit; ?>
<div class="wrap ppm-wrap">
    <h1>Fiyat Listesi Yükle</h1>
    <p><a class="button" href="<?php echo esc_url( admin_url( 'admin.php?page=ppm-sessions' ) ); ?>">Kaydedilmiş Taslaklar ve Oturumlar — Kaldığım Yerden Devam Et</a></p>
    <p>Markayı ve o markaya ait fiyat listesi dosyasını seçin. Aynı markanın Excel ve PDF listeleri ayrı ayrı desteklenir; dosya türü ve şablon analiz sırasında otomatik belirlenir.</p>
    <div id="ppm-notices" aria-live="polite"></div>
    <form id="ppm-upload-form" class="ppm-card">
        <table class="form-table" role="presentation">
            <tr><th>Eşleştirme yöntemi</th><td><fieldset>
                <label><input type="radio" name="ppm-matching-mode" value="brand" checked> Seçili marka içinde SKU eşleştirme — önerilen</label>
                <p class="description">Yalnızca seçtiğiniz markanın ürünlerinde arar. Daha dar kapsamlıdır ve genellikle daha hızlıdır; marka bilgisi boş veya farklı atanmış ürünleri bulamaz.</p><br>
                <label><input type="radio" name="ppm-matching-mode" value="sku"> Tüm ürünlerde SKU eşleştirme</label>
                <p class="description">Tüm katalogda kesin ürün koduyla arar; daha uzun sürebilir. Marka farklı veya boş olanları da gösterir. SKU eşleşmesi tek başına ürünün doğruluğunu garanti etmez; bu satırlar ayrıca incelenmelidir.</p>
            </fieldset></td></tr>
            <tr><th><label for="ppm-brand">Marka seçin</label></th><td><select id="ppm-brand" required><option value="">Marka seçin…</option><?php $brands = array_unique( array_map( static fn( $profile ) => $profile->manufacturer(), $this->profiles->all() ) ); sort( $brands ); foreach ( $brands as $brand ) : if ( 'Diğer' === $brand ) { continue; } ?><option value="<?php echo esc_attr( $brand ); ?>"><?php echo esc_html( mb_strtoupper( $brand, 'UTF-8' ) ); ?></option><?php endforeach; ?></select><p class="description">Her marka bir kez listelenir. Excel veya PDF yükleyebilirsiniz; uygun şablonu sistem dosyanın içeriğinden bulur.</p></td></tr>
            <tr><th><label for="ppm-file">Markanın fiyat dosyasını seçin</label></th><td><input id="ppm-file" type="file" accept=".xlsx,.xls,.csv,.pdf" required><p class="description">XLSX, XLS, CSV ve desteklenen PDF şablonları otomatik tanınır. METOP, KONDAŞ ve FAMEL&amp;ELCAB görüntü PDF'leri cihazınızda OCR ile okunur; büyük dosyalarda işlem biraz sürebilir. En fazla 60.000 ayrıştırılmış satır.</p></td></tr>
            <tr><th><label for="ppm-source-date">Liste tarihi</label></th><td><input id="ppm-source-date" type="date" value="<?php echo esc_attr( current_time( 'Y-m-d' ) ); ?>"></td></tr>
            <tr><th>Para birimi uyuşmazlığı</th><td><select id="ppm-update-mode"><option value="preserve">Ürünün kayıtlı para birimini koru ve fiyatı dönüştür</option><option value="adopt">Fiyat listesindeki para birimini ürüne uygula</option><option value="review">Uyuşmayan ürünleri incelemeye bırak</option><option value="try">Tüm ürünleri TL olarak güncelle</option></select><p class="description">Önerilen seçenek ürünün mevcut kaynak para birimini değiştirmez; liste fiyatını iki aktif kur üzerinden dönüştürür. “Liste para birimini uygula” kaynak para birimini ve fiyatı birlikte değiştirir. “İncelemeye bırak” uyuşmayan satırları otomatik güncellemeye kapatır.</p></td></tr>
            <?php $bridge=new \ProductPriceManager\Currency\CurrencyBridge();foreach($bridge->currencies() as $code=>$label):if($code==='TRY')continue;?><tr><th><label for="ppm-rate-<?php echo esc_attr(strtolower($code));?>"><?php echo esc_html($code);?> kuru</label></th><td><input class="ppm-currency-rate" data-currency="<?php echo esc_attr($code);?>" id="ppm-rate-<?php echo esc_attr(strtolower($code));?>" type="number" min="0.000001" step="0.000001" inputmode="decimal"></td></tr><?php endforeach;?>
            <tr><th>Kur bilgisi</th><td><div class="ppm-rate-tools"><span id="ppm-rate-status" class="description" role="status" aria-live="polite">Aktif kurlar alınıyor…</span> <button type="button" class="button button-small" id="ppm-refresh-rates">Kurları Yenile</button></div><p class="description">Kurlar Döviz ve Kaynak Fiyat Yöneticisi'nden alınır. Oturuma kaydedilerek sonradan değişmelerinden etkilenmez.</p></td></tr>
        </table>
        <p><button class="button button-primary" type="submit">Dosyayı Analiz Et</button> <span id="ppm-upload-status"></span></p>
    </form>
</div>
