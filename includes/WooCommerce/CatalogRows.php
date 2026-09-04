<?php
namespace ProductPriceManager\WooCommerce;

use ProductPriceManager\Import\ValueNormalizer;

/** Adds live products absent from the selected manufacturer's source list. */
final class CatalogRows {
    public function missing( array $rows, string $manufacturer ): array {
        $terms = get_terms( array( 'taxonomy' => 'product_brand', 'hide_empty' => false ) );
        if ( is_wp_error( $terms ) ) { return array(); }
        $brand_ids = array();
        foreach ( $terms as $term ) {
            if ( 'matched' === BrandPolicy::classify( array( $term->name ), $manufacturer ) ) { $brand_ids[] = $term->term_id; }
        }
        if ( ! $brand_ids ) { return array(); }
        $present = array(); $present_products = array();
        foreach ( $rows as $row ) {
            $sku = ValueNormalizer::sku( $row['sku'] ?? '' );
            if ( '' !== $sku ) { $present[ $sku ] = true; }
            if ( ! empty( $row['product_id'] ) && 'live_unmatched' !== ( $row['status'] ?? '' ) ) { $present_products[ (int) $row['product_id'] ] = true; }
        }
        $ids = get_posts( array( 'post_type' => 'product', 'post_status' => 'publish', 'posts_per_page' => -1, 'fields' => 'ids',
            'tax_query' => array( array( 'taxonomy' => 'product_brand', 'field' => 'term_id', 'terms' => $brand_ids ) ) ) );
        $missing = array();
        foreach ( $ids as $id ) {
            $product = wc_get_product( $id );
            if ( ! $product ) { continue; }
            $sku = ValueNormalizer::sku( $product->get_sku() );
            if ( isset( $present_products[ (int) $id ] ) || ( '' !== $sku && isset( $present[ $sku ] ) ) ) { continue; }
            $missing[] = array(
                'id' => -$id, 'sku' => $sku, 'product_id' => $id,
                'product_name' => $product->get_name(), 'source_name' => '', 'product_brand' => $manufacturer,
                'product_type' => $product->get_type(), 'source_price' => null, 'currency' => '',
                'current_regular' => (float) $product->get_regular_price(), 'current_sale' => (float) $product->get_sale_price(),
                'proposed_regular' => (float) $product->get_regular_price(), 'proposed_sale' => (float) $product->get_sale_price(), 'automatic_sale' => (float) $product->get_sale_price(), 'manual_entry' => 0, 'eligible' => 0, 'selected' => 0,
                'status' => 'live_unmatched', 'validation_message' => $sku ? 'Canlı ürün bu dosyada bulunamadı. İsterseniz manuel fiyat girişini açabilirsiniz.' : 'Canlı ürünün SKU alanı boş. Manuel fiyat girişiyle güncellenebilir.',
                'last_updated_at' => get_post_meta( $id, '_ppm_last_updated_at', true ) ?: null,
            );
        }
        return $missing;
    }
}
