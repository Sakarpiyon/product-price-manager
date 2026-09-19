<?php
namespace ProductPriceManager\Drafts;
defined('ABSPATH') || exit;

final class ManualSession {
    public function run(array $data): array {
        global $wpdb;
        if(!current_user_can('manage_woocommerce'))throw new \RuntimeException('Yetkiniz yok.');
        $table=$wpdb->prefix.'ppm_sessions';$user=get_current_user_id();
        $id=absint($data['id']??0);$action=$data['action']??'save';
        if($action==='find'){
            $term=get_term(absint($data['brand']??0),'product_brand');
            if(!$term||is_wp_error($term))throw new \RuntimeException('Marka bulunamadı.');
            $sessions=$wpdb->get_results($wpdb->prepare("SELECT id,source_filename,created_at,updated_at FROM $table WHERE user_id=%d AND profile_id='manual-draft' AND manufacturer=%s AND status='draft' ORDER BY id DESC LIMIT 10",$user,$term->name),ARRAY_A);
            foreach($sessions as &$session){$session['display_name']=$term->name.' — Elle fiyat güncelleme';$session['display_date']=get_date_from_gmt($session['updated_at']?:$session['created_at'],'d.m.Y H:i');}unset($session);
            return array('sessions'=>$sessions);
        }
        $wpdb->query('START TRANSACTION');
        try {
            $row=$id?$wpdb->get_row($wpdb->prepare("SELECT * FROM $table WHERE id=%d FOR UPDATE",$id),ARRAY_A):null;
            if($id&&(!$row||$row['profile_id']!=='manual-draft'||$row['status']!=='draft'||(int)$row['user_id']!==$user))throw new \RuntimeException('Taslak bulunamadı veya bu oturum size ait değil.');
            $stored=$row?json_decode($row['exchange_rates'],true):array('revision'=>0);
            if($action==='get'){if(!$row)throw new \RuntimeException('Taslak bulunamadı.');$wpdb->query('COMMIT');return array('id'=>$id)+$stored;}
            if($action!=='save')throw new \RuntimeException('Geçersiz işlem.');
            if((int)($data['revision']??0)!==(int)$stored['revision'])throw new \RuntimeException('Taslak başka bir sekmede değişti. Üzerine yazılmadı; oturumu yeniden açın.');
            $state=$data['state']??null;
            if(!is_array($state)||!is_array($state['edits']??null)||!is_array($state['products']??null)||count($state['edits'])>5000)throw new \RuntimeException('Geçersiz veya çok büyük taslak.');
            $term=get_term(absint($state['brand']??0),'product_brand');
            if(!$term||is_wp_error($term))throw new \RuntimeException('Marka bulunamadı.');
            if($row&&(int)($stored['state']['brand']??0)!==(int)$term->term_id)throw new \RuntimeException('Taslağın markası değiştirilemez.');
            $saved=array('revision'=>(int)$stored['revision']+1,'state'=>$state);
            $json=wp_json_encode($saved);if(!$json||strlen($json)>8000000)throw new \RuntimeException('Taslak boyutu sınırı aşıldı.');
            $now=current_time('mysql',true);
            $values=array('exchange_rates'=>$json,'total_rows'=>count($state['edits']),'updated_at'=>$now);
            if($row){if(false===$wpdb->update($table,$values,array('id'=>$id)))throw new \RuntimeException('Taslak kaydedilemedi.');}
            else {
                $values+=array('user_id'=>$user,'profile_id'=>'manual-draft','manufacturer'=>$term->name,'source_filename'=>$term->name.' — Elle fiyat güncelleme','source_hash'=>'','status'=>'draft','matching_mode'=>'brand','created_at'=>$now);
                if(false===$wpdb->insert($table,$values))throw new \RuntimeException('Taslak oluşturulamadı.');$id=(int)$wpdb->insert_id;
            }
            $wpdb->query('COMMIT');return array('id'=>$id,'revision'=>$saved['revision']);
        }catch(\Throwable $e){$wpdb->query('ROLLBACK');throw $e;}
    }
}
