<?php defined( 'ABSPATH' ) || exit; ?>
<div class="wrap ppm-wrap">
    <h1>Fiyat Listesi Yükle</h1>
    <p><a class="button" href="<?php echo esc_url( admin_url( 'admin.php?page=ppm-sessions' ) ); ?>">Kaydedilmiş Taslaklar ve Oturumlar — Kaldığım Yerden Devam Et</a></p>
    <p>Bir kaynak profili ve tek bir fiyat listesi seçin. Dosya tarayıcınızda ayrıştırılır; özgün dosya sunucuda kalıcı olarak saklanmaz.</p>
    <div id="ppm-notices" aria-live="polite"></div>
    <form id="ppm-upload-form" class="ppm-card">
        <table class="form-table" role="presentation">
            <tr><th><label for="ppm-profile">Kaynak profili</label></th><td><select id="ppm-profile" required><option value="">Seçin…</option><?php foreach ( $this->profiles->all() as $profile ) : ?><option value="<?php echo esc_attr( $profile->id() ); ?>"><?php echo esc_html( $profile->label() ); ?></option><?php endforeach; ?></select></td></tr>
            <tr><th><label for="ppm-file">Fiyat listesi</label></th><td><input id="ppm-file" type="file" accept=".xlsx,.xls,.csv,.pdf" required><p class="description">XLSX, XLS, CSV veya metin tabanlı PDF. En fazla 60.000 ayrıştırılmış satır.</p></td></tr>
            <tr><th><label for="ppm-source-date">Liste tarihi</label></th><td><input id="ppm-source-date" type="date"></td></tr>
            <tr><th><label for="ppm-eur">EUR kuru</label></th><td><input id="ppm-eur" type="number" min="0.000001" step="0.000001" inputmode="decimal"></td></tr>
            <tr><th><label for="ppm-usd">USD kuru</label></th><td><input id="ppm-usd" type="number" min="0.000001" step="0.000001" inputmode="decimal"></td></tr>
        </table>
        <p><button class="button button-primary" type="submit">Dosyayı Analiz Et</button> <span id="ppm-upload-status"></span></p>
    </form>
</div>
