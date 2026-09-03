<?php
if (!defined('WP_CLI')||!WP_CLI) exit;
wp_set_current_user(1); global $wpdb;
$before=hash('sha256',wp_json_encode($wpdb->get_results("SELECT * FROM {$wpdb->postmeta} WHERE meta_key IN ('_price','_regular_price','_sale_price') ORDER BY meta_id")));
$wpdb->query('START TRANSACTION');
try {
 $now=current_time('mysql',true);$wpdb->insert($wpdb->prefix.'ppm_sessions',array('user_id'=>1,'profile_id'=>'test','manufacturer'=>'EMAS','source_filename'=>'test.xlsx','source_hash'=>str_repeat('f',64),'status'=>'draft','created_at'=>$now,'updated_at'=>$now));$sid=(int)$wpdb->insert_id;
 $wpdb->insert($wpdb->prefix.'ppm_rows',array('session_id'=>$sid,'source_row'=>1,'sku'=>'MANUAL','product_id'=>1,'product_name'=>'Manual','product_brand'=>'EMAS','current_regular'=>100,'current_sale'=>50,'proposed_regular'=>100,'proposed_sale'=>50,'automatic_sale'=>50,'status'=>'live_unmatched','eligible'=>0));$rid=(int)$wpdb->insert_id;
 $draft=new \ProductPriceManager\Drafts\DraftService();$saved=$draft->update($sid,$rid,array('manual_entry'=>true,'proposed_regular'=>120,'proposed_sale'=>60),1);
 if(!$saved['eligible']||!$saved['manual_entry'])throw new RuntimeException('Manuel giriş etkinleşmedi.');
 foreach(array(array(0,0),array(100,100),array(100,101)) as [$regular,$sale]){$blocked=false;try{$draft->update($sid,$rid,array('manual_entry'=>true,'proposed_regular'=>$regular,'proposed_sale'=>$sale),1);}catch(RuntimeException $e){$blocked=true;}if(!$blocked)throw new RuntimeException('Geçersiz manuel fiyat kabul edildi.');}
 $off=$draft->update($sid,$rid,array('manual_entry'=>false,'proposed_regular'=>120,'proposed_sale'=>60),1);if($off['eligible'])throw new RuntimeException('Kapatılan manuel giriş uygulanabilir kaldı.');
 $after=hash('sha256',wp_json_encode($wpdb->get_results("SELECT * FROM {$wpdb->postmeta} WHERE meta_key IN ('_price','_regular_price','_sale_price') ORDER BY meta_id")));if($before!==$after)throw new RuntimeException('Ürün fiyatı değişti.');
 echo "PASS: manuel giriş aç/kapat, normal-indirimli doğrulaması, geçici uygunluk ve canlı fiyat değişmezliği.\n";
}finally{$wpdb->query('ROLLBACK');}
