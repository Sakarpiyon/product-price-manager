<?php
namespace ProductPriceManager\WooCommerce;

use ProductPriceManager\SourceProfiles\Registry;
use RuntimeException;

final class BrandEvidence {
    public function inspect( array $skus ): array {
        global $wpdb;
        if ( count( $skus ) > 200 || ! $skus ) { throw new RuntimeException( 'Kontrol için 1–200 ürün kodu gereklidir.' ); }
        foreach ( $skus as $sku ) {
            if ( ! is_string( $sku ) || '' === trim( $sku ) || strlen( $sku ) > 191 ) { throw new RuntimeException( 'Kontrol edilecek ürün kodu geçersiz.' ); }
        }
        $skus = array_values( array_unique( array_map( 'trim', $skus ) ) );
        $placeholders = implode( ',', array_fill( 0, count( $skus ), '%s' ) );
        $records = $wpdb->get_results( $wpdb->prepare(
            "SELECT DISTINCT p.ID, m.meta_value AS sku FROM {$wpdb->posts} p INNER JOIN {$wpdb->postmeta} m ON m.post_id=p.ID AND m.meta_key='_sku' WHERE p.post_type='product' AND p.post_status IN ('publish','private','draft','pending','future') AND m.meta_value IN ({$placeholders})", ...$skus
        ) );
        if ( $wpdb->last_error ) { throw new RuntimeException( 'Ürün kodları kontrol edilemedi.' ); }
        $index = array();
        foreach ( $records as $record ) {
            // Database collation can ignore case; require exact SKU bytes.
            if ( in_array( $record->sku, $skus, true ) ) { $index[ $record->sku ][] = (int) $record->ID; }
        }
        $brands = array_unique( array_map( static fn( $profile ) => $profile->manufacturer(), ( new Registry() )->all() ) );
        $result = array( 'sampled'=>count($skus), 'brands'=>array(), 'unknown'=>0, 'conflicting'=>0 );
        foreach ( $skus as $sku ) {
            $ids = $index[$sku] ?? array();
            if ( count($ids) > 1 ) { $result['conflicting']++; continue; }
            if ( ! $ids ) { $result['unknown']++; continue; }
            $names = wp_get_post_terms( $ids[0], 'product_brand', array('fields'=>'names') );
            if ( is_wp_error($names) ) { throw new RuntimeException('Ürün markaları kontrol edilemedi.'); }
            $matched = array_values(array_filter($brands, static fn($brand) => 'matched' === BrandPolicy::classify($names,$brand)));
            if ( count($matched) > 1 || ( ! $matched && $names ) ) { $result['conflicting']++; continue; }
            if ( ! $matched ) { $result['unknown']++; continue; }
            $brand = $matched[0];
            $result['brands'][$brand] = ($result['brands'][$brand] ?? 0) + 1;
        }
        return $result;
    }
}
