<?php

namespace ProductPriceManager\Pricing;

use RuntimeException;
use Throwable;

final class PriceUpdateService {
    public function apply( int $session_id, array $row_ids, int $user_id, array $brand_reviews = array() ): array {
        global $wpdb;
        $row_ids = array_values( array_unique( array_filter( array_map( 'absint', $row_ids ) ) ) );
        if ( ! $row_ids || count( $row_ids ) > 500 ) { throw new RuntimeException( 'Uygulanacak satır seçimi geçersiz.' ); }
        $session = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}ppm_sessions WHERE id=%d", $session_id ), ARRAY_A );
        if ( ! $session ) { throw new RuntimeException( 'Oturum bulunamadı.' ); }
        if ( ! in_array( $session['status'], array( 'draft', 'partial' ), true ) ) { throw new RuntimeException( 'Bu oturum düzenlenemez.' ); }
        // Revalidate live brand state before any write; client-side color/checkbox alone is not authorization.
        foreach ( $row_ids as $row_id ) {
            $row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}ppm_rows WHERE id=%d AND session_id=%d", $row_id, $session_id ), ARRAY_A );
            if ( ! $row || ! (int) $row['eligible'] ) { throw new RuntimeException( 'Yalnızca uygun satırlar uygulanabilir.' ); }
            $this->validate_brand( $session, $row, $brand_reviews );
        }
        $user = get_userdata( $user_id );
        $now  = current_time( 'mysql', true );
        $wpdb->insert( $wpdb->prefix . 'ppm_batches', array( 'session_id' => $session_id, 'user_id' => $user_id, 'user_name' => $user ? $user->display_name : '', 'operation' => 'update', 'status' => 'processing', 'selected_count' => count( $row_ids ), 'created_at' => $now ) );
        $batch_id = (int) $wpdb->insert_id;
        $success = 0; $failure = 0; $results = array();
        $rates = json_decode( $session['exchange_rates'] ?: '{}', true );

        foreach ( $row_ids as $row_id ) {
            $row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}ppm_rows WHERE id=%d AND session_id=%d", $row_id, $session_id ), ARRAY_A );
            $error = '';
            try {
                if ( ! $row || ! (int) $row['eligible'] || ! $row['product_id'] ) { throw new RuntimeException( 'Satır güncellemeye uygun değil.' ); }
                $product = wc_get_product( (int) $row['product_id'] );
                if ( ! $product || 'simple' !== $product->get_type() || $product->get_sku() !== $row['sku'] ) { throw new RuntimeException( 'Canlı ürün doğrulaması başarısız.' ); }
                $this->validate_brand( $session, $row, $brand_reviews );
                $old_regular = '' === $product->get_regular_price() ? 0 : (float) $product->get_regular_price();
                $old_sale = '' === $product->get_sale_price() ? 0 : (float) $product->get_sale_price();
                $bridge=new \ProductPriceManager\Currency\CurrencyBridge();$mode=$rates['_update_mode']??'preserve';$current_source=$bridge->source($product);$target_currency=$mode==='try'?'TRY':($mode==='preserve'?($current_source['currency']??'TRY'):$row['currency']);if(!$bridge->save($product,$target_currency,wc_format_decimal($row['proposed_regular']),(float)$row['proposed_sale']>0?wc_format_decimal($row['proposed_sale']):''))throw new RuntimeException('Kaynak fiyat kaydedilemedi.');$product=wc_get_product($product->get_id());
                update_post_meta( $product->get_id(), '_ppm_last_updated_at', $now );
                update_post_meta( $product->get_id(), '_ppm_last_session_id', $session_id );
                update_post_meta( $product->get_id(), '_ppm_last_source_profile', $session['profile_id'] );
                update_post_meta( $product->get_id(), '_ppm_last_source_price', $row['source_price'] );
                update_post_meta( $product->get_id(), '_ppm_last_source_currency', $row['currency'] );
                $success++;
                $audit_row=$row;$audit_row['proposed_regular']=$product->get_regular_price('edit');$audit_row['proposed_sale']=$product->get_sale_price('edit');$this->audit( $batch_id, $session, $audit_row, $user_id, $user, $old_regular, $old_sale, 'success', '', $rates );
                $results[] = array( 'row_id' => $row_id, 'status' => 'success' );
            } catch ( Throwable $exception ) {
                $failure++; $error = $exception->getMessage();
                if ( $row ) { $this->audit( $batch_id, $session, $row, $user_id, $user, null, null, 'failed', $error, $rates ); }
                $results[] = array( 'row_id' => $row_id, 'status' => 'failed', 'message' => $error );
            }
        }
        $status = $failure ? ( $success ? 'partial' : 'failed' ) : 'completed';
        $wpdb->update( $wpdb->prefix . 'ppm_batches', array( 'status' => $status, 'success_count' => $success, 'failure_count' => $failure, 'completed_at' => current_time( 'mysql', true ) ), array( 'id' => $batch_id ) );
        $wpdb->query( $wpdb->prepare( "UPDATE {$wpdb->prefix}ppm_sessions SET status=%s, updated_at=%s WHERE id=%d AND status IN ('draft','partial')", $failure ? 'partial' : 'draft', current_time( 'mysql', true ), $session_id ) );
        return compact( 'batch_id', 'status', 'success', 'failure', 'results' );
    }

    private function validate_brand( array $session, array $row, array $reviews ): void {
        $status = \ProductPriceManager\WooCommerce\BrandPolicy::product( (int) $row['product_id'], $session['manufacturer'] );
        if ( 'brand' === $session['matching_mode'] && 'matched' !== $status ) { throw new RuntimeException( 'Ürün artık seçili markaya ait değil. Yeniden analiz edin.' ); }
        if ( 'matched' !== $status && ( $reviews[ $row['id'] ] ?? '' ) !== $status ) {
            throw new RuntimeException( 'Farklı veya boş markalı satırlar için marka uyarısını son onayda kabul etmelisiniz. Marka bilgisi değiştiyse oturumu yeniden analiz edin.' );
        }
    }

    private function audit( int $batch_id, array $session, array $row, int $user_id, $user, $old_regular, $old_sale, string $status, string $error, array $rates ): void {
        global $wpdb;
        $wpdb->insert( $wpdb->prefix . 'ppm_audit_items', array(
            'batch_id' => $batch_id, 'session_id' => $session['id'], 'user_id' => $user_id, 'user_name' => $user ? $user->display_name : '', 'occurred_at_utc' => current_time( 'mysql', true ),
            'product_id' => (int) $row['product_id'], 'sku' => $row['sku'], 'product_name' => $row['product_name'] ?: '', 'brand' => $row['product_brand'],
            'profile_id' => $session['profile_id'], 'manufacturer' => $session['manufacturer'], 'source_filename' => $session['source_filename'], 'source_hash' => $session['source_hash'], 'source_date' => $session['source_date'],
            'source_price' => $row['source_price'], 'currency' => $row['currency'], 'exchange_rate' => 'TRY' === $row['currency'] ? 1 : ( $rates[ $row['currency'] ] ?? null ),
            'old_regular' => $old_regular, 'old_sale' => $old_sale, 'new_regular' => $row['proposed_regular'], 'new_sale' => $row['proposed_sale'], 'operation' => !empty($row['manual_entry'])?'manual_update':'update', 'status' => $status, 'error_details' => $error ?: null,
        ) );
    }
}
