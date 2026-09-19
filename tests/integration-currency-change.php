<?php
require $argv[1];
wp_set_current_user(1);
$old=get_option('acm_settings');$id=0;$tid=0;
try {
    \ArslanCurrencyManager\Rates::instance()->save_settings(array(
        'USD'=>array('mode'=>'manual','manual_rate'=>'48'),
        'EUR'=>array('mode'=>'manual','manual_rate'=>'50'),
        'rounding'=>'none',
    ),1);
    $term=wp_insert_term('PPM Currency Change '.wp_generate_uuid4(),'product_brand');$tid=(int)$term['term_id'];
    $p=new WC_Product_Simple();$p->set_name('Currency change');$p->set_status('draft');$id=$p->save();wp_set_object_terms($id,array($tid),'product_brand');
    if(!acm_update_product_source_prices($id,'EUR','10','8'))throw new RuntimeException('Source setup failed');
    $service=new \ProductPriceManager\Pricing\ManualPriceService();$item=$service->products(array('brand'=>$tid,'currency'=>'EUR'))['items'][0]??null;
    $result=$service->change_currency(array('brand'=>$tid,'target'=>'USD','confirmed'=>true,'items'=>array(array('id'=>$id,'snapshot'=>$item['snapshot']))));
    $source=acm_get_product_source_prices($id);$product=wc_get_product($id);
    if($result['count']!==1||$source['currency']!=='USD'||abs((float)$source['regular']-10.416667)>0.000001)throw new RuntimeException('EUR to USD conversion failed: '.wp_json_encode($source));
    if(abs((float)$product->get_regular_price('edit')-500)>0.01)throw new RuntimeException('Derived TL value was not preserved.');
    echo "PASS: bulk currency change preserves TL value and converts source prices.\n";
} finally {
    if($id)wp_delete_post($id,true);if($tid)wp_delete_term($tid,'product_brand');
    if($old===false)delete_option('acm_settings');else update_option('acm_settings',$old);
}
