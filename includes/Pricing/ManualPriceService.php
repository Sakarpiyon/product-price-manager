<?php
namespace ProductPriceManager\Pricing;

use RuntimeException;

/** Direct product-ID editing; no uploaded catalogue or draft is required. */
final class ManualPriceService {
    private function brand(int $id) {
        $term = get_term($id, 'product_brand');
        if (!$id || !$term || is_wp_error($term)) { throw new RuntimeException('Geçerli bir marka seçin.'); }
        return $term;
    }

    private function snapshot($product): array {
        return array('regular'=>$product->get_regular_price('edit'), 'sale'=>$product->get_sale_price('edit'));
    }

    private function item($p): array {
        $created=$p->get_date_created();
        return array('id'=>$p->get_id(),'sku'=>$p->get_sku(),'name'=>$p->get_name(),'regular'=>$p->get_regular_price('edit'),'sale'=>$p->get_sale_price('edit'),
            'image'=>wp_get_attachment_image_url($p->get_image_id(),'thumbnail') ?: wc_placeholder_img_src('thumbnail'),
            'url'=>get_permalink($p->get_id()), 'description'=>wp_strip_all_tags($p->get_short_description()),
            'updated'=>get_post_meta($p->get_id(),'_ppm_last_updated_at',true),
            'published'=>($p->get_status()==='publish'?'Yayımlanmış':'Oluşturulmuş').'|'.($created?$created->date_i18n('d.m.Y, H:i'):'—'),
            'editable'=>$p->is_type('simple') && !$p->get_date_on_sale_from() && !$p->get_date_on_sale_to() && current_user_can('edit_post',$p->get_id()),
            'snapshot'=>$this->snapshot($p));
    }

    public function products(array $data): array {
        global $wpdb;
        $brand=absint($data['brand']??0); $this->brand($brand);
        $page=max(1,absint($data['page']??1));
        $allowed_per_page=array(10,20,50,100,250,500); $per_page=absint($data['per_page']??100);
        if(!in_array($per_page,$allowed_per_page,true)) $per_page=100;
        $search=sanitize_text_field($data['search']??'');
        $sort=sanitize_key($data['sort']??''); $order=strtoupper(sanitize_text_field($data['order']??''));
        if(!in_array($sort,array('name','sku','published'),true)||!in_array($order,array('ASC','DESC'),true)){$sort='';$order='ASC';}
        $args=array('post_type'=>'product','post_status'=>array('publish','private','draft','pending','future'),'posts_per_page'=>$per_page,'paged'=>$page,'orderby'=>$sort==='name'?'title':($sort==='published'?'date':'ID'),'order'=>$order,
            'tax_query'=>array(array('taxonomy'=>'product_brand','field'=>'term_id','terms'=>array($brand))));
        $filter=function($where,$query) use($search,$wpdb) {
            if($search!=='') { $like='%'.$wpdb->esc_like($search).'%'; $where.=$wpdb->prepare(" AND ({$wpdb->posts}.post_title LIKE %s OR EXISTS (SELECT 1 FROM {$wpdb->postmeta} pm WHERE pm.post_id={$wpdb->posts}.ID AND pm.meta_key='_sku' AND pm.meta_value LIKE %s))",$like,$like); }
            return $where;
        };
        add_filter('posts_where',$filter,10,2);
        $sku_order=function($clauses)use($sort,$order,$wpdb){if($sort==='sku')$clauses['orderby']="(SELECT pm.meta_value FROM {$wpdb->postmeta} pm WHERE pm.post_id={$wpdb->posts}.ID AND pm.meta_key='_sku' LIMIT 1) $order, {$wpdb->posts}.ID $order";return $clauses;};
        add_filter('posts_clauses',$sku_order,10,1);
        try { $query=new \WP_Query($args); } finally { remove_filter('posts_where',$filter,10);remove_filter('posts_clauses',$sku_order,10); }
        $items=array(); foreach($query->posts as $post) { $p=wc_get_product($post->ID); if($p) $items[]=$this->item($p); }
        return array('items'=>$items,'total'=>(int)$query->found_posts,'pages'=>(int)$query->max_num_pages);
    }

    private function amount($value): string {
        if(!is_scalar($value) || !preg_match('/^\d+(?:[.,]\d{1,6})?$/D',(string)$value)) throw new RuntimeException('Geçersiz fiyat.');
        $number=(float)str_replace(',','.',(string)$value);
        if(!is_finite($number)||$number>999999999) throw new RuntimeException('Fiyat sınırı aşıldı.');
        return wc_format_decimal($number,6);
    }

