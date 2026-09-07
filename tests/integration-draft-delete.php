<?php
// Temporary plugin records only; all changes are rolled back.
if ( ! defined( 'WP_CLI' ) || ! WP_CLI ) { exit; }
global $wpdb;
wp_set_current_user( 1 );
$service = new \ProductPriceManager\Import\SessionService( new \ProductPriceManager\SourceProfiles\Registry() );
$assert = static function ( $ok, $message ) { if ( ! $ok ) { throw new \RuntimeException( $message ); } };
$reject = static function ( $call ) use ( $assert ) { $blocked = false; try { $call(); } catch ( \RuntimeException $e ) { $blocked = true; } $assert( $blocked, 'İşlem engellenmedi.' ); };
$snapshot = static function () use ( $wpdb ) { return hash( 'sha256', wp_json_encode( $wpdb->get_results( "SELECT * FROM {$wpdb->postmeta} WHERE meta_key IN ('_price','_regular_price','_sale_price') ORDER BY meta_id" ) ) ); };
$before = $snapshot();
$wpdb->query( 'START TRANSACTION' );
try {
    $now = current_time( 'mysql', true );
    $wpdb->insert( $wpdb->prefix . 'ppm_sessions', array( 'user_id'=>1, 'profile_id'=>'emas-xlsx', 'manufacturer'=>'EMAS', 'source_filename'=>'ppm-delete-test.xlsx', 'source_hash'=>str_repeat('d',64), 'status'=>'draft', 'created_at'=>$now, 'updated_at'=>$now ) );
    $id = (int) $wpdb->insert_id;
    $assert( $id > 0, 'Test oturumu oluşturulamadı.' );
    $wpdb->insert( $wpdb->prefix . 'ppm_rows', array( 'session_id'=>$id, 'source_row'=>1, 'sku'=>'PPM-DELETE-TEST', 'status'=>'unmatched' ) );
    $row_id = (int) $wpdb->insert_id;
    $reject( fn() => $service->delete_draft($id,1,false) );
    wp_set_current_user( 0 );
    $reject( fn() => $service->delete_draft($id,0,true) );
    wp_set_current_user( 1 );
    $wpdb->update($wpdb->prefix.'ppm_sessions',array('status'=>'completed'),array('id'=>$id));
    $assert($service->delete_draft($id,1,true)['deleted'], 'Tamamlanmış oturum silinmedi.');
    $wpdb->update($wpdb->prefix.'ppm_sessions',array('status'=>'partial'),array('id'=>$id));
    $wpdb->insert($wpdb->prefix.'ppm_batches',array('session_id'=>$id,'user_id'=>1,'user_name'=>'test','status'=>'processing','created_at'=>$now));
    $batch_id = (int) $wpdb->insert_id;
    $reject( fn() => $service->delete_draft($id,1,true) );
    $wpdb->update($wpdb->prefix.'ppm_batches',array('status'=>'completed'),array('id'=>$batch_id));
    $bulk = $service->delete_many(array($id,$id),1,true);
    $assert(array($id) === $bulk['deleted'], 'Taslak toplu silinemedi veya yinelenen kimlik iki kez işlendi.');
    $reject( fn() => $service->get($id,1) );
    $reject( fn() => (new \ProductPriceManager\Drafts\DraftService())->update($id,$row_id,array('proposed_sale'=>2),1) );
    $reject( fn() => (new \ProductPriceManager\Pricing\PriceUpdateService())->apply($id,array($row_id),1) );
    $assert('deleted' === $wpdb->get_var($wpdb->prepare("SELECT status FROM {$wpdb->prefix}ppm_sessions WHERE id=%d",$id)), 'Silinmiş işareti yok.');
    $assert(1 === (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}ppm_batches WHERE id=%d",$batch_id)), 'Geçmiş kayboldu.');
    $assert(0 === (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}ppm_rows WHERE id=%d",$row_id)), 'Taslak çalışma satırı temizlenmedi.');
    $assert($before === $snapshot(), 'Ürün fiyatları değişti.');
    echo "PASS: onay, yetki, tamamlanmış ve toplu silme, aktif işlem koruması, çalışma satırı temizliği, yeniden erişim engeli, geçmiş ve fiyat koruması.\n";
} finally { $wpdb->query('ROLLBACK'); }
