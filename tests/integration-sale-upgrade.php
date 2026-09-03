<?php
if (!defined('WP_CLI') || !WP_CLI) { exit; }
require_once dirname(__DIR__).'/includes/Pricing/SaleSuggestion.php';
global $wpdb;
$snapshot = static fn() => hash('sha256',wp_json_encode($wpdb->get_results("SELECT * FROM {$wpdb->postmeta} WHERE meta_key IN ('_price','_regular_price','_sale_price') ORDER BY meta_id")));
$before = $snapshot();
$wpdb->query('START TRANSACTION');
try {
    $now=current_time('mysql',true); $cases=array();
    foreach (array('clean','manual','history','completed','deleted') as $kind) {
        $wpdb->insert($wpdb->prefix.'ppm_sessions',array('user_id'=>1,'profile_id'=>'test','manufacturer'=>'TEST','source_filename'=>'ppm-sale-test.xlsx','source_hash'=>str_repeat('e',64),'status'=>in_array($kind,array('completed','deleted'))?$kind:'draft','created_at'=>$now,'updated_at'=>$now));
        $id=(int)$wpdb->insert_id;
        $wpdb->insert($wpdb->prefix.'ppm_rows',array('session_id'=>$id,'source_row'=>1,'status'=>'matched','eligible'=>1,'current_regular'=>2970,'current_sale'=>1485,'proposed_regular'=>3080,'proposed_sale'=>1485,'draft_updated_at'=>$kind==='manual'?$now:null));
        $cases[$kind]=(int)$wpdb->insert_id;
        if ($kind==='history') $wpdb->insert($wpdb->prefix.'ppm_batches',array('session_id'=>$id,'user_id'=>1,'user_name'=>'test','status'=>'completed','created_at'=>$now));
    }
    \ProductPriceManager\Pricing\SaleSuggestion::upgrade_drafts();
    foreach ($cases as $kind=>$id) {
        $value=(float)$wpdb->get_var($wpdb->prepare("SELECT proposed_sale FROM {$wpdb->prefix}ppm_rows WHERE id=%d",$id));
        if ($value !== ($kind==='clean'?1540.0:1485.0)) throw new RuntimeException('Taslak koruması başarısız: '.$kind);
    }
    if ($before!==$snapshot()) throw new RuntimeException('Canlı ürün fiyatları değişti.');
    echo "PASS: eski taslak önerisi, elle düzenlenen/arşivlenen/uygulanan/silinen kayıt koruması, canlı fiyat değişmezliği.\n";
} finally { $wpdb->query('ROLLBACK'); }
