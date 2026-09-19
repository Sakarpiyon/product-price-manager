<?php defined( 'ABSPATH' ) || exit; ?>
<?php $labels = array( 'draft' => 'Taslak', 'partial' => 'Taslak — kısmen uygulandı', 'processing' => 'Analiz tamamlanmadı', 'completed' => 'Tamamlandı' ); ?>
<div class="wrap ppm-wrap">
    <h1>Taslaklar ve Oturumlar</h1>
    <div id="ppm-notices" aria-live="polite"></div>
    <p>Dosyayı yeniden yüklemeniz gerekmez. Taslaklar düzenlenebilir; tamamladığınız oturumlar salt okunur liste olarak açılır.</p>
    <div class="ppm-session-bulk-actions">
        <button type="button" class="button" id="ppm-select-all-sessions">Tümünü Seç</button>
        <button type="button" class="button ppm-delete-draft" id="ppm-delete-selected-sessions" disabled>Seçilenleri Sil</button>
        <span id="ppm-selected-session-count" aria-live="polite">0 oturum seçildi</span>
    </div>
    <table class="widefat striped">
        <thead><tr><th class="check-column"><input type="checkbox" id="ppm-session-check-all" aria-label="Silinebilen tüm oturumları seç"></th><th>Oturum</th><th>Kaynak / Dosya</th><th>Durum</th><th>Kaynak Satırı</th><th>Son Kayıt</th><th>İşlem</th></tr></thead>
        <tbody>
        <?php if ( empty( $sessions ) ) : ?>
            <tr><td colspan="7">Henüz kaydedilmiş oturum yok.</td></tr>
        <?php else : foreach ( $sessions as $session ) : ?>
            <?php $deletable = in_array( $session['status'], array( 'draft', 'partial', 'completed' ), true ); ?>
            <tr data-session-row="<?php echo (int) $session['id']; ?>">
                <th class="check-column"><input type="checkbox" class="ppm-session-select" value="<?php echo (int) $session['id']; ?>" aria-label="#<?php echo (int) $session['id']; ?> oturumunu seç" <?php disabled( ! $deletable ); ?>></th>
                <td>#<?php echo (int) $session['id']; ?></td>
                <td><strong><?php echo esc_html( mb_strtoupper( $session['manufacturer'], 'UTF-8' ) ); ?></strong><br><?php echo esc_html( mb_strtoupper( $session['source_filename'], 'UTF-8' ) ); ?></td>
                <td><?php echo esc_html( $labels[ $session['status'] ] ?? $session['status'] ); ?></td>
                <td><?php echo (int) $session['total_rows']; ?></td>
                <td><?php echo esc_html( get_date_from_gmt( $session['updated_at'] ) ); ?></td>
                <td><a class="button" href="<?php echo esc_url( admin_url( 'admin.php?page=' . ($session['profile_id']==='manual-draft'?'ppm-manual':'ppm-comparison') . '&session_id=' . (int) $session['id'] ) ); ?>"><?php echo 'completed' === $session['status'] ? 'Listeyi Görüntüle' : ( 'processing' === $session['status'] ? 'Eksik Analizi Görüntüle' : 'Taslağa Devam Et' ); ?></a>
                <?php if ( $deletable ) : ?>
                    <button type="button" class="button ppm-delete-draft" data-session-id="<?php echo (int) $session['id']; ?>" data-filename="<?php echo esc_attr( $session['source_filename'] ); ?>">Sil</button>
                <?php endif; ?></td>
            </tr>
        <?php endforeach; endif; ?>
        </tbody>
    </table>
</div>
<dialog id="ppm-delete-dialog" aria-labelledby="ppm-delete-title">
    <h2 id="ppm-delete-title">Oturumu silmek istiyor musunuz?</h2>
    <p id="ppm-delete-filename"></p>
    <p>Seçili taslak veya tamamlanmış oturumlar listeden kaldırılacak. Ürünler ve mevcut fiyatlar değişmeyecek; uygulanmış fiyat değişikliklerinin geçmişi korunacak.</p>
    <p>Yüklenen dosya WordPress’te saklanmaz. Ayrıştırılmış taslak çalışma satırları temizlenir; varsa uygulanmış fiyat güncellemelerinin denetim geçmişi korunur. Bu işlem geri alınamaz.</p>
    <p id="ppm-delete-error" role="alert"></p>
    <div class="ppm-modal__actions"><button type="button" class="button" id="ppm-delete-cancel" autofocus>Vazgeç</button> <button type="button" class="button button-primary" id="ppm-delete-confirm">Evet, Seçilenleri Sil</button></div>
</dialog>
