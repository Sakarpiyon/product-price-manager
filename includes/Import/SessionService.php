<?php

namespace ProductPriceManager\Import;

use ProductPriceManager\SourceProfiles\Registry;
use ProductPriceManager\WooCommerce\ProductLookup;
use RuntimeException;

final class SessionService {
    public function __construct( private Registry $profiles, private ?ProductLookup $lookup = null ) {
        $this->lookup ??= new ProductLookup();
    }

    public function create( array $input, int $user_id ): array {
        global $wpdb;
        $profile      = $this->profiles->get( sanitize_key( $input['profile_id'] ?? '' ) );
        if ( isset( $input['manufacturer'] ) && $profile->manufacturer() !== sanitize_text_field( $input['manufacturer'] ) ) {
            throw new RuntimeException( 'Belirlenen dosya şablonu seçilen markayla uyuşmuyor.' );
        }
        $filename     = sanitize_file_name( $input['filename'] ?? '' );
        $hash         = strtolower( sanitize_text_field( $input['file_hash'] ?? '' ) );
        $source_rows  = is_array( $input['rows'] ?? null ) ? $input['rows'] : array();
        $source_date  = $this->valid_date( $input['source_date'] ?? '' );
        $rates        = $this->sanitize_rates( $input['exchange_rates'] ?? array() );
        $mode = $input['matching_mode'] ?? 'brand';
        if ( ! in_array( $mode, array( 'brand', 'sku' ), true ) ) { throw new RuntimeException( 'Geçersiz eşleştirme yöntemi.' ); }
        $this->lookup->scope( $mode, $profile->manufacturer() );

        if ( '' === $filename || ! preg_match( '/^[a-f0-9]{64}$/', $hash ) ) {
            throw new RuntimeException( 'Dosya adı veya özeti geçersiz.' );
        }
        if ( count( $source_rows ) < 1 || count( $source_rows ) > 60000 ) {
            throw new RuntimeException( 'Ayrıştırılmış satır sayısı izin verilen aralıkta değil.' );
        }

        $now = current_time( 'mysql', true );
        $wpdb->insert(
            $wpdb->prefix . 'ppm_sessions',
            array(
                'user_id' => $user_id, 'profile_id' => $profile->id(), 'manufacturer' => $profile->manufacturer(),
                'matching_mode' => $mode,
                'source_filename' => $filename, 'source_hash' => $hash, 'source_date' => $source_date ?: null,
                'exchange_rates' => wp_json_encode( $rates ), 'status' => 'processing', 'total_rows' => count( $source_rows ),
                'created_at' => $now, 'updated_at' => $now,
            )
        );
        $session_id = (int) $wpdb->insert_id;
        if ( ! $session_id ) { throw new RuntimeException( 'Taslak oturumu kaydedilemedi.' ); }

        $sku_counts = array();
        foreach ( $source_rows as $source ) {
            $candidate = ValueNormalizer::sku( $source['sku'] ?? '' );
            if ( '' !== $candidate ) {
                $sku_counts[ $candidate ] = ( $sku_counts[ $candidate ] ?? 0 ) + 1;
            }
        }
        try {
            foreach ( $source_rows as $index => $source ) {
                $row = $this->prepare_row( $source, $index + 1, $profile->manufacturer(), $rates, $sku_counts );
                // Client parsers may derive several products from one physical PDF line.
                // Enforce the per-session uniqueness invariant again on the server.
                $row['source_row'] = $index + 1;
                $row['session_id'] = $session_id;
                if ( false === $wpdb->insert( $wpdb->prefix . 'ppm_rows', $row ) ) {
                    throw new RuntimeException( 'Taslak satırı kaydedilemedi. Lütfen dosyayı yeniden analiz edin.' );
                }
            }
        } catch ( \Throwable $error ) {
            // Never leave a half-created processing session behind after an import failure.
            $wpdb->delete( $wpdb->prefix . 'ppm_rows', array( 'session_id' => $session_id ), array( '%d' ) );
            $wpdb->delete( $wpdb->prefix . 'ppm_sessions', array( 'id' => $session_id ), array( '%d' ) );
            throw $error;
        }

        $wpdb->update( $wpdb->prefix . 'ppm_sessions', array( 'status' => 'draft', 'updated_at' => current_time( 'mysql', true ) ), array( 'id' => $session_id ) );
        return $this->get( $session_id, $user_id );
    }

