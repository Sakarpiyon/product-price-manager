<?php
if ( ! defined( 'WP_CLI' ) || ! WP_CLI ) { exit; }
wp_set_current_user( 1 );
global $wpdb;
$assert = static function ( $condition, $message ) { if ( ! $condition ) { throw new \RuntimeException( $message ); } };
$policy = \ProductPriceManager\WooCommerce\BrandPolicy::class;
$assert( 'matched' === $policy::classify( array( 'SIEMENS' ), 'Siemens' ), 'Tam marka eşleşmesi başarısız.' );
$assert( 'different' === $policy::classify( array( 'Siemens Other' ), 'Siemens' ), 'Kısmi marka adı kabul edildi.' );
$assert( 'empty' === $policy::classify( array(), 'Siemens' ), 'Boş marka sınıflandırılmadı.' );
$assert( 'matched' === $policy::classify( array( 'SCHNEIDER' ), 'Schneider Electric' ), 'Doğrulanmış Schneider marka adı tanınmadı.' );
$assert( 'matched' === $policy::classify( array( 'TELEMECANİQUE' ), 'Telemecanique Sensors' ), 'Doğrulanmış Telemecanique marka adı tanınmadı.' );
$snapshot = static fn() => hash( 'sha256', wp_json_encode( $wpdb->get_results( "SELECT post_id,meta_key,meta_value FROM {$wpdb->postmeta} WHERE meta_key IN ('_price','_regular_price','_sale_price') ORDER BY meta_id" ) ) );
$before = $snapshot();
$wpdb->query( 'START TRANSACTION' );
try {
    $service = new \ProductPriceManager\Import\SessionService( new \ProductPriceManager\SourceProfiles\Registry() );
    $input = array( 'profile_id' => 'siemens-xlsx', 'filename' => 'mode-test.xlsx', 'file_hash' => str_repeat( 'b', 64 ), 'rows' => array( array( 'sku' => 'B1', 'price' => 148, 'currency' => 'TRY' ) ) );
    $brand = $service->create( $input, 1 );
    $assert( 'brand' === $brand['matching_mode'] && $brand['can_expand'], 'Varsayılan marka kapsamı veya genişletme önerisi başarısız.' );
    $source = current( array_filter( $brand['rows'], static fn($row) => 'B1' === $row['sku'] ) );
    $assert( empty( $source['product_id'] ), 'Başka markanın ürünü dar aramada bulundu.' );
    $broad = $service->expand( (int) $brand['id'], 1 );
    $assert( 'sku' === $broad['matching_mode'] && $brand['id'] !== $broad['id'], 'Geniş arama yeni taslak oluşturmadı.' );
    $row = current( array_filter( $broad['rows'], static fn($row) => 'B1' === $row['sku'] ) );
    $assert( $row['product_id'] && 'different' === $row['brand_status'] && 1 === (int) $row['eligible'] && 0 === (int) $row['selected'], 'Geniş aramada farklı marka güvenlik durumu yanlış.' );
    (new \ProductPriceManager\Drafts\DraftService())->update( (int) $broad['id'], (int) $row['id'], array( 'proposed_sale' => 75, 'selected' => true ), 1 );
    $updater = new \ProductPriceManager\Pricing\PriceUpdateService();
    $blocked = false;
    try { $updater->apply( (int) $broad['id'], array( (int) $row['id'] ), 1 ); } catch ( \RuntimeException $e ) { $blocked = true; }
    $assert( $blocked, 'Risk onayı olmadan fiyat uygulaması kabul edildi.' );
    // Exercise the preflight only; never invoke successful price writes on the user catalog.
    $check = new \ReflectionMethod( $updater, 'validate_brand' );
    $check->invoke( $updater, $broad, $row, array( $row['id'] => 'different' ) );
    $blocked = false;
    try { $check->invoke( $updater, $broad, $row, array( $row['id'] => 'empty' ) ); } catch ( \RuntimeException $e ) { $blocked = true; }
    $assert( $blocked, 'Yanlış marka durumu için onay kabul edildi.' );
    $assert( $before === $snapshot(), 'Katalog fiyatları değişti.' );
    echo "PASS: varsayılan marka kapsamı, tam marka eşleşmesi, boş marka, onaylı genişletme, ayrı taslak, farklı marka etiketleri, otomatik seçmeme, sunucu risk onayı, fiyat değişmezliği.\n";
} finally { $wpdb->query( 'ROLLBACK' ); }
