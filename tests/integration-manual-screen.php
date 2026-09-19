<?php
// Creates only isolated fixtures; never edits existing products. Run: php this-file wp-load.php
require $argv[1];
wp_set_current_user(1);
$service=new \ProductPriceManager\Pricing\ManualPriceService();
$assert=static function($ok,$message){if(!$ok)throw new RuntimeException($message);};
$reject=static function($fn)use($assert){$thrown=false;try{$fn();}catch(RuntimeException $e){$thrown=true;}$assert($thrown,'Invalid request was not rejected');};
$name='PPM manual test '.wp_generate_uuid4(); $term=wp_insert_term($name,'product_brand');
if(is_wp_error($term))throw new RuntimeException($term->get_error_message());
$tid=$term['term_id']; $ids=array();global $wpdb;
try {
 for($i=0;$i<11;$i++){$p=new WC_Product_Simple();$p->set_name($name.' '.$i);$p->set_status('draft');$p->set_regular_price('100');$p->set_sale_price($i===0?'50':'');$p->save();$ids[]=$p->get_id();wp_set_object_terms($p->get_id(),array($tid),'product_brand');}
 $listing=$service->products(array('brand'=>$tid));$assert(count($listing['items'])===11,'List count mismatch');
 $paged=$service->products(array('brand'=>$tid,'per_page'=>10));$assert(count($paged['items'])===10&&$paged['pages']===2,'Per-page pagination mismatch');
 $dated=$service->products(array('brand'=>$tid,'sort'=>'published','order'=>'DESC'));$assert(str_contains($dated['items'][0]['published'],'|'),'Published date missing');
 $assert(count($service->products(array('brand'=>$tid,'sort'=>'name','order'=>'ASC'))['items'])===11,'Name sorting failed');
 $assert(count($service->products(array('brand'=>$tid,'sort'=>'sku','order'=>'DESC'))['items'])===11,'SKU sorting failed');
 $item=$listing['items'][0];$input=array('brand'=>$tid,'confirmed'=>true,'items'=>array(array('id'=>$item['id'],'snapshot'=>$item['snapshot'],'regular'=>'110','sale'=>'55')));
 $bad=$input;$bad['confirmed']=false;$reject(fn()=>$service->apply($bad));
 $bad=$input;$bad['items'][0]['sale']='111';$reject(fn()=>$service->apply($bad));
 $bad=$input;$bad['items'][0]['regular']='-1';$reject(fn()=>$service->apply($bad));
 $bad=$input;$bad['items'][0]['snapshot']['regular']='999';$reject(fn()=>$service->apply($bad));
 wp_set_current_user(0);$reject(fn()=>$service->apply($input));wp_set_current_user(1);
 $result=$service->apply($input);$assert($result['count']===1,'Update failed');$assert((float)wc_get_product($item['id'])->get_regular_price()===110.0,'Price not applied');
 $reject(fn()=>$service->apply($input));
 $p=$result['items'][0];$result=$service->apply(array('brand'=>$tid,'confirmed'=>true,'items'=>array(array('id'=>$p['id'],'snapshot'=>$p['snapshot'],'remove_sale'=>true))));
 $assert(wc_get_product($p['id'])->get_sale_price()==='','Remove sale failed');
 $assert((int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}ppm_audit_items WHERE product_id=%d AND operation='manual_update'",$p['id']))===2,'Missing audit');
 echo "PASS: isolated WooCommerce products, list, confirmation, permission, numeric validation, stale-price rejection, save, removal and audit.\n";
} finally {
 $sids=$wpdb->get_col($wpdb->prepare("SELECT id FROM {$wpdb->prefix}ppm_sessions WHERE profile_id='manual' AND manufacturer=%s",$name));
 foreach($sids as $sid){foreach(array('ppm_audit_items','ppm_batches','ppm_rows') as $table)$wpdb->delete($wpdb->prefix.$table,array('session_id'=>$sid));$wpdb->delete($wpdb->prefix.'ppm_sessions',array('id'=>$sid));}
 foreach($ids as $id)wp_delete_post($id,true);wp_delete_term($tid,'product_brand');
}
