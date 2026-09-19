<?php
require $argv[1];
wp_set_current_user(1);$svc=new \ProductPriceManager\Drafts\ManualSession();$term=wp_insert_term('Draft test '.wp_generate_uuid4(),'product_brand');$id=0;
$assert=static function($ok){if(!$ok)throw new RuntimeException('Draft assertion failed');};
try {
 $state=array('brand'=>$term['term_id'],'edits'=>array(array(123,array('regular'=>'150'))),'products'=>array(),'selected'=>array(123),'controls'=>array());
 $r=$svc->run(array('action'=>'save','state'=>$state));$id=$r['id'];$assert($r['revision']===1);
 $r=$svc->run(array('action'=>'get','id'=>$id));$assert($r['state']===$state);
 $r=$svc->run(array('action'=>'find','brand'=>$term['term_id']));$assert((int)$r['sessions'][0]['id']===$id);
 $r=$svc->run(array('action'=>'save','id'=>$id,'revision'=>1,'state'=>$state));$assert($r['revision']===2);
 $rejected=false;try{$svc->run(array('action'=>'save','id'=>$id,'revision'=>1,'state'=>$state));}catch(RuntimeException $e){$rejected=true;}$assert($rejected);
 wp_set_current_user(0);$rejected=false;try{$svc->run(array('action'=>'get','id'=>$id));}catch(RuntimeException $e){$rejected=true;}$assert($rejected);
 echo "PASS: create, resume, brand lookup, update, stale revision rejection and permission.\n";
}finally{global $wpdb;if($id)$wpdb->delete($wpdb->prefix.'ppm_sessions',array('id'=>$id));wp_delete_term($term['term_id'],'product_brand');}