    public function apply(array $data): array {
        global $wpdb;
        if(!current_user_can('manage_woocommerce')) throw new RuntimeException('Fiyat güncelleme yetkiniz yok.');
        if(($data['confirmed']??false)!==true) throw new RuntimeException('Fiyat güncellemesi için onay gereklidir.');
        $brand=absint($data['brand']??0); $term=$this->brand($brand); $items=$data['items']??null;
        if(!is_array($items)||!count($items)||count($items)>20) throw new RuntimeException('Her adımda 1–20 ürün güncellenebilir.');
        usort($items,static fn($a,$b)=>($a['id']??0)<=>($b['id']??0));
        $ids=array(); $prepared=array(); $wpdb->query('START TRANSACTION');
        try {
            foreach($items as $item) {
                $id=absint($item['id']??0);
                if(!$id||isset($ids[$id])||!current_user_can('edit_post',$id)) throw new RuntimeException('Ürün seçimi veya yetki geçersiz.');
                $ids[$id]=true;
                $wpdb->get_var($wpdb->prepare("SELECT ID FROM {$wpdb->posts} WHERE ID=%d FOR UPDATE",$id));
                clean_post_cache($id);
                $p=wc_get_product($id);
                if(!$p||!$p->is_type('simple')||$p->get_status()==='trash'||!has_term($brand,'product_brand',$id)) throw new RuntimeException("#{$id}: Ürün artık seçili markaya ait veya düzenlemeye uygun değil.");
                if($p->get_date_on_sale_from()||$p->get_date_on_sale_to()) throw new RuntimeException("#{$id}: Zamanlanmış indirim ürün sayfasından düzenlenmelidir.");
                if(($item['snapshot']??null)!==$this->snapshot($p)) throw new RuntimeException("#{$id}: Mevcut fiyat değişti. Listeyi yeniden yükleyin.");
                $regular=isset($item['regular'])?$this->amount($item['regular']):$p->get_regular_price('edit');
                $sale=($item['remove_sale']??false)===true?'':(isset($item['sale'])?$this->amount($item['sale']):$p->get_sale_price('edit'));
                if($sale!==''&&(float)$sale===0.0) $sale='';
                if($sale!=='' && (float)$sale >= (float)$regular) throw new RuntimeException("#{$id}: İndirimli fiyat normal fiyattan düşük olmalı.");
                if($regular===$p->get_regular_price('edit')&&$sale===$p->get_sale_price('edit')) continue;
                $prepared[]=array($p,$regular,$sale,$this->snapshot($p));
            }
            if(!$prepared) { $wpdb->query('ROLLBACK'); return array('items'=>array(),'count'=>0); }
            $user=wp_get_current_user(); $now=current_time('mysql',true);
            $session=array('user_id'=>$user->ID,'profile_id'=>'manual','manufacturer'=>$term->name,'source_filename'=>'Manuel fiyat güncelleme','source_hash'=>'','status'=>'completed','matching_mode'=>'brand','total_rows'=>count($prepared),'created_at'=>$now,'updated_at'=>$now);
            if(false===$wpdb->insert($wpdb->prefix.'ppm_sessions',$session)) throw new RuntimeException('Güncelleme kaydı oluşturulamadı.');
            $sid=(int)$wpdb->insert_id;
            if(false===$wpdb->insert($wpdb->prefix.'ppm_batches',array('session_id'=>$sid,'user_id'=>$user->ID,'user_name'=>$user->display_name,'operation'=>'manual_update','status'=>'completed','selected_count'=>count($prepared),'success_count'=>count($prepared),'created_at'=>$now,'completed_at'=>$now))) throw new RuntimeException('Geçmiş kaydı oluşturulamadı.');
            $bid=(int)$wpdb->insert_id; $result=array();
            foreach($prepared as $index=>[$p,$regular,$sale,$old]) {
                $p->set_regular_price($regular); $p->set_sale_price($sale); $p->save();
                update_post_meta($p->get_id(),'_ppm_last_updated_at',$now);
                $row=array('session_id'=>$sid,'source_row'=>$index+1,'sku'=>$p->get_sku(),'product_id'=>$p->get_id(),'product_name'=>$p->get_name(),'product_brand'=>$term->name,'current_regular'=>$old['regular']?:0,'current_sale'=>$old['sale']?:0,'proposed_regular'=>$regular?:0,'proposed_sale'=>$sale?:0,'manual_entry'=>1,'status'=>'matched');
                if(false===$wpdb->insert($wpdb->prefix.'ppm_rows',$row)) throw new RuntimeException('Oturum satırı kaydedilemedi.');
                $audit=array('batch_id'=>$bid,'session_id'=>$sid,'user_id'=>$user->ID,'user_name'=>$user->display_name,'occurred_at_utc'=>$now,'product_id'=>$p->get_id(),'sku'=>$p->get_sku(),'product_name'=>$p->get_name(),'brand'=>$term->name,'profile_id'=>'manual','manufacturer'=>$term->name,'source_filename'=>'Manuel fiyat güncelleme','source_hash'=>'','currency'=>get_woocommerce_currency(),'old_regular'=>$old['regular']?:0,'old_sale'=>$old['sale']?:0,'new_regular'=>$regular?:0,'new_sale'=>$sale?:0,'operation'=>'manual_update','status'=>'success');
                if(false===$wpdb->insert($wpdb->prefix.'ppm_audit_items',$audit)) throw new RuntimeException('Fiyat geçmişi kaydedilemedi.');
                $result[]=$this->item($p);
            }
            $wpdb->query('COMMIT'); return array('items'=>$result,'count'=>count($result));
        } catch(\Throwable $error) { $wpdb->query('ROLLBACK'); foreach(array_keys($ids) as $id) { clean_post_cache($id); wc_delete_product_transients($id); } throw $error; }
    }
}
