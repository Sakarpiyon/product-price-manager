<?php
// Run with wp eval-file. Creates only temporary plugin data in a rolled-back transaction.
if ( ! defined( 'WP_CLI' ) || ! WP_CLI ) { exit; }
wp_set_current_user( 1 );
global $wpdb;
$service = new \ProductPriceManager\Import\SessionService( new \ProductPriceManager\SourceProfiles\Registry() );
$drafts = new \ProductPriceManager\Drafts\DraftService();
$price_snapshot = static function () use ( $wpdb ) {
    return hash( 'sha256', wp_json_encode( $wpdb->get_results( "SELECT post_id,meta_key,meta_value FROM {$wpdb->postmeta} WHERE meta_key IN ('_price','_regular_price','_sale_price') ORDER BY meta_id" ) ) );
};
$before = $price_snapshot();
$wpdb->query( 'START TRANSACTION' );
try {
    $session = $service->create( array( 'profile_id' => 'emas-xlsx', 'filename' => 'workflow-test.xlsx', 'file_hash' => str_repeat( 'a', 64 ), 'rows' => array( array( 'sku' => 'B1', 'price' => 148, 'currency' => 'TRY' ), array( 'sku' => 'PPM-NONEXISTENT-TEST', 'price' => 1, 'currency' => 'TRY' ) ) ), 1 );
    $assert = static function ( $ok, $message ) { if ( ! $ok ) { throw new \RuntimeException( $message ); } };
    $assert( 'draft' === $session['status'], 'Yeni oturum taslak değil.' );
    $assert( count( array_filter( $session['rows'], static fn( $row ) => 'live_unmatched' === $row['status'] ) ) > 0, 'Canlıda olup dosyada olmayan ürünler eksik.' );
    $row = current( array_filter( $session['rows'], static fn( $row ) => 'B1' === $row['sku'] ) );
    $drafts->update( (int) $session['id'], (int) $row['id'], array( 'proposed_sale' => 12.34, 'selected' => true ), 1 );
    $reopened = $service->get( (int) $session['id'], 1 );
    $saved = current( array_filter( $reopened['rows'], static fn( $item ) => 'B1' === $item['sku'] ) );
    $assert( 12.34 === (float) $saved['proposed_sale'] && 0 === (int) $saved['selected'], 'Taslak fiyatı korunmadı veya geçici seçim kalıcılaştırıldı.' );
    $service->complete( (int) $session['id'], 1 );
    $completed = $service->get( (int) $session['id'], 1 );
    $assert( $completed['read_only'], 'Tamamlanan oturum salt okunur değil.' );
    $assert( count( $completed['rows'] ) === count( $reopened['rows'] ), 'Arşivlenen listede satır kaybı var.' );
    $blocked = false;
    try { $drafts->update( (int) $session['id'], (int) $row['id'], array( 'proposed_sale' => 20 ), 1 ); } catch ( \RuntimeException $e ) { $blocked = true; }
    $assert( $blocked, 'Tamamlanan oturum taslak yazmasını kabul etti.' );
    $blocked = false;
    try { (new \ProductPriceManager\Pricing\PriceUpdateService())->apply( (int) $session['id'], array( (int) $row['id'] ), 1 ); } catch ( \RuntimeException $e ) { $blocked = true; }
    $assert( $blocked, 'Tamamlanan oturum fiyat uygulamasını kabul etti.' );
    $assert( $before === $price_snapshot(), 'Katalog fiyatları değişti.' );
    echo "PASS: taslak oluşturma, canlı eksik ürünler, kayıt, yeniden açma, tamamlama, salt okunur korumaları, fiyat değişmezliği.\n";
} finally {
    $wpdb->query( 'ROLLBACK' );
}