    public function get( int $session_id, int $user_id ): array {
        global $wpdb;
        $session = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}ppm_sessions WHERE id=%d", $session_id ), ARRAY_A );
        if ( ! $session || 'deleted' === $session['status'] || ( (int) $session['user_id'] !== $user_id && ! current_user_can( 'manage_woocommerce' ) ) ) {
            throw new RuntimeException( 'Oturum bulunamadı veya erişim yetkiniz yok.' );
        }
        $rows = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}ppm_rows WHERE session_id=%d ORDER BY id ASC", $session_id ), ARRAY_A );
        if ( 'completed' !== $session['status'] ) {
            if ( in_array( $session['status'], array('draft','partial'), true ) ) {
                $matched_products = array_fill_keys( array_map( 'intval', array_column( array_filter( $rows, static fn( $row ) => ! empty( $row['product_id'] ) && 'live_unmatched' !== $row['status'] ), 'product_id' ) ), true );
                $stale_ids = array_column( array_filter( $rows, static fn( $row ) => 'live_unmatched' === $row['status'] && isset( $matched_products[ (int) $row['product_id'] ] ) ), 'id' );
                foreach ( $stale_ids as $stale_id ) { $wpdb->delete( $wpdb->prefix . 'ppm_rows', array( 'id' => (int) $stale_id, 'session_id' => $session_id ), array( '%d', '%d' ) ); }
                if ( $stale_ids ) { $rows = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}ppm_rows WHERE session_id=%d ORDER BY id ASC", $session_id ), ARRAY_A ); }
            }
            $missing = ( new \ProductPriceManager\WooCommerce\CatalogRows() )->missing( $rows, $session['manufacturer'] );
            if ( in_array( $session['status'], array('draft','partial'), true ) && $missing ) {
                $source_row = (int) $wpdb->get_var( $wpdb->prepare("SELECT MAX(source_row) FROM {$wpdb->prefix}ppm_rows WHERE session_id=%d",$session_id) );
                foreach ($missing as $item) {
                    unset($item['id']); $item['session_id']=$session_id; $item['source_row']=++$source_row; $item['brand_status']='matched';
                    if ( false === $wpdb->insert($wpdb->prefix.'ppm_rows',$item) ) { throw new RuntimeException('Manuel fiyat satırları hazırlanamadı.'); }
                }
                $rows = $wpdb->get_results( $wpdb->prepare("SELECT * FROM {$wpdb->prefix}ppm_rows WHERE session_id=%d ORDER BY id ASC",$session_id), ARRAY_A );
            } else $rows = array_merge($rows,$missing);
        }
        foreach ( $rows as &$row ) {
            if ( ! isset( $row['brand_status'] ) || 'unknown' === $row['brand_status'] ) {
                $row['brand_status'] = $row['product_id'] ? \ProductPriceManager\WooCommerce\BrandPolicy::classify( explode( ', ', $row['product_brand'] ?? '' ), $session['manufacturer'] ) : 'none';
            }
            $row['image'] = $row['product_id'] ? ( wp_get_attachment_image_url( get_post_thumbnail_id( (int) $row['product_id'] ), 'woocommerce_thumbnail' ) ?: wc_placeholder_img_src( 'woocommerce_thumbnail' ) ) : '';
            $row['preview'] = null;
            if ( $row['product_id'] ) {
                $product = wc_get_product( (int) $row['product_id'] );
                if ( $product ) {
                    $row['preview'] = array(
                        'url'               => get_permalink( $product->get_id() ),
                        'image'             => wp_get_attachment_image_url( $product->get_image_id(), 'woocommerce_single' ) ?: wc_placeholder_img_src( 'woocommerce_single' ),
                        'short_description' => trim( wp_strip_all_tags( html_entity_decode( $product->get_short_description(), ENT_QUOTES | ENT_HTML5, 'UTF-8' ) ) ),
                        'stock_status'      => $product->is_in_stock() ? 'Stokta' : 'Stokta yok',
                        'regular_price'     => '' === $product->get_regular_price() ? null : (float) wc_get_price_to_display( $product, array( 'price' => (float) $product->get_regular_price() ) ),
                        'sale_price'        => '' === $product->get_sale_price() ? null : (float) wc_get_price_to_display( $product, array( 'price' => (float) $product->get_sale_price() ) ),
                        'currency_symbol'   => get_woocommerce_currency_symbol(),
                    );
                }
            }
        }
        $session['exchange_rates'] = json_decode( $session['exchange_rates'] ?: '{}', true );
        $session['rows'] = $rows;
        $session['can_expand'] = 'brand' === $session['matching_mode'] && ! array_filter( $rows, static fn( $row ) => $row['product_id'] && 'live_unmatched' !== $row['status'] );
        $session['read_only'] = 'completed' === $session['status'] || 'processing' === $session['status'];
        return $session;
    }

    public function delete_draft( int $session_id, int $user_id, bool $confirmed ): array {
        global $wpdb;
        if ( ! $confirmed ) { throw new RuntimeException( 'Taslağı silmek için onay gereklidir.' ); }
        $session = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}ppm_sessions WHERE id=%d", $session_id ), ARRAY_A );
        if ( ! $session || ( (int) $session['user_id'] !== $user_id && ! current_user_can( 'manage_woocommerce' ) ) ) { throw new RuntimeException( 'Taslak bulunamadı veya erişim yetkiniz yok.' ); }
        if ( ! in_array( $session['status'], array( 'draft', 'partial', 'completed' ), true ) ) { throw new RuntimeException( 'Devam eden analiz veya fiyat güncellemesi silinemez.' ); }
        // Uploaded files never reach WordPress. Remove parsed working rows; independent audit history remains intact.
        $changed = $wpdb->query( $wpdb->prepare(
            "UPDATE {$wpdb->prefix}ppm_sessions SET status='deleted', updated_at=%s WHERE id=%d AND status IN ('draft','partial','completed') AND NOT EXISTS (SELECT 1 FROM {$wpdb->prefix}ppm_batches WHERE session_id=%d AND status='processing')",
            current_time( 'mysql', true ), $session_id, $session_id
        ) );
        if ( 1 !== $changed ) { throw new RuntimeException( 'Taslak silinemedi. Devam eden işlem varsa tamamlanmasını bekleyip listeyi yenileyin.' ); }
        if ( false === $wpdb->delete( $wpdb->prefix . 'ppm_rows', array( 'session_id' => $session_id ), array( '%d' ) ) ) {
            throw new RuntimeException( 'Taslak listeden kaldırıldı ancak çalışma satırları temizlenemedi. Sistem yöneticisi veritabanını kontrol etmelidir.' );
        }
        return array( 'deleted' => true, 'id' => $session_id );
    }

    public function delete_many( array $session_ids, int $user_id, bool $confirmed ): array {
        if ( ! $confirmed ) { throw new RuntimeException( 'Oturumları silmek için onay gereklidir.' ); }
        $ids = array_values( array_unique( array_filter( array_map( 'absint', $session_ids ) ) ) );
        if ( ! $ids ) { throw new RuntimeException( 'Silinecek en az bir oturum seçin.' ); }
        if ( count( $ids ) > 100 ) { throw new RuntimeException( 'Tek seferde en fazla 100 oturum silinebilir.' ); }
        $deleted = array(); $failed = array();
        foreach ( $ids as $id ) {
            try { $this->delete_draft( $id, $user_id, true ); $deleted[] = $id; }
            catch ( RuntimeException $exception ) { $failed[ $id ] = $exception->getMessage(); }
        }
        if ( ! $deleted ) { throw new RuntimeException( reset( $failed ) ?: 'Seçili oturumlar silinemedi.' ); }
        return array( 'deleted' => $deleted, 'failed' => $failed );
    }

    public function expand( int $session_id, int $user_id ): array {
        $session = $this->get( $session_id, $user_id );
        if ( $session['read_only'] || ! $session['can_expand'] ) { throw new RuntimeException( 'Bu oturum için arama genişletilemez.' ); }
        $rows = array();
        foreach ( $session['rows'] as $row ) {
            if ( 'live_unmatched' === $row['status'] ) { continue; }
            $rows[] = array( 'source_row' => $row['source_row'], 'sku' => $row['sku'], 'name' => $row['source_name'], 'price' => $row['source_price'], 'currency' => $row['currency'] );
        }
        return $this->create( array( 'profile_id' => $session['profile_id'], 'filename' => $session['source_filename'], 'file_hash' => $session['source_hash'], 'source_date' => $session['source_date'] ?? '', 'exchange_rates' => $session['exchange_rates'], 'matching_mode' => 'sku', 'rows' => $rows ), $user_id );
    }

    public function complete( int $session_id, int $user_id ): array {
        global $wpdb;
        $session = $this->get( $session_id, $user_id );
        if ( $session['read_only'] ) { throw new RuntimeException( 'Bu oturum düzenlenemez.' ); }
        // Freeze absent live products too, so the completed list remains a snapshot.
        $source_row = (int) $wpdb->get_var( $wpdb->prepare( "SELECT MAX(source_row) FROM {$wpdb->prefix}ppm_rows WHERE session_id=%d", $session_id ) );
        foreach ( $session['rows'] as $row ) {
            if ( (int) $row['id'] >= 0 ) { continue; }
            unset( $row['id'], $row['image'], $row['preview'] );
            $row['session_id'] = $session_id;
            $row['source_row'] = ++$source_row;
            if ( false === $wpdb->insert( $wpdb->prefix . 'ppm_rows', $row ) ) { throw new RuntimeException( 'Oturum listesi arşivlenemedi.' ); }
        }
        if ( false === $wpdb->update( $wpdb->prefix . 'ppm_sessions', array( 'status' => 'completed', 'updated_at' => current_time( 'mysql', true ) ), array( 'id' => $session_id ) ) ) { throw new RuntimeException( 'Oturum tamamlanamadı.' ); }
        return array( 'completed' => true );
    }

    private function prepare_row( array $source, int $fallback_row, string $manufacturer, array $rates, array $sku_counts ): array {
        $sku        = ValueNormalizer::sku( $source['sku'] ?? '' );
        $name       = sanitize_text_field( $source['name'] ?? '' );
        $currency   = ValueNormalizer::currency( $source['currency'] ?? 'TRY' );
        $price_raw  = $source['price'] ?? null;
        $ocr_confidence = isset( $source['ocr_confidence'] ) && is_numeric( $source['ocr_confidence'] ) ? max( 0, min( 100, (float) $source['ocr_confidence'] ) ) : null;
        $ocr_note = sanitize_text_field( $source['ocr_note'] ?? '' );
        $original_sku = sanitize_text_field( $source['original_sku'] ?? '' );
        $source_row = max( 1, absint( $source['source_row'] ?? $fallback_row ) );
        $status     = 'unmatched';
        $message    = 'Bu SKU canlı katalogda bulunamadı.';
        $eligible   = 0;
        $product    = '' !== $sku ? $this->lookup->by_sku( $sku ) : null;
        $price      = ValueNormalizer::price( $price_raw );
        $brand_status = $product ? \ProductPriceManager\WooCommerce\BrandPolicy::classify( $product['brand_names'], $manufacturer ) : 'none';

        if ( '' === $sku ) { $status = 'invalid'; $message = 'Kaynak SKU boş.'; }
        elseif ( ( $sku_counts[ $sku ] ?? 0 ) > 1 ) { $status = 'duplicate'; $message = 'Kaynak dosyada yinelenen SKU var; çakışan satırların hiçbiri güncellenemez.'; }
        elseif ( null === $price ) { $status = 'invalid'; $message = 'Kaynak fiyat geçersiz.'; }
        elseif ( null === $currency ) { $status = 'invalid'; $message = 'Desteklenmeyen para birimi.'; }
        else {
            if ( $product ) {
                if ( $product['sku'] !== $sku ) { $status = 'review'; $message = 'Canlı katalogdaki SKU büyük/küçük harf dahil birebir uyuşmuyor.'; }
                elseif ( 'simple' !== $product['type'] ) { $status = 'unsupported'; $message = 'V1 yalnızca basit ürünleri destekler.'; }
                else {
                    $status = 'matched'; $message = 'matched' === $brand_status ? '' : 'Marka farklı veya boş. Yalnızca tek tek seçilip son onayda marka uyarısı kabul edilirse güncellenebilir.'; $eligible = 1;
                }
            }
        }

        $mode=$rates['_update_mode']??'preserve';$rate = 'TRY' === $currency ? 1.0 : ( $rates[ $currency ] ?? null );$product_currency=$product['currency']??'TRY';$product_rate=$product_currency==='TRY'?1.0:($rates[$product_currency]??null);
        if($mode==='try')$proposed=null!==$price&&null!==$rate?round($price*$rate,wc_get_price_decimals()):null;
        elseif($mode==='preserve')$proposed=null!==$price&&null!==$rate&&null!==$product_rate?round(($price*$rate)/$product_rate,6):null;
        else $proposed=$price;
        if($eligible&&$mode==='review'&&$product_currency!==$currency){$status='review';$message="Liste para birimi {$currency}, ürün kaynak para birimi {$product_currency}. Kullanıcı onayı olmadan para birimi değiştirilmeyecek.";$eligible=0;}
        if($eligible&&null===$rate){$status='review';$message="{$currency} kuru girilmediği için güncelleme yapılamaz.";$eligible=0;}
        if($eligible&&$mode==='preserve'&&null===$product_rate){$status='review';$message="Ürünün {$product_currency} kuru girilmediği için fiyat dönüştürülemez.";$eligible=0;}
        if ( null !== $ocr_confidence ) {
            $level = $ocr_confidence >= 85 ? 'Yüksek' : ( $ocr_confidence >= 65 ? 'Orta' : 'Düşük' );
            $ocr_message = "OCR güveni: {$level} (%" . number_format( $ocr_confidence, 0, ',', '.' ) . ').';
            if ( $original_sku && $original_sku !== $sku ) { $ocr_message .= " Okunan kod {$original_sku}, katalogdaki tek aday {$sku} olarak düzeltildi."; }
            if ( $ocr_note ) { $ocr_message .= ' ' . $ocr_note; }
            $message = trim( $message . ' ' . $ocr_message );
        }

        $automatic_sale = \ProductPriceManager\Pricing\SaleSuggestion::calculate( (float) ($product['regular_price'] ?? 0), (float) ($product['sale_price'] ?? 0), $proposed );
        return array(
            'source_row' => $source_row, 'sku' => $sku, 'source_name' => $name, 'source_price' => $price,
            'currency' => $currency ?? '', 'product_id' => $product['id'] ?? null, 'product_name' => $product['name'] ?? null,
            'product_brand' => $product['brand'] ?? null, 'product_type' => $product['type'] ?? null,
            'brand_status' => $brand_status,
            'current_regular' => $product['regular_price'] ?? null, 'current_sale' => $product['sale_price'] ?? null,
            'proposed_regular' => $proposed, 'proposed_sale' => $automatic_sale, 'automatic_sale' => $automatic_sale, 'manual_entry' => 0,
            'eligible' => $eligible, 'selected' => 0, 'status' => $status, 'validation_message' => $message,
            'last_updated_at' => $product ? get_post_meta( $product['id'], '_ppm_last_updated_at', true ) ?: null : null,
        );
    }

    private function sanitize_rates( array $rates ): array {
        $mode=$rates['_update_mode']??'preserve';if($mode==='source')$mode='review';if(!in_array($mode,array('preserve','adopt','review','try'),true))$mode='preserve';$clean = array( 'TRY' => 1.0, '_update_mode'=>$mode );
        foreach ( array_keys((new \ProductPriceManager\Currency\CurrencyBridge())->currencies()) as $currency ) {
            if('TRY'===$currency)continue;
            if ( isset( $rates[ $currency ] ) && is_numeric( $rates[ $currency ] ) && is_finite( (float) $rates[ $currency ] ) && (float) $rates[ $currency ] > 0 ) {
                $clean[ $currency ] = (float) $rates[ $currency ];
            }
        }
        return $clean;
    }

    private function valid_date( string $date ): ?string {
        return preg_match( '/^\\d{4}-\\d{2}-\\d{2}$/', $date ) ? $date : null;
    }
}
