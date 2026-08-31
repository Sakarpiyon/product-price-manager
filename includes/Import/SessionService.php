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
        foreach ( $source_rows as $index => $source ) {
            $row = $this->prepare_row( $source, $index + 1, $profile->manufacturer(), $rates, $sku_counts );
            $row['session_id'] = $session_id;
            if ( false === $wpdb->insert( $wpdb->prefix . 'ppm_rows', $row ) ) { throw new RuntimeException( 'Taslak satırı kaydedilemedi. Lütfen dosyayı yeniden analiz edin.' ); }
        }

        $wpdb->update( $wpdb->prefix . 'ppm_sessions', array( 'status' => 'draft', 'updated_at' => current_time( 'mysql', true ) ), array( 'id' => $session_id ) );
        return $this->get( $session_id, $user_id );
    }

    public function get( int $session_id, int $user_id ): array {
        global $wpdb;
        $session = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}ppm_sessions WHERE id=%d", $session_id ), ARRAY_A );
        if ( ! $session || ( (int) $session['user_id'] !== $user_id && ! current_user_can( 'manage_woocommerce' ) ) ) {
            throw new RuntimeException( 'Oturum bulunamadı veya erişim yetkiniz yok.' );
        }
        $rows = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}ppm_rows WHERE session_id=%d ORDER BY id ASC", $session_id ), ARRAY_A );
        if ( 'completed' !== $session['status'] ) {
            $rows = array_merge( $rows, ( new \ProductPriceManager\WooCommerce\CatalogRows() )->missing( $rows, $session['manufacturer'] ) );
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
                        'price_html'        => trim( wp_strip_all_tags( html_entity_decode( $product->get_price_html(), ENT_QUOTES | ENT_HTML5, 'UTF-8' ) ) ),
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
                else { $status = 'matched'; $message = 'matched' === $brand_status ? '' : 'Marka farklı veya boş. Yalnızca tek tek seçilip son onayda marka uyarısı kabul edilirse güncellenebilir.'; $eligible = 1; }
            }
        }

        $rate = 'TRY' === $currency ? 1.0 : ( $rates[ $currency ] ?? null );
        $proposed = null !== $price && null !== $rate ? round( $price * $rate, wc_get_price_decimals() ) : null;
        if ( $eligible && null === $rate ) { $status = 'review'; $message = "{$currency} kuru girilmediği için güncelleme yapılamaz."; $eligible = 0; }

        return array(
            'source_row' => $source_row, 'sku' => $sku, 'source_name' => $name, 'source_price' => $price,
            'currency' => $currency ?? '', 'product_id' => $product['id'] ?? null, 'product_name' => $product['name'] ?? null,
            'product_brand' => $product['brand'] ?? null, 'product_type' => $product['type'] ?? null,
            'brand_status' => $brand_status,
            'current_regular' => $product['regular_price'] ?? null, 'current_sale' => $product['sale_price'] ?? null,
            'proposed_regular' => $proposed, 'proposed_sale' => $product['sale_price'] ?? 0,
            'eligible' => $eligible, 'selected' => 0, 'status' => $status, 'validation_message' => $message,
            'last_updated_at' => $product ? get_post_meta( $product['id'], '_ppm_last_updated_at', true ) ?: null : null,
        );
    }

    private function sanitize_rates( array $rates ): array {
        $clean = array( 'TRY' => 1.0 );
        foreach ( array( 'EUR', 'USD' ) as $currency ) {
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
