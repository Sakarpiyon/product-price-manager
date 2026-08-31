<?php defined( 'ABSPATH' ) || exit; ?>
<?php $labels = array( 'draft' => 'Taslak', 'partial' => 'Taslak — kısmen uygulandı', 'processing' => 'Analiz tamamlanmadı', 'completed' => 'Tamamlandı' ); ?>
<div class="wrap ppm-wrap">
    <h1>Taslaklar ve Oturumlar</h1>
    <p>Dosyayı yeniden yüklemeniz gerekmez. Taslaklar düzenlenebilir; tamamladığınız oturumlar salt okunur liste olarak açılır.</p>
    <table class="widefat striped">
        <thead><tr><th>Oturum</th><th>Kaynak / Dosya</th><th>Durum</th><th>Kaynak Satırı</th><th>Son Kayıt</th><th>İşlem</th></tr></thead>
        <tbody>
        <?php if ( empty( $sessions ) ) : ?>
            <tr><td colspan="6">Henüz kaydedilmiş oturum yok.</td></tr>
        <?php else : foreach ( $sessions as $session ) : ?>
            <tr>
                <td>#<?php echo (int) $session['id']; ?></td>
                <td><strong><?php echo esc_html( $session['manufacturer'] ); ?></strong><br><?php echo esc_html( $session['source_filename'] ); ?></td>
                <td><?php echo esc_html( $labels[ $session['status'] ] ?? $session['status'] ); ?></td>
                <td><?php echo (int) $session['total_rows']; ?></td>
                <td><?php echo esc_html( get_date_from_gmt( $session['updated_at'] ) ); ?></td>
                <td><a class="button" href="<?php echo esc_url( admin_url( 'admin.php?page=ppm-comparison&session_id=' . (int) $session['id'] ) ); ?>"><?php echo 'completed' === $session['status'] ? 'Listeyi Görüntüle' : ( 'processing' === $session['status'] ? 'Eksik Analizi Görüntüle' : 'Taslağa Devam Et' ); ?></a></td>
            </tr>
        <?php endforeach; endif; ?>
        </tbody>
    </table>
</div>
